/**
 * 心里话 · 3D 玩具 / 弹簧果冻动效（生产模块，2026-12-30 定稿落地）
 *
 * 视觉依据：note-keyframes.html / note-keyframes.css（静态关键帧定稿）
 * 只被 messages.js 引用；动效全部为 DOM/CSS/sprite（无 canvas），由 rAF 单时钟驱动。
 * 顶栏桃心接收跳动由调用方负责（heart-flight.js 的 pulseHeart），本模块不直接操作桃心。
 *
 * 三块动效：
 *   1) 发送（≈1.65s）：蓄力 120 → 胖心蹦出 200 → 弹簧弧线飞行 780 → 撞进顶栏桃心 550
 *      - 描边按钮按压 nm-send-press（120ms，translateY 1 + 轻压缩 + 玫粉底）+ 蓄力光/波纹
 *      - 3D 胖心 scale .3→1.12→1，挤压 (1.08,.90)↔(.94,1.08)；云朵 / 小星弹开
 *      - 沿 makeArc（与 heart-flight.js 同款三次贝塞尔）飞行：3 团云朵泡泡 + 小星尾迹（无光点）
 *      - 撞进顶栏桃心：圆润光环 + 小桃心迸出（onArrived 由调用方触发桃心回弹/徽标）
 *   2) 长按充能：createChargeFx —— 已点亮字面冒头的小光珠 / 小星（DOM/CSS）
 *   3) 珍藏（≈4.05s，原 ~5.4s）：
 *      0    仪式开始：丝绒暗场落成、文字透亮
 *      140  逐字左→右熄灭（sweep 460ms）：字面抽丝成糖珠 / 小星 → 弧线旋向中心（≈900ms）
 *      1460 聚成 3D 胖心（sprite 172px @ 视口中央 / 38% 高度）
 *      1500 果冻心跳两下 1→1.11→1→1.055→1（620ms）+ 圆润波纹环
 *      2170 被光心吸走（430ms，缩成一小捧）
 *      2600 第一收点：封缄桃心位置的光爆 + 波纹环 + 小云朵尾迹（锚点实测封缄盒中心，缺失回退视口居中/145）
 *      3020 丝绒舞台层落位（接住暗场）→ 3050 弹窗淡出
 *      3100 光心二段飞行（520ms）：先向左下软弹，再拐进顶栏桃心；3 团云朵 + 小星
 *      3620 撞进顶栏桃心：果冻弹跳 1.0→1.34→0.95→1 + 光环 + 小桃心飘散
 *      3950 舞台淡出 → 4050 完成（由 messages.js 负责阅后即焚）
 *
 * 坐标系：视口坐标（fixed 全屏覆盖层 `.nm-layer` z300）+ 实际设备像素，无缩放换算；
 * 弧线 viewBox 跟随当前视口宽高，聚心位置按视口居中/比例高度自适应。
 */

const SPR_HEART = '/keyframe-assets/sprites/kf-heart.webp';
const SPR_CLOUD = '/keyframe-assets/sprites/kf-cloud.webp';
const SPR_STAR = '/keyframe-assets/sprites/kf-star.webp';
const SRC = { heart: SPR_HEART, 'heart-soft': SPR_HEART, cloud: SPR_CLOUD, star: SPR_STAR };

export const NOTE_SEND_TIMING = { press: 0, pop: 120, flight: 320, receive: 1100, end: 1650 };
export const NOTE_CHERISH_TIMING = {
  erode: 140, sweep: 460, form: 1460, beat: 1500, beatDur: 620,
  absorb: 2170, absorbDur: 430, seal: 2600, stageIn: 3020, modalFade: 3050,
  seed: 3100, seedDur: 520, arrive: 3620, stageOut: 3950, end: 4050,
};

/* ============================================================
   数学小工具
   ============================================================ */
const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);
const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, u) => a + (b - a) * u;
const seg = (t, a, b) => clamp01((t - a) / (b - a));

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

/** 复刻 style.css 的 cubic-bezier（与 heart-flight.js 同款实现） */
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
const EASE_HEART = makeCubicBezierEase(0.16, 1, 0.3, 1); // 归心弧线（同 heart-flight.js）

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
function quadPoint(p0, c, p1, t) {
  const u = 1 - t;
  return {
    x: u * u * p0.x + 2 * u * t * c.x + t * t * p1.x,
    y: u * u * p0.y + 2 * u * t * c.y + t * t * p1.y,
  };
}

/** 三次贝塞尔归心弧线（与 /js/heart-flight.js makeArc 同一公式：起段轻扬、后段收拢） */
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

function trailPos(curve, e, side) {
  const p = cubicPoint(curve.p0, curve.c1, curve.c2, curve.p3, e);
  const q = cubicPoint(curve.p0, curve.c1, curve.c2, curve.p3, Math.min(1, e + 0.012));
  let tx = q.x - p.x;
  let ty = q.y - p.y;
  const len = Math.hypot(tx, ty) || 1;
  tx /= len;
  ty /= len;
  return { x: p.x - ty * (side || 0), y: p.y + tx * (side || 0) };
}

/** 经典心形参数曲线（用于珠子聚心目标点） */
function heartPoint(t) {
  return [
    16 * Math.pow(Math.sin(t), 3),
    -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)),
  ];
}
function heartTarget(cx, cy, spread, rmax) {
  const t = Math.random() * Math.PI * 2;
  const [hx, hy] = heartPoint(t);
  const rr = Math.sqrt(Math.random()) * (rmax || 0.92);
  const k = 4.7 * spread;
  return { x: cx + hx * k * rr, y: cy + (hy - 2.54) * k * rr };
}

/* ============================================================
   DOM 构建 & 视口坐标
   ============================================================ */
function makeLocal(_root) {
  // 生产弹层是 fixed 全屏，覆盖层也 fixed 铺满视口：所有坐标直接取视口像素
  const w = Math.max(1, Math.round(window.innerWidth || document.documentElement.clientWidth || 390));
  const h = Math.max(1, Math.round(window.innerHeight || document.documentElement.clientHeight || 844));
  return {
    scale: 1,
    w,
    h,
    box(el) {
      const r = el.getBoundingClientRect();
      return {
        left: r.left,
        top: r.top,
        width: r.width,
        height: r.height,
        cx: r.left + r.width / 2,
        cy: r.top + r.height / 2,
      };
    },
  };
}

function createLayer(root, cls) {
  const layer = document.createElement('div');
  layer.className = `nm-layer ${cls}`;
  layer.setAttribute('aria-hidden', 'true');
  root.appendChild(layer);
  return layer;
}

function addGlow(layer, x, y, w, h, g1, g2, opacity = 0) {
  const el = document.createElement('span');
  el.className = 'nm-glow';
  el.style.left = `${x}px`;
  el.style.top = `${y}px`;
  el.style.width = `${w}px`;
  el.style.height = `${h}px`;
  if (g1) el.style.setProperty('--g1', g1);
  if (g2) el.style.setProperty('--g2', g2);
  el.style.opacity = String(opacity);
  layer.appendChild(el);
  return el;
}
function addRing(layer, variant, x, y, w, h, opacity = 0) {
  const el = document.createElement('span');
  el.className = `nm-ring nm-ring--${variant}`;
  el.style.left = `${x}px`;
  el.style.top = `${y}px`;
  el.style.width = `${w}px`;
  el.style.height = `${h}px`;
  el.style.opacity = String(opacity);
  layer.appendChild(el);
  return el;
}
function addSprite(layer, variant, x, y, w, rot = 0, opacity = 1) {
  const el = document.createElement('img');
  el.className = `nm-sprite nm-sprite--${variant}`;
  el.src = SRC[variant] || SPR_HEART;
  el.alt = '';
  el.draggable = false;
  el.style.left = `${x}px`;
  el.style.top = `${y}px`;
  el.style.width = `${w}px`;
  el.style.setProperty('--rot', `${rot}deg`);
  el.style.opacity = String(opacity);
  layer.appendChild(el);
  return el;
}
function addBead(layer, x, y, size, variant = '') {
  const el = document.createElement('i');
  el.className = `nm-bead${variant ? ` nm-bead--${variant}` : ''}`;
  el.style.left = `${x}px`;
  el.style.top = `${y}px`;
  el.style.width = `${size}px`;
  el.style.height = `${size}px`;
  layer.appendChild(el);
  return el;
}
function addSpark(layer, x, y, size) {
  const el = document.createElement('i');
  el.className = 'nm-spark';
  el.style.left = `${x}px`;
  el.style.top = `${y}px`;
  el.style.width = `${size}px`;
  el.style.height = `${size}px`;
  layer.appendChild(el);
  return el;
}
function setSprite(el, x, y, o = {}) {
  if (!el) return;
  el.style.left = `${x.toFixed(2)}px`;
  el.style.top = `${y.toFixed(2)}px`;
  if (o.w != null) el.style.width = `${o.w.toFixed(2)}px`;
  if (o.rot != null) el.style.setProperty('--rot', `${o.rot.toFixed(2)}deg`);
  if (o.sx != null) el.style.setProperty('--sx', o.sx.toFixed(3));
  if (o.sy != null) el.style.setProperty('--sy', o.sy.toFixed(3));
  if (o.opacity != null) el.style.opacity = o.opacity.toFixed(3);
}

