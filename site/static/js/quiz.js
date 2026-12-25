/*
 * Jelster Games - Bierquiz (de browserkant).
 *
 * De server is de baas: die maakt de vragen, kijkt ze na, telt de punten en
 * meet de tijd. Dit script krijgt een vraag pas te zien als hij aan de beurt
 * is, en het goede antwoord pas nadat de speler heeft gekozen. De klok die
 * je hier ziet lopen is alleen een hulpje; de echte klok loopt op de server.
 *
 * Gedeeld gereedschap (window.JG) staat in kern.js; uitleg in docs/SPEL_MAKEN.md
 */
(function () {
  'use strict';

  var call = JG.api.game('quiz');
  var KEY_GAME = 'jelster.quiz.spel';       // kaartje onthouden voor na herladen
  var BOARD = 'quiz-10';
  var KOLOMMEN = [
    { key: 'points', title: 'Punten' },
    { key: 'ms', title: 'Tijd', format: function (ms) { return JG.timeExact(ms); } }
  ];

  var token = null;         // het kaartje van het lopende spel
  var phase = 'start';      // 'start', 'vraag', 'uitslag' of 'klaar'
  var seq = 0;              // zoveel vragen zijn beantwoord (volgnummer van de zet)
  var total = 10;
  var limitMs = 20000;
  var busy = false;         // er is een verzoek onderweg: geen tweede sturen
  var deadline = 0;         // moment (Date.now) waarop de tijd van deze vraag om is
  var holdUntil = 0;        // na een mislukt verzoek even wachten met opnieuw proberen
  var ticker = null;
  var shownSecond = -1;
  var endData = null;       // de einduitslag, voor het venster
  var buttons = [];
  var confirmDialog = null;
  var reviewDetails = null; // het uitklaplijstje in het eindvenster
  var calm = false;         // de speler wil weinig beweging op het scherm

  var el = {};

  // ---------------------------------------------------------------------
  // Schermen wisselen
  // ---------------------------------------------------------------------

  function show(view) {
    ['loading', 'start', 'closed', 'play'].forEach(function (name) {
      el['view-' + name].classList.toggle('u-hide', name !== view);
    });
  }

  function showStart() {
    phase = 'start';
    stopTimer();
    setStats(null, 0);
    show('start');
  }

  function setStats(number, points) {
    el['stat-question'].textContent = (number === null ? '–' : number) + '/' + total;
    el['stat-points'].textContent = String(points);
  }

  // ---------------------------------------------------------------------
  // De klok (alleen om te laten zien; de server meet de echte tijd)
  // ---------------------------------------------------------------------

  function timeLeft() { return Math.max(0, deadline - Date.now()); }

  function drawTimer(force) {
    var left = timeLeft();
    var second = Math.ceil(left / 1000);
    if (second !== shownSecond) {
      shownSecond = second;
      el['timer-text'].textContent = second + ' s';
      el.timer.classList.toggle('is-low', left <= 5000);
      force = true;
    }
    // Wie weinig beweging wil, ziet de balk een keer per seconde verspringen.
    if (force || !calm) {
      el['timer-fill'].style.transform = 'scaleX(' + (limitMs ? Math.min(1, left / limitMs) : 0) + ')';
    }
  }

  function tick() {
    drawTimer(false);
    // Tijd om? Dan melden we dat zelf bij de server (antwoord: geen keuze).
    if (phase === 'vraag' && !busy && timeLeft() <= 0 && Date.now() >= holdUntil) {
      sendAnswer(null);
    }
  }

  function startTimer() {
    stopTimer();
    shownSecond = -1;
    drawTimer(true);
    ticker = window.setInterval(tick, 100);
  }

  function stopTimer() {
    if (ticker) { window.clearInterval(ticker); ticker = null; }
  }

  // ---------------------------------------------------------------------
  // Tekenen
  // ---------------------------------------------------------------------

  /* Maak de vier antwoordknoppen. */
  function drawOptions(options) {
    JG.clear(el.options);
    buttons = [];
    options.forEach(function (text, index) {
      var button = JG.el('button', 'qz-option');
      button.type = 'button';
      button.appendChild(JG.el('span', 'qz-option__key', String(index + 1)));
      button.appendChild(JG.el('span', 'qz-option__text', text));
      button.addEventListener('click', function () { choose(index); });
      el.options.appendChild(button);
      buttons.push(button);
    });
  }

  function lockOptions(locked) {
    buttons.forEach(function (button) { button.disabled = locked; });
  }

  /* Een nieuwe vraag op het scherm zetten. */
  function drawQuestion(question) {
    phase = 'vraag';
    show('play');
    el.question.textContent = question.text;
    drawOptions(question.options);
    el.feedback.textContent = '';
    el.feedback.className = 'qz-feedback';
    el['btn-next'].classList.add('u-hide');
    el['view-play'].classList.remove('is-answered');
    deadline = Date.now() + question.left_ms;
    holdUntil = 0;
    startTimer();
    el.question.focus();
  }

  /* De uitslag van een vraag laten zien: wat was goed, wat koos de speler. */
  function drawFeedback(last, finished, noClock) {
    var text;
    phase = finished ? 'klaar' : 'uitslag';
    stopTimer();
    if (noClock) {
      // Na herladen weten we niet meer waar de klok stond: laat hem leeg.
      el['timer-text'].textContent = '';
      el['timer-fill'].style.transform = 'scaleX(0)';
    }
    show('play');
    el.question.textContent = last.text;
    drawOptions(last.options);
    lockOptions(true);
    buttons.forEach(function (button, index) {
      var key = button.firstChild;
      if (index === last.correct) {
        button.classList.add('is-right');
        key.textContent = '✓';
      } else if (index === last.choice) {
        button.classList.add('is-wrong');
        key.textContent = '✗';
      }
    });
    if (last.right) {
      text = 'Goed! ' + last.earned + ' punten erbij.';
    } else {
      // Geen extra punt achter een spreuk die zelf al op een leesteken eindigt.
      text = (last.late || last.choice === null ? 'De tijd is om. ' : 'Helaas. ') +
        'Het goede antwoord is: ' + last.options[last.correct] +
        (/[.!?\u2026]$/.test(last.options[last.correct]) ? '' : '.');
    }
    if (last.uitleg) { text += ' ' + last.uitleg; }
    el.feedback.textContent = text;
    el.feedback.className = 'qz-feedback ' + (last.right ? 'is-right' : 'is-wrong');
    el['view-play'].classList.add('is-answered');
    el['btn-next'].textContent = finished ? 'Bekijk de uitslag' : 'Volgende vraag';
    el['btn-next'].classList.remove('u-hide');
    el['btn-next'].focus();
  }

  /* Teken het spel vanuit de stand die de server stuurt (na "new", "state",
     "next" en als browser en server uit de pas liepen). */
  function draw(state) {
    busy = false;
    seq = state.seq;
    total = state.total;
    limitMs = state.limit_ms;
    if (state.finished) {
      if (state.can_save === undefined) { reload(); return; }   // plaats op de ranglijst ontbreekt nog
      endData = state;
      setStats(total, state.points);
      drawFeedback(state.last, true, true);
    } else if (state.phase === 'vraag') {
      setStats(state.question.nr, state.points);
      drawQuestion(state.question);
    } else {
      setStats(state.last.nr, state.points);
      drawFeedback(state.last, false, true);
    }
  }

  // ---------------------------------------------------------------------
  // Praten met de server
  // ---------------------------------------------------------------------

  /* Een antwoord van de server telt alleen als het nog over HETZELFDE spel
     gaat. Wie op "Nieuw spel" drukt terwijl er nog een verzoek onderweg is,
     krijgt anders de uitslag van het oude spel over het nieuwe heen. */
  function current(fn) {
    var mine = token;
    return function (value) { if (token === mine) { fn(value); } };
  }

  /* Er ging iets mis. Wat we doen hangt af van de fout. */
  function fail(err) {
    busy = false;
    if (err.status === 409) {
      // Browser en server lopen niet gelijk (tweede tabblad, dubbele tik).
      if (err.data && err.data.state) { draw(err.data.state); } else { reload(); }
      return;
    }
    if (err.code === 'unknown_game') {
      forget();
      showStart();
      JG.notice('Dit spel bestaat niet meer. Start een nieuw spel.', 'caution');
      return;
    }
    if (err.code === 'no_api') { JG.noServer(err); } else { JG.notice(err.message); }
    // De speler mag het opnieuw proberen; de klok op het scherm loopt weer mee.
    holdUntil = Date.now() + 4000;
    if (phase === 'vraag') {
      lockOptions(false);
      buttons.forEach(function (button) { button.classList.remove('is-chosen'); });
      startTimer();
    }
  }

  function forget() {
    token = null;
    JG.remember(KEY_GAME, null);
  }

  function start() {
    if (busy) { return; }
    busy = true;
    JG.notice(null);
    call('new', {}).then(function (data) {
      token = data.game;
      endData = null;
      JG.remember(KEY_GAME, token);
      draw(data);
    }, function (err) {
      busy = false;
      if (err.code === 'no_data') { closed(); }
      else if (err.code === 'no_api') { JG.noServer(err); }
      else { JG.notice(err.message); }
    });
  }

  /* De stand opnieuw ophalen (na herladen, of als we de draad kwijt zijn). */
  function reload() {
    busy = true;
    call('state', { game: token }, { retry: 1 }).then(current(draw), current(function (err) {
      busy = false;
      if (err.code === 'unknown_game') { forget(); showStart(); return; }
      if (phase === 'start') { show('start'); }
      if (err.code === 'no_api') { JG.noServer(err); } else { JG.notice(err.message); }
    }));
  }

  function choose(index) {
    if (phase !== 'vraag' || busy || !buttons[index]) { return; }
    buttons[index].classList.add('is-chosen');
    sendAnswer(index);
  }

  /* Stuur een antwoord: 0-3, of null als de tijd om is. */
  function sendAnswer(choice) {
    busy = true;
    stopTimer();
    lockOptions(true);
    JG.notice(null);
    // retry: veilig, want de server telt hetzelfde volgnummer maar een keer.
    call('answer', { game: token, seq: seq, choice: choice }, { retry: 2 }).then(current(function (data) {
      busy = false;
      seq = data.seq;
      setStats(data.nr, data.points);
      if (data.finished) { endData = data; }
      drawFeedback(data, data.finished);
    }), current(fail));
  }

  function next() {
    if (busy) { return; }
    if (phase === 'klaar') { finish(); return; }
    if (phase !== 'uitslag') { return; }
    busy = true;
    JG.notice(null);
    call('next', { game: token, seq: seq }, { retry: 2 }).then(current(draw), current(fail));
  }

  // ---------------------------------------------------------------------
  // Einde van het spel
  // ---------------------------------------------------------------------

  /* Lijstje van alle vragen met het goede antwoord, voor in het venster. */
  function reviewList(rows) {
    var list = JG.el('ol', 'qz-review');
    rows.forEach(function (row) {
      var item = JG.el('li', 'qz-review__item ' + (row.right ? 'is-right' : 'is-wrong'));
      item.appendChild(JG.el('span', 'qz-review__mark', row.right ? '✓' : '✗'));
      var body = JG.el('span', 'qz-review__body');
      body.appendChild(JG.el('span', 'qz-review__question', row.text));
      body.appendChild(JG.el('span', 'qz-review__answer', row.solution));
      item.appendChild(body);
      list.appendChild(item);
    });
    return list;
  }

  function finish() {
    var data = endData;
    if (!data) { return; }
    var title = data.good >= 9 ? 'Proost, bierkenner!' : (data.good >= 5 ? 'Proost, netjes gedaan!' : 'Proost, volgende keer beter!');
    var summary = 'Je had ' + data.good + ' van de ' + data.total + ' vragen goed: ' + data.points +
      ' punten in ' + JG.timeExact(data.ms) + '.';
    var extra = JG.el('div');
    var details = JG.el('details', 'qz-details');
    reviewDetails = details;
    details.appendChild(JG.el('summary', null, 'Bekijk de goede antwoorden'));
    details.appendChild(reviewList(data.review || []));
    extra.appendChild(details);
    JG.finish({
      spel: 'quiz', token: token, title: title, summary: summary,
      info: data, columns: KOLOMMEN, again: start, extra: extra
    });
  }

  function closed() {
    phase = 'start';
    stopTimer();
    show('closed');
    el['btn-new'].disabled = true;
  }

  /* "Nieuw spel" midden in een spel: eerst vragen of dat de bedoeling is. */
  function askNew() {
    if (phase !== 'vraag' && phase !== 'uitslag') { start(); return; }
    if (!confirmDialog) {
      confirmDialog = JG.dialog({ title: 'Opnieuw beginnen?' });
      confirmDialog.body.appendChild(JG.el('p', null,
        'Je bent nog bezig. Als je opnieuw begint, vervalt dit spel. Let op: de klok van de vraag loopt intussen door.'));
      confirmDialog.button('Verder spelen');
      confirmDialog.button('Nieuw spel', 'positive', function () {
        confirmDialog.close();
        busy = false;
        start();
      });
    }
    confirmDialog.open();
  }

  // ---------------------------------------------------------------------
  // Begin
  // ---------------------------------------------------------------------

  function begin(info) {
    total = info.total;
    limitMs = info.limit_ms;
    if (!info.playable) { closed(); return; }
    token = JG.recall(KEY_GAME);
    if (token) { reload(); } else { showStart(); }
  }

  JG.ready(function () {
    ['view-loading', 'view-start', 'view-closed', 'view-play', 'stat-question', 'stat-points', 'timer',
      'timer-fill', 'timer-text', 'question', 'options', 'feedback', 'btn-next', 'btn-new', 'btn-scores',
      'btn-start'].forEach(function (id) { el[id] = JG.$(id); });

    if (!JG.supported()) {
      el['view-loading'].textContent = 'Je browser is te oud voor dit spel. Probeer een nieuwere browser.';
      return;
    }
    calm = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

    el['btn-start'].addEventListener('click', start);
    el['btn-new'].addEventListener('click', askNew);
    el['btn-next'].addEventListener('click', next);
    el['btn-scores'].addEventListener('click', function () {
      JG.scores.show({ spel: 'quiz', columns: KOLOMMEN, boards: [{ key: BOARD, label: 'Bierquiz' }], current: BOARD });
    });

    // Toetsen 1-4 kiezen een antwoord (niet als er een venster open staat).
    document.addEventListener('keydown', function (event) {
      if (event.ctrlKey || event.altKey || event.metaKey || JG.modal.current()) { return; }
      var tag = event.target && event.target.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') { return; }
      if (event.key >= '1' && event.key <= '4' && event.key.length === 1) {
        event.preventDefault();
        choose(Number(event.key) - 1);
      }
    });

    // Naam ingestuurd: klap het lijstje dicht, zodat "Opgeslagen!" in beeld staat.
    document.addEventListener('submit', function () {
      if (reviewDetails) { reviewDetails.open = false; }
    }, true);

    // Terug op het tabblad (telefoon was op slot): de klok gelijkzetten met de server.
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden && phase === 'vraag' && !busy && token) { reload(); }
    });

    call('info').then(begin, function (err) {
      el['view-loading'].textContent = 'De quiz kon niet geladen worden.';
      JG.noServer(err);
    });
  });
})();
