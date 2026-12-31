/**
 * 悄悄留言（阅后即焚）
 *
 * 重新定位：不是日常闲聊，而是「当面说不出口的话」——
 * 给对方的惊喜，或化解矛盾的剖白。极低频，一次性。
 *
 * 形态：
 *   - 写入口：藏在纪念日面板里，一个不违和的小图标（羽毛笔）
 *   - 提醒：顶栏一个神秘小图标，有对方留言时淡淡呼吸灯
 *   - 阅读：点开弹窗，看完长按「珍藏」即焚，不留存
 *
 * 数据语义：每条留言独立保留，互不覆盖。连发多条，对方全部可见。
 * 阅后即焚是逐条的：读一条焚一条，不碰其他留言。
 *
 * 动效（2026-12-30 定稿落地）：3D 玩具 / 弹簧果冻，全部为 DOM/CSS/sprite（无 canvas），
 * 由 note-motion.js 驱动；顶栏桃心接收跳动仍由 heart-flight.js 的 pulseHeart 负责。
 */

import { db } from './db.js';
import { showToast } from './toast.js';
import { track } from './track.js';
import { pulseHeart, prefersReducedMotion } from './heart-flight.js';
import { runNoteSend, runNoteCherish, createChargeFx } from './note-motion.js';
import { closeAnniversaryPanel } from './anniversary.js';

/** @type {Object|null} 当前用户 */
let currentUser = null;
/** @type {Object} userId → { displayName } */
let userMap = {};

/** 全部留言（自己发的 + 对方发的） */
let notes = [];

/**
 * 未拆花礼提醒（2026-12-24 花房改版，由 bloom.js 注入）：
 *   { senderName, speciesName, onOpen } 或 null。
 * 同一枚顶栏「心意图标」承载两类提醒：有未拆花礼 → 信封上的小桃心换成五瓣小花（花礼优先，
 * 因为未拆花礼会挡住对方再送）；否则有未读心里话 → 保持桃心信封。两类都没有 → 隐藏。
 */
let giftBell = null;
/**
 * 「已由 Realtime 落地」的留言变更计数 —— 供 refreshNotes 判断某次补拉的快照是否已过时：
 * 拉取期间若有留言落地，那份快照就比本地旧，整份替换会把它抹掉（反而造成"铃铛不亮"）。
 */
let noteEventSeq = 0;

// DOM 引用
let bellEl = null;       // 顶栏神秘图标
let modalEl = null;      // 弹窗
let writePane = null;    // 写入态
let readPane = null;     // 阅读态
let inputEl = null;
let sendBtn = null;
let fromEl = null;
let contentEl = null;
let dismissBtn = null;
let countEl = null;       // 字数显示
let counterEl = null;     // 字数指示器容器
let dismissTextEl = null; // "阅/下一条" 文案节点
let heartEl = null;       // 顶栏桃心（第二收点）
let hintEl = null;        // 阅读态提示文案
let readFitRaf = 0;       // 阅读态自适应排版 rAF 句柄

// 长按充能光珠（已点亮字面冒头的小光珠 / 小星）
let chargeFx = null;

// ===== 长按珍藏状态 =====
const PRESS_DURATION = 600; // 长按阈值（ms），超过即珍藏
let pressTimer = null;      // 充能循环 rAF 句柄
let isPressing = false;
let pressDismissed = false; // 防止 click 在长按成功后又触发
let pressStart = 0;         // 本次按下的起点（充能进度用）

// ===== 草稿（按天 localStorage，关闭保留、发送清除）=====
let draftTimer = null;

/**
 * 关闭收尾的延时句柄（见 closeModal）。必须可取消 —— 否则会覆盖重开。
 */
let closeTimer = null;

/**
 * 发送动效的收尾句柄（见 submitNote）。同样必须可取消：
 * 260ms 那个会给 writePane 加 leaving 并关弹窗，1720ms 那个会把 writePane 置 hidden
 * 并清按钮的动效类，112ms 那个会给按钮加 nm-gone；
 * 若用户在这些延时到期前重开了面板，它们会把新面板打回隐藏 / 让按钮留在不可点状态。
 * sendMotion 是 runNoteSend 返回的动效句柄（取消时移除动效层）。
 */
let sendGoneTimer = null;
let sendCloseTimer = null;
let sendResetTimer = null;
let sendMotion = null;

/** 取消尚未到期的关闭收尾（重开面板时必须调用）。 */
function cancelPendingClose() {
  if (closeTimer !== null) {
    clearTimeout(closeTimer);
    closeTimer = null;
  }
}

