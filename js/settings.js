/* ============================================================
   NETASSIST - Етап 7: Настройки
   - тема (тъмна / светла) и език (BG / EN)
   - профил (името на техника влиза в PDF отчетите)
   - колко място заемат данните
   - копие (експорт), връщане от копие (импорт), изтриване

   Всички данни са САМО в този браузър. Няма облак.
   Помощниците (naGet, naSet, naToast, naConfirm, naPhoto...) са в sites.js.
   ============================================================ */

/* ---------- Кои данни са „мои“ ---------- */
/* Мои данни: ключове na_... без кеша (кешът има знака | в името) и без тема/език */
function stIsDataKey(k) {
  return typeof k === 'string' && /^na_/.test(k) && k.indexOf('|') === -1 && !/theme|lang/i.test(k);
}
function stIsCacheKey(k) {
  return typeof k === 'string' && /^na_/.test(k) && k.indexOf('|') !== -1;
}
function stKeys(test) {
  const out = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (test(k)) out.push(k);
    }
  } catch (e) { /* нищо */ }
  return out;
}
const stDataKeys = () => stKeys(stIsDataKey);
const stCacheKeys = () => stKeys(stIsCacheKey);

/* ---------- Тема и език ---------- */
function stBgOf(el) {
  if (!el) return null;
  const m = getComputedStyle(el).backgroundColor.match(/[\d.]+/g);
  if (!m || m.length < 3) return null;
  if (m.length > 3 && parseFloat(m[3]) === 0) return null;
  return m.map(Number);
}
/* Светла ли е темата? Гледаме реалния цвят на фона, както го вижда потребителят */
function naIsLight() {
  const els = [document.body, document.getElementById('app'), document.documentElement];
  for (const el of els) {
    const c = stBgOf(el);
    if (c) return (0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]) / 255 > 0.5;
  }
  const attr = (document.documentElement.className + ' ' + document.body.className + ' ' +
    (document.documentElement.getAttribute('data-theme') || '') + ' ' + (document.body.getAttribute('data-theme') || '')).toLowerCase();
  return /\blight\b/.test(attr);
}
function stThemeSig() {
  const cs = (el) => { try { const c = getComputedStyle(el); return c.backgroundColor + '|' + c.color; } catch (e) { return ''; } };
  return [document.documentElement.className, document.documentElement.getAttribute('data-theme'),
    document.body.className.replace(/\bna-printing\b/, ''), document.body.getAttribute('data-theme'),
    cs(document.body), cs(document.documentElement)].join('#');
}
function stLang() { return L('bg', 'en') === 'bg' ? 'bg' : 'en'; }

/* Сменя темата с бутона горе вдясно (същият, който работи и сега) */
async function stSetTheme(wantLight) {
  const btn = document.getElementById('themeBtn');
  if (!btn) { naToast(L('Не намерих бутона за тема.', 'I could not find the theme button.')); return; }
  if (naIsLight() === wantLight) return;
  const noTrans = document.createElement('style');
  noTrans.textContent = '*,*::before,*::after{transition:none!important}';
  document.head.appendChild(noTrans);
  try {
    for (let i = 0; i < 3 && naIsLight() !== wantLight; i++) {
      const before = stThemeSig();
      btn.click();
      await naSleep(120);
      if (stThemeSig() === before) break;   // бутонът не промени нищо - спираме
    }
  } finally {
    setTimeout(() => noTrans.remove(), 500);
  }
  if (naIsLight() !== wantLight) naToast(L('Не успях да сменя темата. Ползвай бутона горе вдясно.', 'I could not change the theme. Use the button at the top right.'));
}

/* Сменя езика с бутона BG/EN горе вдясно */
async function stSetLang(want) {
  if (stLang() === want) return;
  const btn = document.getElementById('langBtn');
  for (let i = 0; i < 2 && stLang() !== want; i++) {
    if (btn) btn.click();
    await naSleep(120);
  }
  if (stLang() !== want && typeof setLang === 'function') {
    try { setLang(want); } catch (e) { /* нищо */ }
  }
}

