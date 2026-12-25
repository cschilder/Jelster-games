#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Lokale testserver: ``python3 dev_server.py`` en open http://localhost:8000/

Gedraagt zich zoals de Strato-server: gewone bestanden uit ``site/`` worden
zo verstuurd, ``*.cgi`` wordt als los Python-proces gestart (echte CGI), en de
mappen ``_app``, ``_data`` en ``_var`` zijn geblokkeerd (403), net als met de
.htaccess-bestanden op de echte server.

Alleen bedoeld om thuis uit te proberen, niet om het internet op te gaan.
"""
import argparse
import os
import posixpath
import subprocess
import sys
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import unquote, urlsplit

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "site")
DEV_VAR = os.path.join(os.path.dirname(os.path.abspath(__file__)), ".dev-var")
BLOCKED = ("_app", "_data", "_var")
CSP = ("default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; "
       "base-uri 'self'; form-action 'self'; frame-ancestors 'self'")


class Handler(SimpleHTTPRequestHandler):
    server_version = "JelsterDev/1.0"
    protocol_version = "HTTP/1.0"

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    # -- hulpjes ----------------------------------------------------------

    def _parts(self):
        url = urlsplit(self.path)
        clean = posixpath.normpath(unquote(url.path))
        parts = [p for p in clean.split("/") if p and p != "."]
        return url, parts

    def _is_blocked(self, parts):
        return any(p in BLOCKED or p.startswith(".") for p in parts)

    def _route(self):
        url, parts = self._parts()
        if ".." in parts or self._is_blocked(parts):
            self.send_error(403, "Forbidden")
            return True
        if parts and parts[-1].endswith(".cgi"):
            self._run_cgi(os.path.join(ROOT, *parts), url.query)
            return True
        return False

    def _run_cgi(self, script, query):
        if not os.path.isfile(script):
            self.send_error(404, "Not Found")
            return
        try:
            length = int(self.headers.get("Content-Length") or 0)
        except ValueError:
            length = 0
        body = self.rfile.read(length) if length > 0 else b""
        env = dict(os.environ)
        env.update({
            "GATEWAY_INTERFACE": "CGI/1.1",
            "REQUEST_METHOD": self.command,
            "QUERY_STRING": query,
            "CONTENT_TYPE": self.headers.get("Content-Type", ""),
            "CONTENT_LENGTH": str(len(body)),
            "REMOTE_ADDR": self.client_address[0],
            "SERVER_NAME": "localhost",
            "SCRIPT_FILENAME": script,
        })
        # Proefspellen en proefscores horen niet in de map die je uploadt.
        env.setdefault("JELSTER_VAR_DIR", DEV_VAR)
        proc = subprocess.run([sys.executable, script], input=body, env=env,
                              stdout=subprocess.PIPE, stderr=subprocess.PIPE)
        if proc.stderr:
            sys.stderr.write(proc.stderr.decode("utf-8", "replace"))
        head, _, payload = proc.stdout.partition(b"\r\n\r\n")
        status = 200
        headers = []
        for line in head.decode("latin-1").split("\r\n"):
            name, _, value = line.partition(":")
            if name.lower() == "status":
                status = int(value.strip().split()[0])
            elif name and name.lower() != "x-content-type-options":
                headers.append((name.strip(), value.strip()))
        if proc.returncode != 0 and not head:
            self.send_error(500, "CGI script failed")
            return
        self.send_response(status)
        for name, value in headers:
            self.send_header(name, value)
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(payload)

    # -- verzoeken --------------------------------------------------------

    def do_GET(self):
        if not self._route():
            super().do_GET()

    def do_HEAD(self):
        if not self._route():
            super().do_HEAD()

    def do_POST(self):
        if not self._route():
            self.send_error(405, "Method Not Allowed")

    def end_headers(self):
        # Tijdens het bouwen willen we altijd de nieuwste versie zien.
        if not self._sent_cache_header:
            self.send_header("Cache-Control", "no-store")
        # Dezelfde beveiligingsregels als site/.htaccess, zodat je lokaal
        # merkt als iets daardoor geblokkeerd zou worden.
        self.send_header("Content-Security-Policy", CSP)
        self.send_header("X-Content-Type-Options", "nosniff")
        super().end_headers()

    def send_header(self, keyword, value):
        if keyword.lower() == "cache-control":
            self._sent_cache_header = True
        super().send_header(keyword, value)

    def send_response(self, code, message=None):
        self._sent_cache_header = False
        super().send_response(code, message)

    def log_message(self, fmt, *args):
        if not getattr(self.server, "quiet", False):
            super().log_message(fmt, *args)


def main():
    global ROOT
    parser = argparse.ArgumentParser(description="Lokale testserver voor de Jelster-spelletjes")
    parser.add_argument("--port", type=int, default=8000)
    parser.add_argument("--host", default="127.0.0.1",
                        help="gebruik 0.0.0.0 om ook vanaf je telefoon (zelfde wifi) te testen")
    parser.add_argument("--quiet", action="store_true")
    parser.add_argument("--root", default=ROOT,
                        help="map die als website wordt getoond (standaard: site/)")
    args = parser.parse_args()
    ROOT = os.path.abspath(args.root)
    server = ThreadingHTTPServer((args.host, args.port), Handler)
    server.quiet = args.quiet
    print("Jelster testserver: http://%s:%d/  (stoppen met Ctrl+C)" % (args.host, args.port))
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print()


if __name__ == "__main__":
    main()
