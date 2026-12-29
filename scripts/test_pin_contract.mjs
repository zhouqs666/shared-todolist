#!/usr/bin/env node
/**
 * 置顶章节 · DOM/样式/落库契约测试（夜间 E2E 分层 P1 后续轮，PR 门禁 Node 回归，纯静态零依赖）。
 *
 * 背景：
 *   置顶经过两次静默失效（v2.7.68 纸面材质把 `.todo--pinned` 半透明覆盖变成唯一无纸面卡；
 *   v2.7.70 时光章节按完成时间重排导致置顶优先级被整条丢掉）。现在：
 *     · 纯逻辑布局（页首置顶章 / 差额小计 / 空章不渲染 / 不丢不重）已由
 *       scripts/test_timeline_grouping.mjs §11 覆盖；
 *     · 夜间 test_pin.py 负责真库置顶→冷启动→Realtime 对端的完整旅程；
 *     · 本文件把 test_pin.py 里那组「章头 DOM 不能有图标 / 卡片唯一置顶信号 / 菜单入口 /
 *       乐观更新与落库 toast 时序」的结构契约下沉到 PR 门禁（不登录/不连库/零网络），
 *       任何把图钉图标加回章头、把 `.todo--pinned` 半透明底加回来、或把 toast 挪到
 *       await 之前（假成功）的改动都会在 PR 阶段变红。
 *
 * 用法：node scripts/test_pin_contract.mjs
 */
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const appSrc = readFileSync(join(ROOT, 'public/js/app.js'), 'utf8');
const timelineSrc = readFileSync(join(ROOT, 'public/js/timeline.js'), 'utf8');
const actionSrc = readFileSync(join(ROOT, 'public/js/action-sheet.js'), 'utf8');
const dbSrc = readFileSync(join(ROOT, 'public/js/db.js'), 'utf8');
const cssSrc = readFileSync(join(ROOT, 'public/css/style.css'), 'utf8');

let pass = 0;
let fail = 0;
function check(name, cond, detail = '') {
  if (cond) { pass++; console.log(`  OK ${name}`); }
  else { fail++; console.error(`  ✗ ${name}${detail ? ` —— ${detail}` : ''}`); }
}

function extractFunctionBody(src, name) {
  const re = new RegExp(`(?:async\\s+)?function\\s+${name}\\s*\\(`);
  const m = re.exec(src);
  if (!m) return null;
  const brace = src.indexOf('{', m.index);
  if (brace < 0) return null;
  let depth = 0;
  let inStr = null;
  let inTpl = false;
  let inLineComment = false;
  let inBlockComment = false;
  for (let i = brace; i < src.length; i++) {
    const ch = src[i];
    const next = src[i + 1];
    if (inLineComment) { if (ch === '\n') inLineComment = false; continue; }
    if (inBlockComment) { if (ch === '*' && next === '/') { inBlockComment = false; i++; } continue; }
    if (inStr) {
      if (ch === '\\') { i++; continue; }
      if (ch === inStr) inStr = null;
      continue;
    }
    if (inTpl) {
      if (ch === '\\') { i++; continue; }
      if (ch === '`') inTpl = false;
      continue;
    }
    if (ch === '/' && next === '/') { inLineComment = true; i++; continue; }
    if (ch === '/' && next === '*') { inBlockComment = true; i++; continue; }
    if (ch === "'" || ch === '"') { inStr = ch; continue; }
    if (ch === '`') { inTpl = true; continue; }
    if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) return src.slice(brace, i + 1);
    }
  }
  return null;
}

console.log('\n=== 置顶章节契约 ===\n');

