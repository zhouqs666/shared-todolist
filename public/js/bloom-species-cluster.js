/**
 * 你们的花 —— 新增花种模块 ④：穗状与簇生（薰衣草 / 铃兰 / 风信子 / 茉莉 / 桂花）
 * 每个花种独立：叶形配置、花头 SVG 结构、分层开瓣参数、顶栏迷你图标、赏花镜头。
 * 只依赖 bloom-species-kit.js，不反向引用 bloom.js。
 * 导出 foliage / leafShapes / flowers / species / showcaseCam 五组配置，由 bloom.js 按 SQL sort_order 合并。
 */
import {
  LEAF_LINE, simpleLeaf, alternateNodes, oppositeNodes, basalNodes,
  spikeFlower, ringFlorets, PETAL_PATHS, buildEntryArt,
  sepalPath, ovoidShellD, shellHtml, coreDisc,
} from './bloom-species-kit.js';

/* ───────────────────────── 1. 薰衣草 lavender ───────────────────────── */

const lavenderTiers = [
  { x: 0, y: 8, s: 1, delay: 0, florets: [{ x: -5, y: 0, s: 0.95, rot: -18 }, { x: 5, y: 1, s: 0.95, rot: 18 }, { x: 0, y: 3, s: 0.9, rot: 0 }] },
  { x: 0, y: 0, s: 1, delay: 0.08, florets: [{ x: -6, y: -1, s: 1.0, rot: -20 }, { x: 6, y: 0, s: 1.0, rot: 20 }] },
  { x: 0, y: -8, s: 1, delay: 0.16, florets: [{ x: -5, y: 0, s: 0.94, rot: -18 }, { x: 5, y: -1, s: 0.94, rot: 18 }, { x: 0, y: 1, s: 0.9, rot: 0 }] },
  { x: 0, y: -16, s: 1, delay: 0.24, florets: [{ x: -4.4, y: 0, s: 0.86, rot: -16 }, { x: 4.4, y: -1, s: 0.86, rot: 16 }] },
  { x: 0, y: -23.5, s: 1, delay: 0.32, florets: [{ x: -3.4, y: 0, s: 0.76, rot: -14 }, { x: 3.4, y: -0.8, s: 0.76, rot: 14 }] },
  { x: 0, y: -30, s: 1, delay: 0.40, florets: [{ x: 0, y: 0, s: 0.66, rot: 0 }] },
];
const lavenderFlowerCfg = {
  tiers: lavenderTiers,
  layers: [
    {
      n: 4, off: 0, r: 2.4, sx: 0.34, sy: 0.42, tilt: 6, tiltClosed: -36,
      path: PETAL_PATHS.fan, fill: '#8f7dd2', line: '#51418c', delay: 0, span: 0.62, sw: 1.4,
    },
    {
      n: 4, off: 45, r: 0.8, sx: 0.24, sy: 0.30, tilt: 0, tiltClosed: -42,
      path: PETAL_PATHS.fan, fill: '#b2a2e6', line: '#5f4e9c', delay: 0.16, span: 0.66, sw: 1.2,
    },
  ],
  core: {
    html: '<circle cx="-3" cy="2" r="1.4" fill="#e9d98a"/><circle cx="3.4" cy="-5" r="1.3" fill="#e9d98a"/><circle cx="0" cy="6.4" r="1.3" fill="#efe2a0"/>',
    threshold: 0.36, scale0: 0.3, coreFullK: 0.1, lateK: 0.05,
  },
  shell: {
    html: shellHtml(ovoidShellD(9.6, -43, 10), '#8e9a84', '#42573f', 'M-2.6,-14 C-4,-24 -3,-34 -0.8,-41', '#d3e0cd')
      + '<path d="M0,-41 C3.4,-33 4.4,-18 2.4,-6 C0.6,-18 0,-30 0,-41 Z" fill="#8f7dd2"/>',
    hideAt: 0.20, dy: 4.0, sx0: 0.88, sxK: 0.24, squash: 0.22, rot: -1,
  },
};
const lavenderPalette = {
  primary: '#8f7dd2', secondary: '#b2a2e6', line: '#51418c', center: '#e9d98a', centerLine: '#9a8a4a',
  fillA: '#8f7dd2', fillB: '#b2a2e6', budFill: '#7f70bd', highlight: '#e6ddff', sepal: '#8e9a84', sepalLine: '#42573f',
};
const lavenderIcons = buildEntryArt(lavenderPalette, lavenderFlowerCfg, 'spike');

