/* ============================================================
   NETASSIST - Работна карта (Leaflet + OpenStreetMap)
   Точки: рутери, Access Point-и, суичове, камери, проблеми.
   Данните се пазят само в този браузър (localStorage).
   Ползва помощни функции от tools.js (L, esc, fetchJson)
   ВНИМАНИЕ: в този файл L() е преводачът, а Leaflet е LF.
   ============================================================ */

// Преименуваме менюто
I18N.bg.nav_bgmap = 'Работна карта';
I18N.en.nav_bgmap = 'Work Map';

const WM_TYPES = [
  { id: 'router', bg: 'Рутер',             en: 'Router',       sym: 'R' },
  { id: 'ap',     bg: 'Access Point (AP)', en: 'Access Point (AP)', sym: 'AP' },
  { id: 'switch', bg: 'Суич',              en: 'Switch',       sym: 'S' },
  { id: 'camera', bg: 'Камера',            en: 'Camera',       sym: 'C' },
  { id: 'issue',  bg: 'Проблем / повреда', en: 'Issue / fault', sym: '!' },
  { id: 'other',  bg: 'Друго',             en: 'Other',        sym: '•' }
];

const WM_STATUS = [
  { id: 'ok',      bg: 'Работи',        en: 'Working', color: '#22c55e' },
  { id: 'watch',   bg: 'За наблюдение', en: 'Watch',   color: '#eab308' },
  { id: 'problem', bg: 'Проблем',       en: 'Problem', color: '#ef4444' },
  { id: 'todo',    bg: 'Планирано',     en: 'Planned', color: '#3b82f6' }
];

// Райони на София (ориентировъчен център) - само за бързо отиване
const WA = (bg, en, lat, lng, z) => ({ bg, en, lat, lng, z: z || 13 });
const WM_SOFIA = [
  WA('Цяла София', 'Whole Sofia', 42.6977, 23.3219, 12),
  WA('Средец (център)', 'Sredets (center)', 42.6950, 23.3260),
  WA('Оборище', 'Oborishte', 42.7000, 23.3390),
  WA('Сердика', 'Serdika', 42.7120, 23.3180),
  WA('Възраждане', 'Vazrazhdane', 42.7050, 23.3060),
  WA('Красно село', 'Krasno Selo', 42.6800, 23.2900),
  WA('Триадица', 'Triaditsa', 42.6680, 23.3090),
  WA('Лозенец', 'Lozenets', 42.6650, 23.3250),
  WA('Изгрев', 'Izgrev', 42.6700, 23.3500),
  WA('Слатина', 'Slatina', 42.6900, 23.3800),
  WA('Подуяне', 'Poduyane', 42.7150, 23.3600),
  WA('Надежда', 'Nadezhda', 42.7350, 23.3200),
  WA('Връбница', 'Vrabnitsa', 42.7400, 23.2550),
  WA('Люлин', 'Lyulin', 42.7150, 23.2450),
  WA('Овча купел', 'Ovcha Kupel', 42.6850, 23.2500),
  WA('Илинден', 'Ilinden', 42.7080, 23.2780),
  WA('Красна поляна', 'Krasna Polyana', 42.6980, 23.2820),
  WA('Искър', 'Iskar', 42.6550, 23.4000),
  WA('Младост', 'Mladost', 42.6400, 23.3750),
  WA('Студентски', 'Studentski', 42.6500, 23.3450),
  WA('Витоша', 'Vitosha', 42.6350, 23.2900),
  WA('Панчарево', 'Pancharevo', 42.5900, 23.4000),
  WA('Нови Искър', 'Novi Iskar', 42.7920, 23.3420),
  WA('Кремиковци', 'Kremikovtsi', 42.7600, 23.4700),
  WA('Банкя', 'Bankya', 42.7090, 23.1460)
];

/* ---------- Запис и проверка на данните ---------- */
const wmId = () => 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

