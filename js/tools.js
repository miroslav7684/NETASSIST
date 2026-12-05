/* ============================================================
   NETASSIST - Етап 2 - Мрежови инструменти
   IP Calculator, Subnet, Cable, Port, MAC, DNS, IP Information
   ============================================================ */

const qs = (sel, root = document) => root.querySelector(sel);
const L = (bg, en) => (currentLang === 'bg' ? bg : en);

// Защита: никога не вмъкваме чужд текст в страницата без екраниране
function esc(v) {
  return String(v).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
}

// t() с параметри: tf('sub_shown', {n: 5, total: 20})
function tf(key, params) {
  let s = t(key);
  for (const k in params) s = s.replace('{' + k + '}', params[k]);
  return s;
}

function showErr(out, key) {
  out.innerHTML = `<div class="error-box">${esc(t(key))}</div>`;
}

function resultTable(rows) {
  return `<div class="table-wrap"><table class="result-table">
    ${rows.map((r) => `<tr><td>${esc(r[0])}</td><td>${esc(r[1])}</td></tr>`).join('')}
  </table></div>`;
}

/* ============================================================
   IP математика (32-битни числа без знак)
   ============================================================ */
function ipToInt(str) {
  const parts = str.trim().split('.');
  if (parts.length !== 4) return null;
  let n = 0;
  for (const p of parts) {
    if (!/^\d{1,3}$/.test(p)) return null;
    const v = Number(p);
    if (v > 255) return null;
    n = n * 256 + v;
  }
  return n;
}
function intToIp(n) {
  return [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join('.');
}
function cidrToMask(c) {
  return c === 0 ? 0 : (0xFFFFFFFF << (32 - c)) >>> 0;
}
function maskToCidr(mask) {
  const inv = (~mask) >>> 0;
  if ((inv & (inv + 1)) !== 0) return null; // маската трябва да е единици, после нули
  let c = 0;
  for (let i = 31; i >= 0; i--) { if ((mask >>> i) & 1) c++; else break; }
  return c;
}
function toBinary(n) {
  return [24, 16, 8, 0].map((s) => ((n >>> s) & 255).toString(2).padStart(8, '0')).join('.');
}
function ipType(n) {
  const a = (n >>> 24) & 255, b = (n >>> 16) & 255;
  if (a === 10) return 'type_private';
  if (a === 172 && b >= 16 && b <= 31) return 'type_private';
  if (a === 192 && b === 168) return 'type_private';
  if (a === 127) return 'type_loopback';
  if (a === 169 && b === 254) return 'type_linklocal';
  if (a >= 224 && a <= 239) return 'type_multicast';
  if (a >= 240 || a === 0) return 'type_reserved';
  return 'type_public';
}
// Използваеми хостове за даден префикс
function usableOf(c) {
  if (c === 32) return 1;
  if (c === 31) return 2;
  return Math.pow(2, 32 - c) - 2;
}
// Първи / последен хост и broadcast за мрежа с адрес net и префикс c
function rangeOf(net, c) {
  const size = Math.pow(2, 32 - c);
  const bc = net + size - 1;
  if (c >= 31) return { first: net, last: bc, broadcast: null };
  return { first: net + 1, last: bc - 1, broadcast: bc };
}

/* ============================================================
   Табове
   ============================================================ */
const TOOL_TABS = [
  { id: 'ip',     key: 'tab_ip',     fn: renderIpCalc },
  { id: 'subnet', key: 'tab_subnet', fn: renderSubnetCalc },
  { id: 'cable',  key: 'tab_cable',  fn: renderCable },
  { id: 'port',   key: 'tab_port',   fn: renderPorts },
  { id: 'mac',    key: 'tab_mac',    fn: renderMac },
  { id: 'dns',    key: 'tab_dns',    fn: renderDns },
  { id: 'ipinfo', key: 'tab_ipinfo', fn: renderIpInfo }
];
let activeTool = 'ip';

function renderTools(view) {
  view.innerHTML = `
    <p class="lead">${esc(t('tools_intro'))}</p>
    <div class="tabs">
      ${TOOL_TABS.map((tb) => `
        <button class="tab ${tb.id === activeTool ? 'active' : ''}" data-tool="${tb.id}">
          ${esc(t(tb.key))}
        </button>`).join('')}
    </div>
    <div id="toolBody"></div>`;

  view.querySelectorAll('.tab').forEach((b) => {
    b.addEventListener('click', () => {
      activeTool = b.dataset.tool;
      renderTools(view);
    });
  });

  const tool = TOOL_TABS.find((x) => x.id === activeTool);
  tool.fn(qs('#toolBody'));
}

/* ============================================================
   1. IP CALCULATOR
   ============================================================ */
function calcIp(ipText, maskText) {
  ipText = (ipText || '').trim();
  maskText = (maskText || '').trim();
  if (!ipText) return { error: 'err_empty' };

  let ipPart = ipText;
  let maskPart = maskText;

  if (ipText.includes('/')) {
    const sp = ipText.split('/');
    if (sp.length !== 2) return { error: 'err_ip' };
    ipPart = sp[0];
    maskPart = sp[1];
  } else if (ipText.includes(' ') && !maskText) {
    const sp = ipText.split(/\s+/);
    if (sp.length === 2) { ipPart = sp[0]; maskPart = sp[1]; }
  }

  const ip = ipToInt(ipPart);
  if (ip === null) return { error: 'err_ip' };

  let cidr;
  if (!maskPart) {
    cidr = 24;
  } else if (/^\d{1,2}$/.test(maskPart.replace('/', ''))) {
    cidr = Number(maskPart.replace('/', ''));
    if (cidr < 0 || cidr > 32) return { error: 'err_mask' };
  } else {
    const m = ipToInt(maskPart);
    if (m === null) return { error: 'err_mask' };
    cidr = maskToCidr(m);
    if (cidr === null) return { error: 'err_mask' };
  }

  const mask = cidrToMask(cidr);
  const wildcard = (~mask) >>> 0;
  const network = (ip & mask) >>> 0;
  const total = Math.pow(2, 32 - cidr);
  const r = rangeOf(network, cidr);

  return {
    result: {
      cidr, mask, wildcard, network, total, ip,
      broadcast: r.broadcast, first: r.first, last: r.last,
      usable: usableOf(cidr)
    }
  };
}

function renderIpCalc(box) {
  box.innerHTML = `
    <div class="card">
      <h2>${esc(t('ip_title'))}</h2>
      <form id="ipForm" class="form-row" autocomplete="off">
        <div class="field">
          <label for="ipAddr">${esc(t('ip_addr'))}</label>
          <input id="ipAddr" type="text" placeholder="192.168.1.10/24">
        </div>
        <div class="field">
          <label for="ipMask">${esc(t('ip_mask'))}</label>
          <input id="ipMask" type="text" placeholder="255.255.255.0 / 24">
        </div>
        <button class="btn" type="submit">${esc(t('calc'))}</button>
      </form>
      <p class="hint">${esc(t('ip_hint'))}</p>
      <div id="ipOut"></div>
    </div>`;

  const out = qs('#ipOut');
  const ipInput = qs('#ipAddr');
  const maskInput = qs('#ipMask');

  qs('#ipForm').addEventListener('submit', (e) => {
    e.preventDefault();
    ipInput.classList.remove('invalid');
    maskInput.classList.remove('invalid');

    const r = calcIp(ipInput.value, maskInput.value);
    if (r.error) {
      (r.error === 'err_mask' ? maskInput : ipInput).classList.add('invalid');
      showErr(out, r.error);
      return;
    }
    const x = r.result;
    out.innerHTML = resultTable([
      [t('r_network'),   intToIp(x.network)],
      [t('r_broadcast'), x.broadcast === null ? t('na') : intToIp(x.broadcast)],
      [t('r_mask'),      intToIp(x.mask)],
      [t('r_wildcard'),  intToIp(x.wildcard)],
      [t('r_first'),     intToIp(x.first)],
      [t('r_last'),      intToIp(x.last)],
      [t('r_total'),     x.total.toLocaleString()],
      [t('r_usable'),    x.usable.toLocaleString()],
      [t('r_cidr'),      '/' + x.cidr],
      [t('r_type'),      t(ipType(x.ip))],
      [t('r_bin_ip'),    toBinary(x.ip)],
      [t('r_bin_mask'),  toBinary(x.mask)],
      [t('r_bin_net'),   toBinary(x.network)]
    ]);
  });
}

/* ============================================================
   2. SUBNET CALCULATOR
   ============================================================ */
function renderSubnetCalc(box) {
  box.innerHTML = `
    <div class="card">
      <h2>${esc(t('sub_title'))}</h2>
      <form id="subForm" class="form-row" autocomplete="off">
        <div class="field">
          <label for="subNet">${esc(t('sub_net'))}</label>
          <input id="subNet" type="text" placeholder="192.168.1.0/24">
        </div>
        <div class="field">
          <label for="subMode">${esc(t('sub_mode'))}</label>
          <select id="subMode">
            <option value="subnets">${esc(t('sub_by_subnets'))}</option>
            <option value="hosts">${esc(t('sub_by_hosts'))}</option>
          </select>
        </div>
        <div class="field" style="max-width:160px">
          <label for="subVal">${esc(t('sub_value'))}</label>
          <input id="subVal" type="number" min="1" step="1" placeholder="4">
        </div>
        <button class="btn" type="submit">${esc(t('calc'))}</button>
      </form>
      <p class="hint">${esc(t('sub_hint'))}</p>
      <div id="subOut"></div>
    </div>`;

  const out = qs('#subOut');

  qs('#subForm').addEventListener('submit', (e) => {
    e.preventDefault();

    const m = qs('#subNet').value.trim().match(/^(\d+\.\d+\.\d+\.\d+)\/(\d{1,2})$/);
    if (!m) return showErr(out, 'err_cidr_needed');

    const ip = ipToInt(m[1]);
    const cidr = Number(m[2]);
    if (ip === null || cidr > 32) return showErr(out, 'err_ip');

    const val = Number(qs('#subVal').value);
    if (!Number.isInteger(val) || val < 1) return showErr(out, 'err_num');

    const mode = qs('#subMode').value;
    let newCidr;

    if (mode === 'subnets') {
      let bits = 0;
      while (Math.pow(2, bits) < val && bits <= 32) bits++;
      newCidr = cidr + bits;
    } else {
      let hostBits = 2;
      while (Math.pow(2, hostBits) - 2 < val && hostBits <= 32) hostBits++;
      newCidr = 32 - hostBits;
    }

    if (newCidr > 32 || newCidr < cidr) return showErr(out, 'err_too_small');

    const base = (ip & cidrToMask(cidr)) >>> 0;
    const size = Math.pow(2, 32 - newCidr);
    const count = Math.pow(2, newCidr - cidr);
    const show = Math.min(count, 256);

    let rows = '';
    for (let i = 0; i < show; i++) {
      const net = base + i * size;
      const r = rangeOf(net, newCidr);
      rows += `<tr>
        <td>${i + 1}</td>
        <td class="mono">${intToIp(net)}/${newCidr}</td>
        <td class="mono">${intToIp(r.first)}</td>
        <td class="mono">${intToIp(r.last)}</td>
        <td class="mono">${r.broadcast === null ? esc(t('na')) : intToIp(r.broadcast)}</td>
      </tr>`;
    }

    out.innerHTML = resultTable([
      [t('sub_new_cidr'), '/' + newCidr],
      [t('sub_new_mask'), intToIp(cidrToMask(newCidr))],
      [t('sub_count'),    count.toLocaleString()],
      [t('sub_hosts'),    usableOf(newCidr).toLocaleString()]
    ]) + `
      <div class="table-wrap">
        <table class="data-table">
          <thead><tr>
            <th>${esc(t('th_num'))}</th><th>${esc(t('th_network'))}</th>
            <th>${esc(t('th_first'))}</th><th>${esc(t('th_last'))}</th>
            <th>${esc(t('th_broadcast'))}</th>
          </tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
      ${count > show ? `<p class="hint">${esc(tf('sub_shown', { n: show, total: count.toLocaleString() }))}</p>` : ''}`;
  });
}

/* ============================================================
   3. CABLE ASSISTANT
   ============================================================ */
const WIRES = {
  wg:  { bg: 'бяло-зелено',     en: 'white-green',  base: '#2f9e44', stripe: true },
  g:   { bg: 'зелено',          en: 'green',        base: '#2f9e44' },
  wo:  { bg: 'бяло-оранжево',   en: 'white-orange', base: '#f08c00', stripe: true },
  o:   { bg: 'оранжево',        en: 'orange',       base: '#f08c00' },
  b:   { bg: 'синьо',           en: 'blue',         base: '#1c7ed6' },
  wb:  { bg: 'бяло-синьо',      en: 'white-blue',   base: '#1c7ed6', stripe: true },
  wbr: { bg: 'бяло-кафяво',     en: 'white-brown',  base: '#7b4a2a', stripe: true },
  br:  { bg: 'кафяво',          en: 'brown',        base: '#7b4a2a' }
};
const T568 = {
  A: ['wg', 'g', 'wo', 'b', 'wb', 'o', 'wbr', 'br'],
  B: ['wo', 'o', 'wg', 'b', 'wb', 'g', 'wbr', 'br']
};
const SIG100 = ['TX+', 'TX-', 'RX+', '-', '-', 'RX-', '-', '-'];
const SIG1000 = ['DA+', 'DA-', 'DB+', 'DC+', 'DC-', 'DB-', 'DD+', 'DD-'];

function wireCell(code) {
  const w = WIRES[code];
  const style = w.stripe
    ? `background:repeating-linear-gradient(45deg,#ffffff 0 5px,${w.base} 5px 10px)`
    : `background:${w.base}`;
  return `<span class="swatch" style="${style}"></span>${esc(L(w.bg, w.en))}`;
}

function renderCable(box) {
  const USE = [
    [L('Компютър - Суич / Рутер', 'PC - Switch / Router'), L('Права (A-A или B-B)', 'Straight (A-A or B-B)')],
    [L('Суич - Суич', 'Switch - Switch'), L('Права (модерно) / Crossover (старо)', 'Straight (modern) / Crossover (old)')],
    [L('Компютър - Компютър', 'PC - PC'), L('Crossover (A-B) за старо оборудване', 'Crossover (A-B) for old equipment')],
    [L('Рутер - Компютър директно', 'Router - PC directly'), L('Crossover (старо) / Права (модерно)', 'Crossover (old) / Straight (modern)')]
  ];

  box.innerHTML = `
    <div class="card">
      <h2>${esc(t('cab_title'))}</h2>
      <div class="form-row">
        <div class="field">
          <label for="cabA">${esc(t('cab_end_a'))}</label>
          <select id="cabA"><option value="A">T568A</option><option value="B" selected>T568B</option></select>
        </div>
        <div class="field">
          <label for="cabB">${esc(t('cab_end_b'))}</label>
          <select id="cabB"><option value="A">T568A</option><option value="B" selected>T568B</option></select>
        </div>
      </div>
      <div id="cabOut"></div>
      <p class="hint">${esc(t('cab_note'))}</p>
    </div>
    <div class="card">
      <h2>${esc(t('cab_use_title'))}</h2>
      <div class="table-wrap">
        <table class="data-table">
          <thead><tr><th>${esc(t('cab_use_conn'))}</th><th>${esc(t('cab_use_cable'))}</th></tr></thead>
          <tbody>${USE.map((r) => `<tr><td>${esc(r[0])}</td><td>${esc(r[1])}</td></tr>`).join('')}</tbody>
        </table>
      </div>
    </div>`;

  const draw = () => {
    const a = qs('#cabA').value;
    const b = qs('#cabB').value;
    const same = a === b;

    let rows = '';
    for (let i = 0; i < 8; i++) {
      rows += `<tr>
        <td>${i + 1}</td>
        <td>${wireCell(T568[a][i])}</td>
        <td>${wireCell(T568[b][i])}</td>
        <td class="mono">${SIG100[i]}</td>
        <td class="mono">${SIG1000[i]}</td>
      </tr>`;
    }

    qs('#cabOut').innerHTML = `
      <div class="note-box">
        <span class="badge info">${esc(same ? t('cab_straight') : t('cab_cross'))}</span>
        <p style="margin-top:8px">${esc(same ? t('cab_straight_txt') : t('cab_cross_txt'))}</p>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead><tr>
            <th>${esc(t('cab_pin'))}</th>
            <th>${esc(t('cab_end_a'))} (T568${a})</th>
            <th>${esc(t('cab_end_b'))} (T568${b})</th>
            <th>${esc(t('cab_sig100'))}</th>
            <th>${esc(t('cab_sig1000'))}</th>
          </tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </div>`;
  };

  qs('#cabA').addEventListener('change', draw);
  qs('#cabB').addEventListener('change', draw);
  draw();
}

/* ============================================================
   4. PORT CALCULATOR
   ============================================================ */
// [порт, протокол, услуга, описание BG, описание EN]
const PORTS = [
  [20,    'TCP',     'FTP-data',   'Пренос на данни по FTP (активен режим)', 'FTP data transfer (active mode)'],
  [21,    'TCP',     'FTP',        'Управление на FTP', 'FTP control'],
  [22,    'TCP',     'SSH',        'Сигурен отдалечен достъп и пренос на файлове', 'Secure remote access and file transfer'],
  [23,    'TCP',     'Telnet',     'Несигурен отдалечен достъп', 'Insecure remote access'],
  [25,    'TCP',     'SMTP',       'Пренос на поща между сървъри', 'Mail transfer between servers'],
  [53,    'TCP/UDP', 'DNS',        'Превод на имена на домейни в IP адреси', 'Domain name resolution'],
  [67,    'UDP',     'DHCP',       'DHCP сървър (раздава IP адреси)', 'DHCP server (assigns IP addresses)'],
  [68,    'UDP',     'DHCP',       'DHCP клиент', 'DHCP client'],
  [69,    'UDP',     'TFTP',       'Прост пренос на файлове', 'Trivial file transfer'],
  [80,    'TCP',     'HTTP',       'Уеб сайтове без криптиране', 'Unencrypted web traffic'],
  [110,   'TCP',     'POP3',       'Изтегляне на поща', 'Email retrieval'],
  [123,   'UDP',     'NTP',        'Синхронизиране на часа', 'Time synchronization'],
  [143,   'TCP',     'IMAP',       'Достъп до поща на сървъра', 'Email access on the server'],
  [161,   'UDP',     'SNMP',       'Наблюдение на мрежови устройства', 'Network device monitoring'],
  [162,   'UDP',     'SNMP Trap',  'Известия от SNMP устройства', 'Notifications from SNMP devices'],
  [179,   'TCP',     'BGP',        'Маршрутизация между доставчици', 'Routing between providers'],
  [389,   'TCP/UDP', 'LDAP',       'Директорийни услуги (напр. Active Directory)', 'Directory services (e.g. Active Directory)'],
  [443,   'TCP/UDP', 'HTTPS',      'Уеб сайтове с криптиране (и HTTP/3 през QUIC)', 'Encrypted web traffic (and HTTP/3 over QUIC)'],
  [445,   'TCP',     'SMB',        'Споделяне на файлове в Windows мрежи', 'Windows file sharing'],
  [465,   'TCP',     'SMTPS',      'SMTP със SSL/TLS', 'SMTP over SSL/TLS'],
  [500,   'UDP',     'IKE',        'Обмен на ключове за IPsec VPN', 'Key exchange for IPsec VPN'],
  [514,   'UDP',     'Syslog',     'Събиране на системни логове', 'System log collection'],
  [520,   'UDP',     'RIP',        'Протокол за маршрутизация RIP', 'RIP routing protocol'],
  [587,   'TCP',     'SMTP',       'Изпращане на поща от клиенти (submission)', 'Mail submission from clients'],
  [636,   'TCP',     'LDAPS',      'LDAP със SSL/TLS', 'LDAP over SSL/TLS'],
  [993,   'TCP',     'IMAPS',      'IMAP със SSL/TLS', 'IMAP over SSL/TLS'],
  [995,   'TCP',     'POP3S',      'POP3 със SSL/TLS', 'POP3 over SSL/TLS'],
  [1194,  'UDP/TCP', 'OpenVPN',    'OpenVPN връзки', 'OpenVPN connections'],
  [1433,  'TCP',     'MS SQL',     'Microsoft SQL Server', 'Microsoft SQL Server'],
  [1723,  'TCP',     'PPTP',       'PPTP VPN (остарял)', 'PPTP VPN (outdated)'],
  [1812,  'UDP',     'RADIUS',     'Удостоверяване на потребители (RADIUS)', 'User authentication (RADIUS)'],
  [3306,  'TCP',     'MySQL',      'MySQL / MariaDB база данни', 'MySQL / MariaDB database'],
  [3389,  'TCP',     'RDP',        'Отдалечен работен плот на Windows', 'Windows Remote Desktop'],
  [4500,  'UDP',     'IPsec NAT-T','IPsec през NAT', 'IPsec through NAT'],
  [5060,  'TCP/UDP', 'SIP',        'IP телефония (сигнализация)', 'VoIP signaling'],
  [5432,  'TCP',     'PostgreSQL', 'PostgreSQL база данни', 'PostgreSQL database'],
  [5900,  'TCP',     'VNC',        'Отдалечен екран (VNC)', 'Remote screen (VNC)'],
  [6379,  'TCP',     'Redis',      'Redis база данни', 'Redis database'],
  [8080,  'TCP',     'HTTP-alt',   'Алтернативен порт за уеб и прокси', 'Alternative web / proxy port'],
  [8443,  'TCP',     'HTTPS-alt',  'Алтернативен HTTPS порт', 'Alternative HTTPS port'],
  [27017, 'TCP',     'MongoDB',    'MongoDB база данни', 'MongoDB database'],
  [51820, 'UDP',     'WireGuard',  'WireGuard VPN', 'WireGuard VPN']
];

function renderPorts(box) {
  box.innerHTML = `
    <div class="card">
      <h2>${esc(t('por_title'))}</h2>
      <div class="field">
        <label for="porQ">${esc(t('por_search'))}</label>
        <input id="porQ" type="text" placeholder="443 / ssh" autocomplete="off">
      </div>
      <div id="porCat"></div>
      <div id="porOut"></div>
      <p class="hint">${esc(t('por_note'))}</p>
    </div>`;

  const draw = () => {
    const q = qs('#porQ').value.trim().toLowerCase();

    // Категория, ако е въведен номер на порт
    let cat = '';
    if (/^\d{1,5}$/.test(q) && Number(q) <= 65535) {
      const n = Number(q);
      const key = n <= 1023 ? 'por_cat_well' : n <= 49151 ? 'por_cat_reg' : 'por_cat_dyn';
      cat = `<div class="note-box">${esc(t(key))}</div>`;
    }
    qs('#porCat').innerHTML = cat;

    const list = PORTS.filter((p) => {
      if (!q) return true;
      const text = [p[0], p[1], p[2], p[3], p[4]].join(' ').toLowerCase();
      return text.includes(q);
    });

    if (list.length === 0) {
      qs('#porOut').innerHTML = `<p class="hint" style="margin-top:14px">${esc(t('por_none'))}</p>`;
      return;
    }

    qs('#porOut').innerHTML = `<div class="table-wrap"><table class="data-table">
      <thead><tr>
        <th>${esc(t('por_th_port'))}</th><th>${esc(t('por_th_proto'))}</th>
        <th>${esc(t('por_th_service'))}</th><th>${esc(t('por_th_desc'))}</th>
      </tr></thead>
      <tbody>${list.map((p) => `<tr>
        <td class="mono nowrap">${p[0]}</td>
        <td class="nowrap">${esc(p[1])}</td>
        <td class="nowrap">${esc(p[2])}</td>
        <td>${esc(L(p[3], p[4]))}</td>
      </tr>`).join('')}</tbody>
    </table></div>`;
  };

  qs('#porQ').addEventListener('input', draw);
  draw();
}

/* ============================================================
   5. MAC LOOKUP (малка вградена таблица, без външни заявки)
   ============================================================ */
const OUI = {
  '005056': 'VMware', '000C29': 'VMware', '000569': 'VMware',
  '080027': 'Oracle VirtualBox',
  '00155D': 'Microsoft Hyper-V',
  '525400': 'QEMU / KVM',
  '001C42': 'Parallels',
  '00163E': 'Xen',
  'B827EB': 'Raspberry Pi Foundation',
  'DCA632': 'Raspberry Pi Trading',
  'E45F01': 'Raspberry Pi Trading',
  '28CDC1': 'Raspberry Pi Trading',
  '00000C': 'Cisco Systems',
  '001B21': 'Intel',
  '00E04C': 'Realtek',
  '000A95': 'Apple', '001124': 'Apple', '001CB3': 'Apple',
  '0050F2': 'Microsoft', '000D3A': 'Microsoft',
  '002590': 'Super Micro',
  '3C5AB4': 'Google', 'F4F5D8': 'Google', '001A11': 'Google'
};

function parseMac(text) {
  const hex = text.trim().replace(/[:\-.\s]/g, '');
  return /^[0-9a-fA-F]{12}$/.test(hex) ? hex.toUpperCase() : null;
}

function renderMac(box) {
  box.innerHTML = `
    <div class="card">
      <h2>${esc(t('mac_title'))}</h2>
      <form id="macForm" class="form-row" autocomplete="off">
        <div class="field">
          <label for="macIn">${esc(t('mac_input'))}</label>
          <input id="macIn" type="text" placeholder="00:1A:2B:3C:4D:5E">
        </div>
        <button class="btn" type="submit">${esc(t('calc'))}</button>
      </form>
      <p class="hint">${esc(t('mac_hint'))}</p>
      <div id="macOut"></div>
    </div>`;

  const out = qs('#macOut');
  const input = qs('#macIn');

  qs('#macForm').addEventListener('submit', (e) => {
    e.preventDefault();
    input.classList.remove('invalid');

    const hex = parseMac(input.value);
    if (!hex) {
      input.classList.add('invalid');
      return showErr(out, 'err_mac');
    }

    const pairs = hex.match(/.{2}/g);
    const firstByte = parseInt(pairs[0], 16);
    const isBroadcast = hex === 'FFFFFFFFFFFF';
    const isMulticast = (firstByte & 1) === 1;
    const isLocal = (firstByte & 2) === 2;
    const oui = hex.slice(0, 6);

    let vendor;
    if (isLocal) vendor = t('mac_unknown');
    else vendor = OUI[oui] || t('mac_unknown');

    const castText = isBroadcast ? t('mac_broadcast') : isMulticast ? t('mac_multicast') : t('mac_unicast');

    out.innerHTML = resultTable([
      [t('mac_f_colon'), pairs.join(':')],
      [t('mac_f_dash'),  pairs.join('-')],
      [t('mac_f_cisco'), hex.toLowerCase().match(/.{4}/g).join('.')],
      [t('mac_f_plain'), hex],
      [t('mac_oui'),     pairs.slice(0, 3).join(':')],
      [t('mac_vendor'),  vendor],
      [t('mac_cast'),    castText],
      [t('mac_admin'),   isLocal ? t('mac_local') : t('mac_universal')]
    ]) +
      (isLocal ? `<div class="warn-box">${esc(t('mac_local_note'))}</div>` : '') +
      `<p class="hint">${esc(t('mac_note'))}</p>`;
  });
}

/* ============================================================
   6. DNS LOOKUP (DNS-over-HTTPS: Cloudflare / Google)
   ============================================================ */
const DNS_TYPES = ['A', 'AAAA', 'MX', 'TXT', 'NS', 'CNAME', 'SOA'];
const DNS_TYPE_NUM = { 1: 'A', 2: 'NS', 5: 'CNAME', 6: 'SOA', 15: 'MX', 16: 'TXT', 28: 'AAAA' };

async function fetchJson(url, options = {}, ms = 8000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    const res = await fetch(url, { ...options, signal: ctrl.signal });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

// Чисти въведеното: маха https://, пътя и крайната точка; поддържа и кирилица (punycode)
function cleanDomain(text) {
  let d = text.trim().replace(/^[a-z]+:\/\//i, '').split('/')[0].replace(/\.$/, '');
  if (!d) return null;
  try { d = new URL('http://' + d).hostname; } catch (e) { return null; }
  return /^(?!-)([a-z0-9-]{1,63}\.)+[a-z0-9-]{2,63}$/i.test(d) ? d : null;
}

function renderDns(box) {
  box.innerHTML = `
    <div class="card">
      <h2>${esc(t('dns_title'))}</h2>
      <form id="dnsForm" class="form-row" autocomplete="off">
        <div class="field">
          <label for="dnsDom">${esc(t('dns_domain'))}</label>
          <input id="dnsDom" type="text" placeholder="google.com">
        </div>
        <div class="field" style="max-width:150px">
          <label for="dnsType">${esc(t('dns_type'))}</label>
          <select id="dnsType">${DNS_TYPES.map((x) => `<option>${x}</option>`).join('')}</select>
        </div>
        <div class="field" style="max-width:170px">
          <label for="dnsProv">${esc(t('dns_provider'))}</label>
          <select id="dnsProv">
            <option value="cloudflare">Cloudflare</option>
            <option value="google">Google</option>
          </select>
        </div>
        <button class="btn" id="dnsBtn" type="submit">${esc(t('calc'))}</button>
      </form>
      <p class="hint">${esc(t('dns_hint'))}</p>
      <div id="dnsOut"></div>
    </div>`;

  const out = qs('#dnsOut');
  const input = qs('#dnsDom');
  const btn = qs('#dnsBtn');

  qs('#dnsForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    input.classList.remove('invalid');

    const domain = cleanDomain(input.value);
    if (!domain) {
      input.classList.add('invalid');
      return showErr(out, 'err_domain');
    }

    const type = qs('#dnsType').value;
    const prov = qs('#dnsProv').value;
    const base = prov === 'google' ? 'https://dns.google/resolve' : 'https://cloudflare-dns.com/dns-query';
    const url = `${base}?name=${encodeURIComponent(domain)}&type=${type}`;

    btn.disabled = true;
    out.innerHTML = `<div class="loading">${esc(t('loading'))}</div>`;

    try {
      const data = await fetchJson(url, { headers: { accept: 'application/dns-json' } });

      if (data.Status === 3) return showErr(out, 'dns_nx');
      if (data.Status === 2) return showErr(out, 'dns_servfail');

      const answers = data.Answer || [];
      if (answers.length === 0) {
        out.innerHTML = `<div class="note-box">${esc(t('dns_noanswer'))}</div>`;
        return;
      }

      out.innerHTML = `
        <div class="note-box"><span class="badge ok">${esc(t('dns_ok'))}</span></div>
        <div class="table-wrap"><table class="data-table">
          <thead><tr>
            <th>${esc(t('dns_th_name'))}</th><th>${esc(t('dns_th_type'))}</th>
            <th>${esc(t('dns_th_ttl'))}</th><th>${esc(t('dns_th_data'))}</th>
          </tr></thead>
          <tbody>${answers.map((a) => `<tr>
            <td class="mono">${esc(a.name)}</td>
            <td class="nowrap">${esc(DNS_TYPE_NUM[a.type] || a.type)}</td>
            <td class="nowrap">${esc(a.TTL)}</td>
            <td class="mono">${esc(a.data)}</td>
          </tr>`).join('')}</tbody>
        </table></div>`;
    } catch (err) {
      showErr(out, 'err_net');
    } finally {
      btn.disabled = false;
    }
  });
}

/* ============================================================
   7. IP INFORMATION (ipwho.is + данни от самия браузър)
   ============================================================ */
function isValidIpText(s) {
  if (ipToInt(s) !== null) return true;
  return s.includes(':') && /^[0-9a-f:.]+$/i.test(s) && s.length <= 45;
}

function browserInfoRows() {
  const c = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
  const un = t('ipi_unsupported');
  return [
    [t('ipi_online'), navigator.onLine ? t('yes') : t('no')],
    [t('ipi_lang'),   navigator.language || un],
    [t('ipi_conn'),   c && c.effectiveType ? c.effectiveType : un],
    [t('ipi_down'),   c && c.downlink ? c.downlink + ' Mbps' : un],
    [t('ipi_rtt'),    c && c.rtt ? c.rtt + ' ms' : un],
    [t('ipi_ua'),     navigator.userAgent]
  ];
}

function renderIpInfo(box) {
  box.innerHTML = `
    <div class="card">
      <h2>${esc(t('ipi_title'))}</h2>
      <form id="ipiForm" class="form-row" autocomplete="off">
        <div class="field">
          <label for="ipiIn">${esc(t('ipi_input'))}</label>
          <input id="ipiIn" type="text" placeholder="8.8.8.8">
        </div>
        <button class="btn" id="ipiBtn" type="submit">${esc(t('ipi_lookup'))}</button>
      </form>
      <div id="ipiOut"></div>
    </div>
    <div class="card">
      <h2>${esc(t('ipi_browser'))}</h2>
      ${resultTable(browserInfoRows())}
    </div>`;

  const out = qs('#ipiOut');
  const input = qs('#ipiIn');
  const btn = qs('#ipiBtn');

  qs('#ipiForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    input.classList.remove('invalid');

    const val = input.value.trim();
    if (val && !isValidIpText(val)) {
      input.classList.add('invalid');
      return showErr(out, 'err_ipi');
    }

    btn.disabled = true;
    out.innerHTML = `<div class="loading">${esc(t('loading'))}</div>`;

    try {
      const d = await fetchJson('https://ipwho.is/' + encodeURIComponent(val));
      if (!d || d.success === false) throw new Error(d && d.message ? d.message : 'fail');

      const conn = d.connection || {};
      const tz = d.timezone || {};
      const coords = (d.latitude != null && d.longitude != null) ? d.latitude + ', ' + d.longitude : '-';

      out.innerHTML = resultTable([
        [t('ipi_ip'),      d.ip || '-'],
        [t('ipi_ver'),     d.type || '-'],
        [t('ipi_country'), d.country || '-'],
        [t('ipi_region'),  d.region || '-'],
        [t('ipi_city'),    d.city || '-'],
        [t('ipi_isp'),     conn.isp || '-'],
        [t('ipi_org'),     conn.org || '-'],
        [t('ipi_asn'),     conn.asn ? 'AS' + conn.asn : '-'],
        [t('ipi_tz'),      tz.id || '-'],
        [t('ipi_coords'),  coords]
      ]) + `<p class="hint">${esc(t('ipi_note'))}</p>`;
    } catch (err) {
      // Резервен вариант: поне публичният IP от друга услуга (само когато търсим собствения си IP)
      if (!val) {
        try {
          const r = await fetchJson('https://api.ipify.org?format=json');
          out.innerHTML = `<div class="warn-box">${esc(t('ipi_fallback'))}</div>` +
            resultTable([[t('ipi_ip'), r.ip]]);
          return;
        } catch (e2) { /* падаме към грешката по-долу */ }
      }
      showErr(out, 'err_ipi_fail');
    } finally {
      btn.disabled = false;
    }
  });
}