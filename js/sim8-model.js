/* ============================================================
   NETASSIST - Етап 8 (файл 1 от 6): нови устройства и модел
   Добавя към симулатора: Интернет (доставчик), ONT, NAT, PoE суич,
   IP камера и IP телефон, стенна розетка, пач панел, дължини на кабели,
   стени и по-реалистично Wi-Fi.
   Зарежда се СЛЕД sim.js. Не променя sim.js - допълва го.
   Учебен симулатор: стойностите са примерни, не са измервания.
   ============================================================ */

const SIM8_MAX_DEVICES = 60;
const SIM8_MAX_COPPER = 100;          // метри (мед, всичко заедно: кабел + пач кабели)
const SIM8_WARN_COPPER = 90;
const SIM8_M_PER_PX = 0.06;           // 1 точка на платното = 6 см (платното е ~54 м широко)
const SIM8_ISP_NET = '203.0.113';     // адреси за примери (TEST-NET-3), не са истински
const SIM8_INET = { '8.8.8.8': 'Google DNS', '1.1.1.1': 'Cloudflare DNS', '9.9.9.9': 'Quad9 DNS', '208.67.222.222': 'OpenDNS' };
const SIM8_WALL_LOSS = { '2.4': { drywall: 3, concrete: 9 }, '5': { drywall: 4, concrete: 14 } };
const SIM8_CH24 = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13];
const SIM8_CH5 = [36, 40, 44, 48];

/* ---------- Нови видове устройства ---------- */
Object.assign(SIM_TYPES, {
  poeswitch: { bg: 'PoE суич',              en: 'PoE switch',          abbr: 'PoE', color: '#16a34a', ports: 8,  role: 'sw',   icon: 'zap',   poe: true },
  camera:    { bg: 'IP камера',             en: 'IP camera',           abbr: 'CAM', color: '#fb7185', ports: 1,  role: 'host', icon: 'video', poeW: 7 },
  phone:     { bg: 'IP телефон',            en: 'IP phone',            abbr: 'TEL', color: '#f472b6', ports: 1,  role: 'host', icon: 'phone', poeW: 4 },
  internet:  { bg: 'Интернет (доставчик)',  en: 'Internet (ISP)',      abbr: 'ISP', color: '#0ea5e9', ports: 4,  role: 'isp',  icon: 'cloud' },
  ont:       { bg: 'ONT (оптичен терминал)', en: 'ONT (fibre terminal)', abbr: 'ONT', color: '#f97316', ports: 2,  role: 'ont',  icon: 'box' },
  outlet:    { bg: 'Стенна розетка',        en: 'Wall outlet',         abbr: 'RZ',  color: '#a3a3a3', ports: 2,  role: 'pt',   icon: 'plug' },
  patch:     { bg: 'Пач панел (12 порта)',  en: 'Patch panel (12 ports)', abbr: 'PP', color: '#78716c', ports: 24, role: 'pt',   icon: 'rows-3' },
  wall:      { bg: 'Стена',                 en: 'Wall',                abbr: '',    color: '#94a3b8', ports: 0,  role: 'wall', icon: 'brick-wall' }
});
SIM_TYPES.ap.poeW = 13;
['poeswitch', 'camera', 'phone', 'internet', 'ont', 'outlet', 'patch', 'wall'].forEach((t) => SIM_ORDER.push(t));
Object.assign(SIM_NAME, { poeswitch: 'PoE-Switch', camera: 'Camera', phone: 'Phone', internet: 'Internet', ont: 'ONT', outlet: 'Outlet', patch: 'Patch', wall: 'Wall' });

/* ---------- Малки помощници ---------- */
function sim8Int(v, a, b, def) {
  if (typeof v === 'string' && v.trim() !== '') v = Number(v);
  if (typeof v !== 'number') return def;
  const n = Math.round(v);
  return Number.isFinite(n) ? simClamp(n, a, b, def) : def;
}
function sim8IsPrivate(ip) {
  return (ip >>> 24) === 10 || (ip >>> 20) === 0xAC1 || (ip >>> 16) === 0xC0A8 || (ip >>> 16) === 0xA9FE || (ip >>> 24) === 127;
}
const sim8IspIp = () => simIp(SIM8_ISP_NET + '.1');
const sim8FiberPort = (d, p) => simRole(d) === 'isp' || (simRole(d) === 'ont' && p === 0);
function sim8PortName(d, p) {
  const role = simRole(d);
  if (role === 'isp') return L('към ONT ', 'to ONT ') + (p + 1);
  if (role === 'ont') return p === 0 ? 'PON' : 'LAN';
  if (d.type === 'outlet') return p === 0 ? L('стена', 'wall') : L('розетка', 'socket');
  if (d.type === 'patch') return L('порт ', 'port ') + (Math.floor(p / 2) + 1) + (p % 2 === 0 ? L(' (тил)', ' (back)') : L(' (предна)', ' (front)'));
  return simPortName(d, p);
}

