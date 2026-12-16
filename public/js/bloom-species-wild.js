/**
 * 你们的花 —— 新增花种模块 ③：野花与三色堇（虞美人 / 波斯菊 / 大丽花 / 三色堇 / 紫罗兰）
 * 每个花种独立：叶形配置、花头 SVG 结构、分层开瓣参数、顶栏迷你图标、赏花镜头。
 * 只依赖 bloom-species-kit.js，不反向引用 bloom.js。
 * 导出 foliage / leafShapes / flowers / species / showcaseCam 五组配置，由 bloom.js 按 SQL sort_order 合并。
 */
import {
  LEAF_LINE, simpleLeaf, leafWithStipules, pinnateLeaf, alternateNodes, oppositeNodes,
  radialFlower, PETAL_PATHS, buildEntryArt, sepalPath, ovoidShellD, shellHtml, coreDisc,
} from './bloom-species-kit.js';

/* ───────────────────────── 1. 虞美人 poppy ───────────────────────── */

const poppyFlowerCfg = {
  calyx: { n: 2, off: 90, path: sepalPath(1.85), fill: '#7f9a68', line: '#3b5337', closedMul: 0.62, shrink: 0.3 },
  layers: [
    {
      n: 4, off: 45, r: 8, sx: 1.5, sy: 1.35, tilt: 18, tiltClosed: -40,
      path: PETAL_PATHS.crinkle, fill: '#ec6a62', line: '#9c3230', delay: 0, span: 0.60, sw: 2.2,
      details: [{ d: 'M-2,-6 C-6,-16 -5,-25 -2,-30', stroke: '#d2554e', w: 1.2 }],
    },
    {
      n: 4, off: 0, r: 4.5, sx: 1.1, sy: 1.12, tilt: 8, tiltClosed: -50,
      path: PETAL_PATHS.crinkle, fill: '#f38a80', line: '#a83e3a', delay: 0.16, span: 0.66, sw: 2.0,
    },
  ],
  core: {
    html: coreDisc(7, '#3b2a4e', '#241633', '#e8d27a', 12, 0.9, 5.4)
      + '<circle cx="0" cy="0" r="2.6" fill="#2a1c3a"/>',
    threshold: 0.36, scale0: 0.22, coreFullK: 0.14, lateK: 0.06,
  },
  shell: {
    html: shellHtml(ovoidShellD(13.2, -38, 9), '#8fa46b', '#3c5234', 'M-3,-12 C-5,-21 -3.4,-30 -1,-36', '#dbeac4')
      + '<path d="M-7,-14 C-9,-20 -8,-28 -4,-33 M7,-14 C9,-20 8,-28 4,-33" fill="none" stroke="#5d7748" stroke-width="1.3" stroke-linecap="round"/>',
    hideAt: 0.20, dy: 4.8, sx0: 0.85, sxK: 0.30, squash: 0.28, rot: 1.6,
  },
};
const poppyPalette = {
  primary: '#ec6a62', secondary: '#f38a80', line: '#9c3230', center: '#3b2a4e', centerLine: '#241633',
  fillA: '#ec6a62', fillB: '#f38a80', budFill: '#c96a62', highlight: '#ffd4c9', sepal: '#7f9a68', sepalLine: '#3b5337',
  budShape: 'round',
};
const poppyIcons = buildEntryArt(poppyPalette, poppyFlowerCfg, 'radial');

/* ───────────────────────── 2. 波斯菊 cosmos ───────────────────────── */

