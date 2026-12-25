# -*- coding: utf-8 -*-
"""Woordzoeker: een rooster met letters waarin biernamen verstopt zitten.

=========  =======  ==========================================================
actie      methode  wat
=========  =======  ==========================================================
info       GET      welke formaten er zijn en of er genoeg bieren zijn
new        POST     nieuw spel  {"size": "klein" | "middel" | "groot"}
find       POST     een woord aanwijzen
                    {"game", "seq", "from": [rij, kolom], "to": [rij, kolom]}
state      POST     stand opvragen (na herladen van de pagina)  {"game"}
=========  =======  ==========================================================

Wat de server hier wel en niet kan garanderen (eerlijk is eerlijk):

* Het hele rooster en de woordenlijst MOETEN naar de browser, anders valt er
  niets te zoeken. Een handig programma kan de woorden dus zelf opzoeken. De
  server kan niet bewijzen dat een mens heeft gespeeld.
* Wel zeker: de tijd wordt hier gemeten (van "new" tot het laatste woord),
  elk woord moet echt aangewezen zijn (de server leest zelf de letters uit
  zijn eigen rooster), missers worden hier geteld, en een uitslag die sneller
  is dan een mens kan aanwijzen komt niet op de ranglijst.
* De PLEK van de woorden (``places``) staat alleen in de spelstand op de
  server en gaat nooit naar de browser.

De spelstand (een dict, wordt als JSON bewaard)::

    {
      "size": "klein", "n": 9,
      "grid": ["JELLEXQAB", ...],                  # n regels van n letters
      "words": [{"name": "Mastör", "letters": "MASTOR"}, ...],
      "places": [[rij, kolom, d_rij, d_kolom], ...],   # geheim! per woord
      "found": [null, [[r, k], [r, k]], ...],      # per woord: begin en eind
      "misses": 0, "seq": 0,
      "started": 1000.0, "finished": null,
      "last": null     # laatste zet + antwoord, voor veilig opnieuw versturen
    }
"""
import unicodedata

from kern import ApiError, is_int

NAAM = "woordzoeker"
TITEL = "Woordzoeker"
STATE_VERSION = 1
SCORE_FIELDS = ("ms", "misses")

# --- Instellingen van dit spel ----------------------------------------------
# Richtingen als (stap in rij, stap in kolom).
RECHTS, OMLAAG, SCHUIN_OMLAAG, SCHUIN_OMHOOG = (0, 1), (1, 0), (1, 1), (-1, 1)
ACHT_RICHTINGEN = (RECHTS, OMLAAG, SCHUIN_OMLAAG, SCHUIN_OMHOOG,
                   (0, -1), (-1, 0), (-1, -1), (1, -1))
SIZE_ORDER = ("klein", "middel", "groot")
SIZES = {
    # n     = aantal rijen en kolommen
    # words = aantal verstopte woorden
    # fill  = welk deel van het rooster de woorden samen liefst hooguit
    #         vullen. Lager = kortere woorden, dus meer plaats voor schuine
    #         woorden en opvulling, maar minder afwisseling in welke bieren
    #         meedoen (lange namen vallen dan vaker af).
    # De biernamen zijn lang (meestal 9 tot 13 letters). Het rooster moet
    # dus ruim groter zijn dan het langste woord, anders vult elk woord een
    # hele rij of kolom en valt er niets te zoeken.
    "klein": {"n": 11, "words": 7, "fill": 0.55, "dirs": (RECHTS, OMLAAG, SCHUIN_OMLAAG, SCHUIN_OMHOOG)},
    "middel": {"n": 12, "words": 9, "fill": 0.62, "dirs": ACHT_RICHTINGEN},
    "groot": {"n": 13, "words": 12, "fill": 0.72, "dirs": ACHT_RICHTINGEN},
}
MIN_LETTERS = 3             # kortere namen doen niet mee
# De woorden mogen samen NOOIT meer dan dit deel van het rooster vullen;
# anders past het vaak niet meer (woorden mogen elkaar wel kruisen). Lukt dat
# met de kortste namen nog niet, dan is dat formaat niet te spelen.
MAX_FILL = 0.85
# Sneller dan dit gemiddeld per woord kan een mens niet zoeken en aanwijzen;
# zulke uitslagen komen niet op de ranglijst.
MIN_MS_PER_WORD = 1200
# Woorden die we niet per ongeluk in de opvulling willen zien (kort lijstje).
BLACKLIST = ("KUT", "LUL", "PIK", "HOER", "SLET", "NEUK", "KANKER", "TYFUS", "TERING",
             "FUCK", "SHIT", "CUNT", "DICK", "COCK", "SEX", "NAZI", "PENIS", "ANUS")
