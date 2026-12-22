/* =====================================================================
   GIQ — shareable result card
   ---------------------------------------------------------------------
   Draws the result as an image sized for a LinkedIn post:
     landscape 1200 x 627 (the link-post size LinkedIn recommends)
     square    1080 x 1080 (fills more of the feed on a phone)
   Everything is drawn on a <canvas> in the browser; nothing is uploaded.
   ===================================================================== */
(function (root) {
  'use strict';

  var SIZES = { landscape: { w: 1200, h: 627 }, square: { w: 1080, h: 1080 } };
  var SERIF = '"Source Serif 4", Georgia, serif';
  var SANS = 'Inter, "Helvetica Neue", Arial, sans-serif';

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  /* Soil strata along the bottom edge: the visual signature of the test. */
  function strata(ctx, W, H, depth) {
    var layers = [
      { c: 'rgba(196,148,86,0.20)', a: 9,  f: 1.6, o: 0.0 },
      { c: 'rgba(158,112,70,0.24)', a: 12, f: 1.1, o: 1.3 },
      { c: 'rgba(110,86,70,0.30)',  a: 8,  f: 2.1, o: 2.2 },
      { c: 'rgba(70,72,92,0.45)',   a: 10, f: 1.4, o: 0.7 }
    ];
    layers.forEach(function (L, i) {
      var top = H - depth + i * depth / 4;
      ctx.beginPath();
      ctx.moveTo(0, H);
      for (var x = 0; x <= W; x += 10) {
        ctx.lineTo(x, top + L.a * Math.sin(x / W * Math.PI * 2 * L.f + L.o));
      }
      ctx.lineTo(W, H);
      ctx.closePath();
      ctx.fillStyle = L.c;
      ctx.fill();
    });
  }

  function radar(ctx, cx, cy, R, profile, labels, fontPx) {
    var n = profile.length, i, k;
    var ang = function (j) { return -Math.PI / 2 + j * 2 * Math.PI / n; };
    ctx.save();
    // rings
    for (k = 1; k <= 4; k++) {
      ctx.beginPath();
      for (i = 0; i <= n; i++) {
        var a = ang(i % n), r = R * k / 4;
        var x = cx + r * Math.cos(a), y = cy + r * Math.sin(a);
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = k === 4 ? 'rgba(255,255,255,0.28)' : 'rgba(255,255,255,0.12)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }
    // spokes
    for (i = 0; i < n; i++) {
      ctx.beginPath(); ctx.moveTo(cx, cy);
      ctx.lineTo(cx + R * Math.cos(ang(i)), cy + R * Math.sin(ang(i)));
      ctx.strokeStyle = 'rgba(255,255,255,0.12)'; ctx.stroke();
    }
    // the profile
    ctx.beginPath();
    for (i = 0; i <= n; i++) {
      var p = Math.max(0.04, profile[i % n].p), aa = ang(i % n);
      var px = cx + R * p * Math.cos(aa), py = cy + R * p * Math.sin(aa);
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    var grad = ctx.createLinearGradient(cx - R, cy - R, cx + R, cy + R);
    grad.addColorStop(0, 'rgba(94,234,212,0.55)');
    grad.addColorStop(1, 'rgba(96,165,250,0.55)');
    ctx.fillStyle = grad; ctx.fill();
    ctx.strokeStyle = '#7dd3fc'; ctx.lineWidth = 2.6; ctx.lineJoin = 'round'; ctx.stroke();
    for (i = 0; i < n; i++) {
      var q = Math.max(0.04, profile[i].p);
      ctx.beginPath();
      ctx.arc(cx + R * q * Math.cos(ang(i)), cy + R * q * Math.sin(ang(i)), 4, 0, Math.PI * 2);
      ctx.fillStyle = '#e0f2fe'; ctx.fill();
    }
    // labels
    ctx.font = '600 ' + fontPx + 'px ' + SANS;
    ctx.fillStyle = 'rgba(226,232,240,0.92)';
    for (i = 0; i < n; i++) {
      var la = ang(i), lx = cx + (R + 16) * Math.cos(la), ly = cy + (R + 16) * Math.sin(la);
      var c = Math.cos(la);
      ctx.textAlign = Math.abs(c) < 0.2 ? 'center' : (c > 0 ? 'left' : 'right');
      ctx.textBaseline = Math.sin(la) < -0.5 ? 'bottom' : (Math.sin(la) > 0.5 ? 'top' : 'middle');
      ctx.fillText(labels[i], lx, ly);
      // the percentage sits under the label (above it for the top spoke)
      var below = ctx.textBaseline === 'bottom' ? -fontPx - 2 : fontPx + 2;
      ctx.font = '500 ' + Math.round(fontPx * 0.92) + 'px ' + SANS;
      ctx.fillStyle = 'rgba(148,163,184,0.95)';
      ctx.fillText(Math.round(profile[i].p * 100) + '%', lx, ly + below);
      ctx.font = '600 ' + fontPx + 'px ' + SANS;
      ctx.fillStyle = 'rgba(226,232,240,0.92)';
    }
    ctx.restore();
  }

  /* d = { score, bandName, bandColor, percentile, haveNorms, correct, total,
           profile:[{p}], labels:[...], name, url } */
  function draw(canvas, d, format) {
    var S = SIZES[format] || SIZES.landscape, W = S.w, H = S.h, sq = format === 'square';
    canvas.width = W; canvas.height = H;
    var ctx = canvas.getContext('2d');

    // background
    var bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, '#0b1324'); bg.addColorStop(0.55, '#13213f'); bg.addColorStop(1, '#1b2f57');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
    var glow = ctx.createRadialGradient(W * 0.78, H * 0.3, 10, W * 0.78, H * 0.3, W * 0.55);
    glow.addColorStop(0, 'rgba(56,189,248,0.16)'); glow.addColorStop(1, 'rgba(56,189,248,0)');
    ctx.fillStyle = glow; ctx.fillRect(0, 0, W, H);
    strata(ctx, W, H, sq ? 120 : 92);

    var pad = sq ? 72 : 64;

    // brand line
    ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
    ctx.fillStyle = '#7dd3fc';
    ctx.font = '700 ' + (sq ? 22 : 20) + 'px ' + SANS;
    var brandY = pad + 14;
    ctx.fillText('GIQ', pad, brandY);
    var gw = ctx.measureText('GIQ').width;
    ctx.fillStyle = 'rgba(203,213,225,0.85)';
    ctx.font = '600 ' + (sq ? 17 : 15) + 'px ' + SANS;
    ctx.fillText('  \u00b7  GEOTECHNICAL INTELLIGENCE QUOTIENT', pad + gw, brandY);

    // left column: the score
    // stacked from the top so the optional name never collides with the label
    var leftX = pad, nameY = sq ? 152 : 132;
    if (d.name) {
      ctx.fillStyle = '#e2e8f0';
      ctx.font = '600 ' + (sq ? 30 : 26) + 'px ' + SANS;
      ctx.fillText(d.name.slice(0, 40), leftX, nameY);
    }
    var labelY = d.name ? nameY + (sq ? 44 : 40) : nameY;
    var scoreY = labelY + (sq ? 160 : 132);
    ctx.fillStyle = 'rgba(148,163,184,0.95)';
    ctx.font = '600 ' + (sq ? 19 : 16) + 'px ' + SANS;
    ctx.fillText(d.haveNorms ? 'SCORED' : 'SCORED  \u00b7  DESIGNED SCALE', leftX, labelY);
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 ' + (sq ? 190 : 156) + 'px ' + SERIF;
    ctx.fillText(String(d.score), leftX - 6, scoreY);

    // band pill
    ctx.font = '700 ' + (sq ? 24 : 21) + 'px ' + SANS;
    var bw = ctx.measureText(d.bandName).width + 36, bh = sq ? 46 : 40;
    var pillY = scoreY + (sq ? 30 : 24);
    roundRect(ctx, leftX, pillY, bw, bh, bh / 2);
    ctx.fillStyle = d.bandColor || '#2563eb'; ctx.fill();
    ctx.fillStyle = '#fff'; ctx.textBaseline = 'middle';
    ctx.fillText(d.bandName, leftX + 18, pillY + bh / 2 + 1);
    ctx.textBaseline = 'alphabetic';

    // stats
    ctx.font = '500 ' + (sq ? 24 : 21) + 'px ' + SANS;
    ctx.fillStyle = '#cbd5e1';
    var statY = pillY + bh + (sq ? 52 : 44);
    ctx.fillText(d.correct + ' of ' + d.total + ' correct  \u00b7  ' +
      GIQ.scoring.ordinal(d.percentile) + ' percentile' + (d.haveNorms ? '' : ' (implied)'), leftX, statY);

    // right column (or lower half when square): domain radar
    var rcx, rcy, R, fontPx;
    if (sq) { rcx = W / 2; rcy = 750; R = 160; fontPx = 19; }
    else { rcx = W - 300; rcy = 300; R = 150; fontPx = 16; }
    ctx.fillStyle = 'rgba(148,163,184,0.95)';
    ctx.font = '600 ' + (sq ? 17 : 15) + 'px ' + SANS;
    ctx.textAlign = 'center';
    // the square card is tight under the stats line, so only the wide card titles the radar
    if (!sq) ctx.fillText('DOMAIN PROFILE', rcx, rcy - R - 80);
    ctx.textAlign = 'left';
    radar(ctx, rcx, rcy, R, d.profile, d.labels, fontPx);

    // footer
    ctx.textAlign = 'left';
    ctx.fillStyle = '#f8fafc';
    ctx.font = '700 ' + (sq ? 24 : 21) + 'px ' + SANS;
    var fy = H - (sq ? 44 : 34);
    ctx.fillText('Think you can beat it?', pad, fy);
    var tw = ctx.measureText('Think you can beat it?  ').width;
    ctx.fillStyle = '#7dd3fc';
    ctx.font = '600 ' + (sq ? 22 : 19) + 'px ' + SANS;
    ctx.fillText(d.url, pad + tw, fy);
    return canvas;
  }

  root.GIQ = root.GIQ || {};
  root.GIQ.card = { draw: draw, SIZES: SIZES };
})(typeof window !== 'undefined' ? window : globalThis);