/** 一簇会被「弹开」的云朵 / 小星 / 光珠 / 火星（先向外过冲，再停住淡出） */
function createBurst(layer, cx, cy, items, baseT, opts = {}) {
  const dur = opts.dur || 360;
  const hold = opts.hold ?? 80;
  const fade = opts.fade ?? 160;
  const out = [];
  for (const it of items) {
    let el;
    if (it.kind === 'sprite') el = addSprite(layer, it.variant, cx + (it.dx || 0), cy + (it.dy || 0), it.w, it.rot || 0, 0);
    else if (it.kind === 'bead') el = addBead(layer, cx + (it.dx || 0), cy + (it.dy || 0), it.w, it.variant || '');
    else el = addSpark(layer, cx + (it.dx || 0), cy + (it.dy || 0), it.w);
    out.push({
      el, kind: it.kind, it,
      t0: baseT + (it.delay || 0),
      dur: it.dur || dur,
      hold: it.hold ?? hold,
      fade: it.fade ?? fade,
    });
  }
  return out;
}
function updateBurst(list, now, cx, cy) {
  for (const b of list) {
    const it = b.it || {};
    const e = now - b.t0;
    if (e < 0) { b.el.style.opacity = '0'; continue; }
    const p = clamp01(e / b.dur);
    let op = it.op ?? 1;
    op *= clamp01(e / (it.inDur ?? Math.min(80, b.dur * 0.4)));
    if (it.fadeLinear) op *= Math.pow(1 - p, 1.35);
    const fe = e - (b.dur + b.hold);
    if (fe > 0) op *= 1 - clamp01(fe / b.fade);
    if (op <= 0.002) { b.el.style.opacity = '0'; continue; }
    if (b.kind === 'glow') {
      const s = keyframes([[0, it.from ?? 0.35], [1, 1]], easeOutCubic(p));
      b.el.style.setProperty('--s', s.toFixed(3));
      b.el.style.opacity = op.toFixed(3);
    } else if (b.kind === 'ring') {
      const s = keyframes([[0, it.from ?? 0.3], [0.72, 1.05], [1, 1]], easeOutCubic(p));
      b.el.style.setProperty('--s', s.toFixed(3));
      b.el.style.opacity = op.toFixed(3);
    } else {
      const k = keyframes([[0, 0.2], [0.62, 1.12], [0.84, 0.96], [1, 1]], p);
      const sc = keyframes([[0, 0.2], [0.5, 1.12], [0.78, 0.94], [1, 1]], p);
      const dx = (it.dx || 0) * k;
      const dy = (it.dy || 0) * k + (it.grav || 0) * p * p;
      b.el.style.left = `${(cx + dx).toFixed(2)}px`;
      b.el.style.top = `${(cy + dy).toFixed(2)}px`;
      b.el.style.opacity = op.toFixed(3);
      if (b.kind === 'sprite') {
        if (it.rot != null) b.el.style.setProperty('--rot', `${(it.rot + (it.spin || 0) * p).toFixed(2)}deg`);
        b.el.style.setProperty('--sx', sc.toFixed(3));
        b.el.style.setProperty('--sy', sc.toFixed(3));
      } else {
        b.el.style.setProperty('--s', sc.toFixed(3));
      }
    }
  }
}

/* ============================================================
   1) 发送动效
   ============================================================ */
