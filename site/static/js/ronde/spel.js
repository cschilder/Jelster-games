/* Laatste Ronde - het spel zelf: besturing, vijanden, wapens, puzzels en schermen.
 *
 * Alles draait in de browser. Voortgang (hoofdstukken, truien, instellingen)
 * wordt op het apparaat van de speler bewaard.
 */
(function () {
  'use strict';
  var LR = window.LR;
  var motor = LR.motor;
  var SLEUTEL = 'jelster.ronde';

  var $ = function (id) { return document.getElementById(id); };
  var ui = {};
  var opslag = { lvl: 0, truien: ['jelster'], trui: 'jelster', gevoel: 1, geluid: true, muziek: true };
  var stand = 'menu';          // menu | verhaal | spel | pauze | puzzel | einde | dood
  var S = null;                // de toestand van het level
  var toets = {}, muis = { dx: 0, dy: 0 }, vuur = false, traagAan = false;
  var stok = { id: null, x: 0, y: 0, bx: 0, by: 0 }, kijk = { id: null, x: 0, y: 0 };
  var touch = false, vorige = 0, handNu = '', ac = null, padVorig = {};
  var VAST = 'OTnFRBVYQJKWENHzCG';      // staat in de weg, maar je kijkt eroverheen

  /* ---------- kleine hulpjes ---------- */

  function el(tag, klas, tekst) {
    var e = document.createElement(tag);
    if (klas) { e.className = klas; }
    if (tekst !== undefined && tekst !== null) { e.textContent = tekst; }
    for (var i = 3; i < arguments.length; i++) { if (arguments[i]) { e.appendChild(arguments[i]); } }
    return e;
  }
  function knop(tekst, doe, klas) {
    var b = el('button', 'lr-knop' + (klas ? ' ' + klas : ''), tekst);
    b.type = 'button';
    b.addEventListener('click', doe);
    return b;
  }
  function klem(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function kies(lijst) { return lijst[Math.floor(Math.random() * lijst.length)]; }
  function hoekVerschil(a, b) { var d = a - b; while (d > Math.PI) { d -= 2 * Math.PI; } while (d < -Math.PI) { d += 2 * Math.PI; } return d; }

  function lees() {
    try {
      var d = JSON.parse(window.localStorage.getItem(SLEUTEL) || 'null');
      if (d && typeof d === 'object') {
        opslag.lvl = klem(parseInt(d.lvl, 10) || 0, 0, LR.LEVELS.length - 1);
        if (Array.isArray(d.truien)) { opslag.truien = d.truien.filter(function (t) { return !!trui(t); }); }
        if (opslag.truien.indexOf('jelster') < 0) { opslag.truien.push('jelster'); }
        if (trui(d.trui) && opslag.truien.indexOf(d.trui) >= 0) { opslag.trui = d.trui; }
        opslag.gevoel = klem(Number(d.gevoel) || 1, 0.3, 3);
        opslag.geluid = d.geluid !== false;
        opslag.muziek = d.muziek !== false;
      }
    } catch (e) { /* geen opslag: dan zonder */ }
  }
  function bewaar() { try { window.localStorage.setItem(SLEUTEL, JSON.stringify(opslag)); } catch (e) { /* vol of geblokkeerd */ } }
  function trui(id) { for (var i = 0; i < LR.TRUIEN.length; i++) { if (LR.TRUIEN[i].id === id) { return LR.TRUIEN[i]; } } return null; }
  function geefTrui(hoe) {
    for (var i = 0; i < LR.TRUIEN.length; i++) {
      var t = LR.TRUIEN[i];
      if (t.hoe === hoe && opslag.truien.indexOf(t.id) < 0) { opslag.truien.push(t.id); bewaar(); return t; }
    }
    return null;
  }

  function audio() {
    try {
      ac = ac || new (window.AudioContext || window.webkitAudioContext)();
      if (ac.state === 'suspended') { ac.resume(); }
      return ac;
    } catch (e) { return null; }
  }
  var ruisBuf = null;
  function ruisBron() {
    if (!ruisBuf) {
      ruisBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
      var d = ruisBuf.getChannelData(0);
      for (var i = 0; i < d.length; i++) { d[i] = Math.random() * 2 - 1; }
    }
    var b = ac.createBufferSource(); b.buffer = ruisBuf; b.loop = true;
    return b;
  }
  function toon(soort, a, b, duur, vol, wacht) {
    if (!opslag.geluid || !audio()) { return; }
    try {
      var o = ac.createOscillator(), g = ac.createGain(), nu = ac.currentTime + (wacht || 0);
      o.type = soort; o.frequency.setValueAtTime(a, nu); o.frequency.exponentialRampToValueAtTime(Math.max(20, b), nu + duur);
      g.gain.setValueAtTime(vol || 0.08, nu); g.gain.exponentialRampToValueAtTime(0.0008, nu + duur);
      o.connect(g); g.connect(ac.destination); o.start(nu); o.stop(nu + duur + 0.02);
    } catch (e) { /* geen geluid */ }
  }
  /* Ruis door een filter: voor glas, gesis, voetstappen en klappen. */
  function ruis(duur, vol, filter, freq, wacht, uit) {
    if (!uit && (!opslag.geluid || !audio())) { return; }
    try {
      var b = ruisBron(), f = ac.createBiquadFilter(), g = ac.createGain(), nu = (wacht || 0) + (uit ? 0 : ac.currentTime);
      f.type = filter; f.frequency.value = freq;
      g.gain.setValueAtTime(vol, nu); g.gain.exponentialRampToValueAtTime(0.0008, nu + duur);
      b.connect(f); f.connect(g); g.connect(uit || ac.destination); b.start(nu); b.stop(nu + duur + 0.02);
    } catch (e) { /* geen geluid */ }
  }
  var GELUID = {
    slag: function () { ruis(0.09, 0.14, 'lowpass', 900); toon('triangle', 220, 70, 0.12, 0.1); },
    zwaai: function () { ruis(0.13, 0.07, 'bandpass', 1400); },
    schot: function () { toon('square', 900, 260, 0.08, 0.05); ruis(0.04, 0.06, 'highpass', 4000); },
    tik: function () { toon('square', 1500, 700, 0.04, 0.035); },
    wolk: function () { ruis(0.5, 0.16, 'bandpass', 1700); toon('sawtooth', 160, 40, 0.4, 0.05); },
    raak: function () { toon('square', 320, 120, 0.07, 0.05); },
    pak: function () { toon('sine', 520, 1040, 0.16, 0.09); },
    slok: function () { toon('sine', 300, 180, 0.09, 0.09); toon('sine', 340, 190, 0.09, 0.09, 0.13); toon('sine', 600, 900, 0.18, 0.07, 0.3); },
    munitie: function () { toon('square', 1200, 1200, 0.03, 0.05); toon('square', 1500, 1500, 0.03, 0.05, 0.06); toon('square', 1800, 1800, 0.05, 0.05, 0.12); },
    wapen: function () { toon('sawtooth', 196, 196, 0.1, 0.07); toon('sawtooth', 294, 294, 0.1, 0.07, 0.1); toon('sawtooth', 392, 784, 0.3, 0.07, 0.2); },
    au: function () { toon('sawtooth', 180, 60, 0.22, 0.1); ruis(0.1, 0.08, 'lowpass', 500); },
    dood: function () { toon('triangle', 400, 50, 0.35, 0.09); },
    glas: function () { ruis(0.3, 0.16, 'highpass', 3500); toon('sine', 2600, 1800, 0.1, 0.05); toon('sine', 3400, 2400, 0.12, 0.04, 0.04); },
    blik: function () { toon('square', 190, 120, 0.3, 0.08); toon('square', 287, 180, 0.4, 0.06); ruis(0.12, 0.1, 'bandpass', 900); },
    karton: function () { ruis(0.22, 0.14, 'lowpass', 700); toon('triangle', 140, 60, 0.2, 0.06); },
    spuug: function () { toon('sine', 520, 180, 0.14, 0.05); ruis(0.08, 0.04, 'bandpass', 1200); },
    hap: function () { ruis(0.07, 0.12, 'lowpass', 1200); toon('square', 160, 80, 0.08, 0.06); },
    rol: function () { toon('sawtooth', 60, 110, 0.5, 0.07); ruis(0.5, 0.05, 'lowpass', 300); },
    bots: function () { toon('square', 110, 50, 0.3, 0.1); ruis(0.2, 0.14, 'lowpass', 600); },
    wakker: function () { toon('sawtooth', 110, 170, 0.16, 0.04); },
    baas: function () { toon('sawtooth', 70, 45, 0.8, 0.12); toon('sawtooth', 105, 60, 0.8, 0.08); ruis(0.6, 0.06, 'lowpass', 400); },
    deur: function () { toon('sine', 90, 60, 0.3, 0.06); ruis(0.25, 0.05, 'lowpass', 350); },
    geheim: function () { toon('sine', 55, 38, 1.1, 0.14); ruis(1.0, 0.08, 'lowpass', 220); toon('sine', 660, 990, 0.4, 0.05, 0.5); },
    stap: function () { ruis(0.05, 0.035, 'lowpass', 420); },
    kaart: function () { ruis(0.04, 0.06, 'highpass', 2500); },
    goed: function () { toon('sine', 660, 660, 0.09, 0.07); toon('sine', 880, 880, 0.16, 0.07, 0.09); },
    fout: function () { toon('sawtooth', 160, 110, 0.3, 0.07); },
    praat: function () { toon('triangle', 300, 340, 0.06, 0.05); toon('triangle', 360, 300, 0.06, 0.05, 0.08); toon('triangle', 320, 380, 0.07, 0.05, 0.17); },
    automaat: function () { toon('square', 90, 60, 0.1, 0.08); ruis(0.08, 0.1, 'lowpass', 500, 0.25); toon('square', 140, 70, 0.14, 0.09, 0.3); },
    flipper: function () { for (var i = 0; i < 6; i++) { toon('square', 900 + (i % 3) * 300, 900 + (i % 3) * 300, 0.05, 0.05, i * 0.07); } },
    dart: function () { ruis(0.04, 0.12, 'lowpass', 900); toon('triangle', 180, 120, 0.08, 0.07); },
    sis: function () { ruis(0.7, 0.09, 'highpass', 4500); },
    munt: function () { toon('sine', 1800, 1800, 0.05, 0.06); toon('sine', 2400, 2400, 0.2, 0.06, 0.06); },
    leeg: function () { toon('square', 200, 200, 0.04, 0.05); },
    klaar: function () { toon('sine', 523, 523, 0.12); toon('sine', 659, 659, 0.12, 0.08, 0.12); toon('sine', 784, 1568, 0.3, 0.08, 0.24); }
  };
  function geluid(n) { if (GELUID[n]) { GELUID[n](); } }


  /* ---------- muziek ----------
     Geen bestanden: de muziek wordt ter plekke gespeeld door een bandje van
     nagebouwde instrumenten.
     - gitaar: zaagtandtonen (grondtoon, kwint, octaaf) door een vervormer en
       een nagebootste gitaarkast, dubbel opgenomen (links en rechts);
     - sologitaar met vibrato en echo; basgitaar; een drumstel met basdrum,
       snaredrum, hihat, bekkens en toms; een galm over het geheel.
     Elk nummer bestaat uit delen (intro, couplet, refrein, solo). Een deel is
     een rijtje maten van zestien tellen. Een getal is een toon in halve
     tonen boven de grondtoon, een punt is stilte, een uitroepteken laat het
     akkoord doorklinken; in een solo houdt een streepje de toon aan. */
  var DRUMS = {
    uit:    { k: '................', s: '................', h: '................' },
    tik:    { k: '................', s: '................', h: 'x...x...x...x...' },
    rock:   { k: 'x.......x.x.....', s: '....x.......x...', h: 'x.x.x.x.x.x.x.x.' },
    rock2:  { k: 'x..x....x.x....x', s: '....x.......x...', h: 'x.x.x.x.x.x.x.o.' },
    groot:  { k: 'x.....x.x.....x.', s: '....x.......x...', h: 'o...o...o...o...' },
    galop:  { k: 'x.xxx.xxx.xxx.xx', s: '....x.......x...', h: 'x.x.x.x.x.x.x.x.' },
    dubbel: { k: 'xxxxxxxxxxxxxxxx', s: '....x.......x...', h: 'x...x...x...x...' },
    half:   { k: 'x.....x...x.....', s: '........x.......', h: 'o...x...o...x...' },
    jazz:   { k: 'x.........x.....', s: '................', h: 'x..xx.x..xx.x..x' }
  };
  var SPOREN = {
    sfeer: { naam: 'Sfeer', bpm: 76, grond: 55, vol: 0.75, stijl: 'jazz',
      delen: [
        { drum: 'jazz', akk: [[0, 3, 7, 10], [-4, 0, 3, 7], [-7, -4, 0, 3], [-5, -1, 2, 5]],
          maten: ['0 . . . . . 7 . 0 . . . 3 . . .', '-4 . . . . . 3 . -4 . . . 0 . . .', '-7 . . . . . 0 . -7 . . . -4 . -5 .', '-5 . . . . . 2 . -5 . . . -1 . . .'] },
        { drum: 'jazz', akk: [[0, 3, 7, 10], [-4, 0, 3, 7], [-7, -4, 0, 3], [-5, -1, 2, 5]],
          maten: ['0 . . . . . 7 . 0 . . . 3 . . .', '-4 . . . . . 3 . -4 . . . 0 . . .', '-7 . . . . . 0 . -7 . . . -4 . -5 .', '-5 . . . . . 2 . -5 . . . -1 . . .'],
          solo: ['. . . . 12 - - - 15 - 14 - 12 - - -', '10 - - - - - 7 - 8 - - - - - . .', '. . 5 - 7 - 8 - 12 - - - 10 - 8 -', '7 - - - - - - - 11 - - - 8 - . .'] }
      ] },
    metal: { naam: 'Metal', bpm: 168, grond: 82.41, vol: 1, stijl: 'band',
      delen: [
        { keer: 1, drum: 'tik', maten: ['0! . . . . . . . . . . . . . . .', '0! . . . . . . . 0 0 0 0 0 0 0 0'] },
        { keer: 2, drum: 'galop', maten: ['0 . 0 0 0 . 0 0 0 . 0 0 3! . 5! .', '0 . 0 0 0 . 0 0 0 . 0 0 6! . 5! .', '0 . 0 0 0 . 0 0 0 . 0 0 3! . 5! .', '0 . 0 0 0 . 0 0 8! . 7! . 5! . 3! .'] },
        { keer: 2, drum: 'groot', maten: ['0! . . . . . . . 8! . . . . . . .', '3! . . . . . . . 5! . . . . . 7! .'],
          solo: ['12 - - - 15 - 14 - 12 - - - 10 - 7 -', '10 - - - 12 - 14 - 15 - - - 14 - - -'] },
        { keer: 1, drum: 'dubbel', maten: ['0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0', '3 3 3 3 3 3 3 3 5 5 5 5 5 5 5 5', '0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0', '8 8 8 8 7 7 7 7 5 5 5 5 3 3 1 1'],
          solo: ['12 15 19 15 12 15 19 15 14 17 20 17 14 17 20 17', '15 19 22 19 15 19 22 19 17 20 24 20 17 20 24 20', '24 22 20 19 17 15 14 12 14 15 17 19 20 22 24 27', '27 - - - 26 - - - 24 - - - 19 - - -'] },
        { keer: 2, drum: 'half', maten: ['0! . . . . . 0 0 1! . . . . . . .', '0! . . . . . 0 0 3! . . . 1! . . .'] }
      ] },
    rock: { naam: 'Rock', bpm: 124, grond: 110, vol: 0.95, stijl: 'band',
      delen: [
        { keer: 1, drum: 'tik', maten: ['0! . . . . . . . 0! . . . . . . .', '0! . . . . . . . 0 . 0 . 3 . 5 .'] },
        { keer: 2, drum: 'rock', maten: ['0! . 0 . . 0 3 5 0! . 0 . . 0 -2 .', '0! . 0 . . 0 3 5 0! . 0 . 7 . 5 .', '5! . 5 . . 5 8 10 5! . 5 . . 5 3 .', '0! . 0 . . 0 3 5 0! . . . -2! . . .'] },
        { keer: 2, drum: 'groot', maten: ['0! . . . 0! . . . 7! . . . 5! . . .', '3! . . . 3! . . . 5! . . . 5! . 7! .'],
          solo: ['12 - 15 - 17 - - - 19 - 17 - 15 - 12 -', '15 - - - 17 - 15 - 12 - - - 10 - 12 -'] },
        { keer: 1, drum: 'rock2', maten: ['0! . 0 . . 0 3 5 0! . 0 . . 0 -2 .', '5! . 5 . . 5 8 10 5! . 5 . . 5 3 .', '7! . 7 . . 7 10 12 5! . 5 . . 5 3 .', '0! . 0 . 3! . 0 . 5! . 3 . 0! . . .'],
          solo: ['12 - - 15 - - 17 - 18 17 15 - 12 - 15 -', '17 - - 20 - - 22 - 24 - 22 - 20 - 17 -', '19 - 22 - 24 - - - 22 - 20 - 19 - 17 -', '15 17 15 12 - - 10 - 12 - - - - - . .'] }
      ] }
  };
  var muziek = { spoor: 'sfeer', tel: 0, tijd: 0, klok: null, uit: null, git: null, solo: null, galm: null, lijst: {} };

  function pan(waarde) {
    if (!ac.createStereoPanner) { return ac.createGain(); }
    var p = ac.createStereoPanner(); p.pan.value = waarde; return p;
  }
  /* Een gitaarversterker: vervorming en daarna de klank van een luidsprekerkast. */
  function versterker(sterkte, kant, vol) {
    var inG = ac.createGain(), hp = ac.createBiquadFilter(), vorm = ac.createWaveShaper(), kromme = new Float32Array(1024);
    var mid = ac.createBiquadFilter(), kast = ac.createBiquadFilter(), kast2 = ac.createBiquadFilter(), uit = ac.createGain(), p = pan(kant);
    for (var i = 0; i < 1024; i++) { var x = i / 512 - 1; kromme[i] = Math.tanh(x * sterkte) * 0.9 + Math.tanh(x * sterkte * 0.3 + 0.2) * 0.1; }
    vorm.curve = kromme; try { vorm.oversample = '4x'; } catch (e) { /* hoeft niet */ }
    hp.type = 'highpass'; hp.frequency.value = 110;
    mid.type = 'peaking'; mid.frequency.value = 1500; mid.Q.value = 0.9; mid.gain.value = 5;
    kast.type = 'lowpass'; kast.frequency.value = 4300; kast.Q.value = 0.8;
    kast2.type = 'lowpass'; kast2.frequency.value = 6000;
    uit.gain.value = vol;
    inG.connect(hp); hp.connect(vorm); vorm.connect(mid); mid.connect(kast); kast.connect(kast2); kast2.connect(uit); uit.connect(p); p.connect(muziek.uit);
    uit.connect(muziek.galmIn);
    return inG;
  }
  function muziekKeten() {
    if (muziek.uit) { return true; }
    if (!audio()) { return false; }
    var pers = ac.createDynamicsCompressor(), i, k;
    pers.threshold.value = -16; pers.ratio.value = 4; pers.attack.value = 0.004; pers.release.value = 0.18;
    muziek.uit = ac.createGain(); muziek.uit.gain.value = 0.0001; muziek.uit.connect(pers); pers.connect(ac.destination);
    /* galm: een zaal nagebootst met uitstervende ruis */
    var lengte = Math.floor(ac.sampleRate * 1.6), buf = ac.createBuffer(2, lengte, ac.sampleRate);
    for (k = 0; k < 2; k++) { var d = buf.getChannelData(k); for (i = 0; i < lengte; i++) { d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / lengte, 2.6); } }
    var zaal = ac.createConvolver(), nat = ac.createGain();
    zaal.buffer = buf; nat.gain.value = 0.2;
    muziek.galmIn = ac.createGain(); muziek.galmIn.connect(zaal); zaal.connect(nat); nat.connect(muziek.uit);
    /* slaggitaar: dezelfde partij twee keer, links en rechts, de tweede een fractie later */
    muziek.git = ac.createGain();
    var wacht = ac.createDelay(0.1); wacht.delayTime.value = 0.017;
    muziek.git.connect(versterker(7, -0.7, 0.085)); muziek.git.connect(wacht); wacht.connect(versterker(8.5, 0.7, 0.08));
    /* sologitaar: meer vervorming, in het midden, met een echo */
    muziek.solo = versterker(14, 0.1, 0.075);
    var echo = ac.createDelay(1), terug = ac.createGain(), echoUit = ac.createGain(), echoKast = ac.createBiquadFilter();
    echo.delayTime.value = 0.31; terug.gain.value = 0.32; echoUit.gain.value = 0.02; echoKast.type = 'lowpass'; echoKast.frequency.value = 2600;
    muziek.soloEcho = ac.createGain();
    muziek.soloEcho.connect(echo); echo.connect(terug); terug.connect(echo); echo.connect(echoKast); echoKast.connect(echoUit); echoUit.connect(muziek.uit);
    return true;
  }
  /* een aangeslagen akkoord; kort = met de handpalm gedempt */
  function gitaar(freq, t, duur, lang, hard) {
    var env = ac.createGain(), toon = ac.createBiquadFilter();
    toon.type = 'lowpass'; toon.Q.value = 1.2;
    if (lang) { toon.frequency.setValueAtTime(5200, t); toon.frequency.exponentialRampToValueAtTime(1800, t + duur); }
    else { toon.frequency.setValueAtTime(2600, t); toon.frequency.exponentialRampToValueAtTime(420, t + duur); }
    env.gain.setValueAtTime(0.0001, t); env.gain.linearRampToValueAtTime((lang ? 0.6 : 0.5) * hard, t + 0.004);
    if (lang) { env.gain.setTargetAtTime(0.4 * hard, t + 0.03, 0.2); env.gain.setTargetAtTime(0.0001, t + duur - 0.04, 0.02); }
    else { env.gain.exponentialRampToValueAtTime(0.0008, t + duur); }
    toon.connect(env); env.connect(muziek.git);
    [1, 1.4983, 2].forEach(function (k, i) {
      var o = ac.createOscillator(); o.type = 'sawtooth'; o.frequency.value = freq * k; o.detune.value = (i - 1) * 5;
      /* het plectrum trekt de snaar even een fractie te hoog */
      o.detune.setValueAtTime(18 + i * 4, t); o.detune.exponentialRampToValueAtTime(1 + i * 3, t + 0.05);
      o.connect(toon); o.start(t); o.stop(t + duur + 0.08);
    });
  }
  function soloToon(freq, t, duur, glij) {
    var o = ac.createOscillator(), o2 = ac.createOscillator(), env = ac.createGain(), tril = ac.createOscillator(), diep = ac.createGain();
    o.type = 'sawtooth'; o2.type = 'square'; o2.detune.value = 6;
    o.frequency.setValueAtTime(glij || freq, t); o2.frequency.setValueAtTime(glij || freq, t);
    if (glij) { o.frequency.exponentialRampToValueAtTime(freq, t + 0.05); o2.frequency.exponentialRampToValueAtTime(freq, t + 0.05); }
    /* vibrato dat pas opkomt als de toon even klinkt */
    tril.frequency.value = 5.6; diep.gain.setValueAtTime(0, t); diep.gain.linearRampToValueAtTime(duur > 0.25 ? freq * 0.012 : 0, t + Math.min(duur, 0.35));
    tril.connect(diep); diep.connect(o.frequency); diep.connect(o2.frequency);
    env.gain.setValueAtTime(0.0001, t); env.gain.linearRampToValueAtTime(0.5, t + 0.008); env.gain.setTargetAtTime(0.36, t + 0.03, 0.15); env.gain.setTargetAtTime(0.0001, t + duur - 0.03, 0.02);
    o.connect(env); o2.connect(env); env.connect(muziek.solo); env.connect(muziek.soloEcho);
    [o, o2, tril].forEach(function (x) { x.start(t); x.stop(t + duur + 0.1); });
  }
  /* een gedempte trompet voor de sfeermuziek: schoon, zonder versterker */
  function trompet(freq, t, duur) {
    var o = ac.createOscillator(), f = ac.createBiquadFilter(), g = ac.createGain(), tril = ac.createOscillator(), diep = ac.createGain();
    o.type = 'sawtooth'; o.frequency.setValueAtTime(freq * 0.97, t); o.frequency.exponentialRampToValueAtTime(freq, t + 0.06);
    f.type = 'bandpass'; f.frequency.value = 1300; f.Q.value = 1.1;
    tril.frequency.value = 5; diep.gain.setValueAtTime(0, t); diep.gain.linearRampToValueAtTime(freq * 0.008, t + Math.min(duur, 0.5));
    tril.connect(diep); diep.connect(o.frequency);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.11, t + 0.05); g.gain.setTargetAtTime(0.08, t + 0.08, 0.2); g.gain.setTargetAtTime(0.0001, t + duur - 0.05, 0.05);
    o.connect(f); f.connect(g); g.connect(muziek.uit); g.connect(muziek.galmIn);
    o.start(t); tril.start(t); o.stop(t + duur + 0.3); tril.stop(t + duur + 0.3);
  }
  function bas(freq, t, duur, vol, zacht) {
    var o = ac.createOscillator(), o2 = ac.createOscillator(), f = ac.createBiquadFilter(), g = ac.createGain();
    o.type = zacht ? 'triangle' : 'sawtooth'; o2.type = 'sine'; o.frequency.value = freq; o2.frequency.value = freq;
    f.type = 'lowpass'; f.Q.value = 2; f.frequency.setValueAtTime(zacht ? 700 : 900, t); f.frequency.exponentialRampToValueAtTime(zacht ? 160 : 240, t + Math.min(duur, 0.3));
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.006); g.gain.setTargetAtTime(vol * 0.6, t + 0.03, 0.12); g.gain.setTargetAtTime(0.0001, t + duur - 0.02, zacht ? 0.12 : 0.02);
    o.connect(f); o2.connect(f); f.connect(g); g.connect(muziek.uit); o.start(t); o2.start(t); o.stop(t + duur + 0.5); o2.stop(t + duur + 0.5);
  }
  /* het drumstel */
  function trom(t, hard) {
    var o = ac.createOscillator(), g = ac.createGain();
    o.frequency.setValueAtTime(170, t); o.frequency.exponentialRampToValueAtTime(46, t + 0.09);
    g.gain.setValueAtTime(hard, t); g.gain.exponentialRampToValueAtTime(0.0008, t + 0.2);
    o.connect(g); g.connect(muziek.uit); o.start(t); o.stop(t + 0.24);
    ruis(0.012, hard * 0.5, 'highpass', 3000, t, muziek.uit);      /* de klap van de klopper */
  }
  function snare(t, hard) {
    var o = ac.createOscillator(), g = ac.createGain();
    o.type = 'triangle'; o.frequency.setValueAtTime(240, t); o.frequency.exponentialRampToValueAtTime(170, t + 0.07);
    g.gain.setValueAtTime(hard * 0.7, t); g.gain.exponentialRampToValueAtTime(0.0008, t + 0.11);
    o.connect(g); g.connect(muziek.uit); g.connect(muziek.galmIn); o.start(t); o.stop(t + 0.14);
    ruis(0.17, hard * 0.75, 'bandpass', 2600, t, muziek.uit); ruis(0.2, hard * 0.35, 'highpass', 5500, t, muziek.galmIn);
  }
  function tom(t, freq, hard) {
    var o = ac.createOscillator(), g = ac.createGain();
    o.frequency.setValueAtTime(freq, t); o.frequency.exponentialRampToValueAtTime(freq * 0.55, t + 0.2);
    g.gain.setValueAtTime(hard, t); g.gain.exponentialRampToValueAtTime(0.0008, t + 0.26);
    o.connect(g); g.connect(muziek.uit); g.connect(muziek.galmIn); o.start(t); o.stop(t + 0.3);
  }
  function bekken(t, duur, hard) { ruis(duur, hard, 'highpass', 5200, t, muziek.uit); ruis(duur * 0.7, hard * 0.6, 'bandpass', 9000, t, muziek.galmIn); }
  /* een zacht elektrisch pianoakkoord voor de sfeermuziek */
  function piano(freqs, t, duur) {
    freqs.forEach(function (f, i) {
      var o = ac.createOscillator(), o2 = ac.createOscillator(), g = ac.createGain(), t0 = t + i * 0.022;
      o.type = 'sine'; o2.type = 'triangle'; o.frequency.value = f; o2.frequency.value = f * 2.001;
      var g2 = ac.createGain(); g2.gain.setValueAtTime(0.25, t0); g2.gain.exponentialRampToValueAtTime(0.01, t0 + 0.5);
      g.gain.setValueAtTime(0.0001, t0); g.gain.linearRampToValueAtTime(0.055, t0 + 0.012); g.gain.exponentialRampToValueAtTime(0.0008, t0 + duur);
      o.connect(g); o2.connect(g2); g2.connect(g); g.connect(muziek.uit); g.connect(muziek.galmIn);
      o.start(t0); o2.start(t0); o.stop(t0 + duur + 0.05); o2.stop(t0 + duur + 0.05);
    });
  }
  function hz(sp, n) { return sp.grond * Math.pow(2, n / 12); }

  /* maak van de delen één lange lijst maten */
  function muziekLijst(sp) {
    var lijst = [];
    sp.delen.forEach(function (deel) {
      for (var k = 0; k < (deel.keer || 1); k++) {
        deel.maten.forEach(function (m, i) {
          lijst.push({ riff: m.split(' '), drum: DRUMS[deel.drum], solo: deel.solo ? deel.solo[i % deel.solo.length].split(' ') : null, akk: deel.akk ? deel.akk[i % deel.akk.length] : null,
            eerste: i === 0 && k === 0, laatste: i === deel.maten.length - 1 && k === (deel.keer || 1) - 1 });
        });
      }
    });
    return lijst;
  }
  function muziekTel() {
    if (!ac || !muziek.uit) { return; }
    var sp = SPOREN[muziek.spoor], stapDuur = 60 / sp.bpm / 4, band = sp.stijl === 'band';
    var lijst = muziek.lijst[muziek.spoor] || (muziek.lijst[muziek.spoor] = muziekLijst(sp));
    if (muziek.tijd < ac.currentTime) { muziek.tijd = ac.currentTime + 0.06; }
    while (muziek.tijd < ac.currentTime + 0.2) {
      var i = muziek.tel % 16, maat = lijst[Math.floor(muziek.tel / 16) % lijst.length], n = maat.riff[i];
      /* een mens speelt nooit precies op de tel en nooit twee keer even hard */
      var t = muziek.tijd + (Math.random() - 0.5) * 0.006, hard = 0.86 + Math.random() * 0.14 + (i % 4 === 0 ? 0.1 : 0);
      var roffel = maat.laatste && band && i >= 12;
      if (n !== '.') {
        var lang = n.charAt(n.length - 1) === '!', toon = parseInt(n, 10), f = hz(sp, toon), len = 1;
        if (lang) { while (i + len < 16 && maat.riff[i + len] === '.') { len++; } }
        if (band) { gitaar(f, t, lang ? stapDuur * len * 0.96 : stapDuur * 0.8, lang, hard); bas(f / 2, t, stapDuur * (lang ? len * 0.9 : 0.85), 0.3 * hard); }
        else { bas(hz(sp, toon), t, stapDuur * 3.4, 0.34, true); }
      }
      if (maat.akk && (i === 0 || i === 10)) { piano(maat.akk.map(function (a) { return hz(sp, a + 24); }), t, stapDuur * (i ? 5 : 9)); }
      if (maat.solo && maat.solo[i] !== '.' && maat.solo[i] !== '-') {
        var sl = 1; while (i + sl < 16 && maat.solo[i + sl] === '-') { sl++; }
        var sf = hz(sp, parseInt(maat.solo[i], 10) + (band ? 12 : 24));
        if (band) { soloToon(sf, t, stapDuur * sl * 0.95, sl > 1 ? sf * 0.944 : 0); }
        else { trompet(sf, t, stapDuur * sl * 0.95); }
      }
      if (roffel) { if (i % 2 === 0 || sp.bpm < 150) { if (i < 14) { snare(t, 0.3 + (i - 12) * 0.05); } else { tom(t, i === 14 ? 150 : 105, 0.5); } } }
      else {
        if (maat.drum.k.charAt(i) === 'x') { trom(t, (band ? 0.62 : 0.3) * hard); }
        if (maat.drum.s.charAt(i) === 'x') { snare(t, 0.36 * hard); }
        var h = maat.drum.h.charAt(i);
        if (h === 'x') { ruis(band ? 0.035 : 0.06, (band ? 0.075 : 0.035) * hard, 'highpass', 8200, t, muziek.uit); }
        if (h === 'o') { bekken(t, 0.26, 0.085 * hard); }
      }
      if (maat.eerste && i === 0 && band) { bekken(t, 1.3, 0.16); }
      muziek.tijd += stapDuur; muziek.tel++;
    }
  }
  /* Zet de muziek aan, uit of op een ander spoor. Mag pas na een tik of klik. */
  function muziekZet(spoor) {
    if (spoor) { if (spoor !== muziek.spoor) { muziek.tel = 0; } muziek.spoor = spoor; }
    if (!muziekKeten()) { return; }
    var doel = opslag.muziek ? 0.8 * SPOREN[muziek.spoor].vol : 0.0001;
    try { muziek.uit.gain.cancelScheduledValues(ac.currentTime); muziek.uit.gain.setTargetAtTime(doel, ac.currentTime, 0.25); } catch (e) { /* niets */ }
    if (opslag.muziek && !muziek.klok) { muziek.klok = window.setInterval(muziekTel, 50); }
    if (!opslag.muziek && muziek.klok) { window.clearInterval(muziek.klok); muziek.klok = null; }
  }

  /* ---------- level inlezen ---------- */

  function laadLevel(n, demo) {
    var lv = LR.LEVELS[n], H = lv.kaart.length, W = lv.kaart[0].length, x, z;
    var s = {
      n: n, lv: lv, W: W, H: H, G: [], deuren: [], deurOp: {}, vijanden: [], dingen: [], lampen: [], schoten: [], stof: [],
      kist: null, tipI: 0, flow: new Int16Array(W * H), flowT: 0, tijd: 0, doden: 0, totaal: 0, geheim: false, kistKlaar: false,
      baasDood: false, baas: null, tralala: 0, label: null, automaatDood: false, melding: '', meldT: 0, rood: 0, waas: 0, traag: false, demo: !!demo,
      p: { x: 1.5, z: 1.5, hoek: lv.kijk || 0, helling: 0, hp: 100, tijd: 50, wapen: 1, heeft: [1], kurken: 0, co2: 0, rust: 0, zwaai: 0, stap: 0, duwX: 0, duwZ: 0 }
    };
    var tel = { n: 0, F: 0 };
    motor.laad(lv);
    for (z = 0; z < H; z++) {
      var rij = [];
      for (x = 0; x < W; x++) {
        var c = lv.kaart[z][x], vak = '.';
        if (motor.isMuur(c)) { vak = c; }
        else if (c === 'D' || c === 'S') {
          vak = c;
          var d = { x: x, z: z, open: 0, doel: 0, soort: c, wacht: 0,
            dwars: motor.isMuur(lv.kaart[z][x - 1]) && motor.isMuur(lv.kaart[z][x + 1]) };
          s.deuren.push(d); s.deurOp[z * W + x] = d;
        }
        else if (VAST.indexOf(c) >= 0) {
          vak = c;
          if (c === 'R') { if ((x + z) % 2) { s.dingen.push({ soort: 'R', x: x + 0.5, z: z + 0.5 }); } }
          else if (c === 'H') { /* een lege plek op de bank */ }
          else if (c === 'z' || c === 'G') { s.dingen.push({ soort: 'F', zit: c === 'z' ? 'bank' : 'zit', x: x + 0.5, z: z + 0.5, vast: true, soortI: wieIs('F', n, tel), keer: 0 }); }
          else { s.dingen.push({ soort: c === 'O' ? 'vat' : c, x: x + 0.5, z: z + 0.5, vast: true, soortI: wieIs(c, n, tel), keer: 0 }); }
        }
        else if (c === 'i') { var w = motor.wand(x, z) || [0, 0]; s.dingen.push({ soort: 'i', x: x + 0.5 + w[0] * 0.45, z: z + 0.5 + w[1] * 0.45, vast: true, keer: 0 }); }
        else if (c === 'L') { s.lampen.push({ x: x + 0.5, z: z + 0.5 }); }
        else if (c === 'M') { s.kist = { x: x + 0.5, z: z + 0.5 }; }
        else if (c === 'P') { s.p.x = x + 0.5; s.p.z = z + 0.5; }
        else if (LR.VIJANDEN[c]) { s.vijanden.push(maakVijand(c, x + 0.5, z + 0.5)); }
        else if ('bhtrco234'.indexOf(c) >= 0) {
          var ding = { soort: c, x: x + 0.5, z: z + 0.5, fase: Math.random() * 6 };
          if (LR.BIEREN[c]) { ding.naam = kies(LR.BIEREN[c].namen); }
          s.dingen.push(ding);
        }
        rij.push(vak);
      }
      s.G.push(rij);
    }
    s.totaal = s.vijanden.length;
    for (var i = 0; i < s.vijanden.length; i++) { if (s.vijanden[i].soort === 'Z') { s.baas = s.vijanden[i]; } }
    /* wapens uit eerdere hoofdstukken heb je al */
    for (var w = 2; w <= (lv.wapens || 4); w++) { s.p.heeft.push(w); }
    if (s.p.heeft.indexOf(2) >= 0) { s.p.kurken = 24; s.p.wapen = 2; }
    if (s.p.heeft.indexOf(4) >= 0) { s.p.co2 = 6; }
    return s;
  }

  /* Wie staat er? Bezoekers om en om vrouw en man, zodat elk hoofdstuk gemengd is. */
  var N_ORDE = [1, 0, 3, 2, 5, 4, 6, 7];
  function wieIs(c, n, tel) {
    if (c === 'n') { return N_ORDE[(tel.n++ + n * 3) % 8]; }
    if (c === 'F') { return (tel.F++ + n + 1) % 2; }
    return (n + 1) % 2;
  }
  /* Een zak met zinnen: pas als alles geweest is, komt er iets terug. */
  var zakken = {};
  function uitZak(naam, lijst) {
    if (!zakken[naam] || !zakken[naam].length) { zakken[naam] = lijst.slice().sort(function () { return Math.random() - 0.5; }); }
    return zakken[naam].pop();
  }

  function maakVijand(soort, x, z) {
    var t = LR.VIJANDEN[soort];
    return { soort: soort, t: t, x: x, z: z, hp: t.hp, wakker: false, klok: Math.random() * t.tempo, pijn: 0, fase: Math.random() * 6,
      toestand: 'loop', tt: 0, dx: 0, dz: 0, rol: 0, duwX: 0, duwZ: 0, brood: 5 };
  }

  /* ---------- de wereld: wat is dicht, wie ziet wie ---------- */

  function dicht(cx, cz) {
    if (cx < 0 || cz < 0 || cx >= S.W || cz >= S.H) { return true; }
    var c = S.G[cz][cx];
    if (c === '.') { return false; }
    if (c === 'D' || c === 'S') { return S.deurOp[cz * S.W + cx].open < 0.8; }
    return true;
  }
  function vrij(x, z, r) {
    return !dicht(Math.floor(x - r), Math.floor(z - r)) && !dicht(Math.floor(x + r), Math.floor(z - r)) &&
      !dicht(Math.floor(x - r), Math.floor(z + r)) && !dicht(Math.floor(x + r), Math.floor(z + r));
  }
  function schuif(o, dx, dz, r) {
    var raak = false;
    if (vrij(o.x + dx, o.z, r)) { o.x += dx; } else { raak = true; }
    if (vrij(o.x, o.z + dz, r)) { o.z += dz; } else { raak = true; }
    return raak;
  }
  /* Een schot vliegt over de toog en de keukentafel heen. */
  function dichtSchot(cx, cz) { var c = S.G[cz] && S.G[cz][cx]; return (c === 'R' || c === 'N') ? false : dicht(cx, cz); }
  function blokZicht(cx, cz) {
    var c = S.G[cz] && S.G[cz][cx];
    if (c === '.' || (c && VAST.indexOf(c) >= 0)) { return false; }
    if (c === 'D' || c === 'S') { return S.deurOp[cz * S.W + cx].open < 0.5; }
    return true;
  }
  function zicht(ax, az, bx, bz) {
    var dx = bx - ax, dz = bz - az, d = Math.sqrt(dx * dx + dz * dz), n = Math.ceil(d / 0.2);
    for (var i = 1; i < n; i++) {
      if (blokZicht(Math.floor(ax + dx * i / n), Math.floor(az + dz * i / n))) { return false; }
    }
    return true;
  }

  /* Looproute: voor elk vakje de afstand tot de speler (door deuren heen). */
  function rekenFlow() {
    var f = S.flow, W = S.W, H = S.H, i;
    for (i = 0; i < f.length; i++) { f[i] = 9999; }
    var start = Math.floor(S.p.z) * W + Math.floor(S.p.x), rij = [start];
    f[start] = 0;
    for (var kop = 0; kop < rij.length; kop++) {
      var nu = rij[kop], x = nu % W, z = (nu - x) / W, B = [[1, 0], [-1, 0], [0, 1], [0, -1]];
      for (i = 0; i < 4; i++) {
        var nx = x + B[i][0], nz = z + B[i][1];
        if (nx < 0 || nz < 0 || nx >= W || nz >= H) { continue; }
        var c = S.G[nz][nx], idx = nz * W + nx;
        if (f[idx] !== 9999) { continue; }
        if (c === '.' || c === 'D' || (c === 'S' && S.deurOp[idx].open >= 0.8)) { f[idx] = f[nu] + 1; rij.push(idx); }
      }
    }
  }

  function meld(tekst, duur) { S.melding = tekst; S.meldT = duur || 2.6; }

  /* ---------- deeltjes en schoten ---------- */

  function spat(x, y, z, kleur, n, kracht) {
    for (var i = 0; i < n; i++) {
      var a = Math.random() * 6.283, k = (0.5 + Math.random()) * (kracht || 1.6);
      S.stof.push({ x: x, y: y, z: z, vx: Math.cos(a) * k, vy: 1 + Math.random() * 2.2, vz: Math.sin(a) * k, leven: 0.5 + Math.random() * 0.4, kleur: kleur, maat: 0.04 + Math.random() * 0.05 });
    }
    if (S.stof.length > 260) { S.stof.splice(0, S.stof.length - 260); }
  }
  function schiet(x, z, hoek, snel, schade, vanSpeler, beeld, maat) {
    S.schoten.push({ x: x, z: z, y: vanSpeler ? 0.42 : 0.5, vx: Math.cos(hoek) * snel, vz: Math.sin(hoek) * snel, schade: schade, speler: vanSpeler, beeld: beeld, maat: maat, leven: 4, rol: 0 });
  }

  /* ---------- de speler ---------- */

  function raakSpeler(schade, vanX, vanZ, duw) {
    var p = S.p;
    if (p.hp <= 0) { return; }
    p.hp -= schade; S.rood = Math.min(1, S.rood + 0.35 + schade / 40);
    geluid('au');
    if (duw) {
      var dx = p.x - vanX, dz = p.z - vanZ, d = Math.sqrt(dx * dx + dz * dz) || 1;
      p.duwX += dx / d * duw; p.duwZ += dz / d * duw;
    }
    if (p.hp <= 0) { p.hp = 0; verlaatMuis(); stand = 'dood'; schermDood(); }
  }

  function wissel(w) {
    var p = S.p;
    if (p.heeft.indexOf(w) < 0 || p.wapen === w) { return; }
    p.wapen = w; p.rust = Math.max(p.rust, 0.2);
    meld(LR.WAPENS[w - 1].naam, 1.2);
  }
  function volgendWapen(stap) {
    var p = S.p, lijst = p.heeft.slice().sort(), i = lijst.indexOf(p.wapen);
    wissel(lijst[(i + stap + lijst.length) % lijst.length]);
  }

  function raakVijand(e, schade, vanX, vanZ, duw) {
    e.hp -= schade; e.pijn = 0.16; e.wakker = true;
    var dx = e.x - vanX, dz = e.z - vanZ, d = Math.sqrt(dx * dx + dz * dz) || 1;
    if (duw && e.t.gedrag !== 'toren' && e.t.gedrag !== 'baas') { e.duwX += dx / d * duw; e.duwZ += dz / d * duw; }
    spat(e.x, e.t.h * 0.6, e.z, [1.6, 1.2, 0.5], 5, 1.2);
    geluid('raak');
    if (e.hp <= 0) {
      e.dood = true; S.doden++;
      S.p.tijd = Math.min(100, S.p.tijd + 5);
      spat(e.x, e.t.h * 0.5, e.z, e.soort === 'v' ? [0.3, 1.3, 0.5] : [1.5, 1.5, 1.6], 18, 2.4);
      geluid({ g: 'glas', p: 'glas', f: 'blik', k: 'blik', u: 'blik', l: 'blik', v: 'karton', a: 'baas', Z: 'baas' }[e.soort] || 'dood');
      if (e.soort === 'a') { S.automaatDood = true; meld('De labelaar zwijgt. De uitgang is open.', 5); spat(e.x, 0.7, e.z, [1.8, 1.4, 0.5], 50, 3.2); }
      if (e.soort === 'Z') { S.baasDood = true; meld('De Hoofdkraan is dicht. De uitgang is open.', 5); spat(e.x, 0.6, e.z, [1.8, 1.3, 0.4], 60, 3.5); }
    }
  }

  function val() {
    var p = S.p, w = LR.WAPENS[p.wapen - 1], i, e, dx, dz, d, h, raak = false;
    if (p.rust > 0) { return; }
    if (w.munitie && p[w.munitie] <= 0) {
      meld(w.munitie === 'kurken' ? 'Geen kroonkurken meer.' : 'De CO2-fles is leeg.', 1.6);
      wissel(p.heeft.indexOf(3) >= 0 ? 3 : 1); p.rust = 0.3; return;
    }
    p.rust = w.tempo; p.zwaai = 1;
    if (w.munitie) { p[w.munitie]--; }
    if (w.soort === 'schot') {
      schiet(p.x + Math.cos(p.hoek) * 0.3, p.z + Math.sin(p.hoek) * 0.3, p.hoek, 20, w.schade, true, 'dop', 0.12);
      geluid('schot'); return;
    }
    var beste = null, besteD = 99;
    for (i = 0; i < S.vijanden.length; i++) {
      e = S.vijanden[i]; dx = e.x - p.x; dz = e.z - p.z; d = Math.sqrt(dx * dx + dz * dz);
      if (d - e.t.r > w.bereik) { continue; }
      h = Math.abs(hoekVerschil(Math.atan2(dz, dx), p.hoek));
      if (h > w.hoek + Math.atan2(e.t.r, Math.max(0.2, d)) || !zicht(p.x, p.z, e.x, e.z)) { continue; }
      if (w.id === 1) { if (d < besteD) { besteD = d; beste = e; } continue; }
      raakVijand(e, w.soort === 'wolk' ? w.schade * (1 - 0.5 * d / w.bereik) : w.schade, p.x, p.z, w.duw); raak = true;
    }
    if (beste) { raakVijand(beste, w.schade, p.x, p.z, 1.5); raak = true; }
    if (w.soort === 'wolk') {
      for (i = 0; i < 9; i++) {
        var a = p.hoek + (Math.random() - 0.5) * w.hoek * 1.6, sn = 4 + Math.random() * 5;
        S.stof.push({ x: p.x + Math.cos(a) * 0.5, y: 0.4 + Math.random() * 0.15, z: p.z + Math.sin(a) * 0.5, vx: Math.cos(a) * sn, vy: 0.3, vz: Math.sin(a) * sn, leven: 0.55, kleur: [1.5, 1.6, 1.7], maat: 0.3, wolk: true });
      }
      geluid('wolk');
    } else { geluid(raak ? 'slag' : 'zwaai'); }
  }

  /* Het dichtstbijzijnde ding of mens waar je iets mee kunt, recht voor je. */
  var DOEN = { n: 'praten', F: 'praten', B: 'praten', V: 'een 0,0 trekken', Y: 'frisdrank trekken', Q: 'een worstje pakken', J: 'een plaat kiezen', K: 'flipperen', i: 'een pijl gooien', N: 'de labelaar bedienen' };
  function doel() {
    var p = S.p, beste = null, besteD = 1.75;
    for (var i = 0; i < S.dingen.length; i++) {
      var d = S.dingen[i];
      if (!DOEN[d.soort]) { continue; }
      var dx = d.x - p.x, dz = d.z - p.z, afst = Math.sqrt(dx * dx + dz * dz);
      /* alleen wat je echt kunt zien: niet door een muur heen */
      if (afst < besteD && Math.abs(hoekVerschil(Math.atan2(dz, dx), p.hoek)) < 0.75 && zicht(p.x, p.z, d.x - dx / (afst || 1) * 0.3, d.z - dz / (afst || 1) * 0.3)) { besteD = afst; beste = d; }
    }
    return beste;
  }
  function doeDing(d) {
    var p = S.p;
    if (d.soort === 'n' || d.soort === 'F' || d.soort === 'B') { gesprek(d); return; }
    if (d.soort === 'N') { labelSpel(d); return; }
    if (d.soort === 'J') {
      var volg = { sfeer: 'metal', metal: 'rock', rock: 'sfeer' }[muziek.spoor];
      geluid('munt'); opslag.muziek = true; bewaar(); muziekZet(volg);
      meld('Jukebox: ' + (volg === 'sfeer' ? 'uit' : SPOREN[volg].naam), 2.4); return;
    }
    if (d.soort === 'i') {
      geluid('dart');
      var worp = kies(['Triple 20!', 'Bullseye!', 'Een 5. Jammer.', 'In het hout.', 'Dubbel 16.', 'Een 1. Het bord hangt scheef.']);
      if (worp === 'Bullseye!' && d.keer === 0) { d.keer = 1; p.kurken += 5; worp += ' +5 kroonkurken'; }
      meld(worp, 2.2); return;
    }
    if (d.keer > 0) { geluid('leeg'); meld({ V: 'De 0,0-automaat is leeg.', Y: 'De frisdrank is op.', Q: 'De worstjes zijn op.', K: 'Game over. Geen muntjes meer.' }[d.soort], 2); return; }
    d.keer = 1;
    if (d.soort === 'V') { geluid('automaat'); p.hp = Math.min(Math.max(p.hp, 100), p.hp + 15); meld('Een 0,0: +15 leven', 2.6); }
    if (d.soort === 'Y') { geluid('automaat'); p.tijd = Math.min(100, p.tijd + 30); meld('Frisdrank: vertraagde tijd bijgevuld', 2.6); }
    if (d.soort === 'Q') { geluid('sis'); p.hp = Math.min(Math.max(p.hp, 100), p.hp + 25); meld('Een worstje van de barbecue: +25 leven', 2.6); }
    if (d.soort === 'K') { geluid('flipper'); p.kurken += 10; meld('Extra bal! +10 kroonkurken', 2.6); }
  }

  function gebruik() {
    var p = S.p, i;
    if (S.kist && !S.kistKlaar && Math.abs(S.kist.x - p.x) < 1.2 && Math.abs(S.kist.z - p.z) < 1.2) {
      puzzel('Puzzelkist', function () {
        S.kistKlaar = true;
        p.hp = Math.max(p.hp, 150); p.kurken += 20; p.tijd = 100;
        if (p.heeft.indexOf(4) >= 0) { p.co2 += 6; }
        var t = geefTrui('geheim' + (S.n + 1));
        geluid('klaar');
        meld(t ? 'Nieuwe trui: "' + t.tekst + '". Leven en munitie bijgevuld.' : 'Leven en munitie bijgevuld.', 5);
      });
      return;
    }
    for (i = 1; i <= 2; i++) {
      var cx = Math.floor(p.x + Math.cos(p.hoek) * 0.6 * i), cz = Math.floor(p.z + Math.sin(p.hoek) * 0.6 * i);
      var c = S.G[cz] && S.G[cz][cx];
      if (c === 'S') {
        var d = S.deurOp[cz * S.W + cx];
        if (!d.doel) { d.doel = 1; S.geheim = true; geluid('geheim'); meld('Een geheime kamer!', 3); }
        return;
      }
      if (c === 'X') {
        if (S.lv.baas && !S.baasDood) { meld('Op slot. Eerst moet de Hoofdkraan dicht.', 3); return; }
        if (S.lv.automaat && !S.automaatDood) { meld(S.label && S.label.boos ? 'Op slot. Eerst moet de labelaar uit.' : 'Op slot. Eerst moeten er vijf rechte etiketten uit de labelaar komen.', 3.5); return; }
        puzzel('Het slot van de uitgang', levelKlaar);
        return;
      }
    }
    var d = doel();
    if (d) { doeDing(d); }
  }

  function kanGebruiken() {
    var p = S.p;
    if (S.kist && !S.kistKlaar && Math.abs(S.kist.x - p.x) < 1.2 && Math.abs(S.kist.z - p.z) < 1.2) { return 'de kist openen'; }
    for (var i = 1; i <= 2; i++) {
      var cx = Math.floor(p.x + Math.cos(p.hoek) * 0.6 * i), cz = Math.floor(p.z + Math.sin(p.hoek) * 0.6 * i);
      var c = S.G[cz] && S.G[cz][cx];
      if (c === 'X') { return 'de uitgang openen'; }
      if (c === 'S' && !S.deurOp[cz * S.W + cx].doel) { return 'hier zit iets los'; }
    }
    var d = doel();
    if (d) { return DOEN[d.soort]; }
    return '';
  }

  function pak(d) {
    var p = S.p, b = LR.BIEREN[d.soort];
    if (d.soort === 'b') { if (p.hp >= 100) { return false; } p.hp = Math.min(100, p.hp + 20); }
    else if (d.soort === 'h') { if (p.hp >= 150) { return false; } p.hp = Math.min(150, p.hp + 50); }
    else if (d.soort === 't') { if (p.tijd >= 100) { return false; } p.tijd = 100; }
    else if (d.soort === 'r') { S.tralala++; p.hp = Math.min(150, p.hp + 10); }
    else if (d.soort === 'c') { p.kurken += 15; meld('+15 kroonkurken'); geluid('munitie'); return true; }
    else if (d.soort === 'o') { p.co2 += 5; meld('+5 CO2'); geluid('munitie'); return true; }
    else {
      var w = parseInt(d.soort, 10);
      if (p.heeft.indexOf(w) < 0) { p.heeft.push(w); }
      if (w === 2) { p.kurken += 24; }
      if (w === 4) { p.co2 += 8; }
      p.wapen = w; meld('Gevonden: ' + LR.WAPENS[w - 1].naam, 3); geluid('wapen'); return true;
    }
    if (b) { meld(d.naam + ': ' + b.tekst, 2.6); }
    geluid('slok');
    return true;
  }

  function beweegSpeler(dt) {
    var p = S.p, voor = 0, zij = 0, draai = 0;
    if (toets.KeyW || toets.ArrowUp) { voor += 1; }
    if (toets.KeyS || toets.ArrowDown) { voor -= 1; }
    if (toets.KeyD) { zij += 1; }
    if (toets.KeyA) { zij -= 1; }
    if (toets.ArrowLeft) { draai -= 1; }
    if (toets.ArrowRight) { draai += 1; }
    if (stok.id !== null) { voor -= stok.y; zij += stok.x; }
    var pad = gamepad();
    if (pad) { voor -= pad.my; zij += pad.mx; p.hoek += pad.kx * 2.6 * dt; p.helling = klem(p.helling - pad.ky * 1.6 * dt, -0.6, 0.6); }
    p.hoek += draai * 2.4 * dt + muis.dx * 0.0023 * opslag.gevoel;
    p.helling = klem(p.helling - muis.dy * 0.0018 * opslag.gevoel, -0.6, 0.6);
    muis.dx = 0; muis.dy = 0;
    var len = Math.sqrt(voor * voor + zij * zij);
    if (len > 1) { voor /= len; zij /= len; }
    var snel = 3.1 * (S.traag ? 0.8 : 1);
    var co = Math.cos(p.hoek), si = Math.sin(p.hoek);
    var dx = (co * voor - si * zij) * snel * dt + p.duwX * dt, dz = (si * voor + co * zij) * snel * dt + p.duwZ * dt;
    schuif(p, dx, dz, 0.22);
    p.duwX *= Math.pow(0.02, dt); p.duwZ *= Math.pow(0.02, dt);
    if (len > 0.1) {
      var oud = Math.floor(p.stap / Math.PI);
      p.stap += dt * 9 * Math.min(1, len);
      if (Math.floor(p.stap / Math.PI) !== oud) { geluid('stap'); }
    }
    p.rust -= dt; p.zwaai = Math.max(0, p.zwaai - dt * 5);
    if (vuur || toets.Space || (pad && pad.vuur)) { val(); }
  }

  /* ---------- vijanden ---------- */

  function stapNaar(e, tx, tz, snel, dt) {
    var dx = tx - e.x, dz = tz - e.z, d = Math.sqrt(dx * dx + dz * dz);
    if (d < 0.01) { return false; }
    return schuif(e, dx / d * snel * dt, dz / d * snel * dt, e.t.r);
  }
  function volgFlow(e, snel, dt) {
    var W = S.W, cx = Math.floor(e.x), cz = Math.floor(e.z), beste = S.flow[cz * W + cx], bx = cx, bz = cz;
    var B = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    for (var i = 0; i < 4; i++) {
      var nx = cx + B[i][0], nz = cz + B[i][1];
      if (nx < 0 || nz < 0 || nx >= W || nz >= S.H) { continue; }
      var v = S.flow[nz * W + nx];
      if (v < beste) { beste = v; bx = nx; bz = nz; }
    }
    if (beste >= 9999) { return; }
    stapNaar(e, bx + 0.5, bz + 0.5, snel, dt);
  }

  function beweegVijand(e, dt) {
    var p = S.p, t = e.t, dx = p.x - e.x, dz = p.z - e.z, d = Math.sqrt(dx * dx + dz * dz), i;
    e.pijn = Math.max(0, e.pijn - dt); e.fase += dt; e.klok -= dt;
    if (e.duwX || e.duwZ) {
      schuif(e, e.duwX * dt, e.duwZ * dt, t.r);
      e.duwX *= Math.pow(0.01, dt); e.duwZ *= Math.pow(0.01, dt);
    }
    var ziet = d < 13 && zicht(e.x, e.z, p.x, p.z);
    if (!e.wakker) { if ((ziet && d < 11) || d < 2.2) { e.wakker = true; geluid(e.soort === 'Z' ? 'baas' : 'wakker'); } else { return; } }
    var naar = Math.atan2(dz, dx);

    if (t.gedrag === 'bijt') {
      if (d < t.r + 0.5) { if (e.klok <= 0) { e.klok = t.tempo; geluid('hap'); raakSpeler(t.schade, e.x, e.z, 1.5); } }
      else if (ziet) {
        var zwier = e.soort === 'v' ? Math.sin(e.fase * 3) * 0.6 : 0;
        stapNaar(e, p.x + Math.cos(naar + 1.57) * zwier, p.z + Math.sin(naar + 1.57) * zwier, t.snel, dt);
      } else { volgFlow(e, t.snel, dt); }
    } else if (t.gedrag === 'toren') {
      if (ziet && d < 11 && e.klok <= 0) { e.klok = t.tempo; geluid('spuug'); schiet(e.x, e.z, naar, 6, t.schade, false, t.schot || 'blob', t.schot ? 0.3 : 0.2); }
    } else if (t.gedrag === 'schutter') {
      if (ziet) {
        if (d > 4.6) { stapNaar(e, p.x, p.z, t.snel, dt); } else if (d < 2.8) { stapNaar(e, e.x - dx, e.z - dz, t.snel, dt); }
        if (e.klok <= 0) { e.klok = t.tempo; geluid('spuug'); schiet(e.x, e.z, naar - 0.08, 6.5, t.schade, false, 'blob', 0.2); schiet(e.x, e.z, naar + 0.08, 6.5, t.schade, false, 'blob', 0.2); }
      } else { volgFlow(e, t.snel, dt); }
    } else if (t.gedrag === 'rol') {
      e.tt -= dt;
      if (e.toestand === 'loop') {
        if (ziet && d < 9 && e.klok <= 0) { e.toestand = 'laad'; e.tt = 0.55; geluid('rol'); }
        else if (ziet) { stapNaar(e, p.x, p.z, t.snel, dt); e.rol += dt * 2; } else { volgFlow(e, t.snel, dt); e.rol += dt * 2; }
      } else if (e.toestand === 'laad') {
        if (e.tt <= 0) { e.toestand = 'rol'; e.tt = 1.8; e.dx = dx / (d || 1); e.dz = dz / (d || 1); }
      } else if (e.toestand === 'rol') {
        var bots = schuif(e, e.dx * 6.5 * dt, e.dz * 6.5 * dt, t.r);
        e.rol += dt * 14;
        if (d < t.r + 0.4) { raakSpeler(t.schade, e.x, e.z, 7); bots = true; }
        if (bots || e.tt <= 0) { e.toestand = 'duizel'; e.tt = 1.1; e.klok = t.tempo; if (bots) { geluid('bots'); spat(e.x, 0.3, e.z, [1.4, 1.4, 1.5], 6, 1.5); } }
      } else if (e.tt <= 0) { e.toestand = 'loop'; }
    } else if (t.gedrag === 'baas') {
      var fel = e.hp < t.hp / 2;
      if (d > 3) { if (ziet) { stapNaar(e, p.x, p.z, t.snel * (fel ? 1.8 : 1), dt); } else { volgFlow(e, t.snel, dt); } }
      if (d < t.r + 0.6 && e.klok <= 0.9) { e.klok = 1.2; raakSpeler(18, e.x, e.z, 6); }
      else if (ziet && e.klok <= 0) {
        e.klok = fel ? 1.15 : t.tempo; geluid('spuug');
        for (i = -2; i <= 2; i++) { schiet(e.x, e.z, naar + i * (fel ? 0.2 : 0.16), fel ? 7.5 : 6, t.schade, false, 'blob', 0.22); }
      }
      e.brood -= dt;
      if (e.brood <= 0) {
        e.brood = fel ? 5 : 7.5;
        var levend = 0;
        for (i = 0; i < S.vijanden.length; i++) { if (S.vijanden[i].soort === 'g' || S.vijanden[i].soort === 'v') { levend++; } }
        if (levend < 6) {
          for (i = 0; i < 2; i++) {
            var a = Math.random() * 6.283, nx = e.x + Math.cos(a) * 1.3, nz = e.z + Math.sin(a) * 1.3;
            if (vrij(nx, nz, 0.3)) { var nieuw = maakVijand(fel && i ? 'v' : 'g', nx, nz); nieuw.wakker = true; S.vijanden.push(nieuw); S.totaal++; spat(nx, 0.4, nz, [1.6, 1.3, 0.5], 8, 1.5); }
          }
        }
      }
    }
  }

  /* ---------- een stap in de tijd ---------- */

  function stap(dt) {
    var p = S.p, i, j, e, d, dx, dz;
    S.tijd += dt;
    S.traag = (traagAan || toets.ShiftLeft || toets.ShiftRight || (gamepad() || {}).traag) && p.tijd > 0;
    if (S.traag) { p.tijd = Math.max(0, p.tijd - 22 * dt); if (p.tijd <= 0) { traagAan = false; } }
    var wt = dt * (S.traag ? 0.35 : 1);
    S.waas += ((S.traag ? 1 : 0) - S.waas) * Math.min(1, dt * 6);
    beweegSpeler(dt);
    if (stand !== 'spel') { return; }

    S.flowT -= dt;
    if (S.flowT <= 0) { S.flowT = 0.35; rekenFlow(); }

    for (i = 0; i < S.vijanden.length; i++) { beweegVijand(S.vijanden[i], wt); if (stand !== 'spel') { return; } }
    for (i = 0; i < S.vijanden.length; i++) {
      e = S.vijanden[i];
      for (j = i + 1; j < S.vijanden.length; j++) {
        var o = S.vijanden[j]; dx = o.x - e.x; dz = o.z - e.z; d = Math.sqrt(dx * dx + dz * dz); var min = e.t.r + o.t.r;
        if (d < min && d > 0.001) {
          var duw = (min - d) / 2;
          if (e.t.snel) { schuif(e, -dx / d * duw, -dz / d * duw, e.t.r); }
          if (o.t.snel) { schuif(o, dx / d * duw, dz / d * duw, o.t.r); }
        }
      }
    }
    S.vijanden = S.vijanden.filter(function (v) { return !v.dood; });

    for (i = 0; i < S.deuren.length; i++) {
      d = S.deuren[i];
      if (d.soort === 'D') {
        var bij = Math.abs(p.x - d.x - 0.5) < 1.45 && Math.abs(p.z - d.z - 0.5) < 1.45;
        for (j = 0; j < S.vijanden.length && !bij; j++) {
          e = S.vijanden[j];
          if (e.wakker && e.t.snel && Math.abs(e.x - d.x - 0.5) < 1.15 && Math.abs(e.z - d.z - 0.5) < 1.15) { bij = true; }
        }
        if (bij) { if (!d.doel) { geluid('deur'); } d.doel = 1; d.wacht = 1.2; }
        else { d.wacht -= dt; if (d.wacht <= 0) { d.doel = 0; } }
      }
      var tempo = d.soort === 'S' ? 0.7 : 2.4;
      d.open = klem(d.open + (d.doel ? tempo : -tempo) * dt, 0, 1);
    }

    for (i = 0; i < S.schoten.length; i++) {
      var s = S.schoten[i], sdt = s.speler ? dt : wt;
      s.x += s.vx * sdt; s.z += s.vz * sdt; s.leven -= sdt; s.rol += sdt * 9;
      if (s.leven <= 0 || dichtSchot(Math.floor(s.x), Math.floor(s.z))) { s.weg = true; spat(s.x, s.y, s.z, s.speler ? [1.5, 1.2, 0.4] : [1.6, 1.1, 0.3], 5, 1); continue; }
      if (s.speler) {
        for (j = 0; j < S.vijanden.length; j++) {
          e = S.vijanden[j];
          if (Math.abs(e.x - s.x) < e.t.r + 0.12 && Math.abs(e.z - s.z) < e.t.r + 0.12) { raakVijand(e, s.schade, s.x - s.vx, s.z - s.vz, 1); s.weg = true; break; }
        }
      } else if (Math.abs(p.x - s.x) < 0.3 && Math.abs(p.z - s.z) < 0.3) { s.weg = true; raakSpeler(s.schade, s.x - s.vx, s.z - s.vz, 0); if (stand !== 'spel') { return; } }
    }
    S.schoten = S.schoten.filter(function (v) { return !v.weg; });
    S.vijanden = S.vijanden.filter(function (v) { return !v.dood; });

    for (i = 0; i < S.stof.length; i++) {
      var k = S.stof[i];
      k.x += k.vx * wt; k.y += k.vy * wt; k.z += k.vz * wt; k.leven -= wt;
      if (k.wolk) { k.vx *= Math.pow(0.05, wt); k.vz *= Math.pow(0.05, wt); k.maat += wt * 0.9; }
      else { k.vy -= 9 * wt; if (k.y < 0.03) { k.y = 0.03; k.vy *= -0.35; k.vx *= 0.6; k.vz *= 0.6; } }
    }
    S.stof = S.stof.filter(function (v) { return v.leven > 0; });

    for (i = 0; i < S.dingen.length; i++) {
      var ding = S.dingen[i];
      if (!ding.vast && ding.soort !== 'R' && Math.abs(ding.x - p.x) < 0.5 && Math.abs(ding.z - p.z) < 0.5 && pak(ding)) { ding.weg = true; }
    }
    S.dingen = S.dingen.filter(function (v) { return !v.weg; });

    S.rood = Math.max(0, S.rood - dt * 1.4);
    S.meldT -= dt;
  }

  /* ---------- tekenen ---------- */

  /* beeld, grootte, hoogte van de onderkant, minimale helderheid */
  var MEUBEL = { vat: ['vat', 0.8, 0, 0], T: ['tafel', 0.72, 0, 0.5], n: ['bezoeker', 0.84, 0, 0.7], F: ['f1rstie', 0.84, 0, 0.7], B: ['barman', 0.86, 0, 0.7],
    V: ['automaat00', 0.94, 0, 0.95], Y: ['automaatsoda', 0.94, 0, 0.95], Q: ['bbq', 0.72, 0, 0.6], J: ['jukebox', 0.9, 0, 0.95], K: ['flipper', 0.86, 0, 0.9], R: ['glazen', 0.2, 0.46, 0.7], N: ['labelaar', 0.72, 0.45, 0.95], C: ['stoel', 0.84, 0, 0.7], W: ['bank', 0.8, 0, 0.6], E: ['vertrek', 0.7, 0.3, 1.1] };

  function persoonBeeld(d) {
    if (d.soort === 'n') { return 'bezoeker' + (d.soortI + 1); }
    if (d.soort === 'F') { return (d.soortI % 2 ? 'f1rstie2' : 'f1rstie') + (d.zit || ''); }
    if (d.soort === 'B') { return d.soortI % 2 ? 'barvrouw' : 'barman'; }
    return null;
  }

  function verzamel() {
    var uit = [], i, L, wit = [1.7, 1.6, 1.3];
    for (i = 0; i < S.lampen.length; i++) { uit.push({ x: S.lampen[i].x, y: 0.75, z: S.lampen[i].z, w: 0.5, h: 0.5, beeld: 'lamp', kleur: wit, gloed: true }); }
    for (i = 0; i < S.deuren.length; i++) {
      var gd = S.deuren[i];
      if (gd.soort !== 'S' || gd.doel) { continue; }
      var puls = 0.75 + Math.sin(S.tijd * 2.6) * 0.35, GB = [[1, 0], [-1, 0], [0, 1], [0, -1]];
      for (var gi = 0; gi < 4; gi++) {
        var gc = S.G[gd.z + GB[gi][1]] && S.G[gd.z + GB[gi][1]][gd.x + GB[gi][0]];
        if (gc === '.') { uit.push({ x: gd.x + 0.5 + GB[gi][0] * 0.54, y: 0.58, z: gd.z + 0.5 + GB[gi][1] * 0.54, w: 0.5, h: 0.5, beeld: 'gloedje', kleur: [puls, puls * 0.85, puls * 0.5], gloed: true }); }
      }
    }
    for (i = 0; i < S.dingen.length; i++) {
      var d = S.dingen[i]; L = motor.licht(d.x, d.z);
      if (d.soort === 'i') { continue; }
      var vorm = MEUBEL[d.soort];
      if (vorm) {
        if (d.weg) { continue; }
        var bl = persoonBeeld(d) || (d.soort === 'R' && S.lv.tafel ? 'flesjes' : vorm[0]);
        var kl2 = [Math.max(L[0], vorm[3]), Math.max(L[1], vorm[3]), Math.max(L[2], vorm[3])];
        uit.push({ x: d.x, y: vorm[2] + vorm[1] / 2, z: d.z, w: vorm[1], h: vorm[1], beeld: bl, kleur: kl2 });
        if (d.soort === 'Q') { uit.push({ x: d.x, y: 0.62 + Math.sin(S.tijd * 3 + d.x) * 0.02, z: d.z, w: 0.5, h: 0.5, beeld: 'lamp', kleur: [1.5, 0.7, 0.3], gloed: true }); }
        continue;
      }
      var naam = LR.BIEREN[d.soort] ? 'bier' + d.soort : (d.soort === 'c' ? 'kurken' : (d.soort === 'o' ? 'co2' : 'wapen' + d.soort));
      var helder = [Math.max(L[0], 0.9), Math.max(L[1], 0.9), Math.max(L[2], 0.9)];
      uit.push({ x: d.x, y: 0.24 + Math.sin(S.tijd * 2.4 + d.fase) * 0.04, z: d.z, w: 0.4, h: 0.4, beeld: naam, kleur: helder });
    }
    if (S.kist) {
      L = motor.licht(S.kist.x, S.kist.z);
      uit.push({ x: S.kist.x, y: 0.26, z: S.kist.z, w: 0.52, h: 0.52, beeld: 'kist', kleur: S.kistKlaar ? [L[0] * 0.5, L[1] * 0.5, L[2] * 0.5] : [Math.max(1, L[0]), Math.max(1, L[1]), Math.max(0.9, L[2])] });
    }
    for (i = 0; i < S.vijanden.length; i++) {
      var e = S.vijanden[i], t = e.t; L = motor.licht(e.x, e.z);
      var kl = e.pijn > 0 ? [2.6, 1.5, 1.4] : [Math.max(L[0], 0.55), Math.max(L[1], 0.55), Math.max(L[2], 0.55)];
      var y = t.h / 2, rol = 0, beeld = t.beeld, w = t.h;
      if (e.soort === 'g' || e.soort === 'p') { y += Math.abs(Math.sin(e.fase * 7)) * 0.05 * (e.wakker ? 1 : 0); rol = Math.sin(e.fase * 7) * 0.06 * (e.wakker ? 1 : 0); }
      if (e.soort === 'f') { rol = e.rol; if (e.toestand === 'laad') { y += Math.sin(e.fase * 50) * 0.02; } }
      if (e.soort === 'v') { beeld = (e.wakker && Math.sin(e.fase * 9) > 0) ? 'viltje2' : 'viltje'; y += Math.sin(e.fase * 4) * 0.03; }
      if (e.soort === 'Z') { w = 1.0; }
      uit.push({ x: e.x, y: y, z: e.z, w: w, h: t.h, beeld: beeld, rol: rol, kleur: kl });
    }
    for (i = 0; i < S.schoten.length; i++) {
      var s = S.schoten[i];
      uit.push({ x: s.x, y: s.y, z: s.z, w: s.maat, h: s.maat, beeld: s.beeld, rol: s.rol, kleur: [1.5, 1.5, 1.5] });
    }
    for (i = 0; i < S.stof.length; i++) {
      var k = S.stof[i];
      if (k.wolk) { uit.push({ x: k.x, y: k.y, z: k.z, w: k.maat, h: k.maat, beeld: 'wolk', kleur: k.kleur, gloed: true }); }
      else { uit.push({ x: k.x, y: k.y, z: k.z, w: k.maat, h: k.maat, beeld: 'wit', kleur: k.kleur }); }
    }
    return uit;
  }

  function tekenHud() {
    var p = S.p, w = LR.WAPENS[p.wapen - 1];
    ui.levenVul.style.width = Math.min(100, p.hp) + '%';
    ui.levenTxt.textContent = Math.ceil(p.hp);
    ui.tijdVul.style.width = p.tijd + '%';
    ui.wapen.textContent = w.naam + (w.munitie ? '  ·  ' + p[w.munitie] : '');
    var hint = S.meldT > 0 ? S.melding : '';
    var kan = kanGebruiken();
    ui.melding.textContent = hint || (kan ? (touch ? 'Hand: ' : 'E: ') + kan : '');
    ui.rood.style.opacity = Math.min(0.75, S.rood).toFixed(2);
    ui.traag.style.opacity = (S.waas || 0).toFixed(2);
    ui.gebruik.classList.toggle('is-aan', !!kan);
    ui.traagKnop.classList.toggle('is-aan', !!S.traag);
    if (S.baas && !S.baasDood && S.baas.wakker) {
      ui.baas.classList.remove('u-weg'); ui.baasVul.style.width = Math.max(0, S.baas.hp / S.baas.t.hp * 100) + '%';
    } else { ui.baas.classList.add('u-weg'); }
    var sleutel = p.wapen + ':' + opslag.trui;
    if (sleutel !== handNu) {
      handNu = sleutel;
      while (ui.hand.firstChild) { ui.hand.removeChild(ui.hand.firstChild); }
      ui.hand.appendChild(LR.kunst.hand(p.wapen, trui(opslag.trui)));
    }
    var z = p.zwaai, slag = w.soort === 'slag';
    var tx = Math.sin(p.stap) * 1.2 - (slag ? z * 22 : 0), ty = Math.abs(Math.cos(p.stap)) * 1.6 + (slag ? -z * 6 : z * 5) + (p.rust > 0 && !z ? 2 : 0);
    ui.hand.style.transform = 'translate(' + tx.toFixed(2) + '%,' + ty.toFixed(2) + '%) rotate(' + (slag ? -z * 38 : -z * 6).toFixed(1) + 'deg)';
  }

  function lus(nu) {
    window.requestAnimationFrame(lus);
    var dt = Math.min(0.05, (nu - vorige) / 1000 || 0.016);
    vorige = nu;
    if (!S) { return; }
    if (stand === 'spel') { motor.meet(dt); stap(dt); }
    var p = S.p, cam;
    if (S.demo) {
      S.tijd += dt;
      cam = { x: p.x + 1.2, y: 0.55, z: p.z + 1.2, hoek: S.tijd * 0.12, helling: -0.04 };
    } else {
      /* met Tralala op zwaait het beeld */
      var zw = Math.min(5, S.tralala || 0);
      cam = { x: p.x, y: 0.5 + Math.abs(Math.sin(p.stap)) * 0.018, z: p.z, hoek: p.hoek + Math.sin(S.tijd * 1.1) * 0.022 * zw, helling: p.helling + Math.sin(S.tijd * 0.8 + 1) * 0.016 * zw };
    }
    motor.beeld(cam, S.deuren, verzamel(), S.waas || 0);
    if (!S.demo && stand !== 'menu') { tekenHud(); }
  }

  /* ---------- schermen ---------- */

  function scherm(klas) {
    var s = ui.scherm;
    while (s.firstChild) { s.removeChild(s.firstChild); }
    s.className = 'lr-scherm' + (klas ? ' ' + klas : '');
    for (var i = 1; i < arguments.length; i++) { if (arguments[i]) { s.appendChild(arguments[i]); } }
    var eerste = s.querySelector('button');
    if (eerste && !touch) { try { eerste.focus(); } catch (e) { /* geen focus */ } }
  }
  function schermWeg() { ui.scherm.className = 'lr-scherm u-weg'; while (ui.scherm.firstChild) { ui.scherm.removeChild(ui.scherm.firstChild); } }
  function hud(aan) { ui.hud.classList.toggle('u-weg', !aan); ui.touch.classList.toggle('u-weg', !(aan && touch)); }

  function vangMuis() {
    if (touch) { return; }
    try { var r = ui.canvas.requestPointerLock && ui.canvas.requestPointerLock(); if (r && r.catch) { r.catch(function () {}); } } catch (e) { /* mag niet: pijltjes werken ook */ }
  }
  function verlaatMuis() { try { if (document.pointerLockElement) { document.exitPointerLock(); } } catch (e) { /* niets */ } }

  function speel() { stand = 'spel'; schermWeg(); hud(true); vuur = false; toets = {}; vangMuis(); }

  function schermMenu() {
    stand = 'menu'; hud(false); verlaatMuis();
    S = laadLevel(0, true);
    var lijst = el('div', 'lr-rij');
    lijst.appendChild(knop('Nieuw spel', function () { begin(0); }, 'lr-knop--hoofd'));
    if (opslag.lvl > 0) {
      lijst.appendChild(knop('Verder: hoofdstuk ' + (opslag.lvl + 1) + ' · ' + LR.LEVELS[opslag.lvl].naam, function () { begin(opslag.lvl); }));
      lijst.appendChild(knop('Kies een hoofdstuk', schermHoofdstukken));
    }
    lijst.appendChild(knop('Ranglijst', function () { schermRanglijst(0); }));
    lijst.appendChild(knop('Kleedkamer', function () { muziekZet(); schermKleedkamer(schermMenu); }));
    lijst.appendChild(knop('Uitleg', function () { schermUitleg(schermMenu); }));
    var terug = el('a', 'lr-link', '← Alle spelletjes'); terug.href = '../';
    scherm('lr-scherm--menu',
      el('p', 'lr-merk', 'Jelster Games'),
      el('h1', 'lr-titel', 'Laatste Ronde'),
      el('p', 'lr-onder', 'De tap staat open. Jij moet hem dicht krijgen.'),
      lijst, terug);
  }

  function schermHoofdstukken() {
    var lijst = el('div', 'lr-rij');
    LR.LEVELS.forEach(function (lv, i) {
      var b = knop((i + 1) + '. ' + lv.naam, function () { begin(i); });
      if (i > opslag.lvl) { b.disabled = true; b.textContent = (i + 1) + '. Nog op slot'; }
      lijst.appendChild(b);
    });
    lijst.appendChild(knop('Terug', schermMenu, 'lr-knop--stil'));
    scherm('', el('h2', 'lr-kop', 'Hoofdstukken'), lijst);
  }

  function schermUitleg(terug) {
    var tabel = el('table', 'lr-tabel');
    LR.UITLEG.forEach(function (r) { tabel.appendChild(el('tr', '', null, el('th', '', r[0]), el('td', '', touch ? r[2] : r[1]))); });
    scherm('', el('h2', 'lr-kop', 'Uitleg'),
      el('p', 'lr-tekst', 'Zoek de uitgang van elk hoofdstuk. Bieren vullen je leven of je vertraagde tijd aan. Let op muren met een gekrast sterretje: daar zit iets achter.'),
      tabel, el('div', 'lr-rij', null, knop('Terug', terug, 'lr-knop--hoofd')));
  }

  function hoeTekst(hoe) {
    if (hoe === 'start') { return ''; }
    if (hoe === 'praat') { return 'Praat met een F1RSTIE'; }
    return (hoe.indexOf('einde') === 0 ? 'Speel hoofdstuk ' : 'Vind het geheim van hoofdstuk ') + hoe.replace(/\D/g, '') + (hoe.indexOf('einde') === 0 ? ' uit' : '');
  }
  function schermKleedkamer(terug) {
    var rek = el('div', 'lr-rek');
    LR.TRUIEN.forEach(function (t) {
      var heeft = opslag.truien.indexOf(t.id) >= 0;
      var b = el('button', 'lr-trui' + (opslag.trui === t.id ? ' is-gekozen' : '') + (heeft ? '' : ' is-slot'));
      b.type = 'button';
      if (heeft) { b.appendChild(LR.kunst.pop(t)); b.appendChild(el('span', '', t.tekst)); }
      else { b.appendChild(el('strong', '', '?')); b.appendChild(el('span', '', hoeTekst(t.hoe))); b.disabled = true; }
      b.addEventListener('click', function () { opslag.trui = t.id; bewaar(); schermKleedkamer(terug); });
      rek.appendChild(b);
    });
    scherm('lr-scherm--breed', el('h2', 'lr-kop', 'Kleedkamer'),
      el('p', 'lr-tekst', 'Kies je trui. Je hebt er ' + opslag.truien.length + ' van de ' + LR.TRUIEN.length + '.'),
      rek, el('div', 'lr-rij', null, knop('Klaar', terug, 'lr-knop--hoofd')));
  }

  function schermVerhaal(platen, kop, dan, achter) {
    var i = 0;
    stand = 'verhaal'; hud(false); verlaatMuis();
    function plaat() {
      var p = platen[i];
      /* een strippagina: de plek als achtergrond, het figuur ervoor, de tekst in een tekstvak */
      var decor = achter ? el('div', 'lr-plaat__decor', null, LR.kunst.vlak(achter)) : null;
      var beeld = el('div', 'lr-plaat__beeld', null, decor, el('div', 'lr-plaat__fig', null, LR.kunst.beeld(p.beeld)));
      scherm('lr-scherm--verhaal',
        el('p', 'lr-merk', kop),
        el('div', 'lr-plaat lr-plaat--' + (i % 2 ? 'b' : 'a'), null, beeld, el('p', 'lr-plaat__tekst', p.tekst)),
        el('p', 'lr-plaat__tel', (i + 1) + ' / ' + platen.length),
        el('div', 'lr-rij lr-rij--naast', null,
          knop(i < platen.length - 1 ? 'Verder' : 'Aan de slag', function () { i++; if (i < platen.length) { plaat(); } else { dan(); } }, 'lr-knop--hoofd'),
          i < platen.length - 1 ? knop('Overslaan', dan, 'lr-knop--stil') : null));
    }
    plaat();
  }

  function begin(n) {
    muziekZet();
    if (touch) { try { var r = document.documentElement.requestFullscreen && document.documentElement.requestFullscreen(); if (r && r.catch) { r.catch(function () {}); } } catch (e) { /* hoeft niet */ } }
    var lv = LR.LEVELS[n];
    S = laadLevel(n, true);
    schermVerhaal(lv.verhaal, 'Hoofdstuk ' + (n + 1) + ' · ' + lv.naam, function () { S = laadLevel(n); S.waas = 0; handNu = ''; rangStart(n); speel(); meld(lv.naam, 3); }, lv.muren['#']);
  }

  function schermPauze() {
    if (stand !== 'spel') { return; }
    stand = 'pauze'; verlaatMuis(); ui.touch.classList.add('u-weg');
    var schuifje = el('input', 'lr-schuif'); schuifje.type = 'range'; schuifje.min = '0.3'; schuifje.max = '3'; schuifje.step = '0.1'; schuifje.value = String(opslag.gevoel);
    schuifje.setAttribute('aria-label', 'Kijkgevoeligheid');
    schuifje.addEventListener('input', function () { opslag.gevoel = Number(schuifje.value); bewaar(); });
    var g = knop('Geluid: ' + (opslag.geluid ? 'aan' : 'uit'), function () { opslag.geluid = !opslag.geluid; bewaar(); g.textContent = 'Geluid: ' + (opslag.geluid ? 'aan' : 'uit'); });
    function mTekst() { return 'Muziek: ' + (opslag.muziek ? SPOREN[muziek.spoor].naam.toLowerCase() : 'uit'); }
    var m = knop(mTekst(), function () {
      var rij = ['sfeer', 'metal', 'rock', 'uit'], nu = opslag.muziek ? muziek.spoor : 'uit', volg = rij[(rij.indexOf(nu) + 1) % rij.length];
      opslag.muziek = volg !== 'uit'; bewaar(); muziekZet(volg === 'uit' ? null : volg); m.textContent = mTekst();
    });
    function terug() { stand = 'spel'; schermPauze(); }
    scherm('', el('h2', 'lr-kop', 'Pauze'),
      el('div', 'lr-rij', null,
        knop('Verder spelen', speel, 'lr-knop--hoofd'),
        knop('Uitleg', function () { schermUitleg(terug); }),
        knop('Kleedkamer', function () { schermKleedkamer(terug); }),
        g, m,
        el('label', 'lr-label', 'Kijkgevoeligheid', schuifje),
        knop('Stoppen', schermMenu, 'lr-knop--stil')));
  }

  function schermDood() {
    hud(false);
    scherm('lr-scherm--rood', el('h2', 'lr-kop', 'Uitgeteld'),
      el('p', 'lr-tekst', 'Het bier won deze ronde. Jij geeft de volgende.'),
      el('div', 'lr-rij', null,
        knop('Opnieuw proberen', function () { var n = S.n; S = laadLevel(n); S.waas = 0; handNu = ''; rangStart(n); speel(); }, 'lr-knop--hoofd'),
        knop('Naar het menu', schermMenu, 'lr-knop--stil')));
  }

  /* ---------- de ranglijst (snelste tijd per hoofdstuk) ----------
     Het spel draait in de browser; de server houdt alleen de klok bij. Is de
     server er niet, dan speelt het spel gewoon door zonder ranglijst. */

  var rang = { adres: null, zoek: null, kaartje: null };
  function rangVraag(adres, inhoud) {
    var opties = { cache: 'no-store', credentials: 'same-origin' };
    if (inhoud) { opties.method = 'POST'; opties.headers = { 'Content-Type': 'application/json' }; opties.body = JSON.stringify(inhoud); }
    return window.fetch(adres, opties).then(function (r) { return r.text(); }).then(function (t) {
      var d = null; try { d = JSON.parse(t); } catch (e) { d = null; }
      if (!d || typeof d !== 'object') { throw new Error('De ranglijst is niet bereikbaar.'); }
      if (!d.ok) { var f = new Error(d.message || 'Er ging iets mis.'); f.code = d.error; throw f; }
      return d;
    });
  }
  function rangAdres() {
    if (rang.adres) { return Promise.resolve(rang.adres); }
    if (rang.zoek) { return rang.zoek; }
    var lijst = ['../api/jelster.cgi', '../cgi-bin/jelster.cgi', '/cgi-bin/jelster.cgi'], i = 0;
    function volgende() {
      if (i >= lijst.length) { rang.zoek = null; return Promise.reject(new Error('De ranglijst is niet bereikbaar.')); }
      var k = lijst[i++];
      return rangVraag(k + '?action=ping').then(function () { rang.adres = k; return k; }, volgende);
    }
    rang.zoek = volgende();
    return rang.zoek;
  }
  function rangRoep(actie, inhoud, extra) {
    if (!window.fetch || !window.Promise) { return { then: function () { return this; } }; }
    return rangAdres().then(function (a) { return rangVraag(a + '?spel=ronde&action=' + actie + (extra ? '&' + extra : ''), inhoud); });
  }
  /* Een hoofdstuk begint: de server zet de klok aan. */
  function rangStart(n) {
    var belofte = rangRoep('new', { level: n + 1 }).then(function (d) { return d.game; }, function () { return null; });
    rang.kaartje = { n: n, belofte: belofte };
  }
  function tijdPrecies(ms) {
    var t = Math.floor(ms / 100), m = Math.floor(t / 600), s = Math.floor(t / 10) % 60;
    return m + ':' + (s < 10 ? '0' : '') + s + ',' + (t % 10);
  }
  function rangTabel(rijen, mijnPlek) {
    if (!rijen || !rijen.length) { return el('p', 'lr-tekst', 'Nog niemand. De eerste plek is vrij.'); }
    var tabel = el('table', 'lr-tabel lr-tabel--rang');
    tabel.appendChild(el('tr', '', null, el('th', '', '#'), el('th', '', 'Naam'), el('th', '', 'Tijd'), el('th', '', 'Geheim')));
    rijen.forEach(function (r, i) {
      var rij = el('tr', i + 1 === mijnPlek ? 'is-mij' : '', null, el('td', '', String(i + 1)), el('td', 'lr-rang__naam', r.name),
        el('td', '', tijdPrecies(r.ms)), el('td', '', r.geheim === 2 ? '★★' : (r.geheim === 1 ? '★' : '')));
      tabel.appendChild(rij);
    });
    return tabel;
  }
  function leeg(vak) { while (vak.firstChild) { vak.removeChild(vak.firstChild); } }
  /* Na een hoofdstuk: de tijd melden, en als hij goed genoeg is om een naam vragen. */
  function rangNaAfloop(vak, n, ms, geheim) {
    var k = rang.kaartje; rang.kaartje = null;
    if (!k || k.n !== n) { return; }
    vak.appendChild(el('p', 'lr-tekst', 'Ranglijst laden…'));
    k.belofte.then(function (kaartje) {
      if (!kaartje) { throw new Error('geen kaartje'); }
      return rangRoep('klaar', { game: kaartje, ms: ms, geheim: geheim }).then(function (d) {
        return rangRoep('scores', null, 'bord=h' + (n + 1)).then(function (lijst) { toon(kaartje, d, lijst.scores, 0); });
      });
    }).then(null, function () { leeg(vak); vak.appendChild(el('p', 'lr-tekst', 'De ranglijst is nu niet bereikbaar.')); });
    function toon(kaartje, d, rijen, mijnPlek) {
      leeg(vak);
      vak.appendChild(el('h3', 'lr-rang__kop', 'Ranglijst · snelste tijd'));
      if (d && d.can_save) {
        var veld = el('input', 'lr-invoer'); veld.type = 'text'; veld.maxLength = 20; veld.value = opslag.naam || '';
        veld.setAttribute('aria-label', 'Je naam voor de ranglijst'); veld.placeholder = 'Je naam'; veld.autocomplete = 'off';
        var fout = el('p', 'lr-rang__fout', '');
        var stuur = knop('Zet mij erop', function () {
          var naam = veld.value.replace(/^\s+|\s+$/g, '');
          if (!naam) { fout.textContent = 'Vul eerst een naam in.'; return; }
          stuur.disabled = true; fout.textContent = '';
          rangRoep('score', { game: kaartje, name: naam }).then(function (r) {
            opslag.naam = naam; bewaar(); toon(kaartje, null, r.scores, r.rank);
          }, function (e) { stuur.disabled = false; fout.textContent = e.message || 'Dat lukte niet.'; });
        });
        veld.addEventListener('keydown', function (e) { if (e.key === 'Enter') { stuur.click(); } });
        vak.appendChild(el('p', 'lr-tekst', 'Jouw tijd: ' + tijdPrecies(ms) + ' · plek ' + d.rank));
        vak.appendChild(el('div', 'lr-rang__rij', null, veld, stuur));
        vak.appendChild(fout);
      } else if (d) {
        vak.appendChild(el('p', 'lr-tekst', 'Jouw tijd: ' + tijdPrecies(ms) + (d.score_saved ? ' · staat al op de lijst' : (d.geldig ? ' · net buiten de lijst' : ' · deze tijd telt niet mee voor de ranglijst'))));
      } else if (mijnPlek) {
        vak.appendChild(el('p', 'lr-tekst', 'Je staat op plek ' + mijnPlek + '.'));
      }
      vak.appendChild(rangTabel(rijen, mijnPlek));
    }
  }
  function schermRanglijst(n) {
    var vak = el('div', 'lr-rang'), kop = el('h3', 'lr-rang__kop', '');
    function laat(k) {
      n = (k + LR.LEVELS.length) % LR.LEVELS.length;
      kop.textContent = 'Hoofdstuk ' + (n + 1) + ' · ' + LR.LEVELS[n].naam;
      leeg(vak); vak.appendChild(el('p', 'lr-tekst', 'Laden…'));
      var welke = n;
      rangRoep('scores', null, 'bord=h' + (n + 1)).then(function (d) { if (welke === n) { leeg(vak); vak.appendChild(rangTabel(d.scores, 0)); } },
        function () { if (welke === n) { leeg(vak); vak.appendChild(el('p', 'lr-tekst', 'De ranglijst is nu niet bereikbaar.')); } });
    }
    scherm('', el('h2', 'lr-kop', 'Ranglijst'), el('p', 'lr-tekst', 'De snelste tijd per hoofdstuk. Een ster betekent: geheime kamer gevonden; twee sterren: ook opgelost.'),
      el('div', 'lr-rij lr-rij--naast', null, knop('←', function () { laat(n - 1); }, 'lr-knop--smal'), kop, knop('→', function () { laat(n + 1); }, 'lr-knop--smal')),
      vak, el('div', 'lr-rij', null, knop('Terug', schermMenu, 'lr-knop--hoofd')));
    laat(n || 0);
  }

  function tijdTekst(t) { var m = Math.floor(t / 60), s = Math.floor(t % 60); return m + ':' + (s < 10 ? '0' : '') + s; }

  function levelKlaar() {
    var n = S.n, laatste = n === LR.LEVELS.length - 1;
    stand = 'einde'; hud(false); verlaatMuis(); geluid('klaar');
    var nieuw = geefTrui('einde' + (n + 1));
    if (!laatste && opslag.lvl < n + 1) { opslag.lvl = n + 1; }
    bewaar();
    var tabel = el('table', 'lr-tabel');
    tabel.appendChild(el('tr', '', null, el('th', '', 'Tijd'), el('td', '', tijdTekst(S.tijd))));
    tabel.appendChild(el('tr', '', null, el('th', '', 'Uitgeschakeld'), el('td', '', S.doden + ' van ' + S.totaal)));
    tabel.appendChild(el('tr', '', null, el('th', '', 'Geheime kamer'), el('td', '', S.kistKlaar ? 'gevonden en opgelost' : (S.geheim ? 'gevonden' : 'niet gevonden'))));
    function door() {
      if (laatste) { schermVerhaal(LR.SLOT, 'Slot', schermAftiteling); } else { begin(n + 1); }
    }
    var rangVak = el('div', 'lr-rang');
    rangNaAfloop(rangVak, n, Math.max(1, Math.round(S.tijd * 1000)), S.kistKlaar ? 2 : (S.geheim ? 1 : 0));
    scherm('', el('p', 'lr-merk', 'Hoofdstuk ' + (n + 1) + ' voltooid'), el('h2', 'lr-kop', LR.LEVELS[n].naam), tabel, rangVak,
      nieuw ? el('div', 'lr-nieuw', null, LR.kunst.pop(nieuw), el('p', '', 'Nieuwe trui: "' + nieuw.tekst + '"')) : null,
      el('div', 'lr-rij', null, knop(laatste ? 'Het slot' : 'Volgend hoofdstuk', door, 'lr-knop--hoofd'), knop('Naar het menu', schermMenu, 'lr-knop--stil')));
  }

  function schermAftiteling() {
    scherm('lr-scherm--menu', el('p', 'lr-merk', 'Jelster Games'), el('h1', 'lr-titel', 'Einde'),
      el('p', 'lr-onder', 'De tap is dicht. Je hebt ' + opslag.truien.length + ' van de ' + LR.TRUIEN.length + ' truien. In elk hoofdstuk zit een geheime kamer.'),
      el('div', 'lr-rij', null, knop('Naar het menu', schermMenu, 'lr-knop--hoofd')));
  }

  function gesprek(d) {
    var wie = LR.PRAAT[d.soort], tips = S.lv.tips || [];
    stand = 'gesprek'; verlaatMuis(); ui.touch.classList.add('u-weg'); vuur = false; toets = {};
    var beeldNaam = persoonBeeld(d);
    var naam = d.soort === 'B' ? (d.soortI % 2 ? 'De barvrouw' : 'De barman') : wie.naam;
    var cadeau = d.soort === 'F' ? geefTrui('praat') : null;
    var fles = false;
    if (d.soort === 'F' && S.lv.automaat && !d.keer) { d.keer = 1; fles = true; S.tralala++; }
    function zeg(eerste) {
      var tip = tips.length ? tips[S.tipI % tips.length] : '';
      if (tips.length) { S.tipI++; }
      /* eerst iets van henzelf, daarna om en om een grapje of weer iets van henzelf */
      var zin = (eerste || Math.random() < 0.45) ? uitZak(d.soort, wie.zinnen) : uitZak('grap', LR.GRAPPEN);
      geluid('praat');
      scherm('lr-scherm--gesprek',
        el('div', 'lr-gesprek', null,
          el('div', 'lr-gesprek__beeld', null, LR.kunst.beeld(beeldNaam)),
          el('div', 'lr-gesprek__tekst', null,
            el('p', 'lr-merk', naam),
            el('p', 'lr-gesprek__zin', zin),
            (eerste && cadeau) ? el('p', 'lr-gesprek__tip', 'Hier, een shirt van ons. Hij hangt in je kleedkamer.') : null,
            (eerste && fles) ? el('p', 'lr-gesprek__tip', 'Hier, een Tralala. Je ziet er nog veel te nuchter uit. (Tralala op: ' + S.tralala + ')') : null,
            tip ? el('p', 'lr-gesprek__tip', 'Tip: ' + tip) : null,
            el('div', 'lr-rij lr-rij--naast', null,
              knop('Vertel nog eens wat', function () { zeg(false); }, 'lr-knop--hoofd'),
              knop('Dag', speel, 'lr-knop--stil')))));
    }
    zeg(true);
  }

  /* ---------- de puzzels ---------- */

  function puzzel(titel, gelukt) {
    stand = 'puzzel'; verlaatMuis(); ui.touch.classList.add('u-weg'); vuur = false;
    var open = true;
    function klaar() {
      if (!open) { return; }
      open = false; stand = 'spel'; schermWeg(); hud(true); vuur = false; toets = {};
      gelukt();
      if (stand === 'spel') { vangMuis(); }
    }
    function stop() { open = false; speel(); }
    var veld = el('div', 'lr-puzzel');
    var uitleg = el('p', 'lr-tekst', '');
    var levend = function () { return open; };
    if (Math.random() < 0.5) { puzzelMemory(veld, uitleg, klaar, levend); } else { puzzelVolgorde(veld, uitleg, klaar, levend); }
    scherm('', el('h2', 'lr-kop', titel), uitleg, veld, el('div', 'lr-rij', null, knop('Later', stop, 'lr-knop--stil')));
  }

  function puzzelMemory(veld, uitleg, klaar, levend) {
    uitleg.textContent = 'Zoek de vier paren.';
    var alle = LR.BIEREN.b.namen.concat(LR.BIEREN.h.namen, LR.BIEREN.t.namen), namen = [], kaarten = [], open = [], goed = 0, slot = false, i;
    while (namen.length < 4) { var n = kies(alle); if (namen.indexOf(n) < 0) { namen.push(n); } }
    var stapel = namen.concat(namen);
    for (i = stapel.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), t = stapel[i]; stapel[i] = stapel[j]; stapel[j] = t; }
    veld.className = 'lr-puzzel lr-puzzel--memory';
    stapel.forEach(function (naam) {
      var b = el('button', 'lr-kaart', 'J*'); b.type = 'button';
      var k = { naam: naam, b: b, om: false };
      b.addEventListener('click', function () {
        if (slot || k.om) { return; }
        k.om = true; b.textContent = naam; b.classList.add('is-om'); open.push(k); geluid('kaart');
        if (open.length < 2) { return; }
        if (open[0].naam === open[1].naam) {
          open[0].b.classList.add('is-goed'); open[1].b.classList.add('is-goed'); open = []; goed++; geluid('goed');
          if (goed === 4) { setTimeout(klaar, 500); }
        } else {
          slot = true;
          setTimeout(function () {
            if (!levend()) { return; }
            open.forEach(function (o) { o.om = false; o.b.textContent = 'J*'; o.b.classList.remove('is-om'); });
            open = []; slot = false;
          }, 750);
        }
      });
      kaarten.push(k); veld.appendChild(b);
    });
  }

  function puzzelVolgorde(veld, uitleg, klaar, levend) {
    var kleuren = ['amber', 'groen', 'rood', 'blauw'], knoppen = [], reeks = [], bij = 0, bezig = true;
    veld.className = 'lr-puzzel lr-puzzel--tap';
    function flits(i, duur) {
      knoppen[i].classList.add('is-aan'); toon('sine', 330 + i * 110, 330 + i * 110, 0.2, 0.07);
      setTimeout(function () { knoppen[i].classList.remove('is-aan'); }, duur);
    }
    function toonReeks() {
      bezig = true; bij = 0; reeks = [];
      for (var n = 0; n < 4; n++) { reeks.push(Math.floor(Math.random() * 4)); }
      uitleg.textContent = 'Kijk goed: de tappen lichten op in een volgorde.';
      reeks.forEach(function (r, n) { setTimeout(function () { if (levend()) { flits(r, 380); } }, 600 + n * 620); });
      setTimeout(function () { if (levend()) { bezig = false; uitleg.textContent = 'Tik nu de tappen in dezelfde volgorde aan.'; } }, 600 + 4 * 620);
    }
    kleuren.forEach(function (k, i) {
      var b = el('button', 'lr-tap lr-tap--' + k, ''); b.type = 'button'; b.setAttribute('aria-label', 'Tap ' + (i + 1));
      b.addEventListener('click', function () {
        if (bezig) { return; }
        flits(i, 180);
        if (reeks[bij] !== i) { geluid('fout'); bezig = true; uitleg.textContent = 'Net niet. Kijk nog een keer.'; setTimeout(function () { if (levend()) { toonReeks(); } }, 900); return; }
        bij++;
        if (bij === reeks.length) { bezig = true; setTimeout(klaar, 350); }
      });
      knoppen.push(b); veld.appendChild(b);
    });
    toonReeks();
  }

  /* ---------- de labelautomaat ----------
     Twee schuiven: de hoek en de druk. Het etiket laat eerlijk zien wat er
     mis is; het schermpje van de automaat liegt. Na elke poging verzet de
     automaat stiekem zijn eigen afstelling. Hoe meer Tralala je op hebt,
     hoe minder hij kan verzetten en hoe meer je ernaast mag zitten. */

  var LABEL_DOEL = 5;
  var LABEL_LEUGEN = ['Ik sta perfect afgesteld. Het ligt aan de fles.', 'Bijna! Draai de hoek nog een tikje naar links.', 'Bijna! Draai de hoek nog een tikje naar rechts.',
    'Ik zou de druk iets hoger zetten. Vertrouw me maar.', 'Ik zou de druk iets lager zetten. Vertrouw me maar.', 'De hoogte, daar zit het hem in. Draai daar nog eens aan.',
    'Dat lag aan jou. Probeer het nog eens, ik help je wel.', 'Zo goed als recht! Nog een klein tikje aan alle drie.', 'Niets aan de hand. Gewoon blijven draaien.',
    'Jij bent de beste labelaar die ik ooit had. Nog eentje.'];
  var LABEL_GOED = ['Die was recht. Vast toeval. Draai nog eens ergens aan, dan weten we het zeker.', 'Netjes. Maar het kan nog rechter. Probeer de druk eens.',
    'Zie je wel, perfect afgesteld. Kom, nog een tikje draaien.'];
  function heel(a, b) { return a + Math.floor(Math.random() * (b - a + 1)); }
  function labelSpel(d) {
    if (!S.label) {
      /* Iemand heeft er dronken aan gezeten: alle drie de knoppen staan ver van waar ze moeten staan. */
      var scheef = function (doel) { var k = doel + (Math.random() < 0.5 ? -1 : 1) * heel(4, 7); return (k < -8 || k > 8) ? doel - (k - doel) : k; };
      S.label = { goed: 0, a: heel(-4, 4), b: heel(-4, 4), c: heel(-4, 4), mis: 0, boos: false, laatst: null };
      S.label.ka = scheef(S.label.a); S.label.kb = scheef(S.label.b); S.label.kc = scheef(S.label.c);
      S.label.laatst = { da: S.label.ka - S.label.a, db: S.label.kb - S.label.b, dc: S.label.kc - S.label.c, goed: false };
    }
    var L = S.label;
    stand = 'puzzel'; verlaatMuis(); ui.touch.classList.add('u-weg'); vuur = false; toets = {};
    var doek = document.createElement('canvas'); doek.width = 260; doek.height = 250; doek.className = 'lr-label__doek';
    var scherm1 = el('p', 'lr-label__lcd', L.goed || L.mis ? 'Daar ben je weer. Ik sta nog steeds perfect afgesteld.' : 'Welkom. Ik sta perfect afgesteld. Dat scheve etiket daar komt door de vorige.');
    var uitslag = el('p', 'lr-tekst lr-label__uitslag', L.goed || L.mis ? 'Zet de hoek, de druk en de hoogte goed en plak een etiket.' : 'De knoppen staan alsof iemand er dronken aan heeft gezeten. Zet ze goed en plak een etiket.');
    var stand1 = el('p', 'lr-merk', '');
    function schuif(naam, waarde, links, rechts) {
      var s = el('input', 'lr-schuif'); s.type = 'range'; s.min = '-8'; s.max = '8'; s.step = '1'; s.value = String(waarde); s.setAttribute('aria-label', naam);
      return { s: s, rij: el('label', 'lr-label', naam, el('span', 'lr-label__rij', null, el('i', '', links), s, el('i', '', rechts))) };
    }
    var hoek = schuif('Hoek (stelknop)', L.ka, '↺', '↻'), druk = schuif('Druk (aandrukrol)', L.kb, 'zacht', 'hard'), hoogte = schuif('Hoogte (geleider)', L.kc, 'laag', 'hoog');
    function teken() {
      var g = doek.getContext('2d'), r = L.laatst, i;
      g.clearRect(0, 0, 260, 250);
      var gl = g.createLinearGradient(50, 0, 210, 0); gl.addColorStop(0, '#2a1707'); gl.addColorStop(0.3, '#9a5c26'); gl.addColorStop(0.6, '#5c3411'); gl.addColorStop(1, '#1f1004');
      g.fillStyle = gl; g.beginPath(); g.moveTo(50, 250); g.lineTo(50, 96); g.quadraticCurveTo(50, 56, 104, 42); g.lineTo(104, 8); g.lineTo(156, 8); g.lineTo(156, 42); g.quadraticCurveTo(210, 56, 210, 96); g.lineTo(210, 250); g.closePath(); g.fill();
      g.fillStyle = '#d8b040'; g.fillRect(104, 0, 52, 10);
      g.fillStyle = 'rgba(255,255,255,.28)'; g.fillRect(62, 90, 10, 150);
      if (!r) { g.fillStyle = 'rgba(255,255,255,.5)'; g.font = 'bold 15px sans-serif'; g.textAlign = 'center'; g.fillText('nog kaal', 130, 170); return; }
      g.save(); g.beginPath(); g.rect(50, 60, 160, 190); g.clip();
      g.translate(130, 160 - (r.goed ? 0 : (r.dc || 0) * 5)); g.rotate(r.da * (r.goed ? 0.012 : 0.07));
      g.fillStyle = '#f0b21c'; g.fillRect(-78, -58, 156, 116);
      g.fillStyle = '#fffdf4';
      [[-68, -14, 7], [48, -36, 5], [70, -50, 4], [71, -2, 8], [-70, 20, 6], [-52, -26, 3], [26, 55, 3.5], [73, 40, 5]].forEach(function (q) { g.beginPath(); g.arc(q[0], q[1], q[2], 0, 7); g.fill(); });
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.font = '900 10px sans-serif'; g.fillText('JELSTER', 0, -48); g.fillText('B1ER', 0, -38);
      /* linksboven het witte rondje met de bierstijl */
      g.beginPath(); g.arc(-60, -42, 11, 0, 7); g.fill();
      g.fillStyle = '#f0b21c'; g.font = '900 4.5px sans-serif'; g.fillText('PARTY', -60, -44); g.fillText('BLOND', -60, -39);
      g.fillStyle = '#fffdf4';
      g.font = '900 25px sans-serif'; g.fillText('FIZZY', 0, -14); g.fillText('FEESSIE', 0, 9);
      g.font = '900 5.6px sans-serif'; g.fillText('HET LEVEN IS EEN', -8, 30); g.fillText('FEESSIE MAAR JE MOET', -8, 37); g.fillText('ZELF HET FLESSIE', -8, 44); g.fillText('OPEN TREKKEN', -8, 51);
      g.fillRect(40, 26, 1, 28);
      g.textAlign = 'left'; g.font = '900 5px sans-serif'; g.fillText('ALC.', 44, 30); g.fillText('7.4%', 44, 37); g.fillText('VOL.', 44, 44); g.fillText('IBU 22', 44, 51);
      g.textAlign = 'center';
      if (!r.goed && r.db < 0) {          /* te weinig druk: bubbels */
        for (i = 0; i < Math.min(9, -r.db + 1); i++) {
          var bx = -44 + (i * 37) % 90, by = -34 + (i * 53) % 70, br = 6 + (i * 7) % 6;
          var bg = g.createRadialGradient(bx - 2, by - 2, 1, bx, by, br); bg.addColorStop(0, 'rgba(255,240,190,.95)'); bg.addColorStop(0.7, 'rgba(200,140,20,.75)'); bg.addColorStop(1, 'rgba(110,70,10,.8)');
          g.fillStyle = bg; g.beginPath(); g.arc(bx, by, br, 0, 7); g.fill();
        }
      }
      if (!r.goed && r.db > 0) {          /* te veel druk: kreukels */
        g.strokeStyle = 'rgba(90,50,10,.6)'; g.lineWidth = 2;
        for (i = 0; i < Math.min(8, r.db + 1); i++) { var kx = -50 + (i * 29) % 100; g.beginPath(); g.moveTo(kx, -44); g.lineTo(kx + 8, -10); g.lineTo(kx - 6, 18); g.lineTo(kx + 5, 44); g.stroke(); }
      }
      g.restore();
    }
    function bij() {
      var t = Math.min(5, S.tralala);
      stand1.textContent = 'Rechte etiketten: ' + L.goed + ' van ' + LABEL_DOEL + ' · Tralala op: ' + S.tralala;
      paneel.className = 'lr-label' + (t ? ' lr-dronk' + t : '');
    }
    function stop() { L.ka = Number(hoek.s.value); L.kb = Number(druk.s.value); L.kc = Number(hoogte.s.value); speel(); }
    var plak = knop('Plak een etiket', function () {
      var t = Math.min(5, S.tralala), da = Number(hoek.s.value) - L.a, db = Number(druk.s.value) - L.b, dc = Number(hoogte.s.value) - L.c;
      var goed = Math.abs(da) <= t && Math.abs(db) <= t && Math.abs(dc) <= t;
      L.laatst = { da: da, db: db, dc: dc, goed: goed }; teken();
      if (goed) {
        L.goed++; L.mis = 0; geluid('goed');
        uitslag.textContent = 'Recht en zonder bubbels. Die kan de doos in.';
        scherm1.textContent = kies(LABEL_GOED);
      } else {
        L.mis++; geluid('fout');
        var wat = [];
        if (Math.abs(da) > t) { wat.push(da < 0 ? 'hangt naar links' : 'hangt naar rechts'); }
        if (Math.abs(db) > t) { wat.push(db < 0 ? 'zit vol bubbels' : 'is gekreukeld'); }
        if (Math.abs(dc) > t) { wat.push(dc < 0 ? 'zit te laag' : 'zit te hoog'); }
        uitslag.textContent = 'Het etiket ' + wat.join(', ') + '.' + (S.tralala === 0 && L.mis >= 3 ? ' Een F1RSTIE roept: "Neem eerst een Tralala!"' : '');
        scherm1.textContent = kies(LABEL_LEUGEN);
      }
      /* de automaat verzet zich, stiekem: minder naarmate je meer Tralala op hebt */
      var v = Math.max(0, 3 - t);
      L.a = klem(L.a + heel(-v, v), -7, 7); L.b = klem(L.b + heel(-v, v), -7, 7); L.c = klem(L.c + heel(-v, v), -7, 7);
      bij();
      if (L.goed >= LABEL_DOEL) {
        plak.disabled = true;
        scherm1.textContent = 'Vijf rechte etiketten. Dat was NIET de bedoeling.'; scherm1.classList.add('is-boos');
        setTimeout(function () { if (stand === 'puzzel' && S.label === L) { L.boos = true; stop(); labelBoos(d); } }, 1600);
      }
    }, 'lr-knop--hoofd');
    var paneel = el('div', 'lr-label', null, scherm1, doek, uitslag, hoek.rij, druk.rij, hoogte.rij);
    scherm('lr-scherm--label', el('h2', 'lr-kop', 'De labelaar'), stand1, paneel, el('div', 'lr-rij', null, plak, knop('Later', stop, 'lr-knop--stil')));
    teken(); bij();
  }
  /* De automaat laat zijn masker vallen: nu is het een vijand die etiketten spuugt. */
  function labelBoos(d) {
    d.weg = true;
    var e = maakVijand('a', d.x, d.z); e.wakker = true;
    S.vijanden.push(e); S.totaal++;
    geluid('baas'); S.rood = 0.5;
    meld('De labelaar laat zijn masker vallen!', 4);
  }

  /* ---------- besturing ---------- */

  function gamepad() {
    var lijst = navigator.getGamepads ? navigator.getGamepads() : [];
    for (var i = 0; i < lijst.length; i++) {
      var g = lijst[i];
      if (!g || !g.connected || g.axes.length < 4) { continue; }
      var dood = function (v) { return Math.abs(v) < 0.18 ? 0 : v; };
      var kn = function (n) { return !!(g.buttons[n] && g.buttons[n].pressed); };
      var uit = { mx: dood(g.axes[0]), my: dood(g.axes[1]), kx: dood(g.axes[2]), ky: dood(g.axes[3]), vuur: kn(7) || kn(0), traag: kn(6) };
      if (stand === 'spel') {
        if (kn(2) && !padVorig.g) { gebruik(); }
        if (kn(5) && !padVorig.w) { volgendWapen(1); }
        if (kn(9) && !padVorig.p) { schermPauze(); }
      }
      padVorig = { g: kn(2), w: kn(5), p: kn(9) };
      return uit;
    }
    return null;
  }

  function bindBesturing() {
    window.addEventListener('keydown', function (e) {
      if (stand !== 'spel') { return; }
      toets[e.code] = true;
      if (e.code === 'KeyE' || e.code === 'Enter') { gebruik(); }
      if (e.code === 'Escape' || e.code === 'KeyP') { schermPauze(); }
      if (/^Digit[1-4]$/.test(e.code)) { wissel(parseInt(e.code.slice(5), 10)); }
      if (e.code === 'KeyQ') { volgendWapen(1); }
      if (e.code === 'Space' || e.code.indexOf('Arrow') === 0) { e.preventDefault(); }
    });
    window.addEventListener('keyup', function (e) { toets[e.code] = false; });
    window.addEventListener('blur', function () { toets = {}; vuur = false; if (stand === 'spel') { schermPauze(); } });
    document.addEventListener('visibilitychange', function () {
      if (document.hidden && stand === 'spel') { schermPauze(); }
      try { if (ac) { if (document.hidden) { ac.suspend(); } else { ac.resume(); } } } catch (e) { /* niets */ }
    });
    document.addEventListener('pointerlockchange', function () {
      if (document.pointerLockElement && stand !== 'spel') { verlaatMuis(); }
      if (!document.pointerLockElement && stand === 'spel' && !touch) { schermPauze(); }
    });
    document.addEventListener('mousemove', function (e) {
      if (stand === 'spel' && document.pointerLockElement === ui.canvas) { muis.dx += e.movementX || 0; muis.dy += e.movementY || 0; }
    });
    ui.canvas.addEventListener('mousedown', function (e) {
      if (stand !== 'spel' || touch) { return; }
      if (document.pointerLockElement !== ui.canvas) { vangMuis(); }
      if (e.button === 0) { vuur = true; }
      if (e.button === 2) { gebruik(); }
    });
    window.addEventListener('mouseup', function (e) { if (e.button === 0) { vuur = false; } });
    window.addEventListener('wheel', function (e) { if (stand === 'spel') { volgendWapen(e.deltaY > 0 ? 1 : -1); } }, { passive: true });
    window.addEventListener('touchstart', function () {
      if (!touch) { touch = true; document.body.classList.add('lr-is-touch'); if (stand === 'spel') { ui.touch.classList.remove('u-weg'); } }
    }, { passive: true });

    /* duimstok links */
    var zone = ui.stok, dop = ui.stokDop;
    zone.addEventListener('pointerdown', function (e) {
      stok.id = e.pointerId; stok.bx = e.clientX; stok.by = e.clientY; stok.x = 0; stok.y = 0;
      try { zone.setPointerCapture(e.pointerId); } catch (err) { /* niets */ }
      dop.style.left = e.clientX + 'px'; dop.style.top = e.clientY + 'px'; dop.classList.add('is-aan');
      e.preventDefault();
    });
    zone.addEventListener('pointermove', function (e) {
      if (e.pointerId !== stok.id) { return; }
      var R = 52;
      stok.x = klem((e.clientX - stok.bx) / R, -1, 1); stok.y = klem((e.clientY - stok.by) / R, -1, 1);
      dop.style.transform = 'translate(' + (stok.x * R - 30) + 'px,' + (stok.y * R - 30) + 'px)';
    });
    var los = function (e) { if (e.pointerId === stok.id) { stok.id = null; stok.x = 0; stok.y = 0; dop.classList.remove('is-aan'); dop.style.transform = ''; } };
    zone.addEventListener('pointerup', los); zone.addEventListener('pointercancel', los);

    /* kijken rechts */
    var kz = ui.kijk;
    kz.addEventListener('pointerdown', function (e) { kijk.id = e.pointerId; kijk.x = e.clientX; kijk.y = e.clientY; try { kz.setPointerCapture(e.pointerId); } catch (err) { /* niets */ } e.preventDefault(); });
    kz.addEventListener('pointermove', function (e) {
      if (e.pointerId !== kijk.id) { return; }
      muis.dx += (e.clientX - kijk.x) * 2.6; muis.dy += (e.clientY - kijk.y) * 2.6; kijk.x = e.clientX; kijk.y = e.clientY;
    });
    var kLos = function (e) { if (e.pointerId === kijk.id) { kijk.id = null; } };
    kz.addEventListener('pointerup', kLos); kz.addEventListener('pointercancel', kLos);

    function houd(knopEl, aan, uit) {
      knopEl.addEventListener('pointerdown', function (e) { e.preventDefault(); aan(); });
      if (uit) { knopEl.addEventListener('pointerup', uit); knopEl.addEventListener('pointercancel', uit); knopEl.addEventListener('pointerleave', uit); }
    }
    houd(ui.vuur, function () { vuur = true; }, function () { vuur = false; });
    houd(ui.gebruik, function () { if (stand === 'spel') { gebruik(); } });
    houd(ui.wissel, function () { if (stand === 'spel') { volgendWapen(1); } });
    houd(ui.traagKnop, function () { traagAan = !traagAan; });
    ui.pauze.addEventListener('click', schermPauze);
  }

  /* ---------- starten ---------- */

  function init() {
    ui = {
      canvas: $('lr-beeld'), scherm: $('lr-scherm'), hud: $('lr-hud'), touch: $('lr-touch'), hand: $('lr-hand'),
      levenVul: $('lr-leven-vul'), levenTxt: $('lr-leven-txt'), tijdVul: $('lr-tijd-vul'), wapen: $('lr-wapen'), melding: $('lr-melding'),
      rood: $('lr-rood'), traag: $('lr-traag'), baas: $('lr-baas'), baasVul: $('lr-baas-vul'), pauze: $('lr-pauze'),
      stok: $('lr-stok'), stokDop: $('lr-stok-dop'), kijk: $('lr-kijk'), vuur: $('lr-vuur'), gebruik: $('lr-gebruik'), wissel: $('lr-wissel'), traagKnop: $('lr-traagknop')
    };
    lees();
    if (!motor.start(ui.canvas)) {
      scherm('', el('h2', 'lr-kop', 'Dit apparaat kan het spel niet tonen'),
        el('p', 'lr-tekst', 'Laatste Ronde heeft 3D-beeld (WebGL) nodig en dat staat hier uit of ontbreekt. Probeer een andere browser of een ander apparaat.'),
        el('a', 'lr-link', '← Alle spelletjes'));
      ui.scherm.querySelector('a').href = '../';
      return;
    }
    bindBesturing();
    schermMenu();
    window.requestAnimationFrame(lus);
  }

  var meter = null;
  function niveau() {
    if (!muziek.uit) { return null; }
    if (!meter) { meter = ac.createAnalyser(); meter.fftSize = 2048; muziek.uit.connect(meter); }
    var d = new Float32Array(2048), piek = 0, som = 0; meter.getFloatTimeDomainData(d);
    for (var i = 0; i < d.length; i++) { piek = Math.max(piek, Math.abs(d[i])); som += d[i] * d[i]; }
    return [piek, Math.sqrt(som / d.length)];
  }
  LR.proef = { niveau: niveau, zetMuziek: function (n) { opslag.muziek = true; muziekZet(n); }, muziek: function () { return { spoor: muziek.spoor, tel: muziek.tel, aan: !!muziek.klok, ac: ac ? ac.state : 'geen' }; }, staat: function () { return S; }, stand: function () { return stand; }, begin: function (n) { S = laadLevel(n); S.waas = 0; handNu = ''; rangStart(n); speel(); }, klaar: levelKlaar, opslag: function () { return opslag; } };

  if (document.readyState === 'loading') { document.addEventListener('DOMContentLoaded', init); } else { init(); }
}());
