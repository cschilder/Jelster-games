# -*- coding: utf-8 -*-
"""Instellingen voor de Jelster mini-spelletjes.

Alles hier is bewust simpel gehouden: alleen de standaardbibliotheek van
Python, zodat het op gedeelde hosting (Strato) zonder pip werkt.

Wil je iets aanpassen zonder dit bestand te wijzigen? Maak dan naast dit
bestand een ``config_local.py`` met alleen de regels die je wilt overschrijven,
bijvoorbeeld::

    VAR_DIR = "/home/strato/http/power/rid/12/34/5123456/htdocs/jelster-prive"
"""
import os

APP_DIR = os.path.dirname(os.path.abspath(__file__))
SITE_DIR = os.path.dirname(APP_DIR)

# Inhoud van het spel (bieren + spreuken).
DATA_FILE = os.path.join(SITE_DIR, "_data", "spreuken.json")

# Map waarin de server de spelstand en de highscores bewaart. Deze map mag
# NOOIT via de browser leesbaar zijn (zie de handleiding, stap "Beveiliging").
VAR_DIR = os.environ.get("JELSTER_VAR_DIR") or os.path.join(SITE_DIR, "_var")

# Aantal paren waaruit de speler mag kiezen. Formaten waarvoor te weinig
# spreuken beschikbaar zijn, worden automatisch verborgen.
PAIR_OPTIONS = (6, 8, 10, 12, 15, 18)
DEFAULT_PAIRS = 8

# Spelvormen: "spreuk" = twee dezelfde spreuken zoeken,
#             "bier"   = de spreuk bij de juiste biernaam zoeken.
MODES = ("spreuk", "bier")

# Een spel dat langer dan dit niet is aangeraakt, wordt opgeruimd.
GAME_TTL_SECONDS = 6 * 60 * 60

# Highscores: zoveel bewaren per bord, zoveel tonen.
SCORES_KEEP = 100
SCORES_SHOW = 10
NAME_MAX_LENGTH = 20

# Sneller dan dit gemiddeld per omgedraaide kaart kan een mens niet lezen en
# tikken; zulke scores komen niet op de ranglijst.
MIN_MS_PER_FLIP = 250

# Eenvoudige rem per bezoeker (per IP-adres, alleen als hash bewaard).
RATE_WINDOW_SECONDS = 60
RATE_LIMITS = {
    "new": 20,      # nieuwe spellen per minuut
    "flip": 240,    # omgedraaide kaarten per minuut
    "score": 10,    # ingestuurde scores per minuut
    "read": 240,    # opvragen van stand / ranglijst per minuut
}

# Grootste aanvraag die de server wil lezen (bytes).
MAX_BODY_BYTES = 2048

try:  # pragma: no cover - optioneel bestand
    from config_local import *  # noqa: F401,F403
except ImportError:
    pass