export function runNoteSend({ root, sendBtn, heartEl, badgeEl, onArrived, onDone }) {
  const L = makeLocal(root);
  const layer = createLayer(root, 'nm-layer--send');
  layer.dataset.phase = 'press';

  const btn = L.box(sendBtn);
  const hb = heartEl ? L.box(heartEl) : null;
  const ex = hb ? hb.cx : 37;
  const ey = hb ? hb.cy : 80;
  const bx = btn.cx;
  const by = btn.cy;
  // 胖心从按钮位置向上蹦到信纸下缘（关键帧 S2：195,662 → 上移 132px）
  const rise = Math.min(132, Math.max(0, by - 320));
  const px = bx;
  const py = by - rise;

  const T = NOTE_SEND_TIMING;
  const POP = T.flight - T.pop;      // 200
  const FLY = T.receive - T.flight;  // 780

  const start = performance.now();
  let aborted = false;
  let raf = 0;
  let popOn = false;
  let flyOn = false;
  let recvOn = false;
  const setPhase = (p) => { layer.dataset.phase = p; };

  /* --- 蓄力（0–120ms）--- */
  const pressGlow = addGlow(layer, bx, by + 10, 250, 150, 'rgba(255,210,150,.5)', 'rgba(255,170,140,.2)');
  const warmRing = addRing(layer, 'warm', bx, by + 10, 236, 66);
  const warmRing2 = addRing(layer, 'warm-soft', bx, by + 10, 160, 46);
  const pressBurst = createBurst(layer, bx, by, [
    { kind: 'sprite', variant: 'star', dx: 123, dy: -24, w: 24, rot: 12, op: 1 },
    { kind: 'sprite', variant: 'star', dx: -137, dy: -46, w: 22, rot: -16, op: 1, delay: 24 },
    { kind: 'sprite', variant: 'star', dx: 105, dy: 28, w: 16, rot: 10, op: 0.95, delay: 46 },
    { kind: 'spark', dx: 112, dy: -32, w: 12, op: 0.95, delay: 10 },
    { kind: 'spark', dx: -109, dy: -12, w: 10, op: 0.9, delay: 28 },
    { kind: 'spark', dx: -67, dy: -64, w: 9, op: 0.85, delay: 40 },
    { kind: 'bead', variant: '', dx: -101, dy: -34, w: 8, op: 0.9, delay: 16 },
    { kind: 'bead', variant: 'gold', dx: 109, dy: -36, w: 7, op: 0.9, delay: 34 },
  ], 0, { dur: 230, hold: 90, fade: 170 });

  /* --- 蹦出（120–320ms）--- */
  let popFx = [];
  let heartSprite = null;
  let arc = null;
  let guide = null;
  let flyGlow = null;
  let trails = [];
  let recvFx = [];
  let recvRings = [];

  function setupPop() {
    popOn = true;
    setPhase('pop');
    popFx = [];
    const glow = addGlow(layer, px, py + 2, 380, 330, 'rgba(255,176,160,.62)', 'rgba(255,150,170,.22)');
    popFx.push({ el: glow, kind: 'glow', it: { from: 0.42, op: 1, inDur: 90 }, t0: T.pop, dur: 110, hold: 300, fade: 220 });
    const r1 = addRing(layer, 'pink-soft', px, py, 198, 192);
    const r2 = addRing(layer, 'cream', px, py, 160, 152);
    popFx.push({ el: r1, kind: 'ring', it: { from: 0.35, op: 0.95, inDur: 70 }, t0: T.pop, dur: 300, hold: 80, fade: 200 });
    popFx.push({ el: r2, kind: 'ring', it: { from: 0.35, op: 0.9, inDur: 70 }, t0: T.pop + 6, dur: 300, hold: 80, fade: 200 });
    popFx = popFx.concat(createBurst(layer, px, py, [
      { kind: 'sprite', variant: 'cloud', dx: -93, dy: 44, w: 72, rot: -6, op: 0.92 },
      { kind: 'sprite', variant: 'cloud', dx: 99, dy: 48, w: 48, rot: 5, op: 0.72, delay: 36 },
      { kind: 'sprite', variant: 'star', dx: 105, dy: -66, w: 30, rot: 12, op: 1, delay: 8 },
      { kind: 'sprite', variant: 'star', dx: -107, dy: -36, w: 24, rot: -14, op: 1, delay: 26 },
      { kind: 'sprite', variant: 'star', dx: 77, dy: 40, w: 18, rot: 8, op: 1, delay: 46 },
      { kind: 'spark', dx: -35, dy: -84, w: 14, op: 1, delay: 18 },
      { kind: 'spark', dx: 45, dy: -72, w: 12, op: 1, delay: 34 },
      { kind: 'spark', dx: -109, dy: 28, w: 10, op: 0.9, delay: 24 },
      { kind: 'spark', dx: 127, dy: 10, w: 10, op: 0.9, delay: 44 },
      { kind: 'bead', variant: '', dx: -49, dy: 54, w: 10, op: 0.95, delay: 14 },
      { kind: 'bead', variant: 'gold', dx: 55, dy: 58, w: 8, op: 0.95, delay: 30 },
      { kind: 'bead', variant: 'cream', dx: 137, dy: 54, w: 6, op: 0.9, delay: 48 },
      { kind: 'bead', variant: 'cream', dx: -129, dy: 40, w: 7, op: 0.9, delay: 22 },
    ], T.pop, { dur: 300, hold: 60, fade: 190 }));
    heartSprite = addSprite(layer, 'heart', bx, by, 150, 0, 0);
  }

  /* --- 弹簧弧线飞行（320–1100ms）--- */
  function setupFlight() {
    flyOn = true;
    setPhase('flight');
    arc = makeArc(px, py, ex, ey);
    const d = `M${arc.p0.x.toFixed(1)} ${arc.p0.y.toFixed(1)} C${arc.c1.x.toFixed(1)} ${arc.c1.y.toFixed(1)} ${arc.c2.x.toFixed(1)} ${arc.c2.y.toFixed(1)} ${arc.p3.x.toFixed(1)} ${arc.p3.y.toFixed(1)}`;
    const ns = 'http://www.w3.org/2000/svg';
    guide = document.createElementNS(ns, 'svg');
    guide.setAttribute('class', 'nm-arc');
    guide.setAttribute('viewBox', `0 0 ${L.w} ${L.h}`);
    guide.innerHTML = `<path class="nm-arc__soft" d="${d}"/><path class="nm-arc__dash" d="${d}"/><circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="5" fill="rgba(255,190,170,.85)"/><circle cx="${ex.toFixed(1)}" cy="${ey.toFixed(1)}" r="7" fill="none" stroke="rgba(255,170,190,.7)" stroke-width="2.4"/>`;
    guide.style.opacity = '0';
    layer.insertBefore(guide, layer.firstChild);

    flyGlow = addGlow(layer, px, py, 230, 210, 'rgba(255,170,180,.5)', 'rgba(255,150,170,.18)');

    const defs = [
      { kind: 'cloud', w: 84, lag: 70, rot: -10, op: 0.82, side: 0 },
      { kind: 'cloud', w: 60, lag: 140, rot: -8, op: 0.58, side: 0 },
      { kind: 'cloud', w: 40, lag: 220, rot: -4, op: 0.38, side: 0 },
      { kind: 'star', w: 26, lag: 50, rot: 10, op: 1, side: 14 },
      { kind: 'star', w: 22, lag: 120, rot: -12, op: 1, side: -16 },
      { kind: 'star', w: 18, lag: 190, rot: 8, op: 0.95, side: 18 },
      { kind: 'star', w: 16, lag: 260, rot: -6, op: 0.9, side: -14 },
      { kind: 'star', w: 16, lag: 330, rot: 14, op: 0.85, side: 12 },
      { kind: 'spark', w: 12, lag: 90, op: 0.95, side: -18 },
      { kind: 'spark', w: 10, lag: 210, op: 0.9, side: 16 },
      { kind: 'bead', variant: '', w: 9, lag: 80, op: 0.95, side: 10 },
      { kind: 'bead', variant: 'gold', w: 8, lag: 200, op: 0.9, side: -12 },
    ];
    trails = defs.map((d2) => {
      let el;
      if (d2.kind === 'cloud') el = addSprite(layer, 'cloud', px, py, d2.w, d2.rot, 0);
      else if (d2.kind === 'star') el = addSprite(layer, 'star', px, py, d2.w, d2.rot, 0);
      else if (d2.kind === 'bead') el = addBead(layer, px, py, d2.w, d2.variant);
      else el = addSpark(layer, px, py, d2.w);
      el.style.opacity = '0';
      return { ...d2, el };
    });
  }

  function updateTrails(now, baseT, flyDur) {
    const elapsed = now - baseT;
    for (const tr of trails) {
      const te = elapsed - tr.lag;
      if (te < 0) { tr.el.style.opacity = '0'; continue; }
      const e = EASE_HEART(clamp01(te / flyDur));
      const pos = trailPos(arc, e, tr.side || 0);
      const op = tr.op
        * clamp01(te / 60)
        * (1 - seg(now, T.receive - 20, T.receive + 170))
        * (1 - seg(e, 0.985, 1) * 0.55);
      tr.el.style.left = `${pos.x.toFixed(2)}px`;
      tr.el.style.top = `${pos.y.toFixed(2)}px`;
      tr.el.style.opacity = op.toFixed(3);
      if (tr.kind === 'star') tr.el.style.setProperty('--rot', `${(tr.rot + te * 0.035).toFixed(2)}deg`);
    }
  }

  /* --- 撞进顶栏桃心（1100–1650ms）--- */
  function setupReceive() {
    recvOn = true;
    setPhase('receive');
    if (heartSprite) heartSprite.style.opacity = '0';
    if (flyGlow) flyGlow.style.opacity = '0';
    if (onArrived) onArrived();

    const glow = addGlow(layer, ex, ey, 160, 156, 'rgba(255,170,190,.62)', 'rgba(255,150,175,.24)');
    recvFx.push({ el: glow, kind: 'glow', it: { from: 0.45, op: 1, inDur: 40, fadeLinear: true }, t0: T.receive, dur: 470, hold: 0, fade: 1 });

    const ringDefs = [
      { variant: 'pink-faint', w: 150, h: 144, delay: 0 },
      { variant: 'pink-soft', w: 118, h: 112, delay: 70 },
      { variant: 'pink', w: 88, h: 86, delay: 140 },
    ];
    for (const rd of ringDefs) {
      const el = addRing(layer, rd.variant, ex, ey, rd.w, rd.h);
      recvRings.push({ el, t0: T.receive + rd.delay, dur: 500, from: 0.22, op: 0.95 });
    }

    recvFx = recvFx.concat(createBurst(layer, ex, ey, [
      // 小桃心迸出（关键帧 S4：绕顶栏桃心一圈软心）
      { kind: 'sprite', variant: 'heart-soft', dx: 41, dy: -36, w: 22, rot: 16, op: 0.96 },
      { kind: 'sprite', variant: 'heart-soft', dx: 55, dy: 14, w: 15, rot: -18, op: 0.95, delay: 26 },
      { kind: 'sprite', variant: 'heart-soft', dx: -26, dy: 40, w: 11, rot: -22, op: 0.92, delay: 40 },
      { kind: 'sprite', variant: 'heart-soft', dx: 75, dy: -22, w: 18, rot: 24, op: 0.95, delay: 14 },
      { kind: 'sprite', variant: 'heart-soft', dx: 25, dy: 40, w: 14, rot: -6, op: 0.92, delay: 34 },
      { kind: 'sprite', variant: 'heart-soft', dx: 89, dy: 20, w: 13, rot: 30, op: 0.9, delay: 48 },
      { kind: 'sprite', variant: 'heart-soft', dx: 19, dy: -50, w: 8, rot: 10, op: 0.9, delay: 56 },
      { kind: 'sprite', variant: 'star', dx: 33, dy: -42, w: 22, rot: 10, op: 1, delay: 10 },
      { kind: 'sprite', variant: 'star', dx: 91, dy: -20, w: 16, rot: -12, op: 1, delay: 30 },
      { kind: 'sprite', variant: 'star', dx: -29, dy: 54, w: 11, rot: 8, op: 1, delay: 42 },
      { kind: 'sprite', variant: 'star', dx: 75, dy: 48, w: 12, rot: 0, op: 1, delay: 52 },
      { kind: 'sprite', variant: 'cloud', dx: 57, dy: -34, w: 28, rot: 4, op: 0.45, delay: 20 },
      { kind: 'sprite', variant: 'cloud', dx: -27, dy: 10, w: 22, rot: -6, op: 0.35, delay: 44 },
      { kind: 'spark', dx: 25, dy: 20, w: 10, op: 1, delay: 16 },
      { kind: 'spark', dx: 49, dy: -12, w: 9, op: 0.95, delay: 36 },
      { kind: 'spark', dx: -19, dy: 16, w: 8, op: 0.9, delay: 48 },
      { kind: 'spark', dx: 19, dy: -50, w: 8, op: 0.9, delay: 28 },
      { kind: 'bead', variant: 'gold', dx: -9, dy: 36, w: 7, op: 0.9, delay: 38 },
    ], T.receive, { dur: 340, hold: 0, fade: 90 }));

    // 徽标弹入时的小光环（关键帧 S4 右上角）
    if (badgeEl && !badgeEl.hidden) {
      const bb = L.box(badgeEl);
      for (const [variant, w, delay] of [['pink-soft', 76, 60], ['pink', 56, 100]]) {
        const el = addRing(layer, variant, bb.cx, bb.cy, w, w);
        recvRings.push({ el, t0: T.receive + delay, dur: 420, from: 0.35, op: 0.85 });
      }
    }
  }

  function cleanup() {
    cancelAnimationFrame(raf);
    layer.remove();
    if (onDone) onDone();
  }

  function step(now) {
    /* 蓄力 */
    pressGlow.style.opacity = (seg(now, 0, 80) * (1 - seg(now, 130, 285))).toFixed(3);
    pressGlow.style.setProperty('--s', lerp(0.45, 1, easeOutCubic(clamp01(now / 120))).toFixed(3));
    const pp = clamp01(now / 120);
    warmRing.style.opacity = (seg(now, 0, 80) * 0.95 * (1 - seg(now, 130, 300))).toFixed(3);
    warmRing.style.setProperty('--s', keyframes([[0, 0.5], [0.8, 1.06], [1, 1]], pp).toFixed(3));
    warmRing2.style.opacity = (seg(now, 20, 110) * 0.8 * (1 - seg(now, 150, 320))).toFixed(3);
    warmRing2.style.setProperty('--s', keyframes([[0, 0.45], [0.8, 1.06], [1, 1]], pp).toFixed(3));
    updateBurst(pressBurst, now, bx, by);

    if (!popOn && now >= T.pop) setupPop();
    if (popOn) {
      updateBurst(popFx, now, px, py);
      if (now < T.flight) {
        const p = clamp01((now - T.pop) / POP);
        const S = p < 0.6 ? lerp(0.3, 1.12, easeOutCubic(p / 0.6)) : lerp(1.12, 1, easeInOutCubic((p - 0.6) / 0.4));
        const sxK = keyframes([[0, 0.92], [0.2, 1.08], [0.55, 0.94], [0.8, 1.0], [1, 1]], p);
        const syK = keyframes([[0, 1.1], [0.2, 0.90], [0.55, 1.08], [0.8, 1.0], [1, 1]], p);
        const y = lerp(by, py, easeOutCubic(p));
        setSprite(heartSprite, bx, y, { w: 150, rot: lerp(0, -5, easeOutCubic(p)), sx: S * sxK, sy: S * syK, opacity: clamp01(p / 0.12) });
      }
    }

    if (!flyOn && now >= T.flight) setupFlight();
    if (flyOn) {
      if (guide) {
        guide.style.opacity = (clamp01((now - T.flight) / 140) * 0.9 * (1 - seg(now, T.receive - 40, T.receive + 320))).toFixed(3);
      }
      if (now < T.receive) {
        const ft = clamp01((now - T.flight) / FLY);
        const e = EASE_HEART(ft);
        const pos = cubicPoint(arc.p0, arc.c1, arc.c2, arc.p3, e);
        const q = cubicPoint(arc.p0, arc.c1, arc.c2, arc.p3, Math.min(1, e + 0.015));
        const ang = Math.atan2(q.y - pos.y, q.x - pos.x) * 180 / Math.PI + 90;
        const rot = clamp(ang, -38, 8) + Math.sin(ft * Math.PI * 6) * 4;
        let w;
        if (ft < 0.22) w = lerp(150, 98, easeOutCubic(ft / 0.22));
        else if (ft > 0.8) w = lerp(98, 86, easeInOutCubic((ft - 0.8) / 0.2));
        else w = 98;
        setSprite(heartSprite, pos.x, pos.y, { w, rot, sx: 0.94, sy: 1.12, opacity: 1 });
        flyGlow.style.left = `${pos.x.toFixed(2)}px`;
        flyGlow.style.top = `${pos.y.toFixed(2)}px`;
        flyGlow.style.opacity = (seg(now, T.flight, T.flight + 140) * 0.9 * (1 - seg(now, T.receive - 30, T.receive + 30))).toFixed(3);
      }
      updateTrails(now, T.flight, FLY);
    }

    if (!recvOn && now >= T.receive) setupReceive();
    if (recvOn) {
      updateBurst(recvFx, now, ex, ey);
      for (const rp of recvRings) {
        const e = now - rp.t0;
        if (e < 0) { rp.el.style.opacity = '0'; continue; }
        const p = clamp01(e / rp.dur);
        const s = lerp(rp.from, 1, easeOutCubic(p));
        rp.el.style.setProperty('--s', s.toFixed(3));
        rp.el.style.opacity = (rp.op * Math.pow(1 - p, 1.4)).toFixed(3);
      }
    }
  }

  function frame() {
    if (aborted) return;
    try {
      const now = performance.now() - start;
      if (now >= T.end) { cleanup(); return; }
      step(now);
    } catch (err) {
      // 渲染异常也必须收尾：否则动效层残留、onDone 永远不到（sendMotion 句柄不释放）
      console.error('[note-motion] 发送动效异常，强制收尾:', err);
      cleanup();
      return;
    }
    raf = requestAnimationFrame(frame);
  }
  raf = requestAnimationFrame(frame);

  return {
    cancel() {
      if (aborted) return;
      aborted = true;
      cancelAnimationFrame(raf);
      layer.remove();
    },
  };
}

