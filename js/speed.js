/* ============================================================
   NETASSIST - Етап 5: Скорост и статистика
   Реален тест на ТВОЯТА връзка:
   - download и upload: отворения тест ndt7 на Measurement Lab (M-Lab)
   - ping и jitter: 10 бързи HTTPS заявки към Cloudflare
     (ако Cloudflare е блокиран - от измерванията на M-Lab сървъра)
   Нищо не се измисля. Ако тестът не успее, показваме причината.
   Ползва: L, esc, fetchJson (tools.js), load, store (app.js),
           EC (data.js), barChart (pages.js)
   ============================================================ */

const SP_KEY = 'na_speed_history';
const SP_LOCATE = 'https://locate.measurementlab.net/v2/nearest/ndt/ndt7';
const SP_PING_URL = 'https://cloudflare-dns.com/dns-query?name=example.com&type=A';
const SP_PROTO = 'net.measurementlab.ndt.v7';
const SP_SECONDS = 10;
const SP_MAX_HISTORY = 30;

/* ---------- Малки помощници ---------- */
const spNum = (x) => (typeof x === 'number' && isFinite(x)) ? x : null;
const spFmt = (n, d) => (n === null || n === undefined || !isFinite(n)) ? '—' : Number(n).toFixed(d === undefined ? 1 : d);
const spLocale = () => (typeof currentLang !== 'undefined' && currentLang === 'en') ? 'en-GB' : 'bg-BG';
const spDate = (iso) => { const d = new Date(iso); return isNaN(d.getTime()) ? '—' : d.toLocaleString(spLocale()); };
const spIcons = () => { try { if (window.lucide && window.lucide.createIcons) window.lucide.createIcons(); } catch (e) {} };

/* ---------- История на измерванията (само в този браузър) ---------- */
function spClean(r) {
  if (!r || typeof r !== 'object' || typeof r.t !== 'string') return null;
  return {
    t: r.t.slice(0, 40),
    dl: spNum(r.dl),
    ul: spNum(r.ul),
    ping: spNum(r.ping),
    jitter: spNum(r.jitter),
    pv: (r.pv === 'cf' || r.pv === 'mlab') ? r.pv : null,      // откъде е ping: Cloudflare или M-Lab
    server: String(r.server || '').slice(0, 120),
    place: String(r.place || '').slice(0, 80)
  };
}

function spLoad() {
  try {
    const arr = JSON.parse(load(SP_KEY, '[]'));
    if (!Array.isArray(arr)) return [];
    return arr.map(spClean).filter(Boolean);
  } catch (e) { return []; }
}

function spSave(list) { store(SP_KEY, JSON.stringify(list.slice(0, SP_MAX_HISTORY))); }

// За таблото: последното измерване (или null)
function spLast() { const l = spLoad(); return l.length ? l[0] : null; }

/* ---------- Ping и jitter (HTTPS заявки към Cloudflare) ---------- */
async function spFetchTimed(url, ms) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), ms);
  try {
    const t0 = performance.now();
    const res = await fetch(url, { headers: { accept: 'application/dns-json' }, cache: 'no-store', signal: ctl.signal });
    const t1 = performance.now();
    if (!res.ok) throw new Error('http ' + res.status);
    await res.arrayBuffer();
    return t1 - t0;
  } finally { clearTimeout(timer); }
}

// Чиста функция: от списък с милисекунди прави ping (медиана) и jitter
function spStats(samples) {
  if (!samples.length) return { ping: null, min: null, jitter: null };
  const sorted = samples.slice().sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const median = sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  let sum = 0;
  for (let i = 1; i < samples.length; i++) sum += Math.abs(samples[i] - samples[i - 1]);
  const jitter = samples.length > 1 ? sum / (samples.length - 1) : 0;
  return { ping: median, min: sorted[0], jitter };
}