/* ---------- Сваляне на файл ---------- */
function stDownload(name, text, mime) {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
function stReadText(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result || ''));
    r.onerror = () => reject(r.error || new Error('read'));
    r.readAsText(file);
  });
}

/* ---------- Колко място заемат данните ---------- */
function stPhotoStats() {
  return naDb().then((db) => new Promise((resolve, reject) => {
    let n = 0;
    let bytes = 0;
    const tx = db.transaction('photos', 'readonly');
    const req = tx.objectStore('photos').openCursor();
    req.onsuccess = () => {
      const c = req.result;
      if (c) {
        n++;
        const v = c.value || {};
        bytes += (v.data ? v.data.length : 0) + (v.thumb ? v.thumb.length : 0);
        c.continue();
      }
    };
    tx.oncomplete = () => resolve({ n, bytes });
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  }));
}

function stKeyInfo(key, count) {
  const raw = naGet(key, null);
  if (raw === null) return null;
  let n = null;
  try { n = count(JSON.parse(raw)); } catch (e) { n = null; }
  return { n, bytes: (key.length + raw.length) * 2 };
}

async function stFillUsage(root) {
  const box = root.querySelector('#stUsage');
  if (!box) return;
  const no = `<span class="sm-dim">${esc(L('Няма данни', 'No data'))}</span>`;
  const len = (v) => (Array.isArray(v) ? v.length : null);
  const rows = [];
  const add = (label, info, unitBg, unitEn) => {
    rows.push(`<tr><td>${esc(label)}</td><td>${info && info.n !== null && info.n > 0
      ? esc(info.n + ' ' + L(unitBg, unitEn)) + ' · ≈ ' + esc(naFmtBytes(info.bytes)) : no}</td></tr>`);
  };
  add(L('Обекти (текст)', 'Sites (text)'), stKeyInfo(SM_KEY, len), 'обекта', 'sites');
  let ph = null;
  try { ph = await stPhotoStats(); } catch (e) { ph = false; }
  rows.push(`<tr><td>${esc(L('Снимки на обектите', 'Site photos'))}</td><td>${ph === false
    ? `<span class="sm-dim">${esc(L('Не мога да ги прочета в този браузър', 'Cannot read them in this browser'))}</span>`
    : (ph && ph.n ? esc(ph.n + ' ' + L('снимки', 'photos')) + ' · ≈ ' + esc(naFmtBytes(ph.bytes)) : no)}</td></tr>`);
  add(L('Точки на работната карта', 'Work map points'), stKeyInfo('na_wm_points', len), 'точки', 'points');
  add(L('Измервания на скоростта', 'Speed measurements'), stKeyInfo('na_speed_history', len), 'измервания', 'measurements');
  add(L('Схема на симулатора', 'Simulator diagram'), stKeyInfo('na_sim_state', (v) => (v && Array.isArray(v.devices) ? v.devices.length : null)), 'устройства', 'devices');
  const prof = naProfile();
  rows.push(`<tr><td>${esc(L('Профил', 'Profile'))}</td><td>${prof.name || prof.role || prof.company || prof.phone ? esc(L('Попълнен', 'Filled in')) : no}</td></tr>`);
  const cacheKeys = stCacheKeys();
  let cacheBytes = 0;
  cacheKeys.forEach((k) => { cacheBytes += (k.length + (naGet(k, '') || '').length) * 2; });
  rows.push(`<tr><td>${esc(L('Кеш на световни данни (може да се изтрие)', 'World data cache (can be deleted)'))}</td><td>${cacheKeys.length
    ? esc(cacheKeys.length + ' ' + L('записа', 'entries')) + ' · ≈ ' + esc(naFmtBytes(cacheBytes)) : no}</td></tr>`);

  let est = '';
  try {
    if (navigator.storage && navigator.storage.estimate) {
      const e = await navigator.storage.estimate();
      if (e && e.usage) est = L('Общо заето от сайта (с кеша на файловете): ≈ ', 'Total used by the site (with the file cache): ≈ ') + naFmtBytes(e.usage) + '. ';
    }
  } catch (e) { /* нищо */ }
  let pers = '';
  try {
    if (navigator.storage && navigator.storage.persisted) {
      pers = (await navigator.storage.persisted())
        ? L('Браузърът пази данните ти от автоматично изтриване.', 'The browser protects your data from automatic deletion.')
        : L('Браузърът може да изтрие данните при липса на място. Направи копие от време на време.', 'The browser may delete the data if it runs out of space. Make a backup now and then.');
    }
  } catch (e) { /* нищо */ }
  if (!box.isConnected) return;
  box.innerHTML = `<div class="table-wrap"><table class="data-table"><thead><tr><th>${esc(L('Какво', 'What'))}</th><th>${esc(L('Колко', 'How much'))}</th></tr></thead><tbody>${rows.join('')}</tbody></table></div>
    <p class="hint">${esc(est + pers)}</p>`;
}

