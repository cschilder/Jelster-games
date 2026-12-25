# -*- coding: utf-8 -*-
"""De "balie" van het spel: neemt een verzoek aan en geeft JSON terug.

Dit bestand weet niets van CGI of van een webserver. ``handle()`` krijgt de
methode, de vraag (querystring), de inhoud en het adres van de bezoeker, en
geeft ``(statuscode, kopregels, inhoud)`` terug. Daardoor kunnen de tests het
rechtstreeks aanroepen en gebruikt ``api/memory.cgi`` precies dezelfde code.

Acties (``?action=...``):

=========  =======  ==========================================================
actie      methode  wat
=========  =======  ==========================================================
info       GET      welke spelvormen en bordformaten er zijn
new        POST     nieuw spel starten -> kaartje ("game") terug
flip       POST     één kaart omdraaien
state      POST     stand opvragen (na herladen van de pagina)
score      POST     naam insturen voor de ranglijst
scores     GET      ranglijst bekijken
health     GET      werkt de installatie?
=========  =======  ==========================================================
"""
import json
import os
import random
import sys
import time

try:
    from urllib.parse import parse_qs
except ImportError:  # pragma: no cover
    parse_qs = None

import config
import memory_game as mg
from storage import Store, StorageError

JSON_HEADERS = [
    ("Content-Type", "application/json; charset=utf-8"),
    ("Cache-Control", "no-store"),
    ("X-Content-Type-Options", "nosniff"),
]

_rng = random.SystemRandom()


class ApiError(Exception):
    def __init__(self, status, code, message, extra=None):
        Exception.__init__(self, message)
        self.status = status
        self.code = code
        self.message = message
        self.extra = extra or {}


def _json(status, payload):
    body = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    return status, list(JSON_HEADERS), body


def _error(status, code, message, extra=None):
    payload = {"ok": False, "error": code, "message": message}
    if extra:
        payload.update(extra)
    return _json(status, payload)


def load_entries():
    """Lees de spreuken. Een kapot of ontbrekend bestand geeft een lege lijst."""
    try:
        with open(config.DATA_FILE, "r", encoding="utf-8") as handle:
            raw = json.load(handle)
    except (IOError, OSError, ValueError):
        return []
    return mg.usable_entries(raw)


def _query(query_string):
    values = {}
    if not query_string:
        return values
    for key, items in parse_qs(query_string, keep_blank_values=False).items():
        if items:
            values[key] = items[0]
    return values


def _body(method, body, content_type):
    if method != "POST":
        raise ApiError(405, "method", "Deze actie werkt alleen met POST.")
    if "application/json" not in (content_type or "").lower():
        raise ApiError(415, "content_type", "Stuur JSON mee.")
    if body is None or len(body) > config.MAX_BODY_BYTES:
        raise ApiError(413, "too_large", "Verzoek is te groot.")
    try:
        data = json.loads(body.decode("utf-8"))
    except (ValueError, UnicodeDecodeError):
        raise ApiError(400, "bad_json", "Ongeldig verzoek.")
    if not isinstance(data, dict):
        raise ApiError(400, "bad_json", "Ongeldig verzoek.")
    return data


def _limit(store, address, bucket, now):
    limit = config.RATE_LIMITS.get(bucket)
    if limit and not store.allow(address, bucket, limit, config.RATE_WINDOW_SECONDS, now):
        raise ApiError(429, "slow_down", "Even rustig aan: te veel verzoeken. Probeer het zo opnieuw.")


def _public_scores(items):
    return [
        {"name": s["name"], "moves": s["moves"], "ms": s["ms"], "at": s.get("at", 0)}
        for s in items[:config.SCORES_SHOW]
    ]


def _board_scores(store, key):
    with store.scores() as doc:
        data = doc.data if isinstance(doc.data, dict) else {}
        items = data.get(key)
        return list(items) if isinstance(items, list) else []


def _finish_info(store, state):
    """Extra gegevens zodra een spel uit is: de plaats op de ranglijst."""
    ms = mg.elapsed_ms(state, state["finished"])
    scores = _board_scores(store, mg.board_key(state["mode"], state["pairs"]))
    rank = mg.rank_for(scores, state["moves"], ms)
    plausible = mg.is_plausible(state, config.MIN_MS_PER_FLIP)
    return {
        "elapsed_ms": ms,
        "rank": rank,
        "can_save": plausible and not state.get("score_saved") and rank <= config.SCORES_KEEP,
        "top": rank <= config.SCORES_SHOW,
    }


def _open_game(store, token):
    """Open het spel dat bij dit kaartje hoort (met slot)."""
    if store.game_path(token) is None:
        raise ApiError(404, "unknown_game", "Dit spel bestaat niet (meer). Start een nieuw spel.")
    return store.game(token)


def _load_game(doc):
    state = doc.data
    if not doc.exists or not isinstance(state, dict) or state.get("v") != mg.STATE_VERSION:
        raise ApiError(404, "unknown_game", "Dit spel bestaat niet (meer). Start een nieuw spel.")
    return state


# ---------------------------------------------------------------------------
# Acties
# ---------------------------------------------------------------------------

def action_info(store, query, data, address, now):
    entries = load_entries()
    return {
        "ok": True,
        "modes": list(config.MODES),
        "pair_options": mg.available_pairs(len(entries), config.PAIR_OPTIONS),
        "default_pairs": config.DEFAULT_PAIRS,
        "slogans": len(entries),
        "name_max": config.NAME_MAX_LENGTH,
    }


