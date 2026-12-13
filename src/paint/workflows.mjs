// ComfyUI workflow graphs (API format), built in code so every parameter is explicit and testable.
//
// draft:  sketch --VAE--> latent --KSampler(img2img, denoise ~0.6)--> painting
//         conditioned on the style prompt and on two ControlNet Union passes: lineart fed the guide
//         (coasts, rivers, lakes: keeps them where the design put them) and depth fed the height map
//         (where the land is high, weaker and shorter, so mountains get painted as terrain, not drawn).
//         Regional prompts (paint/regions.mjs) are masked conditionings combined with the style prompt
//         before ControlNet, so the rainforest is told to be dense canopy and the desert to be dunes.
// refine: draft upscaled x1.5 --> second low-denoise pass (0.36) with the same guide: adds detail
//         without changing composition. Tiled VAE keeps the bigger image within 8 GB of VRAM.
import { frameOf, normalize } from '../core/schema.mjs';
import { REGION } from './regions.mjs';

const CONTROL_MODE = 'canny/lineart/anime_lineart/mlsd'; // ControlNet Union type for white-on-black lines
const TILE = { tile_size: 768, overlap: 64, temporal_size: 64, temporal_overlap: 8 };
const REFINE = { steps: 28, denoise: 0.36, controlEnd: 0.85 };
/** Depth guidance: strong enough to place relief, released early so the painter draws it freely. */
export const DEPTH = { strength: 0.5, end: 0.6, refineStrength: 0.35, refineEnd: 0.5 };

const roundTo8 = n => Math.max(8, Math.round(n / 8) * 8); // SDXL latents need multiples of 8

function prompts(world, style, extra) {
  const direction = world.meta?.artDirection ? `, ${world.meta.artDirection}` : '';
  return {
    positive: `${style.positive}${direction}${extra ? ', ' + extra : ''}`,
    negative: [style.common.negative, style.negative].filter(Boolean).join(', '),
  };
}

/**
 * Masked prompts: CLIPTextEncode -> ConditioningSetMask per region, combined into the style prompt.
 * Returns the nodes and the id of the node whose output is the final positive conditioning.
 */
function regionNodes(regions = [], strength = REGION.strength, end = REGION.end) {
  const nodes = {};
  let last = 'pos';
  if (!(strength > 0)) return { nodes, positive: last };
  regions.forEach(({ image, text }, i) => {
    nodes[`rText${i}`] = { class_type: 'CLIPTextEncode', inputs: { clip: ['ckpt', 1], text } };
    nodes[`rMask${i}`] = { class_type: 'LoadImageMask', inputs: { image, channel: 'red' } };
    nodes[`rSet${i}`] = {
      class_type: 'ConditioningSetMask',
      inputs: {
        conditioning: [`rText${i}`, 0],
        mask: [`rMask${i}`, 0],
        strength,
        set_cond_area: 'default',
      },
    };
    // each masked prompt costs one more model pass per step: release it once the layout and the
    // materials are set (`end`, share of the schedule), the later steps only add detail
    let cond = `rSet${i}`;
    if (end < 1) {
      nodes[`rTime${i}`] = {
        class_type: 'ConditioningSetTimestepRange',
        inputs: { conditioning: [cond, 0], start: 0, end },
      };
      cond = `rTime${i}`;
    }
    nodes[`rComb${i}`] = {
      class_type: 'ConditioningCombine',
      inputs: { conditioning_1: [last, 0], conditioning_2: [cond, 0] },
    };
    last = `rComb${i}`;
  });
  return { nodes, positive: last };
}

const scale = (image, width, height) => ({
  class_type: 'ImageScale',
  inputs: { image, upscale_method: 'lanczos', width, height, crop: 'disabled' },
});

/** Nodes shared by both graphs: checkpoint, the two images (scaled), prompts and ControlNet. */
function baseGraph({
  cfg,
  style,
  world,
  extra,
  images,
  width,
  height,
  positiveSuffix = '',
  strength,
  controlEnd,
  depth,
  regions,
  regionStrength,
  regionEnd,
}) {
  const text = prompts(world, style, extra);
  const region = regionNodes(regions, regionStrength, regionEnd);
  const depthNodes =
    images.depth && depth?.strength > 0
      ? {
          depth: { class_type: 'LoadImage', inputs: { image: images.depth } },
          depthScaled: scale(['depth', 0], width, height),
          cnDepthType: {
            class_type: 'SetUnionControlNetType',
            inputs: { control_net: ['cnLoad', 0], type: 'depth' },
          },
          cond: {
            class_type: 'ControlNetApplyAdvanced',
            inputs: {
              positive: ['cn', 0],
              negative: ['cn', 1],
              control_net: ['cnDepthType', 0],
              image: ['depthScaled', 0],
              strength: depth.strength,
              start_percent: 0,
              end_percent: depth.end,
              vae: ['ckpt', 2],
            },
          },
        }
      : {};
  return {
    ...depthNodes,
    ...region.nodes,
    ckpt: { class_type: 'CheckpointLoaderSimple', inputs: { ckpt_name: cfg.checkpoint } },
    init: { class_type: 'LoadImage', inputs: { image: images.init } },
    guide: { class_type: 'LoadImage', inputs: { image: images.guide } },
    initScaled: scale(['init', 0], width, height),
    guideScaled: scale(['guide', 0], width, height),
    pos: {
      class_type: 'CLIPTextEncode',
      inputs: { clip: ['ckpt', 1], text: text.positive + positiveSuffix },
    },
    neg: { class_type: 'CLIPTextEncode', inputs: { clip: ['ckpt', 1], text: text.negative } },
    cnLoad: { class_type: 'ControlNetLoader', inputs: { control_net_name: cfg.controlnet } },
    cnType: {
      class_type: 'SetUnionControlNetType',
      inputs: { control_net: ['cnLoad', 0], type: CONTROL_MODE },
    },
    cn: {
      class_type: 'ControlNetApplyAdvanced',
      inputs: {
        positive: [region.positive, 0],
        negative: ['neg', 0],
        control_net: ['cnType', 0],
        image: ['guideScaled', 0],
        strength,
        start_percent: 0,
        end_percent: controlEnd,
        vae: ['ckpt', 2],
      },
    },
  };
}

