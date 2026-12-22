/**
 * 到点提醒（本地通知调度层）
 *
 * 与 notify.js 的分工：
 *   · notify.js —— 「数据同步类」即时提醒（对方添加/完成待办）：前台静默，仅后台弹。
 *   · reminder.js —— 「用户主动设置」的到点提醒：OS 级 AlarmManager 调度
 *     （LocalNotifications.schedule({ schedule: { at } })），App 被杀、从未打开都由系统弹，
 *     前台也弹（用户主动要的提醒没有"打扰"一说）。
 *
 * 数据流（为什么对账而不是只在设置时调度一次）：
 *   提醒存在 todos 表（remind_at/remind_scope/remind_by），两台设备各自同步到同一行数据、
 *   各自调度本机通知。本机的调度必须与数据持续对齐 —— 完成/删除/改时间/改范围/换账号登录、
 *   设备重启后插件自恢复的旧调度 —— 任何一边变了都要多退少补。对账计划由
 *   reminder-logic.planReminderSync 纯函数算出（有单测），这里只执行副作用。
 *
 * 静默失效防线（2026-12-23 加固）：
 *   · 系统把「到点提醒」子渠道关掉时，插件 schedule 仍会成功、AlarmManager 也会触发，
 *     但系统会把通知静默丢弃 —— 所以提供 checkReminderHealth() 查通知权限/渠道/精确闹钟，
 *     面板与保存反馈都据此说真话，不再无条件提示「提醒已设置」。
 *   · 插件 getPending() 读的是本地存储记录，不向 AlarmManager 核实；系统/OEM 清掉闹钟后
 *     记录仍在 ⇒ 常规对账会误判「已排好」。冷启动/回前台走 forceReschedule 强制重排。
 *   · doSync 串行执行（单飞 + 最新快照覆盖），避免旧快照的取消/调度覆盖新状态。
 *
 * 环境降级：
 *   · 原生 APP：完整功能（调度/取消/对账/健康检查）。
 *   · 网页：所有调度 no-op；UI 入口隐藏（浏览器一关没有常驻进程，做不了到点提醒）。
 *   · E2E 钩子（?e2e_reminder=1，仅本机测试源 localhost/127.0.0.1 且非原生壳生效；localStorage
 *     持久以跨过登录跳转）：网页也启用 UI 入口，调度/取消走内存 stub（window.__reminderTestLog），
 *     Playwright 可断言完整 UI 流程与对账行为；真实弹出只能真机验证。
 */

import { isNative, ensureCapacitorLoaded, getLocalNotifications } from './notify.js';
import {
  notificationIdFor,
  planReminderSync,
  shouldScheduleReminder,
  isLocalTestHost,
  classifyReminderChannel,
  reminderHealthIssues,
  reminderHealthMessage,
  REMINDER_CHANNEL_ID,
} from './reminder-logic.js';
import { showToast } from './toast.js';
import { track } from './track.js';

// ===== 通知渠道（与 notify.js 的同步提醒渠道分开，用户可在系统设置里分别管理）=====
const CHANNEL_ID = REMINDER_CHANNEL_ID;
let channelReady = false;

/** 对账防抖：realtime 事件可能连发（整列表重放），每次都 getPending 是无谓的原生调用 */
const SYNC_DEBOUNCE_MS = 300;

// ===== E2E stub（内存 pending 集合，形状与原生 getPending 一致）=====
const E2E_KEY = 'youai_e2e_reminder';
let e2eMode = false; // initReminder 读 localStorage 置位（声明必须在顶层：init/对账/UI 判断都引用它）
const stubPending = new Map(); // 通知 id → 触发时刻(ms)
const testLog = { scheduled: [], canceled: [], syncCount: 0 };

/** 当前页面是否允许启用 E2E 钩子（生产源即使被拼参数也不能进入 stub 模式） */
function isE2EAllowedOrigin() {
  try {
    return isLocalTestHost(window.location.hostname);
  } catch (_) {
    return false;
  }
}

// 钩子识别（模块加载时就做，早于登录检查）：仅本机测试源 + URL 参数置位 + localStorage 持久。
// 为什么不能放进 initReminder：未登录访问 index 会被 auth 踢去 login 页（init 中途 return），
// 那样 E2E 永远没机会写标记 —— 登录成功整页跳转又会丢查询参数，两边都堵死。
try {
  if (isE2EAllowedOrigin()
      && new URLSearchParams(window.location.search).get('e2e_reminder') === '1') {
    window.localStorage.setItem(E2E_KEY, '1');
  }
} catch (_) { /* localStorage 不可用（隐私模式等）→ 钩子关闭，不影响生产路径 */ }

