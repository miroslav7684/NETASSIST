/* ============================================================
   NETASSIST - Етап 5
   Табло (Dashboard) с реални данни, брой точки от работната карта
   и последното измерване на скоростта (от "Скорост")
   Ползва помощни функции от tools.js (qs, L, esc, resultTable)
   ============================================================ */

/* ---------- Графика с колони (чист SVG, без библиотеки) ---------- */
function barChart(items) {
  const W = 600, H = 300, left = 44, right = 10, top = 24, bottom = 40;
  const plotW = W - left - right;
  const plotH = H - top - bottom;
  const groupW = plotW / items.length;
  const barW = Math.min(52, groupW / 3);
  const y = (v) => top + plotH * (1 - v / 100);

  let svg = `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img"
    aria-label="${esc(L('България спрямо средното за ЕС', 'Bulgaria compared to the EU average'))}">`;

  [0, 25, 50, 75, 100].forEach((g) => {
    svg += `<line class="grid-line" x1="${left}" x2="${W - right}" y1="${y(g)}" y2="${y(g)}"/>
            <text x="${left - 8}" y="${y(g) + 4}" text-anchor="end">${g}%</text>`;
  });

  items.forEach((it, i) => {
    const cx = left + groupW * i + groupW / 2;
    const bx = cx - barW - 3;
    const ex = cx + 3;
    svg += `
      <rect class="bar-bg" x="${bx}" y="${y(it.bg)}" width="${barW}" height="${y(0) - y(it.bg)}" rx="4"/>
      <rect class="bar-eu" x="${ex}" y="${y(it.eu)}" width="${barW}" height="${y(0) - y(it.eu)}" rx="4"/>
      <text class="val" x="${bx + barW / 2}" y="${y(it.bg) - 6}" text-anchor="middle">${it.bg.toFixed(1)}%</text>
      <text class="val" x="${ex + barW / 2}" y="${y(it.eu) - 6}" text-anchor="middle">${it.eu.toFixed(1)}%</text>
      <text x="${cx}" y="${H - 14}" text-anchor="middle">${esc(it.short)}</text>`;
  });

  return svg + '</svg>';
}

/* ============================================================
   ТАБЛО
   ============================================================ */
