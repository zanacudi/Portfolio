/* =====================================================================
   GIQ — figures
   ---------------------------------------------------------------------
   Every figure in the test is drawn from data or from a closed-form
   relationship, so the geometry is the geometry and not a sketch of it.
   Each function returns an SVG string. Loaded before giq-items.js.
   ===================================================================== */
(function (root) {
  'use strict';

  var C = {
    frame: '#e3e8f1', paper: '#fbfcfe', axis: '#55607a', grid: '#eef1f6',
    gridMajor: '#dde3ee', label: '#8a93a8',
    blue: '#2257d6', green: '#13804a', red: '#b8372d', amber: '#a6601a'
  };

  /* A label with a paper-coloured halo so it stays legible over lines. */
  function haloText(x, y, txt, color, size, anchor) {
    return '<text x="' + x + '" y="' + y + '" font-size="' + (size || 13) + '" font-weight="700" fill="' + color +
      '" text-anchor="' + (anchor || 'start') + '" paint-order="stroke" stroke="' + C.paper +
      '" stroke-width="4" stroke-linejoin="round">' + txt + '</text>';
  }

  function frame(W, H, body, label) {
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" width="' + W + '" height="' + H +
      '" class="fig" role="img" aria-label="' + label + '">' +
      '<rect x="0" y="0" width="' + W + '" height="' + H + '" rx="10" fill="' + C.paper + '" stroke="' + C.frame + '"/>' +
      body + '</svg>';
  }

  function superscript(e) {
    var map = { '-': '\u207b', '0': '\u2070', '1': '\u00b9', '2': '\u00b2', '3': '\u00b3',
                '4': '\u2074', '5': '\u2075', '6': '\u2076' };
    return String(e).split('').map(function (ch) { return map[ch] || ch; }).join('');
  }

  /* ---------- Mohr circle panel (series item and its options) ---------- */
  function mohrPanel(s3, s1, tag) {
    var W = 172, H = 116, x0 = 18, x1 = 162, b = 92, smax = 520;
    var sx = function (s) { return x0 + (s / smax) * (x1 - x0); };
    var c = (s1 + s3) / 2, r = (s1 - s3) / 2, cx = sx(c), rr = (r / smax) * (x1 - x0);
    var t = '';
    [0, 100, 200, 300, 400, 500].forEach(function (v) {
      t += '<line x1="' + sx(v) + '" y1="' + b + '" x2="' + sx(v) + '" y2="' + (b + 4) + '" stroke="#b7bfd0"/>';
      if (v % 200 === 0) t += '<text x="' + sx(v) + '" y="' + (b + 15) + '" font-size="8" fill="' + C.label + '" text-anchor="middle">' + v + '</text>';
    });
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" width="' + W + '" height="' + H + '" class="fig" role="img" aria-label="Mohr circle, sigma 3 ' + s3 + ', sigma 1 ' + s1 + '">' +
      '<rect x="0" y="0" width="' + W + '" height="' + H + '" rx="8" fill="' + C.paper + '" stroke="' + C.frame + '"/>' +
      '<line x1="' + x0 + '" y1="' + b + '" x2="' + x1 + '" y2="' + b + '" stroke="' + C.axis + '" stroke-width="1.4"/>' +
      '<line x1="' + x0 + '" y1="' + b + '" x2="' + x0 + '" y2="18" stroke="' + C.axis + '" stroke-width="1.4"/>' + t +
      '<circle cx="' + cx + '" cy="' + b + '" r="' + rr + '" fill="rgba(34,87,214,.10)" stroke="' + C.blue + '" stroke-width="2"/>' +
      '<circle cx="' + sx(s3) + '" cy="' + b + '" r="2.4" fill="' + C.blue + '"/><circle cx="' + sx(s1) + '" cy="' + b + '" r="2.4" fill="' + C.blue + '"/>' +
      (tag ? '<text x="' + (W / 2) + '" y="13" font-size="10" font-weight="700" fill="' + C.axis + '" text-anchor="middle">' + tag + '</text>' : '') +
      '</svg>';
  }

  function mohrSeries() {
    return '<div class="fig-row">' + mohrPanel(50, 150, 'Test 1') + mohrPanel(50, 250, 'Test 2') + mohrPanel(50, 350, 'Test 3') + '</div>';
  }

  /* ---------- Four particle size distributions ---------- */
  function gradationFig() {
    var W = 460, H = 250, x0 = 52, x1 = 440, yt = 18, yb = 206;
    var lo = Math.log10(100), hi = Math.log10(0.001);
    var sx = function (d) { return x0 + (lo - Math.log10(d)) / (lo - hi) * (x1 - x0); };
    var sy = function (p) { return yb - (p / 100) * (yb - yt); };
    var g = '';
    for (var e = 2; e >= -3; e--) {
      for (var m = 1; m < 10; m++) {
        var d = m * Math.pow(10, e);
        if (d > 100 || d < 0.001) continue;
        var X = sx(d), major = (m === 1);
        g += '<line x1="' + X + '" y1="' + yt + '" x2="' + X + '" y2="' + yb + '" stroke="' + (major ? C.gridMajor : '#f0f2f7') + '"/>';
        if (major) g += '<text x="' + X + '" y="' + (yb + 15) + '" font-size="9" fill="' + C.label + '" text-anchor="middle">' + d + '</text>';
      }
    }
    for (var p = 0; p <= 100; p += 20) {
      g += '<line x1="' + x0 + '" y1="' + sy(p) + '" x2="' + x1 + '" y2="' + sy(p) + '" stroke="' + C.grid + '"/>';
      g += '<text x="' + (x0 - 7) + '" y="' + (sy(p) + 3) + '" font-size="9" fill="' + C.label + '" text-anchor="end">' + p + '</text>';
    }
    /* Labels sit on an open stretch of each curve: all four finish in the
       same bottom-right corner, where four letters would collide. */
    var curves = [
      { n: 'A', c: C.blue,  at: [4.75, 82, 0, -9], p: [[19,100],[9.5,92],[4.75,82],[2,70],[0.85,57],[0.425,44],[0.25,34],[0.15,24],[0.075,15],[0.02,5],[0.005,1]] },
      { n: 'B', c: C.green, at: [0.6, 96, 0, -9],  p: [[2,100],[0.85,99],[0.6,96],[0.425,88],[0.3,66],[0.25,42],[0.18,14],[0.15,6],[0.075,2],[0.02,1],[0.005,0]] },
      { n: 'C', c: C.red,   at: [0.6, 61, 0, -10], p: [[19,100],[9.5,84],[4.75,70],[2,62],[0.85,61],[0.425,60],[0.25,58],[0.15,41],[0.075,13],[0.02,4],[0.005,1]] },
      { n: 'D', c: C.amber, at: [0.075, 76, 12, 0], p: [[0.85,100],[0.425,98],[0.25,95],[0.15,89],[0.075,76],[0.02,47],[0.005,21],[0.002,9],[0.001,4]] }
    ];
    curves.forEach(function (cv) {
      var pts = cv.p.map(function (q) { return sx(q[0]).toFixed(1) + ',' + sy(q[1]).toFixed(1); }).join(' ');
      g += '<polyline points="' + pts + '" fill="none" stroke="' + cv.c + '" stroke-width="2.4" stroke-linejoin="round"/>';
      g += haloText(sx(cv.at[0]) + cv.at[2], sy(cv.at[1]) + cv.at[3], cv.n, cv.c, 13, 'middle');
    });
    g += '<rect x="' + x0 + '" y="' + yt + '" width="' + (x1 - x0) + '" height="' + (yb - yt) + '" fill="none" stroke="' + C.axis + '" stroke-width="1.2"/>';
    g += '<text x="' + ((x0 + x1) / 2) + '" y="' + (H - 6) + '" font-size="10" fill="' + C.axis + '" text-anchor="middle">Particle size (mm), coarse to fine</text>';
    g += '<text x="13" y="' + ((yt + yb) / 2) + '" font-size="10" fill="' + C.axis + '" text-anchor="middle" transform="rotate(-90 13 ' + ((yt + yb) / 2) + ')">Percent passing</text>';
    return frame(W, H, g, 'Four particle size distribution curves labelled A to D');
  }

  /* ---------- Four effective stress paths in q–p′ space ---------- */
  function stressPathFig() {
    var W = 460, H = 270, x0 = 50, x1 = 440, yb = 228, yt = 18, pmax = 420, qmax = 440;
    var sx = function (p) { return x0 + (p / pmax) * (x1 - x0); };
    var sy = function (q) { return yb - (q / qmax) * (yb - yt); };
    var g = '';
    for (var p = 0; p <= 400; p += 100) g += '<line x1="' + sx(p) + '" y1="' + yt + '" x2="' + sx(p) + '" y2="' + yb + '" stroke="' + C.grid + '"/><text x="' + sx(p) + '" y="' + (yb + 15) + '" font-size="9" fill="' + C.label + '" text-anchor="middle">' + p + '</text>';
    for (var q = 0; q <= 400; q += 100) g += '<line x1="' + x0 + '" y1="' + sy(q) + '" x2="' + x1 + '" y2="' + sy(q) + '" stroke="' + C.grid + '"/><text x="' + (x0 - 7) + '" y="' + (sy(q) + 3) + '" font-size="9" fill="' + C.label + '" text-anchor="end">' + q + '</text>';
    // critical state line, M = 1.2
    g += '<line x1="' + sx(0) + '" y1="' + sy(0) + '" x2="' + sx(366) + '" y2="' + sy(440) + '" stroke="' + C.label + '" stroke-width="1.6" stroke-dasharray="7 4"/>';
    g += haloText(sx(62) - 6, sy(74) - 8, 'CSL', C.axis, 11);
    var paths = [
      { n: 'A', c: C.blue,  dx: 9,   dy: 4,   p: [[200,0],[250,150],[300,300],[333,400]] },
      { n: 'B', c: C.green, dx: 9,   dy: 4,   p: [[200,0],[200,120],[200,240],[200,330]] },
      { n: 'C', c: C.red,   dx: -16, dy: -10, p: [[200,0],[188,62],[163,108],[132,132],[106,127]] },
      { n: 'D', c: C.amber, dx: 9,   dy: 7,   p: [[200,0],[212,70],[232,150],[262,250],[300,355]] }
    ];
    paths.forEach(function (pa) {
      var pts = pa.p.map(function (v) { return sx(v[0]).toFixed(1) + ',' + sy(v[1]).toFixed(1); }).join(' ');
      g += '<polyline points="' + pts + '" fill="none" stroke="' + pa.c + '" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>';
      var e = pa.p[pa.p.length - 1];
      g += '<circle cx="' + sx(e[0]) + '" cy="' + sy(e[1]) + '" r="3.4" fill="' + pa.c + '"/>';
      g += haloText(sx(e[0]) + pa.dx, sy(e[1]) + pa.dy, pa.n, pa.c, 13);
    });
    g += '<circle cx="' + sx(200) + '" cy="' + sy(0) + '" r="4.5" fill="#121826"/>';
    g += '<line x1="' + x0 + '" y1="' + yb + '" x2="' + x1 + '" y2="' + yb + '" stroke="' + C.axis + '" stroke-width="1.3"/>';
    g += '<line x1="' + x0 + '" y1="' + yb + '" x2="' + x0 + '" y2="' + yt + '" stroke="' + C.axis + '" stroke-width="1.3"/>';
    g += '<text x="' + ((x0 + x1) / 2) + '" y="' + (H - 6) + '" font-size="10" fill="' + C.axis + '" text-anchor="middle">Mean effective stress p\u2032 (kPa)</text>';
    g += '<text x="13" y="' + ((yt + yb) / 2) + '" font-size="10" fill="' + C.axis + '" text-anchor="middle" transform="rotate(-90 13 ' + ((yt + yb) / 2) + ')">Deviator stress q (kPa)</text>';
    return frame(W, H, g, 'Four effective stress paths in q p-prime space labelled A to D');
  }

  /* ---------- Unsaturated conductivity, van Genuchten–Mualem ---------- */
  function vgK(psi, a, n, Ks) {
    var m = 1 - 1 / n;
    var Se = Math.pow(1 + Math.pow(a * psi, n), -m);
    var inner = 1 - Math.pow(1 - Math.pow(Se, 1 / m), m);
    return Ks * Math.sqrt(Se) * inner * inner;
  }

  function kPsiFig() {
    var W = 470, H = 288, x0 = 56, x1 = 452, yt = 18, yb = 240;
    var pLo = 0, pHi = Math.log10(200);   // suction, 1 to 200 cm
    var kLo = -6, kHi = 2;                // conductivity, 1e-6 to 100 cm/h
    var sx = function (v) { return x0 + (Math.log10(v) - pLo) / (pHi - pLo) * (x1 - x0); };
    var sy = function (v) { return yb - (Math.log10(v) - kLo) / (kHi - kLo) * (yb - yt); };
    var g = '';
    for (var e = 0; e <= 2; e++) {
      for (var m2 = 1; m2 < 10; m2++) {
        var v = m2 * Math.pow(10, e);
        if (v > 200) continue;
        var X = sx(v), major = (m2 === 1);
        g += '<line x1="' + X + '" y1="' + yt + '" x2="' + X + '" y2="' + yb + '" stroke="' + (major ? C.gridMajor : '#f1f3f8') + '"/>';
        if (major) g += '<text x="' + X + '" y="' + (yb + 15) + '" font-size="9" fill="' + C.label + '" text-anchor="middle">' + v + '</text>';
      }
    }
    for (var k = kLo; k <= kHi; k++) {
      var Y = sy(Math.pow(10, k));
      g += '<line x1="' + x0 + '" y1="' + Y + '" x2="' + x1 + '" y2="' + Y + '" stroke="' + C.grid + '"/>';
      g += '<text x="' + (x0 - 7) + '" y="' + (Y + 3) + '" font-size="9" fill="' + C.label + '" text-anchor="end">10' + superscript(k) + '</text>';
    }
    var soils = [
      { n: 'Silt loam',   c: C.blue,  a: 0.020, N: 1.41, Ks: 0.45, at: 120, dy: -9 },
      { n: 'Coarse sand', c: C.amber, a: 0.145, N: 2.68, Ks: 29.7, at: 3.2, dy: 14 }
    ];
    soils.forEach(function (so) {
      var pts = [];
      for (var t = 0; t <= 240; t++) {
        var psi = Math.pow(10, pLo + (pHi - pLo) * t / 240);
        var K = vgK(psi, so.a, so.N, so.Ks);
        if (K < Math.pow(10, kLo)) break;   // stop at the floor of the axis
        pts.push(sx(psi).toFixed(1) + ',' + sy(K).toFixed(1));
      }
      g += '<polyline points="' + pts.join(' ') + '" fill="none" stroke="' + so.c + '" stroke-width="2.6" stroke-linejoin="round"/>';
      g += haloText(sx(so.at), sy(vgK(so.at, so.a, so.N, so.Ks)) + so.dy, so.n, so.c, 12, 'middle');
    });
    g += '<rect x="' + x0 + '" y="' + yt + '" width="' + (x1 - x0) + '" height="' + (yb - yt) + '" fill="none" stroke="' + C.axis + '" stroke-width="1.2"/>';
    g += '<text x="' + ((x0 + x1) / 2) + '" y="' + (H - 7) + '" font-size="10" fill="' + C.axis + '" text-anchor="middle">Suction |\u03c8| (cm)</text>';
    g += '<text x="14" y="' + ((yt + yb) / 2) + '" font-size="10" fill="' + C.axis + '" text-anchor="middle" transform="rotate(-90 14 ' + ((yt + yb) / 2) + ')">Hydraulic conductivity K (cm/h)</text>';
    return frame(W, H, g, 'Unsaturated hydraulic conductivity against suction for a silt loam and a coarse sand, on logarithmic axes');
  }

  /* ---------- Oedometer e–log σ′ curve ----------
     Recompression (Cr = 0.04) blending into virgin compression (Cc = 0.40)
     about σ′p = 150 kPa. The blend is a softplus in log-stress, so the two
     straight-line asymptotes meet exactly at σ′p, as Casagrande's
     construction assumes. */
  function eLogCurve(s) {
    var Cr = 0.04, Cc = 0.40, e0 = 1.20, xp = Math.log10(150 / 10), w = 0.09;
    var x = Math.log10(s / 10);
    return e0 - Cr * x - (Cc - Cr) * w * Math.log(1 + Math.exp((x - xp) / w));
  }

  function eLogFig() {
    var W = 460, H = 270, x0 = 54, x1 = 440, yt = 18, yb = 226;
    var sLo = Math.log10(10), sHi = Math.log10(3000), eLo = 0.60, eHi = 1.25;
    var sx = function (s) { return x0 + (Math.log10(s) - sLo) / (sHi - sLo) * (x1 - x0); };
    var sy = function (e) { return yb - (e - eLo) / (eHi - eLo) * (yb - yt); };
    var g = '';
    for (var p = 1; p <= 3; p++) {
      for (var m = 1; m < 10; m++) {
        var s = m * Math.pow(10, p);
        if (s > 3000) continue;
        var X = sx(s), major = (m === 1);
        g += '<line x1="' + X + '" y1="' + yt + '" x2="' + X + '" y2="' + yb + '" stroke="' + (major ? C.gridMajor : '#f1f3f8') + '"/>';
        if (major) g += '<text x="' + X + '" y="' + (yb + 15) + '" font-size="9" fill="' + C.label + '" text-anchor="middle">' + s + '</text>';
      }
    }
    for (var ev = 0.6; ev <= 1.2001; ev += 0.1) {
      g += '<line x1="' + x0 + '" y1="' + sy(ev) + '" x2="' + x1 + '" y2="' + sy(ev) + '" stroke="' + C.grid + '"/>';
      g += '<text x="' + (x0 - 7) + '" y="' + (sy(ev) + 3) + '" font-size="9" fill="' + C.label + '" text-anchor="end">' + ev.toFixed(1) + '</text>';
    }
    var pts = [];
    for (var t = 0; t <= 200; t++) {
      var st = Math.pow(10, Math.log10(12.5) + (Math.log10(1600) - Math.log10(12.5)) * t / 200);
      pts.push(sx(st).toFixed(1) + ',' + sy(eLogCurve(st)).toFixed(1));
    }
    g += '<polyline points="' + pts.join(' ') + '" fill="none" stroke="' + C.blue + '" stroke-width="2.4" stroke-linejoin="round"/>';
    [12.5, 25, 50, 100, 200, 400, 800, 1600].forEach(function (st) {
      g += '<circle cx="' + sx(st).toFixed(1) + '" cy="' + sy(eLogCurve(st)).toFixed(1) + '" r="3.6" fill="#fff" stroke="' + C.blue + '" stroke-width="2"/>';
    });
    g += '<rect x="' + x0 + '" y="' + yt + '" width="' + (x1 - x0) + '" height="' + (yb - yt) + '" fill="none" stroke="' + C.axis + '" stroke-width="1.2"/>';
    g += '<text x="' + ((x0 + x1) / 2) + '" y="' + (H - 8) + '" font-size="10" fill="' + C.axis + '" text-anchor="middle">Vertical effective stress \u03c3\u2032v (kPa), log scale</text>';
    g += '<text x="14" y="' + ((yt + yb) / 2) + '" font-size="10" fill="' + C.axis + '" text-anchor="middle" transform="rotate(-90 14 ' + ((yt + yb) / 2) + ')">Void ratio e</text>';
    return frame(W, H, g, 'Oedometer compression curve, void ratio against vertical effective stress on a log scale');
  }

  root.GIQ = root.GIQ || {};
  root.GIQ.fig = {
    mohrPanel: mohrPanel, mohrSeries: mohrSeries, gradation: gradationFig,
    stressPath: stressPathFig, kPsi: kPsiFig, eLog: eLogFig,
    vgK: vgK, eLogCurve: eLogCurve
  };
})(typeof window !== 'undefined' ? window : globalThis);
