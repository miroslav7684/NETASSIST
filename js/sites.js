/* ============================================================
   NETASSIST - Етап 7: Мениджър на обекти (Site Manager)

   Тук пазиш обектите, на които работиш: адрес, оборудване,
   серийни номера, IP адреси, снимки и бележки. После правиш
   PDF отчет.

   Къде се пазят данните (само в ТОЗИ браузър, няма облак):
   - текстовете: localStorage (ключ na_sites, профил na_profile)
   - снимките: IndexedDB (там има много повече място)

   Първата част на файла са общи помощници. Ползва ги и
   страница „Настройки“ (settings.js).
   ============================================================ */

/* ---------- Общи помощници ---------- */
function naGet(key, def) {
  try {
    const v = localStorage.getItem(key);
    return v === null ? def : v;
  } catch (e) { return def; }
}
function naSet(key, val) {
  try { localStorage.setItem(key, val); return true; } catch (e) { return false; }
}
function naRemove(key) {
  try { localStorage.removeItem(key); } catch (e) { /* нищо */ }
}
function naSleep(ms) { return new Promise((r) => setTimeout(r, ms)); }
function naIcons() {
  try { if (window.lucide && typeof window.lucide.createIcons === 'function') window.lucide.createIcons(); } catch (e) { /* нищо */ }
}
function naFmtBytes(n) {
  n = Number(n) || 0;
  if (n < 1024) return n + ' B';
  if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
  return (n / (1024 * 1024)).toFixed(1) + ' MB';
}
function naPad(n) { return (n < 10 ? '0' : '') + n; }
function naStamp() {
  const d = new Date();
  return d.getFullYear() + '-' + naPad(d.getMonth() + 1) + '-' + naPad(d.getDate());
}

/* Малко съобщение долу на екрана */
function naToast(msg) {
  let t = document.getElementById('naToast');
  if (!t) {
    t = document.createElement('div');
    t.id = 'naToast';
    t.className = 'na-toast';
    t.setAttribute('role', 'status');
    document.body.appendChild(t);
  }
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(naToast.timer);
  naToast.timer = setTimeout(() => t.classList.remove('show'), 3200);
}

/* Прозорец с въпрос. Връща Promise<{ok, value}> */
function naDialog(opts) {
  return new Promise((resolve) => {
    const prev = document.activeElement;
    const back = document.createElement('div');
    back.className = 'na-modal-back';
    back.innerHTML = `<div class="na-modal" role="dialog" aria-modal="true" aria-labelledby="naDlgT">
      <h3 id="naDlgT">${esc(opts.title || '')}</h3>
      <div class="na-modal-body">${opts.html || ('<p>' + esc(opts.text || '') + '</p>')}</div>
      <div class="na-modal-btns">
        <button type="button" class="btn secondary" data-na="cancel">${esc(opts.cancel || L('Отказ', 'Cancel'))}</button>
        <button type="button" class="btn ${opts.danger ? 'danger' : ''}" data-na="ok">${esc(opts.ok || 'OK')}</button>
      </div>
    </div>`;
    document.body.appendChild(back);
    let done = false;
    function finish(ok) {
      if (done) return;
      done = true;
      const value = ok && opts.read ? opts.read(back) : null;
      document.removeEventListener('keydown', onKey, true);
      back.remove();
      try { if (prev && prev.focus) prev.focus(); } catch (e) { /* нищо */ }
      resolve({ ok, value });
    }
    function onKey(e) {
      if (e.key === 'Escape') { e.preventDefault(); finish(false); }
    }
    document.addEventListener('keydown', onKey, true);
    back.addEventListener('click', (e) => {
      if (e.target === back) { finish(false); return; }
      const b = e.target.closest('[data-na]');
      if (b) finish(b.getAttribute('data-na') === 'ok');
    });
    // При опасни въпроси фокусът е на „Отказ“, за да не се потвърди случайно с Enter
    const focusBtn = back.querySelector(opts.danger ? '[data-na="cancel"]' : '[data-na="ok"]');
    if (focusBtn) focusBtn.focus();
  });
}
function naConfirm(opts) { return naDialog(opts).then((r) => r.ok); }

/* Профил (име на техника за отчетите) */
function naProfileClean(p) {
  p = p && typeof p === 'object' && !Array.isArray(p) ? p : {};
  const s = (v, n) => (typeof v === 'string' ? v : '').trim().slice(0, n);
  return { name: s(p.name, 80), role: s(p.role, 80), company: s(p.company, 80), phone: s(p.phone, 40) };
}
function naProfile() {
  try { return naProfileClean(JSON.parse(naGet('na_profile', 'null'))); } catch (e) { return naProfileClean(null); }
}

/* ---------- Снимки в IndexedDB ---------- */
let naDbP = null;
function naDb() {
  if (naDbP) return naDbP;
  naDbP = new Promise((resolve, reject) => {
    try {
      if (!window.indexedDB) throw new Error('no-idb');
      const req = indexedDB.open('netassist', 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('photos')) db.createObjectStore('photos', { keyPath: 'id' });
      };
      req.onsuccess = () => {
        const db = req.result;
        db.onversionchange = () => { db.close(); naDbP = null; };
        resolve(db);
      };
      req.onerror = () => reject(req.error || new Error('idb'));
      req.onblocked = () => reject(new Error('blocked'));
    } catch (e) { reject(e); }
  });
  naDbP.catch(() => { naDbP = null; });
  return naDbP;
}
function naIdb(mode, fn) {
  return naDb().then((db) => new Promise((resolve, reject) => {
    let tx;
    let out;
    try {
      tx = db.transaction('photos', mode);
      const req = fn(tx.objectStore('photos'));
      if (req) req.onsuccess = () => { out = req.result; };
    } catch (e) { reject(e); return; }
    tx.oncomplete = () => resolve(out);
    tx.onerror = () => reject(tx.error || new Error('idb'));
    tx.onabort = () => reject(tx.error || new Error('abort'));
  }));
}
function naPhotoPut(rec) { return naIdb('readwrite', (s) => s.put(rec)); }
function naPhotoGet(id) { return naIdb('readonly', (s) => s.get(id)).then((r) => r || null); }
function naPhotoDel(id) { return naIdb('readwrite', (s) => s.delete(id)); }
function naPhotoAll() { return naIdb('readonly', (s) => s.getAll()).then((r) => r || []); }
function naPhotoClear() { return naIdb('readwrite', (s) => s.clear()); }

