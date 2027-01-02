/**
 * 花房 Canvas 2D 动效池（生产整合版 · 2026-12-26 定稿）
 *
 * 一个模块承接三张常驻 canvas + 寒雀常驻画布 + 萤火虫 DOM 运行时，全部由 bloom.js 的共享 rAF（frame）驱动：
 *   - 环境粒子（particlesCanvas）：花瓣 / 枝叶 / 雪 / 光尘 / 柔光，复用植物风场 W / FLUT / GUST
 *   - 彩蛋层（eggsCanvas）：蝴蝶停驻（落花/叶几何采样）+ 歇息 + 缓慢漫游 + 首次从屏幕边缘飞入 + 点击飞走
 *   - 寒雀（sparrowCanvas 常驻）：待机轻晃/尾羽/眨眼 与 点击起飞 共用同一渲染器（无切换跳变）
 *   - 萤火虫（DOM + CSS 原版光点）：只做三项改良——连续多频正弦漂移（替代 CSS 四停点 wander）、
 *     呼吸周期/相位逐只错开、点击从当前漂移偏移处起爆
 *   - 花房特效池（fxCanvas）：喂水水滴/飞溅/涟漪、施肥金色主粒+小粒吸附+光环/星点/花头 glow、种子袋开袋光效
 *
 * 约束 / 玩法边界：
 *   - 不引入任何依赖；颜色 / 形状沿用原 SVG 与 CSS 色值；DPR 上限 2.5；
 *   - 本模块只做无状态表现：不创建访客节点、不写持久化、不自动重生（无 18s 复活）；
 *     访客出现 / 放走 / 移除的唯一决策者是 bloom.js 的玩法层（快照 + 时段）；
 *   - 关闭动效（motion=false）时：环境粒子清空隐藏、蝴蝶绘制静态帧、FX 池清空不播、寒雀画静态帧、萤火虫静止；
 *   - 切季 / 关房 / 关动效时由 bloom.js 调用 buildParticles / resetAll / setMotion 清理状态。
 */

