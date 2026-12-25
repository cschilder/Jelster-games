# -*- coding: utf-8 -*-
"""Spelregels van het memoryspel. Geen bestanden, geen web: alleen logica.

Het belangrijkste idee: de *server* is de baas over het spel. De browser weet
nooit wat er op een dichte kaart staat. Hij vraagt "draai kaart 7 om" en krijgt
dan alleen de tekst van kaart 7 terug. Daardoor valt er in de browser niets af
te kijken.

Een spel is een gewone dict (zodat hij als JSON bewaard kan worden)::

    {
      "v": 1,
      "mode": "spreuk",
      "pairs": 8,
      "deck": [{"p": 3, "k": "spreuk", "t": "..."}, ...],   # geheim!
      "matched": [false, ...],
      "open": null,            # index van de eerste kaart van de beurt
      "flips": 0,              # aantal omgedraaide kaarten
      "moves": 0,              # aantal beurten (2 kaarten = 1 beurt)
      "started": null, "finished": null,
      "last": null,            # laatste antwoord, voor veilig opnieuw versturen
      "players": 1,            # samen op een tablet: 2 t/m 4
      "turn": 0,               # wie is er aan de beurt (0 = speler 1)
      "points": [0],           # gevonden paren per speler
      "daily": null            # datum bij "het bord van de dag"
    }
"""
import hashlib
import random

STATE_VERSION = 2

KIND_SLOGAN = "spreuk"
KIND_BEER = "bier"
KIND_LABEL = "etiket"
MODES = (KIND_SLOGAN, KIND_BEER, KIND_LABEL)


class GameError(Exception):
    """Een fout die we netjes aan de speler kunnen melden."""

    def __init__(self, code, message, status=400, extra=None):
        Exception.__init__(self, message)
        self.code = code
        self.message = message
        self.status = status
        self.extra = extra or {}


# ---------------------------------------------------------------------------
# Inhoud
# ---------------------------------------------------------------------------

def available_pairs(entry_count, pair_options):
    """Welke bordformaten kunnen met dit aantal spreuken gespeeld worden?"""
    return [p for p in pair_options if p <= entry_count]


# ---------------------------------------------------------------------------
# Nieuw spel
# ---------------------------------------------------------------------------

def daily_choice(entries, pairs, date_text, secret):
    """De bieren van "het bord van de dag": voor iedereen dezelfde.

    De keuze hangt af van de datum en van een geheim van deze installatie,
    zodat niemand het bord van morgen kan uitrekenen. De PLEK van de kaarten
    wordt per spel opnieuw geschud; anders kon je een keer oefenen en daarna
    foutloos spelen.
    """
    seed = hashlib.sha256(("%s|%s" % (secret, date_text)).encode("utf-8")).hexdigest()
    ordered = sorted(entries, key=lambda e: e["naam"].casefold())
    return random.Random(int(seed, 16)).sample(ordered, pairs)


def new_game(entries, mode, pairs, rng, now, players=1, chosen=None, daily=None):
    """Maak een nieuw, geschud spel.

    ``rng`` moet een onvoorspelbare bron zijn (``random.SystemRandom``), zodat
    niemand de volgorde van de kaarten kan uitrekenen. ``chosen`` legt vast
    welke bieren meedoen (voor het bord van de dag).
    """
    if mode not in MODES:
        raise GameError("bad_mode", "Onbekende spelvorm.")
    if not _is_int(pairs) or pairs < 2:
        raise GameError("bad_pairs", "Ongeldig aantal paren.")
    if not _is_int(players) or players < 1 or players > 8:
        raise GameError("bad_players", "Ongeldig aantal spelers.")
    if chosen is None:
        if pairs > len(entries):
            raise GameError("bad_pairs", "Zoveel spreuken zijn er (nog) niet.")
        chosen = rng.sample(list(entries), pairs)

    deck = []
    for pair_index, entry in enumerate(chosen):
        deck.append({"p": pair_index, "k": KIND_SLOGAN, "t": entry["spreuk"]})
        if mode == KIND_BEER:
            deck.append({"p": pair_index, "k": KIND_BEER, "t": entry["naam"]})
        elif mode == KIND_LABEL:
            deck.append({"p": pair_index, "k": KIND_LABEL, "t": entry["naam"], "i": entry["afbeelding"]})
        else:
            deck.append({"p": pair_index, "k": KIND_SLOGAN, "t": entry["spreuk"]})
    rng.shuffle(deck)

    return {
        "mode": mode,
        "pairs": len(chosen),
        "deck": deck,
        "matched": [False] * len(deck),
        "open": None,
        "flips": 0,
        "moves": 0,
        "started": None,
        "finished": None,
        "last": None,
        "players": players,
        "turn": 0,
        "points": [0] * players,
        "daily": daily,
    }


# ---------------------------------------------------------------------------
# Wat de speler mag weten
# ---------------------------------------------------------------------------

def face(state, index):
    """De voorkant van één kaart. Let op: het paarnummer gaat NIET mee."""
    card = state["deck"][index]
    shown = {"kind": card["k"], "text": card["t"]}
    if card.get("i"):
        shown["img"] = card["i"]
    return shown