/** 取消尚未到期的发送收尾（重开面板 / 发送失败时调用）。 */
function cancelPendingSendAnim() {
  if (sendMotion) {
    try { sendMotion.cancel(); } catch { /* ignore */ }
    sendMotion = null;
  }
  if (sendGoneTimer !== null) {
    clearTimeout(sendGoneTimer);
    sendGoneTimer = null;
  }
  if (sendCloseTimer !== null) {
    clearTimeout(sendCloseTimer);
    sendCloseTimer = null;
  }
  if (sendResetTimer !== null) {
    clearTimeout(sendResetTimer);
    sendResetTimer = null;
  }
}

/**
 * 「本次打开写作面板后，用户是否真的动过输入框」。
 *
 * 为什么不用「输入框有没有内容」来判断：openWriteMode 会把当天草稿回填进来
 * （昨天写了一半没发的那种）。只看内容非空会把「打开看了一眼旧草稿又关掉」
 * 误算成「这次开始写了」—— 那正是漏斗第一段要排除的情况。
 * 这个标记在每次打开面板时重置，只在 input 事件真的把它从空变成非空时置位。
 */
let draftTouchedThisOpen = false;

// ===== 文案池 =====
const PLACEHOLDER_POOL = [
  '当面说不出口的话，轻轻留在 ta 的屏幕上…',
  '今天有什么想悄悄说的吗',
  'ta 打开时会看到这句话…',
  '写下来，就不算没说过',
];

/**
 * 初始化
 * @param {Object} opts.currentUser
 * @param {Object} opts.userMap
 */
export async function initMessages({ currentUser: user, userMap: map }) {
  currentUser = user;
  userMap = map || {};

  bellEl = document.getElementById('noteBell');
  modalEl = document.getElementById('noteModal');
  writePane = document.getElementById('noteWrite');
  readPane = document.getElementById('noteRead');
  inputEl = document.getElementById('noteInput');
  sendBtn = document.getElementById('noteSend');
  fromEl = document.getElementById('noteFrom');
  contentEl = document.getElementById('noteContent');
  dismissBtn = document.getElementById('noteDismiss');
  countEl = document.getElementById('noteCount');
  counterEl = document.getElementById('noteCounter');
  dismissTextEl = dismissBtn ? dismissBtn.querySelector('.note-read__dismiss-text') : null;
  heartEl = document.getElementById('anniHeart');
  hintEl = document.getElementById('noteHint');
  chargeFx = createChargeFx({ root: document.body, contentEl });
  if (!bellEl || !modalEl) return;

  // 绑定事件
  // 顶栏图标：有未拆花礼 → 先开收花卡（花礼优先）；否则有对方未读留言 → 阅读（取最早一条）
  bellEl.addEventListener('click', () => {
    if (giftBell && typeof giftBell.onOpen === 'function') {
      giftBell.onOpen();
      return;
    }
    const incoming = getIncomingNotes();
    if (incoming.length > 0) openReadMode(incoming[0]);
  });

  // 纪念日面板里的写入口
  const writeBtn = document.getElementById('writeNoteBtn');
  if (writeBtn) {
    writeBtn.addEventListener('click', () => {
      // 关掉纪念日面板，打开留言写入弹窗
      closeAnniversaryPanel();
      openWriteMode();
    });
  }

  // 写入态：字数计数（实时更新 + 接近上限暖橙提示）+ 草稿自动保存
  if (inputEl) {
    inputEl.addEventListener('input', () => {
      updateCounter();
      debouncedSaveDraft();
      // 埋点：本次打开后第一次把输入框写成非空（漏斗第二段「真的开始写了」）。
      // 每次打开最多记一条 —— 否则每敲一个字就上报一次。
      if (!draftTouchedThisOpen && inputEl.value.trim()) {
        draftTouchedThisOpen = true;
        track('note_draft_started');
      }
    });
  }

  // 写入态按钮
  sendBtn.addEventListener('click', submitNote);
  document.getElementById('noteCancel').addEventListener('click', closeModal);
  // "阅/下一条"：最后一条长按珍藏，多条时点按翻页（长按手势在下方单独绑定）
  document.getElementById('noteDismiss').addEventListener('click', onDismiss);

  // 点遮罩关闭（仅写入态；阅读态无任何关闭入口，仪式进行中同样禁止 —— 2026-10-03 实测：
  // 长按抬起的 click 穿透到遮罩会把第一收点光爆吞掉；2026-12-31 定稿：阅读页只能
  // 「下一条」或长按 600ms「珍藏」退出，两者都消费当前留言）
  modalEl.addEventListener('click', (e) => {
    if (e.target === modalEl && writePane && !writePane.hidden && !ceremonyRunning) closeModal();
  });
  // ESC 关闭（仅写入态；阅读态 ESC 不作为退出路径）
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !modalEl.hidden && writePane && !writePane.hidden && !ceremonyRunning) {
      closeModal();
    }
  });
  // 阅读态长文自适应：视口变化（转屏 / 桌面缩放）时重算分档
  window.addEventListener('resize', () => {
    if (readPane && !readPane.hidden && modalEl && !modalEl.hidden) fitReadLetter();
  });

  // 拉取留言（逐条保留，按时间正序）
  await refreshNotes();
}