WORD_TRIES = 8              # zo vaak proberen we het met een andere keuze van woorden
GRID_TRIES = 30             # zo vaak proberen we dezelfde woorden opnieuw te leggen
FILL_TRIES = 40             # zo vaak mogen we per rooster de opvulling bijwerken


# ---------------------------------------------------------------------------
# Woorden
# ---------------------------------------------------------------------------

def letters_of(name):
    """Maak van een biernaam alleen hoofdletters A-Z.

    "Mastör" -> "MASTOR", "Koekje er bij?" -> "KOEKJEERBIJ". Staat er een
    letter in die we niet kunnen omzetten (bijvoorbeeld "ø"), dan geven we
    ``""`` terug en doet de naam niet mee.
    """
    if not isinstance(name, str):
        return ""
    kept = []
    for ch in unicodedata.normalize("NFKD", name).upper():
        if "A" <= ch <= "Z":
            kept.append(ch)
        elif unicodedata.combining(ch):
            continue                    # het losse accent van een letter
        elif ch.isalpha():
            return ""
    return "".join(kept)


def word_pool(beers, n):
    """De biernamen die in een rooster van n x n kunnen: ``[{"name", "letters"}]``.

    Een naam die (voor- of achterstevoren) binnen een langere naam past valt
    af, anders zou dat woord twee keer in het rooster kunnen staan.
    """
    names = {}
    for beer in beers:
        letters = letters_of(beer.get("naam"))
        if MIN_LETTERS <= len(letters) <= n and letters not in names:
            names[letters] = beer["naam"]
    kept = []
    for letters in sorted(names, key=lambda w: (-len(w), w)):
        if not any(letters in other or letters[::-1] in other for other in kept):
            kept.append(letters)
    return [{"name": names[w], "letters": w} for w in kept]


def can_play(pool, size):
    """Zijn er genoeg (en genoeg korte) namen voor dit formaat?"""
    spec = SIZES[size]
    if len(pool) < spec["words"]:
        return False
    shortest = sorted(len(w["letters"]) for w in pool)[:spec["words"]]
    return sum(shortest) <= int(spec["n"] * spec["n"] * MAX_FILL)


def choose_words(pool, size, rng):
    """Kies willekeurig de woorden voor een spel.

    Zijn ze samen te lang (meer dan "fill" van het rooster), dan ruilen we
    steeds het langste woord voor een willekeurig korter woord, tot het past
    of er geen korter woord meer is.
    """
    spec = SIZES[size]
    pool = list(pool)
    rng.shuffle(pool)
    chosen, rest = pool[:spec["words"]], pool[spec["words"]:]
    goal = int(spec["n"] * spec["n"] * spec["fill"])
    while sum(len(w["letters"]) for w in chosen) > goal:
        longest = max(chosen, key=lambda w: len(w["letters"]))
        shorter = [w for w in rest if len(w["letters"]) < len(longest["letters"])]
        if not shorter:
            break
        new = rng.choice(shorter)
        rest.remove(new)
        chosen[chosen.index(longest)] = new
    return sorted(chosen, key=lambda w: w["name"].casefold())


# ---------------------------------------------------------------------------
# Het rooster
# ---------------------------------------------------------------------------

def line_cells(r0, c0, r1, c1):
    """De vakjes op de rechte lijn van (r0, c0) naar (r1, c1), of ``None``
    als het geen rechte lijn is (horizontaal, verticaal of precies schuin)."""
    dr, dc = r1 - r0, c1 - c0
    if (dr == 0 and dc == 0) or not (dr == 0 or dc == 0 or abs(dr) == abs(dc)):
        return None
    steps = max(abs(dr), abs(dc))
    sr, sc = (dr > 0) - (dr < 0), (dc > 0) - (dc < 0)
    return [[r0 + sr * k, c0 + sc * k] for k in range(steps + 1)]


def scan(grid):
    """Alle rijen, kolommen en schuine lijnen als ``(vakjes, tekst)``.

    Vier richtingen is genoeg: achterstevoren lezen doen we door het woord
    om te keren.
    """
    n = len(grid)
    lines = []
    for i in range(n):
        lines.append([(i, c) for c in range(n)])
        lines.append([(r, i) for r in range(n)])
    for k in range(2 * n - 1):
        lines.append([(r, k - r) for r in range(n) if 0 <= k - r < n])
        lines.append([(r, r + k - (n - 1)) for r in range(n) if 0 <= r + k - (n - 1) < n])
    return [(cells, "".join(grid[r][c] for r, c in cells)) for cells in lines]


