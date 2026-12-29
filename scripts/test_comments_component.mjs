#!/usr/bin/env node
/**
 * 待办留言板组件测试（夜间 E2E 分层 P1 后续轮，PR 门禁 Node 回归，**不连库、不登录、零网络**）。
 *
 * 背景：
 *   test_todo_comments.py 保留双人真库 + Realtime 双向同步旅程；而留言板自身的 DOM 契约
 *   （卡片零侵入徽标 / 未读圆点与 aria-label / 打开弹层结构 / 行渲染与操作按钮 /
 *   回复前缀含被软删父留言昵称 / 编辑态 / 两段式删除 3s 自动解除 / 爱心渲染 / 关闭摘除）
 *   都是 public/js/comments.js + comment-logic.js 的确定性行为，不应只靠夜间登录才拦得住。
 *   这里在本地静态台架加载**产品自己的** comments.js（及其真实依赖链），通过导出的
 *   Realtime 回调 onCommentAdded / onCommentUpdated / onCommentLikeAdded 注入缓存数据
 *   （不触发任何 DB 写请求），配合产品真实 style.css 驱动断言：
 *     · 零侵入：0 条无徽标；软删后徽标消失
 *     · 徽标：条数 / 未读 class（自己的永不算未读）/ aria-label / title
 *     · 弹层：标题 + 待办副标题 + 关闭无障碍名 / 空态 / 正序平铺 / 自己三条操作与他人无编辑删除 /
 *       回复前缀「回复 @昵称：」/ 已编辑标记 / 爱心计数与 mine 态
 *     · 未读分隔线与已读水位：打开即标已读（localStorage 推进 + 徽标圆点消失）
 *     · 回复/编辑输入条模式与取消；两段式删除按钮 3s 自动解除（首点不触发删除）
 *     · 关闭：关闭按钮 / ESC / 280ms 后节点摘除 / body 滚动锁恢复
 *   真实 E2E 仍保留：真库落库/冷启动持久化/播种语义/双端 Realtime 未读流转/软删同步/菜单条数。
 *
 * 用法：node scripts/test_comments_component.mjs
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
<html lang="zh-CN"><head><meta charset="utf-8"><title>comments component harness</title>
<link rel="stylesheet" href="/css/style.css">
<style>body { margin: 0; background: #fdfbf9; }</style>
</head><body>
<ul id="todoList">
  <li class="todo" data-id="t-1"><div class="todo__headline"><span>买低脂牛奶</span></div></li>
  <li class="todo" data-id="t-2"><div class="todo__headline"><span>没有留言的待办</span></div></li>
</ul>
</body></html>`;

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
    if (u.pathname === '/__comments_harness.html') {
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

async function openHarness(browser, guard, pageErrors, { seen } = {}) {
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
  if (seen) {
    await page.addInitScript((s) => {
      try { localStorage.setItem('youai_comment_seen', JSON.stringify(s)); } catch (_) { /* ignore */ }
    }, seen);
  }
  await page.goto(`${BASE}/__comments_harness.html`, { waitUntil: 'load' });
  const info = await page.evaluate(async () => {
    const m = await import('/js/comments.js');
    window.__cm = m;
    const names = { 'u-me': { name: '阿青', avatar: null }, 'u-other': { name: '小满', avatar: null } };
    await m.initComments({
      currentUser: { id: 'u-me' },
      getTodos: () => ([
        { id: 't-1', text: '买低脂牛奶' },
        { id: 't-2', text: '没有留言的待办' },
      ]),
      displayOf: (id) => names[id] || { name: '?', avatar: null },
    });
    return { title: document.title };
  });
  return { context, page, info };
}

const C1 = {
  id: 'c-1', todoId: 't-1', authorId: 'u-me', parentId: null,
  content: '第一条：记得买低脂的', editedAt: null, deletedAt: null,
  createdAt: '2026-12-28T09:00:00.000Z',
};
const C2 = {
  id: 'c-2', todoId: 't-1', authorId: 'u-other', parentId: null,
  content: '收到啦', editedAt: null, deletedAt: null,
  createdAt: '2026-12-28T09:05:00.000Z',
};

