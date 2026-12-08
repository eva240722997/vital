/* ============================================================
   run-ui.js — GPS run recording (Strava-style): start / pause / finish,
   live distance · time · pace · route, km cues, the save summary with
   splits, run details, and the runs section of Stats.

   Two GPS sources, one session shape:
   - native: the RunTracker plugin (Android service / iOS background location) — keeps
     recording with the screen off; JS polls getState({ since }) each second
   - web: navigator.geolocation.watchPosition — foreground only, needs a
     secure origin (https or localhost), screen kept on while recording
   A saved run lives in log.runs[] and is also rolled into log.aerobic, so the
   week ring, cardio minutes, run-day carbs and pace charts all see it.
   ============================================================ */
(function () {
  'use strict';

  const V = window.Vital;
  const RC = V.RunCore;
  const { Store, Icons, Charts } = V;
  const UI = () => V.UI;
  const $ = (s, r = document) => r.querySelector(s);
  const esc = (s) => UI().esc(s);
  const plugin = () => (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.RunTracker) || null;
  const nativeGps = () => !!(V.Native.isNative && plugin());
  const WEB_KEY = 'vital:run-live';
  const KINDS = [['easy', 'Easy'], ['long', 'Long'], ['tempo', 'Tempo'], ['intervals', 'Intervals']];
  // cue = voice / toast every N km: every km on foot would be every ~2 minutes on a bike.
  // zh = the label, also saved as run.type / aerobic.type ('Run' / 'Ride'); training.js
  // isRun / isRide and the checks below match it by /run/i and /ride|bike/i.
  const TYPES = { run: { zh: 'Run', maxSpeed: 9, cue: 1 }, ride: { zh: 'Ride', maxSpeed: 25, cue: 5 } };
  const RUN_RE = /run/i, RIDE_RE = /ride|bike/i;

  // the live session: { src, type, startedAt, pausedTotal, pausedAt, paused, segment, points, plan }
  let R = null;
  let timer = null, watchId = null, polling = false, lastCue = 0, lastSave = 0;

  const now = () => Date.now();
  const movingMs = (r) => Math.max(0, now() - r.startedAt - r.pausedTotal - (r.paused ? now() - r.pausedAt : 0));
  const isoOf = (ms) => V.isoFromDate(new Date(ms));
  const maxSpeed = (r) => (TYPES[r && r.type] || TYPES.run).maxSpeed;
  const isRideType = (t) => t === 'ride' || RIDE_RE.test(t || '');
  const lower = (t) => String(t || '').toLowerCase();
  // a run reads in pace (min/km), a ride in speed (km/h); both from seconds per km
  const rate = (ride, secPerKm) => (ride ? RC.fmtSpeed(secPerKm) : RC.fmtPace(secPerKm));
  const rateLbl = (ride) => (ride ? 'speed' : 'pace');
  const rateUnit = (ride) => (ride ? 'km/h' : '/km');

  // distance / pace for the live screen (run-core.js is the single source of truth)
  function liveStats(r) {
    const { kept, meters } = RC.clean(r.points, { maxSpeed: maxSpeed(r) });
    const mov = movingMs(r) / 1000;
    // current pace: the last ~30 s of kept points in the current segment
    let cur = null;
    const tail = kept.filter((p) => p[5] === r.segment);
    if (tail.length >= 2) {
      const end = tail[tail.length - 1];
      let i = tail.length - 1, d = 0;
      while (i > 0 && end[4] - tail[i - 1][4] <= 30000) { d += RC.dist(tail[i - 1], tail[i]); i--; }
      const dt = (end[4] - tail[i][4]) / 1000;
      if (d > 20 && dt > 5 && now() - end[4] < 15000) cur = dt / (d / 1000);
    }
    const last = r.points[r.points.length - 1];
    return { meters, km: meters / 1000, mov, cur, avg: meters > 50 ? mov / (meters / 1000) : null, kept, acc: last ? last[3] : null, fixAge: last ? now() - last[4] : null };
  }

  /* ------------------------------ sources ------------------------------ */
  async function startSource(type, voice) {
    if (nativeGps()) {
      const s = await plugin().start({ voice, type });
      R = { src: 'native', type, startedAt: s.startedAt || now(), pausedTotal: 0, pausedAt: 0, paused: false, segment: 0, points: [] };
    } else {
      if (!('geolocation' in navigator)) throw Object.assign(new Error('This browser doesn\'t support location'), { code: 'NO_GPS' });
      if (!window.isSecureContext) throw Object.assign(new Error('Browsers only allow location over https or on localhost — use the Vital app to record runs'), { code: 'INSECURE' });
      R = { src: 'web', type, startedAt: now(), pausedTotal: 0, pausedAt: 0, paused: false, segment: 0, points: [] };
      watchId = navigator.geolocation.watchPosition(onWebFix, onWebErr, { enableHighAccuracy: true, maximumAge: 0, timeout: 30000 });
      V.Native.keepAwake(true);
    }
    R.plan = planFor(isoOf(R.startedAt));
    lastCue = 0;
    startTicker();
  }
  function onWebFix(pos) {
    if (!R || R.src !== 'web' || R.paused) return;
    const c = pos.coords;
    if (!(c.accuracy <= RC.MAX_ACC)) { R.acc = c.accuracy; return; }
    R.points.push([c.latitude, c.longitude, c.altitude == null ? null : c.altitude, c.accuracy, now(), R.segment]);
    if (now() - lastSave > 15000) saveWeb();
  }
  function onWebErr(err) {
    if (err && err.code === 1) UI().toast('Location permission denied — can\'t record the route', 'warn');
  }
  function saveWeb() {
    lastSave = now();
    try { localStorage.setItem(WEB_KEY, JSON.stringify(R)); } catch (e) {}
  }
  async function pollNative() {
    if (!R || R.src !== 'native' || polling) return;
    polling = true;
    try {
      const s = await plugin().getState({ since: R.points.length });
      if (s && s.active) {
        if (Array.isArray(s.points)) R.points.push(...s.points);
        Object.assign(R, { startedAt: s.startedAt || R.startedAt, pausedTotal: s.pausedTotal || 0, pausedAt: s.pausedAt || 0, paused: !!s.paused, segment: s.segment || 0 });
      }
    } catch (e) { /* the next tick retries */ }
    polling = false;
  }
  async function pauseRun() {
    if (!R || R.paused) return;
    if (R.src === 'native') { await plugin().pause(); await pollNative(); }
    else { R.paused = true; R.pausedAt = now(); saveWeb(); }
  }
  async function resumeRun() {
    if (!R || !R.paused) return;
    if (R.src === 'native') { await plugin().resume(); await pollNative(); }
    else { R.pausedTotal += now() - R.pausedAt; R.pausedAt = 0; R.paused = false; R.segment++; saveWeb(); }
  }
  async function stopRun() {
    if (!R) return null;
    const r = R;
    if (r.src === 'native') {
      const s = await plugin().stop();
      if (s && Array.isArray(s.points) && s.points.length >= r.points.length) r.points = s.points;
      if (s && s.startedAt) Object.assign(r, { startedAt: s.startedAt, pausedTotal: s.pausedTotal || 0, pausedAt: 0, paused: false });
    } else {
      if (watchId != null) navigator.geolocation.clearWatch(watchId);
      watchId = null;
      if (r.paused) { r.pausedTotal += now() - r.pausedAt; r.pausedAt = 0; r.paused = false; }
      V.Native.keepAwake(false);
      saveWeb();
    }
    r.endedAt = now();
    stopTicker();
    R = null;
    return r;
  }
  async function forget(r) {
    if (r && r.src === 'native' && plugin()) { try { await plugin().discard(); } catch (e) {} }
    try { localStorage.removeItem(WEB_KEY); } catch (e) {}
  }

  /* ------------------------------ ticking ------------------------------ */
  function startTicker() {
    stopTicker();
    timer = setInterval(async () => {
      if (!R) return;
      if (R.src === 'native' && !document.hidden) await pollNative();
      if (!R) return;
      const st = liveStats(R);
      const every = (TYPES[R.type] || TYPES.run).cue;
      const km = Math.floor(st.km / every) * every;
      if (km > lastCue) {
        lastCue = km;
        if (!document.hidden) {
          UI().ktVibrate('done');
          if (R.src !== 'native') UI().ktBeep('done');   // the native recorder speaks the km itself
          const ride = R.type === 'ride';
          UI().toast(`Km ${km} · avg ${rateLbl(ride)} ${rate(ride, st.avg)}${ride ? ' km/h' : ' /km'}`);
        }
      }
      paintLive(st);
      paintBanner(st);
    }, 1000);
  }
  function stopTicker() { clearInterval(timer); timer = null; }

  /* ------------------------------ planning context ------------------------------ */
  function planFor(iso) {
    const T = V.Training;
    const log = Store.getLog(iso);
    const dp = T.dayPlan(iso, Store.profile, log);
    if (dp.type !== 'cardio') {
      const mode = T.cardioMode(Store.profile, log);
      const z = T.zones(Store.profile, mode);
      return { mode, kind: 'easy', text: `No cardio planned today · easy ${mode === 'ride' ? 'ride' : 'run'}, Zone 2 HR ${z.z2[0]}–${z.z2[1]}` };
    }
    const c = dp.cardio;
    const z = T.zones(Store.profile, c.mode);
    const hr = c.zone === 'tempo' ? `tempo ${z.tempo[0]}–${z.tempo[1]}` : `Zone 2 ${z.z2[0]}–${z.z2[1]}`;
    return { mode: c.mode, kind: c.kind, km: c.km, text: `Today's plan: ${c.zh} ${c.mode === 'ride' ? c.min + ' min' : c.km + ' km'} · HR ${hr}` };
  }

  /* ------------------------------ live screen ------------------------------ */
  function openTracker(mode) {
    if (R) { UI().openSheet(liveHTML(), mountLive, { cls: 'tall' }); return; }
    const iso = V.todayISO();
    const plan = planFor(iso);
    const st = { type: TYPES[mode] ? mode : plan.mode, voice: true };
    UI().openSheet(`
      <div class="run-ready">
        <h3>Start recording</h3>
        <div class="sheet-sub">${esc(plan.text)}</div>
        <div class="fld"><span>Type</span><div class="seg" id="rr-type">${Object.keys(TYPES).map((t) => `<button class="seg-b ${st.type === t ? 'on' : ''}" data-v="${t}">${V.Training.CARDIO_MODES[t].ico} ${TYPES[t].zh}</button>`).join('')}</div></div>
        ${nativeGps() ? `<div class="row-between" style="margin:6px 0 14px"><div><b style="font-size:14px">Voice updates</b><div class="tiny muted">Every km on a run, every 5 km on a ride; distance, time and pace / speed, even with the screen locked</div></div><div class="switch on" id="rr-voice"></div></div>` : ''}
        <button class="run-go" id="rr-go">Start</button>
        <p class="tiny muted" style="text-align:center;margin-top:14px;line-height:1.6">${nativeGps()
          ? 'Keeps recording with the screen locked or in another app (distance shows in the notification) · the route stays on your phone and your own server and is never sent to a map service'
          : 'Web version: keep this page open with the screen on while recording; to record with the screen locked, use the Vital app'}</p>
      </div>`, (sheet) => {
      sheet.querySelectorAll('#rr-type .seg-b').forEach((b) => b.addEventListener('click', () => {
        st.type = b.dataset.v; sheet.querySelectorAll('#rr-type .seg-b').forEach((x) => x.classList.toggle('on', x === b)); UI().haptic();
      }));
      const vs = $('#rr-voice', sheet);
      if (vs) vs.addEventListener('click', () => { st.voice = !st.voice; vs.classList.toggle('on', st.voice); UI().haptic(); });
      $('#rr-go', sheet).addEventListener('click', async (ev) => {
        const btn = ev.currentTarget;
        btn.disabled = true; btn.textContent = 'Starting GPS…';
        UI().unlockAudio();
        try {
          await startSource(st.type, st.voice);
          UI().ktStart(); UI().haptic([10, 40]);
          UI().openSheet(liveHTML(), mountLive, { cls: 'tall' });
          UI().render();
        } catch (err) {
          btn.disabled = false; btn.textContent = 'Start';
          startError(err);
        }
      });
    });
  }
  function startError(err) {
    const code = err && err.code;
    if (code === 'GPS_OFF') {
      const ios = V.Native.platform === 'ios';
      UI().openSheet(`<h3>GPS is off</h3><div class="sheet-sub">${ios ? 'Turn on Location Services in Settings → Privacy &amp; Security → Location Services' : 'Turn on Location on your phone'}, then come back and tap Start.</div>
        <div class="btn-row"><button class="btn btn-block" data-action="close">Cancel</button><button class="btn btn-primary btn-block" id="gps-set">Location settings</button></div>`, (sheet) => {
        $('#gps-set', sheet).addEventListener('click', () => { plugin().openLocationSettings(); UI().closeSheet(); });
      });
    } else if (code === 'NO_PERMISSION') {
      UI().toast(V.Native.platform === 'ios' ? 'Recording the route needs location permission — choose "While Using the App" in Settings → Vital → Location'
        : 'Recording the route needs location permission — turn it on in Settings → Apps → Vital → Permissions', 'warn');
    } else {
      UI().toast(String((err && err.message) || err).slice(0, 120), 'warn');
    }
  }

  function liveHTML() {
    const ride = !!(R && R.type === 'ride');
    return `<div class="run-live" id="rl">
      <div class="row-between"><span class="rl-gps" id="rl-gps">Finding GPS…</span><button class="icon-btn" data-run="hide" aria-label="Minimize">⌄</button></div>
      <div class="rl-dist"><b id="rl-km">0.00</b><span>km</span></div>
      <div class="rl-grid">
        <div><b id="rl-time">0:00</b><span>Time</span></div>
        <div><b id="rl-pace">—</b><span>Current ${rateLbl(ride)}${ride ? ' km/h' : ''}</span></div>
        <div><b id="rl-avg">—</b><span>Avg ${rateLbl(ride)}${ride ? ' km/h' : ''}</span></div>
      </div>
      <div class="rl-map" id="rl-map"></div>
      <div class="rl-plan" id="rl-plan"></div>
      <div class="rl-btns" id="rl-btns"></div>
      <p class="tiny muted" style="text-align:center;margin-top:10px">${nativeGps() ? 'OK to lock the screen · live distance in the notification · minimized? Tap the banner at the top of Today to come back' : 'Keep this page open in front'}</p>
    </div>`;
  }
  function mountLive(sheet) {
    const root = $('#rl', sheet);
    root.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-run]');
      if (!b) return;
      const act = b.dataset.run;
      UI().haptic();
      if (act === 'hide') UI().closeSheet();
      else if (act === 'pause') { await pauseRun(); paintLive(liveStats(R)); }
      else if (act === 'resume') { await resumeRun(); UI().ktStart(); paintLive(liveStats(R)); }
      else if (act === 'finish') { root.dataset.confirm = '1'; paintLive(liveStats(R)); }
      else if (act === 'cancel-finish') { delete root.dataset.confirm; paintLive(liveStats(R)); }
      else if (act === 'stop') {
        b.disabled = true;
        const r = await stopRun();
        UI().ktBeep('done'); UI().ktVibrate('done');
        if (r) openSummary(r, false);
        UI().render();
      }
    });
    if (R) paintLive(liveStats(R));
  }
  function paintLive(st) {
    const root = $('#rl');
    if (!root || !R) return;
    $('#rl-km').textContent = st.km.toFixed(2);
    $('#rl-time').textContent = RC.fmtDur(st.mov);
    const ride = R.type === 'ride';
    $('#rl-pace').textContent = R.paused ? 'Paused' : rate(ride, st.cur);
    $('#rl-avg').textContent = rate(ride, st.avg);
    const gps = $('#rl-gps');
    const fresh = st.fixAge != null && st.fixAge < 10000;
    gps.textContent = R.paused ? '⏸ Paused' : fresh ? `● GPS ±${Math.round(st.acc)} m` : 'Finding GPS…';
    gps.className = 'rl-gps' + (R.paused ? ' paused' : fresh ? ' ok' : '');
    $('#rl-map').innerHTML = st.kept.length >= 2 ? RC.routeSVG(st.kept.map((p) => [p[0], p[1]]), { w: 320, h: 170, markers: false }) : '<div class="rl-map-empty">Your route shows up here once you start moving</div>';
    $('#rl-plan').textContent = R.plan ? R.plan.text : '';
    const confirm = root.dataset.confirm === '1';
    $('#rl-btns').innerHTML = confirm
      ? `<div class="tiny muted" style="text-align:center;margin-bottom:8px">Finish this ${lower(TYPES[R.type].zh)}?</div><div class="btn-row"><button class="btn btn-block" data-run="cancel-finish">Not yet</button><button class="btn btn-primary btn-block" data-run="stop">Finish &amp; save</button></div>`
      : R.paused
        ? `<div class="btn-row"><button class="run-btn go" data-run="resume">▶ Resume</button><button class="run-btn stop" data-run="finish">■ Finish</button></div>`
        : `<button class="run-btn pause" data-run="pause">❚❚ Pause</button>`;
  }
  function paintBanner(st) {
    const el = $('#run-banner-txt');
    if (el && R) el.textContent = `${st.km.toFixed(2)} km · ${RC.fmtDur(st.mov)}${R.paused ? ' · paused' : ''}`;
  }
  function bannerHTML() {
    if (!R) return '';
    const st = liveStats(R);
    return `<div class="card run-banner" data-action="run-open" role="button">
      <span class="rb-dot ${R.paused ? 'paused' : ''}"></span>
      <div class="rb-body"><b>Recording ${lower(TYPES[R.type].zh)}</b><span id="run-banner-txt">${st.km.toFixed(2)} km · ${RC.fmtDur(st.mov)}</span></div>
      <span class="rb-go">Open ${Icons.chev}</span>
    </div>`;
  }

  /* ------------------------------ summary & save ------------------------------ */
  function openSummary(r, recovered) {
    const s = RC.summarize(r.points, { maxSpeed: maxSpeed(r) });
    // time = clock time minus pauses (what the live screen showed); the track's own time as a fallback
    const activeSec = Math.round(((r.endedAt || now()) - r.startedAt - (r.pausedTotal || 0)) / 1000);
    const secUse = activeSec > 0 ? activeSec : s.moving;
    const iso = isoOf(r.startedAt);
    const plan = r.plan || planFor(iso);
    const ride = r.type === 'ride';
    // the plan's effort only fits when the session matches the planned run / ride
    const st = { kind: (plan.mode || 'run') === r.type ? (plan.kind || 'easy') : 'easy' };
    const avg = s.km > 0.05 ? secUse / s.km : null;
    const tooShort = s.km < 0.1;
    UI().openSheet(`
      <h3>${recovered ? 'Recovered an unsaved session' : TYPES[r.type].zh + ' complete 🎉'}</h3>
      <div class="sheet-sub">${V.humanDate(iso)} · started ${new Date(r.startedAt).toTimeString().slice(0, 5)}${recovered ? ' · the app was closed mid-session; this is what was recorded' : ''}</div>
      <div class="run-hero">${RC.routeSVG(RC.decode(s.poly), { w: 340, h: 190 })}</div>
      <div class="run-stats">
        <div><b>${s.km.toFixed(2)}</b><span>km</span></div>
        <div><b>${RC.fmtDur(secUse)}</b><span>Time</span></div>
        <div><b>${rate(ride, avg)}</b><span>Avg ${rateLbl(ride)} ${rateUnit(ride)}</span></div>
        <div><b>${s.gain}</b><span>Climb m</span></div>
      </div>
      ${tooShort ? '<p class="food-warn">Very short distance — GPS may not have locked on. Discard it, or save it anyway.</p>' : ''}
      ${splitsHTML(s.splits, s.tail, ride)}
      <div class="fld"><span>Effort</span><div class="seg" id="rs-kind">${KINDS.map(([v, t]) => `<button class="seg-b ${st.kind === v ? 'on' : ''}" data-v="${v}">${t}</button>`).join('')}</div></div>
      <div class="field"><label>Avg heart rate (optional, e.g. from WHOOP)</label><input id="rs-hr" type="number" inputmode="numeric" placeholder="e.g. 138"></div>
      <div class="btn-row">
        <button class="btn btn-danger btn-block" id="rs-drop">Discard</button>
        <button class="btn btn-primary btn-block" id="rs-save">Save ✓</button>
      </div>`, (sheet) => {
      sheet.querySelectorAll('#rs-kind .seg-b').forEach((b) => b.addEventListener('click', () => {
        st.kind = b.dataset.v; sheet.querySelectorAll('#rs-kind .seg-b').forEach((x) => x.classList.toggle('on', x === b)); UI().haptic();
      }));
      $('#rs-drop', sheet).addEventListener('click', async (e) => {
        const b = e.currentTarget;
        if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'Really discard?'; return; }
        await forget(r); UI().closeSheet(); UI().toast('Discarded');
      });
      $('#rs-save', sheet).addEventListener('click', async () => {
        const hr = Number($('#rs-hr', sheet).value) || null;
        const run = {
          id: 'r' + r.startedAt.toString(36),
          start: new Date(r.startedAt).toISOString(), end: new Date(r.endedAt || now()).toISOString(),
          type: TYPES[r.type].zh, kind: st.kind, sec: secUse, km: s.km, gain: s.gain,
          splits: s.splits, tail: s.tail, poly: s.poly, avgHR: hr, src: r.src,
        };
        saveRun(iso, run);
        await forget(r);
        UI().closeSheet();
        UI().toast(`Saved ${lower(run.type)} ${run.km.toFixed(2)} km · counts toward this week's cardio`);
      });
    });
  }
  function splitsHTML(splits, tail, ride) {
    if (!splits.length && !tail) return '';
    const all = splits.map((sec, i) => ({ lbl: `${i + 1}`, sec, pace: sec }));
    if (tail) all.push({ lbl: `${(tail.m / 1000).toFixed(2)}`, sec: tail.sec, pace: tail.sec / (tail.m / 1000), partial: true });
    const fastest = Math.min(...all.map((x) => x.pace));
    return `<div class="splits"><div class="splits-head"><span>km</span><span>${ride ? 'Speed km/h' : 'Pace'}</span><span></span></div>${all.map((x) => {
      const w = Math.max(20, Math.round(100 * fastest / x.pace));   // bar length ∝ speed, fastest km = full width
      return `<div class="split-row ${x.pace === fastest && all.length > 1 ? 'best' : ''}"><span>${x.lbl}</span><span>${rate(ride, x.pace)}</span><i style="width:${w}%"></i></div>`;
    }).join('')}</div>`;
  }

  // a run is stored in log.runs and rolled into log.aerobic (what the rest of the app reads)
  function rollup(runs, manual) {
    const sec = runs.reduce((s, r) => s + (Number(r.sec) || 0), 0);
    const km = runs.reduce((s, r) => s + (Number(r.km) || 0), 0);
    const last = runs[runs.length - 1];
    const hrs = runs.filter((r) => r.avgHR);
    return {
      done: runs.length > 0 || !!(manual && manual.done),
      minutes: Math.round(sec / 60) + (manual ? Number(manual.minutes) || 0 : 0),
      km: Math.round((km + (manual ? Number(manual.km) || 0 : 0)) * 100) / 100 || null,
      avgHR: hrs.length ? Math.round(hrs.reduce((s, r) => s + r.avgHR, 0) / hrs.length) : (manual ? manual.avgHR : null),
      type: last ? last.type : (manual ? manual.type : ''),
      kind: last ? last.kind : (manual ? manual.kind : ''),
    };
  }
  // log.aerobic for a day = its GPS runs + its smart-trainer rides (ride-ui.js) + any manual entry.
  // `field` / `list` replace one of the two lists; a manual Cardio entry logged before the first
  // recorded session is kept (aerobicManual) and added on top.
  function rollupDay(log, field, list) {
    const runs = field === 'runs' ? list : (log.runs || []);
    const indoor = field === 'indoor' ? list : (log.indoor || []);
    const before = (log.runs || []).length + (log.indoor || []).length;
    const manual = !before && log.aerobic && log.aerobic.done ? log.aerobic : (log.aerobicManual || null);
    const all = runs.concat(indoor).sort((a, b) => (a.start || 0) - (b.start || 0));
    const patch = { [field]: list, aerobic: all.length || manual ? rollup(all, manual) : { done: false, minutes: 0, km: null, avgHR: null, type: '', kind: '' } };
    if (manual && !log.aerobicManual) patch.aerobicManual = manual;
    return patch;
  }
  function saveRun(iso, run) {
    const log = Store.getLog(iso);
    Store.setLog(iso, rollupDay(log, 'runs', (log.runs || []).filter((x) => x.id !== run.id).concat([run])));
  }
  function deleteRun(iso, id) {
    const log = Store.getLog(iso);
    Store.setLog(iso, rollupDay(log, 'runs', (log.runs || []).filter((r) => r.id !== id)));
  }

  /* ------------------------------ run detail ------------------------------ */
  function openDetail(iso, id) {
    const run = (Store.getLog(iso).runs || []).find((r) => r.id === id);
    if (!run) return;
    const pts = RC.decode(run.poly || '');
    const ride = isRideType(run.type);
    UI().openSheet(`
      <h3>${esc(run.type)} · ${Number(run.km).toFixed(2)} km</h3>
      <div class="sheet-sub">${V.humanDate(iso)} · ${new Date(run.start).toTimeString().slice(0, 5)} · ${(KINDS.find((k) => k[0] === run.kind) || [0, ''])[1]}</div>
      <div class="run-hero">${RC.routeSVG(pts, { w: 340, h: 200 })}</div>
      <div class="run-stats">
        <div><b>${Number(run.km).toFixed(2)}</b><span>km</span></div>
        <div><b>${RC.fmtDur(run.sec)}</b><span>Time</span></div>
        <div><b>${rate(ride, run.km > 0 ? run.sec / run.km : null)}</b><span>Avg ${rateLbl(ride)}${ride ? ' km/h' : ''}</span></div>
        <div><b>${run.avgHR || '—'}</b><span>Avg HR</span></div>
      </div>
      ${splitsHTML(run.splits || [], run.tail, ride)}
      <div class="btn-row" style="margin-top:14px">
        <button class="btn btn-danger btn-block" id="rd-del">Delete</button>
        <button class="btn btn-primary btn-block" data-action="close">Close</button>
      </div>`, (sheet) => {
      $('#rd-del', sheet).addEventListener('click', (e) => {
        const b = e.currentTarget;
        if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'Really delete?'; return; }
        deleteRun(iso, id); UI().closeSheet(); UI().toast('Deleted');
      });
    });
  }

  /* ------------------------------ lists / stats ------------------------------ */
  function allRuns(days) {
    const out = [];
    const since = V.addDays(V.todayISO(), -(days || 3650));
    Object.keys(Store.state.logs).sort().reverse().forEach((d) => {
      if (d < since) return;
      (Store.state.logs[d].runs || []).slice().reverse().forEach((r) => out.push(Object.assign({ date: d }, r)));
    });
    return out;
  }
  function runRow(r) {
    return `<button class="run-row" data-action="run-detail" data-date="${r.date}" data-id="${esc(r.id)}">
      <span class="rr-map">${RC.routeSVG(RC.decode(r.poly || ''), { w: 64, h: 48, pad: 5, width: 2.2, markers: false })}</span>
      <span class="rr-body"><b>${Number(r.km).toFixed(2)} km ${esc(lower(r.type))}</b><small>${V.humanDate(r.date)} · ${RC.fmtDur(r.sec)} · ${rate(isRideType(r.type), r.km > 0 ? r.sec / r.km : null)} ${rateUnit(isRideType(r.type))}${r.avgHR ? ' · ' + r.avgHR + ' bpm' : ''}</small></span>
      <span class="rr-go">${Icons.chev}</span>
    </button>`;
  }
  // today's GPS runs, for the cardio card
  function todayRunsHTML(iso) {
    const runs = (Store.getLog(iso).runs || []).slice().reverse();
    return runs.length ? `<div class="run-list" style="margin-bottom:10px">${runs.map((r) => runRow(Object.assign({ date: iso }, r))).join('')}</div>` : '';
  }
  function statsHTML() {
    const runs = allRuns(365);
    const today = V.todayISO();
    const T = V.Training;
    // weekly km (GPS runs + manual running entries) — last 8 weeks
    const bars = [];
    for (let w = 7; w >= 0; w--) {
      const days = T.weekDates(V.addDays(today, -w * 7));
      let km = 0;
      days.forEach((d) => { const a = (Store.state.logs[d] || {}).aerobic; if (a && a.done && RUN_RE.test(a.type || '')) km += Number(a.km) || 0; });
      const ws = days[0];
      bars.push({ label: Number(ws.slice(5, 7)) + '/' + Number(ws.slice(8)), value: Math.round(km * 10) / 10, color: 'url(#grad-move)' });
    }
    const month = runs.filter((r) => r.date.slice(0, 7) === today.slice(0, 7) && RUN_RE.test(r.type));
    const monthKm = month.reduce((s, r) => s + Number(r.km || 0), 0);
    // rides this month, GPS or logged by hand (both end up in log.aerobic)
    let rideKm = 0, rideN = 0;
    Object.keys(Store.state.logs).forEach((d) => {
      const a = Store.state.logs[d].aerobic;
      if (d.slice(0, 7) === today.slice(0, 7) && a && a.done && T.isRide(a)) { rideKm += Number(a.km) || 0; rideN++; }
    });
    const bests = { km1: null, km5: null, km10: null };
    runs.filter((r) => RUN_RE.test(r.type)).forEach((r) => {
      const b = RC.bestEfforts(r.splits);
      ['km1', 'km5', 'km10'].forEach((k) => { if (b[k] && (!bests[k] || b[k] < bests[k].sec)) bests[k] = { sec: b[k], date: r.date }; });
    });
    const best = (k, lbl) => `<div class="stat"><div class="n" style="font-size:19px">${bests[k] ? RC.fmtDur(bests[k].sec) : '—'}</div><div class="l">${lbl}${bests[k] ? ' · ' + bests[k].date.slice(5).replace('-', '/') : ''}</div></div>`;
    return `
      <div class="card">
        <div class="card-head"><h2>Runs · Rides</h2><span class="sub">This month: ran ${monthKm.toFixed(1)} km · ${month.length} by GPS${rideN ? ` · rode ${rideKm.toFixed(1)} km in ${rideN} ${rideN === 1 ? 'ride' : 'rides'}` : ''}</span></div>
        ${Charts.barChart(bars, { height: 130 })}
        <div class="statgrid" style="margin-top:12px">${best('km1', 'Fastest 1 km')}${best('km5', 'Fastest 5 km')}${best('km10', 'Fastest 10 km')}</div>
        ${runs.length ? `<div class="run-list" style="margin-top:12px">${runs.slice(0, 6).map(runRow).join('')}</div>`
          : '<p class="tiny muted" style="margin-top:12px">Record a run or ride with GPS from the Cardio card on Today; routes, pace / speed and splits show up here.</p>'}
      </div>`;
  }

  /* ------------------------------ recovery on launch ------------------------------ */
  async function recover() {
    if (nativeGps()) {
      try {
        const s = await plugin().getState({ since: 0 });
        if (s && s.active) {
          R = { src: 'native', type: TYPES[s.type] ? s.type : 'run', startedAt: s.startedAt, pausedTotal: s.pausedTotal || 0, pausedAt: s.pausedAt || 0, paused: !!s.paused, segment: s.segment || 0, points: s.points || [] };
          R.plan = planFor(isoOf(R.startedAt));
          const every = TYPES[R.type].cue;
          lastCue = Math.floor(liveStats(R).km / every) * every;
          startTicker();
          UI().render();
          UI().toast(`${TYPES[R.type].zh} still recording · tap the banner at the top of Today to return`);
        } else if (s && s.recovered && Array.isArray(s.points) && s.points.length > 1) {
          const r = { src: 'native', type: TYPES[s.type] ? s.type : 'run', startedAt: s.startedAt, pausedTotal: s.pausedTotal || 0, pausedAt: 0, paused: false, segment: s.segment || 0, points: s.points };
          const lastT = s.points[s.points.length - 1][4];
          r.endedAt = lastT;
          openSummary(r, true);
        }
      } catch (e) { /* no plugin state — nothing to recover */ }
      return;
    }
    try {
      const raw = JSON.parse(localStorage.getItem(WEB_KEY) || 'null');
      if (raw && Array.isArray(raw.points) && raw.points.length > 1 && now() - raw.startedAt < 12 * 3600 * 1000) {
        raw.endedAt = raw.points[raw.points.length - 1][4];
        raw.src = 'web';
        openSummary(raw, true);
      }
    } catch (e) {}
  }

  V.RunUI = { openTracker, bannerHTML, todayRunsHTML, statsHTML, openDetail, recover, isActive: () => !!R, saveRun, rollup, rollupDay };
})();
