/**
 * 你们的花 —— 新增花种模块 ⑤：优雅花型（鸢尾 / 马蹄莲 / 木棉 / 勿忘我 / 满天星）
 * 每个花种独立：叶形配置、花头 SVG 结构、分层开瓣参数、顶栏迷你图标、赏花镜头。
 * 只依赖 bloom-species-kit.js，不反向引用 bloom.js。
 * 导出 foliage / leafShapes / flowers / species / showcaseCam 五组配置，由 bloom.js 按 SQL sort_order 合并。
 */
import {
  LEAF_LINE, simpleLeaf, leafProfileD, palmateLeaf, composeLeaf, alternateNodes, oppositeNodes, basalNodes,
  radialFlower, spikeFlower, PETAL_PATHS, buildEntryArt,
  sepalPath, ovoidShellD, shellHtml, coreDisc,
} from './bloom-species-kit.js';

/* ───────────────────────── 1. 鸢尾 iris ───────────────────────── */

const irisFlowerCfg = {
  layers: [
    {
      // 外轮 3 枚垂瓣（falls）：60° / 180° / 300°，向下外展，带黄色须毛
      n: 3, off: 0, angles: [60, 180, 300], r: 13, sx: 1.35, sy: 1.02, tilt: 24, tiltClosed: -36,
      path: PETAL_PATHS.spatulate, fill: '#7a5fc9', line: '#40307f', delay: 0, span: 0.62, sw: 2.2,
      details: [
        { d: 'M0,-4 C-1.6,-14 -1,-24 0,-32', stroke: '#5d43ad', w: 1.2 },
        { d: 'M0,-3 C-0.8,-9 0,-14 0,-18', stroke: '#f2d15c', w: 2.6 },
      ],
    },
    {
      // 内轮 3 枚旗瓣（standards）：0° / 120° / 240°，向上直立
      n: 3, off: 0, angles: [0, 120, 240], r: 7, sx: 0.86, sy: 0.86, tilt: -16, tiltClosed: -58,
      path: PETAL_PATHS.pointed, fill: '#9a82de', line: '#4c3a94', delay: 0.16, span: 0.66, sw: 2.0,
      details: [{ d: 'M0,-4 C-0.8,-14 -0.4,-22 0,-28', stroke: '#b8a4ee', w: 1.1 }],
    },
  ],
  core: {
    html: '<path d="M0,0 L0,-12 M0,0 L-4,-10 M0,0 L4,-10 M0,0 L-2.4,-12 M0,0 L2.4,-12" fill="none" stroke="#f2d15c" stroke-width="2" stroke-linecap="round"/>'
      + '<circle cx="0" cy="0" r="3.4" fill="#f4d66d" stroke="#a8842a" stroke-width="1.1"/>',
    threshold: 0.36, scale0: 0.22, coreFullK: 0.14, lateK: 0.06,
  },
  shell: {
    html: shellHtml(ovoidShellD(10.6, -38, 8), '#8f9f73', '#3f563a', 'M-3,-11 C-4.4,-20 -3,-29 -0.8,-34', '#d9e7c8')
      + '<path d="M0,-36.5 C4,-31 5.4,-23 3.2,-15 C1.6,-21 0,-28 0,-36.5 Z" fill="#9a82de"/>',
    hideAt: 0.20, dy: 4.4, sx0: 0.86, sxK: 0.28, squash: 0.26, rot: 0.8,
  },
};
const irisPalette = {
  primary: '#7a5fc9', secondary: '#9a82de', line: '#40307f', center: '#f2d15c', centerLine: '#a8842a',
  fillA: '#7a5fc9', fillB: '#9a82de', budFill: '#7358bd', highlight: '#e2d6ff', sepal: '#8f9f73', sepalLine: '#3f563a',
  budShape: 'slim',
};
const irisIcons = buildEntryArt(irisPalette, irisFlowerCfg, 'radial');

/* ───────────────────────── 2. 马蹄莲 calla_lily ───────────────────────── */