// Връща { ping, min, jitter } или null, ако Cloudflare не е достъпен
// (някои мрежи - училищни, фирмени - го блокират). Това НЕ е грешка на теста:
// тогава ping и jitter се вземат от измерванията на M-Lab сървъра.
async function spLatency(ctl) {
  const samples = [];
  try {
    for (let i = 0; i < 11; i++) {
      if (!ctl.alive()) throw new Error('stopped');
      const ms = await spFetchTimed(SP_PING_URL, 4000);
      if (i > 0) samples.push(ms);     // първата заявка включва свързването - не я броим
    }
  } catch (e) {
    if (e && e.message === 'stopped') throw e;
    if (samples.length < 3) return null;
  }
  return spStats(samples);
}

/* ---------- Намиране на тестов сървър (M-Lab Locate API) ---------- */
async function spLocate() {
  const data = await fetchJson(SP_LOCATE, {}, 10000);
  const r = data && Array.isArray(data.results) ? data.results[0] : null;
  if (!r || !r.urls) throw new Error('locate');
  const dl = r.urls['wss:///ndt/v7/download'];
  const ul = r.urls['wss:///ndt/v7/upload'];
  if (typeof dl !== 'string' || typeof ul !== 'string') throw new Error('locate');
  const tag = (u) => {
    const x = new URL(u);
    if (x.protocol !== 'wss:') throw new Error('locate');
    x.searchParams.set('client_name', 'netassist');
    x.searchParams.set('client_version', '1');
    return x.toString();
  };
  const loc = r.location || {};
  return {
    dl: tag(dl),
    ul: tag(ul),
    machine: String(r.machine || ''),
    place: [loc.city, loc.country].filter(Boolean).join(', ')
  };
}

/* ---------- ndt7: DOWNLOAD ---------- */
function spSocket(url) {
  try { return new WebSocket(url, SP_PROTO); } catch (e) { return null; }
}

function spDownload(url, ctl, onProgress) {
  return new Promise((resolve, reject) => {
    const ws = spSocket(url);
    if (!ws) return reject(new Error('socket'));
    ctl.sockets.add(ws);
    ws.binaryType = 'blob';

    let bytes = 0, t0 = 0, tLast = 0, minRtt = null, done = false;
    const rtts = [];      // забавяне (ms), което сървърът измерва по време на теста

    const tick = setInterval(() => {
      if (done) return;
      if (!ctl.alive()) return end(new Error('stopped'));
      if (t0) {
        const sec = Math.max((performance.now() - t0) / 1000, 0.05);
        onProgress(bytes * 8 / sec / 1e6, Math.min(sec / SP_SECONDS, 1));
      }
    }, 200);
    const guard = setTimeout(() => end(), (SP_SECONDS + 6) * 1000);

    function end(err) {
      if (done) return;
      done = true;
      clearInterval(tick);
      clearTimeout(guard);
      ctl.sockets.delete(ws);
      try { ws.close(); } catch (e) {}
      if (err && err.message === 'stopped') return reject(err);
      if (bytes === 0) return reject(err || new Error('nodata'));
      const sec = (tLast - t0) / 1000;
      if (sec < Math.min(1.5, SP_SECONDS * 0.5)) return reject(err || new Error('short'));
      resolve({ mbps: bytes * 8 / sec / 1e6, minRtt, rtts });
    }

    ws.onopen = () => { t0 = performance.now(); };
    ws.onmessage = (ev) => {
      if (typeof ev.data === 'string') {
        try {
          const m = JSON.parse(ev.data);
          const info = m && m.TCPInfo;
          if (info) {
            const mr = Number(info.MinRTT);
            const rt = Number(info.RTT);
            if (isFinite(mr) && mr > 0) minRtt = mr / 1000;                       // микросекунди -> милисекунди
            if (isFinite(rt) && rt > 0 && rtts.length < 200) rtts.push(rt / 1000);
          }
        } catch (e) {}
        return;
      }
      bytes += (ev.data.size !== undefined ? ev.data.size : ev.data.byteLength) || 0;
      tLast = performance.now();
    };
    ws.onerror = () => end(new Error('socket'));
    ws.onclose = () => end();
  });
}

