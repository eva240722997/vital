/* ============================================================
   charts.js — hand-rolled SVG visualizations (no dependencies)
   All functions return HTML strings to be injected.
   ============================================================ */
(function () {
  'use strict';

  const TAU = Math.PI * 2;

  /* ----------------------------- activity rings ----------------------------- */
  // rings: array of { pct, grad, color } from outer to inner
  function rings(list) {
    const cx = 84, cy = 84;
    const radii = [70, 53, 36];
    const sw = 13;
    let arcs = '';
    list.forEach((r, i) => {
      const rad = radii[i];
      const c = TAU * rad;
      const off = c * (1 - Math.max(0, Math.min(1, r.pct)));
      arcs += `
        <circle class="ring-track" cx="${cx}" cy="${cy}" r="${rad}" stroke-width="${sw}"/>
        <circle class="ring-bar" cx="${cx}" cy="${cy}" r="${rad}"
          stroke="url(#${r.grad})" stroke-width="${sw}"
          stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${off.toFixed(1)}"
          transform="rotate(-90 ${cx} ${cy})"/>`;
    });
    return `<svg class="rings-svg" viewBox="0 0 168 168" role="img">${arcs}</svg>`;
  }

  /* ------------------------------- line chart ------------------------------- */
  // series: [{date, value|null}], opts: {color, gradId, goal, unit, height, fmt}
  function lineChart(series, opts) {
    opts = opts || {};
    const W = 340, H = opts.height || 150;
    const padL = 30, padR = 12, padT = 14, padB = 22;
    const innerW = W - padL - padR, innerH = H - padT - padB;
    const color = opts.color || 'var(--accent)';
    const gradId = opts.gradId || 'grad-line';
    const fmt = opts.fmt || ((v) => v);

    const pts = series.map((d, i) => ({ ...d, i }));
    const vals = pts.filter((p) => p.value != null).map((p) => p.value);
    if (vals.length === 0) {
      return `<div class="empty tiny" style="padding:30px 0">No data yet · your trend shows up here once you log</div>`;
    }
    let min = Math.min(...vals), max = Math.max(...vals);
    if (opts.goal != null) { min = Math.min(min, opts.goal); max = Math.max(max, opts.goal); }
    if (opts.zeroBase) min = Math.min(min, 0);
    if (min === max) { min -= 1; max += 1; }
    const pad = (max - min) * 0.15; min -= pad; max += pad;

    const x = (i) => padL + (pts.length === 1 ? innerW / 2 : (i / (pts.length - 1)) * innerW);
    const y = (v) => padT + innerH - ((v - min) / (max - min)) * innerH;

    // grid lines (3)
    let grid = '';
    for (let g = 0; g <= 2; g++) {
      const gy = padT + (g / 2) * innerH;
      const gv = max - (g / 2) * (max - min);
      grid += `<line class="chart-grid" x1="${padL}" y1="${gy.toFixed(1)}" x2="${W - padR}" y2="${gy.toFixed(1)}"/>`;
      grid += `<text class="" x="2" y="${(gy + 3).toFixed(1)}" fill="var(--text-3)" font-size="9">${fmt(Math.round(gv * 10) / 10)}</text>`;
    }

    // build path across non-null points (smooth-ish via line segments)
    const drawn = pts.filter((p) => p.value != null);
    let dPath = '', area = '';
    drawn.forEach((p, idx) => {
      const px = x(p.i), py = y(p.value);
      dPath += (idx === 0 ? `M${px.toFixed(1)},${py.toFixed(1)}` : ` L${px.toFixed(1)},${py.toFixed(1)}`);
    });
    if (drawn.length) {
      const first = x(drawn[0].i), last = x(drawn[drawn.length - 1].i);
      area = `${dPath} L${last.toFixed(1)},${(padT + innerH).toFixed(1)} L${first.toFixed(1)},${(padT + innerH).toFixed(1)} Z`;
    }

    // goal line
    let goalLine = '';
    if (opts.goal != null) {
      const gy = y(opts.goal);
      goalLine = `<line x1="${padL}" y1="${gy.toFixed(1)}" x2="${W - padR}" y2="${gy.toFixed(1)}" stroke="${color}" stroke-width="1.5" stroke-dasharray="3 4" opacity="0.6"/>
        <text x="${W - padR}" y="${(gy - 4).toFixed(1)}" text-anchor="end" fill="${color}" font-size="9" font-weight="700" opacity="0.8">Goal ${opts.goal}</text>`;
    }

    // dots
    const dots = drawn.map((p) => `<circle class="chart-dot" cx="${x(p.i).toFixed(1)}" cy="${y(p.value).toFixed(1)}" r="3" fill="${color}"/>`).join('');

    // x labels (first, mid, last)
    const xl = [0, Math.floor((pts.length - 1) / 2), pts.length - 1];
    const xlabels = [...new Set(xl)].map((i) => {
      const d = pts[i].date.slice(5).replace('-', '/');
      return `<text x="${x(i).toFixed(1)}" y="${H - 6}" text-anchor="middle" fill="var(--text-3)" font-size="9">${d}</text>`;
    }).join('');

    return `<div class="chart-wrap"><svg viewBox="0 0 ${W} ${H}">
      ${grid}
      ${area ? `<path class="chart-area" d="${area}" fill="url(#${gradId})"/>` : ''}
      <path class="chart-line" d="${dPath}" stroke="${color}"/>
      ${goalLine}
      ${dots}
      ${xlabels}
    </svg></div>`;
  }

  /* -------------------------------- bar chart -------------------------------- */
  // data: [{label, value, color?}], opts: {goal, unit, height}
  function barChart(data, opts) {
    opts = opts || {};
    const W = 340, H = opts.height || 150;
    const padT = 14, padB = 22, padL = 6, padR = 6;
    const innerH = H - padT - padB;
    const max = Math.max(opts.goal || 0, ...data.map((d) => d.value), 1);
    const n = data.length;
    const gap = 8;
    const bw = (W - padL - padR - gap * (n - 1)) / n;
    let bars = '';
    data.forEach((d, i) => {
      const h = (d.value / max) * innerH;
      const bx = padL + i * (bw + gap);
      const by = padT + innerH - h;
      const col = d.color || 'url(#grad-move)';
      bars += `<rect x="${bx.toFixed(1)}" y="${by.toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(2, h).toFixed(1)}" rx="5" fill="${col}"/>`;
      bars += `<text x="${(bx + bw / 2).toFixed(1)}" y="${(by - 5).toFixed(1)}" text-anchor="middle" fill="var(--text-2)" font-size="9" font-weight="700">${d.value || ''}</text>`;
      bars += `<text x="${(bx + bw / 2).toFixed(1)}" y="${H - 6}" text-anchor="middle" fill="var(--text-3)" font-size="9">${d.label}</text>`;
    });
    let goalLine = '';
    if (opts.goal != null) {
      const gy = padT + innerH - (opts.goal / max) * innerH;
      goalLine = `<line x1="${padL}" y1="${gy.toFixed(1)}" x2="${W - padR}" y2="${gy.toFixed(1)}" stroke="var(--accent)" stroke-width="1.5" stroke-dasharray="3 4" opacity="0.55"/>`;
    }
    return `<div class="chart-wrap"><svg viewBox="0 0 ${W} ${H}"><g class="bars">${bars}</g>${goalLine}</svg></div>`;
  }

  /* ------------------------------- heatmap ------------------------------- */
  // values: [{date, level 0..4}] over ~weeks*7 days ending today
  function heatmap(values, color) {
    color = color || 'var(--move)';
    const cells = values.map((v) => {
      const op = v.level === 0 ? 0 : 0.22 + v.level * 0.195;
      const bg = v.level === 0 ? 'var(--surface-2)' : `color-mix(in srgb, ${color} ${Math.round(op * 100)}%, transparent)`;
      return `<div class="cell" title="${v.date}" style="background:${bg}"></div>`;
    }).join('');
    let legend = '';
    [0, 1, 2, 3, 4].forEach((l) => {
      const op = l === 0 ? 0 : 0.22 + l * 0.195;
      const bg = l === 0 ? 'var(--surface-2)' : `color-mix(in srgb, ${color} ${Math.round(op * 100)}%, transparent)`;
      legend += `<span class="cell" style="background:${bg}"></span>`;
    });
    return `<div class="heat">${cells}</div>
      <div class="heat-legend"><span>Less</span>${legend}<span>More</span></div>`;
  }

  /* --------------------- GitHub-style contribution graph --------------------- */
  // days: chronological array starting on a Monday, length multiple of 7,
  //       each { date, level 0..4, label, future, today }
  function contribGraph(days, color) {
    color = color || 'var(--diet)';
    const cols = [];
    for (let i = 0; i < days.length; i += 7) cols.push(days.slice(i, i + 7));
    const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    let lastMonth = -1;
    const monthRow = cols.map((col) => {
      const m = Number(col[0].date.slice(5, 7)) - 1;
      let label = '';
      if (m !== lastMonth) { label = MONTHS[m]; lastMonth = m; }
      return `<div class="cg-m">${label}</div>`;
    }).join('');
    const grid = cols.map((col) => {
      const cells = col.map((c) => {
        if (c.future) return `<div class="cg-cell future"></div>`;
        const op = c.level === 0 ? 0 : 0.18 + c.level * 0.205;
        const bg = c.level === 0 ? 'var(--surface-2)' : `color-mix(in srgb, ${color} ${Math.round(op * 100)}%, transparent)`;
        return `<div class="cg-cell ${c.today ? 'today' : ''}" title="${c.date} · ${c.label || ''}" style="background:${bg}"></div>`;
      }).join('');
      return `<div class="cg-col">${cells}</div>`;
    }).join('');
    let leg = '';
    [0, 1, 2, 3, 4].forEach((l) => {
      const op = l === 0 ? 0 : 0.18 + l * 0.205;
      const bg = l === 0 ? 'var(--surface-2)' : `color-mix(in srgb, ${color} ${Math.round(op * 100)}%, transparent)`;
      leg += `<span class="cg-cell" style="background:${bg}"></span>`;
    });
    return `<div class="contrib"><div class="cg-scroll"><div class="cg-months">${monthRow}</div><div class="cg-grid">${grid}</div></div>
      <div class="cg-legend"><span>Less</span>${leg}<span>More</span></div></div>`;
  }

  /* ------------------------------- sparkline ------------------------------- */
  function sparkline(vals, color) {
    color = color || 'var(--text-3)';
    const clean = vals.filter((v) => v != null);
    if (clean.length < 2) return '';
    const W = 70, H = 28;
    const min = Math.min(...clean), max = Math.max(...clean);
    const rng = max - min || 1;
    const step = W / (vals.length - 1);
    let d = '', started = false, lastX = 0;
    vals.forEach((v, i) => {
      if (v == null) return;
      const x = i * step, y = H - ((v - min) / rng) * (H - 6) - 3;
      d += (started ? ` L${x.toFixed(1)},${y.toFixed(1)}` : `M${x.toFixed(1)},${y.toFixed(1)}`);
      started = true; lastX = x;
    });
    return `<svg class="t-spark" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><path d="${d}" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" opacity="0.7"/></svg>`;
  }

  window.Vital = window.Vital || {};
  window.Vital.Charts = { rings, lineChart, barChart, heatmap, contribGraph, sparkline };
})();
