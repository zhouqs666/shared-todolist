/**
 * 成就（F-21）—— 视图渲染（S4）+ 反馈层（S5）
 *
 * 分工（改代码前先读，别把真相拆成两份）：
 *   · 判定口径 = achievement-rules.js（纯逻辑，本文件一行判定都不写）
 *   · 表结构 / RPC = supabase/migration-achievements.sql + db.js（本文件只调 db 的封装）
 *   · **视图切换状态**（当前是「收集图鉴」还是「成就」、关闭时是否标记贴纸已看）= sticker-book.js
 *     本文件只回答"成就视图里画什么"，不持有 activeView、不碰 seenStickerKeys。
 *
 * 本文件做四件事：
 *   ① 对账：拉 todos / notes / 成就账本 / 高水位 / 提醒数 → evaluateAchievements
 *      → 幂等写回 unlock / merge / 高水位 → 得到一份可渲染的视图快照（snapshot）
 *   ② 渲染：继续（多档未满星）→ 合体 → 已解锁按月份倒序 → 未解锁灰态垫底；
 *      四种卡片形态（普通 / 合体 / 满星 / 灰态）严格按 ~/Desktop/成就设计稿/01 05
 *   ③ 反馈三层：全屏解锁卡（新解锁 / 合体）· 底部胶囊（升阶 / 满星 / 对方触发的解锁）·
 *      普通进度推进无提示（G-03.1~3）
 *   ④ 双端去重：localStorage 已播签名 + Realtime 回声去重；冷启动的历史解锁只入账不补弹
 *
 * 三条硬口径：
 *   · 人称一律走 resolvePerson / momentText（触发者看「你」、另一方看「ta」、共同看「你们」；
 *     拖延大师无主语）。本文件**不拼人称**，只把 viewerId 传进去。
 *   · 未解锁条目不显示条件、不显示次数、不显示星阶（G-02.1/2/5）——
 *     灰态卡片只允许出现：灰图标 + 名称 + 一句 flavor。
 *   · 成就永不阻断待办主流程：所有读写失败静默降级（视图显示"读不到"，不抛错）。
 *
 * 降级链（S5，不新写 WebGL）：全屏卡是纯 DOM + CSS 星空（设计稿 02 的 radial-gradient 搬法），
 * 动效只在 isFxEnabled() 且未 reduce-motion 时挂上；组件异常时退化为「不弹卡」，
 * 成就本身仍可在列表里看到 —— 与 reveal-card.js 的降级原则一致，但不需要它的 3D/粒子层。
 */

import { db } from './db.js';
import {
  ACHIEVEMENTS, ACHIEVEMENT_BY_KEY, ACHIEVEMENT_KEYS,
  evaluateAchievements, resolvePerson, momentText, formatMonthDayTime, shanghaiParts,
  levelOf, flowerOf, fertilizerCount, titleOf, FLOWER_STAGES,
} from './achievement-rules.js';
import { isFxEnabled } from './theme.js';
import { showToast } from './toast.js';
import { supabase } from './supabase.js';
import { FALLBACK_AVATAR } from './avatars.js';

/** 成就视图容器的 id（index.html 里静态存在，初始 hidden；显隐由 sticker-book.js 管） */
export const ACHIEVEMENTS_VIEW_ID = 'achievementView';

/** 已播签名（localStorage）：`key:stage` / `key:merge`，用于双端与多次对账去重 */
const PLAYED_KEY = 'achievementCelebratedKeys';
/** 对账最小间隔：render 每次都会请求，真正的网络往返要压住 */
const SYNC_MIN_INTERVAL_MS = 15000;
/** 事件（添加/完成/删除/Realtime）触发的合并窗口 */
const SYNC_DEBOUNCE_MS = 1600;
/** 对方触发的解锁只在"刚刚发生"时才提示（G-03.5：不在线不补播） */
const CELEBRATE_FRESH_MS = 10 * 60 * 1000;
/**
 * E2E 跑批开关（与 theme.js 的 __e2e_fx_off 同一模式，生产没有任何入口写它）：
 * 成就反馈层会盖住整屏/底部，其它用例（完成撤销、盲盒完成态…）的断言会被挡，
 * 所以 e2e_common.login() 默认关掉；只有 test_achievements.py 会主动打开来真测两层反馈。
 */
const E2E_FEEDBACK_KEY = '__e2e_achievement_feedback';

/** 底部胶囊停留时长（G-03.2：4 秒） */
const CAPSULE_MS = 4000;
/** 一件一件的最后一档（进度条分母） */
const ONE_BY_ONE_TARGET = 365;

// ===== 图标（描边跟随 currentColor；颜色由卡片形态的 CSS 决定）=====

const ICONS = {
  night_owl: '<path d="M20 14.8A8.6 8.6 0 1 1 9.2 4a7 7 0 0 0 10.8 10.8z"/>'
    + '<circle cx="17.6" cy="5.4" r="1.05" fill="currentColor" stroke="none"/>'
    + '<circle cx="20.5" cy="9.2" r=".75" fill="currentColor" stroke="none"/>',
  early_bird: '<circle cx="12" cy="12" r="4"/>'
    + '<path d="M12 3.2v2M12 18.8v2M3.2 12h2M18.8 12h2M5.8 5.8l1.4 1.4M16.8 16.8l1.4 1.4M18.2 5.8l-1.4 1.4M7.2 16.8l-1.4 1.4"/>',
  first_thing: '<path d="M6 20V4"/><path d="M6 5h11l-2 3 2 3H6"/>',
  one_by_one: '<path d="M4 7h11M4 12h11M4 17h6"/><path d="M16.4 16.2l1.9 1.9 3.4-3.8"/>',
  frequent_visit: '<path d="M5.5 20V11a6.5 6.5 0 0 1 13 0v9"/><path d="M4 20h16"/>',
  procrastinator: '<path d="M7 3h10M7 21h10"/><path d="M8.4 3v2.6L12 10l-3.6 4.4V21"/>'
    + '<path d="M15.6 3v2.6L12 10l3.6 4.4V21"/>',
  cleaner: '<path d="M9 21V9.6l7-5.6V21"/><path d="M5.5 21h13"/><path d="M9 12h7"/>',
  telepathy: '<path d="M4 6.5h9.2a3.2 3.2 0 0 1 3.2 3.2v2.6a3.2 3.2 0 0 1-3.2 3.2H8.4L4 18.4z"/>'
    + '<path d="M18.4 7.4h1.2M19.6 11.2h1.4"/>',
  heart_sync: '<circle cx="9" cy="12" r="4.6"/><circle cx="15" cy="12" r="4.6"/>',
  remember_for_them: '<path d="M6 16.5V11a6 6 0 0 1 12 0v5.5"/><path d="M4 16.5h16"/>'
    + '<path d="M10 20a2 2 0 0 0 4 0"/>',
  ten_letters: '<rect x="3.5" y="6" width="17" height="12" rx="2"/><path d="M4 7l8 6 8-6"/>',
};

const STAR_PATH = 'M5 .8 6.2 3.6 9.2 4 7 6.1 7.6 9.1 5 7.6 2.4 9.1 3 6.1.8 4 3.8 3.6z';

function iconSvg(key, size = 21) {
  const body = ICONS[key] || ICONS.first_thing;
  return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor"`
    + ' stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'
    + body + '</svg>';
}

/** 星阶：亮星 #e8a33d / 空星 #dcc2d0 描边（设计稿 01：11px，gap 4） */
function starsHtml(filled, total) {
  let out = '';
  for (let i = 0; i < total; i++) {
    const on = i < filled;
    out += `<svg class="achievement-star${on ? ' achievement-star--on' : ''}" viewBox="0 0 10 10" aria-hidden="true">`
      + `<path d="${STAR_PATH}"/></svg>`;
  }
  return out;
}

// ===== 模块状态 =====

/** 当前视角与伙伴（initAchievements 注入） */
let viewer = null;
let partner = null;
/** app.js 注入的称呼/头像解析（惰性读 userMap，避免复制一份档案） */
let nameOf = null;
let avatarOf = null;
/** app.js 注入的称号读写（profiles.equipped_title 的真相在 userMap，避免两处各存一份） */
let titleOfUser = null;
let onTitleChange = null;
/** 我在佩戴的称号（本地缓存；写入成功后与 userMap 同步） */
let equippedTitle = null;
/** 默认佩戴写入进行中（防同一轮对账重复写） */
let equipping = false;
/** 称号 sheet（同一时刻只开一个） */
let titleSheet = null;