def occurrences(scanned, word):
    """Alle plekken waar ``word`` staat (in 8 richtingen) als lijsten vakjes.
    Een woord dat van twee kanten hetzelfde leest telt per plek een keer."""
    found = {}
    for cells, text in scanned:
        for letters in set((word, word[::-1])):
            at = text.find(letters)
            while at >= 0:
                hit = cells[at:at + len(letters)]
                found[(hit[0], hit[-1])] = hit
                at = text.find(letters, at + 1)
    return list(found.values())


def axis_of(direction):
    """Op welke as ligt een richting: liggend, staand of schuin?"""
    dr, dc = direction
    return "liggend" if dr == 0 else "staand" if dc == 0 else "schuin"


def well_mixed(places, dirs):
    """Liggen de woorden genoeg door elkaar? Hooguit de helft (naar boven
    afgerond) op dezelfde as, en minstens twee schuin als dat mag."""
    count = {"liggend": 0, "staand": 0, "schuin": 0}
    for place in places:
        count[axis_of((place[2], place[3]))] += 1
    if max(count.values()) > (len(places) + 1) // 2:
        return False
    diagonal = any(axis_of(d) == "schuin" for d in dirs)
    return not diagonal or len(places) < 6 or count["schuin"] >= 2


def place_words(words, n, dirs, rng):
    """Leg de woorden in een leeg rooster (langste eerst). Woorden mogen
    elkaar kruisen op een gelijke letter. Om de richtingen eerlijk te
    verdelen kiezen we steeds de richting die het minst gebruikt is en waarin
    het woord nog past. Geeft ``(rooster, plekken)`` of ``None`` als een
    woord nergens meer past."""
    grid = [[None] * n for _ in range(n)]
    places = [None] * len(words)
    used = dict((direction, 0) for direction in dirs)
    axes = {"liggend": 0, "staand": 0, "schuin": 0}
    for index in sorted(range(len(words)), key=lambda i: -len(words[i])):
        word = words[index]
        last = len(word) - 1
        options = {}            # per richting: alle plekken waar het woord past
        for dr, dc in dirs:
            for r in range(n):
                if not 0 <= r + dr * last < n:
                    continue
                for c in range(n):
                    if not 0 <= c + dc * last < n:
                        continue
                    if all(grid[r + dr * k][c + dc * k] in (None, word[k]) for k in range(len(word))):
                        options.setdefault((dr, dc), []).append((r, c))
        if not options:
            return None
        # Eerst de minst gebruikte AS (liggend, staand of schuin), daarbinnen
        # de minst gebruikte richting. Anders komen er puzzels uit waarin
        # bijna alles naast elkaar ligt.
        least_axis = min(axes[axis_of(d)] for d in options)
        on_axis = [d for d in options if axes[axis_of(d)] == least_axis]
        least = min(used[d] for d in on_axis)
        dr, dc = rng.choice(sorted(d for d in on_axis if used[d] == least))
        used[(dr, dc)] += 1
        axes[axis_of((dr, dc))] += 1
        r, c = rng.choice(options[(dr, dc)])
        for k, letter in enumerate(word):
            grid[r + dr * k][c + dc * k] = letter
        places[index] = [r, c, dr, dc]
    return grid, places


def word_cells(word, place):
    """De vakjes van een gelegd woord, als verzameling."""
    r, c, dr, dc = place
    return set((r + dr * k, c + dc * k) for k in range(len(word)))


def unwanted(grid, words, places):
    """Alles wat NIET in het rooster hoort, als lijsten vakjes: een woord van
    de lijst dat er per ongeluk nog een keer staat, en lelijke woorden. (Een
    lelijk woord dat toevallig IN een biernaam zit kunnen we niet weghalen;
    dat mag blijven.)"""
    scanned = scan(grid)
    inside = [word_cells(word, place) for word, place in zip(words, places)]
    wrong = []
    for word, own in zip(words, inside):
        wrong.extend(hit for hit in occurrences(scanned, word) if set(hit) != own)
    for bad in BLACKLIST:
        wrong.extend(hit for hit in occurrences(scanned, bad)
                     if not any(set(hit) <= cells for cells in inside))
    return wrong


def grid_is_fair(grid, words, places):
    """Staat elk woord precies een keer in het rooster (op zijn eigen plek),
    en staat er nergens een lelijk woord?"""
    if unwanted(grid, words, places):
        return False
    scanned = scan(grid)
    return all(len(occurrences(scanned, word)) == 1 for word in words)


