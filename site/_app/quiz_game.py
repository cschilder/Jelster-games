# -*- coding: utf-8 -*-
"""Bierquiz: de spelregels (vragen maken, antwoorden nakijken, punten tellen).

Dit bestand weet niets van de webserver of van de opslag. Het krijgt de
bieren, een dobbelsteen (``rng``) en de tijd mee, en werkt alleen met gewone
lijsten en woordenboeken. Daardoor is het makkelijk te testen.

Een vraag ziet er in de (geheime) spelstand zo uit::

    {"kind": "alcohol", "text": "Hoeveel alcohol zit er in Witwasser?",
     "options": ["4,5%", "5,5%", "6%", "7%"], "answer": 1, "uitleg": ""}

``answer`` is de plek van het goede antwoord. Dat getal gaat pas naar de
browser nadat de speler heeft geantwoord.
"""
import bieren

STATE_VERSION = 1

TOTAL = 10              # aantal vragen per spel
CHOICES = 4             # aantal antwoorden per vraag
LIMIT_MS = 20000        # bedenktijd per vraag
GRACE_MS = 1000         # speling voor de reistijd over het internet
POINTS_RIGHT = 100      # punten voor een goed antwoord
POINTS_SPEED = 50       # extra voor snelheid (loopt af naar 0 aan het eind van de tijd)
MIN_AVG_MS = 600        # sneller dan dit gemiddeld per vraag kan een mens niet lezen
MIN_ANSWER_MS = 400     # een goed antwoord binnen deze tijd is "verdacht snel" ...
MAX_QUICK = 2           # ... en meer dan zoveel daarvan haalt geen mens
MAX_COMPARE = 2         # hoogstens zo vaak "welk is het sterkst" e.d. per spel

# De soorten vragen.
SLOGAN = "spreuk"       # Welke spreuk hoort bij <bier>?
BEER = "bier"           # Bij welk bier hoort de spreuk <spreuk>?
STYLE = "stijl"         # Wat voor bier is <bier>?
ALCOHOL = "alcohol"     # Hoeveel alcohol zit er in <bier>?
STRONGEST = "sterkst"   # Welk van deze vier is het sterkst?
LIGHTEST = "lichtst"    # Welk van deze vier is het lichtst?
BITTEREST = "bitterst"  # Welk van deze vier is het bitterst?
KINDS = (SLOGAN, BEER, STYLE, ALCOHOL, STRONGEST, LIGHTEST, BITTEREST)

# Stijlen die (bijna) hetzelfde betekenen. Twee uit hetzelfde groepje komen
# nooit samen in een vraag, want dan zijn er eigenlijk twee goede antwoorden.
# Kleine letters; vul gerust aan als er nieuwe bieren bijkomen.
SAME_STYLE = (
    ("weizen", "tarwebier", "witbier", "weissbier", "hefeweizen"),
    ("ipa", "india pale ale"),
    ("neipa", "new england ipa", "hazy ipa"),
)

# Fasen van een spel.
PHASE_QUESTION = "vraag"    # er staat een vraag open, de klok loopt
PHASE_REVIEW = "uitslag"    # de vraag is nagekeken, de volgende is nog niet uitgedeeld
PHASE_DONE = "klaar"        # alle vragen zijn geweest


class GameError(Exception):
    """Een zet die niet kan. ``status`` 400 = onzin, 409 = nu niet."""

    def __init__(self, status, code, message):
        Exception.__init__(self, message)
        self.status = status
        self.code = code
        self.message = message


# ---------------------------------------------------------------------------
# Kleine hulpjes
# ---------------------------------------------------------------------------

def percent(value):
    """6.7 -> "6,7%"  en  7.0 -> "7%" (zoals we het in Nederland schrijven)."""
    text = ("%.2f" % value).rstrip("0").rstrip(".")
    return text.replace(".", ",") + "%"


def _words(text, shortest):
    """De losse woorden van een tekst, in kleine letters."""
    cleaned = "".join(ch if ch.isalnum() else " " for ch in text.casefold())
    return [w for w in cleaned.split() if len(w) >= shortest]


def _alike(a, b):
    """Lijken twee woorden op elkaar? ("bananas" en "banaantjes", "bock" en "kveikbock")"""
    return a[:4] == b[:4] or a in b or b in a


