/**
 * 双环境切换（一个包，测试/生产环境可切换；2026-10-06）
 *
 * 入口：长按头像 → 账号菜单「切换环境」（action-sheet.js 通过 handlers.onSwitchEnv 注入，
 * 本模块不 import action-sheet——避免与 app.js 的接线形成环）。
 *
 * 流程：确认弹条（用 action-sheet 的样式类，自建 DOM）→ 取消全部本地提醒
 * （提醒属于当前环境的 todo，切走后不该再弹；切回时开机对账会按新环境数据重新调度）
 * → 写 localStorage['app_env'] → location.reload()。
 *
 * 为什么 reload 而不是热切：supabase 单例、Realtime 订阅、登录态、飞行请求都挂在
 * 当前环境上；重载让一切从头初始化，状态干净。离线队列按环境分键（offline-queue.js），
 * 两边各自的草稿互不串——否则测试环境入队的待办会在切回生产后重放写进生产库（铁律一形状）。
 *
 * 角标（安全件不是装饰）：测试环境时登录页 + 顶栏显示「测试环境」徽标——
 * 这个方案里「以为在测试、其实在生产」是唯一危险形态，判据就是看角标。
 *
 * session：vendor supabase-js 的 storageKey 按项目 ref 分仓，切回曾登录过的环境免登录。
 */

import { CURRENT_ENV, ENV_OVERRIDE_KEY, IS_TEST_CHANNEL } from './supabase.js';
import { cancelAllReminders } from './reminder.js';

/** 当前环境（'prod' | 'test'） */
export function getEnv() {
  return CURRENT_ENV;
}

export function isTestEnv() {
  return CURRENT_ENV === 'test';
}

/**
 * 是否为测试渠道包（主默认被改写指向测试库）；生产渠道包恒 false。
 * 仅用于区分「测试专用工具」（如花房测试重置）的渠道身份，与当前连哪个库（CURRENT_ENV）无关——
 * 「切换环境」对所有渠道包开放。
 */
export function isTestChannel() {
  return IS_TEST_CHANNEL;
}

function envLabel(env) {
  return env === 'test' ? '测试环境' : '生产环境';
}

/**
 * 测试环境关闭动画的 class（自动化稳定性，2026-12-03）
 *
 * 为什么必须关（不是调 Appium 配置能解决的）：
 *   UiAutomator2 每个动作（elementClick / findElement）在动作后会等应用进入 idle。
 *   本应用有常驻无限动画（顶栏心跳 / shimmer / 隐藏款镀膜旋转，style.css 里 33 处
 *   infinite），页面**永远等不到 idle**，后果有两个：
 *     1. elementClick 每次耗满上限约 10.4s（见 app-e2e/tests/todo.spec.js 注解）；
 *     2. 登录跳转到 index.html 后，元素查询不再快速返回 not-found，而是阻塞到
 *        服务端 30s 超时（2026-12-03 真机日志：点击后 116ms 发起的查询，
 *        29.9s 后才被 wdio 侧放弃）。
 *   `appium:waitForIdleTimeout` 与 `updateSettings({waitForIdleTimeout:0})` 两种写法
 *   都已实测无效（前者见 todo.spec.js 注解，后者 2026-12-03 复验：settings 确实下发
 *   成功，阻塞依旧）。所以只能在页面侧把动画停掉。
 *
 * 只作用于测试环境：生产环境的动画是产品体验的一部分，不能关。
 * 判据与「测试环境」角标同源（CURRENT_ENV），所以只有当前连测试库时才会生效（不限渠道）。
 * 全项目无任何 transitionend / animationend 依赖，关动画不会打断事件链。
 */
const STABLE_CLASS = 'e2e-stable';

function applyStabilityMode() {
  const test = isTestEnv();
  document.documentElement.classList.toggle(STABLE_CLASS, test);
  // 供不依赖 supabase 的纯 DOM 模块识别当前环境（如纪念日测试环境时段切换器）：
  // 与测试环境角标 / e2e-stable 同源（CURRENT_ENV），生产环境恒为 'prod'
  document.documentElement.dataset.appEnv = test ? 'test' : 'prod';
}

