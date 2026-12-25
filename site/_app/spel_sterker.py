# -*- coding: utf-8 -*-
"""Wat is sterker?: de acties die de browser kan aanroepen.

De speler ziet bier A met zijn alcoholpercentage en bier B zonder. Hij zegt
of B sterker ("hoger") of lichter ("lager") is. Goed: B wordt het nieuwe
bier A en er komt een nieuw bier B bij. Fout of te laat: het spel is uit.
De tweede spelvorm ("ibu") doet hetzelfde met de bitterheid.

=========  =======  ==========================================================
actie      methode  wat
=========  =======  ==========================================================
info       GET      welke spelvormen er gespeeld kunnen worden
new        POST     nieuw spel  {"mode": "alcohol" of "ibu"}
answer     POST     antwoord geven  {"game", "seq", "choice"}
                    choice = "hoger", "lager" of null (de tijd is op)
state      POST     stand opvragen (na herladen van de pagina)  {"game"}
=========  =======  ==========================================================

Hoe het geheim bewaard blijft: de waarde van bier B en de volgorde van de
bieren die nog komen staan alleen in de spelstand op de server. De browser
krijgt de waarde van B pas te zien nadat het antwoord is opgeslagen.
"""
import config
from kern import ApiError, is_int

NAAM = "sterker"
TITEL = "Wat is sterker?"
STATE_VERSION = 1
SCORE_FIELDS = ("streak", "ms")

# --- Instellingen van dit spel ------------------------------------------------
# Spelvorm -> het veld van een bier waar het om gaat. De naam van de spelvorm
# is ook de naam van de ranglijst.
MODES = {"alcohol": "alcohol", "ibu": "ibu"}
MODE_ORDER = ("alcohol", "ibu")
# Zoveel seconden heeft de speler per antwoord (de server meet dit).
LIMIT_SECONDS = 12
# Een antwoord dat net te laat binnenkomt door een trage verbinding telt nog.
GRACE_SECONDS = 1
# Minder bieren dan dit (met een getal erbij): dan is er geen spel van te maken.
MIN_BEERS = 4
# Gemiddeld sneller dan dit per antwoord kan een mens niet lezen en kiezen.
MIN_MS_PER_ANSWER = 500
MAX_SEQ = 10000
# Zo vaak schudden we opnieuw als niet alle bieren aan bod zouden komen.
SHUFFLE_TRIES = 30

CHOICES = ("hoger", "lager")


# ---------------------------------------------------------------------------
# Spelregels (zonder opslag, dus makkelijk te testen)
# ---------------------------------------------------------------------------

def usable_beers(beers, mode):
    """De bieren die in deze spelvorm kunnen meedoen: ``[{naam, stijl, waarde}]``."""
    field = MODES[mode]
    return [{"naam": b["naam"], "stijl": b["stijl"], "waarde": b[field]}
            for b in beers if b[field] is not None]


def playable(cards):
    """Genoeg bieren, en niet allemaal met dezelfde waarde?"""
    return len(cards) >= MIN_BEERS and len(set(c["waarde"] for c in cards)) >= 2


def take_other(rest, value):
    """Haal het eerste bier uit ``rest`` met een ANDERE waarde dan ``value``.

    Twee bieren met dezelfde waarde komen zo nooit tegenover elkaar te staan.
    Geeft ``None`` als er geen bier meer is dat kan.
    """
    for index, card in enumerate(rest):
        if card["waarde"] != value:
            return rest.pop(index)
    return None


def chain_length(order):
    """Hoeveel bieren komen er aan bod als de speler alles goed heeft?

    Door de regel "nooit twee dezelfde waarden tegenover elkaar" kunnen er
    aan het eind bieren overblijven die nergens meer bij passen.
    """
    rest = list(order)
    a = rest.pop(0)
    count = 1
    while True:
        b = take_other(rest, a["waarde"])
        if b is None:
            return count
        count += 1
        a = b


