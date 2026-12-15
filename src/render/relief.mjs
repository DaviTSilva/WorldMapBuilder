// Synthetic relief. A height field is built from the world itself (mountain ranges, hills, volcanoes)
// plus fractal value noise, lit from the north-west and multiplied into the sketch.
//
// Why: diffusion models given flat colour areas paint flat, plastic-looking land. Given light and
// shadow that already follow the ranges, they paint believable terrain exactly where the design put it.
import { normalize, frameOf, seedOf } from '../core/schema.mjs';
import { rng, distToPolyline } from '../core/geometry.mjs';

/** Smooth 2-D value noise on a 256x256 lattice (deterministic for a seed). */
function valueNoise(seed) {
  const random = rng(seed),
    lattice = new Float32Array(257 * 257);
  for (let i = 0; i < lattice.length; i++) lattice[i] = random();
  const at = (ix, iy) => lattice[(iy & 255) * 257 + (ix & 255)];
  return (x, y) => {
    const ix = Math.floor(x),
      iy = Math.floor(y),
      fx = x - ix,
      fy = y - iy;
    const sx = fx * fx * (3 - 2 * fx), // smoothstep
      sy = fy * fy * (3 - 2 * fy);
    const a = at(ix, iy),
      b = at(ix + 1, iy),
      c = at(ix, iy + 1),
      d = at(ix + 1, iy + 1);
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
  };
}

/**
 * Height per pixel of the painted image (roughly 0..1.2).
 * @returns {{ H: Float32Array, PW: number, PH: number }}
 */
export function heightField(world) {
  const w = normalize(world);
  const { PW, PH, k } = frameOf(w);
  const noise = valueNoise(seedOf(w) + 5);
  const heights = new Float32Array(PW * PH);

  // Each range is a Gaussian ridge along its path. Its bounding box (3 sigma) lets most pixels skip
  // the exact distance computation, which halves the cost of the whole field.
  const ranges = w.mountains.map(m => {
    const sigma = (m.width ?? 1.5) * 1.5,
      xs = m.path.map(p => p[0]),
      ys = m.path.map(p => p[1]);
    return {
      path: m.path,
      sigma,
      // old, eroded ranges are lower; an escarpment is a step more than a ridge
      amplitude: m.kind === 'old' ? 0.45 : m.kind === 'escarpment' ? 0.35 : 1,
      x0: Math.min(...xs) - 3 * sigma,
      x1: Math.max(...xs) + 3 * sigma,
      y0: Math.min(...ys) - 3 * sigma,
      y1: Math.max(...ys) + 3 * sigma,
    };
  });

  for (let py = 0; py < PH; py++)
    for (let px = 0; px < PW; px++) {
      const x = px / k,
        y = py / k;
      let h =
        0.18 * noise(x * 0.35, y * 0.35) +
        0.1 * noise(x * 0.9, y * 0.9) +
        0.02 * noise(x * 2.2, y * 2.2);
      for (const r of ranges) {
        if (x < r.x0 || x > r.x1 || y < r.y0 || y > r.y1) continue;
        const d = distToPolyline([x, y], r.path);
        if (d < r.sigma * 3)
          h +=
            r.amplitude *
            Math.exp(-((d / r.sigma) ** 2)) *
            // broad modulation only: fine bumps on a ridge are hill-shaded into a cobblestone
            // pattern that the painter copies (the map symbols draw the peaks themselves)
            (0.85 + 0.3 * noise(x * 0.6 + 40, y * 0.6));
      }
      for (const hill of w.hills) {
        const dx = (x - hill.x) / (hill.rx || 2),
          dy = (y - hill.y) / (hill.ry || 2);
        h += 0.35 * Math.exp(-(dx * dx + dy * dy));
      }
      for (const v of w.volcanoes) {
        const d = Math.hypot(x - v.x, y - v.y);
        h += 0.9 * Math.exp(-((d / 0.9) ** 2));
      }
      heights[py * PW + px] = h;
    }
  return { H: heights, PW, PH };
}

/**
 * Multiplies a hillshade of `field` into an RGBA buffer, only where `mask` (RGBA, red channel) is land.
 * Light comes from the north-west, the cartographic convention that makes relief read as raised.
 */
export function applyHillshade(
  rgba,
  mask,
  { H, PW, PH },
  { strength = 1.0, exaggeration = 18 } = {},
) {
  const lightX = -0.7071,
    lightY = -0.7071;
  for (let y = 1; y < PH - 1; y++)
    for (let x = 1; x < PW - 1; x++) {
      const i = y * PW + x;
      if (mask[i * 4] < 128) continue;
      const dx = H[i + 1] - H[i - 1],
        dy = H[i + PW] - H[i - PW];
      const shade = Math.max(-1, Math.min(1, -(dx * lightX + dy * lightY) * exaggeration * 0.5));
      const factor = 1 + shade * 0.55 * strength + (H[i] - 0.25) * 0.35 * strength;
      for (let c = 0; c < 3; c++)
        rgba[i * 4 + c] = Math.max(0, Math.min(255, rgba[i * 4 + c] * factor));
    }
}

/**
 * Greyscale depth image for ControlNet (depth mode): sea is black, land rises from dark grey to white
 * with the height field, so the painter gets where the land is high and how it falls off into
 * foothills, instead of a row of drawn peaks. (A ridged-noise "spur" pass was tried and dropped: its
 * creases looked like handwriting, which the painter would happily reproduce.)
 * @param {Uint8Array|Buffer} mask RGBA land mask (red channel), same size as the field
 * @returns {Buffer} RGBA pixels
 */
export function depthPixels(world, field, mask) {
  const w = normalize(world);
  const { k } = frameOf(w);
  const { H, PW, PH } = field;
  const noise = valueNoise(seedOf(w) + 23);
  const rgba = Buffer.alloc(PW * PH * 4);
  for (let i = 0; i < PW * PH; i++) {
    let v = 0;
    if (mask[i * 4] >= 128) {
      const x = (i % PW) / k,
        y = Math.floor(i / PW) / k;
      const h = Math.max(0, H[i]);
      const mountain = Math.min(1, Math.max(0, (h - 0.35) / 0.5)); // 0 on plains, 1 on crests
      const relief = 0.8 + 0.2 * noise(x * 0.8, y * 0.8);
      v = 0.18 + 0.68 * Math.min(1, h / 1.25) * (1 - mountain + mountain * relief);
    }
    const g = Math.round(Math.max(0, Math.min(1, v)) * 255);
    rgba.set([g, g, g, 255], i * 4);
  }
  return rgba;
}
