# -*- coding: utf-8 -*-
"""Tests voor de ranglijst van Laatste Ronde (snelste tijd per hoofdstuk)."""
import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from helpers import Base

import spel_ronde as ro


class RondeTests(Base):
    SPEL = "ronde"

    def play(self, level, seconds, ms=None, geheim=0):
        token = self.ok("new", {"level": level})["game"]
        self.now += seconds
        return token, self.ok("klaar", {"game": token, "ms": int(seconds * 1000) if ms is None else ms,
                                        "geheim": geheim})

    def test_time_goes_on_the_board_of_its_chapter(self):
        token, result = self.play(3, 90, geheim=2)
        self.assertEqual((result["board"], result["rank"], result["can_save"]), ("h3", 1, True))
        saved = self.ok("score", {"game": token, "name": "Kees"})
        self.assertEqual(saved["scores"][0]["name"], "Kees")
        self.assertEqual(saved["scores"][0]["ms"], 90000)
        self.assertEqual(saved["scores"][0]["geheim"], 2)
        self.assertEqual(self.ok("scores", query="bord=h3")["scores"][0]["ms"], 90000)
        self.assertEqual(self.ok("scores", query="bord=h4")["scores"], [])

    def test_fastest_time_is_first(self):
        for name, seconds in (("Traag", 200), ("Snel", 60), ("Midden", 120)):
            token, _ = self.play(1, seconds)
            self.ok("score", {"game": token, "name": name})
        names = [row["name"] for row in self.ok("scores", query="bord=h1")["scores"]]
        self.assertEqual(names, ["Snel", "Midden", "Traag"])

    def test_time_shorter_than_the_server_measured_is_refused(self):
        # 40 seconden op de klok van de server, maar de browser beweert 20.
        token, result = self.play(2, 40, ms=20000)
        self.assertTrue(result["can_save"])     # korter spelen dan de klok mag (pauze)
        # Andersom mag niet: meer speeltijd melden dan er verstreken is, of te snel.
        token, result = self.play(2, 40, ms=90000)
        self.assertFalse(result["can_save"])
        self.assertFalse(result["geldig"])
        self.assertEqual(self.call("score", {"game": token, "name": "Valsspeler"})[0], 422)
        token, result = self.play(2, 5)
        self.assertFalse(result["can_save"])
        self.assertEqual(self.call("score", {"game": token, "name": "Flits"})[0], 422)
        self.assertEqual(self.ok("scores", query="bord=h2")["scores"], [])

    def test_a_game_counts_once_and_keeps_its_first_time(self):
        token, first = self.play(1, 100)
        again = self.ok("klaar", {"game": token, "ms": 16000, "geheim": 0})
        self.assertEqual(again["ms"], 100000)
        self.ok("score", {"game": token, "name": "Een"})
        self.assertEqual(self.call("score", {"game": token, "name": "Twee"})[0], 409)

    def test_bad_requests(self):
        for level in (0, ro.LEVELS + 1, "1", None, 1.5, True):
            self.assertEqual(self.call("new", {"level": level})[0], 400, level)
        token = self.ok("new", {"level": 1})["game"]
        self.now += 60
        for ms in (0, -5, "60000", None, 1.5, ro.MAX_MS + 1):
            self.assertEqual(self.call("klaar", {"game": token, "ms": ms})[0], 400, ms)
        self.assertEqual(self.call("klaar", {"game": token, "ms": 60000, "geheim": 3})[0], 400)
        self.assertEqual(self.call("klaar", {"game": "bestaatniet", "ms": 60000})[0], 404)
        self.assertEqual(self.call("scores", query="bord=h99")[0], 400)
        self.assertEqual(self.call("score", {"game": token, "name": "Te vroeg"})[0], 409)


if __name__ == "__main__":
    unittest.main()
