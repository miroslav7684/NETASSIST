/* ============================================================
   NETASSIST - Етап 3
   Диагностика (Troubleshooting) и Настройка на устройства
   Ползва помощните функции от tools.js (qs, L, esc)
   ============================================================ */

// S(заглавие BG, описание BG, заглавие EN, описание EN, команда по желание)
const S = (bt, bd, et, ed, cmd) => ({ bt, bd, et, ed, cmd });

/* ---------- Запазване на отметките ---------- */
function loadChecked(key) {
  try {
    const v = JSON.parse(load('na_chk_' + key, '[]'));
    return Array.isArray(v) ? v : [];
  } catch (e) { return []; }
}
function saveChecked(key, arr) { store('na_chk_' + key, JSON.stringify(arr)); }

/* ---------- Списък със стъпки и отметки ---------- */
function renderChecklist(host, key, steps) {
  let checked = loadChecked(key);

  const draw = () => {
    const done = steps.filter((_, i) => checked.includes(i)).length;
    const pct = Math.round((done / steps.length) * 100);

    host.innerHTML = `
      <div class="progress"><div style="width:${pct}%"></div></div>
      <div class="progress-text">${done} / ${steps.length} ${esc(L('стъпки готови', 'steps done'))}</div>
      ${steps.map((s, i) => {
        const isDone = checked.includes(i);
        const id = `chk-${key}-${i}`;
        return `<div class="step ${isDone ? 'done' : ''}">
          <input type="checkbox" id="${id}" data-i="${i}" ${isDone ? 'checked' : ''}>
          <div>
            <div class="num">${esc(L('Стъпка', 'Step'))} ${i + 1}</div>
            <label for="${id}">${esc(L(s.bt, s.et))}</label>
            <p>${esc(L(s.bd, s.ed))}</p>
            ${s.cmd ? `<div class="cmd"><code>${esc(s.cmd)}</code>
              <button class="copy" type="button" data-copy="${esc(s.cmd)}">${esc(L('Копирай', 'Copy'))}</button></div>` : ''}
          </div>
        </div>`;
      }).join('')}
      <div style="margin-top:14px">
        <button class="btn secondary small" id="resetChk" type="button">${esc(L('Започни отначало', 'Start over'))}</button>
      </div>`;

    host.querySelectorAll('input[type="checkbox"]').forEach((cb) => {
      cb.addEventListener('change', () => {
        const i = Number(cb.dataset.i);
        checked = cb.checked ? [...new Set([...checked, i])] : checked.filter((x) => x !== i);
        saveChecked(key, checked);
        draw();
      });
    });

    host.querySelectorAll('.copy').forEach((b) => {
      b.addEventListener('click', () => {
        const text = b.getAttribute('data-copy');
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text).then(() => {
            b.textContent = L('Копирано', 'Copied');
          }).catch(() => {});
        }
      });
    });

    qs('#resetChk', host).addEventListener('click', () => {
      checked = [];
      saveChecked(key, checked);
      draw();
    });
  };

  draw();
}

/* ============================================================
   ДИАГНОСТИКА
   ============================================================ */
