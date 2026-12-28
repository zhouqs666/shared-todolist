#!/usr/bin/env node
/**
 * 编辑待办 · 保存链路契约测试（夜间 E2E 分层 P1 后续轮，PR 门禁 Node 回归，纯静态零依赖）。
 *
 * 背景：
 *   2026-10-29 事故（docs/lessons/2026-10-29-edit-todo-save.md）：F-04 重构删掉了旧「完成备注」
 *   面板的 closeNotePanel()，但编辑待办面板仍在调用 → 点保存抛 ReferenceError，且抛出点在
 *   try 之外，db.updateTodoText 根本没执行，乐观更新却让页面看着像改了 → 刷新回退。
 *   夜间 test_edit_todo.py 钉住「刷新后仍在（真落库）」的端到端断言；这里把**契约形状**
 *   下沉到 PR 门禁（不登录/不连库/零网络），任何重构把事故形状改回来都会在 PR 阶段变红：
 *     1. closeNotePanel 有定义（2006 事故正是「被调用但未定义」）
 *     2. saveEditText：空文案被拒绝并提示「内容不能为空」；落库前先走独立 try/catch 关面板
 *        （表现层异常绝不阻断 db.updateTodoText）；成功后才提示「已保存」；失败回滚文案并提示
 *     3. 面板单实例 + 只关 `.edit-panel-overlay`（不能误关提醒面板共用的 `.note-input-overlay`）
 *     4. ESC 监听器由 closeNotePanel 统一摘除（关闭不泄漏）；textarea maxLength=200 与 CHECK 一致
 *     5. db.updateTodoText 仍真实写 todos.text 并返回外部形状（真落库能力存在）
 *     6. 编辑面板输入框/保存按钮/遮罩样式在 style.css 中存在（复用 note-input-panel 底座）
 *   真实端到端落库断言仍留在夜间 test_edit_todo.py（UI 编辑 → 刷新回读）。
 *
 * 用法：node scripts/test_edit_todo_contract.mjs
 */
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const appSrc = readFileSync(join(ROOT, 'public/js/app.js'), 'utf8');
const dbSrc = readFileSync(join(ROOT, 'public/js/db.js'), 'utf8');
const cssSrc = readFileSync(join(ROOT, 'public/css/style.css'), 'utf8');

let pass = 0;
let fail = 0;
function check(name, cond, detail = '') {
  if (cond) { pass++; console.log(`  OK ${name}`); }
  else { fail++; console.error(`  ✗ ${name}${detail ? ` —— ${detail}` : ''}`); }
}

/** 从 src 的 startIndex（指向 `function name(` 或指定位置）提取平衡花括号函数体 */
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

console.log('\n=== 编辑待办保存链路契约 ===\n');

