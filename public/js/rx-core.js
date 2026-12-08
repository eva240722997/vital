/* ============================================================
   rx-core.js — Rehab program: a clinician-prescribed home program
   (sample prescription) for a lumbar disc injury + lower crossed
   syndrome, and how a day's work counts against it.
   Pure data + functions; UMD like mind-core.js so tests can load it.

   Doses are copied from the prescription sheet. The guided-session fields:
     sets  = timer rounds, both sides counted (2 × 30 s each side → 4, alternating Left/Right via `alt`)
     work  = seconds per round; a reps move gets a slow-pace window and the "set done" button ends it early
     per / times = 'day' 2 → twice a day · 'week' 5 → five days a week
   NEXT is the clinician's "upcoming" list — not to be started until the
   clinician says so (profile.rx.next = the day they did). Current moves
   carry on alongside unless the clinician changes them.

   There is no fixed start date: the program starts the first day it is
   used (firstDay = the earliest day with a logged round).

   A day's record lives in log.rx: { sets, ex: { [id]: rounds done } }.
   One session of a move = all of its rounds; a partial session doesn't count.
   `zh` is the display name (the key every exercise list in the app uses);
   `en` is the name on the prescription sheet.
   ============================================================ */
(function (root, factory) {
  const M = factory();
  if (typeof module === 'object' && module.exports) module.exports = M;
  else { root.Vital = root.Vital || {}; root.Vital.RxCore = M; }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const LR = ['Left', 'Right'];

  const NOW = [
    { id: 'rx_pressup', zh: 'Prone press-up (overpressure)', en: 'Prone Lumbar Extension w/ Overpressure', short: 'Press-up',
      dose: '3 sets × 10 reps', per: 'day', times: 2, sets: 3, work: 35,
      cue: 'Lie face down, hands beside your face. Straighten your arms to press your upper body up, hips staying on the floor, until your low back just "touches" the point of discomfort. At the top, lift your head and breathe out, letting your pelvis sink a little further toward the floor, then lower. 10 in a steady rhythm. Leg pain gets worse or moves further down → stop' },
    { id: 'rx_psoas', zh: 'Kneeling psoas stretch', en: 'Kneeling Psoas Stretch', short: 'Psoas',
      dose: '2 sets × 30 s each side', per: 'day', times: 2, sets: 4, work: 30, alt: LR,
      cue: 'Half-kneel with the knee of the side you are stretching on the floor, front leg bent 90°. Slowly shift your pelvis forward, keeping hip and back straight (brace your abs, don\'t let your low back sag). Push the back leg into the floor for 7 s → relax and ease a little further forward; 3 rounds in all. Turn the back leg slightly outward. To go deeper: lean your upper body to the other side' },
    { id: 'rx_catcow', zh: 'Cat-cow', en: 'Mad Cat / Old Horse', short: 'Cat-cow',
      dose: '2 sets × 10 reps', per: 'day', times: 1, sets: 2, work: 40,
      cue: 'On all fours, hands under shoulders, knees under hips. Round your back up into an "angry cat," then slowly let it sag into an "old horse." Move slowly back and forth, only within a comfortable range' },
    { id: 'rx_trot', zh: 'Thoracic rotation (kneeling)', en: 'Thoracic Rotation', short: 'Rotation',
      dose: '2 sets × 10 reps each side', per: 'day', times: 1, sets: 4, work: 30, alt: LR,
      cue: 'From all fours, sit back onto your heels. Put one hand behind your neck, elbow pointing down, and turn to bring the elbow toward the opposite knee, then reverse and lift the elbow toward the ceiling. The turn comes from your upper back; your low back stays still' },
    { id: 'rx_bridge', zh: 'Glute bridge', en: 'Glute Bridge', short: 'Bridge',
      dose: '3 sets × 45 s', per: 'week', times: 5, sets: 3, work: 45,
      cue: 'Lie on your back, knees bent. First brace your abs and tilt your pelvis back (tailbone curling toward your ribs), then slowly lift your hips until knees, hips and shoulders form a straight line, and hold. Drive with your glutes; don\'t arch your low back' },
    { id: 'rx_clam', zh: 'Lock clam', en: 'Lock Clam', short: 'Clam',
      dose: '3 sets × 10 reps each side · 3 s hold at the top', per: 'week', times: 5, sets: 6, work: 50, alt: LR,
      cue: 'Lie on your side, head resting on your lower arm, bottom leg straight, top leg slightly bent with the foot just above the bottom ankle. Roll your body and pelvis slightly forward, propped on your top elbow and top knee. Take a deep breath in through your nose (belly, sides and low back all expand), then, feet together, lift the top knee; hold 3 s and feel the top glute working, then lower slowly' },
    { id: 'rx_hydrant', zh: 'Fire hydrant', en: 'Fire Hydrant', short: 'Hydrant',
      dose: '3 sets × 10 reps each side', per: 'week', times: 5, sets: 6, work: 35, alt: LR,
      cue: 'On all fours, slowly open one hip out to the side and rotate it outward (like a dog lifting its leg at a hydrant), then return. Don\'t twist or sag your low back' },
    { id: 'rx_alpha', zh: 'Hip alphabet', en: 'Hip Alphabet', short: 'Alphabet',
      dose: 'A–Z once each side', per: 'week', times: 5, sets: 2, work: 60, alt: LR,
      cue: 'Lie on your back, lift one straight leg 30–45 cm off the floor and write A to Z in the air with your foot (mix capitals / lowercase / cursive). Keep your low back on the floor; bending the other knee with that foot flat is easier on the back' },
  ];

  const NEXT = [
    { id: 'rx_birddog', zh: 'Bird dog', en: 'Bird Dog', short: 'Bird dog',
      dose: '3 sets × 10 reps (alternating sides)', per: 'week', times: 5, sets: 3, work: 60,
      cue: 'On all fours, straighten your left leg and right arm together, hold 2 s, bring them back, then switch sides. Don\'t arch your low back or rotate your hips at any point' },
    { id: 'rx_bandbridge', zh: 'Banded glute bridge', en: 'Glute Bridge w/ Band', short: 'Band bridge',
      dose: '3 sets × 45 s', per: 'week', times: 5, sets: 3, work: 45,
      cue: 'Band around the outside of both knees; lie on your back, knees bent 90°. Brace your abs, tilt your pelvis back, and lift your hips until shoulders, hips and knees are in one line; hold, pushing your knees out against the band. Don\'t let your trunk sag' },
    { id: 'rx_advclam', zh: 'Advanced clam', en: 'Advanced Clam', short: 'Adv. clam',
      dose: '3 sets × 10 reps each side', per: 'week', times: 5, sets: 6, work: 40, alt: LR,
      cue: 'Lie on your side, knees bent 90°, hips bent 45°. Ankles together, knees about 15–20 cm apart so the top thigh is parallel to the floor. Keeping the thigh at that height, rotate the leg to lift the top ankle toward the ceiling, then lower until the ankles touch. Harder: do it with the top hip straight' },
    { id: 'rx_airplane', zh: 'Hip airplane (all fours)', en: 'Hip Airplane 2', short: 'Airplane',
      dose: '2 sets × 10 reps each side', per: 'week', times: 5, sets: 4, work: 45, alt: LR,
      cue: 'From all fours, move into the bird dog position (one leg and one arm straight). Keeping the leg straight, slowly rotate your trunk open toward the ceiling, then slowly rotate back, letting the hip drop toward the floor. Slow and controlled throughout' },
    { id: 'rx_hipflex', zh: 'Banded hip flexion', en: 'Resisted Hip Flexion', short: 'Hip flexion',
      dose: '3 sets × 30 s each side', per: 'week', times: 5, sets: 6, work: 30, alt: LR,
      cue: 'Stand with a band looped around both feet. Lift one knee as high as you can, then lower it slowly. Keep your upper body upright; only the hip moves' },
    { id: 'rx_standabd', zh: 'Standing banded hip abduction', en: 'Resisted Hip Abduction Standing', short: 'Abduction',
      dose: '3 sets × 10 reps each side', per: 'week', times: 5, sets: 6, work: 35, alt: LR,
      cue: 'Stand on one leg, leaning slightly forward, hands on something sturdy at chest height. With the band around your ankles and the knee straight, take the leg out to the side as far as it goes, then slowly bring it back. Keep your low back steady: no arching, twisting or sagging' },
    { id: 'rx_standext', zh: 'Standing banded hip extension', en: 'Resisted Hip Extension Standing', short: 'Extension',
      dose: '3 sets × 10 reps each side', per: 'week', times: 5, sets: 6, work: 35, alt: LR,
      cue: 'Stand on one leg, leaning slightly forward, hands on something sturdy at chest height. With the band anchored in front of you and the knee straight, take the leg back as far as it goes, then slowly bring it back. Keep your low back steady: no arching, twisting or sagging' },
    { id: 'rx_deadbug', zh: 'Dead bug (intermediate)', en: 'Dead Bug - Intermediate', short: 'Dead bug',
      dose: '3 sets × 10 reps', per: 'week', times: 5, sets: 3, work: 50,
      cue: 'Lie on your back, hips and knees bent 90°, arms reaching to the ceiling. Curl your tailbone up so your low back rests on the floor. Slowly lower one arm and the opposite leg toward the floor together, bring them back, then switch sides. Don\'t arch your back; keep your core tight' },
  ];

  const ALL = NOW.concat(NEXT);
  const byId = (id) => ALL.find((e) => e.id === id) || null;
  const active = (next) => (next ? ALL.slice() : NOW.slice());
  const freqText = (ex) => (ex.per === 'day' ? `${ex.times}× a day` : `${ex.times} ${ex.times === 1 ? 'day' : 'days'} a week`);

  // timer rounds of one move logged on a day (a raw or normalized log; missing → 0)
  function rounds(log, id) {
    const n = Number(log && log.rx && log.rx.ex && log.rx.ex[id]);
    return n > 0 ? Math.floor(n) : 0;
  }
  const sessions = (log, ex) => Math.floor(rounds(log, ex.id) / ex.sets);

  // The program starts the first day it is used: the earliest day with any logged round
  // (logs = { iso: log }); null = not used yet.
  function firstDay(logs) {
    let first = null;
    Object.keys(logs || {}).forEach((iso) => {
      if ((first === null || iso < first) && ALL.some((e) => rounds(logs[iso], e.id) > 0)) first = iso;
    });
    return first;
  }

  // what a day asks for: a daily move its `times`; a weekly move once, unless the rest of the
  // week already holds its days (then it is optional today, target 0).
  // logs = { iso: log } · week = that week's ISO dates · n = sessions logged that day.
  function dayPlan(logs, iso, week, next) {
    const log = logs && logs[iso];
    return active(next).map((ex) => {
      const n = sessions(log, ex);
      if (ex.per === 'day') return { ex, n, target: ex.times, done: Math.min(n, ex.times) };
      const other = (week || []).filter((d) => d !== iso && sessions(logs && logs[d], ex) > 0).length;
      const target = other >= ex.times ? 0 : 1;
      return { ex, n, target, done: Math.min(n, target), week: other + (n > 0 ? 1 : 0) };
    });
  }
  const totals = (rows) => rows.reduce((t, r) => ({ done: t.done + r.done, target: t.target + r.target }), { done: 0, target: 0 });

  const sumRounds = (ex) => Object.keys(ex).reduce((s, k) => s + (Number(ex[k]) || 0), 0);
  // log.rx after adding (d = 1) or taking back (d = −1) one whole session of a move by hand.
  // Taking back clears any partial session too; the total follows the per-move counts.
  function credit(log, ex, d) {
    const per = Object.assign({}, log && log.rx && log.rx.ex);
    const n = Math.max(0, sessions(log, ex) + d);
    if (n) per[ex.id] = n * ex.sets; else delete per[ex.id];
    return { sets: sumRounds(per), ex: per };
  }
  // log.rx after one timer round of a move
  function addRound(log, id) {
    const per = Object.assign({}, log && log.rx && log.rx.ex);
    per[id] = rounds(log, id) + 1;
    return { sets: sumRounds(per), ex: per };
  }

  // contribution-graph level: how much of the daily moves got done (any logged round → at least 1)
  function level(log) {
    const day = NOW.filter((e) => e.per === 'day');
    const target = day.reduce((s, e) => s + e.times, 0);
    const done = day.reduce((s, e) => s + Math.min(sessions(log, e), e.times), 0);
    const any = ALL.some((e) => rounds(log, e.id) > 0);
    return { level: !any ? 0 : Math.min(4, 1 + Math.floor((3 * done) / target)), label: `Daily moves ${done}/${target}` };
  }

  return { NOW, NEXT, ALL, byId, active, freqText, rounds, sessions, firstDay, dayPlan, totals, credit, addRound, level };
});
