# Laatste Ronde: doorloop van het hele spel

Deze doorloop is gemaakt om het spel op een telefoon te testen. Per hoofdstuk
staat er een kaart met de route, de geheime kamer en wat je onderweg tegenkomt.
De kaarten en routes zijn door een script uit de spelgegevens gehaald
(`site/static/js/ronde/data.js`), dus ze kloppen met de plattegronden; de
routes zijn niet met de hand nagespeeld.

> Let op: dit verklapt alles, ook de geheime kamers.

## Besturing op de telefoon

Houd de telefoon liggend. Het spel gaat bij de start zelf op volledig scherm als de browser dat toelaat.

| Wat | Hoe |
|---|---|
| Lopen | linker duim |
| Kijken | rechter duim, slepen |
| Slaan of schieten | knop met de ster |
| Gebruiken en praten (mensen, automaten, geheime muur, kist, uitgang) | knop met de hand |
| Wapen wisselen | knop met de pijltjes |
| Vertraagde tijd | knop met de klok |
| Pauze | knop rechtsboven |

- De klok-knop zet vertraagde tijd **aan en uit** (je hoeft hem niet vast te houden).
- De pijltjes-knop gaat steeds naar je volgende wapen.
- Kijkgevoeligheid, geluid en muziek stel je in via de pauzeknop rechtsboven.

## Hoe het spel werkt

- **Doel:** zoek in elk hoofdstuk de uitgang (groen op de kaart), ga ervoor staan en tik op de hand. Dan krijg je een puzzeltje; lukt dat, dan is het hoofdstuk uit.
- **Puzzeltjes** (bij de uitgang en bij de kist): het spel kiest er willekeurig een van twee.
  - *Vier paren:* memory met acht kaartjes.
  - *Tappen:* vier gekleurde tappen lichten op in een volgorde van vier; tik ze daarna in dezelfde volgorde aan. Fout? Dan komt er een nieuwe volgorde.
  - Met "Later" stap je eruit zonder iets te verliezen.
- **Geheime kamer:** in elk hoofdstuk zit een muur met een gloeiende J* (oranje ster op de kaart). Ga ervoor staan en tik op de hand. Daarachter staat een kist met een puzzeltje: dat levert een trui op en extra leven.
- **Bier:** licht bier +20 leven, zwaar bier +50 leven (ook boven de 100), donker bier vult je vertraagde tijd.
- **Automaten:** 0,0 geeft wat leven, frisdrank wat vertraagde tijd.
- **Mensen** (barman, bezoekers, F1RSTIES): tik op de hand om te praten. Ze geven tips. Een F1RSTIE geeft je de eerste keer een shirt.
- **Uitgeteld?** Dan begin je het hoofdstuk opnieuw. Je voortgang per hoofdstuk blijft bewaard op je telefoon.
- **Ranglijst:** na elk hoofdstuk kun je je tijd insturen.

### Wapens

| Nr | Wapen | Werking |
|---|---|---|
| 1 | Sleutelhanger-opener | Slaan, kort bereik, snel. Geen munitie nodig. |
| 2 | Kurkenschieter | Schieten op afstand. Gebruikt kroonkurken. |
| 3 | Tapsleutel | Harde, brede klap die vijanden wegduwt. Traag. Geen munitie nodig. |
| 4 | CO2-fles | Een wolk die alles voor je raakt en ver achteruit blaast. Gebruikt CO2. |

### Vijanden

| Vijand | Gedrag | Aanpak |
|---|---|---|
| Leeg blikje | Heel snel, heel zwak | Eén tik met de opener. |
| Leeg glas | Snel, zwak | Eén tik of twee kurken. |
| Groen viltje | Zwiert heen en weer, bijt hard | Wacht tot het dichtbij is en sla dan. |
| Lege pul | Traag, taai | Tapsleutel, of kurken van afstand. |
| Fust | Rolt rechtdoor en raakt hard | Stap opzij; na de botsing is het even duizelig. |
| Tapkraan | Staat stil, spuugt ver | Blijf bewegen of gebruik dekking; kurken van afstand. |
| Tapunit | Houdt afstand en schiet | Loop erop af tot hij klem staat. |
| De Hoofdkraan | Eindbaas in hoofdstuk 9 | Zie hoofdstuk 9. |

