/**
 * 你们的花 —— 新增花种模块 ②：庭院与大花（牡丹 / 绣球 / 康乃馨 / 雏菊 / 木槿）
 * 每个花种独立：叶形配置、花头 SVG 结构、分层开瓣参数、顶栏迷你图标、赏花镜头。
 * 只依赖 bloom-species-kit.js，不反向引用 bloom.js。
 * 导出 foliage / leafShapes / flowers / species / showcaseCam 五组配置，由 bloom.js 按 SQL sort_order 合并。
 */
import {
  LEAF_LINE, simpleLeaf, leafProfileD, biternateLeaf, alternateNodes, oppositeNodes,
  radialFlower, spikeFlower, ringFlorets, PETAL_PATHS, buildEntryArt,
  sepalPath, ovoidShellD, shellHtml, coreDisc,
} from './bloom-species-kit.js';

/* ───────────────────────── 1. 牡丹 peony ───────────────────────── */

const peonyFlowerCfg = {
  calyx: { n: 5, off: 0, path: sepalPath(1.55), fill: '#7f9a67', line: '#394f35', closedMul: 0.72, shrink: 0.24 },
  layers: [
    {
      n: 8, off: 0, r: 16, sx: 1.16, sy: 1.02, tilt: 10, tiltClosed: -54,
      path: PETAL_PATHS.ruffled, fill: '#f088a0', line: '#b4435f', delay: 0, span: 0.62, sw: 2.2,
      details: [{ d: 'M-2,-6 C-5,-16 -4,-25 -2,-29', stroke: '#d8637f', w: 1.2 }],
    },
    {
      n: 8, off: 22.5, r: 8.5, sx: 0.92, sy: 0.90, tilt: -1, tiltClosed: -60,
      path: PETAL_PATHS.ruffled, fill: '#f49bb0', line: '#bb4b67', delay: 0.16, span: 0.66, sw: 2.0,
    },
    {
      n: 6, off: 10, r: 3.5, sx: 0.66, sy: 0.72, tilt: -8, tiltClosed: -66,
      path: PETAL_PATHS.ruffled, fill: '#f8b3c3', line: '#c45a75', delay: 0.30, span: 0.68, sw: 1.7,
    },
  ],
  core: {
    html: coreDisc(8, '#f2c84e', '#a9781c', '#d9a93a', 8, 1.35, 5.2)
      + '<circle cx="0" cy="0" r="2.4" fill="#e0b03e"/>',
    threshold: 0.36, scale0: 0.22, coreFullK: 0.14, lateK: 0.06,
  },
  shell: {
    html: shellHtml(ovoidShellD(13.4, -39, 8), '#8fa366', '#3c5233', 'M-3,-12 C-4.8,-21 -3.4,-30 -1,-36', '#dceac2')
      + '<path d="M0,-37 C4,-30 4.6,-19 2.4,-10 C0,-19 0,-29 0,-37 Z" fill="#ef8aa2"/>'
      + '<path d="M-8,-10 C-5,-2 5,-2 8,-10" fill="none" stroke="#5e7a47" stroke-width="1.6" stroke-linecap="round"/>',
    hideAt: 0.20, dy: 5.2, sx0: 0.85, sxK: 0.30, squash: 0.30, rot: -1.5,
  },
};
const peonyPalette = {
  primary: '#f088a0', secondary: '#f49bb0', line: '#b4435f', center: '#f2c84e', centerLine: '#a9781c',
  fillA: '#f088a0', fillB: '#f49bb0', budFill: '#e2788f', highlight: '#ffd9e2', sepal: '#7f9a67', sepalLine: '#394f35',
};
const peonyIcons = buildEntryArt(peonyPalette, peonyFlowerCfg, 'radial');

/* ───────────────────────── 2. 绣球 hydrangea ───────────────────────── */

