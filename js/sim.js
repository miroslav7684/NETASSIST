/* ============================================================
   NETASSIST - Етап 6: Мрежов симулатор
   Това е УЧЕБЕН симулатор: правилата са опростени, но следват
   истинската логика - кабели, Wi-Fi, VLAN, DHCP, IP/маска/gateway,
   ARP, маршрути, TTL. Нищо не се праща в интернет.
   Ползва: L, esc (tools.js), load, store (app.js)
   ============================================================ */

const SIM_KEY = 'na_sim_state';
const SIM_MAX_DEVICES = 40;
const SIM_MAX_UNDO = 30;
const SIM_W = 900;
const SIM_H = 520;
const SIM_DW = 76;
const SIM_DH = 52;

const SIM_TYPES = {
  router:   { bg: 'Рутер',         en: 'Router',        abbr: 'RT', color: '#3b82f6', ports: 4, role: 'l3',   icon: 'router' },
  switch:   { bg: 'Суич',          en: 'Switch',        abbr: 'SW', color: '#22c55e', ports: 8, role: 'sw',   icon: 'network' },
  pc:       { bg: 'Компютър',      en: 'PC',            abbr: 'PC', color: '#a78bfa', ports: 1, role: 'host', icon: 'monitor' },
  laptop:   { bg: 'Лаптоп',        en: 'Laptop',        abbr: 'LT', color: '#c084fc', ports: 1, role: 'host', icon: 'laptop' },
  server:   { bg: 'Сървър',        en: 'Server',        abbr: 'SV', color: '#f59e0b', ports: 1, role: 'host', icon: 'server' },
  firewall: { bg: 'Защитна стена', en: 'Firewall',      abbr: 'FW', color: '#ef4444', ports: 3, role: 'l3',   icon: 'shield' },
  ap:       { bg: 'Access Point',  en: 'Access Point',  abbr: 'AP', color: '#06b6d4', ports: 2, role: 'ap',   icon: 'radio' },
  printer:  { bg: 'Принтер',       en: 'Printer',       abbr: 'PR', color: '#94a3b8', ports: 1, role: 'host', icon: 'printer' }
};
const SIM_ORDER = ['router', 'switch', 'pc', 'laptop', 'server', 'firewall', 'ap', 'printer'];
const SIM_NAME = { router: 'Router', switch: 'Switch', pc: 'PC', laptop: 'Laptop', server: 'Server', firewall: 'Firewall', ap: 'AP', printer: 'Printer' };

/* ---------- Малки помощници ---------- */
const simRole = (d) => SIM_TYPES[d.type].role;
const simPortCount = (type) => SIM_TYPES[type].ports;
const simClamp = (n, a, b) => Math.min(b, Math.max(a, n));
const simStr = (v, n) => (typeof v === 'string' ? v : '').trim().slice(0, n);
const simKey = (id, p) => id + ':' + p;
const simIcons = () => { try { if (window.lucide && window.lucide.createIcons) window.lucide.createIcons(); } catch (e) {} };
const simTypeName = (type) => L(SIM_TYPES[type].bg, SIM_TYPES[type].en);

/* ---------- IP адреси и маски ---------- */
function simIp(str) {
  if (typeof str !== 'string') return null;
  const m = str.trim().match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!m) return null;
  let v = 0;
  for (let i = 1; i <= 4; i++) {
    const o = Number(m[i]);
    if (o > 255) return null;
    v = v * 256 + o;
  }
  return v;
}

function simIpStr(n) {
  return [Math.floor(n / 16777216) % 256, Math.floor(n / 65536) % 256, Math.floor(n / 256) % 256, n % 256].join('.');
}

// Маска: "255.255.255.0", "/24" или "24"
function simMask(str) {
  if (typeof str !== 'string') return null;
  const s = str.trim();
  const m = s.match(/^\/?(\d{1,2})$/);
  if (m) {
    const n = Number(m[1]);
    if (n > 32) return null;
    return n === 0 ? 0 : (0xFFFFFFFF << (32 - n)) >>> 0;
  }
  const v = simIp(s);
  if (v === null) return null;
  const inv = (~v) >>> 0;
  if (((inv + 1) & inv) !== 0) return null;      // маската трябва да е от единици, после нули
  return v;
}

function simPrefix(mask) {
  let n = 0;
  for (let b = 31; b >= 0; b--) { if ((mask >>> b) & 1) n++; else break; }
  return n;
}

const simNet = (ip, mask) => (ip & mask) >>> 0;
const simBcast = (ip, mask) => ((ip & mask) | (~mask >>> 0)) >>> 0;
const simSameNet = (a, b, mask) => simNet(a, mask) === simNet(b, mask);
const simCidr = (ip, mask) => simIpStr(ip) + '/' + simPrefix(mask);

/* ---------- Данни: устройства и настройки ---------- */
function simDefaultCfg(type) {
  const role = SIM_TYPES[type].role, n = SIM_TYPES[type].ports;
  if (role === 'host') return { dhcp: true, ip: '', mask: '255.255.255.0', gw: '', srv: { on: false, start: '', end: '' } };
  if (role === 'l3') {
    return {
      ifaces: Array.from({ length: n }, () => ({ ip: '', mask: '255.255.255.0', dhcp: { on: false, start: '', end: '' } })),
      routes: [],
      blockIcmp: false
    };
  }
  if (role === 'sw') return { ports: Array.from({ length: n }, () => ({ mode: 'access', vlan: 1 })) };
  return { vlan: 1 };
}

function simCleanCfg(type, raw) {
  const role = SIM_TYPES[type].role;
  const def = simDefaultCfg(type);
  const r = raw && typeof raw === 'object' ? raw : {};
  const vlan = (v) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? simClamp(n, 1, 4094) : 1; };
  if (role === 'host') {
    const s = r.srv && typeof r.srv === 'object' ? r.srv : {};
    const srvOn = type === 'server' && s.on === true;
    return {
      dhcp: srvOn ? false : (typeof r.dhcp === 'boolean' ? r.dhcp : true),
      ip: simStr(r.ip, 40),
      mask: typeof r.mask === 'string' ? simStr(r.mask, 40) : def.mask,
      gw: simStr(r.gw, 40),
      srv: { on: srvOn, start: simStr(s.start, 40), end: simStr(s.end, 40) }
    };
  }
  if (role === 'l3') {
    const arr = Array.isArray(r.ifaces) ? r.ifaces : [];
    return {
      ifaces: def.ifaces.map((_, i) => {
        const x = arr[i] && typeof arr[i] === 'object' ? arr[i] : {};
        const dh = x.dhcp && typeof x.dhcp === 'object' ? x.dhcp : {};
        return {
          ip: simStr(x.ip, 40),
          mask: typeof x.mask === 'string' ? simStr(x.mask, 40) : '255.255.255.0',
          dhcp: { on: dh.on === true, start: simStr(dh.start, 40), end: simStr(dh.end, 40) }
        };
      }),
      routes: (Array.isArray(r.routes) ? r.routes : []).slice(0, 20).map((x) => {
        const o = x && typeof x === 'object' ? x : {};
        return { net: simStr(o.net, 40), mask: simStr(o.mask, 40), via: simStr(o.via, 40) };
      }),
      blockIcmp: type === 'firewall' && r.blockIcmp === true
    };
  }
  if (role === 'sw') {
    const arr = Array.isArray(r.ports) ? r.ports : [];
    return {
      ports: def.ports.map((_, i) => {
        const x = arr[i] && typeof arr[i] === 'object' ? arr[i] : {};
        return { mode: x.mode === 'trunk' ? 'trunk' : 'access', vlan: vlan(x.vlan) };
      })
    };
  }
  return { vlan: vlan(r.vlan) };
}

function simNewDevice(state, type, x, y) {
  const names = new Set(state.devices.map((d) => d.name));
  let n = 1;
  while (names.has(SIM_NAME[type] + n)) n++;
  const d = { id: state.nextId++, type, name: SIM_NAME[type] + n, x: Math.round(x), y: Math.round(y), cfg: simDefaultCfg(type) };
  state.devices.push(d);
  return d;
}

function simClean(raw) {
  const out = { devices: [], links: [], nextId: 1 };
  if (!raw || typeof raw !== 'object') return out;
  const byId = new Map();
  (Array.isArray(raw.devices) ? raw.devices : []).slice(0, SIM_MAX_DEVICES).forEach((d) => {
    if (!d || typeof d !== 'object' || !Object.prototype.hasOwnProperty.call(SIM_TYPES, d.type)) return;
    const id = Number(d.id);
    if (!Number.isInteger(id) || id < 1 || byId.has(id)) return;
    const x = Number(d.x), y = Number(d.y);
    const dev = {
      id,
      type: d.type,
      name: simStr(d.name, 24) || (SIM_NAME[d.type] + id),
      x: simClamp(Number.isFinite(x) ? Math.round(x) : 100, 0, SIM_W),
      y: simClamp(Number.isFinite(y) ? Math.round(y) : 100, 0, SIM_H),
      cfg: simCleanCfg(d.type, d.cfg)
    };
    byId.set(id, dev);
    out.devices.push(dev);
  });
  const used = new Set(), linkIds = new Set();
  (Array.isArray(raw.links) ? raw.links : []).forEach((l) => {
    if (!l || typeof l !== 'object') return;
    const id = Number(l.id), a = Number(l.a), b = Number(l.b), ap = Number(l.ap), bp = Number(l.bp);
    if (![id, a, b, ap, bp].every(Number.isInteger) || id < 1 || linkIds.has(id)) return;
    const da = byId.get(a), db = byId.get(b);
    if (!da || !db || a === b) return;
    if (ap < 0 || ap >= simPortCount(da.type) || bp < 0 || bp >= simPortCount(db.type)) return;
    const kind = l.kind === 'wifi' ? 'wifi' : 'cable';
    const ra = simRole(da), rb = simRole(db);
    let radioA = false, radioB = false;
    if (kind === 'wifi') {
      if (ra === 'ap' && ap === 1 && rb === 'host' && bp === 0) radioA = true;
      else if (rb === 'ap' && bp === 1 && ra === 'host' && ap === 0) radioB = true;
      else return;
    } else if ((ra === 'ap' && ap === 1) || (rb === 'ap' && bp === 1)) return;
    const ka = simKey(a, ap), kb = simKey(b, bp);
    if ((!radioA && used.has(ka)) || (!radioB && used.has(kb))) return;
    if (!radioA) used.add(ka);
    if (!radioB) used.add(kb);
    linkIds.add(id);
    out.links.push({ id, kind, a, ap, b, bp });
  });
  let next = Number(raw.nextId);
  next = Number.isInteger(next) && next > 0 ? next : 1;
  byId.forEach((_, id) => { if (id >= next) next = id + 1; });
  linkIds.forEach((id) => { if (id >= next) next = id + 1; });
  out.nextId = next;
  return out;
}

/* ---------- Свързване на устройства ---------- */
function simPortFree(state, d, p) {
  return !state.links.some((l) => (l.a === d.id && l.ap === p) || (l.b === d.id && l.bp === p));
}

function simPickPort(state, d, kind) {
  const role = simRole(d);
  if (kind === 'wifi') {
    if (role === 'ap') return 1;
    return role === 'host' && simPortFree(state, d, 0) ? 0 : null;
  }
  if (role === 'ap') return simPortFree(state, d, 0) ? 0 : null;
  const n = simPortCount(d.type);
  for (let p = 0; p < n; p++) if (simPortFree(state, d, p)) return p;
  return null;
}

// Връща { link } или { err: код, name? }
function simLink(state, aId, bId, kind) {
  const a = state.devices.find((d) => d.id === aId);
  const b = state.devices.find((d) => d.id === bId);
  if (!a || !b || a === b) return { err: 'same' };
  if (state.links.some((l) => (l.a === a.id && l.b === b.id) || (l.a === b.id && l.b === a.id))) return { err: 'dup' };
  if (kind === 'wifi') {
    const ra = simRole(a), rb = simRole(b);
    if (!((ra === 'ap' && rb === 'host') || (ra === 'host' && rb === 'ap'))) return { err: 'wifi' };
  }
  const pa = simPickPort(state, a, kind);
  if (pa === null) return { err: 'full', name: a.name };
  const pb = simPickPort(state, b, kind);
  if (pb === null) return { err: 'full', name: b.name };
  const link = { id: state.nextId++, kind, a: a.id, ap: pa, b: b.id, bp: pb };
  state.links.push(link);
  return { link };
}

function simLinkError(e) {
  if (e.err === 'same') return L('Избери две различни устройства.', 'Pick two different devices.');
  if (e.err === 'dup') return L('Тези две устройства вече са свързани.', 'These two devices are already connected.');
  if (e.err === 'wifi') return L('Wi-Fi връзка може да има само между Access Point и компютър, лаптоп, сървър или принтер.', 'A Wi-Fi link can only be between an Access Point and a PC, laptop, server or printer.');
  if (e.err === 'full') return L('„' + e.name + '“ няма свободен порт (или вече е свързано).', '"' + e.name + '" has no free port (or is already connected).');
  return L('Не мога да направя тази връзка.', 'Cannot make this connection.');
}

