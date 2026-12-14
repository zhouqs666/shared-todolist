/**
 * 成就判定引擎（F-21，2026-12-14）
 *
 * 纯逻辑模块：**零 DOM、零网络、零 localStorage、零 import**。
 * 只做三件事：判定（11 条）→ 合体判定 → 按视角生成人称文案。
 * 数据从哪来、结果画在哪，都不归这里管（数据读写见 db.js，渲染见 achievements.js）。
 *
 * 为什么独立成模块（PRODUCT-SPEC §5.21 模块边界）：
 *   · 判定规则是**可以写断言**的（边界、时区、幂等口径），渲染不是；
 *   · 双端、回填、撤销、切后台都要落到同一份判据，不能一处一份真相。
 *
 * 三条硬口径（改代码前先读）：
 *   ① 时区一律按 Asia/Shanghai（UTC+8，无夏令时），**禁止用设备时区**。
 *      `getFullYear/getMonth/getDate` 是设备本地时区，本模块一处都不用。
 *   ② 存量回填**只有**「一件一件」「第一件事」两条（G-04.1）。
 *      其余 9 条必须 `>= ACHIEVEMENTS_START_AT`，否则老数据会把它们一次性全部点亮。
 *   ③ `ACHIEVEMENTS_START_AT` 是不可变常量：上线后不改（改了等于改写历史）。
 *      若实际上线日推迟，只能在上线**前**改这一处。
 *
 * 输入契约（db.js 的 camelCase 形状）：
 *   todos:    [{ id, text, createdBy, createdAt, completedBy, completedAt, deletedAt }]
 *             **含软删除行**（判定里按条决定是否排除，不能在上游先过滤掉）
 *   notes:    [{ id, authorId, readBy, createdAt, deletedAt }]
 *             **含已焚毁行**（阅后即焚会写 deleted_at，但"收到过"是既成事实）
 *   reminderSetEvents: [{ userId, todoId, scope, at }]  ← 来自 events 的 reminder_set
 *   presenceSessions:  [{ userId, startedAt, endedAt }] ← endedAt 为 null = 仍在线（算到 now）
 *   progress: { [key]: number }                        ← achievement_progress 的高水位
 *
 * 时间比较一律先 toMs() 再比，不比较字符串（'2026-12-14T00:00+08:00' 与
 * '2026-12-13T16:00:00Z' 字符串比大小会得出相反结论）。
 */

// ===== 常量 =====

/**
 * 成就起算时刻（不可变）。此前创建的待办 / 完成的待办**默认不计**，
 * 只有「一件一件」「第一件事」两条允许回填（G-04.1 / G-04.2）。
 */
export const ACHIEVEMENTS_START_AT = '2026-12-14T00:00:00.000+08:00';

/** 起算时刻的毫秒值（模块求值一次；判定里别反复 Date.parse） */
export const ACHIEVEMENTS_START_MS = Date.parse(ACHIEVEMENTS_START_AT);

/** Asia/Shanghai 固定偏移（分钟）。中国无夏令时，固定 +480 即可，且比 Intl 可预测 */
export const TZ_OFFSET_MINUTES = 480;

export const DAY_MS = 24 * 60 * 60 * 1000;

/** 拖延大师：满 14 天未完成（US-06 AC1） */
export const PROCRASTINATE_DAYS = 14;

/** 心有灵犀：两次计数最小间隔 5 分钟（US-09 AC2 / AC13 吸收秒级重连） */
export const HEART_SYNC_MIN_GAP_MS = 5 * 60 * 1000;

/** 神同步：两人创建时间相差 ≤2 分钟（US-08 AC1） */
export const TELEPATHY_MAX_GAP_MS = 2 * 60 * 1000;

/** 清道夫：同一本地日期完成 10 条（US-07 AC1） */
export const CLEANER_DAILY_TARGET = 10;

/** 替 ta 记着：累计 10 次（US-10 AC1） */
export const REMEMBER_TARGET = 10;

/** 十封信：累计 10 条（US-11 AC1） */
export const LETTERS_TARGET = 10;

// 时间窗（本地分钟数，半开区间 [start, end)）
const NIGHT_OWL_WINDOW = [0, 2 * 60];       // 00:00–02:00：01:59 计入，02:00 不计入
const EARLY_BIRD_WINDOW = [5 * 60, 7 * 60]; // 05:00–07:00：05:00 计入，07:00 不计入

/** 档位阈值（升序）。stage = 达到的档数（0 = 未解锁） */
export const ONE_BY_ONE_STAGES = [10, 100, 365];
export const FREQUENT_VISIT_STAGES = [5, 50, 100, 1000];
export const HEART_SYNC_STAGES = [1, 3, 10];

/** 一件一件与拖延大师的合体独立门槛（G-04.5：一件一件的合体用回填计数） */
export const ONE_BY_ONE_MERGE_EACH = 50;

/**
 * 11 条成就的静态定义（名称/署名主体/文案/合体名）。
 * 视图层只读这里，不再自己抄一份名字 —— 名字改一处就全端一致。
 */