def gives_away(name, text, shortest=4):
    """Lijkt een woord uit ``name`` op een woord uit ``text``? Dan verklapt de
    een de ander.

    Voorbeeld: de spreuk "Tonkasaurus, uitgestorven lekker!" verklapt het bier
    Tonkasaurus, en "Never sneeze into ..." het bier Elbow Sneezer. Zulke
    bieren slaan we over als het kan.
    """
    low = text.casefold()
    words = _words(text, 4)
    for word in _words(name, shortest):
        if word in low or (len(word) >= 4 and any(_alike(word, other) for other in words)):
            return True
    return False


def _same_group(a, b):
    return any(a in group and b in group for group in SAME_STYLE)


def _overlap(a, b):
    """Lijken twee stijlen te veel op elkaar?

    Ja als de een in de ander zit ("IPA" in "Hazy IPA"), als alle woorden van
    de een in de ander staan ("Milkshake IPA" en "Mango milkshake double
    IPA") of als ze hetzelfde betekenen (zie SAME_STYLE).
    """
    a, b = a.casefold(), b.casefold()
    if a in b or b in a or _same_group(a, b):
        return True
    words_a, words_b = set(_words(a, 1)), set(_words(b, 1))
    return words_a <= words_b or words_b <= words_a


def _prefer(best, everything):
    """Neem de nette keuze als die groot genoeg is, anders alles."""
    return best if len(best) >= CHOICES else everything


def _shuffled(options, right, rng):
    """Schud de antwoorden; geeft ``(antwoorden, plek van het goede)``."""
    options = list(options)
    rng.shuffle(options)
    return options, options.index(right)


def _question(kind, text, options, right, rng, uitleg=""):
    options, answer = _shuffled(options, right, rng)
    return {"kind": kind, "text": text, "options": options, "answer": answer, "uitleg": uitleg}


# ---------------------------------------------------------------------------
# Wat kunnen we vragen met deze bieren?
# ---------------------------------------------------------------------------

def _style_wrong(beer, styles):
    """Stijlen die als fout antwoord kunnen dienen bij dit bier."""
    return [s for s in styles if not _overlap(s, beer["stijl"])]


def make_pools(beers):
    """Sorteer de bieren per soort vraag. Niet elk bier heeft alle gegevens."""
    slogans = bieren.with_slogan(beers)
    hidden = [b for b in slogans if not gives_away(b["naam"], b["spreuk"])]
    slogans = _prefer(hidden, slogans)

    styles = []
    seen = set()
    for beer in beers:
        key = beer["stijl"].casefold()
        if key and key not in seen:
            seen.add(key)
            styles.append(beer["stijl"])
    styled = [b for b in beers if b["stijl"] and len(_style_wrong(b, styles)) >= CHOICES - 1]
    hidden = [b for b in styled if not gives_away(b["stijl"], b["naam"], 3)]
    styled = hidden if len(hidden) >= CHOICES else styled

    return {
        "namen": [b["naam"] for b in beers],
        "spreuk": slogans if len(slogans) >= CHOICES else [],
        "stijl": styled,
        "stijlen": styles,
        "alcohol": [b for b in beers if b["alcohol"] is not None],
        # Voor "hoeveel alcohol": alleen percentages met hoogstens een cijfer
        # achter de komma. "6,66%" tussen "6,5%" en "7%" valt te veel op.
        "procent": [b for b in beers if b["alcohol"] is not None and _one_decimal(b["alcohol"])],
        "ibu": [b for b in beers if b["ibu"] is not None],
    }


def _one_decimal(value):
    """6.7 -> True, 6.66 -> False"""
    return abs(value * 10 - round(value * 10)) < 0.001


def _compare_room(items, field):
    """Hoe vaak kunnen we vier bieren met elk een andere waarde naast elkaar zetten?"""
    different = len(set(b[field] for b in items))
    return max(0, min(MAX_COMPARE, different - (CHOICES - 1)))


def capacity(pools):
    """Hoeveel vragen van elke soort kunnen we hoogstens maken?"""
    slogans = len(pools["spreuk"])
    return {
        SLOGAN: (slogans + 1) // 2,      # een bier komt maar in een van de twee
        BEER: slogans // 2,              # spreukvragen voor, anders verklapt de ene de andere
        STYLE: len(pools["stijl"]),
        ALCOHOL: len(pools["procent"]),
        STRONGEST: _compare_room(pools["alcohol"], "alcohol"),
        LIGHTEST: _compare_room(pools["alcohol"], "alcohol"),
        BITTEREST: _compare_room(pools["ibu"], "ibu"),
    }