let pluginInstance = null; // LocalNotifications 插件（native 下经 notify.js 的加载链取得）
let syncTimer = null;
let pendingRequest = null; // { todos, myUserId, forceReschedule, waiters }
let activeSyncPromise = null;
let healthNoticeShown = false;

/** 提醒 UI 入口是否可用（长按菜单项 / 徽标 / 面板） */
export function reminderUiEnabled() {
  return e2eMode || isNative;
}

/** 是否具备对账能力（网页非 E2E no-op；原生插件加载失败时也跳过自动对账，由健康检查告知） */
function canSync() {
  return e2eMode || !!pluginInstance;
}

/**
 * 初始化：读 E2E 钩子标记（URL 参数已在模块加载时落 localStorage，见上）；
 * 原生环境预热插件与通知渠道。
 * 由 app.js 在 initNotify() 之后调用（vendor 脚本加载链幂等，先后无强约束）。
 */
export async function initReminder() {
  try {
    // 原生壳（Capacitor）的 WebView origin 主机名同样是 localhost，所以还必须排除 isNative：
    // 真机 APK 永远走真实插件，不能因 URL 参数或残留标记落进内存 stub（否则提醒静默不调度）。
    if (isE2EAllowedOrigin() && !isNative) {
      e2eMode = window.localStorage.getItem(E2E_KEY) === '1';
    } else {
      // 生产源/原生壳不认 localStorage 里可能残留的旧 E2E 标记，并顺手清掉
      e2eMode = false;
      try { window.localStorage.removeItem(E2E_KEY); } catch (_) { /* ignore */ }
    }
  } catch (_) {
    e2eMode = false;
  }
  if (e2eMode) {
    // 供 Playwright 断言：调度/取消记录 + 当前 stub 中"已调度"的通知 id
    window.__reminderTestLog = {
      scheduled: testLog.scheduled,
      canceled: testLog.canceled,
      get pendingIds() { return [...stubPending.keys()]; },
    };
    return;
  }
  // 先等 vendor 链就绪,再同步取插件实例 —— getLocalNotifications 是同步函数,
  // 插件对象(thenable)绝不进 Promise 链(见 notify.js 的 2026-10-02 事故注释)
  await ensureCapacitorLoaded();
  pluginInstance = getLocalNotifications();
  if (!pluginInstance) return; // 网页：全 no-op
  await ensureChannel();

  // 行为埋点：通知真的弹出时记一条。
  // ⚠️ 硬限制：`localNotificationReceived` 只在 App **前台**时回调；后台/进程被杀时
  //    由系统直接弹，JS 拿不到 —— 那部分「提醒真的响了」统计不到（已在交付说明列明）。
  // 不对插件返回的 handle 做 await（铁律八：插件代理是 thenable，只能 await 它的方法返回值；
  // 这里连 handle 都不 await，只挂一个静默 catch 防 unhandled rejection）。
  try {
    const h = pluginInstance.addListener('localNotificationReceived', () => {
      track('reminder_fired');
    });
    if (h && typeof h.catch === 'function') h.catch(() => {});
  } catch (err) {
    console.warn('[reminder] 绑定通知回调失败（不影响提醒本身）:', err && err.message);
  }
}

/** 建通知渠道（安卓 O+ 必需；importance HIGH = 响铃 + 弹出） */
async function ensureChannel() {
  if (!pluginInstance || channelReady) return;
  try {
    await pluginInstance.createChannel({
      id: CHANNEL_ID,
      name: '到点提醒',
      description: '待办设置的提醒时间到了',
      importance: 4, // High：响铃 + 弹出（前台也弹由系统 heads-up 决定）
      visibility: 1, // Public：锁屏可见
      vibration: true,
    });
    channelReady = true;
  } catch (err) {
    console.warn('[reminder] 创建通知渠道失败（首次调度时会重试）:', err.message);
  }
}

/**
 * 提醒健康检查（原生）：通知总开关/运行时权限、todo-due 子渠道是否被系统关闭、精确闹钟状态。
 * 任何一项系统侧不可用都会导致「App 看起来正常但到点不响」，UI 据此提前警告。
 * 注意：只 await 插件方法调用的返回值（铁律八），不把插件代理对象放进 Promise 链。
 */
