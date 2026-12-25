# -*- coding: utf-8 -*-
"""Tests voor "Raad het bier".

Draaien met:  python3 -m unittest tests/test_raad.py
"""
import json
import os
import random
import sys
import unittest
from concurrent.futures import ThreadPoolExecutor

# Zorg dat "helpers" gevonden wordt, hoe de tests ook gestart worden.
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from helpers import Base, FIXTURE

import bieren  # noqa: E402
import raad_game as rg  # noqa: E402

BEERS = bieren.from_raw(FIXTURE)
# De velden die een antwoord mag hebben (zie raad_game.public_state).
PUBLIC_KEYS = set(["round", "rounds", "seq", "phase", "points", "total", "hints", "wrong", "more_hints",
                   "can_hint", "history", "ms", "hint_cost", "wrong_cost", "game", "event",
                   "board", "rank", "can_save", "top", "score_saved", "eligible"])
ROMMEL = [None, "", "abc", 1.5, True, False, -1, 10 ** 30, [[1, [2]]], {"a": 1}, "9" * 500]


class HintTests(unittest.TestCase):
    """De hints en de regels, zonder server eromheen."""

    def test_hints_van_vaag_naar_duidelijk(self):
        beer = {"naam": "Bionic Blacksmith", "spreuk": "Stop! Hammer time", "stijl": "Black IPA",
                "alcohol": 7.0, "ibu": 60}
        hints = rg.make_hints(beer)
        self.assertEqual([h["kind"] for h in hints],
                         ["stijl", "alcohol", "bitter", "naam", "spreuk", "letter", "patroon"])
        texts = [h["text"] for h in hints]
        self.assertEqual(texts[1], "tussen 7 en 8 %")
        self.assertEqual(texts[2], "heel erg bitter (60 IBU)")
        self.assertEqual(texts[3], "2 woorden, 16 letters")
        self.assertEqual(texts[5], "B")
        self.assertEqual(texts[6], "B_o_i_ B_a_k_m_t_")

    def test_alleen_hints_van_gegevens_die_er_zijn(self):
        kaal = {"naam": "Kaal", "spreuk": "", "stijl": "", "alcohol": None, "ibu": None}
        self.assertEqual([h["kind"] for h in rg.make_hints(kaal)], ["naam", "letter", "patroon"])
        self.assertEqual(rg.eligible([kaal]), [])               # 3 hints is te weinig
        zonder_spreuk = dict(kaal, stijl="Blond", alcohol=6.5)
        self.assertEqual([h["kind"] for h in rg.make_hints(zonder_spreuk)],
                         ["stijl", "alcohol", "alcohol-precies", "naam", "letter", "patroon"])
        self.assertEqual(rg.make_hints(zonder_spreuk)[2]["text"], "6,5 %")

    def test_geen_hint_verklapt_een_woord_uit_de_naam(self):
        beer = {"naam": "Mango Warrior", "spreuk": "Shake up your day with this mango IPA",
                "stijl": "Mango milkshake IPA", "alcohol": None, "ibu": None}
        hints = dict((h["kind"], h["text"]) for h in rg.make_hints(beer))
        self.assertEqual(hints["spreuk"], "Shake up your day with this %s IPA" % rg.MASK)
        self.assertEqual(hints["stijl"], "%s milkshake IPA" % rg.MASK)
        # ook als het woord in een langer woord zit, en een stijl die alleen
        # uit de naam bestaat valt helemaal weg
        self.assertEqual(rg.mask_name_words("MET DIE KANEELKUSSENS!", "Kaneel Stout"), "MET DIE %s!" % rg.MASK)
        self.assertEqual(rg.mask_name_words("Porter", "Peaty Porter"), "")

    def test_stukje_van_een_naamwoord_wordt_ook_weggelaten(self):
        # "Black" is een stuk van "Blacksmith" en "sneeze" van "Sneezer":
        # zulke woorden verklappen de naam en horen dus niet in een hint.
        self.assertEqual(rg.mask_name_words("Black IPA", "Bionic Blacksmith"), "%s IPA" % rg.MASK)
        self.assertEqual(rg.mask_name_words("Never sneeze into the arm", "Elbow Sneezer"),
                         "Never %s into the arm" % rg.MASK)
        # korte woordjes ("de", "en", "ale") blijven gewoon staan
        self.assertEqual(rg.mask_name_words("Pale ale en de rest", "Salende Dealer"), "Pale ale en de rest")

    def test_echte_bierlijst_geen_hintwoord_zit_in_de_naam(self):
        import config
        import re
        for beer in bieren.load(config.DATA_FILE):
            name = beer["naam"].casefold()
            for hint in rg.make_hints(beer):
                if hint["kind"] in ("naam", "letter", "patroon"):
                    continue
                for word in re.findall(r"\w+", hint["text"].casefold()):
                    if len(word) >= 4:
                        self.assertNotIn(word, name, "%s: %s" % (beer["naam"], hint["text"]))

    def test_echte_bierlijst_levert_voor_elk_bier_nette_hints(self):
        import config
        for beer in bieren.load(config.DATA_FILE):
            hints = rg.make_hints(beer)
            self.assertLessEqual(len(hints), rg.MAX_HINTS)
            for hint in hints[:-2]:         # alles voor "eerste letter" en "patroon"
                for word in beer["naam"].casefold().split():
                    if len(word) >= 4 and word.isalnum():
                        self.assertNotIn(word, hint["text"].casefold(), beer["naam"])

    def test_punten(self):
        state = rg.new_game(BEERS, random.Random(3), 100.0)
        answer = state["rounds"][0]["naam"]
        other = [b["naam"] for b in BEERS if b["naam"] != answer]
        rg.move(state, "hint", 0, None, 101.0)
        self.assertEqual(state["points"], 85)
        event = rg.move(state, "guess", 1, other[0], 102.0)
        self.assertFalse(event["correct"])
        self.assertEqual(state["points"], 65)
        event = rg.move(state, "guess", 2, answer, 103.0)
        self.assertTrue(event["correct"])
        self.assertEqual((state["phase"], state["total"]), ("over", 65))
        self.assertEqual(state["history"][0]["naam"], answer)

    def test_minimaal_tien_punten_bij_goed_raden(self):
        state = rg.new_game(BEERS, random.Random(3), 100.0)
        answer = state["rounds"][0]["naam"]
        other = [b["naam"] for b in BEERS if b["naam"] != answer]
        rg.move(state, "hint", 0, None, 101.0)                  # 85
        for i in range(4):                                      # 65, 45, 25, 5
            rg.move(state, "guess", 1 + i, other[i], 102.0)
        self.assertEqual(state["points"], 5)
        rg.move(state, "guess", 5, answer, 103.0)
        self.assertEqual(state["total"], rg.MIN_POINTS)

    def test_punten_op_is_ronde_voorbij(self):
        state = rg.new_game(BEERS, random.Random(3), 100.0)
        answer = state["rounds"][0]["naam"]
        other = [b["naam"] for b in BEERS if b["naam"] != answer]
        for i in range(5):
            rg.move(state, "guess", i, other[i], 102.0)
        self.assertEqual((state["phase"], state["points"], state["total"]), ("over", 0, 0))
        self.assertFalse(state["history"][0]["solved"])

    def test_hint_kan_niet_als_de_punten_bijna_op_zijn(self):
        state = rg.new_game(BEERS, random.Random(3), 100.0)
        seq = 0
        while state["points"] > rg.HINT_COST and state["shown"] < len(state["rounds"][0]["hints"]):
            rg.move(state, "hint", seq, None, 101.0)
            seq += 1
        with self.assertRaises(rg.GameError) as caught:
            rg.move(state, "hint", seq, None, 101.0)
        self.assertEqual(caught.exception.status, 409)
        self.assertGreater(state["points"], 0)