/* ============================================================
   МРЕЖОВА ЛОГИКА (без екран - може да се тества отделно)
   ============================================================ */
function simScene(state) {
  const devs = new Map(state.devices.map((d) => [d.id, d]));
  const byPort = new Map();
  const put = (k, l) => { if (!byPort.has(k)) byPort.set(k, []); byPort.get(k).push(l); };
  state.links.forEach((l) => { put(simKey(l.a, l.ap), l); put(simKey(l.b, l.bp), l); });
  return { state, devs, byPort };
}

const simLinksAt = (S, id, p) => S.byPort.get(simKey(id, p)) || [];

// Кои устройства чуват "викане" (broadcast) от даден порт - т.е. в една ли са мрежа.
// Връща Map: "id:порт" -> { id, port, path: [номера на връзки] }
function simReach(S, start, port) {
  const out = new Map();
  const seen = new Set();
  const q = [];
  const sendAll = (d, p, tag, path) => {
    for (const l of simLinksAt(S, d.id, p)) {
      const near = l.a === d.id && l.ap === p;
      q.push({ d: S.devs.get(near ? l.b : l.a), port: near ? l.bp : l.ap, tag, path: path.concat(l.id) });
    }
  };
  sendAll(start, port, null, []);
  for (let guard = 0; q.length && guard < 5000; guard++) {
    const { d, port: p, tag, path } = q.shift();
    if (!d) continue;
    const role = simRole(d);
    if (role === 'host' || role === 'l3') {
      if (tag !== null) continue;                       // тагнат кадър не се приема от компютър/рутер
      const k = simKey(d.id, p);
      if (!out.has(k)) out.set(k, { id: d.id, port: p, path });
    } else if (role === 'sw') {
      const pc = d.cfg.ports[p];
      if (!pc) continue;
      let vlan;
      if (pc.mode === 'trunk') vlan = tag === null ? 1 : tag;
      else { if (tag !== null) continue; vlan = pc.vlan; }
      const sk = d.id + ':' + p + ':' + vlan;
      if (seen.has(sk)) continue;
      seen.add(sk);
      for (let o = 0; o < d.cfg.ports.length; o++) {
        if (o === p || !simLinksAt(S, d.id, o).length) continue;
        const oc = d.cfg.ports[o];
        let t2;
        if (oc.mode === 'trunk') t2 = vlan === 1 ? null : vlan;
        else { if (oc.vlan !== vlan) continue; t2 = null; }
        sendAll(d, o, t2, path);
      }
    } else {                                            // Access Point: мост между LAN (0) и Wi-Fi (1)
      if (p === 0) {
        const vlan = tag === null ? 1 : tag;
        if (vlan !== d.cfg.vlan) continue;
        const sk = d.id + ':0:' + vlan;
        if (seen.has(sk)) continue;
        seen.add(sk);
        sendAll(d, 1, null, path);
      } else {
        const sk = d.id + ':1';
        if (seen.has(sk)) continue;
        seen.add(sk);
        sendAll(d, 0, d.cfg.vlan === 1 ? null : d.cfg.vlan, path);
        sendAll(d, 1, null, path);
      }
    }
  }
  out.delete(simKey(start.id, port));
  return out;
}

// IP настройки от въведените полета
function simParseCfg(ipS, maskS, gwS, isHost) {
  const e = { ip: null, mask: null, gw: null, src: 'static', problem: null, gwProblem: null };
  const ipT = (ipS || '').trim();
  if (!ipT) { e.src = 'none'; if (isHost) e.problem = { code: 'noip' }; return e; }
  const ip = simIp(ipT);
  if (ip === null) { e.problem = { code: 'badip', val: ipT }; return e; }
  const mask = simMask(maskS || '');
  if (mask === null) { e.problem = { code: 'badmask', val: (maskS || '').trim() }; return e; }
  const prefix = simPrefix(mask);
  if (prefix < 31) {
    if (ip === simNet(ip, mask)) { e.problem = { code: 'netaddr', val: ipT }; return e; }
    if (ip === simBcast(ip, mask)) { e.problem = { code: 'bcast', val: ipT }; return e; }
  }
  e.ip = ip;
  e.mask = mask;
  const gwT = (gwS || '').trim();
  if (isHost && gwT) {
    const gw = simIp(gwT);
    if (gw === null) e.gwProblem = { code: 'badgw', val: gwT };
    else if (!simSameNet(gw, ip, mask) || gw === ip) e.gwProblem = { code: 'gwout', val: gwT };
    else e.gw = gw;
  }
  return e;
}

function simProblemText(p) {
  if (!p) return '';
  switch (p.code) {
    case 'noip': return L('няма IP адрес', 'has no IP address');
    case 'badip': return L('IP адресът „' + p.val + '“ не е валиден', 'IP address "' + p.val + '" is not valid');
    case 'badmask': return L('маската „' + p.val + '“ не е валидна', 'mask "' + p.val + '" is not valid');
    case 'netaddr': return L(p.val + ' е адресът на самата мрежа и не може да се ползва за устройство', p.val + ' is the network address and cannot be used for a device');
    case 'bcast': return L(p.val + ' е broadcast адресът на мрежата и не може да се ползва за устройство', p.val + ' is the broadcast address and cannot be used for a device');
    case 'badgw': return L('gateway „' + p.val + '“ не е валиден IP адрес', 'gateway "' + p.val + '" is not a valid IP address');
    case 'gwout': return L('gateway ' + p.val + ' не е в мрежата на устройството (трябва да е от същата подмрежа)', 'gateway ' + p.val + ' is not in the device network (it must be in the same subnet)');
    default: return '';
  }
}

// Строи "живата" картина на мрежата от текущото състояние
function simBuild(state) {
  const S = simScene(state);
  const N = { S, reach: new Map(), eff: new Map(), servers: [], conflicts: [], multiDhcp: [], idx: new Map() };
  state.devices.forEach((d, i) => N.idx.set(d.id, i));

  const ends = [];
  state.devices.forEach((d) => {
    const role = simRole(d);
    if (role === 'host') ends.push({ d, p: 0 });
    else if (role === 'l3') for (let p = 0; p < simPortCount(d.type); p++) ends.push({ d, p });
  });

  ends.forEach((e) => {
    if (simLinksAt(S, e.d.id, e.p).length) N.reach.set(simKey(e.d.id, e.p), simReach(S, e.d, e.p));
    let eff;
    if (simRole(e.d) === 'host') {
      eff = e.d.cfg.dhcp
        ? { ip: null, mask: null, gw: null, src: 'none', problem: null, gwProblem: null, waiting: true }
        : simParseCfg(e.d.cfg.ip, e.d.cfg.mask, e.d.cfg.gw, true);
    } else {
      const f = e.d.cfg.ifaces[e.p];
      eff = simParseCfg(f.ip, f.mask, '', false);
    }
    N.eff.set(simKey(e.d.id, e.p), eff);
  });

  // DHCP сървъри (рутер/защитна стена на всеки порт, или сървър)
  ends.forEach((e) => {
    const d = e.d;
    let dh = null, gw = null;
    const eff = N.eff.get(simKey(d.id, e.p));
    if (simRole(d) === 'l3') { dh = d.cfg.ifaces[e.p].dhcp; gw = eff.ip; }
    else if (d.type === 'server' && d.cfg.srv.on) { dh = d.cfg.srv; gw = eff.gw; }
    if (!dh || !dh.on) return;
    const s = { id: d.id, port: e.p, key: simKey(d.id, e.p), name: d.name, start: simIp(dh.start), end: simIp(dh.end), ok: true, why: '', gw };
    if (eff.ip === null) { s.ok = false; s.why = 'noip'; }
    else if (s.start === null || s.end === null) { s.ok = false; s.why = 'badpool'; }
    else if (s.start > s.end) { s.ok = false; s.why = 'order'; }
    else if (simNet(s.start, eff.mask) !== simNet(eff.ip, eff.mask) || simNet(s.end, eff.mask) !== simNet(eff.ip, eff.mask)) { s.ok = false; s.why = 'outside'; }
    N.servers.push(s);
  });

  // Раздаване на адреси
  const taken = new Set();
  N.eff.forEach((e) => { if (e.ip !== null && e.src === 'static') taken.add(e.ip); });
  const used = new Set();
  const multiSeen = new Set();
  state.devices.forEach((d) => {
    if (simRole(d) !== 'host' || !d.cfg.dhcp) return;
    const key = simKey(d.id, 0);
    const reach = N.reach.get(key);
    if (!reach) return;                                      // няма кабел - няма и адрес
    const cands = N.servers.filter((s) => s.ok && reach.has(s.key)).sort((a, b) => N.idx.get(a.id) - N.idx.get(b.id));
    if (cands.length > 1) {
      const mk = cands.map((c) => c.key).join('|');
      if (!multiSeen.has(mk)) { multiSeen.add(mk); N.multiDhcp.push(cands.map((c) => c.name)); }
    }
    let lease = null, srv = null;
    if (cands.length) {
      srv = cands[0];
      const se = N.eff.get(srv.key);
      for (let ip = srv.start, n = 0; ip <= srv.end && n < 70000; ip++, n++) {
        if (ip === simNet(ip, se.mask) || ip === simBcast(ip, se.mask)) continue;
        if (taken.has(ip) || used.has(ip)) continue;
        lease = { ip, mask: se.mask, gw: srv.gw };
        break;
      }
    }
    if (lease) {
      used.add(lease.ip);
      N.eff.set(key, { ip: lease.ip, mask: lease.mask, gw: lease.gw, src: 'dhcp', server: srv.name, problem: null, gwProblem: null });
    } else {
      const a = 1 + ((N.idx.get(d.id) * 7) % 253), b = 1 + ((d.id * 13) % 253);
      N.eff.set(key, { ip: simIp('169.254.' + a + '.' + b), mask: simMask('255.255.0.0'), gw: null, src: 'apipa', problem: null, gwProblem: null, poolFull: cands.length > 0 });
    }
  });

  // IP конфликти: две устройства в една мрежа с един и същ адрес
  const pairSeen = new Set();
  N.reach.forEach((reach, key) => {
    const e = N.eff.get(key);
    if (!e || e.ip === null) return;
    reach.forEach((_, k2) => {
      const f = N.eff.get(k2);
      if (!f || f.ip !== e.ip) return;
      const pk = key < k2 ? key + '|' + k2 : k2 + '|' + key;
      if (pairSeen.has(pk)) return;
      pairSeen.add(pk);
      N.conflicts.push({ ip: e.ip, a: key, b: k2 });
    });
  });
  return N;
}

/* ---------- Маршрутизиране ---------- */
function simRouteHost(N, d, dst) {
  const e = N.eff.get(simKey(d.id, 0));
  if (e.ip === null) return { err: e.problem ? e.problem.code : 'noip', val: e.problem && e.problem.val };
  if (dst === e.ip) return { local: true };
  if (simSameNet(dst, e.ip, e.mask)) return { port: 0, nextHop: dst, kind: 'direct' };
  if (e.gw !== null) return { port: 0, nextHop: e.gw, kind: 'gateway' };
  return { err: e.gwProblem ? 'gwbad' : 'nogw', val: e.gwProblem && e.gwProblem.val };
}

function simRouteL3(N, d, dst) {
  const ifs = [];
  for (let p = 0; p < simPortCount(d.type); p++) {
    const e = N.eff.get(simKey(d.id, p));
    if (e && e.ip !== null) ifs.push({ p, e, linked: simLinksAt(N.S, d.id, p).length > 0 });
  }
  for (const f of ifs) if (f.e.ip === dst) return { local: true, port: f.p };
  let best = null;
  for (const f of ifs) {
    if (f.linked && simSameNet(dst, f.e.ip, f.e.mask)) {
      const pr = simPrefix(f.e.mask);
      if (!best || pr > best.prefix) best = { port: f.p, nextHop: dst, kind: 'connected', prefix: pr };
    }
  }
  let badVia = null;
  for (const r of d.cfg.routes) {
    const net = simIp(r.net), m = simMask(r.mask), via = simIp(r.via);
    if (net === null || m === null || via === null) continue;
    if (!simSameNet(dst, net, m)) continue;
    const out = ifs.find((f) => f.linked && simSameNet(via, f.e.ip, f.e.mask));
    if (!out) { badVia = r.via; continue; }
    const pr = simPrefix(m);
    if (!best || pr > best.prefix) best = { port: out.p, nextHop: via, kind: 'route', prefix: pr, net, mask: m };
  }
  if (best) return best;
  return { err: 'noroute', badVia };
}

/* ---------- Обяснения защо не работи ---------- */
function simSuggestRoute(N, cur, dst) {
  let mask = simMask('255.255.255.0');
  N.eff.forEach((e) => { if (e.ip === dst && e.mask !== null) mask = e.mask; });
  const net = simNet(dst, mask);
  let via = null;
  for (let p = 0; p < simPortCount(cur.type) && via === null; p++) {
    const reach = N.reach.get(simKey(cur.id, p));
    if (!reach) continue;
    reach.forEach((ep, k) => {
      if (via !== null) return;
      const td = N.S.devs.get(ep.id);
      const f = N.eff.get(k);
      if (td && simRole(td) === 'l3' && td.id !== cur.id && f && f.ip !== null) via = f.ip;
    });
  }
  return { net, mask, via };
}

