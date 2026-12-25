# -*- coding: utf-8 -*-
"""Tests voor de woordzoeker.

Draaien met:  python3 -m unittest tests/test_woordzoeker.py
"""
import json
import os
import random
import sys
import unittest
from concurrent.futures import ThreadPoolExecutor

# Zodat ook "python3 -m unittest tests/test_woordzoeker.py" de hulpjes vindt.
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from helpers import Base, FIXTURE

import bieren
import spel_woordzoeker as wz

# Verzonnen biernamen. De laatste vijf horen NIET mee te doen:
# "IJ" is te kort, "Ørsted" heeft een letter die we niet kunnen omzetten,
# "Bok" en "Kob" zitten (voor- of achterstevoren) in "Bokkig", en
# "Extralangenaamvoorbier" past in geen enkel rooster.
NAMES = [
    "Hopla", "Gerstenat", "Zomerzon", "Mastör", "Koekje er bij?", "Schuimkop",
    "Bitterbal", "Vatverse", "Tapkraan", "Moutje", "Kroonkurk", "Dorstig",
    "Bokkig", "Fust", "Gistend", "Blondje", "Pintje", "Wortel", "Kelder",
    "Brouwsel", "Hopbel", "Nachtvorst", "Zeebries", "Turfrook", "Café Crème",
    "IJ", "Ørsted", "Bok", "Kob", "Extralangenaamvoorbier",
]
WOORDEN = {"bieren": [{"naam": name, "spreuk": "Spreuk %d" % i} for i, name in enumerate(NAMES)]}
BEERS = bieren.from_raw(WOORDEN)

# Alles wat in een antwoord aan de browser mag voorkomen.
ALLOWED_KEYS = set([
    "ok", "game", "size", "n", "grid", "words", "name", "len", "found", "word", "cells",
    "found_count", "total", "misses", "seq", "ms", "finished", "already", "replay",
    "board", "rank", "can_save", "top", "score_saved", "eligible", "state",
    "error", "message",
])


def keys_in(value):
    """Alle sleutelnamen die ergens in een antwoord voorkomen."""
    if isinstance(value, dict):
        found = set(value)
        for item in value.values():
            found |= keys_in(item)
        return found
    if isinstance(value, list):
        found = set()
        for item in value:
            found |= keys_in(item)
        return found
    return set()


def ends_of(state, index):
    """Begin en eind van woord ``index`` volgens de geheime stand."""
    r, c, dr, dc = state["places"][index]
    last = len(state["words"][index]["letters"]) - 1
    return [r, c], [r + dr * last, c + dc * last]