const callaLilyFlowerCfg = {
  layers: [
    {
      n: 1, off: 0, angles: [0], r: 8, sx: 1.02, sy: 1.02, tilt: 10, tiltClosed: -34,
      path: PETAL_PATHS.calla, fill: '#fffdf4', line: '#b9ad85', delay: 0, span: 0.62, sw: 2.2,
      details: [{ d: 'M0,-6 C-6,-14 -8,-24 -5,-34', stroke: '#ece4c8', w: 1.4 }],
    },
    {
      n: 1, off: 0, angles: [0], r: 4, sx: 0.78, sy: 0.85, tilt: 2, tiltClosed: -44,
      path: PETAL_PATHS.calla, fill: '#f4edd8', line: '#b3a87f', delay: 0.16, span: 0.66, sw: 1.9,
    },
  ],
  core: {
    html: '<path d="M0,0 C-3.2,-10 -2.8,-24 0,-36" fill="none" stroke="#a98422" stroke-width="7.2" stroke-linecap="round"/>'
      + '<path d="M0,0 C-2.6,-10 -2.2,-24 0,-36" fill="none" stroke="#f4d15c" stroke-width="4.6" stroke-linecap="round"/>'
      + '<circle cx="0" cy="-7" r="1" fill="#c99a35"/><circle cx="0" cy="-14" r="1" fill="#c99a35"/>'
      + '<circle cx="0" cy="-21" r="1" fill="#c99a35"/><circle cx="0" cy="-28" r="1" fill="#c99a35"/>',
    threshold: 0.36, scale0: 0.2, coreFullK: 0.16, lateK: 0.07,
  },
  shell: {
    html: shellHtml(ovoidShellD(12, -38, 8), '#8ea468', '#3c5336', 'M-3,-12 C-4.6,-21 -3.2,-30 -1,-35', '#d9eac3')
      + '<path d="M0,-37 C4,-32 5.4,-24 3.2,-16 C1.6,-22 0,-29 0,-37 Z" fill="#fffdf4"/>',
    hideAt: 0.20, dy: 4.6, sx0: 0.86, sxK: 0.28, squash: 0.28, rot: -1,
  },
};
const callaLilyPalette = {
  primary: '#fffdf4', secondary: '#f4edd8', line: '#b9ad85', center: '#f4d15c', centerLine: '#a98422',
  fillA: '#fffdf4', fillB: '#f4edd8', budFill: '#e6e1c6', highlight: '#ffffff', sepal: '#8ea468', sepalLine: '#3c5336',
};
const callaLilyIcons = buildEntryArt(callaLilyPalette, callaLilyFlowerCfg, 'calla', { bloomY: 28.5, bloomS: 0.78, normalize: false });

/* ───────────────────────── 3. 木棉 kapok ───────────────────────── */