/* ① 章头结构：纯文字行（label + sum + line），无图标 */
const createBody = extractFunctionBody(appSrc, 'createChapter') || '';
check('createChapter 存在且挂 .tl-chap / data-chap-key / modifier',
  /li\.className\s*=\s*['"]tl-chap['"]\s*\+\s*\(modifier/.test(createBody)
  && /li\.dataset\.chapKey\s*=\s*key/.test(createBody), createBody.slice(0, 200));
const appended = [...createBody.matchAll(/li\.appendChild\((\w+)\)/g)].map((m) => m[1]);
check('章头只追加 label / sum / line 三个文本元素（顺序固定）',
  JSON.stringify(appended) === JSON.stringify(['label', 'sum', 'line']), JSON.stringify(appended));
check('createChapter 不创建任何图标（无 innerHTML / svg / img / tl-chap__pin）',
  !/innerHTML|createElementNS|<svg|<img|tl-chap__pin|ICONS\.pin/i.test(createBody),
  createBody.slice(0, 300));
check('style.css 不存在 .tl-chap__pin 选择器（v2.7.74 已删图钉，回来会被抓住）',
  !/\.tl-chap__pin\b/.test(cssSrc));
check('style.css 定义 .tl-chap / __label / __sum / __line 与 --pinned / --open 形态',
  /\.tl-chap\s*\{/.test(cssSrc) && /\.tl-chap__label\s*\{/.test(cssSrc)
  && /\.tl-chap__sum\s*\{/.test(cssSrc) && /\.tl-chap__line\s*\{/.test(cssSrc)
  && /\.tl-chap--pinned\s*\{/.test(cssSrc) && /\.tl-chap--open\s*\{/.test(cssSrc));

/* ② 卡片唯一置顶信号 */
check('卡片置顶标记为 .todo__pin-icon（style.css 有样式，app.js 渲染/更新时挂载）',
  /\.todo__pin-icon\s*\{/.test(cssSrc)
  && /pinIcon\.className\s*=\s*['"]todo__pin-icon['"]/.test(appSrc)
  && /querySelector\(['"]\.todo__pin-icon['"]\)/.test(appSrc));
check('置顶不再依赖半透明卡片底色（style.css 无 .todo--pinned 底色覆盖，仅保留稀有度边框保底）',
  !/\.todo--pinned\s*\{/.test(cssSrc)
  && /\.todo\.todo--pinned\.todo--rare/.test(cssSrc));

/* ③ 渲染整页章序由 buildTodoLayout 决定（纯函数有单测） */
check('app.js 引入并消费 timeline.buildTodoLayout 的章序/sum/modifier，且清理本轮未用章节头',
  /import\s*\{\s*buildTodoLayout\s*\}\s*from\s*['"]\.\/timeline\.js['"]/.test(appSrc)
  && /buildTodoLayout\(todos\)\.forEach\(\(chap\)\s*=>\s*\{[\s\S]*?takeChapter\(chap\.key,\s*chap\.label,\s*chap\.subtitle,\s*chap\.modifier\)/.test(appSrc)
  && /if\s*\(!usedChapters\.has\(key\)\)\s*el\.remove\(\)/.test(appSrc));
check('timeline.js 导出 PINNED_CHAPTER_KEY=__pinned__ / OPEN_CHAPTER_KEY=__open__ 并在 buildTodoLayout 使用',
  /export\s+const\s+PINNED_CHAPTER_KEY\s*=\s*['"]__pinned__['"]/.test(timelineSrc)
  && /export\s+const\s+OPEN_CHAPTER_KEY\s*=\s*['"]__open__['"]/.test(timelineSrc)
  && /key:\s*PINNED_CHAPTER_KEY/.test(timelineSrc)
  && /modifier:\s*['"]tl-chap--pinned['"]/.test(timelineSrc));

/* ④ 菜单入口：置顶/取消置顶按 todo.pinned 切换，回调 onTogglePin，先关菜单再触发 */
check('action-sheet 置顶菜单项：文案/图标随 todo.pinned 切换（置顶/取消置顶），点击关菜单并调 onTogglePin',
  /todo\.pinned\s*\?\s*ICONS\.unpin\s*:\s*ICONS\.pin/.test(actionSrc)
  && /todo\.pinned\s*\?\s*['"]取消置顶['"]\s*:\s*['"]置顶['"]/.test(actionSrc)
  && /closeTodoMenu\(\);[\s\S]{0,80}if\s*\(handlers\.onTogglePin\)\s*handlers\.onTogglePin\(todo\)/.test(actionSrc));
check('app.js 两处 showTodoMenu 调用都传入 onTogglePin: togglePin（未完成区 + 已完成区）',
  (appSrc.match(/onTogglePin:\s*togglePin/g) || []).length >= 2);

/* ⑤ 乐观更新 + 落库成功后才 toast + 失败回滚 */
const toggleBody = extractFunctionBody(appSrc, 'togglePin') || '';
check('togglePin 取反 pinned 并乐观 setTodos（sortTodos 重排）',
  /const\s+newPinned\s*=\s*!todo\.pinned/.test(toggleBody)
  && /setTodos\(sortTodos\(getTodos\(\)\.map\(\(t\)\s*=>\s*t\.id\s*===\s*todo\.id\s*\?\s*\{\s*\.\.\.t,\s*pinned:\s*newPinned\s*\}\s*:\s*t\s*\)\)\)/.test(toggleBody),
  toggleBody.slice(0, 220));
const idxAwaitPin = toggleBody.indexOf('await db.togglePin(todo.id, newPinned)');
const idxToastPin = toggleBody.indexOf("showToast(newPinned ? '已置顶' : '已取消置顶')");
const idxTrackPin = toggleBody.indexOf("track(newPinned ? 'todo_pinned' : 'todo_unpinned')");
check('落库成功（await db.togglePin 之后）才写埋点并弹「已置顶/已取消置顶」确认 toast',
  idxAwaitPin > 0 && idxTrackPin > idxAwaitPin && idxToastPin > idxAwaitPin,
  JSON.stringify({ idxAwaitPin, idxTrackPin, idxToastPin }));
check('落库失败回滚 pinned 为 !newPinned 并 handleError（不弹成功 toast）',
  /catch\s*\(err\)\s*\{[\s\S]*?pinned:\s*!newPinned[\s\S]*?handleError\(/.test(toggleBody)
  && !/catch[\s\S]*showToast\(newPinned/.test(toggleBody),
  toggleBody.slice(-260));
check('db.togglePin 真实更新 todos.pinned 并按 id 返回外部形状',
  /async\s+togglePin\(id,\s*pinned\)\s*\{[\s\S]*?supabase[\s\S]*?\.from\(['"]todos['"]\)[\s\S]*?\.update\(\{\s*pinned\s*\}\)[\s\S]*?\.eq\(['"]id['"],\s*id\)[\s\S]*?return\s+toExternal\(data\)/.test(dbSrc));

console.log(`\n== 置顶章节契约测试：${pass} 通过 / ${fail} 失败 ==\n`);
if (fail > 0) process.exit(1);