/**
 * 重新拉取留言并刷新铃铛（冷启动 / 断线重连 / 回前台共用）。
 * 为什么需要：留言**只在冷启动拉这一次**，而 Realtime 的复制槽不重放历史 ——
 * 断线期间（切后台被系统挂起、切网络、隧道）对方写的「心里话」本端永远收不到，
 * 表现是**顶栏铃铛一直不亮**，用户根本不知道有留言。
 * 所以断线重连 / 回前台必须补拉一次。
 *
 * ⚠️ 「拉取期间有新留言落地」时必须放弃本次替换（见 noteEventSeq）：
 * 否则会把刚由 Realtime 推来的那条抹掉 —— 反而制造了本函数要修的那个症状（铃铛不亮）。
 */
export async function refreshNotes() {
  const seqAtIssue = noteEventSeq;
  try {
    const fresh = await db.listNotes();
    if (noteEventSeq !== seqAtIssue) {
      console.warn('[messages] 补拉期间收到新留言落地，放弃本次整份替换以免抹掉它');
      return notes;
    }
    notes = fresh;
    refreshBell();
    return notes;
  } catch (err) {
    console.error('[messages] 加载留言失败:', err);
    return null;
  }
}

/** 对方发来的、我还没读的留言（可能多条） */
function getIncomingNotes() {
  return notes.filter((n) => n.authorId !== (currentUser && currentUser.id));
}

/**
 * 花礼提醒注入入口（bloom.js 调用）：有未拆花礼时传 { senderName, speciesName, onOpen }，否则 null。
 * 内部会与未读心里话合并刷新同一枚顶栏心意图标（花礼优先）。
 */
export function setGiftBell(info) {
  giftBell = info && typeof info === 'object' ? info : null;
  refreshBell();
}

/**
 * 刷新顶栏心意图标状态：
 *   - 有未拆花礼 → 显示 + 呼吸灯，信封上的小桃心换成五瓣小花（data-kind="flower"，花礼优先）
 *   - 否则有对方未读留言 → 显示 + 呼吸灯，桃心信封（data-kind="note"）
 *   - 都没有 → 隐藏（自己发的不会亮自己的铃铛）
 */
function refreshBell() {
  if (!bellEl) return;
  const incoming = getIncomingNotes();
  const hasGift = !!(giftBell && giftBell.senderName);
  if (hasGift || incoming.length > 0) {
    const wasHidden = bellEl.hidden; // 首亮才播入场（重复刷新不重播）
    bellEl.hidden = false;
    bellEl.dataset.kind = hasGift ? 'flower' : 'note';
    bellEl.classList.add('note-bell--glow');
    if (wasHidden) {
      bellEl.classList.remove('note-bell--arrive');
      void bellEl.offsetWidth; // 强制 reflow 重启动画
      bellEl.classList.add('note-bell--arrive');
    }
    if (hasGift) {
      const fromName = giftBell.senderName || 'ta';
      const spName = giftBell.speciesName || '花';
      bellEl.setAttribute('aria-label', `收到${fromName}送的一朵${spName}`);
      bellEl.title = `收到${fromName}送的${spName}`;
    } else {
      bellEl.setAttribute('aria-label', `ta 给你留了 ${incoming.length} 条话`);
      bellEl.title = `心里话 · ${incoming.length} 条未读`;
    }
  } else {
    bellEl.hidden = true;
    bellEl.dataset.kind = 'note';
    bellEl.classList.remove('note-bell--glow', 'note-bell--arrive');
    bellEl.removeAttribute('title');
  }
}

// ===== 写入态 =====