export const ACHIEVEMENTS = [
  {
    key: 'night_owl', name: '夜猫子', subject: 'single', stageCount: 1,
    mergeKey: 'night_owl', mergeName: '一起熬过的夜',
    flavor: '有些事，只有这个点才想得起来',
  },
  {
    key: 'early_bird', name: '早鸟', subject: 'single', stageCount: 1,
    mergeKey: null, mergeName: null,
    flavor: '也有人，是在天亮前就把事安排好的',
  },
  {
    key: 'first_thing', name: '第一件事', subject: 'none', stageCount: 1,
    mergeKey: null, mergeName: null,
    flavor: '一切从这里开始',
  },
  {
    key: 'one_by_one', name: '一件一件', subject: 'none', stageCount: 3,
    mergeKey: 'one_by_one', mergeName: '我们的第一百件',
    flavor: '一件一件，就过成了日子',
  },
  {
    key: 'frequent_visit', name: '常来看看', subject: 'none', stageCount: 4,
    mergeKey: null, mergeName: null,
    flavor: '来过一次，就会再来',
  },
  {
    key: 'procrastinator', name: '拖延大师', subject: 'none', stageCount: 1,
    mergeKey: 'procrastinator', mergeName: '拖延双雄',
    flavor: '有些事，放着放着，就一直放着了',
  },
  {
    key: 'cleaner', name: '清道夫', subject: 'group', stageCount: 1,
    mergeKey: null, mergeName: null,
    flavor: '某一天，你们突然想一次清干净',
  },
  {
    key: 'telepathy', name: '神同步', subject: 'group', stageCount: 1,
    mergeKey: null, mergeName: null,
    flavor: '你们有时会同时开口，说同一件事',
  },
  {
    key: 'heart_sync', name: '心有灵犀', subject: 'group', stageCount: 3,
    mergeKey: null, mergeName: null,
    flavor: '你们总在差不多的时候，打开这里',
  },
  {
    key: 'remember_for_them', name: '替 ta 记着', subject: 'single', stageCount: 1,
    mergeKey: null, mergeName: null,
    flavor: '你总是在 ta 忘记之前，先提醒一句',
  },
  {
    key: 'ten_letters', name: '十封信', subject: 'single', stageCount: 1,
    mergeKey: null, mergeName: null,
    flavor: '有些话，只能写下来',
  },
];

export const ACHIEVEMENT_BY_KEY = ACHIEVEMENTS.reduce((acc, a) => {
  acc[a.key] = a;
  return acc;
}, {});

export const ACHIEVEMENT_KEYS = ACHIEVEMENTS.map((a) => a.key);

// ===== 时间工具（全部按 UTC+8 折算）=====

/** 任意时间表示 → 毫秒；无效/空 → null（判定里用 null 表示"没有发生"） */
export function toMs(value) {
  if (value === null || value === undefined || value === '') return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value.getTime();
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  const ms = Date.parse(String(value));
  return Number.isNaN(ms) ? null : ms;
}

const pad2 = (n) => String(n).padStart(2, '0');

/**
 * 把时刻折算成 Asia/Shanghai 的本地日历部件。
 * @returns {{year:number,month:number,day:number,hour:number,minute:number,dateKey:string,minutesOfDay:number}|null}
 */
export function shanghaiParts(value) {
  const ms = toMs(value);
  if (ms === null) return null;
  // 先整体平移 8 小时，再用 getUTC* 读 —— 这样与运行环境时区无关
  const d = new Date(ms + TZ_OFFSET_MINUTES * 60 * 1000);
  const year = d.getUTCFullYear();
  const month = d.getUTCMonth() + 1;
  const day = d.getUTCDate();
  const hour = d.getUTCHours();
  const minute = d.getUTCMinutes();
  return {
    year, month, day, hour, minute,
    dateKey: `${year}-${pad2(month)}-${pad2(day)}`,
    minutesOfDay: hour * 60 + minute,
  };
}

/** 本地日期键 `YYYY-MM-DD`（清道夫分组、排序用） */
export function localDateKey(value) {
  const p = shanghaiParts(value);
  return p ? p.dateKey : null;
}

/** `MM-DD HH:mm`（解锁文案的例子格式：12-11 01:47） */
export function formatMonthDayTime(value) {
  const p = shanghaiParts(value);
  return p ? `${pad2(p.month)}-${pad2(p.day)} ${pad2(p.hour)}:${pad2(p.minute)}` : '';
}

/** `MM-DD`（日期类文案：12-03） */
export function formatMonthDay(value) {
  const p = shanghaiParts(value);
  return p ? `${pad2(p.month)}-${pad2(p.day)}` : '';
}

function inWindow(minutesOfDay, [start, end]) {
  return minutesOfDay >= start && minutesOfDay < end;
}

// ===== 判定基础工具 =====

const asList = (v) => (Array.isArray(v) ? v : []);
const toCount = (v) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
};

/** 按时间字段升序（无效时间排最后，不参与判定前已被过滤） */
function sortByTime(list, field) {
  return list.slice().sort((a, b) => (toMs(a[field]) || 0) - (toMs(b[field]) || 0));
}

/** 阈值 → 档位（0 = 未解锁；等于阈值算达成） */
export function stageFor(count, thresholds) {
  let stage = 0;
  for (let i = 0; i < thresholds.length; i++) {
    if (count >= thresholds[i]) stage = i + 1;
    else break;
  }
  return stage;
}

/** 每条判定结果的统一形状（视图层只认这个结构） */
function blankResult(key) {
  return {
    key,
    achieved: false,
    stage: 0,
    at: null,          // 达成/升阶时刻（ISO 串）—— 视野内"真实时刻"用它
    triggeredBy: null, // 署名者（仅展示用；合体与无主体事件为 null）
    count: null,       // 只有「一件一件」对外显示数字；其余留 null
    meta: null,        // 判定附带的原始信息（文案生成用，不直接展示）
  };
}

function achievedResult(key, stage, at, triggeredBy, meta, count) {
  return {
    key,
    achieved: stage > 0,
    stage,
    at: toMs(at) === null ? null : new Date(toMs(at)).toISOString(),
    triggeredBy: triggeredBy || null,
    count: count === undefined ? null : count,
    meta: meta || null,
  };
}

/**
 * 归一化判定上下文。
 * `now` 默认取当前时刻；其余字段缺省为空。
 * startAt **不可传入**（常量即真相，测试与线上同一口径）。
 */
