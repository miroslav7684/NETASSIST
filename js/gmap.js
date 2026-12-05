/* ============================================================
   NETASSIST - Етап 9: карта на света в „Глобален интернет“
   - кръгчета по държави, оцветени с ИСТИНСКИ данни на Световната банка
   - истински центрове за данни от PeeringDB (там, където имат координати)
   - анимирани линии = САМО ИЛЮСТРАЦИЯ, не е реален трафик и не са реални кабели
   Зарежда се СЛЕД global.js и workmap.js. Не променя global.js.
   ============================================================ */

// държава: [ширина, дължина] - приблизителен център, само за поставяне на кръгчето
const GM_POS = {
  BG: [42.7, 25.5], RO: [45.9, 24.9], GR: [39.1, 22.9], RS: [44.0, 20.9], MK: [41.6, 21.7], TR: [39.0, 35.2],
  DE: [51.2, 10.4], FR: [46.6, 2.4], IT: [42.8, 12.6], ES: [40.2, -3.7], GB: [54.0, -2.5], NL: [52.2, 5.3],
  PL: [52.0, 19.4], SE: [62.0, 15.0], FI: [64.0, 26.0], NO: [61.0, 9.0], CH: [46.8, 8.2], AT: [47.5, 14.5],
  UA: [49.0, 31.4], US: [39.8, -98.6], CA: [56.1, -106.3], BR: [-10.8, -52.9], IN: [22.9, 79.6], CN: [35.0, 103.8],
  JP: [36.2, 138.3], KR: [36.4, 127.9], AU: [-25.7, 134.5], ZA: [-29.0, 24.7], NG: [9.6, 8.1], EG: [26.8, 30.0],
  AE: [24.3, 54.3]
};

// Илюстративни „потоци“ между държави. НЕ са реални маршрути или кабели.
const GM_FLOWS = [
  ['US', 'GB'], ['GB', 'DE'], ['DE', 'BG'], ['BG', 'TR'], ['TR', 'AE'], ['AE', 'IN'], ['IN', 'CN'], ['CN', 'JP'],
  ['KR', 'JP'], ['US', 'BR'], ['BR', 'ES'], ['GB', 'NG'], ['NG', 'ZA'], ['EG', 'AE'], ['IT', 'EG'], ['FR', 'US'],
  ['NL', 'DE'], ['SE', 'FI'], ['PL', 'UA'], ['AU', 'IN'], ['CA', 'US'], ['FR', 'ES']
];

const gmState = { map: null, LF: null, token: 0, dots: null, flows: null, fac: null, rows: null, lastPdb: 0, ind: null };

/* ---------- Малки чисти функции (лесни за проверка) ---------- */
// Извита линия между две точки (квадратична крива) - само за красота
function gmArc(a, b, n) {
  const steps = n || 28;
  const dx = b[1] - a[1], dy = b[0] - a[0];
  const mid = [(a[0] + b[0]) / 2 - dx * 0.2, (a[1] + b[1]) / 2 + dy * 0.2];
  const pts = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps, u = 1 - t;
    pts.push([u * u * a[0] + 2 * u * t * mid[0] + t * t * b[0], u * u * a[1] + 2 * u * t * mid[1] + t * t * b[1]]);
  }
  return pts;
}

// Цвят от светло-синьо до тъмно-синьо според дял 0..1
function gmColor(f) {
  const x = Math.max(0, Math.min(1, Number.isFinite(f) ? f : 0));
  const c0 = [198, 219, 239], c1 = [8, 48, 107];
  return 'rgb(' + c0.map((v, i) => Math.round(v + (c1[i] - v) * x)).join(',') + ')';
}

// Горна граница на скалата: проценти = 100, иначе най-голямата стойност (закръглена нагоре)
function gmScaleMax(rows, pct) {
  if (pct) return 100;
  const vals = rows.filter((r) => r.v !== null).map((r) => r.v);
  const m = vals.length ? Math.max.apply(null, vals) : 100;
  return Math.max(10, Math.ceil(m / 10) * 10);
}