async function stPersist() {
  if (!navigator.storage || !navigator.storage.persist) {
    naToast(L('Този браузър не поддържа това.', 'This browser does not support this.'));
    return;
  }
  let ok = false;
  try { ok = await navigator.storage.persist(); } catch (e) { ok = false; }
  naToast(ok
    ? L('Готово: браузърът ще пази данните ти.', 'Done: the browser will keep your data.')
    : L('Браузърът не разреши това сега (инсталираното приложение обикновено получава разрешение).', 'The browser did not allow this now (an installed app usually gets permission).'));
  const root = document.getElementById('stRoot');
  if (root) stFillUsage(root);
}

/* ---------- Копие: експорт ---------- */
async function stExport() {
  const keys = {};
  stDataKeys().forEach((k) => { keys[k] = naGet(k, ''); });
  let photos = [];
  let photoFail = false;
  try { photos = await naPhotoAll(); } catch (e) { photoFail = true; }
  if (!Object.keys(keys).length && !photos.length) {
    naToast(L('Още няма данни за копие.', 'There is no data to back up yet.'));
    return;
  }
  const payload = {
    app: 'NETASSIST', format: 1, exported: new Date().toISOString(), keys,
    photos: photos.map((p) => ({ id: p.id, siteId: p.siteId, data: p.data, thumb: p.thumb, w: p.w, h: p.h, ts: p.ts }))
  };
  const json = JSON.stringify(payload);
  stDownload('netassist-copy-' + naStamp() + '.json', json, 'application/json');
  naToast(L('Копието е свалено (' + naFmtBytes(json.length) + ').', 'The backup was downloaded (' + naFmtBytes(json.length) + ').') +
    (photoFail ? ' ' + L('Снимките не можаха да се прочетат.', 'The photos could not be read.') : ''));
}

/* ---------- Копие: импорт ---------- */
/* Проверява файла и връща само безопасни данни. Нищо не записва. */
function stPlan(obj) {
  if (!obj || typeof obj !== 'object' || obj.app !== 'NETASSIST' || !obj.keys || typeof obj.keys !== 'object') return null;
  const keys = {};
  let skipped = 0;
  Object.keys(obj.keys).forEach((k) => {
    const v = obj.keys[k];
    if (!stIsDataKey(k) || typeof v !== 'string' || v.length > 6000000) { skipped++; return; }
    let val;
    try { val = JSON.parse(v); } catch (e) { skipped++; return; }
    const wantArray = k === SM_KEY || k === 'na_wm_points' || k === 'na_speed_history';
    if (wantArray && !Array.isArray(val)) { skipped++; return; }
    if (k === 'na_profile') { val = naProfileClean(val); keys[k] = { raw: JSON.stringify(val), val }; return; }
    keys[k] = { raw: v, val };
  });
  const sites = [];
  const seen = {};
  if (keys[SM_KEY]) {
    keys[SM_KEY].val.slice(0, 1000).forEach((x) => {
      const s = smClean(x);
      if (s.name && !seen[s.id]) { seen[s.id] = true; sites.push(s); }
    });
  }
  const ref = {};
  sites.forEach((s) => s.photos.forEach((p) => { ref[p.id] = s.id; }));
  const photos = [];
  (Array.isArray(obj.photos) ? obj.photos : []).slice(0, 1000).forEach((p) => {
    if (!p || typeof p.id !== 'string' || !ref[p.id]) return;
    if (typeof p.data !== 'string' || p.data.indexOf('data:image/') !== 0 || p.data.length > 4000000) { skipped++; return; }
    const thumb = typeof p.thumb === 'string' && p.thumb.indexOf('data:image/') === 0 && p.thumb.length < 400000 ? p.thumb : '';
    photos.push({ id: p.id, siteId: ref[p.id], data: p.data, thumb, w: Number(p.w) || 0, h: Number(p.h) || 0, ts: Number(p.ts) || Date.now() });
  });
  const other = Object.keys(keys).filter((k) => k !== SM_KEY).length;
  return { keys, sites, photos, other, skipped };
}

