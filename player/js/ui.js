function renderMenuBlocks() {
  const touch = typeof isTouchDeviceGlobal === 'function' && isTouchDeviceGlobal();
  const onoff = (on, a, b) => `<span class="lm-tog${on ? ' on' : ''}"><i></i>${on ? (a || 'LIGADO') : (b || 'DESLIGADO')}</span>`;
  const meter = (v) => {
    const n = Math.round(v / 10);
    let h = '';
    for (let k = 0; k < 10; k++) h += `<i${k < n ? ' class="f"' : ''}></i>`;
    return `<span class="lm-meter">${h}</span><span class="lm-num">${v}</span>`;
  };
  const go = (txt) => `<span class="lm-go">${txt ? `<em>${txt}</em>` : ''}›</span>`;
  const row = (act, ico, label, right, o) => {
    o = o || {};
    return `<div class="menu-item lm-row${o.on ? ' on' : ''}${o.cls ? ' ' + o.cls : ''}" data-action="${act}">` +
      `<span class="lm-ico">${uiIco(ico)}</span>` +
      `<span class="lm-lbl">${label}${o.key && !touch ? `<b class="lm-key">${o.key}</b>` : ''}${o.sub ? `<small>${o.sub}</small>` : ''}</span>` +
      `<span class="lm-right">${right || ''}</span></div>`;
  };
  const head = (title, backAct) => `<div class="lm-head">` +
    (backAct ? `<div class="menu-item lm-back" data-action="${backAct}" aria-label="Voltar">${uiIco('back')}</div>` : '') +
    `<div class="menu-title">${title}</div></div>`;
  const list = (rows) => `<div class="lm-list">${rows}</div>`;
  const MODE_NAME = {
    PADRAO: 'Clássico',
    AOVIVO: 'Ao Vivo',
    KIDS: 'Kids',
    MUSICA: 'Música'
  };
  const cv = (k) => (configValues[k] != null ? configValues[k] : 50);
  const filtroOn = !document.body.classList.contains('no-crt-filter');
  const muted = typeof isMuted !== 'undefined' && isMuted;
  const fs = document.body.classList.contains('fs-mode') || !!document.fullscreenElement;
  const timerMin = sleepTimerId && sleepTimerEndAt ? Math.max(1, Math.ceil((sleepTimerEndAt - Date.now()) / 60000)) : 0;
  const radio = (on) => `<span class="lm-radio${on ? ' on' : ''}">${on ? 'ATUAL' : ''}</span>`;
  let html = '';
  switch (menuScreen) {
    case 'root':
      html = head('MENU') + list(
        row('modos', 'modes', 'Modos', go(MODE_NAME[currentMode])) +
        row('funcoes', 'funcs', 'Funções', go()) +
        row('config', 'gear', 'Imagem', go()) +
        row('sair', 'exit', 'Sair', '', {
          cls: 'lm-dim'
        }));
      break;
    case 'modos':
      html = head('MODOS', 'back-root') + list(
        row('mode-padrao', 'tv', 'Clássico', radio(currentMode === 'PADRAO'), {
          on: currentMode === 'PADRAO',
          key: 'C',
          sub: 'Maior variedade de programas'
        }) +
        row('mode-aovivo', 'clock', 'Ao Vivo', radio(currentMode === 'AOVIVO'), {
          on: currentMode === 'AOVIVO',
          key: 'A',
          sub: 'Segue o dia e a hora de agora'
        }) +
        row('mode-kids', 'balloon', 'Kids', radio(currentMode === 'KIDS'), {
          on: currentMode === 'KIDS',
          key: 'K',
          sub: 'Só desenhos e infantis'
        }) +
        row('mode-musica', 'music', 'Música', radio(currentMode === 'MUSICA'), {
          on: currentMode === 'MUSICA',
          key: 'Z',
          sub: 'Clipes clássicos dos anos 70, 80 e 90'
        }));
      break;
    case 'funcoes':
      html = head('FUNÇÕES', 'back-root') + list(
        row('func-clock', 'clock', 'Relógio', onoff(clockVisible), {
          key: 'R'
        }) +
        row('func-mute', muted ? 'mute' : 'sound', 'Som', onoff(!muted, 'LIGADO', 'MUDO'), {
          key: 'M'
        }) +
        row('func-fullscreen', 'full', 'Tela cheia', onoff(fs), {
          key: 'F'
        }) +
        row('func-timer', 'timer', 'Sleep timer', timerMin ? go(timerMin + ' min') : go('desligado'), {
          key: 'S'
        }) +
        row('func-info', 'info', 'Info do canal', go(), {
          key: 'I'
        }));
      break;
    case 'config':
      html = head('IMAGEM', 'back-root') + list(
        row('config-filtro', 'crt', 'Filtro retrô', onoff(filtroOn)) +
        row('config-contraste', 'contrast', 'Contraste', meter(cv('contraste'))) +
        row('config-brilho', 'sun', 'Brilho', meter(cv('brilho'))) +
        row('config-cor', 'color', 'Cor', meter(cv('cor'))) +
        row('config-nitidez', 'sharp', 'Nitidez', meter(cv('nitidez'))) +
        row('config-reset', 'reset', 'Valores de fábrica', go(), {
          cls: 'lm-dim'
        }));
      break;
    case 'timer':
      html = head('SLEEP TIMER', 'funcoes') + list(
        (timerMin ? `<div class="lm-note">A TV desliga em <b>${timerMin} min</b></div>` : `<div class="lm-note">Escolha em quanto tempo a TV desliga sozinha</div>`) +
        row('timer-30', 'timer', '30 minutos', go()) +
        row('timer-60', 'timer', '1 hora', go()) +
        row('timer-90', 'timer', '1 hora e meia', go()) +
        (sleepTimerId ? row('timer-cancel', 'cancel', 'Desligar o timer', go(), {
          cls: 'lm-dim'
        }) : ''));
      break;
    default:
      return false;
  }
  menuEl.innerHTML = html;
  return true;
}

var salaCtx = null;
let srvClicks = 0,
  srvClickAt = 0;

function srvUso() {
  try {
    return parseInt(localStorage.getItem('tv90_uso_min') || '0', 10) || 0;
  } catch (e) {
    return 0;
  }
}
setInterval(() => {
  try {
    if (powered && !document.hidden) localStorage.setItem('tv90_uso_min', String(srvUso() + 1));
  } catch (e) {}
}, 60000);

function srvSerie() {
  let s = '';
  try {
    s = localStorage.getItem('tv90_serie') || '';
  } catch (e) {}
  if (!/^BR90-\d{6}$/.test(s)) {
    s = 'BR90-' + String(Math.floor(100000 + Math.random() * 900000));
    try {
      localStorage.setItem('tv90_serie', s);
    } catch (e) {}
  }
  return s;
}
let srvBars = false,
  srvOsc = null;

function srvBarsStart() {
  if (srvBars) return;
  srvBars = true;
  let el = document.getElementById('srvBars');
  if (!el) {
    el = document.createElement('div');
    el.id = 'srvBars';
    el.innerHTML = '<div class="sb-top"><i></i><i></i><i></i><i></i><i></i><i></i><i></i></div><div class="sb-bot"><i></i><i></i><i></i><i></i><i></i><i></i><i></i></div><div class="sb-txt">TV 90 · TESTE DE IMAGEM</div>';
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      srvBarsStop();
    });
    (document.getElementById('screen') || document.body).appendChild(el);
  }
  el.style.display = 'block';
  try {
    const ctx = ensureAudio();
    if (ctx) {
      const o = ctx.createOscillator(),
        g = ctx.createGain();
      o.type = 'sine';
      o.frequency.value = 1000;
      g.gain.value = 0.045;
      o.connect(g);
      g.connect(ctx.destination);
      o.start();
      srvOsc = {
        o,
        g
      };
    }
  } catch (e) {}
}

function srvBarsStop() {
  if (!srvBars) return;
  srvBars = false;
  const el = document.getElementById('srvBars');
  if (el) el.style.display = 'none';
  if (srvOsc) {
    try {
      srvOsc.o.stop();
      srvOsc.o.disconnect();
      srvOsc.g.disconnect();
    } catch (e) {}
    srvOsc = null;
  }
}
window.addEventListener('keydown', (e) => {
  if (srvBars && (e.key === 'Escape' || e.key === 'Backspace')) {
    e.preventDefault();
    e.stopImmediatePropagation();
    srvBarsStop();
  }
}, true);
Object.assign(UI_ICO, {
  games: '<rect x="2.5" y="7" width="19" height="11" rx="5"/><path d="M7 11v3M5.5 12.5h3"/><circle cx="15.5" cy="11.5" r="1"/><circle cx="18" cy="13.5" r="1"/>',
  picture: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="8.5" cy="10" r="1.6"/><path d="M4 17l5-4.5 3.5 3 3-2.5L20 17"/>',
  power: '<path d="M12 3v8"/><path d="M6.3 6.8a8 8 0 1 0 11.4 0"/>',
  ping: '<rect x="3" y="5" width="2" height="7" rx="1"/><rect x="19" y="12" width="2" height="7" rx="1"/><circle cx="12" cy="11" r="1.6"/><path d="M12 3v18" stroke-dasharray="2 2.5"/>',
  snake: '<path d="M4 18h8a3 3 0 0 0 0-6H8a3 3 0 0 1 0-6h10"/><circle cx="19" cy="6" r="1.2"/>',
  car: '<path d="M5 16l1.5-5a2 2 0 0 1 2-1.5h7a2 2 0 0 1 2 1.5L19 16"/><rect x="3" y="15" width="18" height="4" rx="1.5"/><circle cx="7" cy="19.5" r="1.5"/><circle cx="17" cy="19.5" r="1.5"/>',
  lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  keys: '<rect x="2.5" y="6" width="19" height="12" rx="2"/><path d="M6.5 10h1M10.5 10h1M14.5 10h1M7 14h10"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.6 9.4a2.5 2.5 0 1 1 3.4 2.4c-.6.3-1 .8-1 1.5v.4M12 17.2v.3"/>',
  film: '<rect x="3" y="9" width="18" height="11" rx="1.5"/><path d="M3 9l1.6-4.4h15.4L21 9M8.3 4.6 7 9M13.3 4.6 12 9M18.3 4.6 17 9"/>',
  trophy: '<path d="M8 4h8v5a4 4 0 0 1-8 0z"/><path d="M8 6H5v1a3 3 0 0 0 3 3M16 6h3v1a3 3 0 0 1-3 3M12 13v3.5M8.5 20h7M10 16.5h4V20h-4z"/>',
  phone: '<rect x="7" y="2.5" width="10" height="19" rx="2"/><path d="M11 18.5h2"/>',
  crop: '<path d="M7 3v14h14"/><path d="M3 7h14v14"/>',
  reload: '<path d="M20 12a8 8 0 1 1-2.3-5.6"/><path d="M20 4v4h-4"/>',
  tag: '<path d="M4 4h7l9 9-7 7-9-9z"/><circle cx="8" cy="8" r="1.3"/>',
  top: '<path d="M10.4 2.5h3.2v2.6h-3.2z"/><path d="M12 5.1c-4.2 0-7.2 2.2-7.2 5.2 0 3.7 4.3 6.5 6.3 10.2h1.8c2-3.7 6.3-6.5 6.3-10.2 0-3-3-5.2-7.2-5.2z"/><path d="M5.3 8.4c4.2 1.3 9.2 1.3 13.4 0"/><path d="M7.2 13.8c3 .9 6.6.9 9.6 0"/><path d="M12 20.5v2"/>',
  antenna: '<circle cx="12" cy="6.2" r="1.7"/><path d="M11.3 8L7 22M12.7 8L17 22"/><path d="M10.2 12.5l5.4 5.2M13.8 12.5l-5.4 5.2M9.2 17.7h5.6"/><path d="M8.3 3.4a4.6 4.6 0 0 0 0 5.6M5.6 1.8a7.8 7.8 0 0 0 0 8.8M15.7 3.4a4.6 4.6 0 0 1 0 5.6M18.4 1.8a7.8 7.8 0 0 1 0 8.8"/>',
  gear: '<path d="M10.2 5.2L10.4 2.5L13.6 2.5L13.8 5.2L15.5 5.9L17.6 4.2L19.8 6.4L18.1 8.5L18.8 10.2L21.5 10.4L21.5 13.6L18.8 13.8L18.1 15.5L19.8 17.6L17.6 19.8L15.5 18.1L13.8 18.8L13.6 21.5L10.4 21.5L10.2 18.8L8.5 18.1L6.4 19.8L4.2 17.6L5.9 15.5L5.2 13.8L2.5 13.6L2.5 10.4L5.2 10.2L5.9 8.5L4.2 6.4L6.4 4.2L8.5 5.9z"/><circle cx="12" cy="12" r="3.2"/>'
});

