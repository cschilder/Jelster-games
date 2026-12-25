# -*- coding: utf-8 -*-
"""Tests voor "Wat is sterker?" (hoger/lager met alcohol of bitterheid)."""
import json
import os
import random
import sys
import unittest
from concurrent.futures import ThreadPoolExecutor

# Zodat ook "python3 -m unittest tests/test_sterker.py" de hulpjes vindt.
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from helpers import Base, FIXTURE

import spel_sterker as st

# Alleen deze velden mogen in een antwoord staan zolang het spel loopt.
OPEN_KEYS = {"ok", "game", "mode", "seq", "streak", "total", "finished",
             "limit_ms", "ms_left", "a", "b", "right", "value"}


def card(name, value):
    return {"naam": name, "stijl": "Blond", "waarde": value}


class RulesTests(unittest.TestCase):
    """De spelregels zelf, zonder server eromheen."""

    def cards(self, mode="alcohol"):
        import bieren
        return st.usable_beers(bieren.from_raw(FIXTURE), mode)

    def test_only_beers_with_a_number(self):
        import bieren
        beers = bieren.from_raw({"bieren": [
            {"naam": "A", "alcohol": 5}, {"naam": "B", "ibu": 30}, {"naam": "C"},
            {"naam": "D", "alcohol": 0, "ibu": 0}]})
        self.assertEqual([c["naam"] for c in st.usable_beers(beers, "alcohol")], ["A", "D"])
        self.assertEqual([c["naam"] for c in st.usable_beers(beers, "ibu")], ["B", "D"])

    def test_playable(self):
        self.assertTrue(st.playable(self.cards()))
        self.assertFalse(st.playable(self.cards()[:st.MIN_BEERS - 1]))
        self.assertFalse(st.playable([card("B%d" % i, 5.0) for i in range(8)]))
        self.assertFalse(st.playable([]))

    def test_never_two_equal_values_and_every_beer_once(self):
        # Veel dubbele waarden: toch nooit twee gelijke tegenover elkaar.
        cards = [card("Bier %d" % i, [4.0, 5.0, 6.0][i % 3]) for i in range(12)]
        for seed in range(40):
            state = st.new_state(cards, "alcohol", random.Random(seed), 100.0)
            seen = [state["a"]["naam"]]
            now = 100.0
            while state["finished"] is None:
                a, b = state["a"], state["b"]
                self.assertNotEqual(a["waarde"], b["waarde"])
                seen.append(b["naam"])
                now += 2
                st.apply_answer(state, "hoger" if b["waarde"] > a["waarde"] else "lager", now)
            self.assertEqual(state["outcome"], "uit")
            self.assertEqual(len(seen), len(set(seen)))
            self.assertEqual(state["streak"], len(seen) - 1)

    def test_every_beer_gets_its_turn(self):
        # Wie alles goed heeft moet altijd even ver kunnen komen, anders hangt
        # de top van de ranglijst af van geluk bij het schudden.
        cards = [card("Bier %d" % i, [4.0, 5.0, 6.0][i % 3]) for i in range(12)]
        for seed in range(300):
            state = st.new_state(cards, "alcohol", random.Random(seed), 100.0)
            while state["finished"] is None:
                a, b = state["a"], state["b"]
                st.apply_answer(state, "hoger" if b["waarde"] > a["waarde"] else "lager", 101.0)
            self.assertEqual(state["streak"], len(cards) - 1, seed)
            self.assertEqual(state["rest"], [])

    def test_mostly_the_same_value_still_ends(self):
        # Kan niet elk bier aan bod komen, dan toch een spel dat netjes eindigt.
        cards = [card("Bier %d" % i, 5.0) for i in range(9)] + [card("Anders", 8.0)]
        for seed in range(50):
            state = st.new_state(cards, "alcohol", random.Random(seed), 100.0)
            self.assertNotEqual(state["a"]["waarde"], state["b"]["waarde"])
            steps = 0
            while state["finished"] is None:
                a, b = state["a"], state["b"]
                self.assertNotEqual(a["waarde"], b["waarde"])
                st.apply_answer(state, "hoger" if b["waarde"] > a["waarde"] else "lager", 101.0)
                steps += 1
            self.assertEqual((state["outcome"], steps), ("uit", 2))

    def test_wrong_answer_ends_the_game(self):
        state = st.new_state(self.cards(), "alcohol", random.Random(1), 100.0)
        state["finished"] = None
        wrong = "lager" if state["b"]["waarde"] > state["a"]["waarde"] else "hoger"
        st.apply_answer(state, wrong, 103.0)
        self.assertEqual((state["outcome"], state["streak"], state["finished"]), ("fout", 0, 103.0))
        self.assertEqual(state["ms"], 3000)
        self.assertFalse(st.is_plausible(state))

    def test_too_late_is_wrong_even_with_the_right_choice(self):
        for delay, outcome in ((st.LIMIT_SECONDS + 0.5, None), (st.LIMIT_SECONDS + 5, "tijd")):
            state = st.new_state(self.cards(), "alcohol", random.Random(2), 100.0)
            good = "hoger" if state["b"]["waarde"] > state["a"]["waarde"] else "lager"
            st.apply_answer(state, good, 100.0 + delay)
            self.assertEqual(state["outcome"], outcome)
            self.assertEqual(state["ms"], st.LIMIT_SECONDS * 1000)

    def test_public_state_has_no_value_of_b(self):
        state = st.new_state(self.cards(), "alcohol", random.Random(3), 100.0)
        state["finished"] = None
        public = st.public_state(state, 104.0)
        self.assertEqual(set(public["b"]), {"naam", "stijl"})
        self.assertEqual(public["ms_left"], 8000)
        self.assertEqual(st.public_state(state, 500.0)["ms_left"], 0)


