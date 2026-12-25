# -*- coding: utf-8 -*-
"""Tests voor memory en voor de gedeelde kern (opslag, ranglijst, balie).

Draaien met:  python3 -m unittest discover -s tests
"""
import json
import os
import random
import threading
import time
import unittest
from concurrent.futures import ThreadPoolExecutor

from helpers import Base, FIXTURE

import bieren
import config
import kern
import memory_game as mg
import storage
from storage import Conflict, Doc, Store

ENTRIES = bieren.with_slogan(bieren.from_raw(FIXTURE))


class LogicTests(unittest.TestCase):
    def game(self, mode="spreuk", pairs=6, **kwargs):
        return mg.new_game(ENTRIES, mode, pairs, random.Random(1), 100.0, **kwargs)

    def pairs_of(self, state):
        by_pair = {}
        for index, card in enumerate(state["deck"]):
            by_pair.setdefault(card["p"], []).append(index)
        return list(by_pair.values())

    def test_deck_has_two_cards_per_pair(self):
        for mode in ("spreuk", "bier"):
            state = self.game(mode, 8)
            self.assertEqual(len(state["deck"]), 16)
            for a, b in self.pairs_of(state):
                kinds = sorted([state["deck"][a]["k"], state["deck"][b]["k"]])
                self.assertEqual(kinds, ["spreuk", "spreuk"] if mode == "spreuk" else ["bier", "spreuk"])

    def test_public_state_hides_closed_cards(self):
        state = self.game("bier", 6)
        text = json.dumps(mg.public_state(state, 100.0))
        self.assertNotIn("Testbier", text)
        self.assertNotIn("Testspreuk", text)
        self.assertNotIn('"p"', text)

    def test_face_never_contains_pair_number(self):
        state = self.game()
        self.assertEqual(sorted(mg.face(state, 0)), ["kind", "text"])

    def test_match_and_mismatch(self):
        state = self.game()
        pairs = self.pairs_of(state)
        a, b = pairs[0]
        c = pairs[1][0]
        self.assertEqual(mg.flip(state, a, 0, 101.0)["turn"], 1)
        wrong = mg.flip(state, c, 1, 102.0)
        self.assertFalse(wrong["match"])
        self.assertEqual(state["moves"], 1)
        mg.flip(state, a, 2, 103.0)
        right = mg.flip(state, b, 3, 104.0)
        self.assertTrue(right["match"])
        self.assertEqual(mg.pairs_found(state), 1)

    def test_replay_does_not_count_twice(self):
        state = self.game()
        first = mg.flip(state, 0, 0, 101.0)
        again = mg.flip(state, 0, 0, 105.0)
        self.assertTrue(again["replay"])
        self.assertEqual(again["face"], first["face"])
        self.assertEqual(state["flips"], 1)

    def test_wrong_seq_and_bad_input(self):
        state = self.game()
        for index, seq, code in ((1, 5, "out_of_sync"), (99, 0, "bad_index"), (True, 0, "bad_request"),
                                 (0, "0", "bad_request"), (-1, 0, "bad_index")):
            with self.assertRaises(mg.GameError) as caught:
                mg.flip(state, index, seq, 101.0)
            self.assertEqual(caught.exception.code, code)
        mg.flip(state, 0, 0, 101.0)
        with self.assertRaises(mg.GameError) as caught:
            mg.flip(state, 0, 1, 102.0)
        self.assertEqual(caught.exception.code, "same_card")

    def test_finish_and_plausibility(self):
        state = self.game(pairs=6)
        seq = 0
        for a, b in self.pairs_of(state):
            mg.flip(state, a, seq, 101.0 + seq)
            mg.flip(state, b, seq + 1, 101.5 + seq)
            seq += 2
        self.assertIsNotNone(state["finished"])
        self.assertTrue(mg.is_plausible(state, 250))
        self.assertFalse(mg.is_plausible(state, 5000))
        with self.assertRaises(mg.GameError) as caught:
            mg.flip(state, 0, seq, 200.0)
        self.assertEqual(caught.exception.code, "game_over")

    def test_two_players_take_turns(self):
        state = self.game(pairs=6, players=2)
        pairs = self.pairs_of(state)
        mg.flip(state, pairs[0][0], 0, 101.0)
        result = mg.flip(state, pairs[1][0], 1, 102.0)       # mis: beurt naar speler 2
        self.assertEqual((result["player"], result["turn_next"]), (0, 1))
        mg.flip(state, pairs[0][0], 2, 103.0)
        result = mg.flip(state, pairs[0][1], 3, 104.0)       # raak: speler 2 blijft
        self.assertEqual((result["player"], result["turn_next"], result["points"]), (1, 1, [0, 1]))
        self.assertEqual(mg.winners(state), [1])

    def test_label_mode_sends_image_name(self):
        entries = [dict(e, afbeelding="bier-%d.png" % i) for i, e in enumerate(ENTRIES)]
        state = mg.new_game(entries, "etiket", 6, random.Random(2), 100.0)
        labels = [i for i, c in enumerate(state["deck"]) if c["k"] == "etiket"]
        self.assertEqual(len(labels), 6)
        self.assertTrue(mg.face(state, labels[0])["img"].endswith(".png"))

    def test_daily_choice_same_for_everyone_but_secret(self):
        one = mg.daily_choice(ENTRIES, 10, "2026-12-25", "geheim")
        self.assertEqual(one, mg.daily_choice(list(reversed(ENTRIES)), 10, "2026-12-25", "geheim"))
        self.assertNotEqual(one, mg.daily_choice(ENTRIES, 10, "2026-12-26", "geheim"))
        self.assertNotEqual(one, mg.daily_choice(ENTRIES, 10, "2026-12-25", "ander"))