const pageErrors = [];
let browser;
try {
  browser = await chromium.launch();
  const guard = guardReadOnly();

  /* ───────────── ① 零侵入徽标 + 未读态 ───────────── */
  console.log('=== ① 卡片徽标：零侵入 / 条数 / 未读圆点与无障碍名 ===');
  {
    const { context, page } = await openHarness(browser, guard, pageErrors, {
      seen: { 't-1': '2026-12-28T09:01:00.000Z' },
    });
    const out = await page.evaluate(({ C1, C2 }) => {
      const m = window.__cm;
      const li = document.querySelector('.todo[data-id="t-1"]');
      const todo = { id: 't-1' };
      const snap = () => {
        const b = li.querySelector('.todo__comment-badge');
        if (!b) return { exists: false };
        return {
          exists: true,
          count: b.querySelector('.todo__comment-badge-count')?.textContent || '',
          unread: b.classList.contains('todo__comment-badge--unread'),
          aria: b.getAttribute('aria-label') || '',
          title: b.title || '',
          hasSvg: !!b.querySelector('svg'),
        };
      };
      m.renderCommentBadge(li, todo);
      const zero = snap();
      m.onCommentAdded(C1); // 自己的留言
      const own = snap();
      const getCountOwn = m.getCommentCount('t-1');
      m.onCommentAdded(C2); // 对方 09:05 晚于水位 09:01 → 未读
      const withOther = snap();
      return { zero, own, getCountOwn, withOther };
    }, { C1, C2 });
    check('零侵入：0 条留言时卡片不渲染徽标', out.zero.exists === false, JSON.stringify(out.zero));
    check('只有自己留言：徽标 1 条、无未读态、aria-label/title「留言 1 条」、含气泡图标',
      out.own.exists && out.own.count === '1' && out.own.unread === false
      && out.own.aria === '留言 1 条' && out.own.title === '留言 1 条' && out.own.hasSvg,
      JSON.stringify(out.own));
    check('getCommentCount 与徽标同口径（1 条）', out.getCountOwn === 1, String(out.getCountOwn));
    check('对方新留言晚于已读水位：条数 2、出现未读类、aria-label 标「有未读」',
      out.withOther.count === '2' && out.withOther.unread === true
      && out.withOther.aria === '留言 2 条，有未读' && out.withOther.title === '留言 2 条',
      JSON.stringify(out.withOther));
    await context.close();
  }

  /* ───────────── ② 弹层结构 / 行渲染 / 未读分隔线 / 已读水位 / 回复前缀 / 爱心 ───────────── */
  console.log('=== ② 留言板弹层：标题/空态/正序平铺/操作按钮/回复前缀/已编辑/爱心/未读定位 ===');
  {
    const { context, page } = await openHarness(browser, guard, pageErrors, {
      seen: { 't-1': '2026-12-28T09:01:00.000Z' },
    });
    // 先打开无留言待办 → 空态
    const empty = await page.evaluate(() => {
      window.__cm.openCommentSheet('t-2');
      const s = document.querySelector('.comment-sheet');
      const res = {
        title: s?.querySelector('.comment-sheet__title')?.textContent,
        subtitle: s?.querySelector('.comment-sheet__subtitle')?.textContent,
        closeAria: s?.querySelector('.comment-sheet__close')?.getAttribute('aria-label'),
        empty: s?.querySelector('.comment-sheet__empty')?.textContent,
        overflow: document.body.style.overflow,
      };
      window.__cm.closeCommentSheet();
      return res;
    });
    check('无留言待办：弹层标题「留言」+ 副标题待办文案 + 关闭无障碍名 + 空态文案，打开时锁 body 滚动',
      empty.title === '留言' && empty.subtitle === '没有留言的待办'
      && empty.closeAria === '关闭留言板' && empty.empty === '还没有留言，说点什么吧'
      && empty.overflow === 'hidden',
      JSON.stringify(empty));
    // 等旧弹层 280ms 退场摘除，避免下面 querySelector('.comment-sheet') 读到旧节点
    await page.clock.fastForward(300);

    // 注入：C1 我 / C2 对方（未读）/ 软删父留言 C-DEL + 回复 C-REPLY / 已编辑 C-EDIT
    const thread = await page.evaluate(({ C1, C2 }) => {
      const m = window.__cm;
      const del = {
        id: 'c-del', todoId: 't-1', authorId: 'u-other', parentId: null,
        content: '被删的原话', editedAt: null, deletedAt: '2026-12-28T09:02:00.000Z',
        createdAt: '2026-12-28T08:50:00.000Z',
      };
      const reply = {
        id: 'c-reply', todoId: 't-1', authorId: 'u-me', parentId: 'c-del',
        content: '回复被删的那条', editedAt: null, deletedAt: null,
        createdAt: '2026-12-28T08:55:00.000Z',
      };
      const edited = {
        id: 'c-edit', todoId: 't-1', authorId: 'u-me', parentId: null,
        content: '第一条：记得买低脂的（改）', editedAt: '2026-12-28T09:00:30.000Z', deletedAt: null,
        createdAt: '2026-12-28T09:00:00.000Z',
      };
      m.onCommentAdded(del);
      m.onCommentAdded(reply);
      m.onCommentAdded(edited);
      m.onCommentAdded(C2);
      m.onCommentLikeAdded({ id: 'l-1', commentId: 'c-2', userId: 'u-other', createdAt: '2026-12-28T09:06:00.000Z' });
      m.onCommentLikeAdded({ id: 'l-2', commentId: 'c-2', userId: 'u-me', createdAt: '2026-12-28T09:06:01.000Z' });
      const badgeBeforeOpen = (() => {
        const b = document.querySelector('.todo[data-id="t-1"] .todo__comment-badge');
        return b ? b.classList.contains('todo__comment-badge--unread') : null;
      })();
      m.openCommentSheet('t-1');
      const s = document.querySelector('.comment-sheet');
      const rows = [...s.querySelectorAll('.comment-row')].map((r) => ({
        id: r.dataset.id,
        mine: r.classList.contains('comment-row--mine'),
        name: r.querySelector('.comment-row__name')?.textContent,
        content: r.querySelector('.comment-row__content')?.textContent,
        hasReplyPrefix: !!r.querySelector('.comment-row__reply'),
        edited: !!r.querySelector('.comment-row__edited'),
        actions: [...r.querySelectorAll('.comment-row__action')].map((b) => b.textContent.trim()),
        likeCount: r.querySelector('.comment-row__like-count')?.textContent || '',
        likeMine: !!r.querySelector('.comment-row__like--mine'),
        likeAria: r.querySelector('.comment-row__like')?.getAttribute('aria-label'),
      }));
      const divider = s.querySelector('.comment-sheet__divider');
      const dividerText = divider?.textContent || '';
      // 分隔线位于第一条未读（C2）之前：读取兄弟顺序
      const nodes = [...s.querySelectorAll('.comment-sheet__thread > *')];
      const order = nodes.map((n) => (n.classList.contains('comment-sheet__divider') ? 'DIVIDER' : n.dataset.id));
      const badgeAfterOpen = (() => {
        const b = document.querySelector('.todo[data-id="t-1"] .todo__comment-badge');
        return { count: b?.querySelector('.todo__comment-badge-count')?.textContent, unread: b?.classList.contains('todo__comment-badge--unread') };
      })();
      const seenRaw = localStorage.getItem('youai_comment_seen');
      return { badgeBeforeOpen, rows, dividerText, order, badgeAfterOpen, seenRaw };
    }, { C1, C2 });
    check('打开前卡片有未读圆点', thread.badgeBeforeOpen === true, String(thread.badgeBeforeOpen));
    const byId = Object.fromEntries(thread.rows.map((r) => [r.id, r]));
    check('软删留言不渲染（被删父留言不出现在列表）',
      !thread.rows.some((r) => r.id === 'c-del'), JSON.stringify(thread.rows.map((r) => r.id)));
    check('留言按时间正序平铺（c-reply → c-edit → c-2）',
      JSON.stringify(thread.rows.map((r) => r.id)) === JSON.stringify(['c-reply', 'c-edit', 'c-2']),
      JSON.stringify(thread.rows.map((r) => r.id)));
    check('回复前缀解析被软删父留言昵称：「回复 @小满：回复被删的那条」',
      byId['c-reply'].hasReplyPrefix && byId['c-reply'].content === '回复 @小满：回复被删的那条',
      JSON.stringify(byId['c-reply']));
    check('自己的留言标记 mine、含「回复 / 编辑 / 删除」三个操作；他人留言无编辑删除',
      byId['c-edit'].mine === true && byId['c-edit'].actions.includes('回复')
      && byId['c-edit'].actions.includes('编辑') && byId['c-edit'].actions.includes('删除')
      && byId['c-2'].mine === false && !byId['c-2'].actions.includes('编辑')
      && !byId['c-2'].actions.includes('删除'), JSON.stringify(thread.rows));
    check('已编辑留言带「已编辑」标记', byId['c-edit'].edited === true && byId['c-reply'].edited === false,
      JSON.stringify(byId['c-edit']));
    check('爱心渲染：他人 2 个爱心显示计数 2、我贴过 → mine 态 + aria「取消爱心」',
      byId['c-2'].likeCount === '2' && byId['c-2'].likeMine === true && byId['c-2'].likeAria === '取消爱心',
      JSON.stringify(byId['c-2']));
    check('未读分隔线位于第一条未读（c-2）之前，内容「以下为新留言」',
      thread.dividerText === '以下为新留言'
      && JSON.stringify(thread.order) === JSON.stringify(['c-reply', 'c-edit', 'DIVIDER', 'c-2']),
      JSON.stringify({ dividerText: thread.dividerText, order: thread.order }));
    check('打开即标已读：卡片未读圆点消失、条数保持 3、localStorage 水位推进到最新留言时间',
      thread.badgeAfterOpen.unread === false && thread.badgeAfterOpen.count === '3'
      && (thread.seenRaw || '').includes('2026-12-28T09:05:00.000Z'),
      JSON.stringify({ badge: thread.badgeAfterOpen, seenRaw: thread.seenRaw }));

    /* ───────────── ③ 输入条模式：回复态 / 编辑态 / 取消 ───────────── */
    console.log('=== ③ 输入条模式：回复 / 编辑 / 取消复位 + 两段式删除 3s 自动解除 ===');
    const compose = await page.evaluate(() => {
      const s = document.querySelector('.comment-sheet');
      const row = (id) => s.querySelector(`.comment-row[data-id="${id}"]`);
      const snap = () => ({
        hintHidden: s.querySelector('.comment-sheet__hint').hidden,
        hint: s.querySelector('.comment-sheet__hint-text').textContent,
        send: s.querySelector('.comment-sheet__send').textContent,
        placeholder: s.querySelector('.comment-sheet__input').placeholder,
        value: s.querySelector('.comment-sheet__input').value,
        counter: s.querySelector('.comment-sheet__counter').textContent,
        sendDisabled: s.querySelector('.comment-sheet__send').disabled,
      });
      // 回复他人（c-2，作者小满）
      [...row('c-2').querySelectorAll('.comment-row__action')].find((b) => b.textContent.trim() === '回复').click();
      const replyState = snap();
      // 编辑自己的 c-edit
      [...row('c-edit').querySelectorAll('.comment-row__action')].find((b) => b.textContent.trim() === '编辑').click();
      const editState = snap();
      // 取消回复/编辑模式
      const hintCancel = s.querySelector('.comment-sheet__hint-cancel');
      hintCancel.click();
      const resetState = snap();
      // 两段式删除：第一下只进入待确认态
      const delBtn = [...row('c-edit').querySelectorAll('.comment-row__action')].find((b) => b.textContent.trim() === '删除');
      delBtn.click();
      const armed = {
        text: delBtn.textContent,
        armed: delBtn.classList.contains('armed'),
        rowsStill: s.querySelectorAll('.comment-row').length,
      };
      return { replyState, editState, resetState, armed, delBtnId: 'c-edit' };
    });
    check('点「回复」：提示条显示「回复 小满」、占位符「回复 小满…」、发送按钮文案「发送」',
      compose.replyState.hintHidden === false && compose.replyState.hint === '回复 小满'
      && compose.replyState.placeholder === '回复 小满…' && compose.replyState.send === '发送',
      JSON.stringify(compose.replyState));
    check('点「编辑」：提示条「编辑留言」、按钮「保存」、输入框预填原文案且计数 N/100',
      compose.editState.hintHidden === false && compose.editState.hint === '编辑留言'
      && compose.editState.send === '保存' && compose.editState.value === '第一条：记得买低脂的（改）'
      && compose.editState.counter === '13/100' && compose.editState.sendDisabled === false,
      JSON.stringify(compose.editState));
    check('关闭提示条取消模式：隐藏提示条、发送按钮文案复位「发送」并重抽占位符（输入内容保留待继续编辑）',
      compose.resetState.hintHidden === true && compose.resetState.send === '发送'
      && compose.resetState.placeholder !== '修改这句话…' && compose.resetState.placeholder !== '回复 小满…'
      && compose.resetState.value === '第一条：记得买低脂的（改）' && compose.resetState.sendDisabled === false,
      JSON.stringify(compose.resetState));
    check('删除两段式：第一次点击只变「再点一次确认」+ armed，不直接删除',
      compose.armed.text === '再点一次确认' && compose.armed.armed === true && compose.armed.rowsStill === 3,
      JSON.stringify(compose.armed));

    // 3 秒自动解除
    await page.clock.fastForward(3000);
    const afterArmExpire = await page.evaluate(() => {
      const s = document.querySelector('.comment-sheet');
      const delBtn = [...s.querySelectorAll('.comment-row[data-id="c-edit"] .comment-row__action')]
        .find((b) => b.textContent.trim() === '删除' || b.textContent.trim() === '再点一次确认');
      return { text: delBtn?.textContent, armed: delBtn?.classList.contains('armed') };
    });
    check('两段式确认 3 秒后自动解除（文案复原、armed 移除），留言仍保留',
      afterArmExpire.text === '删除' && afterArmExpire.armed === false, JSON.stringify(afterArmExpire));

    /* ───────────── ④ 关闭：按钮 / 280ms 摘除 / ESC ───────────── */
    console.log('=== ④ 关闭留言板：关闭按钮 + 280ms 摘除 / ESC 关闭 / 滚动锁恢复 ===');
    const closeOut = await page.evaluate(() => {
      const s = document.querySelector('.comment-sheet');
      s.querySelector('.comment-sheet__close').click();
      return {
        overflow: document.body.style.overflow,
        overlayShow: document.querySelector('.comment-sheet__overlay')?.classList.contains('comment-sheet__overlay--show'),
        stillThere: !!document.querySelector('.comment-sheet__overlay'),
      };
    });
    await page.clock.fastForward(280);
    const removed = await page.evaluate(() => !document.querySelector('.comment-sheet__overlay'));
    check('点关闭：body 滚动锁恢复、立即去掉显示态、280ms 后节点摘除',
      closeOut.overflow === '' && closeOut.overlayShow === false && closeOut.stillThere === true && removed === true,
      JSON.stringify({ closeOut, removed }));

    // ESC 关闭
    await page.evaluate(() => { window.__cm.openCommentSheet('t-1'); });
    await page.keyboard.press('Escape');
    const escRemoved = await page.evaluate(() => !document.querySelector('.comment-sheet') || !document.querySelector('.comment-sheet__overlay--show'));
    await page.clock.fastForward(280);
    const escGone = await page.evaluate(() => !document.querySelector('.comment-sheet__overlay'));
    check('ESC 关闭留言板并摘除节点（监听器同步移除，再次打开不受影响）',
      escRemoved === true && escGone === true, JSON.stringify({ escRemoved, escGone }));
    await page.evaluate(() => { window.__cm.openCommentSheet('t-1'); });
    const reopen = await page.evaluate(() => document.querySelectorAll('.comment-sheet__overlay').length);
    check('关闭后可重新打开（单选弹层，不残留遮罩）', reopen === 1, String(reopen));
    await context.close();
  }

  /* ───────────── ⑤ 软删后徽标消失 + 状态回调幂等 ───────────── */
  console.log('=== ⑤ 软删留言：徽标移除；onCommentAdded 同 id 幂等；onCommentUpdated 替换内容 ===');
  {
    const { context, page } = await openHarness(browser, guard, pageErrors);
    const out = await page.evaluate(({ C1 }) => {
      const m = window.__cm;
      const li = document.querySelector('.todo[data-id="t-1"]');
      m.onCommentAdded(C1);
      m.onCommentAdded(C1); // 重复推送应幂等
      const count1 = m.getCommentCount('t-1');
      const badge1 = li.querySelector('.todo__comment-badge-count')?.textContent;
      m.onCommentAdded({ ...C1, id: 'c-2', authorId: 'u-other', content: '第二条' });
      const count2 = m.getCommentCount('t-1');
      // 全部软删（Realtime UPDATE：deleted_at 非空）→ 徽标移除
      m.onCommentUpdated({ ...C1, deletedAt: '2026-12-28T09:30:00.000Z' });
      m.onCommentUpdated({
        id: 'c-2', todoId: 't-1', authorId: 'u-other', parentId: null,
        content: '第二条', editedAt: null, deletedAt: '2026-12-28T09:31:00.000Z',
        createdAt: '2026-12-28T09:10:00.000Z',
      });
      const rescued = {
        count: m.getCommentCount('t-1'),
        badgeExists: !!li.querySelector('.todo__comment-badge'),
      };
      // 软删后回复前缀仍能解析昵称（open sheet with a reply to c-2? c-2 soft-deleted parent）
      m.onCommentAdded({
        id: 'c-3', todoId: 't-1', authorId: 'u-me', parentId: 'c-2',
        content: '它被删了但我还在', editedAt: null, deletedAt: null,
        createdAt: '2026-12-28T09:40:00.000Z',
      });
      m.openCommentSheet('t-1');
      const row = document.querySelector('.comment-row[data-id="c-3"] .comment-row__content')?.textContent || '';
      const badgeAfterReopen = li.querySelector('.todo__comment-badge-count')?.textContent;
      return { count1, badge1, count2, rescued, replyToDeletedContent: row, badgeAfterReopen };
    }, { C1 });
    check('onCommentAdded 同 id 重复推送幂等（条数仍 1），徽标显示 1',
      out.count1 === 1 && out.badge1 === '1', JSON.stringify(out));
    check('第二条对方留言后条数 2', out.count2 === 2, String(out.count2));
    check('全部留言被软删后：计数归零、卡片徽标节点移除（零侵入）',
      out.rescued.count === 0 && out.rescued.badgeExists === false, JSON.stringify(out.rescued));
    check('被软删父留言仍可解析昵称前缀「回复 @小满：…」',
      out.replyToDeletedContent === '回复 @小满：它被删了但我还在', out.replyToDeletedContent);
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

console.log(`\n== 留言板组件测试：${passed} 通过 / ${failed} 失败 ==`);
if (failed > 0) {
  for (const f of failures) console.error(`  ✗ ${f}`);
  process.exit(1);
}