/* ① closeNotePanel 定义（事故形状：被调用但未定义） */
const closeCalls = (appSrc.match(/\bcloseNotePanel\s*\(/g) || []).length;
const closeDefined = /(?:function\s+closeNotePanel\s*\(|(?:const|let|var)\s+closeNotePanel\s*=)/.test(appSrc);
check('closeNotePanel 已定义（修复 2026-10-29「被调用但未定义」事故形状）',
  closeDefined && closeCalls >= 2, `定义=${closeDefined} 调用/定义出现=${closeCalls}`);
const closeBody = extractFunctionBody(appSrc, 'closeNotePanel') || '';
check('closeNotePanel 只操作 .edit-panel-overlay，不误关提醒面板共用的 .note-input-overlay',
  /querySelector\(['"]\.edit-panel-overlay['"]\)/.test(closeBody)
  && !/querySelector\(['"]\.note-input-overlay['"]\)/.test(closeBody),
  closeBody.slice(0, 160));
check('closeNotePanel 摘除 ESC 监听器并清空 editPanelEscHandler（防监听器泄漏）',
  /document\.removeEventListener\(['"]keydown['"],\s*editPanelEscHandler\)/.test(closeBody)
  && /editPanelEscHandler\s*=\s*null/.test(closeBody),
  closeBody.slice(0, 200));

/* ② saveEditText 契约 */
const saveBody = extractFunctionBody(appSrc, 'saveEditText') || '';
check('saveEditText 存在', saveBody.length > 0);
check('空文案被拒绝：提示「内容不能为空」并 return（不落库、不关面板）',
  /if\s*\(!text\)\s*\{\s*showToast\(['"]内容不能为空['"]\)\s*;\s*return\s*;\s*\}/.test(saveBody),
  saveBody.slice(0, 180));
const idxCloseTry = saveBody.search(/try\s*\{\s*closeNotePanel\s*\(\s*\)\s*;\s*\}\s*catch/);
const idxUpdate = saveBody.indexOf('await db.updateTodoText(id, text)');
const idxSavedToast = saveBody.indexOf("showToast('已保存')");
check('关面板是独立 try/catch，异常不阻断落库（事故根因防线）',
  idxCloseTry >= 0, saveBody.slice(0, 400));
check('先关面板 → 再 await db.updateTodoText → 成功后才提示「已保存」',
  idxCloseTry >= 0 && idxUpdate > idxCloseTry && idxSavedToast > idxUpdate,
  JSON.stringify({ idxCloseTry, idxUpdate, idxSavedToast }));
check('保存失败回滚乐观文案（恢复 prev + setTodos）并走 handleError',
  /catch\s*\(err\)\s*\{[\s\S]*?target\.text\s*=\s*prev[\s\S]*?setTodos\(getTodos\(\)\)[\s\S]*?handleError\(/.test(saveBody),
  saveBody.slice(-260));

/* ③ 面板 DOM / 交互契约 */
const openBody = extractFunctionBody(appSrc, 'openEditPanel') || '';
check('openEditPanel 单实例守卫（已有 .note-input-overlay 时不重复挂）',
  /if\s*\(document\.querySelector\(['"]\.note-input-overlay['"]\)\)\s*return\s*;/.test(openBody),
  openBody.slice(0, 120));
check('面板类名 note-input-overlay edit-panel-overlay；textarea maxLength=200 + rows=2 + 预填原文案',
  /overlay\.className\s*=\s*['"]note-input-overlay edit-panel-overlay['"]/.test(openBody)
  && /textarea\.className\s*=\s*['"]note-input-panel__textarea['"]/.test(openBody)
  && /textarea\.maxLength\s*=\s*200/.test(openBody)
  && /textarea\.rows\s*=\s*2/.test(openBody)
  && /textarea\.value\s*=\s*latest\.text\s*\|\|\s*['"]['"]/.test(openBody),
  openBody.slice(0, 260));
check('保存按钮文案「保存」，点击/回车都调用 saveEditText（trim 后）',
  /saveBtn\.textContent\s*=\s*['"]保存['"]/.test(openBody)
  && /saveBtn\.addEventListener\(['"]click['"],\s*\(\)\s*=>\s*saveEditText\(latest\.id,\s*textarea\.value\.trim\(\)\)\)/.test(openBody)
  && /e\.key\s*===\s*['"]Enter['"]\s*&&\s*!e\.shiftKey/.test(openBody),
  openBody.slice(260, 620));
check('遮罩点击（仅当 target===overlay）与 ESC 都走 closeNotePanel；ESC 监听器登记到 editPanelEscHandler',
  /overlay\.addEventListener\(['"]click['"],\s*\(e\)\s*=>\s*\{\s*if\s*\(e\.target\s*===\s*overlay\)\s*closeNotePanel\(\)\s*;\s*\}\)/.test(openBody)
  && /function\s+onNoteEsc\s*\(e\)\s*\{\s*if\s*\(e\.key\s*===\s*['"]Escape['"]\)\s*closeNotePanel\(\)\s*;\s*\}/.test(openBody)
  && /editPanelEscHandler\s*=\s*onNoteEsc/.test(openBody)
  && /document\.addEventListener\(['"]keydown['"],\s*onNoteEsc\)/.test(openBody),
  openBody.slice(620, 1100));
check('打开时锁 body 滚动，关闭时恢复',
  /document\.body\.style\.overflow\s*=\s*['"]hidden['"]/.test(openBody)
  && /document\.body\.style\.overflow\s*=\s*['"]['"]/.test(closeBody));

/* ④ db.updateTodoText 仍真实写库 */
check('db.updateTodoText 存在并 await supabase update todos.text（.eq(id) + select + 外部形状）',
  /async\s+updateTodoText\s*\(id,\s*text\)\s*\{[\s\S]*?supabase[\s\S]*?\.from\(['"]todos['"]\)[\s\S]*?\.update\(\{\s*text\s*\}\)[\s\S]*?\.eq\(['"]id['"],\s*id\)[\s\S]*?return\s+toExternal\(data\)/.test(dbSrc));

/* ⑤ 样式底座存在 */
check('style.css 含 .note-input-overlay / --show / .note-input-panel / textarea / save 底座样式',
  /\.note-input-overlay\s*\{/.test(cssSrc) && /\.note-input-overlay--show\s*\{/.test(cssSrc)
  && /\.note-input-panel\s*\{/.test(cssSrc) && /\.note-input-panel__textarea\s*\{/.test(cssSrc)
  && /\.note-input-panel__save\s*\{/.test(cssSrc));

console.log(`\n== 编辑待办契约测试：${pass} 通过 / ${fail} 失败 ==\n`);
if (fail > 0) process.exit(1);
