# Jelster Games — stap voor stap

Deze handleiding legt uit wat er gebouwd is, hoe het werkt en hoe je het op je
Strato-hosting zet. Je hoeft geen programmeur te zijn om hem te volgen.

**Inhoud**

1. [Wat je krijgt](#1-wat-je-krijgt)
2. [Hoe het werkt (en waarom je niet kunt afkijken)](#2-hoe-het-werkt-en-waarom-je-niet-kunt-afkijken)
3. [Thuis uitproberen](#3-thuis-uitproberen)
4. [De bieren, spreuken en etiketten](#4-de-bieren-spreuken-en-etiketten)
5. [Op Strato zetten](#5-op-strato-zetten)
6. [Vals spelen: wat is dichtgezet en wat kan niemand voorkomen](#6-vals-spelen-wat-is-dichtgezet-en-wat-kan-niemand-voorkomen)
7. [Uiterlijk en instellingen aanpassen](#7-uiterlijk-en-instellingen-aanpassen)
8. [Problemen oplossen](#8-problemen-oplossen)

---

## 1. Wat je krijgt

Zes mini-spelletjes rond de bieren van brouwerij Jelster, die werken op
telefoon, tablet en computer. De startpagina toont ze als tegels:

![Overzicht van alle zes spelletjes op een telefoon](img/alle-spellen.png)

<img src="img/overzicht.png" alt="De startpagina met zes tegels: Memory, Bierquiz, Raad het bier, Wat is sterker?, Woordzoeker en Schuifpuzzel" width="640">

### Memory

Draai twee kaarten om en vind de paren.

| Nieuw spel | Spelen | Samen op één scherm |
|---|---|---|
| <img src="img/memory-nieuw-spel.png" alt="Het venster Nieuw spel van memory" width="230"> | <img src="img/memory-spelen.png" alt="Memory op een telefoon" width="230"> | <img src="img/memory-samen.png" alt="Memory met twee spelers" width="230"> |

- **Spelvormen**: *spreuk bij spreuk* (twee keer dezelfde spreuk), *bier bij
  spreuk* (voor kenners) en *etiket bij spreuk* (verschijnt zodra er
  etiketplaatjes zijn, zie hoofdstuk 4).
- **Zes bordformaten**: 12 tot 36 kaarten.
- **Samen spelen**: met 2 tot 4 spelers om de beurt op hetzelfde scherm. Wie
  een paar vindt, mag nog een keer. Dit telt niet voor de ranglijst.
- **Bord van de dag**: iedereen speelt vandaag met dezelfde 10 bieren en er is
  een aparte dagranglijst. De kaarten liggen bij elk spel anders, zodat je de
  plekken niet van een ander kunt overnemen.
- Onder het bord staat de tekst van de laatste kaart nog eens groot.

### Bierquiz

Tien vragen met vier antwoorden: welke spreuk hoort bij welk bier, welke
stijl, hoeveel procent, welk bier is het sterkst of het bitterst. Per vraag
heb je 20 seconden. Een goed antwoord is 100 punten, plus tot 50 punten extra
als je snel bent.

### Raad het bier

Vijf rondes. Je krijgt een hint (stijl, alcohol, een stuk van de spreuk, …) en
kiest het bier uit de lijst. Elke ronde begint met 100 punten; een extra hint
kost 15 punten, een foute gok 20.

### Wat is sterker?

Je ziet een bier met zijn alcoholpercentage en een tweede bier zonder. Is het
tweede sterker of lichter? Goed: door naar het volgende bier. Fout of langer
dan 12 seconden nagedacht: einde. Het gaat om de langste reeks. Er is ook een
variant met de bitterheid (IBU).

### Woordzoeker

Zoek de biernamen in het letterveld. *Klein* (11 × 11, ook schuin), *middel*
(12 × 12) en *groot* (13 × 13): bij de laatste twee staan woorden ook
achterstevoren. De ranglijst gaat op tijd.

### Schuifpuzzel

Schuif de tegels terug op hun plek, in 3 × 3, 4 × 4 of 5 × 5. De ranglijst
gaat op het aantal zetten, daarna op tijd. Zijn er etiketplaatjes, dan wordt
een etiket de puzzel; anders een getekende plaat.

| Bierquiz | Raad het bier | Wat is sterker? |
|---|---|---|
| <img src="img/quiz.png" alt="De bierquiz" width="230"> | <img src="img/raad.png" alt="Raad het bier" width="230"> | <img src="img/sterker.png" alt="Wat is sterker?" width="230"> |

| Woordzoeker | Schuifpuzzel | Ranglijst |
|---|---|---|
| <img src="img/woordzoeker.png" alt="De woordzoeker" width="230"> | <img src="img/schuif.png" alt="De schuifpuzzel" width="230"> | <img src="img/memory-ranglijst.png" alt="De ranglijst na een gewonnen spel" width="230"> |

**Bij elk spel**

- Zes **kleurenschema's**, te kiezen in het menu bij *Kleuren*. De keuze
  wordt op het apparaat onthouden en geldt voor alle spellen.
- Een ranglijst (de beste tien).
- Herlaad je de pagina of valt de verbinding weg, dan gaat het spel verder
  waar je was.
- Bedienbaar met toetsenbord en met schermlezers.

---

## 2. Hoe het werkt (en waarom je niet kunt afkijken)

Bij de meeste spelletjes op internet stuurt de server alles in één keer naar de
browser: alle kaarten, alle antwoorden. Wie handig is, kijkt dan gewoon in de
broncode. Hier gebeurt dat niet: **de server houdt de geheimen bij zich** en
geeft per zet precies prijs wat je mag zien.

![Schema: de browser vraagt per tik om één kaart, de server kent de kaarten](img/schema-eerlijk-spelen.png)

### Is het spel altijd beschikbaar?

**Ja, op Strato wel.** Er hoeft daar niets te "draaien". De webserver van
Strato start het Python-script zelf, elke keer dat iemand een zet doet, en
stopt het direct daarna weer. Dat heet CGI.

Alleen `dev_server.py` is anders: dat is de testserver voor thuis, en die
werkt alleen zolang je hem zelf hebt gestart.

### De onderdelen

| Onderdeel | Taal | Wat het doet |
|---|---|---|
| De pagina's | HTML | Wat je ziet: het bord, de knoppen, de vensters. |
| De opmaak | CSS: [Vanilla framework](https://vanillaframework.io) + `jelster.css` | Vanilla levert knoppen, vensters, formulieren en navigatie. `jelster.css` voegt de Jelster-kleuren toe. |
| De scripts | JavaScript | Tekenen het spel en vragen de server wat er gebeurt. `kern.js` is gedeeld door alle spellen. |
| De spelleider | Python | Schudt, bewaart de geheimen, telt, meet de tijd, beheert de ranglijsten. |

### De mappen

Alles wat naar Strato moet, zit in de map `site/`:

```
site/
├── index.html              startpagina met de tegels
├── check.html              installatiecontrole (zie hoofdstuk 5)
├── memory/  quiz/  raad/  sterker/  woordzoeker/  schuif/
│                           per spel één pagina
├── static/
│   ├── css/                Vanilla, jelster.css en opmaak per spel
│   ├── js/                 kern.js en één script per spel
│   └── img/                logo, tegels, etiketten
├── api/jelster.cgi         de ene ingang van de spelleider (Python)
├── _app/                   de spelregels (Python)        ← afgeschermd
├── _data/bieren.json       de bieren en hun spreuken     ← afgeschermd
└── _var/                   spelstanden en ranglijsten    ← afgeschermd
```

De drie mappen met een streepje ervoor zijn niet via de browser te openen. In
elk ervan staat een `.htaccess`-bestand dat de webserver opdraagt ze dicht te
houden.

Buiten `site/` staan alleen hulpmiddelen voor jezelf:

```
dev_server.py            testserver voor thuis
tests/                   automatische tests van de spelregels
tools/installeer.sh      zet alles klaar op de server
tools/haal_etiketten.py  haalt etiketplaatjes op
tools/css/               gereedschap om het Vanilla-stylesheet opnieuw te bouwen
docs/                    deze handleiding en SPEL_MAKEN.md (zelf een spel toevoegen)
```

---

## 3. Thuis uitproberen

Je hebt alleen Python 3 nodig (3.7 of nieuwer voor de testserver). Er hoeft
niets geïnstalleerd te worden.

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

De testserver gedraagt zich net als Strato: hij start `jelster.cgi` voor elk
verzoek als los programma en blokkeert de mappen `_app`, `_data` en `_var`.
Spelstanden van de testserver komen in de map `.dev-var`, niet in `site/`.

**De automatische tests draaien** (controleren onder andere dat de server
nooit een geheim verklapt):

```
python3 -m unittest discover -s tests
```

---

## 4. De bieren, spreuken en etiketten

### Het bierbestand

Alle inhoud staat in één bestand: `site/_data/bieren.json`. Per bier:

```json
{"naam": "Witwasser", "spreuk": "Orange is the new wit", "stijl": "Witbier",
 "alcohol": 5.5, "ibu": 16, "afbeelding": ""}
```

| Veld | Gebruikt door |
|---|---|
| `naam` | alle spellen |
| `spreuk` | memory, quiz, raad het bier |
| `stijl` | quiz, raad het bier |
| `alcohol`, `ibu` | quiz, raad het bier, wat is sterker? |
| `afbeelding` | memory (etiket bij spreuk), schuifpuzzel |

Een leeg veld is geen probleem: dat bier doet dan alleen niet mee waar het
veld nodig is. `bron`, `notitie` en `gecontroleerd` zijn alleen voor jezelf.

> **Let op: controleer de gegevens.** Er staan 52 bieren in; 34 hebben een
> spreuk. Alles komt van de productpagina's op jelster.nl en is **niet één
> voor één met de echte etiketten vergeleken** (overal staat nog
> `"gecontroleerd": false`). Bij een steekproef van drie blikken klopte de
> spreuk met het etiket. Loop het bestand na en zet `true` bij wat klopt.
>
> Bij *Viva La Vida* is de spreuk bewust leeg gelaten (de kopregel bevat een
> krachtterm). Wil je hem wel, vul hem dan zelf in.

Na een wijziging hoef je niets opnieuw te starten: het volgende nieuwe spel
gebruikt het bestand zoals het dan is. Een tikfout (een komma te veel) merk je
meteen: de installatiecontrole meldt dan "te weinig bieren".

### Etiketten

De foto's van de blikken en flessen zijn van de brouwerij en zitten daarom
**niet** in dit project. Mag je ze gebruiken, dan haal je ze zo op:

```
python3 tools/haal_etiketten.py
```

Het script haalt per bier de hoofdfoto van jelster.nl, zet hem in
`site/static/img/etiketten/` en vult `afbeelding` in `bieren.json` in. Dit
duurt een paar minuten. Upload daarna de map `etiketten` en `bieren.json` naar
je server (of draai het script op de server zelf).

Op de memorykaart zie je alleen het midden van de foto, het stuk met de naam.
De spreuk staat op het echte etiket onderaan en zou anders te lezen zijn.
Gebruik je eigen foto's, dan stel je de uitsnede bij met twee getallen in
`jelster.css` (zoek op `--jg-label-zoom`).

---

## 5. Op Strato zetten

### Eerst: wat is bekend over Python bij Strato

Dit komt van de hulppagina's van Strato zelf
([CGI's installeren](https://www.strato.nl/faq/hosting/hoe-installeer-je-je-eigen-cgis/),
[paden](https://www.strato.nl/faq/hosting/absolute-paden-en-locaties-van-tools/),
[SSH/SFTP](https://www.strato.nl/faq/hosting/zo-gebruik-je-ssh-sftp/),
[platform herkennen](https://www.strato.de/faq/hosting/wie-erkenne-ich-die-plattform-meines-hosting-pakets/)):

- Python-scripts draaien als **CGI**, vanaf het pakket Basic. Er is geen
  doorlopend serverproces en geen `pip` nodig; daarop is dit project gebouwd.
- Het pad van Python is `/usr/bin/python3`, scripts krijgen rechten **755**.
- Strato noemt de map **`cgi-bin`** bovenaan je webruimte als plek voor
  scripts. Het installatiescript zet daar een kopie neer; de pagina's vinden
  zelf welke van de twee plekken werkt.
- Pakketten besteld vanaf 31 maart 2025 (en sommige Pro-pakketten vanaf januari
  2025) staan op een nieuw platform. Je herkent het aan het *Webspace pad* in
  je pakketoverzicht: `/home/www` is nieuw, `/mnt/rid/…` is oud. Wat er op het
  nieuwe platform anders is voor Python, beschrijft Strato niet. De
  installatiecontrole in stap 7 laat zien of het bij jou werkt.

### Stap 1 — SSH-toegang aanmaken (eenmalig, in de browser)

1. Log in bij Strato en ga naar **Databases en webspace → SFTP & SSH**.
2. Klik **+ Nieuwe aanmaken**, kies type **SFTP + SSH**, startmap `/`, en stel
   een wachtwoord in.
3. Noteer de **gebruikersnaam** (iets als `su123456`) en rechtsboven de
   **servernaam** (iets als `501234501.ssh.w1.strato.hosting`).

### Stap 2 — Inloggen

Open een terminal (Windows: PowerShell, Mac: Terminal) en typ, met je eigen
gegevens:

```
ssh su123456@501234501.ssh.w1.strato.hosting
```

Antwoord de eerste keer `yes` en typ je wachtwoord. Je ziet tijdens het typen
niets verschijnen; dat is normaal.

### Stap 3 — Controleren wat de server kan

```
git --version
/usr/bin/python3 --version
```

Geven beide een versienummer, ga dan door. Geeft `git` een foutmelding, zie
"Zonder git op de server" hieronder.

### Stap 4 — Het project ophalen

```
git clone https://github.com/cschilder/Jelster-games.git jelster-repo
```

### Stap 5 — Installeren

```
cd jelster-repo
sh tools/installeer.sh ../jelster-games
```

Het script doet vijf dingen:

1. het kopieert de site naar de map `jelster-games`;
2. het zet de bestandsrechten goed;
3. het schermt de map `jelster-repo` af voor bezoekers;
4. het zet een kopie van het script in `cgi-bin`;
5. het draait het spel één keer op proef.

Je moet twee keer `in orde:` zien.

### Stap 6 — Het adres koppelen (in de browser)

Laat bij **Domeinen → Domeinbeheer** een (sub)domein, bijvoorbeeld
`games.jouwdomein.nl`, intern verwijzen naar de map `/jelster-games` en zet het
gratis SSL-certificaat aan. Sla je dit over, dan staat de site op
`jouwdomein.nl/jelster-games/`.

### Stap 7 — De installatiecontrole

Open `https://<jouw-adres>/check.html`. Deze pagina test alles wat de
spelletjes nodig hebben en zegt in gewone taal wat er mis is:

<img src="img/installatiecontrole.png" alt="De installatiecontrole met groene vinkjes" width="320">

Alles groen? Dan ben je klaar.

### Later bijwerken

```
cd jelster-repo
git pull
sh tools/installeer.sh ../jelster-games
```

Spelstanden en ranglijsten (in `_var`) blijven daarbij staan. Een ranglijst
leegmaken doe je door het bestand weg te halen, bijvoorbeeld:

```
rm ../jelster-games/_var/s-*/scores-woordzoeker.json
```

> Heb je `bieren.json` op de server zelf aangepast? Bij bijwerken wordt het
> overschreven door de versie uit het project. Pas het dus in het project aan,
> of bewaar eerst een kopie.

### Zonder git op de server

Haal het project dan op je eigen computer op en stuur de map door:

```
git clone https://github.com/cschilder/Jelster-games.git jelster-repo
scp -r jelster-repo su123456@501234501.ssh.w1.strato.hosting:jelster-repo
```

Log daarna in (stap 2) en ga verder bij stap 5.

### Zonder opdrachtregel (met FileZilla of WinSCP)

1. Maak een SFTP-toegang aan en verbind met je SFTP-programma.
2. Zet *Verborgen bestanden tonen* aan, anders komen de `.htaccess`-bestanden
   niet mee.
3. Upload de **inhoud van de map `site/`** naar bijvoorbeeld `/jelster-games/`.
4. Zet de rechten van `api/jelster.cgi` op **755**.
5. Kopieer `api/jelster.cgi` ook naar de map `cgi-bin` bovenaan je webruimte
   (rechten 755).
6. Ga verder bij stap 6.

Bij een latere upload: laat de map `_var` op de server met rust, daar staan de
ranglijsten in.

### Plan B: geen Python op jouw pakket

Blijft de controle rood bij "Python werkt op de server", dan draait jouw pakket
geen Python-CGI. PHP werkt op elk Strato-pakket; de spelleider kan naar PHP
worden overgezet terwijl de pagina's, de opmaak en de scripts gelijk blijven.

---

## 6. Vals spelen: wat is dichtgezet en wat kan niemand voorkomen

### Voor alle spellen dichtgezet

| Truc | Waarom het niet werkt |
|---|---|
| In de broncode of de ontwikkelhulpmiddelen van de browser het antwoord opzoeken | Het antwoord is nooit naar de browser gestuurd. |
| De klok, de punten of het aantal zetten in de browser aanpassen | Wat je ziet is alleen weergave. De ranglijst gebruikt de cijfers van de server. |
| Zelf een score insturen | Je kunt alleen een *naam* insturen bij een spel dat de server zelf als uitgespeeld heeft geregistreerd, en maar één keer. |
| Twee zetten tegelijk sturen om er één gratis te krijgen | Per spel wordt elke zet genummerd; van twee gelijktijdige zetten telt er één. |
| De pagina herladen om een zet terug te draaien | De stand staat op de server; na herladen is hij hetzelfde. |
| Het spel van iemand anders overnemen | Elk spel heeft een onraadbaar kaartje van willekeurige tekens. |
| De bestanden met de spelstand downloaden | De map is afgeschermd én de bestanden staan in een submap met een willekeurige naam. |
| Rare tekens of HTML in je naam zetten | Die worden eruit gehaald; namen worden altijd als platte tekst getoond. |
| Een uitslag die sneller is dan een mens kan | Die komt niet op de ranglijst. |

### Per spel: wat de server wel en niet kan

| Spel | Zeker | Niet te voorkomen |
|---|---|---|
| Memory | De kaarten blijven op de server; elke omgedraaide kaart telt. | Meeschrijven op papier, of opnieuw beginnen tot je geluk hebt. |
| Bierquiz | Het goede antwoord komt pas na jouw antwoord; de 20 seconden meet de server. | Het antwoord opzoeken binnen de tijd; vaak spelen en alles onthouden. |
| Raad het bier | Het bier en de volgende hints blijven op de server. | Opzoeken op jelster.nl. |
| Wat is sterker? | Het percentage van het tweede bier komt pas na je keuze. | De percentages uit je hoofd leren of opzoeken. |
| Woordzoeker | De server meet de tijd en controleert elk woord. | Het hele letterveld móét naar de browser; een programma kan de woorden dus vinden. |
| Schuifpuzzel | De server speelt elke zet na en telt ze. | De oplossing is zichtbaar; een programma kan de kortste route uitrekenen. |

Wees hier eerlijk over tegen spelers als er iets te winnen valt: bij de
woordzoeker en de schuifpuzzel kan de server niet bewijzen dat een mens heeft
gespeeld.

### Rechtermuisknop en "bron bekijken"

Op elke pagina staat `static/js/slot.js`. Dat script zet de rechtermuisknop
(op een telefoon: lang drukken) en de sneltoetsen F12, Ctrl+U, Ctrl+S en
Ctrl+Shift+I/J/C uit. In invulvelden blijft alles gewoon werken.

**Dit is een drempel, geen slot.** Een browser moet de pagina's, de opmaak en
de scripts kunnen ophalen om ze te tonen, dus ze zijn nooit echt te
verbergen. Wie wil, opent de ontwikkelhulpmiddelen via het menu van de
browser of typt `view-source:` voor het adres. Dat is niet erg: wat een
valsspeler daar vindt is alleen de tekenkant van het spel. De antwoorden, de
kaarten en de ranglijst staan op de server (zie de tabellen hierboven).

Uitzetten: zet bovenaan `slot.js` de regel `var AAN = true;` op `false`.

### Privacy

- Geen cookies, geen volgsoftware, geen lettertypen of scripts van andere
  servers.
- De browser onthoudt lokaal het kaartje van het lopende spel, je laatste
  keuze en de naam die je invulde.
- Op de server staat van een bezoeker alleen een onherkenbare afgeleide (hash)
  van het IP-adres, kort, voor de rem op te veel verzoeken.
- De naam op de ranglijst is voor iedereen zichtbaar; dat staat er bij het
  invullen bij.

---

## 7. Uiterlijk en instellingen aanpassen

| Wat | Waar |
|---|---|
| Kleuren | Bovenaan `site/static/css/jelster.css` (`--jg-amber`, `--jg-cream`, …). |
| Achterkant van de memorykaarten | `site/static/img/kaart-achterkant.svg`. |
| Logo linksboven en het pictogram in het tabblad | `site/static/img/mark.svg` en `favicon.svg`. |
| De plaatjes op de tegels | `site/static/img/tegel-<spel>.svg`. |
| Teksten op een pagina | `site/<spel>/index.html` en `site/index.html`. |
| Bordformaten van memory, lengte van de ranglijst | `site/_app/config.py`. |
| Regels van een spel (tijd per vraag, punten, grootte van het veld) | Bovenaan `site/_app/spel_<spel>.py` of `<spel>_game.py`; elk getal heeft een regel uitleg. |

### Kleurenschema's

In het menu staat een keuzelijst *Kleuren* met zes schema's, genoemd naar
blikken van Jelster: Jelle (amber, de standaard), Witwasser (oranje), Yellow
Jelster (geel), Wijvenbier (roze), Mini Mango (limoen) en Bionic Blacksmith
(ijsblauw). Een schema verandert de accentkleur; de donkere achtergrond en de
tekst blijven gelijk, zodat alles leesbaar blijft.

<img src="img/kleurenschemas.png" alt="Memory in de zes kleurenschema's" width="640">

- De kleuren per schema staan onderaan `site/static/css/jelster.css`, onder
  "Kleurenschema's". Pas daar de kleurcodes aan.
- Een schema toevoegen of weghalen: de lijst met namen staat bovenaan
  `site/static/js/thema.js`; het eerste schema in die lijst is de standaard.

**Het Vanilla framework** staat als kant-en-klaar bestand in
`site/static/css/vanilla.min.css`. Het is een afgeslankte versie zonder de
lettertypen van Canonical: de pagina gebruikt het lettertype van het apparaat
zelf. Heb je een ander Vanilla-onderdeel nodig, voeg het dan toe in
`tools/css/vanilla.scss` en bouw opnieuw:

```
cd tools/css
npm install
npm run build
```

**Zelf een spel toevoegen**: zie `docs/SPEL_MAKEN.md`. Opslag, ranglijst,
vensters en de installatiecontrole zijn gedeeld; een nieuw spel is één
Python-bestand, één pagina en één script.

---

## 8. Problemen oplossen

| Wat je ziet | Oorzaak en oplossing |
|---|---|
| `500 Internal Server Error` bij `jelster.cgi` | Rechten niet op 755, Windows-regeleinden in het bestand, of de eerste regel (`#!/usr/bin/python3`) klopt niet voor jouw server. Draai `sh tools/installeer.sh` opnieuw; stap 5/5 laat de fout zien. |
| Je ziet de Python-code als tekst | De server voert scripts in de map `api` niet uit. Dat is niet erg zolang de kopie in `cgi-bin` werkt; `check.html` meldt welk adres gebruikt wordt. |
| "De server van de spelletjes antwoordt niet" | Geen van beide plekken werkt. Controleer of `cgi-bin/jelster.cgi` bestaat en rechten 755 heeft. |
| "De server kan niet schrijven in de map _var" | Geef `_var` schrijfrechten (755 of 775). |
| "De map _var is leesbaar voor iedereen" | Het bestand `_var/.htaccess` ontbreekt. Upload het opnieuw; verborgen bestanden worden door sommige programma's overgeslagen. |
| De hele site geeft een 500-fout na het uploaden | Een regel in `site/.htaccess` wordt door de server niet geaccepteerd. Bovenaan dat bestand staat welke regels je kunt weghalen. |
| "Dit spel is verlopen" | Een spel dat zes uur niet is aangeraakt, wordt opgeruimd. Start een nieuw spel. |
| "Er ging iets mis op de server" | De foutmelding staat in `_var/s-…/fouten.log` (alleen via SSH of SFTP te lezen). |
| Een spel ontbreekt of zegt "te weinig bieren" | In `bieren.json` ontbreken gegevens die dat spel nodig heeft (zie de tabel in hoofdstuk 4). |

**Niet getest**: Safari en Firefox (alleen Chromium), en het nieuwe
Strato-platform. Werkt daar iets niet, dan is `check.html` de eerste plek om
te kijken.

---

## Laatste Ronde (het 3D-avontuur)

![Laatste Ronde](img/ronde.png)

Een avontuur in tien hoofdstukken (waarvan vier in de Rotterdamse metro), gezien door de ogen van de speler. Het
staat op `/ronde/` en als zevende tegel op de startpagina.

- **Werkt anders dan de andere spellen:** het draait helemaal in de browser.
  Voortgang, truien en instellingen worden op het apparaat van de speler
  bewaard.
- **Ranglijst:** per hoofdstuk de snelste tijd (knop *Ranglijst* in het menu,
  en na elk hoofdstuk). De server (`_app/spel_ronde.py`) houdt zelf de klok
  bij: een gemelde tijd kan nooit korter zijn dan de tijd die echt verstreken
  is. Wat de speler onderweg doet kan de server niet controleren. Is de server
  niet bereikbaar, dan werkt het spel gewoon zonder ranglijst.
- **Geen plaatjesbestanden:** muren, vijanden en flessen worden bij het
  starten getekend door `static/js/ronde/kunst.js`.
- **Aanpassen:** levels, verhaal, truien, vijanden en wapens staan in
  `static/js/ronde/data.js`. Een level is een plattegrond van tekens; de
  uitleg van de tekens staat bovenaan dat bestand.
- **Inrichting:** elk hoofdstuk heeft een toog met barman, statafels,
  bezoekers en F1RSTIES, affiches, automaten (0,0 en frisdrank), een
  barbecue, dartbord, flipperkast en jukebox. Met mensen kun je praten; ze
  geven tips over de bieren en de geheime kamers. Hun teksten staan in
  `data.js` (`LR.PRAAT` en `tips` per hoofdstuk).
- **De Keukentafel** (hoofdstuk 9): aan een lange keukentafel staat een
  labelaar. Met drie schuiven (hoek, druk en hoogte), die scheef beginnen, moet je vijf rechte
  etiketten plakken. De automaat liegt op zijn schermpje en verzet zich
  stiekem; elke Tralala die je drinkt (flessen in het level, en van de
  F1RSTIES aan tafel) maakt het beeld waziger maar het labelen makkelijker.
  Na vijf etiketten wordt de automaat een vijand; pas als die uit is gaat de
  uitgang open. De getallen staan bovenaan `labelSpel` in `spel.js`.
- **Geheime kamers** herken je aan een kleine J* in de muur.
- **Muziek en geluid** worden door het spel zelf gemaakt (geen
  geluidsbestanden). De jukebox en het pauzemenu wisselen tussen sfeer,
  metal, rock en uit.
- **Besturing:** toetsenbord en muis, aanraakscherm (duimstok links, kijken
  rechts) of een gamecontroller. De uitleg zit in het spel onder "Uitleg".
- **Nodig:** een browser met WebGL. Ontbreekt dat, dan meldt het spel dat.

Niet getest: echte telefoons en tablets, Safari, Firefox en een
gamecontroller. Getest is in Chromium op computer- en telefoonformaat.