function openWriteMode() {
  if (ceremonyRunning) return;
  // 上一次关闭 / 发送的收尾可能还没到期（淡出 300ms、发送 112/260/1720ms）——
  // 必须先取消，否则它们到期会把本次刚打开的面板重新隐藏。见 closeModal 与 submitNote 的注释。
  cancelPendingClose();
  cancelPendingSendAnim();
  // 干净重置上一次发送留下的中间态：按钮挤压/塌缩/光点消失期间的类。
  // 不重置的话第二次打开会出现「按钮点不动」。
  if (sendBtn) {
    sendBtn.disabled = false;
    sendBtn.classList.remove('note-write__send--gone', 'nm-press', 'nm-gone');
  }
  clearChargingUi();
  // 清理阅读态可能残留的动效态（仪式进行中已被上面拦住）
  if (readPane) {
    readPane.classList.remove('note-read--leaving', 'note-read--ceremony');
    const letterEl = readPane.querySelector('.note-read__letter');
    if (letterEl) letterEl.classList.remove('fit-compact', 'fit-tight');
  }
  if (contentEl) contentEl.classList.remove('note-read__content--erode', 'note-read__content--scroll');
  // 埋点：漏斗第一段「产生了想写的意图」。
  // 口径 = 写作面板真的打开了（不是纪念日面板里那个按钮被点了一下），
  // 每次打开记一条 —— 这一段的绝对值不重要，重要的是它和后两段的比例。
  draftTouchedThisOpen = false;
  track('note_compose_opened');
  // 清理可能的 leaving 残留
  writePane.classList.remove('note-write--leaving');
  writePane.hidden = false;
  readPane.hidden = true;
  modalEl.hidden = false;
  requestAnimationFrame(() => modalEl.classList.add('note-modal--show'));
  if (inputEl) {
    // 回填当天草稿（没有则空）
    inputEl.value = loadDraft();
    // 轮换一句温柔的引导语
    inputEl.placeholder = PLACEHOLDER_POOL[Math.floor(Math.random() * PLACEHOLDER_POOL.length)];
    updateCounter();
    setTimeout(() => inputEl.focus(), 100);
  }
}

/** 实时更新字数指示器（≥180 暖橙提示） */
function updateCounter() {
  if (!inputEl || !countEl || !counterEl) return;
  const len = inputEl.value.length;
  countEl.textContent = len;
  counterEl.classList.toggle('note-write__counter--warn', len >= 180);
}

// ===== 草稿自动保存（按天 localStorage）=====
function todayKey() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `noteDraft_${y}${m}${day}`;
}
function loadDraft() {
  try { return localStorage.getItem(todayKey()) || ''; } catch { return ''; }
}
function debouncedSaveDraft() {
  clearTimeout(draftTimer);
  draftTimer = setTimeout(() => {
    try { localStorage.setItem(todayKey(), inputEl.value); } catch {}
  }, 300);
}
function clearDraft() {
  try { localStorage.removeItem(todayKey()); } catch {}
}