/* ---------- ndt7: UPLOAD ---------- */
let spBuf = null;
function spRandom() {
  if (spBuf) return spBuf;
  spBuf = new Uint8Array(1 << 20);
  for (let i = 0; i < spBuf.length; i += 65536) crypto.getRandomValues(spBuf.subarray(i, i + 65536));
  return spBuf;
}

function spUpload(url, ctl, onProgress) {
  return new Promise((resolve, reject) => {
    const ws = spSocket(url);
    if (!ws) return reject(new Error('socket'));
    ctl.sockets.add(ws);

    const buf = spRandom();
    const MAX = 1 << 20;
    let size = 1 << 13, total = 0, t0 = 0, done = false, srvBytes = 0, srvUs = 0;

    const clientMbps = () => {
      const sec = Math.max((performance.now() - t0) / 1000, 0.05);
      return Math.max(total - ws.bufferedAmount, 0) * 8 / sec / 1e6;
    };
    const serverOk = () => srvUs >= SP_SECONDS * 1e6 * 0.8;
    const current = () => (srvUs > 0 ? srvBytes * 8 / srvUs : clientMbps());   // бита / микросекунда = Mbit/s

    const tick = setInterval(() => {
      if (done) return;
      if (!ctl.alive()) return end(new Error('stopped'));
      if (t0) onProgress(current(), Math.min((performance.now() - t0) / 1000 / SP_SECONDS, 1));
    }, 200);
    const guard = setTimeout(() => finish(), (SP_SECONDS + 6) * 1000);

    function end(err, result) {
      if (done) return;
      done = true;
      clearInterval(tick);
      clearTimeout(guard);
      ctl.sockets.delete(ws);
      try { ws.close(); } catch (e) {}
      if (result) return resolve(result);
      reject(err || new Error('closed'));
    }

    function finish() {
      if (done) return;
      const sec = t0 ? (performance.now() - t0) / 1000 : 0;
      if (!t0 || sec < Math.min(1.5, SP_SECONDS * 0.5) || total === 0) return end(new Error('short'));
      if (serverOk()) return end(null, { mbps: srvBytes * 8 / srvUs, via: 'server' });
      end(null, { mbps: clientMbps(), via: 'client' });
    }

    function pump() {
      if (done || !t0) return;
      if (!ctl.alive()) return end(new Error('stopped'));
      if (performance.now() - t0 >= SP_SECONDS * 1000) return finish();
      if (size < MAX && size < total / 16) size *= 2;
      let n = 0;
      while (ws.readyState === 1 && ws.bufferedAmount < size * 7 && n < 16) {
        ws.send(buf.subarray(0, size));
        total += size;
        n++;
      }
      setTimeout(pump, 4);
    }

    ws.onopen = () => { t0 = performance.now(); pump(); };
    ws.onmessage = (ev) => {
      if (typeof ev.data !== 'string') return;
      try {
        const m = JSON.parse(ev.data);
        const a = m && m.AppInfo;
        if (a && isFinite(a.NumBytes) && isFinite(a.ElapsedTime) && a.ElapsedTime > 0) {
          srvBytes = Number(a.NumBytes);
          srvUs = Number(a.ElapsedTime);
        }
      } catch (e) {}
    };
    ws.onerror = () => finish();
    ws.onclose = () => finish();
  });
}

/* ---------- Графика с резултати от измервания ---------- */
function spNice(v) {
  const steps = [10, 25, 50, 100, 250, 500, 1000, 2500, 5000, 10000];
  for (const s of steps) if (s >= v) return s;
  return Math.ceil(v / 1000) * 1000;
}