function kapokCoreHtml() {
  let s = '<circle cx="0" cy="0" r="4" fill="#f4cf58" stroke="#a67a22" stroke-width="1.2"/>';
  for (let i = 0; i < 11; i++) {
    const a = -70 + i * 14;
    const rad = (a * Math.PI) / 180;
    const dx = Math.sin(rad) * 22;
    const dy = -Math.cos(rad) * 22;
    s += `<path d="M0,-2 L${(dx * 0.5).toFixed(1)},${(dy * 0.5).toFixed(1)} L${dx.toFixed(1)},${dy.toFixed(1)}" fill="none" stroke="#f2c94e" stroke-width="2" stroke-linecap="round"/>`
      + `<circle cx="${dx.toFixed(1)}" cy="${dy.toFixed(1)}" r="1.6" fill="#e0a92c"/>`;
  }
  return s;
}
const kapokFlowerCfg = {
  calyx: { n: 3, off: 60, path: sepalPath(1.9), fill: '#7f9a64', line: '#3a5134', closedMul: 0.66, shrink: 0.22 },
  layers: [
    {
      n: 5, off: 0, r: 15, sx: 1.32, sy: 0.98, tilt: 22, tiltClosed: -44,
      path: PETAL_PATHS.broad, fill: '#e8563c', line: '#96301f', delay: 0, span: 0.62, sw: 2.3,
      details: [
        { d: 'M0,-6 C-3,-17 -2,-28 0,-34', stroke: '#c8402c', w: 1.4 },
        { d: 'M-3,-8 C-10,-14 -14,-20 -15,-25', stroke: '#d24a34', w: 1.0 },
        { d: 'M3,-8 C10,-14 14,-20 15,-25', stroke: '#d24a34', w: 1.0 },
      ],
    },
    {
      n: 5, off: 36, r: 6.5, sx: 0.92, sy: 0.88, tilt: 8, tiltClosed: -54,
      path: PETAL_PATHS.broad, fill: '#f06a48', line: '#a43924', delay: 0.16, span: 0.66, sw: 2.0,
    },
    {
      n: 5, off: 18, r: 2.6, sx: 0.58, sy: 0.62, tilt: -4, tiltClosed: -62,
      path: PETAL_PATHS.broad, fill: '#f58766', line: '#ad432b', delay: 0.30, span: 0.68, sw: 1.8,
    },
  ],
  core: {
    html: kapokCoreHtml(),
    threshold: 0.36, scale0: 0.16, coreFullK: 0.18, lateK: 0.08,
  },
  shell: {
    html: shellHtml(ovoidShellD(13.2, -39, 8), '#8da066', '#3b5134', 'M-3,-12 C-4.8,-21 -3.4,-30 -1,-36', '#dae9c2')
      + '<path d="M0,-37 C4.2,-31 5.6,-22 3.2,-14 C1.6,-20 0,-29 0,-37 Z" fill="#e8563c"/>'
      + '<path d="M-8,-9 C-5,-2 5,-2 8,-9" fill="none" stroke="#5c7546" stroke-width="1.6" stroke-linecap="round"/>',
    hideAt: 0.20, dy: 5.0, sx0: 0.85, sxK: 0.30, squash: 0.28, rot: 1.4,
  },
};
const kapokPalette = {
  primary: '#e8563c', secondary: '#f06a48', line: '#96301f', center: '#f4cf58', centerLine: '#a67a22',
  fillA: '#e8563c', fillB: '#f06a48', budFill: '#c44a34', highlight: '#ffd4c4', sepal: '#7f9a64', sepalLine: '#3a5134',
};
const kapokIcons = buildEntryArt(kapokPalette, kapokFlowerCfg, 'radial');

/* ───────────────────────── 4. 勿忘我 forget_me_not ───────────────────────── */

