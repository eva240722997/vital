// Mindfulness / Breathing session math — `npm test`
const test = require('node:test');
const assert = require('node:assert/strict');
const M = require('../public/js/mind-core.js');

// walk a plan second by second and collect each step as it starts
function steps(pl) {
  const out = [];
  let key = null;
  for (let t = 0; t < pl.total; t++) {
    const pos = M.at(pl, t);
    if (pos.key !== key) { key = pos.key; out.push(Object.assign({ t }, pos)); }
  }
  return out;
}

test('every practice is well-formed', () => {
  assert.ok(M.PRACTICES.length >= 3);
  M.PRACTICES.forEach((p) => {
    assert.ok(p.id && p.zh && p.sub && p.why, p.id);
    assert.equal([p.phases, p.parts, p.bell].filter(Boolean).length, 1, p.id + ' has exactly one pacing model');
    if (p.phases) {
      p.phases.forEach(([k, d]) => { assert.ok(M.PHASE_ZH[k], k); assert.ok(d > 0); });
      assert.equal(p.phases[0][0], 'in');
      assert.equal(p.phases[p.phases.length - 1][0] === 'in', false, p.id + ' must not end on an in-breath');
    }
    if (p.parts) p.parts.forEach((x) => assert.ok(x.zh && x.cue));
    else assert.ok(p.cues.length >= 3, p.id);
  });
  assert.equal(M.practice('nope').id, 'slow', 'an unknown id falls back to the default');
});

test('a paced session runs whole breaths and never falls short of the asked length', () => {
  const slow = M.plan('slow', 10);
  assert.equal(slow.cyc, 10);
  assert.equal(slow.cycles, 60);
  assert.equal(slow.total, 600);
  const b478 = M.plan('478', 10);   // 19 s per breath: 600 / 19 = 31.6 → 32 breaths
  assert.equal(b478.cycles, 32);
  assert.equal(b478.total, 608);
  M.PRACTICES.filter((p) => p.phases).forEach((p) => [3, 5, 10, 15, 20, 30].forEach((min) => {
    const pl = M.plan(p.id, min);
    assert.ok(pl.total >= min * 60 && pl.total < min * 60 + pl.cyc, `${p.id} ${min}`);
    assert.equal(pl.total % pl.cyc, 0);
  }));
});

test('slow breathing alternates 4 s in / 6 s out', () => {
  const s = steps(M.plan('slow', 3));
  assert.deepEqual(s.slice(0, 4).map((x) => [x.t, x.kind, x.dur]), [[0, 'in', 4], [4, 'out', 6], [10, 'in', 4], [14, 'out', 6]]);
  assert.equal(s.length, 36);
  assert.equal(s[s.length - 1].kind, 'out');
  assert.deepEqual([s[0].n, s[2].n, s[s.length - 1].n, s[0].of], [1, 2, 18, 18]);
});

test('box breathing: a hold keeps the lungs where the phase before left them', () => {
  const s = steps(M.plan('box', 3)).slice(0, 5);
  assert.deepEqual(s.map((x) => x.kind), ['in', 'hold', 'out', 'hold', 'in']);
  assert.deepEqual(s.map((x) => x.full), [true, true, false, false, true]);
  assert.deepEqual(s.map((x) => x.label), ['Breathe in', 'Hold', 'Breathe out', 'Hold', 'Breathe in']);
});

test('remain counts down inside a phase and the end of the session stays on the last step', () => {
  const pl = M.plan('478', 3);
  assert.equal(M.at(pl, 0).remain, 4);
  assert.equal(M.at(pl, 3.5).remain, 0.5);
  assert.deepEqual([M.at(pl, 4).kind, M.at(pl, 4).remain], ['hold', 7]);
  assert.deepEqual([M.at(pl, 11).kind, M.at(pl, 11).remain], ['out', 8]);
  const end = M.at(pl, pl.total), past = M.at(pl, pl.total + 500);
  assert.equal(end.kind, 'out');
  assert.equal(end.remain, 0);
  assert.equal(past.key, end.key, 'a late tick must not start a phantom breath');
  assert.equal(M.at(pl, -5).key, 0);
});

test('breath awareness rings every 2 minutes, but not right before the closing bells', () => {
  assert.deepEqual(steps(M.plan('focus', 10)).map((x) => x.t), [0, 120, 240, 360, 480]);
  assert.deepEqual(steps(M.plan('focus', 5)).map((x) => x.t), [0, 120, 240]);
  assert.deepEqual(steps(M.plan('focus', 3)).map((x) => x.t), [0, 120]);
  assert.deepEqual(steps(M.plan('focus', 4.4)).map((x) => x.t), [0, 120], 'a bell 24 s before the end is dropped');
  assert.deepEqual(steps(M.plan('focus', 1)).map((x) => x.t), [0]);
  assert.equal(M.at(M.plan('focus', 10), 150).remain, 450);
});

test('the body scan gives every body part an equal share, feet first', () => {
  const pl = M.plan('scan', 10);
  const s = steps(pl);
  assert.equal(s.length, pl.p.parts.length);
  s.forEach((x, i) => { assert.equal(x.t, i * 60); assert.equal(x.dur, 60); });
  assert.equal(s[0].label, 'Feet');
  assert.equal(s[s.length - 1].label, 'Whole body');
  assert.equal(M.cueAt(pl, 185), pl.p.parts[3].cue);
});

