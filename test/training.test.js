// Progression-engine / planning tests — run with `npm test` (node --test).
const test = require('node:test');
const assert = require('node:assert/strict');
const T = require('../public/js/training.js');

const S = (id, sid = 'UA') => T.SESSIONS[sid].slots.find((s) => s.id === id);
const ctx = (o) => Object.assign({ unit: 'lb', eq: T.equip({}), blk: 'b#0' }, o);
const exp = (sets, o) => Object.assign({ date: '2026-09-01', sets, eff: 'good', n: sets.length, p: sets.length, tech: 0, blk: 'b#0' }, o);
const reps = (w, rs) => rs.map((r) => ({ w, r }));

test('first session uses the slot start load and aims two reps shy of the top', () => {
  const r = T.recommend(S('latraise'), T.EX.latraise, [], ctx());
  assert.equal(r.kind, 'new');
  assert.equal(T.dispW(r.w, 'lb'), 10);
  assert.deepEqual(r.reps, [18, 18, 18]);
});

test('all sets at the top of the range → add one load step and restart at the bottom', () => {
  const w = T.lb(10);
  const r = T.recommend(S('latraise'), T.EX.latraise, [exp(reps(w, [20, 20, 20]))], ctx());
  assert.equal(r.kind, 'up');
  assert.equal(T.dispW(r.w, 'lb'), 15);
  assert.deepEqual(r.reps, [12, 12, 12]);
});

test('"easy" at the top jumps two load steps', () => {
  const r = T.recommend(S('dip_w'), T.EX.dip_w, [exp(reps(T.lb(10), [10, 10, 10, 10]), { eff: 'easy' })], ctx({ eq: T.equip({ belt: true }) }));
  assert.equal(r.kind, 'up');
  assert.equal(T.dispW(r.w, 'lb'), 20);
});

test('inside the range → same load, +1 rep per set capped at the top', () => {
  const r = T.recommend(S('latraise'), T.EX.latraise, [exp(reps(T.lb(10), [20, 18, 15]))], ctx());
  assert.equal(r.kind, 'reps');
  assert.equal(T.dispW(r.w, 'lb'), 10);
  assert.deepEqual(r.reps, [20, 19, 16]);
});

test('a set below the range holds; twice in a row backs off ~10 % and drops a set', () => {
  const s = S('calf2', 'LA');
  const w = T.lb(20);
  const once = T.recommend(s, T.EX.calf2, [exp(reps(w, [14, 13, 11]))], ctx());
  assert.equal(once.kind, 'hold');
  assert.deepEqual(once.reps, [14, 13, 12]);
  const twice = T.recommend(s, T.EX.calf2, [exp(reps(w, [14, 13, 11])), exp(reps(w, [13, 12, 11]), { date: '2026-08-25' })], ctx());
  assert.equal(twice.kind, 'back');
  assert.ok(twice.w < w, 'load reduced');
  assert.equal(twice.n, 2, 'one set fewer');
});

test('load capped by equipment → technique ladder, then "maxed" suggests the upgrade', () => {
  const s = S('calf2', 'LA');
  const w = T.lb(20);   // default equipment: heaviest DB = 20 lb
  const r1 = T.recommend(s, T.EX.calf2, [exp(reps(w, [20, 20, 20]))], ctx());
  assert.equal(r1.kind, 'tech');
  assert.equal(r1.tech, 1);
  assert.equal(T.dispW(r1.w, 'lb'), 20);
  assert.match(r1.note, new RegExp(T.EX.calf2.ladder[1].slice(0, 6)));
  const r2 = T.recommend(s, T.EX.calf2, [exp(reps(w, [20, 20, 20]), { tech: 3 })], ctx());
  assert.equal(r2.kind, 'maxed');
  assert.match(r2.note, /adjustable dumbbells/);
  assert.equal(r2.n, 4, 'adds a set while waiting for heavier dumbbells');
});

test('weighted crunch at the 20 lb cap moves the DB above the forehead, never to a floor pause', () => {
  const s = S('dbcrunch', 'LA');
  const lad = T.ladderOf(T.EX.dbcrunch);
  assert.ok(lad.every((step) => !/bottom/i.test(step)), 'no bottom pause: the bottom of a floor crunch is lying down');
  const r1 = T.recommend(s, T.EX.dbcrunch, [exp(reps(T.lb(20), [15, 15, 15]))], ctx());
  assert.equal(r1.kind, 'tech');
  assert.equal(r1.tech, 1);
  assert.match(r1.note, /above forehead/i);
  assert.deepEqual(r1.reps, [10, 10, 10]);
  // too hard at the forehead twice running → lighter DB at the forehead, not back to the chest
  const hard = (d) => exp(reps(T.lb(20), [9, 8, 8]), { tech: 1, date: d });
  const r2 = T.recommend(s, T.EX.dbcrunch, [hard('2026-09-08'), hard('2026-09-04')], ctx());
  assert.equal(r2.kind, 'back');
  assert.equal(r2.tech, 1);
  assert.ok(r2.w < T.lb(20));
  // the disc limit: the slot's ceiling keeps a session at ≤ 60 crunch reps
  assert.ok(s.max * s.range[1] <= 60 && S('dbcrunch', 'LB').max * S('dbcrunch', 'LB').range[1] <= 60);
});

