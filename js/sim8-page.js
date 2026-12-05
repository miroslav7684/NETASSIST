/* ============================================================
   NETASSIST - Етап 8 (файл 6 от 6): страница, палитра, схеми, помощ
   ============================================================ */

/* ---------- 4 нови примерни схеми ---------- */
const simTemplate0 = simTemplate;
simTemplate = function (id) {
  if (['isp', 'poe', 'patch', 'wifi8'].indexOf(id) < 0) return simTemplate0(id);
  const st = { devices: [], links: [], nextId: 1 };
  const add = (type, name, x, y) => { const d = simNewDevice(st, type, x, y); if (name) d.name = name; return d; };
  const cable = (a, b, len) => { const r = simLink(st, a.id, b.id, 'cable'); if (r && r.link && len) r.link.len = len; return r; };
  const wifi = (a, b) => simLink(st, a.id, b.id, 'wifi');
  const lan = (r, p, ip, start, end) => {
    r.cfg.ifaces[p] = Object.assign(r.cfg.ifaces[p], { wan: false, ip, mask: '255.255.255.0', dhcp: { on: true, start, end } });
  };

  if (id === 'isp') {
    const isp = add('internet', 'Internet', 70, 250);
    const ont = add('ont', 'ONT1', 215, 250);
    const r = add('router', 'Router1', 375, 250);
    r.cfg.ifaces[0].wan = true; r.cfg.ifaces[0].wanDhcp = true;
    lan(r, 1, '192.168.1.1', '192.168.1.100', '192.168.1.150');
    const sw = add('switch', 'Switch1', 540, 250);
    const pc = add('pc', 'PC1', 710, 130);
    const ap = add('ap', 'AP1', 710, 360);
    const lt = add('laptop', 'Laptop1', 830, 450);
    cable(isp, ont); cable(ont, r); cable(r, sw); cable(sw, pc); cable(sw, ap); wifi(lt, ap);
  } else if (id === 'poe') {
    const r = add('router', 'Router1', 450, 60);
    lan(r, 0, '192.168.1.1', '192.168.1.100', '192.168.1.150');
    const sw = add('poeswitch', 'PoE-Switch1', 450, 175);
    sw.cfg.poeBudget = 30;
    const nvr = add('server', 'NVR', 130, 300);
    nvr.cfg.dhcp = false; nvr.cfg.ip = '192.168.1.10'; nvr.cfg.mask = '255.255.255.0'; nvr.cfg.gw = '192.168.1.1';
    const c1 = add('camera', 'Camera1', 280, 420);
    const c2 = add('camera', 'Camera2', 430, 420);
    const c3 = add('camera', 'Camera3', 580, 420);
    const ph = add('phone', 'Phone1', 730, 340);
    const ap = add('ap', 'AP1', 800, 200);
    ap.cfg.power = 'poe';
    cable(r, sw); cable(sw, nvr); cable(sw, c1); cable(sw, c2); cable(sw, c3); cable(sw, ph); cable(sw, ap);
  } else if (id === 'patch') {
    const r = add('router', 'Router1', 80, 120);
    lan(r, 0, '192.168.1.1', '192.168.1.100', '192.168.1.150');
    const sw = add('switch', 'Switch1', 240, 120);
    const pp = add('patch', 'Patch1', 400, 120);
    const o1 = add('outlet', 'Outlet1', 570, 50);
    const o2 = add('outlet', 'Outlet2', 570, 210);
    const pc1 = add('pc', 'PC1', 790, 50);
    const pc2 = add('pc', 'PC2', 790, 210);
    cable(r, sw, 3); cable(sw, pp, 1); cable(sw, pp, 1); cable(o1, pp, 45); cable(o2, pp, 98); cable(pc1, o1, 3); cable(pc2, o2, 3);
  } else if (id === 'wifi8') {
    const r = add('router', 'Router1', 90, 260);
    lan(r, 0, '192.168.1.1', '192.168.1.100', '192.168.1.150');
    const sw = add('switch', 'Switch1', 230, 260);
    const a1 = add('ap', 'AP1', 330, 140);
    const a2 = add('ap', 'AP2', 330, 390);
    [a1, a2].forEach((a) => { a.cfg.band = '2.4'; a.cfg.channel = 1; });
    const wl = add('wall', 'Wall1', 610, 260);
    wl.cfg.mat = 'concrete'; wl.cfg.rot = 90; wl.cfg.wlen = 420;
    const l1 = add('laptop', 'Laptop1', 470, 140);
    const l2 = add('laptop', 'Laptop2', 740, 390);
    cable(r, sw); cable(sw, a1); cable(sw, a2); wifi(l1, a1); wifi(l2, a2);
  }
  return st;
};

