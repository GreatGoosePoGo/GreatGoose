import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  FAST_PRESETS,
  chargedContourLevel,
  referenceExchangeRate,
  roundTier,
  moveVariants,
  groupTiers,
  anchoredView,
  fitColorRange,
  tierScore,
  moveGradient,
  screenGradient,
  contourAt,
  cycleDps,
  explorerCatalog,
  moveStats,
  rankMoves,
} from '../../build/move_explorer.js';
const catalog = explorerCatalog(JSON.parse(readFileSync('simulator/calculator_data.json')));
const moves = catalog.moves.map((m) => moveStats(m, 1));
const get = (name) => moves.find((m) => m.name === name);

test('deduplicates moves and retains exclusive and level-specific moves', () => {
  assert.equal(moves.length, new Set(moves.map((m) => m.id)).size);
  assert.ok(get('Dragon Ascent'));
  assert.ok(get('Water Gun').users.length > 1);
  assert.equal(get('Transform'), undefined);
  assert.equal(get('Struggle'), undefined);
  assert.equal(get('Splash').dps, 0);
  assert.equal(
    moveStats(
      catalog.moves.find((m) => m.id === 'FELL_STINGER_PLUS'),
      4,
    ).power,
    182,
  );
  assert.equal(
    moveStats(
      catalog.moves.find((m) => m.id === 'FELL_STINGER_PLUS'),
      4,
    ).name,
    'Fell Stinger+ Lv.4',
  );
});
test('continuous DPS equals total power divided by continuous cycle time for every pair', () => {
  for (const f of moves.filter((m) => m.fast))
    for (const c of moves.filter((m) => !m.fast)) {
      const n = c.energy / f.energy;
      const actual = cycleDps(f.dps, f.rate, c.dps, c.rate);
      assert.ok(Math.abs(actual - (n * f.power + c.power) / (n * f.time + c.time)) < 1e-9);
    }
});
test('reference move changes ranking and preserves fixed tiers and ties', () => {
  const fast = ['Waterfall', 'Water Gun', 'Bubble'].map(get);
  const paired = (name) => rankMoves(fast, get(name).dps, get(name).rate);
  assert.equal(paired('Aqua Tail')[0].name, 'Waterfall');
  assert.equal(paired('Hydro Pump')[0].name, 'Bubble');
  const rows = paired('Hydro Cannon');
  assert.deepEqual(
    rows.map((m) => m.rank),
    [1, 2, 2],
  );
  assert.deepEqual(
    rows.slice(1).map((m) => m.cycle),
    [20, 20],
  );
  assert.deepEqual(
    rows.slice(1).map((m) => m.tier),
    [-2, -2],
  );
  assert.deepEqual(
    rows.filter((m) => m.frontier).map((m) => m.name),
    ['Bubble', 'Waterfall'],
  );
  assert.equal(rankMoves([get('Hydro Cannon')], 10, 10)[0].cycle, 20);
});
test('tier steps use the same half second conversion for all charge costs', () => {
  for (const e of [33, 50, 100]) {
    const m = { ...get('Hydro Cannon'), energy: e };
    assert.equal(moveStats(m, 1).tier, moveStats({ ...m, time: m.time + 0.5, power: m.power + 10 }, 1).tier);
  }
});

test('Shadow Ball balances the default fast move at tier zero and 20 DPS', () => {
  const s = get('Shadow Ball');
  assert.equal(get('Brutal Swing').score, -0.5);
  // A 3.3-second animation does not fall on the half-second grid.
  const dive = moveStats({ ...get('Brutal Swing'), power: 70, time: 3.3 }, 1);
  assert.equal(dive.score, -6.8);
  assert.equal(dive.tier, -7);
  assert.deepEqual([s.power, s.time, s.energy, s.tier], [100, 3, 50, 0]);
  const { standard: f, average: avg } = FAST_PRESETS;
  assert.deepEqual([f.dps, f.rate, avg.dps, avg.rate], [12, 10, 10.5, 11]);
  assert.equal(tierScore(true, f.rate, f.dps), 0);
  assert.ok(Math.abs(cycleDps(f.dps, f.rate, s.dps, s.rate) - 20) < 1e-10);
  assert.ok(Math.abs(cycleDps(avg.dps, avg.rate, s.dps, s.rate) - 20) > 0.1);
});
test('both families of contours pass through every plotted move and gradients match finite differences', () => {
  for (const m of moves)
    for (const mode of ['tier', 'cycle']) {
      const [x, y] = m.fast ? [m.rate, m.dps] : [m.dps, m.rate];
      const [a, b] = m.fast ? [get('Shadow Ball').dps, 2] : [10.5, 11];
      const f = (h, v) =>
        mode === 'tier'
          ? tierScore(m.fast, h, v, undefined, m.energy)
          : m.fast
            ? cycleDps(v, h, a, b)
            : cycleDps(a, b, h, v);
      const score = f(x, y);
      const k = !m.fast && mode === 'tier' ? chargedContourLevel(score, m.energy, 0) : score;
      assert.ok(Math.abs(contourAt(mode, m.fast, k, m.fast ? x : y, a, b) - (m.fast ? y : x)) < 1e-7, m.name);
      const [gx, gy] = moveGradient(mode, m.fast, x, y, a, b, undefined, m.energy),
        e = 1e-5;
      assert.ok(Math.abs(gx - (f(x + e, y) - f(x - e, y)) / (2 * e)) < 1e-6, m.name);
      assert.ok(Math.abs(gy - (f(x, y + e) - f(x, y - e)) / (2 * e)) < 1e-6, m.name);
    }
});