function renderDashboard(view) {
  const noData = [
    { icon: 'building-2', bt: 'Налични доставчици', et: 'Available providers',
      nb: 'Няма проверен безплатен източник', ne: 'No verified free source' }
  ];

  // Последното ТВОЕ измерване от страница "Скорост" (реални данни, ако има)
  const sp = (typeof spLast === 'function') ? spLast() : null;
  const measured = [
    { icon: 'download', bt: 'Download (последен тест)', et: 'Download (last test)', v: sp && sp.dl, unit: 'Mbit/s' },
    { icon: 'upload', bt: 'Upload (последен тест)', et: 'Upload (last test)', v: sp && sp.ul, unit: 'Mbit/s' },
    { icon: 'timer', bt: 'Ping (последен тест)', et: 'Ping (last test)', v: sp && sp.ping, unit: 'ms' }
  ].map((m) => {
    const has = typeof m.v === 'number' && isFinite(m.v);
    return `<div class="card stat">
      <div class="top"><span>${esc(L(m.bt, m.et))}</span><i data-lucide="${m.icon}"></i></div>
      ${has
        ? `<div class="value">${m.v.toFixed(1)}<small class="sx-unit"> ${m.unit}</small></div>
           <div class="note">${esc(L('Твое измерване', 'Your measurement'))} · ${esc(new Date(sp.t).toLocaleDateString(L('bg-BG', 'en-GB')))} · <a href="#/speed">${esc(L('Нов тест', 'New test'))}</a></div>`
        : `<div class="value nodata">${esc(L('Няма данни', 'No data'))}</div>
           <div class="note"><a href="#/speed">${esc(L('Направи тест в „Скорост“', 'Run a test in "Speed"'))}</a></div>`}
    </div>`;
  }).join('');

  // Твоите точки от работната карта (реални данни, въведени от теб)
  const wm = (typeof wmCounts === 'function') ? wmCounts() : { total: 0, problem: 0, watch: 0 };
  const tracked = `<div class="card stat">
      <div class="top"><span>${esc(L('Точки на работната карта', 'Work map points'))}</span><i data-lucide="map-pinned"></i></div>
      <div class="value">${wm.total}</div>
      <div class="compare">
        ${esc(L('Проблем', 'Problem'))}: ${wm.problem} · ${esc(L('За наблюдение', 'Watch'))}: ${wm.watch}
      </div>
      <div class="note">${esc(L('Твои данни', 'Your data'))} · <a href="#/bgmap">${esc(L('Отвори картата', 'Open the map'))}</a></div>
    </div>`;

  // Твоите обекти от „Обекти“ (реални данни, въведени от теб)
  const smc = (typeof smCounts === 'function') ? smCounts() : { total: 0, progress: 0, attention: 0 };
  const sites = `<div class="card stat">
      <div class="top"><span>${esc(L('Обекти', 'Sites'))}</span><i data-lucide="building-2"></i></div>
      <div class="value">${smc.total}</div>
      <div class="compare">
        ${esc(L('В процес', 'In progress'))}: ${smc.progress} · ${esc(L('Изисква внимание', 'Needs attention'))}: ${smc.attention}
      </div>
      <div class="note">${esc(L('Твои данни', 'Your data'))} · <a href="#/sites">${esc(L('Отвори обектите', 'Open the sites'))}</a></div>
    </div>`;

  const real = EC.indicators.map((ind) => {
    const diff = ind.bg - ind.eu;
    const sign = diff >= 0 ? '+' : '';
    return `<div class="card stat">
      <div class="top"><span>${esc(L(ind.bt, ind.et))}</span><i data-lucide="${ind.icon}"></i></div>
      <div class="value">${ind.bg.toFixed(1)}%</div>
      <div class="compare">
        ${esc(L('Средно за ЕС', 'EU average'))}: ${ind.eu.toFixed(1)}%
        <span class="badge ${diff >= 0 ? 'ok' : 'demo'}">${sign}${diff.toFixed(1)} ${esc(L('п.п.', 'pp'))}</span>
      </div>
      <div class="note">${esc(L('Реални данни', 'Real data'))} · ${EC.year}</div>
    </div>`;
  }).join('');

  const empty = noData.map((s) => `<div class="card stat">
      <div class="top"><span>${esc(L(s.bt, s.et))}</span><i data-lucide="${s.icon}"></i></div>
      <div class="value nodata">${esc(L('Няма данни', 'No data'))}</div>
      <div class="note">${esc(L(s.nb, s.ne))}</div>
    </div>`).join('');

  view.innerHTML = `
    <p class="lead">${esc(L(
      'Преглед на интернет инфраструктурата в България. Показваме само реални данни с посочен източник. Каквото още няма проверен източник, е означено като "Няма данни".',
      'Overview of the internet infrastructure in Bulgaria. We show only real data with a named source. Whatever has no verified source yet is marked "No data".'))}</p>

    <div class="grid stats">${tracked}${sites}${real}${measured}${empty}</div>

    <h2 class="section-title">${esc(L('България спрямо средното за ЕС', 'Bulgaria compared to the EU average'))} (${EC.year})</h2>
    <div class="card">
      ${barChart(EC.indicators.map((i) => ({ short: i.short, bg: i.bg, eu: i.eu })))}
      <div class="legend">
        <span><i class="legend-dot" style="background:var(--blue)"></i>${esc(L('България', 'Bulgaria'))}</span>
        <span><i class="legend-dot" style="background:var(--muted)"></i>${esc(L('Средно за ЕС', 'EU average'))}</span>
      </div>

      <div class="table-wrap"><table class="data-table">
        <thead><tr>
          <th>${esc(L('Показател', 'Indicator'))}</th>
          <th>${EC.prevYear}</th>
          <th>${EC.year}</th>
          <th>${esc(L('Промяна', 'Change'))}</th>
        </tr></thead>
        <tbody>${EC.indicators.map((i) => `<tr>
          <td>${esc(L(i.bt, i.et))}</td>
          <td>${i.prev.toFixed(1)}%</td>
          <td>${i.bg.toFixed(1)}%</td>
          <td>+${(i.bg - i.prev).toFixed(1)} ${esc(L('п.п.', 'pp'))}</td>
        </tr>`).join('')}</tbody>
      </table></div>
    </div>

    <h2 class="section-title">${esc(L('Източник и важни бележки', 'Source and important notes'))}</h2>
    <div class="card">
      <ul class="event-list">
        <li><i data-lucide="book-open"></i><span>${esc(L('Източник:', 'Source:'))}
          <a href="${EC.url}" target="_blank" rel="noopener">${esc(EC.source)}</a></span></li>
        <li><i data-lucide="info"></i><span>${esc(L(
          'Това е покритие: колко домакинства могат да ползват мрежата. Не е реално измерена скорост.',
          'This is coverage: how many households can use the network. It is not a measured speed.'))}</span></li>
        <li><i data-lucide="calendar"></i><span>${esc(L('Проверено на', 'Checked on'))} ${EC.checked}.
          ${esc(L('Докладът излиза веднъж годишно, затова числата са за ' + EC.year + ' г.', 'The report is published once a year, so the numbers are for ' + EC.year + '.'))}</span></li>
      </ul>
    </div>`;
}