## De kaarten lezen

Je kijkt van bovenaf. "Omhoog", "omlaag", "links" en "rechts" in de routes
slaan op de kaart, niet op waar je in het spel naartoe kijkt.

- **Blauw rondje met S:** hier begin je. **Groen vak met U:** de uitgang.
- **Blauwe lijn:** de kortste route naar de uitgang.
- **Oranje stippellijn:** de omweg naar de geheime kamer. **Oranje ster:** de geheime muur. **Oranje kist:** de puzzelkist.
- **Rode rondjes:** vijanden (G glas, P pul, F fust, K tapkraan, U tapunit, B blikje, V viltje, ! eindbaas).
- **Gele rondjes:** bier (+ licht, ++ zwaar, T donker). **Witte rondjes:** munitie (k kurken, c CO2). **Paarse vakken met een cijfer:** een wapen.
- **Bruine streepjes:** deuren (gaan vanzelf open). **Grijze vakken:** meubels. **Grijspaarse vakken:** mensen (b barman of barvrouw, F een F1RSTIE). Door meubels en mensen kun je niet heen lopen.

## Hoofdstuk 1: De Proeverij

![Kaart van hoofdstuk 1](img/doorloop-1.png)

- **Je begint met:** sleutelhanger-opener.
- **Vijanden (10):** 9 × lege glazen, 1 × tapkraan.
- **Te vinden:** 2 × licht bier, 1 × zwaar bier, 1 × donker bier, 2 × kroonkurken, 0 × CO2, en wapen 2.
- **Truien:** uitspelen geeft "Door Jelle, voor Jelle", de kist in de geheime kamer geeft "Stop! Hammer time".

Je begint met alleen de sleutelhanger-opener. De kurkenschieter ligt in de middelste kamer (de 2 op de kaart): pak die eerst.

**Kortste route naar de uitgang** (38 vakjes):

1. 5 vakjes naar rechts
2. 1 vakje omlaag
3. 2 vakjes naar rechts (door een deur)
4. 1 vakje omlaag
5. 10 vakjes naar rechts (door een deur)
6. 8 vakjes omlaag (door een deur)
7. 3 vakjes naar rechts
8. 5 vakjes omlaag (door een deur)
9. 1 vakje naar rechts
10. 1 vakje omlaag
11. 1 vakje naar rechts

**Omweg langs de geheime kamer** (vanaf de start 15 vakjes tot de kist, daarna 33 naar de uitgang):

1. 3 vakjes naar rechts
2. 6 vakjes omlaag (door een deur)
3. 2 vakjes naar rechts
4. 1 vakje omlaag
5. 2 vakjes naar rechts (door de geheime muur)
6. 1 vakje omlaag

Van de kist naar de uitgang: 1 vakje omhoog; 4 vakjes naar links (door de geheime muur); 3 vakjes omlaag (door een deur); 3 vakjes naar rechts; 1 vakje omlaag; 8 vakjes naar rechts (door een deur); 1 vakje omlaag; 6 vakjes naar rechts (door een deur); 3 vakjes omlaag (door een deur); 1 vakje naar rechts; 1 vakje omlaag; 1 vakje naar rechts.

## Hoofdstuk 2: De Kelder

![Kaart van hoofdstuk 2](img/doorloop-2.png)

- **Je begint met:** sleutelhanger-opener, kurkenschieter.
- **Vijanden (9):** 2 × lege glazen, 4 × lege pullen, 3 × fusten.
- **Te vinden:** 1 × licht bier, 1 × zwaar bier, 1 × donker bier, 2 × kroonkurken, 0 × CO2, en wapen 3.
- **Truien:** uitspelen geeft "Liefde van het vat.", de kist in de geheime kamer geeft "Niet lullen maar koekies!".

De tapsleutel (de 3 op de kaart) ligt midden in de kelder. Fusten rollen alleen rechtdoor: stap opzij.