def elapsed_ms(state, now):
    """Speeltijd volgens de klok van de server, in milliseconden."""
    if state["started"] is None:
        return 0
    end = state["finished"] if state["finished"] is not None else now
    return max(0, int(round((end - state["started"]) * 1000)))


def pairs_found(state):
    return sum(1 for m in state["matched"] if m) // 2


def public_state(state, now):
    """Alles wat de browser mag weten om het bord (opnieuw) te tekenen.

    Alleen kaarten die de speler al eerlijk heeft gezien en die nu open horen
    te liggen: gevonden paren en de eerste kaart van de lopende beurt.
    """
    visible = []
    for index, is_matched in enumerate(state["matched"]):
        if is_matched:
            visible.append({"index": index, "face": face(state, index), "matched": True})
    if state["open"] is not None:
        index = state["open"]
        visible.append({"index": index, "face": face(state, index), "matched": False})
    return {
        "mode": state["mode"],
        "pairs": state["pairs"],
        "cards": len(state["deck"]),
        "seq": state["flips"],
        "moves": state["moves"],
        "found": pairs_found(state),
        "visible": visible,
        "started": state["started"] is not None,
        "finished": state["finished"] is not None,
        "elapsed_ms": elapsed_ms(state, now),
        "score_saved": bool(state.get("score_saved")),
        "players": state["players"],
        "turn": state["turn"],
        "points": list(state["points"]),
        "daily": state.get("daily"),
    }


# ---------------------------------------------------------------------------
# Een kaart omdraaien
# ---------------------------------------------------------------------------

def flip(state, index, seq, now):
    """Draai één kaart om en geef terug wat de speler nu mag zien.

    ``seq`` is het aantal kaarten dat de browser denkt te hebben omgedraaid.
    Zo merken we dubbele of verouderde verzoeken (bijvoorbeeld na een haperende
    verbinding of uit een tweede tabblad) en raakt de stand nooit in de war.
    """
    if not _is_int(index) or not _is_int(seq):
        raise GameError("bad_request", "Ongeldig verzoek.")
    if index < 0 or index >= len(state["deck"]):
        raise GameError("bad_index", "Die kaart bestaat niet.")

    last = state.get("last")
    # Hetzelfde verzoek nog een keer (antwoord onderweg kwijtgeraakt): geef
    # precies hetzelfde antwoord terug, zonder iets te tellen.
    if last is not None and seq == state["flips"] - 1 and last.get("index") == index:
        return dict(last, replay=True)

    if seq != state["flips"]:
        raise GameError("out_of_sync", "Het spel loopt niet meer gelijk. Het bord wordt ververst.", 409)
    if state["finished"] is not None:
        raise GameError("game_over", "Dit spel is al afgelopen.", 409)
    if state["matched"][index]:
        raise GameError("already_matched", "Dit paar is al gevonden.", 409)
    if state["open"] == index:
        raise GameError("same_card", "Deze kaart ligt al open.", 409)

    if state["started"] is None:
        state["started"] = now
    state["flips"] += 1
    player = state["turn"]

    if state["open"] is None:
        state["open"] = index
        result = {
            "turn": 1,
            "index": index,
            "face": face(state, index),
            "seq": state["flips"],
            "moves": state["moves"],
            "found": pairs_found(state),
            "finished": False,
            "player": player,
            "turn_next": player,
            "points": list(state["points"]),
        }
    else:
        first = state["open"]
        state["open"] = None
        state["moves"] += 1
        match = state["deck"][first]["p"] == state["deck"][index]["p"]
        if match:
            # Een paar: punt erbij en dezelfde speler mag nog een keer.
            state["matched"][first] = True
            state["matched"][index] = True
            state["points"][player] += 1
            if all(state["matched"]):
                state["finished"] = now
        else:
            state["turn"] = (player + 1) % state["players"]
        result = {
            "turn": 2,
            "index": index,
            "face": face(state, index),
            "first": first,
            "match": match,
            "seq": state["flips"],
            "moves": state["moves"],
            "found": pairs_found(state),
            "finished": state["finished"] is not None,
            "player": player,
            "turn_next": state["turn"],
            "points": list(state["points"]),
        }
        if state["finished"] is not None:
            result["elapsed_ms"] = elapsed_ms(state, now)

    state["last"] = result
    return dict(result)


# ---------------------------------------------------------------------------
# Uitslag
# ---------------------------------------------------------------------------

def board_key(state):
    """Op welke ranglijst hoort dit spel?"""
    if state.get("daily"):
        return "dag-%s" % state["daily"]
    return "%s-%d" % (state["mode"], state["pairs"])


def is_plausible(state, min_ms_per_flip):
    """Is deze uitslag door een mens gehaald?

    Een bord oplossen in minder beurten dan er paren zijn kan niet, en sneller
    tikken dan ``min_ms_per_flip`` per kaart ook niet.
    """
    if state["finished"] is None or state["started"] is None:
        return False
    if state["moves"] < state["pairs"]:
        return False
    return elapsed_ms(state, state["finished"]) >= min_ms_per_flip * state["flips"]


def winners(state):
    """Bij samen spelen: wie heeft de meeste paren? (kan gelijkspel zijn)"""
    best = max(state["points"])
    return [i for i, p in enumerate(state["points"]) if p == best]


def _is_int(value):
    return isinstance(value, int) and not isinstance(value, bool)