/* ---------- Печат / PDF ---------- */
const naPrintState = { title: null };
function naPrintCleanup() {
  const b = document.getElementById('naPrint');
  if (b) b.remove();
  document.body.classList.remove('na-printing');
  if (naPrintState.title !== null) { document.title = naPrintState.title; naPrintState.title = null; }
}
async function naPrintHtml(html, title) {
  naPrintCleanup();
  const box = document.createElement('div');
  box.id = 'naPrint';
  box.innerHTML = html;
  document.body.appendChild(box);
  document.body.classList.add('na-printing');
  naPrintState.title = document.title;
  if (title) document.title = title;
  const imgs = Array.from(box.querySelectorAll('img'));
  await Promise.all(imgs.map((i) => (i.decode ? i.decode().catch(() => {}) : Promise.resolve())));
  const done = () => { window.removeEventListener('afterprint', done); naPrintCleanup(); };
  window.addEventListener('afterprint', done);
  await naSleep(80);
  try { window.print(); } catch (e) { done(); naToast(L('Този браузър не може да печата оттук.', 'This browser cannot print from here.')); }
}

/* ============================================================
   ДАННИ ЗА ОБЕКТИТЕ
   ============================================================ */
const SM_KEY = 'na_sites';
const SM_MAX_PHOTOS = 12;
const SM_MAX_EQ = 80;

const SM_STATUS = [
  { id: 'planned', bg: 'Планиран', en: 'Planned' },
  { id: 'progress', bg: 'В процес', en: 'In Progress' },
  { id: 'done', bg: 'Завършен', en: 'Completed' },
  { id: 'attention', bg: 'Изисква внимание', en: 'Needs Attention' }
];
const SM_EQ_TYPES = [
  { id: 'router', bg: 'Рутер', en: 'Router', icon: 'router' },
  { id: 'switch', bg: 'Суич', en: 'Switch', icon: 'network' },
  { id: 'ap', bg: 'Access Point', en: 'Access Point', icon: 'wifi' },
  { id: 'ont', bg: 'ONT (оптичен терминал)', en: 'ONT (optical terminal)', icon: 'radio' },
  { id: 'cable', bg: 'Кабел', en: 'Cable', icon: 'cable' },
  { id: 'camera', bg: 'IP камера', en: 'IP camera', icon: 'monitor' },
  { id: 'pc', bg: 'Компютър / сървър', en: 'Computer / server', icon: 'server' },
  { id: 'other', bg: 'Друго', en: 'Other', icon: 'plus' }
];

function smStatus(id) { return SM_STATUS.find((s) => s.id === id) || SM_STATUS[0]; }
function smId() { return 's' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
function smPhotoId() { return 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
function smToday() { return naStamp(); }
function smStr(v, n) { return (typeof v === 'string' ? v : (typeof v === 'number' ? String(v) : '')).slice(0, n); }
function smIsoDate(v) { return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : ''; }
function smFmtDate(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
  return m ? m[3] + '.' + m[2] + '.' + m[1] : '';
}
/* IP: празно, дума (DHCP, PPPoE) или нормален IPv4 (по избор с /24) е наред */
function smIpOk(v) {
  v = String(v || '').trim();
  if (!v) return true;
  return v.split(/[\s,;]+/).filter(Boolean).every((part) => {
    if (!/^[0-9]/.test(part)) return true;
    const m = part.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})(?:\/(\d{1,2}))?$/);
    if (!m) return false;
    for (let i = 1; i <= 4; i++) if (Number(m[i]) > 255) return false;
    return m[5] === undefined || Number(m[5]) <= 32;
  });
}

/* Чисти всичко, което идва от localStorage / от файл за внос */
function smClean(raw) {
  const r = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const eq = (Array.isArray(r.equipment) ? r.equipment : []).slice(0, SM_MAX_EQ).map((e) => {
    e = e && typeof e === 'object' ? e : {};
    let q = Math.round(Number(e.qty));
    if (!isFinite(q) || q < 1) q = 1;
    if (q > 9999) q = 9999;
    return {
      type: SM_EQ_TYPES.some((t) => t.id === e.type) ? e.type : 'other',
      model: smStr(e.model, 80),
      serial: smStr(e.serial, 60),
      ip: smStr(e.ip, 60),
      qty: q,
      note: smStr(e.note, 160)
    };
  });
  const photos = (Array.isArray(r.photos) ? r.photos : [])
    .map((p) => ({ id: smStr(p && p.id, 40), cap: smStr(p && p.cap, 120) }))
    .filter((p) => /^[A-Za-z0-9_-]{3,40}$/.test(p.id))
    .slice(0, SM_MAX_PHOTOS);
  return {
    id: /^[A-Za-z0-9_-]{3,40}$/.test(String(r.id || '')) ? String(r.id) : smId(),
    name: smStr(r.name, 120).trim(),
    address: smStr(r.address, 200).trim(),
    client: smStr(r.client, 120).trim(),
    date: smIsoDate(r.date),
    description: smStr(r.description, 2000),
    work: smStr(r.work, 3000),
    notes: smStr(r.notes, 3000),
    status: SM_STATUS.some((s) => s.id === r.status) ? r.status : 'planned',
    equipment: eq,
    photos,
    created: smStr(r.created, 40),
    updated: smStr(r.updated, 40)
  };
}
function smSorted(list) {
  return list.slice().sort((a, b) => {
    if (a.date !== b.date) return a.date < b.date ? 1 : -1;
    if (a.updated !== b.updated) return a.updated < b.updated ? 1 : -1;
    return a.name.localeCompare(b.name);
  });
}
function smLoad() {
  try {
    const arr = JSON.parse(naGet(SM_KEY, '[]'));
    if (!Array.isArray(arr)) return [];
    const seen = {};
    return smSorted(arr.map(smClean).filter((s) => {
      if (!s.name || seen[s.id]) return false;
      seen[s.id] = true;
      return true;
    }));
  } catch (e) { return []; }
}
function smSave(list) { return naSet(SM_KEY, JSON.stringify(list)); }

