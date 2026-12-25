# Jelster Games

Mini-spelletjes rond de bieren van brouwerij Jelster. Het eerste spel is een
**memory** met de spreuken van de bieren.

<img src="docs/img/telefoon-spelen.png" alt="Jelster Memory op een telefoon" width="260"> <img src="docs/img/telefoon-bier-bij-spreuk.png" alt="De spelvorm bier bij spreuk" width="260">

- **HTML + Python**: gewone pagina's, opmaak met het
  [Vanilla framework](https://vanillaframework.io), een kleine Python-server
  (CGI, alleen de standaardbibliotheek) die past op gedeelde hosting bij Strato.
- **Eerlijk**: de server kent de kaarten, de browser niet. Beurten, tijd en
  ranglijst worden op de server bijgehouden.
- **Elk scherm**: telefoon, tablet en computer, staand en liggend.

## Snel starten

```
python3 dev_server.py
```

Open daarna <http://localhost:8000/>. Meer is er niet nodig (Python 3.6 of
nieuwer).

## Verder lezen

**[docs/HANDLEIDING.md](docs/HANDLEIDING.md)** — stap voor stap, met
afbeeldingen: hoe het werkt, de spreuken invullen, op Strato zetten, wat er
tegen vals spelen is gedaan en welke spelletjes hierna kunnen.

## Tests

```
python3 -m unittest discover -s tests -v
```

## Licenties

Het Vanilla framework (`site/static/css/vanilla.min.css`) is van Canonical en
valt onder de LGPL-3.0. De namen en spreuken van de bieren zijn van brouwerij
Jelster.