**Kortste route naar de uitgang** (41 vakjes):

1. 3 vakjes naar rechts
2. 1 vakje omlaag
3. 4 vakjes naar rechts (door een deur)
4. 1 vakje omlaag
5. 10 vakjes naar rechts (door een deur)
6. 9 vakjes omlaag (door een deur)
7. 2 vakjes naar rechts
8. 3 vakjes omlaag
9. 2 vakjes naar rechts (door een deur)
10. 3 vakjes omlaag (door een deur)
11. 3 vakjes naar rechts

**Omweg langs de geheime kamer** (vanaf de start 34 vakjes tot de kist, daarna 15 naar de uitgang):

1. 3 vakjes naar rechts
2. 1 vakje omlaag
3. 4 vakjes naar rechts (door een deur)
4. 1 vakje omlaag
5. 10 vakjes naar rechts (door een deur)
6. 9 vakjes omlaag (door een deur)
7. 4 vakjes naar rechts (door de geheime muur)
8. 2 vakjes omhoog

Van de kist naar de uitgang: 2 vakjes omlaag; 2 vakjes naar links (door de geheime muur); 3 vakjes omlaag; 2 vakjes naar rechts (door een deur); 3 vakjes omlaag (door een deur); 3 vakjes naar rechts.

## Hoofdstuk 3: Metrostation Beurs

![Kaart van hoofdstuk 3](img/doorloop-3.png)

- **Je begint met:** sleutelhanger-opener, kurkenschieter, tapsleutel.
- **Vijanden (16):** 6 × lege glazen, 1 × lege pul, 1 × fust, 1 × tapkraan, 1 × tapunit, 4 × lege blikjes, 2 × groene viltjes.
- **Te vinden:** 1 × licht bier, 1 × zwaar bier, 0 × donker bier, 1 × kroonkurken, 0 × CO2.
- **Truien:** uitspelen geeft "Laatste metro gemist", de kist in de geheime kamer geeft "Ik reed zwart. Het bier ook.".

Eerste metrohoofdstuk. Het perron onderaan is breed; laat fusten langs je heen rollen. De uitgang is de dienstdeur rechts aan het perron.

**Kortste route naar de uitgang** (38 vakjes):

1. 5 vakjes naar rechts
2. 1 vakje omlaag
3. 14 vakjes naar rechts (door een deur)
4. 3 vakjes omlaag
5. 3 vakjes naar rechts
6. 4 vakjes omlaag (door een deur)
7. 3 vakjes naar rechts
8. 4 vakjes omlaag
9. 1 vakje naar rechts

**Omweg langs de geheime kamer** (vanaf de start 27 vakjes tot de kist, daarna 25 naar de uitgang):

1. 5 vakjes naar rechts
2. 1 vakje omlaag
3. 20 vakjes naar rechts (door een deur, door de geheime muur)
4. 1 vakje omhoog

Van de kist naar de uitgang: 4 vakjes naar links; 1 vakje omlaag; 2 vakjes naar links (door de geheime muur); 3 vakjes omlaag; 3 vakjes naar rechts; 4 vakjes omlaag (door een deur); 3 vakjes naar rechts; 4 vakjes omlaag; 1 vakje naar rechts.

## Hoofdstuk 4: De Metrobuis

![Kaart van hoofdstuk 4](img/doorloop-4.png)

- **Je begint met:** sleutelhanger-opener, kurkenschieter, tapsleutel.
- **Vijanden (16):** 4 × lege glazen, 1 × lege pul, 2 × fusten, 1 × tapkraan, 1 × tapunit, 5 × lege blikjes, 2 × groene viltjes.
- **Te vinden:** 1 × licht bier, 1 × zwaar bier, 1 × donker bier, 1 × kroonkurken, 0 × CO2.
- **Truien:** uitspelen geeft "Licht aan het eind van de buis", de kist in de geheime kamer geeft "010".

Twee buizen met een dienstgang ertussen. De gestrande metro in de onderste buis geeft dekking tegen de tapkraan vlak voor de uitgang.

**Kortste route naar de uitgang** (38 vakjes):

