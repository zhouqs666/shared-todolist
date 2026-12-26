/**
 * 行为埋点（自建，阶段 0：链路打通）
 *
 * 设计原则（照任务书「已定设计」实现，不重新设计）：
 *   ① 唯一入口：全项目只有 track(name, props) 这一个上报函数，别处不得直接写库。
 *   ② fire-and-forget：track() 同步返回，绝不返回需要 await 的 promise。
 *      ⚠️ 绝对禁止在启动关键路径上 await 任何上报动作 ——
 *         app.js 的 init 链里出现 await = 事故形状（见 docs/lessons/2026-10-02-capacitor-thenable.md
 *         的教训：一次 await 就让整条 init 链断掉，首屏全废）。
 *   ③ 批量：内存队列满 20 条，或每 5 秒 flush 一次；页面转入后台（visibilitychange=hidden）立即 flush。
 *   ④ 失败兜底：发送失败 → 落 localStorage 队列（**按环境分键**，见下）→ 下次启动补发。
 *   ⑤ 脱敏：props 落库前强制过 sanitize()，白名单外的键一律丢弃（不指望调用方自觉）。
 *
 * 依赖边界（防循环依赖，见 AGENTS.md 铁律）：
 *   本模块**只** import ./supabase.js（拿 client 与 CURRENT_ENV）。
 *   绝不 import app.js / env-switch.js —— env-switch.js 是 app.js 的顶层 import，
 *   链路一乱就会在模块求值阶段炸（任务书「实现上的坑」第 1 条）。
 *
 * 本地队列为什么按环境分键（2026-10-06 双环境切换的同款教训）：
 *   测试环境入队的事件若与生产共用一个键，切回生产后补发会**把测试数据写进生产库**
 *   —— 铁律一的事故形状。生产沿用历史键名（存量队列不丢），测试用 @test 后缀独立命名。
 *
 * 硬限制（写代码时别顺手"优化"掉）：
 *   · crypto.randomUUID 在老 WebView 上不存在（测试包转译目标是 chrome62）→ 保留 getRandomValues 兜底。
 *   · 禁止使用 globalThis（chrome62 没有，测试包虽有 polyfill 但源码里别依赖）。
 */

import { supabase, CURRENT_ENV } from './supabase.js';

// ===== 常量 =====
const FLUSH_INTERVAL_MS = 5000;   // 批量窗口：最长 5 秒发一次
const EARLY_FLUSH_MS = 50;        // **仅首条**的早发窗口：冷启动要保证「5 秒内能看到一条」，
                                  // 每多等 300ms 就少 300ms 余量（实测模拟器冷启动到 appReady
                                  // 已用掉约 4.3s，窗口必须压到几乎立即）。首条发出去之后
                                  // 一律回到 FLUSH_INTERVAL_MS 的批量语义（见 hasSentOnce）。
const MAX_BATCH = 20;             // 队列满 20 条立即 flush
const LOCAL_MAX = 500;            // 本地兜底队列上限（防无限膨胀）
const QUEUE_KEY = 'youai_track_queue';
const QUEUE_KEY_TEST = 'youai_track_queue@test';
const SESSION_KEY = 'youai_track_session';

/**
 * props 白名单：只有这些键能落库，其余一律丢弃。
 * 理由（2026-12-04 真实教训）：把 e.message 写进日志就被 CodeQL 判为高危泄露面；
 * 埋点比日志更危险 —— 数据会落库、会被查询、会进看板。
 * 绝对禁止进 props：待办正文、评论内容、图片 URL / base64、用户名、邮箱、任何 token。
 */
const PROP_WHITELIST = new Set([
  'from', 'via', 'count', 'dwell_ms', 'element_id', 'success', 'with_reminder',
  'rarity', 'series', 'type', 'duration_ms', 'from_version', 'to_version',
  // scope：提醒范围（both/self/partner）。三个固定枚举、来自代码常量，
  // 不含任何用户输入 —— 加它是因为「谁在提醒谁」是提醒功能唯一有信息量的属性。
  'scope',
  // todo_id：待办 UUID（不是正文）。仅用于成就「替 ta 记着」按待办去重：
  // 「同一待办重复设提醒只计一次」没有它就只能按事件数算，改一次期就多计一次。
  // UUID 是标识符不是用户内容，与 whitelist 的脱敏底线不冲突。
  'todo_id',
  // species / phase / grew：养花玩法事件的固定枚举/布尔属性。
  // species 只收 SPECIES 注册表的品种 id（固定 30 个英文 id，不放任何用户文本）；
  // phase 只收 planted/seedbag/done；grew 为布尔（是否跨生长阶段）。
  'species', 'phase', 'grew',
  // reason：固定枚举码（送花面板打开当下的拦截状态，来自 giftBlockCode() 的
  // ok / not_bloomed / daily_limit / unopened / no_partner / unavailable），
  // 不是用户输入。
  'reason',
]);