function normalizeCtx(ctx = {}) {
  const nowMs = toMs(ctx.now);
  const userIds = asList(ctx.userIds).filter(Boolean);
  return {
    now: nowMs === null ? Date.now() : nowMs,
    startAt: ACHIEVEMENTS_START_MS,
    userIds,
    viewerId: ctx.viewerId || null,
    partnerId: ctx.partnerId || null,
    progress: ctx.progress && typeof ctx.progress === 'object' ? ctx.progress : {},
    lastCountedAt: toMs(ctx.lastCountedAt),
  };
}

/** 除自己以外的那个 user id（双人应用：userIds 最多两个） */
function otherUser(id, userIds) {
  const others = userIds.filter((u) => u !== id);
  return others.length === 1 ? others[0] : (others[0] || null);
}

// ===== 01 夜猫子 =====
/**
 * 00:00–02:00（本地）成功创建待办 → 解锁；同一晚多次只记最早一次。
 * 不回填：只看 start_at 之后创建的。
 */
export function judgeNightOwl(todos, ctx = {}) {
  const c = normalizeCtx(ctx);
  const hits = asList(todos)
    .filter((t) => {
      const ms = toMs(t.createdAt);
      if (ms === null || ms < c.startAt) return false;
      return inWindow(shanghaiParts(ms).minutesOfDay, NIGHT_OWL_WINDOW);
    });
  if (!hits.length) return blankResult('night_owl');
  const first = sortByTime(hits, 'createdAt')[0];
  return achievedResult('night_owl', 1, first.createdAt, first.createdBy, {
    todoId: first.id || null,
    atText: formatMonthDayTime(first.createdAt),
  });
}

// ===== 02 早鸟 =====
/** 05:00–07:00（本地）创建待办 → 解锁；05:00 计入，07:00 不计入 */
export function judgeEarlyBird(todos, ctx = {}) {
  const c = normalizeCtx(ctx);
  const hits = asList(todos).filter((t) => {
    const ms = toMs(t.createdAt);
    if (ms === null || ms < c.startAt) return false;
    return inWindow(shanghaiParts(ms).minutesOfDay, EARLY_BIRD_WINDOW);
  });
  if (!hits.length) return blankResult('early_bird');
  const first = sortByTime(hits, 'createdAt')[0];
  return achievedResult('early_bird', 1, first.createdAt, first.createdBy, {
    todoId: first.id || null,
    atText: formatMonthDayTime(first.createdAt),
  });
}

// ===== 03 第一件事 =====
/**
 * 全表第一条被完成（completed_at 非空）→ 解锁。
 * **允许回填**（G-04.1）：这是全表一次性事件，不回填新用户永远拿不到。
 * 撤销后重新完成不会重复解锁 —— 幂等由 achievements 的 key 唯一约束兜底，
 * 本函数只回答"第一次完成是什么"。
 */
export function judgeFirstThing(todos) {
  const done = asList(todos).filter((t) => toMs(t.completedAt) !== null);
  if (!done.length) return blankResult('first_thing');
  const first = sortByTime(done, 'completedAt')[0];
  return achievedResult('first_thing', 1, first.completedAt, first.completedBy || first.createdBy, {
    todoId: first.id || null,
    text: first.text || '',
  });
}

// ===== 04 一件一件 =====
/**
 * 累计完成 10 / 100 / 365 条（两人合计）。
 * 口径：completed_at 非空且未软删；**允许回填**（唯一显示数字的成就）。
 * 高水位：progress.one_by_one 只增不减 —— 完成后又被删除时，live 计数会掉，
 * 但已经到过的档位不能回退（US-04 AC5）。
 */
export function judgeOneByOne(todos, ctx = {}) {
  const c = normalizeCtx(ctx);
  const done = sortByTime(
    asList(todos).filter((t) => toMs(t.completedAt) !== null && toMs(t.deletedAt) === null),
    'completedAt'
  );
  const live = done.length;
  const count = Math.max(live, toCount(c.progress.one_by_one));
  const stage = stageFor(count, ONE_BY_ONE_STAGES);
  if (stage === 0) return blankResult('one_by_one');

  // 达成时刻：第 count 条完成的时间（count 来自高水位时取最后一条完成时间）
  const idx = Math.min(count, done.length) - 1;
  const at = done.length ? done[Math.max(idx, 0)].completedAt : null;
  const firstAt = done.length ? toMs(done[0].completedAt) : null;
  const atMs = toMs(at);
  const days = firstAt !== null && atMs !== null ? Math.max(0, Math.floor((atMs - firstAt) / DAY_MS)) : null;
  return achievedResult('one_by_one', stage, at, null, { count, days }, count);
}

// ===== 05 常来看看 =====
/**
 * 两人合计累计打开 5 / 50 / 100 / 1000 次。
 * 计数来自 profiles.total_open_count（RPC 原子自增，**不复用** login_count_for_partner：
 * 那个是"未读式"计数，对方一看就清零）。
 * 不显示次数、不显示进度条（US-05 AC6）。
 */
export function judgeFrequentVisit(openCount) {
  const count = toCount(openCount);
  const stage = stageFor(count, FREQUENT_VISIT_STAGES);
  if (stage === 0) return blankResult('frequent_visit');
  return achievedResult('frequent_visit', stage, null, null, { count }, null);
}

// ===== 06 拖延大师 =====
/**
 * 上线后创建、满 14 天仍未完成、未删除 → 解锁（US-06）。
 * · 只算 start_at 之后创建的（老待办不计入 → 最早上线 14 天后才可能解锁，G-04.6）
 * · 不因该待办后来被完成而回退（解锁记录在 achievements，判定不回头）
 * · 不点名：triggered_by 记的是那条待办的创建者，但展示层一律无主语
 *   （subject: 'none'，文案里禁止出现"你/ta"）
 */