/* Броячи за таблото */
function smCounts() {
  const list = smLoad();
  const n = (id) => list.filter((s) => s.status === id).length;
  return { total: list.length, planned: n('planned'), progress: n('progress'), done: n('done'), attention: n('attention') };
}

/* Търсене по име, адрес, клиент, текстове и оборудване (сериен номер, IP, модел) */
function smMatch(s, q) {
  const hay = [s.name, s.address, s.client, s.description, s.work, s.notes]
    .concat(s.equipment.map((e) => [e.model, e.serial, e.ip, e.note].join(' '))).join(' ').toLowerCase();
  return hay.indexOf(q) !== -1;
}

/* Снимка от телефона -> умалена JPEG (голяма за отчета + малка за списъка) */
function smReadImage(file) {
  return new Promise((resolve, reject) => {
    if (!file || !/^image\//.test(file.type || '')) { reject(new Error('type')); return; }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const w = img.naturalWidth;
        const h = img.naturalHeight;
        if (!w || !h) throw new Error('size');
        const make = (max, q) => {
          const k = Math.min(1, max / Math.max(w, h));
          const cw = Math.max(1, Math.round(w * k));
          const ch = Math.max(1, Math.round(h * k));
          const c = document.createElement('canvas');
          c.width = cw; c.height = ch;
          const ctx = c.getContext('2d');
          ctx.fillStyle = '#fff';
          ctx.fillRect(0, 0, cw, ch);
          ctx.drawImage(img, 0, 0, cw, ch);
          return { data: c.toDataURL('image/jpeg', q), w: cw, h: ch };
        };
        const big = make(1280, 0.8);
        const small = make(260, 0.7);
        URL.revokeObjectURL(url);
        resolve({ data: big.data, thumb: small.data, w: big.w, h: big.h });
      } catch (e) { URL.revokeObjectURL(url); reject(e); }
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('decode')); };
    img.src = url;
  });
}

/* ============================================================
   СЪСТОЯНИЕ НА СТРАНИЦАТА
   ============================================================ */
const sm = {
  list: [], q: '', fs: 'all',
  mode: 'list',            // 'list' или 'edit'
  draft: null, isNew: false, dirty: false, busy: false,
  pend: {},                // нови снимки, още незаписани: id -> {data, thumb, w, h}
  removed: [],             // записани снимки, които махаме при „Запази“
  thumbs: {},              // id -> малка картинка за показване
  idb: true
};
const smEl = (id) => document.getElementById(id);

function smStatusBadge(id) {
  const s = smStatus(id);
  return `<span class="sm-badge st-${s.id}">${esc(L(s.bg, s.en))}</span>`;
}

/* ---------- Списък ---------- */
function smChipsHtml() {
  const counts = { all: sm.list.length };
  SM_STATUS.forEach((s) => { counts[s.id] = sm.list.filter((x) => x.status === s.id).length; });
  const chip = (id, label) => `<button type="button" class="sm-fchip ${sm.fs === id ? 'active' : ''}" data-act="chip" data-v="${id}">${esc(label)} <b>${counts[id]}</b></button>`;
  return chip('all', L('Всички', 'All')) + SM_STATUS.map((s) => chip(s.id, L(s.bg, s.en))).join('');
}

function smItemHtml(s) {
  const bits = [];
  if (s.address) bits.push(`<span><i data-lucide="map-pin"></i>${esc(s.address)}</span>`);
  if (s.client) bits.push(`<span><i data-lucide="user"></i>${esc(s.client)}</span>`);
  if (s.date) bits.push(`<span><i data-lucide="calendar"></i>${esc(smFmtDate(s.date))}</span>`);
  const eqCount = s.equipment.reduce((sum, e) => sum + e.qty, 0);
  return `<div class="card sm-item" data-id="${esc(s.id)}">
    <div class="sm-thumb"><i data-lucide="building-2"></i>${s.photos.length ? `<img alt="" data-ph="${esc(s.photos[0].id)}" hidden>` : ''}</div>
    <div class="sm-main">
      <div class="sm-title"><strong>${esc(s.name)}</strong>${smStatusBadge(s.status)}</div>
      <div class="sm-meta">${bits.join('') || `<span class="sm-dim">${esc(L('Няма адрес', 'No address'))}</span>`}</div>
      <div class="sm-meta sm-dim"><span>${esc(L('Оборудване', 'Equipment'))}: ${eqCount}</span><span>${esc(L('Снимки', 'Photos'))}: ${s.photos.length}</span></div>
    </div>
    <div class="sm-actions">
      <button type="button" class="btn small" data-act="edit"><i data-lucide="pencil"></i>${esc(L('Отвори', 'Open'))}</button>
      <button type="button" class="btn secondary small" data-act="pdf"><i data-lucide="file-text"></i>PDF</button>
      <button type="button" class="btn danger small" data-act="del" aria-label="${esc(L('Изтрий', 'Delete'))}" title="${esc(L('Изтрий', 'Delete'))}"><i data-lucide="trash-2"></i></button>
    </div>
  </div>`;
}

