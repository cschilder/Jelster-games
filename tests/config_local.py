# -*- coding: utf-8 -*-
"""Alleen voor de tests: laat het echte CGI-bestand de testgegevens gebruiken.

De tests zetten ``PYTHONPATH`` naar deze map; ``_app/config.py`` laadt dan dit
bestand als ``config_local``. Op de echte server bestaat dit bestand niet.
"""
import os

if os.environ.get("JELSTER_TEST_DATA_FILE"):
    DATA_FILE = os.environ["JELSTER_TEST_DATA_FILE"]
if os.environ.get("JELSTER_TEST_LABEL_DIR"):
    LABEL_DIR = os.environ["JELSTER_TEST_LABEL_DIR"]