export function judgeProcrastinator(todos, ctx = {}) {
  const c = normalizeCtx(ctx);
  const stale = asList(todos).filter((t) => {
    const created = toMs(t.createdAt);
    if (created === null || created < c.startAt) return false;
    if (toMs(t.completedAt) !== null) return false;
    if (toMs(t.deletedAt) !== null) return false;
    return c.now - created >= PROCRASTINATE_DAYS * DAY_MS;
  });
  if (!stale.length) return blankResult('procrastinator');
  const oldest = sortByTime(stale, 'createdAt')[0];
  const created = toMs(oldest.createdAt);
  const days = Math.floor((c.now - created) / DAY_MS);
  const qualifyAt = created + PROCRASTINATE_DAYS * DAY_MS;
  return achievedResult('procrastinator', 1, Math.min(qualifyAt, c.now), oldest.createdBy, {
    todoId: oldest.id || null,
    createdAt: new Date(created).toISOString(),
    days,
    ownerId: oldest.createdBy || null,
  });
}

// ===== 07 清道夫 =====
/**
 * 同一个 Asia/Shanghai 本地日期内完成 10 条（两人合计）→ 解锁。
 * · 按 completed_at 折算本地日期分组（**不能按 UTC 日期**：23:30 完成会跑到第二天）
 * · 撤销完成会减少当日计数（US-07 AC3）；已解锁由 achievements 记录兜底，不回退
 * · 只算 start_at 之后的完成
 */
export function judgeCleaner(todos, ctx = {}) {
  const c = normalizeCtx(ctx);
  const done = sortByTime(
    asList(todos).filter((t) => {
      const ms = toMs(t.completedAt);
      return ms !== null && ms >= c.startAt && toMs(t.deletedAt) === null;
    }),
    'completedAt'
  );
  const perDay = new Map();
  for (const t of done) {
    const key = localDateKey(t.completedAt);
    if (!key) continue;
    const entry = perDay.get(key) || { dateKey: key, count: 0, at: null };
    entry.count += 1;
    entry.at = t.completedAt;
    perDay.set(key, entry);
    if (entry.count === CLEANER_DAILY_TARGET) {
      return achievedResult('cleaner', 1, entry.at, null, {
        dateKey: entry.dateKey,
        count: entry.count,
      }, null);
    }
  }
  return blankResult('cleaner');
}

// ===== 08 神同步 =====
/**
 * 两人在 2 分钟内各创建 1 条（US-08）。
 * · 只看"创建"这个动作，不看完成；软删行也算创建过（事件已经发生）
 * · 同一用户连发两条不算（必须是两个不同的人）
 * · 取最早出现的那一对（解锁时刻 = 两条中较晚的一条）
 * · 只算 start_at 之后的创建
 */
export function judgeTelepathy(todos, ctx = {}) {
  const c = normalizeCtx(ctx);
  const rows = sortByTime(
    asList(todos).filter((t) => {
      const ms = toMs(t.createdAt);
      return ms !== null && ms >= c.startAt && Boolean(t.createdBy);
    }),
    'createdAt'
  );
  if (rows.length < 2) return blankResult('telepathy');

  let best = null;
  for (let i = 0; i < rows.length; i++) {
    for (let j = i + 1; j < rows.length; j++) {
      const a = rows[i];
      const b = rows[j];
      if (a.createdBy === b.createdBy) continue;
      const gap = Math.abs(toMs(b.createdAt) - toMs(a.createdAt));
      if (gap > TELEPATHY_MAX_GAP_MS) continue;
      const moment = Math.max(toMs(a.createdAt), toMs(b.createdAt));
      if (!best || moment < best.moment) {
        best = { moment, a, b, gap };
      }
    }
  }
  if (!best) return blankResult('telepathy');
  return achievedResult('telepathy', 1, best.moment, null, {
    aUserId: best.a.createdBy,
    bUserId: best.b.createdBy,
    aAt: new Date(toMs(best.a.createdAt)).toISOString(),
    bAt: new Date(toMs(best.b.createdAt)).toISOString(),
    gapMs: best.gap,
    atText: formatMonthDayTime(best.moment),
  });
}

// ===== 09 心有灵犀 =====
/**
 * 两人 presence 同时存在时记一次，两次至少间隔 5 分钟（US-09）。
 *
 * 口径定稿（容易写错，写清楚）：
 *   · 「一次」= 一次**同时上线的瞬间**（后一个人上线时对方已在线），
 *     **不是**在线时长每 5 分钟滴答一次 —— 否则挂机 50 分钟就能刷满 10 次，
 *     与"你们总在差不多的时候打开这里"的语义相反。
 *   · 5 分钟用来**吸收秒级重连**（AC13）：1 分钟内的二次上线不重复计。
 *   · 切后台 = untrack = 会话结束；endedAt 为 null 视为仍在线（算到 now）。
 *   · 服务端原子闸（record_achievement_count 的 last_counted_at）是最终真相；
 *     本函数只做客户端预判，ctx.lastCountedAt 可把服务端水位带进来一起算。
 *
 * @param {Array<{userId:string, startedAt:string, endedAt:string|null}>} sessions
 * @param {{now?:*, lastCountedAt?:*, progress?:Object}} ctx
 */
export function countHeartSyncMoments(sessions, ctx = {}) {
  const c = normalizeCtx(ctx);
  const list = asList(sessions)
    .map((s) => ({
      userId: s.userId,
      start: toMs(s.startedAt),
      end: s.endedAt === null || s.endedAt === undefined ? c.now : toMs(s.endedAt),
    }))
    .filter((s) => s.userId && s.start !== null && s.end !== null && s.end > s.start);

  // 候选瞬间：某个会话开始时，另一个人**正**在线（半开区间 [start, end)）
  const moments = new Set();
  for (const s of list) {
    const covered = list.some((p) => p.userId !== s.userId && p.start <= s.start && s.start < p.end);
    if (covered) moments.add(s.start);
  }
  const sorted = Array.from(moments).sort((a, b) => a - b);

  let last = c.lastCountedAt;
  const counted = [];
  for (const t of sorted) {
    if (last !== null && t - last < HEART_SYNC_MIN_GAP_MS) continue;
    counted.push(t);
    last = t;
  }
  return counted;
}