function spChart(list) {
  const items = list.slice(0, 10).reverse();      // най-старото вляво
  const W = 600, H = 290, left = 52, right = 10, top = 24, bottom = 50;
  const plotW = W - left - right, plotH = H - top - bottom;
  const peak = Math.max(1, ...items.map((r) => Math.max(r.dl || 0, r.ul || 0)));
  const max = spNice(peak);
  const y = (v) => top + plotH * (1 - v / max);
  const groupW = plotW / items.length;
  const barW = Math.min(30, groupW / 2.6);
  const showVals = items.length <= 6;

  let svg = `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(L('Мои измервания: download и upload', 'My measurements: download and upload'))}">`;
  [0, 0.25, 0.5, 0.75, 1].forEach((g) => {
    const v = max * g;
    svg += `<line class="grid-line" x1="${left}" x2="${W - right}" y1="${y(v)}" y2="${y(v)}"/>
            <text x="${left - 8}" y="${y(v) + 4}" text-anchor="end">${Math.round(v)}</text>`;
  });
  svg += `<text x="${left - 8}" y="14" text-anchor="end">Mbit/s</text>`;

  items.forEach((r, i) => {
    const cx = left + groupW * i + groupW / 2;
    const d = new Date(r.t);
    const day = isNaN(d.getTime()) ? '' : d.toLocaleDateString(spLocale(), { day: '2-digit', month: '2-digit' });
    const hour = isNaN(d.getTime()) ? '' : d.toLocaleTimeString(spLocale(), { hour: '2-digit', minute: '2-digit' });
    const bar = (val, x, cls) => (val === null ? '' :
      `<rect class="${cls}" x="${x}" y="${y(val)}" width="${barW}" height="${y(0) - y(val)}" rx="3"/>` +
      (showVals ? `<text class="val" x="${x + barW / 2}" y="${y(val) - 5}" text-anchor="middle">${val.toFixed(0)}</text>` : ''));
    svg += bar(r.dl, cx - barW - 2, 'sx-dl') + bar(r.ul, cx + 2, 'sx-ul');
    svg += `<text x="${cx}" y="${H - 28}" text-anchor="middle">${esc(day)}</text>
            <text x="${cx}" y="${H - 14}" text-anchor="middle">${esc(hour)}</text>`;
  });
  return svg + '</svg>';
}

/* ============================================================
   СТРАНИЦАТА
   ============================================================ */
let spActive = null;      // текущ тест (за да го спрем при смяна на страницата)

function renderSpeed(view) {
  if (spActive) { spActive.stop(); spActive = null; }

  view.innerHTML = `
    <span data-na-marker="speed" hidden></span>
    <p class="lead">${esc(L(
      'Реален тест на скоростта на ТВОЯТА интернет връзка: download, upload, забавяне (ping) и jitter. Това са истински измервания, не симулация.',
      'A real speed test of YOUR internet connection: download, upload, latency (ping) and jitter. These are real measurements, not a simulation.'))}</p>

    <div class="sx-tabs" role="tablist">
      <button class="sx-tab active" type="button" data-tab="test">${esc(L('Тест', 'Test'))}</button>
      <button class="sx-tab" type="button" data-tab="stats">${esc(L('Статистика', 'Statistics'))}</button>
    </div>
    <div id="spPaneTest"></div>
    <div id="spPaneStats" hidden></div>`;

  const paneTest = view.querySelector('#spPaneTest');
  const paneStats = view.querySelector('#spPaneStats');

  view.querySelectorAll('.sx-tab').forEach((b) => {
    b.addEventListener('click', () => {
      view.querySelectorAll('.sx-tab').forEach((x) => x.classList.toggle('active', x === b));
      const isTest = b.dataset.tab === 'test';
      paneTest.hidden = !isTest;
      paneStats.hidden = isTest;
      if (!isTest) renderSpeedStats(paneStats);
    });
  });

  renderSpeedTest(paneTest, () => { if (!paneStats.hidden) renderSpeedStats(paneStats); });
  spIcons();
}