const PROBLEMS = [
  {
    id: 'nonet',
    bt: 'Няма интернет изобщо', et: 'No internet at all',
    bd: 'Нито един сайт не се отваря', ed: 'No website opens',
    steps: [
      S('Провери дали е при всички устройства',
        'Опитай телефон или друг компютър в същата мрежа. Ако и те нямат интернет, проблемът е в рутера или при доставчика. Ако само един компютър няма, проблемът е в него.',
        'Check if it affects all devices',
        'Try a phone or another computer on the same network. If they have no internet either, the problem is the router or the provider. If only one computer is affected, the problem is in that computer.'),
      S('Виж лампичките на рутера',
        'Обикновено има лампа за интернет (WAN/Internet). Ако е червена, изключена или мига необичайно, връзката към доставчика има проблем. Запиши как изглеждат лампите, ще ти трябва.',
        'Look at the router lights',
        'There is usually an internet (WAN/Internet) light. If it is red, off or blinking unusually, the connection to the provider has a problem. Note how the lights look, you may need it.'),
      S('Рестартирай рутера',
        'Извади захранването за 30 секунди, включи го отново и изчакай 2-3 минути да се стартира напълно. Това оправя много проблеми.',
        'Restart the router',
        'Unplug the power for 30 seconds, plug it back in and wait 2-3 minutes for a full start. This fixes many problems.'),
      S('Провери кабелите',
        'Всеки кабел трябва да е вкаран до щракване. Опитай и с друг кабел, ако имаш. Проверявай и кабела от стената или от оптичния терминал.',
        'Check the cables',
        'Every cable must click in. Try another cable if you have one. Also check the cable from the wall or from the optical terminal.'),
      S('Виж дали компютърът е получил адрес',
        'Отвори командния ред и пусни командата. Намери реда "IPv4 Address". Ако адресът започва с 169.254, компютърът не е получил адрес от рутера (проблем с DHCP).',
        'See if the computer got an address',
        'Open the command prompt and run the command. Find the "IPv4 Address" line. If it starts with 169.254, the computer did not get an address from the router (DHCP problem).',
        'ipconfig'),
      S('Пингни рутера',
        'Адресът на рутера е "Default Gateway" от предишната стъпка (често 192.168.1.1 или 192.168.0.1). Ако отговаря, връзката до рутера е наред.',
        'Ping the router',
        'The router address is the "Default Gateway" from the previous step (often 192.168.1.1 or 192.168.0.1). If it replies, the connection to the router is fine.',
        'ping 192.168.1.1'),
      S('Пингни интернет',
        'Ако това отговаря, а сайтовете не се отварят, проблемът е в DNS (виж "Само един сайт не се отваря"). Ако не отговаря, проблемът е във връзката към доставчика.',
        'Ping the internet',
        'If this replies but websites do not open, the problem is DNS (see "Only one website does not open"). If it does not reply, the problem is the connection to the provider.',
        'ping 8.8.8.8')
    ],
    escalate: true
  },
  {
    id: 'slow',
    bt: 'Бавен интернет', et: 'Slow internet',
    bd: 'Свързва, но тегли и зарежда бавно', ed: 'Connects, but loads slowly',
    steps: [
      S('Тествай с кабел',
        'Свържи компютъра директно към рутера с кабел. Ако по кабел е бързо, а по Wi-Fi е бавно, проблемът е в Wi-Fi.',
        'Test with a cable',
        'Connect the computer directly to the router with a cable. If it is fast by cable but slow over Wi-Fi, the problem is the Wi-Fi.'),
      S('Провери кой друг ползва връзката',
        'Актуализации, облачни архиви, стрийминг или игри на други устройства могат да заемат цялата скорост. Във Windows натисни Ctrl+Shift+Esc и виж колоната Network.',
        'Check who else is using the connection',
        'Updates, cloud backups, streaming or games on other devices can use all the speed. In Windows press Ctrl+Shift+Esc and look at the Network column.'),
      S('Рестартирай рутера',
        'Така се изчистват задръстени връзки и временни грешки.',
        'Restart the router',
        'This clears stuck connections and temporary errors.'),
      S('Провери стабилността на връзката',
        'Пусни 20 пинга. Ако стойностите скачат много или има изгубени пакети ("Lost" над 0), връзката е нестабилна.',
        'Check the connection stability',
        'Run 20 pings. If the values jump a lot or packets are lost ("Lost" above 0), the connection is unstable.',
        'ping -n 20 8.8.8.8'),
      S('Смени честотата на Wi-Fi',
        '5 GHz е по-бърза, но стига по-близо. 2.4 GHz стига по-далеч, но е по-бавна и по-претоварена от съседи.',
        'Change the Wi-Fi band',
        '5 GHz is faster but covers a shorter distance. 2.4 GHz reaches farther but is slower and more crowded by neighbors.'),
      S('Направи тест на скоростта',
        'Използвай сайт за тест на скоростта (по възможност през кабел) и сравни с пакета, който плаща клиентът. Запиши резултата за доставчика.',
        'Run a speed test',
        'Use a speed test website (preferably over cable) and compare with the plan the customer pays for. Note the result for the provider.')
    ],
    escalate: true
  },
  {
    id: 'wifi',
    bt: 'Wi-Fi се къса или е слаб', et: 'Wi-Fi drops or is weak',
    bd: 'Връзката пада или сигналът е слаб', ed: 'The connection drops or the signal is weak',
    steps: [
      S('Приближи се до рутера',
        'Опитай на 2-3 метра. Ако там е добре, проблемът е в разстоянието или в препятствията.',
        'Move closer to the router',
        'Try 2-3 meters away. If it is fine there, the problem is the distance or obstacles.'),
      S('Махни препятствията',
        'Бетонни стени, огледала, аквариуми и метални шкафове отслабват сигнала. Рутерът да е на високо и по възможност в средата на жилището.',
        'Remove obstacles',
        'Concrete walls, mirrors, aquariums and metal cabinets weaken the signal. Keep the router high and, if possible, in the middle of the home.'),
      S('Смени честотата',
        'Опитай 5 GHz близо до рутера и 2.4 GHz отдалеч.',
        'Change the band',
        'Try 5 GHz near the router and 2.4 GHz far away.'),
      S('Смени канала',
        'В блокове има много мрежи. Опитай автоматичен канал или на 2.4 GHz канали 1, 6 или 11, които не си пречат.',
        'Change the channel',
        'In apartment buildings there are many networks. Try automatic channel, or on 2.4 GHz channels 1, 6 or 11, which do not overlap.'),
      S('Забрави и свържи наново мрежата',
        'На устройството избери "Forget network" и се свържи отново с парола.',
        'Forget and reconnect to the network',
        'On the device choose "Forget network" and connect again with the password.'),
      S('Обнови софтуера',
        'Обнови драйвера на Wi-Fi картата на компютъра и фърмуера на рутера.',
        'Update the software',
        'Update the computer Wi-Fi card driver and the router firmware.'),
      S('Помисли за втора точка',
        'Ако жилището е голямо, един Access Point с кабел към рутера решава проблема (виж "Настройка на устройства").',
        'Consider a second access point',
        'If the home is large, an Access Point wired to the router solves the problem (see "Device Setup").')
    ],
    escalate: false
  },
  {
    id: 'onesite',
    bt: 'Само един сайт не се отваря', et: 'Only one website does not open',
    bd: 'Другите сайтове работят нормално', ed: 'Other sites work normally',
    steps: [
      S('Опитай друг браузър',
        'Отвори сайта в друг браузър или в частен прозорец (Ctrl+Shift+N).',
        'Try another browser',
        'Open the site in another browser or in a private window (Ctrl+Shift+N).'),
      S('Опитай през мобилни данни',
        'Изключи Wi-Fi на телефона и отвори сайта. Ако там работи, проблемът е в мрежата или компютъра. Ако не работи и там, сайтът е недостъпен за всички.',
        'Try over mobile data',
        'Turn off Wi-Fi on the phone and open the site. If it works there, the problem is in the network or the computer. If it does not work there either, the site is down for everyone.'),
      S('Провери DNS',
        'Ползвай инструмента DNS Lookup в този сайт (Мрежови инструменти) или командата. Ако не връща адрес, има DNS проблем.',
        'Check DNS',
        'Use the DNS Lookup tool on this site (Network Tools) or the command. If it returns no address, there is a DNS problem.',
        'nslookup google.com'),
      S('Изчисти DNS кеша',
        'Компютърът помни стари адреси на сайтове. Изчистването принуждава да ги потърси наново.',
        'Clear the DNS cache',
        'The computer remembers old website addresses. Clearing forces it to look them up again.',
        'ipconfig /flushdns'),
      S('Провери датата и часа',
        'Грешна дата или час на компютъра чупи защитените (https) връзки и сайтът излиза с предупреждение.',
        'Check the date and time',
        'A wrong date or time on the computer breaks secure (https) connections and the site shows a warning.'),
      S('Изключи VPN, прокси или антивирус за момент',
        'Те понякога блокират отделни сайтове. Ако помогне, провери настройките им.',
        'Turn off VPN, proxy or antivirus for a moment',
        'They sometimes block individual sites. If it helps, check their settings.'),
      S('Смени DNS сървъра',
        'В настройките на мрежовата карта задай DNS 1.1.1.1 и 8.8.8.8 и опитай пак.',
        'Change the DNS server',
        'In the network adapter settings set DNS to 1.1.1.1 and 8.8.8.8 and try again.')
    ],
    escalate: false
  },
  {
    id: 'lan',
    bt: 'Не виждам устройство в мрежата', et: 'Cannot reach a device on the network',
    bd: 'Принтер, камера или друг компютър не отговаря', ed: 'Printer, camera or another computer does not respond',
    steps: [
      S('Включено ли е и свързано ли е?',
        'Провери захранването, лампичките и кабела или Wi-Fi връзката на устройството.',
        'Is it on and connected?',
        'Check the power, the lights and the cable or Wi-Fi connection of the device.'),
      S('Намери адреса му',
        'Влез в рутера и виж списъка с устройства (често "DHCP clients" или "Connected devices"). Много принтери могат да отпечатат страница с мрежовите си настройки.',
        'Find its address',
        'Log in to the router and look at the device list (often "DHCP clients" or "Connected devices"). Many printers can print a page with their network settings.'),
      S('Пингни адреса му',
        'Замени адреса с този на устройството. Ако отговаря, мрежата е наред. Някои устройства блокират ping, затова липсата на отговор не е сто процента доказателство.',
        'Ping its address',
        'Replace the address with the one of the device. If it replies, the network is fine. Some devices block ping, so no reply is not a one hundred percent proof.',
        'ping 192.168.1.50'),
      S('Провери дали са в една мрежа',
        'Първите три числа на адресите трябва да съвпадат (например 192.168.1.x и 192.168.1.y). Ако са различни, устройствата са в различни мрежи.',
        'Check if they are in the same network',
        'The first three numbers of the addresses must match (for example 192.168.1.x and 192.168.1.y). If they differ, the devices are in different networks.'),
      S('Провери за конфликт на адреси',
        'Ако две устройства имат един и същ адрес, и двете се държат странно. Реши като зададеш на едното друг адрес или резервираш адрес в рутера.',
        'Check for an address conflict',
        'If two devices have the same address, both behave strangely. Fix it by giving one of them another address or reserving an address in the router.'),
      S('Провери гост мрежата и изолацията',
        'Гост Wi-Fi мрежите и опцията "AP/Client isolation" не позволяват на устройствата да се виждат помежду си.',
        'Check the guest network and isolation',
        'Guest Wi-Fi networks and the "AP/Client isolation" option do not allow devices to see each other.'),
      S('Провери защитната стена',
        'Защитната стена на компютъра може да блокира връзката. Опитай за момент без нея, за да разбереш.',
        'Check the firewall',
        'The computer firewall may block the connection. Try without it for a moment to find out.')
    ],
    escalate: false
  }
];

