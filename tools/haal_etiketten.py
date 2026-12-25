#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Haal de productfoto's van jelster.nl op als etiketplaatjes.

Dit script draai je ZELF, een keer, op je eigen computer. Het doet drie dingen:

1. het kijkt in ``site/_data/bieren.json`` welke bieren een adres ("bron") op
   jelster.nl hebben;
2. het haalt per bier de hoofdfoto van die productpagina op en zet hem in
   ``site/static/img/etiketten/`` (bestandsnaam = naam van het bier);
3. het vult die bestandsnaam in bij "afbeelding" in ``bieren.json``.

Daarna heeft Memory de spelvorm "Etiket bij spreuk" en gebruikt de
schuifpuzzel de plaatjes.

LET OP: de foto's zijn van de brouwerij. Gebruik dit alleen als je die
plaatjes mag gebruiken (je bent zelf van de brouwerij of je hebt toestemming).
Daarom staan de plaatjes ook niet in dit project zelf.

Gebruik:
    python3 tools/haal_etiketten.py            # alles ophalen
    python3 tools/haal_etiketten.py --proef    # alleen laten zien wat er zou gebeuren
"""
import argparse
import json
import os
import re
import sys
import time
import unicodedata
import urllib.error
import urllib.parse
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
SITE = os.path.join(os.path.dirname(HERE), "site")
DATA_FILE = os.path.join(SITE, "_data", "bieren.json")
LABEL_DIR = os.path.join(SITE, "static", "img", "etiketten")
API = "https://jelster.nl/wp-json/wp/v2/product?slug=%s&_embed=wp:featuredmedia&_fields=slug,_links,_embedded"
ALLOWED_HOST = "jelster.nl"
TYPES = {"image/png": ".png", "image/jpeg": ".jpg", "image/webp": ".webp"}
MAX_BYTES = 5 * 1024 * 1024
AGENT = "Mozilla/5.0 (compatible; etiketten-ophalen)"


def fetch(url, tries=3):
    """Haal een adres op (alleen jelster.nl). Geeft (inhoud, soort)."""
    if urllib.parse.urlsplit(url).hostname not in (ALLOWED_HOST, "www." + ALLOWED_HOST):
        raise ValueError("onverwacht adres: %s" % url)
    last = None
    for attempt in range(tries):
        try:
            request = urllib.request.Request(url, headers={"User-Agent": AGENT})
            with urllib.request.urlopen(request, timeout=60) as response:
                return response.read(MAX_BYTES + 1), response.headers.get_content_type()
        except (urllib.error.URLError, OSError) as exc:
            last = exc
            time.sleep(2 * (attempt + 1))
    raise last


def file_name(beer_name):
    """'Koekje er bij?' -> 'koekje-er-bij'"""
    plain = unicodedata.normalize("NFKD", beer_name).encode("ascii", "ignore").decode("ascii")
    return re.sub(r"[^a-z0-9]+", "-", plain.lower()).strip("-") or "bier"


def slug_of(source):
    """'https://jelster.nl/product/witwasser/' -> 'witwasser'"""
    parts = urllib.parse.urlsplit(source)
    if parts.hostname not in (ALLOWED_HOST, "www." + ALLOWED_HOST):
        return None
    pieces = [p for p in parts.path.split("/") if p]
    if len(pieces) == 2 and pieces[0] == "product" and re.match(r"^[a-z0-9_%-]+$", pieces[1], re.I):
        return pieces[1]
    return None


def main():
    parser = argparse.ArgumentParser(description="Etiketplaatjes ophalen van jelster.nl")
    parser.add_argument("--proef", action="store_true", help="niets opslaan, alleen laten zien")
    parser.add_argument("--opnieuw", action="store_true", help="ook bieren die al een plaatje hebben")
    args = parser.parse_args()

    with open(DATA_FILE, "r", encoding="utf-8-sig") as handle:
        data = json.load(handle)
    os.makedirs(LABEL_DIR, exist_ok=True)
    done = skipped = failed = 0

    for beer in data.get("bieren", []):
        name = beer.get("naam", "")
        slug = slug_of(beer.get("bron") or "")
        if not name or not slug:
            skipped += 1
            continue
        current = beer.get("afbeelding") or ""
        if current and os.path.isfile(os.path.join(LABEL_DIR, current)) and not args.opnieuw:
            skipped += 1
            continue
        try:
            body, _ = fetch(API % urllib.parse.quote(slug))
            product = json.loads(body.decode("utf-8"))
            media = product[0]["_embedded"]["wp:featuredmedia"][0]
            image_url = media["source_url"]
            if args.proef:
                print("%-34s %s" % (name, image_url))
                done += 1
                continue
            image, kind = fetch(image_url)
            if kind not in TYPES or len(image) > MAX_BYTES:
                raise ValueError("geen bruikbaar plaatje (%s)" % kind)
            target = file_name(name) + TYPES[kind]
            with open(os.path.join(LABEL_DIR, target), "wb") as handle:
                handle.write(image)
            beer["afbeelding"] = target
            print("%-34s -> %s" % (name, target))
            done += 1
        except Exception as exc:  # noqa: BLE001 - een bier overslaan mag
            print("%-34s MISLUKT: %s" % (name, exc), file=sys.stderr)
            failed += 1
        time.sleep(0.5)     # rustig aan voor de server van de brouwerij

    if not args.proef and done:
        with open(DATA_FILE, "w", encoding="utf-8") as handle:
            json.dump(data, handle, ensure_ascii=False, indent=2)
            handle.write("\n")
    print("\nKlaar: %d opgehaald, %d overgeslagen, %d mislukt." % (done, skipped, failed))
    if done and not args.proef:
        print("De plaatjes staan in site/static/img/etiketten/ en bieren.json is bijgewerkt.")


if __name__ == "__main__":
    main()
