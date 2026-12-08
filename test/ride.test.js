// indoor-trainer math and Bluetooth codecs — `npm test`
const test = require('node:test');
const assert = require('node:assert/strict');
const R = require('../public/js/ride-core.js');

const fill = (n, v) => Array.from({ length: n }, () => v);

test('power zones follow Coggan boundaries', () => {
  assert.equal(R.zoneW(130, 200).z, 2);   // 65 %
  assert.equal(R.zoneW(110, 200).z, 2);   // 55 % is the bottom of Z2
  assert.equal(R.zoneW(230, 200).z, 5);   // 115 %
  assert.equal(R.zoneW(0, 200).z, 1);
  assert.equal(R.zoneW(400, 200).z, 7);
});

test('Zone 2 level moves the steady power across the zone; length is the chosen minutes', () => {
  assert.equal(R.z2Pct(1), 0.6);
  assert.equal(R.z2Pct(10), 0.72);
  const w = R.z2Workout(4, 60, 250);
  assert.equal(R.totalSec(w), 3600);
  const main = w.steps.find((s) => s.part === 'main');
  assert.equal(R.stepTarget(main, 100, w.ref, 1), Math.round(R.z2Pct(4) * 250));
  // every Zone 2 level stays inside Zone 2
  for (let l = 1; l <= 10; l += 0.5) { const z = R.zoneOf(R.z2Pct(l)).z; assert.equal(z, 2, `level ${l}`); }
});

test('Zone 5 ladder: work time and power only go up, and every rep is in Zone 5', () => {
  let prevWork = 0, prevPct = 0;
  R.Z5.forEach(([reps, work, pct], i) => {
    const total = reps * work;
    assert.ok(total >= prevWork && pct >= prevPct, `level ${i + 1} is easier than level ${i}`);
    assert.ok(total > prevWork || pct > prevPct, `level ${i + 1} is the same as level ${i}`);
    assert.equal(R.zoneOf(pct).z, 5);
    prevWork = total; prevPct = pct;
  });
  const w = R.z5Workout(5, 250);
  assert.equal(w.steps.filter((s) => s.part === 'work').length, 4);
  assert.equal(w.steps.filter((s) => s.part === 'rest').length, 3);   // no rest after the last rep
  assert.equal(R.z5Workout(5.5, 250).reps, 4);   // half levels ride the workout below
});

test('Tempo ladder: time in zone and power only go up, every rep is Zone 3, 5 min easy between', () => {
  let prevWork = 0, prevPct = 0;
  R.TEMPO.forEach(([reps, work, pct], i) => {
    const total = reps * work;
    assert.ok(total >= prevWork && pct >= prevPct, `level ${i + 1} is easier than level ${i}`);
    assert.ok(total > prevWork || pct > prevPct, `level ${i + 1} is the same as level ${i}`);
    assert.equal(R.zoneOf(pct).z, 3);
    prevWork = total; prevPct = pct;
  });
  const w = R.build('tempo', { lvl: 2, ftp: 250 });
  assert.equal(w.kind, 'tempo');
  assert.deepEqual([w.reps, w.work, w.rest], [2, 720, 300]);   // level 2 = the plan's 2 × 12 min
  const work = w.steps.filter((s) => s.part === 'work');
  assert.equal(work.length, 2);
  assert.equal(R.stepTarget(work[0], 10, w.ref, 1), 200);   // 80 % of 250
  w.steps.filter((s) => s.part === 'rest').forEach((s) => assert.equal(R.zoneOf(s.lo).z, 2));
  assert.equal(R.totalSec(w) / 60, 47);
  assert.equal(R.keySteps(w).length, 2);   // completion counts the tempo reps
  assert.equal(R.tempoWorkout(9.5, 250).work, 1500);   // half levels ride the workout below
});

test('ramp test: +6 % of the estimate per minute from 50 %, warm-up ramps', () => {
  const w = R.rampWorkout(200);
  const ramps = w.steps.filter((s) => s.part === 'ramp');
  assert.equal(R.stepTarget(ramps[0], 0, w.ref, 1.1), 100);   // bias never touches a test
  assert.equal(R.stepTarget(ramps[1], 30, w.ref, 1), 112);
  assert.equal(R.stepTarget(w.steps[0], 150, w.ref, 1), Math.round(0.425 * 200));   // half-way up the warm-up
  // a rider whose best minute is 320 W gets FTP 240
  const ridden = fill(300, 150).concat(fill(60, 320), fill(20, 200));
  assert.deepEqual(R.rampResult(ridden), { map: 320, ftp: 240 });
});

