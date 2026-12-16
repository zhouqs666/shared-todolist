/**
 * 你们的花 —— 新增花种模块 ①：春花与山茶（樱花 / 桃花 / 梅花 / 山茶 / 栀子）
 * 每个花种独立：叶形配置、花头 SVG 结构、分层开瓣参数、顶栏迷你图标、赏花镜头。
 * 只依赖 bloom-species-kit.js，不反向引用 bloom.js。
 * 导出 foliage / leafShapes / flowers / species / showcaseCam 五组配置，由 bloom.js 按 SQL sort_order 合并。
 */
import {
  TAU, LEAF_LINE, simpleLeaf, leafProfileD, alternateNodes, oppositeNodes,
  radialFlower, PETAL_PATHS, buildEntryArt, sepalPath, ovoidShellD, shellHtml, coreDisc,
} from './bloom-species-kit.js';

/* ───────────────────────── 1. 樱花 cherry_blossom ───────────────────────── */

const cherryFlowerCfg = {
  calyx: { n: 5, off: 0, path: sepalPath(1.25), fill: '#7ea56c', line: '#3d5c40', closedMul: 0.68, shrink: 0.3 },
  layers: [
    {
      n: 5, off: 0, r: 15, sx: 1.14, sy: 1.02, tilt: 9, tiltClosed: -54,
      path: PETAL_PATHS.notched, fill: '#fbd3de', line: '#c56a86', delay: 0, span: 0.62, sw: 2.1,
      details: [{ d: 'M-2,-5 C-4,-14 -3,-23 -1,-28', stroke: '#f19ab5', w: 1.2 }],
    },
    {
      n: 5, off: 36, r: 6, sx: 0.76, sy: 0.88, tilt: -3, tiltClosed: -62,
      path: PETAL_PATHS.notched, fill: '#f7b9cc', line: '#b95c7c', delay: 0.16, span: 0.68, sw: 1.9,
      details: [{ d: 'M0,-5 C-1,-14 -1,-22 0,-27', stroke: '#e58ba9', w: 1.1 }],
    },
  ],
  core: {
    html: coreDisc(6.6, '#f2b5c7', '#a84a63', '#f0d27a', 6, 1.35, 4.1)
      + '<path d="M0,0 L-3.6,-6 M0,0 L3.6,-6 M0,0 L0,-7.4" fill="none" stroke="#f0d27a" stroke-width="1.1" stroke-linecap="round"/>',
    threshold: 0.36, scale0: 0.24, coreFullK: 0.12, lateK: 0.05,
  },
  shell: {
    html: shellHtml(ovoidShellD(11.4, -35.5, 7), '#93b07a', '#3d5c40', 'M-3,-10 C-4.2,-18 -3,-27 -0.8,-32.4', '#dff0cd')
      + '<path d="M0,-35 C5,-31 7,-23 5,-15 C2.4,-21 0,-28 0,-35 Z" fill="#f8bfd1"/>'
      + '<path d="M-6,-6 C-2,-2 2,-2 6,-6" fill="none" stroke="#5f8a55" stroke-width="1.4" stroke-linecap="round"/>',
    hideAt: 0.20, dy: 4.6, sx0: 0.86, sxK: 0.28, squash: 0.27, rot: -2,
  },
};
const cherryPalette = {
  primary: '#fbd3de', secondary: '#f7b9cc', line: '#b95c7c', center: '#f0d27a', centerLine: '#a8842a',
  fillA: '#fbd3de', fillB: '#f7b9cc', budFill: '#f7c2d2', highlight: '#fff3f7', sepal: '#6f9e66', sepalLine: LEAF_LINE,
};
const cherryIcons = buildEntryArt(cherryPalette, cherryFlowerCfg, 'radial');

/* ───────────────────────── 2. 桃花 peach_blossom ───────────────────────── */

