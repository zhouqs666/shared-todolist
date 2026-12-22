/**
 * 主页入口（V2 / PWA + Supabase 版）
 *
 * 改造点（相对 V1）：
 *   - 登录态：fetch /api/me → auth.getCurrentUser()（基于 Supabase session）
 *   - 数据访问：api.* → db.*（直连 Supabase，无后端）
 *   - 实时：initSocket → initRealtime（Supabase Realtime postgres_changes）
 *   - 自我回声：服务端不再排除 sender，前端用 id 幂等去重
 *
 * 保留：所有 UI、CSS、动画、主题、state 形状、todo 字段名。
 */

import { db } from './db.js';
import { auth } from './auth.js';
import { formatRelativeTime } from './utils.js';
import { buildTodoLayout } from './timeline.js';
import {
  getTodos,
  setTodos,
  sortTodos,
  setRenderFn,
  setOnlineFn,
  setCompleteFn,
  notifyCompleted,
  beginToggle,
  endToggle,
  getInFlightIntent,
  getStickers,
  setStickers,
  addOrUpdateSticker,
  markTodoRemoved,
  unmarkTodoRemoved,
} from './state.js';
import { initRealtime, initPresence, initCommentRealtime } from './realtime.js';
import { initTheme } from './theme.js';
import { initNotify, requestPermission, isNative } from './notify.js';
// 到点提醒：调度核心 ./reminder.js（渠道/调度/取消/对账/健康检查），纯逻辑在 ./reminder-logic.js（有单测）
import {
  initReminder,
  syncReminders,
  reminderUiEnabled,
  flushReminderSync,
  checkReminderHealth,
  warnIfRemindersBlocked,
} from './reminder.js';
import {
  QUICK_OPTIONS,
  quickOptionAt,
  formatReminderTime,
  isReminderExpired,
  scopeForViewer,
  reminderSaveMessage,
  reminderHealthMessage,
} from './reminder-logic.js';
import { initMessages, refreshNotes, onNoteAdded, onNoteRemoved, onNoteUpdated } from './messages.js';
import { initReactions, refreshReactions, renderReactions, onReactionAdded, onReactionRemoved } from './reactions.js';
// 待办留言板（F-04 升级：单条完成备注 → 双人平铺留言 + 回复），纯逻辑在 ./comment-logic.js（有单测）
import {
  initComments,
  refreshComments,
  renderCommentBadge,
  getCommentCount,
  openCommentSheet,
  commentsTablesReady,
  onCommentAdded,
  onCommentUpdated,
  onCommentRemoved,
  onCommentLikeAdded,
  onCommentLikeRemoved,
} from './comments.js';
import { pickImage, pickImageFromCamera, pickImages, uploadTodoImage } from './image-utils.js';
import { checkForUpdate, setUpdateSupabase, notifyAppReady, getCurrentBundleInfo, getTotalUpdateCount } from './update.js';
// App 内 APK 更新（原生壳更新）：先查壳更新，无壳更新才回落 bundle 热更新
import { checkNativeUpdate, showNativeUpdatePanel, setApkUpdateSupabase, bindForegroundCheck } from './apk-update.js';
import { supabase } from './supabase.js';
// 行为埋点（阶段 0）：全项目唯一上报入口 track()，fire-and-forget，绝不 await（见 track.js 头注释）
import { track } from './track.js';
import { showToast } from './toast.js';
import { rollRarity, isHidden, applyRarity, celebrateRarity, onRollRarity, getStickerName, starLabel, isSelfStarEcho } from './blindbox.js';
import { initStickerBook, handleStickerUnlocked, setPendingReveals, addPendingReveal } from './sticker-book.js';
// 【成就 F-21 · 2026-12-15 暂停接入】整条 import 注释保留，测试环境不加载成就模块。
// 恢复时把下面这行解开，并同步解开本文件里另外三处（initAchievements / disposeAchievements /
// scheduleAchievementSync）以及 sticker-book.js、index.html、db.js 里的同名标记。
// import { initAchievements, scheduleAchievementSync, disposeAchievements } from './achievements.js';
// 你们的花（bloom.js）：顶栏迷你花 + 全屏花房。独立模块，不依赖成就。
// 入账钩子：新建/完成待办成功且通过竞态保护后由服务端 RPC 入账（登录入账在 initBloom 内）。
import { initBloom, bloomOnTodoCreated, bloomOnTodoCompleted } from './bloom.js';
// 图片全屏预览（lightbox）已从本文件拆出到 ./lightbox.js（技术清单第8条：app.js 过长）
// 通过 handlers 注入 attachImageToTodo / removeImageFromTodo，避免与 db/state 形成紧耦合
import { openImageLightbox } from './lightbox.js';
// 纪念日模块（在一起天数 + 倒计时面板）已拆出到 ./anniversary.js（技术清单第8条）
import { renderAnniversary, toggleAnniversaryPanel } from './anniversary.js';
// 待办操作菜单 + 退出确认 action sheet 已拆出到 ./action-sheet.js（技术清单第8条）
// 业务回调（onEdit/onComments/onAddImage/onDelete/onConfirm/onLongPress）通过参数注入
import {
  showTodoMenu,
  showImageSourceChooser,
  showLogoutConfirm,
  showAccountMenu,
  bindLongPressLogout,
  ICONS,
} from './action-sheet.js';
// 回收站（软删除 UI 层）：恢复 / 永久删除
import { initTrash, openTrash } from './trash.js';
// 离线写入队列（MVP：仅 addTodo 离线暂存 + 联网重放）
import { getOfflineQueue, removeOfflineOp, enqueueOffline, isOfflineError } from './offline-queue.js';
// 完成庆祝特效（撒花/贴纸解锁/远端反应脉冲）已拆出到 ./confetti-effects.js（技术清单第8条）
// 【D1，2026-10-05】完成时隐藏款专属表现（专属文案/粒子叠加/卡片光环）已删除 —— 完成回归普通路径
import {
  celebrateCompletion,
  onStickerUnlockedView,
  celebrateStarUpgradeView,
  pulseTodoOnRemoteReaction,
} from './confetti-effects.js';
// 开出卡片（抽卡式揭晓，D7 三入口之一：本端开出）：解锁完成后弹卡，惊喜集中到开出时刻
import { playSelf as revealPlaySelf } from './reveal-card.js';
// 双环境切换（2026-10-06）：长按头像 → 账号菜单「切换环境」+ 测试环境角标
import { requestEnvSwitch, applyEnvBadges } from './env-switch.js';

let currentUser = null;
/** @type {Object<string, string>} userId → displayName 映射（从 profiles 表拿） */
let userMap = {};
// 欢迎动画内存锁：同一次页面会话内防止重复播放
let welcomePlaying = false;

const meEl = document.getElementById('me');
const todoInput = document.getElementById('todoInput');
const addBtn = document.getElementById('addBtn');
const todoListEl = document.getElementById('todoList');
const offlineBar = document.getElementById('offlineBar');
const loadingBar = document.getElementById('loadingBar');
const fabBtn = document.getElementById('fabBtn');
const addPanel = document.getElementById('addPanel');
const addOverlay = document.getElementById('addOverlay');
const attachBtn = document.getElementById('attachBtn'); // 添加面板的"预挂图"按钮

// 预挂图：用户在添加面板里选好的图（提交时才上传）。null=无预挂图。
let pendingImage = null;

// ===== 加载进度条 =====
let loadingTimer = null;
function showLoading() {
  clearTimeout(loadingTimer);
  loadingBar.classList.remove('loading-bar--done');
  loadingBar.classList.add('loading-bar--active');
}
function hideLoading() {
  loadingBar.classList.remove('loading-bar--active');
  loadingBar.classList.add('loading-bar--done');
  loadingTimer = setTimeout(() => {
    loadingBar.classList.remove('loading-bar--done');
  }, 600);
}

// ===== 全量列表拉取的「代」闸 + 订阅对账（v2.7.75）=====
// 为什么需要代闸：启动后会有多次全量拉取可能并发（启动首拉、订阅确认对账、回前台重拉）。
// 若不设闸，**先发出的旧快照可能后到达并覆盖掉更新的那一份** —— 表现为列表回退到几秒前的状态。
let listFetchSeq = 0;
let listAppliedSeq = 0;

/**
 * 发起一次全量拉取但**不落地**（请求立刻发出，落地时机由调用方决定）。
 * 拆成「发起/落地」两段是为了同时满足两件冲突的诉求：
 *   · 首屏要快 → 请求必须在 init 早期就发出（不能等 auth / notify）；
 *   · 首屏要正确 → 结果必须在 setRenderFn(render) 注册**之后**才落地，
 *     否则 setTodos 那一刻没有渲染订阅者，列表会白着。
 */
function beginTodoListFetch() {
  const seq = ++listFetchSeq;
  const promise = db.listTodos();
  promise.catch(() => {}); // 兜住「等待期间」的 rejection，避免 unhandled rejection
  // 记住发起时的「已应用事件数」，供 applyTodoListFetch 判断这份快照有没有被事件超越
  const eventSeq = realtimeCh && realtimeCh.getTodoEventSeq ? realtimeCh.getTodoEventSeq() : 0;
  return { seq, promise, eventSeq };
}

/**
 * 把「服务端全量列表」落地 —— 但**保留本地尚未同步的离线待办**（id 前缀 `offline-`）。
 *
 * 为什么要单独包一层（2026-09-17，CODE-REVIEW 维度 B 的「整份 setTodos 覆盖本地状态」）：
 * 离线新增的条目只存在于本机队列（还没拿到服务端 id），服务端列表里当然没有它 ——
 * 任何一次整份替换都会把它抹掉。而整份替换的触发点不止一处（首次加载、回前台、断线重连），
 * 于是「离线添加一条 → 切后台再回来 → 那条凭空消失」（数据其实还在 localStorage 队列里，
 * 但用户视角就是丢了，最可能的反应是再手打一遍 → 制造重复条目）。
 * 放在这个**唯一出口**上做保留，而不是指望每个调用方记得 —— 与 state.setTodos 过滤墓碑同源。
 *
 * 残留的已知边界：启动基线那一次（不带 skipIfEventsLanded）落地时，若本端刚乐观新增
 * 且服务端已提交、而快照早于该次提交，这条会被短暂抹掉 —— 随后由 Realtime 回声补回；
 * 若回声也已消费，则在下一次同步（回前台 / 重连）时恢复。影响是瞬时显示，不丢数据。
 * （对账路径已由 applyTodoListFetch 的 skipIfEventsLanded 闸挡住这类回退。）
 */
function applyServerTodoList(serverTodos) {
  // 注释里说的「保留本地待同步项」仅针对 `offline-` 前缀的条目：
  // 服务端 id 是 UUID、不可能带这个前缀，所以这里只需按前缀筛，不必再和服务端列表比对
  // （早先写过一个 `!serverIds.has(t.id)` 条件是恒真的死条件，已删）。
  const serverIds = new Set(serverTodos.map((t) => t.id));
  const stillPending = getTodos().filter((t) => t.id.startsWith('offline-') && !serverIds.has(t.id));
  setTodos(sortTodos([...serverTodos, ...stillPending]));
  // 到点提醒对账：这里是「整份拉取落地」的唯一出口（首次加载 / 回前台重拉 / 断线对账），
  // 每次落地后把本机已调度通知与最新数据对齐（多退少补，幂等）。realtime 事件路径另有挂点。
  // forceReschedule：插件 getPending() 只读本地记录、不核实 AlarmManager；系统/OEM 清掉闹钟后
  // 记录仍在会让常规对账误判「已排好」而永不重排 —— 冷启动/回前台等完整拉取时强制重排。
  const myId = currentUser && currentUser.id;
  syncReminders(getTodos(), myId, { forceReschedule: true });
  warnIfRemindersBlocked(getTodos(), myId).catch(() => {});
}

/**
 * 把一次拉取的结果落地（带「代」闸：只有比已落地更新的一次才允许写入）。
 * 不设闸的话，**先发出的旧快照可能后到达并覆盖掉更新的那一份**（列表回退几秒前的状态）。
 *
 * @param {{seq:number,promise:Promise,eventSeq:number}} fetch beginTodoListFetch 的返回值
 * @param {{skipIfEventsLanded?:boolean}} opts
 *        skipIfEventsLanded：本次拉取期间若有 Realtime 事件落地就**放弃整份替换**。
 *        用于「对账」路径（回前台 / 断线重连）。为什么必须有这道闸：拉取快照取的是
 *        「请求发出那一刻」的服务端状态，而事件可能在之后落地 —— 整份替换会把它们回退。
 *        实测踩过：对端刚置顶的待办被一次对账抹掉，E2E「对端不刷新就看到置顶章」红灯。
 *        放弃替换是保守选择：本地保持现状，下一次同步再对齐，绝不会「看着数据回退」。
 *        ⚠️ 启动基线**不能**带这道闸 —— 它的顺序由 realtime.js 的事件缓冲保证
 *        （先落基线、再重放事件）；跳过它会让首屏变空列表。
 * @returns {Promise<Array|null>} 列表；被任一道闸丢弃时返回 null
 */
function applyTodoListFetch({ seq, promise, eventSeq }, { skipIfEventsLanded = false } = {}) {
  return promise.then((todos) => {
    if (seq < listAppliedSeq) return null;
    if (skipIfEventsLanded && realtimeCh && realtimeCh.getTodoEventSeq
        && realtimeCh.getTodoEventSeq() !== eventSeq) {
      console.warn('[sync] 拉取期间有新事件落地，放弃本次整份替换以免回退更新的数据');
      return null;
    }
    listAppliedSeq = seq;
    applyServerTodoList(todos);
    return todos;
  });
}

/** 发起并落地一次全量拉取（订阅对账 / 回前台重拉用 —— 这类场景需要「不被事件超越」保护） */
async function refreshTodoList() {
  return applyTodoListFetch(beginTodoListFetch(), { skipIfEventsLanded: true });
}

let reconciling = false;

/**
 * 留言板的 Realtime 频道（懒建立：**确认两张表可读之后**才订，2026-10-09 实测教训）。
 * 为什么必须懒：向服务端订阅一张**不存在**的表，频道会报 SUBSCRIBED 却一条事件都不投递 ——
 * 连 todos 的置顶/完成都收不到（同频道其它表全哑）。所以留言单独一个频道 + 表就绪后才建，
 * 让"迁移未应用"的窗口期只影响留言自己，不连累主频道。详见 realtime.js 的 initCommentRealtime。
 */
let commentCh = null;
function ensureCommentRealtime() {
  if (commentCh || !commentsTablesReady()) return;
  commentCh = initCommentRealtime({
    onCommentAdded,
    onCommentUpdated,
    onCommentRemoved,
    onCommentLikeAdded,
    onCommentLikeRemoved,
  });
}

/**
 * 断线重连 / 回前台后的对账：把「收不到事件的那段窗口」里对方做的变更补回来。
 *
 * 背景（为什么必须有这一步）：Supabase Realtime 的复制槽在客户端连上时才建立，
 * **不重放历史**。所以「断线期间」对方的操作本端全部丢失：
 *   · todos 有回前台重拉兜底
 *   · 但**留言与表情原先只在冷启动拉一次**，断了就永久漏 ——
 *     表现是「对方写的悄悄话铃铛一直不亮」「对方贴的爱心不显示」。
 *
 * ⚠️ **为什么不在冷启动（首次订阅）时也调它**（2026-09-17 实测教训）：
 * 这里对 todos 是**整体替换**。冷启动时它在订阅确认后 ~2-3 秒执行，而那一刻
 * 正是用户/对方开始操作的时刻 —— 实测直接踩中：对端刚置顶的待办被这次对账
 * 用「更早的旧快照」覆盖回去，于是「对端不刷新就看到置顶章」这条 E2E 红了。
 * 换句话说：**补拉不能覆盖掉刚刚由 Realtime 落地的更新**。
 *   冷启动的漏事件窗口由「先订阅再拉取」的**顺序**来收敛（窗口从「auth+profiles+
 *   notify+reactions 串行那么长」缩到「fetch 快照 → 复制槽建立」的亚秒级），
 *   不需要也不该用一次整体替换去补；残留的亚秒窗口由回前台/重连的对账兜底。
 */