const sampler = ({ seed, steps, cfg, denoise, style, cond = 'cn' }) => ({
  class_type: 'KSampler',
  inputs: {
    model: ['ckpt', 0],
    seed,
    steps,
    cfg,
    sampler_name: style.common.sampler,
    scheduler: style.common.scheduler,
    positive: [cond, 0],
    negative: [cond, 1],
    latent_image: ['latent', 0],
    denoise,
  },
});

/** First painting at the native SDXL size for the map's aspect ratio. */
export function draftGraph({
  cfg,
  style,
  world,
  sketchName,
  guideName,
  depthName,
  regions,
  seed,
  extra,
  opts = {},
}) {
  const { PW, PH } = frameOf(normalize(world));
  const depth = { strength: opts.depthStrength ?? DEPTH.strength, end: DEPTH.end };
  const withDepth = !!depthName && depth.strength > 0;
  return {
    ...baseGraph({
      cfg,
      style,
      world,
      extra,
      images: { init: sketchName, guide: guideName, depth: depthName },
      depth,
      regions,
      regionStrength: opts.regionStrength,
      regionEnd: opts.regionEnd,
      width: PW,
      height: PH,
      strength: opts.strength ?? style.strength,
      controlEnd: opts.endPercent ?? style.endPercent,
    }),
    latent: { class_type: 'VAEEncode', inputs: { pixels: ['initScaled', 0], vae: ['ckpt', 2] } },
    sample: sampler({
      seed,
      style,
      steps: opts.steps ?? style.steps,
      cfg: opts.cfg ?? style.cfg,
      denoise: opts.denoise ?? style.denoise,
      cond: withDepth ? 'cond' : 'cn',
    }),
    decode: { class_type: 'VAEDecode', inputs: { samples: ['sample', 0], vae: ['ckpt', 2] } },
    save: {
      class_type: 'SaveImage',
      inputs: { images: ['decode', 0], filename_prefix: 'wmb/draft' },
    },
  };
}

/** Upscale + detail pass over a chosen draft. */
export function refineGraph({
  cfg,
  style,
  world,
  draftName,
  guideName,
  depthName,
  regions,
  seed,
  extra,
  scale: factor = 1.5,
  opts = {},
}) {
  const { PW, PH } = frameOf(normalize(world));
  const depth = {
    strength: opts.depthStrength === 0 ? 0 : DEPTH.refineStrength,
    end: DEPTH.refineEnd,
  };
  const withDepth = !!depthName && depth.strength > 0;
  return {
    ...baseGraph({
      cfg,
      style,
      world,
      extra,
      images: { init: draftName, guide: guideName, depth: depthName },
      depth,
      regions: (opts.refineRegions ?? REGION.refine) ? regions : [],
      regionStrength: opts.regionStrength,
      regionEnd: opts.regionEnd,
      width: roundTo8(PW * factor),
      height: roundTo8(PH * factor),
      positiveSuffix: ', sharp fine detail',
      strength: opts.strength ?? Math.min(1, style.strength),
      controlEnd: REFINE.controlEnd,
    }),
    latent: {
      class_type: 'VAEEncodeTiled',
      inputs: { pixels: ['initScaled', 0], vae: ['ckpt', 2], ...TILE },
    },
    sample: sampler({
      seed,
      style,
      steps: opts.steps ?? REFINE.steps,
      cfg: opts.cfg ?? style.cfg,
      denoise: opts.denoise ?? REFINE.denoise,
      cond: withDepth ? 'cond' : 'cn',
    }),
    decode: {
      class_type: 'VAEDecodeTiled',
      inputs: { samples: ['sample', 0], vae: ['ckpt', 2], ...TILE },
    },
    save: {
      class_type: 'SaveImage',
      inputs: { images: ['decode', 0], filename_prefix: 'wmb/refined' },
    },
  };
}
