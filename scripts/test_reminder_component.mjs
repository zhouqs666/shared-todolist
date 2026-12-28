#!/usr/bin/env node
/**
 * 到点提醒调度层组件测试（夜间 E2E 分层 P1 后续轮，PR 门禁 Node 回归，**不连库、不登录、零网络**）。
 *
 * 背景：
 *   test_reminder.py 的夜间 E2E 负责「长按入口 → 面板 → 真库三件套 → 徽标 → Realtime 双端」
 *   跨页旅程；而 public/js/reminder.js 的 E2E 钩子（?e2e_reminder=1 → localStorage 持久 →
 *   内存 stub 调度/取消/防抖对账）本质是纯模块 + 定时器行为，不必等真实登录才验，
 *   也不该在 PR 阶段没有护栏。这里用本地静态台架加载**产品自己的** reminder.js +
 *   reminder-logic.js + notify.js，分别在正常网页态与 E2E 钩子态下驱动：
 *     · 网页非钩子态：reminderUiEnabled()=false，schedule/cancel/sync 全部 no-op
 *     · URL 钩子：模块加载即写 localStorage（跨登录跳转持久）；initReminder 后暴露
 *       window.__reminderTestLog（scheduled / canceled / pendingIds）
 *     · scheduleTodoReminder 入参校验矩阵（缺时间/过去时刻/无效 id 不调度；未来时刻入 stub）
 *     · cancelTodoReminder 只取消已存在的通知，未调度过的 id 不产生取消记录
 *     · syncReminders 300ms 防抖 + 多退少补对账（完成项取消 viaSync / 新增项调度 viaSync /
 *       未变项不重排 / 非本机范围不调度）+ 幂等 + 非数组兜底清空
 *     · cancelAllReminders 立即清空全部 stub 并记录 viaSync:false
 *   真实 E2E 仍保留：真实落库 remind_at/scope/by、徽标、对端 Realtime 同步、冷启动持久化。
 *
 * 用法：node scripts/test_reminder_component.mjs
 * 依赖 Playwright Chromium（CI 在 Node Regression 之前已安装）；仅服务本地 public/ 只读文件。
 */
import { chromium } from 'playwright';
import http from 'node:http';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { guardReadOnly } from './_lib-readonly-guard.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC = join(ROOT, 'public');

let passed = 0;
let failed = 0;
const failures = [];
function check(name, cond, detail = '') {
  if (cond) {
    passed++;
    console.log(`  OK ${name}`);
  } else {
    failed++;
    failures.push(`${name}${detail ? ` —— ${detail}` : ''}`);
    console.error(`  FAIL ${name}${detail ? ` —— ${detail}` : ''}`);
  }
}

const MIME = {
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
};
const HARNESS_HTML = `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><title>reminder component harness</title></head>
<body><div id="toast-host"></div></body></html>`;

function safeStaticPath(urlPath) {
  const rel = decodeURIComponent(urlPath);
  const file = normalize(join(PUBLIC, rel));
  if (!file.startsWith(PUBLIC + sep)) return null;
  return file;
}

const server = http.createServer((req, res) => {
  try {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { Allow: 'GET, HEAD' });
      res.end('method not allowed');
      return;
    }
    const u = new URL(req.url, 'http://127.0.0.1');
    if (u.pathname === '/__reminder_harness.html') {
      res.writeHead(200, { 'Content-Type': MIME['.html'] });
      res.end(req.method === 'HEAD' ? '' : HARNESS_HTML);
      return;
    }
    if (!u.pathname.startsWith('/js/') && !u.pathname.startsWith('/css/')) {
      res.writeHead(404);
      res.end('not found');
      return;
    }
    const file = safeStaticPath(u.pathname);
    if (!file || !existsSync(file)) {
      res.writeHead(404);
      res.end('not found');
      return;
    }
    res.writeHead(200, { 'Content-Type': MIME[extname(file)] || 'application/octet-stream' });
    if (req.method === 'HEAD') res.end();
    else res.end(readFileSync(file));
  } catch (err) {
    res.writeHead(500);
    res.end(String(err && err.message ? err.message : err));
  }
});

await new Promise((resolveListen) => server.listen(0, '127.0.0.1', resolveListen));
const { port } = server.address();
const BASE = `http://127.0.0.1:${port}`;
const FAKE_NOW = new Date('2026-12-28T10:00:00Z');