function simSuggestGw(N, d) {
  const e = N.eff.get(simKey(d.id, 0));
  const reach = N.reach.get(simKey(d.id, 0));
  if (!reach || !e || e.ip === null) return null;
  let gw = null;
  reach.forEach((ep, k) => {
    if (gw !== null) return;
    const td = N.S.devs.get(ep.id);
    const f = N.eff.get(k);
    if (td && simRole(td) === 'l3' && f && f.ip !== null && simSameNet(f.ip, e.ip, e.mask)) gw = f.ip;
  });
  return gw;
}

function simFail(code, x) {
  const f = { code, text: '', why: '', fix: [] };
  switch (code) {
    case 'nolink':
      f.text = L(x.name + ' не е свързан - няма кабел или Wi-Fi.', x.name + ' is not connected - no cable or Wi-Fi.');
      f.why = L('Без кабел (или Wi-Fi) устройството е като телефон без SIM карта - няма как да изпрати нищо.', 'Without a cable (or Wi-Fi) the device is like a phone without a SIM card - it cannot send anything.');
      f.fix = [L('Избери „Кабел“ (или „Wi-Fi“) и свържи устройството със суич, рутер или Access Point.', 'Choose "Cable" (or "Wi-Fi") and connect the device to a switch, router or Access Point.')];
      break;
    case 'noip':
      f.text = L(x.name + ' няма IP адрес.', x.name + ' has no IP address.');
      f.why = L('Всяко устройство в мрежата има IP адрес - като адреса на къща. Без него другите не знаят къде да му пратят пакети.', 'Every device in a network has an IP address - like a house address. Without it others do not know where to send packets.');
      f.fix = [L('Отвори устройството и включи „DHCP“ (ако в мрежата има DHCP сървър) или въведи IP адрес и маска на ръка.', 'Open the device and turn on "DHCP" (if the network has a DHCP server) or enter an IP address and mask by hand.')];
      break;
    case 'badip':
    case 'badmask':
    case 'netaddr':
    case 'bcast':
      f.text = x.name + ': ' + simProblemText({ code, val: x.val }) + '.';
      f.why = L('Устройството не може да ползва такава настройка.', 'The device cannot use such a setting.');
      f.fix = [code === 'badmask'
        ? L('Маската се пише като 255.255.255.0 (или /24).', 'The mask is written like 255.255.255.0 (or /24).')
        : L('IP адресът са 4 числа от 0 до 255, разделени с точки, напр. 192.168.1.10 (не последния и не първия адрес на мрежата).', 'An IP address is 4 numbers from 0 to 255 separated by dots, e.g. 192.168.1.10 (not the first or last address of the network).')];
      break;
    case 'nogw':
      f.text = L(x.name + ' няма gateway, а ' + x.dst + ' е в друга мрежа.', x.name + ' has no gateway, and ' + x.dst + ' is in another network.');
      f.why = L('„Gateway“ е вратата към другите мрежи - това е адресът на рутера. Без него ' + x.name + ' може да говори само с устройства от своята мрежа.', '"Gateway" is the door to other networks - it is the address of the router. Without it ' + x.name + ' can only talk to devices in its own network.');
      f.fix = [x.hint
        ? L('Отвори ' + x.name + ' и в „Gateway“ напиши ' + x.hint + ' (адресът на рутера в неговата мрежа).', 'Open ' + x.name + ' and type ' + x.hint + ' in "Gateway" (the address of the router in its network).')
        : L('Отвори ' + x.name + ' и в „Gateway“ напиши IP адреса на рутера от неговата мрежа. (Ако целта трябва да е в същата мрежа - смени IP адреса ѝ.)', 'Open ' + x.name + ' and type the router IP address of its network in "Gateway". (If the target should be in the same network - change its IP address.)')];
      break;
    case 'gwbad':
      f.text = L('Gateway-ят на ' + x.name + ' е невалиден: ' + x.val + '.', 'The gateway of ' + x.name + ' is invalid: ' + x.val + '.');
      f.why = L('Gateway-ят трябва да е от същата подмрежа като IP адреса на устройството - иначе то не може да стигне до „вратата“.', 'The gateway must be in the same subnet as the device IP address - otherwise it cannot reach the "door".');
      f.fix = [L('Поправи gateway-я така, че първите числа да съвпадат с IP адреса (при маска 255.255.255.0 първите три числа).', 'Fix the gateway so the first numbers match the IP address (the first three numbers for mask 255.255.255.0).')];
      break;
    case 'arp':
      f.text = L(x.name + ' не намери ' + x.nh + ' в своята мрежа (никой не отговори на ARP).', x.name + ' could not find ' + x.nh + ' in its network (nobody answered ARP).');
      f.why = L('Преди да прати пакет, устройството пита всички в мрежата „кой има този IP?“ (това е ARP). Тук никой не отговори - или няма такова устройство, или не е в същата мрежа.', 'Before sending a packet the device asks everyone in the network "who has this IP?" (that is ARP). Nobody answered - either there is no such device or it is not in the same network.');
      f.fix = [
        L('Провери дали устройството с този IP е свързано с кабел или Wi-Fi.', 'Check that the device with this IP is connected by cable or Wi-Fi.'),
        L('Провери IP адресите - трябва да са от една и съща подмрежа и без грешка в цифрите.', 'Check the IP addresses - they must be in the same subnet with no typo.'),
        L('Ако има суич: провери VLAN-овете на портовете - в различни VLAN устройствата не се виждат.', 'If there is a switch: check the port VLANs - devices in different VLANs cannot see each other.')
      ];
      if (x.isGw) f.fix.unshift(L('Това е gateway-ят - уверете се, че рутерът с този IP е свързан и има точно този адрес.', 'This is the gateway - make sure the router with this IP is connected and has exactly this address.'));
      break;
    case 'conflict':
      f.text = L('Две устройства в една мрежа имат един и същ IP ' + x.ip + ' (' + x.a + ' и ' + x.b + ').', 'Two devices in one network have the same IP ' + x.ip + ' (' + x.a + ' and ' + x.b + ').');
      f.why = L('Два дома с един и същ адрес - пощальонът не знае при кой да остави писмото. В истинска мрежа връзката „мига“ - работи и спира.', 'Two houses with the same address - the postman does not know where to leave the letter. In a real network the connection flickers - works and stops.');
      f.fix = [L('Смени IP адреса на едното от двете устройства.', 'Change the IP address of one of the two devices.')];
      break;
    case 'nofwd':
      f.text = L(x.target + ' е посочен като gateway, но не е рутер и не препраща пакети.', x.target + ' is set as the gateway, but it is not a router and does not forward packets.');
      f.why = L('Само рутерът (или защитната стена) знае как да прати пакет към друга мрежа.', 'Only a router (or firewall) knows how to send a packet to another network.');
      f.fix = [L('Сложи за gateway IP адреса на рутер.', 'Set the IP address of a router as the gateway.')];
      break;
    case 'noroute': {
      f.text = L(x.name + ' не знае път до ' + x.dst + ' (няма маршрут).', x.name + ' does not know a path to ' + x.dst + ' (no route).');
      f.why = L('Рутерът знае само за мрежите, към които е директно свързан, и за маршрутите, които му зададеш. Тази мрежа не му е позната, затова пакетът се изхвърля.', 'A router only knows the networks it is directly connected to and the routes you give it. This network is unknown, so the packet is dropped.');
      const s = x.sug;
      f.fix = [s && s.via !== null
        ? L('Отвори ' + x.name + ' → „Статични маршрути“ → добави: мрежа ' + simIpStr(s.net) + ', маска ' + simIpStr(s.mask) + ', през ' + simIpStr(s.via) + '.', 'Open ' + x.name + ' → "Static routes" → add: network ' + simIpStr(s.net) + ', mask ' + simIpStr(s.mask) + ', via ' + simIpStr(s.via) + '.')
        : L('Отвори ' + x.name + ' → „Статични маршрути“ и добави маршрут към тази мрежа през следващия рутер.', 'Open ' + x.name + ' → "Static routes" and add a route to this network through the next router.')];
      if (x.badVia) f.fix.push(L('Има маршрут, но адресът „през“ (' + x.badVia + ') не е в нито една мрежа на този рутер.', 'There is a route, but the "via" address (' + x.badVia + ') is not in any network of this router.'));
      f.fix.push(L('Не забравяй и обратния път: другият рутер също трябва да знае как да върне отговора.', 'Do not forget the way back: the other router must also know how to send the reply back.'));
      break;
    }
    case 'ttl':
      f.text = L('Пакетът се върти в кръг (TTL стигна 0) около ' + x.name + '.', 'The packet is going in circles (TTL reached 0) around ' + x.name + '.');
      f.why = L('TTL е брояч, който намалява с 1 на всеки рутер, за да не се върти пакет вечно. Тук маршрутите на рутерите се сочат един към друг.', 'TTL is a counter that drops by 1 on every router so a packet does not circle forever. Here the routes of the routers point at each other.');
      f.fix = [L('Провери статичните маршрути - два рутера не трябва да си сочат взаимно за една и съща мрежа.', 'Check the static routes - two routers must not point at each other for the same network.')];
      break;
    case 'fwblock':
      f.text = L('Защитната стена ' + x.name + ' блокира ping (ICMP).', 'The firewall ' + x.name + ' blocks ping (ICMP).');
      f.why = L('Защитната стена е охрана на входа - тук е настроена да не пуска ping през себе си.', 'The firewall is a guard at the door - here it is set not to let ping through.');
      f.fix = [L('Отвори ' + x.name + ' и изключи „Блокирай ping през защитната стена“.', 'Open ' + x.name + ' and turn off "Block ping through the firewall".')];
      break;
    case 'baddst':
      f.text = L('„' + x.val + '“ не е валиден IP адрес.', '"' + x.val + '" is not a valid IP address.');
      f.why = L('IP адресът са 4 числа от 0 до 255, разделени с точки.', 'An IP address is 4 numbers from 0 to 255 separated by dots.');
      f.fix = [L('Напиши адреса така: 192.168.1.10', 'Write the address like this: 192.168.1.10')];
      break;
    case 'noreply':
      f.text = L('Пакетът стигна до ' + x.dst + ', но отговорът не се върна: ' + x.inner.text, 'The packet reached ' + x.dst + ', but the reply did not come back: ' + x.inner.text);
      f.why = L('Ping е „въпрос и отговор“. И двата пътя трябва да работят - често проблемът е само в обратния път.', 'Ping is a "question and answer". Both directions must work - often the problem is only on the way back.');
      f.fix = x.inner.fix.slice();
      break;
    default:
      f.text = L('Пакетът не успя да стигне.', 'The packet could not get through.');
  }
  return f;
}

function simBad(out, code, x) {
  const f = simFail(code, x);
  out.steps.push({ k: 'bad', t: f.text });
  return { ok: false, fail: f };
}

const simPortName = (d, p) => {
  const role = simRole(d);
  if (role === 'host') return 'NIC';
  if (role === 'l3') return 'eth' + p;
  if (role === 'sw') return L('порт ', 'port ') + (p + 1);
  return p === 0 ? 'LAN' : 'Wi-Fi';
};

