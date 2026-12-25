#!/usr/bin/python3
# -*- coding: utf-8 -*-
"""CGI-ingang van alle Jelster-spelletjes.

De webserver (Apache bij Strato) start dit bestand voor ieder verzoek. Het
leest het verzoek uit de omgeving, laat ``_app/webapi.py`` het werk doen en
print het antwoord.

Checklist als je hier een "500 Internal Server Error" krijgt:
  1. bestandsrechten 755 (rwxr-xr-x) op dit bestand;
  2. regeleinden in Unix-formaat (LF), dus uploaden in tekst/ASCII-modus of
     vanuit Git, niet met Windows-regeleinden (CRLF);
  3. de eerste regel wijst naar een bestaande Python 3.
"""
import os
import sys

# Staat de spelcode (de map "_app") ergens anders dan dit bestand verwacht?
# Vul dan hier het volledige pad naar de map met de site in, bijvoorbeeld
#   SITE_DIR = "/home/www/jelster-games"
# Leeg laten = zelf zoeken (werkt voor de indelingen uit de handleiding).
SITE_DIR = ""


class _Ambiguous(Exception):
    pass


def _find_app_dir():
    """Zoek de map ``_app``: naast de map van dit bestand, of (als dit bestand
    in de cgi-bin van Strato staat) in een van de mappen ernaast."""
    here = os.path.dirname(os.path.abspath(__file__))
    parent = os.path.dirname(here)
    for path in (os.environ.get("JELSTER_APP_DIR"),
                 os.path.join(SITE_DIR, "_app") if SITE_DIR else None,
                 os.path.join(parent, "_app")):
        if path and os.path.isfile(os.path.join(path, "webapi.py")):
            return path
    found = []
    try:
        for name in sorted(os.listdir(parent)):
            path = os.path.join(parent, name, "_app")
            if os.path.isfile(os.path.join(path, "webapi.py")):
                found.append(path)
    except OSError:
        pass
    if len(found) > 1:
        # Twee kopieen van de site (bijvoorbeeld een reservekopie): niet gokken.
        raise _Ambiguous()
    return found[0] if found else None


def _respond(status, headers, body):
    reasons = {200: "OK", 400: "Bad Request", 404: "Not Found", 405: "Method Not Allowed",
               409: "Conflict", 413: "Payload Too Large", 415: "Unsupported Media Type",
               422: "Unprocessable Entity", 429: "Too Many Requests",
               500: "Internal Server Error"}
    out = sys.stdout.buffer
    lines = ["Status: %d %s" % (status, reasons.get(status, "OK"))]
    lines.extend("%s: %s" % pair for pair in headers)
    lines.append("Content-Length: %d" % len(body))
    out.write(("\r\n".join(lines) + "\r\n\r\n").encode("ascii"))
    if os.environ.get("REQUEST_METHOD", "GET").upper() != "HEAD":
        out.write(body)
    out.flush()


def _fail(message):
    body = ('{"ok":false,"error":"server","message":"%s"}' % message).encode("utf-8")
    _respond(500, [("Content-Type", "application/json; charset=utf-8"),
                   ("Cache-Control", "no-store")], body)


def main():
    if sys.version_info < (3, 6):
        _fail("Python 3.6 of nieuwer is nodig.")
        return
    try:
        app_dir = _find_app_dir()
    except _Ambiguous:
        _fail("Er staan meerdere kopieen van de spelletjes op de server. "
              "Vul SITE_DIR in bovenaan het .cgi-bestand.")
        return
    if app_dir is None:
        _fail("De map _app is niet gevonden. Vul SITE_DIR in bovenaan het .cgi-bestand.")
        return
    sys.path.insert(0, app_dir)
    try:
        import config
        import webapi
    except Exception:  # noqa: BLE001 - alles melden als nette fout
        _log_error(None)
        _fail("De spelcode (_app) kon niet geladen worden.")
        return

    env = os.environ
    try:
        length = int(env.get("CONTENT_LENGTH") or 0)
    except ValueError:
        length = 0
    body = b""
    if length > 0:
        # Nooit meer lezen dan nodig; te grote verzoeken wijst webapi af.
        body = sys.stdin.buffer.read(min(length, config.MAX_BODY_BYTES + 1))
    try:
        status, headers, payload = webapi.handle(
            env.get("REQUEST_METHOD", "GET"),
            env.get("QUERY_STRING", ""),
            body,
            env.get("CONTENT_TYPE", ""),
            env.get("REMOTE_ADDR", ""),
        )
    except Exception:  # noqa: BLE001
        _log_error(config)
        _fail("Er ging iets mis op de server.")
        return
    _respond(status, headers, payload)


def _log_error(config):
    """Schrijf de foutmelding naar het foutenlogboek van de webserver en,
    als dat kan, naar ``_var/fouten.log`` (nooit naar de bezoeker)."""
    import traceback
    text = traceback.format_exc()
    try:
        sys.stderr.write(text.encode("ascii", "backslashreplace").decode("ascii"))
    except Exception:  # noqa: BLE001
        pass
    if config is None:
        return
    try:
        from storage import secret_root
        path = os.path.join(secret_root(config.VAR_DIR), "fouten.log")
        mode = "a"
        if os.path.exists(path) and os.path.getsize(path) > 200000:
            mode = "w"
        import time
        with open(path, mode, encoding="utf-8", errors="replace") as handle:
            handle.write("--- %s\n%s\n" % (time.strftime("%Y-%m-%d %H:%M:%S"), text))
    except Exception:  # noqa: BLE001
        pass


if __name__ == "__main__":
    main()
