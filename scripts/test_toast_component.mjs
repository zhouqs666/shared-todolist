#!/usr/bin/env node
/**
 * Toast 组件测试（PR 门禁 Node 回归）：布局不变量 + 动画/队列时序，**不连数据库、不登录应用**。
 *
 * 背景（2026-12-17 CI/CD P1-5 测试分层）：
 *   原来 Toast 的布局细断言（单行/宽度上限/不压 FAB/对比度/pointer-events）和串行时序
 *   都只放在夜间 `test_undo_complete.py` 里，跑一次要真实登录 + 真实完成待办 + 抽随机鼓励语，
 *   既是夜间 E2E 的固定负担，也无法在 PR 阶段拦住 CSS/时序回归（overflow 那类缺陷曾经静默
 *   错了很久，等业主肉眼看出「很难看」才发现）。
 *   这里直接在本地静态服务器上加载**产品自己的** `css/style.css` 与 `js/toast.js`：
 *     · 布局：产品真实 showToast + 最长文案 → 文案行数 / 宽度上限 / 不压 FAB / 对比度
 *     · 交互：`.toast__action` 只在 `.toast--show` 时可点（收起后不得留透明热区）
 *     · 时序：用 Playwright `page.clock` 假时钟确定性推进 duration / 队列 / 淡出移除，
 *       不靠真实时间 sleep（快机器慢机器结果一致）
 *
 * 用法：node scripts/test_toast_component.mjs
 * 依赖 Playwright Chromium（CI 在 Node Regression 之前已安装）；只读本地 public/ 静态文件。
 * 仍挂只读守卫 _lib-readonly-guard.mjs（check-test-guards 对使用 playwright 的 test_*.mjs 硬性要求）。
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

/* ───────────────────── 静态服务器（只读 public/）───────────────────── */
const MIME = {
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
};

