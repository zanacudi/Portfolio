/* =====================================================================
   SWCC studio: soil models and the 1D Richards' equation solver.
   No DOM here, so the same file runs in the page and in Node tests.

   Units throughout: length in cm, time in h, K in cm/h.
   z is depth, positive downward, measured from the surface.
   h is pressure head (cm): negative under suction, so suction psi = -h.
   q is Darcy flux, positive downward.
   ===================================================================== */
(function (root) {
  'use strict';

  /* Carsel & Parrish (1988) class-average van Genuchten–Mualem
     parameters for the twelve USDA textures (the HYDRUS catalogue).
     Ks converted from cm/day to cm/h. l = 0.5 throughout.
     psiE is an air-entry suction (cm) after Vogel et al. (2001) and
     Ippisch, Vogel & Bastian (2006). With n near 1 Mualem's K falls by an
     order of magnitude within a few millimetres of saturation, which is
     neither physical nor solvable; a 2 cm air entry removes that. psiE = 0
     is the unmodified van Genuchten model. */
  var SOILS = {
    sand:            { name: 'Sand',            thr: 0.045, ths: 0.43, alpha: 0.145, n: 2.68, Ks: 29.70, color: '#d4a24c' },
    loamy_sand:      { name: 'Loamy sand',      thr: 0.057, ths: 0.41, alpha: 0.124, n: 2.28, Ks: 14.59, color: '#c99145' },
    sandy_loam:      { name: 'Sandy loam',      thr: 0.065, ths: 0.41, alpha: 0.075, n: 1.89, Ks: 4.42,  color: '#b8803f' },
    loam:            { name: 'Loam',            thr: 0.078, ths: 0.43, alpha: 0.036, n: 1.56, Ks: 1.04,  color: '#9c6b3a' },
    silt:            { name: 'Silt',            thr: 0.034, ths: 0.46, alpha: 0.016, n: 1.37, Ks: 0.25,  color: '#8f7f6a' },
    silt_loam:       { name: 'Silt loam',       thr: 0.067, ths: 0.45, alpha: 0.020, n: 1.41, Ks: 0.45,  color: '#7d6a55' },
    sandy_clay_loam: { name: 'Sandy clay loam', thr: 0.100, ths: 0.39, alpha: 0.059, n: 1.48, Ks: 1.31,  color: '#a0603a' },
    clay_loam:       { name: 'Clay loam',       thr: 0.095, ths: 0.41, alpha: 0.019, n: 1.31, Ks: 0.26,  color: '#86523a' },
    silty_clay_loam: { name: 'Silty clay loam', thr: 0.089, ths: 0.43, alpha: 0.010, n: 1.23, Ks: 0.07,  color: '#6f4c3a', psiE: 2 },
    sandy_clay:      { name: 'Sandy clay',      thr: 0.100, ths: 0.38, alpha: 0.027, n: 1.23, Ks: 0.12,  color: '#8a4a33', psiE: 2 },
    silty_clay:      { name: 'Silty clay',      thr: 0.070, ths: 0.36, alpha: 0.005, n: 1.09, Ks: 0.02,  color: '#5e3d30', psiE: 2 },
    clay:            { name: 'Clay',            thr: 0.068, ths: 0.38, alpha: 0.008, n: 1.09, Ks: 0.20,  color: '#4e3328', psiE: 2 }
  };
  var ORDER = ['sand', 'loamy_sand', 'sandy_loam', 'loam', 'silt', 'silt_loam',
               'sandy_clay_loam', 'clay_loam', 'silty_clay_loam', 'sandy_clay', 'silty_clay', 'clay'];

  var SS = 1e-5;      // specific storage (1/cm) above saturation, keeps a fully saturated column well posed
  var KFLOOR = 1e-30; // K never reaches exactly zero

  function soil(p) {
    var s = {
      name: p.name || 'Custom', color: p.color || '#64748b',
      thr: +p.thr, ths: +p.ths, alpha: +p.alpha, n: +p.n, Ks: +p.Ks,
      l: (p.l === undefined ? 0.5 : +p.l),
      psiE: Math.max(0, +(p.psiE || 0))
    };
    s.m = 1 - 1 / s.n;
    s.Sc = Math.pow(1 + Math.pow(s.alpha * s.psiE, s.n), -s.m);          // vG Se at the air entry
    s.Kc = 1 - Math.pow(1 - Math.pow(s.Sc, 1 / s.m), s.m);                // Mualem integral at the air entry
    return s;
  }
  function preset(key) { var p = SOILS[key]; var s = soil(p); s.key = key; return s; }

  function Se(s, h) {
    if (h >= -s.psiE) return 1;
    return Math.pow(1 + Math.pow(s.alpha * -h, s.n), -s.m) / s.Sc;
  }
  function theta(s, h) {
    if (h >= 0) return s.ths + SS * h;
    return s.thr + (s.ths - s.thr) * Se(s, h);
  }
  function cap(s, h) {          // d(theta)/dh
    if (h >= 0) return SS;
    if (h >= -s.psiE) return SS * 1e-3;
    var x = Math.pow(s.alpha * -h, s.n);
    return (s.ths - s.thr) / s.Sc * s.m * s.n * s.alpha * Math.pow(s.alpha * -h, s.n - 1) *
           Math.pow(1 + x, -s.m - 1) + SS * 1e-3;
  }
  function K(s, h) {
    if (h >= 0) return s.Ks;
    var se = Se(s, h);
    if (se >= 1) return s.Ks;
    if (se <= 0) return KFLOOR;
    var inner = (1 - Math.pow(1 - Math.pow(se * s.Sc, 1 / s.m), s.m)) / s.Kc;
    var k = s.Ks * Math.pow(se, s.l) * inner * inner;
    return k > KFLOOR ? k : KFLOOR;
  }
  /* suction (cm) at which K falls to q; 0 if q >= Ks */
  function psiForK(s, q) {
    if (q >= s.Ks) return 0;
    var lo = -4, hi = 7;
    for (var i = 0; i < 80; i++) {
      var mid = (lo + hi) / 2;
      if (K(s, -Math.pow(10, mid)) > q) lo = mid; else hi = mid;
    }
    return Math.pow(10, (lo + hi) / 2);
  }
  /* First suction at which the lower soil stops being the more conductive.
     null when it never is (no capillary barrier) or never stops being. */
  function crossover(upper, lower) {
    var a = -3, b = 5, N = 4000, prev = null, prevX = null;
    function f(x) { var h = -Math.pow(10, x); return Math.log(K(lower, h)) - Math.log(K(upper, h)); }
    for (var i = 0; i <= N; i++) {
      var x = a + (b - a) * i / N, v = f(x);
      if (prev !== null && prev > 0 && v <= 0) {
        var lo = prevX, hi = x;
        for (var j = 0; j < 60; j++) { var mid = (lo + hi) / 2; if (f(mid) > 0) lo = mid; else hi = mid; }
        var psi = Math.pow(10, (lo + hi) / 2);
        return { psi: psi, K: K(upper, -psi) };
      }
      if (i === 0 && v <= 0) return null;
      prev = v; prevX = x;
    }
    return null;
  }
  /* Water (cm) held in a layer of thickness D whose base sits at suction psiB,
     with the profile above it at hydrostatic equilibrium: psi(y) = psiB + y. */
  function storedAbove(s, D, psiB) {
    var M = 400, sum = 0, dy = D / M;
    for (var i = 0; i <= M; i++) {
      var w = (i === 0 || i === M) ? 1 : (i % 2 ? 4 : 2);
      sum += w * theta(s, -(psiB + i * dy));
    }
    return sum * dy / 3;
  }

  /* ---------------- 1D Richards' equation, mixed form ----------------
     Vertex-centred finite volumes on a node mesh; each element belongs to
     one soil, so an interface is a node shared by two soils and pressure
     head is continuous across it. Element K is the arithmetic mean of the
     two nodal K values of that element's soil. Backward Euler in time,
     modified Picard iteration on the nonlinearity (Celia, Bouloutas &
     Zarba 1990), which conserves mass to the iteration tolerance. */
  function Column(opt) {
    var self = this;
    this.layers = opt.layers.map(function (L) { return { soil: L.soil, thick: +L.thick }; });
    this.top = { type: opt.top.type, value: +opt.top.value };      // 'flux' (cm/h, downward) or 'head' (cm)
    this.bottom = opt.bottom || 'free';                              // 'free' | 'table' | 'seepage'
    this.dtMax = opt.dtMax || 0.25;
    var dzT = opt.dz || 0.5;

    var z = [0], mat = [], contacts = [];
    var depth = 0;
    this.layers.forEach(function (L, li) {
      var ne = Math.max(2, Math.round(L.thick / dzT));
      for (var k = 1; k <= ne; k++) { z.push(depth + L.thick * k / ne); mat.push(li); }
      depth += L.thick;
      if (li < self.layers.length - 1) contacts.push({ depth: depth, node: z.length - 1 });
    });
    this.z = z; this.mat = mat; this.depth = depth; this.contacts = contacts;
    this.N = z.length - 1;
    this.dz = []; for (var e = 0; e < this.N; e++) this.dz.push(z[e + 1] - z[e]);

    var h = new Float64Array(this.N + 1);
    for (var i = 0; i <= this.N; i++) {
      h[i] = (typeof opt.h0 === 'function') ? opt.h0(z[i]) : -Math.abs(+opt.psi0 || 100);
    }
    this.h = h;
    this.t = 0; this.dt = Math.min(1e-3, this.dtMax);
    this.cumIn = 0; this.cumOut = 0; this.cumRunoff = 0;
    this.qIn = 0; this.qOut = 0; this.ponded = false; this.seep = false;
    this.steps = 0; this.iterTotal = 0;
    this.S0 = this.storage();
    this.topMode = (this.top.type === 'head') ? 'head' : 'flux';
  }
  Column.prototype.soilOf = function (e) { return this.layers[this.mat[e]].soil; };
  Column.prototype.nodeStore = function (i, hi) {
    var s = 0;
    if (i > 0) s += 0.5 * this.dz[i - 1] * theta(this.soilOf(i - 1), hi);
    if (i < this.N) s += 0.5 * this.dz[i] * theta(this.soilOf(i), hi);
    return s;
  };
  Column.prototype.nodeCap = function (i, hi) {
    var c = 0;
    if (i > 0) c += 0.5 * this.dz[i - 1] * cap(this.soilOf(i - 1), hi);
    if (i < this.N) c += 0.5 * this.dz[i] * cap(this.soilOf(i), hi);
    return c;
  };
  Column.prototype.storage = function () {
    var s = 0; for (var i = 0; i <= this.N; i++) s += this.nodeStore(i, this.h[i]); return s;
  };
  Column.prototype.thetaAt = function (i) {            // what a plot should show at node i
    var e = (i < this.N) ? i : this.N - 1;
    return theta(this.soilOf(e), this.h[i]);
  };
  Column.prototype.seAt = function (i) {
    var e = (i < this.N) ? i : this.N - 1;
    return Se(this.soilOf(e), this.h[i]);
  };

  /* One backward-Euler step of length dt. Returns false if Picard failed. */
  Column.prototype.tryStep = function (dt) {
    var N = this.N, hn = this.h, hm = Float64Array.from(hn), hnew = new Float64Array(N + 1);
    var Sn = new Float64Array(N + 1);
    for (var i = 0; i <= N; i++) Sn[i] = this.nodeStore(i, hn[i]);
    var a = new Float64Array(N + 1), b = new Float64Array(N + 1), c = new Float64Array(N + 1), d = new Float64Array(N + 1);
    var Ke = new Float64Array(N), Ae = new Float64Array(N);
    var topMode = this.topMode, botDir = (this.bottom === 'table') || (this.bottom === 'seepage' && this.seep);
    var it, ok = false, Kbot = 0, nSwitch = 0, hprev = Float64Array.from(hn);
    for (it = 1; it <= 40; it++) {
      for (var e = 0; e < N; e++) {
        var s = this.soilOf(e);
        Ke[e] = 0.5 * (K(s, hm[e]) + K(s, hm[e + 1]));
        Ae[e] = Ke[e] / this.dz[e];
      }
      Kbot = K(this.soilOf(N - 1), hm[N]);
      for (i = 0; i <= N; i++) {
        // chord slope between the last two iterates (Rathfelder & Abriola 1994):
        // stays consistent across the kink in d(theta)/dh at saturation
        var C;
        if (it > 1 && Math.abs(hm[i] - hprev[i]) > 1e-9) {
          C = (this.nodeStore(i, hm[i]) - this.nodeStore(i, hprev[i])) / (hm[i] - hprev[i]);
          if (!(C > 0)) C = this.nodeCap(i, hm[i]);
        } else C = this.nodeCap(i, hm[i]);
        C /= dt;
        var R = (this.nodeStore(i, hm[i]) - Sn[i]) / dt;
        a[i] = 0; c[i] = 0;
        b[i] = C; d[i] = C * hm[i] - R;
        if (i > 0) { a[i] = -Ae[i - 1]; b[i] += Ae[i - 1]; d[i] += Ke[i - 1]; }
        if (i < N) { c[i] = -Ae[i]; b[i] += Ae[i]; d[i] -= Ke[i]; }
      }
      // top
      if (topMode === 'head') { a[0] = 0; b[0] = 1; c[0] = 0; d[0] = (this.top.type === 'head') ? this.top.value : 0; }
      else d[0] += this.top.value;
      // bottom
      if (botDir) { a[N] = 0; b[N] = 1; c[N] = 0; d[N] = 0; }
      else if (this.bottom === 'free') d[N] -= Kbot;
      // Thomas algorithm
      var cp = new Float64Array(N + 1), dp = new Float64Array(N + 1);
      cp[0] = c[0] / b[0]; dp[0] = d[0] / b[0];
      for (i = 1; i <= N; i++) {
        var den = b[i] - a[i] * cp[i - 1];
        cp[i] = c[i] / den; dp[i] = (d[i] - a[i] * dp[i - 1]) / den;
      }
      hnew[N] = dp[N];
      for (i = N - 1; i >= 0; i--) hnew[i] = dp[i] - cp[i] * hnew[i + 1];
      var err = 0, bad = false;
      for (i = 0; i <= N; i++) {
        if (!isFinite(hnew[i])) { bad = true; break; }
        // converged when water content has stopped moving (1e-5) and head
        // has settled to 0.02 cm or 1 %, whichever is looser
        var e2 = (i < N) ? i : N - 1, sE = this.soilOf(e2);
        var rT = Math.abs(theta(sE, hnew[i]) - theta(sE, hm[i])) / 1e-5;
        var rH = Math.abs(hnew[i] - hm[i]) / Math.max(0.02, 0.01 * Math.abs(hnew[i]));
        var r = Math.max(rT, rH); if (r > err) err = r;
      }
      if (bad) return false;
      // boundary switching (checked on the trial solution)
      var switched = false;
      if (this.top.type === 'flux' && nSwitch < 3) {
        if (topMode === 'flux' && hnew[0] > 0) { topMode = 'head'; switched = true; }
        else if (topMode === 'head') {
          var qInTry = (this.nodeStore(0, hnew[0]) - Sn[0]) / dt + Ke[0] + Ae[0] * (hnew[0] - hnew[1]);
          if (qInTry > this.top.value) { topMode = 'flux'; switched = true; }
        }
      }
      if (this.bottom === 'seepage' && nSwitch < 3) {
        if (!botDir && hnew[N] > 0) { botDir = true; switched = true; }
        else if (botDir) {
          var qOutTry = Ke[N - 1] + Ae[N - 1] * (hnew[N - 1] - hnew[N]) - (this.nodeStore(N, hnew[N]) - Sn[N]) / dt;
          if (qOutTry < 0) { botDir = false; switched = true; }
        }
      }
      if (switched) nSwitch++;
      var relax = (it > 20) ? 0.5 : 1;   // damp a late oscillation
      for (i = 0; i <= N; i++) { hprev[i] = hm[i]; hm[i] = hm[i] + relax * (hnew[i] - hm[i]); }
      if (err <= 1 && !switched) { ok = true; break; }
    }
    if (!ok) return false;
    // fluxes consistent with the last linear system
    var qTop = (topMode === 'head')
      ? (this.nodeStore(0, hm[0]) - Sn[0]) / dt + Ke[0] + Ae[0] * (hm[0] - hm[1])
      : this.top.value;
    var qBot;
    if (botDir) qBot = Ke[N - 1] + Ae[N - 1] * (hm[N - 1] - hm[N]) - (this.nodeStore(N, hm[N]) - Sn[N]) / dt;
    else if (this.bottom === 'free') qBot = Kbot;
    else qBot = 0;
    this.h = hm; this.t += dt;
    this.qIn = qTop; this.qOut = qBot;
    this.cumIn += qTop * dt; this.cumOut += qBot * dt;
    if (this.top.type === 'flux' && topMode === 'head') this.cumRunoff += (this.top.value - qTop) * dt;
    this.topMode = topMode; this.ponded = (this.top.type === 'flux' && topMode === 'head');
    this.seep = (this.bottom === 'seepage') && botDir;
    this.steps++; this.iterTotal += it; this.lastIter = it;
    return true;
  };
  /* Downward flux (cm/h) through the element just below node i. */
  Column.prototype.fluxBelow = function (i) {
    var s = this.soilOf(i), Kb = 0.5 * (K(s, this.h[i]) + K(s, this.h[i + 1]));
    return Kb * (1 - (this.h[i + 1] - this.h[i]) / this.dz[i]);
  };
  /* Advance to time tEnd (h) with an adaptive step; stops early after
     maxSteps steps or maxMs milliseconds of wall time. */
  Column.prototype.advance = function (tEnd, maxSteps, maxMs) {
    var n = 0; maxSteps = maxSteps || 1e7;
    var t0 = maxMs ? Date.now() : 0;
    while (this.t < tEnd - 1e-12 && n < maxSteps) {
      if (maxMs && Date.now() - t0 > maxMs) break;
      var dt = Math.min(this.dt, this.dtMax, tEnd - this.t);
      if (this.tryStep(dt)) {
        n++;
        if (this.lastIter <= 4) this.dt = Math.min(this.dt * 1.25, this.dtMax);
        else if (this.lastIter >= 12) this.dt = this.dt * 0.7;
      } else {
        this.dt = dt / 3;
        if (this.dt < 1e-9) throw new Error('Solver could not converge; try a smaller mesh spacing or time step.');
      }
    }
    return n;
  };
  Column.prototype.massError = function () {
    var dS = this.storage() - this.S0, net = this.cumIn - this.cumOut;
    var scale = Math.max(Math.abs(dS), Math.abs(this.cumIn), Math.abs(this.cumOut), 1e-12);
    return { dS: dS, net: net, rel: (net - dS) / scale };
  };

  /* ---------------- checks with known answers ---------------- */
  function verify() {
    var out = [];
    var SL = preset('silt_loam'), SA = preset('sand'), LO = preset('loam');
    // 1. hydrostatic equilibrium over a water table: nothing should move
    var L = 50;
    var c1 = new Column({ layers: [{ soil: SL, thick: 30 }, { soil: SA, thick: 20 }], dz: 0.5,
      top: { type: 'flux', value: 0 }, bottom: 'table', dtMax: 1, h0: function (z) { return -(L - z); } });
    c1.advance(100);
    var e1 = 0; for (var i = 0; i <= c1.N; i++) e1 = Math.max(e1, Math.abs(c1.h[i] + (L - c1.z[i])));
    out.push({ name: 'Hydrostatic column, silt loam over sand, 100 h', expect: 'h = −(height above water table)', err: e1, unit: 'cm', pass: e1 < 0.01 });
    // 2. unit gradient: uniform suction with matching flux stays put
    var h0 = -50, q = K(LO, h0);
    var c2 = new Column({ layers: [{ soil: LO, thick: 50 }], dz: 1, top: { type: 'flux', value: q }, bottom: 'free', dtMax: 1, psi0: 50 });
    c2.advance(100);
    var e2 = 0; for (i = 0; i <= c2.N; i++) e2 = Math.max(e2, Math.abs(c2.h[i] - h0));
    out.push({ name: 'Unit-gradient drainage, loam at 50 cm suction, 100 h', expect: 'h stays at −50 cm', err: e2, unit: 'cm', pass: e2 < 0.01 });
    // 3. steady flow through a barrier: contact suction where the sand carries q
    var q3 = 0.01;
    var c3 = new Column({ layers: [{ soil: SL, thick: 30 }, { soil: SA, thick: 20 }], dz: 0.5,
      top: { type: 'flux', value: q3 }, bottom: 'free', dtMax: 5, psi0: psiForK(SL, q3) });
    c3.advance(3000);
    var psiC = -c3.h[c3.contacts[0].node], psiExp = psiForK(SA, q3);
    var e3 = Math.abs(psiC - psiExp) / psiExp;
    out.push({ name: 'Steady flux 0.01 cm/h through silt loam over sand', expect: 'contact suction = ' + psiExp.toFixed(1) + ' cm (sand K = q)', err: e3 * 100, unit: '%', pass: e3 < 0.02 });
    out.push({ name: '… water balance of that run', expect: 'in − out = change in storage', err: Math.abs(c3.massError().rel) * 100, unit: '%', pass: Math.abs(c3.massError().rel) < 1e-3 });
    return out;
  }


  /* =====================================================================
     Filter design: NRCS (2017) NEH Part 633 Chapter 26, the procedure the
     ASDSO Dam Safety Toolbox points to. Sizes in mm, percent passing 0-100.
     A gradation is [[size, percentPassing], ...], any order.
     ===================================================================== */
  var NO4 = 4.75, NO200 = 0.075;
  function gradSort(g) {
    return g.filter(function (r) { return r[0] > 0 && isFinite(r[1]); })
      .map(function (r) { return [+r[0], Math.max(0, Math.min(100, +r[1]))]; })
      .sort(function (a, b) { return a[0] - b[0]; });
  }
  /* percent passing at a size, log-linear between points */
  function passingAt(g, d) {
    if (d <= g[0][0]) return g[0][1];
    if (d >= g[g.length - 1][0]) return g[g.length - 1][1];
    for (var i = 1; i < g.length; i++) if (g[i][0] >= d) {
      var a = g[i - 1], b = g[i], t = (Math.log(d) - Math.log(a[0])) / (Math.log(b[0]) - Math.log(a[0]));
      return a[1] + t * (b[1] - a[1]);
    }
    return 100;
  }
  /* size at which p percent passes (Dp), log-linear; NaN if outside the data */
  function sizeAt(g, p) {
    if (p < g[0][1] - 1e-9 || p > g[g.length - 1][1] + 1e-9) return NaN;
    for (var i = 1; i < g.length; i++) {
      var a = g[i - 1], b = g[i];
      if (p >= Math.min(a[1], b[1]) - 1e-9 && p <= Math.max(a[1], b[1]) + 1e-9) {
        if (b[1] === a[1]) return a[0];
        var t = (p - a[1]) / (b[1] - a[1]);
        return Math.exp(Math.log(a[0]) + t * (Math.log(b[0]) - Math.log(a[0])));
      }
    }
    return NaN;
  }
  var D90_TABLE = [[0.5, 20], [1.0, 25], [2.0, 30], [5.0, 40], [10, 50], [Infinity, 60]];
  function maxD90For(d10) { for (var i = 0; i < D90_TABLE.length; i++) if (d10 < D90_TABLE[i][0]) return D90_TABLE[i][1]; return 60; }
  /* log-linear line through (d1,p1),(d2,p2): size at percent p */
  function lineSize(d1, p1, d2, p2, p) { return Math.exp(Math.log(d1) + (p - p1) / (p2 - p1) * (Math.log(d2) - Math.log(d1))); }

  function filterDesign(base) {
    var g = gradSort(base), out = { notes: [] };
    if (g.length < 2) return null;
    if (g[g.length - 1][1] < 100) g.push([g[g.length - 1][0] * 2, 100]);
    out.base = g;
    var p4 = passingAt(g, NO4), p200 = passingAt(g, NO200);
    out.p4 = p4; out.p200 = p200;
    /* steps 2-3: regrade on the No. 4 sieve when there is gravel, unless fines < 15 % */
    var reg = g;
    out.regraded = false;
    if (p4 < 99.95) {
      if (p200 < 15) out.notes.push('The soil has gravel but less than 15% fines, so it is not regraded (unless it is gap-graded or broadly graded, which this tool does not check).');
      else {
        out.regraded = true;
        reg = g.filter(function (r) { return r[0] < NO4; }).map(function (r) { return [r[0], r[1] * 100 / p4]; });
        reg.push([NO4, 100]);
        reg = gradSort(reg);
      }
    }
    out.reg = reg;
    var A = passingAt(reg, NO200), d85 = sizeAt(reg, 85), d15b = sizeAt(g, 15);
    out.A = A; out.d85 = d85; out.d15b = d15b;
    /* step 4: category */
    var cat = A > 85 ? 1 : A >= 40 ? 2 : A >= 15 ? 3 : 4;
    out.cat = cat;
    /* step 5: filtering criterion, maximum D15 */
    var maxD15, rule;
    if (cat === 1) { maxD15 = Math.max(9 * d85, 0.2); rule = '9 \u00d7 d85 = ' + (9 * d85).toFixed(3) + ' mm' + (9 * d85 < 0.2 ? ', raised to the 0.2 mm floor' : ''); }
    else if (cat === 2) { maxD15 = 0.7; rule = '0.7 mm for this category'; }
    else if (cat === 3) {
      var f4 = Math.max(4 * d85, 0.7);
      maxD15 = (40 - A) / (40 - 15) * (f4 - 0.7) + 0.7;
      rule = '[(40 \u2212 A)/(40 \u2212 15)] \u00d7 (4 \u00d7 d85 \u2212 0.7 mm) + 0.7 mm, with A = ' + A.toFixed(1) + '%' + (4 * d85 < 0.7 ? ' (4 \u00d7 d85 below 0.7 mm, so 0.7 mm is used)' : '');
    } else { maxD15 = 4 * d85; rule = '4 \u00d7 d85 = ' + maxD15.toFixed(3) + ' mm'; }
    out.maxD15 = maxD15; out.rule = rule;
    /* step 6: permeability criterion, minimum D15 */
    out.minD15 = Math.max(0.1, maxD15 / 5);
    /* step 7: D60 limits, band width 5 */
    out.minD60 = maxD15; out.maxD60 = 5 * out.minD60;
    /* step 8: maximum size and fines */
    out.maxD100 = 50.8; out.maxFines = 5;
    /* step 9: segregation */
    out.minD10 = out.minD15 / 1.2; out.maxD90 = maxD90For(out.minD10);
    /* step 10: band.  Coarse side through (maxD15,15) and (maxD60,60); fine side through (minD15,15)
       and (minD60,60), each limited to CU <= 6 by its D10, D90 and D100 caps. */
    function side(d15, d60, fine) {
      var pts = [];
      var d0 = lineSize(d15, 15, d60, 60, 0);
      if (fine) {
        /* fine side: preliminary D10 = D15/1.2 (step 9); its D5 may not be finer than the No. 200 sieve (5% fines) */
        var d10 = d15 / 1.2, d5 = Math.max(NO200, lineSize(d10, 10, d15, 15, 5));
        pts.push([d5 * 0.8, 0]); pts.push([d5, 5]); if (d10 > d5) pts.push([d10, 10]);
      } else pts.push([d0, 0]);
      pts.push([d15, 15]); pts.push([d60, 60]);
      var d90 = Math.min(lineSize(d15, 15, d60, 60, 90), fine ? Infinity : out.maxD90);
      var d100 = Math.min(lineSize(d15, 15, d60, 60, 100), out.maxD100);
      if (d90 > d60) pts.push([d90, 90]);
      pts.push([Math.max(d100, d90 * 1.01), 100]);
      return gradSort(pts);
    }
    out.coarse = side(maxD15, out.maxD60, false);
    out.fineSide = side(out.minD15, out.minD60, true);
    out.cuCoarse = out.maxD60 / sizeAt(out.coarse, 10);
    out.cuFine = out.minD60 / sizeAt(out.fineSide, 10);
    out.permRatio = isFinite(d15b) ? out.minD15 / d15b : NaN;
    return out;
  }
  /* check a candidate filter gradation against a design */
  function filterCheck(des, cand) {
    var c = gradSort(cand);
    if (c.length < 2 || !des) return null;
    if (c[c.length - 1][1] < 100) c.push([c[c.length - 1][0] * 2, 100]);
    var D15 = sizeAt(c, 15), D60 = sizeAt(c, 60), D10 = sizeAt(c, 10), D90 = sizeAt(c, 90), fines = passingAt(c, NO200);
    var D100 = c.filter(function (r) { return r[1] >= 99.95; })[0];
    D100 = D100 ? D100[0] : c[c.length - 1][0];
    var cu = D60 / D10;
    return { grad: c, D15: D15, D60: D60, D10: D10, D90: D90, fines: fines, D100: D100, cu: cu, rows: [
      { name: 'Holds the base soil back (D15 \u2264 ' + des.maxD15.toFixed(2) + ' mm)', v: D15, ok: D15 <= des.maxD15 * 1.0001 },
      { name: 'Drains freely (D15 \u2265 ' + des.minD15.toFixed(2) + ' mm)', v: D15, ok: D15 >= des.minD15 * 0.9999 },
      { name: 'Fines (passing No. 200) \u2264 5%', v: fines, unit: '%', ok: fines <= 5.0001 },
      { name: 'Resists segregation (D90 \u2264 ' + des.maxD90 + ' mm)', v: D90, ok: !(D90 > des.maxD90) },
      { name: 'Largest particle \u2264 2 in (50 mm)', v: D100, ok: D100 <= 50.8 },
      { name: 'Uniformity (D60/D10 between 2 and 6)', v: cu, unit: '', ok: cu >= 2 && cu <= 6 }
    ] };
  }

  root.SWCC = {
    SOILS: SOILS, ORDER: ORDER, soil: soil, preset: preset,
    Se: Se, theta: theta, cap: cap, K: K, psiForK: psiForK,
    crossover: crossover, storedAbove: storedAbove, Column: Column, verify: verify,
    filterDesign: filterDesign, filterCheck: filterCheck, passingAt: passingAt, sizeAt: sizeAt, NO4: NO4, NO200: NO200
  };
})(typeof window !== 'undefined' ? window : globalThis);
