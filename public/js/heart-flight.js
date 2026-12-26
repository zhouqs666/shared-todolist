/**
 * 心意飞向顶栏桃心 —— Canvas 共享弧线层（方案 B：同骨架 + 两种表情）
 *
 * 来源：2026-12-26「花房改版」定稿 Canvas 动效（heart-flight.js 原型整合）。
 * 真实 APP 里「心里话」（messages.js）与「花礼」（bloom.js 送花 / 收花）共用这一条归心弧线：
 *   - 覆盖层：单个 position:fixed 全视口 Canvas（挂 root=document.body，aria-hidden，pointer-events:none，
 *     z-index 13305，高于花房/面板/礼物卡）；仅在有飞行/散瓣时跑单时钟 rAF，结束后清屏停表
 *   - 起点：触发按钮中心（发送、送出去、收下；可由 fromPoint 指定视口坐标，元素已隐藏也能起飞）
 *   - 终点：#anniHeart 中心（操作者本端屏幕上的同一颗桃心）
 *   - 弧线：真实三次贝塞尔（起段轻扬、后段收拢向桃心，对应原 fly-to-heart 70% 控制点 x*0.85 / y*0.7-30px），
 *     飞行 0.95s（cubic-bezier(0.16,1,0.3,1) 缓动）；到达桃心：0.6s 心跳 + 花礼 5 瓣散开（Canvas 绘制）
 *   - 降级：prefers-reduced-motion、动效关（motion:false）或缺少桃心/挂载点 → 跳过飞行，直接到达
 *
 * 两种表情：
 *   - note   = 柔光点（rose-400 径向渐变，无尾迹、无散瓣；保持 test_note_ceremony 行为）
 *   - flower = 五瓣小花（rose-500 同色，Path2D 填充）+ 2 片花瓣尾迹（延迟 72/152ms，0.78s）；
 *     到达时桃心 0.6s 心跳 + 5 瓣散开（0.76s）
 *
 * 坐标：全部为视口（clientX/clientY）坐标；Canvas 固定覆盖视口。
 * 调试：window.__bloomHeartFlight 暴露最近一次飞行的状态（E2E 断言用，不参与产品逻辑）。
 */

const FLIGHT_MS = 950;
const TRAIL_MS = 780;
const BURST_MS = 760;
const PULSE_MS = 600;
const DPR_MAX = 2.5;
const TAU = Math.PI * 2;
const FLOWER_PATH = 'M12.04 6.05 L11.82 6.25 L11.54 6.41 L11.22 6.52 L10.85 6.58 L10.81 6.71 L11.07 6.97 L11.27 7.25 L11.39 7.55 L11.46 7.84 L11.47 8.12 L11.41 8.38 L11.31 8.61 L11.15 8.80 L10.95 8.95 L10.72 9.04 L10.47 9.07 L10.21 9.03 L9.94 8.94 L9.68 8.79 L9.45 8.58 L9.24 8.31 L9.07 7.98 L8.93 7.98 L8.76 8.31 L8.55 8.58 L8.32 8.79 L8.06 8.94 L7.79 9.03 L7.53 9.07 L7.28 9.04 L7.05 8.95 L6.85 8.80 L6.69 8.61 L6.59 8.38 L6.53 8.12 L6.54 7.84 L6.61 7.55 L6.73 7.25 L6.93 6.97 L7.19 6.71 L7.15 6.58 L6.78 6.52 L6.46 6.41 L6.18 6.25 L5.96 6.05 L5.79 5.83 L5.68 5.58 L5.63 5.33 L5.64 5.09 L5.72 4.85 L5.85 4.65 L6.04 4.47 L6.27 4.34 L6.54 4.26 L6.84 4.24 L7.15 4.27 L7.48 4.36 L7.81 4.53 L7.92 4.45 L7.86 4.08 L7.88 3.74 L7.94 3.43 L8.06 3.16 L8.22 2.93 L8.42 2.75 L8.64 2.62 L8.88 2.56 L9.12 2.56 L9.36 2.62 L9.58 2.75 L9.78 2.93 L9.94 3.16 L10.06 3.43 L10.12 3.74 L10.14 4.08 L10.08 4.45 L10.19 4.53 L10.52 4.36 L10.85 4.27 L11.16 4.24 L11.46 4.26 L11.73 4.34 L11.96 4.47 L12.15 4.65 L12.28 4.85 L12.36 5.09 L12.37 5.33 L12.32 5.58 L12.21 5.83 Z M8.45 6.05A0.55 0.55 0 1 0 9.55 6.05A0.55 0.55 0 1 0 8.45 6.05Z';

