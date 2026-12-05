/* ============================================================
   NETASSIST - Етап 8 (файл 3 от 6): маршрути, NAT, ping, обяснения
   и автоматична проверка за новите неща
   ============================================================ */

/* ---------- Маршрутизиране: стандартен маршрут през WAN ---------- */
simRouteL3 = function (N, d, dst) {
  const ifs = [];
  for (let p = 0; p < simPortCount(d.type); p++) {
    const e = N.eff.get(simKey(d.id, p));
    if (e && e.ip !== null) ifs.push({ p, e, linked: simLinksAt(N.S, d.id, p).length > 0 });
  }
  for (const f of ifs) if (f.e.ip === dst) return { local: true, port: f.p };
  let best = null;
  for (const f of ifs) {
    if (f.linked && simSameNet(dst, f.e.ip, f.e.mask)) {
      const pr = simPrefix(f.e.mask);
      if (!best || pr > best.prefix) best = { port: f.p, nextHop: dst, kind: 'connected', prefix: pr };
    }
  }
  let badVia = null;
  for (const r of d.cfg.routes) {
    const net = simIp(r.net), m = simMask(r.mask), via = simIp(r.via);
    if (net === null || m === null || via === null) continue;
    if (!simSameNet(dst, net, m)) continue;
    const out = ifs.find((f) => f.linked && simSameNet(via, f.e.ip, f.e.mask));
    if (!out) { badVia = r.via; continue; }
    const pr = simPrefix(m);
    if (!best || pr > best.prefix) best = { port: out.p, nextHop: via, kind: 'route', prefix: pr, net, mask: m };
  }
  if (best) return best;
  for (const f of ifs) {
    if (f.linked && f.e.wan && f.e.gw !== null && f.e.gw !== undefined) return { port: f.p, nextHop: f.e.gw, kind: 'wan', prefix: 0 };
  }
  return { err: 'noroute', badVia };
};

// Доставчикът (облакът "Интернет"): знае само клиентите си с публични адреси
function sim8RouteIsp(N, d, dst) {
  if (sim8IsPrivate(dst)) return { err: 'private' };
  for (let p = 0; p < simPortCount(d.type); p++) {
    const reach = N.reach.get(simKey(d.id, p));
    if (!reach) continue;
    let hit = false;
    reach.forEach((ep, k) => { const f = N.eff.get(k); if (f && f.ip === dst) hit = true; });
    if (hit) return { port: p, nextHop: dst, kind: 'direct' };
  }
  return { err: 'ispnoroute' };
}

/* ---------- Какво физически спира връзката (без захранване, ONT, дълъг кабел) ---------- */
function sim8PowerWhy(S, d) {
  const p = S.power.get(d.id);
  return p ? p.reason : 'nolink';
}

function sim8PathBlocker(S, path) {
  for (const s of path) {
    const dn = S.down.get(s.l.id);
    if (dn) return { code: 'linkdown', reason: dn, a: S.devs.get(s.l.a).name, b: S.devs.get(s.l.b).name };
    if (S.off.has(s.far.id)) return { code: 'nopower', name: s.far.name, why: sim8PowerWhy(S, s.far) };
    if (simRole(s.far) === 'ont' && !s.far.cfg.registered) return { code: 'ontreg', name: s.far.name };
  }
  return null;
}

function sim8Blocker(N, cur, port, nextHop) {
  const S = N.S;
  let target = null;
  N.eff.forEach((e, k) => { if (!target && e.ip === nextHop) target = S.devs.get(Number(k.split(':')[0])); });
  if (!target || target.id === cur.id) return null;
  const seen = new Set([cur.id + ':' + port]);
  const q = [{ id: cur.id, port, path: [] }];
  while (q.length) {
    const it = q.shift();
    for (const l of simLinksAt(S, it.id, it.port)) {
      const near = l.a === it.id && l.ap === it.port;
      const fid = near ? l.b : l.a, fp = near ? l.bp : l.ap;
      const far = S.devs.get(fid);
      const path = it.path.concat({ l, far });
      if (fid === target.id) return sim8PathBlocker(S, path);
      const sk = fid + ':' + fp;
      if (seen.has(sk)) continue;
      seen.add(sk);
      const role = simRole(far);
      let exits = [];
      if (role === 'sw') exits = far.cfg.ports.map((_, o) => o).filter((o) => o !== fp);
      else if (role === 'ap') exits = [fp === 0 ? 1 : 0];
      else if (role === 'ont' || role === 'pt') exits = [fp ^ 1];
      exits.forEach((o) => q.push({ id: fid, port: o, path }));
    }
  }
  return null;
}

