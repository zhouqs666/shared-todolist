#!/usr/bin/env node
/**
 * 离线写入队列 · 环境分键组件测试（PR 门禁 Node 回归，**不连库、不登录、零网络**）。
 *
 * 背景（夜间 E2E 分层 P1）：
 *   原 scripts/test_env_switch.py 第 4 节在夜间 E2E 登录后动态 import('/js/offline-queue.js')，
 *   验证测试环境入队落在 youai_offline_queue@test、生产键不被污染。这是跨环境数据安全契约
 *   （测试草稿若与生产共用键，切回生产联网重放会写进生产库，铁律一事故形状），
 *   但本质是纯模块 + localStorage 行为，不必等夜间真实登录才验。
 *   这里用本地静态台架按环境分别 import 产品模块（app_env 在模块求值前写入）：
 *     · test 环境：enqueueOffline 只写 @test 键，生产键为 null；removeOfflineOp 只清 @test 键；
 *     · prod 环境：enqueueOffline 只写生产键，@test 键为 null；
 *     · 队列读写容错与 isOfflineError 判定（断网/错误文案）。
 *   真实的「长按头像切换环境 → 角标/重载/生产请求拦截出网」仍留在夜间 E2E。
 *
 * 用法：node scripts/test_offline_queue_env.mjs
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
  '.html': 'text/html; charset=utf-8',
};
const HARNESS_HTML = '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>offline queue harness</title></head><body></body></html>';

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
    if (u.pathname === '/__offline_queue_harness.html') {
      res.writeHead(200, { 'Content-Type': MIME['.html'] });
      res.end(req.method === 'HEAD' ? '' : HARNESS_HTML);
      return;
    }
    if (!u.pathname.startsWith('/js/')) {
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

async function openEnvPage(browser, guard, env, pageErrors) {
  const context = await browser.newContext();
  const page = await context.newPage();
  guard.attach(page);
  page.on('pageerror', (err) => pageErrors.push(String(err)));
  // 外部网络一律阻断：本测试只读取本地静态文件；任何 Supabase 请求都不得出网。
  await page.route('**/*', (route) => {
    const url = route.request().url();
    if (url.startsWith(BASE + '/')) return route.continue();
    return route.abort();
  });
  // 在模块求值前写好环境标记（supabase.js 模块加载时解析 CURRENT_ENV 一次）。
  await page.addInitScript((e) => {
    try { localStorage.setItem('app_env', e); } catch (_) { /* ignore */ }
  }, env);
  await page.goto(`${BASE}/__offline_queue_harness.html`, { waitUntil: 'load' });
  return { context, page };
}

