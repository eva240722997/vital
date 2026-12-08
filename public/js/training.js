/* ============================================================
   training.js — the physique program: exercise library, weekly split,
   auto-progression engine, cardio plan, weekly body check-in, milestones.
   Pure functions over (profile, logs) — no DOM, no Store — so the same
   file runs in the app (window.Vital.Training) and under `node --test`.

   Loads are stored in kg; the UI converts to the display unit (lb / kg).
   ============================================================ */
(function (root, factory) {
  const T = factory();
  if (typeof module === 'object' && module.exports) module.exports = T;
  else { root.Vital = root.Vital || {}; root.Vital.Training = T; }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* ----------------------------- date helpers ----------------------------- */
  const pad = (n) => String(n).padStart(2, '0');
  const isoOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const dateOf = (iso) => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d); };
  const addDays = (iso, n) => { const d = dateOf(iso); d.setDate(d.getDate() + n); return isoOf(d); };
  const diffDays = (a, b) => Math.round((dateOf(a) - dateOf(b)) / 86400000);
  const weekdayMon = (iso) => (dateOf(iso).getDay() + 6) % 7;
  const startOfWeek = (iso) => addDays(iso, -weekdayMon(iso));
  const weekDates = (iso) => { const s = startOfWeek(iso); return Array.from({ length: 7 }, (_, i) => addDays(s, i)); };

  /* -------------------------------- units -------------------------------- */
  const LB = 0.45359237;
  const lb = (v) => Math.round(v * LB * 1000) / 1000;          // lb → kg (stored precision)
  const toKg = (v, unit) => (unit === 'lb' ? v * LB : v);
  const fromKg = (kg, unit) => (unit === 'lb' ? kg / LB : kg);
  const r3 = (x) => Math.round(x * 1000) / 1000;
  // one load increment in the display unit: dumbbells come in 5 lb / 2 kg steps
  function stepIn(load, unit) {
    if (load === 'bw') return 0;
    if (unit === 'lb') return 5;
    return load === 'db1' || load === 'db2' ? 2 : 2.5;
  }
  // display number for a kg value (0.5 resolution; drops the float noise of the lb↔kg trip)
  function dispW(kg, unit) { return Math.round(fromKg(kg || 0, unit) * 2) / 2; }
  function snapKg(kg, load, unit) {
    const s = stepIn(load, unit);
    if (!s) return 0;
    return r3(toKg(Math.round(fromKg(kg, unit) / s) * s, unit));
  }

  /* ------------------------------ equipment ------------------------------ */
  // what the user can actually load with — caps drive the "technique ladder"
  function equip(tp) {
    tp = tp || {};
    return {
      dbMax: tp.dbMax != null ? Number(tp.dbMax) : lb(20),   // heaviest single dumbbell, kg
      belt: !!tp.belt,                                        // dip / pull-up belt
      extra: Number(tp.extraLoad) || 0,                       // plates / kettlebells beyond the DBs, kg
    };
  }
  // heaviest load (kg) an exercise's loading style allows with this equipment
  function capKg(load, eq) {
    switch (load) {
      case 'db1': case 'db2': return eq.dbMax;
      case 'pack': return 2 * eq.dbMax + eq.extra;                        // backpack stuffed with both DBs
      case 'belt': return eq.belt ? 2 * eq.dbMax + eq.extra : eq.dbMax;   // no belt → one DB between the feet
      default: return 0;
    }
  }
  const UPGRADE = {
    belt: 'a dip belt (about $25) — hang dumbbells / plates from it to keep adding load',
    pack: 'more load: another dumbbell / some books in the backpack',
    db1: 'adjustable dumbbells (up to 20–25 kg)',
    db2: 'adjustable dumbbells (up to 20–25 kg)',
    bw: '',
  };

  /* --------------------------- exercise library --------------------------- */
  // mode: reps | time · load: bw (no load) | db1 (one DB) | db2 (a DB each hand) | pack (backpack) | belt
  // mus: primary muscle first (1 set), others count ½ · side: reps are per side · alt: timed sets alternate sides
  // ladder: harder-technique steps used once load is capped (default LADDER)
  // Spine notes: the program is built for a back that doesn't tolerate extension (e.g. lumbar stenosis or facet
  // irritation) — cues keep the lumbar spine neutral or slightly flexed; nothing in the plan extends the back or lifts a leg.
  const LADDER = ['Normal tempo', '3 s eccentric', '2 s pause at bottom', '1½ reps'];
  const EX = {
    // — push —
    // Upper-body audit 2026-10-11: push-ups and dips are planks for the spine (erector spinae 3–5 % MVC,
    // ≈ 1.8 kN in a standard push-up, Freeman 2006) as long as the hips do not sag — so every cue ends in
    // a posterior pelvic tilt. Overhead work borrows its last degrees from the lumbar spine, so the
    // triceps are trained lying down and the shoulders with the hips flexed (pike).
    dip_w: { zh: 'Weighted Dip', en: 'Weighted Dip', mode: 'reps', load: 'belt', mus: ['chest', 'tri', 'delt'], risk: ['load'], flare: 'bw',
      cue: 'Lean slightly forward to bias the chest and lower until the upper arms are parallel to the floor. Keep the legs straight and slightly in front of you (don\'t hook them back — that pulls the low back into extension). Hang the belt from the pelvis, not cinched around the waist. If the front of the shoulder hurts, shorten the range', alts: ['pushup_w'] },
    pushup_fe: { zh: 'Feet-Elevated Push-up', en: 'Feet-Elevated Push-up', mode: 'reps', load: 'pack', mus: ['chest', 'delt', 'tri'], risk: ['load', 'ext'], flare: 'pushup_in',
      cue: 'Feet on a chair to bias the upper chest. Squeeze the glutes, ribs down, pelvis tucked slightly under, body in one straight line. Wear the backpack high (between the shoulder blades, not on the low back). End the set as soon as the hips sag', alts: ['pushup_w'] },
    pushup_w: { zh: 'Weighted Push-up', en: 'Weighted Push-up', mode: 'reps', load: 'pack', mus: ['chest', 'tri'], risk: ['load', 'ext'], flare: 'pushup_in',
      cue: 'Wear the backpack high (between the shoulder blades, not on the low back). Squeeze the glutes, ribs down, pelvis tucked slightly under; lower the chest close to the floor, then press up. End the set as soon as the hips sag' },
    // flare stand-in: hands on a bench / table keeps the trunk near upright, so a tired set can't sag the low back
    pushup_in: { zh: 'Incline Push-up', en: 'Incline Push-up', mode: 'reps', load: 'bw', mus: ['chest', 'tri'], fs: { range: [12, 25] },
      cue: 'Hands on the edge of a bed / table / chair seat, body in one straight line, ribs down, glutes squeezed. Touch the chest to the edge and press up; end the set as soon as the hips sag' },
    pike: { zh: 'Pike Push-up', en: 'Pike Push-up', mode: 'reps', load: 'bw', mus: ['delt', 'tri'],
      cue: 'Hips high in an inverted V (hips flexed, low back relaxed); lower the head to a point in front of the hands, elbows at about 45°', ladder: ['Standard pike', 'Feet-elevated pike', 'Feet elevated + 3 s eccentric', 'Feet elevated + 2 s pause at bottom'] },
    latraise: { zh: 'DB Lateral Raise', en: 'DB Lateral Raise', mode: 'reps', load: 'db2', mus: ['delt'],
      cue: 'Lead with the elbows, forearms tilted slightly forward; stop at shoulder height. No shrugging and no leaning back to swing the weight; lower over 2 s' },
    floorext: { zh: 'Floor Skull Crusher', en: 'Floor Skull Crusher', mode: 'reps', load: 'db1', mus: ['tri'], start: lb(20),
      cue: 'Lie on your back, knees bent, feet flat, low back resting naturally on the floor. Hold one dumbbell in both hands; keep the upper arms vertical and still and bend only the elbows to lower the DB behind your head, then straighten' },
    // — pull —
    // A pull-up is not traction: the lats and abdominals compress the lumbar spine ≈ 2.7–2.9 kN at the
    // top (McGill 2014). It stays, done as a hollow body so the pull cannot finish in an arched back.
    pullup_w: { zh: 'Weighted Pull-up', en: 'Weighted Pull-up', mode: 'reps', load: 'belt', mus: ['back', 'bi'], risk: ['load'], flare: 'bw',
      cue: 'Start every rep from a dead hang and pull the chest toward the bar. Hold a "hollow body" throughout: pelvis tucked slightly under, legs together and slightly in front, no kipping, no pushing the belly out or arching the back at the top. Hang the belt from the pelvis' },
    chinup: { zh: 'Chin-up', en: 'Chin-up', mode: 'reps', load: 'belt', mus: ['back', 'bi'], risk: ['load'], flare: 'bw',
      cue: 'Palms facing you, shoulder-width grip. Pelvis tucked slightly under, legs slightly in front; lower over 2 s, in control the whole way, no arching' },
    // hips stay flexed: a straight-body row is a reverse plank, and lifters drift into lumbar extension (Fenwick 2009)
    invrow: { zh: 'Bent-hip Inverted Row', en: 'Bent-hip Inverted Row', mode: 'reps', load: 'bw', mus: ['back', 'bi'],
      cue: 'Lie under the parallel bars, knees bent, feet flat. Let the hips sink naturally (hips bent, as if sitting in mid-air) — don\'t push them up into a straight line. Pull the chest to the bar, squeeze the shoulder blades back, lower over 2 s',
      ladder: ['Knees bent, feet flat', '2 s pause at top', '3 s eccentric', 'Backpack hugged to chest'], alts: ['dbrow'] },
    dbrow: { zh: 'One-arm DB Row', en: 'One-arm DB Row', mode: 'reps', load: 'db1', mus: ['back'], side: true, start: lb(20),
      cue: 'One hand and one knee on a bench, back flat, shoulders and hips square (no twisting); drive the elbow back toward the hip' },
    curl: { zh: 'DB Curl', en: 'DB Curl', mode: 'reps', load: 'db2', mus: ['bi'],
      cue: 'Upper arms still at your sides, no leaning back to swing the weight; squeeze at the top, lower over 3 s' },
    // — legs —
    // Stenosis rules, third pass (2026-10-11): the lower body is trained with isometric holds.
    // Nothing squats, lunges, steps up, hinges or thrusts, no leg is lifted against gravity, and the
    // trunk is always propped — a wall, a chair back or the floor — so the lumbar spine never has to
    // hold its position under a moving load. The Nordic curl is the one dynamic leg move that stays.
    // Dose, from the isometric-training literature: sustained contractions of 20–30 s at ≈ 70–80 % of
    // maximum, 80–150 s per muscle per session, with the muscle long (knee near 90°) — long-length
    // holds grow about twice as fast as short-length ones and carry over to the whole range
    // (Lum & Barbosa 2019; Oranchuk 2019; Schott 1995; Alegre 2014). A bodyweight wall sit is by estimate
    // only ≈ 35–50 % of quadriceps maximum (no torque study exists), so it is held longer (45–75 s, the last seconds a grind) and
    // paired with pushes into a strap, which reach any intensity whatever the dumbbells weigh.
    wallsit: { zh: 'Wall Sit', en: 'Wall Sit', mode: 'time', load: 'db2', mus: ['quad', 'glute'], start: lb(10), risk: ['stand'], flare: 'kneeext',
      cue: 'Back and the whole low back against the wall (press the low back lightly into it), feet about a thigh\'s length from the wall and hip-width apart. Slide down until the thighs are level and the knees are at about 90°; knees in line with the toes (no caving in), weight in the heels. Stand the dumbbells upright on the thighs near the knees and steady them with your hands. Breathe slowly throughout, no breath-holding. End the set if the low back comes off the wall, the front of the knee hurts sharply, or a leg goes numb. Progression "weight one side": both feet stay on the floor; shift your weight onto one leg with the other foot only lightly touching, switching every 15 s',
      ladder: ['Both legs evenly', '70% on one side · switch every 15 s', 'All on one side · switch every 15 s'] },
    kneeext: { zh: 'Seated Knee-Extension Hold', en: 'Seated Knee-Extension Hold', mode: 'time', load: 'bw', mus: ['quad'], fs: { time: [20, 30] },
      cue: 'Sit tall, low back against the chair back, hands gripping the seat. Loop a non-stretch strap / yoga strap / bath towel around both ankles and the back legs of the chair, knees bent about 90°. Push both legs forward into the strap, build to the target effort over 1–2 s, then hold still; breathe slowly, no breath-holding. No strap: cross the ankles and push them against each other (back foot pushes forward, front foot pulls back), switching halfway. If sitting hurts your back, skip it today',
      ladder: ['About 70–80% effort', 'Near-max effort'] },
    hamiso: { zh: 'Supine Heel-Press Hold', en: 'Supine Heel-Press Hold', mode: 'time', load: 'bw', mus: ['ham', 'glute'], fs: { time: [20, 30] },
      cue: 'Lie on your back with the calves resting on a sofa / sturdy chair seat, hips and knees both at about 90° (the position where the low back is most at ease), low back on the floor. Press the heels down hard while pulling them toward your hips, build to the target effort over 1–2 s and hold — hips stay down, breathe slowly. If a cramp is coming on, back off about 10%. Progression "seated, long length": sit on the front half of a chair with the heels out in front so the knees bend only about 30°; press the heels down and drag them back (hamstrings at their longest). Tingling down the back of the thigh or calf means the nerve is being stretched — go back to the lying version',
      ladder: ['Lying · about 70–80% effort', 'Lying · near-max effort', 'Seated long · about 70–80% effort'] },
    hipabd: { zh: 'Hip-Abduction Hold', en: 'Hip-Abduction Hold', mode: 'time', load: 'bw', mus: ['glute'], fs: { time: [20, 30] },
      cue: 'Lie on your back, knees bent, feet flat and hip-width apart; loop a belt / strap around both thighs just above the knees. Low back resting on the floor, push both knees out into the strap, build to the target effort over 1–2 s and hold (you should feel it burn on the outside of the hips). Pelvis still, hips down, no breath-holding. Progression "seated lean": sit on a chair, lean the torso forward about 30°, then push out — more glute max involvement',
      ladder: ['Lying · about 70–80% effort', 'Lying · near-max effort', 'Seated lean · near-max effort'] },
    nordic: { zh: 'Nordic Curl', en: 'Nordic Curl', mode: 'reps', load: 'bw', mus: ['ham'], risk: ['ext'], flare: 'hamiso',
      cue: 'Ankles anchored. Keep the hips slightly bent (about 20°) and the ribs down (don\'t arch the back to get a "straight line" — the bent-hip version works the spinal erectors less). Lower forward as slowly as you can, catch yourself on your hands and push back. The moment the low back starts to sag or arch, that rep is over',
      ladder: ['Push back up with the hands', '5 s lowering', 'Less hand push, more leg pull', 'No hands at all'] },
    // standing (knee straight) and worked at the bottom: the gastrocnemius grows several times more than
    // in a seated raise (Kinoshita 2023), and most in the stretched half of the range (Kassiano 2023)
    calf2: { zh: 'Two-leg Calf Raise', en: 'Two-leg Calf Raise', mode: 'reps', load: 'db2', mus: ['calf'], start: lb(20), risk: ['axial'], flare: 'seatcalf',
      ladder: ['2 s pause at bottom', '3 s lowering + 2 s pause at bottom', 'Bottom half only', 'Bottom half, 1½ reps'],
      cue: 'Balls of both feet on the edge of a step, hip-width apart, a dumbbell in each hand (if you\'re unsteady, hold the wall with one hand and a DB in the other). Lower the heels slowly to the bottom and pause 2 s, then rise all the way up and pause 1 s. Knees straight but not locked; don\'t push the belly out at the top or rock back and forth. Progression "bottom half": work only between the lowest point and halfway up', alts: ['seatcalf'] },
    seatcalf: { zh: 'Seated Calf Raise', en: 'Seated Calf Raise', mode: 'reps', load: 'db1', mus: ['calf'], start: lb(20),
      cue: 'Sit on a chair with the balls of the feet on a book / step and a dumbbell standing upright on top of the knees; lower the heels slowly to the bottom and pause 1 s, then rise all the way and pause 1 s' },
    // — core —
    // Anti-extension, and no leg is raised: lifting or lowering the legs is the psoas pulling directly on
    // L1–L5, which an irritable lumbar nerve root does not tolerate. The rectus is trained by curling
    // the ribcage with the feet on the floor; the rest are holds.
    // The crunch is the one ab-growth move here (2026-11-15 review of the 30-exercise ab tier list): the
    // tier list's top picks start in loaded lumbar extension (ab mat, face-away cable) or lift the legs
    // (reverse crunch, Garhammer), and the extra growth from a stretched start is trivial in the
    // muscle-length meta-analyses, with no data on the abs. So the floor stays the bottom of the range and
    // the 20 lb cap is beaten with leverage: a DB just above the forehead roughly doubles its moment arm
    // vs the sternum (estimate). The default ladder's bottom pause would be a rest on the floor.
    // Disc limits (Contreras & Schoenfeld 2011): ≤ 60 flexion reps a session (4 × 15), ≥ 48 h apart
    // (Tue / Fri), not in the first 1–2 h after waking, walk first after long sitting.
    dbcrunch: { zh: 'Weighted Crunch', en: 'Weighted Crunch', mode: 'reps', load: 'db1', mus: ['abs'], start: lb(10), risk: ['flex'], flare: 'curlup',
      cue: 'Lie on your back, knees bent, feet flat, a dumbbell hugged to the chest. Curl the ribcage toward the pelvis, lifting only the shoulder blades off the floor; the low back stays on the floor throughout (no ab mat / rolled towel under it — that puts the back in extension). Lower slowly and start the next rep as the shoulder blades touch down; don\'t rest lying flat. Progression "above the forehead": hold the DB upright in both hands just above the forehead, elbows pointing up, chin slightly tucked, no pulling on the neck, and don\'t let the DB drift behind your head (roughly doubles the lever arm). "Pause at top": during the 2 s pause, curl the tailbone slightly and press the low back into the floor, feet stay down. Not within 1–2 hours of getting up; after long sitting, walk for 5 min first',
      ladder: ['Normal tempo', 'DB above forehead', 'Above forehead + 3 s lowering', 'Above forehead + 2 s pause at top'] },
    // McGill curl-up: the low-compression way to train the rectus — one knee bent, hands under the low back
    curlup: { zh: 'McGill Curl-up', en: 'McGill Curl-up', mode: 'reps', load: 'bw', mus: ['abs'], fs: { range: [6, 10] },
      cue: 'Lie on your back, one knee bent and the other leg straight, hands under the natural curve of the low back (don\'t flatten it or arch it). Lift the head, neck and shoulders together just slightly off the floor and hold 8–10 s — that is 1 rep. The low back stays still; the ribcage does the moving',
      ladder: ['Hold 8 s', 'Hold 10 s', 'Hold 10 s + elbows off floor', 'Hold 10 s + deep breath, stay braced'] },
    deadbug: { zh: 'Dead Bug', en: 'Dead Bug', mode: 'reps', load: 'bw', mus: ['abs'], side: true, fs: { range: [6, 10] },
      cue: 'Lie on your back, arms straight up, hips and knees bent 90°. First press the low back lightly into the floor; breathing out, slowly lower one heel and bring it back. Shorten the range as soon as the low back lifts. If lowering a leg bothers the groin / front of the thigh, do only the arm on that side',
      ladder: ['Heel taps', 'Heel slides out', 'Opposite arm overhead + heel slide', '3 s out / 3 s back'] },
    plank: { zh: 'Plank', en: 'Plank', mode: 'time', load: 'bw', mus: ['abs'], risk: ['ext'], flare: 'deadbug',
      cue: 'Elbows under the shoulders, body in one straight line; squeeze the glutes, ribs down, pelvis tucked slightly under (better hips a little high than sagging). No added load — end the set as soon as the hips sag. Progression "full-body tension": same position, pull the elbows hard toward the toes and the toes toward the elbows, tensing everything as hard as you can',
      ladder: ['Posterior pelvic tilt', 'Full-body tension'] },
    sideplank: { zh: 'Side Plank', en: 'Side Plank', mode: 'time', load: 'bw', mus: ['abs'], alt: ['Left', 'Right'], risk: ['rot'], flare: 'sideplankk',
      cue: 'Elbow under the shoulder, body in one straight line; don\'t let the hips sag (it narrows the foramina on the lower side) or hike them up. If you can\'t hold the full version yet, start with the knee version. Switch sides every set', alts: ['sideplankk'] },
    sideplankk: { zh: 'Side Plank (knees)', en: 'Side Plank (knees)', mode: 'time', load: 'bw', mus: ['abs'], alt: ['Left', 'Right'], fs: { time: [10, 30] },
      cue: 'Lie on your side, knees bent, elbow under the shoulder; lift the hips until head to knees is one line and hold. No sagging, no hiking, breathe slowly. Stop if the back or leg hurts more' },
    // — retired (lumbar extension / leg-raise / squat-lunge patterns; see the dates) —
    // Kept so older logs still name their exercises and count toward weekly volume. `retired` moves
    // are never a slot, a swap option or a flare stand-in (asserted in the tests).
    // 2026-10-11 — every squat / lunge / step-up, every hip-extension move, every leg raise, loaded carries:
    archer: { zh: 'Archer Push-up', en: 'Archer Push-up', mode: 'reps', load: 'bw', mus: ['chest', 'tri'], side: true, retired: true, risk: ['rot', 'ext'],
      cue: 'Hands very wide; shift the body to one side while the other arm stays straight and only assists', ladder: ['Standard', '3 s eccentric', '2 s pause at bottom', 'Fingertips only on the assist hand'] },
    ohext: { zh: 'DB Overhead Triceps Ext', en: 'DB Overhead Triceps Ext', mode: 'reps', load: 'db1', mus: ['tri'], retired: true, risk: ['ext'],
      cue: 'Seated with back support, one dumbbell in both hands, upper arms by the ears, elbows forward; ribs down, don\'t let the low back arch' },
    stepup: { zh: 'DB Step-up', en: 'DB Step-up', mode: 'reps', load: 'db2', mus: ['quad', 'glute'], side: true, retired: true, risk: ['axial', 'split'],
      cue: 'Whole front foot on the box, torso leaning slightly forward; drive up with the front leg to stand tall, lower slowly over 2 s' },
    slbox: { zh: 'Single-leg Box Squat', en: 'Single-leg Box Squat', mode: 'reps', load: 'bw', mus: ['quad', 'glute'], side: true, retired: true, risk: ['split'],
      cue: 'Stand on one leg in front of a box, sit the hips back, tap the box lightly and stand up',
      ladder: ['High box + hold a door frame', 'High box, no hands', 'One box lower', 'Low box + 3 s eccentric'] },
    boxsquat: { zh: 'Goblet Box Squat', en: 'Goblet Box Squat', mode: 'reps', load: 'db1', mus: ['quad', 'glute'], retired: true, risk: ['axial'],
      cue: 'Heels raised, DB held at the chest; sit back to a box / chair, tap it and stand' },
    beltsquat: { zh: 'Dip-belt Squat', en: 'Dip-belt Squat', mode: 'reps', load: 'belt', mus: ['quad', 'glute'], retired: true, risk: ['load'],
      cue: 'Hang a DB from the dip belt, stand with each foot on a sturdy bench, squat until the thighs are about level, then stand' },
    legext: { zh: 'Seated Leg Extension', en: 'Seated Leg Extension', mode: 'reps', load: 'db1', mus: ['quad'], retired: true,
      cue: 'Sit tall, low back against the chair back; hold a DB upright between the feet; straighten the knees fully, pause 1 s, lower over 3 s' },
    hipthrust: { zh: 'Single-leg Hip Thrust', en: 'Single-leg Hip Thrust', mode: 'reps', load: 'db1', mus: ['glute', 'ham'], side: true, retired: true, risk: ['split', 'ext'],
      cue: 'Upper back on a bench; tuck the pelvis first, then drive up; stop when the thigh is in line with the torso' },
    bridge: { zh: 'DB Glute Bridge', en: 'DB Glute Bridge', mode: 'reps', load: 'db1', mus: ['glute', 'ham'], retired: true, risk: ['ext'],
      cue: 'Lie on your back, knees bent, DB on the hips; tuck the pelvis first, then lift the hips; stop when the thighs are in line with the torso' },
    sidelyabd: { zh: 'Side-lying Hip Abduction', en: 'Side-lying Hip Abduction', mode: 'reps', load: 'bw', mus: ['glute'], side: true, retired: true,
      cue: 'Lie on your side with your back against a wall, bottom knee bent; top leg straight and slightly back, lift it to 30–40°, pause 1 s, lower slowly',
      ladder: ['Standard', '3 s pause at top', '3 s lowering', 'Band above the knees'] },
    ksrdl: { zh: 'Kickstand RDL', en: 'Kickstand RDL', mode: 'reps', load: 'db2', mus: ['ham', 'glute'], side: true, retired: true, risk: ['hinge', 'split'],
      cue: 'About 80% of the weight on the front foot; push the hips back, back flat, slide the DBs down the legs to just below the knees and stop' },
    slidercurl: { zh: 'Slider Leg Curl', en: 'Slider Leg Curl', mode: 'reps', load: 'bw', mus: ['ham', 'glute'], retired: true, risk: ['ext'],
      cue: 'Lie on your back, heels on sliders; tuck the pelvis first, lift the hips until thighs and torso form one slanted line, then slowly straighten the legs and pull them back',
      ladder: ['Both legs · lowering only', 'Both legs, full', 'Single-leg lowering + both-leg pull', 'Single leg, full'] },
    calf: { zh: 'Single-leg Calf Raise', en: 'Single-leg Calf Raise', mode: 'reps', load: 'db1', mus: ['calf'], side: true, retired: true, risk: ['split'],
      cue: 'Ball of the foot on the edge of a step; 1 s stretch at the bottom, 1 s pause at the top' },
    hkr: { zh: 'Hanging Knee Raise', en: 'Hanging Knee Raise', mode: 'reps', load: 'bw', mus: ['abs'], retired: true, risk: ['psoas'],
      cue: 'Knees bent throughout; curl the pelvis up first, then raise the knees; no swinging, lower slowly',
      ladder: ['Knees to 90°', 'Knees to chest + pelvic curl', 'Knees to chest + 2 s pause at top', 'Knees to chest + 3 s eccentric'] },
    revcrunch: { zh: 'Reverse Crunch', en: 'Reverse Crunch', mode: 'reps', load: 'bw', mus: ['abs'], retired: true, risk: ['psoas'],
      cue: 'Knees bent; curl the pelvis off the floor, then lower slowly' },
    birddog: { zh: 'Bird Dog', en: 'Bird Dog', mode: 'reps', load: 'bw', mus: ['abs', 'glute'], side: true, retired: true, risk: ['ext'],
      cue: 'On all fours, spine neutral; reach the opposite arm and leg out until level with the body and stop — no higher',
      ladder: ['Hold 5 s at full reach', 'Hold 8 s', 'Hold 8 s + small squares with hand and foot', 'Hold 8 s + ankle / wrist weights'] },
    farmer: { zh: "Farmer's Carry", en: "Farmer's Carry", mode: 'time', load: 'db2', mus: ['abs'], retired: true, risk: ['axial'],
      cue: 'A DB in each hand, stand tall without leaning back, walk slowly with short steps' },
    // 2026-10-03 / 2026-10-09:
    suitcase: { zh: 'Suitcase Carry', en: 'Suitcase Carry', mode: 'time', load: 'db1', mus: ['abs'], alt: ['Left hand', 'Right hand'], retired: true, risk: ['axial', 'rot'],
      cue: 'DB in one hand, stand tall without leaning to either side' },
    bss: { zh: 'Bulgarian Split Squat', en: 'Bulgarian Split Squat', mode: 'reps', load: 'db2', mus: ['quad', 'glute'], side: true, retired: true, risk: ['axial', 'split', 'ext'],
      cue: 'Rear foot on a bench, torso leaning slightly forward, front knee over the toes; keep the pelvis neutral, don\'t arch and push the hips forward' },
    backext: { zh: 'Roman Chair Hip Extension', en: 'Roman Chair Hip Extension', mode: 'reps', load: 'db1', mus: ['glute', 'ham'], retired: true, risk: ['ext', 'hinge'],
      cue: 'DB hugged to the chest, hinge at the hips, come up until the body is one straight line and stop — never lean back past it' },
    shrimp: { zh: 'Shrimp Squat', en: 'Shrimp Squat', mode: 'reps', load: 'bw', mus: ['quad', 'glute'], side: true, retired: true, risk: ['split', 'ext'],
      cue: 'Stand on one leg with the rear foot bent up behind you; lower over 3 s until the rear knee lightly touches the floor; hold a door frame if needed', ladder: ['Door-frame assisted', 'Light touch with one hand', 'No support', 'Holding a DB as counterweight'] },
    goblet: { zh: 'Goblet Squat', en: 'Goblet Squat', mode: 'reps', load: 'db1', mus: ['quad', 'glute'], start: lb(20), retired: true, risk: ['axial'],
      cue: 'DB held at the chest, torso upright; squat down and stop before the pelvis starts to tuck under' },
    slrdl: { zh: 'Single-leg RDL', en: 'Single-leg RDL', mode: 'reps', load: 'db2', mus: ['ham', 'glute'], side: true, retired: true, risk: ['hinge', 'split', 'rot'],
      cue: 'Push the hips back, back flat, standing knee slightly bent; stop when the hamstrings are taut' },
    dbrdl: { zh: 'DB Romanian Deadlift', en: 'DB Romanian Deadlift', mode: 'reps', load: 'db2', mus: ['ham', 'glute'], start: lb(20), retired: true, risk: ['hinge', 'axial'],
      cue: 'Slide the DBs down the legs to below the knees, back flat; don\'t lean back or push the hips through at lockout' },
    lunge: { zh: 'DB Walking Lunge', en: 'DB Walking Lunge', mode: 'reps', load: 'db2', mus: ['quad', 'glute'], side: true, retired: true, risk: ['axial', 'split', 'ext'],
      cue: 'Long steps, torso upright; touch the rear knee lightly to the floor, then drive up' },
    rccrunch: { zh: 'Roman Chair Weighted Crunch', en: 'Roman Chair Weighted Crunch', mode: 'reps', load: 'db1', mus: ['abs'], retired: true, risk: ['flex', 'ext', 'psoas'],
      cue: 'DB hugged to the chest; lower only to horizontal, no further back' },
    hlr: { zh: 'Hanging Leg Raise', en: 'Hanging Leg Raise', mode: 'reps', load: 'bw', mus: ['abs'], retired: true, risk: ['psoas'],
      cue: 'Curling the pelvis up (posterior tilt) is what works the abs, not just lifting the legs; no swinging, lower slowly', ladder: ['Hanging knee raise', 'Straight legs to 90°', 'Toes to bar', 'Straight legs + 3 s eccentric'] },
    hlrw: { zh: 'Weighted Hanging Leg Raise', en: 'Weighted Hanging Leg Raise', mode: 'reps', load: 'db1', mus: ['abs'], retired: true, risk: ['psoas'],
      cue: 'Squeeze a DB between the feet and curl the pelvis up; no swinging, lower over 2 s' },
    lyingleg: { zh: 'Lying Leg Raise', en: 'Lying Leg Raise', mode: 'reps', load: 'bw', mus: ['abs'], retired: true, risk: ['psoas'],
      cue: 'Low back pressed into the floor (pelvis tucked); lower the legs until the low back is about to lift and stop', ladder: ['Knees bent', 'Straight legs', 'Straight legs + 3 s eccentric', 'Straight legs + 2 s pause at bottom'] },
    hollow: { zh: 'Hollow Hold', en: 'Hollow Hold', mode: 'time', load: 'bw', mus: ['abs'], retired: true, risk: ['psoas'],
      cue: 'Low back pressed down, shoulder blades off the floor, arms and legs reaching long; if the low back lifts, bend the knees to make it easier' },
    flutter: { zh: 'Flutter Kicks', en: 'Flutter Kicks', mode: 'time', load: 'bw', mus: ['abs'], retired: true, risk: ['psoas'],
      cue: 'Low back pressed down, legs off the floor, small alternating kicks; keep breathing' },
  };
  /* ------------------------------ back flare ------------------------------ */
  // `risk` on an exercise = the ways it can load a stenotic / facet-sensitive lumbar spine. While the
  // "Back flare" switch is on, every move with a risk tag is taken out of the plan: `flare` names its
  // flare-safe stand-in (same session slot, its own range via `fs`), 'bw' keeps it without any added
  // load, and no `flare` drops it for the day. Moves without `risk` are untouched.
  const RISK = {
    axial: 'axial load (weight held in the hands / hugged to the chest while standing)',
    ext: 'lumbar extension (narrows the spinal canal and the foramina)',
    psoas: 'long-lever hip flexion (the psoas pulls directly on the lumbar spine)',
    flex: 'loaded spinal flexion (high disc pressure)',
    split: 'single-leg / split stance (uneven load on the pelvis)',
    hinge: 'loaded hip hinge (high lumbar shear and flexion moment)',
    rot: 'loaded side bend / twist (closes the foramina on that side)',
    load: 'extra load worn on the body (backpack / belt) — any sag or arch becomes loaded extension',
    stand: 'standing weight-bearing hold (during a flare, only lying / seated holds)',
    impact: 'impact',
  };
  const flareBlocked = (ex) => !!(ex && ex.risk && ex.risk.length);
  // what a move becomes while the back is flaring: { id, how: 'keep' | 'bw' | 'swap' | 'drop' }
  function flareSub(id) {
    const ex = EX[id];
    if (!flareBlocked(ex)) return { id, how: 'keep' };
    if (ex.flare === 'bw') return { id, how: 'bw' };
    if (ex.flare && EX[ex.flare] && !flareBlocked(EX[ex.flare])) return { id: ex.flare, how: 'swap' };
    return { id, how: 'drop' };
  }
  const riskText = (ex) => ((ex && ex.risk) || []).map((k) => RISK[k]).filter(Boolean).join(' · ');
  // flare episodes: tp.flare = { since } while it is on; closed ones are kept in tp.flares = [{ from, to }]
  function flareOn(tp, iso) {
    tp = tp || {};
    if (tp.flare && tp.flare.since && iso >= tp.flare.since) return true;
    return (tp.flares || []).some((f) => f && iso >= f.from && iso <= f.to);
  }
  function flareDay(tp, iso) {
    return tp && tp.flare && tp.flare.since && iso >= tp.flare.since ? diffDays(iso, tp.flare.since) + 1 : 0;
  }
  // the day the most recent finished flare ended, when it ended within `days` before `iso`
  function flareEnded(tp, iso, days) {
    const ends = ((tp && tp.flares) || []).map((f) => f && f.to).filter((d) => d && d < iso && diffDays(iso, d) <= (days || 21));
    return ends.length ? ends.sort().pop() : null;
  }

  // daily check while flaring: log.back = { pain 0–10, leg: none | better | same | worse }.
  // ready = three days in a row with pain ≤ 2 and no leg symptoms → suggest switching the flare off;
  // doctor = leg symptoms worse on two logged days running, pain ≥ 7, or two weeks without settling.
  const LEG = { none: 'Leg: none', better: 'Leg: better', same: 'Leg: same', worse: 'Leg: worse' };
  function backCheck(logs, tp, iso) {
    const at = (d) => { const b = logs && logs[d] && logs[d].back; return b && b.pain != null && b.pain !== '' ? { date: d, pain: Number(b.pain), leg: b.leg || null } : null; };
    const days = [0, 1, 2, 3, 4, 5, 6].map((i) => at(addDays(iso, -i))).filter(Boolean);
    const today = days[0] && days[0].date === iso ? days[0] : null;
    const run3 = [0, 1, 2].map((i) => at(addDays(iso, -i)));
    const day = flareDay(tp, iso);
    const ready = day >= 3 && run3.every((x) => x && x.pain <= 2 && (x.leg === 'none' || !x.leg));
    const worse = days.length >= 2 && days[0].leg === 'worse' && days[1].leg === 'worse';
    const doctor = worse ? 'Leg symptoms worse two days running' : (days[0] && days[0].pain >= 7) ? 'Pain ≥ 7/10'
      : (day >= 14 && !ready) ? 'Two weeks into the flare and still not settling' : '';
    // today's light (pain-monitoring traffic light): green ≤ 2 and no leg symptoms · amber 3–5 or the
    // leg still bothering · red > 5 or leg symptoms worse
    const light = !today ? null : (today.pain > 5 || today.leg === 'worse') ? 'red'
      : (today.pain >= 3 || (today.leg && today.leg !== 'none')) ? 'amber' : 'green';
    return { day, today, days, ready, doctor, light };
  }

  const MUSCLES = { chest: 'Chest', back: 'Back', delt: 'Delts', tri: 'Triceps', bi: 'Biceps', quad: 'Quads', ham: 'Hams', glute: 'Glutes', calf: 'Calves', abs: 'Abs' };
  // weekly hard-set floor per muscle for hypertrophy (10–20 is the productive band; calves/abs respond to less direct work)
  const MUSCLE_TARGET = { chest: 10, back: 10, delt: 8, tri: 6, bi: 6, quad: 10, ham: 8, glute: 8, calf: 6, abs: 10 };

  /* ------------------------------- sessions ------------------------------- */
  // slot: range [lo,hi] reps (or time [lo,hi] s) · sets = base volume · max = volume ceiling · rest s ·
  // start = first-time load (kg) · tech0 = starting technique step
  const SESSIONS = {
    UA: { zh: 'Upper A', tag: 'Push focus', focus: 'Chest · Shoulders · Triceps + Pull-ups', color: '#f59e0b', slots: [
      { id: 'dip_w', range: [6, 10], sets: 4, max: 5, rest: 120, start: 0 },
      { id: 'pushup_fe', range: [8, 12], sets: 3, max: 4, rest: 90, start: 0 },
      { id: 'pullup_w', range: [6, 8], sets: 3, max: 4, rest: 150, start: 0 },
      { id: 'pike', range: [8, 12], sets: 3, max: 4, rest: 90 },
      { id: 'latraise', range: [12, 20], sets: 3, max: 5, rest: 60, start: lb(10) },
      { id: 'floorext', range: [10, 15], sets: 2, max: 3, rest: 60, start: lb(20) },
    ] },
    UB: { zh: 'Upper B', tag: 'Pull focus', focus: 'Back · Biceps · Side delts', color: '#60a5fa', slots: [
      { id: 'pullup_w', range: [5, 8], sets: 4, max: 5, rest: 180, start: 0, key: true },
      { id: 'chinup', range: [8, 10], sets: 3, max: 4, rest: 120, start: 0 },
      { id: 'invrow', range: [8, 12], sets: 3, max: 4, rest: 90 },
      { id: 'pushup_w', range: [8, 12], sets: 3, max: 4, rest: 90, start: 0 },
      { id: 'latraise', range: [15, 20], sets: 3, max: 5, rest: 60, start: lb(10) },
      { id: 'curl', range: [10, 15], sets: 3, max: 4, rest: 60, start: lb(20), tech0: 1 },
    ] },
    // leg days are isometric (see the stenosis rules above the leg exercises): long holds at long muscle
    // length for size, hard pushes into a strap / the floor where the dumbbells are too light to matter
    LA: { zh: 'Lower A + Core A', tag: 'Isometric legs · Abs', focus: 'Wall sit · Nordic curl · Glutes · Calves + Weighted abs', color: '#34d399', slots: [
      { id: 'wallsit', time: [45, 75], sets: 4, max: 5, rest: 90, start: lb(10) },
      { id: 'nordic', range: [5, 8], sets: 3, max: 4, rest: 120 },
      { id: 'hipabd', time: [20, 30], sets: 3, max: 4, rest: 45 },
      { id: 'calf2', range: [12, 20], sets: 3, max: 4, rest: 60, start: lb(20) },
      { id: 'dbcrunch', range: [10, 15], sets: 3, max: 4, rest: 75, start: lb(10), core: true },
      { id: 'plank', time: [30, 60], sets: 3, max: 3, rest: 30, core: true },
      { id: 'sideplank', time: [30, 45], sets: 4, max: 4, rest: 15, core: true },
    ] },
    LB: { zh: 'Lower B + Core B', tag: 'Isometric legs · Abs', focus: 'Knee-extension hold · Hamstring hold · Glutes · Calves + Anti-extension core', color: '#a78bfa', slots: [
      { id: 'kneeext', time: [20, 30], sets: 4, max: 5, rest: 60 },
      { id: 'wallsit', time: [45, 75], sets: 3, max: 4, rest: 90, start: lb(10) },
      { id: 'hamiso', time: [20, 30], sets: 5, max: 6, rest: 60 },
      { id: 'hipabd', time: [20, 30], sets: 3, max: 4, rest: 45 },
      { id: 'calf2', range: [12, 20], sets: 3, max: 4, rest: 60, start: lb(20) },
      { id: 'dbcrunch', range: [10, 15], sets: 3, max: 4, rest: 75, start: lb(10), core: true },
      { id: 'deadbug', range: [6, 10], sets: 3, max: 4, rest: 45, core: true },
      { id: 'curlup', range: [6, 10], sets: 3, max: 3, rest: 45, core: true },
    ] },
  };
  // Monday-first. Runs sit on Wed / Sat so neither lands the day before a leg session.
  const WEEK = ['UA', 'LA', 'RUN_E', 'UB', 'LB', 'RUN_L', 'REST'];
  const DAY_KEYS = ['UA', 'UB', 'LA', 'LB', 'RUN_E', 'RUN_L', 'REST'];

  /* ------------------------------ mesocycle ------------------------------ */
  // 6-week blocks, week 6 = deload. A manual "deload this week" (tp.deloadWeek) also restarts
  // the block the week after, so the next block begins fresh from its base volume.
  function blockInfo(iso, tp) {
    tp = tp || {};
    const len = tp.blockLen || 6;
    const wk = startOfWeek(iso);
    const origin = startOfWeek(tp.start || iso);
    let start = origin;
    if (tp.deloadWeek && wk > tp.deloadWeek) { const re = addDays(tp.deloadWeek, 7); if (re > start) start = re; }
    const weeks = Math.floor(diffDays(wk, start) / 7);
    const programWeek = Math.floor(diffDays(wk, origin) / 7) + 1;
    if (weeks < 0) return { week: 0, block: 0, len, deload: false, blk: start + '#pre', programWeek, pre: true };
    const block = Math.floor(weeks / len), week = (weeks % len) + 1;
    return { week, block, len, deload: week === len || tp.deloadWeek === wk, blk: start + '#' + block, programWeek };
  }

  /* ------------------------------- cardio ------------------------------- */
  // Each cardio day is a run or a ride. Riding is the stenosis-friendly swap: the seated, slightly
  // flexed posture opens the lumbar canal, and there is no impact. The day's choice (log.cardioMode)
  // wins over the default (tp.cardioMode); without either it is a run.
  const CARDIO_MODES = { run: { zh: 'Run', ico: '🏃' }, ride: { zh: 'Ride', ico: '🚴' } };
  function cardioMode(profile, log) {
    const m = (log && log.cardioMode) || (profile && profile.train && profile.train.cardioMode);
    return m === 'ride' ? 'ride' : 'run';
  }
  function zones(profile, mode) {
    const p = profile || {}, tp = p.train || {};
    const max = Number(tp.maxHR) || (220 - (Number(p.age) || 30));
    const rest = Number(tp.restHR) || null;
    // cycling uses less muscle, so heart rate sits ~5–10 bpm under running at the same effort
    const off = mode === 'ride' ? 5 : 0;
    // Karvonen (% of heart-rate reserve) when resting HR is known — much better for a low-RHR athlete
    const at = (a, b) => (rest
      ? [Math.round(rest + a * (max - rest)) - off, Math.round(rest + b * (max - rest)) - off]
      : [Math.round(a * max) - off, Math.round(b * max) - off]);
    return { max, rest, z2: at(0.6, 0.7), tempo: at(0.8, 0.88), method: rest ? 'Karvonen' : '%HRmax' };
  }
  function cardioFor(key, bi, mode) {
    if (mode === 'ride') return rideFor(key, bi);
    if (key === 'RUN_E' || (bi && bi.deload)) return { key, mode: 'run', zh: 'Easy run', kind: 'easy', km: 6, min: 36, zone: 'z2',
      how: 'All in Zone 2, at a pace where you can talk in full sentences. When in doubt, go slower' };
    if (!bi || bi.week % 2 === 1) return { key, mode: 'run', zh: 'Long easy run', kind: 'long', km: 9, min: 55, zone: 'z2',
      how: '8–10 km, all in Zone 2. When in doubt, go slower' };
    return { key, mode: 'run', zh: 'Tempo run', kind: 'tempo', km: 6, min: 33, zone: 'tempo',
      how: '1.5 km warm-up → 3 km tempo (comfortably hard, short phrases only) → 1.5 km cool-down' };
  }
  // the bike version of each run day: about 1.5–2× the run's time for a similar aerobic dose.
  // Saturday follows the run plan (long on odd block weeks, a quality day on even ones), and on
  // the bike every second quality day is Zone 5 intervals instead of tempo: in a 6-week block
  // long · tempo · long · intervals · long · deload. (Running keeps tempo: no impact intervals.)
  function rideFor(key, bi) {
    if (key === 'RUN_E' || (bi && bi.deload)) return { key, mode: 'ride', zh: 'Easy ride', kind: 'easy', km: 20, min: 60, zone: 'z2',
      how: '60 min, all in Zone 2, cadence 85–95, able to talk in full sentences. Flat roads or the indoor trainer both work' };
    if (!bi || bi.week % 2 === 1) return { key, mode: 'ride', zh: 'Long ride', kind: 'long', km: 35, min: 105, zone: 'z2',
      how: '90–120 min, all in Zone 2. Shift down early on climbs; don\'t attack the hills for speed' };
    if (bi.week > 0 && bi.week % 4 === 0) return { key, mode: 'ride', zh: 'Interval ride', kind: 'intervals', km: 18, min: 45, zone: 'z5',
      how: 'Trainer, Zone 5: 11 min warm-up → 4–6 reps of 2–5 min at 110–115% FTP with easy spinning between → 8 min cool-down; the rep count is set by your level. Outdoors: a flat road or gentle grade, 3 min reps ("very hard, can\'t finish a sentence") with 3 min easy between. Stay seated the whole ride' };
    return { key, mode: 'ride', zh: 'Tempo ride', kind: 'tempo', km: 22, min: 55, zone: 'tempo',
      how: '15 min warm-up → 2 × 12 min tempo (comfortably hard, short phrases only; 5 min easy between) → 10 min cool-down. On the trainer it is set by your Tempo level (80–88% FTP)' };
  }
  // while the back flares, every cardio day becomes a short easy ride: seated and slightly flexed,
  // which opens the canal, and no impact. Walking with a slight forward lean is the fallback.
  function flareCardio(key) {
    return { key, mode: 'ride', flare: true, zh: 'Short ride / walk · back flare', kind: 'easy', km: 6, min: 20, zone: 'z2',
      how: 'Ride only if sitting is pain-free: 10–20 min easy, handlebars raised, torso leaning slightly forward. If sitting hurts, walk instead: 5–10 min at a time, 3–6 times a day, stopping before leg symptoms start; flat ground or a gentle uphill, no downhills' };
  }
  const RUN_TYPES = /run/i, RIDE_TYPES = /ride|bike|cycl/i;
  // a logged session is a run when its type says so; the effort label (easy / long / tempo) only
  // decides for old entries that have no type — an easy ride is not a run
  const isRun = (a) => (a && a.type ? RUN_TYPES.test(a.type) : !!(a && ['easy', 'long', 'tempo'].includes(a.kind)));
  const isRide = (a) => !!(a && a.type && RIDE_TYPES.test(a.type));
  // extra fuel for a cardio day — mostly carbs (net cost ≈ 0.9 kcal / kg / km running, ≈ 7 kcal / min riding)
  function cardioKcal(log, kg, planned) {
    const r50 = (x) => Math.round(x / 50) * 50;
    kg = kg || 70;
    const a = log && log.aerobic;
    if (a && a.done && Number(a.minutes) > 0) {
      const run = isRun(a);
      if (run && Number(a.km) > 0) return r50(kg * Number(a.km) * 0.9);
      const perMin = run ? 10 : isRide(a) ? 7 : /walk/i.test(a.type || '') ? 4 : 6;
      return r50(Number(a.minutes) * perMin * kg / 70);
    }
    if (planned && planned.mode === 'ride') return r50(planned.min * 7 * kg / 70);
    if (planned && planned.km) return r50(kg * planned.km * 0.9);
    return 0;
  }

  /* ------------------------------- day plan ------------------------------- */
  function dayPlan(iso, profile, log) {
    const tp = (profile && profile.train) || {};
    const bi = blockInfo(iso, tp);
    const override = log && DAY_KEYS.includes(log.plan) ? log.plan : null;
    const key = override || WEEK[weekdayMon(iso)];
    const flare = flareOn(tp, iso);
    const base = { key, bi, override: !!override, scheduled: WEEK[weekdayMon(iso)], flare };
    if (SESSIONS[key]) return Object.assign(base, { type: 'strength', session: SESSIONS[key] });
    if (key === 'RUN_E' || key === 'RUN_L') return Object.assign(base, { type: 'cardio', cardio: flare ? flareCardio(key) : cardioFor(key, bi, cardioMode(profile, log)) });
    return Object.assign(base, { type: 'rest' });
  }
  function dayLabel(key, bi, mode, flare) {
    if (SESSIONS[key]) return SESSIONS[key].zh;
    if (key === 'RUN_E' || key === 'RUN_L') return (flare ? flareCardio(key) : cardioFor(key, bi, mode)).zh;
    return 'Rest';
  }

  /* ------------------------------- history ------------------------------- */
  const setsOf = (e) => (e && Array.isArray(e.sets) ? e.sets.filter((s) => s && (Number(s.r) > 0 || Number(s.t) > 0)) : []);
  function toExposure(date, s, e) {
    const sets = setsOf(e);
    return { date, sets, eff: e.eff || 'good', n: Number(e.n) || sets.length, p: Number(e.p) || Number(e.n) || sets.length,
      tech: Number(e.tech) || 0, tt: Number(e.tt) || null, tw: e.tw != null ? Number(e.tw) : null, tr: Array.isArray(e.tr) ? e.tr : null,
      deload: !!s.deload, blk: s.blk || null };
  }
  // newest-first day keys, cached per logs object (days are only ever added, so a count check suffices)
  const _dates = new WeakMap();
  function sortedDates(logs) {
    const ks = Object.keys(logs);
    const hit = _dates.get(logs);
    if (hit && hit.length === ks.length) return hit;
    const arr = ks.sort().reverse();
    _dates.set(logs, arr);
    return arr;
  }
  // most recent exposures of exercise `exId` in session `sid`, strictly before `beforeISO`, newest first
  function exposures(logs, sid, exId, beforeISO, max) {
    const out = [];
    for (const d of sortedDates(logs || {})) {
      if (d >= beforeISO) continue;
      const s = logs[d] && logs[d].train && logs[d].train[sid];
      const e = s && s.ex && s.ex[exId];
      if (!setsOf(e).length) continue;
      out.push(toExposure(d, s, e));
      if (out.length >= (max || 6)) break;
    }
    return out;
  }
  // newest exposure of an exercise in ANY session (seeds the first load of a new slot / swap)
  function lastAnywhere(logs, exId, beforeISO) {
    for (const d of sortedDates(logs || {})) {
      if (d >= beforeISO) continue;
      const tr = logs[d] && logs[d].train;
      if (!tr) continue;
      for (const sid of Object.keys(tr)) {
        const e = tr[sid] && tr[sid].ex && tr[sid].ex[exId];
        if (setsOf(e).length) return toExposure(d, tr[sid], e);
      }
    }
    return null;
  }
  // the working load of an exposure: the most used weight (ties → heavier)
  function workW(sets) {
    const c = {};
    sets.forEach((s) => { const k = r3(Number(s.w) || 0); c[k] = (c[k] || 0) + 1; });
    let best = 0, n = -1;
    Object.keys(c).forEach((k) => { const w = Number(k); if (c[k] > n || (c[k] === n && w > best)) { best = w; n = c[k]; } });
    return best;
  }

  /* --------------------------- progression engine --------------------------- */
  // Double progression with an effort tap and a technique ladder for capped loads:
  //   all sets at the top of the range      → add load (two steps if it felt easy), reps restart at the bottom
  //     … load capped by equipment           → next technique step (slower eccentric → pause → 1.5 reps)
  //   inside the range                       → same load, +1 rep per set (+2 if easy)
  //   a set below the range                  → hold the load; twice in a row → −10 % and climb again
  // Volume: stalled but not grinding → +1 set; regressed and grinding → −1 set; new block → base sets.
  // Deload week: half the sets, same load, bottom of the range. Red recovery: −1 set, no increase.
  const EFFORT = { easy: 'Easy', good: 'Just right', hard: 'To failure' };
  function ladderOf(ex) { return ex.ladder || LADDER; }
  const sum = (a) => a.reduce((s, x) => s + x, 0);
  const avg = (a) => (a.length ? sum(a) / a.length : 0);
  function evenSets(n, ex) { return ex.alt ? Math.max(2, Math.round(n / 2) * 2) : n; }
  function fill(n, v) { return Array.from({ length: n }, () => v); }
  function fit(arr, n, dflt) { const a = arr.slice(0, n); while (a.length < n) a.push(a.length ? a[a.length - 1] : dflt); return a; }

  function recommend(slot, ex, hist, ctx) {
    ctx = ctx || {};
    const unit = ctx.unit || 'lb';
    const eq = ctx.eq || equip({});
    const cap = capKg(ex.load, eq);
    const stepKg = toKg(stepIn(ex.load, unit), unit);
    const base = slot.sets, maxS = Math.max(base, slot.max || base), minS = Math.min(base, ex.alt ? base : 2);
    const live = (hist || []).filter((h) => !h.deload);
    const last = live[0], prev = live[1];
    const ladder = ladderOf(ex);
    const out = { mode: ex.mode, kind: 'new', w: 0, tech: slot.tech0 || 0, reps: null, t: null, p: base, n: base, note: '', setNote: '', cap, capped: false };
    const W0 = last ? workW(last.sets) : 0;
    const same = !!(last && prev && Math.abs(workW(prev.sets) - W0) < 0.05 && (prev.tech || 0) === (last.tech || 0));
    let planned = base;
    if (last) {
      planned = (last.blk && ctx.blk && last.blk !== ctx.blk) ? base : Math.min(maxS, Math.max(minS, last.p || last.n || base));
    }
    const lowerLabel = (w) => (ex.load === 'bw' || !(w > 0) ? 'Bodyweight' : '');

    if (ex.mode === 'time') {
      const [lo, hi] = slot.time;
      // a hold only climbs a ladder it defines itself (the default ladder is about rep tempo)
      const steps = ex.ladder || [];
      if (!last) {
        const any = ctx.fallback;
        out.w = ex.load === 'bw' ? 0 : Math.min(any ? workW(any.sets) : (slot.start || 0), cap);
        out.tech = any ? Math.min(any.tech || 0, Math.max(0, steps.length - 1)) : (slot.tech0 || 0);
        out.t = any && any.tt ? Math.min(hi, any.tt) : lo;
        out.note = ex.load !== 'bw' ? `First time: hold ${out.t} s per set; pick a load that makes the last 10 s clearly hard without losing form`
          : steps.length ? `First time: "${steps[out.tech]}", hold ${out.t} s; breathe slowly, no breath-holding`
          : `First time: hold ${out.t} s per set, form first`;
      } else {
        const ts = last.sets.map((s) => Number(s.t) || 0);
        const done = ts.length >= last.n;
        const tgt = last.tt || lo;
        const met = done && ts.every((x) => x >= tgt - 0.5);
        out.w = ex.load === 'bw' ? 0 : W0;
        out.tech = Math.min(last.tech || 0, Math.max(0, steps.length - 1));
        if (met && tgt >= hi) {
          const nw = snapKg(W0 + stepKg, ex.load, unit);
          if (ex.load !== 'bw' && nw <= cap + 1e-6) { out.kind = 'up'; out.w = nw; out.t = lo; out.note = `Held the full ${hi} s on every set last time → add load, back to ${lo} s`; }
          else if (out.tech < steps.length - 1) {
            out.kind = 'tech'; out.tech += 1; out.capped = true; out.t = lo;
            out.note = `At ${hi} s${ex.load === 'bw' ? '' : ' and your heaviest load'} → switch to "${steps[out.tech]}", back to ${lo} s`;
          } else { out.kind = 'maxed'; out.t = hi; out.capped = true; out.note = `At the ${hi} s ceiling → stay here; for more challenge, switch to a harder variation`; }
        } else if (met) {
          out.kind = 'reps'; out.t = Math.min(hi, tgt + (last.eff === 'easy' ? 10 : 5));
          out.note = `Held ${tgt} s on every set last time → ${out.t} s today`;
        } else {
          out.kind = 'hold'; out.t = tgt; out.note = `Not every set reached ${tgt} s last time → same target until they all do`;
          if (last.eff === 'hard') planned = Math.max(minS, planned - 1);
        }
      }
    } else {
      const [lo, hi] = slot.range;
      if (!last) {
        const any = ctx.fallback;
        out.w = ex.load === 'bw' ? 0 : Math.min(any ? workW(any.sets) : (slot.start != null ? slot.start : 0), cap);
        out.tech = any ? any.tech : (slot.tech0 || 0);
        out.reps = fill(base, Math.max(lo, hi - 2));
        out.note = ex.load === 'bw' ? `First time: about ${Math.max(lo, hi - 2)} reps per set, with 2 left in the tank` : `First time: pick a load for about ${Math.max(lo, hi - 2)} reps per set, with 2 left in the tank`;
      } else {
        const rs = last.sets.map((s) => Number(s.r) || 0);
        const done = rs.length >= last.n;
        const allTop = done && rs.every((r) => r >= hi);
        const anyLow = rs.some((r) => r < lo);
        out.w = W0; out.tech = last.tech || 0;
        if (allTop) {
          const nw = snapKg(W0 + stepKg * (last.eff === 'easy' ? 2 : 1), ex.load, unit);
          if (ex.load !== 'bw' && nw <= cap + 1e-6) {
            out.kind = 'up'; out.w = nw; out.tech = Math.min(out.tech, slot.tech0 || 0);
            out.reps = fill(planned, lo);
            out.note = last.eff === 'easy' ? `Hit ${hi} reps easily last time → up two steps, climb again from ${lo} reps` : `Hit ${hi} reps on every set last time → add load, climb again from ${lo} reps`;
          } else if (ex.load !== 'bw' && W0 < cap - 0.05) {
            out.kind = 'up'; out.w = r3(cap); out.tech = Math.min(out.tech, slot.tech0 || 0);
            out.reps = fill(planned, lo);
            out.note = `Up to your heaviest load, climb again from ${lo} reps`;
          } else if (out.tech < ladder.length - 1) {
            out.kind = 'tech'; out.tech = out.tech + 1; out.capped = true;
            out.reps = fill(planned, lo);
            out.note = `${lowerLabel(W0) || 'Load'} maxed out → switch to "${ladder[out.tech]}" and build back up from ${lo} reps`;
          } else {
            out.kind = 'maxed'; out.capped = true;
            out.reps = fill(planned, hi);
            if (planned < maxS) { planned += 1; out.setNote = '+1 set'; }
            out.note = `Load and technique both maxed out${UPGRADE[ex.load] ? ' → time to upgrade: ' + UPGRADE[ex.load] : ' → switch to a harder variation'}`;
          }
        } else if (anyLow) {
          const prevLow = same && prev.sets.some((s) => (Number(s.r) || 0) < lo);
          if (prevLow) {
            out.kind = 'back';
            if (W0 > 0 && ex.load !== 'bw') {
              let nw = snapKg(W0 * 0.9, ex.load, unit);
              if (nw >= W0 - 1e-6) nw = snapKg(W0 - stepKg, ex.load, unit);
              out.w = Math.max(0, nw);
              out.note = `A set fell short of ${lo} reps two sessions running → drop the load about 10% and climb again`;
            } else if (out.tech > 0) {
              out.tech -= 1;
              out.note = `A set fell short of ${lo} reps two sessions running → back to "${ladder[out.tech]}"`;
            } else {
              out.note = `A set fell short of ${lo} reps two sessions running → shorten the range or use a little assistance until you reach ${lo}`;
            }
            out.reps = fill(planned, lo);
          } else {
            out.kind = 'hold';
            out.reps = fit(rs.map((r) => Math.max(lo, r)), planned, lo);
            out.note = `A set fell short of ${lo} reps last time → ${out.w > 0 ? 'same load' : 'stay here'}; get every set to ${lo}+ first`;
          }
          if (last.eff === 'hard' || prevLow) { const p0 = planned; planned = Math.max(minS, planned - 1); if (planned < p0) out.setNote = '−1 set'; }
        } else if (!done) {
          out.kind = 'hold';
          out.reps = fit(last.tr || rs, planned, lo);
          out.note = "Didn't finish every set last time → same targets again";
        } else {
          const inc = last.eff === 'easy' ? 2 : 1;
          out.kind = 'reps';
          out.reps = fit(rs.map((r) => Math.min(hi, r + inc)), planned, lo);
          out.note = `Same ${out.w > 0 ? 'load' : 'difficulty'}, aim for +${inc} rep${inc > 1 ? 's' : ''} per set → once every set hits ${hi}, ${ex.load === 'bw' ? 'level up' : 'add load'}`;
          if (same) {
            const a1 = avg(rs), a0 = avg(prev.sets.map((s) => Number(s.r) || 0));
            if (a1 <= a0 + 0.01 && last.eff !== 'hard' && planned < maxS) {
              planned += 1; out.setNote = 'Stalled but not grinding → +1 set';
              out.reps = fit(out.reps, planned, lo);
            } else if (a1 < a0 - 0.5 && last.eff === 'hard' && planned > minS) {
              planned -= 1; out.setNote = 'Grinding and slipping back → −1 set';
              out.reps = fit(out.reps, planned, lo);
            }
          }
        }
      }
    }

    planned = evenSets(planned, ex);
    out.p = planned;
    out.n = planned;
    if (out.reps) out.reps = fit(out.reps, planned, slot.range ? slot.range[0] : 0);

    // today's context: deload week / red recovery never raise the load
    const undoIncrease = () => {
      if (last && (out.kind === 'up' || out.kind === 'tech')) {
        out.w = W0; out.tech = last.tech || 0;
        if (out.reps) out.reps = fit(last.sets.map((s) => Number(s.r) || 0), out.n, slot.range[0]);
        if (out.t != null) out.t = last.tt || out.t;
      }
    };
    if (ctx.deload) {
      undoIncrease();
      out.n = evenSets(Math.max(1, Math.ceil(planned / 2)), ex);
      if (out.reps) out.reps = fill(out.n, slot.range[0]);
      if (out.t != null) out.t = slot.time[0];
      out.kind = 'deload'; out.setNote = '';
      out.note = 'Deload week: half the sets, no added load, 3 reps left in the tank on every set — let your body absorb the last 5 weeks of training';
    } else if (ctx.ready === 'red') {
      undoIncrease();
      out.n = evenSets(Math.max(1, planned - 1), ex);
      if (out.reps) out.reps = fit(out.reps, out.n, slot.range[0]);
      out.kind = out.kind === 'new' ? 'new' : 'red';
      out.note = 'Recovery is red: one set fewer, no load increase, quality first';
    }
    // back flaring: stand-ins and unloaded moves may add reps / seconds, never load or a harder variant
    if (ctx.flare) {
      undoIncrease();
      if (ctx.flare === 'bw') out.w = 0;
      if (out.kind !== 'new') out.kind = 'flare';
      out.setNote = '';
      out.note = ctx.flare === 'bw'
        ? 'Back flare: no added load, 2–3 reps left in the tank. Keep pain at 5/10 or below; stop if numbness / burning spreads down the leg'
        : 'Back-flare stand-in: go slowly, within a pain-free range. Keep pain at 5/10 or below and back to baseline by the next morning; stop if numbness / burning spreads down the leg';
    } else if (ctx.reentry === 1 && last && !ctx.deload) {
      // step 1 after a flare: no added load (or one technique step easier), one set fewer
      undoIncrease();
      if (ex.load !== 'bw') out.w = 0;
      else if (out.tech > 0) out.tech -= 1;
      out.n = evenSets(Math.max(1, Math.min(out.n, planned) - 1), ex);
      if (out.reps) out.reps = fit(out.reps, out.n, slot.range[0]);
      if (out.t != null) out.t = slot.time[0];
      out.kind = 'reentry'; out.setNote = '';
      const easier = ex.load !== 'bw' ? 'no added load, ' : out.tech < (last.tech || 0) ? 'one step easier, ' : '';
      out.note = `Back flare just eased · return step 1: ${easier}one set fewer. If nothing is worse that evening or the next morning, go back to your pre-flare ${ex.load !== 'bw' ? 'load' : 'difficulty'} next time`;
    } else if (ctx.reentry === 2 && ctx.pre && !ctx.deload) {
      // step 2: the pre-flare load / step again, from the bottom of the range, no increase yet
      out.w = Math.min(workW(ctx.pre.sets), cap);
      out.tech = ctx.pre.tech || 0;
      if (out.reps) out.reps = fill(out.n, slot.range[0]);
      if (out.t != null) out.t = slot.time[0];
      out.kind = 'reentry'; out.setNote = '';
      out.note = 'Return step 2: back to your pre-flare load, from the bottom of the rep range, no increase yet. No reaction → progress as usual next time';
    }
    if (out.w) out.w = r3(out.w);
    return out;
  }

  // full plan for a strength session on `iso` — targets for every slot (swaps applied)
  function planSession(sid, ctx) {
    const S = SESSIONS[sid];
    if (!S) return null;
    const profile = ctx.profile || {}, tp = profile.train || {};
    const unit = tp.unit || 'lb', eq = equip(tp), bi = blockInfo(ctx.iso, tp);
    const logs = ctx.logs || {};
    const flare = flareOn(tp, ctx.iso);
    const ended = flare ? null : flareEnded(tp, ctx.iso, 21);
    const slots = [], skipped = [], used = new Set();
    const picks = S.slots.map((slot) => {
      const swap = tp.swaps && tp.swaps[sid + '.' + slot.id];
      // a swap saved before its move was retired falls back to the slot's own move
      const chosen = swap && EX[swap] && !EX[swap].retired && EX[swap].mode === EX[slot.id].mode ? swap : slot.id;
      return { slot, chosen, sub: flare ? flareSub(chosen) : { id: chosen, how: 'keep' } };
    });
    // a session logs each move once: a stand-in gives way to a slot that already holds that move,
    // and two slots that share a stand-in keep only the first
    picks.forEach((p) => { if (p.sub.how !== 'swap' && p.sub.how !== 'drop') used.add(p.sub.id); });
    picks.forEach(({ slot, chosen, sub }) => {
      if (sub.how === 'swap' && used.has(sub.id)) sub.how = 'drop';
      if (sub.how === 'drop') { skipped.push({ slot, exId: chosen, ex: EX[chosen], why: riskText(EX[chosen]) }); return; }
      used.add(sub.id);
      const exId = sub.id, ex = EX[exId];
      // a swapped-in alternative keeps the slot's range / sets / rest but starts from its own load;
      // a flare stand-in may bring its own range / time (`fs`) when the slot's doesn't fit it
      let s2 = exId === slot.id ? slot : Object.assign({}, slot, { start: ex.start != null ? ex.start : (ex.load === 'bw' ? 0 : slot.start), tech0: 0 });
      if (sub.how === 'swap' && ex.fs) s2 = Object.assign({}, s2, ex.fs);
      const hist = exposures(logs, sid, exId, ctx.iso);
      const fallback = hist.length ? null : lastAnywhere(logs, exId, ctx.iso);
      // back from a flare, a spine-loading move returns in two steps: unloaded first, then its pre-flare
      // load, and only then the usual progression (one exposure ≈ one week per move)
      let reentry = 0, pre = null;
      if (ended && flareBlocked(ex)) {
        const since = hist.filter((h) => h.date > ended).length;
        pre = hist.find((h) => h.date <= ended) || null;
        if (pre) reentry = since === 0 ? 1 : since === 1 ? 2 : 0;
      }
      const rec = recommend(s2, ex, hist, { unit, eq, deload: bi.deload, ready: ctx.ready, blk: bi.blk, fallback,
        flare: sub.how === 'keep' ? null : sub.how, reentry, pre });
      slots.push({ slot: s2, exId, ex, hist, rec, swapped: exId !== slot.id && sub.how !== 'swap',
        flare: sub.how === 'keep' ? null : sub.how, from: sub.how === 'swap' ? EX[chosen] : null, why: sub.how === 'keep' ? '' : riskText(EX[chosen]) });
    });
    return { sid, S, bi, unit, eq, slots, skipped, flare };
  }

  function sessionTemplateSets(sid) { return SESSIONS[sid] ? sum(SESSIONS[sid].slots.map((s) => s.sets)) : 0; }
  function sessionLogged(s) {
    if (!s || !s.ex) return 0;
    return sum(Object.keys(s.ex).map((k) => setsOf(s.ex[k]).length));
  }
  function isSessionDone(s, sid) {
    if (!s) return false;
    if (s.end) return true;
    const t = sessionTemplateSets(sid);
    return t > 0 && sessionLogged(s) >= 0.6 * t;
  }

  /* ---------------------------- weekly status ---------------------------- */
  function weekStatus(logs, iso, profile) {
    const days = weekDates(iso);
    const strength = new Set();
    let cardio = 0, cardioMin = 0, km = 0, runs = 0, rides = 0;
    days.forEach((d) => {
      const l = logs[d];
      if (!l) return;
      if (l.train) Object.keys(l.train).forEach((sid) => { if (SESSIONS[sid] && isSessionDone(l.train[sid], sid)) strength.add(sid); });
      const a = l.aerobic;
      if (a && a.done) {
        cardio++; cardioMin += Number(a.minutes) || 0; km += Number(a.km) || 0;
        if (isRun(a)) runs++;
        else if (isRide(a)) rides++;
      }
    });
    const planStrength = WEEK.filter((k) => SESSIONS[k]).length;
    const planCardio = WEEK.filter((k) => k.startsWith('RUN')).length;
    const goalMin = Number(profile && profile.train && profile.train.cardioGoal) || 150;
    const done = Math.min(planStrength, strength.size) + Math.min(planCardio, cardio);
    return { strength: strength.size, strengthSet: strength, planStrength, cardio, runs, rides, planCardio, cardioMin, km: Math.round(km * 10) / 10,
      goalMin, done, planned: planStrength + planCardio, pct: Math.min(1, done / (planStrength + planCardio)) };
  }

  // hard sets per muscle this week (primary = 1, secondary = ½)
  function weekVolume(logs, iso) {
    const v = {};
    Object.keys(MUSCLES).forEach((m) => { v[m] = 0; });
    weekDates(iso).forEach((d) => {
      const tr = logs[d] && logs[d].train;
      if (!tr) return;
      Object.keys(tr).forEach((sid) => {
        const s = tr[sid];
        if (!s || !s.ex || s.deload) return;
        Object.keys(s.ex).forEach((id) => {
          const ex = EX[id]; if (!ex) return;
          const n = setsOf(s.ex[id]).length;
          ex.mus.forEach((m, i) => { v[m] += i === 0 ? n : n / 2; });
        });
      });
    });
    Object.keys(v).forEach((m) => { v[m] = Math.round(v[m] * 2) / 2; });
    return v;
  }

  /* ------------------------------ milestones ------------------------------ */
  // strength goal lines: "when these numbers show up, the physique mostly has too".
  // f = share of bodyweight the movement moves (push-ups ≈ 65 %) so the Epley estimate is fair.
  const MILESTONES = [
    { id: 'pullup', zh: 'Weighted pull-up', ex: ['pullup_w'], add: 20, reps: 5, f: 1 },
    { id: 'dip', zh: 'Weighted dip', ex: ['dip_w'], add: 30, reps: 8, f: 0.95 },
    { id: 'pushup', zh: 'Weighted push-up', ex: ['pushup_fe', 'pushup_w'], add: 20, reps: 12, f: 0.68 },
  ];
  const epley = (load, reps) => load * (1 + reps / 30);
  // best "added load you could do for m.reps" per session day, from every exposure of the lifts
  function milestoneSeries(logs, m, bwAt) {
    const out = [];
    Object.keys(logs || {}).sort().forEach((d) => {
      const tr = logs[d] && logs[d].train;
      if (!tr) return;
      const bw = bwAt(d) || 70;
      let best = null;
      Object.keys(tr).forEach((sid) => {
        const s = tr[sid];
        m.ex.forEach((id) => {
          setsOf(s && s.ex && s.ex[id]).forEach((st) => {
            const r = Number(st.r) || 0;
            if (r < 1 || r > 20) return;
            const eq = epley(m.f * bw + (Number(st.w) || 0), r) / (1 + m.reps / 30) - m.f * bw;
            if (best == null || eq > best) best = eq;
          });
        });
      });
      if (best != null) out.push({ date: d, value: Math.round(best * 10) / 10 });
    });
    return out;
  }

  /* ------------------------------ body check-in ------------------------------ */
  function weightAvg(logs, endISO, days) {
    const v = [];
    for (let i = 0; i < (days || 7); i++) {
      const l = logs[addDays(endISO, -i)];
      const w = l && Number(l.weight);
      if (w > 0) v.push(w);
    }
    return v.length >= 3 ? { avg: Math.round(avg(v) * 100) / 100, n: v.length } : null;
  }
  function latestMeasure(logs, key, onOrBefore) {
    for (const d of sortedDates(logs || {})) {
      if (d > onOrBefore) continue;
      const b = logs[d] && logs[d].body;
      const v = b && Number(b[key]);
      if (v > 0) return { date: d, v };
    }
    return null;
  }
  function measureDelta(logs, key, iso) {
    const now = latestMeasure(logs, key, iso);
    if (!now) return null;
    const then = latestMeasure(logs, key, addDays(now.date, -13));
    return { now: now.v, date: now.date, then: then ? then.v : null, d: then ? Math.round((now.v - then.v) * 10) / 10 : null };
  }
  // Rates (kg/week) from three 7-day windows. Gain: +0.1–0.2 kg/wk (≈ 0.5–0.7 kg/month).
  // Cut: −0.2–0.5. Waist outgrowing chest/arm overrides the scale.
  const PHASE = {
    'lean-bulk': { zh: 'Lean bulk', band: [0.1, 0.2] },
    recomp: { zh: 'Maintain', band: [-0.1, 0.1] },
    cut: { zh: 'Cut', band: [-0.5, -0.2] },
  };
  function checkin(logs, profile, iso) {
    const goal = (profile && profile.nutritionGoal) || 'lean-bulk';
    const band = (PHASE[goal] || PHASE['lean-bulk']).band;
    const A = weightAvg(logs, iso), B = weightAvg(logs, addDays(iso, -7)), C = weightAvg(logs, addDays(iso, -14));
    const r1 = A && B ? Math.round((A.avg - B.avg) * 100) / 100 : null;
    const r2 = B && C ? Math.round((B.avg - C.avg) * 100) / 100 : null;
    const waist = measureDelta(logs, 'waist', iso), chest = measureDelta(logs, 'chest', iso), arm = measureDelta(logs, 'arm', iso);
    const res = { goal, band, avg: A && A.avg, prevAvg: B && B.avg, r1, r2, waist, chest, arm, delta: 0, status: 'ok', reason: '' };
    if (r1 == null) { res.status = 'need-data'; res.reason = 'Needs at least 3 morning weigh-ins (after waking, after the bathroom, before eating) in each of the last two weeks to read a trend'; return res; }
    const [lo, hi] = band;
    const set = (delta, status, reason) => Object.assign(res, { delta, status, reason });
    const inBand = `${fmtRate(r1)} a week, inside the target range (${fmtRate(lo)} to ${fmtRate(hi)}) → no change`;
    if (goal === 'cut') {
      if (r1 < lo - 0.2) return set(150, 'fast', `${fmtRate(r1)} a week — losing this fast costs muscle → +150 kcal`);
      if (r1 > hi) {
        if (r2 != null && r2 > hi) return set(-150, 'slow', `Not losing enough two weeks running (${fmtRate(r2)} → ${fmtRate(r1)}) → −150 kcal`);
        return set(0, 'watch', `${fmtRate(r1)} a week, short of the cut target → watch one more week`);
      }
      return set(0, 'ok', inBand);
    }
    if (goal === 'recomp') {
      if (r2 != null && Math.abs(r1) > 0.2 && Math.sign(r1) === Math.sign(r2) && Math.abs(r2) > 0.1) {
        return set(r1 > 0 ? -100 : 100, r1 > 0 ? 'fast' : 'slow', `${r1 > 0 ? 'Up' : 'Down'} two weeks running → ${r1 > 0 ? '−' : '+'}100 kcal to get back to maintenance`);
      }
      return set(0, 'ok', inBand);
    }
    // lean gain
    const growth = Math.max(chest && chest.d != null ? chest.d : -Infinity, arm && arm.d != null ? arm.d : -Infinity, 0);
    if (waist && waist.d != null && waist.d >= 1 && waist.d > growth) {
      return set(-100, 'waist', `Waist +${waist.d} cm in two weeks, growing faster than chest / arms → ease off a little (−100 kcal, from fats)`);
    }
    if (r1 > hi + 0.15 || (r2 != null && (r1 + r2) / 2 > hi + 0.1)) {
      return set(-150, 'fast', `${fmtRate(r1)} a week — gaining too fast, the extra is mostly fat → −150 kcal`);
    }
    if (r1 < lo - 0.05) {
      if (r2 != null && r2 < lo - 0.05) return set(150, 'slow', `No gain two weeks running (${fmtRate(r2)} → ${fmtRate(r1)}) → +150 kcal a day, mostly carbs`);
      return set(0, 'watch', `${fmtRate(r1)} a week, below target → watch one more week (add food only after two flat weeks)`);
    }
    return set(0, 'ok', inBand);
  }
  function fmtRate(r) { return (r > 0 ? '+' : r < 0 ? '−' : '±') + Math.abs(r).toFixed(2) + ' kg'; }
  function checkinDue(profile, iso) {
    const list = (profile && profile.train && profile.train.checkins) || [];
    const last = list.length ? list[list.length - 1].date : null;
    return !last || diffDays(iso, last) >= 7;
  }

  // phase suggestion: at goal weight → cut 2–3 months to reveal the abs; after the cut → maintain
  function phaseAdvice(profile, avg7, iso) {
    const p = profile || {}, tp = p.train || {};
    const goal = p.nutritionGoal || 'lean-bulk';
    const since = tp.phaseStart ? Math.floor(diffDays(iso, tp.phaseStart) / 30.4) : null;
    if (goal === 'lean-bulk' && avg7 && p.goalWeight && avg7 >= Number(p.goalWeight)) {
      return { to: 'cut', reason: `7-day average weight has reached ${avg7} kg (goal ${p.goalWeight}) → time for a 2–3 month cut to drop 2–3 kg and reveal the abs` };
    }
    if (goal === 'lean-bulk' && since != null && since >= 10) {
      return { to: 'cut', reason: `${since} months into the lean bulk → per the one-year plan, time for a 2–3 month cut` };
    }
    if (goal === 'cut' && since != null && since >= 3) {
      return { to: 'recomp', reason: `${since} months into the cut → back to maintenance calories to lock in the results` };
    }
    return null;
  }

  /* ----------------------------- formatting ----------------------------- */
  function fmtLoad(ex, kg, unit) {
    const n = dispW(kg, unit);
    if (ex.load === 'bw' || !(kg > 0)) return 'Bodyweight';
    if (ex.load === 'belt' || ex.load === 'pack') return `+${n} ${unit}`;
    if (ex.load === 'db2') return `${n} ${unit} ×2`;
    return `${n} ${unit}`;
  }
  const KIND = {
    new: { ico: '✦', zh: 'First time' }, up: { ico: '↑', zh: 'Add load' }, reps: { ico: '+', zh: 'Add reps' }, hold: { ico: '=', zh: 'Hold' },
    back: { ico: '↓', zh: 'Back off' }, tech: { ico: '◆', zh: 'Technique step' }, maxed: { ico: '★', zh: 'Maxed out' }, deload: { ico: '~', zh: 'Deload' }, red: { ico: '=', zh: 'Poor recovery' },
    flare: { ico: '!', zh: 'Back flare' }, reentry: { ico: '↺', zh: 'Returning' },
  };

  return {
    // data
    EX, SESSIONS, WEEK, DAY_KEYS, LADDER, MUSCLES, MUSCLE_TARGET, MILESTONES, EFFORT, KIND, UPGRADE, PHASE,
    // back flare
    RISK, LEG, flareBlocked, flareSub, riskText, flareOn, flareDay, flareEnded, flareCardio, backCheck,
    // units
    LB, lb, toKg, fromKg, dispW, snapKg, stepIn, equip, capKg, fmtLoad, ladderOf,
    // planning
    blockInfo, dayPlan, dayLabel, cardioFor, cardioMode, CARDIO_MODES, zones, cardioKcal, isRun, isRide, planSession, recommend, exposures, lastAnywhere, workW,
    sessionTemplateSets, sessionLogged, isSessionDone, weekStatus, weekVolume,
    // body & milestones
    milestoneSeries, weightAvg, measureDelta, checkin, checkinDue, phaseAdvice, fmtRate,
    // dates (shared with tests)
    addDays, startOfWeek, weekDates, weekdayMon, diffDays,
  };
});
