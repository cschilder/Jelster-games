# -*- coding: utf-8 -*-
"""Gereedschap dat alle spelletjes delen.

Een spel (``spel_<naam>.py``) krijgt bij elk verzoek een :class:`Ctx` mee.
Daarmee kan het de bieren opvragen, een spelstand bewaren en ophalen, en een
uitslag klaarzetten voor de ranglijst. Zie ``docs/SPEL_MAKEN.md``.
"""
import random
import unicodedata

import bieren
import config
from storage import Conflict

rng = random.SystemRandom()     # onvoorspelbaar: niemand kan het schudden narekenen

NAME_PUNCTUATION = " -_.!?+*@#:,/()"
# Letters die niets tekenen en dus een "lege" naam zouden geven.
INVISIBLE_LETTERS = "\u115f\u1160\u3164\uffa0"


class ApiError(Exception):
    """Een fout die we netjes aan de speler melden (als JSON)."""

    def __init__(self, status, code, message, extra=None):
        Exception.__init__(self, message)
        self.status = status
        self.code = code
        self.message = message
        self.extra = extra or {}


def is_int(value):
    """Een echt geheel getal (``True`` telt niet mee)."""
    return isinstance(value, int) and not isinstance(value, bool)


def clean_name(value, max_length):
    """Maak een naam geschikt voor de ranglijst (of geef ``""``).

    Alleen letters, cijfers, spaties en een paar leestekens blijven over.
    Onzichtbare tekens en opgestapelde accenten gaan eruit, zodat niemand een
    lege of onleesbare regel op de ranglijst kan zetten.
    """
    if not isinstance(value, str):
        return ""
    value = unicodedata.normalize("NFC", value[:400])
    kept = []
    for ch in value:
        if ch.isspace():
            kept.append(" ")
        elif ch in INVISIBLE_LETTERS:
            continue
        elif ch in NAME_PUNCTUATION or unicodedata.category(ch)[0] in "LN":
            kept.append(ch)
    name = " ".join("".join(kept).split())[:max_length].strip()
    if not any(unicodedata.category(ch)[0] in "LN" for ch in name):
        return ""
    return name


# ---------------------------------------------------------------------------
# Ranglijst
# ---------------------------------------------------------------------------

def _valid_entry(entry):
    return (isinstance(entry, dict) and isinstance(entry.get("name"), str)
            and isinstance(entry.get("sort"), list)
            and all(isinstance(n, (int, float)) and not isinstance(n, bool) for n in entry["sort"])
            and isinstance(entry.get("fields"), dict))


def board_entries(data, key):
    """De (geldige) regels van een bord uit het ranglijstbestand."""
    items = data.get(key) if isinstance(data, dict) else None
    if not isinstance(items, list):
        return []
    return [e for e in items if _valid_entry(e)]


def _order(entry):
    return (entry["sort"], entry.get("at", 0))


def rank_for(entries, sort):
    """Op welke plaats zou deze uitslag komen? (1 = beste; lager is beter)"""
    return 1 + sum(1 for e in entries if e["sort"] <= sort)


def insert_entry(entries, entry, keep):
    """Zet een regel op zijn plaats; geeft ``(plaats of None, nieuwe lijst)``."""
    entries = [e for e in entries if e.get("id") != entry["id"]]
    entries.append(entry)
    entries.sort(key=_order)
    rank = entries.index(entry) + 1
    del entries[keep:]
    return (rank if rank <= keep else None), entries


def public_entries(entries, fields, show):
    """Wat de browser van de ranglijst te zien krijgt."""
    result = []
    for entry in entries[:show]:
        row = {"name": entry["name"], "at": entry.get("at", 0)}
        for field in fields:
            row[field] = entry["fields"].get(field)
        result.append(row)
    return result


# ---------------------------------------------------------------------------
# Wat een spel bij elk verzoek meekrijgt
# ---------------------------------------------------------------------------