/* ---------- Обяснения за новите грешки ---------- */
function sim8PowerFix(reason) {
  if (reason === 'nopoe') return [L('Свържи го към порт на PoE суич, или в настройките му избери „Външно захранване“ (адаптер).', 'Connect it to a port of a PoE switch, or in its settings choose "External power" (adapter).')];
  if (reason === 'poeoff') return [L('Отвори PoE суича и включи PoE на порта, към който е свързано.', 'Open the PoE switch and turn PoE on for the port it is connected to.')];
  if (reason === 'budget') return [L('Отвори PoE суича и увеличи „PoE бюджет“, или махни/прехвърли друго PoE устройство на адаптер.', 'Open the PoE switch and raise the "PoE budget", or remove another PoE device / move it to an adapter.')];
  if (reason === 'cable') return [L('Кабелът до суича е твърде дълъг (над 100 м) - скъси го или сложи суич по-близо.', 'The cable to the switch is too long (over 100 m) - shorten it or put a switch closer.')];
  return [L('Свържи го с кабел към PoE суич.', 'Connect it by cable to a PoE switch.')];
}

function sim8Fail(code, x) {
  const f = { code, text: '', why: '', fix: [] };
  switch (code) {
    case 'nopower':
      f.text = L(x.name + ' няма захранване - не работи.', x.name + ' has no power - it is off.');
      f.why = L('IP камерите, IP телефоните и някои Access Point-и се захранват през мрежовия кабел (PoE - Power over Ethernet). Без ток устройството е изключено и нищо не излиза от него.', 'IP cameras, IP phones and some Access Points get their power through the network cable (PoE - Power over Ethernet). Without power the device is off and nothing comes out of it.');
      f.fix = sim8PowerFix(x.why);
      break;
    case 'linkdown':
      if (x.reason && x.reason.code === 'wifi') {
        f.text = L('Wi-Fi връзката между ' + x.a + ' и ' + x.b + ' няма сигнал (' + x.reason.rssi + ' dBm).', 'The Wi-Fi link between ' + x.a + ' and ' + x.b + ' has no signal (' + x.reason.rssi + ' dBm).');
        f.why = L('Сигналът отслабва с разстоянието и със стените. Под около -82 dBm устройството вече не може да се свърже.', 'The signal gets weaker with distance and walls. Below about -82 dBm the device can no longer connect.');
        f.fix = [L('Премести лаптопа по-близо до Access Point-а или махни/заобиколи стената.', 'Move the laptop closer to the Access Point or remove/avoid the wall.'), L('Добави още един Access Point по-близо до лаптопа.', 'Add another Access Point closer to the laptop.')];
      } else {
        f.text = L('Кабелната връзка между ' + x.a + ' и ' + x.b + ' е твърде дълга (' + (x.reason ? x.reason.len : '?') + ' м, максимум 100 м) и не работи.', 'The cable connection between ' + x.a + ' and ' + x.b + ' is too long (' + (x.reason ? x.reason.len : '?') + ' m, maximum 100 m) and does not work.');
        f.why = L('Ethernet по медни кабели (усукана двойка) стига най-много до 100 метра - заедно с розетките и пач кабелите. По-дълго сигналът е твърде слаб и пакетите се губят.', 'Ethernet over copper cables (twisted pair) reaches 100 metres at most - including wall outlets and patch cords. Longer than that the signal is too weak and packets are lost.');
        f.fix = [L('Скъси кабела или сложи суич по средата (суичът „подновява“ сигнала и броенето почва отначало).', 'Shorten the cable or put a switch in the middle (a switch "renews" the signal and counting starts again).'), L('За над 100 м ползвай оптичен кабел.', 'For more than 100 m use an optical cable.')];
      }
      break;
    case 'ontreg':
      f.text = L('ONT „' + x.name + '“ не е регистриран при доставчика - няма услуга.', 'The ONT "' + x.name + '" is not registered with the provider - no service.');
      f.why = L('Доставчикът пуска оптичния терминал в мрежата по неговия сериен номер. Докато не е регистриран, лампичката PON мига и през него не минава нищо.', 'The provider lets the optical terminal into the network by its serial number. Until it is registered the PON light blinks and nothing passes through it.');
      f.fix = [L('Отвори ONT-а и включи „Регистриран при доставчика“ (в живота: доставчикът трябва да въведе серийния номер).', 'Open the ONT and turn on "Registered with the provider" (in real life: the provider must enter the serial number).')];
      break;
    case 'wannoip':
      f.text = x.linked
        ? L(x.name + ' няма адрес на WAN порта (eth' + x.port + ') и не знае пътя към интернет.', x.name + ' has no address on its WAN port (eth' + x.port + ') and does not know the way to the internet.')
        : L('WAN портът на ' + x.name + ' (eth' + x.port + ') не е свързан с кабел.', 'The WAN port of ' + x.name + ' (eth' + x.port + ') is not connected by cable.');
      f.why = L('WAN е портът към доставчика. Той трябва да получи адрес от доставчика (DHCP) или да има въведен ръчно. Без такъв адрес рутерът не може да изпрати нищо към интернет.', 'WAN is the port towards the provider. It must get an address from the provider (DHCP) or have one entered by hand. Without it the router cannot send anything to the internet.');
      f.fix = x.linked
        ? [L('Провери веригата: Интернет → ONT → рутер (WAN). ONT-ът трябва да е регистриран и свързан.', 'Check the chain: Internet → ONT → router (WAN). The ONT must be registered and connected.'), L('Ако портът е на „автоматично от доставчика“, доставчикът трябва да раздава адреси (DHCP).', 'If the port is set to "automatic from the provider", the provider must hand out addresses (DHCP).')]
        : [L('Свържи WAN порта на рутера с LAN порта на ONT-а.', 'Connect the WAN port of the router to the LAN port of the ONT.')];
      break;
    case 'wannogw':
      f.text = L(x.name + ': WAN портът има адрес, но няма gateway (адрес на доставчика).', x.name + ': the WAN port has an address but no gateway (the provider address).');
      f.why = L('Gateway е вратата на доставчика. Без него рутерът не знае накъде да праща всичко, което не е в неговите мрежи.', 'The gateway is the provider door. Without it the router does not know where to send everything that is not in its networks.');
      f.fix = [L('Отвори рутера и в WAN порта попълни „Gateway“ (при примера: 203.0.113.1).', 'Open the router and fill in "Gateway" on the WAN port (in the example: 203.0.113.1).')];
      break;
    case 'nonat':
      f.text = L('Отговорът от интернет не може да се върне: ' + x.ip + ' е частен адрес.', 'The reply from the internet cannot come back: ' + x.ip + ' is a private address.');
      f.why = L('Адресите 192.168.x.x, 10.x.x.x и 172.16-31.x.x са „домашни“ - в интернет не се маршрутизират и стотици хиляди домове ги ползват едновременно. Затова рутерът ги заменя със своя публичен адрес (NAT). Без NAT интернет не знае къде да върне отговора.', 'The addresses 192.168.x.x, 10.x.x.x and 172.16-31.x.x are "home" addresses - they are not routed on the internet and hundreds of thousands of homes use them at the same time. That is why the router replaces them with its public address (NAT). Without NAT the internet does not know where to send the reply.');
      f.fix = [L('Отвори рутера и включи „NAT към интернет“.', 'Open the router and turn on "NAT to the internet".')];
      break;
    case 'ispnoroute':
      f.text = L('Доставчикът не знае къде е ' + x.ip + '.', 'The provider does not know where ' + x.ip + ' is.');
      f.why = L('Доставчикът знае само клиентите, които са свързани към него.', 'The provider only knows the customers that are connected to it.');
      f.fix = [L('Провери дали устройството с този адрес е свързано към доставчика.', 'Check that the device with this address is connected to the provider.')];
      break;
    case 'inetunk':
      f.text = L('В симулатора интернет отговаря само на няколко известни адреса. ' + x.dst + ' не е сред тях.', 'In the simulator the internet only answers a few well-known addresses. ' + x.dst + ' is not one of them.');
      f.why = L('Това е учебен симулатор, а не истинският интернет. Нищо не се праща навън.', 'This is a learning simulator, not the real internet. Nothing is sent outside.');
      f.fix = [L('Опитай ping към: 8.8.8.8 (Google DNS), 1.1.1.1 (Cloudflare DNS), 9.9.9.9 (Quad9) или 208.67.222.222 (OpenDNS).', 'Try a ping to: 8.8.8.8 (Google DNS), 1.1.1.1 (Cloudflare DNS), 9.9.9.9 (Quad9) or 208.67.222.222 (OpenDNS).')];
      break;
    default:
      return null;
  }
  return f;
}