function wmClean(p) {
  if (!p || typeof p !== 'object') return null;
  const lat = Number(p.lat);
  const lng = Number(p.lng);
  if (!isFinite(lat) || !isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return {
    id: typeof p.id === 'string' && p.id ? p.id.slice(0, 40) : wmId(),
    lat, lng,
    name: String(p.name || '').trim().slice(0, 80),
    type: WM_TYPES.some((x) => x.id === p.type) ? p.type : 'other',
    status: WM_STATUS.some((x) => x.id === p.status) ? p.status : 'ok',
    note: String(p.note || '').slice(0, 500),
    created: typeof p.created === 'string' ? p.created.slice(0, 30) : new Date().toISOString()
  };
}

function wmLoad() {
  try {
    const arr = JSON.parse(load('na_wm_points', '[]'));
    if (!Array.isArray(arr)) return [];
    return arr.map(wmClean).filter(Boolean);
  } catch (e) { return []; }
}

function wmSave(points) { store('na_wm_points', JSON.stringify(points)); }

// За таблото
function wmCounts() {
  const pts = wmLoad();
  const c = { total: pts.length, ok: 0, watch: 0, problem: 0, todo: 0 };
  pts.forEach((p) => { c[p.status]++; });
  return c;
}

/* ---------- Зареждане на Leaflet само когато трябва ---------- */
let wmLeafletPromise = null;
function wmLoadLeaflet() {
  if (window.L && window.L.map) return Promise.resolve(window.L);
  if (wmLeafletPromise) return wmLeafletPromise;

  wmLeafletPromise = new Promise((resolve, reject) => {
    const css = document.createElement('link');
    css.rel = 'stylesheet';
    css.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
    css.integrity = 'sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY=';
    css.crossOrigin = '';
    document.head.appendChild(css);

    const js = document.createElement('script');
    js.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
    js.integrity = 'sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo=';
    js.crossOrigin = '';
    js.onload = () => resolve(window.L);
    js.onerror = () => { wmLeafletPromise = null; reject(new Error('leaflet')); };
    document.head.appendChild(js);
  });
  return wmLeafletPromise;
}

/* ============================================================
   СТРАНИЦАТА
   ============================================================ */
let wmMap = null;
let wmToken = 0;
let wmLastSearch = 0;
const wmSearchCache = new Map();

function renderBgMap(view) {
  const token = ++wmToken;
  if (wmMap) { try { wmMap.remove(); } catch (e) {} wmMap = null; }

  let LF = null;               // Leaflet
  let points = wmLoad();
  let editingId = null;        // id на избраната точка
  let draft = null;            // нова точка {lat, lng, name}
  let fStatus = 'all';
  let fType = 'all';
  let layer = null;
  let draftMarker = null;
  let tileWarned = false;
  const markers = new Map();

  const q = (sel) => view.querySelector(sel);
  const typeOf = (id) => WM_TYPES.find((x) => x.id === id) || WM_TYPES[WM_TYPES.length - 1];
  const statusOf = (id) => WM_STATUS.find((x) => x.id === id) || WM_STATUS[0];
  const label = (p) => p.name || L(typeOf(p.type).bg, typeOf(p.type).en);

  const say = (text, kind) => {
    const el = q('#wmMsg');
    if (!el) return;
    el.textContent = text || '';
    el.className = 'wm-msg' + (text ? ' ' + (kind || 'info') : '');
  };

  /* ---------- Скелет на страницата ---------- */
  const goOptions = () => {
    const opt = (a) => `<option value="${a.lat}|${a.lng}|${a.z}">${esc(L(a.bg, a.en))}</option>`;
    const country = [{ bg: 'Цяла България', en: 'Whole Bulgaria', lat: 42.73, lng: 25.49, z: 7 }]
      .concat(OBLASTS.map((o) => ({ bg: o.bg, en: o.en, lat: o.lat, lng: o.lon, z: 12 })));
    return `<option value="">${esc(L('- избери -', '- choose -'))}</option>
      <optgroup label="${esc(L('София (райони)', 'Sofia (districts)'))}">${WM_SOFIA.map(opt).join('')}</optgroup>
      <optgroup label="${esc(L('България', 'Bulgaria'))}">${country.map(opt).join('')}</optgroup>`;
  };

  view.innerHTML = `
    <p class="lead">${esc(L(
      'Реална карта със София и улиците ѝ. Кликни върху картата, за да сложиш точка (рутер, Access Point, проблем...), и я оцвети по състояние. Данните са твои и се пазят само в този браузър.',
      'A real map of Sofia with its streets. Click on the map to place a point (router, Access Point, issue...) and color it by status. The data is yours and is kept only in this browser.'))}</p>

    <div class="card">
      <form id="wmSearchForm" class="form-row" autocomplete="off">
        <div class="field">
          <label for="wmGo">${esc(L('Отиди до', 'Go to'))}</label>
          <select id="wmGo">${goOptions()}</select>
        </div>
        <div class="field">
          <label for="wmQ">${esc(L('Търси адрес', 'Find an address'))}</label>
          <input id="wmQ" type="text" placeholder="${esc(L('напр. бул. Витоша 100, София', 'e.g. Vitosha Blvd 100, Sofia'))}">
        </div>
        <button class="btn" type="submit">${esc(L('Търси', 'Search'))}</button>
        <button class="btn secondary" id="wmLocate" type="button">${esc(L('Моето място', 'My location'))}</button>
      </form>
      <div id="wmMsg" class="wm-msg"></div>
      <p class="hint">${esc(L(
        'Търсенето на адрес ползва безплатната услуга Nominatim на OpenStreetMap. Правилата ѝ: не повече от 1 заявка в секунда, без автоматично дописване, затова търсим само когато натиснеш бутона. Районите в списъка са ориентировъчни центрове.',
        'Address search uses the free Nominatim service of OpenStreetMap. Its rules: at most 1 request per second and no autocomplete, so we search only when you press the button. Districts in the list are approximate centers.'))}
        <a href="https://operations.osmfoundation.org/policies/nominatim/" target="_blank" rel="noopener">${esc(L('Правила', 'Usage policy'))}</a></p>
    </div>

    <div class="wm-layout">
      <div class="card">
        <div id="wmMap" class="wm-map"><div class="loading" style="padding:20px">${esc(L('Зареждане на картата...', 'Loading the map...'))}</div></div>
        <div class="legend">
          ${WM_STATUS.map((s) => `<span><i class="legend-dot" style="background:${s.color}"></i>${esc(L(s.bg, s.en))}</span>`).join('')}
        </div>
        <p class="hint">${esc(L('Кликни върху картата за нова точка. Кликни върху точка, за да я промениш.', 'Click the map for a new point. Click a point to edit it.'))}</p>
      </div>
      <div class="wm-side">
        <div class="card" id="wmForm"></div>
        <div class="card" id="wmList"></div>
      </div>
    </div>`;

  /* ---------- Маркери ---------- */
  const visible = () => points.filter((p) =>
    (fStatus === 'all' || p.status === fStatus) && (fType === 'all' || p.type === fType));

  const iconFor = (p, sel) => LF.divIcon({
    className: 'wm-pin' + (sel ? ' sel' : ''),
    html: `<div class="dot s-${p.status}">${esc(typeOf(p.type).sym)}</div>`,
    iconSize: [30, 30], iconAnchor: [15, 15], tooltipAnchor: [0, -16]
  });

  const refreshMarkers = () => {
    if (!wmMap || !LF) return;
    layer.clearLayers();
    markers.clear();
    visible().forEach((p) => {
      const m = LF.marker([p.lat, p.lng], { icon: iconFor(p, p.id === editingId) });
      m.bindTooltip(esc(label(p)));
      m.on('click', () => select(p.id));
      m.addTo(layer);
      markers.set(p.id, m);
    });
  };

  const refreshDraft = () => {
    if (!wmMap || !LF) return;
    if (draftMarker) { draftMarker.remove(); draftMarker = null; }
    if (draft) {
      draftMarker = LF.marker([draft.lat, draft.lng], {
        icon: LF.divIcon({ className: 'wm-pin wm-draft', html: '<div class="dot">+</div>', iconSize: [30, 30], iconAnchor: [15, 15] }),
        interactive: false
      }).addTo(wmMap);
    }
  };

  /* ---------- Форма за точка ---------- */
  const renderForm = () => {
    const box = q('#wmForm');
    const p = editingId ? points.find((x) => x.id === editingId) : null;

    if (!p && !draft) {
      box.innerHTML = `<h2>${esc(L('Точка', 'Point'))}</h2>
        <p class="hint">${esc(L('Кликни върху картата, за да сложиш нова точка, или избери точка от картата или списъка.', 'Click the map to place a new point, or pick a point on the map or in the list.'))}</p>`;
      return;
    }

    const v = p || { name: draft.name || '', type: 'router', status: 'todo', note: '', lat: draft.lat, lng: draft.lng };
    box.innerHTML = `
      <h2>${esc(p ? L('Промяна на точка', 'Edit point') : L('Нова точка', 'New point'))}</h2>
      <p class="hint" style="margin-top:0">${v.lat.toFixed(5)}, ${v.lng.toFixed(5)}</p>
      <div class="field">
        <label for="wmName">${esc(L('Име или адрес', 'Name or address'))}</label>
        <input id="wmName" type="text" maxlength="80" value="${esc(v.name)}">
      </div>
      <div class="form-row" style="margin-top:10px">
        <div class="field">
          <label for="wmType">${esc(L('Тип', 'Type'))}</label>
          <select id="wmType">${WM_TYPES.map((x) => `<option value="${x.id}" ${x.id === v.type ? 'selected' : ''}>${esc(L(x.bg, x.en))}</option>`).join('')}</select>
        </div>
        <div class="field">
          <label for="wmStatus">${esc(L('Състояние', 'Status'))}</label>
          <select id="wmStatus">${WM_STATUS.map((x) => `<option value="${x.id}" ${x.id === v.status ? 'selected' : ''}>${esc(L(x.bg, x.en))}</option>`).join('')}</select>
        </div>
      </div>
      <div class="field" style="margin-top:10px">
        <label for="wmNote">${esc(L('Бележка (модел, IP; не пиши пароли!)', 'Note (model, IP; do not write passwords!)'))}</label>
        <textarea id="wmNote" class="note" maxlength="500">${esc(v.note)}</textarea>
      </div>
      <div id="wmErr" class="error-box" style="display:none"></div>
      <div class="form-row" style="margin-top:12px">
        <button class="btn" id="wmSaveBtn" type="button">${esc(L('Запази', 'Save'))}</button>
        <button class="btn secondary" id="wmCloseBtn" type="button">${esc(L('Затвори', 'Close'))}</button>
        ${p ? `<button class="btn danger" id="wmDelBtn" type="button">${esc(L('Изтрий', 'Delete'))}</button>` : ''}
      </div>`;

    q('#wmSaveBtn').addEventListener('click', () => {
      const name = q('#wmName').value.trim();
      if (!name) {
        const err = q('#wmErr');
        err.textContent = L('Въведи име или адрес.', 'Enter a name or address.');
        err.style.display = 'block';
        return;
      }
      const rec = {
        name,
        type: q('#wmType').value,
        status: q('#wmStatus').value,
        note: q('#wmNote').value
      };
      if (p) {
        Object.assign(p, wmClean(Object.assign({}, p, rec)));
      } else {
        points.unshift(wmClean(Object.assign({ id: wmId(), lat: draft.lat, lng: draft.lng, created: new Date().toISOString() }, rec)));
      }
      wmSave(points);
      editingId = null;
      draft = null;
      refreshAll();
    });

    q('#wmCloseBtn').addEventListener('click', () => {
      editingId = null;
      draft = null;
      refreshAll();
    });

    if (p) {
      q('#wmDelBtn').addEventListener('click', () => {
        if (!window.confirm(L('Да изтрия ли тази точка?', 'Delete this point?'))) return;
        points = points.filter((x) => x.id !== p.id);
        wmSave(points);
        editingId = null;
        refreshAll();
      });
    }
  };

  /* ---------- Списък, филтри, архив ---------- */
  const renderList = () => {
    const box = q('#wmList');
    const c = { ok: 0, watch: 0, problem: 0, todo: 0 };
    points.forEach((p) => { c[p.status]++; });
    const list = visible();

    box.innerHTML = `
      <h2>${esc(L('Моите точки', 'My points'))} (${points.length})</h2>
      <div class="wm-counts">
        ${WM_STATUS.map((s) => `<span class="badge"><i class="legend-dot" style="background:${s.color};width:9px;height:9px"></i> ${esc(L(s.bg, s.en))}: ${c[s.id]}</span>`).join('')}
      </div>
      <div class="form-row" style="margin-top:12px">
        <div class="field">
          <label for="wmFStatus">${esc(L('Покажи състояние', 'Show status'))}</label>
          <select id="wmFStatus">
            <option value="all">${esc(L('Всички', 'All'))}</option>
            ${WM_STATUS.map((s) => `<option value="${s.id}" ${s.id === fStatus ? 'selected' : ''}>${esc(L(s.bg, s.en))}</option>`).join('')}
          </select>
        </div>
        <div class="field">
          <label for="wmFType">${esc(L('Покажи тип', 'Show type'))}</label>
          <select id="wmFType">
            <option value="all">${esc(L('Всички', 'All'))}</option>
            ${WM_TYPES.map((x) => `<option value="${x.id}" ${x.id === fType ? 'selected' : ''}>${esc(L(x.bg, x.en))}</option>`).join('')}
          </select>
        </div>
      </div>
      <ul class="wm-list">
        ${list.length === 0 ? `<li class="hint">${esc(L('Още няма точки.', 'No points yet.'))}</li>` : ''}
        ${list.slice(0, 100).map((p) => `<li class="wm-item ${p.id === editingId ? 'sel' : ''}" data-id="${esc(p.id)}">
          <i class="legend-dot" style="background:${statusOf(p.status).color}"></i>
          <span class="wm-item-name">${esc(label(p))}</span>
          <small>${esc(L(typeOf(p.type).bg, typeOf(p.type).en))}</small>
        </li>`).join('')}
      </ul>
      <div class="form-row" style="margin-top:12px">
        <button class="btn secondary small" id="wmExport" type="button">${esc(L('Запази копие (файл)', 'Save a backup (file)'))}</button>
        <button class="btn secondary small" id="wmImportBtn" type="button">${esc(L('Върни от копие', 'Restore from backup'))}</button>
        <input id="wmImport" type="file" accept="application/json,.json" style="display:none">
      </div>
      <p class="hint">${esc(L('Точките се пазят само в този браузър. Ако изчистиш данните на браузъра или смениш устройство, ги губиш. Прави копие от време на време.', 'Points are kept only in this browser. If you clear browser data or switch devices, you lose them. Make a backup now and then.'))}</p>`;

    q('#wmFStatus').addEventListener('change', (e) => { fStatus = e.target.value; refreshMarkers(); renderList(); });
    q('#wmFType').addEventListener('change', (e) => { fType = e.target.value; refreshMarkers(); renderList(); });

    box.querySelectorAll('.wm-item').forEach((li) => {
      li.addEventListener('click', () => select(li.dataset.id, true));
    });

    q('#wmExport').addEventListener('click', () => {
      const data = { app: 'NETASSIST', version: 1, exported: new Date().toISOString(), points };
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'netassist-tochki-' + new Date().toISOString().slice(0, 10) + '.json';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    });

    q('#wmImportBtn').addEventListener('click', () => q('#wmImport').click());
    q('#wmImport').addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const data = JSON.parse(reader.result);
          const arr = Array.isArray(data) ? data : data.points;
          if (!Array.isArray(arr)) throw new Error('format');
          const clean = arr.map(wmClean).filter(Boolean);
          let added = 0;
          clean.forEach((np) => {
            const i = points.findIndex((x) => x.id === np.id);
            if (i >= 0) points[i] = np;
            else if (points.length < 2000) { points.push(np); added++; }
          });
          wmSave(points);
          say(L('Върнати точки: ' + clean.length + ' (нови: ' + added + ').', 'Restored points: ' + clean.length + ' (new: ' + added + ').'), 'ok');
          refreshAll();
        } catch (err) {
          say(L('Файлът не е правилно копие от NETASSIST.', 'The file is not a valid NETASSIST backup.'), 'error');
        }
      };
      reader.readAsText(file);
    });
  };

  const refreshAll = () => {
    refreshMarkers();
    refreshDraft();
    renderForm();
    renderList();
  };

  function select(id, pan) {
    editingId = id;
    draft = null;
    const p = points.find((x) => x.id === id);
    if (p && wmMap && pan) wmMap.flyTo([p.lat, p.lng], Math.max(wmMap.getZoom(), 16));
    refreshAll();
  }

  const setDraft = (lat, lng, name) => {
    draft = { lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)), name: name || '' };
    editingId = null;
    refreshAll();
  };

  /* ---------- Бутони над картата ---------- */
  q('#wmGo').addEventListener('change', (e) => {
    if (!e.target.value || !wmMap) return;
    const [lat, lng, z] = e.target.value.split('|').map(Number);
    wmMap.flyTo([lat, lng], z);
  });

  q('#wmSearchForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!wmMap) return say(L('Картата още не е заредена.', 'The map is not loaded yet.'), 'error');
    const text = q('#wmQ').value.trim();
    if (text.length < 3) return say(L('Напиши поне 3 знака.', 'Type at least 3 characters.'), 'error');

    const key = text.toLowerCase();
    let hit = wmSearchCache.get(key);

    if (hit === undefined) {
      const wait = 1500 - (Date.now() - wmLastSearch);
      if (wait > 0) return say(L('Изчакай секунда и опитай пак.', 'Wait a second and try again.'), 'error');
      wmLastSearch = Date.now();
      say(L('Търся...', 'Searching...'), 'info');
      try {
        const url = 'https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=bg&accept-language=bg&q=' + encodeURIComponent(text);
        const res = await fetchJson(url, {}, 10000);
        hit = (Array.isArray(res) && res[0]) ? { lat: Number(res[0].lat), lng: Number(res[0].lon), name: String(res[0].display_name || '') } : null;
        wmSearchCache.set(key, hit);
      } catch (err) {
        return say(L('Търсенето не успя. Опитай пак след малко или кликни на картата.', 'The search failed. Try again in a moment or click on the map.'), 'error');
      }
    }

    if (!hit || !isFinite(hit.lat) || !isFinite(hit.lng)) {
      return say(L('Не е намерен такъв адрес. Опитай с по-просто име или кликни на картата.', 'No such address found. Try a simpler name or click on the map.'), 'error');
    }
    say(L('Намерено. Можеш да запазиш точка на това място.', 'Found. You can save a point at this place.'), 'ok');
    wmMap.flyTo([hit.lat, hit.lng], 17);
    setDraft(hit.lat, hit.lng, text);
  });

  q('#wmLocate').addEventListener('click', () => {
    if (!wmMap) return say(L('Картата още не е заредена.', 'The map is not loaded yet.'), 'error');
    if (!navigator.geolocation) return say(L('Браузърът не поддържа определяне на място.', 'The browser does not support location.'), 'error');
    say(L('Определям мястото ти...', 'Finding your location...'), 'info');
    navigator.geolocation.getCurrentPosition((pos) => {
      say(L('Намерено, точност около ' + Math.round(pos.coords.accuracy) + ' м.', 'Found, accuracy about ' + Math.round(pos.coords.accuracy) + ' m.'), 'ok');
      wmMap.flyTo([pos.coords.latitude, pos.coords.longitude], 17);
      setDraft(pos.coords.latitude, pos.coords.longitude, '');
    }, () => {
      say(L('Не успях да определя мястото. Разреши достъпа до местоположение в браузъра.', 'Could not get your location. Allow location access in the browser.'), 'error');
    }, { enableHighAccuracy: true, timeout: 10000 });
  });

  /* ---------- Зареждане на картата ---------- */
  renderForm();
  renderList();

  wmLoadLeaflet().then((leaflet) => {
    if (token !== wmToken) return;       // страницата вече е сменена
    const el = q('#wmMap');
    if (!el) return;
    LF = leaflet;
    el.innerHTML = '';

    let center = [42.6977, 23.3219];
    let zoom = 12;
    try {
      const v = JSON.parse(load('na_wm_view', 'null'));
      if (v && isFinite(v.c[0]) && isFinite(v.c[1]) && isFinite(v.z)) { center = v.c; zoom = v.z; }
    } catch (e) {}

    wmMap = LF.map(el).setView(center, zoom);

    const tiles = LF.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      referrerPolicy: 'strict-origin-when-cross-origin'
    }).addTo(wmMap);

    tiles.on('tileerror', () => {
      if (tileWarned) return;
      tileWarned = true;
      say(L(
        'Част от картата не се зареди. Провери интернета. Ако си отворил сайта с двоен клик върху файла, отвори го през Live Server.',
        'Part of the map did not load. Check the internet. If you opened the site by double-clicking the file, open it through Live Server.'), 'error');
    });

    layer = LF.layerGroup().addTo(wmMap);
    wmMap.on('click', (e) => setDraft(e.latlng.lat, e.latlng.lng, ''));
    wmMap.on('moveend', () => {
      const c = wmMap.getCenter();
      store('na_wm_view', JSON.stringify({ c: [Number(c.lat.toFixed(5)), Number(c.lng.toFixed(5))], z: wmMap.getZoom() }));
    });

    refreshAll();
    setTimeout(() => { if (wmMap) wmMap.invalidateSize(); }, 250);
  }).catch(() => {
    if (token !== wmToken) return;
    const el = q('#wmMap');
    if (el) {
      el.innerHTML = `<div class="error-box" style="margin:16px">${esc(L(
        'Картата не се зареди. Нужен е интернет. Може и блокиращо разширение (ad blocker) да спира библиотеката за карти.',
        'The map did not load. Internet is required. An ad blocker may also be blocking the map library.'))}</div>`;
    }
  });
}