def action_new(store, query, data, address, now):
    _limit(store, address, "new", now)
    entries = load_entries()
    mode = data.get("mode")
    pairs = data.get("pairs")
    if mode not in config.MODES:
        raise ApiError(400, "bad_mode", "Onbekende spelvorm.")
    if pairs not in mg.available_pairs(len(entries), config.PAIR_OPTIONS):
        raise ApiError(400, "bad_pairs", "Dit bordformaat is niet beschikbaar.")
    state = mg.new_game(entries, mode, pairs, _rng, now)
    token = store.new_token()
    with store.game(token) as doc:
        doc.data = state
    if _rng.randrange(50) == 0:
        store.cleanup(config.GAME_TTL_SECONDS, now)
    result = mg.public_state(state, now)
    result.update({"ok": True, "game": token})
    return result


def action_flip(store, query, data, address, now):
    _limit(store, address, "flip", now)
    with _open_game(store, data.get("game")) as doc:
        state = _load_game(doc)
        try:
            result = mg.flip(state, data.get("index"), data.get("seq"), now)
        except mg.GameError as exc:
            extra = {}
            if exc.status == 409:
                extra["state"] = mg.public_state(state, now)
            raise ApiError(exc.status, exc.code, exc.message, extra)
        doc.data = state
    if result.get("finished"):
        result.update(_finish_info(store, state))
    result["ok"] = True
    return result


def action_state(store, query, data, address, now):
    _limit(store, address, "read", now)
    with _open_game(store, data.get("game")) as doc:
        state = _load_game(doc)
        result = mg.public_state(state, now)
    if state["finished"] is not None:
        result.update(_finish_info(store, state))
    result["ok"] = True
    return result


def action_score(store, query, data, address, now):
    _limit(store, address, "score", now)
    name = mg.clean_name(data.get("name"), config.NAME_MAX_LENGTH)
    if not name:
        raise ApiError(400, "bad_name", "Vul een naam in (letters en cijfers).")
    with _open_game(store, data.get("game")) as doc:
        state = _load_game(doc)
        if state["finished"] is None:
            raise ApiError(409, "not_finished", "Dit spel is nog niet uit.")
        if state.get("score_saved"):
            raise ApiError(409, "already_saved", "Deze score staat al op de ranglijst.")
        if not mg.is_plausible(state, config.MIN_MS_PER_FLIP):
            raise ApiError(422, "implausible", "Deze uitslag kan niet op de ranglijst.")
        key = mg.board_key(state["mode"], state["pairs"])
        entry = {
            "name": name,
            "moves": state["moves"],
            "ms": mg.elapsed_ms(state, state["finished"]),
            "at": int(state["finished"]),
        }
        with store.scores() as scores_doc:
            scores = scores_doc.data if isinstance(scores_doc.data, dict) else {}
            board = scores.get(key)
            if not isinstance(board, list):
                board = []
            rank = mg.insert_score(board, entry, config.SCORES_KEEP)
            scores[key] = board
            scores_doc.data = scores
        state["score_saved"] = True
        state["touched"] = now
        doc.data = state
    return {
        "ok": True,
        "rank": rank,
        "board": key,
        "scores": _public_scores(board),
    }


def action_scores(store, query, data, address, now):
    _limit(store, address, "read", now)
    mode = query.get("mode")
    try:
        pairs = int(query.get("pairs", ""))
    except ValueError:
        pairs = None
    if mode not in config.MODES or pairs not in config.PAIR_OPTIONS:
        raise ApiError(400, "bad_board", "Onbekend bord.")
    key = mg.board_key(mode, pairs)
    return {"ok": True, "board": key, "scores": _public_scores(_board_scores(store, key))}


def action_health(store, query, data, address, now):
    """Voor de installatiecontrole: werkt alles wat het spel nodig heeft?"""
    entries = load_entries()
    writable = True
    lock = "flock"
    try:
        probe = store.game("installatie-controle-0000")
        with probe as doc:
            doc.data = {"t": now}
            lock = "flock" if probe._lock_handle is not None else "map"
        os.remove(probe.path)
        if os.path.exists(probe.lock_path):
            os.remove(probe.lock_path)
    except (StorageError, OSError):
        writable = False
    return {
        "ok": True,
        "python": "%d.%d" % (sys.version_info[0], sys.version_info[1]),
        "slogans": len(entries),
        "pair_options": mg.available_pairs(len(entries), config.PAIR_OPTIONS),
        "storage": writable,
        "lock": lock,
    }


ACTIONS = {
    # naam: (functie, methode)
    "info": (action_info, "GET"),
    "new": (action_new, "POST"),
    "flip": (action_flip, "POST"),
    "state": (action_state, "POST"),
    "score": (action_score, "POST"),
    "scores": (action_scores, "GET"),
    "health": (action_health, "GET"),
}


def handle(method, query_string, body, content_type=None, address=None, now=None):
    """Verwerk één verzoek. Geeft ``(status, kopregels, inhoud_in_bytes)`` terug."""
    now = time.time() if now is None else now
    try:
        query = _query(query_string)
        action = ACTIONS.get(query.get("action", ""))
        if action is None:
            raise ApiError(404, "unknown_action", "Onbekende actie.")
        func, wanted = action
        method = (method or "GET").upper()
        if wanted == "POST":
            data = _body(method, body, content_type)
        elif method not in ("GET", "HEAD"):
            raise ApiError(405, "method", "Deze actie werkt alleen met GET.")
        else:
            data = {}
        try:
            store = Store(config.VAR_DIR)
        except StorageError:
            raise ApiError(500, "storage", "De server kan de spelstand niet bewaren. "
                                           "Controleer de schrijfrechten van de map _var.")
        return _json(200, func(store, query, data, address, now))
    except ApiError as exc:
        return _error(exc.status, exc.code, exc.message, exc.extra)
    except mg.GameError as exc:
        return _error(exc.status, exc.code, exc.message, exc.extra)
    except StorageError:
        return _error(500, "storage", "De server kon de spelstand niet bewaren.")