1. 19 vakjes naar rechts
2. 3 vakjes omlaag (door een deur)
3. 1 vakje naar rechts
4. 4 vakjes omlaag
5. 7 vakjes naar rechts (door een deur)
6. 4 vakjes omlaag

**Omweg langs de geheime kamer** (vanaf de start 29 vakjes tot de kist, daarna 19 naar de uitgang):

1. 19 vakjes naar rechts
2. 3 vakjes omlaag (door een deur)
3. 1 vakje naar rechts
4. 1 vakje omlaag
5. 5 vakjes naar rechts (door de geheime muur)

Van de kist naar de uitgang: 5 vakjes naar links (door de geheime muur); 3 vakjes omlaag; 7 vakjes naar rechts (door een deur); 4 vakjes omlaag.

## Hoofdstuk 5: Metrostation Leuvehaven

![Kaart van hoofdstuk 5](img/doorloop-5.png)

- **Je begint met:** sleutelhanger-opener, kurkenschieter, tapsleutel.
- **Vijanden (12):** 2 × lege glazen, 1 × lege pul, 1 × fust, 1 × tapkraan, 1 × tapunit, 5 × lege blikjes, 1 × groen viltje.
- **Te vinden:** 1 × licht bier, 1 × zwaar bier, 1 × donker bier, 1 × kroonkurken, 0 × CO2.
- **Truien:** uitspelen geeft "Overstappen op bier", de kist in de geheime kamer geeft "Blik op oneindig".

Veel blikjes: snel, maar een tik is genoeg. De uitgang zit rechts in de onderste hal.

**Kortste route naar de uitgang** (39 vakjes):

1. 3 vakjes naar rechts
2. 6 vakjes omlaag (door een deur)
3. 1 vakje naar rechts
4. 2 vakjes omlaag
5. 7 vakjes naar rechts (door een deur)
6. 1 vakje omlaag
7. 1 vakje naar rechts
8. 2 vakjes omlaag (door een deur)
9. 13 vakjes naar rechts
10. 2 vakjes omlaag
11. 1 vakje naar rechts

**Omweg langs de geheime kamer** (vanaf de start 34 vakjes tot de kist, daarna 31 naar de uitgang):

1. 3 vakjes naar rechts
2. 6 vakjes omlaag (door een deur)
3. 1 vakje naar rechts
4. 2 vakjes omlaag
5. 7 vakjes naar rechts (door een deur)
6. 1 vakje omlaag
7. 7 vakjes naar rechts
8. 2 vakjes omhoog
9. 5 vakjes naar rechts (door de geheime muur)

Van de kist naar de uitgang: 10 vakjes naar links (door de geheime muur); 2 vakjes omlaag; 1 vakje naar links; 2 vakjes omlaag (door een deur); 13 vakjes naar rechts; 2 vakjes omlaag; 1 vakje naar rechts.

## Hoofdstuk 6: Onder de Maas

![Kaart van hoofdstuk 6](img/doorloop-6.png)

- **Je begint met:** sleutelhanger-opener, kurkenschieter, tapsleutel.
- **Vijanden (16):** 1 × leeg glas, 1 × lege pul, 2 × fusten, 1 × tapkraan, 1 × tapunit, 8 × lege blikjes, 2 × groene viltjes.
- **Te vinden:** 1 × licht bier, 1 × zwaar bier, 1 × donker bier, 1 × kroonkurken, 0 × CO2.
- **Truien:** uitspelen geeft "Onder de Maas door", de kist in de geheime kamer geeft "18 meter diep en nog dorst".

De buis maakt twee bochten. Bewaar vertraagde tijd voor het laatste stuk: daar staat een tapkraan vlak voor de uitgang.

**Kortste route naar de uitgang** (81 vakjes):

1. 24 vakjes naar rechts
2. 7 vakjes omlaag
3. 21 vakjes naar links
4. 3 vakjes omlaag
5. 24 vakjes naar rechts
6. 1 vakje omlaag
7. 1 vakje naar rechts

**Omweg langs de geheime kamer** (vanaf de start 63 vakjes tot de kist, daarna 50 naar de uitgang):