def playable(beers):
    """Zijn er genoeg gegevens voor een heel spel?"""
    return sum(capacity(make_pools(beers)).values()) >= TOTAL


def _plan(room, rng):
    """Verdeel de vragen eerlijk over de soorten: om de beurt een erbij."""
    room = dict(room)
    kinds = [k for k in KINDS if room[k] > 0]
    rng.shuffle(kinds)
    plan = []
    while len(plan) < TOTAL:
        added = False
        for kind in kinds:
            if room[kind] > 0 and len(plan) < TOTAL:
                room[kind] -= 1
                plan.append(kind)
                added = True
        if not added:
            raise GameError(400, "no_data", "Er zijn te weinig bieren voor een quiz.")
    rng.shuffle(plan)
    return plan


# ---------------------------------------------------------------------------
# Vragen maken
# ---------------------------------------------------------------------------

def _pick(items, used, rng):
    """Kies een bier dat in dit spel nog niet de hoofdrol had (als dat kan)."""
    fresh = [b for b in items if b["naam"] not in used]
    return rng.choice(fresh or items)


def _slogan_question(kind, pools, memo, rng):
    pool = [b for b in pools["spreuk"] if b["naam"] not in memo["spreuk"]]
    beer = _pick(pool, memo["onderwerp"], rng)
    memo["spreuk"].add(beer["naam"])
    others = rng.sample([b for b in pools["spreuk"] if b is not beer], CHOICES - 1)
    if kind == SLOGAN:
        return beer, _question(kind, "Welke spreuk hoort bij %s?" % beer["naam"],
                               [beer["spreuk"]] + [b["spreuk"] for b in others],
                               beer["spreuk"], rng)
    return beer, _question(kind, "Bij welk bier hoort de spreuk \u201c%s\u201d?" % beer["spreuk"],
                           [beer["naam"]] + [b["naam"] for b in others], beer["naam"], rng)


def _style_question(pools, memo, rng):
    pool = [b for b in pools["stijl"] if b["naam"] not in memo["stijl"]]
    beer = _pick(pool, memo["onderwerp"], rng)
    memo["stijl"].add(beer["naam"])
    # Foute antwoorden mogen ook niet op elkaar lijken ("IPA" naast "Hazy IPA").
    candidates = _style_wrong(beer, pools["stijlen"])
    rng.shuffle(candidates)
    wrong = []
    for style in candidates:
        if len(wrong) < CHOICES - 1 and not any(_overlap(style, w) for w in wrong):
            wrong.append(style)
    for style in candidates:            # te weinig? dan toch maar een die erop lijkt
        if len(wrong) < CHOICES - 1 and style not in wrong:
            wrong.append(style)
    return beer, _question(STYLE, "Wat voor bier is %s?" % beer["naam"],
                           [beer["stijl"]] + wrong, beer["stijl"], rng)


def alcohol_options(right, values, rng):
    """Vier verschillende percentages, waarvan ``right`` het goede is.

    De foute antwoorden zijn percentages van andere bieren die er dichtbij
    liggen. Hoeveel er lager en hoeveel er hoger zijn is willekeurig, zodat
    "kies de middelste" geen slimme gok is.
    """
    texts = set([percent(right)])
    lower = sorted(set(v for v in values if v < right), reverse=True)[:4]
    higher = sorted(set(v for v in values if v > right))[:4]
    want_lower = rng.randint(0, CHOICES - 1)
    chosen = rng.sample(lower, min(want_lower, len(lower)))
    chosen += rng.sample(higher, min(CHOICES - 1 - len(chosen), len(higher)))
    rest = [v for v in lower if v not in chosen]
    chosen += rng.sample(rest, min(CHOICES - 1 - len(chosen), len(rest)))
    options = []
    for value in chosen:
        if percent(value) not in texts:
            texts.add(percent(value))
            options.append(percent(value))
    step = 1
    while len(options) < CHOICES - 1:   # te weinig bieren: zelf iets verzinnen
        for value in (right + 0.5 * step, right - 0.5 * step):
            if value > 0 and percent(value) not in texts and len(options) < CHOICES - 1:
                texts.add(percent(value))
                options.append(percent(value))
        step += 1
    return [percent(right)] + options


