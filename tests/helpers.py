# -*- coding: utf-8 -*-
"""Gedeeld gereedschap voor de tests van alle spelletjes.

De tests gebruiken verzonnen bieren en een tijdelijke map, zodat de echte
gegevens en ranglijsten nooit geraakt worden.
"""
import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
SITE = os.path.join(os.path.dirname(HERE), "site")
APP = os.path.join(SITE, "_app")
CGI = os.path.join(SITE, "api", "jelster.cgi")
if APP not in sys.path:
    sys.path.insert(0, APP)

import config  # noqa: E402
import webapi  # noqa: E402

STYLES = ["Blond", "IPA", "Stout", "Tripel", "Witbier", "Porter", "Sour", "Weizen"]
# 24 verzonnen bieren met elk een eigen spreuk, stijl, alcohol en ibu.
FIXTURE = {"bieren": [
    {"naam": "Testbier %02d" % i, "spreuk": "Testspreuk nummer %02d" % i,
     "stijl": STYLES[i % len(STYLES)], "alcohol": 3.0 + i * 0.4, "ibu": 10 + i * 3}
    for i in range(1, 25)]}


class Base(unittest.TestCase):
    """Zet voor elke test een lege opslagmap en een eigen bierbestand klaar."""

    SPEL = "memory"
    fixture = FIXTURE

    def setUp(self):
        self.tmp = tempfile.mkdtemp(prefix="jelster-test-")
        self.data_file = os.path.join(self.tmp, "bieren.json")
        self.write_data(self.fixture)
        self.var_dir = os.path.join(self.tmp, "var")
        self.label_dir = os.path.join(self.tmp, "etiketten")
        os.mkdir(self.label_dir)
        self._old = (config.DATA_FILE, config.VAR_DIR, config.LABEL_DIR, dict(config.RATE_LIMITS))
        config.DATA_FILE = self.data_file
        config.VAR_DIR = self.var_dir
        config.LABEL_DIR = self.label_dir
        self.now = 1000000.0

    def tearDown(self):
        config.DATA_FILE, config.VAR_DIR, config.LABEL_DIR, limits = self._old
        config.RATE_LIMITS.clear()
        config.RATE_LIMITS.update(limits)
        shutil.rmtree(self.tmp, ignore_errors=True)

    def write_data(self, data):
        with open(self.data_file, "w", encoding="utf-8") as handle:
            json.dump(data, handle)

    def call(self, action, data=None, query="", method=None, address="10.0.0.1",
             content_type="application/json", spel=None, raw=None):
        """Roep de server aan zoals de browser dat doet -> (status, antwoord)."""
        method = method or ("POST" if (data is not None or raw is not None) else "GET")
        body = raw if raw is not None else (json.dumps(data).encode("utf-8") if data is not None else b"")
        spel = self.SPEL if spel is None else spel
        qs = ("spel=%s&" % spel if spel else "") + "action=" + action + ("&" + query if query else "")
        status, headers, payload = webapi.handle(method, qs, body, content_type, address, self.now)
        return status, json.loads(payload.decode("utf-8"))

    def ok(self, action, data=None, query="", **kwargs):
        """Als call(), maar de aanroep moet lukken; geeft alleen het antwoord."""
        status, result = self.call(action, data, query, **kwargs)
        self.assertEqual(status, 200, result)
        self.assertTrue(result["ok"])
        return result

    def game_files(self):
        root = os.path.join(self.var_dir, [n for n in os.listdir(self.var_dir) if n.startswith("s-")][0])
        return sorted(os.listdir(os.path.join(root, "games")))

    def secret_state(self, token):
        """De geheime stand van een spel (alleen de tests mogen dit)."""
        from storage import Store
        return Store(self.var_dir).game(token).data

    def cgi(self, action, data=None, query="", spel=None, method=None):
        """Voer het echte CGI-bestand uit als apart proces -> (status, antwoord, ruwe uitvoer)."""
        spel = self.SPEL if spel is None else spel
        body = json.dumps(data).encode("utf-8") if data is not None else b""
        env = dict(os.environ)
        env.update({
            "REQUEST_METHOD": method or ("POST" if data is not None else "GET"),
            "QUERY_STRING": ("spel=%s&" % spel if spel else "") + "action=" + action + ("&" + query if query else ""),
            "CONTENT_TYPE": "application/json", "CONTENT_LENGTH": str(len(body)),
            "REMOTE_ADDR": "10.0.0.9", "JELSTER_VAR_DIR": self.var_dir,
            "JELSTER_TEST_DATA_FILE": self.data_file, "JELSTER_TEST_LABEL_DIR": self.label_dir,
            "PYTHONPATH": HERE,
        })
        proc = subprocess.run([sys.executable, CGI], input=body, env=env,
                              stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=60)
        head, _, payload = proc.stdout.partition(b"\r\n\r\n")
        status = int(head.split(b"\r\n")[0].split()[1])
        return status, json.loads(payload.decode("utf-8")), proc