/* ---------- Настройки по подразбиране и почистване ---------- */
const simDefaultCfg0 = simDefaultCfg;
simDefaultCfg = function (type) {
  const t = SIM_TYPES[type], role = t.role;
  if (role === 'isp') return { dhcp: true };
  if (role === 'ont') return { registered: true };
  if (role === 'pt') return {};
  if (role === 'wall') return { mat: 'drywall', rot: 0, wlen: 120 };
  const c = simDefaultCfg0(type);
  if (role === 'l3') {
    c.ifaces.forEach((f) => { f.wan = false; f.wanDhcp = true; f.gw = ''; });
    c.nat = true;
  } else if (role === 'sw' && t.poe) {
    c.ports.forEach((p) => { p.poe = true; });
    c.poeBudget = 60;
  } else if (role === 'host' && t.poeW) {
    c.power = 'poe';
  } else if (role === 'ap') {
    c.power = 'adapter'; c.band = '2.4'; c.channel = 1;
  }
  return c;
};

const simCleanCfg0 = simCleanCfg;
simCleanCfg = function (type, raw) {
  const t = SIM_TYPES[type], role = t.role;
  const r = raw && typeof raw === 'object' ? raw : {};
  if (role === 'isp') return { dhcp: r.dhcp !== false };
  if (role === 'ont') return { registered: r.registered !== false };
  if (role === 'pt') return {};
  if (role === 'wall') return { mat: r.mat === 'concrete' ? 'concrete' : 'drywall', rot: Number(r.rot) === 90 ? 90 : 0, wlen: sim8Int(r.wlen, 40, 400, 120) };
  const c = simCleanCfg0(type, raw);
  if (role === 'l3') {
    const arr = Array.isArray(r.ifaces) ? r.ifaces : [];
    c.ifaces.forEach((f, i) => {
      const x = arr[i] && typeof arr[i] === 'object' ? arr[i] : {};
      f.wan = x.wan === true;
      f.wanDhcp = x.wanDhcp !== false;
      f.gw = simStr(x.gw, 40);
    });
    c.nat = r.nat !== false;
  } else if (role === 'sw' && t.poe) {
    const arr = Array.isArray(r.ports) ? r.ports : [];
    c.ports.forEach((p, i) => { p.poe = !(arr[i] && typeof arr[i] === 'object' && arr[i].poe === false); });
    c.poeBudget = sim8Int(r.poeBudget, 10, 400, 60);
  } else if (role === 'host' && t.poeW) {
    c.power = r.power === 'adapter' ? 'adapter' : 'poe';
  } else if (role === 'ap') {
    c.power = r.power === 'poe' ? 'poe' : 'adapter';
    c.band = r.band === '5' ? '5' : '2.4';
    const ch = Math.round(Number(r.channel));
    c.channel = (c.band === '5' ? SIM8_CH5 : SIM8_CH24).indexOf(ch) >= 0 ? ch : (c.band === '5' ? 36 : 1);
  }
  return c;
};

/* ---------- Чистене на цялата схема (до 60 устройства, дължини, оптика) ---------- */
function sim8PortRule(da, ap, db, bp, kind) {
  const ra = simRole(da), rb = simRole(db);
  if (kind === 'wifi') {
    return (ra === 'ap' && ap === 1 && rb === 'host' && bp === 0) || (rb === 'ap' && bp === 1 && ra === 'host' && ap === 0);
  }
  if ((ra === 'ap' && ap === 1) || (rb === 'ap' && bp === 1)) return false;
  const fa = sim8FiberPort(da, ap), fb = sim8FiberPort(db, bp);
  if (fa !== fb) return false;
  if (fa) return (da.type === 'internet') !== (db.type === 'internet');
  return true;
}