/* ───────────────────────── 2. 铃兰 lily_of_the_valley ───────────────────────── */

const lilyValleyTiers = [
  { x: 0, y: 0, s: 1, delay: 0, florets: [{ x: 6, y: 2, s: 1.0, rot: 196 }] },
  { x: 0, y: 0, s: 1, delay: 0.08, florets: [{ x: -4, y: -5, s: 0.94, rot: 168 }] },
  { x: 0, y: 0, s: 1, delay: 0.16, florets: [{ x: 7, y: -12, s: 0.9, rot: 190 }] },
  { x: 0, y: 0, s: 1, delay: 0.24, florets: [{ x: -3, y: -19, s: 0.82, rot: 172 }] },
  { x: 0, y: 0, s: 1, delay: 0.32, florets: [{ x: 5, y: -26, s: 0.74, rot: 186 }] },
];
const lilyValleyFlowerCfg = {
  tiers: lilyValleyTiers,
  layers: [
    {
      n: 5, off: 0, r: 3.2, sx: 0.46, sy: 0.54, tilt: -8, tiltClosed: -36,
      path: PETAL_PATHS.bell, fill: '#fffdf5', line: '#b3b08c', delay: 0, span: 0.62, sw: 1.5,
    },
    {
      n: 5, off: 36, r: 1.2, sx: 0.32, sy: 0.40, tilt: -4, tiltClosed: -42,
      path: PETAL_PATHS.bell, fill: '#f4efd9', line: '#bab68f', delay: 0.16, span: 0.66, sw: 1.3,
    },
  ],
  core: {
    html: '<circle cx="0" cy="3" r="1.7" fill="#f2d98a"/><circle cx="0" cy="-3.4" r="1.4" fill="#f2d98a"/>',
    threshold: 0.36, scale0: 0.3, coreFullK: 0.1, lateK: 0.05,
  },
  shell: {
    html: shellHtml(ovoidShellD(8, -35, 8), '#9aa77c', '#465b3e', 'M-2.4,-11 C-3.6,-19 -2.6,-27 -0.8,-33', '#dce8cd')
      + '<path d="M0,-33 C3,-27 3.8,-16 2,-7 C0.6,-16 0,-25 0,-33 Z" fill="#fffdf5"/>',
    hideAt: 0.20, dy: 4.0, sx0: 0.88, sxK: 0.24, squash: 0.24, rot: 1.2,
  },
};
const lilyValleyPalette = {
  primary: '#fffdf5', secondary: '#f4efd9', line: '#b3b08c', center: '#f2d98a', centerLine: '#a8842a',
  fillA: '#fffdf5', fillB: '#f4efd9', budFill: '#e6e3c8', highlight: '#ffffff', sepal: '#9aa77c', sepalLine: '#465b3e',
};
const lilyValleyIcons = buildEntryArt(lilyValleyPalette, lilyValleyFlowerCfg, 'spike');

/* ───────────────────────── 3. 风信子 hyacinth ───────────────────────── */