/** 心有灵犀：1 / 3 / 10 次 → 1 / 2 / 3 星 */
export function judgeHeartSync(sessions, ctx = {}) {
  const c = normalizeCtx(ctx);
  const moments = countHeartSyncMoments(sessions, c);
  // 跨会话的历史次数从高水位来（presence 本身是内存态，关 App 就没了）
  const stored = toCount(c.progress.heart_sync);
  const count = Math.max(moments.length, stored);
  const stage = stageFor(count, HEART_SYNC_STAGES);
  if (stage === 0) return blankResult('heart_sync');
  const at = moments.length ? moments[0] : null;
  return achievedResult('heart_sync', stage, at, null, {
    count,
    moments: moments.map((m) => new Date(m).toISOString()),
    atText: at ? formatMonthDayTime(at) : '',
  }, null);
}

// ===== 10 替 ta 记着 =====
/**
 * 累计给对方设 10 次提醒（US-10）。
 * · 口径：reminder_set 事件，scope ∈ {both, partner}（self 是只提醒自己，不算）
 * · 同一待办重复设置只计一次：按 todoId 去重（老事件没有 todoId → 各算一次，
 *   这是保守口径，宁可多算也不漏；2026-12-14 起 track.js 已带上 todo_id）
 * · 取消提醒不回退：事件是只增的历史
 * · 按设置者分别统计，取达到 10 的那个人的时刻（triggered_by = 设置者）
 *
 * @param {number|Array<{userId:string, todoId?:string, scope:string, at:string}>} input
 */
export function judgeRememberForThem(input, ctx = {}) {
  const c = normalizeCtx(ctx);
  if (typeof input === 'number') {
    const count = Math.max(toCount(input), toCount(c.progress.remember_for_them));
    const stage = count >= REMEMBER_TARGET ? 1 : 0;
    return stage ? achievedResult('remember_for_them', 1, null, null, { count }, null) : blankResult('remember_for_them');
  }

  const events = sortByTime(
    asList(input).filter((e) => {
      const ms = toMs(e.at);
      return ms !== null && ms >= c.startAt && (e.scope === 'both' || e.scope === 'partner');
    }),
    'at'
  );

  const byUser = new Map();
  for (const e of events) {
    const uid = e.userId || null;
    if (!uid) continue;
    const entry = byUser.get(uid) || { userId: uid, seen: new Set(), count: 0, at: null };
    // 同一待办只计一次；无 todoId 的事件各算一次（保守）
    const dedupeKey = e.todoId ? `todo:${e.todoId}` : `event:${toMs(e.at)}:${entry.count}`;
    if (entry.seen.has(dedupeKey)) continue;
    entry.seen.add(dedupeKey);
    entry.count += 1;
    entry.at = e.at;
    byUser.set(uid, entry);
  }

  let best = null;
  for (const entry of byUser.values()) {
    if (!best || entry.count > best.count) best = entry;
  }
  const stored = toCount(c.progress.remember_for_them);
  const count = Math.max(best ? best.count : 0, stored);
  if (count < REMEMBER_TARGET) return blankResult('remember_for_them');
  return achievedResult('remember_for_them', 1, best ? best.at : null, best ? best.userId : null, {
    count,
    byUser: Array.from(byUser.values()).map((e) => ({ userId: e.userId, count: e.count })),
  }, null);
}

// ===== 11 十封信 =====
/**
 * 累计收到 10 条心里话（US-11）。
 * · 口径：daily_notes 中**对方写给我**、且 read_by = 我（我打开阅读过）
 * · 只写不读不计（read_by 为空）
 * · **必须包含已焚毁行**：阅后即焚会置 deleted_at，但"收到过"是既成事实；
 *   上游若按 deleted_at 过滤，序列化会永远显示 4/10
 * · 双方各自统计收件数，取达到 10 的那个人（triggered_by = 收件人）
 */
export function judgeTenLetters(notes, ctx = {}) {
  const c = normalizeCtx(ctx);
  const rows = asList(notes).filter((n) => {
    const ms = toMs(n.createdAt);
    if (ms === null || ms < c.startAt) return false;
    if (!n.authorId || !n.readBy) return false;
    return n.readBy !== n.authorId; // 自己写给自己不算
  });

  const users = c.userIds.length
    ? c.userIds
    : Array.from(new Set(rows.flatMap((n) => [n.authorId, n.readBy])));

  let best = null;
  for (const recipient of users) {
    const partner = otherUser(recipient, users);
    if (!partner) continue;
    const received = sortByTime(
      rows.filter((n) => n.authorId === partner && n.readBy === recipient),
      'createdAt'
    );
    if (!best || received.length > best.count) {
      best = { userId: recipient, count: received.length, at: received.length ? received[0].createdAt : null };
    }
  }

  const count = Math.max(best ? best.count : 0, toCount(c.progress.ten_letters));
  if (count < LETTERS_TARGET) return blankResult('ten_letters');
  return achievedResult('ten_letters', 1, best ? best.at : null, best ? best.userId : null, {
    count,
  }, null);
}

// ===== 合体（主成就的升级态，必须两人各自独立满足）=====

function blankMerge(key) {
  return { key, merged: false, at: null, meta: null };
}