def shuffled(cards, rng):
    """Schud de bieren zo dat ze (als het kan) allemaal aan bod komen.

    Anders zou de langste reeks die je kunt halen van het schudden afhangen
    en is de ranglijst niet eerlijk. Lukt het na een paar keer schudden niet
    (bijna alle bieren hebben dezelfde waarde), dan nemen we de beste poging.
    """
    best = None
    best_count = 0
    for _ in range(SHUFFLE_TRIES):
        order = list(cards)
        rng.shuffle(order)
        count = chain_length(order)
        if count > best_count:
            best, best_count = order, count
        if count == len(order):
            break
    return best


def new_state(cards, mode, rng, now):
    """Schud de bieren en leg de eerste twee klaar."""
    rest = shuffled(cards, rng)
    a = rest.pop(0)
    b = take_other(rest, a["waarde"])
    return {
        "mode": mode,
        "a": a,                 # het bier waarvan de speler de waarde kent
        "b": b,                 # het bier waar hij naar raadt (GEHEIM: de waarde)
        "rest": rest,           # de bieren die nog komen (GEHEIM)
        "total": len(cards),
        "seq": 0,               # zoveel antwoorden zijn er verwerkt
        "streak": 0,            # zoveel goed op rij
        "ms": 0,                # bij elkaar opgetelde bedenktijd
        "b_given": now,         # sinds wanneer loopt de klok voor dit antwoord
        "finished": None,       # het tijdstip waarop het spel uit was
        "outcome": None,        # "fout", "tijd" of "uit" (alle bieren gehad)
        "last": None,           # het laatste antwoord, voor een herhaald verzoek
    }


def too_late(state, now):
    return now - state["b_given"] > LIMIT_SECONDS + GRACE_SECONDS


def apply_answer(state, choice, now):
    """Verwerk een antwoord (``None`` = de tijd is op). Past ``state`` aan."""
    a, b = state["a"], state["b"]
    elapsed = min(max(0.0, now - state["b_given"]), float(LIMIT_SECONDS))
    late = choice is None or too_late(state, now)
    right = (not late) and ((b["waarde"] > a["waarde"]) == (choice == "hoger"))
    state["last"] = {"seq": state["seq"], "choice": choice, "right": right, "value": b["waarde"]}
    state["seq"] += 1
    state["ms"] += int(round(elapsed * 1000))
    if not right:
        state["outcome"] = "tijd" if late else "fout"
        state["finished"] = now
        return
    state["streak"] += 1
    state["a"] = b
    state["b"] = take_other(state["rest"], b["waarde"])
    state["b_given"] = now
    if state["b"] is None:              # alle bieren gehad: gewonnen
        state["outcome"] = "uit"
        state["finished"] = now


def is_plausible(state):
    """Kan een mens dit gehaald hebben?"""
    return state["streak"] >= 1 and state["ms"] >= MIN_MS_PER_ANSWER * state["seq"]


def public_state(state, now):
    """Alles wat de browser mag weten. De waarde van B zit er alleen in als
    het spel uit is."""
    finished = state["finished"] is not None
    result = {
        "mode": state["mode"],
        "seq": state["seq"],
        "streak": state["streak"],
        "total": state["total"],
        "finished": finished,
        "limit_ms": LIMIT_SECONDS * 1000,
        "a": dict(state["a"]),
        "b": None,
    }
    b = state["b"]
    if finished:
        result["outcome"] = state["outcome"]
        result["ms"] = state["ms"]
        if b is not None:
            result["b"] = dict(b)
    else:
        result["b"] = {"naam": b["naam"], "stijl": b["stijl"]}
        left = LIMIT_SECONDS - (now - state["b_given"])
        result["ms_left"] = int(max(0.0, min(float(LIMIT_SECONDS), left)) * 1000)
    return result


def valid_board(key):
    return key in MODES


# ---------------------------------------------------------------------------
# Acties
# ---------------------------------------------------------------------------

def _finish(ctx, state):
    """Zet de uitslag klaar voor de ranglijst (meer goed = beter, dan de tijd)."""
    ctx.set_result(state, state["mode"], [-state["streak"], state["ms"]],
                   {"streak": state["streak"], "ms": state["ms"]}, ok=is_plausible(state))