class Ctx(object):
    """Alles wat een spel nodig heeft om een verzoek af te handelen.

    ``query``   de gegevens uit het adres (``?a=1&b=2``), als dict met tekst
    ``data``    de meegestuurde JSON (bij POST), als dict
    ``now``     de tijd volgens de server (seconden)
    ``store``   de opslag (zie storage.py)
    ``rng``     onvoorspelbare willekeur (``random.SystemRandom``)
    """

    def __init__(self, store, module, query, data, address, now):
        self.store = store
        self.module = module
        self.spel = module.NAAM
        self.query = query
        self.data = data
        self.address = address
        self.now = now
        self.rng = rng
        self.token = None
        self._beers = None

    # -- gegevens ---------------------------------------------------------

    def beers(self):
        """Alle actieve bieren uit bieren.json (zie bieren.py)."""
        if self._beers is None:
            self._beers = bieren.load(config.DATA_FILE)
        return self._beers

    def limit(self, bucket):
        """Rem af als deze bezoeker dit te vaak doet (zie config.RATE_LIMITS)."""
        limit = config.RATE_LIMITS.get(bucket)
        if limit and not self.store.allow(self.address, bucket, limit,
                                          config.RATE_WINDOW_SECONDS, self.now):
            raise ApiError(429, "slow_down",
                           "Even rustig aan: te veel verzoeken. Probeer het zo opnieuw.")

    # -- spelstand --------------------------------------------------------

    def create(self, state):
        """Bewaar een nieuw spel en geef het kaartje (token) terug."""
        state["spel"] = self.spel
        state["v"] = self.module.STATE_VERSION
        state["created"] = self.now
        state["touched"] = self.now
        state.setdefault("finished", None)
        state.setdefault("result", None)
        state["score_saved"] = False
        token = self.store.new_token()
        doc = self.store.game(token)
        doc.data = state
        doc.save()
        self.token = token
        if self.store.cleanup_due(self.now):
            self.store.cleanup(config.GAME_TTL_SECONDS, self.now)
        return token

    def load(self, token):
        """Haal het spel bij dit kaartje op. Onbekend kaartje: fout 404."""
        doc = self.store.game(token)
        state = doc.data if doc is not None else None
        if (doc is None or not doc.exists or not isinstance(state, dict)
                or state.get("spel") != self.spel
                or state.get("v") != self.module.STATE_VERSION):
            raise ApiError(404, "unknown_game",
                           "Dit spel bestaat niet (meer). Start een nieuw spel.")
        self.token = token
        return doc

    def commit(self, doc):
        """Bewaar de gewijzigde stand.

        Was een ander verzoek voor hetzelfde spel ons voor (twee tikken
        tegelijk, een tweede tabblad), dan wordt er NIETS bewaard en krijgt de
        browser fout 409 met de echte stand, zodat hij zich kan herstellen.
        Stuur dus nooit iets geheims naar de speler voordat commit gelukt is.
        """
        doc.data["touched"] = self.now
        try:
            doc.save()
        except Conflict:
            fresh = self.store.game(self.token)
            extra = {}
            if fresh is not None and isinstance(fresh.data, dict):
                extra["state"] = self.module.public_state(fresh.data, self.now)
            raise ApiError(409, "out_of_sync",
                           "Het spel loopt niet meer gelijk. Het bord wordt ververst.", extra)

    # -- uitslag ----------------------------------------------------------

    def set_result(self, state, board, sort, fields, ok=True):
        """Zet de uitslag van een afgelopen spel klaar voor de ranglijst.

        ``board``   naam van de ranglijst (bijvoorbeeld ``"bier-8"``)
        ``sort``    lijst getallen; LAGER is beter (meer punten = beter?
                    gebruik dan ``[-punten, tijd]``)
        ``fields``  wat er in de ranglijst getoond wordt (zie SCORE_FIELDS)
        ``ok``      ``False`` als de uitslag niet door een mens gehaald kan zijn
        """
        state["result"] = {"board": board, "sort": list(sort), "fields": dict(fields), "ok": bool(ok)}

    def finish_info(self, state):
        """Extra gegevens voor de browser zodra een spel uit is."""
        result = state.get("result")
        saved = bool(state.get("score_saved"))
        if not isinstance(result, dict):
            return {"can_save": False, "score_saved": saved}
        entries = board_entries(self.store.scores(self.spel).data, result["board"])
        rank = rank_for(entries, result["sort"])
        return {
            "board": result["board"],
            "rank": rank,
            "can_save": bool(result.get("ok")) and not saved and rank <= config.SCORES_KEEP,
            "top": rank <= config.SCORES_SHOW,
            "score_saved": saved,
        }