/** 最近一次对账得到的视图快照（渲染只读它，渲染时绝不发请求） */
let snapshot = null;
/** 最近一次对账失败的原因（仅用于空态文案，不展示给后端） */
let loadError = null;
/** 进行中的对账 Promise（并发合并） */
let syncing = null;
/** 对账进行中又收到"要庆祝"的请求（不能丢）：结束后补跑一轮 */
let celebrateQueued = false;
let lastSyncAt = 0;
let debounceTimer = null;

/** 两人合计打开次数（冷启动 increment 一次，后续对账沿用） */
let totalOpenCount = null;

/** Realtime 频道 */
let channel = null;

// ===== 小工具 =====

function pad2(n) {
  return String(n).padStart(2, '0');
}

/** ISO → 「12月11日」（按 Asia/Shanghai，禁设备时区） */
function monthDayText(iso) {
  const p = shanghaiParts(iso);
  return p ? `${p.month}月${p.day}日` : '';
}

/** ISO → 「12月11日 01:47」（卡片上的解锁时刻：日期 + 时间，不带分隔符，省宽度） */
function momentStamp(iso) {
  const p = shanghaiParts(iso);
  return p ? `${p.month}月${p.day}日 ${pad2(p.hour)}:${pad2(p.minute)}` : '';
}

/** ISO → 「12月11日 · 01:47」 */
function dateTimeText(iso) {
  const p = shanghaiParts(iso);
  return p ? `${p.month}月${p.day}日 · ${pad2(p.hour)}:${pad2(p.minute)}` : '';
}

/** ISO → 「2026 年 12 月」（月份分隔线） */
function monthKeyText(iso) {
  const p = shanghaiParts(iso);
  return p ? `${p.year} 年 ${p.month} 月` : '';
}

function avatarUrl(userId) {
  try {
    const url = avatarOf ? avatarOf(userId) : null;
    return url || FALLBACK_AVATAR;
  } catch {
    return FALLBACK_AVATAR;
  }
}

function nameLabel(userId) {
  try {
    return (nameOf && nameOf(userId)) || '?';
  } catch {
    return '?';
  }
}

