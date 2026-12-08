/* ============================================================
   ride-core.js — indoor-trainer math, shared by the trainer screen and tests:
   power zones, the Zone 2 / Tempo / Zone 5 workout ladders, the ramp FTP test,
   ERG targets, the ride summary (NP · IF · TSS · power bests · aerobic
   decoupling), adaptive levels, compact sample encoding, and the Bluetooth
   packet codecs (FTMS, Cycling Power, Heart Rate, Wahoo trainer control).
   Pure functions; UMD like run-core.js.

   A workout is { kind, lvl, ref, steps } — ref = the watts that 1.0 means
   (the FTP, or the estimate a ramp test starts from) and every step is
   { sec, lo, hi, part, rep? } with lo → hi as fractions of ref (a ramp when
   they differ). part: warm | main | work | rest | cool | ramp.
   ============================================================ */
(function (root, factory) {
  const R = factory();
  if (typeof module === 'object' && module.exports) module.exports = R;
  else { root.Vital = root.Vital || {}; root.Vital.RideCore = R; }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* ------------------------------ power zones ------------------------------ */
  // Coggan zones as fractions of FTP, in the colours Zwift-style apps use
  const ZONES = [
    { z: 1, en: 'Recovery', lo: 0, hi: 0.55, color: '#94a3b8' },
    { z: 2, en: 'Endurance', lo: 0.55, hi: 0.75, color: '#3b82f6' },
    { z: 3, en: 'Tempo', lo: 0.75, hi: 0.90, color: '#22c55e' },
    { z: 4, en: 'Threshold', lo: 0.90, hi: 1.05, color: '#eab308' },
    { z: 5, en: 'VO2max', lo: 1.05, hi: 1.20, color: '#f97316' },
    { z: 6, en: 'Anaerobic', lo: 1.20, hi: 1.50, color: '#ef4444' },
    { z: 7, en: 'Neuromuscular', lo: 1.50, hi: Infinity, color: '#a855f7' },
  ];
  function zoneOf(frac) {
    if (!(frac > 0)) return ZONES[0];
    for (let i = ZONES.length - 1; i >= 0; i--) if (frac >= ZONES[i].lo) return ZONES[i];
    return ZONES[0];
  }
  const zoneW = (watts, ftp) => zoneOf(ftp > 0 ? watts / ftp : 0);

  const round5 = (w) => Math.round(w / 5) * 5;
  // FTP guess before any test: 2.6 W/kg, a trained recreational rider
  const estFtp = (kg) => Math.max(100, round5((Number(kg) || 70) * 2.6));

  /* ------------------------------ levels ------------------------------ */
  const LVL = { min: 1, max: 10 };
  const clampLvl = (l) => Math.max(LVL.min, Math.min(LVL.max, Math.round((Number(l) || 1) * 2) / 2));

  // Zone 2: the level raises the steady power from the bottom (60 %) to the top (72 %) of
  // the zone; the length is the day's choice. Same heart rate at more watts = the base growing.
  const z2Pct = (lvl) => Math.round((0.60 + ((clampLvl(lvl) - 1) / 9) * 0.12) * 200) / 200;
  // Zone 5 (VO2max): reps × work seconds @ %FTP, easy spin between at 50 %. Work time grows
  // first (8 → 20 min at 110 %), then the power (→ 115 %), then the time again (25 min).
  // Every level is at least as long and as hard as the one below; half levels ride the
  // workout below them.
  const Z5 = [
    [4, 120, 1.10, 120], [5, 120, 1.10, 120], [4, 180, 1.10, 180], [5, 180, 1.10, 180], [4, 240, 1.10, 180],
    [5, 240, 1.10, 180], [5, 240, 1.13, 180], [5, 240, 1.15, 180], [6, 240, 1.15, 180], [5, 300, 1.15, 180],
  ];
  const z5Row = (lvl) => Z5[Math.floor(clampLvl(lvl)) - 1];
  // Tempo (Zone 3, "somewhat hard, short sentences only" — the ride twin of a tempo run): reps × work seconds
  // @ %FTP, 5 min easy between. Time in zone grows first (20 → 30 min at 80 %), then power and
  // time take turns up to 2 × 25 min at 88 %. Same rule as Zone 5: never shorter in zone, never
  // easier than the level below.
  const TEMPO = [
    [2, 600, 0.80], [2, 720, 0.80], [3, 600, 0.80], [2, 900, 0.82], [3, 720, 0.82],
    [2, 1200, 0.82], [3, 900, 0.82], [3, 900, 0.85], [2, 1500, 0.85], [2, 1500, 0.88],
  ];
  const tempoRow = (lvl) => TEMPO[Math.floor(clampLvl(lvl)) - 1];

  const DUR = [20, 30, 45, 60, 90, 120];   // Zone 2 length choices, minutes (20 = a back-flare ride)

  function z2Workout(lvl, min, ftp) {
    const pct = z2Pct(lvl);
    const total = Math.max(20, Number(min) || 60) * 60;
    const warm = 300, cool = 300;
    return {
      kind: 'z2', lvl: clampLvl(lvl), ref: ftp, min: Math.round(total / 60), pct,
      steps: [
        { sec: warm, lo: 0.45, hi: pct, part: 'warm' },
        { sec: total - warm - cool, lo: pct, hi: pct, part: 'main' },
        { sec: cool, lo: pct, hi: 0.45, part: 'cool' },
      ],
    };
  }
  function z5Workout(lvl, ftp) {
    const [reps, work, pct, rest] = z5Row(lvl);
    const steps = [
      { sec: 360, lo: 0.45, hi: 0.70, part: 'warm' },
      { sec: 120, lo: 0.75, hi: 0.75, part: 'warm' },
      { sec: 60, lo: 0.95, hi: 0.95, part: 'warm' },   // one opener so the first rep isn't a shock
      { sec: 120, lo: 0.55, hi: 0.55, part: 'warm' },
    ];
    for (let i = 1; i <= reps; i++) {
      steps.push({ sec: work, lo: pct, hi: pct, part: 'work', rep: i });
      if (i < reps) steps.push({ sec: rest, lo: 0.5, hi: 0.5, part: 'rest', rep: i });
    }
    steps.push({ sec: 480, lo: 0.6, hi: 0.4, part: 'cool' });
    return { kind: 'z5', lvl: clampLvl(lvl), ref: ftp, reps, work, rest, pct, steps };
  }
  function tempoWorkout(lvl, ftp) {
    const [reps, work, pct] = tempoRow(lvl), rest = 300;
    const steps = [
      { sec: 480, lo: 0.45, hi: 0.70, part: 'warm' },
      { sec: 120, lo: 0.75, hi: 0.75, part: 'warm' },
    ];
    for (let i = 1; i <= reps; i++) {
      steps.push({ sec: work, lo: pct, hi: pct, part: 'work', rep: i });
      if (i < reps) steps.push({ sec: rest, lo: 0.55, hi: 0.55, part: 'rest', rep: i });
    }
    steps.push({ sec: 480, lo: 0.6, hi: 0.4, part: 'cool' });
    return { kind: 'tempo', lvl: clampLvl(lvl), ref: ftp, reps, work, rest, pct, steps };
  }
  // Ramp test: 5 min warm-up, then +6 % of the estimate every minute from 50 % until the
  // legs can't hold it. FTP = 75 % of the best minute; that best minute is the MAP (max
  // aerobic power). ERG does the pacing — there is nothing to judge, only keep pedalling.
  const RAMP = { start: 0.5, step: 0.06, stages: 40, ftpOfMap: 0.75 };
  function rampWorkout(est) {
    const ref = Math.max(100, Math.round(Number(est) || 200));
    const steps = [{ sec: 300, lo: 0.35, hi: 0.5, part: 'warm' }];
    for (let i = 0; i < RAMP.stages; i++) {
      const f = RAMP.start + i * RAMP.step;
      steps.push({ sec: 60, lo: f, hi: f, part: 'ramp', rep: i + 1 });
    }
    steps.push({ sec: 300, lo: 0.35, hi: 0.35, part: 'cool' });
    return { kind: 'ramp', lvl: null, ref, stepW: Math.round(ref * RAMP.step), steps };
  }
  function build(kind, o) {
    o = o || {};
    if (kind === 'z5') return z5Workout(o.lvl, o.ftp);
    if (kind === 'tempo') return tempoWorkout(o.lvl, o.ftp);
    if (kind === 'ramp') return rampWorkout(o.est || o.ftp);
    return z2Workout(o.lvl, o.min, o.ftp);
  }

  // the ERG target `into` seconds into a step; bias scales every step except a test's
  function stepTarget(step, into, ref, bias) {
    if (!step) return 0;
    const k = step.sec > 0 ? Math.max(0, Math.min(1, into / step.sec)) : 0;
    const f = step.lo + (step.hi - step.lo) * k;
    return Math.max(0, Math.round(f * ref * (step.part === 'ramp' ? 1 : (bias || 1))));
  }
  // ± intensity, like Zwift's workout bias: scales every step but a test's ramp, 1 % a tap,
  // 70–130 %. A test's warm-up (35 → 50 %, deliberately light) goes to 150 %, which still ends at
  // 75 % FTP; its ramp stays fixed so tests compare. On a flare day it only goes down.
  const BIAS = { min: 0.7, max: 1.3, test: 1.5, step: 0.01 };
  const clampBias = (b, flare, top) => Math.max(BIAS.min, Math.min(flare ? 1 : top || BIAS.max, Math.round((Number(b) || 1) * 100) / 100));
  // the hardest target of a workout at an intensity — the "max watts" shown beside the ± buttons
  const peakW = (w, bias) => w.steps.reduce((m, s) => Math.max(m, stepTarget(s, 0, w.ref, bias), stepTarget(s, s.sec, w.ref, bias)), 0);
  const totalSec = (w) => w.steps.reduce((s, x) => s + x.sec, 0);
  // the steps that count for completion: the reps of a Tempo / Zone 5 day, the steady block of Zone 2
  const keySteps = (w) => w.steps.map((s, i) => [s, i]).filter(([s]) => s.part === 'work' || s.part === 'main');

  /* ------------------------------ ride summary ------------------------------ */
  // best average power over n consecutive seconds (prefix sums, O(len))
  function bestAvg(w, n) {
    if (!w || w.length < n || n <= 0) return null;
    let sum = 0;
    for (let i = 0; i < n; i++) sum += w[i] || 0;
    let best = sum;
    for (let i = n; i < w.length; i++) { sum += (w[i] || 0) - (w[i - n] || 0); if (sum > best) best = sum; }
    return Math.round(best / n);
  }
  // Normalized Power: 30 s rolling mean → 4th-power mean → 4th root
  function normPower(w) {
    if (!w || !w.length) return 0;
    if (w.length < 30) return Math.round(w.reduce((s, x) => s + (x || 0), 0) / w.length);
    let sum = 0, acc = 0, n = 0;
    for (let i = 0; i < w.length; i++) {
      sum += w[i] || 0;
      if (i >= 30) sum -= w[i - 30] || 0;
      if (i >= 29) { acc += Math.pow(sum / 30, 4); n++; }
    }
    return Math.round(Math.pow(acc / n, 0.25));
  }
  // Pa:HR aerobic decoupling over [a, b): how much power per heartbeat fell from the first half
  // to the second. Under 5 % = the aerobic base held for that length (Friel). Needs ≥ 20 min
  // with heart rate on ≥ 90 % of the seconds.
  function decoupling(w, hr, a, b) {
    a = Math.max(0, a || 0); b = Math.min(w.length, b == null ? w.length : b);
    if (!hr || b - a < 1200) return null;
    let have = 0;
    for (let i = a; i < b; i++) if (hr[i] > 0) have++;
    if (have < 0.9 * (b - a)) return null;
    const ef = (x, y) => {
      let p = 0, h = 0, n = 0;
      for (let i = x; i < y; i++) if (hr[i] > 0) { p += w[i] || 0; h += hr[i]; n++; }
      return n && h ? p / h : null;
    };
    const mid = Math.floor((a + b) / 2);
    const e1 = ef(a, mid), e2 = ef(mid, b);
    if (!e1 || !e2) return null;
    return Math.round(((e1 - e2) / e1) * 1000) / 10;
  }
  const CURVE = [[5, 's5'], [60, 's60'], [300, 's300'], [1200, 's1200'], [3600, 's3600']];
  // samples: { w: [], cad: [], hr: [] } at 1 Hz (moving seconds only); ftp for IF / TSS
  function summarize(s, ftp, range) {
    const w = s.w || [], cad = s.cad || [], hr = s.hr || [];
    const sec = w.length;
    const np = normPower(w);
    const IF = ftp > 0 ? np / ftp : 0;
    const best = {};
    CURVE.forEach(([n, k]) => { best[k] = bestAvg(w, n); });
    const cads = cad.filter((c) => c > 0), hrs = hr.filter((h) => h > 0);
    const avg = (a) => (a.length ? Math.round(a.reduce((x, y) => x + y, 0) / a.length) : null);
    return {
      sec,
      avgW: avg(w) || 0,
      maxW: w.length ? Math.max(...w) : 0,
      np,
      if: Math.round(IF * 100) / 100,
      tss: ftp > 0 ? Math.round((sec / 3600) * IF * IF * 100) : 0,
      kj: Math.round(w.reduce((x, y) => x + (y || 0), 0) / 1000),
      avgCad: avg(cads),
      avgHR: avg(hrs),
      maxHR: hrs.length ? Math.max(...hrs) : null,
      best,
      dec: range ? decoupling(w, hr, range[0], range[1]) : null,
    };
  }
  // the ramp result from the seconds ridden in the ramp stages
  function rampResult(rampW) {
    const map = bestAvg(rampW, 60);
    if (!map) return null;
    return { map, ftp: Math.round(map * RAMP.ftpOfMap) };
  }
  // a hard ride whose 20 min says the FTP is set too low (the usual 95 % of 20 min rule)
  function ftpHint(best, ftp) {
    const b = best && best.s1200;
    if (!b || !(ftp > 0)) return null;
    const est = Math.round(b * 0.95);
    return est > ftp * 1.02 ? est : null;
  }

  /* ------------------------------ adaptive levels ------------------------------ */
  // the post-ride check, TrainerRoad-style: how it felt moves the level
  const RATINGS = [
    { v: 1, zh: 'Easy', d: 1 },
    { v: 2, zh: 'Moderate', d: 0.5 },
    { v: 3, zh: 'Hard', d: 0 },
    { v: 4, zh: 'Very hard', d: -0.5 },
    { v: 5, zh: "Didn't finish", d: -1 },
  ];
  // o: { rating, completion 0–1, dec (Zone 2 decoupling %), bias (the lowest intensity of the
  // key steps; under 100 % it was not the level's full workout) } → { lvl, d, why }
  function nextLevel(kind, lvl, o) {
    lvl = clampLvl(lvl);
    const r = RATINGS.find((x) => x.v === Number(o && o.rating));
    if (!r) return { lvl, d: 0, why: '' };
    let d = r.d, why = r.zh;
    const done = o.completion == null ? 1 : o.completion;
    if (d > 0 && done < (kind === 'z2' ? 0.7 : 1)) { d = 0; why = kind === 'z2' ? 'Shorter than planned · level held' : kind === 'tempo' ? 'A tempo block was cut short · level held' : 'An interval was cut short · level held'; }
    if (d > 0 && o.bias != null && o.bias < 1) { d = 0; why = `Ridden at ${Math.round(o.bias * 100)}% intensity · level held`; }
    if (kind === 'z2' && d > 0 && o.dec != null && o.dec > 5) { d = 0; why = `HR drift ${o.dec}% > 5% · aerobic base still building, level held`; }
    const next = clampLvl(lvl + d);
    return { lvl: next, d: next - lvl, why };
  }
  // a higher FTP makes every % harder in watts, so the levels step back a little
  function levelsAfterFtp(levels, oldFtp, newFtp) {
    const l = Object.assign({ z2: 1, tempo: 1, z5: 1 }, levels);
    if (oldFtp > 0 && newFtp > oldFtp * 1.03) return { z2: clampLvl(l.z2 - 0.5), tempo: clampLvl(l.tempo - 0.5), z5: clampLvl(l.z5 - 1) };
    return { z2: clampLvl(l.z2), tempo: clampLvl(l.tempo), z5: clampLvl(l.z5) };
  }
  const RETEST_DAYS = 42;   // 6 weeks — a training block

  /* ------------------------------ long-range FTP goal ------------------------------ */
  // g = { base, ftp, span }: from the base FTP to the goal FTP over `span` days. The planned path
  // is front-loaded, because FTP rises fastest in the first year of structured riding and slows
  // near the ceiling: the share of the gap done by fraction x of the time is 1 − (1 − x)^1.6 —
  // about ½ after a third of the time, ⅚ after two thirds. A plan to steer by, not a prediction.
  const GOAL_K = 1.6;
  function goalAt(g, day) {
    if (!g || !(g.span > 0)) return null;
    const x = Math.max(0, Math.min(1, day / g.span));
    return Math.round(g.base + (g.ftp - g.base) * (1 - Math.pow(1 - x, GOAL_K)));
  }
  // where a tested FTP stands against the plan on that day: within ±2 % counts as on track
  function goalCheck(g, day, ftp) {
    const plan = goalAt(g, day);
    if (plan == null || !(ftp > 0)) return null;
    const diff = ftp - plan;
    const state = ftp >= g.ftp ? 'done' : Math.abs(diff) <= plan * 0.02 ? 'on' : diff > 0 ? 'ahead' : 'behind';
    return { plan, diff, state, share: g.ftp > g.base ? Math.max(0, Math.min(1, (ftp - g.base) / (g.ftp - g.base))) : 1 };
  }
  // the weekly riding a goal like this asks for, by thirds of the plan. Hours and TSS are the
  // usual ranges for amateurs who keep raising FTP year on year; the plan's two cardio days
  // alone (~2.5 h, ~100 TSS) maintain fitness more than they build it.
  const GOAL_PHASES = [
    { zh: 'Base phase', hours: [3, 4], tss: [150, 250], rides: 3,
      how: 'Mostly Zone 2, with Tempo / Zone 5 rotating as planned; add one more 60–90 min Zone 2 ride a week on top of the Wednesday and Saturday rides' },
    { zh: 'Build phase', hours: [4, 6], tss: [250, 350], rides: 4,
      how: '4 rides a week: 2 long Zone 2 rides (one of them 2 h), 1 Tempo (push it to Lv 8–10), 1 Zone 5' },
    { zh: 'Final phase', hours: [5, 7], tss: [300, 400], rides: 4,
      how: 'Keep the 4 rides and the 2 h long ride; once Tempo tops out, switch it to threshold intervals near FTP (95–105%); test every 6 weeks' },
  ];
  const goalPhase = (g, day) => GOAL_PHASES[Math.max(0, Math.min(2, Math.floor((3 * day) / ((g && g.span) || 1))))];

  /* ------------------------------ compact samples ------------------------------ */
  // n-second averages, then 2 characters per value (0–4095) for the synced log
  function bucket(a, n) {
    const out = [];
    for (let i = 0; i < (a || []).length; i += n) {
      let s = 0, k = 0;
      for (let j = i; j < Math.min(a.length, i + n); j++) { s += a[j] || 0; k++; }
      out.push(Math.round(s / k));
    }
    return out;
  }
  const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  function enc(a) {
    let s = '';
    (a || []).forEach((v) => { v = Math.max(0, Math.min(4095, Math.round(v || 0))); s += B64[v >> 6] + B64[v & 63]; });
    return s;
  }
  function dec(s) {
    const out = [];
    for (let i = 0; i + 1 < (s || '').length; i += 2) out.push((B64.indexOf(s[i]) << 6) | B64.indexOf(s[i + 1]));
    return out;
  }

  /* ------------------------------ Bluetooth codecs ------------------------------ */
  // UUIDs: FTMS (Fitness Machine), CPS (Cycling Power), HRS (Heart Rate), and the Wahoo trainer
  // characteristic inside CPS that older KICKR firmware (no FTMS) is controlled through
  const u16 = (n) => '0000' + n.toString(16).padStart(4, '0') + '-0000-1000-8000-00805f9b34fb';
  const UUID = {
    FTMS: u16(0x1826), IBD: u16(0x2ad2), FTMS_CP: u16(0x2ad9), FTMS_STATUS: u16(0x2ada),
    CPS: u16(0x1818), CPM: u16(0x2a63),
    HRS: u16(0x180d), HRM: u16(0x2a37),
    DIS: u16(0x180a),
    WAHOO_CP: 'a026e005-0a7d-4ab3-97fa-f1500f9feb8b',
  };
  const asDV = (v) => (v instanceof DataView ? v : new DataView(Uint8Array.from(v).buffer));

  // FTMS Indoor Bike Data (0x2AD2): flags pick which fields follow, in spec order
  function parseIndoorBike(v) {
    const dv = asDV(v), r = {};
    try {
      const f = dv.getUint16(0, true);
      let o = 2;
      if (!(f & 0x0001)) { r.speed = dv.getUint16(o, true) / 100; o += 2; }   // "more data" clear → speed present
      if (f & 0x0002) o += 2;
      if (f & 0x0004) { r.cadence = dv.getUint16(o, true) / 2; o += 2; }
      if (f & 0x0008) o += 2;
      if (f & 0x0010) { r.distance = dv.getUint16(o, true) | (dv.getUint8(o + 2) << 16); o += 3; }
      if (f & 0x0020) o += 2;
      if (f & 0x0040) { r.power = dv.getInt16(o, true); o += 2; }
      if (f & 0x0080) o += 2;
      if (f & 0x0100) o += 5;
      if (f & 0x0200) { r.hr = dv.getUint8(o); o += 1; }
    } catch (e) { /* a short packet: keep what was read */ }
    return r;
  }
  // Cycling Power Measurement (0x2A63): power, plus crank revolutions for cadence
  function parseCyclingPower(v) {
    const dv = asDV(v), r = {};
    try {
      const f = dv.getUint16(0, true);
      r.power = dv.getInt16(2, true);
      let o = 4;
      if (f & 0x0001) o += 1;
      if (f & 0x0004) o += 2;
      if (f & 0x0010) { r.wheelRevs = dv.getUint32(o, true); r.wheelTime = dv.getUint16(o + 4, true); o += 6; }
      if (f & 0x0020) { r.crankRevs = dv.getUint16(o, true); r.crankTime = dv.getUint16(o + 2, true); o += 4; }
    } catch (e) {}
    return r;
  }
  // cadence between two crank events (16-bit counters wrap; event time in 1/1024 s)
  function crankCadence(prev, cur) {
    if (!prev || !cur || prev.crankRevs == null || cur.crankRevs == null) return null;
    const dr = (cur.crankRevs - prev.crankRevs) & 0xffff;
    const dt = ((cur.crankTime - prev.crankTime) & 0xffff) / 1024;
    if (dt <= 0 || dr === 0) return null;   // no new crank event in this packet
    const c = (dr / dt) * 60;
    return c > 0 && c < 220 ? Math.round(c) : null;
  }
  function parseHeartRate(v) {
    const dv = asDV(v);
    try { return dv.getUint8(0) & 1 ? dv.getUint16(1, true) : dv.getUint8(1); } catch (e) { return null; }
  }
  const s16 = (w) => { w = Math.max(0, Math.min(4000, Math.round(w))); return [w & 0xff, (w >> 8) & 0xff]; };
  const FTMS = {
    requestControl: () => [0x00],
    reset: () => [0x01],
    setPower: (w) => [0x05].concat(s16(w)),
    start: () => [0x07],
    pause: () => [0x08, 0x02],
  };
  // FTMS control point reply: 0x80, the op code it answers, result (1 = success)
  function parseFtmsReply(v) {
    const dv = asDV(v);
    try { if (dv.getUint8(0) !== 0x80) return null; return { op: dv.getUint8(1), ok: dv.getUint8(2) === 1, code: dv.getUint8(2) }; } catch (e) { return null; }
  }
  const WAHOO = {
    unlock: () => [0x20, 0xee, 0xfc],
    setErg: (w) => [0x42].concat(s16(w)),
  };

  /* ------------------------------ formatting ------------------------------ */
  const pad2 = (n) => String(n).padStart(2, '0');
  function fmtClock(sec) {
    sec = Math.max(0, Math.round(sec || 0));
    const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
    return h ? `${h}:${pad2(m)}:${pad2(s)}` : `${m}:${pad2(s)}`;
  }
  // "4×3′" / "90″"
  const fmtLen = (sec) => (sec % 60 ? `${sec}″` : `${sec / 60}′`);

  return {
    ZONES, zoneOf, zoneW, round5, estFtp,
    LVL, clampLvl, z2Pct, Z5, z5Row, TEMPO, tempoRow, DUR, RAMP,
    z2Workout, z5Workout, tempoWorkout, rampWorkout, build, stepTarget, BIAS, clampBias, peakW, totalSec, keySteps,
    bestAvg, normPower, decoupling, summarize, rampResult, ftpHint, CURVE,
    RATINGS, nextLevel, levelsAfterFtp, RETEST_DAYS,
    goalAt, goalCheck, GOAL_PHASES, goalPhase,
    bucket, enc, dec,
    UUID, u16, parseIndoorBike, parseCyclingPower, crankCadence, parseHeartRate, parseFtmsReply, FTMS, WAHOO,
    fmtClock, fmtLen,
  };
});
