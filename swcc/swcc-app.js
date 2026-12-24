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
  var TABS = ['spectrum', 'curves', 'barrier', 'run', 'filter', 'oxygen', 'break'];
  var shown = {};
  function showTab(name) {
    TABS.forEach(function (t) {
      $('tab-' + t).setAttribute('aria-selected', t === name ? 'true' : 'false');
      $('p-' + t).classList.toggle('hide', t !== name);
    });
    if (!shown[name]) { shown[name] = true; INIT[name](); }
    if (history.replaceState) history.replaceState(null, '', name === 'spectrum' ? location.pathname : '#' + name);
  }
  TABS.forEach(function (t) { $('tab-' + t).addEventListener('click', function () { showTab(t); }); });



  /* =====================================================================
     5. Filter design (NRCS NEH 633 Ch. 26, via the ASDSO Dam Safety Toolbox)
     ===================================================================== */
  var F_BASE = {
    clay:     { name: 'Lean clay core (example)', g: [[4.75, 100], [2, 100], [0.85, 99], [0.425, 98], [0.25, 97], [0.15, 95], [0.075, 90], [0.02, 65], [0.005, 35], [0.002, 22]] },
    silt:     { name: 'Silt (example)', g: [[4.75, 100], [2, 100], [0.425, 99], [0.15, 92], [0.075, 75], [0.02, 35], [0.005, 12], [0.002, 6]] },
    sm:       { name: 'Silty sand (example)', g: [[4.75, 100], [2, 97], [0.85, 88], [0.425, 72], [0.25, 55], [0.15, 42], [0.075, 30], [0.02, 15], [0.005, 7]] },
    gravelly: { name: 'Clayey sand with gravel (example, regraded)', g: [[50, 100], [19, 85], [9.5, 75], [4.75, 65], [2, 58], [0.85, 52], [0.425, 45], [0.15, 35], [0.075, 28], [0.02, 18], [0.005, 10]] },
    sand:     { name: 'Clean fine sand (example)', g: [[4.75, 100], [2, 99], [0.85, 95], [0.425, 80], [0.25, 45], [0.15, 15], [0.075, 3]] }
  };
  var F_CAND = {
    csand:  { name: 'Typical concrete sand (example)', g: [[9.5, 100], [4.75, 97.5], [2.36, 90], [1.18, 67.5], [0.6, 42.5], [0.3, 17.5], [0.15, 5], [0.075, 1.5]] },
    coarse: { name: 'Coarse sand and fine gravel (example)', g: [[19, 100], [9.5, 90], [4.75, 70], [2.36, 45], [1.18, 25], [0.6, 12], [0.3, 4], [0.075, 1]] },
    fine:   { name: 'Fine silty sand (example)', g: [[2, 100], [0.85, 96], [0.425, 85], [0.25, 60], [0.15, 30], [0.075, 9]] }
  };
  var fil = { ch: null };
  function gradTxt(g) { return g.map(function (r) { return r[0] + '\t' + r[1]; }).join('\n'); }
  function parseGrad(t) {
    return t.split(/\n/).map(function (l) { var m = l.trim().split(/[\s,;]+/).map(parseFloat); return m.length >= 2 && isFinite(m[0]) && isFinite(m[1]) ? [m[0], m[1]] : null; })
      .filter(Boolean);
  }
  function initFilter() {
    $('fBase').innerHTML = Object.keys(F_BASE).map(function (k) { return '<option value="' + k + '">' + F_BASE[k].name + '</option>'; }).join('') + '<option value="own">Your own gradation</option>';
    $('fCand').innerHTML = Object.keys(F_CAND).map(function (k) { return '<option value="' + k + '">' + F_CAND[k].name + '</option>'; }).join('') + '<option value="own">Your own gradation</option>';
    $('fBaseTxt').value = gradTxt(F_BASE.clay.g); $('fCandTxt').value = gradTxt(F_CAND.csand.g);
    $('fBase').addEventListener('change', function () { var k = $('fBase').value; if (F_BASE[k]) $('fBaseTxt').value = gradTxt(F_BASE[k].g); drawFilter(); });
    $('fCand').addEventListener('change', function () { var k = $('fCand').value; if (F_CAND[k]) $('fCandTxt').value = gradTxt(F_CAND[k].g); drawFilter(); });
    $('fBaseTxt').addEventListener('input', function () { $('fBase').value = 'own'; drawFilter(); });
    $('fCandTxt').addEventListener('input', function () { $('fCand').value = 'own'; drawFilter(); });
    var sieves = [[0.075, 'No. 200'], [0.425, 'No. 40'], [4.75, 'No. 4'], [19, '3/4 in'], [50.8, '2 in']];
    var sievePlugin = { id: 'sieves', beforeDatasetsDraw: function (chart) {
      var x = chart.scales.x, a = chart.chartArea, ctx = chart.ctx, lastX = -1e9, narrow = a.right - a.left < 500; ctx.save();
      sieves.forEach(function (sv) {
        if (narrow && sv[1] !== 'No. 200' && sv[1] !== 'No. 4') return;
        var X = x.getPixelForValue(sv[0]); if (X < a.left || X > a.right || X - lastX < 40) return; lastX = X;
        ctx.strokeStyle = 'rgba(100,116,139,.35)'; ctx.setLineDash([3, 3]); ctx.beginPath(); ctx.moveTo(X, a.top); ctx.lineTo(X, a.bottom); ctx.stroke(); ctx.setLineDash([]);
        ctx.fillStyle = '#64748b'; ctx.font = '600 10px Inter, sans-serif'; ctx.textAlign = 'center'; ctx.fillText(sv[1], X, a.top + 11);
      }); ctx.restore(); } };
    fil.ch = new Chart($('cGrad').getContext('2d'), { type: 'scatter', data: { datasets: [] }, plugins: [sievePlugin], options: {
      scales: { x: axis('logarithmic', 'Particle size (mm)', 0.001, 100), y: axis('linear', 'Percent passing', 0, 100) },
      plugins: { legend: legend() } } });
    drawFilter();
  }
  function mm(v) { return !isFinite(v) ? '\u2014' : v >= 10 ? v.toFixed(0) + ' mm' : v >= 1 ? v.toFixed(1) + ' mm' : v.toFixed(2) + ' mm'; }
  function drawFilter() {
    var base = parseGrad($('fBaseTxt').value), cand = parseGrad($('fCandTxt').value);
    var d = base.length >= 2 ? S.filterDesign(base) : null;
    if (!d || !isFinite(d.d85)) {
      ['fCat', 'fMax', 'fMin', 'fD60'].forEach(function (id) { $(id).innerHTML = '\u2014'; });
      $('fCatS').textContent = ''; $('fSteps').innerHTML = '<li>Enter at least two sieves for the base soil, covering 85% passing.</li>'; $('fCheck').innerHTML = '';
      fil.ch.data.datasets = []; fil.ch.update(); return;
    }
    var CATN = { 1: 'fine silts and clays', 2: 'sands, silts and clays', 3: 'silty and clayey sands and gravels', 4: 'sands and gravels' };
    $('fCat').textContent = d.cat; $('fCatS').textContent = Math.round(d.A) + '% fines: ' + CATN[d.cat];
    $('fMax').textContent = mm(d.maxD15); $('fMin').textContent = mm(d.minD15);
    $('fD60').textContent = mm(d.minD60).replace(' mm', '') + '\u2013' + mm(d.maxD60);
    var st = [];
    st.push('<b>Regrade on the No. 4 sieve.</b> ' + (d.regraded ? 'The soil has ' + Math.round(100 - d.p4) + '% gravel. Only the part finer than 4.75 mm is used, rescaled to 100%, because it is the finer part of the soil that can wash into a filter.' :
      d.p4 < 99.95 ? d.notes[0] : 'No gravel, so the curve is used as it is.'));
    st.push('<b>Find the category.</b> After regrading, ' + d.A.toFixed(0) + '% passes the No. 200 sieve, which is category ' + d.cat + ' (' + CATN[d.cat] + ').');
    st.push('<b>Hold the soil back.</b> The filter D15 can be at most ' + mm(d.maxD15) + ': ' + d.rule + '. The base soil d85 is ' + mm(d.d85) + '.');
    st.push('<b>Let water through.</b> The filter D15 must be at least ' + mm(d.minD15) + ', the larger of 0.1 mm and one fifth of the largest D15.' +
      (isFinite(d.permRatio) ? ' That makes the finest allowed filter about ' + Math.round(d.permRatio) + ' times coarser than the base soil at D15.' : ''));
    st.push('<b>Set the band.</b> The filter D60 runs from ' + mm(d.minD60) + ' to ' + mm(d.maxD60) + ', so the band is five times wide at D60 and keeps D60/D10 at or below 6.');
    st.push('<b>Keep it clean and placeable.</b> At most 5% fines, which must be nonplastic, a largest particle of 2 in, and a D90 of at most ' + d.maxD90 + ' mm so the sand does not segregate when it is placed.');
    $('fSteps').innerHTML = st.map(function (x) { return '<li>' + x + '</li>'; }).join('');
    /* chart */
    var band = { a: d.coarse.map(function (r) { return { x: r[0], y: r[1] }; }), b: d.fineSide.map(function (r) { return { x: r[0], y: r[1] }; }), color: 'rgba(13,148,136,.16)' };
    var ds = [];
    ds.push(line('Base soil', d.base.map(function (r) { return { x: r[0], y: r[1] }; }), '#7c4a2d', d.regraded ? { borderDash: [5, 4], borderWidth: 1.6 } : { pointRadius: 2.5 }));
    if (d.regraded) ds.push(line('Base soil, regraded', d.reg.map(function (r) { return { x: r[0], y: r[1] }; }), '#7c4a2d', { pointRadius: 2.5 }));
    ds.push(line('Filter band', band.a, '#0d9488', { borderWidth: 1.6 }));
    ds.push(line('_band', band.b, '#0d9488', { borderWidth: 1.6 }));
    var chk = cand.length >= 2 ? S.filterCheck(d, cand) : null;
    if (chk) ds.push(line('Filter material', chk.grad.map(function (r) { return { x: r[0], y: r[1] }; }), '#2257d6', { pointRadius: 2.5 }));
    fil.ch.options.plugins.fillBetween = { a: band.a, b: band.b, color: band.color };
    fil.ch.data.datasets = ds; fil.ch.update();
    if (!chk) { $('fCheck').innerHTML = ''; return; }
    var allOk = chk.rows.every(function (r) { return r.ok; });
    var t = '<table class="read verify" style="margin-top:12px"><tr><th>Check on the filter material</th><th>Value</th><th></th></tr>' +
      chk.rows.map(function (r) {
        var v = r.unit === '%' ? fx(r.v, 1) + '%' : r.unit === '' ? fx(r.v, 1) : mm(r.v);
        return '<tr><td>' + r.name + '</td><td>' + v + '</td><td class="' + (r.ok ? 'ok' : 'no') + '">' + (r.ok ? 'meets' : 'fails') + '</td></tr>';
      }).join('') + '</table>';
    var firstBad = chk.rows.filter(function (r) { return !r.ok; })[0];
    t += '<div class="callout ' + (allOk ? 'blue' : 'bad') + '"><p>' + (allOk ? 'This material meets every criterion here for this base soil.' :
      'This material does not meet the criteria: ' + firstBad.name.charAt(0).toLowerCase() + firstBad.name.slice(1) + ' fails.') + '</p></div>';
    $('fCheck').innerHTML = t;
  }

  /* =====================================================================
     0. Fine to coarse: six soils at one suction
     ===================================================================== */
  var SPEC_KEYS = ['clay', 'clay_loam', 'silt_loam', 'loam', 'sandy_loam', 'sand'];
  var SPEC_COL = ['#1e3a8a', '#2f62d0', '#0891b2', '#0d9488', '#c08a12', '#b45309'];
  var KMIN = -9, KMAX = 2;
  var spec = { soils: [], chT: null, chK: null, playing: false, raf: 0 };
  function initSpectrum() {
    spec.soils = SPEC_KEYS.map(function (k) { return S.preset(k); });
    $('specRow').innerHTML = spec.soils.map(function (s, i) {
      var ticks = ''; for (var e = KMIN + 1; e < KMAX; e++) ticks += '<i style="left:' + ((e - KMIN) / (KMAX - KMIN) * 100) + '%"></i>';
      return '<div class="spec-soil" id="ss' + i + '">' +
        '<div class="nm"><span class="dot" style="background:' + SPEC_COL[i] + '"></span>' + esc(s.name) + '</div>' +
        '<div class="glass"><div class="water" id="sw' + i + '"></div><span class="pct" id="sp' + i + '"></span></div>' +
        '<div class="th" id="st' + i + '"></div>' +
        '<div class="kbar"><div class="fill" id="sb' + i + '" style="background:' + SPEC_COL[i] + '"></div>' + ticks + '</div>' +
        '<div class="kv" id="sk' + i + '"></div><div class="rank" id="sr' + i + '"></div></div>';
    }).join('');
    var X = { min: 0.1, max: 1e3 };
    spec.chT = mkChart('sTheta', { type: 'scatter', data: { datasets: [] }, options: {
      scales: { x: axis('logarithmic', 'Suction |\u03c8| (cm)', X.min, X.max), y: axis('linear', 'Volumetric water content \u03b8', 0, 0.5) },
      plugins: { legend: legend() } } });
    spec.chK = mkChart('sK', { type: 'scatter', data: { datasets: [] }, options: {
      scales: { x: axis('logarithmic', 'Suction |\u03c8| (cm)', X.min, X.max), y: axis('logarithmic', 'Hydraulic conductivity K (cm/h)', 1e-7, 100) },
      plugins: { legend: legend() } } });
    var P = logspace(-1, 3, 200);
    spec.baseT = spec.soils.map(function (s, i) { return line(s.name, P.map(function (p) { return { x: p, y: S.theta(s, -p) }; }), SPEC_COL[i], { borderWidth: 2 }); });
    spec.baseK = spec.soils.map(function (s, i) { return line(s.name, P.map(function (p) { return { x: p, y: Math.max(S.K(s, -p), 1e-12) }; }), SPEC_COL[i], { borderWidth: 2 }); });
    $('specPsi').addEventListener('input', function () { stopSpec(); drawSpectrum(); });
    $('specPlay').addEventListener('click', function () { if (spec.playing) stopSpec(); else playSpec(); });
    drawSpectrum();
  }
  function stopSpec() { spec.playing = false; cancelAnimationFrame(spec.raf); $('specPlay').innerHTML = '\u25b6 Dry them out'; }
  function playSpec() {
    var el = $('specPsi');
    if (+el.value >= 2.99) el.value = -1;
    spec.playing = true; $('specPlay').innerHTML = '\u275a\u275a Pause';
    var last = performance.now();
    (function tick(now) {
      if (!spec.playing) return;
      var v = +el.value + (now - last) / 1000 * 0.45; last = now;   /* about 9 s from 0.1 cm to 1000 cm */
      if (v >= 3) { el.value = 3; drawSpectrum(); stopSpec(); $('specPlay').innerHTML = '\u21ba Again'; return; }
      el.value = v; drawSpectrum();
      spec.raf = requestAnimationFrame(tick);
    })(last);
  }
  function drawSpectrum() {
    var ps = Math.pow(10, +$('specPsi').value);
    var Ks = spec.soils.map(function (s) { return S.K(s, -ps); });
    var order = Ks.map(function (k, i) { return i; }).sort(function (a, b) { return Ks[b] - Ks[a]; });
    spec.soils.forEach(function (s, i) {
      var th = S.theta(s, -ps), sat = th / s.ths, k = Ks[i];
      $('sw' + i).style.height = (sat * 100).toFixed(1) + '%';
      $('sp' + i).textContent = Math.round(sat * 100) + '% full';
      $('st' + i).innerHTML = '\u03b8 = ' + fx(th, 2);
      var w = (Math.log10(Math.max(k, Math.pow(10, KMIN))) - KMIN) / (KMAX - KMIN);
      $('sb' + i).style.width = Math.max(0, Math.min(1, w)) * 100 + '%';
      $('sk' + i).innerHTML = 'K = ' + sci(k, 2) + ' cm/h';
      var r = order.indexOf(i);
      $('sr' + i).textContent = r === 0 ? 'fastest' : r === order.length - 1 ? 'slowest' : '';
      $('sr' + i).className = 'rank' + (r === 0 ? ' top' : r === order.length - 1 ? ' bottom' : '');
    });
    $('specPsiVal').textContent = psiTxt(ps);
    $('specPsiKpa').textContent = sci(ps / CM_PER_KPA, 2) + ' kPa';
    /* the plain-words reading */
    var sand = 5, clay = 0, fast = spec.soils[order[0]].name, slow = spec.soils[order[order.length - 1]].name;
    var rSC = Ks[sand] / Ks[clay], say;
    var satS = S.theta(spec.soils[sand], -ps) / spec.soils[sand].ths, satC = S.theta(spec.soils[clay], -ps) / spec.soils[clay].ths;
    if (rSC >= 1.05) {
      say = 'At ' + psiTxt(ps) + ' of suction the sand still passes water fastest, ' + ratioTxt(rSC) + ' faster than the clay. ' +
        (satS > 0.9 ? 'Every soil is still close to saturated.' : 'But its pores are already ' + Math.round(100 - satS * 100) + '% empty, while the clay is ' + Math.round(satC * 100) + '% full.');
    } else if (rSC > 1 / 1.05) {
      say = 'At ' + psiTxt(ps) + ' the sand and the clay conduct about the same. This is the crossing: a little drier and the sand becomes the slower one.';
    } else {
      say = 'At ' + psiTxt(ps) + ' the order has flipped. The sand is now ' + ratioTxt(1 / rSC) + ' slower than the clay, because ' + Math.round(100 - satS * 100) +
        '% of its pores are empty while the clay is still ' + Math.round(satC * 100) + '% full. Fastest here: ' + fast.toLowerCase() + '. Slowest: ' + slow.toLowerCase() + '.';
    }
    $('specSay').innerHTML = '<p>' + say + '</p>';
    var mk = function (y0, y1) { return line('_read', [{ x: ps, y: y0 }, { x: ps, y: y1 }], FAINT, { borderWidth: 1.2, borderDash: [5, 4] }); };
    var dT = spec.baseT.slice(), dK = spec.baseK.slice();
    spec.soils.forEach(function (s, i) {
      dT.push({ label: '_pt', data: [{ x: ps, y: S.theta(s, -ps) }], pointRadius: 4, backgroundColor: '#fff', borderColor: SPEC_COL[i], borderWidth: 2 });
      if (Ks[i] > 1e-7) dK.push({ label: '_pt', data: [{ x: ps, y: Ks[i] }], pointRadius: 4, backgroundColor: '#fff', borderColor: SPEC_COL[i], borderWidth: 2 });
    });
    dT.push(mk(0, 0.5)); dK.push(mk(1e-7, 100));
    spec.chT.data.datasets = dT; spec.chT.update();
    spec.chK.data.datasets = dK; spec.chK.update();
  }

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
  var bar = { chK: null, chS: null, layers: [{ key: 'silt_loam', thick: 30 }, { key: 'sand', thick: 20 }], sel: 0, auto: true };
  var B_MAX = 5;
  /* what a contact does: barrier (with crossover), impeding, passes, or same soil */
  function contactKind(U, L) {
    if (U.key === L.key) return { kind: 'same' };
    var cr = S.crossover(U, L);
    if (cr && cr.psi > 0.05) return { kind: 'barrier', cr: cr };
    return { kind: S.K(L, -0.01) > S.K(U, -0.01) ? 'passes' : 'impedes' };
  }
  function firstBarrier(layers) {
    for (var i = 0; i < layers.length - 1; i++)
      if (contactKind(S.preset(layers[i].key), S.preset(layers[i + 1].key)).kind === 'barrier') return i;
    return 0;
  }
  function renderBarrierLayers() {
    var L = bar.layers, box = $('bLayers');
    box.innerHTML = L.map(function (ly, i) {
      return '<div class="soil-row"><span class="dot" style="background:' + S.SOILS[ly.key].color + '"></span>' +
        '<select data-i="' + i + '" aria-label="Layer ' + (i + 1) + ' soil">' + soilOptions(ly.key) + '</select>' +
        '<input type="number" data-t="' + i + '" min="1" max="1000" step="1" value="' + ly.thick + '" aria-label="Layer ' + (i + 1) + ' thickness (cm)">' +
        (L.length > 2 ? '<button class="btn icon" data-rm="' + i + '" title="Remove layer" aria-label="Remove layer ' + (i + 1) + '">\u00d7</button>' : '<span></span>') + '</div>';
    }).join('');
    box.querySelectorAll('select').forEach(function (el) {
      el.addEventListener('change', function () { bar.layers[+el.dataset.i].key = el.value; if (bar.auto) bar.sel = firstBarrier(bar.layers); renderBarrierLayers(); drawBarrier(); });
    });
    box.querySelectorAll('input').forEach(function (el) {
      el.addEventListener('input', function () { bar.layers[+el.dataset.t].thick = clampNum(el, 1, 1000, 20); drawBarrier(); });
    });
    box.querySelectorAll('[data-rm]').forEach(function (el) {
      el.addEventListener('click', function () {
        bar.layers.splice(+el.dataset.rm, 1);
        bar.sel = bar.auto ? firstBarrier(bar.layers) : Math.min(bar.sel, bar.layers.length - 2);
        renderBarrierLayers(); drawBarrier();
      });
    });
    $('bAddLayer').disabled = L.length >= B_MAX;
  }
  function renderContacts() {
    var L = bar.layers, h = '';
    for (var i = 0; i < L.length - 1; i++) {
      var U = S.preset(L[i].key), Lo = S.preset(L[i + 1].key), ck = contactKind(U, Lo);
      var what = ck.kind === 'barrier' ? 'capillary barrier, crossover ' + psiTxt(ck.cr.psi)
        : ck.kind === 'impedes' ? 'impeding layer, water can perch' : ck.kind === 'passes' ? 'no barrier, water passes' : 'same soil, no contact effect';
      h += '<button class="contact' + (ck.kind === 'barrier' ? ' isbar' : '') + '" data-c="' + i + '" aria-pressed="' + (i === bar.sel ? 'true' : 'false') + '">' +
        '<b>' + esc(U.name) + ' over ' + esc(Lo.name.toLowerCase()) + '</b><span>' + what + '</span></button>';
    }
    var box = $('bContacts'); box.innerHTML = h;
    box.querySelectorAll('[data-c]').forEach(function (el) {
      el.addEventListener('click', function () { bar.sel = +el.dataset.c; bar.auto = false; drawBarrier(); });
    });
  }
  function initBarrier() {
    bar.chK = mkChart('cBarrierK', { type: 'scatter', data: { datasets: [] }, options: {
      scales: { x: axis('logarithmic', 'Suction |\u03c8| (cm)', 1, 1000), y: axis('logarithmic', 'Hydraulic conductivity K (cm/h)', 1e-7, 100) },
      plugins: { legend: legend(), regions: { list: [] } } } });
    bar.chS = mkChart('cBarrierStore', { type: 'scatter', data: { datasets: [] }, options: {
      scales: { x: axis('linear', 'Volumetric water content \u03b8 of the layer above the contact', 0, 0.5), y: axis('linear', 'Height above the contact (cm)', 0, 30) },
      plugins: { legend: legend(), fillBetween: {} } } });
    $('bAddLayer').addEventListener('click', function () {
      if (bar.layers.length >= B_MAX) return;
      // add a coarser soil under the bottom layer when there is one, else loam on top
      var last = bar.layers[bar.layers.length - 1].key, idx = S.ORDER.indexOf(last);
      var under = { clay: 'sandy_loam', silty_clay: 'sandy_loam', sandy_clay: 'loamy_sand', silty_clay_loam: 'loamy_sand', clay_loam: 'loamy_sand',
        sandy_clay_loam: 'sand', silt: 'sand', silt_loam: 'sand', loam: 'sand', sandy_loam: 'sand', loamy_sand: 'sand' }[last];
      if (under) bar.layers.push({ key: under, thick: 20 });
      else {
        var topKey = bar.layers[0].key;
        bar.layers.unshift({ key: ['loam', 'sandy_loam', 'silt_loam'].filter(function (k) { return k !== topKey; })[0], thick: 15 });
      }
      void idx;
      if (bar.auto) bar.sel = firstBarrier(bar.layers);
      renderBarrierLayers(); drawBarrier();
    });
    ['bPsi0'].forEach(function (id) { $(id).addEventListener('change', drawBarrier); $(id).addEventListener('input', drawBarrier); });
    $('bToRun').addEventListener('click', function () {
      var i = bar.sel, up = S.preset(bar.layers[i].key), top = S.preset(bar.layers[0].key);
      var cr = S.crossover(up, S.preset(bar.layers[i + 1].key));
      var q = cr ? +(Math.min(0.6 * Math.min(up.Ks, top.Ks), Math.max(cr.K * 2, 0.02))).toPrecision(2) : +(0.4 * Math.min(up.Ks, top.Ks)).toPrecision(2);
      showTab('run');
      loadRun({ layers: bar.layers.map(function (l) { return { key: l.key, thick: l.thick }; }), top: 'rain', val: q, psi0: clampNum($('bPsi0'), 1, 1e5, 150), tEnd: 0 });
    });
    renderBarrierLayers();
    drawBarrier();
  }
  function clampNum(el, lo, hi, dflt) { var v = parseFloat(el.value); if (!isFinite(v)) return dflt; return Math.min(hi, Math.max(lo, v)); }
  function drawBarrier() {
    if (bar.sel > bar.layers.length - 2) bar.sel = bar.layers.length - 2;
    renderContacts();
    var U = S.preset(bar.layers[bar.sel].key), L = S.preset(bar.layers[bar.sel + 1].key);
    var D = bar.layers[bar.sel].thick, psi0 = clampNum($('bPsi0'), 1, 1e5, 150);
    var cr = contactKind(U, L).cr || null;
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
      tiles.push(tile('Water held at breakthrough', fx(held * 10, 0) + ' mm', 'in the ' + fx(D, 0) + ' cm of ' + U.name.toLowerCase() + ' above it'));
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
    $('addRunLayer').disabled = layers.length >= 5;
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
      $('rExample').value = ex || 'own';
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
    run.cross = null; run.w = 0;
    for (var w = 0; w < layers.length - 1; w++) {   // watch the first contact that is a capillary barrier
      var cr = S.crossover(layers[w].soil, layers[w + 1].soil);
      if (cr && cr.psi > 0.05) { run.cross = cr; run.w = w; break; }
    }
    run.hist = { t: [], qin: [], qout: [], qc: [], psic: [] };
    run.ghosts = []; run.nextGhost = c.tEnd / 8; run.events = {};
    run.psiC0 = layers.length > 1 ? -run.col.h[run.col.contacts[run.w].node] : 0;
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
      var n = col.contacts[run.w].node;
      H.qc.push(Math.max(col.fluxBelow(n), 0)); H.psic.push(Math.max(-col.h[n], 0.5));
    }
  }
  function detect() {
    var col = run.col, E = run.events, t = col.t, c = run.cfg;
    var qRef = c.top === 'rain' ? c.val : Math.max(col.qIn, 1e-9);
    if (col.ponded && !E.pond) E.pond = { t: t };
    if (col.contacts.length) {
      var n = col.contacts[run.w].node, psiC = -col.h[n];
      if (!E.front && psiC < 0.8 * run.psiC0) E.front = { t: t };
      var qc = col.fluxBelow(n);
      if (run.cross && !E.bt && qc >= 0.1 * qRef && t > 1e-3) E.bt = { t: t, psi: psiC };
      if (run.cross && !E.half && qc >= 0.5 * qRef && t > 1e-3) E.half = { t: t, psi: psiC };
      if (col.h[n] >= 0 && !E.perch && run.cross === null) E.perch = { t: t };
    }
    if (!E.out && col.qOut >= 0.1 * qRef && t > 1e-3) E.out = { t: t };
    if (E.out && !E.steady && Math.abs(col.qOut - col.qIn) < 0.01 * Math.max(col.qIn, 1e-9))
      E.steady = { t: t, psi: col.contacts.length ? -col.h[col.contacts[run.w].node] : null };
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
      ds.push(line(col.contacts.length > 1 ? 'Through the watched contact' : 'Through the contact', P(H.qc), SLOT[1], { borderWidth: 1.8 }));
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
      ? 'Rates on the left axis. The dashed grey line is the suction at the ' + (col.contacts.length > 1 ? (run.cross ? 'first capillary barrier contact, ' : 'first contact, ') + col.layers[run.w].soil.name.toLowerCase() + ' over ' + col.layers[run.w + 1].soil.name.toLowerCase() : 'contact') + ' (right axis)' + (run.cross ? '; the dotted line is the crossover suction, ' + psiTxt(run.cross.psi) + '.' : '.')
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
    if (E.front) li.push(['Wetting front reaches the ' + (col.contacts.length > 1 ? names[run.w] + ' / ' + names[run.w + 1] + ' ' : '') + 'contact', E.front.t]);
    if (E.bt) li.push(['A little water starts entering the ' + names[run.w + 1] + ' (contact suction ' + psiTxt(E.bt.psi) + ')', E.bt.t]);
    if (E.half) li.push(['Half the ' + (c.top === 'rain' ? 'rain' : 'inflow') + ' is passing into the ' + names[run.w + 1] + ' (contact suction ' + psiTxt(E.half.psi) + (run.cross ? '; crossover ' + psiTxt(run.cross.psi) : '') + ')', E.half.t]);
    if (E.perch) li.push(['Water perches: the contact saturates', E.perch.t]);
    if (E.pond) li.push(['Rain outpaces the surface; ponding and runoff begin', E.pond.t]);
    if (E.out) li.push(['Outflow at the base begins', E.out.t]);
    if (E.steady) {
      var sTxt = 'Outflow matches inflow (steady state)';
      if (E.steady.psi !== null && E.steady.psi > 0.05 && run.cross)
        sTxt += '; the contact settles at ' + psiTxt(E.steady.psi) + ', where the ' + names[run.w + 1] + ' carries the full ' + (c.top === 'rain' ? 'rain rate' : 'flow');
      li.push([sTxt, E.steady.t]);
    }
    li.sort(function (a, b) { return a[1] - b[1]; });
    $('runEvents').innerHTML = li.length
      ? li.map(function (x) { return '<li class="done"><b>' + fx(x[1], 1) + ' h</b> &nbsp;' + x[0] + '</li>'; }).join('')
      : '<li>' + (col.t > 0 ? 'Nothing has reached the watched contact or the base yet.' : 'Press Run to start. Milestones appear here as they happen.') + '</li>';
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


  /* =====================================================================
     6. Mine waste cover: a capillary barrier that keeps the fine layer wet
     ===================================================================== */
  var OX = { Da: 1.8e-5, Dw: 2.5e-9, H: 0.03, C0: 8.7, YR: 3.156e7 };
  function oxDe(s, thw) {   // m2/s, Millington-Quirk form (Aachib et al. 2004)
    var n = s.ths, tha = Math.max(n - thw, 0);
    return (OX.Da * Math.pow(tha, 3.3) + OX.H * OX.Dw * Math.pow(Math.max(thw, 0), 3.3)) / (n * n);
  }
  var oxy = { chS: null, chD: null, timer: 0 };
  function initOxygen() {
    $('oFine').innerHTML = soilOptions('silty_clay_loam');
    $('oCoarse').innerHTML = soilOptions('sand');
    oxy.chS = mkChart('cOxSr', { type: 'scatter', data: { datasets: [] }, options: {
      scales: { x: axis('linear', 'Degree of saturation of the fine layer (%)', 50, 100), y: axis('linear', 'Depth in the fine layer (cm)', 0, 60, { reverse: true }) },
      plugins: { legend: legend() } } });
    oxy.chD = mkChart('cOxDe', { type: 'scatter', data: { datasets: [] }, options: {
      scales: { x: axis('linear', 'Degree of saturation (%)', 0, 100), y: axis('logarithmic', 'Oxygen diffusion coefficient (m\u00b2/s)', 1e-11, 1e-5) },
      plugins: { legend: legend() } } });
    ['oFine', 'oThick', 'oCoarse', 'oDays'].forEach(function (id) { $(id).addEventListener('change', drawOxygenSoon); });
    drawOxygen();
  }
  function drawOxygenSoon() {
    clearTimeout(oxy.timer);
    $('oSay').innerHTML = '<p class="hint">Draining the cover\u2026</p>';
    oxy.timer = setTimeout(drawOxygen, 30);
  }
  function drainCover(layers, D, days) {
    var tEnd = days * 24;
    var col = new S.Column({ layers: layers, dz: Math.max(0.5, D / 80), dtMax: Math.max(2, tEnd / 400), bottom: 'free', psi0: 1, top: { type: 'flux', value: 0 } });
    col.advance(tEnd);
    var s = layers[0].soil, pts = [], sumR = 0, len = 0, sumSr = 0, minSr = 1;
    for (var e = 0; e < col.N; e++) {
      var zm = 0.5 * (col.z[e] + col.z[e + 1]); if (zm > D) break;
      var th = s.thr + (s.ths - s.thr) * 0.5 * (S.Se(s, col.h[e]) + S.Se(s, col.h[e + 1]));
      var Sr = th / s.ths, dz = col.z[e + 1] - col.z[e];
      pts.push({ x: Sr * 100, y: zm });
      sumR += dz / oxDe(s, th); len += dz; sumSr += Sr * dz; minSr = Math.min(minSr, Sr);
    }
    var De = len / sumR;
    return { pts: pts, De: De, flux: De * OX.C0 / (D / 100) * OX.YR, avg: sumSr / len, min: minSr };
  }
  function drawOxygen() {
    var F = S.preset($('oFine').value), C = S.preset($('oCoarse').value);
    var D = clampNum($('oThick'), 10, 300, 60), days = clampNum($('oDays'), 1, 365, 30);
    var w = drainCover([{ soil: F, thick: D }, { soil: C, thick: 30 }], D, days);
    var o = drainCover([{ soil: F, thick: D + 30 }], D, days);
    var ratio = o.flux / w.flux;
    $('oTiles').innerHTML = [
      tile('Saturation with the ' + esc(C.name.toLowerCase()) + ' under it', fx(w.avg * 100, 0) + '%', 'lowest ' + fx(w.min * 100, 0) + '%', true),
      tile('Without it', fx(o.avg * 100, 0) + '%', 'lowest ' + fx(o.min * 100, 0) + '%'),
      tile('Oxygen through the cover', sci(w.flux, 2) + ' mol/m\u00b2/yr', 'with the coarse layer', true),
      tile('Without it', sci(o.flux, 2) + ' mol/m\u00b2/yr', ratio > 1.05 ? ratioTxt(ratio) + ' more' : 'about the same')
    ].join('');
    var say;
    if (F.key === C.key || !(ratio > 1.05)) say = '<div class="callout bad"><p>The layer under the fine soil does not hold its water back, so the cover drains as if it were not there. A capillary barrier needs a coarser soil underneath.</p></div>';
    else {
      say = '<div class="callout blue"><p>After ' + fx(days, 0) + ' days without rain, the ' + esc(C.name.toLowerCase()) + ' keeps the ' + esc(F.name.toLowerCase()) + ' at ' + fx(w.min * 100, 0) + ' to ' + fx(Math.max.apply(null, w.pts.map(function (p) { return p.x; })), 0) +
        '% saturation, wettest at the contact. Without it the same layer drains to ' + fx(o.avg * 100, 0) + '% on average, and ' + ratioTxt(ratio) + ' more oxygen gets through.</p></div>';
      if (w.min < 0.85) say += '<div class="callout"><p>Part of the layer falls below about 85% saturation, where air-filled pores start to connect and oxygen moves quickly. A finer soil holds more water at the same suction.</p></div>';
    }
    $('oSay').innerHTML = say;
    var lo = Math.max(0, Math.floor(Math.min(w.min, o.min) * 10 - 0.5) * 10);
    oxy.chS.data.datasets = [
      line('With the ' + C.name.toLowerCase() + ' under it', w.pts, SLOT[0], { borderWidth: 2.8 }),
      line('Without it', o.pts, SLOT[1], { borderWidth: 2.2, borderDash: [6, 4] }),
      line('_85', [{ x: 85, y: 0 }, { x: 85, y: D }], INK, { borderWidth: 1, borderDash: [2, 3] })
    ];
    oxy.chS.options.scales.x.min = Math.min(lo, 80); oxy.chS.options.scales.y.max = D;
    oxy.chS.update();
    var curve = [];
    for (var i = 0; i <= 200; i++) { var sr = i / 200; curve.push({ x: sr * 100, y: oxDe(F, sr * F.ths) }); }
    oxy.chD.data.datasets = [
      line(F.name, curve, SLOT[2], { borderWidth: 2.4 }),
      { label: 'With the coarse layer', data: [{ x: w.avg * 100, y: oxDe(F, w.avg * F.ths) }], pointRadius: 6, backgroundColor: '#fff', borderColor: SLOT[0], borderWidth: 2.4 },
      { label: 'Without it', data: [{ x: o.avg * 100, y: oxDe(F, o.avg * F.ths) }], pointRadius: 6, backgroundColor: '#fff', borderColor: SLOT[1], borderWidth: 2.4 },
      line('_85', [{ x: 85, y: 1e-11 }, { x: 85, y: 1e-5 }], INK, { borderWidth: 1, borderDash: [2, 3] })
    ];
    oxy.chD.update();
  }

  /* =====================================================================
     7. Capillary break: steady upward flow from a water table (Gardner 1958)
     ===================================================================== */
  var BRK = { psiTop: 1e5, N: 1600 };
  /* layers from the water table up; height needed to reach psiTop carrying upward flux q (cm/h).
     With keep, also returns the theta profile. */
  function riseHeight(layers, q, keep) {
    var a = -3, b = Math.log10(BRK.psiTop), N = BRK.N, z = 0, li = 0, base = 0, pp = 0, pf = 0, prof = keep ? [] : null;
    for (var i = 0; i <= N; i++) {
      var p = Math.pow(10, a + (b - a) * i / N), s = layers[li].soil;
      var f = 1 / (1 + q / Math.max(S.K(s, -p), 1e-300));
      z += i === 0 ? p * f : 0.5 * (f + pf) * (p - pp);
      while (li < layers.length - 1 && z >= base + layers[li].thick) { base += layers[li].thick; li++; }
      pp = p; pf = 1 / (1 + q / Math.max(S.K(layers[li].soil, -p), 1e-300));
      if (keep) prof.push({ z: z, li: li, p: p });
    }
    return keep ? { z: z, prof: prof } : z;
  }
  function maxRise(layers) {
    var tot = 0; layers.forEach(function (l) { tot += l.thick; });
    var lo = -16, hi = 3;
    if (riseHeight(layers, Math.pow(10, lo)) < tot) return 0;
    for (var k = 0; k < 56; k++) { var m = 0.5 * (lo + hi); if (riseHeight(layers, Math.pow(10, m)) > tot) lo = m; else hi = m; }
    return Math.pow(10, lo);
  }
  var brk = { chP: null, chD: null, timer: 0 };
  function initBreak() {
    $('kSub').innerHTML = soilOptions('silt_loam');
    $('kBreak').innerHTML = soilOptions('sand');
    brk.chP = mkChart('cBrkProf', { type: 'scatter', data: { datasets: [] }, options: {
      scales: { x: axis('linear', 'Volumetric water content \u03b8', 0, 0.5), y: axis('linear', 'Height above the water table (cm)', 0, 100) },
      plugins: { legend: legend(), bands: { list: [] } } } });
    brk.chD = mkChart('cBrkDepth', { type: 'scatter', data: { datasets: [] }, options: {
      scales: { x: axis('linear', 'Depth from the slab to the water table (cm)', 0, 300), y: axis('logarithmic', 'Water rising to the slab (mm/day)', 1e-6, 10) },
      plugins: { legend: legend() } } });
    ['kSub', 'kDepth', 'kBreak', 'kThick'].forEach(function (id) { $(id).addEventListener('change', drawBreakSoon); });
    drawBreak();
  }
  function drawBreakSoon() { clearTimeout(brk.timer); brk.timer = setTimeout(drawBreak, 30); }
  function drawBreak() {
    var U = S.preset($('kSub').value), Bk = S.preset($('kBreak').value);
    var Dw = clampNum($('kDepth'), 20, 500, 100), T = Math.min(clampNum($('kThick'), 1, 100, 15), Dw - 5);
    var noB = [{ soil: U, thick: Dw }], wB = [{ soil: U, thick: Dw - T }, { soil: Bk, thick: T }];
    var q0 = maxRise(noB), q1 = maxRise(wB), MMD = 240;   // cm/h -> mm/day
    var red = q1 > 0 ? q0 / q1 : Infinity;
    $('kTiles').innerHTML = [
      tile('Water rising, no break', sci(q0 * MMD, 2) + ' mm/day', fx(q0 * 87660, 0) + ' L/m\u00b2 a year'),
      tile('With the break layer', sci(q1 * MMD, 2) + ' mm/day', sci(q1 * 87660, 2) + ' L/m\u00b2 a year', true),
      tile('Cut by', red > 1.05 ? ratioTxt(red) : 'nothing', fx(T, 0) + ' cm of ' + Bk.name.toLowerCase())
    ].join('');
    var say;
    if (!(red > 1.05)) say = '<div class="callout bad"><p>This layer conducts as well as the subgrade when both are drying, so it does not break the capillary rise. A capillary break needs a coarser soil than the subgrade.</p></div>';
    else if (red < 10) say = '<div class="callout"><p>' + fx(T, 0) + ' cm of ' + esc(Bk.name.toLowerCase()) + ' cuts the rising water only ' + ratioTxt(red) + '. It is not much coarser than the ' + esc(U.name.toLowerCase()) + ', so its pores do not empty before the suction reaches it. Clean sand or gravel works far better.</p></div>';
    else say = '<div class="callout blue"><p>Without a break, the ' + esc(U.name.toLowerCase()) + ' can lift about ' + sci(q0 * MMD, 2) + ' mm of water a day to the slab from a water table ' + fx(Dw, 0) + ' cm down. ' +
      fx(T, 0) + ' cm of ' + esc(Bk.name.toLowerCase()) + ' cuts that ' + ratioTxt(red) + ', because the suction that reaches it has already emptied its large pores.</p></div>';
    $('kSay').innerHTML = say;
    // profiles
    function prof(layers, q) {
      var r = riseHeight(layers, q, true), out = [];
      r.prof.forEach(function (pt) { if (pt.z <= Dw + 1e-6) out.push({ x: S.theta(layers[pt.li].soil, -pt.p), y: Math.min(pt.z, Dw) }); });
      return out;
    }
    brk.chP.data.datasets = [
      line('With the break layer', prof(wB, q1), SLOT[0], { borderWidth: 2.8 }),
      line('No break', prof(noB, q0), SLOT[1], { borderWidth: 2.2, borderDash: [6, 4] })
    ];
    brk.chP.options.scales.y.max = Dw;
    brk.chP.options.scales.x.max = Math.ceil((Math.max(U.ths, Bk.ths) + 0.03) * 20) / 20;
    brk.chP.options.plugins.bands.list = [{ y0: Dw - T, y1: Dw, color: hexA(S.SOILS[Bk.key].color, 0.16), label: 'Break layer' }];
    brk.chP.update();
    var dd = [], a0 = [], a1 = [], dmax = Math.max(300, Math.ceil(Dw / 50) * 50);
    for (var d = 20; d <= dmax; d += dmax / 20) dd.push(d);
    dd.forEach(function (d) {
      var t = Math.min(T, d - 5);
      a0.push({ x: d, y: Math.max(maxRise([{ soil: U, thick: d }]) * MMD, 1e-12) });
      a1.push({ x: d, y: Math.max(maxRise([{ soil: U, thick: d - t }, { soil: Bk, thick: t }]) * MMD, 1e-12) });
    });
    var ymin = Math.pow(10, Math.floor(Math.log10(Math.max(Math.min.apply(null, a1.map(function (p) { return p.y; })), 1e-12))));
    brk.chD.data.datasets = [
      line('With the break layer', a1, SLOT[0], { borderWidth: 2.6 }),
      line('No break', a0, SLOT[1], { borderWidth: 2.2, borderDash: [6, 4] }),
      { label: '_now', data: [{ x: Dw, y: Math.max(q1 * MMD, 1e-12) }, { x: Dw, y: Math.max(q0 * MMD, 1e-12) }], pointRadius: 5, backgroundColor: '#fff', borderColor: INK, borderWidth: 2, showLine: false }
    ];
    brk.chD.options.scales.x.max = dmax;
    brk.chD.options.scales.y.min = ymin;
    brk.chD.options.scales.y.max = Math.pow(10, Math.ceil(Math.log10(Math.max.apply(null, a0.map(function (p) { return p.y; })) * 1.01)));
    brk.chD.update();
  }

  /* =====================================================================
     Overview mind map (radial, zoomable), drawn after the CSSM mind map
     ===================================================================== */
  var MM = {
    id: 'root', label: 'Fine soil\nagainst\ncoarse soil', color: '#0f2744',
    head: 'The same contact, two opposite jobs',
    text: 'While the ground is unsaturated, the coarse soil\u2019s large pores are empty and it conducts less than the fine soil, so the contact holds water back: a capillary barrier. Once seepage saturates the contact, the coarse soil conducts far more and water passes, while its small pores still stop the fine particles: a filter. Pick a branch or a keyword to see where each job is used.',
    children: [
      { id: 'basics', label: 'Start here', color: '#6d4fb0', head: 'How each soil holds and passes water',
        text: 'Three views build the idea before the applications: how soils from clay to sand hold and pass water as they dry, their full curves, and a layered column under rain.',
        children: [
          { id: 'l_spec', label: 'Fine to coarse', view: 'spectrum', text: 'Six soils from clay to sand dried side by side. Wet sand conducts about 135 times more than clay, but it drops below every finer soil between about 10 and 20 cm of suction.' },
          { id: 'l_curv', label: 'Compare soils', view: 'curves', text: 'The full water retention and conductivity curves for any soils you pick, from the twelve Carsel and Parrish textures or your own van Genuchten parameters.' },
          { id: 'l_run', label: 'Infiltration run', view: 'run', text: 'Rain on a layered column, solved with Richards\u2019 equation. Watch one contact switch from holding water to passing it as the fine layer wets.' }
        ] },
      { id: 'sat', label: 'Saturated', color: '#b7791f', head: 'The contact passes water',
        text: 'The coarse soil conducts far more, and its small pores still stop the soil. Water leaves the fine soil freely, but the particles stay behind. This is the filter.', view: 'filter',
        children: [
          { id: 'l_dam', label: 'Dam and tailings\ndam filters', view: 'filter', text: 'A sand filter downstream of an embankment core lets seepage out without carrying the core with it, which stops internal erosion and piping.' },
          { id: 'l_lea', label: 'Leachate drains\nover liners', text: 'Gravel over a landfill liner carries leachate to the collection pipes. A filter layer or a geotextile above it keeps fines from the waste out of the gravel.' },
          { id: 'l_well', label: 'Well gravel packs', text: 'Graded sand or gravel around a well screen lets water into the well freely and keeps the aquifer sand out.' },
          { id: 'l_geo', label: 'Geotextile filters', text: 'A fabric that does a filter\u2019s job under riprap, around drains and behind walls. It is sized on its opening size against the soil, with the same hold-back and let-through logic.' }
        ] },
      { id: 'both', label: 'Both', color: '#0d8a7f', head: 'As the ground wets and dries',
        text: 'The same contact holds water while the ground is dry and passes it once rain brings the contact close to saturation, so the behaviour changes during a storm.', view: 'run',
        children: [
          { id: 'l_slope', label: 'Slopes in\nlayered soil', view: 'run', text: 'Rain held above a contact wets the fine layer and lowers its suction. If water perches there, pore pressure builds and a shallow slope can slide.' },
          { id: 'l_tail', label: 'Layered tailings\nbeaches', view: 'run', text: 'Deposition sorts tailings into fine and coarse lenses. Their contacts hold perched water, slow drainage and keep parts of a beach wetter than a uniform deposit would be.' },
          { id: 'l_heap', label: 'Heap leach pads', text: 'Leach solution can hang up where fine ore lies over coarse and leave dry zones, yet the pad still has to drain freely through its overliner to the liner.' }
        ] },
      { id: 'unsat', label: 'Unsaturated', color: '#2457c5', head: 'The contact holds water',
        text: 'Empty large pores make the coarse soil the poorer conductor, so water stays in the fine layer until the contact is nearly wet. This is the capillary barrier.', view: 'barrier',
        children: [
          { id: 'l_cov', label: 'Landfill and\ntailings covers', view: 'barrier', text: 'A store-and-release cover holds rain in a fine layer over a coarse one, then gives it back to evaporation and plants before it breaks through. The fine layer\u2019s storage at breakthrough sets how much rain it can take.' },
          { id: 'l_oxy', label: 'Oxygen barrier\non mine waste', view: 'oxygen', text: 'A fine layer kept close to saturation by the sand beneath it slows oxygen on its way to the sulfides, which limits acid mine drainage.' },
          { id: 'l_brk', label: 'Capillary breaks', view: 'break', text: 'Clean sand or gravel under a floor slab or a pavement stops water rising from the water table. That keeps floors dry and starves the ice lenses that cause frost heave.' },
          { id: 'l_golf', label: 'Golf greens and\nsports turf', text: 'Root-zone sand over gravel holds a perched layer of water at its base, so the turf has water while the surface drains. The gravel takes water only once the sand above it is close to saturated.' }
        ] }
    ]
  };
  var VIEWNUM = { spectrum: 1, curves: 2, barrier: 3, run: 4, filter: 5, oxygen: 6, break: 7 };
  var VIEWNAME = { spectrum: 'Fine to coarse', curves: 'Compare soils', barrier: 'Capillary barrier', run: 'Infiltration run', filter: 'Filter design', oxygen: 'Mine waste cover', break: 'Capillary break' };
  var mmap = { svg: null, g: null, view: { x: 0, y: 0, k: 1 }, sel: 'root', fold: {}, byId: {} };
  function svgEl(tag, attrs, parent) {
    var e = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (var k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  }
  function polar(r, a) { return { x: r * Math.cos(a), y: r * Math.sin(a) }; }
  function initMap() {
    var svg = $('mmSvg'); if (!svg) return;
    mmap.svg = svg;
    (function idx(n, p) { n._p = p; mmap.byId[n.id] = n; (n.children || []).forEach(function (c) { idx(c, n); }); })(MM, null);
    mmap.g = svgEl('g', {}, svg);
    drawMap(); sizeMap(); fitMap(); renderMapPanel();
    window.addEventListener('resize', function () { sizeMap(); fitMap(); });
    $('mmIn').addEventListener('click', function () { zoomAt(1.3); });
    $('mmOut').addEventListener('click', function () { zoomAt(1 / 1.3); });
    $('mmFit').addEventListener('click', fitMap);
    var drag = null, pts = {}, pinch = null;
    function two() { var k = Object.keys(pts); return k.length === 2 ? [pts[k[0]], pts[k[1]]] : null; }
    svg.addEventListener('pointerdown', function (e) {
      pts[e.pointerId] = { x: e.clientX, y: e.clientY };
      var p = two();
      if (p) { drag = null; pinch = { d: Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y) }; return; }
      drag = { x: e.clientX, y: e.clientY, vx: mmap.view.x, vy: mmap.view.y, id: e.pointerId, moved: false };
    });
    svg.addEventListener('pointermove', function (e) {
      if (pts[e.pointerId]) pts[e.pointerId] = { x: e.clientX, y: e.clientY };
      var p = two();
      if (pinch && p) {
        var d = Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y), r = svg.getBoundingClientRect();
        zoomAt(d / pinch.d, (p[0].x + p[1].x) / 2 - r.left, (p[0].y + p[1].y) / 2 - r.top); pinch.d = d;
        mmap.justDragged = true; return;
      }
      if (!drag || e.pointerId !== drag.id) return;
      var dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (!drag.moved && Math.abs(dx) + Math.abs(dy) > 4) { drag.moved = true; svg.setPointerCapture(e.pointerId); svg.classList.add('drag'); }
      if (drag.moved) { mmap.view.x = drag.vx + dx; mmap.view.y = drag.vy + dy; applyView(); }
    });
    function end(e) { delete pts[e.pointerId]; if (pinch) { pinch = null; setTimeout(function () { mmap.justDragged = false; }, 0); drag = null; return; } if (drag && drag.moved) { mmap.justDragged = true; setTimeout(function () { mmap.justDragged = false; }, 0); } drag = null; svg.classList.remove('drag'); }
    svg.addEventListener('pointerup', end); svg.addEventListener('pointercancel', end);
    svg.addEventListener('wheel', function (e) {
      e.preventDefault();
      var r = svg.getBoundingClientRect();
      zoomAt(Math.exp(-e.deltaY * 0.0015), e.clientX - r.left, e.clientY - r.top);
    }, { passive: false });
  }
  function sizeMap() {
    var r = mmap.svg.getBoundingClientRect();
    mmap.W = Math.max(r.width, 200); mmap.H = Math.max(r.height, 200);
    mmap.svg.setAttribute('viewBox', '0 0 ' + mmap.W + ' ' + mmap.H);
  }
  function applyView() { mmap.g.setAttribute('transform', 'translate(' + mmap.view.x + ',' + mmap.view.y + ') scale(' + mmap.view.k + ')'); }
  function zoomAt(f, px, py) {
    if (px === undefined) { px = mmap.W / 2; py = mmap.H / 2; }
    var k = Math.min(4, Math.max(0.3, mmap.view.k * f)); f = k / mmap.view.k;
    mmap.view.x = px - (px - mmap.view.x) * f; mmap.view.y = py - (py - mmap.view.y) * f; mmap.view.k = k; applyView();
  }
  function fitMap() {
    mmap.view = { x: 0, y: 0, k: 1 }; applyView();
    var b = mmap.g.getBBox(), px = 14, top = 12, bot = mmap.W > 560 ? 34 : 12;
    var k = Math.min((mmap.W - 2 * px) / b.width, (mmap.H - top - bot) / b.height, 1.6);
    mmap.view.k = k; mmap.view.x = mmap.W / 2 - (b.x + b.width / 2) * k; mmap.view.y = top + (mmap.H - top - bot) / 2 - (b.y + b.height / 2) * k; applyView();
  }
  function leafCount(n) { return mmap.fold[n.id] ? 1 : (n.children || []).length || 1; }
  function drawMap() {
    var g = mmap.g; while (g.firstChild) g.removeChild(g.firstChild);
    var R1 = 150, R2 = 300, R0 = 50;
    var br = MM.children, tot = 0;
    br.forEach(function (b) { tot += leafCount(b) + 0.9; });
    var a = -Math.PI / 2 - (leafCount(br[0]) + 0.9) / tot * Math.PI;   // centre the first branch at the top
    var layers = { terr: svgEl('g', {}, g), lines: svgEl('g', {}, g), nodes: svgEl('g', {}, g) };
    br.forEach(function (b) {
      var w = (leafCount(b) + 0.9) / tot * 2 * Math.PI, a0 = a, a1 = a + w, am = a + w / 2; a = a1;
      // territory
      var gap = 0.025, p1 = polar(R0 + 30, a0 + gap), p2 = polar(R2 + 40, a0 + gap), p3 = polar(R2 + 40, a1 - gap), p4 = polar(R0 + 30, a1 - gap), big = (w - 2 * gap) > Math.PI ? 1 : 0;
      svgEl('path', { d: 'M' + p1.x + ',' + p1.y + 'L' + p2.x + ',' + p2.y + 'A' + (R2 + 40) + ',' + (R2 + 40) + ' 0 ' + big + ' 1 ' + p3.x + ',' + p3.y + 'L' + p4.x + ',' + p4.y + 'A' + (R0 + 30) + ',' + (R0 + 30) + ' 0 ' + big + ' 0 ' + p1.x + ',' + p1.y + 'Z',
        fill: b.color, 'fill-opacity': mmap.sel === b.id || (mmap.byId[mmap.sel] && mmap.byId[mmap.sel]._p === b) ? 0.12 : 0.06 }, layers.terr);
      var B = polar(R1, am);
      var c1 = polar(R0 + 40, am - 0.35), c2 = polar(R1 - 55, am);
      var s0 = polar(R0 - 4, am - 0.2);
      svgEl('path', { d: 'M' + s0.x + ',' + s0.y + 'C' + c1.x + ',' + c1.y + ' ' + c2.x + ',' + c2.y + ' ' + B.x + ',' + B.y, stroke: b.color, 'stroke-width': 8, fill: 'none', 'stroke-linecap': 'round', opacity: 0.9 }, layers.lines);
      if (!mmap.fold[b.id]) {
        var kids = b.children, n = kids.length;
        kids.forEach(function (c, i) {
          var al = a0 + w * (i + 1.45) / (n + 0.9), L = polar(R2, al);
          var d1 = polar(R1 + 70, am), d2 = polar(R2 - 80, al);
          svgEl('path', { d: 'M' + B.x + ',' + B.y + 'C' + d1.x + ',' + d1.y + ' ' + d2.x + ',' + d2.y + ' ' + L.x + ',' + L.y, stroke: b.color, 'stroke-width': 2.6, fill: 'none', 'stroke-linecap': 'round', opacity: 0.8 }, layers.lines);
          drawLeaf(layers.nodes, c, b, L, al);
        });
      }
      drawBranch(layers.nodes, b, B);
    });
    // root
    var gr = svgEl('g', { class: 'mm-hit', tabindex: 0, role: 'button', 'aria-label': 'Fine soil against coarse soil' }, layers.nodes);
    svgEl('circle', { r: R0, fill: MM.color, stroke: mmap.sel === 'root' ? '#f8b84e' : '#fff', 'stroke-width': mmap.sel === 'root' ? 4 : 3 }, gr);
    textLines(gr, MM.label.split('\n'), 0, -2, { fill: '#fff', 'font-size': 12.5, 'font-weight': 700, 'text-anchor': 'middle' }, 14);
    hook(gr, function () { selectNode('root'); });
  }
  function textLines(parent, lines, x, y, attrs, lh) {
    var t = svgEl('text', Object.assign({ x: x, y: y - (lines.length - 1) * lh / 2 + 4 }, attrs), parent);
    lines.forEach(function (ln, i) { var s = svgEl('tspan', { x: x, dy: i ? lh : 0 }, t); s.textContent = ln; });
    return t;
  }
  function drawBranch(parent, b, P) {
    var gb = svgEl('g', { class: 'mm-hit', tabindex: 0, role: 'button', 'aria-label': b.label + ': ' + b.head + (mmap.fold[b.id] ? ', folded' : '') }, parent);
    var w = b.label.length * 8 + 26, sel = mmap.sel === b.id;
    svgEl('rect', { x: P.x - w / 2, y: P.y - 14, width: w, height: 28, rx: 14, fill: b.color, stroke: sel ? '#f8b84e' : '#fff', 'stroke-width': sel ? 3.5 : 2 }, gb);
    var t = svgEl('text', { x: P.x, y: P.y + 4.5, 'text-anchor': 'middle', fill: '#fff', 'font-size': 12.5, 'font-weight': 700 }, gb);
    t.textContent = b.label + (mmap.fold[b.id] ? ' +' : '');
    var sub = svgEl('text', { x: P.x, y: P.y + 30, 'text-anchor': 'middle', class: 'mm-sub', 'font-size': 10.5 }, gb);
    sub.textContent = b.head;
    hook(gb, function () {
      if (mmap.sel === b.id) mmap.fold[b.id] = !mmap.fold[b.id];
      selectNode(b.id);
    });
  }
  function drawLeaf(parent, c, b, P, a) {
    var gl = svgEl('g', { class: 'mm-hit', tabindex: 0, role: 'button', 'aria-label': c.label.replace(/\n/g, ' ') + (c.view ? ', view ' + VIEWNUM[c.view] : '') }, parent);
    var sel = mmap.sel === c.id, right = Math.cos(a) >= -0.05;
    if (c.view) {
      svgEl('circle', { cx: P.x, cy: P.y, r: 10, fill: b.color, stroke: sel ? '#f8b84e' : '#fff', 'stroke-width': sel ? 3 : 2 }, gl);
      var n = svgEl('text', { x: P.x, y: P.y + 4, 'text-anchor': 'middle', fill: '#fff', 'font-size': 11, 'font-weight': 700 }, gl); n.textContent = VIEWNUM[c.view];
    } else svgEl('circle', { cx: P.x, cy: P.y, r: 5.5, fill: '#fff', stroke: b.color, 'stroke-width': sel ? 3.5 : 2.2 }, gl);
    var off = c.view ? 15 : 11, cosA = Math.cos(a), sinA = Math.sin(a);
    var vertical = Math.abs(cosA) < 0.35;
    var tx = vertical ? P.x : P.x + (right ? off : -off), ty = vertical ? P.y + (sinA > 0 ? 24 : -22) : P.y;
    var t = textLines(gl, c.label.split('\n'), tx, ty, { class: 'mm-leaf' + (sel ? ' sel' : ''), 'font-size': 12, 'font-weight': 600, 'text-anchor': vertical ? 'middle' : (right ? 'start' : 'end') }, 14);
    void t;
    hook(gl, function () { selectNode(c.id); });
  }
  function hook(el, fn) {
    el.addEventListener('click', function () { if (!mmap.justDragged) fn(); });
    el.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fn(); } });
  }
  function selectNode(id) {
    mmap.sel = id;
    var keep = mmap.view; drawMap(); mmap.view = keep; applyView();
    renderMapPanel();
  }
  function renderMapPanel() {
    var n = mmap.byId[mmap.sel], b = n._p && n._p.id !== 'root' ? n._p : (n.id === 'root' ? null : n);
    var color = b ? b.color : MM.color;
    var h = '<div class="mm-crumb">' + (n.id === 'root' ? 'Overview' : (n._p.id === 'root' ? 'Branch' : esc(n._p.label) + ' \u00b7 ' + esc(n._p.head.toLowerCase()))) + '</div>';
    h += '<h3 style="color:' + color + '">' + esc(n.label.replace(/\n/g, ' ')) + '</h3>';
    if (n.head) h += '<p class="mm-head">' + esc(n.head) + '</p>';
    h += '<p>' + esc(n.text) + '</p>';
    if (n.view) h += '<button class="btn primary small" data-go="' + n.view + '">Open view ' + VIEWNUM[n.view] + ': ' + VIEWNAME[n.view] + ' \u2192</button>';
    else if (n._p && n._p.id !== 'root') h += '<p class="hint">No view of its own here yet; it works on the same contact as the ' + (n._p.id === 'sat' ? 'filter in view 5.' : n._p.id === 'unsat' ? 'capillary barrier in view 3.' : 'layered column in view 4.') + '</p>';
    if (n.children && n.id !== 'root') h += '<p class="hint">Click the branch again to ' + (mmap.fold[n.id] ? 'unfold' : 'fold') + ' it.</p>';
    if (n.id === 'root') h += '<ul class="mm-key"><li><i style="background:#2457c5"></i><b>Unsaturated</b>: the contact holds water</li><li><i style="background:#b7791f"></i><b>Saturated</b>: the contact passes water</li><li><i style="background:#0d8a7f"></i><b>Both</b>: as the ground wets and dries</li><li><i style="background:#6d4fb0"></i><b>Start here</b>: how each soil holds and passes water</li></ul><p class="hint">Numbered keywords open a view below.</p>';
    var p = $('mmPanel'); p.innerHTML = h;
    p.querySelectorAll('[data-go]').forEach(function (bt) { bt.addEventListener('click', function () { goTab(bt.dataset.go); }); });
  }

  var INIT = { oxygen: initOxygen, break: initBreak, filter: initFilter, spectrum: initSpectrum, curves: initCurves, barrier: initBarrier, run: initRun };
  function goTab(h) {
    showTab(h);
    var nav = document.querySelector('.tabs'); if (nav && nav.scrollIntoView) nav.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  window.addEventListener('hashchange', function () {
    var h = (location.hash || '').replace('#', ''); if (TABS.indexOf(h) >= 0) goTab(h);
  });
  document.querySelectorAll('a[href^="#"]').forEach(function (a) {
    var h = a.getAttribute('href').slice(1);
    if (TABS.indexOf(h) >= 0) a.addEventListener('click', function (ev) { ev.preventDefault(); goTab(h); });
  });
  var start = (location.hash || '').replace('#', '');
  showTab(TABS.indexOf(start) >= 0 ? start : 'spectrum');
  initMap();
  window.__swcc = { spec: spec, run: run, curve: curve, bar: bar, showTab: showTab, loadRun: loadRun, EXAMPLES: EXAMPLES };
})();