async function reconcileRemoteState() {
  if (reconciling) return;
  reconciling = true;
  try {
    try {
      await refreshTodoList();
    } catch (e) {
      console.warn('[sync] 对账待办失败:', e && e.message);
    }
    // 留言/表情只在冷启动拉过一次，断线期间的会永久漏，这里必须补拉
    await refreshNotes();
    await refreshReactions();
    await refreshComments();
    // 表当初不可读（迁移未应用）→ 留言频道没建；现在能读了就补上
    ensureCommentRealtime();
    render(getTodos()); // 表情与留言徽标都是 render() 里按卡片绘制的，补拉后要重绘
  } finally {
    // 必须 finally：否则中途抛错会让 reconciling 永远为 true，此后所有对账都被静默跳过
    reconciling = false;
  }
}

// ===== 启动 =====
(async function init() {
  // 主题先初始化（不依赖任何数据/网络，越早越好，避免用户感知延迟）
  initTheme();

  // 更新完成欢迎动画：检测当前是否热更新 bundle（非 APK 壳内置），
  // 是就播欢迎动画。不依赖 localStorage（bundle 切换时 localStorage 不共享）。
  showUpdateWelcomeIfPending();

  // 更新检查（仅原生 App 生效，浏览器 no-op）：
  // 先查壳（APK）更新——有新版弹面板，本会话跳过 bundle 热更新（新 APK 自带最新前端）；
  // 无壳更新 / 用户点「稍后再说」→ 回落 bundle 热更新（原逻辑不变）。
  // 两条流程独立：壳更新拦截时跳过 bundle，壳更新未触发时热更新照常跑。
  setUpdateSupabase(supabase);
  setApkUpdateSupabase(supabase);
  bindForegroundCheck(); // 前台切回时检查壳更新（60s 节流）
  setTimeout(async () => {
    try {
      const nativeUpdate = await checkNativeUpdate();
      if (nativeUpdate) {
        // checkNativeUpdate 内部已显示顶栏呼吸图标 + 绑定点击
        // 非强制：等用户点；强制：自动弹面板
        if (nativeUpdate.isForce) {
          showNativeUpdatePanel(nativeUpdate);
        }
        // 壳更新时跳过热更新（新 APK 自带最新 bundle）
        return;
      }
    } catch (e) {
      console.warn('[apk-update] 启动检查异常:', e && e.message);
    }
    checkForUpdate().catch((e) => console.warn('[update] 启动检查异常:', e && e.message));
  }, 1800);

  // 启动就绪信号：首次列表已落地 + render 回调已注册（订阅对账要等它，见下）
  let resolveBootReady;
  const bootReady = new Promise((resolve) => { resolveBootReady = resolve; });

  // realtimeCh 声明在模块作用域（模块级函数要用），这里只声明启动期的拉取句柄
  let todosFetch = null;
  let commentsPromise = null;

  // ===== 启动并行化（v2.7.75）=====
  // profiles 与 todos / auth 之间没有依赖（Supabase 客户端自动附带本地 session 的 JWT），
  // 所以它可以最早发出；而 todos 的首次拉取有**顺序约束**（必须晚于订阅，
  // 见下方 ①② ），故不在这里发。
  const profilesPromise = db.listProfiles();
  profilesPromise.catch(() => {}); // 未登录时会 401，属预期（下面 user 为 null 就跳登录页）

  let reactionsPromise = null;
  try {
    const user = await auth.getCurrentUser();
    if (!user) {
      window.location.href = '/login.html';
      return;
    }
    currentUser = user;
    renderMe();

    // ===== 建立 Realtime 订阅（todos / daily_notes / reactions / stickers 四表）=====
    // ① ⚠️ 位置约束（2026-09-17 实测）：必须在 auth 之后。
    //     postgres_changes 走 RLS 过滤 —— socket 上若还没有 JWT，订阅会**报成功**
    //     却一条事件都收不到（静默失效）。实测症状：对端置顶后本端 10s 内毫无反应，
    //     而页面其它功能（REST 拉取）完全正常 —— 因为 REST 会同步读本地 session 的 token，
    //     realtime socket 的鉴权却是异步初始化的。
    // ② 订阅**先于**首次拉取发起：复制槽在 socket 连上时才建立、不重放历史，
    //     所以「先订阅、再拉取」能把漏事件窗口压到最小（原实现是先拉后订阅，窗口更大）。
    realtimeCh = initRealtime({
      getTodos,
      setTodos,
      setOnline: updateOnlineUI,
      notifyCompleted,
      getCurrentUserId: () => currentUser && currentUser.id,
      displayNameOf: (userId) => displayOf(userId).name,
      onNoteAdded,
      onNoteRemoved,
      onNoteUpdated,
      onReactionAdded,
      onReactionRemoved,
      // 待办留言板：对方的留言只更新卡片图标（未读圆点）+ 开着的话追加到列表，
      // 不发系统通知（情感性事件不打断，产品原则）
      onCommentAdded,
      onCommentUpdated,
      onCommentRemoved,
      onCommentLikeAdded,
      onCommentLikeRemoved,
      // 隐藏款揭晓：对方开出的隐藏款首次推来 → 图鉴红点信号 + 待查看卡片（D7-②，
      // 旧的直接弹 Toast 已在批次 3 移除——惊喜的展示移到通知卡里）
      onRarityReveal: handlePartnerRevealPending,
      // 图鉴贴纸解锁：双端同步更新图鉴状态 + 红点 + 撒花
      onStickerUnlocked: handleStickerUnlockedFromRealtime,
      // 图鉴升星（批次 4）：stickers UPDATE（star_level 变化），双端同步 + 对方端提示
      onStickerUpdated: handleStickerUpdatedFromRealtime,
      getInFlightIntent, // 完成切换竞态守卫：丢弃与本端意图相反的陈旧回声
      // 断线重连 → 对账（todos / 留言 / 表情，详见 reconcileRemoteState）
      // ⚠️ **整体对账**只在重连时做，不在冷启动（firstTime=true）时做：冷启动那次
      // 整体替换会用旧快照覆盖掉刚被 Realtime 落地的更新（实测踩过，见 reconcileRemoteState 注释）。
      // 但**留言必须单独补一次**（不是整体对账）：
      // Supabase Realtime 不重放历史，而冷启动/刷新后到订阅就绪之间有 1~3 秒窗口，
      // 期间对方落库的留言永远收不到推送 —— 表现是铃铛一直不亮，直到切后台再回来。
      // 2026-12-07 由 test_note_ceremony 第 4 节实测：刷新后连发两条只收到后一条，
      // 补拉立刻拿到两条。refreshNotes 内部有 noteEventSeq 守卫，
      // 不会覆盖订阅就绪后经 Realtime 收到的新留言。
      onSubscribed: ({ firstTime }) => {
        if (firstTime) {
          bootReady.then(() => refreshNotes()).catch(() => {});
          return;
        }
        bootReady.then(() => reconcileRemoteState()).catch(() => {});
      },
    });

    // ③ 衔接订阅之后立刻发起首次拉取（首屏真正要等的数据），并让 todo 事件先缓冲
    todosFetch = beginTodoListFetch();

    // 表情反应数据与上面并行发出；渲染前才 await（见下方）
    // 必须在 listTodos 渲染前就绪，否则首屏待办会先无表情再补上（闪一下）
    reactionsPromise = initReactions({
      currentUser,
      onRemoteReaction: pulseTodoOnRemoteReaction,
    });

    // 留言板数据同理：并行发出、渲染前 await —— 卡片上的留言徽标（条数/未读圆点）
    // 由 render() 按卡片绘制，晚到会导致徽标"先没有后冒出"（闪一下）。
    // 数据到位后再建留言的 Realtime 频道（懒建立的原因见 ensureCommentRealtime）
    commentsPromise = initComments({
      currentUser,
      getTodos,
      displayOf,
    }).then(() => ensureCommentRealtime());

    // 构建 userId → {displayName, avatar, lastSeenAt} 映射
    // lastSeenAt 用于「对方今天来过」判断 → 触发开场光晕
    try {
      const profiles = await profilesPromise;
      userMap = {};
      profiles.forEach((p) => {
        userMap[p.id] = {
          displayName: p.displayName,
          avatar: p.avatar,
          lastSeenAt: p.lastSeenAt,
        };
      });
    } catch (err) {
      console.error('[app] 加载 profiles 失败:', err);
    }
  } catch (err) {
    console.error('[app] 获取用户信息失败:', err);
    meEl.textContent = '加载失败';
    meEl.classList.remove('topbar__me--placeholder');
    return;
  }

  // 注册渲染与状态回调
  setRenderFn(render);
  setOnlineFn(updateOnlineUI);
  setCompleteFn(handleRemoteCompleted);

  // 添加待办：FAB 默认可用，面板按需展开
  // 随机一条 placeholder 文案（每次进主页换一条，增加一点小惊喜）
  refreshPlaceholder();

  // 核心交互尽早绑定（不依赖通知初始化，避免用户在通知加载期间点击无响应）
  bindEvents();

  // 留言板入口（顶栏铃铛 + 纪念日面板里的「留一句心里话」）必须和 bindEvents 同一批绑定。
  // 修复（2026-12-07）：initMessages 原来排在 initNotify / initReminder / reactions /
  // comments / 首屏列表这五个 await 之后，而 appReady 在它们之前就置了 1 ——
  // 这段间隙（冷启动实测 4~8 秒）里点留言入口毫无反应。E2E 的 test_note_ceremony
  // 撞的正是这里（#noteInput 8s 不可见），但受害的是真实用户：列表已上屏、
  // 按钮已可见、点了没反应。
  // 为什么可以提前：initMessages 的同步段只取 DOM 引用 + 绑事件（无 await），
  // 数据拉取在函数尾部 await refreshNotes() 异步进行，不会阻塞主 init 链。
  initMessages({ currentUser, userMap }).catch((err) =>
    console.error('[app] 留言板初始化失败:', err)
  );

  // 可交互就绪标记（供 E2E 等待，见 scripts/e2e_common.py 的 login()）。
  // 为什么不能靠「头像出现」判断：renderMe() 之后还有 await db.listProfiles() 才走到这里，
  // 而 FAB / 图鉴入口在静态 HTML 里早就 visible 了 —— 测试若在这段间隙点击，
  // 会点在尚未绑定的处理器上（本项目 test_sticker_wiggle.mjs 被这个竞态坑过）。
  // 这行不改变任何行为，只是把「已经绑定完成」变成可观测的信号。
  document.body.dataset.appReady = '1';

  // 行为埋点：App 冷启动完成（init 链走通、用户已登录）。
  // 口径 = 「一次冷启动成功进入主界面」，不是「进程启动」——init 失败（登录失败）不算。
  // fire-and-forget：不能 await，写库失败也不影响主流程（track.js 内部兜底）。
  track('app_opened', { from: 'cold_start' });

  // 环境角标（安全件）：测试环境在顶栏显示「测试」徽标——「以为在测试、其实在生产」
  // 是双环境切换唯一危险形态，判据就是看角标（登录页同款，见 login.js）
  applyEnvBadges();

  // 图鉴入口尽早绑定（只绑 DOM 事件，不依赖 auth/listTodos/通知/stickers 数据）。
  // 修复（2026-09-07）：initStickerBook 原在 listStickers 之后，而 listStickers 冷启动慢（3~20s），
  // 导致图鉴入口在冷启动头几秒点不开。提前到 bindEvents 后（auth+profiles 一完成即可点）。
  // 红点/网格渲染不依赖此处时序：setStickers 异步到达后经 setStickersRenderFn 自动刷新。
  initStickerBook({
    onStickerUnlockedView: onStickerUnlockedView,
    // 通知卡/复看卡的档案铭牌人称行（D11「开出人写具体称呼」）
    displayNameOf: (userId) => displayOf(userId).name,
  });

  // 【成就 F-21 · 2026-12-15 暂停接入】冷启动对账 + 打开计数 + Realtime 订阅整块注释保留。
  // 恢复时解开下面这段，并同时解开本文件顶部的 import。
  // initAchievements({
  //   currentUser,
  //   partnerId: Object.keys(userMap).find((id) => id !== currentUser.id) || null,
  //   nameOf: (userId) => displayOf(userId).name,
  //   avatarOf: (userId) => displayOf(userId).avatar,
  // });

  // 你们的花：只绑顶栏入口（DOM 事件，不依赖任何数据）；点开才建全屏花房。
  initBloom();

  // 初始化本地通知（APP 内弹系统通知；网页降级为 no-op）
  // 必须 await：initNotify 内部加载 Capacitor 脚本并确定 isNative，
  // 后续 SW 注册判断、requestPermission 都依赖它完成
  await initNotify();

  // 到点提醒初始化（复用 initNotify 已建立的 vendor 加载链）：
  // 检测 E2E 钩子 + 原生环境预热插件/渠道。首次数据落地后的调度由
  // applyServerTodoList 里的 syncReminders 触发，这里不拉数据。
  await initReminder();

  // 隐藏热更新 reload 期间显示的原生 SplashScreen（initNotify 已加载完 vendor 脚本）
  if (isNative && window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.SplashScreen) {
    window.Capacitor.Plugins.SplashScreen.hide({ fadeOutDuration: 300 }).catch(() => {});
  }
  // 登录成功后申请通知权限（安卓 13+ 需运行时申请）
  requestPermission().then((granted) => {
    const myId = currentUser && currentUser.id;
    if (!granted) {
      console.info('[notify] 通知权限未授予');
      // 权限弹窗关闭后再提醒一次（弹窗期间弹出的健康提示可能被盖住并已过期）
      if (getTodos().length > 0) {
        warnIfRemindersBlocked(getTodos(), myId, { force: true }).catch(() => {});
      }
      return;
    }
    // 刚授权时若已有未来提醒，补一次强制重排（调度前会先查权限，未授权时是被跳过而不是排队）
    if (getTodos().length > 0) {
      syncReminders(getTodos(), myId, { forceReschedule: true });
      warnIfRemindersBlocked(getTodos(), myId).catch(() => {});
    }
  });

  // 表情反应数据：与 todos / profiles 并行发出（见上方「启动并行化」），此处等它到位即可。
  // 必须等：首屏渲染就要表情，否则卡片会先无表情再补上（闪一下）。
  if (reactionsPromise) await reactionsPromise;

  // 留言板数据：同理必须等（卡片上的留言徽标：条数 + 未读圆点，晚到会闪）
  if (commentsPromise) await commentsPromise;

  // 首屏列表（兜底拉取：与 auth/profiles/reactions 并行，见上方「启动并行化」）。
  // 用 refreshTodoList() 而非裸 db.listTodos()：让本批也占一个「代」序号，
  // 这样它与「订阅确认对账」谁先落地都成立，不会出现旧快照覆盖新数据。
  try {
    const todos = await applyTodoListFetch(todosFetch);
    // todos 为 null = 本次被代闸丢弃（已有更新的一份落地了），此时用当前状态即可
    const list = todos || getTodos();
    // 【D7-②，批次 3】对方开出的隐藏款（raritySeen=false 且非本人创建）→ 图鉴红点 +
    // 待查看通知卡（点图鉴入口时逐张弹卡）。旧的「冷启动补播 Toast（只播最新一条）」
    // 已移除：卡片模式天然支持排队逐张看，不再需要"只补最新"的截断。
    if (list.some((t) => isHidden(t.rarity) && t.raritySeen === false && t.createdBy !== currentUser.id)) {
      setPendingReveals(getTodos().filter(
        (t) => isHidden(t.rarity) && t.raritySeen === false && t.createdBy !== currentUser.id
      ));
    }
  } catch (err) {
    handleError(toAppError(err), '加载列表失败');
    render(getTodos());
  } finally {
    // 真实待办已上屏（或加载失败后已给出反馈）：撤开屏交给 index.html 侧控制
    // （最短展示时间在那里保证；这里只负责发「数据就绪」这个信号）
    if (typeof window.__dismissSplash === 'function') window.__dismissSplash();
    // 放行启动期缓冲的 todos 事件 —— **必须**在基线快照落地之后，
    // 否则「先落地旧快照、后收到新事件」的顺序会被反转（见 realtime.js 的事件缓冲注释）
    if (realtimeCh && typeof realtimeCh.releaseTodoEventBuffer === 'function') {
      realtimeCh.releaseTodoEventBuffer();
    }
    // E2E 可观测信号：首屏基线已落地且缓冲事件已重放（见 scripts/e2e_common.py login()）。
    // 不加这道等待时，登录后立刻「添加待办」可能被随后到达的启动基线旧快照整份替换掉
    // （app.js 头部记录的已知边界）—— 2026-12-17 test_pin 重试即撞上它，表现为刚加的卡片消失。
    document.body.dataset.listReady = '1';
    // 放行订阅对账（它一直等着「首次拉取已落地 + render 已注册」这个信号）
    resolveBootReady();
  }

  // 图鉴：预加载贴纸数据（异步 fire-and-forget，不阻塞 init 关键路径）。
  // 数据到达后 setStickers 经 setStickersRenderFn 自动刷新红点；入口绑定已在 bindEvents 后完成。
  // openStickerBook 打开时还会二次拉取兜底。
  // 容错：stickers 表可能未建（迁移未执行），失败静默，不影响主流程。
  db.listStickers()
    .then((stickers) => setStickers(stickers))
    .catch((err) => console.warn('[app] 图鉴加载失败（已忽略）:', err.message));

  // 初始化回收站（软删除 UI 层）：恢复后把 todo 加回主列表
  initTrash({
    listDeleted: () => db.listDeletedTodos(),
    restoreTodo: (id) => db.restoreTodo(id),
    forceDeleteTodo: (id) => db.forceDeleteTodo(id),
    displayOf,
    onRestored: (todo) => {
      unmarkTodoRemoved(todo.id); // 回收站恢复 = 用户明确要它回来，撤掉删除墓碑
      if (!getTodos().some((t) => t.id === todo.id)) {
        setTodos(sortTodos([...getTodos(), todo]));
      }
      // 软删除时已取消提醒；恢复后重新对账，把仍有效的未来提醒排回去
      syncReminders(getTodos(), currentUser && currentUser.id);
    },
  });

  // 监听器治理（技术清单第5条）：realtimeCh / presence 等句柄保存下来，beforeunload 时 cleanup。
  // 注意：Realtime 订阅本体已在 init 最前面建立（见上方「先订阅、再拉取」），
  // 这里只声明后续会赋值的定时器/心跳句柄。
  let presence = null, lastSeenTimer = null, heartTintTimer = null;
  // （presence/lastSeenTimer 在下方 if(partnerId) 块内赋值，heartTintTimer 在紧跟其后，
  //   cleanup 需跨作用域访问，故提前用 let 声明在此）

  // 初始化「每日留言板」已在上方「核心交互尽早绑定」那一批完成（见那里的注释）。
  // 这里不再重复调用 —— 重复 initMessages 会给同一个按钮挂两个监听器，点一次开两次面板。

  // 纪念日数字滚动动画：放在 init 末尾 + 延迟，确保开屏已淡出、
  // 用户能看到动画（放太早会被开屏盖住，慢网络下更明显）
  setTimeout(renderAnniversary, 1000);

  // ===== 顶栏爱心"会呼吸"初始化 =====
  // 1. 气色：立刻按当前时间上色 + 每 5 分钟刷新（跨时段自动变）
  applyHeartTint();
  heartTintTimer = setInterval(applyHeartTint, 5 * 60 * 1000);

  // 找对方的 userId（双人 APP：userMap 里除自己外的那一个）
  const partnerId = Object.keys(userMap).find((id) => id !== currentUser.id) || null;

  // 2. 浮动光点：对方"未读"的打开次数 N → 从爱心飘下 N 个光点，然后清零计数
  //    延迟到开屏淡出后播放，失败静默（是锦上添花，不能影响主流程）
  if (partnerId) {
    setTimeout(async () => {
      try {
        const count = await db.consumePartnerLoginCount(partnerId);
        if (count > 0) floatDots(Math.min(count, 8)); // 最多 8 个，克制
      } catch (e) {
        console.warn('[heart] 浮动光点失败:', e.message);
      }
    }, 1300);
  }

  // 3. 启动 presence（检测双方此刻是否同时在线 → 紧张心跳）
  //    同时维护 last_seen_at 心跳（每 60s 写一次，保证"今天来过"持久记录）
  if (partnerId) {
    try {
      presence = initPresence({
        userId: currentUser.id,
        partnerId,
        onPartnerOnline: setHeartExcited,
      });
    } catch (e) {
      console.warn('[presence] 启动失败:', e.message);
    }
    // last_seen 心跳：立即写一次 + 每 60s 写一次
    db.updateLastSeen(currentUser.id).catch((e) => console.warn('[db] last_seen 写入失败:', e.message));
    lastSeenTimer = setInterval(() => {
      db.updateLastSeen(currentUser.id).catch(() => {});
    }, 60 * 1000);
  }

  // 监听器治理（技术清单第5条）：beforeunload 时统一 cleanup，
  // 避免页面快速刷新/重载残留 Realtime channel 与定时器（资源泄漏 + 可能触发无效回调）。
  // 各项均判空：对应初始化若因条件不满足（如无 partnerId）而未执行，跳过即可。
  window.addEventListener('beforeunload', () => {
    try {
      if (realtimeCh && typeof realtimeCh.unsubscribe === 'function') realtimeCh.unsubscribe();
    } catch (e) { /* cleanup 失败不应阻塞卸载 */ }
    try {
      if (commentCh && typeof commentCh.unsubscribe === 'function') commentCh.unsubscribe();
    } catch (e) { /* 同上 */ }
    try {
      if (presence && typeof presence.unsubscribe === 'function') presence.unsubscribe();
    } catch (e) { /* 同上 */ }
    // 【成就 F-21 · 2026-12-15 暂停接入】卸载时的成就清理，注释保留。
    // try { disposeAchievements(); } catch (e) { /* 同上 */ }
    if (heartTintTimer) clearInterval(heartTintTimer);
    if (lastSeenTimer) clearInterval(lastSeenTimer);
  });

  // H4: 退后台暂停心跳（节电），回前台重拉数据 + 恢复心跳（防陈旧）。
  // realtime 主订阅（todos-changes）依赖 Supabase WebSocket 自动重连，不手动断开；
  // presence 的 15s 心跳 + last_seen 60s 心跳 + 爱心气色 5min 定时器是后台耗电点，退后台暂停。
  const handleAppVisibility = () => {
    const visible = document.visibilityState === 'visible';
    if (visible) {
      // 回前台先强制重排本机已有提醒（断网时也能自愈系统/OEM 清掉的闹钟）。
      // 空列表不重排：启动首屏尚未拉取完成时 getTodos() 为空，贸然对账会误取消尚未加载的提醒。
      const myId = currentUser && currentUser.id;
      if (getTodos().length > 0) {
        syncReminders(getTodos(), myId, { forceReschedule: true });
        warnIfRemindersBlocked(getTodos(), myId).catch(() => {});
      }
      // 回前台：重拉兜底（弥补后台期间的事件，避免陈旧）。
      // 后台期间 WebSocket 可能已被系统挂起/断开，而 Realtime 不重放历史，
      // 所以「回前台」等同于一次重连 —— todos / 留言 / 表情都要补，
      // 与 realtime 的 onSubscribed(重连) 走同一条对账路径，避免两套逻辑各补一半。
      reconcileRemoteState().catch(() => {});
      // 恢复 presence 心跳
      if (presence && typeof presence.resume === 'function') presence.resume();
      // 恢复 last_seen 心跳 + 立即写一次
      if (partnerId) {
        db.updateLastSeen(currentUser.id).catch(() => {});
        if (!lastSeenTimer) {
          lastSeenTimer = setInterval(() => {
            db.updateLastSeen(currentUser.id).catch(() => {});
          }, 60 * 1000);
        }
      }
      // 恢复爱心气色定时器 + 立即刷一次（跨时段返回时立刻正确）
      if (!heartTintTimer) heartTintTimer = setInterval(applyHeartTint, 5 * 60 * 1000);
      applyHeartTint();
    } else {
      // 退后台：暂停 presence 心跳 + last_seen 心跳 + 爱心气色定时器
      if (presence && typeof presence.suspend === 'function') presence.suspend();
      if (lastSeenTimer) { clearInterval(lastSeenTimer); lastSeenTimer = null; }
      if (heartTintTimer) { clearInterval(heartTintTimer); heartTintTimer = null; }
    }
  };
  document.addEventListener('visibilitychange', handleAppVisibility);

  // 打开计数 +1：每次冷启动 App 都 +1（不依赖 partnerId，自己的打开次数独立累计）
  // 对方打开 App 时会看到对应次数的光晕，看完清零
  db.incrementLoginCount(currentUser.id).catch(() => {});

  // 注册 SW（PWA 离线外壳）
  // APP（Capacitor WebView）环境跳过：WebView 对 SW 支持不稳定，且资源已打包进 APK
  if (!isNative && 'serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js').catch((err) => {
      console.warn('[sw] 注册失败:', err.message);
    });
  }

  // 热更新回滚守卫：App 主体已正常启动（列表+Realtime 都初始化了），
  // 通知插件当前版本可用，避免下次启动被误判为崩溃而回滚
  notifyAppReady();

  // 行为埋点：热更「生效」的时刻。
  // 判定 = 当前 bundle 来自热更（hot）且这个版本在本 bundle 的 localStorage 里还没记过。
  // 恰好吃到 bundle 切换时 localStorage 隔离的特性（见 update.js getCurrentBundleInfo 注释）：
  // 新 bundle 第一次启动 prev 为空 ⇒ 记一次；同一 bundle 再冷启动 prev 相等 ⇒ 不重复记。
  // 这就是「热更生效后首次启动」的口径，不需要额外的服务端比对。
  getCurrentBundleInfo().then((info) => {
    if (!info || !info.hot || !info.version) return;
    const KEY = 'youai_applied_version';
    try {
      const prev = localStorage.getItem(KEY);
      if (prev === info.version) return;
      localStorage.setItem(KEY, info.version);
      track('update_applied', { from_version: prev || '', to_version: info.version });
    } catch (_) {
      // localStorage 不可用：宁可不记，也不要在每次冷启动都重复记一条
    }
  }).catch(() => {});

  // 冷启动补发离线队列（M2）：队列非空时确保联网监听已绑定，
  // 联网则立即重放补发，离线则等 online 事件触发（避免离线重启后丢监听）。
  if (getOfflineQueue().length) {
    bindOfflineReplay();
    if (navigator.onLine) replayOfflineQueue();
  }

  // [热更新自检 v2.7.15] 仅 console 打日志，对 App 视觉/交互无任何影响。
  // 用于验证热更新链路：远程调试时在 console 看到 "v2.7.15" 即说明热更新已生效。
  console.log('%c有爱 v2.7.15 已加载', 'color:#e884a8;font-weight:bold');

  // 监听 auth 状态变化（token 失效时自动跳登录）
  auth.onAuthChange((event) => {
    if (event === 'SIGNED_OUT') {
      window.location.href = '/login.html';
    }
  });
})();