// Праща пакет от src към dst и записва стъпките. Връща { ok, hops, dev, srcIp } или { ok:false, fail }
function simTrace(N, src, dstInt, out) {
  const S = N.S, dstS = simIpStr(dstInt);
  const step = (k, t) => out.steps.push({ k, t });
  let cur = src, ttl = 64, hops = 0, srcIp = null, first = true;

  for (let guard = 0; guard < 24; guard++) {
    const role = simRole(cur);
    const r = role === 'host' ? simRouteHost(N, cur, dstInt) : simRouteL3(N, cur, dstInt);

    if (r.local) {
      step('ok', first
        ? L(cur.name + ' праща ping към самия себе си - това винаги минава.', cur.name + ' pings itself - this always works.')
        : L(cur.name + ' е целта (' + dstS + ') и получи пакета.', cur.name + ' is the target (' + dstS + ') and received the packet.'));
      return { ok: true, hops, dev: cur, srcIp: first ? dstInt : srcIp };
    }
    if (!first) {
      step('info', L(cur.name + ' получи пакета и търси къде да го прати нататък.', cur.name + ' received the packet and looks for where to send it next.'));
      if (cur.type === 'firewall' && cur.cfg.blockIcmp) return simBad(out, 'fwblock', { name: cur.name });
      ttl--; hops++;
      if (ttl <= 0) return simBad(out, 'ttl', { name: cur.name });
    }
    if (r.err) {
      const x = { name: cur.name, dst: dstS, val: r.val || '', hint: null, sug: null, badVia: r.badVia || null };
      if (r.err === 'nogw') { const g = simSuggestGw(N, cur); x.hint = g === null ? null : simIpStr(g); }
      if (r.err === 'noroute') x.sug = simSuggestRoute(N, cur, dstInt);
      return simBad(out, r.err, x);
    }

    const e = N.eff.get(simKey(cur.id, r.port));
    if (first) {
      srcIp = e.ip;
      step('info', role === 'host'
        ? L(cur.name + ' (' + simCidr(e.ip, e.mask) + ') праща ping към ' + dstS + '.', cur.name + ' (' + simCidr(e.ip, e.mask) + ') sends a ping to ' + dstS + '.')
        : L('Рутерът ' + cur.name + ' праща ping към ' + dstS + '.', 'Router ' + cur.name + ' sends a ping to ' + dstS + '.'));
    }
    if (!simLinksAt(S, cur.id, r.port).length) return simBad(out, 'nolink', { name: cur.name });

    const nhS = simIpStr(r.nextHop);
    if (r.kind === 'direct') step('info', L(dstS + ' е в същата мрежа (' + simCidr(simNet(e.ip, e.mask), e.mask) + ') → праща директно.', dstS + ' is in the same network (' + simCidr(simNet(e.ip, e.mask), e.mask) + ') → sends directly.'));
    else if (r.kind === 'gateway') step('info', L(dstS + ' е в друга мрежа → праща към gateway ' + nhS + '.', dstS + ' is in another network → sends to the gateway ' + nhS + '.'));
    else if (r.kind === 'connected') step('info', L(cur.name + ': ' + dstS + ' е в мрежата на ' + simPortName(cur, r.port) + ' → праща директно.', cur.name + ': ' + dstS + ' is in the network of ' + simPortName(cur, r.port) + ' → sends directly.'));
    else step('info', L(cur.name + ': маршрут ' + simCidr(r.net, r.mask) + ' през ' + nhS + ' (изход ' + simPortName(cur, r.port) + ').', cur.name + ': route ' + simCidr(r.net, r.mask) + ' via ' + nhS + ' (exit ' + simPortName(cur, r.port) + ').'));

    // ARP: кой в тази мрежа има адреса на следващия скок?
    const reach = N.reach.get(simKey(cur.id, r.port));
    const targets = [];
    if (reach) reach.forEach((ep, k) => { const f = N.eff.get(k); if (f && f.ip === r.nextHop) targets.push(ep); });
    if (!targets.length) return simBad(out, 'arp', { name: cur.name, nh: nhS, isGw: r.kind === 'gateway' });
    if (targets.length > 1) {
      return simBad(out, 'conflict', { ip: nhS, a: S.devs.get(targets[0].id).name, b: S.devs.get(targets[1].id).name });
    }
    const t = targets[0];
    const td = S.devs.get(t.id);
    t.path.forEach((id) => out.links.push(id));
    step('ok', L('ARP: ' + cur.name + ' пита „кой има ' + nhS + '?“ → отговаря ' + td.name + (simRole(td) === 'l3' ? ' (' + simPortName(td, t.port) + ')' : '') + '.', 'ARP: ' + cur.name + ' asks "who has ' + nhS + '?" → ' + td.name + (simRole(td) === 'l3' ? ' (' + simPortName(td, t.port) + ')' : '') + ' answers.'));
    first = false;

    if (N.eff.get(simKey(t.id, t.port)).ip === dstInt) {
      step('ok', L(td.name + ' получи пакета (' + dstS + ').', td.name + ' received the packet (' + dstS + ').'));
      return { ok: true, hops, dev: td, srcIp };
    }
    if (simRole(td) !== 'l3') return simBad(out, 'nofwd', { target: td.name });
    cur = td;
  }
  return simBad(out, 'ttl', { name: cur.name });
}

// Цял ping: напред и обратно. Връща { ok, steps, links, fail, hops }
function simPing(N, srcId, dstStr) {
  const out = { ok: false, steps: [], links: [], fail: null, hops: 0 };
  const src = N.S.devs.get(srcId);
  if (!src || (simRole(src) !== 'host' && simRole(src) !== 'l3')) {
    out.fail = simFail('default', {});
    return out;
  }
  const dst = simIp(dstStr || '');
  if (dst === null) {
    const b = simBad(out, 'baddst', { val: String(dstStr || '').trim() });
    out.fail = b.fail;
    return out;
  }
  // Свързан ли е изобщо източникът?
  if (simRole(src) === 'host' && !simLinksAt(N.S, src.id, 0).length) {
    const b = simBad(out, 'nolink', { name: src.name });
    out.fail = b.fail;
    return out;
  }
  const fwd = simTrace(N, src, dst, out);
  if (!fwd.ok) { out.fail = fwd.fail; return out; }
  out.hops = fwd.hops;
  if (fwd.dev === src) { out.ok = true; return out; }

  out.steps.push({ k: 'sep', t: L('Отговорът (echo reply) тръгва обратно:', 'The reply (echo reply) goes back:') });
  const back = simTrace(N, fwd.dev, fwd.srcIp, out);
  if (!back.ok) {
    out.fail = simFail('noreply', { dst: simIpStr(dst), inner: back.fail });
    return out;
  }
  out.ok = true;
  return out;
}

/* ---------- Автоматична проверка на мрежата ---------- */
function simDiagnose(N) {
  const S = N.S, list = [];
  const add = (level, id, text) => list.push({ level, id, text });
  const nm = (k) => S.devs.get(Number(k.split(':')[0])).name;

  S.state.devices.forEach((d) => {
    const role = simRole(d);
    if (role === 'host') {
      const linked = simLinksAt(S, d.id, 0).length > 0;
      const e = N.eff.get(simKey(d.id, 0));
      if (!linked) add('warn', d.id, L(d.name + ': няма кабел или Wi-Fi - не е свързан към мрежата.', d.name + ': no cable or Wi-Fi - not connected to the network.'));
      if (e.problem && !d.cfg.dhcp) add('err', d.id, d.name + ': ' + simProblemText(e.problem) + '.');
      if (e.gwProblem) add('err', d.id, d.name + ': ' + simProblemText(e.gwProblem) + '.');
      if (linked && d.cfg.dhcp && e.src === 'apipa') {
        add('warn', d.id, e.poolFull
          ? L(d.name + ': DHCP пулът е пълен - няма свободен адрес, взе си ' + simIpStr(e.ip) + ' (APIPA).', d.name + ': the DHCP pool is full - no free address, it took ' + simIpStr(e.ip) + ' (APIPA).')
          : L(d.name + ': не намери DHCP сървър в мрежата си и си взе адрес ' + simIpStr(e.ip) + ' (APIPA). Такъв адрес работи само с устройства в същата мрежа.', d.name + ': found no DHCP server in its network and took address ' + simIpStr(e.ip) + ' (APIPA). Such an address only works with devices in the same network.'));
      }
      if (!d.cfg.dhcp && linked && e.ip !== null && e.gw === null && !e.gwProblem) {
        add('info', d.id, L(d.name + ': няма gateway - ще говори само с устройства от своята мрежа.', d.name + ': no gateway - it will only talk to devices in its own network.'));
      }
    } else if (role === 'l3') {
      const confs = [];
      for (let p = 0; p < simPortCount(d.type); p++) {
        const e = N.eff.get(simKey(d.id, p));
        const linked = simLinksAt(S, d.id, p).length > 0;
        const f = d.cfg.ifaces[p];
        if (e.problem && f.ip.trim()) add('err', d.id, d.name + ' eth' + p + ': ' + simProblemText(e.problem) + '.');
        if (linked && e.ip === null && !e.problem) add('warn', d.id, L(d.name + ' eth' + p + ' е свързан, но няма IP адрес.', d.name + ' eth' + p + ' is connected but has no IP address.'));
        if (e.ip !== null) confs.push({ p, e });
      }
      for (let i = 0; i < confs.length; i++) {
        for (let j = i + 1; j < confs.length; j++) {
          if (simSameNet(confs[i].e.ip, confs[j].e.ip, confs[i].e.mask) || simSameNet(confs[i].e.ip, confs[j].e.ip, confs[j].e.mask)) {
            add('err', d.id, L(d.name + ': eth' + confs[i].p + ' и eth' + confs[j].p + ' са в една и съща подмрежа. Всеки порт на рутера трябва да е в различна мрежа.', d.name + ': eth' + confs[i].p + ' and eth' + confs[j].p + ' are in the same subnet. Each router port must be in a different network.'));
          }
        }
      }
      d.cfg.routes.forEach((r, i) => {
        const net = simIp(r.net), m = simMask(r.mask), via = simIp(r.via);
        if (!r.net.trim() && !r.mask.trim() && !r.via.trim()) return;
        if (net === null || m === null || via === null) {
          add('err', d.id, L(d.name + ': маршрут ' + (i + 1) + ' е непълен или невалиден.', d.name + ': route ' + (i + 1) + ' is incomplete or invalid.'));
        } else if (!confs.some((c) => simSameNet(via, c.e.ip, c.e.mask))) {
          add('warn', d.id, L(d.name + ': маршрут ' + (i + 1) + ' минава през ' + r.via + ', но този адрес не е в нито една мрежа на рутера.', d.name + ': route ' + (i + 1) + ' goes via ' + r.via + ', but this address is not in any network of the router.'));
        }
      });
      if (d.type === 'firewall' && d.cfg.blockIcmp) add('info', d.id, L(d.name + ': блокира ping през себе си (както е настроено).', d.name + ': blocks ping through itself (as configured).'));
    } else if (role === 'ap') {
      const lan = simLinksAt(S, d.id, 0)[0];
      if (!lan) add('warn', d.id, L(d.name + ': няма кабел към мрежата - клиентите му нямат връзка с останалите.', d.name + ': no cable to the network - its clients cannot reach the others.'));
      else if (d.cfg.vlan !== 1) {
        const near = lan.a === d.id;
        const far = S.devs.get(near ? lan.b : lan.a), fp = near ? lan.bp : lan.ap;
        if (!(simRole(far) === 'sw' && far.cfg.ports[fp].mode === 'trunk')) {
          add('warn', d.id, L(d.name + ' е във VLAN ' + d.cfg.vlan + ', но кабелът му не води към trunk порт на суич - Wi-Fi клиентите няма да имат връзка.', d.name + ' is in VLAN ' + d.cfg.vlan + ', but its cable does not lead to a trunk port of a switch - Wi-Fi clients will have no connection.'));
        }
      }
    }
  });

  // Суичове: trunk срещу access в двата края на един кабел
  S.state.links.forEach((l) => {
    const a = S.devs.get(l.a), b = S.devs.get(l.b);
    if (simRole(a) === 'sw' && simRole(b) === 'sw') {
      const ma = a.cfg.ports[l.ap].mode, mb = b.cfg.ports[l.bp].mode;
      if (ma !== mb) add('warn', a.id, L('Между ' + a.name + ' и ' + b.name + ': единият край е „' + ma + '“, другият „' + mb + '“. Връзка между суичове обикновено е trunk и в двата края.', 'Between ' + a.name + ' and ' + b.name + ': one end is "' + ma + '", the other "' + mb + '". A switch-to-switch link is usually trunk on both ends.'));
    }
  });

  // DHCP сървъри
  N.servers.forEach((s) => {
    if (s.ok) return;
    const why = s.why === 'noip' ? L('няма валиден IP адрес', 'has no valid IP address')
      : s.why === 'badpool' ? L('началото/края на пула не са валидни IP адреси', 'the pool start/end are not valid IP addresses')
        : s.why === 'order' ? L('началото на пула е след края му', 'the pool start is after its end')
          : L('пулът не е в мрежата на сървъра', 'the pool is not inside the server network');
    add('err', s.id, L(s.name + ' (DHCP): ' + why + '.', s.name + ' (DHCP): ' + why + '.'));
  });
  N.multiDhcp.forEach((names) => {
    add('warn', S.devs.get(N.servers.find((s) => s.name === names[0]).id).id, L('Няколко DHCP сървъра в една мрежа (' + names.join(', ') + ') - устройствата ще получават адреси от кой да е и това води до бъркотия.', 'Several DHCP servers in one network (' + names.join(', ') + ') - devices will get addresses from any of them, which causes a mess.'));
  });

  // IP конфликти
  N.conflicts.forEach((c) => {
    add('err', Number(c.a.split(':')[0]), L('IP конфликт: ' + nm(c.a) + ' и ' + nm(c.b) + ' имат един и същ адрес ' + simIpStr(c.ip) + ' в една мрежа.', 'IP conflict: ' + nm(c.a) + ' and ' + nm(c.b) + ' have the same address ' + simIpStr(c.ip) + ' in one network.'));
  });

  // Една физическа мрежа, различни подмрежи
  const seenPair = new Set();
  let mixed = 0;
  N.reach.forEach((reach, key) => {
    const e = N.eff.get(key);
    if (!e || e.ip === null || e.src === 'apipa') return;
    reach.forEach((_, k2) => {
      const f = N.eff.get(k2);
      if (!f || f.ip === null || f.src === 'apipa' || mixed >= 5) return;
      if (simNet(e.ip, e.mask) === simNet(f.ip, f.mask) && e.mask === f.mask) return;
      if (simSameNet(e.ip, f.ip, e.mask) && simSameNet(e.ip, f.ip, f.mask)) return;
      const pk = key < k2 ? key + '|' + k2 : k2 + '|' + key;
      if (seenPair.has(pk)) return;
      seenPair.add(pk);
      mixed++;
      add('warn', Number(key.split(':')[0]), L(nm(key) + ' (' + simCidr(e.ip, e.mask) + ') и ' + nm(k2) + ' (' + simCidr(f.ip, f.mask) + ') са в една и съща мрежа (свързани са), но са в различни подмрежи - няма да се виждат директно.', nm(key) + ' (' + simCidr(e.ip, e.mask) + ') and ' + nm(k2) + ' (' + simCidr(f.ip, f.mask) + ') are in the same network (they are connected) but in different subnets - they will not see each other directly.'));
    });
  });

  // Примка между суичове/AP
  const par = new Map();
  const find = (x) => { while (par.get(x) !== x) { par.set(x, par.get(par.get(x))); x = par.get(x); } return x; };
  S.state.devices.forEach((d) => { if (simRole(d) === 'sw' || simRole(d) === 'ap') par.set(d.id, d.id); });
  let loop = false, loopId = null;
  S.state.links.forEach((l) => {
    if (l.kind !== 'cable' || !par.has(l.a) || !par.has(l.b)) return;
    const ra = find(l.a), rb = find(l.b);
    if (ra === rb) { loop = true; loopId = l.a; } else par.set(ra, rb);
  });
  if (loop) add('warn', loopId, L('Има примка (loop) между суичове: кабелите образуват кръг. В истинска мрежа това създава „буря“ от пакети - нужен е протокол STP.', 'There is a loop between switches: the cables form a circle. In a real network this creates a packet "storm" - a protocol like STP is needed.'));

  const order = { err: 0, warn: 1, info: 2 };
  list.sort((x, y) => order[x.level] - order[y.level]);
  return list;
}