let flowerPath = null;
function getFlowerPath() {
  if (!flowerPath && typeof Path2D !== 'undefined') flowerPath = new Path2D(FLOWER_PATH);
  return flowerPath;
}

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const clamp01 = (u) => (u < 0 ? 0 : u > 1 ? 1 : u);
const seg01 = (t, a, b) => clamp01((t - a) / (b - a));
const lerp = (a, b, u) => a + (b - a) * u;
const smooth = (u) => { const x = clamp01(u); return x * x * (3 - 2 * x); };

function keyframes(keys, u) {
  if (u <= keys[0][0]) return keys[0][1];
  for (let i = 0; i < keys.length - 1; i += 1) {
    if (u <= keys[i + 1][0]) {
      const k = (u - keys[i][0]) / Math.max(1e-6, keys[i + 1][0] - keys[i][0]);
      return keys[i][1] + (keys[i + 1][1] - keys[i][1]) * k;
    }
  }
  return keys[keys.length - 1][1];
}

/** 复刻 style.css 的 --ease: cubic-bezier(0.16, 1, 0.3, 1) */
function makeCubicBezierEase(x1, y1, x2, y2) {
  const cx = 3 * x1;
  const bx = 3 * (x2 - x1) - cx;
  const ax = 1 - cx - bx;
  const cy = 3 * y1;
  const by = 3 * (y2 - y1) - cy;
  const ay = 1 - cy - by;
  const sx = (t) => ((ax * t + bx) * t + cx) * t;
  const sy = (t) => ((ay * t + by) * t + cy) * t;
  return (x) => {
    const xx = clamp01(x);
    if (xx <= 0) return 0;
    if (xx >= 1) return 1;
    let lo = 0;
    let hi = 1;
    let t = xx;
    for (let i = 0; i < 9; i += 1) {
      const v = sx(t);
      if (v < xx) lo = t; else hi = t;
      t = (lo + hi) / 2;
    }
    return sy(t);
  };
}
const EASE_HEART = makeCubicBezierEase(0.16, 1, 0.3, 1);

function cubicPoint(p0, c1, c2, p3, t) {
  const it = 1 - t;
  const a = it * it * it;
  const b = 3 * it * it * t;
  const c = 3 * it * t * t;
  const d = t * t * t;
  return {
    x: a * p0.x + b * c1.x + c * c2.x + d * p3.x,
    y: a * p0.y + b * c1.y + c * c2.y + d * p3.y,
  };
}

/** 三次贝塞尔弧线：起段轻扬、后段收拢向顶栏桃心（对应原 fly-to-heart 70% 控制点） */
function makeArc(sx, sy, ex, ey) {
  const dx = ex - sx;
  const dy = ey - sy;
  const dist = Math.hypot(dx, dy);
  const bulge = clamp(dist * 0.22, 6, 46);
  return {
    p0: { x: sx, y: sy },
    c1: { x: sx + dx * 0.22, y: sy + dy * 0.12 - bulge * 0.55 },
    c2: { x: sx + dx * 0.80, y: sy + dy * 0.64 - bulge },
    p3: { x: ex, y: ey },
  };
}

const pulseTimers = new WeakMap();

export function prefersReducedMotion() {
  try {
    return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  } catch (_e) {
    return false;
  }
}

/**
 * 桃心接收跳动（与真实 APP pulseHeart 同款 .topbar__heart--receive，0.6s）。
 * mode='motion' → .heart-motion；mode='flat' → .heart-flat（降级静态接收）。
 * 用 WeakMap 保存计时器，连续两次到达时不会提前摘掉类。
 */
