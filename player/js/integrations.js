const TV_COLOR_KEY = 'canal90_tv_color';
const TV_COLOR_CHOSEN_KEY = 'canal90_tv_color_chosen';

function currentTvColor() {
  try {
    const c = localStorage.getItem(TV_COLOR_KEY);
    return TV_FRAMES[c] ? c : 'cinza';
  } catch (e) {
    return 'cinza';
  }
}

function applyTvColor(c) {
  if (!TV_FRAMES[c]) return;
  document.getElementById('tvFrame').src = TV_FRAMES[c];
  document.getElementById('tv').dataset.color = c;
  try {
    localStorage.setItem(TV_COLOR_KEY, c);
  } catch (e) {}
  document.querySelectorAll('.tv-swatch').forEach(b => {
    const on = b.dataset.color === c;
    b.classList.toggle('selected', on);
    b.setAttribute('aria-checked', on ? 'true' : 'false');
  });
}

function showTvColorPicker(expanded) {
  const box = document.getElementById('tvColor');
  if (!box) return;
  box.hidden = false;
  box.classList.toggle('expanded', !!expanded);
  applyTvColor(currentTvColor());
}
(function setupTvColor() {
  const box = document.getElementById('tvColor');
  if (!box) return;
  box.querySelectorAll('.tv-swatch').forEach(b => {
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      applyTvColor(b.dataset.color);
      box.classList.remove('expanded');
      try {
        localStorage.setItem(TV_COLOR_CHOSEN_KEY, '1');
      } catch (_) {}
    });
  });
  if (isAchievementUnlocked('lendario')) {
    let chosen = false;
    try {
      chosen = localStorage.getItem(TV_COLOR_CHOSEN_KEY) === '1';
    } catch (e) {}
    showTvColorPicker(!chosen);
  }
  const nogy = document.getElementById('nogyHit');
  if (nogy) {
    let clicks = 0;
    nogy.addEventListener('click', (e) => {
      e.stopPropagation();
      if (isAchievementUnlocked('lendario')) return;
      clicks++;
      if (clicks >= 90) {
        clicks = 0;
        unlockAchievement('lendario');
      }
    });
  }
})();


// Sistema Beer/Pix legado removido (Fase 3)


(function setupAlo() {
  const form = document.getElementById('aloForm');
  if (!form) return;
  const msg = document.getElementById('aloMsg'),
    count = document.getElementById('aloCount');
  const ok = document.getElementById('aloMsgOk'),
    btn = document.getElementById('aloSend');
  const done = document.getElementById('aloDone'),
    sub = document.getElementById('aloSub');
  const msgLabel = document.getElementById('aloMsgLabel'),
    msgBox = document.getElementById('aloMsgBox');
  const $ = (id) => document.getElementById(id);
  const TEXTOS = {
    mensagem: ['Crítica, sugestão ou elogio: tudo é bem-vindo e eu leio todas! 💙', 'Sua mensagem', 'Escreva aqui...'],
    conteudo: ['Quer sugerir um programa pra passar na TV 90? Manda pra gente, preenchendo certinho todos os campos pra gente analisar. Lembrando que nós priorizamos conteúdos dos anos 80 e 90, vídeos sem excesso de marcas d\'água e com a melhor qualidade possível.', 'Mensagem (opcional)', 'Quer contar algo mais sobre esse vídeo? Escreva aqui...'],
    bug: ['Deu tilt? Manda que a gente conserta.', 'O que aconteceu?', 'Quanto mais detalhes, melhor: o que você fez e o que apareceu na tela...'],
  };
  const menu = $('aloMenu'),
    head = $('aloHead');
  const chosen = $('aloChosen');
  const content = form.closest('.info-modal-content');
  let motivo = 'mensagem';

  function showMenu() {
    form.hidden = true;
    done.hidden = true;
    head.hidden = false;
    menu.hidden = false;
    menu.classList.remove('anim');
    void menu.offsetWidth;
    menu.classList.add('anim');
    if (content) content.scrollTop = 0;
  }

  function setMotivo(m, btnEl) {
    motivo = m;
    form.querySelectorAll('.alo-extra').forEach(x => {
      x.hidden = x.dataset.for !== m;
    });
    document.getElementById('aloMsgReq').hidden = m === 'conteudo';
    ondeAtualiza();
    chosen.innerHTML = btnEl ? btnEl.querySelector('.alo-mot-ic').textContent + ' ' + btnEl.querySelector('b').textContent : '';
    sub.textContent = TEXTOS[m][0];
    msgLabel.textContent = TEXTOS[m][1];
    msg.placeholder = TEXTOS[m][2];
    ok.textContent = '';
    menu.hidden = true;
    head.hidden = true;
    form.hidden = false;
    if (content) content.scrollTop = 0;
    setTimeout(() => {
      const n = $('aloNome');
      if (n && !('ontouchstart' in window)) n.focus();
    }, 80);
  }
  menu.querySelectorAll('.alo-mot').forEach(b => b.addEventListener('click', () => setMotivo(b.dataset.m, b)));
  $('aloBack').addEventListener('click', showMenu);
  window.aloReset = () => {
    if (!done.hidden || form.hidden) showMenu();
  };
  const musField = $('aloMusField');
  $('aloEmissora').addEventListener('change', () => {
    musField.hidden = $('aloEmissora').value !== 'MTV';
  });
  const ondeBox = $('aloOndeBox'),
    ondeTxt = $('aloOndeTxt');

  function ondeAtualiza() {
    const r = form.querySelector('input[name="onde"]:checked'),
      v = r ? r.value : '';
    ondeBox.hidden = !(v === 'TV' || v === 'Outro');
    $('aloOndeLbl').textContent = v === 'Outro' ? 'Qual aparelho?' : 'Marca da TV';
    $('aloOndeReq').hidden = v !== 'Outro';
    ondeTxt.placeholder = v === 'Outro' ? 'Ex.: tablet, videogame, projetor...' : 'Ex.: Samsung, LG, TCL, Philips...';
  }
  form.querySelectorAll('input[name="onde"]').forEach((r) => r.addEventListener('change', () => {
    ondeTxt.value = '';
    ondeAtualiza();
  }));
  showMenu();
  form.addEventListener('input', () => {
    if (ok.style.color) ok.textContent = '';
  });
  form.addEventListener('change', () => {
    if (ok.style.color) ok.textContent = '';
  });
  msg.addEventListener('input', () => {
    count.textContent = msg.value.length + '/1500';
  });
  $('aloAgain').addEventListener('click', () => {
    closeInfoModal('modalContact');
    setTimeout(showMenu, 300);
  });

  const radioVal = (name) => {
    const r = form.querySelector(`input[name="${name}"]:checked`);
    return r ? r.value : '';
  };
  const ytId = (u) => {
    const m = String(u).match(/(?:youtu\.be\/|[?&]v=|\/(?:embed|shorts|live|v)\/)([A-Za-z0-9_-]{11})/);
    return m ? m[1] : (/^[A-Za-z0-9_-]{11}$/.test(u) ? u : '');
  };

  function aparelho() {
    const ua = navigator.userAgent;
    const so = /Android/i.test(ua) ? 'Android' : /iPhone|iPad|iPod/i.test(ua) ? 'iOS' : /Windows/i.test(ua) ? 'Windows' : /Mac/i.test(ua) ? 'Mac' : /Linux/i.test(ua) ? 'Linux' : '?';
    const nav = /TV90App/.test(ua) ? 'App TV 90' : /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /SamsungBrowser/.test(ua) ? 'Samsung' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : '?';
    return `${so} · ${nav} · tela ${screen.width}×${screen.height} · janela ${innerWidth}×${innerHeight}` + (document.body.classList.contains('smart-tv') ? ' · Smart TV' : '');
  }
  const erro = (t, el) => {
    ok.style.color = '#ff9b9b';
    ok.textContent = t;
    if (el) el.focus();
  };

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const nomeEl = $('aloNome');
    const dados = {
      motivo,
      nome: nomeEl.value.trim(),
      email: $('aloEmail').value.trim(),
      mensagem: msg.value.trim(),
      site: $('aloSite').value,
      campos: {}
    };
    if (!dados.nome) return erro('Escreva seu nome.', nomeEl);
    if (dados.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(dados.email)) return erro('Esse e-mail parece estar errado.');
    if (motivo === 'conteudo') {
      const id = ytId($('aloLink').value.trim());
      if (!id) return erro('Cole o link do vídeo no YouTube.', $('aloLink'));
      const c = {
        link: 'https://www.youtube.com/watch?v=' + id,
        programa: $('aloPrograma').value.trim().replace(/\s+/g, ' '),
        emissora: $('aloEmissora').value,
        dia: $('aloDia').value,
        horario: $('aloHorario').value,
        kids: radioVal('kids')
      };
      if (c.programa.length < 2) return erro('Escreva o nome do programa.', $('aloPrograma'));
      if (!c.emissora) return erro('Escolha a emissora.', $('aloEmissora'));
      if (!c.dia) return erro('Escolha o dia.', $('aloDia'));
      if (!c.horario) return erro('Escolha o horário.', $('aloHorario'));
      if (!c.kids) return erro('Diga se é infantil (Kids).');
      if (c.emissora === 'MTV') {
        c.musica = radioVal('musica');
        if (!c.musica) return erro('Diga se é videoclipe (Música).');
      }
      dados.campos = c;
    } else if (motivo === 'bug') {
      const onde = radioVal('onde');
      if (!onde) return erro('Conta onde você encontrou o bug.');
      const det = (onde === 'TV' || onde === 'Outro') ? $('aloOndeTxt').value.trim().replace(/\s+/g, ' ') : '';
      if (onde === 'Outro' && det.length < 2) return erro('Escreva qual é o aparelho.', $('aloOndeTxt'));
      dados.campos = {
        onde,
        detalhe: det,
        aparelho: aparelho()
      };
    }
    if (motivo !== 'conteudo' && dados.mensagem.length < 2) return erro('Escreva sua mensagem.', msg);
    if (location.protocol === 'file:') {
      ok.style.color = '';
      ok.textContent = 'Teste local: o bipe só é enviado no site publicado.';
      return;
    }
    btn.disabled = true;
    ok.style.color = '';
    ok.textContent = 'Enviando...';
    let j = null,
      diag = '';
    for (let t = 0; t < 2 && !j; t++) {
      try {
        const r = await fetch(beerApiUrl('alo.php'), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json'
          },
          body: JSON.stringify(dados)
        });
        const txt = await r.text();
        try {
          j = JSON.parse(txt);
        } catch (pe) {
          diag = 'HTTP ' + r.status;
        }
      } catch (err) {
        diag = (err && err.message) || String(err);
      }
    }
    btn.disabled = false;
    if (!j) {
      console.warn('[TV90] bipe não enviado:', diag);
      return erro('Ops! Não conseguimos enviar agora. Sua mensagem não foi perdida: tente de novo em instantes.' + (BEER_DEBUG ? ' (' + diag + ')' : ''));
    }
    if (!j.ok) return erro(j.erro || 'Não deu pra enviar. Tente de novo.');
    ok.textContent = '';
    msg.value = '';
    count.textContent = '0/1500';
    form.querySelectorAll('.alo-extra input').forEach(i => {
      if (i.type === 'radio') i.checked = false;
      else i.value = '';
    });
    form.querySelectorAll('.alo-extra select').forEach(sl => {
      sl.value = '';
    });
    musField.hidden = true;
    form.hidden = true;
    head.hidden = true;
    done.hidden = false;
    if (content) content.scrollTop = 0;
  });
})();


function trackChannelChange() {
  const p = loadAchProgress();
  p.channelsPassed = (p.channelsPassed || 0) + 1;
  saveAchProgress(p);
  if (p.channelsPassed >= 25) unlockAchievement('plugado');
  if (p.channelsPassed >= 50) unlockAchievement('antenado');
}

(function trackReiDaPoltrona() {
  const STEP = 15;
  const NEED = 5 * 60;
  setInterval(() => {
    if (typeof powered === 'undefined' || !powered || document.hidden) return;
    const gameOn = (typeof pongActive !== 'undefined' && pongActive) ||
      (typeof snakeActive !== 'undefined' && snakeActive) ||
      (typeof enduroActive !== 'undefined' && enduroActive);
    if (gameOn) return;
    const d = new Date();
    const today = d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
    const p = loadAchProgress();
    if (!p.reiDays) p.reiDays = [false, false, false, false, false, false, false];
    if (p.reiToday !== today) {
      p.reiToday = today;
      p.reiTodaySec = 0;
    }
    if (p.reiDays.every(Boolean)) {
      unlockAchievement('rei');
      return;
    }
    if (p.reiDays[d.getDay()] && p.reiTodaySec >= NEED) return;
    p.reiTodaySec = (p.reiTodaySec || 0) + STEP;
    if (p.reiTodaySec >= NEED) p.reiDays[d.getDay()] = true;
    saveAchProgress(p);
    if (p.reiDays.every(Boolean)) unlockAchievement('rei');
  }, STEP * 1000);
})();

function checkCorujao() {
  if (typeof tryActivateLateNightSession === 'function') tryActivateLateNightSession();
  if (_commercialBreak) finishCommercialBreak(true);
}

function trackSnakeScore(score) {
  const p = loadAchProgress();
  if (score > (p.snakeBest || 0)) {
    p.snakeBest = score;
    saveAchProgress(p);
  }
  if (score >= 25) unlockAchievement('gamer');
}

function trackEnduroUnlocked() {
  unlockAchievement('bidu');
}

function trackModeUsed(mode) {
  const p = loadAchProgress();
  if (!p.modesUsed) p.modesUsed = {};
  p.modesUsed[mode] = true;
  saveAchProgress(p);
  if (p.modesUsed.PADRAO && p.modesUsed.AOVIVO && p.modesUsed.KIDS && p.modesUsed.MUSICA) {
    unlockAchievement('expert');
  }
}

function trackEnduroDay(day) {
  const p = loadAchProgress();
  if (day > (p.enduroBestDay || 0)) {
    p.enduroBestDay = day;
    saveAchProgress(p);
  }
}


setInterval(() => {
  if (typeof powered !== 'undefined' && !powered) return;
  if (typeof isPlantaoShown !== 'function' || isPlantaoShown()) return;
  if (typeof currentMode !== 'undefined' && currentMode === 'KIDS') return;
  const ch = CHANNELS[currentChannel];
  if (!ch || ch.name !== 'GLOBO') return;
  if (plantaoState !== null) return;
  if (Math.random() < 0.05) {
    triggerLivePlantao();
  }
}, 60000);



const SALA_MODE = (function() {
  try {
    const q = new URLSearchParams(location.search);
    return q.has('sala') || /\/sala\/?$/.test(location.pathname);
  } catch (e) {
    return false;
  }
})();