/** 读已播签名；localStorage 不可用时返回空数组（退化为"不弹"，宁可不弹也不重复弹） */
function readPlayed() {
  try {
    const raw = localStorage.getItem(PLAYED_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr.filter((s) => typeof s === 'string') : [];
  } catch {
    return [];
  }
}

function writePlayed(list) {
  try {
    // 有界：只保留最近 120 个签名（11 条 × 4 档 + 3 组合体，远小于上限）
    localStorage.setItem(PLAYED_KEY, JSON.stringify(list.slice(-120)));
  } catch { /* 隐私模式等场景：弹窗去重失效但不影响功能 */ }
}

// ===== 对账：拉数据 → 判定 → 幂等写回 → 视图快照 =====

/** 把 evaluate 的结果与账本合并成"视图真相"（账本优先记录已发生的事实） */
function buildSnapshot(result, ledger) {
  const ledgerMap = new Map((ledger || []).map((row) => [row.key, row]));
  const me = viewer ? viewer.id : null;

  const items = ACHIEVEMENTS.map((def) => {
    const live = result.achievements[def.key] || { stage: 0 };
    const row = ledgerMap.get(def.key) || null;
    const stage = Math.max(live.stage || 0, row ? row.stage || 0 : 0);
    // 署名以账本为准（第一次解锁时记下的那次才是"谁触发的"），账本缺列时回落到实时判定
    const triggeredBy = (row && row.triggeredBy) || live.triggeredBy || null;
    const at = (row && row.unlockedAt) || live.at || null;
    // 升阶时刻（底部胶囊的新鲜度判定用它：解锁可能发生在很久以前，升阶才是"刚刚"）
    const lastAt = (row && row.upgradedAt) || live.at || at;
    // 判定不再成立（如撤销完成）时，账本里存的 progress 就是当时的 meta —— 文案不能因此断掉
    const liveMeta = live.meta && Object.keys(live.meta).length ? live.meta : null;
    const storedMeta = row && row.progress && Object.keys(row.progress).length ? row.progress : null;
    const meta = liveMeta || storedMeta || null;
    const count = (liveMeta && typeof liveMeta.count === 'number')
      ? liveMeta.count
      : (storedMeta && typeof storedMeta.count === 'number' ? storedMeta.count : null);
    const mergeLive = result.merges[def.key] || null;
    const mergedAt = (row && row.mergedAt) || (mergeLive && mergeLive.merged ? mergeLive.at : null);

    // 文案兜底：账本行可能来自别的客户端 / 旧版本，meta 缺字段时 momentText 会拼出
    // 「完成的第一条，是「」」「有一条从 放到今天」这种断句 —— 宁可回落到 flavor。
    const rawMoment = stage > 0
      ? momentText(def.key, { key: def.key, at, triggeredBy, count, meta: meta || {} }, { viewerId: me })
      : '';
    const moment = isBrokenMoment(rawMoment) ? '' : rawMoment;

    return {
      key: def.key,
      name: def.name,
      flavor: def.flavor,
      subject: def.subject,
      stageCount: def.stageCount,
      stage,
      achieved: stage > 0,
      // 「满星」是**多档成就**走完全部档位的形态（金底图标 / 暖白卡面）；
      // 单档成就（夜猫子等）解锁即终点，不套满星视觉，否则每张卡都金光闪闪
      fullStar: def.stageCount > 1 && stage >= def.stageCount,
      at,
      lastAt,
      triggeredBy,
      meta,
      count,
      moment,
      mergedAt,
      mergeName: def.mergeName,
      person: resolvePerson(def.key, triggeredBy, me),
    };
  });

  const merges = [];
  for (const def of ACHIEVEMENTS) {
    if (!def.mergeKey) continue;
    const item = items.find((i) => i.key === def.mergeKey);
    if (!item || !item.mergedAt) continue;
    const mergeLive = result.merges[def.mergeKey] || {};
    merges.push({
      key: def.mergeKey,
      name: def.mergeName,
      icon: def.mergeKey,
      at: item.mergedAt,
      desc: mergeDesc(def.mergeKey, mergeLive.meta, item, me),
      unlockName: item.name,
    });
  }

  const unlockedCount = items.filter((i) => i.achieved).length;
  const achievedItems = items.filter((i) => i.achieved);
  return {
    items,
    merges,
    unlockedCount,
    mergeCount: merges.length,
    total: ACHIEVEMENT_KEYS.length,
    // 奖励两条线（S6）：等级看全部 11 条，花只看那 8 条非里程碑成就（§4.3）
    level: levelOf(unlockedCount),
    flower: flowerOf(fertilizerCount(achievedItems)),
    equippedTitle,
    loadedAt: Date.now(),
  };
}

/** 判定"真实时刻"是否被缺失的 meta 拼坏了（空书名号 / 空日期 / 0 天） */
function isBrokenMoment(text) {
  if (!text) return false;
  return /「\s*」|undefined|NaN|从\s+放到|第 0 条/.test(text);
}

/** 合体文案：平行结构（你 … · ta …）；无 meta 时给一句中性的兜底 */
function mergeDesc(key, meta, item, me) {
  const byUser = meta && meta.byUser;
  if (!byUser) return '两个人都做到了，才合成了它';
  const who = (uid) => (uid === me ? '你' : 'ta');
  const others = (partner && byUser[partner]) || null;
  const mine = viewer && byUser[viewer.id];

  if (key === 'night_owl') {
    const a = mine && mine.at ? `${who(viewer.id)} ${formatMonthDayTime(mine.at)}` : '';
    const b = others && others.at ? `${who(partner)} ${formatMonthDayTime(others.at)}` : '';
    return [a, b].filter(Boolean).join(' · ') || '两个人都熬过一次夜，才合成了它';
  }
  if (key === 'one_by_one') {
    const a = mine && typeof mine.count === 'number' ? `${who(viewer.id)} ${mine.count} 条` : '';
    const b = others && typeof others.count === 'number' ? `${who(partner)} ${others.count} 条` : '';
    return [a, b].filter(Boolean).join(' · ') || '两个人都完成了五十件，才合成了它';
  }
  if (key === 'procrastinator') {
    const days = Object.values(byUser)
      .map((v) => (v && typeof v.days === 'number' ? v.days : null))
      .filter((d) => d !== null)
      .sort((x, y) => y - x);
    if (days.length >= 2) return `一条放了 ${days[0]} 天，另一条 ${days[1]} 天`;
  }
  return item.moment || '两个人都做到了，才合成了它';
}

/**
 * 一次对账。幂等、可并发合并、失败静默（视图退回上一次快照）。
 * @param {Object} [opts]
 * @param {boolean} [opts.celebrate=true] 是否允许弹反馈（冷启动只能传 false：历史解锁不补弹）
 * @param {string}  [opts.reason] 仅用于日志
 * @param {boolean} [opts.force] 无视最小间隔（Realtime / 测试）
 */
export function syncAchievements(opts = {}) {
  if (!viewer) return Promise.resolve(snapshot);
  if (syncing) {
    // 正在对账时又来了一个"要庆祝"的请求（典型：冷启动拉数期间对方刚解锁）：
    // 不能直接丢掉 —— 冷启动那轮 celebrate=false，事件会被它吞掉。
    if (opts.celebrate !== false) celebrateQueued = true;
    return syncing;
  }
  const { celebrate = true, reason = 'manual', force = false } = opts;
  if (!force && Date.now() - lastSyncAt < SYNC_MIN_INTERVAL_MS) return Promise.resolve(snapshot);

  const startedAt = Date.now();
  syncing = (async () => {
    lastSyncAt = startedAt;
    try {
      const [todos, notes, ledger, progress, reminders] = await Promise.all([
        db.listTodos(),
        db.listNotesForAchievements(),
        db.listAchievements(),
        db.listAchievementProgress(),
        db.countPartnerReminderSet(),
      ]);

      const result = evaluateFor({
        todos, notes, ledger, progress, reminders,
      });
      const wrote = await persistWrites(
        result, new Map((ledger || []).map((r) => [r.key, r])), progress,
      );
      snapshot = buildSnapshot(result, mergeLedgerWithLive(ledger, result));
      loadError = null;
      renderIfMounted();
      // 称号：从没佩戴过时自动戴上最新解锁的那个（§4.4「默认佩戴最新解锁的」）。
      // 只补"空"、不在每次对账时改戴 —— 否则用户手动换的称号会被实时对账顶回去。
      ensureDefaultTitle();
      if (celebrate) celebrateNew(wrote);
      else markAllPlayed(startedAt, wrote);
      return snapshot;
    } catch (err) {
      loadError = (err && err.message) || String(err);
      console.warn('[achievements] 对账失败（保留上次快照）:', loadError);
      renderIfMounted();
      return snapshot;
    } finally {
      syncing = null;
      if (celebrateQueued) {
        celebrateQueued = false;
        // 让排队的那一轮走"新解锁"路径（force 越过最小间隔；强信号来自 Realtime）
        setTimeout(() => {
          syncAchievements({ celebrate: true, reason: 'queued', force: true }).catch(() => {});
        }, 60);
      }
    }
  })();
  return syncing;
}

/** 组判定入参（补人称与提醒数的文案归属，不改任何判定口径） */
function evaluateFor({ todos, notes, ledger, progress, reminders }) {
  const result = evaluateAchievementsSafe({
    userIds: [viewer.id, partner].filter(Boolean),
    viewerId: viewer.id,
    partnerId: partner || null,
    todos,
    notes,
    progress,
    totalOpenCount: totalOpenCount === null ? undefined : totalOpenCount,
    reminderSetEvents: reminders,
    lastCountedAt: (ledger || [])
      .map((r) => r.lastCountedAt)
      .filter(Boolean)
      .sort()
      .pop() || null,
  });
  // 文案补丁（不是判定）：替 ta 记着 的 RPC 只返回"我给对方设了几次"，
  // judgeRememberForThem(number) 拿不到署名者 —— 这里补成当前用户，
  // 否则同一份数据在触发者端会被念成「ta 为你设过十次」。
  const remember = result.achievements.remember_for_them;
  if (remember && remember.achieved && !remember.triggeredBy) remember.triggeredBy = viewer.id;
  return result;
}

/** evaluateAchievements 的容错壳：判定模块抛错不能把视图带崩 */
function evaluateAchievementsSafe(input) {
  try {
    return evaluateAchievements(input);
  } catch (err) {
    console.warn('[achievements] 判定异常（按空结果渲染）:', err && err.message);
    return {
      achievements: ACHIEVEMENT_KEYS.reduce((acc, key) => {
        acc[key] = { key, achieved: false, stage: 0, at: null, triggeredBy: null, count: null, meta: null };
        return acc;
      }, {}),
      merges: { night_owl: { merged: false }, one_by_one: { merged: false }, procrastinator: { merged: false } },
      unlockedCount: 0,
    };
  }
}

/**
 * 写回：解锁 / 合体 / 高水位。全部失败静默（下次对账补齐）。
 * @returns {Promise<Set<string>>} 本次由**本端**写下的成就键 —— 反馈层据此判断
 *   「是我触发的（全屏卡）」还是「对方触发的（底部胶囊）」。不能只看 triggered_by：
 *   无主体成就（常来看看 / 一件一件 / 清道夫…）它可能为 null。
 */
async function persistWrites(result, ledgerMap, progress) {
  const writes = [];
  const wroteBySelf = new Set();
  for (const key of ACHIEVEMENT_KEYS) {
    const live = result.achievements[key] || {};
    const row = ledgerMap.get(key);
    const rowStage = row ? row.stage || 0 : 0;
    if ((live.stage || 0) > rowStage) {
      writes.push(db.unlockAchievement(key, live.stage, live.at, live.meta || {}));
      wroteBySelf.add(key);
    }
    const count = live.meta && typeof live.meta.count === 'number' ? live.meta.count : null;
    if (count !== null) {
      const stored = Number((progress && progress[key]) || 0);
      if (count > stored) writes.push(db.setAchievementProgress(key, count, viewer.id));
    }
  }
  for (const merge of Object.values(result.merges || {})) {
    if (!merge || !merge.merged) continue;
    const row = ledgerMap.get(merge.key);
    if (!row || !row.mergedAt) {
      writes.push(db.mergeAchievement(merge.key, merge.at));
      wroteBySelf.add(merge.key);
    }
  }
  if (writes.length) await Promise.allSettled(writes);
  return wroteBySelf;
}

/** 写回后把"服务端可能已变"的账本与本次判定合并（渲染不必再拉一次接口） */
function mergeLedgerWithLive(ledger, result) {
  const map = new Map((ledger || []).map((r) => [r.key, { ...r }]));
  for (const key of ACHIEVEMENT_KEYS) {
    const live = result.achievements[key] || {};
    const row = map.get(key) || { key, stage: 0 };
    const stage = Math.max(row.stage || 0, live.stage || 0);
    map.set(key, {
      ...row,
      stage,
      triggeredBy: row.triggeredBy || live.triggeredBy || null,
      unlockedAt: row.unlockedAt || (live.stage ? live.at : null),
      progress: { ...(row.progress || {}), ...(live.meta || {}) },
    });
  }
  for (const merge of Object.values(result.merges || {})) {
    if (!merge || !merge.merged) continue;
    const row = map.get(merge.key) || { key: merge.key };
    map.set(merge.key, { ...row, mergedAt: row.mergedAt || merge.at });
  }
  return Array.from(map.values());
}

// ===== 反馈层（S5）=====

/**
 * 冷启动 / 视图刷新：全部记为已播，但不弹（G-04.4 / G-03.5：历史解锁不补播）。
 * @param {number} [startedAt] 本轮对账开始时刻：**晚于它出现的行不算历史** ——
 *   对方在本端拉数期间刚解锁的那条要留给下一轮（否则会被冷启动静默吞掉）。
 */
function markAllPlayed(startedAt = 0, wroteBySelf = new Set()) {
  if (!snapshot) return;
  const set = new Set(readPlayed());
  // 本轮**自己写下的**行必须标记（否则下一轮会把它当新解锁弹一张卡）；
  // 只把"别人在本轮拉数期间刚写的"留给下一轮（G-03.4 的实时胶囊）。
  const isFreshPeerWrite = (key, at) => startedAt && at && at >= startedAt - 2000
    && !wroteBySelf.has(key);
  for (const item of snapshot.items) {
    if (!item.achieved) continue;
    const at = item.lastAt ? Date.parse(item.lastAt) : 0;
    if (isFreshPeerWrite(item.key, at)) continue;
    set.add(`${item.key}:${item.stage}`);
  }
  for (const merge of snapshot.merges) {
    const at = merge.at ? Date.parse(merge.at) : 0;
    if (isFreshPeerWrite(merge.key, at)) continue;
    set.add(`${merge.key}:merge`);
  }
  writePlayed(Array.from(set));
}

/**
 * 会话内对账到新解锁：触发者全屏卡 / 对方底部胶囊 / 升阶满星胶囊。
 * ⚠️ 判据必须是**合并后的快照**（账本 ∪ 实时判定），不能只看 evaluate 的结果：
 * 十封信/心有灵犀/替 ta 记着 这类计数成就的历史值存在账本里，实时判定可能算不出，
 * 只看 live 会漏掉"对方刚解锁但本端算不出来"的那一条（实测踩过）。
 */
function feedbackSuppressed() {
  try {
    return localStorage.getItem(E2E_FEEDBACK_KEY) === 'off';
  } catch {
    return false;
  }
}

function celebrateNew(wroteBySelf = new Set()) {
  if (!snapshot) return;
  if (feedbackSuppressed()) {
    markAllPlayed();
    return;
  }
  const playedSet = new Set(readPlayed());
  const items = [];
  const now = Date.now();

  for (const item of snapshot.items) {
    if (!item.achieved) continue;
    const sig = `${item.key}:${item.stage}`;
    if (playedSet.has(sig)) continue;
    playedSet.add(sig);
    // 是谁触发的：本端写下的 / 单人成就的署名者 = 我；其余算对方（G-03.4）
    // 无主体成就（none）没有"你/ta"可言，对方端也只报「… · 升到 ★★」这种中性文案
    const isMine = wroteBySelf.has(item.key)
      || (item.subject === 'single' && item.triggeredBy === viewer.id);
    const isPeer = !isMine && (item.subject === 'single' || item.subject === 'group');
    const age = item.lastAt ? now - Date.parse(item.lastAt) : 0;
    // 超过新鲜窗口 = 不是"刚刚发生"（离线期间/历史解锁），只入账不提示（G-03.5）
    if (age > CELEBRATE_FRESH_MS) continue;
    items.push({
      kind: isMine && item.stage === 1 ? 'card' : 'capsule',
      reason: isPeer ? 'partner' : (item.fullStar ? 'full' : 'stage'),
      key: item.key,
      name: item.name,
      stage: item.stage,
      stageCount: item.stageCount,
      at: item.lastAt || item.at,
      triggeredBy: item.triggeredBy || null,
      moment: item.moment || '',
      flavor: item.flavor,
      merge: false,
    });
  }

  for (const merge of snapshot.merges) {
    const sig = `${merge.key}:merge`;
    if (playedSet.has(sig)) continue;
    playedSet.add(sig);
    const age = merge.at ? now - Date.parse(merge.at) : 0;
    // 合体是「二次庆祝」（G-03.1）：两端各弹一次，由本端签名去重
    if (age > CELEBRATE_FRESH_MS) continue;
    const main = snapshot.items.find((i) => i.key === merge.key) || {};
    items.push({
      kind: 'card',
      reason: 'merge',
      key: merge.key,
      name: merge.name,
      merge: true,
      stage: 0,
      stageCount: 0,
      at: merge.at,
      triggeredBy: main.triggeredBy || null,
      moment: merge.desc,
      flavor: '两个人都做到了，才合成了它',
    });
  }

  writePlayed(Array.from(playedSet));
  if (!items.length) return;
  // 新解锁优先全屏（一次只弹一张，其余排队）；其余走胶囊
  const cards = items.filter((i) => i.kind === 'card');
  const capsules = items.filter((i) => i.kind === 'capsule');
  cards.forEach(enqueueCard);
  if (capsules.length) showCapsule(capsules[capsules.length - 1]);
}

// ---- 全屏解锁卡 ----

let unlockUi = null;
const cardQueue = [];
let cardOpen = false;

function buildUnlockUi() {
  const root = document.createElement('div');
  root.id = 'achievementUnlock';
  root.className = 'achievement-unlock hidden';
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-label', '成就解锁');
  root.innerHTML = `
    <div class="achievement-unlock__stars" aria-hidden="true"></div>
    <div class="achievement-unlock__stage">
      <div class="achievement-unlock__card">
        <p class="achievement-unlock__kicker">成 就</p>
        <div class="achievement-unlock__rule" aria-hidden="true"></div>
        <div class="achievement-unlock__badge"><span class="achievement-unlock__badge-in"></span></div>
        <h2 class="achievement-unlock__name"></h2>
        <p class="achievement-unlock__sub"></p>
        <p class="achievement-unlock__quote"></p>
        <div class="achievement-unlock__who"></div>
      </div>
      <button class="achievement-unlock__btn" type="button">收 下</button>
    </div>`;
  document.body.appendChild(root);
  root.querySelector('.achievement-unlock__btn').addEventListener('click', closeUnlockCard);
  root.addEventListener('click', (e) => {
    // 点暗场 = 收下（与纪念卡/开出卡片一致的随手关闭口径）
    if (e.target === root) closeUnlockCard();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (!unlockUi || unlockUi.root.classList.contains('hidden')) return;
    // 只关最上面这层，不连坐背后的图鉴弹层
    e.stopPropagation();
    closeUnlockCard();
  }, true);
  unlockUi = {
    root,
    badge: root.querySelector('.achievement-unlock__badge-in'),
    name: root.querySelector('.achievement-unlock__name'),
    sub: root.querySelector('.achievement-unlock__sub'),
    quote: root.querySelector('.achievement-unlock__quote'),
    who: root.querySelector('.achievement-unlock__who'),
    btn: root.querySelector('.achievement-unlock__btn'),
  };
  return unlockUi;
}

function ensureUnlockUi() {
  return unlockUi || buildUnlockUi();
}

function enqueueCard(payload) {
  cardQueue.push(payload);
  if (!cardOpen) drainCardQueue();
}

/** 一次只展示一张：正在展示时直接返回，收下后由 closeUnlockCard 再取下一张 */
function drainCardQueue() {
  if (cardOpen) return;
  const next = cardQueue.shift();
  if (!next) return;
  showUnlockCard(next);
}

function showUnlockCard(payload) {
  const ui = ensureUnlockUi();
  cardOpen = true;
  ui.root.classList.toggle('achievement-unlock--merge', Boolean(payload.merge));
  ui.root.dataset.key = payload.key || '';
  ui.root.dataset.merge = payload.merge ? '1' : '';
  ui.root.classList.toggle('achievement-unlock--no-anim', !isFxEnabled());
  ui.badge.innerHTML = iconSvg(payload.key, 26);
  ui.name.textContent = payload.name;
  ui.sub.textContent = payload.merge
    ? `${monthDayText(payload.at)} · 合体`
    : dateTimeText(payload.at) || monthDayText(payload.at);
  ui.quote.textContent = payload.flavor || '';
  ui.who.innerHTML = '';
  const faces = whoFaces(payload);
  for (const face of faces) {
    const el = document.createElement('span');
    el.className = `achievement-unlock__face achievement-unlock__face--${face.on ? 'on' : 'off'}`;
    if (face.avatar) {
      const img = document.createElement('img');
      img.src = face.avatar;
      img.alt = '';
      img.addEventListener('error', () => { img.src = FALLBACK_AVATAR; }, { once: true });
      el.appendChild(img);
    }
    el.title = face.name || '';
    ui.who.appendChild(el);
  }
  ui.root.classList.remove('hidden');
  ui.btn.focus({ preventScroll: true });
}

/**
 * 署名双头像：触发者实心、另一位淡（G-01.5 / 设计稿 02）。
 * person：you → 我实/ta 淡；partner → ta 实/我淡；group → 都实；none → 我实/ta 淡。
 */
function whoFaces(payload) {
  if (!viewer) return [];
  const person = payload.merge
    ? 'group'
    : resolvePerson(payload.key, payload.triggeredBy, viewer.id);
  const me = { userId: viewer.id, on: person !== 'partner', avatar: avatarUrl(viewer.id), name: nameLabel(viewer.id) };
  if (!partner) return [me];
  const other = { userId: partner, on: person === 'partner' || person === 'group', avatar: avatarUrl(partner), name: nameLabel(partner) };
  return person === 'partner' ? [other, { ...me, on: false }] : [me, other];
}

function closeUnlockCard() {
  if (!unlockUi || unlockUi.root.classList.contains('hidden')) return;
  unlockUi.root.classList.add('hidden');
  cardOpen = false;
  // 收下后再取队列里的下一张（drainCardQueue 自己会守住"不打断正在展示的卡"）
  if (cardQueue.length) setTimeout(drainCardQueue, 260);
}

// ---- 底部胶囊 ----

let capsuleUi = null;
let capsuleTimer = null;

function ensureCapsuleUi() {
  if (capsuleUi) return capsuleUi;
  const root = document.createElement('div');
  root.id = 'achievementCapsule';
  root.className = 'achievement-capsule hidden';
  root.setAttribute('role', 'status');
  root.innerHTML = `
    <span class="achievement-capsule__icon" aria-hidden="true">${starsHtml(3, 3)}</span>
    <span class="achievement-capsule__body">
      <span class="achievement-capsule__title"></span>
      <span class="achievement-capsule__sub"></span>
    </span>
    <button class="achievement-capsule__go" type="button">看看
      <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor"
        stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>
    </button>`;
  document.body.appendChild(root);

  const go = () => {
    hideCapsule();
    // 点胶囊 = 进成就页（G-03.2）；入口状态仍由 sticker-book.js 管
    import('./sticker-book.js')
      .then((m) => m.openAchievementsPanel && m.openAchievementsPanel())
      .catch((err) => console.warn('[achievements] 打开成就页失败:', err && err.message));
  };
  root.addEventListener('click', go);
  root.querySelector('.achievement-capsule__go').addEventListener('click', (e) => {
    e.stopPropagation();
    go();
  });

  capsuleUi = {
    root,
    title: root.querySelector('.achievement-capsule__title'),
    sub: root.querySelector('.achievement-capsule__sub'),
  };
  return capsuleUi;
}

/**
 * 底部胶囊（升阶 / 满星 / 对方触发的解锁）：4 秒自动消失、不阻断（G-03.2）。
 * 既接受已翻译好的 `{title, sub}`，也接受 celebrateNew 的 payload（内部翻译语气）。
 * @param {{title?:string, sub?:string, reason?:string, name?:string, stage?:number, merge?:boolean}} payload
 */
export function showCapsule(payload) {
  if (!payload) return;
  const text = payload.title ? payload : capsuleText(payload);
  if (!text) return;
  const ui = ensureCapsuleUi();
  ui.title.textContent = text.title || '';
  ui.sub.textContent = text.sub || '';
  ui.sub.classList.toggle('hidden', !text.sub);
  ui.root.classList.remove('hidden');
  // 重放入场：先摘类再强制 reflow（连续两次提示也能看见）
  ui.root.classList.remove('achievement-capsule--in');
  void ui.root.offsetWidth;
  ui.root.classList.add('achievement-capsule--in');
  clearTimeout(capsuleTimer);
  capsuleTimer = setTimeout(hideCapsule, CAPSULE_MS);
}

function hideCapsule() {
  clearTimeout(capsuleTimer);
  if (!capsuleUi) return;
  capsuleUi.root.classList.add('hidden');
  capsuleUi.root.classList.remove('achievement-capsule--in');
}

/** 胶囊文案：三档语气（升阶 / 满星 / 对方触发） */
function capsuleText(payload) {
  if (!payload) return null;
  const title = payload.reason === 'partner'
    ? (payload.stage > 1
      ? `ta 把「${payload.name}」升到了 ${'★'.repeat(payload.stage)}`
      : `ta 帮你们解锁了「${payload.name}」`)
    : payload.stage <= 1
      // 无主体成就（拖延大师 / 常来看看…）由对方解锁时不能写你/ta，也不该说"升到 ★"
      ? `解锁了「${payload.name}」`
      : payload.reason === 'full'
        ? `${payload.name} · 满星了`
        : `${payload.name} · 升到 ${'★'.repeat(Math.max(1, payload.stage))}`;
  // 对方触发的解锁：标题已经说清「ta 帮你们解锁了「X」」，副文案再重复一次人称只会更吵
  const sub = payload.reason === 'partner' ? '' : (payload.moment || '');
  return { title, sub };
}

// ===== 称号（S6，§4.4）=====
// 口径：称号**直接取自成就名**，同时只能戴 1 个；默认戴最新解锁的（只在"从没戴过"时自动写入）。
// 真相存在 profiles.equipped_title，本文件只持有一份缓存用于渲染与 sheet 状态。

/** 最近解锁/升阶的那条已解锁成就（默认佩戴用它） */
function latestUnlocked() {
  if (!snapshot) return null;
  const unlocked = snapshot.items.filter((i) => i.achieved);
  if (!unlocked.length) return null;
  return unlocked
    .slice()
    .sort((a, b) => (Date.parse(b.lastAt || b.at) || 0) - (Date.parse(a.lastAt || a.at) || 0))[0];
}

/** 首次进入：没戴过称号 + 已有解锁 → 自动戴上最新解锁的那个（失败静默，下轮再试） */
function ensureDefaultTitle() {
  if (equippedTitle || equipping || !viewer) return;
  const latest = latestUnlocked();
  if (!latest) return;
  const title = titleOf(latest.key) || latest.name;
  equipping = true;
  db.updateEquippedTitle(viewer.id, title)
    .then((saved) => {
      equipping = false;
      // 写失败（迁移未应用 / 网络）时**不在本地假装戴上了**：否则庆祝文案会先亮后暗
      if (!saved) return;
      applyEquippedTitle(saved);
    })
    .catch(() => { equipping = false; });
}

/** 本地缓存 + 渲染 + 通知 app.js（userMap 是称号的唯一真相，完成待办文案从这里读） */
function applyEquippedTitle(title) {
  equippedTitle = title || null;
  if (snapshot) snapshot.equippedTitle = equippedTitle;
  if (onTitleChange && viewer) {
    try { onTitleChange(viewer.id, equippedTitle); } catch (err) {
      console.warn('[achievements] 称号回调异常:', err && err.message);
    }
  }
  renderIfMounted();
}

/**
 * 点已解锁条目 → 轻量 sheet（名称 + 解锁日期 + 佩戴）。
 * 结构与样式复用 action-sheet（`.action-sheet__overlay` / `.action-sheet`），不另写一套弹层。
 */
function openTitleSheet(item) {
  if (!item || !item.achieved) return;
  closeTitleSheet();
  // 称号直接取成就名（titleOf 是唯一出处，改成就名即改称号）
  const title = titleOf(item.key) || item.name;

  const overlay = document.createElement('div');
  overlay.className = 'action-sheet__overlay';
  overlay.dataset.testid = 'achievement-title-sheet';
  overlay.addEventListener('click', (e) => { if (e.target === overlay) closeTitleSheet(); });

  const sheet = document.createElement('div');
  sheet.className = 'action-sheet';
  sheet.setAttribute('role', 'dialog');
  sheet.setAttribute('aria-label', '成就称号');

  // 一张白卡：名称 + 日期 + 佩戴行。**必须共用一个卡容器**——
  // 直接挂在 .action-sheet 下会变成三块独立白底（日期是裸文字落在遮罩上），
  // 2026-12-14 真机截图即此形态（.action-sheet__preview 只有上圆角、account-menu 自带白底）。
  const card = document.createElement('div');
  card.className = 'achievement-title-sheet__card';

  const preview = document.createElement('div');
  preview.className = 'action-sheet__preview achievement-title-sheet__name';
  preview.textContent = title;
  card.appendChild(preview);

  const meta = document.createElement('p');
  meta.className = 'achievement-title-sheet__meta';
  const dateText = item.at ? momentStamp(item.at) : '';
  meta.textContent = dateText ? `${dateText} 解锁 · 可作称号佩戴` : '可作称号佩戴';
  card.appendChild(meta);

  const list = document.createElement('div');
  list.className = 'account-menu';
  const worn = Boolean(equippedTitle) && equippedTitle === title;
  const equipBtn = document.createElement('button');
  equipBtn.type = 'button';
  equipBtn.className = 'account-menu__item' + (worn ? ' account-menu__item--current' : '');
  equipBtn.dataset.testid = 'achievement-equip-title';
  equipBtn.innerHTML = '<span class="account-menu__label">'
    + (worn ? '佩戴中' : `佩戴「${title}」`) + '</span>';
  equipBtn.addEventListener('click', () => {
    if (navigator.vibrate) { try { navigator.vibrate(10); } catch (_) {} }
    equipTitle(title);
  });
  list.appendChild(equipBtn);
  card.appendChild(list);
  sheet.appendChild(card);

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'action-sheet__close';
  closeBtn.textContent = '取消';
  closeBtn.addEventListener('click', closeTitleSheet);
  sheet.appendChild(closeBtn);

  overlay.appendChild(sheet);
  document.body.appendChild(overlay);
  requestAnimationFrame(() => overlay.classList.add('action-sheet__overlay--show'));
  titleSheet = overlay;
}

function closeTitleSheet() {
  if (!titleSheet) return;
  const el = titleSheet;
  titleSheet = null;
  el.classList.remove('action-sheet__overlay--show');
  setTimeout(() => { if (el.parentNode) el.parentNode.removeChild(el); }, 250);
}

async function equipTitle(title) {
  if (!viewer || !title) return;
  if (equippedTitle === title) { closeTitleSheet(); return; }
  const saved = await db.updateEquippedTitle(viewer.id, title);
  closeTitleSheet();
  if (!saved) {
    showToast('称号没换上，稍后再试');
    return;
  }
  applyEquippedTitle(saved);
  showToast(`已佩戴称号「${saved}」`);
}

// ===== 渲染（只读 snapshot，绝不发请求）=====

/** 渲染入口：sticker-book.js 在切到成就视图时调用（视图状态归它，渲染归这里） */
export function renderAchievementsView(root) {
  if (!root) return;
  if (!snapshot) {
    renderState(root, loadError
      ? { kind: 'error', text: '暂时读不到成就，稍后再看看' }
      : { kind: 'loading', text: '正在翻开你们的成就…' });
    // 首次打开（冷启动对账还没回来 / 失败）时补一刀；仍受最小间隔约束
    syncAchievements({ celebrate: false, reason: 'view' }).catch(() => {});
    return;
  }
  root.textContent = '';
  // 顶部（约 80px）：养花 + 等级 + 已获得的装饰（S6）。列表仍在下面，顺序与设计稿一致
  root.appendChild(buildBloom(snapshot.flower));
  root.appendChild(buildStat(snapshot));
  root.appendChild(buildRewards(snapshot.level));

  if (snapshot.merges.length) {
    const group = section('合体');
    for (const merge of snapshot.merges) group.appendChild(buildMergeCard(merge));
    root.appendChild(group);
  }

  // 有进展（多档未满星）在上
  const progressItems = snapshot.items.filter((i) => i.stageCount > 1 && i.achieved && !i.fullStar);
  if (progressItems.length) {
    const group = section('继续');
    for (const item of progressItems) group.appendChild(buildCard(item));
    root.appendChild(group);
  }

  // 已解锁 → 按月份倒序（月份分隔线）
  const unlocked = snapshot.items
    .filter((i) => i.achieved && !(i.stageCount > 1 && !i.fullStar))
    .sort((a, b) => (Date.parse(b.at) || 0) - (Date.parse(a.at) || 0));
  let currentMonth = null;
  for (const item of unlocked) {
    const label = monthKeyText(item.at) || '更早';
    if (label !== currentMonth) {
      currentMonth = label;
      root.appendChild(section(label));
    }
    root.appendChild(buildCard(item));
  }

  // 未解锁灰态垫底
  const locked = snapshot.items.filter((i) => !i.achieved);
  if (locked.length) {
    const group = section('等你去点亮');
    for (const item of locked) group.appendChild(buildCard(item, { locked: true }));
    root.appendChild(group);
  }
}

function renderIfMounted() {
  const root = document.getElementById(ACHIEVEMENTS_VIEW_ID);
  if (!root || root.hidden) return;
  renderAchievementsView(root);
}

function section(label) {
  const wrap = document.createElement('section');
  wrap.className = 'achievement-group';
  const head = document.createElement('p');
  head.className = 'achievement-group__label';
  head.textContent = label;
  wrap.appendChild(head);
  return wrap;
}

function buildStat(data) {
  const stat = document.createElement('div');
  stat.className = 'achievement-stat';
  const lv = document.createElement('span');
  lv.className = 'achievement-stat__level';
  lv.dataset.level = String((data.level && data.level.level) || 1);
  lv.textContent = `Lv.${(data.level && data.level.level) || 1}`;
  stat.appendChild(lv);
  const body = document.createElement('span');
  body.className = 'achievement-stat__body';
  body.innerHTML = `已解锁 <b>${data.unlockedCount}</b><span class="achievement-stat__total">/ ${data.total}</span>`
    + '<span class="achievement-stat__div" aria-hidden="true"></span>'
    + `合体 <b>${data.mergeCount}</b>`;
  stat.appendChild(body);
  return stat;
}

/**
 * 养花（§4.2）：静态 SVG 插画 + 一行小字。**不做施肥/浇水**，花肥只累积。
 * 花肥 = 8 条非里程碑成就各 1 份（第一件事 / 一件一件 / 常来看看不产）。
 */
function buildBloom(flower) {
  const f = flower || flowerOf(0);
  const box = document.createElement('div');
  box.className = 'achievement-bloom';
  box.dataset.stage = String(f.stage);
  box.dataset.count = String(f.count);

  const art = document.createElement('span');
  art.className = 'achievement-bloom__art';
  art.innerHTML = flowerSvg(f.stage);
  art.setAttribute('aria-hidden', 'true');
  box.appendChild(art);

  const text = document.createElement('span');
  text.className = 'achievement-bloom__text';
  const name = document.createElement('span');
  name.className = 'achievement-bloom__name';
  name.textContent = f.stageName;
  const hint = document.createElement('span');
  hint.className = 'achievement-bloom__hint';
  hint.textContent = f.hint;
  text.appendChild(name);
  text.appendChild(hint);
  box.appendChild(text);
  return box;
}

/** 5 个阶段的花（静态 SVG，无动画；颜色取 rose / gold primitive）
 *  2026-12-14：整组重画 —— 原版内容只占 64px 画布底部一条，种子像两粒金点，
 *  在一张 80px 的卡里视觉重量接近零。现在土堆占满宽度、种子/芽/叶/花按阶段长起来。 */
function flowerSvg(stage) {
  const s = Math.max(0, Math.min(FLOWER_STAGES.length - 1, Number(stage) || 0));
  const stemH = [0, 12, 20, 28, 32][s];
  const headY = 57 - stemH;
  const base = [];
  const head = [];
  // 土：椭圆底 + 土丘（一直都在，横跨画布）
  base.push('<ellipse cx="32" cy="57.5" rx="25" ry="6" fill="#f6e3eb" stroke="none"/>');
  base.push('<path d="M7 57.5C12 48 21 44 32 44s20 4 25 13.5" fill="#fbeada" stroke="none"/>');
  if (s === 0) {
    // 种子：两粒落在土面上（一大一小），还没发芽 —— 一切开始的样子
    base.push('<ellipse cx="27" cy="50" rx="9" ry="6.8" fill="#e8c8a5" stroke="#c9a077" stroke-width="1.2"/>');
    base.push('<path d="M23.6 47.4c1.8 1.4 2.9 2.9 3.3 4.9" stroke="#b98e63" stroke-width="1.2" fill="none" stroke-linecap="round"/>');
    base.push('<circle cx="23.4" cy="47.6" r="1.1" fill="#fbeeda" stroke="none"/>');
    base.push('<ellipse cx="41" cy="53" rx="5.2" ry="4.2" fill="#f0d7b8" stroke="#cfa87f" stroke-width="1"/>');
    base.push('<circle cx="33.5" cy="55.6" r=".9" fill="#dfc0a0" stroke="none"/>');
    base.push('<circle cx="19" cy="55.8" r=".8" fill="#dfc0a0" stroke="none"/>');
  }
  if (s >= 1) {
    base.push(`<path d="M32 57V${headY}" stroke="#8fbf8a" stroke-width="2.6" stroke-linecap="round"/>`);
    // 左叶：位置随茎高上移，永远不会飘出画布
    base.push(`<path d="M32 ${57 - Math.min(8, stemH * 0.55)}c-7-.8-10.6-3.8-11.8-8.4 6-.3 10 2.8 11.8 8.4z" fill="#bcdcb2" stroke="none"/>`);
  }
  if (s >= 2) {
    // 右叶（比左叶高一点，长成对的叶子）
    base.push(`<path d="M32 ${57 - Math.min(14, stemH * 0.78)}c7-.8 10.6-3.8 11.8-8.4-6-.3-10 2.8-11.8 8.4z" fill="#d3e9c8" stroke="none"/>`);
  }
  if (s >= 3) {
    // 花头：5 枚花瓣（盛放更大、颜色更深一档）
    const r = s >= 4 ? 8.2 : 6.8;
    const ry = s >= 4 ? 5.6 : 4.6;
    const fill = s >= 4 ? '#f8bcd2' : '#fbd9e6';
    for (let i = 0; i < 5; i++) {
      head.push(`<ellipse cx="0" cy="${-r}" rx="${ry * 0.74}" ry="${ry}" transform="rotate(${i * 72})"`
        + ` fill="${fill}" stroke="#f0b6cd" stroke-width="0.9"/>`);
    }
    head.push(`<circle cx="0" cy="0" r="${s >= 4 ? 3.6 : 3}" fill="#f4b73f" stroke="none"/>`);
  }
  const sparkle = s >= 4
    // 盛放：两点花粉（固定坐标，不闪烁）
    ? '<circle cx="15.5" cy="16" r="1.6" fill="#fcd34d" stroke="none"/>'
      + '<circle cx="48.5" cy="13.5" r="1.3" fill="#fcd34d" stroke="none"/>'
    : '';
  return '<svg viewBox="0 0 64 64" width="64" height="64" fill="none" aria-hidden="true">'
    + base.join('')
    + (head.length ? `<g transform="translate(32 ${headY})">${head.join('')}</g>` : '')
    + sparkle
    + '</svg>';
}

/**
 * 等级奖励（§4.1）：本期只判定 + 显示「已获得」标记，**不做实际换肤**（换肤属下一期）。
 * Lv.7 起才显示灰字「还有更多在路上」（11 条成就下不可达，留给后续批次）。
 */
function buildRewards(level) {
  const l = level || levelOf(0);
  const row = document.createElement('div');
  row.className = 'achievement-rewards';
  if (l.moreComing && l.moreText) {
    const more = document.createElement('span');
    more.className = 'achievement-rewards__more';
    more.textContent = l.moreText;
    row.appendChild(more);
    return row;
  }
  if (!l.rewards || !l.rewards.length) {
    // 没有任何装饰可得时不占位（Lv.1 的空白行会让顶部区显得更挤）
    row.classList.add('hidden');
    return row;
  }
  const label = document.createElement('span');
  label.className = 'achievement-rewards__label';
  label.textContent = '已获得';
  row.appendChild(label);
  for (const reward of l.rewards) {
    const tag = document.createElement('span');
    tag.className = 'achievement-rewards__item';
    tag.dataset.level = String(reward.level);
    tag.textContent = reward.name;
    row.appendChild(tag);
  }
  return row;
}

function renderState(root, { kind, text }) {
  root.textContent = '';
  const box = document.createElement('div');
  box.className = `achievement-view__state achievement-view__state--${kind}`;
  if (kind === 'loading') {
    const dots = document.createElement('span');
    dots.className = 'achievement-view__dots';
    dots.innerHTML = '<i></i><i></i><i></i>';
    box.appendChild(dots);
  }
  const p = document.createElement('p');
  p.className = 'achievement-view__state-text';
  p.textContent = text;
  box.appendChild(p);
  if (kind === 'error') {
    const retry = document.createElement('button');
    retry.type = 'button';
    retry.className = 'achievement-view__retry';
    retry.textContent = '重试';
    retry.addEventListener('click', () => {
      loadError = null;
      renderAchievementsView(root);
      syncAchievements({ celebrate: false, reason: 'retry', force: true }).catch(() => {});
    });
    box.appendChild(retry);
  }
  root.appendChild(box);
}

// ---- 卡片 ----

function buildCard(item, opts = {}) {
  const { locked = false } = opts;
  const card = document.createElement('article');
  card.className = 'achievement-card'
    + (locked ? ' achievement-card--locked' : '')
    + (!locked && item.fullStar ? ' achievement-card--full' : '');
  card.dataset.key = item.key;
  card.dataset.stage = String(item.stage);

  card.appendChild(iconBox(item.key, !locked && item.fullStar, locked));

  const body = document.createElement('div');
  body.className = 'achievement-card__body';

  const line = document.createElement('div');
  line.className = 'achievement-card__line';

  const name = document.createElement('div');
  name.className = 'achievement-card__name';
  name.textContent = item.name;
  line.appendChild(name);

  if (!locked) {
    if (item.stageCount > 1) {
      const stars = document.createElement('span');
      stars.className = 'achievement-stars';
      stars.innerHTML = starsHtml(item.stage, item.stageCount);
      stars.setAttribute('aria-label', `${item.stage} / ${item.stageCount} 星`);
      line.appendChild(stars);
    } else if (item.at) {
      // 已解锁：日期（12.5px 衬线）+ 18px 触发者头像
      const right = document.createElement('span');
      right.className = 'achievement-card__right';
      const date = document.createElement('span');
      date.className = 'achievement-card__date';
      date.textContent = momentStamp(item.at);
      right.appendChild(date);
      if (item.triggeredBy) {
        const face = document.createElement('img');
        face.className = 'achievement-card__avatar';
        face.src = avatarUrl(item.triggeredBy);
        face.alt = '';
        face.addEventListener('error', () => { face.src = FALLBACK_AVATAR; }, { once: true });
        right.appendChild(face);
      }
      line.appendChild(right);
    }
  }
  body.appendChild(line);

  const desc = document.createElement('div');
  desc.className = 'achievement-card__desc';
  // 灰态只允许 flavor（不泄露条件/次数，G-02.2）
  desc.textContent = locked ? item.flavor : (item.moment || item.flavor);
  body.appendChild(desc);

  // 只有「一件一件」显示数字进度与双色进度条（G-02.5 / US-04 AC6）
  if (!locked && item.key === 'one_by_one' && item.count !== null) {
    body.appendChild(buildProgress(item));
  }

  card.appendChild(body);

  // 已解锁条目可点：轻量 sheet 里看名称 / 解锁日期 / 佩戴称号（§4.4 的更换入口）。
  // 灰态不可点 —— 未解锁条目连条件都不给，更不能"点开看看"。
  if (!locked) {
    card.classList.add('achievement-card--tappable');
    card.tabIndex = 0;
    card.setAttribute('role', 'button');
    card.setAttribute('aria-label', `${item.name} · 称号`);
    card.addEventListener('click', () => openTitleSheet(item));
    card.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault();
      openTitleSheet(item);
    });
  }
  return card;
}

