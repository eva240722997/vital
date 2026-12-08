// Rehab program counting — `npm test`
const test = require('node:test');
const assert = require('node:assert/strict');
const RX = require('../public/js/rx-core.js');

const WEEK = ['2025-06-02', '2025-06-03', '2025-06-04', '2025-06-05', '2025-06-06', '2025-06-07', '2025-06-08'];
const day = (ex) => ({ rx: { ex } });
const rowOf = (rows, id) => rows.find((r) => r.ex.id === id);

test('every move is well-formed and ids are unique', () => {
  const ids = RX.ALL.map((e) => e.id);
  assert.equal(new Set(ids).size, ids.length);
  RX.ALL.forEach((e) => {
    assert.ok(e.zh && e.en && e.short && e.dose && e.cue, e.id);
    assert.ok(e.per === 'day' || e.per === 'week', e.id);
    assert.ok(e.times >= 1 && e.sets >= 1 && e.work >= 5, e.id);
    if (e.alt) assert.equal(e.sets % e.alt.length, 0, e.id + ': sides get the same number of rounds');
  });
  assert.equal(RX.NOW.length, 8);
  assert.equal(RX.NEXT.length, 8);
  assert.deepEqual(RX.active(false), RX.NOW);
  assert.equal(RX.active(true).length, 16);
});

test('the doses match the prescription sheet', () => {
  const ex = (id) => RX.byId(id);
  assert.deepEqual([ex('rx_pressup').sets, ex('rx_pressup').per, ex('rx_pressup').times], [3, 'day', 2]);
  assert.deepEqual([ex('rx_psoas').sets, ex('rx_psoas').work, ex('rx_psoas').times], [4, 30, 2], '2 × 30 s each side, twice a day');
  assert.deepEqual([ex('rx_catcow').times, ex('rx_trot').times], [1, 1]);
  assert.deepEqual([ex('rx_bridge').sets, ex('rx_bridge').work, ex('rx_bridge').per, ex('rx_bridge').times], [3, 45, 'week', 5]);
  assert.equal(ex('rx_clam').sets, 6, '3 sets each side');
  assert.equal(ex('rx_alpha').sets, 2, 'one alphabet each side');
});

test('a session counts only once all its rounds are done', () => {
  const p = RX.byId('rx_pressup');
  assert.equal(RX.sessions(day({ rx_pressup: 2 }), p), 0);
  assert.equal(RX.sessions(day({ rx_pressup: 3 }), p), 1);
  assert.equal(RX.sessions(day({ rx_pressup: 7 }), p), 2);
  assert.equal(RX.sessions(undefined, p), 0);
  assert.equal(RX.sessions({}, p), 0);
});

test('daily moves ask for their times; weekly moves once until the week is full', () => {
  const iso = '2025-06-05';
  const logs = { [iso]: day({ rx_pressup: 3, rx_catcow: 2, rx_bridge: 3 }) };
  const rows = RX.dayPlan(logs, iso, WEEK, false);
  assert.equal(rows.length, 8);
  assert.deepEqual(['n', 'target', 'done'].map((k) => rowOf(rows, 'rx_pressup')[k]), [1, 2, 1]);
  assert.deepEqual(['n', 'target', 'done'].map((k) => rowOf(rows, 'rx_catcow')[k]), [1, 1, 1]);
  assert.deepEqual(['target', 'done', 'week'].map((k) => rowOf(rows, 'rx_bridge')[k]), [1, 1, 1]);
  assert.deepEqual(RX.totals(rows), { done: 3, target: 2 + 2 + 1 + 1 + 4 });

  // five other days this week already have the bridge → optional today
  const full = {};
  WEEK.filter((d) => d !== iso).slice(0, 5).forEach((d) => { full[d] = day({ rx_bridge: 3 }); });
  const r2 = rowOf(RX.dayPlan(full, iso, WEEK, false), 'rx_bridge');
  assert.deepEqual([r2.target, r2.done, r2.week], [0, 0, 5]);
  // a session done today anyway still shows in the week count, but not past the target
  full[iso] = day({ rx_bridge: 3 });
  const r3 = rowOf(RX.dayPlan(full, iso, WEEK, false), 'rx_bridge');
  assert.deepEqual([r3.target, r3.done, r3.week], [0, 0, 6]);
});