1. 24 vakjes naar rechts
2. 7 vakjes omlaag
3. 16 vakjes naar links
4. 2 vakjes omhoog (door een deur)
5. 1 vakje naar rechts
6. 2 vakjes omhoog
7. 5 vakjes naar rechts
8. 1 vakje omlaag
9. 5 vakjes naar rechts (door de geheime muur)

Van de kist naar de uitgang: 8 vakjes naar links (door de geheime muur); 1 vakje omhoog; 2 vakjes naar links; 2 vakjes omlaag; 1 vakje naar links; 2 vakjes omlaag (door een deur); 5 vakjes naar links; 3 vakjes omlaag; 24 vakjes naar rechts; 1 vakje omlaag; 1 vakje naar rechts.

## Hoofdstuk 7: De Brouwzaal

![Kaart van hoofdstuk 7](img/doorloop-7.png)

- **Je begint met:** sleutelhanger-opener, kurkenschieter, tapsleutel.
- **Vijanden (11):** 3 × tapkranen, 3 × tapunits, 5 × groene viltjes.
- **Te vinden:** 1 × licht bier, 1 × zwaar bier, 1 × donker bier, 1 × kroonkurken, 1 × CO2, en wapen 4.
- **Truien:** uitspelen geeft "Voor al je avonturen in de avonduren.", de kist in de geheime kamer geeft "Orange is the new wit".

De CO2-fles (de 4 op de kaart) ligt in de middelste kamer links. Die blaast alles achteruit.

**Kortste route naar de uitgang** (40 vakjes):

1. 4 vakjes naar rechts
2. 1 vakje omlaag
3. 5 vakjes naar rechts (door een deur)
4. 5 vakjes omlaag (door een deur)
5. 3 vakjes naar rechts
6. 1 vakje omlaag
7. 5 vakjes naar rechts (door een deur)
8. 4 vakjes omlaag (door een deur)
9. 2 vakjes naar rechts
10. 3 vakjes omlaag
11. 4 vakjes naar rechts
12. 2 vakjes omlaag
13. 1 vakje naar rechts

**Omweg langs de geheime kamer** (vanaf de start 34 vakjes tot de kist, daarna 22 naar de uitgang):

1. 4 vakjes naar rechts
2. 1 vakje omlaag
3. 9 vakjes naar rechts (door een deur)
4. 1 vakje omlaag
5. 6 vakjes naar rechts (door een deur)
6. 3 vakjes omlaag (door een deur)
7. 2 vakjes naar rechts
8. 6 vakjes omlaag (door de geheime muur)
9. 2 vakjes naar rechts

Van de kist naar de uitgang: 2 vakjes naar links; 2 vakjes omhoog (door de geheime muur); 4 vakjes naar links; 2 vakjes omlaag (door een deur); 2 vakjes naar rechts; 3 vakjes omlaag; 4 vakjes naar rechts; 2 vakjes omlaag; 1 vakje naar rechts.

## Hoofdstuk 8: Het Bottellokaal

![Kaart van hoofdstuk 8](img/doorloop-8.png)

- **Je begint met:** sleutelhanger-opener, kurkenschieter, tapsleutel, co2-fles.
- **Vijanden (13):** 1 × leeg glas, 2 × lege pullen, 1 × fust, 1 × tapkraan, 2 × tapunits, 6 × groene viltjes.
- **Te vinden:** 1 × licht bier, 1 × zwaar bier, 1 × donker bier, 2 × kroonkurken, 1 × CO2.
- **Truien:** uitspelen geeft "Tiny Beer, massive flavour.", de kist in de geheime kamer geeft "Geen poespas. Wel gezag.".

Je hebt hier alle vier de wapens. Tapunits rijden achteruit als je op ze afloopt, tot ze klem staan.

**Kortste route naar de uitgang** (42 vakjes):