export async function checkReminderHealth() {
  if (e2eMode) {
    return {
      mode: 'e2e',
      pluginAvailable: true,
      notificationsEnabled: true,
      permission: 'granted',
      channelState: 'enabled',
      exactAlarm: 'granted',
    };
  }
  if (!pluginInstance) {
    return {
      mode: isNative ? 'native' : 'web',
      pluginAvailable: false,
      notificationsEnabled: null,
      permission: 'unknown',
      channelState: 'unknown',
      exactAlarm: 'unknown',
    };
  }
  await ensureChannel();

  let enabledRes = null;
  let permRes = null;
  let channelsRes = null;
  let exactRes = null;
  try {
    if (typeof pluginInstance.areEnabled === 'function') enabledRes = await pluginInstance.areEnabled();
  } catch (_) { /* 老平台/插件差异：按未知处理，不误报 */ }
  try {
    if (typeof pluginInstance.checkPermissions === 'function') permRes = await pluginInstance.checkPermissions();
  } catch (_) { /* ignore */ }
  try {
    if (typeof pluginInstance.listChannels === 'function') channelsRes = await pluginInstance.listChannels();
  } catch (_) { /* Android 8 以下无渠道 API → unknown */ }
  try {
    if (typeof pluginInstance.checkExactNotificationSetting === 'function') {
      exactRes = await pluginInstance.checkExactNotificationSetting();
    }
  } catch (_) { /* ignore */ }

  const permission = permRes
    && (permRes.display === 'granted' || permRes.display === 'denied' || permRes.display === 'prompt')
    ? permRes.display
    : 'unknown';
  let notificationsEnabled = null;
  if (enabledRes && typeof enabledRes.value === 'boolean') {
    notificationsEnabled = enabledRes.value;
  } else if (permission === 'denied' || permission === 'prompt') {
    notificationsEnabled = false;
  }
  const channelState = classifyReminderChannel(channelsRes && channelsRes.channels, CHANNEL_ID);
  const exactAlarm = exactRes && exactRes.exact_alarm === 'denied'
    ? 'denied'
    : (exactRes && exactRes.exact_alarm === 'granted' ? 'granted' : 'unknown');

  return {
    mode: 'native',
    pluginAvailable: true,
    notificationsEnabled,
    permission,
    channelState,
    exactAlarm,
  };
}

/**
 * 有本机未来提醒、但当前系统状态会让通知静默失效时，启动/回前台提示一次（每会话一次）。
 * 渠道被关时旧版 App 完全不提示，用户以为设好了；这里至少把「不会响」和开启路径说清楚。
 */
export async function warnIfRemindersBlocked(todos, myUserId, options = {}) {
  if (e2eMode) return;
  if (healthNoticeShown && !(options && options.force)) return;
  const list = Array.isArray(todos) ? todos : [];
  const now = new Date();
  if (!list.some((t) => shouldScheduleReminder(t, myUserId, now))) return;
  const health = await checkReminderHealth();
  const msg = reminderHealthMessage(health);
  if (!msg) return;
  healthNoticeShown = true;
  showToast(msg, { urgent: true, duration: 6000 });
}

/** 精确闹钟权限是否被系统/用户关闭（关时显式降级为 inexact，避免插件突然拉起系统设置页） */
async function isExactAlarmDenied() {
  if (!pluginInstance || typeof pluginInstance.checkExactNotificationSetting !== 'function') return false;
  try {
    const res = await pluginInstance.checkExactNotificationSetting();
    return !!(res && res.exact_alarm === 'denied');
  } catch (_) {
    return false;
  }
}

/**
 * 通知权限/系统总开关是否不可用。不可用时返回 'notifications_disabled'，否则 null。
 * 为什么必须在调用 schedule 之前查：插件 schedule() 在 POST_NOTIFICATIONS 未授予时
 * 会先 requestPermissionForAlias 弹系统权限框（且调用结果变成 {display:'denied'} 而不是
 * 调度结果）。若不拦，冷启动/回前台的强制重排也会突然弹权限框，保存提示还会被系统框
 * 盖住并超时消失 —— 所以未授权时直接跳过插件调用，由健康检查/保存反馈告诉用户。
 */
