/* =====================================================================
   SWCC studio — page logic. Needs swcc-core.js and Chart.js 4.
   ===================================================================== */
(function () {
  'use strict';
  var S = window.SWCC;
  var $ = function (id) { return document.getElementById(id); };
  var SLOT = ['#2257d6', '#b4802a', '#0d9488'];
  var INK = '#0f172a', FAINT = '#94a3b8', GRID = '#eef2f7';
  var CM_PER_KPA = 10.197;

  /* ---------------- formatting ---------------- */
  var SUP = { '-': '\u207b', '0': '\u2070', '1': '\u00b9', '2': '\u00b2', '3': '\u00b3', '4': '\u2074', '5': '\u2075', '6': '\u2076', '7': '\u2077', '8': '\u2078', '9': '\u2079' };
  function sup(n) { return String(n).split('').map(function (c) { return SUP[c] || c; }).join(''); }
  function sci(v, d) {
    if (!isFinite(v)) return '\u2014';
    if (v === 0) return '0';
    var a = Math.abs(v);
    if (a >= 0.01 && a < 1e4) return String(Number(v.toPrecision(d || 3)));
    var e = Math.floor(Math.log10(a)), m = v / Math.pow(10, e);
    return m.toFixed(1) + '\u00d710' + sup(e);
  }
  function fx(v, d) { return isFinite(v) ? v.toFixed(d) : '\u2014'; }
  function psiTxt(p) { return (p >= 100 ? Math.round(p) : p >= 10 ? p.toFixed(1) : p.toFixed(2)) + ' cm'; }
  function ratioTxt(r) { return r >= 10 ? Math.round(r) + '\u00d7' : r.toFixed(1) + '\u00d7'; }
  function logspace(a, b, n) { var o = []; for (var i = 0; i < n; i++) o.push(Math.pow(10, a + (b - a) * i / (n - 1))); return o; }
  function soilOptions(sel, withCustom) {
    var h = S.ORDER.map(function (k) { return '<option value="' + k + '"' + (k === sel ? ' selected' : '') + '>' + S.SOILS[k].name + '</option>'; }).join('');
    if (withCustom) h += '<option value="custom"' + (sel === 'custom' ? ' selected' : '') + '>Custom</option>';
    return h;
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function hexA(hex, a) {
    var n = parseInt(hex.slice(1), 16);
    return 'rgba(' + (n >> 16 & 255) + ',' + (n >> 8 & 255) + ',' + (n & 255) + ',' + a + ')';
  }

  /* ---------------- Chart.js defaults and small plugins ---------------- */
  Chart.defaults.font.family = 'Inter, -apple-system, Segoe UI, Roboto, sans-serif';
  Chart.defaults.font.size = 11.5;
  Chart.defaults.color = '#475569';
  Chart.defaults.animation = false;
  Chart.defaults.maintainAspectRatio = false;
  Chart.defaults.plugins.tooltip.enabled = false;

  function logTicks(v) {
    var l = Math.log10(v);
    if (Math.abs(l - Math.round(l)) > 1e-6) return '';
    var r = Math.round(l);
    return (r >= -1 && r <= 3) ? String(+Math.pow(10, r).toPrecision(1)) : '10' + sup(r);
  }
  function axis(type, title, min, max, extra) {
    var a = { type: type, min: min, max: max, title: { display: true, text: title, color: '#334155', font: { weight: 600 } },
      grid: { color: GRID }, border: { color: '#cbd5e1' } };
    if (type === 'logarithmic') {
      a.ticks = { callback: logTicks, autoSkip: false, maxRotation: 0 };
      a.grid = { color: function (c) { return (c.tick && c.tick.label) ? '#e2e8f0' : 'rgba(226,232,240,.35)'; } };
    }
    return Object.assign(a, extra || {});
  }
  function line(label, pts, color, extra) {
    return Object.assign({ label: label, data: pts, borderColor: color, backgroundColor: color, showLine: true,
      pointRadius: 0, borderWidth: 2.4, tension: 0 }, extra || {});
  }
  function legend() {
    return { display: true, position: 'top', align: 'start',
      labels: { boxWidth: 14, boxHeight: 3, usePointStyle: false, filter: function (it) { return it.text && it.text.charAt(0) !== '_'; } } };
  }
  /* shaded vertical regions: chart.options.plugins.regions = [{x0,x1,color,label}] */
  var regionsPlugin = {
    id: 'regions',
    beforeDatasetsDraw: function (chart, args, opts) {
      var list = opts && opts.list; if (!list || !list.length) return;
      var x = chart.scales.x, a = chart.chartArea, ctx = chart.ctx;
      ctx.save();
      list.forEach(function (r) {
        var p0 = Math.max(a.left, x.getPixelForValue(r.x0)), p1 = Math.min(a.right, x.getPixelForValue(r.x1));
        if (!(p1 > p0)) return;
        ctx.fillStyle = r.color; ctx.fillRect(p0, a.top, p1 - p0, a.bottom - a.top);
        if (r.label) {
          ctx.fillStyle = r.text || '#475569'; ctx.font = '600 11px Inter, sans-serif';
          ctx.textAlign = r.align || 'center';
          ctx.fillText(r.label, r.align === 'right' ? p1 - 8 : r.align === 'left' ? p0 + 8 : (p0 + p1) / 2, a.bottom - 8);
        }
      });
      ctx.restore();
    }
  };
  /* horizontal bands (layers on a depth axis): opts.list = [{y0,y1,color,label}] */
  var bandsPlugin = {
    id: 'bands',
    beforeDatasetsDraw: function (chart, args, opts) {
      var list = opts && opts.list; if (!list || !list.length) return;
      var y = chart.scales.y, a = chart.chartArea, ctx = chart.ctx;
      ctx.save();
      list.forEach(function (b, i) {
        var p0 = y.getPixelForValue(b.y0), p1 = y.getPixelForValue(b.y1), top = Math.min(p0, p1), h = Math.abs(p1 - p0);
        ctx.fillStyle = b.color; ctx.fillRect(a.left, top, a.right - a.left, h);
        if (i > 0) { ctx.strokeStyle = 'rgba(15,23,42,.35)'; ctx.setLineDash([4, 3]); ctx.beginPath(); ctx.moveTo(a.left, top); ctx.lineTo(a.right, top); ctx.stroke(); ctx.setLineDash([]); }
        ctx.fillStyle = 'rgba(15,23,42,.55)'; ctx.font = '600 11px Inter, sans-serif'; ctx.textAlign = 'left';
        ctx.fillText(b.label, a.left + 6, top + 15);
      });
      ctx.restore();
    }
  };
  /* filled polygon between two point lists: opts.a, opts.b, opts.color */
  var fillPlugin = {
    id: 'fillBetween',
    beforeDatasetsDraw: function (chart, args, opts) {
      if (!opts || !opts.a || !opts.a.length) return;
      var x = chart.scales.x, y = chart.scales.y, ctx = chart.ctx, a = chart.chartArea;
      ctx.save(); ctx.beginPath(); ctx.rect(a.left, a.top, a.right - a.left, a.bottom - a.top); ctx.clip();
      ctx.beginPath();
      opts.a.forEach(function (p, i) { var X = x.getPixelForValue(p.x), Y = y.getPixelForValue(p.y); if (i) ctx.lineTo(X, Y); else ctx.moveTo(X, Y); });
      opts.b.slice().reverse().forEach(function (p) { ctx.lineTo(x.getPixelForValue(p.x), y.getPixelForValue(p.y)); });
      ctx.closePath(); ctx.fillStyle = opts.color; ctx.fill(); ctx.restore();
    }
  };
  Chart.register(regionsPlugin, bandsPlugin, fillPlugin);
  function mkChart(id, cfg) { return new Chart($(id).getContext('2d'), cfg); }

  /* ---------------- tabs ---------------- */
  var TABS = ['curves', 'barrier', 'run'];
  var shown = {};
  function showTab(name) {
    TABS.forEach(function (t) {
      $('tab-' + t).setAttribute('aria-selected', t === name ? 'true' : 'false');
      $('p-' + t).classList.toggle('hide', t !== name);
    });
    if (!shown[name]) { shown[name] = true; INIT[name](); }
    if (history.replaceState) history.replaceState(null, '', name === 'curves' ? location.pathname : '#' + name);
  }
  TABS.forEach(function (t) { $('tab-' + t).addEventListener('click', function () { showTab(t); }); });

  /* =====================================================================
     1. Soil curves
     ===================================================================== */
  var curve = { soils: [], chT: null, chK: null };
  function curveSoilFrom(key) { var s = S.preset(key); return s; }
  function initCurves() {
    curve.soils = [curveSoilFrom('silt_loam'), curveSoilFrom('sand')];
    curve.chT = mkChart('cTheta', { type: 'scatter', data: { datasets: [] }, options: {
      scales: { x: axis('logarithmic', 'Suction |\u03c8| (cm)', 0.1, 1e5), y: axis('linear', 'Volumetric water content \u03b8', 0, 0.5) },
      plugins: { legend: legend() } } });
    curve.chK = mkChart('cK', { type: 'scatter', data: { datasets: [] }, options: {
      scales: { x: axis('logarithmic', 'Suction |\u03c8| (cm)', 0.1, 1e5), y: axis('logarithmic', 'Hydraulic conductivity K (cm/h)', 1e-9, 100) },
      plugins: { legend: legend() } } });
    $('addCurveSoil').addEventListener('click', function () {
      var used = curve.soils.map(function (s) { return s.key; });
      var next = ['loam', 'clay', 'sandy_loam', 'silt'].filter(function (k) { return used.indexOf(k) < 0; })[0] || 'loam';
      curve.soils.push(curveSoilFrom(next)); renderCurves();
    });
    $('readPsi').addEventListener('input', drawCurves);
    renderCurves();
  }
  function renderCurves() {
    var box = $('curveSoils');
    box.innerHTML = curve.soils.map(function (s, i) {
      return '<div class="soil-row nothick"><span class="dot" style="background:' + SLOT[i] + '"></span>' +
        '<select data-i="' + i + '" aria-label="Soil ' + (i + 1) + '">' + soilOptions(s.key, s.key === 'custom') + '</select>' +
        (curve.soils.length > 1 ? '<button class="btn icon" data-rm="' + i + '" title="Remove" aria-label="Remove soil">\u00d7</button>' : '<span></span>') + '</div>';
    }).join('');
    box.querySelectorAll('select').forEach(function (el) {
      el.addEventListener('change', function () { var i = +el.dataset.i; if (el.value !== 'custom') curve.soils[i] = curveSoilFrom(el.value); renderCurves(); });
    });
    box.querySelectorAll('[data-rm]').forEach(function (el) {
      el.addEventListener('click', function () { curve.soils.splice(+el.dataset.rm, 1); renderCurves(); });
    });
    $('addCurveSoil').disabled = curve.soils.length >= 3;
    renderParamTable();
    drawCurves();
  }
  var PCOLS = [['thr', '\u03b8r', 0.001], ['ths', '\u03b8s', 0.001], ['alpha', '\u03b1 (1/cm)', 0.001], ['n', 'n', 0.01], ['Ks', 'Ks (cm/h)', 0.01], ['psiE', '\u03c8e (cm)', 0.5]];
  function renderParamTable() {
    var t = '<tr><th></th>' + PCOLS.map(function (c) { return '<th>' + c[1] + '</th>'; }).join('') + '</tr>';
    curve.soils.forEach(function (s, i) {
      t += '<tr><td><span class="dot" style="display:inline-block;background:' + SLOT[i] + '"></span></td>' +
        PCOLS.map(function (c) { return '<td><input type="number" step="' + c[2] + '" data-i="' + i + '" data-p="' + c[0] + '" value="' + (+s[c[0]].toPrecision(4)) + '" aria-label="' + c[1] + '"></td>'; }).join('') + '</tr>';
    });
    $('paramTable').innerHTML = t;
    $('paramTable').querySelectorAll('input').forEach(function (el) {
      el.addEventListener('change', function () {
        var i = +el.dataset.i, old = curve.soils[i], p = {};
        ['thr', 'ths', 'alpha', 'n', 'Ks', 'l', 'psiE'].forEach(function (k) { p[k] = old[k]; });
        p[el.dataset.p] = parseFloat(el.value);
        var bad = !(p.n > 1.0001) || !(p.alpha > 0) || !(p.Ks > 0) || !(p.ths > p.thr) || !(p.thr >= 0) || !(p.ths <= 1) || !(p.psiE >= 0);
        if (bad) { el.value = +old[el.dataset.p].toPrecision(4); el.style.borderColor = '#b8372d'; setTimeout(function () { el.style.borderColor = ''; }, 900); return; }
        p.name = 'Custom'; var s = S.soil(p); s.key = 'custom';
        curve.soils[i] = s; renderCurves();
      });
    });
  }
  function drawCurves() {
    var P = logspace(-1, 5, 240), ps = Math.pow(10, +$('readPsi').value);
    var dT = [], dK = [];
    curve.soils.forEach(function (s, i) {
      dT.push(line(s.name, P.map(function (p) { return { x: p, y: S.theta(s, -p) }; }), SLOT[i]));
      dK.push(line(s.name, P.map(function (p) { return { x: p, y: Math.max(S.K(s, -p), 1e-12) }; }), SLOT[i]));
    });
    var vT = line('_read', [{ x: ps, y: 0 }, { x: ps, y: 0.5 }], FAINT, { borderWidth: 1.2, borderDash: [5, 4] });
    var vK = line('_read', [{ x: ps, y: 1e-9 }, { x: ps, y: 100 }], FAINT, { borderWidth: 1.2, borderDash: [5, 4] });
    curve.soils.forEach(function (s, i) {
      dT.push({ label: '_pt', data: [{ x: ps, y: S.theta(s, -ps) }], pointRadius: 4.5, backgroundColor: '#fff', borderColor: SLOT[i], borderWidth: 2 });
      var k = S.K(s, -ps); if (k > 1e-9) dK.push({ label: '_pt', data: [{ x: ps, y: k }], pointRadius: 4.5, backgroundColor: '#fff', borderColor: SLOT[i], borderWidth: 2 });
    });
    dT.push(vT); dK.push(vK);
    curve.chT.data.datasets = dT; curve.chT.update();
    curve.chK.data.datasets = dK; curve.chK.update();
    $('readPsiVal').textContent = psiTxt(ps);
    $('readPsiKpa').textContent = sci(ps / CM_PER_KPA) + ' kPa';
    var t = '<tr><th>Soil</th><th>\u03b8</th><th>S<sub>e</sub></th><th>K (cm/h)</th></tr>';
    curve.soils.forEach(function (s, i) {
      t += '<tr><td><span class="dot" style="display:inline-block;background:' + SLOT[i] + ';margin-right:6px"></span>' + esc(s.name) + '</td><td>' +
        fx(S.theta(s, -ps), 3) + '</td><td>' + fx(S.Se(s, -ps), 2) + '</td><td>' + sci(S.K(s, -ps), 2) + '</td></tr>';
    });
    $('readTable').innerHTML = t;
  }

  /* =====================================================================
     2. Capillary barrier
     ===================================================================== */
  var bar = { chK: null, chS: null };
  function initBarrier() {
    $('bUpper').innerHTML = soilOptions('silt_loam');
    $('bLower').innerHTML = soilOptions('sand');
    bar.chK = mkChart('cBarrierK', { type: 'scatter', data: { datasets: [] }, options: {
      scales: { x: axis('logarithmic', 'Suction |\u03c8| (cm)', 1, 1000), y: axis('logarithmic', 'Hydraulic conductivity K (cm/h)', 1e-7, 100) },
      plugins: { legend: legend(), regions: { list: [] } } } });
    bar.chS = mkChart('cBarrierStore', { type: 'scatter', data: { datasets: [] }, options: {
      scales: { x: axis('linear', 'Volumetric water content \u03b8 of the fine layer', 0, 0.5), y: axis('linear', 'Height above the contact (cm)', 0, 30) },
      plugins: { legend: legend(), fillBetween: {} } } });
    ['bUpper', 'bLower', 'bThick', 'bPsi0'].forEach(function (id) { $(id).addEventListener('change', drawBarrier); $(id).addEventListener('input', drawBarrier); });
    $('bToRun').addEventListener('click', function () {
      var U = $('bUpper').value, L = $('bLower').value, D = clampNum($('bThick'), 1, 1000, 30);
      var up = S.preset(U), cr = S.crossover(up, S.preset(L));
      var q = cr ? +(Math.min(0.6 * up.Ks, Math.max(cr.K * 2, 0.02))).toPrecision(2) : +(0.4 * up.Ks).toPrecision(2);
      showTab('run');
      loadRun({ layers: [{ key: U, thick: D }, { key: L, thick: 20 }], top: 'rain', val: q, psi0: clampNum($('bPsi0'), 1, 1e5, 150), tEnd: 0 });
    });
    drawBarrier();
  }
  function clampNum(el, lo, hi, dflt) { var v = parseFloat(el.value); if (!isFinite(v)) return dflt; return Math.min(hi, Math.max(lo, v)); }
  function drawBarrier() {
    var U = S.preset($('bUpper').value), L = S.preset($('bLower').value);
    var D = clampNum($('bThick'), 1, 1000, 30), psi0 = clampNum($('bPsi0'), 1, 1e5, 150);
    var cr = (U.key === L.key) ? null : S.crossover(U, L);
    var lowerFirst = S.K(L, -0.01) > S.K(U, -0.01);
    var P = logspace(0, 3, 240);
    var ds = [
      line(U.name + ' (upper)', P.map(function (p) { return { x: p, y: Math.max(S.K(U, -p), 1e-12) }; }), SLOT[0], { borderWidth: 2.8 }),
      line(L.name + ' (lower)', P.map(function (p) { return { x: p, y: Math.max(S.K(L, -p), 1e-12) }; }), SLOT[1], { borderWidth: 2.8 })
    ];
    var regions = [];
    if (cr) {
      ds.push(line('_v', [{ x: cr.psi, y: 1e-7 }, { x: cr.psi, y: 100 }], INK, { borderWidth: 1.2, borderDash: [5, 4] }));
      ds.push({ label: 'Crossover', data: [{ x: cr.psi, y: cr.K }], pointRadius: 6, backgroundColor: '#fff', borderColor: INK, borderWidth: 2.4 });
      regions = [{ x0: 1, x1: cr.psi, color: 'rgba(180,128,42,.08)', label: 'water passes', text: '#8a6220' },
                 { x0: cr.psi, x1: 1000, color: 'rgba(34,87,214,.06)', label: 'barrier holds', text: '#1a43a8', align: 'right' }];
    }
    bar.chK.data.datasets = ds; bar.chK.options.plugins.regions.list = regions; bar.chK.update();

    // tiles
    var tiles = [], calls = [];
    var ksR = L.Ks / U.Ks;
    if (cr) {
      var p2 = 2 * cr.psi, r2 = S.K(U, -p2) / S.K(L, -p2);
      var held = S.storedAbove(U, D, cr.psi), before = D * S.theta(U, -psi0), room = held - before;
      tiles.push(tile('Crossover suction', psiTxt(cr.psi), sci(cr.psi / CM_PER_KPA, 2) + ' kPa', true));
      tiles.push(tile('K at the crossover', sci(cr.K, 2) + ' cm/h', 'both soils equal'));
      tiles.push(tile('Water held at breakthrough', fx(held * 10, 0) + ' mm', 'in ' + fx(D, 0) + ' cm of ' + U.name.toLowerCase()));
      tiles.push(room > 0 ? tile('Room to take in', fx(room * 10, 0) + ' mm', 'from ' + psiTxt(psi0) + ' suction')
                          : tile('Room to take in', '0 mm', 'already wetter than breakthrough'));
      calls.push('<div class="callout blue"><p>Water reaching the contact is held in the ' + esc(U.name.toLowerCase()) + ' while the suction there stays above about <b>' + psiTxt(cr.psi) +
        '</b>. As the fine layer wets and the contact suction falls past that value, the ' + esc(L.name.toLowerCase()) + ' becomes the better conductor and water breaks through.</p></div>');
      if (ksR > 1) calls.push('<div class="callout"><p><b>Saturated K points the wrong way.</b> Saturated, the ' + esc(L.name.toLowerCase()) + ' conducts ' + ratioTxt(ksR) + ' more than the ' + esc(U.name.toLowerCase()) +
        ' (' + sci(L.Ks) + ' against ' + sci(U.Ks) + ' cm/h). At ' + psiTxt(p2) + ', twice the crossover suction, it conducts ' + ratioTxt(r2) + ' less (' + sci(S.K(L, -p2), 2) + ' against ' + sci(S.K(U, -p2), 2) +
        ' cm/h). A coarse layer chosen on K<sub>s</sub> alone has been chosen on the wrong number.</p></div>');
      if (psi0 <= cr.psi) calls.push('<div class="callout bad"><p>The starting suction is already below the crossover, so the barrier has nothing in reserve: water passes as soon as it arrives.</p></div>');
    } else {
      tiles.push(tile('Crossover suction', 'none', 'curves never cross', true));
      tiles.push(tile('Saturated K ratio', ratioTxt(ksR > 1 ? ksR : 1 / ksR), ksR > 1 ? 'lower conducts more' : 'lower conducts less'));
      calls.push('<div class="callout bad"><p>' + (U.key === L.key ? 'Both layers are the same soil, so there is no contact effect.' :
        (!lowerFirst ? 'The lower soil never conducts better than the upper one, even near saturation, so this is not a capillary barrier. It is an impeding layer: water slows at the contact and can perch above it.'
                     : 'The lower soil conducts better than the upper one at every suction shown, so the contact never holds water back.')) +
        ' A capillary barrier needs a lower layer that is coarser: more conductive when wet, less conductive once dry.</p></div>');
    }
    $('bTiles').innerHTML = tiles.join('');
    $('bCallouts').innerHTML = calls.join('');

    // storage profile
    var Y = [], a = [], b = [];
    for (var i = 0; i <= 120; i++) Y.push(D * i / 120);
    var sds = [];
    var th0 = S.theta(U, -psi0);
    if (cr) {
      a = Y.map(function (y) { return { x: S.theta(U, -(cr.psi + y)), y: y }; });
      b = Y.map(function (y) { return { x: Math.min(th0, S.theta(U, -(cr.psi + y))), y: y }; });
      sds.push(line('At breakthrough', a, SLOT[0], { borderWidth: 2.8 }));
    }
    sds.push(line('Before wetting', Y.map(function (y) { return { x: th0, y: y }; }), FAINT, { borderWidth: 2, borderDash: [6, 4] }));
    sds.push(line('_ths', [{ x: U.ths, y: 0 }, { x: U.ths, y: D }], '#cbd5e1', { borderWidth: 1 }));
    bar.chS.data.datasets = sds;
    bar.chS.options.scales.y.max = D;
    bar.chS.options.scales.x.max = Math.ceil((U.ths + 0.03) * 20) / 20;
    bar.chS.options.scales.x.min = Math.max(0, Math.floor((Math.min(th0, U.ths) - 0.06) * 20) / 20);
    bar.chS.options.plugins.fillBetween = cr ? { a: a, b: b, color: 'rgba(34,87,214,.16)' } : {};
    bar.chS.update();
  }
  function tile(k, v, s, hl) {
    return '<div class="tile' + (hl ? ' hl' : '') + '"><div class="k">' + k + '</div><div class="v">' + v + '</div>' + (s ? '<div class="s">' + s + '</div>' : '') + '</div>';
  }

  /* =====================================================================
     3. Infiltration run
     ===================================================================== */
  var EXAMPLES = {
    barrier: { layers: [{ key: 'silt_loam', thick: 30 }, { key: 'sand', thick: 20 }], top: 'rain', val: 0.2, psi0: 150, tEnd: 60, bottom: 'free' },
    loam:    { layers: [{ key: 'loam', thick: 100 }], top: 'pond', val: 2, psi0: 200, tEnd: 48, bottom: 'free' },
    perched: { layers: [{ key: 'sand', thick: 30 }, { key: 'clay_loam', thick: 40 }], top: 'rain', val: 0.5, psi0: 100, tEnd: 48, bottom: 'free' }
  };
  var run = { cfg: null, col: null, running: false, chP: null, chT: null, prof: 'theta',
    hist: null, ghosts: [], nextGhost: 0, events: {}, raf: 0, psiC0: 0, cross: null };

  function initRun() {
    run.chP = mkChart('cProfile', { type: 'scatter', data: { datasets: [] }, options: {
      scales: { x: axis('linear', '\u03b8', 0, 0.5), y: axis('linear', 'Depth (cm)', 0, 50, { reverse: true }) },
      plugins: { legend: legend(), bands: { list: [] } } } });
    run.chT = mkChart('cTime', { type: 'scatter', data: { datasets: [] }, options: {
      scales: { x: axis('linear', 'Time (h)', 0, 60), y: axis('linear', 'Rate (cm/h)', 0, 0.3, { beginAtZero: true }),
        y2: axis('logarithmic', 'Suction at the contact (cm)', 1, 1000, { position: 'right', grid: { display: false } }) },
      plugins: { legend: legend() } } });
    $('rExample').addEventListener('change', function () { loadRun(EXAMPLES[$('rExample').value]); });
    $('addRunLayer').addEventListener('click', function () {
      var c = readCfg(); c.layers.push({ key: 'loam', thick: 20 }); loadRun(c, true);
    });
    $('topRain').addEventListener('click', function () { setTop('rain'); resetRun(); });
    $('topPond').addEventListener('click', function () { setTop('pond'); resetRun(); });
    ['topVal', 'psi0', 'tEnd', 'bottomBc', 'meshDz', 'dtMax'].forEach(function (id) { $(id).addEventListener('change', resetRun); });
    $('runBtn').addEventListener('click', toggleRun);
    $('resetBtn').addEventListener('click', resetRun);
    $('verifyBtn').addEventListener('click', verify);
    document.querySelectorAll('[data-prof]').forEach(function (b) {
      b.addEventListener('click', function () {
        run.prof = b.dataset.prof;
        document.querySelectorAll('[data-prof]').forEach(function (o) { o.setAttribute('aria-pressed', o === b ? 'true' : 'false'); });
        drawProfile();
      });
    });
    if (!run.cfg) loadRun(EXAMPLES.barrier);
  }
  function setTop(t) {
    $('topRain').setAttribute('aria-pressed', t === 'rain' ? 'true' : 'false');
    $('topPond').setAttribute('aria-pressed', t === 'pond' ? 'true' : 'false');
    $('topValLabel').textContent = t === 'rain' ? 'Rain rate (cm/h)' : 'Depth of ponded water (cm)';
  }
  function renderRunLayers(layers) {
    var box = $('runLayers');
    box.innerHTML = layers.map(function (L, i) {
      return '<div class="soil-row"><span class="dot" style="background:' + S.SOILS[L.key].color + '"></span>' +
        '<select data-i="' + i + '" aria-label="Layer ' + (i + 1) + ' soil">' + soilOptions(L.key) + '</select>' +
        '<input type="number" data-t="' + i + '" min="1" max="1000" step="1" value="' + L.thick + '" aria-label="Layer ' + (i + 1) + ' thickness (cm)">' +
        (layers.length > 1 ? '<button class="btn icon" data-rm="' + i + '" title="Remove layer" aria-label="Remove layer">\u00d7</button>' : '<span></span>') + '</div>';
    }).join('');
    box.querySelectorAll('select, input').forEach(function (el) { el.addEventListener('change', function () { loadRun(readCfg(), true); }); });
    box.querySelectorAll('[data-rm]').forEach(function (el) {
      el.addEventListener('click', function () { var c = readCfg(); c.layers.splice(+el.dataset.rm, 1); loadRun(c, true); });
    });
    $('addRunLayer').disabled = layers.length >= 3;
  }
  function readCfg() {
    var layers = [];
    $('runLayers').querySelectorAll('.soil-row').forEach(function (row) {
      layers.push({ key: row.querySelector('select').value, thick: clampNum(row.querySelector('input'), 1, 1000, 20) });
    });
    return {
      layers: layers, top: $('topRain').getAttribute('aria-pressed') === 'true' ? 'rain' : 'pond',
      val: clampNum($('topVal'), 0, 1000, 0.2), psi0: clampNum($('psi0'), 0.1, 1e5, 150), tEnd: clampNum($('tEnd'), 0.1, 1e5, 60),
      bottom: $('bottomBc').value, dz: clampNum($('meshDz'), 0.05, 20, 0.5), dtMax: clampNum($('dtMax'), 1e-4, 10, 0.25)
    };
  }
  /* loadRun(cfg): put a configuration into the form and reset. tEnd 0 = choose one. */
  function loadRun(c, keepForm) {
    if (!keepForm) {
      renderRunLayers(c.layers);
      setTop(c.top); $('topVal').value = c.val; $('psi0').value = c.psi0;
      if (c.bottom) $('bottomBc').value = c.bottom;
      if (c.tEnd) $('tEnd').value = c.tEnd;
      else $('tEnd').value = suggestTEnd(c);
      var ex = Object.keys(EXAMPLES).filter(function (k) { return EXAMPLES[k] === c; })[0];
      if (ex) $('rExample').value = ex;
    } else renderRunLayers(c.layers);
    resetRun();
  }
  /* time for the rain to fill the column from its starting suction, plus a margin */
  function suggestTEnd(c) {
    var need = 0;
    c.layers.forEach(function (L) { var s = S.preset(L.key); need += L.thick * (s.ths - S.theta(s, -c.psi0)); });
    var rate = c.top === 'rain' ? Math.min(c.val, S.SOILS[c.layers[0].key].Ks) : S.SOILS[c.layers[0].key].Ks;
    var t = 1.6 * need / Math.max(rate, 1e-3);
    return Math.max(6, Math.min(2000, Math.round(t / 6) * 6));
  }
  function resetRun() {
    stopRun();
    var c = readCfg(); run.cfg = c;
    var layers = c.layers.map(function (L) { return { soil: S.preset(L.key), thick: L.thick }; });
    run.col = new S.Column({ layers: layers, dz: c.dz, dtMax: c.dtMax, bottom: c.bottom, psi0: c.psi0,
      top: c.top === 'rain' ? { type: 'flux', value: c.val } : { type: 'head', value: c.val } });
    if (c.bottom === 'table') {   // hydrostatic over the table, capped at the chosen suction
      var Ld = run.col.depth;
      for (var i = 0; i <= run.col.N; i++) run.col.h[i] = Math.max(-(Ld - run.col.z[i]), -c.psi0);
      run.col.S0 = run.col.storage();
    }
    run.cross = null;
    if (layers.length > 1) {
      var cr = S.crossover(layers[0].soil, layers[1].soil);
      if (cr && cr.psi > 0.05) run.cross = cr;
    }
    run.hist = { t: [], qin: [], qout: [], qc: [], psic: [] };
    run.ghosts = []; run.nextGhost = c.tEnd / 8; run.events = {};
    run.psiC0 = layers.length > 1 ? -run.col.h[run.col.contacts[0].node] : 0;
    run.initial = snapshot();
    record(true);
    $('topHint').textContent = c.top === 'rain'
      ? 'The top soil takes up to K\u209b = ' + sci(layers[0].soil.Ks) + ' cm/h once wet; faster rain ponds and runs off.'
      : 'Held at this depth for the whole run.';
    $('runBtn').textContent = 'Run'; $('runBtn').disabled = false;
    drawRunAll();
  }
  function snapshot() {
    var col = run.col, o = [];
    for (var i = 0; i <= col.N; i++) o.push({ z: col.z[i], h: col.h[i], th: col.thetaAt(i) });
    return { t: col.t, p: o };
  }
  function record(force) {
    var col = run.col, H = run.hist, c = run.cfg;
    if (!force && H.t.length && col.t - H.t[H.t.length - 1] < c.tEnd / 700) return;
    H.t.push(col.t); H.qin.push(col.qIn); H.qout.push(col.qOut);
    if (col.contacts.length) {
      var n = col.contacts[0].node;
      H.qc.push(Math.max(col.fluxBelow(n), 0)); H.psic.push(Math.max(-col.h[n], 0.5));
    }
  }
  function detect() {
    var col = run.col, E = run.events, t = col.t, c = run.cfg;
    var qRef = c.top === 'rain' ? c.val : Math.max(col.qIn, 1e-9);
    if (col.ponded && !E.pond) E.pond = { t: t };
    if (col.contacts.length) {
      var n = col.contacts[0].node, psiC = -col.h[n];
      if (!E.front && psiC < 0.8 * run.psiC0) E.front = { t: t };
      var qc = col.fluxBelow(n);
      if (run.cross && !E.bt && qc >= 0.1 * qRef && t > 1e-3) E.bt = { t: t, psi: psiC };
      if (run.cross && !E.half && qc >= 0.5 * qRef && t > 1e-3) E.half = { t: t, psi: psiC };
      if (col.h[n] >= 0 && !E.perch && run.cross === null) E.perch = { t: t };
    }
    if (!E.out && col.qOut >= 0.1 * qRef && t > 1e-3) E.out = { t: t };
    if (E.out && !E.steady && Math.abs(col.qOut - col.qIn) < 0.01 * Math.max(col.qIn, 1e-9))
      E.steady = { t: t, psi: col.contacts.length ? -col.h[col.contacts[0].node] : null };
  }
  function toggleRun() { if (run.running) stopRun(); else startRun(); }
  function startRun() {
    if (run.col.t >= run.cfg.tEnd - 1e-9) return;
    run.running = true; $('runBtn').textContent = 'Pause';
    var last = performance.now();
    function frame(now) {
      if (!run.running) return;
      var wall = Math.min(0.1, (now - last) / 1000); last = now;
      var sp = +$('speed').value, c = run.cfg, col = run.col;
      var target = sp > 0 ? Math.min(c.tEnd, col.t + sp * wall * Math.max(1, c.tEnd / 60)) : c.tEnd;
      var t0 = performance.now();
      try {
        while (col.t < target - 1e-12 && performance.now() - t0 < 30) {
          var stop = Math.min(target, run.nextGhost > col.t ? run.nextGhost : target);
          col.advance(stop, 1);
          record(false); detect();
          if (run.ghosts.length < 7 && col.t >= run.nextGhost - 1e-9) { run.ghosts.push(snapshot()); run.nextGhost += c.tEnd / 8; }
        }
      } catch (e) {
        stopRun(); $('runEvents').innerHTML = '<li>' + esc(e.message) + '</li>'; return;
      }
      drawRunAll();
      if (col.t >= c.tEnd - 1e-9) { record(true); stopRun(); $('runBtn').textContent = 'Done'; $('runBtn').disabled = true; drawRunAll(); return; }
      run.raf = requestAnimationFrame(frame);
    }
    run.raf = requestAnimationFrame(frame);
  }
  function stopRun() { run.running = false; if (run.raf) cancelAnimationFrame(run.raf); run.raf = 0; if ($('runBtn').textContent === 'Pause') $('runBtn').textContent = 'Run'; }

  function drawRunAll() { drawProfile(); drawTime(); drawTiles(); }
  function profX(pt) {
    if (run.prof === 'theta') return pt.th;
    if (run.prof === 'psi') return Math.max(-pt.h, 0.1);
    return pt.h;
  }
  function drawProfile() {
    var col = run.col, ch = run.chP, c = run.cfg;
    var bands = [], d = 0;
    run.col.layers.forEach(function (L, i) {
      bands.push({ y0: d, y1: d + L.thick, color: hexA(S.SOILS[c.layers[i].key].color, 0.13), label: L.soil.name });
      d += L.thick;
    });
    var pts = function (snap) { return snap.p.map(function (p) { return { x: profX(p), y: p.z }; }); };
    var ds = [line('At start', pts(run.initial), FAINT, { borderWidth: 1.6, borderDash: [5, 4] })];
    run.ghosts.forEach(function (g, i) {
      ds.push(line(i === 0 ? 'Earlier' : '_g', pts(g), 'rgba(34,87,214,' + (0.18 + 0.05 * i) + ')', { borderWidth: 1.6 }));
    });
    ds.push(line('t = ' + fx(col.t, 1) + ' h', pts(snapshot()), INK, { borderWidth: 2.8 }));
    ch.data.datasets = ds;
    ch.options.plugins.bands.list = bands;
    ch.options.scales.y.max = col.depth;
    var X = ch.options.scales.x;
    if (run.prof === 'theta') {
      ch.options.scales.x = axis('linear', 'Volumetric water content \u03b8', 0,
        Math.ceil((Math.max.apply(null, col.layers.map(function (L) { return L.soil.ths; })) + 0.03) * 20) / 20);
      $('profCap').textContent = 'Bold line: now. Faint lines: earlier times. Shading shows the layers.';
    } else if (run.prof === 'psi') {
      ch.options.scales.x = axis('logarithmic', 'Suction |\u03c8| (cm)', 0.1, Math.pow(10, Math.ceil(Math.log10(Math.max(c.psi0, 10) * 1.01))));
      $('profCap').textContent = 'Suction on a log axis; saturated nodes sit at the left edge (0.1 cm).';
    } else {
      var all = [run.initial].concat(run.ghosts, [snapshot()]), lo = -1, hi = 1;
      all.forEach(function (g) { g.p.forEach(function (q) { if (q.h < lo) lo = q.h; if (q.h > hi) hi = q.h; }); });
      hi = hi + Math.max(1, 0.05 * (hi - lo));
      ch.options.scales.x = axis('linear', 'Pressure head h (cm)', Math.floor(lo * 1.05), Math.ceil(hi));
      $('profCap').textContent = 'Pressure head: negative under suction, positive below a water table or a perched zone.';
    }
    void X;
    ch.update();
  }
  function drawTime() {
    var H = run.hist, ch = run.chT, c = run.cfg, col = run.col;
    var P = function (arr) { return H.t.map(function (t, i) { return { x: t, y: arr[i] }; }); };
    var ds = [line('Into the top', P(H.qin), SLOT[0]), line('Out at the base', P(H.qout), SLOT[2])];
    var has2 = col.contacts.length > 0;
    if (has2) {
      ds.push(line('Through the first contact', P(H.qc), SLOT[1], { borderWidth: 1.8 }));
      ds.push(line('Suction at the contact', P(H.psic), '#64748b', { yAxisID: 'y2', borderDash: [6, 4], borderWidth: 1.8 }));
      if (run.cross) ds.push(line('Crossover suction', [{ x: 0, y: run.cross.psi }, { x: c.tEnd, y: run.cross.psi }], INK, { yAxisID: 'y2', borderWidth: 1, borderDash: [2, 3] }));
    }
    ch.data.datasets = ds;
    ch.options.scales.x.max = c.tEnd;
    var qmax = Math.max.apply(null, [c.top === 'rain' ? c.val : 0].concat(H.qin, H.qout));
    ch.options.scales.y.max = niceMax(qmax * 1.15);
    ch.options.scales.y2.display = has2;
    var pmax = Math.max(run.psiC0, 10);
    ch.options.scales.y2.min = 0.5; ch.options.scales.y2.max = Math.pow(10, Math.ceil(Math.log10(pmax * 1.01)));
    ch.update();
    $('timeCap').textContent = has2
      ? 'Rates on the left axis. The dashed grey line is the suction at the first contact (right axis)' + (run.cross ? '; the dotted line is the crossover suction, ' + psiTxt(run.cross.psi) + '.' : '.')
      : 'Water entering at the top and leaving at the base.';
  }
  function niceMax(v) {
    if (!(v > 0)) return 1;
    var e = Math.pow(10, Math.floor(Math.log10(v))), m = v / e;
    return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * e;
  }
  function drawTiles() {
    var col = run.col, c = run.cfg, mb = col.massError();
    var t = [tile('Time', fx(col.t, 1) + ' h', 'of ' + fx(c.tEnd, 0) + ' h', true),
      tile('Water in', fx(col.cumIn * 10, 1) + ' mm', c.top === 'rain' ? 'rain ' + sci(c.val) + ' cm/h' : 'ponded ' + sci(c.val) + ' cm'),
      tile('Out at the base', fx(col.cumOut * 10, 1) + ' mm', ''),
      tile('Stored in the column', (mb.dS >= 0 ? '+' : '') + fx(mb.dS * 10, 1) + ' mm', 'change since start')];
    if (c.top === 'rain') t.push(tile('Runoff', fx(col.cumRunoff * 10, 1) + ' mm', col.ponded ? 'surface is ponding now' : ''));
    t.push(tile('Water balance error', (col.t > 0 ? sci(Math.abs(mb.rel) * 100, 2) : '0') + ' %', 'in \u2212 out vs storage'));
    $('runTiles').innerHTML = t.join('');
    var E = run.events, li = [];
    var names = col.layers.map(function (L) { return L.soil.name.toLowerCase(); });
    if (E.front) li.push(['Wetting front reaches the contact', E.front.t]);
    if (E.bt) li.push(['A little water starts entering the ' + names[1] + ' (contact suction ' + psiTxt(E.bt.psi) + ')', E.bt.t]);
    if (E.half) li.push(['Half the ' + (c.top === 'rain' ? 'rain' : 'inflow') + ' is passing into the ' + names[1] + ' (contact suction ' + psiTxt(E.half.psi) + (run.cross ? '; crossover ' + psiTxt(run.cross.psi) : '') + ')', E.half.t]);
    if (E.perch) li.push(['Water perches: the contact saturates', E.perch.t]);
    if (E.pond) li.push(['Rain outpaces the surface; ponding and runoff begin', E.pond.t]);
    if (E.out) li.push(['Outflow at the base begins', E.out.t]);
    if (E.steady) {
      var sTxt = 'Outflow matches inflow (steady state)';
      if (E.steady.psi !== null && E.steady.psi > 0.05 && run.cross)
        sTxt += '; the contact settles at ' + psiTxt(E.steady.psi) + ', where the ' + names[1] + ' carries the full ' + (c.top === 'rain' ? 'rain rate' : 'flow');
      li.push([sTxt, E.steady.t]);
    }
    li.sort(function (a, b) { return a[1] - b[1]; });
    $('runEvents').innerHTML = li.length
      ? li.map(function (x) { return '<li class="done"><b>' + fx(x[1], 1) + ' h</b> &nbsp;' + x[0] + '</li>'; }).join('')
      : '<li>' + (col.t > 0 ? 'Nothing has reached the first contact or the base yet.' : 'Press Run to start. Milestones appear here as they happen.') + '</li>';
  }
  function verify() {
    var out = $('verifyOut');
    out.innerHTML = '<p class="hint">Running the checks\u2026</p>';
    setTimeout(function () {
      var rows = S.verify();
      var mb = run.col.massError();
      if (run.col.t > 0) rows.push({ name: 'Water balance of the run on screen', expect: 'in \u2212 out = change in storage', err: Math.abs(mb.rel) * 100, unit: '%', pass: Math.abs(mb.rel) < 1e-2 });
      out.innerHTML = '<table class="read verify"><tr><th>Check</th><th>Error</th><th></th></tr>' + rows.map(function (r) {
        return '<tr><td>' + esc(r.name) + '<div class="hint" style="margin:0">' + esc(r.expect) + '</div></td><td>' + sci(r.err, 2) + ' ' + r.unit + '</td><td class="' + (r.pass ? 'ok">pass' : 'no">fail') + '</td></tr>';
      }).join('') + '</table>';
    }, 30);
  }

  var INIT = { curves: initCurves, barrier: initBarrier, run: initRun };
  window.addEventListener('hashchange', function () {
    var h = (location.hash || '').replace('#', ''); if (TABS.indexOf(h) >= 0) showTab(h);
  });
  var start = (location.hash || '').replace('#', '');
  showTab(TABS.indexOf(start) >= 0 ? start : 'curves');
  window.__swcc = { run: run, curve: curve, bar: bar, showTab: showTab, loadRun: loadRun, EXAMPLES: EXAMPLES };
})();