const forgetTiers = [
  { x: 0, y: 0, s: 1, delay: 0, florets: [{ x: 0, y: 2, s: 1, rot: 0 }, { x: -11, y: 5, s: 0.92, rot: 24 }] },
  { x: 0, y: 0, s: 1, delay: 0.07, florets: [{ x: 11, y: 3, s: 0.94, rot: -22 }, { x: -6, y: -4, s: 0.9, rot: 18 }] },
  { x: 0, y: 0, s: 1, delay: 0.14, florets: [{ x: 6, y: -6, s: 0.88, rot: -16 }, { x: -12, y: -2, s: 0.84, rot: 26 }] },
  { x: 0, y: 0, s: 1, delay: 0.21, florets: [{ x: 2, y: -12, s: 0.82, rot: -8 }, { x: 12, y: -8, s: 0.78, rot: -26 }] },
  { x: 0, y: 0, s: 1, delay: 0.28, florets: [{ x: -6, y: -14, s: 0.76, rot: 20 }, { x: -13, y: -10, s: 0.7, rot: 30 }] },
];
const forgetFlowerCfg = {
  calyx: { n: 5, off: 0, path: sepalPath(1.05), fill: '#7e9e69', line: '#38513b', closedMul: 0.68, shrink: 0.26 },
  tiers: forgetTiers,
  layers: [
    {
      n: 5, off: 0, r: 1.6, sx: 0.34, sy: 0.4, tilt: 8, tiltClosed: -42,
      path: PETAL_PATHS.round, fill: '#7eb2ee', line: '#3f6bb0', delay: 0, span: 0.62, sw: 1.6,
      details: [{ d: 'M0,-2 C-0.8,-6 -0.4,-10 0,-12', stroke: '#5e8fcb', w: 0.9 }],
    },
    {
      n: 5, off: 36, r: 0.5, sx: 0.2, sy: 0.26, tilt: 0, tiltClosed: -48,
      path: PETAL_PATHS.round, fill: '#c9e0f7', line: '#5580bd', delay: 0.16, span: 0.66, sw: 1.3,
    },
  ],
  core: {
    html: coreDisc(3, '#f4d15c', '#9f7a22', '#c99a35', 5, 0.7, 1.7),
    threshold: 0.36, scale0: 0.26, coreFullK: 0.12, lateK: 0.05,
  },
  shell: {
    html: shellHtml(ovoidShellD(11, -35, 7), '#90a56c', '#3d5337', 'M-3,-10 C-4.4,-19 -3,-27 -0.8,-32', '#d9eac4')
      + '<path d="M0,-34.5 C3.8,-30 5.2,-23 3.2,-15 C1.6,-20 0,-27 0,-34.5 Z" fill="#7eb2ee"/>',
    hideAt: 0.20, dy: 4.2, sx0: 0.86, sxK: 0.28, squash: 0.26, rot: -1,
  },
};
const forgetPalette = {
  primary: '#7eb2ee', secondary: '#c9e0f7', line: '#3f6bb0', center: '#f4d15c', centerLine: '#9f7a22',
  fillA: '#7eb2ee', fillB: '#c9e0f7', budFill: '#7aa6d8', highlight: '#e9f3ff', sepal: '#7e9e69', sepalLine: '#38513b',
};
const forgetIcons = buildEntryArt(forgetPalette, forgetFlowerCfg, 'cluster');

/* ───────────────────────── 5. 满天星 baby_breath ───────────────────────── */

const babyTiers = [
  { x: 0, y: 0, s: 1, delay: 0, florets: [{ x: -13, y: 6, s: 0.86, rot: -20 }, { x: 4, y: 9, s: 0.82, rot: 10 }] },
  { x: 0, y: 0, s: 1, delay: 0.06, florets: [{ x: 13, y: 4, s: 0.88, rot: 22 }, { x: -5, y: -2, s: 0.84, rot: -8 }] },
  { x: 0, y: 0, s: 1, delay: 0.12, florets: [{ x: 8, y: -8, s: 0.86, rot: 16 }, { x: -14, y: -6, s: 0.78, rot: -24 }] },
  { x: 0, y: 0, s: 1, delay: 0.18, florets: [{ x: -2, y: -13, s: 0.82, rot: -4 }, { x: 15, y: -14, s: 0.74, rot: 28 }] },
  { x: 0, y: 0, s: 1, delay: 0.24, florets: [{ x: -9, y: -19, s: 0.76, rot: -18 }, { x: 3, y: -23, s: 0.7, rot: 6 }] },
  { x: 0, y: 0, s: 1, delay: 0.30, florets: [{ x: -3, y: -29, s: 0.62, rot: -10 }] },
];
const babyFlowerCfg = {
  calyx: { n: 4, off: 0, path: sepalPath(1.0), fill: '#86a06b', line: '#3a5236', closedMul: 0.68, shrink: 0.26 },
  tiers: babyTiers,
  layers: [
    {
      n: 6, off: 0, r: 1.2, sx: 0.3, sy: 0.34, tilt: 8, tiltClosed: -42,
      path: PETAL_PATHS.wing, fill: '#fffef8', line: '#bfb998', delay: 0, span: 0.62, sw: 1.4,
    },
    {
      n: 5, off: 36, r: 0.4, sx: 0.18, sy: 0.22, tilt: 0, tiltClosed: -48,
      path: PETAL_PATHS.wing, fill: '#f6f1de', line: '#c4be9e', delay: 0.16, span: 0.66, sw: 1.1,
    },
  ],
  core: {
    html: coreDisc(2.6, '#f2dc8a', '#a88a3a', '#c9b25e', 4, 0.55, 1.4),
    threshold: 0.36, scale0: 0.26, coreFullK: 0.12, lateK: 0.05,
  },
  shell: {
    html: shellHtml(ovoidShellD(10, -34, 7), '#93a86f', '#3e5438', 'M-3,-10 C-4.2,-18 -3,-26 -0.8,-31', '#dcebc6')
      + '<path d="M0,-33.5 C3.6,-29 4.8,-22 3,-15 C1.6,-20 0,-26 0,-33.5 Z" fill="#fffef8"/>',
    hideAt: 0.20, dy: 4.2, sx0: 0.86, sxK: 0.28, squash: 0.26, rot: 1,
  },
};
const babyPalette = {
  primary: '#fffef8', secondary: '#f6f1de', line: '#bfb998', center: '#f2dc8a', centerLine: '#a88a3a',
  fillA: '#fffef8', fillB: '#f6f1de', budFill: '#e8e4cd', highlight: '#ffffff', sepal: '#86a06b', sepalLine: '#3a5236',
};
const babyIcons = buildEntryArt(babyPalette, babyFlowerCfg, 'cluster');