async function notificationBlockedReason() {
  if (!pluginInstance) return 'notifications_disabled';
  let enabled = null;
  let permission = 'unknown';
  try {
    if (typeof pluginInstance.areEnabled === 'function') {
      const res = await pluginInstance.areEnabled();
      if (res && typeof res.value === 'boolean') enabled = res.value;
    }
  } catch (_) { /* 老平台/插件差异：按未知处理 */ }
  try {
    if (typeof pluginInstance.checkPermissions === 'function') {
      const res = await pluginInstance.checkPermissions();
      if (res && (res.display === 'granted' || res.display === 'denied' || res.display === 'prompt')) {
        permission = res.display;
      }
    }
  } catch (_) { /* ignore */ }
  if (enabled === false || permission === 'denied' || permission === 'prompt') {
    return 'notifications_disabled';
  }
  return null;
}

/** 把插件 reject 的 error 映射成保存反馈可识别的 reason */
function classifyScheduleError(err) {
  const msg = String((err && err.message) || err || '');
  const code = String((err && err.code) || '');
  if (code === 'OS-PLUG-LNOT-0005' || /notifications are not enabled/i.test(msg)) {
    return 'notifications_disabled';
  }
  if (code === 'OS-PLUG-LNOT-0018' || /exact alarm/i.test(msg)) {
    return 'exact_alarm_denied';
  }
  return 'schedule_failed';
}

/**
 * 调度一条到点提醒（原生：AlarmManager；E2E：内存 stub）。
 * @param {Object} todo camelCase 待办（须带 reminderAt）
 * @returns {Promise<{ok:boolean, scheduled:boolean, reason:string|null, warning:string|null}>}
 *   ok=false 且 scheduled=true 的典型场景：渠道被系统关闭（闹钟仍会登记，但通知会被系统丢弃）
 */
export async function scheduleTodoReminder(todo) {
  if (!todo || !todo.reminderAt) {
    return { ok: false, scheduled: false, reason: 'invalid_time', warning: null };
  }
  const at = new Date(todo.reminderAt);
  if (!Number.isFinite(at.getTime()) || at.getTime() <= Date.now()) {
    return { ok: false, scheduled: false, reason: 'invalid_time', warning: null }; // 过去时刻不调度（过期不补弹）
  }
  const id = notificationIdFor(todo.id);
  if (!id) return { ok: false, scheduled: false, reason: 'invalid_time', warning: null };

  if (e2eMode) {
    testLog.scheduled.push({ id, todoId: todo.id, at: todo.reminderAt });
    stubPending.set(id, at.getTime());
    return { ok: true, scheduled: true, reason: null, warning: null };
  }
  if (!pluginInstance) {
    return { ok: false, scheduled: false, reason: 'plugin_unavailable', warning: null };
  }
  try {
    const blocked = await notificationBlockedReason();
    if (blocked) {
      return { ok: false, scheduled: false, reason: blocked, warning: null };
    }
    await ensureChannel();
    const exactDenied = await isExactAlarmDenied();
    const notification = {
      id,
      title: '待办提醒',
      body: (todo.text || '').slice(0, 80),
      channelId: CHANNEL_ID,
      smallIcon: 'ic_stat_icon',
      // 品牌樱粉，与 capacitor.config.json 的 LocalNotifications.iconColor 一致
      iconColor: '#e884a8',
      // allowWhileIdle：Doze 深度休眠下也按点触发（原生插件映射 setExactAndAllowWhileIdle）
      schedule: { at, allowWhileIdle: true },
    };
    // 精确闹钟权限被关：显式选择非精确调度（插件此时不会拉起系统设置页），
    // 仍用 setAndAllowWhileIdle 兜底（可能延迟但不会完全丢），把降级通过 warning 带回 UI。
    if (exactDenied) notification.isExactNotification = false;
    const res = await pluginInstance.schedule({ notifications: [notification] });
    const pluginWarned = !!(res && res.warning);
    return {
      ok: true,
      scheduled: true,
      reason: null,
      warning: (exactDenied || pluginWarned) ? 'inexact' : null,
    };
  } catch (err) {
    const reason = classifyScheduleError(err);
    console.warn('[reminder] 调度失败:', (err && err.message) || err);
    return { ok: false, scheduled: false, reason, warning: null };
  }
}

/**
 * 取消一条待办已调度的提醒（完成/删除/清除提醒时调用；对账路径经 planReminderSync 批量取消）。
 */
