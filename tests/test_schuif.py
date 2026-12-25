# -*- coding: utf-8 -*-
"""Tests voor de schuifpuzzel.

Draaien met:  python3 -m unittest tests/test_schuif.py
"""
import json
import os
import random
import sys
import unittest
from collections import deque
from concurrent.futures import ThreadPoolExecutor

# Zo werkt ook "python3 -m unittest tests/test_schuif.py" (los bestand).
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from helpers import Base, FIXTURE  # noqa: E402

import schuif_game as sg  # noqa: E402
import spel_schuif  # noqa: E402

PUBLIC_KEYS = ["beer", "cells", "finished", "img", "moves", "ms", "running", "size"]
# Dit hoort bij de boekhouding van de server en gaat nooit naar de browser.
PRIVATE_WORDS = ('"last"', '"started"', '"result"', '"taps"', '"sort"', '"touched"', '"created"')


def solve(cells, size):
    """Kortste oplossing (lijst van vakjes om op te tikken); alleen voor 3x3."""
    start = tuple(cells)
    goal = tuple(sg.solved_cells(size))
    seen = {start: None}
    queue = deque([start])
    while queue:
        current = queue.popleft()
        if current == goal:
            break
        gap = current.index(0)
        for tap in neighbours(gap, size):
            nxt = list(current)
            sg.slide(nxt, size, tap)
            nxt = tuple(nxt)
            if nxt not in seen:
                seen[nxt] = (current, tap)
                queue.append(nxt)
    path = []
    node = goal
    while seen[node] is not None:
        node, tap = seen[node]
        path.append(tap)
    return path[::-1]


def neighbours(gap, size):
    """De vakjes direct naast het gat."""
    result = []
    if gap % size > 0:
        result.append(gap - 1)
    if gap % size < size - 1:
        result.append(gap + 1)
    if gap >= size:
        result.append(gap - size)
    if gap < size * (size - 1):
        result.append(gap + size)
    return result


