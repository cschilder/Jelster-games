# -*- coding: utf-8 -*-
"""Tests voor de Bierquiz.

Starten (vanuit de hoofdmap):  python3 -m unittest tests/test_quiz.py
of alles tegelijk:             python3 -m unittest discover -s tests
"""
import collections
import json
import os
import random
import sys
import unittest
from concurrent.futures import ThreadPoolExecutor

# Zorg dat helpers.py (in deze map) gevonden wordt, hoe de test ook gestart is.
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from helpers import Base, FIXTURE  # noqa: E402

import bieren  # noqa: E402
import config  # noqa: E402
import quiz_game as qg  # noqa: E402

BEERS = bieren.from_raw(FIXTURE)

# Rommel die een kwaadwillende browser kan sturen in plaats van een net getal.
GARBAGE = [None, "", "1", "nul", 1.0, 0.5, -1, 4, 10, 99, 10 ** 30, -10 ** 30, True, False,
           [], [1], [[1, [2, [3]]]], {}, {"a": 1}, "x" * 500]


def beer(name, spreuk="", stijl="", alcohol=None, ibu=None):
    return {"naam": name, "spreuk": spreuk, "stijl": stijl, "alcohol": alcohol, "ibu": ibu}


def number(text):
    """"6,7%" -> 6.7"""
    return float(text[:-1].replace(",", "."))


# ---------------------------------------------------------------------------
# De spelregels (quiz_game.py), zonder server
# ---------------------------------------------------------------------------