const ESCALATE = {
  bt: 'Ако не помогна: какво да кажеш на доставчика',
  et: 'If it did not help: what to tell the provider',
  items: [
    ['От кога няма проблем или от кога е бавно.', 'Since when the problem exists or since when it is slow.'],
    ['Какви са лампичките на рутера (кои светят, кои мигат, какъв цвят).', 'What the router lights look like (which are on, which blink, what color).'],
    ['Засегнати ли са всички устройства или само едно.', 'Whether all devices are affected or only one.'],
    ['Резултат от ping към рутера и към 8.8.8.8.', 'The result of ping to the router and to 8.8.8.8.'],
    ['Адресът от ipconfig (особено ако започва с 169.254).', 'The address from ipconfig (especially if it starts with 169.254).'],
    ['Резултат от тест на скоростта, ако проблемът е бавен интернет.', 'The speed test result if the problem is slow internet.']
  ]
};

const COMMANDS = [
  ['ipconfig /all', 'ifconfig  /  ip a',
    'Показва адреса на компютъра, на рутера (gateway) и DNS сървърите.',
    'Shows the computer address, the router (gateway) and the DNS servers.'],
  ['ping 8.8.8.8', 'ping -c 4 8.8.8.8',
    'Проверява дали има връзка и колко бърза е тя.',
    'Checks if there is a connection and how fast it is.'],
  ['tracert google.com', 'traceroute google.com',
    'Показва през кои "спирки" минава връзката. Помага да се види къде спира.',
    'Shows which "stops" the connection passes through. Helps see where it stops.'],
  ['nslookup google.com', 'dig google.com',
    'Превежда име на сайт в IP адрес (проверка на DNS).',
    'Translates a website name into an IP address (DNS check).'],
  ['ipconfig /flushdns', 'sudo dscacheutil -flushcache  (macOS)',
    'Изчиства запомнените адреси на сайтове.',
    'Clears the remembered website addresses.'],
  ['ipconfig /release  и  ipconfig /renew', 'sudo dhclient -r  и  sudo dhclient  (Linux)',
    'Връща адреса и иска нов от рутера.',
    'Releases the address and asks the router for a new one.'],
  ['arp -a', 'arp -a',
    'Показва кои IP адреси на кои MAC адреси отговарят в мрежата.',
    'Shows which IP addresses match which MAC addresses on the network.'],
  ['netstat -an', 'netstat -an',
    'Показва отворените връзки и портове на компютъра.',
    'Shows the open connections and ports of the computer.']
];

