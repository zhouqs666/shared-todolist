/**
 * 你们的花 —— 新增 25 种花的共享绘制工具箱（2026-12-16）
 *
 * 只被 bloom-species-*.js 引用，不反向依赖 bloom.js（避免循环依赖）。
 * 提供与 bloom.js 完全同公式的风动（W / FLUT）、叶形/复叶/裂叶生成、
 * 分层开瓣构建器（径向 / 花序 / 两侧对称 / 特例）与顶栏迷你图标构造。
 *
 * 统一约束（与 bloom.js 现有 5 种共享同一套骨架）：
 *   · 花瓣组一律带 data-part="petal" / data-layer / data-angle，周向角全程固定：
 *     transform 第一段永远是 rotate(a)，开放只驱动外翻角 / 径向距离 / 瓣长瓣宽；
 *   · 外层先开、内层后开错峰（外层 delay=0，内层 delay≥0.16，第三层≥0.30）；
 *   · 花苞壳 data-part="shell" 先实色包住，open < hideAt（默认 0.20）后实体 display 交接；
 *   · 花心 data-part="core" 最后露出（默认 open ≥ 0.36，对应养分 25 起），实色缩放长大；
 *   · 新增花头一律纯色填充（不引用自定义 gradient id，避免赏花 bv- 替换时丢失引用），
 *     实体部件不写 opacity 属性，只用 display 切换与实色变换；
 *   · 不使用 setInterval / 控制台错误输出 / Math.random（动画帧可复现）；
 *   · 顶栏迷你图标（miniBudMarkup / miniBloomMarkup）只以本地原点 (0,0) 绘制，定位与缩放
 *     唯一由 buildEntryArt 的 translate(axisX,…) scale(bloomS) 施加（内部禁止 translate(23,…)）；
 *     径向花头按 miniRadialSpan 归一到统一半径，描边由 miniLine 做浅底对比度保底。
 */

export const TAU = Math.PI * 2;
export const SHELL_HIDE_OPEN = 0.20;
export const CORE_OPEN = 0.36;
export const LEAF_LINE = '#34533a';
const NS = 'http://www.w3.org/2000/svg';

/* ───────────────────────── 与 bloom.js 同公式的基础工具 ───────────────────────── */

export const mk = (n, at = {}) => {
  const e = document.createElementNS(NS, n);
  for (const k in at) e.setAttribute(k, at[k]);
  return e;
};
export const clamp01 = (u) => (u < 0 ? 0 : u > 1 ? 1 : u);
export const clampN = (v, a, b) => (v < a ? a : v > b ? b : v);
export const seg = (t, a, b) => clamp01((t - a) / (b - a));
export const ease = (u) => 1 - Math.pow(1 - clamp01(u), 2.4);
export const smooth01 = (u) => {
  u = clamp01(u);
  return u * u * (3 - 2 * u);
};
export const mix = (a, b, u) => {
  const p = (s) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16));
  const A = p(a);
  const B = p(b);
  return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * u).toString(16).padStart(2, '0')).join('');
};

/** 主风（慢摆）：与 bloom.js 逐字一致（0.2Hz + 轻 0.6Hz） */
export const W = (t, ph = 0) => 0.84 * Math.sin(TAU * 0.2 * t + ph * 0.9 + 0.5)
  + 0.16 * Math.sin(TAU * 0.6 * t + ph * 1.7 + 1.9);
/** 瓣尖细颤：与 bloom.js 逐字一致（0.8Hz + 1.4Hz） */
export const FLUT = (t, ph) => 0.66 * Math.sin(TAU * 0.8 * t + ph * 2.7 + 0.4) + 0.34 * Math.sin(TAU * 1.4 * t + ph * 1.9);

/* ───────────────────────── 叶片形状库（简单叶 / 复叶 / 裂叶 / 托叶） ───────────────────────── */

/** 开放 Catmull-Rom → 三次贝塞尔（不含起点 M，供拼接） */
function catmullOpen(pts) {
  let d = '';
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] || pts[i];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[i + 2] || p2;
    const c1x = p1[0] + (p2[0] - p0[0]) / 6;
    const c1y = p1[1] + (p2[1] - p0[1]) / 6;
    const c2x = p2[0] - (p3[0] - p1[0]) / 6;
    const c2y = p2[1] - (p3[1] - p1[1]) / 6;
    d += ` C${c1x.toFixed(2)},${c1y.toFixed(2)} ${c2x.toFixed(2)},${c2y.toFixed(2)} ${p2[0].toFixed(2)},${p2[1].toFixed(2)}`;
  }
  return d;
}

/**
 * 单片叶/小叶轮廓（与 bloom.js 的 leafProfileD 同公式，供新花种生成独立叶形）。
 * 叶基在 (0,0)，叶尖在 (L,0)，上下对称；返回 { d, lo, mid }。
 */
export function leafProfileD(L, Wd, opts = {}) {
  const { teeth = 0, depth = 0.16, alpha = 0.8, q = 0.7, heart = 0, samples = 12 } = opts;
  const halfAt = (u, peak) => {
    const base = Math.pow(Math.sin(Math.PI * Math.pow(u, alpha)), q) * (Wd / 2);
    let w = base;
    if (heart) w *= 1 + heart * Math.exp(-Math.pow((u - 0.2) / 0.18, 2));
    if (teeth > 0) {
      const env = 0.42 + 0.58 * Math.sin(Math.PI * clamp01(u));
      if (peak === true) w = base * (1 + depth * env);
      else if (peak === false) w = base * (1 - depth * 0.38 * env);
    }
    return w;
  };
  const upper = [[0, 0]];
  if (teeth > 0) {
    upper.push([0.03 * L, halfAt(0.03, true) * 0.9]);
    const n = teeth * 2;
    const u0 = 0.06;
    const u1 = 0.965;
    for (let i = 0; i <= n; i++) {
      const u = u0 + (u1 - u0) * (i / n);
      upper.push([u * L, halfAt(u, i % 2 === 1)]);
    }
    upper.push([L, 0]);
  } else {
    for (let i = 1; i < samples; i++) {
      const u = i / samples;
      upper.push([u * L, halfAt(u, null)]);
    }
    upper.push([L, 0]);
  }
  const lowerRev = upper.slice().reverse().map(([x, y]) => [x, -y]);
  let d = `M${upper[0][0]},${upper[0][1]}`;
  if (teeth > 0) {
    for (let i = 1; i < upper.length; i++) d += ` L${upper[i][0].toFixed(2)},${upper[i][1].toFixed(2)}`;
    for (let i = 1; i < lowerRev.length; i++) d += ` L${lowerRev[i][0].toFixed(2)},${lowerRev[i][1].toFixed(2)}`;
  } else {
    d += catmullOpen(upper);
    d += catmullOpen(lowerRev);
  }
  d += ' Z';
  let lo = `M0,0 Q${(L * 0.5).toFixed(2)},${(-Wd * 0.03).toFixed(2)} ${L},0`;
  if (teeth > 0) {
    for (let i = 1; i < lowerRev.length; i++) lo += ` L${lowerRev[i][0].toFixed(2)},${lowerRev[i][1].toFixed(2)}`;
  } else {
    lo += catmullOpen(lowerRev);
  }
  lo += ' Z';
  const mid = `M${(L * 0.06).toFixed(2)},0 Q${(L * 0.52).toFixed(2)},${(-Wd * 0.035).toFixed(2)} ${(L * 0.93).toFixed(2)},0`;
  return { d, lo, mid };
}