(function salaInit() {
  if (!SALA_MODE) return;
  const VIS_KEY = 'tv90_sala_visual',
    CLOCK_KEY = 'tv90_sala_relogio';
  const ls = {
    get(k, d) {
      try {
        const v = localStorage.getItem(k);
        return v === null ? d : v;
      } catch (e) {
        return d;
      }
    },
    set(k, v) {
      try {
        localStorage.setItem(k, v);
      } catch (e) {}
    }
  };
  document.body.classList.add('sala-mode');
  ls.set('canal90_fs_tutorial_seen', '1');
  const CAST = (function() {
    try {
      return new URLSearchParams(location.search).has('cast');
    } catch (e) {
      return false;
    }
  })();
  if (CAST) document.body.classList.add('sala-cast');

  const room = document.createElement('div');
  room.id = 'salaRoom';
  room.setAttribute('aria-hidden', 'true');
  room.innerHTML = `
    <div class="sala-wall"></div>
    <div class="sala-baseboard"></div>
    <div class="sala-floor"></div>
    <div class="sala-lamp"><div class="sala-lamp-glow"></div><div class="sala-lamp-shade"></div><div class="sala-lamp-pole"></div><div class="sala-lamp-base"></div></div>
    <div class="sala-plant"><div class="sala-plant-pot"></div><div class="sala-leaf"></div><div class="sala-leaf"></div><div class="sala-leaf"></div><div class="sala-leaf"></div></div>
    <div class="sala-rack">
      <div class="sala-shelf"><div class="sala-vcr"><span class="sala-vcr-clock" id="salaVcrClock">12:00</span></div></div>
      <div class="sala-shelf"><div class="sala-tape"></div><div class="sala-tape"></div><div class="sala-tape"></div><div class="sala-tape"></div><div class="sala-tape"></div><div class="sala-tape"></div></div>
    </div>`;
  document.body.insertBefore(room, document.body.firstChild);

  const vcrClock = document.getElementById('salaVcrClock');

  function tickClocks() {
    const d = new Date();
    const hh = String(d.getHours()).padStart(2, '0'),
      mm = String(d.getMinutes()).padStart(2, '0');
    if (vcrClock) vcrClock.textContent = hh + (d.getSeconds() % 2 ? ' ' : ':') + mm;
  }
  tickClocks();
  setInterval(tickClocks, 1000);

  const INTRO_MS = 3000;
  const introAudio = new Audio('./player/assets/sfx-intro.mp3');
  introAudio.preload = 'auto';
  window.tv90IntroSound = (on) => {
    try {
      if (on) {
        introAudio.volume = 1;
        introAudio.currentTime = 0;
        const p = introAudio.play();
        if (p && p.catch) p.catch(() => {});
      } else introAudio.pause();
    } catch (e) {}
  };
  const intro = document.createElement('div');
  intro.id = 'salaIntro';
  document.body.appendChild(intro);
  const okTip = document.createElement('div');
  okTip.id = 'salaOkTip';
  okTip.innerHTML = 'Aperte <b>OK</b> para abrir o menu da sua TV';
  document.body.appendChild(okTip);
  const UA = navigator.userAgent || '';
  const TV_UA = /SMART-?TV|SmartTV|Tizen|Web0S|webOS|NetCast|HbbTV|BRAVIA|VIDAA|Hisense|\bAFT[A-Z]|Android ?TV|Google ?TV|CrKey|Roku|Philips|TPVision|NETTV|Vewd|Opera TV|Maple|SonyDTV|Viera|Panasonic|MiTV|MiBOX|Toshiba|Sharp|Aquos|Metz|Skyworth|Coocaa|Konka|Changhong|TV Bro|Puffin TV|\bTV\b|; ?TV;|DTV/i;
  let FORCE_TV = /[?&]tv=1/.test(location.search);
  try {
    if (FORCE_TV) localStorage.setItem('tv90_force_tv', '1');
    else if (/[?&]tv=0/.test(location.search)) localStorage.removeItem('tv90_force_tv');
    else FORCE_TV = localStorage.getItem('tv90_force_tv') === '1';
  } catch (e) {}
  const APP = /[?&]app=1/.test(location.search) || /TV90App/.test(UA);
  if (APP) {
    document.body.classList.add('tv90-app');
    const hints = ['▲▼ MOVER · OK PAUSA · VOLTAR SAI', 'SETAS MOVEM · OK PAUSA · VOLTAR SAI', '◀▶ DIREÇÃO · OK PAUSA · VOLTAR SAI'];
    document.querySelectorAll('.pong-hint').forEach((el, i) => {
      if (hints[i]) el.textContent = hints[i];
    });
    let crtOn = false;
    try {
      crtOn = localStorage.getItem('tv90_app_crt2') === '1';
    } catch (e) {}
    document.body.classList.toggle('no-crt-filter', !crtOn);
    new MutationObserver(() => {
      const on = !document.body.classList.contains('no-crt-filter');
      if (on === crtOn) return;
      crtOn = on;
      try {
        localStorage.setItem('tv90_app_crt2', on ? '1' : '0');
      } catch (e) {}
    }).observe(document.body, {
      attributes: true,
      attributeFilter: ['class']
    });
  }

  if (APP) {
    const ps = document.querySelector('.game-pause-sub');
    if (ps) ps.textContent = 'Aperte OK para continuar';
    const ut = document.getElementById('unlockText');
    if (ut) ut.innerHTML = 'Você desbloqueou um <b>NOVO JOGO</b>! Sempre que quiser jogar o Caranga, abra o menu (<b>OK</b>) e vá em <b>Jogos</b>.';
    const how = document.querySelector('#modalHow .info-modal-content');
    if (how) how.innerHTML = `
      <div class="app-how">
        <div class="ah-col">
          <h2 class="tag-blue">OI, NOVENTISTA!</h2>
          <p>Eu sou o Nogy! Seja bem-vindo de volta aos Anos 80 e 90!</p>
          <p>A TV 90 é um projeto pessoal e sem fins lucrativos, que compartilhei no Canal 90 do YouTube. Todos os vídeos estão no YouTube, em dezenas de canais. Meu único objetivo é reviver os bons tempos da TV aberta no Brasil.</p>
          <h2 class="tag-blue">NO CONTROLE</h2>
          <ul class="ah-keys">
            <li><b>▲ ▼</b><span>muda de canal</span></li>
            <li><b>VOL</b><span>sobe e desce o volume</span></li>
            <li><b>OK</b><span>abre o menu</span></li>
            <li><b>0 – 9</b><span>vai direto pro canal</span></li>
            <li><b>VOLTAR</b><span>fecha o que estiver aberto</span></li>
          </ul>
        </div>
        <div class="ah-col ah-wide">
          <h2 class="tag-blue">MODOS</h2>
          <div class="ah-modes">
            <div><b class="tag-yellow">CLÁSSICO</b><p>7 canais: Cultura, SBT, Globo, Record, Manchete, Band e MTV, com programas sorteados. Depois da MTV, o ciclo recomeça com programas novos.</p></div>
            <div><b class="tag-yellow">AO VIVO</b><p>A programação segue o dia da semana e a hora em que você assiste, como na TV de verdade. Domingo à tarde, passa programa de domingo à tarde!</p></div>
            <div><b class="tag-yellow">KIDS</b><p>Só desenhos e programas infantis, escolhidos a dedo, de todas as emissoras. Pode deixar a criançada assistindo tranquila.</p></div>
            <div><b class="tag-yellow">MÚSICA</b><p>Só videoclipes clássicos dos anos 70, 80 e 90, um atrás do outro. Mudou de canal, pulou de clipe.</p></div>
          </div>
          <p class="callout">Curtiu? Mande sua sugestão no menu: <b>Mais › Me bipa!</b></p>
        </div>
      </div>`;
    const sc = document.querySelector('#modalShortcuts .info-modal-content');
    if (sc) sc.innerHTML = `
      <h2 class="tag-blue" style="margin-top:0">CONTROLE REMOTO</h2>
      <p class="modal-intro">Tudo funciona com o controle da sua TV:</p>
      <ul class="app-keys">
        <li><b>▲ ▼</b><span>Muda de canal</span></li>
        <li><b>VOL + −</b><span>Volume (◀ ▶ também)</span></li>
        <li><b>OK</b><span>Abre o menu</span></li>
        <li><b>0 – 9</b><span>Vai direto pro canal</span></li>
        <li><b>VOLTAR</b><span>Fecha menus e janelas</span></li>
        <li><b>VOLTAR 2×</b><span>Sai do app</span></li>
        <li><b>MUTE</b><span>Tira e volta o som</span></li>
        <li><b>JOGOS</b><span>OK pausa · VOLTAR sai</span></li>
      </ul>`;
    const fitModal = (bd) => {
      const m = bd && bd.querySelector('.info-modal');
      if (!m) return;
      const c = m.querySelector('.info-modal-content') || m;
      c.style.zoom = '';
      const cs = getComputedStyle(m);
      const maxH = window.innerHeight * 0.92 - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
      let z = 1;
      for (let i = 0; i < 5; i++) {
        const h = c.getBoundingClientRect().height;
        if (h <= maxH + 1) break;
        z = Math.max(0.45, z * (maxH / h) * 0.985);
        c.style.zoom = String(z);
      }
    };
    let fitT = null;
    const fitOpen = () => {
      clearTimeout(fitT);
      fitT = setTimeout(() => {
        const open = document.querySelectorAll('.info-modal-backdrop.show');
        document.body.classList.toggle('tv90-modal-open', open.length > 0);
        if (open.length) {
          try {
            hideSwipeTip();
            hideOkTip();
          } catch (e) {}
        }
        open.forEach(fitModal);
      }, 60);
    };
    document.querySelectorAll('.info-modal-backdrop').forEach((bd) => {
      new MutationObserver(fitOpen).observe(bd, {
        attributes: true,
        attributeFilter: ['class', 'hidden'],
        subtree: true,
        childList: true
      });
    });
    window.addEventListener('resize', fitOpen);
  }
  if (APP) {
    let keep = null;
    const keepAlive = (on) => {
      if (on && !keep) {
        const ctx = typeof ensureAudio === 'function' ? ensureAudio() : null;
        if (!ctx) return;
        try {
          const o = ctx.createOscillator(),
            g = ctx.createGain();
          o.frequency.value = 30;
          g.gain.value = 0.0006;
          o.connect(g);
          g.connect(ctx.destination);
          o.start();
          keep = {
            o,
            g
          };
        } catch (e) {}
      } else if (!on && keep) {
        try {
          keep.o.stop();
          keep.o.disconnect();
          keep.g.disconnect();
        } catch (e) {}
        keep = null;
      }
    };
    let nativeOn = false;
    new MutationObserver(() => {
      const g = document.body.classList.contains('game-active');
      if (window.TV90Native && TV90Native.audio) {
        if (g !== nativeOn) {
          nativeOn = g;
          try {
            TV90Native.audio(g);
          } catch (e) {}
        }
        return;
      }
      keepAlive(g);
    }).observe(document.body, {
      attributes: true,
      attributeFilter: ['class']
    });
  }
  const IS_TV = APP || FORCE_TV || (TV_UA.test(UA) && !/Mobile|iPhone|iPad|iPod/i.test(UA));
  const TOUCH = !IS_TV && ((typeof isTouchDeviceGlobal === 'function') ? isTouchDeviceGlobal() :
    (('ontouchstart' in window) || navigator.maxTouchPoints > 0));
  if (IS_TV) document.body.classList.add('sala-tv');
  const menuBtn = document.createElement('button');
  menuBtn.id = 'salaMenuBtn';
  menuBtn.type = 'button';
  menuBtn.textContent = 'MENU';
  menuBtn.setAttribute('aria-label', 'Abrir o menu da TV');
  document.body.appendChild(menuBtn);
  const swipeTip = document.createElement('div');
  swipeTip.id = 'salaSwipeTip';
  swipeTip.innerHTML = TOUCH ?
    '<div><b>Deslize</b> para cima ou para baixo</div>' + '<div class="sala-swipe-arrows" aria-hidden="true"><span class="sw-track"><svg class="sw-arrow sw-up" viewBox="0 0 24 80"><defs><linearGradient id="swGradUp" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#6cf" stop-opacity="0"/><stop offset="1" stop-color="#9ef" stop-opacity="1"/></linearGradient></defs><rect x="10" y="14" width="4" height="64" rx="2" fill="url(#swGradUp)"/><path d="M2 20 L12 4 L22 20" fill="none" stroke="#9ef" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg></span><span class="sw-track"><svg class="sw-arrow sw-down" viewBox="0 0 24 80"><defs><linearGradient id="swGradDown" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#6cf" stop-opacity="0"/><stop offset="1" stop-color="#9ef" stop-opacity="1"/></linearGradient></defs><rect x="10" y="2" width="4" height="64" rx="2" fill="url(#swGradDown)"/><path d="M2 60 L12 76 L22 60" fill="none" stroke="#9ef" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg></span></div>' + '<div>para mudar os canais ou use as teclas do seu controle remoto</div>' :
    '<div>Use as setas</div>' + '<div class="sala-swipe-arrows" aria-hidden="true"><span class="sw-track"><svg class="sw-arrow sw-up" viewBox="0 0 24 80"><defs><linearGradient id="swGradUp" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#6cf" stop-opacity="0"/><stop offset="1" stop-color="#9ef" stop-opacity="1"/></linearGradient></defs><rect x="10" y="14" width="4" height="64" rx="2" fill="url(#swGradUp)"/><path d="M2 20 L12 4 L22 20" fill="none" stroke="#9ef" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg></span><span class="sw-track"><svg class="sw-arrow sw-down" viewBox="0 0 24 80"><defs><linearGradient id="swGradDown" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#6cf" stop-opacity="0"/><stop offset="1" stop-color="#9ef" stop-opacity="1"/></linearGradient></defs><rect x="10" y="2" width="4" height="64" rx="2" fill="url(#swGradDown)"/><path d="M2 60 L12 76 L22 60" fill="none" stroke="#9ef" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg></span></div>' + (APP ? '<div>do controle remoto para mudar os canais</div>' : '<div>do teclado ou do seu controle remoto para mudar os canais</div>');
  document.body.appendChild(swipeTip);
  let swipeTimer = null,
    swipeTipCancel = false;

  function hideSwipeTip() {
    swipeTipCancel = true;
    swipeTip.classList.remove('show');
    clearTimeout(swipeTimer);
  }

  function showSwipeTip() {
    if (CAST) return;
    if (document.body.classList.contains('game-active')) return;
    swipeTip.classList.add('show');
    clearTimeout(swipeTimer);
    swipeTimer = setTimeout(hideSwipeTip, 5000);
  }
  const _changeChannel = changeChannel;
  changeChannel = function() {
    hideSwipeTip();
    return _changeChannel.apply(this, arguments);
  };
  setInterval(() => {
    if (document.body.classList.contains('game-active') && swipeTip.classList.contains('show')) hideSwipeTip();
    document.body.classList.toggle('sala-on', !!powered && !introRunning && !waitingGesture);
  }, 300);
  let introMuting = false;
  var TVLEVE_BRAIN = CAST && /[?&]espera=1/.test(location.search);
  var tvFsNeedKey = false;
  if (TVLEVE_BRAIN) {
    document.body.classList.add('no-crt-filter');
    const onFs = () => {
      let on = false;
      try {
        const d = window.parent.document;
        on = !!(d.fullscreenElement || d.webkitFullscreenElement);
      } catch (e) {}
      if (on) tvFsNeedKey = false;
      if (typeof menuOpen !== 'undefined' && menuOpen && menuScreen === 'funcoes') renderMenu();
    };
    try {
      window.parent.document.addEventListener('fullscreenchange', onFs);
      window.parent.document.addEventListener('webkitfullscreenchange', onFs);
    } catch (e) {}
  }
  let introRunning = false;
  let waitingGesture = false;
  let videoReady = false;
  let appHold = false;
  if (APP) {
    window.TV90_REVEAL_MS = 300;
    window.tv90AppReveal = () => {
      if (!appHold) return;
      appHold = false;
      if (typeof applyMuteToPlayer === 'function') applyMuteToPlayer();
      if (typeof applyVolumeToPlayer === 'function') applyVolumeToPlayer();
    };
  }
  window.tv90AppHoldOn = () => {
    if (APP) appHold = true;
  };
  const _buildUrl = buildYouTubeUrl;
  buildYouTubeUrl = function(id, start) {
    let u = _buildUrl(id, start);
    if (APP) appHold = true;
    if ((introMuting || APP) && !/[?&]mute=1/.test(u)) u += '&mute=1';
    return u;
  };
  const _sendYT = sendYTCommand;
  sendYTCommand = function(func, args) {
    if ((introMuting || appHold) && (func === 'unMute' || func === 'setVolume')) return;
    return _sendYT.apply(this, arguments);
  };

  function showIntroScreen(withSound) {
    const bars = ['#ffffff', '#ffd840', '#ffd840', '#30ff30', '#30ff30', '#30c0ff', '#30c0ff', '#ff3030']
      .map((c, i) => `<span style="--bar-color:${c};--bar-delay:${(0.05 + i * 0.1).toFixed(2)}s;--white-delay:${(i * 0.4).toFixed(1)}s"></span>`).join('');
    intro.innerHTML = `<div class="sala-intro-logo"><div class="fs-logo-text">TV 90 – FORK</div><div class="fs-logo-bars">${bars}</div></div>` +
      `<div class="sala-intro-wait">${CAST ? 'Aperte <b>⏻</b> no controle do celular para ligar' : IS_TV ? 'Aperte <b>OK</b> no controle para ligar sua TV' : (TOUCH && /Mobile|iPhone|iPod/i.test(UA)) ? '<b>Toque na tela</b> para ligar sua TV' : TOUCH ? '<b>Toque na tela</b> ou aperte <b>OK</b> para ligar sua TV' : 'Aperte <b>OK</b> ou clique para ligar sua TV'}</div>`;
    intro.classList.remove('out');
    intro.classList.add('show');
    waitingGesture = true;
    introSoundPending = false;
    if (withSound) {
      introSoundPending = true;
      try {
        introAudio.volume = 1;
        introAudio.currentTime = 0;
        const p = introAudio.play();
        if (p && p.then) p.then(() => {
          introSoundPending = false;
        }).catch(() => {});
      } catch (e) {}
    }
  }

  function silentPowerOn() {
    if (powered) return;
    memoAplicar();
    if (typeof checkCorujao === 'function') checkCorujao();
    if (typeof trackModeUsed === 'function') trackModeUsed(currentMode);
    if (more_realistic_broadcast && !broadcastTimelineEpoch) {
      broadcastTimelineEpoch = Date.now();
      const initialState = channelState[currentChannel];
      if (initialState && initialState.videoIndex >= 0 && initialState.startWallTime > 0 && initialState.startWallTime < broadcastTimelineEpoch) {
        initialState.startWallTime = broadcastTimelineEpoch;
      }
    }

    introMuting = true;
    videoReady = false;
    powered = true;
    setPoweredVisual(true);
    scheduleNextCommercial(true);
    pendingStaticEnd = function() {
      videoReady = true;
    };
    loadCurrentChannel();
  }

  function finishIntro() {
    if (introRunning) return;
    introRunning = true;
    waitingGesture = false;
    if (!TVLEVE_BRAIN) {
      try {
        introAudio.pause();
      } catch (e) {}
    }
    if (!powered) silentPowerOn();
    intro.classList.add('out');
    setTimeout(() => intro.classList.remove('show', 'out'), 350);
    if (!CAST) {
      showStatic(true);
      startStaticSound();
    }
    const t0 = Date.now();
    const done = () => {
      showStatic(false);
      stopStaticSound();
      introMuting = false;
      introRunning = false;
      pendingStaticEnd = null;
      sendYTCommand('unMute');
      applyVolumeToPlayer();
      sendYTCommand('playVideo');
      showChannelOsd(2500);
      memoAviso();
      if (typeof startVhsTracking === 'function') startVhsTracking();
      if (clockOn) setClockVisible(true);
      swipeTipCancel = false;
      setTimeout(() => {
        if (!swipeTipCancel && powered && !(typeof menuOpen !== 'undefined' && menuOpen)) showSwipeTip();
      }, 2000);
      scheduleOkTip();
    };
    const wait = () => {
      const el = Date.now() - t0;
      if ((videoReady && el >= 700) || el >= 7000) done();
      else setTimeout(wait, 100);
    };
    wait();
  }
  let introSoundPending = false;

  function startIntro() {
    if (introSoundPending && !introRunning) {
      introSoundPending = false;
      introRunning = true;
      waitingGesture = false;
      const w = intro.querySelector('.sala-intro-wait');
      if (w) w.style.visibility = 'hidden';
      try {
        introAudio.volume = 1;
        introAudio.currentTime = 0;
        const p = introAudio.play();
        if (p && p.catch) p.catch(() => {});
      } catch (e) {}
      requestRealFs();
      setTimeout(() => {
        introRunning = false;
        finishIntro();
      }, 3000);
      return;
    }
    requestRealFs();
    finishIntro();
  }
  window.salaStartIntro = startIntro;
  if (APP && !CAST) setTimeout(() => {
    try {
      silentPowerOn();
    } catch (e) {}
  }, 0);

  function bootIntro() {
    showIntroScreen(!/[?&]espera=1/.test(location.search));
    silentPowerOn();
    if (CAST || APP) {
      const w = intro.querySelector('.sala-intro-wait');
      if (w) w.style.visibility = 'hidden';
      introSoundPending = false;
      if (!/[?&]espera=1/.test(location.search)) setTimeout(() => {
        if (waitingGesture) finishIntro();
      }, APP ? 1500 : 3500);
    }
  }
  const _powerOff = powerOff;
  powerOff = function() {
    const was = powered;
    const r = _powerOff.apply(this, arguments);
    if (was) setTimeout(() => {
      if (!powered) showIntroScreen(false);
    }, 900);
    return r;
  };

  const TIP_KEY = 'tv90_sala_ok_tip';
  let tipTimer = null;

  function hideOkTip() {
    okTip.classList.remove('show');
    clearTimeout(tipTimer);
  }
  if (!TOUCH) okTip.innerHTML = APP ? 'Aperte <b>OK</b> no controle para abrir o menu da sua TV' : 'Aperte <b>OK</b> (ou Enter) para abrir o menu da sua TV';

  function scheduleOkTip() {
    if (TOUCH || CAST) return;
    if (ls.get(TIP_KEY, '0') === '1') return;
    setTimeout(() => {
      if (!powered || ls.get(TIP_KEY, '0') === '1') return;
      ls.set(TIP_KEY, '1');
      okTip.classList.add('show');
      tipTimer = setTimeout(hideOkTip, 5000);
    }, 5000);
  }

  let visual = 'cheia';

  function applyVisual() {
    const gameNow = document.body.classList.contains('game-active');
    if (visual === 'sala' && !gameNow) {
      document.body.classList.remove('fs-mode');
      document.body.classList.add('sala-room');
    } else {
      document.body.classList.remove('sala-room');
      document.body.classList.add('fs-mode');
    }
    try {
      window.dispatchEvent(new Event('resize'));
    } catch (e) {}
  }
  window.salaSetVisual = function(v) {
    visual = v === 'sala' ? 'sala' : 'cheia';
    applyVisual();
  };
  window.salaGetVisual = () => visual;
  applyVisual();
  new MutationObserver((() => {
    let g = false;
    return () => {
      const now = document.body.classList.contains('game-active');
      if (now !== g) {
        g = now;
        applyVisual();
      }
    };
  })()).observe(document.body, {
    attributes: true,
    attributeFilter: ['class']
  });
  ['fullscreenchange', 'webkitfullscreenchange'].forEach(ev =>
    document.addEventListener(ev, () => setTimeout(applyVisual, 0)));

  function requestRealFs() {
    if (document.fullscreenElement || document.webkitFullscreenElement) return;
    const el = document.documentElement;
    const req = el.requestFullscreen || el.webkitRequestFullscreen;
    if (req) {
      try {
        const p = req.call(el);
        if (p && p.catch) p.catch(() => {});
      } catch (e) {}
    }
  }

  let clockOn = ls.get(CLOCK_KEY, '0') === '1';
  window.salaClockOn = () => clockOn;
  window.salaSetClock = function(on) {
    clockOn = !!on;
    ls.set(CLOCK_KEY, clockOn ? '1' : '0');
    if (typeof powered !== 'undefined' && powered) setClockVisible(clockOn);
  };
  const _powerOn = powerOn;
  powerOn = function() {
    const r = _powerOn.apply(this, arguments);
    if (clockOn) setTimeout(() => {
      if (powered) setClockVisible(true);
    }, 1200);
    return r;
  };

  let ptrTimer = null;
  document.addEventListener('mousemove', () => {
    document.body.classList.add('sala-pointer');
    clearTimeout(ptrTimer);
    ptrTimer = setTimeout(() => document.body.classList.remove('sala-pointer'), 2500);
  });
  document.addEventListener('mousedown', () => {
    if (waitingGesture) startIntro();
    else requestRealFs();
  });
  ['click', 'pointerup', 'touchend'].forEach(ev => document.addEventListener(ev, () => {
    if (waitingGesture && !introRunning) startIntro();
  }, {
    passive: true
  }));

  const PAIR_ON = location.protocol !== 'file:' && !APP && (CAST || !TOUCH) && typeof fetch === 'function' && !/[?&]semqr/.test(location.search);
  const RELAY = '/tv/relay.php';
  const PONTE = '/ponte';
  const PONTE_ON = location.protocol !== 'file:' && typeof WebSocket === 'function' && !/[?&]semponte/.test(location.search);
  const PAIR = {
    t: '',
    k: '',
    code: '',
    qr: '',
    url: '',
    host: location.host + '/qr',
    n: 0,
    since: 0,
    card: false,
    lastShown: 0,
    lastPushed: '',
    p: false,
    ws: null,
    wsFails: 0
  };
  async function ponte(path, data, ms) {
    let to = null;
    const prazo = new Promise((_, rej) => {
      to = setTimeout(() => rej(new Error('timeout')), ms || 8000);
    });
    const ped = (async () => {
      const r = await fetch(PONTE + path, {
        method: 'POST',
        cache: 'no-store',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(data || {})
      });
      let j = null;
      try {
        j = await r.json();
      } catch (e) {}
      if (!r.ok || !j) {
        const e = new Error('http ' + r.status);
        e.status = (r.ok && !j) ? 404 : r.status;
        throw e;
      }
      return j;
    })();
    ped.catch(() => {});
    try {
      return await Promise.race([ped, prazo]);
    } finally {
      clearTimeout(to);
    }
  }
  async function relay(data, ms) {
    const ac = ('AbortController' in window) ? new AbortController() : null;
    let to = null;
    const prazo = new Promise((_, rej) => {
      to = setTimeout(() => {
        try {
          if (ac) ac.abort();
        } catch (e) {}
        rej(new Error('timeout'));
      }, ms || 30000);
    });
    const ped = (async () => {
      const r = await fetch(RELAY, {
        method: 'POST',
        cache: 'no-store',
        signal: ac ? ac.signal : undefined,
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded'
        },
        body: new URLSearchParams(data).toString()
      });
      if (r.status === 410 || r.status === 404) {
        const e = new Error('gone');
        e.gone = true;
        throw e;
      }
      if (!r.ok) throw new Error('http ' + r.status);
      return await r.json();
    })();
    ped.catch(() => {});
    try {
      return await Promise.race([ped, prazo]);
    } finally {
      clearTimeout(to);
    }
  }
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));

  function makeQr(url) {
    try {
      const q = qrcode(0, 'M');
      q.addData(url);
      q.make();
      return q.createDataURL(8, 2);
    } catch (e) {
      return '';
    }
  }

  function pairBoxHtml(big) {
    if (!PAIR.code) return '<div class="sala-pair"><div class="sala-pair-txt">Gerando código…</div></div>';
    const escP = (s) => String(s || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    return `<div class="sala-pair${big ? ' big' : ''}"><img class="sala-pair-qr" src="${escP(PAIR.qr)}" alt="QR code">` +
      `<div class="sala-pair-txt">Aponte a câmera do celular<br>ou acesse <b>${escP(PAIR.host)}</b><br>e digite o código:` +
      `<div class="sala-pair-code">${escP(PAIR.code)}</div>` +
      (big ? `<div class="sala-pair-n">${PAIR.n ? 'Celulares conectados: ' + Number(PAIR.n) : 'Nenhum celular conectado'}</div>` : '') +
      `</div></div>`;
  }

  function pairShown() {
    if (PAIR.p) return;
    if (!PAIR.t || Date.now() - PAIR.lastShown < 60000) return;
    PAIR.lastShown = Date.now();
    relay({
      a: 'shown',
      t: PAIR.t,
      k: PAIR.k
    }).catch(() => {});
  }

  function pairPushState(force) {
    if (!PAIR.t || !window.tv90Cast) return;
    const st = JSON.stringify(window.tv90Cast.state());
    if (!force && st === PAIR.lastPushed) return;
    if (PAIR.p) {
      if (PAIR.ws && PAIR.ws.readyState === 1) {
        try {
          PAIR.ws.send('{"st":' + st + '}');
          PAIR.lastPushed = st;
        } catch (e) {}
      }
      return;
    }
    PAIR.lastPushed = st;
    relay({
      a: 'state',
      t: PAIR.t,
      k: PAIR.k,
      st
    }).then(j => {
      if (j && typeof j.n === 'number') pairCount(j.n);
    }).catch(() => {});
  }

  function pairCount(n) {
    if (n === PAIR.n) return;
    PAIR.n = n;
    if (n > 0) pairCard(false);
    if (typeof menuOpen !== 'undefined' && menuOpen && menuScreen === 'sala-parear') renderMenu();
  }
  const pairCardEl = document.createElement('div');
  pairCardEl.id = 'salaPairCard';
  document.body.appendChild(pairCardEl);
  let pairCardTimer = null;

  function pairCard(on) {
    clearTimeout(pairCardTimer);
    PAIR.card = !!on && !!PAIR.code;
    if (PAIR.card) {
      pairCardEl.innerHTML = `<div class="sala-pair-card-title">CONTROLE NO CELULAR</div>${pairBoxHtml(false)}`;
      pairShown();
      pairCardTimer = setTimeout(() => pairCard(false), 15000);
    }
    pairCardEl.classList.toggle('show', PAIR.card);
  }
  let pairWasOn = false;
  setInterval(() => {
    const on = !!powered && !introRunning && !waitingGesture;
    if ((!on || (typeof menuOpen !== 'undefined' && menuOpen)) && PAIR.card) pairCard(false);
    pairWasOn = on;
  }, 500);
  PAIR.gen = 0;
  PAIR.okAt = Date.now();

  function pairKick() {
    if (!PAIR.t) return;
    PAIR.okAt = Date.now();
    if (PAIR.p) {
      const w = PAIR.ws;
      if (w) {
        try {
          w.close();
        } catch (e) {}
      }
      return;
    }
    PAIR.gen++;
    pairLoop();
  }

  function pairCmds(cmds) {
    if (!(cmds || []).length) return;
    PAIR.gotCmd = Date.now();
    let hello = false;
    cmds.forEach((c) => {
      if (c[0] === 'hello') {
        hello = true;
        return;
      }
      try {
        window.tv90Cast.cmd(c[0], c[1]);
      } catch (e) {}
    });
    pairPushState(hello);
  }

  function pairWsClose() {
    const w = PAIR.ws;
    PAIR.ws = null;
    if (w) {
      try {
        w.onclose = w.onerror = w.onmessage = null;
        w.close();
      } catch (e) {}
    }
  }

  function pairWs() {
    const gen = PAIR.gen;
    const falhou = () => {
      if (gen !== PAIR.gen) return;
      PAIR.wsFails++;
      setTimeout(async () => {
        if (gen !== PAIR.gen) return;
        if (PAIR.wsFails >= 2) {
          try {
            await ponte('/join', {
              t: PAIR.t
            }, 6000);
          } catch (e) {
            if (gen !== PAIR.gen) return;
            if (e && (e.status === 410 || e.status === 404)) {
              PAIR.wsFails = 0;
              PAIR.gen++;
              return pairStart();
            }
          }
          if (gen !== PAIR.gen) return;
        }
        abre();
      }, Math.min(8000, 1200 * PAIR.wsFails));
    };
    const abre = () => {
      if (gen !== PAIR.gen) return;
      let ws;
      try {
        ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + PONTE + '/ws?t=' + PAIR.t + '&k=' + PAIR.k);
      } catch (e) {
        falhou();
        return;
      }
      PAIR.ws = ws;
      ws.onopen = () => {
        PAIR.wsFails = 0;
        PAIR.okAt = Date.now();
        PAIR.lastPushed = '';
        pairPushState(true);
      };
      ws.onmessage = (ev) => {
        PAIR.okAt = Date.now();
        if (ev.data === 'pong') return;
        let j = null;
        try {
          j = JSON.parse(ev.data);
        } catch (e) {
          return;
        }
        if (!j) return;
        if (typeof j.n === 'number') pairCount(j.n);
        pairCmds(j.cmds);
      };
      ws.onclose = (ev) => {
        if (PAIR.ws !== ws) return;
        PAIR.ws = null;
        if (ev && (ev.code === 4000 || ev.code === 4410)) return;
        falhou();
      };
      ws.onerror = () => {
        try { ws.close(); } catch (e) {}
      };
    };
    abre();
  }
  setInterval(() => {
    if (PAIR.p && PAIR.ws && PAIR.ws.readyState === 1) {
      try {
        PAIR.ws.send('ping');
      } catch (e) {}
    }
  }, 25000);
  window.tv90PairShown = () => pairShown();
  async function pairStart() {
    const gen = PAIR.gen;
    pairWsClose();
    for (;;) {
      try {
        let j = null,
          nova = false;
        try {
          const W = window.parent;
          if (W !== window && W.tv90PrePair && !W.tv90PreUsed) {
            W.tv90PreUsed = true;
            const pj = await W.tv90PrePair;
            if (pj && pj.t && pj.k && pj.code) {
              j = {
                t: pj.t,
                k: pj.k,
                code: pj.code
              };
              nova = true;
            }
          }
        } catch (e) {}
        if (gen !== PAIR.gen) return;
        if (!j && PONTE_ON) {
          try {
            j = await ponte('/create', {}, 8000);
            nova = !!(j && j.t && j.k && j.code);
            if (!nova) j = null;
          } catch (e) {}
        }
        if (gen !== PAIR.gen) return;
        if (!j) j = await relay({
          a: 'create'
        }, 15000);
        if (gen !== PAIR.gen) return;
        PAIR.okAt = Date.now();
        PAIR.p = nova;
        PAIR.wsFails = 0;
        PAIR.t = j.t;
        PAIR.k = j.k;
        PAIR.code = j.code;
        PAIR.since = 0;
        PAIR.lastShown = Date.now();
        PAIR.lastPushed = '';
        PAIR.url = location.origin + '/tv/controle.html?t=' + j.t;
        PAIR.qr = makeQr(PAIR.url);
        if (typeof menuOpen !== 'undefined' && menuOpen && menuScreen === 'sala-parear') renderMenu();
        if (nova) return pairWs();
        pairPushState(true);
        return pairLoop();
      } catch (e) {
        await sleep(15000);
      }
    }
  }
  async function pairLoop() {
    let fails = 0;
    const gen = PAIR.gen;
    for (;;) {
      if (gen !== PAIR.gen) return;
      try {
        const j = await relay({
          a: 'poll',
          t: PAIR.t,
          k: PAIR.k,
          s: PAIR.since,
          n: PAIR.n
        }, 30000);
        if (gen !== PAIR.gen) return;
        fails = 0;
        PAIR.okAt = Date.now();
        PAIR.since = j.seq || PAIR.since;
        pairCount(j.n || 0);
        let hello = false;
        if ((j.cmds || []).length) PAIR.gotCmd = Date.now();
        (j.cmds || []).forEach(([, cmd, arg]) => {
          if (cmd === 'hello') {
            hello = true;
            return;
          }
          try {
            window.tv90Cast.cmd(cmd, arg);
          } catch (e) {}
        });
        if ((j.cmds || []).length) pairPushState(hello);
        if (!j.n) await sleep(2000);
      } catch (e) {
        if (gen !== PAIR.gen) return;
        if (e && e.gone) return pairStart();
        fails++;
        await sleep(Math.min(15000, 1000 * fails));
      }
    }
  }
  window.tv90Pair = PAIR;
  if (PAIR_ON) {
    setTimeout(pairStart, (() => {
      try {
        return window.parent !== window && window.parent.tv90PrePair ? 0 : 1500;
      } catch (e) {
        return 1500;
      }
    })());
    setInterval(() => {
      if (Date.now() - PAIR.okAt > 45000) pairKick();
    }, 5000);
    const volta = () => {
      if (!document.hidden && Date.now() - PAIR.okAt > 8000) pairKick();
    };
    document.addEventListener('visibilitychange', volta);
    window.addEventListener('pageshow', volta);
    try {
      window.parent.addEventListener('pageshow', volta);
      window.parent.document.addEventListener('visibilitychange', volta);
    } catch (e) {}
  }

  const PIX = (rects) => `<svg viewBox="0 0 16 16" shape-rendering="crispEdges"><g fill="currentColor">${rects}</g></svg>`;
  const ICON_JOGOS = PIX('<rect x="7" y="1" width="2" height="7"/><rect x="5" y="0" width="6" height="3"/><rect x="2" y="8" width="12" height="2"/><rect x="1" y="10" width="14" height="5"/><rect x="3" y="11" width="2" height="2" fill="#00f"/><rect x="11" y="11" width="2" height="2" fill="#00f"/>');
  const ICON_PHONE = PIX('<rect x="4" y="0" width="8" height="1"/><rect x="3" y="1" width="1" height="14"/><rect x="12" y="1" width="1" height="14"/><rect x="4" y="15" width="8" height="1"/><rect x="4" y="2" width="8" height="10" opacity=".45"/><rect x="7" y="13" width="2" height="1"/>');
  const ICON_POWER = PIX('<rect x="7" y="0" width="2" height="8"/><rect x="3" y="3" width="2" height="2"/><rect x="11" y="3" width="2" height="2"/><rect x="1" y="5" width="2" height="5"/><rect x="13" y="5" width="2" height="5"/><rect x="2" y="10" width="2" height="2"/><rect x="12" y="10" width="2" height="2"/><rect x="4" y="12" width="2" height="2"/><rect x="10" y="12" width="2" height="2"/><rect x="5" y="14" width="6" height="2"/>');
  salaCtx = {
    CAST,
    APP,
    TVLEVE: TVLEVE_BRAIN,
    PAIR_ON,
    clockOn: () => clockOn,
    visual: () => visual,
    modesDirect: () => salaModesDirect,
    tvFsOn: () => {
      try {
        const d = window.parent.document;
        return !!(d.fullscreenElement || d.webkitFullscreenElement);
      } catch (e) {
        return false;
      }
    },
    tvFsNo: () => {
      try {
        return !!window.parent.tvFsBroken;
      } catch (e) {
        return false;
      }
    },
    tvFsNeedKey: () => tvFsNeedKey,
    crop: () => {
      try {
        return window.parent.tvSemCorte ? !!window.parent.tvSemCorte() : null;
      } catch (e) {
        return null;
      }
    },
    cropToggle: () => {
      try {
        window.parent.tvSemCorteSet(!window.parent.tvSemCorte());
      } catch (e) {}
    },
    formato: () => {
      try {
        return window.parent.tvFormato ? window.parent.tvFormato() : null;
      } catch (e) {
        return null;
      }
    },
    formatoSet: (v) => {
      try {
        window.parent.tvFormatoSet(v);
      } catch (e) {}
    },
    tvSala: () => {
      try {
        return window.parent.tvSala ? window.parent.tvSala() : null;
      } catch (e) {
        return null;
      }
    },
    tvSalaToggle: () => {
      try {
        window.parent.tvSalaSet(!window.parent.tvSala());
      } catch (e) {}
    }
  };
  const _renderMenu = renderMenu;
  let umFocusMem = {};
  let lastScreen = null;
  let salaModesDirect = false;
  renderMenu = function() {
    if (menuScreen !== 'modos') salaModesDirect = false;
    const keepAction = (lastScreen === menuScreen && focusEl && focusEl.dataset && focusEl.dataset.action && menuEl.contains(focusEl)) ? focusEl.dataset.action : (umFocusMem[menuScreen] || null);
    lastScreen = menuScreen;
    const v = (lbl, act, icon, extra) =>
      `<div class="menu-item${extra ? ' ' + extra : ''}" data-action="${act}">${icon ? `<span class="icon">${icon}</span>` : ''}${lbl}</div>`;
    const back = `<div class="menu-item menu-item-centered menu-back" data-action="geral"><span class="icon">${ICONS.voltar}</span>VOLTAR</div>`;
    if (menuScreen === 'sala-parear') {
      menuEl.classList.remove('um');
      menuEl.dataset.screen = 'funcoes';
      menuEl.innerHTML = `<div class="menu-title">CONECTAR CELULAR</div>${pairBoxHtml(true)}<div class="menu-list">${back}</div>`;
      attachMenuHandlers();
      pairShown();
    } else if (menuScreen === 'sala-teclas') {
      menuEl.classList.remove('um');
      menuEl.dataset.screen = 'funcoes';
      menuEl.innerHTML = `<div class="menu-title">TESTAR CONTROLE</div>
        <div class="menu-keytest">Aperte os botões do controle:</div>
        <div class="menu-keytest menu-keytest-big" id="salaKeyBig">…</div>
        <div class="menu-keytest menu-keytest-log" id="salaKeyLog"></div>
        <div class="menu-keytest">Para sair, aperte <b>VOLTAR</b></div>`;
      attachMenuHandlers();
    } else {
      _renderMenu();
    }
    if (salaModesDirect && menuScreen === 'modos') {
      const bk = menuEl.querySelector('.menu-item[data-action="back-root"]');
      if (bk) {
        bk.dataset.action = 'sair';
        bk.innerHTML = `<span class="icon">${ICONS.sair}</span>FECHAR`;
      }
    }
    focusEl = null;
    const keep = keepAction && menuEl.querySelector(`.menu-item[data-action="${keepAction}"]`);
    if (keep) setFocus(keep);
    else refreshFocus();
  };
  const _handleMenuAction = handleMenuAction;
  handleMenuAction = function(action) {
    if (menuOpen && !/^(back-root|sair)$/.test(action)) umFocusMem[menuScreen] = action;
    switch (action) {
      case 'sala-jogos':
        menuScreen = 'sala-jogos';
        renderMenu();
        return;
      case 'sala-teclas':
        menuScreen = 'sala-teclas';
        renderMenu();
        return;
      case 'sala-parear':
        menuScreen = 'sala-parear';
        renderMenu();
        return;
      case 'sala-power':
        closeMenu();
        togglePower();
        return;
      case 'sala-clock':
        window.salaSetClock(!clockOn);
        renderMenu();
        return;
      case 'sala-semcorte':
        try {
          window.parent.tvSemCorteSet(!window.parent.tvSemCorte());
        } catch (e) {}
        renderMenu();
        return;
      case 'sala-tvfs': {
        const pfs = () => {
          try {
            const d = window.parent.document;
            return !!(d.fullscreenElement || d.webkitFullscreenElement);
          } catch (e) {
            return true;
          }
        };
        const entrando = !pfs();
        tvFsNeedKey = false;
        try {
          window.parent.postMessage({
            tv90fs: 'toggle'
          }, '*');
        } catch (e) {}
        if (entrando) setTimeout(() => {
          if (!pfs()) {
            tvFsNeedKey = true;
            if (menuOpen && menuScreen === 'funcoes') renderMenu();
          }
        }, 900);
        renderMenu();
        [400, 1200].forEach((ms) => setTimeout(() => {
          if (menuOpen && menuScreen === 'funcoes') renderMenu();
        }, ms));
        return;
      }
      case 'sala-visual':
        window.salaSetVisual(visual === 'sala' ? 'cheia' : 'sala');
        renderMenu();
        return;
    }
    return _handleMenuAction(action);
  };
  const TM_ICO = {
    power: '<path d="M12 3v8"/><path d="M6.3 6.8a8 8 0 1 0 11.4 0"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/>',
    mute: '<path d="M4 9v6h4l5 4V5L8 9z"/><path d="M17 9l4 6M21 9l-4 6"/>',
    sound: '<path d="M4 9v6h4l5 4V5L8 9z"/><path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    timer: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>',
    tv: '<rect x="3" y="6" width="18" height="13" rx="2"/><path d="M8 3l4 3 4-3"/>',
    full: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
    sliders: '<path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/>',
    ping: '<rect x="3" y="5" width="2" height="7" rx="1"/><rect x="19" y="12" width="2" height="7" rx="1"/><circle cx="12" cy="11" r="1.6"/><path d="M12 3v18" stroke-dasharray="2 2.5"/>',
    snake: '<path d="M4 18h8a3 3 0 0 0 0-6H8a3 3 0 0 1 0-6h10"/><circle cx="19" cy="6" r="1.2"/>',
    car: '<path d="M5 16l1.5-5a2 2 0 0 1 2-1.5h7a2 2 0 0 1 2 1.5L19 16"/><rect x="3" y="15" width="18" height="4" rx="1.5"/><circle cx="7" cy="19.5" r="1.5"/><circle cx="17" cy="19.5" r="1.5"/>',
    trophy: '<path d="M8 4h8v5a4 4 0 0 1-8 0z"/><path d="M8 6H5v1a3 3 0 0 0 3 3M16 6h3v1a3 3 0 0 1-3 3M12 13v3.5M8.5 20h7M10 16.5h4V20h-4z"/>',
    help: '<circle cx="12" cy="12" r="9"/><path d="M9.6 9.4a2.5 2.5 0 1 1 3.4 2.4c-.6.3-1 .8-1 1.5v.4M12 17.2v.3"/>',
    beer: '<path d="M6 7h10v11a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2z"/><path d="M16 10h1.5a2.5 2.5 0 0 1 0 5H16M9.5 11v6M12.5 11v6"/>',
    chat: '<path d="M4 5h16v11H9l-5 4z"/><path d="M8 9h8M8 12h5"/>',
    exit: '<path d="M14 4h5v16h-5"/><path d="M10 8l-4 4 4 4M6 12h10"/>',
    lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
    music: '<path d="M9 18V5l11-2v13"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="16" r="2.5"/>',
    balloon: '<circle cx="12" cy="9" r="6"/><path d="M9.3 6.6a3.2 3.2 0 0 1 2.2-1.4"/><path d="M10.9 15.1l1.1 1.3 1.1-1.3"/><path d="M12 16.4c-1.6 1.4 1.6 2.6 0 4.6"/>',
    cc: '<rect x="3" y="5.5" width="18" height="13" rx="2.5"/><path d="M10.6 10.3a2.1 2.1 0 1 0 0 3.4M17 10.3a2.1 2.1 0 1 0 0 3.4"/>',
    pager: '<rect x="2.5" y="5.5" width="19" height="13" rx="3"/><rect x="5.5" y="8.5" width="9" height="4" rx="1"/><path d="M17.5 9h.01M17.5 12h.01M6 15.5h3M11 15.5h3"/>'
  };
  const tmIco = (k) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${TM_ICO[k]}</svg>`;
  const tmEl = document.createElement('div');
  tmEl.id = 'salaTouchMenu';
  tmEl.setAttribute('role', 'dialog');
  tmEl.setAttribute('aria-label', 'Menu');
  document.body.appendChild(tmEl);
  ['touchstart', 'touchmove', 'touchend', 'mousedown', 'wheel'].forEach(ev => tmEl.addEventListener(ev, (e) => e.stopPropagation(), {
    passive: true
  }));
  TM_ICO.modes = '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/><path d="M7 8h4M7 11h7"/>';
  TM_ICO.funcs = '<path d="M12 2l2.6 6.3 6.4.5-4.9 4.2 1.5 6.3L12 16l-5.6 3.3 1.5-6.3L3 8.8l6.4-.5z"/>';
  TM_ICO.games = '<rect x="2.5" y="7" width="19" height="11" rx="5"/><path d="M7 11v3M5.5 12.5h3"/><circle cx="15.5" cy="11.5" r="1"/><circle cx="18" cy="13.5" r="1"/>';
  TM_ICO.gear = '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/>';
  TM_ICO.dots = '<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>';
  TM_ICO.keys = '<rect x="2.5" y="6" width="19" height="12" rx="2"/><path d="M6.5 10h1M10.5 10h1M14.5 10h1M7 14h10"/>';
  TM_ICO.film = '<rect x="3" y="9" width="18" height="11" rx="1.5"/><path d="M3 9l1.6-4.4h15.4L21 9M8.3 4.6 7 9M13.3 4.6 12 9M18.3 4.6 17 9"/>';
  TM_ICO.contrast = '<circle cx="12" cy="12" r="9"/><path d="M12 3v18a9 9 0 0 0 0-18z" fill="currentColor"/>';
  TM_ICO.sun = '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>';
  TM_ICO.color = '<path d="M12 3a9 9 0 1 0 0 18c1.2 0 1.6-1 1.2-1.9-.5-1 .2-2.1 1.3-2.1H17a4 4 0 0 0 4-4c0-5.5-4-10-9-10z"/><circle cx="7.5" cy="11" r="1.2"/><circle cx="10.5" cy="7" r="1.2"/><circle cx="15" cy="7.5" r="1.2"/>';
  TM_ICO.sharp = '<path d="M12 3l9 16H3z"/><path d="M12 9v5M12 16.5v.5"/>';
  TM_ICO.crt = '<rect x="3" y="4" width="18" height="14" rx="3"/><path d="M6 8h12M6 11h12M6 14h12"/>';
  TM_ICO.reset = '<path d="M4 12a8 8 0 1 0 2.3-5.6"/><path d="M4 4v4h4"/>';
  TM_ICO.back = '<path d="M15 5l-7 7 7 7"/>';
  TM_ICO.top = UI_ICO.top;
  TM_ICO.antenna = UI_ICO.antenna;
  TM_ICO.gear = UI_ICO.gear;
  TM_ICO.bolt = '<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>';
  let tmScreen = 'main',
    tmResetArm = 0,
    tmLastAct = null,
    tmNum = '',
    tmNumT = null;
  TM_ICO.numpad = '<rect x="4" y="3" width="16" height="18" rx="2.5"/><path d="M8 7.5h.01M12 7.5h.01M16 7.5h.01M8 11.5h.01M12 11.5h.01M16 11.5h.01M8 15.5h.01M12 15.5h.01M16 15.5h.01" stroke-width="2.6"/>';

  function tmNumGo() {
    clearTimeout(tmNumT);
    const n = parseInt(tmNum, 10);
    tmNum = '';
    tmClose();
    if (isNaN(n)) return;
    if (n === 90 || CHANNELS.some((c) => c.number === n && !c.hidden)) tuneToChannelNumber(n);
    else if (typeof showNoSignalOsd === 'function') showNoSignalOsd(n, true);
  }
  window.tv90OpenNumpad = () => {
    if (!powered || document.body.classList.contains('game-active')) return;
    tmNum = '';
    tmOpen('numpad');
  };

  function tmTile(act, ico, label, opts) {
    opts = opts || {};
    return `<button type="button" class="tm-tile${opts.on ? ' on' : ''}${opts.off ? ' dis' : ''}${opts.cls ? ' ' + opts.cls : ''}" data-tm="${act}">` +
      `<span class="tm-ico">${tmIco(ico)}</span><span class="tm-lbl">${label}</span>${opts.sub ? `<span class="tm-sub">${opts.sub}</span>` : ''}</button>`;
  }
  const TM_MODE_NAME = {
    PADRAO: 'Clássico',
    AOVIVO: 'Ao Vivo',
    KIDS: 'Kids'
  };

  function tmRender() {
    const muted = typeof isMuted !== 'undefined' && isMuted;
    const mode = typeof currentMode !== 'undefined' ? currentMode : 'PADRAO';
    const cv = (k) => (typeof configValues !== 'undefined' && configValues[k] != null) ? configValues[k] + '%' : '';
    const filtroOn = !document.body.classList.contains('no-crt-filter');
    let title = 'MENU',
      tiles = '';
    switch (tmScreen) {
      case 'main':
        tiles = tmTile('go-modos', 'modes', 'Modos', {
            sub: 'Atual: ' + (TM_MODE_NAME[mode] || '')
          }) +
          tmTile('go-funcoes', 'funcs', 'Funções', {
            sub: 'Som, relógio, timer…'
          }) +
          tmTile('go-especial', 'film', 'Sessão Especial', {
            sub: _especialState ? _especialState.label : 'Programa, gênero, maratona'
          }) +
          tmTile('go-config', 'gear', APP ? 'Ajustes' : 'Config', {
            sub: 'Brilho, cor, filtro…'
          }) +
          (APP ? tmTile('achievements', 'trophy', 'Conquistas', {
              sub: 'Suas medalhas'
            }) +
            tmTile('go-numpad', 'numpad', 'Digitar canal', {
              sub: 'Teclado numérico'
            }) : '') +
          tmTile('go-geral', 'dots', APP ? 'Mais' : 'Geral', {
            sub: APP ? 'Ajuda, créditos…' : 'Conquistas, ajuda…'
          }) +
          (APP ? '' : tmTile('exit', 'exit', 'Sair do modo sala', {
            sub: 'Volta pro site'
          }));
        break;
      case 'modos':
        title = 'MODOS';
        tiles = tmTile('mode-PADRAO', 'tv', 'Clássico', {
            on: mode === 'PADRAO',
            sub: 'Maior variedade de programas'
          }) +
          tmTile('mode-AOVIVO', 'antenna', 'Ao Vivo', {
            on: mode === 'AOVIVO',
            sub: 'Programação de acordo com o horário'
          }) +
          tmTile('mode-KIDS', 'top', 'Kids', {
            on: mode === 'KIDS',
            sub: 'Só programas infantis'
          }) +
          tmTile('mode-MUSICA', 'music', 'Música', {
            on: mode === 'MUSICA',
            sub: 'Clipes dos anos 70, 80 e 90'
          });
        break;
      case 'funcoes':
        title = 'FUNÇÕES';
        tiles = (APP ? '' : tmTile('power', 'power', 'Desligar TV')) +
          tmTile('info', 'info', 'Info do canal') +
          tmTile('mute', muted ? 'mute' : 'sound', 'Som', {
            on: muted,
            sub: muted ? 'Mudo' : 'Ligado'
          }) +
          tmTile('clock', 'clock', 'Relógio', {
            on: clockOn,
            sub: clockOn ? 'Ligado' : 'Desligado'
          }) +
          tmTile('timer', 'timer', 'Sleep timer', {
            sub: 'Desliga sozinha'
          }) +
          tmTile('visual', visual === 'sala' ? 'tv' : 'full', 'Visual', {
            sub: visual === 'sala' ? 'TV na sala' : 'Tela cheia'
          });
        break;
      case 'config':
        title = APP ? 'AJUSTES' : 'CONFIG';
        tiles = tmTile('cfg-contraste', 'contrast', 'Contraste', {
            sub: cv('contraste')
          }) +
          tmTile('cfg-brilho', 'sun', 'Brilho', {
            sub: cv('brilho')
          }) +
          tmTile('cfg-cor', 'color', 'Cor', {
            sub: cv('cor')
          }) +
          tmTile('cfg-nitidez', 'sharp', 'Nitidez', {
            sub: cv('nitidez')
          }) +
          tmTile('cfg-filtro', 'crt', 'Filtro retrô', {
            on: filtroOn,
            sub: filtroOn ? 'Ligado' : 'Desligado'
          }) +
          tmTile('cfg-reset', 'reset', tmResetArm ? 'Confirmar?' : 'Restaurar', {
            on: !!tmResetArm,
            sub: tmResetArm ? 'Toque de novo' : 'Valores de fábrica'
          });
        break;
      case 'numpad': {
        title = 'CANAL ' + (tmNum ? tmNum + (tmNum.length < 2 ? '_' : '') : '_ _');
        const d = (n) => `<button type="button" class="tm-tile tm-digit" data-tm="np-${n}"><span class="tm-num">${n}</span></button>`;
        tiles = d(1) + d(2) + d(3) + d(4) + d(5) + d(6) + d(7) + d(8) + d(9) + d(0) +
          `<button type="button" class="tm-tile tm-digit" data-tm="np-del"><span class="tm-ico">${tmIco('back')}</span><span class="tm-lbl">Apagar</span></button>` +
          `<button type="button" class="tm-tile tm-digit on" data-tm="np-ok"><span class="tm-num">OK</span></button>`;
        break;
      }
      case 'geral':
        title = APP ? 'MAIS' : 'GERAL';
        tiles = tmTile('broadcast-realism', 'antenna', 'Transmissão realista', {
            on: !!more_realistic_broadcast,
            sub: more_realistic_broadcast ? 'Ligada' : 'Desligada'
          }) +
          tmTile('broadcast-random-start', 'film', 'Início aleatório', {
            on: !!random_initial_broadcast_position,
            sub: random_initial_broadcast_position ? 'Ligado' : 'Desligado'
          }) +
          tmTile('broadcast-commercials', 'film', 'Comerciais', {
            on: !!commercials_enabled,
            sub: commercials_enabled ? 'Ligados' : 'Desligados'
          }) +
          tmTile('broadcast-channel-osd', 'antenna', 'OSD permanente do canal', {
            on: !!channel_osd_persistent,
            sub: channel_osd_persistent ? 'Fixo no canto superior esquerdo' : 'Temporário'
          }) +
          tmTile('how', 'help', 'Como funciona') +
          tmTile('shortcuts', 'keys', 'Atalhos') +
          tmTile('achievements', 'trophy', 'Conquistas') +
          tmTile('credits', 'film', 'Créditos');
        break;
    }
    const sub = tmScreen !== 'main';
    tmEl.innerHTML = `<div class="tm-panel" style="${tmSizeStyle()}">
      <div class="tm-head">
        ${sub ? `<button type="button" class="tm-back" data-tm="go-main" aria-label="Voltar">${tmIco('back')}</button>` : ''}
        <span class="tm-title">${title}</span>
        <button type="button" class="tm-x" data-tm="close" aria-label="Fechar">✕</button>
      </div>
      <div class="tm-grid tm-${tmScreen}${APP && tmScreen === 'main' ? ' tm-main8' : ''}">${tiles}</div>
    </div>`;
    const pnl = tmEl.querySelector('.tm-panel');
    if (pnl) pnl.classList.toggle('tm-small', tmSize().h < 260);
  }
  ['openConfigAdjuster', 'openFilterSelector'].forEach((fn) => {
    const orig = window[fn];
    if (typeof orig !== 'function') return;
    window[fn] = function() {
      const r = orig.apply(this, arguments);
      ['configAdjuster', 'filterSelector'].forEach((id) => {
        const el = document.getElementById(id);
        if (el && el.parentNode !== document.body) document.body.appendChild(el);
      });
      return r;
    };
  });
  let tmReturn = null;
  document.addEventListener('click', (e) => {
    if (!tmReturn) return;
    const bk = e.target.closest && e.target.closest('[data-config-adj="back"], [data-filter-sel="back"]');
    if (!bk) return;
    e.stopPropagation();
    e.preventDefault();
    if (typeof closeConfigAdjuster === 'function') closeConfigAdjuster();
    if (typeof closeFilterSelector === 'function') closeFilterSelector();
    const to = tmReturn;
    tmReturn = null;
    tmOpen(to);
  }, true);

  function tmSize() {
    const W = window.innerWidth,
      H = window.innerHeight;
    let h = Math.min(H - 24, (W * 0.94) * 3 / 4, 465);
    if (W >= 1600) h = Math.min(H * 0.72, W * 0.94 * 3 / 4);
    h = Math.max(180, Math.round(h));
    return {
      w: Math.round(h * 4 / 3),
      h
    };
  }

  function tmSizeStyle() {
    const z = tmSize();
    return `width:${z.w}px;height:${z.h}px;--u:${(z.h / 100).toFixed(2)}px;--uw:${(z.w / 100).toFixed(2)}px`;
  }
  window.addEventListener('resize', () => {
    const pnl = tmEl.querySelector('.tm-panel');
    if (pnl && tmEl.classList.contains('show')) {
      pnl.setAttribute('style', tmSizeStyle());
      pnl.classList.toggle('tm-small', tmSize().h < 260);
    }
  });

  function tmOpen(screen) {
    srvBarsStop();
    if (typeof menuOpen !== 'undefined' && menuOpen) closeMenu();
    tmScreen = screen || 'main';
    tmResetArm = 0;
    tmRender();
    tmEl.classList.add('show');
  }

  function tmClose() {
    tmEl.classList.remove('show');
  }
  window.salaTouchMenuClose = tmClose;
  tmEl.addEventListener('click', (e) => {
    e.stopPropagation();
    if (e.target === tmEl) {
      tmClose();
      return;
    }
    const b = e.target.closest('[data-tm]');
    if (!b) return;
    const a = b.dataset.tm;
    tmLastAct = a.startsWith('go-') ? null : a;
    const bottom = (act) => {
      const l = document.querySelector(`.site-menu [data-action="${act}"]`);
      if (l) l.click();
    };
    if (a.startsWith('go-')) {
      tmScreen = a.slice(3) === 'main' ? 'main' : a.slice(3);
      tmResetArm = 0;
      tmNum = '';
      tmRender();
      return;
    }
    if (a.startsWith('np-')) {
      const k = a.slice(3);
      if (k === 'ok') {
        if (tmNum) tmNumGo();
        return;
      }
      if (k === 'del') tmNum = tmNum.slice(0, -1);
      else if (tmNum.length < 2) tmNum += k;
      const tt = tmEl.querySelector('.tm-title');
      if (tt) tt.textContent = 'CANAL ' + (tmNum ? tmNum + (tmNum.length < 2 ? '_' : '') : '_ _');
      clearTimeout(tmNumT);
      if (tmNum.length >= 2) tmNumT = setTimeout(tmNumGo, 450);
      else if (tmNum && !CHANNELS.some((c) => String(c.number).length > 1 && String(c.number).startsWith(tmNum))) tmNumT = setTimeout(tmNumGo, 900);
      return;
    }
    switch (a) {
      case 'close':
        tmClose();
        return;
      case 'power':
        tmClose();
        togglePower();
        return;
      case 'info':
        tmClose();
        showChannelOsd(4000);
        showVideoTitleOsd(4000);
        if (currentMode === 'MUSICA') showModeInfoOsd(4000);
        return;
      case 'mute':
        toggleMute();
        tmRender();
        return;
      case 'clock':
        window.salaSetClock(!clockOn);
        tmRender();
        return;
      case 'sap':
        toggleCaptions();
        tmRender();
        return;
      case 'timer':
        tmClose();
        openTimerModal();
        refreshFocus();
        return;
      case 'visual':
        window.salaSetVisual(visual === 'sala' ? 'cheia' : 'sala');
        tmRender();
        return;
      case 'broadcast-realism':
        moreRealisticBroadcastSet(!more_realistic_broadcast);
        tmRender();
        return;
      case 'broadcast-random-start':
        randomInitialBroadcastPositionSet(!random_initial_broadcast_position);
        tmRender();
        return;
      case 'broadcast-commercials':
        commercialsSet(!commercials_enabled);
        tmRender();
        return;
      case 'broadcast-channel-osd':
        channelOsdPersistentSet(!channel_osd_persistent);
        tmRender();
        return;
      case 'mode-PADRAO':
      case 'mode-AOVIVO':
      case 'mode-KIDS':
      case 'mode-MUSICA':
        tmClose();
        setMode(a.slice(5));
        return;
      case 'go-especial':
        tmClose();
        if (typeof openMenu === 'function') {
          menuScreen = 'especial';
          openMenu();
          renderMenu();
        }
        return;
      case 'cfg-contraste':
      case 'cfg-brilho':
      case 'cfg-cor':
      case 'cfg-nitidez':
      case 'cfg-filtro':
        tmClose();
        tmReturn = 'config';
        handleMenuAction('config-' + a.slice(4));
        return;
      case 'cfg-reset':
        if (!tmResetArm) {
          tmResetArm = setTimeout(() => {
            tmResetArm = 0;
            if (tmEl.classList.contains('show') && tmScreen === 'config') tmRender();
          }, 3500);
          tmRender();
          return;
        }
        clearTimeout(tmResetArm);
        tmResetArm = 0;
        handleMenuAction('reset-yes');
        closeMenu();
        if (APP) document.body.classList.add('no-crt-filter');
        tmRender();
        return;
      case 'how':
      case 'shortcuts':
      case 'achievements':
      case 'credits':
      case 'beer':
      case 'contact':
        tmClose();
        bottom(a);
        return;
      case 'exit':
        location.href = location.pathname;
        return;
    }
  });
  document.addEventListener('keydown', (e) => {
    if (tmEl.classList.contains('show') && (e.key === 'Escape' || e.key === 'Backspace' || e.key === 'GoBack')) {
      e.preventDefault();
      e.stopPropagation();
      tmClose();
    }
  }, true);
  menuBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    hideSwipeTip();
    hideOkTip();
    if (typeof menuOpen !== 'undefined' && menuOpen) {
      closeMenu();
      return;
    }
    if (tmEl.classList.contains('show')) tmClose();
    else tmOpen();
  });
  ['touchstart', 'mousedown'].forEach(ev => menuBtn.addEventListener(ev, (e) => e.stopPropagation(), {
    passive: true
  }));
  const chBtns = document.createElement('div');
  chBtns.id = 'salaChBtns';
  chBtns.innerHTML = '<button type="button" data-ch="1" aria-label="Canal acima"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 5l9 13H3z"/></svg></button>' +
    '<button type="button" data-ch="-1" aria-label="Canal abaixo"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 19L3 6h18z"/></svg></button>';
  document.body.appendChild(chBtns);
  ['touchstart', 'touchmove', 'touchend', 'mousedown'].forEach(ev => chBtns.addEventListener(ev, (e) => e.stopPropagation(), {
    passive: true
  }));
  chBtns.addEventListener('click', (e) => {
    e.stopPropagation();
    const b = e.target.closest('[data-ch]');
    if (!b) return;
    hideSwipeTip();
    hideOkTip();
    showCtl();
    if (!powered || waitingGesture || introRunning) return;
    if (typeof menuOpen !== 'undefined' && menuOpen) return;
    changeChannel(+b.dataset.ch);
  });
  let ctlTimer = null;

  function showCtl(ms) {
    document.body.classList.add('sala-ctl');
    clearTimeout(ctlTimer);
    ctlTimer = setTimeout(() => document.body.classList.remove('sala-ctl'), ms || 4000);
  }

  function hideCtl() {
    clearTimeout(ctlTimer);
    document.body.classList.remove('sala-ctl');
  }
  let ctlMoveT = 0;
  document.addEventListener('mousemove', () => {
    const n = Date.now();
    if (n - ctlMoveT > 200) {
      ctlMoveT = n;
      showCtl();
    }
  }, {
    passive: true
  });
  document.addEventListener('touchstart', () => showCtl(), {
    passive: true,
    capture: true
  });
  document.addEventListener('keydown', () => hideCtl(), true);
  let ctlWasOn = false;
  setInterval(() => {
    const on = document.body.classList.contains('sala-on');
    if (on && !ctlWasOn && !CAST) showCtl(5000);
    ctlWasOn = on;
  }, 300);

  function openSalaMenu() {
    srvBarsStop();
    if (!powered) return;
    umFocusMem = {};
    lastScreen = null;
    menuOpen = true;
    menuScreen = 'root';
    renderMenu();
    menuEl.classList.add('visible');
    focusEl = null;
    refreshFocus();
  }

  let focusEl = null;
  const isVisible = (el) => !!(el && el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden');

  function navContext() {
    const unlock = document.querySelector('.unlock-modal.show');
    if (unlock) return {
      el: unlock,
      type: 'unlock',
      sel: 'button'
    };
    if (typeof menuOpen !== 'undefined' && menuOpen && menuEl.classList.contains('visible'))
      return {
        el: menuEl,
        type: 'menu',
        sel: '.menu-item'
      };
    if (tmEl.classList.contains('show')) return {
      el: tmEl,
      type: 'tm',
      sel: '.tm-tile, .tm-back'
    };
    if (APP) {
      const md = document.querySelector('.info-modal-backdrop.show');
      if (md) return {
        el: md,
        type: 'modal',
        sel: 'button, a[href], [data-action]'
      };
    }
    const adj = document.getElementById('configAdjuster');
    if (adj && adj.classList.contains('visible') && !adj.classList.contains('filter-selector'))
      return {
        el: adj,
        type: 'adjuster',
        sel: '[data-config-adj]'
      };
    const fil = document.getElementById('filterSelector');
    if (fil && fil.classList.contains('visible')) return {
      el: fil,
      type: 'filter',
      sel: '[data-filter-sel]'
    };
    return null;
  }

  function items(ctx) {
    return Array.from(ctx.el.querySelectorAll(ctx.sel)).filter(isVisible);
  }

  function setFocus(el) {
    document.querySelectorAll('.menu-item.focused, .kb-focus').forEach(x => x.classList.remove('focused', 'kb-focus'));
    focusEl = el;
    if (!el) return;
    el.classList.add(el.classList.contains('menu-item') ? 'focused' : 'kb-focus');
  }

  function refreshFocus() {
    const ctx = navContext();
    if (!ctx) {
      if (focusEl) setFocus(null);
      return;
    }
    const list = items(ctx);
    if (!list.length) return;
    if (!focusEl || list.indexOf(focusEl) < 0) {
      let def = ctx.el.querySelector('.menu-item.current, .filter-selector-btn.active') || list[0];
      if (ctx.type === 'adjuster') def = ctx.el.querySelector('[data-config-adj="back"]') || list[0];
      if (ctx.type === 'unlock') def = document.getElementById('unlockPlay') || list[0];
      if (ctx.type === 'tm') def = (tmLastAct && ctx.el.querySelector(`[data-tm="${tmLastAct}"]`)) || ctx.el.querySelector('.tm-tile') || list[0];
      setFocus(list.indexOf(def) >= 0 ? def : list[0]);
    } else if (!focusEl.classList.contains('focused') && !focusEl.classList.contains('kb-focus')) {
      setFocus(focusEl);
    }
  }
  setInterval(refreshFocus, 200);
  document.addEventListener('mouseover', (e) => {
    const ctx = navContext();
    if (!ctx) return;
    const it = e.target.closest && e.target.closest(ctx.sel);
    if (it && ctx.el.contains(it)) setFocus(it);
  });

  function move(ctx, dir) {
    const list = items(ctx);
    if (!list.length) return;
    if (!focusEl || list.indexOf(focusEl) < 0) {
      refreshFocus();
      return;
    }
    if (CAST && ctx.type === 'menu' && menuEl.classList.contains('um')) {
      const cols = Math.max(1, +(menuEl.dataset.cols || 1));
      const tiles = list.filter((el) => !el.classList.contains('um-back')),
        bk = list.find((el) => el.classList.contains('um-back'));
      const i = tiles.indexOf(focusEl),
        n = tiles.length;
      let to = null;
      if (!n) to = bk;
      else if (i < 0) to = dir === 'up' ? tiles[n - 1 - ((n - 1) % cols)] : dir === 'down' ? tiles[0] : null;
      else if (dir === 'left') to = tiles[(i - 1 + n) % n];
      else if (dir === 'right') to = tiles[(i + 1) % n];
      else if (dir === 'down') to = i + cols < n ? tiles[i + cols] : (bk || tiles[i % cols]);
      else to = i - cols >= 0 ? tiles[i - cols] : (bk || tiles[Math.min(n - 1, (n - 1) - ((n - 1) % cols) + (i % cols))]);
      if (to && to !== focusEl) {
        setFocus(to);
        if (!APP && typeof playClick === 'function') {
          try {
            playClick();
          } catch (e) {}
        }
      }
      return;
    }
    if (CAST && (dir === 'up' || dir === 'down')) {
      const i = list.indexOf(focusEl),
        n = list.length;
      setFocus(list[(i + (dir === 'down' ? 1 : -1) + n) % n]);
      if (!APP && typeof playClick === 'function') {
        try {
          playClick();
        } catch (e) {}
      }
      return;
    }
    const R = (el) => el.getBoundingClientRect();
    const a = R(focusEl),
      ax = a.left + a.width / 2,
      ay = a.top + a.height / 2;
    let best = null,
      bestScore = Infinity;
    list.forEach(el => {
      if (el === focusEl) return;
      const b = R(el),
        bx = b.left + b.width / 2,
        by = b.top + b.height / 2;
      const vert = dir === 'up' || dir === 'down';
      const main = dir === 'up' ? ay - by : dir === 'down' ? by - ay : dir === 'left' ? ax - bx : bx - ax;
      if (main <= 4) return;
      const overlap = vert ? Math.min(a.right, b.right) - Math.max(a.left, b.left) :
        Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      const side = vert ? Math.abs(bx - ax) : Math.abs(by - ay);
      const score = (overlap > 0 ? 0 : 100000) + main + side * 0.5;
      if (score < bestScore) {
        bestScore = score;
        best = el;
      }
    });
    if (!best && (dir === 'down' || dir === 'up')) best = dir === 'down' ? list[0] : list[list.length - 1];
    if (best) {
      setFocus(best);
      if (!APP && typeof playClick === 'function') {
        try {
          playClick();
        } catch (e) {}
      }
    }
  }

  const BACK_KEYS = ['Escape', 'Backspace', 'BrowserBack', 'GoBack', 'Back'];
  const POWER_KEYS = ['Power', 'PowerOff', 'Standby', 'WakeUp', 'Sleep', 'TVPower', 'TV'];
  const MENU_KEYS = ['ContextMenu', 'BrowserHome', 'Home', 'Menu', 'HomePage'];
  const ARROWS = {
    ArrowUp: 'up',
    ArrowDown: 'down',
    ArrowLeft: 'left',
    ArrowRight: 'right'
  };
  const isOk = (e) => e.key === 'Enter' || e.key === 'NumpadEnter' || e.key === 'Select' || e.key === 'Accept' || e.key === 'OK' || e.key === 'Ok' ||
    e.keyCode === 13 || e.keyCode === 23 || e.keyCode === 66 || e.keyCode === 195 || e.keyCode === 65376;
  const isBack = (e) => BACK_KEYS.includes(e.key) || e.keyCode === 10009 || e.keyCode === 461;
  const isPower = (e) => POWER_KEYS.includes(e.key) || e.keyCode === 409;
  const gameOn = () => false;
  const eat = (e) => {
    e.preventDefault();
    e.stopPropagation();
  };
  const keyLog = [];

  function stopGame() {}

  function goBack(ctx) {
    if (ctx.type === 'tm') {
      if (tmScreen !== 'main') {
        tmLastAct = 'go-' + tmScreen;
        tmScreen = 'main';
        tmResetArm = 0;
        tmRender();
      } else tmClose();
      return;
    }
    if (ctx.type === 'modal') {
      closeInfoModal(ctx.el.id);
      return;
    }
    if (ctx.type === 'menu') {
      if (menuScreen === 'root') {
        closeMenu();
        return;
      } {
        const ub = menuEl.querySelector('.um-back, .menu-back');
        if (ub && ub.dataset.action) {
          handleMenuAction(ub.dataset.action);
          return;
        }
      }
      if (menuScreen === 'reset' || menuScreen === 'reset-done') {
        handleMenuAction('config');
        return;
      }
      if (menuScreen === 'timer') {
        menuScreen = 'funcoes';
        renderMenu();
        return;
      }
      handleMenuAction('back-root');
      return;
    }
    if (ctx.type === 'adjuster') {
      const b = ctx.el.querySelector('[data-config-adj="back"]');
      if (b) b.click();
      return;
    }
    if (ctx.type === 'filter') {
      const b = ctx.el.querySelector('[data-filter-sel="back"]');
      if (b) b.click();
      return;
    }
    if (ctx.type === 'unlock') {
      const b = document.getElementById('unlockClose');
      if (b) b.click();
    }
  }

  window.addEventListener('keydown', (e) => {
    if (typeof menuOpen !== 'undefined' && menuOpen && menuScreen === 'sala-teclas') {
      eat(e);
      if (isBack(e) && keyLog.length && keyLog[keyLog.length - 1].startsWith('VOLTAR')) {
        menuScreen = 'geral';
        renderMenu();
        return;
      }
      const name = isOk(e) ? 'OK (Enter)' : isBack(e) ? 'VOLTAR (' + e.key + ')' : isPower(e) ? 'LIGA/DESLIGA (' + e.key + ')' : (e.key === ' ' ? 'Espaço' : e.key);
      const big = document.getElementById('salaKeyBig'),
        log = document.getElementById('salaKeyLog');
      if (big) big.textContent = name;
      keyLog.push(isBack(e) ? 'VOLTAR' : name);
      if (log) log.textContent = 'key: ' + e.key + ' · code: ' + (e.code || '-') + ' · keyCode: ' + e.keyCode +
        (isBack(e) ? ' — aperte VOLTAR de novo pra sair' : '');
      return;
    }
    if (introRunning) {
      eat(e);
      return;
    }
    if (waitingGesture) {
      eat(e);
      if (!['Shift', 'Control', 'Alt', 'Meta', 'AudioVolumeUp', 'AudioVolumeDown', 'AudioVolumeMute', 'VolumeUp', 'VolumeDown'].includes(e.key)) startIntro();
      return;
    }
    if (!APP && e.key !== 'Escape' && !e.repeat) requestRealFs();
    if (okTip.classList.contains('show') && isOk(e)) hideOkTip();

    if (isPower(e)) {
      eat(e);
      if (menuOpen) closeMenu();
      if (gameOn()) stopGame();
      else if (!powered) startIntro();
      else togglePower();
      return;
    }

    const ctx = navContext();
    if (ctx) {
      if (ARROWS[e.key]) {
        eat(e);
        if (ctx.type === 'adjuster' && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
          const b = ctx.el.querySelector(`[data-config-adj="${e.key === 'ArrowLeft' ? 'dec' : 'inc'}"]`);
          if (b) b.click();
          return;
        }
        move(ctx, ARROWS[e.key]);
        return;
      }
      if (isOk(e)) {
        eat(e);
        if (e.repeat) return;
        refreshFocus();
        if (focusEl) focusEl.click();
        return;
      }
      if (isBack(e)) {
        eat(e);
        if (!e.repeat) goBack(ctx);
        return;
      }
      if (MENU_KEYS.includes(e.key)) {
        eat(e);
        if (ctx.type === 'menu') closeMenu();
        else if (ctx.type === 'tm') tmClose();
        return;
      }
      return;
    }

    if (gameOn()) {
      const again = document.getElementById('enduroAgain');
      if (isOk(e)) {
        if (again && !again.hidden) return;
        eat(e);
        if (!e.repeat) toggleGamePause();
        return;
      }
      if (isBack(e) && e.key !== 'Escape') {
        eat(e);
        stopGame();
        return;
      }
      return;
    }

    if (isOk(e)) {
      eat(e);
      if (e.repeat) return;
      if (!powered) startIntro();
      else if (APP) tmOpen();
      else openSalaMenu();
      return;
    }
    if (MENU_KEYS.includes(e.key)) {
      eat(e);
      if (powered) {
        if (APP) tmOpen();
        else openSalaMenu();
      }
      return;
    }
    if (isBack(e)) {
      eat(e);
      if (powered && !e.repeat) {
        showChannelOsd(2500);
      }
      return;
    }
    if (e.key === 't' || e.key === 'T') {
      eat(e);
      window.salaSetVisual(visual === 'sala' ? 'cheia' : 'sala');
      return;
    }
  }, true);

  {
    const modalOpen = () => document.querySelector('.info-modal-backdrop.show');
    const closeModalSeen = (m, viaOk) => {
      if (m && m.id === 'modalAoVivoHint') {
        try {
          localStorage.setItem('canal90_aovivo_hint_seen', '1');
        } catch (e) {}
      }
      closeInfoModal(m ? m.id : undefined);
      if (viaOk && m && m.id === 'modalFimProg') {
        try {
          openSalaMenu();
          menuScreen = 'modos';
          salaModesDirect = true;
          renderMenu();
        } catch (e) {}
      }
    };
    const osdText = (txt, ms) => {
      osdChannelEl.classList.remove('osd-red');
      clearTimeout(noSignalOsdTimer);
      osdChannelEl.textContent = txt;
      osdChannelEl.classList.add('visible');
      clearTimeout(chTimer);
      scheduleChannelOsdHide(ms || 2500);
    };
    const fakeKey = (key) => {
      window.dispatchEvent(new KeyboardEvent('keydown', {
        key,
        bubbles: true
      }));
      setTimeout(() => window.dispatchEvent(new KeyboardEvent('keyup', {
        key,
        bubbles: true
      })), 160);
    };
    let digBuf = '',
      digTimer = null;

    function resolveDigits() {
      clearTimeout(digTimer);
      const n = parseInt(digBuf, 10);
      digBuf = '';
      if (isNaN(n)) return;
      const nums = CHANNELS.map(c => c.number);
      const tune = (num, tries) => {
        tries = tries || 0;
        if (CHANNELS[currentChannel].number === num && (num !== 90 || onC90())) {
          showChannelOsd(2500);
          return;
        }
        if (typeof isTransitioning !== 'undefined' && isTransitioning && !(_castBrainNoDraw && _trActive) && tries < 20) {
          setTimeout(() => tune(num, tries + 1), 400);
          return;
        }
        tuneToChannelNumber(num);
        if (typeof naveganteOk === 'function') naveganteOk();
      };
      if (nums.includes(n)) {
        tune(n);
        return;
      }
      showNoSignalOsd(n);
    }

    function castDigit(d) {
      if (!powered || waitingGesture || introRunning) return;
      if (typeof plantaoBlockControls !== 'undefined' && plantaoBlockControls) return;
      if (isPoolMode() && !onEsc()) {
        digBuf = '';
        clearTimeout(digTimer);
        pressDigit(d);
        return;
      }
      digBuf += d;
      clearTimeout(digTimer);
      if (digBuf === String(EGG_NUM)) {
        digBuf = '';
        osdText('1406', 1500);
        tuneToEgg();
        return;
      }
      if (eggPrefixo(digBuf)) {
        osdText(digBuf, 3200);
        digTimer = setTimeout(() => {
          digBuf = '';
        }, 3000);
        return;
      }
      osdText(digBuf.length === 1 ? digBuf + '-' : digBuf, 2000);
      if (digBuf.length >= 2) resolveDigits();
      else digTimer = setTimeout(resolveDigits, 1800);
    }

    function openBottom(action) {
      if (!powered || waitingGesture) return;
      if (menuOpen) closeMenu();
      if (action === 'credits' && _castBrainNoDraw) {
        osdText('CRÉDITOS · ABRA PELO CELULAR', 3000);
        return;
      }
      const link = document.querySelector(`.site-menu [data-action="${action}"]`);
      if (link) link.click();
    }

    function state() {
      const ch = CHANNELS[currentChannel] || {};
      return {
        powered: !!powered && !waitingGesture,
        rst: (function() {
          try {
            return +localStorage.getItem('tv90_reset_t') || 0;
          } catch (e) {
            return 0;
          }
        })(),
        ch: ch.number,
        name: ch.name,
        menu: !!navContext(),
        modal: !!modalOpen(),
        game: gameOn(),
        kids: currentMode === 'KIDS',
        musica: currentMode === 'MUSICA',
        cast: CAST,
        ach: loadAchievements(),
        achp: loadAchProgress(),
        apoio: (typeof apoioDevido === 'function' && apoioDevido()) ? 1 : 0
      };
    }
    if (APP) {
      window.tv90AppKey = (cmd) => {
        hideSwipeTip();
        hideOkTip();
        if (waitingGesture) {
          startIntro();
          return true;
        }
        if (introRunning) return true;
        const ctx = navContext();
        switch (cmd) {
          case 'menu':
            if (ctx && ctx.type === 'tm') {
              tmClose();
              break;
            }
            if (ctx && ctx.type === 'menu') {
              closeMenu();
              break;
            }
            if (ctx) {
              goBack(ctx);
              break;
            }
            if (gameOn()) {
              toggleGamePause();
              break;
            }
            if (powered) tmOpen();
            break;
          case 'volup':
          case 'voldown':
            if (ctx && ctx.type === 'adjuster') {
              const b = ctx.el.querySelector(`[data-config-adj="${cmd === 'volup' ? 'inc' : 'dec'}"]`);
              if (b) b.click();
              break;
            }
            if (powered && !gameOn()) changeVolume(cmd === 'volup' ? 1 : -1);
            break;
          case 'mute':
            if (powered) toggleMute();
            break;
          default:
            return window.tv90Cast ? (window.tv90Cast.cmd(cmd), true) : false;
        }
        return true;
      };
      window.tv90AppBack = () => {
        if (waitingGesture || introRunning) return false;
        const ctx = navContext();
        if (ctx) {
          goBack(ctx);
          return true;
        }
        const m = modalOpen();
        if (m) {
          closeModalSeen(m);
          return true;
        }
        if (gameOn()) {
          stopGame();
          return true;
        }
        if (typeof menuOpen !== 'undefined' && menuOpen) {
          closeMenu();
          return true;
        }
        return false;
      };
    }
    window.tv90Cast = {
      onChange: null,
      state,
      cmd(cmd, arg) {
        if (typeof window.tv90FsAsk === 'function') {
          try {
            if (window.tv90FsAsk(cmd, arg)) return state();
          } catch (e) {}
        }
        if (typeof srvBars !== 'undefined' && srvBars && cmd === 'back') {
          srvBarsStop();
          return state();
        }
        hideSwipeTip();
        hideOkTip();
        const guiaOpen = !!(window.TV90 && TV90.guia && typeof TV90.guia.isGuiaOpen === 'function' && TV90.guia.isGuiaOpen());
        if (guiaOpen && TV90.guia.handleRemoteCmd && ['back', 'ok', 'up', 'down', 'left', 'right'].includes(cmd)) {
          TV90.guia.handleRemoteCmd(cmd);
          return state();
        }
        const ctx = navContext();
        const modal = modalOpen();
        switch (cmd) {
          case 'up':
          case 'down':
          case 'left':
          case 'right': {
            if (modal) {
              closeModalSeen(modal);
              break;
            }
            if (ctx) {
              if (ctx.type === 'adjuster') {
                const inc = cmd === 'up' || cmd === 'right';
                const b = ctx.el.querySelector(`[data-config-adj="${inc ? 'inc' : 'dec'}"]`);
                if (b) b.click();
              } else {
                move(ctx, cmd);
              }
              break;
            }
            if (gameOn()) {
              const gMap = { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight' };
              fakeKey(gMap[cmd]);
              break;
            }
            if (powered && !waitingGesture) {
              if (cmd === 'up' || cmd === 'down') changeChannel(cmd === 'up' ? 1 : -1);
              else changeVolume(cmd === 'right' ? 1 : -1);
            }
            break;
          }
          case 'power':
          case 'play':
            if (waitingGesture) {
              startIntro();
              break;
            }
            if (introRunning) break;
            if (modal) closeInfoModal();
            if (gameOn()) {
              stopGame();
              break;
            }
            if (menuOpen) closeMenu();
            if (cmd === 'power') togglePower();
            break;
          case 'back':
            if (waitingGesture || introRunning) break;
            if (modal) {
              closeModalSeen(modal);
              break;
            }
            if (ctx) {
              goBack(ctx);
              break;
            }
            if (gameOn()) stopGame();
            break;
          case 'menu':
            if (waitingGesture || introRunning) break;
            if (modal) {
              closeModalSeen(modal);
              break;
            }
            if (gameOn()) {
              toggleGamePause();
              break;
            }
            if (ctx) {
              if (typeof menuOpen !== 'undefined' && menuOpen) closeMenu();
              else goBack(ctx);
              break;
            }
            openSalaMenu();
            break;
          case 'ok':
            if (waitingGesture || introRunning) break;
            if (modal) {
              closeModalSeen(modal, true);
              break;
            }
            if (gameOn()) {
              toggleGamePause();
              break;
            }
            if (ctx) {
              refreshFocus();
              if (focusEl) focusEl.click();
              break;
            }
            break;
          case 'chup':
          case 'next':
          case 'chdown':
          case 'prev': {
            const up = cmd === 'chup' || cmd === 'next';
            if (modal) closeModalSeen(modal);
            if (ctx && CAST && ctx.type === 'adjuster') {
              const b = ctx.el.querySelector(`[data-config-adj="${up ? 'inc' : 'dec'}"]`);
              if (b) b.click();
              break;
            }
            if (ctx) {
              move(ctx, up ? 'up' : 'down');
              break;
            }
            if (gameOn()) {
              fakeKey(up ? 'ArrowUp' : 'ArrowDown');
              break;
            }
            if (powered && !waitingGesture) changeChannel(up ? 1 : -1);
            break;
          }
          case 'volup':
          case 'voldown': {
            const up = cmd === 'volup';
            if (ctx) {
              if (ctx.type === 'adjuster') {
                const b = ctx.el.querySelector(`[data-config-adj="${up ? 'inc' : 'dec'}"]`);
                if (b) b.click();
              } else move(ctx, up ? 'right' : 'left');
              break;
            }
            if (gameOn()) {
              fakeKey(up ? 'ArrowRight' : 'ArrowLeft');
              break;
            }
            if (modal) closeModalSeen(modal);
            if (powered && !waitingGesture) changeVolume(up ? 1 : -1);
            break;
          }
          case 'digit':
            if (ctx || modal || gameOn()) break;
            castDigit(String(arg).replace(/\D/g, '').slice(0, 1));
            break;
          case 'how':
          case 'shortcuts':
          case 'achievements':
          case 'credits':
            openBottom(cmd);
            break;
          case 'modes':
            if (!powered || waitingGesture || introRunning || gameOn()) break;
            if (guiaOpen && TV90.guia.closeGuiaModal) TV90.guia.closeGuiaModal();
            if (typeof menuOpen !== 'undefined' && menuOpen && menuScreen === 'modos') {
              closeMenu();
              break;
            }
            if (modal) closeInfoModal();
            openSalaMenu();
            menuScreen = 'modos';
            salaModesDirect = true;
            renderMenu();
            focusEl = null;
            refreshFocus();
            break;
          case 'funcoes':
            if (!powered || waitingGesture || introRunning || gameOn()) break;
            if (guiaOpen && TV90.guia.closeGuiaModal) TV90.guia.closeGuiaModal();
            if (typeof menuOpen !== 'undefined' && menuOpen && menuScreen === 'funcoes') {
              closeMenu();
              break;
            }
            if (modal) closeInfoModal();
            openSalaMenu();
            menuScreen = 'funcoes';
            salaModesDirect = false;
            renderMenu();
            focusEl = null;
            refreshFocus();
            break;
          case 'especial':
            if (!powered || waitingGesture || introRunning || gameOn()) break;
            if (guiaOpen && TV90.guia.closeGuiaModal) TV90.guia.closeGuiaModal();
            if (typeof menuOpen !== 'undefined' && menuOpen && menuScreen === 'especial') {
              closeMenu();
              break;
            }
            if (modal) closeInfoModal();
            openSalaMenu();
            menuScreen = 'especial';
            salaModesDirect = false;
            renderMenu();
            focusEl = null;
            refreshFocus();
            break;
          case 'guia':
            if (!powered || waitingGesture || introRunning || gameOn()) break;
            if (modal) closeInfoModal();
            if (typeof menuOpen !== 'undefined' && menuOpen) closeMenu();
            if (window.TV90 && TV90.guia && typeof TV90.guia.toggleGuiaModal === 'function') {
              TV90.guia.toggleGuiaModal();
            }
            break;
          case 'vhs':
            if (!powered || waitingGesture || introRunning || gameOn()) break;
            if (guiaOpen && TV90.guia.closeGuiaModal) TV90.guia.closeGuiaModal();
            if (modal) closeInfoModal();
            if (typeof menuOpen !== 'undefined' && menuOpen) closeMenu();
            if (window.TV90 && TV90.vcr && typeof TV90.vcr.slot === 'function') TV90.vcr.slot();
            break;
          case 'rew':
            if (!powered || waitingGesture || introRunning || gameOn()) break;
            if (window.TV90 && TV90.vcr && typeof TV90.vcr.rew === 'function') TV90.vcr.rew();
            break;
          case 'ff':
            if (!powered || waitingGesture || introRunning || gameOn()) break;
            if (window.TV90 && TV90.vcr && typeof TV90.vcr.ff === 'function') TV90.vcr.ff();
            break;
          case 'stop':
            if (!powered || waitingGesture || introRunning || gameOn()) break;
            if (guiaOpen && TV90.guia.closeGuiaModal) {
              TV90.guia.closeGuiaModal();
              break;
            }
            if (window.TV90 && TV90.vcr && typeof TV90.vcr.stop === 'function') TV90.vcr.stop();
            break;
          case 'playpause':
            if (waitingGesture) {
              startIntro();
              break;
            }
            if (introRunning) break;
            if (typeof vcrTogglePlayPause === 'function') vcrTogglePlayPause();
            break;
          case 'tvfs':
            if (TVLEVE_BRAIN) {
              try {
                window.parent.postMessage({
                  tv90fs: 'toggle',
                  aviso: 1
                }, '*');
              } catch (e) {}
            } else if (window.parent === window) {
              try {
                const de = document.documentElement,
                  on = !!(document.fullscreenElement || document.webkitFullscreenElement);
                if (!on) {
                  const r = (de.requestFullscreen || de.webkitRequestFullscreen || function() {}).call(de);
                  if (r && r.catch) r.catch(() => {});
                } else(document.exitFullscreen || document.webkitExitFullscreen).call(document);
              } catch (e) {}
            }
            break;
          case 'sap':
            break;
          case 'apoio-visto':
            if (window.tv90ApoioVisto) window.tv90ApoioVisto();
            break;
          case 'clock':
            if (powered && !waitingGesture && !introRunning) {
              window.salaSetClock(!clockOn);
              osdText('RELÓGIO: ' + (clockOn ? 'LIGADO' : 'DESLIGADO'), 2000);
            }
            break;
          case 'mute':
            if (powered && !waitingGesture) toggleMute();
            break;
          case 'fs':
            if (window.parent !== window) {
              try {
                window.parent.postMessage({
                  tv90fs: arg === '1'
                }, '*');
              } catch (e) {}
            } else {
              try {
                const de = document.documentElement,
                  on = !!(document.fullscreenElement || document.webkitFullscreenElement);
                if (arg === '1' && !on) {
                  const r = (de.requestFullscreen || de.webkitRequestFullscreen || function() {}).call(de);
                  if (r && r.catch) r.catch(() => {});
                } else if (arg !== '1' && on)(document.exitFullscreen || document.webkitExitFullscreen).call(document);
              } catch (e) {}
            }
            break;
          case 'numpad':
            if (window.tv90OpenNumpad) window.tv90OpenNumpad();
            break;
          case 'info':
            if (!powered || waitingGesture || introRunning || gameOn()) break;
            if (modal) closeInfoModal();
            if (menuOpen) closeMenu();
            showChannelOsd(4000);
            showVideoTitleOsd(4000);
            if (currentMode === 'MUSICA') showModeInfoOsd(4000);
            break;
          case 'shortcut':
            if (!powered || waitingGesture || introRunning || gameOn()) break;
            if (modal) closeInfoModal();
            if (menuOpen) closeMenu();
            if (arg === 'clock') {
              window.salaSetClock(!clockOn);
              osdText('RELÓGIO: ' + (clockOn ? 'LIGADO' : 'DESLIGADO'), 2000);
            } else if (arg === 'sap') {
              toggleCaptions();
            } else if (['info', 'mute', 'timer', 'mode-padrao', 'mode-aovivo', 'mode-kids', 'mode-musica'].includes(arg) && window.tv90Shortcut) {
              window.tv90Shortcut(arg);
            }
            break;
        }
        return state();
      }
    };
    let lastState = '';
    setInterval(() => {
      const st = JSON.stringify(state());
      if (st !== lastState) {
        lastState = st;
        if (typeof window.tv90Cast.onChange === 'function') {
          try {
            window.tv90Cast.onChange(state());
          } catch (e) {}
        }
        pairPushState();
      }
    }, 700);
    if (window.top !== window) {
      const vis = (el) => !!(el && el.classList.contains('visible'));
      const clean = (t) => String(t || '').replace(/\s+/g, ' ').trim();
      const itemText = (it) => {
        const nm = it.querySelector('.mode-name');
        let t = clean(nm ? nm.innerText : it.innerText);
        const key = !nm && it.querySelector('.key');
        if (key) {
          const k = clean(key.innerText),
            rest = clean(t.slice(t.indexOf(k) + k.length));
          if (k && rest.includes(k)) t = rest;
        }
        return t || clean(it.getAttribute('aria-label')) || clean(it.title) || '•';
      };
      let achSentIcon = '';

      function achMirror() {
        const at = document.getElementById('achToast');
        if (!at || !at.classList.contains('show')) return null;
        const icon = document.getElementById('achToastIcon');
        const name = clean((document.getElementById('achToastName') || {}).textContent);
        const src = icon ? icon.src : '';
        if (src && src !== achSentIcon) {
          achSentIcon = src;
          try {
            window.parent.postMessage({
              tv90achIcon: src
            }, '*');
          } catch (e) {}
        }
        return {
          name
        };
      }

      function modalMirror() {
        const m = document.querySelector('.info-modal-backdrop.show');
        if (!m) return null;
        const h = m.querySelector('h2');
        const ps = Array.from(m.querySelectorAll('.info-modal-content p')).map(p => clean(p.textContent)).filter(Boolean).slice(0, 3);
        return {
          title: h ? clean(h.textContent) : '',
          text: ps
        };
      }
      let lastView = '',
        gameSeenAt = 0;
      setInterval(() => {
        const osd = [];
        ['osdChannel', 'osdModeInfo', 'osdFilter', 'osdMode', 'osdNoSignal', 'osdMute', 'osdTimer', 'osdVideoTitle'].forEach((id) => {
          const el = document.getElementById(id);
          if (vis(el)) osd.push([id, clean(el.textContent)]);
        });
        const sc = document.getElementById('staticCanvas');
        let menu = null;
        const ctx = navContext();
        if (ctx) {
          const tEl = ctx.el.querySelector('.menu-title');
          const list = items(ctx);
          const extra = Array.from(ctx.el.querySelectorAll('.menu-keytest, .menu-timer-desc, .config-adjuster-value, .config-adjuster-label'))
            .map(e => clean(e.innerText)).filter(Boolean).slice(0, 4);
          const um = ctx.type === 'menu' && menuEl.classList.contains('um') ? menuEl._um : null;
          const grid = !!um;
          const right = (m) => m.rk === 'meter' ? String(m.v) : (m.right || '');
          menu = {
            scr: menuOpen ? menuScreen : '',
            lay: grid ? 'l' : '',
            big: (grid && (um.cols || 1) > 1) ? 1 : 0,
            cols: 1,
            note: grid ? (um.note || '') : '',
            adj: (ctx.type === 'adjuster' && typeof configAdjusterKey !== 'undefined' && configAdjusterKey) ?
              {
                label: clean((ctx.el.querySelector('.config-adjuster-label') || {}).innerText),
                v: configValues[configAdjusterKey]
              } : null,
            title: tEl ? clean(tEl.innerText) : '',
            pair: (menuOpen && menuScreen === 'sala-parear' && PAIR.code) ? {
              qr: PAIR.qr,
              code: PAIR.code,
              host: PAIR.host,
              n: PAIR.n
            } : null,
            extra: (menuOpen && menuScreen === 'sala-parear') ? [] : (um && !grid && um.note ? [um.note] : extra),
            items: list.map(it => {
              const m = um && it._um;
              if (!m) return [itemText(it), it === focusEl ? 1 : 0, it.classList.contains('menu-disabled') ? 1 : 0, it.classList.contains('current') ? 1 : 0, it.dataset.note || ''];
              const lbl = String(m.label || '').toUpperCase();
              if (!grid) return [m.back ? lbl : lbl + (right(m) ? ': ' + right(m) : (um.cols > 1 && /^(LIGADO|DESLIGADO|MUDO)$/.test(m.sub || '') ? ': ' + m.sub : '')), it === focusEl ? 1 : 0, m.dis ? 1 : 0, m.cur ? 1 : 0, m.note || ''];
              const tile = (um.cols || 1) > 1 && !m.back;
              return [m.label || '', it === focusEl ? 1 : 0, m.dis ? 1 : 0, (m.on || m.cur) ? 1 : 0, m.note || '', UI_ICO[m.ico] || '',
                (tile && m.sv) ? '' : (m.sub || ''), tile ? (m.sv ? m.sub : (m.tag || '')) : right(m), m.back ? 'b' : (tile ? 'txt' : (m.rk || '')), ''
              ];
            })
          };
        }
        const gameNm = (typeof pongActive !== 'undefined' && pongActive) ? 'pong' : (typeof snakeActive !== 'undefined' && snakeActive) ? 'snake' : (typeof enduroActive !== 'undefined' && enduroActive) ? 'enduro' : '';
        if (gameNm) gameSeenAt = Date.now();
        const view = {
          on: !!powered && !waitingGesture,
          intro: waitingGesture ? 'wait' : (introRunning ? 'run' : ''),
          st: !!(sc && sc.classList.contains('active')) && !gameNm && Date.now() - gameSeenAt > 900,
          vol: vis(osdVolumeEl) ? [volume, VOLUME_MAX] : null,
          osd,
          menu,
          clock: (clockOn && vcrClock) ? clean(vcrClock.textContent) : '',
          pair: PAIR.card ? {
            qr: PAIR.qr,
            code: PAIR.code,
            host: PAIR.host
          } : null,
          ach: achMirror(),
          box: modalMirror(),
          bars: (typeof srvBars !== 'undefined' && srvBars) ? 1 : 0,
          game: gameNm,
          gp: ((typeof pongPaused !== 'undefined' && pongPaused) || (typeof snakePaused !== 'undefined' && snakePaused) || (typeof enduroPaused !== 'undefined' && enduroPaused)) ? 1 : 0,
          flt: (document.getElementById('screen') || {
            dataset: {}
          }).dataset.configFilter || '',
          crt: document.body.classList.contains('no-crt-filter') ? 0 : 1,
          cc: (typeof ccOn !== 'undefined' && ccOn) ? 1 : 0,
          chn: isPoolMode() ? '' : clean(chLabel(CHANNELS[currentChannel])),
          modo: modeDisplayName(currentMode),
          txb: corTextoBranco() ? 1 : 0
        };
        const j = JSON.stringify(view);
        if (j !== lastView) {
          lastView = j;
          try {
            window.parent.postMessage({
              tv90view: view
            }, '*');
          } catch (e) {}
        }
      }, 100);
    }
    if (window.cast && cast.framework && cast.framework.CastReceiverContext && window.top === window) {
      try {
        const NS = 'urn:x-cast:br.com.tv90';
        const rctx = cast.framework.CastReceiverContext.getInstance();
        const send = (st) => {
          try {
            rctx.sendCustomMessage(NS, undefined, {
              state: st
            });
          } catch (e) {}
        };
        window.tv90Cast.onChange = send;
        rctx.addCustomMessageListener(NS, (ev) => {
          const msg = (ev && ev.data) || {};
          if (msg.cmd === 'hello') {
            send(state());
            return;
          }
          send(window.tv90Cast.cmd(msg.cmd, msg.arg));
        });
        const opts = new cast.framework.CastReceiverOptions();
        opts.disableIdleTimeout = true;
        opts.customNamespaces = {
          [NS]: cast.framework.system.MessageType.JSON
        };
        rctx.start(opts);
      } catch (e) {
        console.warn('[TV 90] receptor do Chromecast falhou', e);
      }
    }
  }

  (function whenLoaded(fn) {
    if (!document.body.classList.contains('is-loading')) {
      setTimeout(fn, 250);
      return;
    }
    const mo = new MutationObserver(() => {
      if (!document.body.classList.contains('is-loading')) {
        mo.disconnect();
        setTimeout(fn, 550);
      }
    });
    mo.observe(document.body, {
      attributes: true,
      attributeFilter: ['class']
    });
  })(bootIntro);

  try {
    history.pushState({
      sala: 1
    }, '');
    window.addEventListener('popstate', () => {
      history.pushState({
        sala: 1
      }, '');
      const ctx = navContext();
      if (ctx) goBack(ctx);
      else if (gameOn()) stopGame();
    });
  } catch (e) {}
})();

(function tv90Stats() {
  try {
    const q = location.search;
    if (/[?&]embed=1/.test(q)) return;
    const brain = /[?&]cast(=|&|$)/.test(q) && window.top !== window;
    if (window.top !== window && !brain) return;
    const UA = navigator.userAgent || '';
    const APPX = /[?&]app=1/.test(q) || /TV90App/.test(UA);
    let plat = 'site';
    if (APPX) plat = 'app';
    else if (brain) {
      let ps = '';
      try {
        ps = window.parent.location.search;
      } catch (e) {}
      plat = /modo=tv/.test(ps) ? 'tvleve' : 'cast';
    } else if (/[?&]cast(=|&|$)/.test(q)) plat = 'cast';
    else if (/[?&]sala/.test(q)) plat = 'tvleve';
    const disp = plat !== 'site' ? 'tv' : /iPad|Tablet/i.test(UA) ? 'tablet' : /Mobi|Android|iPhone|iPod/i.test(UA) ? 'celular' : 'computador';
    let vid = '',
      novo = 0;
    try {
      vid = localStorage.getItem('tv90_vid') || '';
    } catch (e) {}
    if (!/^[a-z0-9]{10,40}$/.test(vid)) {
      novo = 1;
      vid = (Date.now().toString(36) + Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2)).replace(/[^a-z0-9]/g, '').slice(0, 24);
      try {
        localStorage.setItem('tv90_vid', vid);
      } catch (e) {}
    }
    const send = (o) => {
      o.v = vid;
      const body = JSON.stringify(o);
      try {
        if (navigator.sendBeacon && navigator.sendBeacon('/stats.php', new Blob([body], {
            type: 'text/plain'
          }))) return;
      } catch (e) {}
      try {
        fetch('/stats.php', {
          method: 'POST',
          body,
          keepalive: true,
          headers: {
            'Content-Type': 'text/plain'
          }
        }).catch(() => {});
      } catch (e) {}
    };
    let ref = '';
    try {
      if (document.referrer) {
        const h = new URL(document.referrer).hostname;
        if (h && h !== location.hostname) ref = h;
      }
    } catch (e) {}
    setTimeout(() => send({
      t: 'visita',
      plat,
      disp,
      ref,
      novo
    }), 1500);
    const ev = (e) => send({
      t: 'ev',
      e
    });
    let lentoN = 0;
    window.tv90StatLento = (id, canal) => {
      if (/^[A-Za-z0-9_-]{11}$/.test(id) && ++lentoN <= 30) send({
        t: 'lento',
        id,
        canal: canal || ''
      });
    };
    let minN = 0,
      minInfo = null;
    const minManda = () => {
      if (minN > 0 && minInfo) {
        send(Object.assign({
          t: 'min',
          n: Math.min(5, minN)
        }, minInfo));
      }
      minN = 0;
    };
    window.addEventListener('pagehide', minManda);
    setTimeout(() => setInterval(() => {
      if (document.hidden || typeof powered === 'undefined' || !powered) return;
      const jogo = (typeof pongActive !== 'undefined' && pongActive) ? 'ping' :
        (typeof snakeActive !== 'undefined' && snakeActive) ? 'cobrinha' :
        (typeof enduroActive !== 'undefined' && enduroActive) ? 'caranga' : '';
      if (!jogo && !(typeof videoStartedPlaying !== 'undefined' && videoStartedPlaying)) return;
      const ch = (typeof CHANNELS !== 'undefined' && CHANNELS[currentChannel]) ? CHANNELS[currentChannel].name : '';
      minInfo = {
        canal: ch,
        modo: typeof currentMode !== 'undefined' ? currentMode : '',
        jogo
      };
      if (++minN >= 5) minManda();
    }, 60000), Math.floor(Math.random() * 60000));
    document.addEventListener('click', (e) => {
      const b = e.target && e.target.closest && e.target.closest('#shareBtn, #castOpenBtn');
      if (b) ev(b.id === 'shareBtn' ? 'compartilhar' : 'vernatv');
    }, true);
    if (typeof toggleCaptions === 'function') {
      const _tc = toggleCaptions;
      toggleCaptions = function() {
        const r = _tc.apply(this, arguments);
        if (typeof ccOn !== 'undefined' && ccOn) ev('sap');
        return r;
      };
    }
    let wasC90 = false,
      wasGame = false;
    setInterval(() => {
      const c90 = typeof onC90 === 'function' && onC90();
      if (c90 && !wasC90) ev('canal90');
      wasC90 = c90;
      const g = document.body.classList.contains('game-active');
      if (g && !wasGame) ev('jogo');
      wasGame = g;
    }, 2000);
    setTimeout(() => {
      if (typeof window.tv90OpenNumpad === 'function') {
        const _np = window.tv90OpenNumpad;
        window.tv90OpenNumpad = function() {
          ev('teclado');
          return _np.apply(this, arguments);
        };
      }
    }, 0);
  } catch (e) {}
})();
document.addEventListener('click', function(e) {
  var a = e.target && e.target.closest && e.target.closest('a[href*="myretrotvs.com"]');
  if (!a) return;
  var cel = false;
  try {
    cel = matchMedia('(pointer: coarse)').matches;
  } catch (x) {}
  if (cel && !window.confirm('Abrir o site My90sTV em outra aba?')) e.preventDefault();
}, true);
(function topBar() {
  try {
    if (/[?&](cast|embed|sala|modo=tv)/.test(location.search) || window.top !== window) return;
  } catch (e) {
    return;
  }
  const URL_TV = 'https://tv90.com.br';
  const TXT = 'Olha que legal isso aqui: uma TV com a programação completa dos anos 80 e 90!';
  const ICO = {
    share: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.6 13.5l6.8 4M15.4 6.5l-6.8 4"/></svg>',
    cast: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M21 3H3c-1.1 0-2 .9-2 2v3h2V5h18v14h-7v2h7c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zM1 18v3h3c0-1.66-1.34-3-3-3zm0-4v2c2.76 0 5 2.24 5 5h2c0-3.87-3.13-7-7-7zm0-4v2c4.97 0 9 4.03 9 9h2c0-6.08-4.93-11-11-11z"/></svg>',
    link: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/></svg>',
    download: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M5 21h14"/></svg>',
    wa: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.3-.4.7-1.4.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4c1.7.7 2.3.8 3.2.6.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.1-.3-.2-.5-.3z"/></svg>',
    ig: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.3" cy="6.7" r=".6" fill="currentColor"/></svg>',
    more: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21.5 3 2.5 10.5l7.5 3 3.5 7.5z"/><path d="M21.5 3 10 13.5"/></svg>',
    fb: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M14 8V6.5c0-.7.5-1 1-1h2V2h-3a4.5 4.5 0 0 0-4.5 4.5V8H7v3.5h2.5V22H14V11.5h2.7l.5-3.5z"/></svg>',
    x: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M17.8 3h3.1l-6.8 7.7L22 21h-6.2l-4.9-6.4L5.3 21H2.2l7.2-8.3L2 3h6.3l4.4 5.8zm-1.1 16.2h1.7L7.4 4.7H5.6z"/></svg>'
  };
  const mk = (id, ico, lbl) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.id = id;
    b.className = 'tv90-pill';
    b.innerHTML = ico + '<span>' + lbl + '</span>';
    document.body.appendChild(b);
    return b;
  };
  const shareBtn = mk('shareBtn', ICO.share, 'Compartilhar');
  const castBtn = mk('castOpenBtn', ICO.cast, 'Ver na TV');
  castBtn.title = 'Assistir na TV';
  const howTvConnect = document.getElementById('howTvConnect');
  if (howTvConnect) howTvConnect.addEventListener('click', () => castBtn.click());

  const pop = document.createElement('div');
  pop.className = 'tv90-pop';
  pop.hidden = true;
  document.body.appendChild(pop);
  let popFor = null;
  const closePop = () => {
    pop.hidden = true;
    popFor = null;
  };
  const openPop = (forBtn, side, html) => {
    if (popFor === forBtn) {
      closePop();
      return;
    }
    pop.innerHTML = '<button type="button" class="tv90-pop-x" aria-label="Fechar">✕</button>' + html;
    pop.classList.toggle('right', side === 'right');
    pop.classList.toggle('estreita', forBtn === shareBtn);
    pop.hidden = false;
    popFor = forBtn;
    pop.querySelector('.tv90-pop-x').onclick = closePop;
  };
  document.addEventListener('click', (e) => {
    if (!pop.hidden && !pop.contains(e.target) && e.target.closest('.tv90-pill') !== popFor) closePop();
  }, true);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !pop.hidden) closePop();
  });

  const copy = (btn) => {
    const ok = () => {
      btn.querySelector('span').textContent = 'Link copiado! ✓';
      setTimeout(() => {
        btn.querySelector('span').textContent = 'Copiar link';
      }, 2200);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(location.href).then(ok, () => fallback());
    else fallback();

    function fallback() {
      const t = document.createElement('textarea');
      t.value = location.href;
      document.body.appendChild(t);
      t.select();
      try {
        document.execCommand('copy');
        ok();
      } catch (e) {}
      t.remove();
    }
  };
  // downloadStandaloneSite removido (Fase 3)

  shareBtn.addEventListener('click', () => {
    openPop(shareBtn, 'right', `
      <div class="tv90-pop-t">Compartilhe a TV 90 – FORK ♥️</div>
      <button type="button" class="tv90-pop-i" data-k="copy">${ICO.link}<span>Copiar link</span></button>
      <button type="button" class="tv90-pop-i" data-k="download">${ICO.download}<span>Baixe esse site</span></button>
      ${navigator.share ? `<button type="button" class="tv90-pop-i" data-k="mais">${ICO.more}<span>Compartilhar...</span></button>` : ''}`);
    const c = pop.querySelector('[data-k="copy"]');
    c.addEventListener('click', () => copy(c));
    const d = pop.querySelector('[data-k="download"]');
    if (d) d.addEventListener('click', () => downloadStandaloneSite(d));
    const m = pop.querySelector('[data-k="mais"]');
    if (m) m.addEventListener('click', () => {
      closePop();
      navigator.share({
        title: 'TV 90 – FORK',
        text: TXT,
        url: location.href
      }).catch(() => {});
    });
  });

  const CONTROLE = '/tv/controle.html';
  let castCtx = null;
  const tvHelp = () => {
    openPop(castBtn, 'right', `
      <div class="tv90-pop-t">Assistir na TV</div>
      <div class="tv90-pop-s"><b>Sua TV tem navegador?</b> Abra ele e entre em <b>tv90.com.br/tv</b>. Vai aparecer um QR code: aponte a câmera do celular e ele vira o controle. É o jeito mais rápido.</div>
      ${ehTelaGrande ? `<button type="button" class="tv90-pop-i" data-k="modotv">${ICO.cast}<span>Esta tela já é a TV? Abrir o modo TV</span></button>` : ''}
      ${isChrome
        ? `<div class="tv90-pop-s">Não tem navegador na TV? Dá pra usar o <b>Chromecast</b> (troca de canal um pouco mais lenta).</div>
           <button type="button" class="tv90-pop-i" data-k="cast">${ICO.cast}<span>Transmitir pelo Chromecast</span></button>`
        : `<div class="tv90-pop-s"><b>Chromecast</b>: abra ${window.TV90_CEL ? '<b>tv90.com.br</b>' : 'este site'} no <b>Chrome</b> (Android ou computador) e toque neste mesmo botão.</div>`}`);
    const c = pop.querySelector('[data-k="cast"]');
    if (c) c.addEventListener('click', () => {
      closePop();
      castGo();
    });
    const m = pop.querySelector('[data-k="modotv"]');
    if (m) m.addEventListener('click', () => {
      closePop();
      alert('O modo TV separado não foi preservado nesta captura. Use a interface principal em tela cheia.');
    });
  };
  const ehTelaGrande = !('ontouchstart' in window) && !(navigator.maxTouchPoints > 0);
  let isChrome = false;
  try {
    isChrome = !!window.chrome && !window.TV90_CEL && !/iPhone|iPad|iPod|EdgA?\/|OPR\/|SamsungBrowser/i.test(navigator.userAgent);
  } catch (e) {}
  const transmitir = () => {
    if (castCtx.getCurrentSession()) {
      location.href = CONTROLE;
      return;
    }
    castCtx.requestSession().then(() => {
      try {
        if (typeof powered !== 'undefined' && powered && typeof togglePower === 'function') togglePower();
      } catch (e) {}
      location.href = CONTROLE;
    }).catch(() => {});
  };
  castBtn.addEventListener('click', () => {
    let on = false;
    try {
      on = !!(castCtx && castCtx.getCurrentSession());
    } catch (e) {}
    if (on) transmitir();
    else tvHelp();
  });
  const castGo = () => {
    if (castCtx) {
      transmitir();
      return;
    }
    castBtn.classList.add('busy');
    const t0 = Date.now();
    const iv = setInterval(() => {
      if (castCtx) {
        clearInterval(iv);
        castBtn.classList.remove('busy');
        transmitir();
      } else if (Date.now() - t0 > 4000) {
        clearInterval(iv);
        castBtn.classList.remove('busy');
      }
    }, 100);
  };
  if (!isChrome) return;
  window.__onGCastApiAvailable = function(ok) {
    if (!ok || !window.cast || !cast.framework) return;
    castCtx = cast.framework.CastContext.getInstance();
    castCtx.setOptions({
      receiverApplicationId: '51F1CFC5',
      autoJoinPolicy: chrome.cast.AutoJoinPolicy.ORIGIN_SCOPED
    });
    const upd = () => {
      const on = castCtx.getCastState() === 'CONNECTED';
      castBtn.classList.toggle('on', on);
      castBtn.querySelector('span').textContent = on ? 'Na TV · controle' : 'Ver na TV';
    };
    castCtx.addEventListener(cast.framework.CastContextEventType.CAST_STATE_CHANGED, upd);
    upd();
  };
  const sc = document.createElement('script');
  sc.src = 'https://www.gstatic.com/cv/js/sender/v1/cast_sender.js?loadCastFramework=1';
  sc.async = true;
  document.head.appendChild(sc);
})();
