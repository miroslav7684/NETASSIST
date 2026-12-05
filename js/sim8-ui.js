/* ============================================================
   NETASSIST - Етап 8 (файл 4 от 6): рисуване на платното,
   добавяне на устройства, запис на настройки, събития в панела
   ============================================================ */

/* ---------- Текстове под устройствата ---------- */
const simLabelIp0 = simLabelIp;
simLabelIp = function (d) {
  const role = simRole(d), N = sim.N, S = N.S;
  if (role === 'wall' || role === 'pt') return '';
  if (role === 'isp') return simIpStr(N.eff.get(simKey(d.id, 0)).ip);
  if (role === 'ont') return d.cfg.registered ? '' : L('не е регистриран', 'not registered');
  if (S.off.has(d.id)) return L('без ток', 'no power');
  if (SIM_TYPES[d.type].poe) {
    const i = S.poe.get(d.id);
    return i ? 'PoE ' + i.used + '/' + i.budget + ' W' : '';
  }
  if (role === 'ap') {
    const base = simLabelIp0(d);
    return (d.cfg.band === '5' ? '5 GHz' : '2.4 GHz') + ' · ch ' + d.cfg.channel + (base ? ' · ' + base : '');
  }
  if (role === 'l3') {
    for (let p = 0; p < simPortCount(d.type); p++) {
      if (d.cfg.ifaces[p].wan) continue;
      const e = N.eff.get(simKey(d.id, p));
      if (e.ip !== null) return simIpStr(e.ip);
    }
    for (let p = 0; p < simPortCount(d.type); p++) {
      const e = N.eff.get(simKey(d.id, p));
      if (e.ip !== null) return simIpStr(e.ip);
    }
    return '';
  }
  return simLabelIp0(d);
};

/* ---------- Позиции, които влияят на Wi-Fi ---------- */
/* Wi-Fi сигналът зависи от разстоянието и стените, затова при влачене моделът се преброява наново. */
function sim8PosSig(st) {
  const wf = new Set();
  st.links.forEach((l) => { if (l.kind === 'wifi') { wf.add(l.a); wf.add(l.b); } });
  if (!wf.size) return '';
  return st.devices.filter((d) => d.type === 'wall' || wf.has(d.id))
    .map((d) => d.id + ':' + d.x + ',' + d.y + (d.type === 'wall' ? ',' + d.cfg.rot + ',' + d.cfg.wlen : '')).join('|');
}

const sim8Build0 = simBuild;
simBuild = function (state) {
  const N = sim8Build0(state);
  N.sig = sim8PosSig(state);
  return N;
};