async function stApplyImport(plan, mode) {
  const rep = { sites: 0, photos: 0, other: 0 };
  if (mode === 'replace') {
    stDataKeys().forEach(naRemove);
    try { await naPhotoClear(); } catch (e) { /* нищо */ }
  }
  const take = new Set();
  let finalSites;
  if (mode === 'replace') {
    finalSites = plan.sites;
    plan.sites.forEach((s) => take.add(s.id));
  } else {
    const byId = new Map(smLoad().map((s) => [s.id, s]));
    plan.sites.forEach((s) => {
      const l = byId.get(s.id);
      if (!l || (s.updated || '') > (l.updated || '')) { byId.set(s.id, s); take.add(s.id); }
    });
    finalSites = Array.from(byId.values());
  }
  if (plan.sites.length || mode === 'replace') {
    if (!smSave(finalSites)) throw new Error('quota');
  }
  rep.sites = take.size;
  for (const p of plan.photos) {
    if (!take.has(p.siteId)) continue;
    try { await naPhotoPut(p); rep.photos++; } catch (e) { /* без тази снимка */ }
  }
  Object.keys(plan.keys).forEach((k) => {
    if (k === SM_KEY) return;
    const item = plan.keys[k];
    if (mode === 'replace') {
      if (naSet(k, item.raw)) rep.other++;
    } else if (k === 'na_wm_points') {
      let cur = [];
      try { cur = JSON.parse(naGet(k, '[]')); } catch (e) { cur = []; }
      const out = Array.isArray(cur) ? cur.slice() : [];
      const sig = (p) => (p && p.id ? 'i:' + p.id : 'j:' + JSON.stringify(p));
      const have = new Set(out.map(sig));
      let added = 0;
      item.val.forEach((p) => { if (!have.has(sig(p)) && out.length < 5000) { have.add(sig(p)); out.push(p); added++; } });
      if (added && naSet(k, JSON.stringify(out))) rep.other += added;
    } else if (naGet(k, null) === null) {
      if (naSet(k, item.raw)) rep.other++;
    }
  });
  return rep;
}

