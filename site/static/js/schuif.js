/*
 * Jelster Games - Schuifpuzzel (de browserkant).
 *
 * De server is de baas: hij schudt de puzzel, speelt elke zet na en meet de
 * tijd. Dit script schuift de tegels alvast op het scherm (dat voelt vlot) en
 * stuurt de zetten daarna in groepjes naar de server, een verzoek tegelijk.
 * Zegt de server "dat klopt niet" (fout 409), dan tekenen we het bord opnieuw
 * vanuit de stand van de server.
 *
 * Eerlijk gezegd: bij dit spel ligt alles open op tafel. Er is dus niets
 * geheims om te verstoppen; de server zorgt ervoor dat de getelde zetten en
 * de tijd echt zijn.
 */
(function () {
  'use strict';

  var call = JG.api.game('schuif');
  var KEY_GAME = 'jelster.schuif.spel';        // kaartje onthouden voor na herladen
  var KEY_NUMBERS = 'jelster.schuif.cijfers';  // '0' = cijfers verbergen
  var MAX_BATCH = 40;                          // zoveel tikjes per verzoek (zie spel_schuif.py)
  var RETRY_MS = 3000;

  var KOLOMMEN = [
    { key: 'moves', title: 'Zetten' },
    { key: 'ms', title: 'Tijd', format: function (ms) { return JG.timeExact(ms); } }
  ];
  var BORDEN = [
    { key: '3', label: '3 × 3 (8 tegels)' },
    { key: '4', label: '4 × 4 (15 tegels)' },
    { key: '5', label: '5 × 5 (24 tegels)' }
  ];

  // De stand van het spel zoals de browser hem kent.
  var S = {
    token: null,      // het kaartje van dit spel
    size: 4,          // 3, 4 of 5
    cells: [],        // per vakje welke tegel er ligt (0 = het lege vakje)
    tiles: {},        // tegelnummer -> de knop op het scherm
    moves: 0,         // zetten op het scherm (loopt iets voor op de server)
    acked: 0,         // zetten die de server bevestigd heeft
    queue: [],        // tikjes die nog naar de server moeten
    inflight: null,   // het groepje dat nu onderweg is
    waiting: false,   // opgelost op het scherm, wachten op de server
    finished: false,
    img: '',          // bestandsnaam van het etiket ('' = de ingebouwde plaat)
    beer: '',
    wide: 1,          // hoeveel breder dan hoog het plaatje is (minstens 1)
    high: 1           // hoeveel hoger dan breed (minstens 1)
  };

  var el = {};
  var clock = null;
  var previewDialog = null;
  var retryTimer = null;
  var online = false;     // heeft de server al geantwoord?
  var busyNew = false;    // is er een "nieuw spel" onderweg?

  // ---------------------------------------------------------------------
  // De regels (dezelfde als op de server, alleen om alvast te tekenen)
  // ---------------------------------------------------------------------

  function gapIndex() { return S.cells.indexOf(0); }

  function isSolved(cells) {
    for (var i = 0; i < cells.length - 1; i++) {
      if (cells[i] !== i + 1) { return false; }
    }
    return cells[cells.length - 1] === 0;
  }

  /* Schuif de tegel op vakje index richting het gat. Geeft het aantal
     tegels dat verschoof (0 = deze zet kan niet). */
  function slide(index) {
    var n = S.size;
    var gap = gapIndex();
    var step;
    var count = 0;
    if (index === gap) { return 0; }
    if (Math.floor(index / n) === Math.floor(gap / n)) { step = index > gap ? 1 : -1; }
    else if (index % n === gap % n) { step = index > gap ? n : -n; }
    else { return 0; }
    while (gap !== index) {
      S.cells[gap] = S.cells[gap + step];
      gap += step;
      count += 1;
    }
    S.cells[gap] = 0;
    return count;
  }

  // ---------------------------------------------------------------------
  // Tekenen
  // ---------------------------------------------------------------------

  function pictureUrl() {
    if (S.img) { return JG.root() + 'static/img/etiketten/' + encodeURIComponent(S.img); }
    return JG.root() + 'static/img/schuif-plaat.svg';
  }

  function cssUrl() { return 'url("' + pictureUrl() + '")'; }

  /* Geef een tegel zijn stukje van het plaatje. Het plaatje wordt vierkant
     bijgesneden vanuit het midden (een etiket is niet altijd vierkant). */
  function paintTile(tile, value) {
    var n = S.size;
    var col = (value - 1) % n;
    var row = Math.floor((value - 1) / n);
    tile.style.backgroundImage = cssUrl();
    tile.style.backgroundSize = (n * 100 * S.wide) + '% ' + (n * 100 * S.high) + '%';
    tile.style.backgroundPosition =
      ((col / n + (S.wide - 1) / 2) / (S.wide - 1 / n) * 100) + '% ' +
      ((row / n + (S.high - 1) / 2) / (S.high - 1 / n) * 100) + '%';
  }

  /* Zet elke tegel op zijn vakje en werk de omschrijving bij. */
  function placeTiles() {
    var n = S.size;
    for (var i = 0; i < S.cells.length; i++) {
      var value = S.cells[i];
      if (!value) { continue; }
      var tile = S.tiles[value];
      var col = i % n;
      var row = Math.floor(i / n);
      tile.style.transform = 'translate(' + (col * 100) + '%, ' + (row * 100) + '%)';
      tile.setAttribute('data-index', String(i));
      tile.setAttribute('aria-label', 'tegel ' + value + ', rij ' + (row + 1) + ', kolom ' + (col + 1));
    }
  }

  function showStats() {
    el.moves.textContent = String(S.moves);
  }

  function hint(text) { el.hint.textContent = text; }

  /* Het bord past altijd op het scherm: zo breed als kan, maar niet hoger
     dan de ruimte onder de balk. */
  function fitBoard() {
    if (el.play.classList.contains('u-hide')) { return; }
    var side = window.matchMedia && window.matchMedia('(orientation: landscape) and (max-height: 520px)').matches;
    var top = el.stage.getBoundingClientRect().top + (window.pageYOffset || 0);
    var below = side ? 8 : el.under.offsetHeight + 22;
    var room = Math.min(el.stage.clientWidth, window.innerHeight - top - below, 560);
    room = Math.max(room, Math.min(el.stage.clientWidth, 220));
    // Een veelvoud van het aantal vakjes (plus de rand): dan zijn er geen kiertjes.
    var size = Math.floor((room - 4) / S.size) * S.size + 4;
    el.board.style.maxWidth = 'none';
    el.board.style.width = size + 'px';
    el.board.style.height = size + 'px';
  }

  /* Zoek uit of het plaatje vierkant is; zo niet, dan snijden we het bij.
     Lukt het laden van een etiket niet, dan nemen we de ingebouwde plaat. */
  function measurePicture() {
    var token = S.token;
    var probe = new Image();
    probe.onload = function () {
      if (S.token !== token || !probe.naturalWidth || !probe.naturalHeight) { return; }
      var ratio = probe.naturalWidth / probe.naturalHeight;
      S.wide = Math.max(1, ratio);
      S.high = Math.max(1, 1 / ratio);
      paintAll();
    };
    probe.onerror = function () {
      if (S.token !== token || !S.img) { return; }
      S.img = '';
      S.beer = '';
      S.wide = 1;
      S.high = 1;
      paintAll();
    };
    probe.src = pictureUrl();
  }

  function paintAll() {
    for (var value in S.tiles) {
      if (Object.prototype.hasOwnProperty.call(S.tiles, value)) { paintTile(S.tiles[value], Number(value)); }
    }
    el.full.style.backgroundImage = cssUrl();
  }

  /* Bouw het bord op vanuit een stand van de server (nieuw spel, na herladen,
     of als browser en server uit de pas liepen). */
  function draw(state) {
    var hadFocus = el.board.contains(document.activeElement) ? document.activeElement.getAttribute('data-tile') : null;
    if (retryTimer) { window.clearTimeout(retryTimer); retryTimer = null; }
    S.size = state.size;
    S.cells = state.cells.slice();
    S.moves = state.moves;
    S.acked = state.moves;
    S.queue = [];
    S.inflight = null;
    S.waiting = false;
    S.finished = !!state.finished;
    if (S.img !== (state.img || '')) { S.wide = 1; S.high = 1; }
    S.img = state.img || '';
    S.beer = state.beer || '';
    S.tiles = {};

    JG.clear(el.board);
    el.board.className = 'sp-board sp-board--' + S.size + (numbersOn() ? '' : ' sp-board--plain') +
      (S.finished ? ' is-solved' : '');
    for (var value = 1; value < S.size * S.size; value++) {
      var tile = JG.el('button', 'sp-tile');
      tile.type = 'button';
      tile.setAttribute('data-tile', String(value));
      tile.appendChild(JG.el('span', 'sp-tile__num', String(value)));
      S.tiles[value] = tile;
      el.board.appendChild(tile);
    }
    el.full = JG.el('div', 'sp-board__full');
    el.board.appendChild(el.full);
    paintAll();
    placeTiles();
    measurePicture();
    showStats();
    clock.set(state.ms, !!state.running);
    if (S.finished) { hint('Opgelost!'); }
    else { hint('Tik op een tegel naast het lege vakje. De pijltjestoetsen werken ook.'); }
    if (hadFocus && S.tiles[hadFocus]) { S.tiles[hadFocus].focus(); }
  }

  // ---------------------------------------------------------------------
  // Schermen wisselen
  // ---------------------------------------------------------------------

  function showPlay() {
    el.start.classList.add('u-hide');
    el.play.classList.remove('u-hide');
    fitBoard();
  }

  function showStart(message) {
    el.play.classList.add('u-hide');
    el.start.classList.remove('u-hide');
    el.status.textContent = message || (online ? 'Kies een formaat om te beginnen.' : '');
    el.resume.classList.toggle('u-hide', !(S.token && !S.finished));
    setSizeButtons(online && !busyNew);
    window.scrollTo(0, 0);
  }

  function setSizeButtons(enabled) {
    var buttons = el.sizes.querySelectorAll('button');
    for (var i = 0; i < buttons.length; i++) { buttons[i].disabled = !enabled; }
  }

  // ---------------------------------------------------------------------
  // Spelen
  // ---------------------------------------------------------------------

  /* De speler tikt op het vakje met dit nummer (0 = linksboven). */
  function tap(index) {
    if (!S.token || S.finished || S.waiting) { return; }
    var moved = slide(index);
    if (!moved) { return; }
    if (S.moves === 0) { clock.set(0, true); }     // de server start zijn klok ook bij de eerste zet
    S.moves += moved;
    S.queue.push(index);
    placeTiles();
    showStats();
    if (isSolved(S.cells)) {
      S.waiting = true;
      el.board.classList.add('is-waiting');
      hint('Opgelost! Even controleren bij de server…');
    }
    pump();
  }

  /* Stuur het volgende groepje zetten, als er niets onderweg is. */
  function pump() {
    if (S.inflight || !S.queue.length) { return; }
    // De allereerste zet gaat alleen (daarmee start de klok van de server).
    var count = S.acked === 0 ? 1 : Math.min(MAX_BATCH, S.queue.length);
    S.inflight = S.queue.splice(0, count);
    send();
  }

  /* Verstuur het groepje dat onderweg is. Bij een haperende verbinding sturen
     we precies hetzelfde groepje opnieuw: de server telt het dan niet dubbel. */
  function send() {
    var token = S.token;
    retryTimer = null;
    call('move', { game: token, seq: S.acked, moves: S.inflight }, { retry: 2 }).then(function (data) {
      if (S.token !== token) { return; }
      S.inflight = null;
      S.acked = data.moves;
      JG.notice(null);
      if (data.finished) { finish(data); return; }
      if (!S.queue.length) {
        // Alles is bevestigd: neem de telling en de tijd van de server over.
        S.moves = data.moves;
        showStats();
        clock.set(data.ms, true);
      }
      pump();
    }, function (err) {
      if (S.token !== token) { return; }
      if (err.code === 'unknown_game') { gameGone(); return; }
      if (err.status === 409 && err.data && err.data.state) { resync(err.data.state); return; }
      if (err.status === 409 || err.status === 400) { reload(); return; }
      // Geen verbinding (of de server is even druk): zo nog een keer proberen.
      JG.notice(err.message + ' We proberen het zo opnieuw; je zetten blijven bewaard.', 'caution');
      retryTimer = window.setTimeout(send, RETRY_MS);
    });
  }

  /* Browser en server liepen uit de pas: de server heeft gelijk. */
  function resync(state) {
    if (state.finished) { reload(); return; }     // de uitslag ophalen
    draw(state);
    fitBoard();
    JG.notice('Het bord liep niet meer gelijk met de server en is ververst.', 'caution');
  }

  /* Vraag de stand opnieuw op bij de server. */
  function reload() {
    var token = S.token;
    call('state', { game: token }, { retry: 1 }).then(function (data) {
      if (S.token !== token) { return; }
      draw(data);
      showPlay();
      if (data.finished) { finish(data); }
    }, function (err) {
      if (S.token !== token) { return; }
      if (err.code === 'unknown_game') { gameGone(); }
      else { JG.notice(err.message); }
    });
  }

  function gameGone() {
    forget();
    showStart('Je vorige spel bestaat niet meer (te lang geleden). Kies een formaat voor een nieuw spel.');
  }

  function forget() {
    if (retryTimer) { window.clearTimeout(retryTimer); retryTimer = null; }
    S.token = null;
    S.queue = [];
    S.inflight = null;
    JG.remember(KEY_GAME, null);
  }

  /* De server zegt: opgelost. data bevat de echte zetten en tijd. */
  function finish(data) {
    S.finished = true;
    S.waiting = false;
    S.moves = data.moves;
    showStats();
    clock.set(data.ms, false);
    el.board.classList.remove('is-waiting');
    el.board.classList.add('is-solved');
    hint('Opgelost in ' + data.moves + ' zetten!');
    var size = String(S.size);
    var summary = 'Je loste de puzzel van ' + S.size + ' × ' + S.size + ' op in ' + data.moves +
      ' zetten en ' + JG.timeExact(data.ms) + '.';
    if (!data.can_save && !data.score_saved && data.rank) {
      summary += ' Deze uitslag komt niet op de ranglijst.';
    }
    JG.finish({
      spel: 'schuif',
      token: S.token,
      title: 'Proost, opgelost!',
      summary: summary,
      info: data,
      columns: KOLOMMEN,
      extra: S.beer ? JG.el('p', null, 'Het plaatje was het etiket van ' + S.beer + '.') : null,
      again: function () { newGame(size); }
    });
  }

  function newGame(size) {
    if (busyNew) { return; }
    busyNew = true;
    setSizeButtons(false);
    el.status.textContent = 'De puzzel wordt geschud…';
    call('new', { size: String(size) }).then(function (data) {
      busyNew = false;
      forget();
      JG.notice(null);
      S.token = data.game;
      JG.remember(KEY_GAME, data.game);
      draw(data);
      showPlay();
    }, function (err) {
      busyNew = false;
      setSizeButtons(online);
      el.status.textContent = '';
      if (err.code === 'network' || err.code === 'no_api') { JG.noServer(err); }
      else { JG.notice(err.message); }
    });
  }

  // ---------------------------------------------------------------------
  // Knoppen en vensters
  // ---------------------------------------------------------------------

  function numbersOn() { return JG.recall(KEY_NUMBERS) !== '0'; }

  function showPreview() {
    if (!previewDialog) {
      previewDialog = JG.dialog({ title: 'Zo hoort het plaatje' });
      previewDialog.picture = JG.el('div', 'sp-preview');
      previewDialog.picture.setAttribute('role', 'img');
      previewDialog.name = JG.el('p', 'sp-preview__name');
      previewDialog.body.appendChild(previewDialog.picture);
      previewDialog.body.appendChild(previewDialog.name);
      previewDialog.button('Sluiten', 'positive');
    }
    previewDialog.picture.style.backgroundImage = cssUrl();
    previewDialog.picture.setAttribute('aria-label', S.beer ? 'Het etiket van ' + S.beer : 'Een glas bier tussen hop en gerst');
    previewDialog.name.textContent = (S.beer ? 'Het etiket van ' + S.beer + '. ' : '') +
      'Tegel 1 hoort linksboven, het lege vakje rechtsonder.';
    previewDialog.open();
  }

  function showScores() {
    JG.scores.show({ spel: 'schuif', columns: KOLOMMEN, boards: BORDEN, current: String(S.size) });
  }

  /* Pijltjestoetsen: de tegel schuift in de richting van de pijl naar het
     lege vakje (pijl links = de tegel rechts van het gat schuift naar links). */
  function onKey(event) {
    if (JG.modal.current() || el.play.classList.contains('u-hide')) { return; }
    if (event.altKey || event.ctrlKey || event.metaKey) { return; }
    var tag = event.target && event.target.tagName;
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') { return; }
    var n = S.size;
    var gap = gapIndex();
    var index = -1;
    var key = event.key;
    if (key === 'ArrowLeft' || key === 'Left') { if (gap % n < n - 1) { index = gap + 1; } }
    else if (key === 'ArrowRight' || key === 'Right') { if (gap % n > 0) { index = gap - 1; } }
    else if (key === 'ArrowUp' || key === 'Up') { if (gap + n < n * n) { index = gap + n; } }
    else if (key === 'ArrowDown' || key === 'Down') { if (gap - n >= 0) { index = gap - n; } }
    else { return; }
    event.preventDefault();          // de pagina moet niet gaan schuiven
    if (index >= 0) { tap(index); }
  }

  function wire() {
    el.board.addEventListener('click', function (event) {
      var node = event.target;
      while (node && node !== el.board && !(node.classList && node.classList.contains('sp-tile'))) {
        node = node.parentNode;
      }
      if (node && node !== el.board) { tap(Number(node.getAttribute('data-index'))); }
    });
    el.sizes.addEventListener('click', function (event) {
      var node = event.target;
      while (node && node !== el.sizes && !(node.getAttribute && node.getAttribute('data-size'))) {
        node = node.parentNode;
      }
      if (node && node !== el.sizes && !node.disabled) { newGame(node.getAttribute('data-size')); }
    });
    JG.$('btn-new').addEventListener('click', function () { showStart(); });
    el.resume.addEventListener('click', function () { showPlay(); });
    el.retry.addEventListener('click', function () { boot(); });
    JG.$('btn-preview').addEventListener('click', showPreview);
    JG.$('btn-scores').addEventListener('click', showScores);
    JG.$('btn-scores-start').addEventListener('click', showScores);
    el.numbers.checked = numbersOn();
    el.numbers.addEventListener('change', function () {
      JG.remember(KEY_NUMBERS, el.numbers.checked ? '1' : '0');
      el.board.classList.toggle('sp-board--plain', !el.numbers.checked);
    });
    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', fitBoard);
    window.addEventListener('orientationchange', function () { window.setTimeout(fitBoard, 200); });
  }

  // ---------------------------------------------------------------------
  // Starten
  // ---------------------------------------------------------------------

  /* Kijk of de server er is en of er nog een spel loopt (na herladen). */
  function boot() {
    el.retry.classList.add('u-hide');
    el.status.textContent = 'Het spel wordt geladen…';
    call('info', null, { retry: 1 }).then(function () {
      online = true;
      JG.notice(null);
      var token = JG.recall(KEY_GAME);
      if (!token) { showStart(); return; }
      call('state', { game: token }, { retry: 1 }).then(function (data) {
        S.token = token;
        draw(data);
        showPlay();
        if (data.finished) { finish(data); }
      }, function (err) {
        if (err.code === 'unknown_game') { gameGone(); return; }
        showStart('Je vorige spel kon niet geladen worden. Je kunt een nieuw spel starten.');
        JG.notice(err.message);
      });
    }, function (err) {
      online = false;
      showStart('De server is nu niet bereikbaar.');
      el.retry.classList.remove('u-hide');
      JG.noServer(err);
    });
  }

  JG.ready(function () {
    el.start = JG.$('start');
    el.play = JG.$('play');
    el.status = JG.$('start-status');
    el.sizes = JG.$('sizes');
    el.resume = JG.$('btn-resume');
    el.retry = JG.$('btn-retry');
    el.stage = JG.$('stage');
    el.board = JG.$('board');
    el.under = el.play.querySelector('.sp-under');
    el.hint = JG.$('hint');
    el.moves = JG.$('stat-moves');
    el.numbers = JG.$('toggle-numbers');
    if (!JG.supported()) {
      el.status.textContent = 'Deze browser is te oud voor dit spel. Probeer een nieuwere browser.';
      return;
    }
    clock = JG.clock(JG.$('stat-time'));
    wire();
    boot();
  });
})();