/** 夜猫子 · 一起熬过的夜：两人各自都在 00:00–02:00 创建过（上线后） */
export function judgeNightOwlMerge(todos, ctx = {}) {
  const c = normalizeCtx(ctx);
  const users = c.userIds.length ? c.userIds : Array.from(new Set(asList(todos).map((t) => t.createdBy).filter(Boolean)));
  const perUser = {};
  for (const uid of users) {
    const hit = sortByTime(
      asList(todos).filter((t) => {
        const ms = toMs(t.createdAt);
        return t.createdBy === uid && ms !== null && ms >= c.startAt
          && inWindow(shanghaiParts(ms).minutesOfDay, NIGHT_OWL_WINDOW);
      }),
      'createdAt'
    )[0];
    perUser[uid] = hit ? { at: hit.createdAt, atText: formatMonthDayTime(hit.createdAt) } : null;
  }
  const complete = users.length >= 2 && users.every((u) => perUser[u]);
  if (!complete) return blankMerge('night_owl');
  const at = users.map((u) => perUser[u].at).sort((a, b) => toMs(a) - toMs(b))[users.length - 1];
  return { key: 'night_owl', merged: true, at: new Date(toMs(at)).toISOString(), meta: { byUser: perUser } };
}

/** 一件一件 · 我们的第一百件：两人各自完成 ≥50 条（**用回填计数**，G-04.5） */
export function judgeOneByOneMerge(todos, ctx = {}) {
  const c = normalizeCtx(ctx);
  const done = sortByTime(
    asList(todos).filter((t) => toMs(t.completedAt) !== null && toMs(t.deletedAt) === null),
    'completedAt'
  );
  const users = c.userIds.length ? c.userIds : Array.from(new Set(done.map((t) => t.completedBy).filter(Boolean)));
  const perUser = {};
  for (const uid of users) {
    const mine = done.filter((t) => t.completedBy === uid);
    if (mine.length >= ONE_BY_ONE_MERGE_EACH) {
      const at = mine[ONE_BY_ONE_MERGE_EACH - 1].completedAt;
      perUser[uid] = { count: mine.length, at, atText: formatMonthDayTime(at) };
    } else {
      perUser[uid] = null;
    }
  }
  const complete = users.length >= 2 && users.every((u) => perUser[u]);
  if (!complete) return blankMerge('one_by_one');
  // 两人都达成之后才算合体：取较晚的那个"第 50 条完成"时刻
  const at = users.map((u) => perUser[u].at).sort((a, b) => toMs(a) - toMs(b))[users.length - 1];
  return { key: 'one_by_one', merged: true, at: new Date(toMs(at)).toISOString(), meta: { byUser: perUser } };
}

/** 拖延大师 · 拖延双雄：两人各自都有一条满 14 天未完成（上线后创建） */
export function judgeProcrastinatorMerge(todos, ctx = {}) {
  const c = normalizeCtx(ctx);
  const users = c.userIds.length ? c.userIds : Array.from(new Set(asList(todos).map((t) => t.createdBy).filter(Boolean)));
  const perUser = {};
  for (const uid of users) {
    const stale = sortByTime(
      asList(todos).filter((t) => {
        const created = toMs(t.createdAt);
        return t.createdBy === uid && created !== null && created >= c.startAt
          && toMs(t.completedAt) === null && toMs(t.deletedAt) === null
          && c.now - created >= PROCRASTINATE_DAYS * DAY_MS;
      }),
      'createdAt'
    )[0];
    if (stale) {
      const created = toMs(stale.createdAt);
      perUser[uid] = {
        todoId: stale.id || null,
        days: Math.floor((c.now - created) / DAY_MS),
        qualifyAt: new Date(created + PROCRASTINATE_DAYS * DAY_MS).toISOString(),
      };
    } else {
      perUser[uid] = null;
    }
  }
  const complete = users.length >= 2 && users.every((u) => perUser[u]);
  if (!complete) return blankMerge('procrastinator');
  const at = users.map((u) => perUser[u].qualifyAt).sort((a, b) => toMs(a) - toMs(b))[users.length - 1];
  return { key: 'procrastinator', merged: true, at, meta: { byUser: perUser } };
}

/**
 * 三组合体一起判。
 * 合体是**主成就的升级态**，主成就没解锁时合体不成立（不另开条目）。
 * @param {Object} mainResults evaluateAchievements 里的 achievements 结果
 */
export function judgeMerges(todos, ctx = {}, mainResults = null) {
  const unlocked = (key) => !mainResults || Boolean(mainResults[key] && mainResults[key].achieved);
  return {
    night_owl: unlocked('night_owl') ? judgeNightOwlMerge(todos, ctx) : blankMerge('night_owl'),
    one_by_one: unlocked('one_by_one') ? judgeOneByOneMerge(todos, ctx) : blankMerge('one_by_one'),
    procrastinator: unlocked('procrastinator') ? judgeProcrastinatorMerge(todos, ctx) : blankMerge('procrastinator'),
  };
}

// ===== 人称 =====

/**
 * 按当前视角解析署名主体。
 * @returns {'you'|'partner'|'group'|'none'}
 *   you     = 触发者就是当前用户（单人动作）
 *   partner = 触发者是对面那个人（单人动作）
 *   group   = 两人共同事件（你们…），与视角无关
 *   none    = 无主体事件 / 自嘲类（拖延大师禁止出现"你/ta"）
 */
export function resolvePerson(key, triggeredBy, viewerId) {
  const def = ACHIEVEMENT_BY_KEY[key];
  const subject = def ? def.subject : 'none';
  if (subject === 'group') return 'group';
  if (subject === 'none') return 'none';
  if (!triggeredBy || !viewerId) return 'none';
  return triggeredBy === viewerId ? 'you' : 'partner';
}

const PERSON_WORD = { you: '你', partner: 'ta', group: '你们', none: '' };