class QuestionTests(unittest.TestCase):
    def check_questions(self, beers, questions):
        """Elke vraag heeft vier verschillende antwoorden en precies een goed."""
        by_name = dict((b["naam"], b) for b in beers)
        by_slogan = dict((b["spreuk"], b) for b in beers if b["spreuk"])
        self.assertEqual(len(questions), qg.TOTAL)
        for q in questions:
            options, right = q["options"], q["options"][q["answer"]]
            self.assertEqual(len(options), 4, q)
            self.assertEqual(len(set(o.casefold() for o in options)), 4, q)
            self.assertIn(q["kind"], qg.KINDS)
            if q["kind"] == qg.SLOGAN:
                self.assertEqual(q["text"], "Welke spreuk hoort bij %s?" % by_slogan[right]["naam"])
            elif q["kind"] == qg.BEER:
                self.assertIn(by_name[right]["spreuk"], q["text"])
            elif q["kind"] == qg.STYLE:
                subject = [b for b in beers if q["text"] == "Wat voor bier is %s?" % b["naam"]]
                self.assertEqual(subject[0]["stijl"], right)
            elif q["kind"] == qg.ALCOHOL:
                subject = [b for b in beers if q["text"] == "Hoeveel alcohol zit er in %s?" % b["naam"]]
                self.assertEqual(qg.percent(subject[0]["alcohol"]), right)
                self.assertTrue(all(o.endswith("%") and number(o) >= 0 for o in options))
            else:
                field = "ibu" if q["kind"] == qg.BITTEREST else "alcohol"
                values = [by_name[o][field] for o in options]
                self.assertEqual(len(set(values)), 4, q)      # geen gelijkspel mogelijk
                best = min(values) if q["kind"] == qg.LIGHTEST else max(values)
                self.assertEqual(by_name[right][field], best)
                self.assertIn(right, q["uitleg"])

    def test_questions_from_fixture(self):
        rng = random.Random(1)
        kinds = set()
        for _ in range(200):
            questions = qg.make_questions(BEERS, rng)
            self.check_questions(BEERS, questions)
            kinds.update(q["kind"] for q in questions)
            # Alle soorten komen in elk spel voor (er zijn er 7, er zijn 10 vragen).
            self.assertEqual(set(q["kind"] for q in questions), set(qg.KINDS))
        self.assertEqual(kinds, set(qg.KINDS))

    def test_questions_from_real_data(self):
        beers = bieren.load(config.DATA_FILE)
        if not qg.playable(beers):
            self.skipTest("het echte bierbestand is (nog) te klein voor een quiz")
        rng = random.Random(2)
        for _ in range(200):
            self.check_questions(beers, qg.make_questions(beers, rng))

    def test_right_answer_is_at_a_random_place(self):
        rng = random.Random(3)
        places = collections.Counter()
        middle = collections.Counter()
        for _ in range(300):
            for q in qg.make_questions(BEERS, rng):
                places[q["answer"]] += 1
                if q["kind"] == qg.ALCOHOL:
                    values = sorted(number(o) for o in q["options"])
                    middle[values.index(number(q["options"][q["answer"]]))] += 1
        self.assertEqual(sorted(places), [0, 1, 2, 3])
        self.assertGreater(min(places.values()), 600)        # 3000 vragen, ongeveer 750 per plek
        # Bij alcohol is het goede antwoord niet steeds het middelste getal.
        self.assertEqual(sorted(middle), [0, 1, 2, 3])
        self.assertGreater(min(middle.values()), sum(middle.values()) // 8)

    def test_no_subject_twice_in_slogan_questions(self):
        rng = random.Random(4)
        for _ in range(100):
            questions = qg.make_questions(BEERS, rng)
            seen = set()
            for q in questions:
                if q["kind"] in (qg.SLOGAN, qg.BEER):
                    right = q["options"][q["answer"]]
                    subject = [b["naam"] for b in BEERS if right in (b["naam"], b["spreuk"])][0]
                    self.assertNotIn(subject, seen)
                    seen.add(subject)

    def test_ties_are_never_asked(self):
        """Bieren met hetzelfde percentage staan nooit samen in "welk is het sterkst"."""
        beers = [beer("Bier %d" % i, alcohol=5.0 + (i % 5), ibu=20 + (i % 5) * 10) for i in range(20)]
        rng = random.Random(5)
        for _ in range(100):
            self.check_questions(beers, qg.make_questions(beers, rng))
        same = [beer("Gelijk %d" % i, alcohol=6.0, ibu=30) for i in range(20)]
        room = qg.capacity(qg.make_pools(same))
        self.assertEqual((room[qg.STRONGEST], room[qg.LIGHTEST], room[qg.BITTEREST]), (0, 0, 0))
        # Vier verschillende waarden: een keer kan, twee keer niet.
        four = [beer("Vier %d" % i, alcohol=4.0 + (i % 4)) for i in range(12)]
        self.assertEqual(qg.capacity(qg.make_pools(four))[qg.STRONGEST], 1)

    def test_alcohol_options_with_few_beers(self):
        rng = random.Random(6)
        for right, values in ((6.7, [6.7]), (0.0, [0.0]), (0.5, [0.5, 0.5]), (6.66, [6.66, 7.0]),
                              (80.0, [80.0, 79.5])):
            for _ in range(20):
                options = qg.alcohol_options(right, values, rng)
                self.assertEqual(options[0], qg.percent(right))
                self.assertEqual(len(set(options)), 4)
                self.assertTrue(all(number(o) >= 0 for o in options))
        self.assertEqual([qg.percent(v) for v in (7.0, 6.7, 6.66, 0.0, 10.5)],
                         ["7%", "6,7%", "6,66%", "0%", "10,5%"])

    def test_similar_styles_are_not_offered_together(self):
        beers = [beer("Aap", stijl="IPA"), beer("Noot", stijl="Hazy IPA"), beer("Mies", stijl="Session IPA"),
                 beer("Wim", stijl="Stout"), beer("Zus", stijl="Blond"), beer("Jet", stijl="Tripel"),
                 beer("Teun", stijl="Porter"), beer("Vuur", stijl="Weizen"), beer("Gijs", stijl="Saison"),
                 beer("Lam", stijl="Bock"), beer("Kees", stijl="Dubbel"), beer("Bok", stijl="Pils")]
        rng = random.Random(7)
        for _ in range(200):
            for q in qg.make_questions(beers, rng):
                self.assertEqual(q["kind"], qg.STYLE)
                right = q["options"][q["answer"]]
                for option in q["options"]:
                    if option != right:
                        self.assertNotIn(right.casefold(), option.casefold())
                        self.assertNotIn(option.casefold(), right.casefold())

    def test_give_away_slogans_are_skipped_when_possible(self):
        self.assertTrue(qg.gives_away("Tonkasaurus", "Tonkasaurus, uitgestorven lekker!"))
        self.assertTrue(qg.gives_away("Mini Mango", "It takes two to tango with this mini mango."))
        self.assertFalse(qg.gives_away("Witwasser", "Orange is the new wit"))
        beers = [beer("Bier %d" % i, spreuk="Spreuk nummer %d" % i) for i in range(12)]
        beers.append(beer("Verklapper", spreuk="De Verklapper zegt alles"))
        pools = qg.make_pools(beers)
        self.assertNotIn("Verklapper", [b["naam"] for b in pools["spreuk"]])
        rng = random.Random(8)
        for _ in range(50):
            for q in qg.make_questions(beers, rng):
                self.assertNotIn("Verklapper", q["text"] + " ".join(q["options"]))
        # Niet te vermijden (bijna alle spreuken verklappen de naam): dan doen ze wel mee.
        loud = [beer("Naam%d" % i, spreuk="Naam%d is lekker" % i) for i in range(12)]
        self.assertEqual(len(qg.make_pools(loud)["spreuk"]), 12)

    def test_styles_that_mean_the_same_are_not_offered_together(self):
        # "Weizen" is Duits voor tarwebier, en een "Mango milkshake double IPA"
        # is ook een "Milkshake IPA": naast elkaar zijn dat twee goede antwoorden.
        self.assertTrue(qg._overlap("Weizen", "Tarwebier"))
        self.assertTrue(qg._overlap("Witbier", "Tarwebier"))
        self.assertTrue(qg._overlap("Milkshake IPA", "Mango milkshake double IPA"))
        self.assertTrue(qg._overlap("IPA", "Hazy IPA"))
        self.assertFalse(qg._overlap("Stout", "Porter"))
        self.assertFalse(qg._overlap("India Black Lager", "Hoppy black lager"))
        styles = ["Weizen", "Tarwebier", "Witbier", "Milkshake IPA", "Mango milkshake double IPA",
                  "Stout", "Blond", "Tripel", "Porter", "Saison", "Bock", "Pils"]
        beers = [beer("Proef %d" % i, stijl=style) for i, style in enumerate(styles)]
        rng = random.Random(11)
        for _ in range(300):
            for q in qg.make_questions(beers, rng):
                options = q["options"]
                for i in range(4):
                    for j in range(i + 1, 4):
                        self.assertFalse(qg._overlap(options[i], options[j]), q)

    def test_alcohol_question_has_no_odd_one_out(self):
        # "6,66%" tussen "6,5%" en "7%" valt op: zo'n bier krijgt geen
        # alcoholvraag en is ook geen fout antwoord.
        beers = [beer("Glas %d" % i, alcohol=4.0 + i * 0.5) for i in range(12)]
        beers.append(beer("Duivels", alcohol=6.66))
        self.assertNotIn("Duivels", [b["naam"] for b in qg.make_pools(beers)["procent"]])
        rng = random.Random(12)
        for _ in range(300):
            for q in qg.make_questions(beers, rng):
                if q["kind"] == qg.ALCOHOL:
                    self.assertNotIn("Duivels", q["text"])
                    for option in q["options"]:
                        self.assertLessEqual(len(option.partition(",")[2]), 2, q)    # "5%" of "6,5%"

    def test_look_alike_words_give_away(self):
        self.assertTrue(qg.gives_away("Elbow Sneezer", "Never sneeze into the arm that holds your beer"))
        self.assertTrue(qg.gives_away("Totally Bananas", "ZO CANDY WEL WEER MET DIE BANAANTJES!"))
        self.assertTrue(qg.gives_away("Schuimblok Kveikbock", "Klassieke Bock maar dan totaaaal anders"))
        self.assertFalse(qg.gives_away("Stay Brutal", "Fire * Darkness * Chocolate * in a METAL can."))
        self.assertFalse(qg.gives_away("Nacht burgemeester", "Voor al je avonturen in de avonduren."))

    def test_real_data_many_games(self):
        """Veel spellen met de echte bieren: geen vraag met twee goede antwoorden."""
        beers = bieren.load(config.DATA_FILE)
        if not qg.playable(beers):
            self.skipTest("geen (bruikbaar) echt bierbestand")
        by_name = dict((b["naam"], b) for b in beers)
        rng = random.Random(13)
        for _ in range(300):
            for q in qg.make_questions(beers, rng):
                options = q["options"]
                self.assertEqual(len(set(o.casefold() for o in options)), 4, q)
                if q["kind"] == qg.STYLE:
                    right = options[q["answer"]]
                    for option in options:
                        self.assertTrue(option == right or not qg._overlap(option, right), q)
                elif q["kind"] == qg.ALCOHOL:
                    self.assertTrue(all(len(o.partition(",")[2]) <= 2 for o in options), q)
                elif q["kind"] in (qg.STRONGEST, qg.LIGHTEST, qg.BITTEREST):
                    field = "ibu" if q["kind"] == qg.BITTEREST else "alcohol"
                    values = [by_name[o][field] for o in options]
                    self.assertEqual(len(set(values)), 4, q)
                    best = min(values) if q["kind"] == qg.LIGHTEST else max(values)
                    self.assertEqual(values[q["answer"]], best, q)

    def test_too_few_beers(self):
        for beers in ([], BEERS[:1], [beer("Kaal %d" % i) for i in range(30)],
                      [beer("A", "Een spreuk", "Blond", 5.0, 20), beer("B", "Twee", "Stout", 8.0, 40)]):
            self.assertFalse(qg.playable(beers))
            with self.assertRaises(qg.GameError) as caught:
                qg.make_questions(beers, random.Random(9))
            self.assertEqual(caught.exception.status, 400)
        self.assertTrue(qg.playable(BEERS))

    def test_points(self):
        self.assertEqual(qg.score_for(True, 0), 150)
        self.assertEqual(qg.score_for(True, 10000), 125)
        self.assertEqual(qg.score_for(True, 20000), 100)
        self.assertEqual(qg.score_for(True, 999999), 100)
        self.assertEqual(qg.score_for(False, 0), 0)


# ---------------------------------------------------------------------------
# Via de server (zoals de browser het doet)
# ---------------------------------------------------------------------------

class QuizTests(Base):
    SPEL = "quiz"

    def new(self):
        game = self.ok("new", {})
        return game, game["game"]

    def right(self, token):
        """Het goede antwoord op de open vraag (alleen de tests kunnen dit zien)."""
        state = self.secret_state(token)
        return state["questions"][state["seq"]]["answer"]

    def wrong(self, token):
        return (self.right(token) + 1) % 4

    def assert_no_secrets(self, token, response):
        """In dit antwoord van de server staat niets over vragen die nog open zijn."""
        state = self.secret_state(token)
        text = json.dumps(response, ensure_ascii=False, sort_keys=True)
        keys = set()

        def walk(node):
            if isinstance(node, dict):
                for key, value in node.items():
                    keys.add(key)
                    walk(value)
            elif isinstance(node, list):
                for value in node:
                    walk(value)
        walk(response)
        self.assertFalse(keys & set(["questions", "answers", "answer", "asked", "kind", "result"]), keys)
        answered = state["seq"]
        question = response.get("question")
        if question is not None:
            # De open vraag: alleen tekst, antwoorden en de tijd die er nog is.
            self.assertEqual(sorted(question), ["left_ms", "nr", "options", "text"])
            self.assertEqual(question["nr"], answered + 1)
            self.assertEqual(question["options"], state["questions"][answered]["options"])
        for item in (response, response.get("last") or {}):
            if "correct" in item:
                # Een goed antwoord mag alleen bij een vraag die al beantwoord is.
                self.assertLessEqual(item["nr"], answered)
                self.assertEqual(item["correct"], state["questions"][item["nr"] - 1]["answer"])
        first_hidden = answered + (1 if question is not None else 0)
        for later in state["questions"][first_hidden:]:
            self.assertNotIn(json.dumps(later["options"], ensure_ascii=False), text)
        if question is not None:
            self.assertNotIn("correct", question)
            open_q = state["questions"][answered]
            if open_q["uitleg"]:
                self.assertNotIn(open_q["uitleg"], text)
            self.assertEqual(response.get("last"), None)
        if not state["finished"]:
            self.assertNotIn("review", keys)

    # -- info en nieuw spel -------------------------------------------------

    def test_info(self):
        info = self.ok("info")
        self.assertTrue(info["playable"])
        self.assertEqual((info["total"], info["limit_ms"], info["board"]), (10, 20000, "quiz-10"))

    def test_new_game_gives_only_first_question(self):
        game, token = self.new()
        self.assertEqual(game["phase"], "vraag")
        self.assertEqual((game["seq"], game["total"], game["points"]), (0, 10, 0))
        self.assertEqual(game["question"]["nr"], 1)
        self.assertEqual(game["question"]["left_ms"], 20000)
        self.assertEqual(len(game["question"]["options"]), 4)
        self.assert_no_secrets(token, game)
        self.assertEqual(len(self.secret_state(token)["questions"]), 10)

    def test_every_response_leaks_nothing(self):
        """Loop een heel spel door en controleer elk antwoord van de server."""
        game, token = self.new()
        for number in range(10):
            self.now += 2
            self.assert_no_secrets(token, self.ok("state", {"game": token}))
            # Een verkeerd volgnummer geeft de stand terug: ook daar mag niets in staan.
            status, clash = self.call("answer", {"game": token, "seq": (number + 3) % 10, "choice": 0})
            self.assertEqual(status, 409)
            self.assert_no_secrets(token, clash["state"])
            choice = self.right(token) if number % 2 else self.wrong(token)
            result = self.ok("answer", {"game": token, "seq": number, "choice": choice})
            self.assert_no_secrets(token, result)
            self.assertEqual(result["nr"], number + 1)
            self.assert_no_secrets(token, self.ok("state", {"game": token}))
            if number < 9:
                self.assert_no_secrets(token, self.ok("next", {"game": token, "seq": number + 1}))
        self.assertTrue(result["finished"])
        self.assertEqual(len(result["review"]), 10)

    # -- antwoorden ---------------------------------------------------------

    def test_right_and_wrong_answer(self):
        game, token = self.new()
        right = self.right(token)
        self.now += 10
        result = self.ok("answer", {"game": token, "seq": 0, "choice": right})
        self.assertEqual((result["right"], result["correct"], result["choice"]), (True, right, right))
        self.assertEqual((result["earned"], result["points"], result["good"]), (125, 125, 1))
        self.assertEqual((result["seq"], result["ms"], result["finished"], result["replay"]),
                         (1, 10000, False, False))
        self.assertNotIn("question", result)      # de volgende vraag komt pas met "next"
        nxt = self.ok("next", {"game": token, "seq": 1})
        self.assertEqual((nxt["phase"], nxt["question"]["nr"], nxt["question"]["left_ms"]), ("vraag", 2, 20000))
        wrong = self.wrong(token)
        result = self.ok("answer", {"game": token, "seq": 1, "choice": wrong})
        self.assertEqual((result["right"], result["earned"], result["points"], result["good"]),
                         (False, 0, 125, 1))
        self.assertEqual(result["correct"], (wrong + 3) % 4)

    def test_speed_bonus_and_time_limit(self):
        cases = [(0, True, 150, False), (5, True, 137, False), (20, True, 100, False),
                 (20.9, True, 100, False),          # net over tijd: de speling voor het internet
                 (21.5, False, 0, True), (500, False, 0, True)]
        for wait, right, earned, late in cases:
            game, token = self.new()
            self.now += wait
            result = self.ok("answer", {"game": token, "seq": 0, "choice": self.right(token)})
            self.assertEqual((result["right"], result["earned"], result["late"]), (right, earned, late), wait)
            self.assertLessEqual(result["ms"], 20000)

    def test_timeout_answer(self):
        game, token = self.new()
        right = self.right(token)
        self.now += 20
        result = self.ok("answer", {"game": token, "seq": 0, "choice": None})
        self.assertEqual((result["right"], result["choice"], result["earned"], result["correct"]),
                         (False, None, 0, right))
        self.assertEqual(result["ms"], 20000)
        # Het antwoord "weet ik niet" mag ook eerder; het is gewoon fout.
        self.ok("next", {"game": token, "seq": 1})
        self.now += 1
        result = self.ok("answer", {"game": token, "seq": 1, "choice": None})
        self.assertEqual((result["right"], result["earned"], result["ms"]), (False, 0, 21000))

    def test_resend_is_idempotent(self):
        game, token = self.new()
        right = self.right(token)
        self.now += 4
        first = self.ok("answer", {"game": token, "seq": 0, "choice": right})
        before = self.secret_state(token)
        self.now += 3
        again = self.ok("answer", {"game": token, "seq": 0, "choice": right})
        self.assertTrue(again["replay"])
        first.pop("replay")
        again.pop("replay")
        self.assertEqual(first, again)
        after = self.secret_state(token)
        self.assertEqual((after["points"], after["ms"], after["seq"], len(after["answers"])),
                         (before["points"], before["ms"], 1, 1))
        # Hetzelfde volgnummer met een ANDER antwoord is geen herhaling: geweigerd.
        status, clash = self.call("answer", {"game": token, "seq": 0, "choice": (right + 1) % 4})
        self.assertEqual((status, clash["error"]), (409, "out_of_sync"))
        self.assertEqual(self.secret_state(token)["points"], before["points"])
        # Ook nadat de volgende vraag is uitgedeeld blijft de herhaling werken.
        self.ok("next", {"game": token, "seq": 1})
        self.assertTrue(self.ok("answer", {"game": token, "seq": 0, "choice": right})["replay"])
        self.assertEqual(self.secret_state(token)["seq"], 1)

    def test_wrong_seq_gives_409_with_state(self):
        game, token = self.new()
        for seq in (1, 5, 9):
            status, result = self.call("answer", {"game": token, "seq": seq, "choice": 0})
            self.assertEqual((status, result["error"]), (409, "out_of_sync"))
            self.assertEqual(result["state"]["seq"], 0)
            self.assertEqual(result["state"]["question"]["text"], game["question"]["text"])
        self.assertEqual(self.secret_state(token)["seq"], 0)
        self.ok("answer", {"game": token, "seq": 0, "choice": 0})
        # Tussen twee vragen in (de volgende is nog niet opgehaald) kun je niet antwoorden:
        # je zou anders antwoorden op een vraag die je nog niet gezien hebt.
        status, result = self.call("answer", {"game": token, "seq": 1, "choice": 0})
        self.assertEqual((status, result["state"]["phase"]), (409, "uitslag"))
        self.assertEqual(result["state"]["last"]["nr"], 1)
        for seq in (0, 2, 9):
            status, result = self.call("next", {"game": token, "seq": seq})
            self.assertEqual((status, result["state"]["seq"]), (409, 1))

    def test_reload_does_not_give_extra_time(self):
        game, token = self.new()
        self.now += 7
        state = self.ok("state", {"game": token})
        self.assertEqual(state["question"]["left_ms"], 13000)
        self.assertEqual(state["question"]["text"], game["question"]["text"])
        self.assertEqual(state["question"]["options"], game["question"]["options"])
        self.now += 20
        self.assertEqual(self.ok("state", {"game": token})["question"]["left_ms"], 0)
        result = self.ok("answer", {"game": token, "seq": 0, "choice": self.right(token)})
        self.assertEqual((result["right"], result["late"]), (False, True))
        # "next" nog een keer sturen start de klok niet opnieuw.
        self.ok("next", {"game": token, "seq": 1})
        self.now += 6
        again = self.ok("next", {"game": token, "seq": 1})
        self.assertEqual(again["question"]["left_ms"], 14000)
        self.now += 6
        result = self.ok("answer", {"game": token, "seq": 1, "choice": self.right(token)})
        self.assertEqual(result["ms"], 20000 + 12000)
        # Tussen twee vragen: de stand laat de uitslag van de vorige vraag zien.
        state = self.ok("state", {"game": token})
        self.assertEqual((state["phase"], state["question"], state["last"]["nr"]), ("uitslag", None, 2))

    # -- rommel -------------------------------------------------------------

    def test_garbage_is_400_never_500(self):
        game, token = self.new()
        clean = json.dumps(self.secret_state(token), sort_keys=True)
        for value in GARBAGE:
            if value is not None and not (type(value) is int and 0 <= value < qg.CHOICES):
                status, result = self.call("answer", {"game": token, "seq": 0, "choice": value})
                self.assertEqual((status, result["error"]), (400, "bad_choice"), repr(value))
            if type(value) is not int or not 0 <= value <= 9:
                for action in ("answer", "next"):
                    status, result = self.call(action, {"game": token, "seq": value, "choice": 0})
                    self.assertEqual((status, result["error"]), (400, "bad_seq"), repr(value))
            for action in ("answer", "next", "state"):
                status, result = self.call(action, {"game": value, "seq": 0, "choice": 0})
                self.assertEqual((status, result["error"]), (404, "unknown_game"), repr(value))
        for action in ("answer", "next", "state"):
            status, result = self.call(action, {})
            self.assertEqual(status, 404)
            status, result = self.call(action, {"game": token})
            self.assertEqual(status, 200 if action == "state" else 400, action)
            for raw in (b"", b"[]", b"null", b"3", b"{", b'"tekst"', b"\xff\xfe", b"[" * 400):
                status, result = self.call(action, raw=raw)
                self.assertEqual(status, 400, (action, raw[:10]))
        # Na al die onzin is er niets aan het spel veranderd.
        self.assertEqual(json.dumps(self.secret_state(token), sort_keys=True), clean)
        self.assertEqual(self.call("answer", method="GET", query="game=" + token)[0], 405)
        self.assertEqual(self.call("bestaat-niet", {})[0], 404)
        # Extra velden bij "new" doen niets.
        self.ok("new", {"questions": 1, "answer": [0] * 10, "total": 1})

    def test_unknown_and_foreign_games(self):
        status, result = self.call("state", {"game": "x" * 32})
        self.assertEqual((status, result["error"]), (404, "unknown_game"))
        game, token = self.new()
        # Een kaartje van de quiz werkt niet bij een ander spel.
        status, result = self.call("state", {"game": token}, spel="memory")
        self.assertIn(status, (404,))

    # -- een heel spel ------------------------------------------------------

    def play(self, seconds, good=10):
        """Speel een heel spel; ``good`` vragen goed, ``seconds`` per vraag."""
        game, token = self.new()
        result = None
        for number in range(10):
            if number:
                self.ok("next", {"game": token, "seq": number})
            self.now += seconds
            choice = self.right(token) if number < good else self.wrong(token)
            result = self.ok("answer", {"game": token, "seq": number, "choice": choice})
            self.now += 2       # nakijken telt niet mee voor de tijd
        return token, result

    def test_full_game_score_and_leaderboard(self):
        token, result = self.play(4)
        self.assertTrue(result["finished"])
        self.assertEqual((result["points"], result["good"], result["ms"]), (1400, 10, 40000))
        self.assertEqual((result["rank"], result["can_save"], result["board"]), (1, True, "quiz-10"))
        self.assertEqual([row["right"] for row in result["review"]], [True] * 10)
        state = self.secret_state(token)
        self.assertEqual(state["result"]["sort"], [-1400, 40000])
        for row, question in zip(result["review"], state["questions"]):
            self.assertEqual(row["solution"], question["options"][question["answer"]])

        saved = self.ok("score", {"game": token, "name": "Tapper"})
        self.assertEqual(saved["rank"], 1)
        self.assertEqual(saved["scores"][0]["name"], "Tapper")
        self.assertEqual((saved["scores"][0]["points"], saved["scores"][0]["ms"]), (1400, 40000))
        self.assertEqual(self.call("score", {"game": token, "name": "Nog eens"})[0], 409)

        # Evenveel punten in minder tijd komt erboven; minder punten komt eronder.
        quick, result = self.play(3.7)
        self.assertEqual((result["points"], result["ms"], result["rank"]), (1400, 37000, 1))
        self.assertEqual(self.ok("score", {"game": quick, "name": "Vlot"})["rank"], 1)
        less, result = self.play(1, good=9)
        self.assertEqual((result["points"], result["rank"]), (9 * 147, 3))
        self.assertEqual(self.ok("score", {"game": less, "name": "Negen"})["rank"], 3)
        board = self.ok("scores", query="bord=quiz-10")
        self.assertEqual([row["name"] for row in board["scores"]], ["Vlot", "Tapper", "Negen"])
        self.assertEqual(sorted(board["scores"][0]), ["at", "ms", "name", "points"])
        self.assertEqual(self.call("scores", query="bord=iets-anders")[0], 400)

        # Na afloop: de stand laat het overzicht zien en er kan niets meer.
        state = self.ok("state", {"game": token})
        self.assertEqual((state["phase"], state["finished"], state["score_saved"], state["can_save"]),
                         ("klaar", True, True, False))
        self.assertEqual(len(state["review"]), 10)
        last = self.secret_state(token)["answers"][9]["choice"]
        status, result = self.call("answer", {"game": token, "seq": 9, "choice": (last + 1) % 4})
        self.assertEqual((status, result["error"]), (409, "game_over"))
        self.assertEqual(self.call("next", {"game": token, "seq": 9})[0], 409)
        # Het laatste antwoord nog eens sturen geeft dezelfde einduitslag.
        again = self.ok("answer", {"game": token, "seq": 9, "choice": last})
        self.assertEqual((again["replay"], again["finished"], again["points"]), (True, True, 1400))

    def test_score_before_the_end_is_refused(self):
        game, token = self.new()
        self.ok("answer", {"game": token, "seq": 0, "choice": 0})
        status, result = self.call("score", {"game": token, "name": "Te vroeg"})
        self.assertEqual((status, result["error"]), (409, "not_finished"))

    def test_too_fast_is_not_eligible(self):
        token, result = self.play(0.3)            # 10 vragen goed in 3 seconden: geen mens
        self.assertEqual(result["good"], 10)
        self.assertFalse(result["can_save"])
        self.assertFalse(self.secret_state(token)["result"]["ok"])
        status, saved = self.call("score", {"game": token, "name": "Robot"})
        self.assertEqual((status, saved["error"]), (422, "implausible"))
        self.assertEqual(self.ok("scores", query="bord=quiz-10")["scores"], [])
        # Net wel menselijk: gemiddeld 0,6 seconde.
        token, result = self.play(0.6)
        self.assertTrue(result["can_save"])

    def test_instant_answers_with_one_long_wait_are_not_eligible(self):
        # Negen goede antwoorden binnen een milliseconde en dan zes seconden
        # wachten: het gemiddelde klopt, maar geen mens leest zo snel.
        game, token = self.new()
        for seq in range(10):
            if seq:
                self.ok("next", {"game": token, "seq": seq})
            self.now += 0.001 if seq < 9 else 6.0
            result = self.ok("answer", {"game": token, "seq": seq, "choice": self.right(token)})
        self.assertEqual(result["good"], 10)
        self.assertGreaterEqual(result["ms"], qg.MIN_AVG_MS * qg.TOTAL)
        self.assertFalse(result["can_save"])
        status, saved = self.call("score", {"game": token, "name": "Robot"})
        self.assertEqual((status, saved["error"]), (422, "implausible"))
        # Twee keer razendsnel goed gokken mag wel.
        game, token = self.new()
        for seq in range(10):
            if seq:
                self.ok("next", {"game": token, "seq": seq})
            self.now += 0.1 if seq < 2 else 2.0
            result = self.ok("answer", {"game": token, "seq": seq, "choice": self.right(token)})
        self.assertTrue(result["can_save"])

    # -- te weinig bieren ---------------------------------------------------

    def test_empty_or_small_beer_file(self):
        small = {"bieren": FIXTURE["bieren"][:2]}
        bare = {"bieren": [{"naam": "Kaal %d" % i} for i in range(30)]}
        for data in ({"bieren": []}, {}, small, bare, "kapot"):
            self.write_data(data)
            self.assertFalse(self.ok("info")["playable"])
            status, result = self.call("new", {})
            self.assertEqual((status, result["error"]), (400, "no_data"), data)
        with open(self.data_file, "w", encoding="utf-8") as handle:
            handle.write("{dit is geen json")
        self.assertFalse(self.ok("info")["playable"])
        self.assertEqual(self.call("new", {})[0], 400)
        # Alleen namen en alcohol is genoeg voor een (eenzijdige) quiz.
        self.write_data({"bieren": [{"naam": "Bier %d" % i, "alcohol": 4 + i * 0.5} for i in range(12)]})
        self.assertTrue(self.ok("info")["playable"])
        game = self.ok("new", {})
        kinds = set(q["kind"] for q in self.secret_state(game["game"])["questions"])
        self.assertEqual(kinds, set(["alcohol", "sterkst", "lichtst"]))


class QuizCgiTests(Base):
    """Via het echte CGI-bestand, als losse processen (zoals op de webserver)."""

    SPEL = "quiz"

    def test_cgi_round_trip(self):
        status, info, proc = self.cgi("info")
        self.assertEqual((status, info["playable"]), (200, True), proc.stderr)
        status, game, _ = self.cgi("new", {})
        self.assertEqual(status, 200)
        status, result, _ = self.cgi("answer", {"game": game["game"], "seq": 0, "choice": None})
        self.assertEqual((status, result["right"], result["seq"]), (200, False, 1))
        status, result, _ = self.cgi("answer", {"game": game["game"], "seq": 0, "choice": "x"})
        self.assertEqual(status, 400)

    def test_ten_identical_answers_count_once(self):
        status, game, _ = self.cgi("new", {})
        token = game["game"]
        for number in range(3):
            if number:
                self.assertEqual(self.cgi("next", {"game": token, "seq": number})[0], 200)
            state = self.secret_state(token)
            choice = state["questions"][number]["answer"]
            with ThreadPoolExecutor(10) as pool:
                results = list(pool.map(
                    lambda _: self.cgi("answer", {"game": token, "seq": number, "choice": choice}),
                    range(10)))
            summary = [(s, r.get("error"), r.get("replay")) for s, r, _ in results]
            accepted = [r for s, r, _ in results if s == 200 and not r["replay"]]
            self.assertEqual(len(accepted), 1, summary)
            for status, result, _ in results:
                # De rest is een herhaling (zelfde antwoord terug) of komt te laat (409).
                self.assertIn(status, (200, 409), summary)
                if status == 200:
                    self.assertEqual(result["points"], accepted[0]["points"])
            state = self.secret_state(token)
            self.assertEqual((state["seq"], len(state["answers"])), (number + 1, number + 1))
            self.assertEqual(state["points"], accepted[0]["points"])

    def test_ten_different_answers_only_one_counts(self):
        """Alle vier de antwoorden tegelijk proberen levert niets op: een telt."""
        status, game, _ = self.cgi("new", {})
        token = game["game"]
        with ThreadPoolExecutor(10) as pool:
            results = list(pool.map(
                lambda i: self.cgi("answer", {"game": token, "seq": 0, "choice": i % 4}), range(10)))
        accepted = [r for s, r, _ in results if s == 200 and not r["replay"]]
        self.assertEqual(len(accepted), 1, [(s, r.get("error")) for s, r, _ in results])
        state = self.secret_state(token)
        self.assertEqual(len(state["answers"]), 1)
        self.assertEqual(state["answers"][0]["choice"], accepted[0]["choice"])
        for status, result, _ in results:
            self.assertIn(status, (200, 409))
            if status == 200:        # alleen wie hetzelfde koos krijgt de uitslag te zien
                self.assertEqual(result["choice"], accepted[0]["choice"])
            else:
                self.assertNotIn("correct", json.dumps(result.get("state", {}).get("question")))


if __name__ == "__main__":
    unittest.main()
