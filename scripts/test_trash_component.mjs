#!/usr/bin/env node
/**
 * 回收站组件测试（夜间 E2E 分层 P1 后续轮，PR 门禁 Node 回归，**不连库、不登录、零网络**）。
 *
 * 背景：
 *   test_trash.py 除真实 DB 的软删/恢复/彻底删除旅程外，还顺带覆盖了回收站弹层的
 *   全部 UI 契约（空态/加载失败/元信息/恢复与失败回滚/彻底删除两段式确认 3s 自动解除/
 *   关闭 250ms 摘除）。这些是 public/js/trash.js 自身的确定性行为，不必等夜间真实登录
 *   才验证，也不该在 PR 阶段没有护栏。这里在本地静态台架加载**产品自己的** trash.js +
 *   toast.js + utils.js + style.css，用依赖注入的 fake 数据源驱动：
 *     · 打开：dialog 语义 / 标题 / 底部提示 / 关闭按钮无障碍名 / 加载中文案
 *     · 列表：空态、加载失败态、条目文本 / 创建者 + 相对删除时间元信息 / 两个操作按钮
 *     · 恢复：成功回调、items 移除（180ms）、toast「已恢复」；失败回滚（按钮恢复可点 +
 *       urgent toast「恢复失败，请重试」+ onRestored 不触发）
 *     · 彻底删除：首点只进入「确认删除？」不调用 forceDelete；3 秒后自动解除；
 *       二段确认才调用 forceDelete；成功 toast「已彻底删除」+ 行移除；失败回滚文案/可点
 *     · 关闭：关闭按钮与遮罩点击、250ms 后节点摘除
 *   真实 E2E 仍保留完整旅程：UI 删除 → 回收站可见 → 恢复回主列表 → 真库彻底删除。
 *
 * 用法：node scripts/test_trash_component.mjs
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
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
};
const HARNESS_HTML = `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><title>trash component harness</title>
<link rel="stylesheet" href="/css/style.css">
<style>body { margin: 0; background: #fdfbf9; }</style>
</head><body><main id="app"></main></body></html>`;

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
    if (u.pathname === '/__trash_harness.html') {
      res.writeHead(200, { 'Content-Type': MIME['.html'] });
      res.end(req.method === 'HEAD' ? '' : HARNESS_HTML);
      return;
    }
    if (!u.pathname.startsWith('/css/') && !u.pathname.startsWith('/js/')) {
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
async function openHarness(browser, guard, pageErrors) {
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
  await page.goto(`${BASE}/__trash_harness.html`, { waitUntil: 'load' });
  await page.evaluate(async () => {
    const m = await import('/js/trash.js');
    window.__trash = m;
  });
  return { context, page };
}

const items = [
  { id: 't-1', text: '买低脂牛奶', createdBy: 'u-a', deletedAt: '2026-12-28T09:59:30Z' },
  { id: 't-2', text: '浇花', createdBy: 'u-b', deletedAt: new Date(FAKE_NOW.getTime() - 3 * 3600 * 1000).toISOString() },
];
const names = { 'u-a': { name: '阿青' }, 'u-b': { name: '小满' } };

const pageErrors = [];
let browser;
try {
  browser = await chromium.launch();
  const guard = guardReadOnly();

  /* ───────────── ① 空态 + 弹层结构 ───────────── */
  console.log('=== ① 打开回收站：dialog 结构 / 标题 / 关闭按钮 / 空态 ===');
  {
    const { context, page } = await openHarness(browser, guard, pageErrors);
    await page.evaluate(() => {
      const calls = { list: 0 };
      window.__calls = calls;
      window.__trash.initTrash({
        listDeleted: async () => { calls.list++; return []; },
        restoreTodo: async () => { throw new Error('不应调用'); },
        forceDeleteTodo: async () => { throw new Error('不应调用'); },
        displayOf: (id) => ({ name: id }),
      });
      window.__trash.openTrash();
    });
    await page.waitForSelector('.trash-sheet__empty', { timeout: 3000 });
    const meta = await page.evaluate(() => {
      const ov = document.querySelector('.action-sheet__overlay');
      return {
        role: ov && ov.getAttribute('role'),
        aria: ov && ov.getAttribute('aria-label'),
        title: document.querySelector('.trash-sheet__title')?.textContent,
        closeAria: document.querySelector('.trash-sheet__close')?.getAttribute('aria-label'),
        footer: document.querySelector('.trash-sheet__footer')?.textContent,
        empty: document.querySelector('.trash-sheet__empty')?.textContent,
        loadingGone: !document.querySelector('.trash-sheet__loading'),
      };
    });
    check('弹层具备 dialog 语义（role=dialog / aria-label=回收站）', meta.role === 'dialog' && meta.aria === '回收站', JSON.stringify(meta));
    check('标题与底部提示文案正确，关闭按钮有 aria-label=关闭', meta.title === '回收站' && meta.closeAria === '关闭'
      && meta.footer === '删除的待办会在这里保留，可随时恢复', JSON.stringify(meta));
    check('空列表渲染「回收站是空的」且加载态已移除', meta.empty === '回收站是空的' && meta.loadingGone, JSON.stringify(meta));
    await context.close();
  }

  /* ───────────── ② 加载失败 ───────────── */
  console.log('=== ② 加载失败降级提示 ===');
  {
    const { context, page } = await openHarness(browser, guard, pageErrors);
    await page.evaluate(() => {
      window.__trash.initTrash({
        listDeleted: async () => { throw new Error('boom'); },
        restoreTodo: async () => { throw new Error('不应调用'); },
        forceDeleteTodo: async () => { throw new Error('不应调用'); },
      });
      window.__trash.openTrash();
    });
    await page.waitForSelector('.trash-sheet__empty', { timeout: 3000 });
    const text = await page.evaluate(() => document.querySelector('.trash-sheet__empty')?.textContent);
    check('listDeleted 失败时显示「加载失败，请重试」', text === '加载失败，请重试', String(text));
    await context.close();
  }

  /* ───────────── ③ 列表渲染 + 元信息 ───────────── */
  console.log('=== ③ 列表条目：文本 / 创建者 + 删除时间元信息 / 操作按钮 ===');
  {
    const { context, page } = await openHarness(browser, guard, pageErrors);
    await page.evaluate(({ items, names }) => {
      window.__trash.initTrash({
        listDeleted: async () => items,
        restoreTodo: async () => { throw new Error('不应调用'); },
        forceDeleteTodo: async () => { throw new Error('不应调用'); },
        displayOf: (id) => names[id] || { name: '?' },
      });
      window.__trash.openTrash();
    }, { items, names });
    await page.waitForSelector('.trash-item', { timeout: 3000 });
    const rows = await page.evaluate(() => [...document.querySelectorAll('.trash-item')].map((el) => ({
      text: el.querySelector('.trash-item__text')?.textContent,
      meta: el.querySelector('.trash-item__meta')?.textContent,
      restore: el.querySelector('.trash-item__btn--restore')?.textContent,
      purge: el.querySelector('.trash-item__btn--purge')?.textContent,
    })));
    check('渲染两条待办（文本顺序与数据一致）',
      rows.length === 2 && rows[0].text === '买低脂牛奶' && rows[1].text === '浇花', JSON.stringify(rows));
    check('元信息 = 创建者 · 相对删除时间前缀（刚刚/3小时前）+ 删除',
      rows[0].meta === '阿青 · 刚刚删除' && rows[1].meta === '小满 · 3小时前删除',
      JSON.stringify(rows.map((r) => r.meta)));
    check('每条都带「恢复」与「彻底删除」按钮',
      rows.every((r) => r.restore === '恢复' && r.purge === '彻底删除'), JSON.stringify(rows));
    await context.close();
  }

  /* ───────────── ④ 恢复成功 / 失败回滚 ───────────── */
  console.log('=== ④ 恢复：成功回调 + 行移除；失败回滚 ===');
  {
    const { context, page } = await openHarness(browser, guard, pageErrors);
    await page.evaluate(({ items, names }) => {
      const calls = { restore: [], restored: [] };
      window.__calls = calls;
      window.__trash.initTrash({
        listDeleted: async () => items,
        restoreTodo: async (id) => { calls.restore.push(id); return { id, text: '买低脂牛奶' }; },
        forceDeleteTodo: async () => { throw new Error('不应调用'); },
        displayOf: (id) => names[id] || { name: '?' },
        onRestored: (todo) => calls.restored.push(todo.id),
      });
      window.__trash.openTrash();
    }, { items, names });
    await page.waitForSelector('.trash-item', { timeout: 3000 });
    await page.locator('.trash-item', { hasText: '买低脂牛奶' }).locator('.trash-item__btn--restore').click();
    await page.waitForFunction(() => document.querySelector('.trash-item__text')?.textContent === '浇花', null, { timeout: 3000 });
    const after = await page.evaluate(() => ({
      restore: window.__calls.restore,
      restored: window.__calls.restored,
      toast: document.getElementById('toast')?.textContent || '',
      rows: [...document.querySelectorAll('.trash-item__text')].map((n) => n.textContent),
    }));
    check('恢复成功：按 id 调用 restoreTodo、onRestored 收到恢复后的待办',
      JSON.stringify(after.restore) === '["t-1"]' && JSON.stringify(after.restored) === '["t-1"]', JSON.stringify(after));
    check('恢复成功：弹出「已恢复」提示且该行从列表移除', after.toast.includes('已恢复')
      && JSON.stringify(after.rows) === '["浇花"]', JSON.stringify(after));
    await context.close();
  }
  {
    const { context, page } = await openHarness(browser, guard, pageErrors);
    await page.evaluate(({ items, names }) => {
      const calls = { restored: [] };
      window.__calls = calls;
      window.__trash.initTrash({
        listDeleted: async () => items,
        restoreTodo: async () => { throw new Error('restore boom'); },
        forceDeleteTodo: async () => { throw new Error('不应调用'); },
        displayOf: (id) => names[id] || { name: '?' },
        onRestored: (todo) => calls.restored.push(todo.id),
      });
      window.__trash.openTrash();
    }, { items, names });
    await page.waitForSelector('.trash-item', { timeout: 3000 });
    await page.locator('.trash-item__btn--restore').first().click();
    await page.waitForFunction(() => (document.getElementById('toast')?.textContent || '').includes('恢复失败'), null, { timeout: 3000 });
    const after = await page.evaluate(() => ({
      restored: window.__calls.restored,
      toast: document.getElementById('toast')?.textContent || '',
      toastClass: document.getElementById('toast')?.className || '',
      btnDisabled: document.querySelector('.trash-item__btn--restore')?.disabled,
      rows: document.querySelectorAll('.trash-item').length,
    }));
    check('恢复失败：urgent toast「恢复失败，请重试」、按钮恢复可点、行保留、不触发 onRestored',
      after.toast.includes('恢复失败，请重试') && after.toastClass.includes('toast--show')
      && after.btnDisabled === false && after.rows === 2 && after.restored.length === 0,
      JSON.stringify(after));
    await context.close();
  }

  /* ───────────── ⑤ 彻底删除两段式确认 + 3s 自动解除 + 成功/失败 ───────────── */
  console.log('=== ⑤ 彻底删除：两段式确认 / 3s 自动解除 / 成功与失败回滚 ===');
  {
    const { context, page } = await openHarness(browser, guard, pageErrors);
    await page.evaluate(({ items, names }) => {
      const calls = { force: [] };
      window.__calls = calls;
      window.__trash.initTrash({
        listDeleted: async () => items,
        restoreTodo: async () => { throw new Error('不应调用'); },
        forceDeleteTodo: async (id) => { calls.force.push(id); },
        displayOf: (id) => names[id] || { name: '?' },
      });
      window.__trash.openTrash();
    }, { items, names });
    await page.waitForSelector('.trash-item', { timeout: 3000 });
    const purge = page.locator('.trash-item', { hasText: '买低脂牛奶' }).locator('.trash-item__btn--purge');
    await purge.click();
    let state = await page.evaluate(() => {
      const b = document.querySelector('.trash-item__btn--purge');
      return { text: b?.textContent, armed: b?.classList.contains('trash-item__btn--armed'), force: window.__calls.force };
    });
    check('第一次点击进入「确认删除？」待确认态，且不调用 forceDeleteTodo',
      state.text === '确认删除？' && state.armed === true && state.force.length === 0, JSON.stringify(state));
    await page.clock.fastForward(3000);
    state = await page.evaluate(() => {
      const b = document.querySelector('.trash-item__btn--purge');
      return { text: b?.textContent, armed: b?.classList.contains('trash-item__btn--armed'), force: window.__calls.force };
    });
    check('3 秒内未二次确认自动解除（文案复原、armed class 移除）',
      state.text === '彻底删除' && state.armed === false && state.force.length === 0, JSON.stringify(state));

    await purge.click();
    await page.clock.fastForward(1000); // 1 秒后仍在确认窗口内
    await page.locator('.trash-item', { hasText: '买低脂牛奶' }).locator('.trash-item__btn--armed').click();
    await page.waitForFunction(() => document.querySelectorAll('.trash-item').length === 1, null, { timeout: 3000 });
    await page.clock.fastForward(200);
    const success = await page.evaluate(() => ({
      force: window.__calls.force,
      toast: document.getElementById('toast')?.textContent || '',
      rows: [...document.querySelectorAll('.trash-item__text')].map((n) => n.textContent),
    }));
    check('二次确认在 3s 窗口内：调用 forceDeleteTodo 一次并弹出「已彻底删除」',
      JSON.stringify(success.force) === '["t-1"]' && success.toast.includes('已彻底删除'), JSON.stringify(success));
    check('彻底删除成功后该行从列表移除（仅剩另一条）',
      JSON.stringify(success.rows) === '["浇花"]', JSON.stringify(success));
    await context.close();
  }
  {
    const { context, page } = await openHarness(browser, guard, pageErrors);
    await page.evaluate(({ items, names }) => {
      window.__trash.initTrash({
        listDeleted: async () => items,
        restoreTodo: async () => { throw new Error('不应调用'); },
        forceDeleteTodo: async () => { throw new Error('purge boom'); },
        displayOf: (id) => names[id] || { name: '?' },
      });
      window.__trash.openTrash();
    }, { items, names });
    await page.waitForSelector('.trash-item', { timeout: 3000 });
    const purge = page.locator('.trash-item__btn--purge').first();
    await purge.click();
    await page.locator('.trash-item__btn--armed').first().click();
    await page.waitForFunction(() => (document.getElementById('toast')?.textContent || '').includes('删除失败'), null, { timeout: 3000 });
    const after = await page.evaluate(() => {
      const b = document.querySelector('.trash-item__btn--purge');
      return {
        toast: document.getElementById('toast')?.textContent || '',
        text: b?.textContent,
        disabled: b?.disabled,
        armed: b?.classList.contains('trash-item__btn--armed'),
        rows: document.querySelectorAll('.trash-item').length,
      };
    });
    check('彻底删除失败：urgent toast「删除失败，请重试」、按钮恢复「彻底删除」可点、行保留',
      after.toast.includes('删除失败，请重试') && after.text === '彻底删除'
      && after.disabled === false && after.armed === false && after.rows === 2,
      JSON.stringify(after));
    await context.close();
  }

  /* ───────────── ⑥ 关闭：按钮 / 遮罩 / 250ms 摘除 ───────────── */
  console.log('=== ⑥ 关闭回收站：关闭按钮与遮罩点击、250ms 后移除节点 ===');
  {
    const { context, page } = await openHarness(browser, guard, pageErrors);
    await page.evaluate(({ items, names }) => {
      window.__trash.initTrash({
        listDeleted: async () => items,
        restoreTodo: async () => { throw new Error('不应调用'); },
        forceDeleteTodo: async () => { throw new Error('不应调用'); },
        displayOf: (id) => names[id] || { name: '?' },
      });
      window.__trash.openTrash();
    }, { items, names });
    await page.waitForSelector('.trash-item', { timeout: 3000 });
    await page.locator('.trash-sheet__close').click();
    const closing = await page.evaluate(() => ({
      stillThere: !!document.querySelector('.action-sheet__overlay'),
      showClass: document.querySelector('.action-sheet__overlay')?.classList.contains('action-sheet__overlay--show'),
    }));
    await page.clock.fastForward(250);
    const closed = await page.evaluate(() => !document.querySelector('.action-sheet__overlay'));
    check('点关闭按钮：立即移除 --show 态，250ms 后节点从 DOM 摘除',
      closing.stillThere === true && closing.showClass === false && closed === true,
      JSON.stringify({ closing, closed }));

    await page.evaluate(({ items, names }) => {
      window.__trash.initTrash({
        listDeleted: async () => items,
        restoreTodo: async () => { throw new Error('不应调用'); },
        forceDeleteTodo: async () => { throw new Error('不应调用'); },
        displayOf: (id) => names[id] || { name: '?' },
      });
      window.__trash.openTrash();
    }, { items, names });
    await page.waitForSelector('.trash-item', { timeout: 3000 });
    await page.locator('.action-sheet__overlay').click({ position: { x: 5, y: 5 } });
    await page.clock.fastForward(250);
    const backdropClosed = await page.evaluate(() => !document.querySelector('.action-sheet__overlay'));
    check('点遮罩空白处同样关闭并摘除', backdropClosed === true);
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

console.log(`\n== 回收站组件测试：${passed} 通过 / ${failed} 失败 ==`);
if (failed > 0) {
  for (const f of failures) console.error(`  ✗ ${f}`);
  process.exit(1);
}
