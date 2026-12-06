/* =============================================================================
   Livraria · Comunidade Manifesto — interface do catálogo
   O conteúdo vem de livraria/livros.js (window.LIVRARIA). Este arquivo só
   desenha: a vitrine, a grade com busca e temas e a ficha de cada livro.
   ========================================================================== */

(function () {
  'use strict';

  const L = window.LIVRARIA;
  const $ = (s, el = document) => el.querySelector(s);
  const root = document.documentElement;

  const escape = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
  // Busca sem acento e sem caixa: "pascoa" encontra "Páscoa".
  const norm = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  // Ordem alfabética sem os artigos iniciais, como numa estante.
  const chaveOrdem = (t) => norm(t).replace(/^(a|o|as|os|um|uma)\s+/, '');

  const temaNome = Object.fromEntries(L.temas.map((t) => [t.id, t.nome]));
  const livros = L.livros
    .map((l) => ({
      ...l,
      _busca: norm([l.titulo, l.subtitulo, l.autor, l.editora, temaNome[l.tema], l.nota].join(' ')),
    }))
    .sort((a, b) => chaveOrdem(a.titulo).localeCompare(chaveOrdem(b.titulo), 'pt-BR'));
  const porId = new Map(livros.map((l) => [l.id, l]));

  const ui = { tema: 'todos', busca: '', visiveis: livros, aberto: null };

  /* -- Peças -------------------------------------------------------------- */

  const capa = (l, estilo = '') => {
    const base = `capas/${l.capa}`;
    // url() dentro de variável CSS é resolvido a partir da folha que a usa
    // (assets/css/), não da página — por isso a lombada recebe o endereço completo.
    const lombada = new URL(`${base}-400.webp`, location.href).href;
    return `<span class="livro3d" style="--capa:url('${lombada}');${estilo}">
      <span class="livro3d__corpo">
        <img class="livro3d__capa" src="${base}-400.webp"
             srcset="${base}-400.webp 400w, ${base}-696.webp 696w"
             sizes="(max-width: 44rem) 10rem, 12rem"
             alt="" loading="lazy" decoding="async">
        <span class="livro3d__lombada" aria-hidden="true"></span>
      </span>
    </span>`;
  };

  const dataExtenso = (iso) => {
    const [a, m, d] = iso.split('-').map(Number);
    const meses = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho',
      'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
    return { dia: `${d} de ${meses[m - 1]}`, completo: `${d} de ${meses[m - 1]} de ${a}` };
  };

  /* -- Vitrine ------------------------------------------------------------ */

  function vitrine() {
    const quando = dataExtenso(L.remessa.data);
    $('#remessa').textContent = `Chegaram em ${quando.dia}`;
    $('#lead').textContent = `São ${livros.length} títulos novos, recebidos da ${L.remessa.distribuidora} em ${quando.completo}. Veja as capas, leia a sinopse de cada livro e procure a equipe da livraria para comprar ou reservar.`;

    const editoras = new Set(livros.map((l) => l.editora));
    const temasUsados = new Set(livros.map((l) => l.tema));
    $('#numeros').innerHTML = [
      [livros.length, 'títulos'],
      [editoras.size, 'editoras'],
      [temasUsados.size, 'temas'],
    ].map(([n, r]) => `<div><dt>${r}</dt><dd>${n}</dd></div>`).join('');

    // Leque de capas: posições fixas para a composição não pular a cada visita.
    const leque = [
      ['os-quatro-amores',        14, 1, 30, '-5deg',  '10px'],
      ['mundo-plural',            31, 2, 24, '-2deg',  '2px'],
      ['praticando-o-caminho',    50, 5, 16, '0deg',   '0px'],
      ['visoes-e-ilusoes-politicas', 69, 3, 24, '2.5deg', '4px'],
      ['o-tesouro-de-davi',       86, 1, 30, '5deg',   '12px'],
    ].filter(([id]) => porId.has(id));
    $('#pilha').innerHTML = leque.map(([id, x, z, g, r, y], i) =>
      capa(porId.get(id), `--x:${x}%;--z:${z};--g:${g}deg;--r:${r};--y:${y};--i:${i}`)).join('');
  }

  /* -- Temas -------------------------------------------------------------- */

  function temas() {
    const contagem = {};
    livros.forEach((l) => { contagem[l.tema] = (contagem[l.tema] || 0) + 1; });
    const chip = (id, nome, n) => `<button class="chip" type="button" data-tema="${id}"
      aria-pressed="${ui.tema === id}">${escape(nome)}<span class="chip__n">${n}</span></button>`;
    $('#temas').innerHTML = chip('todos', 'Todos', livros.length) +
      L.temas.filter((t) => contagem[t.id]).map((t) => chip(t.id, t.nome, contagem[t.id])).join('');
  }

  /* -- Grade -------------------------------------------------------------- */

  function filtrar() {
    const termos = norm(ui.busca).split(/\s+/).filter(Boolean);
    ui.visiveis = livros.filter((l) =>
      (ui.tema === 'todos' || l.tema === ui.tema) &&
      termos.every((t) => l._busca.includes(t)));
  }

  function grade(primeira = false) {
    filtrar();
    const g = $('#grade');
    g.classList.toggle('is-primeira', primeira);

    const n = ui.visiveis.length;
    const recorte = ui.tema === 'todos' ? '' : ` em ${temaNome[ui.tema]}`;
    $('#contagem').textContent = n === livros.length
      ? `${n} livros, em ordem alfabética`
      : `${n} ${n === 1 ? 'livro' : 'livros'}${recorte}${ui.busca ? ` para “${ui.busca.trim()}”` : ''}`;

    if (!n) {
      g.innerHTML = `<li class="vazio"><h3>Nenhum livro encontrado</h3>
        <p>Tente outro termo ou <button type="button" data-limpar>veja todos os livros</button>.</p></li>`;
      return;
    }

    g.innerHTML = ui.visiveis.map((l, i) => `<li>
      <button class="livro-card" type="button" data-livro="${l.id}" style="--i:${i}">
        <span class="livro-card__capa">${capa(l)}</span>
        <span class="livro-card__info">
          ${l.nota ? `<span class="etiqueta">${escape(l.nota)}</span>` : ''}
          <span class="livro-card__titulo">${escape(l.titulo)}</span>
          ${l.autor ? `<span class="livro-card__autor">${escape(l.autor)}</span>` : ''}
          <span class="livro-card__editora">${escape(l.editora)}</span>
        </span>
      </button>
    </li>`).join('');
  }

  /* -- Ficha -------------------------------------------------------------- */

  const ficha = $('#ficha');

  function preencher(l) {
    const lista = ui.visiveis.includes(l) ? ui.visiveis : livros;
    const pos = lista.indexOf(l);
    $('#fichaPos').textContent = `${pos + 1} de ${lista.length}`;

    $('#fichaCorpo').innerHTML = `
      <div class="ficha__capa">${capa(l).replace('loading="lazy"', 'loading="eager"')}</div>
      <div class="ficha__texto">
        <p class="eyebrow">${escape(temaNome[l.tema])}</p>
        <h2 class="ficha__titulo" id="fichaTitulo">${escape(l.titulo)}</h2>
        ${l.subtitulo ? `<p class="ficha__sub">${escape(l.subtitulo)}</p>` : ''}
        ${l.autor ? `<p class="ficha__autor">${escape(l.autor)}</p>` : ''}
        <dl class="ficha__dados">
          <div><dt>Editora</dt><dd>${escape(l.editora)}</dd></div>
          ${l.nota ? `<div><dt>Nota</dt><dd>${escape(l.nota)}</dd></div>` : ''}
        </dl>
        <div class="ficha__sinopse">${l.sinopse.map((p) => `<p>${escape(p)}</p>`).join('')}</div>
        <div class="ficha__acoes">
          <button class="btn-sec" type="button" data-compartilhar>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12M7 8l5-5 5 5M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"/></svg>
            Compartilhar este livro
          </button>
          <span class="ficha__aviso" aria-live="polite"></span>
        </div>
      </div>`;
    $('.ficha__corpo').scrollTop = 0;
  }

  function abrir(id, { historico = true } = {}) {
    const l = porId.get(id);
    if (!l) return;
    ui.aberto = l;
    preencher(l);
    if (!ficha.open) {
      ficha.showModal();
      // Foco no conteúdo (e não no botão "anterior"), para o leitor de tela
      // começar pelo livro e não aparecer um anel de foco sem motivo.
      $('#fichaCorpo').focus({ preventScroll: true });
      root.classList.add('tem-ficha');
    }
    if (historico && location.hash !== `#${id}`) history.replaceState(null, '', `#${id}`);
  }

  function passo(d) {
    if (!ui.aberto) return;
    const lista = ui.visiveis.includes(ui.aberto) ? ui.visiveis : livros;
    const i = lista.indexOf(ui.aberto);
    abrir(lista[(i + d + lista.length) % lista.length].id);
  }

  ficha.addEventListener('close', () => {
    root.classList.remove('tem-ficha');
    const voltar = ui.aberto && $(`[data-livro="${ui.aberto.id}"]`);
    ui.aberto = null;
    history.replaceState(null, '', location.pathname + location.search);
    if (voltar) voltar.focus({ preventScroll: false });
  });
  ficha.addEventListener('click', (ev) => {
    if (ev.target === ficha) { ficha.close(); return; }
    if (ev.target.closest('.ficha__fechar')) { ficha.close(); return; }
    const p = ev.target.closest('[data-passo]');
    if (p) { passo(Number(p.dataset.passo)); return; }
    if (ev.target.closest('[data-compartilhar]')) compartilhar();
  });
  ficha.addEventListener('keydown', (ev) => {
    if (ev.key === 'ArrowRight') { ev.preventDefault(); passo(1); }
    if (ev.key === 'ArrowLeft') { ev.preventDefault(); passo(-1); }
  });

  // Compartilhar: menu nativo no celular; no computador, copia o link.
  function compartilhar() {
    const l = ui.aberto;
    const url = `${location.origin}${location.pathname}#${l.id}`;
    const aviso = $('.ficha__aviso');
    const avisar = (msg) => {
      aviso.textContent = msg;
      clearTimeout(avisar.t);
      avisar.t = setTimeout(() => { aviso.textContent = ''; }, 3200);
    };
    const texto = `${l.titulo}${l.autor ? `, de ${l.autor}` : ''} — novo na livraria da Comunidade Manifesto`;
    if (navigator.share) {
      navigator.share({ title: l.titulo, text: texto, url }).catch(() => {});
    } else if (navigator.clipboard) {
      navigator.clipboard.writeText(url).then(() => avisar('Link copiado.'), () => avisar(url));
    } else {
      avisar(url);
    }
  }

  /* -- Eventos ------------------------------------------------------------ */

  const busca = $('#busca');
  const caixa = busca.closest('.search');
  let espera;
  busca.addEventListener('input', () => {
    caixa.classList.toggle('has-value', !!busca.value);
    clearTimeout(espera);
    espera = setTimeout(() => { ui.busca = busca.value; grade(); }, 90);
  });
  function limpar() {
    busca.value = '';
    ui.busca = '';
    ui.tema = 'todos';
    caixa.classList.remove('has-value');
    temas();
    grade();
  }
  $('#limpar').addEventListener('click', () => { busca.value = ''; ui.busca = ''; caixa.classList.remove('has-value'); grade(); busca.focus(); });

  document.addEventListener('click', (ev) => {
    const card = ev.target.closest('[data-livro]');
    if (card) { abrir(card.dataset.livro); return; }
    const chip = ev.target.closest('[data-tema]');
    if (chip) {
      ui.tema = chip.dataset.tema;
      document.querySelectorAll('[data-tema]').forEach((c) => c.setAttribute('aria-pressed', c === chip));
      grade();
      return;
    }
    if (ev.target.closest('[data-limpar]')) limpar();
  });

  // Atalho "/" para buscar, como no calendário do estudo.
  document.addEventListener('keydown', (ev) => {
    if (ev.key === '/' && !ficha.open && document.activeElement !== busca) {
      ev.preventDefault();
      busca.focus();
    }
  });

  $('#tema').addEventListener('click', () => {
    const t = root.dataset.theme === 'dark' ? 'light' : 'dark';
    root.dataset.theme = t;
    try { localStorage.setItem('estudo:tema', t); } catch (e) {}
  });

  const head = $('.head');
  const barra = $('.toolbar--livraria');
  const aoRolar = () => {
    head.classList.toggle('is-stuck', scrollY > 8);
    barra.classList.toggle('is-stuck', barra.getBoundingClientRect().top <= head.offsetHeight + 1);
  };
  addEventListener('scroll', aoRolar, { passive: true });

  addEventListener('hashchange', () => {
    const id = decodeURIComponent(location.hash.slice(1));
    if (porId.has(id)) abrir(id, { historico: false });
  });

  /* -- Início ------------------------------------------------------------- */

  vitrine();
  temas();
  grade(true);
  aoRolar();
  const inicial = decodeURIComponent(location.hash.slice(1));
  if (porId.has(inicial)) abrir(inicial, { historico: false });
})();