test('the next stage joins the plan only when switched on', () => {
  const rows = RX.dayPlan({}, '2025-06-05', WEEK, true);
  assert.equal(rows.length, 16);
  assert.ok(rowOf(rows, 'rx_birddog'));
  assert.equal(rowOf(RX.dayPlan({}, '2025-06-05', WEEK, false), 'rx_birddog'), undefined);
});

test('logging by hand adds or takes back whole sessions and keeps the total in step', () => {
  const p = RX.byId('rx_pressup'), c = RX.byId('rx_clam');
  let log = day({ rx_pressup: 2 });
  let rx = RX.credit(log, p, 1);
  assert.deepEqual(rx, { sets: 3, ex: { rx_pressup: 3 } }, 'a partial session rounds up to one');
  log = { rx };
  rx = RX.credit(log, c, 1);
  assert.deepEqual(rx, { sets: 9, ex: { rx_pressup: 3, rx_clam: 6 } });
  rx = RX.credit({ rx }, p, -1);
  assert.deepEqual(rx, { sets: 6, ex: { rx_clam: 6 } }, 'back to zero drops the key');
  assert.deepEqual(RX.credit({}, p, -1), { sets: 0, ex: {} }, 'never below zero');
  assert.deepEqual(RX.credit(day({ rx_pressup: 5 }), p, -1), { sets: 0, ex: {} }, 'taking back clears a partial session too');
});

test('a timer round adds one to its move and to the total', () => {
  let rx = RX.addRound({}, 'rx_psoas');
  assert.deepEqual(rx, { sets: 1, ex: { rx_psoas: 1 } });
  rx = RX.addRound({ rx }, 'rx_psoas');
  rx = RX.addRound({ rx }, 'rx_bridge');
  assert.deepEqual(rx, { sets: 3, ex: { rx_psoas: 2, rx_bridge: 1 } });
});

test('contribution level follows the daily moves', () => {
  assert.equal(RX.level({}).level, 0);
  assert.equal(RX.level(day({ rx_bridge: 1 })).level, 1, 'any round at all shows');
  const all = day({ rx_pressup: 6, rx_psoas: 8, rx_catcow: 2, rx_trot: 4 });
  assert.equal(RX.level(all).level, 4);
  assert.equal(RX.level(all).label, 'Daily moves 6/6');
  assert.equal(RX.level(day({ rx_pressup: 3, rx_psoas: 4, rx_catcow: 2 })).level, 2, 'half the daily sessions');
  assert.equal(RX.level(day({ rx_pressup: 6, rx_psoas: 8 })).level, 3, 'two thirds');
});

test('the program starts the first day a round is logged', () => {
  assert.equal(RX.firstDay({}), null);
  assert.equal(RX.firstDay(undefined), null);
  assert.equal(RX.firstDay({ '2025-06-03': { rx: { sets: 0, ex: {} } }, '2025-06-04': {} }), null, 'empty days do not start it');
  const logs = { '2025-06-07': day({ rx_psoas: 1 }), '2025-06-05': day({ rx_bridge: 3 }), '2025-06-02': day({}), '2025-06-09': day({ rx_pressup: 3 }) };
  assert.equal(RX.firstDay(logs), '2025-06-05');
  assert.equal(RX.firstDay({ '2025-06-06': day({ rx_deadbug: 2 }) }), '2025-06-06', 'next-stage moves count too');
});

test('frequency reads in plain English', () => {
  assert.equal(RX.freqText(RX.byId('rx_pressup')), '2× a day');
  assert.equal(RX.freqText(RX.byId('rx_catcow')), '1× a day');
  assert.equal(RX.freqText(RX.byId('rx_bridge')), '5 days a week');
});
