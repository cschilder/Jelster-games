/* Laatste Ronde - alle plaatjes.
 *
 * Er zijn geen afbeeldingsbestanden: elke muur, vijand en fles wordt hier bij
 * het starten getekend. Dat houdt het spel klein en overal scherp.
 * LR.kunst.muur(naam), .vlak(naam), .beeld(naam) geven een canvas terug.
 */
(function () {
  'use strict';
  var LR = window.LR = window.LR || {};
  var cache = {};
  var TAU = Math.PI * 2;

  function rng(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* Hoe scherp er getekend wordt. Alles is ontworpen op 256 punten en wordt
     vergroot getekend: muren en vloeren 4x op grote schermen (1024 punten),
     2x op telefoons; figuren en voorwerpen 2x (512 punten). */
  var GROOT = Math.max(window.screen.width, window.screen.height) * (window.devicePixelRatio || 1) >= 1800 && !(navigator.maxTouchPoints > 1 && Math.min(window.screen.width, window.screen.height) < 700);
  var K_VLAK = GROOT ? 4 : 2, K_BEELD = 2;

  function mk(size, draw, k) {
    var c = document.createElement('canvas');
    k = k || 1;
    c.width = c.height = size * k;
    var g = c.getContext('2d');
    g.scale(k, k);
    draw(g, size);
    g.setTransform(1, 0, 0, 1, 0, 0);
    return c;
  }

  /* Materiaal: fijne korrel per beeldpunt en zachte vlekken, zodat een vlak
     niet egaal van kleur is. Bij muren ook wat schaduw langs vloer en plafond.
     De vlekken herhalen zich netjes, zodat de tegels op elkaar aansluiten. */
  function materiaal(c, zaad, muur) {
    var g = c.getContext('2d'), n = c.width, beeld = g.getImageData(0, 0, n, n), d = beeld.data, r = rng(zaad);
    var R = 12, rooster = [], i, x, y;
    for (i = 0; i < R * R; i++) { rooster.push(r()); }
    function zacht(t) { return t * t * (3 - 2 * t); }
    for (y = 0; y < n; y++) {
      var fy = y / n * R, y0 = Math.floor(fy), ty = zacht(fy - y0), y1 = (y0 + 1) % R;
      var rand = 1;
      if (muur) { var v = y / n; rand = 1 - 0.30 * Math.max(0, 1 - v / 0.07) - 0.36 * Math.max(0, (v - 0.9) / 0.1); }
      for (x = 0; x < n; x++) {
        var fx = x / n * R, x0 = Math.floor(fx), tx = zacht(fx - x0), x1 = (x0 + 1) % R;
        var a = rooster[y0 * R + x0] * (1 - tx) + rooster[y0 * R + x1] * tx, b = rooster[y1 * R + x0] * (1 - tx) + rooster[y1 * R + x1] * tx;
        var f = (0.9 + (a * (1 - ty) + b * ty) * 0.2) * (0.955 + r() * 0.09) * rand, k = (y * n + x) * 4;
        d[k] = Math.min(255, d[k] * f); d[k + 1] = Math.min(255, d[k + 1] * f); d[k + 2] = Math.min(255, d[k + 2] * f);
      }
    }
    g.putImageData(beeld, 0, 0);
    return c;
  }
  /* Diepte voor figuren: licht van linksboven, schaduw rechtsonder. */
  function diepte(c) {
    var g = c.getContext('2d'), n = c.width, gr = g.createLinearGradient(0, 0, n, n);
    gr.addColorStop(0, 'rgba(255,255,255,.16)'); gr.addColorStop(0.45, 'rgba(255,255,255,0)'); gr.addColorStop(1, 'rgba(0,0,0,.30)');
    g.globalCompositeOperation = 'source-atop'; g.fillStyle = gr; g.fillRect(0, 0, n, n);
    g.globalCompositeOperation = 'source-over';
    return c;
  }
  var MUREN = { hout: 1, baksteen: 1, steen: 1, tegels: 1, staal: 1, flessen: 1, ketel: 1, uitgang: 1, metrotegel: 1, metrobord: 1, metrobord2: 1, tunnel: 1, graffiti: 1, lek: 1 };
  var PLAT = /^(poster|dart|wit|lamp|wolk|blob|gloedje)/;

  function korrel(g, s, r, n, licht, donker) {
    for (var i = 0; i < n; i++) {
      g.fillStyle = r() < 0.5 ? licht : donker;
      g.fillRect(r() * s, r() * s, 1 + r() * 2, 1 + r() * 2);
    }
  }

  function tint(hex, f) {
    var n = parseInt(hex.slice(1), 16);
    var R = Math.max(0, Math.min(255, Math.round(((n >> 16) & 255) * f)));
    var G = Math.max(0, Math.min(255, Math.round(((n >> 8) & 255) * f)));
    var B = Math.max(0, Math.min(255, Math.round((n & 255) * f)));
    return 'rgb(' + R + ',' + G + ',' + B + ')';
  }

  /* ---------- muren, vloeren en plafonds (256 x 256, sluiten op zichzelf aan) ---------- */

  function stationsbord(g, s, naam, maat) {
    VLAKKEN.metrotegel(g, s);
    g.fillStyle = '#0c0c0e'; g.fillRect(14, 60, 228, 66);
    g.fillStyle = '#f4f1e4'; g.fillRect(18, 64, 220, 58);
    g.fillStyle = '#17643c'; g.fillRect(18, 64, 56, 58);
    g.fillStyle = '#f4f1e4'; g.font = '900 46px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('M', 46, 95);
    g.fillStyle = '#0c0c0e'; g.font = '900 ' + maat + 'px sans-serif'; g.fillText(naam, 156, 95);
    g.fillStyle = '#f2c21a'; g.fillRect(14, 132, 228, 16);
    g.fillStyle = '#0c0c0e'; g.font = 'bold 11px sans-serif'; g.fillText('SPOOR 1  \u2192  RICHTING ZUID', 128, 141);
  }
  var VLAKKEN = {
    hout: function (g, s) {
      var r = rng(11);
      for (var i = 0; i < 8; i++) {
        g.fillStyle = tint('#8a5a2c', 0.8 + r() * 0.35);
        g.fillRect(i * 32, 0, 32, s);
        g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(i * 32, 0, 2, s);
        g.strokeStyle = 'rgba(40,20,5,.25)';
        for (var k = 0; k < 5; k++) {
          var x = i * 32 + 4 + r() * 24;
          g.beginPath(); g.moveTo(x, 0); g.bezierCurveTo(x + 4, 80, x - 4, 170, x, s); g.stroke();
        }
      }
      g.fillStyle = 'rgba(30,14,4,.55)'; g.fillRect(0, 150, s, 106);
      g.fillStyle = '#c08a3e'; g.fillRect(0, 146, s, 6);
      g.fillStyle = 'rgba(0,0,0,.4)'; g.fillRect(0, 152, s, 3);
    },
    baksteen: function (g, s) {
      var r = rng(12);
      g.fillStyle = '#5a5148'; g.fillRect(0, 0, s, s);
      for (var y = 0; y < 8; y++) {
        for (var x = -1; x < 4; x++) {
          g.fillStyle = tint('#9a4a2c', 0.75 + r() * 0.4);
          g.fillRect(x * 64 + (y % 2 ? 32 : 0) + 2, y * 32 + 2, 60, 28);
        }
      }
      korrel(g, s, r, 900, 'rgba(255,220,180,.10)', 'rgba(0,0,0,.16)');
    },
    steen: function (g, s) {
      var r = rng(13);
      g.fillStyle = '#2b2d31'; g.fillRect(0, 0, s, s);
      for (var y = 0; y < 4; y++) {
        var x = -40 + (y % 2) * 30;
        while (x < s) {
          var w = 50 + r() * 50;
          g.fillStyle = tint('#70757c', 0.7 + r() * 0.4);
          g.fillRect(x + 3, y * 64 + 3, w - 6, 58);
          g.fillStyle = 'rgba(255,255,255,.08)'; g.fillRect(x + 3, y * 64 + 3, w - 6, 5);
          x += w;
        }
      }
      korrel(g, s, r, 1400, 'rgba(255,255,255,.07)', 'rgba(0,0,0,.2)');
      g.fillStyle = 'rgba(40,70,40,.25)';
      for (var i = 0; i < 9; i++) { g.beginPath(); g.arc(r() * s, 200 + r() * 56, 10 + r() * 16, 0, TAU); g.fill(); }
    },
    tegels: function (g, s) {
      var r = rng(14);
      g.fillStyle = '#8d9390'; g.fillRect(0, 0, s, s);
      for (var y = 0; y < 8; y++) {
        for (var x = 0; x < 8; x++) {
          var amber = (y === 3);
          g.fillStyle = amber ? tint('#f2a71b', 0.85 + r() * 0.2) : tint('#e9ece6', 0.88 + r() * 0.12);
          g.fillRect(x * 32 + 1, y * 32 + 1, 30, 30);
          g.fillStyle = 'rgba(255,255,255,.35)'; g.fillRect(x * 32 + 3, y * 32 + 3, 26, 4);
        }
      }
      g.fillStyle = 'rgba(60,50,30,.18)';
      for (var i = 0; i < 6; i++) { g.fillRect(r() * s, 0, 2 + r() * 3, 60 + r() * 190); }
    },
    staal: function (g, s) {
      var r = rng(15);
      var gr = g.createLinearGradient(0, 0, 0, s);
      gr.addColorStop(0, '#9fb0bd'); gr.addColorStop(0.5, '#738592'); gr.addColorStop(1, '#4d5c68');
      g.fillStyle = gr; g.fillRect(0, 0, s, s);
      g.strokeStyle = 'rgba(255,255,255,.12)';
      for (var i = 0; i < 120; i++) { var y = r() * s; g.beginPath(); g.moveTo(0, y); g.lineTo(s, y); g.stroke(); }
      g.fillStyle = 'rgba(0,0,0,.45)'; g.fillRect(126, 0, 4, s); g.fillRect(0, 126, s, 4); g.fillRect(0, 0, s, 3); g.fillRect(0, 0, 3, s);
      for (var a = 0; a < 2; a++) {
        for (var b = 0; b < 2; b++) {
          for (var k = 0; k < 4; k++) {
            var px = a * 128 + (k % 2 ? 114 : 14), py = b * 128 + (k < 2 ? 14 : 114);
            g.fillStyle = '#c9d6df'; g.beginPath(); g.arc(px, py, 4, 0, TAU); g.fill();
            g.fillStyle = 'rgba(0,0,0,.4)'; g.beginPath(); g.arc(px + 1, py + 1, 2, 0, TAU); g.fill();
          }
        }
      }
      g.fillStyle = 'rgba(220,240,255,.25)';
      for (var f = 0; f < 40; f++) { g.fillRect(r() * s, 210 + r() * 46, 3 + r() * 8, 2); }
    },
    flessen: function (g, s) {
      var r = rng(16);
      g.fillStyle = '#2a1a0e'; g.fillRect(0, 0, s, s);
      var kleuren = ['#f2a71b', '#e2579a', '#f36a12', '#e9d9a6', '#2f7d6b', '#f2e23a', '#b33a2a'];
      for (var y = 0; y < 4; y++) {
        g.fillStyle = '#6b4423'; g.fillRect(0, y * 64 + 56, s, 8);
        g.fillStyle = 'rgba(0,0,0,.5)'; g.fillRect(0, y * 64, s, 6);
        for (var x = 0; x < 10; x++) {
          var bx = x * 25.6 + 5;
          g.fillStyle = r() < 0.75 ? '#4a2c12' : '#1f3a22';
          g.fillRect(bx, y * 64 + 24, 15, 32);
          g.fillRect(bx + 5, y * 64 + 10, 5, 16);
          g.fillStyle = '#d8b040'; g.fillRect(bx + 4, y * 64 + 8, 7, 4);
          g.fillStyle = kleuren[Math.floor(r() * kleuren.length)];
          g.fillRect(bx + 1, y * 64 + 32, 13, 16);
          g.fillStyle = 'rgba(255,255,255,.3)'; g.fillRect(bx + 2, y * 64 + 26, 2, 28);
        }
      }
    },
    ketel: function (g, s) {
      var r = rng(17);
      var gr = g.createLinearGradient(0, 0, s, 0);
      gr.addColorStop(0, '#7a3d18'); gr.addColorStop(0.25, '#d98a45'); gr.addColorStop(0.5, '#f2b676');
      gr.addColorStop(0.75, '#c4743a'); gr.addColorStop(1, '#7a3d18');
      g.fillStyle = gr; g.fillRect(0, 0, s, s);
      g.fillStyle = 'rgba(60,25,5,.6)'; g.fillRect(0, 40, s, 6); g.fillRect(0, 210, s, 6);
      for (var x = 0; x < 8; x++) {
        g.fillStyle = '#ffd9a8'; g.beginPath(); g.arc(x * 32 + 16, 32, 4, 0, TAU); g.arc(x * 32 + 16, 224, 4, 0, TAU); g.fill();
      }
      g.fillStyle = '#20150c'; g.beginPath(); g.arc(128, 125, 44, 0, TAU); g.fill();
      g.fillStyle = '#f4efe2'; g.beginPath(); g.arc(128, 125, 36, 0, TAU); g.fill();
      g.strokeStyle = '#20150c'; g.lineWidth = 2;
      for (var i = 0; i < 9; i++) {
        var a = Math.PI * (0.85 + i * 0.1625);
        g.beginPath(); g.moveTo(128 + Math.cos(a) * 28, 125 + Math.sin(a) * 28); g.lineTo(128 + Math.cos(a) * 34, 125 + Math.sin(a) * 34); g.stroke();
      }
      g.strokeStyle = '#c0261a'; g.lineWidth = 4;
      g.beginPath(); g.moveTo(128, 125); g.lineTo(150, 104); g.stroke();
      korrel(g, s, r, 500, 'rgba(255,255,255,.08)', 'rgba(40,10,0,.14)');
    },
    planken: function (g, s) {
      var r = rng(21);
      for (var i = 0; i < 4; i++) {
        g.fillStyle = tint('#6e4521', 0.8 + r() * 0.35); g.fillRect(0, i * 64, s, 64);
        g.fillStyle = 'rgba(0,0,0,.45)'; g.fillRect(0, i * 64, s, 2);
        var cut = r() * s; g.fillRect(cut, i * 64, 2, 64);
        g.strokeStyle = 'rgba(30,15,5,.22)';
        for (var k = 0; k < 5; k++) { var y = i * 64 + 6 + r() * 52; g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(80, y + 5, 170, y - 5, s, y); g.stroke(); }
      }
    },
    beton: function (g, s) {
      var r = rng(22);
      g.fillStyle = '#6d6f6e'; g.fillRect(0, 0, s, s);
      korrel(g, s, r, 5000, 'rgba(255,255,255,.07)', 'rgba(0,0,0,.14)');
      g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(0, 0, s, 2); g.fillRect(0, 0, 2, s);
      g.fillStyle = 'rgba(40,30,15,.22)';
      for (var i = 0; i < 5; i++) { g.beginPath(); g.ellipse(r() * s, r() * s, 14 + r() * 22, 8 + r() * 12, r() * 3, 0, TAU); g.fill(); }
    },
    ruit: function (g, s) {
      var r = rng(23);
      for (var y = 0; y < 4; y++) {
        for (var x = 0; x < 4; x++) {
          g.fillStyle = (x + y) % 2 ? tint('#3a3d42', 0.9 + r() * 0.2) : tint('#b9b4a6', 0.9 + r() * 0.15);
          g.fillRect(x * 64, y * 64, 64, 64);
          g.fillStyle = 'rgba(0,0,0,.3)'; g.fillRect(x * 64, y * 64, 64, 2); g.fillRect(x * 64, y * 64, 2, 64);
        }
      }
      korrel(g, s, r, 1200, 'rgba(255,255,255,.06)', 'rgba(0,0,0,.12)');
    },
    balken: function (g, s) {
      var r = rng(31);
      g.fillStyle = '#3a2917'; g.fillRect(0, 0, s, s);
      korrel(g, s, r, 1500, 'rgba(255,220,170,.05)', 'rgba(0,0,0,.2)');
      g.fillStyle = '#22150a'; g.fillRect(0, 100, s, 56);
      g.fillStyle = 'rgba(255,200,140,.12)'; g.fillRect(0, 100, s, 4);
      g.fillStyle = 'rgba(0,0,0,.5)'; g.fillRect(0, 156, s, 8);
    },
    gewelf: function (g, s) {
      var r = rng(32);
      g.fillStyle = '#26282c'; g.fillRect(0, 0, s, s);
      for (var y = 0; y < 8; y++) {
        for (var x = -1; x < 4; x++) {
          g.fillStyle = tint('#4a4d53', 0.7 + r() * 0.4);
          g.fillRect(x * 64 + (y % 2 ? 32 : 0) + 2, y * 32 + 2, 60, 28);
        }
      }
    },
    buizen: function (g, s) {
      var r = rng(33);
      g.fillStyle = '#23262a'; g.fillRect(0, 0, s, s);
      korrel(g, s, r, 1500, 'rgba(255,255,255,.04)', 'rgba(0,0,0,.2)');
      var buis = function (y, w, a, b) {
        var gr = g.createLinearGradient(0, y, 0, y + w);
        gr.addColorStop(0, b); gr.addColorStop(0.4, a); gr.addColorStop(1, b);
        g.fillStyle = gr; g.fillRect(0, y, s, w);
        g.fillStyle = 'rgba(0,0,0,.45)'; g.fillRect(0, y + w, s, 5);
        g.fillStyle = b; g.fillRect(60, y - 3, 12, w + 6); g.fillRect(190, y - 3, 12, w + 6);
      };
      buis(40, 28, '#d98a45', '#6a3414'); buis(120, 18, '#b9c4cc', '#4d5860'); buis(190, 34, '#b9c4cc', '#4d5860');
    },
    deur: function (g, s) {
      g.fillStyle = '#3b2412'; g.fillRect(0, 0, s, s);
      g.fillStyle = '#7b4c22'; g.fillRect(14, 10, s - 28, s - 10);
      g.fillStyle = '#5d3817';
      g.fillRect(34, 30, 84, 90); g.fillRect(138, 30, 84, 90); g.fillRect(34, 140, 84, 100); g.fillRect(138, 140, 84, 100);
      g.fillStyle = 'rgba(255,210,150,.18)'; g.fillRect(34, 30, 84, 4); g.fillRect(138, 30, 84, 4); g.fillRect(34, 140, 84, 4); g.fillRect(138, 140, 84, 4);
      g.fillStyle = '#f2c23a'; g.beginPath(); g.arc(128, 132, 9, 0, TAU); g.fill();
      g.fillStyle = 'rgba(0,0,0,.5)'; g.fillRect(126, 0, 4, s);
    },
    /* ---- de metro: eigen ontwerp, geen bestaand logo ---- */
    metrotegel: function (g, s) {
      var r = rng(71), x, y;
      g.fillStyle = '#5f6157'; g.fillRect(0, 0, s, s);
      for (y = 0; y < 16; y++) {
        for (x = 0; x < 8; x++) {
          var band = (y === 5 || y === 6);
          g.fillStyle = band ? tint('#17643c', 0.85 + r() * 0.25) : tint('#d9d5bf', 0.8 + r() * 0.2);
          g.fillRect(x * 32 + (y % 2 ? 16 : 0) - 16 + 1, y * 16 + 1, 30, 14);
          g.fillRect(x * 32 + (y % 2 ? 16 : 0) + 240 + 1, y * 16 + 1, 30, 14);
          g.fillStyle = 'rgba(255,255,255,.22)'; g.fillRect(x * 32 + (y % 2 ? 16 : 0) - 14, y * 16 + 2, 26, 3);
        }
      }
      /* vuil dat langs de voegen naar beneden loopt */
      for (var i = 0; i < 14; i++) { g.fillStyle = 'rgba(45,35,20,' + (0.10 + r() * 0.16) + ')'; g.fillRect(r() * s, 110 + r() * 60, 2 + r() * 5, 60 + r() * 90); }
      g.fillStyle = 'rgba(30,25,15,.35)'; g.fillRect(0, 236, s, 20);
    },
    metrobord: function (g, s) { stationsbord(g, s, 'BEURS', 34); },
    metrobord2: function (g, s) { stationsbord(g, s, 'LEUVEHAVEN', 22); },
    metrostel: function (g, s) {
      var gr = g.createLinearGradient(0, 0, 0, s);
      gr.addColorStop(0, '#9aa1a6'); gr.addColorStop(0.5, '#c9ced1'); gr.addColorStop(1, '#6f767b');
      g.fillStyle = gr; g.fillRect(0, 0, s, s);
      g.fillStyle = '#2a2d31'; g.fillRect(0, 0, s, 14); g.fillRect(0, 226, s, 30);
      g.fillStyle = '#b3201c'; g.fillRect(0, 150, s, 12);
      g.fillStyle = '#17643c'; g.fillRect(0, 164, s, 5);
      /* ramen met licht erachter */
      var raam = function (x, w) {
        g.fillStyle = '#16181b'; g.fillRect(x, 36, w, 92);
        var l = g.createLinearGradient(0, 40, 0, 124); l.addColorStop(0, '#e9dfa8'); l.addColorStop(1, '#8a8456');
        g.fillStyle = l; g.fillRect(x + 4, 40, w - 8, 84);
        g.fillStyle = 'rgba(20,20,20,.55)'; g.fillRect(x + 4, 96, w - 8, 28);
        g.fillStyle = 'rgba(255,255,255,.25)'; g.beginPath(); g.moveTo(x + 8, 124); g.lineTo(x + 26, 40); g.lineTo(x + 38, 40); g.lineTo(x + 20, 124); g.fill();
      };
      raam(8, 74); raam(174, 74);
      /* dubbele deur */
      g.fillStyle = '#7d858a'; g.fillRect(92, 20, 72, 206);
      g.fillStyle = '#16181b'; g.fillRect(98, 36, 28, 100); g.fillRect(130, 36, 28, 100);
      g.fillStyle = '#b9b385'; g.fillRect(101, 40, 22, 92); g.fillRect(133, 40, 22, 92);
      g.fillStyle = '#16181b'; g.fillRect(127, 20, 2, 206);
      g.fillStyle = '#f2c21a'; g.fillRect(92, 216, 72, 6);
      g.fillStyle = '#f4f1e4'; g.font = '900 20px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('M', 128, 186);
      g.fillStyle = 'rgba(0,0,0,.25)'; for (var i = 0; i < 9; i++) { g.fillRect(i * 31 + 5, 14, 1, 212); }
    },
    tunnel: function (g, s, kaal) {
      var r = rng(83), i;
      g.fillStyle = '#3d3f3d'; g.fillRect(0, 0, s, s);
      korrel(g, s, r, 4000, 'rgba(255,255,255,.05)', 'rgba(0,0,0,.2)');
      /* betonnen ringen */
      g.fillStyle = 'rgba(0,0,0,.45)'; g.fillRect(0, 0, 4, s); g.fillRect(126, 0, 4, s);
      g.fillStyle = 'rgba(255,255,255,.06)'; g.fillRect(4, 0, 3, s); g.fillRect(130, 0, 3, s);
      for (i = 0; i < 8; i++) { g.fillStyle = '#24262a'; g.beginPath(); g.arc(20 + (i % 2) * 126 + (i > 3 ? 86 : 0), i < 4 ? 26 : 226, 4, 0, TAU); g.fill(); }
      /* kabels langs de wand */
      var kabel = function (y, d, k) { g.fillStyle = 'rgba(0,0,0,.5)'; g.fillRect(0, y + d, s, 3); g.fillStyle = k; g.fillRect(0, y, s, d); g.fillStyle = 'rgba(255,255,255,.18)'; g.fillRect(0, y, s, 1.5); };
      kabel(74, 7, '#15171a'); kabel(86, 5, '#2a2c30'); kabel(96, 9, '#101113'); kabel(112, 4, '#7a2a1c');
      g.fillStyle = '#55585e'; g.fillRect(58, 68, 8, 54); g.fillRect(186, 68, 8, 54);
      /* lekwater en roet */
      for (i = 0; i < 9; i++) { g.fillStyle = 'rgba(10,10,8,' + (0.14 + r() * 0.2) + ')'; g.fillRect(r() * s, 120 + r() * 30, 3 + r() * 9, 70 + r() * 66); }
      g.fillStyle = 'rgba(210,205,180,.12)'; for (i = 0; i < 4; i++) { g.fillRect(r() * s, 0, 2 + r() * 4, 50 + r() * 30); }
      if (kaal) { return; }
      g.fillStyle = '#e9e4cf'; g.fillRect(140, 140, 30, 18); g.fillStyle = '#16181b'; g.font = 'bold 12px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('km 4', 155, 150);
    },
    graffiti: function (g, s) {
      VLAKKEN.tunnel(g, s, true);
      g.save(); g.translate(128, 150); g.rotate(-0.09);
      g.lineJoin = 'round'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.font = '900 74px sans-serif'; g.lineWidth = 9; g.strokeStyle = '#101113'; g.strokeText('010', 0, 0);
      var gr = g.createLinearGradient(0, -36, 0, 36); gr.addColorStop(0, '#f2c21a'); gr.addColorStop(1, '#d9661f');
      g.fillStyle = gr; g.fillText('010', 0, 0);
      g.lineWidth = 2; g.strokeStyle = 'rgba(255,255,255,.7)'; g.strokeText('010', -2, -2);
      g.restore();
      g.save(); g.translate(60, 222); g.rotate(0.06); g.font = '900 22px sans-serif'; g.fillStyle = '#35c06a'; g.fillText('J* WAS HIER', 0, 0); g.restore();
      g.fillStyle = 'rgba(242,194,26,.5)'; g.fillRect(96, 196, 3, 30); g.fillRect(150, 192, 3, 22);
    },
    /* de buis onder de rivier: nat, met kalkstrepen en een dieptebordje */
    lek: function (g, s) {
      VLAKKEN.tunnel(g, s, true);
      var r = rng(113), i;
      for (i = 0; i < 12; i++) {
        var x = r() * s, h = 90 + r() * 150, gr = g.createLinearGradient(0, 0, 0, h);
        gr.addColorStop(0, 'rgba(190,215,220,.34)'); gr.addColorStop(1, 'rgba(190,215,220,0)');
        g.fillStyle = gr; g.fillRect(x, 0, 3 + r() * 6, h);
      }
      for (i = 0; i < 5; i++) { g.fillStyle = 'rgba(60,110,70,.22)'; g.beginPath(); g.ellipse(r() * s, 200 + r() * 50, 20 + r() * 26, 10 + r() * 14, 0, 0, TAU); g.fill(); }
      g.fillStyle = '#1e6fb5'; g.fillRect(150, 136, 82, 26); g.fillStyle = '#f4f1e4'; g.font = 'bold 14px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('MAAS  -18 m', 191, 150);
    },
    perron: function (g, s) {
      var r = rng(91), x, y;
      g.fillStyle = '#3a3b3a'; g.fillRect(0, 0, s, s);
      for (y = 0; y < 4; y++) { for (x = 0; x < 4; x++) { g.fillStyle = tint('#8b8c86', 0.78 + r() * 0.24); g.fillRect(x * 64 + 1, y * 64 + 1, 62, 62); } }
      korrel(g, s, r, 7000, 'rgba(255,255,255,.10)', 'rgba(0,0,0,.20)');
      for (var i = 0; i < 7; i++) { g.fillStyle = 'rgba(20,18,14,.28)'; g.beginPath(); g.ellipse(r() * s, r() * s, 6 + r() * 14, 4 + r() * 8, r() * 3, 0, TAU); g.fill(); }
      g.fillStyle = 'rgba(30,30,30,.5)'; for (i = 0; i < 5; i++) { g.beginPath(); g.arc(r() * s, r() * s, 3, 0, TAU); g.fill(); }
    },
    spoor: function (g, s) {
      var r = rng(97), i;
      g.fillStyle = '#2b2a27'; g.fillRect(0, 0, s, s);
      /* grind */
      for (i = 0; i < 2600; i++) { var q = r(); g.fillStyle = q > 0.6 ? '#4a4741' : (q > 0.3 ? '#35332f' : '#1d1c1a'); g.beginPath(); g.ellipse(r() * s, r() * s, 1.6 + r() * 2.2, 1.2 + r() * 1.8, r() * 3, 0, TAU); g.fill(); }
      /* dwarsliggers en rails (de rails lopen van west naar oost) */
      for (i = 0; i < 4; i++) { g.fillStyle = '#5a5850'; g.fillRect(i * 64 + 18, 52, 26, 152); g.fillStyle = 'rgba(0,0,0,.4)'; g.fillRect(i * 64 + 44, 52, 4, 152); g.fillStyle = 'rgba(255,255,255,.08)'; g.fillRect(i * 64 + 18, 52, 3, 152); }
      var rail = function (y) {
        g.fillStyle = 'rgba(0,0,0,.5)'; g.fillRect(0, y + 10, s, 6);
        g.fillStyle = '#3a2a20'; g.fillRect(0, y, s, 12);
        g.fillStyle = '#c9ccd0'; g.fillRect(0, y + 3, s, 4); g.fillStyle = '#f2f4f6'; g.fillRect(0, y + 4, s, 1.5);
      };
      rail(78); rail(166);
      /* stroomrail */
      g.fillStyle = '#16181b'; g.fillRect(0, 222, s, 10); g.fillStyle = '#f2c21a'; g.fillRect(0, 222, s, 3);
    },
    tlplafond: function (g, s) {
      var r = rng(101);
      g.fillStyle = '#1b1c1e'; g.fillRect(0, 0, s, s);
      korrel(g, s, r, 2500, 'rgba(255,255,255,.04)', 'rgba(0,0,0,.25)');
      g.fillStyle = 'rgba(0,0,0,.5)'; g.fillRect(0, 0, s, 3); g.fillRect(0, 0, 3, s);
      /* kabelgoot */
      g.fillStyle = '#2c2e31'; g.fillRect(0, 196, s, 30); g.fillStyle = '#101113'; for (var i = 0; i < 16; i++) { g.fillRect(i * 16 + 4, 200, 8, 22); }
      /* tl-buis */
      g.fillStyle = '#3a3d40'; g.fillRect(40, 96, 176, 30);
      var gl2 = g.createRadialGradient(128, 111, 4, 128, 111, 120); gl2.addColorStop(0, 'rgba(210,235,255,.5)'); gl2.addColorStop(1, 'rgba(210,235,255,0)');
      g.fillStyle = gl2; g.fillRect(0, 20, s, 180);
      g.fillStyle = '#f2fbff'; g.fillRect(48, 104, 160, 14);
    },
    uitgang: function (g, s) {
      VLAKKEN.staal(g, s);
      g.fillStyle = '#1c2a22'; g.fillRect(30, 22, s - 60, s - 22);
      g.fillStyle = '#2f5b46'; g.fillRect(38, 30, s - 76, s - 30);
      g.fillStyle = '#0f1a14'; g.fillRect(126, 30, 4, s - 30);
      g.fillStyle = '#35e07a'; g.fillRect(70, 44, 116, 44);
      g.fillStyle = '#062313'; g.font = 'bold 34px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('UIT', 128, 67);
      g.fillStyle = '#f9b233'; g.font = 'bold 70px sans-serif'; g.fillText('J*', 128, 168);
    }
  };

  function vlak(naam) {
    var key = 'v:' + naam;
    if (!cache[key]) { cache[key] = materiaal(mk(256, VLAKKEN[naam] || VLAKKEN.baksteen, K_VLAK), naam.length * 97 + naam.charCodeAt(0), MUREN[naam]); }
    return cache[key];
  }

  /* Een geheime muur: dezelfde muur met een scheur en een oplichtend J*-teken. */
  function geheim(naam) {
    var key = 'g:' + naam;
    if (!cache[key]) {
      cache[key] = mk(256, function (g, s) {
        g.drawImage(vlak(naam), 0, 0, s, s);
        g.strokeStyle = 'rgba(0,0,0,.55)'; g.lineWidth = 2.5; g.lineJoin = 'round';
        g.beginPath(); g.moveTo(84, 0); g.lineTo(80, 60); g.lineTo(88, 120); g.lineTo(81, 190); g.lineTo(86, s); g.stroke();
        g.beginPath(); g.moveTo(176, 0); g.lineTo(172, 80); g.lineTo(178, 150); g.lineTo(173, s); g.stroke();
        var gr = g.createRadialGradient(128, 108, 4, 128, 108, 58);
        gr.addColorStop(0, 'rgba(255,190,70,.55)'); gr.addColorStop(1, 'rgba(255,190,70,0)');
        g.fillStyle = gr; g.fillRect(60, 40, 136, 136);
        g.font = '900 52px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillStyle = 'rgba(0,0,0,.6)'; g.fillText('J*', 131, 111);
        g.fillStyle = '#ffc24a'; g.fillText('J*', 128, 108);
        g.strokeStyle = 'rgba(255,240,200,.7)'; g.lineWidth = 1; g.strokeText('J*', 128, 108);
      }, K_VLAK);
    }
    return cache[key];
  }

  /* ---------- figuren en voorwerpen (doorzichtige achtergrond) ---------- */

  function oog(g, x, y, r, kijk, boos) {
    g.fillStyle = '#fff'; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
    g.fillStyle = '#16120d'; g.beginPath(); g.arc(x + (kijk || 0), y + r * 0.15, r * 0.5, 0, TAU); g.fill();
    if (boos) {
      g.strokeStyle = '#16120d'; g.lineWidth = r * 0.45; g.lineCap = 'round';
      g.beginPath(); g.moveTo(x - r * 1.2 * boos, y - r * 1.5); g.lineTo(x + r * 1.1 * boos, y - r * 0.7); g.stroke();
    }
  }

  function ster(g, x, y, r, kleur) {
    g.fillStyle = kleur; g.beginPath();
    for (var i = 0; i < 10; i++) {
      var a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * 0.42 : r;
      g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
    }
    g.closePath(); g.fill();
  }

  function schaduw(g, s, w) {
    g.fillStyle = 'rgba(0,0,0,.35)'; g.beginPath(); g.ellipse(s / 2, s - 10, w, 9, 0, 0, TAU); g.fill();
  }

  function fles(g, x, y, h, glas, etiket, dop) {
    var w = h * 0.3;
    g.fillStyle = glas;
    g.beginPath();
    g.moveTo(x - w / 2, y); g.lineTo(x - w / 2, y - h * 0.58);
    g.quadraticCurveTo(x - w / 2, y - h * 0.72, x - w * 0.18, y - h * 0.8);
    g.lineTo(x - w * 0.18, y - h * 0.97); g.lineTo(x + w * 0.18, y - h * 0.97); g.lineTo(x + w * 0.18, y - h * 0.8);
    g.quadraticCurveTo(x + w / 2, y - h * 0.72, x + w / 2, y - h * 0.58); g.lineTo(x + w / 2, y); g.closePath(); g.fill();
    g.fillStyle = etiket; g.fillRect(x - w / 2, y - h * 0.5, w, h * 0.34);
    g.fillStyle = '#1b1509'; g.font = 'bold ' + Math.round(h * 0.2) + 'px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('J*', x, y - h * 0.33);
    g.fillStyle = dop || '#d8b040'; g.fillRect(x - w * 0.24, y - h, w * 0.48, h * 0.05);
    g.fillStyle = 'rgba(255,255,255,.35)'; g.fillRect(x - w * 0.36, y - h * 0.62, w * 0.12, h * 0.56);
  }

  function dop(g, x, y, r, kleur) {
    g.fillStyle = kleur; g.beginPath();
    for (var i = 0; i < 42; i++) {
      var a = i / 42 * TAU, rr = r * (i % 2 ? 0.9 : 1);
      g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr * 0.62);
    }
    g.closePath(); g.fill();
    g.fillStyle = 'rgba(255,255,255,.4)'; g.beginPath(); g.ellipse(x - r * 0.2, y - r * 0.12, r * 0.45, r * 0.2, 0, 0, TAU); g.fill();
  }

  function opener(g, x, y, len, breed, kleur) {
    /* Een platte flesopener, rechtop: steel onder, kop met gat boven. */
    g.fillStyle = kleur; g.strokeStyle = 'rgba(0,0,0,.55)'; g.lineWidth = 4;
    g.beginPath();
    g.moveTo(x - breed * 0.22, y); g.lineTo(x - breed * 0.22, y - len * 0.55);
    g.quadraticCurveTo(x - breed * 0.6, y - len * 0.62, x - breed * 0.5, y - len * 0.86);
    g.quadraticCurveTo(x, y - len * 1.08, x + breed * 0.5, y - len * 0.86);
    g.quadraticCurveTo(x + breed * 0.6, y - len * 0.62, x + breed * 0.22, y - len * 0.55);
    g.lineTo(x + breed * 0.22, y); g.closePath(); g.fill(); g.stroke();
    g.globalCompositeOperation = 'destination-out';
    g.beginPath(); g.ellipse(x, y - len * 0.8, breed * 0.3, len * 0.1, 0, 0, TAU); g.fill();
    g.globalCompositeOperation = 'source-over';
    g.fillStyle = 'rgba(255,255,255,.35)'; g.fillRect(x - breed * 0.15, y - len * 0.5, breed * 0.08, len * 0.45);
  }

  var BEELDEN = {
    glas: function (g, s) {
      schaduw(g, s, 60);
      g.fillStyle = '#16120d'; g.fillRect(96, 220, 14, 30); g.fillRect(146, 220, 14, 30);
      g.fillStyle = 'rgba(215,235,245,.55)'; g.strokeStyle = '#eaf6ff'; g.lineWidth = 6;
      g.beginPath(); g.moveTo(66, 40); g.lineTo(190, 40); g.lineTo(172, 226); g.lineTo(84, 226); g.closePath(); g.fill(); g.stroke();
      g.fillStyle = 'rgba(242,167,27,.5)'; g.beginPath(); g.moveTo(82, 196); g.lineTo(174, 196); g.lineTo(171, 222); g.lineTo(85, 222); g.closePath(); g.fill();
      g.fillStyle = 'rgba(255,255,255,.6)'; g.fillRect(84, 56, 8, 130);
      oog(g, 104, 110, 17, 3, 1); oog(g, 152, 110, 17, -3, -1);
      g.strokeStyle = '#16120d'; g.lineWidth = 6; g.beginPath(); g.moveTo(104, 164); g.quadraticCurveTo(128, 146, 152, 164); g.stroke();
    },
    pul: function (g, s) {
      schaduw(g, s, 74);
      g.strokeStyle = '#d7e6ee'; g.lineWidth = 18; g.beginPath(); g.arc(196, 140, 40, -1.2, 1.2); g.stroke();
      g.fillStyle = 'rgba(200,225,238,.75)'; g.strokeStyle = '#f2fbff'; g.lineWidth = 7;
      g.beginPath(); g.rect(52, 50, 140, 190); g.fill(); g.stroke();
      g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = 5;
      for (var i = 1; i < 5; i++) { g.beginPath(); g.moveTo(52 + i * 28, 60); g.lineTo(52 + i * 28, 232); g.stroke(); }
      g.fillStyle = '#f6f1e2';
      for (var k = 0; k < 5; k++) { g.beginPath(); g.arc(66 + k * 28, 50, 18, 0, TAU); g.fill(); }
      oog(g, 96, 122, 20, 4, 1); oog(g, 150, 122, 20, -4, -1);
      g.fillStyle = '#16120d'; g.beginPath(); g.moveTo(92, 186); g.lineTo(154, 186); g.lineTo(140, 208); g.lineTo(106, 208); g.closePath(); g.fill();
      g.fillStyle = '#fff'; g.fillRect(104, 186, 10, 9); g.fillRect(122, 186, 10, 9); g.fillRect(138, 186, 10, 9);
    },
    fust: function (g, s) {
      var c = s / 2;
      var gr = g.createRadialGradient(c - 30, c - 40, 10, c, c, 122);
      gr.addColorStop(0, '#eef3f6'); gr.addColorStop(0.55, '#9aa8b2'); gr.addColorStop(1, '#4b5760');
      g.fillStyle = gr; g.beginPath(); g.arc(c, c, 122, 0, TAU); g.fill();
      g.strokeStyle = '#39434b'; g.lineWidth = 8; g.beginPath(); g.arc(c, c, 118, 0, TAU); g.stroke();
      g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = 5; g.beginPath(); g.arc(c, c, 92, 0, TAU); g.stroke();
      g.fillStyle = '#2a3238';
      for (var i = 0; i < 2; i++) { g.beginPath(); g.ellipse(c, i ? c + 100 : c - 100, 26, 9, 0, 0, TAU); g.fill(); }
      g.fillStyle = '#f9b233'; g.beginPath(); g.arc(c, c + 10, 24, 0, TAU); g.fill();
      g.fillStyle = '#1b1509'; g.beginPath(); g.arc(c, c + 10, 10, 0, TAU); g.fill();
      oog(g, c - 42, c - 34, 22, 4, 1); oog(g, c + 42, c - 34, 22, -4, -1);
      g.strokeStyle = '#16120d'; g.lineWidth = 8; g.beginPath(); g.moveTo(c - 44, c + 62); g.quadraticCurveTo(c, c + 40, c + 44, c + 62); g.stroke();
    },
    kraan: function (g, s) {
      schaduw(g, s, 54);
      var gr = g.createLinearGradient(86, 0, 170, 0);
      gr.addColorStop(0, '#6b7780'); gr.addColorStop(0.45, '#f2f7fa'); gr.addColorStop(1, '#59646c');
      g.fillStyle = '#3b2412'; g.fillRect(70, 214, 116, 36);
      g.fillStyle = gr; g.fillRect(104, 70, 48, 148);
      g.beginPath(); g.ellipse(128, 70, 46, 30, 0, 0, TAU); g.fill();
      g.fillStyle = '#1b1509'; g.fillRect(118, 2, 20, 46);
      g.fillStyle = '#f9b233'; g.beginPath(); g.ellipse(128, 12, 20, 12, 0, 0, TAU); g.fill();
      g.fillStyle = gr; g.fillRect(40, 92, 70, 20); g.fillRect(40, 92, 20, 46);
      g.fillStyle = '#f2a71b'; g.beginPath(); g.moveTo(42, 140); g.lineTo(58, 140); g.lineTo(50, 168); g.closePath(); g.fill();
      oog(g, 128, 68, 20, -6, -1);
      g.fillStyle = '#f9b233'; g.font = 'bold 34px sans-serif'; g.textAlign = 'center'; g.fillText('J*', 128, 180);
    },
    unit: function (g, s) {
      schaduw(g, s, 96);
      g.fillStyle = '#16120d'; g.beginPath(); g.arc(70, 226, 22, 0, TAU); g.arc(186, 226, 22, 0, TAU); g.fill();
      g.fillStyle = '#8b959c'; g.beginPath(); g.arc(70, 226, 9, 0, TAU); g.arc(186, 226, 9, 0, TAU); g.fill();
      var gr = g.createLinearGradient(0, 96, 0, 216);
      gr.addColorStop(0, '#f9b233'); gr.addColorStop(1, '#b06a10');
      g.fillStyle = gr; g.fillRect(30, 96, 196, 120);
      g.fillStyle = '#1b1509'; g.fillRect(30, 96, 196, 12); g.fillRect(30, 204, 196, 12);
      g.fillStyle = '#d7e0e6'; g.fillRect(72, 38, 14, 60); g.fillRect(170, 38, 14, 60);
      g.fillRect(52, 38, 34, 12); g.fillRect(170, 38, 34, 12);
      g.fillStyle = '#1b1509'; g.fillRect(72, 14, 14, 26); g.fillRect(170, 14, 14, 26);
      oog(g, 100, 144, 20, 4, 1); oog(g, 156, 144, 20, -4, -1);
      g.fillStyle = '#1b1509'; g.fillRect(96, 180, 64, 12);
      g.fillStyle = '#fff'; for (var i = 0; i < 5; i++) { g.fillRect(100 + i * 12, 180, 8, 6); }
    },
    baas: function (g, s) {
      schaduw(g, s, 110);
      var gr = g.createLinearGradient(40, 0, 216, 0);
      gr.addColorStop(0, '#4f5a62'); gr.addColorStop(0.5, '#f4f9fb'); gr.addColorStop(1, '#4f5a62');
      g.fillStyle = '#20150c'; g.fillRect(36, 206, 184, 46);
      g.fillStyle = gr; g.fillRect(96, 98, 64, 112);
      g.beginPath(); g.moveTo(20, 60); g.lineTo(236, 60); g.lineTo(216, 104); g.lineTo(40, 104); g.closePath(); g.fill();
      for (var i = 0; i < 5; i++) {
        var x = 44 + i * 42;
        g.fillStyle = '#1b1509'; g.fillRect(x - 6, 8, 12, 54);
        g.fillStyle = i === 2 ? '#35e07a' : '#f9b233'; g.beginPath(); g.ellipse(x, 12, 13, 9, 0, 0, TAU); g.fill();
        g.fillStyle = gr; g.fillRect(x - 5, 104, 10, 22);
        g.fillStyle = '#f2a71b'; g.beginPath(); g.moveTo(x - 6, 128); g.lineTo(x + 6, 128); g.lineTo(x, 146); g.closePath(); g.fill();
      }
      oog(g, 98, 82, 15, 3, 1); oog(g, 158, 82, 15, -3, -1);
      g.fillStyle = '#c0261a'; g.beginPath(); g.arc(128, 168, 22, 0, TAU); g.fill();
      g.fillStyle = '#fff'; g.font = 'bold 26px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('!', 128, 169);
    },
    lamp: function (g, s) {
      g.fillStyle = '#16120d'; g.fillRect(124, 0, 8, 90);
      g.fillStyle = '#2a2622'; g.beginPath(); g.moveTo(78, 150); g.lineTo(178, 150); g.lineTo(150, 86); g.lineTo(106, 86); g.closePath(); g.fill();
      var gr = g.createRadialGradient(128, 160, 4, 128, 160, 70);
      gr.addColorStop(0, 'rgba(255,240,190,1)'); gr.addColorStop(0.3, 'rgba(255,214,120,.75)'); gr.addColorStop(1, 'rgba(255,200,90,0)');
      g.fillStyle = gr; g.beginPath(); g.arc(128, 160, 70, 0, TAU); g.fill();
    },
    vat: function (g, s) {
      schaduw(g, s, 92);
      g.fillStyle = '#8a5a2c'; g.beginPath();
      g.moveTo(62, 30); g.lineTo(194, 30); g.quadraticCurveTo(232, 138, 194, 246); g.lineTo(62, 246); g.quadraticCurveTo(24, 138, 62, 30); g.fill();
      g.strokeStyle = 'rgba(40,20,5,.5)'; g.lineWidth = 3;
      for (var i = 1; i < 6; i++) { var x = 62 + i * 22; g.beginPath(); g.moveTo(x, 30); g.quadraticCurveTo(x + (i - 3) * 9, 138, x, 246); g.stroke(); }
      g.fillStyle = '#3a3d42'; g.fillRect(48, 62, 160, 14); g.fillRect(40, 130, 176, 14); g.fillRect(48, 200, 160, 14);
      g.fillStyle = '#f9b233'; g.font = 'bold 44px sans-serif'; g.textAlign = 'center'; g.fillText('J*', 128, 120);
    },
    kist: function (g, s) {
      schaduw(g, s, 96);
      g.fillStyle = '#6e4521'; g.fillRect(34, 120, 188, 124);
      g.fillStyle = '#8a5a2c'; g.beginPath(); g.moveTo(34, 124); g.quadraticCurveTo(128, 40, 222, 124); g.closePath(); g.fill();
      g.fillStyle = '#f2c23a'; g.fillRect(34, 116, 188, 12); g.fillRect(116, 60, 24, 184); g.fillRect(34, 232, 188, 12);
      g.fillStyle = '#1b1509'; g.beginPath(); g.arc(128, 160, 16, 0, TAU); g.fill();
      ster(g, 128, 160, 11, '#f9b233');
      ster(g, 60, 70, 12, '#fff2b8'); ster(g, 204, 54, 8, '#fff2b8');
    },
    kurken: function (g, s) {
      schaduw(g, s, 70);
      dop(g, 96, 226, 44, '#d8b040'); dop(g, 164, 226, 44, '#c0261a'); dop(g, 128, 200, 44, '#f9b233');
      dop(g, 108, 172, 40, '#e9ece6'); dop(g, 150, 150, 40, '#d8b040');
    },
    co2: function (g, s) {
      schaduw(g, s, 44);
      var gr = g.createLinearGradient(92, 0, 164, 0);
      gr.addColorStop(0, '#5a6670'); gr.addColorStop(0.4, '#eef4f7'); gr.addColorStop(1, '#4a555e');
      g.fillStyle = gr; g.beginPath(); g.moveTo(92, 246); g.lineTo(92, 110); g.quadraticCurveTo(92, 70, 118, 64); g.lineTo(138, 64);
      g.quadraticCurveTo(164, 70, 164, 110); g.lineTo(164, 246); g.closePath(); g.fill();
      g.fillStyle = '#1b1509'; g.fillRect(116, 40, 24, 26); g.fillRect(104, 30, 48, 12);
      g.fillStyle = '#2f7dd0'; g.fillRect(92, 130, 72, 52);
      g.fillStyle = '#fff'; g.font = 'bold 26px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('CO2', 128, 157);
    },
    wapen2: function (g, s) {
      schaduw(g, s, 60);
      g.save(); g.translate(128, 150); g.rotate(-0.5); opener(g, 0, 90, 190, 70, '#c9d2d8'); g.restore();
      dop(g, 190, 70, 26, '#d8b040');
    },
    wapen3: function (g, s) {
      schaduw(g, s, 70);
      g.save(); g.translate(128, 140); g.rotate(0.6);
      g.fillStyle = '#b9c4cc'; g.strokeStyle = 'rgba(0,0,0,.5)'; g.lineWidth = 4;
      g.beginPath(); g.rect(-14, -110, 28, 210); g.fill(); g.stroke();
      g.beginPath(); g.arc(0, -112, 40, 0, TAU); g.fill(); g.stroke();
      g.fillStyle = '#f9b233'; g.fillRect(-16, 40, 32, 62);
      g.restore();
      g.globalCompositeOperation = 'destination-out'; g.save(); g.translate(128, 140); g.rotate(0.6);
      g.beginPath(); g.arc(0, -124, 20, 0, TAU); g.fill(); g.restore(); g.globalCompositeOperation = 'source-over';
    },
    wapen4: function (g, s) { BEELDEN.co2(g, s); ster(g, 196, 60, 22, '#f9b233'); },
    blob: function (g, s) {
      var gr = g.createRadialGradient(108, 100, 8, 128, 128, 110);
      gr.addColorStop(0, '#fff3c4'); gr.addColorStop(0.45, '#f2a71b'); gr.addColorStop(1, '#a35a08');
      g.fillStyle = gr; g.beginPath(); g.arc(128, 128, 104, 0, TAU); g.fill();
      g.fillStyle = 'rgba(255,255,255,.75)'; g.beginPath(); g.arc(92, 88, 26, 0, TAU); g.fill();
    },
    dop: function (g, s) { dop(g, 128, 128, 112, '#d8b040'); },
    wolk: function (g, s) {
      var r = rng(41);
      for (var i = 0; i < 16; i++) {
        g.fillStyle = 'rgba(235,245,255,' + (0.5 + r() * 0.5) + ')';
        g.beginPath(); g.arc(50 + r() * 156, 50 + r() * 156, 26 + r() * 34, 0, TAU); g.fill();
      }
    },
    wit: function (g, s) { g.fillStyle = '#fff'; g.fillRect(0, 0, s, s); },
    gloedje: function (g, s) {
      var gr = g.createRadialGradient(128, 128, 4, 128, 128, 124);
      gr.addColorStop(0, 'rgba(255,214,120,.95)'); gr.addColorStop(0.35, 'rgba(255,180,60,.45)'); gr.addColorStop(1, 'rgba(255,170,40,0)');
      g.fillStyle = gr; g.fillRect(0, 0, s, s);
    },
    opener: function (g, s) { opener(g, 128, 236, 200, 84, '#f9b233'); },
    fles: function (g, s) { fles(g, 128, 246, 236, '#4a2c12', '#f2c23a'); }
  };

  /* Het groene viltje: een echt kartonnen bierviltje. Bedrukt karton met een
     witte rand, een witte H, rode sterren als ogen, bierkringen, een vouw en
     een afgescheurde hap waar het vezelige karton te zien is. */
  function viltje(open) {
    return function (g, s) {
      var c = s / 2, cy = c + 4, r = rng(51), i;
      var bek = open ? 0.6 : 0.09, R = 118;
      g.fillStyle = 'rgba(0,0,0,.3)'; g.beginPath(); g.ellipse(c + 5, cy + 8, R, R, 0, 0, TAU); g.fill();
      /* het karton zelf: gebroken wit met vezels */
      g.fillStyle = '#e8e0c8'; g.beginPath(); g.arc(c, cy, R, 0, TAU); g.fill();
      g.save(); g.beginPath(); g.arc(c, cy, R, 0, TAU); g.clip();
      for (i = 0; i < 500; i++) { g.fillStyle = r() < 0.5 ? 'rgba(120,100,60,.16)' : 'rgba(255,255,255,.3)'; g.fillRect(r() * s, r() * s, 1 + r() * 4, 1); }
      /* de groene druk */
      var gr = g.createRadialGradient(c - 36, cy - 46, 14, c, cy, R);
      gr.addColorStop(0, '#2c9a55'); gr.addColorStop(0.6, '#177a3d'); gr.addColorStop(1, '#0c5a2a');
      g.fillStyle = gr; g.beginPath(); g.arc(c, cy, R - 7, 0, TAU); g.fill();
      /* drukraster en slijtage */
      for (i = 0; i < 1400; i++) { g.fillStyle = r() < 0.6 ? 'rgba(0,40,15,.10)' : 'rgba(255,255,255,.07)'; g.fillRect(r() * s, r() * s, 1.5, 1.5); }
      g.strokeStyle = '#f4f1e4'; g.lineWidth = 6; g.beginPath(); g.arc(c, cy, R - 19, 0, TAU); g.stroke();
      g.lineWidth = 1.5; g.beginPath(); g.arc(c, cy, R - 28, 0, TAU); g.stroke();
      /* de witte H, als gedrukte letter met schreef */
      g.fillStyle = '#f7f4ea'; g.font = 'bold 96px Georgia, "Times New Roman", serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('H', c - 30, cy + 44);
      /* rode sterren als ogen, met witte rand zoals op bedrukt karton */
      ster(g, c - 44, cy - 44, 31, '#f7f4ea'); ster(g, c - 44, cy - 44, 25, '#d8221a');
      ster(g, c + 22, cy - 62, 26, '#f7f4ea'); ster(g, c + 22, cy - 62, 21, '#d8221a');
      g.fillStyle = '#1a0504'; g.beginPath(); g.arc(c - 41, cy - 42, 6, 0, TAU); g.arc(c + 24, cy - 60, 5, 0, TAU); g.fill();
      /* natte bierkringen en vlekken */
      g.strokeStyle = 'rgba(70,45,10,.30)'; g.lineWidth = 6;
      g.beginPath(); g.arc(c - 34, cy + 40, 46, 0.3, 5.6); g.stroke();
      g.strokeStyle = 'rgba(70,45,10,.20)'; g.lineWidth = 4;
      g.beginPath(); g.arc(c + 30, cy + 6, 34, 2.2, 6.0); g.stroke();
      g.fillStyle = 'rgba(0,30,10,.16)'; g.beginPath(); g.ellipse(c - 60, cy + 70, 34, 22, 0.5, 0, TAU); g.fill();
      /* een vouw door het karton */
      g.strokeStyle = 'rgba(255,255,255,.22)'; g.lineWidth = 2; g.beginPath(); g.moveTo(c - 96, cy - 66); g.lineTo(c + 40, cy + 112); g.stroke();
      g.strokeStyle = 'rgba(0,0,0,.20)'; g.beginPath(); g.moveTo(c - 93, cy - 68); g.lineTo(c + 43, cy + 110); g.stroke();
      /* glans van de drukinkt */
      g.fillStyle = 'rgba(255,255,255,.10)'; g.beginPath(); g.ellipse(c - 40, cy - 70, 60, 22, -0.5, 0, TAU); g.fill();
      g.restore();
      /* gerafelde rand: stukjes eruit */
      g.globalCompositeOperation = 'destination-out';
      for (i = 0; i < 26; i++) { var a = r() * TAU; g.beginPath(); g.arc(c + Math.cos(a) * (R + 2), cy + Math.sin(a) * (R + 2), 2 + r() * 4, 0, TAU); g.fill(); }
      /* de hap: een gescheurde wig */
      var px = c + 14, py = cy + 4, tand = [], n = 9;
      g.beginPath(); g.moveTo(px, py);
      for (i = 0; i <= n; i++) { var d = 14 + i * 13; tand.push([px + Math.cos(-bek) * d + (r() - 0.5) * 7, py + Math.sin(-bek) * d + (i % 2 ? 7 : -3) * (open ? 1 : 0.4)]); }
      for (i = 0; i <= n; i++) { g.lineTo(tand[i][0], tand[i][1]); }
      g.lineTo(px + Math.cos(-bek) * 170, py + Math.sin(-bek) * 170); g.lineTo(px + Math.cos(bek) * 170, py + Math.sin(bek) * 170);
      var onder = [];
      for (i = n; i >= 0; i--) { var e = 14 + i * 13; onder.push([px + Math.cos(bek) * e + (r() - 0.5) * 7, py + Math.sin(bek) * e - (i % 2 ? 7 : -3) * (open ? 1 : 0.4)]); }
      for (i = 0; i < onder.length; i++) { g.lineTo(onder[i][0], onder[i][1]); }
      g.closePath(); g.fill();
      g.globalCompositeOperation = 'source-atop';
      /* het vezelige witte karton langs de scheur */
      g.strokeStyle = '#efe8d2'; g.lineWidth = 7; g.lineJoin = 'round';
      g.beginPath(); g.moveTo(px, py); for (i = 0; i <= n; i++) { g.lineTo(tand[i][0], tand[i][1]); } g.stroke();
      g.beginPath(); g.moveTo(px, py); for (i = onder.length - 1; i >= 0; i--) { g.lineTo(onder[i][0], onder[i][1]); } g.stroke();
      g.strokeStyle = 'rgba(120,100,60,.5)'; g.lineWidth = 1.5;
      g.beginPath(); g.moveTo(px, py); for (i = 0; i <= n; i++) { g.lineTo(tand[i][0], tand[i][1] + 2); } g.stroke();
      g.globalCompositeOperation = 'source-over';
    };
  }
  BEELDEN.viltje = viltje(false);
  BEELDEN.viltje2 = viltje(true);

  function bier(kleur) {
    return function (g, s) {
      schaduw(g, s, 40);
      var donker = kleur === '#3a2a22';
      fles(g, 128, 244, 226, '#4a2c12', donker ? '#e8e2d6' : kleur, donker ? '#16120d' : '#d8b040');
      var gr = g.createRadialGradient(128, 130, 20, 128, 130, 120);
      gr.addColorStop(0, 'rgba(255,230,150,.28)'); gr.addColorStop(1, 'rgba(255,230,150,0)');
      g.fillStyle = gr; g.fillRect(0, 0, s, s);
    };
  }

  /* ---------- inrichting: toog, mensen, automaten, affiches ---------- */

  VLAKKEN.toog = function (g, s) {
    VLAKKEN.hout(g, s);
    g.fillStyle = 'rgba(20,10,3,.45)'; g.fillRect(0, 0, s, s);
    for (var i = 0; i < 2; i++) {
      g.fillStyle = '#6e4521'; g.fillRect(i * 128 + 12, 150, 104, 92);
      g.fillStyle = 'rgba(255,210,150,.18)'; g.fillRect(i * 128 + 12, 150, 104, 4);
      g.fillStyle = 'rgba(0,0,0,.4)'; g.fillRect(i * 128 + 12, 238, 104, 4);
    }
    g.fillStyle = '#d8b040'; g.fillRect(0, 226, s, 7);
    g.fillStyle = 'rgba(255,255,255,.35)'; g.fillRect(0, 226, s, 2);
  };
  VLAKKEN.toogblad = function (g, s) {
    var r = rng(61);
    g.fillStyle = '#3a2210'; g.fillRect(0, 0, s, s);
    g.strokeStyle = 'rgba(255,200,130,.12)';
    for (var i = 0; i < 40; i++) { var y = r() * s; g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(80, y + 6, 170, y - 6, s, y); g.stroke(); }
    g.strokeStyle = 'rgba(255,255,255,.14)'; g.lineWidth = 3;
    for (var k = 0; k < 4; k++) { g.beginPath(); g.arc(40 + r() * 180, 40 + r() * 180, 16, 0, TAU); g.stroke(); }
    g.fillStyle = '#d8b040'; g.fillRect(0, 0, s, 5); g.fillRect(0, s - 5, s, 5);
  };

  /* Een bezoeker. o.v = vrouw (smallere schouders, taille, heupen), anders man
     (brede schouders, hoekige kaak). Verder: haar (kort, kaal, lang, staart,
     knot, bob, krul), baard, snor, stoppels, bril, oorbel, rok of jurk. */
  function mens(o) {
    return function (g, s) {
      var v = !!o.v, sch = v ? 34 : 44, tail = v ? 25 : 37, heup = v ? 35 : 35, i;
      schaduw(g, s, 54);
      /* benen en schoenen */
      if (o.rok) {
        g.fillStyle = o.huid; g.fillRect(106, 200, 15, 44); g.fillRect(135, 200, 15, 44);
        g.fillStyle = o.rok; g.beginPath(); g.moveTo(128 - tail, 164); g.lineTo(128 + tail, 164); g.lineTo(128 + heup + 16, 214); g.lineTo(128 - heup - 16, 214); g.closePath(); g.fill();
        g.fillStyle = 'rgba(0,0,0,.18)'; g.fillRect(128 - heup - 12, 206, (heup + 12) * 2, 8);
      } else {
        g.fillStyle = o.broek || '#2b3140';
        if (v) { g.beginPath(); g.moveTo(128 - heup, 166); g.lineTo(128 + heup, 166); g.lineTo(153, 244); g.lineTo(133, 244); g.lineTo(128, 190); g.lineTo(123, 244); g.lineTo(103, 244); g.closePath(); g.fill(); }
        else { g.fillRect(98, 166, 27, 78); g.fillRect(131, 166, 27, 78); }
      }
      g.fillStyle = o.schoen || '#16120d';
      if (v) { g.fillRect(101, 240, 24, 8); g.fillRect(131, 240, 24, 8); if (o.hak) { g.fillRect(101, 246, 5, 6); g.fillRect(131, 246, 5, 6); } }
      else { g.fillRect(92, 240, 36, 11); g.fillRect(128, 240, 36, 11); }
      /* armen */
      g.strokeStyle = o.mouw ? o.shirt : o.huid; g.lineWidth = v ? 11 : 16; g.lineCap = 'round';
      g.beginPath(); g.moveTo(128 + sch - 4, 92); g.lineTo(188, 124); g.lineTo(180, 98); g.stroke();
      g.beginPath(); g.moveTo(128 - sch + 4, 92); g.lineTo(128 - sch - 10, 150); g.stroke();
      g.fillStyle = o.huid; g.beginPath(); g.arc(180, 96, v ? 6 : 8, 0, TAU); g.arc(128 - sch - 10, 152, v ? 6 : 8, 0, TAU); g.fill();
      if (o.glas !== false) {
        if (o.wijnglas) {
          g.fillStyle = 'rgba(230,245,255,.75)'; g.beginPath(); g.moveTo(166, 58); g.lineTo(192, 58); g.lineTo(184, 82); g.lineTo(174, 82); g.closePath(); g.fill();
          g.fillStyle = o.glas || '#f2a71b'; g.beginPath(); g.moveTo(169, 66); g.lineTo(189, 66); g.lineTo(184, 80); g.lineTo(174, 80); g.closePath(); g.fill();
          g.fillStyle = 'rgba(230,245,255,.8)'; g.fillRect(178, 82, 3, 12);
        } else {
          g.fillStyle = 'rgba(230,245,255,.75)'; g.fillRect(168, 60, 22, 34);
          g.fillStyle = o.glas || '#f2a71b'; g.fillRect(170, 70, 18, 22);
          g.fillStyle = '#fff'; g.fillRect(170, 64, 18, 7);
        }
      }
      /* bovenlijf */
      g.fillStyle = o.shirt; g.strokeStyle = 'rgba(0,0,0,.4)'; g.lineWidth = 2;
      g.beginPath();
      if (v) {
        g.moveTo(128 - sch + 6, 76); g.lineTo(128 + sch - 6, 76); g.lineTo(128 + sch + 4, 96); g.lineTo(128 + sch - 6, 104);
        g.quadraticCurveTo(128 + tail - 4, 132, 128 + tail, 146); g.quadraticCurveTo(128 + heup, 158, 128 + heup, 172);
        g.lineTo(128 - heup, 172); g.quadraticCurveTo(128 - heup, 158, 128 - tail, 146); g.quadraticCurveTo(128 - tail + 4, 132, 128 - sch + 6, 104);
        g.lineTo(128 - sch - 4, 96);
      } else {
        g.moveTo(128 - sch + 4, 74); g.lineTo(128 + sch - 4, 74); g.lineTo(128 + sch + 12, 106); g.lineTo(128 + sch - 6, 114);
        g.lineTo(128 + tail, 176); g.lineTo(128 - tail, 176); g.lineTo(128 - sch + 6, 114); g.lineTo(128 - sch - 12, 106);
      }
      g.closePath(); g.fill(); g.stroke();
      if (v) {
        /* halslijn en lichte welving */
        g.fillStyle = o.huid; g.beginPath(); g.moveTo(114, 76); g.quadraticCurveTo(128, 96, 142, 76); g.closePath(); g.fill();
        g.strokeStyle = 'rgba(0,0,0,.16)'; g.lineWidth = 2;
        g.beginPath(); g.arc(116, 108, 11, 0.5, 2.5); g.stroke(); g.beginPath(); g.arc(140, 108, 11, 0.6, 2.6); g.stroke();
      } else if (o.kraag) {
        g.fillStyle = o.kraag; g.beginPath(); g.moveTo(112, 74); g.lineTo(128, 92); g.lineTo(144, 74); g.lineTo(138, 70); g.lineTo(128, 82); g.lineTo(118, 70); g.closePath(); g.fill();
      }
      if (o.schort) { g.fillStyle = '#1b1509'; g.fillRect(128 - tail + 6, 108, (tail - 6) * 2, 86); g.fillStyle = '#f9b233'; g.font = 'bold 22px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('J*', 128, 150); }
      if (o.bloed) {
        /* F1RSTIES: zwart shirt, rode tekst F1RSTBLOOD, J*-logo en een rode bloeddruppel */
        g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillStyle = '#e0161b'; g.font = '900 ' + (v ? 10 : 12.5) + 'px sans-serif'; g.fillText('F1RSTBLOOD', 128, v ? 124 : 96);
        g.fillStyle = '#f6ecd8'; g.font = '900 ' + (v ? 22 : 30) + 'px sans-serif'; g.fillText('J*', v ? 122 : 120, v ? 146 : 128);
        var dx = v ? 144 : 150, dy = v ? 134 : 112, dk = v ? 0.72 : 1;
        g.fillStyle = '#e0161b'; g.beginPath(); g.moveTo(dx, dy); g.bezierCurveTo(dx + 12 * dk, dy + 18 * dk, dx + 10 * dk, dy + 30 * dk, dx, dy + 30 * dk); g.bezierCurveTo(dx - 10 * dk, dy + 30 * dk, dx - 12 * dk, dy + 18 * dk, dx, dy); g.fill();
        if (!v) { g.fillRect(104, 152, 48, 3); }
      }
      if (o.tekst) {
        g.fillStyle = o.inkt; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.font = '900 ' + (o.tekst.length > 5 ? 13 : (v ? 20 : 26)) + 'px sans-serif';
        g.fillText(o.tekst, 128, o.tekstY || (v ? 134 : 118));
      }
      /* haar dat achter het hoofd valt */
      g.fillStyle = o.haar;
      if (o.kapsel === 'lang') { g.beginPath(); g.moveTo(98, 40); g.quadraticCurveTo(90, 100, 100, 128); g.lineTo(156, 128); g.quadraticCurveTo(166, 100, 158, 40); g.closePath(); g.fill(); }
      if (o.kapsel === 'krul') { for (i = 0; i < 9; i++) { g.beginPath(); g.arc(98 + (i % 3) * 30 + (i > 5 ? 0 : 0), 30 + Math.floor(i / 3) * 24, 17, 0, TAU); g.fill(); } }
      if (o.kapsel === 'staart') { g.beginPath(); g.moveTo(150, 30); g.quadraticCurveTo(186, 44, 172, 104); g.quadraticCurveTo(160, 84, 152, 54); g.closePath(); g.fill(); }
      if (o.kapsel === 'knot') { g.beginPath(); g.arc(128, 8, 13, 0, TAU); g.fill(); }
      /* hals en hoofd */
      g.fillStyle = o.huid; g.fillRect(v ? 121 : 117, 60, v ? 14 : 22, 18);
      g.beginPath();
      if (v) { g.ellipse(128, 42, 23, 27, 0, 0, TAU); }
      else { g.moveTo(102, 30); g.quadraticCurveTo(102, 14, 128, 14); g.quadraticCurveTo(154, 14, 154, 30); g.lineTo(153, 50); g.quadraticCurveTo(150, 68, 128, 70); g.quadraticCurveTo(106, 68, 103, 50); g.closePath(); }
      g.fill();
      g.fillStyle = o.huid; g.beginPath(); g.arc(v ? 105 : 101, 44, 4, 0, TAU); g.arc(v ? 151 : 155, 44, 4, 0, TAU); g.fill();
      /* haar bovenop */
      g.fillStyle = o.haar;
      if (o.pet) { g.beginPath(); g.arc(128, 34, 27, Math.PI, 0); g.fill(); g.fillRect(126, 28, 42, 8); }
      else if (o.kapsel === 'kaal') { /* niets */ }
      else if (o.kapsel === 'bob') { g.beginPath(); g.arc(128, 36, 28, Math.PI, 0); g.fill(); g.fillRect(100, 34, 11, 34); g.fillRect(145, 34, 11, 34); g.beginPath(); g.moveTo(104, 30); g.quadraticCurveTo(128, 46, 152, 30); g.lineTo(152, 22); g.lineTo(104, 22); g.closePath(); g.fill(); }
      else if (o.kapsel === 'lang' || o.kapsel === 'staart' || o.kapsel === 'knot') { g.beginPath(); g.arc(128, 36, 26, Math.PI, 0); g.fill(); g.beginPath(); g.moveTo(102, 36); g.quadraticCurveTo(112, 22, 136, 24); g.quadraticCurveTo(150, 26, 154, 40); g.lineTo(154, 30); g.lineTo(102, 28); g.closePath(); g.fill(); }
      else if (o.kapsel === 'krul') { for (i = 0; i < 5; i++) { g.beginPath(); g.arc(104 + i * 12, 20 + (i % 2) * 4, 11, 0, TAU); g.fill(); } }
      else { g.beginPath(); g.arc(128, 32, 27, Math.PI * 1.02, -0.06); g.fill(); g.fillRect(101, 28, 6, 14); g.fillRect(149, 28, 6, 14); }
      /* gezicht */
      if (o.stoppels) { g.fillStyle = 'rgba(40,30,20,.28)'; g.beginPath(); g.moveTo(104, 48); g.quadraticCurveTo(128, 80, 152, 48); g.quadraticCurveTo(128, 62, 104, 48); g.fill(); }
      if (o.baard) { g.fillStyle = o.haar; g.beginPath(); g.moveTo(103, 44); g.quadraticCurveTo(104, 78, 128, 80); g.quadraticCurveTo(152, 78, 153, 44); g.quadraticCurveTo(140, 56, 128, 54); g.quadraticCurveTo(116, 56, 103, 44); g.fill(); }
      g.fillStyle = '#16120d'; g.beginPath(); g.arc(118, 42, v ? 3.4 : 3, 0, TAU); g.arc(138, 42, v ? 3.4 : 3, 0, TAU); g.fill();
      g.strokeStyle = v ? '#16120d' : o.haar === '#f4efe2' ? '#8a8a8a' : '#2a1a10'; g.lineCap = 'round';
      if (v) {
        g.lineWidth = 1.6; g.beginPath(); g.moveTo(113, 39); g.lineTo(110, 36); g.moveTo(143, 39); g.lineTo(146, 36); g.stroke();
        g.lineWidth = 1.6; g.beginPath(); g.arc(118, 40, 7, Math.PI * 1.15, Math.PI * 1.85); g.stroke(); g.beginPath(); g.arc(138, 40, 7, Math.PI * 1.15, Math.PI * 1.85); g.stroke();
        g.fillStyle = o.lip || '#c0392b'; g.beginPath(); g.ellipse(128, 56, 7, 3.2, 0, 0, TAU); g.fill();
        g.fillStyle = 'rgba(224,90,90,.3)'; g.beginPath(); g.arc(110, 50, 5, 0, TAU); g.arc(146, 50, 5, 0, TAU); g.fill();
      } else {
        g.lineWidth = 4; g.beginPath(); g.moveTo(111, 34); g.lineTo(123, 35); g.moveTo(133, 35); g.lineTo(145, 34); g.stroke();
        g.strokeStyle = o.baard ? '#f6ecd8' : '#7a3a2a'; g.lineWidth = 2.5; g.beginPath(); g.arc(128, 52, 8, 0.25, Math.PI - 0.25); g.stroke();
        g.strokeStyle = 'rgba(0,0,0,.25)'; g.lineWidth = 2; g.beginPath(); g.moveTo(128, 42); g.lineTo(125, 50); g.lineTo(130, 50); g.stroke();
      }
      if (o.snor) { g.fillStyle = o.haar; g.beginPath(); g.moveTo(128, 50); g.quadraticCurveTo(114, 48, 108, 58); g.quadraticCurveTo(120, 58, 128, 54); g.quadraticCurveTo(136, 58, 148, 58); g.quadraticCurveTo(142, 48, 128, 50); g.fill(); }
      if (o.bril) { g.strokeStyle = '#16120d'; g.lineWidth = 2.5; g.beginPath(); g.arc(118, 42, 8, 0, TAU); g.stroke(); g.beginPath(); g.arc(138, 42, 8, 0, TAU); g.stroke(); g.beginPath(); g.moveTo(126, 42); g.lineTo(130, 42); g.stroke(); }
      if (o.oorbel) { g.fillStyle = '#f9b233'; g.beginPath(); g.arc(104, 52, 3.5, 0, TAU); g.arc(152, 52, 3.5, 0, TAU); g.fill(); }
      if (o.ketting) { g.strokeStyle = '#f9b233'; g.lineWidth = 2; g.beginPath(); g.arc(128, 74, 12, 0.3, Math.PI - 0.3); g.stroke(); }
    };
  }
  /* drie mannen en drie vrouwen als bezoekers */
  BEELDEN.bezoeker1 = mens({ shirt: '#3b6ea8', huid: '#e7b48c', haar: '#3a2412', glas: '#f2c23a', stoppels: true, kraag: '#2c5586' });
  BEELDEN.bezoeker2 = mens({ v: true, shirt: '#8a2f3c', huid: '#c98a62', haar: '#16120d', kapsel: 'lang', glas: '#7a1f2c', wijnglas: true, rok: '#22252d', oorbel: true, hak: true });
  BEELDEN.bezoeker3 = mens({ shirt: '#4d6b3a', huid: '#f0c8a4', haar: '#b9b4a6', baard: true, glas: '#d9661f', tekst: 'J*', inkt: '#f9b233', broek: '#4a3c2a' });
  BEELDEN.bezoeker4 = mens({ v: true, shirt: '#e2a03a', huid: '#f0c8a4', haar: '#b5532a', kapsel: 'staart', glas: '#f2c23a', broek: '#2f4b7a', bril: true, lip: '#b8433a' });
  BEELDEN.bezoeker5 = mens({ shirt: '#b9532f', huid: '#8a5a3c', haar: '#16120d', kapsel: 'kaal', snor: true, glas: '#3a2a22', broek: '#2b3140', mouw: true });
  BEELDEN.bezoeker6 = mens({ v: true, shirt: '#2f7d6b', huid: '#8a5a3c', haar: '#1b1410', kapsel: 'krul', glas: '#f2a71b', rok: '#2f7d6b', ketting: true, oorbel: true, lip: '#a3324a', hak: true });
  BEELDEN.bezoeker7 = mens({ v: true, shirt: '#d7cfe6', huid: '#e7b48c', haar: '#e9d48a', kapsel: 'bob', glas: '#e2579a', wijnglas: true, broek: '#3a3d42', lip: '#d0506a' });
  BEELDEN.bezoeker8 = mens({ shirt: '#23262a', huid: '#e7b48c', haar: '#7a4a22', kapsel: 'lang', snor: true, stoppels: true, glas: '#f2a71b', tekst: 'METAL', tekstY: 148, inkt: '#e9ece6', broek: '#16120d' });
  BEELDEN.f1rstie = mens({ shirt: '#0c0c0e', huid: '#e7b48c', haar: '#16120d', pet: true, bloed: true, glas: '#b3261e', broek: '#1b1c20', stoppels: true });
  BEELDEN.f1rstie2 = mens({ v: true, shirt: '#0c0c0e', huid: '#f0c8a4', haar: '#c0261a', kapsel: 'staart', bloed: true, glas: '#b3261e', broek: '#1b1c20', oorbel: true, lip: '#c0261a', mouw: true });
  BEELDEN.barman = mens({ shirt: '#f4efe2', huid: '#d9a27a', haar: '#16120d', baard: true, schort: true, glas: false, mouw: true });
  BEELDEN.barvrouw = mens({ v: true, shirt: '#f4efe2', huid: '#c98a62', haar: '#3a2412', kapsel: 'knot', schort: true, glas: false, mouw: true, oorbel: true });

  BEELDEN.tafel = function (g, s) {
    schaduw(g, s, 70);
    g.fillStyle = '#2a2622'; g.fillRect(120, 96, 16, 140); g.fillRect(84, 232, 88, 12);
    g.fillStyle = '#6e4521'; g.beginPath(); g.ellipse(128, 92, 92, 22, 0, 0, TAU); g.fill();
    g.fillStyle = '#8a5a2c'; g.beginPath(); g.ellipse(128, 86, 92, 22, 0, 0, TAU); g.fill();
    var glas = function (x, vol, kleur) {
      g.fillStyle = 'rgba(230,245,255,.7)'; g.fillRect(x, 44, 24, 40);
      g.fillStyle = kleur; g.fillRect(x + 2, 44 + (1 - vol) * 36, 20, vol * 36 + 2);
      g.fillStyle = '#fff'; g.fillRect(x + 2, 40 + (1 - vol) * 36, 20, 6);
    };
    glas(78, 0.8, '#f2a71b'); glas(118, 0.4, '#3a2a22'); glas(156, 0.65, '#f2c23a');
    g.fillStyle = '#1f8a45'; g.beginPath(); g.ellipse(196, 84, 14, 5, 0, 0, TAU); g.fill();
  };
  BEELDEN.glazen = function (g, s) {
    for (var i = 0; i < 3; i++) {
      var x = 34 + i * 70;
      g.fillStyle = 'rgba(230,245,255,.75)'; g.fillRect(x, 90, 50, 150);
      g.fillStyle = i === 1 ? '#3a2a22' : '#f2a71b'; g.fillRect(x + 5, 130, 40, 106);
      g.fillStyle = '#fff'; g.fillRect(x + 5, 112, 40, 20);
    }
  };

  function automaat(kleur, kop, onder, blik) {
    return function (g, s) {
      schaduw(g, s, 74);
      g.fillStyle = '#16120d'; g.fillRect(52, 6, 152, 244);
      g.fillStyle = kleur; g.fillRect(58, 12, 140, 232);
      g.fillStyle = 'rgba(255,255,255,.14)'; g.fillRect(58, 12, 12, 232);
      g.fillStyle = '#0d0b08'; g.fillRect(70, 62, 86, 118);
      for (var y = 0; y < 3; y++) {
        for (var x = 0; x < 4; x++) {
          g.fillStyle = blik[(x + y) % blik.length]; g.fillRect(76 + x * 20, 68 + y * 37, 14, 28);
          g.fillStyle = 'rgba(255,255,255,.45)'; g.fillRect(78 + x * 20, 70 + y * 37, 3, 24);
        }
        g.fillStyle = '#3a3d42'; g.fillRect(70, 98 + y * 37, 86, 4);
      }
      g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '900 30px sans-serif'; g.fillText(kop, 128, 38);
      g.font = 'bold 12px sans-serif'; g.fillText(onder, 113, 194);
      g.fillStyle = '#d7e0e6'; g.fillRect(166, 70, 22, 44);
      g.fillStyle = '#35e07a'; g.fillRect(170, 76, 14, 8);
      g.fillStyle = '#16120d'; for (var k = 0; k < 6; k++) { g.fillRect(170 + (k % 2) * 8, 90 + Math.floor(k / 2) * 7, 5, 4); }
      g.fillStyle = '#0d0b08'; g.fillRect(74, 206, 108, 26);
      g.fillStyle = 'rgba(255,255,255,.2)'; g.fillRect(74, 206, 108, 4);
    };
  }
  BEELDEN.automaat00 = automaat('#1d5f8a', '0,0', 'ALCOHOLVRIJ', ['#e9ece6', '#9fc4dd', '#f2c23a']);
  BEELDEN.automaatsoda = automaat('#c0261a', 'SODA', 'IJSKOUD', ['#f36a12', '#35b45a', '#e2579a', '#f2e23a']);

  BEELDEN.bbq = function (g, s) {
    schaduw(g, s, 80);
    g.strokeStyle = '#16120d'; g.lineWidth = 9; g.lineCap = 'round';
    g.beginPath(); g.moveTo(86, 150); g.lineTo(66, 246); g.moveTo(170, 150); g.lineTo(190, 246); g.moveTo(128, 156); g.lineTo(128, 246); g.stroke();
    g.fillStyle = '#16120d'; g.beginPath(); g.arc(128, 130, 86, 0, Math.PI); g.fill();
    g.fillStyle = '#2a2622'; g.beginPath(); g.ellipse(128, 130, 86, 20, 0, 0, TAU); g.fill();
    var gr = g.createRadialGradient(128, 130, 4, 128, 130, 80);
    gr.addColorStop(0, '#ffd27a'); gr.addColorStop(0.5, '#f36a12'); gr.addColorStop(1, '#5a1206');
    g.fillStyle = gr; g.beginPath(); g.ellipse(128, 130, 76, 15, 0, 0, TAU); g.fill();
    g.strokeStyle = '#b9c4cc'; g.lineWidth = 2;
    for (var i = -3; i <= 3; i++) { g.beginPath(); g.moveTo(128 + i * 20, 116); g.lineTo(128 + i * 20, 144); g.stroke(); }
    for (var k = 0; k < 3; k++) {
      g.fillStyle = '#8a3b1d'; g.beginPath(); g.ellipse(88 + k * 40, 122, 17, 7, -0.2, 0, TAU); g.fill();
      g.strokeStyle = 'rgba(0,0,0,.5)'; g.beginPath(); g.moveTo(78 + k * 40, 120); g.lineTo(98 + k * 40, 124); g.stroke();
    }
    g.fillStyle = 'rgba(230,230,230,.28)';
    g.beginPath(); g.arc(108, 80, 18, 0, TAU); g.arc(140, 54, 24, 0, TAU); g.arc(118, 24, 20, 0, TAU); g.fill();
  };
  BEELDEN.jukebox = function (g, s) {
    schaduw(g, s, 78);
    g.fillStyle = '#3a1a10'; g.beginPath(); g.moveTo(50, 250); g.lineTo(50, 100); g.quadraticCurveTo(50, 12, 128, 12); g.quadraticCurveTo(206, 12, 206, 100); g.lineTo(206, 250); g.closePath(); g.fill();
    var boog = ['#e0241b', '#f9b233', '#35e07a', '#3b8be0'];
    for (var i = 0; i < 4; i++) { g.strokeStyle = boog[i]; g.lineWidth = 7; g.beginPath(); g.arc(128, 104, 74 - i * 9, Math.PI, 0); g.stroke(); }
    g.fillStyle = '#0d0b08'; g.beginPath(); g.arc(128, 104, 38, Math.PI, 0); g.fill(); g.fillRect(90, 104, 76, 20);
    g.fillStyle = '#16120d'; g.beginPath(); g.arc(128, 104, 26, 0, TAU); g.fill();
    g.fillStyle = '#f9b233'; g.beginPath(); g.arc(128, 104, 9, 0, TAU); g.fill();
    g.fillStyle = '#f4efe2'; g.fillRect(74, 134, 108, 30);
    g.fillStyle = '#16120d'; g.font = '900 15px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('METAL · ROCK', 128, 150);
    g.fillStyle = '#b06a10'; g.fillRect(70, 176, 116, 62);
    g.fillStyle = '#16120d'; for (var k = 0; k < 8; k++) { g.fillRect(76 + k * 14, 182, 6, 50); }
    g.fillStyle = '#e0241b'; g.beginPath(); g.arc(190, 150, 6, 0, TAU); g.fill();
  };
  BEELDEN.flipper = function (g, s) {
    schaduw(g, s, 84);
    g.fillStyle = '#16120d'; g.fillRect(62, 170, 12, 78); g.fillRect(182, 170, 12, 78);
    g.fillStyle = '#27304f'; g.fillRect(58, 6, 140, 84);
    g.fillStyle = '#f9b233'; g.font = '900 34px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('J*', 128, 36);
    g.fillStyle = '#fff'; g.font = 'bold 15px sans-serif'; g.fillText('TILT 000420', 128, 70);
    g.fillStyle = '#8a2f3c'; g.beginPath(); g.moveTo(48, 180); g.lineTo(208, 180); g.lineTo(196, 92); g.lineTo(60, 92); g.closePath(); g.fill();
    g.fillStyle = '#1f8a45'; g.beginPath(); g.moveTo(58, 172); g.lineTo(198, 172); g.lineTo(188, 100); g.lineTo(68, 100); g.closePath(); g.fill();
    var bump = ['#e0241b', '#f9b233', '#3b8be0'];
    for (var i = 0; i < 3; i++) { g.fillStyle = bump[i]; g.beginPath(); g.ellipse(98 + i * 30, 122 + (i % 2) * 12, 11, 7, 0, 0, TAU); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.ellipse(98 + i * 30, 121 + (i % 2) * 12, 5, 3, 0, 0, TAU); g.fill(); }
    g.strokeStyle = '#f4efe2'; g.lineWidth = 5; g.lineCap = 'round';
    g.beginPath(); g.moveTo(96, 160); g.lineTo(120, 166); g.moveTo(160, 160); g.lineTo(136, 166); g.stroke();
    g.fillStyle = '#d7e0e6'; g.beginPath(); g.arc(150, 144, 5, 0, TAU); g.fill();
    g.fillStyle = '#16120d'; g.fillRect(44, 180, 168, 14);
    g.fillStyle = '#e0241b'; g.beginPath(); g.arc(52, 187, 5, 0, TAU); g.arc(204, 187, 5, 0, TAU); g.fill();
  };
  BEELDEN.dart = function (g, s) {
    var c = 128, ring = [[118, '#16120d'], [104, '#1f8a45'], [96, '#f4efe2'], [64, '#c0261a'], [56, '#f4efe2'], [20, '#1f8a45'], [9, '#c0261a']];
    g.fillStyle = '#3a2412'; g.fillRect(2, 2, 252, 252);
    for (var i = 0; i < ring.length; i++) { g.fillStyle = ring[i][1]; g.beginPath(); g.arc(c, c, ring[i][0], 0, TAU); g.fill(); }
    for (var k = 0; k < 20; k++) {
      var a = k / 20 * TAU;
      if (k % 2) { g.fillStyle = 'rgba(22,18,13,.82)'; g.beginPath(); g.moveTo(c, c); g.arc(c, c, 96, a, a + TAU / 20); g.closePath(); g.fill(); }
    }
    g.fillStyle = '#1f8a45'; g.beginPath(); g.arc(c, c, 20, 0, TAU); g.fill();
    g.fillStyle = '#c0261a'; g.beginPath(); g.arc(c, c, 9, 0, TAU); g.fill();
    g.strokeStyle = '#d8b040'; g.lineWidth = 4; g.beginPath(); g.moveTo(150, 96); g.lineTo(196, 50); g.stroke();
    g.fillStyle = '#f9b233'; g.beginPath(); g.moveTo(196, 50); g.lineTo(214, 44); g.lineTo(204, 62); g.closePath(); g.fill();
  };

  /* een wachtbank op het perron */
  BEELDEN.bank = function (g, s) {
    schaduw(g, s, 100);
    g.fillStyle = '#2a2d31'; g.fillRect(40, 150, 10, 96); g.fillRect(206, 150, 10, 96); g.fillRect(30, 240, 30, 8); g.fillRect(196, 240, 30, 8);
    for (var i = 0; i < 4; i++) {
      g.fillStyle = '#17643c'; g.fillRect(30 + i * 50, 96, 46, 60);
      g.fillStyle = '#1f8250'; g.fillRect(30 + i * 50, 96, 46, 8);
      g.fillStyle = '#12502f'; g.fillRect(28 + i * 50, 156, 50, 26);
      g.fillStyle = '#1f8250'; g.fillRect(28 + i * 50, 156, 50, 6);
    }
    g.fillStyle = '#55585e'; g.fillRect(26, 180, 204, 8);
    /* een vergeten krant */
    g.fillStyle = '#e9e4cf'; g.beginPath(); g.moveTo(140, 150); g.lineTo(176, 146); g.lineTo(180, 158); g.lineTo(144, 162); g.closePath(); g.fill();
    g.fillStyle = '#55585e'; g.fillRect(148, 152, 22, 2); g.fillRect(150, 156, 18, 1.5);
  };
  /* een leeg, gedeukt blikje dat over het perron ratelt */
  BEELDEN.blikje = function (g, s) {
    schaduw(g, s, 60);
    var gr = g.createLinearGradient(70, 0, 190, 0);
    gr.addColorStop(0, '#6d757b'); gr.addColorStop(0.3, '#e3e7ea'); gr.addColorStop(0.6, '#aab1b6'); gr.addColorStop(1, '#4c5257');
    g.fillStyle = gr; g.strokeStyle = '#23262a'; g.lineWidth = 4; g.lineJoin = 'round';
    g.beginPath(); g.moveTo(78, 60); g.lineTo(178, 52); g.lineTo(186, 120); g.lineTo(168, 150); g.lineTo(184, 236); g.lineTo(76, 240); g.lineTo(88, 160); g.lineTo(68, 124); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = '#c9ced1'; g.beginPath(); g.ellipse(128, 56, 51, 12, -0.07, 0, TAU); g.fill(); g.stroke();
    g.fillStyle = '#16181b'; g.beginPath(); g.ellipse(134, 55, 16, 6, -0.07, 0, TAU); g.fill();
    g.fillStyle = '#f2c21a'; g.beginPath(); g.moveTo(74, 96); g.lineTo(184, 90); g.lineTo(186, 120); g.lineTo(170, 146); g.lineTo(86, 150); g.lineTo(68, 124); g.closePath(); g.fill();
    g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = 3; g.beginPath(); g.moveTo(88, 160); g.lineTo(168, 150); g.moveTo(100, 200); g.lineTo(150, 180); g.stroke();
    g.fillStyle = '#fff'; g.beginPath(); g.arc(108, 116, 13, 0, TAU); g.arc(150, 114, 13, 0, TAU); g.fill();
    g.fillStyle = '#16181b'; g.beginPath(); g.arc(111, 118, 6, 0, TAU); g.arc(147, 116, 6, 0, TAU); g.fill();
    g.strokeStyle = '#16181b'; g.lineWidth = 6; g.lineCap = 'round'; g.beginPath(); g.moveTo(92, 100); g.lineTo(120, 106); g.moveTo(166, 98); g.lineTo(138, 104); g.stroke();
    g.fillStyle = '#16181b'; g.beginPath(); g.moveTo(100, 196); g.lineTo(158, 190); g.lineTo(150, 214); g.lineTo(108, 216); g.closePath(); g.fill();
    g.fillStyle = '#fff'; for (var i = 0; i < 4; i++) { g.beginPath(); g.moveTo(106 + i * 12, 196); g.lineTo(112 + i * 12, 206); g.lineTo(118 + i * 12, 195); g.fill(); }
  };
  /* het bord met vertrektijden */
  BEELDEN.vertrek = function (g, s) {
    g.fillStyle = '#2a2d31'; g.fillRect(122, 0, 12, 40);
    g.fillStyle = '#0c0c0e'; g.fillRect(16, 36, 224, 150);
    g.fillStyle = '#16181b'; g.fillRect(22, 42, 212, 138);
    g.textAlign = 'left'; g.textBaseline = 'middle';
    g.fillStyle = '#f2c21a'; g.font = 'bold 19px monospace'; g.fillText('SPOOR 1', 32, 60);
    g.fillStyle = '#ffb648'; g.font = 'bold 17px monospace';
    g.fillText('00:31  ZUIDPLEIN', 32, 90); g.fillText('--:--  RIJDT NIET', 32, 116);
    g.fillStyle = '#ff5a48'; g.fillText('LAATSTE RONDE', 32, 146);
    g.fillStyle = '#ffb648'; g.font = 'bold 13px monospace'; g.fillText('LET OP: ROLLENDE FUSTEN', 32, 168);
  };

  function affiche(achter, rand, teken) {
    return function (g, s) {
      g.fillStyle = rand; g.fillRect(28, 0, 200, 256);
      g.fillStyle = achter; g.fillRect(36, 8, 184, 240);
      g.textAlign = 'center'; g.textBaseline = 'middle';
      teken(g);
      g.fillStyle = 'rgba(255,255,255,.06)'; g.fillRect(36, 8, 60, 240);
    };
  }
  function regels(g, tekst, y, maat, kleur, hoog) {
    g.fillStyle = kleur; g.font = '900 ' + maat + 'px sans-serif';
    tekst.forEach(function (r, i) { g.fillText(r, 128, y + i * (hoog || maat * 1.05)); });
  }
  BEELDEN.poster1 = affiche('#16120d', '#f9b233', function (g) {
    regels(g, ['J*'], 78, 110, '#f9b233'); regels(g, ['JELSTER'], 160, 30, '#f6ecd8'); regels(g, ['BROUWERIJ', 'PROEVERIJ OPEN'], 196, 15, '#f9b233', 20);
  });
  BEELDEN.poster2 = affiche('#1d1d22', '#c0261a', function (g) {
    regels(g, ['METAL', 'NIGHT'], 56, 46, '#f4efe2', 46);
    ster(g, 128, 150, 34, '#c0261a');
    regels(g, ['ELKE VRIJDAG', 'IN DE PROEVERIJ'], 204, 15, '#f9b233', 20);
  });
  BEELDEN.poster3 = affiche('#f36a12', '#ffffff', function (g) {
    regels(g, ['ORANGE', 'IS THE', 'NEW WIT'], 60, 34, '#ffffff', 40); fles(g, 128, 240, 84, '#4a2c12', '#ffffff');
  });
  BEELDEN.poster4 = affiche('#0c0c0e', '#e0161b', function (g) {
    regels(g, ['F1RSTBLOOD'], 44, 27, '#e0161b'); regels(g, ['J*'], 112, 84, '#f6ecd8');
    g.fillStyle = '#e0161b'; g.beginPath(); g.moveTo(182, 76); g.bezierCurveTo(206, 112, 202, 136, 182, 136); g.bezierCurveTo(162, 136, 158, 112, 182, 76); g.fill();
    regels(g, ['JELSTER F1RSTIES', 'ALTIJD ALS EERSTE', 'AAN DE TAP'], 186, 15, '#e0161b', 21);
  });
  /* een eigen lijnenkaart van de metro */
  BEELDEN.poster7 = affiche('#f4f1e4', '#2a2d31', function (g) {
    regels(g, ['METRO'], 34, 26, '#16181b'); regels(g, ['ROTTERDAM'], 58, 14, '#17643c');
    g.lineWidth = 7; g.lineCap = 'round'; g.lineJoin = 'round';
    var lijn = function (k, pts) { g.strokeStyle = k; g.beginPath(); g.moveTo(pts[0], pts[1]); for (var i = 2; i < pts.length; i += 2) { g.lineTo(pts[i], pts[i + 1]); } g.stroke(); };
    lijn('#b3201c', [58, 92, 128, 130, 128, 214]); lijn('#1e6fb5', [50, 150, 128, 130, 206, 120]); lijn('#f2c21a', [70, 206, 128, 170, 200, 176]); lijn('#17643c', [128, 130, 190, 86]);
    [[58, 92], [128, 130], [128, 214], [50, 150], [206, 120], [70, 206], [128, 170], [200, 176], [190, 86]].forEach(function (c) { g.fillStyle = '#fff'; g.strokeStyle = '#16181b'; g.lineWidth = 2.5; g.beginPath(); g.arc(c[0], c[1], 6, 0, TAU); g.fill(); g.stroke(); });
    g.fillStyle = '#16181b'; g.font = 'bold 10px sans-serif'; g.fillText('BEURS', 158, 142); g.fillText('BLAAK', 218, 106); g.fillText('ZUIDPLEIN', 128, 232);
  });
  BEELDEN.poster8 = affiche('#16181b', '#f2c21a', function (g) {
    regels(g, ['LAATSTE', 'METRO'], 54, 38, '#f2c21a', 40); regels(g, ['00:31'], 150, 58, '#f4f1e4');
    regels(g, ['MIS HEM NIET.', 'ER RIJDT VANNACHT', 'NIETS ANDERS.'], 196, 13, '#f2c21a', 17);
  });
  BEELDEN.poster5 = affiche('#e9d9a6', '#3a2a10', function (g) {
    regels(g, ['DOOR', 'JELLE', 'VOOR', 'JELLE'], 46, 36, '#3a2a10', 42); regels(g, ['BLOND'], 226, 20, '#b06a10');
  });
  BEELDEN.poster6 = affiche('#27304f', '#f2d98a', function (g) {
    regels(g, ['STOP!'], 56, 52, '#f9b233'); regels(g, ['HAMMER', 'TIME'], 116, 36, '#f6ecd8', 40);
    regels(g, ['BIONIC BLACKSMITH', 'BLACK IPA'], 204, 14, '#f2d98a', 20);
  });

  function beeld(naam) {
    var key = 'b:' + naam;
    if (!cache[key]) {
      var fn = BEELDEN[naam];
      if (!fn && naam.indexOf('bier') === 0) { fn = bier(LR.BIEREN[naam.slice(4)].kleur); }
      cache[key] = mk(256, fn || BEELDEN.wit, naam === 'wit' ? 1 : K_BEELD);
      if (!PLAT.test(naam)) { diepte(cache[key]); }
    }
    return cache[key];
  }

  /* De hand met het wapen, zoals je die onder in beeld ziet. */
  function hand(wapen, trui) {
    return diepte(mk(512, function (g, s) {
      g.save(); g.translate(300, 330); g.rotate(-0.28);
      if (wapen === 1) { opener(g, 0, 40, 210, 96, '#f9b233'); }
      if (wapen === 2) {
        opener(g, 0, 40, 300, 110, '#c9d2d8');
        dop(g, 0, -262, 40, '#d8b040');
      }
      if (wapen === 3) {
        g.fillStyle = '#b9c4cc'; g.strokeStyle = 'rgba(0,0,0,.55)'; g.lineWidth = 5;
        g.beginPath(); g.rect(-22, -250, 44, 300); g.fill(); g.stroke();
        g.beginPath(); g.arc(0, -262, 66, 0, TAU); g.fill(); g.stroke();
        g.globalCompositeOperation = 'destination-out'; g.beginPath(); g.arc(0, -284, 32, 0, TAU); g.fill();
        g.globalCompositeOperation = 'source-over';
      }
      if (wapen === 4) {
        var gr = g.createLinearGradient(-60, 0, 60, 0);
        gr.addColorStop(0, '#5a6670'); gr.addColorStop(0.4, '#eef4f7'); gr.addColorStop(1, '#4a555e');
        g.fillStyle = gr; g.beginPath(); g.moveTo(-58, 60); g.lineTo(-58, -170); g.quadraticCurveTo(-58, -230, -18, -236);
        g.lineTo(18, -236); g.quadraticCurveTo(58, -230, 58, -170); g.lineTo(58, 60); g.closePath(); g.fill();
        g.fillStyle = '#1b1509'; g.fillRect(-18, -280, 36, 46); g.fillRect(-10, -306, 20, 28);
        g.fillStyle = '#2f7dd0'; g.fillRect(-58, -150, 116, 70);
        g.fillStyle = '#fff'; g.font = 'bold 40px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('CO2', 0, -114);
      }
      /* de vuist */
      g.fillStyle = '#e7b48c'; g.strokeStyle = 'rgba(70,35,15,.6)'; g.lineWidth = 5;
      g.beginPath(); g.ellipse(0, 40, 74, 62, 0, 0, TAU); g.fill(); g.stroke();
      for (var i = 0; i < 4; i++) { g.beginPath(); g.ellipse(-48 + i * 32, 2, 19, 26, 0, 0, TAU); g.fill(); g.stroke(); }
      g.beginPath(); g.ellipse(-70, 44, 24, 34, 0.5, 0, TAU); g.fill(); g.stroke();
      /* de mouw van de trui */
      g.fillStyle = trui.kleur; g.strokeStyle = 'rgba(0,0,0,.5)';
      g.beginPath(); g.moveTo(-72, 84); g.lineTo(72, 84); g.lineTo(150, 420); g.lineTo(-110, 420); g.closePath(); g.fill(); g.stroke();
      g.fillStyle = 'rgba(0,0,0,.22)'; g.fillRect(-78, 84, 156, 26);
      g.fillStyle = trui.inkt; g.font = 'bold 44px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('J*', 14, 190);
      g.restore();
    }, GROOT ? 2 : 1));
  }

  /* De speler in de kleedkamer: een figuur met de gekozen trui en spreuk. */
  function pop(trui, op) {
    return mk(op ? 512 : 256, function (g, s) {
      var k = s / 256;
      g.scale(k, k);
      g.fillStyle = '#2b3140'; g.fillRect(92, 188, 30, 64); g.fillRect(134, 188, 30, 64);
      g.fillStyle = trui.kleur; g.strokeStyle = 'rgba(0,0,0,.45)'; g.lineWidth = 2;
      g.beginPath(); g.moveTo(78, 84); g.lineTo(178, 84); g.lineTo(222, 150); g.lineTo(198, 166); g.lineTo(176, 132);
      g.lineTo(176, 200); g.lineTo(80, 200); g.lineTo(80, 132); g.lineTo(58, 166); g.lineTo(34, 150); g.closePath(); g.fill(); g.stroke();
      g.fillStyle = 'rgba(0,0,0,.2)'; g.fillRect(80, 190, 96, 10);
      g.fillStyle = '#e7b48c'; g.beginPath(); g.arc(128, 52, 30, 0, TAU); g.fill();
      g.beginPath(); g.arc(46, 160, 11, 0, TAU); g.arc(210, 160, 11, 0, TAU); g.fill();
      g.fillStyle = '#3a2412'; g.beginPath(); g.arc(128, 42, 31, Math.PI, 0); g.fill();
      g.fillStyle = '#16120d'; g.beginPath(); g.arc(118, 54, 3, 0, TAU); g.arc(138, 54, 3, 0, TAU); g.fill();
      g.fillStyle = trui.inkt; g.textAlign = 'center'; g.textBaseline = 'middle';
      var woorden = trui.tekst.split(' '), regels = [], regel = '';
      g.font = 'bold ' + (trui.tekst.length < 4 ? 46 : 13) + 'px sans-serif';
      for (var i = 0; i < woorden.length; i++) {
        var proef = regel ? regel + ' ' + woorden[i] : woorden[i];
        if (g.measureText(proef).width > 84 && regel) { regels.push(regel); regel = woorden[i]; } else { regel = proef; }
      }
      regels.push(regel);
      for (var n = 0; n < regels.length; n++) { g.fillText(regels[n], 128, 142 + (n - (regels.length - 1) / 2) * 15); }
    });
  }

  LR.kunst = { vlak: vlak, geheim: geheim, beeld: beeld, hand: hand, pop: pop };
}());