class DataTests(unittest.TestCase):
    def test_cleaning(self):
        beers = bieren.from_raw({"bieren": [
            {"naam": "  A  bier ", "spreuk": "x", "alcohol": "6", "ibu": True, "afbeelding": "../a.png"},
            {"naam": "a BIER", "spreuk": "dubbel"}, {"naam": "", "spreuk": "geen naam"},
            {"naam": "Uit", "spreuk": "y", "actief": False}, "rommel",
            {"naam": "B", "spreuk": "x", "alcohol": 6.5, "ibu": 30.4, "afbeelding": "B-Etiket.PNG"},
            {"naam": "C", "spreuk": "b"}]})
        self.assertEqual([b["naam"] for b in beers], ["A bier", "B", "C"])
        self.assertEqual((beers[0]["alcohol"], beers[0]["ibu"], beers[0]["afbeelding"]), (None, None, ""))
        self.assertEqual((beers[1]["alcohol"], beers[1]["ibu"], beers[1]["afbeelding"]), (6.5, 30, "b-etiket.png"))
        # dubbele spreuk ("x") en een spreuk die een biernaam is ("b") vallen af
        self.assertEqual([b["naam"] for b in bieren.with_slogan(beers)], ["A bier"])

    def test_names(self):
        self.assertEqual(kern.clean_name("  Jelle   <b>de\u202e Brouwer</b> ", 20), "Jelle bde Brouwer/b")
        for bad in ("", "   ", "\u3164", "\u2800\u2800", "!!!", None, 5, "\u0301\u0301"):
            self.assertEqual(kern.clean_name(bad, 20), "")
        self.assertEqual(kern.clean_name("Zo\u0308e" + "\u0301" * 30, 20), "Z\u00f6\u00e9")
        self.assertEqual(len(kern.clean_name("x" * 100, 20)), 20)