const hydrangeaTiers = [
  { x: 0, y: 0, s: 1, delay: 0, florets: ringFlorets(6, 15, 1.0, 0.35, 26) },
  { x: 0, y: 0, s: 1, delay: 0.12, florets: ringFlorets(5, 10, 0.86, 1.0, 34) },
  { x: 0, y: 0, s: 1, delay: 0.24, florets: ringFlorets(3, 5.4, 0.76, 0.2, 40) },
  { x: 0, y: 0, s: 1, delay: 0.32, florets: [{ x: 0, y: 0.5, s: 0.68, rot: 0 }] },
];
const hydrangeaFlowerCfg = {
  calyx: { n: 5, off: 0, path: sepalPath(1.3), fill: '#7c9a68', line: '#38503a', closedMul: 0.7, shrink: 0.26 },
  tiers: hydrangeaTiers,
  layers: [
    {
      n: 4, off: 0, r: 3.2, sx: 0.52, sy: 0.50, tilt: 12, tiltClosed: -44,
      path: PETAL_PATHS.round, fill: '#a5c8ef', line: '#4c6f9e', delay: 0, span: 0.62, sw: 1.7,
      details: [{ d: 'M0,-1.5 C-1.4,-6 -1,-10 0,-13', stroke: '#7fa6d6', w: 0.9 }],
    },
    {
      n: 4, off: 45, r: 1.2, sx: 0.34, sy: 0.34, tilt: 2, tiltClosed: -52,
      path: PETAL_PATHS.round, fill: '#c4dcf5', line: '#5c80ad', delay: 0.16, span: 0.66, sw: 1.4,
    },
  ],
  core: {
    html: coreDisc(3.4, '#e9e2a8', '#7d8a4f', '#c9b86a', 5, 0.7, 1.9),
    threshold: 0.36, scale0: 0.25, coreFullK: 0.12, lateK: 0.05,
  },
  shell: {
    html: shellHtml(ovoidShellD(14.5, -40, 9), '#8ba564', '#3a5234', 'M-3,-13 C-5,-22 -3.5,-31 -1,-37', '#daecc1')
      + '<path d="M-9,-4 C-4,2 4,2 9,-4" fill="none" stroke="#5f7d49" stroke-width="1.6" stroke-linecap="round"/>',
    hideAt: 0.20, dy: 4.8, sx0: 0.86, sxK: 0.28, squash: 0.28, rot: 1.2,
  },
};
const hydrangeaPalette = {
  primary: '#a5c8ef', secondary: '#c4dcf5', line: '#4c6f9e', center: '#e9e2a8', centerLine: '#7d8a4f',
  fillA: '#a5c8ef', fillB: '#c4dcf5', budFill: '#9fbfe4', highlight: '#eef6ff', sepal: '#7c9a68', sepalLine: '#38503a',
};
const hydrangeaIcons = buildEntryArt(hydrangeaPalette, hydrangeaFlowerCfg, 'cluster');

/* ───────────────────────── 3. 康乃馨 carnation ───────────────────────── */

const carnationFlowerCfg = {
  calyx: { n: 5, off: 0, path: sepalPath(1.7), fill: '#9db48a', line: '#4a6448', closedMul: 0.68, shrink: 0.28 },
  layers: [
    {
      n: 9, off: 0, r: 13, sx: 0.9, sy: 1.05, tilt: 8, tiltClosed: -48,
      path: PETAL_PATHS.ruffled, fill: '#f191a8', line: '#b5506b', delay: 0, span: 0.60, sw: 2.1,
      details: [{ d: 'M-2,-5 C-4,-14 -3,-22 -1,-27', stroke: '#d76a86', w: 1.1 }],
    },
    {
      n: 8, off: 20, r: 6.5, sx: 0.74, sy: 0.95, tilt: 0, tiltClosed: -56,
      path: PETAL_PATHS.ruffled, fill: '#f7a9bb', line: '#bb5873', delay: 0.16, span: 0.66, sw: 1.9,
    },
    {
      n: 5, off: 12, r: 2.4, sx: 0.52, sy: 0.68, tilt: -6, tiltClosed: -62,
      path: PETAL_PATHS.ruffled, fill: '#fbc0cd', line: '#c46a82', delay: 0.30, span: 0.68, sw: 1.7,
    },
  ],
  core: {
    html: coreDisc(5.2, '#f3d27a', '#a97c2c', '#d9ae4c', 6, 1.1, 3.2)
      + '<path d="M0,0 L-2.4,-4.8 M0,0 L2.4,-4.8 M0,0 L0,-5.6" fill="none" stroke="#f3d27a" stroke-width="1.1" stroke-linecap="round"/>',
    threshold: 0.36, scale0: 0.24, coreFullK: 0.12, lateK: 0.05,
  },
  shell: {
    html: shellHtml(ovoidShellD(10.6, -35, 7), '#93a983', '#425a41', 'M-3,-10 C-4.2,-19 -3,-27 -0.8,-32', '#d9e9cf')
      + '<path d="M-6,-7 C-2,-2.4 2,-2.4 6,-7" fill="none" stroke="#5f7a56" stroke-width="1.5" stroke-linecap="round"/>',
    hideAt: 0.20, dy: 4.6, sx0: 0.86, sxK: 0.28, squash: 0.30, rot: -1,
  },
};
const carnationPalette = {
  primary: '#f191a8', secondary: '#f7a9bb', line: '#b5506b', center: '#f3d27a', centerLine: '#a97c2c',
  fillA: '#f191a8', fillB: '#f7a9bb', budFill: '#dd7e93', highlight: '#ffe1e8', sepal: '#9db48a', sepalLine: '#4a6448',
};
const carnationIcons = buildEntryArt(carnationPalette, carnationFlowerCfg, 'radial');

