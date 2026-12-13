// Art styles (styles/styles.json): prompts and sampler settings for the painter, plus the label colours
// the composer uses on top of that painting. Kept in data so new looks need no code.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ROOT } from '../core/config.mjs';

export const DEFAULT_STYLE = 'fantasy-parchment';

export function loadStyles() {
  return JSON.parse(readFileSync(resolve(ROOT, 'styles', 'styles.json'), 'utf8'));
}

export const styleIds = () => Object.keys(loadStyles().styles);

/**
 * The style to use: explicit id, else the one the analysis suggested for this story, else the default.
 * @returns {{ id: string, common: object } & Record<string, any>}
 */
export function resolveStyle(world, id) {
  const { styles, common } = loadStyles();
  const key = id || world.meta?.suggestedStyle;
  const found = key in styles ? key : DEFAULT_STYLE;
  return { id: found, ...styles[found], common };
}