async function submitNote() {
  if (!inputEl || !currentUser || ceremonyRunning) return;
  const content = inputEl.value.trim();
  if (!content) return;

  cancelPendingSendAnim();
  sendBtn.disabled = true;
  inputEl.blur();
  sendBtn.classList.remove('nm-press', 'nm-gone', 'note-write__send--gone');

  const reduce = prefersReducedMotion();

  const resetWrite = () => {
    sendResetTimer = null;
    writePane.hidden = true;
    writePane.classList.remove('note-write--leaving');
    sendBtn.classList.remove('nm-press', 'nm-gone', 'note-write__send--gone');
    sendBtn.disabled = false;
  };

  if (reduce) {
    // 降级（reduced-motion）：不蓄力不飞行，按钮缩成一点淡出，直接送达
    sendBtn.classList.add('note-write__send--gone');
    closeModal();
    pulseHeart(heartEl, 'flat');
    sendResetTimer = setTimeout(resetWrite, 1050);
  } else {
    // 动效层任何同步异常都不能挡住下面的 db.sendNote（表现层异常不得挡住数据层）
    try {
      // 1) 0–120ms 按下蓄力（按钮挤压 + 暖光涨起；note-motion 内部负责暖光/小星）
      sendBtn.classList.add('nm-press');
      // 2) 112ms 按钮塌缩、胖心从按钮蹦出；260ms 弹层退场给飞行让位
      sendGoneTimer = setTimeout(() => {
        sendGoneTimer = null;
        sendBtn.classList.add('nm-gone');
      }, 112);
      sendCloseTimer = setTimeout(() => {
        sendCloseTimer = null;
        writePane.classList.add('note-write--leaving');
        // 两段收点编排与网络解耦：260ms（+300ms 淡出）关弹窗 → 320ms 起飞 →
        // 1100ms 撞进顶栏桃心接收（onArrived）。曾经这两步排在 await db.sendNote 之后 ——
        // 网络一慢，接收跳动就又落回弹窗未关的时段（2026-10-03 E2E 实测：heartAdd 早于 modalHidden，
        // 语义被破坏）。句柄用模块级的：面板可能在这些延时到期前被重新打开（发完一条立刻再写一条），
        // 那时必须能取消，否则新面板会被关掉/隐藏、按钮留在不可点态。
        closeModal();
      }, 260);
      // 3) 胖心沿弧线飞行（320–1100ms）→ 撞进顶栏桃心（1100–1650ms，onArrived）
      sendMotion = runNoteSend({
        root: document.body,
        sendBtn,
        heartEl,
        badgeEl: null,
        onArrived: () => pulseHeart(heartEl, 'motion'),
        onDone: () => { sendMotion = null; },
      });
      sendResetTimer = setTimeout(resetWrite, 1720);
    } catch (err) {
      console.error('[messages] 发送动效启动失败，降级继续发送:', err);
      cancelPendingSendAnim();
      // 清掉可能已创建了一半的动效覆盖层
      document.querySelectorAll('.nm-layer--send').forEach((el) => el.remove());
      sendBtn.classList.remove('nm-press', 'nm-gone');
      sendBtn.classList.add('note-write__send--gone');
      closeModal();
      pulseHeart(heartEl, 'flat');
      sendResetTimer = setTimeout(resetWrite, 1050);
    }
  }

  try {
    const note = await db.sendNote(content, currentUser.id);
    // 埋点：漏斗第三段「真的送出去了」。放在落库成功之后 ——
    // 发送失败的路径走下面的 catch，不该被记成一次付出。
    track('note_sent');
    // 本地追加（每条独立保留，连发多条互不覆盖）
    notes.push(note);
    notes.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    refreshBell(); // 自己发的不会亮铃铛
    clearDraft(); // 发送成功：清当天草稿
  } catch (err) {
    // 失败：撤销动画收尾（弹窗别关），恢复按钮和卡片
    cancelPendingSendAnim();
    cancelPendingClose();
    sendBtn.disabled = false;
    sendBtn.classList.remove('nm-press', 'nm-gone', 'note-write__send--gone');
    writePane.classList.remove('note-write--leaving');
    writePane.hidden = false;
    readPane.hidden = true;
    modalEl.hidden = false;
    requestAnimationFrame(() => modalEl.classList.add('note-modal--show'));
    const detail = err && (err.message || err.code) ? `${err.code || ''} ${err.message}` : '未知错误';
    showToast(`发送失败：${detail}`, { urgent: true });
  }
}

/** 当前正在阅读的那条留言（阅后即焚时用它定位删除） */
let readingNote = null;
/** 珍藏仪式进行中 —— 此间禁止遮罩/ESC/关闭按钮关弹窗（否则收点被弹窗淡出吞掉，2026-10-03 实测） */
let ceremonyRunning = false;

// ===== 阅读态（阅后即焚，逐条）=====

/**
 * 阅读态长文自适应（R2 定稿）：
 * 默认（封窗 214 / 正文 19px）→ fit-compact（封窗 150 / 18px）→ fit-tight（封窗 112 / 17px）
 * → 极矮屏/大量空行等仍溢出时，正文纸内滚动 + 底部渐隐（note-read__content--scroll）。
 * 必须在 modal 已显示（hidden=false）后测量，字体加载完成与 resize 时重算。
 */
function fitReadLetter() {
  if (!readPane || !contentEl || readPane.hidden) return;
  const letterEl = readPane.querySelector('.note-read__letter');
  if (!letterEl) return;
  letterEl.classList.remove('fit-compact', 'fit-tight');
  contentEl.classList.remove('note-read__content--scroll');
  void contentEl.offsetHeight;
  if (contentEl.scrollHeight > contentEl.clientHeight + 1) {
    letterEl.classList.add('fit-compact');
    void contentEl.offsetHeight;
    if (contentEl.scrollHeight > contentEl.clientHeight + 1) {
      letterEl.classList.add('fit-tight');
      void contentEl.offsetHeight;
    }
  }
  if (contentEl.scrollHeight > contentEl.clientHeight + 1) {
    contentEl.classList.add('note-read__content--scroll');
  }
}
function scheduleReadFit() {
  cancelAnimationFrame(readFitRaf);
  readFitRaf = requestAnimationFrame(() => {
    readFitRaf = requestAnimationFrame(() => {
      readFitRaf = 0;
      if (readPane && readPane.hidden === false) fitReadLetter();
    });
  });
}