const cosmosFlowerCfg = {
  calyx: { n: 5, off: 0, path: sepalPath(1.15), fill: '#84a06a', line: '#3a5236', closedMul: 0.68, shrink: 0.28 },
  layers: [
    {
      n: 8, off: 0, r: 14, sx: 0.78, sy: 1.0, tilt: 8, tiltClosed: -46,
      path: PETAL_PATHS.broad, fill: '#f6a8c8', line: '#b75480', delay: 0, span: 0.62, sw: 2.1,
      details: [
        { d: 'M0,-5 C-1.4,-15 -1,-24 0,-30', stroke: '#e082a8', w: 1.1 },
        { d: 'M-3,-6 C-8,-14 -10,-20 -11,-26', stroke: '#e592b4', w: 0.9 },
        { d: 'M3,-6 C8,-14 10,-20 11,-26', stroke: '#e592b4', w: 0.9 },
      ],
    },
    {
      n: 6, off: 30, r: 7, sx: 0.62, sy: 0.82, tilt: -2, tiltClosed: -54,
      path: PETAL_PATHS.broad, fill: '#f9c2d8', line: '#bf6589', delay: 0.16, span: 0.66, sw: 1.9,
    },
  ],
  core: {
    html: coreDisc(6.6, '#f4cf58', '#a67a22', '#d9a93a', 8, 1.05, 3.9)
      + '<circle cx="0" cy="0" r="2" fill="#e2b246"/>',
    threshold: 0.36, scale0: 0.22, coreFullK: 0.14, lateK: 0.06,
  },
  shell: {
    html: shellHtml(ovoidShellD(11.2, -35.5, 7), '#92a86f', '#3d5437', 'M-3,-10 C-4.4,-19 -3,-27 -0.8,-32', '#dcebc6')
      + '<path d="M0,-34.5 C3.8,-30 5.2,-23 3.2,-15 C1.6,-20 0,-27 0,-34.5 Z" fill="#f6a8c8"/>',
    hideAt: 0.20, dy: 4.4, sx0: 0.86, sxK: 0.28, squash: 0.28, rot: -1.2,
  },
};
const cosmosPalette = {
  primary: '#f6a8c8', secondary: '#f9c2d8', line: '#b75480', center: '#f4cf58', centerLine: '#a67a22',
  fillA: '#f6a8c8', fillB: '#f9c2d8', budFill: '#e08cae', highlight: '#ffe6f0', sepal: '#84a06a', sepalLine: '#3a5236',
};
const cosmosIcons = buildEntryArt(cosmosPalette, cosmosFlowerCfg, 'radial');

/* ───────────────────────── 3. 大丽花 dahlia ───────────────────────── */

const dahliaFlowerCfg = {
  calyx: { n: 6, off: 0, path: sepalPath(1.4), fill: '#7d9864', line: '#384f33', closedMul: 0.7, shrink: 0.24 },
  layers: [
    {
      n: 12, off: 0, r: 15.5, sx: 0.95, sy: 1.02, tilt: 10, tiltClosed: -52,
      path: PETAL_PATHS.pointed, fill: '#e8557c', line: '#9c2a4a', delay: 0, span: 0.58, sw: 2.1,
      details: [{ d: 'M0,-4 C-1.4,-14 -1,-25 0,-33', stroke: '#cf3f66', w: 1.1 }],
    },
    {
      n: 10, off: 18, r: 9, sx: 0.82, sy: 0.92, tilt: 0, tiltClosed: -58,
      path: PETAL_PATHS.pointed, fill: '#f27b98', line: '#a83457', delay: 0.16, span: 0.64, sw: 2.0,
    },
    {
      n: 8, off: 10, r: 5, sx: 0.68, sy: 0.82, tilt: -6, tiltClosed: -64,
      path: PETAL_PATHS.pointed, fill: '#f79cb2', line: '#b24364', delay: 0.30, span: 0.66, sw: 1.8,
    },
    {
      n: 6, off: 24, r: 2.2, sx: 0.5, sy: 0.68, tilt: -10, tiltClosed: -68,
      path: PETAL_PATHS.pointed, fill: '#fbb9c9', line: '#bb5774', delay: 0.44, span: 0.68, sw: 1.6,
    },
  ],
  core: {
    html: coreDisc(5.4, '#f4cf58', '#a67a22', '#d9a93a', 6, 1.1, 3.3),
    threshold: 0.36, scale0: 0.2, coreFullK: 0.16, lateK: 0.07,
  },
  shell: {
    html: shellHtml(ovoidShellD(12, -37, 8), '#8ea366', '#3c5235', 'M-3,-11 C-4.6,-20 -3.2,-29 -1,-34', '#daeac3')
      + '<path d="M0,-36 C3.8,-31 5.2,-24 3.2,-16 C1.8,-21 0,-28 0,-36 Z" fill="#e8557c"/>',
    hideAt: 0.20, dy: 4.8, sx0: 0.86, sxK: 0.28, squash: 0.28, rot: 1.4,
  },
};
const dahliaPalette = {
  primary: '#e8557c', secondary: '#f27b98', line: '#9c2a4a', center: '#f4cf58', centerLine: '#a67a22',
  fillA: '#e8557c', fillB: '#f27b98', budFill: '#c84a6c', highlight: '#ffe0e8', sepal: '#7d9864', sepalLine: '#384f33',
};
const dahliaIcons = buildEntryArt(dahliaPalette, dahliaFlowerCfg, 'radial');

