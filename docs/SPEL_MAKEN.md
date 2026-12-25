# Een spel maken voor Jelster Games

Dit is de bouwtekening voor wie een nieuw spel wil toevoegen (of een bestaand
spel wil begrijpen). Elk spel bestaat uit vijf losse bestanden; de rest is
gedeeld.

## 1. Welke bestanden horen bij een spel

Voor een spel met de naam `quiz`:

| Bestand | Wat |
| --- | --- |
| `site/_app/spel_quiz.py` | de server: spelregels en acties (Python) |
| `site/quiz/index.html` | de pagina |
| `site/static/js/quiz.js` | de browserkant van het spel |
| `site/static/css/quiz.css` | opmaak die alleen dit spel nodig heeft |
| `site/static/img/tegel-quiz.svg` | plaatje voor de tegel op de startpagina |
| `tests/test_quiz.py` | tests |

De naam moet in `GAMES` staan in `site/_app/config.py` (de zes namen staan er
al in: `memory`, `quiz`, `raad`, `sterker`, `woordzoeker`, `schuif`).

Gedeeld en dus **niet per spel aanpassen**: `kern.py`, `webapi.py`,
`storage.py`, `bieren.py`, `config.py`, `static/js/kern.js`,
`static/css/jelster.css`, `static/css/vanilla.min.css`.

## 2. De hoofdregel: de server is de baas

De eis is: **niet vals kunnen spelen**. Dat lukt alleen als de browser niets
weet wat de speler nog niet hoort te weten.

- Het geheim (het goede antwoord, de plek van een kaart, het gezochte bier)
  staat alleen in de spelstand op de server. Stuur het pas naar de browser
  *nadat* de speler zijn zet heeft gedaan en die zet is opgeslagen.
- Tellen (punten, beurten) en tijd meten doet de server. De browser mag een
  klok laten meelopen, maar de uitslag komt van de server.
- Elke zet krijgt een volgnummer (`seq`). De server accepteert alleen het
  volgnummer dat aan de beurt is. Komt precies hetzelfde verzoek nog een keer
  (haperende verbinding), dan geeft de server hetzelfde antwoord terug zonder
  opnieuw te tellen.
- Eerst opslaan (`ctx.commit(doc)`), dan pas het antwoord samenstellen met
  iets geheims erin. Mislukt het opslaan omdat een ander verzoek voor was,
  dan gooit `commit` een fout en gaat er niets geheims de deur uit.
- Vertrouw niets wat de browser stuurt: controleer soort en bereik van elk
  veld (`kern.is_int`, lengte van tekst, index binnen het bord).
- Een uitslag die een mens niet gehaald kan hebben (te snel) zet je met
  `ok=False` klaar; die komt dan niet op de ranglijst.

Wat niet kan: bij spellen waar alles open op tafel ligt (woordzoeker,
schuifpuzzel) kan een programma de puzzel oplossen. De server kan daar wel
garanderen dat tijd en zetten echt zijn, maar niet dat een mens speelde.
Zeg dat eerlijk in de uitleg van zo'n spel.

## 3. De server: `spel_<naam>.py`

Alleen de standaardbibliotheek van Python, geschikt voor **Python 3.6 en
nieuwer** (dus geen `:=`, geen `dataclasses`, geen `list[int]`-typen, geen
`str.removeprefix`). Open bestanden altijd met `encoding="utf-8"`.

```python
# -*- coding: utf-8 -*-
"""Bierquiz: de acties die de browser kan aanroepen."""
import config
from kern import ApiError, is_int

NAAM = "quiz"                 # zelfde naam als in config.GAMES en in het adres
TITEL = "Bierquiz"
STATE_VERSION = 1             # ophogen als de opbouw van de spelstand verandert
SCORE_FIELDS = ("points", "ms")   # wat de ranglijst toont (namen uit "fields")


def public_state(state, now):
    """Alles wat de browser mag weten om het spel (opnieuw) te tekenen.
    Wordt ook gebruikt als browser en server uit de pas lopen (fout 409)."""
    return {...}


def valid_board(key):
    """Bestaat er een ranglijst met deze naam?"""
    return key in ("quiz-10",)


def action_new(ctx):
    state = {...}                       # het geheim zit hierin
    token = ctx.create(state)           # bewaren; geeft het kaartje terug
    result = public_state(state, ctx.now)
    result["game"] = token
    return result


def action_answer(ctx):
    doc = ctx.load(ctx.data.get("game"))     # onbekend kaartje -> fout 404
    state = doc.data
    ...                                      # controleren en de stand aanpassen
    if klaar:
        state["finished"] = ctx.now
        ctx.set_result(state, "quiz-10", [-punten, ms], {"points": punten, "ms": ms}, ok=menselijk)
    ctx.commit(doc)                          # opslaan; pas daarna antwoorden
    result = {...}
    if klaar:
        result.update(ctx.finish_info(state))    # rank, can_save, top, score_saved
    return result


ACTIONS = {
    # naam: (methode, rem, functie)
    "info": ("GET", None, action_info),
    "new": ("POST", "new", action_new),       # "new" = geremd per bezoeker
    "answer": ("POST", None, action_answer),
    "state": ("POST", None, action_state),
}
```