export function pulseHeart(heartEl, mode) {
  const heart = heartEl || (typeof document !== 'undefined' ? document.getElementById('anniHeart') : null);
  if (!heart) return;
  const prev = pulseTimers.get(heart);
  if (prev) clearTimeout(prev);
  heart.classList.remove('topbar__heart--receive', 'heart-motion', 'heart-flat');
  void heart.offsetWidth; // 强制 reflow 重启动画
  heart.classList.add('topbar__heart--receive');
  if (mode === 'motion') heart.classList.add('heart-motion');
  else if (mode === 'flat') heart.classList.add('heart-flat');
  const timer = setTimeout(() => {
    pulseTimers.delete(heart);
    heart.classList.remove('topbar__heart--receive', 'heart-motion', 'heart-flat');
  }, PULSE_MS);
  pulseTimers.set(heart, timer);
}

/* ───────────────────────── 调试快照（E2E 断言用） ───────────────────────── */
const debugState = {
  layer: false,
  active: false,
  flights: 0,
  sparks: 0,
  kinds: [],
  lastKind: null,
  lastBurst: 0,
  lastStart: null,
  lastEnd: null,
  lastArc: null,
  arrived: 0,
  reducedSkips: 0,
};

function publishDebug(L) {
  if (typeof window === 'undefined') return;
  debugState.layer = !!(L && L.canvas);
  debugState.active = !!(L && (L.flights.length || L.sparks.length));
  debugState.flights = L ? L.flights.length : 0;
  debugState.sparks = L ? L.sparks.length : 0;
  debugState.kinds = L ? L.flights.map((f) => f.kind) : [];
  window.__bloomHeartFlight = {
    ...debugState,
    kinds: debugState.kinds.slice(),
    lastArc: debugState.lastArc ? { ...debugState.lastArc } : null,
    lastStart: debugState.lastStart ? { ...debugState.lastStart } : null,
    lastEnd: debugState.lastEnd ? { ...debugState.lastEnd } : null,
  };
}

/* ───────────────────────── 覆盖层 Canvas 管理 ───────────────────────── */
const layers = new WeakMap();

function ensureLayer(root) {
  let L = layers.get(root);
  if (L && L.canvas && L.canvas.parentNode === root) {
    if (!L.ctx) L.ctx = L.canvas.getContext('2d');
    return L;
  }
  let canvas = null;
  for (const child of root.children) {
    if (child.classList && child.classList.contains('bloom-heart-canvas')) { canvas = child; break; }
  }
  if (!canvas) {
    canvas = document.createElement('canvas');
    canvas.className = 'bloom-heart-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    root.appendChild(canvas);
  }
  L = { root, canvas, ctx: canvas.getContext('2d'), w: 0, h: 0, dpr: 0, flights: [], sparks: [], raf: 0 };
  layers.set(root, L);
  publishDebug(L);
  return L;
}

/** 固定全视口覆盖层：尺寸取视口（innerWidth/innerHeight），坐标即视口坐标（clientX/clientY） */
function fitLayer(L) {
  const vw = (typeof window !== 'undefined' && window.innerWidth)
    || (typeof document !== 'undefined' && document.documentElement && document.documentElement.clientWidth)
    || 390;
  const vh = (typeof window !== 'undefined' && window.innerHeight)
    || (typeof document !== 'undefined' && document.documentElement && document.documentElement.clientHeight)
    || 844;
  const w = Math.max(1, Math.round(vw));
  const h = Math.max(1, Math.round(vh));
  const dpr = Math.min(DPR_MAX, (typeof window !== 'undefined' && window.devicePixelRatio) || 1);
  const bw = Math.round(w * dpr);
  const bh = Math.round(h * dpr);
  if (L.canvas.width !== bw || L.canvas.height !== bh) {
    L.canvas.width = bw;
    L.canvas.height = bh;
  }
  L.w = w;
  L.h = h;
  L.dpr = dpr;
  if (L.ctx) L.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return L;
}