test('gradient arrows are perpendicular to displayed contours and point uphill', () => {
  for (const fast of [true, false]) {
    const [a, b] = fast ? [get('Shadow Ball').dps, 2] : [12, 10];
    for (const mode of ['cycle', 'tier']) {
      for (const m of moves.filter((m) => m.fast === fast)) {
        const [x, y] = fast ? [m.rate, m.dps] : [m.dps, m.rate];
        const field = (h, v) =>
          mode === 'tier' ? tierScore(fast, h, v) : fast ? cycleDps(v, h, a, b) : cycleDps(a, b, h, v);
        const k = field(x, y);
        const t = fast ? x : y;
        const delta = 1e-6;
        const slope =
          (contourAt(mode, fast, k, t + delta, a, b) - contourAt(mode, fast, k, t - delta, a, b)) /
          (2 * delta);
        for (const [width, height, zoom] of [
          [770, 330, 1],
          [260, 290, 1],
          [600, 420, 4],
        ]) {
          const sx = (width * zoom) / (fast ? 18 : 150);
          const sy = (height * zoom) / (fast ? 16.6 : 4.4);
          const [gx, gy] = screenGradient(moveGradient(mode, fast, x, y, a, b), sx, sy);
          const tx = sx * (fast ? 1 : slope);
          const ty = -sy * (fast ? slope : 1);
          const cosine = (gx * tx + gy * ty) / (Math.hypot(gx, gy) * Math.hypot(tx, ty));
          assert.ok(Math.abs(cosine) < 1e-6, m.name + ' ' + mode + ' cosine ' + cosine);
          assert.ok(field(x + gx / sx, y - gy / sy) > k, m.name + ' points uphill');
        }
      }
    }
  }
});

