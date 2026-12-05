/* ============================================================
   NETASSIST - Етап 8 (файл 2 от 6): сцена, захранване (PoE),
   дължини на кабели, Wi-Fi сигнал, достижимост и адреси
   ============================================================ */

/* ---------- Верига от пасивни елементи (розетки, пач панели) ---------- */
// Един "мед" сегмент: кабел + розетки + пач панели + кабел... до първото активно устройство.
function sim8Chain(S, l) {
  const links = [l];
  let len = l.len || 0;
  const walk = (side) => {
    let cur = side === 'a' ? { id: l.a, port: l.ap } : { id: l.b, port: l.bp };
    for (let guard = 0; guard < 60; guard++) {
      const d = S.devs.get(cur.id);
      if (!d || simRole(d) !== 'pt') return cur;
      const q = cur.port ^ 1;                                   // розетка 0<->1, панел 2i<->2i+1
      const ls = simLinksAt(S, d.id, q);
      if (!ls.length) return { id: d.id, port: q, open: true };
      const l2 = ls[0];
      if (links.indexOf(l2) >= 0) return cur;
      links.push(l2);
      len += l2.len || 0;
      cur = l2.a === d.id && l2.ap === q ? { id: l2.b, port: l2.bp } : { id: l2.a, port: l2.ap };
    }
    return cur;
  };
  const ea = walk('a'), eb = walk('b');
  return { len, links, ends: [ea, eb] };
}

function sim8Segments(S) {
  S.state.links.forEach((l) => {
    if (l.kind !== 'cable' || S.seg.has(l.id)) return;
    const ch = sim8Chain(S, l);
    ch.links.forEach((x) => S.seg.set(x.id, ch));
    if (ch.len > SIM8_MAX_COPPER) ch.links.forEach((x) => S.down.set(x.id, { code: 'long', len: ch.len }));
  });
}

/* ---------- Wi-Fi: сигнал според разстояние, стени и честота ---------- */
function sim8Cross(p1, p2, p3, p4) {
  const o = (a, b, c) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
  const d1 = o(p3, p4, p1), d2 = o(p3, p4, p2), d3 = o(p1, p2, p3), d4 = o(p1, p2, p4);
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
}

function sim8WallSeg(w) {
  const h = w.cfg.wlen / 2;
  return w.cfg.rot === 90 ? [{ x: w.x, y: w.y - h }, { x: w.x, y: w.y + h }] : [{ x: w.x - h, y: w.y }, { x: w.x + h, y: w.y }];
}

function sim8Wifi(state, ap, cl) {
  const band = ap.cfg.band === '5' ? '5' : '2.4';
  const m = Math.max(1, Math.hypot(ap.x - cl.x, ap.y - cl.y) * SIM8_M_PER_PX);
  let walls = 0, loss = 0;
  state.devices.forEach((w) => {
    if (w.type !== 'wall') return;
    const s = sim8WallSeg(w);
    if (sim8Cross({ x: ap.x, y: ap.y }, { x: cl.x, y: cl.y }, s[0], s[1])) {
      walls++;
      loss += SIM8_WALL_LOSS[band][w.cfg.mat === 'concrete' ? 'concrete' : 'drywall'];
    }
  });
  const pl = (band === '5' ? 47 : 40) + 33 * Math.log10(m);
  const rssi = Math.round(20 - pl - loss);
  const q = rssi >= -55 ? 'great' : rssi >= -67 ? 'good' : rssi >= -75 ? 'weak' : rssi >= -82 ? 'vweak' : 'none';
  return { rssi, q, m: Math.round(m * 10) / 10, walls, band, loss };
}

function sim8QualityText(q) {
  return { great: L('отличен', 'excellent'), good: L('добър', 'good'), weak: L('слаб', 'weak'), vweak: L('много слаб', 'very weak'), none: L('няма връзка', 'no connection') }[q];
}

function sim8WifiAll(S) {
  S.state.links.forEach((l) => {
    if (l.kind !== 'wifi') return;
    const a = S.devs.get(l.a), b = S.devs.get(l.b);
    const ap = simRole(a) === 'ap' ? a : b, cl = ap === a ? b : a;
    const w = sim8Wifi(S.state, ap, cl);
    S.wifi.set(l.id, w);
    if (w.q === 'none') S.down.set(l.id, { code: 'wifi', rssi: w.rssi });
  });
}

