/*
 * Raad het bier - de browserkant.
 *
 * De server kiest een geheim bier en geeft hints. Dit script laat alleen
 * zien wat de server stuurt en geeft door wat de speler doet. De naam van
 * het bier komt pas binnen als de ronde afgelopen is; punten en tijd telt
 * de server. Hier valt dus niets af te kijken.
 *
 * Gedeeld gereedschap (window.JG) staat in kern.js; uitleg in docs/SPEL_MAKEN.md
 */
(function () {
  'use strict';

  var call = JG.api.game('raad');
  var KEY_GAME = 'jelster.raad.spel';       // kaartje onthouden voor na herladen
  var BOARDS = [{ key: 'raad-5', label: 'Raad het bier, 5 rondes' }];
  var COLUMNS = [
    { key: 'points', title: 'Punten' },
    { key: 'ms', title: 'Tijd', format: function (ms) { return JG.timeExact(ms); } }
  ];

  var names = [];        // alle biernamen (van de server, actie "info")
  var token = null;      // het kaartje van het lopende spel
  var state = null;      // de stand zoals de server hem stuurde
  var busy = false;      // er is een verzoek onderweg: even geen tweede zet
  var lastAnswer = 0;    // wanneer het laatste antwoord van de server binnenkwam
  var DOUBLE_TAP_MS = 400;   // een tweede tik binnen deze tijd is een dubbeltik
  var selected = null;   // het bier dat de speler heeft aangetikt
  var drawnHints = '';   // van welk spel en welke ronde de hints op het scherm staan
  var clock = null;
  var confirmDialog = null;
  var ui = {};

  // ---------------------------------------------------------------------
  // Kleine hulpjes
  // ---------------------------------------------------------------------

  function show(node, visible) { node.classList.toggle('u-hide', !visible); }

  /* "Mastör" -> "mastor": zo vindt het zoekveld ook namen met een accent. */
  function simple(text) {
    text = String(text).toLowerCase();
    if (text.normalize) { text = text.normalize('NFD').replace(/[\u0300-\u036f]/g, ''); }
    return text.replace(/[\u2018\u2019]/g, '\'').replace(/\s+/g, ' ').trim();
  }

  function playing() { return !!state && state.phase === 'play'; }

  function forget() {
    token = null;
    state = null;
    selected = null;
    JG.remember(KEY_GAME, null);
  }

  // ---------------------------------------------------------------------
  // Tekenen: alles op het scherm komt uit "state"
  // ---------------------------------------------------------------------

  function drawStats() {
    ui.round.textContent = state ? state.round + '/' + state.rounds : '\u2013';
    ui.points.textContent = state ? String(state.points) : '\u2013';
    ui.total.textContent = state ? String(state.total) : '0';
    clock.set(state ? state.ms : 0, !!state && state.phase !== 'finished');
  }

  function hintItem(hint, isNew) {
    var item = JG.el('li', 'raad-hint' + (isNew ? ' is-new' : ''));
    item.tabIndex = -1;       // zodat de aandacht naar een nieuwe hint kan gaan
    item.appendChild(JG.el('span', 'raad-hint__label', hint.label));
    item.appendChild(JG.el('span', 'raad-hint__text raad-hint__text--' + hint.kind, hint.text));
    return item;
  }

  /* Hints komen onder elkaar te staan. Bestaande hints blijven staan; alleen
     nieuwe worden toegevoegd (dan leest een schermlezer alleen de nieuwe voor). */
  function drawHints() {
    var key = token + '/' + state.round;
    var fresh = key !== drawnHints || ui.hints.children.length > state.hints.length;
    if (fresh) { JG.clear(ui.hints); drawnHints = key; }
    for (var i = ui.hints.children.length; i < state.hints.length; i++) {
      ui.hints.appendChild(hintItem(state.hints[i], !fresh));
    }
    ui.hint.textContent = 'Volgende hint (-' + state.hint_cost + ')';
    ui.hint.disabled = !state.can_hint;
    show(ui.hintbar, playing());
    var note = '';
    if (playing() && !state.more_hints) { note = 'Dit waren alle hints voor dit bier.'; }
    else if (playing() && !state.can_hint) { note = 'Je hebt te weinig punten voor nog een hint.'; }
    ui.hintNote.textContent = note;
    show(ui.hintNote, !!note);
  }

  function drawWrong() {
    JG.clear(ui.wrong);
    state.wrong.forEach(function (name) {
      var item = JG.el('li', 'raad-wrong__item');
      item.appendChild(JG.el('s', null, name));
      ui.wrong.appendChild(item);
    });
    show(ui.wrongBox, state.wrong.length > 0);
  }

  function drawGuessButton() {
    ui.guess.disabled = !selected;
    ui.guess.textContent = selected ? 'Raad: ' + selected : 'Kies eerst een bier';
  }

  function select(name) {
    selected = name;
    var buttons = ui.beers.children;
    for (var i = 0; i < buttons.length; i++) {
      var on = buttons[i].getAttribute('data-naam') === name;
      buttons[i].setAttribute('aria-pressed', on ? 'true' : 'false');
    }
    drawGuessButton();
  }

  /* De lijst met bieren: alles wat bij het zoekveld past en nog niet fout
     geraden is. Tik op een bier om het te kiezen, daarna op "Raad". */
  function drawBeers() {
    var query = simple(ui.filter.value);
    var left = [];
    names.forEach(function (name) {
      if (state.wrong.indexOf(name) !== -1) { return; }
      if (query && simple(name).indexOf(query) === -1) { return; }
      left.push(name);
    });
    // Past er precies een bier bij wat je typte? Dan is dat meteen gekozen.
    if (query && left.length === 1) { selected = left[0]; }
    else if (left.indexOf(selected) === -1) { selected = null; }
    JG.clear(ui.beers);
    left.forEach(function (name) {
      var button = JG.el('button', 'raad-beer', name);
      button.type = 'button';
      button.setAttribute('data-naam', name);
      button.setAttribute('aria-pressed', name === selected ? 'true' : 'false');
      ui.beers.appendChild(button);
    });
    show(ui.beersEmpty, left.length === 0);
    drawGuessButton();
  }

  function drawResult() {
    var last = state.history[state.history.length - 1];
    if (!last) { return; }
    ui.resultTitle.textContent = last.solved ? 'Goed geraden!' : 'Helaas, niet geraden';
    ui.resultPanel.classList.toggle('is-solved', !!last.solved);
    ui.resultBeer.textContent = last.naam;
    ui.resultSlogan.textContent = last.spreuk ? '\u201C' + last.spreuk + '\u201D' : '';
    show(ui.resultSlogan, !!last.spreuk);
    ui.resultPoints.textContent = last.solved
      ? 'Deze ronde: ' + last.points + ' punten. Totaal: ' + state.total + '.'
      : 'Deze ronde: 0 punten. Totaal: ' + state.total + '.';
    ui.next.textContent = state.phase === 'finished' ? 'Bekijk de uitslag' : 'Volgende ronde';
  }

  function draw() {
    drawStats();
    show(ui.intro, !state);
    show(ui.play, !!state);
    if (!state) { return; }
    drawHints();
    show(ui.guessPanel, playing());
    show(ui.resultPanel, !playing());
    if (playing()) { drawWrong(); drawBeers(); }
    else { drawResult(); }
  }

  function feedback(text, kind) {
    ui.feedback.textContent = text || '';
    ui.feedback.className = 'raad-feedback' + (kind ? ' raad-feedback--' + kind : '') + (text ? '' : ' u-hide');
  }

  // ---------------------------------------------------------------------
  // Praten met de server
  // ---------------------------------------------------------------------

  function roundsList() {
    var list = JG.el('ol', 'raad-rounds');
    state.history.forEach(function (round) {
      var item = JG.el('li', 'raad-rounds__item' + (round.solved ? '' : ' is-missed'));
      item.appendChild(JG.el('span', 'raad-rounds__name', round.naam));
      item.appendChild(JG.el('span', 'raad-rounds__points', String(round.points)));
      list.appendChild(item);
    });
    return list;
  }

  function showFinish(data) {
    var best = data.rounds * 100;
    var extra = JG.el('div');
    extra.appendChild(roundsList());
    if (data.eligible === false) {
      extra.appendChild(JG.el('p', 'raad-note raad-note--warn',
        'Dit spel ging te snel om op de ranglijst te komen.'));
    }
    JG.finish({
      spel: 'raad',
      token: token,
      title: data.total >= best * 0.8 ? 'Proost, wat een kenner!' : 'Proost, het spel is uit!',
      summary: 'Je haalde ' + data.total + ' van de ' + best + ' punten in ' + JG.timeExact(data.ms) + '.',
      info: data,
      columns: COLUMNS,
      extra: extra,
      again: start
    });
  }

  /* Er ging iets mis. Bij fout 409 stuurt de server de echte stand mee:
     daarmee tekenen we het spel opnieuw, zodat browser en server weer gelijk lopen. */
  function problem(err) {
    if (err.code === 'unknown_game') {
      forget();
      draw();
      JG.notice('Dit spel bestaat niet meer. Start een nieuw spel.', 'caution');
      ui.start.focus();
      return;
    }
    if (err.status === 409 && err.data && err.data.state) {
      state = err.data.state;
      draw();
      JG.notice(err.message, 'caution');
      if (state.phase === 'finished') { resume(); }
      return;
    }
    if (err.code === 'no_api') { JG.noServer(err); return; }
    JG.notice(err.message);
  }

  /* Een zet naar de server sturen. Het volgnummer (seq) gaat mee, zodat de
     server een dubbel verzoek herkent; daarom mag "retry" hier. */
  function send(action, extra, after) {
    if (busy || !state) { return; }
    // Een dubbeltik mag niet per ongeluk twee hints kopen of een uitslag
    // wegklikken: vlak na een antwoord van de server doen we even niets.
    // (Raden mag wel meteen: daarvoor moet je eerst opnieuw een bier kiezen.)
    if (action !== 'guess' && JG.now() - lastAnswer < DOUBLE_TAP_MS) { return; }
    var body = { game: token, seq: state.seq };
    if (extra) { body.beer = extra.beer; }
    busy = true;
    ui.play.classList.add('is-busy');
    call(action, body, { retry: 2 }).then(function (data) {
      busy = false;
      lastAnswer = JG.now();
      ui.play.classList.remove('is-busy');
      JG.notice(null);
      state = data;
      after(data);
    }, function (err) {
      busy = false;
      ui.play.classList.remove('is-busy');
      problem(err);
    });
  }

  /* Na een zet die de ronde kan beeindigen. */
  function afterMove(data) {
    draw();
    if (playing()) { return; }
    feedback('');
    if (data.phase === 'finished') { showFinish(data); }
    else { ui.resultTitle.focus(); }
  }

  function askHint() {
    if (!playing() || !state.can_hint) { return; }
    send('hint', null, function () {
      draw();
      if (ui.hint.disabled) { ui.hints.lastChild.focus(); }
      var last = ui.hints.lastChild;
      if (last && last.scrollIntoView) { last.scrollIntoView({ block: 'nearest' }); }
    });
  }

  function guess() {
    if (!playing() || !selected) { return; }
    var typing = document.activeElement === ui.filter;
    send('guess', { beer: selected }, function (data) {
      var event = data.event || {};
      selected = null;
      ui.filter.value = '';
      afterMove(data);
      if (playing() && event.correct === false) {
        feedback('Nee, het is niet ' + event.beer + '. Dat kost ' + data.wrong_cost + ' punten.', 'wrong');
        // Wie aan het typen was, typt verder; anders gaat de aandacht naar de melding.
        if (typing) { ui.filter.focus(); } else { ui.feedback.focus(); }
      }
    });
  }

  function giveUp() {
    if (!playing()) { return; }
    send('giveup', null, afterMove);
  }

  function nextRound() {
    if (!state || playing()) { return; }
    if (state.phase === 'finished') { resume(); return; }
    send('next', null, function () {
      selected = null;
      ui.filter.value = '';
      feedback('');
      draw();
      ui.hintsTitle.focus();
      window.scrollTo(0, 0);
    });
  }

  function start() {
    if (busy) { return; }
    busy = true;
    call('new', {}).then(function (data) {
      busy = false;
      JG.notice(null);
      token = data.game;
      JG.remember(KEY_GAME, token);
      state = data;
      selected = null;
      ui.filter.value = '';
      feedback('');
      draw();
      ui.hintsTitle.focus();
    }, function (err) {
      busy = false;
      problem(err);
    });
  }

  /* De stand ophalen bij de server (na herladen, of om de uitslag te tonen). */
  function resume() {
    if (busy || !token) { return; }
    busy = true;
    call('state', { game: token }, { retry: 1 }).then(function (data) {
      busy = false;
      state = data;
      draw();
      if (data.phase === 'finished') { showFinish(data); }
    }, function (err) {
      busy = false;
      problem(err);
    });
  }

  /* "Nieuw spel" midden in een spel: eerst even vragen. */
  function newGame() {
    if (!state || state.phase === 'finished') { start(); return; }
    if (!confirmDialog) {
      confirmDialog = JG.dialog({ title: 'Nieuw spel beginnen?' });
      confirmDialog.body.appendChild(JG.el('p', null, 'Het spel waar je mee bezig bent stopt dan. De punten ervan tellen niet mee.'));
      confirmDialog.button('Verder spelen');
      confirmDialog.button('Nieuw spel', 'positive', function () { confirmDialog.close(); start(); });
    }
    confirmDialog.open();
  }

  // ---------------------------------------------------------------------
  // Opstarten
  // ---------------------------------------------------------------------

  function begin(info) {
    if (!info.playable) {
      ui.introLead.textContent = info.message || 'Dit spel kan nu niet gespeeld worden.';
      ui.newGame.disabled = true;
      return;
    }
    names = info.beers;
    ui.introLead.textContent = 'De server kiest een geheim bier. Jij krijgt hints, van vaag naar duidelijk. Welk bier is het?';
    show(ui.rules, true);
    show(ui.start, true);
    ui.newGame.disabled = false;
    token = JG.recall(KEY_GAME);
    if (token) { resume(); }
  }

  JG.ready(function () {
    ['intro', 'play', 'hints', 'hintbar', 'beers', 'wrong', 'filter', 'feedback'].forEach(function (id) {
      ui[id] = JG.$(id);
    });
    ui.round = JG.$('stat-round');
    ui.points = JG.$('stat-points');
    ui.total = JG.$('stat-total');
    ui.introLead = JG.$('intro-lead');
    ui.rules = JG.$('intro-rules');
    ui.start = JG.$('btn-start');
    ui.newGame = JG.$('btn-new');
    ui.hint = JG.$('btn-hint');
    ui.hintNote = JG.$('hint-note');
    ui.hintsTitle = JG.$('hints-title');
    ui.guessPanel = JG.$('guess-panel');
    ui.wrongBox = JG.$('wrong-box');
    ui.beersEmpty = JG.$('beers-empty');
    ui.guess = JG.$('btn-guess');
    ui.resultPanel = JG.$('result-panel');
    ui.resultTitle = JG.$('result-title');
    ui.resultBeer = JG.$('result-beer');
    ui.resultSlogan = JG.$('result-slogan');
    ui.resultPoints = JG.$('result-points');
    ui.next = JG.$('btn-next');
    clock = JG.clock(JG.$('stat-time'));
    ui.hintsTitle.tabIndex = -1;
    ui.feedback.tabIndex = -1;
    ui.newGame.disabled = true;

    if (!JG.supported()) {
      ui.introLead.textContent = 'Je browser is te oud voor dit spel. Probeer een nieuwere browser.';
      return;
    }

    ui.start.addEventListener('click', start);
    ui.newGame.addEventListener('click', newGame);
    ui.hint.addEventListener('click', askHint);
    JG.$('btn-giveup').addEventListener('click', giveUp);
    ui.next.addEventListener('click', nextRound);
    JG.$('btn-scores').addEventListener('click', function () {
      JG.scores.show({ spel: 'raad', columns: COLUMNS, boards: BOARDS, current: BOARDS[0].key });
    });
    ui.filter.addEventListener('input', function () { if (playing()) { drawBeers(); } });
    ui.beers.addEventListener('click', function (event) {
      var name = event.target.getAttribute && event.target.getAttribute('data-naam');
      if (name) { select(name); }
    });
    JG.$('form-guess').addEventListener('submit', function (event) {
      event.preventDefault();
      guess();
    });

    call('info').then(begin, function (err) {
      ui.introLead.textContent = 'Het spel kan nu niet geladen worden.';
      if (err.code === 'no_api') { JG.noServer(err); } else { JG.notice(err.message); }
    });
  });
})();