function openReadMode(note) {
  if (!note || ceremonyRunning) return;
  // 同 openWriteMode：取消上一次关闭/发送的收尾，避免刚打开就被隐藏
  cancelPendingClose();
  cancelPendingSendAnim();
  clearChargingUi();
  clearPress();
  // 埋点：接收侧「对方真的打开了这条」。每次打开记一条（连读多条就是多条）。
  // 阅读态没有关闭入口，退出只有「下一条」或长按「珍藏」；焚毁发生在 flipToNext / onCherish 里。
  track('note_read');
  readingNote = note;
  pressDismissed = false;

  writePane.hidden = true;
  writePane.classList.remove('note-write--leaving');
  // 清理可能的 leaving / 仪式残留（连续阅多条时），再显示
  readPane.classList.remove('note-read--leaving', 'note-read--ceremony');
  if (contentEl) contentEl.classList.remove('note-read__content--erode');

  const author = userMap[note.authorId] || { displayName: 'ta' };
  // 显示还有几条未读（多条时给个轻提示）
  const remaining = getIncomingNotes().filter((n) => n.id !== note.id).length;
  if (fromEl) {
    fromEl.textContent = remaining > 0
      ? `${author.displayName} 悄悄对你说 · 还有 ${remaining} 条`
      : `${author.displayName} 悄悄对你说`;
  }
  if (contentEl) {
    // 逐字 span：长按充能逐字点亮 + 仪式逐字溶解都按字粒度驱动（textContent 整块做不到）。
    // 防注入不变：每个 span 只吃 textContent，不拼 HTML。
    contentEl.textContent = '';
    for (const ch of note.content) {
      const s = document.createElement('span');
      s.className = 'note-read__char';
      s.textContent = ch;
      contentEl.appendChild(s);
    }
  }
  // 按钮文案：还有下一条时显示「下一条」（点按翻页），最后一条显示「长按珍藏」
  // 只更新文案子节点，避免抹掉进度环结构
  const isLast = remaining === 0;
  if (dismissTextEl) dismissTextEl.textContent = isLast ? '长按珍藏' : '下一条';
  if (hintEl) {
    hintEl.textContent = isLast ? '轻轻阅过，珍藏于心' : '轻点「下一条」阅下一篇';
  }
  // 最后一条：长按手势；多条：点按翻页
  bindDismissGesture(isLast);
  readPane.hidden = false;
  modalEl.hidden = false;
  // 长文自适应：显示后先量一次；Web 字体就绪与 --show 落定后再各量一次（避免字宽变化后溢出）
  fitReadLetter();
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(() => {
      if (readPane && !readPane.hidden && modalEl && !modalEl.hidden) fitReadLetter();
    });
  }
  requestAnimationFrame(() => {
    modalEl.classList.add('note-modal--show');
    scheduleReadFit();
  });
}

/**
 * 绑定"阅/下一条"手势：
 *   - 最后一条（isLast）：pointerdown 长按 600ms 才珍藏；按住期间逐字点亮 + 进度环填满
 *     + 已点亮字面冒头的小光珠/小星，松手取消回退（字暗回、环归零）
 *   - 多条：click 即翻页
 * 每次打开重绑（先移除旧监听），避免上一条的 handler 残留。
 */
