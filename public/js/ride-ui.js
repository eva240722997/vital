/* ============================================================
   ride-ui.js — the indoor trainer (smart trainer): connect the KICKR, pick Zone 2 /
   Tempo / Zone 5 / the ramp FTP test, ride it in ERG (the trainer holds every
   target, the rider only pedals), rate it, and watch FTP, levels and
   power bests grow in Stats.

   - the three workouts are the ride twins of the run kinds: Zone 2 = easy /
     long, Tempo = tempo, Zone 5 = intervals (logged under those kinds)
   - one tap to start: today's workout is pre-picked from the plan (no FTP yet →
     the test; tempo ride → Tempo; interval ride → Zone 5; otherwise Zone 2)
   - levels adapt after every ride from the 5-button "how did it feel" check
     (ride-core.js nextLevel); a new FTP steps them back a little
   - a ride is saved in log.indoor and rolled into log.aerobic with the day's
     GPS runs (run-ui.js rollupDay), so the week ring and cardio minutes count it
   - a ride saves itself the moment it ends (a test the moment its ramp ends — its FTP
     applied), then the summary shows; the rating, "Set as my FTP" and Delete edit or undo
     the saved copy. Saved rides sync to the Mac server like every other log
   - the live ride is checkpointed to localStorage every 15 s; a ride the app was closed in
     the middle of is saved on the next launch
   - the back flare switch locks Tempo, Zone 5 and the test (short easy Zone 2 only)
   - ± intensity like Zwift's: 1 % a tap (hold to repeat, PgUp / PgDn on a keyboard),
     before the start and during the ride, with the session's max watts beside it
   - Android: the ride keeps going behind YouTube or any other app — a foreground service
     keeps it alive and a floating bar (RideBarPlugin.java) shows the numbers with ± / ❚❚
   ============================================================ */