const TAU = Math.PI * 2;
const DPR_MAX = 2.5;
const LOOP = 5;

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const clamp01 = (u) => (u < 0 ? 0 : u > 1 ? 1 : u);
const seg01 = (t, a, b) => clamp01((t - a) / (b - a));
const lerp = (a, b, u) => a + (b - a) * u;
const smooth = (u) => { const x = clamp01(u); return x * x * (3 - 2 * x); };
const easeOut = (u) => 1 - Math.pow(1 - clamp01(u), 2.2);
const ioCubic = (u) => { const x = clamp01(u); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/* ───────────────────────── 风场（与 bloom.js 的 W/FLUT/GUST 同源） ───────────────────────── */
const W = (t, ph = 0) => 0.84 * Math.sin(TAU * 0.2 * t + ph * 0.9 + 0.5)
  + 0.16 * Math.sin(TAU * 0.6 * t + ph * 1.7 + 1.9);
const FLUT = (t, ph = 0) => 0.66 * Math.sin(TAU * 0.8 * t + ph * 2.7 + 0.4)
  + 0.34 * Math.sin(TAU * 1.4 * t + ph * 1.9);
const GUST = (t) => 0.18 + 0.82 * ioCubic(seg01(t, 0.7, 2.2)) * (1 - ioCubic(seg01(t, 3.1, 4.7)));

/* ───────────────────────── Canvas 尺寸 / 清屏 ───────────────────────── */
function fitCanvas(canvas) {
  if (!canvas || !canvas.parentElement) return null;
  const host = canvas.parentElement;
  const w = host.clientWidth;
  const h = host.clientHeight;
  if (w < 2 || h < 2) return null;
  const dpr = Math.min(DPR_MAX, window.devicePixelRatio || 1);
  const bw = Math.max(1, Math.round(w * dpr));
  const bh = Math.max(1, Math.round(h * dpr));
  if (canvas.width !== bw || canvas.height !== bh) {
    canvas.width = bw;
    canvas.height = bh;
  }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { ctx, w, h, dpr };
}
function clearCanvas(canvas) {
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.restore();
}
function keyframes(keys, u) {
  if (u <= keys[0][0]) return keys[0][1];
  for (let i = 0; i < keys.length - 1; i++) {
    if (u <= keys[i + 1][0]) {
      const k = (u - keys[i][0]) / Math.max(1e-6, keys[i + 1][0] - keys[i][0]);
      return keys[i][1] + (keys[i + 1][1] - keys[i][1]) * k;
    }
  }
  return keys[keys.length - 1][1];
}
function cubicPoint(p0x, p0y, p1x, p1y, p2x, p2y, p3x, p3y, t) {
  const it = 1 - t;
  const a = it * it * it;
  const b = 3 * it * it * t;
  const c = 3 * it * t * t;
  const d = t * t * t;
  return {
    x: a * p0x + b * p1x + c * p2x + d * p3x,
    y: a * p0y + b * p1y + c * p2y + d * p3y,
  };
}

/* ───────────────────────── 形状缓存（沿用原 SVG path） ───────────────────────── */
let BFLY_ART = null;
function getButterflyArt() {
  if (BFLY_ART) return BFLY_ART;
  BFLY_ART = {
    fore: new Path2D('M20 17 C27 4 38 4 37 13 C36 20 28 21 21 18 Z'),
    hind: new Path2D('M20 18 C26 23 32 28 30 31 C27 33 22 27 20 20 Z'),
    antennae: new Path2D('M19 11 C17 8 15 7 14 6 M21 11 C23 8 25 7 26 6'),
  };
  return BFLY_ART;
}

/* ───────────────────────── 寒雀 Art（与 DOM SVG 同源 path） ───────────────────────── */
const SPARROW_FLY_MS = 1850;
const SPARROW_DEG = Math.PI / 180;

const SPARROW_ART = {
  tail: new Path2D('M40,37 C48,38 55,41 61,46 C59,48 57,50 56,51.5 C50,47.5 44,45 38,43 Z'),
  foot1: new Path2D('M26,47.5 L25,52 M25,52 L21,53.6 M25,52 L28,53.6'),
  foot2: new Path2D('M32,47.5 L32,52 M32,52 L28.6,53.4 M32,52 L35.4,53.4'),
  body: new Path2D('M11.5,22 C13.5,13.5 20,8 28,8 C39,8 48,16.5 50,29 C52,40.5 44.5,50 31.5,50 C20.5,50 13.5,44 11.5,35 C10.4,30 10.4,25.5 11.5,22 Z'),
  belly: new Path2D('M12.8,33 C16.5,28.5 22.5,28 27.5,31 C33,34.5 39,37 40,43.5 C38.5,48 33.5,49.6 28.5,49 C19.5,48 14,41.5 12.8,33 Z'),
  back: new Path2D('M11.8,22 C13.6,13.8 20,8.2 28,8.2 C36.5,8.2 43.5,12.4 47.2,19.5 C42.5,15.8 36.6,14.6 30.5,15.6 C24,16.7 17.5,18.2 13.4,24 Z'),
  cheek: new Path2D('M12.2,25.5 C14.5,21.5 20.5,20.5 24,23.5 C26.8,26 26.6,31 23.5,33.5 C19.5,36 14,33.5 12.2,29.5 Z'),
  beak: new Path2D('M11.8,23.6 C8.4,24 5.4,25.8 3.6,27.8 C6.2,28.6 9.4,28.5 12,27.6 Z'),
  wingFold: new Path2D('M30.5,26.5 C38.5,25.5 45.5,30.5 46.5,38.5 C41.5,40.5 35.5,39.5 31.5,36.5 C28.5,33.5 27.8,29.5 30.5,26.5 Z'),
  wingFoldLine: new Path2D('M32,31.4 C36,32.5 40,34.5 43,37.4'),
  snow: new Path2D('M17.6,11.2 C18.4,8.4 21.2,6.4 24.6,5.8 C26.2,4.2 29.6,3.8 32,5.2 C34.4,5.8 36.2,7.6 37,10.4 C33,8.9 28.4,8.6 24.2,9.3 C21.4,9.8 19.2,10.6 17.6,11.2 Z'),
  snowShadow: new Path2D('M19.2,10.9 C23.2,9.5 29,9.3 35.6,10.9'),
  wing: new Path2D('M 0 -3.5 C 6 -11 14 -13.5 21 -10 C 27 -11 33 -7 36.5 -2 L 30 -1 L 32.5 2.2 L 26 2.5 L 27.5 6.5 C 21 7.5 15 8 9.5 6.5 C 4.5 5.5 1 4 0 1.5 Z'),
  wingLine1: new Path2D('M 18 -6.5 C 23 -6.5 28 -4.5 32 -2'),
  wingLine2: new Path2D('M 17 -1 C 21 0.5 25 3 27.5 6'),
  wingHighlight: new Path2D('M 4 -5.5 C 10 -10 15 -10 21 -8'),
};

const SPARROW_COLORS = {
  body: '#c99a6c', outline: '#6b4c33', belly: '#f7ead3', back: '#8d6542',
  cheek: '#f7ead3', spot: '#4c3a2e', blush: '#e88f7e', beak: '#5f4b3b', beakStroke: '#3f3227',
  eye: '#2f231c', white: '#ffffff', tail: '#7c5a3d', tailStroke: '#5e422b', feet: '#9a6239',
  fold: '#9a6f47', foldStroke: '#6b4c33', foldLine: '#edddc2',
  nearWing: '#b98a5c', farWing: '#a87b50', wingStroke: '#6b4c33', wingLine: '#edddc2',
  snow: '#ffffff', snowShadow: '#c7d7e6',
};

const SPARROW_SPEED_KEYS = [
  [0, 0], [0.045, 0], [0.10, 0.45], [0.18, 1.25], [0.32, 1.12],
  [0.50, 0.88], [0.68, 0.68], [0.84, 0.54], [1, 0.40],
];
function sparrowSmooth(u) { const x = clamp01(u); return x * x * (3 - 2 * x); }
function sparrowLerp(a, b, u) { return a + (b - a) * u; }
function sparrowSampleKeys(keys, t) {
  for (let i = 0; i < keys.length - 1; i++) {
    if (t <= keys[i + 1][0]) {
      const u = sparrowSmooth(seg01(t, keys[i][0], keys[i + 1][0]));
      return sparrowLerp(keys[i][1], keys[i + 1][1], u);
    }
  }
  return keys[keys.length - 1][1];
}
function sparrowSpeedAt(t) {
  const keys = SPARROW_SPEED_KEYS;
  for (let i = 0; i < keys.length - 1; i++) {
    if (t <= keys[i + 1][0]) {
      return sparrowLerp(keys[i][1], keys[i + 1][1], seg01(t, keys[i][0], keys[i + 1][0]));
    }
  }
  return keys[keys.length - 1][1];
}
const SPARROW_PROGRESS = (() => {
  const N = 600;
  const arr = new Float64Array(N + 1);
  let acc = 0;
  for (let i = 1; i <= N; i++) {
    acc += sparrowSpeedAt(i / N) / N;
    arr[i] = acc;
  }
  const total = arr[N] || 1;
  for (let i = 0; i <= N; i++) arr[i] /= total;
  return arr;
})();
function sparrowProgressAt(t) {
  const u = clamp01(t) * (SPARROW_PROGRESS.length - 1);
  const i = Math.floor(u);
  const frac = u - i;
  const a = SPARROW_PROGRESS[i];
  const b = SPARROW_PROGRESS[Math.min(SPARROW_PROGRESS.length - 1, i + 1)];
  return sparrowLerp(a, b, frac);
}
function sparrowPathAt(p) {
  const q = clamp01(p);
  const b = 3 * Math.pow(1 - q, 2) * q;
  const c = 3 * (1 - q) * q * q;
  const d = q * q * q;
  return {
    x: b * -10 + c * -72 + d * -152,
    y: b * -46 + c * -98 + d * -82,
  };
}
const SPARROW_PITCH_KEYS = [
  [0, 0], [0.045, -2.5], [0.13, 17], [0.28, 26], [0.48, 21], [0.66, 13], [0.82, 8], [1, 5],
];
function sparrowWingPose(phase) {
  if (phase < 0.46) {
    const u = phase / 0.46;
    const e = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
    return {
      angle: sparrowLerp(-66, 24, e),
      span: sparrowLerp(0.60, 1.08, Math.min(1, e * 1.25)),
      chord: sparrowLerp(0.78, 1.02, e),
      down: Math.sin(Math.PI * u),
    };
  }
  const u = (phase - 0.46) / 0.54;
  const e = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
  return {
    angle: sparrowLerp(24, -66, e),
    span: sparrowLerp(1.08, 0.60, Math.pow(e, 0.7)),
    chord: sparrowLerp(1.02, 0.78, e),
    down: 0,
  };
}
function sparrowPoseAt(tRaw) {
  const t = clamp01(tRaw);
  const crouch = t < 0.075 ? Math.sin(Math.PI * seg01(t, 0, 0.075)) : 0;
  const progress = sparrowProgressAt(t);
  const delta = sparrowPathAt(progress);
  const flapT = seg01(t, 0.07, 0.70);
  const phase = (flapT * 8) % 1;
  const flapOn = sparrowSmooth(seg01(t, 0.06, 0.11));
  const glideMix = sparrowSmooth(seg01(t, 0.68, 0.80));
  const nearBase = sparrowWingPose(phase);
  const farBase = sparrowWingPose((phase + 0.94) % 1);
  const blendWing = (p, spanMul, angleShift) => ({
    angle: sparrowLerp(p.angle, 33, glideMix) + angleShift * (1 - glideMix),
    span: sparrowLerp(p.span, 0.48, glideMix) * spanMul,
    chord: sparrowLerp(p.chord, 0.66, glideMix) * (spanMul < 1 ? 0.94 : 1),
    down: p.down * (1 - glideMix),
  });
  const nearWing = blendWing(nearBase, 1, 0);
  const farWing = blendWing(farBase, 0.92, 4);
  const bob = -1.25 * Math.sin(2 * Math.PI * phase) * flapOn * (1 - glideMix);
  const pitch = sparrowSampleKeys(SPARROW_PITCH_KEYS, t)
    - 3 * crouch
    + 1.3 * Math.sin(2 * Math.PI * phase + 0.6) * flapOn * (1 - glideMix);
  const stretch = Math.sin(Math.PI * seg01(t, 0.065, 0.21));
  const shrink = 1 - 0.44 * sparrowSmooth(seg01(t, 0.28, 1));
  const sx = shrink * (1 + 0.03 * crouch - 0.025 * stretch);
  const sy = shrink * (1 - 0.055 * crouch + 0.035 * stretch);
  const opacity = 1 - sparrowSmooth(seg01(t, 0.68, 1));
  const wingAlpha = sparrowSmooth(seg01(t, 0.04, 0.075));
  const foldAlpha = 1 - sparrowSmooth(seg01(t, 0.01, 0.048));
  const tuck = sparrowSmooth(seg01(t, 0.035, 0.16));
  const snowPuff = seg01(t, 0.03, 0.13);
  const snowAlpha = Math.pow(1 - snowPuff, 1.5);
  const tailAngle = (6 + 10 * Math.sin(2 * Math.PI * phase - 0.9)) * flapOn * (1 - glideMix) + 8 * glideMix;
  return {
    t, phase, progress,
    dx: delta.x + crouch * 0.6,
    dy: delta.y + crouch * 2.3 + bob,
    pitch, sx, sy, opacity,
    nearWing, farWing, wingAlpha, foldAlpha, tuck, snowPuff, snowAlpha, tailAngle, glideMix,
  };
}
function sparrowFillPath(ctx, path, fill, stroke, lineWidth, alpha) {
  ctx.save();
  if (alpha != null) ctx.globalAlpha *= alpha;
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill(path);
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineWidth;
    ctx.stroke(path);
  }
  ctx.restore();
}
function sparrowStrokePath(ctx, path, stroke, lineWidth, alpha) {
  ctx.save();
  if (alpha != null) ctx.globalAlpha *= alpha;
  ctx.strokeStyle = stroke;
  ctx.lineWidth = lineWidth;
  ctx.stroke(path);
  ctx.restore();
}
function drawSparrowWing(ctx, rootX, rootY, pose, fill, smearAlpha) {
  // ox/oy 仅用于入场收翼时把翼根扫回体侧（飞走/待机缺省 0，不影响共用飞行渲染）
  const rx = rootX + (pose.ox || 0);
  const ry = rootY + (pose.oy || 0);
  if (smearAlpha > 0.01) {
    ctx.save();
    ctx.translate(rx, ry);
    ctx.rotate((pose.angle - 18) * SPARROW_DEG);
    ctx.scale(pose.span * 1.02, pose.chord);
    ctx.globalAlpha *= smearAlpha;
    ctx.fillStyle = fill;
    ctx.fill(SPARROW_ART.wing);
    ctx.restore();
  }
  ctx.save();
  ctx.translate(rx, ry);
  ctx.rotate(pose.angle * SPARROW_DEG);
  ctx.scale(pose.span, pose.chord);
  sparrowFillPath(ctx, SPARROW_ART.wing, fill, SPARROW_COLORS.wingStroke, 1.6);
  sparrowStrokePath(ctx, SPARROW_ART.wingLine1, SPARROW_COLORS.wingStroke, 0.85, 0.45);
  sparrowStrokePath(ctx, SPARROW_ART.wingLine2, SPARROW_COLORS.wingStroke, 0.85, 0.45);
  sparrowStrokePath(ctx, SPARROW_ART.wingHighlight, SPARROW_COLORS.wingLine, 1.05, 0.6);
  ctx.restore();
}
function drawSparrowParts(ctx, pose) {
  const C = SPARROW_COLORS;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  ctx.save();
  ctx.translate(40, 40);
  ctx.rotate(pose.tailAngle * SPARROW_DEG);
  ctx.scale(1, 1 + 0.1 * pose.glideMix);
  ctx.translate(-40, -40);
  sparrowFillPath(ctx, SPARROW_ART.tail, C.tail, C.tailStroke, 1.5);
  ctx.restore();

  if (pose.wingAlpha > 0.01) {
    ctx.save();
    ctx.globalAlpha *= pose.wingAlpha;
    drawSparrowWing(ctx, 35.5, 29.5, pose.farWing, C.farWing, 0);
    ctx.restore();
  }

  ctx.save();
  if (pose.tuck > 0.001) {
    ctx.translate(0, -0.9 * pose.tuck);
    ctx.translate(29, 47);
    ctx.rotate(-pose.tuck * 1.78);
    ctx.translate(-29, -47);
  }
  ctx.strokeStyle = C.feet;
  ctx.lineWidth = 1.8;
  ctx.stroke(SPARROW_ART.foot1);
  ctx.stroke(SPARROW_ART.foot2);
  ctx.restore();

  sparrowFillPath(ctx, SPARROW_ART.body, C.body, C.outline, 2);
  sparrowFillPath(ctx, SPARROW_ART.belly, C.belly, null, 0);
  sparrowFillPath(ctx, SPARROW_ART.back, C.back, null, 0);
  sparrowFillPath(ctx, SPARROW_ART.cheek, C.cheek, null, 0);

  ctx.save();
  ctx.translate(20.3, 28.4);
  ctx.rotate(-14 * SPARROW_DEG);
  ctx.fillStyle = C.spot;
  ctx.beginPath();
  ctx.ellipse(0, 0, 2.1, 1.7, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.globalAlpha *= 0.32;
  ctx.fillStyle = C.blush;
  ctx.beginPath();
  ctx.ellipse(14.3, 29.8, 2.7, 1.8, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  sparrowFillPath(ctx, SPARROW_ART.beak, C.beak, C.beakStroke, 1.1);

  // 眼睛（待机眨眼：绕眼心纵向压扁，与旧 CSS bloom-blink 一致）
  const blink = pose.blink == null ? 1 : clamp(pose.blink, 0.04, 1);
  ctx.save();
  if (blink < 0.995) {
    ctx.translate(16.4, 22.2);
    ctx.scale(1, blink);
    ctx.translate(-16.4, -22.2);
  }
  ctx.fillStyle = C.eye;
  ctx.beginPath();
  ctx.arc(16.4, 22.2, 2.1, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = C.white;
  ctx.beginPath();
  ctx.arc(15.7, 21.5, 0.72, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  if (pose.foldAlpha > 0.01) {
    ctx.save();
    ctx.globalAlpha *= pose.foldAlpha;
    sparrowFillPath(ctx, SPARROW_ART.wingFold, C.fold, C.foldStroke, 1.6);
    sparrowStrokePath(ctx, SPARROW_ART.wingFoldLine, C.foldLine, 1.5, 0.85);
    ctx.restore();
  }

  if (pose.wingAlpha > 0.01) {
    ctx.save();
    ctx.globalAlpha *= pose.wingAlpha;
    const smear = pose.nearWing.down > 0.05 ? Math.min(0.16, pose.nearWing.down * 0.15) : 0;
    drawSparrowWing(ctx, 38, 31, pose.nearWing, C.nearWing, smear);
    ctx.restore();
  }

  if (pose.snowAlpha > 0.01) {
    ctx.save();
    ctx.globalAlpha *= pose.snowAlpha;
    ctx.translate(27.3, 8.2);
    ctx.translate(-2 * pose.snowPuff, 3 * pose.snowPuff);
    const snowScale = 1 - 0.18 * pose.snowPuff;
    ctx.scale(snowScale, snowScale);
    ctx.translate(-27.3, -8.2);
    sparrowFillPath(ctx, SPARROW_ART.snow, C.snow, null, 0, 0.97);
    sparrowStrokePath(ctx, SPARROW_ART.snowShadow, C.snowShadow, 1.7, 0.95);
    ctx.restore();
  }
}

const SPARROW_IDLE_ROT_KEYS = [[0, 0], [0.28, -1], [0.56, 0.7], [0.78, -0.5], [1, 0]];
const SPARROW_IDLE_TAIL_KEYS = [[0, 0], [0.58, 0], [0.66, 9], [0.72, -2], [0.78, 6], [0.86, 0], [1, 0]];
const SPARROW_BLINK_KEYS = [[0, 1], [0.90, 1], [0.93, 0.12], [0.96, 1], [1, 1]];
// 入场（画外飞入，约 2s）：复用飞走同一渲染器（同一套扑翼/远翼滞后/下扑残影/收翼/尾羽）：
// 从舞台右侧画外滑翔进入 → 8 拍扑翼 → 减速展翼制动 → 落枝时翅膀几何收拢贴合收拢翼轮廓（不从大翅膀淡出到小翅膀）
// → 轮廓重合后短窗切到收拢翼并缓冲抖雪 → 无缝接回待机；降级/ reduced-motion 静态不播
const SPARROW_ENTRY_MS = 2000;
const SPARROW_ENTRY_TOUCHDOWN = 0.86;
const SPARROW_ENTRY_LAND_MS = Math.round(SPARROW_ENTRY_MS * SPARROW_ENTRY_TOUCHDOWN);
// 制动展翼略收（不再撑到 1.14）；收翼目标经描形拟合，使飞行翼几何收拢后与 wingFold 轮廓基本重合
const SPARROW_ENTRY_BRAKE = { angle: -34, farAngle: -30, span: 1.0, chord: 1.02 };
const SPARROW_ENTRY_FOLD = {
  near: { angle: 37, span: 0.54, chord: 0.60, ox: -8, oy: -2 },
  far: { angle: 35, span: 0.54, chord: 0.60, ox: -6, oy: 0 },
};
const SPARROW_ENTRY_PITCH_KEYS = [
  [0, -6], [0.16, -11], [0.40, -8], [0.60, -2], [0.74, 8], [0.85, 15], [0.93, 5], [1, 0],
];
const SPARROW_ENTRY_SETTLE_DY_KEYS = [[0, 0], [0.26, 1.5], [0.52, -0.7], [0.76, 0.25], [1, 0]];
const SPARROW_ENTRY_SETTLE_PITCH_KEYS = [[0, 0], [0.26, 3], [0.54, -1.6], [0.78, 0.6], [1, 0]];
function sparrowKeyAt(keys, u) {
  const x = ((u % 1) + 1) % 1;
  for (let i = 0; i < keys.length - 1; i++) {
    if (x <= keys[i + 1][0]) {
      const k = seg01(x, keys[i][0], keys[i + 1][0]);
      return sparrowLerp(keys[i][1], keys[i + 1][1], sparrowSmooth(k));
    }
  }
  return keys[keys.length - 1][1];
}

/* ───────────────────────── 环境粒子（Canvas 风场） ───────────────────────── */
/* 2026-12-27 可见性打磨：春花瓣加深/加描边并增至 6 片（4 远+2 近）；冬雪按业主反馈
   恢复 #250 原版样式（尺寸/透明度回原值，无冷蓝描边与冷色晕）；夏夜金色与秋叶参数不变。 */
const PARTICLE_SHAPES = {
  petal: { far: [6.6, 5.0, 0.46], near: [11.2, 8.4, 0.78] },
  leaf: { far: [7.5, 4.2, 0.36], near: [12, 6.6, 0.62] },
  snow: { far: [3.8, 3.8, 0.36], near: [6.6, 6.6, 0.62] },
  dust: { far: [3.2, 3.2, 0.32] },
  gold: { far: [4.2, 4.2, 0.38] },
};
/** 春 6 花瓣（4 远+2 近）/ 夏昼 2 叶+2 光尘 / 夏夜 2 柔光 / 秋 4 叶 / 冬昼 5 雪 / 冬夜 4 雪 */
function envPool(eff) {
  const { time, season } = eff;
  if (season === 'spring') {
    return [['petal', 'far'], ['petal', 'far'], ['petal', 'far'], ['petal', 'far'], ['petal', 'near'], ['petal', 'near']];
  }
  if (season === 'summer') {
    if (time === 'night') return [['gold', 'far'], ['gold', 'far']];
    return [['leaf', 'far'], ['leaf', 'far'], ['dust', 'far'], ['dust', 'far']];
  }
  if (season === 'autumn') return [['leaf', 'far'], ['leaf', 'far'], ['leaf', 'far'], ['leaf', 'near']];
  if (time === 'night') return [['snow', 'far'], ['snow', 'far'], ['snow', 'far'], ['snow', 'far']];
  return [['snow', 'far'], ['snow', 'far'], ['snow', 'far'], ['snow', 'far'], ['snow', 'near']];
}

function drawEnvParticle(ctx, p, sec) {
  const fadeIn = smooth(seg01(p.y + 18, 0, Math.max(26, p.envH * 0.12)));
  const fadeOut = 1 - smooth(seg01(p.y, p.envH * 0.78, p.envH * 0.99));
  const edgeFade = smooth(seg01(p.x, -8, 20)) * (1 - smooth(seg01(p.x, p.envW - 20, p.envW + 8)));
  let alpha = p.alpha * Math.min(fadeIn, fadeOut, Math.max(0, edgeFade));
  if (p.kind === 'snow' || p.kind === 'dust' || p.kind === 'gold') {
    alpha *= 0.86 + 0.14 * Math.sin(sec * (p.kind === 'gold' ? 1.7 : 1.15) + p.ph);
  }
  if (alpha <= 0.012) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(p.x, p.y);

  if (p.kind === 'petal') {
    ctx.rotate(p.rot);
    const flip = 0.26 + 0.74 * Math.abs(Math.cos(p.tumble * 1.12 + p.ph));
    ctx.scale(1, flip);
    const w = p.w; const h = p.h;
    ctx.fillStyle = '#e97fa9';
    ctx.beginPath();
    ctx.moveTo(-w * 0.5, 0);
    ctx.bezierCurveTo(-w * 0.46, -h * 0.74, w * 0.46, -h * 0.74, w * 0.5, 0);
    ctx.bezierCurveTo(w * 0.46, h * 0.74, -w * 0.46, h * 0.74, -w * 0.5, 0);
    ctx.fill();
    // 深粉描边：浅色天空/花丛前都能读出花瓣轮廓
    ctx.strokeStyle = 'rgba(176, 76, 118, 0.58)';
    ctx.lineWidth = 0.9;
    ctx.stroke();
    ctx.globalAlpha = alpha * 0.58;
    ctx.fillStyle = '#fbd6e3';
    ctx.beginPath();
    ctx.ellipse(-w * 0.13, -h * 0.12, w * 0.24, h * 0.28, -0.4, 0, TAU);
    ctx.fill();
  } else if (p.kind === 'leaf') {
    ctx.rotate(p.rot);
    const flip = 0.24 + 0.76 * Math.abs(Math.cos(p.tumble * 1.05 + p.ph));
    ctx.scale(1, flip);
    const w = p.w; const h = p.h;
    const g = ctx.createLinearGradient(-w * 0.5, -h * 0.5, w * 0.5, h * 0.5);
    g.addColorStop(0, '#e6b76c');
    g.addColorStop(1, '#c98a45');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(-w * 0.5, 0);
    ctx.quadraticCurveTo(0, -h * 0.96, w * 0.5, 0);
    ctx.quadraticCurveTo(0, h * 0.96, -w * 0.5, 0);
    ctx.fill();
    ctx.strokeStyle = 'rgba(120,80,35,0.3)';
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    ctx.moveTo(-w * 0.42, 0);
    ctx.lineTo(w * 0.42, 0);
    ctx.stroke();
  } else if (p.kind === 'snow') {
    const r = p.w * 0.5;
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 2.1);
    g.addColorStop(0, 'rgba(255,255,255,0.98)');
    g.addColorStop(0.42, 'rgba(255,255,255,0.86)');
    g.addColorStop(0.56, 'rgba(223,233,243,0.56)');
    g.addColorStop(1, 'rgba(223,233,243,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, r * 2.1, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, TAU);
    ctx.fill();
  } else {
    // dust（夏昼光尘）/ gold（夏夜柔光）
    const r = p.w * 0.5;
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 3.4);
    if (p.kind === 'gold') {
      g.addColorStop(0, 'rgba(255,242,194,1)');
      g.addColorStop(0.3, 'rgba(241,198,101,0.85)');
      g.addColorStop(0.65, 'rgba(246,206,110,0.28)');
      g.addColorStop(1, 'rgba(246,206,110,0)');
    } else {
      g.addColorStop(0, 'rgba(255,249,221,1)');
      g.addColorStop(0.35, 'rgba(255,246,210,0.62)');
      g.addColorStop(0.7, 'rgba(255,244,200,0.2)');
      g.addColorStop(1, 'rgba(255,244,200,0)');
    }
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, r * 3.4, 0, TAU);
    ctx.fill();
    ctx.globalAlpha = alpha * 0.95;
    ctx.fillStyle = p.kind === 'gold' ? '#fff6cf' : '#fffbe6';
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.62, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

/* ───────────────────────── 蝴蝶精灵（前/后翅独立开合 + 后翅滞后） ───────────────────────── */
function drawButterflySprite(ctx, x, y, unit, phase, opts = {}) {
  const alpha = opts.alpha == null ? 1 : opts.alpha;
  if (alpha <= 0.01) return;
  const tilt = opts.tilt || 0;
  const scale = opts.scale == null ? 1 : opts.scale;
  const ox = opts.ox || 0;
  const oy = opts.oy || 0;
  const art = getButterflyArt();

  // 前翅 / 后翅 3D 投影开合：后翅相位滞后 0.62rad（约 0.1 个周期）
  const rawFore = 0.5 + 0.5 * Math.cos(phase);
  const rawHind = 0.5 + 0.5 * Math.cos(phase - 0.62);
  // 停驻（restful 0→1）：翅膀收成半拢的歇息姿态，随相位只做轻微呼吸，避免整片慢速开合的僵直感
  const restK = clamp01(opts.restful || 0);
  const openFore = rawFore + ((0.34 + 0.20 * rawFore) - rawFore) * restK;
  const sxF = 0.18 + 0.82 * Math.pow(clamp01(openFore), 0.85);
  const syF = 0.93 + 0.07 * openFore;
  const rotF = (0.5 - openFore) * 0.22;
  const openHind = rawHind + ((0.36 + 0.19 * rawHind) - rawHind) * restK;
  const sxH = 0.20 + 0.78 * Math.pow(clamp01(openHind), 0.9);
  const syH = 0.92 + 0.08 * openHind;
  const rotH = (0.5 - openHind) * 0.38;

  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.translate(x + ox, y + oy);
  ctx.rotate(tilt);
  ctx.scale(unit * scale, unit * scale);
  ctx.translate(-20, -17);

  const drawPair = (path, fill, stroke, lw, rootX, rootY, sx, sy, rot, spot) => {
    for (const side of [1, -1]) {
      ctx.save();
      ctx.translate(rootX, rootY);
      ctx.rotate(side * rot);
      ctx.scale(side * sx, sy);
      ctx.translate(-rootX, -rootY);
      ctx.fillStyle = fill;
      ctx.fill(path);
      ctx.strokeStyle = stroke;
      ctx.lineWidth = lw;
      ctx.lineJoin = 'round';
      ctx.stroke(path);
      if (spot) {
        ctx.fillStyle = 'rgba(255,255,255,0.62)';
        ctx.beginPath();
        ctx.arc(spot.x, spot.y, spot.r, 0, TAU);
        ctx.fill();
      }
      ctx.restore();
    }
  };
  drawPair(art.hind, '#fbd3df', '#b9547a', 1.1, 20, 18, sxH, syH, rotH);
  drawPair(art.fore, '#f7b7cd', '#b9547a', 1.3, 20, 17, sxF, syF, rotF, { x: 32, y: 12, r: 2 });

  // 身体 + 触角（保持原 SVG 友好粉蝶形态）
  ctx.fillStyle = '#6b4a3a';
  ctx.beginPath();
  ctx.ellipse(20, 17, 1.8, 6, 0, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = '#6b4a3a';
  ctx.lineWidth = 1;
  ctx.lineCap = 'round';
  ctx.stroke(art.antennae);
  ctx.restore();
}

/* ───────────────────────── 场景内 FX 池绘制 ───────────────────────── */
function drawSoftGlow(ctx, x, y, radius, stops, alpha) {
  if (alpha <= 0.005 || radius <= 0.2) return;
  const g = ctx.createRadialGradient(x, y, 0, x, y, radius);
  for (const [pos, color] of stops) g.addColorStop(pos, color);
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, TAU);
  ctx.fill();
  ctx.restore();
}

function drawGlowDot(ctx, x, y, r, alpha) {
  if (alpha <= 0.005 || r <= 0.05) return;
  ctx.save();
  ctx.globalAlpha *= alpha;
  const halo = r * 2.8;
  const g = ctx.createRadialGradient(x, y, 0, x, y, halo);
  g.addColorStop(0, 'rgba(255,247,214,0.95)');
  g.addColorStop(0.34, 'rgba(240,200,105,0.58)');
  g.addColorStop(1, 'rgba(240,200,105,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, halo, 0, TAU);
  ctx.fill();
  const core = ctx.createRadialGradient(x - r * 0.28, y - r * 0.28, 0, x, y, r);
  core.addColorStop(0, '#fffbe8');
  core.addColorStop(0.55, '#f6d77a');
  core.addColorStop(1, '#e6b64a');
  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fill();
  ctx.restore();
}

function drawWaterDrop(ctx, it, u) {
  const y = it.y + keyframes([[0, -118], [0.80, -2], [1, 3]], Math.pow(u, 1.12));
  const scale = keyframes([[0, 0.65], [0.80, 1], [1, 0.55]], u);
  const alpha = keyframes([[0, 0], [0.22, 1], [0.80, 1], [1, 0]], u);
  if (alpha <= 0.01) return;
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.translate(it.x, y);
  ctx.scale(scale, scale);
  const g = ctx.createRadialGradient(-2.2, -3.4, 0.8, 0, 0, 9);
  g.addColorStop(0, '#eaf6ff');
  g.addColorStop(0.55, '#9ccbe8');
  g.addColorStop(1, '#6ea6c8');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(0, -8.5);
  ctx.bezierCurveTo(6.2, 0.5, 5.5, 6.8, 0, 7.6);
  ctx.bezierCurveTo(-5.5, 6.8, -6.2, 0.5, 0, -8.5);
  ctx.fill();
  ctx.globalAlpha *= 0.65;
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1.1;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(-1.8, 1.8, 3.4, Math.PI * 0.85, Math.PI * 1.5);
  ctx.stroke();
  ctx.restore();
}

function drawWaterSplash(ctx, it, u, elapsed) {
  const sec = elapsed / 1000;
  const alpha = Math.pow(1 - u, 1.15);
  if (alpha <= 0.01) return;
  if (!it.parts) {
    it.parts = [
      { vx: -24, vy: -46, r: 1.7 },
      { vx: 15, vy: -54, r: 1.4 },
      { vx: -7, vy: -36, r: 1.2 },
      { vx: 26, vy: -35, r: 1.5 },
    ];
  }
  ctx.save();
  for (const pt of it.parts) {
    const x = it.x + pt.vx * sec;
    const y = it.y + pt.vy * sec + 118 * sec * sec;
    ctx.globalAlpha = alpha * 0.85;
    ctx.fillStyle = '#b8e0f4';
    ctx.beginPath();
    ctx.arc(x, y, pt.r, 0, TAU);
    ctx.fill();
    ctx.globalAlpha = alpha * 0.7;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(x - pt.r * 0.3, y - pt.r * 0.3, pt.r * 0.36, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

function drawRipple(ctx, it, u) {
  const e = easeOut(u);
  const scale = lerp(0.35, 1.65, e);
  const alpha = lerp(0.9, 0, e);
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.strokeStyle = it.color || 'rgba(156,203,232,0.85)';
  ctx.lineWidth = it.lw || 1.5;
  ctx.beginPath();
  ctx.ellipse(it.x, it.y, (it.rx || 23) * scale, (it.ry || 7) * scale, 0, 0, TAU);
  ctx.stroke();
  ctx.restore();
}

function drawGoldMain(ctx, it, u) {
  const y = it.y + keyframes([[0, -122], [0.76, -3], [0.88, 1], [1, 3]], u);
  const scale = keyframes([[0, 0.7], [0.76, 1.12], [0.88, 0.95], [1, 0.35]], u);
  const alpha = keyframes([[0, 0], [0.16, 1], [0.76, 1], [0.88, 0.85], [1, 0]], u);
  if (alpha <= 0.01) return;
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.translate(it.x, y);
  drawSoftGlow(ctx, 0, 0, 22 * scale, [
    [0, 'rgba(246,206,110,0.72)'],
    [0.55, 'rgba(246,200,105,0.3)'],
    [1, 'rgba(246,200,105,0)'],
  ], 1);
  ctx.scale(scale, scale);
  const g = ctx.createRadialGradient(-2.4, -2.4, 0.6, 0, 0, 7.6);
  g.addColorStop(0, '#fff8dc');
  g.addColorStop(0.52, '#f3c85c');
  g.addColorStop(0.88, '#d9a23c');
  g.addColorStop(1, '#c69233');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, 7.6, 0, TAU);
  ctx.fill();
  ctx.restore();
}

function drawGoldGrain(ctx, it, u) {
  const alpha = keyframes([[0, 0], [0.14, 1], [0.84, 1], [1, 0]], u);
  const scale = keyframes([[0, 0.65], [0.52, 1], [0.84, 0.92], [1, 0.4]], u);
  if (alpha <= 0.01) return;
  // 从上方散点沿二次贝塞尔（过 52% 中间点）吸附回土堆
  const t = u;
  const ix = 1 - t;
  const ex = 0; const ey = 2;
  const m = 0.52;
  const denom = 2 * m * (1 - m);
  const cx = (it.mx - (1 - m) * (1 - m) * it.srcX - m * m * ex) / denom;
  const cy = (it.my - (1 - m) * (1 - m) * it.srcY - m * m * ey) / denom;
  const px = ix * ix * it.srcX + 2 * ix * t * cx + t * t * ex;
  const py = ix * ix * it.srcY + 2 * ix * t * cy + t * t * ey;
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.translate(it.x + px, it.y + py);
  ctx.scale(scale, scale);
  ctx.fillStyle = '#e8bd58';
  ctx.strokeStyle = 'rgba(176,138,58,0.32)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(0, 0, it.w * 0.5, 0, TAU);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,248,220,0.8)';
  ctx.beginPath();
  ctx.arc(-it.w * 0.16, -it.w * 0.16, Math.max(0.7, it.w * 0.16), 0, TAU);
  ctx.fill();
  ctx.restore();
}

function drawGoldRing(ctx, it, u) {
  const e = easeOut(u);
  const scale = lerp(0.35, 1.65, e);
  const alpha = keyframes([[0, 0.9], [0.55, 0.55], [1, 0]], u);
  if (alpha <= 0.01) return;
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.strokeStyle = 'rgba(240,200,105,0.25)';
  ctx.lineWidth = 4.2;
  ctx.beginPath();
  ctx.ellipse(it.x, it.y, it.rx * scale, it.ry * scale, 0, 0, TAU);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(240,200,105,0.88)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.ellipse(it.x, it.y, it.rx * scale, it.ry * scale, 0, 0, TAU);
  ctx.stroke();
  ctx.restore();
}

function drawGoldSpark(ctx, it, u) {
  const e = easeOut(u);
  const x = it.x + it.dx * e;
  const y = it.y + it.dy * e;
  const scale = keyframes([[0, 0.45], [1, 0.3]], u);
  const alpha = keyframes([[0, 0], [0.22, 1], [1, 0]], u);
  if (alpha <= 0.01) return;
  drawGlowDot(ctx, x, y, (it.w || 6) * 0.5 * scale, alpha);
}

function drawGlow(ctx, it, u) {
  const scale = keyframes([[0, 0.55], [1, 1.28]], easeOut(u));
  const alpha = keyframes([[0, 0], [0.32, 0.95], [1, 0]], u);
  if (alpha <= 0.005) return;
  const r = (it.size || 170) * 0.5 * scale;
  drawSoftGlow(ctx, it.x, it.y, r, [
    [0, 'rgba(246,196,150,0.55)'],
    [0.7, 'rgba(246,196,150,0)'],
    [1, 'rgba(246,196,150,0)'],
  ], alpha);
}

function drawBagGlow(ctx, it, u) {
  const scale = keyframes([[0, 0.5], [1, 1.25]], easeOut(u));
  const alpha = keyframes([[0, 0], [0.25, 0.95], [1, 0]], u);
  if (alpha <= 0.005) return;
  const r = (it.size || 96) * 0.5 * scale;
  drawSoftGlow(ctx, it.x, it.y, r, [
    [0, 'rgba(255,224,160,0.78)'],
    [0.45, 'rgba(255,210,140,0.34)'],
    [0.72, 'rgba(255,210,140,0)'],
    [1, 'rgba(255,210,140,0)'],
  ], alpha);
}

function drawBagSpark(ctx, it, u) {
  const e = easeOut(u);
  const scale = keyframes([[0, 0.45], [1, 0.3]], u);
  const alpha = keyframes([[0, 0], [0.2, 1], [1, 0]], u);
  if (alpha <= 0.01) return;
  drawGlowDot(ctx, it.x + it.dx * e, it.y + it.dy * e, (it.w || 7) * 0.5 * scale, alpha);
}

function drawSoilRipple(ctx, it, u) {
  const e = easeOut(u);
  const scale = lerp(0.35, 1.7, e);
  const alpha = lerp(0.9, 0, e);
  if (alpha <= 0.01) return;
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.strokeStyle = 'rgba(143,101,81,0.78)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.ellipse(it.x, it.y, (it.rx || 21) * scale, (it.ry || 6) * scale, 0, 0, TAU);
  ctx.stroke();
  ctx.restore();
}

function drawSoilCrumb(ctx, it, u, elapsed) {
  const x = it.x + keyframes([[0, 0], [0.45, it.dx * 0.8], [1, it.dx]], u);
  const y = it.y + keyframes([[0, 0], [0.45, it.dy], [1, 2]], u);
  const scale = keyframes([[0, 0.6], [0.45, 1], [1, 0.35]], u);
  const alpha = 1 - smooth(seg01(u, 0.86, 1));
  if (alpha <= 0.01) return;
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.fillStyle = '#8f6551';
  ctx.strokeStyle = 'rgba(94,63,48,0.28)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(0, 0, (it.w || 5) * 0.5, 0, TAU);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

/* ───────────────────────── 工厂：每个舞台一个 kit ───────────────────────── */
export function createBloomCanvasFxKit({ stageEl, particlesCanvas, eggsCanvas, sparrowCanvas, fxCanvas }) {
  const eggLayerEl = eggsCanvas ? eggsCanvas.parentElement : null;
  let motion = true;
  let eff = { time: 'day', season: 'spring' };

  /* ---------- 环境粒子状态 ---------- */
  let envItems = [];
  let envW = 0;
  let envH = 0;

  function buildParticles(effNext) {
    eff = { time: effNext.time, season: effNext.season };
    if (!particlesCanvas) return;
    const host = particlesCanvas.parentElement;
    const hw = host && host.clientWidth > 2 ? host.clientWidth : 390;
    const hh = host && host.clientHeight > 2 ? host.clientHeight : 606;
    envW = hw;
    envH = hh;
    const { time, season } = eff;
    const pool = envPool(eff);
    const rng = mulberry32(hashStr('p:' + `${time}|${season}`));
    const n = pool.length;
    envItems = pool.map(([kind, depth], i) => {
      const far = depth === 'far';
      const shapeSet = PARTICLE_SHAPES[kind] || PARTICLE_SHAPES.petal;
      const shape = shapeSet[depth] || shapeSet.far;
      const dur = far ? 24 + rng() * 9 : 15 + rng() * 6; // 与原 DOM 粒子规则一致
      const xFrac = (8 + rng() * 84) / 100;
      const sway = far ? (4 + rng() * 5) : (9 + rng() * 7);
      const quiet = kind === 'snow' || kind === 'dust' || kind === 'gold';
      const srot = quiet ? (4 + rng() * 5) : (8 + rng() * 9);
      const swayDur = far ? (5.2 + rng() * 2.6) : (4 + rng() * 1.6);
      const alpha = shape[2] * (0.86 + rng() * 0.26);
      const yFrac = (((i + rng() * 0.75) / n) + 0.08) % 1;
      return {
        kind, depth, far,
        w: shape[0], h: shape[1], alpha,
        xFrac, x: xFrac * hw,
        y: yFrac * hh,
        vx: 0,
        vy: hh / dur,
        fallSpeed: hh / dur,
        ph: rng() * TAU,
        tumble: rng() * TAU,
        spin: srot * 0.11 + rng() * 0.5, // rad/s（原 srot 8~17deg 的摇摆换算）
        swayAmp: sway,
        swayDur,
        envW: hw,
        envH: hh,
      };
    });
    if (!motion) clearCanvas(particlesCanvas);
  }

  function tickEnv(now, dt, hidden) {
    if (!particlesCanvas) return;
    const fit = fitCanvas(particlesCanvas);
    if (!fit) return;
    const { ctx, w, h, dpr } = fit;
    if (!motion) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, particlesCanvas.width, particlesCanvas.height);
      return;
    }
    // 首次可见 / 尺寸变化时按比例归一（进入花房前 canvas 为隐藏态）
    if (envW !== w || envH !== h) {
      const sx = envW > 2 ? w / envW : 1;
      const sy = envH > 2 ? h / envH : 1;
      for (const p of envItems) {
        p.x *= sx;
        p.y *= sy;
        p.fallSpeed *= sy;
        p.vy *= sy;
        p.envW = w;
        p.envH = h;
      }
      envW = w;
      envH = h;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    if (!envItems.length) return;

    const sec = now / 1000;
    const tPlant = ((sec % LOOP) + LOOP) % LOOP;
    const gust = GUST(tPlant);
    const step = Math.min(dt, 0.05);
    for (const p of envItems) {
      // 与植物同风：横向受主风 + 高频颤动 + 阵风包络，纵向受重力（终速）与空气阻力
      const localW = W(tPlant - 0.16 - (1 - p.xFrac) * 0.24, p.ph);
      const wFlut = FLUT(tPlant, p.ph);
      const amp = p.far ? 11 : 19;
      const windAcc = (localW * amp + wFlut * (p.far ? 3.6 : 6.2)) * (0.4 + 0.8 * gust);
      p.vx += (windAcc - p.vx * 1.35) * Math.min(1, step * 2.2); // 阻力
      p.vy += (p.fallSpeed * (1 + 0.10 * gust) - p.vy) * Math.min(1, step * 1.6);
      p.x += p.vx * step;
      p.y += p.vy * step;
      p.tumble += step * p.spin * (0.65 + 0.55 * gust * (p.far ? 0.75 : 1.15));
      p.rot = p.tumble + Math.sin(sec * (TAU / p.swayDur) + p.ph) * 0.32;
      // 飘出底部：回到顶部随机 x，保持持续密度
      if (p.y > h + 18) {
        p.y = -12 - Math.random() * Math.min(38, h * 0.06);
        p.x = (0.08 + Math.random() * 0.84) * w;
        p.xFrac = p.x / w;
        p.vx = 0;
        p.vy = p.fallSpeed * 0.7;
      }
      // 横向绕回（避免风把粒子吹出画布后稀薄）
      if (p.x < -26) { p.x = w + 22; p.xFrac = p.x / w; }
      else if (p.x > w + 26) { p.x = -22; p.xFrac = p.x / w; }
    }
    if (hidden) return;
    for (const p of envItems) drawEnvParticle(ctx, p, sec);
  }

  /* ---------- 彩蛋：蝴蝶（玩法层唯一决定出现/放走；本处只做表现，无重生） ---------- */
  let bfly = null;
  const BFLY_FLY_MS = 2050;

  function flyDone(b) {
    if (!b) return;
    const cb = b.onFlyDone;
    b.onFlyDone = null;
    if (typeof cb === 'function') {
      try { cb(); } catch (_e) { /* 回调异常不应打断动画池 */ }
    }
  }

  function clearEggs() {
    if (bfly && bfly.onFlyDone) flyDone(bfly);
    bfly = null;
    if (eggsCanvas) clearCanvas(eggsCanvas);
  }

  function measureInStage(btn) {
    if (!stageEl || !btn) return null;
    const sr = stageEl.getBoundingClientRect();
    const r = btn.getBoundingClientRect();
    if (sr.width < 2 || r.width < 1) return null;
    return {
      x: r.left + r.width / 2 - sr.left,
      y: r.top + r.height / 2 - sr.top,
      w: r.width,
      h: r.height,
      stageW: sr.width,
      stageH: sr.height,
    };
  }

  const PERCH_GEOM = 'path,circle,ellipse,rect,polygon,polyline,line';
  const REST_WING_RATE = TAU / 3.4;
  const HOVER_WING_RATE = TAU / 0.72;
  const AIR_CLEAR = 30; // 首次空中悬停点与整株植物包围盒的最小间距（px）

  function svgVisible(el) {
    if (!el || !el.isConnected) return false;
    for (let n = el; n && n.nodeType === 1; n = n.parentElement) {
      if (n.getAttribute && n.getAttribute('display') === 'none') return false;
      if (n === stageEl) break;
    }
    return true;
  }

  function pointInLocal(el, inv, vx, vy) {
    try { return new DOMPoint(vx, vy).matrixTransform(inv); }
    catch (_e) { return null; }
  }

  /** 在 SVG 容器的实际绘制区域内采样实心落点（对 30 种花 × 各生长阶段通用，不逐花硬编码） */
  function sampleSolidSpots(hostEl, opts = {}) {
    if (!hostEl || !hostEl.isConnected || !stageEl) return [];
    const sr = stageEl.getBoundingClientRect();
    const rect = hostEl.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2) return [];
    const geoms = hostEl.querySelectorAll(PERCH_GEOM);
    const items = [];
    for (const el of geoms) {
      if (typeof el.isPointInFill !== 'function') continue;
      // 排除看不见/被裁剪的辅助层：无填充描边、裁剪后的渐变罩层、透明隐藏层
      if (el.getAttribute('fill') === 'none') continue;
      if (el.closest && (el.closest('[clip-path]') || el.closest('[opacity="0"]'))) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 1.2 || r.height < 1.2) continue;
      const m = el.getScreenCTM();
      if (!m) continue;
      items.push({ el, r, inv: m.inverse() });
    }
    if (!items.length) return [];
    const fx0 = opts.fx0 == null ? 0.10 : opts.fx0;
    const fx1 = opts.fx1 == null ? 0.90 : opts.fx1;
    const fy0 = opts.fy0 == null ? 0.10 : opts.fy0;
    const fy1 = opts.fy1 == null ? 0.80 : opts.fy1;
    const cols = clamp(Math.round(rect.width / 10), 5, 9);
    const rows = clamp(Math.round(rect.height / 10), 5, 9);
    const hits = [];
    for (let iy = 0; iy < rows; iy++) {
      const v = rows === 1 ? 0.5 : iy / (rows - 1);
      const vy = rect.top + rect.height * (fy0 + (fy1 - fy0) * v);
      for (let ix = 0; ix < cols; ix++) {
        const u = cols === 1 ? 0.5 : ix / (cols - 1);
        const vx = rect.left + rect.width * (fx0 + (fx1 - fx0) * u);
        for (const it of items) {
          if (vx < it.r.left || vx > it.r.right || vy < it.r.top || vy > it.r.bottom) continue;
          const lp = pointInLocal(it.el, it.inv, vx, vy);
          if (!lp) continue;
          let inside = false;
          try { inside = it.el.isPointInFill(lp); } catch (_e) { inside = false; }
          if (inside) {
            const sx = vx - sr.left;
            const sy = vy - sr.top;
            // 不落到顶栏/底部信息区
            if (sx < 16 || sx > sr.width - 16 || sy < 62 || sy > sr.height - 190) continue;
            hits.push({ el: it.el, lx: lp.x, ly: lp.y, sx, sy });
            break;
          }
        }
      }
    }
    if (!hits.length) return [];
    const hostLeft = rect.left - sr.left;
    const hostTop = rect.top - sr.top;
    const px = opts.preferX == null ? 0.5 : opts.preferX;
    const py = opts.preferY == null ? 0.30 : opts.preferY;
    for (const h of hits) {
      const rx = (h.sx - hostLeft) / rect.width;
      const ry = (h.sy - hostTop) / rect.height;
      h.score = Math.abs(rx - px) * 0.85 + Math.abs(ry - py);
    }
    hits.sort((a, b) => a.score - b.score);
    const out = [];
    const minD = opts.minDist == null ? 10 : opts.minDist;
    const max = opts.max == null ? 4 : opts.max;
    for (const h of hits) {
      if (out.some((o) => Math.hypot(o.sx - h.sx, o.sy - h.sy) < minD)) continue;
      out.push(h);
      if (out.length >= max) break;
    }
    return out;
  }

  // 植物首次装配后、renderPlant 执行前不含 display 属性；等首次绘制完成再采样几何
  function plantPainted() {
    const plant = stageEl && stageEl.querySelector('#bl-plant');
    return !!(plant && plant.hasAttribute('display'));
  }

  function distToRect(x, y, r) {
    const dx = x < r.l ? r.l - x : x > r.r ? x - r.r : 0;
    const dy = y < r.t ? r.t - y : y > r.b ? y - r.b : 0;
    return Math.hypot(dx, dy);
  }

  function bflyBasePerch() {
    const svg = stageEl && stageEl.querySelector('.bloom-stage__svg');
    if (!svg) return null;
    const m = svg.getScreenCTM();
    if (!m) return null;
    const inv = m.inverse();
    let vx = null; let vy = null;
    const seed = stageEl.querySelector('#bl-seed');
    if (seed) {
      const srect = seed.getBoundingClientRect();
      if (srect.width > 4 && srect.height > 4) {
        vx = srect.left + srect.width / 2;
        vy = srect.top + srect.height * 0.28;
      }
    }
    if (vx == null) {
      const svgr = svg.getBoundingClientRect();
      vx = svgr.left + svgr.width * 0.5;
      vy = svgr.top + svgr.height * (452 / 560);
    }
    const lp = pointInLocal(svg, inv, vx, vy);
    return lp ? { el: svg, lx: lp.x, ly: lp.y, kind: 'base', lift: 4 } : null;
  }

  // 整株植物（花/叶/茎 + 种子）在舞台坐标下的包围盒
  function bflyPlantBox() {
    if (!stageEl || !plantPainted()) return null;
    const sr = stageEl.getBoundingClientRect();
    if (sr.width < 2 || sr.height < 2) return null;
    let l = Infinity; let t = Infinity; let r = -Infinity; let b = -Infinity;
    for (const sel of ['#bl-plant', '#bl-seed']) {
      const el = stageEl.querySelector(sel);
      if (!el || !svgVisible(el)) continue;
      const er = el.getBoundingClientRect();
      if (er.width < 2 || er.height < 2) continue;
      l = Math.min(l, er.left - sr.left);
      t = Math.min(t, er.top - sr.top);
      r = Math.max(r, er.right - sr.left);
      b = Math.max(b, er.bottom - sr.top);
    }
    if (!isFinite(l)) return null;
    return { l, t, r, b, W: sr.width, H: sr.height };
  }

  // 首次出现时在整株植物（花/叶/茎/种子）外的空白处找悬停点，确保四边都不接触
  function bflyAirPoint() {
    const box = bflyPlantBox();
    if (!box) return null;
    const { l, t, r, b, W, H } = box;
    const padX = 26;
    const topMin = 92;
    const botMax = Math.min(H - 210, H * 0.66);
    const yMid = clamp(t + (b - t) * 0.24, topMin, botMax);
    const cands = [
      { x: l - 36, y: yMid },
      { x: r + 36, y: yMid },
      { x: l - 34, y: clamp(t + (b - t) * 0.48, topMin, botMax) },
      { x: r + 34, y: clamp(t + (b - t) * 0.48, topMin, botMax) },
      { x: (l + r) / 2, y: t - 34 },
    ];
    let best = null;
    for (const c of cands) {
      const x = clamp(c.x, padX, W - padX);
      const y = clamp(c.y, topMin, botMax);
      const d = distToRect(x, y, box);
      if (!best || d > best.d) best = { x, y, d };
    }
    if (!best || best.d < AIR_CLEAR) {
      // 植株较宽/靠边时做一次粗网格搜索，找离整株最远的空白点
      for (let gy = topMin; gy <= botMax; gy += 20) {
        for (let gx = padX; gx <= W - padX; gx += 20) {
          const d = distToRect(gx, gy, box);
          if (!best || d > best.d) best = { x: gx, y: gy, d };
        }
      }
    }
    if (!best) return null;
    return { x: Math.round(best.x * 10) / 10, y: Math.round(best.y * 10) / 10 };
  }

  function bflyCollectPerches() {
    if (!stageEl || !plantPainted()) return [];
    const perches = [];
    // 1) 花头优先：落在真实花瓣/花心区域
    const flower = stageEl.querySelector('#bl-flower');
    if (flower) {
      const fr = flower.getBoundingClientRect();
      if (fr.width > 5 && fr.height > 5) {
        const spots = sampleSolidSpots(flower, {
          fx0: 0.06, fx1: 0.94, fy0: 0.06, fy1: 0.84,
          preferX: 0.5, preferY: 0.30,
          minDist: Math.max(11, Math.min(fr.width, fr.height) * 0.22),
          max: 5,
        });
        for (const h of spots) perches.push({ el: h.el, lx: h.lx, ly: h.ly, kind: 'flower', lift: 6 });
      }
    }
    // 2) 叶片（单叶 .bl-leaf / 复叶小叶 .bl-leaflet）
    const leafEls = [...stageEl.querySelectorAll('#bl-leaves .bl-leaf, #bl-leaves .bl-leaflet')]
      .map((el) => ({ el, r: el.getBoundingClientRect() }))
      .filter((o) => o.r.width >= 16 && o.r.height >= 12)
      .sort((a, b) => (a.r.top - b.r.top) || (b.r.width * b.r.height - a.r.width * a.r.height))
      .slice(0, 4);
    const leafPerches = [];
    for (const { el } of leafEls) {
      if (leafPerches.some((p) => p.el === el || p.el.parentElement === el || el.parentElement === p.el)) continue;
      const spots = sampleSolidSpots(el, {
        fx0: 0.10, fx1: 0.90, fy0: 0.10, fy1: 0.84,
        preferX: 0.5, preferY: 0.34, minDist: 10, max: 1,
      });
      if (spots.length) {
        const h = spots[0];
        leafPerches.push({ el: h.el, lx: h.lx, ly: h.ly, kind: 'leaf', lift: 5 });
        if (leafPerches.length >= 2) break;
      }
    }
    for (const p of leafPerches) perches.push(p);
    if (perches.length) return perches;
    // 3) 尚未长叶/花（种子、幼苗）：锚定到种子或土面附近的 SVG 根坐标
    const base = bflyBasePerch();
    if (base) perches.push(base);
    return perches;
  }

  function anchorStagePoint(a) {
    if (!a || !a.el || !stageEl) return null;
    if (!svgVisible(a.el)) return null;
    const m = a.el.getScreenCTM();
    if (!m) return null;
    const sr = stageEl.getBoundingClientRect();
    if (sr.width < 2) return null;
    return {
      x: m.a * a.lx + m.c * a.ly + m.e - sr.left,
      y: m.b * a.lx + m.d * a.ly + m.f - sr.top,
    };
  }

  function bflyPickPerch(b) {
    const cur = b.perch;
    const perches = bflyCollectPerches();
    if (!perches.length) return null;
    const curP = anchorStagePoint(cur);
    const cx = curP ? curP.x : (b.x + (b.lastIdleDx || 0));
    const cy = curP ? curP.y : (b.y + (b.lastIdleDy || 0));
    const items = [];
    for (const p of perches) {
      const ap = anchorStagePoint(p);
      if (!ap) continue;
      items.push({ p, d: Math.hypot(ap.x - cx, ap.y - cy), kind: p.kind });
    }
    if (!items.length) return perches[0];
    const far = items.filter((it) => it.d > 11);
    const allFlowers = items.filter((it) => it.kind === 'flower');
    const farFlowers = far.filter((it) => it.kind === 'flower');
    const leaves = far.filter((it) => it.kind === 'leaf');
    let pool = null;
    if (allFlowers.length) {
      // 有花/花苞：起飞优先落花；花上无更远落点时原地绕飞一圈
      pool = farFlowers.length ? farFlowers : allFlowers;
    } else if (leaves.length) {
      pool = leaves;
    } else if (far.length) {
      pool = far;
    } else {
      pool = items;
    }
    const cand = pool.slice(0, Math.min(pool.length, 4));
    const pick = cand[Math.floor(Math.random() * cand.length)];
    return pick ? pick.p : perches[0];
  }

  function bflyStartFlightTo(b, now, dest) {
    const sx = b.x + (b.lastIdleDx || 0);
    const sy = b.y + (b.lastIdleDy || 0);
    const lift = dest && dest.lift != null ? dest.lift : 5;
    const tp = dest ? anchorStagePoint(dest) : null;
    let tx = tp ? tp.x : sx;
    let ty = tp ? tp.y - lift : sy;
    let loop = false;
    if (Math.hypot(tx - sx, ty - sy) < 14) {
      // 没有第二个落点时：原地缓慢绕飞一小圈再落回
      loop = true;
      dest = b.perch || dest;
      tx = sx;
      ty = sy;
    }
    const d = loop ? 1 : Math.hypot(tx - sx, ty - sy);
    const dur = clamp(d / (15 + Math.random() * 5), loop ? 2.2 : 1.6, 4.6) * 1000;
    b.wander = {
      startAt: now,
      dur,
      x0: sx, y0: sy,
      ex: tx, ey: ty,
      dest,
      lift,
      loop,
      bend: (Math.random() * 2 - 1) * Math.min(44, Math.max(16, d * 0.42)),
      reach: 26 + Math.random() * 16,
      dir: Math.random() < 0.5 ? 1 : -1,
      wobblePh: Math.random() * TAU,
    };
    b.nextWanderAt = 0;
  }

  function bflyStartWander(b, now) {
    const dest = bflyPickPerch(b) || b.perch;
    if (!dest) return;
    bflyStartFlightTo(b, now, dest);
  }

  function bflySettleAtPerch(b, now) {
    const ap = b.perch ? anchorStagePoint(b.perch) : null;
    if (!ap) return false;
    const lift = b.perch && b.perch.lift != null ? b.perch.lift : 5;
    const bob = now != null && motion ? Math.sin(now / 1000 * 1.15 + 1.3) * 0.55 : 0;
    b.lastIdleDx = ap.x - b.x;
    b.lastIdleDy = ap.y - lift + bob - b.y;
    if (b.btn) b.btn.style.transform = `translate3d(${b.lastIdleDx.toFixed(2)}px,${b.lastIdleDy.toFixed(2)}px,0)`;
    return true;
  }

  function bflyStaticSettle(b) {
    if (!b || b.mode !== 'idle') return;
    // 首次出现/悬停阶段：停在整株植物外的空白处，不接触花、叶、茎
    if (b.air || (!b.perch && !b.placed)) {
      const ap = bflyAirPoint();
      if (ap) {
        b.air = ap;
        b.entry = null;
        b.perch = null;
        b.placed = true;
        b.lastIdleDx = ap.x - b.x;
        b.lastIdleDy = ap.y - b.y;
        b.lastIdleRot = 0;
        if (b.btn) b.btn.style.transform = `translate3d(${b.lastIdleDx.toFixed(2)}px,${b.lastIdleDy.toFixed(2)}px,0)`;
        return true;
      }
    }
    if (!b.perch || !anchorStagePoint(b.perch)) {
      const p = bflyPickPerch(b);
      if (p) b.perch = p;
    }
    if (b.perch && bflySettleAtPerch(b, null)) {
      b.placed = true;
    } else {
      b.placed = false;
      b.lastIdleDx = 0;
      b.lastIdleDy = 0;
      if (b.btn) b.btn.style.transform = '';
    }
    b.lastIdleRot = 0;
    return b.placed;
  }

  function setupButterfly(bBtn) {
    if (!eggsCanvas || !eggLayerEl || !stageEl || !bBtn) return;
    const sr = stageEl.getBoundingClientRect();
    if (sr.width < 2 || sr.height < 2) return; // 舞台隐藏时先在 build 阶段跳过，进房 rebuild 时再同步
    const now = performance.now();
    const r = measureInStage(bBtn);
    if (!r) return;
    bBtn.style.transform = '';
    bfly = {
      btn: bBtn, x: r.x, y: r.y, w: r.w || 38, h: r.h || 32,
      stageW: r.stageW, stageH: r.stageH,
      mode: 'idle', wingPhase: 0.45,
      idleWingRate: REST_WING_RATE,
      restBlend: 1,
      lastIdleDx: 0, lastIdleDy: 0, lastIdleRot: 0,
      ph: 0.7, alpha: 1,
      fly: null, flyStartAt: 0,
      wander: null,
      perch: null,
      air: null,
      airPhase: 0,
      airUntil: 0,
      entry: null,
      placed: false,
      repickAt: 0,
      plantBox: null,
      plantStableAt: 0,
      plantWaitAt: 0,
      onFlyDone: null,
      // 首次从屏幕边缘飞入空中悬停（不接触整株植物），再飞向花/叶落点
      nextWanderAt: now + 2000 + Math.random() * 1400,
    };
    if (!motion) paintEggsStatic();
  }

  /** 访客出现：绑定蝴蝶按钮并开始生命周期（只由玩法层调用；已存在则重置） */
  function butterflyAppear(btn) {
    if (!btn) return;
    clearEggs();
    setupButterfly(btn);
    if (bfly && !motion) paintEggsStatic();
  }

  /**
   * 访客放走：触发点击飞走弧线；返回是否成功启动。
   * onDone 由玩法层传入：飞完（或被打断）时恰好调用一次。
   */
  function butterflyLeave(btn, onDone) {
    if (!bfly || bfly.mode !== 'idle' || !bfly.btn) return false;
    if (btn && bfly.btn !== btn) return false;
    if (!bfly.placed) bflyStaticSettle(bfly);
    if (!bfly.placed) return false;
    const now = performance.now();
    const W0 = bfly.stageW;
    const H0 = bfly.stageH;
    const sx = bfly.x + (bfly.lastIdleDx || 0);
    const sy = bfly.y + (bfly.lastIdleDy || 0);
    // 按位置选方向：飞向横向空间更大的一侧（右半屏向左上，左半屏向右上）
    const dir = sx <= W0 / 2 ? 1 : -1;
    const horiz = clamp(W0 * 0.34, 96, 150);
    const rise = clamp(H0 * 0.24, 150, 230);
    const endX = clamp(sx + dir * horiz, 30, W0 - 30);
    const endY = clamp(sy - rise, 66, Math.max(90, sy - 90));
    const dx = endX - sx;
    const dy = endY - sy;
    bfly.onFlyDone = typeof onDone === 'function' ? onDone : null;
    bfly.fly = {
      startAt: now,
      dur: BFLY_FLY_MS,
      x0: sx, y0: sy, x3: endX, y3: endY,
      c1x: sx + dx * 0.16, c1y: sy + dy * 0.04 - 26,
      c2x: sx + dx * 0.74, c2y: sy + dy * 0.58 - 46,
      dir,
      idleRot: bfly.lastIdleRot || 0,
    };
    bfly.wander = null;
    bfly.air = null;
    bfly.entry = null;
    bfly.mode = 'fly';
    bfly.flyStartAt = now;
    return true;
  }

  function eggForceGone(btn) {
    if (!btn) return;
    if (bfly && bfly.btn === btn) {
      bfly.mode = 'gone';
      bfly.fly = null;
      bfly.wander = null;
      bfly.air = null;
      bfly.entry = null;
      bfly.lastIdleDx = 0;
      bfly.lastIdleDy = 0;
      bfly.lastIdleRot = 0;
      if (bfly.btn) bfly.btn.style.transform = '';
      if (bfly.onFlyDone) flyDone(bfly);
    }
    if (!motion) paintEggsStatic(performance.now());
  }

  function updateButterfly(b, now, dt) {
    const sec = now / 1000;
    if (b.mode === 'idle') {
      if (!b.placed) {
        // 首次出现：等植株生长/入场动画的包围盒稳定后再取空白悬停点，避免拿幼小轮廓算点后随生长撞上
        b.wingPhase += dt * b.idleWingRate;
        if (now >= (b.repickAt || 0)) {
          const painted = plantPainted();
          b.repickAt = now + 45;
          const box = painted ? bflyPlantBox() : null;
          if (box) {
            if (!b.plantWaitAt) b.plantWaitAt = now;
            const prev = b.plantBox;
            b.plantBox = box;
            let moved = 99;
            if (prev) {
              moved = Math.max(
                Math.abs(box.l - prev.l), Math.abs(box.t - prev.t),
                Math.abs(box.r - prev.r), Math.abs(box.b - prev.b)
              );
            }
            if (!prev || moved > 2.2) b.plantStableAt = now;
            const settled = moved <= 2.2 && now - b.plantStableAt >= 200;
            const waited = now - b.plantWaitAt >= 2600;
            if (settled || waited) {
              const air = bflyAirPoint();
              if (air) {
                b.air = air;
                b.airPhase = Math.random() * TAU;
                b.airUntil = 0;
                // 从离悬停点最近的屏幕侧边外飞入，避免凭空出现
                const W = b.stageW || 390;
                const H = b.stageH || 844;
                const fromLeft = air.x < W / 2;
                const x0 = fromLeft ? -26 : W + 26;
                const y0 = clamp(air.y - 34 + (Math.random() * 20 - 10), 88, Math.min(H - 210, H * 0.6));
                const dEntry = Math.hypot(air.x - x0, air.y - y0);
                b.entry = {
                  startAt: now,
                  // 与花房内普通飞行同速（约 15–20px/s，单程上限 4.6s），慢而连贯地飞入
                  dur: clamp(dEntry / (15 + Math.random() * 5), 1.6, 4.6) * 1000,
                  x0, y0, x1: air.x, y1: air.y,
                  dir: fromLeft ? 1 : -1,
                  wobblePh: Math.random() * TAU,
                };
                b.wingPhase = 0.2;
                b.idleWingRate = TAU / 0.45;
                b.restBlend = 0;
                b.perch = null;
                b.lastIdleDx = x0 - b.x;
                b.lastIdleDy = y0 - b.y;
                b.lastIdleRot = 0;
                b.placed = true;
                if (b.btn) b.btn.style.transform = `translate3d(${b.lastIdleDx.toFixed(2)}px,${b.lastIdleDy.toFixed(2)}px,0)`;
              }
            }
          }
        }
        return;
      }
      if (b.entry) {
        // 首次从屏幕边缘飞入：起手在画面外，弧线收缓到空白悬停点
        const e = b.entry;
        const u = clamp01((now - e.startAt) / e.dur);
        const eu = 1 - Math.pow(1 - u, 1.55);
        const dx = e.x1 - e.x0;
        const dy = e.y1 - e.y0;
        const c1x = e.x0 + dx * 0.34;
        const c1y = e.y0 + dy * 0.18 - 22;
        const c2x = e.x0 + dx * 0.72;
        const c2y = e.y0 + dy * 0.62 + 10;
        const pos = cubicPoint(e.x0, e.y0, c1x, c1y, c2x, c2y, e.x1, e.y1, eu);
        b.idleWingRate += (TAU / 0.45 - b.idleWingRate) * Math.min(1, dt * 10);
        b.restBlend += (0 - b.restBlend) * Math.min(1, dt * 10);
        b.wingPhase += dt * b.idleWingRate * (0.9 + 0.1 * Math.sin(sec * 0.85 + e.wobblePh));
        const px = pos.x;
        const py = pos.y + Math.sin(eu * Math.PI * 1.6 + e.wobblePh) * 2.8 * Math.sin(Math.PI * u);
        b.lastIdleDx = px - b.x;
        b.lastIdleDy = py - b.y;
        const tiltIn = e.dir * 0.08 * Math.sin(Math.PI * u);
        b.lastIdleRot += (tiltIn - b.lastIdleRot) * Math.min(1, dt * 6);
        if (b.btn) b.btn.style.transform = `translate3d(${b.lastIdleDx.toFixed(2)}px,${b.lastIdleDy.toFixed(2)}px,0)`;
        if (u >= 1) {
          b.entry = null;
          b.wingPhase = 0.2;
          b.idleWingRate = HOVER_WING_RATE;
          b.restBlend = 0;
          b.airUntil = now + 850 + Math.random() * 400;
          b.lastIdleDx = b.air.x - b.x;
          b.lastIdleDy = b.air.y - b.y;
          b.lastIdleRot = 0;
          if (b.btn) b.btn.style.transform = `translate3d(${b.lastIdleDx.toFixed(2)}px,${b.lastIdleDy.toFixed(2)}px,0)`;
        }
        return;
      }
      if (b.air) {
        // 飞入后的短暂空中悬停：原地轻扑翼、小幅浮动，不碰植株；再飞向花/叶
        b.idleWingRate += (HOVER_WING_RATE - b.idleWingRate) * Math.min(1, dt * 6);
        b.restBlend += (0 - b.restBlend) * Math.min(1, dt * 8);
        b.wingPhase += dt * b.idleWingRate * (0.9 + 0.1 * Math.sin(sec * 0.9 + b.airPhase));
        const hx = b.air.x + Math.sin(sec * 0.85 + b.airPhase) * 3.2;
        const hy = b.air.y + Math.sin(sec * 1.35 + b.airPhase * 1.7) * 2.2 + Math.sin(b.wingPhase) * 0.8;
        b.lastIdleDx = hx - b.x;
        b.lastIdleDy = hy - b.y;
        const tiltIdle = Math.sin(sec * 0.7 + b.airPhase) * 0.035;
        b.lastIdleRot += (tiltIdle - b.lastIdleRot) * Math.min(1, dt * 4);
        if (b.btn) b.btn.style.transform = `translate3d(${b.lastIdleDx.toFixed(2)}px,${b.lastIdleDy.toFixed(2)}px,0)`;
        if (now >= b.airUntil) {
          const dest = bflyPickPerch(b);
          if (dest && anchorStagePoint(dest)) {
            b.air = null;
            bflyStartFlightTo(b, now, dest);
          } else {
            b.airUntil = now + 450;
          }
        }
        return;
      }
      const flying = !!b.wander;
      const targetRate = flying ? TAU / 0.45 : REST_WING_RATE;
      // 起飞时翅膀迅速展开加速，落下时慢慢收拢；避免"先僵在原地再起步"
      b.idleWingRate += (targetRate - b.idleWingRate) * Math.min(1, dt * (flying ? 16 : 4.5));
      b.restBlend += ((flying ? 0 : 1) - b.restBlend) * Math.min(1, dt * (flying ? 16 : 4.5));
      if (flying) {
        const w = b.wander;
        const elapsed = now - w.startAt;
        const u = clamp01(elapsed / w.dur);
        // 起飞快、落地缓的连续曲线：一起步就有位移，落点速度归零，不再出现平滑步起动的僵直停顿
        const eu = 1 - Math.pow(1 - u, 1.55);
        let tx = w.ex;
        let ty = w.ey;
        const liveDest = w.loop ? b.perch : w.dest;
        if (liveDest) {
          const lp = anchorStagePoint(liveDest);
          if (lp) {
            tx = lp.x;
            ty = lp.y - (w.lift == null ? 5 : w.lift);
          }
        }
        const W = b.stageW || 390;
        const H = b.stageH || 844;
        let c1x; let c1y; let c2x; let c2y;
        if (w.loop) {
          c1x = clamp(w.x0 + w.dir * w.reach, 24, W - 24);
          c1y = clamp(w.y0 - w.reach * 0.9, 64, H * 0.72);
          c2x = clamp(w.x0 - w.dir * w.reach * 0.5, 24, W - 24);
          c2y = clamp(w.y0 - w.reach * 0.52, 64, H * 0.72);
        } else {
          const dx = tx - w.x0;
          const dy = ty - w.y0;
          const len = Math.hypot(dx, dy) || 1;
          const nx = -dy / len;
          const ny = dx / len;
          const bend = w.bend;
          c1x = clamp(w.x0 + dx * 0.28 + nx * bend, 24, W - 24);
          c1y = clamp(w.y0 + dy * 0.28 + ny * bend - 7, 64, H * 0.72);
          c2x = clamp(w.x0 + dx * 0.68 + nx * bend * 0.72, 24, W - 24);
          c2y = clamp(w.y0 + dy * 0.68 + ny * bend * 0.5 - 5, 64, H * 0.72);
        }
        const pos = cubicPoint(w.x0, w.y0, c1x, c1y, c2x, c2y, tx, ty, eu);
        const ahead = cubicPoint(w.x0, w.y0, c1x, c1y, c2x, c2y, tx, ty, clamp01(eu + 0.05));
        b.wingPhase += dt * b.idleWingRate * (0.88 + 0.12 * Math.sin(sec * 0.7 + w.wobblePh));
        const ldx = tx - w.x0;
        const ldy = ty - w.y0;
        const llen = Math.hypot(ldx, ldy) || 1;
        const nx = -ldy / llen;
        const ny = ldx / llen;
        const env = Math.sin(Math.PI * u); // 两端归零，避免起落瞬间的位移/倾角跳变
        const sway = env * Math.sin(eu * Math.PI * 2 + w.wobblePh) * 1.8;
        const bob = env * Math.sin(b.wingPhase) * 1.4;
        const px = pos.x + nx * sway;
        const py = pos.y + ny * sway + bob;
        const bank = clamp((ahead.x - pos.x) / 4, -1, 1) * 0.10;
        const bankK = smooth(seg01(u, 0.02, 0.20)) * (1 - smooth(seg01(u, 0.78, 0.98)));
        const tilt = bank * bankK + env * Math.sin(b.wingPhase) * 0.018;
        b.lastIdleDx = px - b.x;
        b.lastIdleDy = py - b.y;
        b.lastIdleRot = tilt;
        if (b.btn) b.btn.style.transform = `translate3d(${b.lastIdleDx.toFixed(2)}px,${b.lastIdleDy.toFixed(2)}px,0)`;
        if (u >= 1) {
          b.wander = null;
          if (w.dest) b.perch = w.dest;
          b.nextWanderAt = now + 4200 + Math.random() * 4000;
          const ap = b.perch ? anchorStagePoint(b.perch) : null;
          if (ap) {
            const lift = b.perch && b.perch.lift != null ? b.perch.lift : 5;
            b.lastIdleDx = ap.x - b.x;
            b.lastIdleDy = ap.y - lift - b.y;
            if (b.btn) b.btn.style.transform = `translate3d(${b.lastIdleDx.toFixed(2)}px,${b.lastIdleDy.toFixed(2)}px,0)`;
          }
        }
      } else {
        // 停驻：贴着花/叶落点，随植株风摆微动；翅膀半拢轻呼吸；停 4.2–8.2s 再缓慢飞一小段
        const ap = b.perch ? anchorStagePoint(b.perch) : null;
        if (ap) {
          b.wingPhase += dt * b.idleWingRate;
          const lift = b.perch && b.perch.lift != null ? b.perch.lift : 5;
          const bob = Math.sin(sec * 1.15 + 1.3) * 0.55;
          b.lastIdleDx = ap.x - b.x;
          b.lastIdleDy = ap.y - lift + bob - b.y;
          const tiltIdle = Math.sin(sec * 0.62 + 0.4) * 0.022;
          b.lastIdleRot += (tiltIdle - b.lastIdleRot) * Math.min(1, dt * 3);
          if (b.btn) b.btn.style.transform = `translate3d(${b.lastIdleDx.toFixed(2)}px,${b.lastIdleDy.toFixed(2)}px,0)`;
          if (b.nextWanderAt > 0 && now >= b.nextWanderAt) bflyStartWander(b, now);
        } else if (now >= (b.repickAt || 0)) {
          // 换花种/重建 DOM 使落点失效：从当前位置慢慢飞到新落点，不瞬移
          b.repickAt = now + 350;
          b.wingPhase += dt * b.idleWingRate;
          const dest = bflyPickPerch(b);
          if (dest && anchorStagePoint(dest)) bflyStartFlightTo(b, now, dest);
        }
      }
    } else if (b.mode === 'fly' && b.fly) {
      const fly = b.fly;
      const elapsed = now - fly.startAt;
      const t = clamp01(elapsed / fly.dur);
      const crouch = t < 0.16 ? Math.sin(Math.PI * seg01(t, 0, 0.16)) : 0;
      // 渐进起飞蓄力：蓄力段扑翼加快，进入飞行后稳定高速
      b.wingPhase += dt * (TAU / (0.62 - 0.38 * smooth(seg01(t, 0, 0.2)))) * (1 + 0.75 * crouch);
      b.lastIdleDx = 0;
      b.lastIdleDy = 0;
      b.lastIdleRot = 0;
      if (t >= 1) {
        b.mode = 'gone';
        b.fly = null;
        if (b.btn) {
          b.btn.classList.remove('is-fly');
          b.btn.classList.add('is-gone');
        }
        flyDone(b);
      }
    }
  }

  function drawButterflyState(ctx, b, now) {
    if (!b || b.mode === 'gone') return;
    const unit = (b.w || 38) / 40;
    if (b.mode === 'idle') {
      if (!b.placed) return;
      drawButterflySprite(ctx, b.x, b.y, unit, b.wingPhase, {
        tilt: b.lastIdleRot || 0,
        scale: 1,
        alpha: 1,
        ox: b.lastIdleDx || 0,
        oy: b.lastIdleDy || 0,
        restful: b.restBlend == null ? 1 : b.restBlend,
      });
      return;
    }
    if (b.mode !== 'fly' || !b.fly) return;
    const fly = b.fly;
    const t = clamp01((now - fly.startAt) / fly.dur);
    const crouch = t < 0.16 ? Math.sin(Math.PI * seg01(t, 0, 0.16)) : 0;
    let px = fly.x0 - fly.dir * 3.2 * crouch;
    let py = fly.y0 + 4.2 * crouch;
    if (t > 0.1) {
      const u = seg01(t, 0.1, 1);
      const p = 1 - Math.pow(1 - u, 1.55); // 起飞快、后段缓的连续弧线
      const pos = cubicPoint(fly.x0, fly.y0, fly.c1x, fly.c1y, fly.c2x, fly.c2y, fly.x3, fly.y3, p);
      px = pos.x;
      py = pos.y + Math.sin(p * TAU * 1.25) * 3.0 * (1 - p);
    }
    const fade = 1 - smooth(seg01(t, 0.80, 1));
    const scale = 1 + 0.04 * crouch - 0.38 * smooth(seg01(t, 0.56, 1));
    const flyTilt = fly.dir * (0.38 * Math.sin(Math.PI * Math.min(1, t * 1.6)) + 0.10 * t);
    const tilt = lerp(fly.idleRot || 0, flyTilt, smooth(seg01(t, 0, 0.12)))
      + Math.sin(t * 18) * 3 * (Math.PI / 180) * (1 - t);
    drawButterflySprite(ctx, px, py, unit, b.wingPhase, { tilt, scale, alpha: fade });
  }

  function paintEggsStatic() {
    if (!eggsCanvas) return;
    const fit = fitCanvas(eggsCanvas);
    if (!fit) return;
    const { ctx, w, h, dpr } = fit;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    if (bfly && bfly.mode === 'idle') {
      bflyStaticSettle(bfly);
      if (bfly.placed) {
        const air = !!bfly.air;
        drawButterflySprite(
          ctx,
          bfly.x + (bfly.lastIdleDx || 0),
          bfly.y + (bfly.lastIdleDy || 0),
          (bfly.w || 38) / 40,
          air ? 0.55 : 0.85,
          { tilt: 0, scale: 1, alpha: 1, restful: air ? 0 : 1 }
        );
      }
    }
  }

  function tickEggs(now, dt, hidden) {
    if (!eggsCanvas) return;
    const fit = fitCanvas(eggsCanvas);
    if (!fit) return;
    const { ctx, w, h, dpr } = fit;

    // 状态推进（即使被花谱/赏花遮住也保持计时）
    if (bfly) updateButterfly(bfly, now, dt);
    if (!motion) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    if (hidden) return;
    if (bfly) drawButterflyState(ctx, bfly, now);
  }

  /* ---------- 寒雀：常驻 Canvas（待机 + 起飞共用同一渲染器，无重生） ---------- */
  const sparrowRt = {
    canvas: sparrowCanvas || null,
    ctx: null,
    dpr: 0,
    w: 0,
    h: 0,
    btn: null,
    anchorX: 0,
    anchorY: 0,
    unit: 1,
    mode: 'none', // none | idle | fly | gone
    idleStart: 0,
    entryStart: 0, // >0 表示正在播放入场（画外飞入，仍属 idle 模式）
    lastPose: null,
  };
  let sparrowFx = null;

  function fitSparrowCanvas() {
    const c = sparrowRt.canvas;
    if (!c || !c.parentElement) return null;
    const host = c.parentElement;
    const w = host.clientWidth;
    const h = host.clientHeight;
    if (w < 2 || h < 2) return null;
    const dpr = Math.min(DPR_MAX, window.devicePixelRatio || 1);
    const bw = Math.max(1, Math.round(w * dpr));
    const bh = Math.max(1, Math.round(h * dpr));
    if (c.width !== bw || c.height !== bh) { c.width = bw; c.height = bh; }
    const ctx = c.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    sparrowRt.dpr = dpr;
    sparrowRt.w = w;
    sparrowRt.h = h;
    sparrowRt.ctx = ctx;
    return ctx;
  }
  function sparrowClearFrame() {
    const c = sparrowRt.canvas;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.restore();
  }
  function sparrowDetach() {
    if (sparrowFx) {
      sparrowFx.finished = true;
      sparrowFx.paused = true;
    }
    sparrowFx = null;
    if (sparrowRt.btn) sparrowRt.btn.style.transform = '';
    sparrowRt.btn = null;
    sparrowRt.mode = 'none';
    sparrowRt.entryStart = 0;
    sparrowRt.lastPose = null;
    if (typeof window !== 'undefined' && window.__bloomSparrowFx) window.__bloomSparrowFx = null;
    sparrowClearFrame();
  }
  function sparrowSetup(egg) {
    if (!egg || !stageEl) { sparrowDetach(); return; }
    // 命中区位移只属于上一次入场；测量锚点前先清掉
    egg.style.transform = '';
    const sr = stageEl.getBoundingClientRect();
    const er = egg.getBoundingClientRect();
    if (sr.width < 2 || er.width < 2) { sparrowDetach(); return; }
    sparrowRt.btn = egg;
    sparrowRt.anchorX = er.left - sr.left + er.width / 2;
    sparrowRt.anchorY = er.top - sr.top + er.height / 2;
    sparrowRt.unit = er.width / 64;
    sparrowRt.mode = 'idle';
    const now = performance.now();
    sparrowRt.idleStart = now;
    // 仅动效开启时播放入场；降级 / reduced-motion 直接静态待机
    sparrowRt.entryStart = motion ? now : 0;
    sparrowRt.lastPose = null;
    sparrowFx = null;
    fitSparrowCanvas();
    if (!motion) sparrowDrawStaticNow();
  }
  function sparrowEntryPose(tRaw) {
    const t = clamp01(tRaw);
    const w = sparrowRt.w || (stageEl ? stageEl.clientWidth : 0) || 390;
    const sx0 = Math.max(96, w - sparrowRt.anchorX + 58);
    const sy0 = -Math.max(66, Math.min(120, sparrowRt.anchorY * 0.6 + 12));
    const p = 1 - Math.pow(1 - seg01(t, 0, SPARROW_ENTRY_TOUCHDOWN), 1.6);
    const delta = cubicPoint(
      sx0, sy0,
      sx0 * 0.72, sy0 * 1.05,
      sx0 * 0.34, sy0 * 0.46,
      0, 0, p
    );
    const flapT = seg01(t, 0.0, 0.72);
    const phase = (flapT * 8) % 1;
    const flapOn = sparrowSmooth(seg01(t, 0.0, 0.05));
    const brakeMix = sparrowSmooth(seg01(t, 0.70, 0.84));
    // 落枝（0.86）起两翼几何收拢：近翼 0.86–0.97，远翼提前 30ms 先贴身（落在身体后自然被遮住）；
    // 透明度只在几何收拢 ~86% 后短窗切换（0.945–0.978 ≈ 66ms），避免大翅膀原地淡出
    const closeMix = sparrowSmooth(seg01(t, 0.86, 0.97));
    const farCloseMix = sparrowSmooth(seg01(t, 0.845, 0.955));
    const swapMix = sparrowSmooth(seg01(t, 0.945, 0.978));
    const nearBase = sparrowWingPose(phase);
    const farBase = sparrowWingPose((phase + 0.94) % 1);
    const blendEntryWing = (wp, isFar) => {
      const close = isFar ? farCloseMix : closeMix;
      const brakeAngle = isFar ? SPARROW_ENTRY_BRAKE.farAngle : SPARROW_ENTRY_BRAKE.angle;
      const fold = isFar ? SPARROW_ENTRY_FOLD.far : SPARROW_ENTRY_FOLD.near;
      return {
        angle: sparrowLerp(sparrowLerp(wp.angle, brakeAngle, brakeMix), fold.angle, close),
        span: sparrowLerp(sparrowLerp(wp.span, SPARROW_ENTRY_BRAKE.span, brakeMix), fold.span, close),
        chord: sparrowLerp(sparrowLerp(wp.chord, SPARROW_ENTRY_BRAKE.chord, brakeMix), fold.chord, close),
        down: wp.down * (1 - brakeMix),
        ox: fold.ox * close,
        oy: fold.oy * close,
      };
    };
    const nearWing = blendEntryWing(nearBase, false);
    const farWing = blendEntryWing(farBase, true);
    const bob = -1.8 * Math.sin(2 * Math.PI * phase) * flapOn * (1 - brakeMix);
    const settleT = seg01(t, SPARROW_ENTRY_TOUCHDOWN, 1);
    const settleOn = t >= SPARROW_ENTRY_TOUCHDOWN;
    const settleSquash = settleOn ? Math.sin(Math.PI * settleT) : 0;
    const settleDy = settleOn ? sparrowSampleKeys(SPARROW_ENTRY_SETTLE_DY_KEYS, settleT) : 0;
    const settlePitch = settleOn ? sparrowSampleKeys(SPARROW_ENTRY_SETTLE_PITCH_KEYS, settleT) : 0;
    const pitch = sparrowSampleKeys(SPARROW_ENTRY_PITCH_KEYS, t)
      + 1.2 * Math.sin(2 * Math.PI * phase + 0.6) * flapOn * (1 - brakeMix)
      + settlePitch;
    const flareLift = -3.2 * Math.sin(Math.PI * seg01(t, 0.70, SPARROW_ENTRY_TOUCHDOWN));
    const depth = sparrowLerp(0.93, 1, sparrowSmooth(p));
    const tailFlap = (6 + 10 * Math.sin(2 * Math.PI * phase - 0.9)) * flapOn * (1 - brakeMix);
    const tailBrake = 7 * Math.sin(Math.PI * seg01(t, 0.70, 0.90));
    const tailSettle = settleOn ? -3.5 * Math.sin(Math.PI * settleT) : 0;
    return {
      t, phase, progress: p,
      dx: delta.x,
      dy: delta.y + bob + flareLift + settleDy,
      pitch, sx: depth * (1 + 0.02 * settleSquash), sy: depth * (1 - 0.055 * settleSquash),
      opacity: 1,
      nearWing, farWing,
      wingAlpha: flapOn * (1 - swapMix),
      foldAlpha: Math.max(1 - sparrowSmooth(seg01(t, 0, 0.03)), swapMix),
      tuck: 1 - sparrowSmooth(seg01(t, 0.70, SPARROW_ENTRY_TOUCHDOWN)),
      snowPuff: 0.4 * settleSquash,
      snowAlpha: 1,
      tailAngle: tailFlap + tailBrake + tailSettle,
      glideMix: 0,
      idleRot: 0,
      blink: 1,
    };
  }
  function sparrowIdlePose(now, staticMode) {
    if (staticMode) {
      return {
        dx: 0, dy: 0, pitch: 0, sx: 1, sy: 1, opacity: 1,
        idleRot: 0, tailAngle: 0, blink: 1, snowAlpha: 1, tuck: 0, snowPuff: 0,
        wingAlpha: 0, foldAlpha: 1, nearWing: null, farWing: null, glideMix: 0,
      };
    }
    if (sparrowRt.entryStart > 0) {
      const et = (now - sparrowRt.entryStart) / SPARROW_ENTRY_MS;
      if (et < 1) return sparrowEntryPose(Math.max(0, et));
      sparrowRt.idleStart = sparrowRt.entryStart + SPARROW_ENTRY_MS;
      sparrowRt.entryStart = 0;
    }
    const elapsed = Math.max(0, now - sparrowRt.idleStart);
    const sec = elapsed / 1000;
    return {
      dx: 0, dy: 0, pitch: 0, sx: 1, sy: 1, opacity: 1,
      idleRot: sparrowKeyAt(SPARROW_IDLE_ROT_KEYS, sec / 4.4),
      tailAngle: sparrowKeyAt(SPARROW_IDLE_TAIL_KEYS, sec / 3.4),
      blink: sparrowKeyAt(SPARROW_BLINK_KEYS, sec / 5.2),
      snowAlpha: 1,
      tuck: 0,
      snowPuff: 0,
      wingAlpha: 0,
      foldAlpha: 1,
      nearWing: null,
      farWing: null,
      glideMix: 0,
    };
  }
  function drawSparrowFrame(pose) {
    const ctx = sparrowRt.ctx;
    if (!ctx) return;
    ctx.setTransform(sparrowRt.dpr, 0, 0, sparrowRt.dpr, 0, 0);
    ctx.clearRect(0, 0, sparrowRt.w, sparrowRt.h);
    if (sparrowRt.mode === 'none' || sparrowRt.mode === 'gone') return;
    if (!pose || pose.opacity <= 0.001) return;
    sparrowRt.lastPose = pose;
    ctx.save();
    ctx.globalAlpha = pose.opacity;
    ctx.translate(sparrowRt.anchorX + pose.dx, sparrowRt.anchorY + pose.dy);
    ctx.rotate(pose.pitch * SPARROW_DEG);
    ctx.scale(pose.sx * sparrowRt.unit, pose.sy * sparrowRt.unit);
    ctx.translate(-32, -29);
    if (pose.idleRot) {
      // 待机围绕脚爪支点 (32, 53.4) 轻晃，脚不离枝
      ctx.translate(32, 53.4);
      ctx.rotate(pose.idleRot * SPARROW_DEG);
      ctx.translate(-32, -53.4);
    }
    drawSparrowParts(ctx, pose);
    ctx.restore();
  }
  function sparrowIdleFramePose(p) {
    const zeroWing = { angle: 0, span: 0, chord: 0, down: 0, ox: 0, oy: 0 };
    const q = p || {};
    return {
      dx: q.dx || 0,
      dy: q.dy || 0,
      pitch: q.pitch || 0,
      sx: q.sx == null ? 1 : q.sx,
      sy: q.sy == null ? 1 : q.sy,
      opacity: q.opacity == null ? 1 : q.opacity,
      idleRot: q.idleRot || 0,
      tailAngle: q.tailAngle || 0,
      glideMix: q.glideMix || 0,
      wingAlpha: q.wingAlpha || 0,
      foldAlpha: q.foldAlpha == null ? 1 : q.foldAlpha,
      tuck: q.tuck || 0,
      snowPuff: q.snowPuff || 0,
      snowAlpha: q.snowAlpha == null ? 1 : q.snowAlpha,
      blink: q.blink == null ? 1 : q.blink,
      nearWing: q.nearWing || zeroWing,
      farWing: q.farWing || zeroWing,
    };
  }
  function sparrowCapturePose(src) {
    const p = src || {};
    return {
      dx: p.dx || 0,
      dy: p.dy || 0,
      pitch: p.pitch || 0,
      sx: p.sx == null ? 1 : p.sx,
      sy: p.sy == null ? 1 : p.sy,
      opacity: p.opacity == null ? 1 : p.opacity,
      idleRot: p.idleRot || 0,
      tailAngle: p.tailAngle || 0,
      wingAlpha: p.wingAlpha || 0,
      foldAlpha: p.foldAlpha == null ? 1 : p.foldAlpha,
      tuck: p.tuck || 0,
      snowPuff: p.snowPuff || 0,
      snowAlpha: p.snowAlpha == null ? 1 : p.snowAlpha,
      nearWing: p.nearWing ? { ...p.nearWing } : { angle: 0, span: 0, chord: 0, down: 0, ox: 0, oy: 0 },
      farWing: p.farWing ? { ...p.farWing } : { angle: 0, span: 0, chord: 0, down: 0, ox: 0, oy: 0 },
    };
  }
  function sparrowBlendWing(a, b, u) {
    const A = a || { angle: 0, span: 0, chord: 0, down: 0, ox: 0, oy: 0 };
    const B = b || { angle: 0, span: 0, chord: 0, down: 0, ox: 0, oy: 0 };
    return {
      angle: sparrowLerp(A.angle, B.angle, u),
      span: sparrowLerp(A.span, B.span, u),
      chord: sparrowLerp(A.chord, B.chord, u),
      down: sparrowLerp(A.down, B.down, u),
      ox: sparrowLerp(A.ox || 0, B.ox || 0, u),
      oy: sparrowLerp(A.oy || 0, B.oy || 0, u),
    };
  }
  // 入场期间透明命中区跟随 Canvas 姿态平移：飞行中的寒雀点得到（否则只有枝头原位可点）；
  // 入场结束 / 起飞前清回原枝位锚点（sparrowLeave 以原枝位为锚点 + fromPose 位移混合）
  function syncSparrowHit(pose) {
    const btn = sparrowRt.btn;
    if (!btn) return;
    const dx = pose && pose.dx ? pose.dx : 0;
    const dy = pose && pose.dy ? pose.dy : 0;
    if (Math.abs(dx) > 0.05 || Math.abs(dy) > 0.05) {
      btn.style.transform = `translate(${dx.toFixed(2)}px, ${dy.toFixed(2)}px)`;
    } else if (btn.style.transform) {
      btn.style.transform = '';
    }
  }
  function sparrowDrawIdle(now, staticMode) {
    if (!fitSparrowCanvas()) return;
    if (sparrowRt.mode !== 'idle' || !sparrowRt.btn) { sparrowClearFrame(); return; }
    const pose = sparrowIdleFramePose(sparrowIdlePose(now, staticMode));
    syncSparrowHit(pose);
    drawSparrowFrame(pose);
  }
  function sparrowDrawStaticNow() {
    if (!sparrowRt.btn) return;
    if (!fitSparrowCanvas()) return;
    if (sparrowRt.mode === 'gone' || sparrowRt.mode === 'none') { sparrowClearFrame(); return; }
    if (sparrowRt.mode === 'idle') sparrowDrawIdle(performance.now(), true);
    else if (sparrowRt.mode === 'fly') sparrowClearFrame();
  }
  function sparrowApplyPose(fx, tRaw) {
    const t = clamp01(tRaw);
    const pose = sparrowPoseAt(t);
    // 起飞首段：位置/俯仰/缩放/展翼/尾羽/身体轻晃从起飞瞬间姿态（待机或入场任意一帧）平滑混入飞行姿态，
    // 入场中点击也能从当前姿态无缝转飞走，不瞬移、不跳翼
    const blend = sparrowSmooth(seg01(t, 0, 0.16));
    const wingBlend = sparrowSmooth(seg01(t, 0, 0.10));
    const from = fx.fromPose || sparrowCapturePose(null);
    const out = {
      ...pose,
      dx: sparrowLerp(from.dx, pose.dx, blend),
      dy: sparrowLerp(from.dy, pose.dy, blend),
      pitch: sparrowLerp(from.pitch, pose.pitch, blend),
      sx: sparrowLerp(from.sx, pose.sx, blend),
      sy: sparrowLerp(from.sy, pose.sy, blend),
      opacity: pose.opacity,
      idleRot: from.idleRot * (1 - blend),
      tailAngle: sparrowLerp(from.tailAngle, pose.tailAngle, wingBlend),
      nearWing: sparrowBlendWing(from.nearWing, pose.nearWing, wingBlend),
      farWing: sparrowBlendWing(from.farWing, pose.farWing, wingBlend),
      wingAlpha: Math.max(sparrowLerp(from.wingAlpha, pose.wingAlpha, wingBlend), pose.wingAlpha),
      foldAlpha: Math.min(sparrowLerp(from.foldAlpha, pose.foldAlpha, wingBlend), pose.foldAlpha),
      tuck: sparrowLerp(from.tuck, pose.tuck, wingBlend),
      snowPuff: sparrowLerp(from.snowPuff, pose.snowPuff, wingBlend),
      snowAlpha: sparrowLerp(from.snowAlpha, pose.snowAlpha, wingBlend),
      blink: 1,
    };
    fx.lastT = t;
    fx.lastPose = out;
    return out;
  }
  function drawSparrowFx(fx, tRaw) {
    const t = clamp01(tRaw);
    if (fx !== sparrowFx || !fitSparrowCanvas()) return;
    // 同步飞行对象尺寸（窗口 / DPR 变化时跟随）
    fx.ctx = sparrowRt.ctx;
    fx.dpr = sparrowRt.dpr;
    fx.w = sparrowRt.w;
    fx.h = sparrowRt.h;
    fx.centerX = sparrowRt.anchorX;
    fx.centerY = sparrowRt.anchorY;
    fx.unit = sparrowRt.unit;
    const pose = sparrowApplyPose(fx, t);
    if (t >= 1) { sparrowClearFrame(); return; }
    drawSparrowFrame(pose);
  }
  function finishSparrowFx(fx) {
    if (!fx || fx.finished) return;
    fx.finished = true;
    sparrowClearFrame();
    sparrowRt.mode = 'gone';
    if (sparrowFx === fx) sparrowFx = null;
    if (typeof window !== 'undefined' && window.__bloomSparrowFx === fx) window.__bloomSparrowFx = null;
    if (typeof fx.onDone === 'function') fx.onDone();
  }
  function sparrowStopFx() {
    const fx = sparrowFx;
    if (fx) {
      fx.finished = true;
      fx.paused = true;
      sparrowFx = null;
      if (typeof window !== 'undefined' && window.__bloomSparrowFx === fx) window.__bloomSparrowFx = null;
    }
    if (sparrowRt.mode === 'fly') {
      sparrowRt.mode = (sparrowRt.btn && !sparrowRt.btn.classList.contains('is-gone')) ? 'idle' : 'gone';
      if (sparrowRt.mode === 'idle') sparrowRt.idleStart = performance.now();
    }
  }
  /** 访客出现：绑定寒雀按钮并开始常驻待机渲染 */
  function sparrowAppear(egg) {
    sparrowStopFx();
    sparrowSetup(egg);
  }
  /** 访客放走：启动统一 Canvas 起飞；onDone 恰好调用一次 */
  function sparrowLeave(egg, onDone) {
    if (!stageEl || !egg || !sparrowRt.canvas) {
      if (typeof onDone === 'function') onDone();
      return false;
    }
    const now = performance.now();
    // 起飞基线取点击前最后绘制的一帧（含入场中的位移/俯仰/展翼）；无帧时回退到当前待机/入场姿态
    const before = sparrowRt.mode === 'idle'
      ? (sparrowRt.lastPose || sparrowIdleFramePose(sparrowIdlePose(now, false)))
      : null;
    const fromPose = sparrowCapturePose(before);
    sparrowStopFx();
    // 入场中命中区带着平移：起飞锚点必须回到原枝位，由 fromPose 的 dx/dy 在首帧无缝接续
    if (egg) egg.style.transform = '';
    if (sparrowRt.btn && sparrowRt.btn !== egg) sparrowRt.btn.style.transform = '';
    if (sparrowRt.btn !== egg) sparrowSetup(egg);
    const sr = stageEl.getBoundingClientRect();
    const er = egg.getBoundingClientRect();
    if (er.width < 2) {
      if (typeof onDone === 'function') onDone();
      return false;
    }
    const centerX = er.left - sr.left + er.width / 2;
    const centerY = er.top - sr.top + er.height / 2;
    const unit = er.width / 64;
    sparrowRt.anchorX = centerX;
    sparrowRt.anchorY = centerY;
    sparrowRt.unit = unit;
    sparrowRt.entryStart = 0;
    const fx = {
      canvas: sparrowRt.canvas,
      ctx: sparrowRt.ctx,
      dpr: sparrowRt.dpr,
      w: sparrowRt.w,
      h: sparrowRt.h,
      centerX,
      centerY,
      unit,
      paused: false,
      startAt: now,
      elapsed: 0,
      finished: false,
      onDone,
      duration: SPARROW_FLY_MS,
      fromPose,
      lastT: 0,
      lastPose: null,
    };
    sparrowRt.mode = 'fly';
    sparrowFx = fx;
    fx.pause = (tNorm) => {
      if (fx.finished) return;
      fx.paused = true;
      const t = tNorm == null ? clamp01((performance.now() - fx.startAt) / fx.duration) : clamp01(tNorm);
      fx.elapsed = t * fx.duration;
      drawSparrowFx(fx, t);
    };
    fx.seek = (tNorm) => {
      if (fx.finished) return;
      const t = clamp01(tNorm);
      if (fx.paused) {
        fx.elapsed = t * fx.duration;
        drawSparrowFx(fx, t);
      } else {
        fx.startAt = performance.now() - t * fx.duration;
        fx.elapsed = t * fx.duration;
        drawSparrowFx(fx, t);
      }
    };
    fx.resume = () => {
      if (fx.finished) return;
      fx.paused = false;
      fx.startAt = performance.now() - fx.elapsed;
    };
    fx.sample = (tNorm) => {
      const pose = sparrowPoseAt(clamp01(tNorm));
      return {
        t: pose.t, dx: pose.dx, dy: pose.dy, pitch: pose.pitch, sx: pose.sx, sy: pose.sy,
        opacity: pose.opacity, progress: pose.progress, glideMix: pose.glideMix,
      };
    };
    if (typeof window !== 'undefined') window.__bloomSparrowFx = fx;
    drawSparrowFx(fx, 0);
    return true;
  }
  function sparrowTick(now) {
    if (!sparrowRt.canvas || !sparrowRt.btn) return;
    if (!sparrowRt.btn.isConnected) { sparrowDetach(); return; }
    if (!fitSparrowCanvas()) return;
    if (sparrowRt.mode === 'gone') {
      sparrowClearFrame();
      return;
    }
    if (sparrowRt.mode === 'idle') {
      sparrowDrawIdle(now, false);
      return;
    }
    if (sparrowRt.mode === 'fly' && sparrowFx) {
      const fx = sparrowFx;
      if (fx.paused) return;
      const raw = (now - fx.startAt) / fx.duration;
      const t = clamp01(raw);
      fx.elapsed = t * fx.duration;
      drawSparrowFx(fx, t);
      if (raw >= 1) finishSparrowFx(fx);
    }
  }

  /* ---------- 萤火虫（DOM + CSS 原版光点）：共享时钟连续正弦漂移 ---------- */
  const fireflies = [];
  /** 真访客萤火虫入场几何：以花头中心为圆心，从花另一侧（关于花心对称点）绕半圈到花头附近落点 */
  function fireflyOrbitOf(btn) {
    if (!stageEl || !btn) return null;
    const sr = stageEl.getBoundingClientRect();
    const er = btn.getBoundingClientRect();
    if (sr.width < 2 || sr.height < 2 || er.width < 2 || er.height < 2) return null;
    const flower = stageEl.querySelector('#bl-flower');
    const fr = flower ? flower.getBoundingClientRect() : null;
    let cx = sr.width * 0.5;
    let cy = sr.height * 0.42;
    if (fr && fr.width > 2 && fr.height > 2) {
      cx = fr.left + fr.width / 2 - sr.left;
      cy = fr.top + fr.height / 2 - sr.top;
    }
    const ax = er.left - sr.left + er.width / 2;
    const ay = er.top - sr.top + er.height / 2;
    let vx = ax - cx;
    let vy = ay - cy;
    if (Math.hypot(vx, vy) < 14) { vx = 16; vy = -11; }
    return { vx, vy };
  }
  function fireflyApplyDrift(f, now) {
    if (!f || !f.btn || !f.btn.isConnected) return;
    if (f.burst || f.btn.classList.contains('is-burst') || f.btn.classList.contains('is-gone')) return;
    const elapsed = Math.max(0, now - (f.startAt || 0)) / 1000;
    if (f.entryDur > 0 && elapsed < f.entryDur) {
      // 访客入场一拍：从花旁飘出 → 绕花半圈（1.2–1.6s）→ 停在花头附近
      const u = clamp01(elapsed / f.entryDur);
      const phi = Math.PI * (1 - sparrowSmooth(u));
      const vx = f.entry ? f.entry.vx : 0;
      const vy = f.entry ? f.entry.vy : 0;
      const rx = vx * Math.cos(phi) - vy * Math.sin(phi);
      const ry = vx * Math.sin(phi) + vy * Math.cos(phi);
      const ex = rx - vx;
      const ey = ry - vy;
      f.dx = ex;
      f.dy = ey;
      f.btn.style.transform = `translate3d(${ex.toFixed(2)}px,${ey.toFixed(2)}px,0)`;
      return;
    }
    const driftEnv = f.entryDur > 0 ? sparrowSmooth(clamp01((elapsed - f.entryDur) / 0.6)) : 1;
    const sec = now / 1000;
    const t = sec * f.speed + f.phase;
    const dx = (Math.sin(t * 0.62) * f.ax + Math.sin(t * 1.13 + 1.7) * f.ax * 0.26) * driftEnv;
    const dy = (Math.cos(t * 0.51) * f.ay + Math.sin(t * 0.93 + 0.9) * f.ay * 0.30) * driftEnv;
    f.dx = dx;
    f.dy = dy;
    f.btn.style.transform = `translate3d(${dx.toFixed(2)}px,${dy.toFixed(2)}px,0)`;
  }
  function fireflyTick(now) {
    if (!motion) return;
    for (const f of fireflies) fireflyApplyDrift(f, now);
  }
  /**
   * 注册一只萤火虫光点（氛围或真访客）。
   * spot = { wx, wy, dur, delay }；idx 为落点池序号（相位错开）；真访客另带 entryDur（绕花半圈入场）。
   */
  function fireflyAdd(btn, spot, idx, role = 'visitor') {
    if (!btn || !spot) return null;
    const f = {
      btn,
      role,
      ax: Math.abs(spot.wx || 0) * 0.72,
      ay: Math.abs(spot.wy || 0) * 0.72,
      speed: 9 / (spot.dur || 9),
      phase: (-(spot.delay || 0)) * 0.55 + (idx || 0) * 1.31,
      dx: 0,
      dy: 0,
      burst: false,
      startAt: performance.now(),
      entryDur: 0,
      entry: null,
    };
    if (role === 'visitor' && motion) {
      const orbit = fireflyOrbitOf(btn);
      const dur = Number(spot.entryDur);
      if (orbit) {
        f.entry = orbit;
        f.entryDur = Number.isFinite(dur) ? clamp(dur, 1.2, 1.6) : 1.4;
      }
    }
    fireflies.push(f);
    if (motion) fireflyApplyDrift(f, performance.now());
    return f;
  }
  function fireflyRemove(btn) {
    for (let i = fireflies.length - 1; i >= 0; i -= 1) {
      if (fireflies[i].btn === btn) {
        fireflies.splice(i, 1);
      }
    }
  }
  function fireflyClearAmbient() {
    for (let i = fireflies.length - 1; i >= 0; i -= 1) {
      if (fireflies[i].role === 'ambient') fireflies.splice(i, 1);
    }
  }
  /** 点击起爆：从当前漂移偏移处亮起（不瞬移回基点）；返回当前偏移 */
  function fireflyBurst(btn) {
    const f = fireflies.find((x) => x.btn === btn);
    const dx = f ? f.dx : 0;
    const dy = f ? f.dy : 0;
    if (f) f.burst = true;
    if (btn) {
      btn.style.setProperty('--fx-x', `${dx.toFixed(2)}px`);
      btn.style.setProperty('--fx-y', `${dy.toFixed(2)}px`);
      btn.style.transform = '';
    }
    return { dx, dy };
  }
  /** 关动效：进行中的起爆直接进入消失态，清空位移与起爆变量 */
  function fireflySettleStatic() {
    for (const f of fireflies) {
      const btn = f.btn;
      if (!btn) continue;
      if (btn.classList.contains('is-burst')) {
        btn.classList.remove('is-burst');
        btn.classList.add('is-gone');
      }
      btn.style.transform = '';
      btn.style.removeProperty('--fx-x');
      btn.style.removeProperty('--fx-y');
      f.dx = 0;
      f.dy = 0;
      f.burst = true;
    }
  }

  /* ---------- 花房特效池（喂水 / 施肥 / 花头 glow / 种子袋开袋） ---------- */
  let fxItems = [];
  const fxLog = [];
  let lastFeed = null;
  let lastSeedbag = null;
  function logFx(kind) {
    fxLog.push(kind);
    if (fxLog.length > 120) fxLog.splice(0, fxLog.length - 120);
  }
  function resetFxLog() {
    fxLog.length = 0;
  }
  /** 把 FX 池条目整理成可跨帧读取的纯数据（E2E 断言用；不含 t0，避免时序抖动） */
  function publicFxItem(it) {
    const o = {
      kind: it.kind,
      x: +Number(it.x || 0).toFixed(1),
      y: +Number(it.y || 0).toFixed(1),
      delay: Math.round(it.delay || 0),
      dur: Math.round(it.dur || 0),
    };
    if (it.w != null) o.w = it.w;
    if (it.size != null) o.size = it.size;
    if (it.rx != null) o.rx = it.rx;
    if (it.ry != null) o.ry = it.ry;
    if (it.dx != null) o.dx = it.dx;
    if (it.dy != null) o.dy = it.dy;
    if (it.srcX != null) o.srcX = it.srcX;
    if (it.srcY != null) o.srcY = it.srcY;
    if (it.mx != null) o.mx = it.mx;
    if (it.my != null) o.my = it.my;
    return o;
  }

  function clearFx() {
    fxItems = [];
    if (fxCanvas) clearCanvas(fxCanvas);
  }

  function playFeed(kind, grew, anchors) {
    if (!anchors || !motion) return;
    const now = performance.now();
    const startLen = fxItems.length;
    const soil = anchors.soil;
    const head = anchors.head;
    if (kind === 'water') {
      fxItems.push({ kind: 'drop', x: soil.x, y: soil.y, t0: now, dur: 620 });
      fxItems.push({ kind: 'splash', x: soil.x, y: soil.y + 2, t0: now, delay: 350, dur: 520 });
      fxItems.push({ kind: 'ripple', x: soil.x, y: soil.y + 2, t0: now, delay: 350, dur: 760, rx: 23, ry: 7, color: 'rgba(156,203,232,0.85)', lw: 1.5 });
      logFx('drop'); logFx('splash'); logFx('ripple');
    } else {
      // 金色主粒
      fxItems.push({ kind: 'goldmain', x: soil.x, y: soil.y - 1, t0: now, dur: 760 });
      logFx('goldmain');
      // 6 颗小粒沿弧线吸附土堆
      const GRAINS = [
        { dx: -27, dy: -106, w: 6.4, delay: 70, dur: 800, arc: -6 },
        { dx: 24, dy: -99, w: 5.4, delay: 140, dur: 830, arc: 7 },
        { dx: -14, dy: -118, w: 7.2, delay: 190, dur: 790, arc: 5 },
        { dx: 15, dy: -111, w: 5.8, delay: 100, dur: 820, arc: -5 },
        { dx: -32, dy: -90, w: 6.0, delay: 50, dur: 840, arc: 8 },
        { dx: 31, dy: -87, w: 5.2, delay: 200, dur: 800, arc: 6 },
      ];
      for (const gr of GRAINS) {
        fxItems.push({
          kind: 'grain', x: soil.x, y: soil.y - 1, t0: now,
          delay: gr.delay, dur: gr.dur,
          srcX: gr.dx, srcY: gr.dy, mx: gr.dx * 0.42 + gr.arc, my: gr.dy * 0.40, w: gr.w,
        });
        logFx('grain');
      }
      // 触土金色光环
      fxItems.push({ kind: 'goldring', x: soil.x, y: soil.y + 2, t0: now, delay: 420, dur: 680, rx: 32, ry: 9 });
      fxItems.push({ kind: 'goldring', x: soil.x + 1, y: soil.y + 3, t0: now, delay: 520, dur: 560, rx: 19, ry: 5.5 });
      logFx('goldring'); logFx('goldring');
      // 少量星点
      const SPARKS = [
        { dx: -22, dy: -26, w: 7.0, delay: 420, dur: 720 },
        { dx: -11, dy: -34, w: 5.6, delay: 460, dur: 700 },
        { dx: 2, dy: -31, w: 7.8, delay: 440, dur: 760 },
        { dx: 13, dy: -33, w: 5.4, delay: 500, dur: 680 },
        { dx: 22, dy: -24, w: 6.4, delay: 470, dur: 720 },
        { dx: -4, dy: -40, w: 5.2, delay: 520, dur: 700 },
      ];
      SPARKS.forEach((s, i) => {
        fxItems.push({
          kind: 'spark', x: soil.x + (i % 2 ? 3 : -3), y: soil.y - 3, t0: now,
          delay: s.delay, dur: s.dur, dx: s.dx, dy: s.dy, w: s.w,
        });
        logFx('spark');
      });
    }
    if (grew) {
      fxItems.push({ kind: 'glow', x: head.x, y: head.y, t0: now, delay: 80, dur: 840, size: 170 });
      logFx('glow');
    }
    lastFeed = {
      kind,
      grew: !!grew,
      anchors: {
        soil: { x: +Number(soil.x || 0).toFixed(1), y: +Number(soil.y || 0).toFixed(1) },
        head: head ? { x: +Number(head.x || 0).toFixed(1), y: +Number(head.y || 0).toFixed(1) } : null,
      },
      items: fxItems.slice(startLen).map(publicFxItem),
    };
  }

  function playGlow(head, size = 200, delayMs = 80) {
    if (!head || !motion) return;
    fxItems.push({ kind: 'glow', x: head.x, y: head.y, t0: performance.now(), delay: delayMs, dur: 840, size: size || 200 });
    logFx('glow');
  }

  /**
   * 种子袋开袋光效：袋口暖光 + 3 星点，随后土面涟漪 + 3 土屑。
   * anchors = { soil, head, mouth? }（舞台内坐标）；opts.landDelayMs 可把土面涟漪/土屑推迟到种子落地时刻
   * （生产种子袋流程 open 200ms + fall 400ms → 传 600；原型单调用默认 360）。
   */
  function playSeedBagOpen(anchors, opts) {
    if (!anchors || !motion) return;
    const now = performance.now();
    const startLen = fxItems.length;
    const soil = anchors.soil;
    const mouth = anchors.mouth || { x: soil.x, y: soil.y - 82 };
    const landDelay = opts && Number.isFinite(opts.landDelayMs) ? Math.max(0, opts.landDelayMs) : 360;
    fxItems.push({ kind: 'bagglow', x: mouth.x, y: mouth.y, t0: now, dur: 700, size: 96 });
    logFx('bagglow');
    const SPARKS = [
      { dx: -16, dy: -26, delay: 20, dur: 620 },
      { dx: 4, dy: -34, delay: 60, dur: 680 },
      { dx: 18, dy: -22, delay: 100, dur: 600 },
    ];
    for (const s of SPARKS) {
      fxItems.push({
        kind: 'bagspark', x: mouth.x + s.dx * 0.25, y: mouth.y - 3, t0: now,
        delay: s.delay, dur: s.dur, dx: s.dx, dy: s.dy, w: 7,
      });
      logFx('bagspark');
    }
    fxItems.push({ kind: 'soilripple', x: soil.x, y: soil.y + 1, t0: now, delay: landDelay, dur: 640, rx: 21, ry: 6 });
    logFx('soilripple');
    const CRUMBS = [
      { dx: -15, dy: -13, delay: landDelay, dur: 560 },
      { dx: 12, dy: -16, delay: landDelay + 30, dur: 580 },
      { dx: 2, dy: -11, delay: landDelay + 50, dur: 540 },
    ];
    for (const c of CRUMBS) {
      fxItems.push({
        kind: 'soilcrumb', x: soil.x + c.dx * 0.15, y: soil.y - 1, t0: now,
        delay: c.delay, dur: c.dur, dx: c.dx, dy: c.dy, w: 5,
      });
      logFx('soilcrumb');
    }
    lastSeedbag = {
      anchors: {
        soil: { x: +Number(soil.x || 0).toFixed(1), y: +Number(soil.y || 0).toFixed(1) },
        mouth: { x: +Number(mouth.x || 0).toFixed(1), y: +Number(mouth.y || 0).toFixed(1) },
      },
      landDelayMs: landDelay,
      items: fxItems.slice(startLen).map(publicFxItem),
    };
  }

  function tickFx(now, hidden) {
    if (!fxCanvas) return;
    for (let i = fxItems.length - 1; i >= 0; i--) {
      const it = fxItems[i];
      if (now - it.t0 - (it.delay || 0) > it.dur + 40) fxItems.splice(i, 1);
    }
    if (!motion) { clearCanvas(fxCanvas); return; }
    const fit = fitCanvas(fxCanvas);
    if (!fit) return;
    const { ctx, w, h, dpr } = fit;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    if (hidden) return;
    for (const it of fxItems) {
      const elapsed = now - it.t0 - (it.delay || 0);
      if (elapsed < 0) continue;
      const u = clamp01(elapsed / it.dur);
      switch (it.kind) {
        case 'drop': drawWaterDrop(ctx, it, u); break;
        case 'splash': drawWaterSplash(ctx, it, u, elapsed); break;
        case 'ripple': drawRipple(ctx, it, u); break;
        case 'goldmain': drawGoldMain(ctx, it, u); break;
        case 'grain': drawGoldGrain(ctx, it, u); break;
        case 'goldring': drawGoldRing(ctx, it, u); break;
        case 'spark': drawGoldSpark(ctx, it, u); break;
        case 'glow': drawGlow(ctx, it, u); break;
        case 'bagglow': drawBagGlow(ctx, it, u); break;
        case 'bagspark': drawBagSpark(ctx, it, u); break;
        case 'soilripple': drawSoilRipple(ctx, it, u); break;
        case 'soilcrumb': drawSoilCrumb(ctx, it, u, elapsed); break;
        default: break;
      }
    }
  }

  /* ---------- 动效开关 / 主循环 / 清理 ---------- */
  function setMotion(on) {
    motion = !!on;
    if (!motion) {
      // 关动效：立即清空环境粒子与 FX 池，只画静态终态
      clearCanvas(particlesCanvas);
      clearFx();
      if (bfly) {
        if (bfly.mode === 'fly') {
          bfly.mode = 'gone';
          bfly.fly = null;
          bfly.wander = null;
          bfly.air = null;
          bfly.entry = null;
          bfly.lastIdleDx = 0;
          bfly.lastIdleDy = 0;
          bfly.lastIdleRot = 0;
          if (bfly.btn) {
            bfly.btn.classList.remove('is-fly');
            bfly.btn.classList.add('is-gone');
            bfly.btn.style.transform = '';
          }
          if (bfly.onFlyDone) flyDone(bfly);
        } else if (bfly.mode === 'idle') {
          bfly.wander = null;
          bfly.entry = null;
          bfly.lastIdleRot = 0;
          bfly.idleWingRate = REST_WING_RATE;
          bfly.restBlend = 1;
          // 关动效时仍停在花/叶落点（或空中悬停点），按钮命中区跟随，不弹回顶部原点
          if (!bflyStaticSettle(bfly)) {
            bfly.lastIdleDx = 0;
            bfly.lastIdleDy = 0;
            if (bfly.btn) bfly.btn.style.transform = '';
          }
        }
      }
      paintEggsStatic();
      fireflySettleStatic();
      if (sparrowRt.btn && sparrowRt.mode !== 'none') {
        if (sparrowFx || sparrowRt.mode === 'gone' || sparrowRt.btn.classList.contains('is-gone')) {
          sparrowStopFx();
          sparrowRt.mode = 'gone';
          sparrowClearFrame();
        } else if (sparrowRt.mode === 'idle') {
          // 关动效：取消进行中的入场，直接落到静态待机帧
          sparrowRt.entryStart = 0;
          sparrowDrawStaticNow();
        }
      }
    } else {
      // 开启动效：静态帧平滑接回动画
      fireflies.forEach((f) => { if (!f.burst) f.burst = false; });
      if (bfly && bfly.mode === 'gone') {
        // 不放回坏状态：玩法层不会再触发已放走的访客
        bfly = null;
      }
    }
  }

  function tick(now, dt, opts = {}) {
    if (!motion) return;
    const hidden = !!opts.hidden;
    tickEnv(now, dt, hidden);
    tickEggs(now, dt, hidden);
    sparrowTick(now);
    fireflyTick(now);
    tickFx(now, hidden);
  }

  /** 关房 / 切舞台：清空全部运行时状态与画布（不含玩法 DOM，由 bloom.js 清理） */
  function resetAll() {
    // 先清理挂起回调（避免迟到 finish 误操作）
    if (bfly && bfly.onFlyDone) {
      const cb = bfly.onFlyDone;
      bfly.onFlyDone = null;
      try { cb(); } catch (_e) { /* ignore */ }
    }
    bfly = null;
    if (eggsCanvas) clearCanvas(eggsCanvas);
    sparrowDetach();
    fireflies.length = 0;
    clearFx();
    clearCanvas(particlesCanvas);
    envItems = [];
  }

  /** 调试快照（E2E 断言用；不参与产品逻辑） */
  function debug() {
    const envKinds = {};
    const envDepths = {};
    for (const p of envItems) {
      envKinds[p.kind] = (envKinds[p.kind] || 0) + 1;
      envDepths[p.depth] = (envDepths[p.depth] || 0) + 1;
    }
    const fxActive = {};
    for (const it of fxItems) fxActive[it.kind] = (fxActive[it.kind] || 0) + 1;
    const sparrowNow = performance.now();
    const sparrowEntering = motion && sparrowRt.mode === 'idle'
      && sparrowRt.entryStart > 0
      && sparrowNow - sparrowRt.entryStart < SPARROW_ENTRY_MS;
    const sparrowEntryT = sparrowEntering
      ? clamp01((sparrowNow - sparrowRt.entryStart) / SPARROW_ENTRY_MS)
      : 1;
    const sparrowLanding = sparrowEntering && sparrowEntryT >= SPARROW_ENTRY_TOUCHDOWN;
    const sparrowLast = sparrowRt.lastPose;
    const wingDbg = (w) => (w ? {
      angle: +Number(w.angle || 0).toFixed(1),
      span: +Number(w.span || 0).toFixed(3),
      chord: +Number(w.chord || 0).toFixed(3),
      ox: +Number(w.ox || 0).toFixed(2),
      oy: +Number(w.oy || 0).toFixed(2),
    } : null);
    const sparrowPoseDbg = sparrowLast ? {
      dx: +Number(sparrowLast.dx || 0).toFixed(2),
      dy: +Number(sparrowLast.dy || 0).toFixed(2),
      pitch: +Number(sparrowLast.pitch || 0).toFixed(2),
      sx: +Number(sparrowLast.sx == null ? 1 : sparrowLast.sx).toFixed(3),
      sy: +Number(sparrowLast.sy == null ? 1 : sparrowLast.sy).toFixed(3),
      wingAlpha: +Number(sparrowLast.wingAlpha || 0).toFixed(3),
      foldAlpha: +Number(sparrowLast.foldAlpha == null ? 1 : sparrowLast.foldAlpha).toFixed(3),
      nearWing: wingDbg(sparrowLast.nearWing),
      farWing: wingDbg(sparrowLast.farWing),
      tailAngle: +Number(sparrowLast.tailAngle || 0).toFixed(2),
      idleRot: +Number(sparrowLast.idleRot || 0).toFixed(2),
      opacity: +Number(sparrowLast.opacity == null ? 1 : sparrowLast.opacity).toFixed(3),
    } : null;
    return {
      motion,
      env: {
        time: eff.time, season: eff.season,
        total: envItems.length, kinds: envKinds, depths: envDepths,
        w: Math.round(envW), h: Math.round(envH),
        canvas: particlesCanvas ? {
          w: particlesCanvas.width,
          h: particlesCanvas.height,
          cssW: Math.round(particlesCanvas.getBoundingClientRect().width),
          cssH: Math.round(particlesCanvas.getBoundingClientRect().height),
          dpr: Math.min(DPR_MAX, window.devicePixelRatio || 1),
        } : null,
      },
      bfly: bfly && bfly.mode !== 'gone' ? {
        mode: bfly.mode,
        placed: !!bfly.placed,
        entry: !!bfly.entry,
        air: !!bfly.air,
        wander: !!bfly.wander,
        perch: bfly.perch ? bfly.perch.kind : '',
        hasOnDone: !!bfly.onFlyDone,
        x: +(bfly.x + (bfly.lastIdleDx || 0)).toFixed(1),
        y: +(bfly.y + (bfly.lastIdleDy || 0)).toFixed(1),
        dx: +(bfly.lastIdleDx || 0).toFixed(1),
        dy: +(bfly.lastIdleDy || 0).toFixed(1),
        baseX: +bfly.x.toFixed(1),
        baseY: +bfly.y.toFixed(1),
        stageW: Math.round(bfly.stageW || 0),
        stageH: Math.round(bfly.stageH || 0),
        entryDur: bfly.entry ? Math.round(bfly.entry.dur) : 0,
        entryFromX: bfly.entry ? +bfly.entry.x0.toFixed(1) : 0,
        entryFromY: bfly.entry ? +bfly.entry.y0.toFixed(1) : 0,
        entryToX: bfly.entry ? +bfly.entry.x1.toFixed(1) : 0,
        entryToY: bfly.entry ? +bfly.entry.y1.toFixed(1) : 0,
        flyDur: bfly.fly ? Math.round(bfly.fly.dur) : 0,
      } : null,
      sparrow: sparrowRt.btn && sparrowRt.mode !== 'none' && sparrowRt.mode !== 'gone' ? {
        mode: sparrowRt.mode,
        fx: !!sparrowFx,
        paused: !!(sparrowFx && sparrowFx.paused),
        entering: sparrowEntering,
        entryT: +sparrowEntryT.toFixed(3),
        landing: sparrowLanding,
        landDy: sparrowPoseDbg ? sparrowPoseDbg.dy : 0,
        pose: sparrowPoseDbg,
      } : null,
      fireflies: fireflies.map((f) => {
        const nowMs = performance.now();
        const entering = !!(f.entryDur > 0 && (nowMs - (f.startAt || 0)) / 1000 < f.entryDur);
        return {
          role: f.role,
          dx: +f.dx.toFixed(2),
          dy: +f.dy.toFixed(2),
          burst: !!f.burst,
          entering,
        };
      }),
      fx: {
        active: fxItems.length,
        activeKinds: fxActive,
        log: fxLog.slice(),
        lastFeed,
        lastSeedbag,
        items: fxItems.map((it) => ({
          ...publicFxItem(it),
          age: Math.round(performance.now() - it.t0),
        })),
      },
    };
  }

  return {
    buildParticles,
    setMotion,
    tick,
    paintEggsStatic,
    resetAll,
    clearFx,
    resetFxLog,
    playFeed,
    playGlow,
    playSeedBagOpen,
    butterflyAppear,
    butterflyLeave,
    eggForceGone,
    sparrowAppear,
    sparrowLeave,
    sparrowForceRemove: sparrowDetach,
    sparrowPaintStatic: sparrowDrawStaticNow,
    fireflyAdd,
    fireflyRemove,
    fireflyClearAmbient,
    fireflyBurst,
    fireflySettleStatic,
    debug,
  };
}

export { SPARROW_FLY_MS, SPARROW_ENTRY_MS, SPARROW_ENTRY_LAND_MS };