test('buying heavier dumbbells lifts the cap and resets the technique step', () => {
  const s = S('calf2', 'LA');
  const r = T.recommend(s, T.EX.calf2, [exp(reps(T.lb(20), [20, 20, 20]), { tech: 2 })], ctx({ eq: T.equip({ dbMax: T.lb(50) }) }));
  assert.equal(r.kind, 'up');
  assert.equal(T.dispW(r.w, 'lb'), 25);
  assert.equal(r.tech, 0);
});

test('weighted pull-up without a belt is capped at one dumbbell between the feet', () => {
  const s = S('pullup_w', 'UB');
  const r = T.recommend(s, T.EX.pullup_w, [exp(reps(T.lb(20), [8, 8, 8, 8]))], ctx());
  assert.equal(r.kind, 'tech');
  assert.match(r.note, /Load maxed out/);
  const withBelt = T.recommend(s, T.EX.pullup_w, [exp(reps(T.lb(20), [8, 8, 8, 8]))], ctx({ eq: T.equip({ belt: true }) }));
  assert.equal(withBelt.kind, 'up');
  assert.equal(T.dispW(withBelt.w, 'lb'), 25);
});

test('stalled but not grinding → +1 set; the next block resets to base volume', () => {
  const s = S('latraise');
  const w = T.lb(10);
  const h = [exp(reps(w, [16, 15, 14])), exp(reps(w, [16, 15, 14]), { date: '2026-08-25' })];
  const r = T.recommend(s, T.EX.latraise, h, ctx());
  assert.equal(r.n, 4);
  assert.match(r.setNote, /\+1 set/);
  const nb = T.recommend(s, T.EX.latraise, [exp(reps(w, [16, 15, 14, 14]), { n: 4, p: 4 })], ctx({ blk: 'b#1' }));
  assert.equal(nb.n, 3);
});

test('deload week halves sets and never raises the load; deload sessions are ignored afterwards', () => {
  const s = S('dip_w');
  const w = T.lb(10);
  const top = exp(reps(w, [10, 10, 10, 10]));
  const d = T.recommend(s, T.EX.dip_w, [top], ctx({ deload: true, eq: T.equip({ belt: true }) }));
  assert.equal(d.kind, 'deload');
  assert.equal(d.n, 2);
  assert.equal(T.dispW(d.w, 'lb'), 10);
  const after = T.recommend(s, T.EX.dip_w, [exp(reps(w, [6, 6]), { deload: true }), top], ctx({ eq: T.equip({ belt: true }) }));
  assert.equal(after.kind, 'up', 'the deload exposure does not count as a regression');
});

test('red recovery: one set fewer and no increase', () => {
  const r = T.recommend(S('latraise'), T.EX.latraise, [exp(reps(T.lb(10), [20, 20, 20]))], ctx({ ready: 'red' }));
  assert.equal(r.kind, 'red');
  assert.equal(r.n, 2);
  assert.equal(T.dispW(r.w, 'lb'), 10);
});

const holds = (w, ts) => ts.map((t) => ({ w, t }));

test('timed holds progress +5 s until the top, then add load when possible', () => {
  const s = S('wallsit', 'LA');
  const w = T.lb(10);
  const t1 = T.recommend(s, T.EX.wallsit, [exp(holds(w, [50, 50, 50, 50]), { tt: 50 })], ctx());
  assert.equal(t1.kind, 'reps');
  assert.equal(t1.t, 55);
  assert.equal(T.dispW(t1.w, 'lb'), 10);
  const t2 = T.recommend(s, T.EX.wallsit, [exp(holds(w, [75, 75, 75, 75]), { tt: 75 })], ctx());
  assert.equal(t2.kind, 'up');
  assert.equal(t2.t, 45);
  assert.equal(T.dispW(t2.w, 'lb'), 15);
  const short = T.recommend(s, T.EX.wallsit, [exp(holds(w, [60, 60, 52, 41]), { tt: 60 })], ctx());
  assert.equal(short.kind, 'hold', 'a hold that fell short repeats the same target');
  assert.equal(short.t, 60);
});