/** 将单条 path（仅 M/L/C/Q/Z）做平移/旋转/缩放后返回 */
function xfPath(d, { tx = 0, ty = 0, rot = 0, sx = 1, sy = 1 } = {}) {
  const rad = (rot * Math.PI) / 180;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  const pt = (x, y) => {
    const px = x * sx;
    const py = y * sy;
    return [tx + px * c - py * s, ty + px * s + py * c];
  };
  let out = '';
  const re = /([MLCQZ])([^MLCQZ]*)/g;
  let m;
  while ((m = re.exec(d)) !== null) {
    const cmd = m[1];
    if (cmd === 'Z') {
      out += ' Z';
      continue;
    }
    const nums = m[2].trim().split(/[\s,]+/).filter(Boolean).map(Number);
    let piece = ' ' + cmd;
    for (let i = 0; i + 1 < nums.length; i += 2) {
      const [x, y] = pt(nums[i], nums[i + 1]);
      piece += `${x.toFixed(2)},${y.toFixed(2)} `;
    }
    out += piece;
  }
  return out.trim();
}

/** 把多片小叶拼成一片复叶（多子路径）：每片小叶各自五层一次装配 */
export function composeLeaf(parts) {
  const d = [];
  const lo = [];
  const mid = [];
  for (const p of parts) {
    const opt = { tx: p.tx || 0, ty: p.ty || 0, rot: p.rot || 0, sx: p.sx == null ? 1 : p.sx, sy: p.sy == null ? 1 : p.sy };
    d.push(xfPath(p.shape.d, opt));
    lo.push(xfPath(p.shape.lo, opt));
    mid.push(xfPath(p.shape.mid, opt));
  }
  return { d: d.join(' '), lo: lo.join(' '), mid: mid.join(' ') };
}

/** 简单叶（直接透传 leafProfileD） */
export function simpleLeaf(L, Wd, opts = {}) {
  return leafProfileD(L, Wd, opts);
}

/** 羽状复叶 / 羽状裂叶：沿叶轴两侧分布小叶（pairs 对 + 1 顶生小叶） */
export function pinnateLeaf(opts = {}) {
  const {
    L = 42, pairs = 3, leafletLen = 18, leafletW = 9, leafletOpts = {},
    spread = 52, terminalLen = leafletLen, rachisW = 2.2, rachisLen = 1, stiff = false,
  } = opts;
  const parts = [];
  if (rachisW > 0) {
    parts.push({ shape: leafProfileD(L * rachisLen, rachisW, { alpha: 0.45, q: 1, samples: 10 }) });
  }
  const uMin = 0.22;
  const uMax = 0.78;
  for (let i = 0; i < pairs; i++) {
    const u = pairs === 1 ? 0.5 : uMin + ((uMax - uMin) * i) / (pairs - 1);
    const grow = 0.86 + 0.14 * (i / Math.max(1, pairs - 1));
    const len = leafletLen * grow;
    const ang = spread * (stiff ? 1 : 1 - 0.08 * i);
    for (const side of [-1, 1]) {
      parts.push({
        shape: leafProfileD(len, leafletW * grow, leafletOpts),
        tx: L * u, ty: 0, rot: side * ang,
      });
    }
  }
  parts.push({
    shape: leafProfileD(terminalLen, leafletW, leafletOpts),
    tx: L * 0.78, ty: 0, rot: 0,
  });
  return composeLeaf(parts);
}

/** 掌状复叶：n 片小叶从叶柄末端扇形展开 */
export function palmateLeaf(opts = {}) {
  const {
    n = 5, leafletLen = 26, leafletW = 11, leafletOpts = {}, spread = 78,
    petioleLen = 9, petioleW = 2.4,
  } = opts;
  const parts = [];
  if (petioleLen > 0) {
    parts.push({ shape: leafProfileD(petioleLen, petioleW, { alpha: 0.5, q: 1, samples: 8 }) });
  }
  for (let i = 0; i < n; i++) {
    const a = n === 1 ? 0 : -spread + (2 * spread * i) / (n - 1);
    const grow = 1 - 0.10 * Math.abs(i - (n - 1) / 2) / Math.max(1, (n - 1) / 2);
    parts.push({
      shape: leafProfileD(leafletLen * grow, leafletW, leafletOpts),
      tx: Math.max(0, petioleLen - 2), ty: 0, rot: a,
    });
  }
  return composeLeaf(parts);
}

