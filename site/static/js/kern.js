/*
 * Jelster Games - gedeeld gereedschap voor alle spelletjes (window.JG).
 *
 * Elk spel heeft een eigen script (memory.js, quiz.js, ...) dat alleen het
 * spel zelf regelt. Alles wat ze gemeen hebben staat hier: praten met de
 * server, vensters, meldingen, de ranglijst en het "je bent klaar"-venster.
 *
 * Belangrijk: de server is de baas. Dit script (en de spelscripts) krijgen
 * nooit iets te zien wat de speler nog niet mag weten.
 *
 * Geen bibliotheken, geen bouwstap: gewoon JavaScript dat elke browser snapt.
 * Uitleg voor wie een spel wil maken: docs/SPEL_MAKEN.md
 */
(function () {
  'use strict';

  var JG = window.JG = {};
  var KEY_API = 'jelster.api';
  var KEY_NAME = 'jelster.naam';
  var KEY_SEEN = 'jelster.uitslag-gezien';   // van dit spel is de uitslag al weggeklikt
  var REQUEST_TIMEOUT_MS = 15000;

  // ---------------------------------------------------------------------
  // Kleine hulpjes
  // ---------------------------------------------------------------------

  JG.$ = function (id) { return document.getElementById(id); };

  /* Maak een element. De tekst gaat er altijd als gewone tekst in
     (textContent), dus nooit als HTML: veilig voor namen van spelers. */
  JG.el = function (tag, className, text) {
    var node = document.createElement(tag);
    if (className) { node.className = className; }
    if (text !== undefined && text !== null) { node.textContent = text; }
    return node;
  };

  JG.clear = function (node) {
    while (node.firstChild) { node.removeChild(node.firstChild); }
  };

  /* Onthouden in de browser (localStorage). null = vergeten. */
  JG.remember = function (key, value) {
    try {
      if (value === null) { window.localStorage.removeItem(key); }
      else { window.localStorage.setItem(key, value); }
    } catch (e) { /* privemodus: dan onthouden we het niet */ }
  };

  JG.recall = function (key) {
    try { return window.localStorage.getItem(key); } catch (e) { return null; }
  };

  JG.now = function () {
    return (window.performance && performance.now) ? performance.now() : Date.now();
  };

  /* 83000 -> "1:23" */
  JG.time = function (ms) {
    var total = Math.max(0, Math.floor(ms / 1000));
    var seconds = total % 60;
    return Math.floor(total / 60) + ':' + (seconds < 10 ? '0' : '') + seconds;
  };

  /* 83400 -> "1:23,4" */
  JG.timeExact = function (ms) {
    var tenths = Math.max(0, Math.round(ms / 100));
    var seconds = Math.floor((tenths % 600) / 10);
    return Math.floor(tenths / 600) + ':' + (seconds < 10 ? '0' : '') + seconds + ',' + (tenths % 10);
  };

  JG.date = function (seconds) {
    if (!seconds) { return ''; }
    var d = new Date(seconds * 1000);
    return d.getDate() + '-' + (d.getMonth() + 1) + '-' + d.getFullYear();
  };

  /* Pad naar de hoofdmap van de site (staat op <body data-root="../">). */
  JG.root = function () {
    return document.body.getAttribute('data-root') || '../';
  };

  JG.ready = function (fn) {
    if (document.readyState === 'loading') { document.addEventListener('DOMContentLoaded', fn); }
    else { fn(); }
  };

  JG.supported = function () {
    return !!(window.fetch && window.Promise);
  };

  // ---------------------------------------------------------------------
  // Praten met de server
  // ---------------------------------------------------------------------

  var apiUrl = null;
  var apiSearch = null;

  function problem(code, message, status) {
    var err = new Error(message);
    err.code = code;
    err.status = status;
    return err;
  }

  function fetchJson(url, body) {
    var options = { cache: 'no-store', credentials: 'same-origin' };
    var timer = null;
    if (body) {
      options.method = 'POST';
      options.headers = { 'Content-Type': 'application/json' };
      options.body = JSON.stringify(body);
    }
    if (window.AbortController) {
      var controller = new AbortController();
      options.signal = controller.signal;
      timer = window.setTimeout(function () { controller.abort(); }, REQUEST_TIMEOUT_MS);
    }
    function stop() { if (timer) { window.clearTimeout(timer); timer = null; } }
    return window.fetch(url, options).then(function (response) {
      return response.text().then(function (text) {
        var data = null;
        stop();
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
    }).then(null, function (err) {
      stop();
      if (err && err.code) { throw err; }
      // Geen antwoord, of de verbinding viel weg tijdens het antwoord.
      throw problem('network', 'Geen verbinding met de server. Controleer je internet.', 0);
    });
  }

  /* Zoek uit op welk adres de server bereikbaar is. Op Strato kan dat de map
     "api" zijn of de map "cgi-bin"; we proberen de adressen uit
     <meta name="jelster-api"> op volgorde. */
  function findApi() {
    if (apiUrl) { return Promise.resolve(apiUrl); }
    if (apiSearch) { return apiSearch; }
    var meta = document.querySelector('meta[name="jelster-api"]');
    var list = (meta ? meta.getAttribute('content') : '').split(/\s+/).filter(Boolean);
    var cached = null;
    var lastError = null;
    try { cached = window.sessionStorage.getItem(KEY_API); } catch (e) { cached = null; }
    if (cached && list.indexOf(cached) > 0) {
      list.splice(list.indexOf(cached), 1);
      list.unshift(cached);
    }
    var index = 0;
    function next() {
      if (index >= list.length) {
        apiSearch = null;
        var err = problem('no_api', 'Het spel kan de server niet bereiken.', 0);
        // Gaf de server zelf een duidelijke foutmelding? Die is nuttiger.
        if (lastError && lastError.data) { err.message = lastError.message; err.detail = lastError; }
        return Promise.reject(err);
      }
      var candidate = list[index++];
      return fetchJson(candidate + '?action=ping').then(function () {
        apiUrl = candidate;
        try { window.sessionStorage.setItem(KEY_API, candidate); } catch (e) { /* niet erg */ }
        return candidate;
      }, function (err) {
        if (err.data) { lastError = err; }
        return next();
      });
    }
    apiSearch = next();
    return apiSearch;
  }

  function wait(ms) {
    return new Promise(function (resolve) { window.setTimeout(resolve, ms); });
  }

  JG.api = {
    find: findApi,

    /* Roep een actie van een spel aan.
         spel     'memory', 'quiz', ...
         action   naam van de actie
         body     object dat als JSON wordt meegestuurd (POST) of null (GET)
         options  { query: 'a=1&b=2', retry: 2 }
       retry: zo vaak opnieuw proberen bij een haperende verbinding. Gebruik
       dit alleen voor acties die de server veilig dubbel mag krijgen.
       Geeft een Promise met het antwoord. Bij een fout: err.code,
       err.message (Nederlands, mag je tonen), err.status en err.data. */
    call: function (spel, action, body, options) {
      options = options || {};
      var attempt = 0;
      function go() {
        return findApi().then(function (base) {
          var url = base + '?spel=' + encodeURIComponent(spel) + '&action=' + encodeURIComponent(action) +
            (options.query ? '&' + options.query : '');
          return fetchJson(url, body);
        }).then(null, function (err) {
          if (err.code === 'network' && attempt < (options.retry || 0)) {
            attempt += 1;
            return wait(700 * attempt).then(go);
          }
          throw err;
        });
      }
      return go();
    },

    /* Hetzelfde, maar met de naam van het spel alvast ingevuld. */
    game: function (spel) {
      return function (action, body, options) { return JG.api.call(spel, action, body, options); };
    }
  };

  // ---------------------------------------------------------------------
  // Meldingen: een balkje bovenaan dat over de pagina heen ligt (zodat het
  // speelveld niet verspringt)
  // ---------------------------------------------------------------------

  var toast = null;

  JG.notice = function (message, kind, linkText, linkHref) {
    if (!toast) {
      toast = JG.el('div', 'jg-toast u-hide');
      toast.setAttribute('role', 'alert');
      document.body.appendChild(toast);
    }
    JG.clear(toast);
    if (!message) { toast.classList.add('u-hide'); return; }
    var box = JG.el('div', 'p-notification--' + (kind || 'negative'));
    var content = JG.el('div', 'p-notification__content');
    var text = JG.el('p', 'p-notification__message', message);
    if (linkText) {
      text.appendChild(document.createTextNode(' '));
      var link = JG.el('a', null, linkText);
      link.href = linkHref;
      text.appendChild(link);
    }
    content.appendChild(text);
    box.appendChild(content);
    var close = JG.el('button', 'p-notification__close', 'Melding sluiten');
    close.type = 'button';
    close.addEventListener('click', function () { JG.notice(null); });
    box.appendChild(close);
    toast.appendChild(box);
    toast.classList.remove('u-hide');
  };

  /* Standaardmelding als de server niet gevonden wordt. */
  JG.noServer = function (err) {
    JG.notice((err && err.detail) ? err.message : 'Het spel kan de server niet bereiken. Probeer het later opnieuw.',
      'negative', 'Beheerder? Open de installatiecontrole.', JG.root() + 'check.html');
  };

  // ---------------------------------------------------------------------
  // Vensters (Vanilla "p-modal": het framework levert alleen de opmaak,
  // openen en sluiten doen we hier zelf)
  // ---------------------------------------------------------------------

  var openModal = null;
  var lastFocus = null;

  function focusable(modal) {
    var nodes = modal.querySelectorAll('button, [href], input, select, textarea');
    var list = [];
    for (var i = 0; i < nodes.length; i++) {
      if (!nodes[i].disabled && nodes[i].offsetParent !== null) { list.push(nodes[i]); }
    }
    return list;
  }

  JG.modal = {
    open: function (modal, focusTarget) {
      if (openModal && openModal !== modal) { openModal.classList.add('u-hide'); }
      else if (!openModal) { lastFocus = document.activeElement; }
      openModal = modal;
      modal.classList.remove('u-hide');
      document.body.classList.add('jg-has-modal');
      var items = focusable(modal);
      var target = focusTarget || items[1] || items[0];
      if (target) { target.focus(); }
    },
    close: function () {
      if (!openModal) { return; }
      openModal.classList.add('u-hide');
      openModal = null;
      document.body.classList.remove('jg-has-modal');
      if (lastFocus && lastFocus.focus && document.body.contains(lastFocus)) { lastFocus.focus(); }
      lastFocus = null;
    },
    current: function () { return openModal; }
  };

  function isSticky(modal) { return modal.hasAttribute('data-sticky'); }

  document.addEventListener('keydown', function (event) {
    if (!openModal) { return; }
    if (event.key === 'Escape' || event.key === 'Esc') {
      event.preventDefault();
      if (!isSticky(openModal)) { JG.modal.close(); }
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
  });

  // Sluiten met een knop (data-close) of door naast het venster te tikken.
  // Het indrukken moet ook naast het venster begonnen zijn: tekst selecteren
  // en buiten het venster loslaten sluit dus niets.
  var pressedOn = null;
  document.addEventListener('mousedown', function (event) { pressedOn = event.target; });
  document.addEventListener('touchstart', function (event) { pressedOn = event.target; }, { passive: true });
  document.addEventListener('click', function (event) {
    var target = event.target;
    if (!openModal) { return; }
    if (target.hasAttribute && target.hasAttribute('data-close')) { JG.modal.close(); return; }
    if (target === openModal && pressedOn === openModal && !isSticky(openModal)) { JG.modal.close(); }
  });

  /* Bouw een venster. options: { title, sticky, wide }
     sticky = sluit niet per ongeluk (naast het venster tikken of Esc).
     Geeft { root, title, body, footer, open(focus), close(), button(...) }. */
  var dialogCount = 0;
  JG.dialog = function (options) {
    options = options || {};
    dialogCount += 1;
    var root = JG.el('div', 'p-modal u-hide');
    if (options.sticky) { root.setAttribute('data-sticky', ''); }
    var section = JG.el('section', 'p-modal__dialog jg-dialog' + (options.wide ? ' jg-dialog--wide' : ''));
    var titleId = 'jg-dialog-title-' + dialogCount;
    section.setAttribute('role', 'dialog');
    section.setAttribute('aria-modal', 'true');
    section.setAttribute('aria-labelledby', titleId);
    var header = JG.el('header', 'p-modal__header');
    var title = JG.el('h2', 'p-modal__title', options.title || '');
    title.id = titleId;
    header.appendChild(title);
    var x = JG.el('button', 'p-modal__close', 'Sluiten');
    x.type = 'button';
    x.setAttribute('data-close', '');
    x.setAttribute('aria-label', 'Sluiten');
    header.appendChild(x);
    var body = JG.el('div', 'jg-dialog__body');
    var footer = JG.el('footer', 'p-modal__footer');
    section.appendChild(header);
    section.appendChild(body);
    section.appendChild(footer);
    root.appendChild(section);
    document.body.appendChild(root);
    var dialog = {
      root: root, title: title, body: body, footer: footer,
      open: function (focusTarget) { JG.modal.open(root, focusTarget); },
      close: function () { if (openModal === root) { JG.modal.close(); } },
      /* Knop onderin. kind: 'positive' (geel) of leeg (gewoon).
         Zonder onClick sluit de knop het venster. */
      button: function (label, kind, onClick) {
        var b = JG.el('button', (kind === 'positive' ? 'p-button--positive' : 'p-button') + ' u-no-margin--bottom', label);
        b.type = 'button';
        if (onClick) { b.addEventListener('click', onClick); }
        else { b.setAttribute('data-close', ''); }
        footer.appendChild(b);
        return b;
      }
    };
    return dialog;
  };

  // ---------------------------------------------------------------------
  // Ranglijst
  // ---------------------------------------------------------------------

  /* Maak een tabel van de regels die de server stuurt.
     columns: [{ key: 'moves', title: 'Beurten', format: function (waarde, rij) {...} }]
     highlight: plaats (1 = bovenste) die geel gemarkeerd wordt. */
  function scoreTable(rows, columns, highlight) {
    if (!rows || !rows.length) {
      return JG.el('p', 'jg-scores__empty', 'Nog geen scores op deze lijst. Wees de eerste!');
    }
    var wrap = JG.el('div', 'jg-scores-wrap');
    var table = JG.el('table', 'jg-scores');
    var head = JG.el('thead');
    var headRow = JG.el('tr');
    function th(text, cls) {
      var cell = JG.el('th', cls, text);
      cell.scope = 'col';
      headRow.appendChild(cell);
    }
    th('#', 'jg-scores__num');
    th('Naam', null);
    columns.forEach(function (column) { th(column.title, 'jg-scores__num'); });
    th('Datum', 'jg-scores__num jg-scores__date');
    head.appendChild(headRow);
    table.appendChild(head);
    var body = JG.el('tbody');
    rows.forEach(function (row, i) {
      var tr = JG.el('tr', highlight === i + 1 ? 'is-you' : null);
      tr.appendChild(JG.el('td', 'jg-scores__num', String(i + 1)));
      tr.appendChild(JG.el('td', 'jg-scores__name', row.name));
      columns.forEach(function (column) {
        var value = row[column.key];
        tr.appendChild(JG.el('td', 'jg-scores__num', column.format ? column.format(value, row) : String(value)));
      });
      tr.appendChild(JG.el('td', 'jg-scores__num jg-scores__date', JG.date(row.at)));
      body.appendChild(tr);
    });
    table.appendChild(body);
    wrap.appendChild(table);
    return wrap;
  }

  var scoresDialog = null;

  JG.scores = {
    table: scoreTable,

    /* Toon het ranglijstvenster.
         spel      naam van het spel
         columns   zie scoreTable
         boards    [{ key: 'bier-8', label: 'Bier bij spreuk, 16 kaarten' }, ...]
         current   key van het bord dat als eerste getoond wordt */
    show: function (options) {
      if (!scoresDialog) {
        scoresDialog = JG.dialog({ title: 'Ranglijst' });
        scoresDialog.field = JG.el('div', 'jg-scorepick');
        var label = JG.el('label', null, 'Welke lijst');
        label.setAttribute('for', 'jg-scores-board');
        scoresDialog.select = JG.el('select');
        scoresDialog.select.id = 'jg-scores-board';
        scoresDialog.field.appendChild(label);
        scoresDialog.field.appendChild(scoresDialog.select);
        scoresDialog.list = JG.el('div');
        scoresDialog.list.setAttribute('aria-live', 'polite');
        scoresDialog.body.appendChild(scoresDialog.field);
        scoresDialog.body.appendChild(scoresDialog.list);
        scoresDialog.button('Sluiten');
        scoresDialog.select.addEventListener('change', function () { scoresDialog.load(); });
      }
      var d = scoresDialog;
      var request = 0;
      JG.clear(d.select);
      options.boards.forEach(function (board) {
        var option = JG.el('option', null, board.label);
        option.value = board.key;
        d.select.appendChild(option);
      });
      if (options.current) { d.select.value = options.current; }
      if (!d.select.value && options.boards.length) { d.select.value = options.boards[0].key; }
      d.field.classList.toggle('u-hide', options.boards.length < 2);
      d.load = function () {
        var mine = ++request;       // een trager, ouder antwoord telt niet meer
        var key = d.select.value;
        JG.clear(d.list);
        d.list.appendChild(JG.el('p', 'jg-scores__empty', 'Ranglijst laden…'));
        JG.api.call(options.spel, 'scores', null, { query: 'bord=' + encodeURIComponent(key), retry: 1 })
          .then(function (data) {
            if (mine !== request) { return; }
            JG.clear(d.list);
            d.list.appendChild(scoreTable(data.scores, options.columns));
          }, function (err) {
            if (mine !== request) { return; }
            JG.clear(d.list);
            d.list.appendChild(JG.el('p', 'jg-scores__empty', err.message));
          });
      };
      d.open(options.boards.length > 1 ? d.select : null);
      d.load();
    }
  };

  // ---------------------------------------------------------------------
  // "Je bent klaar": uitslag tonen en naam insturen voor de ranglijst
  // ---------------------------------------------------------------------

  var finishDialog = null;

  /* options:
       spel      naam van het spel
       token     het kaartje van het afgelopen spel
       title     kop van het venster ("Proost, alles gevonden!")
       summary   een zin met de uitslag
       info      wat de server stuurde: { rank, can_save, top, score_saved }
       columns   kolommen van de ranglijst (zie JG.scores.table)
       again     functie voor de knop "Nog een keer"
       extra     (optioneel) element dat onder de uitslag komt
     Het venster sluit niet per ongeluk: alleen met een knop. */
  JG.finish = function (options) {
    if (!finishDialog) {
      var d = finishDialog = JG.dialog({ title: '', sticky: true });
      d.summary = JG.el('p', 'jg-result');
      d.extra = JG.el('div');
      d.form = JG.el('form', 'u-hide');
      var label = JG.el('label', null, 'Jouw naam voor de ranglijst');
      label.setAttribute('for', 'jg-score-name');
      d.name = JG.el('input');
      d.name.type = 'text';
      d.name.id = 'jg-score-name';
      d.name.maxLength = 20;
      d.name.required = true;
      d.name.setAttribute('autocomplete', 'nickname');
      d.save = JG.el('button', 'p-button--positive', 'Op de ranglijst zetten');
      d.save.type = 'submit';
      d.form.appendChild(label);
      d.form.appendChild(d.name);
      d.form.appendChild(JG.el('p', 'p-form-help-text', 'Maximaal 20 tekens. De naam is voor iedereen zichtbaar.'));
      d.form.appendChild(d.save);
      d.note = JG.el('p', 'jg-result__note u-hide');
      d.note.tabIndex = -1;
      d.scores = JG.el('div');
      d.body.appendChild(d.summary);
      d.body.appendChild(d.extra);
      d.body.appendChild(d.note);
      d.body.appendChild(d.form);
      d.body.appendChild(d.scores);
      d.button('Sluiten');
      d.again = d.button('Nog een keer', 'positive', function () { if (d.onAgain) { d.onAgain(); } });
      d.form.addEventListener('submit', function (event) {
        event.preventDefault();
        if (d.onSave) { d.onSave(); }
      });
      // Klikt de speler de uitslag weg, dan komt hij na het verversen van
      // de pagina niet opnieuw in beeld.
      d.root.addEventListener('click', function (event) {
        var node = event.target;
        while (node && node !== d.root) {
          if (node.hasAttribute && node.hasAttribute('data-close')) {
            if (d.token) { JG.remember(KEY_SEEN, d.token); }
            return;
          }
          node = node.parentNode;
        }
      });
    }
    var dlg = finishDialog;
    var info = options.info || {};
    if (options.token && JG.recall(KEY_SEEN) === options.token) { return dlg; }
    dlg.token = options.token || null;

    function say(text) {
      dlg.note.textContent = text;
      dlg.note.classList.toggle('u-hide', !text);
    }

    function showSaved(data) {
      dlg.form.classList.add('u-hide');
      say(data.rank ? 'Opgeslagen! Je staat op plaats ' + data.rank + '.' : 'Opgeslagen!');
      JG.clear(dlg.scores);
      dlg.scores.appendChild(scoreTable(data.scores, options.columns, data.rank));
      // Bovenaan blijven, zodat de bevestiging en de top van de lijst in beeld zijn.
      dlg.note.focus();
      if (dlg.body.parentNode.scrollTo) { dlg.body.parentNode.scrollTo(0, 0); }
    }

    dlg.title.textContent = options.title || 'Klaar!';
    dlg.summary.textContent = options.summary || '';
    JG.clear(dlg.extra);
    if (options.extra) { dlg.extra.appendChild(options.extra); }
    JG.clear(dlg.scores);
    say('');
    dlg.form.classList.add('u-hide');
    dlg.save.disabled = false;
    dlg.onAgain = function () { dlg.close(); if (options.again) { options.again(); } };
    dlg.onSave = function () {
      var name = dlg.name.value.replace(/\s+/g, ' ').trim();
      if (!name) { dlg.name.focus(); return; }
      dlg.save.disabled = true;
      JG.api.call(options.spel, 'score', { game: options.token, name: name }).then(function (data) {
        JG.remember(KEY_NAME, name);
        showSaved(data);
      }, function (err) {
        dlg.save.disabled = false;
        say(err.message);
        if (err.code === 'already_saved' || err.code === 'implausible' || err.code === 'unknown_game') {
          dlg.form.classList.add('u-hide');
        }
      });
    };

    if (info.can_save) {
      say(info.top ? 'Dat is goed voor plaats ' + info.rank + ' op de ranglijst.'
                   : 'Je komt op plaats ' + info.rank + ' van de ranglijst.');
      dlg.name.value = JG.recall(KEY_NAME) || '';
      dlg.form.classList.remove('u-hide');
      dlg.open(dlg.name);
    } else {
      if (info.score_saved) { say('Je score staat op de ranglijst.'); }
      dlg.open(dlg.again);
    }
    return dlg;
  };

  // ---------------------------------------------------------------------
  // Klok die meeloopt met de tijd van de server
  // ---------------------------------------------------------------------

  /* var klok = JG.clock(element);  klok.set(ms, loopt);  klok.ms() */
  JG.clock = function (node) {
    var base = 0;
    var start = 0;
    var running = false;
    var timer = null;
    function value() { return running ? base + (JG.now() - start) : base; }
    function draw() { node.textContent = JG.time(value()); }
    return {
      set: function (ms, isRunning) {
        base = ms || 0;
        start = JG.now();
        running = !!isRunning;
        if (timer) { window.clearInterval(timer); timer = null; }
        if (running) { timer = window.setInterval(draw, 500); }
        draw();
      },
      ms: value,
      running: function () { return running; }
    };
  };

  // ---------------------------------------------------------------------
  // Keuzemenu voor het kleurenschema (de lijst staat in thema.js)
  function initThema() {
    var api = window.JGThema;
    var list = document.querySelector('#hoofdmenu .p-navigation__items');
    if (!api || !list) { return; }
    var item = JG.el('li', 'p-navigation__item jg-thema');
    var label = JG.el('label', 'jg-thema__label', 'Kleuren');
    label.setAttribute('for', 'jg-thema');
    var select = JG.el('select', 'jg-thema__select');
    select.id = 'jg-thema';
    api.lijst.forEach(function (thema) {
      var option = JG.el('option', null, thema.titel);
      option.value = thema.naam;
      select.appendChild(option);
    });
    select.value = api.huidig();
    select.addEventListener('change', function () { api.kies(select.value); });
    item.appendChild(label);
    item.appendChild(select);
    list.appendChild(item);
  }

  // Het uitklapmenu op kleine schermen
  // ---------------------------------------------------------------------

  JG.ready(initThema);

  JG.ready(function () {
    var button = document.querySelector('.js-menu-button');
    var navigation = document.getElementById('navigation');
    if (!button || !navigation) { return; }
    button.addEventListener('click', function () {
      var open = navigation.classList.toggle('has-menu-open');
      button.setAttribute('aria-expanded', open ? 'true' : 'false');
      button.textContent = open ? 'Sluit menu' : 'Menu';
    });
  });
})();