/* ============================================================
   2) 长按充能：已点亮字面冒头的小光珠 / 小星
   ============================================================ */
export function createChargeFx({ root, contentEl }) {
  let layer = null;
  let litPrev = 0;

  function ensureLayer() {
    if (!layer) layer = createLayer(root, 'nm-layer--charge');
    return layer;
  }

  function spawnAtChar(L, c, index) {
    const box = L.box(c);
    if (!box.width || !box.height) return;
    const mk = (kind, variant, size, rot, dx, dy) => {
      const x = box.left + box.width * (0.2 + Math.random() * 0.6);
      const y = box.top + box.height * (0.15 + Math.random() * 0.35);
      let el;
      if (kind === 'star') {
        const img = document.createElement('img');
        img.className = 'nm-sprite nm-sprite--star nm-rise';
        img.src = SPR_STAR;
        img.alt = '';
        img.draggable = false;
        img.style.left = `${x.toFixed(1)}px`;
        img.style.top = `${y.toFixed(1)}px`;
        img.style.width = `${size}px`;
        img.style.setProperty('--rot', `${rot}deg`);
        img.style.setProperty('--dx', `${dx}px`);
        el = img;
      } else {
        el = document.createElement('i');
        el.className = `nm-bead${variant ? ` nm-bead--${variant}` : ''} nm-rise`;
        el.style.left = `${x.toFixed(1)}px`;
        el.style.top = `${y.toFixed(1)}px`;
        el.style.width = `${size}px`;
        el.style.height = `${size}px`;
        el.style.setProperty('--dx', `${dx}px`);
        el.style.setProperty('--rot', '0deg');
      }
      ensureLayer().appendChild(el);
      window.setTimeout(() => el.remove(), 640);
    };
    const variants = ['', 'gold', 'cream'];
    mk('bead', variants[index % 3], 6 + Math.round(Math.random() * 4), 0, (Math.random() - 0.5) * 22, 0);
    if (index % 2 === 1) mk('bead', variants[(index + 1) % 3], 5 + Math.round(Math.random() * 3), 0, (Math.random() - 0.5) * 18, 0);
    if (index % 3 === 0) mk('star', '', 12 + Math.round(Math.random() * 6), (Math.random() - 0.5) * 28, (Math.random() - 0.5) * 24, 0);
  }

  return {
    update(progress) {
      if (!contentEl) return;
      const chars = contentEl.querySelectorAll('.note-read__char');
      const lit = Math.floor(progress * chars.length + 1e-6);
      if (lit <= litPrev) return;
      const L = makeLocal(root);
      for (let i = litPrev; i < lit; i += 1) {
        const c = chars[i];
        if (!c || !c.textContent.trim()) continue;
        spawnAtChar(L, c, i);
      }
      litPrev = lit;
    },
    reset() {
      litPrev = 0;
      if (layer) { layer.remove(); layer = null; }
    },
  };
}

/* ============================================================
   3) 珍藏动效（字化珠 → 胖心 → 心跳 → 光心吸收 → 二段飞行 → 顶栏到达）
   ============================================================ */