const LADDER = [
  ['ping 127.0.0.1',
    'Мрежовият софтуер на компютъра е наред.', 'The network software of the computer is fine.',
    'Проблем в самия компютър (драйвер, мрежови настройки).', 'Problem in the computer itself (driver, network settings).'],
  ['ping (адреса на рутера)',
    'Връзката до рутера е наред.', 'The connection to the router is fine.',
    'Кабел, Wi-Fi или грешен адрес на рутера.', 'Cable, Wi-Fi or a wrong router address.'],
  ['ping 8.8.8.8',
    'Интернет връзката работи.', 'The internet connection works.',
    'Проблем при доставчика или на входния (WAN) порт на рутера.', 'Problem at the provider or on the WAN port of the router.'],
  ['ping google.com',
    'DNS работи, всичко е наред.', 'DNS works, everything is fine.',
    'DNS проблем. Смени DNS на 1.1.1.1 или 8.8.8.8.', 'DNS problem. Change DNS to 1.1.1.1 or 8.8.8.8.']
];

let troubleTab = 'problems';
let activeProblem = null;

function renderTrouble(view) {
  const tabs = [
    ['problems', L('Проблеми', 'Problems')],
    ['ladder',   L('Къде е проблемът?', 'Where is the problem?')],
    ['commands', L('Команди', 'Commands')]
  ];

  view.innerHTML = `
    <p class="lead">${esc(L(
      'Избери проблем и мини през стъпките една по една. Отбелязвай изпълнените. Започни от най-лесното.',
      'Pick a problem and go through the steps one by one. Check off the ones you did. Start with the easiest.'))}</p>
    <div class="tabs">
      ${tabs.map((x) => `<button class="tab ${x[0] === troubleTab ? 'active' : ''}" data-tab="${x[0]}">${esc(x[1])}</button>`).join('')}
    </div>
    <div id="guideBody"></div>`;

  view.querySelectorAll('.tab').forEach((b) => {
    b.addEventListener('click', () => {
      troubleTab = b.dataset.tab;
      renderTrouble(view);
    });
  });

  const body = qs('#guideBody');
  if (troubleTab === 'problems') drawProblems(body);
  else if (troubleTab === 'ladder') drawLadder(body);
  else drawCommands(body);
}