/* ───────────────────────── 4. 三色堇 pansy ───────────────────────── */

const pansyBlotch = { d: 'M-6,-7 C-2,-13 2,-13 6,-7 C5,-10 2,-12 0,-12 C-2,-12 -5,-10 -6,-7 Z', fill: '#4a2f7a' };
const pansyFlowerCfg = {
  calyx: { n: 5, off: 0, path: sepalPath(1.2), fill: '#7c9966', line: '#37503a', closedMul: 0.68, shrink: 0.26 },
  layers: [
    {
     // 两侧对称：上面两瓣（±36°）偏紫，侧下两瓣（±108°）奶黄带紫晕，最下一瓣（180°）奶黄带深色斑
      n: 5, off: 0, angles: [324, 36, 108, 180, 252],
      r: 11, sx: 1.0, sy: 1.0, tilt: 8, tiltClosed: -48,
      path: PETAL_PATHS.round, fill: '#7c5dce', line: '#4e3a94', delay: 0, span: 0.62, sw: 2.0,
      overrides: {
        0: { fill: '#7c5dce', line: '#4e3a94', r: 11.5, sx: 1.04, sy: 1.04, details: [{ d: 'M0,-4 C-1,-12 -0.6,-20 0,-25', stroke: '#a186e6', w: 1.1 }] },
        1: { fill: '#7c5dce', line: '#4e3a94', r: 11.5, sx: 1.04, sy: 1.04, details: [{ d: 'M0,-4 C-1,-12 -0.6,-20 0,-25', stroke: '#a186e6', w: 1.1 }] },
        2: { fill: '#f6e8ae', line: '#8f74cf', r: 11, sx: 1.0, sy: 1.0, details: [pansyBlotch, { d: 'M-2,-8 C-1,-15 -1,-21 0,-26', stroke: '#c9a64e', w: 1.0 }] },
        3: { fill: '#f4e4a4', line: '#8f74cf', r: 12, sx: 1.06, sy: 0.98, details: [pansyBlotch, { d: 'M0,-5 L0,-25 M0,-5 L-4,-19 M0,-5 L4,-19', stroke: '#c9a64e', w: 0.9 }] },
        4: { fill: '#f6e8ae', line: '#8f74cf', r: 11, sx: 1.0, sy: 1.0, details: [pansyBlotch, { d: 'M2,-8 C1,-15 1,-21 0,-26', stroke: '#c9a64e', w: 1.0 }] },
      },
      details: [{ d: 'M0,-5 C-1,-14 -0.6,-22 0,-27', stroke: '#4a2f7a', w: 1.2 }],
    },
    {
      n: 3, off: 0, angles: [0, 120, 240], r: 4.6, sx: 0.5, sy: 0.56, tilt: -4, tiltClosed: -58,
      path: PETAL_PATHS.round, fill: '#6c50bb', line: '#43307e', delay: 0.16, span: 0.66, sw: 1.7,
      details: [{ d: 'M0,-3 L0,-13', stroke: '#f0cf62', w: 1.4 }],
    },
  ],
  core: {
    html: coreDisc(4.4, '#f4d15c', '#9f7a22', '#c99a35', 5, 0.95, 2.5)
      + '<path d="M0,0 L-2,-3.6 M0,0 L2,-3.6 M0,0 L0,-4.4 M0,0 L-1.2,-4.2 M0,0 L1.2,-4.2" fill="none" stroke="#5a3c92" stroke-width="1" stroke-linecap="round"/>',
    threshold: 0.36, scale0: 0.24, coreFullK: 0.12, lateK: 0.05,
  },
  shell: {
    html: shellHtml(ovoidShellD(11, -35, 7), '#8ea469', '#3b5235', 'M-3,-10 C-4.2,-19 -3,-27 -0.8,-32', '#dbeac4')
      + '<path d="M0,-34.5 C3.6,-30 5,-23 3.2,-15 C1.6,-20 0,-27 0,-34.5 Z" fill="#7c5dce"/>',
    hideAt: 0.20, dy: 4.4, sx0: 0.86, sxK: 0.28, squash: 0.28, rot: -1,
  },
};
const pansyPalette = {
  primary: '#7c5dce', secondary: '#f6e8ae', line: '#4e3a94', center: '#f4d15c', centerLine: '#9f7a22',
  fillA: '#7c5dce', fillB: '#f6e8ae', budFill: '#8f76c9', highlight: '#e9e1ff', sepal: '#7c9966', sepalLine: '#37503a',
};
const pansyIcons = buildEntryArt(pansyPalette, pansyFlowerCfg, 'radial');