test('summary: NP of a steady ride equals its power, 1 h at FTP = 100 TSS', () => {
  const s = R.summarize({ w: fill(3600, 250), cad: fill(3600, 90), hr: fill(3600, 150) }, 250);
  assert.equal(s.np, 250);
  assert.equal(s.if, 1);
  assert.equal(s.tss, 100);
  assert.equal(s.kj, 900);
  assert.equal(s.best.s1200, 250);
  assert.equal(s.avgCad, 90);
  // surges raise NP above the average
  const surge = [];
  for (let i = 0; i < 1800; i++) surge.push(Math.floor(i / 60) % 2 ? 350 : 150);
  const t = R.summarize({ w: surge }, 250);
  assert.equal(t.avgW, 250);
  assert.ok(t.np > 270, String(t.np));
  assert.equal(R.bestAvg([1, 2, 3], 5), null);
});

test('aerobic decoupling: steady HR = 0 %, drifting HR shows the drift, too short = null', () => {
  const w = fill(3000, 180);
  assert.equal(R.decoupling(w, fill(3000, 130), 0, 3000), 0);
  const drift = Array.from({ length: 3000 }, (_, i) => (i < 1500 ? 130 : 140));
  assert.ok(Math.abs(R.decoupling(w, drift, 0, 3000) - 7.1) < 0.1);
  assert.equal(R.decoupling(fill(600, 180), fill(600, 130), 0, 600), null);
  assert.equal(R.decoupling(w, fill(3000, 0), 0, 3000), null);   // no heart rate
});

test('intensity ±: 1 % steps, 70–130 %, flare only down; peak watts follow it, a test ignores it', () => {
  assert.equal(R.clampBias(1.01 + 0.01 + 0.01), 1.03);   // float steps land on whole percents
  assert.equal(R.clampBias(1.5), 1.3);
  assert.equal(R.clampBias(0.5), 0.7);
  assert.equal(R.clampBias(1.05, true), 1);   // a flare day can't go up
  assert.equal(R.clampBias(0.9, true), 0.9);
  assert.equal(R.clampBias(undefined), 1);
  const z5 = R.z5Workout(5, 200);
  assert.equal(R.peakW(z5, 1), Math.round(z5.pct * 200));
  assert.equal(R.peakW(z5, 1.1), Math.round(z5.pct * 200 * 1.1));
  const z2 = R.z2Workout(3, 60, 200);
  assert.equal(R.peakW(z2, 1.05), Math.round(R.z2Pct(3) * 200 * 1.05));
  const ramp = R.rampWorkout(200);
  assert.equal(R.peakW(ramp, 1.2), R.peakW(ramp, 1));   // the ramp itself never scales…
  assert.equal(R.stepTarget(ramp.steps[0], 300, ramp.ref, 1.5), 150);   // …its warm-up does (50 % × 1.5)
  assert.equal(R.clampBias(1.6, false, R.BIAS.test), 1.5);
  assert.equal(R.clampBias(1.45, true, R.BIAS.test), 1);
  // riding under 100 % holds the level; over it the rating decides as usual
  const lo = R.nextLevel('z5', 3, { rating: 1, completion: 1, bias: 0.95 });
  assert.equal(lo.lvl, 3);
  assert.match(lo.why, /95%/);
  assert.equal(R.nextLevel('z5', 3, { rating: 1, completion: 1, bias: 1.1 }).lvl, 4);
  assert.equal(R.nextLevel('z5', 3, { rating: 4, completion: 1, bias: 0.9 }).lvl, 2.5);   // a step down still happens
});

test('levels: rating moves the level, misses and drift hold it, clamps 1–10', () => {
  assert.equal(R.nextLevel('z5', 3, { rating: 1, completion: 1 }).lvl, 4);
  assert.equal(R.nextLevel('z5', 3, { rating: 2, completion: 1 }).lvl, 3.5);
  assert.equal(R.nextLevel('z5', 3, { rating: 2, completion: 0.8 }).lvl, 3);   // skipped a rep
  assert.equal(R.nextLevel('z5', 3, { rating: 5, completion: 0.5 }).lvl, 2);
  assert.equal(R.nextLevel('z2', 4, { rating: 1, completion: 1, dec: 7.2 }).lvl, 4);
  assert.equal(R.nextLevel('z2', 4, { rating: 1, completion: 1, dec: 3 }).lvl, 5);
  assert.equal(R.nextLevel('z2', 10, { rating: 1, completion: 1 }).lvl, 10);
  assert.equal(R.nextLevel('z2', 1, { rating: 5 }).lvl, 1);
  // a missed tempo rep holds the level, like a Zone 5 one
  assert.equal(R.nextLevel('tempo', 3, { rating: 1, completion: 1 }).lvl, 4);
  assert.equal(R.nextLevel('tempo', 3, { rating: 1, completion: 0.5 }).lvl, 3);
  assert.equal(R.nextLevel('tempo', 3, { rating: 4, completion: 1 }).lvl, 2.5);
  assert.deepEqual(R.levelsAfterFtp({ z2: 4, tempo: 3, z5: 3 }, 240, 255), { z2: 3.5, tempo: 2.5, z5: 2 });
  assert.deepEqual(R.levelsAfterFtp({ z2: 4, z5: 3 }, 240, 243), { z2: 4, tempo: 1, z5: 3 });   // older profiles: tempo starts at 1
  assert.equal(R.ftpHint({ s1200: 280 }, 250), 266);
  assert.equal(R.ftpHint({ s1200: 260 }, 250), null);
});

