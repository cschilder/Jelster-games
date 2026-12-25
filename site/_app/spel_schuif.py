# -*- coding: utf-8 -*-
"""Schuifpuzzel: de acties die de browser kan aanroepen.

De spelregels zelf staan in ``schuif_game.py``; dit bestand koppelt ze aan de
opslag en de ranglijst.

=========  =======  ==========================================================
actie      methode  wat
=========  =======  ==========================================================
info       GET      welke formaten er zijn en of er etiketten zijn
new        POST     nieuw spel  {"size": "3" | "4" | "5"}
move       POST     zetten doorgeven  {"game", "seq", "moves": [vakje, ...]}
state      POST     stand opvragen (na herladen van de pagina)  {"game"}
=========  =======  ==========================================================

Hoe ``move`` werkt
------------------
De browser schuift de tegels meteen (dat voelt vlot) en stuurt de zetten
daarna in groepjes naar de server. ``moves`` is een lijst van 1 tot 40
vakjes (0 = linksboven) waarop getikt is. ``seq`` is het aantal zetten dat de
server al geteld had toen de browser het groepje maakte.

De server speelt elk tikje na op zijn EIGEN bord. Klopt er een niet (niet in
de rij of kolom van het gat, of het spel is al uit), dan wordt het hele
groepje geweigerd (fout 409) en krijgt de browser de echte stand terug.
Komt precies hetzelfde groepje nog een keer (haperende verbinding), dan
krijgt de browser hetzelfde antwoord en wordt er niets dubbel geteld.

Het allereerste groepje mag maar een tikje bevatten. Daarmee start de klok
van de server; zo kan niemand eerst stiekem een heel stuk schuiven en dat
dan in een keer insturen om tijd te winnen.

Eerlijk is eerlijk
------------------
Bij dit spel ligt alles open op tafel: de browser kent de hele stand. Een
programma kan dus een oplossing uitrekenen. Wat de server WEL garandeert: de
getelde zetten zijn echt gedaan, in de goede volgorde, vanaf de stand die de
server zelf schudde, en de tijd is door de server gemeten. De server deelt
ook geen puzzels uit die bijna af zijn (``MIN_DISTANCE``). Geluk met het
schudden blijft er wel: de ene puzzel is in minder zetten op te lossen dan
de andere.
"""
import bieren
import config
import schuif_game as sg
from kern import ApiError, is_int

NAAM = "schuif"
TITEL = "Schuifpuzzel"
STATE_VERSION = 1
SCORE_FIELDS = ("moves", "ms")

# --- Instellingen van dit spel ------------------------------------------------
SIZES = ("3", "4", "5")        # 3x3, 4x4 en 5x5; ook de namen van de ranglijsten
DEFAULT_SIZE = "4"
MAX_BATCH = 40                 # zoveel tikjes mogen er in een verzoek
MAX_MOVES = 20000              # daarna is het genoeg geweest
# Sneller dan dit gemiddeld per zet kan een mens niet schuiven; zulke
# uitslagen komen niet op de ranglijst.
MIN_MS_PER_MOVE = 120
# Een geschudde puzzel kost minstens zoveel zetten (per formaat). Zonder deze
# ondergrens kan iemand net zo lang "nieuw spel" vragen tot er een puzzel komt
# die bijna af is, en zo met een paar zetten bovenaan de ranglijst komen.
# (Ongeveer een op de vier, vijftien en vijftig schudbeurten valt hierdoor af.)
MIN_DISTANCE = {3: 12, 4: 30, 5: 60}


def valid_board(key):
    """Bestaat er een ranglijst met deze naam?"""
    return key in SIZES


def elapsed_ms(state, now):
    """Speeltijd in milliseconden: van de eerste zet tot nu (of tot het einde)."""
    if state["started"] is None:
        return 0
    end = state["finished"] if state["finished"] is not None else now
    return max(0, int(round((end - state["started"]) * 1000)))


def public_state(state, now):
    """Alles wat de browser nodig heeft om het spel (opnieuw) te tekenen."""
    return {
        "size": state["size"],
        "cells": list(state["cells"]),
        "moves": state["moves"],
        "ms": elapsed_ms(state, now),
        "running": state["started"] is not None and state["finished"] is None,
        "finished": state["finished"] is not None,
        "img": state["img"],
        "beer": state["beer"],
    }


def _labels(ctx):
    """De bieren waarvan het etiket echt op de server staat."""
    return bieren.with_image(ctx.beers(), config.LABEL_DIR)


def action_info(ctx):
    return {
        # Zonder etiketten gebruikt het spel zijn eigen plaat; spelen kan dus altijd.
        "playable": True,
        "sizes": list(SIZES),
        "default_size": DEFAULT_SIZE,
        "labels": len(_labels(ctx)),
        "max_batch": MAX_BATCH,
        "name_max": config.NAME_MAX_LENGTH,
    }