const peachFlowerCfg = {
  calyx: { n: 5, off: 0, path: sepalPath(1.2), fill: '#7c9964', line: '#37533b', closedMul: 0.7, shrink: 0.26 },
  layers: [
    {
      n: 5, off: 0, r: 14, sx: 1.02, sy: 1.08, tilt: 11, tiltClosed: -57,
      path: PETAL_PATHS.pointed, fill: '#f9a7bd', line: '#b34a6a', delay: 0, span: 0.62, sw: 2.1,
      details: [{ d: 'M0,-4 C-1.6,-14 -1.2,-26 0,-34', stroke: '#dc6d8d', w: 1.2 }],
    },
    {
      n: 5, off: 36, r: 5, sx: 0.74, sy: 0.9, tilt: -1, tiltClosed: -64,
      path: PETAL_PATHS.pointed, fill: '#f48aa6', line: '#a63f5e', delay: 0.16, span: 0.68, sw: 1.9,
    },
  ],
  core: {
    html: coreDisc(6.8, '#e4798f', '#8f334d', '#f3d66b', 7, 1.3, 4.1)
      + '<path d="M0,0 L-4,-7 M0,0 L4,-7 M0,0 L0,-8.2 M0,0 L-2,-7.6 M0,0 L2,-7.6" fill="none" stroke="#f3d66b" stroke-width="1.05" stroke-linecap="round"/>',
    threshold: 0.36, scale0: 0.24, coreFullK: 0.12, lateK: 0.05,
  },
  shell: {
    html: shellHtml(ovoidShellD(11, -36, 7), '#9fb57b', '#3f5a3b', 'M-3,-10 C-4.4,-18 -3.2,-27 -1,-33', '#e6f2d2')
      + '<path d="M0.4,-36 C5.4,-32 7.2,-24 5,-16 C2.4,-22 0.4,-29 0.4,-36 Z" fill="#f7a9bd"/>',
    hideAt: 0.20, dy: 4.2, sx0: 0.87, sxK: 0.26, squash: 0.29, rot: -1.5,
  },
};
const peachPalette = {
  primary: '#f9a7bd', secondary: '#f48aa6', line: '#a63f5e', center: '#f3d66b', centerLine: '#a8842a',
  fillA: '#f9a7bd', fillB: '#f48aa6', budFill: '#f28da8', highlight: '#ffe4ec', sepal: '#6f9e66', sepalLine: LEAF_LINE,
};
const peachIcons = buildEntryArt(peachPalette, peachFlowerCfg, 'radial');

/* ───────────────────────── 3. 梅花 plum_blossom ───────────────────────── */

const plumFlowerCfg = {
  calyx: { n: 5, off: 0, path: sepalPath(1.1), fill: '#7d8f63', line: '#3a4c34', closedMul: 0.66, shrink: 0.3 },
  layers: [
    {
      n: 5, off: 0, r: 15, sx: 1.02, sy: 1.0, tilt: 8, tiltClosed: -52,
      path: PETAL_PATHS.round, fill: '#f08ba2', line: '#8f2f4c', delay: 0, span: 0.62, sw: 2.1,
      details: [{ d: 'M0,-5 C-2,-13 -1,-22 0,-28', stroke: '#d4637f', w: 1.2 }],
    },
    {
      n: 5, off: 36, r: 6, sx: 0.74, sy: 0.86, tilt: -4, tiltClosed: -60,
      path: PETAL_PATHS.round, fill: '#e26987', line: '#7e2941', delay: 0.16, span: 0.68, sw: 1.9,
    },
  ],
  core: {
    html: coreDisc(7.2, '#f6d97c', '#a8791f', '#b88820', 8, 1.25, 4.7)
      + '<path d="M0,0 L-4.4,-7.6 M0,0 L4.4,-7.6 M0,0 L0,-9 M0,0 L-2.2,-8 M0,0 L2.2,-8" fill="none" stroke="#f8df8f" stroke-width="1.05" stroke-linecap="round"/>',
    threshold: 0.36, scale0: 0.24, coreFullK: 0.12, lateK: 0.05,
  },
  shell: {
    // 梅花先花后叶：苞带一层深红花色与褐绿萼托
    html: shellHtml(ovoidShellD(10.6, -35, 7), '#a55a6c', '#5a2f3c', 'M-3,-10 C-4.2,-18 -3,-26 -1,-31.4', '#f4b3c2')
      + '<path d="M0,-34 C4.6,-30 6.2,-22 4.2,-15 C2,-21 0,-28 0,-34 Z" fill="#e26987"/>'
      + '<path d="M-6,-5 C-2,-1.4 2,-1.4 6,-5" fill="none" stroke="#4d3a2a" stroke-width="1.4" stroke-linecap="round"/>',
    hideAt: 0.20, dy: 4.0, sx0: 0.88, sxK: 0.26, squash: 0.26, rot: -2.5,
  },
};
const plumPalette = {
  primary: '#f08ba2', secondary: '#e26987', line: '#7e2941', center: '#f6d97c', centerLine: '#a8791f',
  fillA: '#f08ba2', fillB: '#e26987', budFill: '#c95c78', highlight: '#ffe3ea', sepal: '#6f8a5e', sepalLine: '#34472f',
};
const plumIcons = buildEntryArt(plumPalette, plumFlowerCfg, 'radial');