// ===== 事件绑定 =====
function bindEvents() {
  // 顶栏桃心点击 → 切换纪念日面板
  const anniHeart = document.getElementById('anniHeart');
  if (anniHeart) {
    anniHeart.addEventListener('click', (e) => { e.stopPropagation(); toggleAnniversaryPanel(); });
    anniHeart.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggleAnniversaryPanel(); }
    });
  }
  // 点击面板空白处收起
  const anniPanel = document.getElementById('anniPanel');
  if (anniPanel) {
    anniPanel.addEventListener('click', (e) => {
      if (e.target === anniPanel) toggleAnniversaryPanel();
    });
  }

  // FAB 浮动按钮：点开展开式添加面板
  // ⚠️ 必须用箭头函数包一层：直接传 openAddPanel 会把 click 事件对象当成 source 传进去
  if (fabBtn) {
    fabBtn.addEventListener('click', () => openAddPanel('fab'));
  }
  // 遮罩点击收起
  if (addOverlay) {
    addOverlay.addEventListener('click', closeAddPanel);
  }
  // 输入框：回车提交
  todoInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      addTodo();
    }
    // ESC 收起
    if (e.key === 'Escape') closeAddPanel();
  });
  // 记录「用户在提交飞行期间是否又敲过字」：用于决定提交成功后要不要清空输入框 / 收面板。
  // 为什么不用「输入框内容 == 提交内容」来判断（早先的写法）：用户想连打两条**相同文案**
  // 时（例如两条「买牛奶」），内容恰好相等会被误判为"没改过"，于是刚敲的那半句被静默清掉。
  todoInput.addEventListener('input', () => { addInputDirty = true; });
  addBtn.addEventListener('click', addTodo);
  // 预挂图按钮：先弹图源二级选择（拍照/从相册选），选到的图存入 pendingImage，
  // 面板上方浮现缩略图预览（可 × 取消）。
  // 注意 onCamera/onGallery 必须在选择 sheet 的按钮 click 处理器里被**同步**调用
  // （showImageSourceChooser 的 mkItem 就是同步调 onClick），pickImageFromCamera/pickImage
  // 里的 input.click() 才落在同一次用户手势任务内 —— 与旧实现（点按钮直接 input.click()）
  // 的激活条件完全一致，不引入"异步后弹文件选择器被浏览器拦"的新风险。
  if (attachBtn) {
    attachBtn.addEventListener('click', () => {
      showImageSourceChooser({
        onCamera: async () => {
          const file = await pickImageFromCamera();
          if (file) setPendingImage(file);
        },
        onGallery: async () => {
          const file = await pickImage();
          if (file) setPendingImage(file);
        },
      });
    });
  }
}

/** 已选图片的本地预览 URL（× 取消/提交/关面板时 revoke，防内存泄漏） */
let attachPreviewUrl = null;

/**
 * Realtime 订阅句柄。
 * ⚠️ 声明在**模块作用域**（不是 init 内）：模块级的 beginTodoListFetch / applyTodoListFetch
 * 要用它读 getTodoEventSeq 判断「拉取期间有没有事件落地」。放在 init 内会变成
 * ReferenceError（作用域错误，语法检查发现不了，只有真跑起来才暴露 —— 实测被 E2E 抓到）。
 */
let realtimeCh = null;

/**
 * 「提交飞行期间用户又编辑过输入框」标记（由 input 事件置位，提交时清零）。
 * 决定提交成功后要不要清空输入框 + 收面板 —— 见 addTodo 里的用法。
 */
let addInputDirty = false;

/** 选到图后的统一入口：pendingImage + 已选角标 + 预览（拍照/相册两个来源共用） */
function setPendingImage(file) {
  pendingImage = file;
  if (attachBtn) attachBtn.classList.add('add-panel__attach--has');
  renderAttachPreview(file);
}