test('one bar costs 10 grading power, never 10 battle power, before rounding', () => {
  for (const m of moves) {
    const penalty = !m.fast && m.energy === 100 ? 10 : 0;
    const casts = { 33: 3, 50: 2, 100: 1 }[m.energy];
    const expected = m.fast
      ? 10 * ((m.power - 20 * m.time) / m.energy + 0.8)
      : (casts * (m.power - 20 * m.time) - penalty - 80) / 10;
    assert.ok(Math.abs(m.score - expected) < 1e-9, m.name);
    assert.equal(m.tier, roundTier(expected));
    assert.equal(m.dps, m.power / m.time);
    if (!m.fast) {
      assert.equal(m.rate, m.power / m.energy);
      assert.ok(
        Math.abs(
          contourAt('tier', false, chargedContourLevel(m.score, m.energy, m.penalty), m.rate, 12, 10) - m.dps,
        ) < 1e-7,
        m.name,
      );
    }
  }
  assert.deepEqual([1.25, -1.25, 1.24, -1.24, 0.1].map(roundTier), [1.5, -1.5, 1, -1, 0]);
});
test('all Mega levels have distinct keys and appear exactly once in the half-tier table', () => {
  const list = catalog.moves.flatMap((m) => moveVariants(m, -1));
  assert.equal(new Set(list.map((m) => m.id)).size, list.length);
  const rows = groupTiers(list).flatMap((g) => g.rows);
  assert.equal(rows.length, list.length);
  assert.equal(new Set(rows).size, list.length);
  assert.deepEqual(
    list.filter((m) => m.id.startsWith('FELL_STINGER_PLUS')).map((m) => m.power),
    [140, 154, 168, 182],
  );
  assert.ok(rows.every((m) => Number.isInteger(m.tier * 2)));
});
test('pinch stays anchored, pans and safely returns to the full extent', () => {
  const anchor = [0.3, 0.65];
  const v = anchoredView(1, [0.5, 0.5], anchor, anchor, 3);
  for (let i = 0; i < 2; i++)
    assert.ok(Math.abs(v.center[i] + (anchor[i] - 0.5) / v.zoom - anchor[i]) < 1e-9);
  const pan = anchoredView(3, v.center, anchor, [0.33, 0.62], 1);
  assert.ok(pan.center[0] < v.center[0] && pan.center[1] > v.center[1]);
  const deep = anchoredView(3, pan.center, [0, 0], [1, 1], 500);
  assert.equal(deep.zoom, 16);
  assert.deepEqual(anchoredView(16, deep.center, anchor, anchor, 0.00001), { zoom: 1, center: [0.5, 0.5] });
});
test('scale fitting handles constant fields, singularities and returning to 1x', () => {
  for (const tiers of [false, true]) {
    const fixed = { low: 10, high: 35 };
    const samples = [-Infinity, NaN, 1e30, ...Array(100).fill(19.72)];
    const at = (z) => fitColorRange(10, 35, z, tiers, samples);
    assert.deepEqual(at(1), fixed);
    const deep = at(16);
    assert.ok(deep.high - deep.low >= (tiers ? 4 : 3) - 1e-9);
    assert.ok(deep.high < 24 && deep.low > 15);
    assert.ok(at(1.5).high > deep.high && at(1.5).low < deep.low);
    assert.deepEqual(fitColorRange(10, 35, 16, tiers, [NaN]), fixed);
  }
});

test('follow uses the marginal exchange rate at 12/10 and exactly matches the reference DPS along tier zero', () => {
  for (const m of moves.filter((m) => !m.fast)) {
    const r = referenceExchangeRate(m.dps, m.rate);
    const base = cycleDps(12, 10, m.dps, m.rate);
    const [eps, dps] = moveGradient('cycle', true, 10, 12, m.dps, m.rate);
    assert.ok(Math.abs(r - eps / dps) < 1e-10, m.name);
    for (const h of [6, 10, 14, 20]) {
      const v = contourAt('tier', true, 0, h, m.dps, m.rate, r);
      assert.ok(Math.abs(cycleDps(v, h, m.dps, m.rate) - base) < 1e-10, m.name);
    }
  }
  assert.ok(Math.abs(referenceExchangeRate(45, 1.8) - 33 / 35) < 1e-10);
});

test('custom exchange rates change fast tiers while preserving ranks, cycle DPS and one-bar grading', () => {
  const fast = get('Force Palm'),
    charged = get('Gigaton Hammer');
  const rates = [0, 0.8, 1, 1.15];
  const rows = rates.map((r) => rankMoves([fast, charged], 12, 10, r));
  assert.deepEqual(
    rows.map((list) => list.find((m) => m.fast).tier),
    [-1.5, 2, 2.5, 3],
  );
  for (const list of rows) {
    assert.deepEqual(
      list.find((m) => !m.fast),
      rows[0].find((m) => !m.fast),
    );
    assert.deepEqual(
      list.map(({ cycle, rank }) => [cycle, rank]),
      rows[0].map(({ cycle, rank }) => [cycle, rank]),
    );
  }
  assert.equal(fast.tier, 2);
});

test('fast tier contours and gradients use the active rate, including zero and weak partners', () => {
  for (const r of [-0.3, 0, 0.8, 1.14, 2.03, 20]) {
    assert.equal(tierScore(true, 10, 12, r), 0);
    for (const m of moves.filter((m) => m.fast)) {
      const x = m.rate,
        y = m.dps,
        f = (h, v) => tierScore(true, h, v, r);
      const score = f(x, y);
      const k = !m.fast && mode === 'tier' ? chargedContourLevel(score, m.energy, 0) : score;
      assert.ok(Math.abs(contourAt('tier', true, k, x, 45, 1.8, r) - y) < 1e-9);
      const [gx, gy] = moveGradient('tier', true, x, y, 45, 1.8, r);
      const e = 1e-5;
      assert.ok(Math.abs(gx - (f(x + e, y) - f(x - e, y)) / (2 * e)) < 1e-6);
      assert.ok(Math.abs(gy - (f(x, y + e) - f(x, y - e)) / (2 * e)) < 1e-6);
    }
  }
});