/* ───────────────────────── 4. 雏菊 daisy ───────────────────────── */

const daisyFlowerCfg = {
  calyx: { n: 8, off: 0, path: sepalPath(1.05), fill: '#8aa468', line: '#3c5435', closedMul: 0.7, shrink: 0.24 },
  layers: [
    {
      n: 14, off: 0, r: 13, sx: 0.62, sy: 1.05, tilt: 6, tiltClosed: -42,
      path: PETAL_PATHS.spatulate, fill: '#fffdf4', line: '#b7b291', delay: 0, span: 0.60, sw: 2.0,
      details: [{ d: 'M0,-4 C-0.8,-12 -0.6,-22 0,-31', stroke: '#e8e0c2', w: 1.1 }],
    },
    {
      n: 12, off: 13, r: 6.5, sx: 0.55, sy: 0.82, tilt: -2, tiltClosed: -50,
      path: PETAL_PATHS.spatulate, fill: '#f7f1dc', line: '#b8b28f', delay: 0.16, span: 0.66, sw: 1.8,
    },
  ],
  core: {
    html: coreDisc(8.6, '#f5c93f', '#a9771b', '#e0a92c', 10, 0.9, 5.2)
      + '<circle cx="0" cy="0" r="3.4" fill="#f8d75e" stroke="#b9861f" stroke-width="1.1"/>',
    threshold: 0.36, scale0: 0.20, coreFullK: 0.16, lateK: 0.06,
  },
  shell: {
    html: shellHtml(ovoidShellD(11.6, -36, 7), '#8fa56a', '#3d5536', 'M-3,-11 C-4.4,-20 -3,-28 -0.8,-33', '#d8eac1')
      + '<path d="M0,-35 C3.6,-30 5.2,-23 3.4,-15 C1.8,-20 0,-27 0,-35 Z" fill="#fffdf4"/>',
    hideAt: 0.20, dy: 4.4, sx0: 0.86, sxK: 0.28, squash: 0.28, rot: 1,
  },
};
const daisyPalette = {
  primary: '#fffdf4', secondary: '#f7f1dc', line: '#b7b291', center: '#f5c93f', centerLine: '#a9771b',
  fillA: '#fffdf4', fillB: '#f7f1dc', budFill: '#e9e4c8', highlight: '#ffffff', sepal: '#8aa468', sepalLine: '#3c5435',
};
const daisyIcons = buildEntryArt(daisyPalette, daisyFlowerCfg, 'radial');

/* ───────────────────────── 5. 木槿 hibiscus ───────────────────────── */

