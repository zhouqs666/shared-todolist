/**
 * 纪念日模块：在一起天数 + 结婚/生日倒计时 + 时段背景（清晨 / 中午 / 晚上）
 *
 * 从 app.js 拆出（技术清单第8条：app.js 过长）。本模块自洽：
 *   - 仅依赖 DOM 元素（#anniDays / #anniPanel / #anniPanelDays / #anniHeroImgA/B 等）
 *   - 无 db / state / supabase 依赖（仅 theme.js 特效开关、anniversary-test-tools.js 测试环境切换器）
 *   - 对外暴露：renderAnniversary（顶栏天数滚动）、toggleAnniversaryPanel / openAnniversaryPanel /
 *     closeAnniversaryPanel（面板开关），以及 slotByHour / ANNI_SLOTS / syncAnniversarySlot
 *     （时段判定、三张时段图、跨时段同步，供测试）
 *
 * 视觉定版（2026-12-31，概念 A 第二版「手账明信片」定稿，设计真值 .probe/bloom-prototype/concept-a.html）：
 *   - 面板按本地时间展示三张时段图：清晨 05–11 / 中午 11–17 / 晚上 17–05；
 *     打开时直接显示当前时段图，打开期间跨时段用双层 img 交叉淡入切换。
 *     清晨用干净底图 `/images/anni-morning-clean.webp`（原图心形气球已抠成 sprite 交给动效层轻晃），
 *     中午用干净底图 `/images/anni-noon-clean.webp`（原图 3 只蝴蝶已抠成 sprite 交给动效层原位轻飞）。
 *   - hero 环境动效层（2026-12-31 v60 定稿）：`.anni__fx` 三时段叠加层由 `#anniHero.dataset.slot`
 *     驱动（清晨=日出柔光 + 日核 + 原图心形气球 sprite 轻晃 / 中午=原图 3 只蝴蝶 sprite 原位轻飞 + 轻扇翅 /
 *     晚上=月晕 + 灯晕 + 7 冷星 + 1 暖星 + 树上真实灯泡微闪 + 4 只柔光斑萤火虫），
 *     applyAnniHero 无论直达还是跨时段淡入都同步该 data-slot。
 *   - 动效选 A：重开时「在一起 N 天」1.5s 从 0 滚到目标；三行倒计时错峰上浮淡入 +
 *     数字从 0 滚到目标（约 0.9s，tabular-nums）；prefers-reduced-motion 下直达终值。
 *   - 测试环境（html.e2e-stable）默认仍完全静止（Appium / 自动化 E2E 依赖）；打开面板时按
 *     isFxEnabled() && !prefers-reduced-motion 挂 `.anni-panel--motion`（自动化 E2E 注入
 *     `__e2e_fx_off=1` ⇒ 不挂），CSS 白名单据此在测试环境人工验收时恢复面板与三时段动效。
 *     测试环境另有 `anniversary-test-tools.js` 时段切换条（真实/清晨/中午/晚上），生产不挂载。
 *
 * 已知未解决问题（原拆分注释保留）：
 *   - 日期硬编码（相识/结婚/生日），换用户失效（技术清单第11条）
 */

import { isFxEnabled } from './theme.js';
import {
  readTestSlotOverride,
  writeTestSlotOverride,
  clearTestSlotOverride,
  mountAnniversarySlotSwitch,
  setAnniversarySlotSwitchActive,
} from './anniversary-test-tools.js';

// 重要日期（硬编码，固定不变）
// 注意：BIRTHDAY_*.month 的语义沿用 app.js 原值（原注释自相矛盾「月从0开始,4=5月…不,人类月份」，
//   实际通过 calcNextCountdown(month, day) 内部 month-1 转换，所以 month:4 实际生效为 4 月。
//   本次拆分严格保留原值原行为，不解歧义——配置化改造另立任务，不在本拆分范围内。）
const ANNIVERSARY_DATE = new Date('2019-12-12T00:00:00');   // 相识
const WEDDING_DATE = new Date('2022-05-27T00:00:00');       // 结婚
const BIRTHDAY_XIAO = { month: 4, day: 19 };                 // 小宝宝生日
const BIRTHDAY_DA = { month: 4, day: 11 };                   // 大宝贝生日