/* ============================================================
   ПРИМЕРНИ СХЕМИ
   ============================================================ */
function simTemplate(id) {
  const st = { devices: [], links: [], nextId: 1 };
  const add = (type, name, x, y) => { const d = simNewDevice(st, type, x, y); if (name) d.name = name; return d; };
  const cable = (a, b) => simLink(st, a.id, b.id, 'cable');
  const wifi = (a, b) => simLink(st, a.id, b.id, 'wifi');
  const setIp = (d, ip, mask, gw) => { d.cfg.dhcp = false; d.cfg.ip = ip; d.cfg.mask = mask || '255.255.255.0'; d.cfg.gw = gw || ''; };

  if (id === 'home') {
    const r = add('router', 'Router1', 450, 70);
    r.cfg.ifaces[0] = { ip: '192.168.1.1', mask: '255.255.255.0', dhcp: { on: true, start: '192.168.1.100', end: '192.168.1.150' } };
    const sw = add('switch', 'Switch1', 450, 195);
    const pc = add('pc', 'PC1', 170, 330);
    const sv = add('server', 'Server1', 320, 330);
    setIp(sv, '192.168.1.10', '255.255.255.0', '192.168.1.1');
    const pr = add('printer', 'Printer1', 470, 340);
    const ap = add('ap', 'AP1', 650, 310);
    const lt = add('laptop', 'Laptop1', 770, 440);
    cable(r, sw); cable(sw, pc); cable(sw, sv); cable(sw, pr); cable(sw, ap); wifi(lt, ap);
  } else if (id === 'routers') {
    const pc1 = add('pc', 'PC1', 100, 260);
    setIp(pc1, '10.0.1.10', '255.255.255.0', '10.0.1.1');
    const r1 = add('router', 'R1', 320, 260);
    r1.cfg.ifaces[0] = { ip: '10.0.1.1', mask: '255.255.255.0', dhcp: { on: false, start: '', end: '' } };
    r1.cfg.ifaces[1] = { ip: '10.0.0.1', mask: '255.255.255.252', dhcp: { on: false, start: '', end: '' } };
    const r2 = add('router', 'R2', 580, 260);
    r2.cfg.ifaces[0] = { ip: '10.0.0.2', mask: '255.255.255.252', dhcp: { on: false, start: '', end: '' } };
    r2.cfg.ifaces[1] = { ip: '10.0.2.1', mask: '255.255.255.0', dhcp: { on: false, start: '', end: '' } };
    const pc2 = add('pc', 'PC2', 800, 260);
    setIp(pc2, '10.0.2.10', '255.255.255.0', '10.0.2.1');
    cable(pc1, r1); cable(r1, r2); cable(r2, pc2);
  } else if (id === 'vlan') {
    const sw = add('switch', 'Switch1', 450, 150);
    const ips = ['192.168.1.11', '192.168.1.12', '192.168.1.13', '192.168.1.14'];
    [150, 330, 560, 740].forEach((x, i) => {
      const pc = add('pc', 'PC' + (i + 1), x, 360);
      setIp(pc, ips[i], '255.255.255.0', '');
      cable(sw, pc);
      sw.cfg.ports[i].vlan = i < 2 ? 10 : 20;
    });
  } else if (id === 'errors') {
    const sw = add('switch', 'Switch1', 450, 150);
    const pc1 = add('pc', 'PC1', 140, 340); setIp(pc1, '192.168.1.10');
    const pc2 = add('pc', 'PC2', 340, 340); setIp(pc2, '192.168.1.10');
    const pc3 = add('pc', 'PC3', 560, 340); setIp(pc3, '192.168.1.20');
    const pc4 = add('pc', 'PC4', 760, 340); setIp(pc4, '192.168.2.20');
    cable(sw, pc1); cable(sw, pc2); cable(sw, pc3); cable(sw, pc4);
  }
  return st;
}

const SIM_TEMPLATES = [
  { id: 'home', bg: 'Домашна мрежа с DHCP и Wi-Fi', en: 'Home network with DHCP and Wi-Fi',
    hintBg: 'Опитай: ping от PC1 към 192.168.1.10 (сървъра) и към 192.168.1.1 (рутера). После отвори PC1, изключи DHCP, остави IP празно и пингни пак - ще видиш защо не работи.',
    hintEn: 'Try: ping from PC1 to 192.168.1.10 (the server) and to 192.168.1.1 (the router). Then open PC1, turn DHCP off, leave the IP empty and ping again - you will see why it fails.' },
  { id: 'routers', bg: 'Две мрежи през два рутера (с нарочна грешка)', en: 'Two networks through two routers (with a deliberate mistake)',
    hintBg: 'Нарочно няма маршрути. Пингни от PC1 към 10.0.2.10 - ще се провали. Поправи: R1 → „Статични маршрути“ → мрежа 10.0.2.0, маска 255.255.255.0, през 10.0.0.2. После същото за R2 → мрежа 10.0.1.0 през 10.0.0.1 (за обратния път).',
    hintEn: 'There are deliberately no routes. Ping from PC1 to 10.0.2.10 - it fails. Fix: R1 → "Static routes" → network 10.0.2.0, mask 255.255.255.0, via 10.0.0.2. Then the same for R2 → network 10.0.1.0 via 10.0.0.1 (for the way back).' },
  { id: 'vlan', bg: 'VLAN на един суич', en: 'VLANs on one switch',
    hintBg: 'PC1 и PC2 са във VLAN 10, PC3 и PC4 във VLAN 20, но всички са в една мрежа 192.168.1.x. Пингни PC1 → 192.168.1.12 (минава) и PC1 → 192.168.1.13 (не минава). Отвори суича и сложи порта на PC3 във VLAN 10.',
    hintEn: 'PC1 and PC2 are in VLAN 10, PC3 and PC4 in VLAN 20, but all are in the 192.168.1.x network. Ping PC1 → 192.168.1.12 (works) and PC1 → 192.168.1.13 (fails). Open the switch and put the PC3 port in VLAN 10.' },
  { id: 'errors', bg: 'Упражнение: IP конфликт и грешна подмрежа', en: 'Exercise: IP conflict and wrong subnet',
    hintBg: 'PC1 и PC2 имат един и същ IP (конфликт). PC4 е в мрежа 192.168.2.x, а PC3 в 192.168.1.x без gateway. Виж „Проверка на мрежата“ долу, пингни PC3 → 192.168.2.20 и поправи грешките.',
    hintEn: 'PC1 and PC2 have the same IP (conflict). PC4 is in network 192.168.2.x while PC3 is in 192.168.1.x without a gateway. See "Network check" below, ping PC3 → 192.168.2.20 and fix the mistakes.' }
];

/* ============================================================
   ЕКРАН
   ============================================================ */
const sim = {
  state: null, N: null, diag: [], sel: null, tool: 'select', pending: null, hl: null,
  undo: [], pingSrc: '', pingDst: '', tpl: 'home', msg: null
};

function simLoad() {
  const raw = load(SIM_KEY, '');
  if (!raw) return null;
  try { return simClean(JSON.parse(raw)); } catch (e) { return simClean(null); }
}
function simSave() { store(SIM_KEY, JSON.stringify(sim.state)); }

function simSetMsg(text, kind) {
  sim.msg = text ? { text, kind: kind || 'info' } : null;
  const el = document.getElementById('simMsg');
  if (!el) return;
  el.textContent = text || '';
  el.className = 'sim-msg ' + (text ? (kind || 'info') : 'hide');
}

function simPushUndo(snap) {
  sim.undo.push(snap || JSON.stringify(sim.state));
  if (sim.undo.length > SIM_MAX_UNDO) sim.undo.shift();
  const b = document.getElementById('simUndo');
  if (b) b.disabled = sim.undo.length === 0;
}

function simClearPing() {
  sim.hl = null;
  const o = document.getElementById('simPingOut');
  if (o) o.innerHTML = '';
}

// Всяка промяна на схемата минава оттук
function simMutate(fn, o) {
  simPushUndo();
  fn();
  simSave();
  simClearPing();
  simRefresh(o);
}

function simRefresh(o) {
  sim.N = simBuild(sim.state);
  sim.diag = simDiagnose(sim.N);
  simDraw();
  simRenderDiag();
  simFillPing();
  if (o && o.panel) simRenderPanel(); else simRenderLive();
}

/* ---------- Рисуване на платното ---------- */
function simIssueLevel(id) {
  let lv = '';
  for (const it of sim.diag) {
    if (it.id !== id) continue;
    if (it.level === 'err') return 'err';
    if (it.level === 'warn') lv = 'warn';
  }
  return lv || 'ok';
}

function simLabelIp(d) {
  const role = simRole(d), N = sim.N;
  if (role === 'host') {
    const e = N.eff.get(simKey(d.id, 0));
    if (e.ip !== null) return simIpStr(e.ip) + (e.src === 'dhcp' ? ' (DHCP)' : e.src === 'apipa' ? ' (APIPA)' : '');
    return d.cfg.dhcp ? 'DHCP...' : '';
  }
  if (role === 'l3') {
    for (let p = 0; p < simPortCount(d.type); p++) {
      const e = N.eff.get(simKey(d.id, p));
      if (e.ip !== null) return simIpStr(e.ip);
    }
    return '';
  }
  if (role === 'ap' && d.cfg.vlan !== 1) return 'VLAN ' + d.cfg.vlan;
  return '';
}

function simDraw() {
  const g = document.getElementById('simLayer');
  if (!g) return;
  const st = sim.state;
  const byId = new Map(st.devices.map((d) => [d.id, d]));
  let html = '';
  st.links.forEach((l) => {
    const a = byId.get(l.a), b = byId.get(l.b);
    if (!a || !b) return;
    const hl = sim.hl && sim.hl.links.has(l.id);
    const selL = sim.sel && sim.sel.kind === 'link' && sim.sel.id === l.id;
    const cls = 'sim-link ' + l.kind + (hl ? (sim.hl.ok ? ' hl-ok' : ' hl-bad') : '') + (selL ? ' sel' : '');
    html += `<g data-link="${l.id}"><line class="sim-hit" x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}"/><line class="${cls}" x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}"/></g>`;
  });
  st.devices.forEach((d) => {
    const t = SIM_TYPES[d.type];
    const lv = simIssueLevel(d.id);
    const cls = 'sim-dev' + (sim.sel && sim.sel.kind === 'dev' && sim.sel.id === d.id ? ' sel' : '') + (sim.pending === d.id ? ' pend' : '');
    const ipt = simLabelIp(d);
    html += `<g class="${cls}" data-dev="${d.id}" transform="translate(${d.x - SIM_DW / 2},${d.y - SIM_DH / 2})">
      <title>${esc(d.name)} - ${esc(simTypeName(d.type))}</title>
      <rect class="sim-box" width="${SIM_DW}" height="${SIM_DH}" rx="10" style="stroke:${t.color}"/>
      <text class="sim-abbr" x="${SIM_DW / 2}" y="${SIM_DH / 2 + 7}" text-anchor="middle" style="fill:${t.color}">${t.abbr}</text>
      <circle class="sim-dot ${lv}" cx="${SIM_DW - 9}" cy="9" r="5"/>
      <text class="sim-name" x="${SIM_DW / 2}" y="${SIM_DH + 15}" text-anchor="middle">${esc(d.name)}</text>
      ${ipt ? `<text class="sim-ip" x="${SIM_DW / 2}" y="${SIM_DH + 29}" text-anchor="middle">${esc(ipt)}</text>` : ''}
    </g>`;
  });
  g.innerHTML = html;
  const empty = document.getElementById('simEmpty');
  if (empty) empty.style.display = st.devices.length ? 'none' : 'flex';
}