test('FTP goal: a front-loaded path from the base to the goal, checked against each test', () => {
  const g = { base: 200, ftp: 300, span: 3 * 365 };
  assert.equal(R.goalAt(g, 0), 200);
  assert.equal(R.goalAt(g, g.span), 300);
  assert.equal(R.goalAt(g, g.span + 400), 300);   // past the deadline the plan stays at the goal
  // front-loaded: about half the gap after the first year, about 5/6 after the second
  assert.ok(Math.abs(R.goalAt(g, 365) - 248) <= 2, String(R.goalAt(g, 365)));
  assert.ok(Math.abs(R.goalAt(g, 730) - 283) <= 2, String(R.goalAt(g, 730)));
  let prev = 0, prevStep = Infinity;
  for (let d = 0; d <= g.span; d += 42) {
    const w = R.goalAt(g, d);
    assert.ok(w >= prev, `day ${d} goes down`);
    if (d) { assert.ok(w - prev <= prevStep + 1, `day ${d} speeds up`); prevStep = w - prev; }
    prev = w;
  }
  assert.equal(R.goalCheck(g, 365, 249).state, 'on');      // within 2 % of the plan
  assert.equal(R.goalCheck(g, 365, 230).state, 'behind');
  assert.equal(R.goalCheck(g, 365, 230).diff, -18);
  assert.equal(R.goalCheck(g, 365, 270).state, 'ahead');
  assert.equal(R.goalCheck(g, 365, 305).state, 'done');
  assert.equal(R.goalCheck(g, 365, 250).share, 0.5);
  assert.equal(R.goalCheck(g, 0, null), null);
  // phases by thirds of the plan; each asks for at least as much riding as the one before
  assert.equal(R.goalPhase(g, 0).zh, 'Base phase');
  assert.equal(R.goalPhase(g, 400).zh, 'Build phase');
  assert.equal(R.goalPhase(g, 900).zh, 'Final phase');
  assert.equal(R.goalPhase(g, 5000).zh, 'Final phase');
  R.GOAL_PHASES.reduce((a, b) => { assert.ok(b.hours[0] >= a.hours[0] && b.tss[0] >= a.tss[0]); return b; });
});

test('compact samples round-trip', () => {
  const a = [0, 1, 63, 64, 250, 1234, 4095];
  assert.deepEqual(R.dec(R.enc(a)), a);
  assert.deepEqual(R.bucket([100, 200, 300, 400, 500, 600, 700], 5), [300, 650]);
  assert.equal(R.enc([5000])[0], R.enc([4095])[0]);   // clamped
});

test('FTMS Indoor Bike Data: speed, cadence and power by flags', () => {
  // flags 0x0044 = cadence + power present (bit0 clear → speed present)
  const b = [0x44, 0x00, 0xc4, 0x09, 0xb4, 0x00, 0xfa, 0x00];
  assert.deepEqual(R.parseIndoorBike(b), { speed: 25, cadence: 90, power: 250 });
  // + heart rate (bit 9) after power
  const h = [0x44, 0x02, 0xc4, 0x09, 0xb4, 0x00, 0xfa, 0x00, 0x8c];
  assert.equal(R.parseIndoorBike(h).hr, 140);
  // "more data" set → no speed field
  assert.deepEqual(R.parseIndoorBike([0x41, 0x00, 0x2c, 0x01]), { power: 300 });
});

test('Cycling Power: power, crank cadence across a counter wrap', () => {
  // flags 0x0020 = crank data; power 205 W; revs 65535 @ t 1000
  const a = R.parseCyclingPower([0x20, 0x00, 0xcd, 0x00, 0xff, 0xff, 0xe8, 0x03]);
  assert.equal(a.power, 205);
  // one revolution later, 0.666 s later (90 rpm), counter wrapped to 0
  const b = R.parseCyclingPower([0x20, 0x00, 0xcd, 0x00, 0x00, 0x00, 0x92, 0x06]);
  assert.equal(R.crankCadence(a, b), 90);
  assert.equal(R.crankCadence(b, b), null);   // repeated event = no new revolution
});

test('heart rate, FTMS / Wahoo commands', () => {
  assert.equal(R.parseHeartRate([0x00, 0x48]), 72);
  assert.equal(R.parseHeartRate([0x01, 0x2c, 0x01]), 300);
  assert.deepEqual(R.FTMS.setPower(250), [0x05, 0xfa, 0x00]);
  assert.deepEqual(R.FTMS.setPower(-5), [0x05, 0, 0]);
  assert.deepEqual(R.WAHOO.setErg(300), [0x42, 0x2c, 0x01]);
  assert.deepEqual(R.parseFtmsReply([0x80, 0x05, 0x01]), { op: 5, ok: true, code: 1 });
  assert.equal(R.parseFtmsReply([0x12]), null);
});
