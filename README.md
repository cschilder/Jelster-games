# Jelster Games

Zes mini-spelletjes rond de bieren van brouwerij Jelster: **Memory**,
**Bierquiz**, **Raad het bier**, **Wat is sterker?**, **Woordzoeker** en
**Schuifpuzzel**.

Daarnaast **Laatste Ronde**: een 3D-avontuur in negen hoofdstukken dat helemaal in de browser draait (map `site/ronde/`).

![Overzicht van alle zes spelletjes](docs/img/alle-spellen.png)

- **HTML + Python**: gewone pagina's, opmaak met het
  [Vanilla framework](https://vanillaframework.io), een kleine Python-server
  (CGI, alleen de standaardbibliotheek) die past op gedeelde hosting bij Strato.
- **Eerlijk**: de server kent de antwoorden, de browser niet. Zetten, tijd en
  ranglijsten worden op de server bijgehouden.
- **Elk scherm**: telefoon, tablet en computer, staand en liggend.

## Snel starten (thuis)

```
python3 dev_server.py
```

Open daarna <http://localhost:8000/>. Meer is er niet nodig (Python 3.7 of
nieuwer).

## Op de server zetten

```
git clone https://github.com/cschilder/Jelster-games.git jelster-repo
cd jelster-repo
sh tools/installeer.sh ../jelster-games
```

Open daarna `https://<jouw-adres>/check.html`. De volledige uitleg staat in
hoofdstuk 5 van de handleiding.

## Verder lezen

- **[docs/HANDLEIDING.md](docs/HANDLEIDING.md)** — stap voor stap, met
  afbeeldingen: wat je krijgt, hoe het werkt, de bieren invullen, op Strato
  zetten en wat er tegen vals spelen is gedaan.
- **[docs/DOORLOOP.md](docs/DOORLOOP.md)** — doorloop van Laatste Ronde met
  een kaart en route per hoofdstuk (verklapt alles).
- **[docs/SPEL_MAKEN.md](docs/SPEL_MAKEN.md)** — zelf een spel toevoegen.

## Tests

```
python3 -m unittest discover -s tests
```

## Licenties

Het Vanilla framework (`site/static/css/vanilla.min.css`) is van Canonical en
valt onder de LGPL-3.0. De namen, spreuken en etiketten van de bieren zijn van
brouwerij Jelster; de etiketfoto's zitten daarom niet in dit project.