function smRenderItems() {
  const host = smEl('smList');
  const chips = smEl('smChips');
  if (!host || !chips) return;
  chips.innerHTML = smChipsHtml();
  const q = sm.q.trim().toLowerCase();
  const shown = sm.list.filter((x) => (sm.fs === 'all' || x.status === sm.fs) && (!q || smMatch(x, q)));
  if (!sm.list.length) {
    host.innerHTML = `<div class="card sm-none"><p>${esc(L('Още няма обекти.', 'No sites yet.'))}</p>
      <p class="hint">${esc(L('Натисни „Нов обект“ и запиши първия си обект: адрес, оборудване, серийни номера, снимки.', 'Press "New site" and record your first site: address, equipment, serial numbers, photos.'))}</p></div>`;
  } else if (!shown.length) {
    host.innerHTML = `<div class="card sm-none"><p>${esc(L('Няма обекти, които да отговарят на търсенето.', 'No sites match your search.'))}</p></div>`;
  } else {
    host.innerHTML = shown.map(smItemHtml).join('');
  }
  naIcons();
  host.querySelectorAll('img[data-ph]').forEach((img) => {
    naPhotoGet(img.getAttribute('data-ph')).then((rec) => {
      if (rec && img.isConnected) { img.src = rec.thumb || rec.data; img.hidden = false; }
    }).catch(() => {});
  });
}

function smRenderList(root) {
  sm.mode = 'list';
  root.innerHTML = `
    <p class="lead">${esc(L(
      'Тук пазиш обектите, на които работиш: адрес, оборудване, серийни номера, IP адреси, снимки и бележки. Накрая правиш PDF отчет. Данните остават само в този браузър - няма облак.',
      'Keep the sites you work on here: address, equipment, serial numbers, IP addresses, photos and notes. Then make a PDF report. The data stays only in this browser - there is no cloud.'))}</p>
    <div class="card">
      <div class="sm-bar">
        <div class="sm-search"><i data-lucide="search"></i>
          <input id="smQ" type="search" autocomplete="off" placeholder="${esc(L('Търси: име, адрес, S/N, IP...', 'Search: name, address, S/N, IP...'))}" value="${esc(sm.q)}"></div>
        <button type="button" class="btn" data-act="new"><i data-lucide="plus"></i>${esc(L('Нов обект', 'New site'))}</button>
      </div>
      <div id="smChips" class="sm-chips"></div>
    </div>
    <div id="smList"></div>`;
  smRenderItems();
}

/* ---------- Редакция ---------- */
function smEqRowHtml(e, i) {
  const opts = SM_EQ_TYPES.map((t) => `<option value="${t.id}" ${t.id === e.type ? 'selected' : ''}>${esc(L(t.bg, t.en))}</option>`).join('');
  return `<div class="sm-eq" data-i="${i}">
    <label class="sm-c t"><span class="sm-cl">${esc(L('Тип', 'Type'))}</span><select data-k="type">${opts}</select></label>
    <label class="sm-c m"><span class="sm-cl">${esc(L('Модел / име', 'Model / name'))}</span><input data-k="model" type="text" maxlength="80" value="${esc(e.model)}"></label>
    <label class="sm-c s"><span class="sm-cl">${esc(L('Сериен номер (S/N)', 'Serial number (S/N)'))}</span><input data-k="serial" type="text" maxlength="60" value="${esc(e.serial)}"></label>
    <label class="sm-c p"><span class="sm-cl">${esc(L('IP адрес', 'IP address'))}</span><input data-k="ip" type="text" maxlength="60" class="${smIpOk(e.ip) ? '' : 'bad'}" value="${esc(e.ip)}"></label>
    <label class="sm-c q"><span class="sm-cl">${esc(L('Брой', 'Qty'))}</span><input data-k="qty" type="number" min="1" max="9999" step="1" value="${esc(String(e.qty))}"></label>
    <label class="sm-c n"><span class="sm-cl">${esc(L('Бележка (напр. 20 м Cat6)', 'Note (e.g. 20 m Cat6)'))}</span><input data-k="note" type="text" maxlength="160" value="${esc(e.note)}"></label>
    <div class="sm-c x">
      <button type="button" class="sm-ib" data-act="eq-dup" title="${esc(L('Копирай реда', 'Duplicate row'))}" aria-label="${esc(L('Копирай реда', 'Duplicate row'))}"><i data-lucide="copy"></i></button>
      <button type="button" class="sm-ib" data-act="eq-rm" title="${esc(L('Махни реда', 'Remove row'))}" aria-label="${esc(L('Махни реда', 'Remove row'))}"><i data-lucide="trash-2"></i></button>
    </div>
  </div>`;
}

function smIpWarn() {
  const w = smEl('smIpWarn');
  if (!w || !sm.draft) return;
  const bad = sm.draft.equipment.filter((e) => !smIpOk(e.ip)).length;
  w.style.display = bad ? 'block' : 'none';
  w.textContent = bad
    ? L('Внимание: ' + bad + ' IP адрес(а) изглеждат неправилни (пример за правилен: 192.168.1.1). Можеш да запазиш и така.',
      'Warning: ' + bad + ' IP address(es) look wrong (a correct one looks like 192.168.1.1). You can still save.')
    : '';
}

function smRenderEq() {
  const host = smEl('smEq');
  if (!host || !sm.draft) return;
  const eq = sm.draft.equipment;
  host.innerHTML = eq.length
    ? `<div class="sm-eq-head"><span>${esc(L('Тип', 'Type'))}</span><span>${esc(L('Модел / име', 'Model / name'))}</span><span>S/N</span><span>IP</span><span>${esc(L('Брой', 'Qty'))}</span><span>${esc(L('Бележка', 'Note'))}</span><span></span></div>${eq.map(smEqRowHtml).join('')}`
    : `<p class="hint sm-noeq">${esc(L('Още няма добавено оборудване. Натисни бутон отдолу, за да добавиш рутер, суич, кабел...', 'No equipment added yet. Press a button below to add a router, switch, cable...'))}</p>`;
  naIcons();
  smIpWarn();
}

function smPhMsg(text) {
  const m = smEl('smPhMsg');
  if (m) { m.textContent = text || ''; m.style.display = text ? 'block' : 'none'; }
}

