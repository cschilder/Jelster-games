/*
 * Jelster Memory - de kant van de browser.
 *
 * Belangrijk om te weten: dit script kent de kaarten NIET. Het tekent alleen
 * dichte kaarten en vraagt de server per tik "wat staat er op kaart N?".
 * Beurten tellen, de tijd meten en bepalen of iets een paar is gebeurt
 * allemaal op de server (site/_app/memory_game.py). Hier valt dus niets af te
 * kijken of aan te passen dat de uitslag verandert.
 *
 * Het gedeelde gereedschap (server aanroepen, vensters, ranglijst) staat in
 * kern.js en is hier bereikbaar als JG.
 */
(function () {
  'use strict';

  var SPEL = 'memory';
  var KEY_GAME = 'jelster.memory.spel';
  var KEY_PREFS = 'jelster.memory.voorkeur';
  var SHOW_MISMATCH_MS = 1400;   // zo lang blijven twee verschillende kaarten liggen
  var MIN_CARD_W = 58;           // kleiner dan dit is tekst niet meer te lezen
  var MIN_CARD_H = 64;

  var KIND_LABEL = { spreuk: 'Spreuk', bier: 'Bier', etiket: 'Etiket' };
  var MODE_LABEL = { spreuk: 'Spreuk bij spreuk', bier: 'Bier bij spreuk', etiket: 'Etiket bij spreuk' };
  var MODE_HELP = {
    spreuk: 'zoek twee keer dezelfde spreuk',
    bier: 'zoek bij elke spreuk het juiste bier (voor kenners)',
    etiket: 'zoek bij elke spreuk het juiste etiket'
  };
  var COLUMNS = [
    { key: 'moves', title: 'Beurten' },
    { key: 'ms', title: 'Tijd', format: function (ms) { return JG.timeExact(ms); } }
  ];

  var $ = JG.$;
  var make = JG.el;
  var call = JG.api.game(SPEL);

  var el = {};          // veelgebruikte elementen, gevuld in init()
  var cards = [];       // de <button>-elementen van het bord
  var game = emptyGame();
  var info = null;      // antwoord van ?action=info
  var busy = false;     // er is een verzoek onderweg
  var closeTimer = null;
  var clock = null;
  var layout = { cols: 0, key: '' };
  var generation = 0;   // telt op bij elk nieuw spel; oude antwoorden tellen dan niet meer

  function emptyGame() {
    return {
      token: null, mode: 'spreuk', pairs: 0, cards: 0,
      seq: 0, moves: 0, found: 0, finished: false,
      players: 1, turn: 0, points: [0], daily: null,
      faces: {},        // index -> {kind, text, img} van kaarten die nu open liggen
      matched: {},      // index -> true
      open: []          // open kaarten die (nog) geen paar zijn: 0, 1 of 2 stuks
    };
  }

  function readout(label, text) {
    el.readoutLabel.textContent = label;
    el.readoutText.textContent = text;
  }

  // ---------------------------------------------------------------------
  // Het bord tekenen
  // ---------------------------------------------------------------------

  function buildBoard() {
    JG.clear(el.board);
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
    el.board.classList.toggle('jg-board--mixed', game.mode !== 'spreuk');
    layout.cols = 0;
    layout.key = '';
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

  function faceLabel(face) {
    return face.kind === 'etiket' ? 'Etiket van ' + face.text : face.text;
  }

  function reveal(index, face) {
    var card = cards[index];
    if (!card) { return; }
    game.faces[index] = face;
    var text = card.querySelector('.jg-card__text');
    var old = card.querySelector('.jg-card__img');
    if (old) { old.parentNode.removeChild(old); }
    card.querySelector('.jg-card__kind').textContent = KIND_LABEL[face.kind] || '';
    card.classList.remove('jg-card--spreuk', 'jg-card--bier', 'jg-card--etiket');
    if (face.img) {
      // Een plaatje van het etiket. We laten alleen het stuk met de naam
      // zien (zie .jg-card__img in jelster.css): op het echte etiket staat
      // onderaan ook de spreuk, en dan zou er niets te raden zijn.
      var img = make('span', 'jg-card__img');
      img.setAttribute('role', 'img');
      img.setAttribute('aria-label', 'Etiket van ' + face.text);
      img.style.backgroundImage = 'url("' + JG.root() + 'static/img/etiketten/' + encodeURIComponent(face.img) + '")';
      text.textContent = '';
      text.parentNode.insertBefore(img, text);
      card.classList.add('jg-card--etiket');
    } else {
      text.textContent = face.text;
      card.classList.add('jg-card--' + (face.kind === 'bier' ? 'bier' : 'spreuk'));
    }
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
    // De inhoud pas weghalen als de kaart is teruggedraaid, en alleen als hij
    // in de tussentijd niet opnieuw is geopend. Daarna weet de pagina echt
    // niets meer van deze kaart.
    window.setTimeout(function () {
      if (cards[index] === card && !game.faces[index]) {
        var img = card.querySelector('.jg-card__img');
        if (img) { img.parentNode.removeChild(img); }
        card.querySelector('.jg-card__text').textContent = '';
        card.querySelector('.jg-card__text').style.fontSize = '';
        card.querySelector('.jg-card__kind').textContent = '';
        card.classList.remove('jg-card--spreuk', 'jg-card--bier', 'jg-card--etiket');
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
    var size = Math.max(10, Math.min(26, Math.floor(front.clientWidth * 0.2)));
    text.style.fontSize = size + 'px';
    var guard = 0;
    while (size > 9 && guard++ < 30 &&
           (text.scrollHeight > text.clientHeight + 1 || text.scrollWidth > text.clientWidth + 1)) {
      size -= 1;
      text.style.fontSize = size + 'px';
    }
    // Past het nog steeds niet? Dan eindigt de tekst op "…" in plaats van
    // halverwege een regel te worden afgesneden.
    var tooLong = text.scrollHeight > text.clientHeight + 1;
    text.style.webkitLineClamp = tooLong ? String(Math.max(1, Math.floor(text.clientHeight / (size * 1.16)))) : '';
  }

  function fitAll() {
    for (var i = 0; i < cards.length; i++) {
      if (game.faces[i]) { fitText(cards[i]); }
    }
  }

  /* Hoe groot worden de kaarten bij dit aantal kolommen? */
  function measure(count, cols, width, height, gap) {
    var rows = Math.ceil(count / cols);
    var w = (width - gap * (cols - 1)) / cols;
    var h = (height - gap * (rows - 1)) / rows;
    // Kaarten mogen iets breder of iets hoger zijn, maar geen strookjes.
    if (w / h > 1.5) { w = h * 1.5; }
    if (w / h < 0.72) { h = w / 0.72; }
    if (w > 240) { h = h * 240 / w; w = 240; }
    if (h > 240) { w = w * 240 / h; h = 240; }
    return { cols: cols, rows: rows, w: w, h: h };
  }

  /* Kies het aantal kolommen waarbij de kaarten zo groot mogelijk zijn en het
     bord liefst helemaal op het scherm past. Dat aantal blijft daarna vast
     zolang het scherm even breed blijft: tijdens het spelen mogen kaarten
     nooit van plek verwisselen. */
  function applyLayout() {
    var count = game.cards;
    if (!count) { return; }
    var wrap = el.boardWrap;
    var width = wrap.clientWidth;
    if (!width) { return; }
    var viewport = document.documentElement.clientHeight || window.innerHeight;
    var top = wrap.getBoundingClientRect().top + (window.pageYOffset || 0);
    var below = el.readout.offsetHeight + 16;
    var gap = width < 420 ? 6 : (width < 800 ? 8 : 10);
    var height = Math.max(MIN_CARD_H * 2 + gap, viewport - top - below);
    var key = width + 'x' + (window.innerWidth > window.innerHeight ? 'l' : 'p');
    var best = null;

    if (layout.cols && layout.key === key) {
      best = measure(count, layout.cols, width, height, gap);
    } else {
      for (var cols = 2; cols <= Math.min(count, 12); cols++) {
        if (cols * MIN_CARD_W + gap * (cols - 1) > width) { break; }
        var m = measure(count, cols, width, height, gap);
        m.score = Math.min(m.w, MIN_CARD_W * 3) * Math.min(m.h, MIN_CARD_H * 3);
        if (count % cols !== 0) { m.score *= 0.85; }     // liever een vol laatste rijtje
        if (!best || m.score > best.score) { best = m; }
      }
      if (!best) { best = measure(count, 2, width, height, gap); }
    }
    // Te klein om te lezen? Dan liever leesbare kaarten en de pagina laten
    // schuiven dan alles nog verder verkleinen.
    var cardW = Math.max(MIN_CARD_W, Math.floor(best.w));
    var cardH = Math.max(MIN_CARD_H, Math.floor(best.h));
    if (cardW * best.cols + gap * (best.cols - 1) > width) {
      cardW = Math.floor((width - gap * (best.cols - 1)) / best.cols);
    }
    layout.cols = best.cols;
    layout.key = key;
    el.board.style.gridTemplateColumns = 'repeat(' + best.cols + ', ' + cardW + 'px)';
    el.board.style.gridAutoRows = cardH + 'px';
    el.board.style.gap = gap + 'px';
    el.board.classList.toggle('jg-board--small', cardW < 72);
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
  // Stand
  // ---------------------------------------------------------------------

  function updateStats() {
    el.moves.textContent = String(game.moves);
    el.pairs.textContent = game.found + '/' + game.pairs;
    drawPlayers();
  }

  /* Samen spelen: wie is er aan de beurt en hoeveel paren heeft ieder? */
  function drawPlayers() {
    var many = game.players > 1;
    el.players.classList.toggle('u-hide', !many);
    if (!many) { return; }
    JG.clear(el.players);
    for (var i = 0; i < game.players; i++) {
      var active = i === game.turn && !game.finished;
      var chip = make('span', 'jg-player' + (active ? ' is-turn' : ''));
      chip.appendChild(make('span', 'jg-player__name', 'Speler ' + (i + 1)));
      chip.appendChild(make('span', 'jg-player__points', String(game.points[i] || 0)));
      if (active) { chip.setAttribute('aria-current', 'true'); }
      el.players.appendChild(chip);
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
      game.players = data.players || 1;
      game.daily = data.daily || null;
      buildBoard();
    }
    game.seq = data.seq;
    game.moves = data.moves;
    game.found = data.found;
    game.finished = !!data.finished;
    game.turn = data.turn || 0;
    game.points = data.points || [0];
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
    clock.set(data.elapsed_ms, data.started && !data.finished);
    updateStats();
    // De regel met spelers neemt ruimte in; reken het bord daarna opnieuw uit.
    if (rebuild && game.players > 1) { scheduleLayout(); }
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
      readout(KIND_LABEL[face.kind] || '', faceLabel(face));
      return;
    }
    if (busy) { return; }
    if (game.open.length === 2) { closeMismatch(); }
    busy = true;
    cards[index].classList.add('is-busy');
    sendFlip(index);
  }

  function sendFlip(index) {
    var mine = generation;
    var token = game.token;
    // Opnieuw proberen (retry) is veilig: de server herkent een dubbel
    // verzoek aan het volgnummer en telt het niet twee keer.
    call('flip', { game: token, index: index, seq: game.seq }, { retry: 2 }).then(function (data) {
      if (mine !== generation) { return; }
      done(index);
      JG.notice(null);
      applyFlip(data);
    }, function (err) {
      if (mine !== generation) { return; }
      done(index);
      if (err.status === 409 && err.data && err.data.state) {
        applyState(err.data.state, token);
      } else if (err.code === 'unknown_game') {
        forgetGame();
        JG.notice('Dit spel is verlopen. Start een nieuw spel.', 'caution');
        openNew();
      } else {
        JG.notice(err.message);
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
    game.turn = data.turn_next || 0;
    game.points = data.points || game.points;
    // De klok gelijkzetten met die van de server (die bepaalt de uitslag).
    if (!data.finished && typeof data.elapsed_ms === 'number') { clock.set(data.elapsed_ms, true); }
    reveal(index, data.face);

    if (data.turn === 1) {
      game.open = [index];
      readout(KIND_LABEL[data.face.kind] || '', faceLabel(data.face));
    } else {
      var first = data.first;
      var firstFace = game.faces[first];
      if (data.match) {
        markMatched(first);
        markMatched(index);
        game.open = [];
        readout(game.players > 1 ? 'Paar voor speler ' + (data.player + 1) + '!' : 'Paar gevonden!',
          pairText(firstFace, data.face));
      } else {
        game.open = [first, index];
        cards[first].classList.add('is-wrong');
        cards[index].classList.add('is-wrong');
        readout(game.players > 1 ? 'Geen paar: speler ' + (game.turn + 1) + ' is aan de beurt' : 'Geen paar',
          faceLabel(data.face));
        closeTimer = window.setTimeout(closeMismatch, SHOW_MISMATCH_MS);
      }
    }
    updateStats();
    if (data.finished) { finish(data); }
  }

  function pairText(a, b) {
    if (!a || !b || a.kind === b.kind) { return b ? b.text : ''; }
    var slogan = a.kind === 'spreuk' ? a : b;
    var beer = a.kind === 'spreuk' ? b : a;
    return beer.text + ': ' + slogan.text;
  }

  function finish(data) {
    game.finished = true;
    clock.set(data.elapsed_ms, false);
    updateStats();
    showWin(data);
  }

  function forgetGame() {
    JG.remember(KEY_GAME, null);
    generation += 1;
    busy = false;
    if (closeTimer) { window.clearTimeout(closeTimer); closeTimer = null; }
    game = emptyGame();
    clock.set(0, false);
    buildBoard();
    updateStats();
  }

  /* options: { mode, pairs, players } of { daily: true } */
  function startGame(options) {
    if (el.start.disabled) { return; }
    // Een nieuw spel gaat altijd voor: een antwoord dat nog onderweg is voor
    // het oude spel telt niet meer.
    generation += 1;
    var mine = generation;
    busy = true;
    el.start.disabled = true;
    el.daily.disabled = true;
    function ready() {
      el.start.disabled = false;
      el.daily.disabled = false;
      if (mine === generation) { busy = false; }
    }
    call('new', options).then(function (data) {
      ready();
      if (mine !== generation) { return; }
      JG.remember(KEY_GAME, data.game);
      if (!options.daily) { JG.remember(KEY_PREFS, JSON.stringify(options)); }
      JG.notice(null);
      JG.modal.close();
      applyState(data, data.game);
      readout(data.daily ? 'Bord van de dag' : 'Tip', tip(data));
      if (cards[0]) { cards[0].focus(); }
    }, function (err) {
      ready();
      JG.modal.close();
      JG.notice(err.message);
    });
  }

  function tip(data) {
    var text = data.mode === 'spreuk' ? 'Zoek twee keer dezelfde spreuk.'
      : (data.mode === 'etiket' ? 'Zoek bij elke spreuk het etiket dat erbij hoort.'
        : 'Zoek bij elke spreuk het bier dat erbij hoort.');
    if (data.players > 1) { text += ' Speler 1 begint. Wie een paar vindt, mag nog een keer.'; }
    return text;
  }

  // ---------------------------------------------------------------------
  // Nieuw spel kiezen
  // ---------------------------------------------------------------------

  function preferences() {
    var prefs = { mode: info.modes[0], pairs: info.default_pairs, players: 1 };
    try {
      var saved = JSON.parse(JG.recall(KEY_PREFS) || 'null');
      if (saved && info.pair_options[saved.mode]) { prefs.mode = saved.mode; }
      if (saved && typeof saved.pairs === 'number') { prefs.pairs = saved.pairs; }
      if (saved && saved.players >= 1 && saved.players <= info.max_players) { prefs.players = saved.players; }
    } catch (e) { /* standaardwaarden */ }
    return prefs;
  }

  function radio(name, value, checked, title, help) {
    var label = make('label', 'p-radio');
    var input = make('input', 'p-radio__input');
    input.type = 'radio';
    input.name = name;
    input.value = String(value);
    input.checked = !!checked;
    var id = 'keuze-' + name + '-' + value;
    input.setAttribute('aria-labelledby', id);
    var span = make('span', 'p-radio__label');
    span.id = id;
    if (help) {
      span.appendChild(make('strong', null, title));
      span.appendChild(document.createTextNode(' — ' + help));
    } else {
      span.textContent = title;
    }
    label.appendChild(input);
    label.appendChild(span);
    return label;
  }

  function chosen(name) {
    var nodes = el.formNew.querySelectorAll('input[name="' + name + '"]');
    for (var i = 0; i < nodes.length; i++) {
      if (nodes[i].checked) { return nodes[i].value; }
    }
    return null;
  }

  /* De bordformaten horen bij de gekozen spelvorm (bij "etiket" zijn er
     misschien minder plaatjes dan spreuken). */
  function fillSizes(wanted) {
    var options = info.pair_options[chosen('mode')] || [];
    if (options.indexOf(wanted) === -1) {
      wanted = options.indexOf(info.default_pairs) !== -1 ? info.default_pairs : options[0];
    }
    JG.clear(el.sizes);
    options.forEach(function (pairs) {
      el.sizes.appendChild(radio('pairs', pairs, pairs === wanted, (pairs * 2) + ' kaarten'));
    });
  }

  function fillChoices() {
    var prefs = preferences();
    JG.clear(el.modes);
    info.modes.forEach(function (mode) {
      el.modes.appendChild(radio('mode', mode, mode === prefs.mode, MODE_LABEL[mode], MODE_HELP[mode]));
    });
    fillSizes(prefs.pairs);
    JG.clear(el.playerOptions);
    for (var n = 1; n <= info.max_players; n++) {
      el.playerOptions.appendChild(radio('players', n, n === prefs.players, n === 1 ? 'Alleen' : n + ' spelers'));
    }
    if (info.daily) {
      el.dailyText.textContent = 'Vandaag speelt iedereen met dezelfde ' + info.daily.pairs +
        ' bieren (' + (info.daily.pairs * 2) + ' kaarten, ' + MODE_LABEL[info.daily.mode].toLowerCase() +
        '). De kaarten liggen bij elk spel anders. Wie is vandaag de beste?';
    }
    el.dailyBox.classList.toggle('u-hide', !info.daily);
  }

  function openNew() {
    if (info) { JG.modal.open(el.modalNew, el.start); }
  }

  // ---------------------------------------------------------------------
  // Ranglijst en uitslag
  // ---------------------------------------------------------------------

  function boardKey() {
    if (game.token && game.daily) { return 'dag-' + game.daily; }
    var source = game.token ? game : preferences();
    return source.mode + '-' + source.pairs;
  }

  function showScores() {
    if (!info) { return; }
    var boards = [];
    if (info.daily) { boards.push({ key: 'dag-' + info.daily.date, label: 'Bord van de dag (vandaag)' }); }
    info.modes.forEach(function (mode) {
      info.pair_options[mode].forEach(function (pairs) {
        boards.push({ key: mode + '-' + pairs, label: MODE_LABEL[mode] + ' · ' + (pairs * 2) + ' kaarten' });
      });
    });
    JG.scores.show({ spel: SPEL, columns: COLUMNS, boards: boards, current: boardKey() });
  }

  function showWin(data) {
    var summary;
    var title = 'Proost, alle paren gevonden!';
    if (game.players > 1) {
      var winners = data.winners || [];
      var names = winners.map(function (i) { return 'speler ' + (i + 1); });
      title = winners.length === 1 ? 'Speler ' + (winners[0] + 1) + ' wint!' : 'Gelijkspel!';
      summary = (winners.length === 1 ? 'Gewonnen met ' : 'Gelijk geëindigd (' + names.join(' en ') + ') met ') +
        (game.points[winners[0]] || 0) + ' van de ' + game.pairs + ' paren. Stand: ' +
        game.points.map(function (p, i) { return 'speler ' + (i + 1) + ' ' + p; }).join(', ') + '.';
    } else {
      summary = 'Je vond alle ' + game.pairs + ' paren in ' + game.moves +
        ' beurten en ' + JG.timeExact(data.elapsed_ms) + '.';
    }
    JG.finish({
      spel: SPEL, token: game.token, title: title, summary: summary,
      info: data, columns: COLUMNS, again: openNew
    });
  }

  // ---------------------------------------------------------------------
  // Start
  // ---------------------------------------------------------------------

  function resume() {
    var token = JG.recall(KEY_GAME);
    if (!token) { openNew(); return; }
    var mine = generation;
    call('state', { game: token }, { retry: 1 }).then(function (data) {
      if (mine !== generation) { return; }       // intussen is een nieuw spel gestart
      applyState(data, token);
      if (data.finished) {
        if (data.can_save) { showWin(data); }
        else { openNew(); }
      } else {
        readout('Verder spelen', 'Je vorige spel staat weer klaar.');
      }
    }, function (err) {
      if (mine !== generation) { return; }
      if (err.code === 'unknown_game') { JG.remember(KEY_GAME, null); }
      else { JG.notice(err.message); }
      openNew();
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

    el.newBtn.addEventListener('click', openNew);
    el.scoresBtn.addEventListener('click', showScores);
    el.formNew.addEventListener('change', function (event) {
      if (event.target.name === 'mode') { fillSizes(parseInt(chosen('pairs'), 10)); }
    });
    el.formNew.addEventListener('submit', function (event) {
      event.preventDefault();
      var mode = chosen('mode');
      var pairs = parseInt(chosen('pairs'), 10);
      var players = parseInt(chosen('players'), 10) || 1;
      if (mode && pairs) { startGame({ mode: mode, pairs: pairs, players: players }); }
    });
    el.daily.addEventListener('click', function () { startGame({ daily: true }); });

    window.addEventListener('resize', scheduleLayout);
    window.addEventListener('orientationchange', function () { window.setTimeout(scheduleLayout, 250); });
  }

  function init() {
    el = {
      board: $('board'), boardWrap: $('board-wrap'), boardEmpty: $('board-empty'),
      readout: $('readout'), readoutLabel: $('readout-label'), readoutText: $('readout-text'),
      moves: $('stat-moves'), pairs: $('stat-pairs'), time: $('stat-time'), players: $('players'),
      newBtn: $('btn-new'), scoresBtn: $('btn-scores'),
      modalNew: $('modal-new'), formNew: $('form-new'), start: $('btn-start'),
      modes: $('mode-options'), sizes: $('size-options'), playerOptions: $('player-options'),
      dailyBox: $('daily-box'), dailyText: $('daily-text'), daily: $('btn-daily')
    };
    clock = JG.clock(el.time);
    bind();
    updateStats();

    if (!JG.supported()) {
      el.boardEmpty.textContent = 'Deze browser is te oud voor dit spel. Probeer een recente versie van Chrome, Firefox, Safari of Edge.';
      return;
    }

    call('info', null, { retry: 1 }).then(function (data) {
      info = data;
      if (!info.modes || !info.modes.length) {
        el.boardEmpty.textContent = 'Er zijn nog niet genoeg spreuken ingevuld om te kunnen spelen.';
        return;
      }
      el.boardEmpty.textContent = 'Kies "Nieuw spel" om te beginnen.';
      fillChoices();
      resume();
    }, function (err) {
      el.boardEmpty.textContent = 'Het spel kan nu niet starten.';
      JG.noServer(err);
    });
  }

  JG.ready(init);
})();