SIM_TEMPLATES.push(
  { id: 'isp', bg: 'От доставчика до компютъра (ONT, NAT)', en: 'From the provider to the computer (ONT, NAT)',
    hintBg: 'Това е като при клиент с оптика: Интернет → ONT → рутер → суич → компютър. Пингни от PC1 към 8.8.8.8 - минава през NAT. После: изключи „NAT“ на рутера, или махни „Регистриран“ на ONT-а, и пингни пак - виж какво казва симулаторът.',
    hintEn: 'This is like a fibre customer: Internet → ONT → router → switch → computer. Ping from PC1 to 8.8.8.8 - it goes through NAT. Then: turn off "NAT" on the router, or untick "Registered" on the ONT, and ping again - see what the simulator says.' },
  { id: 'poe', bg: 'Камери и телефон през PoE суич (бюджет)', en: 'Cameras and a phone on a PoE switch (budget)',
    hintBg: 'PoE суичът има бюджет 30 W, а устройствата искат 38 W (3 камери x 7 W + телефон 4 W + AP 13 W). Последното устройство (AP1) остава без ток. Отвори PoE-Switch1 и вдигни бюджета на 60 W - всичко светва.',
    hintEn: 'The PoE switch has a 30 W budget but the devices need 38 W (3 cameras x 7 W + phone 4 W + AP 13 W). The last device (AP1) gets no power. Open PoE-Switch1 and raise the budget to 60 W - everything powers up.' },
  { id: 'patch', bg: 'Пач панел, розетки и дължина на кабела', en: 'Patch panel, outlets and cable length',
    hintBg: 'Към Outlet2 кабелът в стената е 98 м, а общо с пач кабелите линията е 102 м - над 100 м, затова PC2 няма мрежа. Суичът е вързан с два къси пач кабела към панела (по един за всяка розетка). Натисни кабела Outlet2-Patch1 и го направи 60 м. PC1 (45 м) работи нормално.',
    hintEn: 'The cable in the wall to Outlet2 is 98 m, and with the patch cords the line is 102 m - over 100 m, so PC2 has no network. The switch is wired to the panel with two short patch cords (one per outlet). Click the Outlet2-Patch1 cable and make it 60 m. PC1 (45 m) works normally.' },
  { id: 'wifi8', bg: 'Wi-Fi: стена, разстояние и канали', en: 'Wi-Fi: wall, distance and channels',
    hintBg: 'Две Access Point-а на един и същ канал 1 си пречат. Laptop2 е зад бетонна стена и далече - сигналът е слаб. Мести лаптопите и стената с влачене и гледай dBm на връзките. Пробвай AP2 да е на канал 6 или на 5 GHz.',
    hintEn: 'Two Access Points on the same channel 1 disturb each other. Laptop2 is behind a concrete wall and far away - the signal is weak. Drag the laptops and the wall and watch the dBm on the links. Try AP2 on channel 6 or on 5 GHz.' }
);

/* ---------- Страницата ---------- */
const sim8Groups = [
  { bg: 'Основни', en: 'Basic', types: ['router', 'switch', 'pc', 'laptop', 'server', 'firewall', 'ap', 'printer'] },
  { bg: 'Интернет', en: 'Internet', types: ['internet', 'ont'] },
  { bg: 'PoE и камери', en: 'PoE and cameras', types: ['poeswitch', 'camera', 'phone'] },
  { bg: 'Кабели и стени', en: 'Cabling and walls', types: ['outlet', 'patch', 'wall'] }
];

