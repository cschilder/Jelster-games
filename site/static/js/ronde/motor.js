/* Laatste Ronde - de 3D-weergave (WebGL).
 *
 * De plattegrond wordt een keer omgezet in driehoeken (muren, vloer, plafond)
 * met het licht van de lampen erin verwerkt. Deuren, vijanden en voorwerpen
 * worden elk beeld opnieuw getekend als platte plaatjes die naar je toe draaien.
 */
(function () {
  'use strict';
  var LR = window.LR = window.LR || {};
  var gl = null, canvas = null, prog = null, loc = {};
  var texturen = {};          // sleutel -> WebGLTexture
  var vast = [];              // [{tex, buf, n}] de vaste wereld
  var dynBuf = null;
  var lampen = [], level = null;
  var schaal = 1, traag = 0, vlot = 0;
  var STAP = 8;               // getallen per hoekpunt: plek 3, plaatje 2, kleur 3

  var VS = 'attribute vec3 aPos; attribute vec2 aUv; attribute vec3 aCol;' +
    'uniform mat4 uMvp; varying vec2 vUv; varying vec3 vCol; varying float vVer; varying vec3 vPos;' +
    'void main(){ gl_Position = uMvp * vec4(aPos, 1.0); vUv = aUv; vCol = aCol; vVer = gl_Position.w; vPos = aPos; }';
  var FS = 'precision mediump float; uniform sampler2D uTex; uniform vec3 uMist; uniform float uDicht; uniform float uKnip;' +
    'uniform vec3 uLamp[10]; uniform float uLicht;' +
    'varying vec2 vUv; varying vec3 vCol; varying float vVer; varying vec3 vPos;' +
    'void main(){ vec4 t = texture2D(uTex, vUv); if (t.a < uKnip) discard;' +
    ' float l = 1.0;' +
    /* het licht van elke lamp wordt per beeldpunt uitgerekend: zachte lichtkringen */
    ' if (uLicht > 0.5) { l = 0.36; for (int i = 0; i < 10; i++) { vec3 d = uLamp[i] - vPos; l += 1.25 / (1.0 + dot(d, d) * 0.75); } l = min(l, 1.7); }' +
    ' float f = clamp(exp(-uDicht * vVer), 0.0, 1.0);' +
    ' gl_FragColor = vec4(mix(uMist, t.rgb * vCol * l, f), t.a); }';

  function shader(soort, bron) {
    var s = gl.createShader(soort);
    gl.shaderSource(s, bron); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { throw new Error(gl.getShaderInfoLog(s)); }
    return s;
  }

  function start(c) {
    canvas = c;
    var opties = { alpha: false, antialias: true, powerPreference: 'high-performance' };
    try { gl = c.getContext('webgl', opties) || c.getContext('experimental-webgl', opties); } catch (e) { gl = null; }
    if (!gl) { return false; }
    prog = gl.createProgram();
    gl.attachShader(prog, shader(gl.VERTEX_SHADER, VS));
    gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { return false; }
    gl.useProgram(prog);
    ['aPos', 'aUv', 'aCol'].forEach(function (n) { loc[n] = gl.getAttribLocation(prog, n); gl.enableVertexAttribArray(loc[n]); });
    ['uMvp', 'uTex', 'uMist', 'uDicht', 'uKnip', 'uLicht'].forEach(function (n) { loc[n] = gl.getUniformLocation(prog, n); });
    loc.uLamp = gl.getUniformLocation(prog, 'uLamp[0]');
    dynBuf = gl.createBuffer();
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    c.addEventListener('webglcontextlost', function (e) { e.preventDefault(); });
    c.addEventListener('webglcontextrestored', function () { window.location.reload(); });
    return true;
  }

  function tex(sleutel, maak, herhaal) {
    if (texturen[sleutel]) { return texturen[sleutel]; }
    var t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, maak());
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    var wijze = herhaal ? gl.REPEAT : gl.CLAMP_TO_EDGE;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wijze);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wijze);
    var ext = gl.getExtension('EXT_texture_filter_anisotropic') || gl.getExtension('WEBKIT_EXT_texture_filter_anisotropic');
    if (ext) { gl.texParameterf(gl.TEXTURE_2D, ext.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(ext.MAX_TEXTURE_MAX_ANISOTROPY_EXT))); }
    texturen[sleutel] = t;
    return t;
  }
  function texVlak(naam) { return tex('v:' + naam, function () { return LR.kunst.vlak(naam); }, true); }
  function texGeheim(naam) { return tex('g:' + naam, function () { return LR.kunst.geheim(naam); }, true); }
  function texBeeld(naam) { return tex('b:' + naam, function () { return LR.kunst.beeld(naam); }, false); }

  /* Hoeveel licht valt er op een punt? Lampen hangen onder het plafond. */
  function lichtOp(x, y, z) {
    var som = 0.36;
    for (var i = 0; i < lampen.length; i++) {
      var dx = lampen[i][0] - x, dz = lampen[i][1] - z, dy = 0.85 - y;
      var d2 = dx * dx + dz * dz + dy * dy;
      if (d2 < 30) { som += 1.25 / (1 + d2 * 0.75); }
    }
    return Math.min(1.7, som);
  }
  function licht(x, z) {
    var l = lichtOp(x, 0.4, z), k = level.licht;
    return [l * k[0], l * k[1], l * k[2]];
  }

  function isMuur(c) { return c === '#' || c === '%' || c === '=' || c === 'X'; }
  function teken(x, z) { var r = level.kaart[z]; return (r && r[x]) || '#'; }

  function punt(arr, x, y, z, u, v, f) {
    var k = level.licht;      /* het lamplicht zelf komt er per beeldpunt bij */
    arr.push(x, y, z, u, v, f * k[0], f * k[1], f * k[2]);
  }
  /* Vierhoek uit vier hoekpunten [x,y,z,u,v], linksboven, rechtsboven, rechtsonder, linksonder. */
  function vier(arr, a, b, c, d, f) {
    var p = [a, b, c, a, c, d];
    for (var i = 0; i < 6; i++) { punt(arr, p[i][0], p[i][1], p[i][2], p[i][3], p[i][4], f); }
  }
  /* Muurvlak van een vakje, gezien vanuit de open buur aan kant (dx,dz). y0..y1 is de hoogte. */
  function muurvlak(arr, cx, cz, dx, dz, y0, y1, v0, v1) {
    if (dx === 1) { vier(arr, [cx + 1, y1, cz + 1, 0, v0], [cx + 1, y1, cz, 1, v0], [cx + 1, y0, cz, 1, v1], [cx + 1, y0, cz + 1, 0, v1], 0.8); }
    if (dx === -1) { vier(arr, [cx, y1, cz, 0, v0], [cx, y1, cz + 1, 1, v0], [cx, y0, cz + 1, 1, v1], [cx, y0, cz, 0, v1], 0.8); }
    if (dz === 1) { vier(arr, [cx, y1, cz + 1, 0, v0], [cx + 1, y1, cz + 1, 1, v0], [cx + 1, y0, cz + 1, 1, v1], [cx, y0, cz + 1, 0, v1], 1.0); }
    if (dz === -1) { vier(arr, [cx + 1, y1, cz, 0, v0], [cx, y1, cz, 1, v0], [cx, y0, cz, 1, v1], [cx + 1, y0, cz, 0, v1], 1.0); }
  }

  /* Aan welke muur hangt iets dat in vakje (x,z) staat? Geeft [dx,dz] of null. */
  function wand(x, z) {
    var B = [[0, -1], [-1, 0], [1, 0], [0, 1]];
    for (var i = 0; i < 4; i++) { if (isMuur(teken(x + B[i][0], z + B[i][1]))) { return B[i]; } }
    return null;
  }
  /* Een plat ding aan de muur: w breed, van y0 tot y1. */
  function wandvlak(arr, x, z, d, w, y0, y1) {
    var cx = x + 0.5 + d[0] * 0.488, cz = z + 0.5 + d[1] * 0.488, rx = -d[1] * w / 2, rz = d[0] * w / 2;
    vier(arr, [cx - rx, y1, cz - rz, 0, 0], [cx + rx, y1, cz + rz, 1, 0], [cx + rx, y0, cz + rz, 1, 1], [cx - rx, y0, cz - rz, 0, 1], 1.05);
  }
  var AFFICHES = ['poster1', 'poster2', 'poster4', 'poster3', 'poster6', 'poster5'];

  function laad(lv) {
    var i, x, z;
    level = lv;
    for (i = 0; i < vast.length; i++) { gl.deleteBuffer(vast[i].buf); }
    vast = [];
    lampen = [];
    var H = lv.kaart.length, W = lv.kaart[0].length;
    for (z = 0; z < H; z++) { for (x = 0; x < W; x++) { if (teken(x, z) === 'L') { lampen.push([x + 0.5, z + 0.5]); } } }
    var groepen = {};
    function groep(sleutel) { return groepen[sleutel] || (groepen[sleutel] = []); }
    var BUREN = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    for (z = 0; z < H; z++) {
      for (x = 0; x < W; x++) {
        var c = teken(x, z);
        if (isMuur(c)) { continue; }
        /* sommige rijen hebben een andere vloer, zoals de dienstgang tussen twee metrobuizen */
        vier(groep(lv.vloer2 && z >= lv.vloer2.van && z <= lv.vloer2.tot ? lv.vloer2.naam : lv.vloer), [x, 0, z, x, z], [x + 1, 0, z, x + 1, z], [x + 1, 0, z + 1, x + 1, z + 1], [x, 0, z + 1, x, z + 1], 0.95);
        vier(groep(lv.plafond), [x, 1, z, x, z], [x + 1, 1, z, x + 1, z], [x + 1, 1, z + 1, x + 1, z + 1], [x, 1, z + 1, x, z + 1], 0.75);
        for (i = 0; i < 4; i++) {
          var nx = x + BUREN[i][0], nz = z + BUREN[i][1], n = teken(nx, nz);
          if (!isMuur(n)) { continue; }
          var naam = n === 'X' ? 'uitgang' : lv.muren[n];
          /* het vlak ligt op de rand van het buurvakje, aan onze kant */
          muurvlak(groep(naam), nx, nz, -BUREN[i][0], -BUREN[i][1], 0, 1, 0, 1);
        }
        if (c === 'R' || c === 'N') {   /* de toog of de keukentafel: een laag blok met een blad erop */
          for (i = 0; i < 4; i++) {
            var buur = teken(x + BUREN[i][0], z + BUREN[i][1]);
            if (buur !== 'R' && buur !== 'N' && !isMuur(buur)) { muurvlak(groep(lv.tafel ? 'tafelzij' : 'toog'), x, z, BUREN[i][0], BUREN[i][1], 0, 0.46, 0.54, 1); }
          }
          vier(groep(lv.tafel ? 'tafelblad' : 'toogblad'), [x, 0.46, z, 0, 0], [x + 1, 0.46, z, 1, 0], [x + 1, 0.46, z + 1, 1, 1], [x, 0.46, z + 1, 0, 1], 1.1);
        }
        if (c === 'H' || c === 'z') {   /* de zitbank: een lage zitting met een rugleuning aan de kant van de muur */
          var isBank = function (t) { return t === 'H' || t === 'z'; }, isTafel = function (t) { return t === 'R' || t === 'N'; };
          var aanTafel = false;
          for (i = 0; i < 4; i++) { if (isTafel(teken(x + BUREN[i][0], z + BUREN[i][1]))) { aanTafel = true; } }
          for (i = 0; i < 4; i++) {
            var bb = teken(x + BUREN[i][0], z + BUREN[i][1]), over = teken(x - BUREN[i][0], z - BUREN[i][1]);
            if (isBank(bb) || isTafel(bb)) { continue; }
            var leuning = !isMuur(bb) && (isTafel(over) || (!aanTafel && isBank(over)));
            muurvlak(groep('bankzij'), x, z, BUREN[i][0], BUREN[i][1], 0, leuning ? 0.56 : 0.24, leuning ? 0.44 : 0.76, 1);
            if (leuning) { muurvlak(groep('bankzij'), x + BUREN[i][0], z + BUREN[i][1], -BUREN[i][0], -BUREN[i][1], 0.24, 0.56, 0.44, 0.76); }
          }
          vier(groep('bankzit'), [x, 0.24, z, 0, 0], [x + 1, 0.24, z, 1, 0], [x + 1, 0.24, z + 1, 1, 1], [x, 0.24, z + 1, 0, 1], 1.0);
        }
        if (c === 'A' || c === 'i') {
          var d = wand(x, z);
          if (d && c === 'A') { var lijst = lv.affiches || AFFICHES; wandvlak(groep('b:' + lijst[(x * 3 + z * 5) % lijst.length]), x, z, d, 0.66, 0.2, 0.86); }
          if (d && c === 'i') { wandvlak(groep('b:dart'), x, z, d, 0.44, 0.36, 0.8); }
        }
      }
    }
    Object.keys(groepen).forEach(function (naam) {
      var data = new Float32Array(groepen[naam]);
      var buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      vast.push({ tex: naam.indexOf('b:') === 0 ? texBeeld(naam.slice(2)) : texVlak(naam), buf: buf, n: data.length / STAP });
    });
  }

  function pasMaat() {
    var dpr = Math.min(window.devicePixelRatio || 1, 3);
    var w = Math.max(2, Math.round(canvas.clientWidth * dpr * schaal));
    var h = Math.max(2, Math.round(canvas.clientHeight * dpr * schaal));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  }

  /* Houdt het spel vloeiend: te traag -> iets minder scherp, ruimte over -> weer scherper. */
  function meet(dt) {
    if (dt > 0.024) { traag++; vlot = 0; } else if (dt < 0.0175) { vlot++; traag = Math.max(0, traag - 1); }
    if (traag > 45 && schaal > 0.45) { schaal = Math.max(0.45, schaal * 0.85); traag = 0; pasMaat(); }
    if (vlot > 600 && schaal < 1) { schaal = Math.min(1, schaal * 1.1); vlot = 0; pasMaat(); }
  }

  function matrix(cam) {
    var asp = canvas.width / canvas.height;
    var fovy = asp >= 1 ? 1.08 : Math.min(1.7, 2 * Math.atan(Math.tan(0.54) / Math.max(0.6, asp) * 1.15));
    var f = 1 / Math.tan(fovy / 2), near = 0.04, far = 70;
    var ch = Math.cos(cam.helling), sh = Math.sin(cam.helling);
    var fx = Math.cos(cam.hoek) * ch, fy = sh, fz = Math.sin(cam.hoek) * ch;
    var rx = -Math.sin(cam.hoek), rz = Math.cos(cam.hoek);
    var ux = -rz * fy, uy = rz * fx - rx * fz, uz = rx * fy;
    var ex = cam.x, ey = cam.y, ez = cam.z;
    var v = [rx, ux, -fx, 0, 0, uy, -fy, 0, rz, uz, -fz, 0,
      -(rx * ex + rz * ez), -(ux * ex + uy * ey + uz * ez), fx * ex + fy * ey + fz * ez, 1];
    var p = [f / asp, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) / (near - far), -1, 0, 0, 2 * far * near / (near - far), 0];
    var m = new Float32Array(16);
    for (var k = 0; k < 4; k++) {
      for (var r = 0; r < 4; r++) {
        m[k * 4 + r] = p[r] * v[k * 4] + p[4 + r] * v[k * 4 + 1] + p[8 + r] * v[k * 4 + 2] + p[12 + r] * v[k * 4 + 3];
      }
    }
    return m;
  }

  function bind() {
    gl.vertexAttribPointer(loc.aPos, 3, gl.FLOAT, false, STAP * 4, 0);
    gl.vertexAttribPointer(loc.aUv, 2, gl.FLOAT, false, STAP * 4, 12);
    gl.vertexAttribPointer(loc.aCol, 3, gl.FLOAT, false, STAP * 4, 20);
  }
  function tekenLos(t, arr) {
    if (!arr.length) { return; }
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.bindBuffer(gl.ARRAY_BUFFER, dynBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(arr), gl.DYNAMIC_DRAW);
    bind();
    gl.drawArrays(gl.TRIANGLES, 0, arr.length / STAP);
  }

  /* cam: {x,y,z,hoek,helling}; deuren: [{x,z,open,soort,dwars}];
     beelden: [{x,y,z,w,h,beeld,rol,kleur,gloed}]; mist: extra kleur (vertraagde tijd). */
  function beeld(cam, deuren, beelden, waas) {
    var i, d;
    pasMaat();
    gl.viewport(0, 0, canvas.width, canvas.height);
    var mist = level.mist;
    var mr = mist[0] + waas * 0.10, mg = mist[1] + waas * 0.06, mb = mist[2];
    gl.clearColor(mr, mg, mb, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.uniformMatrix4fv(loc.uMvp, false, matrix(cam));
    gl.uniform3f(loc.uMist, mr, mg, mb);
    gl.uniform1f(loc.uDicht, 0.11);
    gl.uniform1f(loc.uKnip, 0.5);
    gl.uniform1i(loc.uTex, 0);
    var lampData = new Float32Array(30);
    for (i = 0; i < 10; i++) {
      if (lampen[i]) { lampData[i * 3] = lampen[i][0]; lampData[i * 3 + 1] = 0.85; lampData[i * 3 + 2] = lampen[i][1]; }
      else { lampData[i * 3 + 1] = -9999; }
    }
    gl.uniform3fv(loc.uLamp, lampData);
    gl.uniform1f(loc.uLicht, 1);
    gl.disable(gl.BLEND); gl.depthMask(true);
    for (i = 0; i < vast.length; i++) {
      gl.bindTexture(gl.TEXTURE_2D, vast[i].tex);
      gl.bindBuffer(gl.ARRAY_BUFFER, vast[i].buf);
      bind();
      gl.drawArrays(gl.TRIANGLES, 0, vast[i].n);
    }
    /* deuren en geheime muren zakken in de vloer */
    var hout = [], stil = [];
    for (i = 0; i < deuren.length; i++) {
      d = deuren[i];
      if (d.open >= 1) { continue; }
      var y0 = -d.open, y1 = 1 - d.open;
      if (d.soort === 'D') {
        if (d.dwars) { vier(hout, [d.x, y1, d.z + 0.5, 0, 0], [d.x + 1, y1, d.z + 0.5, 1, 0], [d.x + 1, y0, d.z + 0.5, 1, 1], [d.x, y0, d.z + 0.5, 0, 1], 1.0); }
        else { vier(hout, [d.x + 0.5, y1, d.z, 0, 0], [d.x + 0.5, y1, d.z + 1, 1, 0], [d.x + 0.5, y0, d.z + 1, 1, 1], [d.x + 0.5, y0, d.z, 0, 1], 0.85); }
      } else {
        var B = [[1, 0], [-1, 0], [0, 1], [0, -1]];
        for (var b = 0; b < 4; b++) {
          if (!isMuur(teken(d.x + B[b][0], d.z + B[b][1]))) { muurvlak(stil, d.x, d.z, B[b][0], B[b][1], y0, y1, 0, 1); }
        }
      }
    }
    tekenLos(texVlak('deur'), hout);
    tekenLos(texGeheim(level.muren['#']), stil);

    /* plaatjes: eerst de harde, daarna de zachte (gloed, wolken) van ver naar dichtbij */
    gl.uniform1f(loc.uLicht, 0);
    var rx = -Math.sin(cam.hoek), rz = Math.cos(cam.hoek);
    var hard = {}, zacht = [];
    function quad(arr, s) {
      var co = Math.cos(s.rol || 0), si = Math.sin(s.rol || 0), hw = s.w / 2, hh = s.h / 2, k = s.kleur;
      var hoeken = [[-hw, hh, 0, 0], [hw, hh, 1, 0], [hw, -hh, 1, 1], [-hw, hh, 0, 0], [hw, -hh, 1, 1], [-hw, -hh, 0, 1]];
      for (var n = 0; n < 6; n++) {
        var lx = hoeken[n][0] * co - hoeken[n][1] * si, ly = hoeken[n][0] * si + hoeken[n][1] * co;
        arr.push(s.x + rx * lx, s.y + ly, s.z + rz * lx, hoeken[n][2], hoeken[n][3], k[0], k[1], k[2]);
      }
    }
    for (i = 0; i < beelden.length; i++) {
      var s = beelden[i];
      if (s.gloed) { s.ver = (s.x - cam.x) * (s.x - cam.x) + (s.z - cam.z) * (s.z - cam.z); zacht.push(s); }
      else { quad(hard[s.beeld] || (hard[s.beeld] = []), s); }
    }
    Object.keys(hard).forEach(function (naam) { tekenLos(texBeeld(naam), hard[naam]); });
    if (zacht.length) {
      zacht.sort(function (a, b) { return b.ver - a.ver; });
      gl.enable(gl.BLEND); gl.depthMask(false);
      gl.uniform1f(loc.uKnip, 0.02);
      var reeks = [], vorige = null;
      for (i = 0; i < zacht.length; i++) {
        if (vorige !== null && zacht[i].beeld !== vorige) { tekenLos(texBeeld(vorige), reeks); reeks = []; }
        quad(reeks, zacht[i]); vorige = zacht[i].beeld;
      }
      tekenLos(texBeeld(vorige), reeks);
      gl.disable(gl.BLEND); gl.depthMask(true);
    }
  }

  LR.motor = {
    start: start, laad: laad, beeld: beeld, licht: licht, meet: meet, isMuur: isMuur, wand: wand,
    scherpte: function () { return canvas ? canvas.width + 'x' + canvas.height : ''; }
  };
}());