function drawProblems(body) {
  if (!activeProblem) {
    body.innerHTML = `<div class="pick-grid">
      ${PROBLEMS.map((p) => `<button class="pick" data-id="${p.id}">
        <strong>${esc(L(p.bt, p.et))}</strong><span>${esc(L(p.bd, p.ed))}</span></button>`).join('')}
    </div>`;
    body.querySelectorAll('.pick').forEach((b) => {
      b.addEventListener('click', () => { activeProblem = b.dataset.id; drawProblems(body); });
    });
    return;
  }

  const p = PROBLEMS.find((x) => x.id === activeProblem);
  body.innerHTML = `
    <div class="card">
      <div class="guide-head">
        <h2>${esc(L(p.bt, p.et))}</h2>
        <button class="btn secondary small" id="backBtn" type="button">${esc(L('← Всички проблеми', '← All problems'))}</button>
      </div>
      <div id="checklist"></div>
      ${p.escalate ? `<div class="note-box">
        <strong>${esc(L(ESCALATE.bt, ESCALATE.et))}</strong>
        <ul style="margin:8px 0 0 18px">
          ${ESCALATE.items.map((i) => `<li>${esc(L(i[0], i[1]))}</li>`).join('')}
        </ul></div>` : ''}
    </div>`;

  qs('#backBtn').addEventListener('click', () => { activeProblem = null; drawProblems(body); });
  renderChecklist(qs('#checklist'), 'trouble-' + p.id, p.steps);
}

function drawLadder(body) {
  body.innerHTML = `
    <div class="card">
      <h2>${esc(L('Стълбата с ping: къде е проблемът', 'The ping ladder: where is the problem'))}</h2>
      <p class="lead" style="margin-bottom:0">${esc(L(
        'Тествай отгоре надолу. Първият тест, който не мине, показва къде да търсиш проблема.',
        'Test from top to bottom. The first test that fails shows where to look for the problem.'))}</p>
      <div class="table-wrap"><table class="data-table">
        <thead><tr>
          <th>#</th>
          <th>${esc(L('Команда', 'Command'))}</th>
          <th>${esc(L('Ако отговаря', 'If it replies'))}</th>
          <th>${esc(L('Ако не отговаря', 'If it does not reply'))}</th>
        </tr></thead>
        <tbody>${LADDER.map((r, i) => `<tr>
          <td>${i + 1}</td>
          <td class="mono-cell">${esc(r[0])}</td>
          <td>${esc(L(r[1], r[2]))}</td>
          <td>${esc(L(r[3], r[4]))}</td>
        </tr>`).join('')}</tbody>
      </table></div>
      <div class="warn-box">${esc(L(
        'Внимание: някои устройства нарочно не отговарят на ping. Липсата на отговор от рутера или от интернет обаче почти винаги е истински сигнал за проблем.',
        'Note: some devices intentionally do not reply to ping. No reply from the router or the internet, however, is almost always a real sign of a problem.'))}</div>
    </div>`;
}