def _alcohol_question(pools, memo, rng):
    pool = [b for b in pools["procent"] if b["naam"] not in memo["alcohol"]]
    beer = _pick(pool, memo["onderwerp"], rng)
    memo["alcohol"].add(beer["naam"])
    values = [b["alcohol"] for b in pools["procent"]]
    options = alcohol_options(beer["alcohol"], values, rng)
    return beer, _question(ALCOHOL, "Hoeveel alcohol zit er in %s?" % beer["naam"],
                           options, options[0], rng)


def _compare_question(kind, pools, memo, rng):
    """Vier bieren met elk een andere waarde; een ervan is dus echt de hoogste."""
    field = "ibu" if kind == BITTEREST else "alcohol"
    # Het bier dat de vorige keer het antwoord was doet niet nog eens mee.
    pool = [b for b in pools[field] if b["naam"] not in memo[kind]]
    rng.shuffle(pool)
    four = []
    for beer in pool:
        if len(four) < CHOICES and all(beer[field] != other[field] for other in four):
            four.append(beer)
    lowest = kind == LIGHTEST
    best = sorted(four, key=lambda b: b[field], reverse=not lowest)[0]
    memo[kind].add(best["naam"])
    if kind == BITTEREST:
        text = "Welk van deze vier bieren is het bitterst?"
        uitleg = "%s heeft een bitterheid van %d IBU." % (best["naam"], best["ibu"])
    else:
        text = "Welk van deze vier bieren is het %s?" % ("lichtst" if lowest else "sterkst")
        uitleg = "%s heeft %s alcohol." % (best["naam"], percent(best["alcohol"]))
    return None, _question(kind, text, [b["naam"] for b in four], best["naam"], rng, uitleg)


def make_questions(beers, rng):
    """Maak de tien vragen van een spel. Te weinig bieren: ``GameError``."""
    pools = make_pools(beers)
    plan = _plan(capacity(pools), rng)
    memo = dict((key, set()) for key in ("onderwerp", "spreuk", "stijl", "alcohol") + KINDS[4:])
    questions = []
    for kind in plan:
        if kind in (SLOGAN, BEER):
            beer, question = _slogan_question(kind, pools, memo, rng)
        elif kind == STYLE:
            beer, question = _style_question(pools, memo, rng)
        elif kind == ALCOHOL:
            beer, question = _alcohol_question(pools, memo, rng)
        else:
            beer, question = _compare_question(kind, pools, memo, rng)
        if beer is not None:
            memo["onderwerp"].add(beer["naam"])
        questions.append(question)
    return questions


# ---------------------------------------------------------------------------
# Het spel
# ---------------------------------------------------------------------------

def new_game(beers, rng, now):
    """Een nieuw spel. De eerste vraag is meteen uitgedeeld: de klok loopt."""
    return {
        "questions": make_questions(beers, rng),
        "answers": [],          # per beantwoorde vraag: choice, ok, late, ms, points
        "seq": 0,               # zoveel vragen zijn beantwoord = volgnummer van de zet
        "asked": now,           # wanneer de open vraag is uitgedeeld (None = nog niet)
        "points": 0,
        "ms": 0,                # opgetelde antwoordtijd
        "finished": None,
    }


def phase(state):
    if state["finished"] is not None:
        return PHASE_DONE
    return PHASE_QUESTION if state["asked"] is not None else PHASE_REVIEW


def _elapsed_ms(state, now):
    return max(0, int(round((now - state["asked"]) * 1000)))


def score_for(ok, ms):
    """Punten voor een antwoord: 100 voor goed, plus tot 50 voor snelheid."""
    if not ok:
        return 0
    return POINTS_RIGHT + POINTS_SPEED * max(0, LIMIT_MS - ms) // LIMIT_MS


def good_count(state):
    return sum(1 for a in state["answers"] if a["ok"])


def is_plausible(state):
    """Heeft een mens dit kunnen doen?

    Nee als het gemiddeld sneller ging dan 0,6 s per vraag, of als er meer
    dan een paar goede antwoorden zijn gegeven voordat je de vraag kunt lezen.
    """
    quick = sum(1 for a in state["answers"] if a["ok"] and a["ms"] < MIN_ANSWER_MS)
    return state["ms"] >= MIN_AVG_MS * TOTAL and quick <= MAX_QUICK