/* ---------- Действия върху схемата ---------- */
function simFreeSpot() {
  const st = sim.state;
  for (let y = 90; y <= SIM_H - 90; y += 110) {
    for (let x = 100; x <= SIM_W - 100; x += 130) {
      if (!st.devices.some((d) => Math.abs(d.x - x) < 90 && Math.abs(d.y - y) < 80)) return { x, y };
    }
  }
  return { x: 80 + Math.round(Math.random() * (SIM_W - 160)), y: 80 + Math.round(Math.random() * (SIM_H - 200)) };
}

function simAddDevice(type) {
  if (sim.state.devices.length >= SIM_MAX_DEVICES) {
    simSetMsg(L('Достигнат е максимумът от ' + SIM_MAX_DEVICES + ' устройства.', 'The maximum of ' + SIM_MAX_DEVICES + ' devices is reached.'), 'warn');
    return;
  }
  const pos = simFreeSpot();
  let id = 0;
  simMutate(() => { id = simNewDevice(sim.state, type, pos.x, pos.y).id; });
  sim.sel = { kind: 'dev', id };
  simSetMsg(L('Добавено: ' + sim.state.devices.find((d) => d.id === id).name + '. Мести го с влачене.', 'Added: ' + sim.state.devices.find((d) => d.id === id).name + '. Drag it to move.'), 'info');
  simDraw();
  simRenderPanel();
}

function simDeleteDevice(id) {
  const d = sim.state.devices.find((x) => x.id === id);
  if (!d) return;
  simMutate(() => {
    sim.state.devices = sim.state.devices.filter((x) => x.id !== id);
    sim.state.links = sim.state.links.filter((l) => l.a !== id && l.b !== id);
  });
  if (sim.sel && sim.sel.kind === 'dev' && sim.sel.id === id) sim.sel = null;
  if (sim.pending === id) sim.pending = null;
  simSetMsg(L('Изтрито: ' + d.name + '. Можеш да върнеш с „Върни“.', 'Deleted: ' + d.name + '. You can bring it back with "Undo".'), 'info');
  simDraw();
  simRenderPanel();
  simFillPing();
}

function simDeleteLink(id) {
  simMutate(() => { sim.state.links = sim.state.links.filter((l) => l.id !== id); });
  if (sim.sel && sim.sel.kind === 'link' && sim.sel.id === id) sim.sel = null;
  simSetMsg(L('Връзката е изтрита.', 'The link was deleted.'), 'info');
  simDraw();
  simRenderPanel();
}

function simConnect(aId, bId, kind) {
  const probe = JSON.parse(JSON.stringify(sim.state));
  const res = simLink(probe, aId, bId, kind);
  if (res.err) { simSetMsg(simLinkError(res), 'warn'); return false; }
  simMutate(() => { simLink(sim.state, aId, bId, kind); });
  const a = sim.state.devices.find((d) => d.id === aId), b = sim.state.devices.find((d) => d.id === bId);
  simSetMsg(L('Свързани: ' + a.name + ' ↔ ' + b.name + (kind === 'wifi' ? ' (Wi-Fi).' : ' (кабел).'), 'Connected: ' + a.name + ' ↔ ' + b.name + (kind === 'wifi' ? ' (Wi-Fi).' : ' (cable).')), 'ok');
  return true;
}

function simLoadTemplate(id) {
  const t = SIM_TEMPLATES.find((x) => x.id === id);
  if (!t) return;
  simPushUndo();
  sim.state = simClean(simTemplate(id));
  sim.sel = null; sim.pending = null;
  simSave();
  simClearPing();
  simRefresh({ panel: true });
  simSetMsg(L(t.hintBg, t.hintEn), 'info');
}

function simUndo() {
  const snap = sim.undo.pop();
  if (!snap) return;
  try { sim.state = simClean(JSON.parse(snap)); } catch (e) { return; }
  if (sim.sel && !(sim.sel.kind === 'dev' ? sim.state.devices.some((d) => d.id === sim.sel.id) : sim.state.links.some((l) => l.id === sim.sel.id))) sim.sel = null;
  sim.pending = null;
  simSave();
  simClearPing();
  const b = document.getElementById('simUndo');
  if (b) b.disabled = sim.undo.length === 0;
  simRefresh({ panel: true });
  simSetMsg(L('Върнах последната промяна.', 'Last change undone.'), 'info');
}

/* ---------- Платно: мишка и пръст ---------- */
function simBindCanvas(svg) {
  const toSvg = (e) => {
    const m = svg.getScreenCTM();
    if (!m) return { x: 0, y: 0 };
    const pt = svg.createSVGPoint();
    pt.x = e.clientX; pt.y = e.clientY;
    const p = pt.matrixTransform(m.inverse());
    return { x: p.x, y: p.y };
  };
  let drag = null;

  svg.addEventListener('pointerdown', (e) => {
    const devEl = e.target.closest('[data-dev]');
    const linkEl = e.target.closest('[data-link]');
    if (devEl) {
      const id = Number(devEl.getAttribute('data-dev'));
      const d = sim.state.devices.find((x) => x.id === id);
      if (!d) return;
      e.preventDefault();
      if (sim.tool === 'select') {
        sim.sel = { kind: 'dev', id };
        const p = toSvg(e);
        drag = { id, dx: p.x - d.x, dy: p.y - d.y, moved: false, snap: JSON.stringify(sim.state), sx: e.clientX, sy: e.clientY };
        try { svg.setPointerCapture(e.pointerId); } catch (err) {}
        simDraw();
        simRenderPanel();
      } else if (sim.tool === 'delete') {
        simDeleteDevice(id);
      } else {
        if (sim.pending === null) {
          sim.pending = id;
          simSetMsg(L('Избрано: ' + d.name + '. Сега натисни второто устройство.', 'Selected: ' + d.name + '. Now click the second device.'), 'info');
        } else if (sim.pending === id) {
          sim.pending = null;
          simSetMsg('', 'info');
        } else {
          const first = sim.pending;
          sim.pending = null;
          simConnect(first, id, sim.tool === 'wifi' ? 'wifi' : 'cable');
        }
        simDraw();
      }
    } else if (linkEl) {
      const id = Number(linkEl.getAttribute('data-link'));
      e.preventDefault();
      if (sim.tool === 'delete') simDeleteLink(id);
      else if (sim.tool === 'select') { sim.sel = { kind: 'link', id }; simDraw(); simRenderPanel(); }
    } else {
      if (sim.tool === 'select') { sim.sel = null; simDraw(); simRenderPanel(); }
      else if (sim.pending !== null) { sim.pending = null; simSetMsg('', 'info'); simDraw(); }
    }
  });

  svg.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const d = sim.state.devices.find((x) => x.id === drag.id);
    if (!d) return;
    if (!drag.moved && Math.abs(e.clientX - drag.sx) + Math.abs(e.clientY - drag.sy) < 4) return;
    drag.moved = true;
    const p = toSvg(e);
    d.x = Math.round(simClamp(p.x - drag.dx, SIM_DW / 2 + 4, SIM_W - SIM_DW / 2 - 4));
    d.y = Math.round(simClamp(p.y - drag.dy, SIM_DH / 2 + 6, SIM_H - SIM_DH / 2 - 36));
    simDraw();
  });

  const end = () => {
    if (!drag) return;
    if (drag.moved) { simPushUndo(drag.snap); simSave(); }
    drag = null;
  };
  svg.addEventListener('pointerup', end);
  svg.addEventListener('pointercancel', end);
}

/* ---------- Панел за настройки ---------- */
function simConnText(d, p) {
  const S = sim.N.S;
  const ls = simLinksAt(S, d.id, p);
  if (!ls.length) return L('свободен', 'free');
  if (simRole(d) === 'ap' && p === 1) return L(ls.length + ' Wi-Fi клиента', ls.length + ' Wi-Fi clients');
  const l = ls[0];
  const near = l.a === d.id && l.ap === p;
  const o = S.devs.get(near ? l.b : l.a), op = near ? l.bp : l.ap;
  const label = simRole(o) === 'host' ? '' : ' (' + simPortName(o, op) + ')';
  return '→ ' + o.name + label + (l.kind === 'wifi' ? ' Wi-Fi' : '');
}

function simLiveHtml(d) {
  const N = sim.N;
  const role = simRole(d);
  if (role !== 'host') return '';
  const e = N.eff.get(simKey(d.id, 0));
  const lines = [];
  if (e.ip !== null) {
    lines.push('IP: <b>' + esc(simCidr(e.ip, e.mask)) + '</b>');
    lines.push('Gateway: <b>' + esc(e.gw !== null ? simIpStr(e.gw) : L('няма', 'none')) + '</b>');
    lines.push(esc(e.src === 'dhcp' ? L('Получен автоматично от DHCP сървър ' + e.server + '.', 'Received automatically from DHCP server ' + e.server + '.')
      : e.src === 'apipa' ? L('Няма DHCP сървър - взет е адрес 169.254.x.x (APIPA).', 'No DHCP server - an address 169.254.x.x (APIPA) was taken.')
        : L('Въведен ръчно.', 'Entered manually.')));
  } else if (d.cfg.dhcp && !simLinksAt(N.S, d.id, 0).length) {
    lines.push(esc(L('Няма кабел или Wi-Fi - не може да получи адрес.', 'No cable or Wi-Fi - cannot get an address.')));
  } else {
    lines.push(esc(e.problem ? d.name + ' ' + simProblemText(e.problem) + '.' : L('Няма IP адрес.', 'No IP address.')));
  }
  if (e.gwProblem) lines.push('<span class="sim-bad">' + esc(simProblemText(e.gwProblem)) + '</span>');
  return lines.join('<br>');
}

function simRenderLive() {
  const el = document.getElementById('simLive');
  if (!el || !sim.sel || sim.sel.kind !== 'dev') return;
  const d = sim.state.devices.find((x) => x.id === sim.sel.id);
  if (d) el.innerHTML = simLiveHtml(d);
}