/** 渲染预挂图预览：缩略图 + × 取消（悬浮在添加面板上方） */
function renderAttachPreview(file) {
  const wrap = document.getElementById('attachPreview');
  if (!wrap) return;
  if (attachPreviewUrl) URL.revokeObjectURL(attachPreviewUrl);
  attachPreviewUrl = URL.createObjectURL(file);
  wrap.innerHTML = '';
  const img = document.createElement('img');
  img.className = 'add-panel__preview-img';
  img.src = attachPreviewUrl;
  img.alt = '已选图片预览';
  wrap.appendChild(img);
  const cancel = document.createElement('button');
  cancel.type = 'button';
  cancel.className = 'add-panel__preview-cancel';
  cancel.setAttribute('aria-label', '取消已选图片');
  cancel.innerHTML = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>';
  cancel.addEventListener('click', resetPendingImage);
  wrap.appendChild(cancel);
  wrap.hidden = false;
}

/** 清空预挂图状态：pendingImage + 已选角标 + 预览（提交成功 / ×取消 / 关面板共用） */
function resetPendingImage() {
  pendingImage = null;
  if (attachBtn) attachBtn.classList.remove('add-panel__attach--has');
  const wrap = document.getElementById('attachPreview');
  if (wrap) {
    wrap.hidden = true;
    wrap.innerHTML = '';
  }
  if (attachPreviewUrl) {
    URL.revokeObjectURL(attachPreviewUrl);
    attachPreviewUrl = null;
  }
}

/**
 * 本次添加面板的「打开来源」（埋点用：todo_created 的 from 属性）。
 * 'fab' = 右下角悬浮按钮；'empty_state' = 空状态里的「加一条」CTA。
 * 为什么记「面板从哪来」而不是「用哪个按钮提交」：当前 UI 里提交只有一条路径
 * （面板内回车 / 点「添加」），两者在面板层就汇合了 —— 记提交按钮等于永远记同一个值。
 */
let addPanelSource = 'fab';

/** 展开添加面板（从底部上滑） */
function openAddPanel(source = 'fab') {
  if (!addPanel || !addOverlay) return;
  addPanelSource = source;
  addOverlay.classList.add('add-overlay--show');
  addPanel.classList.add('add-panel--show');
  // 软键盘：聚焦输入框（等面板上滑动画启动后）
  setTimeout(() => todoInput.focus(), 200);
}

/** 收起添加面板（未提交的预挂图一并清掉，避免残留到下一条待办） */
function closeAddPanel() {
  if (!addPanel || !addOverlay) return;
  addPanel.classList.remove('add-panel--show');
  addOverlay.classList.remove('add-overlay--show');
  resetPendingImage();
}

async function logout() {
  try {
    await auth.logout();
  } catch (err) {
    console.error('[app] 退出失败:', err);
  } finally {
    window.location.href = '/login.html';
  }
}

// ===== 业务逻辑 =====
async function addTodo() {
  const text = todoInput.value.trim();
  if (!text) return;

  addInputDirty = false; // 从这一刻起，若输入框再被编辑，说明用户在敲下一条
  addBtn.disabled = true;
  addBtn.classList.add('add-panel__btn--loading');
  showLoading();
  // 暂存本次提交的预挂图（finally 里统一清状态，但失败时不清 pendingImage 以便重试）
  const imageToUpload = pendingImage;
  // 隐藏款盲盒：开奖决定本次待办的稀有度（提到 try 外，离线分支也能复用同一个结果）
  const rarity = rollRarity();
  try {
    // 先创建待办（拿 id），再上传图片挂到这条上。
    // 文字待办创建成功后，即使图片上传失败也保留待办 + 提示可长按补图。
    const todo = await db.createTodo(text, currentUser.id, null, rarity);
    // 行为埋点：待办**真的落库**了才记（离线分支不走这里 —— 那时库里还没这行，
    // 会在联网重放成功后补记，避免同一条待办被记两次）。
    track('todo_created', { from: addPanelSource });
    // 你们的花：新建待办入账（服务端幂等 + 每日前 3 个上限；失败静默，不打断主流程）
    bloomOnTodoCreated(todo.id);
    if (imageToUpload) {
      try {
        const url = await uploadTodoImage(todo.id, imageToUpload);
        // 走多图列 image_paths（统一存储；旧 image_path 列仅作历史回退读）
        await db.setImagePaths(todo.id, [url]);
        // 行为埋点：图片真的传上去了才记（上传失败只走上面的 catch，不算）
        track('image_attached', { count: 1 });
        todo.imagePaths = [url];
        todo.imagePath = url;
      } catch (imgErr) {
        console.error('[app] 图片上传失败（待办已创建）:', imgErr);
        showToast('图片上传失败，可长按待办补图');
      }
    }
    // Realtime 也会推回来（幂等去重），这里直接加上不等回声
    setTodos(sortTodos([...getTodos(), todo]));
    // 隐藏款开奖（2026-10-05 批次 3，D1/D7）：惊喜预算集中到开出时刻 ——
    // 解锁完成后立即弹开出卡片（卡面要显示贴纸本体，§11），合并提示由 silent 模式带回、
    // 仅在卡片无法播放（组件级异常的极端降级）时补弹；完成时刻的所有隐藏款专属表现已删除。
    if (isHidden(todo.rarity)) {
      // 行为埋点：盲盒开出（命中隐藏款 → 进入揭晓流程）。
      // 口径 = 「这一条待办开出了隐藏款」；普通款（common）没有盲盒，不记。
      track('blindbox_opened', { rarity: todo.rarity });
      onRollRarity(todo, currentUser.id, { silent: true }).then(async (res) => {
        if (!res || !res.sticker) return; // 无新贴纸（失败/集齐兜底/升星）：onRollRarity 内已提示
        const r = await revealPlaySelf(todo, res.sticker, {
          byName: displayOf(currentUser.id).name,
        });
        if (!r.played) {
          // 回落路径（D8/§6）：组件级异常，或该册暂无专属卡（第二册，批次 4 前）→
          // 老通道兜底：合并提示 + 开奖撒花（fx 关时 celebrateRarity 自行短路）
          if (res.toastText) showToast(res.toastText, res.toastOpts || {});
          celebrateRarity(todo.rarity);
        }
      }).catch((e) => console.warn('[app] 贴纸解锁失败:', e.message));
    }
    resetPendingImage(); // 提交成功才清预挂图（失败路径不清，保留以便重试）
    // 提交期间用户可能已经接着敲了下一条（网络慢 / 带图上传时这个窗口很大，
    // 而输入框既不 disabled 也不清空）。判据用「input 事件有没有再触发过」，
    // 而不是「内容是否相同」—— 后者在用户连打两条**同文案**待办时会误判，
    // 把刚敲的那半句静默清掉（详见 addInputDirty 声明处）。
    if (!addInputDirty) {
      todoInput.value = '';
      closeAddPanel(); // 提交成功收起面板
    }
  } catch (err) {
    if (isOfflineError(err)) {
      // M2 离线：暂存到本地 + 乐观显示 pending 待办，联网后自动补发
      stashOfflineTodo(text, rarity);
      showToast('当前离线，已暂存，联网后自动同步');
      resetPendingImage();
      if (!addInputDirty) {
        todoInput.value = '';
        closeAddPanel();
      }
    } else {
      handleError(toAppError(err), '添加失败');
    }
  } finally {
    addBtn.disabled = false;
    addBtn.classList.remove('add-panel__btn--loading');
    hideLoading();
  }
}

// ===== 离线写入（M2 MVP：仅 addTodo）=====
let offlineReplayBound = false;
let replaying = false; // 重放进行中标记（防并发重放把同一条 op 补发两次）