export async function cancelTodoReminder(todoId) {
  const id = notificationIdFor(todoId);
  if (!id) return;
  if (e2eMode) {
    if (stubPending.has(id)) {
      testLog.canceled.push({ id, todoId });
      stubPending.delete(id);
    }
    return;
  }
  if (!pluginInstance) return;
  try {
    await pluginInstance.cancel({ notifications: [{ id }] });
  } catch (err) {
    console.warn('[reminder] 取消调度失败:', err && err.message);
  }
}

/**
 * 全量对账（多退少补）：把本机已调度通知与当前数据对齐。
 * 挂点（覆盖所有数据变化路径，见 reminder-logic.planReminderSync 的幂等保证）：
 *   · app.js applyServerTodoList（整份拉取落地的唯一出口：首次/对账/回前台）—— forceReschedule
 *   · app.js handleAppVisibility 回前台（断网也能强制重排本机已有列表）
 *   · realtime.js todos INSERT/UPDATE/DELETE（对方操作 + 本端回声）
 *   · 保存提醒成功后（flushReminderSync 立即对账并返回真实结果）
 *   · 完成/删除/恢复等列表变化后（取消/恢复提醒）
 *
 * @param {Array<Object>} todos 当前全量待办（camelCase）
 * @param {string|null} myUserId 本机用户 id（范围命中判断）
 * @param {{forceReschedule?:boolean}} [options]
 */
export function syncReminders(todos, myUserId, options = {}) {
  if (e2eMode) testLog.syncCount++;
  if (!canSync()) return; // 网页（非钩子）或原生插件未就绪：no-op
  enqueueRequest(todos, myUserId, options);
  clearTimeout(syncTimer);
  syncTimer = setTimeout(() => {
    syncTimer = null;
    startSyncLoop();
  }, SYNC_DEBOUNCE_MS);
}

/** 把一次对账请求放入队列；新快照覆盖旧快照（但对账中不并发执行，见 startSyncLoop） */
function enqueueRequest(todos, myUserId, options = {}, waiter = null) {
  const snapshot = Array.isArray(todos) ? todos.slice() : [];
  const forceReschedule = !!(options && options.forceReschedule);
  if (!pendingRequest) {
    pendingRequest = {
      todos: snapshot,
      myUserId: myUserId || null,
      forceReschedule,
      waiters: [],
    };
  } else {
    pendingRequest.todos = snapshot;
    pendingRequest.myUserId = myUserId || null;
    pendingRequest.forceReschedule = pendingRequest.forceReschedule || forceReschedule;
  }
  if (waiter) pendingRequest.waiters.push(waiter);
}

/** 单飞执行所有排队请求：同一时刻只跑一个 doSync，避免旧快照的取消/调度互相覆盖 */
function startSyncLoop() {
  if (activeSyncPromise) return activeSyncPromise;
  activeSyncPromise = (async () => {
    while (pendingRequest) {
      const req = pendingRequest;
      pendingRequest = null;
      let outcome;
      try {
        outcome = await doSync(req.todos, req.myUserId, { forceReschedule: req.forceReschedule });
      } catch (err) {
        console.warn('[reminder] 对账异常:', (err && err.message) || err);
        outcome = { results: new Map(), error: err };
      }
      for (const waiter of req.waiters) {
        try { waiter(outcome); } catch (_) { /* 等待方自己处理 */ }
      }
    }
  })().finally(() => { activeSyncPromise = null; });
  return activeSyncPromise;
}

/**
 * 立即对账并等待完成，返回 focusTodoId 的真实调度结果（供保存提醒后的反馈使用）。
 * 不走 300ms 防抖；会合并同一轮排队的最新快照（仍由单飞队列串行执行）。
 * @returns {Promise<{ok:boolean, scheduled:boolean, reason:string|null, warning:string|null, health:Object}>}
 */
export async function flushReminderSync(todos, myUserId, options = {}) {
  const focusTodoId = options && options.focusTodoId ? options.focusTodoId : null;
  if (!canSync()) {
    const health = await checkReminderHealth();
    return composeOutcome({ results: new Map() }, focusTodoId, health, null);
  }
  clearTimeout(syncTimer);
  syncTimer = null;
  const rawOutcome = await new Promise((resolve) => {
    enqueueRequest(todos, myUserId, options, resolve);
    startSyncLoop();
  });
  const health = await checkReminderHealth();
  return composeOutcome(rawOutcome, focusTodoId, health, rawOutcome && rawOutcome.error);
}

