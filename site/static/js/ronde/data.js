/* Laatste Ronde - de gegevens: levels, verhaal, truien, vijanden en wapens.
 *
 * Een level is een plattegrond van tekens. Elke regel is een rij vakjes.
 *
 *   #  %  =   muur (drie soorten, het uiterlijk staat bij het level)
 *   .         vloer
 *   D         deur (gaat vanzelf open)
 *   S         geheime muur (gaat open als je er "gebruik" op doet)
 *   X         de uitgang (hier zit een puzzeltje op)
 *   P         hier begint de speler
 *   L         lamp
 *   O         houten vat (staat in de weg)
 *   M         puzzelkist (in een geheime kamer)
 *   R         toog (de bar), B barman
 *   T         statafel, n bezoeker, F een F1RSTIE (met ze praten geeft tips)
 *   V Y       automaat met 0,0 en met frisdrank
 *   Q J K     barbecue, jukebox, flipperkast
 *   N r       labelaar (staat op de keukentafel) en een fles Tralala
 *   H z       zitbank, en een zitbank met een F1RSTIE erop
 *   C G       keukenstoel, en een stoel met een F1RSTIE erop
 *   A i       affiche en dartbord (hangen aan de muur naast het vakje)
 *   g p f k u v Z   vijanden: glas, pul, fust, tapkraan, tapunit, viltje, eindbaas
 *   b h t     bieren: licht (leven), zwaar (veel leven), donker (vertraagde tijd)
 *   c o       kroonkurken en CO2 (munitie)
 *   2 3 4     wapens: kurkenschieter, tapsleutel, CO2-fles
 */
