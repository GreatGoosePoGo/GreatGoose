import type { CalculatorEntry, CalculatorMove } from './types.js';

export type ExplorerMove = {
  id: string;
  name: string;
  type: string;
  fast: boolean;
  power: number;
  energy: number;
  time: number;
  plus?: number[];
  users: number[];
  availableFrom?: Record<number, string>;
};

export function explorerCatalog(entries: CalculatorEntry[]) {
  const moves = new Map<string, ExplorerMove>();
  const forms: { name: string; released: boolean; availableFrom?: string }[] = [];
  for (const entry of entries) {
    if (
      ['RAIKOU_S', 'ENTEI_S', 'SUICUNE_S', 'LUGIA_S', 'HO_OH_S', 'LATIAS_S', 'LATIOS_S'].includes(
        entry.form_id,
      )
    )
      continue;
    const index = forms.push({
      name: entry.name, released: entry.released, availableFrom: entry.available_from,
    }) - 1;
    function add(move: CalculatorMove, fast: boolean) {
      // Transform and Struggle have no ordinary energy cycle.
      if ((fast ? move.energy <= 0 : move.energy >= 0) || move.duration_ms <= 0) return;
      if (!moves.has(move.id))
        moves.set(move.id, {
          id: move.id,
          name: move.name,
          type: move.type,
          fast,
          power: move.power,
          energy: Math.abs(move.energy),
          time: move.duration_ms / 1000,
          plus: move.plus_powers,
          users: [],
        });
      const catalogMove = moves.get(move.id)!;
      if (catalogMove.users.at(-1) === index) return;
      catalogMove.users.push(index);
      if (move.available_from) (catalogMove.availableFrom ??= {})[index] = move.available_from;
    }
    for (const m of [...entry.fast_moves, ...(entry.exclusive_fast_moves ?? [])]) add(m, true);
    for (const m of [
      ...entry.charged_moves,
      ...(entry.exclusive_charged_moves ?? []),
      ...(entry.mega_charged_moves ?? []),
    ])
      add(m, false);
  }
  return { forms, moves: [...moves.values()] };
}

export function cycleDps(x: number, y: number, u: number, v: number) {
  return (u * (x + y * v)) / (u + y * v);
}

// Shadow Ball is 100 power in 3 s for 50 energy. The default fast move
// sacrifices exactly the same 0.8 power per energy at the 20 DPS benchmark.
export const FAST_PRESETS = {
  standard: { name: 'Default fast move', dps: 12, rate: 10 },
  average: { name: 'Average fast move', dps: 10.5, rate: 11 },
};
export const BASE_DPS = 20;
export const baseRate = (BASE_DPS - FAST_PRESETS.standard.dps) / FAST_PRESETS.standard.rate;

// At the default fast move, this is (∂D/∂EPS) / (∂D/∂DPS).
// Use the charged move's actual stats, including for one-bar moves.
export function referenceExchangeRate(u: number, v: number) {
  const { dps, rate } = FAST_PRESETS.standard;
  return (v * (u - dps)) / (u + rate * v);
}

const SHADOW_BALL_ADJUSTED_POWER = 2 * (100 - BASE_DPS * 3);

export function chargedCastCount(energy: number) {
  return Math.round(100 / energy);
}

export function chargedTierPowerFactor(energy: number) {
  return (energy * chargedCastCount(energy)) / 10;
}

// Convert a charged tier to the equivalent level on the 50-energy contour.
export function chargedContourLevel(tier: number, energy: number, penalty: number) {
  const baseline = SHADOW_BALL_ADJUSTED_POWER / 10;
  return (tier + penalty + baseline) * (10 / chargedTierPowerFactor(energy)) - baseline;
}

// Horizontal and vertical axes are (EPS,DPS) or (DPS,DPE) respectively.
// Keep the tier field continuous so a contour passes through its actual move.
export function tierScore(fast: boolean, h: number, v: number, exchange = baseRate, energy = 50) {
  if (!fast) return chargedTierPowerFactor(energy) * v * (1 - BASE_DPS / h) - SHADOW_BALL_ADJUSTED_POWER / 10;
  const { dps, rate } = FAST_PRESETS.standard;
  return (10 * (v - dps + exchange * (h - rate))) / h;
}

export type Surface = 'cycle' | 'tier';
export function moveGradient(
  mode: Surface,
  fast: boolean,
  h: number,
  v: number,
  a: number,
  b: number,
  exchange = baseRate,
  energy = 50,
) {
  if (mode === 'tier')
    return fast
      ? [(10 * (FAST_PRESETS.standard.dps + exchange * FAST_PRESETS.standard.rate - v)) / (h * h), 10 / h]
      : [
          (chargedTierPowerFactor(energy) * BASE_DPS * v) / (h * h),
          chargedTierPowerFactor(energy) * (1 - BASE_DPS / h),
        ];
  const den = fast ? a + h * b : h + b * v;
  return fast
    ? [(a * b * (a - v)) / (den * den), a / den]
    : [(b * v * (a + b * v)) / (den * den), (h * b * (h - a)) / (den * den)];
}

// Apply the chain rule to the scalar field expressed in SVG coordinates.
// One pixel spans 1/scale stat units, and SVG y increases downward.
export function screenGradient(g: readonly number[], pixelsPerX: number, pixelsPerY: number) {
  return [g[0] / pixelsPerX, -g[1] / pixelsPerY];
}

