/*
 * Jelster Memory - de kant van de browser.
 *
 * Belangrijk om te weten: dit script kent de kaarten NIET. Het tekent alleen
 * dichte kaarten en vraagt de server per tik "wat staat er op kaart N?".
 * Beurten tellen, de tijd meten en bepalen of iets een paar is gebeurt
 * allemaal op de server (site/_app/memory_game.py). Hier valt dus niets af te
 * kijken of aan te passen dat de uitslag verandert.
 *
 * Geen bibliotheken, geen bouwstap: gewoon JavaScript dat elke browser snapt.
 */
(function () {
  'use strict';

  var KEY_GAME = 'jelster.memory.spel';
  var KEY_PREFS = 'jelster.memory.voorkeur';
  var KEY_NAME = 'jelster.memory.naam';
  var KEY_API = 'jelster.memory.api';
  var SHOW_MISMATCH_MS = 1400;   // zo lang blijven twee verschillende kaarten liggen
  var REQUEST_TIMEOUT_MS = 15000;

  var KIND_LABEL = { spreuk: 'Spreuk', bier: 'Bier' };
  var MODE_LABEL = { spreuk: 'Spreuk bij spreuk', bier: 'Bier bij spreuk' };

  var el = {};          // veelgebruikte elementen, gevuld in init()
  var cards = [];       // de <button>-elementen van het bord
  var game = emptyGame();
  var api = null;       // adres van de server (zie <meta name="jelster-api">)
  var info = null;      // antwoord van ?action=info
  var busy = false;     // er is een verzoek onderweg
  var closeTimer = null;
  var tickTimer = null;
  var layout = { cols: 0 };
  var lastFocus = null;
  var openModal = null;

  function emptyGame() {
    return {
      token: null, mode: 'spreuk', pairs: 0, cards: 0,
      seq: 0, moves: 0, found: 0, finished: false,
      faces: {},        // index -> {kind, text} van kaarten die nu open liggen
      matched: {},      // index -> true
      open: [],         // open kaarten die (nog) geen paar zijn: 0, 1 of 2 stuks
      timerBase: 0, timerStart: 0, timerRunning: false
    };
  }

  // ---------------------------------------------------------------------
  // Kleine hulpjes
  // ---------------------------------------------------------------------

  function $(id) { return document.getElementById(id); }

  function make(tag, className, text) {
    var node = document.createElement(tag);
    if (className) { node.className = className; }
    if (text !== undefined && text !== null) { node.textContent = text; }
    return node;
  }

  function clear(node) {
    while (node.firstChild) { node.removeChild(node.firstChild); }
  }

  function remember(key, value) {
    try {
      if (value === null) { window.localStorage.removeItem(key); }
      else { window.localStorage.setItem(key, value); }
    } catch (e) { /* privémodus: dan onthouden we het niet */ }
  }

  function recall(key) {
    try { return window.localStorage.getItem(key); } catch (e) { return null; }
  }

  function now() {
    return (window.performance && performance.now) ? performance.now() : Date.now();
  }

  function formatTime(ms) {
    var total = Math.max(0, Math.floor(ms / 1000));
    var minutes = Math.floor(total / 60);
    var seconds = total % 60;
    return minutes + ':' + (seconds < 10 ? '0' : '') + seconds;
  }

  function formatTimeExact(ms) {
    var tenths = Math.max(0, Math.round(ms / 100));
    var minutes = Math.floor(tenths / 600);
    var seconds = Math.floor((tenths % 600) / 10);
    return minutes + ':' + (seconds < 10 ? '0' : '') + seconds + ',' + (tenths % 10);
  }

  function formatDate(seconds) {
    if (!seconds) { return ''; }
    var d = new Date(seconds * 1000);
    return d.getDate() + '-' + (d.getMonth() + 1) + '-' + d.getFullYear();
  }

  // ---------------------------------------------------------------------
  // Praten met de server
  // ---------------------------------------------------------------------

  function fetchJson(url, body) {
    var options = { cache: 'no-store', credentials: 'same-origin' };
    var controller = null;
    var timer = null;
    if (body) {
      options.method = 'POST';
      options.headers = { 'Content-Type': 'application/json' };
      options.body = JSON.stringify(body);
    }
    if (window.AbortController) {
      controller = new AbortController();
      options.signal = controller.signal;
      timer = window.setTimeout(function () { controller.abort(); }, REQUEST_TIMEOUT_MS);
    }
    return window.fetch(url, options).then(function (response) {
      return response.text().then(function (text) {
        var data = null;
        if (timer) { window.clearTimeout(timer); }
        try { data = JSON.parse(text); } catch (e) { data = null; }
        if (!data || typeof data !== 'object') {
          throw problem('bad_response', 'De server gaf een onverwacht antwoord.', response.status);
        }
        if (!data.ok) {
          var err = problem(data.error || 'error', data.message || 'Er ging iets mis.', response.status);
          err.data = data;
          throw err;
        }
        return data;
      });
    }, function () {
      if (timer) { window.clearTimeout(timer); }
      throw problem('network', 'Geen verbinding met de server. Controleer je internet.', 0);
    });
  }

  function problem(code, message, status) {
    var err = new Error(message);
    err.code = code;
    err.status = status;
    return err;
  }

  function call(action, body, query) {
    return fetchJson(api + '?action=' + action + (query ? '&' + query : ''), body);
  }

  /* Zoek uit op welk adres de server bereikbaar is. Op Strato kan dat de map
     "api" zijn of de map "cgi-bin"; we proberen ze op volgorde. */
  function findApi() {
    var meta = document.querySelector('meta[name="jelster-api"]');
    var list = (meta ? meta.getAttribute('content') : '').split(/\s+/).filter(Boolean);
    var cached = null;
    try { cached = window.sessionStorage.getItem(KEY_API); } catch (e) { cached = null; }
    if (cached && list.indexOf(cached) > 0) {
      list.splice(list.indexOf(cached), 1);
      list.unshift(cached);
    }
    var index = 0;
    function next() {
      if (index >= list.length) {
        return Promise.reject(problem('no_api', 'Het spel kan de server niet bereiken.', 0));
      }
      var candidate = list[index++];
      return fetchJson(candidate + '?action=info').then(function (data) {
        api = candidate;
        try { window.sessionStorage.setItem(KEY_API, candidate); } catch (e) { /* niet erg */ }
        return data;
      }, next);
    }
    return next();
  }

  // ---------------------------------------------------------------------
  // Meldingen
  // ---------------------------------------------------------------------

  function notice(message, kind, linkText, linkHref) {
    clear(el.notice);
    if (!message) {
      el.notice.classList.add('u-hide');
      return;
    }
    var box = make('div', 'p-notification--' + (kind || 'negative'));
    var content = make('div', 'p-notification__content');
    var text = make('p', 'p-notification__message', message);
    if (linkText) {
      text.appendChild(document.createTextNode(' '));
      var link = make('a', null, linkText);
      link.href = linkHref;
      text.appendChild(link);
    }
    content.appendChild(text);
    box.appendChild(content);
    var close = make('button', 'p-notification__close', 'Melding sluiten');
    close.type = 'button';
    close.addEventListener('click', function () { notice(null); });
    box.appendChild(close);
    el.notice.appendChild(box);
    el.notice.classList.remove('u-hide');
    scheduleLayout();
  }

  function readout(label, text) {
    el.readoutLabel.textContent = label;
    el.readoutText.textContent = text;
  }

  // ---------------------------------------------------------------------
  // Het bord tekenen
  // ---------------------------------------------------------------------

  function buildBoard() {
    clear(el.board);
    cards = [];
    for (var i = 0; i < game.cards; i++) {
      var card = make('button', 'jg-card');
      card.type = 'button';
      card.setAttribute('data-index', String(i));
      var inner = make('span', 'jg-card__inner');
      var back = make('span', 'jg-card__back');
      back.setAttribute('aria-hidden', 'true');
      var front = make('span', 'jg-card__front');
      front.appendChild(make('span', 'jg-card__kind'));
      front.appendChild(make('span', 'jg-card__text'));
      inner.appendChild(back);
      inner.appendChild(front);
      card.appendChild(inner);
      el.board.appendChild(card);
      cards.push(card);
      describe(i);
    }
    el.boardEmpty.classList.toggle('u-hide', game.cards > 0);
    el.board.classList.toggle('jg-board--bier', game.mode === 'bier');
    layout.cols = 0;
    applyLayout();
  }

  function describe(index) {
    var card = cards[index];
    var face = game.faces[index];
    var label = 'Kaart ' + (index + 1) + ' van ' + game.cards;
    if (game.matched[index] && face) { label += ', gevonden: ' + face.text; }
    else if (face) { label += ', open: ' + face.text; }
    else { label += ', dicht'; }
    card.setAttribute('aria-label', label);
  }

  function reveal(index, face) {
    var card = cards[index];
    if (!card) { return; }
    game.faces[index] = face;
    card.querySelector('.jg-card__kind').textContent = KIND_LABEL[face.kind] || '';
    card.querySelector('.jg-card__text').textContent = face.text;
    card.classList.remove('jg-card--spreuk', 'jg-card--bier');
    card.classList.add('jg-card--' + (face.kind === 'bier' ? 'bier' : 'spreuk'));
    card.classList.add('is-open');
    fitText(card);
    describe(index);
  }

  function hide(index) {
    var card = cards[index];
    if (!card) { return; }
    delete game.faces[index];
    card.classList.remove('is-open', 'is-wrong');
    describe(index);
    // De tekst pas weghalen als de kaart is teruggedraaid, en alleen als hij
    // in de tussentijd niet opnieuw is geopend.
    window.setTimeout(function () {
      if (cards[index] === card && !game.faces[index]) {
        card.querySelector('.jg-card__text').textContent = '';
        card.querySelector('.jg-card__kind').textContent = '';
      }
    }, 450);
  }

  function markMatched(index) {
    game.matched[index] = true;
    cards[index].classList.remove('is-wrong');
    cards[index].classList.add('is-matched');
    describe(index);
  }

  /* Maak de letters zo groot als op de kaart past. */
  function fitText(card) {
    var front = card.querySelector('.jg-card__front');
    var text = card.querySelector('.jg-card__text');
    if (!text.textContent || !front.clientWidth) { return; }
    var size = Math.max(9, Math.min(26, Math.floor(front.clientWidth * 0.2)));
    text.style.fontSize = size + 'px';
    var guard = 0;
    while (size > 7 && guard++ < 30 &&
           (text.scrollHeight > text.clientHeight + 1 || text.scrollWidth > text.clientWidth + 1)) {
      size -= 1;
      text.style.fontSize = size + 'px';
    }
  }

  function fitAll() {
    for (var i = 0; i < cards.length; i++) {
      if (game.faces[i]) { fitText(cards[i]); }
    }
  }

  /* Kies het aantal kolommen waarbij de kaarten zo groot mogelijk zijn en het
     hele bord op het scherm past (telefoon staand, tablet liggend, ...). */
  function applyLayout() {
    var count = game.cards;
    if (!count) { return; }
    var wrap = el.boardWrap;
    var width = wrap.clientWidth;
    var top = wrap.getBoundingClientRect().top + (window.pageYOffset || 0);
    var viewport = window.innerHeight || document.documentElement.clientHeight;
    var below = el.readout.offsetHeight + 20;
    var height = Math.max(220, viewport - top - below);
    var gap = width < 420 ? 6 : (width < 800 ? 8 : 10);
    var best = null;
    for (var cols = 2; cols <= Math.min(count, 9); cols++) {
      if (count % cols !== 0) { continue; }
      var rows = count / cols;
      var w = (width - gap * (cols - 1)) / cols;
      var h = (height - gap * (rows - 1)) / rows;
      // Kaarten mogen iets breder of iets hoger zijn, maar geen strookjes.
      if (w / h > 1.5) { w = h * 1.5; }
      if (w / h < 0.72) { h = w / 0.72; }
      if (w > 240) { h = h * 240 / w; w = 240; }
      if (h > 240) { w = w * 240 / h; h = 240; }
      var score = w * h;
      if (!best || score > best.score) { best = { cols: cols, w: w, h: h, score: score }; }
    }
    if (!best) { best = { cols: Math.ceil(Math.sqrt(count)), w: 80, h: 80 }; }
    var cardW = Math.max(44, Math.floor(best.w));
    var cardH = Math.max(52, Math.floor(best.h));
    layout.cols = best.cols;
    el.board.style.gridTemplateColumns = 'repeat(' + best.cols + ', ' + cardW + 'px)';
    el.board.style.gridAutoRows = cardH + 'px';
    el.board.style.gap = gap + 'px';
    fitAll();
  }

  var layoutQueued = false;
  function scheduleLayout() {
    if (layoutQueued) { return; }
    layoutQueued = true;
    var run = function () { layoutQueued = false; applyLayout(); };
    if (window.requestAnimationFrame) { window.requestAnimationFrame(run); }
    else { window.setTimeout(run, 16); }
  }

  // ---------------------------------------------------------------------
  // Stand en klok
  // ---------------------------------------------------------------------

  function elapsed() {
    return game.timerRunning ? game.timerBase + (now() - game.timerStart) : game.timerBase;
  }

  function updateStats() {
    el.moves.textContent = String(game.moves);
    el.pairs.textContent = game.found + '/' + game.pairs;
    el.time.textContent = formatTime(elapsed());
  }

  function syncTimer(elapsedMs, running) {
    game.timerBase = elapsedMs || 0;
    game.timerStart = now();
    game.timerRunning = !!running;
    if (tickTimer) { window.clearInterval(tickTimer); tickTimer = null; }
    if (game.timerRunning) {
      tickTimer = window.setInterval(function () {
        el.time.textContent = formatTime(elapsed());
      }, 500);
    }
  }

  /* Zet het hele bord gelijk aan wat de server zegt (nieuw spel, pagina
     herladen, of als browser en server uit de pas liepen). */
  function applyState(data, token) {
    if (closeTimer) { window.clearTimeout(closeTimer); closeTimer = null; }
    var rebuild = token !== game.token || data.cards !== game.cards || data.mode !== game.mode;
    if (rebuild) {
      game = emptyGame();
      game.token = token;
      game.mode = data.mode;
      game.pairs = data.pairs;
      game.cards = data.cards;
      buildBoard();
    }
    game.seq = data.seq;
    game.moves = data.moves;
    game.found = data.found;
    game.finished = !!data.finished;
    var shown = {};
    var open = [];
    (data.visible || []).forEach(function (item) {
      shown[item.index] = true;
      reveal(item.index, item.face);
      if (item.matched) { markMatched(item.index); }
      else { open.push(item.index); }
    });
    for (var i = 0; i < game.cards; i++) {
      if (!shown[i] && (game.faces[i] || game.matched[i])) {
        delete game.matched[i];
        cards[i].classList.remove('is-matched');
        hide(i);
      }
    }
    game.open = open;
    syncTimer(data.elapsed_ms, data.started && !data.finished);
    updateStats();
  }

  // ---------------------------------------------------------------------
  // Spelen
  // ---------------------------------------------------------------------

  function closeMismatch() {
    if (closeTimer) { window.clearTimeout(closeTimer); closeTimer = null; }
    if (game.open.length === 2) {
      game.open.forEach(hide);
      game.open = [];
    }
  }

  function onCard(index) {
    if (!game.token || game.finished) { return; }
    var face = game.faces[index];
    if (game.matched[index] || (face && game.open.length === 1 && game.open[0] === index)) {
      // Al open: lees de tekst nog eens groot voor onderaan.
      readout(KIND_LABEL[face.kind] || '', face.text);
      return;
    }
    if (busy) { return; }
    if (game.open.length === 2) { closeMismatch(); }
    busy = true;
    cards[index].classList.add('is-busy');
    sendFlip(index, 0);
  }

  function sendFlip(index, attempt) {
    var token = game.token;
    call('flip', { game: token, index: index, seq: game.seq }).then(function (data) {
      if (token !== game.token) { return; }
      done(index);
      notice(null);
      applyFlip(data);
    }, function (err) {
      if (token !== game.token) { return; }
      if (err.code === 'network' && attempt < 2) {
        // Opnieuw proberen is veilig: de server herkent een dubbel verzoek
        // aan het volgnummer en telt het niet twee keer.
        window.setTimeout(function () { sendFlip(index, attempt + 1); }, 700 * (attempt + 1));
        return;
      }
      done(index);
      if (err.status === 409 && err.data && err.data.state) {
        applyState(err.data.state, token);
      } else if (err.code === 'unknown_game') {
        forgetGame();
        notice('Dit spel is verlopen. Start een nieuw spel.', 'caution');
        showModal(el.modalNew);
      } else {
        notice(err.message);
      }
    });
  }

  function done(index) {
    busy = false;
    if (cards[index]) { cards[index].classList.remove('is-busy'); }
  }

  function applyFlip(data) {
    var index = data.index;
    game.seq = data.seq;
    game.moves = data.moves;
    game.found = data.found;
    if (!game.timerRunning && !data.finished) { syncTimer(game.timerBase, true); }
    reveal(index, data.face);

    if (data.turn === 1) {
      game.open = [index];
      readout(KIND_LABEL[data.face.kind] || '', data.face.text);
    } else {
      var first = data.first;
      var firstFace = game.faces[first];
      if (data.match) {
        markMatched(first);
        markMatched(index);
        game.open = [];
        readout('Paar gevonden!', pairText(firstFace, data.face));
      } else {
        game.open = [first, index];
        cards[first].classList.add('is-wrong');
        cards[index].classList.add('is-wrong');
        readout('Geen paar', data.face.text);
        closeTimer = window.setTimeout(closeMismatch, SHOW_MISMATCH_MS);
      }
    }
    updateStats();
    if (data.finished) { finish(data); }
  }

  function pairText(a, b) {
    if (!a || !b || a.kind === b.kind) { return b ? b.text : ''; }
    var beer = a.kind === 'bier' ? a : b;
    var slogan = a.kind === 'bier' ? b : a;
    return beer.text + ': ' + slogan.text;
  }

  function finish(data) {
    game.finished = true;
    syncTimer(data.elapsed_ms, false);
    updateStats();
    showWin(data);
  }

  function forgetGame() {
    remember(KEY_GAME, null);
    if (closeTimer) { window.clearTimeout(closeTimer); closeTimer = null; }
    game = emptyGame();
    syncTimer(0, false);
    buildBoard();
    updateStats();
  }

  function startGame(mode, pairs) {
    if (busy) { return; }
    busy = true;
    el.start.disabled = true;
    call('new', { mode: mode, pairs: pairs }).then(function (data) {
      busy = false;
      el.start.disabled = false;
      remember(KEY_GAME, data.game);
      remember(KEY_PREFS, JSON.stringify({ mode: mode, pairs: pairs }));
      notice(null);
      hideModal();
      applyState(data, data.game);
      readout('Tip', mode === 'bier'
        ? 'Zoek bij elke spreuk het bier dat erbij hoort.'
        : 'Zoek twee keer dezelfde spreuk.');
      if (cards[0]) { cards[0].focus(); }
    }, function (err) {
      busy = false;
      el.start.disabled = false;
      hideModal();
      notice(err.message);
    });
  }

  // ---------------------------------------------------------------------
  // Vensters (Vanilla "p-modal": het framework levert alleen de opmaak,
  // openen en sluiten doen we hier zelf)
  // ---------------------------------------------------------------------

  function focusable(modal) {
    var nodes = modal.querySelectorAll('button, [href], input, select, textarea');
    var list = [];
    for (var i = 0; i < nodes.length; i++) {
      if (!nodes[i].disabled && nodes[i].offsetParent !== null) { list.push(nodes[i]); }
    }
    return list;
  }

  function showModal(modal, focusTarget) {
    if (openModal && openModal !== modal) { openModal.classList.add('u-hide'); }
    else if (!openModal) { lastFocus = document.activeElement; }
    openModal = modal;
    modal.classList.remove('u-hide');
    document.body.classList.add('jg-has-modal');
    var target = focusTarget || focusable(modal)[1] || focusable(modal)[0];
    if (target) { target.focus(); }
  }

  function hideModal() {
    if (!openModal) { return; }
    openModal.classList.add('u-hide');
    openModal = null;
    document.body.classList.remove('jg-has-modal');
    if (lastFocus && lastFocus.focus && document.body.contains(lastFocus)) { lastFocus.focus(); }
    lastFocus = null;
  }

  function onKeydown(event) {
    if (!openModal) { return; }
    if (event.key === 'Escape' || event.key === 'Esc') {
      event.preventDefault();
      hideModal();
      return;
    }
    if (event.key === 'Tab') {
      var items = focusable(openModal);
      if (!items.length) { return; }
      var first = items[0];
      var last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      } else if (!openModal.contains(document.activeElement)) {
        event.preventDefault();
        first.focus();
      }
    }
  }

  // ---------------------------------------------------------------------
  // Nieuw spel kiezen
  // ---------------------------------------------------------------------

  function preferences() {
    var prefs = { mode: 'spreuk', pairs: info ? info.default_pairs : 8 };
    try {
      var saved = JSON.parse(recall(KEY_PREFS) || 'null');
      if (saved && MODE_LABEL[saved.mode]) { prefs.mode = saved.mode; }
      if (saved && typeof saved.pairs === 'number') { prefs.pairs = saved.pairs; }
    } catch (e) { /* standaardwaarden */ }
    var options = info ? info.pair_options : [];
    if (options.indexOf(prefs.pairs) === -1) {
      prefs.pairs = options.indexOf(info.default_pairs) !== -1 ? info.default_pairs : options[0];
    }
    return prefs;
  }

  function fillChoices() {
    var prefs = preferences();
    clear(el.sizes);
    clear(el.scoresPairs);
    info.pair_options.forEach(function (pairs) {
      var label = make('label', 'p-radio jg-size');
      var input = make('input', 'p-radio__input');
      input.type = 'radio';
      input.name = 'pairs';
      input.value = String(pairs);
      input.checked = pairs === prefs.pairs;
      var id = 'size-' + pairs;
      input.setAttribute('aria-labelledby', id);
      var span = make('span', 'p-radio__label', (pairs * 2) + ' kaarten');
      span.id = id;
      label.appendChild(input);
      label.appendChild(span);
      el.sizes.appendChild(label);

      var option = make('option', null, (pairs * 2) + ' kaarten');
      option.value = String(pairs);
      el.scoresPairs.appendChild(option);
    });
    var radios = el.formNew.querySelectorAll('input[name="mode"]');
    for (var i = 0; i < radios.length; i++) { radios[i].checked = radios[i].value === prefs.mode; }
  }

  function chosen(form, name) {
    var nodes = form.querySelectorAll('input[name="' + name + '"]');
    for (var i = 0; i < nodes.length; i++) {
      if (nodes[i].checked) { return nodes[i].value; }
    }
    return null;
  }

  // ---------------------------------------------------------------------
  // Ranglijst
  // ---------------------------------------------------------------------

  function scoreTable(scores, highlightRank) {
    if (!scores || !scores.length) {
      return make('p', 'jg-scores__empty', 'Nog geen scores op dit bord. Wees de eerste!');
    }
    var table = make('table', 'jg-scores');
    var head = make('thead');
    var headRow = make('tr');
    ['#', 'Naam', 'Beurten', 'Tijd', 'Datum'].forEach(function (title, column) {
      var th = make('th', column === 1 ? null : (column === 4 ? 'jg-scores__num jg-scores__date' : 'jg-scores__num'), title);
      th.scope = 'col';
      headRow.appendChild(th);
    });
    head.appendChild(headRow);
    table.appendChild(head);
    var body = make('tbody');
    scores.forEach(function (score, i) {
      var row = make('tr', highlightRank === i + 1 ? 'is-you' : null);
      row.appendChild(make('td', 'jg-scores__num', String(i + 1)));
      row.appendChild(make('td', 'jg-scores__name', score.name));   // textContent: veilig
      row.appendChild(make('td', 'jg-scores__num', String(score.moves)));
      row.appendChild(make('td', 'jg-scores__num', formatTimeExact(score.ms)));
      row.appendChild(make('td', 'jg-scores__num jg-scores__date', formatDate(score.at)));
      body.appendChild(row);
    });
    table.appendChild(body);
    return table;
  }

  function loadScores() {
    var mode = el.scoresMode.value;
    var pairs = el.scoresPairs.value;
    clear(el.scoresList);
    el.scoresList.appendChild(make('p', 'jg-scores__empty', 'Ranglijst laden…'));
    call('scores', null, 'mode=' + encodeURIComponent(mode) + '&pairs=' + encodeURIComponent(pairs))
      .then(function (data) {
        clear(el.scoresList);
        el.scoresList.appendChild(scoreTable(data.scores));
      }, function (err) {
        clear(el.scoresList);
        el.scoresList.appendChild(make('p', 'jg-scores__empty', err.message));
      });
  }

  function showScores() {
    if (!info) { return; }
    el.scoresMode.value = game.token ? game.mode : preferences().mode;
    el.scoresPairs.value = String(game.token ? game.pairs : preferences().pairs);
    showModal(el.modalScores, el.scoresMode);
    loadScores();
  }

  // ---------------------------------------------------------------------
  // Gewonnen
  // ---------------------------------------------------------------------

  function showWin(data) {
    el.winSummary.textContent = 'Je vond alle ' + game.pairs + ' paren in ' + game.moves +
      ' beurten en ' + formatTimeExact(data.elapsed_ms) + '.';
    clear(el.winScores);
    el.winNote.classList.add('u-hide');
    el.formScore.classList.add('u-hide');
    el.save.disabled = false;
    if (data.can_save) {
      el.winNote.textContent = data.top
        ? 'Dat is goed voor plaats ' + data.rank + ' op de ranglijst van dit bord.'
        : 'Je staat nu op plaats ' + data.rank + ' van dit bord.';
      el.winNote.classList.remove('u-hide');
      el.scoreName.value = recall(KEY_NAME) || '';
      el.formScore.classList.remove('u-hide');
      showModal(el.modalWin, el.scoreName);
    } else {
      if (data.score_saved) {
        el.winNote.textContent = 'Je score staat op de ranglijst.';
        el.winNote.classList.remove('u-hide');
      }
      showModal(el.modalWin, el.again);
    }
  }

  function saveScore(event) {
    event.preventDefault();
    var name = el.scoreName.value.replace(/\s+/g, ' ').trim();
    if (!name || !game.token) { el.scoreName.focus(); return; }
    el.save.disabled = true;
    call('score', { game: game.token, name: name }).then(function (data) {
      remember(KEY_NAME, name);
      el.formScore.classList.add('u-hide');
      el.winNote.textContent = data.rank
        ? 'Opgeslagen! Je staat op plaats ' + data.rank + '.'
        : 'Opgeslagen!';
      el.winNote.classList.remove('u-hide');
      clear(el.winScores);
      el.winScores.appendChild(scoreTable(data.scores, data.rank));
      el.again.focus();
    }, function (err) {
      el.save.disabled = false;
      el.winNote.textContent = err.message;
      el.winNote.classList.remove('u-hide');
      if (err.code === 'already_saved' || err.code === 'implausible') {
        el.formScore.classList.add('u-hide');
      }
    });
  }

  // ---------------------------------------------------------------------
  // Start
  // ---------------------------------------------------------------------

  function resume() {
    var token = recall(KEY_GAME);
    if (!token) {
      showModal(el.modalNew);
      return;
    }
    call('state', { game: token }).then(function (data) {
      applyState(data, token);
      if (data.finished) {
        if (data.can_save) { showWin(data); }
        else { showModal(el.modalNew); }
      } else {
        readout('Verder spelen', 'Je vorige spel staat weer klaar.');
      }
    }, function (err) {
      if (err.code === 'unknown_game') { remember(KEY_GAME, null); }
      else { notice(err.message); }
      showModal(el.modalNew);
    });
  }

  function bind() {
    el.board.addEventListener('click', function (event) {
      var node = event.target;
      while (node && node !== el.board && !(node.getAttribute && node.getAttribute('data-index'))) {
        node = node.parentNode;
      }
      if (node && node !== el.board) { onCard(parseInt(node.getAttribute('data-index'), 10)); }
    });

    // Met de pijltjestoetsen over het bord lopen.
    el.board.addEventListener('keydown', function (event) {
      var index = cards.indexOf(document.activeElement);
      if (index === -1 || !layout.cols) { return; }
      var step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -layout.cols, ArrowDown: layout.cols }[event.key];
      if (!step) { return; }
      var target = index + step;
      if (target >= 0 && target < cards.length) {
        event.preventDefault();
        cards[target].focus();
      }
    });

    el.newBtn.addEventListener('click', function () {
      if (info) { showModal(el.modalNew); }
    });
    el.scoresBtn.addEventListener('click', showScores);
    el.again.addEventListener('click', function () { showModal(el.modalNew); });

    el.formNew.addEventListener('submit', function (event) {
      event.preventDefault();
      var mode = chosen(el.formNew, 'mode');
      var pairs = parseInt(chosen(el.formNew, 'pairs'), 10);
      if (mode && pairs) { startGame(mode, pairs); }
    });
    el.formScore.addEventListener('submit', saveScore);
    el.formScores.addEventListener('submit', function (event) { event.preventDefault(); });
    el.scoresMode.addEventListener('change', loadScores);
    el.scoresPairs.addEventListener('change', loadScores);

    document.addEventListener('keydown', onKeydown);
    document.addEventListener('click', function (event) {
      var target = event.target;
      if (!openModal) { return; }
      if (target === openModal || (target.hasAttribute && target.hasAttribute('data-close'))) {
        hideModal();
      }
    });

    window.addEventListener('resize', scheduleLayout);
    window.addEventListener('orientationchange', function () { window.setTimeout(scheduleLayout, 250); });

    var menuButton = document.querySelector('.js-menu-button');
    var navigation = $('navigation');
    if (menuButton && navigation) {
      menuButton.addEventListener('click', function () {
        var open = navigation.classList.toggle('has-menu-open');
        menuButton.setAttribute('aria-expanded', open ? 'true' : 'false');
        menuButton.textContent = open ? 'Sluit menu' : 'Menu';
        scheduleLayout();
      });
    }
  }

  function init() {
    el = {
      board: $('board'), boardWrap: $('board-wrap'), boardEmpty: $('board-empty'),
      notice: $('notice'), readout: $('readout'),
      readoutLabel: $('readout-label'), readoutText: $('readout-text'),
      moves: $('stat-moves'), pairs: $('stat-pairs'), time: $('stat-time'),
      newBtn: $('btn-new'), scoresBtn: $('btn-scores'),
      modalNew: $('modal-new'), formNew: $('form-new'), sizes: $('size-options'), start: $('btn-start'),
      modalWin: $('modal-win'), winSummary: $('win-summary'), winNote: $('win-note'),
      winScores: $('win-scores'), formScore: $('form-score'), scoreName: $('score-name'),
      save: $('btn-save'), again: $('btn-again'),
      modalScores: $('modal-scores'), formScores: $('form-scores'),
      scoresMode: $('scores-mode'), scoresPairs: $('scores-pairs'), scoresList: $('scores-list')
    };
    bind();
    updateStats();

    if (!window.fetch || !window.Promise) {
      el.boardEmpty.textContent = 'Deze browser is te oud voor dit spel. Probeer een recente versie van Chrome, Firefox, Safari of Edge.';
      return;
    }

    findApi().then(function (data) {
      info = data;
      if (!info.pair_options || !info.pair_options.length) {
        el.boardEmpty.textContent = 'Er zijn nog niet genoeg spreuken ingevuld om te kunnen spelen.';
        return;
      }
      el.scoreName.maxLength = info.name_max || 20;
      el.boardEmpty.textContent = 'Kies "Nieuw spel" om te beginnen.';
      fillChoices();
      resume();
    }, function () {
      el.boardEmpty.textContent = 'Het spel kan nu niet starten.';
      notice('Het spel kan de server niet bereiken. Probeer het later opnieuw.', 'negative',
        'Beheerder? Open de installatiecontrole.', '../check.html');
    });
  }

  if (document.readyState === 'loading') { document.addEventListener('DOMContentLoaded', init); }
  else { init(); }
})();