function drawCommands(body) {
  body.innerHTML = `
    <div class="card">
      <h2>${esc(L('Полезни команди', 'Useful commands'))}</h2>
      <p class="lead" style="margin-bottom:0">${esc(L(
        'Във Windows отвори "Командния ред" (Win+R, напиши cmd, Enter). На Mac и Linux ползвай Терминал.',
        'In Windows open "Command Prompt" (Win+R, type cmd, Enter). On Mac and Linux use Terminal.'))}</p>
      <div class="table-wrap"><table class="data-table">
        <thead><tr>
          <th>Windows</th><th>Mac / Linux</th><th>${esc(L('Какво прави', 'What it does'))}</th>
        </tr></thead>
        <tbody>${COMMANDS.map((c) => `<tr>
          <td class="mono-cell">${esc(c[0])}</td>
          <td class="mono-cell">${esc(c[1])}</td>
          <td>${esc(L(c[2], c[3]))}</td>
        </tr>`).join('')}</tbody>
      </table></div>
    </div>`;
}

/* ============================================================
   НАСТРОЙКА НА УСТРОЙСТВА
   ============================================================ */
const DEVICES = [
  {
    id: 'router',
    bt: 'Wi-Fi рутер', et: 'Wi-Fi router',
    steps: [
      S('Свържи рутера',
        'Кабелът от доставчика (стена или оптичен терминал) отива в порта WAN или Internet. Компютърът се свързва към LAN порт с кабел или по Wi-Fi.',
        'Connect the router',
        'The cable from the provider (wall or optical terminal) goes into the WAN or Internet port. The computer connects to a LAN port by cable or over Wi-Fi.'),
      S('Намери данните на стикера',
        'Отдолу на рутера има стикер с адрес за управление, потребител, парола и често име и парола на Wi-Fi.',
        'Find the data on the sticker',
        'On the bottom of the router there is a sticker with the management address, user, password and often the Wi-Fi name and password.'),
      S('Отвори адреса в браузъра',
        'Напиши адреса от стикера в адресната лента. Най-често е един от тези (примерът е само за ориентир).',
        'Open the address in the browser',
        'Type the address from the sticker in the address bar. It is most often one of these (the example is only a guide).',
        'http://192.168.1.1'),
      S('Смени паролата на администратора',
        'Фабричната парола е позната и често е една и съща за много устройства. Задай дълга и уникална.',
        'Change the administrator password',
        'The factory password is well known and is often the same for many devices. Set a long and unique one.'),
      S('Задай типа на интернет връзката',
        'Зависи от доставчика: автоматично (DHCP), PPPoE (с потребител и парола) или статичен адрес. Питай доставчика коя е вярната, не гадай.',
        'Set the internet connection type',
        'It depends on the provider: automatic (DHCP), PPPoE (with user and password) or a static address. Ask the provider which one is correct, do not guess.'),
      S('Настрой Wi-Fi',
        'Задай име на мрежата, защита WPA2 или WPA3 и парола поне 12 знака. Изключи WPS, ако не ти трябва.',
        'Set up Wi-Fi',
        'Set a network name, WPA2 or WPA3 security and a password of at least 12 characters. Turn off WPS if you do not need it.'),
      S('Обнови фърмуера',
        'В менюто за система или администрация провери за нова версия. Обновленията затварят пробиви в сигурността.',
        'Update the firmware',
        'In the system or administration menu check for a new version. Updates close security holes.'),
      S('Запази и тествай',
        'Запази настройките, свържи едно устройство по Wi-Fi и отвори сайт. Ако не тръгне, виж раздела Диагностика.',
        'Save and test',
        'Save the settings, connect one device over Wi-Fi and open a website. If it does not work, see the Troubleshooting section.')
    ]
  },
  {
    id: 'staticip',
    bt: 'Статичен IP на Windows', et: 'Static IP on Windows',
    steps: [
      S('Избери свободен адрес',
        'Адресът трябва да е в същата мрежа като рутера, но да не се раздава автоматично и да не е зает. Пример при рутер 192.168.1.1: адрес 192.168.1.200. Помощ ще намериш в IP Calculator.',
        'Pick a free address',
        'The address must be in the same network as the router, but not handed out automatically and not taken. Example with router 192.168.1.1: address 192.168.1.200. You can get help from the IP Calculator.'),
      S('Отвори мрежовите връзки',
        'Натисни Win+R, напиши командата и Enter.',
        'Open the network connections',
        'Press Win+R, type the command and press Enter.',
        'ncpa.cpl'),
      S('Отвори свойствата на IPv4',
        'Десен бутон на твоята връзка (Wi-Fi или Ethernet) → Properties → Internet Protocol Version 4 (TCP/IPv4) → Properties.',
        'Open the IPv4 properties',
        'Right click your connection (Wi-Fi or Ethernet) → Properties → Internet Protocol Version 4 (TCP/IPv4) → Properties.'),
      S('Попълни данните',
        'Избери "Use the following IP address". IP: 192.168.1.200. Subnet mask: 255.255.255.0. Default gateway: адресът на рутера. DNS: 1.1.1.1 и 8.8.8.8.',
        'Fill in the data',
        'Choose "Use the following IP address". IP: 192.168.1.200. Subnet mask: 255.255.255.0. Default gateway: the router address. DNS: 1.1.1.1 and 8.8.8.8.'),
      S('Тествай',
        'Пингни рутера, после интернет. Ако не работи, върни настройките на автоматични.',
        'Test',
        'Ping the router, then the internet. If it does not work, set the settings back to automatic.',
        'ping 192.168.1.1')
    ]
  },
  {
    id: 'printer',
    bt: 'Мрежов принтер', et: 'Network printer',
    steps: [
      S('Свържи принтера към мрежата',
        'С мрежов кабел към рутера или през Wi-Fi от менюто на принтера.',
        'Connect the printer to the network',
        'With a network cable to the router or over Wi-Fi from the printer menu.'),
      S('Намери IP адреса му',
        'От менюто на принтера отпечатай "Network configuration page" или виж адреса в списъка на рутера.',
        'Find its IP address',
        'From the printer menu print the "Network configuration page" or find the address in the router list.'),
      S('Фиксирай адреса',
        'Препоръчително е да резервираш адреса в рутера (DHCP reservation) или да зададеш статичен, за да не се променя.',
        'Fix the address',
        'It is recommended to reserve the address in the router (DHCP reservation) or set a static one so it does not change.'),
      S('Добави принтера в Windows',
        'Settings → Printers & scanners → Add device → "Add manually" → "Add a printer using an IP address or hostname" и въведи адреса.',
        'Add the printer in Windows',
        'Settings → Printers & scanners → Add device → "Add manually" → "Add a printer using an IP address or hostname" and enter the address.'),
      S('Инсталирай драйвера',
        'Свали го от сайта на производителя за точния модел.',
        'Install the driver',
        'Download it from the manufacturer website for the exact model.'),
      S('Отпечатай пробна страница',
        'Ако не печата, пингни адреса на принтера.',
        'Print a test page',
        'If it does not print, ping the printer address.',
        'ping 192.168.1.50')
    ]
  },
  {
    id: 'camera',
    bt: 'IP камера', et: 'IP camera',
    steps: [
      S('Свържи камерата',
        'С кабел (по възможност през PoE суич) или през Wi-Fi според модела.',
        'Connect the camera',
        'By cable (preferably through a PoE switch) or over Wi-Fi depending on the model.'),
      S('Намери адреса ѝ',
        'От приложението на производителя или от списъка с устройства в рутера.',
        'Find its address',
        'From the manufacturer app or from the device list in the router.'),
      S('Влез в камерата',
        'Отвори адреса в браузър и влез с данните от кутията или ръководството.',
        'Log in to the camera',
        'Open the address in a browser and log in with the data from the box or manual.'),
      S('Веднага смени паролата',
        'Камери с фабрична парола често се компрометират. Задай дълга и уникална парола.',
        'Change the password immediately',
        'Cameras with a factory password are often compromised. Set a long and unique password.'),
      S('Фиксирай адреса',
        'Резервирай адреса в рутера или задай статичен, за да не се губи записът.',
        'Fix the address',
        'Reserve the address in the router or set a static one so the recording is not lost.'),
      S('Обнови фърмуера',
        'Старите версии имат известни пробиви.',
        'Update the firmware',
        'Old versions have known security holes.'),
      S('Не отваряй камерата директно към интернет',
        'Избягвай пренасочване на портове (port forwarding). По-безопасно е да ползваш VPN или облачното приложение на производителя.',
        'Do not expose the camera directly to the internet',
        'Avoid port forwarding. It is safer to use a VPN or the cloud app of the manufacturer.')
    ]
  },
  {
    id: 'ap',
    bt: 'Access Point (разширяване на Wi-Fi)', et: 'Access Point (extend Wi-Fi)',
    steps: [
      S('Свържи с кабел',
        'Кабел от LAN порт на рутера (или суич) към порта на Access Point. Не ползвай WAN порта на рутера.',
        'Connect with a cable',
        'A cable from a LAN port of the router (or switch) to the Access Point port. Do not use the WAN port of the router.'),
      S('Дай му адрес в мрежата',
        'Задай му статичен адрес в същата мрежа, извън диапазона, който рутерът раздава (например 192.168.1.2). Ако е обикновен рутер, ползван като AP, изключи DHCP сървъра му.',
        'Give it an address in the network',
        'Set a static address in the same network, outside the range the router hands out (for example 192.168.1.2). If it is a regular router used as an AP, turn off its DHCP server.'),
      S('Настрой Wi-Fi',
        'Ако искаш устройствата да минават сами от точка на точка, задай същото име, защита и парола като на основния рутер.',
        'Set up Wi-Fi',
        'If you want devices to switch automatically between points, use the same name, security and password as on the main router.'),
      S('Различни канали',
        'На 2.4 GHz избери различни канали за двете точки (например 1 и 11), за да не си пречат.',
        'Different channels',
        'On 2.4 GHz choose different channels for the two points (for example 1 and 11) so they do not interfere.'),
      S('Постави го правилно',
        'На високо, по-централно и далеч от метал и дебели стени. Не го слагай в самия край на покритието на рутера.',
        'Place it properly',
        'High up, more central and away from metal and thick walls. Do not place it at the very edge of the router coverage.'),
      S('Тествай на различни места',
        'Разходи се с телефон и виж къде сигналът е слаб.',
        'Test in different places',
        'Walk around with a phone and see where the signal is weak.')
    ]
  },
  {
    id: 'cisco',
    bt: 'Cisco суич/рутер (основна настройка)', et: 'Cisco switch/router (basic setup)',
    steps: [
      S('Свържи се с конзолен кабел',
        'Свържи компютъра към конзолния порт и отвори терминална програма (например PuTTY). Скорост 9600 бода.',
        'Connect with a console cable',
        'Connect the computer to the console port and open a terminal program (for example PuTTY). Speed 9600 baud.'),
      S('Влез в режим на конфигурация',
        'Въвеждай командите една по една. "enable" дава привилегии, "configure terminal" отваря конфигурацията.',
        'Enter configuration mode',
        'Enter the commands one by one. "enable" gives privileges, "configure terminal" opens the configuration.',
        'enable\nconfigure terminal'),
      S('Задай име на устройството',
        'Името помага да го разпознаваш в голяма мрежа.',
        'Set the device name',
        'The name helps you recognize it in a large network.',
        'hostname SW1'),
      S('Задай парола за привилегирован режим',
        'Замени ПАРОЛА със своя. Командата "secret" я пази криптирана.',
        'Set a privileged mode password',
        'Replace PASSWORD with your own. The "secret" command stores it encrypted.',
        'enable secret ПАРОЛА'),
      S('Задай адрес за управление (суич)',
        'Адресът позволява да се свързваш към суича през мрежата. Примерът е само за ориентир.',
        'Set a management address (switch)',
        'The address lets you connect to the switch over the network. The example is only a guide.',
        'interface vlan 1\nip address 192.168.1.2 255.255.255.0\nno shutdown\nexit'),
      S('Запази настройките',
        'Без запазване всичко се губи при рестарт.',
        'Save the settings',
        'Without saving, everything is lost on restart.',
        'end\ncopy running-config startup-config')
    ]
  }
];

