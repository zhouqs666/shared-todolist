#!/usr/bin/env node
/**
 * 待办列表渲染 · 入场动画不重播（PR 门禁 Node 回归，不登录/不连库，只读本地 public/）。
 *
 * 背景（2027-01-02 真机录屏逐帧定位）：
 *   切后台再回前台，屏幕闪两下。录屏里两次内容区整片变白后自上而下淡回 —— 根因不是
 *   窗口/WebView 底色，而是：回前台 `reconcileRemoteState()` 触发两次 `render()`，
 *   `render()` 把全部卡片/章节头经 DocumentFragment 移出再插回 DOM，Chromium 会让
 *   无条件挂着的 CSS 动画从头重播（`.todo` 的 todo-enter / `.tl-chap` 的 tlChapIn，
 *   关键帧起点 opacity: 0）⇒ 整列瞬间变白、再按 animationDelay 渐显。
 *   修复：复用节点打 `.todo--entered` / `.tl-chap--entered` 压掉入场动画（稀有款保留
 *   循环动效 rar-circulate），且顺序未变时 render() 不搬移 DOM。
 *
 * 本测试加载**产品自己的** `public/css/style.css`，在 Chromium 里验证：
 *   ① 新建节点仍播入场动画（普通款 todo-enter / 章节头 tlChapIn / 稀有款含 rar-circulate）
 *   ② 复用节点（带 --entered）经 DocumentFragment 搬移后**不重播**入场动画，
 *      但稀有款的 rar-circulate 仍在跑（不误杀循环动效）
 *   ③ 反例对照：不带 --entered 的节点同样搬移 ⇒ todo-enter 从 t≈0 重播（证明本测试能变红）
 *   ④ 静态契约：render() 的复用标记/顺序未变跳过重排；顶栏不再有「在一起 N 天」（面板保留）
 *
 * 用法：node scripts/test_todo_render_animation_component.mjs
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

/* ───────────────────── 静态契约（不依赖浏览器）───────────────────── */
console.log('=== ① 静态契约：render() 复用标记 + 顺序未变不搬移 ===');
{
  const appSrc = readFileSync(join(PUBLIC, 'js/app.js'), 'utf8');
  const cssSrc = readFileSync(join(PUBLIC, 'css/style.css'), 'utf8');
  const htmlSrc = readFileSync(join(PUBLIC, 'index.html'), 'utf8');
  const anniSrc = readFileSync(join(PUBLIC, 'js/anniversary.js'), 'utf8');

  const m = /function render\(\) \{([\s\S]*?)\n\}\n\n\/\*\* 构建 meta 文本/.exec(appSrc);
  const renderBody = m ? m[1] : '';
  check('能定位 app.js render() 函数体', renderBody.length > 0);
  check('render()：复用卡片打 .todo--entered 标记', /el\.classList\.add\('todo--entered'\)/.test(renderBody));
  check('render()：复用的章节头打 .tl-chap--entered 标记', /el\.classList\.add\('tl-chap--entered'\)/.test(renderBody));
  check('render()：先收集本轮顺序（ordered），不再边遍历边 appendChild 到 fragment',
    /const ordered = \[\]/.test(renderBody)
    && /ordered\.push\(el\)/.test(renderBody)
    && /ordered\.push\(takeChapter\(/.test(renderBody)
    && !/frag\.appendChild\(el\)\s*;\s*\n\s*\};/.test(renderBody));
  check('render()：顺序与 DOM 一致（sameOrder）时跳过整体重排',
    /const sameOrder = curChildren\.length === ordered\.length/.test(renderBody)
    && /if \(!sameOrder\) \{/.test(renderBody)
    && /ordered\.forEach\(\(el\) => frag\.appendChild\(el\)\)/.test(renderBody));
  check('render()：todoListEl.appendChild(frag) 只出现一次（在 !sameOrder 分支内）',
    (renderBody.match(/todoListEl\.appendChild\(frag\)/g) || []).length === 1
    && renderBody.indexOf('if (!sameOrder)') < renderBody.indexOf('todoListEl.appendChild(frag)'));

  check('CSS：.todo.todo--entered 关掉入场动画', /\.todo\.todo--entered\s*\{\s*animation:\s*none;\s*\}/.test(cssSrc));
  check('CSS：稀有款（rare/epic/legendary）的 --entered 只保留 rar-circulate',
    /\.todo\.todo--rare\.todo--entered\s*\{[^}]*rar-circulate/.test(cssSrc)
    && /\.todo\.todo--epic\.todo--entered\s*\{[^}]*rar-circulate/.test(cssSrc)
    && /\.todo\.todo--legendary\.todo--entered\s*\{[^}]*rar-circulate/.test(cssSrc));
  check('CSS：reduced-motion 下 --entered 稀有款也被停掉',
    /@media \(prefers-reduced-motion: reduce\) \{[^}]*\.todo\.todo--rare\.todo--entered[^}]*animation:\s*none;/.test(cssSrc));
  check('CSS：.tl-chap.tl-chap--entered 关掉入口动画', /\.tl-chap\.tl-chap--entered\s*\{\s*animation:\s*none;\s*\}/.test(cssSrc));
  check('CSS：旧的顶栏天数样式已移除（.topbar__anni 无残留）',
    !/\.topbar__anni\b/.test(cssSrc) && !/anni-fade-in/.test(cssSrc));

  check('index.html：顶栏不再有 #anniDays / .topbar__anni',
    !/id="anniDays"/.test(htmlSrc) && !/topbar__anni/.test(htmlSrc));
  check('index.html：顶栏桃心仍在，纪念日面板天数 #anniPanelDays 保留',
    /id="anniHeart"/.test(htmlSrc) && /id="anniPanelDays"/.test(htmlSrc));
  check('anniversary.js：不再有 renderAnniversary / #anniDays（面板填充保留）',
    !/renderAnniversary/.test(anniSrc) && !/anniDays/.test(anniSrc)
    && /getElementById\('anniPanelDays'\)/.test(anniSrc));
  check('app.js：不再 import/调用 renderAnniversary，toggleAnniversaryPanel 仍在',
    !/renderAnniversary/.test(appSrc) && /toggleAnniversaryPanel/.test(appSrc));
}

/* ───────────────────── 浏览器行为（真实 style.css）───────────────────── */
const MIME = {
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
};

const HARNESS_HTML = `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><title>todo render animation harness</title>
<link rel="stylesheet" href="/css/style.css">
</head><body>
<ul id="todoList" class="todo-list"></ul>
<script>
  // 用真实 style.css 的类构造一条章节头 + 3 张卡片（普通 / 稀有 / 史诗）
  window.__buildList = () => {
    const list = document.getElementById('todoList');
    list.innerHTML = '';
    const chap = document.createElement('li');
    chap.className = 'tl-chap';
    chap.dataset.chapKey = '__open__';
    const label = document.createElement('span'); label.className = 'tl-chap__label'; label.textContent = '要做的';
    const sum = document.createElement('span'); sum.className = 'tl-chap__sum'; sum.textContent = '· 3';
    const line = document.createElement('span'); line.className = 'tl-chap__line';
    chap.appendChild(label); chap.appendChild(sum); chap.appendChild(line);
    list.appendChild(chap);
    for (const [id, cls, text] of [
      ['t1', 'todo', '普通待办'],
      ['t2', 'todo todo--rare', '稀有款'],
      ['t3', 'todo todo--epic', '史诗款'],
    ]) {
      const li = document.createElement('li');
      li.className = cls;
      li.dataset.id = id;
      const span = document.createElement('span');
      span.className = 'todo__text';
      span.textContent = text;
      li.appendChild(span);
      list.appendChild(li);
    }
  };
  // 精确模拟 render() 的重排：全部节点经 DocumentFragment 移出再插回
  window.__reorderViaFragment = () => {
    const list = document.getElementById('todoList');
    const frag = document.createDocumentFragment();
    Array.from(list.children).forEach((el) => frag.appendChild(el));
    list.appendChild(frag);
  };
  // 模拟 render() 对复用节点打标记
  window.__markEntered = () => {
    const list = document.getElementById('todoList');
    list.querySelectorAll('.todo[data-id]').forEach((el) => el.classList.add('todo--entered'));
    list.querySelectorAll('.tl-chap[data-chap-key]').forEach((el) => el.classList.add('tl-chap--entered'));
  };
  window.__snapshot = () => {
    const list = document.getElementById('todoList');
    return {
      computed: Array.from(list.children).map((el) => ({
        cls: el.className,
        animationName: getComputedStyle(el).animationName,
      })),
      animations: document.getAnimations().map((a) => ({
        name: a.animationName,
        t: Math.round(Number(a.currentTime) || 0),
        state: a.playState,
      })),
    };
  };
</script>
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
    if (u.pathname === '/__render_harness.html') {
      res.writeHead(200, { 'Content-Type': MIME['.html'] });
      res.end(req.method === 'HEAD' ? '' : HARNESS_HTML);
      return;
    }
    if (!u.pathname.startsWith('/css/')) {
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

async function openHarness(browser, guard) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  guard.attach(page);
  await page.goto(`${BASE}/__render_harness.html`, { waitUntil: 'domcontentloaded' });
  return page;
}

const hasEntryRestart = (animations) => animations.some((a) =>
  (a.name === 'todo-enter' || a.name === 'tlChapIn') && a.state === 'running' && a.t < 80);

let browser;
try {
  browser = await chromium.launch();
  const guard = guardReadOnly();

  console.log('=== ② 新建节点仍播入场动画（真实 style.css）===');
  {
    const page = await openHarness(browser, guard);
    await page.evaluate(() => window.__buildList());
    const snap = await page.evaluate(() => window.__snapshot());
    const names = snap.computed.map((c) => c.animationName);
    check('新建普通卡片 animation-name = todo-enter', names[1] === 'todo-enter', names[1]);
    check('新建稀有卡片含 todo-enter + rar-circulate',
      /todo-enter/.test(names[2]) && /rar-circulate/.test(names[2]), names[2]);
    check('新建史诗卡片含 todo-enter + rar-circulate',
      /todo-enter/.test(names[3]) && /rar-circulate/.test(names[3]), names[3]);
    check('新建章节头 animation-name = tlChapIn', names[0] === 'tlChapIn', names[0]);
    await page.close();
  }

  console.log('=== ③ 反例对照：未打 --entered 时，经 DocumentFragment 搬移会重播入场动画 ===');
  {
    const page = await openHarness(browser, guard);
    await page.evaluate(() => window.__buildList());
    await page.waitForTimeout(900); // 等入场动画都播完
    await page.evaluate(() => window.__reorderViaFragment());
    const snap = await page.evaluate(() => window.__snapshot());
    check('未标记复用：搬移后 todo-enter / tlChapIn 从 t≈0 重播（复现 2027-01-02 闪屏机制）',
      hasEntryRestart(snap.animations),
      JSON.stringify(snap.animations.slice(0, 6)));
    await page.close();
  }

  console.log('=== ④ 修复后：复用节点（带 --entered）搬移后不重播入场动画，稀有款循环动效保留 ===');
  {
    const page = await openHarness(browser, guard);
    await page.evaluate(() => window.__buildList());
    await page.waitForTimeout(900); // 等入场动画都播完
    await page.evaluate(() => {
      window.__markEntered();
      window.__reorderViaFragment();
    });
    const snap = await page.evaluate(() => window.__snapshot());
    const names = snap.computed.map((c) => c.animationName);
    check('复用节点搬移后：没有任何 todo-enter / tlChapIn 重播', !hasEntryRestart(snap.animations),
      JSON.stringify(snap.animations.filter((a) => a.name === 'todo-enter' || a.name === 'tlChapIn')));
    check('复用普通卡片：animation-name = none', names[1] === 'none', names[1]);
    check('复用章节头：animation-name = none', names[0] === 'none', names[0]);
    check('复用稀有卡片：保留 rar-circulate', /rar-circulate/.test(names[2]) && !/todo-enter/.test(names[2]), names[2]);
    check('复用史诗卡片：保留 rar-circulate', /rar-circulate/.test(names[3]) && !/todo-enter/.test(names[3]), names[3]);
    const loops = snap.animations.filter((a) => a.name === 'rar-circulate' && a.state === 'running');
    check('稀有/史诗两张卡的 rar-circulate 循环动效仍在运行', loops.length === 2, `实际 ${loops.length}`);
    await page.close();
  }

  /* ───────────── 只读守卫收口 ───────────── */
  const guardOk = guard.assertClean();
  if (!guardOk) {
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

console.log(`\n== 待办渲染动画组件测试：${passed} 通过 / ${failed} 失败 ==`);
if (failed > 0) {
  for (const f of failures) console.error(`  ✗ ${f}`);
  process.exit(1);
}