def action_new(ctx):
    size = ctx.data.get("size")
    if not isinstance(size, str) or size not in SIZES:
        raise ApiError(400, "bad_size", "Dit formaat bestaat niet.")
    labels = _labels(ctx)
    beer = ctx.rng.choice(labels) if labels else None
    state = {
        "size": int(size),
        "cells": sg.shuffled_cells(int(size), ctx.rng, MIN_DISTANCE[int(size)]),
        "moves": 0,
        "started": None,             # tijdstip van de eerste zet
        "img": beer["afbeelding"] if beer else "",     # "" = de ingebouwde plaat
        "beer": beer["naam"] if beer else "",
        "last": None,                # het laatst verwerkte groepje (voor herhalingen)
    }
    token = ctx.create(state)
    result = public_state(state, ctx.now)
    result["game"] = token
    return result


def _check_batch(data, cells_count):
    """Controleer ``seq`` en ``moves``; geeft ze terug of meldt fout 400."""
    seq = data.get("seq")
    taps = data.get("moves")
    if not is_int(seq) or not 0 <= seq <= MAX_MOVES:
        raise ApiError(400, "bad_request", "Ongeldig verzoek.")
    if not isinstance(taps, list) or not 1 <= len(taps) <= MAX_BATCH:
        raise ApiError(400, "bad_request", "Ongeldig verzoek.")
    for tap in taps:
        if not is_int(tap) or not 0 <= tap < cells_count:
            raise ApiError(400, "bad_request", "Ongeldig verzoek.")
    return seq, taps


def _answer(ctx, state, ms, replay):
    """Het antwoord op een groepje zetten."""
    result = {
        "moves": state["moves"],
        "ms": ms,
        "finished": state["finished"] is not None,
        "replay": replay,
    }
    if result["finished"]:
        result.update(ctx.finish_info(state))
    return result


def action_move(ctx):
    doc = ctx.load(ctx.data.get("game"))
    state = doc.data
    seq, taps = _check_batch(ctx.data, len(state["cells"]))

    def refuse(code, message):
        raise ApiError(409, code, message, {"state": public_state(state, ctx.now)})

    # Hetzelfde groepje nog een keer? Dan hetzelfde antwoord, niets dubbel.
    last = state["last"]
    if last and last["seq"] == seq and last["taps"] == taps:
        return _answer(ctx, state, last["ms"], True)
    if seq != state["moves"]:
        refuse("out_of_sync", "Het spel loopt niet meer gelijk. Het bord wordt ververst.")
    if state["finished"] is not None:
        refuse("game_over", "Dit spel is al uit.")
    if state["moves"] == 0 and len(taps) != 1:
        refuse("first_move", "Begin met een enkele zet.")

    # Naspelen op een kopie: pas als alles klopt nemen we de nieuwe stand over.
    cells = list(state["cells"])
    count = 0
    for position, tap in enumerate(taps):
        moved = sg.slide(cells, state["size"], tap)
        if not moved:
            refuse("bad_move", "Die tegel kan niet schuiven.")
        count += moved
        if sg.is_solved(cells) and position != len(taps) - 1:
            refuse("bad_move", "De puzzel was al opgelost.")
    if state["moves"] + count > MAX_MOVES:
        refuse("too_many", "Dit spel duurt te lang. Start een nieuw spel.")

    state["cells"] = cells
    state["moves"] += count
    if state["started"] is None:
        state["started"] = ctx.now
    if sg.is_solved(cells):
        state["finished"] = ctx.now
        ms = elapsed_ms(state, ctx.now)
        human = ms >= state["moves"] * MIN_MS_PER_MOVE
        ctx.set_result(state, str(state["size"]), [state["moves"], ms],
                       {"moves": state["moves"], "ms": ms}, ok=human)
    ms = elapsed_ms(state, ctx.now)
    state["last"] = {"seq": seq, "taps": list(taps), "ms": ms}
    # Eerst bewaren, dan antwoorden. Waren twee verzoeken tegelijk onderweg,
    # dan lukt het bewaren er maar bij een; de ander krijgt fout 409.
    ctx.commit(doc)
    return _answer(ctx, state, ms, False)


def action_state(ctx):
    state = ctx.load(ctx.data.get("game")).data
    result = public_state(state, ctx.now)
    if state["finished"] is not None:
        result.update(ctx.finish_info(state))
    return result


ACTIONS = {
    # naam: (methode, rem, functie)
    "info": ("GET", None, action_info),
    "new": ("POST", "new", action_new),
    "move": ("POST", None, action_move),
    "state": ("POST", None, action_state),
}
