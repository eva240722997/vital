/* ============================================================
   mind-core.js — Mindfulness / Breathing session math, shared by the guided
   session (mind-ui.js) and tests: the practices and their on-screen
   cues, where a session is at any elapsed second (which breath phase /
   body part / bell), and how finished time is credited to a day.
   Pure functions; UMD like run-core.js.

   A day's record lives in log.mindfulness:
     { done, minutes, sessions: [{ t: start ISO, p: practice id, s: seconds }] }
   `done` = the daily goal is met, by timed sessions or by a manual check.
   `minutes` is what a check without enough timed sessions stands for —
   that is all the old one-tap check ever stored (done + minutes: 10).
   ============================================================ */
(function (root, factory) {
  const M = factory();
  if (typeof module === 'object' && module.exports) module.exports = M;
  else { root.Vital = root.Vital || {}; root.Vital.MindCore = M; }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // Paced practices have `phases` ([kind, seconds] — in | hold | out); breath awareness has no
  // pacing, only a bell every `bell` seconds; the body scan walks through `parts`.
  const PRACTICES = [
    {
      id: 'slow', zh: 'Slow breathing 4-6', tag: 'Everyday',
      phases: [['in', 4], ['out', 6]],
      sub: 'In 4 s · out 6 s · 6 breaths a minute',
      why: 'An out-breath longer than the in-breath brings your heart rate down with it — the most direct way to ease off the sympathetic "gas pedal." Do it any time of day.',
      cues: [
        'Breathe in through your nose and let your belly rise first; chest and shoulders stay still',
        'Breathe out slower and longer, like cooling a bowl of hot soup',
        'Drop your shoulders, unclench your jaw, let your tongue rest flat',
        'Can\'t keep up? Take two natural breaths, then rejoin the circle',
        'Drifting off is normal — when you notice, gently come back to the breath',
      ],
    },
    {
      id: 'box', zh: 'Box breathing', tag: 'Steady',
      phases: [['in', 4], ['hold', 4], ['out', 4], ['hold', 4]],
      sub: 'In 4 · hold 4 · out 4 · hold 4',
      why: 'Four equal sides and a strong rhythm — good for steadying a racing mind: before a meeting, before you compete, after something gets under your skin.',
      cues: [
        'Fill up to about 70–80% — no need to max out',
        'During a hold your throat stays relaxed; you\'re not straining to hold it',
        'Let the breath out evenly; no need to empty it all at once',
        'In the pause after the out-breath, feel your body sink',
        'Feeling short of air? Breathe naturally for a few breaths, then rejoin when you\'re comfortable',
      ],
    },
    {
      id: '478', zh: '4-7-8 breathing', tag: 'Bedtime',
      phases: [['in', 4], ['hold', 7], ['out', 8]],
      sub: 'In 4 · hold 7 · out 8',
      why: 'A long hold plus a long out-breath has the strongest calming effect — good before sleep or for unwinding lying down. Start with 3 minutes; if you feel dizzy, go back to natural breathing.',
      cues: [
        'Breathe in gently through your nose; no need to fill up',
        'While you hold, relax your whole body — just pause the breath',
        'Lips slightly parted, slowly breathe all the air out',
        'Don\'t worry about counting exactly — follow the circle',
        'If you feel dizzy or your heart races, stop and breathe naturally',
      ],
    },
    {
      id: 'focus', zh: 'Breath awareness', tag: 'Mindfulness',
      bell: 120,
      sub: 'Don\'t control the breath, just watch it · a bell every 2 min',
      why: 'The core mindfulness skill: rest your attention on the breath and bring it back when it wanders — the bringing back is the actual practice.',
      cues: [
        'No need to control the breath; let it come and go on its own',
        'Rest your attention at the tip of your nose or on your belly; feel each breath in and out',
        'Mind wandered? That\'s normal. Notice it, and come back to the breath',
        'You can count silently: 1 on each out-breath up to 10, then start over',
        'When the bell rings, notice where your attention is right now',
        'No need to chase thoughts away; watch them drift by like clouds',
      ],
    },
    {
      id: 'scan', zh: 'Body scan', tag: 'Relax',
      sub: 'Relax part by part from feet to head · a bell at each new part',
      why: 'Move your attention through the body one part at a time, letting go of anywhere you\'ve been holding tension. Best lying down; good for a tight back or before sleep.',
      parts: [
        { zh: 'Feet', cue: 'Toes, soles, heels — feel where they touch the surface, and let your feet grow heavy' },
        { zh: 'Calves and knees', cue: 'Let your calves soften, and the backs of your knees too — nothing to hold up' },
        { zh: 'Thighs and glutes', cue: 'Give the weight of your thighs to the chair or bed; let your glutes unclench' },
        { zh: 'Pelvis and low back', cue: 'Let your low back settle into the support and your lower belly soften — no need to hold it in' },
        { zh: 'Belly', cue: 'Your belly rises and falls with the breath; no need to pull it in' },
        { zh: 'Chest and upper back', cue: 'Your chest opens slightly with each breath; shoulder blades sink down and apart' },
        { zh: 'Hands and arms', cue: 'Fingers loosely curled; palms, forearms, then upper arms grow heavy' },
        { zh: 'Shoulders and neck', cue: 'Shoulders away from your ears; lengthen the back of your neck a little' },
        { zh: 'Face and head', cue: 'Smooth your forehead, soften around your eyes, unclench your jaw, let your tongue rest flat' },
        { zh: 'Whole body', cue: 'The whole body breathing together; just stay here, nothing to do' },
      ],
    },
  ];
  const DEFAULT_ID = 'slow';
  const PHASE_ZH = { in: 'Breathe in', hold: 'Hold', out: 'Breathe out' };
  const CUE_SEC = 40;       // a paced / open practice shows its next cue every 40 s
  const MIN_CREDIT = 30;    // a session shorter than this isn't recorded (a mis-tap, not a sit)
  const MAX_SESSIONS = 24;  // per day

  function practice(id) { return PRACTICES.find((p) => p.id === id) || PRACTICES.find((p) => p.id === DEFAULT_ID); }
  function cycleSec(p) { return (p.phases || []).reduce((s, x) => s + x[1], 0); }

  // The whole session for `minutes` of a practice. A paced one runs whole breaths, rounded
  // UP — it always ends on an exhale, and a 10-minute session never falls short of 10.
  function plan(id, minutes) {
    const p = practice(id);
    const want = Math.max(1, Number(minutes) || 10) * 60;
    if (p.phases) {
      const cyc = cycleSec(p);
      const cycles = Math.max(1, Math.ceil(want / cyc - 1e-9));
      return { p, total: cycles * cyc, cyc, cycles };
    }
    if (p.parts) return { p, total: want, per: want / p.parts.length };
    // a bell that would land right before the closing bells is dropped
    return { p, total: want, segs: Math.max(1, Math.round(want / p.bell)) };
  }

  // Where the session is `t` seconds in. `key` changes exactly when a new step starts
  // (next breath phase / body part / interval bell), which is what the UI cues on.
  function at(pl, t) {
    t = Math.max(0, Math.min(pl.total, Number(t) || 0));
    const p = pl.p;
    if (p.phases) {
      const n = p.phases.length;
      const c = Math.min(pl.cycles - 1, Math.floor(t / pl.cyc));
      let r = t - c * pl.cyc;
      for (let i = 0; i < n; i++) {
        const d = p.phases[i][1];
        if (r < d || i === n - 1) {
          const kind = p.phases[i][0];
          // a hold keeps the lungs where the phase before it left them
          const full = kind === 'in' ? true : kind === 'out' ? false : p.phases[(i + n - 1) % n][0] === 'in';
          return { key: c * n + i, kind, label: PHASE_ZH[kind], dur: d, remain: Math.max(0, d - r), full, n: c + 1, of: pl.cycles };
        }
        r -= d;
      }
    }
    if (p.parts) {
      const i = Math.min(p.parts.length - 1, Math.floor(t / pl.per));
      return { key: i, kind: 'scan', label: p.parts[i].zh, dur: pl.per, remain: Math.max(0, pl.per - (t - i * pl.per)), n: i + 1, of: p.parts.length };
    }
    const seg = Math.min(pl.segs - 1, Math.floor(t / p.bell));
    return { key: seg, kind: 'open', label: 'Watch the breath', dur: pl.total, remain: pl.total - t, n: seg + 1, of: pl.segs };
  }

  // the guidance line on screen at `t`
  function cueAt(pl, t) {
    const p = pl.p;
    if (p.parts) return p.parts[at(pl, t).key].cue;
    return p.cues[Math.floor(Math.max(0, t) / CUE_SEC) % p.cues.length];
  }

  /* ----------------------------- day record ----------------------------- */
  const sessionsOf = (m) => (m && Array.isArray(m.sessions) ? m.sessions.filter((x) => x && Number(x.s) > 0) : []);
  function guidedSec(l) { return sessionsOf(l && l.mindfulness).reduce((s, x) => s + Number(x.s), 0); }
  const checkMin = (m) => (Number(m.minutes) > 0 ? Number(m.minutes) : 10);
  // seconds credited to a day: its timed sessions, or — when the day is checked off without
  // that much timed — what the check stands for
  function daySec(l) {
    const m = (l && l.mindfulness) || {};
    return Math.max(guidedSec(l), m.done ? checkMin(m) * 60 : 0);
  }
  // 0–4 for the contribution graph: any · half the goal · goal · double
  function level(sec, goalMin) {
    if (!(sec > 0)) return 0;
    const r = sec / ((goalMin || 10) * 60);
    return r >= 2 ? 4 : r >= 1 ? 3 : r >= 0.5 ? 2 : 1;
  }

  // The mindfulness section after a session reaches `sess.s` seconds. The same session
  // (same start `t`) is written more than once — a checkpoint when the app is hidden, then
  // the final time — so it replaces its earlier entry instead of adding to it.
  function commit(mind, sess, goalMin) {
    const m = mind || {};
    const list = sessionsOf(m).filter((x) => x.t !== sess.t);
    const s = Math.round(Number(sess.s) || 0);
    if (s >= MIN_CREDIT) list.push({ t: sess.t, p: sess.p, s });
    list.sort((a, b) => String(a.t).localeCompare(String(b.t)));
    const out = { sessions: list.slice(-MAX_SESSIONS) };
    return Object.assign(out, credit(m, out.sessions.reduce((a, x) => a + x.s, 0), goalMin));
  }
  // done + minutes for `g` timed seconds: a day already checked keeps the larger credit,
  // an unchecked one becomes done once the goal is met (null = not yet)
  function credit(m, g, goalMin) {
    if (m.done) return { done: true, minutes: Math.max(checkMin(m), Math.floor(g / 60)) };
    return g >= (goalMin || 10) * 60 ? { done: true, minutes: Math.floor(g / 60) } : null;
  }
  // The daily goal was lowered: a day whose timed sessions now meet it becomes done.
  // Returns the patch, or null when nothing changes (raising the goal never un-does a day).
  function settle(mind, goalMin) {
    const m = mind || {};
    return m.done ? null : credit(m, guidedSec({ mindfulness: m }), goalMin);
  }
  // Manual check-off (sat without the timer). Returns the patch, or null when there is
  // nothing to undo because the timed sessions already meet the goal on their own.
  function check(mind, on, goalMin) {
    const g = guidedSec({ mindfulness: mind });
    const goal = goalMin || 10;
    if (!on) return g >= goal * 60 ? null : { done: false };
    return { done: true, minutes: Math.max(goal, Math.floor(g / 60)) };
  }

  return { PRACTICES, PHASE_ZH, CUE_SEC, MIN_CREDIT, MAX_SESSIONS, practice, cycleSec, plan, at, cueAt, guidedSec, daySec, level, commit, check, settle };
});