/* ───────────────────────── 5. 紫罗兰 violet ───────────────────────── */

const violetFlowerCfg = {
  calyx: { n: 5, off: 0, path: sepalPath(1.15), fill: '#7d9a63', line: '#384f34', closedMul: 0.66, shrink: 0.28 },
  layers: [
    {
      n: 5, off: 0, angles: [324, 36, 108, 180, 252],
      r: 11, sx: 0.92, sy: 1.02, tilt: 8, tiltClosed: -50,
      path: PETAL_PATHS.round, fill: '#7b4bb3', line: '#472a73', delay: 0, span: 0.62, sw: 2.0,
      overrides: {
        0: { fill: '#7b4bb3', line: '#472a73', r: 12, sx: 0.92, sy: 1.1, details: [{ d: 'M0,-4 C-1,-13 -0.6,-22 0,-27', stroke: '#a87ee0', w: 1.1 }] },
        1: { fill: '#7b4bb3', line: '#472a73', r: 12, sx: 0.92, sy: 1.1, details: [{ d: 'M0,-4 C-1,-13 -0.6,-22 0,-27', stroke: '#a87ee0', w: 1.1 }] },
        2: { fill: '#8a5fc2', line: '#4f2f82', r: 11, sx: 1.0, sy: 0.96 },
        3: { fill: '#6f3fa6', line: '#3f2468', r: 12, sx: 1.06, sy: 1.04, details: [{ d: 'M0,-4 L0,-26 M0,-9 L-3.4,-20 M0,-9 L3.4,-20', stroke: '#f2d877', w: 1.0 }] },
        4: { fill: '#8a5fc2', line: '#4f2f82', r: 11, sx: 1.0, sy: 0.96 },
      },
      details: [{ d: 'M0,-5 C-0.8,-14 -0.4,-22 0,-27', stroke: '#3a2466', w: 1.2 }],
    },
    {
      n: 3, off: 0, angles: [0, 120, 240], r: 4.4, sx: 0.46, sy: 0.54, tilt: -4, tiltClosed: -60,
      path: PETAL_PATHS.round, fill: '#a479d6', line: '#5a3a92', delay: 0.16, span: 0.66, sw: 1.6,
    },
  ],
  core: {
    html: coreDisc(4, '#f4d15c', '#9f7a22', '#c99a35', 4, 0.9, 2.2)
      + '<path d="M0,0 L0,-4.4 M0,0 L-1.6,-4 M0,0 L1.6,-4" fill="none" stroke="#4b2d80" stroke-width="1" stroke-linecap="round"/>',
    threshold: 0.36, scale0: 0.24, coreFullK: 0.12, lateK: 0.05,
  },
  shell: {
    html: shellHtml(ovoidShellD(10.6, -35, 7), '#8b9f72', '#3b5237', 'M-3,-10 C-4.2,-19 -3,-27 -0.8,-32', '#d9e8c7')
      + '<path d="M0,-34.5 C3.6,-30 5,-23 3.2,-15 C1.6,-20 0,-27 0,-34.5 Z" fill="#8a5fc2"/>',
    hideAt: 0.20, dy: 4.4, sx0: 0.86, sxK: 0.28, squash: 0.28, rot: 0.8,
  },
};
const violetPalette = {
  primary: '#7b4bb3', secondary: '#8a5fc2', line: '#472a73', center: '#f4d15c', centerLine: '#9f7a22',
  fillA: '#7b4bb3', fillB: '#8a5fc2', budFill: '#6f4aa0', highlight: '#dccbf5', sepal: '#7d9a63', sepalLine: '#384f34',
};
const violetIcons = buildEntryArt(violetPalette, violetFlowerCfg, 'radial');

