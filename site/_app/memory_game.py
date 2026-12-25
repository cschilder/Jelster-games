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
      "created": 0.0, "started": null, "finished": null, "touched": 0.0,
      "last": null,            # laatste antwoord, voor veilig opnieuw versturen
      "score_saved": false
    }
"""

STATE_VERSION = 1

KIND_SLOGAN = "spreuk"
KIND_BEER = "bier"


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

def clean_text(value, max_length=160):
    """Maak van een waarde een nette, korte regel tekst."""
    if not isinstance(value, str):
        return ""
    text = " ".join(value.split())
    return text[:max_length]


def usable_entries(raw):
    """Haal de bruikbare bieren uit de ingelezen ``spreuken.json``.

    Een bier doet mee als het een naam en een spreuk heeft. Dubbele spreuken
    en dubbele namen worden overgeslagen: anders zouden er kaarten zijn die er
    hetzelfde uitzien maar toch geen paar vormen.
    """
    entries = []
    seen_slogans = set()
    seen_names = set()
    items = raw.get("bieren") if isinstance(raw, dict) else None
    if not isinstance(items, list):
        return entries
    for item in items:
        if not isinstance(item, dict):
            continue
        if item.get("actief") is False:
            continue
        name = clean_text(item.get("naam"), 60)
        slogan = clean_text(item.get("spreuk"))
        if not name or not slogan:
            continue
        key_slogan = slogan.casefold()
        key_name = name.casefold()
        if key_slogan in seen_slogans or key_name in seen_names:
            continue
        # Een spreuk die gelijk is aan een biernaam zou in de spelvorm "bier"
        # twee kaarten met dezelfde tekst opleveren.
        if key_slogan == key_name:
            continue
        seen_slogans.add(key_slogan)
        seen_names.add(key_name)
        entries.append({"naam": name, "spreuk": slogan})
    # Ook kruislings geen dubbelen (spreuk van bier A == naam van bier B).
    names = set(e["naam"].casefold() for e in entries)
    return [e for e in entries if e["spreuk"].casefold() not in names]


def available_pairs(entry_count, pair_options):
    """Welke bordformaten kunnen met dit aantal spreuken gespeeld worden?"""
    return [p for p in pair_options if p <= entry_count]


# ---------------------------------------------------------------------------
# Nieuw spel
# ---------------------------------------------------------------------------

def new_game(entries, mode, pairs, rng, now):
    """Maak een nieuw, geschud spel.

    ``rng`` moet een onvoorspelbare bron zijn (``random.SystemRandom``), zodat
    niemand de volgorde van de kaarten kan uitrekenen.
    """
    if mode not in (KIND_SLOGAN, KIND_BEER):
        raise GameError("bad_mode", "Onbekende spelvorm.")
    if not isinstance(pairs, int) or isinstance(pairs, bool) or pairs < 2:
        raise GameError("bad_pairs", "Ongeldig aantal paren.")
    if pairs > len(entries):
        raise GameError("bad_pairs", "Zoveel spreuken zijn er (nog) niet.")

    chosen = rng.sample(list(entries), pairs)
    deck = []
    for pair_index, entry in enumerate(chosen):
        deck.append({"p": pair_index, "k": KIND_SLOGAN, "t": entry["spreuk"]})
        if mode == KIND_BEER:
            deck.append({"p": pair_index, "k": KIND_BEER, "t": entry["naam"]})
        else:
            deck.append({"p": pair_index, "k": KIND_SLOGAN, "t": entry["spreuk"]})
    rng.shuffle(deck)

    return {
        "v": STATE_VERSION,
        "mode": mode,
        "pairs": pairs,
        "deck": deck,
        "matched": [False] * len(deck),
        "open": None,
        "flips": 0,
        "moves": 0,
        "created": now,
        "started": None,
        "finished": None,
        "touched": now,
        "last": None,
        "score_saved": False,
    }


# ---------------------------------------------------------------------------
# Wat de speler mag weten
# ---------------------------------------------------------------------------

def face(state, index):
    """De voorkant van één kaart. Let op: het paarnummer gaat NIET mee."""
    card = state["deck"][index]
    return {"kind": card["k"], "text": card["t"]}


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
    state["touched"] = now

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
        }
    else:
        first = state["open"]
        state["open"] = None
        state["moves"] += 1
        match = state["deck"][first]["p"] == state["deck"][index]["p"]
        if match:
            state["matched"][first] = True
            state["matched"][index] = True
            if all(state["matched"]):
                state["finished"] = now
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
        }
        if state["finished"] is not None:
            result["elapsed_ms"] = elapsed_ms(state, now)

    state["last"] = result
    return dict(result)


# ---------------------------------------------------------------------------
# Scores
# ---------------------------------------------------------------------------

def board_key(mode, pairs):
    return "%s-%d" % (mode, pairs)


def score_tuple(entry):
    """Sorteersleutel: eerst zo min mogelijk beurten, dan de snelste tijd."""
    return (entry["moves"], entry["ms"], entry.get("at", 0))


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


def clean_name(value, max_length):
    """Maak een naam geschikt voor de ranglijst (of geef '' als hij niet deugt)."""
    if not isinstance(value, str):
        return ""
    # Geen stuurtekens of onzichtbare tekens; witruimte samenvoegen.
    kept = []
    for ch in value:
        if ch.isspace():
            kept.append(" ")
        elif ch.isprintable() and ch not in "<>&\"'`\\":
            kept.append(ch)
    name = " ".join("".join(kept).split())
    return name[:max_length].strip()


def insert_score(scores, entry, keep):
    """Voeg een score toe aan een gesorteerde lijst; geef de plaats terug (1 = beste)."""
    scores.append(entry)
    scores.sort(key=score_tuple)
    rank = scores.index(entry) + 1
    del scores[keep:]
    return rank if rank <= keep else None


def rank_for(scores, moves, ms):
    """Op welke plaats zou deze uitslag komen?"""
    better = sum(1 for s in scores if (s["moves"], s["ms"]) <= (moves, ms))
    return better + 1


def _is_int(value):
    return isinstance(value, int) and not isinstance(value, bool)
