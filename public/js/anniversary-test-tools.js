/**
 * 纪念日 · 测试环境专用：面板背景时段切换器（2026-12-31，sw v59）
 *
 * 目的：真机测试环境验收三时段画面与动效时，不必等真实时间或改手机时钟：
 *   · 真实（auto）：清空覆盖，跟随设备本地时间（05–11 清晨 / 11–17 中午 / 17–05 晚上）
 *     与打开期间的 30s 跨时段巡检
 *   · 清晨 / 中午 / 晚上：覆盖当前时段，立即走 0.55s 双层 img 交叉淡入 + FX 时段同步
 *   · 覆盖持久化在 localStorage['anni_test_slot']（仅测试环境读写），冷启动后保留，
 *     点「真实」清空
 *
 * 生效范围（仅测试环境，生产零影响）：
 *   · 仅当 <html data-app-env="test"> 时挂载切换条 DOM、读写覆盖；该标记由
 *     env-switch.js 的 applyStabilityMode() 按 CURRENT_ENV 写入，与「测试环境」角标 /
 *     html.e2e-stable 同源（测试环境不限渠道）。
 *   · 生产环境（data-app-env != 'test'）不创建任何 DOM、不读取/写入 localStorage。
 *   · [测试环境专用·纪念日时段切换]
 */

export const TEST_SLOT_STORAGE_KEY = 'anni_test_slot';

/** 切换条选项：auto=真实（按本地时间），其余为三时段覆盖 */
export const TEST_SLOT_ITEMS = [
  { id: 'auto', label: '真实' },
  { id: 'morning', label: '清晨' },
  { id: 'noon', label: '中午' },
  { id: 'evening', label: '晚上' },
];

const SLOT_IDS = TEST_SLOT_ITEMS.filter((item) => item.id !== 'auto').map((item) => item.id);

/** 是否测试环境（读 env-switch 写入的 DOM 标记；不引入 supabase 依赖） */
export function isAnniversaryTestEnv() {
  return typeof document !== 'undefined'
    && !!document.documentElement
    && document.documentElement.dataset.appEnv === 'test';
}

/** 读取测试时段覆盖（非测试环境恒返回空串，不触碰 localStorage） */
export function readTestSlotOverride() {
  if (!isAnniversaryTestEnv()) return '';
  try {
    const value = localStorage.getItem(TEST_SLOT_STORAGE_KEY);
    return SLOT_IDS.includes(value) ? value : '';
  } catch (_e) {
    return '';
  }
}

/** 写入测试时段覆盖（仅测试环境；返回是否成功落盘） */
export function writeTestSlotOverride(slot) {
  if (!isAnniversaryTestEnv() || !SLOT_IDS.includes(slot)) return false;
  try {
    localStorage.setItem(TEST_SLOT_STORAGE_KEY, slot);
    return true;
  } catch (_e) {
    return false;
  }
}

/** 清空测试时段覆盖（回到真实本地时间） */
export function clearTestSlotOverride() {
  if (!isAnniversaryTestEnv()) return;
  try {
    localStorage.removeItem(TEST_SLOT_STORAGE_KEY);
  } catch (_e) { /* localStorage 不可用时忽略 */ }
}

/**
 * 在 hero 内挂载时段切换条（仅测试环境；重复调用复用同一节点）。
 * @param {HTMLElement|null} heroEl #anniHero
 * @param {(value:'auto'|'morning'|'noon'|'evening') => void} onSelect 选择回调
 * @returns {HTMLElement|null}
 */
export function mountAnniversarySlotSwitch(heroEl, onSelect) {
  if (!isAnniversaryTestEnv() || !heroEl || typeof onSelect !== 'function') return null;
  const existing = heroEl.querySelector('.anni-test-switch');
  if (existing) return existing;
  const root = document.createElement('div');
  root.className = 'anni-test-switch';
  root.setAttribute('role', 'group');
  root.setAttribute('aria-label', '测试环境：切换纪念日时段');
  for (const item of TEST_SLOT_ITEMS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'anni-test-switch__btn';
    btn.dataset.testSlot = item.id;
    btn.textContent = item.label;
    btn.setAttribute('aria-pressed', 'false');
    btn.addEventListener('click', () => onSelect(item.id));
    root.appendChild(btn);
  }
  heroEl.appendChild(root);
  return root;
}

/** 同步切换条选中态（'auto' 或三时段 id；无切换条时为空操作） */
export function setAnniversarySlotSwitchActive(activeId) {
  if (typeof document === 'undefined') return;
  const root = document.querySelector('.anni-test-switch');
  if (!root) return;
  const want = activeId || 'auto';
  root.querySelectorAll('.anni-test-switch__btn').forEach((btn) => {
    const on = btn.dataset.testSlot === want;
    btn.classList.toggle('is-active', on);
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
  });
}