/* ───────────────────────── 导出（key 顺序 = SQL sort_order） ───────────────────────── */

export const foliage = {
  poppy: {
    id: 'poppy', budType: 'dicot', kind: 'alternate-pinnatisect',
    nodes: alternateNodes(4, { start: 0.22, end: 0.68, size: 1, fall: 0.24, phase: 0.6 }),
    elev: (f) => 28 - 8 * f,
    petiole: { len: 8, wOut: 3.2, wIn: 1.5, line: '#3a5a40', inner: '#7aa668' },
    leaflet: false, thorns: false, closedDeg: -30, restDeg: 9,
    line: '#2f5239', vein: '#305d3c',
    base: ['#6c9a72', '#8bb48c'], lo: ['#548269', '#6f9c78'], hi: ['#c5e2bc', '#def0d4'],
  },
  cosmos: {
    id: 'cosmos', budType: 'dicot', kind: 'opposite-pinnatisect-fine',
    nodes: oppositeNodes(3, { start: 0.24, end: 0.66, size: 1.02, fall: 0.22, phase: 0.4 }),
    elev: (f) => 30 - 8 * f,
    petiole: { len: 7, wOut: 2.8, wIn: 1.4, line: '#35573c', inner: '#76a468' },
    leaflet: false, thorns: false, closedDeg: -28, restDeg: 8,
    line: '#2c4e35', vein: '#30593a',
    base: ['#4f8a54', '#72a865'], lo: ['#3d7246', '#59915a'], hi: ['#c8e6ae', '#e3f4d0'],
  },
  dahlia: {
    id: 'dahlia', budType: 'dicot', kind: 'opposite-pinnate-compound',
    nodes: oppositeNodes(4, { start: 0.22, end: 0.70, size: 1.04, fall: 0.24, phase: 0.8 }),
    elev: (f) => 26 - 7 * f,
    petiole: { len: 9, wOut: 3.4, wIn: 1.6, line: '#315238', inner: '#6e9f60' },
    leaflet: false, thorns: false, closedDeg: -30, restDeg: 8,
    line: '#2a4c33', vein: '#2c583a',
    base: ['#3f7a48', '#5e9a58'], lo: ['#2f6140', '#487c4a'], hi: ['#bfe1a6', '#daf0c4'],
  },
  pansy: {
    id: 'pansy', budType: 'dicot', kind: 'alternate-ovate-crenate-stipulate',
    nodes: alternateNodes(4, { start: 0.18, end: 0.66, size: 1, fall: 0.22, phase: 0.5 }),
    elev: (f) => 32 - 8 * f,
    petiole: { len: 6, wOut: 3.0, wIn: 1.4, line: '#35553a', inner: '#78a868' },
    leaflet: false, thorns: false, closedDeg: -26, restDeg: 8,
    line: '#2d4f36', vein: '#30603d',
    base: ['#4d8652', '#6fa762'], lo: ['#3b6f45', '#569058'], hi: ['#cbe8b0', '#e6f6d4'],
  },
  violet: {
    id: 'violet', budType: 'dicot', kind: 'alternate-ovate-cordate',
    nodes: alternateNodes(4, { start: 0.16, end: 0.62, size: 1, fall: 0.2, phase: 0.9 }),
    elev: (f) => 36 - 8 * f,
    petiole: { len: 7, wOut: 3.2, wIn: 1.5, line: '#33543a', inner: '#76a565' },
    leaflet: false, thorns: false, closedDeg: -28, restDeg: 7,
    line: '#2c4f37', vein: '#2f5e3d',
    base: ['#4b8650', '#6ea860'], lo: ['#396e42', '#538c54'], hi: ['#c4e4ac', '#dff3cd'],
  },
};