function iconBox(key, gold, locked = false) {
  const box = document.createElement('span');
  box.className = 'achievement-card__icon' + (gold ? ' achievement-card__icon--gold' : '');
  // 灰态压扁成一行（≈56px）：方块 28px + 图标 16px，与已解锁的 40/21 区分开
  box.innerHTML = locked ? iconSvg(key, 16) : iconSvg(key);
  return box;
}

function buildProgress(item) {
  const wrap = document.createElement('div');
  wrap.className = 'achievement-card__progress';

  const bar = document.createElement('div');
  bar.className = 'achievement-card__bar';
  const pct = Math.max(0, Math.min(1, (item.count || 0) / ONE_BY_ONE_TARGET));
  const fill = document.createElement('i');
  fill.className = 'achievement-card__bar-fill';
  fill.style.width = `${(pct * 100).toFixed(2)}%`;
  bar.appendChild(fill);
  wrap.appendChild(bar);

  const meta = document.createElement('div');
  meta.className = 'achievement-card__progress-meta';
  const next = document.createElement('span');
  next.textContent = item.fullStar
    ? '已经走满一整年'
    : (item.stage >= 2 ? '下一站：一整年' : '下一站：一百件');
  const num = document.createElement('span');
  num.className = 'achievement-card__num';
  num.textContent = `${Math.min(item.count || 0, ONE_BY_ONE_TARGET)} / ${ONE_BY_ONE_TARGET}`;
  meta.appendChild(next);
  meta.appendChild(num);
  wrap.appendChild(meta);
  return wrap;
}

