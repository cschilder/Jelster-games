/*
 * Wat is sterker? - de browserkant.
 *
 * De server is de scheidsrechter: dit script weet het getal van het tweede
 * bier pas nadat de server het antwoord heeft opgeslagen. Ook de tijd wordt
 * op de server gemeten; de balk hier loopt alleen mee.
 */
(function () {
  'use strict';

  var call = JG.api.game('sterker');
  var KEY_GAME = 'jelster.sterker.spel';    // kaartje onthouden voor na herladen
  var KEY_MODE = 'jelster.sterker.vorm';    // laatst gekozen spelvorm
  var KEY_BEST = 'jelster.sterker.beste.';  // beste reeks van deze browsersessie
  var REVEAL_MS = 1100;                     // zo lang blijft het antwoord staan
  var TICK_MS = 100;

  // De woorden per spelvorm.
  var WORDS = {
    alcohol: { up: 'Sterker', down: 'Lichter', ask: 'Sterker of lichter?', title: 'Wat is sterker?',
               keys: 'Toetsenbord: pijl omhoog of S = sterker, pijl omlaag of L = lichter.' },
    ibu: { up: 'Bitterder', down: 'Milder', ask: 'Bitterder of milder?', title: 'Wat is bitterder?',
           keys: 'Toetsenbord: pijl omhoog of B = bitterder, pijl omlaag of M = milder.' }
  };
  var BOARDS = [
    { key: 'alcohol', label: 'Wat is sterker? (alcohol)' },
    { key: 'ibu', label: 'Wat is bitterder? (IBU)' }
  ];
  var KOLOMMEN = [
    { key: 'streak', title: 'Reeks' },
    { key: 'ms', title: 'Tijd', format: function (ms) { return JG.timeExact(ms); } }
  ];

  var token = null;      // het kaartje van het lopende spel
  var state = null;      // de laatste stand die de server stuurde
  var busy = false;      // er is een verzoek onderweg (of het antwoord staat nog in beeld)
  var deadline = 0;      // moment (JG.now) waarop de tijd op is
  var ticker = null;
  var run = 0;           // telt op bij elk nieuw spel; een antwoord van een oud spel negeren we
  var mode = 'alcohol';
  var hadFocus = null;   // de antwoordknop die de focus had toen het antwoord wegging
  var ui = {};

  // ---------------------------------------------------------------------
  // Kleine hulpjes
  // ---------------------------------------------------------------------

  /* 5.5 -> "5,5%"   32 -> "32 IBU" */
  function showValue(value, m) {
    if (value === null || value === undefined) { return '?'; }
    return m === 'ibu' ? value + ' IBU' : String(value).replace('.', ',') + '%';
  }

  function best(m) {
    var value = 0;
    try { value = parseInt(window.sessionStorage.getItem(KEY_BEST + m), 10) || 0; } catch (e) { value = 0; }
    return value;
  }

  function noteStreak(m, streak) {
    if (streak > best(m)) {
      try { window.sessionStorage.setItem(KEY_BEST + m, String(streak)); } catch (e) { /* niet erg */ }
    }
    ui.streak.textContent = String(streak);
    ui.best.textContent = String(Math.max(best(m), streak));
  }

  function show(node, visible) { node.classList.toggle('u-hide', !visible); }

  function chosenMode() {
    var inputs = ui.form.elements.mode;
    for (var i = 0; i < inputs.length; i++) {
      if (inputs[i].checked && !inputs[i].disabled) { return inputs[i].value; }
    }
    return null;
  }

  // ---------------------------------------------------------------------
  // De tijdbalk
  // ---------------------------------------------------------------------

  function stopTimer() {
    if (ticker) { window.clearInterval(ticker); ticker = null; }
  }

  function drawTimer() {
    var limit = (state && state.limit_ms) || 12000;
    var left = Math.max(0, deadline - JG.now());
    var part = Math.min(1, left / limit);
    ui.fill.style.width = (part * 100).toFixed(1) + '%';
    ui.timer.classList.toggle('is-low', left < 4000);
    return left;
  }

  function tick() {
    if (drawTimer() <= 0 && !busy) { send(null); }     // tijd op: de server maakt het af
  }

  function startTimer(msLeft) {
    stopTimer();
    deadline = JG.now() + msLeft;
    drawTimer();
    ticker = window.setInterval(tick, TICK_MS);
  }

  // ---------------------------------------------------------------------
  // Tekenen
  // ---------------------------------------------------------------------

  function fillCard(prefix, beer, m, hidden) {
    ui[prefix + 'Name'].textContent = beer ? beer.naam : '';
    ui[prefix + 'Style'].textContent = beer ? (beer.stijl || '\u00a0') : '';
    ui[prefix + 'Value'].textContent = hidden ? '?' : (beer ? showValue(beer.waarde, m) : '');
  }

  function setButtons(which) {
    show(ui.buttons, which === 'play');
    show(ui.after, which === 'after');
    show(ui.offline, which === 'offline');
    show(ui.keys, which === 'play');
  }

  function showStart() {
    run += 1;
    stopTimer();
    state = null;
    busy = false;
    show(ui.start, true);
    show(ui.play, false);
    ui.streak.textContent = '0';
    ui.best.textContent = String(best(chosenMode() || mode));
  }

  /* Teken het spel vanuit een stand van de server. */
  function draw(st) {
    var words = WORDS[st.mode] || WORDS.alcohol;
    state = st;
    mode = st.mode;
    show(ui.start, false);
    show(ui.play, true);
    ui.upLabel.textContent = words.up;
    ui.downLabel.textContent = words.down;
    ui.keys.textContent = words.keys;
    ui.cardB.classList.remove('is-right', 'is-wrong', 'is-reveal');
    fillCard('a', st.a, st.mode, false);
    noteStreak(st.mode, st.streak);
    if (st.finished) {
      stopTimer();
      ui.fill.style.width = '0%';
      show(ui.cardB, !!st.b);
      show(ui.vs, !!st.b);
      if (st.b) {
        fillCard('b', st.b, st.mode, false);
        ui.bKind.textContent = st.outcome === 'tijd' ? 'Te laat' : 'Helaas';
        ui.cardB.classList.add('is-wrong');
      }
      ui.status.textContent = st.outcome === 'uit' ? 'Alle bieren gehad: gewonnen!'
        : (st.outcome === 'tijd' ? 'De tijd is op.' : 'Dat was fout.');
      setButtons('after');
      return;
    }
    show(ui.cardB, true);
    show(ui.vs, true);
    fillCard('b', st.b, st.mode, true);
    ui.bKind.textContent = words.ask;
    ui.status.textContent = '';
    setButtons('play');
    ui.up.disabled = ui.down.disabled = false;
    // Een uitgeschakelde knop raakt de focus kwijt. Wie met Tab en Enter
    // speelt krijgt hem hier terug en hoeft niet opnieuw te zoeken.
    if (hadFocus && (!document.activeElement || document.activeElement === document.body)) { hadFocus.focus(); }
    hadFocus = null;
    startTimer(st.ms_left);
  }

  // ---------------------------------------------------------------------
  // Spelen
  // ---------------------------------------------------------------------

  function summary(st) {
    var text = 'Je reeks: ' + st.streak + ' goed op rij';
    if (st.outcome === 'uit') { return 'Alle bieren gehad. ' + text + ' in ' + JG.timeExact(st.ms) + '.'; }
    return text + (st.streak ? ' in ' + JG.timeExact(st.ms) + '.' : '.');
  }

  function klaar(st) {
    var extra = null;
    if (st.b) {
      extra = JG.el('p', 'st-end', st.b.naam + ' heeft ' + showValue(st.b.waarde, st.mode) +
        ', ' + st.a.naam + ' heeft ' + showValue(st.a.waarde, st.mode) + '.');
    }
    JG.finish({
      spel: 'sterker', token: token,
      title: st.outcome === 'uit' ? 'Proost, alles goed!' : (st.outcome === 'tijd' ? 'De tijd is op' : 'Helaas, dat was fout'),
      summary: summary(st),
      info: st, columns: KOLOMMEN, extra: extra,
      again: function () { start(st.mode); }
    });
  }

  function forget(message) {
    token = null;
    JG.remember(KEY_GAME, null);
    showStart();
    if (message) { JG.notice(message, 'caution'); }
  }

  function offline(err) {
    // Geen verbinding: het spel stilzetten tot de speler het opnieuw probeert.
    stopTimer();
    busy = true;
    setButtons('offline');
    ui.status.textContent = 'Dat ging niet goed. Probeer het opnieuw.';
    JG.notice(err.message);
  }

  /* Haal de echte stand op bij de server (na herladen, of als we uit de pas lopen). */
  function refresh() {
    var mine = run;
    if (!token) { showStart(); return; }
    call('state', { game: token }, { retry: 1 }).then(function (data) {
      if (mine !== run) { return; }
      busy = false;
      JG.notice(null);
      draw(data);
      if (data.finished) { klaar(data); }
    }, function (err) {
      if (mine !== run) { return; }
      if (err.code === 'unknown_game') { forget('Dat spel bestaat niet meer. Start een nieuw spel.'); }
      else if (state) { offline(err); }
      else { showStart(); JG.notice(err.message); }
    });
  }

  function onAnswer(data) {
    // Het getal van bier B laten zien, even laten staan, dan pas verder.
    var answered = state.b;
    var mine = run;
    var shown = JG.now();
    ui.bValue.textContent = showValue(data.value, data.mode);
    ui.cardB.classList.add('is-reveal', data.right ? 'is-right' : 'is-wrong');
    ui.status.textContent = (data.right ? 'Goed! ' : (data.outcome === 'tijd' ? 'Te laat! ' : 'Fout! ')) +
      answered.naam + ' heeft ' + showValue(data.value, data.mode) + '.';
    noteStreak(data.mode, data.streak);
    window.setTimeout(function () {
      if (mine !== run) { return; }
      busy = false;
      // De klok van de server liep door terwijl het antwoord in beeld stond;
      // die tijd gaat er hier af, zodat de balk klopt met de server.
      if (!data.finished) { data.ms_left = Math.max(0, data.ms_left - (JG.now() - shown)); }
      draw(data);
      if (data.finished) { klaar(data); }
    }, REVEAL_MS);
  }

  /* Stuur een antwoord: 'hoger', 'lager' of null (de tijd is op). */
  function send(choice) {
    if (busy || !state || state.finished || !token) { return; }
    var mine = run;
    busy = true;
    stopTimer();
    hadFocus = document.activeElement === ui.up ? ui.up : (document.activeElement === ui.down ? ui.down : null);
    ui.up.disabled = ui.down.disabled = true;
    // Het volgnummer maakt dat de server een dubbel verzoek herkent; daarom
    // mag dit verzoek bij haperend internet veilig opnieuw.
    call('answer', { game: token, seq: state.seq, choice: choice }, { retry: 2 }).then(function (data) {
      if (mine === run) { onAnswer(data); }
    }, function (err) {
      if (mine !== run) { return; }
      if (err.code === 'unknown_game') { forget('Dat spel bestaat niet meer. Start een nieuw spel.'); return; }
      if (err.status === 409 && err.data && err.data.state) {
        // Browser en server liepen niet gelijk: opnieuw tekenen vanuit de echte stand.
        busy = false;
        draw(err.data.state);
        if (err.data.state.finished) { refresh(); }   // ook de plaats op de ranglijst ophalen
        return;
      }
      offline(err);
    });
  }

  function start(m) {
    var mine;
    if (busy && !state) { return; }
    run += 1;
    mine = run;
    busy = true;
    ui.go.disabled = true;
    stopTimer();
    call('new', { mode: m }).then(function (data) {
      if (mine !== run) { return; }
      token = data.game;
      JG.remember(KEY_GAME, token);
      JG.remember(KEY_MODE, m);
      JG.notice(null);
      busy = false;
      ui.go.disabled = false;
      draw(data);
      ui.up.focus();
    }, function (err) {
      if (mine !== run) { return; }
      busy = false;
      ui.go.disabled = false;
      if (!state) { showStart(); }
      JG.notice(err.message);
    });
  }

  // ---------------------------------------------------------------------
  // Begin
  // ---------------------------------------------------------------------

  function begin(info) {
    var inputs = ui.form.elements.mode;
    var wanted = JG.recall(KEY_MODE);
    var i;
    for (i = 0; i < inputs.length; i++) {
      inputs[i].disabled = info.modes.indexOf(inputs[i].value) < 0;
      if (inputs[i].disabled) { inputs[i].checked = false; }
    }
    for (i = 0; i < inputs.length; i++) {
      if (!inputs[i].disabled && (inputs[i].value === wanted || !chosenMode())) { inputs[i].checked = true; }
    }
    if (!info.playable) {
      ui.wait.textContent = info.message || 'Dit spel kan nu niet gespeeld worden.';
      return;
    }
    show(ui.wait, false);
    ui.go.disabled = false;
    ui.best.textContent = String(best(chosenMode()));
    token = JG.recall(KEY_GAME);
    if (token) { refresh(); }
  }

  function typing(target) {
    var tag = target && target.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
  }

  function onKey(event) {
    var key = (event.key || '').toLowerCase();
    var choice = null;
    if (event.ctrlKey || event.altKey || event.metaKey) { return; }
    // Een ingedrukt gehouden toets mag niet vanzelf ook het volgende bier beantwoorden.
    if (event.repeat) {
      // Enter ingedrukt houden op een knop zou anders blijven "klikken".
      if (key === 'enter' && (event.target === ui.up || event.target === ui.down)) { event.preventDefault(); }
      return;
    }
    if (JG.modal.current() || typing(event.target)) { return; }
    if (!state || state.finished || ui.play.classList.contains('u-hide')) { return; }
    if (key === 'arrowup' || key === 'up' || key === 's' || key === 'b') { choice = 'hoger'; }
    else if (key === 'arrowdown' || key === 'down' || key === 'l' || key === 'm') { choice = 'lager'; }
    if (!choice) { return; }
    event.preventDefault();          // de pagina hoeft niet mee te schuiven
    send(choice);
  }

  JG.ready(function () {
    ui = {
      start: JG.$('start'), play: JG.$('play'), form: JG.$('form-start'), go: JG.$('btn-start'),
      wait: JG.$('start-wait'), streak: JG.$('stat-streak'), best: JG.$('stat-best'),
      timer: JG.$('timer'), fill: JG.$('timer-fill'),
      cardB: JG.$('card-b'), vs: document.querySelector('.st-vs'),
      aName: JG.$('a-name'), aStyle: JG.$('a-style'), aValue: JG.$('a-value'),
      bName: JG.$('b-name'), bStyle: JG.$('b-style'), bValue: JG.$('b-value'), bKind: JG.$('b-kind'),
      status: JG.$('status'), buttons: JG.$('buttons'), after: JG.$('after'), offline: JG.$('offline'),
      keys: JG.$('keys'), up: JG.$('btn-up'), down: JG.$('btn-down'),
      upLabel: JG.$('btn-up-label'), downLabel: JG.$('btn-down-label')
    };
    if (!JG.supported()) {
      ui.wait.textContent = 'Je browser is te oud voor dit spel. Probeer een nieuwere browser.';
      return;
    }
    ui.form.addEventListener('submit', function (event) {
      event.preventDefault();
      var m = chosenMode();
      if (m) { start(m); }
    });
    ui.form.addEventListener('change', function () {
      ui.best.textContent = String(best(chosenMode() || mode));
    });
    ui.up.addEventListener('click', function () { send('hoger'); });
    ui.down.addEventListener('click', function () { send('lager'); });
    JG.$('btn-again').addEventListener('click', function () { start(mode); });
    JG.$('btn-retry').addEventListener('click', refresh);
    JG.$('btn-new').addEventListener('click', function () {
      // Terug naar het startscherm; een lopend spel wordt losgelaten.
      token = null;
      JG.remember(KEY_GAME, null);
      JG.notice(null);
      showStart();
      ui.go.focus();
    });
    JG.$('btn-scores').addEventListener('click', function () {
      JG.scores.show({ spel: 'sterker', columns: KOLOMMEN, boards: BOARDS,
                       current: state ? state.mode : (chosenMode() || mode) });
    });
    document.addEventListener('keydown', onKey);
    call('info').then(begin, function (err) {
      ui.wait.textContent = 'Het spel kan de server niet bereiken.';
      JG.noServer(err);
    });
  });
})();