class StorageTests(Base):
    def test_only_one_writer_wins(self):
        store = Store(self.var_dir)
        token = store.new_token()
        first = store.game(token)
        first.data = {"n": 0}
        first.save()
        a, b = store.game(token), store.game(token)
        a.data["n"] = 1
        b.data["n"] = 2
        a.save()
        with self.assertRaises(Conflict):
            b.save()
        self.assertEqual(store.game(token).data, {"n": 1})

    def test_slow_writer_cannot_roll_back(self):
        store = Store(self.var_dir)
        token = store.new_token()
        doc = store.game(token)
        doc.data = {"n": 0}
        doc.save()
        slow = store.game(token)
        for n in (1, 2):
            fresh = store.game(token)
            fresh.data = {"n": n}
            fresh.save()
        slow.data = {"n": 99}
        with self.assertRaises(Conflict):
            slow.save()
        self.assertEqual(store.game(token).data, {"n": 2})
        # er blijft maar een claim per spel liggen
        self.assertEqual(len(self.game_files()), 2)

    def test_stale_claim_is_taken_over(self):
        store = Store(self.var_dir)
        token = store.new_token()
        doc = store.game(token)
        doc.data = {"n": 0}
        doc.save()
        claim = doc.path + ".r2"
        open(claim, "w").close()                 # een omgevallen proces
        second = store.game(token)
        second.data = {"n": 1}
        with self.assertRaises(Conflict):
            second.save()
        old = time.time() - storage.STALE_CLAIM_SECONDS - 5
        os.utime(claim, (old, old))
        second = store.game(token)
        second.data = {"n": 1}
        second.save()
        self.assertEqual(store.game(token).data, {"n": 1})

    def test_parallel_score_updates_lose_nothing(self):
        store = Store(self.var_dir)

        def add(n):
            def change(data):
                data.setdefault("lijst", []).append(n)
            Store(self.var_dir).update_scores("proef", change)
        with ThreadPoolExecutor(8) as pool:
            list(pool.map(add, range(40)))
        self.assertEqual(sorted(store.scores("proef").data["lijst"]), list(range(40)))

    def test_broken_scores_file_is_set_aside(self):
        store = Store(self.var_dir)
        with open(store.scores_path("memory"), "w") as handle:
            handle.write("{kapot")
        self.assertEqual(store.scores("memory").data, {})
        self.assertTrue([n for n in os.listdir(store.root) if ".kapot-" in n])

    def test_unknown_token_creates_no_files(self):
        store = Store(self.var_dir)
        self.assertFalse(store.game(store.new_token()).exists)
        self.assertIsNone(store.game("../../etc/passwd"))
        self.assertIsNone(store.game("kort"))
        self.assertEqual(os.listdir(store.games_dir), [])

    def test_cleanup(self):
        store = Store(self.var_dir)
        old_token, new_token = store.new_token(), store.new_token()
        for token in (old_token, new_token):
            doc = store.game(token)
            doc.data = {}
            doc.save()
            doc.data = {"x": 1}
            doc.save()
        long_ago = time.time() - 7 * 3600
        old_path = store.game_path(old_token)
        for path in (old_path, old_path + ".r2", store.game_path(new_token) + ".r2"):
            os.utime(path, (long_ago, long_ago))
        orphan = os.path.join(store.games_dir, "wees.json.abc.tmp")
        open(orphan, "w").close()
        os.utime(orphan, (long_ago, long_ago))
        store.cleanup(6 * 3600)
        left = os.listdir(store.games_dir)
        self.assertEqual(len(left), 2, left)             # nieuw spel + zijn claim
        self.assertTrue(store.game(new_token).exists)

    def test_secret_root_race(self):
        roots = set()

        def make(_):
            roots.add(storage.secret_root(self.var_dir))
        with ThreadPoolExecutor(8) as pool:
            list(pool.map(make, range(16)))
        self.assertEqual(len(roots), 1)
        self.assertEqual(len([n for n in os.listdir(self.var_dir) if n.startswith("s-")]), 1)
        with open(os.path.join(self.var_dir, "index.html")) as handle:
            self.assertIn(storage.VAR_MARKER, handle.read())

    def test_probe(self):
        store = Store(self.var_dir)
        self.assertEqual(store.probe(), (True, True))
        self.assertEqual(os.listdir(store.games_dir), [])

    def test_ipv6_neighbours_share_a_bucket(self):
        store = Store(self.var_dir)
        self.assertEqual(store._visitor_key("2001:db8:1:2:aaaa::1"), store._visitor_key("2001:db8:1:2:bbbb::9"))
        self.assertNotEqual(store._visitor_key("2001:db8:1:3::1"), store._visitor_key("2001:db8:1:2::1"))
        self.assertNotEqual(store._visitor_key("10.0.0.1"), store._visitor_key("10.0.0.2"))


