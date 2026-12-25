# Jelster Memory — stap voor stap

Deze handleiding legt uit wat er gebouwd is, hoe het werkt en hoe je het op je
Strato-hosting zet. Je hoeft geen programmeur te zijn om hem te volgen.

**Inhoud**

1. [Wat je krijgt](#1-wat-je-krijgt)
2. [Hoe het werkt (en waarom je niet kunt afkijken)](#2-hoe-het-werkt-en-waarom-je-niet-kunt-afkijken)
3. [Thuis uitproberen](#3-thuis-uitproberen)
4. [De spreuken invullen en controleren](#4-de-spreuken-invullen-en-controleren)
5. [Op Strato zetten](#5-op-strato-zetten)
6. [Vals spelen: wat is dichtgezet en wat kan niemand voorkomen](#6-vals-spelen-wat-is-dichtgezet-en-wat-kan-niemand-voorkomen)
7. [Uiterlijk aanpassen](#7-uiterlijk-aanpassen)
8. [Mogelijkheden voor hierna](#8-mogelijkheden-voor-hierna)
9. [Problemen oplossen](#9-problemen-oplossen)

---

## 1. Wat je krijgt

Een memoryspel met de spreuken van de Jelster-bieren, dat werkt op telefoon,
tablet en computer.

| Telefoon | Tablet (liggend) |
|---|---|
| <img src="img/telefoon-spelen.png" alt="Het spel op een telefoon: 16 kaarten, twee omgedraaid" width="280"> | <img src="img/tablet-bier.png" alt="Het spel op een tablet met 30 kaarten in de spelvorm bier bij spreuk" width="520"> |

**Twee spelvormen**

- **Spreuk bij spreuk** — het klassieke memory: zoek twee keer dezelfde spreuk.
- **Bier bij spreuk** — voor kenners: op de ene kaart staat de spreuk, op de
  andere het bier dat erbij hoort. Groene kaarten zijn bieren, lichte kaarten
  zijn spreuken.

**Zes bordformaten**: 12, 16, 20, 24, 30 of 36 kaarten. Het spel kiest zelf de
indeling die het beste op het scherm past (staand of liggend).

<img src="img/telefoon-nieuw-spel.png" alt="Het venster Nieuw spel met de keuze voor spelvorm en aantal kaarten" width="280">

**Verder**

- Onder het bord staat de tekst van de laatst omgedraaide kaart nog eens
  groot. Handig op een klein scherm met veel kaarten.
- Een **ranglijst** per spelvorm en bordformaat: eerst telt het aantal beurten,
  daarna de tijd.
- Herlaad je de pagina of valt de verbinding weg, dan gaat het spel verder
  waar je was.
- Bedienbaar met toetsenbord (Tab, pijltjes, Enter) en met schermlezers.

| Gewonnen | Ranglijst |
|---|---|
| <img src="img/telefoon-gewonnen.png" alt="Het venster na het winnen met het invulveld voor je naam" width="280"> | <img src="img/telefoon-ranglijst.png" alt="De ranglijst van een bord" width="280"> |

De startpagina (`index.html`) is een overzicht waar later meer spelletjes een
eigen tegel krijgen:

<img src="img/overzicht.png" alt="De overzichtspagina Jelster Games met de tegel Memory" width="640">

---

## 2. Hoe het werkt (en waarom je niet kunt afkijken)

Bij de meeste memoryspelletjes op internet stuurt de server alle kaarten in één
keer naar de browser. Wie handig is, kijkt dan gewoon in de broncode waar alles
ligt. Hier gebeurt dat niet: **de server houdt de kaarten bij zich** en geeft
per tik precies één kaart prijs.

![Schema: de browser vraagt per tik om één kaart, de server kent de kaarten](img/schema-eerlijk-spelen.png)

### De onderdelen

Het hele project bestaat uit drie soorten bestanden:

| Onderdeel | Taal | Wat het doet |
|---|---|---|
| De pagina's | HTML | Wat je ziet: het bord, de knoppen, de vensters. |
| De opmaak | CSS: [Vanilla framework](https://vanillaframework.io) + `jelster.css` | Vanilla levert knoppen, vensters, meldingen, formulieren en navigatie. `jelster.css` voegt de Jelster-kleuren en de draaiende kaarten toe. |
| Het script | JavaScript (`memory.js`) | Tekent de dichte kaarten en vraagt de server wat erop staat. |
| De spelleider | Python | Schudt, bewaart de kaarten, telt beurten, meet de tijd, beheert de ranglijst. |

### De mappen

Alles wat naar Strato moet, zit in de map `site/`:

```
site/
├── index.html              overzicht van alle spelletjes
├── check.html              installatiecontrole (zie stap 5)
├── memory/index.html       het memoryspel
├── static/
│   ├── css/vanilla.min.css het Vanilla framework
│   ├── css/jelster.css     eigen opmaak
│   ├── js/memory.js        het spel in de browser
│   └── img/                logo, achterkant van de kaart
├── api/memory.cgi          ingang van de spelleider (Python)
├── _app/                   de spelregels (Python)        ← afgeschermd
├── _data/spreuken.json     de bieren en hun spreuken     ← afgeschermd
└── _var/                   spelstanden en ranglijst      ← afgeschermd
```

De drie mappen met een streepje ervoor zijn niet via de browser te openen. In
elk ervan staat een `.htaccess`-bestand dat de webserver opdraagt ze dicht te
houden.

Buiten `site/` staan alleen hulpmiddelen voor jezelf:

```
dev_server.py     testserver voor thuis
tests/            automatische tests van de spelregels
tools/css/        gereedschap om het Vanilla-stylesheet opnieuw te bouwen
docs/             deze handleiding
```

---

## 3. Thuis uitproberen

Je hebt alleen Python 3 nodig (3.6 of nieuwer). Er hoeft niets geïnstalleerd te
worden.

**Stap 1.** Open een terminal in de projectmap en start de testserver:

```
python3 dev_server.py
```

**Stap 2.** Open in je browser <http://localhost:8000/>.

**Stap 3.** Wil je het op je telefoon of tablet zien? Start de server zo:

```
python3 dev_server.py --host 0.0.0.0
```

en open op je telefoon (zelfde wifi) `http://<ip-adres-van-je-computer>:8000/`.

De testserver gedraagt zich net als Strato: hij start `memory.cgi` voor elk
verzoek als los programma en blokkeert de mappen `_app`, `_data` en `_var`.

**De automatische tests draaien** (controleren onder andere dat de server nooit
een dichte kaart verklapt):

```
python3 -m unittest discover -s tests -v
```

---

## 4. De spreuken invullen en controleren

Alle inhoud staat in één bestand: `site/_data/spreuken.json`. Per bier één
regel:

```json
{"naam": "Witwasser", "stijl": "Witbier", "spreuk": "Orange is the new wit"}
```

- Een bier doet mee zodra `naam` en `spreuk` allebei zijn ingevuld.
- Met `"actief": false` haal je een bier tijdelijk uit het spel.
- `stijl`, `bron`, `gecontroleerd` en `notitie` zijn alleen voor jezelf; het
  spel gebruikt ze niet.
- Het aantal ingevulde spreuken bepaalt welke bordformaten er zijn: voor 36
  kaarten zijn 18 spreuken nodig.

> **Let op: controleer de spreuken.** Er staan nu 18 bieren met een tekst in.
> Die teksten komen uit zoekresultaten van de productpagina's op jelster.nl en
> zijn **nog niet met de echte etiketten vergeleken** (de website en Untappd
> waren vanuit de bouwomgeving niet bereikbaar). Bij 16 andere bieren staat de
> naam al klaar met een lege spreuk. Loop het bestand na met de blikken en
> flessen erbij en zet `"gecontroleerd": true` bij wat klopt.

Na een wijziging hoef je niets opnieuw te starten: het volgende nieuwe spel
gebruikt het bestand zoals het dan is. Een tikfout in het bestand (een komma
te veel) merk je meteen: de installatiecontrole meldt dan "te weinig spreuken".

---

## 5. Op Strato zetten

### Eerst: wat is bekend over Python bij Strato

Dit is uitgezocht in de documentatie van Strato en in ervaringen van anderen.
Het is **niet op een echt Strato-pakket getest**; de installatiecontrole in
stap 5.4 laat zien of het bij jou klopt.

- Strato draait Python-scripts als **CGI**: voor elk verzoek wordt het script
  kort gestart. Daarop is dit project gebouwd; er is geen doorlopend
  serverproces en geen `pip` nodig.
- Volgens strato.nl hoort "Python & Ruby" bij de pakketten Basic, Advanced en
  Pro.
- Strato noemt als plek de map **`cgi-bin`** bovenaan je webruimte, het pad
  `/usr/bin/python3`, bestandsrechten **755** en uploaden in **tekstmodus**
  (ASCII).
- Sinds 2025 bestaan er twee platforms. Bij pakketten besteld vanaf 28 mei 2025
  (en sommige Pro-pakketten vanaf januari 2025) zit je op het nieuwe platform.
  Je herkent het in het klantenpaneel aan het pad van je webruimte: begint het
  met `/home/www`, dan is het nieuw; begint het met `/mnt/rid/…`, dan is het
  het oude. **Over Python op het nieuwe platform is geen documentatie
  gevonden.** Werkt het daar niet, zie dan "Plan B" onderaan deze stap.

### 5.1 Uploaden

1. Maak in het klantenpaneel van Strato een SFTP-toegang aan
   (*Databases en webruimte → SFTP & SSH*).
2. Verbind met een SFTP-programma zoals FileZilla of WinSCP.
3. Upload de **inhoud van de map `site/`** naar een map op je webruimte,
   bijvoorbeeld `/jelster-games/`.
4. Controleer dat de bestanden die met een punt beginnen (`.htaccess`) ook zijn
   meegekomen. In FileZilla: *Server → Verborgen bestanden altijd tonen*.

> **Regeleinden.** `memory.cgi` moet Unix-regeleinden (LF) hebben. Haal je de
> bestanden uit Git op Windows, zet dan vooraf `git config core.autocrlf input`
> of upload `memory.cgi` in FileZilla via *Overdracht → Overdrachtstype →
> ASCII*.

### 5.2 Rechten zetten

Klik in je SFTP-programma met rechts op `api/memory.cgi` → *Bestandsrechten* →
vul **755** in. De map `_var` moet schrijfbaar zijn voor de server (755 is bij
Strato normaal gesproken genoeg; anders 775).

### 5.3 Het adres koppelen

Laat een domein of subdomein (bijvoorbeeld `games.jouwdomein.nl`) naar de map
`/jelster-games/` wijzen via *Domeinen → Domeinbeheer → Omleiding instellen →
intern*. Of laat het zoals het is en gebruik `jouwdomein.nl/jelster-games/`.
Zet ook het gratis SSL-certificaat aan voor dat (sub)domein.

### 5.4 De installatiecontrole

Open `https://<jouw-adres>/check.html`. Deze pagina test alles wat het spel
nodig heeft en zegt in gewone taal wat er mis is:

<img src="img/installatiecontrole.png" alt="De installatiecontrole met negen groene vinkjes" width="320">

Alles groen? Dan ben je klaar: open `https://<jouw-adres>/` en speel.

### 5.5 Als "De server van het spel antwoordt niet"

Dan voert Strato scripts buiten `cgi-bin` niet uit. Doe dan dit:

1. Kopieer `api/memory.cgi` naar de map `cgi-bin` bovenaan je webruimte en
   noem hem daar **`jelster-memory.cgi`**.
2. Zet de rechten op 755.
3. Open `check.html` opnieuw.

Het script zoekt zelf de map `_app` op (in de mappen naast `cgi-bin`) en de
pagina's proberen vanzelf ook `/cgi-bin/jelster-memory.cgi`. Vindt het script
de map niet, vul dan bovenaan `jelster-memory.cgi` het pad in bij `SITE_DIR`.

### Plan B: geen Python op jouw pakket

Blijft de controle rood, dan draait jouw pakket geen Python-CGI. PHP werkt op
elk Strato-pakket. De spelleider is klein (ongeveer 500 regels) en kan één op
één naar PHP worden overgezet; de pagina's, de opmaak en `memory.js` blijven
dan precies hetzelfde.

---

## 6. Vals spelen: wat is dichtgezet en wat kan niemand voorkomen

### Dichtgezet

| Truc | Waarom het niet werkt |
|---|---|
| In de broncode of met de ontwikkelhulpmiddelen van de browser kijken waar de kaarten liggen | De kaarten zijn nooit naar de browser gestuurd. Er valt niets te vinden. |
| Een kaart bekijken zonder dat het een beurt kost | Elke kaart die de server prijsgeeft, wordt op de server geteld. |
| De pagina herladen om een omgedraaide kaart "terug te leggen" | De server onthoudt welke kaart open ligt; na herladen ligt hij er nog. |
| Heel snel of tegelijk op meerdere kaarten tikken om er meer te zien | Verzoeken voor hetzelfde spel worden één voor één afgehandeld; alleen de eerste telt. |
| De klok of het aantal beurten in de browser aanpassen | Wat je in beeld ziet is alleen weergave. De ranglijst gebruikt de cijfers van de server. |
| Zelf een score naar de ranglijst sturen | Je kunt alleen een *naam* insturen bij een spel dat de server zelf als uitgespeeld heeft geregistreerd, en maar één keer. |
| Het spel van iemand anders overnemen | Elk spel heeft een onraadbaar kaartje van 32 willekeurige tekens. |
| De volgorde van het schudden voorspellen | Er wordt geschud met de toevalsbron van het besturingssysteem. |
| De bestanden met de spelstand downloaden | De map is afgeschermd én de bestanden staan in een submap met een willekeurige naam. |
| Rare tekens of HTML in je naam zetten | Die worden eruit gehaald; namen worden altijd als platte tekst getoond. |

### Wat niemand kan voorkomen

Wees hier eerlijk over tegen spelers als er iets te winnen valt:

- **Meeschrijven.** Wie elke omgedraaide kaart op papier noteert (of een
  programma dat laat doen), heeft een perfect geheugen. Dat is bij elk
  memoryspel zo, ook aan de keukentafel.
- **Opnieuw beginnen** tot je een keer geluk hebt met de eerste kaarten.
- **Samen spelen** met iemand die meekijkt.

De server weigert wel uitslagen die sneller zijn dan een mens kan tikken, en
remt wie honderden verzoeken per minuut stuurt.

### Privacy

- Geen cookies, geen volgsoftware, geen lettertypen of scripts van andere
  servers.
- De browser onthoudt lokaal het kaartje van het lopende spel, je laatste
  keuze en de naam die je invulde.
- Op de server staat van een bezoeker alleen een onherkenbare afgeleide (hash)
  van het IP-adres, maximaal een uur, voor de rem op te veel verzoeken.
- De naam op de ranglijst is voor iedereen zichtbaar; dat staat er bij het
  invullen bij.

---

## 7. Uiterlijk aanpassen

| Wat | Waar |
|---|---|
| Kleuren | Bovenaan `site/static/css/jelster.css` staan ze bij elkaar (`--jg-amber`, `--jg-cream`, …). |
| Achterkant van de kaarten | Vervang `site/static/img/kaart-achterkant.svg` door je eigen logo (vierkant SVG). |
| Logo linksboven en het pictogram in het tabblad | `site/static/img/mark.svg` en `favicon.svg`. |
| Teksten op de pagina | `site/memory/index.html` en `site/index.html`. |
| Bordformaten, tijdslimieten, lengte van de ranglijst | `site/_app/config.py`. |

**Het Vanilla framework** staat als kant-en-klaar bestand in
`site/static/css/vanilla.min.css`. Het is een afgeslankte versie (raster,
knoppen, kaarten, vensters, meldingen, navigatie, formulieren, lijsten,
pictogrammen) zonder de lettertypen van Canonical: de pagina gebruikt het
lettertype van het apparaat zelf. Heb je voor een volgend spel een ander
Vanilla-onderdeel nodig, voeg het dan toe in `tools/css/vanilla.scss` en bouw
opnieuw:

```
cd tools/css
npm install
npm run build
```

Vanilla levert alleen opmaak, geen JavaScript. Het openen en sluiten van
vensters en het uitklapmenu zitten daarom in `memory.js` en `site.js`.

---

## 8. Mogelijkheden voor hierna

Alles hieronder past op dezelfde basis (HTML + Vanilla + Python-CGI) en op
dezelfde manier: de server is de baas, de browser tekent.

**Uitbreidingen van het memoryspel**

| Idee | Wat ervoor nodig is |
|---|---|
| **Etiket bij spreuk**: de ene kaart is een foto van het etiket | Foto's van de etiketten en een regel `"afbeelding"` per bier. |
| **Samen op één tablet**: om de beurt, wie de meeste paren heeft wint | Een derde spelvorm; de server houdt bij wie er aan de beurt is. |
| **Dagbord**: iedereen krijgt vandaag hetzelfde bord, één poging | Een bord per datum op de server en een dagranglijst. |
| **Speciaal bord** voor een evenement of bierrelease | Een tweede spreukenbestand en een keuze in het startvenster. |

**Andere mini-spelletjes voor de overzichtspagina**

| Spel | Hoe het werkt | Eerlijk te houden? |
|---|---|---|
| **Bierquiz** | Tien vragen: welke spreuk hoort bij welk bier, welke stijl, hoeveel procent. | Ja: de server kiest de vragen en kijkt de antwoorden na. |
| **Raad het bier** | Een biernaam raden in zes pogingen, met per letter een aanwijzing. | Ja: het woord blijft op de server. |
| **Schuifpuzzel** | Een etiket in stukjes weer goed schuiven. | Deels: de oplossing is zichtbaar, de server telt de zetten. |
| **Woordzoeker** | Biernamen zoeken in een letterveld. | Ja: de server weet waar de woorden staan. |
| **Wat is sterker?** | Twee bieren naast elkaar: welke heeft het hoogste percentage? Zo lang mogelijk goed blijven raden. | Ja: het percentage komt pas na je keuze. |

Elk nieuw spel krijgt een eigen map (zoals `memory/`), een eigen ingang in
`api/` en een tegel op `index.html`. De opslag, de rem op te veel verzoeken en
de installatiecontrole kunnen worden hergebruikt.

---

## 9. Problemen oplossen

| Wat je ziet | Oorzaak en oplossing |
|---|---|
| `500 Internal Server Error` bij `api/memory.cgi` | Rechten niet op 755, Windows-regeleinden in het bestand, of de eerste regel (`#!/usr/bin/python3`) klopt niet voor jouw server. |
| Je ziet de Python-code als tekst | De server voert scripts in deze map niet uit. Gebruik `cgi-bin` (stap 5.5). |
| "De server kan niet schrijven in de map _var" | Geef `_var` schrijfrechten (755 of 775). |
| "De map _var is leesbaar voor iedereen" | Het bestand `_var/.htaccess` ontbreekt. Upload het opnieuw; verborgen bestanden worden door sommige programma's overgeslagen. |
| De hele site geeft een 500-fout na het uploaden | Een regel in `site/.htaccess` wordt door de server niet geaccepteerd. Hernoem dat bestand tijdelijk; werkt de site dan wel, haal dan de regel `Options -Indexes` weg. |
| "Dit spel is verlopen" | Een spel dat zes uur niet is aangeraakt, wordt opgeruimd. Start een nieuw spel. |
| Er ging iets mis op de server | De foutmelding staat in `_var/s-…/fouten.log` (alleen via SFTP te lezen). |