/** 事件名规范：对象_动作，全小写蛇形（只加不改 —— 改名字 = 历史数据断层） */
const NAME_RE = /^[a-z][a-z0-9_]*$/;

// ===== 运行时状态 =====
let queue = [];
let flushing = false;
let flushTimer = null;
let sessionId = '';
/**
 * 是否已经成功发出过一批。
 * 首条用 EARLY_FLUSH_MS（几乎立即，冷启动验收要「5 秒内看到一条」）；
 * 之后回到 FLUSH_INTERVAL_MS 的批量语义 —— 否则每来一条事件就发一个请求，
 * 「批量」形同虚设，还会在 E2E 里制造多余的并发请求。
 */
let hasSentOnce = false;

/**
 * 本次会话的起点（模块求值时 = 冷启动）。
 * session_end 的 duration_ms 用它算 —— 而不是用 session_id 去反查（那要多一次请求）。
 */
const sessionStartedAt = Date.now();

/** 当前环境的本地兜底队列键 */
function localQueueKey() {
  return CURRENT_ENV === 'test' ? QUEUE_KEY_TEST : QUEUE_KEY;
}

// ===== 基础工具 =====

/**
 * 兜底 id 的模块内序号：同一毫秒内多次调用靠它区分。
 * 刻意不用 `Math.random` —— 见 fallbackUuid 的说明。
 */
let fallbackSeq = 0;

/**
 * 极端兜底：`crypto` 完全不可用时生成 uuid 形状的 id。
 *
 * ⚠️ **刻意不用 `Math.random`**：可预测的随机数不该用来生成标识符
 *    （CodeQL `js/insecure-randomness` —— 2026-12-07 的 alert #13 就是原来这处兜底）。
 *    这里真正需要的性质只是「同一页面内不重复」，时间戳 + 自增序号就够；
 *    跨会话由时间戳区分。
 *    实测这条路径走不到：Chromium 11+ 就有 `crypto.getRandomValues`。
 */
function fallbackUuid() {
  const t = Date.now();
  const s = fallbackSeq++ & 0xffff;
  // toString(16) 对小数会带小数点，先 Math.trunc；再按 hex 定长截断/补齐
  const h = (n, w) => Math.trunc(Math.abs(n)).toString(16).padStart(w, '0').slice(-w);
  return [
    h(t, 8),                       // 8
    h(t / 0x100000000, 4),         // 4
    '4' + h(s, 3),                 // 4（版本位固定 4，形状与 v4 一致）
    '8' + h(t / 0x1000, 3),        // 4（变体位固定 10xx）
    h(t, 4) + h(s, 4) + h(t, 4),   // 12
  ].join('-');
}

/**
 * 生成 UUID v4。
 * crypto.randomUUID 需要 Chrome 92+；测试包的资源转译目标是 chrome62（老 WebView 测试机），
 * 那上面没有这个方法 → 用 getRandomValues 拼一个同格式的 v4。
 */
function uuid4() {
  const c = typeof crypto !== 'undefined' ? crypto : null;
  try {
    if (c && typeof c.randomUUID === 'function') return c.randomUUID();
    if (c && typeof c.getRandomValues === 'function') {
      const bytes = new Uint8Array(16);
      c.getRandomValues(bytes);
      bytes[6] = (bytes[6] & 0x0f) | 0x40; // version 4
      bytes[8] = (bytes[8] & 0x3f) | 0x80; // variant 10xx
      const hex = [];
      for (let i = 0; i < 16; i++) hex.push(bytes[i].toString(16).padStart(2, '0'));
      return (
        hex.slice(0, 4).join('') + '-' + hex.slice(4, 6).join('') + '-' +
        hex.slice(6, 8).join('') + '-' + hex.slice(8, 10).join('') + '-' +
        hex.slice(10, 16).join('')
      );
    }
  } catch (e) {
    /* 落到下面的兜底 */
  }
  return fallbackUuid();
}