// 模块加载即生效——不能等 applyEnvBadges()。
// app.js 的 init 从第 275 行开始，applyEnvBadges 在第 435 行调用，中间隔着
// auth.getCurrentUser() / listProfiles() 等若干 await；主界面 33 处 infinite 动画
// 从第一帧就在跑，等 init 走到 435 行时，Appium 的查询早已阻塞（实测 5s 后查
// fabBtn 直接挂满 3 分钟）。env-switch.js 是 app.js 的顶层 import，模块求值即执行，
// 此时 DOM 已解析完（script type=module 天然 defer），class 在第 0 帧就能挂上。
if (typeof document !== 'undefined') applyStabilityMode();

/**
 * 应用环境角标：页面上带 data-env-badge 的元素（登录页 + 顶栏各一）——
 * 测试环境显示，生产环境隐藏。data 值即徽标文案（顶栏短写「测试」，登录页「测试环境」）。
 */
export function applyEnvBadges() {
  const test = isTestEnv();
  document.querySelectorAll('[data-env-badge]').forEach((el) => {
    el.textContent = el.getAttribute('data-env-badge') || '测试环境';
    el.hidden = !test;
  });
  applyStabilityMode();
}

// ===== 切换确认弹条（复用 action-sheet 样式类，DOM 自建避免模块环）=====
let currentSwitchSheet = null;

function closeSwitchConfirm() {
  if (!currentSwitchSheet) return;
  const el = currentSwitchSheet;
  currentSwitchSheet = null;
  el.classList.remove('action-sheet__overlay--show');
  setTimeout(() => { if (el.parentNode) el.parentNode.removeChild(el); }, 250);
}

/**
 * 发起环境切换：弹确认条；确认后取消提醒 → 写标记 → 重载。
 * 当前已在目标环境的反面（切换永远是 test↔prod 二选一），无需幂等判断。
 */
export function requestEnvSwitch() {
  const target = CURRENT_ENV === 'test' ? 'prod' : 'test';
  closeSwitchConfirm();

  const overlay = document.createElement('div');
  overlay.className = 'action-sheet__overlay';
  overlay.addEventListener('click', closeSwitchConfirm);

  const sheet = document.createElement('div');
  sheet.className = 'action-sheet';
  sheet.setAttribute('role', 'dialog');
  sheet.setAttribute('aria-label', `切换到${envLabel(target)}`);

  const preview = document.createElement('div');
  preview.className = 'action-sheet__preview';
  preview.textContent = `切换到${envLabel(target)}？`;
  sheet.appendChild(preview);

  const hint = document.createElement('div');
  hint.className = 'action-sheet__hint';
  hint.textContent = '将取消当前环境的提醒并重新加载；离线草稿按环境各自保留';
  sheet.appendChild(hint);

  const actions = document.createElement('div');
  actions.className = 'action-sheet__actions';
  const confirmBtn = document.createElement('button');
  confirmBtn.type = 'button';
  confirmBtn.className = 'action-sheet__icon-btn';
  confirmBtn.setAttribute('aria-label', `确认切换到${envLabel(target)}`);
  confirmBtn.setAttribute('data-testid', 'confirm-switch-env');
  // 双向箭头：切换语义（与退出图钉/退出图标区分）
  confirmBtn.innerHTML = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 3l4 4-4 4"/><path d="M21 7H8"/><path d="M7 21l-4-4 4-4"/><path d="M3 17h13"/></svg>';
  confirmBtn.addEventListener('click', () => { closeSwitchConfirm(); doEnvSwitch(target); });
  actions.appendChild(confirmBtn);
  sheet.appendChild(actions);

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'action-sheet__close';
  closeBtn.textContent = '取消';
  closeBtn.addEventListener('click', closeSwitchConfirm);
  sheet.appendChild(closeBtn);

  overlay.appendChild(sheet);
  document.body.appendChild(overlay);
  requestAnimationFrame(() => overlay.classList.add('action-sheet__overlay--show'));
  currentSwitchSheet = overlay;
}

async function doEnvSwitch(target) {
  // 1) 取消当前环境的全部本地提醒（await 的是插件方法返回值，铁律八合规）
  try {
    await cancelAllReminders();
  } catch (e) {
    console.warn('[env] 切换前取消提醒失败（已忽略，切回后对账会自愈）:', e && e.message);
  }
  // 2) 写环境标记（reload 后 supabase.js 按它选库）
  try {
    localStorage.setItem(ENV_OVERRIDE_KEY, target);
  } catch (e) {
    console.warn('[env] 写环境标记失败:', e && e.message);
    return; // 写不进去就不 reload——否则切了等于没切，还会白登一次
  }
  // 3) 重载：单例/订阅/登录态全部按新环境重建
  window.location.reload();
}