function readVar(root, name, fallback) {
  try {
    const v = getComputedStyle(root).getPropertyValue(name);
    return (v && v.trim()) || fallback;
  } catch (_e) {
    return fallback;
  }
}

/* ───────────────────────── 绘制 ───────────────────────── */
function drawPetal(ctx, x, y, w, h, rot, alpha, color) {
  if (alpha <= 0.008) return;
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, -h / 2);
  ctx.bezierCurveTo(w / 2, -h / 2, w / 2, h / 2, 0, h / 2);
  ctx.bezierCurveTo(-w / 2, h / 2, -w / 2, -h / 2, 0, -h / 2);
  ctx.fill();
  ctx.restore();
}

function drawFlower(ctx, x, y, size, rot, scale, alpha, color) {
  if (alpha <= 0.008) return;
  const path = getFlowerPath();
  if (!path) return;
  const unit = (size * scale) / 7; // 原 SVG viewBox=7×7（5.5..12.5 / 2.4..9.4），中心 (9, 5.9)
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.scale(unit, unit);
  ctx.translate(-9, -5.9);
  ctx.fillStyle = color;
  ctx.fill(path, 'evenodd');
  ctx.restore();
}

function drawNoteDot(ctx, x, y, scale, alpha, rose400) {
  if (alpha <= 0.008) return;
  const R = 11 * scale;
  ctx.save();
  ctx.globalAlpha *= alpha;
  const g = ctx.createRadialGradient(x, y, 0, x, y, R);
  g.addColorStop(0, 'rgba(255,235,240,1)');
  g.addColorStop(0.42, rose400);
  g.addColorStop(0.72, 'rgba(232,132,168,0.4)');
  g.addColorStop(1, 'rgba(232,132,168,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, R, 0, TAU);
  ctx.fill();
  // 柔光核
  ctx.globalAlpha *= 0.55;
  ctx.fillStyle = 'rgba(255,240,245,0.9)';
  ctx.beginPath();
  ctx.arc(x, y, 3.2 * scale, 0, TAU);
  ctx.fill();
  ctx.restore();
}

function drawFlight(ctx, f, elapsed) {
  const u = clamp01(elapsed / f.dur);
  const e = EASE_HEART(u);

  if (f.kind === 'flower') {
    // 2 片花瓣尾迹（延迟 72/152ms，短弧线，略微偏移终点）
    for (const tr of f.trails) {
      const tEl = elapsed - tr.delay;
      if (tEl < 0) continue;
      const tu = clamp01(tEl / tr.dur);
      if (tu >= 1) continue;
      const te = EASE_HEART(tu);
      const pos = cubicPoint(tr.p0, tr.c1, tr.c2, tr.p3, te);
      const alpha = Math.min(smooth(seg01(tu, 0, 0.15)), 1 - smooth(seg01(tu, 0.70, 1)));
      const sc = keyframes([[0, 0.4], [0.15, 1], [0.7, 0.85], [1, 0.3]], tu);
      const rot = (120 * te + tr.rot0) * (Math.PI / 180);
      drawPetal(ctx, pos.x, pos.y, 6 * sc, 9 * sc, rot, alpha * 0.95, f.colors.rose400);
    }
  }

  const pos = cubicPoint(f.p0, f.c1, f.c2, f.p3, e);
  const alpha = Math.min(smooth(seg01(u, 0, 0.15)), 1 - smooth(seg01(u, 0.80, 1)));
  const scale = keyframes([[0, 0.4], [0.15, 1], [0.7, 0.85], [1, 0.3]], smooth(u));
  if (f.kind === 'flower') {
    const rot = (120 * e) * (Math.PI / 180);
    drawFlower(ctx, pos.x, pos.y, 22, rot, scale, alpha, f.colors.rose500);
  } else {
    drawNoteDot(ctx, pos.x, pos.y, scale, alpha, f.colors.rose400);
  }
}

function spawnHeartBurst(L, endX, endY, colors, now) {
  const count = 5;
  for (let i = 0; i < count; i += 1) {
    const angle = -0.4 + (i / (count - 1)) * 2.1 + (i % 2 === 0 ? 0.05 : -0.05);
    const distance = 22 + (i % 3) * 4 + (i % 2) * 3;
    const bx = Math.cos(angle) * distance;
    const by = Math.sin(angle) * distance;
    L.sparks.push({
      x: endX, y: endY,
      bx, by,
      rot: bx * 3 + 60,
      t0: now,
      dur: BURST_MS,
      w: 7, h: 10,
      color: colors.rose400,
    });
  }
  debugState.lastBurst = count;
}

function drawSparks(ctx, L, now) {
  for (let i = L.sparks.length - 1; i >= 0; i -= 1) {
    const s = L.sparks[i];
    const el = now - s.t0;
    if (el >= s.dur) { L.sparks.splice(i, 1); continue; }
    const u = clamp01(el / s.dur);
    let px;
    let py;
    let sc;
    let a;
    let rotK;
    if (u < 0.22) {
      const k = smooth(u / 0.22);
      px = s.bx * 0.4 * k;
      py = s.by * 0.4 * k;
      sc = lerp(0.45, 1, k);
      a = 0.95 * k;
      rotK = 0.4 * k;
    } else {
      const k = smooth((u - 0.22) / 0.78);
      px = lerp(s.bx * 0.4, s.bx, k);
      py = lerp(s.by * 0.4, s.by + 12, k);
      sc = lerp(1, 0.65, k);
      a = 0.95 * (1 - k);
      rotK = 0.4 + 0.6 * k;
    }
    drawPetal(ctx, s.x + px, s.y + py, s.w * sc, s.h * sc, (s.rot * rotK) * (Math.PI / 180), a, s.color);
  }
}

function finishFlight(f) {
  pulseHeart(f.heart, f.kind === 'flower' ? 'motion' : undefined);
  if (typeof f.done === 'function') {
    const done = f.done;
    f.done = null;
    try { done(); } catch (_e) { /* ignore */ }
  }
}

function stepLayer(L, now) {
  L.raf = 0;
  if (!L.ctx) L.ctx = L.canvas.getContext('2d');
  if (!L.ctx) return;
  fitLayer(L);
  const ctx = L.ctx;
  ctx.setTransform(L.dpr, 0, 0, L.dpr, 0, 0);
  ctx.clearRect(0, 0, L.w, L.h);

  // 关动效 / reduced-motion：飞行中途切换也立即“直接到达”，不残留半空元素
  const reduced = prefersReducedMotion();
  if (reduced) {
    const flights = L.flights.splice(0);
    L.sparks = [];
    for (const f of flights) {
      pulseHeart(f.heart, f.kind === 'flower' ? 'flat' : undefined);
      if (typeof f.done === 'function') {
        const done = f.done;
        f.done = null;
        try { done(); } catch (_e) { /* ignore */ }
      }
    }
    publishDebug(L);
    return;
  }

  for (let i = L.flights.length - 1; i >= 0; i -= 1) {
    const f = L.flights[i];
    const elapsed = Math.max(0, now - f.t0);
    if (elapsed < f.dur) {
      drawFlight(ctx, f, elapsed);
      continue;
    }
    L.flights.splice(i, 1);
    debugState.arrived += 1;
    if (f.kind === 'flower') {
      spawnHeartBurst(L, f.endX, f.endY, f.colors, now);
    } else {
      debugState.lastBurst = 0;
    }
    finishFlight(f);
  }
  drawSparks(ctx, L, now);

  if (L.flights.length || L.sparks.length) {
    publishDebug(L);
    L.raf = requestAnimationFrame((t) => stepLayer(L, t));
  } else {
    ctx.clearRect(0, 0, L.w, L.h);
    publishDebug(L);
  }
}

function ensureLoop(L) {
  if (L.raf) return;
  L.raf = requestAnimationFrame((t) => stepLayer(L, t));
}

/**
 * 一份心意飞向顶栏桃心（Canvas 弧线覆盖层）。
 * @param {HTMLElement|null} fromEl 飞行起点（按钮/卡片中心）；元素即将被隐藏时请传 fromPoint
 * @param {{ kind?: 'note'|'flower', done?: Function, root?: HTMLElement, heart?: HTMLElement,
 *           fromPoint?: {x:number,y:number}, motion?: boolean }} [opts]
 *   fromPoint 为视口坐标（clientX/clientY）；motion=false 强制降级（不飞直接到达）
 * @returns {{ kind: string, element: HTMLCanvasElement, timer: number }|null}
 */
export function flyToHeart(fromEl, opts = {}) {
  const kind = opts.kind === 'flower' ? 'flower' : 'note';
  const done = typeof opts.done === 'function' ? opts.done : null;
  const heart = opts.heart || (typeof document !== 'undefined' ? document.getElementById('anniHeart') : null);
  const root = opts.root || (typeof document !== 'undefined' ? document.body : null);
  const allowMotion = opts.motion === undefined ? !prefersReducedMotion() : !!opts.motion;

  if (!heart || !root) {
    if (heart) pulseHeart(heart);
    if (done) done();
    return null;
  }

  let startX;
  let startY;
  const fromPoint = opts.fromPoint;
  if (fromPoint && Number.isFinite(fromPoint.x) && Number.isFinite(fromPoint.y)) {
    startX = fromPoint.x;
    startY = fromPoint.y;
  } else if (fromEl && fromEl.getBoundingClientRect) {
    const fromRect = fromEl.getBoundingClientRect();
    startX = fromRect.left + fromRect.width / 2;
    startY = fromRect.top + fromRect.height / 2;
  } else {
    startX = window.innerWidth / 2;
    startY = window.innerHeight / 2;
  }
  const heartRect = heart.getBoundingClientRect();
  const endX = heartRect.left + heartRect.width / 2;
  const endY = heartRect.top + heartRect.height / 2;
  const dx = endX - startX;
  const dy = endY - startY;

  const reduceMotion = !allowMotion || prefersReducedMotion();
  if (reduceMotion) {
    debugState.reducedSkips += 1;
    debugState.lastKind = kind;
    publishDebug(layers.get(root) || null);
    pulseHeart(heart, kind === 'flower' ? 'flat' : undefined);
    if (done) done();
    return null;
  }

  const L = ensureLayer(root);
  fitLayer(L);
  const now = performance.now();
  const colors = {
    rose500: readVar(root, '--rose-500', '#e884a8'),
    rose400: readVar(root, '--rose-400', '#ee9cba'),
  };
  const arc = makeArc(startX, startY, endX, endY);
  const flight = {
    kind, ...arc,
    startX, startY, endX, endY,
    t0: now, dur: FLIGHT_MS,
    done, heart, colors,
    trails: [],
  };
  if (kind === 'flower') {
    for (let i = 0; i < 2; i += 1) {
      const drift = 0.86 + i * 0.05;
      const jitterX = i === 0 ? 5 : -5;
      const jitterY = i === 0 ? -4 : 4;
      const tEndX = startX + dx * drift + jitterX;
      const tEndY = startY + dy * drift + jitterY;
      const tArc = makeArc(startX, startY, tEndX, tEndY);
      flight.trails.push({
        ...tArc,
        delay: 72 + i * 80,
        dur: TRAIL_MS,
        rot0: i === 0 ? 24 : -28,
      });
    }
  }
  debugState.lastKind = kind;
  debugState.lastStart = { x: +startX.toFixed(1), y: +startY.toFixed(1) };
  debugState.lastEnd = { x: +endX.toFixed(1), y: +endY.toFixed(1) };
  debugState.lastArc = {
    p0: { x: +arc.p0.x.toFixed(1), y: +arc.p0.y.toFixed(1) },
    c1: { x: +arc.c1.x.toFixed(1), y: +arc.c1.y.toFixed(1) },
    c2: { x: +arc.c2.x.toFixed(1), y: +arc.c2.y.toFixed(1) },
    p3: { x: +arc.p3.x.toFixed(1), y: +arc.p3.y.toFixed(1) },
  };
  L.flights.push(flight);
  publishDebug(L);
  ensureLoop(L);
  return { kind, element: L.canvas, timer: 0 };
}