function buildMergeCard(merge) {
  const card = document.createElement('article');
  card.className = 'achievement-card achievement-card--merge';
  card.dataset.key = merge.key;
  card.dataset.merge = '1';

  card.appendChild(iconBox(merge.icon, true));

  const body = document.createElement('div');
  body.className = 'achievement-card__body';

  const line = document.createElement('div');
  line.className = 'achievement-card__line achievement-card__line--merge';
  const name = document.createElement('div');
  name.className = 'achievement-card__name';
  name.textContent = merge.name;
  const tag = document.createElement('span');
  tag.className = 'achievement-card__tag';
  tag.textContent = '合体';
  line.appendChild(name);
  line.appendChild(tag);
  body.appendChild(line);

  const desc = document.createElement('div');
  desc.className = 'achievement-card__desc';
  desc.textContent = merge.desc;
  body.appendChild(desc);
  card.appendChild(body);

  // 合体态双头像：两个都实心（G-01.5），粉 / 紫，重叠 -7
  const faces = document.createElement('div');
  faces.className = 'achievement-card__faces';
  const ids = [viewer && viewer.id, partner].filter(Boolean);
  ids.slice(0, 2).forEach((id, idx) => {
    const face = document.createElement('img');
    face.className = `achievement-card__face achievement-card__face--${idx === 0 ? 'a' : 'b'}`;
    face.src = avatarUrl(id);
    face.alt = '';
    face.addEventListener('error', () => { face.src = FALLBACK_AVATAR; }, { once: true });
    faces.appendChild(face);
  });
  if (faces.children.length) card.appendChild(faces);
  return card;
}

