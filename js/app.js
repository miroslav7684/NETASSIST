/* ============================================================
   NETASSIST - Етап 4
   Меню, теми, езици, рутер, Settings
   Инструменти: tools.js | Наръчници: guides.js | Табло и карта: pages.js
   ============================================================ */

const NAV = [
  { id: 'dashboard', icon: 'layout-dashboard', key: 'nav_dashboard' },
  { id: 'bgmap',     icon: 'map-pin',          key: 'nav_bgmap' },
  { id: 'global',    icon: 'globe',            key: 'nav_global' },
  { id: 'speed',     icon: 'gauge',            key: 'nav_speed' },
  { id: 'tools',     icon: 'wrench',           key: 'nav_tools' },
  { id: 'trouble',   icon: 'stethoscope',      key: 'nav_trouble' },
  { id: 'setup',     icon: 'router',           key: 'nav_setup' },
  { id: 'sim',       icon: 'network',          key: 'nav_sim' },
  { id: 'sites',     icon: 'clipboard-list',   key: 'nav_sites' },
  { id: 'settings',  icon: 'settings',         key: 'nav_settings' }
];

const $ = (sel) => document.querySelector(sel);
const appEl = $('#app');

/* ---------- Безопасно записване в localStorage ---------- */
function store(key, value) { try { localStorage.setItem(key, value); } catch (e) {} }
function load(key, fallback) {
  try { const v = localStorage.getItem(key); return v === null ? fallback : v; }
  catch (e) { return fallback; }
}

/* ---------- Тема ---------- */
function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  store('na_theme', theme);
}
applyTheme(load('na_theme', 'dark'));

/* ---------- Sidebar ---------- */
function buildNav() {
  const current = getPage();
  $('#nav').innerHTML = NAV.map((n) =>
    `<a href="#/${n.id}" class="${n.id === current ? 'active' : ''}">
       <i data-lucide="${n.icon}"></i><span class="label">${t(n.key)}</span>
     </a>`
  ).join('');
}

function translateStatic() {
  document.querySelectorAll('[data-i18n]').forEach((el) => {
    el.textContent = t(el.getAttribute('data-i18n'));
  });
  $('#langBtn').textContent = currentLang.toUpperCase();
}

if (load('na_collapsed', '0') === '1') appEl.classList.add('collapsed');

$('#collapseBtn').addEventListener('click', () => {
  appEl.classList.toggle('collapsed');
  store('na_collapsed', appEl.classList.contains('collapsed') ? '1' : '0');
});
$('#menuBtn').addEventListener('click', () => appEl.classList.add('menu-open'));
$('#overlay').addEventListener('click', () => appEl.classList.remove('menu-open'));
$('#nav').addEventListener('click', () => appEl.classList.remove('menu-open'));

$('#themeBtn').addEventListener('click', () => {
  const now = document.documentElement.getAttribute('data-theme');
  applyTheme(now === 'dark' ? 'light' : 'dark');
});
$('#langBtn').addEventListener('click', () => {
  setLang(currentLang === 'bg' ? 'en' : 'bg');
  render();
});

/* ---------- Рутер ---------- */
function getPage() {
  const h = location.hash.replace('#/', '');
  return NAV.some((n) => n.id === h) ? h : 'dashboard';
}

const PAGES = {
  dashboard: renderDashboard,   // от pages.js
  bgmap: renderBgMap,           // от pages.js
  tools: renderTools,           // от tools.js
  trouble: renderTrouble,       // от guides.js
  setup: renderSetup,           // от guides.js
  settings: renderSettings
};

function render() {
  const page = getPage();
  const item = NAV.find((n) => n.id === page);
  $('#pageTitle').textContent = t(item.key);
  document.title = 'NETASSIST - ' + t(item.key);
  buildNav();
  translateStatic();
  const fn = PAGES[page] || renderSoon;
  fn($('#view'));
  if (window.lucide) lucide.createIcons();
}

window.addEventListener('hashchange', render);

/* ---------- Страници, които още не са готови ---------- */
function renderSoon(view) {
  view.innerHTML = `
    <div class="empty">
      <i data-lucide="hammer"></i>
      <h2>${t('soon_title')}</h2>
      <p>${t('soon_text')}</p>
    </div>`;
}

/* ============================================================
   SETTINGS (основни; останалото в Етап 7)
   ============================================================ */
function renderSettings(view) {
  const theme = document.documentElement.getAttribute('data-theme');
  view.innerHTML = `
    <div class="card" style="max-width:520px">
      <h2>${t('set_title')}</h2>
      <div class="form-row" style="margin-bottom:14px">
        <div class="field">
          <label>${t('set_theme')}</label>
          <select id="setTheme">
            <option value="dark" ${theme === 'dark' ? 'selected' : ''}>${t('set_dark')}</option>
            <option value="light" ${theme === 'light' ? 'selected' : ''}>${t('set_light')}</option>
          </select>
        </div>
        <div class="field">
          <label>${t('set_lang')}</label>
          <select id="setLang">
            <option value="bg" ${currentLang === 'bg' ? 'selected' : ''}>Български</option>
            <option value="en" ${currentLang === 'en' ? 'selected' : ''}>English</option>
          </select>
        </div>
      </div>
      <p class="hint">${t('set_note')}</p>
    </div>`;
  $('#setTheme').addEventListener('change', (e) => applyTheme(e.target.value));
  $('#setLang').addEventListener('change', (e) => { setLang(e.target.value); render(); });
}

/* ---------- Старт ---------- */
setLang(currentLang);
render();

/* ---------- PWA service worker ---------- */
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  });
}