function simRenderPanel() {
  const box = document.getElementById('simPanel');
  if (!box) return;
  const st = sim.state;
  if (!sim.sel) {
    box.innerHTML = `<h2>${esc(L('Настройки', 'Settings'))}</h2>
      <p class="hint" style="margin-top:0">${esc(L('Натисни устройство на картата (в режим „Избор“), за да го настроиш: IP адрес, маска, gateway, DHCP, VLAN...', 'Click a device on the canvas (in "Select" mode) to configure it: IP address, mask, gateway, DHCP, VLAN...'))}</p>`;
    return;
  }
  if (sim.sel.kind === 'link') {
    const l = st.links.find((x) => x.id === sim.sel.id);
    if (!l) { sim.sel = null; return simRenderPanel(); }
    const a = st.devices.find((d) => d.id === l.a), b = st.devices.find((d) => d.id === l.b);
    box.innerHTML = `<h2>${esc(l.kind === 'wifi' ? L('Wi-Fi връзка', 'Wi-Fi link') : L('Кабел', 'Cable'))}</h2>
      <p>${esc(a.name)} (${esc(simPortName(a, l.ap))}) ↔ ${esc(b.name)} (${esc(simPortName(b, l.bp))})</p>
      <button class="btn danger" type="button" data-act="dellink">${esc(L('Изтрий връзката', 'Delete link'))}</button>`;
    return;
  }
  const d = st.devices.find((x) => x.id === sim.sel.id);
  if (!d) { sim.sel = null; return simRenderPanel(); }
  const role = simRole(d);
  let uid = 0;
  const inp = (label, path, val, o) => {
    const id = 'sf' + (uid++), num = o && o.num;
    return `<div class="field"><label for="${id}">${esc(label)}</label>
      <input id="${id}" type="${num ? 'number' : 'text'}" data-f="${path}" data-t="${num ? 'int' : 'str'}" ${num ? 'min="1" max="4094" step="1" data-r="1"' : 'maxlength="40" autocomplete="off" spellcheck="false"'} value="${esc(String(val))}" ${o && o.ph ? 'placeholder="' + esc(o.ph) + '"' : ''} ${o && o.dis ? 'disabled' : ''}></div>`;
  };
  const chk = (label, path, val, dis) => `<label class="sim-check"><input type="checkbox" data-f="${path}" data-t="bool" data-r="1" ${val ? 'checked' : ''} ${dis ? 'disabled' : ''}><span>${esc(label)}</span></label>`;
  const selBox = (label, path, val, opts) => {
    const id = 'sf' + (uid++);
    return `<div class="field"><label for="${id}">${esc(label)}</label><select id="${id}" data-f="${path}" data-t="mode" data-r="1">${opts.map((o) => `<option value="${o[0]}" ${o[0] === val ? 'selected' : ''}>${esc(o[1])}</option>`).join('')}</select></div>`;
  };

  let body = '';
  if (role === 'host') {
    const c = d.cfg;
    body += chk(L('Получавай адрес автоматично (DHCP)', 'Get an address automatically (DHCP)'), 'cfg.dhcp', c.dhcp, d.type === 'server' && c.srv.on);
    if (!c.dhcp) {
      body += `<div class="form-row" style="margin-top:10px">${inp('IP', 'cfg.ip', c.ip, { ph: '192.168.1.10' })}${inp(L('Маска', 'Mask'), 'cfg.mask', c.mask, { ph: '255.255.255.0' })}</div>
        <div style="margin-top:10px">${inp('Gateway', 'cfg.gw', c.gw, { ph: '192.168.1.1' })}</div>`;
    }
    body += `<div class="sim-live" id="simLive">${simLiveHtml(d)}</div>`;
    if (d.type === 'server') {
      body += `<h3 class="sim-h">${esc(L('DHCP сървър', 'DHCP server'))}</h3>`;
      body += chk(L('Този сървър раздава IP адреси', 'This server hands out IP addresses'), 'cfg.srv.on', c.srv.on);
      if (c.srv.on) {
        body += `<p class="hint">${esc(L('Сървърът трябва да има собствен IP адрес (по-горе) и пул от адреси в същата мрежа.', 'The server needs its own IP address (above) and a pool of addresses in the same network.'))}</p>
          <div class="form-row">${inp(L('Пул от', 'Pool from'), 'cfg.srv.start', c.srv.start, { ph: '192.168.1.100' })}${inp(L('Пул до', 'Pool to'), 'cfg.srv.end', c.srv.end, { ph: '192.168.1.150' })}</div>`;
      }
    }
  } else if (role === 'l3') {
    d.cfg.ifaces.forEach((f, p) => {
      const linked = simLinksAt(sim.N.S, d.id, p).length > 0;
      body += `<details class="sim-iface" ${linked || f.ip ? 'open' : ''}><summary>eth${p} - ${esc(simConnText(d, p))}</summary>
        <div class="form-row" style="margin-top:8px">${inp('IP', 'cfg.ifaces.' + p + '.ip', f.ip, { ph: '192.168.1.1' })}${inp(L('Маска', 'Mask'), 'cfg.ifaces.' + p + '.mask', f.mask, { ph: '255.255.255.0' })}</div>
        ${chk(L('DHCP сървър на този порт', 'DHCP server on this port'), 'cfg.ifaces.' + p + '.dhcp.on', f.dhcp.on)}
        ${f.dhcp.on ? `<div class="form-row">${inp(L('Пул от', 'Pool from'), 'cfg.ifaces.' + p + '.dhcp.start', f.dhcp.start, { ph: '192.168.1.100' })}${inp(L('Пул до', 'Pool to'), 'cfg.ifaces.' + p + '.dhcp.end', f.dhcp.end, { ph: '192.168.1.150' })}</div>` : ''}
      </details>`;
    });
    body += `<h3 class="sim-h">${esc(L('Статични маршрути', 'Static routes'))}</h3>
      <p class="hint" style="margin-top:0">${esc(L('„Към мрежа X изпрати през рутер Y.“ За всичко останало можеш да сложиш мрежа 0.0.0.0 с маска 0.0.0.0 (маршрут по подразбиране).', '"To network X send through router Y." For everything else you can use network 0.0.0.0 with mask 0.0.0.0 (default route).'))}</p>`;
    d.cfg.routes.forEach((r, i) => {
      body += `<div class="sim-route"><div class="form-row">${inp(L('Мрежа', 'Network'), 'cfg.routes.' + i + '.net', r.net, { ph: '10.0.2.0' })}${inp(L('Маска', 'Mask'), 'cfg.routes.' + i + '.mask', r.mask, { ph: '255.255.255.0' })}${inp(L('През (IP)', 'Via (IP)'), 'cfg.routes.' + i + '.via', r.via, { ph: '10.0.0.2' })}
        <button class="btn secondary small" type="button" data-act="delroute" data-i="${i}">${esc(L('Махни', 'Remove'))}</button></div></div>`;
    });
    if (d.cfg.routes.length < 20) body += `<button class="btn secondary small" type="button" data-act="addroute" style="margin-top:8px">${esc(L('+ Добави маршрут', '+ Add route'))}</button>`;
    if (d.type === 'firewall') body += `<h3 class="sim-h">${esc(L('Защита', 'Protection'))}</h3>${chk(L('Блокирай ping (ICMP) през защитната стена', 'Block ping (ICMP) through the firewall'), 'cfg.blockIcmp', d.cfg.blockIcmp)}`;
  } else if (role === 'sw') {
    body += `<p class="hint" style="margin-top:0">${esc(L('Access = порт за компютър в един VLAN. Trunk = порт между суичове/към AP, пренася всички VLAN.', 'Access = a port for a computer in one VLAN. Trunk = a port between switches/to an AP, carries all VLANs.'))}</p><div class="sim-ports">`;
    d.cfg.ports.forEach((pc, p) => {
      body += `<div class="sim-port"><div class="sim-port-h">${esc(L('Порт ', 'Port ') + (p + 1))} <span class="muted">${esc(simConnText(d, p))}</span></div>
        <div class="form-row">${selBox(L('Режим', 'Mode'), 'cfg.ports.' + p + '.mode', pc.mode, [['access', 'Access'], ['trunk', 'Trunk']])}
        ${pc.mode === 'access' ? inp('VLAN', 'cfg.ports.' + p + '.vlan', pc.vlan, { num: true }) : `<div class="field"><label>VLAN</label><div class="sim-note">${esc(L('всички', 'all'))}</div></div>`}</div></div>`;
    });
    body += '</div>';
  } else {
    body += `<p class="hint" style="margin-top:0">${esc(L('Access Point е мост между кабела (LAN) и Wi-Fi. Свържи го с кабел към суич или рутер; лаптопите се свързват с инструмента „Wi-Fi“.', 'An Access Point is a bridge between the cable (LAN) and Wi-Fi. Connect it by cable to a switch or router; laptops connect with the "Wi-Fi" tool.'))}</p>
      ${inp(L('VLAN на Wi-Fi мрежата', 'VLAN of the Wi-Fi network'), 'cfg.vlan', d.cfg.vlan, { num: true })}
      <p class="hint">${esc(L('VLAN различен от 1 работи само ако кабелът на AP-то води към trunk порт на суич.', 'A VLAN other than 1 only works if the AP cable leads to a trunk port of a switch.'))}</p>
      <ul class="sim-ports-list"><li>LAN: ${esc(simConnText(d, 0))}</li><li>Wi-Fi: ${esc(simConnText(d, 1))}</li></ul>`;
  }

  const portsInfo = role === 'host'
    ? `<p class="hint">${esc(L('Връзка: ', 'Link: '))}${esc(simConnText(d, 0))}</p>` : '';

  box.innerHTML = `<h2>${esc(d.name)} <span class="muted">· ${esc(simTypeName(d.type))}</span></h2>
    ${inp(L('Име', 'Name'), 'name', d.name, {})}
    <div class="sim-body">${body}</div>${portsInfo}
    <div class="form-row" style="margin-top:14px"><button class="btn danger" type="button" data-act="deldev">${esc(L('Изтрий устройството', 'Delete device'))}</button></div>`;
  simIcons();
}

function simSetField(d, path, t, raw) {
  const parts = path.split('.');
  if (parts[0] !== 'name' && parts[0] !== 'cfg') return false;
  let obj = d;
  for (let i = 0; i < parts.length - 1; i++) {
    if (obj === null || typeof obj !== 'object' || !Object.prototype.hasOwnProperty.call(obj, parts[i])) return false;
    obj = obj[parts[i]];
  }
  const key = parts[parts.length - 1];
  if (obj === null || typeof obj !== 'object' || !Object.prototype.hasOwnProperty.call(obj, key)) return false;
  if (t === 'bool') {
    obj[key] = raw === true;
    if (path === 'cfg.srv.on' && raw === true) d.cfg.dhcp = false;
  } else if (t === 'int') {
    const n = Math.round(Number(raw));
    obj[key] = Number.isFinite(n) ? simClamp(n, 1, 4094) : obj[key];
  } else if (t === 'mode') {
    obj[key] = raw === 'trunk' ? 'trunk' : 'access';
  } else if (path === 'name') {
    const v = simStr(raw, 24);
    if (v) obj[key] = v;
  } else {
    obj[key] = simStr(raw, 40);
  }
  return true;
}

function simBindPanel(box) {
  box.addEventListener('change', (e) => {
    const el = e.target.closest('[data-f]');
    if (!el || !sim.sel || sim.sel.kind !== 'dev') return;
    const d = sim.state.devices.find((x) => x.id === sim.sel.id);
    if (!d) return;
    const t = el.getAttribute('data-t');
    const raw = t === 'bool' ? el.checked : el.value;
    const path = el.getAttribute('data-f');
    simMutate(() => { simSetField(d, path, t, raw); }, { panel: el.getAttribute('data-r') === '1' || path === 'name' });
  });
  box.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const act = b.getAttribute('data-act');
    if (act === 'dellink' && sim.sel && sim.sel.kind === 'link') return simDeleteLink(sim.sel.id);
    if (!sim.sel || sim.sel.kind !== 'dev') return;
    const d = sim.state.devices.find((x) => x.id === sim.sel.id);
    if (!d) return;
    if (act === 'deldev') return simDeleteDevice(d.id);
    if (act === 'addroute') simMutate(() => { if (d.cfg.routes.length < 20) d.cfg.routes.push({ net: '', mask: '255.255.255.0', via: '' }); }, { panel: true });
    if (act === 'delroute') simMutate(() => { d.cfg.routes.splice(Number(b.getAttribute('data-i')), 1); }, { panel: true });
  });
}

/* ---------- Ping ---------- */
function simFillPing() {
  const selEl = document.getElementById('simSrc'), dl = document.getElementById('simIps');
  if (!selEl || !dl) return;
  const N = sim.N, st = sim.state;
  const srcs = st.devices.filter((d) => simRole(d) === 'host' || simRole(d) === 'l3');
  if (!srcs.some((d) => String(d.id) === sim.pingSrc)) sim.pingSrc = srcs.length ? String(srcs[0].id) : '';
  selEl.innerHTML = srcs.length
    ? srcs.map((d) => `<option value="${d.id}" ${String(d.id) === sim.pingSrc ? 'selected' : ''}>${esc(d.name)}</option>`).join('')
    : `<option value="">${esc(L('(добави компютър или рутер)', '(add a PC or router)'))}</option>`;
  let opts = '';
  N.eff.forEach((e, k) => {
    if (e.ip === null) return;
    const d = N.S.devs.get(Number(k.split(':')[0]));
    opts += `<option value="${simIpStr(e.ip)}" label="${esc(d.name)}"></option>`;
  });
  dl.innerHTML = opts;
}