const hyacinthTiers = [
  { x: 0, y: 9, s: 1, delay: 0, florets: ringFlorets(5, 6.5, 0.95, 0.2, 15) },
  { x: 0, y: 1, s: 1, delay: 0.08, florets: ringFlorets(5, 6.2, 0.98, 0.8, 21) },
  { x: 0, y: -7, s: 1, delay: 0.16, florets: ringFlorets(4, 5.4, 0.92, 0.4, 27) },
  { x: 0, y: -15, s: 1, delay: 0.24, florets: ringFlorets(4, 4.6, 0.84, 1.1, 33) },
  { x: 0, y: -22, s: 1, delay: 0.32, florets: ringFlorets(3, 3.6, 0.74, 0.5, 40) },
  { x: 0, y: -28, s: 1, delay: 0.38, florets: ringFlorets(2, 1.8, 0.62, 0.3, 46) },
];
const hyacinthFlowerCfg = {
  tiers: hyacinthTiers,
  layers: [
    {
      n: 6, off: 0, r: 2.4, sx: 0.30, sy: 0.36, tilt: 6, tiltClosed: -38,
      path: PETAL_PATHS.pointed, fill: '#9d7ae0', line: '#513a8a', delay: 0, span: 0.60, sw: 1.3,
    },
    {
      n: 6, off: 30, r: 0.8, sx: 0.22, sy: 0.28, tilt: 0, tiltClosed: -44,
      path: PETAL_PATHS.pointed, fill: '#b99eea', line: '#5e46a0', delay: 0.16, span: 0.66, sw: 1.1,
    },
  ],
  core: {
    html: '<circle cx="0" cy="3" r="1.8" fill="#e9d98a"/><circle cx="0" cy="-4" r="1.4" fill="#e9d98a"/>',
    threshold: 0.36, scale0: 0.3, coreFullK: 0.1, lateK: 0.05,
  },
  shell: {
    html: shellHtml(ovoidShellD(11.6, -46, 11), '#93a17a', '#435a3c', 'M-3,-15 C-4.6,-26 -3.4,-37 -1,-43', '#d8e7c8')
      + '<path d="M0,-44 C4,-35 4.8,-20 2.4,-7 C0.8,-20 0,-32 0,-44 Z" fill="#9d7ae0"/>',
    hideAt: 0.20, dy: 4.2, sx0: 0.88, sxK: 0.24, squash: 0.24, rot: -0.8,
  },
};
const hyacinthPalette = {
  primary: '#9d7ae0', secondary: '#b99eea', line: '#513a8a', center: '#e9d98a', centerLine: '#9a8a4a',
  fillA: '#9d7ae0', fillB: '#b99eea', budFill: '#8b68cc', highlight: '#e8ddff', sepal: '#93a17a', sepalLine: '#435a3c',
};
const hyacinthIcons = buildEntryArt(hyacinthPalette, hyacinthFlowerCfg, 'spike');

/* ───────────────────────── 4. 茉莉 jasmine ───────────────────────── */

const jasmineTiers = [
  { x: 0, y: 0, s: 1, delay: 0, florets: [{ x: 0, y: 0, s: 1, rot: 0 }] },
  { x: 0, y: 0, s: 1, delay: 0.08, florets: [{ x: -10, y: 3, s: 0.9, rot: 20 }] },
  { x: 0, y: 0, s: 1, delay: 0.14, florets: [{ x: 10, y: 3, s: 0.9, rot: -20 }] },
  { x: 0, y: 0, s: 1, delay: 0.20, florets: [{ x: -6, y: -8, s: 0.84, rot: 28 }] },
  { x: 0, y: 0, s: 1, delay: 0.26, florets: [{ x: 6, y: -8, s: 0.84, rot: -28 }] },
];
const jasmineFlowerCfg = {
  calyx: { n: 5, off: 0, path: sepalPath(1.1), fill: '#7fa069', line: '#38533a', closedMul: 0.68, shrink: 0.26 },
  tiers: jasmineTiers,
  layers: [
    {
      n: 6, off: 0, r: 1.6, sx: 0.3, sy: 0.36, tilt: 8, tiltClosed: -42,
      path: PETAL_PATHS.pointed, fill: '#fffdf5', line: '#b0a88a', delay: 0, span: 0.62, sw: 1.6,
      details: [{ d: 'M0,-3 C-0.8,-8 -0.4,-13 0,-16', stroke: '#e6dfc2', w: 0.9 }],
    },
    {
      n: 5, off: 36, r: 0.5, sx: 0.2, sy: 0.26, tilt: 0, tiltClosed: -48,
      path: PETAL_PATHS.pointed, fill: '#f6f0dc', line: '#b8b08c', delay: 0.16, span: 0.66, sw: 1.3,
    },
  ],
  core: {
    html: coreDisc(3.2, '#f4d15c', '#9f7a22', '#c99a35', 5, 0.75, 1.8),
    threshold: 0.36, scale0: 0.26, coreFullK: 0.12, lateK: 0.05,
  },
  shell: {
    html: shellHtml(ovoidShellD(11.6, -35.5, 7), '#93aa76', '#3e5638', 'M-3,-10 C-4.4,-19 -3,-27 -0.8,-32', '#dcebc8')
      + '<path d="M0,-34.5 C3.8,-30 5.2,-23 3.2,-15 C1.6,-20 0,-27 0,-34.5 Z" fill="#fffdf5"/>',
    hideAt: 0.20, dy: 4.2, sx0: 0.86, sxK: 0.28, squash: 0.26, rot: 1,
  },
};
const jasminePalette = {
  primary: '#fffdf5', secondary: '#f6f0dc', line: '#b0a88a', center: '#f4d15c', centerLine: '#9f7a22',
  fillA: '#fffdf5', fillB: '#f6f0dc', budFill: '#e7e3c9', highlight: '#ffffff', sepal: '#93aa76', sepalLine: '#3e5638',
};
const jasmineIcons = buildEntryArt(jasminePalette, jasmineFlowerCfg, 'cluster');

