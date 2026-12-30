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
  var opslag = { lvl: 0, truien: ['jelster'], trui: 'jelster', gevoel: 1, geluid: true };
  var stand = 'menu';          // menu | verhaal | spel | pauze | puzzel | einde | dood
  var S = null;                // de toestand van het level
  var toets = {}, muis = { dx: 0, dy: 0 }, vuur = false, traagAan = false;
  var stok = { id: null, x: 0, y: 0, bx: 0, by: 0 }, kijk = { id: null, x: 0, y: 0 };
  var touch = false, vorige = 0, handNu = '', ac = null, padVorig = {};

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

  function toon(soort, a, b, duur, vol) {
    if (!opslag.geluid) { return; }
    try {
      ac = ac || new (window.AudioContext || window.webkitAudioContext)();
      if (ac.state === 'suspended') { ac.resume(); }
      var o = ac.createOscillator(), g = ac.createGain(), nu = ac.currentTime;
      o.type = soort; o.frequency.setValueAtTime(a, nu); o.frequency.exponentialRampToValueAtTime(Math.max(20, b), nu + duur);
      g.gain.setValueAtTime(vol || 0.08, nu); g.gain.exponentialRampToValueAtTime(0.0008, nu + duur);
      o.connect(g); g.connect(ac.destination); o.start(nu); o.stop(nu + duur + 0.02);
    } catch (e) { /* geen geluid */ }
  }
  var GELUID = {
    slag: function () { toon('triangle', 220, 70, 0.12, 0.12); },
    schot: function () { toon('square', 900, 260, 0.08, 0.05); },
    wolk: function () { toon('sawtooth', 160, 40, 0.4, 0.09); },
    raak: function () { toon('square', 320, 120, 0.07, 0.05); },
    pak: function () { toon('sine', 520, 1040, 0.16, 0.09); },
    au: function () { toon('sawtooth', 180, 60, 0.22, 0.1); },
    dood: function () { toon('triangle', 400, 50, 0.35, 0.09); },
    deur: function () { toon('sine', 90, 60, 0.3, 0.06); },
    klaar: function () { toon('sine', 523, 523, 0.12); setTimeout(function () { toon('sine', 659, 659, 0.12); }, 120); setTimeout(function () { toon('sine', 784, 1568, 0.3); }, 240); }
  };
  function geluid(n) { if (GELUID[n]) { GELUID[n](); } }

  /* ---------- level inlezen ---------- */

  function laadLevel(n, demo) {
    var lv = LR.LEVELS[n], H = lv.kaart.length, W = lv.kaart[0].length, x, z;
    var s = {
      n: n, lv: lv, W: W, H: H, G: [], deuren: [], deurOp: {}, vijanden: [], dingen: [], lampen: [], schoten: [], stof: [],
      kist: null, flow: new Int16Array(W * H), flowT: 0, tijd: 0, doden: 0, totaal: 0, geheim: false, kistKlaar: false,
      baasDood: false, baas: null, melding: '', meldT: 0, rood: 0, waas: 0, traag: false, demo: !!demo,
      p: { x: 1.5, z: 1.5, hoek: lv.kijk || 0, helling: 0, hp: 100, tijd: 50, wapen: 1, heeft: [1], kurken: 0, co2: 0, rust: 0, zwaai: 0, stap: 0, duwX: 0, duwZ: 0 }
    };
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
        else if (c === 'O') { vak = 'O'; s.dingen.push({ soort: 'vat', x: x + 0.5, z: z + 0.5 }); }
        else if (c === 'L') { s.lampen.push({ x: x + 0.5, z: z + 0.5 }); }
        else if (c === 'M') { s.kist = { x: x + 0.5, z: z + 0.5 }; }
        else if (c === 'P') { s.p.x = x + 0.5; s.p.z = z + 0.5; }
        else if (LR.VIJANDEN[c]) { s.vijanden.push(maakVijand(c, x + 0.5, z + 0.5)); }
        else if ('bhtco234'.indexOf(c) >= 0) {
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
    for (var w = 2; w <= Math.min(4, n + 1); w++) { s.p.heeft.push(w); }
    if (s.p.heeft.indexOf(2) >= 0) { s.p.kurken = 24; s.p.wapen = 2; }
    if (s.p.heeft.indexOf(4) >= 0) { s.p.co2 = 6; }
    motor.laad(lv);
    return s;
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
  function blokZicht(cx, cz) {
    var c = S.G[cz] && S.G[cz][cx];
    if (c === '.' || c === 'O') { return false; }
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
      geluid('dood');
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
    } else { geluid(raak ? 'slag' : 'schot'); }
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
        if (!d.doel) { d.doel = 1; S.geheim = true; geluid('deur'); meld('Een geheime kamer!', 3); }
        return;
      }
      if (c === 'X') {
        if (S.lv.baas && !S.baasDood) { meld('Op slot. Eerst moet de Hoofdkraan dicht.', 3); return; }
        puzzel('Het slot van de uitgang', levelKlaar);
        return;
      }
    }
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
    return '';
  }

  function pak(d) {
    var p = S.p, b = LR.BIEREN[d.soort];
    if (d.soort === 'b') { if (p.hp >= 100) { return false; } p.hp = Math.min(100, p.hp + 20); }
    else if (d.soort === 'h') { if (p.hp >= 150) { return false; } p.hp = Math.min(150, p.hp + 50); }
    else if (d.soort === 't') { if (p.tijd >= 100) { return false; } p.tijd = 100; }
    else if (d.soort === 'c') { p.kurken += 15; meld('+15 kroonkurken'); }
    else if (d.soort === 'o') { p.co2 += 5; meld('+5 CO2'); }
    else {
      var w = parseInt(d.soort, 10);
      if (p.heeft.indexOf(w) < 0) { p.heeft.push(w); }
      if (w === 2) { p.kurken += 24; }
      if (w === 4) { p.co2 += 8; }
      p.wapen = w; meld('Gevonden: ' + LR.WAPENS[w - 1].naam, 3);
    }
    if (b) { meld(d.naam + ': ' + b.tekst, 2.6); }
    geluid('pak');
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
    if (len > 0.1) { p.stap += dt * 9 * Math.min(1, len); }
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
    if (!e.wakker) { if ((ziet && d < 11) || d < 2.2) { e.wakker = true; } else { return; } }
    var naar = Math.atan2(dz, dx);

    if (t.gedrag === 'bijt') {
      if (d < t.r + 0.5) { if (e.klok <= 0) { e.klok = t.tempo; raakSpeler(t.schade, e.x, e.z, 1.5); } }
      else if (ziet) {
        var zwier = e.soort === 'v' ? Math.sin(e.fase * 3) * 0.6 : 0;
        stapNaar(e, p.x + Math.cos(naar + 1.57) * zwier, p.z + Math.sin(naar + 1.57) * zwier, t.snel, dt);
      } else { volgFlow(e, t.snel, dt); }
    } else if (t.gedrag === 'toren') {
      if (ziet && d < 11 && e.klok <= 0) { e.klok = t.tempo; schiet(e.x, e.z, naar, 6, t.schade, false, 'blob', 0.2); }
    } else if (t.gedrag === 'schutter') {
      if (ziet) {
        if (d > 4.6) { stapNaar(e, p.x, p.z, t.snel, dt); } else if (d < 2.8) { stapNaar(e, e.x - dx, e.z - dz, t.snel, dt); }
        if (e.klok <= 0) { e.klok = t.tempo; schiet(e.x, e.z, naar - 0.08, 6.5, t.schade, false, 'blob', 0.2); schiet(e.x, e.z, naar + 0.08, 6.5, t.schade, false, 'blob', 0.2); }
      } else { volgFlow(e, t.snel, dt); }
    } else if (t.gedrag === 'rol') {
      e.tt -= dt;
      if (e.toestand === 'loop') {
        if (ziet && d < 9 && e.klok <= 0) { e.toestand = 'laad'; e.tt = 0.55; }
        else if (ziet) { stapNaar(e, p.x, p.z, t.snel, dt); e.rol += dt * 2; } else { volgFlow(e, t.snel, dt); e.rol += dt * 2; }
      } else if (e.toestand === 'laad') {
        if (e.tt <= 0) { e.toestand = 'rol'; e.tt = 1.8; e.dx = dx / (d || 1); e.dz = dz / (d || 1); }
      } else if (e.toestand === 'rol') {
        var bots = schuif(e, e.dx * 6.5 * dt, e.dz * 6.5 * dt, t.r);
        e.rol += dt * 14;
        if (d < t.r + 0.4) { raakSpeler(t.schade, e.x, e.z, 7); bots = true; }
        if (bots || e.tt <= 0) { e.toestand = 'duizel'; e.tt = 1.1; e.klok = t.tempo; if (bots) { spat(e.x, 0.3, e.z, [1.4, 1.4, 1.5], 6, 1.5); } }
      } else if (e.tt <= 0) { e.toestand = 'loop'; }
    } else if (t.gedrag === 'baas') {
      var fel = e.hp < t.hp / 2;
      if (d > 3) { if (ziet) { stapNaar(e, p.x, p.z, t.snel * (fel ? 1.8 : 1), dt); } else { volgFlow(e, t.snel, dt); } }
      if (d < t.r + 0.6 && e.klok <= 0.9) { e.klok = 1.2; raakSpeler(18, e.x, e.z, 6); }
      else if (ziet && e.klok <= 0) {
        e.klok = fel ? 1.15 : t.tempo;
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
      if (s.leven <= 0 || dicht(Math.floor(s.x), Math.floor(s.z))) { s.weg = true; spat(s.x, s.y, s.z, s.speler ? [1.5, 1.2, 0.4] : [1.6, 1.1, 0.3], 5, 1); continue; }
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
      if (ding.soort !== 'vat' && Math.abs(ding.x - p.x) < 0.5 && Math.abs(ding.z - p.z) < 0.5 && pak(ding)) { ding.weg = true; }
    }
    S.dingen = S.dingen.filter(function (v) { return !v.weg; });

    S.rood = Math.max(0, S.rood - dt * 1.4);
    S.meldT -= dt;
  }

  /* ---------- tekenen ---------- */

  function verzamel() {
    var uit = [], i, L, wit = [1.7, 1.6, 1.3];
    for (i = 0; i < S.lampen.length; i++) { uit.push({ x: S.lampen[i].x, y: 0.75, z: S.lampen[i].z, w: 0.5, h: 0.5, beeld: 'lamp', kleur: wit, gloed: true }); }
    for (i = 0; i < S.dingen.length; i++) {
      var d = S.dingen[i]; L = motor.licht(d.x, d.z);
      if (d.soort === 'vat') { uit.push({ x: d.x, y: 0.4, z: d.z, w: 0.8, h: 0.8, beeld: 'vat', kleur: L }); continue; }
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
      cam = { x: p.x, y: 0.5 + Math.abs(Math.sin(p.stap)) * 0.018, z: p.z, hoek: p.hoek, helling: p.helling };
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
    lijst.appendChild(knop('Kleedkamer', function () { schermKleedkamer(schermMenu); }));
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
    return (hoe.indexOf('einde') === 0 ? 'Speel hoofdstuk ' : 'Vind het geheim van hoofdstuk ') + hoe.slice(-1) + (hoe.indexOf('einde') === 0 ? ' uit' : '');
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

  function schermVerhaal(platen, kop, dan) {
    var i = 0;
    stand = 'verhaal'; hud(false); verlaatMuis();
    function plaat() {
      var p = platen[i];
      var beeld = el('div', 'lr-plaat__beeld', null, LR.kunst.beeld(p.beeld));
      scherm('lr-scherm--verhaal',
        el('p', 'lr-merk', kop),
        el('div', 'lr-plaat', null, beeld, el('p', 'lr-plaat__tekst', p.tekst)),
        el('div', 'lr-rij lr-rij--naast', null,
          knop(i < platen.length - 1 ? 'Verder' : 'Aan de slag', function () { i++; if (i < platen.length) { plaat(); } else { dan(); } }, 'lr-knop--hoofd'),
          i < platen.length - 1 ? knop('Overslaan', dan, 'lr-knop--stil') : null));
    }
    plaat();
  }

  function begin(n) {
    if (touch) { try { var r = document.documentElement.requestFullscreen && document.documentElement.requestFullscreen(); if (r && r.catch) { r.catch(function () {}); } } catch (e) { /* hoeft niet */ } }
    var lv = LR.LEVELS[n];
    S = laadLevel(n, true);
    schermVerhaal(lv.verhaal, 'Hoofdstuk ' + (n + 1) + ' · ' + lv.naam, function () { S = laadLevel(n); S.waas = 0; handNu = ''; speel(); meld(lv.naam, 3); });
  }

  function schermPauze() {
    if (stand !== 'spel') { return; }
    stand = 'pauze'; verlaatMuis(); ui.touch.classList.add('u-weg');
    var schuifje = el('input', 'lr-schuif'); schuifje.type = 'range'; schuifje.min = '0.3'; schuifje.max = '3'; schuifje.step = '0.1'; schuifje.value = String(opslag.gevoel);
    schuifje.setAttribute('aria-label', 'Kijkgevoeligheid');
    schuifje.addEventListener('input', function () { opslag.gevoel = Number(schuifje.value); bewaar(); });
    var g = knop('Geluid: ' + (opslag.geluid ? 'aan' : 'uit'), function () { opslag.geluid = !opslag.geluid; bewaar(); g.textContent = 'Geluid: ' + (opslag.geluid ? 'aan' : 'uit'); });
    function terug() { stand = 'spel'; schermPauze(); }
    scherm('', el('h2', 'lr-kop', 'Pauze'),
      el('div', 'lr-rij', null,
        knop('Verder spelen', speel, 'lr-knop--hoofd'),
        knop('Uitleg', function () { schermUitleg(terug); }),
        knop('Kleedkamer', function () { schermKleedkamer(terug); }),
        g,
        el('label', 'lr-label', 'Kijkgevoeligheid', schuifje),
        knop('Stoppen', schermMenu, 'lr-knop--stil')));
  }

  function schermDood() {
    hud(false);
    scherm('lr-scherm--rood', el('h2', 'lr-kop', 'Uitgeteld'),
      el('p', 'lr-tekst', 'Het bier won deze ronde. Jij geeft de volgende.'),
      el('div', 'lr-rij', null,
        knop('Opnieuw proberen', function () { var n = S.n; S = laadLevel(n); S.waas = 0; handNu = ''; speel(); }, 'lr-knop--hoofd'),
        knop('Naar het menu', schermMenu, 'lr-knop--stil')));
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
    scherm('', el('p', 'lr-merk', 'Hoofdstuk ' + (n + 1) + ' voltooid'), el('h2', 'lr-kop', LR.LEVELS[n].naam), tabel,
      nieuw ? el('div', 'lr-nieuw', null, LR.kunst.pop(nieuw), el('p', '', 'Nieuwe trui: "' + nieuw.tekst + '"')) : null,
      el('div', 'lr-rij', null, knop(laatste ? 'Het slot' : 'Volgend hoofdstuk', door, 'lr-knop--hoofd'), knop('Naar het menu', schermMenu, 'lr-knop--stil')));
  }

  function schermAftiteling() {
    scherm('lr-scherm--menu', el('p', 'lr-merk', 'Jelster Games'), el('h1', 'lr-titel', 'Einde'),
      el('p', 'lr-onder', 'De tap is dicht. Je hebt ' + opslag.truien.length + ' van de ' + LR.TRUIEN.length + ' truien. In elk hoofdstuk zit een geheime kamer.'),
      el('div', 'lr-rij', null, knop('Naar het menu', schermMenu, 'lr-knop--hoofd')));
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
        k.om = true; b.textContent = naam; b.classList.add('is-om'); open.push(k); geluid('raak');
        if (open.length < 2) { return; }
        if (open[0].naam === open[1].naam) {
          open[0].b.classList.add('is-goed'); open[1].b.classList.add('is-goed'); open = []; goed++;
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
        if (reeks[bij] !== i) { bezig = true; uitleg.textContent = 'Net niet. Kijk nog een keer.'; setTimeout(function () { if (levend()) { toonReeks(); } }, 900); return; }
        bij++;
        if (bij === reeks.length) { bezig = true; setTimeout(klaar, 350); }
      });
      knoppen.push(b); veld.appendChild(b);
    });
    toonReeks();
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
    document.addEventListener('visibilitychange', function () { if (document.hidden && stand === 'spel') { schermPauze(); } });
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

  LR.proef = { staat: function () { return S; }, stand: function () { return stand; }, begin: function (n) { S = laadLevel(n); S.waas = 0; handNu = ''; speel(); }, klaar: levelKlaar, opslag: function () { return opslag; } };

  if (document.readyState === 'loading') { document.addEventListener('DOMContentLoaded', init); } else { init(); }
}());