async function stImport(file) {
  if (!file) return;
  if (file.size > 200 * 1024 * 1024) { naToast(L('Файлът е твърде голям.', 'The file is too large.')); return; }
  let obj = null;
  try { obj = JSON.parse(await stReadText(file)); } catch (e) { obj = null; }
  const plan = stPlan(obj);
  if (!plan) { naToast(L('Това не е копие от NETASSIST (или файлът е повреден).', 'This is not a NETASSIST backup (or the file is damaged).')); return; }
  if (!plan.sites.length && !plan.photos.length && !plan.other) { naToast(L('Във файла няма данни за връщане.', 'There is no data to restore in the file.')); return; }
  const r = await naDialog({
    title: L('Връщане от копие', 'Restore from backup'),
    html: `<p>${esc(L('Във файла има', 'The file contains'))}: <b>${plan.sites.length}</b> ${esc(L('обекта', 'sites'))}, <b>${plan.photos.length}</b> ${esc(L('снимки', 'photos'))}, <b>${plan.other}</b> ${esc(L('други записа (карта, скорост, схема, профил)', 'other records (map, speed, diagram, profile)'))}.</p>
      <label class="st-radio"><input type="radio" name="naImpMode" value="merge" checked> <span><b>${esc(L('Обедини', 'Merge'))}</b> - ${esc(L('добавя новото към това, което имаш. Нищо не се изтрива.', 'adds the new data to what you have. Nothing is deleted.'))}</span></label>
      <label class="st-radio"><input type="radio" name="naImpMode" value="replace"> <span><b>${esc(L('Замени всичко', 'Replace everything'))}</b> - ${esc(L('първо изтрива сегашните ти данни.', 'first deletes your current data.'))}</span></label>`,
    ok: L('Върни данните', 'Restore'),
    read: (el) => { const c = el.querySelector('input[name="naImpMode"]:checked'); return c ? c.value : 'merge'; }
  });
  if (!r.ok) return;
  try {
    const rep = await stApplyImport(plan, r.value);
    naToast(L('Готово: ' + rep.sites + ' обекта, ' + rep.photos + ' снимки, ' + rep.other + ' други записа.', 'Done: ' + rep.sites + ' sites, ' + rep.photos + ' photos, ' + rep.other + ' other records.'));
  } catch (e) {
    naToast(L('Паметта на браузъра е пълна. Не можах да върна всичко.', 'The browser storage is full. I could not restore everything.'));
  }
  stRefresh();
}

/* ---------- Изтриване ---------- */
async function stClearCache() {
  const keys = stCacheKeys();
  keys.forEach(naRemove);
  naToast(keys.length
    ? L('Изтрих кеша (' + keys.length + ' записа). Твоите данни не са пипнати.', 'Cache cleared (' + keys.length + ' entries). Your data was not touched.')
    : L('Кешът е празен.', 'The cache is empty.'));
  stRefresh();
}

async function stClearAll() {
  const ok = await naConfirm({
    title: L('Да изтрия ли ВСИЧКИ данни?', 'Delete ALL data?'),
    html: `<p>${esc(L('Ще изтрия обектите, снимките, точките от картата, измерванията на скоростта, схемата от симулатора и профила. Това не може да се върне.', 'I will delete the sites, photos, map points, speed measurements, the simulator diagram and the profile. This cannot be undone.'))}</p>
      <p><b>${esc(L('Ако не си сигурен, първо натисни „Свали копие“.', 'If you are not sure, press "Download backup" first.'))}</b></p>`,
    ok: L('Изтрий всичко', 'Delete everything'), danger: true
  });
  if (!ok) return;
  stDataKeys().forEach(naRemove);
  stCacheKeys().forEach(naRemove);
  try { await naPhotoClear(); } catch (e) { /* нищо */ }
  naToast(L('Всички данни са изтрити.', 'All data was deleted.'));
  stRefresh();
}

/* Изчиства запомнените файлове на приложението (при проблем с нова версия) */
async function stUpdateApp() {
  const ok = await naConfirm({
    title: L('Обновяване на приложението', 'Update the app'),
    text: L('Ще изчистя запомнените файлове на приложението и ще го презаредя. Твоите данни (обекти, снимки, карта) НЕ се пипат.', 'I will clear the app\'s stored files and reload it. Your data (sites, photos, map) is NOT touched.'),
    ok: L('Обнови', 'Update')
  });
  if (!ok) return;
  try {
    if (navigator.serviceWorker && navigator.serviceWorker.getRegistrations) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map((r) => r.unregister()));
    }
    if (window.caches) {
      const names = await caches.keys();
      await Promise.all(names.map((n) => caches.delete(n)));
    }
  } catch (e) { /* ще презаредим така или иначе */ }
  location.reload();
}

