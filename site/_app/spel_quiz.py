# -*- coding: utf-8 -*-
"""Bierquiz: de acties die de browser kan aanroepen.

De spelregels zelf (vragen maken, nakijken, punten) staan in
``quiz_game.py``; dit bestand koppelt ze aan de opslag en de ranglijst.

=========  =======  ==========================================================
actie      methode  wat
=========  =======  ==========================================================
info       GET      kan er gespeeld worden, en met welke regels
new        POST     nieuw spel; geeft alleen de eerste vraag  {}
answer     POST     antwoord geven  {"game", "seq", "choice"}
                    choice = 0-3, of null als de tijd om is
next       POST     de volgende vraag ophalen (de klok start)  {"game", "seq"}
state      POST     stand opvragen (na herladen van de pagina)  {"game"}
=========  =======  ==========================================================

``seq`` is het aantal vragen dat al beantwoord is. Het goede antwoord gaat
pas naar de browser nadat het antwoord van de speler is opgeslagen.
"""
import quiz_game as qg
from kern import ApiError

NAAM = "quiz"
TITEL = "Bierquiz"
STATE_VERSION = qg.STATE_VERSION
SCORE_FIELDS = ("points", "ms")
BOARD = "quiz-10"           # de ene ranglijst van dit spel

public_state = qg.public_state


def valid_board(key):
    """Bestaat er een ranglijst met deze naam?"""
    return key == BOARD


def _error(exc, state, now):
    """Spelfout -> nette foutmelding. Bij 409 ("nu niet") gaat de echte stand
    mee, zodat de browser zich kan herstellen."""
    extra = {"state": qg.public_state(state, now)} if exc.status == 409 else None
    return ApiError(exc.status, exc.code, exc.message, extra)


def _load(ctx):
    doc = ctx.load(ctx.data.get("game"))
    return doc, doc.data


def action_info(ctx):
    return {
        "playable": qg.playable(ctx.beers()),
        "total": qg.TOTAL,
        "limit_ms": qg.LIMIT_MS,
        "points_right": qg.POINTS_RIGHT,
        "points_speed": qg.POINTS_SPEED,
        "board": BOARD,
    }


def action_new(ctx):
    try:
        state = qg.new_game(ctx.beers(), ctx.rng, ctx.now)
    except qg.GameError as exc:
        raise ApiError(exc.status, exc.code, exc.message)
    token = ctx.create(state)
    result = qg.public_state(state, ctx.now)
    result["game"] = token
    return result


def action_answer(ctx):
    doc, state = _load(ctx)
    try:
        result, replay = qg.answer(state, ctx.data.get("choice"), ctx.data.get("seq"), ctx.now)
    except qg.GameError as exc:
        raise _error(exc, state, ctx.now)
    if not replay:
        if state["finished"] is not None:
            ctx.set_result(state, BOARD, [-state["points"], state["ms"]],
                           {"points": state["points"], "ms": state["ms"]},
                           ok=qg.is_plausible(state))
        # Eerst bewaren. Lukt dat niet (twee antwoorden tegelijk), dan gaat
        # het goede antwoord niet naar de speler.
        ctx.commit(doc)
    result["replay"] = replay
    if state["finished"] is not None and result["finished"]:
        result.update(ctx.finish_info(state))
    return result


def action_next(ctx):
    doc, state = _load(ctx)
    try:
        changed = qg.next_question(state, ctx.data.get("seq"), ctx.now)
    except qg.GameError as exc:
        raise _error(exc, state, ctx.now)
    if changed:
        ctx.commit(doc)
    return qg.public_state(state, ctx.now)


def action_state(ctx):
    doc, state = _load(ctx)
    result = qg.public_state(state, ctx.now)
    if state["finished"] is not None:
        result.update(ctx.finish_info(state))
    return result


ACTIONS = {
    # naam: (methode, rem, functie)
    "info": ("GET", None, action_info),
    "new": ("POST", "new", action_new),
    "answer": ("POST", None, action_answer),
    "next": ("POST", None, action_next),
    "state": ("POST", None, action_state),
}