test('a hold at its time and load ceiling climbs its own ladder, then is maxed', () => {
  const s = S('wallsit', 'LA');
  const top = holds(T.lb(20), [75, 75, 75, 75]);   // 2 × 20 lb is all the dumbbells there are
  const r1 = T.recommend(s, T.EX.wallsit, [exp(top, { tt: 75 })], ctx());
  assert.equal(r1.kind, 'tech');
  assert.equal(r1.tech, 1);
  assert.equal(r1.t, 45, 'a harder step restarts at the bottom of the time range');
  assert.equal(T.dispW(r1.w, 'lb'), 20);
  assert.match(r1.note, new RegExp(T.EX.wallsit.ladder[1].slice(0, 6)));
  const last = T.EX.wallsit.ladder.length - 1;
  const r2 = T.recommend(s, T.EX.wallsit, [exp(top, { tt: 75, tech: last })], ctx());
  assert.equal(r2.kind, 'maxed');
  assert.equal(r2.tech, last);
  // an unloaded hold goes straight to its ladder; one without a ladder just holds the top time
  const pl = T.recommend(S('plank', 'LA'), T.EX.plank, [exp(holds(0, [60, 60, 60]), { tt: 60 })], ctx());
  assert.equal(pl.kind, 'tech');
  assert.equal(pl.w, 0);
  const sp = T.recommend(S('sideplank', 'LA'), T.EX.sideplank, [exp(holds(0, [45, 45, 45, 45]), { tt: 45 })], ctx());
  assert.equal(sp.kind, 'maxed');
  assert.equal(sp.tech, 0);
  // a deload week never moves up a step
  const d = T.recommend(s, T.EX.wallsit, [exp(top, { tt: 75 })], ctx({ deload: true }));
  assert.equal(d.tech, 0);
  assert.equal(d.kind, 'deload');
});

test('alternating-side holds keep an even set count', () => {
  const s = S('sideplank', 'LA');
  const r = T.recommend(s, T.EX.sideplank, [exp([{ t: 30 }, { t: 30 }, { t: 30 }, { t: 30 }], { tt: 30 })], ctx({ ready: 'red' }));
  assert.equal(r.n % 2, 0);
});

test('kg display unit snaps to 2 kg dumbbell steps', () => {
  const r = T.recommend(S('latraise'), T.EX.latraise, [exp(reps(4, [20, 20, 20]))], ctx({ unit: 'kg', eq: T.equip({ dbMax: 20 }) }));
  assert.equal(T.dispW(r.w, 'kg'), 6);
});

test('planSession applies swaps and reads history per session slot', () => {
  const logs = {
    '2026-09-21': { train: { UA: { blk: 'x', ex: { pushup_w: { sets: reps(T.lb(15), [12, 12, 12]), n: 3, eff: 'good' } } } } },
  };
  const profile = { train: { unit: 'lb', swaps: { 'UA.dip_w': 'pushup_w' }, start: '2026-09-21' } };
  const plan = T.planSession('UA', { logs, iso: '2026-09-28', profile });
  const dip = plan.slots[0];
  assert.equal(dip.exId, 'pushup_w');
  assert.equal(dip.swapped, true);
  assert.equal(dip.rec.kind, 'up');
});

test('a swapped-in alternative starts from its own load, not the slot\'s', () => {
  const profile = { train: { swaps: { 'UB.invrow': 'dbrow' } } };
  const plan = T.planSession('UB', { logs: {}, iso: '2026-10-01', profile });
  const row = plan.slots.find((sp) => sp.slot.id === 'invrow');
  assert.equal(row.exId, 'dbrow');
  assert.equal(T.dispW(row.rec.w, 'lb'), 20);
  assert.equal(row.swapped, true, 'history / swaps still keyed by the original slot');
});

test('a swap saved before its move was retired is ignored', () => {
  const profile = { train: { swaps: { 'LA.nordic': 'slidercurl', 'LA.sideplank': 'sideplankk' } } };
  const plan = T.planSession('LA', { logs: {}, iso: '2026-10-13', profile });
  assert.equal(plan.slots.find((sp) => sp.slot.id === 'nordic').exId, 'nordic');
  assert.equal(plan.slots.find((sp) => sp.slot.id === 'sideplank').exId, 'sideplankk', 'a live swap still applies');
});