/** 会话 ID：模块加载时生成一次（冷启动即新会话），同时存 sessionStorage 备查 */
function initSessionId() {
  const id = uuid4();
  try {
    sessionStorage.setItem(SESSION_KEY, id);
  } catch (_) {
    /* 隐私模式等场景 sessionStorage 不可用 → 只用内存里的 id */
  }
  return id;
}

/** 读 index.html 的 app-version meta（与验收口径一致：上报值必须与 index.html 的 meta 相同） */
function readAppVersion() {
  try {
    const meta = document.querySelector('meta[name="app-version"]');
    return (meta && meta.content) || null;
  } catch (_) {
    return null;
  }
}

/**
 * 平台判定：只在 flush 时读（那时 Capacitor 一定已就绪）。
 * 注意：只调用同步方法 isNativePlatform()，绝不 await 插件代理（铁律八）。
 */
function detectPlatform() {
  try {
    const cap = window.Capacitor;
    if (cap && typeof cap.isNativePlatform === 'function') {
      return cap.isNativePlatform() === 'web' ? 'web' : 'android';
    }
  } catch (_) { /* 忽略：拿不到就当 web */ }
  return 'web';
}

/** 当前登录用户 id（从本地 session 读，不发网络请求）；未登录返回 null */
async function currentUserId() {
  try {
    const { data } = await supabase.auth.getSession();
    const s = data && data.session;
    return (s && s.user && s.user.id) || null;
  } catch (_) {
    return null;
  }
}

/**
 * props 脱敏：白名单外的键一律丢弃；值只收 string / number / boolean，
 * 且字符串过长（>64）或含换行的一律丢弃（防「把正文塞进合法键名」）。
 */
function sanitizeProps(props) {
  const out = {};
  if (!props || typeof props !== 'object') return out;
  for (const key of Object.keys(props)) {
    if (!PROP_WHITELIST.has(key)) continue;
    const v = props[key];
    if (typeof v === 'string') {
      if (v.length > 64) continue;
      if (/[\r\n]/.test(v)) continue;
      out[key] = v;
    } else if (typeof v === 'number') {
      if (!Number.isFinite(v)) continue;
      out[key] = v;
    } else if (typeof v === 'boolean') {
      out[key] = v;
    }
  }
  return out;
}

// ===== 本地兜底队列 =====

function readLocalQueue() {
  try {
    const arr = JSON.parse(localStorage.getItem(localQueueKey()) || '[]');
    if (!Array.isArray(arr)) return [];
    // 按 id 去重：旧版本对同一批重复失败时会追加重复项（同 id 重投必撞 events 主键 409）
    const byId = new Map();
    for (const r of arr) {
      if (r && r.id) byId.set(r.id, r);
    }
    return [...byId.values()];
  } catch (e) {
    console.warn('[track] 读取本地队列失败（已重置）:', e.message);
    return [];
  }
}

function writeLocalQueue(list) {
  try {
    const capped = list.slice(-LOCAL_MAX);
    localStorage.setItem(localQueueKey(), JSON.stringify(capped));
  } catch (e) {
    console.warn('[track] 写入本地队列失败:', e.message);
  }
}

/** 发送失败时把这一批落本地（下次启动补发）；按 id 合并，重复失败不会追加同一条 */
function persistLocally(batch, userId) {
  const byId = new Map(readLocalQueue().map((r) => [r.id, r]));
  for (const r of batch) {
    if (!r || !r.id) continue;
    byId.set(r.id, {
      ...r,
      user_id: r.user_id || userId || null,
    });
  }
  writeLocalQueue([...byId.values()]);
}

/**
 * 已确认落库（整批成功或逐行补投已存在）后，从本地兜底队列移除对应事件。
 * 不清的话下次冷启动会把同一批 id 再投一遍 → PostgREST 409（主键冲突），
 * 既污染「无页面报错」断言，也白耗网络（2026-12-16 test_offline / test_pin 实测）。
 */