/* ---------- Профил ---------- */
function stSaveProfile(root) {
  const g = (id) => { const el = root.querySelector('#' + id); return el ? el.value : ''; };
  const p = naProfileClean({ name: g('stPName'), role: g('stPRole'), company: g('stPCompany'), phone: g('stPPhone') });
  if (naSet('na_profile', JSON.stringify(p))) {
    naToast(L('Профилът е запазен.', 'Profile saved.'));
    stFillUsage(root);
  } else {
    naToast(L('Паметта на браузъра е пълна.', 'The browser storage is full.'));
  }
}

/* ---------- Страницата ---------- */
function stSegHtml(act, items) {
  return `<div class="st-seg" role="group">${items.map((it) => `<button type="button" class="st-segb ${it.on ? 'active' : ''}" data-act="${act}" data-v="${it.v}">${esc(it.t)}</button>`).join('')}</div>`;
}

function stRender(root) {
  const p = naProfile();
  const light = naIsLight();
  const lang = stLang();
  root.innerHTML = `
    <p class="lead">${esc(L(
      'Настройки на приложението. Всички твои данни се пазят само в този браузър, на това устройство. Няма облак и няма сървър.',
      'App settings. All your data is kept only in this browser, on this device. There is no cloud and no server.'))}</p>

    <h2 class="section-title">${esc(L('Външен вид', 'Appearance'))}</h2>
    <div class="card">
      <div class="st-row"><span class="st-lbl">${esc(L('Тема', 'Theme'))}</span>
        ${stSegHtml('theme', [{ v: 'dark', t: L('Тъмна', 'Dark'), on: !light }, { v: 'light', t: L('Светла', 'Light'), on: light }])}</div>
      <div class="st-row"><span class="st-lbl">${esc(L('Език', 'Language'))}</span>
        ${stSegHtml('lang', [{ v: 'bg', t: 'Български', on: lang === 'bg' }, { v: 'en', t: 'English', on: lang === 'en' }])}</div>
    </div>

    <h2 class="section-title">${esc(L('Профил', 'Profile'))}</h2>
    <div class="card">
      <p class="hint" style="margin-top:0">${esc(L('Името и телефонът се печатат в PDF отчетите от „Обекти“. Остават само на това устройство.', 'The name and phone are printed in the PDF reports from "Sites". They stay only on this device.'))}</p>
      <div class="form-row">
        <div class="field sm-grow"><label for="stPName">${esc(L('Име', 'Name'))}</label><input id="stPName" type="text" maxlength="80" value="${esc(p.name)}"></div>
        <div class="field sm-grow"><label for="stPRole">${esc(L('Длъжност', 'Position'))}</label><input id="stPRole" type="text" maxlength="80" value="${esc(p.role)}"></div>
      </div>
      <div class="form-row">
        <div class="field sm-grow"><label for="stPCompany">${esc(L('Фирма', 'Company'))}</label><input id="stPCompany" type="text" maxlength="80" value="${esc(p.company)}"></div>
        <div class="field sm-grow"><label for="stPPhone">${esc(L('Телефон', 'Phone'))}</label><input id="stPPhone" type="tel" maxlength="40" value="${esc(p.phone)}"></div>
      </div>
      <div class="form-row" style="margin-top:10px"><button type="button" class="btn" data-act="profile"><i data-lucide="save"></i>${esc(L('Запази профила', 'Save profile'))}</button></div>
    </div>

    <h2 class="section-title">${esc(L('Данни в този браузър', 'Data in this browser'))}</h2>
    <div class="card">
      <div id="stUsage"><p class="hint" style="margin:0">${esc(L('Броя...', 'Counting...'))}</p></div>
      <div class="form-row" style="margin-top:10px">
        <button type="button" class="btn secondary small" data-act="persist"><i data-lucide="shield"></i>${esc(L('Защити данните от автоматично изтриване', 'Protect data from automatic deletion'))}</button>
      </div>
    </div>

    <h2 class="section-title">${esc(L('Копие на данните', 'Backup'))}</h2>
    <div class="card">
      <p class="hint" style="margin-top:0">${esc(L('Свали всичко (обекти, снимки, точки от картата, схема, профил) във файл. С него можеш да върнеш данните на този или на друг телефон/компютър.', 'Download everything (sites, photos, map points, diagram, profile) to a file. You can restore it on this or another phone/computer.'))}</p>
      <div class="form-row">
        <button type="button" class="btn" data-act="export"><i data-lucide="download"></i>${esc(L('Свали копие', 'Download backup'))}</button>
        <button type="button" class="btn secondary" data-act="import"><i data-lucide="upload"></i>${esc(L('Върни от копие', 'Restore from backup'))}</button>
        <input id="stFile" type="file" accept=".json,application/json" hidden>
      </div>
    </div>

    <h2 class="section-title">${esc(L('Изтриване', 'Clearing'))}</h2>
    <div class="card">
      <div class="st-del">
        <div><b>${esc(L('Изчисти кеша', 'Clear cache'))}</b><p class="hint">${esc(L('Маха запомнените световни данни. Ще се свалят отново при нужда. Твоите данни не се пипат.', 'Removes the stored world data. It will download again when needed. Your data is not touched.'))}</p></div>
        <button type="button" class="btn secondary" data-act="clearcache">${esc(L('Изчисти кеша', 'Clear cache'))}</button>
      </div>
      <div class="st-del">
        <div><b>${esc(L('Обнови приложението', 'Update the app'))}</b><p class="hint">${esc(L('Ако след нова версия виждаш старо съдържание. Данните ти не се пипат.', 'If you see old content after a new version. Your data is not touched.'))}</p></div>
        <button type="button" class="btn secondary" data-act="updateapp"><i data-lucide="refresh-cw"></i>${esc(L('Обнови', 'Update'))}</button>
      </div>
      <div class="st-del">
        <div><b>${esc(L('Изтрий всички мои данни', 'Delete all my data'))}</b><p class="hint">${esc(L('Обекти, снимки, карта, скорост, схема, профил. Не може да се върне.', 'Sites, photos, map, speed, diagram, profile. Cannot be undone.'))}</p></div>
        <button type="button" class="btn danger" data-act="clearall"><i data-lucide="trash-2"></i>${esc(L('Изтрий всичко', 'Delete everything'))}</button>
      </div>
    </div>

    <p class="hint">NETASSIST · ${esc(L('Етап 7', 'Stage 7'))} · ${esc(L('Данните се пазят само на това устройство.', 'Data is kept only on this device.'))}</p>`;
  naIcons();
  stFillUsage(root);
}