/** 生成一条离线 pending 待办并本地显示 + 入队 */
function stashOfflineTodo(text, rarity) {
  const localId = `offline-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const pendingTodo = {
    id: localId,
    text,
    completed: false,
    createdBy: currentUser.id,
    createdAt: new Date().toISOString(),
    completedBy: null,
    completedAt: null,
    imagePaths: null,
    imagePath: null,
    completedNote: null,
    rarity,
    raritySeen: true,
    deletedAt: null,
    pending: true, // 离线暂存标记（UI 半透明 + 待同步标）
  };
  setTodos(sortTodos([...getTodos(), pendingTodo]));
  enqueueOffline({ localId, text, rarity, ts: Date.now() });
  bindOfflineReplay();
}

/** 确保 online 监听只绑定一次 */
function bindOfflineReplay() {
  if (offlineReplayBound) return;
  offlineReplayBound = true;
  window.addEventListener('online', replayOfflineQueue);
}

/** 串行重放离线队列：每条成功则替换 pending 为真实待办并出队，失败则中断保留 */
async function replayOfflineQueue() {
  // 防重入：'online' 事件可能连续触发两次，而队列项要等 createTodo 回来才被移除 ——
  // 两次并发重放会读到同一条 op，把它补发成**两条重复待办**。
  // （2026-09-16 定位：E2E 偶发"删掉一条后列表里还有同文案的另一条"，探针抓到同文案两个 id。）
  if (replaying) return;
  const queue = getOfflineQueue();
  if (!queue.length) return;
  replaying = true;
  try {
    for (const op of queue) {
      try {
        const real = await db.createTodo(op.text, currentUser.id, null, op.rarity);
        // 行为埋点：离线补发真正落库的时刻（在线路径那次没记 —— 离线时库里无此行）
        track('todo_created', { from: 'offline_replay' });
        // 你们的花：离线补发落地同样计入新建入账（服务端幂等，重复不会被计两次）
        bloomOnTodoCreated(real.id);
        // 离线时开出的隐藏款：补上在线路径会做的解锁（stashOfflineTodo 分支跳过了这一步，
        // 旧实现里这些隐藏款永远不解锁贴纸 —— 开出了却白开）。
        // 走非 silent 的 Toast 路径、不弹卡片：重放是联网瞬间的无人值守动作，
        // 全屏卡片会打断用户手头的事（合并提示在此处是常规通道而非降级）。
        if (isHidden(real.rarity)) {
          // 行为埋点：离线补发开出的隐藏款同样算一次「盲盒开出」（否则离线创建的那部分
          // 会从统计里凭空消失）。props 与在线路径一致，便于聚合。
          track('blindbox_opened', { rarity: real.rarity });
          await onRollRarity(real, currentUser.id).catch((e) =>
            console.warn('[app] 离线隐藏款补解锁失败:', e.message)
          );
        }
        // 移除本地 pending；real 可能已由 Realtime 回推（按真实 id 幂等去重）
        const withoutPending = getTodos().filter((t) => t.id !== op.localId);
        const alreadyHas = withoutPending.some((t) => t.id === real.id);
        setTodos(sortTodos(alreadyHas ? withoutPending : withoutPending.concat(real)));
        removeOfflineOp(op.localId);
      } catch (e) {
        // 仍离线或其它失败：中断本轮，保留队列待下次
        break;
      }
    }
  } finally {
    replaying = false;
  }
}

// 每个 id 的"最新意图"：解决连续点击竞态（用户在 API 返回前又改了）
const latestIntent = new Map(); // id → boolean

async function toggleComplete(id, nextCompleted, via = 'card') {
  const current = getTodos().find((t) => t.id === id);
  if (!current || current.completed === nextCompleted) return; // 幂等

  // 记录最新意图——后续如果有更早的 API 响应返回，会被忽略
  latestIntent.set(id, nextCompleted);
  // 登记飞行中操作：让 Realtime 自我回声守卫知道"本端正在改它"，
  // 避免乱序回声（如第一次完成延迟回声）覆盖掉后续的乐观更新
  beginToggle(id, nextCompleted);

  const prev = { ...current };
  Object.assign(current, {
    completed: nextCompleted,
    completedBy: nextCompleted ? currentUser.id : null,
    completedAt: nextCompleted ? new Date().toISOString() : null,
  });
  setTodos(sortTodos(getTodos()));
  // 完成态变化 → 到点提醒立即对账（完成=取消已调度的通知；撤销完成=符合条件的重新调度）。
  // 不等 realtime 回声：断线时完成的待办，到点不该响。
  syncReminders(getTodos(), currentUser && currentUser.id);
  // 本端完成 → 庆祝动画（彩带/震动，特效开关默认常开），附撤销按钮
  if (nextCompleted) {
    celebrateCompletion(current, false, () => {
      toggleComplete(id, false, 'toast');
      showToast('已撤销完成');
    });
  }
  try {
    const todo = await db.setCompleted(id, nextCompleted, currentUser.id);
    // 竞态保护：如果在 await 期间用户又改了意图，丢弃这个响应
    if (latestIntent.get(id) !== nextCompleted) {
      return; // 已被后续操作覆盖
    }
    setTodos(sortTodos(getTodos().map((t) => (t.id === id ? todo : t))));
    // 行为埋点：完成/取消完成都记，但方向分开 —— 它们是两种不同的行为。
    // 放在竞态保护之后：被后续点击覆盖掉的这次响应不算。
    // via 记录「从哪儿撤销的」（卡片 / toast 撤销按钮 / 长按菜单），
    // 完成方向没有 via（入口只有复选框一处）。
    if (nextCompleted) {
      track('todo_completed');
      // 你们的花：完成待办入账（取消后再完成不重复；服务端幂等 + 每日上限）
      bloomOnTodoCompleted(id);
    } else {
      track('todo_uncompleted', { via });
    }
  } catch (err) {
    // 回滚（仅在意图未变时）
    if (latestIntent.get(id) === nextCompleted) {
      const target = getTodos().find((t) => t.id === id);
      if (target) Object.assign(target, prev);
      setTodos(sortTodos(getTodos()));
      handleError(toAppError(err), '操作失败');
    }
  } finally {
    // 无论成功/丢弃/回滚，这次飞行操作都收尾，解除 Realtime 回声守卫
    endToggle(id);
  }
}

/**
 * 给已存在的待办配图/换图（长按菜单 / lightbox 入口）。
 * 先弹图源二级选择（拍照/从相册选），选完来源再走取图 → 压缩上传 → 挂图。
 * 已持有文件时可直接把 files 传入，跳过选择（供未来编程式调用）。
 * @param {string} id todo id
 * @param {string[]|null} prevPaths 旧图 URL 数组（追加时基于此扩展）
 * @param {File[]} [files] 已选好的文件（不传则先弹图源选择 sheet）
 */
async function attachImageToTodo(id, prevPaths, files) {
  if (!files) {
    showImageSourceChooser({
      // 与添加面板同理：onCamera/onGallery 被 sheet 的按钮 click 处理器同步调用，
      // 保证 input.click() 落在同一次用户手势任务内。
      onCamera: async () => {
        const f = await pickImageFromCamera();
        if (f) await uploadAndAttachTodoImages(id, prevPaths, [f]);
      },
      onGallery: async () => {
        const fs = await pickImages();
        if (fs && fs.length) await uploadAndAttachTodoImages(id, prevPaths, fs);
      },
    });
    return;
  }
  await uploadAndAttachTodoImages(id, prevPaths, files);
}

/**
 * 配图的上传主体：压缩上传 → 写入 image_paths（含旧图追加）→ 乐观更新本地。
 * 任一步失败：Toast 提示，不影响待办本身。
 * @param {string} id todo id
 * @param {string[]|null} prevPaths 旧图 URL 数组（追加时基于此扩展）
 * @param {File[]} files 要上传的文件（拍照 1 张 / 相册 1-N 张）
 */
async function uploadAndAttachTodoImages(id, prevPaths, files) {
  showLoading();
  try {
    // 串行上传（避免并发触发 Supabase 免费层限流；多图通常 2-3 张，可接受）
    const newUrls = [];
    for (const f of files) {
      newUrls.push(await uploadTodoImage(id, f));
    }
    const base = Array.isArray(prevPaths) ? prevPaths.slice() : [];
    const combined = base.concat(newUrls);
    const todo = await db.setImagePaths(id, combined);
    setTodos(sortTodos(getTodos().map((t) => (t.id === id ? todo : t))));
    // 行为埋点：一次配图操作记一条，张数放 count（2-3 张是常态，不必拆成多条事件）
    track('image_attached', { count: newUrls.length });
    showToast(files.length > 1 ? '已配 ' + files.length + ' 张图' : '已配图');
  } catch (err) {
    console.error('[app] 配图失败:', err);
    handleError(toAppError(err), '配图失败，请重试');
  } finally {
    hideLoading();
  }
}

/**
 * 删除已存在待办的当前图（lightbox 入口）。
 * 只解绑待办与该图的关系（从 image_paths 数组移除），Storage 文件保留作后路（软删除精神）。
 * db.setImagePaths(id, remaining) → 乐观更新本地。
 * @param {string} id todo id
 * @param {string} urlToRemove 要删除的图 URL
 * @param {string[]|null} prevPaths 旧图 URL 数组
 */
async function removeImageFromTodo(id, urlToRemove, prevPaths) {
  const base = Array.isArray(prevPaths) ? prevPaths.slice() : [];
  const remaining = base.filter((u) => u !== urlToRemove);
  showLoading();
  try {
    const todo = await db.setImagePaths(id, remaining);
    setTodos(sortTodos(getTodos().map((t) => (t.id === id ? todo : t))));
    showToast('已删除图片');
  } catch (err) {
    console.error('[app] 删图失败:', err);
    handleError(toAppError(err), '删除图片失败，请重试');
  } finally {
    hideLoading();
  }
}

// ===== 到点提醒：底部滑出设置面板（复用 note-input-panel 滑出风格）=====
// 入口：长按待办 → 提醒（action-sheet 的 onSetReminder）。仅 App 环境（或 E2E 钩子）可见。
// 语义：提醒时间/范围/设置者三件套一起落库（remind_at/remind_scope/remind_by），
//       两台设备各自同步到这行数据、各自调度本机通知（见 ./reminder.js 的对账说明）。

/** Date → datetime-local 的值格式（本地时区 YYYY-MM-DDTHH:mm；原生选择器要求） */
function toLocalInputValue(d) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** 范围文案（面板按钮 + 状态行共用，改文案两处一起变） */
const REMINDER_SCOPE_LABELS = { both: '我们俩都响', self: '只提醒我', partner: '只提醒 ta' };

/**
 * 保存提醒设置（乐观更新 + 失败回滚，与 saveEditText 同模式）。
 * 成功后立即对账（不等 realtime 回声 —— 本端设置的提醒本端马上调度）。
 */
async function saveReminderSetting(id, remindAtDate, scope) {
  if (!remindAtDate || Number.isNaN(remindAtDate.getTime()) || remindAtDate.getTime() <= Date.now()) {
    showToast('提醒时间要选在以后哦', { urgent: true });
    return;
  }
  const iso = remindAtDate.toISOString();
  const snapshot = getTodos().find((t) => t.id === id);
  const prev = snapshot ? { ...snapshot } : null;
  if (snapshot) {
    Object.assign(snapshot, { reminderAt: iso, reminderScope: scope, reminderBy: currentUser.id });
    setTodos(sortTodos(getTodos()));
  }
  closeReminderPanel();
  try {
    const saved = await db.setReminder(id, iso, scope, currentUser.id);
    setTodos(sortTodos(getTodos().map((t) => (t.id === id ? saved : t))));
    // 行为埋点：提醒真的设好了才记（失败走 catch 回滚，不算）。
    // 记「设了几次」而不只是「响了几次」—— 后者只说明调度成功，前者才是使用意愿。
    // todo_id 只用于成就「替 ta 记着」按待办去重（改期不算新的一次）。
    track('reminder_set', { scope, todo_id: id });
    // 真实调度后再反馈：数据库保存成功 ≠ 系统能响（渠道被关/通知权限/精确闹钟都可能静默失效）。
    // forceReschedule：即使本机 pending 记录与期望一致（例如只改范围/原时间直接保存）也重排一次，
    // 既让 focusTodoId 一定有真实结果可反馈，也顺带自愈系统/OEM 清掉但记录仍在的闹钟。
    let outcome;
    try {
      outcome = await flushReminderSync(getTodos(), currentUser && currentUser.id, { focusTodoId: id, forceReschedule: true });
    } catch (e) {
      console.warn('[reminder] 保存后调度结果未知:', (e && e.message) || e);
      outcome = { ok: false, scheduled: false, reason: 'schedule_failed', warning: null };
    }
    const feedback = reminderSaveMessage(scope, outcome);
    showToast(feedback.text, feedback.urgent
      ? { urgent: true, duration: feedback.duration }
      : { duration: feedback.duration });
  } catch (err) {
    const target = getTodos().find((t) => t.id === id);
    if (target && prev) Object.assign(target, prev);
    setTodos(sortTodos(getTodos()));
    handleError(toAppError(err), '设置提醒失败');
  }
}

/** 清除提醒（三件套一起置 NULL；乐观更新 + 失败回滚） */
async function clearReminderSetting(id) {
  const snapshot = getTodos().find((t) => t.id === id);
  const prev = snapshot ? { ...snapshot } : null;
  if (snapshot) {
    Object.assign(snapshot, { reminderAt: null, reminderScope: null, reminderBy: null });
    setTodos(sortTodos(getTodos()));
  }
  closeReminderPanel();
  try {
    const saved = await db.clearReminder(id);
    setTodos(sortTodos(getTodos().map((t) => (t.id === id ? saved : t))));
    syncReminders(getTodos(), currentUser && currentUser.id);
    showToast('已清除提醒');
  } catch (err) {
    const target = getTodos().find((t) => t.id === id);
    if (target && prev) Object.assign(target, prev);
    setTodos(sortTodos(getTodos()));
    handleError(toAppError(err), '清除提醒失败');
  }
}

/** 打开提醒设置面板（快捷档 4 档 + 自定义时间 + 范围三选 + 清除/保存） */
function openReminderPanel(todo) {
  if (document.querySelector('.reminder-panel-overlay')) return;
  // 已打开则不重复；从 state 取最新 todo（防闭包陈旧，与 openEditPanel 同款）
  const latest = getTodos().find((t) => t.id === todo.id) || todo;

  const overlay = document.createElement('div');
  overlay.className = 'note-input-overlay reminder-panel-overlay';
  overlay.addEventListener('click', (e) => { if (e.target === overlay) closeReminderPanel(); });

  const panel = document.createElement('div');
  panel.className = 'note-input-panel reminder-panel';

  const handle = document.createElement('div');
  handle.className = 'note-input-panel__handle';
  panel.appendChild(handle);

  const label = document.createElement('div');
  label.className = 'note-input-panel__label';
  label.textContent = '提醒';
  panel.appendChild(label);

  const preview = document.createElement('div');
  preview.className = 'reminder-panel__preview';
  preview.textContent = latest.text;
  panel.appendChild(preview);

  // 系统侧提醒健康警告（通知权限 / 到点提醒渠道被关 / 精确闹钟被拒）：异步填充，没问题时保持隐藏
  const healthBanner = document.createElement('div');
  healthBanner.className = 'reminder-panel__warning';
  healthBanner.hidden = true;
  healthBanner.setAttribute('role', 'status');
  panel.appendChild(healthBanner);

  // 已有提醒 → 状态行（改提醒时能看到当前值；范围按当前查看者视角显示）
  const viewerScope = scopeForViewer(
    latest.reminderScope,
    latest.reminderBy,
    currentUser && currentUser.id
  );
  if (latest.reminderAt) {
    const current = document.createElement('div');
    current.className = 'reminder-panel__current';
    const scopeText = REMINDER_SCOPE_LABELS[viewerScope] || '';
    const expiredSuffix = isReminderExpired(latest) ? '（已过期）' : '';
    current.textContent = `当前：${formatReminderTime(latest.reminderAt)} · ${scopeText}${expiredSuffix}`;
    panel.appendChild(current);
  }

  // 快捷档（点选后回填自定义输入框，两者共享一个 selectedAt）
  let selectedAt = latest.reminderAt && !isReminderExpired(latest)
    ? new Date(latest.reminderAt)
    : null;
  const quickWrap = document.createElement('div');
  quickWrap.className = 'reminder-panel__quick';
  const quickBtns = [];
  QUICK_OPTIONS.forEach((min) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'reminder-panel__quick-btn';
    btn.textContent = `${min}分钟后`;
    btn.addEventListener('click', () => {
      selectedAt = quickOptionAt(min);
      customInput.value = toLocalInputValue(selectedAt);
      quickBtns.forEach((b) => b.classList.remove('reminder-panel__quick-btn--on'));
      btn.classList.add('reminder-panel__quick-btn--on');
    });
    quickBtns.push(btn);
    quickWrap.appendChild(btn);
  });
  panel.appendChild(quickWrap);

  // 自定义时间（原生 datetime-local：Android WebView 弹系统日期时间选择器）
  const customInput = document.createElement('input');
  customInput.type = 'datetime-local';
  customInput.className = 'reminder-panel__custom';
  customInput.min = toLocalInputValue(new Date());
  customInput.setAttribute('aria-label', '自定义提醒时间');
  if (selectedAt) customInput.value = toLocalInputValue(selectedAt);
  customInput.addEventListener('change', () => {
    quickBtns.forEach((b) => b.classList.remove('reminder-panel__quick-btn--on'));
    selectedAt = customInput.value ? new Date(customInput.value) : null;
  });
  panel.appendChild(customInput);

  // 范围三选（按当前查看者视角：保存时 remind_by 会写成当前用户，选中值必须与保存语义一致）
  const scopeWrap = document.createElement('div');
  scopeWrap.className = 'reminder-panel__scopes';
  let selectedScope = viewerScope || 'both';
  const scopeBtns = [];
  Object.entries(REMINDER_SCOPE_LABELS).forEach(([key, text]) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'reminder-panel__scope-btn'
      + (selectedScope === key ? ' reminder-panel__scope-btn--on' : '');
    btn.textContent = text;
    btn.addEventListener('click', () => {
      selectedScope = key;
      scopeBtns.forEach((b) => b.classList.remove('reminder-panel__scope-btn--on'));
      btn.classList.add('reminder-panel__scope-btn--on');
    });
    scopeBtns.push(btn);
    scopeWrap.appendChild(btn);
  });
  panel.appendChild(scopeWrap);

  // 按钮行：清除（仅已有提醒时）+ 保存
  const btnRow = document.createElement('div');
  btnRow.className = 'reminder-panel__actions';
  if (latest.reminderAt) {
    const clearBtn = document.createElement('button');
    clearBtn.type = 'button';
    clearBtn.className = 'reminder-panel__clear';
    clearBtn.textContent = '清除提醒';
    clearBtn.addEventListener('click', () => clearReminderSetting(latest.id));
    btnRow.appendChild(clearBtn);
  }
  const saveBtn = document.createElement('button');
  saveBtn.type = 'button';
  saveBtn.className = 'note-input-panel__save';
  saveBtn.textContent = '保存';
  saveBtn.addEventListener('click', () => saveReminderSetting(latest.id, selectedAt, selectedScope));
  btnRow.appendChild(saveBtn);
  panel.appendChild(btnRow);

  overlay.appendChild(panel);
  document.body.appendChild(overlay);
  // 锁滚动 + 下一帧触发滑入动画（与 openEditPanel 同款节奏）
  document.body.style.overflow = 'hidden';
  requestAnimationFrame(() => overlay.classList.add('note-input-overlay--show'));
  refreshReminderPanelHealth(healthBanner, overlay);

  // ESC 关闭（监听器自清理：触发后自行 remove，与 openEditPanel 同款）
  document.addEventListener('keydown', onReminderEsc);
  function onReminderEsc(e) {
    if (e.key === 'Escape') {
      closeReminderPanel();
      document.removeEventListener('keydown', onReminderEsc);
    }
  }
}

/** 异步填充提醒面板的系统健康警告（面板已关闭/已移除则丢弃结果） */
async function refreshReminderPanelHealth(banner, overlay) {
  try {
    const health = await checkReminderHealth();
    if (!overlay.parentNode) return;
    const msg = reminderHealthMessage(health);
    if (!msg) return;
    banner.textContent = msg;
    banner.hidden = false;
  } catch (_) {
    // 健康检查失败不阻塞提醒设置（保存时还会再按真实调度结果提示）
  }
}

/** 关闭提醒面板（点遮罩 / ESC / 保存成功后共用） */
function closeReminderPanel() {
  const overlay = document.querySelector('.reminder-panel-overlay');
  if (!overlay) return;
  overlay.classList.remove('note-input-overlay--show');
  document.body.style.overflow = '';
  setTimeout(() => { if (overlay.parentNode) overlay.parentNode.removeChild(overlay); }, 280);
}

/**
 * 渲染/更新「有提醒」徽标（原地增删，绝不重建 li）。
 * 由 renderItem（新建）和 updateItem（更新）统一调用，与 renderImage 同模式。
 * 显示铃铛 + 时间（今天 HH:mm / 跨天 M/D HH:mm）；已过期的置灰（到点时没开 App 错过的）。
 * 时间文本变化才重写 innerHTML（增量渲染每次都跑，避免无谓 DOM 抖动）。
 */
function renderReminderBadge(li, todo) {
  const headline = li.querySelector('.todo__headline');
  if (!headline) return;
  const existing = li.querySelector('.todo__reminder-badge');
  // 完成的待办不显示提醒徽标：完成时对账已取消调度，铃铛挂着会误导（与图片徽标不同——图不会失效）
  const shouldShow = reminderUiEnabled() && !!todo.reminderAt && !todo.completed;
  if (!shouldShow) {
    if (existing) existing.remove();
    return;
  }
  const badge = existing || document.createElement('span');
  if (!existing) {
    badge.className = 'todo__reminder-badge';
    headline.appendChild(badge);
  }
  badge.classList.toggle('todo__reminder-badge--expired', isReminderExpired(todo));
  const text = formatReminderTime(todo.reminderAt);
  const timeEl = badge.querySelector('.todo__reminder-badge-time');
  if (!timeEl || timeEl.textContent !== text) {
    badge.innerHTML = ICONS.bell + `<span class="todo__reminder-badge-time">${text}</span>`;
  }
  badge.title = `提醒 ${text}`;
}

/* ===== 编辑待办文案：底部滑出输入面板（复用 note-panel 滑出风格）=====
 * 长按待办 → 编辑 → 弹此面板。预填原 text，可改；空文本不允许。
 *
 * ⚠️ 2026-10-29 事故：F-04（完成备注升级为留言板）重构时把旧「完成备注」面板连同
 *    closeNotePanel 一起删了，**本面板却仍在调用它** → 点「保存」抛
 *    `ReferenceError: closeNotePanel is not defined`。更糟的是这个抛出点在 try 之外：
 *    db.updateTodoText 根本没执行，而页面因为乐观更新仍显示新文案 —— 刷新即回退，
 *    表现成「编辑待办无法保存」（复盘：docs/lessons/2026-10-29-edit-todo-save.md）。
 *    三条防线：① 静态把关「被调用但未定义」（ESLint no-undef，npm run lint，进 CI）
 *    ② 关面板属表现层，异常绝不允许挡住落库（见 saveEditText）
 *    ③ scripts/test_edit_todo.py 端到端钉住「真的落库」。
 */

/** 当前编辑面板的 ESC 处理器（模块级：关面板时统一摘掉，避免监听器泄漏到下一次按键） */
let editPanelEscHandler = null;

/**
 * 关闭编辑待办面板（点遮罩 / ESC / 保存成功后共用）。
 * 只认 `.edit-panel-overlay` —— 提醒面板也用 `.note-input-overlay`，不能被误关。
 */
function closeNotePanel() {
  if (editPanelEscHandler) {
    document.removeEventListener('keydown', editPanelEscHandler);
    editPanelEscHandler = null;
  }
  const overlay = document.querySelector('.edit-panel-overlay');
  if (!overlay) return;
  overlay.classList.remove('note-input-overlay--show');
  document.body.style.overflow = '';
  setTimeout(() => { if (overlay.parentNode) overlay.parentNode.removeChild(overlay); }, 280);
}

function openEditPanel(todo) {
  if (document.querySelector('.note-input-overlay')) return;
  const overlay = document.createElement('div');
  overlay.className = 'note-input-overlay edit-panel-overlay';
  const latest = getTodos().find((t) => t.id === todo.id) || todo;

  const panel = document.createElement('div');
  panel.className = 'note-input-panel';

  const handle = document.createElement('div');
  handle.className = 'note-input-panel__handle';
  panel.appendChild(handle);

  const label = document.createElement('div');
  label.className = 'note-input-panel__label';
  label.textContent = '编辑待办';
  panel.appendChild(label);

  const textarea = document.createElement('textarea');
  textarea.className = 'note-input-panel__textarea';
  textarea.maxLength = 200; // 与 todos.text 的 CHECK 一致
  textarea.rows = 2;
  textarea.value = latest.text || '';
  textarea.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      saveEditText(latest.id, textarea.value.trim());
    }
  });
  panel.appendChild(textarea);

  const saveBtn = document.createElement('button');
  saveBtn.type = 'button';
  saveBtn.className = 'note-input-panel__save';
  saveBtn.textContent = '保存';
  saveBtn.addEventListener('click', () => saveEditText(latest.id, textarea.value.trim()));
  panel.appendChild(saveBtn);

  overlay.appendChild(panel);
  overlay.addEventListener('click', (e) => { if (e.target === overlay) closeNotePanel(); });
  document.body.appendChild(overlay);
  document.body.style.overflow = 'hidden';
  requestAnimationFrame(() => overlay.classList.add('note-input-overlay--show'));
  setTimeout(() => textarea.focus(), 280);
  // ESC 关闭。监听器由 closeNotePanel 统一摘掉 —— 不再只在自己触发时摘，
  // 否则「点保存/点遮罩」关闭后残留的监听器会在下次 ESC 时误伤别的面板。
  function onNoteEsc(e) {
    if (e.key === 'Escape') closeNotePanel();
  }
  editPanelEscHandler = onNoteEsc;
  document.addEventListener('keydown', onNoteEsc);
}

/**
 * 保存编辑后的待办文案（乐观更新 + 失败回滚）。
 * 空文本不允许（待办必须有内容）。
 */
async function saveEditText(id, text) {
  if (!text) { showToast('内容不能为空'); return; }
  const current = getTodos().find((t) => t.id === id);
  const prev = current && current.text;
  if (current) {
    current.text = text;
    setTodos(getTodos()); // 触发重渲染
  }
  // 关面板是**表现层**，绝不能让它挡住落库：单独兜住异常。
  // 2026-10-29 事故就是这里 —— closeNotePanel 未定义时抛在 try 之外，
  // 整段保存被跳过，却因为乐观更新看不出任何报错，只表现为「保存不了」。
  try {
    closeNotePanel();
  } catch (e) {
    console.error('[app] 关闭编辑面板失败（不阻塞保存）:', e);
  }
  try {
    await db.updateTodoText(id, text);
    track('todo_edited');
    showToast('已保存');
  } catch (err) {
    const target = getTodos().find((t) => t.id === id);
    if (target) target.text = prev;
    setTodos(getTodos());
    handleError(toAppError(err), '保存失败');
  }
}

async function deleteTodo(id) {
  const target = getTodos().find((t) => t.id === id);
  if (!target) return;
  // 软删除可恢复，不再需要二次确认（原生 confirm 已移除）

  // 先播放退出动画，再实际从 state 移除
  const liEl = todoListEl.querySelector(`[data-id="${id}"]`);
  if (liEl) {
    liEl.classList.add('todo--leaving');
    await new Promise((r) => setTimeout(r, 200));
  }
  setTodos(getTodos().filter((t) => t.id !== id));
  // 留墓碑：删除前那条 INSERT/UPDATE 的回声可能几秒后才到，没有墓碑就会被"复活"回列表
  markTodoRemoved(id);
  // 软删除 → 已调度的到点提醒立即取消（不等 realtime 回声：断线删除的到点也不该响）
  syncReminders(getTodos(), currentUser && currentUser.id);
  try {
    await db.deleteTodo(id);
    // 行为埋点：软删真的落库了才记（乐观移除已在前面做了，失败会回滚）
    track('todo_deleted');
    // 删除撤销：5 秒内可一键撤回软删除
    showToast('已移到回收站', {
      action: {
        label: '撤销',
        onClick: async () => {
          try {
            const restored = await db.restoreTodo(id);
            unmarkTodoRemoved(id); // 用户明确要它回来 → 撤掉墓碑
            if (!getTodos().some((t) => t.id === id)) {
              setTodos(sortTodos([...getTodos(), restored]));
            }
            // 删除时已取消提醒；撤销恢复后重新对账并调度
            syncReminders(getTodos(), currentUser && currentUser.id);
            showToast('已恢复');
          } catch (e) {
            console.error('[app] 撤销删除失败:', e.message);
            showToast('撤销失败，请到回收站恢复', { urgent: true });
          }
        },
      },
      duration: 5000,
    });
  } catch (err) {
    unmarkTodoRemoved(id); // 删除没成功 → 撤回墓碑，否则回滚回来的待办会被自己的守卫挡住
    setTodos(sortTodos([...getTodos(), target])); // 回滚
    // 删除前已取消提醒；删除失败回滚后把仍有效的未来提醒重新排回去
    syncReminders(getTodos(), currentUser && currentUser.id);
    handleError(toAppError(err), '删除失败');
  }
}

/** 切换待办置顶状态 */
async function togglePin(todo) {
  const newPinned = !todo.pinned;
  // 乐观更新：先改本地状态
  setTodos(sortTodos(getTodos().map((t) =>
    t.id === todo.id ? { ...t, pinned: newPinned } : t
  )));
  try {
    await db.togglePin(todo.id, newPinned);
    // 行为埋点：落库成功才记（失败会回滚到原状态，不算一次置顶操作）。
    // 拆成两个事件而不是一条带 props：方向本身就是主要信息，看板不用再拆键。
    track(newPinned ? 'todo_pinned' : 'todo_unpinned');
    showToast(newPinned ? '已置顶' : '已取消置顶');
  } catch (err) {
    // 回滚
    setTodos(sortTodos(getTodos().map((t) =>
      t.id === todo.id ? { ...t, pinned: !newPinned } : t
    )));
    handleError(toAppError(err), '置顶操作失败');
  }
}

// ===== 输入框 placeholder：随机文案 =====
// 2026-10-23 重写：按**实际渲染宽度**收池。input 的 placeholder 不折行、也不支持
// text-overflow（实测无效），超出就是硬切半个字，所以长度必须事先量。
// 输入框可用文字宽（霞鹜文楷 16px）：360 屏 182px（≈11 全角字）/ 320 屏 142px（≈8 全角字）。
// 当前最长一句 160px（一只小喵在想喵妈妈～）@360 通过；@320 仍有三句超宽（160/160/154.8px，已知未修）。
// ⚠️ 加新句子前先量：超过 182px 就会在主流安卓机上被切。
const PLACEHOLDERS = [
  '一只小喵在想喵妈妈～',
  '一只小喵在想喵爸爸～',
  '小宝宝辛苦啦～',
  '大宝贝辛苦啦～',
  '大魔怪闪现！嗷～',
  '睡神！醒醒～',
  '精神点！',
  '给你一衣服撑！',
  '歇眼！',
  '喝水！动起来！',
  'what are you doing?',
];

/** 从文案池随机选一条填进输入框 placeholder */
function refreshPlaceholder() {
  if (!todoInput || PLACEHOLDERS.length === 0) return;
  todoInput.placeholder = PLACEHOLDERS[Math.floor(Math.random() * PLACEHOLDERS.length)];
}

// ===== 纪念日：在一起 X 天（顶栏）+ 倒计时面板 =====
// 已拆出到 ./anniversary.js（技术清单第8条），app.js 只保留调用点：
//   - init 时：setTimeout(renderAnniversary, 1000)
//   - 顶栏爱心 click/keydown + 面板 click：toggleAnniversaryPanel()
// ===== 顶栏"我"：只显示头像（昵称移除，更克制） =====
// 头像同时也是退出入口：长按 800ms → 确认条 → 退出（替代退出按钮）
function renderMe() {
  meEl.classList.remove('topbar__me--placeholder');
  meEl.textContent = '';
  const avatar = currentUser && currentUser.avatar;
  if (avatar) {
    const img = document.createElement('img');
    img.className = 'topbar__avatar';
    img.src = avatar;
    img.alt = currentUser ? currentUser.displayName : '';
    img.onerror = () => img.remove();
    // 头像长按 → 账号菜单（回收站 + 切换环境 + 退出登录；切换环境对所有渠道包开放）；退出仍走二次确认条
    bindLongPressLogout(img, () => showAccountMenu({
      onOpenTrash: openTrash,
      onSwitchEnv: requestEnvSwitch,
      onLogout: () => showLogoutConfirm(logout),
    }));
    meEl.appendChild(img);
  }
}
// ===== 顶栏爱心"会呼吸"：气色 + 光晕 + 在线心跳 =====
// 设计：同一个爱心，颜色讲"时间"，心跳节奏讲"我们此刻在不在一起"，开场光晕讲"ta 今天也来过"。
// 视觉元素零新增，全靠已有爱心的不同状态。

/**
 * 按当前小时返回爱心渐变配色 [stop0%, stop100%]。
 * 幅度刻意做小：不是"变色"，只是"色温偏移"，用户说不出的舒服。
 */
function getHeartTint(hour) {
  if (hour >= 6 && hour < 9) {
    // 清晨：柔樱粉偏移（晨雾樱色感）—v2.7.61 樱白粉对齐
    return ['#f9d6e2', '#f3b9cd'];
  }
  if (hour >= 22 || hour < 6) {
    // 深夜：v2.7.61 改用深梅紫（樱粉深阶），不再是深焦糖
    return ['#83305a', '#571c3a'];
  }
  // 白天/傍晚：v2.7.61 品牌樱粉 rose-300/500
  return ['#f3b9cd', '#e884a8'];
}

/** 把配色应用到顶栏爱心的 SVG 渐变 */
function applyHeartTint() {
  const stops = document.querySelectorAll('#topHeartGrad stop');
  if (stops.length < 2) return;
  const [c1, c2] = getHeartTint(new Date().getHours());
  stops[0].setAttribute('stop-color', c1);
  stops[1].setAttribute('stop-color', c2);
}

/**
 * reload 后的"更新完成"欢迎动画。
 * 新版本启动时读 localStorage 标记，若有就播一个完整的庆祝动画。
 * 这是在新 WebView 里播的，用户绝对能看到。
 */
// 内存锁：同一次页面会话内防止重复播放（reload 后插件可能触发二次加载）
// 放在文件顶部已声明，这里直接引用（避免 TDZ）

async function showUpdateWelcomeIfPending() {
  // 内存锁：防止同一次会话内重入（reload 后的二次加载会触发第二次 init）
  if (welcomePlaying) return;

  // 检测当前是否热更新 bundle（非 APK 壳内置）
  const info = await getCurrentBundleInfo();
  if (!info || !info.hot) return; // 内置壳或检测失败：不播

  const version = info.version;

  // 只在"这个版本第一次打开时"播放：用 localStorage 记录已播过的版本号。
  // 进函数立刻写标记（不等动画播完），避免竞态导致重入时标记还没写入。
  const shownKey = 'welcomeShown_' + version;
  try {
    if (localStorage.getItem(shownKey)) return; // 这个版本已经播过了
    localStorage.setItem(shownKey, '1'); // 立刻写，防止重入
  } catch (_) { return; }

  welcomePlaying = true;

  // 延迟到开屏 splash 淡出后播放（splash 是 1.2s + 0.5s 淡出）
  setTimeout(() => {
    const overlay = document.createElement('div');
    overlay.id = 'updateWelcome';
    overlay.style.cssText = [
      'position:fixed', 'inset:0', 'z-index:99999',
      'display:flex', 'flex-direction:column',
      'align-items:center', 'justify-content:center',
      'background:linear-gradient(160deg,#fffbfc 0%,#fdf5f8 60%,#fbe8f0 100%)',
      'opacity:0', 'transition:opacity 0.4s ease',
    ].join(';');

    // 文案池
    const messages = [
      '我藏在勾选框里的心意', '每一条，都是惦记', '写给你的，慢慢看',
      '你看，我又来过了', '小事，但记得', '未完成的事里，都藏着你',
      '清单很长，我的心意也是', '你勾掉的每一项，我都记着',
      '写下来的，都是想为你做的', '待办里没有的一条：想你',
      '惦记是看不见的清单', '我把心意，折进了每一行',
      '字不多，刚刚好', '藏起来的心思，最长久',
      '你看过的，我也刚看过', '同一个清单，同一种心意',
    ];
    const msg = messages[Math.floor(Math.random() * messages.length)];

    overlay.innerHTML = `
      <div style="width:90px;height:90px;margin-bottom:28px;animation:uw-pop 0.6s cubic-bezier(0.16,1,0.3,1) both, uw-beat 1s ease-in-out 0.6s infinite">
        <svg viewBox="0 0 512 512" width="90" height="90" xmlns="http://www.w3.org/2000/svg">
          <defs>
            <linearGradient id="uwh" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stop-color="#f3b9cd"/><stop offset="100%" stop-color="#e884a8"/>
            </linearGradient>
          </defs>
          <path d="M256 402s-110-66-110-140.6c0-36.4 28.8-63.4 63-63.4 22.6 0 41.4 11.6 47 28.2 5.6-16.6 24.4-28.2 47-28.2 34.2 0 63 27 63 63.4C366 336 256 402 256 402z" fill="url(#uwh)"/>
        </svg>
      </div>
      <div style="color:#e884a8;font-size:15px;font-weight:400;letter-spacing:2px;animation:uw-fade 0.5s ease 0.4s both">${msg}</div>
      <div id="updateWelcomeNo" style="position:fixed;bottom:18px;right:20px;color:#b85a7c;font-size:9px;font-weight:300;letter-spacing:4px;opacity:0;transition:opacity 0.5s ease"></div>
      <style>
        @keyframes uw-pop{0%{opacity:0;transform:scale(0.3) translateY(30px)}60%{opacity:1;transform:scale(1.1) translateY(0)}100%{opacity:1;transform:scale(1)}}
        @keyframes uw-beat{0%,100%{transform:scale(1)}15%{transform:scale(1.2)}30%{transform:scale(1)}45%{transform:scale(1.12)}60%{transform:scale(1)}}
        @keyframes uw-fade{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:translateY(0)}}
        @media(prefers-reduced-motion:reduce){#updateWelcome>div:first-child{animation:none!important;opacity:1}}
      </style>
    `;
    document.body.appendChild(overlay);

    // No.X 印记 = 这个 App 累计迭代了多少次（热更新 + 壳更新统一累计，口径见 update.js）。
    // 到这里才发起查询（splash 已淡出 ⇒ 会话必然已恢复，不会查成 anon 的 0 行）；
    // 不 await：计数再慢也不拖延动画；拿不到就永远不显示（错数字比没有数字更糟）
    getTotalUpdateCount(supabase).then((n) => {
      const noEl = overlay.querySelector('#updateWelcomeNo');
      if (!n || !noEl) return;
      noEl.textContent = `No.${n}`;
      noEl.style.opacity = '0.22';
    });

    // 淡入
    requestAnimationFrame(() => { overlay.style.opacity = '1'; });

    // 2.6 秒后淡出移除（给足时间看清文案）
    setTimeout(() => {
      overlay.style.opacity = '0';
      setTimeout(() => { if (overlay.parentNode) overlay.parentNode.removeChild(overlay); }, 400);
    }, 2600);
  }, 1800);
}

/**
 * 浮动光点：从顶栏爱心位置飘下 N 个柔粉色光点，代表"对方来过 N 次"。
 * 每个光点随机左右偏移飘落 + 淡出，错开节奏，轻盈不密集。
 * @param {number} count 光点数量（已在外层限制 ≤8）
 */
function floatDots(count) {
  const heart = document.getElementById('anniHeart');
  if (!heart || count < 1) return;
  // 取爱心在屏幕上的位置作为光点起点
  const rect = heart.getBoundingClientRect();
  const startX = rect.left + rect.width / 2;
  const startY = rect.top + rect.height / 2;

  // 注入一次性的动画样式（用 class 标记避免重复注入）
  if (!document.getElementById('floatDotsStyle')) {
    const style = document.createElement('style');
    style.id = 'floatDotsStyle';
    style.textContent = `
      @keyframes fd-fall {
        0% { opacity: 0; transform: translate(-50%, -50%) scale(0.3); }
        15% { opacity: 0.9; transform: translate(-50%, -50%) scale(1); }
        100% { opacity: 0; transform: translate(calc(-50% + var(--dx)), calc(-50% + var(--dy))) scale(0.5); }
      }
      @media (prefers-reduced-motion: reduce) {
        .fd-dot { animation: none !important; opacity: 0 !important; }
      }
    `;
    document.head.appendChild(style);
  }

  // 逐个生成光点，每个间隔 350ms
  for (let i = 0; i < count; i++) {
    setTimeout(() => {
      const dot = document.createElement('div');
      dot.className = 'fd-dot';
      // 随机水平偏移（-30px ~ 30px）和下落距离（50px ~ 90px）
      const dx = (Math.random() - 0.5) * 60;
      const dy = 50 + Math.random() * 40;
      const size = 6 + Math.random() * 4; // 6~10px 光点
      dot.style.cssText = [
        'position:fixed',
        `left:${startX}px`,
        `top:${startY}px`,
        `width:${size}px`,
        `height:${size}px`,
        'border-radius:50%',
        'background:radial-gradient(circle, rgba(var(--color-primary-rgb),0.95) 0%, rgba(var(--color-primary-rgb),0.3) 70%, transparent 100%)',
        'pointer-events:none',
        'z-index:9999',
        '--dx:' + dx + 'px',
        '--dy:' + dy + 'px',
        'animation:fd-fall 1.6s ease-out forwards',
      ].join(';');
      document.body.appendChild(dot);
      // 动画结束后移除
      setTimeout(() => { if (dot.parentNode) dot.parentNode.removeChild(dot); }, 1700);
    }, i * 350);
  }
}

/**
 * 切换"两人同时在线"的紧张心跳（1.2s 加速版）。
 * presence 检测到对方上下线时调用。
 */
function setHeartExcited(on) {
  const heart = document.getElementById('anniHeart');
  if (!heart) return;
  const has = heart.classList.contains('topbar__heart--excited');
  if (on && !has) {
    heart.classList.add('topbar__heart--excited');
  } else if (!on && has) {
    heart.classList.remove('topbar__heart--excited');
  }
}

// ===== 渲染 =====
// 已渲染过的 todo id 集合：让"新增"项才有入场动画，
// 避免 toggleComplete / Realtime 回声等触发的重渲染让整列重新淡入（闪烁根因）
const renderedIds = new Set();

/** 新建章节头 <li>：**不带 data-id**，所以上面 existing Map（只认 .todo[data-id]）天然忽略它 */
function createChapter(key, modifier) {
  const li = document.createElement('li');
  li.className = 'tl-chap' + (modifier ? ` ${modifier}` : '');
  li.dataset.chapKey = key;
  // 章头只有文案 + 小计 + 分隔线，**不放任何图标**（v2.7.74：置顶章头左侧那枚图钉已删）：
  // 标签本身就是「置顶」二字，再插一枚图钉是同义重复；置顶标记由卡片上那枚 📌 承担。
  const label = document.createElement('span');
  label.className = 'tl-chap__label';
  const sum = document.createElement('span');
  sum.className = 'tl-chap__sum';
  const line = document.createElement('span');
  line.className = 'tl-chap__line';
  li.appendChild(label);
  li.appendChild(sum);
  li.appendChild(line);
  return li;
}

/** 原地更新章节头文案；只在真的变了时写 DOM（避免每轮 render 触发无谓的重排） */
function updateChapter(li, label, subtitle) {
  const labelEl = li.querySelector('.tl-chap__label');
  const sumEl = li.querySelector('.tl-chap__sum');
  if (labelEl && labelEl.textContent !== label) labelEl.textContent = label;
  if (sumEl && sumEl.textContent !== subtitle) sumEl.textContent = subtitle;
}

function render() {
  const todos = getTodos();
  if (todos.length === 0) {
    todoListEl.innerHTML = '';
    renderedIds.clear();
    const li = document.createElement('li');
    li.className = 'todo-list__empty';
    // 品牌渐变大爱心（与顶栏桃心同款渐变，跨设备一致）
    const heart = document.createElement('div');
    heart.className = 'todo-list__empty-heart';
    heart.innerHTML =
      '<svg viewBox="0 0 24 24" width="52" height="52" aria-hidden="true">' +
      '<defs><linearGradient id="emptyHeartGrad" x1="0%" y1="0%" x2="100%" y2="100%">' +
      '<stop offset="0%" stop-color="#f3b9cd"/><stop offset="100%" stop-color="#e884a8"/>' +
      '</linearGradient></defs>' +
      '<path d="M12 21s-7.5-4.7-7.5-10.2C4.5 7.6 7 5.5 9.8 5.5c1.4 0 2.7.7 3.2 1.8.5-1.1 1.8-1.8 3.2-1.8 2.8 0 5.3 2.1 5.3 5.3C21.5 16.3 12 21 12 21z" fill="url(#emptyHeartGrad)"/></svg>';
    // v2.7.53 A8：overline 小标签（11px 字间距 0.24em，全大写）+ 主标题含 <em> 强调
    const overline = document.createElement('div');
    overline.className = 'todo-list__empty-overline';
    overline.textContent = 'EMPTY · TODAY';
    const text = document.createElement('div');
    text.className = 'todo-list__empty-text';
    text.innerHTML = '这里<em>空空的</em>，像在等你';
    const sub = document.createElement('div');
    sub.className = 'todo-list__empty-sub';
    sub.textContent = '写下第一条，和 ta 一起开始';
    li.appendChild(heart);
    li.appendChild(overline);
    li.appendChild(text);
    li.appendChild(sub);

    // v2.7.53 A7：CTA 双按钮容器（写第一条 + 查看图鉴）
    const cta = document.createElement('div');
    cta.className = 'todo-list__empty-cta';
    const ctaPrimary = document.createElement('button');
    ctaPrimary.type = 'button';
    ctaPrimary.className = 'btn btn--primary';
    ctaPrimary.textContent = '写第一条';
    ctaPrimary.addEventListener('click', () => {
      // 打开输入面板。
      // 2026-09-17 修：原实现是 `document.getElementById('addBtn').click()` —— 那是
      // **添加面板内部**的提交按钮，而空状态下面板是关着的、输入框是空的，
      // addTodo() 首行 `if (!text) return` 必然直接返回 = 点了没反应。
      // 更糟的是 closeAddPanel() 不清输入框：若框里残留上次没提交的草稿，
      // 这个"没反应"的按钮会静默把那条草稿提交成一条新待办。
      // （备用选择器 `.add-fab` 全仓不存在，佐证这里本来就写错了目标。）
      openAddPanel('empty_state');
    });
    const ctaGhost = document.createElement('button');
    ctaGhost.type = 'button';
    ctaGhost.className = 'btn btn--ghost';
    ctaGhost.textContent = '看看图鉴';
    ctaGhost.addEventListener('click', () => {
      const stickerBtn = document.querySelector('.sticker-entry') || document.querySelector('[data-action="open-stickers"]');
      if (stickerBtn) stickerBtn.click();
    });
    cta.appendChild(ctaPrimary);
    cta.appendChild(ctaGhost);
    li.appendChild(cta);

    todoListEl.appendChild(li);
    return;
  }

  // 清掉空状态占位 / 首屏骨架屏（如有）
  todoListEl.querySelectorAll('.todo-list__empty, .skeleton').forEach((el) => el.remove());

  // 增量渲染：复用已存在的 DOM 节点原地更新，只对真正新增的项建新节点（带动画）。
  // 这样 toggleComplete / 远端回声触发的重渲染不会重建整列，消除闪烁。
  const existing = new Map();
  Array.from(todoListEl.querySelectorAll('.todo[data-id]')).forEach((el) => {
    existing.set(el.dataset.id, el);
  });
  const currentIds = new Set(todos.map((t) => t.id));

  // 删除已不存在的元素
  existing.forEach((el, id) => {
    if (!currentIds.has(id)) {
      el.remove();
      renderedIds.delete(id);
    }
  });

  // 章节头复用池：与上面的 existing 同一个模式（每轮从 DOM 现读，不缓存跨轮状态）
  // ⚠️ 章节头必须**参与同一次重排** —— 只"插进去"而不跟着 fragment 走，第二次 render
  //    之后它们会全部堆在列表顶部、所有 todo 掉到下面（看起来就是「章节全错位」）。
  //    触发方式很日常：完成一条、或对方端改一条，就会再 render 一次。
  const chapterPool = new Map();
  Array.from(todoListEl.querySelectorAll('.tl-chap[data-chap-key]')).forEach((el) => {
    chapterPool.set(el.dataset.chapKey, el);
  });
  const usedChapters = new Set();

  // 按排序顺序更新/创建，并用 DocumentFragment 重排（移动而非重建，不触发动画）
  const frag = document.createDocumentFragment();
  let newCount = 0; // 本轮新建的卡片数（用于首屏阶梯入场）

  /** 取一个章节头（复用则原地改文案，新建才带动画），标记为「本轮用过」 */
  const takeChapter = (key, label, subtitle, modifier) => {
    usedChapters.add(key);
    const el = chapterPool.get(key) || createChapter(key, modifier);
    // 回写池子：同一个 key 在本轮被取第二次时复用同一个节点（否则会静默出现两个同名章节头）。
    // 章节 key 的唯一性由 buildTodoLayout（timeline.js）保证：三个来源前缀互不重叠
    // （__pinned__ / __open__ / day: 与 month:），这一行是给后人加章节时的兜底。
    chapterPool.set(key, el);
    updateChapter(el, label, subtitle);
    return el;
  };

  /** 把一个 todo 排进 fragment（复用节点原地更新 / 新建才带入场动画） */
  const place = (todo) => {
    let el = existing.get(todo.id);
    if (el) {
      updateItem(el, todo); // 原地更新（无动画）
    } else {
      el = renderItem(todo); // 新增项：带入场动画
      // 首屏批量渲染时阶梯入场：前 8 张每张延迟 30ms（倾泻而下的节奏），
      // 之后的立即出现（视口外没必要等）；单张新增（用户添加/远端来一条）delay=0 即时入场
      if (newCount < 8) el.style.animationDelay = `${newCount * 30}ms`;
      newCount++;
      renderedIds.add(todo.id);
    }
    frag.appendChild(el);
  };

  // 整页章序由 timeline.js 的 buildTodoLayout 决定（纯函数、有单测）：
  //   置顶（页首）→ 要做的 → 时光章节。
  //   置顶项只出现在置顶章里一次 —— 一个 id 一个节点：下面的 place() 取的是复用池里
  //   同一个元素（按 data-id 索引），所以"两处都摆"在结构上就不可能，只能搬。
  //   章节头小计与「（N 件在置顶）」的差额提示也都在那个纯函数里算好，这里只负责摆放。
  buildTodoLayout(todos).forEach((chap) => {
    frag.appendChild(takeChapter(chap.key, chap.label, chap.subtitle, chap.modifier));
    chap.todos.forEach(place);
  });

  // 本轮不再出现的章节头必须移除（例：已完成项全被删掉），否则会留在列表里显示陈旧小计
  chapterPool.forEach((el, key) => {
    if (!usedChapters.has(key)) el.remove();
  });

  todoListEl.appendChild(frag);

  // 【成就 F-21 · 2026-12-15 暂停接入】对账触发槽，注释保留。
  // 内部 1.6s 合并 + 15s 最小间隔，不会每次渲染都打网络；失败静默，不阻断列表。
  // scheduleAchievementSync({ reason: 'render' });
}

/** 构建 meta 文本（创建者 · 时间 · 完成者完成于时间）
 *  留言不进 meta：卡片上只留一个气泡图标（条数/未读圆点），点开才看内容 ——
 *  留言全文铺进列表会让列表变成聊天记录墙（F-04 升级的产品定稿，2026-10-09） */
function buildMetaText(todo) {
  const creator = displayOf(todo.createdBy);
  const time = formatRelativeTime(todo.createdAt);
  let meta = `${creator.name} · ${time}`;
  if (todo.completed) {
    const completer = displayOf(todo.completedBy);
    meta += ` · ${completer.name}完成`;
    if (todo.completedAt) {
      meta += ` · ${formatRelativeTime(todo.completedAt)}`;
    }
  }
  return meta;
}

/**
 * 渲染/更新「有图」徽标（原地增删，绝不重建 li）。
 * 由 renderItem（新建）和 updateItem（更新）统一调用，与 renderReactions 同模式。
 *
 * 设计取舍（2026-08-04 改版）：图片不再默认展开（太占屏），改为一个小相纸图标徽标，
 * 紧跟主文案之后（headline 行内，不额外占行）。点击徽标 → 弹全屏 lightbox 查看大图，
 * lightbox 内含「删除图片」按钮。
 */
function renderImage(li, todo) {
  const shouldShow = !!todo.imagePath;
  const headline = li.querySelector('.todo__headline');
  const existing = li.querySelector('.todo__image-badge');

  if (shouldShow) {
    if (!existing && headline) {
      const badge = document.createElement('button');
      badge.type = 'button';
      badge.className = 'todo__image-badge';
      badge.setAttribute('aria-label', '查看图片');
      badge.title = '查看图片';
      badge.innerHTML = ICONS.image;
      badge.addEventListener('click', (e) => {
        e.stopPropagation();
        const latest = getTodos().find((t) => t.id === todo.id);
        if (latest && latest.imagePath) openImageLightbox(latest, {
          onAddImage: attachImageToTodo,
          onRemoveImage: removeImageFromTodo,
        });
      });
      headline.appendChild(badge);
    }
  } else {
    if (existing) existing.remove();
  }
}

/** 渲染单条（用 DOM API 而非 innerHTML，天然防 XSS） */
function renderItem(todo) {
  const li = document.createElement('li');
  // 置顶不再往卡片上加 class（v2.7.72）：置顶的视觉信号由**章头**承担（页首「置顶」章 +
  // 图钉）。原来那条 .todo--pinned 是半透明的 8% 渐变**覆盖**卡片背景，而 v2.7.68 起卡片
  // 背景是不透明的纸质渐变 —— 覆盖的结果是置顶卡成了页面上唯一没有纸面的卡；且它权重 0,1,0，
  // 会被隐藏款的 .todo.todo--rare/--epic/--legendary（0,2,0）整条吃掉（线上 7 张隐藏款全在已完成区）。
  li.className = 'todo'
    + (todo.completed ? ' todo--done' : '')
    + (todo.pending ? ' todo--pending' : '');
  li.dataset.id = todo.id;
  // 可测性钩子（2026-12-03，见 shared/testids.json → todo.item）：
  // UiAutomator2 在**原生上下文**只把 DOM id 映射成 resource-id，
  // data-id / data-testid 在那里读不到，所以必须落到 id 上。
  // 加 todo- 前缀：一是与 comments/section 头区分，二是 uuid 若以数字开头，
  // CSS 的 #id 选择器会失效（#1a2b 非法），加前缀后恒定合法。
  li.id = `todo-${todo.id}`;

  // 自绘圆形复选框（取代原生方框，精致度核心）
  // 用 button + ARIA role=checkbox 保无障碍；状态用 class 控制
  const checkbox = document.createElement('button');
  checkbox.type = 'button';
  checkbox.className = 'todo__check' + (todo.completed ? ' todo__check--done' : '');
  checkbox.setAttribute('role', 'checkbox');
  checkbox.setAttribute('aria-checked', String(todo.completed));
  checkbox.setAttribute('aria-label', todo.completed ? '标为未完成' : '标为已完成');
  // 埋点：复选框**刻意不挂 data-track**（2026-12-07）。
  // 勾选完成已经有专门的 todo_completed / todo_uncompleted 事件；
  // 再记一条 ui_click{todo.checkbox} 只会让「点击入口」虚高，且回答不了任何新问题。
  // ELEMENT_LABELS 里保留 todo.checkbox 映射，是为了历史数据还能读懂。
  // 对勾 SVG（stroke-dasharray 动画由 CSS 控制）
  checkbox.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  // 轻点完成/取消完成（实时取 latest，竞态保护逻辑在 toggleComplete 内）。
  // 按住超过 350ms 的松手 click 不算轻点：长按已统一由卡片菜单接管，
  // 若不拦截，长按复选框弹菜单的同时松手 click 会误完成待办。
  let checkDownAt = 0;
  checkbox.addEventListener('pointerdown', () => { checkDownAt = Date.now(); });
  checkbox.addEventListener('click', (e) => {
    e.stopPropagation();
    if (Date.now() - checkDownAt > 350) return;
    const latest = getTodos().find((t) => t.id === todo.id);
    toggleComplete(todo.id, latest ? !latest.completed : !todo.completed);
  });

  // 文本与元信息
  const body = document.createElement('div');
  body.className = 'todo__body';

  // headline：主文案 + 图片徽标同一行（徽标紧跟文案后边，不单独占行撑高卡片）
  const headline = document.createElement('div');
  headline.className = 'todo__headline';

  // 置顶图标（仅置顶项显示）
  if (todo.pinned) {
    const pinIcon = document.createElement('span');
    pinIcon.className = 'todo__pin-icon';
    pinIcon.innerHTML = ICONS.pin;
    headline.appendChild(pinIcon);
  }

  const textEl = document.createElement('div');
  textEl.className = 'todo__text';
  textEl.textContent = todo.text; // textContent 防注入
  headline.appendChild(textEl);

  const metaEl = document.createElement('div');
  metaEl.className = 'todo__meta';
  const creator = displayOf(todo.createdBy);

  if (creator.avatar) {
    const img = document.createElement('img');
    img.className = 'todo__avatar';
    img.src = creator.avatar;
    img.alt = '';
    img.loading = 'lazy';
    img.onerror = () => img.remove();
    metaEl.appendChild(img);
  } else {
    const dot = document.createElement('span');
    dot.className = 'todo__avatar-dot';
    metaEl.appendChild(dot);
  }

  const metaText = document.createElement('span');
  metaText.className = 'todo__meta-text';
  metaText.textContent = buildMetaText(todo);
  metaEl.appendChild(metaText);

  // 离线待同步标记（M2）：pending 待办显示半透明 + "待同步"小标
  if (todo.pending) {
    const badge = document.createElement('span');
    badge.className = 'todo__pending-badge';
    badge.textContent = '待同步';
    metaEl.appendChild(badge);
  }

  body.appendChild(headline);
  body.appendChild(metaEl);

  li.appendChild(checkbox);
  li.appendChild(body);

  // 图片缩略图（有就显示，由 renderImage 统一管理）
  renderImage(li, todo);

  // 到点提醒徽标（有就显示，由 renderReminderBadge 统一管理）
  renderReminderBadge(li, todo);

  // 表情反应区（仅已完成时显示，由 reactions 模块管理）
  renderReactions(li, todo);

  // 留言徽标（有留言才显示：气泡 + 条数，有未读加圆点，由 comments 模块管理）
  renderCommentBadge(li, todo);

  // 隐藏款稀有度样式（背景渐变 + 角标，由 applyRarity 统一管理）
  applyRarity(li, todo);

  // 长按弹出操作菜单（移动端长按 / 桌面端右键，各走各路不冲突）
  let pressTimer = null;
  const startPress = (e) => {
    // 视觉进度反馈：卡片轻微缩放，让用户知道"再按一下就触发"
    li.classList.add('todo--pressing');
    pressTimer = setTimeout(() => {
      pressTimer = null;
      li.classList.remove('todo--pressing');
      // 触觉反馈（支持的设备）
      if (navigator.vibrate) { try { navigator.vibrate(15); } catch (_) {} }
      showTodoMenu(todo, {
        getTodos,
        onEdit: openEditPanel,
        // 留言：打开留言板并直接聚焦输入框（从菜单进来 = 想说话）
        onComments: (t) => openCommentSheet(t.id, { focus: true }),
        commentCountOf: getCommentCount,
        onSetReminder: openReminderPanel,
        onTogglePin: togglePin,
        onAddImage: attachImageToTodo,
        onDelete: deleteTodo,
        onUncomplete: (t) => toggleComplete(t.id, false, 'menu'),
      });
    }, 350); // 350ms 更跟手（原 500ms 偏长）
  };
  const cancelPress = () => {
    if (pressTimer) { clearTimeout(pressTimer); pressTimer = null; }
    li.classList.remove('todo--pressing');
  };
  // 移动端：touchstart 计时，移动/松开取消
  li.addEventListener('touchstart', startPress, { passive: true });
  li.addEventListener('touchmove', cancelPress, { passive: true });
  li.addEventListener('touchend', cancelPress);
  li.addEventListener('touchcancel', cancelPress);
  // 桌面端：右键触发（不再用 mousedown/mouseleave，避免悬停误触）
  li.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    showTodoMenu(todo, {
      getTodos,
      onEdit: openEditPanel,
      onComments: (t) => openCommentSheet(t.id, { focus: true }),
      commentCountOf: getCommentCount,
      onSetReminder: openReminderPanel,
      onTogglePin: togglePin,
      onAddImage: attachImageToTodo,
      onDelete: deleteTodo,
      onUncomplete: (t) => toggleComplete(t.id, false, 'menu'),
    });
  });

  return li;
}

/**
 * 原地更新已存在的 todo 节点（只改变化的部分，不重建 DOM、不重播动画）
 * 用于 render() 增量渲染，避免完成/回声等操作导致整列闪烁
 */
function updateItem(li, todo) {
  // 完成态 class
  const doneClass = 'todo--done';
  if (todo.completed && !li.classList.contains(doneClass)) {
    li.classList.add(doneClass);
  } else if (!todo.completed && li.classList.contains(doneClass)) {
    li.classList.remove(doneClass);
  }
  // 置顶图标：置顶状态变化时增删图标（图钉是卡片上唯一的置顶信号，见 renderItem 的说明）
  // 主文案：编辑待办后 text 会变，原地更新（不重建 li，避免动画/状态抖动）
  const textEl = li.querySelector('.todo__text');
  if (textEl && textEl.textContent !== todo.text) {
    textEl.textContent = todo.text;
  }
  // 自绘复选框状态（class + aria，不触发 click）
  const check = li.querySelector('.todo__check');
  if (check) {
    const isDone = check.classList.contains('todo__check--done');
    if (isDone !== todo.completed) {
      check.classList.toggle('todo__check--done', todo.completed);
      check.setAttribute('aria-checked', String(todo.completed));
      check.setAttribute('aria-label', todo.completed ? '标为未完成' : '标为已完成');
    }
  }
  // 置顶图标：置顶状态变化时增删图标
  const headline = li.querySelector('.todo__headline');
  if (headline) {
    const existingPin = headline.querySelector('.todo__pin-icon');
    if (todo.pinned && !existingPin) {
      const pinIcon = document.createElement('span');
      pinIcon.className = 'todo__pin-icon';
      pinIcon.innerHTML = ICONS.pin;
      headline.prepend(pinIcon);
    } else if (!todo.pinned && existingPin) {
      existingPin.remove();
    }
  }
  // 图片缩略图：配图/换图/删图时增删，绝不重建 li
  renderImage(li, todo);
  // 到点提醒徽标：设置/清除/改时间/过期时增删或刷新（与 renderImage 同款双入口）
  renderReminderBadge(li, todo);
  // 表情反应区：完成态变化时需要显隐，表情数量变化时需要刷新
  renderReactions(li, todo);
  // 留言徽标：条数/未读圆点变化时增删或刷新（与 renderImage 同款双入口）
  renderCommentBadge(li, todo);
  // 隐藏款稀有度样式：Realtime 推来 rarity 时同步背景/角标（原地更新，绝不重建 li）
  applyRarity(li, todo);
  // meta 文本（时间/完成状态可能变化）
  const metaText = li.querySelector('.todo__meta-text');
  if (metaText) {
    const next = buildMetaText(todo);
    if (metaText.textContent !== next) metaText.textContent = next;
  }
}

/** 根据 userId 返回 {name, avatar}（从 profiles 表查到，避免硬编码） */
function displayOf(userId) {
  if (!userId) return { name: '?', avatar: null, title: '' };
  const p = userMap[userId];
  if (!p) return { name: '?', avatar: null, title: '' };
  // F-21：称号已删除（2026-12-14 减法），完成文案不再带称号前缀
  return { name: p.displayName, avatar: p.avatar };
}

// ===== UI 状态 =====
// 离线文案池：每次断线随机显示一条（≤8 字，诗意克制，把"断线"变成藏爱意的窗口）
const OFFLINE_MESSAGES = [
  '风急，信号慢', '断了线，没断念', '暂别片刻，即刻归', '网走了，我没走',
  '山高，信号远', '月隐，网也隐', '渡口无人，信号亦然', '纸短，路也短',
  '雨落，信号断', '云遮，路遥', '片刻静默，即刻重逢', '信号迟到，我没有',
  '雾起，路隐', '忽远忽近，不曾离', '风过，信号散', '风轻，信也轻',
  '潮退，网也退', '山路弯弯，信号缓', '暮色浓，信号淡', '雪落无声，网也静',
  '露重，网将晴', '舟停，心未停', '雾深，路还在', '云散，信号归',
  '风停，等你来', '舟迟，岸不急', '叶落，信号歇', '星隐，片刻静',
  '路远，心不远', '烟散，香暗留', '涛声乱，网也乱', '帘卷，信号散',
  '茶凉，续上', '墨淡，字还在', '弦断，曲未终', '灯花落，网重连',
  '雁过，信号迟', '梅落，香未散', '舟横，渡仍在', '钟停，时未停',
  '镜暗，影还在', '帘动，风知意', '砚干，墨将续', '棋停，局未散',
  '烛摇，光未灭', '铃哑，声将回', '曲歇，韵犹存', '书合，故事续',
  '门掩，人未远', '茶烟散，香气留',
];
let lastOfflineIdx = -1;
function pickOfflineMessage() {
  if (OFFLINE_MESSAGES.length <= 1) return OFFLINE_MESSAGES[0];
  let idx;
  do { idx = Math.floor(Math.random() * OFFLINE_MESSAGES.length); }
  while (idx === lastOfflineIdx); // 避免连续两次相同
  lastOfflineIdx = idx;
  return OFFLINE_MESSAGES[idx];
}

function updateOnlineUI(online) {
  if (!offlineBar) return;
  if (online) {
    offlineBar.classList.add('offline-bar--hidden');
  } else {
    // 文案写入 .offline-bar__text，三点是独立的 .offline-bar__dots
    const textEl = offlineBar.querySelector('.offline-bar__text');
    if (textEl) textEl.textContent = pickOfflineMessage();
    offlineBar.classList.remove('offline-bar--hidden');
  }
}

/**
 * 远端完成回调：对方完成了任务，本端也庆祝
 * （【D1，批次 3】完成不再区分稀有度 —— 对方完成隐藏款同样走普通庆祝路径 + 系统通知）
 */
function handleRemoteCompleted(todo) {
  if (!todo || !todo.completed) return;
  // 称号用**完成者**的（对方戴什么就显示什么），不是本端佩戴的那个
  celebrateCompletion(todo, true, null);
}

/**
 * 【D7-②，批次 3】对方开出的隐藏款首次推来（raritySeen=false 且非自己创建）
 * → 记入「待查看揭晓」队列 + 图鉴红点亮起。不再直接弹 Toast/撒花（旧 handleRarityReveal
 * 已移除）：点图鉴入口时由 sticker-book 逐张弹通知卡，看完回标 rarity_seen（§11）。
 * 同一会话内按 id 幂等（Realtime INSERT/UPDATE 双路径 + 冷启动扫描可能指向同一条）。
 */
function handlePartnerRevealPending(todo) {
  if (!todo || !isHidden(todo.rarity)) return;
  if (todo.raritySeen !== false) return;
  if (!currentUser || todo.createdBy === currentUser.id) return;
  addPendingReveal(todo);
}

/**
 * Realtime 图鉴解锁回调：贴纸被解锁（自己或对方触发），更新本地状态 + 红点 + 撒花。
 * state.addOrUpdateSticker 由 onRollRarity 内部已调；这里处理 Realtime 推来的（对方解锁）。
 */
function handleStickerUnlockedFromRealtime(sticker) {
  if (!sticker) return;
  // 增量更新本地图鉴状态（幂等）
  addOrUpdateSticker(sticker);
  // 触发图鉴模块的红点/弹层刷新 + 撒花视图反馈
  handleStickerUnlocked(sticker);
}

/**
 * Realtime 图鉴升星回调（批次 4）：stickers UPDATE 推来 star_level 变化。
 * 本端自己的升星：onRollRarity 已给过合并提示，Realtime 回声到达时本地星级已同步
 * （incoming ≤ local）→ 只做幂等对齐、不提示；incoming > local = 对方升的星 →
 * 提示 + 星芒反馈（红点不亮：星级变化不是"新贴纸"，已看集合按 key 未变）。
 */
function handleStickerUpdatedFromRealtime(sticker) {
  if (!sticker) return;
  const local = getStickers().find((s) => s.stickerKey === sticker.stickerKey);
  const incoming = sticker.starLevel || 0;
  const known = local ? (local.starLevel || 0) : 0;
  addOrUpdateSticker(sticker); // 幂等对齐（含自回声 / 冷启动补拉场景）
  // 自己升的星：onRollRarity 已给过合并提示（回声按星级比对 + isSelfStarEcho 双保险）
  if (incoming <= known || isSelfStarEcho(sticker)) return;
  const name = getStickerName(sticker.stickerKey) || '贴纸';
  showToast(`「${name}」升为${starLabel(incoming)}！${known > 0 ? '' : '（ta 开出的隐藏款）'}`, {
    variant: 'rarity',
    accent: '#fbbf24',
  });
  celebrateStarUpgradeView(incoming);
}

/**
 * 把 db / auth 抛出的错误规整成统一的 AppError 形态
 * （沿用旧 api.js 的错误码语义：NETWORK / TOO_LONG / INVALID_INPUT）
 */
function toAppError(err) {
  if (!err) return { code: 'UNKNOWN', message: '未知错误' };
  // 已经是包装过的（db.js 抛出的）
  if (err.code) return err;
  // TypeError 通常是 fetch 失败
  if (err instanceof TypeError) return { code: 'NETWORK', message: '网络异常', original: err };
  return { code: 'UNKNOWN', message: err.message || '未知错误', original: err };
}

function handleError(err, fallback) {
  console.error('[app] error:', err);
  let msg = fallback;
  const code = err?.code;
  if (code === 'NETWORK') msg = '网络异常，请稍后重试';
  else if (code === 'TOO_LONG') msg = '内容太长（最多 200 字）';
  else if (code === 'INVALID_INPUT') msg = '内容不能为空';
  else if (code === 'INVALID_CREDENTIALS') msg = '用户名或密码错误';
  // urgent：错误提示不排队，立刻打断当前提示（否则可能延迟几秒才出现，用户对不上是哪步失败了）
  showToast(msg, { urgent: true });
}