// От отговора на PeeringDB (fac) оставя само центрове с валидни координати
function gmParseFac(res) {
  if (!res || !Array.isArray(res.data)) throw new Error('format');
  const s = (x, n) => String(x === null || x === undefined ? '' : x).slice(0, n || 120);
  const out = [];
  res.data.slice(0, 400).forEach((o) => {
    const lat = Number(o.latitude), lng = Number(o.longitude);
    if (o.latitude === null || o.longitude === null || !isFinite(lat) || !isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return;
    if (lat === 0 && lng === 0) return;
    if (!o.name) return;
    out.push({ name: s(o.name), org: s(o.org_name), city: s(o.city, 60), lat, lng, website: gbSafeUrl(o.website) });
  });
  return out;
}

/* ---------- Данни ---------- */
async function gmLoadFac(cc) {
  if (Date.now() - gmState.lastPdb < 3000) throw new Error('wait');
  gmState.lastPdb = Date.now();
  const res = await fetchJson('https://www.peeringdb.com/api/fac?country=' + encodeURIComponent(cc), { headers: { accept: 'application/json' } }, 20000);
  return gmParseFac(res);
}

/* ---------- Рисуване на картата ---------- */
function gmDrawDots() {
  const LF = gmState.LF, map = gmState.map;
  if (!LF || !map) return;
  if (gmState.dots) gmState.dots.remove();
  const g = LF.layerGroup().addTo(map);
  gmState.dots = g;
  const ind = gmState.ind;
  const rows = gmState.rows;
  const byCode = new Map((rows || []).map((r) => [r.code, r]));
  const max = rows ? gmScaleMax(rows, ind.pct) : 100;
  Object.keys(GM_POS).forEach((code) => {
    const r = byCode.get(code);
    const has = r && r.v !== null;
    const f = has ? Math.min(1, r.v / max) : 0;
    const m = LF.circleMarker(GM_POS[code], {
      radius: has ? 8 + Math.round(f * 8) : 7,
      color: has ? '#ffffff' : '#6b7280',
      weight: has ? 2 : 1.5,
      dashArray: has ? null : '3 3',
      fillColor: has ? gmColor(f) : '#9ca3af',
      fillOpacity: has ? 0.92 : 0.5
    });
    const val = has ? gbFmt(r.v) + (ind.pct ? '%' : '') + ' (' + r.y + ')' : L('Няма данни', 'No data');
    m.bindPopup('<b>' + esc(gbName(code)) + '</b><br>' + esc(L(ind.bg, ind.en)) + ':<br><b>' + esc(val) + '</b>');
    m.addTo(g);
  });
}

function gmDrawFlows() {
  const LF = gmState.LF, map = gmState.map;
  if (!LF || !map) return;
  if (gmState.flows) gmState.flows.remove();
  const g = LF.layerGroup();
  GM_FLOWS.forEach((p) => {
    LF.polyline(gmArc(GM_POS[p[0]], GM_POS[p[1]]), { className: 'gm-flow', color: '#f59e0b', weight: 2, opacity: 0.85, interactive: false }).addTo(g);
  });
  gmState.flows = g;
}

function gmDrawFac(list) {
  const LF = gmState.LF, map = gmState.map;
  if (!LF || !map) return;
  if (gmState.fac) gmState.fac.remove();
  const g = LF.layerGroup().addTo(map);
  gmState.fac = g;
  list.forEach((o) => {
    const site = o.website ? '<br><a href="' + esc(o.website) + '" target="_blank" rel="noopener">' + esc(L('Сайт', 'Website')) + '</a>' : '';
    LF.circleMarker([o.lat, o.lng], { radius: 5, color: '#ffffff', weight: 1.5, fillColor: '#7c3aed', fillOpacity: 0.95 })
      .bindPopup('<b>' + esc(o.name) + '</b><br>' + esc(o.org) + (o.city ? '<br>' + esc(o.city) : '') + site)
      .addTo(g);
  });
  if (list.length) {
    const lats = list.map((o) => o.lat), lngs = list.map((o) => o.lng);
    map.fitBounds([[Math.min.apply(null, lats), Math.min.apply(null, lngs)], [Math.max.apply(null, lats), Math.max.apply(null, lngs)]], { padding: [30, 30], maxZoom: 9 });
  }
}

function gmLegend(box, rows, ind) {
  if (!box) return;
  if (!rows) {
    box.innerHTML = `<span><i class="legend-dot" style="background:#9ca3af"></i>${esc(L('Няма данни (още не са заредени)', 'No data (not loaded yet)'))}</span>`;
    return;
  }
  const max = gmScaleMax(rows, ind.pct);
  const missing = rows.filter((r) => r.v === null).length;
  box.innerHTML = `
    <span class="gm-scale"><span>0${ind.pct ? '%' : ''}</span><i class="gm-grad"></i><span>${max}${ind.pct ? '%' : ''}</span></span>
    <span><i class="legend-dot" style="background:#9ca3af"></i>${esc(L('Няма данни', 'No data'))}${missing ? ' (' + missing + ')' : ''}</span>
    <span><i class="legend-dot" style="background:#7c3aed"></i>${esc(L('център за данни (PeeringDB)', 'data centre (PeeringDB)'))}</span>
    <span><i class="gm-flow-key"></i>${esc(L('илюстрация, не е реален трафик', 'illustration, not real traffic'))}</span>`;
}

/* ---------- Секцията ---------- */
function gmSection() {
  const inds = GB_INDICATORS.map((i) => `<option value="${i.id}">${esc(L(i.bg, i.en))}</option>`).join('');
  const countries = GB_COUNTRIES.map((c) => `<option value="${c[0]}" ${c[0] === 'BG' ? 'selected' : ''}>${esc(L(c[1], c[2]))}</option>`).join('');
  return `
    <h2 class="section-title">${esc(L('Карта на света', 'World map'))}</h2>
    <div class="card" id="gmCard">
      <div class="form-row">
        <div class="field"><label for="gmInd">${esc(L('Показател за оцветяване', 'Indicator for colouring'))}</label><select id="gmInd">${inds}</select></div>
        <button class="btn" id="gmColor" type="button">${esc(L('Оцвети картата', 'Colour the map'))}</button>
      </div>
      <div class="form-row" style="margin-top:10px">
        <div class="field"><label for="gmFacCountry">${esc(L('Центрове за данни в държава', 'Data centres in a country'))}</label><select id="gmFacCountry">${countries}</select></div>
        <button class="btn secondary" id="gmFacGo" type="button">${esc(L('Покажи центровете', 'Show the data centres'))}</button>
        <label class="gb-check"><input type="checkbox" id="gmFlowOn" checked> ${esc(L('Илюстрация: „течащ“ интернет', 'Illustration: "flowing" internet'))}</label>
      </div>
      <div id="gmMsg" class="wm-msg"></div>
      <div class="gm-wrap">
        <div id="gmMap" class="gm-map" role="img" aria-label="${esc(L('Карта на света', 'World map'))}"></div>
        <div class="gm-badge">${esc(L('Илюстрация, не е реален трафик', 'Illustration, not real traffic'))}</div>
      </div>
      <div class="legend gm-legend" id="gmLegend"></div>
      <p class="hint">${esc(L(
        'Кръгчетата са оцветени с ИСТИНСКИ национални данни на Световната банка (последната налична година; различна е за различните държави). Лилавите точки са центрове за данни от PeeringDB - база, която операторите попълват сами, не е пълен списък. Оранжевите движещи се линии са САМО илюстрация как „тече“ интернетът - не са реален трафик и не показват реални подводни кабели (данните за тях са лицензирани от TeleGeography). Няма излъгани числа: където няма данни, пише „Няма данни“.',
        'The circles are coloured with REAL national World Bank data (the latest available year, which differs between countries). The purple dots are data centres from PeeringDB - a database operators fill in themselves, not a complete list. The orange moving lines are ONLY an illustration of how the internet "flows" - they are not real traffic and do not show real submarine cables (that data is licensed by TeleGeography). No invented numbers: where there is no data it says "No data".'))}
        <a href="https://data.worldbank.org/" target="_blank" rel="noopener">World Bank</a> ·
        <a href="https://www.peeringdb.com/" target="_blank" rel="noopener">PeeringDB</a> ·
        © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a></p>
    </div>`;
}

function gmInit(view) {
  const token = ++gmState.token;
  const q = (s) => view.querySelector(s);
  const say = (text, kind) => { const el = q('#gmMsg'); if (!el) return; el.textContent = text || ''; el.className = 'wm-msg' + (text ? ' ' + (kind || 'info') : ''); };
  if (gmState.map) { try { gmState.map.remove(); } catch (e) {} }
  gmState.map = null; gmState.dots = null; gmState.flows = null; gmState.fac = null; gmState.rows = null;
  gmState.ind = GB_INDICATORS[0];
  gmLegend(q('#gmLegend'), null, gmState.ind);

  const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduce) { const c = q('#gmCard'); if (c) c.classList.add('gm-still'); }

  say(L('Зареждам картата...', 'Loading the map...'), 'info');
  wmLoadLeaflet().then((LF) => {
    if (token !== gmState.token || !q('#gmMap')) return;
    gmState.LF = LF;
    const map = LF.map(q('#gmMap'), { minZoom: 1, maxZoom: 10, worldCopyJump: true, attributionControl: true }).setView([30, 15], 2);
    LF.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 10,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
    }).addTo(map);
    gmState.map = map;
    gmDrawDots();
    gmDrawFlows();
    if (q('#gmFlowOn') && q('#gmFlowOn').checked) gmState.flows.addTo(map);
    say(L('Натисни „Оцвети картата“, за да заредиш данните на Световната банка.', 'Press "Colour the map" to load the World Bank data.'), 'info');
    setTimeout(() => { try { map.invalidateSize(); } catch (e) {} }, 200);
  }).catch(() => {
    if (token !== gmState.token) return;
    say(L('Не успях да заредя библиотеката за картата. Провери интернета и презареди страницата.', 'Could not load the map library. Check the internet and reload the page.'), 'error');
  });

  q('#gmInd').addEventListener('change', () => {
    gmState.ind = GB_INDICATORS.find((i) => i.id === q('#gmInd').value) || GB_INDICATORS[0];
    gmState.rows = null;
    gmDrawDots();
    gmLegend(q('#gmLegend'), null, gmState.ind);
    say(L('Натисни „Оцвети картата“ за новия показател.', 'Press "Colour the map" for the new indicator.'), 'info');
  });

  q('#gmColor').addEventListener('click', async () => {
    const ind = gmState.ind;
    const btn = q('#gmColor');
    if (!gmState.map) return say(L('Картата още не е заредена.', 'The map is not loaded yet.'), 'error');
    btn.disabled = true;
    say(L('Зареждам данните на Световната банка...', 'Loading World Bank data...'), 'info');
    try {
      const codes = Object.keys(GM_POS);
      const res = await gbWorldBank(codes, ind.id);
      if (token !== gmState.token) return;
      const series = codes.map((c) => ({ code: c, name: gbName(c), pts: res.out[c] ? res.out[c].pts : [] }));
      gmState.rows = gbLatest(series);
      gmDrawDots();
      gmLegend(q('#gmLegend'), gmState.rows, ind);
      const n = gmState.rows.filter((r) => r.v !== null).length;
      say(res.cached
        ? L('Няма връзка с Световната банка. Показвам последно записаните данни от ' + new Date(res.fetched).toLocaleDateString('bg-BG') + '.', 'Cannot reach the World Bank. Showing the last saved data from ' + new Date(res.fetched).toLocaleDateString('en-GB') + '.')
        : L('Заредени са данни за ' + n + ' от ' + codes.length + ' държави. Натисни кръгче за стойността.', 'Data loaded for ' + n + ' of ' + codes.length + ' countries. Click a circle for the value.'),
        res.cached ? 'error' : (n ? 'ok' : 'error'));
    } catch (err) {
      if (token !== gmState.token) return;
      say(L('Не успях да заредя данните. Провери интернета и опитай пак.', 'Could not load the data. Check the internet and try again.'), 'error');
    } finally {
      btn.disabled = false;
    }
  });

  q('#gmFacGo').addEventListener('click', async () => {
    const cc = q('#gmFacCountry').value;
    const btn = q('#gmFacGo');
    if (!gmState.map) return say(L('Картата още не е заредена.', 'The map is not loaded yet.'), 'error');
    btn.disabled = true;
    say(L('Зареждам центровете за данни от PeeringDB...', 'Loading data centres from PeeringDB...'), 'info');
    try {
      const list = await gmLoadFac(cc);
      if (token !== gmState.token) return;
      gmDrawFac(list);
      say(list.length
        ? L('Намерени центрове с координати: ' + list.length + ' (' + gbName(cc) + ').', 'Data centres with coordinates found: ' + list.length + ' (' + gbName(cc) + ').')
        : L('Няма центрове с координати в PeeringDB за тази държава.', 'No data centres with coordinates in PeeringDB for this country.'), list.length ? 'ok' : 'error');
    } catch (err) {
      if (token !== gmState.token) return;
      say(err && err.message === 'wait'
        ? L('PeeringDB ограничава заявките - изчакай 3 секунди и опитай пак.', 'PeeringDB limits requests - wait 3 seconds and try again.')
        : L('Не успях да заредя данните от PeeringDB. Опитай пак след малко.', 'Could not load the PeeringDB data. Try again in a moment.'), 'error');
    } finally {
      btn.disabled = false;
    }
  });

  q('#gmFlowOn').addEventListener('change', (e) => {
    if (!gmState.map || !gmState.flows) return;
    if (e.target.checked) gmState.flows.addTo(gmState.map); else gmState.flows.remove();
  });
}

/* ---------- Закачане към страницата „Глобален интернет“ ---------- */
const renderGlobal0 = renderGlobal;
renderGlobal = function (view) {
  renderGlobal0(view);
  const lead = view.querySelector('.lead');
  const holder = document.createElement('div');
  holder.innerHTML = gmSection();
  const anchor = lead ? lead.nextSibling : view.firstChild;
  while (holder.firstChild) view.insertBefore(holder.firstChild, anchor);
  gmInit(view);
  gbIcons();
};