// 与产品页面同源的浅色底 + 一个固定右下角 FAB（位置/尺寸来自 style.css 的 .fab），
// 用来量「提示不压住 FAB」这条不变量。其余 DOM 保持极简，避免 app.js 登录/DB 依赖。
const HARNESS_HTML = `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><title>toast component harness</title>
<link rel="stylesheet" href="/css/style.css">
<style>body { margin: 0; background: #fdfbf9; }</style>
</head><body>
<button class="fab" id="fabBtn" type="button" aria-label="添加"></button>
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
    if (u.pathname === '/__toast_harness.html') {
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

/* ───────────────────── 页面探针（与 test_undo_complete.py H3/H4 同口径）───────────────────── */
const TOAST_GEOMETRY_JS = `(() => {
  const t = document.getElementById('toast');
  if (!t) return { exists: false };
  const r = t.getBoundingClientRect();
  const cs = getComputedStyle(t);
  const fab = document.querySelector('.fab');
  const fr = fab ? fab.getBoundingClientRect() : null;
  const node = [...t.childNodes].find((n) => n.nodeType === 3 && n.textContent.trim());
  let lines = null;
  if (node) { const rg = document.createRange(); rg.selectNodeContents(node); lines = rg.getClientRects().length; }
  const nums = (s) => (s.match(/[\\d.]+/g) || []).map(Number);
  const parse = (s) => nums(s).slice(0, 3);
  const alpha = (s) => { const p = nums(s); return p.length > 3 ? p[3] : 1; };
  const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
  let under = [255, 255, 255];
  for (let el = t.parentElement; el; el = el.parentElement) {
    const c = getComputedStyle(el).backgroundColor;
    if (alpha(c) > 0.99) { under = parse(c); break; }
  }
  let eff = parse(cs.backgroundColor);
  const a = alpha(cs.backgroundColor);
  if (a < 1) eff = eff.map((v, i) => v * a + under[i] * (1 - a));
  const [hi, lo] = [lum(parse(cs.color)), lum(eff)].sort((x, y) => y - x);
  return {
    exists: true, width: Math.round(r.width), lines, text: t.textContent,
    gradient: cs.backgroundImage !== 'none',
    maxAllowed: Math.min(innerWidth * 0.8, 380),
    bottomGap: Math.round(innerHeight - r.bottom),
    fabOverlap: fr ? !(fr.right <= r.left || fr.left >= r.right || fr.bottom <= r.top || fr.top >= r.bottom) : false,
    contrast: Number(((hi + 0.05) / (lo + 0.05)).toFixed(2)),
  };
})()`;

const SVG_CHECK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7"/></svg>';
const LONG_SUCCESS = '这就去掉了心头一件事。';
const LONG_BASE = '图片上传失败，可长按待办补图';

const FAKE_NOW = new Date('2026-12-17T00:00:00Z');
async function openHarness(browser, guard) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  guard.attach(page);
  await page.clock.install({ time: FAKE_NOW });
  // ⚠️ install 之后时钟仍按真实时间走动（实测 30~90ms 漂移）：不冻结的话
  // fastForward(999) 实际可能已越过 1000ms 边界，CI 上会随机出现「999ms 时 A 已收起」。
  // pauseAt 把假时钟钉死在起点，让 duration/队列断言完全确定（2026-12-17 CI flake 修复）。
  await page.clock.pauseAt(FAKE_NOW);
  await page.goto(`${BASE}/__toast_harness.html`, { waitUntil: 'domcontentloaded' });
  return page;
}

/** 读 toast 的正文文本节点（不含右侧「撤销」按钮文字） */
const toastMsg = (page) => page.evaluate(() => {
  const t = document.getElementById('toast');
  if (!t) return '(removed)';
  const node = [...t.childNodes].find((n) => n.nodeType === 3 && n.textContent.trim());
  return node ? node.textContent.trim() : '';
});

let browser;
try {
  browser = await chromium.launch();
  const guard = guardReadOnly();

  // 与产品完成鼓励语池同步：夜间 test_undo_complete 的 H1 动态几何自检已下沉到本文件，
  // 这里钉住「LONG_SUCCESS 是产品池中最长句」，新增更长鼓励语时必须同步本组件测试。
  const confettiSrc = readFileSync(join(PUBLIC, 'js/confetti-effects.js'), 'utf8');
  const phrasesBlock = confettiSrc.match(/const COMPLETE_PHRASES = \[([\s\S]*?)\];/);
  const completePhrases = phrasesBlock ? [...phrasesBlock[1].matchAll(/'([^']+)'/g)].map((m) => m[1]) : [];
  check('完成鼓励语池同步：LONG_SUCCESS 是池中最长句（覆盖实际完成 toast 最长文案）',
    completePhrases.includes(LONG_SUCCESS) && completePhrases.every((p) => p.length <= LONG_SUCCESS.length),
    JSON.stringify(completePhrases));

  /* ───────────── ① 布局不变量（手机宽度 390） ───────────── */
  console.log('=== ① 布局不变量：最长文案 + 撤销 / 基类长文案（390px 手机视口）===');
  {
    const page = await openHarness(browser, guard);
    await page.evaluate(async ({ msg, svg }) => {
      const m = await import('/js/toast.js');
      m.showToast(msg, {
        variant: 'success',
        icon: svg,
        duration: 60000,
        action: { label: '撤销', onClick: () => {} },
      });
    }, { msg: LONG_SUCCESS, svg: SVG_CHECK });
    await page.waitForSelector('.toast--show', { timeout: 5000 });
    const g = await page.evaluate(TOAST_GEOMETRY_JS);
    check('成功变体最长文案：提示可见且为单行（≤1 行，宽度上限真的生效）',
      g.exists && g.lines === 1, JSON.stringify({ lines: g.lines, width: g.width }));
    check('成功变体最长文案：宽度 ≤ min(80vw, 380px)',
      g.exists && g.width <= g.maxAllowed + 1, `${g.width}px > ${Math.round(g.maxAllowed)}px`);
    check('成功变体最长文案：不压住 FAB', g.exists && g.fabOverlap === false, `bottomGap=${g.bottomGap}px`);
    if (g.gradient) {
      console.log('  [跳过] 成功变体主文案对比度（渐变底色，须人工或截图判定）');
    } else {
      check('成功变体最长文案：主文案对比度 ≥4.5', g.contrast >= 4.5, `实际 ${g.contrast}:1`);
    }
    await page.close();
  }
  {
    const page = await openHarness(browser, guard);
    await page.evaluate(async (msg) => {
      const m = await import('/js/toast.js');
      m.showToast(msg, { duration: 60000 });
    }, LONG_BASE);
    await page.waitForSelector('.toast--show', { timeout: 5000 });
    const g = await page.evaluate(TOAST_GEOMETRY_JS);
    check('基类长文案：提示可见且为单行', g.exists && g.lines === 1, JSON.stringify({ lines: g.lines, width: g.width }));
    check('基类长文案：宽度 ≤ min(80vw, 380px)',
      g.exists && g.width <= g.maxAllowed + 1, `${g.width}px > ${Math.round(g.maxAllowed)}px`);
    check('基类长文案：不压住 FAB', g.exists && g.fabOverlap === false, `bottomGap=${g.bottomGap}px`);
    check('基类长文案：主文案对比度 ≥4.5', g.contrast >= 4.5, `实际 ${g.contrast}:1`);
    await page.close();
  }

  /* ───────────── ② pointer-events 契约（H3）───────────── */
  console.log('=== ② 交互契约：撤销按钮只在显示态可点 ===');
  {
    const page = await openHarness(browser, guard);
    await page.evaluate(async () => {
      const m = await import('/js/toast.js');
      m.showToast('已移到回收站', { duration: 1000, action: { label: '撤销', onClick: () => {} } });
    });
    await page.waitForSelector('.toast--show', { timeout: 5000 });
    const shown = await page.evaluate(() => getComputedStyle(document.querySelector('.toast__action')).pointerEvents);
    check('展开态撤销按钮可点（pointer-events: auto）', shown === 'auto', `实际 ${shown}`);
    await page.clock.fastForward(1000);
    await page.waitForFunction(() => !document.getElementById('toast')?.classList.contains('toast--show'));
    const hidden = await page.evaluate(() => {
      const btn = document.querySelector('.toast__action');
      return btn ? getComputedStyle(btn).pointerEvents : '(removed)';
    });
    check('收起态撤销按钮不可点（pointer-events: none）', hidden === 'none', `实际 ${hidden}`);
    await page.close();
  }

  /* ───────────── ③ 动画时序 + 串行队列（page.clock 假时钟）───────────── */
  console.log('=== ③ 时序与队列：duration / 串行展示 / 操作入口保序 / urgent 抢占（假时钟）===');
  {
    const page = await openHarness(browser, guard);
    await page.evaluate(async () => {
      const m = await import('/js/toast.js');
      window.__toast = m;
      m.showToast('A', { duration: 1000 });
      m.showToast('B', { duration: 1000 });
    });
    check('串行队列：A 显示时 B 排队（当前文案 = A）', (await toastMsg(page)) === 'A');
    await page.clock.fastForward(999);
    const at999 = await page.evaluate(() => ({
      msg: document.getElementById('toast')?.firstChild?.textContent,
      cls: document.getElementById('toast')?.className,
      now: Date.now(),
    }));
    check('duration 未到不收起（999ms 仍为 A）', at999.msg === 'A', JSON.stringify(at999));
    await page.clock.fastForward(1);
    check('duration 到点：A 收起、B 立刻接上', (await toastMsg(page)) === 'B');
    await page.clock.fastForward(1000);
    check('B 到点后去掉 .toast--show', await page.evaluate(() => !document.getElementById('toast')?.classList.contains('toast--show')));
    await page.clock.fastForward(350);
    check('淡出 350ms 后 toast 节点从 DOM 移除', await page.evaluate(() => !document.getElementById('toast')));
    await page.close();
  }
  {
    const page = await openHarness(browser, guard);
    await page.evaluate(async () => {
      const m = await import('/js/toast.js');
      m.showToast('普通1', { duration: 5000 });
      m.showToast('普通2', { duration: 5000 });
      m.showToast('撤销入口', { duration: 5000, action: { label: '撤销', onClick: () => {} } });
    });
    check('显示中先展示原提示（普通1）', (await toastMsg(page)) === '普通1');
    await page.clock.fastForward(5000);
    const afterFirst = await toastMsg(page);
    check('带操作入口的提示插队首（普通1 之后先显示「撤销入口」）', afterFirst === '撤销入口', `实际 ${afterFirst}`);
    await page.clock.fastForward(5000);
    const afterAction = await toastMsg(page);
    check('操作入口之后回到被保留的普通队列（普通2）', afterAction === '普通2', `实际 ${afterAction}`);
    await page.close();
  }
  {
    const page = await openHarness(browser, guard);
    await page.evaluate(async () => {
      const m = await import('/js/toast.js');
      m.showToast('当前', { duration: 5000 });
      m.showToast('排队的撤销', { duration: 5000, action: { label: '撤销', onClick: () => {} } });
      m.showToast('严重错误', { duration: 1000, urgent: true });
    });
    check('urgent 立即抢占当前提示', (await toastMsg(page)) === '严重错误');
    await page.clock.fastForward(1000);
    const next = await toastMsg(page);
    check('urgent 结束后保留的排队撤销入口接上', next === '排队的撤销', `实际 ${next}`);
    await page.close();
  }

  /* ───────────── ④ 只读守卫收口 ───────────── */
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

console.log(`\n== Toast 组件测试：${passed} 通过 / ${failed} 失败 ==`);
if (failed > 0) {
  for (const f of failures) console.error(`  ✗ ${f}`);
  process.exit(1);
}