let activeDevice = 'router';

function renderSetup(view) {
  view.innerHTML = `
    <p class="lead">${esc(L(
      'Наръчници стъпка по стъпка. Точните менюта се различават според модела, затова гледай и ръководството на устройството.',
      'Step-by-step guides. The exact menus differ by model, so also check the device manual.'))}</p>
    <div class="tabs">
      ${DEVICES.map((d) => `<button class="tab ${d.id === activeDevice ? 'active' : ''}" data-dev="${d.id}">${esc(L(d.bt, d.et))}</button>`).join('')}
    </div>
    <div id="guideBody"></div>`;

  view.querySelectorAll('.tab').forEach((b) => {
    b.addEventListener('click', () => {
      activeDevice = b.dataset.dev;
      renderSetup(view);
    });
  });

  const d = DEVICES.find((x) => x.id === activeDevice);
  qs('#guideBody').innerHTML = `
    <div class="card">
      <div class="guide-head"><h2>${esc(L(d.bt, d.et))}</h2></div>
      <div id="checklist"></div>
      ${d.id === 'cisco' ? `<div class="warn-box">${esc(L(
        'Командите са за устройства с Cisco IOS. Различните модели и версии може да се различават, затова проверявай ръководството. По-безопасно е първо да тренираш в Мрежовия симулатор (идва в по-късен етап).',
        'The commands are for Cisco IOS devices. Models and versions may differ, so check the manual. It is safer to practice first in the Network Simulator (coming in a later stage).'))}</div>` : ''}
    </div>`;

  renderChecklist(qs('#checklist'), 'setup-' + d.id, d.steps);
}