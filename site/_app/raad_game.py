# -*- coding: utf-8 -*-
"""Raad het bier: de spelregels, los van opslag en webserver.

De server kiest geheime bieren; de speler krijgt hints en raadt. Dit bestand
maakt de hints, houdt de punten bij en bepaalt wat de browser mag zien.

De spelstand (alleen op de server) ziet er zo uit::

    {"rounds":  [{"naam": ..., "spreuk": ..., "hints": [{"kind", "label", "text"}, ...]}, ...],
     "round":   0,          # welke ronde (0 = eerste)
     "seq":     0,          # volgnummer van de volgende zet
     "shown":   1,          # zoveel hints van deze ronde zijn al getoond
     "wrong":   [],         # foute gokken in deze ronde
     "points":  100,        # punten die deze ronde nog te halen zijn
     "phase":   "play",     # "play" = raden, "over" = ronde afgelopen
     "history": [],         # afgelopen rondes (die mag de speler zien)
     "total":   0,          # punten van alle afgelopen rondes samen
     "started": 123.4,      # begintijd (klok van de server)
     "last":    None}       # de laatste zet, om een dubbel verzoek te herkennen

``rounds`` is het geheim: daarvan gaat alleen naar de browser wat al getoond is.
"""
import re

STATE_VERSION = 1

# --- Instellingen van dit spel ----------------------------------------------
ROUNDS = 5              # zoveel bieren per spel
START_POINTS = 100      # hiermee begint elke ronde
HINT_COST = 15          # een extra hint kost zoveel punten
WRONG_COST = 20         # een foute gok kost zoveel punten
MIN_POINTS = 10         # wie het bier raadt krijgt minstens zoveel
MIN_HINTS = 4           # een bier doet alleen mee als het zoveel hints oplevert
MAX_HINTS = 7           # meer hints kun je met 100 punten toch niet kopen
MIN_CHOICES = 8         # zoveel bieren moeten er minstens zijn om uit te kiezen
MIN_TOTAL_MS = 5000     # een heel spel sneller dan dit is geen mensenwerk
MAX_SEQ = 100000        # groter volgnummer bestaat niet in een echt spel

MASK = "\u2022\u2022\u2022"     # drie bolletjes op de plek van een weggelaten woord

_WORD = re.compile(r"(\w+)", re.UNICODE)


class GameError(Exception):
    """Een zet die niet kan. ``status`` 400 = onzin, 409 = nu niet mogelijk."""

    def __init__(self, status, code, message):
        Exception.__init__(self, message)
        self.status = status
        self.code = code
        self.message = message


# ---------------------------------------------------------------------------
# Hints maken
# ---------------------------------------------------------------------------

def name_key(value):
    """Een naam zo opschrijven dat hoofdletters en extra spaties niet uitmaken."""
    return " ".join(value.split()).casefold()


def _nl(number):
    """6.5 -> "6,5" en 7.0 -> "7" (zoals we het in Nederland schrijven)."""
    text = ("%.2f" % number).rstrip("0").rstrip(".")
    return text.replace(".", ",")


def mask_name_words(text, name):
    """Vervang in ``text`` elk woord dat de biernaam verklapt door bolletjes.

    Geeft ``""`` als er daarna geen enkel leesbaar woord overblijft.
    """
    name_words = [w.casefold() for w in _WORD.findall(name)]
    parts = _WORD.split(text)
    left = 0
    for i in range(1, len(parts), 2):          # op de oneven plekken staan de woorden
        word = parts[i].casefold()
        hit = False
        for name_word in name_words:
            if word == name_word and (len(word) >= 3 or not word.isalpha()):
                hit = True
            elif len(name_word) >= 4 and name_word in word:
                hit = True              # "kaneel" zit in "kaneelkussens"
            elif len(word) >= 4 and word in name_word:
                hit = True              # "black" zit in "Blacksmith"
        if hit:
            parts[i] = MASK
        else:
            left += 1
    return "".join(parts) if left else ""


def bitterness_words(ibu):
    if ibu < 15:
        return "nauwelijks bitter"
    if ibu < 25:
        return "licht bitter"
    if ibu < 40:
        return "gemiddeld bitter"
    if ibu < 60:
        return "stevig bitter"
    return "heel erg bitter"