test('the on-screen cue rotates through the practice', () => {
  const pl = M.plan('slow', 10), cues = pl.p.cues;
  assert.equal(M.cueAt(pl, 0), cues[0]);
  assert.equal(M.cueAt(pl, M.CUE_SEC), cues[1]);
  assert.equal(M.cueAt(pl, M.CUE_SEC * cues.length + 1), cues[0]);
});

test('a finished session is credited and marks the day done once the goal is met', () => {
  const day0 = { done: false, minutes: 10, sessions: [] };
  const a = M.commit(day0, { t: '2026-10-11T07:00:00.000Z', p: 'slow', s: 240 }, 10);
  assert.deepEqual(a, { sessions: [{ t: '2026-10-11T07:00:00.000Z', p: 'slow', s: 240 }] });
  const day1 = Object.assign({}, day0, a);
  assert.equal(M.daySec({ mindfulness: day1 }), 240);
  const b = M.commit(day1, { t: '2026-10-11T21:00:00.000Z', p: 'scan', s: 600 }, 10);
  assert.equal(b.sessions.length, 2);
  assert.equal(b.done, true);
  assert.equal(b.minutes, 14);
  assert.equal(M.daySec({ mindfulness: Object.assign({}, day1, b) }), 840);
});

test('a checkpoint and the final time of one session are one entry, not two', () => {
  const t = '2026-10-11T07:00:00.000Z';
  let m = { done: false, minutes: 10, sessions: [] };
  m = Object.assign({}, m, M.commit(m, { t, p: 'box', s: 200 }, 10));
  m = Object.assign({}, m, M.commit(m, { t, p: 'box', s: 608 }, 10));
  assert.deepEqual(m.sessions, [{ t, p: 'box', s: 608 }]);
  assert.equal(m.done, true);
  assert.equal(m.minutes, 10);
});

test('a session under 30 seconds is not recorded', () => {
  const out = M.commit({ done: false, minutes: 10, sessions: [] }, { t: 'x', p: 'slow', s: 29 }, 10);
  assert.deepEqual(out, { sessions: [] });
  assert.equal(M.commit({ sessions: [] }, { t: 'x', p: 'slow', s: 30 }, 10).sessions.length, 1);
});

test('a short goal is credited as what was actually done, not the legacy 10 minutes', () => {
  const out = M.commit({ done: false, minutes: 10, sessions: [] }, { t: 'x', p: 'slow', s: 300 }, 5);
  assert.equal(out.done, true);
  assert.equal(out.minutes, 5);
  assert.equal(M.daySec({ mindfulness: Object.assign({ done: false, minutes: 10 }, out) }), 300);
});

test('days checked off before timed sessions existed still count as 10 minutes', () => {
  assert.equal(M.daySec({ mindfulness: { done: true, minutes: 10 } }), 600);
  assert.equal(M.daySec({ mindfulness: { done: false, minutes: 10 } }), 0);
  assert.equal(M.daySec({}), 0);
  assert.equal(M.daySec(null), 0);
});

test('manual check: stands for the goal, undoes cleanly, and keeps timed sessions', () => {
  const sessions = [{ t: 'a', p: 'slow', s: 180 }];
  const on = M.check({ done: false, minutes: 10, sessions }, true, 15);
  assert.deepEqual(on, { done: true, minutes: 15 });
  const day = Object.assign({ sessions }, on);
  assert.equal(M.daySec({ mindfulness: day }), 900);
  // a later timed session on a checked day never lowers the credit
  const more = M.commit(day, { t: 'b', p: 'slow', s: 120 }, 15);
  assert.equal(more.done, true);
  assert.equal(more.minutes, 15);
  assert.deepEqual(M.check(day, false, 15), { done: false });
  assert.equal(M.check({ done: true, minutes: 10, sessions: [{ t: 'a', p: 'slow', s: 600 }] }, false, 10), null, 'the timer already met the goal');
});

test('lowering the goal settles a day its sessions already cover; raising it un-does nothing', () => {
  const day = { done: false, minutes: 10, sessions: [{ t: 'a', p: 'slow', s: 380 }] };
  assert.equal(M.settle(day, 10), null);
  assert.deepEqual(M.settle(day, 5), { done: true, minutes: 6 });
  assert.equal(M.settle({ done: true, minutes: 10, sessions: [] }, 30), null);
  assert.equal(M.settle(undefined, 5), null);
});

test('the per-day session list is capped and malformed entries are ignored', () => {
  let m = { done: false, minutes: 10, sessions: [null, { t: 'bad' }, { t: 'neg', s: -5 }] };
  for (let i = 0; i < 30; i++) m = Object.assign({}, m, M.commit(m, { t: 't' + String(i).padStart(2, '0'), p: 'slow', s: 60 }, 10));
  assert.equal(m.sessions.length, M.MAX_SESSIONS);
  assert.equal(m.sessions[m.sessions.length - 1].t, 't29');
  assert.equal(M.guidedSec({ mindfulness: { sessions: 'nope' } }), 0);
});

test('contribution-graph level follows the daily goal', () => {
  assert.deepEqual([0, 60, 299, 300, 599, 600, 1199, 1200].map((s) => M.level(s, 10)), [0, 1, 1, 2, 2, 3, 3, 4]);
  assert.equal(M.level(300, 5), 3);
});
