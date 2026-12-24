/**
 * 心意飞向顶栏桃心 —— 共享骨架（方案 B：同骨架 + 两种表情）
 *
 * 来源：2026-12-24「花房改版」确认原型（共享归心弧线骨架）。
 * 真实 APP 里「心里话」（messages.js）与「花礼」（bloom.js 送花 / 收花）共用这一条归心弧线：
 *   - 起点：触发按钮中心（发送、送出去、收下；可由 fromPoint 指定视口坐标，元素已隐藏也能起飞）
 *   - 终点：#anniHeart 中心（操作者本端屏幕上的同一颗桃心）
 *   - 弧线：复用 style.css 的 fly-to-heart 0.95s（--ease，70% 控制点 x*0.85 / y*0.7-30px）
 *   - 到达：加 .topbar__heart--receive，0.6s 心跳后移除
 *   - 降级：prefers-reduced-motion、动效关（motion:false）或缺少起点/终点 → 跳过飞行，直接到达
 *
 * 两种表情：
 *   - note   = 真实 .fly-dot 柔光点（无尾迹、无散瓣；保持 test_note_ceremony 行为）
 *   - flower = 信封同款五瓣小花（rose 同色）+ 2 片花瓣尾迹；到达时桃心 0.6s 心跳 + 5 瓣散开
 *
 * 坐标：全部为视口（fixed）坐标，飞行元素挂 document.body。
 */

const FLIGHT_MS = 950;
const PULSE_MS = 600;
const FLOWER_PATH = 'M12.04 6.05 L11.82 6.25 L11.54 6.41 L11.22 6.52 L10.85 6.58 L10.81 6.71 L11.07 6.97 L11.27 7.25 L11.39 7.55 L11.46 7.84 L11.47 8.12 L11.41 8.38 L11.31 8.61 L11.15 8.80 L10.95 8.95 L10.72 9.04 L10.47 9.07 L10.21 9.03 L9.94 8.94 L9.68 8.79 L9.45 8.58 L9.24 8.31 L9.07 7.98 L8.93 7.98 L8.76 8.31 L8.55 8.58 L8.32 8.79 L8.06 8.94 L7.79 9.03 L7.53 9.07 L7.28 9.04 L7.05 8.95 L6.85 8.80 L6.69 8.61 L6.59 8.38 L6.53 8.12 L6.54 7.84 L6.61 7.55 L6.73 7.25 L6.93 6.97 L7.19 6.71 L7.15 6.58 L6.78 6.52 L6.46 6.41 L6.18 6.25 L5.96 6.05 L5.79 5.83 L5.68 5.58 L5.63 5.33 L5.64 5.09 L5.72 4.85 L5.85 4.65 L6.04 4.47 L6.27 4.34 L6.54 4.26 L6.84 4.24 L7.15 4.27 L7.48 4.36 L7.81 4.53 L7.92 4.45 L7.86 4.08 L7.88 3.74 L7.94 3.43 L8.06 3.16 L8.22 2.93 L8.42 2.75 L8.64 2.62 L8.88 2.56 L9.12 2.56 L9.36 2.62 L9.58 2.75 L9.78 2.93 L9.94 3.16 L10.06 3.43 L10.12 3.74 L10.14 4.08 L10.08 4.45 L10.19 4.53 L10.52 4.36 L10.85 4.27 L11.16 4.24 L11.46 4.26 L11.73 4.34 L11.96 4.47 L12.15 4.65 L12.28 4.85 L12.36 5.09 L12.37 5.33 L12.32 5.58 L12.21 5.83 Z M8.45 6.05A0.55 0.55 0 1 0 9.55 6.05A0.55 0.55 0 1 0 8.45 6.05Z';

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
 * 用 WeakMap 保存计时器，连续两次到达时不会提前摘掉类。
 */
