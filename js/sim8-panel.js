/* ============================================================
   NETASSIST - Етап 8 (файл 5 от 6): панел с настройки на устройство
   ============================================================ */

simRenderPanel = function () {
  const box = document.getElementById('simPanel');
  if (!box) return;
  const st = sim.state;
  const S = sim.N.S;
  if (!sim.sel) {
    box.innerHTML = `<h2>${esc(L('Настройки', 'Settings'))}</h2>
      <p class="hint" style="margin-top:0">${esc(L('Натисни устройство или кабел на картата (в режим „Избор“), за да го настроиш: IP адрес, маска, gateway, DHCP, VLAN, NAT, PoE, дължина на кабела, Wi-Fi канал...', 'Click a device or a cable on the canvas (in "Select" mode) to configure it: IP address, mask, gateway, DHCP, VLAN, NAT, PoE, cable length, Wi-Fi channel...'))}</p>`;
    return;
  }

  /* ----- кабел / Wi-Fi / оптика ----- */
  if (sim.sel.kind === 'link') {
    const l = st.links.find((x) => x.id === sim.sel.id);
    if (!l) { sim.sel = null; return simRenderPanel(); }
    const a = st.devices.find((d) => d.id === l.a), b = st.devices.find((d) => d.id === l.b);
    const title = l.kind === 'wifi' ? L('Wi-Fi връзка', 'Wi-Fi link') : l.kind === 'fiber' ? L('Оптичен кабел', 'Optical cable') : L('Кабел', 'Cable');
    let extra = '';
    if (l.kind === 'cable') {
      const ch = S.seg.get(l.id);
      const total = ch ? ch.len : l.len;
      const lvl = total > SIM8_MAX_COPPER ? 'sim-bad' : '';
      extra = `<div class="field"><label for="simLen">${esc(L('Дължина на този кабел (м)', 'Length of this cable (m)'))}</label>
          <input id="simLen" type="number" min="1" max="500" step="1" data-lf="len" value="${l.len}"></div>
        <p class="hint ${lvl}">${esc(L('Общо в линията (с розетки и пач кабели): ' + total + ' м. Максимум за мед: ' + SIM8_MAX_COPPER + ' м.', 'Total in the line (with outlets and patch cords): ' + total + ' m. Maximum for copper: ' + SIM8_MAX_COPPER + ' m.'))}
        ${S.down.has(l.id) ? esc(L(' Линията НЕ работи.', ' The line does NOT work.')) : ''}</p>`;
    } else if (l.kind === 'wifi' && S.wifi.get(l.id)) {
      const w = S.wifi.get(l.id);
      extra = `<ul class="sim-ports-list"><li>${esc(L('Сигнал', 'Signal'))}: <b>${w.rssi} dBm</b> (${esc(sim8QualityText(w.q))})</li>
        <li>${esc(L('Разстояние', 'Distance'))}: ${w.m} ${esc(L('м', 'm'))}</li>
        <li>${esc(L('Стени по пътя', 'Walls on the way'))}: ${w.walls} (−${w.loss} dB)</li>
        <li>${esc(L('Честота', 'Band'))}: ${w.band === '5' ? '5' : '2.4'} GHz</li></ul>
        <p class="hint">${esc(L('Мести устройствата с влачене и гледай как се променя сигналът.', 'Drag the devices and watch how the signal changes.'))}</p>`;
    } else if (l.kind === 'fiber') {
      extra = `<p class="hint">${esc(L('Оптичният кабел свързва ONT-а с доставчика. Стига до километри, затова няма лимит от 100 м.', 'The optical cable connects the ONT to the provider. It reaches kilometres, so there is no 100 m limit.'))}</p>`;
    }
    box.innerHTML = `<h2>${esc(title)}</h2>
      <p>${esc(a.name)} (${esc(sim8PortName(a, l.ap))}) ↔ ${esc(b.name)} (${esc(sim8PortName(b, l.bp))})</p>
      ${extra}
      <button class="btn danger" type="button" data-act="dellink">${esc(L('Изтрий връзката', 'Delete link'))}</button>`;
    return;
  }

  const d = st.devices.find((x) => x.id === sim.sel.id);
  if (!d) { sim.sel = null; return simRenderPanel(); }
  const role = simRole(d), tp = SIM_TYPES[d.type];
  let uid = 0;
  const inp = (label, path, val, o) => {
    const id = 'sf' + (uid++), num = o && o.num;
    return `<div class="field"><label for="${id}">${esc(label)}</label>
      <input id="${id}" type="${num ? 'number' : 'text'}" data-f="${path}" data-t="${num ? 'int' : 'str'}" ${num ? `min="${o.min || 1}" max="${o.max || 4094}" step="1" data-r="1"` : 'maxlength="40" autocomplete="off" spellcheck="false"'} value="${esc(String(val))}" ${o && o.ph ? 'placeholder="' + esc(o.ph) + '"' : ''} ${o && o.dis ? 'disabled' : ''}></div>`;
  };
  const chk = (label, path, val, dis, re) => `<label class="sim-check"><input type="checkbox" data-f="${path}" data-t="bool" data-r="1" ${val ? 'checked' : ''} ${dis ? 'disabled' : ''}><span>${esc(label)}</span></label>`;
  const selBox = (label, path, val, opts, t) => {
    const id = 'sf' + (uid++);
    return `<div class="field"><label for="${id}">${esc(label)}</label><select id="${id}" data-f="${path}" data-t="${t || 'mode'}" data-r="1">${opts.map((o) => `<option value="${o[0]}" ${String(o[0]) === String(val) ? 'selected' : ''}>${esc(o[1])}</option>`).join('')}</select></div>`;
  };
  const note = (txt) => `<p class="hint" style="margin-top:0">${esc(txt)}</p>`;
  const powerRow = () => {
    const pw = S.power.get(d.id);
    if (!pw) return '';
    const st2 = pw.mode === 'adapter' ? L('Захранване: външен адаптер.', 'Power: external adapter.')
      : pw.ok ? L('Захранване: PoE ок (≈' + pw.w + ' W).', 'Power: PoE ok (≈' + pw.w + ' W).')
        : L('Захранване: НЯМА - ' + sim8PowerText(pw.reason), 'Power: NONE - ' + sim8PowerText(pw.reason));
    return `<p class="hint ${pw.ok ? '' : 'sim-bad'}">${esc(st2)}</p>`;
  };
  const powerSel = () => selBox(L('Захранване', 'Power'), 'cfg.power', d.cfg.power, [['poe', L('През PoE (от суич)', 'By PoE (from a switch)')], ['adapter', L('Външен адаптер', 'External adapter')]], 'enum');

  let body = '';
  if (role === 'host') {
    const c = d.cfg;
    if (tp.poeW) body += powerSel() + powerRow();
    body += chk(L('Получавай адрес автоматично (DHCP)', 'Get an address automatically (DHCP)'), 'cfg.dhcp', c.dhcp, d.type === 'server' && c.srv.on);
    if (!c.dhcp) {
      body += `<div class="form-row" style="margin-top:10px">${inp('IP', 'cfg.ip', c.ip, { ph: '192.168.1.10' })}${inp(L('Маска', 'Mask'), 'cfg.mask', c.mask, { ph: '255.255.255.0' })}</div>
        <div style="margin-top:10px">${inp('Gateway', 'cfg.gw', c.gw, { ph: '192.168.1.1' })}</div>`;
    }
    body += `<div class="sim-live" id="simLive">${simLiveHtml(d)}</div>`;
    if (d.type === 'server') {
      body += `<h3 class="sim-h">${esc(L('DHCP сървър', 'DHCP server'))}</h3>`;
      body += chk(L('Този сървър раздава IP адреси', 'This server hands out IP addresses'), 'cfg.srv.on', c.srv.on);
      if (c.srv.on) {
        body += `<p class="hint">${esc(L('Сървърът трябва да има собствен IP адрес (по-горе) и пул от адреси в същата мрежа.', 'The server needs its own IP address (above) and a pool of addresses in the same network.'))}</p>
          <div class="form-row">${inp(L('Пул от', 'Pool from'), 'cfg.srv.start', c.srv.start, { ph: '192.168.1.100' })}${inp(L('Пул до', 'Pool to'), 'cfg.srv.end', c.srv.end, { ph: '192.168.1.150' })}</div>`;
      }
    }
  } else if (role === 'l3') {
    d.cfg.ifaces.forEach((f, p) => {
      const linked = simLinksAt(S, d.id, p).length > 0;
      const e = sim.N.eff.get(simKey(d.id, p));
      let inner = '';
      inner += selBox(L('Роля на порта', 'Port role'), 'cfg.ifaces.' + p + '.wan', f.wan ? 'wan' : 'lan', [['lan', L('LAN (към моята мрежа)', 'LAN (to my network)')], ['wan', L('WAN (към интернет/доставчика)', 'WAN (to the internet/provider)')]], 'wanrole');
      if (f.wan) {
        inner += selBox(L('Адрес от доставчика', 'Address from the provider'), 'cfg.ifaces.' + p + '.wanDhcp', f.wanDhcp ? 'auto' : 'static', [['auto', L('Автоматично (DHCP)', 'Automatic (DHCP)')], ['static', L('Ръчно (статичен)', 'Manual (static)')]], 'wanmode');
        if (f.wanDhcp) {
          inner += `<div class="sim-live">${e.ip !== null ? esc(L('Получен адрес: ', 'Received address: ')) + '<b>' + esc(simCidr(e.ip, e.mask)) + '</b><br>Gateway: <b>' + esc(e.gw !== null ? simIpStr(e.gw) : '-') + '</b>' : esc(linked ? L('Още няма адрес от доставчика.', 'No address from the provider yet.') : L('Няма кабел - няма адрес.', 'No cable - no address.'))}</div>`;
        } else {
          inner += `<div class="form-row" style="margin-top:8px">${inp('IP', 'cfg.ifaces.' + p + '.ip', f.ip, { ph: '203.0.113.50' })}${inp(L('Маска', 'Mask'), 'cfg.ifaces.' + p + '.mask', f.mask, { ph: '255.255.255.0' })}</div>
            <div style="margin-top:8px">${inp('Gateway', 'cfg.ifaces.' + p + '.gw', f.gw, { ph: '203.0.113.1' })}</div>`;
        }
      } else {
        inner += `<div class="form-row" style="margin-top:8px">${inp('IP', 'cfg.ifaces.' + p + '.ip', f.ip, { ph: '192.168.1.1' })}${inp(L('Маска', 'Mask'), 'cfg.ifaces.' + p + '.mask', f.mask, { ph: '255.255.255.0' })}</div>
          ${chk(L('DHCP сървър на този порт', 'DHCP server on this port'), 'cfg.ifaces.' + p + '.dhcp.on', f.dhcp.on)}
          ${f.dhcp.on ? `<div class="form-row">${inp(L('Пул от', 'Pool from'), 'cfg.ifaces.' + p + '.dhcp.start', f.dhcp.start, { ph: '192.168.1.100' })}${inp(L('Пул до', 'Pool to'), 'cfg.ifaces.' + p + '.dhcp.end', f.dhcp.end, { ph: '192.168.1.150' })}</div>` : ''}`;
      }
      body += `<details class="sim-iface" ${linked || f.ip || f.wan ? 'open' : ''}><summary>eth${p}${f.wan ? ' (WAN)' : ''} - ${esc(simConnText(d, p))}</summary><div style="margin-top:8px">${inner}</div></details>`;
    });
    body += `<h3 class="sim-h">${esc(L('NAT', 'NAT'))}</h3>${chk(L('NAT към интернет (замества домашните адреси с публичния)', 'NAT to the internet (replaces home addresses with the public one)'), 'cfg.nat', d.cfg.nat)}
      <p class="hint">${esc(L('Важи за портовете с роля WAN. Без NAT устройствата с адреси като 192.168.x.x няма да получат отговор от интернет.', 'Applies to ports with the WAN role. Without NAT devices with addresses like 192.168.x.x will get no reply from the internet.'))}</p>`;
    body += `<h3 class="sim-h">${esc(L('Статични маршрути', 'Static routes'))}</h3>
      <p class="hint" style="margin-top:0">${esc(L('„Към мрежа X изпрати през рутер Y.“ Ако имаш WAN порт с gateway, всичко останало отива по подразбиране към доставчика.', '"To network X send through router Y." If you have a WAN port with a gateway, everything else goes to the provider by default.'))}</p>`;
    d.cfg.routes.forEach((r, i) => {
      body += `<div class="sim-route"><div class="form-row">${inp(L('Мрежа', 'Network'), 'cfg.routes.' + i + '.net', r.net, { ph: '10.0.2.0' })}${inp(L('Маска', 'Mask'), 'cfg.routes.' + i + '.mask', r.mask, { ph: '255.255.255.0' })}${inp(L('През (IP)', 'Via (IP)'), 'cfg.routes.' + i + '.via', r.via, { ph: '10.0.0.2' })}
        <button class="btn secondary small" type="button" data-act="delroute" data-i="${i}">${esc(L('Махни', 'Remove'))}</button></div></div>`;
    });
    if (d.cfg.routes.length < 20) body += `<button class="btn secondary small" type="button" data-act="addroute" style="margin-top:8px">${esc(L('+ Добави маршрут', '+ Add route'))}</button>`;
    if (d.type === 'firewall') body += `<h3 class="sim-h">${esc(L('Защита', 'Protection'))}</h3>${chk(L('Блокирай ping (ICMP) през защитната стена', 'Block ping (ICMP) through the firewall'), 'cfg.blockIcmp', d.cfg.blockIcmp)}`;
  } else if (role === 'sw') {
    if (tp.poe) {
      const info = S.poe.get(d.id) || { used: 0, budget: d.cfg.poeBudget };
      body += `${note(L('PoE суичът захранва камери, телефони и Access Point-и през мрежовия кабел. Общата мощност е ограничена от „PoE бюджета“.', 'A PoE switch powers cameras, phones and Access Points through the network cable. The total power is limited by the "PoE budget".'))}
        ${inp(L('PoE бюджет (W)', 'PoE budget (W)'), 'cfg.poeBudget', d.cfg.poeBudget, { num: true, min: 10, max: 400 })}
        <p class="hint ${info.used > info.budget * 0.9 ? 'sim-bad' : ''}">${esc(L('Ползвани: ' + info.used + ' W от ' + info.budget + ' W.', 'Used: ' + info.used + ' W of ' + info.budget + ' W.'))}</p>`;
    }
    body += `<p class="hint" style="margin-top:0">${esc(L('Access = порт за компютър в един VLAN. Trunk = порт между суичове/към AP, пренася всички VLAN.', 'Access = a port for a computer in one VLAN. Trunk = a port between switches/to an AP, carries all VLANs.'))}</p><div class="sim-ports">`;
    d.cfg.ports.forEach((pc, p) => {
      const pinfo = tp.poe && S.poe.get(d.id) ? S.poe.get(d.id).ports.get(p) : null;
      body += `<div class="sim-port"><div class="sim-port-h">${esc(L('Порт ', 'Port ') + (p + 1))} <span class="muted">${esc(simConnText(d, p))}</span></div>
        <div class="form-row">${selBox(L('Режим', 'Mode'), 'cfg.ports.' + p + '.mode', pc.mode, [['access', 'Access'], ['trunk', 'Trunk']])}
        ${pc.mode === 'access' ? inp('VLAN', 'cfg.ports.' + p + '.vlan', pc.vlan, { num: true }) : `<div class="field"><label>VLAN</label><div class="sim-note">${esc(L('всички', 'all'))}</div></div>`}</div>
        ${tp.poe ? chk(L('PoE на този порт', 'PoE on this port'), 'cfg.ports.' + p + '.poe', pc.poe) : ''}
        ${pinfo ? `<p class="hint ${pinfo.ok ? '' : 'sim-bad'}">${esc(pinfo.ok ? L('Дава ' + pinfo.w + ' W', 'Gives ' + pinfo.w + ' W') : L('Не стига бюджетът за ' + pinfo.w + ' W', 'Not enough budget for ' + pinfo.w + ' W'))}</p>` : ''}</div>`;
    });
    body += '</div>';
  } else if (role === 'ap') {
    const chs = d.cfg.band === '5' ? SIM8_CH5 : SIM8_CH24;
    body += `${note(L('Access Point е мост между кабела (LAN) и Wi-Fi. Свържи го с кабел към суич или рутер; лаптопите се свързват с инструмента „Wi-Fi“. Сигналът зависи от разстоянието, стените и честотата.', 'An Access Point is a bridge between the cable (LAN) and Wi-Fi. Connect it by cable to a switch or router; laptops connect with the "Wi-Fi" tool. The signal depends on distance, walls and band.'))}
      ${selBox(L('Честота', 'Band'), 'cfg.band', d.cfg.band, [['2.4', '2.4 GHz'], ['5', '5 GHz']], 'enum')}
      ${selBox(L('Канал', 'Channel'), 'cfg.channel', d.cfg.channel, chs.map((c) => [c, String(c)]), 'channel')}
      <p class="hint">${esc(L('2.4 GHz стига по-далече и минава по-добре през стени. 5 GHz е по-бърза, но по-късо. В 2.4 GHz ползвай канали 1, 6 и 11.', '2.4 GHz reaches further and passes walls better. 5 GHz is faster but shorter. In 2.4 GHz use channels 1, 6 and 11.'))}</p>
      ${powerSel()}${powerRow()}
      ${inp(L('VLAN на Wi-Fi мрежата', 'VLAN of the Wi-Fi network'), 'cfg.vlan', d.cfg.vlan, { num: true })}
      <p class="hint">${esc(L('VLAN различен от 1 работи само ако кабелът на AP-то води към trunk порт на суич.', 'A VLAN other than 1 only works if the AP cable leads to a trunk port of a switch.'))}</p>
      <ul class="sim-ports-list"><li>LAN: ${esc(simConnText(d, 0))}</li><li>Wi-Fi: ${esc(simConnText(d, 1))}</li></ul>`;
  } else if (role === 'isp') {
    body += `${note(L('Това е доставчикът (като A1) и интернет зад него. Свързва се само с ONT през оптичен кабел. Раздава публични адреси (203.0.113.x - примерни) и отговаря на няколко известни адреса: 8.8.8.8, 1.1.1.1, 9.9.9.9, 208.67.222.222.', 'This is the provider (like A1) and the internet behind it. It connects only to an ONT through an optical cable. It hands out public addresses (203.0.113.x - examples) and answers a few well-known addresses: 8.8.8.8, 1.1.1.1, 9.9.9.9, 208.67.222.222.'))}
      ${chk(L('Доставчикът раздава адреси (DHCP)', 'The provider hands out addresses (DHCP)'), 'cfg.dhcp', d.cfg.dhcp)}
      <ul class="sim-ports-list">${[0, 1, 2, 3].map((p) => `<li>${esc(sim8PortName(d, p))}: ${esc(simConnText(d, p))}</li>`).join('')}</ul>`;
  } else if (role === 'ont') {
    body += `${note(L('ONT е „кутийката“, в която влиза оптичният кабел. Единият порт (PON) е за оптиката към доставчика, другият (LAN) - за рутера. Доставчикът го регистрира по сериен номер.', 'The ONT is the "little box" where the optical cable enters. One port (PON) is for the fibre to the provider, the other (LAN) for the router. The provider registers it by serial number.'))}
      ${chk(L('Регистриран при доставчика', 'Registered with the provider'), 'cfg.registered', d.cfg.registered)}
      <ul class="sim-ports-list"><li>PON: ${esc(simConnText(d, 0))}</li><li>LAN: ${esc(simConnText(d, 1))}</li></ul>`;
  } else if (role === 'pt') {
    if (d.type === 'outlet') {
      body += `${note(L('Стенната розетка е пасивна - само пренася сигнала. Портът „стена“ е кабелът в стената (към пач панела), портът „розетка“ е мястото, където включваш устройство.', 'A wall outlet is passive - it only carries the signal. The "wall" port is the cable inside the wall (to the patch panel), the "socket" port is where you plug in a device.'))}
        <ul class="sim-ports-list"><li>${esc(L('Стена', 'Wall'))}: ${esc(simConnText(d, 0))}</li><li>${esc(L('Розетка', 'Socket'))}: ${esc(simConnText(d, 1))}</li></ul>`;
    } else {
      body += `${note(L('Пач панелът е пасивен: задният порт (тил) е кабелът от стената, предният е мястото за кратък пач кабел към суича. Порт N отзад = порт N отпред. Свързването от розетка към панела използва тил, от суич - предна страна.', 'A patch panel is passive: the back port is the cable from the wall, the front is where a short patch cord goes to the switch. Port N at the back = port N at the front. Connecting from an outlet uses the back, from a switch the front.'))}<ul class="sim-ports-list">`;
      for (let i = 0; i < 12; i++) {
        const back = simLinksAt(S, d.id, 2 * i).length, front = simLinksAt(S, d.id, 2 * i + 1).length;
        if (back || front) body += `<li>${esc(L('Порт ', 'Port ') + (i + 1))}: ${esc(L('тил', 'back'))} ${esc(simConnText(d, 2 * i))} · ${esc(L('отпред', 'front'))} ${esc(simConnText(d, 2 * i + 1))}</li>`;
      }
      body += '</ul>';
    }
  } else if (role === 'wall') {
    body += `${note(L('Стената не е устройство в мрежата - тя само отслабва Wi-Fi сигнала между Access Point и устройствата, ако минава по линията между тях. Бетонът отслабва много повече от гипсокартона.', 'The wall is not a network device - it only weakens the Wi-Fi signal between an Access Point and devices if it crosses the line between them. Concrete weakens much more than drywall.'))}
      ${selBox(L('Материал', 'Material'), 'cfg.mat', d.cfg.mat, [['drywall', L('Гипсокартон (−3/−4 dB)', 'Drywall (−3/−4 dB)')], ['concrete', L('Бетон/тухли (−9/−14 dB)', 'Concrete/brick (−9/−14 dB)')]], 'enum')}
      ${selBox(L('Посока', 'Direction'), 'cfg.rot', d.cfg.rot, [['0', L('Хоризонтална', 'Horizontal')], ['90', L('Вертикална', 'Vertical')]], 'enum')}
      ${inp(L('Дължина (точки)', 'Length (points)'), 'cfg.wlen', d.cfg.wlen, { num: true, min: 40, max: 400 })}`;
  }

  const portsInfo = role === 'host' ? `<p class="hint">${esc(L('Връзка: ', 'Link: '))}${esc(simConnText(d, 0))}</p>` : '';
  box.innerHTML = `<h2>${esc(d.name)} <span class="muted">· ${esc(simTypeName(d.type))}</span></h2>
    ${inp(L('Име', 'Name'), 'name', d.name, {})}
    <div class="sim-body">${body}</div>${portsInfo}
    <div class="form-row" style="margin-top:14px"><button class="btn danger" type="button" data-act="deldev">${esc(L('Изтрий устройството', 'Delete device'))}</button></div>`;
  simIcons();
};