function removeFromLocalQueue(ids) {
  if (!ids || !ids.length) return;
  try {
    const drop = new Set(ids);
    const existing = readLocalQueue();
    const next = existing.filter((r) => !drop.has(r.id));
    if (next.length !== existing.length) writeLocalQueue(next);
  } catch (e) {
    console.warn('[track] 清理本地队列失败（已忽略）:', e && e.message);
  }
}

/**
 * 逐行补投（只在整批撞到主键冲突时走）。
 *
 * 什么时候会撞：上一次这批发出去了、但客户端没收到响应（网络抖动 / 进程被杀），
 * 于是下次启动补发同一批 —— 主键是客户端生成的 UUID，重复即代表"已经写进去了"。
 *
 * 为什么不能整批当失败：PostgREST 一批是一条 SQL 语句，**一条语句里有一行冲突，
 * 整批都回滚**（2026-12-07 实测：混合批返回 409，新行也没进去）。
 * 所以必须逐行重投：冲突的行跳过，没写进去的行补上 —— 这样"补发"才能收敛。
 */
async function insertRowByRow(rows, userId) {
  for (const r of rows) {
    const { error } = await supabase.from('events').insert({
      id: r.id,
      user_id: userId,
      session_id: r.session_id,
      name: r.name,
      props: r.props,
      app_version: r.app_version,
      platform: detectPlatform(),   // 同 flush：发送时判定，不用入队时的值
      env: r.env,
      client_ts: r.client_ts,
    });
    // 单行冲突 = 这行已经写过 ⇒ 视为成功（幂等）；其余错误往上抛，交给 flush 落本地队列
    if (error && error.code !== '23505') throw error;
  }
}

// ===== flush =====

function scheduleFlush(delay) {
  if (flushTimer) return; // 已有计划在跑，不重复排
  flushTimer = setTimeout(() => {
    flushTimer = null;
    flush();
  }, delay);
}

function cancelScheduledFlush() {
  if (flushTimer) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }
}

async function flush() {
  if (flushing) return;
  if (!queue.length) return;
  flushing = true;
  const batch = queue.splice(0, MAX_BATCH);
  let userId = null;
  try {
    userId = await currentUserId();
    if (!userId) {
      // 还没登录（或本地 session 读不到）：放回队列，等登录后/下次触发再发
      queue.unshift(...batch);
      return;
    }
    // 只发属于当前账号的行：换过账号的历史事件直接丢弃（不能把 A 的事件记到 B 头上）
    const mine = batch.filter((r) => !r.user_id || r.user_id === userId);
    const droppedRows = batch.filter((r) => r.user_id && r.user_id !== userId);
    if (droppedRows.length) {
      console.warn(`[track] 丢弃 ${droppedRows.length} 条非当前账号的历史事件`);
      removeFromLocalQueue(droppedRows.map((r) => r.id));
    }
    if (mine.length) {
      const payload = mine.map((r) => ({
        id: r.id,
        user_id: userId,          // RLS：必须等于 auth.uid()
        session_id: r.session_id,
        name: r.name,
        props: r.props,
        app_version: r.app_version,
        // 平台在**发送时**判定：入队那一刻可能早于 Capacitor 注入（冷启动首条事件），
        // 那时 window.Capacitor 还不存在，会把原生端误记成 web。
        platform: detectPlatform(),
        env: r.env,
        client_ts: r.client_ts,
      }));
      // ⚠️ 这里**必须用 insert，不能用 upsert**（2026-12-07 实测踩的坑，记下来别改回去）：
      //   PostgREST 的 upsert（?on_conflict=id）走的是 `INSERT … ON CONFLICT … DO UPDATE`，
      //   那个 UPDATE 分支要求表上**有 UPDATE 策略**；而 events 是**刻意不可变**的
      //   （只有 insert / select 策略，没有 update / delete —— 事件一旦写入就是历史）。
      //   于是 upsert 被 RLS 拒成 403「new row violates row-level security policy for table events」，
      //   报错文案看着像 INSERT 的问题，**实际是 UPDATE 那一半**，排查时极易误判方向。
      //   纯 insert 只走 INSERT 策略 → 201 正常。
      const { error } = await supabase.from('events').insert(payload);
      if (error) {
        if (error.code === '23505') {
          // 主键冲突 = 这批里有行已经写进去了（典型：上次发出去了但没收到响应）。
          // 整批是一条语句、冲突会让整批回滚 ⇒ 逐行补投，已存在的行跳过。
          await insertRowByRow(mine, userId);
        } else {
          throw error;
        }
      }
      // 这一批已确认落库（含 23505 逐行补投确认已存在）→ 清掉本地兜底里的同 id 事件
      removeFromLocalQueue(mine.map((r) => r.id));
      hasSentOnce = true;   // 首批发成功 → 之后走 5 秒批
    }
  } catch (e) {
    console.warn('[track] 上报失败，已暂存本地队列:', e && e.message);
    // 已判定属于其它账号的事件不再落本地（落了下个会话仍会被丢弃）
    const keep = userId
      ? batch.filter((r) => !r.user_id || r.user_id === userId)
      : batch;
    persistLocally(keep, userId);
  } finally {
    flushing = false;
    if (queue.length) scheduleFlush(FLUSH_INTERVAL_MS);
  }
}

