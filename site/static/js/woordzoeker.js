/*
 * Jelster Woordzoeker - de kant van de browser.
 *
 * Dit script tekent het rooster en stuurt naar de server welke lijn de speler
 * aanwijst (eerste en laatste vakje). De server leest zelf de letters, telt
 * de missers en meet de tijd (site/_app/spel_woordzoeker.py).
 *
 * Eerlijk is eerlijk: het rooster MOET naar de browser, dus een programma zou
 * de woorden kunnen opzoeken. Waar de woorden staan stuurt de server niet
 * mee; de tijd en het aantal missers zijn hier niet te vervalsen.
 *
 * Het gedeelde gereedschap (server aanroepen, vensters, ranglijst) staat in
 * kern.js en is hier bereikbaar als JG.
 */
(function () {
  'use strict';

  var SPEL = 'woordzoeker';
  var KEY_GAME = 'jelster.woordzoeker.spel';      // kaartje, voor na herladen
  var KEY_SIZE = 'jelster.woordzoeker.formaat';   // laatst gekozen formaat
  var MIN_CELL = 22;        // kleiner dan dit is een vakje niet meer aan te tikken
  var MAX_CELL = 56;
  var SIDE_BY_SIDE = '(min-width: 700px)';        // zelfde grens als in woordzoeker.css
  var SIDE_WIDTH = 240;     // ruimte voor de woordenlijst naast het rooster (px)
  var COLOURS = 6;          // aantal kleuren voor gevonden woorden (wz-k0 .. wz-k5)
  var WRONG_MS = 500;       // zo lang blijft een foute keuze rood
  var DRAG_MIN = 10;        // pas na zoveel pixels (of ruim een half vakje) is het slepen

  var SIZE_LABEL = { klein: 'Klein', middel: 'Middel', groot: 'Groot' };
  var SIZE_HINT = {
    klein: 'Lees van links naar rechts, van boven naar beneden of schuin.',
    middel: 'Alle kanten op: ook schuin en achterstevoren.',
    groot: 'Alle kanten op: ook schuin en achterstevoren.'
  };
  var COLUMNS = [
    { key: 'ms', title: 'Tijd', format: function (ms) { return JG.timeExact(ms); } },
    { key: 'misses', title: 'Missers' }
  ];

  var $ = JG.$;
  var make = JG.el;
  var call = JG.api.game(SPEL);

  var el = {};            // veelgebruikte elementen, gevuld in init()
  var info = null;        // antwoord van ?action=info
  var game = emptyGame();
  var cells = [];         // cells[rij][kolom] = het element van dat vakje
  var wordItems = [];     // de <li>'s van de woordenlijst
  var clock = null;
  var busy = false;       // er is een verzoek onderweg: even geen nieuwe zet
  var starting = false;
  var generation = 0;     // telt op bij elk nieuw rooster; oude antwoorden tellen dan niet meer

  // Wat de speler aan het aanwijzen is
  var anchor = null;      // eerste letter bij "tik eerst, tik laatst" ([rij, kolom])
  var hover = null;       // vakje waar de muis boven hangt (voorbeeld van de lijn)
  var drag = null;        // { id, start, end, moved } tijdens het slepen
  var pending = null;     // de lijn die nu bij de server ligt
  var cursor = [0, 0];    // het vakje van het toetsenbord
  var shown = [];         // vakjes die nu als "gekozen" getekend zijn

  function emptyGame() {
    return { token: null, size: 'klein', n: 0, grid: [], words: [], found: {}, foundCount: 0,
             total: 0, seq: 0, misses: 0, finished: false };
  }

  // ---------------------------------------------------------------------
  // Kleine hulpjes
  // ---------------------------------------------------------------------

  function same(a, b) { return !!a && !!b && a[0] === b[0] && a[1] === b[1]; }

  /* De vakjes op de rechte lijn van a naar b, of null als het geen rechte
     lijn is. (De server controleert dit zelf ook.) */
  function lineCells(a, b) {
    var dr = b[0] - a[0];
    var dc = b[1] - a[1];
    if ((dr === 0 && dc === 0) || !(dr === 0 || dc === 0 || Math.abs(dr) === Math.abs(dc))) { return null; }
    var steps = Math.max(Math.abs(dr), Math.abs(dc));
    var sr = dr > 0 ? 1 : (dr < 0 ? -1 : 0);
    var sc = dc > 0 ? 1 : (dc < 0 ? -1 : 0);
    var list = [];
    for (var k = 0; k <= steps; k++) { list.push([a[0] + sr * k, a[1] + sc * k]); }
    return list;
  }

  /* Tijdens het slepen: maak van "ergens in de buurt" een nette rechte lijn
     in de richting die het dichtst bij de vinger ligt. */
  function snap(start, target) {
    var dr = target[0] - start[0];
    var dc = target[1] - start[1];
    if (dr === 0 && dc === 0) { return start; }
    var angle = Math.round(Math.atan2(dr, dc) / (Math.PI / 4)) * (Math.PI / 4);
    var sr = Math.round(Math.sin(angle));
    var sc = Math.round(Math.cos(angle));
    var length = (sr !== 0 && sc !== 0) ? Math.round((Math.abs(dr) + Math.abs(dc)) / 2)
                                        : Math.max(Math.abs(dr), Math.abs(dc));
    var r = start[0] + sr * length;
    var c = start[1] + sc * length;
    while (length > 0 && (r < 0 || c < 0 || r >= game.n || c >= game.n)) {
      length -= 1;
      r = start[0] + sr * length;
      c = start[1] + sc * length;
    }
    return [r, c];
  }

  /* Welk vakje ligt er onder dit punt van het scherm? clamp = buiten het
     rooster telt het dichtstbijzijnde vakje (handig tijdens het slepen). */
  function cellAt(x, y, clamp) {
    var rect = el.board.getBoundingClientRect();
    if (!game.n || !rect.width) { return null; }
    var c = Math.floor((x - rect.left) / (rect.width / game.n));
    var r = Math.floor((y - rect.top) / (rect.height / game.n));
    if (clamp) {
      r = Math.max(0, Math.min(game.n - 1, r));
      c = Math.max(0, Math.min(game.n - 1, c));
    } else if (r < 0 || c < 0 || r >= game.n || c >= game.n) {
      return null;
    }
    return [r, c];
  }

  function letterAt(cell) { return game.grid[cell[0]].charAt(cell[1]); }

  function say(text) { el.status.textContent = text || ''; }

  // ---------------------------------------------------------------------
  // Schermen: laden, startscherm, spel
  // ---------------------------------------------------------------------

  function show(which) {
    el.loading.classList.toggle('u-hide', which !== 'loading');
    el.start.classList.toggle('u-hide', which !== 'start');
    el.play.classList.toggle('u-hide', which !== 'play');
    if (which === 'play') { fit(); }
  }

  function showStart() {
    var playing = !!game.token && !game.finished;
    el.back.classList.toggle('u-hide', !playing);
    show('start');
    var checked = el.sizes.querySelector('input:checked');
    if (checked) { checked.focus(); }
  }

  function buildSizes() {
    var wanted = JG.recall(KEY_SIZE);
    var first = null;
    var chosen = null;
    JG.clear(el.sizes);
    info.sizes.forEach(function (size) {
      var label = make('label', 'p-radio wz-size');
      var input = make('input', 'p-radio__input');
      var text = make('span', 'p-radio__label');
      input.type = 'radio';
      input.name = 'size';
      input.value = size.key;
      input.disabled = !size.available;
      text.id = 'size-' + size.key;
      input.setAttribute('aria-labelledby', text.id);
      text.appendChild(make('strong', null, SIZE_LABEL[size.key] || size.key));
      text.appendChild(document.createTextNode(' — ' + size.n + ' × ' + size.n + ', ' + size.words + ' bieren' +
        (size.available ? '' : ' (te weinig biernamen)')));
      label.appendChild(input);
      label.appendChild(text);
      el.sizes.appendChild(label);
      if (size.available) {
        if (!first) { first = input; }
        if (size.key === wanted) { chosen = input; }
      }
    });
    if (chosen || first) { (chosen || first).checked = true; }
    el.none.classList.toggle('u-hide', info.playable);
    el.startBtn.disabled = !info.playable;
  }

  // ---------------------------------------------------------------------
  // Het rooster tekenen
  // ---------------------------------------------------------------------

  /* Teken het hele spel vanuit wat de server stuurt (nieuw spel, na herladen,
     of als browser en server uit de pas liepen). */
  function draw(state, token) {
    generation += 1;
    busy = false;
    anchor = hover = drag = pending = null;
    shown = [];
    game = emptyGame();
    game.token = token;
    game.size = state.size;
    game.n = state.n;
    game.grid = state.grid;
    game.words = state.words;
    game.total = state.total;
    game.seq = state.seq;
    game.misses = state.misses;
    game.finished = !!state.finished;
    cursor = [Math.min(cursor[0], game.n - 1), Math.min(cursor[1], game.n - 1)];

    var r, c, row, cell;
    cells = [];
    JG.clear(el.board);
    for (r = 0; r < game.n; r++) {
      row = make('div', 'wz-row');
      row.setAttribute('role', 'row');
      cells.push([]);
      for (c = 0; c < game.n; c++) {
        cell = make('span', 'wz-cell', state.grid[r].charAt(c));
        cell.id = 'wz-' + r + '-' + c;
        cell.setAttribute('role', 'gridcell');
        cell.setAttribute('aria-label', state.grid[r].charAt(c) + ', rij ' + (r + 1) + ', kolom ' + (c + 1));
        row.appendChild(cell);
        cells[r].push(cell);
      }
      el.board.appendChild(row);
    }
    el.board.removeAttribute('aria-busy');

    wordItems = [];
    JG.clear(el.words);
    state.words.forEach(function (word) {
      var item = make('li', 'wz-word');
      item.appendChild(make('span', 'wz-word__dot'));
      item.appendChild(make('span', 'wz-word__name', word.name));
      item.appendChild(make('span', 'wz-word__len', String(word.len)));
      el.words.appendChild(item);
      wordItems.push(item);
    });
    state.found.forEach(function (hit) { markFound(hit.word, hit.cells); });

    el.hint.textContent = SIZE_HINT[state.size] || '';
    say(game.finished ? 'Alle bieren gevonden.' : 'Sleep over een woord, of tik op de eerste en dan op de laatste letter.');
    stats();
    clock.set(state.ms, !game.finished);
    show('play');
    paint();
  }

  function stats() {
    el.found.textContent = game.foundCount + '/' + game.total;
    el.misses.textContent = String(game.misses);
  }

  function markFound(index, list) {
    if (game.found[index]) { return; }
    var colour = 'wz-k' + (index % COLOURS);
    game.found[index] = list;
    game.foundCount += 1;
    list.forEach(function (pos) {
      var cell = cells[pos[0]][pos[1]];
      // Kruisen twee woorden, dan krijgt het vakje de kleur van het laatste.
      if (cell.wzColour) { cell.classList.remove(cell.wzColour); }
      cell.wzColour = colour;
      cell.classList.add('is-found');
      cell.classList.add(colour);
    });
    var item = wordItems[index];
    if (item) {
      item.classList.add('is-found');
      item.classList.add(colour);
      item.appendChild(make('span', 'u-off-screen', ' (gevonden)'));
    }
  }

  /* Maak het rooster zo groot als past: zo breed als het scherm, maar ook
     niet hoger dan het scherm (telefoon op zijn kant). */
  function fit() {
    if (!game.n || el.play.classList.contains('u-hide')) { return; }
    var wide = window.matchMedia && window.matchMedia(SIDE_BY_SIDE).matches;
    var width = el.play.clientWidth - (wide ? SIDE_WIDTH : 0);
    var top = el.wrap.getBoundingClientRect().top + (window.pageYOffset || 0);
    var height = window.innerHeight - top - 12;
    var size = Math.min(width, Math.max(height, game.n * MIN_CELL), game.n * MAX_CELL);
    var cell = Math.max(1, Math.floor(size / game.n));
    el.board.style.width = (cell * game.n) + 'px';
    el.board.style.height = (cell * game.n) + 'px';
    el.board.style.fontSize = Math.max(11, Math.round(cell * 0.6)) + 'px';
  }

  /* Teken de lijn die de speler nu aanwijst, en het vakje van het toetsenbord. */
  function paint() {
    var line = null;
    var target;
    if (pending) {
      line = pending;
    } else if (drag) {
      line = lineCells(drag.start, drag.end) || [drag.start];
    } else if (anchor) {
      target = hover || cursor;
      line = (target && lineCells(anchor, target)) || [anchor];
    }
    shown.forEach(function (cell) { cell.classList.remove('is-sel'); cell.classList.remove('is-anchor'); });
    shown = [];
    (line || []).forEach(function (pos) {
      var cell = cells[pos[0]] && cells[pos[0]][pos[1]];
      if (cell) { cell.classList.add('is-sel'); shown.push(cell); }
    });
    if (anchor && !pending && !drag && cells[anchor[0]]) { cells[anchor[0]][anchor[1]].classList.add('is-anchor'); }
    var old = el.board.querySelector('.is-cursor');
    if (old) { old.classList.remove('is-cursor'); }
    if (cells[cursor[0]] && cells[cursor[0]][cursor[1]]) {
      cells[cursor[0]][cursor[1]].classList.add('is-cursor');
      el.board.setAttribute('aria-activedescendant', cells[cursor[0]][cursor[1]].id);
    }
  }

  function wrong(list) {
    var marked = [];
    (list || []).forEach(function (pos) {
      var cell = cells[pos[0]] && cells[pos[0]][pos[1]];
      if (cell) { cell.classList.add('is-wrong'); marked.push(cell); }
    });
    window.setTimeout(function () {
      marked.forEach(function (cell) { cell.classList.remove('is-wrong'); });
    }, WRONG_MS);
  }

  // ---------------------------------------------------------------------
  // Aanwijzen: slepen, tikken en toetsenbord
  // ---------------------------------------------------------------------

  function canPlay() { return !!game.token && !game.finished && !busy; }

  /* Een tik (of Enter/spatie) op een vakje: de eerste keer onthouden we de
     eerste letter, de tweede keer sturen we de lijn naar de server. */
  function tap(cell) {
    if (!canPlay()) { return; }
    if (!anchor) {
      anchor = cell;
      say('Eerste letter: ' + letterAt(cell) + '. Kies nu de laatste letter.');
    } else if (same(anchor, cell)) {
      anchor = null;
      say('Keuze gewist.');
    } else if (lineCells(anchor, cell)) {
      var from = anchor;
      anchor = null;
      attempt(from, cell);
      return;
    } else {
      anchor = cell;
      say('Dat is geen rechte lijn. Nieuwe eerste letter: ' + letterAt(cell) + '.');
    }
    paint();
  }

  function onPointerDown(event) {
    if (!canPlay() || drag || (event.pointerType === 'mouse' && event.button !== 0)) { return; }
    var cell = cellAt(event.clientX, event.clientY, false);
    if (!cell) { return; }
    drag = { id: event.pointerId, start: cell, end: cell, moved: false, x: event.clientX, y: event.clientY };
    try { el.board.setPointerCapture(event.pointerId); } catch (e) { /* oudere browser */ }
    cursor = cell;
    hover = null;
    paint();
  }

  /* Is de vinger (of muis) ver genoeg verschoven om het slepen te noemen?
     Een tik waarbij je vinger een paar pixels wiebelt, net over de rand van
     een vakje, mag geen misser opleveren. */
  function farEnough(event) {
    var dx = event.clientX - drag.x;
    var dy = event.clientY - drag.y;
    var need = Math.max(DRAG_MIN, el.board.getBoundingClientRect().width / game.n * 0.6);
    return dx * dx + dy * dy >= need * need;
  }

  function onPointerMove(event) {
    var cell;
    if (drag) {
      if (event.pointerId !== drag.id) { return; }
      if (!drag.moved && !farEnough(event)) { return; }
      cell = snap(drag.start, cellAt(event.clientX, event.clientY, true));
      if (!same(cell, drag.end)) {
        drag.end = cell;
        drag.moved = true;
        paint();
      }
    } else if (anchor && event.pointerType === 'mouse' && canPlay()) {
      // Met de muis: laat alvast zien welke lijn het wordt.
      cell = cellAt(event.clientX, event.clientY, false);
      cell = cell ? snap(anchor, cell) : null;
      if (!same(cell, hover) && (cell || hover)) {
        hover = cell;
        paint();
      }
    }
  }

  function onPointerUp(event) {
    if (!drag || event.pointerId !== drag.id) { return; }
    var done = drag;
    drag = null;
    try { el.board.releasePointerCapture(event.pointerId); } catch (e) { /* niet erg */ }
    if (!done.moved) {
      tap(done.start);                       // niet gesleept: het was een tik
    } else if (!same(done.start, done.end)) {
      anchor = null;
      attempt(done.start, done.end);
    } else {
      paint();                               // heen en terug gesleept: niets doen
    }
  }

  function onPointerCancel(event) {
    if (drag && event.pointerId === drag.id) { drag = null; paint(); }
  }

  function onKeyDown(event) {
    var key = event.key;
    var move = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1],
                 Up: [-1, 0], Down: [1, 0], Left: [0, -1], Right: [0, 1] }[key];
    if (!game.n) { return; }
    if (move) {
      event.preventDefault();
      cursor = [Math.max(0, Math.min(game.n - 1, cursor[0] + move[0])),
                Math.max(0, Math.min(game.n - 1, cursor[1] + move[1]))];
      hover = null;
      paint();
    } else if (key === 'Enter' || key === ' ' || key === 'Spacebar') {
      event.preventDefault();
      tap(cursor);
    } else if ((key === 'Escape' || key === 'Esc') && anchor) {
      anchor = null;
      say('Keuze gewist.');
      paint();
    }
  }

  // ---------------------------------------------------------------------
  // Praten met de server
  // ---------------------------------------------------------------------

  /* Stuur de aangewezen lijn naar de server. Die zegt of het een woord is. */
  function attempt(from, to) {
    if (!canPlay()) { paint(); return; }
    var mine = generation;
    busy = true;
    pending = lineCells(from, to);
    hover = null;
    el.board.setAttribute('aria-busy', 'true');
    paint();
    // retry mag: de server herkent dezelfde zet aan het volgnummer.
    call('find', { game: game.token, seq: game.seq, from: from, to: to }, { retry: 2 }).then(function (data) {
      if (mine !== generation) { return; }
      var line = pending;
      busy = false;
      pending = null;
      el.board.removeAttribute('aria-busy');
      JG.notice(null);                       // een oude foutmelding hoeft niet te blijven staan
      game.seq = data.seq;
      game.misses = data.misses;
      if (data.found) {
        markFound(data.word, data.cells);
        say('Gevonden: ' + game.words[data.word].name + '!');
      } else if (data.already) {
        say('Dat bier had je al gevonden.');
      } else {
        wrong(line);
        say('Dat is geen bier van de lijst. Zoek verder!');
      }
      stats();
      paint();
      if (data.finished) { finish(data); }
    }, function (err) {
      if (mine !== generation) { return; }
      busy = false;
      pending = null;
      el.board.removeAttribute('aria-busy');
      paint();
      problem(err);
    });
  }

  function problem(err) {
    if (err.code === 'unknown_game') {
      // Het spel is op de server opgeruimd: bied een nieuw spel aan.
      JG.remember(KEY_GAME, null);
      game = emptyGame();
      clock.set(0, false);
      showStart();
      JG.notice('Dit spel bestaat niet meer. Start een nieuw spel.', 'caution');
    } else if (err.status === 409 && err.data && err.data.state) {
      // Browser en server liepen niet gelijk: teken opnieuw vanuit de echte stand.
      var token = game.token;
      draw(err.data.state, token);
      say('Het rooster is bijgewerkt.');
      if (err.data.state.finished) { resume(token); }
    } else if (err.code === 'no_api') {
      JG.noServer(err);
    } else {
      JG.notice(err.message);
    }
  }

  function startGame() {
    var checked = el.sizes.querySelector('input:checked');
    if (starting || !checked) { return; }
    starting = true;
    el.startBtn.disabled = true;
    JG.notice(null);
    call('new', { size: checked.value }).then(function (data) {
      starting = false;
      el.startBtn.disabled = false;
      JG.remember(KEY_GAME, data.game);
      JG.remember(KEY_SIZE, data.size);
      draw(data, data.game);
      el.board.focus();
    }, function (err) {
      starting = false;
      el.startBtn.disabled = !info.playable;
      if (err.code === 'no_api') { JG.noServer(err); } else { JG.notice(err.message); }
    });
  }

  /* Haal een spel op dat al bezig was (na herladen van de pagina). */
  function resume(token) {
    var mine = generation;
    call('state', { game: token }, { retry: 1 }).then(function (state) {
      if (mine !== generation) { return; }
      draw(state, token);
      if (state.finished) { finish(state); }
    }, function (err) {
      if (mine !== generation) { return; }
      if (err.code === 'unknown_game') {
        JG.remember(KEY_GAME, null);
        game = emptyGame();
        showStart();
        JG.notice('Je vorige spel bestaat niet meer. Start een nieuw spel.', 'caution');
      } else {
        if (!game.token) { showStart(); }
        if (err.code === 'no_api') { JG.noServer(err); } else { JG.notice(err.message); }
      }
    });
  }

  function finish(data) {
    var extra = null;
    game.finished = true;
    anchor = hover = drag = null;
    clock.set(data.ms, false);
    paint();
    say('Alle bieren gevonden.');
    if (data.eligible === false) {
      extra = make('p', 'jg-result__note',
        'Dat ging sneller dan een mens kan zoeken. Deze uitslag komt daarom niet op de ranglijst.');
    }
    JG.finish({
      spel: SPEL, token: game.token,
      title: 'Proost, alles gevonden!',
      summary: 'Je vond alle ' + game.total + ' bieren in ' + JG.timeExact(data.ms) + ' met ' +
        data.misses + (data.misses === 1 ? ' misser.' : ' missers.'),
      info: data, columns: COLUMNS, extra: extra, again: showStart
    });
  }

  function showScores() {
    JG.scores.show({
      spel: SPEL, columns: COLUMNS,
      boards: info.sizes.map(function (size) {
        return { key: size.key, label: (SIZE_LABEL[size.key] || size.key) + ' (' + size.n + ' × ' + size.n + ')' };
      }),
      current: game.token ? game.size : (JG.recall(KEY_SIZE) || 'klein')
    });
  }

  // ---------------------------------------------------------------------
  // Begin
  // ---------------------------------------------------------------------

  function init() {
    el = {
      loading: $('loading'), start: $('start'), play: $('play'), wrap: $('board-wrap'), board: $('board'),
      words: $('words'), status: $('status'), hint: $('hint-dirs'), sizes: $('size-options'),
      none: $('start-none'), startBtn: $('btn-start'), back: $('btn-back'),
      found: $('stat-found'), misses: $('stat-misses')
    };
    clock = JG.clock($('stat-time'));

    if (!JG.supported()) {
      el.loading.textContent = 'Je browser is te oud voor dit spel. Probeer een nieuwere browser.';
      return;
    }

    $('form-new').addEventListener('submit', function (event) { event.preventDefault(); startGame(); });
    el.back.addEventListener('click', function () { show('play'); el.board.focus(); });
    $('btn-new').addEventListener('click', function () { if (info) { showStart(); } });
    $('btn-scores').addEventListener('click', function () { if (info) { showScores(); } });

    if (window.PointerEvent) {
      el.board.addEventListener('pointerdown', onPointerDown);
      el.board.addEventListener('pointermove', onPointerMove);
      el.board.addEventListener('pointerup', onPointerUp);
      el.board.addEventListener('pointercancel', onPointerCancel);
      el.board.addEventListener('pointerleave', function () {
        if (hover && !drag) { hover = null; paint(); }
      });
    } else {
      // Heel oude browser: slepen kan niet, tikken (eerste en laatste letter) wel.
      el.board.addEventListener('click', function (event) {
        var cell = cellAt(event.clientX, event.clientY, false);
        if (cell) { cursor = cell; tap(cell); }
      });
    }
    el.board.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', fit);
    window.addEventListener('orientationchange', function () { window.setTimeout(fit, 200); });

    call('info', null, { retry: 1 }).then(function (data) {
      var token = JG.recall(KEY_GAME);
      info = data;
      buildSizes();
      if (token) { resume(token); } else { showStart(); }
    }, function (err) {
      el.loading.textContent = 'Het spel kan nu niet geladen worden.';
      JG.noServer(err);
    });
  }

  JG.ready(init);
})();