class ApiTests(Base):
    def new(self, **data):
        data.setdefault("mode", "spreuk")
        data.setdefault("pairs", 6)
        return self.ok("new", data)

    def solve(self, token, seconds_per_flip=1.0):
        """Speel een spel foutloos uit met de geheime stand; geeft het laatste antwoord."""
        deck = self.secret_state(token)["deck"]
        by_pair = {}
        for index, card in enumerate(deck):
            by_pair.setdefault(card["p"], []).append(index)
        seq = 0
        result = None
        for a, b in by_pair.values():
            for index in (a, b):
                self.now += seconds_per_flip
                result = self.ok("flip", {"game": token, "index": index, "seq": seq})
                seq += 1
        return result

    def test_info(self):
        info = self.ok("info")
        self.assertEqual(info["modes"], ["spreuk", "bier"])            # geen plaatjes: geen "etiket"
        self.assertEqual(info["pair_options"]["bier"], [6, 8, 10, 12, 15, 18])
        self.assertEqual(info["daily"]["pairs"], config.DAILY_PAIRS)

    def test_new_game_leaks_nothing(self):
        for data in ({"mode": "bier", "pairs": 8}, {"daily": True}, {"mode": "spreuk", "pairs": 6, "players": 3}):
            status, result = self.call("new", data)
            self.assertEqual(status, 200)
            text = json.dumps(result)
            self.assertNotIn("Testbier", text)
            self.assertNotIn("Testspreuk", text)
            self.assertEqual(result["visible"], [])

    def test_bad_new_requests(self):
        for data, code in (({"mode": "x", "pairs": 6}, "bad_mode"), ({"mode": "bier", "pairs": 7}, "bad_pairs"),
                           ({"mode": "etiket", "pairs": 6}, "bad_pairs"),
                           ({"mode": "bier", "pairs": 6, "players": 9}, "bad_players"),
                           ({"mode": "bier", "pairs": 6, "players": "2"}, "bad_players")):
            status, result = self.call("new", data)
            self.assertEqual((status, result["error"]), (400, code))

    def test_flip_reveals_only_that_card(self):
        game = self.new(mode="bier")
        result = self.ok("flip", {"game": game["game"], "index": 3, "seq": 0})
        self.assertEqual(sorted(result["face"]), ["kind", "text"])
        self.assertEqual(json.dumps(result).count("Test"), 1)

    def test_state_after_reload(self):
        game = self.new()
        self.ok("flip", {"game": game["game"], "index": 2, "seq": 0})
        state = self.ok("state", {"game": game["game"]})
        self.assertEqual([v["index"] for v in state["visible"]], [2])
        self.assertEqual(state["seq"], 1)

    def test_unknown_and_malformed_tokens(self):
        before = None
        for token in ("x" * 32, "kort", None, 5, "../../etc/passwd", "a" * 500):
            for action in ("flip", "state", "score"):
                status, result = self.call(action, {"game": token, "index": 0, "seq": 0, "name": "Jan"})
                self.assertEqual((status, result["error"]), (404, "unknown_game"))
        self.assertEqual(self.game_files(), [])          # er is niets aangemaakt

    def test_game_of_another_type_is_unknown(self):
        game = self.new()
        import spel_memory
        doc = Store(self.var_dir).game(game["game"])
        doc.data["spel"] = "quiz"
        doc.save()
        status, result = self.call("state", {"game": game["game"]})
        self.assertEqual(status, 404)

    def test_out_of_sync_returns_state(self):
        game = self.new()
        status, result = self.call("flip", {"game": game["game"], "index": 0, "seq": 4})
        self.assertEqual((status, result["error"]), (409, "out_of_sync"))
        self.assertEqual(result["state"]["seq"], 0)

    def test_full_game_and_score(self):
        game = self.new()
        last = self.solve(game["game"])
        self.assertTrue(last["finished"])
        self.assertEqual((last["rank"], last["can_save"], last["board"]), (1, True, "spreuk-6"))
        saved = self.ok("score", {"game": game["game"], "name": " Jelle <b> "})
        self.assertEqual(saved["rank"], 1)
        self.assertEqual(saved["scores"][0]["name"], "Jelle b")
        self.assertEqual(saved["scores"][0]["moves"], 6)
        self.assertNotIn("id", saved["scores"][0])
        status, again = self.call("score", {"game": game["game"], "name": "Nog eens"})
        self.assertEqual((status, again["error"]), (409, "already_saved"))
        board = self.ok("scores", query="bord=spreuk-6")
        self.assertEqual(len(board["scores"]), 1)
        self.assertFalse(self.ok("state", {"game": game["game"]})["can_save"])

    def test_score_order_and_rank(self):
        for name, pace in (("Traag", 3.0), ("Snel", 1.0), ("Midden", 2.0)):
            game = self.new()
            self.solve(game["game"], pace)
            self.ok("score", {"game": game["game"], "name": name})
        names = [s["name"] for s in self.ok("scores", query="bord=spreuk-6")["scores"]]
        self.assertEqual(names, ["Snel", "Midden", "Traag"])

    def test_score_refusals(self):
        game = self.new()
        status, result = self.call("score", {"game": game["game"], "name": "Jan"})
        self.assertEqual((status, result["error"]), (409, "not_finished"))
        last = self.solve(game["game"], 0.01)             # onmenselijk snel
        self.assertFalse(last["can_save"])
        status, result = self.call("score", {"game": game["game"], "name": "Bot"})
        self.assertEqual((status, result["error"]), (422, "implausible"))
        game = self.new()
        self.solve(game["game"])
        for name in ("", "   ", "\u3164", None):
            status, result = self.call("score", {"game": game["game"], "name": name})
            self.assertEqual((status, result["error"]), (400, "bad_name"))

    def test_parallel_score_saves_once(self):
        game = self.new()
        self.solve(game["game"])
        with ThreadPoolExecutor(6) as pool:
            results = list(pool.map(lambda n: self.call("score", {"game": game["game"], "name": "Speler %d" % n}),
                                    range(6)))
        self.assertEqual(sorted(status for status, _ in results), [200, 409, 409, 409, 409, 409])
        self.assertEqual(len(self.ok("scores", query="bord=spreuk-6")["scores"]), 1)

    def test_bad_board_names(self):
        for bord in ("", "spreuk-7", "x-6", "dag-2026", "a" * 100, "spreuk-6/../x"):
            status, result = self.call("scores", query="bord=" + bord)
            self.assertEqual((status, result["error"]), (400, "bad_board"), bord)
        self.assertEqual(self.ok("scores", query="bord=dag-2026-12-25")["scores"], [])

    def test_two_players_no_leaderboard(self):
        game = self.new(players=2)
        last = self.solve(game["game"])
        self.assertEqual(last["winners"], [0])
        self.assertFalse(last["can_save"])
        status, result = self.call("score", {"game": game["game"], "name": "Jan"})
        self.assertEqual((status, result["error"]), (409, "not_finished"))

    def test_daily_board(self):
        one = self.ok("new", {"daily": True})
        two = self.ok("new", {"daily": True})
        self.assertEqual(one["pairs"], config.DAILY_PAIRS)
        deck_one = self.secret_state(one["game"])["deck"]
        deck_two = self.secret_state(two["game"])["deck"]
        self.assertEqual(sorted(c["t"] for c in deck_one), sorted(c["t"] for c in deck_two))
        self.assertNotEqual(deck_one, deck_two)           # zelfde bieren, andere plekken
        last = self.solve(one["game"])
        self.assertTrue(last["board"].startswith("dag-"))
        self.ok("score", {"game": one["game"], "name": "Dagspeler"})
        self.assertEqual(len(self.ok("scores", query="bord=" + last["board"])["scores"]), 1)

    def test_old_daily_boards_are_pruned(self):
        import spel_memory
        data = {"dag-1969-06-01": [], "dag-%s" % spel_memory.today(self.now): [], "bier-8": []}
        spel_memory.prune_boards(data, self.now)
        self.assertEqual(sorted(data), sorted(["dag-%s" % spel_memory.today(self.now), "bier-8"]))

    def test_label_mode_needs_real_files(self):
        beers = [dict(b, afbeelding="bier-%d.png" % i) for i, b in enumerate(FIXTURE["bieren"])]
        self.write_data({"bieren": beers})
        self.assertNotIn("etiket", self.ok("info")["modes"])
        for i in range(8):
            open(os.path.join(self.label_dir, "bier-%d.png" % i), "w").close()
        info = self.ok("info")
        self.assertEqual(info["pair_options"]["etiket"], [6, 8])
        game = self.ok("new", {"mode": "etiket", "pairs": 6})
        deck = self.secret_state(game["game"])["deck"]
        index = [i for i, c in enumerate(deck) if c["k"] == "etiket"][0]
        face = self.ok("flip", {"game": game["game"], "index": index, "seq": 0})["face"]
        self.assertEqual(face["kind"], "etiket")
        self.assertIn(face["img"], os.listdir(self.label_dir))

    def test_request_validation(self):
        self.assertEqual(self.call("nope")[0], 404)
        self.assertEqual(self.call("info", spel="bestaatniet")[0], 404)
        self.assertEqual(self.call("info", spel="../memory")[0], 404)
        self.assertEqual(self.call("flip", method="GET")[0], 405)
        self.assertEqual(self.call("info", method="DELETE")[0], 405)
        self.assertEqual(self.call("new", {"mode": "bier", "pairs": 6}, content_type="text/plain")[0], 415)
        self.assertEqual(self.call("new", raw=b"x" * 5000)[0], 413)
        for raw in (b"{", b"[1]", b"\xff\xfe", b"[" * 1500, b'{"a":' * 400):
            status, result = self.call("new", raw=raw)
            self.assertEqual((status, result["error"]), (400, "bad_json"), raw[:10])

    def test_rate_limit_only_on_new_and_score(self):
        config.RATE_LIMITS["new"] = 3
        for _ in range(3):
            self.new()
        status, result = self.call("new", {"mode": "spreuk", "pairs": 6})
        self.assertEqual((status, result["error"]), (429, "slow_down"))
        self.assertEqual(self.call("new", {"mode": "spreuk", "pairs": 6}, address="10.0.0.2")[0], 200)
        self.now += 61
        game = self.new()
        for seq in range(0, 400):                         # veel tikken: nooit geremd
            status, _ = self.call("state", {"game": game["game"]})
            self.assertEqual(status, 200)

    def test_health(self):
        health = self.ok("health", spel="")
        self.assertEqual((health["storage"], health["exclusive"]), (True, True))
        self.assertEqual((health["beers"], health["slogans"], health["labels"]), (24, 24, 0))
        self.assertIn("memory", [g["naam"] for g in health["games"]])
        with ThreadPoolExecutor(8) as pool:
            results = list(pool.map(lambda _: self.call("health", spel="")[1], range(16)))
        self.assertTrue(all(r["storage"] and r["exclusive"] for r in results))

    def test_health_survives_unwritable_storage(self):
        blocker = os.path.join(self.tmp, "bestand")
        open(blocker, "w").close()
        config.VAR_DIR = os.path.join(blocker, "var")     # kan nooit een map worden
        health = self.ok("health", spel="")
        self.assertFalse(health["storage"])
        status, result = self.call("info")
        self.assertEqual((status, result["error"]), (500, "storage"))

    def test_bom_in_data_file(self):
        with open(self.data_file, "w", encoding="utf-8-sig") as handle:
            json.dump(FIXTURE, handle)
        self.assertEqual(self.ok("info")["slogans"], 24)

    def test_broken_data_file(self):
        with open(self.data_file, "w") as handle:
            handle.write("{niet goed")
        info = self.ok("info")
        self.assertEqual((info["modes"], info["daily"]), ([], None))