function bindDismissGesture(isLast) {
  if (!dismissBtn) return;
  // 先清理上一条的监听 + 长按状态
  clearPress();
  dismissBtn.onpointerdown = null;
  dismissBtn.onpointerup = null;
  dismissBtn.onpointerleave = null;
  dismissBtn.onpointercancel = null;

  if (isLast) {
    // 长按珍藏：充能感 = 文字随进度逐字点亮 + 按钮进度环 + 光珠冒头；满阈值进入仪式
    dismissBtn.onpointerdown = () => {
      if (ceremonyRunning) return;
      isPressing = true;
      pressDismissed = false;
      pressStart = performance.now();
      dismissBtn.classList.add('note-read__dismiss--pressing');
      cancelAnimationFrame(pressTimer);
      const step = () => {
        if (!isPressing) return;
        const p = Math.min(1, (performance.now() - pressStart) / PRESS_DURATION);
        updateCharge(p);
        if (p < 1) {
          pressTimer = requestAnimationFrame(step);
          return;
        }
        pressDismissed = true; // 长按成功，抑制后续 click
        isPressing = false; // 仪式已接管，松手不再回退充能态（避免 pointerup 时 resetCharge 干扰仪式）
        dismissBtn.classList.remove('note-read__dismiss--pressing');
        if (chargeFx) chargeFx.reset();
        onCherish(); // 仪式开始：文字透亮 → 逐字溶解 → 化心 → 两段飞行
      };
      pressTimer = requestAnimationFrame(step);
    };
    const release = () => {
      if (!isPressing) return;
      isPressing = false;
      cancelAnimationFrame(pressTimer);
      dismissBtn.classList.remove('note-read__dismiss--pressing');
      resetCharge(); // 松手回退：字暗回去、环归零（利落放弃）
    };
    dismissBtn.onpointerup = release;
    dismissBtn.onpointerleave = release;
    dismissBtn.onpointercancel = release;
  }
  // click handler 统一在 init 里绑过 onDismiss，多条时由它翻页；
  // 最后一条时若长按已成功（pressDismissed），onDismiss 里会跳过。
}

/** 充能可视化：逐字点亮（左→右）+ 按钮进度环（progress 0-1）+ 光珠冒头 */
function updateCharge(progress) {
  if (contentEl) {
    const chars = contentEl.querySelectorAll('.note-read__char');
    const lit = progress * chars.length;
    chars.forEach((c, i) => c.classList.toggle('note-read__char--lit', i < lit));
  }
  const ring = dismissBtn && dismissBtn.querySelector('.note-read__dismiss-ring rect');
  if (ring) ring.style.strokeDashoffset = String(100 - progress * 100);
  // 小光珠 / 小星从已点亮字面冒头（越按越多）
  if (progress > 0 && chargeFx) chargeFx.update(progress);
}
function resetCharge() {
  if (chargeFx) chargeFx.reset();
  updateCharge(0);
}
function clearChargingUi() {
  if (chargeFx) chargeFx.reset();
}

function clearPress() {
  cancelAnimationFrame(pressTimer);
  isPressing = false;
  if (dismissBtn) dismissBtn.classList.remove('note-read__dismiss--pressing');
  if (contentEl && dismissBtn) resetCharge();
}

/** 「阅/下一条」点击：多条翻页；最后一条由长按珍藏触发，长按成功后跳过此次 click */
function onDismiss() {
  // 长按刚刚成功触发了珍藏，跳过这次 click（pointerup 会紧接着触发 click）。
  // 必须先于 ceremonyRunning 判断，否则抑制标记会残留。
  if (pressDismissed) { pressDismissed = false; return; }
  if (ceremonyRunning) return;
  // 最后一条必须长按，单击不响应
  if (readingNote) {
    const remaining = getIncomingNotes().filter((n) => n.id !== readingNote.id).length;
    if (remaining === 0) return; // 最后一条：忽略单击
  }
  flipToNext();
}

/** 「下一条」点按翻页：即焚当前条（阅后即焚逐条语义），再看下一条 */
function flipToNext() {
  if (!readingNote) { closeModal(); return; }
  const current = readingNote;
  readingNote = null;
  clearPress();
  if (contentEl) contentEl.classList.remove('note-read__content--erode');
  // 阅后即焚：本地移除 + 后台即焚当前条
  notes = notes.filter((n) => n.id !== current.id);
  refreshBell();
  db.markNoteRead(current.id, currentUser.id)
    .then(() => db.deleteNote(current.id))
    .catch((err) => console.error('[messages] 阅后即焚失败:', err));
  // 还有下一条？淡出过渡后显示；否则关闭
  const next = getIncomingNotes()[0];
  if (next) {
    readPane.classList.add('note-read--leaving');
    setTimeout(() => {
      if (ceremonyRunning) return;
      // 这 300ms 里用户若已关闭弹窗，就不要再把下一条顶出来
      if (!modalEl || !modalEl.classList.contains('note-modal--show')) return;
      readPane.classList.remove('note-read--leaving');
      openReadMode(next);
    }, 300);
  } else {
    closeModal();
  }
}

/**
 * 长按珍藏（最后一条）：3D 玩具版四段收点（≈4.05s）——
 * 字化糖珠 → 聚成 3D 胖心 + 果冻心跳 → 光心吸收（第一收点：光爆 + 波纹环 + 小云朵，弹窗仍可见）→
 * 弹窗淡出 / 丝绒舞台接住暗场 → 光心二段飞行 → 顶栏桃心（第二收点）→ 即焚。
 */