/* ───────────────────────── 4. 山茶 camellia ───────────────────────── */

const camelliaFlowerCfg = {
  calyx: { n: 5, off: 0, path: sepalPath(1.45), fill: '#78945f', line: '#354c31', closedMul: 0.7, shrink: 0.22 },
  layers: [
    {
      n: 6, off: 0, r: 15, sx: 1.12, sy: 1.02, tilt: 8, tiltClosed: -54,
      path: PETAL_PATHS.round, fill: '#e05a67', line: '#8f2634', delay: 0, span: 0.62, sw: 2.2,
      details: [{ d: 'M0,-5 C-2,-14 -1.5,-23 0,-29', stroke: '#c94352', w: 1.2 }],
    },
    {
      n: 6, off: 30, r: 6.5, sx: 0.86, sy: 0.88, tilt: -2, tiltClosed: -62,
      path: PETAL_PATHS.round, fill: '#f07c86', line: '#9c2f3d', delay: 0.16, span: 0.68, sw: 2.0,
    },
    {
      n: 5, off: 8, r: 2.5, sx: 0.56, sy: 0.64, tilt: -8, tiltClosed: -68,
      path: PETAL_PATHS.round, fill: '#f39aa0', line: '#a63b47', delay: 0.30, span: 0.7, sw: 1.7,
    },
  ],
  core: {
    html: coreDisc(7.6, '#f5cf66', '#b08422', '#c79a36', 8, 1.45, 4.8)
      + '<circle cx="0" cy="0" r="2.2" fill="#e2b347"/>',
    threshold: 0.36, scale0: 0.22, coreFullK: 0.14, lateK: 0.06,
  },
  shell: {
    html: shellHtml(ovoidShellD(12.8, -38, 8), '#8f9f63', '#3c5132', 'M-3,-12 C-4.8,-21 -3.4,-30 -1,-35.4', '#dbe9c2')
      + '<path d="M-8,-10 C-5,-2 5,-2 8,-10" fill="none" stroke="#5f7847" stroke-width="1.6" stroke-linecap="round"/>'
      + '<path d="M0,-36 C3.8,-29 4.4,-18 2.2,-10 C-0.2,-19 0,-28 0,-36 Z" fill="#d9525f"/>',
    hideAt: 0.20, dy: 5.0, sx0: 0.85, sxK: 0.30, squash: 0.30, rot: 1.5,
  },
};
const camelliaPalette = {
  primary: '#e05a67', secondary: '#f07c86', line: '#8f2634', center: '#f5cf66', centerLine: '#b08422',
  fillA: '#e05a67', fillB: '#f07c86', budFill: '#b54a54', highlight: '#ffc9ce', sepal: '#78945f', sepalLine: '#354c31',
};
const camelliaIcons = buildEntryArt(camelliaPalette, camelliaFlowerCfg, 'radial');

/* ───────────────────────── 5. 栀子 gardenia ───────────────────────── */