/* ---------- Раздел "Тест" ---------- */
function renderSpeedTest(pane, onSaved) {
  const q = (s) => pane.querySelector(s);
  const last = spLast();

  const statCard = (icon, title, val, unit, note) => `<div class="card stat">
      <div class="top"><span>${esc(title)}</span><i data-lucide="${icon}"></i></div>
      ${val === null || val === undefined
        ? `<div class="value nodata">${esc(L('Няма данни', 'No data'))}</div>`
        : `<div class="value">${spFmt(val)}<small class="sx-unit"> ${esc(unit)}</small></div>`}
      <div class="note">${esc(note)}</div>
    </div>`;

  const resultHtml = (r, extra) => {
    const e = extra || {};
    return `<div class="grid stats">
        ${statCard('download', 'Download', r ? r.dl : null, 'Mbit/s', L('Скорост на изтегляне', 'Download speed'))}
        ${statCard('upload', 'Upload', r ? r.ul : null, 'Mbit/s', L('Скорост на качване', 'Upload speed'))}
        ${statCard('timer', 'Ping', r ? r.ping : null, 'ms', r && r.pv === 'mlab'
          ? L('Най-малко забавяне до тестовия сървър (TCP)', 'Lowest latency to the test server (TCP)')
          : L('Време за HTTPS заявка до Cloudflare', 'HTTPS request time to Cloudflare'))}
        ${statCard('activity', 'Jitter', r ? r.jitter : null, 'ms', r && r.pv === 'mlab'
          ? L('Колебание на забавянето по време на теста', 'Variation of the latency during the test')
          : L('Колко се колебае забавянето', 'How much the latency varies'))}
      </div>
      <div class="card sx-meta">
        ${r ? `<ul class="event-list">
          <li><i data-lucide="server"></i><span>${esc(L('Тестов сървър:', 'Test server:'))} ${esc(r.server || '—')}${r.place ? ' (' + esc(r.place) + ')' : ''}</span></li>
          <li><i data-lucide="calendar"></i><span>${esc(L('Дата и час на теста:', 'Date and time of the test:'))} ${esc(spDate(r.t))}</span></li>
          ${r.pv === 'mlab' ? `<li><i data-lucide="info"></i><span>${esc(L(
            'Cloudflare не отговори (възможно е мрежата ти да го блокира), затова ping и jitter са взети от измерванията на M-Lab сървъра по време на теста.',
            'Cloudflare did not answer (your network may block it), so ping and jitter were taken from the M-Lab server measurements during the test.'))}</span></li>` : ''}
          ${r.pv !== 'mlab' && e.minRtt ? `<li><i data-lucide="route"></i><span>${esc(L('Най-малко забавяне до тестовия сървър (измерено от сървъра):', 'Lowest latency to the test server (measured by the server):'))} ${spFmt(e.minRtt)} ms</span></li>` : ''}
          ${e.upVia ? `<li><i data-lucide="info"></i><span>${esc(e.upVia === 'server'
            ? L('Upload е изчислен по данните на сървъра.', 'Upload was calculated from the server data.')
            : L('Upload е изчислен от браузъра (сървърът не върна данни).', 'Upload was calculated by the browser (the server returned no data).'))}</span></li>` : ''}
        </ul>` : `<p class="hint" style="margin:0">${esc(L('Още няма измерване. Натисни „Старт“.', 'No measurement yet. Press "Start".'))}</p>`}
      </div>`;
  };

  pane.innerHTML = `
    <div class="card sx-test">
      <div id="spPhase" class="sx-phase">${esc(L('Готов за тест', 'Ready to test'))}</div>
      <div class="sx-big"><span id="spNow">0.0</span><small> Mbit/s</small></div>
      <div class="sx-bar"><div id="spBar"></div></div>
      <div class="form-row" style="margin-top:14px">
        <button class="btn" id="spStart" type="button">${esc(L('Старт', 'Start'))}</button>
        <button class="btn secondary" id="spStop" type="button" disabled>${esc(L('Спри', 'Stop'))}</button>
      </div>
      <div id="spErr" class="error-box" style="display:none"></div>
    </div>

    <div id="spRes">${resultHtml(last, {})}</div>

    <div class="card">
      <ul class="event-list">
        <li><i data-lucide="activity"></i><span>${esc(L(
          'Как работи: download и upload се мерят с отворения тест ndt7 на Measurement Lab (M-Lab), по около 10 секунди във всяка посока. Ping и jitter се мерят с 10 бързи HTTPS заявки към Cloudflare. Това не е класически ICMP ping.',
          'How it works: download and upload are measured with the open ndt7 test of Measurement Lab (M-Lab), about 10 seconds in each direction. Ping and jitter are measured with 10 quick HTTPS requests to Cloudflare. This is not a classic ICMP ping.'))}
          ${esc(L('Ако Cloudflare е блокиран в мрежата ти, ping и jitter се вземат от M-Lab сървъра.', 'If Cloudflare is blocked on your network, ping and jitter come from the M-Lab server.'))}</span></li>
        <li><i data-lucide="triangle-alert"></i><span>${esc(L(
          'Данни: тестът изтегля и качва много данни (при бърза връзка стотици мегабайта). Не го пускай на мобилни данни с ограничен трафик.',
          'Data: the test downloads and uploads a lot of data (hundreds of megabytes on a fast connection). Do not run it on limited mobile data.'))}</span></li>
        <li><i data-lucide="shield"></i><span>${esc(L(
          'Поверителност: M-Lab публикува резултатите от тестовете публично и ги пази безсрочно, заедно с публичния IP адрес на връзката.',
          'Privacy: M-Lab publishes test results publicly and keeps them indefinitely, together with the public IP address of the connection.'))}
          <a href="https://www.measurementlab.net/privacy/" target="_blank" rel="noopener">${esc(L('Правила на M-Lab', 'M-Lab privacy policy'))}</a></span></li>
        <li><i data-lucide="info"></i><span>${esc(L(
          'Резултатът зависи от устройството, Wi-Fi сигнала, натоварването и тестовия сървър. Не е официално измерване от доставчика.',
          'The result depends on the device, Wi-Fi signal, load and the test server. It is not an official measurement by your provider.'))}</span></li>
      </ul>
    </div>`;

  const startBtn = q('#spStart');
  const stopBtn = q('#spStop');

  const setPhase = (txt, frac) => {
    const p = q('#spPhase'); if (p) p.textContent = txt;
    const b = q('#spBar'); if (b) b.style.width = Math.round(Math.max(0, Math.min(frac, 1)) * 100) + '%';
  };
  const setNow = (v) => { const n = q('#spNow'); if (n) n.textContent = spFmt(v); };
  const showErr = (msg) => {
    const e = q('#spErr'); if (!e) return;
    e.textContent = msg || '';
    e.style.display = msg ? 'block' : 'none';
  };

  const running = (on) => { startBtn.disabled = on; stopBtn.disabled = !on; };

  startBtn.addEventListener('click', async () => {
    if (spActive) return;
    showErr('');
    running(true);
    setNow(0);

    const ctl = {
      cancelled: false,
      sockets: new Set(),
      alive() { return !this.cancelled && startBtn.isConnected; },
      stop() { this.cancelled = true; this.sockets.forEach((w) => { try { w.close(); } catch (e) {} }); }
    };
    spActive = ctl;

    const rec = { t: new Date().toISOString(), dl: null, ul: null, ping: null, jitter: null, pv: null, server: '', place: '' };
    const extra = {};
    let stage = 'ping';

    try {
      setPhase(L('1/3 Измерване на забавянето (ping)...', '1/3 Measuring latency (ping)...'), 0.03);
      const lat = await spLatency(ctl);            // null, ако Cloudflare е недостъпен
      if (lat) { rec.ping = lat.ping; rec.jitter = lat.jitter; rec.pv = 'cf'; }
      setNow(0);

      stage = 'locate';
      setPhase(L('Търся тестов сървър...', 'Looking for a test server...'), 0.1);
      const srv = await spLocate();
      rec.server = srv.machine; rec.place = srv.place;

      stage = 'download';
      setPhase(L('2/3 Download...', '2/3 Download...'), 0.12);
      const dl = await spDownload(srv.dl, ctl, (mbps, f) => { setNow(mbps); setPhase(L('2/3 Download...', '2/3 Download...'), 0.12 + f * 0.42); });
      rec.dl = dl.mbps; extra.minRtt = dl.minRtt;
      if (rec.ping === null && dl.minRtt) {        // резервен вариант: измерванията на M-Lab сървъра
        rec.ping = dl.minRtt;
        rec.jitter = dl.rtts.length > 1 ? spStats(dl.rtts).jitter : null;
        rec.pv = 'mlab';
      }
      setNow(dl.mbps);

      stage = 'upload';
      setPhase(L('3/3 Upload...', '3/3 Upload...'), 0.56);
      const ul = await spUpload(srv.ul, ctl, (mbps, f) => { setNow(mbps); setPhase(L('3/3 Upload...', '3/3 Upload...'), 0.56 + f * 0.42); });
      rec.ul = ul.mbps; extra.upVia = ul.via;
      setNow(ul.mbps);

      setPhase(L('Готово', 'Done'), 1);
    } catch (err) {
      if (ctl.cancelled || !startBtn.isConnected) {
        setPhase(L('Тестът е спрян.', 'The test was stopped.'), 0);
      } else {
        const msgs = {
          ping: L('Не успях да измеря забавянето (заявка към Cloudflare). Провери интернета.', 'Could not measure latency (request to Cloudflare). Check the internet.'),
          locate: L('Не успях да намеря тестов сървър на M-Lab. Опитай пак след малко.', 'Could not find an M-Lab test server. Try again in a moment.'),
          download: L('Download тестът не успя. Връзката към тестовия сървър е прекъсната или блокирана (защитна стена, VPN или блокиращо разширение).', 'The download test failed. The connection to the test server was lost or blocked (firewall, VPN or a blocking extension).'),
          upload: L('Upload тестът не успя. Връзката към тестовия сървър е прекъсната или блокирана.', 'The upload test failed. The connection to the test server was lost or blocked.')
        };
        const code = err && err.message ? err.message : String(err);
        showErr(msgs[stage] + ' ' + L('Технически код: ', 'Technical code: ') + code + ' (' + stage + ')');
        setPhase(L('Тестът не завърши.', 'The test did not finish.'), 0);
      }
    } finally {
      if (spActive === ctl) spActive = null;
      if (startBtn.isConnected) running(false);
    }

    // Запазваме каквото е измерено истински (поне един показател)
    if (rec.dl !== null || rec.ul !== null || rec.ping !== null) {
      const list = spLoad();
      list.unshift(spClean(rec));
      spSave(list);
      if (startBtn.isConnected) {
        q('#spRes').innerHTML = resultHtml(spClean(rec), extra);
        spIcons();
        onSaved();
      }
    }
  });

  stopBtn.addEventListener('click', () => { if (spActive) spActive.stop(); });
}

