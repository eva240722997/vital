/* ============================================================
   mind-ui.js — Mindfulness / Breathing guided session: the Today card, the setup
   sheet (practice · length · daily goal · cue switches · manual check)
   and the session itself — a circle that grows on the in-breath and
   shrinks on the out-breath, with soft tones / vibration so it can be
   followed with eyes closed, and a bell at the start, at every interval
   or body part, and at the end.
   Pacing and crediting come from mind-core.js. Time is written to
   log.mindfulness as it is earned: on finish, on ending early, on pause,
   and as a checkpoint when the app is hidden (which also pauses the
   session — time nobody was following is never counted).
   ============================================================ */
(function () {
  'use strict';

  const V = window.Vital;
  const M = V.MindCore;
  const { Store, Icons } = V;
  const UI = () => V.UI;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));

  const LENGTHS = [3, 5, 10, 15, 20, 30];           // session length choices, minutes
  const GOAL = { min: 5, max: 60, step: 5 };        // daily goal, minutes
  const LEAD = 5;                                   // seconds to settle before the first breath
  const MAX_DT = 1500;                              // ms one tick may add — a stalled page doesn't earn the gap
  const SCALE = { full: 1.12, empty: 0.55, rest: 0.86 };
  const BUZZ = { in: [45], out: [30, 90, 30], hold: [15], bell: [60], done: [70, 60, 70, 60, 140] };

  const fmtClock = (sec) => { sec = Math.max(0, Math.round(sec)); return Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0'); };
  const fmtDur = (sec) => { sec = Math.max(0, Math.round(sec)); const m = Math.floor(sec / 60), s = sec % 60; return m ? `${m} min${s ? ` ${s} s` : ''}` : `${s} s`; };
  const wholeMin = (sec) => Math.floor(sec / 60);
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  const streak = () => Store.streak((l) => l.mindfulness.done);

  // the saved setup, with anything out of range (or from a newer / older build) put back in range
  function prefs() {
    const d = Store.profile.mind || {};
    const goal = Math.round(Number(d.goalMin)), min = Number(d.min);
    return {
      goalMin: goal > 0 ? Math.max(GOAL.min, Math.min(GOAL.max, goal)) : 10,
      practice: M.practice(d.practice).id,
      min: LENGTHS.includes(min) ? min : 10,
      sound: d.sound !== false,
      buzz: d.buzz !== false,
    };
  }

  /* ------------------------------- Today card ------------------------------- */
  function cardHTML(iso, closed) {
    const log = Store.getLog(iso), pf = prefs(), p = M.practice(pf.practice);
    const sec = M.daySec(log), done = !!log.mindfulness.done;
    const pct = Math.min(100, Math.round((sec / (pf.goalMin * 60)) * 100));
    return `
      <div class="habit ${done ? 'done' : ''} ${closed ? 'closed' : ''}" data-habit="mind" data-action="open-sheet" data-sheet="mind">
        <div class="habit-ico" style="background:var(--mind-soft);color:var(--mind)">${Icons.mind}</div>
        <div class="habit-body">
          <div class="h-title">Mindfulness / Breathing <span class="mini-play" style="color:var(--mind);background:var(--mind-soft)">▶ Guided</span>${closed ? ' <span class="done-tag">✓ Done today</span>' : ''}</div>
          <div class="h-sub">${p.zh} · ${pf.min} min · breathe with the circle</div>
          ${sec > 0 ? `<div class="bar sm md-bar"><i style="width:${pct}%"></i></div>` : ''}
        </div>
        <div class="habit-right">
          <div style="text-align:right"><div style="font-weight:800;font-size:17px;line-height:1">${wholeMin(sec)}<span class="muted" style="font-size:12px;font-weight:600">/${pf.goalMin}</span></div>${done
            ? '<div class="tiny md-ok">✓ Goal met</div>' : '<div class="tiny muted">min</div>'}</div>
        </div>
      </div>`;
  }

  /* --------------------------------- cues --------------------------------- */
  // Synthesized on the app's shared (gesture-unlocked) AudioContext. Pitches sit above
  // ~350 Hz on purpose: a phone speaker barely reproduces anything lower.
  function tone(ctx, t, f0, f1, dur, peak) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + dur * 0.85);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + Math.min(0.2, dur * 0.3));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(ctx.destination);
    o.start(t); o.stop(t + dur + 0.05);
  }
  // in = a rising glide, out = a longer falling one, hold = one short soft note
  function playCue(kind) {
    try {
      const ctx = UI().audioCtx(); if (!ctx) return;
      const t = ctx.currentTime + 0.01;
      if (kind === 'in') tone(ctx, t, 392, 523, 1.0, 0.07);
      else if (kind === 'out') tone(ctx, t, 523, 349, 1.3, 0.07);
      else tone(ctx, t, 440, 440, 0.35, 0.035);
    } catch (e) {}
  }
  // a struck-bowl sound: a fundamental with two quieter, faster-fading inharmonic partials
  function playBell(n) {
    try {
      const ctx = UI().audioCtx(); if (!ctx) return;
      for (let k = 0; k < (n || 1); k++) {
        const t = ctx.currentTime + 0.01 + k * 1.6;
        [[1, 0.11, 3.2], [2.76, 0.035, 1.8], [5.4, 0.012, 0.9]].forEach(([mul, peak, dur]) => {
          const o = ctx.createOscillator(), g = ctx.createGain();
          o.type = 'sine'; o.frequency.value = 528 * mul;
          g.gain.setValueAtTime(0.0001, t);
          g.gain.exponentialRampToValueAtTime(peak, t + 0.008);
          g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
          o.connect(g); g.connect(ctx.destination);
          o.start(t); o.stop(t + dur + 0.05);
        });
      }
    } catch (e) {}
  }
  function vibrate(kind) { try { if (navigator.vibrate) navigator.vibrate(BUZZ[kind]); } catch (e) {} }

  /* ------------------------------ setup sheet ------------------------------ */
  function open() {
    const A = UI().App;
    const iso = A.viewDate;
    const cfg = prefs();
    const canBuzz = !!navigator.vibrate;
    const awakeNote = V.Native.canKeepAwake() ? 'Screen stays on during the session' : 'This browser can\'t keep the screen on · lengthen auto-lock for now';

    const html = `
      <h3>Mindfulness / Breathing</h3>
      <div class="sheet-sub" id="md-sub">Pick a practice and a length, then breathe with the circle. Sitting or lying down both work — if your back is bothering you, lie on your back with your calves up on a chair.${iso !== V.todayISO() ? `<br>Logging to: <b>${V.humanDate(iso)}</b>` : ''}</div>
      <div id="md-config">
        <div class="md-today"><span id="md-today"></span><span class="tiny" id="md-streak"></span></div>
        <div class="bar sm md-bar"><i id="md-today-bar"></i></div>

        <div class="section-label" style="margin:18px 4px 8px">Practice</div>
        <div class="lb-ex">${M.PRACTICES.map((p) => `<button class="chip ${cfg.practice === p.id ? 'on' : ''}" data-p="${p.id}" type="button">${p.zh}</button>`).join('')}</div>
        <div class="md-desc" id="md-desc"></div>

        <div class="section-label" style="margin:18px 4px 8px">Length</div>
        <div class="seg md-len">${LENGTHS.map((n) => `<button class="seg-b ${cfg.min === n ? 'on' : ''}" data-len="${n}" type="button">${n}<small> min</small></button>`).join('')}</div>

        <button class="btn btn-primary btn-block" id="md-start" type="button" style="margin-top:16px"></button>
        <p class="tiny muted" style="text-align:center;margin-top:10px" id="md-est"></p>

        <div class="kt-cfg" style="margin-top:18px">
          <div class="kt-cfg-row">
            <div><div class="lbl">Daily goal</div><div class="sub">Reach it and the day is checked off ✓ · streaks count by it</div></div>
            <div class="stepper"><button data-goal="-1" type="button">−</button>
              <span class="val" id="md-goal"></span>
              <button data-goal="1" type="button">+</button></div>
          </div>
          <div class="kt-cfg-row"><div><div class="lbl">Sound cues</div><div class="sub">Start / end bells + in- and out-breath tones (follow with your eyes closed)</div></div>
            <div class="switch ${cfg.sound ? 'on' : ''}" id="md-sound"></div></div>
          ${canBuzz ? `<div class="kt-cfg-row"><div><div class="lbl">Vibration cues</div><div class="sub">One buzz to breathe in · two to breathe out (works on silent)</div></div>
            <div class="switch ${cfg.buzz ? 'on' : ''}" id="md-buzz"></div></div>` : ''}
          <div class="kt-cfg-row">
            <div><div class="lbl">Manual check-off</div><div class="sub">Counts without the timer here (e.g. you practiced somewhere else)</div></div>
            <button class="dc-man" id="md-man" type="button" aria-label="Manual check-off"><span class="check">${Icons.check}</span></button>
          </div>
        </div>
      </div>
      <div id="md-stage" style="display:none">
        <div class="kt-exname" id="md-name"></div>
        <div class="kt-ring"><div class="kt-circle mind-work"></div><div class="md-center"><div class="kt-count"></div><div class="kt-phase"></div></div></div>
        <div class="kt-meta" id="md-meta"></div>
        <div class="kt-cuewrap"><div class="kt-cue" id="md-cue"></div></div>
        <div class="kt-bar"><i id="md-bar-i"></i></div>
        <div class="kt-controls">
          <button class="btn btn-block" id="md-pause" type="button">Pause</button>
          <button class="btn btn-block" id="md-stop" type="button">Finish</button>
        </div>
        <p class="tiny muted" style="text-align:center;margin-top:12px">${awakeNote} · pauses automatically in the background · dizzy or tingling hands and feet? Go back to natural breathing</p>
      </div>`;

    UI().openSheet(html, (sheet) => {
      // the setup is saved once — on Start or when the sheet closes — not on every tap
      const save = () => {
        const cur = prefs();
        if (Object.keys(cur).some((k) => cur[k] !== cfg[k])) Store.setProfile({ mind: Object.assign({}, cfg) });
        // a lowered goal that this day's sessions already meet counts right away
        const met = M.settle(Store.getLog(iso).mindfulness, cfg.goalMin);
        if (met) Store.setLog(iso, { mindfulness: met });
      };
      A._sheetCleanup = save;
      const upd = () => {
        const p = M.practice(cfg.practice), pl = M.plan(cfg.practice, cfg.min);
        $('#md-desc', sheet).innerHTML = `<b>${p.sub}</b>${p.why}`;
        $('#md-start', sheet).textContent = `Start · ${cfg.min} min`;
        $('#md-est', sheet).textContent = (p.phases ? `${plural(pl.cycles, 'breath', 'breaths')} · ${fmtClock(pl.total)}`
          : p.parts ? `${p.parts.length} parts · about ${fmtDur(pl.per)} each`
            : pl.segs > 1 ? `${plural(pl.segs - 1, 'bell', 'bells')} along the way` : 'Bells only at the start and end') + ' · every minute you do is logged';
        $('#md-goal', sheet).innerHTML = `${cfg.goalMin}<small>min</small>`;
        const log = Store.getLog(iso), sec = M.daySec(log), n = (log.mindfulness.sessions || []).length;
        $('#md-today', sheet).innerHTML = `${V.humanDate(iso)} <b>${wholeMin(sec)}</b> / ${cfg.goalMin} min${n ? ` · ${plural(n, 'session', 'sessions')}` : ''}${log.mindfulness.done ? ' <span class="md-ok">✓ Goal met</span>' : ''}`;
        $('#md-today-bar', sheet).style.width = Math.min(100, Math.round((sec / (cfg.goalMin * 60)) * 100)) + '%';
        const days = streak();
        $('#md-streak', sheet).textContent = days ? `🔥 ${days}-day streak` : '';
        $('#md-man .check', sheet).classList.toggle('on', !!log.mindfulness.done);
      };
      upd();

      $$('[data-p]', sheet).forEach((b) => b.addEventListener('click', () => {
        cfg.practice = b.dataset.p;
        $$('[data-p]', sheet).forEach((x) => x.classList.toggle('on', x === b));
        upd(); UI().haptic();
      }));
      $$('[data-len]', sheet).forEach((b) => b.addEventListener('click', () => {
        cfg.min = Number(b.dataset.len);
        $$('[data-len]', sheet).forEach((x) => x.classList.toggle('on', x === b));
        upd(); UI().haptic();
      }));
      $$('[data-goal]', sheet).forEach((b) => b.addEventListener('click', () => {
        cfg.goalMin = Math.max(GOAL.min, Math.min(GOAL.max, cfg.goalMin + Number(b.dataset.goal) * GOAL.step));
        upd(); UI().haptic();
      }));
      const soundSw = $('#md-sound', sheet);
      soundSw.addEventListener('click', () => {
        cfg.sound = !cfg.sound;
        soundSw.classList.toggle('on', cfg.sound);
        if (cfg.sound) { UI().unlockAudio(); setTimeout(() => playBell(1), 60); }   // hear what it will sound like
        UI().haptic();
      });
      const buzzSw = $('#md-buzz', sheet);
      if (buzzSw) buzzSw.addEventListener('click', () => {
        cfg.buzz = !cfg.buzz;
        buzzSw.classList.toggle('on', cfg.buzz);
        if (cfg.buzz) vibrate('out');
      });
      // manual check-off: tap = today counts as done · tap again = undo it (timed sessions are kept)
      $('#md-man', sheet).addEventListener('click', () => {
        const m = Store.getLog(iso).mindfulness;
        const patch = M.check(m, !m.done, cfg.goalMin);
        if (!patch) { UI().toast('The timer already met the goal · nothing to undo', 'info'); return; }
        UI().haptic(); Store.setLog(iso, { mindfulness: patch }); upd();
      });
      $('#md-start', sheet).addEventListener('click', () => { save(); UI().unlockAudio(); run(sheet, cfg, iso); });
    });
  }

  /* -------------------------------- session -------------------------------- */
  function run(sheet, cfg, iso) {
    const A = UI().App;
    const pl = M.plan(cfg.practice, cfg.min), p = pl.p;
    const paced = !!p.phases;
    const canBuzz = cfg.buzz && !!navigator.vibrate;
    const $s = (sel) => sheet.querySelector(sel);
    $s('#md-config').style.display = 'none';
    $s('#md-sub').style.display = 'none';
    $s('#md-stage').style.display = 'block';
    const circle = $s('.kt-circle'), countEl = $s('.kt-count'), phaseEl = $s('.kt-phase');
    const nameEl = $s('#md-name'), metaEl = $s('#md-meta'), cueEl = $s('#md-cue'), barI = $s('#md-bar-i');
    const pauseBtn = $s('#md-pause'), stopBtn = $s('#md-stop');
    // ms = session time earned so far (the lead-in and pauses are not in it) · saved = seconds already written
    const st = { lead: LEAD * 1000, ms: 0, key: null, sec: null, cue: null, paused: false, finished: false, saved: 0, t0: new Date().toISOString(), iv: null, idleT: null, _last: null };
    const bell = (n) => { if (cfg.sound) playBell(n); };
    const buzz = (kind) => { if (canBuzz) vibrate(kind); };

    // Screen stays on while the session runs; while paused it's released after 10 idle
    // minutes, so an abandoned session doesn't pin the screen on forever.
    function holdAwake(running) {
      clearTimeout(st.idleT);
      if (running) V.Native.keepAwake(true);
      else st.idleT = setTimeout(() => V.Native.keepAwake(false), 10 * 60 * 1000);
    }
    // the circle follows the lungs: it reaches full size at the end of an in-breath and its
    // smallest at the end of an out-breath, and stays put through a hold
    function setCircle(pos, sec) {
      circle.classList.toggle('hold', !!pos && pos.kind === 'hold');
      if (!paced) { circle.style.transition = 'transform 0.8s ease'; circle.style.transform = `scale(${SCALE.rest})`; return; }
      const move = pos && pos.kind !== 'hold';
      circle.style.transition = move ? `transform ${Math.max(0.2, sec)}s cubic-bezier(0.37, 0, 0.63, 1)` : 'transform 0.4s ease';
      circle.style.transform = `scale(${pos && pos.full ? SCALE.full : SCALE.empty})`;
    }
    function setCue(text) { if (text !== st.cue) { st.cue = text; cueEl.textContent = text; } }

    function commit() {
      const s = Math.floor(st.ms / 1000);
      if (s < M.MIN_CREDIT || s === st.saved) return;
      st.saved = s;
      Store.setLog(iso, { mindfulness: M.commit(Store.getLog(iso).mindfulness, { t: st.t0, p: p.id, s }, cfg.goalMin) });
    }

    // a new breath phase / body part / interval begins
    function enterStep(pos, first) {
      if (paced) {
        phaseEl.textContent = pos.label;
        setCircle(pos, pos.remain);
        if (cfg.sound) playCue(pos.kind);
        buzz(pos.kind);
        return;
      }
      if (p.parts) { nameEl.textContent = pos.label; phaseEl.textContent = `Part ${pos.n} / ${pos.of}`; }
      else phaseEl.textContent = pos.label;
      if (!first) { bell(1); buzz('bell'); }
    }
    function paint() {
      const t = st.ms / 1000, pos = M.at(pl, t);
      if (pos.key !== st.key) { enterStep(pos, st.key == null); st.key = pos.key; st.sec = null; }
      const sec = Math.floor(t);
      if (sec === st.sec) return;
      st.sec = sec;
      const left = pl.total - sec;
      if (paced) {
        countEl.textContent = Math.min(pos.dur, Math.floor(pos.dur - pos.remain) + 1);   // count up, the way breaths are counted
        metaEl.textContent = `${fmtClock(left)} left · breath ${pos.n} / ${pos.of}`;
      } else {
        countEl.textContent = fmtClock(left);
        metaEl.textContent = p.parts ? `${p.zh} · ${fmtClock(Math.ceil(pos.remain))} left in this part` : pos.of > 1 ? `${p.zh} · a bell every ${Math.round(p.bell / 60)} min` : p.zh;
      }
      setCue('💡 ' + M.cueAt(pl, t));
      barI.style.width = Math.min(100, (t / pl.total) * 100) + '%';
    }

    function stopTimers() {
      clearInterval(st.iv); clearTimeout(st.idleT);
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('pagehide', checkpoint);
      V.Native.keepAwake(false);
    }
    function finish() {
      st.finished = true;
      stopTimers();
      commit();
      const sec = M.daySec(Store.getLog(iso)), days = streak();
      nameEl.textContent = 'Done 🎉';
      countEl.classList.remove('clock'); countEl.textContent = '✓'; phaseEl.textContent = 'Done';
      metaEl.textContent = `This session ${fmtDur(st.ms / 1000)} · ${V.humanDate(iso)} ${wholeMin(sec)} / ${cfg.goalMin} min${days ? ` · 🔥 ${days}-day streak` : ''}`;
      setCue('Slowly open your eyes and wiggle your fingers and toes. Carry this ease back into your day.');
      circle.classList.remove('hold', 'mind-work'); circle.classList.add('done');
      circle.style.transition = 'transform 0.6s ease'; circle.style.transform = 'scale(1)';
      barI.style.width = '100%';
      bell(3); buzz('done');
      pauseBtn.style.display = 'none';
      stopBtn.textContent = 'Done ✓'; stopBtn.classList.add('btn-primary');
      UI().toast(`${p.zh} done ✓ · ${fmtDur(st.ms / 1000)}`);
    }
    function setPaused(on, auto) {
      if (st.finished || st.paused === on) return;
      st.paused = on;
      pauseBtn.textContent = on ? 'Resume' : 'Pause';
      holdAwake(!on);
      if (on) {
        const m = getComputedStyle(circle).transform;
        circle.style.transition = 'none'; circle.style.transform = m;
        if (st.lead <= 0) metaEl.textContent = auto ? 'Paused (you left the screen) · tap Resume to carry on' : 'Paused · tap Resume to carry on';
        commit();
      } else if (st.lead <= 0) {
        const pos = M.at(pl, st.ms / 1000);
        setCircle(pos, pos.remain);
        st.sec = null; paint();
      }
    }
    // app hidden / page torn down: write the time so far, and stop the clock — nobody is
    // following a pacer they can't see or hear
    function checkpoint() { if (!st.finished) { commit(); Store.flushNow(); } }
    function onVis() { if (document.hidden) { checkpoint(); setPaused(true, true); } }
    function tick() {
      const now = performance.now();
      let dt = now - (st._last == null ? now : st._last);
      st._last = now;
      if (st.paused || st.finished) return;
      dt = Math.min(dt, MAX_DT);
      if (st.lead > 0) {
        st.lead -= dt;
        if (st.lead > 0) { countEl.textContent = Math.ceil(st.lead / 1000); return; }
        dt = -st.lead; st.lead = 0;
      }
      st.ms = Math.min(pl.total * 1000, st.ms + dt);
      paint();
      if (st.ms >= pl.total * 1000) finish();
    }

    pauseBtn.addEventListener('click', () => setPaused(!st.paused));
    stopBtn.addEventListener('click', () => UI().closeSheet());
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('pagehide', checkpoint);

    // lead-in: one bell, a few seconds to settle, then the first breath
    nameEl.textContent = p.zh;
    countEl.classList.toggle('clock', !paced);
    countEl.textContent = LEAD; phaseEl.textContent = 'Get ready…';
    metaEl.textContent = `${p.sub}`;
    setCue(`Settle in sitting or lying down, shoulders relaxed. You can close your eyes — ${cfg.sound ? 'the sounds will guide you' : canBuzz ? 'the vibrations will guide you' : 'just glance at the circle now and then'}`);
    circle.style.transition = 'transform 0.6s ease';
    circle.style.transform = `scale(${paced ? SCALE.empty : SCALE.rest})`;
    bell(1);
    holdAwake(true);
    st.iv = setInterval(tick, 100);
    A._sheetCleanup = () => {
      const mid = !st.finished;
      stopTimers();   // release the screen first, whatever the commit below does
      if (!mid) return;
      // closed mid-session (Finish / back / backdrop): keep the time already done
      commit();
      const s = Math.floor(st.ms / 1000);
      if (s >= M.MIN_CREDIT) UI().toast(`Finished · ${fmtDur(s)} logged`);
      else if (st.ms > 0) UI().toast(`Under ${M.MIN_CREDIT} s · not counted`, 'warn');
    };
  }

  V.MindUI = { open, cardHTML, prefs };
})();