/** 人称词（'you' → 你 / 'partner' → ta / 'group' → 你们 / 'none' → ''） */
export function personWord(person) {
  return PERSON_WORD[person] || '';
}

/**
 * 生成「真实时刻」文案（解锁后展示；未解锁只显示 flavor，不泄露条件）。
 * 这是**纯字符串**，不碰 DOM —— 视图层负责塞进节点。
 * @param {string} key 成就键
 * @param {Object} result 判定结果（judgeXxx 的返回）
 * @param {{viewerId?:string}} opts 当前视角用户
 * @returns {string}
 */
export function momentText(key, result, opts = {}) {
  const r = result || {};
  const meta = r.meta || {};
  const person = resolvePerson(key, r.triggeredBy, opts.viewerId);
  const w = PERSON_WORD[person];
  const at = r.at;
  const mt = (v) => formatMonthDayTime(v);
  const md = (v) => formatMonthDay(v);

  switch (key) {
    case 'night_owl':
      return `${mt(at)}，${w ? w + (person === 'partner' ? ' ' : '') : ''}在凌晨加了一条待办`;
    case 'early_bird':
      return `${mt(at)}，${w ? w + (person === 'partner' ? ' ' : '') : ''}在清晨加了一条`;
    case 'first_thing':
      return `完成的第一条，是「${meta.text || ''}」`;
    case 'one_by_one': {
      const days = meta.days;
      const base = `第 ${meta.count || r.count || 0} 条完成`;
      return days === null || days === undefined ? base : `${base}，用了 ${days} 天`;
    }
    case 'frequent_visit':
      return `第 ${meta.count || 0} 次打开`;
    case 'procrastinator':
      return `有一条从 ${md(meta.createdAt)} 放到今天，整 ${meta.days || 0} 天没动`;
    case 'cleaner':
      return `${md(meta.dateKey ? `${meta.dateKey}T00:00:00+08:00` : at)}，你们一天完成了 ${meta.count || CLEANER_DAILY_TARGET} 条`;
    case 'telepathy':
      return `${mt(at)}，你们两分钟内各加了一条`;
    case 'heart_sync':
      return `${mt(at)}，你们同时在线`;
    case 'remember_for_them':
      return person === 'you'
        ? `你为 ta 设过 ${meta.count || 0} 次提醒`
        : `ta 为你设过 ${meta.count || 0} 次提醒`;
    case 'ten_letters':
      return person === 'you'
        ? `你收到了第 ${meta.count || 0} 封心里话`
        : `ta 收到了第 ${meta.count || 0} 封`;
    default:
      return '';
  }
}

// ===== 奖励：等级 / 称号 / 养花（S6，2026-12-14）=====
// 三条硬口径（改数值前先读 docs/achievements-requirements.md §4）：
//   ① 等级**只由已解锁成就数**决定，不引入经验值、不做每日任务（§4.1）。
//      等级不落库（每次由 listAchievements 的结果实时算），所以不存在"降级"需要迁移。
//   ② 称号**直接取自成就名**，11 条各一个，不单独命名（§4.4）。
//   ③ 花肥只有 8 条非里程碑成就产出（第一件事 / 一件一件 / 常来看看不产），只累积、不可消耗（§4.2）。
// 这一段仍是纯逻辑：不碰 DOM、不写库。

/**
 * 6 级等级表。`reward` 是本期**只判定不换肤**的装饰名（换肤属下一期）。
 * 阈值写成区间而不是"每 2 条"，是为了让「Lv.6 封顶」这件事在表里一眼可见。
 */
export const LEVELS = [
  { level: 1, min: 0, max: 1, reward: null },
  { level: 2, min: 2, max: 3, reward: '头像边框 · 樱' },
  { level: 3, min: 4, max: 5, reward: '添加按钮 · 暖光' },
  { level: 4, min: 6, max: 7, reward: '头像边框 · 金' },
  { level: 5, min: 8, max: 9, reward: '添加按钮 · 星光' },
  { level: 6, min: 10, max: 11, reward: '称号金框' },
];

/** 本期最高级（11 条成就全部解锁 = Lv.6） */
export const MAX_LEVEL = 6;

/** Lv.7 起的预留提示（不显示条件，只说明"还有更多"） */
export const MORE_COMING_TEXT = '还有更多在路上';

/**
 * 已解锁数 → 等级与已获得的装饰。
 * `moreComing` = 已超出本期 11 条（>=12），成就页显示灰字「还有更多在路上」（§4.1 未来预留）。
 * @param {number} unlockedCount 已解锁成就数（0..11，未来可更多）
 * @returns {{level:number, count:number, reward:string|null, rewards:Array<{level:number,name:string}>,
 *   nextAt:number|null, remaining:number|null, moreComing:boolean, moreText:string}}
 *   nextAt / remaining = 距下一级还差几条（封顶后为 null）
 */
export function levelOf(unlockedCount = 0) {
  const n = Math.max(0, Math.floor(Number(unlockedCount) || 0));
  const capped = Math.min(n, 11);
  const level = Math.min(MAX_LEVEL, Math.floor(capped / 2) + 1);
  const rewards = LEVELS.filter((l) => l.level <= level && l.reward)
    .map((l) => ({ level: l.level, name: l.reward }));
  const next = LEVELS.find((l) => l.level === level + 1) || null;
  const moreComing = n >= 12;
  return {
    level: moreComing ? MAX_LEVEL + 1 : level,
    count: n,
    reward: moreComing ? null : (LEVELS[level - 1] || {}).reward || null,
    rewards,
    nextAt: next && !moreComing ? next.min : null,
    remaining: next && !moreComing ? Math.max(0, next.min - n) : null,
    moreComing,
    moreText: moreComing ? MORE_COMING_TEXT : '',
  };
}