test('no retired move is a slot, a swap option or a flare stand-in', () => {
  const live = (id, where) => {
    assert.ok(T.EX[id], `${where} → unknown exercise ${id}`);
    assert.ok(!T.EX[id].retired, `${where} → retired ${id}`);
  };
  Object.keys(T.SESSIONS).forEach((sid) => T.SESSIONS[sid].slots.forEach((slot) => {
    [slot.id].concat(T.EX[slot.id].alts || []).forEach((id) => {
      live(id, `${sid}.${slot.id}`);
      assert.equal(T.EX[id].mode, T.EX[slot.id].mode, `${sid}.${slot.id} → ${id} must share the slot's mode`);
    });
  }));
  Object.keys(T.EX).filter((id) => !T.EX[id].retired).forEach((id) => {
    (T.EX[id].alts || []).forEach((a) => live(a, `${id}.alts`));
    if (T.EX[id].flare && T.EX[id].flare !== 'bw') live(T.EX[id].flare, `${id}.flare`);
  });
  // the stenosis no-go list: back extension, hinges and thrusts, squats / lunges / step-ups, leg raises, carries
  ['backext', 'hipthrust', 'bridge', 'ksrdl', 'slrdl', 'dbrdl', 'birddog', 'slidercurl',
    'stepup', 'slbox', 'boxsquat', 'beltsquat', 'goblet', 'bss', 'lunge', 'shrimp',
    'hkr', 'hlr', 'hlrw', 'lyingleg', 'revcrunch', 'flutter', 'hollow', 'sidelyabd', 'calf', 'farmer', 'suitcase']
    .forEach((id) => assert.equal(T.EX[id].retired, true, `${id} should be retired`));
  // retired moves stay in the library so older logs still count toward weekly volume
  const logs = { '2026-09-29': { train: { LA: { ex: { bss: { sets: reps(T.lb(20), [10, 10, 10]) } } } } } };
  assert.equal(T.weekVolume(logs, '2026-09-29').quad, 3);
});

test('leg days are isometric: timed two-leg holds, with the Nordic and calf raises the only moving leg work', () => {
  const MOVING = ['nordic', 'calf2', 'seatcalf'];
  ['LA', 'LB'].forEach((sid) => {
    const legs = T.SESSIONS[sid].slots.filter((slot) => !slot.core);
    legs.forEach((slot) => {
      const ex = T.EX[slot.id];
      assert.ok(!ex.side && !ex.alt, `${sid}.${slot.id} works one leg at a time`);
      if (!MOVING.includes(slot.id)) assert.equal(ex.mode, 'time', `${sid}.${slot.id} should be a hold`);
    });
    assert.ok(legs.some((slot) => T.EX[slot.id].mus[0] === 'quad'), `${sid} trains the quads`);
    assert.ok(legs.some((slot) => T.EX[slot.id].mus[0] === 'ham'), `${sid} trains the hamstrings`);
    // core: nothing in it lifts both legs or hangs
    T.SESSIONS[sid].slots.filter((slot) => slot.core).forEach((slot) =>
      assert.ok(!(T.EX[slot.id].risk || []).includes('psoas'), `${sid}.${slot.id} is a leg raise`));
  });
  // the split still reaches every weekly hard-set floor from its base volume
  const v = {};
  Object.keys(T.MUSCLES).forEach((m) => { v[m] = 0; });
  Object.keys(T.SESSIONS).forEach((sid) => T.SESSIONS[sid].slots.forEach((slot) =>
    T.EX[slot.id].mus.forEach((m, i) => { v[m] += i === 0 ? slot.sets : slot.sets / 2; })));
  Object.keys(T.MUSCLE_TARGET).forEach((m) => assert.ok(v[m] >= T.MUSCLE_TARGET[m], `${m}: ${v[m]} sets < ${T.MUSCLE_TARGET[m]}`));
});

test('blockInfo: week 6 deloads; a manual deload restarts the block the week after', () => {
  const tp = { start: '2026-09-07' };
  assert.equal(T.blockInfo('2026-09-07', tp).week, 1);
  assert.equal(T.blockInfo('2026-10-12', tp).week, 6);
  assert.equal(T.blockInfo('2026-10-12', tp).deload, true);
  assert.equal(T.blockInfo('2026-10-19', tp).week, 1);
  const m = { start: '2026-09-07', deloadWeek: '2026-09-21' };
  assert.equal(T.blockInfo('2026-09-23', m).deload, true);
  const after = T.blockInfo('2026-09-28', m);
  assert.equal(after.week, 1);
  assert.notEqual(after.blk, T.blockInfo('2026-09-14', m).blk);
});

test('dayPlan follows the weekly split and honours a per-day override', () => {
  const p = { train: { start: '2026-09-28' } };
  assert.equal(T.dayPlan('2026-09-28', p, {}).key, 'UA');    // Monday
  assert.equal(T.dayPlan('2026-09-30', p, {}).type, 'cardio'); // Wednesday
  assert.equal(T.dayPlan('2026-10-04', p, {}).type, 'rest');   // Sunday
  assert.equal(T.dayPlan('2026-10-04', p, { plan: 'UB' }).key, 'UB');
});