const simFail0 = simFail;
simFail = function (code, x) {
  const f = sim8Fail(code, x);
  if (f) return f;
  const g = simFail0(code, x);
  if (code === 'noreply' && x.inner && x.inner.why) g.why = x.inner.why + ' ' + g.why;
  return g;
};

/* ---------- Пътят на един пакет (с NAT) ---------- */
simTrace = function (N, src, dstInt, out, opt) {
  const S = N.S, dstS = simIpStr(dstInt);
  const step = (k, t) => out.steps.push({ k, t });
  const resume = !!(opt && opt.resume);
  const nat = [];
  let cur = src, ttl = 64, hops = 0, srcIp = null, first = true;

  for (let guard = 0; guard < 24; guard++) {
    const role = simRole(cur);
    if (first && S.off.has(cur.id)) return simBad(out, 'nopower', { name: cur.name, why: sim8PowerWhy(S, cur) });
    if (first && role === 'host') {
      const ls0 = simLinksAt(S, cur.id, 0);
      if (ls0.length && ls0.every((l) => S.down.has(l.id))) {
        return simBad(out, 'linkdown', { a: S.devs.get(ls0[0].a).name, b: S.devs.get(ls0[0].b).name, reason: S.down.get(ls0[0].id) });
      }
    }
    const r = role === 'host' ? simRouteHost(N, cur, dstInt) : role === 'isp' ? sim8RouteIsp(N, cur, dstInt) : simRouteL3(N, cur, dstInt);

    if (r.local) {
      step('ok', first
        ? L(cur.name + ' праща ping към самия себе си - това винаги минава.', cur.name + ' pings itself - this always works.')
        : L(cur.name + ' е целта (' + dstS + ') и получи пакета.', cur.name + ' is the target (' + dstS + ') and received the packet.'));
      return { ok: true, hops, dev: cur, srcIp: first ? dstInt : srcIp, nat };
    }
    if (!first) {
      step('info', L(cur.name + ' получи пакета и търси къде да го прати нататък.', cur.name + ' received the packet and looks for where to send it next.'));
      if (cur.type === 'firewall' && cur.cfg.blockIcmp) return simBad(out, 'fwblock', { name: cur.name });
      ttl--; hops++;
      if (ttl <= 0) return simBad(out, 'ttl', { name: cur.name });
    }
    if (r.err) {
      if (role === 'isp') return simBad(out, r.err === 'private' ? 'nonat' : 'ispnoroute', { name: cur.name, ip: dstS });
      const x = { name: cur.name, dst: dstS, val: r.val || '', hint: null, sug: null, badVia: r.badVia || null };
      if (r.err === 'nogw') { const g = simSuggestGw(N, cur); x.hint = g === null ? null : simIpStr(g); }
      if (r.err === 'noroute') {
        let badWan = null;
        if (role === 'l3') {
          cur.cfg.ifaces.forEach((f, p) => {
            if (badWan !== null || !f.wan) return;
            const we = N.eff.get(simKey(cur.id, p));
            if (we.ip === null || we.gw === null || we.gw === undefined) badWan = p;
          });
        }
        if (badWan !== null) {
          const we = N.eff.get(simKey(cur.id, badWan));
          return simBad(out, we.ip === null ? 'wannoip' : 'wannogw', { name: cur.name, port: badWan, linked: simLinksAt(S, cur.id, badWan).length > 0 });
        }
        x.sug = simSuggestRoute(N, cur, dstInt);
      }
      return simBad(out, r.err, x);
    }

    const e = N.eff.get(simKey(cur.id, r.port));
    if (first) {
      srcIp = e.ip;
      step('info', role === 'host'
        ? L(cur.name + ' (' + simCidr(e.ip, e.mask) + ') праща ping към ' + dstS + '.', cur.name + ' (' + simCidr(e.ip, e.mask) + ') sends a ping to ' + dstS + '.')
        : role === 'isp'
          ? L('Интернет (доставчикът) праща отговора към ' + dstS + '.', 'The internet (the provider) sends the reply to ' + dstS + '.')
          : resume
            ? L('Рутерът ' + cur.name + ' връща отговора към ' + dstS + '.', 'The router ' + cur.name + ' sends the reply back to ' + dstS + '.')
            : L('Рутерът ' + cur.name + ' праща ping към ' + dstS + '.', 'Router ' + cur.name + ' sends a ping to ' + dstS + '.'));
    }
    if (!simLinksAt(S, cur.id, r.port).length) return simBad(out, 'nolink', { name: cur.name });
    const ls = simLinksAt(S, cur.id, r.port);
    if (ls.every((l) => S.down.has(l.id))) {
      const l0 = ls[0];
      return simBad(out, 'linkdown', { a: S.devs.get(l0.a).name, b: S.devs.get(l0.b).name, reason: S.down.get(l0.id) });
    }

    const nhS = simIpStr(r.nextHop);
    if (r.kind === 'direct') step('info', L(dstS + ' е в същата мрежа (' + simCidr(simNet(e.ip, e.mask), e.mask) + ') → праща директно.', dstS + ' is in the same network (' + simCidr(simNet(e.ip, e.mask), e.mask) + ') → sends directly.'));
    else if (r.kind === 'gateway') step('info', L(dstS + ' е в друга мрежа → праща към gateway ' + nhS + '.', dstS + ' is in another network → sends to the gateway ' + nhS + '.'));
    else if (r.kind === 'connected') step('info', L(cur.name + ': ' + dstS + ' е в мрежата на ' + sim8PortName(cur, r.port) + ' → праща директно.', cur.name + ': ' + dstS + ' is in the network of ' + sim8PortName(cur, r.port) + ' → sends directly.'));
    else if (r.kind === 'wan') step('info', L(cur.name + ': няма по-точен маршрут → праща към доставчика през WAN (' + sim8PortName(cur, r.port) + ') към ' + nhS + '.', cur.name + ': no more specific route → sends to the provider through WAN (' + sim8PortName(cur, r.port) + ') to ' + nhS + '.'));
    else step('info', L(cur.name + ': маршрут ' + simCidr(r.net, r.mask) + ' през ' + nhS + ' (изход ' + sim8PortName(cur, r.port) + ').', cur.name + ': route ' + simCidr(r.net, r.mask) + ' via ' + nhS + ' (exit ' + sim8PortName(cur, r.port) + ').'));

    // NAT: излизане през WAN порт
    if (!first && role === 'l3' && e.wan && e.ip !== null) {
      if (cur.cfg.nat) {
        if (srcIp !== e.ip) {
          step('ok', L('NAT: ' + cur.name + ' заменя адреса ' + simIpStr(srcIp) + ' с публичния ' + simIpStr(e.ip) + ' и помни връзката.', 'NAT: ' + cur.name + ' replaces the address ' + simIpStr(srcIp) + ' with the public ' + simIpStr(e.ip) + ' and remembers the connection.'));
          nat.push({ dev: cur, orig: srcIp, pub: e.ip });
          srcIp = e.ip;
        }
      } else if (sim8IsPrivate(srcIp)) {
        step('info', L('NAT е изключен: пакетът излиза с частния адрес ' + simIpStr(srcIp) + '.', 'NAT is off: the packet leaves with the private address ' + simIpStr(srcIp) + '.'));
      }
    }

    // ARP: кой в тази мрежа има адреса на следващия скок?
    const reach = N.reach.get(simKey(cur.id, r.port));
    const targets = [];
    if (reach) reach.forEach((ep, k) => { const f = N.eff.get(k); if (f && f.ip === r.nextHop) targets.push(ep); });
    if (!targets.length) {
      const bl = sim8Blocker(N, cur, r.port, r.nextHop);
      if (bl) return simBad(out, bl.code, bl);
      return simBad(out, 'arp', { name: cur.name, nh: nhS, isGw: r.kind === 'gateway' || r.kind === 'wan' });
    }
    if (targets.length > 1) {
      return simBad(out, 'conflict', { ip: nhS, a: S.devs.get(targets[0].id).name, b: S.devs.get(targets[1].id).name });
    }
    const t = targets[0];
    const td = S.devs.get(t.id);
    t.path.forEach((id) => out.links.push(id));
    const who = simRole(td) === 'l3' || simRole(td) === 'isp' ? ' (' + sim8PortName(td, t.port) + ')' : '';
    step('ok', L('ARP: ' + cur.name + ' пита „кой има ' + nhS + '?“ → отговаря ' + td.name + who + '.', 'ARP: ' + cur.name + ' asks "who has ' + nhS + '?" → ' + td.name + who + ' answers.'));
    first = false;

    if (N.eff.get(simKey(t.id, t.port)).ip === dstInt) {
      step('ok', L(td.name + ' получи пакета (' + dstS + ').', td.name + ' received the packet (' + dstS + ').'));
      return { ok: true, hops, dev: td, srcIp, nat };
    }
    if (simRole(td) === 'isp') {
      const nm = SIM8_INET[dstS];
      if (!nm) return simBad(out, 'inetunk', { dst: dstS });
      step('ok', L('Интернет: ' + dstS + ' (' + nm + ') получи пакета.', 'Internet: ' + dstS + ' (' + nm + ') received the packet.'));
      return { ok: true, hops, dev: td, srcIp, nat, inet: dstS };
    }
    if (simRole(td) !== 'l3') return simBad(out, 'nofwd', { target: td.name });
    cur = td;
  }
  return simBad(out, 'ttl', { name: cur.name });
};

