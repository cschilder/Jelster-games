# -*- coding: utf-8 -*-
"""Tests voor het memoryspel.  Draaien met:  python3 -m unittest discover -s tests -v

De tests gebruiken verzonnen spreuken en een tijdelijke map, zodat de echte
gegevens en highscores nooit geraakt worden.
"""
import json
import os
import random
import shutil
import subprocess
import sys
import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor

HERE = os.path.dirname(os.path.abspath(__file__))
SITE = os.path.join(os.path.dirname(HERE), "site")
APP = os.path.join(SITE, "_app")
CGI = os.path.join(SITE, "api", "memory.cgi")
sys.path.insert(0, APP)

import config  # noqa: E402
import memory_game as mg  # noqa: E402
import webapi  # noqa: E402
from storage import Store  # noqa: E402

FIXTURE = {"bieren": [{"naam": "Testbier %02d" % i, "spreuk": "Testspreuk nummer %02d" % i}
                      for i in range(1, 21)]}


class Base(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp(prefix="jelster-test-")
        self.data_file = os.path.join(self.tmp, "spreuken.json")
        with open(self.data_file, "w", encoding="utf-8") as handle:
            json.dump(FIXTURE, handle)
        self.var_dir = os.path.join(self.tmp, "var")
        self._old = (config.DATA_FILE, config.VAR_DIR, dict(config.RATE_LIMITS))
        config.DATA_FILE = self.data_file
        config.VAR_DIR = self.var_dir
        self.now = 1000000.0

    def tearDown(self):
        config.DATA_FILE, config.VAR_DIR, limits = self._old
        config.RATE_LIMITS.clear()
        config.RATE_LIMITS.update(limits)
        shutil.rmtree(self.tmp, ignore_errors=True)

    # -- hulpjes ----------------------------------------------------------

    def call(self, action, data=None, query="", method=None, address="10.0.0.1",
             content_type="application/json"):
        method = method or ("POST" if data is not None else "GET")
        body = json.dumps(data).encode("utf-8") if data is not None else b""
        qs = "action=" + action + ("&" + query if query else "")
        status, headers, payload = webapi.handle(method, qs, body, content_type, address, self.now)
        return status, json.loads(payload.decode("utf-8"))

    def new(self, mode="spreuk", pairs=6):
        status, data = self.call("new", {"mode": mode, "pairs": pairs})
        self.assertEqual(status, 200, data)
        return data

    def deck_of(self, token):
        """Kijk stiekem op de server wat er ligt (dat kan alleen in een test)."""
        store = Store(self.var_dir)
        with open(store.game_path(token), encoding="utf-8") as handle:
            return json.load(handle)["deck"]

    def solve(self, token, step=2.0):
        """Speel een spel foutloos uit en geef het laatste antwoord terug."""
        deck = self.deck_of(token)
        by_pair = {}
        for index, card in enumerate(deck):
            by_pair.setdefault(card["p"], []).append(index)
        seq = 0
        last = None
        for a, b in by_pair.values():
            for index in (a, b):
                self.now += step
                status, last = self.call("flip", {"game": token, "index": index, "seq": seq})
                self.assertEqual(status, 200, last)
                seq += 1
        return last


class LogicTests(unittest.TestCase):
    def entries(self, n=10):
        return mg.usable_entries({"bieren": FIXTURE["bieren"][:n]})

    def test_usable_entries_filters(self):
        raw = {"bieren": [
            {"naam": "A", "spreuk": "Een"},
            {"naam": "B", "spreuk": ""},
            {"naam": "", "spreuk": "Twee"},
            {"naam": "C", "spreuk": "een"},            # dubbele spreuk
            {"naam": "a", "spreuk": "Drie"},           # dubbele naam
            {"naam": "D", "spreuk": "Vier", "actief": False},
            {"naam": "E", "spreuk": "  veel   spaties  "},
            {"naam": "F", "spreuk": "E"},              # spreuk == naam van ander bier
            {"naam": "G", "spreuk": "g"},              # spreuk == eigen naam
            "geen dict",
        ]}
        got = mg.usable_entries(raw)
        self.assertEqual([e["naam"] for e in got], ["A", "E"])
        self.assertEqual(got[1]["spreuk"], "veel spaties")
        self.assertEqual(mg.usable_entries(None), [])
        self.assertEqual(mg.usable_entries({"bieren": "x"}), [])

    def test_new_game_shapes(self):
        for mode in ("spreuk", "bier"):
            state = mg.new_game(self.entries(), mode, 6, random.Random(1), 5.0)
            self.assertEqual(len(state["deck"]), 12)
            pairs = sorted(c["p"] for c in state["deck"])
            self.assertEqual(pairs, sorted(list(range(6)) * 2))
            kinds = sorted(c["k"] for c in state["deck"])
            if mode == "bier":
                self.assertEqual(kinds.count("bier"), 6)
            else:
                self.assertEqual(kinds.count("spreuk"), 12)

    def test_new_game_rejects_bad_input(self):
        for mode, pairs in (("x", 6), ("spreuk", 1), ("spreuk", 99), ("spreuk", "6"), ("spreuk", True)):
            with self.assertRaises(mg.GameError):
                mg.new_game(self.entries(), mode, pairs, random.Random(1), 0)

    def test_turns_and_counting(self):
        state = mg.new_game(self.entries(), "spreuk", 6, random.Random(2), 0)
        deck = state["deck"]
        a = 0
        partner = [i for i, c in enumerate(deck) if c["p"] == deck[a]["p"] and i != a][0]
        other = [i for i, c in enumerate(deck) if c["p"] != deck[a]["p"]][0]

        r1 = mg.flip(state, a, 0, 10.0)
        self.assertEqual((r1["turn"], r1["moves"], r1["seq"]), (1, 0, 1))
        self.assertNotIn("match", r1)
        r2 = mg.flip(state, other, 1, 11.0)
        self.assertEqual((r2["turn"], r2["match"], r2["moves"], r2["first"]), (2, False, 1, a))
        self.assertIsNone(state["open"])
        self.assertFalse(any(state["matched"]))

        mg.flip(state, a, 2, 12.0)
        r4 = mg.flip(state, partner, 3, 13.0)
        self.assertTrue(r4["match"])
        self.assertEqual(r4["found"], 1)
        self.assertEqual(state["moves"], 2)
        with self.assertRaises(mg.GameError) as ctx:
            mg.flip(state, a, 4, 14.0)
        self.assertEqual(ctx.exception.code, "already_matched")

    def test_replay_and_sync(self):
        state = mg.new_game(self.entries(), "spreuk", 6, random.Random(3), 0)
        first = mg.flip(state, 0, 0, 1.0)
        again = mg.flip(state, 0, 0, 2.0)           # zelfde verzoek opnieuw
        self.assertTrue(again["replay"])
        self.assertEqual(again["face"], first["face"])
        self.assertEqual(state["flips"], 1)          # niet dubbel geteld
        with self.assertRaises(mg.GameError) as ctx:
            mg.flip(state, 1, 0, 3.0)                # verouderd volgnummer, andere kaart
        self.assertEqual(ctx.exception.code, "out_of_sync")
        with self.assertRaises(mg.GameError) as ctx:
            mg.flip(state, 0, 1, 3.0)                # dezelfde kaart als tweede
        self.assertEqual(ctx.exception.code, "same_card")
        for bad in (-1, 12, 1.5, "1", None, True):
            with self.assertRaises(mg.GameError):
                mg.flip(state, bad, 1, 3.0)
        self.assertEqual(state["flips"], 1)

    def test_face_never_contains_pair_number(self):
        state = mg.new_game(self.entries(), "bier", 6, random.Random(4), 0)
        for index in range(12):
            self.assertEqual(sorted(mg.face(state, index)), ["kind", "text"])

    def test_scores_order(self):
        scores = []
        self.assertEqual(mg.insert_score(scores, {"name": "a", "moves": 10, "ms": 5000, "at": 1}, 3), 1)
        self.assertEqual(mg.insert_score(scores, {"name": "b", "moves": 8, "ms": 9000, "at": 2}, 3), 1)
        self.assertEqual(mg.insert_score(scores, {"name": "c", "moves": 10, "ms": 4000, "at": 3}, 3), 2)
        self.assertIsNone(mg.insert_score(scores, {"name": "d", "moves": 11, "ms": 1, "at": 4}, 3))
        self.assertEqual([s["name"] for s in scores], ["b", "c", "a"])
        self.assertEqual(mg.rank_for(scores, 9, 1), 2)
        self.assertEqual(mg.rank_for(scores, 10, 5000), 4)

    def test_clean_name(self):
        self.assertEqual(mg.clean_name("  Jelle   P. ", 20), "Jelle P.")
        self.assertEqual(mg.clean_name("<script>alert(1)</script>", 40), "scriptalert(1)/script")
        self.assertEqual(mg.clean_name("a\x00b\u202ec\nd", 20), "abc d")
        self.assertEqual(mg.clean_name("x" * 50, 20), "x" * 20)
        self.assertEqual(mg.clean_name(None, 20), "")
        self.assertEqual(mg.clean_name("   ", 20), "")


class ApiTests(Base):
    def test_info(self):
        status, data = self.call("info")
        self.assertEqual(status, 200)
        self.assertEqual(data["pair_options"], [6, 8, 10, 12, 15, 18])
        self.assertEqual(data["slogans"], 20)

    def test_info_with_few_slogans(self):
        with open(self.data_file, "w", encoding="utf-8") as handle:
            json.dump({"bieren": FIXTURE["bieren"][:9]}, handle)
        status, data = self.call("info")
        self.assertEqual(data["pair_options"], [6, 8])
        status, data = self.call("new", {"mode": "spreuk", "pairs": 10})
        self.assertEqual((status, data["error"]), (400, "bad_pairs"))

    def test_missing_data_file(self):
        os.remove(self.data_file)
        status, data = self.call("info")
        self.assertEqual((status, data["pair_options"]), (200, []))

    def test_new_game_reveals_nothing(self):
        data = self.new("bier", 8)
        self.assertEqual(data["cards"], 16)
        self.assertEqual(data["visible"], [])
        text = json.dumps(data)
        self.assertNotIn("Testspreuk", text)
        self.assertNotIn("Testbier", text)
        self.assertNotIn("deck", text)

    def test_flip_shows_only_that_card(self):
        game = self.new("bier", 6)
        deck = self.deck_of(game["game"])
        status, data = self.call("flip", {"game": game["game"], "index": 3, "seq": 0})
        self.assertEqual(status, 200)
        self.assertEqual(data["face"], {"kind": deck[3]["k"], "text": deck[3]["t"]})
        raw = json.dumps(data, ensure_ascii=False)
        for index, card in enumerate(deck):
            if card["t"] != deck[3]["t"]:
                self.assertNotIn(card["t"], raw)
        self.assertNotIn('"p"', raw)

    def test_state_only_shows_open_and_found_cards(self):
        game = self.new("spreuk", 6)
        token = game["game"]
        deck = self.deck_of(token)
        a = 0
        partner = [i for i, c in enumerate(deck) if c["p"] == deck[a]["p"] and i != a][0]
        others = [i for i, c in enumerate(deck) if c["p"] != deck[a]["p"]]
        self.call("flip", {"game": token, "index": a, "seq": 0})
        self.call("flip", {"game": token, "index": partner, "seq": 1})
        self.call("flip", {"game": token, "index": others[0], "seq": 2})
        status, state = self.call("state", {"game": token})
        self.assertEqual(status, 200)
        self.assertEqual(sorted(v["index"] for v in state["visible"]), sorted([a, partner, others[0]]))
        self.assertEqual((state["seq"], state["moves"], state["found"]), (3, 1, 1))
        # Een mislukte beurt laat niets open liggen.
        wrong = [i for i in others[1:] if deck[i]["p"] != deck[others[0]]["p"]][0]
        self.call("flip", {"game": token, "index": wrong, "seq": 3})
        status, state = self.call("state", {"game": token})
        self.assertEqual(sorted(v["index"] for v in state["visible"]), sorted([a, partner]))

    def test_out_of_sync_returns_state(self):
        game = self.new()
        token = game["game"]
        self.call("flip", {"game": token, "index": 0, "seq": 0})
        status, data = self.call("flip", {"game": token, "index": 5, "seq": 0})
        self.assertEqual((status, data["error"]), (409, "out_of_sync"))
        self.assertEqual(data["state"]["seq"], 1)
        self.assertEqual([v["index"] for v in data["state"]["visible"]], [0])

    def test_unknown_and_malformed_game(self):
        for token in ("x" * 32, "../../etc/passwd", "", None, 5, "a" * 500, "é" * 20):
            status, data = self.call("flip", {"game": token, "index": 0, "seq": 0})
            self.assertEqual((status, data["error"]), (404, "unknown_game"), token)
        status, data = self.call("state", {"game": "y" * 32})
        self.assertEqual(status, 404)

    def test_request_validation(self):
        status, data = self.call("flip", {"game": "x"}, method="GET")
        self.assertEqual(status, 405)
        status, data = self.call("new", {"mode": "spreuk", "pairs": 6}, content_type="text/plain")
        self.assertEqual(status, 415)
        status, _, payload = webapi.handle("POST", "action=new", b"{nope", "application/json", "1.1.1.1")
        self.assertEqual(status, 400)
        status, _, payload = webapi.handle("POST", "action=new", b"[1]", "application/json", "1.1.1.1")
        self.assertEqual(status, 400)
        big = b'{"a":"' + b"x" * 5000 + b'"}'
        status, _, payload = webapi.handle("POST", "action=new", big, "application/json", "1.1.1.1")
        self.assertEqual(status, 413)
        status, data = self.call("bestaatniet")
        self.assertEqual(status, 404)
        status, data = self.call("new", {"mode": "nope", "pairs": 6})
        self.assertEqual(status, 400)
        status, data = self.call("new", {"mode": "spreuk", "pairs": 7})
        self.assertEqual(status, 400)

    def test_full_game_and_score(self):
        game = self.new("spreuk", 6)
        token = game["game"]
        last = self.solve(token)
        self.assertTrue(last["finished"])
        self.assertEqual(last["moves"], 6)
        self.assertEqual(last["elapsed_ms"], 22000)   # 11 stappen van 2 s, klok van de server
        self.assertEqual(last["rank"], 1)
        self.assertTrue(last["can_save"])

        status, data = self.call("flip", {"game": token, "index": 0, "seq": 12})
        self.assertEqual((status, data["error"]), (409, "game_over"))

        status, saved = self.call("score", {"game": token, "name": "  <b>Jelle</b> "})
        self.assertEqual(status, 200, saved)
        self.assertEqual(saved["rank"], 1)
        self.assertEqual(saved["scores"][0], {"name": "bJelle/b", "moves": 6, "ms": 22000,
                                              "at": saved["scores"][0]["at"]})
        status, data = self.call("score", {"game": token, "name": "Nog eens"})
        self.assertEqual((status, data["error"]), (409, "already_saved"))

        status, board = self.call("scores", query="mode=spreuk&pairs=6")
        self.assertEqual(len(board["scores"]), 1)
        status, board = self.call("scores", query="mode=bier&pairs=6")
        self.assertEqual(board["scores"], [])
        status, board = self.call("scores", query="mode=spreuk&pairs=abc")
        self.assertEqual(status, 400)

        status, state = self.call("state", {"game": token})
        self.assertTrue(state["finished"])
        self.assertTrue(state["score_saved"])
        self.assertFalse(state["can_save"])

    def test_score_rules(self):
        game = self.new()
        status, data = self.call("score", {"game": game["game"], "name": "Vroeg"})
        self.assertEqual((status, data["error"]), (409, "not_finished"))
        last = self.solve(game["game"])
        status, data = self.call("score", {"game": game["game"], "name": "\x00\x01"})
        self.assertEqual((status, data["error"]), (400, "bad_name"))

        robot = self.new()
        last = self.solve(robot["game"], step=0.01)     # 100 kaarten per seconde
        self.assertFalse(last["can_save"])
        status, data = self.call("score", {"game": robot["game"], "name": "Robot"})
        self.assertEqual((status, data["error"]), (422, "implausible"))

    def test_scores_are_sorted_and_trimmed(self):
        for step in (5.0, 2.0, 9.0):
            game = self.new()
            self.solve(game["game"], step=step)
            self.call("score", {"game": game["game"], "name": "stap %d" % step})
        status, board = self.call("scores", query="mode=spreuk&pairs=6")
        self.assertEqual([s["name"] for s in board["scores"]], ["stap 2", "stap 5", "stap 9"])

    def test_rate_limit(self):
        config.RATE_LIMITS["new"] = 3
        for _ in range(3):
            self.new()
        status, data = self.call("new", {"mode": "spreuk", "pairs": 6})
        self.assertEqual((status, data["error"]), (429, "slow_down"))
        status, data = self.call("new", {"mode": "spreuk", "pairs": 6}, address="10.0.0.2")
        self.assertEqual(status, 200)                    # andere bezoeker heeft er geen last van
        self.now += config.RATE_WINDOW_SECONDS
        self.assertEqual(self.call("new", {"mode": "spreuk", "pairs": 6})[0], 200)

    def test_storage_layout_is_private(self):
        game = self.new()
        names = os.listdir(self.var_dir)
        self.assertIn(".htaccess", names)
        self.assertIn("index.html", names)
        secret = [n for n in names if n.startswith("s-")]
        self.assertEqual(len(secret), 1)
        self.assertEqual(len(secret[0]), 34)
        games = os.listdir(os.path.join(self.var_dir, secret[0], "games"))
        self.assertTrue(all(game["game"] not in name for name in games))
        # Geen IP-adres op schijf.
        for folder, _, files in os.walk(self.var_dir):
            for name in files:
                with open(os.path.join(folder, name), errors="replace") as handle:
                    self.assertNotIn("10.0.0.1", handle.read())

    def test_cleanup_removes_old_games(self):
        game = self.new()
        store = Store(self.var_dir)
        path = store.game_path(game["game"])
        self.assertTrue(os.path.exists(path))
        removed = store.cleanup(config.GAME_TTL_SECONDS, now=os.path.getmtime(path) + config.GAME_TTL_SECONDS + 5)
        self.assertGreaterEqual(removed, 1)
        self.assertFalse(os.path.exists(path))
        self.assertFalse(os.path.exists(path + ".lock"))
        self.assertEqual(self.call("state", {"game": game["game"]})[0], 404)

    def test_unwritable_storage_gives_clear_error(self):
        blocker = os.path.join(self.tmp, "bestand")
        with open(blocker, "w") as handle:
            handle.write("x")
        config.VAR_DIR = os.path.join(blocker, "var")
        status, data = self.call("info")
        self.assertEqual((status, data["error"]), (500, "storage"))


class CgiTests(Base):
    """Start het echte CGI-bestand, precies zoals de webserver dat doet."""

    def cgi(self, action, data=None, method=None, query=""):
        body = json.dumps(data).encode("utf-8") if data is not None else b""
        env = dict(os.environ)
        env.update({
            "REQUEST_METHOD": method or ("POST" if data is not None else "GET"),
            "QUERY_STRING": "action=" + action + ("&" + query if query else ""),
            "CONTENT_TYPE": "application/json",
            "CONTENT_LENGTH": str(len(body)),
            "REMOTE_ADDR": "10.9.9.9",
            "JELSTER_VAR_DIR": self.var_dir,
            "JELSTER_TEST_DATA_FILE": self.data_file,
            "PYTHONPATH": HERE,          # laadt tests/config_local.py
        })
        proc = subprocess.run([sys.executable, CGI], input=body, env=env,
                              stdout=subprocess.PIPE, stderr=subprocess.PIPE)
        self.assertEqual(proc.returncode, 0, proc.stderr.decode())
        head, _, payload = proc.stdout.partition(b"\r\n\r\n")
        lines = head.decode("ascii").split("\r\n")
        self.assertTrue(lines[0].startswith("Status: "), lines)
        headers = dict(line.split(": ", 1) for line in lines[1:])
        return int(lines[0].split()[1]), headers, json.loads(payload.decode("utf-8")) if payload else None

    def test_cgi_round_trip(self):
        status, headers, data = self.cgi("health")
        self.assertEqual(status, 200)
        self.assertEqual(headers["Content-Type"], "application/json; charset=utf-8")
        self.assertEqual(headers["Cache-Control"], "no-store")
        self.assertEqual(data["slogans"], 20)

        status, headers, game = self.cgi("new", {"mode": "bier", "pairs": 6})
        self.assertEqual(status, 200)
        status, headers, flip = self.cgi("flip", {"game": game["game"], "index": 0, "seq": 0})
        self.assertEqual((status, flip["turn"]), (200, 1))
        status, headers, data = self.cgi("flip", {"game": "nope" * 8, "index": 0, "seq": 0})
        self.assertEqual(status, 404)
        status, headers, data = self.cgi("info", method="HEAD")
        self.assertEqual((status, data), (200, None))

    def test_parallel_flips_cannot_peek(self):
        """Tien verzoeken tegelijk voor tien verschillende kaarten: er mag er
        maar één lukken. Anders zou je met snelle parallelle klikken gratis
        kaarten kunnen bekijken."""
        status, headers, game = self.cgi("new", {"mode": "spreuk", "pairs": 6})
        token = game["game"]
        with ThreadPoolExecutor(max_workers=10) as pool:
            results = list(pool.map(
                lambda i: self.cgi("flip", {"game": token, "index": i, "seq": 0}), range(10)))
        ok = [r for r in results if r[0] == 200]
        conflicts = [r for r in results if r[0] == 409]
        self.assertEqual(len(ok), 1, [r[0] for r in results])
        self.assertEqual(len(conflicts), 9)
        for _, _, data in conflicts:
            self.assertEqual(len(data["state"]["visible"]), 1)
            self.assertNotIn("face", data)
        status, headers, state = self.cgi("state", {"game": token})
        self.assertEqual((state["seq"], len(state["visible"])), (1, 1))


if __name__ == "__main__":
    unittest.main()