test('check-in: two flat weeks in a lean gain → +150 kcal; fast gain → −150; waist outgrowing chest → −100', () => {
  const mk = (series, body) => {
    const logs = {};
    series.forEach((w, i) => { logs[T.addDays('2026-09-28', -i)] = { weight: w }; });
    Object.keys(body || {}).forEach((d) => { logs[d] = Object.assign(logs[d] || {}, { body: body[d] }); });
    return logs;
  };
  const flat = mk(Array(21).fill(73));
  assert.equal(T.checkin(flat, { nutritionGoal: 'lean-bulk' }, '2026-09-28').delta, 150);
  const fast = mk(Array.from({ length: 21 }, (_, i) => 75 - i * 0.1));   // ≈ +0.7 kg / week
  assert.equal(T.checkin(fast, { nutritionGoal: 'lean-bulk' }, '2026-09-28').delta, -150);
  const good = mk(Array.from({ length: 21 }, (_, i) => 74 - i * 0.02));  // ≈ +0.14 kg / week
  assert.equal(T.checkin(good, { nutritionGoal: 'lean-bulk' }, '2026-09-28').delta, 0);
  const waist = mk(Array.from({ length: 21 }, (_, i) => 74 - i * 0.02), { '2026-09-28': { waist: 82, chest: 98 }, '2026-09-14': { waist: 80.5, chest: 98 } });
  const c = T.checkin(waist, { nutritionGoal: 'lean-bulk' }, '2026-09-28');
  assert.equal(c.status, 'waist');
  assert.equal(c.delta, -100);
  assert.equal(T.checkin({}, {}, '2026-09-28').status, 'need-data');
});

test('milestone series converts reps × load to the added load at the milestone reps', () => {
  const logs = { '2026-09-01': { train: { UB: { ex: { pullup_w: { sets: [{ w: 10, r: 8 }, { w: 10, r: 6 }] } } } } } };
  const s = T.milestoneSeries(logs, T.MILESTONES[0], () => 73);
  assert.equal(s.length, 1);
  // (73 + 10) × (1 + 8/30) / (1 + 5/30) − 73 ≈ 17.1 kg
  assert.ok(Math.abs(s[0].value - 17.1) < 0.2, String(s[0].value));
});

test('cardio fuel: logged run by distance, else the planned run', () => {
  assert.equal(T.cardioKcal({ aerobic: { done: true, minutes: 35, km: 6, type: 'Run' } }, 73), 400);
  assert.equal(T.cardioKcal({}, 73, { km: 6 }), 400);
  assert.equal(T.cardioKcal({}, 73, null), 0);
});

test('an easy ride is cardio but not a run (no running fuel, not a planned run)', () => {
  const ride = { aerobic: { done: true, minutes: 60, km: 25, type: 'Ride', kind: 'easy' } };
  assert.equal(T.cardioKcal(ride, 70), 400);   // 60 min × 7 kcal, not 25 km × running cost
  const ws = T.weekStatus({ '2026-09-30': ride }, '2026-09-30', {});
  assert.equal(ws.cardio, 1);
  assert.equal(ws.runs, 0);
});

test('Karvonen zones when resting HR is known', () => {
  const z = T.zones({ age: 40, train: { restHR: 40 } });
  assert.deepEqual(z.z2, [124, 138]);
  assert.equal(z.method, 'Karvonen');
});

test('cardio days can be rides: the day\'s choice beats the default, which beats running', () => {
  const p = { train: { start: '2026-09-28' } };
  assert.equal(T.dayPlan('2026-09-30', p, {}).cardio.mode, 'run');
  const rideDefault = { train: { start: '2026-09-28', cardioMode: 'ride' } };
  const easy = T.dayPlan('2026-09-30', rideDefault, {}).cardio;
  assert.equal(easy.mode, 'ride');
  assert.equal(easy.zh, 'Easy ride');
  assert.equal(easy.min, 60);
  assert.equal(T.dayPlan('2026-09-30', rideDefault, { cardioMode: 'run' }).cardio.mode, 'run');
  assert.equal(T.dayPlan('2026-09-30', p, { cardioMode: 'ride' }).cardio.mode, 'ride');
  // Saturday alternates long / tempo by block week, for rides as for runs
  assert.equal(T.dayPlan('2026-10-03', rideDefault, {}).cardio.kind, 'long');
  assert.equal(T.dayPlan('2026-10-10', rideDefault, {}).cardio.kind, 'tempo');
  assert.equal(T.dayLabel('RUN_L', T.blockInfo('2026-10-03', rideDefault.train), 'ride'), 'Long ride');
  // on the bike the second quality Saturday of a block is Zone 5 intervals; running keeps tempo
  const sats = ['2026-10-03', '2026-10-10', '2026-10-17', '2026-10-24', '2026-10-31', '2026-11-07', '2026-11-14'];
  assert.deepEqual(sats.map((d) => T.dayPlan(d, rideDefault, {}).cardio.kind), ['long', 'tempo', 'long', 'intervals', 'long', 'easy', 'long']);
  assert.deepEqual(sats.map((d) => T.dayPlan(d, p, {}).cardio.kind), ['long', 'tempo', 'long', 'tempo', 'long', 'easy', 'long']);
  assert.equal(T.dayPlan('2026-10-24', rideDefault, {}).cardio.zh, 'Interval ride');
  // before the program starts there is no block week 4
  assert.equal(T.cardioFor('RUN_L', { week: 0, pre: true }, 'ride').kind, 'tempo');
});

