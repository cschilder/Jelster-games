# -*- coding: utf-8 -*-
"""Laatste Ronde: de ranglijst met de snelste tijd per hoofdstuk.

Het spel zelf draait helemaal in de browser. De server houdt alleen de klok
bij: de browser meldt wanneer een hoofdstuk begint en wanneer het uit is.

=========  =======  ==========================================================
actie      methode  wat
=========  =======  ==========================================================
new        POST     een hoofdstuk begint  {"level": 1..10}
klaar      POST     het hoofdstuk is uit  {"game", "ms", "geheim"}
                    ms = speeltijd volgens de browser (pauzes tellen niet mee)
                    geheim = 0 (niet gevonden), 1 (gevonden) of 2 (opgelost)
=========  =======  ==========================================================

Wat de server controleert: de gemelde speeltijd kan nooit korter zijn dan
het minimum, en nooit langer dan de tijd die volgens de klok van de server
echt verstreken is tussen ``new`` en ``klaar``. Een tijd op de ranglijst is
dus altijd echt "uitgezeten". Of de speler onderweg eerlijk speelde kan de
server niet zien, want het spel loopt in de browser.
"""
from kern import ApiError, is_int

NAAM = "ronde"
TITEL = "Laatste Ronde"
STATE_VERSION = 1
SCORE_FIELDS = ("ms", "geheim")

# --- Instellingen van dit spel ------------------------------------------------
LEVELS = 10
# Sneller dan dit is geen enkel hoofdstuk uit te spelen.
MIN_SECONDS = 15
# De klok van de browser mag door de verbinding iets voorlopen op de server.
GRACE_SECONDS = 3
MAX_MS = 6 * 60 * 60 * 1000


def board(level):
    return "h%d" % level


def valid_board(key):
    return key in [board(n) for n in range(1, LEVELS + 1)]


def is_plausible(ms, elapsed_seconds):
    """Kan deze speeltijd kloppen met wat de server zelf gemeten heeft?"""
    return MIN_SECONDS * 1000 <= ms <= (elapsed_seconds + GRACE_SECONDS) * 1000


def public_state(state, now):
    return {"level": state["level"], "finished": state["finished"] is not None,
            "ms": state.get("ms"), "geheim": state.get("geheim")}


def action_new(ctx):
    level = ctx.data.get("level")
    if not is_int(level) or not 1 <= level <= LEVELS:
        raise ApiError(400, "bad_level", "Onbekend hoofdstuk.")
    token = ctx.create({"level": level, "ms": None, "geheim": 0})
    return {"game": token, "level": level}


def action_klaar(ctx):
    doc = ctx.load(ctx.data.get("game"))
    state = doc.data
    if state["finished"] is None:
        ms = ctx.data.get("ms")
        geheim = ctx.data.get("geheim", 0)
        if not is_int(ms) or not 0 < ms <= MAX_MS:
            raise ApiError(400, "bad_ms", "Ongeldige tijd.")
        if not is_int(geheim) or not 0 <= geheim <= 2:
            raise ApiError(400, "bad_geheim", "Ongeldig verzoek.")
        state["ms"] = ms
        state["geheim"] = geheim
        state["finished"] = ctx.now
        ctx.set_result(state, board(state["level"]), [ms], {"ms": ms, "geheim": geheim},
                       ok=is_plausible(ms, ctx.now - state["created"]))
        ctx.commit(doc)
    result = public_state(state, ctx.now)
    result.update(ctx.finish_info(state))
    # Klopte de tijd met de klok van de server? Zo niet, dan telt hij niet mee.
    result["geldig"] = bool(state["result"]["ok"])
    return result


ACTIONS = {
    # naam: (methode, rem, functie)
    "new": ("POST", "new", action_new),
    "klaar": ("POST", None, action_klaar),
}