/* ---------- Цял ping: напред, обратно и обратно през NAT ---------- */
simPing = function (N, srcId, dstStr) {
  const out = { ok: false, steps: [], links: [], fail: null, hops: 0 };
  const src = N.S.devs.get(srcId);
  if (!src || (simRole(src) !== 'host' && simRole(src) !== 'l3')) {
    out.fail = simFail('default', {});
    return out;
  }
  const dst = simIp(dstStr || '');
  if (dst === null) {
    const b = simBad(out, 'baddst', { val: String(dstStr || '').trim() });
    out.fail = b.fail;
    return out;
  }
  if (simRole(src) === 'host' && !simLinksAt(N.S, src.id, 0).length) {
    const b = simBad(out, 'nolink', { name: src.name });
    out.fail = b.fail;
    return out;
  }
  const fwd = simTrace(N, src, dst, out);
  if (!fwd.ok) { out.fail = fwd.fail; return out; }
  out.hops = fwd.hops;
  if (fwd.dev === src) { out.ok = true; return out; }

  out.steps.push({ k: 'sep', t: L('Отговорът (echo reply) тръгва обратно:', 'The reply (echo reply) goes back:') });
  let back = simTrace(N, fwd.dev, fwd.srcIp, out);
  const nats = fwd.nat.slice();
  while (back.ok && nats.length) {
    const n = nats.pop();
    if (back.dev !== n.dev) break;
    out.steps.push({ k: 'ok', t: L('NAT: ' + n.dev.name + ' получи отговор за ' + simIpStr(n.pub) + ' и го връща към ' + simIpStr(n.orig) + ' (по запомнената връзка).', 'NAT: ' + n.dev.name + ' received a reply for ' + simIpStr(n.pub) + ' and sends it back to ' + simIpStr(n.orig) + ' (by the remembered connection).') });
    back = simTrace(N, n.dev, n.orig, out, { resume: true });
  }
  if (!back.ok) {
    out.fail = simFail('noreply', { dst: simIpStr(dst), inner: back.fail });
    return out;
  }
  out.ok = true;
  return out;
};

