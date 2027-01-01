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
  var PLAT = /^(poster|dart|wit|lamp|wolk|blob|gloedje|etiket)/;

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

  /* een gloeiend oog: een fel puntje met een gloed eromheen */
  function gloeioog(g, x, y, r, rgb) {
    var gr = g.createRadialGradient(x, y, 0, x, y, r * 2.4);
    gr.addColorStop(0, 'rgba(' + rgb + ',.85)'); gr.addColorStop(0.4, 'rgba(' + rgb + ',.3)'); gr.addColorStop(1, 'rgba(' + rgb + ',0)');
    g.fillStyle = gr; g.beginPath(); g.arc(x, y, r * 2.4, 0, TAU); g.fill();
    g.fillStyle = 'rgba(' + rgb + ',1)'; g.beginPath(); g.ellipse(x, y, r * 0.75, r * 0.5, 0, 0, TAU); g.fill();
    g.fillStyle = 'rgba(255,250,235,.95)'; g.beginPath(); g.ellipse(x, y, r * 0.32, r * 0.2, 0, 0, TAU); g.fill();
  }
  /* glimmend metaal, van links naar rechts */
  function chroom(g, x0, x1) {
    var gr = g.createLinearGradient(x0, 0, x1, 0);
    gr.addColorStop(0, '#3d454b'); gr.addColorStop(0.22, '#f6f9fb'); gr.addColorStop(0.42, '#8d979e'); gr.addColorStop(0.7, '#c9d1d6'); gr.addColorStop(1, '#2b3136');
    return gr;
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
    /* Een platte metalen flesopener, rechtop: steel onder, kop met gat boven. */
    var gr = g.createLinearGradient(x - breed * 0.55, 0, x + breed * 0.55, 0);
    gr.addColorStop(0, tint(kleur, 0.5)); gr.addColorStop(0.25, tint(kleur, 1.3)); gr.addColorStop(0.55, kleur); gr.addColorStop(1, tint(kleur, 0.42));
    var vorm = function () {
      g.beginPath();
      g.moveTo(x - breed * 0.2, y); g.lineTo(x - breed * 0.2, y - len * 0.55);
      g.quadraticCurveTo(x - breed * 0.6, y - len * 0.62, x - breed * 0.5, y - len * 0.86);
      g.quadraticCurveTo(x, y - len * 1.08, x + breed * 0.5, y - len * 0.86);
      g.quadraticCurveTo(x + breed * 0.6, y - len * 0.62, x + breed * 0.2, y - len * 0.55);
      g.lineTo(x + breed * 0.2, y); g.closePath();
    };
    vorm(); g.fillStyle = gr; g.fill();
    g.strokeStyle = 'rgba(0,0,0,.6)'; g.lineWidth = Math.max(1.5, breed * 0.02); g.stroke();
    /* afgeschuinde rand: licht boven, donker onder */
    g.save(); vorm(); g.clip();
    g.strokeStyle = 'rgba(255,255,255,.5)'; g.lineWidth = breed * 0.05; g.beginPath(); g.moveTo(x - breed * 0.15, y); g.lineTo(x - breed * 0.15, y - len * 0.55); g.quadraticCurveTo(x - breed * 0.5, y - len * 0.64, x - breed * 0.42, y - len * 0.86); g.quadraticCurveTo(x - breed * 0.2, y - len * 1.0, x + breed * 0.1, y - len * 1.0); g.stroke();
    g.restore();
    /* het gat, met een lipje om de dop te pakken */
    g.globalCompositeOperation = 'destination-out';
    g.beginPath(); g.ellipse(x, y - len * 0.8, breed * 0.3, len * 0.1, 0, 0, TAU); g.fill();
    g.globalCompositeOperation = 'source-over';
    g.strokeStyle = 'rgba(0,0,0,.55)'; g.lineWidth = breed * 0.035; g.beginPath(); g.ellipse(x, y - len * 0.8, breed * 0.31, len * 0.104, 0, Math.PI, TAU); g.stroke();
    g.strokeStyle = 'rgba(255,255,255,.55)'; g.beginPath(); g.ellipse(x, y - len * 0.8, breed * 0.31, len * 0.104, 0, 0.2, Math.PI - 0.2); g.stroke();
    g.fillStyle = tint(kleur, 0.7); g.beginPath(); g.moveTo(x - breed * 0.1, y - len * 0.705); g.lineTo(x + breed * 0.1, y - len * 0.705); g.lineTo(x + breed * 0.06, y - len * 0.74); g.lineTo(x - breed * 0.06, y - len * 0.74); g.closePath(); g.fill();
    g.fillStyle = 'rgba(0,0,0,.4)'; g.font = '900 ' + Math.round(breed * 0.2) + 'px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('J*', x, y - len * 0.42);
  }

  var BEELDEN = {
    /* Een bierglas: dik glas, een bodempje bier, schuimresten en een afgebroken rand. */
    glas: function (g, s) {
      schaduw(g, s, 56);
      var vorm = function () { g.beginPath(); g.moveTo(62, 44); g.lineTo(84, 30); g.lineTo(98, 52); g.lineTo(118, 26); g.lineTo(136, 50); g.lineTo(158, 28); g.lineTo(172, 48); g.lineTo(194, 40); g.lineTo(176, 240); g.lineTo(80, 240); g.closePath(); };
      var gr = g.createLinearGradient(62, 0, 194, 0);
      gr.addColorStop(0, 'rgba(235,246,250,.72)'); gr.addColorStop(0.12, 'rgba(150,180,190,.30)'); gr.addColorStop(0.5, 'rgba(120,150,160,.16)'); gr.addColorStop(0.88, 'rgba(150,180,190,.34)'); gr.addColorStop(1, 'rgba(235,246,250,.7)');
      vorm(); g.fillStyle = gr; g.fill();
      /* bodem bier en dikke glazen voet */
      var bier = g.createLinearGradient(0, 176, 0, 226); bier.addColorStop(0, 'rgba(226,150,30,.75)'); bier.addColorStop(1, 'rgba(140,76,10,.9)');
      g.fillStyle = bier; g.beginPath(); g.moveTo(75, 180); g.lineTo(181, 180); g.lineTo(177, 226); g.lineTo(79, 226); g.closePath(); g.fill();
      g.fillStyle = 'rgba(250,240,215,.8)'; g.beginPath(); g.ellipse(128, 180, 53, 6, 0, 0, TAU); g.fill();
      g.fillStyle = 'rgba(200,225,235,.55)'; g.beginPath(); g.moveTo(79, 226); g.lineTo(177, 226); g.lineTo(176, 240); g.lineTo(80, 240); g.closePath(); g.fill();
      /* schuimkragen die zijn blijven hangen */
      g.strokeStyle = 'rgba(250,244,225,.5)'; g.lineWidth = 3;
      [84, 112, 146].forEach(function (y, i) { g.beginPath(); g.moveTo(70 + i * 2, y); g.bezierCurveTo(100, y + 8, 150, y - 6, 186 - i * 2, y + 3); g.stroke(); });
      /* lichtstrepen en de scherpe rand */
      g.fillStyle = 'rgba(255,255,255,.75)'; g.beginPath(); g.moveTo(74, 60); g.lineTo(82, 58); g.lineTo(92, 214); g.lineTo(86, 214); g.closePath(); g.fill();
      g.fillStyle = 'rgba(255,255,255,.3)'; g.fillRect(166, 70, 5, 140);
      vorm(); g.strokeStyle = 'rgba(240,250,255,.9)'; g.lineWidth = 3; g.lineJoin = 'miter'; g.stroke();
      g.strokeStyle = 'rgba(255,255,255,.6)'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(118, 26); g.lineTo(124, 96); g.lineTo(112, 140); g.moveTo(124, 96); g.lineTo(150, 118); g.stroke();
      gloeioog(g, 106, 150, 9, '255,150,40'); gloeioog(g, 150, 150, 9, '255,150,40');
    },
    /* Een bierpul: zwaar glas met deuken, een oor en overlopend schuim. */
    pul: function (g, s) {
      schaduw(g, s, 74);
      g.lineCap = 'round';
      g.strokeStyle = 'rgba(190,215,225,.85)'; g.lineWidth = 20; g.beginPath(); g.moveTo(190, 96); g.bezierCurveTo(246, 96, 246, 196, 190, 196); g.stroke();
      g.strokeStyle = 'rgba(255,255,255,.6)'; g.lineWidth = 4; g.beginPath(); g.moveTo(196, 92); g.bezierCurveTo(238, 96, 240, 180, 204, 194); g.stroke();
      var gr = g.createLinearGradient(48, 0, 196, 0);
      gr.addColorStop(0, '#d9e9ef'); gr.addColorStop(0.1, '#6f8791'); gr.addColorStop(0.45, '#c08a2a'); gr.addColorStop(0.8, '#7a5216'); gr.addColorStop(1, '#cfe2ea');
      g.fillStyle = gr; g.beginPath(); g.moveTo(50, 62); g.lineTo(194, 62); g.lineTo(196, 232); g.quadraticCurveTo(122, 250, 48, 232); g.closePath(); g.fill();
      /* de ruitjes van het persglas */
      for (var y = 0; y < 3; y++) { for (var x = 0; x < 4; x++) {
        var cx = 70 + x * 35, cy = 104 + y * 44, rg = g.createRadialGradient(cx - 5, cy - 7, 2, cx, cy, 19);
        rg.addColorStop(0, 'rgba(255,240,200,.55)'); rg.addColorStop(0.6, 'rgba(120,70,10,.12)'); rg.addColorStop(1, 'rgba(30,18,4,.45)');
        g.fillStyle = rg; g.beginPath(); g.ellipse(cx, cy, 15, 19, 0, 0, TAU); g.fill();
      } }
      g.fillStyle = 'rgba(255,255,255,.55)'; g.fillRect(56, 70, 6, 160);
      /* schuim dat over de rand loopt */
      g.fillStyle = '#f3ead2';
      g.beginPath(); g.moveTo(46, 66);
      [[60, 38], [84, 46], [104, 30], [130, 42], [154, 28], [178, 44], [200, 60]].forEach(function (c) { g.quadraticCurveTo(c[0] - 12, c[1] - 8, c[0], c[1]); });
      g.lineTo(198, 70); g.quadraticCurveTo(186, 76, 178, 100); g.quadraticCurveTo(172, 116, 166, 92); g.quadraticCurveTo(150, 72, 132, 76); g.quadraticCurveTo(100, 70, 92, 88); g.quadraticCurveTo(84, 110, 76, 84); g.quadraticCurveTo(60, 70, 46, 72); g.closePath(); g.fill();
      g.fillStyle = 'rgba(160,140,100,.35)'; g.beginPath(); g.ellipse(120, 60, 60, 6, 0, 0, Math.PI); g.fill();
      /* een barst */
      g.strokeStyle = 'rgba(20,14,6,.7)'; g.lineWidth = 2.5; g.lineJoin = 'miter'; g.beginPath(); g.moveTo(150, 232); g.lineTo(140, 196); g.lineTo(152, 176); g.lineTo(138, 150); g.stroke();
      g.strokeStyle = 'rgba(255,255,255,.5)'; g.lineWidth = 1; g.beginPath(); g.moveTo(152, 232); g.lineTo(142, 196); g.lineTo(154, 176); g.stroke();
      gloeioog(g, 96, 138, 11, '255,90,40'); gloeioog(g, 148, 138, 11, '255,90,40');
    },
    /* Een stalen fust van de kopse kant: rand, handgrepen, afsluiter en deuken. */
    fust: function (g, s) {
      var c = s / 2, i;
      var gr = g.createRadialGradient(c - 36, c - 44, 8, c, c, 124);
      gr.addColorStop(0, '#f1f4f6'); gr.addColorStop(0.35, '#aab4bb'); gr.addColorStop(0.8, '#5e6970'); gr.addColorStop(1, '#2c3338');
      g.fillStyle = gr; g.beginPath(); g.arc(c, c, 123, 0, TAU); g.fill();
      /* opstaande rand */
      g.strokeStyle = '#2a3035'; g.lineWidth = 3; g.beginPath(); g.arc(c, c, 122, 0, TAU); g.stroke();
      g.strokeStyle = 'rgba(255,255,255,.5)'; g.lineWidth = 3; g.beginPath(); g.arc(c, c, 116, 3.4, 5.2); g.stroke();
      g.strokeStyle = 'rgba(0,0,0,.45)'; g.lineWidth = 7; g.beginPath(); g.arc(c, c, 104, 0, TAU); g.stroke();
      g.strokeStyle = 'rgba(255,255,255,.22)'; g.lineWidth = 2; g.beginPath(); g.arc(c, c, 99, 0, TAU); g.stroke();
      /* handgrepen: twee sleuven in de rand */
      [-1.57, 1.57].forEach(function (h) { g.strokeStyle = '#0d1012'; g.lineWidth = 13; g.lineCap = 'round'; g.beginPath(); g.arc(c, c, 111, h - 0.32, h + 0.32); g.stroke(); g.strokeStyle = 'rgba(255,255,255,.25)'; g.lineWidth = 2; g.beginPath(); g.arc(c, c, 118, h - 0.3, h + 0.3); g.stroke(); });
      /* bolle bodem met ribbels */
      g.strokeStyle = 'rgba(0,0,0,.22)'; g.lineWidth = 2; for (i = 0; i < 3; i++) { g.beginPath(); g.arc(c, c, 82 - i * 20, 0, TAU); g.stroke(); }
      g.strokeStyle = 'rgba(255,255,255,.18)'; g.lineWidth = 1.5; for (i = 0; i < 3; i++) { g.beginPath(); g.arc(c - 1, c - 1, 80 - i * 20, 3.3, 5.4); g.stroke(); }
      /* afsluiter in het midden */
      var m = g.createRadialGradient(c - 6, c - 8, 2, c, c, 30); m.addColorStop(0, '#fafcfd'); m.addColorStop(0.6, '#8a949b'); m.addColorStop(1, '#2a3035');
      g.fillStyle = m; g.beginPath(); g.arc(c, c, 28, 0, TAU); g.fill();
      g.fillStyle = '#0b0d0e'; g.beginPath(); g.arc(c, c, 15, 0, TAU); g.fill();
      g.fillStyle = '#c0261a'; g.beginPath(); g.arc(c, c, 8, 0, TAU); g.fill();
      for (i = 0; i < 3; i++) { var a = i * 2.094 + 0.5; g.fillStyle = '#1b2024'; g.beginPath(); g.arc(c + Math.cos(a) * 22, c + Math.sin(a) * 22, 3.5, 0, TAU); g.fill(); }
      /* ingeslagen tekst, deuken en roest */
      g.save(); g.translate(c, c); g.fillStyle = 'rgba(20,26,30,.7)'; g.font = 'bold 17px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      'JELSTER  50 L  *  BROUWERIJ  *  '.split('').forEach(function (l, k, alle) { g.save(); g.rotate(k / alle.length * TAU); g.fillText(l, 0, -62); g.restore(); });
      g.restore();
      [[70, 180, 20], [186, 74, 15], [176, 190, 12]].forEach(function (d) { var dg = g.createRadialGradient(d[0] + 4, d[1] + 4, 1, d[0], d[1], d[2]); dg.addColorStop(0, 'rgba(0,0,0,.4)'); dg.addColorStop(0.7, 'rgba(0,0,0,.1)'); dg.addColorStop(1, 'rgba(255,255,255,.16)'); g.fillStyle = dg; g.beginPath(); g.arc(d[0], d[1], d[2], 0, TAU); g.fill(); });
      g.fillStyle = 'rgba(140,70,20,.3)'; g.beginPath(); g.ellipse(84, 78, 22, 10, 0.7, 0, TAU); g.fill(); g.beginPath(); g.ellipse(196, 150, 9, 22, 0.2, 0, TAU); g.fill();
    },
    /* Een tapkraan op een chromen zuil, met een rood oog in de kop. */
    kraan: function (g, s) {
      schaduw(g, s, 60);
      var ch = chroom(g, 96, 160), mes = g.createLinearGradient(0, 0, 256, 0);
      mes.addColorStop(0.3, '#7a5a1a'); mes.addColorStop(0.5, '#f2d27a'); mes.addColorStop(0.7, '#8a651c');
      /* voet en lekbak */
      g.fillStyle = '#17110b'; g.fillRect(52, 226, 152, 24);
      g.fillStyle = chroom(g, 52, 204); g.fillRect(58, 214, 140, 14);
      g.fillStyle = '#0c0d0e'; for (var i = 0; i < 12; i++) { g.fillRect(64 + i * 11, 217, 6, 7); }
      /* zuil */
      g.fillStyle = ch; g.beginPath(); g.moveTo(104, 214); g.lineTo(112, 96); g.lineTo(144, 96); g.lineTo(152, 214); g.closePath(); g.fill();
      g.fillStyle = mes; g.fillRect(104, 196, 48, 8); g.fillRect(110, 112, 36, 6);
      /* kop */
      g.fillStyle = ch; g.beginPath(); g.ellipse(128, 86, 40, 26, 0, 0, TAU); g.fill();
      g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = 2; g.beginPath(); g.ellipse(128, 86, 40, 26, 0, 0, TAU); g.stroke();
      g.fillStyle = 'rgba(255,255,255,.7)'; g.beginPath(); g.ellipse(112, 72, 14, 5, -0.4, 0, TAU); g.fill();
      /* uitloop met druppel */
      g.fillStyle = chroom(g, 30, 100); g.beginPath(); g.moveTo(96, 78); g.lineTo(52, 86); g.quadraticCurveTo(34, 90, 34, 110); g.lineTo(34, 138); g.lineTo(54, 138); g.lineTo(54, 112); g.quadraticCurveTo(54, 104, 64, 102); g.lineTo(96, 98); g.closePath(); g.fill();
      g.fillStyle = mes; g.fillRect(32, 134, 24, 7);
      g.fillStyle = '#e09a1c'; g.beginPath(); g.moveTo(44, 146); g.quadraticCurveTo(52, 162, 44, 168); g.quadraticCurveTo(36, 162, 44, 146); g.fill();
      g.fillStyle = 'rgba(255,255,255,.7)'; g.beginPath(); g.arc(42, 160, 2, 0, TAU); g.fill();
      /* hendel */
      g.fillStyle = mes; g.fillRect(122, 44, 12, 20);
      var hg = g.createLinearGradient(110, 0, 146, 0); hg.addColorStop(0, '#050505'); hg.addColorStop(0.4, '#4a4a4e'); hg.addColorStop(1, '#050505');
      g.fillStyle = hg; g.beginPath(); g.moveTo(118, 46); g.lineTo(112, 6); g.quadraticCurveTo(128, -4, 144, 6); g.lineTo(138, 46); g.closePath(); g.fill();
      g.fillStyle = '#f9b233'; g.beginPath(); g.ellipse(128, 20, 9, 11, 0, 0, TAU); g.fill();
      g.fillStyle = '#16120d'; g.font = '900 11px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('J*', 128, 21);
      /* het oog */
      g.fillStyle = '#0b0c0d'; g.beginPath(); g.ellipse(128, 88, 15, 11, 0, 0, TAU); g.fill();
      gloeioog(g, 128, 88, 10, '255,50,30');
    },
    /* Een rijdende tapunit: roestvrij staal, twee kranen, een fust erin en rode lampjes. */
    unit: function (g, s) {
      schaduw(g, s, 100);
      var i;
      /* wielen */
      [64, 192].forEach(function (x) { g.fillStyle = '#0b0c0d'; g.beginPath(); g.arc(x, 228, 22, 0, TAU); g.fill(); var w = g.createRadialGradient(x - 4, 224, 2, x, 228, 12); w.addColorStop(0, '#e3e7ea'); w.addColorStop(1, '#4c5257'); g.fillStyle = w; g.beginPath(); g.arc(x, 228, 11, 0, TAU); g.fill(); g.fillStyle = '#16181b'; g.beginPath(); g.arc(x, 228, 3, 0, TAU); g.fill(); });
      /* kast van geborsteld staal */
      var st = g.createLinearGradient(0, 92, 0, 214); st.addColorStop(0, '#dfe4e7'); st.addColorStop(0.5, '#9099a0'); st.addColorStop(1, '#4b5258');
      g.fillStyle = st; g.fillRect(26, 92, 204, 122);
      g.strokeStyle = 'rgba(255,255,255,.10)'; g.lineWidth = 1; for (i = 0; i < 40; i++) { g.beginPath(); g.moveTo(26, 94 + i * 3); g.lineTo(230, 94 + i * 3); g.stroke(); }
      g.fillStyle = '#16181b'; g.fillRect(22, 84, 212, 12); g.fillStyle = chroom(g, 22, 234); g.fillRect(22, 80, 212, 6);
      g.fillStyle = '#1e2226'; g.fillRect(26, 206, 204, 10);
      /* deurtje met een fust erachter */
      g.fillStyle = '#0d0f10'; g.fillRect(140, 108, 76, 88);
      var fg = g.createLinearGradient(146, 0, 210, 0); fg.addColorStop(0, '#3a4046'); fg.addColorStop(0.4, '#aeb7bd'); fg.addColorStop(1, '#2a2f33');
      g.fillStyle = fg; g.fillRect(148, 122, 60, 74); g.fillStyle = 'rgba(0,0,0,.4)'; g.fillRect(148, 140, 60, 4); g.fillRect(148, 172, 60, 4);
      g.strokeStyle = '#6d757b'; g.lineWidth = 3; g.strokeRect(140, 108, 76, 88);
      /* bedieningspaneel: rode lampjes als ogen, een rooster als mond */
      g.fillStyle = '#0d0f10'; g.fillRect(40, 108, 86, 88);
      gloeioog(g, 64, 134, 11, '255,40,30'); gloeioog(g, 102, 134, 11, '255,40,30');
      g.fillStyle = '#2a2f33'; for (i = 0; i < 6; i++) { g.fillRect(50 + i * 11, 160, 6, 26); }
      g.fillStyle = '#f9b233'; g.font = '900 13px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('J*', 83, 116);
      /* tapzuil met twee kranen */
      g.fillStyle = chroom(g, 112, 144); g.fillRect(116, 30, 24, 52);
      g.fillStyle = chroom(g, 60, 196); g.fillRect(64, 26, 128, 14);
      [72, 184].forEach(function (x) { g.fillStyle = chroom(g, x - 8, x + 8); g.fillRect(x - 7, 38, 14, 26); g.fillStyle = '#b8862a'; g.fillRect(x - 8, 62, 16, 5); g.fillStyle = '#0b0c0d'; g.beginPath(); g.moveTo(x - 6, 26); g.lineTo(x - 9, 2); g.lineTo(x + 9, 2); g.lineTo(x + 6, 26); g.closePath(); g.fill(); g.fillStyle = '#f9b233'; g.fillRect(x - 5, 6, 10, 8); });
      /* krassen en een deuk */
      g.strokeStyle = 'rgba(0,0,0,.3)'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(34, 198); g.lineTo(70, 204); g.moveTo(200, 100); g.lineTo(226, 112); g.stroke();
    },
    /* De Hoofdkraan: een grote chromen zuil met vijf kranen, drukmeter en waarschuwingslicht. */
    baas: function (g, s) {
      schaduw(g, s, 112);
      var ch = chroom(g, 86, 170), i;
      g.fillStyle = '#120d08'; g.fillRect(30, 222, 196, 30); g.fillStyle = chroom(g, 30, 226); g.fillRect(36, 212, 184, 12);
      /* leidingen langs de zuil */
      [[70, '#b8862a'], [186, '#7a8891']].forEach(function (l) { g.strokeStyle = l[1]; g.lineWidth = 9; g.lineCap = 'butt'; g.beginPath(); g.moveTo(l[0], 214); g.lineTo(l[0], 150); g.quadraticCurveTo(l[0], 130, l[0] + (l[0] < 128 ? 18 : -18), 130); g.stroke(); g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 2; g.beginPath(); g.moveTo(l[0] - 2, 214); g.lineTo(l[0] - 2, 150); g.stroke(); });
      g.fillStyle = ch; g.beginPath(); g.moveTo(88, 214); g.lineTo(96, 100); g.lineTo(160, 100); g.lineTo(168, 214); g.closePath(); g.fill();
      /* dwarsbalk */
      var bk = g.createLinearGradient(0, 56, 0, 104); bk.addColorStop(0, '#f4f7f9'); bk.addColorStop(0.45, '#8f999f'); bk.addColorStop(1, '#343b40');
      g.fillStyle = bk; g.beginPath(); g.moveTo(14, 66); g.quadraticCurveTo(14, 56, 26, 56); g.lineTo(230, 56); g.quadraticCurveTo(242, 56, 242, 66); g.lineTo(226, 104); g.lineTo(30, 104); g.closePath(); g.fill();
      g.fillStyle = 'rgba(255,255,255,.6)'; g.fillRect(30, 60, 196, 3);
      for (i = 0; i < 5; i++) {
        var x = 44 + i * 42;
        var hg = g.createLinearGradient(x - 9, 0, x + 9, 0); hg.addColorStop(0, '#050505'); hg.addColorStop(0.4, '#55555a'); hg.addColorStop(1, '#050505');
        g.fillStyle = hg; g.beginPath(); g.moveTo(x - 5, 58); g.lineTo(x - 9, 6); g.quadraticCurveTo(x, -2, x + 9, 6); g.lineTo(x + 5, 58); g.closePath(); g.fill();
        g.fillStyle = i === 2 ? '#c0261a' : '#f9b233'; g.beginPath(); g.ellipse(x, 18, 6, 8, 0, 0, TAU); g.fill();
        g.fillStyle = chroom(g, x - 7, x + 7); g.fillRect(x - 6, 104, 12, 22); g.fillStyle = '#b8862a'; g.fillRect(x - 7, 124, 14, 5);
        g.fillStyle = '#e09a1c'; g.beginPath(); g.moveTo(x, 132); g.quadraticCurveTo(x + 6, 144, x, 150); g.quadraticCurveTo(x - 6, 144, x, 132); g.fill();
      }
      /* twee rode ogen in de balk */
      g.fillStyle = '#0b0c0d'; g.beginPath(); g.ellipse(100, 82, 16, 10, 0.15, 0, TAU); g.ellipse(156, 82, 16, 10, -0.15, 0, TAU); g.fill();
      gloeioog(g, 100, 82, 10, '255,40,30'); gloeioog(g, 156, 82, 10, '255,40,30');
      /* drukmeter in het rood */
      g.fillStyle = '#2a2f33'; g.beginPath(); g.arc(128, 160, 26, 0, TAU); g.fill();
      g.fillStyle = '#f4f1e4'; g.beginPath(); g.arc(128, 160, 21, 0, TAU); g.fill();
      g.strokeStyle = '#c0261a'; g.lineWidth = 5; g.beginPath(); g.arc(128, 160, 16, -0.9, 0.3); g.stroke();
      g.strokeStyle = '#16181b'; g.lineWidth = 1.5; for (i = 0; i < 9; i++) { var a = 2.4 + i * 0.52; g.beginPath(); g.moveTo(128 + Math.cos(a) * 15, 160 + Math.sin(a) * 15); g.lineTo(128 + Math.cos(a) * 19, 160 + Math.sin(a) * 19); g.stroke(); }
      g.lineWidth = 3; g.beginPath(); g.moveTo(128, 160); g.lineTo(141, 150); g.stroke();
      g.fillStyle = '#16181b'; g.beginPath(); g.arc(128, 160, 4, 0, TAU); g.fill();
      g.fillStyle = '#f9b233'; g.font = '900 18px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('J*', 128, 200);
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
    /* De labelautomaat: een stalen kastje met een rol etiketten, een wals,
       twee knoppen, een hendel en een schermpje. "boos" is dezelfde machine
       zonder masker: rode ogen in het scherm en een lint etiketten als tong. */
    labelaar: function (g, s) { labelaar(g, false); },
    labelaarboos: function (g, s) { g.save(); g.translate(128, 0); g.scale(0.62, 0.62); g.translate(-128, -10); labelaar(g, true); g.restore(); },
    etiket: function (g, s) { g.save(); g.translate(128, 128); g.rotate(-0.3); etiket(g, -104, -70, 208, 140, ['FIZZY', 'FEESSIE']); g.restore(); },
    stoel: function (g, s) { stoel(g); },
    /* flessen zonder etiket, voor op de keukentafel */
    flesjes: function (g, s) {
      [[70, 236, 150], [128, 244, 176], [186, 238, 158]].forEach(function (f) {
        var x = f[0], y = f[1], h = f[2], w = h * 0.3;
        var gl = g.createLinearGradient(x - w / 2, 0, x + w / 2, 0); gl.addColorStop(0, '#2a1707'); gl.addColorStop(0.3, '#8a5222'); gl.addColorStop(0.6, '#55300f'); gl.addColorStop(1, '#1f1004');
        g.fillStyle = gl; g.beginPath(); g.moveTo(x - w / 2, y); g.lineTo(x - w / 2, y - h * 0.58); g.quadraticCurveTo(x - w / 2, y - h * 0.72, x - w * 0.18, y - h * 0.8);
        g.lineTo(x - w * 0.18, y - h * 0.97); g.lineTo(x + w * 0.18, y - h * 0.97); g.lineTo(x + w * 0.18, y - h * 0.8); g.quadraticCurveTo(x + w / 2, y - h * 0.72, x + w / 2, y - h * 0.58); g.lineTo(x + w / 2, y); g.closePath(); g.fill();
        g.fillStyle = '#d8b040'; g.fillRect(x - w * 0.24, y - h, w * 0.48, h * 0.05);
        g.fillStyle = 'rgba(255,255,255,.4)'; g.fillRect(x - w * 0.34, y - h * 0.6, w * 0.1, h * 0.54);
      });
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

  /* Een etiket van Jelster: okergeel met witte bolletjes, de naam van de
     brouwerij boven, de naam van het bier groot in wit. */
  function etiket(g, x, y, w, h, regels) {
    g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip();
    g.fillStyle = '#f0b21c'; g.fillRect(x, y, w, h);
    g.fillStyle = '#fffdf4';
    [[0.1, 0.12, 0.07], [0.72, 0.3, 0.05], [0.93, 0.14, 0.035], [0.9, 0.5, 0.06], [0.06, 0.62, 0.05], [0.38, 0.68, 0.055], [0.3, 0.36, 0.03], [0.62, 0.9, 0.04], [0.97, 0.82, 0.05]].forEach(function (d) {
      g.beginPath(); g.arc(x + d[0] * w, y + d[1] * h, d[2] * w, 0, TAU); g.fill();
    });
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = '900 ' + Math.round(h * 0.1) + 'px sans-serif'; g.fillText('JELSTER B1ER', x + w / 2, y + h * 0.12);
    var n = regels.length, fs = Math.min(h * 0.26, w * 1.5 / Math.max(regels[0].length, (regels[1] || '').length));
    g.font = '900 ' + Math.round(fs) + 'px sans-serif';
    regels.forEach(function (r, i) { g.fillText(r, x + w / 2, y + h * 0.5 + (i - (n - 1) / 2) * fs * 1.02); });
    g.fillRect(x + w * 0.14, y + h * 0.84, w * 0.72, h * 0.035);
    g.restore();
  }
  /* De labelaar: een handlabelmachine van wit plaatstaal. Twee zwarte rubber
     rollen waar de fles op ligt, een aandrukarm met stelknoppen, achterop de
     rol etiketten tussen twee witte schijven en opzij een zwart handwiel met
     slinger. "boos" is dezelfde machine met rode ogen in het donker tussen de
     platen en een lint etiketten dat eruit schiet. */
  function labelaar(g, boos) {
    var i;
    g.lineJoin = 'round'; g.lineCap = 'round';
    g.fillStyle = 'rgba(0,0,0,.35)'; g.beginPath(); g.ellipse(128, 242, 112, 9, 0, 0, TAU); g.fill();
    var plaat = function (dx, dy, licht) {
      g.beginPath(); g.moveTo(34 + dx, 236 + dy); g.lineTo(34 + dx, 150 + dy); g.lineTo(120 + dx, 150 + dy); g.lineTo(150 + dx, 92 + dy); g.lineTo(206 + dx, 92 + dy); g.lineTo(206 + dx, 236 + dy); g.closePath();
      var q = g.createLinearGradient(0, 90 + dy, 0, 240 + dy); q.addColorStop(0, licht ? '#fbfbf9' : '#c9cccd'); q.addColorStop(1, licht ? '#cfd2d3' : '#8f9496');
      g.fillStyle = q; g.fill(); g.strokeStyle = 'rgba(40,44,48,.55)'; g.lineWidth = 1.6; g.stroke();
    };
    /* de rol etiketten achterop, tussen twee witte schijven */
    g.fillStyle = chroom(g, 150, 250); g.fillRect(150, 50, 96, 8);
    var schijf = function (x, r) { var q = g.createRadialGradient(x - 8, 46, 4, x, 54, r); q.addColorStop(0, '#ffffff'); q.addColorStop(0.8, '#e6e8e8'); q.addColorStop(1, '#b4b8ba'); g.fillStyle = q; g.beginPath(); g.ellipse(x, 54, r * 0.5, r, 0, 0, TAU); g.fill(); g.strokeStyle = 'rgba(40,44,48,.4)'; g.lineWidth = 1.2; g.stroke(); };
    schijf(168, 46);
    var rol = g.createLinearGradient(0, 22, 0, 88); rol.addColorStop(0, '#fffdf4'); rol.addColorStop(0.5, '#f0b21c'); rol.addColorStop(1, '#a9790c');
    g.fillStyle = rol; g.fillRect(172, 22, 46, 64);
    g.fillStyle = '#fffdf4'; [[180, 34], [204, 48], [190, 66], [210, 76]].forEach(function (d) { g.beginPath(); g.arc(d[0], d[1], 3.4, 0, TAU); g.fill(); });
    schijf(222, 46);
    g.fillStyle = '#d8d2c2'; g.fillRect(230, 48, 8, 12); g.fillStyle = chroom(g, 236, 252); g.fillRect(236, 47, 14, 14);
    /* de achterste plaat, en daartussen het donker */
    plaat(-10, -12, false);
    g.fillStyle = '#0d0f11'; g.fillRect(26, 150, 100, 78);
    /* de baan: het lint loopt van de rol naar voren en onder de rollen door */
    g.fillStyle = '#f0b21c'; g.beginPath(); g.moveTo(176, 60); g.lineTo(206, 60); g.lineTo(128, 124); g.lineTo(100, 124); g.closePath(); g.fill();
    g.fillStyle = '#bfe3f2'; g.beginPath(); g.moveTo(46, 178); g.lineTo(112, 178); g.lineTo(118, 214); g.lineTo(52, 214); g.closePath(); g.fill();
    g.fillStyle = chroom(g, 30, 130); g.fillRect(32, 212, 92, 6); g.fillRect(32, 228, 168, 5);
    if (boos) { gloeioog(g, 60, 196, 11, '255,40,30'); gloeioog(g, 100, 196, 11, '255,40,30'); }
    /* twee zwarte rubber rollen */
    var rubber = function (y) { var q = g.createLinearGradient(0, y - 13, 0, y + 13); q.addColorStop(0, '#6a6f74'); q.addColorStop(0.3, '#2a2d30'); q.addColorStop(1, '#08090a'); g.fillStyle = q; g.fillRect(30, y - 13, 100, 26); g.fillStyle = '#1a1c1e'; g.beginPath(); g.ellipse(130, y, 6, 13, 0, 0, TAU); g.fill(); };
    rubber(140); rubber(164);
    /* een fles op de rollen, met het etiket erop */
    g.save(); g.translate(78, 128); g.rotate(boos ? -0.12 : -0.04);
    var gl = g.createLinearGradient(0, -20, 0, 20); gl.addColorStop(0, '#9a5c26'); gl.addColorStop(0.5, '#5c3411'); gl.addColorStop(1, '#1f1004');
    g.fillStyle = gl; g.beginPath(); g.moveTo(-58, -4); g.lineTo(-30, -6); g.quadraticCurveTo(-20, -18, -4, -19); g.lineTo(58, -19); g.lineTo(58, 19); g.lineTo(-4, 19); g.quadraticCurveTo(-20, 18, -30, 6); g.lineTo(-58, 4); g.closePath(); g.fill();
    g.fillStyle = '#d8b040'; g.fillRect(-62, -6, 6, 12);
    g.save(); g.rotate(boos ? 0.22 : 0.09); etiket(g, 2, -19, 46, 38, ['FIZZY', 'FEESSIE']); g.restore();
    g.fillStyle = 'rgba(255,255,255,.3)'; g.fillRect(-26, -15, 82, 3);
    g.restore();
    /* de aandrukarm met rolletje en stelknoppen */
    g.strokeStyle = chroom(g, 20, 120); g.lineWidth = 5; g.beginPath(); g.moveTo(22, 84); g.lineTo(22, 104); g.lineTo(96, 96); g.stroke();
    g.fillStyle = '#f4f4f2'; g.strokeStyle = 'rgba(40,44,48,.55)'; g.lineWidth = 1.4; g.beginPath(); g.moveTo(62, 84); g.lineTo(104, 80); g.lineTo(108, 106); g.lineTo(66, 110); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = '#101112'; g.beginPath(); g.ellipse(86, 112, 15, 8, -0.08, 0, TAU); g.fill();
    [[70, 74], [96, 70]].forEach(function (k) { g.fillStyle = '#9aa0a4'; g.fillRect(k[0] - 1.5, k[1], 3, 12); var q = g.createRadialGradient(k[0] - 2, k[1] - 2, 1, k[0], k[1], 8); q.addColorStop(0, '#5a5f64'); q.addColorStop(1, '#050505'); g.fillStyle = q; g.beginPath(); g.arc(k[0], k[1], 8, 0, TAU); g.fill(); });
    /* de voorste plaat met bouten en het handwiel */
    g.save(); g.globalAlpha = 0.97; plaat(22, 0, true); g.restore();
    g.fillStyle = '#7d8388'; [[66, 162], [66, 224], [140, 162], [214, 104], [214, 224], [178, 104]].forEach(function (b2) { g.beginPath(); g.arc(b2[0], b2[1], 3.2, 0, TAU); g.fill(); });
    var wiel = g.createRadialGradient(150, 190, 4, 156, 196, 34); wiel.addColorStop(0, '#6a6f74'); wiel.addColorStop(0.35, '#1c1e20'); wiel.addColorStop(1, '#050505');
    g.fillStyle = wiel; g.beginPath(); g.arc(156, 196, 32, 0, TAU); g.fill();
    g.strokeStyle = 'rgba(255,255,255,.16)'; g.lineWidth = 2; g.beginPath(); g.arc(156, 196, 24, 0, TAU); g.stroke();
    g.fillStyle = chroom(g, 148, 164); g.beginPath(); g.arc(156, 196, 7, 0, TAU); g.fill();
    g.strokeStyle = '#0a0a0a'; g.lineWidth = 9; g.beginPath(); g.moveTo(170, 214); g.lineTo(196, 222); g.stroke();
    if (boos) {
      /* een lint etiketten dat eruit schiet */
      for (i = 0; i < 4; i++) { g.save(); g.translate(150 + i * 24, 96 - i * 22); g.rotate(-0.5 + i * 0.35); etiket(g, -16, -11, 32, 22, ['FIZZY', 'FEESSIE']); g.restore(); }
    }
  }

  /* Een houten keukenstoel, van voren gezien. */
  function stoel(g) {
    var hout = g.createLinearGradient(80, 0, 176, 0); hout.addColorStop(0, '#5a3818'); hout.addColorStop(0.4, '#b98848'); hout.addColorStop(1, '#4a2c12');
    g.fillStyle = 'rgba(0,0,0,.3)'; g.beginPath(); g.ellipse(128, 246, 52, 7, 0, 0, TAU); g.fill();
    g.fillStyle = hout;
    g.fillRect(84, 92, 9, 100); g.fillRect(163, 92, 9, 100);                 /* stijlen van de rug */
    g.fillRect(84, 96, 88, 14); g.fillRect(90, 124, 76, 9); g.fillRect(90, 146, 76, 9);
    g.fillRect(92, 196, 8, 50); g.fillRect(156, 196, 8, 50);                 /* achterpoten */
    var zit = g.createLinearGradient(0, 182, 0, 198); zit.addColorStop(0, '#d0a062'); zit.addColorStop(1, '#6a4420');
    g.fillStyle = zit; g.beginPath(); g.moveTo(84, 184); g.lineTo(172, 184); g.lineTo(180, 198); g.lineTo(76, 198); g.closePath(); g.fill();
    g.fillStyle = hout; g.fillRect(78, 198, 9, 50); g.fillRect(169, 198, 9, 50); g.fillRect(84, 220, 88, 6);
    g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(76, 198, 104, 3);
  }
  /* Iemand die zit: het bovenlijf van een staand figuur, lager gezet, met
     benen die naar voren steken. Met of zonder stoel (op de bank). */
  function zittend(staand, broek, metStoel) {
    return function (g, s) {
      if (metStoel) { stoel(g); }
      g.save(); g.beginPath(); g.rect(0, 0, 256, 185); g.clip(); g.translate(0, 46); staand(g, s); g.restore();
      /* bovenbenen (verkort), knieën, onderbenen en schoenen */
      var bk = stof(g, broek, 96, 160);
      g.fillStyle = bk; g.beginPath(); g.moveTo(102, 180); g.lineTo(154, 180); g.lineTo(158, 204); g.lineTo(98, 204); g.closePath(); g.fill();
      g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(126.5, 182, 3, 22);
      g.fillStyle = bk; g.fillRect(100, 200, 22, 42); g.fillRect(134, 200, 22, 42);
      g.fillStyle = 'rgba(255,255,255,.10)'; g.beginPath(); g.ellipse(111, 201, 11, 5, 0, 0, TAU); g.ellipse(145, 201, 11, 5, 0, 0, TAU); g.fill();
      g.fillStyle = '#0e0d0c'; g.beginPath(); g.ellipse(110, 244, 14, 6, 0, 0, TAU); g.ellipse(146, 244, 14, 6, 0, 0, TAU); g.fill();
    };
  }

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
  /* De keukentafel: een grenen blad met kringen, en een open onderkant met poten. */
  VLAKKEN.tafelblad = function (g, s) {
    VLAKKEN.hout(g, s);
    g.fillStyle = 'rgba(236,196,130,.42)'; g.fillRect(0, 0, s, s);
    g.strokeStyle = 'rgba(70,40,14,.35)'; g.lineWidth = 2; for (var i = 1; i < 4; i++) { g.beginPath(); g.moveTo(0, i * 64); g.lineTo(s, i * 64); g.stroke(); }
    g.strokeStyle = 'rgba(90,50,14,.35)'; g.lineWidth = 3; [[70, 60, 20], [180, 150, 24], [110, 200, 18]].forEach(function (k) { g.beginPath(); g.arc(k[0], k[1], k[2], 0, TAU); g.stroke(); });
  };
  /* De zitbank: grenen met een kussen erop. */
  VLAKKEN.bankzij = function (g, s) {
    VLAKKEN.hout(g, s); g.fillStyle = 'rgba(236,196,130,.3)'; g.fillRect(0, 0, s, s);
    g.strokeStyle = 'rgba(60,34,12,.5)'; g.lineWidth = 3; for (var i = 0; i <= 4; i++) { g.beginPath(); g.moveTo(i * 64, 0); g.lineTo(i * 64, s); g.stroke(); }
    g.fillStyle = 'rgba(0,0,0,.3)'; g.fillRect(0, 0, s, 8);
  };
  VLAKKEN.bankzit = function (g, s) {
    g.fillStyle = '#7a1f1c'; g.fillRect(0, 0, s, s);
    var q = g.createRadialGradient(128, 128, 20, 128, 128, 180); q.addColorStop(0, 'rgba(255,200,180,.18)'); q.addColorStop(1, 'rgba(0,0,0,.35)'); g.fillStyle = q; g.fillRect(0, 0, s, s);
    g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = 3; g.strokeRect(6, 6, s - 12, s - 12);
    g.fillStyle = 'rgba(0,0,0,.4)'; [[64, 64], [192, 64], [64, 192], [192, 192]].forEach(function (k) { g.beginPath(); g.arc(k[0], k[1], 5, 0, TAU); g.fill(); });
  };
  VLAKKEN.tafelzij = function (g, s) {
    g.fillStyle = '#0c0805'; g.fillRect(0, 0, s, s);
    var p = g.createLinearGradient(0, 0, 40, 0); p.addColorStop(0, '#6a4420'); p.addColorStop(0.5, '#b98848'); p.addColorStop(1, '#5a3818');
    [0, 216].forEach(function (x) { g.save(); g.translate(x, 0); g.fillStyle = p; g.fillRect(0, 0, 40, s); g.restore(); });
    var r = g.createLinearGradient(0, 0, 0, 44); r.addColorStop(0, '#c99a58'); r.addColorStop(1, '#6a4420');
    g.fillStyle = r; g.fillRect(0, 0, s, 44); g.fillStyle = 'rgba(0,0,0,.45)'; g.fillRect(0, 44, s, 5);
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

  /* Een mens met gewone verhoudingen (ongeveer acht hoofden hoog), in de
     kleren van een stad bij nacht: leren jacks, lange jassen, pakken.
     o.v = vrouw. o.jas: 'leer', 'lang', 'pak', 'hoodie', 'vest' of niets
     (alleen een shirt). Verder haar, baard, bril, rok en wat er in de hand zit. */
  function stof(g, kleur, x0, x1) {
    var gr = g.createLinearGradient(x0, 0, x1, 0);
    gr.addColorStop(0, tint(kleur, 1.25)); gr.addColorStop(0.45, kleur); gr.addColorStop(1, tint(kleur, 0.45));
    return gr;
  }
  function mens(o) {
    return function (g, s) {
      var v = !!o.v, sw = v ? 25 : 33, ww = v ? 17 : 26, hw = v ? 24 : 25, arm = v ? 9 : 12, i;
      var jas = o.jas || '', jk = o.jaskleur || '#2a2622', lang = jas === 'lang';
      schaduw(g, s, 46);
      g.lineCap = 'round'; g.lineJoin = 'round';

      /* ---- benen en schoenen ---- */
      if (o.rok) {
        g.fillStyle = stof(g, o.huid, 104, 152);
        g.beginPath(); g.moveTo(110, 170); g.lineTo(125, 170); g.lineTo(123, 238); g.lineTo(114, 238); g.closePath(); g.fill();
        g.beginPath(); g.moveTo(131, 170); g.lineTo(146, 170); g.lineTo(142, 238); g.lineTo(133, 238); g.closePath(); g.fill();
      } else {
        var bk = o.broek || '#23262b';
        g.fillStyle = stof(g, bk, 128 - hw, 128 + hw);
        g.beginPath(); g.moveTo(128 - hw, 134); g.lineTo(127, 134); g.lineTo(125, 240); g.lineTo(128 - (v ? 16 : 19), 240); g.closePath(); g.fill();
        g.beginPath(); g.moveTo(129, 134); g.lineTo(128 + hw, 134); g.lineTo(128 + (v ? 16 : 19), 240); g.lineTo(131, 240); g.closePath(); g.fill();
        g.strokeStyle = 'rgba(0,0,0,.3)'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(128 - hw + 8, 150); g.lineTo(128 - 14, 236); g.moveTo(128 + hw - 6, 150); g.lineTo(128 + 16, 236); g.stroke();
        g.strokeStyle = 'rgba(255,255,255,.07)'; g.beginPath(); g.moveTo(128 - 10, 186); g.lineTo(128 - 18, 190); g.moveTo(128 + 8, 188); g.lineTo(128 + 17, 192); g.stroke();
      }
      g.fillStyle = o.schoen || '#0e0d0c';
      if (v && o.hak) { g.beginPath(); g.moveTo(111, 236); g.lineTo(125, 236); g.lineTo(126, 248); g.lineTo(106, 248); g.closePath(); g.fill(); g.beginPath(); g.moveTo(131, 236); g.lineTo(144, 236); g.lineTo(150, 248); g.lineTo(130, 248); g.closePath(); g.fill(); }
      else { g.beginPath(); g.ellipse(128 - (v ? 12 : 15), 244, v ? 10 : 13, 6, 0, 0, TAU); g.fill(); g.beginPath(); g.ellipse(128 + (v ? 12 : 15), 244, v ? 10 : 13, 6, 0, 0, TAU); g.fill(); g.fillStyle = 'rgba(255,255,255,.14)'; g.fillRect(128 - (v ? 18 : 24), 240, 10, 2); }
      if (o.rok) {
        g.fillStyle = stof(g, o.rok, 128 - hw - 6, 128 + hw + 6);
        g.beginPath(); g.moveTo(128 - ww, 122); g.lineTo(128 + ww, 122); g.lineTo(128 + hw + (o.rokLang ? 4 : 7), o.rokLang ? 206 : 180); g.lineTo(128 - hw - (o.rokLang ? 4 : 7), o.rokLang ? 206 : 180); g.closePath(); g.fill();
        g.strokeStyle = 'rgba(0,0,0,.25)'; g.lineWidth = 1.5; for (i = -1; i <= 1; i++) { g.beginPath(); g.moveTo(128 + i * 8, 130); g.lineTo(128 + i * 14, o.rokLang ? 204 : 178); g.stroke(); }
      }

      /* ---- de arm die naar beneden hangt (achter het lijf) ---- */
      var mouwK = jas ? jk : (o.mouw === false ? o.huid : o.shirt);
      g.strokeStyle = tint(mouwK, 0.8); g.lineWidth = arm;
      g.beginPath(); g.moveTo(128 - sw + 3, 64); g.lineTo(128 - sw - 3, 104); g.lineTo(128 - sw - 1, 138); g.stroke();
      if (!jas && o.kort) { g.strokeStyle = tint(o.huid, 0.85); g.lineWidth = arm - 2; g.beginPath(); g.moveTo(128 - sw - 2, 92); g.lineTo(128 - sw - 3, 106); g.lineTo(128 - sw - 1, 138); g.stroke(); }
      g.fillStyle = tint(o.huid, 0.9); g.beginPath(); g.ellipse(128 - sw - 1, 144, arm / 2 + 0.5, arm / 2 + 2.5, 0, 0, TAU); g.fill();

      /* ---- lange jas: de panden vallen over de benen ---- */
      if (lang) {
        g.fillStyle = stof(g, jk, 128 - hw - 8, 128 + hw + 8);
        g.beginPath(); g.moveTo(128 - hw - 2, 130); g.lineTo(128 - 3, 130); g.lineTo(128 - 6, 204); g.lineTo(128 - hw - 8, 200); g.closePath(); g.fill();
        g.beginPath(); g.moveTo(128 + 3, 130); g.lineTo(128 + hw + 2, 130); g.lineTo(128 + hw + 8, 200); g.lineTo(128 + 6, 204); g.closePath(); g.fill();
      }

      /* ---- romp ---- */
      var romp = function (ruim) {
        var r = ruim || 0;
        g.beginPath(); g.moveTo(128 - sw - r, 62); g.quadraticCurveTo(128 - sw + 4, 55, 128 - 9, 54); g.lineTo(128 + 9, 54); g.quadraticCurveTo(128 + sw - 4, 55, 128 + sw + r, 62);
        if (v) { g.quadraticCurveTo(128 + sw + r - 1, 86, 128 + ww + r, 112); g.quadraticCurveTo(128 + ww + r, 126, 128 + hw + r, 138); g.lineTo(128 - hw - r, 138); g.quadraticCurveTo(128 - ww - r, 126, 128 - ww - r, 112); g.quadraticCurveTo(128 - sw - r + 1, 86, 128 - sw - r, 62); }
        else { g.lineTo(128 + sw + r - 1, 84); g.lineTo(128 + ww + r, 128); g.lineTo(128 + hw + r, 138); g.lineTo(128 - hw - r, 138); g.lineTo(128 - ww - r, 128); g.lineTo(128 - sw - r + 1, 84); }
        g.closePath();
      };
      romp(); g.fillStyle = stof(g, o.shirt, 128 - sw, 128 + sw); g.fill();
      if (v && !jas) { g.strokeStyle = 'rgba(0,0,0,.18)'; g.lineWidth = 1.5; g.beginPath(); g.arc(119, 82, 9, 0.5, 2.4); g.stroke(); g.beginPath(); g.arc(137, 82, 9, 0.7, 2.6); g.stroke(); }
      if (o.hals) { g.fillStyle = o.huid; g.beginPath(); g.moveTo(119, 54); g.quadraticCurveTo(128, o.hals, 137, 54); g.closePath(); g.fill(); }
      if (o.das) { g.fillStyle = o.das; g.beginPath(); g.moveTo(125, 57); g.lineTo(131, 57); g.lineTo(133, 100); g.lineTo(128, 108); g.lineTo(123, 100); g.closePath(); g.fill(); g.fillStyle = '#e9e6dc'; g.beginPath(); g.moveTo(119, 54); g.lineTo(128, 62); g.lineTo(137, 54); g.lineTo(133, 51); g.lineTo(128, 57); g.lineTo(123, 51); g.closePath(); g.fill(); }
      if (o.bloed) {
        /* F1RSTIES: zwart shirt, rode tekst F1RSTBLOOD, J*-logo en een rode bloeddruppel */
        g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillStyle = '#e0161b'; g.font = '900 ' + (v ? 6.5 : 8) + 'px sans-serif'; g.fillText('F1RSTBLOOD', 128, v ? 96 : 78);
        g.fillStyle = '#f6ecd8'; g.font = '900 ' + (v ? 15 : 19) + 'px sans-serif'; g.fillText('J*', 124, v ? 109 : 96);
        var dx = v ? 138 : 141, dy = v ? 101 : 86, dk = v ? 0.55 : 0.7;
        g.fillStyle = '#e0161b'; g.beginPath(); g.moveTo(dx, dy); g.bezierCurveTo(dx + 12 * dk, dy + 18 * dk, dx + 10 * dk, dy + 30 * dk, dx, dy + 30 * dk); g.bezierCurveTo(dx - 10 * dk, dy + 30 * dk, dx - 12 * dk, dy + 18 * dk, dx, dy); g.fill();
      }
      if (o.tekst) { g.fillStyle = o.inkt; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '900 ' + (o.tekst.length > 3 ? 9 : 17) + 'px sans-serif'; g.fillText(o.tekst, 128, v ? 100 : 90); }
      /* jas of vest over het shirt: twee panden met een opening in het midden */
      if (jas) {
        var op = jas === 'hoodie' ? 0 : (jas === 'pak' ? 7 : (jas === 'vest' ? 9 : 11));
        g.save(); romp(jas === 'vest' ? 0 : 2); g.clip();
        g.fillStyle = stof(g, jk, 128 - sw - 2, 128 + sw + 2);
        g.beginPath(); g.moveTo(60, 40); g.lineTo(128 - (jas === 'hoodie' ? 0 : 5), 50); g.lineTo(128 - op, 96); g.lineTo(128 - (jas === 'leer' ? op : 2), 140); g.lineTo(60, 140); g.closePath(); g.fill();
        g.beginPath(); g.moveTo(196, 40); g.lineTo(128 + (jas === 'hoodie' ? 0 : 5), 50); g.lineTo(128 + op, 96); g.lineTo(128 + (jas === 'leer' ? op : 2), 140); g.lineTo(196, 140); g.closePath(); g.fill();
        g.restore();
        if (jas === 'leer') {
          g.strokeStyle = 'rgba(255,255,255,.22)'; g.lineWidth = 2; g.beginPath(); g.moveTo(128 - sw + 4, 66); g.quadraticCurveTo(128 - sw + 9, 90, 128 - ww + 3, 122); g.stroke();
          g.strokeStyle = 'rgba(0,0,0,.4)'; g.lineWidth = 2; g.beginPath(); g.moveTo(128 - 6, 52); g.lineTo(128 - 17, 70); g.lineTo(128 - 10, 96); g.moveTo(128 + 6, 52); g.lineTo(128 + 17, 70); g.lineTo(128 + 10, 96); g.stroke();
          g.fillStyle = tint(jk, 0.6); g.fillRect(128 - hw - 1, 132, hw - 9, 6); g.fillRect(128 + 10, 132, hw - 9, 6);
          g.strokeStyle = '#8d949a'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(128 + 11, 96); g.lineTo(128 + 11, 132); g.stroke();
        }
        if (jas === 'pak' || lang) {
          g.fillStyle = tint(jk, 0.72); g.beginPath(); g.moveTo(128 - 6, 52); g.lineTo(128 - 20, 66); g.lineTo(128 - (lang ? 11 : 7), 96); g.lineTo(128 - 10, 70); g.closePath(); g.fill();
          g.beginPath(); g.moveTo(128 + 6, 52); g.lineTo(128 + 20, 66); g.lineTo(128 + (lang ? 11 : 7), 96); g.lineTo(128 + 10, 70); g.closePath(); g.fill();
          g.fillStyle = 'rgba(0,0,0,.55)'; g.beginPath(); g.arc(128 + 3, 108, 1.6, 0, TAU); g.arc(128 + 3, 122, 1.6, 0, TAU); g.fill();
          if (lang) { g.fillStyle = tint(jk, 0.6); g.fillRect(128 - hw - 2, 124, hw * 2 + 4, 6); g.fillStyle = '#8a7a52'; g.fillRect(128 - 5, 123, 10, 8); }
        }
        if (jas === 'hoodie') {
          g.strokeStyle = tint(jk, 0.55); g.lineWidth = 6; g.beginPath(); g.moveTo(128 - 16, 58); g.quadraticCurveTo(128, 72, 128 + 16, 58); g.stroke();
          g.strokeStyle = '#d9d5c8'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(124, 66); g.lineTo(123, 86); g.moveTo(132, 66); g.lineTo(133, 84); g.stroke();
          g.fillStyle = 'rgba(0,0,0,.22)'; g.fillRect(128 - 15, 110, 30, 16);
        }
        if (jas === 'vest') { g.fillStyle = 'rgba(0,0,0,.5)'; for (i = 0; i < 3; i++) { g.beginPath(); g.arc(128, 102 + i * 11, 1.5, 0, TAU); g.fill(); } }
      }
      if (o.schort) { g.fillStyle = '#131110'; g.beginPath(); g.moveTo(128 - ww + 1, 112); g.lineTo(128 + ww - 1, 112); g.lineTo(128 + hw + 1, 190); g.lineTo(128 - hw - 1, 190); g.closePath(); g.fill(); g.fillStyle = '#f9b233'; g.font = '900 14px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('J*', 128, 150); g.strokeStyle = 'rgba(255,255,255,.12)'; g.lineWidth = 1; g.strokeRect(128 - 11, 160, 22, 14); }
      /* schaduw onder de kin en langs de zij */
      var sch = g.createLinearGradient(0, 54, 0, 76); sch.addColorStop(0, 'rgba(0,0,0,.4)'); sch.addColorStop(1, 'rgba(0,0,0,0)');
      g.save(); romp(2); g.clip(); g.fillStyle = sch; g.fillRect(100, 54, 56, 22); g.restore();

      /* ---- de arm met het glas (voor het lijf) ---- */
      var hx = 128 + sw - 2, hy = 104;
      g.strokeStyle = tint(mouwK, 1.0); g.lineWidth = arm;
      g.beginPath(); g.moveTo(128 + sw - 3, 64); g.lineTo(128 + sw + 4, 104); g.stroke();
      g.strokeStyle = (!jas && o.kort) ? o.huid : tint(mouwK, 1.08); g.lineWidth = arm - 1;
      g.beginPath(); g.moveTo(128 + sw + 4, 104); g.lineTo(hx + 5, hy + 2); g.stroke();
      g.strokeStyle = 'rgba(0,0,0,.3)'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(128 + sw + 6, 108); g.lineTo(hx + 8, hy + 7); g.stroke();
      if (o.glas !== false) {
        if (o.wijnglas) {
          g.fillStyle = 'rgba(225,240,250,.55)'; g.beginPath(); g.moveTo(hx - 8, 74); g.lineTo(hx + 8, 74); g.quadraticCurveTo(hx + 8, 92, hx, 94); g.quadraticCurveTo(hx - 8, 92, hx - 8, 74); g.fill();
          g.fillStyle = o.glas || '#6a1422'; g.beginPath(); g.moveTo(hx - 7, 82); g.lineTo(hx + 7, 82); g.quadraticCurveTo(hx + 6, 92, hx, 93); g.quadraticCurveTo(hx - 6, 92, hx - 7, 82); g.fill();
          g.strokeStyle = 'rgba(225,240,250,.8)'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(hx, 94); g.lineTo(hx, 106); g.stroke();
        } else {
          var gg = g.createLinearGradient(hx - 8, 0, hx + 8, 0); gg.addColorStop(0, tint(o.glas || '#e09a1c', 1.3)); gg.addColorStop(1, tint(o.glas || '#e09a1c', 0.6));
          g.fillStyle = 'rgba(225,240,250,.5)'; g.beginPath(); g.moveTo(hx - 9, 74); g.lineTo(hx + 9, 74); g.lineTo(hx + 7, 104); g.lineTo(hx - 7, 104); g.closePath(); g.fill();
          g.fillStyle = gg; g.beginPath(); g.moveTo(hx - 8, 82); g.lineTo(hx + 8, 82); g.lineTo(hx + 6.5, 103); g.lineTo(hx - 6.5, 103); g.closePath(); g.fill();
          g.fillStyle = '#f6f0de'; g.fillRect(hx - 8, 78, 16, 5); g.fillStyle = 'rgba(255,255,255,.6)'; g.fillRect(hx - 6, 80, 2, 22);
        }
      }
      g.fillStyle = o.huid; g.beginPath(); g.ellipse(hx + 1, hy, 7, 6, 0, 0, TAU); g.fill();
      g.strokeStyle = tint(o.huid, 0.7); g.lineWidth = 1; for (i = 0; i < 3; i++) { g.beginPath(); g.moveTo(hx - 4, hy - 3 + i * 3); g.lineTo(hx + 5, hy - 3 + i * 3); g.stroke(); }

      /* ---- haar dat achter het hoofd valt ---- */
      var rx = v ? 12 : 13, hc = 30;
      g.fillStyle = o.haar;
      if (o.kapsel === 'lang') { g.beginPath(); g.moveTo(128 - rx - 3, 22); g.quadraticCurveTo(128 - rx - 9, 56, 128 - rx - 3, 82); g.lineTo(128 + rx + 3, 82); g.quadraticCurveTo(128 + rx + 9, 56, 128 + rx + 3, 22); g.closePath(); g.fill(); }
      if (o.kapsel === 'krul') { for (i = 0; i < 12; i++) { g.beginPath(); g.arc(128 - 16 + (i % 4) * 11, 16 + Math.floor(i / 4) * 13, 9, 0, TAU); g.fill(); } }
      if (o.kapsel === 'staart') { g.beginPath(); g.moveTo(128 + 8, 18); g.quadraticCurveTo(128 + 30, 26, 128 + 22, 70); g.quadraticCurveTo(128 + 14, 56, 128 + 10, 34); g.closePath(); g.fill(); }
      if (o.kapsel === 'knot') { g.beginPath(); g.arc(128, 9, 7, 0, TAU); g.fill(); }

      /* ---- hals en hoofd ---- */
      g.fillStyle = tint(o.huid, 0.72); g.fillRect(128 - (v ? 4.5 : 6.5), 42, v ? 9 : 13, 14);
      var hd = g.createRadialGradient(128 - 5, hc - 6, 2, 128, hc, 22);
      hd.addColorStop(0, tint(o.huid, 1.12)); hd.addColorStop(0.6, o.huid); hd.addColorStop(1, tint(o.huid, 0.55));
      g.fillStyle = hd; g.beginPath();
      if (v) { g.moveTo(128 - rx, 26); g.quadraticCurveTo(128 - rx, 12, 128, 12); g.quadraticCurveTo(128 + rx, 12, 128 + rx, 26); g.quadraticCurveTo(128 + rx, 40, 128 + 5, 47); g.quadraticCurveTo(128, 50, 128 - 5, 47); g.quadraticCurveTo(128 - rx, 40, 128 - rx, 26); }
      else { g.moveTo(128 - rx, 26); g.quadraticCurveTo(128 - rx, 12, 128, 12); g.quadraticCurveTo(128 + rx, 12, 128 + rx, 26); g.lineTo(128 + rx - 1, 38); g.lineTo(128 + 7, 47); g.lineTo(128 - 7, 47); g.lineTo(128 - rx + 1, 38); }
      g.closePath(); g.fill();
      g.fillStyle = tint(o.huid, 0.8); g.beginPath(); g.ellipse(128 - rx - 0.5, 31, 2, 4, 0, 0, TAU); g.ellipse(128 + rx + 0.5, 31, 2, 4, 0, 0, TAU); g.fill();
      /* schaduw aan één kant van het gezicht, zoals onder een lamp */
      g.save(); g.beginPath(); g.rect(128 + 3, 12, rx, 38); g.clip(); g.fillStyle = 'rgba(0,0,0,.22)'; g.beginPath(); g.ellipse(128, hc, rx, 19, 0, 0, TAU); g.fill(); g.restore();

      /* ---- gezicht ---- */
      g.fillStyle = 'rgba(40,24,16,.3)'; g.beginPath(); g.ellipse(128 - 5.5, 28.5, 4.2, 2.6, 0, 0, TAU); g.ellipse(128 + 5.5, 28.5, 4.2, 2.6, 0, 0, TAU); g.fill();
      g.fillStyle = '#f2efe6'; g.beginPath(); g.ellipse(128 - 5.5, 29, 2.6, 1.3, 0, 0, TAU); g.ellipse(128 + 5.5, 29, 2.6, 1.3, 0, 0, TAU); g.fill();
      g.fillStyle = o.oog || '#2a1a10'; g.beginPath(); g.arc(128 - 5.3, 29, 1.3, 0, TAU); g.arc(128 + 5.7, 29, 1.3, 0, TAU); g.fill();
      g.strokeStyle = v ? '#1a120c' : tint(o.haar === '#b9b4a6' ? '#6a665c' : o.haar, 0.7); g.lineWidth = v ? 1.1 : 1.8;
      g.beginPath(); g.moveTo(128 - 9, v ? 25.5 : 26); g.quadraticCurveTo(128 - 5, v ? 23.5 : 24.5, 128 - 2, 26); g.moveTo(128 + 2, 26); g.quadraticCurveTo(128 + 5, v ? 23.5 : 24.5, 128 + 9, v ? 25.5 : 26); g.stroke();
      if (v) { g.strokeStyle = '#14100c'; g.lineWidth = 1; g.beginPath(); g.moveTo(128 - 8.4, 28.4); g.quadraticCurveTo(128 - 5.5, 26.8, 128 - 2.8, 28.4); g.moveTo(128 + 2.8, 28.4); g.quadraticCurveTo(128 + 5.5, 26.8, 128 + 8.4, 28.4); g.stroke(); }
      g.strokeStyle = 'rgba(60,30,18,.5)'; g.lineWidth = 1.3; g.beginPath(); g.moveTo(128 + 0.5, 29); g.lineTo(128 + 1.8, 36); g.lineTo(128 - 1.5, 36.6); g.stroke();
      g.fillStyle = 'rgba(255,255,255,.18)'; g.fillRect(128 - 1, 29, 1.2, 6);
      if (v) { g.fillStyle = o.lip || '#9c2f2c'; g.beginPath(); g.moveTo(128 - 4.2, 40.6); g.quadraticCurveTo(128 - 2, 38.8, 128, 39.8); g.quadraticCurveTo(128 + 2, 38.8, 128 + 4.2, 40.6); g.quadraticCurveTo(128, 43.6, 128 - 4.2, 40.6); g.fill(); }
      else { g.strokeStyle = 'rgba(80,36,26,.85)'; g.lineWidth = 1.4; g.beginPath(); g.moveTo(128 - 4.5, 40.6); g.lineTo(128 + 4.5, 40.6); g.stroke(); g.strokeStyle = 'rgba(0,0,0,.18)'; g.beginPath(); g.moveTo(128 - 3, 43.2); g.lineTo(128 + 3, 43.2); g.stroke(); }
      if (o.stoppels) { g.fillStyle = 'rgba(30,22,16,.3)'; g.beginPath(); g.moveTo(128 - rx + 1, 33); g.lineTo(128 - rx + 1, 38); g.lineTo(128 - 7, 47); g.lineTo(128 + 7, 47); g.lineTo(128 + rx - 1, 38); g.lineTo(128 + rx - 1, 33); g.quadraticCurveTo(128 + 5, 37, 128, 37); g.quadraticCurveTo(128 - 5, 37, 128 - rx + 1, 33); g.fill(); }
      if (o.baard) { g.fillStyle = o.haar; g.beginPath(); g.moveTo(128 - rx, 30); g.lineTo(128 - rx + 1, 40); g.quadraticCurveTo(128 - 6, 52, 128, 53); g.quadraticCurveTo(128 + 6, 52, 128 + rx - 1, 40); g.lineTo(128 + rx, 30); g.quadraticCurveTo(128 + 6, 38, 128 + 4, 38.6); g.lineTo(128 - 4, 38.6); g.quadraticCurveTo(128 - 6, 38, 128 - rx, 30); g.fill(); g.fillStyle = 'rgba(70,30,22,.9)'; g.fillRect(128 - 3.5, 40.4, 7, 1.3); }
      if (o.snor) { g.fillStyle = o.haar; g.beginPath(); g.moveTo(128, 37.4); g.quadraticCurveTo(128 - 5, 36.6, 128 - 7.5, 41.5); g.quadraticCurveTo(128 - 3, 40.4, 128, 39.6); g.quadraticCurveTo(128 + 3, 40.4, 128 + 7.5, 41.5); g.quadraticCurveTo(128 + 5, 36.6, 128, 37.4); g.fill(); }

      /* ---- haar bovenop ---- */
      g.fillStyle = o.haar;
      if (o.pet) { g.fillStyle = o.pet === true ? '#131214' : o.pet; g.beginPath(); g.moveTo(128 - rx - 1, 23); g.quadraticCurveTo(128 - rx - 1, 8, 128, 8); g.quadraticCurveTo(128 + rx + 1, 8, 128 + rx + 1, 23); g.closePath(); g.fill(); g.beginPath(); g.moveTo(128 - 2, 20); g.quadraticCurveTo(128 + 16, 17, 128 + 27, 23); g.quadraticCurveTo(128 + 14, 25, 128 - 2, 24); g.closePath(); g.fill(); g.fillStyle = 'rgba(255,255,255,.12)'; g.fillRect(128 - 8, 11, 7, 2); }
      else if (o.muts) { g.fillStyle = o.muts; g.beginPath(); g.moveTo(128 - rx - 1.5, 25); g.quadraticCurveTo(128 - rx - 1, 5, 128, 5); g.quadraticCurveTo(128 + rx + 1, 5, 128 + rx + 1.5, 25); g.closePath(); g.fill(); g.fillStyle = tint(o.muts, 0.7); g.fillRect(128 - rx - 1.5, 20, rx * 2 + 3, 5); }
      else if (o.kapsel === 'kaal') { g.fillStyle = 'rgba(255,255,255,.2)'; g.beginPath(); g.ellipse(128 - 4, 16, 5, 2.4, -0.3, 0, TAU); g.fill(); }
      else if (o.kapsel === 'bob') { g.beginPath(); g.moveTo(128 - rx - 3, 46); g.quadraticCurveTo(128 - rx - 5, 8, 128, 8); g.quadraticCurveTo(128 + rx + 5, 8, 128 + rx + 3, 46); g.lineTo(128 + rx - 2, 44); g.quadraticCurveTo(128 + rx, 26, 128 + 4, 19); g.quadraticCurveTo(128 - 6, 24, 128 - rx + 1, 24); g.lineTo(128 - rx + 2, 44); g.closePath(); g.fill(); }
      else if (o.kapsel === 'lang' || o.kapsel === 'staart' || o.kapsel === 'knot') { g.beginPath(); g.moveTo(128 - rx - 1.5, 30); g.quadraticCurveTo(128 - rx - 2, 9, 128, 9); g.quadraticCurveTo(128 + rx + 2, 9, 128 + rx + 1.5, 30); g.quadraticCurveTo(128 + rx - 1, 20, 128 + 3, 17.5); g.quadraticCurveTo(128 - 5, 22, 128 - rx + 1, 22); g.closePath(); g.fill(); if (o.kapsel === 'lang') { g.fillRect(128 - rx - 2.5, 26, 3.5, 34); g.fillRect(128 + rx - 1, 26, 3.5, 34); } }
      else if (o.kapsel === 'krul') { for (i = 0; i < 6; i++) { g.beginPath(); g.arc(128 - 13 + i * 5.2, 13 + (i % 2) * 2.5, 6, 0, TAU); g.fill(); } }
      else { g.beginPath(); g.moveTo(128 - rx - 0.5, 28); g.quadraticCurveTo(128 - rx - 1.5, 9, 128, 9.5); g.quadraticCurveTo(128 + rx + 1.5, 9, 128 + rx + 0.5, 28); g.lineTo(128 + rx - 1.5, 22); g.quadraticCurveTo(128 + 4, 17, 128 - 4, 18.5); g.quadraticCurveTo(128 - 9, 19, 128 - rx + 1.5, 23); g.closePath(); g.fill(); }
      if (!o.pet && !o.muts && o.kapsel !== 'kaal') { g.strokeStyle = 'rgba(255,255,255,.14)'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(128 - 8, 13); g.quadraticCurveTo(128 - 2, 10.5, 128 + 3, 12); g.stroke(); }
      if (o.bril) { g.strokeStyle = '#0e0d0c'; g.lineWidth = 1.4; g.strokeRect(128 - 9.5, 26, 7.5, 5.5); g.strokeRect(128 + 2, 26, 7.5, 5.5); g.beginPath(); g.moveTo(128 - 2, 28); g.lineTo(128 + 2, 28); g.stroke(); g.fillStyle = 'rgba(200,225,255,.22)'; g.fillRect(128 - 9.5, 26, 7.5, 5.5); g.fillRect(128 + 2, 26, 7.5, 5.5); }
      if (o.oorbel) { g.fillStyle = '#e3b23a'; g.beginPath(); g.arc(128 - rx - 0.5, 37, 1.8, 0, TAU); g.arc(128 + rx + 0.5, 37, 1.8, 0, TAU); g.fill(); }
      if (o.ketting) { g.strokeStyle = '#e3b23a'; g.lineWidth = 1.2; g.beginPath(); g.arc(128, 52, 8, 0.4, Math.PI - 0.4); g.stroke(); }
    };
  }
  /* Vier mannen en vier vrouwen: het publiek van een stad om kwart over twaalf. */
  BEELDEN.bezoeker1 = mens({ shirt: '#6e7276', jas: 'leer', jaskleur: '#3b2a1d', huid: '#d9a986', haar: '#2a1a10', stoppels: true, broek: '#2b3442', glas: '#e0a024' });
  BEELDEN.bezoeker2 = mens({ v: true, shirt: '#6a1a24', jas: 'lang', jaskleur: '#17181b', huid: '#c48e68', haar: '#120e0b', kapsel: 'lang', hals: 68, rok: '#6a1a24', hak: true, oorbel: true, glas: '#6a1422', wijnglas: true, lip: '#8c1f24' });
  BEELDEN.bezoeker3 = mens({ shirt: '#d9d5c8', jas: 'lang', jaskleur: '#8a7450', huid: '#e2bb9c', haar: '#b9b4a6', baard: true, das: '#3a2a2a', broek: '#3a3530', glas: '#c7651c' });
  BEELDEN.bezoeker4 = mens({ v: true, shirt: '#d8d2c4', jas: 'leer', jaskleur: '#3a5273', huid: '#e8c3a4', haar: '#8f3d1c', kapsel: 'staart', bril: true, broek: '#1f2630', glas: '#e0a024', lip: '#a8433a' });
  BEELDEN.bezoeker5 = mens({ shirt: '#e4e1d8', jas: 'pak', jaskleur: '#1d2026', huid: '#7a5038', haar: '#100c0a', kapsel: 'kaal', snor: true, das: '#5a1218', broek: '#1d2026', glas: '#3a2a22' });
  BEELDEN.bezoeker6 = mens({ v: true, shirt: '#22443c', jas: 'lang', jaskleur: '#2f5a4e', huid: '#7a5038', haar: '#14100d', kapsel: 'krul', hals: 66, rok: '#1a1c1f', rokLang: true, ketting: true, oorbel: true, hak: true, lip: '#7a1f33', glas: '#e0a024' });
  BEELDEN.bezoeker7 = mens({ v: true, shirt: '#b9b4c4', jas: 'leer', jaskleur: '#111214', huid: '#e2bb9c', haar: '#c9b072', kapsel: 'bob', hals: 64, broek: '#111214', glas: '#b04a78', wijnglas: true, lip: '#a8324a' });
  BEELDEN.bezoeker8 = mens({ shirt: '#141416', jas: 'vest', jaskleur: '#2a2a2e', huid: '#d9a986', haar: '#5a3a1c', kapsel: 'lang', stoppels: true, snor: true, tekst: 'METAL', inkt: '#c9ccd0', broek: '#0e0e10', kort: true, glas: '#e0a024' });
  BEELDEN.f1rstie = mens({ shirt: '#0c0c0e', huid: '#d9a986', haar: '#16120d', pet: true, bloed: true, stoppels: true, kort: true, glas: '#8c1a16', broek: '#1b1c20' });
  BEELDEN.f1rstie2 = mens({ v: true, shirt: '#0c0c0e', huid: '#e8c3a4', haar: '#a0201a', kapsel: 'staart', bloed: true, oorbel: true, lip: '#a0201a', glas: '#8c1a16', broek: '#1b1c20' });
  BEELDEN.f1rstiezit = zittend(BEELDEN.f1rstie, '#1b1c20', true); BEELDEN.f1rstie2zit = zittend(BEELDEN.f1rstie2, '#1b1c20', true);
  BEELDEN.f1rstiebank = zittend(BEELDEN.f1rstie, '#1b1c20', false); BEELDEN.f1rstie2bank = zittend(BEELDEN.f1rstie2, '#1b1c20', false);
  BEELDEN.barman = mens({ shirt: '#dedad0', jas: 'vest', jaskleur: '#141416', huid: '#c99a76', haar: '#16120d', baard: true, schort: true, glas: false, broek: '#141416' });
  BEELDEN.barvrouw = mens({ v: true, shirt: '#dedad0', jas: 'vest', jaskleur: '#141416', huid: '#b98660', haar: '#2a1a10', kapsel: 'knot', schort: true, glas: false, oorbel: true, broek: '#141416' });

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
  /* een leeg, platgetrapt blikje dat over het perron ratelt */
  BEELDEN.blikje = function (g, s) {
    schaduw(g, s, 62);
    var al = g.createLinearGradient(60, 0, 196, 0);
    al.addColorStop(0, '#4c5257'); al.addColorStop(0.2, '#e9edef'); al.addColorStop(0.45, '#8f989e'); al.addColorStop(0.7, '#d6dcdf'); al.addColorStop(1, '#3a4045');
    var romp = function () { g.beginPath(); g.moveTo(76, 62); g.lineTo(180, 54); g.lineTo(190, 112); g.lineTo(164, 142); g.lineTo(188, 176); g.lineTo(182, 238); g.lineTo(78, 242); g.lineTo(70, 190); g.lineTo(94, 150); g.lineTo(64, 118); g.closePath(); };
    romp(); g.fillStyle = al; g.fill();
    /* bedrukking: een gele band met een streep */
    g.save(); romp(); g.clip();
    g.fillStyle = 'rgba(226,170,20,.92)'; g.fillRect(40, 92, 180, 92);
    g.fillStyle = 'rgba(20,20,22,.85)'; g.fillRect(40, 132, 180, 12);
    var gl = g.createLinearGradient(60, 0, 196, 0); gl.addColorStop(0, 'rgba(0,0,0,.5)'); gl.addColorStop(0.2, 'rgba(255,255,255,.35)'); gl.addColorStop(0.5, 'rgba(0,0,0,.15)'); gl.addColorStop(0.72, 'rgba(255,255,255,.2)'); gl.addColorStop(1, 'rgba(0,0,0,.55)');
    g.fillStyle = gl; g.fillRect(40, 40, 180, 210);
    /* vouwen van het indeuken */
    g.strokeStyle = 'rgba(0,0,0,.45)'; g.lineWidth = 3; g.beginPath(); g.moveTo(64, 118); g.lineTo(120, 136); g.lineTo(164, 142); g.moveTo(94, 150); g.lineTo(140, 160); g.lineTo(188, 176); g.moveTo(120, 136); g.lineTo(108, 190); g.stroke();
    g.strokeStyle = 'rgba(255,255,255,.5)'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(66, 116); g.lineTo(120, 133); g.lineTo(164, 139); g.moveTo(96, 147); g.lineTo(140, 157); g.stroke();
    g.restore();
    romp(); g.strokeStyle = '#1b1e21'; g.lineWidth = 2.5; g.lineJoin = 'round'; g.stroke();
    /* deksel met lipje en gat */
    var dk = g.createLinearGradient(0, 44, 0, 70); dk.addColorStop(0, '#f4f7f8'); dk.addColorStop(1, '#7d868c');
    g.fillStyle = dk; g.beginPath(); g.ellipse(128, 58, 53, 13, -0.07, 0, TAU); g.fill(); g.stroke();
    g.fillStyle = '#08090a'; g.beginPath(); g.ellipse(142, 59, 15, 6, -0.07, 0, TAU); g.fill();
    g.fillStyle = '#c9d0d4'; g.beginPath(); g.ellipse(110, 56, 14, 5, -0.2, 0, TAU); g.fill(); g.fillStyle = '#5a6268'; g.beginPath(); g.ellipse(108, 56, 5, 2, -0.2, 0, TAU); g.fill();
    /* een opengescheurde bek met scherpe randen */
    g.fillStyle = '#08090a'; g.beginPath(); g.moveTo(92, 204); g.lineTo(104, 196); g.lineTo(114, 206); g.lineTo(126, 194); g.lineTo(138, 206); g.lineTo(150, 195); g.lineTo(166, 202); g.lineTo(158, 222); g.lineTo(146, 214); g.lineTo(136, 226); g.lineTo(124, 215); g.lineTo(112, 226); g.lineTo(102, 216); g.closePath(); g.fill();
    g.strokeStyle = 'rgba(240,245,248,.8)'; g.lineWidth = 1.5; g.stroke();
    gloeioog(g, 106, 112, 8, '255,80,30'); gloeioog(g, 150, 110, 8, '255,80,30');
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
  /* De hand van de speler met het gereedschap, van achteren gezien: de
     rug van de hand rechts, vier vingers om de steel, de duim eroverheen. */
  function hand(wapen, trui) {
    return mk(512, function (g, s) {
      var HUID = '#d2a17c', i;
      g.save(); g.translate(300, 330); g.rotate(-0.28);
      g.lineJoin = 'round'; g.lineCap = 'round';
      if (wapen === 1) { opener(g, 0, 60, 300, 100, '#e09a1c'); }
      if (wapen === 2) { opener(g, 0, 60, 360, 112, '#b9c2c8'); dop(g, 0, -300, 40, '#d8b040'); }
      if (wapen === 3) {
        g.fillStyle = chroom(g, -24, 24); g.fillRect(-22, -250, 44, 320);
        g.strokeStyle = 'rgba(0,0,0,.55)'; g.lineWidth = 2.5; g.strokeRect(-22, -250, 44, 320);
        var kop = g.createRadialGradient(-22, -290, 6, 0, -262, 70); kop.addColorStop(0, '#fbfdfe'); kop.addColorStop(0.5, '#9aa4ab'); kop.addColorStop(1, '#394046');
        g.fillStyle = kop; g.beginPath(); g.arc(0, -262, 66, 0, TAU); g.fill(); g.stroke();
        g.globalCompositeOperation = 'destination-out'; g.beginPath(); g.arc(0, -284, 32, 0, TAU); g.fill(); g.globalCompositeOperation = 'source-over';
        g.strokeStyle = 'rgba(0,0,0,.6)'; g.lineWidth = 4; g.beginPath(); g.arc(0, -284, 33, Math.PI, TAU); g.stroke();
        g.strokeStyle = 'rgba(255,255,255,.6)'; g.beginPath(); g.arc(0, -284, 33, 0.2, Math.PI - 0.2); g.stroke();
        g.strokeStyle = 'rgba(0,0,0,.25)'; g.lineWidth = 2; for (i = 0; i < 9; i++) { g.beginPath(); g.moveTo(-22, -150 + i * 12); g.lineTo(22, -160 + i * 12); g.stroke(); }
      }
      if (wapen === 4) {
        g.fillStyle = chroom(g, -60, 60); g.beginPath(); g.moveTo(-58, 80); g.lineTo(-58, -170); g.quadraticCurveTo(-58, -230, -18, -236);
        g.lineTo(18, -236); g.quadraticCurveTo(58, -230, 58, -170); g.lineTo(58, 80); g.closePath(); g.fill();
        g.strokeStyle = 'rgba(0,0,0,.5)'; g.lineWidth = 2.5; g.stroke();
        var mes = g.createLinearGradient(-20, 0, 20, 0); mes.addColorStop(0, '#6a4e16'); mes.addColorStop(0.4, '#f2d27a'); mes.addColorStop(1, '#6a4e16');
        g.fillStyle = mes; g.fillRect(-18, -280, 36, 46); g.fillRect(-10, -306, 20, 28); g.fillRect(-40, -270, 26, 12);
        g.fillStyle = '#16181b'; g.beginPath(); g.arc(-46, -264, 12, 0, TAU); g.fill();
        g.fillStyle = '#1e6fb5'; g.fillRect(-57, -150, 114, 70);
        var gl = g.createLinearGradient(-58, 0, 58, 0); gl.addColorStop(0, 'rgba(0,0,0,.45)'); gl.addColorStop(0.25, 'rgba(255,255,255,.3)'); gl.addColorStop(1, 'rgba(0,0,0,.5)');
        g.fillStyle = gl; g.fillRect(-57, -150, 114, 70);
        g.fillStyle = '#fff'; g.font = 'bold 40px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('CO2', 0, -114);
      }

      /* ---- de mouw ---- */
      g.save(); g.translate(4, 34); g.scale(1.12, 1);
      var mouw = function () { g.beginPath(); g.moveTo(-34, 118); g.quadraticCurveTo(30, 96, 96, 110); g.lineTo(190, 430); g.lineTo(-100, 430); g.closePath(); };
      mouw(); g.fillStyle = stof(g, trui.kleur, -80, 170); g.fill();
      g.save(); mouw(); g.clip();
      /* plooien in de stof */
      g.strokeStyle = 'rgba(0,0,0,.28)'; g.lineWidth = 7; g.beginPath(); g.moveTo(-10, 170); g.quadraticCurveTo(50, 190, 120, 168); g.moveTo(-40, 250); g.quadraticCurveTo(40, 280, 150, 244); g.moveTo(20, 330); g.quadraticCurveTo(80, 350, 170, 330); g.stroke();
      g.strokeStyle = 'rgba(255,255,255,.10)'; g.lineWidth = 5; g.beginPath(); g.moveTo(-14, 160); g.quadraticCurveTo(46, 180, 116, 158); g.moveTo(-44, 240); g.quadraticCurveTo(36, 270, 146, 234); g.stroke();
      /* de boord met ribbels */
      g.fillStyle = 'rgba(0,0,0,.3)'; g.beginPath(); g.moveTo(-40, 114); g.quadraticCurveTo(30, 92, 100, 106); g.lineTo(108, 142); g.quadraticCurveTo(34, 128, -44, 150); g.closePath(); g.fill();
      g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = 2; for (i = 0; i < 15; i++) { g.beginPath(); g.moveTo(-36 + i * 9.6, 116 - Math.sin(i / 14 * Math.PI) * 14); g.lineTo(-40 + i * 10.4, 150 - Math.sin(i / 14 * Math.PI) * 16); g.stroke(); }
      g.fillStyle = 'rgba(0,0,0,.35)'; g.beginPath(); g.moveTo(-34, 118); g.quadraticCurveTo(30, 96, 96, 110); g.lineTo(96, 122); g.quadraticCurveTo(30, 106, -34, 130); g.closePath(); g.fill();
      g.restore();
      g.fillStyle = trui.inkt; g.globalAlpha = 0.85; g.font = 'bold 40px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('J*', 50, 220); g.globalAlpha = 1;
      g.restore();

      /* ---- de hand ----
         Een stevige vuist van voren: vier dikke vingers als rollen onder
         elkaar om de steel, de duim plat over de bovenkant, de muis van de
         hand en de pols rechts. Hard licht van linksboven, diepe schaduw
         tussen de vingers. */
      var H1 = '#cf9a74', DONKER = 'rgba(38,14,5,.85)';
      g.save(); g.translate(0, 44); g.scale(1.2, 1.2); g.translate(0, -44);
      var rol = function (y, h) { var q = g.createLinearGradient(0, y, 0, y + h); q.addColorStop(0, tint(H1, 0.8)); q.addColorStop(0.2, tint(H1, 1.3)); q.addColorStop(0.5, H1); q.addColorStop(0.82, tint(H1, 0.55)); q.addColorStop(1, tint(H1, 0.32)); return q; };
      /* de muis van de hand en de pols */
      g.beginPath(); g.moveTo(22, -46); g.bezierCurveTo(52, -50, 72, -34, 78, -6); g.bezierCurveTo(84, 30, 76, 70, 70, 96); g.lineTo(72, 140); g.lineTo(-12, 144); g.lineTo(-20, 96); g.lineTo(20, 40); g.closePath();
      var pm = g.createLinearGradient(10, 0, 86, 30); pm.addColorStop(0, tint(H1, 1.05)); pm.addColorStop(0.55, tint(H1, 0.78)); pm.addColorStop(1, tint(H1, 0.36));
      g.fillStyle = pm; g.fill(); g.strokeStyle = DONKER; g.lineWidth = 1.6; g.stroke();
      /* vier vingers */
      var VING = [[-15, 29, -50, 50], [15, 30, -54, 54], [46, 28, -52, 50], [75, 23, -42, 42]];
      VING.forEach(function (v) {
        var y = v[0], h = v[1], x0 = v[2], x1 = v[3], r = h / 2;
        var pad = function () { g.beginPath(); g.moveTo(x0 + r, y); g.lineTo(x1 - r, y); g.bezierCurveTo(x1 + r * 0.5, y, x1 + r * 0.5, y + h, x1 - r, y + h); g.lineTo(x0 + r, y + h); g.bezierCurveTo(x0 - r * 0.4, y + h, x0 - r * 0.4, y, x0 + r, y); g.closePath(); };
        pad(); g.fillStyle = rol(y, h); g.fill();
        g.save(); pad(); g.clip();
        /* de vinger draait aan beide kanten van je weg: daar wordt hij donker */
        var kant = g.createLinearGradient(x0 - 6, 0, x1 + 8, 0); kant.addColorStop(0, 'rgba(38,14,5,.6)'); kant.addColorStop(0.2, 'rgba(38,14,5,0)'); kant.addColorStop(0.72, 'rgba(38,14,5,0)'); kant.addColorStop(1, 'rgba(38,14,5,.55)');
        g.fillStyle = kant; g.fillRect(x0 - 10, y - 2, x1 - x0 + 24, h + 4);
        /* het gewricht: een bolling met een plooi ervoor en erachter */
        var bol = g.createRadialGradient(14, y + h * 0.3, 1, 16, y + h * 0.42, h * 0.7); bol.addColorStop(0, 'rgba(255,226,200,.5)'); bol.addColorStop(1, 'rgba(255,226,200,0)');
        g.fillStyle = bol; g.fillRect(-10, y, 54, h);
        g.strokeStyle = 'rgba(60,24,10,.5)'; g.lineWidth = 1.6;
        g.beginPath(); g.moveTo(-2, y + 3); g.quadraticCurveTo(-6, y + r, -2, y + h - 3); g.moveTo(31, y + 3); g.quadraticCurveTo(35, y + r, 31, y + h - 3); g.stroke();
        g.strokeStyle = 'rgba(60,24,10,.25)'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(-8, y + 5); g.quadraticCurveTo(-11, y + r, -8, y + h - 5); g.stroke();
        g.restore();
        pad(); g.strokeStyle = DONKER; g.lineWidth = 2.4; g.stroke();
      });
      /* schaduw van de duim op de wijsvinger */
      g.fillStyle = 'rgba(38,14,5,.4)'; g.beginPath(); g.moveTo(-46, -15); g.lineTo(58, -15); g.lineTo(56, -6); g.lineTo(-42, -7); g.closePath(); g.fill();
      /* de duim: plat over de bovenkant, van de muis rechts naar links */
      var duim = function () { g.beginPath(); g.moveTo(74, -30); g.bezierCurveTo(60, -50, 30, -52, 4, -50); g.bezierCurveTo(-12, -49, -26, -50, -38, -46); g.bezierCurveTo(-54, -42, -54, -22, -40, -18); g.bezierCurveTo(-26, -15, -10, -17, 6, -15); g.bezierCurveTo(30, -12, 56, -8, 78, -4); g.closePath(); };
      duim(); var dq = g.createLinearGradient(0, -52, 0, -8); dq.addColorStop(0, tint(H1, 0.85)); dq.addColorStop(0.22, tint(H1, 1.32)); dq.addColorStop(0.55, H1); dq.addColorStop(1, tint(H1, 0.4));
      g.fillStyle = dq; g.fill();
      g.save(); duim(); g.clip();
      var dk = g.createLinearGradient(-54, 0, 80, 0); dk.addColorStop(0, 'rgba(38,14,5,.35)'); dk.addColorStop(0.18, 'rgba(38,14,5,0)'); dk.addColorStop(0.7, 'rgba(38,14,5,0)'); dk.addColorStop(1, 'rgba(38,14,5,.5)');
      g.fillStyle = dk; g.fillRect(-60, -56, 144, 56);
      g.strokeStyle = 'rgba(60,24,10,.5)'; g.lineWidth = 1.6; g.beginPath(); g.moveTo(-2, -48); g.quadraticCurveTo(2, -32, -2, -17); g.moveTo(4, -48); g.quadraticCurveTo(8, -32, 4, -16); g.stroke();
      g.strokeStyle = 'rgba(60,24,10,.3)'; g.beginPath(); g.moveTo(42, -46); g.quadraticCurveTo(48, -28, 44, -10); g.stroke();
      g.restore();
      duim(); g.strokeStyle = DONKER; g.lineWidth = 2.4; g.stroke();
      /* de duimnagel, bovenop het laatste kootje */
      g.beginPath(); g.moveTo(-18, -45); g.bezierCurveTo(-28, -47, -40, -45, -44, -38); g.bezierCurveTo(-46, -32, -40, -29, -32, -30); g.bezierCurveTo(-24, -31, -18, -33, -18, -45); g.closePath();
      var ng = g.createLinearGradient(0, -47, 0, -29); ng.addColorStop(0, '#f1d8c6'); ng.addColorStop(1, '#c9a48c');
      g.fillStyle = ng; g.fill(); g.strokeStyle = 'rgba(70,30,14,.7)'; g.lineWidth = 1.2; g.stroke();
      g.fillStyle = 'rgba(255,255,255,.6)'; g.beginPath(); g.ellipse(-31, -42, 8, 1.8, -0.1, 0, TAU); g.fill();
      g.restore();
      /* schaduw van de hand op de mouw */
      g.fillStyle = 'rgba(0,0,0,.3)'; g.beginPath(); g.ellipse(34, 150, 58, 7, -0.06, 0, TAU); g.fill();
      g.restore();
    }, GROOT ? 2 : 1);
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