const gardeniaFlowerCfg = {
  calyx: { n: 6, off: 0, path: sepalPath(1.3), fill: '#7ea168', line: '#3b5537', closedMul: 0.72, shrink: 0.2 },
  layers: [
    {
      n: 6, off: 0, r: 15, sx: 1.02, sy: 1.06, tilt: 7, tiltClosed: -52,
      path: PETAL_PATHS.round, fill: '#fffdf2', line: '#b7aa82', delay: 0, span: 0.62, sw: 2.2,
      details: [{ d: 'M-1,-5 C-3,-15 -2,-25 0,-29', stroke: '#e9dfbd', w: 1.3 }],
    },
    {
      n: 6, off: 30, r: 6.5, sx: 0.86, sy: 0.9, tilt: -2, tiltClosed: -60,
      path: PETAL_PATHS.round, fill: '#f8f1d8', line: '#b9ab82', delay: 0.16, span: 0.68, sw: 2.0,
    },
    {
      n: 5, off: 9, r: 2.4, sx: 0.55, sy: 0.64, tilt: -8, tiltClosed: -66,
      path: PETAL_PATHS.round, fill: '#fff8e2', line: '#bdb18a', delay: 0.30, span: 0.7, sw: 1.7,
    },
  ],
  core: {
    html: coreDisc(7.2, '#f4d66d', '#b28a2c', '#c9a13a', 6, 1.25, 4.2),
    threshold: 0.36, scale0: 0.22, coreFullK: 0.14, lateK: 0.06,
  },
  shell: {
    html: shellHtml(ovoidShellD(11.6, -37, 7), '#94ad72', '#3f5737', 'M-3,-11 C-4.4,-20 -3,-29 -0.8,-34', '#d9edc4')
      + '<path d="M0,-36 C4,-32 6,-25 4,-17 C2,-22 0,-29 0,-36 Z" fill="#fffaf0"/>',
    hideAt: 0.20, dy: 4.4, sx0: 0.86, sxK: 0.28, squash: 0.28, rot: -1,
  },
};
const gardeniaPalette = {
  primary: '#fffdf2', secondary: '#f8f1d8', line: '#b7aa82', center: '#f4d66d', centerLine: '#b28a2c',
  fillA: '#fffdf2', fillB: '#f8f1d8', budFill: '#e9e2c2', highlight: '#ffffff', sepal: '#7ea168', sepalLine: '#3b5537',
};
const gardeniaIcons = buildEntryArt(gardeniaPalette, gardeniaFlowerCfg, 'radial');

/* ───────────────────────── 导出（key 顺序 = SQL sort_order） ───────────────────────── */

