# -*- coding: utf-8 -*-
"""De "balie" van de spelletjes: neemt een verzoek aan en geeft JSON terug.

Dit bestand weet niets van CGI of van een webserver. ``handle()`` krijgt de
methode, de vraag (querystring), de inhoud en het adres van de bezoeker, en
geeft ``(statuscode, kopregels, inhoud)`` terug. Daardoor kunnen de tests het
rechtstreeks aanroepen en gebruikt ``api/jelster.cgi`` precies dezelfde code.

Adres van een verzoek::

    jelster.cgi?spel=memory&action=flip      een actie van een spel
    jelster.cgi?action=health                werkt de installatie?
    jelster.cgi?action=ping                  ben je er? (zo vindt de browser de server)

Elk spel staat in een eigen bestand ``spel_<naam>.py`` (zie
``docs/SPEL_MAKEN.md``). Twee acties krijgt elk spel er gratis bij:

=========  =======  ==========================================================
actie      methode  wat
=========  =======  ==========================================================
score      POST     naam insturen voor de ranglijst  {"game": ..., "name": ...}
scores     GET      ranglijst bekijken               &bord=<naam van het bord>
=========  =======  ==========================================================
"""
import importlib
import json
import sys
import time

try:
    from urllib.parse import parse_qs
except ImportError:  # pragma: no cover
    parse_qs = None

import bieren
import config
import kern
from kern import ApiError
from storage import Conflict, Store, StorageError

JSON_HEADERS = [
    ("Content-Type", "application/json; charset=utf-8"),
    ("Cache-Control", "no-store"),
    ("X-Content-Type-Options", "nosniff"),
]

_modules = {}


def _json(status, payload):
    body = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    return status, list(JSON_HEADERS), body


def _error(status, code, message, extra=None):
    payload = {"ok": False, "error": code, "message": message}
    if extra:
        payload.update(extra)
    return _json(status, payload)


def game_module(name):
    """Het Python-bestand van een spel, of ``None`` als het er niet is."""
    if name not in config.GAMES:
        return None
    if name not in _modules:
        try:
            _modules[name] = importlib.import_module("spel_" + name)
        except ImportError as exc:
            # Alleen "dit spel is niet geinstalleerd" slikken we; een fout
            # binnen het spel zelf moet in het foutenlogboek komen.
            if getattr(exc, "name", None) != "spel_" + name:
                raise
            _modules[name] = None
    return _modules[name]


def _query(query_string):
    values = {}
    if not query_string:
        return values
    for key, items in parse_qs(query_string[:2000], keep_blank_values=False).items():
        if items:
            values[key] = items[0]
    return values


def _body(body, content_type):
    if "application/json" not in (content_type or "").lower():
        raise ApiError(415, "content_type", "Stuur JSON mee.")
    if body is None or len(body) > config.MAX_BODY_BYTES:
        raise ApiError(413, "too_large", "Verzoek is te groot.")
    # Diep geneste lijsten zijn nooit nodig en laten oudere Python-versies
    # struikelen; weiger ze voordat we gaan ontleden.
    if body.count(b"[") + body.count(b"{") > 300:
        raise ApiError(400, "bad_json", "Ongeldig verzoek.")
    try:
        data = json.loads(body.decode("utf-8"))
    except (ValueError, UnicodeDecodeError, RecursionError):
        raise ApiError(400, "bad_json", "Ongeldig verzoek.")
    if not isinstance(data, dict):
        raise ApiError(400, "bad_json", "Ongeldig verzoek.")
    return data


# ---------------------------------------------------------------------------
# Acties die elk spel krijgt
# ---------------------------------------------------------------------------

def action_score(ctx):
    """Zet de uitslag van een afgelopen spel op de ranglijst."""
    name = kern.clean_name(ctx.data.get("name"), config.NAME_MAX_LENGTH)
    if not name:
        raise ApiError(400, "bad_name", "Vul een naam in (letters en cijfers).")
    doc = ctx.load(ctx.data.get("game"))
    state = doc.data
    result = state.get("result")
    if state.get("finished") is None or not isinstance(result, dict):
        raise ApiError(409, "not_finished", "Dit spel is nog niet uit.")
    if not result.get("ok"):
        raise ApiError(422, "implausible", "Deze uitslag kan niet op de ranglijst.")
    if state.get("score_saved"):
        raise ApiError(409, "already_saved", "Deze score staat al op de ranglijst.")

    # Eerst in het spel zelf vastleggen dat de score is ingestuurd. Van twee
    # gelijktijdige verzoeken lukt dat er maar een; zo kan een spel nooit
    # twee keer op de lijst komen.
    state["score_saved"] = True
    state["touched"] = ctx.now
    try:
        doc.save()
    except Conflict:
        raise ApiError(409, "already_saved", "Deze score staat al op de ranglijst.")

    key = result["board"]
    entry = {
        "id": ctx.store.game_id(ctx.token),
        "name": name,
        "sort": result["sort"],
        "fields": result["fields"],
        "at": int(state["finished"]),
    }
    prune = getattr(ctx.module, "prune_boards", None)

    def change(data):
        rank, entries = kern.insert_entry(kern.board_entries(data, key), entry, config.SCORES_KEEP)
        data[key] = entries
        if prune is not None:
            prune(data, ctx.now)
        return rank, entries

    rank, entries = ctx.store.update_scores(ctx.spel, change)
    return {
        "rank": rank,
        "board": key,
        "scores": kern.public_entries(entries, ctx.module.SCORE_FIELDS, config.SCORES_SHOW),
    }