test('ride zones sit 5 bpm under the running zones', () => {
  const run = T.zones({ age: 40, train: { restHR: 40 } });
  const ride = T.zones({ age: 40, train: { restHR: 40 } }, 'ride');
  assert.deepEqual(ride.z2, [run.z2[0] - 5, run.z2[1] - 5]);
  assert.deepEqual(ride.tempo, [run.tempo[0] - 5, run.tempo[1] - 5]);
});

test('a planned ride is fuelled by its minutes; a logged ride counts as a ride, not a run', () => {
  const ride = T.cardioFor('RUN_E', { week: 1 }, 'ride');
  assert.equal(T.cardioKcal({}, 70, ride), 400);   // 60 min × 7 kcal
  const ws = T.weekStatus({
    '2026-09-30': { aerobic: { done: true, minutes: 60, km: 22, type: 'Ride', kind: 'easy' } },
    '2026-10-03': { aerobic: { done: true, minutes: 50, km: 9, type: 'Run', kind: 'long' } },
  }, '2026-10-03', {});
  assert.equal(ws.runs, 1);
  assert.equal(ws.rides, 1);
  assert.equal(ws.cardio, 2);
});

/* ------------------------------ back flare ------------------------------ */
const FLARE = { train: { unit: 'lb', start: '2026-09-28', flare: { since: '2026-10-08' } } };

test('flare episodes: on from `since`, closed ones still cover their own days', () => {
  const tp = { flare: { since: '2026-10-08' }, flares: [{ from: '2026-09-10', to: '2026-09-14' }] };
  assert.equal(T.flareOn(tp, '2026-10-07'), false);
  assert.equal(T.flareOn(tp, '2026-10-08'), true);
  assert.equal(T.flareOn(tp, '2026-09-12'), true);
  assert.equal(T.flareOn(tp, '2026-09-15'), false);
  assert.equal(T.flareDay(tp, '2026-10-10'), 3);
  assert.equal(T.flareEnded(tp, '2026-09-20', 21), '2026-09-14');
  assert.equal(T.flareEnded(tp, '2026-10-20', 21), null, 'older than the window');
});

test('every flare stand-in exists, is spine-safe, and fits the slot it fills', () => {
  Object.keys(T.EX).forEach((id) => {
    const ex = T.EX[id];
    if (!ex.risk) { assert.equal(ex.flare, undefined, `${id} has a flare rule but no risk`); return; }
    ex.risk.forEach((k) => assert.ok(T.RISK[k], `${id}: unknown risk ${k}`));
    if (!ex.flare || ex.flare === 'bw') return;
    const sub = T.EX[ex.flare];
    assert.ok(sub, `${id} → unknown stand-in ${ex.flare}`);
    assert.ok(!T.flareBlocked(sub), `${id} → stand-in ${ex.flare} itself loads the spine`);
    if (sub.mode !== ex.mode) assert.ok(sub.fs && (sub.mode === 'time' ? sub.fs.time : sub.fs.range), `${id} → ${ex.flare} changes mode without its own range`);
  });
});

test('a flare plan never contains a spine-loading move (except unloaded) on any day', () => {
  ['UA', 'UB', 'LA', 'LB'].forEach((sid) => {
    const plan = T.planSession(sid, { logs: {}, iso: '2026-10-09', profile: FLARE });
    assert.equal(plan.flare, true);
    plan.slots.forEach((sp) => {
      if (sp.flare === 'bw') { assert.equal(sp.rec.w, 0, `${sid}.${sp.exId} still loaded`); return; }
      assert.ok(!T.flareBlocked(sp.ex), `${sid}.${sp.exId} loads the spine`);
      if (sp.ex.mode === 'time') assert.ok(sp.slot.time, `${sid}.${sp.exId} has no time range`);
      else assert.ok(sp.slot.range, `${sid}.${sp.exId} has no rep range`);
    });
  });
});