function smRenderPh() {
  const host = smEl('smPh');
  if (!host || !sm.draft) return;
  const ph = sm.draft.photos;
  host.innerHTML = ph.map((p, i) => `<figure class="sm-ph" data-pid="${esc(p.id)}">
      <img alt="" data-t="${esc(p.id)}">
      <input type="text" maxlength="120" data-pc="${i}" value="${esc(p.cap)}" placeholder="${esc(L('Надпис (по избор)', 'Caption (optional)'))}">
      <button type="button" class="sm-ib" data-act="ph-rm" title="${esc(L('Махни снимката', 'Remove photo'))}" aria-label="${esc(L('Махни снимката', 'Remove photo'))}"><i data-lucide="trash-2"></i></button>
    </figure>`).join('');
  host.querySelectorAll('img[data-t]').forEach((img) => {
    const src = sm.thumbs[img.getAttribute('data-t')];
    if (src) img.src = src;
  });
  naIcons();
}

/* Зарежда малките картинки на вече записаните снимки */
async function smLoadThumbs(d) {
  let changed = false;
  for (const p of d.photos) {
    if (sm.thumbs[p.id]) continue;
    try {
      const rec = await naPhotoGet(p.id);
      if (rec) { sm.thumbs[p.id] = rec.thumb || rec.data; changed = true; }
    } catch (e) { /* няма достъп до IndexedDB */ }
    if (sm.draft !== d) return;
  }
  if (changed && sm.draft === d) smRenderPh();
}

function smRenderEdit(root) {
  sm.mode = 'edit';
  const d = sm.draft;
  const statusOpts = SM_STATUS.map((s) => `<option value="${s.id}" ${s.id === d.status ? 'selected' : ''}>${esc(L(s.bg, s.en))}</option>`).join('');
  const quick = SM_EQ_TYPES.map((t) => `<button type="button" class="sm-add" data-act="eq-add" data-type="${t.id}"><i data-lucide="${t.icon}"></i><span>${esc(L(t.bg, t.en))}</span></button>`).join('');
  root.innerHTML = `
    <div class="sm-back"><button type="button" class="btn secondary small" data-act="back"><i data-lucide="arrow-left"></i>${esc(L('Към списъка', 'Back to list'))}</button></div>

    <div class="card">
      <h2 class="sm-h">${esc(sm.isNew ? L('Нов обект', 'New site') : L('Промяна на обект', 'Edit site'))}</h2>
      <div class="form-row">
        <div class="field sm-grow"><label for="smName">${esc(L('Име на обекта', 'Site name'))} *</label>
          <input id="smName" data-f="name" type="text" maxlength="120" value="${esc(d.name)}"></div>
        <div class="field"><label for="smDate">${esc(L('Дата', 'Date'))}</label>
          <input id="smDate" data-f="date" type="date" value="${esc(d.date)}"></div>
        <div class="field"><label for="smStatus">${esc(L('Статус', 'Status'))}</label>
          <select id="smStatus" data-f="status">${statusOpts}</select></div>
      </div>
      <div class="form-row">
        <div class="field sm-grow"><label for="smAddr">${esc(L('Адрес', 'Address'))}</label>
          <input id="smAddr" data-f="address" type="text" maxlength="200" value="${esc(d.address)}"></div>
        <div class="field sm-grow"><label for="smClient">${esc(L('Клиент (по избор)', 'Client (optional)'))}</label>
          <input id="smClient" data-f="client" type="text" maxlength="120" value="${esc(d.client)}"></div>
      </div>
      <div class="field"><label for="smDesc">${esc(L('Описание', 'Description'))}</label>
        <textarea id="smDesc" data-f="description" maxlength="2000">${esc(d.description)}</textarea></div>
    </div>

    <div class="card">
      <h2 class="sm-h">${esc(L('Оборудване', 'Equipment'))}</h2>
      <p class="hint" style="margin-top:0">${esc(L('Рутери, суичове, Access Point-и, кабели... със сериен номер и IP. Не записвай пароли!', 'Routers, switches, Access Points, cables... with serial number and IP. Do not write passwords!'))}</p>
      <div id="smEq"></div>
      <div id="smIpWarn" class="hint sm-warn" style="display:none"></div>
      <div class="sm-addrow"><span class="sm-lbl">${esc(L('Добави:', 'Add:'))}</span>${quick}</div>
    </div>

    <div class="card">
      <div class="field"><label for="smWork">${esc(L('Извършена работа', 'Work performed'))}</label>
        <textarea id="smWork" data-f="work" maxlength="3000">${esc(d.work)}</textarea></div>
      <div class="field" style="margin-top:10px"><label for="smNotes">${esc(L('Бележки', 'Notes'))}</label>
        <textarea id="smNotes" data-f="notes" maxlength="3000">${esc(d.notes)}</textarea></div>
    </div>

    <div class="card">
      <h2 class="sm-h">${esc(L('Снимки', 'Photos'))}</h2>
      <p class="hint" style="margin-top:0">${esc(L('Снимките се умаляват и се пазят само в този браузър. До ' + SM_MAX_PHOTOS + ' на обект.', 'Photos are resized and kept only in this browser. Up to ' + SM_MAX_PHOTOS + ' per site.'))}</p>
      <div id="smPh" class="sm-photos"></div>
      <div id="smPhMsg" class="hint" style="display:none"></div>
      <div class="form-row" style="margin-top:8px">
        <button type="button" class="btn secondary" data-act="ph-add"><i data-lucide="camera"></i>${esc(L('Добави снимки', 'Add photos'))}</button>
        <input id="smFile" type="file" accept="image/*" multiple hidden>
      </div>
    </div>

    <div id="smErr" class="error-box" style="display:none"></div>
    <div class="form-row sm-foot">
      <button type="button" class="btn" data-act="save"><i data-lucide="save"></i>${esc(L('Запази', 'Save'))}</button>
      <button type="button" class="btn secondary" data-act="pdf-draft"><i data-lucide="file-text"></i>${esc(L('PDF отчет', 'PDF report'))}</button>
      <button type="button" class="btn secondary" data-act="cancel">${esc(L('Отказ', 'Cancel'))}</button>
      ${sm.isNew ? '' : `<button type="button" class="btn danger" data-act="del-draft"><i data-lucide="trash-2"></i>${esc(L('Изтрий обекта', 'Delete site'))}</button>`}
    </div>
    <p class="hint">${esc(L('„PDF отчет“ се отваря като печат: избери „Запази като PDF“ (Save as PDF).', '"PDF report" opens the print window: choose "Save as PDF".'))}</p>`;
  smRenderEq();
  smRenderPh();
  if (!sm.idb) smPhMsg(L('Този браузър не позволява запазване на снимки (IndexedDB не работи, например в частен режим).', 'This browser does not allow saving photos (IndexedDB is not available, for example in private mode).'));
  naIcons();
}

