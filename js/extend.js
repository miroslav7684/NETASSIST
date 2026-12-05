/* ============================================================
   NETASSIST - закачане на новите страници към менюто
   Зарежда се СЛЕД app.js. Не променя app.js.
   Всяка нова страница сложи в началото си знак
   <span data-na-marker="име">. Ако менюто покаже друго
   съдържание (например „Скоро“), този файл рисува страницата.
   ============================================================ */
(function () {
  // име на страницата в адреса (#/speed) -> име на функцията
  const PAGE_FN = {
    global: 'renderGlobal',
    speed: 'renderSpeed',
    sim: 'renderSim',
    simulator: 'renderSim',
    netsim: 'renderSim',
    'network-simulator': 'renderSim',
    sites: 'renderSites',
    site: 'renderSites',
    sitemanager: 'renderSites',
    'site-manager': 'renderSites',
    site_manager: 'renderSites',
    objects: 'renderSites',
    obekti: 'renderSites',
    settings: 'renderSettingsPage',
    setting: 'renderSettingsPage',
    options: 'renderSettingsPage'
  };
  // име на функцията -> знак, който страницата слага в началото си
  const MARKER = {
    renderGlobal: 'global',
    renderSpeed: 'speed',
    renderSim: 'sim',
    renderSites: 'sites',
    renderSettingsPage: 'settings'
  };

  // 1) Нормален начин: добавяме функциите към списъка със страници на app.js
  try {
    if (typeof PAGES === 'object' && PAGES) {
      Object.keys(PAGE_FN).forEach((id) => {
        const fn = window[PAGE_FN[id]];
        if (typeof fn === 'function') PAGES[id] = fn;
      });
    }
  } catch (e) { /* ако не стане, работи резервният начин */ }

  // 2) Резервен начин: ако на екрана не е нашата страница, рисуваме я ние
  const current = () => (location.hash || '').replace(/^#\/?/, '').split(/[?\/]/)[0];
  let busy = false;

  function ensure() {
    if (busy) return;
    const id = current();
    const name = PAGE_FN[id];
    const view = document.getElementById('view');
    if (!name || !view || typeof window[name] !== 'function') return;
    if (view.querySelector('[data-na-marker="' + MARKER[name] + '"]')) return;     // вече е нашата страница
    busy = true;
    try { window[name](view); } catch (err) { console.error('NETASSIST:', err); }
    busy = false;
  }

  window.addEventListener('hashchange', () => setTimeout(ensure, 0));
  const view = document.getElementById('view');
  if (view && window.MutationObserver) {
    new MutationObserver(() => setTimeout(ensure, 0)).observe(view, { childList: true });
  }
  ensure();
})();