class RaadTests(Base):
    SPEL = "raad"

    # -- hulpjes ----------------------------------------------------------

    def new(self):
        game = self.ok("new", {})
        return game["game"], game

    def answer(self, token):
        """Het geheime bier van de lopende ronde (alleen de tests weten dit)."""
        state = self.secret_state(token)
        return state["rounds"][state["round"]]["naam"]

    def others(self, token, count):
        """Namen om fout mee te raden: bieren die in dit hele spel niet voorkomen."""
        secret = [r["naam"] for r in self.secret_state(token)["rounds"]]
        return [b["naam"] for b in BEERS if b["naam"] not in secret][:count]

    def assert_no_secret(self, token, response):
        """In dit antwoord mag niets staan wat de speler nog niet mag weten."""
        state = self.secret_state(token)
        text = json.dumps(response, ensure_ascii=False)
        public = response.get("state", response)        # bij fout 409 zit de stand in "state"
        # 1. alleen velden die we kennen (dus niet per ongeluk "rounds" of "last")
        self.assertLessEqual(set(response), set(["ok", "error", "message", "state"]) | PUBLIC_KEYS)
        self.assertLessEqual(set(public), set(["ok", "error", "message"]) | PUBLIC_KEYS)
        # 2. naam en spreuk van elk bier dat nog niet geraden of opgegeven is
        start = state["round"] if state["phase"] == "play" else state["round"] + 1
        for number, secret in enumerate(state["rounds"]):
            if number < start:
                continue
            self.assertNotIn(secret["naam"], text)
            # de spreuk mag er alleen in staan als hint van de lopende ronde
            slogan_shown = number == state["round"] and any(
                h["kind"] == "spreuk" for h in secret["hints"][:state["shown"]])
            if not slogan_shown:
                self.assertNotIn(secret["spreuk"], text)
        if "hints" not in public:
            return
        # 3. precies de hints die al getoond zijn, en geen enkele latere
        hints = state["rounds"][state["round"]]["hints"]
        self.assertEqual(public["hints"], hints[:state["shown"]])
        self.assertEqual(len(public["history"]), start)
        shown = [h["text"] for h in hints[:state["shown"]]]
        if state["phase"] == "play":
            for hint in hints[state["shown"]:]:
                if hint["text"] not in shown:
                    self.assertNotIn(json.dumps(hint["text"], ensure_ascii=False), text)

    def play_round(self, token, seq, step=4.0):
        """Raad de lopende ronde in een keer goed."""
        self.now += step
        return self.ok("guess", {"game": token, "seq": seq, "beer": self.answer(token)})

    def play_all(self, token, step=4.0):
        seq = 0
        result = None
        for number in range(rg.ROUNDS):
            result = self.play_round(token, seq, step)
            seq += 1
            if number < rg.ROUNDS - 1:
                self.ok("next", {"game": token, "seq": seq})
                seq += 1
        return result

    # -- info en nieuw spel ------------------------------------------------

    def test_info(self):
        info = self.ok("info")
        self.assertTrue(info["playable"])
        self.assertEqual(len(info["beers"]), 24)
        self.assertEqual(info["beers"], sorted(info["beers"]))
        self.assertEqual((info["rounds"], info["hint_cost"], info["wrong_cost"], info["board"]),
                         (5, 15, 20, "raad-5"))

    def test_nieuw_spel_verklapt_niets(self):
        token, game = self.new()
        self.assertEqual((game["round"], game["rounds"], game["points"], game["total"], game["seq"]),
                         (1, 5, 100, 0, 0))
        self.assertEqual(len(game["hints"]), 1)
        self.assertEqual(game["wrong"], [])
        self.assertEqual(game["history"], [])
        self.assert_no_secret(token, game)
        self.assertNotIn("Testbier", json.dumps(game))
        state = self.ok("state", {"game": token})
        self.assert_no_secret(token, state)
        self.assertNotIn("Testbier", json.dumps(state))
        self.assertEqual(state["hints"], game["hints"])

    def test_vijf_verschillende_bieren(self):
        token, _ = self.new()
        names = [r["naam"] for r in self.secret_state(token)["rounds"]]
        self.assertEqual(len(set(names)), 5)

    # -- hints, raden, opgeven --------------------------------------------

    def test_hints_komen_een_voor_een_en_kosten_punten(self):
        token, game = self.new()
        hints = self.secret_state(token)["rounds"][0]["hints"]
        seq = 0
        while game["can_hint"]:
            game = self.ok("hint", {"game": token, "seq": seq})
            seq += 1
            self.assertEqual(game["hints"], hints[:seq + 1])
            self.assertEqual(game["points"], 100 - 15 * seq)
            self.assertEqual(game["seq"], seq)
            self.assert_no_secret(token, game)
        self.assertEqual(seq, 6)        # 7 hints: de eerste gratis, zes gekocht
        status, result = self.call("hint", {"game": token, "seq": seq})
        self.assertEqual((status, result["error"]), (409, "no_more_hints"))
        self.assertEqual(result["state"]["points"], 10)

    def test_fout_raden(self):
        token, _ = self.new()
        wrong = self.others(token, 2)
        result = self.ok("guess", {"game": token, "seq": 0, "beer": wrong[0]})
        self.assertEqual(result["event"], {"type": "guess", "beer": wrong[0], "correct": False})
        self.assertEqual((result["points"], result["wrong"], result["phase"]), (80, [wrong[0]], "play"))
        self.assert_no_secret(token, result)
        # hetzelfde bier nog eens proberen kan niet en kost niets
        status, result = self.call("guess", {"game": token, "seq": 1, "beer": wrong[0]})
        self.assertEqual((status, result["error"]), (409, "already_guessed"))
        self.assertEqual(result["state"]["points"], 80)
        self.assert_no_secret(token, result)

    def test_goed_raden_hoofdletters_maken_niet_uit(self):
        token, _ = self.new()
        answer = self.answer(token)
        result = self.ok("guess", {"game": token, "seq": 0, "beer": "  " + answer.upper() + " "})
        self.assertTrue(result["event"]["correct"])
        self.assertEqual(result["event"]["beer"], answer)
        self.assertEqual((result["phase"], result["points"], result["total"]), ("over", 100, 100))
        self.assertEqual(result["history"][0]["naam"], answer)
        self.assertTrue(result["history"][0]["spreuk"])
        self.assert_no_secret(token, result)     # de volgende rondes blijven geheim
        # nu kan er niet meer geraden of om een hint gevraagd worden
        for action in ("guess", "hint", "giveup"):
            status, result = self.call(action, {"game": token, "seq": 1, "beer": answer})
            self.assertEqual((status, result["error"]), (409, "round_over"), action)

    def test_opgeven_laat_het_antwoord_zien(self):
        token, _ = self.new()
        answer = self.answer(token)
        result = self.ok("giveup", {"game": token, "seq": 0})
        self.assertEqual((result["phase"], result["points"], result["total"]), ("over", 0, 0))
        self.assertEqual(result["history"], [{"naam": answer, "spreuk": result["history"][0]["spreuk"],
                                              "solved": False, "points": 0, "hints": 1, "wrong": 0}])
        self.assert_no_secret(token, result)

    def test_vijf_keer_fout_is_ronde_voorbij(self):
        token, _ = self.new()
        answer = self.answer(token)
        result = None
        for seq, name in enumerate(self.others(token, 5)):
            result = self.ok("guess", {"game": token, "seq": seq, "beer": name})
            if seq < 4:
                self.assertEqual(result["phase"], "play")
                self.assert_no_secret(token, result)
                self.assertNotIn(answer, json.dumps(result))
        self.assertEqual((result["phase"], result["points"]), ("over", 0))
        self.assertEqual(result["history"][0]["naam"], answer)

    def test_volgende_ronde(self):
        token, _ = self.new()
        status, result = self.call("next", {"game": token, "seq": 0})
        self.assertEqual((status, result["error"]), (409, "round_busy"))
        self.play_round(token, 0)
        result = self.ok("next", {"game": token, "seq": 1})
        self.assertEqual((result["round"], result["phase"], result["points"], result["total"]),
                         (2, "play", 100, 100))
        self.assertEqual((len(result["hints"]), result["wrong"], len(result["history"])), (1, [], 1))
        self.assert_no_secret(token, result)

    # -- volgnummer en dubbele verzoeken ----------------------------------

    def test_verkeerd_volgnummer_geeft_409_met_stand(self):
        token, _ = self.new()
        for action in ("hint", "guess", "giveup", "next"):
            status, result = self.call(action, {"game": token, "seq": 3, "beer": self.others(token, 1)[0]})
            self.assertEqual((status, result["error"]), (409, "out_of_sync"), action)
            self.assertEqual(result["state"]["seq"], 0)
            self.assert_no_secret(token, result)
        self.assertEqual(self.secret_state(token)["seq"], 0)

    def test_dubbel_verzoek_telt_een_keer(self):
        token, _ = self.new()
        wrong = self.others(token, 2)
        first = self.ok("guess", {"game": token, "seq": 0, "beer": wrong[0]})
        again = self.ok("guess", {"game": token, "seq": 0, "beer": wrong[0]})
        self.assertTrue(again["event"].pop("replay"))
        self.assertEqual(again, first)
        self.assertEqual(self.secret_state(token)["points"], 80)
        # zelfde volgnummer maar een ANDERE zet is geen herhaling
        status, result = self.call("guess", {"game": token, "seq": 0, "beer": wrong[1]})
        self.assertEqual((status, result["error"]), (409, "out_of_sync"))
        status, result = self.call("hint", {"game": token, "seq": 0})
        self.assertEqual(status, 409)
        first = self.ok("hint", {"game": token, "seq": 1})
        again = self.ok("hint", {"game": token, "seq": 1})
        self.assertTrue(again["event"].pop("replay"))
        self.assertEqual(again, first)
        self.assertEqual(self.secret_state(token)["points"], 65)

    def test_dubbel_verzoek_van_de_laatste_zet(self):
        token, _ = self.new()
        last = self.play_all(token)
        data = {"game": token, "seq": last["seq"] - 1, "beer": last["event"]["beer"]}
        again = self.ok("guess", data)
        self.assertTrue(again["event"].pop("replay"))
        self.assertEqual(again, last)

    # -- rommel -----------------------------------------------------------

    def test_rommel_geeft_400_en_nooit_500(self):
        token, _ = self.new()
        good = {"game": token, "seq": 0, "beer": self.others(token, 1)[0]}
        for action in ("hint", "guess", "giveup", "next"):
            for field in ("seq", "beer", "game"):
                if field == "beer" and action != "guess":
                    continue
                for value in ROMMEL:
                    data = dict(good)
                    data[field] = value
                    status, result = self.call(action, data)
                    allowed = (404,) if field == "game" else (400,)
                    self.assertIn(status, allowed, (action, field, value, result))
                    self.assertFalse(result["ok"])
                    self.assert_no_secret(token, result)
                data = dict(good)
                del data[field]
                status, result = self.call(action, data)
                self.assertIn(status, (400, 404), (action, field, result))
        for value in ROMMEL:
            status, _ = self.call("state", {"game": value})
            self.assertEqual(status, 404)
            status, _ = self.call("new", {"rommel": value})
            self.assertEqual(status, 200)
        for raw in (b"", b"[]", b"null", b"{", b"\xff\xfe", b"[" * 400, b'"tekst"'):
            for action in ("new", "hint", "guess", "giveup", "next", "state"):
                status, result = self.call(action, raw=raw)
                self.assertEqual(status, 400, (action, raw, result))
        # er is niets veranderd aan het spel
        state = self.secret_state(token)
        self.assertEqual((state["seq"], state["points"], state["wrong"]), (0, 100, []))

    def test_onbekend_bier_is_400(self):
        token, _ = self.new()
        for name in ("Bestaat Niet", "Testbier 99", "Testbier", "<script>"):
            status, result = self.call("guess", {"game": token, "seq": 0, "beer": name})
            self.assertEqual((status, result["error"]), (400, "unknown_beer"))
        self.assertEqual(self.secret_state(token)["points"], 100)

    def test_onbekend_spel_en_spel_van_ander_spel(self):
        status, result = self.call("hint", {"game": "x" * 32, "seq": 0})
        self.assertEqual((status, result["error"]), (404, "unknown_game"))
        status, result = self.call("hint", method="GET")
        self.assertEqual(status, 405)

    # -- gelijktijdig -----------------------------------------------------

    def test_tien_dezelfde_zetten_tegelijk_telt_een_keer(self):
        status, game, _ = self.cgi("new", {})
        self.assertEqual(status, 200, game)
        token = game["game"]
        wrong = self.others(token, 1)[0]
        data = {"game": token, "seq": 0, "beer": wrong}
        with ThreadPoolExecutor(10) as pool:
            results = list(pool.map(lambda _: self.cgi("guess", data), range(10)))
        accepted = 0
        for status, result, proc in results:
            self.assertEqual(proc.returncode, 0, proc.stderr)
            self.assertIn(status, (200, 409), result)
            if status == 200 and not result["event"].get("replay"):
                accepted += 1
            if status == 200:
                self.assertEqual((result["points"], result["wrong"]), (80, [wrong]))
            self.assert_no_secret(token, result)
        self.assertEqual(accepted, 1)
        state = self.secret_state(token)
        self.assertEqual((state["seq"], state["points"], state["wrong"]), (1, 80, [wrong]))

    def test_tien_hints_tegelijk_geeft_een_hint(self):
        token, _ = self.new()
        data = {"game": token, "seq": 0}
        with ThreadPoolExecutor(10) as pool:
            results = list(pool.map(lambda _: self.cgi("hint", data), range(10)))
        accepted = [r for s, r, _ in results if s == 200 and not r["event"].get("replay")]
        self.assertEqual(len(accepted), 1)
        for status, result, _ in results:
            hints = result["hints"] if status == 200 else result["state"]["hints"]
            self.assertLessEqual(len(hints), 2)
        self.assertEqual(self.secret_state(token)["shown"], 2)

    # -- heel spel, ranglijst ---------------------------------------------

    def test_heel_spel_met_score_en_ranglijst(self):
        token, _ = self.new()
        seq = 0
        # ronde 1: een hint, een keer fout, dan goed -> 65
        self.now += 3
        self.ok("hint", {"game": token, "seq": 0})
        self.ok("guess", {"game": token, "seq": 1, "beer": self.others(token, 1)[0]})
        result = self.play_round(token, 2)
        self.assertEqual(result["total"], 65)
        self.ok("next", {"game": token, "seq": 3})
        # ronde 2: opgeven -> 0
        self.now += 3
        self.ok("giveup", {"game": token, "seq": 4})
        self.ok("next", {"game": token, "seq": 5})
        seq = 6
        # ronde 3, 4 en 5: meteen goed -> 3 x 100
        for number in (3, 4, 5):
            result = self.play_round(token, seq)
            seq += 1
            if number < 5:
                self.assertEqual(result["phase"], "over")
                self.assertNotIn("can_save", result)
                self.ok("next", {"game": token, "seq": seq})
                seq += 1
        self.assertEqual((result["phase"], result["total"], result["ms"]), ("finished", 365, 22000))
        self.assertEqual(len(result["history"]), 5)
        self.assertEqual((result["board"], result["rank"], result["can_save"], result["eligible"]),
                         ("raad-5", 1, True, True))
        # na afloop kan er niets meer
        for action in ("hint", "giveup", "next"):
            status, error = self.call(action, {"game": token, "seq": seq})
            self.assertEqual((status, error["error"]), (409, "game_over"))
            self.assertEqual(error["state"]["phase"], "finished")
        # state na afloop (pagina herladen) geeft hetzelfde
        state = self.ok("state", {"game": token})
        self.assertEqual((state["phase"], state["total"], state["can_save"]), ("finished", 365, True))

        saved = self.ok("score", {"game": token, "name": "Tester"})
        self.assertEqual(saved["rank"], 1)
        self.assertEqual(saved["scores"][0]["points"], 365)
        self.assertEqual(saved["scores"][0]["ms"], 22000)
        status, error = self.call("score", {"game": token, "name": "Tester"})
        self.assertEqual((status, error["error"]), (409, "already_saved"))
        board = self.ok("scores", query="bord=raad-5")
        self.assertEqual([(r["name"], r["points"]) for r in board["scores"]], [("Tester", 365)])
        self.assertEqual(self.call("scores", query="bord=raad-6")[0], 400)
        self.assertFalse(self.ok("state", {"game": token})["can_save"])

    def test_meer_punten_staat_hoger_daarna_telt_de_tijd(self):
        for name, wrong, step in (("Laag", 1, 4.0), ("Hoog-traag", 0, 9.0), ("Hoog-snel", 0, 4.0)):
            token, _ = self.new()
            seq = 0
            for i in range(wrong):
                self.ok("guess", {"game": token, "seq": seq, "beer": self.others(token, 1)[0]})
                seq += 1
            for number in range(rg.ROUNDS):
                self.play_round(token, seq, step)
                seq += 1
                if number < rg.ROUNDS - 1:
                    self.ok("next", {"game": token, "seq": seq})
                    seq += 1
            self.ok("score", {"game": token, "name": name})
        board = self.ok("scores", query="bord=raad-5")
        self.assertEqual([r["name"] for r in board["scores"]], ["Hoog-snel", "Hoog-traag", "Laag"])

    def test_score_insturen_kan_niet_voor_het_einde(self):
        token, _ = self.new()
        self.play_round(token, 0)
        status, error = self.call("score", {"game": token, "name": "Te vroeg"})
        self.assertEqual((status, error["error"]), (409, "not_finished"))

    def test_onmenselijk_snel_komt_niet_op_de_ranglijst(self):
        token, _ = self.new()
        result = self.play_all(token, step=0.9)       # 5 rondes in 4,5 seconde
        self.assertEqual((result["phase"], result["total"]), ("finished", 500))
        self.assertLess(result["ms"], rg.MIN_TOTAL_MS)
        self.assertFalse(result["can_save"])
        self.assertFalse(result["eligible"])
        status, error = self.call("score", {"game": token, "name": "Robot"})
        self.assertEqual((status, error["error"]), (422, "implausible"))
        self.assertEqual(self.ok("scores", query="bord=raad-5")["scores"], [])

    # -- te weinig bieren -------------------------------------------------

    def test_geen_of_te_weinig_bieren(self):
        kaal = [{"naam": "Kaal %d" % i} for i in range(30)]          # wel namen, geen gegevens
        for data in ({"bieren": []}, {"bieren": FIXTURE["bieren"][:4]}, {"bieren": FIXTURE["bieren"][:7]},
                     {"bieren": kaal}, {"bieren": kaal + FIXTURE["bieren"][:4]}, {}, "kapot"):
            self.write_data(data)
            info = self.ok("info")
            self.assertFalse(info["playable"], data)
            self.assertEqual(info["beers"], [])
            self.assertIn("te weinig", info["message"])
            status, result = self.call("new", {})
            self.assertEqual((status, result["error"]), (400, "no_beers"), data)
        with open(self.data_file, "w") as handle:
            handle.write("{dit is geen json")
        self.assertFalse(self.ok("info")["playable"])
        self.assertEqual(self.call("new", {})[0], 400)

    def test_net_genoeg_bieren(self):
        kaal = [{"naam": "Kaal %d" % i} for i in range(3)]
        self.write_data({"bieren": kaal + FIXTURE["bieren"][:5]})
        info = self.ok("info")
        self.assertTrue(info["playable"])
        self.assertEqual(len(info["beers"]), 8)
        token, _ = self.new()
        names = set(r["naam"] for r in self.secret_state(token)["rounds"])
        self.assertEqual(names, set(b["naam"] for b in FIXTURE["bieren"][:5]))


if __name__ == "__main__":
    unittest.main()
