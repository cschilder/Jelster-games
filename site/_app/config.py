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

# Inhoud van de spelletjes: de bieren met hun spreuk, stijl en alcohol.
DATA_FILE = os.path.join(SITE_DIR, "_data", "bieren.json")

# Plaatjes van etiketten (alleen nodig voor de spelvorm "Etiket bij spreuk"
# en voor de schuifpuzzel). De bestandsnaam staat per bier in bieren.json.
LABEL_DIR = os.path.join(SITE_DIR, "static", "img", "etiketten")

# Map waarin de server de spelstand en de ranglijsten bewaart. Deze map mag
# NOOIT via de browser leesbaar zijn (zie de handleiding, stap "Beveiliging").
VAR_DIR = os.environ.get("JELSTER_VAR_DIR") or os.path.join(SITE_DIR, "_var")

# De spelletjes. Bij elke naam hoort een bestand _app/spel_<naam>.py. Een
# naam weghalen zet dat spel uit (de pagina zelf moet je dan ook weghalen).
GAMES = ("memory", "quiz", "raad", "sterker", "woordzoeker", "schuif", "ronde")

# --- Memory -----------------------------------------------------------------
# Aantal paren waaruit de speler mag kiezen. Formaten waarvoor te weinig
# spreuken beschikbaar zijn, worden automatisch verborgen.
PAIR_OPTIONS = (6, 8, 10, 12, 15, 18)
DEFAULT_PAIRS = 8
# Spelvormen: "spreuk" = twee dezelfde spreuken zoeken,
#             "bier"   = de spreuk bij de juiste biernaam zoeken,
#             "etiket" = de spreuk bij het juiste etiket zoeken (met plaatjes).
MODES = ("spreuk", "bier", "etiket")
# Samen op een tablet: zoveel spelers kunnen om de beurt spelen.
MAX_PLAYERS = 4
# Het bord van de dag: iedereen speelt die dag met dezelfde bieren.
DAILY_PAIRS = 10
DAILY_MODE = "bier"
DAILY_KEEP_DAYS = 30
# Sneller dan dit gemiddeld per omgedraaide kaart kan een mens niet lezen en
# tikken; zulke scores komen niet op de ranglijst.
MIN_MS_PER_FLIP = 250

# --- Voor alle spelletjes ---------------------------------------------------
# Een spel dat langer dan dit niet is aangeraakt, wordt opgeruimd.
GAME_TTL_SECONDS = 6 * 60 * 60

# Ranglijsten: zoveel bewaren per bord, zoveel tonen.
SCORES_KEEP = 100
SCORES_SHOW = 10
NAME_MAX_LENGTH = 20

# Eenvoudige rem per bezoeker (per netwerkadres, alleen als hash bewaard).
# Alleen wat bestanden aanmaakt wordt geteld. De getallen zijn ruim, zodat
# een heel gezelschap op dezelfde wifi (een adres) gewoon kan spelen.
RATE_WINDOW_SECONDS = 60
RATE_LIMITS = {
    "new": 120,     # nieuwe spellen per minuut
    "score": 30,    # ingestuurde scores per minuut
}

# Grootste aanvraag die de server wil lezen (bytes).
MAX_BODY_BYTES = 4096

try:  # pragma: no cover - optioneel bestand
    from config_local import *  # noqa: F401,F403
except ImportError:
    pass