export const foliage = {
  cherry_blossom: {
    id: 'cherry_blossom', budType: 'dicot', kind: 'alternate-elliptic-serrate',
    nodes: alternateNodes(5, { start: 0.24, end: 0.72, size: 1, fall: 0.24, phase: 0.4 }),
    elev: (f) => 28 - 8 * f,
    petiole: { len: 9, wOut: 3.4, wIn: 1.6, line: '#3d5a42', inner: '#7fae6d' },
    leaflet: false, thorns: false, closedDeg: -30, restDeg: 8,
    line: '#2f5539', vein: '#2f5f3c',
    base: ['#4b8a55', '#6da962'], lo: ['#3a7047', '#528e58'], hi: ['#c7e6b0', '#e1f4cf'],
  },
  peach_blossom: {
    id: 'peach_blossom', budType: 'dicot', kind: 'alternate-lanceolate-serrate',
    nodes: alternateNodes(5, { start: 0.23, end: 0.73, size: 1, fall: 0.26, phase: 0.9 }),
    elev: (f) => 30 - 8 * f,
    petiole: { len: 8, wOut: 3.2, wIn: 1.5, line: '#3a583f', inner: '#7bab69' },
    leaflet: false, thorns: false, closedDeg: -32, restDeg: 8,
    line: '#2c5036', vein: '#2d5c3a',
    base: ['#4f8c52', '#72aa62'], lo: ['#3c7245', '#589156'], hi: ['#cde8ad', '#e6f6cc'],
  },
  plum_blossom: {
    id: 'plum_blossom', budType: 'dicot', kind: 'alternate-elliptic-serrate-small',
    nodes: alternateNodes(4, { start: 0.24, end: 0.70, size: 1, fall: 0.24, phase: 1.4 }),
    elev: (f) => 26 - 7 * f,
    petiole: { len: 7, wOut: 3.0, wIn: 1.4, line: '#36523c', inner: '#7ca96c' },
    leaflet: false, thorns: false, closedDeg: -28, restDeg: 6,
    line: '#2d4f35', vein: '#335d3d',
    base: ['#457c4a', '#649458'], lo: ['#356440', '#4b7a4c'], hi: ['#bfe0a8', '#d9efc4'],
  },
  camellia: {
    id: 'camellia', budType: 'dicot', kind: 'alternate-leathery-elliptic',
    nodes: alternateNodes(5, { start: 0.22, end: 0.72, size: 1, fall: 0.22, phase: 0.6 }),
    elev: (f) => 26 - 6 * f,
    petiole: { len: 6, wOut: 3.4, wIn: 1.6, line: '#2a4c33', inner: '#6fa35f' },
    leaflet: false, thorns: false, closedDeg: -28, restDeg: 6,
    line: '#1f3f2b', vein: '#244a30',
    base: ['#2f5e3f', '#4c7d52'], lo: ['#234b33', '#3a6645'], hi: ['#a8ce9a', '#cbe5b8'],
  },
  gardenia: {
    id: 'gardenia', budType: 'dicot', kind: 'opposite-leathery-obovate',
    nodes: oppositeNodes(4, { start: 0.24, end: 0.68, size: 1, fall: 0.2, phase: 0.3 }),
    elev: (f) => 26 - 6 * f,
    petiole: { len: 5, wOut: 3.2, wIn: 1.5, line: '#2a4b32', inner: '#74a761' },
    leaflet: false, thorns: false, closedDeg: -30, restDeg: 5,
    line: '#214028', vein: '#275034',
    base: ['#2e5d3c', '#4b7c4c'], lo: ['#224a30', '#396542'], hi: ['#aed39c', '#cde8b9'],
  },
};

export const leafShapes = {
  cherry_blossom: simpleLeaf(36, 18, { teeth: 8, depth: 0.22, alpha: 0.82, q: 0.66 }),
  peach_blossom: simpleLeaf(40, 14, { teeth: 9, depth: 0.20, alpha: 0.78, q: 0.80 }),
  plum_blossom: simpleLeaf(32, 15, { teeth: 7, depth: 0.22, alpha: 0.82, q: 0.72 }),
  camellia: simpleLeaf(34, 17, { teeth: 5, depth: 0.17, alpha: 0.76, q: 0.78, samples: 14 }),
  gardenia: leafProfileD(34, 18, { teeth: 0, alpha: 1.18, q: 0.72, samples: 16 }),
};

export const flowers = {
  cherry_blossom: radialFlower(cherryFlowerCfg),
  peach_blossom: radialFlower(peachFlowerCfg),
  plum_blossom: radialFlower(plumFlowerCfg),
  camellia: radialFlower(camelliaFlowerCfg),
  gardenia: radialFlower(gardeniaFlowerCfg),
};

export const species = {
  cherry_blossom: { name: '樱花', language: '希望 · 纯真', accent: '#f09bb7', ...cherryIcons },
  peach_blossom: { name: '桃花', language: '爱情的俘虏', accent: '#f27f9c', ...peachIcons },
  plum_blossom: { name: '梅花', language: '坚强 · 高洁', accent: '#d9486e', ...plumIcons },
  camellia: { name: '山茶', language: '谦逊 · 理想的爱', accent: '#d84a5a', ...camelliaIcons },
  gardenia: { name: '栀子', language: '永恒的爱 · 约定', accent: '#d8c894', ...gardeniaIcons },
};

export const showcaseCam = {
  cherry_blossom: { scale: 1.92, cy: 135 },
  peach_blossom: { scale: 1.94, cy: 117 },
  plum_blossom: { scale: 1.92, cy: 130 },
  camellia: { scale: 1.82, cy: 131 },
  gardenia: { scale: 1.82, cy: 130 },
};