async function openPage(browser, guard, pageErrors, { query = '', pauseClock = false } = {}) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  guard.attach(page);
  page.on('pageerror', (err) => pageErrors.push(String(err)));
  await page.route('**/*', (route) => {
    const url = route.request().url();
    if (url.startsWith(BASE + '/')) return route.continue();
    return route.abort();
  });
  await page.clock.install({ time: FAKE_NOW });
  if (pauseClock) await page.clock.pauseAt(FAKE_NOW);
  await page.goto(`${BASE}/__reminder_harness.html${query}`, { waitUntil: 'load' });
  return { context, page };
}

const ID_KEEP = 'aaaa1111-0000-4000-8000-000000000001';   // 0xaaaa111
const ID_DONE = 'bbbb2222-0000-4000-8000-000000000002';   // 0xbbbb222
const ID_NEW_MINE = 'cccc3333-0000-4000-8000-000000000003'; // 0xcccc333
const ID_OTHER_SELF = 'dddd4444-0000-4000-8000-000000000004'; // 0xdddd444
const idOf = (uuid) => parseInt(uuid.replace(/-/g, '').slice(0, 7), 16);

const pageErrors = [];
let browser;
try {
  browser = await chromium.launch();
  const guard = guardReadOnly();

  /* ───────────── ① 正常网页态（无 E2E 钩子）───────────── */
  console.log('=== ① 正常网页态：UI 关闭、调度/取消/对账全部 no-op ===');
  {
    const { context, page } = await openPage(browser, guard, pageErrors);
    const out = await page.evaluate(async () => {
      const m = await import('/js/reminder.js');
      const before = m.reminderUiEnabled();
      await m.initReminder();
      const after = m.reminderUiEnabled();
      const future = new Date(Date.now() + 600000).toISOString();
      const scheduled = await m.scheduleTodoReminder({
        id: 'aaaa1111-0000-4000-8000-000000000001', reminderAt: future, text: 'x',
      });
      await m.cancelTodoReminder('aaaa1111-0000-4000-8000-000000000001');
      let syncThrew = false;
      try { m.syncReminders([], 'u'); } catch (_) { syncThrew = true; }
      await m.cancelAllReminders();
      return {
        before, after, scheduled, syncThrew,
        hookKey: localStorage.getItem('youai_e2e_reminder'),
        testLog: typeof window.__reminderTestLog,
      };
    });
    check('非钩子网页态：init 前后 reminderUiEnabled 均为 false', out.before === false && out.after === false,
      JSON.stringify(out));
    check('非钩子网页态：scheduleTodoReminder 返回 false 且不暴露 __reminderTestLog',
      out.scheduled === false && out.hookKey === null && out.testLog === 'undefined', JSON.stringify(out));
    check('非钩子网页态：cancel / sync / cancelAll 不抛异常（静默 no-op）', out.syncThrew === false, JSON.stringify(out));
    await context.close();
  }

  /* ───────────── ② URL 钩子模块加载写 localStorage + init 暴露 testLog ───────────── */
  console.log('=== ② ?e2e_reminder=1 钩子：模块加载落 localStorage、init 暴露 testLog ===');
  {
    const { context, page } = await openPage(browser, guard, pageErrors, { query: '?e2e_reminder=1' });
    const out = await page.evaluate(async () => {
      const m = await import('/js/reminder.js');
      const keyAtImport = localStorage.getItem('youai_e2e_reminder');
      const before = m.reminderUiEnabled();
      await m.initReminder();
      const after = m.reminderUiEnabled();
      const log = window.__reminderTestLog;
      return {
        keyAtImport, before, after,
        shape: log ? {
          scheduled: Array.isArray(log.scheduled),
          canceled: Array.isArray(log.canceled),
          pendingIds: Array.isArray(log.pendingIds),
        } : null,
      };
    });
    check('URL 参数在模块求值阶段即写入 localStorage 标记（登录跳转后仍生效）',
      out.keyAtImport === '1', String(out.keyAtImport));
    check('钩子态下 reminderUiEnabled=true（init 后确认；UI 入口可用）', out.after === true, JSON.stringify(out));
    check('window.__reminderTestLog 暴露 scheduled/canceled/pendingIds 数组形状',
      out.shape && out.shape.scheduled === true && out.shape.canceled === true
      && out.shape.pendingIds === true, JSON.stringify(out.shape));
    await context.close();
  }

  /* ───────────── ③ scheduleTodoReminder 入参校验 + 取消 ───────────── */
  console.log('=== ③ 调度入参校验：缺时间 / 过去 / 无效 id 拒绝；未来时刻入 stub；取消只认已调度项 ===');
  {
    const { context, page } = await openPage(browser, guard, pageErrors, { query: '?e2e_reminder=1' });
    const out = await page.evaluate(async () => {
      const m = await import('/js/reminder.js');
      await m.initReminder();
      const now = Date.now();
      const future = new Date(now + 600000).toISOString();
      const past = new Date(now - 60000).toISOString();
      const noAt = await m.scheduleTodoReminder({ id: 'aaaa1111-0000-4000-8000-000000000001' });
      const pastRes = await m.scheduleTodoReminder({ id: 'aaaa1111-0000-4000-8000-000000000001', reminderAt: past });
      const offlineId = await m.scheduleTodoReminder({ id: 'offline-123', reminderAt: future });
      const nullTodo = await m.scheduleTodoReminder(null);
      const ok = await m.scheduleTodoReminder({
        id: 'aaaa1111-0000-4000-8000-000000000001', reminderAt: future, text: '未来提醒',
      });
      const atSchedule = {
        scheduled: window.__reminderTestLog.scheduled.slice(),
        pending: window.__reminderTestLog.pendingIds.slice(),
      };
      // 未调度过的 id 取消应是静默 no-op（不产生 canceled 记录）
      await m.cancelTodoReminder('eeee5555-0000-4000-8000-000000000005');
      const canceledAfterUnknown = window.__reminderTestLog.canceled.slice();
      await m.cancelTodoReminder('aaaa1111-0000-4000-8000-000000000001');
      const afterCancel = {
        canceled: window.__reminderTestLog.canceled.slice(),
        pending: window.__reminderTestLog.pendingIds.slice(),
      };
      // 再次取消同一条（已不在 stub）不应重复记录
      await m.cancelTodoReminder('aaaa1111-0000-4000-8000-000000000001');
      const canceledTwice = window.__reminderTestLog.canceled.slice();
      return { noAt, pastRes, offlineId, nullTodo, ok, atSchedule, canceledAfterUnknown, afterCancel, canceledTwice };
    });
    check('缺 reminderAt / 过去时刻 / 离线占位 id / null 一律返回 false 不调度',
      out.noAt === false && out.pastRes === false && out.offlineId === false && out.nullTodo === false,
      JSON.stringify(out));
    check('未来时刻调度成功：返回 true，scheduled 记录 {id, todoId, at} 且进入 pendingIds',
      out.ok === true && out.atSchedule.scheduled.length === 1
      && out.atSchedule.scheduled[0].id === idOf(ID_KEEP)
      && out.atSchedule.scheduled[0].todoId === ID_KEEP
      && out.atSchedule.pending.length === 1 && out.atSchedule.pending[0] === idOf(ID_KEEP),
      JSON.stringify(out.atSchedule));
    check('取消未调度过的 id 是 no-op（不产生 canceled 记录）',
      out.canceledAfterUnknown.length === 0, JSON.stringify(out.canceledAfterUnknown));
    check('取消已调度项：pendingIds 移除并按 todoId 记入 canceled；重复取消不重复记录',
      out.afterCancel.pending.length === 0 && out.afterCancel.canceled.length === 1
      && out.afterCancel.canceled[0].id === idOf(ID_KEEP)
      && out.afterCancel.canceled[0].todoId === ID_KEEP
      && out.canceledTwice.length === 1,
      JSON.stringify(out.afterCancel));
    await context.close();
  }

  /* ───────────── ④ syncReminders：300ms 防抖 + 多退少补 + 幂等 + 非数组兜底 ───────────── */
  console.log('=== ④ 对账：300ms 防抖 / 完成项取消 / 新增项调度 / 未变项不重排 / 幂等 / 非数组 ===');
  {
    const { context, page } = await openPage(browser, guard, pageErrors, { query: '?e2e_reminder=1', pauseClock: true });
    // 第一步：准备 pending（先直接调度一条将被完成的通知）
    const setup = await page.evaluate(async () => {
      const m = await import('/js/reminder.js');
      window.__rm = m;
      await m.initReminder();
      const now = Date.now();
      const future = new Date(now + 600000).toISOString();
      await m.scheduleTodoReminder({ id: 'bbbb2222-0000-4000-8000-000000000002', reminderAt: future, text: '将被完成' });
      // 清掉准备阶段的 scheduled 记录，便于后续只断言对账结果
      window.__reminderTestLog.scheduled.length = 0;
      return { pending: window.__reminderTestLog.pendingIds.slice() };
    });
    check('准备阶段：待完成项已进入 stub pendingIds', setup.pending.length === 1 && setup.pending[0] === idOf(ID_DONE),
      JSON.stringify(setup));

    const syncOut = await page.evaluate(() => {
      const m = window.__rm;
      const now = Date.now();
      const future = new Date(now + 600000).toISOString();
      const keep = {
        id: 'aaaa1111-0000-4000-8000-000000000001', reminderAt: future,
        reminderScope: 'both', reminderBy: 'u-me', completed: false, deletedAt: null,
      };
      const done = {
        id: 'bbbb2222-0000-4000-8000-000000000002', reminderAt: future,
        reminderScope: 'both', reminderBy: 'u-me', completed: true, deletedAt: null,
      };
      const newMine = {
        id: 'cccc3333-0000-4000-8000-000000000003', reminderAt: future,
        reminderScope: 'self', reminderBy: 'u-me', completed: false, deletedAt: null,
      };
      const otherSelf = {
        id: 'dddd4444-0000-4000-8000-000000000004', reminderAt: future,
        reminderScope: 'self', reminderBy: 'u-other', completed: false, deletedAt: null,
      };
      const log = () => window.__reminderTestLog;
      const before = { canceled: log().canceled.length, scheduled: log().scheduled.length };
      m.syncReminders([keep, done, newMine, otherSelf], 'u-me');
      m.syncReminders([keep, done, newMine, otherSelf], 'u-me');
      m.syncReminders([keep, done, newMine, otherSelf], 'u-me');
      return {
        before,
        pendingBeforeTick: log().pendingIds.slice(),
        canceledBeforeTick: log().canceled.length,
        scheduledBeforeTick: log().scheduled.length,
      };
    });
    check('防抖窗口内（连续 3 次调用、计时未推进）不执行对账：pending/canceled/scheduled 均未变化',
      JSON.stringify(syncOut.pendingBeforeTick) === JSON.stringify([idOf(ID_DONE)])
      && syncOut.canceledBeforeTick === syncOut.before.canceled
      && syncOut.scheduledBeforeTick === syncOut.before.scheduled,
      JSON.stringify(syncOut));

    await page.clock.fastForward(299);
    const at299 = await page.evaluate(() => ({
      pending: window.__reminderTestLog.pendingIds.slice(),
      canceled: window.__reminderTestLog.canceled.length,
    }));
    check('299ms 时防抖计时未到：尚未执行对账', JSON.stringify(at299.pending) === JSON.stringify([idOf(ID_DONE)])
      && at299.canceled === 0, JSON.stringify(at299));

    await page.clock.fastForward(1);
    const after = await page.evaluate(() => {
      const log = window.__reminderTestLog;
      return {
        pending: log.pendingIds.slice(),
        canceled: log.canceled.slice(),
        scheduled: log.scheduled.slice(),
      };
    });
    const canceledDone = after.canceled.filter((c) => c.id === idOf(ID_DONE));
    const scheduledNew = after.scheduled.filter((s) => s.todoId === ID_NEW_MINE);
    check('到点后对账执行：完成项被取消（viaSync 记录 + 移出 pendingIds）',
      canceledDone.length === 1 && canceledDone[0].viaSync === true
      && !after.pending.includes(idOf(ID_DONE)), JSON.stringify(after));
    check('新增的本机范围提醒被调度（viaSync 记录 + 进入 pendingIds）',
      scheduledNew.length === 1 && scheduledNew[0].viaSync === true && scheduledNew[0].id === idOf(ID_NEW_MINE)
      && after.pending.includes(idOf(ID_NEW_MINE)), JSON.stringify(after));
    check('both 范围的未来提醒也在 stub 中；非本机 self 范围（reminderBy=他人）不被调度',
      after.pending.includes(idOf(ID_KEEP)) && !after.pending.includes(idOf(ID_OTHER_SELF))
      && !after.scheduled.some((s) => s.todoId === ID_OTHER_SELF),
      JSON.stringify(after));

    // 幂等：同样数据再对账一次，不得重复取消/调度
    const idemOut = await page.evaluate(() => {
      const m = window.__rm;
      const now = Date.now();
      const future = new Date(now + 600000).toISOString();
      const keep = {
        id: 'aaaa1111-0000-4000-8000-000000000001', reminderAt: future,
        reminderScope: 'both', reminderBy: 'u-me', completed: false, deletedAt: null,
      };
      const done = {
        id: 'bbbb2222-0000-4000-8000-000000000002', reminderAt: future,
        reminderScope: 'both', reminderBy: 'u-me', completed: true, deletedAt: null,
      };
      const newMine = {
        id: 'cccc3333-0000-4000-8000-000000000003', reminderAt: future,
        reminderScope: 'self', reminderBy: 'u-me', completed: false, deletedAt: null,
      };
      const otherSelf = {
        id: 'dddd4444-0000-4000-8000-000000000004', reminderAt: future,
        reminderScope: 'self', reminderBy: 'u-other', completed: false, deletedAt: null,
      };
      const before = {
        canceled: window.__reminderTestLog.canceled.length,
        scheduled: window.__reminderTestLog.scheduled.length,
      };
      m.syncReminders([keep, done, newMine, otherSelf], 'u-me');
      return before;
    });
    await page.clock.fastForward(300);
    const idemAfter = await page.evaluate(() => ({
      canceled: window.__reminderTestLog.canceled.length,
      scheduled: window.__reminderTestLog.scheduled.length,
      pending: window.__reminderTestLog.pendingIds.slice(),
    }));
    check('幂等：数据未变时再对账不产生新的取消/调度记录，pending 集合不变',
      idemAfter.canceled === idemOut.canceled && idemAfter.scheduled === idemOut.scheduled
      && JSON.stringify(idemAfter.pending.slice().sort()) === JSON.stringify([idOf(ID_KEEP), idOf(ID_NEW_MINE)].sort()),
      JSON.stringify({ idemOut, idemAfter }));

    // 非数组兜底：syncReminders(null) 视为空列表 → 清除全部本机提醒
    const preClear = idemAfter.pending.length;
    const canceledBeforeNull = idemAfter.canceled;
    await page.evaluate(() => { window.__rm.syncReminders(null, 'u-me'); });
    await page.clock.fastForward(300);
    const afterNull = await page.evaluate(() => ({
      pending: window.__reminderTestLog.pendingIds.slice(),
      canceled: window.__reminderTestLog.canceled.length,
    }));
    check('非数组入参兜底为空列表：对账取消全部 pending 且不抛异常',
      preClear === 2 && afterNull.pending.length === 0 && afterNull.canceled === canceledBeforeNull + 2,
      JSON.stringify({ preClear, afterNull }));
    await context.close();
  }

  /* ───────────── ⑤ cancelAllReminders 立即清空 ───────────── */
  console.log('=== ⑤ cancelAllReminders：绕开防抖立即清空全部 stub 并记 viaSync:false ===');
  {
    const { context, page } = await openPage(browser, guard, pageErrors, { query: '?e2e_reminder=1', pauseClock: true });
    const out = await page.evaluate(async () => {
      const m = await import('/js/reminder.js');
      await m.initReminder();
      const future = new Date(Date.now() + 600000).toISOString();
      await m.scheduleTodoReminder({ id: 'aaaa1111-0000-4000-8000-000000000001', reminderAt: future });
      await m.scheduleTodoReminder({ id: 'bbbb2222-0000-4000-8000-000000000002', reminderAt: future });
      const before = window.__reminderTestLog.pendingIds.slice();
      const canceledBefore = window.__reminderTestLog.canceled.length;
      await m.cancelAllReminders();
      return {
        before,
        after: window.__reminderTestLog.pendingIds.slice(),
        newCanceled: window.__reminderTestLog.canceled.slice(canceledBefore),
      };
    });
    check('cancelAllReminders 立即清空 pendingIds（不依赖定时器推进）', out.before.length === 2 && out.after.length === 0,
      JSON.stringify({ before: out.before, after: out.after }));
    check('cancelAllReminders 为每条被清通知记录 canceled（todoId=null, viaSync=false）',
      out.newCanceled.length === 2 && out.newCanceled.every((c) => c.todoId === null && c.viaSync === false)
      && out.newCanceled.some((c) => c.id === idOf(ID_KEEP)) && out.newCanceled.some((c) => c.id === idOf(ID_DONE)),
      JSON.stringify(out.newCanceled));
    await context.close();
  }

  const cleanErrors = pageErrors.filter((e) => !/favicon/i.test(e));
  check('页面加载/执行零 pageerror', cleanErrors.length === 0, cleanErrors.slice(0, 3).join(' | '));
  if (!guard.assertClean()) {
    failed++;
    failures.push('只读守卫拦截了写请求');
  }
} catch (err) {
  failed++;
  failures.push(`组件测试异常：${err && err.stack ? err.stack : err}`);
  console.error('  FAIL 组件测试异常：', err);
} finally {
  if (browser) await browser.close();
  server.close();
}

console.log(`\n== 到点提醒调度组件测试：${passed} 通过 / ${failed} 失败 ==`);
if (failed > 0) {
  for (const f of failures) console.error(`  ✗ ${f}`);
  process.exit(1);
}