/* ---------- Автоматична проверка: допълнения ---------- */
function sim8PowerText(reason) {
  if (reason === 'nolink') return L('е настроено за захранване през PoE, но няма кабел към PoE суич - не светва.', 'is set to be powered by PoE but has no cable to a PoE switch - it stays off.');
  if (reason === 'nopoe') return L('се захранва през PoE, но кабелът му не води към PoE суич - няма ток и не работи.', 'is powered by PoE but its cable does not lead to a PoE switch - no power, it does not work.');
  if (reason === 'poeoff') return L('се захранва през PoE, но PoE е изключен на порта на суича - няма ток.', 'is powered by PoE but PoE is turned off on the switch port - no power.');
  if (reason === 'budget') return L('не получава ток: PoE бюджетът на суича е изчерпан.', 'gets no power: the PoE budget of the switch is used up.');
  if (reason === 'cable') return L('не получава ток: кабелът до суича е над 100 м.', 'gets no power: the cable to the switch is over 100 m.');
  return '';
}

const simDiagnose0 = simDiagnose;
simDiagnose = function (N) {
  const list = simDiagnose0(N);
  const S = N.S;
  const add = (level, id, text) => list.push({ level, id, text });

  S.state.devices.forEach((d) => {
    const role = simRole(d);
    const pw = S.power.get(d.id);
    if (pw && !pw.ok) add(pw.reason === 'nolink' ? 'warn' : 'err', d.id, d.name + ' ' + sim8PowerText(pw.reason));
    if (role === 'l3') {
      let hasWan = false;
      d.cfg.ifaces.forEach((f, p) => {
        if (!f.wan) return;
        hasWan = true;
        const e = N.eff.get(simKey(d.id, p));
        const linked = simLinksAt(S, d.id, p).length > 0;
        if (!linked) add('warn', d.id, L(d.name + ': WAN портът (eth' + p + ') не е свързан с кабел.', d.name + ': the WAN port (eth' + p + ') is not connected by cable.'));
        else if (f.wanDhcp && e.ip === null) add('err', d.id, L(d.name + ': WAN портът (eth' + p + ') не получи адрес от доставчика. Провери ONT-а (регистриран ли е), кабелите и дали доставчикът раздава адреси.', d.name + ': the WAN port (eth' + p + ') got no address from the provider. Check the ONT (is it registered), the cables and whether the provider hands out addresses.'));
        else if (!f.wanDhcp && e.ip !== null && e.gw === null) add('warn', d.id, L(d.name + ': WAN портът (eth' + p + ') няма gateway - рутерът не знае пътя към интернет.', d.name + ': the WAN port (eth' + p + ') has no gateway - the router does not know the way to the internet.'));
      });
      if (hasWan && !d.cfg.nat) add('warn', d.id, L(d.name + ': NAT е изключен - устройствата с домашни адреси няма да имат интернет.', d.name + ': NAT is off - devices with home addresses will not have internet.'));
    } else if (role === 'isp') {
      if (!d.cfg.dhcp) add('info', d.id, L(d.name + ': доставчикът не раздава адреси (DHCP е изключен) - рутерите на „автоматично“ няма да получат адрес.', d.name + ': the provider does not hand out addresses (DHCP is off) - routers set to "automatic" will get no address.'));
      if (!S.state.links.some((l) => l.a === d.id || l.b === d.id)) add('info', d.id, L(d.name + ': още няма свързан ONT.', d.name + ': no ONT connected yet.'));
    } else if (role === 'ont') {
      if (!d.cfg.registered) add('err', d.id, L(d.name + ': не е регистриран при доставчика - няма услуга (лампата PON мига).', d.name + ': not registered with the provider - no service (the PON light blinks).'));
      if (!simLinksAt(S, d.id, 0).length) add('warn', d.id, L(d.name + ': няма оптичен кабел към доставчика (LOS - „загубена светлина“).', d.name + ': no optical cable to the provider (LOS - "loss of signal").'));
      else if (!simLinksAt(S, d.id, 1).length) add('info', d.id, L(d.name + ': LAN портът не е свързан с рутер.', d.name + ': the LAN port is not connected to a router.'));
    } else if (role === 'ap') {
      const clients = simLinksAt(S, d.id, 1).length;
      if (clients > 20) add('warn', d.id, L(d.name + ' има ' + clients + ' Wi-Fi клиента - прекалено много за един Access Point.', d.name + ' has ' + clients + ' Wi-Fi clients - too many for one Access Point.'));
    }
    if (SIM_TYPES[d.type].poe) {
      const info = S.poe.get(d.id);
      if (info && info.ports.size) add(info.used >= info.budget * 0.9 ? 'warn' : 'info', d.id, L(d.name + ': PoE бюджет - ползвани ' + info.used + ' W от ' + info.budget + ' W.', d.name + ': PoE budget - ' + info.used + ' W used of ' + info.budget + ' W.'));
    }
  });

  // Дълги кабели (мед)
  const doneSeg = new Set();
  S.seg.forEach((ch) => {
    if (doneSeg.has(ch)) return;
    doneSeg.add(ch);
    const a = S.devs.get(ch.ends[0].id), b = S.devs.get(ch.ends[1].id);
    if (!a || !b) return;
    if (ch.len > SIM8_MAX_COPPER) add('err', a.id, L('Кабелът между ' + a.name + ' и ' + b.name + ' е ' + ch.len + ' м (заедно с розетки и пач кабели) - над 100 м не работи.', 'The cable between ' + a.name + ' and ' + b.name + ' is ' + ch.len + ' m (including outlets and patch cords) - over 100 m it does not work.'));
    else if (ch.len > SIM8_WARN_COPPER) add('warn', a.id, L('Кабелът между ' + a.name + ' и ' + b.name + ' е ' + ch.len + ' м - на границата на 100 м, възможни са грешки.', 'The cable between ' + a.name + ' and ' + b.name + ' is ' + ch.len + ' m - at the 100 m limit, errors are possible.'));
  });

  // Wi-Fi сигнал
  S.wifi.forEach((w, id) => {
    const l = S.state.links.find((x) => x.id === id);
    const a = S.devs.get(l.a), b = S.devs.get(l.b);
    const cl = simRole(a) === 'ap' ? b : a;
    const ap = cl === a ? b : a;
    if (w.q === 'none') add('err', cl.id, L(cl.name + ': няма Wi-Fi сигнал от ' + ap.name + ' (' + w.rssi + ' dBm).', cl.name + ': no Wi-Fi signal from ' + ap.name + ' (' + w.rssi + ' dBm).'));
    else if (w.q === 'vweak' || w.q === 'weak') add('warn', cl.id, L(cl.name + ': ' + sim8QualityText(w.q) + ' Wi-Fi сигнал от ' + ap.name + ' (' + w.rssi + ' dBm) - връзката ще е бавна и ще прекъсва.', cl.name + ': ' + sim8QualityText(w.q) + ' Wi-Fi signal from ' + ap.name + ' (' + w.rssi + ' dBm) - the connection will be slow and drop out.'));
  });

  // Канали: два Access Point-а близо един до друг на един и същ канал
  const aps = S.state.devices.filter((d) => simRole(d) === 'ap');
  for (let i = 0; i < aps.length; i++) {
    for (let j = i + 1; j < aps.length; j++) {
      const a = aps[i], b = aps[j];
      if (a.cfg.band !== b.cfg.band) continue;
      const m = Math.hypot(a.x - b.x, a.y - b.y) * SIM8_M_PER_PX;
      if (m > 20) continue;
      const diff = Math.abs(a.cfg.channel - b.cfg.channel);
      if (diff === 0) add('warn', a.id, L(a.name + ' и ' + b.name + ' са на един и същ канал (' + a.cfg.channel + ') и са близо (' + Math.round(m) + ' м) - ще си пречат.', a.name + ' and ' + b.name + ' are on the same channel (' + a.cfg.channel + ') and close (' + Math.round(m) + ' m) - they will interfere.'));
      else if (a.cfg.band === '2.4' && diff < 5) add('warn', a.id, L(a.name + ' (канал ' + a.cfg.channel + ') и ' + b.name + ' (канал ' + b.cfg.channel + ') са на припокриващи се канали. В 2.4 GHz ползвай 1, 6 и 11.', a.name + ' (channel ' + a.cfg.channel + ') and ' + b.name + ' (channel ' + b.cfg.channel + ') are on overlapping channels. In 2.4 GHz use 1, 6 and 11.'));
    }
  }

  const order = { err: 0, warn: 1, info: 2 };
  list.sort((x, y) => order[x.level] - order[y.level]);
  return list;
};