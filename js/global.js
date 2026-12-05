/* ============================================================
   NETASSIST - Етап 5: Глобален интернет
   Реални данни, зареждани на живо (само когато натиснеш бутон):
   - World Bank (World Development Indicators): интернет потребители,
     фиксиран широколентов достъп, мобилни абонаменти
   - PeeringDB: обменни точки (IXP) и центрове за данни/колокейшън
   Подводните кабели НЕ са вградени (лиценз) - дадена е връзка.
   Ползва: L, esc, fetchJson (tools.js), load, store (app.js)
   ============================================================ */

const GB_MAX_COUNTRIES = 8;
const GB_COLORS = ['#3b82f6', '#ef4444', '#22c55e', '#eab308', '#a855f7', '#06b6d4', '#f97316', '#ec4899'];

// [ISO2, име на български, име на английски]
const GB_COUNTRIES = [
  ['BG', 'България', 'Bulgaria'], ['RO', 'Румъния', 'Romania'], ['GR', 'Гърция', 'Greece'],
  ['RS', 'Сърбия', 'Serbia'], ['MK', 'Северна Македония', 'North Macedonia'], ['TR', 'Турция', 'Türkiye'],
  ['DE', 'Германия', 'Germany'], ['FR', 'Франция', 'France'], ['IT', 'Италия', 'Italy'],
  ['ES', 'Испания', 'Spain'], ['GB', 'Обединено кралство', 'United Kingdom'], ['NL', 'Нидерландия', 'Netherlands'],
  ['PL', 'Полша', 'Poland'], ['SE', 'Швеция', 'Sweden'], ['FI', 'Финландия', 'Finland'],
  ['NO', 'Норвегия', 'Norway'], ['CH', 'Швейцария', 'Switzerland'], ['AT', 'Австрия', 'Austria'],
  ['UA', 'Украйна', 'Ukraine'], ['US', 'САЩ', 'United States'], ['CA', 'Канада', 'Canada'],
  ['BR', 'Бразилия', 'Brazil'], ['IN', 'Индия', 'India'], ['CN', 'Китай', 'China'],
  ['JP', 'Япония', 'Japan'], ['KR', 'Южна Корея', 'South Korea'], ['AU', 'Австралия', 'Australia'],
  ['ZA', 'Южна Африка', 'South Africa'], ['NG', 'Нигерия', 'Nigeria'], ['EG', 'Египет', 'Egypt'],
  ['AE', 'ОАЕ', 'United Arab Emirates']
];
const gbName = (code) => { const c = GB_COUNTRIES.find((x) => x[0] === code); return c ? L(c[1], c[2]) : code; };

const GB_INDICATORS = [
  { id: 'IT.NET.USER.ZS', pct: true,
    bg: 'Хора, ползващи интернет (% от населението)', en: 'Individuals using the Internet (% of population)' },
  { id: 'IT.NET.BBND.P2', pct: false,
    bg: 'Абонаменти за фиксиран широколентов интернет (на 100 души)', en: 'Fixed broadband subscriptions (per 100 people)' },
  { id: 'IT.CEL.SETS.P2', pct: false,
    bg: 'Абонаменти за мобилна мрежа (на 100 души)', en: 'Mobile cellular subscriptions (per 100 people)' }
];

const gbCache = new Map();
const gbPdbCache = new Map();
let gbPdbLast = 0;