/* ---------- PoE: кой е захранен и колко ват остават ---------- */
function sim8Power(S) {
  const cand = new Map();
  S.state.devices.forEach((d) => {
    const t = SIM_TYPES[d.type];
    if (!t.poeW) return;
    if (d.cfg.power !== 'poe') { S.power.set(d.id, { mode: 'adapter', ok: true, w: t.poeW, reason: 'adapter' }); return; }
    const info = { mode: 'poe', ok: false, w: t.poeW, reason: 'nolink' };
    S.power.set(d.id, info);
    const ls = simLinksAt(S, d.id, 0);
    if (!ls.length) return;
    const l = ls[0];
    if (S.down.has(l.id)) { info.reason = 'cable'; return; }
    const ch = S.seg.get(l.id);
    if (!ch) { info.reason = 'nopoe'; return; }
    const far = ch.ends[0].id === d.id && ch.ends[0].port === 0 ? ch.ends[1] : ch.ends[0];
    const sw = S.devs.get(far.id);
    if (!sw || far.open || !SIM_TYPES[sw.type].poe) { info.reason = 'nopoe'; return; }
    if (!sw.cfg.ports[far.port] || sw.cfg.ports[far.port].poe === false) { info.reason = 'poeoff'; return; }
    info.reason = 'wait'; info.sw = sw.id; info.port = far.port;
    if (!cand.has(sw.id)) cand.set(sw.id, []);
    cand.get(sw.id).push({ d, port: far.port, w: t.poeW });
  });
  S.state.devices.forEach((sw) => {
    if (!SIM_TYPES[sw.type].poe) return;
    const budget = sim8Int(sw.cfg.poeBudget, 10, 400, 60);
    const list = (cand.get(sw.id) || []).sort((a, b) => a.port - b.port);
    let used = 0;
    const ports = new Map();
    list.forEach((c) => {
      const info = S.power.get(c.d.id);
      if (used + c.w <= budget) { used += c.w; info.ok = true; info.reason = 'ok'; } else info.reason = 'budget';
      ports.set(c.port, { dev: c.d.id, w: c.w, ok: info.ok });
    });
    S.poe.set(sw.id, { budget, used, ports });
  });
  S.power.forEach((info, id) => { if (!info.ok) S.off.add(id); });
}

simScene = function (state) {
  const devs = new Map(state.devices.map((d) => [d.id, d]));
  const byPort = new Map();
  const put = (k, l) => { if (!byPort.has(k)) byPort.set(k, []); byPort.get(k).push(l); };
  state.links.forEach((l) => { put(simKey(l.a, l.ap), l); put(simKey(l.b, l.bp), l); });
  const S = { state, devs, byPort, off: new Set(), down: new Map(), seg: new Map(), wifi: new Map(), power: new Map(), poe: new Map() };
  sim8Segments(S);
  sim8WifiAll(S);
  sim8Power(S);
  return S;
};

/* ---------- Кой кого "чува" (broadcast): с ONT, розетки, захранване ---------- */
simReach = function (S, start, port) {
  const out = new Map();
  const seen = new Set();
  const q = [];
  const sendAll = (d, p, tag, path) => {
    for (const l of simLinksAt(S, d.id, p)) {
      if (S.down.has(l.id)) continue;
      const near = l.a === d.id && l.ap === p;
      q.push({ d: S.devs.get(near ? l.b : l.a), port: near ? l.bp : l.ap, tag, path: path.concat(l.id) });
    }
  };
  sendAll(start, port, null, []);
  for (let guard = 0; q.length && guard < 8000; guard++) {
    const { d, port: p, tag, path } = q.shift();
    if (!d || S.off.has(d.id)) continue;
    const role = simRole(d);
    if (role === 'host' || role === 'l3' || role === 'isp') {
      if (tag !== null) continue;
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
    } else if (role === 'ap') {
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
    } else if (role === 'ont') {
      if (!d.cfg.registered || tag !== null) continue;
      const sk = d.id + ':' + p;
      if (seen.has(sk)) continue;
      seen.add(sk);
      sendAll(d, p ^ 1, null, path);
    } else if (role === 'pt') {
      const sk = d.id + ':' + p + ':' + tag;
      if (seen.has(sk)) continue;
      seen.add(sk);
      sendAll(d, p ^ 1, tag, path);
    }
  }
  out.delete(simKey(start.id, port));
  return out;
};