// ===== 初始化 / Realtime / 触发槽 =====

/**
 * 初始化成就模块（app.js 在 auth + profiles 之后调用一次）。
 * 冷启动只入账不补弹（celebrate: false）；打开次数在这里 +1（常来看看）。
 * @param {{currentUser:Object, partnerId?:string, nameOf?:Function, avatarOf?:Function}} opts
 */
export function initAchievements(opts = {}) {
  viewer = opts.currentUser || null;
  partner = opts.partnerId || null;
  nameOf = typeof opts.nameOf === 'function' ? opts.nameOf : null;
  avatarOf = typeof opts.avatarOf === 'function' ? opts.avatarOf : null;
  // 称号的真相在 app.js 的 userMap（profiles.equipped_title）；这里只读一次 + 写入后回灌，
  // 不再另存一份档案（否则「完成待办」的文案会和成就页显示不一致）
  titleOfUser = typeof opts.titleOf === 'function' ? opts.titleOf : null;
  onTitleChange = typeof opts.onTitleChange === 'function' ? opts.onTitleChange : null;
  equippedTitle = (viewer && titleOfUser && titleOfUser(viewer.id)) || null;
  if (!viewer) return;

  subscribeRealtime();

  // 打开计数 + 首轮对账：冷启动一次，但**错峰 2.5s** —— 首屏那几秒正被
  // listTodos / listStickers / 用户第一条添加占着，成就的 5 个查询挤进去会把
  // 「添加待办」拖到超时（全量回归实测：test_todo_comments 连续两次添加失败）。
  // 打开计数失败静默；成就晚 2.5 秒出现不影响任何主流程。
  setTimeout(() => {
    db.incrementTotalOpenCount()
      .then((count) => {
        if (typeof count === 'number') totalOpenCount = count;
      })
      .catch(() => {})
      .finally(() => {
        syncAchievements({ celebrate: false, reason: 'cold_start', force: true }).catch(() => {});
      });
  }, 2500);

  // E2E 钩子（与 __e2e_force_rarity / __dismissSplash 同模式：只读数据、只驱动 UI，
  // 不写库、不改判定；生产没有任何入口调用它）
  window.__e2eAchievements = {
    sync: (o = {}) => syncAchievements({ ...o, force: true }),
    snapshot: () => snapshot,
    celebrate: (key, stage = 1) => celebrateForTest(key, stage),
    capsule: (payload) => showCapsule({ title: payload.title, sub: payload.sub }),
    channelState: () => (channel && channel.state) || 'none',
    // S6：称号 / 等级 / 养花的只读探针（断言不需要猜 DOM）
    equipped: () => equippedTitle,
    level: () => (snapshot && snapshot.level) || null,
    flower: () => (snapshot && snapshot.flower) || null,
    titleSheet: (key) => {
      const item = snapshot && snapshot.items.find((i) => i.key === key);
      if (!item) return false;
      openTitleSheet(item);
      return true;
    },
  };
}