const hibiscusFlowerCfg = {
  calyx: { n: 5, off: 0, path: sepalPath(1.35), fill: '#8ba26b', line: '#3a5135', closedMul: 0.7, shrink: 0.24 },
  layers: [
    {
      n: 5, off: 0, r: 15, sx: 1.28, sy: 1.06, tilt: 12, tiltClosed: -50,
      path: PETAL_PATHS.broad, fill: '#f29ab8', line: '#b34f74', delay: 0, span: 0.62, sw: 2.2,
      details: [
        { d: 'M0,-6 C-2,-17 -1.5,-27 0,-32', stroke: '#d86e94', w: 1.2 },
        { d: 'M-1,-9 C-8,-15 -12,-21 -13,-26', stroke: '#dd7a9e', w: 1.0 },
        { d: 'M1,-9 C8,-15 12,-21 13,-26', stroke: '#dd7a9e', w: 1.0 },
      ],
    },
    {
      n: 5, off: 36, r: 7, sx: 0.92, sy: 0.92, tilt: 0, tiltClosed: -58,
      path: PETAL_PATHS.broad, fill: '#f6b3c8', line: '#b9587a', delay: 0.16, span: 0.66, sw: 2.0,
    },
    {
      n: 5, off: 18, r: 2.8, sx: 0.55, sy: 0.62, tilt: -6, tiltClosed: -64,
      path: PETAL_PATHS.broad, fill: '#f9c4d4', line: '#bf6482', delay: 0.30, span: 0.68, sw: 1.7,
    },
  ],
  core: {
    html: '<path d="M0,2 C-1.6,-8 -1.4,-20 0,-28" fill="none" stroke="#f3d264" stroke-width="3.4" stroke-linecap="round"/>'
      + '<circle cx="0" cy="-29" r="3.4" fill="#f7dd7f" stroke="#b88a24" stroke-width="1.2"/>'
      + '<path d="M-2,-24 L-5.4,-27 M2,-21 L5.6,-24 M-1.8,-15 L-4.8,-17 M1.6,-11 L4.6,-13 M0,-28 L0,-33" fill="none" stroke="#f3d264" stroke-width="1.5" stroke-linecap="round"/>',
    threshold: 0.36, scale0: 0.18, coreFullK: 0.16, lateK: 0.08,
  },
  shell: {
    html: shellHtml(ovoidShellD(12.4, -38, 8), '#8da268', '#3a5135', 'M-3,-12 C-4.6,-21 -3.2,-30 -1,-35', '#d9eac3')
      + '<path d="M0,-37 C4.2,-32 5.4,-24 3.2,-16 C1.6,-22 0,-29 0,-37 Z" fill="#f29ab8"/>',
    hideAt: 0.20, dy: 4.8, sx0: 0.86, sxK: 0.28, squash: 0.28, rot: -1.4,
  },
};
const hibiscusPalette = {
  primary: '#f29ab8', secondary: '#f6b3c8', line: '#b34f74', center: '#f3d264', centerLine: '#b88a24',
  fillA: '#f29ab8', fillB: '#f6b3c8', budFill: '#df88a8', highlight: '#ffe1ec', sepal: '#8ba26b', sepalLine: '#3a5135',
};
const hibiscusIcons = buildEntryArt(hibiscusPalette, hibiscusFlowerCfg, 'radial');

/* ───────────────────────── 导出（key 顺序 = SQL sort_order） ───────────────────────── */

