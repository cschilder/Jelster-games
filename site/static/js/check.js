/*
 * Installatiecontrole: test vanuit de browser of de server goed is ingericht.
 * Handig direct na het uploaden naar Strato (zie docs/HANDLEIDING.md).
 */
(function () {
  'use strict';

  var list, summary;

  function add(state, title, detail) {
    var item = document.createElement('li');
    item.className = 'jg-check is-' + state;
    var mark = document.createElement('span');
    mark.className = 'jg-check__mark';
    mark.textContent = state === 'ok' ? '\u2713' : (state === 'warn' ? '!' : '\u2717');
    var head = document.createElement('span');
    head.className = 'jg-check__title';
    head.textContent = title;
    item.appendChild(mark);
    item.appendChild(head);
    if (detail) {
      var more = document.createElement('span');
      more.className = 'jg-check__detail';
      more.textContent = detail;
      item.appendChild(more);
    }
    list.appendChild(item);
    return state;
  }

  function get(url) {
    return fetch(url, { cache: 'no-store', credentials: 'same-origin' }).then(function (response) {
      return response.text().then(function (text) {
        return { status: response.status, text: text };
      });
    }, function () {
      return { status: 0, text: '' };
    });
  }

  function post(url, body) {
    return fetch(url, {
      method: 'POST', cache: 'no-store', credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
    }).then(function (response) {
      return response.text().then(function (text) {
        var data = null;
        try { data = JSON.parse(text); } catch (e) { data = null; }
        return { status: response.status, data: data };
      });
    }, function () {
      return { status: 0, data: null };
    });
  }

  function explain(result) {
    // Gaf de server zelf een nette foutmelding? Die is het nuttigst.
    var data = null;
    try { data = JSON.parse(result.text); } catch (e) { data = null; }
    if (data && data.message) { return 'de server meldt: ' + data.message; }
    if (result.status === 0) { return 'geen verbinding'; }
    if (result.status === 404) { return 'bestand niet gevonden (404)'; }
    if (result.status === 403) { return 'geen toegang (403)'; }
    if (result.status === 500) { return 'serverfout (500): controleer rechten 755, regeleinden (LF) en de eerste regel van het bestand'; }
    if (/^#!/.test(result.text)) { return 'de server toont de broncode in plaats van het programma uit te voeren'; }
    return 'onverwacht antwoord (status ' + result.status + ')';
  }

  /* Zoek het adres waar de server van het spel antwoordt. */
  function findApi(candidates) {
    var tried = [];
    var index = 0;
    function next() {
      if (index >= candidates.length) { return Promise.resolve({ api: null, tried: tried }); }
      var candidate = candidates[index++];
      return get(candidate + '?action=health').then(function (result) {
        var data = null;
        try { data = JSON.parse(result.text); } catch (e) { data = null; }
        if (result.status === 200 && data && data.ok) { return { api: candidate, health: data, tried: tried }; }
        tried.push(candidate + ' \u2192 ' + explain(result));
        return next();
      });
    }
    return next();
  }

  /* Een afgeschermd bestand mag de browser NIET kunnen lezen. In elk van
     die bestanden staat een herkenbaar woord (marker); zien we dat woord,
     dan is het bestand leesbaar. */
  function checkPrivate(url, title, marker) {
    return get(url).then(function (result) {
      var leaked = result.status === 200 && result.text.indexOf(marker) !== -1;
      if (leaked) {
        return add('bad', title + ' is leesbaar voor iedereen',
          'Het .htaccess-bestand in deze map ontbreekt of werkt niet. Upload het opnieuw (let op: bestanden die met een punt beginnen zijn soms verborgen).');
      }
      return add('ok', title + ' is afgeschermd', 'De server geeft status ' + result.status + '.');
    });
  }

  var running = false;

  function run() {
    if (running) { return; }          // niet twee controles door elkaar
    running = true;
    again.disabled = true;
    while (list.firstChild) { list.removeChild(list.firstChild); }
    summary.textContent = 'Bezig met controleren…';
    var meta = document.querySelector('meta[name="jelster-api"]');
    var candidates = meta.getAttribute('content').split(/\s+/).filter(Boolean);
    var results = [];

    if (location.protocol !== 'https:' && location.hostname !== 'localhost' && location.hostname !== '127.0.0.1') {
      results.push(add('warn', 'De site draait niet via https',
        'Zet in het klantenpaneel van Strato het gratis SSL-certificaat aan voor dit domein.'));
    } else {
      results.push(add('ok', 'Beveiligde verbinding', location.protocol === 'https:' ? 'https staat aan.' : 'Lokale testserver.'));
    }

    findApi(candidates).then(function (found) {
      if (!found.api) {
        results.push(add('bad', 'De server van de spelletjes antwoordt niet',
          'Geprobeerd: ' + found.tried.join(' \u2022 ') + '. Zie de handleiding, hoofdstuk 5.'));
        return null;
      }
      var health = found.health;
      results.push(add('ok', 'Python werkt op de server', 'Adres: ' + found.api + ' \u2022 Python ' + health.python));
      if (health.beers >= 6) {
        results.push(add('ok', 'Bierbestand gevonden', health.beers + ' bieren, waarvan ' + health.slogans +
          ' met een spreuk en ' + health.labels + ' met een etiketplaatje.'));
      } else {
        results.push(add('bad', 'Te weinig bieren', 'Er zijn er ' + health.beers + '. Controleer _data/bieren.json (een tikfout in het bestand geeft 0).'));
      }
      if (health.slogans < 6) {
        results.push(add('warn', 'Te weinig spreuken voor memory', 'Er zijn er ' + health.slogans + '; voor het kleinste bord zijn er 6 nodig.'));
      }
      if (!health.storage) {
        results.push(add('bad', 'De server kan niet schrijven in de map _var',
          'Geef de map _var schrijfrechten (755 of 775) via je SFTP-programma.'));
      } else if (!health.exclusive) {
        results.push(add('bad', 'De schijf van de server werkt niet zoals nodig',
          'Schrijven lukt, maar "een tegelijk" niet. Zet de map _var op een andere plek (zie config.py, VAR_DIR).'));
      } else {
        results.push(add('ok', 'De server kan de spelstand bewaren', 'Schrijven werkt, en twee verzoeken tegelijk kunnen elkaar niet in de weg zitten.'));
      }
      var names = (health.games || []).map(function (g) { return g.titel; });
      if (health.missing && health.missing.length) {
        results.push(add('warn', 'Niet alle spelletjes staan op de server',
          'Wel: ' + (names.join(', ') || 'geen') + '. Ontbreekt: ' + health.missing.join(', ') + ' (bestand _app/spel_<naam>.py).'));
      } else {
        results.push(add('ok', 'Alle spelletjes staan op de server', names.join(', ') + '.'));
      }
      return health.slogans >= 6 ? found.api : null;
    }).then(function (api) {
      if (!api) { return null; }
      // Proefspel: start een spel memory en draai een kaart om.
      return post(api + '?spel=memory&action=new', { mode: 'spreuk', pairs: 6 }).then(function (created) {
        if (!created.data || !created.data.ok) {
          results.push(add('bad', 'Een proefspel starten lukt niet',
            created.data && created.data.message ? created.data.message : 'status ' + created.status));
          return;
        }
        var leak = JSON.stringify(created.data).indexOf('"deck"') !== -1 || (created.data.visible || []).length > 0;
        results.push(add(leak ? 'bad' : 'ok', leak ? 'Een nieuw spel starten gaat niet goed' : 'Een nieuw spel starten werkt',
          leak ? 'Het antwoord van de server bevat meer dan de bedoeling is. Upload de map _app opnieuw.' : 'De server maakte een bord met ' + created.data.cards + ' kaarten.'));
        return post(api + '?spel=memory&action=flip', { game: created.data.game, index: 0, seq: 0 }).then(function (flip) {
          if (flip.data && flip.data.ok && flip.data.face) {
            results.push(add('ok', 'Een kaart omdraaien werkt', 'De server gaf \u00e9\u00e9n kaart terug: \u201c' + flip.data.face.text + '\u201d'));
          } else {
            results.push(add('bad', 'Een kaart omdraaien lukt niet',
              flip.data && flip.data.message ? flip.data.message : 'status ' + flip.status));
          }
        });
      });
    }).then(function () {
      return checkPrivate('_var/index.html', 'De map met spelstanden (_var)', 'jelster-var');
    }).then(function (state) {
      results.push(state);
      return checkPrivate('_data/bieren.json', 'Het bierbestand (_data)', '"bieren"');
    }).then(function (state) {
      results.push(state);
      return checkPrivate('_app/config.py', 'De spelcode (_app)', 'VAR_DIR');
    }).then(function (state) {
      results.push(state);
      var bad = results.filter(function (r) { return r === 'bad'; }).length;
      var warn = results.filter(function (r) { return r === 'warn'; }).length;
      summary.textContent = bad
        ? bad + ' onderdeel(en) vragen aandacht. Los ze op en controleer opnieuw.'
        : (warn ? 'De spelletjes werken. Er is nog ' + warn + ' aandachtspunt.' : 'Alles in orde. Veel speelplezier!');
    }).then(null, function () {
      summary.textContent = 'De controle is onderbroken. Probeer het opnieuw.';
    }).then(function () {
      running = false;
      again.disabled = false;
    });
  }

  var again;

  function init() {
    list = document.getElementById('checks');
    summary = document.getElementById('summary');
    again = document.getElementById('again');
    again.addEventListener('click', run);
    if (!window.fetch) {
      add('bad', 'Deze browser is te oud voor de controle', 'Gebruik een recente browser.');
      return;
    }
    run();
  }

  if (document.readyState === 'loading') { document.addEventListener('DOMContentLoaded', init); }
  else { init(); }
})();