const gbFmt = (n, d) => (n === null || n === undefined || !isFinite(n)) ? '—' : Number(n).toFixed(d === undefined ? 1 : d);
const gbSafeUrl = (u) => (typeof u === 'string' && /^https?:\/\//i.test(u.trim())) ? u.trim().slice(0, 300) : '';
const gbIcons = () => { try { if (window.lucide && window.lucide.createIcons) window.lucide.createIcons(); } catch (e) {} };

/* ---------- World Bank ---------- */
// Чиста функция: превръща отговора на API в { BG: {name, pts:[{y,v}]} }
function gbParseWorldBank(data) {
  const rows = Array.isArray(data) ? data[1] : null;
  if (!Array.isArray(rows)) throw new Error('format');
  const out = {};
  rows.forEach((r) => {
    if (!r || !r.country || typeof r.country.id !== 'string') return;
    const id = r.country.id.toUpperCase();
    const y = parseInt(r.date, 10);
    const v = (r.value === null || r.value === undefined) ? null : Number(r.value);
    if (!out[id]) out[id] = { name: String(r.country.value || id), pts: [] };
    if (isFinite(y) && v !== null && isFinite(v)) out[id].pts.push({ y, v });
  });
  Object.keys(out).forEach((k) => out[k].pts.sort((a, b) => a.y - b.y));
  return out;
}

async function gbWorldBank(codes, ind) {
  const url = 'https://api.worldbank.org/v2/country/' + codes.join(';') + '/indicator/' + ind +
    '?format=json&date=2000:2026&per_page=2000';
  if (gbCache.has(url)) return gbCache.get(url);

  const cacheKey = 'na_wb|' + ind + '|' + codes.slice().sort().join(',');
  try {
    const data = await fetchJson(url, {}, 20000);
    const res = { out: gbParseWorldBank(data), fetched: new Date().toISOString(), cached: false };
    gbCache.set(url, res);
    try { store(cacheKey, JSON.stringify({ out: res.out, fetched: res.fetched })); } catch (e) {}
    return res;
  } catch (err) {
    // Без връзка: ползваме последното успешно изтеглено (ако го има)
    try {
      const saved = JSON.parse(load(cacheKey, 'null'));
      if (saved && saved.out && typeof saved.out === 'object') return { out: saved.out, fetched: saved.fetched, cached: true };
    } catch (e) {}
    throw err;
  }
}

function gbNice(v) {
  const steps = [10, 25, 50, 100, 150, 200, 300];
  for (const s of steps) if (s >= v) return s;
  return Math.ceil(v / 100) * 100;
}

// Последна стойност + стойност отпреди ~5 години за всяка държава
function gbLatest(series) {
  return series.map((s) => {
    const last = s.pts.length ? s.pts[s.pts.length - 1] : null;
    let before = null;
    if (last) {
      for (let i = s.pts.length - 1; i >= 0; i--) { if (s.pts[i].y <= last.y - 5) { before = s.pts[i]; break; } }
    }
    return { code: s.code, name: s.name, v: last ? last.v : null, y: last ? last.y : null, d5: (last && before) ? last.v - before.v : null };
  });
}

function gbBars(rows, pct) {
  const have = rows.filter((r) => r.v !== null).sort((a, b) => b.v - a.v);
  const none = rows.filter((r) => r.v === null);
  const all = have.concat(none);
  const max = pct ? 100 : gbNice(Math.max(1, ...have.map((r) => r.v)));
  const W = 600, rowH = 30, left = 150, right = 90, top = 8;
  const H = top + all.length * rowH + 8;
  const plotW = W - left - right;
  let svg = `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(L('Сравнение на държави', 'Country comparison'))}">`;
  all.forEach((r, i) => {
    const y = top + i * rowH;
    svg += `<text x="${left - 8}" y="${y + 19}" text-anchor="end">${esc(r.name)}</text>`;
    if (r.v === null) {
      svg += `<text x="${left}" y="${y + 19}">${esc(L('няма данни', 'no data'))}</text>`;
    } else {
      const w = Math.max(2, plotW * Math.min(r.v / max, 1));
      svg += `<rect class="bar-bg" x="${left}" y="${y + 5}" width="${w}" height="${rowH - 12}" rx="4"/>
              <text class="val" x="${left + w + 8}" y="${y + 19}">${gbFmt(r.v)}${pct ? '%' : ''} <tspan class="gb-year">(${r.y})</tspan></text>`;
    }
  });
  return svg + '</svg>';
}

function gbLines(series, pct) {
  const W = 600, H = 300, left = 46, right = 14, top = 16, bottom = 34;
  const pts = [].concat(...series.map((s) => s.pts));
  if (!pts.length) return '';
  const y0 = Math.min(...pts.map((p) => p.y));
  const y1 = Math.max(...pts.map((p) => p.y));
  const max = pct ? 100 : gbNice(Math.max(1, ...pts.map((p) => p.v)));
  const px = (yr) => left + (W - left - right) * (y1 === y0 ? 0.5 : (yr - y0) / (y1 - y0));
  const py = (v) => top + (H - top - bottom) * (1 - v / max);

  let svg = `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(L('Развитие във времето', 'Development over time'))}">`;
  [0, 0.25, 0.5, 0.75, 1].forEach((g) => {
    const v = max * g;
    svg += `<line class="grid-line" x1="${left}" x2="${W - right}" y1="${py(v)}" y2="${py(v)}"/>
            <text x="${left - 8}" y="${py(v) + 4}" text-anchor="end">${Math.round(v)}</text>`;
  });
  for (let yr = Math.ceil(y0 / 5) * 5; yr <= y1; yr += 5) {
    svg += `<text x="${px(yr)}" y="${H - 12}" text-anchor="middle">${yr}</text>`;
  }
  series.forEach((s, i) => {
    if (!s.pts.length) return;
    const color = GB_COLORS[i % GB_COLORS.length];
    const d = s.pts.map((p, j) => (j ? 'L' : 'M') + px(p.y).toFixed(1) + ' ' + py(p.v).toFixed(1)).join(' ');
    const last = s.pts[s.pts.length - 1];
    svg += `<path d="${d}" fill="none" stroke="${color}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>
            <circle cx="${px(last.y).toFixed(1)}" cy="${py(last.v).toFixed(1)}" r="3.5" fill="${color}"/>`;
  });
  return svg + '</svg>';
}

/* ---------- PeeringDB ---------- */
// Чиста функция: от отговора на API прави безопасен списък
function gbParsePdb(res, kind) {
  if (!res || !Array.isArray(res.data)) throw new Error('format');
  const s = (x, n) => String(x === null || x === undefined ? '' : x).slice(0, n || 120);
  return res.data.slice(0, 300).map((o) => ({
    name: s(o.name),
    long: s(kind === 'ix' ? o.name_long : o.org_name),
    city: s(o.city, 60),
    website: gbSafeUrl(o.website),
    nets: (typeof o.net_count === 'number' && isFinite(o.net_count)) ? o.net_count : null
  })).filter((o) => o.name).sort((a, b) => a.name.localeCompare(b.name));
}

async function gbPeeringDb(kind, cc) {
  const key = kind + '|' + cc;
  if (gbPdbCache.has(key)) return gbPdbCache.get(key);
  if (Date.now() - gbPdbLast < 3000) throw new Error('wait');     // PeeringDB ограничава заявките
  gbPdbLast = Date.now();
  const url = 'https://www.peeringdb.com/api/' + kind + '?country=' + encodeURIComponent(cc);
  const res = await fetchJson(url, { headers: { accept: 'application/json' } }, 20000);
  const list = gbParsePdb(res, kind);
  gbPdbCache.set(key, list);
  return list;
}

/* ============================================================
   СТРАНИЦАТА
   ============================================================ */
let gbToken = 0;

function renderGlobal(view) {
  const token = ++gbToken;
  const countryBoxes = GB_COUNTRIES.map((c) =>
    `<label class="gb-check"><input type="checkbox" value="${c[0]}" ${['BG', 'RO', 'GR', 'DE'].includes(c[0]) ? 'checked' : ''}> ${esc(L(c[1], c[2]))}</label>`).join('');
  const countryOpts = GB_COUNTRIES.map((c) =>
    `<option value="${c[0]}" ${c[0] === 'BG' ? 'selected' : ''}>${esc(L(c[1], c[2]))}</option>`).join('');

  view.innerHTML = `
    <span data-na-marker="global" hidden></span>
    <p class="lead">${esc(L(
      'Интернетът по света: сравнение на държави с данни на Световната банка, обменни точки и центрове за данни от PeeringDB. Данните се зареждат на живо само когато натиснеш бутон и винаги е посочен източникът. Каквото няма проверен безплатен източник, е означено като „Няма данни“.',
      'The internet around the world: a country comparison using World Bank data, plus exchange points and data centres from PeeringDB. Data is loaded live only when you press a button and the source is always named. Whatever has no verified free source is marked "No data".'))}</p>

    <h2 class="section-title">${esc(L('Сравнение на държави', 'Country comparison'))}</h2>
    <div class="card">
      <div class="field">
        <label for="gbInd">${esc(L('Показател', 'Indicator'))}</label>
        <select id="gbInd">${GB_INDICATORS.map((i) => `<option value="${i.id}">${esc(L(i.bg, i.en))}</option>`).join('')}</select>
      </div>
      <div class="field" style="margin-top:12px">
        <label>${esc(L('Държави (до ' + GB_MAX_COUNTRIES + ')', 'Countries (up to ' + GB_MAX_COUNTRIES + ')'))}</label>
        <div class="gb-countries" id="gbCountries">${countryBoxes}</div>
      </div>
      <div class="form-row" style="margin-top:12px">
        <button class="btn" id="gbGo" type="button">${esc(L('Сравни', 'Compare'))}</button>
      </div>
      <div id="gbMsg" class="wm-msg"></div>
      <div id="gbOut"></div>
    </div>

    <h2 class="section-title">${esc(L('Обменни точки (IXP) и центрове за данни', 'Exchange points (IXP) and data centres'))}</h2>
    <div class="card">
      <div class="form-row">
        <div class="field">
          <label for="gbPdbCountry">${esc(L('Държава', 'Country'))}</label>
          <select id="gbPdbCountry">${countryOpts}</select>
        </div>
        <div class="field">
          <label for="gbPdbKind">${esc(L('Какво да покажа', 'What to show'))}</label>
          <select id="gbPdbKind">
            <option value="ix">${esc(L('Обменни точки (IXP)', 'Internet exchange points (IXP)'))}</option>
            <option value="fac">${esc(L('Центрове за данни / колокейшън', 'Data centres / colocation'))}</option>
          </select>
        </div>
        <button class="btn" id="gbPdbGo" type="button">${esc(L('Покажи', 'Show'))}</button>
      </div>
      <div id="gbPdbMsg" class="wm-msg"></div>
      <div id="gbPdbOut"></div>
      <p class="hint">${esc(L(
        'PeeringDB е база данни, която операторите попълват сами. Не е пълен или официален списък. Ограничение: не повече от няколко заявки в минута, затова изчакай между натисканията.',
        'PeeringDB is a database that operators fill in themselves. It is not a complete or official list. Limit: only a few requests per minute, so wait between presses.'))}
        <a href="https://www.peeringdb.com/aup" target="_blank" rel="noopener">${esc(L('Правила за ползване', 'Acceptable use policy'))}</a></p>
    </div>

    <h2 class="section-title">${esc(L('Подводни кабели', 'Submarine cables'))}</h2>
    <div class="card">
      <div class="value nodata" style="font-size:20px">${esc(L('Няма вградени данни', 'No data embedded'))}</div>
      <p class="hint">${esc(L(
        'Данните за подводните кабели принадлежат на TeleGeography и се предоставят с лиценз. Интерактивната им карта не е предназначена за вграждане в други сайтове, затова не я копираме тук. Отвори оригиналната карта:',
        'The submarine cable data belongs to TeleGeography and is provided under a licence. Their interactive map is not meant to be embedded in other sites, so we do not copy it here. Open the original map:'))}
        <a href="https://www.submarinecablemap.com/" target="_blank" rel="noopener">submarinecablemap.com</a></p>
    </div>

    <h2 class="section-title">${esc(L('Какво още няма данни', 'What else has no data'))}</h2>
    <div class="card">
      <ul class="event-list">
        <li><i data-lucide="circle-help"></i><span>${esc(L(
          'Средни download, upload и latency по държави: няма проверен безплатен източник, който да се зарежда в браузъра. Можеш да измериш своята връзка в „Скорост“.',
          'Average download, upload and latency per country: there is no verified free source that loads in the browser. You can measure your own connection in "Speed".'))}
          <a href="#/speed">${esc(L('Отвори „Скорост“', 'Open "Speed"'))}</a></span></li>
        <li><i data-lucide="circle-help"></i><span>${esc(L(
          '4G, 5G и оптично покритие по държави: за България имаме данни на Европейската комисия (на таблото). За останалите държави няма вграден източник.',
          '4G, 5G and fibre coverage per country: for Bulgaria we have European Commission data (on the dashboard). For other countries there is no built-in source.'))}</span></li>
      </ul>
    </div>`;

  const q = (s) => view.querySelector(s);
  const say = (id, text, kind) => {
    const el = q(id);
    if (!el) return;
    el.textContent = text || '';
    el.className = 'wm-msg' + (text ? ' ' + (kind || 'info') : '');
  };

  /* ----- Сравнение ----- */
  const boxes = () => Array.from(view.querySelectorAll('#gbCountries input[type=checkbox]'));
  boxes().forEach((b) => b.addEventListener('change', () => {
    const checked = boxes().filter((x) => x.checked);
    if (checked.length > GB_MAX_COUNTRIES) {
      b.checked = false;
      say('#gbMsg', L('Най-много ' + GB_MAX_COUNTRIES + ' държави.', 'At most ' + GB_MAX_COUNTRIES + ' countries.'), 'error');
    } else {
      say('#gbMsg', '');
    }
  }));

  q('#gbGo').addEventListener('click', async () => {
    const codes = boxes().filter((x) => x.checked).map((x) => x.value);
    const ind = GB_INDICATORS.find((i) => i.id === q('#gbInd').value) || GB_INDICATORS[0];
    if (!codes.length) return say('#gbMsg', L('Избери поне една държава.', 'Pick at least one country.'), 'error');
    q('#gbOut').innerHTML = '';
    say('#gbMsg', L('Зареждам данните на Световната банка...', 'Loading World Bank data...'), 'info');
    q('#gbGo').disabled = true;
    try {
      const res = await gbWorldBank(codes, ind.id);
      if (token !== gbToken) return;
      const series = codes.map((c) => ({
        code: c,
        name: gbName(c),
        pts: res.out[c] ? res.out[c].pts : []
      }));
      const rows = gbLatest(series);
      const withData = rows.filter((r) => r.v !== null).length;

      say('#gbMsg', res.cached
        ? L('Няма връзка с Световната банка. Показвам последно записаните данни от ' + new Date(res.fetched).toLocaleDateString('bg-BG') + '.', 'Cannot reach the World Bank. Showing the last saved data from ' + new Date(res.fetched).toLocaleDateString('en-GB') + '.')
        : (withData ? L('Данните са заредени.', 'Data loaded.') : L('Няма данни за избраните държави.', 'No data for the selected countries.')),
        res.cached ? 'error' : (withData ? 'ok' : 'error'));

      if (!withData) { q('#gbOut').innerHTML = ''; return; }

      q('#gbOut').innerHTML = `
        <h3 class="gb-h">${esc(L(ind.bg, ind.en))}: ${esc(L('последна налична година', 'latest available year'))}</h3>
        ${gbBars(rows, ind.pct)}
        <h3 class="gb-h">${esc(L('Развитие във времето', 'Development over time'))}</h3>
        ${gbLines(series, ind.pct)}
        <div class="legend">${series.map((s, i) => `<span><i class="legend-dot" style="background:${GB_COLORS[i % GB_COLORS.length]}"></i>${esc(s.name)}</span>`).join('')}</div>
        <div class="table-wrap"><table class="data-table">
          <thead><tr>
            <th>${esc(L('Държава', 'Country'))}</th>
            <th>${esc(L('Последна стойност', 'Latest value'))}</th>
            <th>${esc(L('Година', 'Year'))}</th>
            <th>${esc(L('Промяна за ~5 г.', 'Change over ~5 y'))}</th>
          </tr></thead>
          <tbody>${rows.map((r) => `<tr>
            <td>${esc(r.name)}</td>
            <td>${r.v === null ? esc(L('Няма данни', 'No data')) : gbFmt(r.v) + (ind.pct ? '%' : '')}</td>
            <td>${r.y === null ? '—' : r.y}</td>
            <td>${r.d5 === null ? '—' : (r.d5 >= 0 ? '+' : '') + gbFmt(r.d5) + (ind.pct ? ' ' + L('п.п.', 'pp') : '')}</td>
          </tr>`).join('')}</tbody>
        </table></div>
        <p class="hint">${esc(L(
          'Това са национални статистики (колко хора ползват интернет или колко абонаменти има), не измерена скорост. Последната налична година е различна за различните държави. Данните са взети на ',
          'These are national statistics (how many people use the internet or how many subscriptions exist), not measured speed. The latest available year differs between countries. Data fetched on '))}${esc(new Date(res.fetched).toLocaleDateString(L('bg-BG', 'en-GB')))}.
          ${esc(L('Източник:', 'Source:'))} <a href="https://data.worldbank.org/indicator/${ind.id}" target="_blank" rel="noopener">World Bank, World Development Indicators (${ind.id})</a>.
          ${esc(L('Лиценз: CC BY 4.0.', 'Licence: CC BY 4.0.'))}</p>`;
      gbIcons();
    } catch (err) {
      if (token !== gbToken) return;
      say('#gbMsg', L('Не успях да заредя данните. Провери интернета и опитай пак. Ако проблемът остане, източникът може да е недостъпен или да блокира заявки от браузър.', 'Could not load the data. Check the internet and try again. If the problem stays, the source may be down or may block browser requests.'), 'error');
    } finally {
      const b = q('#gbGo'); if (b) b.disabled = false;
    }
  });

  /* ----- PeeringDB ----- */
  q('#gbPdbGo').addEventListener('click', async () => {
    const cc = q('#gbPdbCountry').value;
    const kind = q('#gbPdbKind').value === 'fac' ? 'fac' : 'ix';
    q('#gbPdbOut').innerHTML = '';
    say('#gbPdbMsg', L('Зареждам от PeeringDB...', 'Loading from PeeringDB...'), 'info');
    q('#gbPdbGo').disabled = true;
    try {
      const list = await gbPeeringDb(kind, cc);
      if (token !== gbToken) return;
      if (!list.length) {
        say('#gbPdbMsg', L('PeeringDB няма записи за тази държава.', 'PeeringDB has no entries for this country.'), 'info');
        return;
      }
      say('#gbPdbMsg', L('Намерени записи: ' + list.length, 'Entries found: ' + list.length), 'ok');
      q('#gbPdbOut').innerHTML = `<div class="table-wrap"><table class="data-table">
        <thead><tr>
          <th>${esc(L('Име', 'Name'))}</th>
          <th>${esc(kind === 'ix' ? L('Пълно име', 'Long name') : L('Организация', 'Organisation'))}</th>
          <th>${esc(L('Град', 'City'))}</th>
          <th>${esc(L('Мрежи', 'Networks'))}</th>
          <th>${esc(L('Сайт', 'Website'))}</th>
        </tr></thead>
        <tbody>${list.slice(0, 80).map((o) => `<tr>
          <td>${esc(o.name)}</td>
          <td>${esc(o.long || '—')}</td>
          <td>${esc(o.city || '—')}</td>
          <td>${o.nets === null ? '—' : o.nets}</td>
          <td>${o.website ? `<a href="${esc(o.website)}" target="_blank" rel="noopener noreferrer">${esc(L('отвори', 'open'))}</a>` : '—'}</td>
        </tr>`).join('')}</tbody>
      </table></div>`;
    } catch (err) {
      if (token !== gbToken) return;
      const wait = err && err.message === 'wait';
      say('#gbPdbMsg', wait
        ? L('Изчакай няколко секунди и натисни пак.', 'Wait a few seconds and press again.')
        : L('Не успях да заредя от PeeringDB. Може да е претоварен или да не позволява заявки от браузър. Опитай пак по-късно.', 'Could not load from PeeringDB. It may be busy or may not allow browser requests. Try again later.'), 'error');
    } finally {
      const b = q('#gbPdbGo'); if (b) b.disabled = false;
    }
  });

  gbIcons();
}