def action_scores(ctx):
    """Geef de ranglijst van een bord."""
    key = ctx.query.get("bord", "")
    if len(key) > 40 or not ctx.module.valid_board(key):
        raise ApiError(400, "bad_board", "Onbekende ranglijst.")
    entries = kern.board_entries(ctx.store.scores(ctx.spel).data, key)
    return {
        "board": key,
        "scores": kern.public_entries(entries, ctx.module.SCORE_FIELDS, config.SCORES_SHOW),
    }


COMMON_ACTIONS = {
    # naam: (methode, rem, functie)
    "score": ("POST", "score", action_score),
    "scores": ("GET", None, action_scores),
}


def health():
    """Voor de installatiecontrole: werkt alles wat de spelletjes nodig hebben?"""
    beers = bieren.load(config.DATA_FILE)
    writable = exclusive = False
    try:
        writable, exclusive = Store(config.VAR_DIR).probe()
    except StorageError:
        pass
    games = []
    missing = []
    for name in config.GAMES:
        try:
            module = game_module(name)
        except Exception:  # noqa: BLE001 - een kapot spel mag de controle niet breken
            module = None
        if module is None:
            missing.append(name)
        else:
            games.append({"naam": name, "titel": getattr(module, "TITEL", name)})
    return {
        "ok": True,
        "python": "%d.%d" % (sys.version_info[0], sys.version_info[1]),
        "beers": len(beers),
        "slogans": len(bieren.with_slogan(beers)),
        "labels": len(bieren.with_image(beers, config.LABEL_DIR)),
        "games": games,
        "missing": missing,
        "storage": writable,
        "exclusive": exclusive,
    }


# ---------------------------------------------------------------------------
# Ingang
# ---------------------------------------------------------------------------

def _dispatch(method, query_string, body, content_type, address, now):
    query = _query(query_string)
    action = query.get("action", "")
    spel = query.get("spel", "")
    method = (method or "GET").upper()

    if not spel:
        if action not in ("health", "ping"):
            raise ApiError(404, "unknown_action", "Onbekende actie.")
        if method not in ("GET", "HEAD"):
            raise ApiError(405, "method", "Deze actie werkt alleen met GET.")
        # ping: "ben je er?" (zo vindt de browser het adres van de server)
        return health() if action == "health" else {"ok": True}

    module = game_module(spel)
    if module is None:
        raise ApiError(404, "unknown_spel", "Dit spel is hier niet beschikbaar.")
    entry = module.ACTIONS.get(action) or COMMON_ACTIONS.get(action)
    if entry is None:
        raise ApiError(404, "unknown_action", "Onbekende actie.")
    wanted, bucket, func = entry
    if wanted == "POST":
        if method != "POST":
            raise ApiError(405, "method", "Deze actie werkt alleen met POST.")
        data = _body(body, content_type)
    elif method not in ("GET", "HEAD"):
        raise ApiError(405, "method", "Deze actie werkt alleen met GET.")
    else:
        data = {}
    try:
        store = Store(config.VAR_DIR)
    except StorageError:
        raise ApiError(500, "storage", "De server kan de spelstand niet bewaren. "
                                       "Controleer de schrijfrechten van de map _var.")
    ctx = kern.Ctx(store, module, query, data, address, now)
    if bucket:
        ctx.limit(bucket)
    result = func(ctx)
    result["ok"] = True
    return result


def handle(method, query_string, body, content_type=None, address=None, now=None):
    """Verwerk een verzoek. Geeft ``(status, kopregels, inhoud_in_bytes)`` terug."""
    now = time.time() if now is None else now
    try:
        return _json(200, _dispatch(method, query_string, body, content_type, address, now))
    except ApiError as exc:
        return _error(exc.status, exc.code, exc.message, exc.extra)
    except Conflict:
        return _error(409, "out_of_sync", "Het spel loopt niet meer gelijk. Probeer het opnieuw.")
    except StorageError:
        return _error(500, "storage", "De server kon de spelstand niet bewaren. "
                                      "Controleer de schrijfrechten van de map _var.")