def make_grid(words, n, dirs, rng, strict=True):
    """Maak een eerlijk rooster. Geeft ``(regels, plekken)`` of ``None``.

    Na het opvullen kijken we wat er per ongeluk staat (een woord voor de
    tweede keer, een lelijk woord) en vervangen we daar een opvul-letter,
    net zo lang tot alles klopt. Bestaat zo'n toevalstreffer alleen uit
    letters van gelegde woorden, dan leggen we de woorden opnieuw."""
    alphabet = "".join(words)        # opvullen met letters die ook in de woorden zitten
    for _ in range(GRID_TRIES):
        placed = place_words(words, n, dirs, rng)
        if placed is None:
            continue
        base, places = placed
        # We eisen een goede mix van richtingen. Lukt dat met deze woorden
        # niet (te veel namen die alleen over de volle breedte passen), dan
        # geven we op en kiest new_game andere woorden.
        if strict and not well_mixed(places, dirs):
            continue
        grid = [[base[r][c] or rng.choice(alphabet) for c in range(n)] for r in range(n)]
        for _ in range(FILL_TRIES):
            wrong = unwanted(grid, words, places)
            if not wrong:
                return ["".join(row) for row in grid], places
            stuck = False
            for hit in wrong:
                free = [cell for cell in hit if base[cell[0]][cell[1]] is None]
                if not free:
                    stuck = True        # hier valt niets op te vullen
                    break
                r, c = rng.choice(free)
                grid[r][c] = rng.choice(alphabet)
            if stuck:
                break
    return None


def new_game(pool, size, rng, now):
    """Maak de spelstand van een nieuw spel, of ``None`` als het niet lukt."""
    spec = SIZES[size]
    made = None
    for _ in range(WORD_TRIES):          # lukt het niet, dan met andere woorden
        words = choose_words(pool, size, rng)
        made = make_grid([w["letters"] for w in words], spec["n"], spec["dirs"], rng)
        if made is not None:
            break
    if made is None:                     # noodgreep: dan maar zonder mooie mix
        words = choose_words(pool, size, rng)
        made = make_grid([w["letters"] for w in words], spec["n"], spec["dirs"], rng, strict=False)
    if made is None:
        return None
    grid, places = made
    return {
        "size": size, "n": spec["n"], "grid": grid, "words": words, "places": places,
        "found": [None] * len(words), "misses": 0, "seq": 0,
        "started": now, "finished": None, "last": None,
    }


# ---------------------------------------------------------------------------
# Wat de browser mag weten
# ---------------------------------------------------------------------------

def elapsed_ms(state, now):
    end = state["finished"] if state["finished"] is not None else now
    return max(0, int(round((end - state["started"]) * 1000)))


def found_count(state):
    return sum(1 for ends in state["found"] if ends is not None)


def is_plausible(state):
    """Kan een mens dit gehaald hebben?"""
    return elapsed_ms(state, state["finished"]) >= MIN_MS_PER_WORD * len(state["words"])


def public_state(state, now):
    """Alles om het spel (opnieuw) te tekenen. De plekken van de woorden die
    nog niet gevonden zijn zitten er NIET in."""
    found = []
    for index, ends in enumerate(state["found"]):
        if ends is not None:
            found.append({"word": index,
                          "cells": line_cells(ends[0][0], ends[0][1], ends[1][0], ends[1][1])})
    return {
        "size": state["size"],
        "n": state["n"],
        "grid": list(state["grid"]),
        "words": [{"name": w["name"], "len": len(w["letters"])} for w in state["words"]],
        "found": found,
        "found_count": len(found),
        "total": len(state["words"]),
        "misses": state["misses"],
        "seq": state["seq"],
        "ms": elapsed_ms(state, now),
        "finished": state["finished"] is not None,
    }


def valid_board(key):
    return key in SIZES


def _finish_info(ctx, state):
    """Plaats op de ranglijst en of de uitslag mag meedoen."""
    info = ctx.finish_info(state)
    result = state.get("result")
    info["eligible"] = bool(isinstance(result, dict) and result.get("ok"))
    return info


# ---------------------------------------------------------------------------
# Acties
# ---------------------------------------------------------------------------

def action_info(ctx):
    beers = ctx.beers()
    sizes = []
    for key in SIZE_ORDER:
        spec = SIZES[key]
        sizes.append({"key": key, "n": spec["n"], "words": spec["words"],
                      "available": can_play(word_pool(beers, spec["n"]), key)})
    return {
        "sizes": sizes,
        "playable": any(s["available"] for s in sizes),
        "min_letters": MIN_LETTERS,
    }