/* ---------- Раздел "Статистика" ---------- */
function renderSpeedStats(pane) {
  const hist = spLoad();

  const histHtml = hist.length ? `
      ${spChart(hist)}
      <div class="legend">
        <span><i class="legend-dot" style="background:#3b82f6"></i>Download</span>
        <span><i class="legend-dot" style="background:#ef4444"></i>Upload</span>
      </div>
      <div class="table-wrap"><table class="data-table">
        <thead><tr>
          <th>${esc(L('Дата', 'Date'))}</th><th>Download</th><th>Upload</th><th>Ping</th><th>Jitter</th><th>${esc(L('Сървър', 'Server'))}</th>
        </tr></thead>
        <tbody>${hist.map((r) => `<tr>
          <td>${esc(spDate(r.t))}</td>
          <td>${spFmt(r.dl)}</td><td>${spFmt(r.ul)}</td><td>${spFmt(r.ping)}</td><td>${spFmt(r.jitter)}</td>
          <td>${esc(r.place || r.server || '—')}</td>
        </tr>`).join('')}</tbody>
      </table></div>
      <p class="hint">${esc(L('Download и upload са в Mbit/s, ping и jitter са в ms. Пазят се последните ' + SP_MAX_HISTORY + ' теста, само в този браузър.', 'Download and upload are in Mbit/s, ping and jitter in ms. The last ' + SP_MAX_HISTORY + ' tests are kept, only in this browser.'))}</p>
      <button class="btn secondary small" id="spClear" type="button">${esc(L('Изтрий историята', 'Delete history'))}</button>`
    : `<p class="hint" style="margin:0">${esc(L('Още няма измервания. Направи тест от раздела „Тест“.', 'No measurements yet. Run a test from the "Test" tab.'))}</p>`;

  const coverage = (typeof EC !== 'undefined' && typeof barChart === 'function') ? `
    <h2 class="section-title">${esc(L('България спрямо ЕС (покритие)', 'Bulgaria vs the EU (coverage)'))} (${EC.year})</h2>
    <div class="card">
      ${barChart(EC.indicators.map((i) => ({ short: i.short, bg: i.bg, eu: i.eu })))}
      <div class="legend">
        <span><i class="legend-dot" style="background:var(--blue)"></i>${esc(L('България', 'Bulgaria'))}</span>
        <span><i class="legend-dot" style="background:var(--muted)"></i>${esc(L('Средно за ЕС', 'EU average'))}</span>
      </div>
      <p class="hint">${esc(L(
        'Това е покритие (колко домакинства могат да ползват мрежата), не измерена скорост. Оптично покритие (FTTP) и 5G се сравняват директно в графиката.',
        'This is coverage (how many households can use the network), not measured speed. Fibre (FTTP) and 5G can be compared directly in the chart.'))}
        <a href="${EC.url}" target="_blank" rel="noopener">${esc(L('Източник', 'Source'))}</a></p>
    </div>` : '';

  pane.innerHTML = `
    <h2 class="section-title">${esc(L('Моите измервания', 'My measurements'))}</h2>
    <div class="card">${histHtml}</div>
    ${coverage}
    <h2 class="section-title">${esc(L('Скорост по градове и държави', 'Speed by city and country'))}</h2>
    <div class="card">
      <div class="value nodata" style="font-size:20px">${esc(L('Няма данни', 'No data'))}</div>
      <p class="hint">${esc(L(
        'Нямаме проверен безплатен източник, който да се зарежда директно в браузъра, затова не показваме числа за градове и държави. Публични източници като Ookla Open Data, M-Lab и картата на връзките (sipbg.gov.bg) изискват отделна обработка на големи данни и проверка на лицензите. Тук е оставено място за тях.',
        'We have no verified free source that loads directly in the browser, so we show no numbers for cities and countries. Public sources such as Ookla Open Data, M-Lab and the Bulgarian connectivity map (sipbg.gov.bg) need separate processing of large data and a licence check. The place for them is reserved here.'))}</p>
      <p class="hint">
        <a href="https://sipbg.gov.bg/" target="_blank" rel="noopener">sipbg.gov.bg</a> ·
        <a href="https://www.ookla.com/ookla-for-good/open-data" target="_blank" rel="noopener">Ookla Open Data</a> ·
        <a href="https://www.measurementlab.net/" target="_blank" rel="noopener">Measurement Lab</a></p>
    </div>`;

  const clear = pane.querySelector('#spClear');
  if (clear) {
    clear.addEventListener('click', () => {
      if (!window.confirm(L('Да изтрия ли цялата история на измерванията?', 'Delete the whole measurement history?'))) return;
      spSave([]);
      renderSpeedStats(pane);
    });
  }
  spIcons();
}