(function () {
  'use strict';
  var LR = window.LR = window.LR || {};

  LR.WAPENS = [
    { id: 1, naam: 'Sleutelhanger-opener', soort: 'slag', bereik: 1.25, hoek: 0.5, schade: 22, tempo: 0.32, munitie: null },
    { id: 2, naam: 'Kurkenschieter', soort: 'schot', schade: 18, tempo: 0.2, munitie: 'kurken' },
    { id: 3, naam: 'Tapsleutel', soort: 'slag', bereik: 1.7, hoek: 0.95, schade: 60, tempo: 0.62, munitie: null, duw: 3 },
    { id: 4, naam: 'CO2-fles', soort: 'wolk', bereik: 5.5, hoek: 0.42, schade: 34, tempo: 0.75, munitie: 'co2', duw: 6 }
  ];

  LR.VIJANDEN = {
    g: { naam: 'Leeg glas', beeld: 'glas', hp: 20, snel: 2.5, r: 0.22, h: 0.55, gedrag: 'bijt', schade: 6, tempo: 0.7 },
    p: { naam: 'Lege pul', beeld: 'pul', hp: 60, snel: 1.7, r: 0.27, h: 0.62, gedrag: 'bijt', schade: 12, tempo: 0.9 },
    f: { naam: 'Fust', beeld: 'fust', hp: 110, snel: 1.0, r: 0.32, h: 0.7, gedrag: 'rol', schade: 22, tempo: 2.6 },
    k: { naam: 'Tapkraan', beeld: 'kraan', hp: 50, snel: 0, r: 0.25, h: 0.85, gedrag: 'toren', schade: 9, tempo: 1.6 },
    u: { naam: 'Tapunit', beeld: 'unit', hp: 80, snel: 1.1, r: 0.33, h: 0.8, gedrag: 'schutter', schade: 9, tempo: 2.2 },
    l: { naam: 'Leeg blikje', beeld: 'blikje', hp: 14, snel: 3.3, r: 0.18, h: 0.4, gedrag: 'bijt', schade: 4, tempo: 0.55 },
    v: { naam: 'Groen viltje', beeld: 'viltje', hp: 45, snel: 2.15, r: 0.3, h: 0.9, gedrag: 'bijt', schade: 14, tempo: 0.8 },
    a: { naam: 'De Labelaar', beeld: 'labelaarboos', hp: 340, snel: 0, r: 0.34, h: 1.0, gedrag: 'toren', schade: 8, tempo: 0.8, schot: 'etiket' },
    Z: { naam: 'De Hoofdkraan', beeld: 'baas', hp: 900, snel: 0.45, r: 0.6, h: 1.0, gedrag: 'baas', schade: 10, tempo: 1.8 }
  };

  LR.BIEREN = {
    b: { namen: ['Jelle', 'Yellow Jelster', 'Witwasser', 'Mini Mango'], kleur: '#f2c23a', tekst: '+20 leven' },
    h: { namen: ['Niks geen tralala', 'Koekje er bij?', 'Allemaal Tralala'], kleur: '#d9661f', tekst: '+50 leven' },
    t: { namen: ['She Likes The Dark', 'Mastör', 'Nacht burgemeester'], kleur: '#3a2a22', tekst: 'vertraagde tijd bijgevuld' },
    r: { namen: ['Niks geen tralala'], kleur: '#b8232a', tekst: 'je ziet dubbel, maar je hand wordt vast' }
  };

  /* Truien. "hoe" zegt hoe je hem krijgt: start, einde van level n, of het geheim van level n. */
  LR.TRUIEN = [
    { id: 'jelster', kleur: '#f9b233', inkt: '#1b1509', tekst: 'J*', hoe: 'start' },
    { id: 'jelle', kleur: '#e9d9a6', inkt: '#3a2a10', tekst: 'Door Jelle, voor Jelle', hoe: 'einde1' },
    { id: 'hammer', kleur: '#1d1d22', inkt: '#f9b233', tekst: 'Stop! Hammer time', hoe: 'geheim1' },
    { id: 'vat', kleur: '#7a3b1d', inkt: '#f6e7c8', tekst: 'Liefde van het vat.', hoe: 'einde2' },
    { id: 'koekies', kleur: '#c98a3c', inkt: '#2a1606', tekst: 'Niet lullen maar koekies!', hoe: 'geheim2' },
    { id: 'avond', kleur: '#27304f', inkt: '#f2d98a', tekst: 'Voor al je avonturen in de avonduren.', hoe: 'einde7' },
    { id: 'wit', kleur: '#f36a12', inkt: '#ffffff', tekst: 'Orange is the new wit', hoe: 'geheim7' },
    { id: 'tiny', kleur: '#2f7d6b', inkt: '#f4f4e8', tekst: 'Tiny Beer, massive flavour.', hoe: 'einde8' },
    { id: 'gezag', kleur: '#55585e', inkt: '#f9b233', tekst: 'Geen poespas. Wel gezag.', hoe: 'geheim8' },
    { id: 'stout', kleur: '#0f0d0c', inkt: '#e8e2d6', tekst: 'Dikke vette imperial stout.', hoe: 'geheim10' },
    { id: 'tonka', kleur: '#e2579a', inkt: '#1b1509', tekst: 'Uitgestorven lekker!', hoe: 'einde10' },
    { id: 'scheef', kleur: '#6b4a2b', inkt: '#f6e7c8', tekst: 'Scheef geplakt, recht gedronken', hoe: 'einde9' },
    { id: 'bubbel', kleur: '#b8232a', inkt: '#fff4e0', tekst: 'Geen bubbels, wel Tralala', hoe: 'geheim9' },
    { id: 'metro', kleur: '#17643c', inkt: '#f4f1e4', tekst: 'Laatste metro gemist', hoe: 'einde3' },
    { id: 'zwart', kleur: '#f2c21a', inkt: '#16181b', tekst: 'Ik reed zwart. Het bier ook.', hoe: 'geheim3' },
    { id: 'buis', kleur: '#2a2d31', inkt: '#f2c21a', tekst: 'Licht aan het eind van de buis', hoe: 'einde4' },
    { id: 'nul10', kleur: '#d9661f', inkt: '#101113', tekst: '010', hoe: 'geheim4' },
    { id: 'haven', kleur: '#1e6fb5', inkt: '#f4f1e4', tekst: 'Overstappen op bier', hoe: 'einde5' },
    { id: 'blik', kleur: '#c9ced1', inkt: '#16181b', tekst: 'Blik op oneindig', hoe: 'geheim5' },
    { id: 'maas', kleur: '#0f2f4a', inkt: '#9fd0f0', tekst: 'Onder de Maas door', hoe: 'einde6' },
    { id: 'diep', kleur: '#2f7d6b', inkt: '#f4f1e4', tekst: '18 meter diep en nog dorst', hoe: 'geheim6' },
    { id: 'f1rst', kleur: '#0c0c0e', inkt: '#e0161b', tekst: 'F1RSTBLOOD', hoe: 'praat' }
  ];

  LR.LEVELS = [
    {
      naam: 'De Proeverij', wapens: 1,
      tips: [
        'Zie je ergens een kleine J* in de muur gekrast? Ga ervoor staan en gebruik hem. Daar zit een kamer achter.',
        'Licht bier geeft je leven terug. Een zware jongen geeft nog veel meer, ook als je al vol zit.',
        'Donker bier vult je vertraagde tijd. Houd die knop ingedrukt en alles gaat traag, behalve jij.',
        'In de kamer met het dartbord zit rechts een muur los. Dat heb je niet van mij.',
        'De automaten doen het nog. 0,0 geeft je wat leven, frisdrank een beetje vertraagde tijd.'
      ],
      muren: { '#': 'hout', '%': 'baksteen', '=': 'flessen' }, vloer: 'planken', plafond: 'balken',
      mist: [0.10, 0.07, 0.04], licht: [1.0, 0.86, 0.66], kijk: 0,
      verhaal: [
        { beeld: 'glas', tekst: 'Rotterdam, kwart over twaalf. Het regende niet. Het regent nooit als je het nodig hebt.' },
        { beeld: 'kraan', tekst: 'Ik had de laatste ronde gegeven en de proeverij afgesloten. Toen hoorde ik het: het sissen van een tapkraan die niemand had opengezet.' },
        { beeld: 'viltje', tekst: 'Op de bar lag een viltje. Groen. Niet van ons. Het lag er te stil bij, zoals alleen dingen doen die iets van plan zijn.' },
        { beeld: 'opener', tekst: 'De glazen op het rek draaiden zich om. Allemaal tegelijk. Ik had alleen de opener aan mijn sleutelbos. Klein ding. Maar hij had nog nooit een dop laten zitten.' }
      ],
      kaart: [
        '########=====###########',
        '#P..L.A#.B....#....k..A#',
        '#......D.RRR.g#........#',
        '#V...F.#......D...L....#',
        '####D###..L.Tn#......g.#',
        '#i...n.#J.....####D#####',
        '#.b..T.#..g..K#Y......Q#',
        '#..L...####D###..L..c..#',
        '#......S..#....g.......#',
        '#..g...#M.#.2......g...#',
        '####D#####......##D#####',
        '#A......n#..L...#......#',
        '#..L..c..D......#..L.h.#',
        '#...TF...#...g..D......#',
        '#.g......####...#....g.#',
        '#........#b.D...#####D##',
        '#####D####..#...#A.....#',
        '#......#######..D..L...X',
        '#Y.L.t.......D..#......#',
        '########################'
      ]
    },
    {
      naam: 'De Kelder', wapens: 2,
      tips: [
        'Een fust rolt alleen rechtdoor. Stap opzij, dan knalt het tegen de muur en is het even duizelig.',
        'De grote tapsleutel ligt midden in de kelder. Die slaat alles in een keer weg wat voor je staat.',
        'Helemaal rechts, halverwege de kelder, klinkt de muur hol. Zoek de J*.',
        'Spaar je kroonkurken voor wat ver weg staat. Wat dichtbij komt, sla je.'
      ],
      muren: { '#': 'steen', '%': 'baksteen', '=': 'flessen' }, vloer: 'beton', plafond: 'gewelf',
      mist: [0.04, 0.05, 0.07], licht: [0.80, 0.86, 1.0], kijk: 0,
      verhaal: [
        { beeld: 'fust', tekst: 'De keldertrap kraakte zoals altijd. Wat beneden rolde, kraakte niet. Dat dreunde.' },
        { beeld: 'fust', tekst: 'Fusten. Vol, zwaar en uit zichzelf in beweging. Al die jaren brouwde ik bier. Nu wilde het bier mij.' },
        { beeld: 'pul', tekst: 'Achterin liep een bierleiding die ik niet kende. Dik als een arm, dwars door de keldermuur, de grond in. Iemand tapte mijn brouwerij af. En niet voor een feestje.' },
        { beeld: 'opener', tekst: 'Ergens tussen de stellingen hing de grote tapsleutel. Daarmee krijg je alles open. Ook een fust dat niet open wil.' }
      ],
      kaart: [
        '##########################',
        '#P..A#i...B..#Y....f....Q#',
        '#....D..LRRR.#........Tn.#',
        '#n.L.#.......D....L......#',
        '#....#T.p...K#......O..p.#',
        '##D###F......#####D#######',
        '#....#####D###A......#...#',
        '#.c..#A......#..L....D.h.#',
        '#....#..L..g.#.......#...#',
        '#.g..D.......D....f..#####',
        '#....#....O..#.......#M..#',
        '######..3....#####D###...#',
        '#....#.......#.......S...#',
        '#.b..###D#####..L....#####',
        '#....#F.....#........#...#',
        '#..L.D..L...D....p...D.t.#',
        '#....#...f..#........#...#',
        '#.p..#......####D#####D###',
        '#....#..c...#V....L..J...X',
        '##########################'
      ]
    },
    {
      naam: 'Metrostation Beurs', wapens: 3,
      tips: [
        'De kiosk in de stationshal is nog open. De barvrouw weet meer dan ze zegt.',
        'In de hal zit een tegelwand los, rechts achterin. Kijk of er een J* op gloeit.',
        'Op het perron is het breed. Laat de fusten langs je heen rollen, het spoor op.',
        'De uitgang is de dienstdeur aan het eind van het perron. Daarachter begint de buis.'
      ],
      muren: { '#': 'metrotegel', '%': 'metrobord', '=': 'metrostel' }, vloer: 'perron', plafond: 'tlplafond',
      affiches: ['poster7', 'poster8', 'poster1', 'poster4'],
      mist: [0.03, 0.04, 0.05], licht: [0.82, 0.92, 1.0], kijk: 0,
      verhaal: [
        { beeld: 'pul', tekst: 'De leiding kwam uit in een dienstgang. Tegels, tl-licht, de geur van remstof. Ik kende die geur. Metrostation Beurs, een verdieping onder de stad.' },
        { beeld: 'glas', tekst: 'De laatste metro was al weg. De roltrappen stonden stil. Op het bord stond geen vertrektijd meer. Alleen twee woorden: laatste ronde.' },
        { beeld: 'unit', tekst: 'Tussen de poortjes reed iets wat daar niet hoorde. Een tapunit. Hij had niet ingecheckt. Ik ook niet. Vannacht reden we allebei zwart.' },
        { beeld: 'fust', tekst: 'De leiding liep het perron over en verdween in de buis. Wie mijn bier wilde, pompte het onder de hele stad door.' }
      ],
      kaart: [
        '############################',
        '#P...A.#.....L.....A.#....M#',
        '#......D.............S.....#',
        '#..L...#..T.n....g...#..h..#',
        '#.W....#.............#######',
        '#......#..V.Y....RRR.......#',
        '###D####..........B...L....#',
        '#......#####D######....g...#',
        '#..g...#..l....L..#####D####',
        '#......D....p.l...D........#',
        '#..L...#.....E....#..u..L..#',
        '#W....g#...W..W...#......g.#',
        '########....v.....#....k...#',
        '%....l.l............v...c..X',
        '%..L.....F..L....n...L.....%',
        '%b..........f..g...........%',
        '============================'
      ]
    },
    {
      naam: 'De Metrobuis', wapens: 3,
      tips: [
        'Een fust dat door de buis rolt, stopt niet voor je. Zoek een nis of een dwarsgang.',
        'Halverwege de dienstgang zit een losse wand met een J*. Daarachter ligt wat lekkers.',
        'De gestrande metro in de onderste buis geeft dekking tegen de tapkraan.',
        'In de dienstruimte staat een noodbar. Vraag me niet waarom. Het is Rotterdam.'
      ],
      muren: { '#': 'tunnel', '%': 'graffiti', '=': 'metrostel' }, vloer: 'spoor', vloer2: { naam: 'beton', van: 3, tot: 9 }, plafond: 'tlplafond',
      affiches: ['poster8', 'poster7', 'poster2'],
      mist: [0.015, 0.02, 0.03], licht: [0.72, 0.84, 1.0], kijk: 0,
      verhaal: [
        { beeld: 'fust', tekst: 'In de buis is het nooit helemaal donker en nooit helemaal stil. Kabels zoemen. Water tikt. En ergens voor me rolde iets zwaars over de rails.' },
        { beeld: 'viltje', tekst: 'Op de wand had iemand 010 gespoten. Eronder plakte een viltje. Groen. Nat. Het liet los en keek me aan met twee rode sterren.' },
        { beeld: 'kraan', tekst: 'Halverwege stond een metro stil, deuren open, licht aan. De reizigers waren doorgelopen naar een dienstruimte. Daar werd getapt. In Rotterdam wordt altijd ergens getapt.' },
        { beeld: 'opener', tekst: 'De leiding boog af naar een luik in het plafond. Ik wist wat daarboven lag. Mijn eigen brouwzaal. Het luik zat dicht. De buis liep door, naar het volgende station.' }
      ],
      kaart: [
        '##############################',
        '#P.....L..l..g......L....v...#',
        '#..........l...f........g....#',
        '###D######%%%%######D#########',
        '#.....#.A......i.#....#......#',
        '#.RRR.#..T.n..W..D.g..S...M..#',
        '#..B..#......J...#....#......#',
        '#.....D..F....K..#.g..########',
        '#.L...#....L.....#....D...L..#',
        '###D######D#######D####......#',
        '#......L.l.....u.....L...v...#',
        '#.p..........==========....k.#',
        '#..............t....f....c..X#',
        '#b.....L....ll........L.....h#',
        '##############################'
      ]
    },
    {
      naam: 'Metrostation Leuvehaven', wapens: 3,
      tips: [
        'Lege blikjes zijn snel maar stellen weinig voor. Een tik en ze liggen plat.',
        'Achter de wachtruimte zit een losse tegelwand. De J* gloeit er zachtjes.',
        'De twee metrostellen op het spoor geven dekking. Loop er niet tussen als er een fust aankomt.',
        'De uitgang zit beneden, aan het eind van de onderste hal.'
      ],
      muren: { '#': 'metrotegel', '%': 'metrobord2', '=': 'metrostel' }, vloer: 'perron', vloer2: { naam: 'spoor', van: 1, tot: 2 }, plafond: 'tlplafond',
      affiches: ['poster8', 'poster7', 'poster4', 'poster2'],
      mist: [0.03, 0.04, 0.06], licht: [0.80, 0.90, 1.0], kijk: 0,
      verhaal: [
        { beeld: 'blikje', tekst: 'Leuvehaven. Het luik naar mijn brouwzaal zat dichtgelast. Vers. De lasnaad was nog warm. Iemand wilde dat ik doorliep.' },
        { beeld: 'blikje', tekst: 'Het perron ritselde. Blikjes. Leeg, gedeukt en met honderden. Ze rolden niet weg van mijn voeten. Ze rolden ernaartoe.' },
        { beeld: 'viltje', tekst: 'Op het spoor stonden twee metrostellen, deuren open, niemand erin. Alleen viltjes op de stoelen. Die hadden wel een zitplaats.' },
        { beeld: 'opener', tekst: 'De leiding liep verder naar het zuiden. Naar de rivier. Ik volgde. Een brouwer laat zijn bier niet alleen de stad in gaan.' }
      ],
      kaart: [
        '############################',
        '#P....L.......l.l....L...l.#',
        '#......====.........====...#',
        '#..........................#',
        '#..W..n...L..E....W...F..L.#',
        '#...........l..............#',
        '####D#######%%%%%###########',
        '#.....#..A.......i..#......#',
        '#.RRR.#...T.n.......S...M..#',
        '#..B..D......J...K..#..h...#',
        '#.L...#..V.Y....L...#......#',
        '####D########D##############',
        '#..........p......f......L.#',
        '#..L...u......L............#',
        '#.W......v.....k....W..c...X',
        '#b.....g...l...g......t....#',
        '############################'
      ]
    },
    {
      naam: 'Onder de Maas', wapens: 3,
      tips: [
        'Hier beneden hoor je ze eerder dan je ze ziet. Blijf even staan en luister.',
        'In de pompkamer zit een losse wand. De J* zit rechts, naast de jukebox.',
        'De buis maakt twee bochten. Achter elke bocht staat iets te wachten.',
        'Bewaar je vertraagde tijd voor het laatste stuk. Daar staat een kraan aan het eind.'
      ],
      muren: { '#': 'lek', '%': 'graffiti', '=': 'metrostel' }, vloer: 'spoor', vloer2: { naam: 'beton', van: 4, tot: 6 }, plafond: 'tlplafond',
      affiches: ['poster7', 'poster8'],
      mist: [0.01, 0.03, 0.035], licht: [0.62, 0.86, 0.95], kijk: 0,
      verhaal: [
        { beeld: 'fust', tekst: 'Achttien meter onder de Maas. Boven me een rivier, om me heen beton dat zweette. Het water wilde naar binnen. Ik begreep het wel. Iedereen wil ergens binnen.' },
        { beeld: 'kraan', tekst: 'De leiding trilde nu. Er werd gepompt, hard, in de verkeerde richting. Niet de stad in. Terug. Alles wat ze hadden afgetapt, ging naar één plek.' },
        { beeld: 'blikje', tekst: 'In de pompkamer zaten mensen die de laatste metro hadden gemist. Ze dronken wat er was. Niemand vroeg waar het vandaan kwam. Verstandige mensen.' },
        { beeld: 'opener', tekst: 'Aan het eind van de buis hing een ladder omhoog. Bovenaan rook het naar mout. Ik was weer thuis. De deur stond dit keer open. Dat is nooit een goed teken.' }
      ],
      kaart: [
        '##############################',
        '#P.....L......l...f.....L....#',
        '#...........l..........g.....#',
        '#########%%%%############..l.#',
        '#L....#.A....i..#......##....#',
        '#.RRR.#..T.n....S...M..##.L..#',
        '#..B..D.....J.W.#......##....#',
        '###D#####D###############....#',
        '#....L.....u.......L......v..#',
        '#..l....====.....l...........#',
        '#....#########################',
        '#..L......p.....l.....L......#',
        '#.....f.......v......k...c...X',
        '#b......l.......t.....l.....h#',
        '##############################'
      ]
    },
    {
      naam: 'De Brouwzaal', wapens: 3,
      tips: [
        'Tapkranen staan stil maar spugen ver. Blijf bewegen, dan missen ze.',
        'De viltjes zwieren heen en weer. Wacht tot ze dichtbij zijn en sla dan.',
        'Bij de ketels ligt een CO2-fles. Die blaast alles achteruit wat voor je staat.',
        'In de grote zaal rechts: kijk eens goed naar de onderste muur.'
      ],
      muren: { '#': 'tegels', '%': 'baksteen', '=': 'ketel' }, vloer: 'ruit', plafond: 'buizen',
      mist: [0.07, 0.06, 0.03], licht: [1.0, 0.93, 0.80], kijk: 0,
      verhaal: [
        { beeld: 'kraan', tekst: 'De ladder kwam uit onder mijn eigen brouwzaal. Alles stond aan. De ketels kookten, de pompen draaiden. Iemand brouwde hier. Ik was het niet.' },
        { beeld: 'viltje', tekst: 'Toen zag ik waar ze vandaan kwamen. De groene viltjes. Iemand had ze in de leidingen gepropt. Ze hadden zich volgezogen en kwamen er groter uit. Manshoog. Met honger.' },
        { beeld: 'unit', tekst: 'De rijdende tapunits deden met ze mee. Verraders op wieltjes. Bij de ketels lag nog een CO2-fles. Druk genoeg om een heel feest weg te blazen.' }
      ],
      kaart: [
        '##########################',
        '#P...A#........=OB.....uJ#',
        '#.....D...L....=RRR.L....#',
        '#n.L..#........D......TF.#',
        '#.....#..k.....=.....v..n#',
        '###D###........=####D#####',
        '#.....####D#####.........#',
        '#..c..#A......K#...L...b.#',
        '#.....#...L..v.D.........#',
        '#.k...#i.......#....u....#',
        '#.....D....4...#.........#',
        '#..L..#........###D###S###',
        '#.....#V.v....Q#.....#..M#',
        '###D#######D####..L..#...#',
        '#Y.....#.......#.....#####',
        '#..L...D...L...D..k......#',
        '#....u.#F....o.#.....L.h.#',
        '#.t....#.v.....#..v......X',
        '##########################'
      ]
    },
    {
      naam: 'Het Bottellokaal',
      tips: [
        'Tapunits houden afstand. Loop op ze af, dan rijden ze achteruit tot ze klem staan.',
        'In het middelste lokaal zit links een muur los. Daar staat een kist.',
        'Vertraagde tijd is het meest waard als er veel tegelijk op je af komt.'
      ],
      muren: { '#': 'tegels', '%': 'flessen', '=': 'ketel' }, vloer: 'beton', plafond: 'buizen',
      mist: [0.03, 0.07, 0.05], licht: [0.85, 1.0, 0.90], kijk: 0,
      verhaal: [
        { beeld: 'pul', tekst: 'De bottellijn ratelde. Flessen zonder etiket schoven voorbij, gevuld met iets dat ik niet had gebrouwen.' },
        { beeld: 'viltje', tekst: 'Op de werkbank lag een bestelbon. Geen naam. Alleen een letter. Een H. En een adres dat ik maar al te goed kende: mijn eigen koelcel.' },
        { beeld: 'baas', tekst: 'Daar staat de Hoofdkraan. Eén hendel voor de hele brouwerij. Wie die hendel heeft, heeft alles. Ik moest erheen voor het ochtend werd.' }
      ],
      kaart: [
        '############################',
        '#P..A#K....i%......#.....BO#',
        '#....D..L...%..v...D...LRRR#',
        '#n.L.#......D......#n....p.#',
        '#....#..g...%...L..#T.v...J#',
        '##D###......%......###D#####',
        '#....###D####%%D%%%#.......#',
        '#.b..#A.....#......#Y.L..c.#',
        '#....#..L...#..u...D.......#',
        '#.v..D......D......#...f...#',
        '#....#...p..#Tn.L..#......Q#',
        '######......#......####D####',
        '#M...S......###D####.......#',
        '#....#..o...#......#..L..h.#',
        '######......#..L...D.......#',
        '#V...###D####......#..u..v.#',
        '#.t..#F.....#...k..#.......#',
        '#....D..L...D......###D#####',
        '#.c..#....v.#..v...#......X#',
        '############################'
      ]
    },
    {
      naam: 'De Keukentafel', wapens: 4, tafel: true, automaat: true,
      tips: [
        'Die labelaar liegt. Kijk naar het etiket zelf, niet naar wat hij zegt.',
        'Nuchter krijg je geen etiket recht. Neem een Tralala. Of drie. Dan gaat het vanzelf.',
        'Bubbels betekent te weinig druk. Kreukels betekent te veel.',
        'Hangt het etiket naar links? Draai de hoek dan naar rechts. En andersom.',
        'Zit het etiket te hoog op de fles? Zet de geleider lager.',
        'Elke keer als je aan een knop zit, verzet hij stiekem iets anders. Met genoeg Tralala op houdt hij je niet meer bij.',
        'In de kamer linksonder zit een wand los. Kijk of er een J* op gloeit.'
      ],
      muren: { '#': 'tegels', '%': 'planken', '=': 'flessen' }, vloer: 'planken', plafond: 'balken',
      mist: [0.05, 0.04, 0.03], licht: [1.0, 0.92, 0.78], kijk: 0,
      verhaal: [
        { beeld: 'f1rstie2zit', tekst: 'Boven het bottellokaal brandde nog licht. Een keuken. Een tafel zo lang als een perron, een hoekbank langs de muur, acht stoelen eromheen. En overal F1RSTIES, met flessen zonder etiket tot aan de rand.' },
        { beeld: 'labelaar', tekst: 'Midden op tafel stond de labelaar. Wit staal, zwarte rollen, een slinger die glom van het vele draaien. De knoppen stonden alsof iemand er dronken aan had gezeten. "Ik sta perfect afgesteld," zei hij. Elk etiket dat eruit kwam hing scheef en zat vol bubbels.' },
        { beeld: 'bierr', tekst: '"Draai nog eens aan die knop," zei de labelaar. "Bijna goed." Een F1RSTIE schoof me een Tralala toe. "Eerst drinken," zei ze. "Nuchter win je het niet van dat ding."' }
      ],
      kaart: [
        '############################',
        '#P..A#.....L.........L....V#',
        '#....D.....................#',
        '#.L..#HHzHHzHHHzHHHzHHH....#',
        '#..l.#HRRRRRRNRRRRRRRRRG.L.#',
        '##D###..G.C.G.C.G.C.G....Q.#',
        '#....#.....................#',
        '#.v..#r.....L.......L....r.#',
        '#....###D#########D####D####',
        '#.c..#...r..%......#.......#',
        '#....D..v...%..l.l.D..L..h.#',
        '######......%......#..u....#',
        '#M...S...L..D...L..#......X#',
        '#....#.b....%.t..v.#.o...v.#',
        '############################'
      ]
    },
    {
      naam: 'De Koelcel',
      tips: [
        'De Hoofdkraan wordt feller als hij half leeg is. Bewaar daar je CO2 voor.',
        'Blijf rondjes lopen om de vaten. Zijn stralen gaan rechtdoor.',
        'Linksonder in de koelcel, aan het eind van de onderste rij, zit een kamer.'
      ],
      muren: { '#': 'staal', '%': 'staal', '=': 'ketel' }, vloer: 'ruit', plafond: 'buizen',
      mist: [0.05, 0.08, 0.11], licht: [0.78, 0.92, 1.0], kijk: 0, baas: true,
      verhaal: [
        { beeld: 'baas', tekst: 'Vier graden. Mijn adem bleef hangen. In het midden van de koelcel stond hij: de Hoofdkraan. Vijf tappen, allemaal open, allemaal op mij gericht.' },
        { beeld: 'viltje', tekst: 'De viltjes hadden hem wakker gemaakt. Of hij hen. Het deed er niet meer toe. Eén van ons zou vannacht dichtgaan.' },
        { beeld: 'opener', tekst: 'Ik woog de opener in mijn hand. Laatste ronde, zeiden ze altijd. Dit was hem.' }
      ],
      kaart: [
        '##########################',
        '#P..A#..B...i.........TFJ#',
        '#....D.RRRL.........L....#',
        '#.h..#n..................#',
        '#....#.....O...g...O.....#',
        '##D###...................#',
        '#....#.........Z.........X',
        '#nc..#n..................#',
        '#.o..#.....O.......O....K#',
        '#....D...............g...#',
        '#.b..#V...L.........L....#',
        '######Y.................Q#',
        '#M..S...c....h....o.nT.t.#',
        '#...######################',
        '##########################'
      ]
    }
  ];

  LR.SLOT = [
    { beeld: 'baas', tekst: 'De Hoofdkraan zakte door zijn voet. Ik draaide de hendel dicht. Voor het eerst die nacht was het stil. In de brouwerij, en diep daaronder in de buis.' },
    { beeld: 'viltje', tekst: 'De laatste viltjes dreven weg in het afvoerputje. Klein weer. Groen nog steeds. Sommige dingen spoel je er nooit helemaal uit.' },
    { beeld: 'fles', tekst: 'Ik pakte een flesje Jelle uit de koeling en trok het open. Met de kleine opener. Door Jelle, voor Jelle. Buiten begon het eindelijk te regenen. Om half zes reed de eerste metro weer.' }
  ];

  /* Wat de mensen in de brouwerij zeggen voor ze een tip geven. */
  LR.PRAAT = {
    n: { naam: 'Bezoeker', zinnen: [
      'Ik kwam voor de rondleiding. Dit stond niet in de folder.',
      'Zeg, is dit de proeverij of het doolhof?',
      'Ik blijf hier staan tot het over is. Bij het bier.',
      'Mijn glas liep net zelf weg. Dat doet het thuis nooit.',
      'Ik heb vijf sterren gegeven. Dat pas ik straks misschien aan.',
      'Mijn man denkt dat ik bij de boekenclub zit.',
      'Is dit zo\'n escaperoom? Dan wil ik mijn geld terug. Of een biertje.',
      'Ik ben niet verdwaald. Ik doe een uitgebreide rondleiding.',
      'Ze zeiden: kom gezellig proeven. Niemand zei dat het bier terug zou proeven.',
      'Ik heb net een fust zien rennen. Ik stop met drinken. Morgen.',
      'Weet jij waar de wc is? Laat maar, ik durf toch niet.',
      'Die viltjes kijken me aan. Viltjes horen niet te kijken.',
      'Ik heb een foto gemaakt voor de groepsapp. Niemand gelooft me.',
      'Zolang de jukebox het doet, blijf ik.' ] },
    F: { naam: 'F1RSTIE', zinnen: [
      'F1RSTBLOOD staat er op mijn shirt. Vanavond klopt dat bijna.',
      'F1RSTIES! Wij waren er als eerste bij. Nu willen we er ook als eerste weer uit.',
      'Een echte F1RSTIE laat geen bier staan. Maar dit bier laat ons niet staan.',
      'Ik heb alle bieren van Jelster geproefd. Geen een beet ooit terug. Tot vanavond.',
      'Wij krijgen het nieuwe bier altijd als eerste. Vanavond kregen we het ook als eerste naar ons hoofd.',
      'F1RSTIE zijn is een roeping. En een abonnement.',
      'Ik sta al jaren vooraan bij elke release. Nu sta ik liever achteraan.',
      'Als jij die kraan dicht krijgt, regel ik een shirt voor je. O wacht, dat had je al.',
      'Mijn eerste Jelster was een Jelle. Je eerste vergeet je nooit.',
      'Wij F1RSTIES bloeden amber. Dat staat ook op het shirt. Zo ongeveer.' ] },
    B: { naam: 'De barman', zinnen: [
      'De tap is gesloten. Zeg dat maar tegen de tap.',
      'Al jaren achter de bar en nu spuugt mijn eigen kraan naar me.',
      'Van het huis: een goede raad.',
      'Ik heb vanavond drie keer "laatste ronde" geroepen. Niemand luistert. Het bier ook niet.',
      'Als je iets breekt, zet ik het op de rekening. Behalve de viltjes. Die mag je houden.',
      'Zeg het maar. We hebben alles. Het loopt alleen wel weg.',
      'Een goede barman hoort alles en zegt niks. Behalve dit.',
      'Normaal veeg ik de vloer aan met lastige gasten. Vanavond doen de fusten dat.',
      'Fooi is niet verplicht. Die kraan dichtdraaien wel.',
      'Ik tap al mijn hele leven. Nooit gedacht dat de tap een keer terug zou tappen.' ] }
  };
  /* Grapjes die iedereen kan maken. */
  LR.GRAPPEN = [
    'Mijn dokter zei: minder drinken. Dus ik heb kleinere glazen gekocht.',
    'Hop is een plant. Bier is dus eigenlijk salade.',
    'Waarom kan een tapkraan geen geheim bewaren? Hij lekt altijd.',
    'Een viltje loopt een bar binnen. Zegt de barman: jou zet ik ergens onder.',
    'Ik sport elke dag. Bankdrukken, maar dan met een kratje.',
    'Wat zegt het fust tegen de tap? Jij haalt het beste in mij naar boven.',
    'Ik heb een leesbril en een bierbril. Met die tweede zie jij er prima uit.',
    'Wat is het lievelingsprogramma van een brouwer? De Hop 40.',
    'Sinds vanavond geloof ik in leven na het vat.',
    'Ik drink nooit water. Weet je wat vissen daarin doen?',
    'Alcoholvrij bier is als zwemmen met je kleren aan. Het kan, maar waarom.',
    'Ik ben op dieet. Ik eet alleen nog vloeibaar brood.',
    'Waarom ging het biertje naar school? Het wilde een hogere graad.',
    'Mijn glas is niet halfvol of halfleeg. Het is weggelopen.',
    'Twee glazen zitten in een kast. Zegt de een: ik voel me zo leeg vanavond.',
    'Wat doet een brouwer in de sportschool? Gisten. Eh, fitnessen.',
    'Ik heb mijn bier een naam gegeven. Het luistert er niet naar, maar het komt wel op me af.',
    'Een tripel is geen bier voor drie personen. Daar kwam ik te laat achter.',
    'Geduld is een schone zaak. Zei de man bij de lege tap.',
    'Ik zou wel willen stoppen met bier, maar ik ben geen opgever.'
  ];

  LR.UITLEG = [
    ['Lopen', 'W A S D of pijltjes', 'linker duim'],
    ['Kijken', 'muis', 'rechter duim, slepen'],
    ['Slaan of schieten', 'muisknop of spatie', 'knop met de ster'],
    ['Gebruiken en praten (mensen, automaten, geheime muur, kist, uitgang)', 'E', 'knop met de hand'],
    ['Wapen wisselen', '1 2 3 4 of muiswiel', 'knop met de pijltjes'],
    ['Vertraagde tijd', 'Shift', 'knop met de klok'],
    ['Pauze', 'Esc of P', 'knop rechtsboven']
  ];
}());