(function () {
  'use strict';

  const V = window.Vital;
  const RC = V.RideCore;
  const BLE = V.RideBLE;
  const { Store, Charts } = V;
  const UI = () => V.UI;
  const $ = (s, r = document) => r.querySelector(s);
  const esc = (s) => UI().esc(s);
  const LIVE_KEY = 'vital:ride-live';

  const BIKE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="5.5" cy="16.5" r="3.5"/><circle cx="18.5" cy="16.5" r="3.5"/><path d="M5.5 16.5 9 9h6l3.5 7.5M9 9l3 7.5h-6.5M12 5.5h2.5L15 9"/></svg>';
  // aero = the run kind a ride is logged as (log.aerobic.kind); a Zone 2 ride of 75 min+ is a long ride
  const KINDS = {
    z2: { zh: 'Zone 2 Endurance', short: 'Zone 2', color: '#3b82f6', aero: 'easy' },
    tempo: { zh: 'Tempo Ride', short: 'Tempo', color: '#22c55e', aero: 'tempo' },
    z5: { zh: 'Zone 5 VO2max Intervals', short: 'Zone 5', color: '#f97316', aero: 'intervals' },
    ramp: { zh: 'FTP Ramp Test', short: 'FTP test', color: '#eab308', aero: 'intervals' },
  };
  const LONG_SEC = 75 * 60;
  const aeroKind = (kind, sec) => (kind === 'z2' && sec >= LONG_SEC ? 'long' : KINDS[kind].aero);
  // Tempo and Zone 5 are both reps × minutes; this picks the ladder row
  const repRow = (k, lvl) => (k === 'tempo' ? RC.tempoRow(lvl) : RC.z5Row(lvl));
  const PART = { warm: 'Warm-up', main: 'Zone 2 main set', work: 'Hard', rest: 'Recovery', cool: 'Cool-down', ramp: 'Stage {n}' };
  const workWord = (kind) => (kind === 'tempo' ? 'Tempo' : 'Hard');

  /* ------------------------------ profile & context ------------------------------ */
  function prefs() {
    const r = Store.profile.ride || {};
    const ftp = Math.round(Number(r.ftp)) || null;
    return {
      ftp: ftp > 0 ? ftp : null,
      tests: Array.isArray(r.tests) ? r.tests : [],
      levels: { z2: RC.clampLvl((r.levels || {}).z2), tempo: RC.clampLvl((r.levels || {}).tempo), z5: RC.clampLvl((r.levels || {}).z5) },
      z2Min: RC.DUR.includes(Number(r.z2Min)) ? Number(r.z2Min) : 60,
    };
  }
  function setRide(patch) { Store.setProfile({ ride: Object.assign({}, Store.profile.ride, patch) }); }
  const kg = () => Store.latestWeight() || Store.profile.weightKg || 70;
  const wkg = (w) => (w > 0 ? (w / kg()).toFixed(2) : '—');
  const ftpRef = () => prefs().ftp || RC.estFtp(kg());
  const flareOn = (iso) => !!V.Training.flareOn(Store.profile.train || {}, iso);
  const lastTest = () => { const t = prefs().tests; return t.length ? t[t.length - 1] : null; };
  function testAge() {
    const t = lastTest();
    return t && t.date ? V.Training.diffDays(V.todayISO(), t.date) : null;   // days since the test (diffDays = a − b)
  }
  const retestDue = () => { const a = testAge(); return a != null && a >= RC.RETEST_DAYS; };

  /* ------------------------------ long-range FTP goal ------------------------------ */
  // profile.ride.goal = { ftp, by, set }: measured from the test at or before the day it was set,
  // else from the first test after it (base / start stay null until there is one)
  function goalOf() {
    const g = (Store.profile.ride || {}).goal;
    if (!g || !(g.ftp > 0) || !g.by || !g.set) return null;
    const tests = prefs().tests.filter((t) => t && t.date && t.ftp > 0);
    const before = tests.filter((t) => t.date <= g.set).pop();
    const first = before || tests.find((t) => t.date > g.set);
    const out = { ftp: g.ftp, by: g.by, set: g.set, base: null, start: null, span: 0 };
    if (!first) return out;
    out.base = first.ftp;
    out.start = before ? g.set : first.date;
    out.span = Math.max(RC.RETEST_DAYS, V.Training.diffDays(g.by, out.start));
    return out;
  }
  const goalDay = (g, iso) => V.Training.diffDays(iso || V.todayISO(), g.start);
  const goalYears = (g) => Math.round((V.Training.diffDays(g.by, g.set) / 365.25) * 2) / 2;
  // "Dec 2029" from an ISO date
  const monthYear = (iso) => new Date(`${iso.slice(0, 7)}-15T12:00:00`).toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
  function goalState(c) {
    if (!c) return '';
    if (c.state === 'done') return '<b style="color:var(--good)">Reached 🎉</b>';
    if (c.state === 'on') return '<b style="color:var(--good)">On track</b>';
    return c.state === 'ahead' ? `<b style="color:var(--good)">${c.diff} W ahead</b>` : `<b style="color:var(--warn)">${-c.diff} W behind</b>`;
  }
  // average weekly riding over the last 4 full weeks: hours of every ride (trainer, GPS, manual) and trainer TSS
  function rideLoad() {
    const T = V.Training;
    let min = 0, tss = 0;
    for (let w = 1; w <= 4; w++) {
      T.weekDates(V.addDays(V.todayISO(), -w * 7)).forEach((d) => {
        const log = Store.state.logs[d] || {};
        if (log.aerobic && log.aerobic.done && T.isRide(log.aerobic)) min += Number(log.aerobic.minutes) || 0;
        (log.indoor || []).forEach((r) => { tss += Number(r.tss) || 0; });
      });
    }
    return { hours: Math.round((min / 60 / 4) * 10) / 10, tss: Math.round(tss / 4) };
  }
  // the roadmap: the planned path (dashed), the goal, a tick per year, today, and every test since the start
  function goalSVG(g) {
    const W = 340, H = 150, padL = 30, padR = 10, padT = 14, padB = 20;
    const iw = W - padL - padR, ih = H - padT - padB;
    const pts = prefs().tests.filter((t) => t && t.date >= g.start && t.ftp > 0).map((t) => ({ d: goalDay(g, t.date), w: t.ftp }));
    if (!pts.length || pts[0].d > 0) pts.unshift({ d: 0, w: g.base });
    const lo = Math.min(g.base, ...pts.map((p) => p.w)) - 12, hi = Math.max(g.ftp, ...pts.map((p) => p.w)) + 10;
    const X = (d) => (padL + Math.max(0, Math.min(1, d / g.span)) * iw).toFixed(1);
    const Y = (w) => (padT + ih - ((w - lo) / (hi - lo)) * ih).toFixed(1);
    let out = '';
    [lo + 12, Math.round((lo + hi) / 2), g.ftp].forEach((v) => {
      out += `<line class="chart-grid" x1="${padL}" x2="${W - padR}" y1="${Y(v)}" y2="${Y(v)}"/><text x="2" y="${(Number(Y(v)) + 3).toFixed(1)}" fill="var(--text-3)" font-size="9">${Math.round(v)}</text>`;
    });
    for (let y = 1; y * 365 < g.span + 30; y++) {
      const x = X(Math.min(g.span, y * 365));
      out += `<line x1="${x}" x2="${x}" y1="${padT}" y2="${padT + ih}" stroke="var(--border)" stroke-width="1"/><text x="${x}" y="${H - 6}" text-anchor="middle" fill="var(--text-3)" font-size="9">Yr ${y}</text>`;
    }
    let plan = '';
    for (let i = 0; i <= 48; i++) { const d = (g.span * i) / 48; plan += `${i ? 'L' : 'M'}${X(d)} ${Y(RC.goalAt(g, d))}`; }
    out += `<path d="${plan}" fill="none" stroke="var(--text-2)" stroke-width="1.5" stroke-dasharray="4 4"/>`;
    out += `<text x="${W - padR}" y="${(Number(Y(g.ftp)) - 4).toFixed(1)}" text-anchor="end" fill="#eab308" font-size="9.5" font-weight="800">Goal ${g.ftp} W</text>`;
    const today = goalDay(g);
    if (today >= 0 && today <= g.span) out += `<line x1="${X(today)}" x2="${X(today)}" y1="${padT}" y2="${padT + ih}" stroke="var(--text-3)" stroke-width="1" stroke-dasharray="1 3"/>`;
    out += `<polyline points="${pts.map((p) => `${X(p.d)},${Y(p.w)}`).join(' ')}" fill="none" stroke="#eab308" stroke-width="2" stroke-linejoin="round"/>`;
    out += pts.map((p) => `<circle cx="${X(p.d)}" cy="${Y(p.w)}" r="3.2" fill="#eab308"/>`).join('');
    return `<div class="chart-wrap"><svg viewBox="0 0 ${W} ${H}" aria-hidden="true">${out}</svg></div>`;
  }
  function goalCardHTML() {
    const g = goalOf(), pr = prefs();
    if (!g) {
      return `<div class="card rd-goal"><div class="card-head"><h2>🎯 Long-term goal</h2><span class="sub">FTP roadmap</span></div>
        <p class="tiny muted">Set an FTP goal and a deadline (say 300 W in 2–3 years). This card charts where you should be every 6 weeks, shows whether each test puts you ahead or behind, and tells you how much to ride each week in each phase.</p>
        <button class="btn btn-block" data-action="ride-goal" style="margin-top:10px">Set goal</button></div>`;
    }
    const head = `<div class="card-head"><h2>🎯 ${g.ftp} W goal</h2><span class="sub">${goalYears(g)} yr · by ${monthYear(g.by)} <button class="chip" data-action="ride-goal">Edit</button></span></div>`;
    if (!g.base) {
      return `<div class="card rd-goal">${head}<p class="tiny muted">Take an FTP test first (about 25 min) to set the starting point; the roadmap starts that day. ${g.ftp} W ≈ ${(g.ftp / kg()).toFixed(1)} W/kg (at your current ${kg()} kg).</p>
        <button class="btn btn-primary btn-block" data-action="ride-open" data-k="ramp" style="margin-top:10px">Take the FTP test</button></div>`;
    }
    const day = goalDay(g), last = lastTest();
    const now = pr.ftp || g.base;
    const c = RC.goalCheck(g, day, now);
    const nextIso = last && last.date ? V.addDays(last.date, RC.RETEST_DAYS) : V.todayISO();
    const nextIn = Math.max(0, V.Training.diffDays(nextIso, V.todayISO()));
    const nextPlan = RC.goalAt(g, goalDay(g, nextIso < V.todayISO() ? V.todayISO() : nextIso));
    const years = [];
    for (let y = 1; y * 365 < g.span - 30; y++) years.push(`End of year ${y} ≈ <b>${RC.goalAt(g, y * 365)}</b>`);
    years.push(`${monthYear(g.by)} <b>${g.ftp}</b>`);
    const ph = RC.goalPhase(g, day), load = rideLoad();
    const enough = load.hours >= ph.hours[0];
    return `<div class="card rd-goal">${head}
      <div class="rd-goal-bar"><i style="width:${Math.round(c.share * 100)}%"></i></div>
      <div class="rd-goal-ends"><span>Start ${g.base} W</span><b>Now ${now} W · ${Math.round(c.share * 100)}%</b><span>${g.ftp} W</span></div>
      <p class="rd-goal-line">Plan for today ≈ <b>${c.plan} W</b>, you're at ${now} W → ${goalState(c)}</p>
      <p class="rd-goal-line">Next test ${nextIn ? `in ${nextIn} day${nextIn === 1 ? '' : 's'} (${nextIso.slice(5).replace('-', '/')})` : 'due now'} · plan ≈ <b>${nextPlan} W</b></p>
      ${goalSVG(g)}
      <p class="tiny muted rd-goal-ms">${years.join(' · ')}</p>
      <div class="rd-phase">
        <div><b>Now: ${ph.zh}</b> · ride ${ph.hours[0]}–${ph.hours[1]} h a week (about ${ph.rides} rides) · trainer TSS ${ph.tss[0]}–${ph.tss[1]} a week</div>
        <div class="tiny muted">${ph.how}</div>
        <div class="tiny" style="margin-top:4px">Last 4 weeks: <b>${load.hours}</b> h a week · TSS <b>${load.tss}</b> → ${enough ? '<b style="color:var(--good)">enough</b>' : `<b style="color:var(--warn)">${Math.round((ph.hours[0] - load.hours) * 10) / 10} h short</b>`}</div>
      </div>
    </div>`;
  }
  function openGoal(from) {
    const g0 = (Store.profile.ride || {}).goal || null;
    let Y = g0 ? goalYears(g0) : 3;
    if (![2, 2.5, 3].includes(Y)) Y = 3;
    const back = () => { if (from === 'home') open(); else { UI().closeSheet(); UI().render(); } };
    const vsFtp = (w) => { const d = Math.round((w / prefs().ftp - 1) * 100); return d >= 0 ? `${d}% above your current FTP` : `${-d}% below your current FTP`; };
    const wkg = (w) => (w > 0 ? `${w} W ≈ ${(w / kg()).toFixed(2)} W/kg (at ${kg()} kg)${prefs().ftp ? ` · ${vsFtp(w)}` : ''}` : '');
    UI().openSheet(`
      <h3>🎯 Long-term goal · FTP</h3>
      <div class="sheet-sub">Counted from the day you set it (or the first test after that). FTP rises fastest in the first year and slows as you near the goal. Test every 6 weeks and adjust against the roadmap.</div>
      <div class="field"><label>Goal FTP (W)</label><input type="number" inputmode="numeric" id="ge-w" value="${g0 ? g0.ftp : 300}"></div>
      <div class="field"><label>Timeframe</label><div class="seg" id="ge-y">${[2, 2.5, 3].map((y) => `<button class="seg-b ${Y === y ? 'on' : ''}" data-y="${y}">${y} yr</button>`).join('')}</div></div>
      <p class="tiny muted" id="ge-wkg">${wkg(g0 ? g0.ftp : 300)}</p>
      <div class="btn-row">${g0 ? '<button class="btn btn-block btn-danger" id="ge-del">Clear</button>' : ''}<button class="btn btn-block" id="ge-back">Back</button><button class="btn btn-primary btn-block" id="ge-save">Save</button></div>`, (sheet) => {
      const inp = $('#ge-w', sheet);
      inp.addEventListener('input', () => { $('#ge-wkg', sheet).textContent = wkg(Math.round(Number(inp.value))); });
      sheet.querySelectorAll('#ge-y [data-y]').forEach((b) => b.addEventListener('click', () => {
        Y = Number(b.dataset.y);
        sheet.querySelectorAll('#ge-y [data-y]').forEach((x) => x.classList.toggle('on', x === b));
        UI().haptic();
      }));
      $('#ge-back', sheet).addEventListener('click', back);
      const del = $('#ge-del', sheet);
      let armed = false;
      if (del) del.addEventListener('click', () => {
        if (!armed) { armed = true; del.textContent = 'Clear goal?'; return; }
        setRide({ goal: null }); back();
      });
      $('#ge-save', sheet).addEventListener('click', () => {
        const w = Math.round(Number(inp.value));
        if (!(w >= 100 && w <= 600)) { UI().toast('Goal FTP should be between 100 and 600 W', 'warn'); return; }
        // editing keeps the day it was first set, so the roadmap keeps its start
        const set = g0 && g0.set ? g0.set : V.todayISO();
        setRide({ goal: { ftp: w, set, by: V.addDays(set, Math.round(Y * 365.25)) } });
        UI().toast(`Goal saved · ${w} W · ${Y} yr`);
        back();
      });
    });
  }
  const isoOf = (ms) => V.isoFromDate(new Date(ms));

  // every saved trainer ride, newest first
  function allRides(days) {
    const out = [];
    const since = V.addDays(V.todayISO(), -(days || 3650));
    Object.keys(Store.state.logs).sort().reverse().forEach((d) => {
      if (d < since) return;
      (Store.state.logs[d].indoor || []).slice().reverse().forEach((r) => out.push(Object.assign({ date: d }, r)));
    });
    return out;
  }
  function weekCount(iso) {
    const n = { z2: 0, tempo: 0, z5: 0, ramp: 0 };
    V.Training.weekDates(iso).forEach((d) => ((Store.state.logs[d] || {}).indoor || []).forEach((r) => { if (n[r.wk] != null) n[r.wk]++; }));
    return n;
  }
  // today's pick follows the plan's cardio day: no FTP → test; tempo → Tempo, intervals → Zone 5 (once a
  // week each — a second hard ride that week falls back to Zone 2); easy / long / anything else → Zone 2
  function suggest(iso) {
    if (flareOn(iso)) return 'z2';
    if (!prefs().ftp) return 'ramp';
    const dp = V.Training.dayPlan(iso, Store.profile, Store.getLog(iso));
    const wc = weekCount(iso);
    const k = dp.type === 'cardio' ? dp.cardio.kind : '';
    if (k === 'tempo' && !wc.tempo) return 'tempo';
    if (k === 'intervals' && wc.z5 + wc.ramp === 0) return 'z5';
    return 'z2';
  }
  // Zone 2 length: the plan's ride minutes on a cardio day, else the last one chosen; 20 min in a flare
  function defaultMin(iso) {
    if (flareOn(iso)) return 20;
    const dp = V.Training.dayPlan(iso, Store.profile, Store.getLog(iso));
    if (dp.type === 'cardio' && dp.cardio.mode === 'ride' && dp.cardio.min) {
      return RC.DUR.reduce((b, m) => (Math.abs(m - dp.cardio.min) < Math.abs(b - dp.cardio.min) ? m : b), RC.DUR[0]);
    }
    return prefs().z2Min;
  }
  function workoutFor(kind, min, iso) {
    const pr = prefs();
    if (kind === 'ramp') return RC.rampWorkout(pr.ftp || RC.estFtp(kg()));
    if (kind === 'z5') return RC.z5Workout(pr.levels.z5, ftpRef());
    if (kind === 'tempo') return RC.tempoWorkout(pr.levels.tempo, ftpRef());
    // a flare ride is the bottom of Zone 2 and never moves the level
    return RC.z2Workout(flareOn(iso) ? 1 : pr.levels.z2, min, ftpRef());
  }

  /* ------------------------------ workout graph ------------------------------ */
  // blocks [{ sec, f0, f1 }] (fractions of ref) drawn Zwift-style: one bar per step in its
  // zone colour (ramps sliced every 30 s), the ridden power as a line, a cursor for "now"
  function blocksOf(w, bias, upto) {
    return w.steps.slice(0, upto || w.steps.length).map((s) => {
      const b = s.part === 'ramp' ? 1 : (bias || 1);
      return { sec: s.sec, f0: s.lo * b, f1: s.hi * b };
    });
  }
  // targets recorded every `per` seconds → blocks, equal neighbours merged
  function blocksOfTg(tg, ref, per) {
    per = per || 5;
    const out = [];
    tg.forEach((v) => {
      const f = ref > 0 ? v / ref : 0, last = out[out.length - 1];
      if (last && Math.abs(last.f0 - f) < 1e-9) last.sec += per; else out.push({ sec: per, f0: f, f1: f });
    });
    return out;
  }
  // the live graph: the targets actually ridden (skips and ± intensity included), then the rest
  // of this step and the steps ahead — a test shows only its next few stages
  function liveBlocks() {
    const st = step();
    const k = st.part === 'ramp' ? 1 : S.bias;
    const into = Math.min(1, S.into / st.sec);
    const out = blocksOfTg(S.smp.tg, S.ref, 1);
    out.push({ sec: st.sec - S.into, f0: (st.lo + (st.hi - st.lo) * into) * k, f1: st.hi * k });
    let ahead = S.w.steps.slice(S.i + 1);
    if (S.kind === 'ramp') ahead = st.part === 'cool' ? [] : ahead.filter((x) => x.part === 'ramp').slice(0, st.part === 'warm' ? 12 : 3);
    ahead.forEach((x) => { const b = x.part === 'ramp' ? 1 : S.bias; out.push({ sec: x.sec, f0: x.lo * b, f1: x.hi * b }); });
    return out;
  }
  function graphSVG(blocks, o) {
    o = Object.assign({ w: 340, h: 110, ref: 200, trace: null, hr: null, cursor: null }, o);
    const total = o.total || blocks.reduce((s, b) => s + b.sec, 0) || 1;
    let fmax = 1.2;
    blocks.forEach((b) => { fmax = Math.max(fmax, b.f0, b.f1); });
    (o.trace || []).forEach((w) => { fmax = Math.max(fmax, Math.min(2.5, w / o.ref)); });
    fmax *= 1.08;
    const X = (t) => ((t / total) * o.w).toFixed(1);
    const Y = (f) => (o.h - (Math.max(0, f) / fmax) * (o.h - 4)).toFixed(1);
    let t = 0, body = '', bars = '';
    blocks.forEach((b) => {
      const n = b.f0 === b.f1 ? 1 : Math.max(1, Math.ceil(b.sec / 30));
      for (let k = 0; k < n; k++) {
        const a = t + (b.sec * k) / n, z = t + (b.sec * (k + 1)) / n;
        const fa = b.f0 + ((b.f1 - b.f0) * k) / n, fz = b.f0 + ((b.f1 - b.f0) * (k + 1)) / n;
        bars += `<path d="M${X(a)} ${o.h}L${X(a)} ${Y(fa)}L${X(z)} ${Y(fz)}L${X(z)} ${o.h}Z" fill="${RC.zoneOf((fa + fz) / 2).color}"/>`;
      }
      t += b.sec;
    });
    // one group, crisp edges: second-by-second targets would otherwise show hairline seams
    body += `<g shape-rendering="crispEdges" opacity="${o.trace ? 0.5 : 0.92}">${bars}</g>`;
    // FTP line
    body += `<line x1="0" x2="${o.w}" y1="${Y(1)}" y2="${Y(1)}" stroke="var(--text-3)" stroke-dasharray="2 4" stroke-width="1" vector-effect="non-scaling-stroke"/>`;
    if (o.hr && o.hr.some((h) => h > 0)) {
      const pts = o.hr.map((h, i) => (h > 0 ? `${X(i * 5 + 2.5)},${(o.h - ((h - 50) / 150) * (o.h - 4)).toFixed(1)}` : null)).filter(Boolean);
      body += `<polyline points="${pts.join(' ')}" fill="none" stroke="#fb7185" stroke-width="1.2" opacity="0.85" vector-effect="non-scaling-stroke"/>`;
    }
    if (o.trace && o.trace.length > 1) {
      body += `<polyline points="${o.trace.map((w, i) => `${X(i * 5 + 2.5)},${Y(w / o.ref)}`).join(' ')}" fill="none" stroke="var(--text)" stroke-width="1.4" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>`;
    }
    if (o.cursor != null) body += `<line x1="${X(o.cursor)}" x2="${X(o.cursor)}" y1="0" y2="${o.h}" stroke="var(--text)" stroke-width="2" vector-effect="non-scaling-stroke"/>`;
    return `<svg class="rd-svg" viewBox="0 0 ${o.w} ${o.h}" preserveAspectRatio="none" aria-hidden="true">${body}</svg>`;
  }

  /* ------------------------------ home sheet ------------------------------ */
  let H = null;   // { kind, min } while the home sheet is open
  function open(kind) {
    if (S) { showLive(); return; }
    const iso = V.todayISO();
    const fl = flareOn(iso);
    H = { kind: kind && KINDS[kind] && !(fl && kind !== 'z2') ? kind : suggest(iso), min: defaultMin(iso), bias: 1, confirmStop: false };
    UI().openSheet(`<div class="rd-home" id="rdh">${homeInner()}</div>`, mountHome, { cls: 'tall' });
    barCheck();
  }
  function devRow(kind) {
    const st = BLE.status(kind), sup = BLE.support();
    const known = BLE.remembered()[kind];
    const isT = kind === 'trainer';
    const title = st.state === 'on' || st.state === 'lost' ? esc(st.name) : isT ? 'Trainer' : 'Heart rate (optional)';
    let sub, act;
    if (st.state === 'on') {
      sub = isT ? `${BLE.PROTO[st.proto] || ''} · <span id="rdh-pw">—</span>${st.err ? ` · <b style="color:var(--warn)">${esc(st.err)}</b>` : ''}` : '<span id="rdh-hr">—</span>';
      act = `<button class="chip" data-rd="drop" data-k="${kind}">Disconnect</button>`;
    } else if (st.state === 'connecting') {
      sub = 'Connecting…'; act = '';
    } else if (st.state === 'lost') {
      sub = 'Disconnected · reconnecting…'; act = `<button class="chip" data-rd="drop" data-k="${kind}">Disconnect</button>`;
    } else {
      sub = isT ? 'Wahoo KICKR · any FTMS smart trainer' : 'HR strap · or WHOOP with "Broadcast Heart Rate" on';
      act = !sup.ok ? '' : known
        ? `<button class="chip on" data-rd="known" data-k="${kind}">Connect ${esc(known.name)}</button><button class="chip" data-rd="pick" data-k="${kind}">Search</button>`
        : `<button class="chip ${isT ? 'on' : ''}" data-rd="pick" data-k="${kind}">Connect</button>`;
    }
    return `<div class="rd-dev ${st.state}">
      <span class="rd-dot"></span>
      <div class="rd-dev-b"><b>${isT ? BIKE : '❤️'} ${title}</b><span>${sub}</span></div>
      <div class="rd-dev-act">${act}</div>
    </div>`;
  }
  function kindTile(k, pr, fl) {
    const locked = fl && k !== 'z2';
    let sub;
    if (k === 'z2') sub = `Lv ${fl ? 1 : pr.levels.z2} · ${Math.round(RC.z2Pct(fl ? 1 : pr.levels.z2) * ftpRef())} W`;
    else if (k === 'z5' || k === 'tempo') { const [reps, work] = repRow(k, pr.levels[k]); sub = `Lv ${pr.levels[k]} · ${reps}×${RC.fmtLen(work)}`; }
    else sub = pr.ftp ? (retestDue() ? 'Retest due' : `${testAge()}d ago`) : 'Start here';
    return `<button class="rd-kind ${H.kind === k ? 'on' : ''} ${locked ? 'locked' : ''}" data-rd="kind" data-v="${k}" style="--kc:${KINDS[k].color}" ${locked ? 'disabled' : ''}>
      <b>${KINDS[k].short}</b><span>${locked ? 'Off in a flare' : sub}</span></button>`;
  }
  // b = the ± intensity: the watts and % FTP below are the ones that will be ridden
  function howText(w, iso, b) {
    const z = V.Training.zones(Store.profile, 'ride');
    const k = b || 1;
    const P = (f) => Math.round(f * k * w.ref), pc = (f) => Math.round(f * k * 100);
    if (w.kind === 'z2') {
      const W = P(w.pct);
      return flareOn(iso)
        ? `Back flare: easy ${W} W only (the bottom of Zone 2). Ride only if sitting doesn't hurt; 10–20 min is enough; stop if pain radiates. Raise the handlebars and lean slightly forward.`
        : `${w.min} min, main set locked at ${pc(w.pct)}% FTP ≈ <b>${W} W</b>. ERG sets the resistance, you just pedal: cadence 85–95, able to talk in full sentences; heart-rate guide Zone 2 ${z.z2[0]}–${z.z2[1]}.`;
    }
    if (w.kind === 'tempo') {
      return `${w.reps} × ${RC.fmtLen(w.work)} @ ${pc(w.pct)}% ≈ <b>${P(w.pct)} W</b>, with ${RC.fmtLen(w.rest)} of easy spinning at ${P(0.55)} W between. Tempo = somewhat hard, short sentences only (the ride twin of a tempo run); cadence 85–95, stay seated; heart-rate guide for tempo ${z.tempo[0]}–${z.tempo[1]}.`;
    }
    if (w.kind === 'z5') {
      return `${w.reps} × ${RC.fmtLen(w.work)} @ ${pc(w.pct)}% ≈ <b>${P(w.pct)} W</b>, with ${RC.fmtLen(w.rest)} of easy spinning at ${P(0.5)} W between. Stay seated the whole time, no standing efforts (standing arches the lower back); a cadence of 90+ makes each pedal stroke lighter.`;
    }
    const first = w.steps.find((s) => s.part === 'ramp'), wu = w.steps[0];
    return `5 min warm-up ${P(wu.lo)} → ${P(wu.hi)} W, then from <b>${Math.round(first.lo * w.ref)} W</b> +${w.stepW} W every minute until you can't turn the pedals — the test ends itself when cadence drops below 55, or tap "Maxed out" any time. FTP = 75% of your best 1-minute power. Stay seated throughout.`;
  }
  /* ------------------------------ ± intensity ------------------------------ */
  // the same control before the start (data-rd) and in the live ride (data-rl): − [103% · Max
  // 212 W] +. A step repaints only its numbers, so a held button stays under the finger.
  // a test scales only its warm-up and cool-down, so its numbers are the warm-up's
  const biasTop = (fl, kind) => (fl ? 1 : kind === 'ramp' ? RC.BIAS.test : RC.BIAS.max);
  const clampB = (b, fl, kind) => RC.clampBias(b, fl, biasTop(fl, kind));
  const peakTxt = (b, w) => (w.kind === 'ramp'
    ? `Warm-up max ${RC.peakW({ ref: w.ref, steps: w.steps.filter((x) => x.part === 'warm') }, b)} W` : `Max ${RC.peakW(w, b)} W`);
  const bvHTML = (b, w) => {
    const pct = Math.round(b * 100);
    return `<b class="${pct !== 100 ? 'chg' : ''}">${pct}%</b><small>${peakTxt(b, w)}</small>`;
  };
  function biasHTML(attr, b, w, fl) {
    const off = (d) => (d < 0 ? b <= RC.BIAS.min : b >= biasTop(fl, w.kind)) ? ' off' : '';
    return `<div class="rd-bias" data-bias>
      <button class="chip rd-bb${off(-1)}" data-${attr}="bias" data-d="-1" aria-label="Intensity −1%">−</button>
      <span class="rd-bv" aria-live="polite">${bvHTML(b, w)}</span>
      <button class="chip rd-bb${off(1)}" data-${attr}="bias" data-d="1" aria-label="Intensity +1%">+</button>
    </div>`;
  }
  // (the pre-ride Reset sits by the label, away from the ± buttons, so nothing moves under a finger)
  function paintBias(root, b, w, fl) {
    const box = root && root.querySelector('[data-bias]');
    if (!box) return;
    box.querySelector('.rd-bv').innerHTML = bvHTML(b, w);
    box.querySelectorAll('.rd-bb').forEach((x) => x.classList.toggle('off', Number(x.dataset.d) < 0 ? b <= RC.BIAS.min : b >= biasTop(fl, w.kind)));
    const r0 = root.querySelector('.rd-b0');
    if (r0) r0.hidden = Math.round(b * 100) === 100;
  }
  // press and hold to keep stepping, like Zwift's buttons: one step on the press, then ~8 a second
  // after 0.4 s, until the finger lifts. A keyboard press (a click with no pointer) steps once.
  let holdT = null, holdI = null;
  const holdStop = () => { clearTimeout(holdT); clearInterval(holdI); holdT = holdI = null; };
  ['pointerup', 'pointercancel', 'blur'].forEach((ev) => window.addEventListener(ev, holdStop));
  function holdStep(root, sel, fn) {
    root.addEventListener('pointerdown', (e) => {
      const b = e.target.closest(sel);
      if (!b || e.button > 0) return;
      e.preventDefault();
      holdStop();
      const d = Number(b.dataset.d);
      fn(d);
      holdT = setTimeout(() => { holdI = setInterval(() => (b.isConnected ? fn(d) : holdStop()), 120); }, 400);
    });
    root.addEventListener('click', (e) => { const b = e.target.closest(sel); if (b && e.detail === 0) fn(Number(b.dataset.d)); });
  }
  function homeBias(d, to) {
    if (!H) return;
    const iso = V.todayISO(), fl = flareOn(iso);
    const nb = clampB(to != null ? to : H.bias + d * RC.BIAS.step, fl, H.kind);
    if (nb === H.bias) return;
    H.bias = nb;
    UI().haptic();
    const w = workoutFor(H.kind, H.min, iso), root = $('#rdh');
    if (!root) return;
    paintBias(root, nb, w, fl);
    $('#rdh-how', root).innerHTML = howText(w, iso, nb);
    $('#rdh-graph', root).innerHTML = graphSVG(blocksOf(w, nb, w.kind === 'ramp' ? 1 + 16 : null), { ref: w.ref, h: 92 });
  }
  const liveBiasable = () => S && !(S.kind === 'ramp' && step().part === 'ramp');
  function liveBias(d) {
    if (!liveBiasable()) return;
    const nb = clampB(S.bias + d * RC.BIAS.step, S.flare, S.kind);
    if (nb === S.bias) return;
    S.bias = nb; S.lastTg = null;   // the next tick sends the new ERG target
    UI().haptic();
    paintLive(BLE.read(), curTarget());
    paintBias($('#rdl'), nb, S.w, S.flare);
    barTick(BLE.read(), curTarget(), true);
  }
  // a keyboard on the Mac: Page Up / Page Down (Zwift's keys) or + / −
  document.addEventListener('keydown', (e) => {
    const d = { PageUp: 1, PageDown: -1, '+': 1, '=': 1, '-': -1 }[e.key];
    if (!d || e.metaKey || e.ctrlKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test((e.target && e.target.tagName) || '')) return;
    if (S && $('#rdl')) { if (liveBiasable()) { e.preventDefault(); liveBias(d); } }
    else if (H && $('#rdh')) { e.preventDefault(); homeBias(d); }
  });

  function homeInner() {
    const iso = V.todayISO(), pr = prefs(), fl = flareOn(iso), sup = BLE.support();
    const ts = BLE.status('trainer');
    const G = goalOf();
    const w = workoutFor(H.kind, H.min, iso);
    const b = clampB(H.bias, fl, w.kind);
    const age = testAge();
    const wc = weekCount(iso);
    const upto = w.kind === 'ramp' ? 1 + 16 : null;   // the test drawn up to a likely finish
    const est = w.kind === 'ramp' ? 5 + 16 + 5 : Math.round(RC.totalSec(w) / 60);
    const lvl = w.kind === 'ramp' || (w.kind === 'z2' && fl) ? '' : `<span class="rd-lvl"><button class="chip" data-rd="lvl" data-d="-0.5" aria-label="Level down">−</button><b>Lv ${pr.levels[w.kind]}</b><button class="chip" data-rd="lvl" data-d="0.5" aria-label="Level up">+</button></span>`;
    return `
      <h3>${BIKE} Indoor trainer</h3>
      <div class="sheet-sub">ERG mode sets the resistance · levels adjust after each ride based on how it felt</div>
      ${!sup.ok ? `<p class="food-warn">${esc(sup.why)}</p>` : ''}
      <div class="rd-devs">${devRow('trainer')}${devRow('hr')}${barRowHTML()}</div>

      <div class="rd-ftp">
        <div class="rd-ftp-n"><span>FTP</span><b>${pr.ftp || '—'}</b><small>W${pr.ftp ? ` · ${wkg(pr.ftp)} W/kg` : ''}</small></div>
        <div class="rd-ftp-s">${pr.ftp ? `${lastTest() && lastTest().src === 'manual' ? 'Entered' : 'Tested'}${age != null ? ` ${age}d ago` : ''}${retestDue() ? ' · <b style="color:var(--warn)">6 weeks up, retest due</b>' : ''}` : `Not tested yet · using an estimate of ${RC.estFtp(kg())} W`}</div>
        <button class="chip" data-rd="ftp-edit">Edit</button>
        <button class="chip" data-rd="goal">🎯 ${G ? `${G.ftp} W${G.base && pr.ftp ? ` · ${Math.max(0, G.ftp - pr.ftp)} to go` : ''}` : 'Set goal'}</button>
      </div>

      <div class="rd-kinds">${['z2', 'tempo', 'z5', 'ramp'].map((k) => kindTile(k, pr, fl)).join('')}</div>

      <div class="rd-pick" style="--kc:${KINDS[w.kind].color}">
        <div class="row-between"><h4>${KINDS[w.kind].zh}</h4>${lvl}</div>
        <p class="rd-how" id="rdh-how">${howText(w, iso, b)}</p>
        <div class="rd-graph" id="rdh-graph">${graphSVG(blocksOf(w, b, upto), { ref: w.ref, h: 92 })}</div>
        <div class="rd-int">
          <span class="rd-int-l"><span>${w.kind === 'ramp' ? 'Warm-up intensity' : 'Intensity'} <button class="lnk rd-b0" data-rd="bias0" ${Math.round(b * 100) === 100 ? 'hidden' : ''}>Reset 100%</button></span><small>${fl ? 'Back flare: down only' : w.kind === 'ramp' ? 'Scales the warm-up only · the ramp stays fixed so tests compare' : 'Scales the whole workout · adjustable mid-ride too'}</small></span>
          ${biasHTML('rd', b, w, fl)}
        </div>
        <div class="chips" style="margin-top:10px">
          <span class="chip static">⏱ ${w.kind === 'ramp' ? '~' : ''}${est} min</span>
          ${w.kind === 'z5' ? `<span class="chip static">🔥 ${Math.round((w.reps * w.work) / 60)} min hard</span>` : ''}
          ${w.kind === 'tempo' ? `<span class="chip static">🎯 ${Math.round((w.reps * w.work) / 60)} min at tempo</span>` : ''}
          ${!pr.ftp && w.kind !== 'ramp' ? '<span class="chip static" style="color:var(--warn)">FTP is estimated</span>' : ''}
        </div>
        ${w.kind === 'z2' ? `<div class="seg rd-dur">${RC.DUR.map((m) => `<button class="seg-b ${H.min === m ? 'on' : ''}" data-rd="min" data-v="${m}">${m}′</button>`).join('')}</div>` : ''}
      </div>

      <button class="run-go rd-go" data-rd="go" ${ts.state === 'on' ? '' : 'disabled'} style="--kc:${KINDS[w.kind].color}">${ts.state === 'on' ? 'Start' : 'Connect<br>trainer'}</button>
      ${V.Native.isNative && !V.Native.getServerUrl() ? '<p class="tiny rd-solo">This device isn\'t connected to a server yet: FTP, levels and rides are stored on this device only. Add a server address under "Me → Server address" so your phone and tablet share one copy.</p>' : ''}
      <p class="tiny muted rd-week">Trainer this week: Zone 2 × ${wc.z2} · Tempo × ${wc.tempo} · Zone 5 × ${wc.z5}${wc.ramp ? ` · Test × ${wc.ramp}` : ''} — matching the run plan: Zone 2 = easy / long, Tempo = tempo, Zone 5 = intervals</p>
      <p class="tiny muted" style="text-align:center">${ts.state === 'on' ? 'After Start, just pedal: the clock starts with your first pedal stroke and pauses after 3 s without pedaling' : `<button class="lnk" data-rd="sim" style="font-size:13px">No trainer? Try it with the simulator first (not saved)</button>`}</p>`;
  }
  function paintHome() {
    const root = $('#rdh');
    if (!root || !H) return;
    root.innerHTML = homeInner();
    paintHomeLive();
  }
  function paintHomeLive() {
    const r = BLE.read();
    const pw = $('#rdh-pw'), hr = $('#rdh-hr');
    if (pw) pw.textContent = `${r.power != null ? r.power : '—'} W · ${r.cadence != null ? Math.round(r.cadence) : '—'} rpm`;
    if (hr) hr.textContent = r.hr ? `${r.hr} bpm` : 'Waiting for heart rate…';
  }
  async function connect(kind, how) {
    try {
      const p = BLE.open(kind, how);
      paintHome();
      await p;
      UI().haptic([10, 30]);
    } catch (e) {
      const msg = String((e && e.message) || e);
      // closing the browser's device chooser is not an error
      if (!/cancel|User cancelled|chooser/i.test(msg)) UI().toast(msg.slice(0, 140), 'warn');
    }
    paintHome();
  }
  function mountHome(sheet) {
    const root = $('#rdh', sheet);
    root.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-rd]');
      if (!b || b.disabled) return;
      const act = b.dataset.rd;
      if (act === 'bias') return;   // holdStep below
      if (act === 'bias0') { homeBias(0, 1); return; }
      UI().haptic();
      if (act === 'pick' || act === 'known') connect(b.dataset.k, act);
      else if (act === 'drop') { BLE.forget(b.dataset.k); paintHome(); }
      else if (act === 'sim') { await connect('trainer', 'sim'); await connect('hr', 'sim'); }
      else if (act === 'kind') { if (H.kind !== b.dataset.v) H.bias = 1; H.kind = b.dataset.v; paintHome(); }
      else if (act === 'min') { H.min = Number(b.dataset.v); paintHome(); }
      else if (act === 'lvl') {
        const pr = prefs();
        const k = H.kind;
        setRide({ levels: Object.assign({}, pr.levels, { [k]: RC.clampLvl(pr.levels[k] + Number(b.dataset.d)) }) });
        paintHome();
      } else if (act === 'bar-on' || act === 'bar-off') { setBarPref(act === 'bar-on'); paintHome(); if (act === 'bar-on') barCheck(); }
      else if (act === 'bar-perm') { const p = barP(); if (p) p.openOverlaySettings().catch(() => UI().toast("Couldn't open settings: go to Settings → Apps → Vital → Display over other apps", 'warn')); }
      else if (act === 'ftp-edit') openFtpEdit();
      else if (act === 'goal') openGoal('home');
      else if (act === 'go') start();
    });
    holdStep(root, '[data-rd="bias"]', (d) => homeBias(d));
    const off = BLE.onChange(paintHome);
    const iv = setInterval(paintHomeLive, 1000);
    paintHomeLive();
    UI().App._sheetCleanup = () => { clearInterval(iv); off(); H = null; };
  }
  function openFtpEdit() {
    const pr = prefs();
    UI().openSheet(`
      <h3>Enter FTP</h3>
      <div class="sheet-sub">You can bring over an FTP from Zwift / Wahoo SYSTM / TrainerRoad. The next ramp test will replace it.</div>
      <div class="field"><label>FTP (W)</label><input type="number" inputmode="numeric" id="fe-w" value="${pr.ftp || ''}" placeholder="${RC.estFtp(kg())}"></div>
      <div class="btn-row"><button class="btn btn-block" id="fe-back">Back</button><button class="btn btn-primary btn-block" id="fe-save">Save</button></div>`, (sheet) => {
      $('#fe-back', sheet).addEventListener('click', () => open());
      $('#fe-save', sheet).addEventListener('click', () => {
        const w = Math.round(Number($('#fe-w', sheet).value));
        if (!(w >= 60 && w <= 600)) { UI().toast('FTP should be between 60 and 600 W', 'warn'); return; }
        saveFtp(w, null, 'manual');
        open();
      });
    });
  }
  function saveFtp(ftp, map, src, date) {
    const pr = prefs();
    const tests = pr.tests.concat([{ date: date || V.todayISO(), ftp, map: map || null, src }]).slice(-60);
    setRide({ ftp, tests, levels: RC.levelsAfterFtp(pr.levels, pr.ftp, ftp) });
  }

  /* ------------------------------ beat music ------------------------------ */
  // Looped beat tracks (scripts/ride-music.mjs → public/audio/ride): one pedal down-stroke per beat,
  // so 180 BPM = 90 rpm and 190 BPM = 95 rpm. Web Audio loops them on the beat grid (loopStart /
  // loopEnd from tracks.json), so the loop has no gap and never skips a beat, and playbackRate
  // nudges a track to its label tempo. On / off and the track per tempo are remembered per device.
  // A track with `yt` instead of `src` is a 180 BPM mix on YouTube (see ytMount below).
  const MUSIC_KEY = 'vital:ride-music';
  let tracksP = null, music = null;   // music: { t, src, g } while a track is on
  const bufs = {};
  const musicPref = () => { try { return JSON.parse(localStorage.getItem(MUSIC_KEY) || 'null') || {}; } catch (e) { return {}; } };
  const setMusicPref = (p) => { try { localStorage.setItem(MUSIC_KEY, JSON.stringify(Object.assign(musicPref(), p))); } catch (e) {} };
  const loadTracks = () => (tracksP = tracksP || fetch('audio/ride/tracks.json').then((r) => r.json()).catch(() => { tracksP = null; return []; }));
  // Zone 5 → 190 (95 rpm), everything else → 180 (90 rpm); the last track picked at that tempo first
  function trackFor(list, kind) {
    const bpm = kind === 'z5' ? 190 : 180;
    return list.find((t) => t.id === musicPref()['t' + bpm]) || list.find((t) => t.bpm === bpm) || list[0] || null;
  }
  async function musicPlay(t) {
    musicStop();
    if (t && t.yt) { music = { t, at: (musicPref().yt || {})[t.yt] || 0, dur: 0 }; ytMount(); return; }
    const ctx = UI().audioCtx();
    if (!ctx || !t) return;
    const me = music = { t };
    // one decoded track at a time: five minutes of stereo is ~120 MB of samples
    Object.keys(bufs).forEach((k) => { if (k !== t.id) delete bufs[k]; });
    try {
      if (!bufs[t.id]) bufs[t.id] = fetch(t.src).then((r) => r.arrayBuffer()).then((b) => new Promise((ok, no) => ctx.decodeAudioData(b, ok, no)));
      const buf = await bufs[t.id];
      if (music !== me) return;   // switched or stopped while it loaded
      const src = ctx.createBufferSource(), g = ctx.createGain();
      src.buffer = buf;
      src.loop = true;
      src.loopStart = t.loopStart || 0;
      src.loopEnd = t.loopEnd > src.loopStart ? Math.min(t.loopEnd, buf.duration) : buf.duration;
      src.playbackRate.value = t.real > 0 ? t.bpm / t.real : 1;
      g.gain.value = S && S.paused ? 0 : 0.55;   // under the step beeps
      src.connect(g);
      g.connect(ctx.destination);
      src.start();
      me.src = src; me.g = g;
    } catch (e) {
      bufs[t.id] = null;
      if (music === me) music = null;
      UI().toast("Beat music didn't load", 'warn');
      if (S) paintLive(BLE.read(), curTarget(), true);
    }
  }
  function musicStop() {
    if (music && music.src) { try { music.src.stop(); } catch (e) {} }
    ytSaveAt();
    music = null;
    ytMount();
  }
  const musicMute = (on) => {
    if (music && music.g) music.g.gain.value = on ? 0 : 0.55;
    if (music && music.t.yt) ytDo(on ? 'pauseVideo' : 'playVideo');
  };

  // A YouTube mix as the beat music. YouTube's own embedded player plays it in a box on the live screen
  // (kept visible, as its terms ask): nothing is downloaded, it needs the network, and YouTube may show
  // its ads. Vital only talks to the frame by postMessage — pause / play with the ride, and where the
  // video has got to — so none of YouTube's script runs in this page. The place in the hour-long mix is
  // remembered per video: the next ride carries on instead of starting on the first song again.
  const YT_ORIGIN = 'https://www.youtube-nocookie.com';
  const ytFrame = () => { const b = $('#rdl-yt'); return (b && b.firstElementChild) || null; };
  function ytSend(msg) {
    const f = ytFrame();
    if (f && f.contentWindow) { try { f.contentWindow.postMessage(JSON.stringify(msg), YT_ORIGIN); } catch (e) {} }
  }
  const ytDo = (func) => ytSend({ event: 'command', func, args: [] });
  function ytSaveAt() {
    if (!music || !music.t.yt || !(music.at > 0)) return;
    const over = music.dur > 0 && music.at > music.dur - 90;   // inside the last song: start over next time
    setMusicPref({ yt: Object.assign({}, musicPref().yt, { [music.t.yt]: over ? 0 : Math.floor(music.at) }) });
  }
  // after every full repaint: the box belongs to the live sheet, which is rebuilt each time it is reopened
  function ytMount() {
    const box = $('#rdl-yt'), root = $('#rdl');
    if (!box || !root) return;
    const id = music && music.t.yt;
    root.classList.toggle('has-yt', !!id);
    box.hidden = !id;
    if (!id) { box.textContent = ''; delete box.dataset.v; return; }
    if (box.dataset.v === id && box.firstElementChild) return;
    box.dataset.v = id;
    const q = new URLSearchParams({
      autoplay: S && S.paused ? '0' : '1', playsinline: '1', rel: '0', enablejsapi: '1', loop: '1', playlist: id,
      start: String(Math.floor(music.at || 0)), origin: location.origin,
    });
    const f = document.createElement('iframe');
    f.src = `${YT_ORIGIN}/embed/${id}?${q}`;
    f.allow = 'autoplay; encrypted-media';
    f.referrerPolicy = 'strict-origin-when-cross-origin';   // YouTube refuses an embed that sends no referrer
    f.title = music.t.zh;
    // ask the player to report its state (the same handshake YouTube's iframe API script does)
    f.addEventListener('load', () => { const hi = () => ytSend({ event: 'listening', id: 1, channel: 'widget' }); hi(); setTimeout(hi, 1500); });
    box.textContent = '';
    box.appendChild(f);
  }
  window.addEventListener('message', (e) => {
    const f = ytFrame();
    if (e.origin !== YT_ORIGIN || !music || !music.t.yt || !f || e.source !== f.contentWindow) return;
    let d = e.data;
    if (typeof d === 'string') { try { d = JSON.parse(d); } catch (err) { return; } }
    const info = d && d.info;
    if (!info) return;
    if (typeof info.currentTime === 'number') music.at = info.currentTime;
    if (info.duration > 0) music.dur = info.duration;
  });
  async function musicNext() {
    const list = await loadTracks();
    if (!list.length) { UI().toast('No beat music files', 'warn'); return; }
    const i = music ? list.findIndex((t) => t.id === music.t.id) : -1;
    const t = music ? list[(i + 1) % list.length] : trackFor(list, S && S.kind);
    setMusicPref({ on: true, ['t' + t.bpm]: t.id });
    await musicPlay(t);
  }
  function musicHTML() {
    if (!music) return `<div class="rd-music"><button class="chip" data-rl="music">♪ Beat music</button><span class="tiny muted">One pedal stroke per beat · ${S && S.kind === 'z5' ? '190 = 95' : '180 = 90'} rpm</span></div>`;
    const t = music.t;
    return `<div class="rd-music"><button class="chip on" data-rl="music">♪ ${t.bpm} · ${esc(t.zh)}</button><span class="tiny muted">= ${t.rpm} rpm</span><button class="chip" data-rl="music-off" aria-label="Turn music off">Off</button></div>`;
  }

  /* ------------------------------ floating bar (Android) ------------------------------ */
  // RideBarPlugin.java: from the start of a ride a foreground service keeps it alive (Samsung's
  // battery manager would otherwise freeze the app behind YouTube), the notification carries
  // −1% / ❚❚ / +1%, and once Vital is behind another app a floating bar shows target, power and
  // time left with the same buttons. The numbers go out once a second; taps come back here as
  // 'control', so this file stays the only place that runs the ride. Off switch per device.
  const BAR_KEY = 'vital:ride-bar';
  const barP = () => (V.Native.isNative && V.Native.platform === 'android' && window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.RideBar) || null;
  const barPref = () => { try { return localStorage.getItem(BAR_KEY) !== 'off'; } catch (e) { return true; } };
  const setBarPref = (on) => { try { localStorage.setItem(BAR_KEY, on ? 'on' : 'off'); } catch (e) {} };
  let bar = null;            // { bg, sec, key, subs } while a ride runs; bg = Vital is behind another app
  let barOverlay = null;     // "Display over other apps" allowed? (null = not asked yet)
  async function barStart() {
    const p = barP();
    if (!p) return;
    const me = bar = { bg: false, sec: -1, key: '', subs: [] };
    try {
      me.subs.push(await p.addListener('control', (e) => barControl(e && e.act)));
      me.subs.push(await p.addListener('visible', (e) => { me.bg = !(e && e.on); }));
      // behind another app Chrome slows a page's timers to once a minute; the native beat keeps the clock
      me.subs.push(await p.addListener('beat', () => { if (S && bar === me) { BLE.pump(); tick(); } }));
      const st = await p.start({ title: 'Trainer', overlay: barPref() });   // the step line already says Zone 5 · Interval 2 …
      barOverlay = !!(st && st.overlay);
    } catch (e) {}
    if (bar !== me) { me.subs.forEach((x) => { try { x.remove(); } catch (e) {} }); return; }   // the ride ended meanwhile
    if (S) barTick(BLE.read(), curTarget(), true);
  }
  // finished: the ride ended (behind another app the bar then says "Ride done" until Vital is opened)
  function barEnd(finished) {
    const p = barP(), b = bar;
    bar = null;
    if (!p || !b) return;
    try { p.stop({ finished: !!finished }); } catch (e) {}
    b.subs.forEach((x) => { try { x.remove(); } catch (e) {} });
  }
  function barState(r, tg) {
    const st = step(), nx = S.w.steps[S.i + 1], ts = BLE.status('trainer'), can = liveBiasable();
    return {
      color: KINDS[S.kind].color, zc: RC.zoneW(tg, S.ftp || S.ref).color,
      tg, pw: r.power != null ? Math.round(r.power) : null, cad: r.cadence != null ? Math.round(r.cadence) : null, hr: r.hr || 0,
      step: S.paused ? '⏸ Paused' : S.auto ? (S.sec === 0 ? 'Start pedaling to start the clock' : 'Stopped · pedal to resume')
        : stepLabel(st).startsWith(KINDS[S.kind].short) ? stepLabel(st) : `${KINDS[S.kind].short} · ${stepLabel(st)}`,
      left: RC.fmtClock(st.sec - S.into),
      next: nx && st.part !== 'ramp' ? `Next ${RC.fmtClock(nx.sec)} · ${RC.stepTarget(nx, 0, S.ref, S.bias)} W` : '',
      bias: can ? Math.round(S.bias * 100) : null, peak: can ? peakTxt(S.bias, S.w) : '',
      biasMin: S.bias <= RC.BIAS.min, biasMax: S.bias >= biasTop(S.flare, S.kind),
      limit: S.kind === 'ramp' && st.part === 'ramp', paused: S.paused,
      warn: S.demo ? '' : ts.state === 'lost' ? 'Trainer disconnected · reconnecting…' : ts.state !== 'on' ? 'Trainer not connected' : '',
      si: S.i,
    };
  }
  // once a ride-second, or at once when the step / pause / intensity changes
  function barTick(r, tg, force) {
    const p = barP();
    if (!p || !bar || !S) return;
    const key = `${S.i}|${S.paused}|${S.auto}|${S.bias}`;
    if (!force && bar.sec === S.sec && bar.key === key) return;
    bar.sec = S.sec; bar.key = key;
    try { p.update(barState(r, tg)); } catch (e) {}
  }
  function barControl(act) {
    if (!S) return;
    if (act === 'minus') liveBias(-1);
    else if (act === 'plus') liveBias(1);
    else if (act === 'pause') setPaused(true);
    else if (act === 'resume') setPaused(false);
    else if (act === 'limit') endTest();
    if (S) { paintLive(BLE.read(), curTarget(), true); barTick(BLE.read(), curTarget(), true); }
  }
  async function barCheck() {
    const p = barP();
    if (!p) return;
    try { const st = await p.status(); const ok = !!(st && st.overlay); if (ok !== barOverlay) { barOverlay = ok; if (H) paintHome(); } } catch (e) {}
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden && H) barCheck(); });
  function barRowHTML() {
    if (!barP()) return '';
    const on = barPref();
    const st = !on ? '' : barOverlay === false ? 'lost' : 'on';
    const sub = !on ? "Off · switch to another app mid-ride and you won't see the ride"
      : barOverlay === false ? 'One more step: tap "Allow" → pick Vital in the list → turn on "Display over other apps"'
      : 'Floats over YouTube and other apps: target / power / time left / ± intensity / pause. Drag to move it, tap to shrink it to a pill';
    const act = !on ? '<button class="chip" data-rd="bar-on">Turn on</button>'
      : barOverlay === false ? '<button class="chip on" data-rd="bar-perm">Allow</button>' : '<button class="chip" data-rd="bar-off">Turn off</button>';
    return `<div class="rd-dev ${st}"><span class="rd-dot"></span><div class="rd-dev-b"><b>🪟 Floating bar</b><span>${sub}</span></div><div class="rd-dev-act">${act}</div></div>`;
  }

  // Behind another app Chrome freezes a silent page after ~5 min: its events stop — the trainer's
  // Bluetooth packets and the native beat alike — and the ride stalls. A page that is playing sound
  // is never frozen, so a ride plays a 20 Hz tone at −57 dBFS throughout: below what a phone speaker
  // or earbuds can reproduce or an ear can hear at that level, but above Chrome's −72 dBFS "silent"
  // line. (Android: the only platform with the floating bar; elsewhere the page is in front anyway.)
  let hum = null;
  function keepAlive(on) {
    if (on && !hum && barP()) {
      try {
        const ctx = UI().audioCtx();
        if (!ctx) return;
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.frequency.value = 20;
        g.gain.value = 0.002;
        o.connect(g); g.connect(ctx.destination); o.start();
        hum = { o, g };
      } catch (e) {}
    } else if (!on && hum) {
      try { hum.o.stop(); hum.o.disconnect(); } catch (e) {}
      hum = null;
    }
  }

  // step cues: the WebView's beeps while Vital is in front; behind another app the native tone + buzz
  function cue(kind) {
    const p = barP();
    if (bar && bar.bg && p) { try { p.cue({ kind }); } catch (e) {} return; }
    if (kind === 'tick') UI().ktTick();
    else if (kind === 'work') { UI().ktStart(); UI().ktVibrate('contract'); }
    else if (kind === 'rest') { UI().ktBeep('rest'); UI().ktVibrate('rest'); }
    else if (kind === 'done') { UI().ktBeep('done'); UI().ktVibrate('done'); }
    else if (kind === 'ready') UI().ktBeep('ready');
    else if (kind === 'start') UI().ktStart();
  }
  function setPaused(on) {
    if (!S || S.paused === on) return;
    S.paused = on;
    if (on) { S.acc = 0; musicMute(true); }
    else { S.idle = 0; S.last = performance.now(); cue('start'); musicMute(false); }
  }

  /* ------------------------------ the live ride ------------------------------ */
  // S: the ride in progress — the workout, where in it (step i, seconds into it), the 1 Hz
  // samples, and what the screen needs (bias = the ± intensity, auto = waiting for pedalling)
  let S = null, timer = null, offData = null;
  function start() {
    const iso = V.todayISO();
    const pr = prefs();
    const w = workoutFor(H.kind, H.min, iso);
    if (H.kind === 'z2' && H.min !== pr.z2Min && !flareOn(iso)) setRide({ z2Min: H.min });
    S = {
      kind: H.kind, w, ref: w.ref, ftp: pr.ftp, lvl: w.lvl, flare: flareOn(iso),
      bias: clampB(H.bias, flareOn(iso), H.kind), bLo: null, bHi: null,
      i: 0, into: 0, acc: 0, sec: 0, smp: { w: [], cad: [], hr: [], tg: [] }, km: 0,
      startedAt: Date.now(), paused: false, auto: true, idle: 0, done: {}, skipped: 0,
      mainFrom: null, mainTo: null, rampFrom: null, rampTo: null, stage: 0, fail: 0,
      demo: BLE.isSim(), dev: BLE.status('trainer').name, lastTg: null, lastI: -1, lastSave: 0, confirm: false,
    };
    UI().unlockAudio();
    if (musicPref().on) loadTracks().then((list) => { if (S && !music) musicPlay(trackFor(list, S.kind)).then(() => S && paintLive(BLE.read(), curTarget(), true)); });
    V.Native.keepAwake(true);
    startTicker();
    UI().ktStart();
    showLive();
    UI().render();
    barStart();
    keepAlive(true);
  }
  function startTicker() {
    stopTicker();
    S.last = performance.now();
    timer = setInterval(tick, 250);
    // trainer packets (~4 / s) also drive the clock, so a background tab whose timers are
    // throttled still counts every second
    offData = BLE.onData(() => { if (S && performance.now() - S.last > 400) tick(); });
  }
  function stopTicker() { clearInterval(timer); timer = null; if (offData) offData(); offData = null; }
  const step = () => S.w.steps[S.i];
  const curTarget = () => RC.stepTarget(step(), S.into + S.acc, S.ref, S.bias);

  function tick() {
    if (!S) return;
    const t = performance.now();
    // window.__rideSpeed: a test-only fast-forward for the simulator
    const dt = Math.min(90, (t - S.last) / 1000) * (S.demo ? Number(window.__rideSpeed) || 1 : 1);
    S.last = t;
    const r = BLE.read();
    const pedaling = (r.cadence || 0) > 15 || (r.power || 0) > 30;
    if (!S.paused) {
      S.idle = pedaling ? 0 : S.idle + dt;
      const wasAuto = S.auto;
      S.auto = !pedaling && (S.sec === 0 || S.idle >= 3);
      if (wasAuto && !S.auto && S.sec > 0) cue('ready');
      if (!S.auto) {
        S.acc += dt;
        while (S && S.acc >= 1) { S.acc -= 1; second(r); }
      }
    }
    if (!S) return;
    // the ride ends itself when the legs have: 20 s still in the cool-down (after a test that's
    // the usual stop), or 10 min still anywhere. A manual ❚❚ never ends it.
    if (!S.paused && S.auto && S.sec > 0 && (S.idle >= 600 || (step().part === 'cool' && S.idle >= 20))) { finish(); return; }
    const tg = curTarget();
    if (S.lastTg == null || Math.abs(tg - S.lastTg) >= 2 || S.lastI !== S.i) { BLE.setErg(tg); S.lastTg = tg; S.lastI = S.i; }
    paintLive(r, tg);
    paintBanner(r);
    barTick(r, tg);
    if (Date.now() - S.lastSave > 15000) checkpoint();
  }
  function second(r) {
    const st = step();
    const tg = curTarget();
    const w = Math.round(r.power || 0);
    S.smp.w.push(w); S.smp.cad.push(Math.round(r.cadence || 0)); S.smp.hr.push(Math.round(r.hr || 0)); S.smp.tg.push(tg);
    if (r.speed > 0) S.km += r.speed / 3600;
    S.sec++;
    if (st.part === 'work' || st.part === 'main') S.done[S.i] = (S.done[S.i] || 0) + 1;
    // the intensity a ride is remembered at: its key steps (a test: its warm-up)
    if (st.part === 'work' || st.part === 'main' || (S.kind === 'ramp' && st.part === 'warm')) {
      S.bLo = S.bLo == null ? S.bias : Math.min(S.bLo, S.bias);
      S.bHi = S.bHi == null ? S.bias : Math.max(S.bHi, S.bias);
    }
    if (st.part === 'main') { if (S.mainFrom == null) S.mainFrom = S.sec - 1; S.mainTo = S.sec; }
    if (st.part === 'ramp') {
      if (S.rampFrom == null) S.rampFrom = S.sec - 1;
      S.stage = st.rep;
      // the test ends itself once the legs can't hold the step: 5 s under 55 rpm or under 75 % of the target
      const weak = (r.cadence != null && r.cadence < 55) || w < tg * 0.75;
      S.fail = st.rep >= 3 && weak ? S.fail + 1 : 0;
      if (S.fail >= 5) { endTest(); return; }
    }
    S.into++;
    const left = st.sec - S.into;
    const nx = S.w.steps[S.i + 1];
    if (left > 0 && left <= 3 && nx && Math.abs(RC.stepTarget(nx, 0, S.ref, S.bias) - tg) >= 8) cue('tick');
    if (S.into >= st.sec) advance(false);
  }
  function advance(skip) {
    const st = step();
    if (skip && st.part === 'work') S.skipped++;
    if (st.part === 'ramp' && skip) { endTest(); return; }
    S.i++; S.into = 0; S.acc = Math.min(S.acc, 0.99);
    if (S.i >= S.w.steps.length) { finish(); return; }
    const nx = step();
    if (nx.part === 'cool' && S.kind === 'ramp' && S.rampTo == null) S.rampTo = S.sec;
    if (nx.part === 'work' || nx.part === 'main' || nx.part === 'ramp') cue('work');
    else if (nx.part === 'rest' || nx.part === 'cool') cue('rest');
  }
  function endTest() {
    if (!S || S.kind !== 'ramp') return;
    if (S.rampTo == null) S.rampTo = S.sec;
    S.i = S.w.steps.findIndex((s) => s.part === 'cool');
    S.into = 0; S.fail = 0;
    cue('done');
    const res = S.rampFrom != null ? RC.rampResult(S.smp.w.slice(S.rampFrom, S.rampTo)) : null;
    // the result is saved now, so walking away during the cool-down loses nothing
    const keep = !!res && (!S.demo || keepSim());
    if (keep) { persist(S, buildRecord(S)); checkpoint(); }
    UI().toast(res ? `Test over · FTP ≈ ${res.ftp} W${keep ? ' · Saved' : ''} · spin easy for 5 min to cool down; stop for 20 s to finish` : 'Test over · spin easy for 5 min to cool down');
  }
  async function finish() {
    if (!S) return;
    const s = S;
    S = null;
    stopTicker();
    musicStop();
    const behind = bar && bar.bg;
    barEnd(true);
    keepAlive(false);
    V.Native.keepAwake(false);
    BLE.releaseErg();
    if (s.kind === 'ramp' && s.rampFrom != null && s.rampTo == null) s.rampTo = s.sec;
    s.endedAt = Date.now();
    const rec = buildRecord(s);
    // saved on the spot (a minute or more); a shorter one is left to the summary to keep or drop
    const keep = (!s.demo || keepSim()) && rec.sec >= 60;
    if (keep) { persist(s, rec); clearCheckpoint(); }
    else if (!s.demo || keepSim()) checkpointOf(s);
    if (!behind) { UI().ktBeep('done'); UI().ktVibrate('done'); }   // behind another app the bar plays it
    openSummary(rec, { demo: s.demo, saved: keep, prev: s.prevRide, ftpOn: !!s.ftpSaved });
    UI().render();
  }

  // ------- live screen -------
  function liveHTML() {
    const k = KINDS[S.kind];
    return `<div class="rd-live" id="rdl" style="--kc:${k.color}">
      <div class="row-between rd-live-top">
        <span class="rd-src" id="rdl-src"></span>
        <span class="rd-tag">${k.short}${S.lvl ? ' · Lv ' + S.lvl : ''}${S.demo ? ' · Demo' : ''}</span>
        <button class="icon-btn" data-rl="hide" aria-label="Minimize">⌄</button>
      </div>
      <div class="rd-step" id="rdl-step"></div>
      <div class="rd-nums">
        <div class="rd-pw"><b id="rdl-pw">0</b><span>Power W</span></div>
        <div class="rd-tg"><b id="rdl-tg">0</b><span>Target W</span></div>
      </div>
      <div class="rd-left"><b id="rdl-left">0:00</b><span id="rdl-left-l">Left in step</span></div>
      <div class="rl-grid rd-grid">
        <div><b id="rdl-cad">—</b><span>Cadence rpm</span></div>
        <div><b id="rdl-hr">—</b><span>HR bpm</span></div>
        <div><b id="rdl-time">0:00</b><span id="rdl-time-l">Elapsed / left</span></div>
      </div>
      <div class="rd-graph live" id="rdl-graph"></div>
      <div class="rd-next" id="rdl-next"></div>
      <div class="rd-adj" id="rdl-adj"></div>
      <div class="rd-yt" id="rdl-yt" hidden></div>
      <div class="rl-btns" id="rdl-btns"></div>
    </div>`;
  }
  function showLive() {
    UI().openSheet(liveHTML(), mountLive, { cls: 'tall rd-sheet' });   // rd-sheet: full screen on a pad / in landscape (styles.css)
  }
  function mountLive(sheet) {
    $('#rdl', sheet).addEventListener('click', (e) => {
      const b = e.target.closest('[data-rl]');
      if (!b || !S) { if (b && b.dataset.rl === 'hide') UI().closeSheet(); return; }
      const act = b.dataset.rl;
      if (act === 'bias') return;   // holdStep below
      UI().haptic();
      if (act === 'hide') UI().closeSheet();
      else if (act === 'pause') setPaused(true);
      else if (act === 'resume') setPaused(false);
      else if (act === 'music') { musicNext().then(() => S && paintLive(BLE.read(), curTarget(), true)); }
      else if (act === 'music-off') { musicStop(); setMusicPref({ on: false }); }
      else if (act === 'finish') S.confirm = true;
      else if (act === 'cancel') S.confirm = false;
      else if (act === 'stop') finish();
      else if (act === 'skip') advance(true);
      else if (act === 'limit') endTest();
      if (S) paintLive(BLE.read(), curTarget(), true);
    });
    holdStep($('#rdl', sheet), '[data-rl="bias"]', liveBias);
    if (S) paintLive(BLE.read(), curTarget(), true);
  }
  function stepLabel(st) {
    if (!st) return '';
    if (st.part === 'work') return `Interval ${st.rep}/${S.w.reps} · ${workWord(S.kind)}`;
    if (st.part === 'rest') return `Recovery · next up ${st.rep + 1}/${S.w.reps}`;
    if (st.part === 'ramp') return `Stage ${st.rep} · +${S.w.stepW} W a minute`;
    return PART[st.part] || '';
  }
  function paintLive(r, tg, full) {
    const root = $('#rdl');
    if (!root || !S) return;
    const st = step();
    const zc = RC.zoneW(tg, S.ftp || S.ref).color;
    root.style.setProperty('--zc', zc);
    const ts = BLE.status('trainer');
    const src = $('#rdl-src');
    src.textContent = ts.state === 'on' ? `● ${ts.name}${ts.err ? ' · ' + ts.err : ''}` : ts.state === 'lost' ? '● Trainer disconnected · reconnecting…' : '● Trainer not connected';
    src.className = 'rd-src ' + (ts.state === 'on' && !ts.err ? 'ok' : 'bad');
    $('#rdl-step').textContent = S.paused ? '⏸ Paused' : S.auto ? (S.sec === 0 ? 'Start pedaling to start the clock' : 'Stopped · pedal to resume') : stepLabel(st);
    const pw = $('#rdl-pw');
    pw.textContent = r.power != null ? r.power : '—';
    pw.style.color = r.power > 0 ? RC.zoneW(r.power, S.ftp || S.ref).color : '';
    $('#rdl-tg').textContent = tg;
    $('#rdl-left').textContent = RC.fmtClock(st.sec - S.into);
    $('#rdl-left-l').textContent = st.part === 'ramp' ? 'Left in stage' : 'Left in step';
    const cad = $('#rdl-cad');
    cad.textContent = r.cadence != null ? Math.round(r.cadence) : '—';
    cad.style.color = S.kind !== 'z2' && r.cadence > 0 && r.cadence < 75 ? 'var(--warn)' : '';
    const hr = $('#rdl-hr');
    hr.textContent = r.hr || '—';
    const hz = V.Training.zones(Store.profile, 'ride');
    hr.style.color = (S.kind === 'z2' && r.hr > hz.z2[1]) || (S.kind === 'tempo' && r.hr > hz.tempo[1]) ? 'var(--warn)' : '';
    const total = S.kind === 'ramp' ? null : RC.totalSec(S.w);
    const pos = S.w.steps.slice(0, S.i).reduce((a, x) => a + x.sec, 0) + S.into;
    $('#rdl-time').textContent = total ? `${RC.fmtClock(S.sec)} / ${RC.fmtClock(Math.max(0, total - pos))}` : RC.fmtClock(S.sec);
    $('#rdl-time-l').textContent = total ? 'Elapsed / left' : 'Elapsed';
    $('#rdl-graph').innerHTML = graphSVG(liveBlocks(), { ref: S.ref, h: 100, trace: RC.bucket(S.smp.w, 5), cursor: S.sec });
    const nx = S.w.steps[S.i + 1];
    $('#rdl-next').innerHTML = nx && st.part !== 'ramp'
      ? `Next · ${RC.fmtClock(nx.sec)} ${stepLabel(nx).replace(/ · .*/, '')} <b>${RC.stepTarget(nx, 0, S.ref, S.bias)} W</b>` : (st.part === 'ramp' ? `Next stage <b>${RC.stepTarget(nx, 0, S.ref, 1)} W</b>` : 'Last step');
    if (!full) return;
    $('#rdl-adj').innerHTML = (S.kind === 'ramp'
      ? (st.part === 'ramp' ? '<button class="run-btn rd-limit" data-rl="limit">Maxed out · end test</button>' : biasHTML('rl', S.bias, S.w, S.flare))
      : `${biasHTML('rl', S.bias, S.w, S.flare)}<button class="chip" data-rl="skip">Skip step ⏭</button>`) + musicHTML();
    $('#rdl-btns').innerHTML = S.confirm
      ? `<div class="tiny muted" style="text-align:center;margin-bottom:8px">End this ride? What you've ridden so far will be saved</div><div class="btn-row"><button class="btn btn-block" data-rl="cancel">Keep riding</button><button class="btn btn-primary btn-block" data-rl="stop">Finish</button></div>`
      : S.paused
        ? `<div class="btn-row"><button class="run-btn go rd-go2" data-rl="resume">▶ Resume</button><button class="run-btn stop" data-rl="finish">■ Finish</button></div>`
        : `<div class="btn-row"><button class="run-btn pause" data-rl="pause">❚❚ Pause</button><button class="run-btn stop" data-rl="finish">■ Finish</button></div>`;
    ytMount();
  }
  function paintBanner(r) {
    const el = $('#rd-banner-txt');
    if (el && S) el.textContent = `${RC.fmtClock(S.sec)} · ${r.power != null ? r.power : '—'} W${S.paused ? ' · Paused' : ''}`;
    // the buttons repaint only when they change: pause / resume, and a new kind of step (the test's
    // "Maxed out" appears once the ramp starts)
    const live = $('#rdl');
    const key = `${S.paused}|${step().part}`;
    if (live && !S.confirm && live.dataset.k !== key) { live.dataset.k = key; paintLive(r, curTarget(), true); }
  }
  function bannerHTML() {
    if (!S) return '';
    return `<div class="card run-banner rd-banner" data-action="ride-open" role="button" style="--kc:${KINDS[S.kind].color}">
      <span class="rb-dot ${S.paused ? 'paused' : ''}"></span>
      <div class="rb-body"><b>Trainer · ${KINDS[S.kind].short} in progress</b><span id="rd-banner-txt">${RC.fmtClock(S.sec)}</span></div>
      <span class="rb-go">Open ›</span>
    </div>`;
  }

  /* ------------------------------ checkpoint / recover ------------------------------ */
  function checkpointOf(s) {
    s.lastSave = Date.now();
    try { localStorage.setItem(LIVE_KEY, JSON.stringify(s)); } catch (e) {}
  }
  // simulator rides are never kept (window.__rideSimSave: test-only override)
  const keepSim = () => !!window.__rideSimSave;
  const checkpoint = () => { if (S && (!S.demo || keepSim())) checkpointOf(S); };
  const clearCheckpoint = () => { try { localStorage.removeItem(LIVE_KEY); } catch (e) {} };
  function recover() {
    let s = null;
    try { s = JSON.parse(localStorage.getItem(LIVE_KEY) || 'null'); } catch (e) {}
    if (!s || S) return;
    if (!s.smp || !(s.sec >= 60) || Date.now() - s.startedAt > 24 * 3600 * 1000 || (s.demo && !keepSim())) { clearCheckpoint(); return; }
    if (s.kind === 'ramp' && s.rampFrom != null && s.rampTo == null) s.rampTo = s.sec;
    const rec = buildRecord(s);
    persist(s, rec);
    clearCheckpoint();
    setTimeout(() => openSummary(rec, { recovered: true, saved: true, prev: s.prevRide, ftpOn: !!s.ftpSaved }), 600);
  }

  /* ------------------------------ summary & save ------------------------------ */
  // Auto-save: the ride goes into the log (same id every time, so a test saved at the end of its
  // ramp is simply updated at the finish), and a test's FTP is applied once. s.prevRide keeps the
  // FTP / tests / levels from before, so "Set as my FTP" off or Delete can put them back.
  function persist(s, rec) {
    const iso = isoOf(rec.start);
    saveRide(iso, rec);
    if (rec.test && !s.ftpSaved) {
      const pr = prefs();
      s.prevRide = { ftp: pr.ftp, tests: (pr.tests || []).slice(), levels: Object.assign({}, pr.levels) };
      saveFtp(rec.test.ftp, rec.test.map, 'ramp', iso);
      s.ftpSaved = rec.test.ftp;
    }
  }
  // a ride's ± intensity over its key steps: undefined at 100 %, a number when it held, else [lo, hi]
  function biasOf(s) {
    const lo = s.bLo != null ? s.bLo : s.bias, hi = s.bHi != null ? s.bHi : s.bias;
    if (lo === 1 && hi === 1) return undefined;
    return lo === hi ? lo : [lo, hi];
  }
  const biasLo = (r) => (Array.isArray(r.bias) ? r.bias[0] : r.bias);
  const biasTxt = (r) => (r.bias == null ? '' : `${r.wk === 'ramp' ? ' · warm-up' : ' · intensity'} ${Array.isArray(r.bias)
    ? `${Math.round(r.bias[0] * 100)}–${Math.round(r.bias[1] * 100)}` : Math.round(r.bias * 100)}%`);
  function buildRecord(s) {
    const ftp = s.ftp || s.ref;
    const sm = RC.summarize(s.smp, ftp, s.kind === 'z2' && s.mainFrom != null ? [s.mainFrom, s.mainTo] : null);
    let done = 1, reps = null, test = null;
    if (s.kind === 'z5' || s.kind === 'tempo') {
      const work = s.w.steps.map((x, i) => [x, i]).filter(([x]) => x.part === 'work');
      const full = work.filter(([x, i]) => (s.done[i] || 0) >= 0.9 * x.sec).length;
      reps = [full, work.length];
      done = work.length ? full / work.length : 1;
    } else if (s.kind === 'z2') {
      const mi = s.w.steps.findIndex((x) => x.part === 'main');
      done = mi >= 0 ? Math.min(1, (s.done[mi] || 0) / s.w.steps[mi].sec) : 1;
    } else if (s.rampFrom != null) {
      const res = RC.rampResult(s.smp.w.slice(s.rampFrom, s.rampTo));
      if (res) test = Object.assign(res, { stage: s.stage, stageW: Math.round(RC.stepTarget(s.w.steps[s.stage] || s.w.steps[1], 0, s.ref, 1)) });
    }
    const hasHR = s.smp.hr.some((h) => h > 0);
    return {
      id: 'tr' + s.startedAt, start: s.startedAt, end: s.endedAt || s.startedAt + s.sec * 1000,
      wk: s.kind, type: 'Ride', kind: aeroKind(s.kind, sm.sec), src: 'trainer', dev: s.dev || '',
      sec: sm.sec, km: s.km > 0.05 ? Math.round(s.km * 100) / 100 : null,
      ftp, lvl: s.lvl, bias: biasOf(s), flare: s.flare || undefined,
      avgW: sm.avgW, np: sm.np, maxW: sm.maxW, if: sm.if, tss: sm.tss, kj: sm.kj,
      avgCad: sm.avgCad, avgHR: sm.avgHR, maxHR: sm.maxHR, best: sm.best, dec: sm.dec,
      done: Math.round(done * 100) / 100, reps: reps || undefined, test: test || undefined,
      pw: RC.enc(RC.bucket(s.smp.w, 5)), hr: hasHR ? RC.enc(RC.bucket(s.smp.hr, 5)) : '', tg: RC.enc(RC.bucket(s.smp.tg, 5)),
    };
  }
  function statsGrid(r) {
    const cell = (v, l) => `<div><b>${v == null || v === '' ? '—' : v}</b><span>${l}</span></div>`;
    return `<div class="run-stats rd-stats">
      ${cell(RC.fmtClock(r.sec), 'Time')}${cell(r.avgW, 'Avg W')}${cell(r.np, 'NP W')}${cell(r.tss, 'TSS')}
      ${cell(r.kj, 'kJ ≈ kcal')}${cell(r.avgCad, 'Cadence')}${cell(r.avgHR ? `${r.avgHR}<small>/${r.maxHR}</small>` : null, 'HR avg/max')}${cell(r.maxW, 'Max W')}
    </div>`;
  }
  function rideGraph(r, h) {
    const tg = RC.dec(r.tg || ''), pw = RC.dec(r.pw || ''), hr = RC.dec(r.hr || '');
    return `<div class="rd-graph">${graphSVG(blocksOfTg(tg, r.ftp), { ref: r.ftp, h: h || 110, trace: pw, hr: hr.length ? hr : null })}</div>`;
  }
  function goalVsTest(ftp, iso) {
    const g = goalOf();
    if (!g) return '';
    if (!g.base) return `<div class="tiny muted" style="margin-top:6px">🎯 Once saved, this is the starting point of your ${g.ftp} W goal</div>`;
    const c = RC.goalCheck(g, goalDay(g, iso), ftp);
    return c ? `<div class="tiny muted" style="margin-top:6px">🎯 ${g.ftp} W roadmap: today's plan ≈ ${c.plan} W → ${goalState(c)}</div>` : '';
  }
  // ctx: { saved (auto-saved already), prev + ftpOn (a test's FTP applied, and what it replaced),
  //        demo, recovered }. Saved: the rating, the FTP switch and Delete edit the stored copy.
  // Not saved (a demo, or under a minute): Save / Discard as before.
  function openSummary(rec, ctx) {
    ctx = ctx || {};
    const pr = prefs();
    const iso = isoOf(rec.start);
    const isTest = rec.wk === 'ramp';
    const rated = !isTest && !rec.flare;
    const canSave = !ctx.demo || keepSim();
    const auto = !!ctx.saved;
    const lv0 = pr.levels[rec.wk];
    const st = { rate: null, useFtp: auto ? !!ctx.ftpOn : true, confirmDrop: false };
    const short = rec.sec < 120;
    const t = rec.test;
    const before = auto && ctx.prev ? ctx.prev.ftp : pr.ftp;   // the FTP this test is compared with
    const hint = !isTest && RC.ftpHint(rec.best, pr.ftp);
    const solo = V.Native.isNative && !V.Native.getServerUrl();
    const savedLine = !auto ? '' : `<div class="rd-saved">✓ ${ctx.recovered ? 'Recovered and saved (the app was closed mid-ride; this is the part you rode)' : 'Saved automatically'}${solo ? ' · on this device only (no server connected yet)' : ' · synced to the server'}</div>`;
    const testBox = !isTest ? '' : t ? `
      <div class="rd-test">
        <div class="rd-test-n"><span>New FTP</span><b>${t.ftp}</b><small>W · ${wkg(t.ftp)} W/kg</small></div>
        <div class="tiny muted">${before ? `Was ${before} W (${t.ftp >= before ? '+' : ''}${t.ftp - before}) · ` : ''}Best 1 min (MAP) ${t.map} W · reached stage ${t.stage} at ${t.stageW} W</div>
        ${canSave ? `<div class="row-between" style="margin-top:10px"><b style="font-size:14px">Set as my FTP</b><div class="switch ${st.useFtp ? 'on' : ''}" id="rds-use"></div></div>` : ''}
        ${goalVsTest(t.ftp, iso)}
        ${before && t.ftp > before * 1.03 ? '<div class="tiny muted" style="margin-top:6px">FTP went up → the same % is harder now, so Zone 2 and Tempo drop half a level and Zone 5 one level, then climb again</div>' : ''}
      </div>` : '<p class="food-warn">Test too short to calculate an FTP (ride at least one full minute of the ramp).</p>';
    const btns = !canSave
      ? `<p class="tiny muted" style="text-align:center;margin-top:12px">Demo mode · not saved</p><button class="btn btn-block" id="rds-close">Close</button>`
      : auto
        ? `<div class="btn-row" style="margin-top:14px"><button class="btn btn-block btn-danger" id="rds-del">Delete ride</button><button class="btn btn-primary btn-block" id="rds-close">Done ✓</button></div>`
        : `<div class="btn-row" style="margin-top:14px" id="rds-btns"><button class="btn btn-block btn-danger" id="rds-drop">Discard</button><button class="btn btn-primary btn-block" id="rds-save">Save ✓</button></div>`;
    UI().openSheet(`
      <div class="rd-sum" id="rds">
        <h3>${KINDS[rec.wk].zh} done 🎉</h3>
        ${savedLine}
        <div class="sheet-sub">${V.humanDate(iso)} · started ${new Date(rec.start).toTimeString().slice(0, 5)}${rec.lvl ? ` · Lv ${rec.lvl}` : ''}${biasTxt(rec)}${rec.reps ? ` · ${rec.reps[0]}/${rec.reps[1]} ${rec.wk === 'tempo' ? 'tempo blocks' : 'intervals'}` : ''}${ctx.demo ? ' · Demo' : ''}</div>
        ${testBox}
        ${statsGrid(rec)}
        ${rideGraph(rec)}
        ${rec.dec != null ? `<p class="tiny muted" style="margin:8px 0 0">HR drift (Pa:HR)<b style="color:${rec.dec > 5 ? 'var(--warn)' : 'var(--good)'}"> ${rec.dec}%</b> ${rec.dec > 5 ? '> 5%: higher heart rate for the same power in the second half; your aerobic base is still building' : '≤ 5%: your aerobic endurance holds at this duration'}</p>` : ''}
        ${hint ? `<div class="rd-hint">Your 20-min power says your FTP may now be <b>${hint} W</b> <button class="chip" id="rds-hint">Update FTP</button></div>` : ''}
        ${rated && !(short && !auto) ? `
          <div class="rd-rate-h">How did it feel? (sets the next workout's difficulty)</div>
          <div class="rd-rate" id="rds-rate">${RC.RATINGS.map((x) => `<button data-v="${x.v}">${x.zh}</button>`).join('')}</div>
          <div class="rd-lvlchg" id="rds-lvl">No answer keeps you at Lv ${lv0}</div>` : ''}
        ${rec.flare ? '<p class="tiny muted">Rides during a back flare don\'t change your level</p>' : ''}
        ${short && !auto && canSave ? '<p class="food-warn">Very short ride (under 1 min, not saved automatically) — discard it, or save it anyway.</p>' : ''}
        ${btns}
      </div>`, (sheet) => {
      const lvlEl = $('#rds-lvl', sheet);
      const nextOf = (v) => RC.nextLevel(rec.wk, lv0, { rating: v, completion: rec.done, dec: rec.dec, bias: biasLo(rec) });
      sheet.querySelectorAll('#rds-rate button').forEach((b) => b.addEventListener('click', () => {
        st.rate = Number(b.dataset.v);
        sheet.querySelectorAll('#rds-rate button').forEach((x) => x.classList.toggle('on', x === b));
        const nl = nextOf(st.rate);
        lvlEl.innerHTML = (nl.d === 0
          ? `${KINDS[rec.wk].short} stays at <b>Lv ${nl.lvl}</b> · ${esc(nl.why)}`
          : `${KINDS[rec.wk].short} level ${lv0} → <b style="color:${nl.d > 0 ? 'var(--good)' : 'var(--warn)'}">${nl.lvl}</b> · ${esc(nl.why)}`) + (auto ? ' · Saved' : '');
        if (auto) {   // saved rides take the rating at once (re-tapping re-decides from the level before)
          rec.rate = st.rate; rec.lvlNext = nl.lvl;
          setRide({ levels: Object.assign({}, prefs().levels, { [rec.wk]: nl.lvl }) });
          saveRide(iso, rec);
        }
        UI().haptic();
      }));
      const use = $('#rds-use', sheet);
      if (use) use.addEventListener('click', () => {
        st.useFtp = !st.useFtp;
        use.classList.toggle('on', st.useFtp);
        if (auto && t) {
          if (!st.useFtp && ctx.prev) setRide(ctx.prev);
          else if (st.useFtp) saveFtp(t.ftp, t.map, 'ramp', iso);
          UI().toast(st.useFtp ? `FTP set to ${t.ftp} W` : ctx.prev && ctx.prev.ftp ? `FTP restored to ${ctx.prev.ftp} W` : 'FTP cleared');
        }
        UI().haptic();
      });
      const hb = $('#rds-hint', sheet);
      if (hb) hb.addEventListener('click', () => { saveFtp(hint, null, 'auto20'); hb.closest('.rd-hint').innerHTML = `FTP updated to <b>${hint} W</b>`; UI().haptic([10, 30]); });
      const close = $('#rds-close', sheet);
      if (close) close.addEventListener('click', () => { if (!auto) clearCheckpoint(); UI().closeSheet(); });
      const del = $('#rds-del', sheet);
      if (del) del.addEventListener('click', () => {
        if (!st.confirmDrop) { st.confirmDrop = true; del.textContent = 'Really delete?'; return; }
        deleteRide(iso, rec.id);
        if (t && st.useFtp && ctx.prev) setRide(ctx.prev);   // the FTP (and levels) it set go back
        else if (auto && st.rate) setRide({ levels: Object.assign({}, prefs().levels, { [rec.wk]: lv0 }) });
        UI().closeSheet(); UI().toast('Deleted');
      });
      const drop = $('#rds-drop', sheet);
      if (drop) drop.addEventListener('click', () => {
        if (!st.confirmDrop) { st.confirmDrop = true; drop.textContent = 'Really discard?'; return; }
        clearCheckpoint(); UI().closeSheet(); UI().toast('Discarded');
      });
      const save = $('#rds-save', sheet);
      if (save) save.addEventListener('click', () => {
        const p = prefs();
        if (rated && st.rate) {
          const nl = nextOf(st.rate);
          rec.rate = st.rate; rec.lvlNext = nl.lvl;
          setRide({ levels: Object.assign({}, p.levels, { [rec.wk]: nl.lvl }) });
        }
        if (isTest && t && st.useFtp) saveFtp(t.ftp, t.map, 'ramp', iso);
        saveRide(iso, rec);
        clearCheckpoint();
        UI().closeSheet();
        UI().toast(isTest && t && st.useFtp ? `Saved · FTP ${t.ftp} W` : "Saved · counted toward today's cardio");
        UI().haptic([10, 40]);
      });
    });
  }
  function saveRide(iso, rec) {
    const log = Store.getLog(iso);
    const clean = JSON.parse(JSON.stringify(rec));   // drop undefined fields
    Store.setLog(iso, V.RunUI.rollupDay(log, 'indoor', (log.indoor || []).filter((x) => x.id !== rec.id).concat([clean])));
  }
  function deleteRide(iso, id) {
    const log = Store.getLog(iso);
    Store.setLog(iso, V.RunUI.rollupDay(log, 'indoor', (log.indoor || []).filter((x) => x.id !== id)));
  }

  /* ------------------------------ ride list / detail ------------------------------ */
  function rideRow(r) {
    const k = KINDS[r.wk] || KINDS.z2;
    const what = r.wk === 'ramp' ? (r.test ? `FTP ${r.test.ftp} W` : 'Test') : `${r.np} W NP`;
    return `<button class="run-row" data-action="ride-detail" data-date="${r.date}" data-id="${esc(r.id)}">
      <span class="rr-map rd-mini" style="--kc:${k.color}">${graphSVG(blocksOfTg(RC.dec(r.tg || ''), r.ftp), { ref: r.ftp, w: 64, h: 48, trace: RC.dec(r.pw || '') })}</span>
      <span class="rr-body"><b>${k.short}${r.lvl ? ` <small class="muted">Lv ${r.lvl}${r.bias != null ? ` · ${Math.round(biasLo(r) * 100)}%` : ''}</small>` : ''} · ${what}</b><small>${V.humanDate(r.date)} · ${RC.fmtClock(r.sec)} · TSS ${r.tss}${r.avgHR ? ' · ' + r.avgHR + ' bpm' : ''}${r.rate ? ' · ' + RC.RATINGS[r.rate - 1].zh : ''}</small></span>
      <span class="rr-go">›</span>
    </button>`;
  }
  function todayHTML(iso) {
    const rides = (Store.getLog(iso).indoor || []).slice().reverse();
    return rides.length ? `<div class="run-list" style="margin-bottom:10px">${rides.map((r) => rideRow(Object.assign({ date: iso }, r))).join('')}</div>` : '';
  }
  function openDetail(iso, id) {
    const r = (Store.getLog(iso).indoor || []).find((x) => x.id === id);
    if (!r) return;
    const k = KINDS[r.wk] || KINDS.z2;
    const b = r.best || {};
    const bestCell = (key, lbl) => `<div class="stat"><div class="n" style="font-size:17px">${b[key] || '—'}</div><div class="l">${lbl}</div></div>`;
    UI().openSheet(`
      <h3>${k.zh}${r.lvl ? ` · Lv ${r.lvl}` : ''}</h3>
      <div class="sheet-sub">${V.humanDate(iso)} · ${new Date(r.start).toTimeString().slice(0, 5)} · ${esc(r.dev || 'Trainer')} · FTP ${r.ftp} W${biasTxt(r)}${r.reps ? ` · ${r.reps[0]}/${r.reps[1]} ${r.wk === 'tempo' ? 'tempo blocks' : 'intervals'}` : ''}</div>
      ${r.test ? `<div class="rd-test"><div class="rd-test-n"><span>Tested FTP</span><b>${r.test.ftp}</b><small>W · MAP ${r.test.map} W · stage ${r.test.stage}</small></div></div>` : ''}
      ${statsGrid(r)}
      ${rideGraph(r, 130)}
      <p class="tiny muted" style="margin:6px 0 12px">White line = your power · red line = heart rate · blocks = targets (colored by power zone) · dashed line = FTP</p>
      <div class="statgrid" style="grid-template-columns:repeat(4,1fr)">${bestCell('s5', '5 s')}${bestCell('s60', '1 min')}${bestCell('s300', '5 min')}${bestCell('s1200', '20 min')}</div>
      ${r.dec != null ? `<p class="tiny muted" style="margin-top:10px">HR drift ${r.dec}%${r.dec > 5 ? ' (> 5%)' : ' (≤ 5%, steady)'}</p>` : ''}
      ${r.rate ? `<p class="tiny muted">Felt: ${RC.RATINGS[r.rate - 1].zh}${r.lvlNext != null ? (r.lvlNext === r.lvl ? ` · stayed at Lv ${r.lvl}` : ` · level ${r.lvl} → ${r.lvlNext}`) : ''}</p>` : ''}
      <div class="btn-row" style="margin-top:14px"><button class="btn btn-block btn-danger" id="rdd-del">Delete</button><button class="btn btn-block" data-action="close">Close</button></div>`, (sheet) => {
      const del = $('#rdd-del', sheet);
      let armed = false;
      del.addEventListener('click', () => {
        if (!armed) { armed = true; del.textContent = 'Really delete?'; return; }
        deleteRide(iso, id); UI().closeSheet(); UI().toast('Deleted');
      });
    });
  }

  /* ------------------------------ Today entry + Stats ------------------------------ */
  function cardHTML() {
    if (S) return '';
    const pr = prefs();
    const sub = pr.ftp
      ? `FTP ${pr.ftp} W · Lv Z2 ${pr.levels.z2} · Tempo ${pr.levels.tempo} · Z5 ${pr.levels.z5}${retestDue() ? ' · FTP retest due' : ''}`
      : 'Zone 2 · Tempo · Zone 5 · FTP test · ERG sets the resistance';
    return `<div class="card run-quick rd-quick" data-action="ride-open" role="button">
      <span class="rq-ico">${BIKE}</span>
      <div class="rq-body"><b>Indoor trainer · KICKR</b><span>${sub}</span></div>
      <span class="rq-go">▶</span>
    </div>`;
  }
  function statsHTML() {
    const pr = prefs();
    const rides = allRides(365);
    if (!rides.length && !pr.ftp) {
      return `${goalCardHTML()}<div class="card"><div class="card-head"><h2>Indoor trainer</h2><span class="sub">FTP · levels · power curve</span></div>
        <p class="tiny muted">Connect the KICKR and take an FTP test (about 25 min). Zone 2 / Tempo / Zone 5 power targets all follow from it, and your FTP chart, levels, weekly load and power bests show up here.</p>
        <button class="btn btn-primary btn-block" data-action="ride-open" style="margin-top:12px">Open trainer</button></div>`;
    }
    const today = V.todayISO();
    const T = V.Training;
    // FTP over time: one point per test day
    const tests = pr.tests.filter((t) => t && t.date && t.ftp > 0);
    const byDay = {};
    tests.forEach((t) => { byDay[t.date] = t.ftp; });
    const ftpSeries = Object.keys(byDay).sort().map((d) => ({ date: d, value: byDay[d] }));
    // weekly TSS, last 8 weeks
    const bars = [];
    for (let w = 7; w >= 0; w--) {
      const days = T.weekDates(V.addDays(today, -w * 7));
      let tss = 0;
      days.forEach((d) => ((Store.state.logs[d] || {}).indoor || []).forEach((r) => { tss += Number(r.tss) || 0; }));
      bars.push({ label: Number(days[0].slice(5, 7)) + '/' + Number(days[0].slice(8)), value: tss, color: 'url(#grad-amber)' });
    }
    // power bests: all time vs the last 6 weeks
    const recentFrom = V.addDays(today, -41);
    const bests = {};
    RC.CURVE.forEach(([, k]) => { bests[k] = { all: null, recent: null }; });
    rides.forEach((r) => RC.CURVE.forEach(([, k]) => {
      const v = r.best && r.best[k];
      if (!v) return;
      if (!bests[k].all || v > bests[k].all) bests[k].all = v;
      if (r.date >= recentFrom && (!bests[k].recent || v > bests[k].recent)) bests[k].recent = v;
    }));
    const LBL = { s5: '5 s', s60: '1 min', s300: '5 min', s1200: '20 min', s3600: '60 min' };
    const curve = RC.CURVE.filter(([, k]) => bests[k].all).map(([, k]) => `<div class="rd-best"><span>${LBL[k]}</span><b>${bests[k].all}<small> W</small></b><em>${bests[k].recent ? `6 wk: ${bests[k].recent}` : '6 wk: —'}</em></div>`).join('');
    const lvBar = (k) => `<div class="rd-lvbar" style="--kc:${KINDS[k].color}"><span>${KINDS[k].short}</span><i><u style="width:${(pr.levels[k] / 10) * 100}%"></u></i><b>Lv ${pr.levels[k]}</b></div>`;
    const age = testAge();
    const G = goalOf();
    const floor = G && G.base ? RC.goalPhase(G, goalDay(G)).tss[0] : null;
    return `
      ${goalCardHTML()}
      <div class="card">
        <div class="card-head"><h2>Trainer · FTP</h2><span class="sub">${pr.ftp ? `${pr.ftp} W · ${wkg(pr.ftp)} W/kg${age != null ? ` · ${age}d ago` : ''}` : 'Not tested yet'}</span></div>
        ${ftpSeries.length ? Charts.lineChart(ftpSeries, { color: '#eab308', height: 130, fmt: (v) => Math.round(v) }) : ''}
        ${retestDue() ? '<p class="tiny" style="color:var(--warn);margin:8px 0 0">It\'s been 6 weeks since your last test — retest on a good day so your training power keeps up with your progress.</p>' : ''}
        <div style="margin-top:12px">${lvBar('z2')}${lvBar('tempo')}${lvBar('z5')}</div>
      </div>
      <div class="card">
        <div class="card-head"><h2>Weekly load</h2><span class="sub">Trainer TSS · last 8 weeks${floor ? ` · dashed = goal ${floor}+` : ''}</span></div>
        ${Charts.barChart(bars, { height: 130, goal: floor || undefined })}
      </div>
      ${curve ? `<div class="card"><div class="card-head"><h2>Power bests</h2><span class="sub">Power curve · all time vs last 6 weeks</span></div><div class="rd-bests">${curve}</div></div>` : ''}
      ${rides.length ? `<div class="card"><div class="card-head"><h2>Trainer rides</h2><span class="sub">${rides.length} ride${rides.length === 1 ? '' : 's'} · past year</span></div><div class="run-list">${rides.slice(0, 8).map(rideRow).join('')}</div></div>` : ''}`;
  }

  V.RideUI = { open, openGoal, cardHTML, bannerHTML, todayHTML, statsHTML, openDetail, recover, isActive: () => !!S, prefs, graphSVG, blocksOf };
})();