def _answer_result(ctx, state):
    """Het antwoord op een (eventueel herhaald) verzoek van ``answer``."""
    result = public_state(state, ctx.now)
    result["right"] = state["last"]["right"]
    result["value"] = state["last"]["value"]
    if state["finished"] is not None:
        result.update(ctx.finish_info(state))
    return result


def action_info(ctx):
    beers = ctx.beers()
    counts = dict((mode, len(usable_beers(beers, mode))) for mode in MODE_ORDER)
    modes = [mode for mode in MODE_ORDER if playable(usable_beers(beers, mode))]
    result = {
        "modes": modes,
        "counts": counts,
        "playable": bool(modes),
        "limit_ms": LIMIT_SECONDS * 1000,
        "name_max": config.NAME_MAX_LENGTH,
    }
    if not modes:
        result["message"] = ("Dit spel kan nu niet gespeeld worden: er zijn te weinig "
                             "bieren met een alcoholpercentage of bitterheid bekend.")
    return result


def action_new(ctx):
    mode = ctx.data.get("mode", "alcohol")
    if not isinstance(mode, str) or mode not in MODES:
        raise ApiError(400, "bad_mode", "Onbekende spelvorm.")
    cards = usable_beers(ctx.beers(), mode)
    if not playable(cards):
        raise ApiError(400, "no_beers", "Er zijn te weinig bieren om dit spel te spelen.")
    state = new_state(cards, mode, ctx.rng, ctx.now)
    token = ctx.create(state)
    result = public_state(state, ctx.now)
    result["game"] = token
    return result


def action_answer(ctx):
    doc = ctx.load(ctx.data.get("game"))
    state = doc.data
    seq = ctx.data.get("seq")
    choice = ctx.data.get("choice")
    if not is_int(seq) or not 0 <= seq <= MAX_SEQ:
        raise ApiError(400, "bad_seq", "Ongeldig volgnummer.")
    if choice is not None and not (isinstance(choice, str) and choice in CHOICES):
        raise ApiError(400, "bad_choice", "Ongeldig antwoord.")

    # Precies hetzelfde verzoek nog een keer (haperende verbinding): hetzelfde
    # antwoord teruggeven, zonder opnieuw te tellen.
    last = state["last"]
    if last is not None and last["seq"] == seq and last["choice"] == choice:
        return _answer_result(ctx, state)
    if state["finished"] is not None:
        raise ApiError(409, "finished", "Dit spel is al afgelopen.",
                       {"state": public_state(state, ctx.now)})
    if seq != state["seq"]:
        raise ApiError(409, "out_of_sync", "Het spel loopt niet meer gelijk. Het wordt ververst.",
                       {"state": public_state(state, ctx.now)})

    apply_answer(state, choice, ctx.now)
    if state["finished"] is not None:
        _finish(ctx, state)
    # Eerst bewaren. Pas daarna gaat de waarde van B naar de speler; lukt het
    # bewaren niet (twee verzoeken tegelijk), dan krijgt hij die niet te zien.
    ctx.commit(doc)
    return _answer_result(ctx, state)


def action_state(ctx):
    doc = ctx.load(ctx.data.get("game"))
    state = doc.data
    # Was de tijd al om (pagina dicht gehad)? Dan is het spel uit. Zo geeft
    # herladen nooit extra bedenktijd.
    if state["finished"] is None and too_late(state, ctx.now):
        apply_answer(state, None, ctx.now)
        _finish(ctx, state)
        ctx.commit(doc)
    result = public_state(state, ctx.now)
    if state["finished"] is not None:
        result.update(ctx.finish_info(state))
    return result


ACTIONS = {
    # naam: (methode, rem, functie)
    "info": ("GET", None, action_info),
    "new": ("POST", "new", action_new),
    "answer": ("POST", None, action_answer),
    "state": ("POST", None, action_state),
}