function smErr(text) {
  const e = smEl('smErr');
  if (!e) return;
  e.textContent = text || '';
  e.style.display = text ? 'block' : 'none';
}

function smRender() {
  const root = smEl('smRoot');
  if (!root) return;
  if (sm.mode === 'edit' && sm.draft) smRenderEdit(root); else smRenderList(root);
}

/* ---------- Действия ---------- */
function smOpenEdit(id) {
  const found = id ? sm.list.find((s) => s.id === id) : null;
  if (id && !found) return;
  sm.isNew = !found;
  sm.draft = found ? JSON.parse(JSON.stringify(found)) : smClean({ date: smToday(), status: 'planned' });
  sm.pend = {}; sm.removed = []; sm.thumbs = {}; sm.dirty = false; sm.busy = false;
  sm.mode = 'edit';
  smRender();
  const root = smEl('smRoot');
  if (root && root.scrollIntoView) root.scrollIntoView({ block: 'start' });
  smLoadThumbs(sm.draft);
  if (sm.isNew) { const n = smEl('smName'); if (n) n.focus(); }
}

function smBackToList() {
  sm.mode = 'list'; sm.draft = null; sm.pend = {}; sm.removed = []; sm.thumbs = {}; sm.dirty = false;
  smRender();
}

async function smBack() {
  if (sm.busy) return;
  if (sm.dirty) {
    const ok = await naConfirm({
      title: L('Да откажа ли промените?', 'Discard changes?'),
      text: L('Имаш неспазени промени. Ако излезеш сега, те ще се загубят.', 'You have unsaved changes. If you leave now they will be lost.'),
      ok: L('Откажи промените', 'Discard changes'), cancel: L('Остани', 'Stay'), danger: true
    });
    if (!ok) return;
  }
  smBackToList();
}

async function smAddFiles(files) {
  const d = sm.draft;
  const arr = Array.from(files || []);
  if (!d || !arr.length) return;
  if (!sm.idb) { smPhMsg(L('Този браузър не позволява запазване на снимки.', 'This browser does not allow saving photos.')); return; }
  const room = SM_MAX_PHOTOS - d.photos.length;
  if (room <= 0) { smPhMsg(L('Най-много ' + SM_MAX_PHOTOS + ' снимки на обект.', 'At most ' + SM_MAX_PHOTOS + ' photos per site.')); return; }
  const take = arr.slice(0, room);
  let failed = 0;
  smPhMsg(L('Обработвам снимките...', 'Processing photos...'));
  for (const f of take) {
    try {
      const r = await smReadImage(f);
      if (sm.draft !== d) return;
      const id = smPhotoId();
      sm.pend[id] = r;
      sm.thumbs[id] = r.thumb;
      d.photos.push({ id, cap: '' });
      sm.dirty = true;
    } catch (e) { failed++; }
  }
  if (sm.draft !== d) return;
  smRenderPh();
  const parts = [];
  if (failed) parts.push(L(failed + ' файла не можах да отворя (трябва да са снимки: JPG, PNG, WebP).', 'I could not open ' + failed + ' file(s) (they must be pictures: JPG, PNG, WebP).'));
  if (arr.length > take.length) parts.push(L('Взех само първите ' + take.length + ' (лимит ' + SM_MAX_PHOTOS + ').', 'Took only the first ' + take.length + ' (limit ' + SM_MAX_PHOTOS + ').'));
  smPhMsg(parts.join(' '));
}

function smRemovePhoto(pid) {
  const d = sm.draft;
  if (!d) return;
  d.photos = d.photos.filter((p) => p.id !== pid);
  if (sm.pend[pid]) delete sm.pend[pid]; else sm.removed.push(pid);
  delete sm.thumbs[pid];
  sm.dirty = true;
  smRenderPh();
}

async function smSaveDraft() {
  const d = sm.draft;
  if (!d || sm.busy) return;
  if (!String(d.name || '').trim()) {
    smErr(L('Въведи име на обекта.', 'Enter the site name.'));
    const n = smEl('smName'); if (n) n.focus();
    return;
  }
  sm.busy = true;
  smErr('');
  const rec = smClean(d);
  rec.equipment = rec.equipment.filter((e) => e.model || e.serial || e.ip || e.note);
  const now = new Date().toISOString();
  rec.updated = now;
  if (!rec.created) rec.created = now;
  const added = [];
  try {
    for (const p of rec.photos) {
      const r = sm.pend[p.id];
      if (r) {
        await naPhotoPut({ id: p.id, siteId: rec.id, data: r.data, thumb: r.thumb, w: r.w, h: r.h, ts: Date.now() });
        added.push(p.id);
      }
    }
    const list = sm.list.filter((x) => x.id !== rec.id);
    list.push(rec);
    if (!smSave(list)) throw new Error('quota');
    sm.list = smSorted(list);
    for (const id of sm.removed) {
      if (!rec.photos.some((p) => p.id === id)) { try { await naPhotoDel(id); } catch (e) { /* нищо */ } }
    }
    naToast(L('Обектът е запазен.', 'Site saved.'));
    smBackToList();
  } catch (e) {
    for (const id of added) naPhotoDel(id).catch(() => {});
    smErr(String(e && e.message) === 'quota'
      ? L('Паметта на браузъра е пълна и не мога да запазя. Направи копие от „Настройки“ и изтрий стари обекти.', 'The browser storage is full, I cannot save. Make a backup in "Settings" and delete old sites.')
      : L('Не можах да запазя снимките в този браузър.', 'I could not save the photos in this browser.'));
  } finally {
    sm.busy = false;
  }
}