def name_pattern(name):
    """"Bionic Blacksmith" -> "B_o_i_ B_a_k_m_t_": om de andere letter zichtbaar."""
    out = []
    count = 0
    for ch in name:
        if ch.isalnum():
            out.append(ch if count % 2 == 0 else "_")
            count += 1
        else:
            out.append(ch)
            if ch.isspace():
                count = 0               # elk woord begint weer met een zichtbare letter
    return "".join(out)


def make_hints(beer):
    """Alle hints voor een bier, van vaag naar duidelijk.

    Een hint wordt alleen gemaakt van gegevens die het bier echt heeft.
    """
    name = beer["naam"]
    hints = []

    def add(kind, label, text):
        hints.append({"kind": kind, "label": label, "text": text})

    style = mask_name_words(beer.get("stijl") or "", name)
    if style:
        add("stijl", "Stijl", style)
    alcohol = beer.get("alcohol")
    if alcohol is not None:
        low = int(alcohol)
        add("alcohol", "Alcohol", "tussen %d en %d %%" % (low, low + 1))
    ibu = beer.get("ibu")
    if ibu is not None:
        add("bitter", "Bitterheid", "%s (%d IBU)" % (bitterness_words(ibu), ibu))
    if alcohol is not None:
        add("alcohol-precies", "Alcohol precies", "%s %%" % _nl(alcohol))
    words = len(name.split())
    letters = sum(1 for ch in name if ch.isalnum())
    unit = "tekens (letters en cijfers)" if any(ch.isdigit() for ch in name) else "letters"
    add("naam", "De naam", "%d %s, %d %s" % (words, "woord" if words == 1 else "woorden", letters, unit))
    slogan = mask_name_words(beer.get("spreuk") or "", name)
    if slogan:
        add("spreuk", "Spreuk", slogan)
    first = [ch for ch in name if ch.isalnum()]
    if first:
        add("letter", "Eerste letter", first[0].upper())
    add("patroon", "De naam, half ingevuld", name_pattern(name))

    # Te veel hints? Dan laten we het precieze alcoholpercentage weg.
    if len(hints) > MAX_HINTS:
        hints = [h for h in hints if h["kind"] != "alcohol-precies"]
    return hints[:MAX_HINTS]


def eligible(beers):
    """De bieren die genoeg hints opleveren om geraden te kunnen worden."""
    return [b for b in beers if len(make_hints(b)) >= MIN_HINTS]


def playable(beers):
    """Zijn er genoeg bieren om een spel te spelen?"""
    return len(beers) >= MIN_CHOICES and len(eligible(beers)) >= ROUNDS


# ---------------------------------------------------------------------------
# Het spel
# ---------------------------------------------------------------------------

def new_game(beers, rng, now):
    """Kies de geheime bieren en zet de eerste ronde klaar."""
    if not playable(beers):
        raise GameError(400, "no_beers", "Er zijn te weinig bieren om dit spel te spelen.")
    chosen = rng.sample(eligible(beers), ROUNDS)
    return {
        "rounds": [{"naam": b["naam"], "spreuk": b.get("spreuk") or "", "hints": make_hints(b)}
                   for b in chosen],
        "round": 0, "seq": 0, "shown": 1, "wrong": [], "points": START_POINTS,
        "phase": "play", "history": [], "total": 0, "started": now, "last": None,
        "finished": None,
    }


def elapsed_ms(state, now):
    end = state["finished"] if state.get("finished") is not None else now
    return max(0, int(round((end - state["started"]) * 1000)))


def is_plausible(state):
    """Kan een mens dit gehaald hebben? (Een heel spel in een paar tellen niet.)"""
    return elapsed_ms(state, state["finished"]) >= MIN_TOTAL_MS


