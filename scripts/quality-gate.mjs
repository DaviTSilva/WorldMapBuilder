// Quality gate for the bundled examples, and the optional acceptance check for a private world.
//
//   npm run quality                    compare the examples with tests/quality-baseline.json
//   npm run quality -- --write         measure the examples and rewrite the baseline
//   npm run quality -- world.json ...  acceptance: the product-review criteria for other worlds
//                                      (also WMB_ACCEPTANCE_WORLD=path; never committed, may be private)
// Exit code 1 when anything regresses or an acceptance criterion fails.
import { readdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { measure, compare, acceptance } from '../src/analysis/quality.mjs';
import { formatShapeReport } from '../src/analysis/shape.mjs';

const ROOT = resolve(import.meta.dirname, '..');
const EXAMPLES = resolve(ROOT, 'examples');
const BASELINE = resolve(ROOT, 'tests', 'quality-baseline.json');
const args = process.argv.slice(2);
const read = file => JSON.parse(readFileSync(file, 'utf8'));

const worlds = [...args.filter(a => !a.startsWith('--')), process.env.WMB_ACCEPTANCE_WORLD].filter(
  Boolean,
);
let failed = false;

if (worlds.length) {
  for (const file of worlds) {
    const world = read(resolve(file));
    const result = acceptance(world);
    console.log(`\n## ${world.meta?.title ?? file}\n\n${formatShapeReport(result)}`);
    if (result.failed.length) failed = true;
  }
} else {
  const now = {};
  for (const name of readdirSync(EXAMPLES).sort()) {
    const file = resolve(EXAMPLES, name, 'world.json');
    if (existsSync(file)) now[name] = measure(read(file));
  }
  if (args.includes('--write')) {
    writeFileSync(BASELINE, JSON.stringify(now, null, 2) + '\n');
    console.log(`baseline written: ${BASELINE}`);
  } else {
    const baseline = read(BASELINE);
    for (const [name, current] of Object.entries(now)) {
      const worse = baseline[name] ? compare(baseline[name], current) : [];
      console.log(`${worse.length ? 'REGRESSED' : 'ok'}  ${name}`);
      for (const w of worse) console.log(`    ${w.key}: ${w.before} -> ${w.after}`);
      if (worse.length) failed = true;
    }
  }
}
process.exitCode = failed ? 1 : 0;