export const leafShapes = {
  poppy: pinnateLeaf({
    L: 42, pairs: 3, leafletLen: 17, leafletW: 5.0, spread: 48, rachisW: 2.0,
    leafletOpts: { teeth: 3, depth: 0.30, alpha: 0.7, q: 0.9 },
  }),
  cosmos: pinnateLeaf({
    L: 40, pairs: 4, leafletLen: 14, leafletW: 3.0, spread: 44, rachisW: 1.8,
    leafletOpts: { alpha: 0.6, q: 0.95, teeth: 2, depth: 0.18 },
  }),
  dahlia: pinnateLeaf({
    L: 42, pairs: 3, leafletLen: 18, leafletW: 8.6, spread: 54, rachisW: 2.2,
    leafletOpts: { teeth: 4, depth: 0.2, alpha: 0.82, q: 0.72 },
  }),
  pansy: leafWithStipules(simpleLeaf(27, 15, { teeth: 5, depth: 0.16, alpha: 0.92, q: 0.72 }), { len: 8, wid: 3.8, rot: 66 }),
  violet: simpleLeaf(28, 19, { alpha: 0.96, q: 0.7, teeth: 4, depth: 0.14, heart: 0.18 }),
};

export const flowers = {
  poppy: radialFlower(poppyFlowerCfg),
  cosmos: radialFlower(cosmosFlowerCfg),
  dahlia: radialFlower(dahliaFlowerCfg),
  pansy: radialFlower(pansyFlowerCfg),
  violet: radialFlower(violetFlowerCfg),
};

export const species = {
  poppy: { name: '虞美人', language: '安慰 · 遗忘', accent: '#e06058', ...poppyIcons },
  cosmos: { name: '波斯菊', language: '少女的纯情', accent: '#ef90b9', ...cosmosIcons },
  dahlia: { name: '大丽花', language: '华丽 · 大吉大利', accent: '#e04f75', ...dahliaIcons },
  pansy: { name: '三色堇', language: '思念 · 快乐', accent: '#8b6ad4', ...pansyIcons },
  violet: { name: '紫罗兰', language: '永恒的美与爱', accent: '#7a4bb2', ...violetIcons },
};

export const showcaseCam = {
  poppy: { scale: 1.78, cy: 123 },
  cosmos: { scale: 1.80, cy: 133 },
  dahlia: { scale: 1.80, cy: 128 },
  pansy: { scale: 1.84, cy: 139 },
  violet: { scale: 1.86, cy: 134 },
};