// Fast contours use EPS as the independent variable. Charged contours
// use DPE. Return NaN outside the positive DPS branch of a hyperbola.
export function contourAt(
  mode: Surface,
  fast: boolean,
  k: number,
  t: number,
  a: number,
  b: number,
  exchange = baseRate,
) {
  if (fast) {
    if (mode === 'cycle') return k - t * b * (1 - k / a);
    const { dps, rate } = FAST_PRESETS.standard;
    return dps + exchange * (rate - t) + (t * k) / 10;
  }
  const pole = mode === 'tier' ? k / 10 + baseRate : (k - a) / b;
  const limit = mode === 'tier' ? BASE_DPS : k;
  if (Math.abs(pole) < 1e-12) return limit;
  return t > pole ? (limit * t) / (t - pole) : NaN;
}

export function roundTier(score: number) {
  return (Math.sign(score) * Math.round(Math.abs(score) * 2 + 1e-10)) / 2 || 0;
}
export function moveStats(move: ExplorerMove, level: number) {
  const { time, energy, fast, plus } = move;
  const power = plus ? plus[level - 1] : move.power;
  const name = plus ? move.name.replace(/\++$/, '') + '+ Lv.' + level : move.name;
  const dps = power / time,
    rate = fast ? energy / time : power / energy;
  // The one-bar adjustment affects only grading, never actual power or DPS.
  const penalty = !fast && energy === 100 ? 1 : 0;
  const score = fast
    ? tierScore(true, rate, dps)
    : ((power - BASE_DPS * time) * chargedCastCount(energy) - SHADOW_BALL_ADJUSTED_POWER) / 10 - penalty;
  return {
    ...move,
    name,
    power,
    dps,
    rate,
    score,
    tier: roundTier(score),
    penalty,
    megaLevel: plus ? level : 0,
  };
}

export function moveVariants(move: ExplorerMove, selection: number) {
  if (!move.plus) return [moveStats(move, 1)];
  if (!selection) return [];
  const levels = selection === -1 ? move.plus.map((_, i) => i + 1) : [selection];
  return levels.map((level) => ({ ...moveStats(move, level), id: move.id + '-L' + level }));
}

export function groupTiers<T extends { tier: number; name: string }>(moves: T[]) {
  const groups = new Map<number, T[]>();
  for (const m of moves) {
    if (!groups.has(m.tier)) groups.set(m.tier, []);
    groups.get(m.tier)!.push(m);
  }
  return [...groups]
    .sort(([a], [b]) => b - a)
    .map(([tier, rows]) => ({
      tier,
      rows: rows.sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true })),
    }));
}

export function rankMoves<T extends { name: string; dps: number; rate: number; fast: boolean }>(
  moves: T[],
  partnerDps: number,
  partnerRate: number,
  exchange = baseRate,
) {
  const rows = moves.map((m) => {
    const cycle = m.fast
      ? cycleDps(m.dps, m.rate, partnerDps, partnerRate)
      : cycleDps(partnerDps, partnerRate, m.dps, m.rate);
    const row = { ...m, cycle, rank: 0, frontier: false };
    if (!m.fast) return row;
    const score = tierScore(true, m.rate, m.dps, exchange);
    return { ...row, score, tier: roundTier(score) };
  });
  rows.sort((a, b) => b.cycle - a.cycle || a.name.localeCompare(b.name));
  rows.forEach((m, i) => {
    m.rank = i && Math.abs(rows[i - 1].cycle - m.cycle) < 1e-9 ? rows[i - 1].rank : i + 1;
    m.frontier = !rows.some((n) => n.dps >= m.dps && n.rate >= m.rate && (n.dps > m.dps || n.rate > m.rate));
  });
  return rows;
}

// View coordinates are fractions of the full plot, increasing right and up.
export const MAX_ZOOM = 16;
export function anchoredView(
  oldZoom: number,
  oldCenter: number[],
  start: number[],
  end: number[],
  factor: number,
) {
  const zoom = Math.min(
    MAX_ZOOM,
    Math.max(1, oldZoom * (Number.isFinite(factor) && factor > 0 ? factor : 1)),
  );
  const edge = 0.5 / zoom;
  const center = oldCenter.map((c, i) =>
    Math.max(edge, Math.min(1 - edge, c + (start[i] - 0.5) / oldZoom - (end[i] - 0.5) / zoom)),
  );
  return { zoom, center };
}

// Ignore the most extreme 5% on each end (especially near zero charged DPS).
// The fixed range always wins at 1x. A minimum span limits colour amplification.
export function fitColorRange(low: number, high: number, zoom: number, tiers: boolean, samples: number[]) {
  const fixed = { low, high };
  if (!(zoom > 1)) return fixed;
  const sorted = samples.filter(Number.isFinite).sort((a, b) => a - b);
  if (!sorted.length) return fixed;
  const trim = Math.floor(sorted.length * 0.05);
  const lower = sorted[trim],
    upper = sorted[sorted.length - 1 - trim];
  const minSpan = tiers ? 4 : 3;
  const span = Math.max(minSpan, 1.25 * (upper - lower));
  const midpoint = (upper + lower) / 2;
  if (!Number.isFinite(midpoint + span)) return fixed;
  const t = Math.min(1, Math.log2(zoom) / 3);
  const weight = t * t * (3 - 2 * t);
  const lo = low + weight * (midpoint - span / 2 - low),
    hi = high + weight * (midpoint + span / 2 - high);
  if (!(hi > lo) || !Number.isFinite(hi - lo)) return fixed;
  return { low: Math.floor(lo * 10) / 10, high: Math.ceil(hi * 10) / 10 };
}