/** 面板天数滚动 1.5s（定稿），三行倒计时数字滚动 0.9s、逐行错峰 90ms */
const DAYS_ROLL_MS = 1500;
const COUNT_ROLL_MS = 900;
const COUNT_STAGGER_MS = 90;
const COUNT_BASE_DELAY_MS = 160;
const SLOT_WATCH_MS = 30000;

/** 纪念日面板三张时段背景图（本地时间：清晨 05–11 / 中午 11–17 / 晚上 17–05） */
export const ANNI_SLOTS = {
  morning: { label: '清晨', src: '/images/anni-morning-clean.webp', alt: '清晨 · 小兔一家在晨光山坡看日出' },
  noon: { label: '中午', src: '/images/anni-noon-clean.webp', alt: '中午 · 小兔一家在花坡野餐' },
  evening: { label: '晚上', src: '/images/anni-night.webp', alt: '晚上 · 小兔一家在星光下露营' },
};

/**
 * 按本地小时判定时段：清晨 05–11 / 中午 11–17 / 晚上 17–05
 * @param {number} hour 本地小时（0-23）
 * @returns {'morning'|'noon'|'evening'}
 */
export function slotByHour(hour) {
  if (hour >= 5 && hour < 11) return 'morning';
  if (hour >= 11 && hour < 17) return 'noon';
  return 'evening';
}

function prefersReducedMotion() {
  return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
}

/**
 * 动效是否允许（与花房 motionAllowed 同模式）：特效开关开 + 非 reduced-motion。
 * 自动化 E2E 统一注入 `__e2e_fx_off=1` ⇒ 不挂 `.anni-panel--motion`，测试环境仍静止；
 * 真机测试环境人工验收（无该 key）挂类后由 CSS 白名单恢复 `.anni__fx` 等动画。
 */
function syncAnniMotionClass(panel) {
  if (!panel) return;
  panel.classList.toggle('anni-panel--motion', isFxEnabled() && !prefersReducedMotion());
}

/** 计算在一起的天数（时区安全，正计时） */
function calcAnniversaryDays() {
  const today = new Date();
  const todayMidnight = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const anniMidnight = new Date(ANNIVERSARY_DATE.getFullYear(), ANNIVERSARY_DATE.getMonth(), ANNIVERSARY_DATE.getDate());
  return Math.max(0, Math.round((todayMidnight - anniMidnight) / (24 * 60 * 60 * 1000)));
}

/**
 * 计算到下一个年度纪念日的倒计时（年度循环）。
 * @param {number} month 人类月份（1-12）
 * @param {number} day 日期（1-31）
 * @returns {{days:number, isToday:boolean}} 距下个纪念日天数 + 是否就是今天
 */
function calcNextCountdown(month, day) {
  const today = new Date();
  const todayMidnight = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  // 今年的纪念日（month 人类月份，Date 构造用 month-1）
  let target = new Date(today.getFullYear(), month - 1, day);
  if (target < todayMidnight) {
    // 今年已过，滚到明年
    target = new Date(today.getFullYear() + 1, month - 1, day);
  }
  const diffDays = Math.round((target - todayMidnight) / (24 * 60 * 60 * 1000));
  return { days: diffDays, isToday: diffDays === 0 };
}

/** 每个元素独立的动画令牌：重开面板时旧的 rAF 滚动自动作废，不会互相抢写 */
const animTokens = new WeakMap();
function nextAnimToken(el) {
  const token = (animTokens.get(el) || 0) + 1;
  animTokens.set(el, token);
  return token;
}

/**
 * 数字滚动动画：从 0 缓动增长到目标值，停在最终天数（ease-out cubic，前快后慢）。
 * @param {HTMLElement|null} el
 * @param {number} target
 * @param {{delay?:number, duration?:number}} [opts]
 */