/* ───────────────────────── 5. 桂花 osmanthus ───────────────────────── */

const osmanthusTiers = [
  { x: 0, y: 0, s: 1, delay: 0, florets: ringFlorets(4, 9, 1.0, 0.4, 20) },
  { x: 0, y: 0, s: 1, delay: 0.14, florets: ringFlorets(3, 5, 0.86, 1.0, 30) },
  { x: 0, y: 0, s: 1, delay: 0.26, florets: [{ x: 0, y: 0, s: 0.76, rot: 0 }] },
];
const osmanthusFlowerCfg = {
  calyx: { n: 4, off: 0, path: sepalPath(1.15), fill: '#7f9a66', line: '#39513a', closedMul: 0.68, shrink: 0.26 },
  tiers: osmanthusTiers,
  layers: [
    {
      n: 4, off: 0, r: 0.8, sx: 0.26, sy: 0.28, tilt: 8, tiltClosed: -42,
      path: PETAL_PATHS.round, fill: '#f6c651', line: '#a9701a', delay: 0, span: 0.60, sw: 1.5,
    },
    {
      n: 4, off: 45, r: 0.3, sx: 0.18, sy: 0.20, tilt: 0, tiltClosed: -48,
      path: PETAL_PATHS.round, fill: '#f9d877', line: '#b37d24', delay: 0.16, span: 0.64, sw: 1.2,
    },
  ],
  core: {
    html: coreDisc(2.8, '#e8a93a', '#94621a', '#b8782a', 4, 0.6, 1.5),
    threshold: 0.36, scale0: 0.26, coreFullK: 0.12, lateK: 0.05,
  },
  shell: {
    html: shellHtml(ovoidShellD(12.4, -36.5, 7.5), '#8ea469', '#3c5335', 'M-3,-11 C-4.4,-20 -3,-28 -0.8,-33', '#daeac4')
      + '<path d="M-6,-8 C-2,-3 2,-3 6,-8" fill="none" stroke="#5d7848" stroke-width="1.4" stroke-linecap="round"/>',
    hideAt: 0.20, dy: 4.4, sx0: 0.86, sxK: 0.28, squash: 0.28, rot: -1.2,
  },
};
const osmanthusPalette = {
  primary: '#f6c651', secondary: '#f9d877', line: '#a9701a', center: '#e8a93a', centerLine: '#94621a',
  fillA: '#f6c651', fillB: '#f9d877', budFill: '#e2b24a', highlight: '#fff1c4', sepal: '#7f9a66', sepalLine: '#39513a',
};
const osmanthusIcons = buildEntryArt(osmanthusPalette, osmanthusFlowerCfg, 'cluster');

/* ───────────────────────── 导出（key 顺序 = SQL sort_order） ───────────────────────── */