const renderSim0 = renderSim;
renderSim = function (view) {
  renderSim0(view);

  /* увод */
  const lead = view.querySelector('.lead');
  if (lead) {
    lead.textContent = L(
      'Построй мрежа от доставчик, ONT, рутери, суичове, камери, Access Point-и и компютри, настрой ги и пусни ping. Симулаторът проверява настройките като истинска мрежа (NAT, PoE, дължина на кабела, Wi-Fi сигнал) и ти казва какво не е наред. Нищо не излиза в истинския интернет - това е учебна площадка с примерни стойности.',
      'Build a network from a provider, ONT, routers, switches, cameras, Access Points and computers, configure them and run a ping. The simulator checks the settings like a real network (NAT, PoE, cable length, Wi-Fi signal) and tells you what is wrong. Nothing goes to the real internet - this is a learning playground with example values.');
  }

  /* палитра на групи */
  const pal = view.querySelector('.sim-row .sim-pal');
  if (pal) {
    const btn = (t) => `<button class="sim-add" type="button" data-add="${t}" title="${esc(simTypeName(t))}"><i data-lucide="${SIM_TYPES[t].icon}"></i><span>${esc(simTypeName(t))}</span></button>`;
    pal.classList.add('sim-pal-groups');
    pal.innerHTML = sim8Groups.map((g) => `<div class="sim-grp"><span class="sim-grp-t">${esc(L(g.bg, g.en))}</span><div class="sim-grp-b">${g.types.map(btn).join('')}</div></div>`).join('');
    pal.querySelectorAll('[data-add]').forEach((b) => b.addEventListener('click', () => simAddDevice(b.getAttribute('data-add'))));
    const lbl = pal.parentNode.querySelector('.sim-lbl');
    if (lbl) lbl.textContent = L('Добави:', 'Add:');
  }

  /* легенда */
  const lg = view.querySelector('.sim-legend');
  if (lg) {
    lg.insertAdjacentHTML('beforeend', `
      <span><i class="sim-line-key fiber"></i>${esc(L('оптика', 'fibre'))}</span>
      <span><i class="sim-line-key down"></i>${esc(L('линията не работи', 'line is down'))}</span>
      <span><i class="sim-line-key wifi q-great"></i>${esc(L('Wi-Fi: силен', 'Wi-Fi: strong'))}</span>
      <span><i class="sim-line-key wifi q-weak"></i>${esc(L('Wi-Fi: слаб', 'Wi-Fi: weak'))}</span>
      <span><i class="sim-line-key wifi q-none"></i>${esc(L('Wi-Fi: няма сигнал', 'Wi-Fi: no signal'))}</span>
      <span><i class="sim-bolt-key">⚡</i>${esc(L('захранено по PoE', 'powered by PoE'))}</span>`);
  }

  /* стар текст за ограниченията на симулатора */
  view.querySelectorAll('p.hint').forEach((p) => {
    if (/STP/.test(p.textContent)) {
      p.textContent = L('Важно: това е опростен учебен симулатор с примерни стойности (например 203.0.113.x е адресен блок, предназначен за примери). Истинските мрежи имат още много неща (STP, подинтерфейси, реални загуби в кабела...). Не го ползвай вместо проверка на истинската техника.',
        'Important: this is a simplified learning simulator with example values (for example 203.0.113.x is an address block reserved for examples). Real networks have many more things (STP, sub-interfaces, real cable losses...). Do not use it instead of checking the real equipment.');
    }
  });

  /* нова помощ */
  const help = document.createElement('div');
  help.innerHTML = `
    <h2 class="section-title">${esc(L('Нови неща: интернет, PoE, кабели и Wi-Fi', 'New things: internet, PoE, cables and Wi-Fi'))}</h2>
    <div class="card">
      <details open><summary class="sim-sum">${esc(L('Интернет, ONT и NAT', 'Internet, ONT and NAT'))}</summary>
        <ul class="sim-learn">
          <li><b>${esc(L('Интернет (доставчик)', 'Internet (provider)'))}</b> - ${esc(L('облакът на доставчика. Свързва се само с ONT през оптичен кабел и раздава „публични“ адреси (тук примерни 203.0.113.x).', 'the provider cloud. It connects only to an ONT through an optical cable and hands out "public" addresses (here example 203.0.113.x).'))}</li>
          <li><b>ONT</b> - ${esc(L('кутийката, в която влиза оптиката. Ако не е регистриран при доставчика (сериен номер), нищо не минава през него - често срещан проблем при нов клиент.', 'the box where the fibre enters. If it is not registered with the provider (serial number), nothing passes through it - a common problem for a new customer.'))}</li>
          <li><b>WAN / LAN</b> - ${esc(L('на рутера един порт е WAN (към доставчика, получава публичен адрес), а другите са LAN (към твоята мрежа с адреси като 192.168.1.1).', 'on the router one port is WAN (to the provider, gets a public address) and the others are LAN (to your network with addresses like 192.168.1.1).'))}</li>
          <li><b>NAT</b> - ${esc(L('рутерът заменя домашния адрес на устройството с публичния си адрес, когато пакетът излиза навън, и го връща обратно при отговора. Без NAT интернет не знае как да отговори на 192.168.x.x.', 'the router replaces the device home address with its public address when the packet goes out, and swaps it back for the reply. Without NAT the internet does not know how to answer 192.168.x.x.'))}</li>
          <li>${esc(L('Известни адреси за тест: 8.8.8.8, 1.1.1.1, 9.9.9.9, 208.67.222.222. Всичко друго в „интернет“ е непознато за симулатора.', 'Well-known test addresses: 8.8.8.8, 1.1.1.1, 9.9.9.9, 208.67.222.222. Anything else on the "internet" is unknown to the simulator.'))}</li>
        </ul>
      </details>
      <details><summary class="sim-sum">${esc(L('PoE - ток през мрежовия кабел', 'PoE - power over the network cable'))}</summary>
        <ul class="sim-learn">
          <li>${esc(L('PoE суичът захранва камери (≈7 W), IP телефони (≈4 W) и Access Point-и (≈13 W) през същия кабел, който носи данните - без отделен адаптер.', 'A PoE switch powers cameras (≈7 W), IP phones (≈4 W) and Access Points (≈13 W) through the same cable that carries the data - no separate adapter.'))}</li>
          <li>${esc(L('Суичът има общ „PoE бюджет“ във ватове. Когато устройствата искат повече, последните остават без ток. Изход: по-голям суич/бюджет или външен адаптер.', 'The switch has a total "PoE budget" in watts. When the devices want more, the last ones stay without power. Fix: a bigger switch/budget or an external adapter.'))}</li>
          <li>${esc(L('Стойностите са примерни (истинските зависят от модела, PoE стандарта и дължината на кабела).', 'The values are examples (real ones depend on the model, the PoE standard and the cable length).'))}</li>
        </ul>
      </details>
      <details><summary class="sim-sum">${esc(L('Розетки, пач панел и правилото за 100 метра', 'Outlets, patch panel and the 100 metre rule'))}</summary>
        <ul class="sim-learn">
          <li>${esc(L('Меден мрежови кабел (Cat5e/Cat6) е стабилен до 100 м от активно устройство до активно устройство. Реално: до 90 м кабел в стената + до 10 м пач кабели.', 'A copper network cable (Cat5e/Cat6) is reliable up to 100 m from active device to active device. In practice: up to 90 m of in-wall cable + up to 10 m of patch cords.'))}</li>
          <li>${esc(L('Розетката и пач панелът са пасивни - само прекарват кабела, не усилват сигнала. Дължините се събират през тях. Суичът подновява сигнала и броенето започва отначало.', 'Outlets and patch panels are passive - they only pass the cable through, they do not boost the signal. The lengths add up through them. A switch regenerates the signal and the count starts again.'))}</li>
          <li>${esc(L('Натисни кабел (в режим „Избор“) и промени дължината му. Над 100 м линията пада, над 90 м има предупреждение. Оптиката няма такъв лимит.', 'Click a cable (in "Select" mode) and change its length. Over 100 m the line goes down, over 90 m there is a warning. Fibre has no such limit.'))}</li>
        </ul>
      </details>
      <details><summary class="sim-sum">${esc(L('Wi-Fi: разстояние, стени, честота и канали', 'Wi-Fi: distance, walls, band and channels'))}</summary>
        <ul class="sim-learn">
          <li>${esc(L('Сигналът (dBm) е отрицателно число: по-близо до 0 е по-силен. Над −55 е отличен, до −67 добър, до −75 слаб, до −82 много слаб, под това няма връзка.', 'The signal (dBm) is a negative number: closer to 0 is stronger. Above −55 is great, down to −67 good, down to −75 weak, down to −82 very weak, below that there is no link.'))}</li>
          <li>${esc(L('Всяка стена отслабва сигнала. Бетонът много повече от гипсокартона, а 5 GHz минава по-трудно през стени от 2.4 GHz.', 'Every wall weakens the signal. Concrete much more than drywall, and 5 GHz passes walls worse than 2.4 GHz.'))}</li>
          <li>${esc(L('Два близки Access Point-а на един и същ канал си пречат. В 2.4 GHz не се припокриват само каналите 1, 6 и 11. 5 GHz има повече неприпокриващи се канали.', 'Two close Access Points on the same channel disturb each other. In 2.4 GHz only channels 1, 6 and 11 do not overlap. 5 GHz has more non-overlapping channels.'))}</li>
          <li>${esc(L('Разстоянието се мери по картата: приблизително 1 м на всеки 17 пиксела. Мести устройствата и стените с влачене.', 'Distance is measured on the map: roughly 1 m per 17 pixels. Drag devices and walls to move them.'))}</li>
        </ul>
      </details>
    </div>`;
  while (help.firstChild) view.appendChild(help.firstChild);
  simIcons();
};