/* Рисува страницата отново, ако още е на екрана */
function stRefresh() {
  const root = document.getElementById('stRoot');
  if (root) stRender(root);
}

async function stOnClick(e) {
  const b = e.target.closest('[data-act]');
  if (!b || !e.currentTarget.contains(b)) return;
  const root = e.currentTarget;
  switch (b.dataset.act) {
    case 'theme':
      await stSetTheme(b.dataset.v === 'light');
      stRefresh();
      break;
    case 'lang':
      await stSetLang(b.dataset.v === 'en' ? 'en' : 'bg');
      stRefresh();
      break;
    case 'profile': stSaveProfile(root); break;
    case 'persist': stPersist(); break;
    case 'export': stExport(); break;
    case 'import': { const f = root.querySelector('#stFile'); if (f) f.click(); break; }
    case 'clearcache': stClearCache(); break;
    case 'updateapp': stUpdateApp(); break;
    case 'clearall': stClearAll(); break;
    default: break;
  }
}

function renderSettingsPage(view) {
  view.innerHTML = '<span data-na-marker="settings" hidden></span><div id="stRoot" class="sm-wrap"></div>';
  const root = view.querySelector('#stRoot');
  root.addEventListener('click', stOnClick);
  root.addEventListener('change', (e) => {
    if (e.target && e.target.id === 'stFile') {
      const f = e.target.files && e.target.files[0];
      e.target.value = '';
      stImport(f);
    }
  });
  stRender(root);
}