export function runNoteCherish({ root, textEl, heartEl, onModalFade, onArrive, done }) {
  let finished = false;
  const finishOnce = () => {
    if (finished) return;
    finished = true;
    if (done) done();
  };
  const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!textEl || reduce) {
    if (onArrive) onArrive();
    finishOnce();
    return { cancel() {} };
  }

  const L = makeLocal(root);
  const layer = createLayer(root, 'nm-layer--cherish');
  layer.dataset.phase = 'erode';

  const stageLayer = document.createElement('div');
  stageLayer.className = 'cherish-stage';
  stageLayer.setAttribute('aria-hidden', 'true');
  // 舞台层挂 body（跨弹窗生命周期：弹窗 hidden 后仍要接住暗场，直到光心飞行结束）
  document.body.appendChild(stageLayer);

  const textBox = L.box(textEl);
  const readRoot = textEl.closest('.note-read');
  const waxEl = readRoot ? readRoot.querySelector('.note-read__wax') : null;
  const waxBox = waxEl ? L.box(waxEl) : null;
  // 吸收 / 光爆 / 二段飞行的起点：阅读态玫瑰纸页顶沿的桃心封缄中心。
  // R2 封窗信纸的封缄随长文自适应上移，优先取实际封缄盒中心；缺失时退回
  // 视口水平居中 + 145px 兜底（原 390×844 定稿坐标）。
  const sx = waxBox && waxBox.width ? waxBox.cx : L.w / 2;
  const sy = waxBox && waxBox.height ? waxBox.cy : 145;
  const hBox = heartEl ? L.box(heartEl) : { cx: 37, cy: 80 };
  const ex = hBox.cx;
  const ey = hBox.cy;
  // 聚心位置：视口水平居中 + 38% 高度（390×844 时即定稿的 195,320）
  const formX = Math.round(L.w / 2);
  const formY = Math.round(L.h * 320 / 844);
  // 暗场陪衬按 390×844 设计稿比例铺到当前视口
  const ambSX = L.w / 390;
  const ambSY = L.h / 844;

  const T = NOTE_CHERISH_TIMING;
  const ABSORB_END = T.absorb + T.absorbDur; // 2600 = seal
  const start = performance.now();
  let aborted = false;
  let raf = 0;
  const setPhase = (p) => { layer.dataset.phase = p; };

  /* --- 字符信息 --- */
  const chars = Array.from(textEl.querySelectorAll('.note-read__char'));
  const charInfo = chars.map((c) => {
    const b = L.box(c);
    const rel = clamp01((b.cx - textBox.left) / Math.max(1, textBox.width));
    return {
      el: c,
      x: b.cx,
      y: b.cy,
      w: b.width,
      h: b.height,
      tEr: T.erode + rel * T.sweep,
      space: !c.textContent.trim(),
      fired: false,
    };
  });

  textEl.classList.add('note-read__content--erode');
  if (readRoot) readRoot.classList.add('note-read--ceremony');

  /* --- 暗场陪衬：两朵云 + 小星（设计稿 390×844 坐标，按视口等比铺开） --- */
  const ambient = [];
  const ambientFadeOut = (now) => 1 - seg(now, T.seal - 60, T.seal + 260);
  [
    { kind: 'cloud', x: 72, y: 610, w: 118, rot: -6, op: 0.22, ph: 0 },
    { kind: 'cloud', x: 330, y: 690, w: 90, rot: 5, op: 0.18, ph: 1.7 },
  ].forEach((c) => {
    const cx = c.x * ambSX;
    const cy = c.y * ambSY;
    const el = addSprite(layer, 'cloud', cx, cy, c.w, c.rot, 0);
    ambient.push({ el, ...c, x: cx, y: cy, cloud: true });
  });
  [
    { x: 240, y: 200, w: 20, rot: 8, op: 0.95, ph: 0.4 },
    { x: 82, y: 214, w: 16, rot: -10, op: 0.9, ph: 1.2 },
    { x: 300, y: 150, w: 18, rot: 6, op: 0.85, ph: 2.3 },
    { x: 60, y: 430, w: 14, rot: 12, op: 0.5, ph: 3.1 },
    { x: 322, y: 470, w: 16, rot: -8, op: 0.55, ph: 4.2 },
    { x: 54, y: 620, w: 12, rot: 8, op: 0.4, ph: 5.0 },
    { x: 330, y: 650, w: 12, rot: -6, op: 0.4, ph: 0.9 },
    { x: 306, y: 238, w: 22, rot: 8, op: 0.8, ph: 2.7 },
    { x: 78, y: 292, w: 16, rot: -10, op: 0.8, ph: 3.8 },
  ].forEach((c) => {
    const cx = c.x * ambSX;
    const cy = c.y * ambSY;
    const el = addSprite(layer, 'star', cx, cy, c.w, c.rot, 0);
    ambient.push({ el, ...c, x: cx, y: cy, cloud: false });
  });

  /* --- 聚焦光晕（心成形时渐亮，心跳呼吸，吸收时跟走）--- */
  const formGlow = addGlow(layer, formX, formY - 2, 290, 270, 'rgba(255,160,200,.55)', 'rgba(255,140,180,.2)');

  /* --- 字化成珠：珠 / 星计划（DOM 元素一次性建好，逐帧驱动）--- */
  const beads = [];
  const beadVariants = ['', 'gold', 'cream', '', 'gold'];
  let ci = 0;
  for (const info of charInfo) {
    if (info.space) continue;
    ci += 1;
    const dense = charInfo.length <= 52;
    const count = dense ? (ci % 2 === 0 ? 2 : 1) : 1;
    for (let j = 0; j < count; j += 1) {
      const t0 = info.tEr + Math.random() * 24;
      const t1 = Math.max(t0 + 700, T.form - 30 - Math.random() * 90);
      const x0 = info.x + (Math.random() - 0.5) * Math.min(18, info.w * 0.6);
      const y0 = info.y + (Math.random() - 0.5) * 8;
      const liftX = (Math.random() - 0.5) * 18;
      const rise = 22 + Math.random() * 20;
      const size = 6 + Math.round(Math.random() * 5);
      const variant = beadVariants[Math.floor(Math.random() * beadVariants.length)];
      const el = addBead(layer, x0, y0, size, variant);
      el.style.opacity = '0';
      const stx = x0 + liftX;
      const sty = y0 - rise;
      const target = heartTarget(formX, formY, 1, 0.9);
      const bend = (14 + Math.random() * 30) * (Math.random() < 0.5 ? 1 : -1);
      const ddx = target.x - stx;
      const ddy = target.y - sty;
      const dlen = Math.hypot(ddx, ddy) || 1;
      beads.push({
        el, kind: 'bead', x0, y0, liftX, rise, tx: target.x, ty: target.y,
        bendX: (-ddy / dlen) * bend, bendY: (ddx / dlen) * bend,
        t0, t1, op: 0.95,
      });
    }
    if (ci % 4 === 0 || (ci % 7 === 0 && dense)) {
      const t0 = info.tEr + Math.random() * 24;
      const t1 = Math.max(t0 + 700, T.form - 20 - Math.random() * 80);
      const x0 = info.x + (Math.random() - 0.5) * 12;
      const y0 = info.y + (Math.random() - 0.5) * 8;
      const liftX = (Math.random() - 0.5) * 22;
      const rise = 26 + Math.random() * 20;
      const size = 11 + Math.round(Math.random() * 7);
      const rot = (Math.random() - 0.5) * 26;
      const el = addSprite(layer, 'star', x0, y0, size, rot, 0);
      const stx = x0 + liftX;
      const sty = y0 - rise;
      const target = heartTarget(formX, formY, 1.12, 1.25);
      const bend = (18 + Math.random() * 34) * (Math.random() < 0.5 ? 1 : -1);
      const ddx = target.x - stx;
      const ddy = target.y - sty;
      const dlen = Math.hypot(ddx, ddy) || 1;
      beads.push({
        el, kind: 'star', x0, y0, liftX, rise, tx: target.x, ty: target.y,
        bendX: (-ddy / dlen) * bend, bendY: (ddx / dlen) * bend,
        t0, t1, op: 1, rot0: rot,
      });
    }
  }

  /* --- 成形时飘在胖心周围的「没吃完的糖珠」--- */
  const floats = [];
  function setupForm() {
    setPhase('form');
    const defs = [
      { kind: 'bead', variant: '', dx: -91, dy: -62, w: 9, op: 0.9, ph: 0 },
      { kind: 'bead', variant: 'gold', dx: 97, dy: -30, w: 11, op: 0.9, ph: 1.3 },
      { kind: 'bead', variant: 'cream', dx: 91, dy: 58, w: 7, op: 0.85, ph: 2.1 },
      { kind: 'bead', variant: '', dx: -83, dy: 68, w: 8, op: 0.85, ph: 3.2 },
      { kind: 'bead', variant: 'gold', dx: -45, dy: -84, w: 7, op: 0.8, ph: 4.0 },
      { kind: 'bead', variant: '', dx: 57, dy: -98, w: 9, op: 0.85, ph: 5.1 },
      { kind: 'bead', variant: 'cream', dx: 117, dy: 18, w: 6, op: 0.75, ph: 0.7 },
      { kind: 'bead', variant: '', dx: -107, dy: 0, w: 6, op: 0.78, ph: 2.8 },
      { kind: 'spark', dx: -67, dy: -62, w: 12, op: 0.95, ph: 1.1 },
      { kind: 'spark', dx: 73, dy: 62, w: 10, op: 0.9, ph: 2.4 },
      { kind: 'spark', dx: 85, dy: -72, w: 9, op: 0.85, ph: 3.6 },
      { kind: 'spark', dx: -45, dy: 80, w: 8, op: 0.8, ph: 4.4 },
    ];
    for (const d of defs) {
      const el = d.kind === 'bead'
        ? addBead(layer, formX + d.dx, formY + d.dy, d.w, d.variant || '')
        : addSpark(layer, formX + d.dx, formY + d.dy, d.w);
      el.style.opacity = '0';
      floats.push({ el, ...d });
    }
    bigHeart = addSprite(layer, 'heart', formX, formY, 172, 0, 0);
  }

  /* --- 心跳波纹环 --- */
  const ripples = [];
  function spawnBeatRipple(now, idx) {
    const defs = [
      { variant: 'pink-soft', w: 300, h: 290, from: 0.42, dur: 520, delay: 0 },
      { variant: 'cream', w: 168, h: 162, from: 0.5, dur: 440, delay: 16 },
      { variant: 'pink', w: 230, h: 222, from: 0.42, dur: 500, delay: 40 },
    ];
    for (const d of defs) {
      const el = addRing(layer, d.variant, formX, formY, d.w, d.h);
      el.style.opacity = '0';
      ripples.push({ el, t0: now + d.delay, dur: d.dur, from: d.from, op: idx === 0 ? 0.95 : 0.8 });
    }
  }

  /* --- 吸收 / 第一收点（光爆 + 波纹环 + 小云朵，无印章图案） --- */
  const absP0 = { x: formX, y: formY };
  const absC = { x: (formX + sx) / 2, y: Math.min(formY, sy) - 46 };
  const absP1 = { x: sx, y: sy };
  let sealFx = [];
  let sealRings = [];

  function setupSeal(now) {
    setPhase('seal');
    if (bigHeart) bigHeart.style.opacity = '0';
    for (const fl of floats) fl.el.style.opacity = '0';
    if (formGlow) formGlow.style.opacity = '0';
    for (const rp of ripples) { rp.el.style.opacity = '0'; }

    const glow = addGlow(layer, sx, sy, 270, 250, 'rgba(255,160,200,.62)', 'rgba(255,140,180,.22)');
    sealFx.push({ el: glow, kind: 'glow', it: { from: 0.4, op: 1, inDur: 70 }, t0: now, dur: 130, hold: 150, fade: 200 });
    const ringDefs = [
      { variant: 'pink-faint', w: 196, h: 186, delay: 0 },
      { variant: 'pink-soft', w: 156, h: 148, delay: 60 },
      { variant: 'pink', w: 118, h: 112, delay: 120 },
    ];
    for (const rd of ringDefs) {
      const el = addRing(layer, rd.variant, sx, sy, rd.w, rd.h);
      el.style.opacity = '0';
      sealRings.push({ el, t0: now + rd.delay, dur: 460, from: 0.35, op: 0.95 });
    }
    sealFx = sealFx.concat(createBurst(layer, sx, sy, [
      // 小云朵尾迹（光心下方，被吸上来时拖出的云朵泡泡）
      { kind: 'sprite', variant: 'cloud', dx: 5, dy: 117, w: 58, rot: 4, op: 0.85 },
      { kind: 'sprite', variant: 'cloud', dx: 1, dy: 159, w: 44, rot: 0, op: 0.55, delay: 50 },
      { kind: 'sprite', variant: 'cloud', dx: -5, dy: 201, w: 34, rot: -4, op: 0.34, delay: 100 },
      { kind: 'sprite', variant: 'star', dx: 63, dy: -37, w: 22, rot: 10, op: 0.95, delay: 10 },
      { kind: 'sprite', variant: 'star', dx: -63, dy: -45, w: 16, rot: -10, op: 0.9, delay: 30 },
      { kind: 'sprite', variant: 'star', dx: 55, dy: 45, w: 14, rot: 6, op: 0.8, delay: 50 },
      { kind: 'sprite', variant: 'star', dx: -75, dy: 67, w: 12, rot: -6, op: 0.75, delay: 64 },
      { kind: 'spark', dx: 33, dy: -17, w: 12, op: 0.95, delay: 20 },
      { kind: 'spark', dx: -35, dy: 15, w: 10, op: 0.9, delay: 40 },
      { kind: 'bead', variant: '', dx: 19, dy: 87, w: 8, op: 0.9, delay: 30 },
      { kind: 'bead', variant: 'gold', dx: -17, dy: 105, w: 6, op: 0.85, delay: 55 },
      { kind: 'bead', variant: 'cream', dx: 27, dy: 155, w: 7, op: 0.8, delay: 75 },
    ], now, { dur: 340, hold: 30, fade: 200 }));
  }

  /* --- 二段飞行（光心 → 先左下软弹 → 拐进顶栏桃心）--- */
  let seedCurve = null;
  let seedHeart = null;
  let seedGlow = null;
  let seedGuide = null;
  let seedTrails = [];
  let arriveFx = [];
  let arriveRings = [];
  let arriveOn = false;

  function setupSeed() {
    setPhase('seed');
    seedCurve = {
      p0: { x: sx, y: sy },
      c1: { x: sx - 7, y: sy + 53 },
      c2: { x: sx - 117, y: sy + 39 },
      p3: { x: ex, y: ey },
    };
    const d = `M${seedCurve.p0.x.toFixed(1)} ${seedCurve.p0.y.toFixed(1)} C${seedCurve.c1.x.toFixed(1)} ${seedCurve.c1.y.toFixed(1)} ${seedCurve.c2.x.toFixed(1)} ${seedCurve.c2.y.toFixed(1)} ${seedCurve.p3.x.toFixed(1)} ${seedCurve.p3.y.toFixed(1)}`;
    const ns = 'http://www.w3.org/2000/svg';
    seedGuide = document.createElementNS(ns, 'svg');
    seedGuide.setAttribute('class', 'nm-arc nm-arc--seed');
    seedGuide.setAttribute('viewBox', `0 0 ${L.w} ${L.h}`);
    seedGuide.innerHTML = `<path class="nm-arc__soft" d="${d}"/><path class="nm-arc__dash" d="${d}"/><circle cx="${sx.toFixed(1)}" cy="${sy.toFixed(1)}" r="5" fill="rgba(255,200,215,.9)"/><circle cx="${ex.toFixed(1)}" cy="${ey.toFixed(1)}" r="7" fill="none" stroke="rgba(255,170,190,.75)" stroke-width="2.4"/>`;
    seedGuide.style.opacity = '0';
    layer.insertBefore(seedGuide, layer.firstChild);

    seedGlow = addGlow(layer, sx, sy, 180, 160, 'rgba(255,170,195,.55)', 'rgba(255,150,180,.18)', 0);
    const defs = [
      { kind: 'cloud', w: 54, lag: 40, rot: -8, op: 0.82, side: 0 },
      { kind: 'cloud', w: 38, lag: 100, rot: -4, op: 0.55, side: 0 },
      { kind: 'cloud', w: 28, lag: 170, rot: 0, op: 0.32, side: 0 },
      { kind: 'star', w: 18, lag: 30, rot: 10, op: 0.95, side: -10 },
      { kind: 'star', w: 14, lag: 90, rot: -8, op: 0.9, side: 12 },
      { kind: 'star', w: 16, lag: 150, rot: 4, op: 0.85, side: -12 },
      { kind: 'star', w: 13, lag: 220, rot: -6, op: 0.8, side: 10 },
      { kind: 'star', w: 12, lag: 290, rot: 10, op: 0.75, side: -8 },
      { kind: 'spark', w: 12, lag: 70, op: 0.95, side: 14 },
      { kind: 'spark', w: 10, lag: 170, op: 0.9, side: -12 },
      { kind: 'bead', variant: '', w: 8, lag: 55, op: 0.9, side: 8 },
      { kind: 'bead', variant: 'cream', w: 7, lag: 160, op: 0.85, side: -8 },
    ];
    seedTrails = defs.map((d2) => {
      let el;
      if (d2.kind === 'cloud') el = addSprite(layer, 'cloud', sx, sy, d2.w, d2.rot, 0);
      else if (d2.kind === 'star') el = addSprite(layer, 'star', sx, sy, d2.w, d2.rot, 0);
      else if (d2.kind === 'bead') el = addBead(layer, sx, sy, d2.w, d2.variant);
      else el = addSpark(layer, sx, sy, d2.w);
      el.style.opacity = '0';
      return { ...d2, el };
    });
    seedHeart = addSprite(layer, 'heart', sx, sy, 56, -4, 0);
  }

  function setupArrive() {
    arriveOn = true;
    setPhase('arrive');
    if (onArrive) onArrive();

    const glow = addGlow(layer, ex, ey, 150, 140, 'rgba(255,170,190,.6)', 'rgba(255,150,175,.22)');
    arriveFx.push({ el: glow, kind: 'glow', it: { from: 0.45, op: 1, inDur: 40, fadeLinear: true }, t0: T.arrive, dur: 430, hold: 0, fade: 1 });
    const ringDefs = [
      { variant: 'pink-faint', w: 126, h: 120, delay: 0 },
      { variant: 'pink-soft', w: 96, h: 92, delay: 70 },
      { variant: 'pink', w: 64, h: 62, delay: 140 },
    ];
    for (const rd of ringDefs) {
      const el = addRing(layer, rd.variant, ex, ey, rd.w, rd.h);
      el.style.opacity = '0';
      arriveRings.push({ el, t0: T.arrive + rd.delay, dur: 430, from: 0.24, op: 0.95 });
    }
    arriveFx = arriveFx.concat(createBurst(layer, ex, ey, [
      { kind: 'sprite', variant: 'heart-soft', dx: 37, dy: -36, w: 16, rot: 18, op: 0.95 },
      { kind: 'sprite', variant: 'heart-soft', dx: 47, dy: 18, w: 13, rot: -16, op: 0.95, delay: 16 },
      { kind: 'sprite', variant: 'heart-soft', dx: -25, dy: -46, w: 11, rot: -24, op: 0.9, delay: 30 },
      { kind: 'sprite', variant: 'heart-soft', dx: 65, dy: -12, w: 18, rot: 22, op: 0.95, delay: 8 },
      { kind: 'sprite', variant: 'heart-soft', dx: 21, dy: 42, w: 12, rot: -6, op: 0.9, delay: 24 },
      { kind: 'sprite', variant: 'heart-soft', dx: -23, dy: 38, w: 9, rot: 10, op: 0.88, delay: 34 },
      { kind: 'sprite', variant: 'heart-soft', dx: 85, dy: 30, w: 10, rot: 26, op: 0.88, delay: 40 },
      { kind: 'sprite', variant: 'heart-soft', dx: -35, dy: -8, w: 10, rot: -14, op: 0.88, delay: 46 },
      { kind: 'sprite', variant: 'star', dx: 29, dy: -48, w: 16, rot: 10, op: 0.95, delay: 12 },
      { kind: 'sprite', variant: 'star', dx: 77, dy: 4, w: 12, rot: -10, op: 0.9, delay: 26 },
      { kind: 'sprite', variant: 'star', dx: -27, dy: 28, w: 11, rot: 6, op: 0.85, delay: 38 },
      { kind: 'sprite', variant: 'cloud', dx: 57, dy: -34, w: 28, rot: 4, op: 0.45, delay: 14 },
      { kind: 'sprite', variant: 'cloud', dx: -27, dy: 10, w: 22, rot: -6, op: 0.35, delay: 30 },
      { kind: 'spark', dx: 21, dy: 12, w: 10, op: 0.95, delay: 18 },
      { kind: 'spark', dx: -9, dy: -26, w: 8, op: 0.9, delay: 32 },
      { kind: 'spark', dx: 55, dy: -24, w: 9, op: 0.9, delay: 42 },
    ], T.arrive, { dur: 330, hold: 0, fade: 100 }));
  }

  /* --- 状态标记 --- */
  let bigHeart = null;
  const flags = { form: false, beat: false, absorb: false, seal: false, stage: false, modal: false, seed: false, arrive: false, out: false };
  const beatRipple = [false, false];

  function endStage() {
    stageLayer.style.opacity = '0';
    document.body.classList.remove('cherish-stage-on');
    window.setTimeout(() => stageLayer.remove(), 420);
  }

  function cleanup() {
    cancelAnimationFrame(raf);
    layer.remove();
    textEl.classList.remove('note-read__content--erode');
    if (readRoot) readRoot.classList.remove('note-read--ceremony');
    for (const c of chars) c.style.opacity = '';
  }

  function frame() {
    if (aborted) return;
    try {
      step();
    } catch (err) {
      // 渲染异常也必须走完收尾：done 不达会让 ceremonyRunning 卡死（弹窗永久不可关）+ 留言不焚毁
      console.error('[note-motion] 珍藏动效异常，强制收尾:', err);
      cleanup();
      endStage();
      if (!flags.arrive) {
        flags.arrive = true;
        if (onArrive) {
          try { onArrive(); } catch { /* ignore */ }
        }
      }
      finishOnce();
    }
  }

  function step() {
    const now = performance.now() - start;
    if (now >= T.end) { cleanup(); finishOnce(); return; }

    /* 暗场陪衬：云 / 星 */
    const ambIn = clamp01(now / 480);
    const ambOut = ambientFadeOut(now);
    for (const a of ambient) {
      if (a.cloud) {
        a.el.style.top = `${(a.y + Math.sin(now * 0.0012 + a.ph) * 5).toFixed(2)}px`;
        a.el.style.opacity = (a.op * ambIn * ambOut).toFixed(3);
      } else {
        const tw = 0.82 + 0.18 * Math.sin(now * 0.003 + a.ph);
        a.el.style.opacity = (a.op * ambIn * ambOut * tw).toFixed(3);
        a.el.style.setProperty('--rot', `${(a.rot + Math.sin(now * 0.0008 + a.ph) * 6).toFixed(2)}deg`);
      }
    }

    /* 逐字熄灭 + 抽丝 */
    for (const info of charInfo) {
      if (!info.fired && now >= info.tEr) {
        info.fired = true;
        info.el.style.opacity = '0';
        if (!info.space) {
          const st = document.createElement('i');
          st.className = 'nm-streak';
          st.style.left = `${(info.x + (Math.random() - 0.5) * Math.max(6, info.w * 0.7)).toFixed(1)}px`;
          st.style.top = `${(info.y - 3).toFixed(1)}px`;
          st.style.height = `${(12 + Math.random() * 7).toFixed(1)}px`;
          st.style.setProperty('--rot', `${((Math.random() - 0.5) * 22).toFixed(1)}deg`);
          layer.appendChild(st);
          window.setTimeout(() => st.remove(), 520);
        }
      }
    }

    /* 珠 / 星：抽丝上浮 → 弧线旋向中心 */
    for (const b of beads) {
      const e = clamp01((now - b.t0) / (b.t1 - b.t0));
      if (now < b.t0 || now > b.t1 + 30) { b.el.style.opacity = '0'; continue; }
      const lift = easeOutCubic(clamp01(e / 0.3));
      const lx = b.x0 + b.liftX * lift;
      const ly = b.y0 - b.rise * lift;
      const travel = easeInOutCubic(clamp01((e - 0.22) / 0.78));
      const cx = (lx + b.tx) / 2 + b.bendX;
      const cy = (ly + b.ty) / 2 + b.bendY;
      const u = 1 - travel;
      const px = u * u * lx + 2 * u * travel * cx + travel * travel * b.tx;
      const py = u * u * ly + 2 * u * travel * cy + travel * travel * b.ty;
      const op = b.op * clamp01(e / 0.08) * (1 - clamp01((e - 0.9) / 0.1));
      const sc = keyframes([[0, 0.25], [0.12, 1.05], [0.15, 1], [0.86, 1], [1, 0.3]], e);
      b.el.style.left = `${px.toFixed(2)}px`;
      b.el.style.top = `${py.toFixed(2)}px`;
      b.el.style.opacity = op.toFixed(3);
      if (b.kind === 'star') {
        b.el.style.setProperty('--sx', sc.toFixed(3));
        b.el.style.setProperty('--sy', sc.toFixed(3));
        b.el.style.setProperty('--rot', `${(b.rot0 + e * 90).toFixed(2)}deg`);
      } else {
        b.el.style.setProperty('--s', sc.toFixed(3));
      }
    }

    /* 成形：3D 胖心 */
    if (!flags.form && now >= T.form) { flags.form = true; setupForm(); }

    /* 心跳两下 */
    let beatS = 1;
    if (now >= T.beat && now < T.absorb) {
      const bt = clamp01((now - T.beat) / T.beatDur);
      beatS = bt < 0.16 ? 1 + easeOutCubic(bt / 0.16) * 0.11
        : bt < 0.34 ? 1.11 - easeInOutCubic((bt - 0.16) / 0.18) * 0.11
          : bt < 0.5 ? 1 + easeOutCubic((bt - 0.34) / 0.16) * 0.055
            : bt < 0.68 ? 1.055 - easeInOutCubic((bt - 0.5) / 0.18) * 0.055 : 1;
      if (!flags.beat && now >= T.beat) { flags.beat = true; setPhase('beat'); }
      if (!beatRipple[0] && bt >= 0.14) { beatRipple[0] = true; spawnBeatRipple(now, 0); }
      if (!beatRipple[1] && bt >= 0.48) { beatRipple[1] = true; spawnBeatRipple(now, 1); }
    }

    /* 聚焦光晕 & 吸收运动 */
    const absorbT = clamp01((now - T.absorb) / T.absorbDur);
    const absE = easeInOutCubic(absorbT);
    let gx = formX;
    let gy = formY;
    let gScale = 1;
    if (now >= T.absorb) {
      if (!flags.absorb && now < T.seal) { flags.absorb = true; setPhase('absorb'); }
      const ap = quadPoint(absP0, absC, absP1, absE);
      gx = ap.x;
      gy = ap.y;
      gScale = 1 - 0.82 * easeOutCubic(absorbT);
    }

    /* 光晕 */
    if (now < T.seal) {
      const gIn = keyframes([[0, 0], [0.15, 0.32], [0.5, 0.68], [0.95, 1]], clamp01(now / T.form));
      let gs = lerp(0.82, 1.06, clamp01(now / T.form));
      gs *= 1 + (beatS - 1) * 1.3;
      let gop = gIn * 0.95;
      if (now >= T.absorb) {
        gs *= 1 - 0.5 * easeOutCubic(absorbT);
        gop *= 1 - absorbT;
      }
      formGlow.style.left = `${gx.toFixed(2)}px`;
      formGlow.style.top = `${(gy - 2).toFixed(2)}px`;
      formGlow.style.setProperty('--s', gs.toFixed(3));
      formGlow.style.opacity = gop.toFixed(3);
    } else {
      formGlow.style.opacity = '0';
    }

    /* 胖心本体 */
    if (bigHeart && now >= T.form && now < T.seal) {
      if (now < T.absorb) {
        const popP = easeOutCubic(clamp01((now - T.form) / 220));
        const popS = keyframes([[0, 0.5], [0.62, 1.08], [0.85, 0.97], [1, 1]], popP);
        setSprite(bigHeart, formX, formY, {
          w: 172, rot: 0,
          sx: popS * beatS, sy: popS * beatS,
          opacity: clamp01((now - T.form) / 70),
        });
      } else {
        const sq = Math.sin(Math.PI * clamp01(absorbT * 1.15));
        const S = lerp(1, 0.26, easeInOutCubic(absorbT));
        setSprite(bigHeart, gx, gy, {
          w: 172, rot: lerp(0, -6, absorbT),
          sx: S * (1 + 0.12 * sq), sy: S * (1 - 0.14 * sq),
          opacity: 1 - seg(absorbT, 0.9, 1),
        });
      }
    }

    /* 飘在胖心周围的糖珠 / 火星 */
    if (now >= T.form) {
      for (const fl of floats) {
        if (now >= T.seal) { fl.el.style.opacity = '0'; continue; }
        const bx2 = Math.sin(now * 0.002 + fl.ph) * 2.5;
        const by2 = Math.cos(now * 0.0024 + fl.ph) * 4;
        const inP = clamp01((now - T.form) / 200);
        let x;
        let y;
        let op;
        let sc = 1;
        if (now < T.absorb) {
          x = formX + fl.dx + bx2;
          y = formY + fl.dy + by2;
          op = fl.op * inP;
        } else {
          x = gx + (fl.dx + bx2) * gScale;
          y = gy + (fl.dy + by2) * gScale;
          op = fl.op * (1 - absorbT);
          sc = 0.55 + 0.45 * (1 - absorbT);
        }
        fl.el.style.left = `${x.toFixed(2)}px`;
        fl.el.style.top = `${y.toFixed(2)}px`;
        fl.el.style.opacity = op.toFixed(3);
        if (fl.kind === 'bead') fl.el.style.setProperty('--s', sc.toFixed(3));
        else fl.el.style.setProperty('--s', sc.toFixed(3));
      }
    }

    /* 心跳波纹环 */
    for (const rp of ripples) {
      const e = now - rp.t0;
      if (e < 0) { rp.el.style.opacity = '0'; continue; }
      const p = clamp01(e / rp.dur);
      const s = lerp(rp.from, 1, easeOutCubic(p));
      rp.el.style.setProperty('--s', s.toFixed(3));
      rp.el.style.opacity = (rp.op * Math.pow(1 - p, 1.4)).toFixed(3);
    }

    /* 第一收点：光爆 + 波纹环 + 小云朵（原印章位置，无印章图案） */
    if (!flags.seal && now >= ABSORB_END) { flags.seal = true; setupSeal(now); }
    if (flags.seal) {
      updateBurst(sealFx, now, sx, sy);
      for (const rp of sealRings) {
        const e = now - rp.t0;
        if (e < 0) { rp.el.style.opacity = '0'; continue; }
        const p = clamp01(e / rp.dur);
        rp.el.style.setProperty('--s', lerp(rp.from, 1, easeOutCubic(p)).toFixed(3));
        rp.el.style.opacity = (rp.op * Math.pow(1 - p, 1.4)).toFixed(3);
      }
    }

    /* 舞台接管暗场 → 弹窗淡出 */
    if (!flags.stage && now >= T.stageIn) {
      flags.stage = true;
      stageLayer.style.opacity = '1';
      document.body.classList.add('cherish-stage-on');
      setPhase('stage');
    }
    if (!flags.modal && now >= T.modalFade) {
      flags.modal = true;
      if (onModalFade) onModalFade();
    }

    /* 二段飞行 */
    if (!flags.seed && now >= T.seed) { flags.seed = true; setupSeed(); }
    if (flags.seed && seedCurve) {
      if (seedGuide) {
        seedGuide.style.opacity = (clamp01((now - T.seed) / 120) * 0.85 * (1 - seg(now, T.arrive - 80, T.arrive + 240))).toFixed(3);
      }
      const st = clamp01((now - T.seed) / T.seedDur);
      const se = 0.2 * st + 0.8 * easeInOutCubic(st);
      const pos = cubicPoint(seedCurve.p0, seedCurve.c1, seedCurve.c2, seedCurve.p3, se);
      if (now < T.arrive) {
        const w = lerp(56, 46, easeOutCubic(st));
        const rot = keyframes([[0, -4], [0.34, -20], [0.74, -14], [1, -6]], st) + Math.sin(st * Math.PI * 5) * 3;
        setSprite(seedHeart, pos.x, pos.y, { w, rot, sx: 0.94, sy: 1.08, opacity: 1 });
        seedGlow.style.left = `${pos.x.toFixed(2)}px`;
        seedGlow.style.top = `${pos.y.toFixed(2)}px`;
        seedGlow.style.opacity = (0.85 * clamp01((now - T.seed) / 90)).toFixed(3);
      } else {
        if (seedHeart) seedHeart.style.opacity = '0';
        seedGlow.style.opacity = '0';
      }
      const fadeOut = 1 - seg(now, T.arrive, T.arrive + 160);
      for (const tr of seedTrails) {
        const te = (now - T.seed) - tr.lag;
        if (te < 0) { tr.el.style.opacity = '0'; continue; }
        const tu = clamp01(te / T.seedDur);
        const tse = 0.2 * tu + 0.8 * easeInOutCubic(tu);
        const tp = trailPos(seedCurve, tse, tr.side || 0);
        const op = tr.op * clamp01(te / 50) * fadeOut * (1 - seg(tu, 0.985, 1) * 0.5);
        tr.el.style.left = `${tp.x.toFixed(2)}px`;
        tr.el.style.top = `${tp.y.toFixed(2)}px`;
        tr.el.style.opacity = op.toFixed(3);
        if (tr.kind === 'star') tr.el.style.setProperty('--rot', `${(tr.rot + te * 0.045).toFixed(2)}deg`);
      }
    }

    /* 到家：顶栏桃心果冻弹跳 + 光环 + 小桃心飘散 */
    if (!flags.arrive && now >= T.arrive) { flags.arrive = true; setupArrive(); }
    if (arriveOn) {
      updateBurst(arriveFx, now, ex, ey);
      for (const rp of arriveRings) {
        const e = now - rp.t0;
        if (e < 0) { rp.el.style.opacity = '0'; continue; }
        const p = clamp01(e / rp.dur);
        rp.el.style.setProperty('--s', lerp(rp.from, 1, easeOutCubic(p)).toFixed(3));
        rp.el.style.opacity = (rp.op * Math.pow(1 - p, 1.4)).toFixed(3);
      }
    }

    /* 舞台淡出 */
    if (!flags.out && now >= T.stageOut) {
      flags.out = true;
      setPhase('out');
      endStage();
    }

    raf = requestAnimationFrame(frame);
  }

  raf = requestAnimationFrame(frame);

  return {
    cancel() {
      if (aborted) return;
      aborted = true;
      cancelAnimationFrame(raf);
      layer.remove();
      stageLayer.remove();
      document.body.classList.remove('cherish-stage-on');
    },
  };
}
