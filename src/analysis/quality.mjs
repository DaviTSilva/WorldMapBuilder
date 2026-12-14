// Quality gate: the numbers that must not get worse from one change to the next.
//
//   measure(world)            validator errors/warnings, shape metrics, label collisions -> numbers
//   compare(baseline, now)    every number that moved the wrong way beyond its tolerance
//   acceptance(world)         the absolute criteria of the product review (SHAPE_LIMITS) for one world
//
// The baseline (tests/quality-baseline.json) is measured on the bundled examples and checked by
// `npm test`, so CI fails when a change makes the examples look less like places. Improving a number
// is always allowed; refresh the baseline with `npm run quality -- --write` to lock the gain in.
import { validateWorld } from './validate.mjs';
import { shapeReport } from './shape.mjs';
import { composeMap } from '../render/compose.mjs';

/** Direction and tolerance per measured number. Shape values are parsed from the metric's text. */
export const GATE = {
  errors: { better: 'lower', tolerance: 0 },
  warnings: { better: 'lower', tolerance: 0 },
  forcedLabels: { better: 'lower', tolerance: 1 },
  shapePassed: { better: 'higher', tolerance: 0 },
  islandCircularity: { better: 'lower', tolerance: 0.02 },
  coastAxisShare: { better: 'lower', tolerance: 1 }, // percentage points
  coastStraightRun: { better: 'lower', tolerance: 0.3 },
  riverSinuosity: { better: 'higher', tolerance: 0.02 },
  rectangularBiomes: { better: 'lower', tolerance: 0 },
  canopyCover: { better: 'higher', tolerance: 2 }, // percentage points
};

/** The gate's numbers for one world. Metrics with nothing to measure are left out. */
export function measure(world) {
  const report = validateWorld(world);
  const shape = shapeReport(world).metrics;
  const { stats } = composeMap(world, { artHref: null });
  const out = {
    errors: report.errors.length,
    warnings: report.warnings.length,
    forcedLabels: stats.forced,
    shapePassed: shape.filter(m => m.ok === true).length,
  };
  for (const m of shape) {
    const value = parseFloat(m.value);
    if (m.id in GATE && Number.isFinite(value)) out[m.id] = value;
  }
  return out;
}

/**
 * Every number of `current` that is worse than `baseline` by more than its tolerance.
 * @returns {{ key: string, before: number, after: number }[]}
 */
export function compare(baseline, current) {
  const worse = [];
  for (const [key, { better, tolerance }] of Object.entries(GATE)) {
    if (!(key in baseline)) continue;
    const before = baseline[key],
      after = current[key];
    if (after === undefined) {
      worse.push({ key, before, after: NaN }); // a measured criterion became unmeasurable
      continue;
    }
    const delta = better === 'lower' ? after - before : before - after;
    if (delta > tolerance + 1e-9) worse.push({ key, before, after });
  }
  return worse;
}

/** The product-review criteria for one world: which measurable ones fail. */
export function acceptance(world) {
  const { metrics } = shapeReport(world);
  return {
    metrics,
    failed: metrics.filter(m => m.ok === false),
    unmeasured: metrics.filter(m => m.ok === null),
  };
}