export const foliage = {
  peony: {
    id: 'peony', budType: 'dicot', kind: 'alternate-biternate-compound',
    nodes: alternateNodes(4, { start: 0.24, end: 0.70, size: 1, fall: 0.24, phase: 0.5 }),
    elev: (f) => 28 - 8 * f,
    petiole: { len: 10, wOut: 3.6, wIn: 1.7, line: '#35533c', inner: '#6fa364' },
    leaflet: false, thorns: false, closedDeg: -32, restDeg: 8,
    line: '#2c5036', vein: '#2e5a3a',
    base: ['#437c4c', '#699e5c'], lo: ['#326543', '#4b7f4e'], hi: ['#c0e2aa', '#dcf1c8'],
  },
  hydrangea: {
    id: 'hydrangea', budType: 'dicot', kind: 'opposite-serrate-ovate',
    nodes: oppositeNodes(4, { start: 0.24, end: 0.72, size: 1.04, fall: 0.24, phase: 0.3 }),
    elev: (f) => 26 - 7 * f,
    petiole: { len: 9, wOut: 3.6, wIn: 1.7, line: '#32563a', inner: '#74aa66' },
    leaflet: false, thorns: false, closedDeg: -30, restDeg: 9,
    line: '#2a5135', vein: '#2c5c3b',
    base: ['#4a8a50', '#70aa5e'], lo: ['#387247', '#549057'], hi: ['#c9e9a8', '#e4f5cd'],
  },
  carnation: {
    id: 'carnation', budType: 'dicot', kind: 'opposite-linear-lanceolate-glaucous',
    nodes: oppositeNodes(4, { start: 0.18, end: 0.62, size: 1, fall: 0.22, phase: 0.2 }),
    elev: (f) => 42 - 10 * f,
    petiole: { len: 3, wOut: 2.4, wIn: 1.2, line: '#44604f', inner: '#93ab9a' },
    leaflet: false, thorns: false, closedDeg: -18, restDeg: 7,
    line: '#3f5c4c', vein: '#4f6c5a',
    base: ['#7f9a86', '#93ac97'], lo: ['#6b8775', '#7e9885'], hi: ['#d3e3d8', '#e7f1e9'],
  },
  daisy: {
    id: 'daisy', budType: 'dicot', kind: 'basal-spatulate',
    nodes: alternateNodes(3, { start: 0.12, end: 0.34, size: 1, fall: 0.12, phase: 0.4 }),
    elev: (f) => 46 - 8 * f,
    petiole: { len: 6, wOut: 2.8, wIn: 1.4, line: '#35553a', inner: '#76a665' },
    leaflet: false, thorns: false, closedDeg: -24, restDeg: 8,
    line: '#2f4f35', vein: '#35603c',
    base: ['#578b52', '#7aa863'], lo: ['#437246', '#5e9158'], hi: ['#cfe8b2', '#e8f6d2'],
  },
  hibiscus: {
    id: 'hibiscus', budType: 'dicot', kind: 'alternate-rhombic-serrate',
    nodes: alternateNodes(4, { start: 0.24, end: 0.72, size: 1, fall: 0.24, phase: 0.7 }),
    elev: (f) => 26 - 7 * f,
    petiole: { len: 11, wOut: 3.8, wIn: 1.8, line: '#315238', inner: '#70a160' },
    leaflet: false, thorns: false, closedDeg: -32, restDeg: 9,
    line: '#294e33', vein: '#2c5839',
    base: ['#46824c', '#6ba25b'], lo: ['#356b43', '#508950'], hi: ['#c6e5a4', '#e0f2c7'],
  },
};

export const leafShapes = {
  peony: biternateLeaf({
    L: 44, leafletLen: 15, leafletW: 8.2, rachisW: 2.2,
    leafletOpts: { teeth: 3, depth: 0.18, alpha: 0.82, q: 0.7 },
  }),
  hydrangea: simpleLeaf(34, 21, { teeth: 7, depth: 0.28, alpha: 1.02, q: 0.72, heart: 0.15 }),
  carnation: simpleLeaf(40, 6.8, { alpha: 0.55, q: 0.9, samples: 11 }),
  daisy: leafProfileD(26, 12, { alpha: 1.42, q: 0.52, samples: 14 }),
  hibiscus: simpleLeaf(32, 21, { teeth: 6, depth: 0.24, alpha: 1.0, q: 0.78, heart: 0.12 }),
};

export const flowers = {
  peony: radialFlower(peonyFlowerCfg),
  hydrangea: spikeFlower(hydrangeaFlowerCfg),
  carnation: radialFlower(carnationFlowerCfg),
  daisy: radialFlower(daisyFlowerCfg),
  hibiscus: radialFlower(hibiscusFlowerCfg),
};

export const species = {
  peony: { name: '牡丹', language: '圆满 · 富贵', accent: '#e8577e', ...peonyIcons },
  hydrangea: { name: '绣球', language: '团聚 · 希望', accent: '#7fa8de', ...hydrangeaIcons },
  carnation: { name: '康乃馨', language: '温暖 · 牵挂', accent: '#e2798f', ...carnationIcons },
  daisy: { name: '雏菊', language: '藏在心底的爱', accent: '#e3b45a', ...daisyIcons },
  hibiscus: { name: '木槿', language: '温柔的坚持', accent: '#e589a8', ...hibiscusIcons },
};

export const showcaseCam = {
  peony: { scale: 1.62, cy: 140 },
  hydrangea: { scale: 1.72, cy: 150 },
  carnation: { scale: 1.86, cy: 144 },
  daisy: { scale: 1.84, cy: 121 },
  hibiscus: { scale: 1.82, cy: 121 },
};