/** E2E：按当前快照（或静态定义）拼一条反馈，用于校验卡片形态与去重 */
function celebrateForTest(key, stage = 1) {
  const item = (snapshot && snapshot.items.find((i) => i.key === key)) || null;
  const def = ACHIEVEMENT_BY_KEY[key];
  if (!def) return false;
  const payload = {
    kind: stage === 1 ? 'card' : 'capsule',
    reason: stage === 1 ? 'test' : 'stage',
    key,
    name: def.name,
    stage,
    stageCount: def.stageCount,
    at: (item && item.at) || new Date().toISOString(),
    triggeredBy: (item && item.triggeredBy) || (viewer && viewer.id) || null,
    moment: (item && item.moment) || def.flavor,
    flavor: def.flavor,
    merge: false,
  };
  const sig = `${key}:${stage}:e2e`;
  const played = readPlayed();
  if (played.includes(sig)) return false; // 与真实去重同一条路径
  played.push(sig);
  writePlayed(played);
  if (payload.kind === 'card') enqueueCard(payload);
  else showCapsule(payload);
  return true;
}

/**
 * 事件槽：添加/完成/删除/回前台后调用（app.js 在 render 里挂）。
 * 1.6s 合并 + 15s 最小间隔，避免每次渲染都打一轮网络。
 * `force` 只给 Realtime：对方刚写的解锁不能被最小间隔吞掉（吞了就永远不补播，G-03.4）。
 */