/* ---------- Рисуване ---------- */
simDraw = function () {
  const g = document.getElementById('simLayer');
  if (!g) return;
  if (sim.N && sim.N.sig !== undefined && sim.N.sig !== sim8PosSig(sim.state)) {
    sim.N = simBuild(sim.state);
    sim.diag = simDiagnose(sim.N);
    simRenderDiag();
    simRenderPanel();
  }
  const st = sim.state;
  const S = sim.N.S;
  const byId = new Map(st.devices.map((d) => [d.id, d]));
  let html = '';
  const pairCnt = new Map(), pairSeen = new Map();
  const pairKey = (l) => Math.min(l.a, l.b) + '-' + Math.max(l.a, l.b);
  st.links.forEach((l) => { pairCnt.set(pairKey(l), (pairCnt.get(pairKey(l)) || 0) + 1); });
  st.links.forEach((l) => {
    const a0 = byId.get(l.a), b0 = byId.get(l.b);
    if (!a0 || !b0) return;
    /* няколко кабела между същите две устройства (пач панел) - леко раздалечени */
    const k = pairKey(l), idx = pairSeen.get(k) || 0, cnt = pairCnt.get(k);
    pairSeen.set(k, idx + 1);
    const off = (idx - (cnt - 1) / 2) * 16, dl = Math.hypot(b0.x - a0.x, b0.y - a0.y) || 1;
    const px = -(b0.y - a0.y) / dl * off, py = (b0.x - a0.x) / dl * off;
    const a = { x: Math.round(a0.x + px), y: Math.round(a0.y + py) }, b = { x: Math.round(b0.x + px), y: Math.round(b0.y + py) };
    const hl = sim.hl && sim.hl.links.has(l.id);
    const selL = sim.sel && sim.sel.kind === 'link' && sim.sel.id === l.id;
    const down = S.down.has(l.id);
    const wf = S.wifi.get(l.id);
    let cls = 'sim-link ' + l.kind + (hl ? (sim.hl.ok ? ' hl-ok' : ' hl-bad') : '') + (selL ? ' sel' : '') + (down ? ' down' : '');
    if (wf && !hl && !selL) cls += ' q-' + wf.q;
    let label = '';
    if (l.kind === 'cable') label = (S.seg.get(l.id) && S.seg.get(l.id).len > l.len ? S.seg.get(l.id).len + ' ' + L('м общо', 'm total') : l.len + ' ' + L('м', 'm'));
    else if (wf) label = wf.rssi + ' dBm';
    const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
    html += `<g data-link="${l.id}"><line class="sim-hit" x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}"/><line class="${cls}" x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}"/>${label ? `<text class="sim-ll ${down ? 'bad' : ''}" x="${mx}" y="${my - 5}" text-anchor="middle">${esc(label)}</text>` : ''}</g>`;
  });
  st.devices.forEach((d) => {
    const t = SIM_TYPES[d.type];
    const selD = sim.sel && sim.sel.kind === 'dev' && sim.sel.id === d.id;
    if (t.role === 'wall') {
      const s = sim8WallSeg(d);
      const mat = d.cfg.mat === 'concrete' ? 'concrete' : 'drywall';
      html += `<g class="sim-dev sim-wall ${mat}${selD ? ' sel' : ''}${sim.pending === d.id ? ' pend' : ''}" data-dev="${d.id}">
        <title>${esc(d.name)} - ${esc(simTypeName(d.type))} (${esc(mat === 'concrete' ? L('бетон', 'concrete') : L('гипсокартон', 'drywall'))})</title>
        <line class="sim-wall-hit" x1="${s[0].x}" y1="${s[0].y}" x2="${s[1].x}" y2="${s[1].y}"/>
        <line class="sim-wall-line" x1="${s[0].x}" y1="${s[0].y}" x2="${s[1].x}" y2="${s[1].y}"/>
        <text class="sim-ip" x="${d.x + (d.cfg.rot === 90 ? 14 : 0)}" y="${d.y + (d.cfg.rot === 90 ? 4 : 20)}" text-anchor="${d.cfg.rot === 90 ? 'start' : 'middle'}">${esc(d.name)}</text>
      </g>`;
      return;
    }
    const lv = simIssueLevel(d.id);
    const off = S.off.has(d.id);
    const pw = S.power.get(d.id);
    const cls = 'sim-dev' + (selD ? ' sel' : '') + (sim.pending === d.id ? ' pend' : '') + (off ? ' sim-off' : '');
    const ipt = simLabelIp(d);
    const bolt = pw && pw.mode === 'poe' && pw.ok ? `<text class="sim-bolt" x="7" y="16">⚡</text>` : '';
    html += `<g class="${cls}" data-dev="${d.id}" transform="translate(${d.x - SIM_DW / 2},${d.y - SIM_DH / 2})">
      <title>${esc(d.name)} - ${esc(simTypeName(d.type))}</title>
      <rect class="sim-box" width="${SIM_DW}" height="${SIM_DH}" rx="${t.role === 'isp' ? 24 : 10}" style="stroke:${t.color}"/>
      <text class="sim-abbr" x="${SIM_DW / 2}" y="${SIM_DH / 2 + 7}" text-anchor="middle" style="fill:${t.color}">${t.abbr}</text>
      ${bolt}
      <circle class="sim-dot ${lv}" cx="${SIM_DW - 9}" cy="9" r="5"/>
      <text class="sim-name" x="${SIM_DW / 2}" y="${SIM_DH + 15}" text-anchor="middle">${esc(d.name)}</text>
      ${ipt ? `<text class="sim-ip" x="${SIM_DW / 2}" y="${SIM_DH + 29}" text-anchor="middle">${esc(ipt)}</text>` : ''}
    </g>`;
  });
  g.innerHTML = html;
  const empty = document.getElementById('simEmpty');
  if (empty) empty.style.display = st.devices.length ? 'none' : 'flex';
};

/* ---------- Действия ---------- */
simAddDevice = function (type) {
  if (sim.state.devices.length >= SIM8_MAX_DEVICES) {
    simSetMsg(L('Достигнат е максимумът от ' + SIM8_MAX_DEVICES + ' устройства.', 'The maximum of ' + SIM8_MAX_DEVICES + ' devices is reached.'), 'warn');
    return;
  }
  const pos = simFreeSpot();
  let id = 0;
  simMutate(() => { id = simNewDevice(sim.state, type, pos.x, pos.y).id; });
  sim.sel = { kind: 'dev', id };
  const nm = sim.state.devices.find((d) => d.id === id).name;
  simSetMsg(L('Добавено: ' + nm + '. Мести го с влачене.', 'Added: ' + nm + '. Drag it to move.'), 'info');
  simDraw();
  simRenderPanel();
};