simClean = function (raw) {
  const out = { devices: [], links: [], nextId: 1 };
  if (!raw || typeof raw !== 'object') return out;
  const byId = new Map();
  (Array.isArray(raw.devices) ? raw.devices : []).slice(0, SIM8_MAX_DEVICES).forEach((d) => {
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
    const want = l.kind === 'wifi' ? 'wifi' : 'cable';
    if (!sim8PortRule(da, ap, db, bp, want)) return;
    let radioA = false, radioB = false;
    if (want === 'wifi') {
      if (simRole(da) === 'ap' && ap === 1) radioA = true; else radioB = true;
    }
    const ka = simKey(a, ap), kb = simKey(b, bp);
    if ((!radioA && used.has(ka)) || (!radioB && used.has(kb))) return;
    if (!radioA) used.add(ka);
    if (!radioB) used.add(kb);
    linkIds.add(id);
    const kind = want === 'wifi' ? 'wifi' : (sim8FiberPort(da, ap) ? 'fiber' : 'cable');
    out.links.push({ id, kind, a, ap, b, bp, len: kind === 'cable' ? sim8Int(l.len, 1, 500, 3) : 0 });
  });
  let next = Number(raw.nextId);
  next = Number.isInteger(next) && next > 0 ? next : 1;
  byId.forEach((_, id) => { if (id >= next) next = id + 1; });
  linkIds.forEach((id) => { if (id >= next) next = id + 1; });
  out.nextId = next;
  return out;
};

/* ---------- Свързване: кой порт, кои правила ---------- */
simPickPort = function (state, d, kind, other) {
  const role = simRole(d);
  if (kind === 'wifi') {
    if (role === 'ap') return 1;
    return role === 'host' && simPortFree(state, d, 0) ? 0 : null;
  }
  if (role === 'ap') return simPortFree(state, d, 0) ? 0 : null;
  if (role === 'ont') {
    const want = other && other.type === 'internet' ? 0 : 1;
    return simPortFree(state, d, want) ? want : null;
  }
  if (d.type === 'patch') {
    const back = !!other && other.type === 'outlet';
    for (let i = 0; i < 12; i++) {
      const p = 2 * i + (back ? 0 : 1);
      if (simPortFree(state, d, p)) return p;
    }
    return null;
  }
  if (d.type === 'outlet') {
    const order = other && other.type === 'patch' ? [0, 1] : [1, 0];
    for (const p of order) if (simPortFree(state, d, p)) return p;
    return null;
  }
  const n = simPortCount(d.type);
  for (let p = 0; p < n; p++) if (simPortFree(state, d, p)) return p;
  return null;
};

simLink = function (state, aId, bId, kind) {
  const a = state.devices.find((d) => d.id === aId);
  const b = state.devices.find((d) => d.id === bId);
  if (!a || !b || a === b) return { err: 'same' };
  if (a.type === 'wall' || b.type === 'wall') return { err: 'wall' };
  const viaPassive = simRole(a) === 'pt' || simRole(b) === 'pt';
  if (!viaPassive && state.links.some((l) => (l.a === a.id && l.b === b.id) || (l.a === b.id && l.b === a.id))) return { err: 'dup' };
  if (kind === 'wifi') {
    const ra = simRole(a), rb = simRole(b);
    if (!((ra === 'ap' && rb === 'host') || (ra === 'host' && rb === 'ap'))) return { err: 'wifi' };
  }
  const ia = a.type === 'internet', ib = b.type === 'internet';
  if (kind !== 'wifi' && ((ia && b.type !== 'ont') || (ib && a.type !== 'ont'))) return { err: 'fiber' };
  const pa = simPickPort(state, a, kind, b);
  if (pa === null) return { err: 'full', name: a.name };
  const pb = simPickPort(state, b, kind, a);
  if (pb === null) return { err: 'full', name: b.name };
  const k = kind === 'wifi' ? 'wifi' : (ia || ib ? 'fiber' : 'cable');
  const link = { id: state.nextId++, kind: k, a: a.id, ap: pa, b: b.id, bp: pb, len: k === 'cable' ? 3 : 0 };
  state.links.push(link);
  return { link };
};

const simLinkError0 = simLinkError;
simLinkError = function (e) {
  if (e.err === 'fiber') return L('„Интернет (доставчик)“ се свързва само с ONT, и то през оптичния порт PON на ONT.', '"Internet (ISP)" connects only to an ONT, through the optical PON port of the ONT.');
  if (e.err === 'wall') return L('Стената не се свързва с кабел - тя само спира Wi-Fi сигнала.', 'A wall does not connect with a cable - it only blocks the Wi-Fi signal.');
  return simLinkError0(e);
};