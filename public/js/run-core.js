/* ============================================================
   run-core.js — GPS run math, shared by the live tracker and tests:
   track cleaning (accuracy / jitter / teleport filters), distance,
   km splits, elevation gain, best efforts, compact route encoding,
   and an SVG route drawing (no map tiles — the route never leaves
   the device). Pure functions; UMD like training.js.

   Raw point: [lat, lon, alt, accuracyM, timeMs, segment] — a new
   segment starts after every pause, so pause time never counts.
   ============================================================ */
(function (root, factory) {
  const R = factory();
  if (typeof module === 'object' && module.exports) module.exports = R;
  else { root.Vital = root.Vital || {}; root.Vital.RunCore = R; }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const EARTH = 6371008.8;
  const rad = (d) => (d * Math.PI) / 180;
  function dist(a, b) {
    const dLat = rad(b[0] - a[0]), dLon = rad(b[1] - a[1]);
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dLon / 2) ** 2;
    return 2 * EARTH * Math.asin(Math.min(1, Math.sqrt(h)));
  }

  // The same rules the native recorders (Android service, iOS plugin) use for their voice distance:
  // drop fixes worse than 35 m, keep a point only once it is ≥ 5 m from the last kept one
  // (standing still can't accumulate jitter), and drop jumps faster than maxSpeed.
  const MAX_ACC = 35, MIN_STEP = 5;
  function clean(points, opts) {
    const maxSpeed = (opts && opts.maxSpeed) || 9;   // m/s ≈ 1:51 /km — faster is a GPS jump for a run
    const kept = [];
    let meters = 0, last = null;
    (points || []).forEach((p) => {
      if (!Array.isArray(p) || !(Math.abs(p[0]) <= 90) || !(Math.abs(p[1]) <= 180)) return;
      if ((p[3] || 0) > MAX_ACC) return;
      if (!last || p[5] !== last[5]) { kept.push(p); last = p; return; }   // first fix of a segment
      const d = dist(last, p);
      if (d < MIN_STEP) return;
      const dt = (p[4] - last[4]) / 1000;
      if (dt <= 0 || d / dt > maxSpeed) return;
      meters += d;
      kept.push(p);
      last = p;
    });
    return { kept, meters };
  }

  // seconds per full km (time interpolated at each boundary; pauses excluded), plus the partial tail
  function splits(kept) {
    const out = [];
    let acc = 0, t = 0, lastBoundaryT = 0, next = 1000;
    for (let i = 1; i < kept.length; i++) {
      const a = kept[i - 1], b = kept[i];
      if (a[5] !== b[5]) continue;
      const d = dist(a, b), dt = (b[4] - a[4]) / 1000;
      while (acc + d >= next) {
        const tb = t + dt * ((next - acc) / d);
        out.push(Math.round(tb - lastBoundaryT));
        lastBoundaryT = tb;
        next += 1000;
      }
      acc += d; t += dt;
    }
    const tailM = acc - (next - 1000);
    return { km: out, tail: tailM >= 50 ? { m: Math.round(tailM), sec: Math.round(t - lastBoundaryT) } : null };
  }

  function movingSec(kept) {
    let t = 0;
    for (let i = 1; i < kept.length; i++) if (kept[i - 1][5] === kept[i][5]) t += (kept[i][4] - kept[i - 1][4]) / 1000;
    return Math.round(t);
  }

  // climb with a >4 m hysteresis so GPS altitude noise doesn't count as hills
  function elevGain(kept) {
    let gain = 0, ref = null;
    kept.forEach((p) => {
      const alt = p[2];
      if (alt == null || !Number.isFinite(alt)) return;
      if (ref == null) { ref = alt; return; }
      if (alt - ref > 4) { gain += alt - ref; ref = alt; } else if (ref - alt > 4) ref = alt;
    });
    return Math.round(gain);
  }

  function bestEfforts(kmSplits) {
    const s = kmSplits || [];
    const best = (n) => {
      if (s.length < n) return null;
      let min = Infinity;
      for (let i = 0; i + n <= s.length; i++) { let sum = 0; for (let j = i; j < i + n; j++) sum += s[j]; if (sum < min) min = sum; }
      return min;
    };
    return { km1: best(1), km5: best(5), km10: best(10) };
  }

  // Google encoded-polyline (1e-5°, ~1 m): a 10 km route is a few KB in the synced log
  function encode(latlngs) {
    let out = '', pLat = 0, pLon = 0;
    const enc = (v) => { v = v < 0 ? ~(v << 1) : v << 1; let s = ''; while (v >= 0x20) { s += String.fromCharCode((0x20 | (v & 0x1f)) + 63); v >>= 5; } return s + String.fromCharCode(v + 63); };
    latlngs.forEach(([lat, lon]) => {
      const a = Math.round(lat * 1e5), b = Math.round(lon * 1e5);
      out += enc(a - pLat) + enc(b - pLon);
      pLat = a; pLon = b;
    });
    return out;
  }
  function decode(str) {
    const pts = [];
    let i = 0, lat = 0, lon = 0;
    const next = () => { let r = 0, sh = 0, b; do { b = str.charCodeAt(i++) - 63; r |= (b & 0x1f) << sh; sh += 5; } while (b >= 0x20); return r & 1 ? ~(r >> 1) : r >> 1; };
    while (i < (str || '').length) { lat += next(); lon += next(); pts.push([lat / 1e5, lon / 1e5]); }
    return pts;
  }

  // one saved run from a finished track
  function summarize(points, opts) {
    const { kept, meters } = clean(points, opts);
    const sp = splits(kept);
    return {
      km: Math.round(meters / 10) / 100,
      moving: movingSec(kept),
      gain: elevGain(kept),
      splits: sp.km,
      tail: sp.tail,
      best: bestEfforts(sp.km),
      poly: encode(kept.map((p) => [p[0], p[1]])),
      points: kept.length,
    };
  }

  // route drawing: equirectangular projection fitted to the box; segments drawn separately
  function routeSVG(latlngs, o) {
    o = Object.assign({ w: 320, h: 200, pad: 12, stroke: '#fc4c02', width: 3.5, markers: true, cls: 'route-svg' }, o);
    const pts = (latlngs || []).filter((p) => p && Number.isFinite(p[0]) && Number.isFinite(p[1]));
    if (pts.length < 2) return `<svg class="${o.cls}" viewBox="0 0 ${o.w} ${o.h}" aria-hidden="true"></svg>`;
    const lat0 = pts.reduce((s, p) => s + p[0], 0) / pts.length;
    const k = Math.cos(rad(lat0));
    const xs = pts.map((p) => p[1] * k), ys = pts.map((p) => -p[0]);
    const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
    const sc = Math.min((o.w - 2 * o.pad) / ((maxX - minX) || 1e-9), (o.h - 2 * o.pad) / ((maxY - minY) || 1e-9));
    const offX = (o.w - (maxX - minX) * sc) / 2, offY = (o.h - (maxY - minY) * sc) / 2;
    const P = xs.map((x, i) => [(x - minX) * sc + offX, (ys[i] - minY) * sc + offY]);
    const d = P.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join('');
    const a = P[0], z = P[P.length - 1];
    return `<svg class="${o.cls}" viewBox="0 0 ${o.w} ${o.h}" aria-hidden="true">
      <path d="${d}" fill="none" stroke="${o.stroke}" stroke-width="${o.width}" stroke-linecap="round" stroke-linejoin="round"/>
      ${o.markers ? `<circle cx="${a[0].toFixed(1)}" cy="${a[1].toFixed(1)}" r="${o.width + 1.5}" fill="#22c55e" stroke="#fff" stroke-width="1.5"/>
      <circle cx="${z[0].toFixed(1)}" cy="${z[1].toFixed(1)}" r="${o.width + 1.5}" fill="#ef4444" stroke="#fff" stroke-width="1.5"/>` : ''}
    </svg>`;
  }

  const pad2 = (n) => String(n).padStart(2, '0');
  function fmtDur(sec) {
    sec = Math.max(0, Math.round(sec || 0));
    const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
    return h ? `${h}:${pad2(m)}:${pad2(s)}` : `${m}:${pad2(s)}`;
  }
  function fmtPace(secPerKm) {
    if (!Number.isFinite(secPerKm) || secPerKm <= 0 || secPerKm > 3600) return '—';
    const s = Math.round(secPerKm);
    return `${Math.floor(s / 60)}:${pad2(s % 60)}`;
  }
  // rides read in km/h, from the same seconds-per-km the splits and averages use
  function fmtSpeed(secPerKm) {
    if (!Number.isFinite(secPerKm) || secPerKm <= 0 || secPerKm > 3600) return '—';
    return (3600 / secPerKm).toFixed(1);
  }

  return { dist, clean, splits, movingSec, elevGain, bestEfforts, encode, decode, summarize, routeSVG, fmtDur, fmtPace, fmtSpeed, MAX_ACC, MIN_STEP };
});