def feedback(state, number):
    """Wat de speler over een BEANTWOORDE vraag mag weten (met het goede antwoord)."""
    question = state["questions"][number]
    given = state["answers"][number]
    return {
        "nr": number + 1,
        "text": question["text"],
        "options": list(question["options"]),
        "choice": given["choice"],
        "correct": question["answer"],
        "right": given["ok"],
        "late": given["late"],
        "earned": given["points"],
        "uitleg": question["uitleg"],
    }


def review(state):
    """Kort overzicht van alle vragen, voor het eindscherm."""
    rows = []
    for number, given in enumerate(state["answers"]):
        question = state["questions"][number]
        rows.append({
            "text": question["text"],
            "solution": question["options"][question["answer"]],
            "right": given["ok"],
            "earned": given["points"],
        })
    return rows


def public_state(state, now):
    """Alles wat de browser mag weten. Van de open vraag en van de vragen die
    nog komen gaat het antwoord NIET mee; van latere vragen gaat niets mee."""
    now_phase = phase(state)
    result = {
        "phase": now_phase,
        "seq": state["seq"],
        "total": TOTAL,
        "points": state["points"],
        "good": good_count(state),
        "ms": state["ms"],
        "limit_ms": LIMIT_MS,
        "finished": state["finished"] is not None,
        "question": None,
        "last": None,
    }
    if now_phase == PHASE_QUESTION:
        question = state["questions"][state["seq"]]
        result["question"] = {
            "nr": state["seq"] + 1,
            "text": question["text"],
            "options": list(question["options"]),
            "left_ms": max(0, LIMIT_MS - _elapsed_ms(state, now)),
        }
    elif state["seq"] > 0:
        result["last"] = feedback(state, state["seq"] - 1)
    if now_phase == PHASE_DONE:
        result["review"] = review(state)
    return result


def _check_seq(seq, highest):
    if isinstance(seq, bool) or not isinstance(seq, int) or not 0 <= seq <= highest:
        raise GameError(400, "bad_seq", "Ongeldig volgnummer.")


def answer(state, choice, seq, now):
    """Verwerk een antwoord. ``choice`` is 0-3, of ``None`` als de tijd om is.

    Geeft ``(antwoord voor de browser, is_herhaling)``. Bij een herhaling
    (precies hetzelfde verzoek nog een keer) verandert er niets aan de stand.
    """
    _check_seq(seq, TOTAL - 1)
    if choice is not None and (isinstance(choice, bool) or not isinstance(choice, int)
                               or not 0 <= choice < CHOICES):
        raise GameError(400, "bad_choice", "Ongeldig antwoord.")
    if seq == state["seq"] - 1 and state["answers"][seq]["choice"] == choice:
        return _answer_result(state, seq), True
    if state["finished"] is not None:
        raise GameError(409, "game_over", "Dit spel is al afgelopen.")
    if seq != state["seq"] or state["asked"] is None:
        raise GameError(409, "out_of_sync", "Het spel loopt niet meer gelijk. De vraag wordt ververst.")

    question = state["questions"][seq]
    ms = _elapsed_ms(state, now)
    late = ms > LIMIT_MS + GRACE_MS
    ms = min(ms, LIMIT_MS)
    ok = choice is not None and not late and choice == question["answer"]
    points = score_for(ok, ms)
    state["answers"].append({"choice": choice, "ok": ok, "late": late, "ms": ms, "points": points})
    state["points"] += points
    state["ms"] += ms
    state["seq"] += 1
    state["asked"] = None
    if state["seq"] >= TOTAL:
        state["finished"] = now
    return _answer_result(state, seq), False


def _answer_result(state, number):
    result = feedback(state, number)
    result.update({
        "seq": state["seq"],
        "points": state["points"],
        "good": good_count(state),
        "ms": state["ms"],
        "total": TOTAL,
        "finished": state["finished"] is not None,
    })
    if result["finished"] and number == TOTAL - 1:
        result["review"] = review(state)
    return result


def next_question(state, seq, now):
    """Deel de volgende vraag uit; vanaf nu loopt de klok.

    Geeft ``True`` als er iets veranderd is. Nog een keer vragen om een vraag
    die al is uitgedeeld verandert niets (en geeft dus geen extra tijd).
    """
    _check_seq(seq, TOTAL - 1)
    if state["finished"] is not None:
        raise GameError(409, "game_over", "Dit spel is al afgelopen.")
    if seq != state["seq"]:
        raise GameError(409, "out_of_sync", "Het spel loopt niet meer gelijk. De vraag wordt ververst.")
    if state["asked"] is not None:
        return False
    state["asked"] = now
    return True