/* ---------- "Живата" картина: адреси, DHCP от рутер/сървър/доставчик ---------- */
simBuild = function (state) {
  const S = simScene(state);
  const N = { S, reach: new Map(), eff: new Map(), servers: [], conflicts: [], multiDhcp: [], idx: new Map() };
  state.devices.forEach((d, i) => N.idx.set(d.id, i));

  const ends = [];
  state.devices.forEach((d) => {
    const role = simRole(d);
    if (role === 'host') ends.push({ d, p: 0 });
    else if (role === 'l3' || role === 'isp') for (let p = 0; p < simPortCount(d.type); p++) ends.push({ d, p });
  });

  ends.forEach((e) => {
    const off = S.off.has(e.d.id);
    const key = simKey(e.d.id, e.p);
    const role = simRole(e.d);
    if (!off && simLinksAt(S, e.d.id, e.p).length) N.reach.set(key, simReach(S, e.d, e.p));
    let eff;
    if (role === 'host') {
      eff = e.d.cfg.dhcp
        ? { ip: null, mask: null, gw: null, src: 'none', problem: null, gwProblem: null, waiting: true }
        : simParseCfg(e.d.cfg.ip, e.d.cfg.mask, e.d.cfg.gw, true);
    } else if (role === 'isp') {
      eff = { ip: sim8IspIp(), mask: simMask('255.255.255.0'), gw: null, src: 'static', problem: null, gwProblem: null };
    } else {
      const f = e.d.cfg.ifaces[e.p];
      if (f.wan && f.wanDhcp) eff = { ip: null, mask: null, gw: null, src: 'none', problem: null, gwProblem: null, waiting: true, wan: true };
      else if (f.wan) { eff = f.ip.trim() ? simParseCfg(f.ip, f.mask, f.gw, true) : simParseCfg('', '', '', false); eff.wan = true; }
      else eff = simParseCfg(f.ip, f.mask, '', false);
    }
    if (off) eff.off = true;
    N.eff.set(key, eff);
  });

  // DHCP сървъри: рутер/защитна стена (не на WAN порт), сървър, доставчик
  ends.forEach((e) => {
    const d = e.d, role = simRole(d);
    if (S.off.has(d.id)) return;
    const key = simKey(d.id, e.p);
    const eff = N.eff.get(key);
    if (role === 'isp') {
      if (d.cfg.dhcp) N.servers.push({ id: d.id, port: e.p, key, name: d.name, start: simIp(SIM8_ISP_NET + '.10'), end: simIp(SIM8_ISP_NET + '.200'), ok: true, why: '', gw: eff.ip });
      return;
    }
    let dh = null, gw = null;
    if (role === 'l3') { if (d.cfg.ifaces[e.p].wan) return; dh = d.cfg.ifaces[e.p].dhcp; gw = eff.ip; }
    else if (d.type === 'server' && d.cfg.srv.on) { dh = d.cfg.srv; gw = eff.gw; }
    if (!dh || !dh.on) return;
    const s = { id: d.id, port: e.p, key, name: d.name, start: simIp(dh.start), end: simIp(dh.end), ok: true, why: '', gw };
    if (eff.ip === null) { s.ok = false; s.why = 'noip'; }
    else if (s.start === null || s.end === null) { s.ok = false; s.why = 'badpool'; }
    else if (s.start > s.end) { s.ok = false; s.why = 'order'; }
    else if (simNet(s.start, eff.mask) !== simNet(eff.ip, eff.mask) || simNet(s.end, eff.mask) !== simNet(eff.ip, eff.mask)) { s.ok = false; s.why = 'outside'; }
    N.servers.push(s);
  });

  // Раздаване на адреси: компютри с DHCP и WAN портове на рутери с "автоматично от доставчика"
  const taken = new Set();
  N.eff.forEach((e) => { if (e.ip !== null && e.src === 'static') taken.add(e.ip); });
  const used = new Set();
  const multiSeen = new Set();
  const clients = [];
  state.devices.forEach((d) => {
    const role = simRole(d);
    if (role === 'host' && d.cfg.dhcp) clients.push({ d, p: 0, host: true });
    else if (role === 'l3') d.cfg.ifaces.forEach((f, p) => { if (f.wan && f.wanDhcp) clients.push({ d, p, host: false }); });
  });
  clients.forEach((c) => {
    const d = c.d, key = simKey(d.id, c.p);
    const reach = N.reach.get(key);
    if (!reach) return;
    const cands = N.servers.filter((s) => s.ok && reach.has(s.key)).sort((a, b) => N.idx.get(a.id) - N.idx.get(b.id));
    if (cands.length > 1) {
      const mk = cands.map((x) => x.key).join('|');
      if (!multiSeen.has(mk)) { multiSeen.add(mk); N.multiDhcp.push(cands.map((x) => x.name)); }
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
      N.eff.set(key, { ip: lease.ip, mask: lease.mask, gw: lease.gw, src: 'dhcp', server: srv.name, problem: null, gwProblem: null, wan: !c.host });
    } else if (c.host) {
      const a = 1 + ((N.idx.get(d.id) * 7) % 253), b = 1 + ((d.id * 13) % 253);
      N.eff.set(key, { ip: simIp('169.254.' + a + '.' + b), mask: simMask('255.255.0.0'), gw: null, src: 'apipa', problem: null, gwProblem: null, poolFull: cands.length > 0 });
    } else {
      N.eff.set(key, { ip: null, mask: null, gw: null, src: 'none', problem: null, gwProblem: null, wan: true, nolease: true, poolFull: cands.length > 0 });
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
};