export const foliage = {
  lavender: {
    id: 'lavender', budType: 'dicot', kind: 'opposite-linear-graygreen',
    nodes: oppositeNodes(4, { start: 0.18, end: 0.64, size: 1, fall: 0.2, phase: 0.3 }),
    elev: (f) => 44 - 10 * f,
    petiole: { len: 0, wOut: 0, wIn: 0, line: '#5a7268', inner: '#a2b6aa' },
    leaflet: false, thorns: false, closedDeg: -16, restDeg: 8,
    line: '#4c665c', vein: '#5d766b',
    base: ['#869c90', '#9bb0a4'], lo: ['#738a7e', '#879d91'], hi: ['#d6e3da', '#e8f1ec'],
  },
  lily_of_the_valley: {
    id: 'lily_of_the_valley', budType: 'monocot', kind: 'basal-wide-elliptic-parallel',
    nodes: basalNodes([
      { frac: 0.14, side: 1, size: 1.0, ph: 0.5 },
      { frac: 0.18, side: -1, size: 0.92, ph: 2.2 },
    ]),
    elev: (f) => 56 - 10 * f,
    petiole: { len: 0, wOut: 0, wIn: 0, line: '#356146', inner: '#7fb28c' },
    leaflet: false, thorns: false, closedDeg: -18, restDeg: 10,
    line: '#2f5a40', vein: '#3b6e4c',
    base: ['#4c9159', '#6eab6c'], lo: ['#3a7749', '#57925b'], hi: ['#c8ecba', '#e2f7d4'],
  },
  hyacinth: {
    id: 'hyacinth', budType: 'monocot', kind: 'basal-strap',
    nodes: basalNodes([
      { frac: 0.10, side: 1, size: 0.92, ph: 0.4 },
      { frac: 0.15, side: -1, size: 1.0, ph: 1.9 },
      { frac: 0.20, side: 1, size: 0.94, ph: 3.2 },
      { frac: 0.25, side: -1, size: 0.82, ph: 4.4 },
    ]),
    elev: (f) => 62 - 12 * f,
    petiole: { len: 0, wOut: 0, wIn: 0, line: '#356153', inner: '#85b8a1' },
    leaflet: false, thorns: false, sheath: true, closedDeg: -15, restDeg: 8,
    line: '#356153', vein: '#4a7c6b',
    base: ['#5a957f', '#7cb29a'], lo: ['#447c6d', '#629a88'], hi: ['#c9ead9', '#e2f6ec'],
  },
  jasmine: {
    id: 'jasmine', budType: 'dicot', kind: 'opposite-oval',
    nodes: oppositeNodes(4, { start: 0.24, end: 0.70, size: 1, fall: 0.2, phase: 0.6 }),
    elev: (f) => 26 - 6 * f,
    petiole: { len: 6, wOut: 3.0, wIn: 1.4, line: '#2f5137', inner: '#73a463' },
    leaflet: false, thorns: false, closedDeg: -28, restDeg: 8,
    line: '#294c33', vein: '#2d5839',
    base: ['#3e7a47', '#5f9a59'], lo: ['#2f6240', '#487d4a'], hi: ['#c2e4a8', '#ddf2c7'],
  },
  osmanthus: {
    id: 'osmanthus', budType: 'dicot', kind: 'opposite-leathery-elliptic',
    nodes: oppositeNodes(4, { start: 0.24, end: 0.72, size: 1.02, fall: 0.22, phase: 0.2 }),
    elev: (f) => 24 - 6 * f,
    petiole: { len: 7, wOut: 3.2, wIn: 1.5, line: '#284a31', inner: '#6c9e5e' },
    leaflet: false, thorns: false, closedDeg: -30, restDeg: 6,
    line: '#21412b', vein: '#254b32',
    base: ['#2e5f3e', '#4b7f50'], lo: ['#234b33', '#3a6844'], hi: ['#acd29a', '#cbe8b7'],
  },
};

export const leafShapes = {
  lavender: simpleLeaf(38, 4.2, { alpha: 0.5, q: 1.0, samples: 10 }),
  lily_of_the_valley: simpleLeaf(44, 17, { alpha: 0.62, q: 0.8, samples: 14 }),
  hyacinth: simpleLeaf(44, 12, { alpha: 0.45, q: 0.8, samples: 12 }),
  jasmine: simpleLeaf(32, 18, { alpha: 0.86, q: 0.82, heart: 0.2, samples: 10 }),
  osmanthus: simpleLeaf(32, 14, { alpha: 0.8, q: 0.85, teeth: 4, depth: 0.10, samples: 14 }),
};

export const flowers = {
  lavender: spikeFlower(lavenderFlowerCfg),
  lily_of_the_valley: spikeFlower(lilyValleyFlowerCfg),
  hyacinth: spikeFlower(hyacinthFlowerCfg),
  jasmine: spikeFlower(jasmineFlowerCfg),
  osmanthus: spikeFlower(osmanthusFlowerCfg),
};

export const species = {
  lavender: { name: '薰衣草', language: '静候 · 等待爱情', accent: '#7f6cc4', ...lavenderIcons },
  lily_of_the_valley: { name: '铃兰', language: '幸福归来', accent: '#b8b48f', ...lilyValleyIcons },
  hyacinth: { name: '风信子', language: '重生的爱', accent: '#8f6bd4', ...hyacinthIcons },
  jasmine: { name: '茉莉', language: '清芬 · 忠贞', accent: '#b3ab8a', ...jasmineIcons },
  osmanthus: { name: '桂花', language: '收获 · 吉祥', accent: '#dba83e', ...osmanthusIcons },
};

export const showcaseCam = {
  lavender: { scale: 1.9, cy: 142 },
  lily_of_the_valley: { scale: 1.9, cy: 140 },
  hyacinth: { scale: 1.82, cy: 138 },
  jasmine: { scale: 1.82, cy: 150 },
  osmanthus: { scale: 1.84, cy: 150 },
};
