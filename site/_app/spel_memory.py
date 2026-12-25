# -*- coding: utf-8 -*-
"""Memory: de acties die de browser kan aanroepen.

De spelregels zelf staan in ``memory_game.py``; dit bestand koppelt ze aan
de opslag en de ranglijst.

=========  =======  ==========================================================
actie      methode  wat
=========  =======  ==========================================================
info       GET      welke spelvormen en bordformaten er zijn
new        POST     nieuw spel  {"mode", "pairs", "players"} of {"daily": true}
flip       POST     een kaart omdraaien  {"game", "index", "seq"}
state      POST     stand opvragen (na herladen van de pagina)  {"game"}
=========  =======  ==========================================================
"""
import re
import time

import bieren
import config
import memory_game as mg
from kern import ApiError, is_int

NAAM = "memory"
TITEL = "Memory"
STATE_VERSION = mg.STATE_VERSION
SCORE_FIELDS = ("moves", "ms")

public_state = mg.public_state

_BOARD = re.compile(r"^(spreuk|bier|etiket)-(\d{1,2})$")
_DAY = re.compile(r"^dag-(\d{4})-(\d{2})-(\d{2})$")


def valid_board(key):
    match = _BOARD.match(key)
    if match:
        return match.group(1) in config.MODES and int(match.group(2)) in config.PAIR_OPTIONS
    return bool(_DAY.match(key))


def prune_boards(data, now):
    """Gooi de dagborden van langer dan een maand geleden weg."""
    oldest = today(now - config.DAILY_KEEP_DAYS * 86400)
    for key in [k for k in data if _DAY.match(k) and k[4:] < oldest]:
        del data[key]


def today(now):
    return time.strftime("%Y-%m-%d", time.localtime(now))


def _entries(ctx, mode):
    """De bieren die in deze spelvorm kunnen meedoen."""
    entries = bieren.with_slogan(ctx.beers())
    if mode == mg.KIND_LABEL:
        entries = bieren.with_image(entries, config.LABEL_DIR)
    return entries


def _options(ctx):
    options = {}
    for mode in config.MODES:
        pairs = mg.available_pairs(len(_entries(ctx, mode)), config.PAIR_OPTIONS)
        if pairs:
            options[mode] = pairs
    return options


def _daily(ctx):
    """Gegevens van het bord van de dag, of ``None`` als het niet kan."""
    entries = _entries(ctx, config.DAILY_MODE)
    if config.DAILY_MODE not in config.MODES or len(entries) < config.DAILY_PAIRS:
        return None
    return {"date": today(ctx.now), "pairs": config.DAILY_PAIRS, "mode": config.DAILY_MODE}


def _finished(ctx, state, result):
    """Vul het antwoord aan zodra het spel uit is."""
    if state["players"] > 1:
        result["winners"] = mg.winners(state)
        result["can_save"] = False
        return
    result.update(ctx.finish_info(state))


def action_info(ctx):
    options = _options(ctx)
    return {
        "modes": [m for m in config.MODES if m in options],
        "pair_options": options,
        "default_pairs": config.DEFAULT_PAIRS,
        "max_players": config.MAX_PLAYERS,
        "daily": _daily(ctx),
        "slogans": len(_entries(ctx, mg.KIND_SLOGAN)),
        "name_max": config.NAME_MAX_LENGTH,
    }


def action_new(ctx):
    data = ctx.data
    players = data.get("players", 1)
    if not is_int(players) or not 1 <= players <= config.MAX_PLAYERS:
        raise ApiError(400, "bad_players", "Ongeldig aantal spelers.")
    try:
        if data.get("daily") is True:
            daily = _daily(ctx)
            if daily is None:
                raise ApiError(400, "no_daily", "Het bord van de dag is er nu niet.")
            entries = _entries(ctx, daily["mode"])
            chosen = mg.daily_choice(entries, daily["pairs"], daily["date"], ctx.store.salt())
            state = mg.new_game(entries, daily["mode"], daily["pairs"], ctx.rng, ctx.now,
                                chosen=chosen, daily=daily["date"])
        else:
            mode = data.get("mode")
            pairs = data.get("pairs")
            if mode not in config.MODES:
                raise ApiError(400, "bad_mode", "Onbekende spelvorm.")
            entries = _entries(ctx, mode)
            if pairs not in mg.available_pairs(len(entries), config.PAIR_OPTIONS):
                raise ApiError(400, "bad_pairs", "Dit bordformaat is niet beschikbaar.")
            state = mg.new_game(entries, mode, pairs, ctx.rng, ctx.now, players=players)
    except mg.GameError as exc:
        raise ApiError(exc.status, exc.code, exc.message)
    token = ctx.create(state)
    result = mg.public_state(state, ctx.now)
    result["game"] = token
    return result


def action_flip(ctx):
    doc = ctx.load(ctx.data.get("game"))
    state = doc.data
    try:
        result = mg.flip(state, ctx.data.get("index"), ctx.data.get("seq"), ctx.now)
    except mg.GameError as exc:
        extra = {"state": mg.public_state(state, ctx.now)} if exc.status == 409 else None
        raise ApiError(exc.status, exc.code, exc.message, extra)
    if not result.get("replay"):
        if state["finished"] is not None and state["players"] == 1:
            ms = mg.elapsed_ms(state, state["finished"])
            ctx.set_result(state, mg.board_key(state), [state["moves"], ms],
                           {"moves": state["moves"], "ms": ms},
                           ok=mg.is_plausible(state, config.MIN_MS_PER_FLIP))
        # Pas als de stand bewaard is gaat de kaart naar de speler. Lukt het
        # bewaren niet (twee tikken tegelijk), dan ziet hij deze kaart niet.
        ctx.commit(doc)
    # De klok van de server; de browser zet zijn klok hier gelijk mee.
    result["elapsed_ms"] = mg.elapsed_ms(state, ctx.now)
    if result.get("finished"):
        _finished(ctx, state, result)
    return result


def action_state(ctx):
    state = ctx.load(ctx.data.get("game")).data
    result = mg.public_state(state, ctx.now)
    if state["finished"] is not None:
        _finished(ctx, state, result)
    return result


ACTIONS = {
    # naam: (methode, rem, functie)
    "info": ("GET", None, action_info),
    "new": ("POST", "new", action_new),
    "flip": ("POST", None, action_flip),
    "state": ("POST", None, action_state),
}