/** 立刻发（队列满 / 页面转后台时用） */
function flushNow() {
  cancelScheduledFlush();
  flush();
}

// ===== 公开入口 =====

/**
 * 上报一个事件（**全项目唯一入口**）。
 * 同步返回，不返回 promise —— 调用方不要 await（await 一个 undefined 只会误导后来人）。
 * @param {string} name 事件名（对象_动作，全小写蛇形）
 * @param {Object} [props] 事件属性（落库前会被 sanitize 白名单过滤）
 */
export function track(name, props) {
  try {
    if (!name || typeof name !== 'string' || !NAME_RE.test(name)) {
      console.warn('[track] 非法事件名，已忽略:', name);
      return;
    }
    queue.push({
      id: uuid4(),
      session_id: sessionId,
      name,
      props: sanitizeProps(props),
      app_version: readAppVersion(),
      // 刻意不在这里记 platform：入队可能发生在 Capacitor 注入之前（见 detectPlatform 注释），
      // 发送时（flush / 逐行补投）统一判定。
      env: CURRENT_ENV,
      client_ts: new Date().toISOString(),
    });
    if (queue.length >= MAX_BATCH) flushNow();
    else scheduleFlush(hasSentOnce ? FLUSH_INTERVAL_MS : EARLY_FLUSH_MS);
  } catch (e) {
    // 埋点永远不能影响主流程
    console.warn('[track] 上报异常（已忽略）:', e && e.message);
  }
}

// ===== 初始化（模块加载时执行一次）=====
sessionId = initSessionId();

// 冷启动补发：把上次没发出去的本地队列接回内存队列，等 flush 时一起发
try {
  const pending = readLocalQueue();
  if (pending.length) queue = pending.concat(queue);
} catch (_) { /* 忽略 */ }

// ===== ui_click：全局捕获器（capture 阶段，只认带 data-track 的关键入口）=====
//
// 做法见任务书「ui_click 的做法」：只在 8-10 个关键入口元素上加 data-track，
// 命中才上报 { element_id }，element_id 与 shared/testids.json 的 key 一致。
// 刻意不做的：像素热力图 / 坐标采集 / rrweb 录屏 —— 两个用户的热力图没有统计意义，
// 数据量和隐私风险却是实打实的。
//
// ⚠️ 必须先判 DOM 存在：`scripts/test_*.mjs` 的 Node 单测会 import 到本模块
//   （例如 test_sticker_key.mjs → blindbox.js → track.js），Node 里没有 document，
//   模块顶层直接 addEventListener 会让整条回归链当场崩掉（2026-12-07 CI 实测）。
const hasDom = typeof document !== 'undefined' && typeof document.addEventListener === 'function';

if (hasDom) {
  // 用 capture 阶段：即使某个入口自己被 stopPropagation 拦掉（历史上复选框就这么干过），
  // 捕获器仍能在事件到达它之前先看到。
  document.addEventListener('click', (e) => {
    const target = e.target;
    const el = target && typeof target.closest === 'function' ? target.closest('[data-track]') : null;
    if (!el) return;
    const id = el.getAttribute('data-track');
    if (!id) return;
    track('ui_click', { element_id: id });
  }, true);

  // 页面转入后台：先记 session_end，再立即 flush（否则可能被系统杀掉，来不及发）
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      // 口径 = 本次会话从模块加载到转后台的时长（切后台再回来不重置，也符合「一次使用」的直觉）
      track('session_end', { duration_ms: Date.now() - sessionStartedAt });
      flushNow();
    }
  });
}