class RulesTests(unittest.TestCase):
    def test_letters(self):
        self.assertEqual(wz.letters_of("Mastör"), "MASTOR")
        self.assertEqual(wz.letters_of("Koekje er bij?"), "KOEKJEERBIJ")
        self.assertEqual(wz.letters_of("Passie uit \u2019t Kassie"), "PASSIEUITTKASSIE")
        self.assertEqual(wz.letters_of("Café Crème 2"), "CAFECREME")
        self.assertEqual(wz.letters_of("Ørsted"), "")
        self.assertEqual(wz.letters_of(None), "")

    def test_pool_only_has_usable_names(self):
        pool = wz.word_pool(BEERS, 9)
        letters = [w["letters"] for w in pool]
        for word in letters:
            self.assertTrue(3 <= len(word) <= 9, word)
            self.assertTrue(word.isalpha() and word.isupper())
        for gone in ("IJ", "BOK", "KOB", "KOEKJEERBIJ", "NACHTVORST"):
            self.assertNotIn(gone, letters)
        self.assertIn("MASTOR", letters)
        self.assertIn("Mastör", [w["name"] for w in pool])       # de lijst houdt de gewone spelling
        self.assertIn("KOEKJEERBIJ", [w["letters"] for w in wz.word_pool(BEERS, 11)])
        # dubbele namen (na het omzetten) tellen een keer
        twice = wz.word_pool([{"naam": "Hop-La"}, {"naam": "Hopla"}], 9)
        self.assertEqual(len(twice), 1)

    def test_line_cells(self):
        self.assertEqual(wz.line_cells(0, 0, 0, 2), [[0, 0], [0, 1], [0, 2]])
        self.assertEqual(wz.line_cells(2, 2, 0, 0), [[2, 2], [1, 1], [0, 0]])
        self.assertEqual(wz.line_cells(3, 1, 1, 3), [[3, 1], [2, 2], [1, 3]])
        self.assertIsNone(wz.line_cells(0, 0, 0, 0))
        self.assertIsNone(wz.line_cells(0, 0, 1, 2))

    def test_grids_follow_the_rules(self):
        rng = random.Random(7)
        for size in wz.SIZE_ORDER:
            spec = wz.SIZES[size]
            pool = wz.word_pool(BEERS, spec["n"])
            self.assertTrue(wz.can_play(pool, size))
            for _ in range(15):
                state = wz.new_game(pool, size, rng, 100.0)
                self.assertEqual(len(state["grid"]), spec["n"])
                self.assertEqual(len(state["words"]), spec["words"])
                self.assertEqual(len(set(w["letters"] for w in state["words"])), spec["words"])
                for row in state["grid"]:
                    self.assertEqual(len(row), spec["n"])
                    self.assertTrue(all("A" <= ch <= "Z" for ch in row), row)
                scanned = wz.scan(state["grid"])
                for index, word in enumerate(state["words"]):
                    r, c, dr, dc = state["places"][index]
                    self.assertIn((dr, dc), spec["dirs"])
                    start, end = ends_of(state, index)
                    cells = wz.line_cells(start[0], start[1], end[0], end[1])
                    self.assertEqual("".join(state["grid"][a][b] for a, b in cells), word["letters"])
                    # elk woord staat er precies een keer, in alle 8 richtingen bekeken
                    self.assertEqual(len(wz.occurrences(scanned, word["letters"])), 1)
                # een lelijk woord mag alleen voorkomen als het in een biernaam zit
                inside = [wz.word_cells(w["letters"], p) for w, p in zip(state["words"], state["places"])]
                for bad in wz.BLACKLIST:
                    for hit in wz.occurrences(scanned, bad):
                        self.assertTrue(any(set(hit) <= cells for cells in inside), (bad, state["grid"]))

    def test_small_sizes_use_only_their_directions(self):
        self.assertEqual(set(wz.SIZES["klein"]["dirs"]), set([(0, 1), (1, 0), (1, 1), (-1, 1)]))
        self.assertEqual(len(set(wz.SIZES["middel"]["dirs"])), 8)
        self.assertEqual(len(set(wz.SIZES["groot"]["dirs"])), 8)

    def test_fair_grid_check(self):
        place = [[0, 0, 0, 1]]
        self.assertTrue(wz.grid_is_fair(["HOP", "XYZ", "QQQ"], ["HOP"], place))
        # het woord staat er per ongeluk nog een keer (achterstevoren)
        self.assertFalse(wz.grid_is_fair(["HOP", "XYZ", "POH"], ["HOP"], place))
        # ... of schuin
        self.assertFalse(wz.grid_is_fair(["HOP", "XOZ", "QQP"], ["HOP"], place))
        # een lelijk woord in de opvulling mag niet, in geen enkele richting
        self.assertFalse(wz.grid_is_fair(["HOP", "KUT", "QQQ"], ["HOP"], place))
        self.assertFalse(wz.grid_is_fair(["HOP", "TUK", "QQQ"], ["HOP"], place))
        self.assertFalse(wz.grid_is_fair(["HOL", "XYU", "QQL"], ["HOL"], place))     # LUL omlaag
        # maar een biernaam waar het toevallig in zit mag wel
        self.assertTrue(wz.grid_is_fair(["PIKANT"] + ["QQQQQQ"] * 5, ["PIKANT"], place))

    def test_unwanted_lists_what_does_not_belong(self):
        place = [[0, 0, 0, 1]]
        self.assertEqual(wz.unwanted(["HOP", "XYZ", "QQQ"], ["HOP"], place), [])
        # het tweede "HOP" (achterstevoren op de onderste rij) wordt aangewezen, het echte niet
        wrong = wz.unwanted(["HOP", "XYZ", "POH"], ["HOP"], place)
        self.assertEqual([sorted(hit) for hit in wrong], [[(2, 0), (2, 1), (2, 2)]])
        self.assertEqual([sorted(hit) for hit in wz.unwanted(["HOP", "KUT", "QQQ"], ["HOP"], place)],
                         [[(1, 0), (1, 1), (1, 2)]])

    def test_short_look_alike_words_still_give_a_grid(self):
        # Veel korte woorden met dezelfde letters: in de opvulling ontstaat dan
        # bijna altijd per ongeluk een tweede "AXB". Vroeger gooide de server
        # het hele rooster weg en gaf hij het na een seconde op (fout 503);
        # nu vervangt hij alleen de letters die het probleem maken.
        beers = [{"naam": "A%sB" % ch} for ch in "CDEFGHIJKLMNOPQRSTUVWXYZ"]
        rng = random.Random(11)
        for size in wz.SIZE_ORDER:
            pool = wz.word_pool(beers, wz.SIZES[size]["n"])
            self.assertTrue(wz.can_play(pool, size))
            for _ in range(5):
                state = wz.new_game(pool, size, rng, 0.0)
                self.assertIsNotNone(state, size)
                letters = [w["letters"] for w in state["words"]]
                self.assertTrue(wz.grid_is_fair(state["grid"], letters, state["places"]))
                # de gelegde woorden zelf zijn bij het bijwerken niet aangetast
                for word, place in zip(letters, state["places"]):
                    r, c, dr, dc = place
                    self.assertEqual("".join(state["grid"][r + dr * k][c + dc * k] for k in range(len(word))), word)

    def test_palindrome_counts_once(self):
        scanned = wz.scan(["LEPEL", "QQQQQ", "QQQQQ", "QQQQQ", "QQQQQ"])
        self.assertEqual(len(wz.occurrences(scanned, "LEPEL")), 1)

    def test_too_many_letters_are_swapped_for_shorter_words(self):
        pool = [{"name": "L%d" % i, "letters": chr(65 + i) * 13} for i in range(14)]
        # alleen lange woorden: dat past niet, en dat zegt can_play ook
        self.assertFalse(wz.can_play(pool, "groot"))
        pool += [{"name": "K%d" % i, "letters": chr(80 + i) * 3} for i in range(8)]
        self.assertTrue(wz.can_play(pool, "groot"))
        for seed in range(20):
            chosen = wz.choose_words(pool, "groot", random.Random(seed))
            self.assertEqual(len(chosen), 12)
            self.assertEqual(len(set(w["letters"] for w in chosen)), 12)
            self.assertLessEqual(sum(len(w["letters"]) for w in chosen), int(169 * wz.SIZES["groot"]["fill"]))


    def test_words_are_spread_over_directions(self):
        # Met de echte bierlijst: nooit een puzzel waarin (bijna) alles
        # naast elkaar of onder elkaar ligt.
        import config
        real = bieren.load(os.path.join(os.path.dirname(os.path.abspath(__file__)),
                                        "..", "site", "_data", "bieren.json"))
        for size in ("middel", "groot"):
            spec = wz.SIZES[size]
            pool = wz.word_pool(real, spec["n"])
            for seed in range(60):
                state = wz.new_game(pool, size, random.Random(seed), 0)
                count = {"liggend": 0, "staand": 0, "schuin": 0}
                for place in state["places"]:
                    count[wz.axis_of((place[2], place[3]))] += 1
                self.assertLessEqual(max(count.values()), (len(state["places"]) + 1) // 2 + 1, (size, seed, count))
                self.assertGreaterEqual(count["schuin"], 1, (size, seed, count))

    def test_well_mixed(self):
        dirs = wz.ACHT_RICHTINGEN
        flat = [[r, 0, 0, 1] for r in range(7)]
        self.assertFalse(wz.well_mixed(flat, dirs))
        mixed = [[0, 0, 0, 1], [1, 0, 0, 1], [0, 5, 1, 0], [0, 6, 1, 0], [2, 0, 1, 1], [3, 0, 1, 1]]
        self.assertTrue(wz.well_mixed(mixed, dirs))


class ApiTests(Base):
    SPEL = "woordzoeker"
    fixture = WOORDEN

    def new(self, size="klein"):
        return self.ok("new", {"size": size})

    def find(self, token, seq, start, end):
        return self.ok("find", {"game": token, "seq": seq, "from": start, "to": end})

    def solve(self, token, seconds_per_word=3.0, misses=0):
        """Speel een spel uit met de geheime stand; geeft het laatste antwoord."""
        state = self.secret_state(token)
        seq = state["seq"]
        result = None
        for _ in range(misses):
            result = self.find(token, seq, [0, 0], [0, 1])       # twee letters: nooit een woord
            self.assertFalse(result["found"])
            seq += 1
        for index in range(len(state["words"])):
            if state["found"][index] is not None:
                continue
            self.now += seconds_per_word
            start, end = ends_of(state, index)
            result = self.find(token, seq, start, end)
            self.assertTrue(result["found"], result)
            self.assertEqual(result["word"], index)
            seq += 1
        return result

    def assert_no_secrets(self, token, answer):
        """Het antwoord mag niets bevatten over woorden die nog niet gevonden zijn."""
        state = self.secret_state(token)
        text = json.dumps(answer)
        self.assertEqual(keys_in(answer) - ALLOWED_KEYS, set(), text)
        self.assertNotIn("places", text)
        self.assertNotIn("letters", text)
        self.assertNotIn("last", keys_in(answer))
        for index, place in enumerate(state["places"]):
            self.assertNotIn(json.dumps(place), text)
            if state["found"][index] is None:
                start, end = ends_of(state, index)
                cells = wz.line_cells(start[0], start[1], end[0], end[1])
                self.assertNotIn(json.dumps(cells), text)
                self.assertNotIn(json.dumps(cells[::-1]), text)

    # -- info en nieuw spel -------------------------------------------------

    def test_info(self):
        info = self.ok("info")
        self.assertTrue(info["playable"])
        self.assertEqual([(s["key"], s["n"], s["words"], s["available"]) for s in info["sizes"]],
                         [("klein", 11, 7, True), ("middel", 12, 9, True), ("groot", 13, 12, True)])

    def test_new_game_leaks_nothing(self):
        for size, n, count in (("klein", 11, 7), ("middel", 12, 9), ("groot", 13, 12)):
            game = self.new(size)
            self.assertEqual((game["n"], len(game["grid"]), len(game["words"])), (n, n, count))
            self.assertEqual((game["found"], game["seq"], game["misses"], game["finished"]), ([], 0, 0, False))
            self.assertEqual(sorted(game["words"][0]), ["len", "name"])
            self.assert_no_secrets(game["game"], game)
            self.assert_no_secrets(game["game"], self.ok("state", {"game": game["game"]}))
            # de lijst toont de gewone spelling, het rooster alleen hoofdletters
            secret = self.secret_state(game["game"])
            self.assertEqual([w["name"] for w in game["words"]], [w["name"] for w in secret["words"]])
            self.assertEqual(game["grid"], secret["grid"])

    def test_bad_new_requests(self):
        for size in (None, "", "xl", 5, 1.5, True, ["klein"], {"a": 1}, "klein ", 10 ** 30):
            status, result = self.call("new", {"size": size})
            self.assertEqual((status, result["error"]), (400, "bad_size"), size)
        status, result = self.call("new", {})
        self.assertEqual(status, 400)
        for raw in (b"[1,2]", b"{", b"null", b"\xff\xfe", b"[" * 400):
            status, result = self.call("new", raw=raw)
            self.assertEqual(status, 400, raw)
        self.assertEqual(self.call("new", {"size": "klein"}, method="GET")[0], 405)

    # -- zoeken ---------------------------------------------------------------

    def test_hit_and_miss(self):
        game = self.new()
        token = game["game"]
        state = self.secret_state(token)
        miss = self.find(token, 0, [0, 0], [0, 1])
        self.assertEqual((miss["found"], miss["word"], miss["cells"], miss["misses"], miss["seq"]),
                         (False, None, [], 1, 1))
        self.assert_no_secrets(token, miss)
        start, end = ends_of(state, 2)
        hit = self.find(token, 1, start, end)
        self.assertEqual((hit["found"], hit["word"], hit["misses"], hit["found_count"], hit["finished"]),
                         (True, 2, 1, 1, False))
        self.assertEqual(hit["cells"], wz.line_cells(start[0], start[1], end[0], end[1]))
        self.assert_no_secrets(token, hit)

    def test_word_may_be_selected_backwards(self):
        game = self.new("groot")
        start, end = ends_of(self.secret_state(game["game"]), 0)
        hit = self.find(game["game"], 0, end, start)
        self.assertTrue(hit["found"])
        self.assertEqual(hit["cells"][0], end)

    def test_part_of_a_word_or_too_long_is_a_miss(self):
        game = self.new()
        state = self.secret_state(game["game"])
        index = max(range(7), key=lambda i: len(state["words"][i]["letters"]))
        r, c, dr, dc = state["places"][index]
        start, end = ends_of(state, index)
        shorter = [end[0] - dr, end[1] - dc]
        self.assertFalse(self.find(game["game"], 0, start, shorter)["found"])
        self.assertEqual(self.secret_state(game["game"])["misses"], 1)

    def test_found_word_again_is_not_a_miss(self):
        game = self.new()
        start, end = ends_of(self.secret_state(game["game"]), 0)
        self.find(game["game"], 0, start, end)
        again = self.find(game["game"], 1, end, start)
        self.assertEqual((again["found"], again["already"], again["misses"], again["found_count"]),
                         (False, True, 0, 1))

    def test_state_after_reload(self):
        game = self.new("middel")
        token = game["game"]
        start, end = ends_of(self.secret_state(token), 4)
        self.find(token, 0, start, end)
        self.find(token, 1, [0, 0], [1, 1])
        self.now += 12.5
        state = self.ok("state", {"game": token})
        self.assertEqual((state["seq"], state["misses"], state["found_count"], state["ms"]), (2, 1, 1, 12500))
        self.assertEqual(state["found"], [{"word": 4, "cells": wz.line_cells(start[0], start[1], end[0], end[1])}])
        self.assertEqual(state["grid"], game["grid"])
        self.assert_no_secrets(token, state)

    def test_wrong_seq_gives_409_with_state(self):
        game = self.new()
        for seq in (1, 7, 10 ** 30):
            status, result = self.call("find", {"game": game["game"], "seq": seq, "from": [0, 0], "to": [0, 3]})
            self.assertEqual((status, result["error"]), (409, "out_of_sync"))
            self.assertEqual((result["state"]["seq"], result["state"]["misses"]), (0, 0))
            self.assertEqual(result["state"]["grid"], game["grid"])
            self.assert_no_secrets(game["game"], result)
        self.assertEqual(self.secret_state(game["game"])["seq"], 0)

    def test_resend_is_idempotent(self):
        game = self.new()
        token = game["game"]
        first = self.find(token, 0, [0, 0], [0, 1])
        again = self.find(token, 0, [0, 0], [0, 1])
        self.assertTrue(again.pop("replay"))
        self.assertEqual(again, first)
        self.assertEqual(self.secret_state(token)["misses"], 1)
        start, end = ends_of(self.secret_state(token), 1)
        hit = self.find(token, 1, start, end)
        self.now += 30
        again = self.find(token, 1, start, end)
        self.assertTrue(again.pop("replay"))
        self.assertEqual(again, hit)
        state = self.secret_state(token)
        self.assertEqual((state["seq"], state["misses"], wz.found_count(state)), (2, 1, 1))
        # hetzelfde volgnummer met een ANDERE zet is geen herhaling
        status, result = self.call("find", {"game": token, "seq": 1, "from": [0, 0], "to": [0, 1]})
        self.assertEqual((status, result["error"]), (409, "out_of_sync"))

    def test_garbage_is_400_never_500(self):
        game = self.new()
        token = game["game"]
        good = {"game": token, "seq": 0, "from": [0, 0], "to": [0, 3]}
        junk = [None, "x", "", 1.5, True, False, -1, 10 ** 30, -10 ** 30, [], [1], [1, 2, 3], [[1, 2]], [[0], [1]],
                [None, None], ["0", "1"], [0.0, 1.0], [True, False], [-1, 0], [0, 11], [0, 99], [10 ** 30, 0],
                {}, {"0": 0, "1": 1}, [[[[[1]]]]], "0,0"]
        for field in ("seq", "from", "to"):
            for value in junk:
                data = dict(good)
                data[field] = value
                status, result = self.call("find", data)
                if field == "seq" and wz.is_int(value) and value >= 0:
                    self.assertEqual(status, 409, (field, value))        # geldig getal, verkeerd nummer
                else:
                    self.assertEqual(status, 400, (field, value, result))
                self.assertIn("error", result)
            data = dict(good)
            del data[field]
            self.assertEqual(self.call("find", data)[0], 400, field)
        for value in junk:
            for action in ("find", "state"):
                data = dict(good)
                data["game"] = value
                status, result = self.call(action, data)
                self.assertEqual((status, result["error"]), (404, "unknown_game"), value)
        # geen rechte lijn, of maar een vakje
        for start, end in (([0, 0], [1, 2]), ([0, 0], [0, 0]), ([5, 1], [2, 8])):
            status, result = self.call("find", dict(good, **{"from": start, "to": end}))
            self.assertEqual((status, result["error"]), (400, "bad_line"))
        for raw in (b"[]", b"{", b"7", b"\"find\"", b"\xff"):
            self.assertEqual(self.call("find", raw=raw)[0], 400)
        self.assertEqual(self.call("find", good, content_type="text/plain")[0], 415)
        self.assertEqual(self.call("onzin", good)[0], 404)
        # na al die rommel is er niets geteld
        state = self.secret_state(token)
        self.assertEqual((state["seq"], state["misses"], wz.found_count(state)), (0, 0, 0))

    def test_parallel_identical_requests_count_once(self):
        game = self.new()
        token = game["game"]
        start, end = ends_of(self.secret_state(token), 3)
        data = {"game": token, "seq": 0, "from": start, "to": end}
        with ThreadPoolExecutor(10) as pool:
            answers = list(pool.map(lambda _: self.cgi("find", data), range(10)))
        accepted = [a for a in answers if a[0] == 200 and not a[1].get("replay")]
        self.assertEqual(len(accepted), 1, [(a[0], a[1].get("error"), a[1].get("replay")) for a in answers])
        for status, result, proc in answers:
            self.assertIn(status, (200, 409), result)
            self.assertEqual(proc.stderr, b"")
            if status == 200:
                self.assertEqual((result["found"], result["word"], result["seq"]), (True, 3, 1))
            self.assert_no_secrets(token, result)
        state = self.secret_state(token)
        self.assertEqual((state["seq"], state["misses"], wz.found_count(state)), (1, 0, 1))
        # en hetzelfde voor tien keer dezelfde misser
        miss = {"game": token, "seq": 1, "from": [0, 0], "to": [0, 1]}
        with ThreadPoolExecutor(10) as pool:
            answers = list(pool.map(lambda _: self.cgi("find", miss), range(10)))
        self.assertEqual(len([a for a in answers if a[0] == 200 and not a[1].get("replay")]), 1)
        state = self.secret_state(token)
        self.assertEqual((state["seq"], state["misses"]), (2, 1))

    # -- uitspelen en ranglijst --------------------------------------------

    def test_full_game_and_score(self):
        game = self.new()
        token = game["game"]
        last = self.solve(token, seconds_per_word=3.0, misses=2)
        self.assertTrue(last["finished"])
        self.assertEqual((last["found_count"], last["total"], last["misses"], last["ms"]), (7, 7, 2, 21000))
        self.assertEqual((last["rank"], last["can_save"], last["eligible"], last["board"]), (1, True, True, "klein"))
        # na afloop kan er niet meer gezocht worden
        status, result = self.call("find", {"game": token, "seq": 9, "from": [0, 0], "to": [0, 1]})
        self.assertEqual((status, result["error"]), (409, "game_over"))
        self.assertTrue(result["state"]["finished"])
        self.now += 100                                      # de klok staat stil
        state = self.ok("state", {"game": token})
        self.assertEqual((state["ms"], state["finished"], state["can_save"]), (21000, True, True))
        self.assertEqual(len(state["found"]), 7)
        saved = self.ok("score", {"game": token, "name": " Jelle <b> "})
        self.assertEqual((saved["rank"], saved["board"]), (1, "klein"))
        self.assertEqual(saved["scores"][0]["name"], "Jelle b")
        self.assertEqual((saved["scores"][0]["ms"], saved["scores"][0]["misses"]), (21000, 2))
        status, again = self.call("score", {"game": token, "name": "Nog eens"})
        self.assertEqual((status, again["error"]), (409, "already_saved"))
        board = self.ok("scores", query="bord=klein")
        self.assertEqual(len(board["scores"]), 1)
        self.assertEqual(self.ok("scores", query="bord=groot")["scores"], [])
        self.assertEqual(self.call("scores", query="bord=reus")[0], 400)
        state = self.ok("state", {"game": token})
        self.assertEqual((state["can_save"], state["score_saved"]), (False, True))
        # de laatste zet opnieuw sturen geeft nog steeds hetzelfde antwoord
        end_state = self.secret_state(token)
        again = self.ok("find", {"game": token, "seq": end_state["last"]["seq"],
                                 "from": end_state["last"]["from"], "to": end_state["last"]["to"]})
        self.assertTrue(again["replay"] and again["finished"])
        self.assertEqual(again["ms"], 21000)

    def test_score_needs_finished_game(self):
        game = self.new()
        status, result = self.call("score", {"game": game["game"], "name": "Te vroeg"})
        self.assertEqual((status, result["error"]), (409, "not_finished"))

    def test_too_fast_is_not_eligible(self):
        game = self.new()
        last = self.solve(game["game"], seconds_per_word=1.0)        # 7 woorden in 7 s < 7 x 1,2 s
        self.assertTrue(last["finished"])
        self.assertEqual((last["can_save"], last["eligible"]), (False, False))
        status, result = self.call("score", {"game": game["game"], "name": "Robot"})
        self.assertEqual((status, result["error"]), (422, "implausible"))
        self.assertEqual(self.ok("scores", query="bord=klein")["scores"], [])
        # precies op de grens mag wel
        game = self.new()
        last = self.solve(game["game"], seconds_per_word=wz.MIN_MS_PER_WORD / 1000.0)
        self.assertEqual((last["can_save"], last["eligible"]), (True, True))

    def test_leaderboard_sorts_by_time_then_misses(self):
        for name, seconds, misses in (("Traag", 4.0, 0), ("Slordig", 3.0, 3), ("Netjes", 3.0, 0), ("Snel", 2.0, 5)):
            game = self.new()
            self.solve(game["game"], seconds_per_word=seconds, misses=misses)
            self.ok("score", {"game": game["game"], "name": name})
        board = self.ok("scores", query="bord=klein")
        self.assertEqual([row["name"] for row in board["scores"]], ["Snel", "Netjes", "Slordig", "Traag"])
        self.assertEqual(sorted(board["scores"][0]), ["at", "misses", "ms", "name"])

    def test_each_size_has_its_own_board(self):
        for size in ("klein", "middel", "groot"):
            game = self.new(size)
            last = self.solve(game["game"])
            self.assertEqual((last["board"], last["rank"]), (size, 1))
            self.ok("score", {"game": game["game"], "name": size})
        for size in ("klein", "middel", "groot"):
            self.assertEqual([r["name"] for r in self.ok("scores", query="bord=" + size)["scores"]], [size])

    def test_game_of_another_type_is_unknown(self):
        other = self.ok("new", {"mode": "spreuk", "pairs": 6}, spel="memory")
        status, result = self.call("state", {"game": other["game"]})
        self.assertEqual((status, result["error"]), (404, "unknown_game"))


class TooFewBeersTests(Base):
    """De gewone testbieren heten allemaal "Testbier NN": dat is na het
    omzetten maar een woord. Daar valt geen woordzoeker van te maken."""
    SPEL = "woordzoeker"

    def check_unplayable(self):
        info = self.ok("info")
        self.assertFalse(info["playable"])
        self.assertEqual([s["available"] for s in info["sizes"]], [False, False, False])
        for size in ("klein", "middel", "groot"):
            status, result = self.call("new", {"size": size})
            self.assertEqual((status, result["error"]), (400, "no_words"))
        self.assertEqual(self.game_files(), [])          # er is geen spel aangemaakt

    def test_only_one_word(self):
        self.assertEqual(len(wz.word_pool(bieren.from_raw(FIXTURE), 13)), 1)
        self.check_unplayable()

    def test_empty_and_broken_data(self):
        for data in ({"bieren": []}, {}, [], {"bieren": "kapot"}, {"bieren": [{"naam": "Ab"}, {"naam": "12"}]}):
            self.write_data(data)
            self.check_unplayable()
        with open(self.data_file, "w", encoding="utf-8") as handle:
            handle.write("{kapot")
        self.check_unplayable()

    def test_some_sizes_only(self):
        # zeven korte namen: genoeg voor klein, te weinig voor middel en groot
        self.write_data({"bieren": [{"naam": n} for n in NAMES[:4] + NAMES[5:8]]})
        info = self.ok("info")
        self.assertTrue(info["playable"])
        self.assertEqual([s["available"] for s in info["sizes"]], [True, False, False])
        self.ok("new", {"size": "klein"})
        self.assertEqual(self.call("new", {"size": "groot"})[0], 400)


if __name__ == "__main__":
    unittest.main()