export function pulseHeart(heartEl, mode) {
  const heart = heartEl || document.getElementById('anniHeart');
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

/** 五瓣散开：到达后 5 片小花瓣从桃心向两侧/下方散开（不遮字、不贴边） */
function spawnBurst(root, endX, endY) {
  const count = 5;
  for (let i = 0; i < count; i += 1) {
    const petal = document.createElement('span');
    petal.className = 'bloom-heart-petal';
    petal.dataset.heartBurst = 'flower';
    petal.style.left = `${endX}px`;
    petal.style.top = `${endY}px`;
    const angle = -0.4 + (i / (count - 1)) * 2.1 + (i % 2 === 0 ? 0.05 : -0.05);
    const distance = 22 + (i % 3) * 4 + (i % 2) * 3;
    const bx = Math.cos(angle) * distance;
    const by = Math.sin(angle) * distance;
    petal.style.setProperty('--bx', `${bx.toFixed(1)}px`);
    petal.style.setProperty('--by', `${by.toFixed(1)}px`);
    petal.style.setProperty('--rot', `${Math.round(bx * 3 + 60)}deg`);
    root.appendChild(petal);
    setTimeout(() => petal.remove(), 760);
  }
}

/**
 * 一份心意飞向顶栏桃心。
 * @param {HTMLElement|null} fromEl 飞行起点（按钮/卡片中心）；元素即将被隐藏时请传 fromPoint
 * @param {{ kind?: 'note'|'flower', done?: Function, root?: HTMLElement, heart?: HTMLElement,
 *           fromPoint?: {x:number,y:number}, motion?: boolean }} [opts]
 *   fromPoint 为视口坐标（clientX/clientY）；motion=false 强制降级（不飞直接到达）
 * @returns {{ kind: string, element: HTMLElement, timer: number }|null}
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
    pulseHeart(heart, kind === 'flower' ? 'flat' : undefined);
    if (done) done();
    return null;
  }

  const created = [];
  let flyer;
  if (kind === 'note') {
    flyer = document.createElement('div');
    flyer.className = 'fly-dot';
    flyer.dataset.flyKind = 'note';
  } else {
    flyer = document.createElement('div');
    flyer.className = 'bloom-flyer bloom-flyer--flower';
    flyer.dataset.flyKind = 'flower';
    flyer.innerHTML = `<svg class="bloom-flyer__flower-svg" viewBox="5.5 2.4 7 7" aria-hidden="true"><path d="${FLOWER_PATH}" fill="currentColor" fill-rule="evenodd"></path></svg>`;
  }
  flyer.style.left = `${startX}px`;
  flyer.style.top = `${startY}px`;
  if (kind === 'flower') flyer.classList.add('fly-motion');
  root.appendChild(flyer);
  created.push(flyer);

  if (kind === 'flower') {
    for (let i = 0; i < 2; i += 1) {
      const trail = document.createElement('span');
      trail.className = 'bloom-fly-petal';
      trail.dataset.flyTrail = 'flower';
      trail.style.left = `${startX}px`;
      trail.style.top = `${startY}px`;
      trail.style.setProperty('--tr-delay', `${72 + i * 80}ms`);
      trail.classList.add('fly-motion');
      root.appendChild(trail);
      created.push(trail);
    }
  }

  requestAnimationFrame(() => {
    flyer.style.setProperty('--end-x', `${dx}px`);
    flyer.style.setProperty('--end-y', `${dy}px`);
    flyer.classList.add(kind === 'note' ? 'fly-dot--flying' : 'bloom-flyer--flying');
    if (kind === 'flower') {
      let index = 0;
      for (const el of created) {
        if (el === flyer) continue;
        const drift = 0.86 + index * 0.05;
        const jitterX = index === 0 ? 5 : -5;
        const jitterY = index === 0 ? -4 : 4;
        el.style.setProperty('--end-x', `${(dx * drift + jitterX).toFixed(1)}px`);
        el.style.setProperty('--end-y', `${(dy * drift + jitterY).toFixed(1)}px`);
        el.classList.add('bloom-fly-petal--flying');
        index += 1;
      }
    }
  });

  const timer = setTimeout(() => {
    for (const el of created) el.remove();
    pulseHeart(heart, kind === 'flower' ? 'motion' : undefined);
    if (kind === 'flower') spawnBurst(root, endX, endY);
    if (done) done();
  }, FLIGHT_MS);

  return { kind, element: flyer, timer };
}