const pageErrors = [];
let browser;
try {
  browser = await chromium.launch();
  const guard = guardReadOnly();

  console.log('=== ① 测试环境：入队只写 youai_offline_queue@test ===');
  {
    const { context, page } = await openEnvPage(browser, guard, 'test', pageErrors);
    const out = await page.evaluate(async () => {
      const q = await import('/js/offline-queue.js');
      const env = (await import('/js/supabase.js')).CURRENT_ENV;
      const empty = q.getOfflineQueue();
      q.enqueueOffline({ localId: 'e2e-envswitch-1', text: 'E2E-测试-环境切换草稿', rarity: 'common', ts: 1 });
      const testRaw = localStorage.getItem('youai_offline_queue@test');
      const prodRaw = localStorage.getItem('youai_offline_queue');
      const afterEnqueue = q.getOfflineQueue();
      q.removeOfflineOp('e2e-envswitch-1');
      const afterRemove = q.getOfflineQueue();
      const testRawAfter = localStorage.getItem('youai_offline_queue@test');
      return { env, empty, testRaw, prodRaw, afterEnqueue, afterRemove, testRawAfter };
    });
    check('app_env=test 时模块解析为测试环境', out.env === 'test', out.env);
    check('测试环境初始队列为空', Array.isArray(out.empty) && out.empty.length === 0, JSON.stringify(out.empty));
    check('测试环境入队落在 @test 键且含条目', typeof out.testRaw === 'string' && out.testRaw.includes('e2e-envswitch-1'), out.testRaw);
    check('测试环境入队不污染生产键', out.prodRaw === null, String(out.prodRaw));
    check('getOfflineQueue 读回同一条目', out.afterEnqueue.length === 1 && out.afterEnqueue[0].localId === 'e2e-envswitch-1',
      JSON.stringify(out.afterEnqueue));
    check('removeOfflineOp 只清 @test 键且队列归零',
      out.afterRemove.length === 0 && out.testRawAfter === '[]', `${JSON.stringify(out.afterRemove)} / ${out.testRawAfter}`);
    await context.close();
  }

  console.log('=== ② 生产环境：入队只写历史生产键 ===');
  {
    const { context, page } = await openEnvPage(browser, guard, 'prod', pageErrors);
    const out = await page.evaluate(async () => {
      const q = await import('/js/offline-queue.js');
      const env = (await import('/js/supabase.js')).CURRENT_ENV;
      q.enqueueOffline({ localId: 'prod-only-1', text: 'E2E-测试-生产环境草稿', rarity: 'common', ts: 2 });
      return {
        env,
        testRaw: localStorage.getItem('youai_offline_queue@test'),
        prodRaw: localStorage.getItem('youai_offline_queue'),
        queue: q.getOfflineQueue(),
      };
    });
    check('app_env=prod 时模块解析为生产环境', out.env === 'prod', out.env);
    check('生产环境入队落在历史生产键且含条目', typeof out.prodRaw === 'string' && out.prodRaw.includes('prod-only-1'), out.prodRaw);
    check('生产环境入队不污染 @test 键', out.testRaw === null, String(out.testRaw));
    check('生产环境 getOfflineQueue 读回条目', out.queue.length === 1 && out.queue[0].localId === 'prod-only-1',
      JSON.stringify(out.queue));
    await context.close();
  }

  console.log('=== ③ 队列容错与离线错误判定 ===');
  {
    const { context, page } = await openEnvPage(browser, guard, 'test', pageErrors);
    const out = await page.evaluate(async () => {
      const q = await import('/js/offline-queue.js');
      localStorage.setItem('youai_offline_queue@test', '{broken');
      const corrupt = q.getOfflineQueue();
      const offlineErr = q.isOfflineError(new Error('Failed to fetch'));
      const netErr = q.isOfflineError({ message: 'NetworkError when attempting to fetch resource.' });
      const otherErr = q.isOfflineError(new Error('permission denied'));
      return { corrupt, offlineErr, netErr, otherErr };
    });
    check('localStorage 损坏时 getOfflineQueue 兜底返回空数组', Array.isArray(out.corrupt) && out.corrupt.length === 0,
      JSON.stringify(out.corrupt));
    check('isOfflineError 识别 Failed to fetch / NetworkError，不误判业务错误',
      out.offlineErr === true && out.netErr === true && out.otherErr === false,
      JSON.stringify(out));
    await context.close();
  }

  console.log('=== ④ 队列语义：入队保序 / 精确移除 / 坏数据与非数组兜底 / 离线判定矩阵 ===');
  {
    const { context, page } = await openEnvPage(browser, guard, 'test', pageErrors);
    const out = await page.evaluate(async () => {
      const q = await import('/js/offline-queue.js');
      // 预置一条生产键存量：测试环境操作不得影响它
      localStorage.setItem('youai_offline_queue', JSON.stringify([
        { localId: 'prod-keep-1', text: 'E2E-测试-生产存量', rarity: 'common', ts: 1 },
      ]));
      localStorage.removeItem('youai_offline_queue@test');
      q.enqueueOffline({ localId: 'op-a', text: 'E2E-测试-甲', rarity: 'common', ts: 2 });
      q.enqueueOffline({ localId: 'op-b', text: 'E2E-测试-乙', rarity: 'rare', ts: 3 });
      q.enqueueOffline({ localId: 'op-c', text: 'E2E-测试-丙', rarity: 'common', ts: 4 });
      const order = q.getOfflineQueue().map((op) => op.localId);
      q.removeOfflineOp('op-b');
      const afterRemove = q.getOfflineQueue().map((op) => op.localId);
      q.removeOfflineOp('not-exist');
      const afterRemoveMissing = q.getOfflineQueue().map((op) => op.localId);
      const prodAfter = JSON.parse(localStorage.getItem('youai_offline_queue') || '[]').map((op) => op.localId);

      // 非数组 JSON 必须兜底为空数组（外部输入坏数据不能让整条队列失效）
      localStorage.setItem('youai_offline_queue@test', JSON.stringify({ localId: 'oops' }));
      const nonArray = q.getOfflineQueue();
      localStorage.setItem('youai_offline_queue@test', JSON.stringify({ localId: 'oops' }));
      q.enqueueOffline({ localId: 'op-new', text: 'E2E-测试-坏数据后追加', rarity: 'common', ts: 5 });
      const afterCorruptEnqueue = q.getOfflineQueue().map((op) => op.localId);

      // isOfflineError 全矩阵：navigator.onLine=false 一票判离线；各浏览器/平台错误文案；业务错误不误判
      const errCases = {
        failedToFetch: q.isOfflineError(new Error('Failed to fetch')),
        networkError: q.isOfflineError(new Error('NetworkError when attempting to fetch resource.')),
        loadFailed: q.isOfflineError(new Error('Load failed')),
        errInternetDisconnected: q.isOfflineError({ message: 'net::ERR_INTERNET_DISCONNECTED' }),
        stringErr: q.isOfflineError('failed to fetch'),
        business: q.isOfflineError(new Error('permission denied')),
        nullErr: q.isOfflineError(null),
      };
      const desc = Object.getOwnPropertyDescriptor(Navigator.prototype, 'onLine');
      Object.defineProperty(navigator, 'onLine', { value: false, configurable: true });
      const offLineOnlineFalse = q.isOfflineError(new Error('some business message'));
      const offLineNoErr = q.isOfflineError(null);
      if (desc) Object.defineProperty(Navigator.prototype, 'onLine', desc);
      return {
        order, afterRemove, afterRemoveMissing, prodAfter,
        nonArray, afterCorruptEnqueue, errCases, offLineOnlineFalse, offLineNoErr,
      };
    });
    check('入队保持 FIFO 顺序（op-a → op-b → op-c）',
      JSON.stringify(out.order) === '["op-a","op-b","op-c"]', JSON.stringify(out.order));
    check('removeOfflineOp 按 localId 精确移除，保留其余条目顺序',
      JSON.stringify(out.afterRemove) === '["op-a","op-c"]', JSON.stringify(out.afterRemove));
    check('removeOfflineOp 对不存在的 localId 是 no-op',
      JSON.stringify(out.afterRemoveMissing) === '["op-a","op-c"]', JSON.stringify(out.afterRemoveMissing));
    check('测试环境移除草稿不触碰生产键存量（跨环境隔离）',
      JSON.stringify(out.prodAfter) === '["prod-keep-1"]', JSON.stringify(out.prodAfter));
    check('localStorage 为非数组 JSON 时 getOfflineQueue 兜底返回 []，随后入队可正常追加',
      Array.isArray(out.nonArray) && out.nonArray.length === 0
      && JSON.stringify(out.afterCorruptEnqueue) === '["op-new"]',
      JSON.stringify({ nonArray: out.nonArray, afterCorruptEnqueue: out.afterCorruptEnqueue }));
    check('isOfflineError 覆盖 Failed to fetch / NetworkError / Load failed / ERR_INTERNET_DISCONNECTED / 字符串错误，且不误判业务错误与 null',
      out.errCases.failedToFetch === true && out.errCases.networkError === true
      && out.errCases.loadFailed === true && out.errCases.errInternetDisconnected === true
      && out.errCases.stringErr === true && out.errCases.business === false && out.errCases.nullErr === false,
      JSON.stringify(out.errCases));
    check('navigator.onLine=false 时任何错误（含 null/业务错误）都判离线（断网优先）',
      out.offLineOnlineFalse === true && out.offLineNoErr === true,
      JSON.stringify({ offLineOnlineFalse: out.offLineOnlineFalse, offLineNoErr: out.offLineNoErr }));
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

console.log(`\n== 离线队列环境分键组件测试：${passed} 通过 / ${failed} 失败 ==`);
if (failed > 0) {
  for (const f of failures) console.error(`  ✗ ${f}`);
  process.exit(1);
}