Wat `ctx` biedt (zie `kern.py`):

| | |
| --- | --- |
| `ctx.data` | de meegestuurde JSON (dict) |
| `ctx.query` | gegevens uit het adres (dict met tekst) |
| `ctx.now` | tijd van de server in seconden — gebruik deze, niet `time.time()`, dan zijn tests voorspelbaar |
| `ctx.rng` | onvoorspelbare willekeur (`random.SystemRandom`) — gebruik deze voor schudden en kiezen |
| `ctx.beers()` | alle bieren: `{"naam", "spreuk", "stijl", "alcohol", "ibu", "afbeelding"}`; ontbrekend = `""` of `None` |
| `ctx.create(state)` | nieuw spel bewaren → kaartje |
| `ctx.load(token)` | spel ophalen → `doc` (`doc.data` is de stand) |
| `ctx.commit(doc)` | gewijzigde stand bewaren (zie hoofdregel) |
| `ctx.set_result(state, board, sort, fields, ok)` | uitslag klaarzetten; `sort` is een lijst getallen, **lager is beter** |
| `ctx.finish_info(state)` | plaats op de ranglijst en of de speler zijn naam mag insturen |

`bieren.with_slogan(beers)` geeft de bieren met een (unieke) spreuk,
`bieren.with_image(beers, config.LABEL_DIR)` de bieren waarvan het plaatje
echt op de server staat. Niet elk bier heeft alles: filter zelf op wat je
spel nodig heeft en geef in `info` door of er genoeg is om te spelen.

De framework-velden in de spelstand zijn `spel`, `v`, `created`, `touched`,
`finished` (`None` of het tijdstip), `result` en `score_saved`; die zet
`ctx` zelf. Zet `state["finished"] = ctx.now` zodra het spel uit is.

De acties `score` (naam insturen) en `scores` (ranglijst) krijgt elk spel
vanzelf; die hoef je niet te schrijven.

Fouten meld je met `raise ApiError(status, "code", "Nederlandse zin")`:
400 voor een ongeldig verzoek, 409 als de zet nu niet kan (stuur dan
`{"state": public_state(state, ctx.now)}` mee als vierde argument, zodat de
browser zich herstelt).

## 4. De pagina: `site/<naam>/index.html`

Neem `site/memory/index.html` als voorbeeld. Vast onderdeel van elke pagina:

```html
<link rel="stylesheet" href="../static/css/vanilla.min.css">
<link rel="stylesheet" href="../static/css/jelster.css">
<link rel="stylesheet" href="../static/css/quiz.css">
<meta name="jelster-api" content="../api/jelster.cgi ../cgi-bin/jelster.cgi /cgi-bin/jelster.cgi">
<script src="../static/js/kern.js" defer></script>
<script src="../static/js/quiz.js" defer></script>
...
<body class="is-dark jg-page jg-page--game" data-root="../">
```

De site stuurt een strenge beveiligingsregel mee (Content-Security-Policy):
**geen** scripts of stijlen in de HTML zelf, geen `onclick="..."`, geen
`style="..."`. Stijl die tijdens het spelen verandert zet je in JavaScript
met `element.style.eigenschap = ...` of met een class.

Opmaak: gebruik de bouwstenen van Vanilla (`p-button`, `p-button--positive`,
`p-chip`, `p-card`, `p-notification`, formulieren) en de kleuren uit
`jelster.css` (`var(--jg-amber)`, `--jg-cream`, `--jg-coal`, `--jg-hop`,
`--jg-red`, ...). Bestaande blokken die je kunt hergebruiken: `.jg-game`
(de pagina), `.jg-bar` met `.jg-stats` en `.jg-actions` (stand en knoppen
bovenaan), `.jg-stat` (chip met getal), `.jg-readout` (leesregel),
`.jg-fieldset`.

Het moet werken op een telefoon (vanaf 320 px breed, staand en liggend), een
tablet en een gewone computer, zonder zijwaarts schuiven. Knoppen waar je
tijdens het spelen op tikt zijn liefst minstens 44 px hoog. Alles moet ook
met het toetsenbord te bedienen zijn, en `prefers-reduced-motion` schakelt
animaties uit.

## 5. De browserkant: `static/js/<naam>.js`

Gewoon JavaScript zonder bouwstap, in de stijl van `memory.js`: `var` en
`function`, geen bibliotheken. `kern.js` levert `window.JG`:

```js
(function () {
  'use strict';
  var call = JG.api.game('quiz');          // call('new', {...}) -> Promise
  var KEY_GAME = 'jelster.quiz.spel';      // kaartje onthouden voor na herladen

  function start() {
    call('new', {}).then(function (data) {
      JG.remember(KEY_GAME, data.game);
      teken(data);
    }, function (err) { JG.notice(err.message); });
  }

  function klaar(data) {                   // data = antwoord van de server
    JG.finish({
      spel: 'quiz', token: token,
      title: 'Proost!', summary: 'Je haalde ' + data.points + ' punten.',
      info: data,                          // rank, can_save, top, score_saved
      columns: KOLOMMEN, again: start
    });
  }

  JG.ready(function () {
    if (!JG.supported()) { /* melding: browser te oud */ return; }
    call('info').then(begin, JG.noServer);
  });
})();
```

| | |
| --- | --- |
| `JG.api.game(spel)` | geeft `call(actie, body, {query, retry})`; `body` = object (POST) of `null` (GET). Fout: `err.code`, `err.message`, `err.status`, `err.data` |
| `retry: 2` | opnieuw proberen bij haperend internet — alleen voor acties die de server veilig dubbel mag krijgen (met volgnummer) |
| `JG.el(tag, class, tekst)` | element maken; tekst gaat er altijd veilig in (nooit `innerHTML` met gegevens van de server) |
| `JG.clear(node)`, `JG.$(id)` | leegmaken, opzoeken |
| `JG.notice(tekst, soort)` | melding bovenaan (`'negative'`, `'caution'`, `'positive'`); `JG.notice(null)` haalt hem weg |
| `JG.noServer(err)` | standaardmelding als de server niet bereikbaar is |
| `JG.dialog({title, sticky})` | venster bouwen: `.body`, `.button(label, 'positive', fn)`, `.open()`, `.close()` |
| `JG.modal.open(element)` / `.close()` | een venster uit de HTML openen/sluiten |
| `JG.scores.show({spel, columns, boards, current})` | ranglijstvenster; `boards` = `[{key, label}]` |
| `JG.finish({...})` | uitslagvenster met "naam insturen" en "Nog een keer" |
| `JG.clock(element)` | klok: `.set(ms, loopt)`, `.ms()` |
| `JG.time(ms)`, `JG.timeExact(ms)`, `JG.date(sec)` | `1:23`, `1:23,4`, `25-12-2026` |
| `JG.remember(key, waarde)`, `JG.recall(key)` | onthouden in de browser (`null` = vergeten) |

Kolommen voor de ranglijst:

```js
var KOLOMMEN = [
  { key: 'points', title: 'Punten' },
  { key: 'ms', title: 'Tijd', format: function (ms) { return JG.timeExact(ms); } }
];
```

Vaste gewoonten:

- Na herladen van de pagina gaat het spel verder: bewaar het kaartje met
  `JG.remember` en vraag bij het laden `state` op. Bij fout `unknown_game`
  het kaartje vergeten en een nieuw spel aanbieden.
- Bij fout 409 met `err.data.state`: het spel opnieuw tekenen vanuit die
  stand.
- Terwijl een verzoek onderweg is geen tweede zet versturen.
- Reken niet op `transitionend` (animaties kunnen uit staan).

## 6. Tests: `tests/test_<naam>.py`

```python
from helpers import Base

class QuizTests(Base):
    SPEL = "quiz"

    def test_nieuw_spel_verklapt_niets(self):
        game = self.ok("new", {})
        ...
```

`Base` (zie `tests/helpers.py`) zet een lege opslagmap en 24 verzonnen
bieren klaar. `self.call(actie, data)` geeft `(status, antwoord)`,
`self.ok(...)` eist dat het lukt, `self.secret_state(token)` laat de geheime
stand zien, `self.now` is de klok (zelf vooruit te zetten) en
`self.cgi(...)` draait het echte CGI-bestand als apart proces.

Test in elk geval: het antwoord van `new`/`state` verklapt niets; een zet
twee keer sturen telt een keer; een verkeerd volgnummer geeft 409; rommel
als invoer geeft 400 en nooit 500; tien dezelfde zetten tegelijk (via
`self.cgi` in een `ThreadPoolExecutor`) leveren een geaccepteerde zet op;
een heel spel uitspelen en de score insturen; een onmenselijk snelle uitslag
komt niet op de ranglijst.

```
python3 -m unittest discover -s tests
python3 -m unittest discover -s tests -p "test_<naam>.py"    # een spel
```

## 7. Uitproberen

```
python3 dev_server.py
```

en open <http://127.0.0.1:8000/>. Proefspellen komen in de map `.dev-var`
(niet in `site/`, dus je uploadt ze nooit per ongeluk).