/* ───────────────────────── 导出（key 顺序 = SQL sort_order） ───────────────────────── */

export const foliage = {
  iris: {
    id: 'iris', budType: 'monocot', kind: 'basal-ensiform-fan',
    nodes: basalNodes([
      { frac: 0.10, side: 1, size: 0.86, ph: 0.3 },
      { frac: 0.14, side: -1, size: 1.0, ph: 1.6 },
      { frac: 0.18, side: 1, size: 0.94, ph: 2.8 },
      { frac: 0.22, side: -1, size: 0.88, ph: 4.0 },
      { frac: 0.26, side: 1, size: 0.78, ph: 1.0 },
    ]),
    elev: (f) => 68 - 14 * f,
    petiole: { len: 0, wOut: 0, wIn: 0, line: '#365f4a', inner: '#84b299' },
    leaflet: false, thorns: false, sheath: true, closedDeg: -16, restDeg: 8,
    line: '#335c47', vein: '#457560',
    base: ['#558f73', '#74aa8d'], lo: ['#417a63', '#5e957c'], hi: ['#c6e8d5', '#dff5e8'],
  },
  calla_lily: {
    id: 'calla_lily', budType: 'monocot', kind: 'basal-sagittate',
    nodes: basalNodes([
      { frac: 0.14, side: 1, size: 0.94, ph: 0.4 },
      { frac: 0.18, side: -1, size: 1.0, ph: 2.0 },
      { frac: 0.24, side: 1, size: 0.82, ph: 3.3 },
    ]),
    elev: (f) => 50 - 10 * f,
    petiole: { len: 10, wOut: 3.2, wIn: 1.5, line: '#2f5a3f', inner: '#74ab74' },
    leaflet: false, thorns: false, closedDeg: -24, restDeg: 10,
    line: '#2a523a', vein: '#356a49',
    base: ['#44895a', '#66a871'], lo: ['#34714a', '#4e8f5e'], hi: ['#c2e8c8', '#ddf5df'],
  },
  kapok: {
    id: 'kapok', budType: 'dicot', kind: 'alternate-palmate-compound',
    nodes: alternateNodes(4, { start: 0.24, end: 0.72, size: 1.04, fall: 0.24, phase: 0.5 }),
    elev: (f) => 24 - 6 * f,
    petiole: { len: 14, wOut: 4.0, wIn: 1.8, line: '#315136', inner: '#6f9f5c' },
    leaflet: false, thorns: false, closedDeg: -32, restDeg: 9,
    line: '#284a31', vein: '#2c5638',
    base: ['#407c49', '#619b58'], lo: ['#306343', '#4b804c'], hi: ['#bfe1a4', '#d9f0c5'],
  },
  forget_me_not: {
    id: 'forget_me_not', budType: 'dicot', kind: 'alternate-lanceolate',
    nodes: alternateNodes(5, { start: 0.20, end: 0.68, size: 1, fall: 0.22, phase: 0.7 }),
    elev: (f) => 34 - 8 * f,
    petiole: { len: 5, wOut: 2.6, wIn: 1.3, line: '#35553b', inner: '#79a867' },
    leaflet: false, thorns: false, closedDeg: -26, restDeg: 8,
    line: '#2d4e35', vein: '#315f3c',
    base: ['#4e8752', '#70a862'], lo: ['#3c7045', '#579157'], hi: ['#cde8b0', '#e7f6d3'],
  },
  baby_breath: {
    id: 'baby_breath', budType: 'dicot', kind: 'opposite-filiform',
    nodes: oppositeNodes(4, { start: 0.18, end: 0.66, size: 1, fall: 0.22, phase: 0.4 }),
    elev: (f) => 40 - 8 * f,
    petiole: { len: 0, wOut: 0, wIn: 0, line: '#4a6a50', inner: '#9cb9a0' },
    leaflet: false, thorns: false, closedDeg: -18, restDeg: 8,
    line: '#42614a', vein: '#51735a',
    base: ['#789a7c', '#92b093'], lo: ['#63856a', '#7d9d81'], hi: ['#d3e6d5', '#e8f4e9'],
  },
};