/** 称号 = 成就名（§4.4：不另起名字，改成就名即改称号） */
export function titleOf(key) {
  const def = ACHIEVEMENT_BY_KEY[key];
  return def ? def.name : '';
}

/** 11 个称号键（与 ACHIEVEMENT_KEYS 同源，另导出便于视图层按语义使用） */
export const TITLE_KEYS = ACHIEVEMENT_KEYS.slice();

/**
 * 花肥来源：**只有这 8 条**非里程碑成就各产 1 份（§4.2）。
 * 第一件事 / 一件一件 / 常来看看不产 —— 这是设计意图（升级与开花不会永远同时发生）。
 */
export const FERTILIZER_KEYS = [
  'night_owl', 'early_bird', 'procrastinator', 'cleaner',
  'telepathy', 'heart_sync', 'remember_for_them', 'ten_letters',
];

/** 花肥总量（8 条全解锁 = 盛放） */
export const FERTILIZER_MAX = FERTILIZER_KEYS.length;

/** 5 个阶段：0–1 种子 / 2–3 芽 / 4–5 叶 / 6–7 花 / 8 盛放 */
export const FLOWER_STAGES = [
  { index: 0, name: '种子', min: 0 },
  { index: 1, name: '芽', min: 2 },
  { index: 2, name: '叶', min: 4 },
  { index: 3, name: '花', min: 6 },
  { index: 4, name: '盛放', min: 8 },
];

/**
 * 数花肥：传已解锁的成就键数组（或 items 数组，取 achieved 的 key），
 * 只有 FERTILIZER_KEYS 里的那 8 条算数。
 * @param {string[]|Array<{key:string, achieved?:boolean}>} unlocked
 * @returns {number} 0..8
 */
export function fertilizerCount(unlocked) {
  const list = Array.isArray(unlocked) ? unlocked : [];
  const keys = new Set();
  for (const it of list) {
    if (typeof it === 'string') keys.add(it);
    else if (it && it.key && (it.achieved === undefined || it.achieved)) keys.add(it.key);
  }
  return FERTILIZER_KEYS.filter((k) => keys.has(k)).length;
}

/**
 * 花肥数 → 花的状态（5 阶）。
 * `hint` 是成就页那一行小字（如「还差 2 份花肥」），不显示"6/8"这类进度数字（与 G-02.5 同精神）。
 * @param {number} count 0..8
 */
export function flowerOf(count = 0) {
  const n = Math.max(0, Math.min(FERTILIZER_MAX, Math.floor(Number(count) || 0)));
  const stage = FLOWER_STAGES.reduce((acc, s) => (n >= s.min ? s : acc), FLOWER_STAGES[0]);
  const remaining = FERTILIZER_MAX - n;
  return {
    count: n,
    max: FERTILIZER_MAX,
    stage: stage.index,
    stageName: stage.name,
    remaining,
    maxed: remaining === 0,
    hint: remaining === 0 ? '花开了，八份花肥都到了' : `还差 ${remaining} 份花肥`,
  };
}

/** 完成待办庆祝文案里正文的最大字数（超出截断，避免 Toast 被长待办撑满） */
export const COMPLETION_TEXT_MAX = 20;

/**
 * 「完成待办」庆祝文案（称号的 P1 展示位，§4.4）。
 * 佩戴了称号 → 返回 `{ strong: 称号, text: '完成了「正文」' }`（视图层把 strong 加粗）；
 * 未佩戴 → 返回 null，调用方保持原来的随机鼓励文案（**不加前缀**）。
 * @param {string} title 佩戴中的称号
 * @param {string} todoText 待办正文
 * @returns {{strong:string, text:string}|null}
 */
export function completionText(title, todoText) {
  const name = String(title || '').trim();
  if (!name) return null;
  let text = String(todoText || '').trim();
  if (text.length > COMPLETION_TEXT_MAX) text = `${text.slice(0, COMPLETION_TEXT_MAX)}…`;
  return { strong: name, text: `完成了「${text}」` };
}

// ===== 总入口 =====

/**
 * 一次判定全部 11 条 + 3 组合体。
 *
 * 调用时机（S4 接）：冷启动补齐、完成/删除/改时间后对账、Realtime 收到对方变更、
 * 前端从后台回前台。函数本身无副作用、可重复调用（幂等靠 achievements 的 key 唯一）。
 *
 * @param {Object} input 见文件头"输入契约"；额外支持 totalOpenCount / openCount
 * @returns {{ctx:{now:number,startAt:number}, achievements:Object, merges:Object, unlockedCount:number}}
 */
export function evaluateAchievements(input = {}) {
  const c = normalizeCtx(input);
  const todos = asList(input.todos);
  const notes = asList(input.notes);
  const reminders = input.reminderSetEvents;
  const sessions = asList(input.presenceSessions);
  const openCount = input.totalOpenCount !== undefined ? input.totalOpenCount : input.openCount;

  const achievements = {
    night_owl: judgeNightOwl(todos, c),
    early_bird: judgeEarlyBird(todos, c),
    first_thing: judgeFirstThing(todos),
    one_by_one: judgeOneByOne(todos, c),
    frequent_visit: judgeFrequentVisit(openCount),
    procrastinator: judgeProcrastinator(todos, c),
    cleaner: judgeCleaner(todos, c),
    telepathy: judgeTelepathy(todos, c),
    heart_sync: judgeHeartSync(sessions, c),
    remember_for_them: judgeRememberForThem(reminders === undefined ? 0 : reminders, c),
    ten_letters: judgeTenLetters(notes, c),
  };

  const merges = judgeMerges(todos, c, achievements);
  const unlockedCount = ACHIEVEMENT_KEYS.filter((k) => achievements[k].achieved).length;

  return {
    ctx: { now: c.now, startAt: c.startAt },
    achievements,
    merges,
    unlockedCount,
  };
}