function umModel(scr) {
  const S = salaCtx,
    cast = !!(S && S.CAST),
    tvl = !!(S && S.TVLEVE),
    chromecast = cast && !tvl;
  const touch = typeof isTouchDeviceGlobal === 'function' && isTouchDeviceGlobal();
  const muted = typeof isMuted !== 'undefined' && isMuted;
  const clockOn = S ? !!S.clockOn() : !!clockVisible;
  const fs = document.body.classList.contains('fs-mode') || !!document.fullscreenElement;
  const timerMin = sleepTimerId && sleepTimerEndAt ? Math.max(1, Math.ceil((sleepTimerEndAt - Date.now()) / 60000)) : 0;
  const filtroOn = !document.body.classList.contains('no-crt-filter');
  const cv = (k) => (configValues[k] != null ? configValues[k] : 50);
  const st = (on, a, b) => (on ? (a || 'LIGADO') : (b || 'DESLIGADO'));
  const T = (act, ico, label, sub, o) => Object.assign({
    act,
    ico,
    label,
    sub: sub || ''
  }, o || {});
  const back = (act, label) => ({
    act: act || 'back-root',
    label: label || 'VOLTAR'
  });
  switch (scr) {
    case 'root': {
      const t = [T('modos', 'modes', 'Modos', 'Escolha o modo de funcionamento da sua TV')];
      t.push(T('especial', 'film', 'Sessão Especial', _especialState ? ('Ativo: ' + _especialState.label) : 'Travar programa, gênero ou maratona', {
        on: !!_especialState,
        tag: _especialState ? 'ATIVO' : ''
      }));
      t.push(T('funcoes', 'funcs', 'Funções', 'Tela cheia, Relógio, Timer, Info...'));
      if (!chromecast) t.push(T('config', 'picture', 'Imagem', 'Contraste, Brilho, Cor, Nitidez...'));
      t.push(T('geral', 'gear', 'Config', 'Configurações gerais'));
      if (!cast) t.push(T('sair', 'exit', 'Sair', ''));
      return {
        title: 'MENU',
        cols: 3,
        items: t
      };
    }
    case 'modos': {
      const m = (id, act, ico, label, sub) => T(act, ico, label, sub, {
        on: currentMode === id,
        cur: currentMode === id,
        tag: currentMode === id ? 'ATUAL' : ''
      });
      return {
        title: 'MODOS',
        cols: 2,
        items: [
          m('PADRAO', 'mode-padrao', 'tv', 'Clássico', 'Maior variedade de programas'),
          m('AOVIVO', 'mode-aovivo', 'antenna', 'Ao Vivo', 'Curta a programação de acordo com o dia e a hora que você está assistindo'),
          m('KIDS', 'mode-kids', 'top', 'Kids', 'Uma seleção com os melhores programas infantis e desenhos animados'),
          m('MUSICA', 'mode-musica', 'music', 'Música', 'Clipes dos anos 70, 80 e 90')
        ],
        back: (S && S.modesDirect()) ? back('sair', 'FECHAR') : back()
      };
    }
    case 'funcoes': {
      const t = [];
      if (!S) t.push(T('func-fullscreen', 'full', 'Tela cheia', st(fs), {
        on: fs,
        sv: 1
      }));
      else if (tvl) {
        if (!S.tvFsNo()) {
          const on = S.tvFsOn();
          t.push(T('sala-tvfs', 'full', 'Tela cheia', st(on), {
            on,
            sv: 1,
            note: (!on && S.tvFsNeedKey()) ? 'Aperte qualquer tecla do controle da sua TV' : ''
          }));
        }
      } else if (!cast) t.push(T('sala-visual', S.visual() === 'sala' ? 'tv' : 'full', 'Visual', S.visual() === 'sala' ? 'TV na sala' : 'Tela cheia', {
        sv: 1
      }));
      t.push(T('func-clock', 'clock', 'Relógio', st(clockOn), {
        on: clockOn,
        sv: 1
      }));
      t.push(T('func-mute', muted ? 'mute' : 'sound', 'Som', st(!muted, 'LIGADO', 'MUDO'), {
        on: !muted,
        sv: 1
      }));
      t.push(T('func-timer', 'timer', 'Sleep timer', timerMin ? 'Desliga em ' + timerMin + ' min' : 'Desligado', {
        on: !!timerMin,
        sv: 1
      }));
      t.push(T('func-info', 'info', 'Info do canal', 'Canal e programa'));
      if (!cast) t.push(T('sair', 'exit', 'Sair', ''));
      return {
        title: 'FUNÇÕES',
        cols: 3,
        items: t,
        back: back()
      };
    }
    case 'especial': {
      const curShow = getCurrentShowName();
      const items = [
        T('esp-lock-show', 'lock', 'Travar neste programa', curShow || 'Sem programa identificado', {
          dis: !curShow,
          sv: true
        }),
        T('esp-tipos', 'tag', 'Filtrar tipo neste canal', 'Escolher gênero do canal atual'),
        T('esp-maratona', 'film', 'Escolher programa', 'Maratona de qualquer programa da TV')
      ];
      if (_especialState) {
        items.push(T('esp-exit', 'exit', 'Sair da Sessão Especial', 'Voltar para a TV ao vivo'));
      }
      return {
        title: 'SESSÃO ESPECIAL',
        cols: 2,
        items,
        back: back()
      };
    }
    case 'esp-tipos': {
      const tipos = getEspecialTipoLabels(currentChannel);
      const items = tipos.length
        ? tipos.map(it => T('esp-tipo:' + it.tipo, 'tag', it.label, '', {
            rk: 'txt',
            right: it.count + (it.count === 1 ? ' vídeo' : ' vídeos')
          }))
        : [T('cfg-none', 'tag', 'Nenhum tipo cadastrado', 'Este canal ainda não tem tipos definidos', { dis: true })];
      return {
        title: 'FILTRAR TIPO',
        cols: 1,
        items,
        back: back('especial', 'VOLTAR')
      };
    }
    case 'esp-maratona': {
      const progs = getAllEspecialPrograms(_especialAllChannels);
      const toggleItem = T('esp-toggle-all', 'antenna', 'Mostrar todos os canais', _especialAllChannels ? 'Mostrando programas de toda a TV' : 'Mostrando apenas deste canal', {
        rk: 'tog',
        on: _especialAllChannels,
        right: st(_especialAllChannels)
      });
      const progItems = progs.length
        ? progs.map((p, idx) => T('esp-prog:' + idx, 'film', p.name, '', {
            rk: 'txt',
            right: p.count + (p.count === 1 ? ' vídeo' : ' vídeos')
          }))
        : [T('cfg-none', 'film', 'Nenhum programa encontrado', 'Cadastre o nome dos programas no /lista/', { dis: true })];
      return {
        title: 'ESCOLHER PROGRAMA',
        cols: 1,
        items: [toggleItem, ...progItems],
        back: back('especial', 'VOLTAR')
      };
    }
    case 'config':
      return {
        title: 'IMAGEM', cols: 1, items: [
          ...((tvl && S.tvSala() !== null) ? [T('cfg-tvsala', 'tv', 'Modo: TV da Sala', '', {
            rk: 'tog',
            on: S.tvSala(),
            right: st(S.tvSala())
          })] : []),
          T('config-filtro', 'crt', 'Filtro retrô', '', {
            rk: 'tog',
            on: filtroOn,
            right: st(filtroOn)
          }),
          T('config-contraste', 'contrast', 'Contraste', '', {
            rk: 'meter',
            v: cv('contraste')
          }),
          T('config-brilho', 'sun', 'Brilho', '', {
            rk: 'meter',
            v: cv('brilho')
          }),
          T('config-cor', 'color', 'Cor', '', {
            rk: 'meter',
            v: cv('cor')
          }),
          T('config-nitidez', 'sharp', 'Nitidez', '', {
            rk: 'meter',
            v: cv('nitidez')
          }),
          T('config-reset', 'reset', 'Valores de fábrica', '', {
            rk: 'go'
          })
        ], back: back()
      };
    case 'geral': {
      const t = [];
      if (tvl && S.formato() !== null) t.push(T('cfg-formato', 'crop', 'Formato da tela', 'Bordas pretas ou tela preta? Troque aqui', {
        rk: 'txt',
        right: FMT_NOMES[S.formato()] || 'Original'
      }));
      else if (!cast && !document.body.classList.contains('sala-tv') && !document.body.classList.contains('tv90-app')) t.push(T('cfg-formato', 'crop', 'Formato da tela', '', {
        rk: 'txt',
        right: FMT_NOMES[fmtGet()]
      }));
      if (!cast && fundoOk()) t.push(T('cfg-fundo', 'color', 'Cor de fundo', '', {
        rk: 'txt',
        right: FUNDO_NOMES[fundoGet()]
      }));
      if (S && S.PAIR_ON) t.push(T('sala-parear', 'phone', 'Conectar celular', '', {
        rk: 'go'
      }));
      if (S && !cast) t.push(T('sala-teclas', 'keys', 'Testar controle', '', {
        rk: 'go'
      }));
      if (tvl) t.push(T('cfg-reload', 'reload', 'Recarregar a TV', 'Volta pra tela do QR Code', {
        rk: 'go'
      }));
      t.push(T('cfg-cortexto', 'color', 'Cor do texto', '', {
        rk: 'txt',
        right: corTextoBranco() ? 'BRANCO' : 'VERDE'
      }));
      {
        const sm = salvaModoOn();
        t.push(T('cfg-salvamodo', 'tv', 'Salvar modo', 'A TV volta no modo em que você parou', {
          rk: 'tog',
          on: sm,
          right: st(sm)
        }));
      } {
        const realistic = !!more_realistic_broadcast;
        t.push(T('cfg-realistic-broadcast', 'antenna', 'Transmissão mais realista', 'Os canais continuam sua programação enquanto você zapeia', {
          rk: 'tog',
          on: realistic,
          right: st(realistic)
        }));
      } {
        const randomStart = !!random_initial_broadcast_position;
        t.push(T('cfg-random-broadcast-start', 'film', 'Iniciar em ponto aleatório', 'O primeiro vídeo começa em um ponto aleatório da duração', {
          rk: 'tog',
          on: randomStart,
          right: st(randomStart)
        }));
      } {
        const comOn = !!commercials_enabled;
        t.push(T('cfg-commercials', 'film', 'Comerciais aleatórios', 'Exibe comerciais aleatórios a cada 10 a 15 minutos', {
          rk: 'tog',
          on: comOn,
          right: st(comOn)
        }));
      } {
        const persistentChannelOsd = !!channel_osd_persistent;
        t.push(T('cfg-channel-osd-persistent', 'antenna', 'OSD permanente do canal', 'Mantém o nome do canal no canto superior esquerdo durante a reprodução', {
          rk: 'tog',
          on: persistentChannelOsd,
          right: st(persistentChannelOsd)
        }));
      } {
        const som = btnSoundOn();
        t.push(T('cfg-click', som ? 'sound' : 'mute', 'Som dos botões', '', {
          rk: 'tog',
          on: som,
          right: som ? 'COM SOM' : 'SEM SOM'
        }));
      } {
        const cs = chiadoSomOn();
        t.push(T('cfg-chiado', cs ? 'sound' : 'mute', 'Som do chiado', '', {
          rk: 'tog',
          on: cs,
          right: cs ? 'COM SOM' : 'SEM SOM'
        }));
      }
      t.push(T('cfg-tvreset', 'reset', 'Resetar a TV', 'Apaga conquistas e dados deste aparelho', {
        rk: 'go'
      }));
      t.push(T('cfg-ver', 'tag', 'Versão da TV 90', '', {
        rk: 'txt',
        right: srvClicks >= 15 ? 'faltam ' + (20 - srvClicks) + '…' : 'v' + (window.TV90_BRAIN_VER || '?')
      }));
      return {
        title: 'CONFIG',
        cols: 1,
        items: t,
        back: back()
      };
    }
    case 'servico': {
      const min = srvUso(),
        hrs = Math.floor(min / 60);
      const prog = (typeof loadAchProgress === 'function' ? (loadAchProgress().channelsPassed || 0) : 0);
      const txt = (l, r, ico) => T('cfg-none', ico || 'info', l, '', {
        rk: 'txt',
        right: r
      });
      return {
        title: 'MODO TÉCNICO',
        cols: 1,
        note: 'Uso exclusivo da assistência técnica autorizada',
        items: [
          txt('Modelo', 'TV90-2090 CRT', 'tv'),
          txt('Nº de série', srvSerie(), 'tag'),
          txt('Tempo de uso', hrs + ' h ' + (min % 60) + ' min', 'clock'),
          txt('Programas sintonizados', String(prog), 'antenna'),
          txt('Tubo de imagem', Math.max(61, 99 - Math.floor(hrs / 10)) + '% de vida', 'picture'),
          txt('Alta tensão', '25,3 kV · OK', 'sun'),
          txt('Chassi', 'v' + (window.TV90_BRAIN_VER || '?'), 'gear'),
          T('srv-barras', 'crt', 'Teste de imagem', '', {
            rk: 'go'
          })
        ],
        back: back('geral')
      };
    }
    case 'timer': {
      const t = [T('timer-30', 'timer', '30 minutos', '', {
        rk: 'go'
      }), T('timer-60', 'timer', '1 hora', '', {
        rk: 'go'
      }), T('timer-90', 'timer', '1 hora e meia', '', {
        rk: 'go'
      })];
      if (sleepTimerId) t.push(T('timer-cancel', 'cancel', 'Desligar o timer', '', {
        rk: 'go'
      }));
      return {
        title: 'SLEEP TIMER',
        cols: 1,
        note: timerMin ? 'A TV desliga em ' + timerMin + ' min' : 'Escolha em quanto tempo a TV desliga sozinha',
        items: t,
        back: back('funcoes')
      };
    }
    case 'reset':
      return {
        title: 'FÁBRICA', cols: 1, note: 'Voltar contraste, brilho, cor, nitidez e filtro aos valores de fábrica?', items: [
          T('reset-yes', 'reset', 'Sim, restaurar', '', {
            rk: 'go'
          }), T('config', 'cancel', 'Não', '', {
            rk: 'go',
            cur: true
          })
        ]
      };
    case 'reset-done':
      return {
        title: 'PRONTO!', cols: 1, note: 'Valores de fábrica restaurados.', items: [], back: back('config')
      };
    case 'tvreset':
      return {
        title: 'RESETAR A TV', cols: 1, note: 'Isso apaga deste aparelho: as conquistas, os dados de navegação (canal e modo lembrados, vídeos já vistos) e todos os ajustes. Não dá pra desfazer. Resetar mesmo?', items: [
          T('tvreset-yes', 'reset', 'Sim, apagar tudo', '', {
            rk: 'go'
          }), T('geral', 'cancel', 'Não', '', {
            rk: 'go',
            cur: true
          })
        ]
      };
  }
  return null;
}