/** 二回三出复叶（牡丹）：三条主枝，每条各 3 片小叶（共 9 片） */
export function biternateLeaf(opts = {}) {
  const { L = 46, leafletLen = 16, leafletW = 8.5, leafletOpts = {}, rachisW = 2.2 } = opts;
  const parts = [{ shape: leafProfileD(L * 0.82, rachisW, { alpha: 0.45, q: 1, samples: 10 }) }];
  const addBranch = (bx, ang, scale) => {
    const rad = (ang * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    const stemLen = leafletLen * 0.42 * scale;
    const mx = bx + cos * stemLen;
    const my = sin * stemLen;
    parts.push({ shape: leafProfileD(leafletLen * scale, leafletW * scale, leafletOpts), tx: mx, ty: my, rot: ang });
    for (const side of [-1, 1]) {
      parts.push({
        shape: leafProfileD(leafletLen * 0.76 * scale, leafletW * 0.86 * scale, leafletOpts),
        tx: bx + cos * stemLen * 0.35, ty: sin * stemLen * 0.35,
        rot: ang + side * 48,
      });
    }
  };
  addBranch(L * 0.26, 56, 0.88);
  addBranch(L * 0.26, -56, 0.88);
  addBranch(L * 0.70, 0, 1.0);
  return composeLeaf(parts);
}

/** 叶基托叶（三色堇等）：在主叶基两侧加一对小托叶 */
export function leafWithStipules(base, opts = {}) {
  const { len = 9, wid = 4.2, rot = 68, tx = 1.6, opts: leafOpts = {} } = opts;
  const parts = [
    { shape: base },
    { shape: leafProfileD(len, wid, { alpha: 1.0, q: 0.7, ...leafOpts }), tx, ty: 0, rot },
    { shape: leafProfileD(len, wid, { alpha: 1.0, q: 0.7, ...leafOpts }), tx, ty: 0, rot: -rot },
  ];
  return composeLeaf(parts);
}

/* ───────────────────────── 叶序节点辅助 ───────────────────────── */

/** 互生节点：沿线交错排列 */
export function alternateNodes(count, { start = 0.22, end = 0.72, size = 1, fall = 0.22, phase = 0.3 } = {}) {
  const out = [];
  for (let i = 0; i < count; i++) {
    const t = count === 1 ? 0.5 : i / (count - 1);
    out.push({
      frac: start + (end - start) * t,
      side: i % 2 === 0 ? 1 : -1,
      size: size - fall * t,
      ph: phase + i * 1.37,
    });
  }
  return out;
}

/** 对生节点：每一节左右成对 */
export function oppositeNodes(levels, { start = 0.22, end = 0.72, size = 1, fall = 0.2, phase = 0.2 } = {}) {
  const out = [];
  for (let i = 0; i < levels; i++) {
    const t = levels === 1 ? 0.5 : i / (levels - 1);
    const frac = start + (end - start) * t;
    const sz = size - fall * t;
    out.push({ frac, side: 1, size: sz, ph: phase + i * 1.11 });
    out.push({ frac: frac + 0.008, side: -1, size: sz * 0.96, ph: phase + i * 1.11 + 2.2 });
  }
  return out;
}

/** 基生/莲座叶节点：集中在低处，左右交错 */
export function basalNodes(list) {
  return list.map((n, i) => ({
    frac: n.frac, side: n.side || (i % 2 === 0 ? 1 : -1),
    size: n.size == null ? 1 : n.size, ph: n.ph == null ? 0.4 + i * 1.23 : n.ph,
  }));
}

/* ───────────────────────── 花瓣路径样式库 ───────────────────────── */

/** 花瓣形状（原点在瓣基 (0,0)，向上 -y 延展到约 -32..-44；各层用 scale 控制长短宽窄） */
export const PETAL_PATHS = {
  teardrop: 'M0,0 C-9,-2 -16,-10 -17,-19 C-17,-24 -13,-27 -9,-26 C-6,-25 -4,-27 -1,-28 C2,-27 4,-25 7,-26 C12,-27 16,-24 16,-19 C15,-10 8,-2 0,0 Z',
  round: 'M0,0 C-11,-1 -19,-8 -19,-18 C-19,-27 -11,-33 0,-33 C11,-33 19,-27 19,-18 C19,-8 11,-1 0,0 Z',
  notched: 'M0,0 C-10,-2 -17,-10 -17,-19 C-17,-26 -11,-31 -5,-30 C-3,-29 -2,-28 -1.5,-26.5 C-1,-28 -0.5,-29 0,-30 C0.5,-29 1,-28 1.5,-26.5 C2,-28 3,-29 5,-30 C11,-31 17,-26 17,-19 C17,-10 10,-2 0,0 Z',
  ruffled: 'M0,0 C-10,-2 -17,-8 -18,-16 C-20,-21 -15,-24 -13,-27 C-12,-31 -8,-30 -5,-29 C-3,-32 0,-31 0,-29 C0,-31 3,-32 5,-29 C8,-30 12,-31 13,-27 C15,-24 20,-21 18,-16 C17,-8 10,-2 0,0 Z',
  pointed: 'M0,0 C-7,-3 -11,-11 -10,-19 C-9,-26 -4,-33 0,-40 C4,-33 9,-26 10,-19 C11,-11 7,-3 0,0 Z',
  spatulate: 'M0,0 C-3,-3 -4,-12 -6,-20 C-10,-26 -10,-32 -7,-36 C-4,-39 4,-39 7,-36 C10,-32 10,-26 6,-20 C4,-12 3,-3 0,0 Z',
  broad: 'M0,0 C-12,-2 -21,-10 -21,-21 C-21,-30 -12,-36 0,-36 C12,-36 21,-30 21,-21 C21,-10 12,-2 0,0 Z',
  lance: 'M0,0 C-5,-4 -8,-14 -6,-24 C-4,-32 -1,-37 0,-40 C1,-37 4,-32 6,-24 C8,-14 5,-4 0,0 Z',
  crinkle: 'M0,0 C-8,-2 -15,-7 -17,-15 C-19,-20 -14,-23 -15,-27 C-12,-31 -9,-28 -6,-30 C-4,-33 -1,-31 0,-32 C1,-31 4,-33 6,-30 C9,-28 12,-31 15,-27 C14,-23 19,-20 17,-15 C15,-7 8,-2 0,0 Z',
  fan: 'M0,0 C-7,-2 -12,-7 -12,-14 C-12,-20 -8,-23 -4,-22 C-2,-24 0,-23 0,-21 C0,-23 2,-24 4,-22 C8,-23 12,-20 12,-14 C12,-7 7,-2 0,0 Z',
  bell: 'M0,0 C-7,-2 -10,-9 -9,-17 C-8,-24 -4,-28 0,-30 C4,-28 8,-24 9,-17 C10,-9 7,-2 0,0 Z',
  calla: 'M0,0 C-8,-2 -13,-12 -12,-24 C-11,-34 -5,-41 2,-44 C10,-38 15,-27 14,-15 C13,-6 8,-1 0,0 Z',
  wing: 'M0,0 C-6,-2 -9,-8 -8,-14 C-7,-20 -2,-23 2,-22 C8,-23 13,-18 14,-11 C15,-5 9,-1 0,0 Z',
};

/** 折出花瓣主脉/高光/斑纹的静态路径（可选，每层可配置 1~2 条） */
function addDetailPaths(g, path, fill, details) {
  if (!details) return;
  for (const dt of details) {
    g.appendChild(mk('path', {
      d: dt.d, fill: dt.fill || 'none', stroke: dt.stroke || 'none',
      'stroke-width': dt.w == null ? 1 : dt.w, 'stroke-linejoin': 'round',
      'stroke-linecap': 'round', 'vector-effect': 'non-scaling-stroke',
    }));
  }
}

/* ───────────────────────── 径向 / 两侧对称分层花 ───────────────────────── */

const normAngle = (a) => Number((((a % 360) + 360) % 360).toFixed(2));

/**
 * 径向 / 两侧对称多层花生成器。
 * cfg 必填：layers（≥2 层，外层 delay=0，内层 delay≥0.16）、core.html、shell.html。
 * 可选：calyx、before、backMarkup、midMarkup、core 参数、shell 参数。
 */
export function radialFlower(cfg) {
  const shellCfg = cfg.shell || {};
  const coreCfg = cfg.core || {};
  const hideAt = shellCfg.hideAt == null ? SHELL_HIDE_OPEN : shellCfg.hideAt;
  const coreAt = coreCfg.threshold == null ? CORE_OPEN : coreCfg.threshold;

  const markup = [
    cfg.before || '',
    cfg.calyx ? '<g data-part="calyx"></g>' : '',
    cfg.backMarkup || '',
    '<g data-part="petals"></g>',
    cfg.midMarkup || '',
    `<g data-part="core">${coreCfg.html || ''}</g>`,
    `<g data-part="shell">${shellCfg.html || ''}</g>`,
  ].join('');

  const build = (flowerEl) => {
    const calyx = [];
    const calyxCfg = cfg.calyx;
    if (calyxCfg) {
      const calyxHost = flowerEl.querySelector('[data-part="calyx"]');
      for (let i = 0; i < calyxCfg.n; i++) {
        const a = normAngle((calyxCfg.off || 0) + (i * 360) / calyxCfg.n);
        const g = mk('g', { 'data-part': 'calyx-piece', 'data-angle': String(a) });
        const d = calyxCfg.path;
        g.appendChild(mk('path', {
          d, fill: calyxCfg.line, stroke: calyxCfg.line, 'stroke-width': calyxCfg.sw || 1.8,
          'stroke-linejoin': 'round', 'vector-effect': 'non-scaling-stroke',
        }));
        g.appendChild(mk('path', { d, fill: calyxCfg.fill }));
        if (calyxCfg.hi) {
          g.appendChild(mk('path', {
            d: calyxCfg.hi, fill: 'none', stroke: calyxCfg.hiStroke || '#c3e0ae',
            'stroke-width': 0.9, 'stroke-linecap': 'round', 'vector-effect': 'non-scaling-stroke',
          }));
        }
        calyxHost.appendChild(g);
        calyx.push({ g, a, i });
      }
    }
    const petalsHost = flowerEl.querySelector('[data-part="petals"]');
    const layers = [];
    cfg.layers.forEach((L, li) => {
      const angles = L.angles || Array.from({ length: L.n }, (_, i) => L.off + (i * 360) / L.n);
      const list = [];
      angles.forEach((rawA, i) => {
        const a = normAngle(rawA);
        const ov = (L.overrides && (L.overrides[i] || L.overrides[a])) || {};
        const path = ov.path || L.path;
        const fill = ov.fill || L.fill;
        const line = ov.line || L.line;
        const g = mk('g', { 'data-part': 'petal', 'data-layer': String(li), 'data-angle': String(a) });
        g.appendChild(mk('path', {
          d: path, fill: line, stroke: line, 'stroke-width': L.sw || 2.2,
          'stroke-linejoin': 'round', 'vector-effect': 'non-scaling-stroke',
        }));
        g.appendChild(mk('path', { d: path, fill }));
        addDetailPaths(g, path, fill, ov.details || L.details);
        petalsHost.appendChild(g);
        list.push({
          g, a, li, idx: i,
          path, fill,
          r: ov.r == null ? L.r : ov.r,
          rMul: ov.rMul == null ? 1 : ov.rMul,
          sx: (ov.sx == null ? (L.sx == null ? 1 : L.sx) : ov.sx),
          sy: (ov.sy == null ? (L.sy == null ? 1 : L.sy) : ov.sy),
          tilt: (ov.tilt == null ? L.tilt : ov.tilt),
          tiltClosed: (ov.tiltClosed == null ? L.tiltClosed : ov.tiltClosed),
          delay: (ov.delay == null ? (L.delay == null ? 0 : L.delay) : ov.delay),
          span: (L.span == null ? 0.62 : L.span),
          jit: 0.92 + (((i * 37 + li * 13) % 13) / 13) * 0.16,
          ph: i * 1.3 + li * 2.1,
        });
      });
      layers.push(list);
    });
    return {
      layers, calyx,
      core: flowerEl.querySelector('[data-part="core"]'),
      shell: flowerEl.querySelector('[data-part="shell"]'),
    };
  };

  const render = (P, env) => {
    const { t, amp, open, late = 0, tension = 1, coreFull = 0.75 } = env;
    P.layers.forEach((list) => {
      list.forEach((p) => {
        const lo = ease(seg(open, p.delay, Math.min(1, p.delay + p.span)));
        const lag = 0.06 + 0.07 * p.li + (p.a / 360) * 0.05;
        const tp = t - lag;
        const fl = (W(tp, p.ph) * 1.0 + FLUT(tp, p.ph) * 0.5) * amp * lo;
        const breath = 1 + 0.012 * Math.sin(TAU * 0.6 * tp + p.ph * 1.7) * lo;
        const outerW = p.li === 0 ? 1 : p.li === 1 ? 0.55 : 0.22;
        const lt = late * outerW;
        const kBase = (0.95 + 0.05 * tension) * (1 + 0.03 * lt)
          * p.jit * (1 + 0.12 * (-Math.cos((p.a * Math.PI) / 180))) * breath;
        const sxK = 0.34 + 0.66 * lo;
        const syK = 0.40 + 0.60 * lo;
        const sk = clampN(fl * 0.8, -3, 3);
        const rOut = p.r * p.rMul * (0.10 + 0.90 * lo + lt * 0.07);
        const tiltOut = p.tiltClosed * (1 - lo) + p.tilt * lo + late * 4.2 * outerW;
        const tr = `rotate(${p.a.toFixed(2)}) translate(0,${(-rOut).toFixed(2)}) rotate(${(tiltOut + fl).toFixed(2)}) skewX(${sk.toFixed(2)}) scale(${(kBase * sxK * p.sx).toFixed(3)},${(kBase * syK * p.sy).toFixed(3)})`;
        p.g.setAttribute('transform', tr);
        p.g.setAttribute('data-open', lo.toFixed(4));
      });
    });
    if (cfg.calyx) {
      const cc = cfg.calyx;
      const cLo = ease(seg(open, 0, 0.24));
      const spread0 = cc.closedMul == null ? 0.72 : cc.closedMul;
      const spread1 = cc.openMul == null ? 1 : cc.openMul;
      const sz = 1 - (cc.shrink == null ? 0.24 : cc.shrink) * ease(clamp01(open));
      P.calyx.forEach(({ g, a }) => {
        const ang = a * (spread0 + (spread1 - spread0) * cLo);
        const r = cc.r == null ? 0 : cc.r;
        const rOut = r * (1 - 0.35 * cLo);
        g.setAttribute('transform', `rotate(${ang.toFixed(2)}) translate(0,${(-rOut).toFixed(2)}) scale(${sz.toFixed(3)})`);
        g.setAttribute('data-open', cLo.toFixed(4));
      });
    }
    const coreShow = open >= coreAt - 1e-6;
    P.core.setAttribute('display', coreShow ? 'inline' : 'none');
    if (coreShow) {
      const ci = ease(seg(open, coreAt, 0.98));
      const s0 = coreCfg.scale0 == null ? 0.25 : coreCfg.scale0;
      const cfk = coreCfg.coreFullK == null ? 0.12 : coreCfg.coreFullK;
      const lk = coreCfg.lateK == null ? 0.05 : coreCfg.lateK;
      const k = (s0 + (1 - s0) * ci) * (1 - cfk + cfk * coreFull) * (1 + lk * late);
      P.core.setAttribute('transform', `scale(${k.toFixed(3)})`);
    }
    const shellShow = open < hideAt - 1e-6;
    P.shell.setAttribute('display', shellShow ? 'inline' : 'none');
    if (shellShow) {
      const st = ease(seg(open, 0, hideAt));
      const dy = (shellCfg.dy == null ? 4.5 : shellCfg.dy) * st;
      const sx = (shellCfg.sx0 == null ? 0.86 : shellCfg.sx0) + (shellCfg.sxK == null ? 0.28 : shellCfg.sxK) * st;
      const sy = 1 - (shellCfg.squash == null ? 0.28 : shellCfg.squash) * st;
      const rot = (shellCfg.rot == null ? 0 : shellCfg.rot) * st;
      P.shell.setAttribute('transform', `translate(0,${dy.toFixed(2)}) rotate(${rot.toFixed(2)}) scale(${sx.toFixed(3)},${sy.toFixed(3)})`);
      P.shell.setAttribute('data-open', st.toFixed(4));
    }
  };
  return { markup, build, render };
}

/* ───────────────────────── 花序（穗状 / 总状 / 伞房 / 簇生 / 绣球球序） ───────────────────────── */

/** 生成一圈小花的位置（绣球/满天星等球序或伞序用） */
export function ringFlorets(count, radius, scale = 1, phase = 0, rotStep = 0) {
  const out = [];
  for (let i = 0; i < count; i++) {
    const a = phase + (i * TAU) / count;
    out.push({ x: Math.cos(a) * radius, y: Math.sin(a) * radius * 0.88, s: scale, rot: i * rotStep });
  }
  return out;
}

/**
 * 花序生成器（薰衣草/风信子/铃兰/茉莉/桂花/满天星/勿忘我/绣球）：
 * tiers 描述每一层的位移/缩放/开启延迟与其中的小花（florets）；每朵小花内部有独立的
 * 多层花瓣（data-part=petal、data-angle 固定、data-open 记开放度）。
 */
export function spikeFlower(cfg) {
  const shellCfg = cfg.shell || {};
  const coreCfg = cfg.core || {};
  const hideAt = shellCfg.hideAt == null ? SHELL_HIDE_OPEN : shellCfg.hideAt;
  const coreAt = coreCfg.threshold == null ? CORE_OPEN : coreCfg.threshold;
  const markup = [
    cfg.before || '',
    cfg.calyx ? '<g data-part="calyx"></g>' : '',
    '<g data-part="florets"></g>',
    cfg.midMarkup || '',
    `<g data-part="core">${coreCfg.html || ''}</g>`,
    `<g data-part="shell">${shellCfg.html || ''}</g>`,
  ].join('');

  const build = (flowerEl) => {
    const host = flowerEl.querySelector('[data-part="florets"]');
    const petals = [];
    const floretGroups = [];
    (cfg.tiers || []).forEach((tier, ti) => {
      const tierG = mk('g', {
        'data-tier': String(ti),
        transform: `translate(${(tier.x || 0).toFixed(2)},${(tier.y || 0).toFixed(2)}) scale(${(tier.s == null ? 1 : tier.s).toFixed(3)})`,
      });
      (tier.florets || []).forEach((fl, fi) => {
        const flG = mk('g', {
          'data-floret': `${ti}-${fi}`,
          transform: `translate(${(fl.x || 0).toFixed(2)},${(fl.y || 0).toFixed(2)}) rotate(${(fl.rot || 0).toFixed(2)}) scale(${(fl.s == null ? 1 : fl.s).toFixed(3)})`,
        });
        const tierDelay = tier.delay == null ? 0 : tier.delay;
        cfg.layers.forEach((L, li) => {
          const angles = (fl.angles && fl.angles[li]) || L.angles || Array.from({ length: L.n }, (_, i) => L.off + (i * 360) / L.n);
          angles.forEach((rawA, i) => {
            const a = normAngle(rawA);
            const ov = (L.overrides && (L.overrides[i] || L.overrides[a])) || {};
            const path = ov.path || L.path;
            const fill = ov.fill || L.fill;
            const line = ov.line || L.line;
            const g = mk('g', { 'data-part': 'petal', 'data-layer': String(li), 'data-angle': String(a) });
            g.appendChild(mk('path', {
              d: path, fill: line, stroke: line, 'stroke-width': L.sw || 2.0,
              'stroke-linejoin': 'round', 'vector-effect': 'non-scaling-stroke',
            }));
            g.appendChild(mk('path', { d: path, fill }));
            addDetailPaths(g, path, fill, ov.details || L.details);
            flG.appendChild(g);
            const layerDelay = L.delay == null ? li * 0.16 : L.delay;
            petals.push({
              g, a, li, idx: i,
              path, fill,
              r: ov.r == null ? L.r : ov.r,
              sx: ov.sx == null ? (L.sx == null ? 1 : L.sx) : ov.sx,
              sy: ov.sy == null ? (L.sy == null ? 1 : L.sy) : ov.sy,
              tilt: ov.tilt == null ? L.tilt : ov.tilt,
              tiltClosed: ov.tiltClosed == null ? L.tiltClosed : ov.tiltClosed,
              delay: tierDelay + (ov.delay == null ? layerDelay : ov.delay),
              span: L.span == null ? 0.62 : L.span,
              jit: 0.92 + (((i * 37 + li * 13 + ti * 7 + fi * 5) % 13) / 13) * 0.16,
              ph: i * 1.3 + li * 2.1 + ti * 0.8 + fi * 0.6,
            });
          });
        });
        tierG.appendChild(flG);
        floretGroups.push(flG);
      });
      host.appendChild(tierG);
    });
    return {
      petals,
      core: flowerEl.querySelector('[data-part="core"]'),
      shell: flowerEl.querySelector('[data-part="shell"]'),
    };
  };

  const render = (P, env) => {
    const { t, amp, open, late = 0, tension = 1, coreFull = 0.75 } = env;
    P.petals.forEach((p) => {
      const lo = ease(seg(open, p.delay, Math.min(1, p.delay + p.span)));
      const lag = 0.04 + 0.05 * p.li + (p.a / 360) * 0.04;
      const tp = t - lag;
      const fl = (W(tp, p.ph) * 1.0 + FLUT(tp, p.ph) * 0.5) * amp * lo;
      const breath = 1 + 0.012 * Math.sin(TAU * 0.6 * tp + p.ph * 1.7) * lo;
      const outerW = p.li === 0 ? 1 : p.li === 1 ? 0.55 : 0.22;
      const lt = late * outerW;
      const kBase = (0.95 + 0.05 * tension) * (1 + 0.03 * lt)
        * p.jit * (1 + 0.10 * (-Math.cos((p.a * Math.PI) / 180))) * breath;
      const sxK = 0.34 + 0.66 * lo;
      const syK = 0.40 + 0.60 * lo;
      const sk = clampN(fl * 0.7, -2.6, 2.6);
      const rOut = p.r * (0.10 + 0.90 * lo + lt * 0.06);
      const tiltOut = p.tiltClosed * (1 - lo) + p.tilt * lo + late * 3.2 * outerW;
      const tr = `rotate(${p.a.toFixed(2)}) translate(0,${(-rOut).toFixed(2)}) rotate(${(tiltOut + fl).toFixed(2)}) skewX(${sk.toFixed(2)}) scale(${(kBase * sxK * p.sx).toFixed(3)},${(kBase * syK * p.sy).toFixed(3)})`;
      p.g.setAttribute('transform', tr);
      p.g.setAttribute('data-open', lo.toFixed(4));
    });
    const coreShow = open >= coreAt - 1e-6;
    P.core.setAttribute('display', coreShow ? 'inline' : 'none');
    if (coreShow) {
      const ci = ease(seg(open, coreAt, 0.98));
      const s0 = coreCfg.scale0 == null ? 0.25 : coreCfg.scale0;
      const cfk = coreCfg.coreFullK == null ? 0.12 : coreCfg.coreFullK;
      const lk = coreCfg.lateK == null ? 0.05 : coreCfg.lateK;
      const k = (s0 + (1 - s0) * ci) * (1 - cfk + cfk * coreFull) * (1 + lk * late);
      P.core.setAttribute('transform', `scale(${k.toFixed(3)})`);
    }
    const shellShow = open < hideAt - 1e-6;
    P.shell.setAttribute('display', shellShow ? 'inline' : 'none');
    if (shellShow) {
      const st = ease(seg(open, 0, hideAt));
      const dy = (shellCfg.dy == null ? 4 : shellCfg.dy) * st;
      const sx = (shellCfg.sx0 == null ? 0.88 : shellCfg.sx0) + (shellCfg.sxK == null ? 0.24 : shellCfg.sxK) * st;
      const sy = 1 - (shellCfg.squash == null ? 0.24 : shellCfg.squash) * st;
      P.shell.setAttribute('transform', `translate(0,${dy.toFixed(2)}) scale(${sx.toFixed(3)},${sy.toFixed(3)})`);
      P.shell.setAttribute('data-open', st.toFixed(4));
    }
  };
  return { markup, build, render };
}

/* ───────────────────────── 顶栏迷你图标（46×46 内共用茎叶落点） ───────────────────────── */

/**
 * 顶栏入口 46×46 画布的统一布局常量。
 * 约定：miniBudMarkup / miniBloomMarkup 只能在**本地原点**绘制几何，
 * 定位与缩放唯一由 buildEntryArt 的 translate(MINI_ENTRY.axisX, …) scale(…) 负责 ——
 * 禁止在迷你花内部再写绝对坐标 translate(23,…)，否则会出现二次平移（花头右偏出框）。
 */
export const MINI_ENTRY = {
  viewBox: 46,
  axisX: 23,        // 茎叶与花头共用的中轴
  budY: 15.5,       // 花苞中心 y（slim/calla 高花苞描边也不贴顶）
  bloomY: 20,       // 盛放花头中心 y
  bloomS: 0.62,     // 盛放花头外层缩放
  bloomRadius: 13,  // 径向花头目标外接半径（viewBox 单位，含描边）→ 直径约 26
  bg: '#fdfbf9',    // 顶栏浅底色（描边对比度保底基准）
  contrastMin: 2.8, // 描边相对浅底的最低对比度
};

function miniHexToRgb(hex) {
  let h = String(hex || '').replace('#', '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  if (!/^[0-9a-f]{6}$/i.test(h)) return null;
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}
function miniLum([r, g, b]) {
  const lin = (c) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}
function miniContrast(a, b) {
  const la = miniLum(a), lb = miniLum(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/**
 * 描边对比度保底：白花/奶油色系描边在浅底上过淡时向暖深色混合，
 * 保证 30px 顶栏图标轮廓可辨（白瓣不会融进底色只剩花心黄点）。
 */
export function miniLine(hex, min = MINI_ENTRY.contrastMin, bg = MINI_ENTRY.bg) {
  const c = miniHexToRgb(hex);
  const base = miniHexToRgb(bg);
  const dark = [58, 50, 45]; // #3a322d
  if (!c || !base) return hex || '#7a2f47';
  if (miniContrast(c, base) >= min) return hex;
  for (let i = 1; i <= 34; i++) {
    const t = i * 0.03;
    const cur = c.map((v, k) => Math.round(v + (dark[k] - v) * t));
    if (miniContrast(cur, base) >= min) {
      return '#' + cur.map((v) => v.toString(16).padStart(2, '0')).join('');
    }
  }
  return '#3a322d';
}

const MINI_PATH_PTS = new Map();
/** 取花瓣路径坐标点（PETAL_PATHS 全为成对坐标；控制点包住曲线，用作外接半径上界） */
function miniPathPoints(d) {
  if (MINI_PATH_PTS.has(d)) return MINI_PATH_PTS.get(d);
  const nums = String(d || '').match(/-?\d*\.?\d+(?:e[-+]?\d+)?/gi) || [];
  const pts = [];
  for (let i = 0; i + 1 < nums.length; i += 2) pts.push([Number(nums[i]), Number(nums[i + 1])]);
  MINI_PATH_PTS.set(d, pts);
  return pts;
}

/** 花序（穗状/簇生）小花中心：tier 位移/缩放 × floret 位移/缩放，供迷你图标同源取形 */
function miniTierFlorets(flowerCfg) {
  const out = [];
  ((flowerCfg && flowerCfg.tiers) || []).forEach((tier, ti) => {
    const tx = tier.x || 0, ty = tier.y || 0;
    const ts = tier.s == null ? 1 : tier.s;
    (tier.florets || []).forEach((fl, fi) => {
      out.push({
        x: tx + (fl.x || 0) * ts,
        y: ty + (fl.y || 0) * ts,
        s: (fl.s == null ? 1 : fl.s) * ts,
        rot: fl.rot || 0,
        tier: ti, idx: fi,
      });
    });
  });
  return out;
}

/** 穗状花序：每层取左右两端（≤2 朵）保留桶形轮廓，上限 12 朵 */
function miniSpikeSeeds(flowerCfg) {
  const all = miniTierFlorets(flowerCfg);
  if (!all.length) {
    return Array.from({ length: 6 }, (_, i) => ({
      x: i % 2 === 0 ? -1 : 1,
      y: -15 + i * 3.5,
      s: 1 - Math.abs(i - 2.5) * 0.06,
      rot: 0,
    }));
  }
  const byTier = new Map();
  all.forEach((f) => {
    if (!byTier.has(f.tier)) byTier.set(f.tier, []);
    byTier.get(f.tier).push(f);
  });
  const out = [];
  [...byTier.keys()].sort((a, b) => a - b).forEach((ti) => {
    const list = byTier.get(ti).slice().sort((p, q) => p.x - q.x);
    if (list.length === 1) out.push(list[0]);
    else out.push(list[0], list[list.length - 1]);
  });
  if (out.length <= 12) return out;
  const sampled = [];
  for (let i = 0; i < 12; i++) sampled.push(out[Math.round((i * (out.length - 1)) / 11)]);
  return sampled;
}

/** 簇生/球序花序：均匀抽样 ≤8 朵，保留整簇轮廓 */
function miniClusterSeeds(flowerCfg, max = 8) {
  const all = miniTierFlorets(flowerCfg);
  if (!all.length) {
    return [[0, 0, 1], [-6.6, 1.8, 0.9], [6.6, 1.8, 0.9], [-3.6, -5, 0.85], [3.8, -5.2, 0.9], [0, 5.6, 0.8]]
      .map(([x, y, s], i) => ({ x, y, s, rot: i * 12, tier: 0, idx: i }));
  }
  if (all.length <= max) return all;
  const out = [];
  for (let i = 0; i < max; i++) out.push(all[Math.round((i * (all.length - 1)) / (max - 1))]);
  return out;
}

/**
 * 把花序小花中心缩放到目标半宽/半高并居中到本地原点。
 * 两轴分别映射小花中心（小花形状本身不缩放，仍保持圆瓣）；uniform=true 时等比，穗状用分轴铺宽保留桶形。
 */
function miniSpread(seeds, halfW, halfH, uniform = true) {
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  seeds.forEach((s) => {
    minX = Math.min(minX, s.x); maxX = Math.max(maxX, s.x);
    minY = Math.min(minY, s.y); maxY = Math.max(maxY, s.y);
  });
  const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
  const spanX = maxX - minX, spanY = maxY - minY;
  let kx = spanX > 0.01 ? (halfW * 2) / spanX : 1;
  let ky = spanY > 0.01 ? (halfH * 2) / spanY : 1;
  if (uniform) {
    const k = Math.min(kx, ky);
    if (!Number.isFinite(k)) { kx = 1; ky = 1; } else { kx = Math.min(k, 3); ky = kx; }
  } else {
    kx = Math.min(Number.isFinite(kx) ? kx : 1, 3);
    ky = Math.min(Number.isFinite(ky) ? ky : 1, 3);
  }
  return { pts: seeds.map((s) => ({ ...s, px: (s.x - cx) * kx, py: (s.y - cy) * ky })) };
}

/** 径向花头几何项（只取最外两层，与主花头同源坐标） */
function miniRadialItems(flowerCfg) {
  const layers = ((flowerCfg && flowerCfg.layers) || []).slice(0, 2);
  const items = [];
  layers.forEach((L, li) => {
    const angles = L.angles || Array.from({ length: L.n || 5 }, (_, i) => (L.off || 0) + (i * 360) / (L.n || 5));
    angles.forEach((rawA, i) => {
      const ov = (L.overrides && (L.overrides[i] || L.overrides[rawA])) || {};
      const a = normAngle(rawA);
      const r = ((ov.r == null ? L.r : ov.r) || 8) * (li === 0 ? 0.92 : 0.64);
      const sx = (ov.sx == null ? (L.sx == null ? 1 : L.sx) : ov.sx) * (li === 0 ? 0.50 : 0.44);
      const sy = (ov.sy == null ? (L.sy == null ? 1 : L.sy) : ov.sy) * (li === 0 ? 0.50 : 0.44);
      items.push({
        a, r, sx, sy,
        path: ov.path || L.path,
        fill: ov.fill || L.fill,
        line: ov.line || L.line,
        tilt: (ov.tilt == null ? L.tilt : ov.tilt) || 0,
        li, idx: i,
      });
    });
  });
  return items;
}

/** 径向花头自然外接半径（含描边），用于等比归一化到 MINI_ENTRY.bloomRadius */
function miniRadialSpan(items, sw = 2.6) {
  let maxR = 0;
  items.forEach((it) => {
    const pts = miniPathPoints(it.path);
    const ca = Math.cos((it.a * Math.PI) / 180), sa = Math.sin((it.a * Math.PI) / 180);
    const ct = Math.cos((it.tilt * Math.PI) / 180), st = Math.sin((it.tilt * Math.PI) / 180);
    const strokeHalf = (sw / 2) * Math.max(Math.abs(it.sx), Math.abs(it.sy));
    for (const [px, py] of pts) {
      const x0 = px * it.sx, y0 = py * it.sy;
      const x1 = x0 * ct - y0 * st, y1 = x0 * st + y0 * ct - it.r;
      const x2 = x1 * ca - y1 * sa, y2 = x1 * sa + y1 * ca;
      maxR = Math.max(maxR, Math.hypot(x2, y2) + strokeHalf);
    }
  });
  return maxR;
}

const MINI_EARTH = '<path d="M13.5,44.6 C16.5,40.6 29.5,40.6 32.5,44.6 Z" fill="#8f6551" stroke="#553628" stroke-width="1.3" stroke-linejoin="round"/>';
const MINI_LEAF = 'M0,0 C3,-5.5 10,-8 15,-5.5 C12.5,-.5 6.5,2.5 0,0 Z';
function miniLeaf(tx, ty, rot, scale) {
  return `<g transform="translate(${tx},${ty}) rotate(${rot}) scale(${scale})">`
    + `<path d="${MINI_LEAF}" fill="#3d5c40" stroke="#3d5c40" stroke-width="1.5" stroke-linejoin="round"/>`
    + `<path d="${MINI_LEAF}" fill="#6f9e66"/></g>`;
}
const MINI_STEM_BUD = `
    <path d="M23,42.6 C22.3,35 23.4,25 23,15.2" fill="none" stroke="#3d5c40" stroke-width="3.6" stroke-linecap="round"/>
    <path d="M23,42.6 C22.3,35 23.4,25 23,15.2" fill="none" stroke="#6f9e66" stroke-width="1.9" stroke-linecap="round"/>
    ${miniLeaf(23, 38, -26, 0.82)}
    ${miniLeaf(23, 32, -154, 0.78)}`;
const MINI_STEM_BLOOM = `
    <path d="M23,43 C22.4,36 23.3,29 23,21" fill="none" stroke="#3d5c40" stroke-width="3.6" stroke-linecap="round"/>
    <path d="M23,43 C22.4,36 23.3,29 23,21" fill="none" stroke="#6f9e66" stroke-width="1.9" stroke-linecap="round"/>
    ${miniLeaf(23, 40, -26, 0.86)}
    ${miniLeaf(23, 36, -154, 0.92)}`;

const MINI_CLOSED = {
  ovoid: 'M0,-11 C4.6,-9 6.6,-3 4.4,3.6 C3,7.6 -3,7.6 -4.4,3.6 C-6.6,-3 -4.6,-9 0,-11 Z',
  round: 'M0,-10 C5.6,-9.6 7.4,-4 5.4,2.4 C3.8,6.8 -3.8,6.8 -5.4,2.4 C-7.4,-4 -5.6,-9.6 0,-10 Z',
  slim: 'M0,-14 C3.4,-10 4.6,-1 2.6,6 C1.4,9.6 -1.4,9.6 -2.6,6 C-4.6,-1 -3.4,-10 0,-14 Z',
  cone: 'M0,-16 C4.6,-9 5.4,1 3,8 C1.6,10.4 -1.6,10.4 -3,8 C-5.4,1 -4.6,-9 0,-16 Z',
  cluster: 'M0,-10 C5,-10 8,-6 8,-1 C8,4 5,7.6 0,7.6 C-5,7.6 -8,4 -8,-1 C-8,-6 -5,-10 0,-10 Z',
  calla: 'M-1,-14 C4,-11 5.6,-3 3,5 C1.6,8.4 -2.8,8.4 -3.8,5 C-5.6,-2 -4,-10 -1,-14 Z',
};

/**
 * 迷你花苞：按花型生成本地原点的闭合小苞（含彩色瓣面、壳线与绿色萼片）。
 * 定位由 buildEntryArt 统一 translate(axisX, budY) 负责，这里禁止写绝对坐标。
 */
export function miniBudMarkup(pal, form = 'ovoid') {
  const shapeKey = form === 'spike' ? 'slim'
    : form === 'cluster' ? 'cluster'
      : form === 'calla' ? 'calla'
        : (pal.budShape || 'ovoid');
  const d = MINI_CLOSED[shapeKey] || MINI_CLOSED.ovoid;
  const fill = pal.budFill || pal.primary;
  const line = miniLine(pal.line || '#7a2f47');
  const sepalLine = miniLine(pal.sepalLine || LEAF_LINE);
  let inner = '';
  if (form === 'cluster') {
    inner += `<circle cx="0" cy="-4.6" r="3" fill="${pal.secondary}"/><circle cx="-4.4" cy="0.6" r="2.8" fill="${pal.secondary}"/><circle cx="4.4" cy="0.6" r="2.8" fill="${pal.secondary}"/><circle cx="0" cy="2.6" r="3" fill="${pal.primary}"/>`;
    inner += `<path d="M-1,-7 C-3.6,-3 -3,2 0,5" fill="none" stroke="${pal.highlight || '#ffffff'}" stroke-width="1.2" stroke-linecap="round"/>`;
  } else if (form === 'spike') {
    inner += `<path d="M-1.6,-9 C-3.4,-4 -3.2,2 0,7" fill="none" stroke="${pal.highlight || '#ffffff'}" stroke-width="1.2" stroke-linecap="round"/>`;
    inner += `<circle cx="1.8" cy="-4" r="1.6" fill="${pal.secondary}"/><circle cx="-1.8" cy="0.4" r="1.6" fill="${pal.secondary}"/><circle cx="1.7" cy="4" r="1.5" fill="${pal.secondary}"/>`;
  } else {
    inner += `<path d="M-1.4,-7 C-2.8,-3 -2.6,1 -0.8,4" fill="none" stroke="${pal.highlight || '#ffffff'}" stroke-width="1.4" stroke-linecap="round"/>`;
    inner += `<path d="M1.2,-6 C2.6,-2 2.4,1 1,3.6" fill="none" stroke="${line}" stroke-width="1" stroke-linecap="round"/>`;
  }
  return `
    <g>
      <path d="${d}" fill="${line}" stroke="${line}" stroke-width="2.1" stroke-linejoin="round"/>
      <path d="${d}" fill="${fill}"/>
      ${inner}
      <path d="M-1.5,6.4 C-5,5.8 -7,3 -6.2,-0.2 C-4,1.4 -2.4,3.8 -1.5,6.4 Z" fill="${pal.sepal || '#6f9e66'}" stroke="${sepalLine}" stroke-width="1.3" stroke-linejoin="round"/>
      <path d="M1.5,6.4 C5,5.8 7,3 6.2,-0.2 C4,1.4 2.4,3.8 1.5,6.4 Z" fill="${pal.sepal || '#6f9e66'}" stroke="${sepalLine}" stroke-width="1.3" stroke-linejoin="round"/>
    </g>`;
}

/**
 * 迷你盛放：以本地原点 (0,0) 为花头中心绘制（定位/缩放由 buildEntryArt 负责）。
 * - spike：由 flowerCfg.tiers 同源生成穗状小花链（每层取左右两端，≤12 朵）
 * - cluster：由 flowerCfg.tiers 抽样 ≤8 朵四瓣小花（保留簇形）
 * - 径向/特例：由主花头最外两层几何等比归一化到统一目标半径（MINI_ENTRY.bloomRadius），
 *   描边同步补偿回固定视觉线宽；calla 可通过 opts.normalize=false 特判保留狭长花型。
 */
export function miniBloomMarkup(flowerCfg, pal, form = 'radial', opts = {}) {
  const line = miniLine(pal.line || '#7a2f47');
  const centerLine = miniLine(pal.centerLine || '#a8842a');
  const fillA = pal.fillA || pal.primary || '#f3a3bd';
  const fillB = pal.fillB || pal.secondary || '#e883a4';
  const center = pal.center || '#f3d66b';

  if (form === 'spike') {
    const seeds = miniSpikeSeeds(flowerCfg);
    const { pts } = miniSpread(seeds, 7.5, 16, false);
    let out = '';
    pts.forEach((p, i) => {
      const rr = +(4.3 * Math.max(0.58, Math.min(1.02, p.s))).toFixed(2);
      const cx = p.px.toFixed(2), cy = p.py.toFixed(2);
      const rx = +(rr * 0.92).toFixed(2);
      out += `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${rr}" fill="${i % 2 ? fillB : fillA}" stroke="${line}" stroke-width="2" stroke-linejoin="round"/>`
        + `<circle cx="${cx}" cy="${cy}" r="${(rr * 0.3).toFixed(2)}" fill="${center}" stroke="${centerLine}" stroke-width="1"/>`;
    });
    return `<g>${out}</g>`;
  }
  if (form === 'cluster') {
    const seeds = miniClusterSeeds(flowerCfg);
    const { pts } = miniSpread(seeds, 12.5, 11.5, false);
    const petal = 'M0,0 C-3,-1 -4.6,-4 -4,-7 C-2.4,-8.6 2.4,-8.6 4,-7 C4.6,-4 3,-1 0,0 Z';
    const fScale = 0.5;
    const sw = +(1.9 / fScale).toFixed(2);
    let out = '';
    pts.forEach((p, i) => {
      const x = p.px.toFixed(2), y = p.py.toFixed(2);
      const rotBase = (p.rot || 0) + i * 12;
      let fl = '';
      for (let k = 0; k < 4; k++) {
        fl += `<path d="${petal}" transform="rotate(${(rotBase + k * 90).toFixed(1)}) translate(0,-0.9)" fill="${i % 2 ? fillB : fillA}" stroke="${line}" stroke-width="${sw}" stroke-linejoin="round"/>`;
      }
      out += `<g transform="translate(${x},${y}) scale(${fScale})">${fl}<circle cx="0" cy="0" r="${(1.9 / fScale).toFixed(2)}" fill="${center}" stroke="${centerLine}" stroke-width="${(1.1 / fScale).toFixed(2)}"/></g>`;
    });
    return `<g>${out}</g>`;
  }

  // 径向 / 两侧对称 / 特例：由主花头最外两层几何缩微并归一到统一视觉尺寸
  const items = miniRadialItems(flowerCfg);
  const coreD = flowerCfg.miniCore || `<circle cx="0" cy="0" r="2.8" fill="${center}" stroke="${centerLine}" stroke-width="1.2"/>`;
  if (!items.length) return `<g>${coreD}</g>`;
  const bloomS = opts.bloomS == null ? MINI_ENTRY.bloomS : opts.bloomS;
  const normalize = opts.normalize !== false;
  let k = 1;
  if (normalize) {
    const natural = Math.max(miniRadialSpan(items, 2.6), 3.4);
    const targetLocal = MINI_ENTRY.bloomRadius / bloomS;
    if (natural > 0.01) k = targetLocal / natural;
  }
  const outlineW = +(2.6 / k).toFixed(2);
  let out = '';
  items.forEach((it) => {
    const itemLine = miniLine(it.line || pal.line || '#7a2f47');
    const tr = `rotate(${it.a.toFixed(2)}) translate(0,${(-it.r).toFixed(2)}) rotate(${it.tilt.toFixed(2)}) scale(${it.sx.toFixed(3)},${it.sy.toFixed(3)})`;
    out += `<g transform="${tr}">`
      + `<path d="${it.path}" fill="${itemLine}" stroke="${itemLine}" stroke-width="${outlineW}" stroke-linejoin="round"/>`
      + `<path d="${it.path}" fill="${it.fill}"/></g>`;
  });
  return `<g transform="scale(${k.toFixed(4)})">${out}${coreD}</g>`;
}

/**
 * 生成顶栏入口 bud/bloom 内层 SVG（不含外层 <svg>，由 bloom.js stageSet 包裹）。
 * pal: { primary, secondary, line, center, centerLine, fillA, fillB, budFill, highlight, sepal, sepalLine }
 * flowerCfg: 传给 radialFlower/spikeFlower 的配置（用于迷你花型几何）
 * opts: { budY, bloomY, bloomS, normalize } —— 定位/缩放/是否归一化只在这里统一施加
 */
export function buildEntryArt(pal, flowerCfg, form = 'radial', opts = {}) {
  const axisX = MINI_ENTRY.axisX;
  const budY = opts.budY == null ? MINI_ENTRY.budY : opts.budY;
  const budInner = `<g class="bloom-entry__sway">${MINI_STEM_BUD}<g transform="translate(${axisX},${budY})" data-role="miniBud">${miniBudMarkup(pal, form)}</g></g>${MINI_EARTH}`;
  const bloomY = opts.bloomY == null ? MINI_ENTRY.bloomY : opts.bloomY;
  const bloomS = opts.bloomS == null ? MINI_ENTRY.bloomS : opts.bloomS;
  const normalize = opts.normalize !== false;
  const bloomInner = `<g class="bloom-entry__sway">${MINI_STEM_BLOOM}<g transform="translate(${axisX},${bloomY}) scale(${bloomS})" data-role="miniFlower">${miniBloomMarkup(flowerCfg, pal, form, { bloomS, normalize })}</g></g>${MINI_EARTH}`;
  return { budInner, bloomInner };
}

/* ───────────────────────── 通用小部件 ───────────────────────── */

/** 生成实色叶萼/萼片路径（每个物种可改尺寸/颜色） */
export function sepalPath(scale = 1) {
  const s = scale;
  return `M0,0 C${-3.4 * s},${-4 * s} ${-3 * s},${-10 * s} 0,${-13.5 * s} C${3 * s},${-10 * s} ${3.4 * s},${-4 * s} 0,0 Z`;
}

/** 生成基础绿色花苞壳路径（圆卵形，尺寸与收口可按物种缩放） */
export function ovoidShellD(w = 12, top = -38, bot = 7) {
  return `M0,${bot} C${-w},${bot - 4} ${-w - 1},${top + 12} ${-w * 0.55},${top + 4} C${-w * 0.3},${top} ${-w * 0.12},${top - 1} 0,${top - 2} C${w * 0.12},${top - 1} ${w * 0.3},${top} ${w * 0.55},${top + 4} C${w + 1},${top + 12} ${w},${bot - 4} 0,${bot} Z`;
}

/** 给花头配置追加一条「花苞壳三层」html（深色描边 + 填色 + 高光），传纯色避免引用外部渐变 */
export function shellHtml(d, fill, line, hiPath, hiColor) {
  return `<path d="${d}" fill="${line}" stroke="${line}" stroke-width="2.2" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>`
    + `<path d="${d}" fill="${fill}"/>`
    + (hiPath ? `<path d="${hiPath}" fill="none" stroke="${hiColor || '#ffffff'}" stroke-width="1.8" stroke-linecap="round" vector-effect="non-scaling-stroke"/>` : '');
}

/** 生成花心常用花纹：深色外圈 + 亮色内盘 + 中心点/环点（纯色） */
export function coreDisc(r, fill, ring, dotColor, dotCount = 0, dotR = 1.2, dotRad = 0) {
  let out = `<circle cx="0" cy="0" r="${r}" fill="${ring}" stroke="${ring}" stroke-width="2" vector-effect="non-scaling-stroke"/>`;
  out += `<circle cx="0" cy="0" r="${Math.max(0.6, r - 1.6).toFixed(2)}" fill="${fill}"/>`;
  if (dotCount > 0) {
    for (let i = 0; i < dotCount; i++) {
      const a = (i / dotCount) * TAU;
      out += `<circle cx="${(Math.cos(a) * dotRad).toFixed(2)}" cy="${(Math.sin(a) * dotRad).toFixed(2)}" r="${dotR}" fill="${dotColor}"/>`;
    }
  }
  return out;
}