class RulesTests(unittest.TestCase):
    def test_solved(self):
        self.assertTrue(sg.is_solved([1, 2, 3, 4, 5, 6, 7, 8, 0]))
        self.assertFalse(sg.is_solved([1, 2, 3, 4, 5, 6, 7, 0, 8]))
        self.assertFalse(sg.is_solved([0, 1, 2, 3, 4, 5, 6, 7, 8]))

    def test_slide_single_and_run(self):
        cells = [1, 2, 3, 4, 5, 6, 7, 8, 0]
        self.assertEqual(sg.slide(cells, 3, 7), 1)
        self.assertEqual(cells, [1, 2, 3, 4, 5, 6, 7, 0, 8])
        self.assertEqual(sg.slide(cells, 3, 1), 2)          # twee tegels omlaag
        self.assertEqual(cells, [1, 0, 3, 4, 2, 6, 7, 5, 8])
        self.assertEqual(sg.slide(cells, 3, 2), 1)
        self.assertEqual(cells, [1, 3, 0, 4, 2, 6, 7, 5, 8])
        self.assertEqual(sg.slide(cells, 3, 0), 2)          # hele rij naar rechts
        self.assertEqual(cells, [0, 1, 3, 4, 2, 6, 7, 5, 8])

    def test_slide_refuses_illegal(self):
        cells = [1, 2, 3, 4, 0, 6, 7, 5, 8]
        before = list(cells)
        for tap in (4, 0, 2, 6, 8):                          # het gat zelf en de hoeken
            self.assertEqual(sg.slide(cells, 3, tap), 0)
            self.assertEqual(cells, before)

    def test_slide_does_not_wrap_around_rows(self):
        cells = [1, 2, 3, 0, 4, 5, 6, 7, 8]                  # gat links in rij 2
        self.assertEqual(sg.slide(list(cells), 3, 2), 0)     # vakje ervoor ligt in rij 1

    def test_random_moves_stay_solvable_and_one_swap_does_not(self):
        rng = random.Random(7)
        for size in (3, 4, 5):
            cells = sg.solved_cells(size)
            self.assertTrue(sg.is_solvable(cells, size))
            for _ in range(300):
                gap = cells.index(0)
                line = [i for i in range(size * size)
                        if i != gap and (i // size == gap // size or i % size == gap % size)]
                self.assertTrue(sg.slide(cells, size, rng.choice(line)))
                self.assertTrue(sg.is_solvable(cells, size))
                self.assertEqual(sorted(cells), list(range(size * size)))
            a, b = [i for i in range(size * size) if cells[i]][:2]
            cells[a], cells[b] = cells[b], cells[a]
            self.assertFalse(sg.is_solvable(cells, size))

    def test_shuffle_is_solvable_and_not_solved(self):
        rng = random.Random(3)
        for size in (3, 4, 5):
            for _ in range(200):
                cells = sg.shuffled_cells(size, rng)
                self.assertEqual(sorted(cells), list(range(size * size)))
                self.assertTrue(sg.is_solvable(cells, size))
                self.assertFalse(sg.is_solved(cells))

    def test_distance_is_a_lower_bound_on_moves(self):
        self.assertEqual(sg.distance(sg.solved_cells(4), 4), 0)
        self.assertEqual(sg.distance([1, 2, 3, 4, 5, 6, 7, 0, 8], 3), 1)
        self.assertEqual(sg.distance([8, 2, 3, 4, 5, 6, 7, 0, 1], 3), 7)    # 8: 3 vakjes, 1: 4 vakjes
        rng = random.Random(21)
        for _ in range(20):                                  # nooit minder zetten dan de afstand
            cells = sg.shuffled_cells(3, rng)
            self.assertGreaterEqual(len(solve(cells, 3)), sg.distance(cells, 3))

    def test_shuffle_with_minimum_distance(self):
        rng = random.Random(4)
        for size, least in ((3, 12), (4, 30), (5, 60)):
            for _ in range(300):
                cells = sg.shuffled_cells(size, rng, least)
                self.assertGreaterEqual(sg.distance(cells, size), least)
                self.assertTrue(sg.is_solvable(cells, size))

    def test_shuffled_3x3_can_really_be_solved(self):
        rng = random.Random(11)
        for _ in range(5):
            cells = sg.shuffled_cells(3, rng)
            for tap in solve(cells, 3):
                self.assertEqual(sg.slide(cells, 3, tap), 1)
            self.assertTrue(sg.is_solved(cells))


class SchuifTests(Base):
    SPEL = "schuif"

    def new(self, size="3"):
        return self.ok("new", {"size": size})

    def legal_tap(self, token):
        state = self.secret_state(token)
        return neighbours(state["cells"].index(0), state["size"])[0]

    def play(self, game, step=1.0):
        """Speel een 3x3-spel uit; geeft (laatste antwoord, alle antwoorden)."""
        token = game["game"]
        path = solve(self.secret_state(token)["cells"], 3)
        answers = []
        # Eerst een losse zet (dat eist de server), daarna groepjes van drie.
        batches = [path[:1]] + [path[i:i + 3] for i in range(1, len(path), 3)]
        seq = 0
        for batch in batches:
            self.now += step * len(batch)
            answers.append(self.ok("move", {"game": token, "seq": seq, "moves": batch}))
            seq = answers[-1]["moves"]
        return answers[-1], answers

    # -- info en nieuw spel ---------------------------------------------------

    def test_info(self):
        info = self.ok("info")
        self.assertTrue(info["playable"])
        self.assertEqual(info["sizes"], ["3", "4", "5"])
        self.assertEqual(info["labels"], 0)

    def test_new_game_for_every_size(self):
        for size in ("3", "4", "5"):
            game = self.new(size)
            n = int(size)
            self.assertEqual(game["size"], n)
            self.assertEqual(sorted(game["cells"]), list(range(n * n)))
            self.assertTrue(sg.is_solvable(game["cells"], n))
            self.assertFalse(sg.is_solved(game["cells"]))
            self.assertEqual((game["moves"], game["ms"], game["running"], game["finished"]),
                             (0, 0, False, False))
            self.assertEqual(game["img"], "")

    def test_new_game_is_never_almost_solved(self):
        # Steeds opnieuw "nieuw spel" vragen mag geen puzzel opleveren die
        # bijna af is (en dus met een paar zetten bovenaan de ranglijst komt).
        for size in ("3", "4", "5"):
            least = spel_schuif.MIN_DISTANCE[int(size)]
            for i in range(150):
                game = self.ok("new", {"size": size}, address="10.1.%d.%d" % (i // 100, i % 100))
                self.assertGreaterEqual(sg.distance(game["cells"], int(size)), least)

    def test_new_bad_size_is_400(self):
        for size in (None, 3, 4.0, "6", "2", "", "33", True, [3], {"a": 1}, "3 ", 10 ** 30):
            status, result = self.call("new", {"size": size})
            self.assertEqual((status, result["error"]), (400, "bad_size"), size)
        self.assertEqual(self.call("new", {})[0], 400)
        self.assertEqual(self.game_files() if os.path.isdir(self.var_dir) else [], [])

    def test_responses_contain_only_public_fields(self):
        game = self.new()
        token = game["game"]
        self.assertEqual(sorted(k for k in game if k not in ("ok", "game")), PUBLIC_KEYS)
        state = self.ok("state", {"game": token})
        self.assertEqual(sorted(k for k in state if k != "ok"), PUBLIC_KEYS)
        self.assertEqual(state["cells"], self.secret_state(token)["cells"])
        last, answers = self.play(game)
        texts = [json.dumps(game), json.dumps(state)] + [json.dumps(a) for a in answers]
        texts.append(json.dumps(self.ok("state", {"game": token})))
        secret = self.secret_state(token)
        for text in texts:
            for word in PRIVATE_WORDS:
                self.assertNotIn(word, text)
            # de klok van de server zelf (tijdstip van start/einde) lekt niet
            self.assertNotIn(str(int(secret["started"])), text)
        for answer in answers[:-1]:
            self.assertEqual(sorted(k for k in answer if k != "ok"), ["finished", "moves", "ms", "replay"])

    # -- zetten -----------------------------------------------------------------

    def test_move_counts_and_clock_starts_at_first_move(self):
        game = self.new()
        token = game["game"]
        self.now += 500                                     # lang nadenken telt niet
        first = self.ok("move", {"game": token, "seq": 0, "moves": [self.legal_tap(token)]})
        self.assertEqual((first["moves"], first["ms"], first["finished"], first["replay"]),
                         (1, 0, False, False))
        self.now += 2.5
        state = self.ok("state", {"game": token})
        self.assertEqual((state["moves"], state["ms"], state["running"]), (1, 2500, True))

    def test_run_slide_counts_one_move_per_tile(self):
        game = self.new("4")
        token = game["game"]
        self.ok("move", {"game": token, "seq": 0, "moves": [self.legal_tap(token)]})
        state = self.secret_state(token)
        gap = state["cells"].index(0)
        row = gap // 4
        far = row * 4 + (0 if gap % 4 >= 2 else 3)          # verste vakje in dezelfde rij
        distance = abs(far - gap)
        self.assertGreaterEqual(distance, 2)
        result = self.ok("move", {"game": token, "seq": 1, "moves": [far]})
        self.assertEqual(result["moves"], 1 + distance)
        self.assertEqual(self.secret_state(token)["cells"].index(0), far)

    def test_illegal_move_is_409_with_state_and_changes_nothing(self):
        game = self.new("4")
        token = game["game"]
        gap = game["cells"].index(0)
        diagonal = [i for i in range(16) if i // 4 != gap // 4 and i % 4 != gap % 4][0]
        for tap in (gap, diagonal):
            status, result = self.call("move", {"game": token, "seq": 0, "moves": [tap]})
            self.assertEqual((status, result["error"]), (409, "bad_move"))
            self.assertEqual(result["state"]["cells"], game["cells"])
            self.assertEqual(result["state"]["moves"], 0)
        self.assertEqual(self.secret_state(token)["cells"], game["cells"])
        self.assertIsNone(self.secret_state(token)["started"])

    def test_batch_with_one_bad_move_is_refused_completely(self):
        game = self.new("4")
        token = game["game"]
        self.ok("move", {"game": token, "seq": 0, "moves": [self.legal_tap(token)]})
        before = self.secret_state(token)
        gap = before["cells"].index(0)
        good = neighbours(gap, 4)[0]
        status, result = self.call("move", {"game": token, "seq": 1, "moves": [good, good]})
        self.assertEqual((status, result["error"]), (409, "bad_move"))   # 2e tik = het gat zelf
        self.assertEqual(result["state"]["cells"], before["cells"])
        after = self.secret_state(token)
        self.assertEqual((after["cells"], after["moves"]), (before["cells"], 1))

    def test_first_batch_must_be_a_single_move(self):
        game = self.new("4")
        token = game["game"]
        gap = game["cells"].index(0)
        tap = neighbours(gap, 4)[0]
        status, result = self.call("move", {"game": token, "seq": 0, "moves": [tap, gap]})
        self.assertEqual((status, result["error"]), (409, "first_move"))
        self.assertEqual(result["state"]["moves"], 0)

    def test_wrong_seq_is_409_with_state(self):
        game = self.new()
        token = game["game"]
        tap = self.legal_tap(token)
        for seq in (1, 5, 20000):
            status, result = self.call("move", {"game": token, "seq": seq, "moves": [tap]})
            self.assertEqual((status, result["error"]), (409, "out_of_sync"), seq)
            self.assertEqual(result["state"]["cells"], game["cells"])
            self.assertEqual(sorted(result["state"]), PUBLIC_KEYS)
        self.ok("move", {"game": token, "seq": 0, "moves": [tap]})
        status, result = self.call("move", {"game": token, "seq": 0, "moves": [self.legal_tap(token)]})
        self.assertEqual((status, result["error"]), (409, "out_of_sync"))   # oud volgnummer, andere zet
        self.assertEqual(result["state"]["moves"], 1)

    def test_resend_is_idempotent(self):
        game = self.new()
        token = game["game"]
        request = {"game": token, "seq": 0, "moves": [self.legal_tap(token)]}
        first = self.ok("move", request)
        saved = self.secret_state(token)
        self.now += 30
        again = self.ok("move", request)
        self.assertTrue(again["replay"])
        first["replay"] = True
        self.assertEqual(again, first)                       # zelfde zetten, zelfde tijd
        after = self.secret_state(token)
        self.assertEqual((after["cells"], after["moves"]), (saved["cells"], 1))

    def test_resend_of_winning_batch_gives_same_result(self):
        game = self.new()
        token = game["game"]
        path = solve(self.secret_state(token)["cells"], 3)
        self.now += 1
        self.ok("move", {"game": token, "seq": 0, "moves": path[:1]})
        self.now += len(path)
        request = {"game": token, "seq": 1, "moves": path[1:]}
        if len(path) == 1:
            request = {"game": token, "seq": 0, "moves": path}
        won = self.ok("move", request)
        self.assertTrue(won["finished"])
        self.now += 60
        again = self.ok("move", request)
        self.assertTrue(again["finished"] and again["replay"])
        self.assertEqual((again["moves"], again["ms"], again["rank"]), (won["moves"], won["ms"], won["rank"]))
        # verder schuiven na afloop kan niet
        status, result = self.call("move", {"game": token, "seq": won["moves"], "moves": [7]})
        self.assertEqual((status, result["error"]), (409, "game_over"))
        self.assertTrue(result["state"]["finished"])

    def test_moves_after_solving_inside_one_batch_are_refused(self):
        game = self.new()
        token = game["game"]
        path = solve(self.secret_state(token)["cells"], 3)
        self.ok("move", {"game": token, "seq": 0, "moves": path[:1]})
        if len(path) > 1:
            status, result = self.call("move", {"game": token, "seq": 1, "moves": path[1:] + [7]})
            self.assertEqual((status, result["error"]), (409, "bad_move"))
            self.assertFalse(result["state"]["finished"])

    def test_garbage_is_400_never_500(self):
        game = self.new()
        token = game["game"]
        tap = self.legal_tap(token)
        junk = [None, "0", "x", 1.0, 0.5, True, False, -1, 10 ** 30, -10 ** 30, [], [[0]],
                [[[1]]], {}, {"a": [1]}, "", 9, 20001]
        for value in junk:
            # 9 is als volgnummer wel een getal (maar niet aan de beurt): 409.
            status, result = self.call("move", {"game": token, "seq": value, "moves": [tap]})
            self.assertEqual(status, 409 if value == 9 else 400, (value, result))
            # als lijst van zetten, als zet, en als tweede zet: altijd 400
            # (op een 3x3-bord bestaan alleen de vakjes 0 tot en met 8)
            for moves in (value, [value], [tap, value]):
                status, result = self.call("move", {"game": token, "seq": 0, "moves": moves})
                self.assertEqual((status, result["error"]), (400, "bad_request"), moves)
        self.assertEqual(self.secret_state(token)["moves"], 0)
        # te veel tikjes in een keer, ontbrekende velden
        for request in ({"game": token, "seq": 0, "moves": [tap] * 41}, {"game": token, "seq": 0},
                        {"game": token, "moves": [tap]}, {"game": token}):
            self.assertEqual(self.call("move", request)[0], 400, request)
        # rommel als kaartje: netjes "onbekend spel"
        for value in junk + ["a" * 500, "../../etc/passwd", token + "x"]:
            for action, request in (("move", {"game": value, "seq": 0, "moves": [tap]}),
                                    ("state", {"game": value})):
                status, result = self.call(action, request)
                self.assertEqual((status, result["error"]), (404, "unknown_game"), value)
        # geen JSON-object, kapotte JSON, verkeerde methode
        for raw in (b"[1,2]", b"{", b"null", b"\xff\xfe", b'"x"', b"[" * 400):
            for action in ("new", "move", "state"):
                self.assertEqual(self.call(action, raw=raw)[0], 400, raw)
        self.assertEqual(self.call("move", method="GET")[0], 405)
        self.assertEqual(self.call("bestaat-niet", {})[0], 404)

    def test_game_of_other_spel_is_unknown(self):
        game = self.new()
        status, result = self.call("state", {"game": game["game"]}, spel="memory")
        self.assertEqual((status, result["error"]), (404, "unknown_game"))

    # -- tegelijk -------------------------------------------------------------

    def test_ten_identical_requests_in_parallel_count_once(self):
        status, game, _ = self.cgi("new", {"size": "4"})
        self.assertEqual(status, 200)
        token = game["game"]
        request = {"game": token, "seq": 0, "moves": [self.legal_tap(token)]}
        with ThreadPoolExecutor(10) as pool:
            results = list(pool.map(lambda _: self.cgi("move", request), range(10)))
        for status, result, proc in results:
            self.assertIn(status, (200, 409), proc.stderr)
            self.assertEqual(proc.stderr, b"")
        accepted = [r for s, r, _ in results if s == 200 and not r["replay"]]
        self.assertEqual(len(accepted), 1)
        for status, result, _ in results:
            if status == 200:
                self.assertEqual(result["moves"], 1)
            else:
                # De verliezer van een botsing kan de stand van net voor of
                # net na de winnende zet terugkrijgen; nooit iets anders.
                self.assertIn(result["state"]["moves"], (0, 1))
        self.assertEqual(self.secret_state(token)["moves"], 1)

    def test_ten_different_moves_with_same_seq_in_parallel_one_wins(self):
        status, game, _ = self.cgi("new", {"size": "4"})
        token = game["game"]
        gap = game["cells"].index(0)
        taps = neighbours(gap, 4)
        requests = [{"game": token, "seq": 0, "moves": [taps[i % len(taps)]]} for i in range(10)]
        with ThreadPoolExecutor(10) as pool:
            results = list(pool.map(lambda r: self.cgi("move", r), requests))
        accepted = [r for s, r, _ in results if s == 200 and not r["replay"]]
        self.assertEqual(len(accepted), 1)
        self.assertEqual(set(s for s, _, _ in results) - set([200, 409]), set())
        secret = self.secret_state(token)
        self.assertEqual(secret["moves"], 1)
        self.assertIn(secret["cells"].index(0), taps)

    # -- uitspelen en ranglijst -------------------------------------------------

    def test_full_game_score_and_leaderboard(self):
        game = self.new()
        token = game["game"]
        path = solve(game["cells"], 3)
        last, answers = self.play(game, step=1.0)
        self.assertTrue(last["finished"])
        self.assertEqual(last["moves"], len(path))
        self.assertEqual(last["ms"], (len(path) - 1) * 1000)       # klok start bij de eerste zet
        self.assertEqual((last["board"], last["rank"], last["can_save"]), ("3", 1, True))
        self.assertTrue(all(not a["finished"] for a in answers[:-1]))
        state = self.ok("state", {"game": token})
        self.assertTrue(state["finished"])
        self.assertTrue(sg.is_solved(state["cells"]))
        self.assertEqual((state["moves"], state["ms"], state["can_save"]), (last["moves"], last["ms"], True))
        self.now += 100                                             # tijd staat stil na afloop
        self.assertEqual(self.ok("state", {"game": token})["ms"], last["ms"])

        saved = self.ok("score", {"game": token, "name": "Hopje"})
        self.assertEqual(saved["rank"], 1)
        board = self.ok("scores", query="bord=3")
        self.assertEqual(board["scores"][0]["name"], "Hopje")
        self.assertEqual((board["scores"][0]["moves"], board["scores"][0]["ms"]), (last["moves"], last["ms"]))
        self.assertEqual(self.ok("scores", query="bord=4")["scores"], [])
        self.assertEqual(self.call("score", {"game": token, "name": "Nog eens"})[0], 409)
        self.assertEqual(self.call("scores", query="bord=6")[0], 400)
        self.assertEqual(self.call("scores", query="bord=dag-2026-01-01")[0], 400)
        self.assertFalse(self.ok("state", {"game": token})["can_save"])

    def test_leaderboard_sorts_by_moves_then_time(self):
        entries = []
        for name, step in (("Traag", 3.0), ("Snel", 0.5)):
            game = self.new()
            last, _ = self.play(game, step=step)
            self.ok("score", {"game": game["game"], "name": name})
            entries.append((last["moves"], last["ms"], name))
        board = self.ok("scores", query="bord=3")["scores"]
        self.assertEqual([row["name"] for row in board], [e[2] for e in sorted(entries)])

    def test_score_before_the_end_is_refused(self):
        game = self.new()
        status, result = self.call("score", {"game": game["game"], "name": "Vals"})
        self.assertEqual((status, result["error"]), (409, "not_finished"))

    def test_implausibly_fast_result_is_not_eligible(self):
        game = self.new()
        token = game["game"]
        last, _ = self.play(game, step=0.01)                 # 10 ms per zet
        self.assertTrue(last["finished"])
        if last["moves"] > 1:
            self.assertFalse(last["can_save"])
            status, result = self.call("score", {"game": token, "name": "Robot"})
            self.assertEqual((status, result["error"]), (422, "implausible"))
            self.assertEqual(self.ok("scores", query="bord=3")["scores"], [])

    def test_exactly_fast_enough_is_eligible(self):
        game = self.new()
        token = game["game"]
        path = solve(game["cells"], 3)
        if len(path) < 2:
            return
        self.ok("move", {"game": token, "seq": 0, "moves": path[:1]})
        self.now += len(path) * spel_schuif.MIN_MS_PER_MOVE / 1000.0
        last = self.ok("move", {"game": token, "seq": 1, "moves": path[1:]})
        self.assertTrue(last["finished"] and last["can_save"])

    # -- bieren en plaatjes -----------------------------------------------------

    def test_empty_or_broken_beer_data_still_plays_with_builtin_picture(self):
        # De schuifpuzzel heeft geen bieren nodig: zonder etiketten gebruikt
        # hij zijn eigen plaat. Lege of kapotte gegevens mogen dus niets breken.
        for data in ({"bieren": []}, {}, [], {"bieren": FIXTURE["bieren"][:1]}, "rommel"):
            self.write_data(data)
            info = self.ok("info")
            self.assertTrue(info["playable"])
            self.assertEqual(info["labels"], 0)
            game = self.new()
            self.assertEqual((game["img"], game["beer"]), ("", ""))
        with open(self.data_file, "w", encoding="utf-8") as handle:
            handle.write("{ dit is geen json")
        self.assertTrue(self.ok("info")["playable"])
        self.assertEqual(self.new()["img"], "")
        os.remove(self.data_file)
        self.assertEqual(self.new("5")["img"], "")
        self.assertEqual(self.call("new", {"size": "9"})[0], 400)

    def test_label_is_used_only_when_the_file_exists(self):
        beers = [dict(b) for b in FIXTURE["bieren"][:3]]
        beers[0]["afbeelding"] = "een.png"                   # bestand staat er
        beers[1]["afbeelding"] = "weg.png"                   # bestand ontbreekt
        beers[2]["afbeelding"] = "../geheim.png"             # onveilige naam
        self.write_data({"bieren": beers})
        with open(os.path.join(self.label_dir, "een.png"), "wb") as handle:
            handle.write(b"png")
        self.assertEqual(self.ok("info")["labels"], 1)
        for _ in range(5):
            game = self.new()
            self.assertEqual((game["img"], game["beer"]), ("een.png", "Testbier 01"))
        self.assertEqual(self.ok("state", {"game": game["game"]})["img"], "een.png")


if __name__ == "__main__":
    unittest.main()