test('flare on a leg day: wall sit → seated knee-extension hold, Nordic → supine heel-press hold, plank → dead bug', () => {
  const logs = { '2026-10-06': { train: { LA: { ex: {
    wallsit: { sets: holds(T.lb(20), [75, 75, 75, 75]), n: 4, tt: 75 },
    plank: { sets: holds(0, [60, 60, 60]), n: 3, tt: 60 },
  } } } } };
  const plan = T.planSession('LA', { logs, iso: '2026-10-09', profile: FLARE });
  const quad = plan.slots[0];
  assert.equal(quad.exId, 'kneeext');
  assert.equal(quad.flare, 'swap');
  assert.equal(quad.from.zh, T.EX.wallsit.zh);
  assert.deepEqual(quad.slot.time, [20, 30]);
  assert.equal(quad.rec.w, 0);
  assert.equal(quad.slot.id, 'wallsit', 'still keyed by the original slot');
  const ham = plan.slots.find((sp) => sp.slot.id === 'nordic');
  assert.equal(ham.exId, 'hamiso', 'a reps Nordic becomes a timed heel-press hold');
  assert.equal(ham.ex.mode, 'time');
  assert.equal(ham.rec.t, 20);
  const core = plan.slots.find((sp) => sp.slot.id === 'plank');
  assert.equal(core.exId, 'deadbug', 'a timed plank becomes a reps dead bug');
  assert.deepEqual(core.slot.range, [6, 10]);
  assert.equal(core.rec.kind, 'new');
  assert.equal(plan.slots.find((sp) => sp.slot.id === 'sideplank').exId, 'sideplankk');
  assert.equal(plan.slots.find((sp) => sp.slot.id === 'calf2').exId, 'seatcalf');
  assert.deepEqual(plan.skipped, []);
});

test('a stand-in gives way to a slot that already holds that move, so a session never logs one move twice', () => {
  const plan = T.planSession('LB', { logs: {}, iso: '2026-10-09', profile: FLARE });
  const ids = plan.slots.map((sp) => sp.exId);
  assert.equal(new Set(ids).size, ids.length);
  // the wall sit's stand-in (knee-extension hold) and the crunch's (McGill curl-up) are both slots of their own
  assert.deepEqual(plan.skipped.map((x) => x.exId), ['wallsit', 'dbcrunch']);
  assert.match(plan.skipped[0].why, /standing weight-bearing/);
  assert.equal(plan.slots.find((sp) => sp.exId === 'kneeext').flare, null);
  assert.equal(plan.slots.find((sp) => sp.exId === 'curlup').flare, null);
});

test('flare: pull-ups / dips lose the belt load, push-ups move to the incline version', () => {
  const logs = { '2026-10-05': { train: { UA: { ex: { dip_w: { sets: reps(T.lb(20), [8, 8, 8, 8]), n: 4 } } } } } };
  const plan = T.planSession('UA', { logs, iso: '2026-10-09', profile: FLARE });
  const dip = plan.slots.find((sp) => sp.exId === 'dip_w');
  assert.equal(dip.flare, 'bw');
  assert.equal(dip.rec.w, 0);
  assert.equal(dip.rec.kind, 'flare');
  assert.equal(plan.slots.find((sp) => sp.slot.id === 'pushup_fe').exId, 'pushup_in');
  const tri = plan.slots.find((sp) => sp.slot.id === 'floorext');
  assert.equal(tri.exId, 'floorext');
  assert.equal(tri.flare, null, 'the lying triceps extension never loaded the spine');
});

test('upper days: nothing overhead-seated, rotated or straight-body-rowed is left', () => {
  ['ohext', 'archer'].forEach((id) => assert.equal(T.EX[id].retired, true, `${id} should be retired`));
  const ids = (sid) => T.SESSIONS[sid].slots.map((s) => s.id);
  assert.ok(ids('UA').includes('floorext'));
  assert.ok(ids('UB').includes('pushup_w'));
  assert.match(T.EX.invrow.cue, /hips bent/);
  // the pull-up cue must not promise decompression: it compresses the spine ≈ 2.7–2.9 kN at the top
  assert.doesNotMatch(T.EX.pullup_w.cue, /decompress/i);
});

test('flare never raises load on what stays, even when last time topped the range', () => {
  const logs = { '2026-10-06': { train: { UA: { ex: { latraise: { sets: reps(T.lb(10), [20, 20, 20]), n: 3 } } } } } };
  const plan = T.planSession('UA', { logs, iso: '2026-10-09', profile: FLARE });
  const lat = plan.slots.find((sp) => sp.exId === 'latraise');
  assert.equal(lat.flare, null, 'a lateral raise does not load the spine');
  assert.equal(lat.rec.kind, 'up', 'spine-neutral moves progress as usual');
  const dip = plan.slots.find((sp) => sp.exId === 'dip_w');
  assert.equal(dip.flare, 'bw');
});