class CgiTests(Base):
    def test_cgi_round_trip(self):
        status, health, proc = self.cgi("health", spel="")
        self.assertEqual(status, 200, proc.stderr)
        self.assertTrue(health["storage"])
        self.assertIn(b"Content-Type: application/json; charset=utf-8", proc.stdout)
        status, game, _ = self.cgi("new", {"mode": "bier", "pairs": 6})
        self.assertEqual(status, 200)
        status, flip, _ = self.cgi("flip", {"game": game["game"], "index": 1, "seq": 0})
        self.assertEqual((status, flip["turn"]), (200, 1))
        status, _, _ = self.cgi("flip", {"game": "x" * 30, "index": 1, "seq": 0})
        self.assertEqual(status, 404)

    def test_cgi_is_plain_ascii_with_unix_line_ends(self):
        from helpers import CGI
        with open(CGI, "rb") as handle:
            raw = handle.read()
        self.assertTrue(raw.startswith(b"#!/usr/bin/python3\n"))
        self.assertNotIn(b"\r", raw)
        raw.decode("ascii")
        self.assertTrue(os.access(CGI, os.X_OK))

    def test_parallel_flips_cannot_peek(self):
        """Tien verzoeken tegelijk met hetzelfde volgnummer voor tien kaarten:
        er mag maar een kaart zichtbaar worden."""
        status, game, _ = self.cgi("new", {"mode": "bier", "pairs": 6})
        for round_number in range(3):
            seq = round_number
            with ThreadPoolExecutor(10) as pool:
                results = list(pool.map(
                    lambda i: self.cgi("flip", {"game": game["game"], "index": i, "seq": seq}),
                    range(10)))
            faces = [r for s, r, _ in results if s == 200]
            self.assertEqual(len(faces), 1, [(s, r.get("error")) for s, r, _ in results])
            self.assertTrue(all(s == 409 for s, r, _ in results if s != 200))
            state = self.secret_state(game["game"])
            self.assertEqual(state["flips"], round_number + 1)


if __name__ == "__main__":
    unittest.main()