function onCherish() {
  if (!readingNote) { closeModal(); return; }
  if (ceremonyRunning) return;
  const current = readingNote;
  readingNote = null;
  ceremonyRunning = true;
  clearChargingUi();

  let finishCalled = false;
  const finish = () => {
    if (finishCalled) return;
    finishCalled = true;
    ceremonyRunning = false;
    pressDismissed = false;
    cancelPendingClose();
    clearChargingUi();
    clearPress();
    document.body.classList.remove('cherish-stage-on');
    // 仪式结束：本地移除 + 后台删库（即焚）
    notes = notes.filter((n) => n.id !== current.id);
    refreshBell();
    db.markNoteRead(current.id, currentUser.id)
      .then(() => db.deleteNote(current.id))
      .catch((err) => console.error('[messages] 阅后即焚失败:', err));

    if (contentEl) contentEl.classList.remove('note-read__content--erode');
    if (readPane) {
      readPane.classList.remove('note-read--leaving', 'note-read--ceremony');
      readPane.hidden = true;
    }
    if (writePane) writePane.hidden = true;
    cancelPendingClose();
    if (modalEl) {
      modalEl.classList.remove('note-modal--show');
      modalEl.hidden = true;
    }
  };

  try {
    runNoteCherish({
      root: document.body,
      textEl: contentEl,
      heartEl,
      onModalFade: closeModal, // 光种即将起飞：弹窗淡出，露出顶栏 = 第二收点可见
      onArrive: () => pulseHeart(heartEl, prefersReducedMotion() ? 'flat' : 'motion'), // 第二收点
      done: finish,
    });
  } catch (err) {
    // 动效启动异常也必须收尾：否则 ceremonyRunning 永远为 true（弹窗不可关）+ 留言不焚毁
    console.error('[messages] 珍藏动效启动失败，强制收尾:', err);
    document.body.classList.remove('cherish-stage-on');
    document.querySelectorAll('.nm-layer--cherish, .cherish-stage').forEach((el) => el.remove());
    finish();
  }
}

// ===== 通用 =====

function closeModal() {
  if (!modalEl || modalEl.hidden) return;
  // 非仪式关闭时顺手停掉充能 rAF / 光珠，避免弹窗收起后还在空转
  if (!ceremonyRunning) {
    clearPress();
    clearChargingUi();
  }
  modalEl.classList.remove('note-modal--show');
  // 为什么这个收尾必须可取消（2026-12-07）：
  // 它延迟 300ms 等淡出动画结束，然后才把 hidden 置 true。若用户在这个窗口里
  // 重新打开面板（发完一条立刻再写一条、关闭途中点铃铛读新留言），到期的回调
  // 会把刚打开的面板重新设成 hidden —— 表现是「点开了又自己消失」。
  // test_note_ceremony 第 4 节（连续发两条）稳定复现：第二次 openWriteMode
  // 已把 hidden 置 false、--show 加回，300ms 后被打回 hidden=true。
  cancelPendingClose();
  closeTimer = setTimeout(() => {
    closeTimer = null;
    // 双保险：等待期间面板若已被重新打开（--show 回来了），这次关闭作废
    if (modalEl.classList.contains('note-modal--show')) return;
    modalEl.hidden = true;
    // 彻底重置两个 pane（防止关闭瞬间露出另一态）
    if (writePane) writePane.hidden = true;
    if (readPane) readPane.hidden = true;
  }, 300);
}

// ===== Realtime 回调（由 realtime.js 调用）=====

/** 有新留言（INSERT）—— 逐条保留，纯 id 去重 */
export function onNoteAdded(note) {
  if (!note) return;
  // id 去重（本端发送会回声）
  if (notes.some((n) => n.id === note.id)) return;
  noteEventSeq++; // 标记「本地已比任何在途补拉的快照更新」，见 refreshNotes
  notes.push(note);
  notes.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  refreshBell();
}

/** 留言被删除（阅后即焚 DELETE，或对方发新留言清掉了旧的） */
export function onNoteRemoved(id) {
  noteEventSeq++; // 同上：本地已更新，在途补拉的旧快照不许覆盖
  notes = notes.filter((n) => n.id !== id);
  refreshBell();
}

/** 留言被更新（标记已读 UPDATE）—— 发送方借此感知对方已读，但无需 UI 变化 */
export function onNoteUpdated(note) {
  if (!note) return;
  noteEventSeq++;
  notes = notes.map((n) => (n.id === note.id ? note : n));
  refreshBell();
}