async function smConfirmDelete(id) {
  const s = sm.list.find((x) => x.id === id);
  if (!s) return;
  const ok = await naConfirm({
    title: L('Да изтрия ли обекта?', 'Delete this site?'),
    html: `<p>${esc(L('Ще изтрия „', 'I will delete "'))}<b>${esc(s.name)}</b>${esc(L('“ заедно с оборудването и снимките му. Това не може да се върне.', '" together with its equipment and photos. This cannot be undone.'))}</p>`,
    ok: L('Изтрий', 'Delete'), danger: true
  });
  if (!ok) return;
  const list = sm.list.filter((x) => x.id !== id);
  if (!smSave(list)) { naToast(L('Не можах да запиша промяната.', 'I could not save the change.')); return; }
  sm.list = list;
  for (const p of s.photos) { try { await naPhotoDel(p.id); } catch (e) { /* нищо */ } }
  naToast(L('Обектът е изтрит.', 'Site deleted.'));
  if (sm.mode === 'edit') smBackToList(); else smRenderItems();
}

function smEqAdd(type) {
  const d = sm.draft;
  if (!d) return;
  if (d.equipment.length >= SM_MAX_EQ) { smErr(L('Най-много ' + SM_MAX_EQ + ' реда оборудване.', 'At most ' + SM_MAX_EQ + ' equipment rows.')); return; }
  d.equipment.push({ type: SM_EQ_TYPES.some((t) => t.id === type) ? type : 'other', model: '', serial: '', ip: '', qty: 1, note: '' });
  sm.dirty = true;
  smErr('');
  smRenderEq();
  const rows = document.querySelectorAll('#smEq .sm-eq');
  const last = rows[rows.length - 1];
  const inp = last && last.querySelector('[data-k="model"]');
  if (inp) inp.focus();
}

/* ---------- PDF отчет ---------- */
function smReportHtml(s, photos) {
  const prof = naProfile();
  const by = [prof.name, prof.role, prof.company, prof.phone].filter(Boolean).join(', ');
  const dash = (v) => (v && String(v).trim() ? esc(v) : '—');
  const st = smStatus(s.status);
  const eq = s.equipment.filter((e) => e.model || e.serial || e.ip || e.note);
  const typeName = (id) => { const t = SM_EQ_TYPES.find((x) => x.id === id); return t ? L(t.bg, t.en) : id; };
  const text = (title, txt) => (txt && txt.trim() ? `<h2>${esc(title)}</h2><div class="rp-text">${esc(txt)}</div>` : '');
  const eqTable = eq.length ? `<h2>${esc(L('Оборудване', 'Equipment'))}</h2>
    <table class="rp-eq"><thead><tr><th>#</th><th>${esc(L('Тип', 'Type'))}</th><th>${esc(L('Модел / име', 'Model / name'))}</th><th>S/N</th><th>IP</th><th>${esc(L('Бр.', 'Qty'))}</th><th>${esc(L('Бележка', 'Note'))}</th></tr></thead><tbody>
    ${eq.map((e, i) => `<tr><td>${i + 1}</td><td>${esc(typeName(e.type))}</td><td>${dash(e.model)}</td><td>${dash(e.serial)}</td><td>${dash(e.ip)}</td><td>${e.qty}</td><td>${dash(e.note)}</td></tr>`).join('')}
    </tbody></table>` : '';
  const figs = photos.length ? `<h2>${esc(L('Снимки', 'Photos'))}</h2><div class="rp-photos">${photos.map((p, i) => `<figure><img alt="" src="${esc(p.data)}"><figcaption>${esc(L('Снимка', 'Photo'))} ${i + 1}${p.cap ? ' - ' + esc(p.cap) : ''}</figcaption></figure>`).join('')}</div>` : '';
  const now = new Date();
  const stamp = naPad(now.getDate()) + '.' + naPad(now.getMonth() + 1) + '.' + now.getFullYear() + ' ' + naPad(now.getHours()) + ':' + naPad(now.getMinutes());
  return `<div class="rp">
    <div class="rp-head">
      <div class="rp-brand"><svg viewBox="0 0 64 64" aria-hidden="true"><g stroke="#2563eb" stroke-width="4" fill="none" stroke-linecap="round"><line x1="32" y1="32" x2="12" y2="14"/><line x1="32" y1="32" x2="52" y2="14"/><line x1="32" y1="32" x2="12" y2="50"/><line x1="32" y1="32" x2="52" y2="50"/></g><circle cx="12" cy="14" r="6" fill="#2563eb"/><circle cx="52" cy="14" r="6" fill="#2563eb"/><circle cx="12" cy="50" r="6" fill="#2563eb"/><circle cx="52" cy="50" r="6" fill="#2563eb"/><circle cx="32" cy="32" r="9" fill="#dc2626"/></svg><b>NETASSIST</b></div>
      <div class="rp-doc">${esc(L('ОТЧЕТ ЗА ОБЕКТ', 'SITE REPORT'))}</div>
    </div>
    <h1>${esc(s.name || L('Обект без име', 'Unnamed site'))}</h1>
    <table class="rp-info">
      <tr><th>${esc(L('Адрес', 'Address'))}</th><td>${dash(s.address)}</td><th>${esc(L('Дата', 'Date'))}</th><td>${dash(smFmtDate(s.date))}</td></tr>
      <tr><th>${esc(L('Клиент', 'Client'))}</th><td>${dash(s.client)}</td><th>${esc(L('Статус', 'Status'))}</th><td><span class="rp-st rp-${st.id}">${esc(L(st.bg, st.en))}</span></td></tr>
      <tr><th>${esc(L('Изготвил', 'Prepared by'))}</th><td colspan="3">${dash(by)}</td></tr>
    </table>
    ${text(L('Описание', 'Description'), s.description)}
    ${eqTable}
    ${text(L('Извършена работа', 'Work performed'), s.work)}
    ${text(L('Бележки', 'Notes'), s.notes)}
    ${figs}
    <div class="rp-sign"><div><span></span>${esc(L('Техник', 'Technician'))}</div><div><span></span>${esc(L('Клиент', 'Client'))}</div></div>
    <div class="rp-foot">${esc(L('Генерирано от NETASSIST на ', 'Generated by NETASSIST on '))}${stamp}</div>
  </div>`;
}

