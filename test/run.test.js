// GPS run math — `npm test`
const test = require('node:test');
const assert = require('node:assert/strict');
const R = require('../public/js/run-core.js');

// a straight run due north at `speed` m/s, one fix per second (1° lat ≈ 111,195 m)
function track(meters, speed, opts) {
  opts = opts || {};
  const pts = [];
  const n = Math.round(meters / speed);
  for (let i = 0; i <= n; i++) {
    const m = i * speed;
    pts.push([45 + m / 111195, 10, 50 + (opts.climb ? i * opts.climb : 0), opts.acc || 5, i * 1000, 0]);
  }
  return pts;
}

test('distance and 1 km splits for a steady 5:00 /km run', () => {
  const s = R.summarize(track(3000, 1000 / 300));
  assert.ok(Math.abs(s.km - 3) < 0.03, String(s.km));
  assert.equal(s.splits.length, 3);
  s.splits.forEach((x) => assert.ok(Math.abs(x - 300) <= 2, String(x)));
  assert.equal(R.fmtPace(s.splits[0]), '5:00');
});

test('standing still does not add distance (5 m jitter floor)', () => {
  const pts = [];
  for (let i = 0; i < 120; i++) pts.push([45 + (Math.random() - 0.5) * 2e-5, 10 + (Math.random() - 0.5) * 2e-5, 50, 6, i * 1000, 0]);
  assert.ok(R.clean(pts).meters < 10);
});

test('inaccurate fixes and GPS teleports are dropped', () => {
  const pts = track(1000, 3);
  pts.splice(100, 0, [45.1, 10, 50, 5, 100500, 0]);   // an 11 km jump in 0.5 s
  pts.forEach((p, i) => { if (i % 10 === 0) p[3] = 80; }); // every 10th fix is poor
  const { meters } = R.clean(pts);
  assert.ok(Math.abs(meters - 1000) < 30, String(meters));
});

test('pauses start a new segment: the gap counts neither as distance nor as time', () => {
  const a = track(1000, 3);
  const b = track(1000, 3).map((p) => [p[0] + 1000 / 111195, p[1], p[2], p[3], p[4] + 10 * 60 * 1000 + a[a.length - 1][4], 1]);
  const s = R.summarize(a.concat(b));
  assert.ok(Math.abs(s.km - 2) < 0.03, String(s.km));
  assert.ok(s.moving < 700, 'the 10-minute pause is not moving time: ' + s.moving);
});

test('elevation gain ignores small noise and counts real climbs', () => {
  assert.equal(R.elevGain(track(500, 3).map((p, i) => [p[0], p[1], 50 + (i % 2 ? 2 : -2), p[3], p[4], 0])), 0);
  const g = R.elevGain(track(1000, 3, { climb: 0.1 }));
  assert.ok(g >= 28 && g <= 34, String(g));
});

test('polyline round-trips to ~1 m and best efforts come from consecutive splits', () => {
  const pts = [[45.00001, 10.00002], [45.01234, 10.00124], [44.9, 9.9]];
  R.decode(R.encode(pts)).forEach((p, i) => { assert.ok(Math.abs(p[0] - pts[i][0]) < 1e-5); assert.ok(Math.abs(p[1] - pts[i][1]) < 1e-5); });
  assert.deepEqual(R.bestEfforts([330, 300, 310, 320, 305, 290]), { km1: 290, km5: 1525, km10: null });
});

test('route SVG draws one path with start / end markers', () => {
  const svg = R.routeSVG(R.decode(R.encode(track(800, 3).map((p) => [p[0], p[1]]))));
  assert.match(svg, /<path d="M/);
  assert.equal((svg.match(/<circle/g) || []).length, 2);
});

test('a ride at 36 km/h keeps its distance with the ride speed cap and reads in km/h', () => {
  const pts = track(5000, 10);   // 10 m/s
  assert.ok(R.summarize(pts).km < 0.5, 'the running cap (9 m/s) throws a fast ride away');
  const s = R.summarize(pts, { maxSpeed: 25 });
  assert.ok(Math.abs(s.km - 5) < 0.05, String(s.km));
  assert.equal(R.fmtSpeed(100), '36.0');   // 100 s per km
  assert.equal(R.fmtSpeed(null), '—');
});