class SterkerTests(Base):
    SPEL = "sterker"

    # -- hulpjes ------------------------------------------------------------

    def good(self, token):
        """Het goede antwoord volgens de geheime stand."""
        state = self.secret_state(token)
        return "hoger" if state["b"]["waarde"] > state["a"]["waarde"] else "lager"

    def bad(self, token):
        return "lager" if self.good(token) == "hoger" else "hoger"

    def assert_no_secret(self, token, response):
        """Het antwoord mag niets bevatten wat de speler nog niet mag weten."""
        state = self.secret_state(token)
        self.assertIsNone(state["finished"])
        text = json.dumps(response, ensure_ascii=False)
        self.assertLessEqual(set(response), OPEN_KEYS)
        self.assertEqual(set(response["b"]), {"naam", "stijl"})
        self.assertEqual(set(response["a"]), {"naam", "stijl", "waarde"})
        self.assertNotIn("rest", text)
        for beer in state["rest"]:
            self.assertNotIn(beer["naam"], text)
        # Het geheime getal mag nergens in het antwoord voorkomen.
        secret = state["b"]["waarde"]
        self.assertNotEqual(response["a"]["waarde"], secret)
        self.assertNotEqual(response.get("value"), secret)
        self.assertNotIn(json.dumps(secret), [json.dumps(response["a"]["waarde"]),
                                              json.dumps(response.get("value"))])

    # -- info en nieuw spel -------------------------------------------------

    def test_info(self):
        info = self.ok("info")
        self.assertEqual(info["modes"], ["alcohol", "ibu"])
        self.assertTrue(info["playable"])
        self.assertEqual(info["counts"], {"alcohol": 24, "ibu": 24})
        self.assertEqual(info["limit_ms"], 12000)

    def test_new_game_leaks_nothing(self):
        for mode in ("alcohol", "ibu"):
            game = self.ok("new", {"mode": mode})
            self.assert_no_secret(game["game"], game)
            state = self.secret_state(game["game"])
            self.assertEqual(game["a"], state["a"])
            self.assertEqual(game["b"]["naam"], state["b"]["naam"])
            self.assertEqual((game["seq"], game["streak"], game["finished"]), (0, 0, False))
            self.assertEqual(game["ms_left"], 12000)
            self.assertEqual(len(state["rest"]), 22)

    def test_default_mode_is_alcohol(self):
        self.assertEqual(self.ok("new", {})["mode"], "alcohol")

    def test_bad_new_requests(self):
        for mode in (None, "", "bier", 1, 1.5, True, ["alcohol"], {"a": 1}, "x" * 500, 10 ** 30):
            status, result = self.call("new", {"mode": mode})
            self.assertEqual((status, result["error"]), (400, "bad_mode"), mode)

    # -- antwoorden ---------------------------------------------------------

    def test_right_answer_moves_b_to_a(self):
        game = self.ok("new", {"mode": "alcohol"})
        token = game["game"]
        before = self.secret_state(token)
        self.now += 3
        result = self.ok("answer", {"game": token, "seq": 0, "choice": self.good(token)})
        self.assertTrue(result["right"])
        self.assertEqual(result["value"], before["b"]["waarde"])
        self.assertEqual(result["a"], before["b"])
        self.assertEqual((result["seq"], result["streak"], result["finished"]), (1, 1, False))
        self.assertEqual(result["ms_left"], 12000)
        self.assert_no_secret(token, result)

    def test_wrong_answer_reveals_and_ends(self):
        game = self.ok("new", {"mode": "ibu"})
        token = game["game"]
        before = self.secret_state(token)
        self.now += 3
        result = self.ok("answer", {"game": token, "seq": 0, "choice": self.bad(token)})
        self.assertFalse(result["right"])
        self.assertTrue(result["finished"])
        self.assertEqual(result["outcome"], "fout")
        self.assertEqual(result["value"], before["b"]["waarde"])
        self.assertEqual(result["b"], before["b"])
        self.assertEqual(result["streak"], 0)
        self.assertFalse(result["can_save"])
        self.assertNotIn("ms_left", result)
        # De bieren die nog zouden komen blijven ook nu geheim.
        text = json.dumps(result)
        for beer in before["rest"]:
            self.assertNotIn(beer["naam"], text)

    def test_resend_is_idempotent(self):
        game = self.ok("new", {"mode": "alcohol"})
        token = game["game"]
        self.now += 2
        move = {"game": token, "seq": 0, "choice": self.good(token)}
        first = self.ok("answer", move)
        again = self.ok("answer", move)
        self.assertEqual(first, again)
        state = self.secret_state(token)
        self.assertEqual((state["seq"], state["streak"], state["ms"]), (1, 1, 2000))
        # Ook de laatste (foute) zet mag herhaald worden.
        self.now += 2
        move = {"game": token, "seq": 1, "choice": self.bad(token)}
        first = self.ok("answer", move)
        again = self.ok("answer", move)
        self.assertEqual(first, again)
        self.assertEqual(self.secret_state(token)["seq"], 2)

    def test_resend_with_other_choice_is_refused(self):
        """Eerst gokken, het antwoord zien en dan snel het andere sturen: mag niet."""
        game = self.ok("new", {"mode": "alcohol"})
        token = game["game"]
        self.now += 2
        good, bad = self.good(token), self.bad(token)
        self.ok("answer", {"game": token, "seq": 0, "choice": bad})
        status, result = self.call("answer", {"game": token, "seq": 0, "choice": good})
        self.assertEqual((status, result["error"]), (409, "finished"))
        self.assertTrue(result["state"]["finished"])
        self.assertEqual(self.secret_state(token)["streak"], 0)

    def test_wrong_seq_gives_409_with_state(self):
        game = self.ok("new", {"mode": "alcohol"})
        token = game["game"]
        for seq in (1, 5, 10000):
            status, result = self.call("answer", {"game": token, "seq": seq, "choice": "hoger"})
            self.assertEqual((status, result["error"]), (409, "out_of_sync"), seq)
            self.assertEqual(result["state"]["seq"], 0)
            full = dict(result["state"], ok=True)
            self.assert_no_secret(token, full)
        self.assertEqual(self.secret_state(token)["seq"], 0)

    def test_garbage_gives_400_never_500(self):
        game = self.ok("new", {"mode": "alcohol"})
        token = game["game"]
        junk = [None, "", "hoger", "0", 0.0, 1.5, True, False, -1, 10 ** 30, -10 ** 30,
                [], [0], [[["x"]]], {}, {"seq": 0}, "x" * 300, float(10 ** 20)]
        for value in junk:
            status, result = self.call("answer", {"game": token, "seq": value, "choice": "hoger"})
            self.assertEqual(status, 400, (value, result))
            self.assertEqual(result["error"], "bad_seq")
        for value in junk:
            if value is None or value == "hoger":
                continue
            status, result = self.call("answer", {"game": token, "seq": 0, "choice": value})
            self.assertEqual(status, 400, (value, result))
            self.assertEqual(result["error"], "bad_choice")
        for value in junk + ["a" * 22, "../../etc/passwd"]:
            for action in ("answer", "state"):
                status, result = self.call(action, {"game": value, "seq": 0, "choice": "hoger"})
                self.assertIn(status, (400, 404), (action, value, result))
        for raw in (b"", b"[]", b"null", b"{", b'"x"', b"\xff\xfe", b"[" * 400):
            for action in ("new", "answer", "state"):
                status, result = self.call(action, raw=raw)
                self.assertEqual(status, 400, (action, raw, result))
        status, _ = self.call("answer", {})
        self.assertIn(status, (400, 404))
        # Na al die rommel is het spel onaangetast.
        state = self.secret_state(token)
        self.assertEqual((state["seq"], state["streak"], state["finished"]), (0, 0, None))

    def test_wrong_method(self):
        self.assertEqual(self.call("new", method="GET")[0], 405)
        self.assertEqual(self.call("answer", method="GET")[0], 405)
        self.assertEqual(self.call("nonsens", {})[0], 404)

    # -- tijd ----------------------------------------------------------------

    def test_time_limit_on_the_server(self):
        game = self.ok("new", {"mode": "alcohol"})
        token = game["game"]
        self.now += 20
        result = self.ok("answer", {"game": token, "seq": 0, "choice": self.good(token)})
        self.assertFalse(result["right"])
        self.assertEqual((result["finished"], result["outcome"]), (True, "tijd"))

    def test_client_timeout(self):
        game = self.ok("new", {"mode": "alcohol"})
        token = game["game"]
        self.now += 12
        result = self.ok("answer", {"game": token, "seq": 0, "choice": None})
        self.assertEqual((result["right"], result["outcome"]), (False, "tijd"))
        self.assertEqual(result, self.ok("answer", {"game": token, "seq": 0, "choice": None}))

    def test_reload_does_not_reset_the_clock(self):
        game = self.ok("new", {"mode": "alcohol"})
        token = game["game"]
        self.now += 5
        state = self.ok("state", {"game": token})
        self.assertEqual(state["ms_left"], 7000)
        self.assert_no_secret(token, dict(state, game=token))
        self.now += 5
        self.assertEqual(self.ok("state", {"game": token})["ms_left"], 2000)
        # Lang weggeweest: het spel is uit, ook al stuurde de browser niets.
        self.now += 30
        state = self.ok("state", {"game": token})
        self.assertEqual((state["finished"], state["outcome"]), (True, "tijd"))
        self.assertFalse(state["can_save"])
        status, result = self.call("answer", {"game": token, "seq": 0, "choice": self.good(token)})
        self.assertEqual((status, result["error"]), (409, "finished"))
        # De browser die zelf de tijd-op meldt krijgt gewoon de uitslag.
        self.assertTrue(self.ok("answer", {"game": token, "seq": 0, "choice": None})["finished"])

    def test_unknown_games(self):
        for token in ("x" * 30, "", None, 5):
            status, result = self.call("state", {"game": token})
            self.assertEqual((status, result["error"]), (404, "unknown_game"), token)
        other = self.ok("new", {"mode": "bier", "pairs": 6}, spel="memory")
        status, result = self.call("state", {"game": other["game"]})
        self.assertEqual((status, result["error"]), (404, "unknown_game"))

    def test_token_of_another_game_is_refused_everywhere(self):
        other = self.ok("new", {}, spel="quiz")["game"]
        for action in ("answer", "state", "score"):
            status, result = self.call(action, {"game": other, "seq": 0, "choice": "hoger", "name": "Jan"})
            self.assertEqual((status, result["error"]), (404, "unknown_game"), action)

    def test_409_and_old_resend_reveal_nothing_new(self):
        token = self.ok("new", {})["game"]
        self.now += 2
        first = self.ok("answer", {"game": token, "seq": 0, "choice": self.good(token)})
        for seq in (0, 2, 5):
            for choice in ("hoger", "lager", None):
                status, result = self.call("answer", {"game": token, "seq": seq, "choice": choice})
                if status == 200:       # het herhaalde eerste antwoord
                    self.assertEqual((seq, result["value"]), (0, first["value"]))
                    self.assert_no_secret(token, result)
                else:
                    self.assertEqual(status, 409)
                    self.assert_no_secret(token, result["state"])
        self.assertEqual(self.secret_state(token)["seq"], 1)

    # -- een heel spel en de ranglijst ---------------------------------------

    def play(self, mode="alcohol", right=None, seconds=2, check=True):
        """Speel ``right`` antwoorden goed (None = alles) en dan een fout."""
        game = self.ok("new", {"mode": mode})
        token = game["game"]
        result = game
        count = 0
        while not result["finished"]:
            self.now += seconds
            wrong = right is not None and count == right
            choice = self.bad(token) if wrong else self.good(token)
            result = self.ok("answer", {"game": token, "seq": result["seq"], "choice": choice})
            self.assertEqual(result["right"], not wrong)
            count += 1
            if check and not result["finished"]:
                self.assert_no_secret(token, result)
        return token, result

    def test_full_game_to_the_end_and_score(self):
        token, result = self.play("alcohol")
        # De proefbieren hebben allemaal een andere waarde: alle 24 komen langs.
        self.assertEqual((result["outcome"], result["streak"], result["seq"]), ("uit", 23, 23))
        self.assertIsNone(result["b"])
        self.assertEqual(result["ms"], 23 * 2000)
        self.assertEqual((result["board"], result["rank"], result["can_save"]), ("alcohol", 1, True))
        state = self.secret_state(token)
        self.assertEqual(state["rest"], [])
        saved = self.ok("score", {"game": token, "name": "Hop Henk"})
        self.assertEqual(saved["rank"], 1)
        self.assertEqual(saved["scores"][0]["streak"], 23)
        self.assertEqual(saved["scores"][0]["ms"], 46000)
        self.assertEqual(self.call("score", {"game": token, "name": "Nog eens"})[0], 409)
        board = self.ok("scores", query="bord=alcohol")
        self.assertEqual([(r["name"], r["streak"]) for r in board["scores"]], [("Hop Henk", 23)])
        self.assertEqual(self.ok("scores", query="bord=ibu")["scores"], [])
        self.assertEqual(self.call("scores", query="bord=bier-8")[0], 400)
        # Na herladen: de uitslag staat er nog en is ingestuurd.
        state = self.ok("state", {"game": token})
        self.assertTrue(state["finished"] and state["score_saved"])
        self.assertFalse(state["can_save"])

    def test_leaderboard_order(self):
        token_a, _ = self.play("ibu", right=3, seconds=4)
        token_b, _ = self.play("ibu", right=5, seconds=4)
        token_c, result_c = self.play("ibu", right=5, seconds=2)
        self.assertEqual(result_c["outcome"], "fout")
        self.ok("score", {"game": token_a, "name": "Drie"})
        self.ok("score", {"game": token_b, "name": "Vijf traag"})
        self.assertEqual(self.ok("state", {"game": token_c})["rank"], 1)
        self.ok("score", {"game": token_c, "name": "Vijf snel"})
        board = self.ok("scores", query="bord=ibu")
        self.assertEqual([r["name"] for r in board["scores"]], ["Vijf snel", "Vijf traag", "Drie"])
        self.assertEqual(self.ok("scores", query="bord=alcohol")["scores"], [])

    def test_score_before_the_end_is_refused(self):
        game = self.ok("new", {"mode": "alcohol"})
        self.assertEqual(self.call("score", {"game": game["game"], "name": "Vroeg"})[0], 409)

    def test_too_fast_is_not_eligible(self):
        token, result = self.play("alcohol", right=6, seconds=0.2)
        self.assertEqual(result["streak"], 6)
        self.assertFalse(result["can_save"])
        status, answer = self.call("score", {"game": token, "name": "Robot"})
        self.assertEqual((status, answer["error"]), (422, "implausible"))
        self.assertEqual(self.ok("scores", query="bord=alcohol")["scores"], [])

    def test_streak_zero_is_not_eligible(self):
        token, result = self.play("alcohol", right=0, seconds=3)
        self.assertEqual(result["streak"], 0)
        self.assertFalse(result["can_save"])
        self.assertEqual(self.call("score", {"game": token, "name": "Nul"})[0], 422)

    # -- te weinig bieren ----------------------------------------------------

    def check_unplayable(self):
        info = self.ok("info")
        self.assertEqual(info["modes"], [])
        self.assertFalse(info["playable"])
        self.assertIn("kan nu niet gespeeld", info["message"])
        for mode in ("alcohol", "ibu"):
            status, result = self.call("new", {"mode": mode})
            self.assertEqual((status, result["error"]), (400, "no_beers"))

    def test_empty_beer_data(self):
        self.write_data({"bieren": []})
        self.check_unplayable()

    def test_broken_beer_data(self):
        with open(self.data_file, "w", encoding="utf-8") as handle:
            handle.write("{ dit is geen json")
        self.check_unplayable()

    def test_too_few_beers(self):
        self.write_data({"bieren": FIXTURE["bieren"][:3]})
        self.check_unplayable()

    def test_all_the_same_value(self):
        self.write_data({"bieren": [{"naam": "Bier %d" % i, "alcohol": 5.0, "ibu": 20}
                                    for i in range(8)]})
        self.check_unplayable()

    def test_only_one_mode_possible(self):
        beers = [dict(b) for b in FIXTURE["bieren"][:8]]
        for beer in beers:
            del beer["ibu"]
        self.write_data({"bieren": beers})
        info = self.ok("info")
        self.assertEqual(info["modes"], ["alcohol"])
        self.assertEqual(info["counts"], {"alcohol": 8, "ibu": 0})
        self.assertEqual(self.call("new", {"mode": "ibu"})[0], 400)
        self.assertEqual(self.ok("new", {"mode": "alcohol"})["total"], 8)

    # -- tegelijk ------------------------------------------------------------

    def test_parallel_answers_count_once(self):
        """Tien keer hetzelfde volgnummer tegelijk, vijf keer "hoger" en vijf
        keer "lager": precies een antwoord wordt verwerkt. Wie verliest krijgt
        409 of (zelfde keuze als de winnaar) hetzelfde antwoord terug."""
        status, game, proc = self.cgi("new", {"mode": "alcohol"})
        self.assertEqual(status, 200, proc.stderr)
        token = game["game"]
        choices = ["hoger", "lager"] * 5
        with ThreadPoolExecutor(10) as pool:
            results = list(pool.map(
                lambda c: self.cgi("answer", {"game": token, "seq": 0, "choice": c}), choices))
        for status, result, proc in results:
            self.assertIn(status, (200, 409), proc.stderr)
        state = self.secret_state(token)
        self.assertEqual(state["seq"], 1)
        winner = state["last"]["choice"]
        accepted = [(c, r) for c, (s, r, _) in zip(choices, results) if s == 200]
        self.assertGreaterEqual(len(accepted), 1)
        # Alleen de keuze die echt verwerkt is krijgt een antwoord (met de waarde).
        self.assertEqual(set(c for c, _ in accepted), {winner})
        self.assertEqual(len(set(json.dumps(dict(r, ms_left=0), sort_keys=True) for _, r in accepted)), 1)
        for choice, (status, result, _) in zip(choices, results):
            if choice != winner:
                self.assertEqual(status, 409)
        self.assertEqual(state["streak"], 1 if state["last"]["right"] else 0)

    def test_parallel_identical_answers_count_once(self):
        """Tien keer precies hetzelfde verzoek tegelijk: een keer geteld."""
        status, game, _ = self.cgi("new", {"mode": "ibu"})
        token = game["game"]
        move = {"game": token, "seq": 0, "choice": self.good(token)}
        with ThreadPoolExecutor(10) as pool:
            results = list(pool.map(lambda i: self.cgi("answer", move), range(10)))
        self.assertTrue(all(s in (200, 409) for s, _, _ in results))
        self.assertGreaterEqual(sum(1 for s, _, _ in results if s == 200), 1)
        state = self.secret_state(token)
        self.assertEqual((state["seq"], state["streak"]), (1, 1))

    def test_cgi_round_trip(self):
        status, info, proc = self.cgi("info")
        self.assertEqual(status, 200, proc.stderr)
        self.assertTrue(info["playable"])
        status, game, _ = self.cgi("new", {"mode": "ibu"})
        self.assertEqual(status, 200)
        status, state, _ = self.cgi("state", {"game": game["game"]})
        self.assertEqual((status, state["a"]), (200, game["a"]))
        status, result, _ = self.cgi("answer", {"game": game["game"], "seq": 0, "choice": "x"})
        self.assertEqual(status, 400)


class BrowserCodeTests(unittest.TestCase):
    """Een paar dingen in sterker.js die eerder mis gingen."""

    def source(self):
        path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "site", "static", "js", "sterker.js")
        with open(path, "r", encoding="utf-8") as handle:
            return handle.read()

    def test_held_key_does_not_answer_the_next_beer(self):
        self.assertIn("event.repeat", self.source())

    def test_timer_subtracts_the_reveal_time(self):
        # De server telt door terwijl het antwoord in beeld staat.
        self.assertIn("data.ms_left - (JG.now() - shown)", self.source())


if __name__ == "__main__":
    unittest.main()