function animateNumber(el, target, { delay = 0, duration = DAYS_ROLL_MS } = {}) {
  if (!el) return;
  const token = nextAnimToken(el);
  if (prefersReducedMotion()) {
    el.textContent = String(target);
    return;
  }
  const start = performance.now() + delay;
  function tick(now) {
    if (animTokens.get(el) !== token) return;
    const t = Math.min(1, Math.max(0, (now - start) / duration));
    const eased = 1 - Math.pow(1 - t, 3);
    el.textContent = String(Math.round(target * eased));
    if (t < 1) requestAnimationFrame(tick);
    else el.textContent = String(target);
  }
  requestAnimationFrame(tick);
}

/** 计算并滚动填充"在一起 X 天"（顶栏，1.5s） */
export function renderAnniversary() {
  const daysEl = document.getElementById('anniDays');
  if (!daysEl) return;
  const days = calcAnniversaryDays();
  // 先归零，确保每次进入都能看到从 0 滚动的动画（而非直接停在目标值）
  daysEl.textContent = '0';
  animateNumber(daysEl, days, { duration: DAYS_ROLL_MS });
}

/** 倒计时行：按目标天数渲染（普通行含可滚动的数字 span；当天行保持完整提示文案） */
function renderCountdown(el, count, index) {
  if (!el) return;
  if (count.isToday) {
    el.textContent = '🎉 就是今天';
    return;
  }
  el.textContent = '';
  const pre = document.createElement('span');
  pre.textContent = '还有 ';
  const num = document.createElement('span');
  num.className = 'anni-panel__count-num';
  num.textContent = '0';
  const suf = document.createElement('span');
  suf.textContent = ' 天';
  el.appendChild(pre);
  el.appendChild(num);
  el.appendChild(suf);
  animateNumber(num, count.days, {
    delay: COUNT_BASE_DELAY_MS + index * COUNT_STAGGER_MS,
    duration: COUNT_ROLL_MS,
  });
}

/**
 * 填充纪念日面板：相识天数（1.5s 滚动）+ 结婚/生日倒计时（错峰上浮 + 数字 0.9s 滚动）
 */
function fillAnniversaryPanel() {
  const panelDays = document.getElementById('anniPanelDays');
  if (panelDays) {
    panelDays.textContent = '0';
    animateNumber(panelDays, calcAnniversaryDays(), { duration: DAYS_ROLL_MS });
  }

  const rows = [
    ['anniPanelWedding', calcNextCountdown(WEDDING_DATE.getMonth() + 1, WEDDING_DATE.getDate())],
    ['anniPanelBirthday1', calcNextCountdown(BIRTHDAY_XIAO.month, BIRTHDAY_XIAO.day)],
    ['anniPanelBirthday2', calcNextCountdown(BIRTHDAY_DA.month, BIRTHDAY_DA.day)],
  ];
  rows.forEach(([id, count], i) => renderCountdown(document.getElementById(id), count, i));
}

/* ===== 时段背景：双层 img 交叉淡入（打开瞬间直达当前时段） ===== */
let heroToken = 0;
let heroSlot = null;
let slotWatchTimer = null;

function currentSlot() {
  // 测试环境可手动覆盖时段（真机验收三张图）；生产环境 readTestSlotOverride 恒返回空串
  return readTestSlotOverride() || slotByHour(new Date().getHours());
}

/** 测试环境切换条选择：auto 清空覆盖回真实时段；其余写入覆盖并立即换图（0.55s 交叉淡入） */
function handleTestSlotSelect(value) {
  if (value === 'auto') clearTestSlotOverride();
  else writeTestSlotOverride(value);
  const slot = value === 'auto' ? slotByHour(new Date().getHours()) : value;
  if (slot !== heroSlot) applyAnniHero(slot);
  setAnniversarySlotSwitchActive(value);
}