def public_state(state, now):
    """Alles wat de browser mag weten - en niets meer.

    Van de lopende ronde: alleen de hints die al getoond zijn. De naam van
    een bier staat er pas in (bij ``history``) als die ronde afgelopen is.
    """
    current = state["rounds"][state["round"]]
    playing = state["phase"] == "play"
    more = playing and state["shown"] < len(current["hints"])
    if state.get("finished") is not None:
        phase = "finished"
    else:
        phase = state["phase"]
    return {
        "round": state["round"] + 1,
        "rounds": len(state["rounds"]),
        "seq": state["seq"],
        "phase": phase,
        "points": state["points"],
        "total": state["total"],
        "hints": [dict(h) for h in current["hints"][:state["shown"]]],
        "wrong": list(state["wrong"]),
        "more_hints": more,
        "can_hint": more and state["points"] > HINT_COST,
        "history": [dict(h) for h in state["history"]],
        "ms": elapsed_ms(state, now),
        "hint_cost": HINT_COST,
        "wrong_cost": WRONG_COST,
    }


def _end_round(state, solved, now):
    """Sluit de ronde af; nu pas komt de naam van het bier in ``history``."""
    current = state["rounds"][state["round"]]
    points = max(state["points"], MIN_POINTS) if solved else 0
    state["points"] = points
    state["total"] += points
    state["phase"] = "over"
    state["history"].append({
        "naam": current["naam"], "spreuk": current["spreuk"], "solved": solved,
        "points": points, "hints": state["shown"], "wrong": len(state["wrong"]),
    })
    if state["round"] == len(state["rounds"]) - 1:
        state["finished"] = now


def move(state, action, seq, beer, now):
    """Voer een zet uit en geef terug wat er gebeurde (het "event").

    ``action``  "hint", "guess", "giveup" of "next"
    ``seq``     volgnummer dat de browser meestuurt
    ``beer``    bij "guess": de naam precies zoals hij in de bierlijst staat

    Komt exact dezelfde zet nog een keer binnen (haperende verbinding), dan
    krijg je hetzelfde event terug met ``replay: True`` en verandert er niets.
    """
    if isinstance(seq, bool) or not isinstance(seq, int) or not 0 <= seq <= MAX_SEQ:
        raise GameError(400, "bad_request", "Ongeldig verzoek.")
    signature = [action, name_key(beer) if beer is not None else None]
    last = state.get("last")
    if last is not None and seq == state["seq"] - 1 and last.get("sig") == signature:
        return dict(last["event"], replay=True)
    if state.get("finished") is not None:
        raise GameError(409, "game_over", "Dit spel is al afgelopen.")
    if seq != state["seq"]:
        raise GameError(409, "out_of_sync", "Het spel loopt niet meer gelijk. Het wordt ververst.")

    current = state["rounds"][state["round"]]
    event = {"type": action}
    if action == "next":
        if state["phase"] != "over":
            raise GameError(409, "round_busy", "Deze ronde is nog niet afgelopen.")
        state["round"] += 1
        state["shown"] = 1
        state["wrong"] = []
        state["points"] = START_POINTS
        state["phase"] = "play"
    elif state["phase"] != "play":
        raise GameError(409, "round_over", "Deze ronde is al afgelopen.")
    elif action == "hint":
        if state["shown"] >= len(current["hints"]):
            raise GameError(409, "no_more_hints", "Er zijn geen hints meer voor dit bier.")
        if state["points"] <= HINT_COST:
            raise GameError(409, "too_few_points", "Je hebt te weinig punten voor nog een hint.")
        state["shown"] += 1
        state["points"] -= HINT_COST
    elif action == "giveup":
        _end_round(state, False, now)
    elif action == "guess":
        if name_key(beer) in [name_key(w) for w in state["wrong"]]:
            raise GameError(409, "already_guessed", "Dit bier heb je al geprobeerd.")
        event["beer"] = beer
        event["correct"] = name_key(beer) == name_key(current["naam"])
        if event["correct"]:
            _end_round(state, True, now)
        else:
            state["wrong"].append(beer)
            state["points"] = max(0, state["points"] - WRONG_COST)
            if state["points"] == 0:
                _end_round(state, False, now)
    else:
        raise GameError(400, "bad_request", "Ongeldig verzoek.")
    state["seq"] += 1
    state["last"] = {"sig": signature, "event": event}
    return event
