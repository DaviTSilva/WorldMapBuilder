#!/usr/bin/env node
import { main } from './src/cli.mjs';
main(process.argv.slice(2)).catch(e => {
  console.error('\n\x1b[31mError:\x1b[0m ' + (e?.message || e));
  if (process.env.WMB_DEBUG) console.error(e.stack);
  process.exit(1);
});