export const leafShapes = {
  iris: simpleLeaf(48, 6.5, { alpha: 0.5, q: 1.05, samples: 12 }),
  calla_lily: composeLeaf([
    { shape: leafProfileD(34, 15, { alpha: 0.72, q: 0.85, samples: 12 }) },
    { shape: leafProfileD(12, 5.2, { alpha: 0.85, q: 0.8, samples: 8 }), tx: 0, ty: 0, rot: 148 },
    { shape: leafProfileD(12, 5.2, { alpha: 0.85, q: 0.8, samples: 8 }), tx: 0, ty: 0, rot: -148 },
  ]),
  kapok: palmateLeaf({
    n: 5, leafletLen: 24, leafletW: 8.5, spread: 74, petioleLen: 0,
    leafletOpts: { alpha: 0.78, q: 0.72, samples: 10 },
  }),
  forget_me_not: simpleLeaf(30, 9, { alpha: 0.62, q: 0.95, samples: 12 }),
  baby_breath: simpleLeaf(30, 2.6, { alpha: 0.5, q: 1.0, samples: 10 }),
};

export const flowers = {
  iris: radialFlower(irisFlowerCfg),
  calla_lily: radialFlower(callaLilyFlowerCfg),
  kapok: radialFlower(kapokFlowerCfg),
  forget_me_not: spikeFlower(forgetFlowerCfg),
  baby_breath: spikeFlower(babyFlowerCfg),
};

export const species = {
  iris: { name: '鸢尾', language: '想念你', accent: '#6f55bd', ...irisIcons },
  calla_lily: { name: '马蹄莲', language: '纯洁无瑕', accent: '#c9bd92', ...callaLilyIcons },
  kapok: { name: '木棉', language: '珍惜身边的人', accent: '#d84c32', ...kapokIcons },
  forget_me_not: { name: '勿忘我', language: '永恒的记忆', accent: '#6fa3e0', ...forgetIcons },
  baby_breath: { name: '满天星', language: '清纯 · 关怀', accent: '#c4bea0', ...babyIcons },
};

export const showcaseCam = {
  iris: { scale: 1.78, cy: 126 },
  calla_lily: { scale: 1.86, cy: 148 },
  kapok: { scale: 1.84, cy: 130 },
  forget_me_not: { scale: 1.82, cy: 150 },
  baby_breath: { scale: 1.84, cy: 148 },
};