def action_new(ctx):
    size = ctx.data.get("size")
    if not isinstance(size, str) or size not in SIZES:
        raise ApiError(400, "bad_size", "Onbekend formaat.")
    pool = word_pool(ctx.beers(), SIZES[size]["n"])
    if not can_play(pool, size):
        raise ApiError(400, "no_words", "Er zijn te weinig (korte) biernamen voor dit formaat.")
    state = new_game(pool, size, ctx.rng, ctx.now)
    if state is None:
        raise ApiError(503, "no_grid", "Het lukte niet om een rooster te maken. Probeer het opnieuw.")
    token = ctx.create(state)
    result = public_state(state, ctx.now)
    result["game"] = token
    return result


def _cell(value, n):
    """Controleer een vakje uit het verzoek: precies ``[rij, kolom]`` binnen het rooster."""
    if (not isinstance(value, list) or len(value) != 2
            or not is_int(value[0]) or not is_int(value[1])
            or not 0 <= value[0] < n or not 0 <= value[1] < n):
        raise ApiError(400, "bad_cell", "Dat vakje bestaat niet.")
    return [value[0], value[1]]


def action_find(ctx):
    doc = ctx.load(ctx.data.get("game"))
    state = doc.data
    seq = ctx.data.get("seq")
    if not is_int(seq) or seq < 0:
        raise ApiError(400, "bad_request", "Ongeldig verzoek.")
    start = _cell(ctx.data.get("from"), state["n"])
    end = _cell(ctx.data.get("to"), state["n"])
    cells = line_cells(start[0], start[1], end[0], end[1])
    if cells is None:
        raise ApiError(400, "bad_line", "Kies een rechte lijn: opzij, omlaag of schuin.")

    # Precies dezelfde zet nog een keer (haperende verbinding)? Dan hetzelfde
    # antwoord teruggeven, zonder opnieuw te tellen.
    last = state["last"]
    if last is not None and last["seq"] == seq and last["from"] == start and last["to"] == end:
        result = dict(last["answer"])
        result["replay"] = True
        if state["finished"] is not None:
            result.update(_finish_info(ctx, state))
        return result
    if state["finished"] is not None:
        raise ApiError(409, "game_over", "Dit spel is al afgelopen.",
                       {"state": public_state(state, ctx.now)})
    if seq != state["seq"]:
        raise ApiError(409, "out_of_sync", "Het spel loopt niet meer gelijk. Het rooster wordt ververst.",
                       {"state": public_state(state, ctx.now)})

    # De server leest zelf de letters uit zijn eigen rooster.
    text = "".join(state["grid"][r][c] for r, c in cells)
    hit = None          # nummer van het gevonden woord
    already = False     # dit woord was al gevonden: geen misser
    for index, word in enumerate(state["words"]):
        if word["letters"] in (text, text[::-1]):
            if state["found"][index] is None:
                hit = index
            else:
                already = True
    if hit is not None:
        state["found"][hit] = [start, end]
    elif not already:
        state["misses"] += 1
    state["seq"] += 1
    done = found_count(state) == len(state["words"])
    if done:
        state["finished"] = ctx.now
        ms = elapsed_ms(state, ctx.now)
        ctx.set_result(state, state["size"], [ms, state["misses"]],
                       {"ms": ms, "misses": state["misses"]}, ok=is_plausible(state))
    answer = {
        "found": hit is not None,
        "word": hit,
        "cells": cells if hit is not None else [],
        "already": already,
        "seq": state["seq"],
        "misses": state["misses"],
        "found_count": found_count(state),
        "total": len(state["words"]),
        "ms": elapsed_ms(state, ctx.now),
        "finished": done,
    }
    state["last"] = {"seq": seq, "from": start, "to": end, "answer": answer}
    # Eerst bewaren, dan pas antwoorden. Lukt het bewaren niet (twee zetten
    # tegelijk), dan telt deze zet niet en krijgt de browser de echte stand.
    ctx.commit(doc)
    result = dict(answer)
    if done:
        result.update(_finish_info(ctx, state))
    return result


def action_state(ctx):
    state = ctx.load(ctx.data.get("game")).data
    result = public_state(state, ctx.now)
    if state["finished"] is not None:
        result.update(_finish_info(ctx, state))
    return result


ACTIONS = {
    # naam: (methode, rem, functie)
    "info": ("GET", None, action_info),
    "new": ("POST", "new", action_new),
    "find": ("POST", None, action_find),
    "state": ("POST", None, action_state),
}