function applyAnniHero(slot, instant = false) {
  const a = document.getElementById('anniHeroImgA');
  const b = document.getElementById('anniHeroImgB');
  if (!a || !b) return;
  const info = ANNI_SLOTS[slot];
  if (!info) return;
  // 同步 hero 的 data-slot：驱动 .anni__fx 环境动效层（方案①三时段）切换（直达与跨时段淡入都保持同步）
  const heroEl = document.getElementById('anniHero');
  if (heroEl) heroEl.dataset.slot = slot;
  const active = a.classList.contains('is-active') ? a : b;
  const next = active === a ? b : a;
  const token = ++heroToken;
  heroSlot = slot;

  if (instant) {
    active.src = info.src;
    active.alt = info.alt;
    active.dataset.slot = slot;
    active.removeAttribute('aria-hidden');
    active.classList.add('is-active');
    next.classList.remove('is-active');
    next.alt = '';
    next.setAttribute('aria-hidden', 'true');
    // 另一层预置同一张图：下次跨时段切换时直接作为交叉淡入目标，不必从旧图重新加载
    next.src = info.src;
    next.dataset.slot = slot;
    return;
  }

  if (active.dataset.slot === slot && active.getAttribute('src') === info.src) return;
  let done = false;
  const swap = () => {
    if (done || token !== heroToken) return;
    done = true;
    next.alt = info.alt;
    next.dataset.slot = slot;
    next.removeAttribute('aria-hidden');
    next.classList.add('is-active');
    active.alt = '';
    active.setAttribute('aria-hidden', 'true');
    active.classList.remove('is-active');
  };
  const run = () => {
    if (done) return;
    requestAnimationFrame(swap);
  };
  next.onload = run;
  next.onerror = run;
  next.src = info.src;
  if (next.complete && next.naturalWidth > 0) run();
}

/**
 * 检查本地时段是否变化：变化时用双层 img 交叉淡入切到新时段图。
 * 面板打开期间由 30s 定时器调用；导出以便组件测试直接驱动（无需真实等待 30s）。
 */
export function syncAnniversarySlot() {
  const slot = currentSlot();
  if (slot !== heroSlot) applyAnniHero(slot);
}

function stopSlotWatch() {
  if (slotWatchTimer !== null) {
    clearInterval(slotWatchTimer);
    slotWatchTimer = null;
  }
}

function startSlotWatch() {
  stopSlotWatch();
  slotWatchTimer = setInterval(syncAnniversarySlot, SLOT_WATCH_MS);
}

/** 打开纪念日详情面板 */
export function openAnniversaryPanel() {
  const panel = document.getElementById('anniPanel');
  if (!panel || !panel.hidden) return;
  // 先填充数据 + 当前时段图（在显示前，避免用户看到空数据/错时段闪烁）
  fillAnniversaryPanel();
  applyAnniHero(currentSlot(), true);
  syncAnniMotionClass(panel);
  // 仅测试环境：hero 挂时段切换条（真实/清晨/中午/晚上）；生产环境此调用为空操作
  mountAnniversarySlotSwitch(document.getElementById('anniHero'), handleTestSlotSelect);
  setAnniversarySlotSwitchActive(readTestSlotOverride() || 'auto');
  panel.hidden = false;
  requestAnimationFrame(() => {
    panel.classList.add('anni-panel--show');
  });
  // 兜底：如果 RAF 没及时触发，强制显示（并让 --show 状态与视觉一致）
  setTimeout(() => {
    if (!panel.hidden) panel.classList.add('anni-panel--show');
  }, 60);
  startSlotWatch();
}

/** 收起纪念日详情面板（同时用于 scrim / 关闭按钮 / 写留言入口前的关闭） */
export function closeAnniversaryPanel() {
  const panel = document.getElementById('anniPanel');
  if (!panel || panel.hidden) return;
  stopSlotWatch();
  heroToken++; // 作废在途的交叉淡入回调
  panel.classList.remove('anni-panel--show');
  panel.hidden = true;
}

/**
 * 展开/收起纪念日详情面板（顶栏桃心点击）
 */
export function toggleAnniversaryPanel() {
  const panel = document.getElementById('anniPanel');
  if (!panel) return;
  if (panel.hidden) openAnniversaryPanel();
  else closeAnniversaryPanel();
}