export function scheduleAchievementSync(opts = {}) {
  if (!viewer) return;
  clearTimeout(debounceTimer);
  debounceTimer = setTimeout(() => {
    syncAchievements({
      celebrate: true,
      reason: opts.reason || 'event',
      force: Boolean(opts.force),
    }).catch(() => {});
  }, SYNC_DEBOUNCE_MS);
}

function subscribeRealtime() {
  if (channel) return;
  try {
    channel = supabase
      .channel('achievement-ledger')
      .on('postgres_changes',
        { event: '*', schema: 'public', table: 'achievements' },
        () => {
          // 双端去重靠"已播签名"：自己的写入回声进来时签名已在表里，不会二次弹。
          // force：事件不能被 15s 最小间隔吞掉（对方的解锁只推这一次）
          scheduleAchievementSync({ reason: 'realtime', force: true });
        })
      .subscribe((status) => {
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          console.warn('[achievements] Realtime 订阅异常（仅影响即时提示）:', status);
        }
      });
  } catch (err) {
    console.warn('[achievements] Realtime 订阅失败（仅影响即时提示）:', err && err.message);
  }
}

/** 卸载：beforeunload 用（Realtime 频道别留给下一个页面） */
export function disposeAchievements() {
  clearTimeout(debounceTimer);
  clearTimeout(capsuleTimer);
  closeTitleSheet();
  try {
    if (channel && typeof channel.unsubscribe === 'function') channel.unsubscribe();
  } catch { /* 卸载失败不阻塞 */ }
  channel = null;
}