async function smPrintSite(s) {
  const photos = [];
  for (const p of s.photos) {
    let data = sm.pend[p.id] ? sm.pend[p.id].data : null;
    if (!data) {
      try { const rec = await naPhotoGet(p.id); if (rec) data = rec.data; } catch (e) { /* без снимка */ }
    }
    if (data) photos.push({ data, cap: p.cap });
  }
  const safe = String(s.name || 'obekt').replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 60);
  await naPrintHtml(smReportHtml(s, photos), 'NETASSIST - ' + safe + (s.date ? ' - ' + s.date : ''));
}

function smPdfById(id) {
  const s = sm.list.find((x) => x.id === id);
  if (s) smPrintSite(s);
}
function smPdfDraft() {
  if (!sm.draft) return;
  const s = smClean(sm.draft);
  s.name = String(sm.draft.name || '').trim();
  smPrintSite(s);
}

/* ---------- Събития ---------- */
function smOnClick(e) {
  const b = e.target.closest('[data-act]');
  if (!b || !e.currentTarget.contains(b)) return;
  const act = b.dataset.act;
  const item = b.closest('[data-id]');
  const id = item ? item.dataset.id : null;
  const row = b.closest('.sm-eq');
  switch (act) {
    case 'new': smOpenEdit(null); break;
    case 'edit': smOpenEdit(id); break;
    case 'pdf': smPdfById(id); break;
    case 'del': smConfirmDelete(id); break;
    case 'chip': sm.fs = b.dataset.v || 'all'; smRenderItems(); break;
    case 'back': case 'cancel': smBack(); break;
    case 'save': smSaveDraft(); break;
    case 'pdf-draft': smPdfDraft(); break;
    case 'del-draft': if (sm.draft) smConfirmDelete(sm.draft.id); break;
    case 'eq-add': smEqAdd(b.dataset.type); break;
    case 'eq-dup': {
      const i = row ? Number(row.dataset.i) : -1;
      if (sm.draft && sm.draft.equipment[i] && sm.draft.equipment.length < SM_MAX_EQ) {
        sm.draft.equipment.splice(i + 1, 0, Object.assign({}, sm.draft.equipment[i]));
        sm.dirty = true;
        smRenderEq();
      }
      break;
    }
    case 'eq-rm': {
      const i = row ? Number(row.dataset.i) : -1;
      if (sm.draft && sm.draft.equipment[i]) { sm.draft.equipment.splice(i, 1); sm.dirty = true; smRenderEq(); }
      break;
    }
    case 'ph-add': { const f = smEl('smFile'); if (f) f.click(); break; }
    case 'ph-rm': { const fig = b.closest('[data-pid]'); if (fig) smRemovePhoto(fig.dataset.pid); break; }
    default: break;
  }
}

function smOnInput(e) {
  const t = e.target;
  if (t.id === 'smQ') {
    // Само ако текстът наистина се е променил. Иначе при „change“ (когато полето
    // загуби фокус) списъкът се прерисува точно между натискането и отпускането
    // на бутона и първото натискане на „PDF“ / „Отвори“ се губи.
    if (sm.q !== t.value) { sm.q = t.value; smRenderItems(); }
    return;
  }
  const d = sm.draft;
  if (!d || sm.mode !== 'edit') return;
  if (t.dataset.f) {
    d[t.dataset.f] = t.value;
    sm.dirty = true;
    return;
  }
  const row = t.closest('.sm-eq');
  if (row && t.dataset.k) {
    const e2 = d.equipment[Number(row.dataset.i)];
    if (!e2) return;
    e2[t.dataset.k] = t.value;
    sm.dirty = true;
    if (t.dataset.k === 'ip') { t.classList.toggle('bad', !smIpOk(t.value)); smIpWarn(); }
    return;
  }
  if (t.dataset.pc !== undefined) {
    const p = d.photos[Number(t.dataset.pc)];
    if (p) { p.cap = t.value; sm.dirty = true; }
  }
}

function smOnChange(e) {
  const t = e.target;
  if (t.id === 'smFile') { const files = Array.from(t.files || []); t.value = ''; smAddFiles(files); return; }
  smOnInput(e);
}

/* ---------- Страницата ---------- */
function renderSites(view) {
  naPrintCleanup();
  sm.list = smLoad();
  sm.q = ''; sm.fs = 'all'; sm.mode = 'list'; sm.draft = null;
  sm.pend = {}; sm.removed = []; sm.thumbs = {}; sm.dirty = false; sm.busy = false; sm.idb = true;
  view.innerHTML = '<span data-na-marker="sites" hidden></span><div id="smRoot" class="sm-wrap"></div>';
  const root = view.querySelector('#smRoot');
  root.addEventListener('click', smOnClick);
  root.addEventListener('input', smOnInput);
  root.addEventListener('change', smOnChange);
  smRender();
  naDb().catch(() => {
    sm.idb = false;
    if (sm.mode === 'edit') smPhMsg(L('Този браузър не позволява запазване на снимки (IndexedDB не работи, например в частен режим).', 'This browser does not allow saving photos (IndexedDB is not available, for example in private mode).'));
  });
}