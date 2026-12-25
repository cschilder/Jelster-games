# -*- coding: utf-8 -*-
"""Raad het bier: de acties die de browser kan aanroepen.

De spelregels zelf (hints, punten) staan in ``raad_game.py``; dit bestand
koppelt ze aan de opslag en de ranglijst.

=========  =======  ==========================================================
actie      methode  wat
=========  =======  ==========================================================
info       GET      kan er gespeeld worden + de lijst met alle biernamen
new        POST     nieuw spel: ronde 1 met de eerste hint  {}
hint       POST     volgende hint (kost punten)  {"game", "seq"}
guess      POST     een bier raden  {"game", "seq", "beer": "<naam uit de lijst>"}
giveup     POST     de ronde opgeven (0 punten)  {"game", "seq"}
next       POST     naar de volgende ronde  {"game", "seq"}
state      POST     stand opvragen (na herladen van de pagina)  {"game"}
=========  =======  ==========================================================

Elk antwoord van new/hint/guess/giveup/next/state bevat de hele openbare
stand (zie ``raad_game.public_state``). De naam van het geheime bier zit daar
pas in als de ronde afgelopen is. Na een zet staat in ``event`` wat er
gebeurde, bijvoorbeeld ``{"type": "guess", "beer": "...", "correct": false}``.
"""
import raad_game as rg
from kern import ApiError

NAAM = "raad"
TITEL = "Raad het bier"
STATE_VERSION = rg.STATE_VERSION
SCORE_FIELDS = ("points", "ms")
BOARD = "raad-%d" % rg.ROUNDS       # naam van de ranglijst: "raad-5"
MAX_NAME_INPUT = 80                 # langer dan dit is geen biernaam

public_state = rg.public_state


def valid_board(key):
    """Bestaat er een ranglijst met deze naam?"""
    return key == BOARD


def _names(ctx):
    """Alle biernamen: zo geschreven als sleutel -> zoals ze in de lijst staan."""
    return dict((rg.name_key(b["naam"]), b["naam"]) for b in ctx.beers())


def _answer(ctx, state):
    """De openbare stand, met de ranglijstgegevens erbij als het spel uit is."""
    result = rg.public_state(state, ctx.now)
    if state["finished"] is not None:
        result.update(ctx.finish_info(state))
        # Te snel gespeeld om echt te zijn? Dan zegt de browser dat erbij.
        result["eligible"] = bool((state.get("result") or {}).get("ok"))
    return result


def action_info(ctx):
    beers = ctx.beers()
    ok = rg.playable(beers)
    result = {
        "playable": ok,
        "beers": sorted((b["naam"] for b in beers), key=rg.name_key) if ok else [],
        "rounds": rg.ROUNDS,
        "start_points": rg.START_POINTS,
        "hint_cost": rg.HINT_COST,
        "wrong_cost": rg.WRONG_COST,
        "min_points": rg.MIN_POINTS,
        "board": BOARD,
    }
    if not ok:
        result["message"] = "Er zijn te weinig bieren om dit spel te spelen."
    return result


def action_new(ctx):
    try:
        state = rg.new_game(ctx.beers(), ctx.rng, ctx.now)
    except rg.GameError as exc:
        raise ApiError(exc.status, exc.code, exc.message)
    token = ctx.create(state)
    result = rg.public_state(state, ctx.now)
    result["game"] = token
    return result


def _move(ctx, action):
    """Gezamenlijke afhandeling van hint, guess, giveup en next."""
    beer = None
    if action == "guess":
        # Eerst de invoer controleren: het moet een naam uit de bierlijst zijn.
        value = ctx.data.get("beer")
        if not isinstance(value, str) or not value.strip() or len(value) > MAX_NAME_INPUT:
            raise ApiError(400, "bad_beer", "Kies een bier uit de lijst.")
        beer = _names(ctx).get(rg.name_key(value))
        if beer is None:
            raise ApiError(400, "unknown_beer", "Dit bier staat niet in de lijst.")
    doc = ctx.load(ctx.data.get("game"))
    state = doc.data
    try:
        event = rg.move(state, action, ctx.data.get("seq"), beer, ctx.now)
    except rg.GameError as exc:
        extra = {"state": rg.public_state(state, ctx.now)} if exc.status == 409 else None
        raise ApiError(exc.status, exc.code, exc.message, extra)
    if not event.get("replay"):
        if state["finished"] is not None:
            ms = rg.elapsed_ms(state, state["finished"])
            # Lager is beter op de ranglijst, dus de punten met een min ervoor.
            ctx.set_result(state, BOARD, [-state["total"], ms],
                           {"points": state["total"], "ms": ms}, ok=rg.is_plausible(state))
        # Eerst bewaren. Pas daarna stellen we het antwoord samen (met de
        # nieuwe hint of de naam van het bier). Lukt het bewaren niet omdat
        # een ander verzoek voor was, dan gaat er niets geheims de deur uit.
        ctx.commit(doc)
    result = _answer(ctx, state)
    result["event"] = event
    return result


def action_hint(ctx):
    return _move(ctx, "hint")


def action_guess(ctx):
    return _move(ctx, "guess")


def action_giveup(ctx):
    return _move(ctx, "giveup")


def action_next(ctx):
    return _move(ctx, "next")


def action_state(ctx):
    return _answer(ctx, ctx.load(ctx.data.get("game")).data)


ACTIONS = {
    # naam: (methode, rem, functie)
    "info": ("GET", None, action_info),
    "new": ("POST", "new", action_new),         # "new" = geremd per bezoeker
    "hint": ("POST", None, action_hint),
    "guess": ("POST", None, action_guess),
    "giveup": ("POST", None, action_giveup),
    "next": ("POST", None, action_next),
    "state": ("POST", None, action_state),
}