simConnText = function (d, p) {
  const S = sim.N.S;
  const ls = simLinksAt(S, d.id, p);
  if (!ls.length) return L('свободен', 'free');
  if (simRole(d) === 'ap' && p === 1) return L(ls.length + ' Wi-Fi клиента', ls.length + ' Wi-Fi clients');
  const l = ls[0];
  const near = l.a === d.id && l.ap === p;
  const o = S.devs.get(near ? l.b : l.a), op = near ? l.bp : l.ap;
  const label = simRole(o) === 'host' ? '' : ' (' + sim8PortName(o, op) + ')';
  return '→ ' + o.name + label + (l.kind === 'wifi' ? ' Wi-Fi' : l.kind === 'fiber' ? L(' (оптика)', ' (fibre)') : '');
};

const simLiveHtml0 = simLiveHtml;
simLiveHtml = function (d) {
  let h = simLiveHtml0(d);
  if (simRole(d) !== 'host') return h;
  const S = sim.N.S;
  const lines = [];
  const pw = S.power.get(d.id);
  if (pw) {
    lines.push(pw.mode === 'adapter'
      ? L('Захранване: външен адаптер (≈' + pw.w + ' W).', 'Power: external adapter (≈' + pw.w + ' W).')
      : pw.ok ? L('Захранване: през PoE (≈' + pw.w + ' W от суича).', 'Power: by PoE (≈' + pw.w + ' W from the switch).')
        : '<span class="sim-bad">' + esc(L('Захранване: НЯМА - ' + d.name + ' ' + sim8PowerText(pw.reason), 'Power: NONE - ' + d.name + ' ' + sim8PowerText(pw.reason))) + '</span>');
  }
  const wl = simLinksAt(S, d.id, 0).find((l) => l.kind === 'wifi');
  if (wl && S.wifi.get(wl.id)) {
    const w = S.wifi.get(wl.id);
    lines.push(esc(L('Wi-Fi: ' + w.rssi + ' dBm (' + sim8QualityText(w.q) + '), ' + w.m + ' м, стени: ' + w.walls + ', ' + (w.band === '5' ? '5' : '2.4') + ' GHz.', 'Wi-Fi: ' + w.rssi + ' dBm (' + sim8QualityText(w.q) + '), ' + w.m + ' m, walls: ' + w.walls + ', ' + (w.band === '5' ? '5' : '2.4') + ' GHz.')));
  }
  return h + (h && lines.length ? '<br>' : '') + lines.map((x) => (x.indexOf('<span') === 0 ? x : x)).join('<br>');
};

/* ---------- Запис на поле от панела ---------- */
simSetField = function (d, path, t, raw) {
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
    const range = { vlan: [1, 4094], poeBudget: [10, 400], wlen: [40, 400] }[key] || [1, 4094];
    obj[key] = sim8Int(raw, range[0], range[1], obj[key]);
  } else if (t === 'mode') {
    obj[key] = raw === 'trunk' ? 'trunk' : 'access';
  } else if (t === 'wanrole') {
    obj[key] = raw === 'wan';
  } else if (t === 'wanmode') {
    obj[key] = raw !== 'static';
  } else if (t === 'channel') {
    const n = Math.round(Number(raw));
    if ((d.cfg.band === '5' ? SIM8_CH5 : SIM8_CH24).indexOf(n) >= 0) obj[key] = n;
  } else if (t === 'enum') {
    const allowed = { power: ['adapter', 'poe'], band: ['2.4', '5'], mat: ['drywall', 'concrete'], rot: ['0', '90'] }[key];
    if (!allowed || allowed.indexOf(String(raw)) < 0) return false;
    obj[key] = key === 'rot' ? Number(raw) : String(raw);
    if (key === 'band') d.cfg.channel = raw === '5' ? 36 : 1;
  } else if (path === 'name') {
    const v = simStr(raw, 24);
    if (v) obj[key] = v;
  } else {
    obj[key] = simStr(raw, 40);
  }
  return true;
};

/* ---------- Събития в панела ---------- */
simBindPanel = function (box) {
  box.addEventListener('change', (e) => {
    const lf = e.target.closest('[data-lf]');
    if (lf && sim.sel && sim.sel.kind === 'link') {
      const l = sim.state.links.find((x) => x.id === sim.sel.id);
      if (!l || l.kind !== 'cable') return;
      simMutate(() => { l.len = sim8Int(lf.value, 1, 500, l.len); }, { panel: true });
      return;
    }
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
};

/* ---------- Ping: добавя известните интернет адреси в списъка ---------- */
const simFillPing0 = simFillPing;
simFillPing = function () {
  simFillPing0();
  const dl = document.getElementById('simIps');
  if (!dl || !sim.state.devices.some((d) => d.type === 'internet')) return;
  dl.innerHTML += Object.keys(SIM8_INET).map((ip) => `<option value="${ip}" label="${esc(SIM8_INET[ip])}"></option>`).join('');
};