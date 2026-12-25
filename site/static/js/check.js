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

  /* Een afgeschermd bestand mag de browser NIET kunnen lezen. */
  function checkPrivate(url, title, marker) {
    return get(url).then(function (result) {
      var leaked = result.status === 200 && (!marker || result.text.indexOf(marker) !== -1);
      if (leaked) {
        return add('bad', title + ' is leesbaar voor iedereen',
          'Het .htaccess-bestand in deze map ontbreekt of werkt niet. Upload het opnieuw (let op: bestanden die met een punt beginnen zijn soms verborgen).');
      }
      return add('ok', title + ' is afgeschermd', 'De server geeft status ' + result.status + '.');
    });
  }

  function run() {
    while (list.firstChild) { list.removeChild(list.firstChild); }
    summary.textContent = '';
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
        results.push(add('bad', 'De server van het spel antwoordt niet',
          'Geprobeerd: ' + found.tried.join(' \u2022 ') + '. Zie de handleiding, stap 4.'));
        return null;
      }
      var health = found.health;
      results.push(add('ok', 'Python werkt op de server', 'Adres: ' + found.api + ' \u2022 Python ' + health.python));
      var parts = String(health.python).split('.');
      if (Number(parts[0]) < 3 || (Number(parts[0]) === 3 && Number(parts[1]) < 6)) {
        results.push(add('bad', 'Python is te oud', 'Nodig: 3.6 of nieuwer. Gevonden: ' + health.python + '.'));
      }
      if (health.slogans >= 6) {
        results.push(add('ok', 'Spreuken gevonden', health.slogans + ' bieren met een spreuk. Bordformaten: ' +
          health.pair_options.map(function (p) { return p * 2; }).join(', ') + ' kaarten.'));
      } else {
        results.push(add('bad', 'Te weinig spreuken', 'Er zijn er ' + health.slogans + '; voor het kleinste bord zijn er 6 nodig. Controleer _data/spreuken.json.'));
      }
      if (health.storage) {
        results.push(add('ok', 'De server kan de spelstand bewaren',
          health.lock === 'flock' ? 'Schrijven en vergrendelen werkt.' : 'Schrijven werkt (met de reserve-vergrendeling).'));
      } else {
        results.push(add('bad', 'De server kan niet schrijven in de map _var',
          'Geef de map _var schrijfrechten (755 of 775) via je SFTP-programma.'));
      }
      return found.api;
    }).then(function (api) {
      if (!api) { return null; }
      // Proefspel: start een spel en draai één kaart om.
      return post(api + '?action=new', { mode: 'spreuk', pairs: 6 }).then(function (created) {
        if (!created.data || !created.data.ok) {
          results.push(add('bad', 'Een proefspel starten lukt niet',
            created.data && created.data.message ? created.data.message : 'status ' + created.status));
          return;
        }
        var leak = JSON.stringify(created.data).indexOf('"deck"') !== -1 || (created.data.visible || []).length > 0;
        results.push(add(leak ? 'bad' : 'ok', leak ? 'De server verklapt kaarten' : 'Een nieuw spel verklapt geen enkele kaart',
          'Het antwoord bevat alleen het aantal kaarten, niet wat erop staat.'));
        return post(api + '?action=flip', { game: created.data.game, index: 0, seq: 0 }).then(function (flip) {
          if (flip.data && flip.data.ok && flip.data.face) {
            results.push(add('ok', 'Een kaart omdraaien werkt', 'De server gaf \u00e9\u00e9n kaart terug: \u201c' + flip.data.face.text + '\u201d'));
          } else {
            results.push(add('bad', 'Een kaart omdraaien lukt niet', 'status ' + flip.status));
          }
        });
      });
    }).then(function () {
      return checkPrivate('_var/', 'De map met spelstanden (_var)', 's-');
    }).then(function (state) {
      results.push(state);
      return checkPrivate('_data/spreuken.json', 'Het spreukenbestand (_data)', '"bieren"');
    }).then(function (state) {
      results.push(state);
      return checkPrivate('_app/config.py', 'De spelcode (_app)', 'VAR_DIR');
    }).then(function (state) {
      results.push(state);
      var bad = results.filter(function (r) { return r === 'bad'; }).length;
      var warn = results.filter(function (r) { return r === 'warn'; }).length;
      summary.textContent = bad
        ? bad + ' onderdeel(en) vragen aandacht. Los ze op en controleer opnieuw.'
        : (warn ? 'Het spel werkt. Er is nog ' + warn + ' aandachtspunt.' : 'Alles in orde. Veel speelplezier!');
    });
  }

  function init() {
    list = document.getElementById('checks');
    summary = document.getElementById('summary');
    document.getElementById('again').addEventListener('click', run);
    if (!window.fetch) {
      add('bad', 'Deze browser is te oud voor de controle', 'Gebruik een recente browser.');
      return;
    }
    run();
  }

  if (document.readyState === 'loading') { document.addEventListener('DOMContentLoaded', init); }
  else { init(); }
})();
