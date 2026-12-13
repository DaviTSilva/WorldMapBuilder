// Quality and speed report for every bundled example (no GPU, no network).
// Usage: npm run eval   ->  prints a Markdown table (used in docs/EVALUATION.md)
import { readdirSync, readFileSync, existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { validateWorld } from '../src/analysis/validate.mjs';
import { buildSketch } from '../src/render/sketch.mjs';
import { composeMap } from '../src/render/compose.mjs';
import { deriveBorders } from '../src/core/geometry.mjs';

const EXAMPLES = resolve(import.meta.dirname, '..', 'examples');
const scratch = mkdtempSync(resolve(tmpdir(), 'wmb-eval-'));

const timed = fn => {
  const start = performance.now();
  const value = fn();
  return [value, performance.now() - start];
};

const rows = [];
for (const name of readdirSync(EXAMPLES)) {
  const file = resolve(EXAMPLES, name, 'world.json');
  if (!existsSync(file)) continue;
  const world = JSON.parse(readFileSync(file, 'utf8'));
  const [report, validateMs] = timed(() => validateWorld(world));
  const [, sketchMs] = timed(() => buildSketch(world, resolve(scratch, name)));
  const [{ stats }, composeMs] = timed(() => composeMap(world, { artHref: null }));
  rows.push({
    name,
    aspect: world.meta.aspect,
    nations: world.nations.length,
    cities: world.cities.length,
    landmarks: world.landmarks?.length ?? 0,
    routes: world.routes?.length ?? 0,
    empty: report.stats.emptyLand,
    borders: deriveBorders(world.nations).length,
    errors: report.errors.length,
    warnings: report.warnings.length,
    labels: stats.placed,
    clean: `${(100 * (1 - stats.forced / stats.placed)).toFixed(0)} %`,
    overflow: stats.overflow.length,
    validateMs,
    sketchMs,
    composeMs,
  });
}

const ms = v => `${v.toFixed(0)} ms`;
console.log(
  '| Example | Aspect | Nations | Cities | Landmarks | Routes | Empty land | Derived borders | Errors | Warnings | Labels | Collision-free | Nation names wider than land | Validate | Sketch + hillshade | Compose |',
);
console.log('|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|');
for (const r of rows)
  console.log(
    `| ${r.name} | ${r.aspect} | ${r.nations} | ${r.cities} | ${r.landmarks} | ${r.routes} | ${r.empty} | ${r.borders} | ${r.errors} | ${r.warnings} | ${r.labels} | ${r.clean} | ${r.overflow} | ${ms(r.validateMs)} | ${ms(r.sketchMs)} | ${ms(r.composeMs)} |`,
  );