1. 3 vakjes naar rechts
2. 1 vakje omlaag
3. 7 vakjes naar rechts (door een deur)
4. 1 vakje omlaag
5. 4 vakjes naar rechts (door een deur)
6. 10 vakjes omlaag (door een deur)
7. 3 vakjes naar rechts
8. 1 vakje omlaag
9. 4 vakjes naar rechts (door een deur)
10. 4 vakjes omlaag (door een deur)
11. 4 vakjes naar rechts

**Omweg langs de geheime kamer** (vanaf de start 21 vakjes tot de kist, daarna 37 naar de uitgang):

1. 1 vakje naar rechts
2. 5 vakjes omlaag (door een deur)
3. 2 vakjes naar rechts
4. 3 vakjes omlaag
5. 2 vakjes naar rechts (door een deur)
6. 3 vakjes omlaag
7. 5 vakjes naar links (door de geheime muur)

Van de kist naar de uitgang: 10 vakjes naar rechts (door de geheime muur); 3 vakjes omhoog; 4 vakjes naar rechts (door een deur); 4 vakjes omlaag (door een deur); 3 vakjes naar rechts; 1 vakje omlaag; 4 vakjes naar rechts (door een deur); 4 vakjes omlaag (door een deur); 4 vakjes naar rechts.

## Hoofdstuk 9: De Koelcel

![Kaart van hoofdstuk 9](img/doorloop-9.png)

- **Je begint met:** sleutelhanger-opener, kurkenschieter, tapsleutel, co2-fles.
- **Vijanden (3):** 2 × lege glazen, 1 × de Hoofdkraan.
- **Te vinden:** 1 × licht bier, 2 × zwaar bier, 1 × donker bier, 2 × kroonkurken, 2 × CO2.
- **Truien:** uitspelen geeft "Uitgestorven lekker!", de kist in de geheime kamer geeft "Dikke vette imperial stout.".

De eindbaas. De uitgang rechts blijft op slot tot de Hoofdkraan dicht is. Loop rondjes om de vaten: zijn stralen gaan rechtdoor. Onder de helft wordt hij feller; bewaar daar je CO2 en vertraagde tijd voor. Links liggen bier en munitie in twee kamertjes.

**Kortste route naar de uitgang** (35 vakjes):

1. 1 vakje naar rechts
2. 5 vakjes omlaag (door een deur)
3. 2 vakjes naar rechts
4. 3 vakjes omlaag
5. 19 vakjes naar rechts (door een deur)
6. 2 vakjes omhoog
7. 1 vakje naar rechts
8. 1 vakje omhoog
9. 1 vakje naar rechts

**Omweg langs de geheime kamer** (vanaf de start 23 vakjes tot de kist, daarna 30 naar de uitgang):

1. 1 vakje naar rechts
2. 5 vakjes omlaag (door een deur)
3. 2 vakjes naar rechts
4. 3 vakjes omlaag
5. 3 vakjes naar rechts (door een deur)
6. 3 vakjes omlaag
7. 6 vakjes naar links (door de geheime muur)

Van de kist naar de uitgang: 18 vakjes naar rechts (door de geheime muur); 1 vakje omhoog; 4 vakjes naar rechts; 4 vakjes omhoog; 1 vakje naar rechts; 1 vakje omhoog; 1 vakje naar rechts.

## Na hoofdstuk 9

Na de eindbaas volgt het slot van het verhaal en de aftiteling. In het menu kun je daarna elk hoofdstuk los kiezen en in de kleedkamer je truien bekijken (20 in totaal).

## Waar je op de telefoon op kunt letten

- Loopt het beeld vloeiend, ook in de grote zalen (hoofdstuk 3, 5 en 9)?
- Reageren de linker duim (lopen) en de rechter duim (kijken) tegelijk goed?
- Zijn de vier knoppen goed te raken en zitten ze niet achter een inkeping of ronde hoek van het scherm?
- Werkt het geluid en de muziek na de eerste tik, en stopt het als je het spel naar de achtergrond doet?
- Zijn de teksten in de verhaalschermen, gesprekken en puzzeltjes leesbaar en passen ze op het scherm?
- Lukt het invullen van je naam voor de ranglijst met het schermtoetsenbord?
- Blijft je voortgang staan als je de pagina sluit en weer opent?