function simShowPing(res) {
  const out = document.getElementById('simPingOut');
  if (!out) return;
  const icon = { ok: '✓', bad: '✗', info: '•' };
  const steps = res.steps.map((s) => s.k === 'sep'
    ? `<li class="sep">${esc(s.t)}</li>`
    : `<li class="${s.k}"><span class="ic">${icon[s.k]}</span><span>${esc(s.t)}</span></li>`).join('');
  let verdict;
  if (res.ok) {
    verdict = `<div class="sim-verdict ok"><b>${esc(L('✓ Ping успешен.', '✓ Ping successful.'))}</b> ${esc(L('Пакетът стигна и отговорът се върна. Преминати рутери: ' + res.hops + '.', 'The packet arrived and the reply came back. Routers passed: ' + res.hops + '.'))}</div>`;
  } else {
    const f = res.fail || simFail('default', {});
    verdict = `<div class="sim-verdict bad"><b>${esc(L('✗ Ping неуспешен.', '✗ Ping failed.'))}</b> ${esc(f.text)}
      ${f.why ? `<p><b>${esc(L('Защо?', 'Why?'))}</b> ${esc(f.why)}</p>` : ''}
      ${f.fix.length ? `<p><b>${esc(L('Как да го оправиш:', 'How to fix it:'))}</b></p><ul>${f.fix.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}</div>`;
  }
  out.innerHTML = verdict + `<h3 class="sim-h">${esc(L('Какво стана стъпка по стъпка', 'What happened step by step'))}</h3><ul class="sim-steps">${steps}</ul>`;
}

function simRunPing() {
  const src = Number(sim.pingSrc);
  const dstEl = document.getElementById('simDst');
  sim.pingDst = dstEl ? dstEl.value : sim.pingDst;
  if (!src) { simSetMsg(L('Първо добави компютър или рутер.', 'First add a PC or router.'), 'warn'); return; }
  sim.N = simBuild(sim.state);
  const res = simPing(sim.N, src, sim.pingDst);
  sim.hl = { ok: res.ok, links: new Set(res.links) };
  simShowPing(res);
  simDraw();
}

/* ---------- Проверка на мрежата ---------- */
function simRenderDiag() {
  const box = document.getElementById('simDiag');
  if (!box) return;
  const lbl = { err: L('Грешка', 'Error'), warn: L('Внимание', 'Warning'), info: L('Информация', 'Info') };
  box.innerHTML = sim.diag.length
    ? `<ul class="sim-diag">${sim.diag.map((it) => `<li class="${it.level}" data-sel="${it.id}"><span class="badge">${esc(lbl[it.level])}</span><span>${esc(it.text)}</span></li>`).join('')}</ul>`
    : `<p class="hint" style="margin:0">${esc(sim.state.devices.length ? L('✓ Не намерих проблеми в настройките.', '✓ I found no problems in the settings.') : L('Още няма устройства.', 'No devices yet.'))}</p>`;
}

/* ---------- Страницата ---------- */
function renderSim(view) {
  const saved = simLoad();
  const fresh = saved === null;
  sim.state = saved || simClean(simTemplate('home'));
  sim.sel = null; sim.pending = null; sim.hl = null; sim.tool = 'select'; sim.undo = []; sim.msg = null;
  if (fresh) simSave();

  const palette = SIM_ORDER.map((t) => `<button class="sim-add" type="button" data-add="${t}" title="${esc(simTypeName(t))}"><i data-lucide="${SIM_TYPES[t].icon}"></i><span>${esc(simTypeName(t))}</span></button>`).join('');
  const tools = [
    ['select', 'mouse-pointer-2', L('Избор', 'Select')],
    ['cable', 'cable', L('Кабел', 'Cable')],
    ['wifi', 'wifi', 'Wi-Fi'],
    ['delete', 'trash-2', L('Изтрий', 'Delete')]
  ].map((t) => `<button class="sim-tool ${t[0] === 'select' ? 'active' : ''}" type="button" data-tool="${t[0]}"><i data-lucide="${t[1]}"></i><span>${esc(t[2])}</span></button>`).join('');

  view.innerHTML = `
    <span data-na-marker="sim" hidden></span>
    <p class="lead">${esc(L(
      'Построй мрежа от рутери, суичове, компютри и Access Point-и, настрой ги и пусни ping. Симулаторът проверява настройките като истинска мрежа и ти казва ПРЕДИ какво не е наред. Нищо не излиза в интернет - това е учебна площадка.',
      'Build a network from routers, switches, computers and Access Points, configure them and run a ping. The simulator checks the settings like a real network and tells you what is wrong. Nothing goes to the internet - this is a learning playground.'))}</p>

    <div class="card">
      <div class="sim-row"><span class="sim-lbl">${esc(L('Добави устройство:', 'Add a device:'))}</span><div class="sim-pal">${palette}</div></div>
      <div class="sim-row"><span class="sim-lbl">${esc(L('Инструмент:', 'Tool:'))}</span><div class="sim-pal">${tools}</div>
        <button class="btn secondary small" type="button" id="simUndo" disabled>${esc(L('Върни', 'Undo'))}</button>
      </div>
      <div class="sim-row"><span class="sim-lbl">${esc(L('Примерна схема:', 'Example:'))}</span>
        <select id="simTpl">${SIM_TEMPLATES.map((t) => `<option value="${t.id}">${esc(L(t.bg, t.en))}</option>`).join('')}</select>
        <button class="btn secondary small" type="button" id="simTplBtn">${esc(L('Зареди', 'Load'))}</button>
        <button class="btn secondary small" type="button" id="simClear">${esc(L('Изчисти всичко', 'Clear all'))}</button>
      </div>
    </div>

    <div class="sim-layout">
      <div class="card sim-canvas-card">
        <div id="simMsg" class="sim-msg hide"></div>
        <div class="sim-canvas">
          <svg id="simSvg" class="sim-svg" viewBox="0 0 ${SIM_W} ${SIM_H}" role="img" aria-label="${esc(L('Мрежова схема', 'Network diagram'))}">
            <g id="simLayer"></g>
          </svg>
          <div id="simEmpty" class="sim-empty">${esc(L('Празна схема. Добави устройства от лентата горе или зареди примерна схема.', 'Empty diagram. Add devices from the bar above or load an example.'))}</div>
        </div>
        <div class="legend sim-legend">
          <span><i class="legend-dot" style="background:#22c55e"></i>${esc(L('без проблем', 'no problem'))}</span>
          <span><i class="legend-dot" style="background:#f59e0b"></i>${esc(L('внимание', 'warning'))}</span>
          <span><i class="legend-dot" style="background:#ef4444"></i>${esc(L('грешка в настройките', 'configuration error'))}</span>
          <span><i class="sim-line-key"></i>${esc(L('кабел', 'cable'))}</span>
          <span><i class="sim-line-key wifi"></i>Wi-Fi</span>
        </div>
      </div>
      <div class="card sim-panel" id="simPanel"></div>
    </div>

    <h2 class="section-title">${esc(L('Ping - провери дали две устройства се виждат', 'Ping - check if two devices can see each other'))}</h2>
    <div class="card">
      <div class="form-row">
        <div class="field"><label for="simSrc">${esc(L('От устройство', 'From device'))}</label><select id="simSrc"></select></div>
        <div class="field"><label for="simDst">${esc(L('Към IP адрес', 'To IP address'))}</label><input id="simDst" type="text" list="simIps" maxlength="40" placeholder="192.168.1.10" autocomplete="off" spellcheck="false"><datalist id="simIps"></datalist></div>
        <button class="btn" type="button" id="simPingBtn">Ping</button>
      </div>
      <p class="hint">${esc(L('Съвет: кликни в полето „Към IP адрес“ и избери адрес от списъка с устройствата в схемата.', 'Tip: click the "To IP address" field and pick an address from the list of devices in the diagram.'))}</p>
      <div id="simPingOut"></div>
    </div>

    <h2 class="section-title">${esc(L('Проверка на мрежата (автоматично)', 'Network check (automatic)'))}</h2>
    <div class="card" id="simDiag"></div>

    <h2 class="section-title">${esc(L('Как да го ползваш и какво значи всичко', 'How to use it and what everything means'))}</h2>
    <div class="card">
      <details open><summary class="sim-sum">${esc(L('Как да го ползваш (5 стъпки)', 'How to use it (5 steps)'))}</summary>
        <ol class="sim-learn">
          <li>${esc(L('Добави устройства с бутоните горе (например Рутер, Суич и два Компютъра). Мести ги с влачене.', 'Add devices with the buttons above (for example a Router, a Switch and two Computers). Drag them to move.'))}</li>
          <li>${esc(L('Избери „Кабел“, натисни първото устройство, после второто - свързват се. За безжична връзка избери „Wi-Fi“ (между Access Point и компютър/лаптоп).', 'Choose "Cable", click the first device, then the second - they connect. For a wireless link choose "Wi-Fi" (between an Access Point and a computer/laptop).'))}</li>
          <li>${esc(L('Върни се на „Избор“, натисни устройство и го настрой отдясно (IP адрес, маска, gateway...).', 'Go back to "Select", click a device and configure it on the right (IP address, mask, gateway...).'))}</li>
          <li>${esc(L('Долу избери „От устройство“, напиши „Към IP адрес“ и натисни Ping. Симулаторът показва какво става стъпка по стъпка и защо не минава.', 'Below choose "From device", type the "To IP address" and press Ping. The simulator shows what happens step by step and why it fails.'))}</li>
          <li>${esc(L('Цветните точки на устройствата показват грешки в настройките. Грешка е винаги възможност да се научиш - пробвай схемите „с грешка“ от примерите.', 'The coloured dots on the devices show configuration errors. A mistake is always a chance to learn - try the "with mistake" examples.'))}</li>
        </ol>
      </details>
      <details><summary class="sim-sum">${esc(L('Какво значат думите', 'What the words mean'))}</summary>
        <ul class="sim-learn">
          <li><b>${esc(L('IP адрес', 'IP address'))}</b> - ${esc(L('адресът на устройството, като адрес на къща (напр. 192.168.1.10).', 'the address of the device, like a house address (e.g. 192.168.1.10).'))}</li>
          <li><b>${esc(L('Маска', 'Mask'))}</b> - ${esc(L('показва кои адреси са „на същата улица“ (в същата мрежа). При 255.255.255.0 първите три числа трябва да са еднакви.', 'shows which addresses are "on the same street" (in the same network). With 255.255.255.0 the first three numbers must match.'))}</li>
          <li><b>Gateway</b> - ${esc(L('вратата към другите улици: адресът на рутера. Без него устройството говори само със своята мрежа.', 'the door to other streets: the router address. Without it the device only talks to its own network.'))}</li>
          <li><b>DHCP</b> - ${esc(L('раздава адреси автоматично, за да не ги пишеш на ръка. Ако няма DHCP сървър, устройството си взема адрес 169.254.x.x (APIPA).', 'hands out addresses automatically so you do not type them. If there is no DHCP server, the device takes an address 169.254.x.x (APIPA).'))}</li>
          <li><b>VLAN</b> - ${esc(L('разделя един суич на няколко отделни мрежи. Устройства в различни VLAN не се виждат, дори да са на един и същ суич.', 'splits one switch into several separate networks. Devices in different VLANs cannot see each other even on the same switch.'))}</li>
          <li><b>${esc(L('Суич', 'Switch'))}</b> ${esc(L('свързва устройства в една мрежа.', 'connects devices in one network.'))} <b>${esc(L('Рутер', 'Router'))}</b> ${esc(L('свързва различни мрежи. ', 'connects different networks. '))}<b>Access Point</b> ${esc(L('дава Wi-Fi. ', 'gives Wi-Fi. '))}<b>${esc(L('Защитна стена', 'Firewall'))}</b> ${esc(L('пуска или блокира трафик.', 'allows or blocks traffic.'))}</li>
          <li><b>ARP</b> - ${esc(L('устройството вика „кой има този IP?“ и този с адреса отговаря.', 'the device shouts "who has this IP?" and the one with the address answers.'))} <b>TTL</b> - ${esc(L('брояч, който спира пакетите да се въртят вечно.', 'a counter that stops packets from circling forever.'))}</li>
          <li><b>Ping</b> - ${esc(L('праща „въпрос“ и чака „отговор“. Ако се върне отговор, двете устройства се виждат в двете посоки.', 'sends a "question" and waits for an "answer". If the answer comes back, the two devices see each other in both directions.'))}</li>
        </ul>
        <p class="hint">${esc(L('Важно: това е опростен учебен симулатор. Истинските мрежи имат още много неща (NAT, STP, подинтерфейси...). Не го ползвай вместо проверка на истинската техника.', 'Important: this is a simplified learning simulator. Real networks have many more things (NAT, STP, sub-interfaces...). Do not use it instead of checking the real equipment.'))}</p>
      </details>
    </div>`;

  const q = (s) => view.querySelector(s);
  const svg = q('#simSvg');
  simBindCanvas(svg);
  simBindPanel(q('#simPanel'));

  view.querySelectorAll('[data-add]').forEach((b) => b.addEventListener('click', () => simAddDevice(b.getAttribute('data-add'))));
  view.querySelectorAll('[data-tool]').forEach((b) => b.addEventListener('click', () => {
    sim.tool = b.getAttribute('data-tool');
    sim.pending = null;
    view.querySelectorAll('[data-tool]').forEach((x) => x.classList.toggle('active', x === b));
    svg.setAttribute('data-tool', sim.tool);
    const hint = { select: '', cable: L('Кабел: натисни първото устройство, после второто.', 'Cable: click the first device, then the second.'), wifi: L('Wi-Fi: натисни Access Point и после компютър или лаптоп.', 'Wi-Fi: click an Access Point and then a PC or laptop.'), delete: L('Изтриване: натисни устройство или кабел, за да го махнеш.', 'Delete: click a device or a cable to remove it.') }[sim.tool];
    simSetMsg(hint, 'info');
    simDraw();
  }));
  q('#simUndo').addEventListener('click', simUndo);
  q('#simTpl').addEventListener('change', (e) => { sim.tpl = e.target.value; });
  q('#simTplBtn').addEventListener('click', () => simLoadTemplate(q('#simTpl').value));
  q('#simClear').addEventListener('click', () => {
    simPushUndo();
    sim.state = simClean(null);
    sim.sel = null; sim.pending = null;
    simSave(); simClearPing();
    simRefresh({ panel: true });
    simSetMsg(L('Схемата е изчистена. Можеш да я върнеш с „Върни“.', 'The diagram was cleared. You can bring it back with "Undo".'), 'info');
  });
  q('#simSrc').addEventListener('change', (e) => { sim.pingSrc = e.target.value; });
  q('#simDst').addEventListener('input', (e) => { sim.pingDst = e.target.value; });
  q('#simDst').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); simRunPing(); } });
  q('#simPingBtn').addEventListener('click', simRunPing);
  q('#simDiag').addEventListener('click', (e) => {
    const li = e.target.closest('[data-sel]');
    if (!li) return;
    const id = Number(li.getAttribute('data-sel'));
    if (sim.state.devices.some((d) => d.id === id)) { sim.sel = { kind: 'dev', id }; simDraw(); simRenderPanel(); }
  });

  const dst = q('#simDst');
  if (dst) dst.value = sim.pingDst;
  simRefresh({ panel: true });
  if (fresh) simSetMsg(L(SIM_TEMPLATES[0].hintBg, SIM_TEMPLATES[0].hintEn), 'info');
  simIcons();
}