test('back from a flare: unloaded with one set fewer → the pre-flare load → normal progression', () => {
  const profile = { train: { unit: 'lb', start: '2026-09-28', flares: [{ from: '2026-10-08', to: '2026-10-14' }] } };
  const sit = (plan) => plan.slots.find((sp) => sp.slot.id === 'wallsit');
  const before = { '2026-10-06': { train: { LA: { ex: { wallsit: { sets: holds(T.lb(15), [75, 75, 75, 75]), n: 4, p: 4, tt: 75 } } } } } };
  const step1 = sit(T.planSession('LA', { logs: before, iso: '2026-10-16', profile }));
  assert.equal(step1.exId, 'wallsit');
  assert.equal(step1.rec.kind, 'reentry');
  assert.equal(step1.rec.w, 0, 'step 1 is unloaded');
  assert.equal(step1.rec.n, 3, 'one set fewer');
  assert.equal(step1.rec.t, 45, 'from the bottom of the time range');
  const after1 = Object.assign({}, before, { '2026-10-16': { train: { LA: { ex: { wallsit: { sets: holds(0, [45, 45, 45]), n: 3, p: 3, tt: 45 } } } } } });
  const step2 = sit(T.planSession('LA', { logs: after1, iso: '2026-10-20', profile }));
  assert.equal(step2.rec.kind, 'reentry');
  assert.equal(T.dispW(step2.rec.w, 'lb'), 15, 'back to the pre-flare load, not more');
  assert.equal(step2.rec.t, 45, 'from the bottom of the range');
  const after2 = Object.assign({}, after1, { '2026-10-20': { train: { LA: { ex: { wallsit: { sets: holds(T.lb(15), [75, 75, 75]), n: 3, p: 3, tt: 75 } } } } } });
  const next = sit(T.planSession('LA', { logs: after2, iso: '2026-10-27', profile }));
  assert.equal(next.rec.kind, 'up');
  assert.equal(T.dispW(next.rec.w, 'lb'), 20);
  // spine-neutral moves never go through the return steps
  const lat = T.planSession('UA', { logs: { '2026-10-05': { train: { UA: { ex: { latraise: { sets: reps(T.lb(10), [20, 20, 20]), n: 3 } } } } } }, iso: '2026-10-16', profile })
    .slots.find((sp) => sp.exId === 'latraise');
  assert.equal(lat.rec.kind, 'up');
});

test('flare turns every cardio day into a short easy ride', () => {
  const p = { train: { start: '2026-09-28', cardioMode: 'run', flare: { since: '2026-10-08' } } };
  const dp = T.dayPlan('2026-10-10', p, { cardioMode: 'run' });   // Saturday long run
  assert.equal(dp.type, 'cardio');
  assert.equal(dp.flare, true);
  assert.equal(dp.cardio.mode, 'ride');
  assert.equal(dp.cardio.kind, 'easy');
  assert.ok(dp.cardio.min <= 20, 'short');
  assert.equal(T.dayLabel('RUN_L', dp.bi, 'run', true), dp.cardio.zh);
  assert.equal(T.dayPlan('2026-10-03', p, {}).cardio.mode, 'run', 'days before the flare keep their plan');
});

test('back check: three calm days → ready to switch off; leg symptoms worse twice → see a doctor', () => {
  const tp = { flare: { since: '2026-10-05' } };
  const calm = { '2026-10-07': { back: { pain: 2, leg: 'none' } }, '2026-10-08': { back: { pain: 1, leg: 'none' } }, '2026-10-09': { back: { pain: 2, leg: 'none' } } };
  const c = T.backCheck(calm, tp, '2026-10-09');
  assert.equal(c.ready, true);
  assert.equal(c.doctor, '');
  assert.equal(c.today.pain, 2);
  assert.equal(c.light, 'green');
  const gap = Object.assign({}, calm); delete gap['2026-10-08'];
  assert.equal(T.backCheck(gap, tp, '2026-10-09').ready, false, 'needs three days in a row');
  const worse = { '2026-10-08': { back: { pain: 4, leg: 'worse' } }, '2026-10-09': { back: { pain: 5, leg: 'worse' } } };
  assert.match(T.backCheck(worse, tp, '2026-10-09').doctor, /worse/);
  assert.equal(T.backCheck(worse, tp, '2026-10-09').light, 'red');
  assert.equal(T.backCheck({ '2026-10-09': { back: { pain: 1, leg: 'same' } } }, tp, '2026-10-09').light, 'amber', 'leg still bothering → hold');
  assert.match(T.backCheck({}, { flare: { since: '2026-09-20' } }, '2026-10-09').doctor, /two weeks/i);
});