/** 把「单条调度结果 + 当前系统健康快照」合成最终反馈（渠道关闭时即使 schedule 成功也算不可送达） */
function composeOutcome(rawOutcome, focusTodoId, health, error) {
  const results = rawOutcome && rawOutcome.results;
  const base = (results && results.get(focusTodoId))
    || { ok: false, scheduled: false, reason: 'not_scheduled', warning: null };
  const issues = reminderHealthIssues(health);
  let reason = base.reason || null;
  // 调度本身没有显式失败时，用系统健康检查补足真实原因（渠道被系统关闭时插件不会报错）
  if (!reason && base.ok) {
    if (issues.includes('plugin_unavailable')) reason = 'plugin_unavailable';
    else if (issues.includes('notifications_disabled')) reason = 'notifications_disabled';
    else if (issues.includes('channel_disabled')) reason = 'channel_disabled';
  } else if (reason === 'not_scheduled') {
    if (issues.includes('plugin_unavailable')) reason = 'plugin_unavailable';
    else if (issues.includes('notifications_disabled')) reason = 'notifications_disabled';
    else if (issues.includes('channel_disabled')) reason = 'channel_disabled';
  }
  if (error && !reason) reason = 'schedule_failed';
  let warning = base.warning || null;
  if (!warning && (base.ok || base.scheduled) && issues.includes('exact_alarm_denied')) {
    warning = 'inexact';
  }
  return {
    ok: !reason && !!base.ok,
    scheduled: !!base.scheduled,
    reason: reason || null,
    warning: warning || null,
    health,
  };
}

/**
 * 取消全部本机已调度的提醒（环境切换前调用，见 env-switch.js）。
 *
 * 不走 syncReminders 的防抖对账——切换会立即 reload，300ms 防抖窗口内的取消
 * 会随页面销毁丢失，留下「属于另一环境的提醒继续弹」的脏状态。直接 getPending + cancel。
 * await 的都是插件方法的返回值（铁律八合规）；网页非原生为 no-op（本就没有 OS 级提醒）。
 */
export async function cancelAllReminders() {
  if (e2eMode) {
    const ids = [...stubPending.keys()];
    stubPending.clear();
    testLog.canceled.push(...ids.map((id) => ({ id, todoId: null, viaSync: false })));
    return;
  }
  if (!pluginInstance) return;
  try {
    const { notifications } = await pluginInstance.getPending();
    if (notifications && notifications.length) {
      await pluginInstance.cancel({ notifications: notifications.map((n) => ({ id: n.id })) });
    }
  } catch (err) {
    console.warn('[reminder] 取消全部提醒失败（已忽略，切回后对账自愈）:', err && err.message);
  }
}

async function doSync(todos, myUserId, options = {}) {
  let pendingNotifications;
  if (e2eMode) {
    pendingNotifications = [...stubPending].map(([id, at]) => ({ id, schedule: { at: new Date(at) } }));
  } else {
    if (!pluginInstance) return { results: new Map() };
    const { notifications } = await pluginInstance.getPending();
    pendingNotifications = notifications || [];
  }
  const plan = planReminderSync(
    pendingNotifications,
    todos,
    myUserId,
    new Date(),
    { forceReschedule: !!(options && options.forceReschedule) }
  );
  if (plan.toCancel.length) {
    if (e2eMode) {
      for (const id of plan.toCancel) {
        stubPending.delete(id);
        testLog.canceled.push({ id, todoId: null, viaSync: true });
      }
    } else {
      await pluginInstance.cancel({ notifications: plan.toCancel.map((id) => ({ id })) });
    }
  }
  const results = new Map();
  for (const item of plan.toSchedule) {
    const todo = todos.find((t) => notificationIdFor(t.id) === item.id);
    if (!todo) continue;
    if (e2eMode) {
      testLog.scheduled.push({ id: item.id, todoId: todo.id, at: todo.reminderAt, viaSync: true });
      stubPending.set(item.id, item.at.getTime());
      results.set(todo.id, { ok: true, scheduled: true, reason: null, warning: null });
    } else {
      const result = await scheduleTodoReminder(todo);
      results.set(todo.id, result);
    }
  }
  return { results };
}
