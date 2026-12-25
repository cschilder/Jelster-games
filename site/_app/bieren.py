# -*- coding: utf-8 -*-
"""Het bierbestand (``_data/bieren.json``) inlezen en opschonen.

Alle spelletjes gebruiken dezelfde lijst. Een bier ziet er na het inlezen
altijd zo uit (ontbrekende gegevens zijn ``""`` of ``None``)::

    {"naam": "Witwasser", "spreuk": "Orange is the new wit",
     "stijl": "Witbier", "alcohol": 5.5, "ibu": 16, "afbeelding": ""}
"""
import json
import os

IMAGE_CHARS = "abcdefghijklmnopqrstuvwxyz0123456789-_."
IMAGE_TYPES = (".png", ".jpg", ".jpeg", ".webp", ".svg")


def clean_text(value, max_length=160):
    """Maak van een waarde een nette, korte regel tekst."""
    if not isinstance(value, str):
        return ""
    return " ".join(value.split())[:max_length]


def _number(value, lowest, highest):
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return None
    if value != value or value < lowest or value > highest:   # ook NaN eruit
        return None
    return value


def clean_image(value):
    """Alleen een kale bestandsnaam met veilige tekens, anders ``""``."""
    if not isinstance(value, str):
        return ""
    name = value.strip().lower()
    if not name or len(name) > 80 or name.startswith("."):
        return ""
    if not all(ch in IMAGE_CHARS for ch in name) or ".." in name:
        return ""
    if not name.endswith(IMAGE_TYPES):
        return ""
    return name


def from_raw(raw):
    """Maak van de inhoud van ``bieren.json`` een nette lijst bieren.

    Bieren zonder naam, met ``"actief": false`` of met een naam die al
    voorkwam worden overgeslagen.
    """
    beers = []
    seen = set()
    items = raw.get("bieren") if isinstance(raw, dict) else None
    if not isinstance(items, list):
        return beers
    for item in items:
        if not isinstance(item, dict) or item.get("actief") is False:
            continue
        name = clean_text(item.get("naam"), 60)
        if not name or name.casefold() in seen:
            continue
        seen.add(name.casefold())
        alcohol = _number(item.get("alcohol"), 0, 80)
        ibu = _number(item.get("ibu"), 0, 1000)
        beers.append({
            "naam": name,
            "spreuk": clean_text(item.get("spreuk")),
            "stijl": clean_text(item.get("stijl"), 60),
            "alcohol": None if alcohol is None else round(float(alcohol), 2),
            "ibu": None if ibu is None else int(round(ibu)),
            "afbeelding": clean_image(item.get("afbeelding")),
        })
    return beers


def load(path):
    """Lees het bierbestand. Een kapot of ontbrekend bestand geeft ``[]``."""
    try:
        # utf-8-sig: Kladblok van Windows zet soms een onzichtbaar teken (BOM)
        # vooraan; dat mag het spel niet breken.
        with open(path, "r", encoding="utf-8-sig") as handle:
            raw = json.load(handle)
    except (OSError, ValueError, RecursionError):
        return []
    return from_raw(raw)


def with_slogan(beers):
    """De bieren die in een spreukenspel kunnen meedoen.

    Dubbele spreuken worden overgeslagen, net als een spreuk die gelijk is
    aan een biernaam: anders zijn er kaarten die er hetzelfde uitzien maar
    geen paar vormen.
    """
    names = set(b["naam"].casefold() for b in beers)
    seen = set()
    result = []
    for beer in beers:
        key = beer["spreuk"].casefold()
        if not key or key in seen or key in names:
            continue
        seen.add(key)
        result.append(beer)
    return result


def with_image(beers, label_dir):
    """De bieren waarvan het plaatje echt op de server staat."""
    return [b for b in beers
            if b["afbeelding"] and os.path.isfile(os.path.join(label_dir, b["afbeelding"]))]