function renderUM() {
  const m = umModel(menuScreen);
  if (m && menuOpen) trackMenuPage(menuScreen);
  if (!m) return false;
  const S = salaCtx,
    cols = m.cols || 1;
  const svg = (k) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${UI_ICO[k] || ''}</svg>`;
  const meter = (v) => {
    const n = Math.round(v / 10);
    let h = '';
    for (let k = 0; k < 10; k++) h += `<i${k < n ? ' class="f"' : ''}></i>`;
    return `<span class="lm-meter">${h}</span><span class="lm-num">${v}</span>`;
  };
  const right = (it) => it.rk === 'tog' ? `<span class="lm-tog${it.on ? ' on' : ''}"><i></i>${it.right}</span>` :
    it.rk === 'meter' ? meter(it.v) : it.rk === 'txt' ? `<span class="um-txt">${it.right || ''}</span>` : `<span class="lm-go">›</span>`;
  const cls = (it) => `${it.on ? ' on' : ''}${it.cur ? ' current' : ''}${it.dis ? ' menu-disabled' : ''}`;
  let h = `<div class="um-panel"><div class="um-head"><div class="menu-title">${m.title}</div></div>`;
  if (m.note) h += `<div class="um-note">${m.note}</div>`;
  if (cols > 1) {
    h += `<div class="um-grid um-c${cols}${m.items.length <= cols ? ' um-r1' : ''}">` + m.items.map((it) =>
      `<div class="menu-item um-tile${cls(it)}" data-action="${it.act}"${it.note ? ` data-note="${it.note}"` : ''}>${it.tag ? `<i class="um-tag">${it.tag}</i>` : ''}` +
      `<span class="um-ico">${svg(it.ico)}</span><span class="um-lbl${/\S{11,}/.test(it.label) ? ' lg' : ''}">${it.label}</span>${(it.sub && it.sv) ? `<span class="um-sub">${it.sub}</span>` : ''}${it.note ? `<span class="um-nt">${it.note}</span>` : ''}</div>`).join('') + `</div>`;
  } else {
    h += `<div class="lm-list um-list">` + m.items.map((it) =>
      `<div class="menu-item lm-row um-row${cls(it)}" data-action="${it.act}"><span class="lm-ico">${svg(it.ico)}</span>` +
      `<span class="lm-lbl">${it.label}${it.sub ? `<small>${it.sub}</small>` : ''}</span><span class="lm-right">${right(it)}</span></div>`).join('') + `</div>`;
  }
  if (m.back) h += `<div class="menu-item um-back" data-action="${m.back.act}">${svg('back')}<span>${m.back.label}</span></div>`;
  menuEl.innerHTML = h + `</div>`;
  const els = menuEl.querySelectorAll('.menu-item');
  m.items.forEach((it, i) => {
    if (els[i]) els[i]._um = it;
  });
  if (m.back && els.length) els[els.length - 1]._um = {
    back: 1,
    label: m.back.label,
    ico: 'back'
  };
  menuEl._um = m;
  menuEl.dataset.cols = (S && S.CAST) ? 1 : cols;
  if (_fundoAponta) {
    const el = menuEl.querySelector('[data-action="cfg-fundo"]');
    if (el) el.classList.add('um-aponta');
  }
  return true;
}

function renderMenu() {
  menuEl.dataset.screen = menuScreen;
  const blocks = renderUM();
  menuEl.classList.toggle('um', !!blocks);
  menuEl.classList.remove('mb');
  if (menuOpen) document.body.classList.add('tv-menu-open');
  if (blocks) {
    attachMenuHandlers();
    return;
  }
  if (menuScreen === 'root') {
    menuEl.innerHTML = `
      <div class="menu-title">MENU</div>
      <div class="menu-list">
        <div class="menu-item" data-action="modos">
          <span class="icon">${ICONS.modos}</span>MODOS
        </div>
        <div class="menu-item" data-action="funcoes">
          <span class="icon">${ICONS.funcoes}</span>FUNÇÕES
        </div>
        <div class="menu-item" data-action="config">
          <span class="icon">${ICONS.config}</span>CONFIGURAÇÕES
        </div>
        <div class="menu-item" data-action="sair">
          <span class="icon">${ICONS.sair}</span>SAIR
        </div>
      </div>
    `;
  } else if (menuScreen === 'modos') {
    menuEl.innerHTML = `
      <div class="menu-title">MODOS</div>
      <div class="menu-mode-boxes">
        <div class="menu-item menu-mode-box ${currentMode === 'PADRAO' ? 'current' : ''}" data-action="mode-padrao">
          <span class="mode-name">CLÁSSICO${currentMode === 'PADRAO' ? ' <span class="mode-now">• ATUAL</span>' : ''}</span>
          <span class="mode-desc">Maior variedade de conteúdo ao navegar pelos canais.</span>
        </div>
        <div class="menu-item menu-mode-box ${currentMode === 'AOVIVO' ? 'current' : ''}" data-action="mode-aovivo">
          <span class="mode-name">AO VIVO${currentMode === 'AOVIVO' ? ' <span class="mode-now">• ATUAL</span>' : ''}</span>
          <span class="mode-desc">Os programas seguem o dia e a hora em que você está assistindo.</span>
        </div>
        <div class="menu-item menu-mode-box ${currentMode === 'KIDS' ? 'current' : ''}" data-action="mode-kids">
          <span class="mode-name">KIDS${currentMode === 'KIDS' ? ' <span class="mode-now">• ATUAL</span>' : ''}</span>
          <span class="mode-desc">Apenas desenhos e programas infantis.</span>
        </div>
        <div class="menu-item menu-mode-box ${currentMode === 'MUSICA' ? 'current' : ''}" data-action="mode-musica">
          <span class="mode-name">MÚSICA${currentMode === 'MUSICA' ? ' <span class="mode-now">• ATUAL</span>' : ''}</span>
          <span class="mode-desc">Videoclipes clássicos dos anos 70, 80 e 90, um atrás do outro.</span>
        </div>
      </div>
      <div class="menu-item menu-item-centered menu-back" data-action="back-root">
        <span class="icon">${ICONS.voltar}</span>VOLTAR
      </div>
    `;
  } else if (menuScreen === 'funcoes') {
    menuEl.innerHTML = `
      <div class="menu-title">FUNÇÕES</div>
      <div class="menu-functions-intro">Use as teclas ou clique na opção desejada:</div>
      <div class="menu-list">
        <div class="menu-item menu-func" data-action="func-fullscreen">
          <span class="key">T</span><span>TELA CHEIA</span>
        </div>
        <div class="menu-item menu-func" data-action="func-clock">
          <span class="key">R</span><span>Relógio</span>
        </div>
        <div class="menu-item menu-func" data-action="func-info">
          <span class="key">I</span><span>Info do canal</span>
        </div>
        <div class="menu-item menu-func" data-action="func-mute">
          <span class="key">M</span><span>Mute</span>
        </div>
        <div class="menu-item menu-func" data-action="func-timer">
          <span class="key">S</span><span>Sleep Timer</span>
        </div>
        <div class="menu-item menu-func" data-action="back-root">
          <span class="icon">${ICONS.voltar}</span>VOLTAR
        </div>
      </div>
    `;
  } else if (menuScreen === 'config') {
    menuEl.innerHTML = `
      <div class="menu-title">CONFIGURAÇÕES</div>
      <div class="menu-list menu-config-list">
        <div class="menu-item menu-config-option" data-action="config-contraste">Contraste</div>
        <div class="menu-item menu-config-option" data-action="config-brilho">Brilho</div>
        <div class="menu-item menu-config-option" data-action="config-cor">Cor</div>
        <div class="menu-item menu-config-option" data-action="config-nitidez">Nitidez</div>
        <div class="menu-item menu-config-option" data-action="config-filtro">Filtro</div>
        <div class="menu-item menu-config-option" data-action="config-reset">Voltar às configurações de fábrica</div>
        <div class="menu-item menu-item-centered" data-action="back-root" style="margin-top: 1cqw;">
          <span class="icon">${ICONS.voltar}</span>VOLTAR
        </div>
      </div>
    `;
  } else if (menuScreen === 'reset') {
    menuEl.innerHTML = `
      <div class="menu-title">FÁBRICA</div>
      <div class="menu-reset-text">Voltar contraste, brilho, cor, nitidez e filtro aos valores de fábrica?</div>
      <div class="menu-reset-btns">
        <div class="menu-item menu-reset-btn" data-action="reset-yes">SIM</div>
        <div class="menu-item menu-reset-btn" data-action="config">NÃO</div>
      </div>
    `;
  } else if (menuScreen === 'reset-done') {
    menuEl.innerHTML = `
      <div class="menu-title">PRONTO!</div>
      <div class="menu-reset-text">Configurações de fábrica restauradas.</div>
      <div class="menu-item menu-item-centered menu-back" data-action="config">
        <span class="icon">${ICONS.voltar}</span>VOLTAR
      </div>
    `;
  } else if (menuScreen === 'timer') {
    const hasActiveTimer = !!sleepTimerId;
    menuEl.innerHTML = `
      <div class="menu-title">SLEEP TIMER</div>
      <div class="menu-timer-desc">Desliga a TV automaticamente:</div>
      <div class="menu-list">
        <div class="menu-item menu-func" data-action="timer-30">
          <span class="key">30</span><span>30 minutos</span>
        </div>
        <div class="menu-item menu-func" data-action="timer-60">
          <span class="key">60</span><span>60 minutos</span>
        </div>
        <div class="menu-item menu-func" data-action="timer-90">
          <span class="key">90</span><span>90 minutos</span>
        </div>
        ${hasActiveTimer ? `
        <div class="menu-item menu-func" data-action="timer-cancel" style="color:#ff8080;">
          <span class="key" style="color:#ff5050;border-color:#ff5050;">X</span><span>Cancelar timer ativo</span>
        </div>` : ''}
        <div class="menu-item menu-item-centered lm-back" data-action="back-root" style="margin-top: 1cqw;">
          <span class="icon">${ICONS.voltar}</span>VOLTAR
        </div>
      </div>
    `;
  }
  attachMenuHandlers();
}

function renderConfigRow(key, label) {
  const v = configValues[key];
  return `
    <div class="menu-config-row">
      <span class="label">${label}</span>
      <div class="ctrl">
        <button data-config-dec="${key}" aria-label="Diminuir ${label}">−</button>
        <div class="bar"><div class="bar-fill" style="width: ${v}%;"></div></div>
        <button data-config-inc="${key}" aria-label="Aumentar ${label}">+</button>
        <span class="value">${v}</span>
      </div>
    </div>
  `;
}

function attachMenuHandlers() {
  menuEl.querySelectorAll('.menu-item').forEach(el => {
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      const action = el.dataset.action;
      handleMenuAction(action);
    });
  });
  menuEl.querySelectorAll('[data-config-inc]').forEach(b => {
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      const k = b.dataset.configInc;
      configValues[k] = Math.min(100, configValues[k] + 10);
      applyConfigFilters();
      renderMenu();
    });
  });
  menuEl.querySelectorAll('[data-config-dec]').forEach(b => {
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      const k = b.dataset.configDec;
      configValues[k] = Math.max(0, configValues[k] - 10);
      applyConfigFilters();
      renderMenu();
    });
  });
}

function handleMenuAction(action) {
  if (menuEl.classList.contains('um')) {
    const elA = Array.prototype.find.call(menuEl.querySelectorAll('.menu-item'), (x) => x.dataset.action === action);
    if (elA && elA.classList.contains('menu-disabled')) return;
    const again = () => {
      if (menuOpen) renderMenu();
    };
    const bottom = (act) => {
      closeMenu();
      const l = document.querySelector(`.site-menu [data-action="${act}"]`);
      if (l) l.click();
    };
    switch (action) {
      case 'func-clock':
        if (salaCtx) window.salaSetClock(!salaCtx.clockOn());
        else toggleClock();
        again();
        return;
      case 'func-mute':
        toggleMute();
        again();
        return;
      case 'func-fullscreen':
        toggleFullscreen();
        setTimeout(again, 350);
        setTimeout(again, 900);
        return;
      case 'config-filtro':
        toggleCrtFilter();
        again();
        return;
      case 'esp-lock-show':
        if (!getCurrentShowName()) return;
        closeMenu();
        startEspecialShow();
        return;
      case 'esp-exit':
        closeMenu();
        stopEspecial(false, true);
        return;
      case 'esp-toggle-all':
        _especialAllChannels = !_especialAllChannels;
        again();
        return;
      case 'cfg-crop':
        if (salaCtx) salaCtx.cropToggle();
        again();
        return;
      case 'cfg-fundo': {
        const o = ['', 'azul', 'amarelo', 'rosa'];
        fundoSet(o[(o.indexOf(fundoGet()) + 1) % o.length]);
        again();
        return;
      }
      case 'cfg-formato': {
        if (salaCtx && salaCtx.TVLEVE && salaCtx.formato() !== null) {
          const o = ['orig', 'zoom', 'estica', 'compat'];
          salaCtx.formatoSet(o[(o.indexOf(salaCtx.formato()) + 1) % o.length]);
        } else {
          const o = ['orig', 'zoom', 'estica'];
          fmtSet(o[(o.indexOf(fmtGet()) + 1) % o.length]);
        }
        again();
        return;
      }
      case 'cfg-tvsala':
        if (salaCtx) salaCtx.tvSalaToggle();
        again();
        return;
      case 'cfg-reload':
        try {
          window.parent.location.reload();
        } catch (e) {}
        return;
      case 'cfg-how':
        bottom('how');
        return;
      case 'cfg-shortcuts':
        bottom('shortcuts');
        return;
      case 'cfg-achievements':
        bottom('achievements');
        return;
      case 'cfg-credits':
        bottom('credits');
        return;
      case 'cfg-cortexto':
        corTextoSet(!corTextoBranco());
        again();
        return;
      case 'cfg-salvamodo':
        salvaModoSet(!salvaModoOn());
        again();
        return;
      case 'cfg-realistic-broadcast':
        moreRealisticBroadcastSet(!more_realistic_broadcast);
        again();
        return;
      case 'cfg-random-broadcast-start':
        randomInitialBroadcastPositionSet(!random_initial_broadcast_position);
        again();
        return;
      case 'cfg-commercials':
        commercialsSet(!commercials_enabled);
        again();
        return;
      case 'cfg-channel-osd-persistent':
        channelOsdPersistentSet(!channel_osd_persistent);
        again();
        return;
      case 'cfg-chiado':
        chiadoSomSet(!chiadoSomOn());
        again();
        return;
      case 'cfg-tvreset':
        menuScreen = 'tvreset';
        renderMenu();
        return;
      case 'tvreset-yes':
        tvResetar();
        return;
      case 'cfg-click':
        btnSoundSet(!btnSoundOn());
        if (btnSoundOn()) playClick();
        again();
        return;
      case 'cfg-none':
        return;
      case 'cfg-ver':
        if (Date.now() - srvClickAt > 4000) srvClicks = 0;
        srvClickAt = Date.now();
        srvClicks++;
        if (srvClicks >= 20) {
          srvClicks = 0;
          if (ACHIEVEMENTS.some((a) => a.id === 'tecnico')) unlockAchievement('tecnico');
          srvBarsStart();
          setTimeout(() => {
            srvBarsStop();
            menuScreen = 'servico';
            if (menuOpen) renderMenu();
          }, 750);
          return;
        }
        again();
        return;
      case 'srv-barras':
        closeMenu();
        srvBarsStart();
        return;
    }
  }
  if (typeof action === 'string' && action.startsWith('esp-tipo:')) {
    closeMenu();
    startEspecialTipo(action.slice(9));
    return;
  }
  if (typeof action === 'string' && action.startsWith('esp-prog:')) {
    closeMenu();
    startEspecialMaratona(Number(action.slice(9)));
    return;
  }
  switch (action) {
    case 'cfg-realistic-broadcast':
      moreRealisticBroadcastSet(!more_realistic_broadcast);
      renderMenu();
      break;
    case 'cfg-random-broadcast-start':
      randomInitialBroadcastPositionSet(!random_initial_broadcast_position);
      renderMenu();
      break;
    case 'cfg-commercials':
      commercialsSet(!commercials_enabled);
      renderMenu();
      break;
    case 'cfg-channel-osd-persistent':
      channelOsdPersistentSet(!channel_osd_persistent);
      renderMenu();
      break;
    case 'modos':
      menuScreen = 'modos';
      renderMenu();
      break;
    case 'funcoes':
      menuScreen = 'funcoes';
      renderMenu();
      break;
    case 'config':
      menuScreen = 'config';
      renderMenu();
      break;
    case 'especial':
      menuScreen = 'especial';
      renderMenu();
      break;
    case 'esp-tipos':
      menuScreen = 'esp-tipos';
      renderMenu();
      break;
    case 'esp-maratona':
      menuScreen = 'esp-maratona';
      renderMenu();
      break;
    case 'geral':
      menuScreen = 'geral';
      renderMenu();
      break;
    case 'sair':
      closeMenu();
      break;
    case 'back-root':
      menuScreen = 'root';
      renderMenu();
      break;
    case 'mode-padrao':
      closeMenu();
      setMode('PADRAO');
      break;
    case 'mode-aovivo':
      closeMenu();
      setMode('AOVIVO');
      break;
    case 'mode-kids':
      closeMenu();
      setMode('KIDS');
      break;
    case 'mode-musica':
      closeMenu();
      setMode('MUSICA');
      break;
    case 'func-fullscreen':
      closeMenu();
      toggleFullscreen();
      break;
    case 'func-crt':
      closeMenu();
      toggleCrtFilter();
      break;
    case 'func-clock':
      closeMenu();
      toggleClock();
      break;
    case 'func-info':
      closeMenu();
      showChannelOsd(3000);
      showVideoTitleOsd(3000);
      break;
    case 'func-mute':
      closeMenu();
      toggleMute();
      break;
    case 'func-sap':
      closeMenu();
      toggleCaptions();
      break;
    case 'func-timer':
      menuScreen = 'timer';
      renderMenu();
      break;
    case 'timer-30':
      closeMenu();
      startSleepTimer(30);
      break;
    case 'timer-60':
      closeMenu();
      startSleepTimer(60);
      break;
    case 'timer-90':
      closeMenu();
      startSleepTimer(90);
      break;
    case 'timer-cancel':
      closeMenu();
      cancelSleepTimer(false);
      break;
    case 'func-power':
      closeMenu();
      togglePower();
      break;
    case 'config-contraste':
      closeMenu();
      openConfigAdjuster('contraste', 'CONTRASTE');
      break;
    case 'config-brilho':
      closeMenu();
      openConfigAdjuster('brilho', 'BRILHO');
      break;
    case 'config-nitidez':
      closeMenu();
      openConfigAdjuster('nitidez', 'NITIDEZ');
      break;
    case 'config-cor':
      closeMenu();
      openConfigAdjuster('cor', 'COR');
      break;
    case 'config-filtro':
      closeMenu();
      openFilterSelector();
      break;
    case 'config-reset':
      menuScreen = 'reset';
      renderMenu();
      break;
    case 'reset-yes':
      configValues.contraste = 50;
      configValues.brilho = 50;
      configValues.cor = 50;
      configValues.nitidez = 50;
      document.body.classList.remove('no-crt-filter');
      applyConfigFilters();
      menuScreen = 'reset-done';
      renderMenu();
      break;
  }
}

function openMenu() {
  srvBarsStop();
  document.body.classList.add('tv-menu-open');
  if (!powered) return;
  menuOpen = true;
  menuScreen = 'root';
  renderMenu();
  menuEl.classList.add('visible');
}

function closeMenu() {
  _fundoAponta = false;
  document.body.classList.remove('tv-menu-open');
  menuOpen = false;
  menuEl.classList.remove('visible');
}

function toggleMenu() {
  playClick();
  if (menuOpen) closeMenu();
  else openMenu();
}

let digitBuffer = '';
let digitTimer = null;
const DIGIT_TIMEOUT_MS = 1200;

var noSignalOsdTimer = null;

function showNoSignalOsd(n, force) {
  if (isPoolMode() && !force) return;
  osdChannelEl.textContent = String(n).padStart(2, '0') + '  SEM SINAL';
  osdChannelEl.classList.add('osd-red', 'visible');
  if (chTimer) clearTimeout(chTimer);
  clearTimeout(noSignalOsdTimer);
  noSignalOsdTimer = setTimeout(() => {
    osdChannelEl.classList.remove('osd-red');
    showChannelOsd(2500);
  }, 1600);
}

function tuneToChannelNumber(num) {
  if (num === 90) {
    tuneToC90();
    return;
  }
  if (num === EGG_NUM) {
    tuneToEgg();
    return;
  }
  const idx = CHANNELS.findIndex(c => c.number === num && !c.hidden);
  if (idx < 0) return;
  if (onEgg()) {
    if (isPoolMode()) {
      changeChannel(1);
      return;
    }
    changeChannel(0, idx);
    return;
  }
  if (onC90()) {
    if (isPoolMode()) {
      changeChannel(1);
      return;
    }
    c90Ret = idx;
    changeChannel(0, idx);
    return;
  }
  if (idx === currentChannel) return;
  let delta = idx - currentChannel;
  if (delta > CH_REAL / 2) delta -= CH_REAL;
  if (delta < -CH_REAL / 2) delta += CH_REAL;
  changeChannel(delta);
}

function tuneToC90() {
  if (onC90()) {
    showChannelOsd(2500);
    return;
  }
  c90Shuffle();
  if (!CHANNELS[C90_IDX].videos.length) {
    showNoSignalOsd(90, true);
    return;
  }
  for (const k of Array.from(brokenVideos))
    if (k.indexOf(C90_IDX + ':') === 0) brokenVideos.delete(k);
  const st = channelState[C90_IDX];
  st.videoIndex = 0;
  st.startOffset = 0;
  st.startWallTime = Date.now();
  st.isCorujaoVideo = false;
  changeChannel(1, C90_IDX);
}

function modoLembrete() {
  const txt = 'MODO ' + modeDisplayName(currentMode) + ' · USE CANAL + / −';
  if (channel_osd_persistent && powered) showChannelOsd(0);
  else osdChannelEl.classList.remove('visible');
  if (currentMode === 'MUSICA') {
    const el = document.getElementById('osdModeInfo');
    if (!el) return;
    el.textContent = txt;
    el.classList.add('visible');
    if (modeInfoTimer) clearTimeout(modeInfoTimer);
    modeInfoTimer = setTimeout(() => el.classList.remove('visible'), 3000);
  } else showModeOsd(txt, 3000);
}

function pressDigit(digit) {
  if (plantaoBlockControls) return;
  if (!powered) return;
  if (isPoolMode() && !onEsc()) {
    if (digitTimer) {
      clearTimeout(digitTimer);
      digitTimer = null;
    }
    digitBuffer += digit;
    if (digitBuffer === '90') {
      digitBuffer = '';
      tuneToC90();
      naveganteOk();
      return;
    }
    if (digitBuffer === String(EGG_NUM)) {
      digitBuffer = '';
      osdChannelEl.classList.remove('visible');
      tuneToEgg();
      return;
    }
    if (digitBuffer === '1' || eggPrefixo(digitBuffer)) {
      const b = digitBuffer;
      osdChannelEl.classList.remove('osd-red');
      osdChannelEl.textContent = b.length === 1 ? b + '-' : b;
      osdChannelEl.classList.add('visible');
      if (chTimer) clearTimeout(chTimer);
      const esp = b.length === 1 ? DIGIT_TIMEOUT_MS : 3000;
      scheduleChannelOsdHide(esp + 300);
      digitTimer = setTimeout(() => {
        digitBuffer = '';
        if (b.length === 1) modoLembrete();
      }, esp);
      return;
    }
    if (digitBuffer === '9') {
      osdChannelEl.classList.remove('osd-red');
      osdChannelEl.textContent = '9-';
      osdChannelEl.classList.add('visible');
      if (chTimer) clearTimeout(chTimer);
      scheduleChannelOsdHide(DIGIT_TIMEOUT_MS + 300);
      digitTimer = setTimeout(() => {
        digitBuffer = '';
        modoLembrete();
      }, DIGIT_TIMEOUT_MS);
      return;
    }
    digitBuffer = '';
    modoLembrete();
    return;
  }
  digitBuffer += digit;
  if (digitTimer) {
    clearTimeout(digitTimer);
    digitTimer = null;
  }
  osdChannelEl.classList.remove('osd-red');
  if (typeof noSignalOsdTimer !== 'undefined') clearTimeout(noSignalOsdTimer);
  osdChannelEl.textContent = digitBuffer.length === 1 ? digitBuffer + '-' : digitBuffer;
  osdChannelEl.classList.add('visible');
  if (chTimer) clearTimeout(chTimer);
  scheduleChannelOsdHide(DIGIT_TIMEOUT_MS + 300);

  const numbers = CHANNELS.map(c => String(c.number));
  const exact = numbers.includes(digitBuffer);
  const prefix = numbers.some(n => n.startsWith(digitBuffer) && n !== digitBuffer);

  if (exact && !prefix) {
    tuneToChannelNumber(parseInt(digitBuffer, 10));
    digitBuffer = '';
  } else if (exact && prefix) {
    const numNow = parseInt(digitBuffer, 10);
    digitTimer = setTimeout(() => {
      tuneToChannelNumber(numNow);
      digitBuffer = '';
    }, DIGIT_TIMEOUT_MS);
  } else if (prefix) {
    const esp = eggPrefixo(digitBuffer) ? 3000 : DIGIT_TIMEOUT_MS;
    if (esp !== DIGIT_TIMEOUT_MS) {
      clearTimeout(chTimer);
      scheduleChannelOsdHide(esp + 300);
    }
    digitTimer = setTimeout(() => {
      digitBuffer = '';
    }, esp);
  } else {
    showNoSignalOsd(parseInt(digitBuffer, 10));
    digitBuffer = '';
  }
}

function toggleFullscreen() {
  if (isSmartTV()) {
    document.body.classList.toggle('fs-mode');
    return;
  }
  const el = document.documentElement;
  if (!document.fullscreenElement && !document.webkitFullscreenElement && !document.msFullscreenElement) {
    const req = el.requestFullscreen || el.webkitRequestFullscreen || el.msRequestFullscreen;
    if (req) req.call(el);
  } else {
    const exit = document.exitFullscreen || document.webkitExitFullscreen || document.msExitFullscreen;
    if (exit) exit.call(document);
  }
}

(function() {
  let wasFs = document.body.classList.contains('fs-mode');
  new MutationObserver(() => {
    const inFs = document.body.classList.contains('fs-mode');
    if (inFs && !wasFs) {
      if (typeof menuOpen !== 'undefined' && menuOpen) closeMenu();
      closeConfigAdjuster();
      closeFilterSelector();
    }
    wasFs = inFs;
  }).observe(document.body, {
    attributes: true,
    attributeFilter: ['class']
  });
})();

function isTouchDeviceGlobal() {
  return ('ontouchstart' in window) || (navigator.maxTouchPoints > 0);
}

function enterFullscreenForGameIfMobile() {
  if (!isTouchDeviceGlobal()) return;
  if (isSmartTV()) return;
  const inFs = !!(document.fullscreenElement || document.webkitFullscreenElement || document.msFullscreenElement) ||
    document.body.classList.contains('fs-mode');

  const tryLockLandscape = () => {
    try {
      if (screen.orientation && typeof screen.orientation.lock === 'function') {
        const p = screen.orientation.lock('landscape');
        if (p && typeof p.catch === 'function') p.catch(() => {});
      }
    } catch (e) {}
  };

  if (inFs) {
    tryLockLandscape();
    return;
  }

  const onFsEnter = () => {
    const isFsNow = !!(document.fullscreenElement || document.webkitFullscreenElement || document.msFullscreenElement);
    if (isFsNow) {
      tryLockLandscape();
      gameFsCountdown();
    }
  };
  document.addEventListener('fullscreenchange', onFsEnter, {
    once: true
  });
  document.addEventListener('webkitfullscreenchange', onFsEnter, {
    once: true
  });

  try {
    const el = document.documentElement;
    const req = el.requestFullscreen || el.webkitRequestFullscreen || el.msRequestFullscreen;
    if (req) {
      const p = req.call(el);
      if (p && typeof p.catch === 'function') p.catch(() => {});
    }
  } catch (e) {}
}

function syncFullscreenClass() {
  const isFs = !!(document.fullscreenElement || document.webkitFullscreenElement || document.msFullscreenElement);
  document.body.classList.toggle('fs-mode', isFs);
  if (!isFs) {
    try {
      if (screen.orientation && typeof screen.orientation.unlock === 'function') {
        screen.orientation.unlock();
      }
    } catch (e) {}
  }
}
document.addEventListener('fullscreenchange', syncFullscreenClass);
(function orientationHelper() {
  const touch = ('ontouchstart' in window) || navigator.maxTouchPoints > 0;
  if (!touch) return;
  const isFs = () => !!(document.fullscreenElement || document.webkitFullscreenElement);
  const gameOn = () => document.body.classList.contains('game-active');
  let locked = false,
    watching = false,
    fallbackT = null;

  function unlock() {
    stopWatch();
    if (!locked || gameOn()) return;
    locked = false;
    try {
      const p = screen.orientation.lock('any');
      if (p && p.catch) p.catch(() => {
        try {
          screen.orientation.unlock();
        } catch (e) {}
      });
    } catch (e) {
      try {
        screen.orientation.unlock();
      } catch (e2) {}
    }
  }

  function onMotion(e) {
    const g = e.accelerationIncludingGravity;
    if (!g || g.x == null || g.y == null) return;
    if (Math.abs(g.x) > 6 && Math.abs(g.x) > Math.abs(g.y) * 1.5) unlock();
  }

  function startWatch() {
    if (watching) return;
    watching = true;
    window.addEventListener('devicemotion', onMotion);
    clearTimeout(fallbackT);
    fallbackT = setTimeout(unlock, 4000);
  }

  function stopWatch() {
    watching = false;
    window.removeEventListener('devicemotion', onMotion);
    clearTimeout(fallbackT);
  }
  let lockedOnce = false;

  function lockLandscape() {
    if (!screen.orientation || !screen.orientation.lock) return;
    if (lockedOnce) return;
    lockedOnce = true;
    screen.orientation.lock('landscape').then(() => {
      locked = true;
      startWatch();
    }).catch(() => {});
  }
  document.addEventListener('fullscreenchange', () => {
    if (isFs()) lockLandscape();
    else {
      locked = false;
      lockedOnce = false;
      stopWatch();
    }
  });
  let wasGame = false;
  new MutationObserver(() => {
    const g = gameOn();
    if (wasGame && !g && isFs()) {
      locked = true;
      startWatch();
    }
    wasGame = g;
  }).observe(document.body, {
    attributes: true,
    attributeFilter: ['class']
  });
  const mq = window.matchMedia && window.matchMedia('(orientation: portrait)');
  const onPortrait = () => {
    if (!mq || !mq.matches || locked || !isFs() || gameOn()) return;
    if (document.body.classList.contains('sala-mode')) return;
    const exit = document.exitFullscreen || document.webkitExitFullscreen;
    if (exit) {
      try {
        const p = exit.call(document);
        if (p && p.catch) p.catch(() => {});
      } catch (e) {}
    }
  };
  if (mq) {
    if (mq.addEventListener) mq.addEventListener('change', onPortrait);
    else if (mq.addListener) mq.addListener(onPortrait);
  }
})();
document.addEventListener('webkitfullscreenchange', syncFullscreenClass);
document.addEventListener('msfullscreenchange', syncFullscreenClass);

document.addEventListener('keydown', (e) => {
  if (e.repeat) return;
  if (document.querySelector('.info-modal-backdrop.show') && e.key !== 'Escape') return;
  if (e.key >= '0' && e.key <= '9') {
    e.preventDefault();
    pressDigit(e.key);
    return;
  }
  switch (e.key) {
    case ' ':
    case 'Spacebar':
      e.preventDefault();
      togglePower();
      break;
    case 'Enter':
      e.preventDefault();
      togglePower();
      break;
    case 'ArrowUp':
      e.preventDefault();
      changeChannel(+1);
      break;
    case 'ArrowDown':
      e.preventDefault();
      changeChannel(-1);
      break;
    case 'ArrowRight':
      e.preventDefault();
      changeVolume(+1);
      break;
    case 'ArrowLeft':
      e.preventDefault();
      changeVolume(-1);
      break;
    case 'ChannelUp':
    case 'PageUp':
      e.preventDefault();
      changeChannel(+1);
      break;
    case 'ChannelDown':
    case 'PageDown':
      e.preventDefault();
      changeChannel(-1);
      break;
    case 'MediaPlayPause':
    case 'MediaPlay':
    case 'MediaPause':
      e.preventDefault();
      togglePower();
      break;
    case 'f':
    case 'F':
      e.preventDefault();
      toggleFullscreen();
      break;
    case 't':
    case 'T':
      e.preventDefault();
      toggleFullscreen();
      break;
    case 'Escape':
      e.preventDefault();
      if (menuOpen) {
        const backBtn = menuEl.querySelector('.lm-back') || menuEl.querySelector('.menu-back');
        if (backBtn) backBtn.click();
        else closeMenu();
      }
      break;
    case 'r':
    case 'R':
      e.preventDefault();
      if (powered) toggleClock();
      break;
    case 'i':
    case 'I':
      e.preventDefault();
      if (powered) {
        showChannelOsd(3000);
        showVideoTitleOsd(3000);
        showModeInfoOsd(3000);
      }
      break;
    case 'm':
    case 'M':
    case 'e':
    case 'E':
      e.preventDefault();
      if (powered) toggleMenu();
      break;
    case 'q':
    case 'Q':
      e.preventDefault();
      if (powered) toggleMute();
      break;
    case 's':
    case 'S':
      e.preventDefault();
      if (powered) openTimerModal();
      break;
    case 'y':
    case 'Y':
      e.preventDefault();
      openCurrentInYouTube();
      break;
    case 'c':
    case 'C':
      e.preventDefault();
      if (powered) setMode('PADRAO');
      break;
    case 'a':
    case 'A':
      e.preventDefault();
      if (powered) setMode('AOVIVO');
      break;
    case 'k':
    case 'K':
      e.preventDefault();
      if (powered) setMode('KIDS');
      break;
    case 'z':
    case 'Z':
      e.preventDefault();
      if (powered) setMode('MUSICA');
      break;
    case '[':
      e.preventDefault();
      if (powered) vcrRewind();
      break;
    case ']':
      e.preventDefault();
      if (powered) vcrFastForward();
      break;
  }
});

let lastWheelTime = 0;
document.addEventListener('wheel', (e) => {
  if (!powered) return;
  if (document.querySelector('.info-modal-backdrop.show')) return;
  if (e.target.closest('.menu-overlay')) return;
  const now = Date.now();
  if (now - lastWheelTime < 80) return;
  lastWheelTime = now;
  if (e.deltaY < 0) {
    e.preventDefault();
    changeVolume(+1);
  } else if (e.deltaY > 0) {
    e.preventDefault();
    changeVolume(-1);
  }
}, {
  passive: false
});

function toggleCrtFilter() {
  document.body.classList.toggle('no-crt-filter');
  const isOff = document.body.classList.contains('no-crt-filter');
  showFilterOsd(isOff ? 'FILTRO: DESLIGADO' : 'FILTRO: LIGADO');
}

document.addEventListener('DOMContentLoaded', () => {
  try {
    if (document.body.classList.contains('tv90-app')) return;
    const K = 'tv90_filtro';
    let v = null;
    try {
      v = localStorage.getItem(K);
    } catch (e) {}
    if (v === '1' || v === '0') document.body.classList.toggle('no-crt-filter', v === '0');
    let on = !document.body.classList.contains('no-crt-filter');
    new MutationObserver(() => {
      const agora = !document.body.classList.contains('no-crt-filter');
      if (agora === on) return;
      on = agora;
      try {
        localStorage.setItem(K, on ? '1' : '0');
      } catch (e) {}
    }).observe(document.body, {
      attributes: true,
      attributeFilter: ['class']
    });
  } catch (e) {}
});

let filterOsdTimer = null;

function showFilterOsd(text, durationMs = 2000) {
  const el = document.getElementById('osdFilter');
  if (!el) return;
  el.textContent = text;
  el.classList.toggle('osd-disabled', /DESLIGAD/i.test(text));
  el.classList.add('visible');
  if (filterOsdTimer) clearTimeout(filterOsdTimer);
  filterOsdTimer = setTimeout(() => el.classList.remove('visible'), durationMs);
}

let modeOsdTimer = null;

function showModeOsd(text, durationMs = 2500) {
  const el = document.getElementById('osdMode');
  if (!el) return;
  el.textContent = text;
  el.classList.add('visible');
  if (modeOsdTimer) clearTimeout(modeOsdTimer);
  modeOsdTimer = setTimeout(() => el.classList.remove('visible'), durationMs);
}

function modoRotulo() {
  try {
    const el = document.getElementById('fsLogoModo');
    if (el) el.textContent = modeDisplayName(currentMode);
  } catch (e) {}
}

function modeDisplayName(mode) {
  if (mode === 'AOVIVO') return 'AO VIVO';
  if (mode === 'MUSICA') return 'MÚSICA';
  if (mode === 'PADRAO') return 'CLÁSSICO';
  return mode;
}

function setMode(mode) {
  if (typeof trackModeUsed === 'function') trackModeUsed(mode);
  if (currentMode === mode) {
    if (mode === 'MUSICA') showModeInfoOsd(4000);
    else showModeOsd('MODO ' + modeDisplayName(mode) + ': LIGADO');
    return;
  }
  currentMode = mode;
  modoRotulo();
  if (mode === 'AOVIVO') {
    if (powered && typeof tryActivateLateNightSession === 'function') tryActivateLateNightSession();
  } else if (lateNightSession.active) {
    lateNightSession.active = false;
    lateNightSession.channelsVisited = new Set();
  }
  for (const s of channelState) {
    s.videoIndex = -1;
    s.startOffset = 0;
    s.startWallTime = 0;
    s.broadcastWaiting = false;
    s.broadcastUnavailable = false;
    s.durationVideoId = null;
    s.knownDuration = 0;
  }
  aoVivoChannelsVisited = new Set();
  if (more_realistic_broadcast) broadcastTimelineEpoch = Date.now();
  _commercialBreak = null;
  if (powered) scheduleNextCommercial(true);
  musicHist.length = 0;
  _wrapKeep = null;
  _wrapBack = false;
  if (isPoolMode(mode)) {
    const pick = pickRandomKidsVideo({
      mode
    });
    if (pick) {
      currentChannel = pick.chIdx;
      const st = channelState[currentChannel];
      st.videoIndex = pick.vIdx;
      st.startOffset = initialBroadcastStartOffset(pick.v || CHANNELS[pick.chIdx].videos[pick.vIdx], false);
      st.startWallTime = Date.now();
    }
  }
  if (powered) {
    try {
      document.getElementById('osdMode').classList.remove('visible');
      document.getElementById('osdModeInfo').classList.remove('visible');
    } catch (e) {}
    _modoAvisoPend = true;
    isTransitioning = false;
    reloadCurrentChannelWithStatic();
  } else modoAviso();
}
var _modoAvisoPend = false,
  _reloadSeq = 0;

function modoAviso() {
  if (currentMode === 'MUSICA') {
    document.getElementById('osdMode').classList.remove('visible');
    showModeInfoOsd(4000);
  } else showModeOsd('MODO ' + modeDisplayName(currentMode) + ': LIGADO', 2500);
}

function reloadCurrentChannelWithStatic() {
  if (isTransitioning) return;
  ensureAudio();
  isTransitioning = true;
  resetAntennas(true);
  showStatic(true);
  startStaticSound();

  setTimeout(() => {
    loadCurrentChannel();
  }, 280);

  const transitionStartedAt = Date.now();
  const MIN_STATIC_MS = 250;
  const MAX_WAIT_MS = 7000;
  let transitionDone = false;
  const mySeq = ++_reloadSeq;

  function finishTransition() {
    if (transitionDone) return;
    transitionDone = true;
    if (mySeq !== _reloadSeq) return;
    pendingStaticEnd = null;
    showStatic(false);
    stopStaticSound();
    showChannelOsd();
    if (_modoAvisoPend) {
      _modoAvisoPend = false;
      modoAviso();
    }
    isTransitioning = false;
  }
  pendingStaticEnd = function() {
    const elapsed = Date.now() - transitionStartedAt;
    if (elapsed >= MIN_STATIC_MS) finishTransition();
    else setTimeout(finishTransition, MIN_STATIC_MS - elapsed);
  };
  setTimeout(() => {
    if (!transitionDone) finishTransition();
  }, MAX_WAIT_MS);
}

const FUNDO_NOMES = {
  '': 'Padrão',
  azul: 'Azul claro',
  amarelo: 'Amarelo',
  rosa: 'Rosa'
};

function fundoOk() {
  return true;
}

function fundoGet() {
  try {
    const v = localStorage.getItem('tv90_fundo') || '';
    return FUNDO_NOMES[v] ? v : '';
  } catch (e) {
    return '';
  }
}

function fundoApply() {
  const v = fundoOk() ? fundoGet() : '';
  if (v) document.body.dataset.fundo = v;
  else delete document.body.dataset.fundo;
}

function fundoSet(v) {
  try {
    localStorage.setItem('tv90_fundo', v);
  } catch (e) {}
  fundoApply();
}

var _fundoAponta = false;

function fundoAvisoFecha() {
  const a = document.getElementById('fundoAviso');
  if (a) a.remove();
}

const screenEl = document.getElementById('screen');
const antennaLeftEl = document.getElementById('antennaLeft');
const antennaRightEl = document.getElementById('antennaRight');
const adjustBtn = document.getElementById('adjustButton');
const antennaStaticCanvas = document.getElementById('staticCanvas');

let antLeft = 0,
  antRight = 0;
const ANT_SENSITIVITY_PX = 240;
let adjustBtnTimer = null;
let antennaResetAnim = null;
let antennaStaticGain = null;

function antennaDriftAmount() {
  return 0;
}

function applyAntennaEffects() {
  if (screenEl) {
    const configFilter = screenEl.dataset.configFilter || '';
    screenEl.style.filter = configFilter;
  }
}

function scheduleAdjustButton() {}

function hideAdjustButton() {}

function resetAntennas(instant) {}


(function setupAntennaGame() {
  const IMGS = {
    "dome": "./player/assets/antenna-dome.webp",
    "rodL": "./player/assets/antenna-rod-l.webp",
    "rodR": "./player/assets/antenna-rod-r.webp",
    "woolL": "./player/assets/antenna-wool-l.webp",
    "woolR": "./player/assets/antenna-wool-r.webp"
  };
  const REST = {
    L: -150.2825,
    R: -29.5347
  };
  const PIVOT = {
    L: [0.39467927243622347, 0.902572438648963],
    R: [0.6040556071034031, 0.8990721483929089]
  };
  const LIMITS = {
    L: [-(180 + REST.L), -90 - REST.L],
    R: [-90 - REST.R, -REST.R]
  };
  const SNAP_DEG = 2.5;

  const rigEl = document.getElementById('antRig');
  if (!rigEl) return;
  document.getElementById('antDome').src = IMGS.dome;
  document.getElementById('antRodL').src = IMGS.rodL;
  document.getElementById('antRodR').src = IMGS.rodR;
  document.getElementById('antWoolL').src = IMGS.woolL;
  document.getElementById('antWoolR').src = IMGS.woolR;

  const arms = {
    L: document.getElementById('antArmL'),
    R: document.getElementById('antArmR')
  };
  const wools = {
    L: document.getElementById('antWoolL'),
    R: document.getElementById('antWoolR')
  };
  const woolHits = {
    L: rigEl.querySelector('.ant-hit-wool[data-side="L"]'),
    R: rigEl.querySelector('.ant-hit-wool[data-side="R"]')
  };
  const tipAdjust = document.getElementById('antTipAdjust');
  const tipWool = document.getElementById('antTipWool');
  const noiseCv = document.getElementById('antNoise');
  const noiseCtx = noiseCv ? noiseCv.getContext('2d') : null;
  const videoWrap = document.querySelector('.video-wrap');

  const st = {
    ang: {
      L: 0,
      R: 0
    },
    wool: {
      L: true,
      R: true
    }
  };
  let adjustTimer = null,
    woolTimer = null,
    animRaf = null;
  let lastLevel = 0,
    volTimer = null;

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const gameOn = () => (typeof pongActive !== 'undefined' && pongActive) ||
    (typeof snakeActive !== 'undefined' && snakeActive) ||
    (typeof enduroActive !== 'undefined' && enduroActive);
  const isFs = () => document.body.classList.contains('fs-mode');

  function angleOff() {
    return Math.max(Math.abs(st.ang.L), Math.abs(st.ang.R)) >= SNAP_DEG;
  }

  function woolMissing() {
    return (st.wool.L ? 0 : 1) + (st.wool.R ? 0 : 1);
  }

  function rawLevel() {
    const dev = Math.max(Math.abs(st.ang.L), Math.abs(st.ang.R));
    const angLvl = dev < SNAP_DEG ? 0 : clamp(0.3 + (dev - SNAP_DEG) / 28, 0, 1);
    return clamp(angLvl + woolMissing() * 0.35, 0, 1);
  }

  function effectiveLevel() {
    if (typeof powered === 'undefined' || !powered || isFs()) return 0;
    return rawLevel();
  }

  function render() {
    arms.L.style.transform = st.ang.L ? `rotate(${st.ang.L}deg)` : '';
    arms.R.style.transform = st.ang.R ? `rotate(${st.ang.R}deg)` : '';
    applySignal();
  }

  let noiseTimer = null,
    antSrc = null,
    antGain = null;

  function drawNoise() {
    if (!noiseCtx) return;
    const w = noiseCv.width,
      h = noiseCv.height;
    const img = noiseCtx.createImageData(w, h),
      b = img.data;
    const band = (Date.now() / 9) % (h * 1.6) - h * 0.3;
    for (let y = 0; y < h; y++) {
      const boost = Math.abs(y - band) < 6 ? 70 : 0;
      for (let x = 0; x < w; x++) {
        const v = Math.min(255, ((Math.random() * 255) | 0) + boost),
          i = (y * w + x) * 4;
        b[i] = v;
        b[i + 1] = v;
        b[i + 2] = v;
        b[i + 3] = 255;
      }
    }
    noiseCtx.putImageData(img, 0, 0);
  }

  function startNoiseLoop() {
    if (noiseTimer) return;
    drawNoise();
    noiseTimer = setInterval(drawNoise, 70);
  }

  function stopNoiseLoop() {
    if (noiseTimer) {
      clearInterval(noiseTimer);
      noiseTimer = null;
    }
  }

  function setNoiseSound(level) {
    const ctx = (typeof audioCtx !== 'undefined' && audioCtx) ? audioCtx : null;
    const want = level > 0 && !gameOn();
    if (!want) {
      if (antGain && ctx) {
        try {
          antGain.gain.cancelScheduledValues(ctx.currentTime);
          antGain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.05);
        } catch (e) {}
        const src = antSrc;
        setTimeout(() => {
          try {
            src && src.stop();
          } catch (e) {}
        }, 300);
      }
      antSrc = null;
      antGain = null;
      return;
    }
    if (!ctx || typeof staticBuffer === 'undefined' || !staticBuffer) {
      if (typeof loadStaticSound === 'function') loadStaticSound();
      return;
    }
    const target = (0.05 + (volume / VOLUME_MAX) * 0.08) * (0.35 + 0.65 * level);
    if (!antSrc) {
      antSrc = ctx.createBufferSource();
      antSrc.buffer = staticBuffer;
      antSrc.loop = true;
      antGain = ctx.createGain();
      antGain.gain.setValueAtTime(0.0001, ctx.currentTime);
      antSrc.connect(antGain);
      antGain.connect(ctx.destination);
      antSrc.start();
    }
    try {
      antGain.gain.setTargetAtTime(target, ctx.currentTime, 0.06);
    } catch (e) {}
  }

  function applySignal() {
    const lvl = effectiveLevel();
    window.antennaSignalLevel = lvl;
    if (noiseCv) noiseCv.style.opacity = lvl > 0 ? (0.16 + 0.6 * lvl).toFixed(3) : '0';
    if (lvl > 0) startNoiseLoop();
    else setTimeout(() => {
      if (effectiveLevel() === 0) stopNoiseLoop();
    }, 250);
    if (videoWrap) {
      videoWrap.classList.toggle('sig-bad', lvl > 0);
      videoWrap.style.setProperty('--sig', lvl.toFixed(3));
    }
    if (Math.abs(lvl - lastLevel) > 0.02 || (lvl === 0) !== (lastLevel === 0)) {
      lastLevel = lvl;
      if (!volTimer) volTimer = setTimeout(() => {
        volTimer = null;
        if (typeof applyVolumeToPlayer === 'function') applyVolumeToPlayer();
      }, 150);
    }
    updateTips();
  }

  function updateTips() {
    const on = typeof powered !== 'undefined' && powered && !isFs();
    if (on && angleOff()) {
      if (tipAdjust.hidden && !adjustTimer) adjustTimer = setTimeout(() => {
        adjustTimer = null;
        if (angleOff() && powered && !isFs() && !animRaf) tipAdjust.hidden = false;
      }, 1000);
    } else {
      clearTimeout(adjustTimer);
      adjustTimer = null;
      if (!animRaf) tipAdjust.hidden = true;
    }
    if (on && woolMissing() > 0) {
      if (tipWool.hidden && !woolTimer) woolTimer = setTimeout(() => {
        woolTimer = null;
        if (woolMissing() > 0 && powered && !isFs()) tipWool.hidden = false;
      }, 2000);
    } else {
      clearTimeout(woolTimer);
      woolTimer = null;
      tipWool.hidden = true;
    }
  }

  function autoAdjust() {
    tipAdjust.hidden = true;
    clearTimeout(adjustTimer);
    adjustTimer = null;
    const from = {
      L: st.ang.L,
      R: st.ang.R
    };
    const t0 = performance.now(),
      dur = 1100;
    if (animRaf) cancelAnimationFrame(animRaf);
    const ease = (x) => 1 - Math.pow(1 - x, 3) * Math.cos(x * Math.PI * 1.5);

    function step(now) {
      const x = Math.min(1, (now - t0) / dur);
      const k = 1 - ease(x);
      st.ang.L = from.L * k;
      st.ang.R = from.R * k;
      if (x >= 1) {
        st.ang.L = 0;
        st.ang.R = 0;
        animRaf = null;
        render();
        gambiarra();
        return;
      }
      render();
      animRaf = requestAnimationFrame(step);
    }
    animRaf = requestAnimationFrame(step);
  }

  const WOOL_SOUND = './player/assets/sfx-wool.mp3';
  let woolBuf = null,
    woolLoading = false;

  function loadWoolSound(cb) {
    const ctx = (typeof ensureAudio === 'function') ? ensureAudio() : null;
    if (!ctx) return;
    if (woolBuf) {
      cb && cb(ctx);
      return;
    }
    if (woolLoading) return;
    woolLoading = true;
    try {
      const bin = atob(WOOL_SOUND.split(',')[1]);
      const arr = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
      ctx.decodeAudioData(arr.buffer, (buf) => {
          woolBuf = buf;
          woolLoading = false;
          cb && cb(ctx);
        },
        () => {
          woolLoading = false;
        });
    } catch (e) {
      woolLoading = false;
    }
  }

  function woolSound(rate) {
    loadWoolSound((ctx) => {
      try {
        const src = ctx.createBufferSource();
        src.buffer = woolBuf;
        src.playbackRate.value = rate || 1;
        const g = ctx.createGain();
        g.gain.value = 0.55;
        src.connect(g);
        g.connect(ctx.destination);
        src.start();
      } catch (e) {}
    });
  }

  function gambiarra() {
    if (typeof unlockAchievement === 'function' && !angleOff()) unlockAchievement('gambiarreiro');
  }

  function setWool(side, present) {
    st.wool[side] = present;
    wools[side].classList.toggle('gone', !present);
    woolHits[side].classList.toggle('gone', !present);
  }

  tipAdjust.addEventListener('click', (e) => {
    e.stopPropagation();
    autoAdjust();
  });
  tipWool.addEventListener('click', (e) => {
    e.stopPropagation();
    woolSound(1.5);
    tipWool.hidden = true;
    setWool('L', true);
    setWool('R', true);
    render();
  });

  const woolTip = document.getElementById('antWoolTip');
  const tvBox = document.getElementById('tv');

  function showWoolTip(side) {
    if (!woolTip || !tvBox || !st.wool[side]) return;
    const r = woolHits[side].getBoundingClientRect(),
      t = tvBox.getBoundingClientRect();
    woolTip.style.left = (r.left + r.width / 2 - t.left) + 'px';
    const below = r.top - 40 < 0;
    woolTip.classList.toggle('below', below);
    woolTip.style.top = (below ? (r.bottom - t.top + 4) : (r.top - t.top - 4)) + 'px';
    woolTip.classList.add('show');
  }

  function hideWoolTip() {
    if (woolTip) woolTip.classList.remove('show');
  }
  const canHover = window.matchMedia && window.matchMedia('(hover: hover)').matches;
  if (canHover) {
    rigEl.querySelectorAll('.ant-hit').forEach((el) => {
      const side = el.dataset.side,
        arm = arms[side];
      const isWool = el.classList.contains('ant-hit-wool');
      el.addEventListener('pointerenter', () => {
        if (drag) return;
        if (isWool) {
          if (st.wool[side]) {
            arm.classList.add('wool-hot');
            showWoolTip(side);
          }
        } else arm.classList.add('rod-hot');
      });
      el.addEventListener('pointerleave', () => {
        if (drag && drag.el === el) return;
        arm.classList.remove(isWool ? 'wool-hot' : 'rod-hot');
        if (isWool) hideWoolTip();
      });
    });
  }

  let drag = null;

  function pivotScreen(side) {
    const r = rigEl.getBoundingClientRect();
    return {
      x: r.left + PIVOT[side][0] * r.width,
      y: r.top + PIVOT[side][1] * r.height
    };
  }

  function pointerAngle(side, cx, cy) {
    const pv = pivotScreen(side);
    let a = Math.atan2(cy - pv.y, cx - pv.x) * 180 / Math.PI - REST[side];
    while (a > 180) a -= 360;
    while (a < -180) a += 360;
    return a;
  }
  rigEl.querySelectorAll('.ant-hit').forEach((el) => {
    const side = el.dataset.side;
    const isWool = el.classList.contains('ant-hit-wool');
    el.addEventListener('pointerdown', (e) => {
      if (e.button !== undefined && e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      if (animRaf) {
        cancelAnimationFrame(animRaf);
        animRaf = null;
      }
      try {
        el.setPointerCapture(e.pointerId);
      } catch (_) {}
      drag = {
        side,
        el,
        isWool,
        x0: e.clientX,
        y0: e.clientY,
        moved: false,
        grab: pointerAngle(side, e.clientX, e.clientY) - st.ang[side],
        startedOff: angleOff()
      };
    });
    el.addEventListener('pointermove', (e) => {
      if (!drag || drag.el !== el) return;
      if (!drag.moved && Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) < 5) return;
      if (!drag.moved) {
        drag.moved = true;
        document.body.classList.add('ant-dragging');
        arms[side].classList.remove('wool-hot');
        hideWoolTip();
        if (canHover) arms[side].classList.add('rod-hot');
      }
      const lim = LIMITS[side];
      st.ang[side] = clamp(pointerAngle(side, e.clientX, e.clientY) - drag.grab, lim[0], lim[1]);
      if (angleOff()) drag.wasOff = true;
      render();
    });
    const end = (e) => {
      if (!drag || drag.el !== el) return;
      document.body.classList.remove('ant-dragging');
      if (!drag.moved) {
        if (isWool && st.wool[side]) {
          woolSound(1);
          setWool(side, false);
          arms[side].classList.remove('wool-hot');
          hideWoolTip();
          render();
        }
      } else if (Math.abs(st.ang[side]) < SNAP_DEG) {
        const wasBad = drag.wasOff || drag.startedOff;
        st.ang[side] = 0;
        render();
        if (wasBad) gambiarra();
      }
      const under = document.elementFromPoint(e.clientX, e.clientY);
      if (!under || !arms[side].contains(under)) arms[side].classList.remove('rod-hot', 'wool-hot');
      drag = null;
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    el.addEventListener('touchstart', (e) => e.stopPropagation(), {
      passive: true
    });
  });

  new MutationObserver(() => applySignal()).observe(document.body, {
    attributes: true,
    attributeFilter: ['class']
  });
  const tvEl = document.getElementById('tv');
  if (tvEl) new MutationObserver(() => applySignal()).observe(tvEl, {
    attributes: true,
    attributeFilter: ['class']
  });
  setInterval(() => {
    if (rawLevel() > 0) applySignal();
  }, 1000);

  window.antennaGame = {
    state: st,
    applySignal,
    autoAdjust,
    setWool,
    render
  };
  render();
})();


(function setupRainGame() {
  if (/[?&]app=1/.test(location.search) || /TV90App/.test(navigator.userAgent)) return;
  const RAIN_AFTER_SEC = 33 * 60;
  const RAIN_EVERY_MS = 15 * 24 * 60 * 60 * 1000;
  const LAST_KEY = 'canal90_rain_last';
  const layer = document.getElementById('rainLayer');
  const cv = document.getElementById('rainCanvas');
  const flash = document.getElementById('rainFlash');
  const pop = document.getElementById('rainPop');
  const popOk = document.getElementById('rainPopOk');
  if (!layer || !cv || !window.antennaGame) return;

  let force = false;
  try {
    force = new URLSearchParams(location.search).get('chuva') === '1';
  } catch (e) {}

  const isDesktop = () => {
    const finePointer = window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    const touch = ('ontouchstart' in window) || (navigator.maxTouchPoints > 0);
    return finePointer && !touch && !document.body.classList.contains('smart-tv');
  };
  const eligible = () => {
    if (force) return true;
    if (!isDesktop()) return false;
    try {
      const last = parseInt(localStorage.getItem(LAST_KEY) || '0', 10) || 0;
      return Date.now() - last >= RAIN_EVERY_MS;
    } catch (e) {
      return false;
    }
  };
  const gameOn = () => (typeof pongActive !== 'undefined' && pongActive) ||
    (typeof snakeActive !== 'undefined' && snakeActive) ||
    (typeof enduroActive !== 'undefined' && enduroActive);
  const modalOpen = () => !!document.querySelector('.info-modal-backdrop.show, .unlock-modal.show');
  const antOk = () => {
    const a = window.antennaGame.state.ang;
    return Math.max(Math.abs(a.L), Math.abs(a.R)) < 2.5;
  };

  let watched = 0,
    raining = false,
    stopTimer = null,
    rafId = null,
    flashTimer = null,
    popTimer = null;

  const ctx = cv.getContext('2d');
  let drops = [],
    W = 0,
    H = 0;

  function resize() {
    W = cv.width = window.innerWidth;
    H = cv.height = window.innerHeight;
    const n = Math.min(320, Math.round(W * H / 6500));
    drops = Array.from({
      length: n
    }, () => newDrop(true));
  }

  function newDrop(anyY) {
    const z = Math.random();
    return {
      x: Math.random() * (W + 200) - 100,
      y: anyY ? Math.random() * H : -20 - Math.random() * 100,
      len: 10 + z * 22,
      sp: 9 + z * 14,
      a: 0.12 + z * 0.33,
      w: z > 0.7 ? 1.4 : 1
    };
  }

  function draw() {
    ctx.clearRect(0, 0, W, H);
    const wind = 1.6;
    for (const d of drops) {
      ctx.strokeStyle = `rgba(170, 195, 220, ${d.a})`;
      ctx.lineWidth = d.w;
      ctx.beginPath();
      ctx.moveTo(d.x, d.y);
      ctx.lineTo(d.x - wind * d.len / d.sp, d.y + d.len);
      ctx.stroke();
      d.y += d.sp;
      d.x -= wind;
      if (d.y > H) {
        ctx.fillStyle = `rgba(170, 195, 220, ${d.a * 0.6})`;
        ctx.fillRect(d.x - 2, H - 2, 4, 1);
        Object.assign(d, newDrop(false));
      }
    }
    rafId = requestAnimationFrame(draw);
  }

  let rainSrc = null,
    rainGain = null;

  function startRainSound() {
    const ac = (typeof ensureAudio === 'function') ? ensureAudio() : null;
    if (!ac) return;
    try {
      const len = ac.sampleRate * 3,
        buf = ac.createBuffer(1, len, ac.sampleRate),
        d = buf.getChannelData(0);
      let b0 = 0,
        b1 = 0,
        b2 = 0;
      for (let i = 0; i < len; i++) {
        const w = Math.random() * 2 - 1;
        b0 = 0.99765 * b0 + w * 0.0990460;
        b1 = 0.96300 * b1 + w * 0.2965164;
        b2 = 0.57000 * b2 + w * 1.0526913;
        d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.2;
      }
      rainSrc = ac.createBufferSource();
      rainSrc.buffer = buf;
      rainSrc.loop = true;
      const hp = ac.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 400;
      const lp = ac.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 5000;
      rainGain = ac.createGain();
      rainGain.gain.setValueAtTime(0.0001, ac.currentTime);
      rainGain.gain.exponentialRampToValueAtTime(0.05, ac.currentTime + 2.5);
      rainSrc.connect(hp);
      hp.connect(lp);
      lp.connect(rainGain);
      rainGain.connect(ac.destination);
      rainSrc.start();
    } catch (e) {}
  }

  function stopRainSound() {
    const ac = (typeof audioCtx !== 'undefined') ? audioCtx : null;
    if (rainGain && ac) {
      try {
        rainGain.gain.cancelScheduledValues(ac.currentTime);
        rainGain.gain.setValueAtTime(rainGain.gain.value || 0.05, ac.currentTime);
        rainGain.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + 2);
      } catch (e) {}
      const src = rainSrc;
      setTimeout(() => {
        try {
          src && src.stop();
        } catch (e) {}
      }, 2200);
    }
    rainSrc = null;
    rainGain = null;
  }

  function scheduleFlash() {
    flashTimer = setTimeout(() => {
      if (!raining) return;
      flash.classList.remove('on');
      void flash.offsetWidth;
      flash.classList.add('on');
      scheduleFlash();
    }, 9000 + Math.random() * 12000);
  }

  function bendAntennas() {
    const g = window.antennaGame,
      st = g.state;
    const pick = (lo, hi) => (lo + Math.random() * (hi - lo)) * (Math.random() < 0.5 ? -1 : 1);
    const target = {
      L: pick(14, 26),
      R: pick(14, 26)
    };
    target.L = Math.max(-28, Math.min(55, target.L));
    target.R = Math.max(-55, Math.min(28, target.R));
    const from = {
        L: st.ang.L,
        R: st.ang.R
      },
      t0 = performance.now(),
      dur = 900;
    (function step(now) {
      const x = Math.min(1, (now - t0) / dur);
      const k = 1 - Math.pow(1 - x, 3),
        wob = Math.sin(x * Math.PI * 4) * (1 - x) * 4;
      st.ang.L = from.L + (target.L - from.L) * k + wob;
      st.ang.R = from.R + (target.R - from.R) * k - wob;
      g.render();
      if (x < 1) requestAnimationFrame(step);
    })(performance.now());
  }

  function startRain() {
    if (raining) return;
    raining = true;
    try {
      localStorage.setItem(LAST_KEY, String(Date.now()));
    } catch (e) {}
    resize();
    draw();
    document.body.classList.add('raining');
    startRainSound();
    scheduleFlash();
    setTimeout(bendAntennas, 700);
    setTimeout(() => {
      pop.hidden = false;
      clearTimeout(popTimer);
      popTimer = setTimeout(() => {
        pop.hidden = true;
      }, 9000);
    }, 1300);
  }

  function stopRain() {
    raining = false;
    clearTimeout(stopTimer);
    stopTimer = null;
    clearTimeout(flashTimer);
    flashTimer = null;
    pop.hidden = true;
    document.body.classList.remove('raining');
    stopRainSound();
    setTimeout(() => {
      if (!raining && rafId) {
        cancelAnimationFrame(rafId);
        rafId = null;
        ctx.clearRect(0, 0, W, H);
      }
    }, 1700);
  }
  popOk.addEventListener('click', () => {
    pop.hidden = true;
  });
  window.addEventListener('resize', () => {
    if (raining) resize();
  });

  setInterval(() => {
    if (raining) {
      if (antOk()) {
        if (!stopTimer) stopTimer = setTimeout(() => {
          if (antOk()) stopRain();
          else stopTimer = null;
        }, 3000);
      } else if (stopTimer) {
        clearTimeout(stopTimer);
        stopTimer = null;
      }
      return;
    }
    if (typeof powered === 'undefined' || !powered || document.visibilityState !== 'visible') return;
    watched++;
    const due = force ? watched >= 3 : watched >= RAIN_AFTER_SEC;
    if (due && eligible() && !document.body.classList.contains('fs-mode') && !gameOn() && !modalOpen()) {
      force = false;
      startRain();
    }
  }, 1000);

  window.rainGame = {
    start: startRain,
    stop: stopRain,
    isRaining: () => raining
  };
})();

const vhsTrackingEl = document.getElementById('vhsTracking');
let vhsTrackingTimer = null;

function triggerVhsTracking() {
  if (!powered || !vhsTrackingEl) return;
  vhsTrackingEl.classList.remove('show');
  void vhsTrackingEl.offsetWidth;
  vhsTrackingEl.classList.add('show');
}

function scheduleNextVhsTracking() {
  if (vhsTrackingTimer) clearTimeout(vhsTrackingTimer);
  const delay = 30000 + Math.random() * 60000;
  vhsTrackingTimer = setTimeout(() => {
    if (powered) {
      triggerVhsTracking();
      scheduleNextVhsTracking();
    }
  }, delay);
}

function startVhsTracking() {
  scheduleNextVhsTracking();
}

function stopVhsTracking() {
  if (vhsTrackingTimer) {
    clearTimeout(vhsTrackingTimer);
    vhsTrackingTimer = null;
  }
  if (vhsTrackingEl) vhsTrackingEl.classList.remove('show');
}

setPoweredVisual(false);
applyConfigFilters();



function openInfoModal(id) {
  const modal = document.getElementById(id);
  if (!modal) return;
  modal.hidden = false;
  void modal.offsetWidth;
  modal.classList.add('show');
  const closeBtn = modal.querySelector('.info-modal-close');
  if (closeBtn) closeBtn.focus();
  document.body.style.overflow = 'hidden';
  if (id === 'modalContact' && typeof window.aloReset === 'function') window.aloReset();
}

(function setupSiteMenuLinks() {
  const map = {
    how: 'modalHow',
    shortcuts: 'modalShortcuts',
    credits: 'modalCredits',
    beer: 'modalBeer',
    contact: 'modalContact'
  };
  document.addEventListener('click', (e) => {
    const link = e.target && e.target.closest ? e.target.closest('.site-menu-link') : null;
    if (!link) return;
    e.preventDefault();
    const act = link.getAttribute('data-action');
    if (act && map[act]) openInfoModal(map[act]);
  });
})();

(function appCelular() {
  window.tv90CelBack = function() {
    try {
      const pop = document.querySelector('.tv90-pop:not([hidden])');
      if (pop) {
        const b = pop.querySelector('.tv90-pop-x');
        if (b) b.click();
        else pop.hidden = true;
        return true;
      }
      const tut = document.querySelector('.mobile-tutorial-backdrop.show');
      if (tut) {
        const b = document.getElementById('mobileTutorialClose');
        if (b) b.click();
        return true;
      }
      const m = document.querySelector('.info-modal-backdrop.show');
      if (m) {
        const b = m.querySelector('.info-modal-close');
        if (b) b.click();
        else closeInfoModal(m.id);
        return true;
      }
      if (typeof menuOpen !== 'undefined' && menuOpen) {
        closeMenu();
        return true;
      }
      if (document.fullscreenElement || document.webkitFullscreenElement) {
        (document.exitFullscreen || document.webkitExitFullscreen).call(document);
        return true;
      }
    } catch (e) {}
    return false;
  };
})();

// Convite apoio/Beer legado removido

(function duploCliqueTelaCheia() {
  const tela = document.getElementById('screen');
  if (!tela) return;
  let ultT = 0,
    ultX = 0,
    ultY = 0;
  tela.addEventListener('click', (e) => {
    if (typeof powered === 'undefined' || !powered) {
      ultT = 0;
      return;
    }
    if (document.body.classList.contains('sala-mode') || document.body.classList.contains('game-active')) {
      ultT = 0;
      return;
    }
    if ((typeof menuOpen !== 'undefined' && menuOpen) || document.querySelector('.info-modal-backdrop.show')) {
      ultT = 0;
      return;
    }
    if (e.target.closest && e.target.closest('button, a, input, select, textarea, [role="button"], .menu-item, .tv90-pop')) {
      ultT = 0;
      return;
    }
    const agora = Date.now();
    if (agora - ultT < 380 && Math.abs(e.clientX - ultX) < 45 && Math.abs(e.clientY - ultY) < 45) {
      ultT = 0;
      toggleFullscreen();
      return;
    }
    ultT = agora;
    ultX = e.clientX;
    ultY = e.clientY;
  });
})();

document.addEventListener('click', (e) => {
  const a = e.target.closest && e.target.closest('#modalHow .how-go');
  if (!a) return;
  e.preventDefault();
  const go = a.dataset.go;
  if (document.documentElement.classList.contains('embed-modal')) {
    location.replace(location.pathname + '?abrir=' + (go === 'shortcuts' ? 'atalhos' : 'alo') + '&embed=1' + (/[?&]semjogos=1/.test(location.search) ? '&semjogos=1' : ''));
    return;
  }
  closeInfoModal('modalHow');
  const l = document.querySelector('.site-menu [data-action="' + go + '"]');
  if (l) l.click();
  else openInfoModal(go === 'shortcuts' ? 'modalShortcuts' : 'modalContact');
});

function fimProgAbrir(tent) {
  if (!powered || !lateNightSession.active || currentMode !== 'AOVIVO') return;
  if (document.querySelector('.info-modal-backdrop.show') || document.body.classList.contains('game-active')) {
    if ((tent || 0) < 20) setTimeout(() => fimProgAbrir((tent || 0) + 1), 3000);
    return;
  }
  const menu = document.getElementById('fimMenu');
  if (menu) {
    menu.classList.remove('anim');
    void menu.offsetWidth;
    menu.classList.add('anim');
  }
  openInfoModal('modalFimProg');
}
(function fimProgSetup() {
  const bd = document.getElementById('modalFimProg');
  if (!bd) return;
  const fechar = () => closeInfoModal('modalFimProg');
  bd.querySelectorAll('.alo-mot').forEach((b) => b.addEventListener('click', () => {
    fechar();
    setMode(b.dataset.modo);
  }));
  document.getElementById('modalFimProgClose').addEventListener('click', fechar);
  bd.addEventListener('click', (e) => {
    if (e.target === bd) fechar();
  });
})();

function closeInfoModal(id) {
  const modal = id ? document.getElementById(id) : document.querySelector('.info-modal-backdrop.show');
  if (!modal) return;
  modal.classList.remove('show');
  modal.hidden = true;
  document.body.style.overflow = '';

}

(function setupShortcutClicks() {
  const EMBED_SC = document.documentElement.classList.contains('embed-modal');

  function runAction(action) {
    if (EMBED_SC) {
      try {
        window.parent.postMessage({
          tv90embed: 'shortcut',
          action: action
        }, location.origin);
      } catch (e) {}
      closeInfoModal('modalShortcuts');
      return;
    }
    closeInfoModal('modalShortcuts');
    setTimeout(() => {
      switch (action) {
        case 'power':
          togglePower();
          break;
        case 'fullscreen':
          toggleFullscreen();
          break;
        case 'filter':
          if (powered && typeof toggleCrtFilter === 'function') toggleCrtFilter();
          break;
        case 'clock':
          if (powered && typeof toggleClock === 'function') toggleClock();
          break;
        case 'info':
          if (powered) {
            if (typeof showChannelOsd === 'function') showChannelOsd(3000);
            if (typeof showVideoTitleOsd === 'function') showVideoTitleOsd(3000);
            if (typeof showModeInfoOsd === 'function') showModeInfoOsd(3000);
          }
          break;
        case 'mute':
          if (powered && typeof toggleMute === 'function') toggleMute();
          break;
        case 'menu':
          if (powered && typeof toggleMenu === 'function') toggleMenu();
          break;
        case 'sap':
          toggleCaptions();
          break;
        case 'timer':
          if (powered && typeof openTimerModal === 'function') openTimerModal();
          break;
        case 'vcr-rew':
          if (powered && typeof vcrRewind === 'function') vcrRewind();
          break;
        case 'vcr-ff':
          if (powered && typeof vcrFastForward === 'function') vcrFastForward();
          break;
        case 'mode-padrao':
          if (powered && typeof setMode === 'function') setMode('PADRAO');
          break;
        case 'mode-aovivo':
          if (powered && typeof setMode === 'function') setMode('AOVIVO');
          break;
        case 'mode-musica':
          if (powered && typeof setMode === 'function') setMode('MUSICA');
          break;
        case 'mode-kids':
          if (powered && typeof setMode === 'function') setMode('KIDS');
          break;
        case 'youtube':
          if (powered && typeof openCurrentInYouTube === 'function') openCurrentInYouTube();
          break;
      }
    }, 120);
  }

  window.tv90Shortcut = runAction;

  function bind() {
    if (EMBED_SC) {
      document.querySelectorAll('#modalShortcuts li[data-action="fullscreen"], #modalShortcuts li[data-action="filter"], #modalShortcuts li[data-action="pong"], #modalShortcuts li[data-action="snake"], #modalShortcuts li[data-action="enduro"], #modalShortcuts li[data-action="menu"]').forEach(li => li.remove());
      const h = document.querySelector('#modalShortcuts h2');
      if (h) h.textContent = 'ATALHOS';
      const intro = document.querySelector('#modalShortcuts .modal-intro');
      if (intro) intro.textContent = 'Toque numa função para ativar na TV:';
    }
    if (EMBED_SC || (window.matchMedia && window.matchMedia('(hover: none)').matches)) {
      const pw = document.querySelector('#modalShortcuts li[data-action="power"]');
      if (pw) pw.remove();
    }
    const items = document.querySelectorAll('#modalShortcuts .shortcuts-list li[data-action]');
    items.forEach(li => {
      li.setAttribute('role', 'button');
      li.setAttribute('tabindex', '0');
      li.addEventListener('click', (e) => {
        e.stopPropagation();
        if (li.classList.contains('locked')) return;
        runAction(li.dataset.action);
      });
      li.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          if (li.classList.contains('locked')) return;
          runAction(li.dataset.action);
        }
      });
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bind);
  } else {
    bind();
  }
})();

(function setupCreditos() {
  const lista = document.getElementById('credLista'),
    busca = document.getElementById('credBusca'),
    nEl = document.getElementById('credN');
  if (!lista || !busca) return;
  const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  let itens = [],
    estado = '',
    buscando = false;

  function filtrar() {
    if (estado !== 'ok') return;
    const q = norm(busca.value.trim());
    let n = 0;
    itens.forEach((it) => {
      const ok = !q || it.k.indexOf(q) !== -1;
      it.el.hidden = !ok;
      if (ok) n++;
    });
    nEl.textContent = q ? (n + ' de ' + itens.length) : (itens.length + ' canais');
    let vazio = lista.querySelector('.cred-vazio');
    if (!n) {
      if (!vazio) {
        vazio = document.createElement('span');
        vazio.className = 'cred-vazio';
        lista.appendChild(vazio);
      }
      vazio.textContent = 'Nenhum canal encontrado com esse nome.';
    } else if (vazio) vazio.remove();
  }

  function montar(canais) {
    lista.textContent = '';
    lista.classList.add('grade');
    itens = [];
    canais.forEach((c) => {
      const id = String(c[0] || ''),
        nome = String(c[1] || '').trim();
      if (!/^UC[A-Za-z0-9_-]{20,24}$/.test(id) || !nome) return;
      const el = document.createElement('a');
      el.className = 'cred-item';
      el.href = 'https://www.youtube.com/channel/' + id;
      el.target = '_blank';
      el.rel = 'noopener noreferrer';
      el.textContent = nome;
      lista.appendChild(el);
      itens.push({
        el,
        k: norm(nome)
      });
    });
    if (!itens.length) {
      estado = 'erro';
      lista.classList.remove('grade');
      lista.textContent = 'A lista de canais ainda está sendo montada. Volte daqui a pouco! :)';
      nEl.textContent = '';
      return;
    }
    estado = 'ok';
    filtrar();
  }
  window.creditosAbrir = function() {
    busca.value = '';
    if (buscando) {
      if (estado === 'ok') filtrar();
      return;
    }
    const tinha = estado === 'ok';
    if (tinha) filtrar();
    else {
      estado = 'carregando';
      lista.classList.remove('grade');
      lista.textContent = 'Carregando canais…';
      nEl.textContent = '';
    }
    buscando = true;
    fetch('/creditos.php?z=' + Date.now(), {
        cache: 'no-store'
      }).then((r) => r.ok ? r.json() : Promise.reject())
      .then((j) => {
        buscando = false;
        const c = (j && j.canais) || [];
        if (tinha && !c.length) return;
        montar(c);
      })
      .catch(() => {
        buscando = false;
        if (tinha) return;
        estado = 'erro';
        lista.classList.remove('grade');
        lista.textContent = 'Não consegui carregar a lista de canais agora. Tente de novo daqui a pouco.';
      });
  };
  busca.addEventListener('input', filtrar);
  busca.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') e.preventDefault();
    if (e.key !== 'Escape') e.stopPropagation();
  });
})();

document.querySelectorAll('.info-modal-backdrop').forEach(modal => {
  modal.addEventListener('click', (e) => {
    if (e.target === modal) closeInfoModal(modal.id);
  });
  const closeBtn = modal.querySelector('.info-modal-close');
  if (closeBtn) {
    closeBtn.addEventListener('click', () => closeInfoModal(modal.id));
  }
});

(function setupAoVivoHintHandlers() {
  const modal = document.getElementById('modalAoVivoHint');
  if (!modal) return;

  function markSeen() {
    try {
      localStorage.setItem('canal90_aovivo_hint_seen', '1');
    } catch (e) {}
  }
  const okBtn = document.getElementById('modalAoVivoHintOk');
  if (okBtn) {
    okBtn.addEventListener('click', () => {
      markSeen();
      closeInfoModal('modalAoVivoHint');
    });
  }
  modal.addEventListener('click', (e) => {
    if (e.target === modal) markSeen();
  });
  const xBtn = modal.querySelector('.info-modal-close');
  if (xBtn) xBtn.addEventListener('click', markSeen);
})();

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    const openModal = document.querySelector('.info-modal-backdrop.show');
    if (openModal) {
      e.stopPropagation();
      closeInfoModal(openModal.id);
    }
  }
}, true);

(function() {
  const isTouchDevice = ('ontouchstart' in window) || (navigator.maxTouchPoints > 0);

  let swipeStartX = 0;
  let swipeStartY = 0;
  let swipeStartTime = 0;
  let swipeTracked = false;

  const SWIPE_MIN_DISTANCE = 40;
  const SWIPE_MAX_HORIZONTAL = 80;
  const SWIPE_MAX_DURATION = 1000;
  const SWIPE_MIN_DURATION = 30;

  function anyGameOn() {
    return (typeof pongActive !== 'undefined' && pongActive) ||
      (typeof snakeActive !== 'undefined' && snakeActive) ||
      (typeof enduroActive !== 'undefined' && enduroActive);
  }

  function shouldIgnoreGesture(target) {
    if (anyGameOn()) return true;
    if (target.closest && (
        target.closest('.info-modal-backdrop.show') ||
        target.closest('.menu-overlay.show') ||
        target.closest('.mobile-tutorial-backdrop.show') ||
        target.closest('.pong-overlay.show') ||
        target.closest('.adjust-button') ||
        target.closest('.fs-ch-btn') ||
        target.closest('.fs-exit-btn') ||
        target.closest('.site-menu-link') ||
        target.closest('.video-title-link')
      )) return true;
    if (document.body.classList.contains('fs-mode')) return false;
    if (target.closest && target.closest('.screen')) return false;
    return true;
  }

  if (isTouchDevice) {
    document.addEventListener('touchstart', function(e) {
      if (shouldIgnoreGesture(e.target)) return;
      if (e.touches.length !== 1) {
        swipeTracked = false;
        return;
      }
      const t = e.touches[0];
      swipeStartX = t.clientX;
      swipeStartY = t.clientY;
      swipeStartTime = Date.now();
      swipeTracked = true;
    }, {
      passive: true
    });

    document.addEventListener('touchmove', function(e) {
      if (!swipeTracked || e.touches.length !== 1) return;
      if (anyGameOn()) {
        swipeTracked = false;
        return;
      }
      const t = e.touches[0];
      const dx = Math.abs(t.clientX - swipeStartX);
      const dy = Math.abs(t.clientY - swipeStartY);
      if (dy > 8 && dy > dx && e.cancelable) {
        e.preventDefault();
      }
    }, {
      passive: false
    });

    document.addEventListener('touchend', function(e) {
      if (!swipeTracked || e.changedTouches.length === 0) return;
      swipeTracked = false;
      if (anyGameOn()) return;

      const t = e.changedTouches[0];
      const dx = t.clientX - swipeStartX;
      const dy = t.clientY - swipeStartY;
      const duration = Date.now() - swipeStartTime;

      if (
        duration > SWIPE_MIN_DURATION &&
        duration < SWIPE_MAX_DURATION &&
        Math.abs(dx) < SWIPE_MAX_HORIZONTAL &&
        Math.abs(dx) < Math.abs(dy) &&
        Math.abs(dy) > SWIPE_MIN_DISTANCE
      ) {
        if (typeof changeChannel === 'function' && typeof powered !== 'undefined' && powered) {
          if (dy < 0) {
            changeChannel(1);
          } else {
            changeChannel(-1);
          }
        }
      }
    }, {
      passive: true
    });

    document.addEventListener('touchcancel', function() {
      swipeTracked = false;
    }, {
      passive: true
    });
  }

  const TUTORIAL_KEY = 'canal90_fs_tutorial_seen';
  const tutEl = document.getElementById('mobileTutorial');
  const tutCloseBtn = document.getElementById('mobileTutorialClose');

  function populateTutorialContent() {
    if (!tutEl) return;
    const list = tutEl.querySelector('.mobile-tutorial-list');
    if (!list) return;
    if (isTouchDevice) {
      list.innerHTML = `
        <li>
          <span class="mobile-tutorial-icon">
            <svg class="tut-arrow-up" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M12 19V5"/><path d="m5 12 7-7 7 7"/>
            </svg>
          </span>
          <span>Deslize para cima:<br><b>próximo canal</b></span>
        </li>
        <li>
          <span class="mobile-tutorial-icon">
            <svg class="tut-arrow-down" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M12 5v14"/><path d="m19 12-7 7-7-7"/>
            </svg>
          </span>
          <span>Deslize para baixo:<br><b>canal anterior</b></span>
        </li>
      `;
    } else {
      list.innerHTML = `
        <li>
          <span class="mobile-tutorial-icon">
            <svg class="tut-arrow-up" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M12 19V5"/><path d="m5 12 7-7 7 7"/>
            </svg>
          </span>
          <span>Seta para cima:<br><b>próximo canal</b></span>
        </li>
        <li>
          <span class="mobile-tutorial-icon">
            <svg class="tut-arrow-down" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M12 5v14"/><path d="m19 12-7 7-7-7"/>
            </svg>
          </span>
          <span>Seta para baixo:<br><b>canal anterior</b></span>
        </li>
      `;
    }
  }

  function closeTutorial() {
    if (!tutEl) return;
    tutEl.classList.remove('show');
    tutEl.setAttribute('hidden', '');
    try {
      localStorage.setItem(TUTORIAL_KEY, '1');
    } catch (e) {}
  }

  function openTutorial() {
    if (!tutEl) return;
    populateTutorialContent();
    tutEl.removeAttribute('hidden');
    tutEl.classList.add('show');
  }

  if (tutCloseBtn) tutCloseBtn.addEventListener('click', closeTutorial);
  if (tutEl) {
    tutEl.addEventListener('click', function(e) {
      if (e.target === tutEl) closeTutorial();
    });
  }

  function checkAndShowTutorialOnFs() {
    if (!document.body.classList.contains('fs-mode')) return;
    if (anyGameOn()) return;
    let seen = false;
    try {
      seen = localStorage.getItem(TUTORIAL_KEY) === '1';
    } catch (e) {}
    if (seen) return;
    openTutorial();
  }

  function onFsChange() {
    setTimeout(() => {
      checkAndShowTutorialOnFs();
      evaluateOriHint();
    }, 50);
  }
  document.addEventListener('fullscreenchange', onFsChange);
  document.addEventListener('webkitfullscreenchange', onFsChange);
  document.addEventListener('msfullscreenchange', onFsChange);

  let wasInFsMode = document.body.classList.contains('fs-mode');
  const bodyObserver = new MutationObserver(() => {
    const inFs = document.body.classList.contains('fs-mode');
    checkAndShowTutorialOnFs();
    evaluateOriHint();
    if (inFs === wasInFsMode) return;
    wasInFsMode = inFs;
    if (inFs) {
      const logo = document.getElementById('fsLogo');
      if (logo) {
        logo.style.animation = 'none';
        const txt = logo.querySelector('.fs-logo-text');
        const bars = logo.querySelectorAll('.fs-logo-bars span');
        if (txt) {
          txt.style.animation = 'none';
          void txt.offsetWidth;
          txt.style.animation = '';
        }
        bars.forEach(b => {
          b.style.animation = 'none';
          void b.offsetWidth;
          b.style.animation = '';
        });
        void logo.offsetWidth;
        logo.style.animation = '';
      }
    }
  });
  bodyObserver.observe(document.body, {
    attributes: true,
    attributeFilter: ['class']
  });

  const ORIENTATION_HINT_KEY = 'canal90_orientation_hint_seen';
  const oriHintEl = document.getElementById('orientationHint');
  let oriHintShowTimer = null;
  let oriHintHideTimer = null;
  let oriHintAlreadySeen = false;
  try {
    oriHintAlreadySeen = localStorage.getItem(ORIENTATION_HINT_KEY) === '1';
  } catch (e) {}

  function isPortrait() {
    if (window.matchMedia) {
      return window.matchMedia('(orientation: portrait)').matches;
    }
    return window.innerHeight > window.innerWidth;
  }

  function showOriHint() {
    if (!oriHintEl) return;
    oriHintEl.classList.add('show');
    oriHintAlreadySeen = true;
    try {
      localStorage.setItem(ORIENTATION_HINT_KEY, '1');
    } catch (e) {}
    clearTimeout(oriHintHideTimer);
    oriHintHideTimer = setTimeout(hideOriHint, 6000);
  }

  function hideOriHint() {
    if (!oriHintEl) return;
    oriHintEl.classList.remove('show');
    clearTimeout(oriHintHideTimer);
    clearTimeout(oriHintShowTimer);
    oriHintShowTimer = null;
  }

  function evaluateOriHint() {
    if (!isTouchDevice || !oriHintEl) return;
    if (oriHintAlreadySeen) return;
    const inFs = document.body.classList.contains('fs-mode');
    if (inFs && isPortrait()) {
      if (!oriHintEl.classList.contains('show') && !oriHintShowTimer) {
        oriHintShowTimer = setTimeout(() => {
          oriHintShowTimer = null;
          if (document.body.classList.contains('fs-mode') && isPortrait() && !oriHintAlreadySeen) {
            showOriHint();
          }
        }, 1000);
      }
    } else {
      hideOriHint();
    }
  }

  if (window.matchMedia) {
    const mql = window.matchMedia('(orientation: landscape)');
    const onOriChange = () => evaluateOriHint();
    if (mql.addEventListener) mql.addEventListener('change', onOriChange);
    else if (mql.addListener) mql.addListener(onOriChange);
  }
  window.addEventListener('orientationchange', () => {
    setTimeout(evaluateOriHint, 120);
  });

  const fsExitBtn = document.getElementById('fsExitBtn');
  if (fsExitBtn) {
    fsExitBtn.addEventListener('click', function(e) {
      e.stopPropagation();

      const anyGameActive =
        (typeof pongActive !== 'undefined' && pongActive) ||
        (typeof snakeActive !== 'undefined' && snakeActive) ||
        (typeof enduroActive !== 'undefined' && enduroActive);

      if (isTouchDevice && anyGameActive) {
        const afterStop = () => {
          if (typeof changeChannel === 'function') changeChannel(+1);
        };
        const stopOpts = {
          silent: true
        };

        try {
          if (screen.orientation && typeof screen.orientation.unlock === 'function') {
            screen.orientation.unlock();
          }
        } catch (e) {}

        if (typeof toggleFullscreen === 'function') toggleFullscreen();

        if (typeof pongActive !== 'undefined' && pongActive) pongStop(afterStop, stopOpts);
        else if (typeof snakeActive !== 'undefined' && snakeActive) snakeStop(afterStop, stopOpts);
        else if (typeof enduroActive !== 'undefined' && enduroActive) enduroStop(afterStop, stopOpts);
        return;
      }

      if (typeof toggleFullscreen === 'function') {
        toggleFullscreen();
      } else {
        const exit = document.exitFullscreen || document.webkitExitFullscreen || document.msExitFullscreen;
        if (exit) exit.call(document);
        document.body.classList.remove('fs-mode');
      }
    });
  }

  const IDLE_TIMEOUT_MS = 3000;
  let idleTimer = null;

  function clearIdle() {
    document.body.classList.remove('fs-idle');
    if (idleTimer) {
      clearTimeout(idleTimer);
      idleTimer = null;
    }
    if (document.body.classList.contains('fs-mode')) {
      idleTimer = setTimeout(() => {
        if (document.body.classList.contains('fs-mode')) {
          document.body.classList.add('fs-idle');
        }
      }, IDLE_TIMEOUT_MS);
    }
  }

  ['mousemove', 'touchstart', 'touchmove', 'keydown', 'pointerdown'].forEach(evt => {
    document.addEventListener(evt, clearIdle, {
      passive: true
    });
  });

  let wasInFs = document.body.classList.contains('fs-mode');
  const fsObserver = new MutationObserver(() => {
    const inFs = document.body.classList.contains('fs-mode');
    if (inFs === wasInFs) return;
    wasInFs = inFs;
    if (inFs) {
      clearIdle();
    } else {
      document.body.classList.remove('fs-idle');
      if (idleTimer) {
        clearTimeout(idleTimer);
        idleTimer = null;
      }
    }
  });
  fsObserver.observe(document.body, {
    attributes: true,
    attributeFilter: ['class']
  });

  const joypadEl = document.getElementById('gameJoypad');
  if (joypadEl) {
    const pressedKeys = new Set();

    function dispatchKey(type, key) {
      const ev = new KeyboardEvent(type, {
        key: key,
        code: key,
        bubbles: true,
        cancelable: true
      });
      window.dispatchEvent(ev);
    }

    function pressKey(btn, key) {
      if (pressedKeys.has(key)) return;
      pressedKeys.add(key);
      btn.classList.add('pressed');
      dispatchKey('keydown', key);
    }

    function releaseKey(btn, key) {
      if (!pressedKeys.has(key)) return;
      pressedKeys.delete(key);
      btn.classList.remove('pressed');
      dispatchKey('keyup', key);
    }

    joypadEl.querySelectorAll('.game-joypad-btn').forEach(btn => {
      const key = btn.dataset.jpKey;
      btn.addEventListener('touchstart', (e) => {
        e.preventDefault();
        pressKey(btn, key);
      }, {
        passive: false
      });
      const release = (e) => {
        e.preventDefault();
        releaseKey(btn, key);
      };
      btn.addEventListener('touchend', release);
      btn.addEventListener('touchcancel', release);
      btn.addEventListener('mousedown', (e) => {
        e.preventDefault();
        pressKey(btn, key);
      });
      btn.addEventListener('mouseup', () => releaseKey(btn, key));
      btn.addEventListener('mouseleave', () => releaseKey(btn, key));
    });

    function updateJoypadVisibility() {
      const anyGameActive =
        (typeof pongActive !== 'undefined' && pongActive) ||
        (typeof snakeActive !== 'undefined' && snakeActive) ||
        (typeof enduroActive !== 'undefined' && enduroActive);
      document.body.classList.toggle('game-active', anyGameActive);
      document.body.classList.toggle('enduro-on', typeof enduroActive !== 'undefined' && enduroActive);
      if (!anyGameActive && pressedKeys.size > 0) {
        Array.from(pressedKeys).forEach(k => {
          dispatchKey('keyup', k);
          pressedKeys.delete(k);
        });
        joypadEl.querySelectorAll('.pressed').forEach(b => b.classList.remove('pressed'));
      }
    }
    setInterval(updateJoypadVisibility, 250);
  }
})();



// Sistema de conquistas removido (Fase 3)
function trackMenuPage() {}
function unlockAchievement() {}
function renderAchievements() {}
function isAchievementUnlocked() { return false; }
function loadAchievements() { return {}; }
function loadAchProgress() { return {}; }
function saveAchProgress() {}
