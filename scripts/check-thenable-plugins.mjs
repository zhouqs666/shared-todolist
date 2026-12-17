#!/usr/bin/env node
/**
 * 静态把关：Capacitor 插件代理对象（thenable）永不进 Promise 链（铁律八）。
 *
 * 为什么必须存在（2026-10-02 生产事故）：
 *   Capacitor 的插件代理对象是 thenable —— 被 Promise 二次展开时会调用不存在的桥接方法。
 *   2.8.1 壳里 `getLocalNotifications()` 曾是 async 且 `return 插件对象`，async 返回它时
 *   Promise 会调用它的 `.then` → native 下抛 "LocalNotifications.then() is not implemented"，
 *   而这段在启动关键路径上 ⇒ 首屏 fetch / render / 撤开屏全部不执行，App 完全不可用。
 *   浏览器里 `isNative=false` 走 null/no-op 分支，Playwright E2E 全绿也拦不住。
 *
 * 允许的写法（唯二）：
 *   · 同步函数返回插件实例（如 notify.js 的 getLocalNotifications）
 *   · 只 await 插件**方法调用的返回值**：`await LocalNotifications.schedule(...)`
 *
 * 禁止的写法（本脚本判定为违规，退出码 1）：
 *   1. `await <插件引用>`（不带方法调用）—— 变量 / 属性 / `getLocalNotifications()` 等
 *   2. async 函数 `return <插件引用>`（包括 `return getLocalNotifications()`）
 *   3. 把插件引用传进 Promise 组合器：`Promise.resolve/all/race/any/allSettled/reject(...)`
 *
 * 判定口径（零依赖、纯静态、秒级）：
 *   · 扫 public/js/**\/*.js（排除 vendor/）
 *   · 先剥掉注释、字符串、模板字面量、正则字面量（保留行号）
 *   · 数据流：从 `*.Plugins.X` / `*.Plugins[...]` / `Plugins` 容器属性 / 已知同步取插件函数
 *     推导「持插件变量」；同步 `return 插件` 的函数视为取插件函数；赋值链迭代到不动点
 *   · 插件方法调用（`插件.方法(...)`）的结果是普通 bridge promise，允许 await/return
 *
 * 用法：node scripts/check-thenable-plugins.mjs [--root <repo>]
 * 退出码：0 = 通过；1 = 有违规；2 = 脚本自身故障。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DEFAULT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function parseArgs(argv) {
  let root = DEFAULT_ROOT;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--root' && argv[i + 1]) root = path.resolve(argv[++i]);
    else if (argv[i] === '-h' || argv[i] === '--help') {
      console.log('用法：node scripts/check-thenable-plugins.mjs [--root <repo>]');
      process.exit(0);
    } else {
      console.error(`✗ 未知参数：${argv[i]}`);
      process.exit(2);
    }
  }
  return { root };
}

/** 递归列出 public/js 下所有 .js（排除 vendor/） */
function listJsFiles(jsDir) {
  const out = [];
  const walk = (dir) => {
    if (!fs.existsSync(dir)) return;
    for (const ent of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const p = path.join(dir, ent.name);
      if (ent.isDirectory()) {
        if (ent.name === 'vendor') continue;
        walk(p);
      } else if (ent.isFile() && ent.name.endsWith('.js')) {
        out.push(p);
      }
    }
  };
  walk(jsDir);
  return out;
}

/**
 * 把注释 / 字符串 / 模板字面量 / 正则字面量替换成空格，**保留换行与长度**
 * 这样后续正则不会命中注释里的示例代码或字符串里的文本，且偏移→行号仍准确。
 */
function stripNonCode(src) {
  const chars = src.split('');
  const n = src.length;
  const blank = (from, to) => {
    for (let k = from; k < to && k < n; k++) {
      if (chars[k] !== '\n' && chars[k] !== '\r') chars[k] = ' ';
    }
  };
  const isRegexStart = (pos) => {
    let j = pos - 1;
    while (j >= 0 && /\s/.test(src[j])) j--;
    if (j < 0) return true;
    const ch = src[j];
    if ('(,=:[!&|?{};+-*%<>~^'.includes(ch)) return true;
    const word = src.slice(Math.max(0, j - 8), j + 1).match(/([A-Za-z_$][\w$]*)$/);
    if (word && ['return', 'typeof', 'instanceof', 'in', 'of', 'new', 'delete', 'void', 'case', 'do', 'else', 'yield', 'await'].includes(word[1])) return true;
    return false;
  };

  let i = 0;
  while (i < n) {
    const c = src[i];
    const c2 = src[i + 1];
    if (c === '/' && c2 === '/') {
      const start = i;
      while (i < n && src[i] !== '\n') i++;
      blank(start, i);
      continue;
    }
    if (c === '/' && c2 === '*') {
      const start = i;
      i += 2;
      while (i < n && !(src[i] === '*' && src[i + 1] === '/')) i++;
      i = Math.min(n, i + 2);
      blank(start, i);
      continue;
    }
    if (c === '"' || c === "'" || c === '`') {
      const start = i;
      const q = c;
      i++;
      while (i < n && src[i] !== q) {
        if (src[i] === '\\') { i += 2; continue; }
        i++;
      }
      i = Math.min(n, i + 1);
      blank(start, i);
      continue;
    }
    if (c === '/' && c2 !== '/' && c2 !== '*' && isRegexStart(i)) {
      const start = i;
      i++;
      let closed = false;
      while (i < n) {
        if (src[i] === '\\') { i += 2; continue; }
        if (src[i] === '[') {
          i++;
          while (i < n && src[i] !== ']') {
            if (src[i] === '\\') i++;
            i++;
          }
          i++;
          continue;
        }
        if (src[i] === '/') { i++; closed = true; break; }
        if (src[i] === '\n') break;
        i++;
      }
      if (closed) {
        while (i < n && /[gimsuy]/.test(src[i])) i++;
        blank(start, i);
        continue;
      }
    }
    i++;
  }
  return chars.join('');
}

const lineStarts = (src) => {
  const arr = [0];
  for (let i = 0; i < src.length; i++) if (src[i] === '\n') arr.push(i + 1);
  return arr;
};
const lineOf = (starts, idx) => {
  let lo = 0, hi = starts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (starts[mid] <= idx) lo = mid; else hi = mid - 1;
  }
  return lo + 1;
};

/** 从 `{` / `(` / `[` 找配对的右括号（已剥离非代码，只需数括号） */
function matchBracket(code, openIdx) {
  const open = code[openIdx];
  const close = open === '{' ? '}' : open === '(' ? ')' : ']';
  let depth = 0;
  for (let i = openIdx; i < code.length; i++) {
    if (code[i] === open) depth++;
    else if (code[i] === close) {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const isWord = (c) => c && /[A-Za-z0-9_$]/.test(c);

/**
 * 判断一段表达式（RHS / return 值）是否「产生插件代理对象」。
 * 插件方法调用（`X.method(...)`）的结果不是插件，返回 false。
 */
function isPluginishValue(rawExpr, ctx) {
  let expr = rawExpr.trim();
  if (!expr) return false;
  // 去掉前导 await / 括号 / 常见包裹
  expr = expr.replace(/^await\s+/, '').trim();
  while (expr.startsWith('(') && expr.endsWith(')')) {
    const inner = expr.slice(1, -1).trim();
    if (!inner) break;
    expr = inner;
  }
  const { tainted, fnReturns, containers } = ctx;

  // 直接的 `.Plugins.<Name>` / `.Plugins[...]`：若紧跟着 `.方法(...)` 则是方法调用结果（允许）
  const directPluginRe = /\.Plugins\s*(?:\.\s*([A-Za-z_$][\w$]*)|\[\s*([A-Za-z_$][\w$]*|['"`][A-Za-z_$][\w$]*['"`])\s*\])/g;
  let m;
  while ((m = directPluginRe.exec(expr))) {
    const after = expr.slice(m.index + m[0].length);
    if (/^\s*(?:\?\.)?\.\s*[A-Za-z_$][\w$]*\s*\(/.test(after)) continue; // 方法调用结果
    return true;
  }
  // 容器变量属性：`plugins.CapacitorUpdater` / `plugins[name]`
  for (const c of containers) {
    const re = new RegExp(`\\b${esc(c)}\\s*(?:\\.\\s*[A-Za-z_$][\\w$]*|\\[[^\\]]*\\])`, 'g');
    let mm;
    while ((mm = re.exec(expr))) {
      const after = expr.slice(mm.index + mm[0].length);
      if (/^\s*(?:\?\.)?\.\s*[A-Za-z_$][\w$]*\s*\(/.test(after)) continue;
      // 再远一层的方法调用：plugins.X.method(...)
      if (/^\s*(?:\?\.)?\.\s*[A-Za-z_$][\w$]*\s*\(/.test(after)) continue;
      return true;
    }
  }
  // 同步取插件函数调用：`getLocalNotifications()`；若后面还有 `.method(...)` 则允许
  for (const fn of fnReturns) {
    const re = new RegExp(`\\b${esc(fn)}\\s*\\(`, 'g');
    let mm;
    while ((mm = re.exec(expr))) {
      const openIdx = expr.indexOf('(', mm.index);
      const closeIdx = matchBracket(expr, openIdx);
      if (closeIdx === -1) continue;
      const after = expr.slice(closeIdx + 1);
      if (/^\s*(?:\?\.)?\.\s*[A-Za-z_$][\w$]*\s*\(/.test(after)) continue;
      return true;
    }
  }
  // 持插件变量：若该变量出现且未被用作方法调用的接收者，则结果是插件。
  // 但作为「其它函数的实参 / 数组元素」出现时，表达式结果是那个函数的返回值，不是插件
  //（例：`const bundle = await downloadBundle(Updater, ...)` 的 RHS 不是插件）。
  for (const v of tainted) {
    const re = new RegExp(`(^|[^\\w$.])${esc(v)}\\b`, 'g');
    let mm;
    while ((mm = re.exec(expr))) {
      const at = mm.index + mm[1].length;
      const before = expr.slice(0, at).replace(/\s+$/, '');
      const prevCh = before[before.length - 1] || '';
      const after = expr.slice(at + v.length);
      if (/^\s*(?:\?\.)?\.\s*[A-Za-z_$][\w$]*\s*\(/.test(after)) continue; // v.method(...) → 方法返回值
      if (before === '' && /^\s*[),\]}]/.test(after)) continue; // 裸变量被当实参 / 数组元素
      if ('([,'.includes(prevCh) && /^\s*[),\]}]/.test(after)) continue; // foo(v) / [v] / a, v)
      if ('([,'.includes(prevCh) && before.length > 1 && !/[\w$]\s*$/.test(before)) {
        // 位于某个括号 / 列表内（如调用实参、数组元素）且不是三元/逻辑表达式的一部分 → 跳过
        if (!/[?:|&!=<>+\-*/%]\s*$/.test(before)) continue;
      }
      // 数组索引/属性读取（无调用）仍可能是插件或其属性
      return true;
    }
  }
  // 裸 Plugins 容器（如 Promise.resolve(Plugins)）
  if (/\bPlugins\b/.test(expr) && !/\.\s*Plugins\b/.test(expr)) {
    // 仅当它出现在非属性位置且不跟方法调用时算违规
    const after = expr.replace(/\bPlugins\b/, '');
    if (!/^\s*(?:\?\.)?\.\s*[A-Za-z_$][\w$]*\s*\(/.test(after)) return true;
  }
  return false;
}

/**
 * 分析一个文件：返回 { tainted, fnReturns, containers, asyncRanges } 并收集违规。
 */
function analyzeFile(file, src, root, violations) {
  const code = stripNonCode(src);
  const starts = lineStarts(src);
  const rel = path.relative(root, file).split(path.sep).join('/');
  const report = (idx, msg) => violations.push({ file: rel, line: lineOf(starts, idx), msg });

  // ── 1) 容器变量：`const plugins = window.Capacitor.Plugins || {};` ──
  const containers = new Set();
  {
    // 只认「值就是 Plugins 映射本身」（`.Plugins` 后面不再跟 `.X` / `[...]`），
    // 否则 `const LocalNotifications = cap.Plugins.LocalNotifications` 会把插件变量误当容器。
    const re = /\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*[^;\n]*\.Plugins\b(?!\s*(?:\.|\[))[^;\n]*/g;
    let m;
    while ((m = re.exec(code))) containers.add(m[1]);
  }

  // ── 2) 函数声明体（同步/异步）──────────────────────────────
  const fns = [];
  {
    const re = /\b(async\s+)?function\s+([A-Za-z_$][\w$]*)\s*\(([^)]*)\)\s*\{/g;
    let m;
    while ((m = re.exec(code))) {
      const openIdx = m.index + m[0].length - 1;
      const closeIdx = matchBracket(code, openIdx);
      if (closeIdx === -1) continue;
      fns.push({
        name: m[2], isAsync: !!m[1], params: m[3],
        headerIdx: m.index, bodyStart: openIdx + 1, bodyEnd: closeIdx,
      });
    }
  }

  // ── 3) 迭代到不动点：tainted 变量 & 同步取插件函数 ─────────
  const tainted = new Set();
  const fnReturns = new Set();
  const ctx = { tainted, fnReturns, containers };

  // 已知函数名里的取插件函数（先由函数体 return 推导）
  for (let iter = 0; iter < 10; iter++) {
    let changed = false;
    // 3a) 变量赋值：`X = <pluginish>`（单等号，排除 ==/=>/比较）
    const assignRe = /(^|[^\w$.])([A-Za-z_$][\w$]*)\s*=(?!=|>)\s*([^;\n]+)/g;
    let m;
    while ((m = assignRe.exec(code))) {
      const name = m[2];
      if (name === 'const' || name === 'let' || name === 'var') continue;
      const rhs = m[3].trim();
      if (rhs.startsWith('=')) continue;
      if (isPluginishValue(rhs, ctx) && !tainted.has(name)) {
        tainted.add(name);
        changed = true;
      }
    }
    // 3b) 同步函数：体内有 `return <pluginish>` → 取插件函数
    for (const fn of fns) {
      if (fn.isAsync || fnReturns.has(fn.name)) continue;
      const body = code.slice(fn.bodyStart, fn.bodyEnd);
      const re = /\breturn\b([^;\n]*)/g;
      let r;
      let returnsPlugin = false;
      while ((r = re.exec(body))) {
        if (isPluginishValue(r[1], ctx)) { returnsPlugin = true; break; }
      }
      if (returnsPlugin) { fnReturns.add(fn.name); changed = true; }
    }
    if (!changed) break;
  }
  // 修正：函数参数若在调用点收到插件，也把参数名当持插件变量（尽量保守：只认同文件里明确传入）
  for (const fn of fns) {
    const params = fn.params.split(',').map((s) => s.trim().replace(/[=].*$/, '').trim()).filter(Boolean);
    if (!params.length) continue;
    const callRe = new RegExp(`\\b${esc(fn.name)}\\s*\\(`, 'g');
    let cm;
    while ((cm = callRe.exec(code))) {
      if (cm.index === fn.headerIdx) continue;
      const openIdx = cm.index + cm[0].length - 1;
      const closeIdx = matchBracket(code, openIdx);
      if (closeIdx === -1) continue;
      const argsText = code.slice(openIdx + 1, closeIdx);
      // 简单按顶层逗号分参（数据流保守即可）
      const args = [];
      let depth = 0, cur = '';
      for (const ch of argsText) {
        if ('([{'.includes(ch)) depth++;
        if (')]}'.includes(ch)) depth--;
        if (ch === ',' && depth === 0) { args.push(cur); cur = ''; } else cur += ch;
      }
      if (cur.trim()) args.push(cur);
      args.forEach((a, idx) => {
        const p = params[idx];
        if (p && isWordStart(p) && isPluginishValue(a, ctx)) tainted.add(p);
      });
    }
  }
  function isWordStart(s) { return /^[A-Za-z_$][\w$]*$/.test(s); }

  // ── 4) 违规 A：`await <插件引用>`（不带方法调用）────────────
  {
    const awaitRe = /\bawait\b/g;
    let m;
    while ((m = awaitRe.exec(code))) {
      // 排除 `for await (`
      const before = code.slice(Math.max(0, m.index - 12), m.index);
      if (/\bfor\s+$/.test(before)) continue;
      const idx = m.index;
      // 读后续操作数（到语句分隔/换行结束，允许跨行 `.`/`?.` 连接）
      let i = idx + m[0].length;
      const skipWs = () => { while (i < code.length && /[ \t]/.test(code[i])) i++; };
      skipWs();
      const exprStart = i;
      // 读 primary + 后缀链
      const chain = readChain(code, i);
      if (!chain) continue;
      const expr = code.slice(exprStart, chain.end).trim();
      const kind = classifyChain(chain, ctx);
      if (kind.pluginNoCall) {
        report(idx, `禁止 await 插件代理对象（铁律八）：await ${expr.slice(0, 80)} —— 只能 await 插件方法调用的返回值`);
      }
    }
  }

  // ── 5) 违规 B：async 函数 return 插件 ────────────────────────
  {
    const asyncBodies = [];
    // async function 声明体
    for (const fn of fns) {
      if (fn.isAsync) asyncBodies.push({ start: fn.bodyStart, end: fn.bodyEnd });
    }
    // async 箭头函数（块体 / 表达式体）
    {
      const re = /\basync\s*(?:\(([^)]*)\)|([A-Za-z_$][\w$]*))\s*=>\s*/g;
      let m;
      while ((m = re.exec(code))) {
        const after = m.index + m[0].length;
        if (code[after] === '{') {
          const close = matchBracket(code, after);
          if (close !== -1) asyncBodies.push({ start: after + 1, end: close });
        } else {
          let end = after;
          while (end < code.length && code[end] !== ';' && code[end] !== '\n') end++;
          const expr = code.slice(after, end);
          if (isPluginishValue(expr, ctx)) {
            report(m.index, `禁止 async 箭头函数返回插件代理对象（铁律八）：${expr.trim().slice(0, 80)}`);
          }
        }
      }
    }
    // async 对象/类方法 `async foo(...) {`
    {
      const re = /\basync\s+([A-Za-z_$][\w$]*)\s*\(([^)]*)\)\s*\{/g;
      let m;
      while ((m = re.exec(code))) {
        const open = m.index + m[0].length - 1;
        const close = matchBracket(code, open);
        if (close !== -1) asyncBodies.push({ start: open + 1, end: close });
      }
    }
    for (const bodyRange of asyncBodies) {
      const body = code.slice(bodyRange.start, bodyRange.end);
      const re = /\breturn\b([^;\n]*)/g;
      let r;
      while ((r = re.exec(body))) {
        const expr = r[1].trim();
        if (!expr) continue;
        if (isPluginishValue(expr, ctx)) {
          report(bodyRange.start + r.index,
            `禁止 async 函数返回插件代理对象（铁律八）：return ${expr.slice(0, 80)}`);
        }
      }
    }
  }

  // ── 6) 违规 C：Promise 组合器参数里放插件引用 ───────────────
  {
    const re = /\bPromise\s*\.\s*(resolve|reject|all|allSettled|race|any)\s*\(/g;
    let m;
    while ((m = re.exec(code))) {
      const openIdx = m.index + m[0].length - 1;
      const closeIdx = matchBracket(code, openIdx);
      if (closeIdx === -1) continue;
      const args = code.slice(openIdx + 1, closeIdx);
      const bad = findPluginRefInArgs(args, ctx);
      if (bad) {
        report(m.index, `禁止把插件代理对象放进 Promise.${m[1]}（铁律八）：${bad.slice(0, 80)}`);
      }
    }
  }
  return ctx;
}

/** 读从 pos 开始的成员/调用链，返回 { base, baseIdx, ops:[{type,name?}], end, text } */
function readChain(code, pos) {
  let i = pos;
  const skip = () => { while (i < code.length && /[ \t]/.test(code[i])) i++; };
  // primary
  if (code[i] === '(') {
    const close = matchBracket(code, i);
    if (close === -1) return null;
    // 括号表达式：不深入分析，按非插件处理
    return { base: code.slice(i, close + 1), baseIdx: i, ops: [], end: close + 1, unknown: true };
  }
  if (code[i] === '[') {
    const close = matchBracket(code, i);
    if (close === -1) return null;
    return { base: code.slice(i, close + 1), baseIdx: i, ops: [], end: close + 1, unknown: true };
  }
  const m = /^[A-Za-z_$][\w$]*/.exec(code.slice(i));
  if (!m) return null;
  const base = m[0];
  const baseIdx = i;
  i += base.length;
  const ops = [];
  while (i < code.length) {
    const wsStart = i;
    while (i < code.length && /[ \t]/.test(code[i])) i++;
    if (code[i] === '\n') {
      // 换行后只有跟着 `.` / `?.` 才算延续
      let j = i + 1;
      while (j < code.length && /[ \t]/.test(code[j])) j++;
      if (code[j] === '.' || (code[j] === '?' && code[j + 1] === '.')) {
        i = j;
      } else {
        i = wsStart;
        break;
      }
    }
    if (code[i] === '?' && code[i + 1] === '.') i += 2;
    if (code[i] === '.') {
      i++;
      while (i < code.length && /[ \t]/.test(code[i])) i++;
      const pm = /^[A-Za-z_$][\w$]*/.exec(code.slice(i));
      if (!pm) break;
      ops.push({ type: 'member', name: pm[0] });
      i += pm[0].length;
      continue;
    }
    if (code[i] === '(') {
      const close = matchBracket(code, i);
      if (close === -1) break;
      ops.push({ type: 'call' });
      i = close + 1;
      continue;
    }
    if (code[i] === '[') {
      const close = matchBracket(code, i);
      if (close === -1) break;
      ops.push({ type: 'index' });
      i = close + 1;
      continue;
    }
    break;
  }
  return { base, baseIdx, ops, end: i, text: code.slice(baseIdx, i) };
}

/**
 * 判断 await 的操作数链是否是「裸插件」：
 *   - base 是持插件变量，且第一跳不是「成员 + 调用」（method call）
 *   - base 链含 `.Plugins.X`，且 X 后没有紧跟调用
 *   - base 是容器变量，访问了其成员/索引后没有紧跟调用
 *   - base 是同步取插件函数，调用了它（且后续没有接成员调用）
 */
function classifyChain(chain, ctx) {
  if (chain.unknown) return { pluginNoCall: false };
  const { tainted, fnReturns, containers } = ctx;
  const { base, ops } = chain;
  const isMethodCallAfter = (idx) => (
    ops[idx] && ops[idx].type === 'member' && ops[idx + 1] && ops[idx + 1].type === 'call'
  );
  // 1) base 是取插件函数
  if (fnReturns.has(base)) {
    if (ops[0] && ops[0].type === 'call') {
      // getX() 本身 → 插件；getX().method() → 方法调用（允许）
      const next = ops[1];
      if (!next) return { pluginNoCall: true };
      if (next.type === 'member' && ops[2] && ops[2].type === 'call') return { pluginNoCall: false };
      return { pluginNoCall: true };
    }
    return { pluginNoCall: false };
  }
  // 2) base 是持插件变量
  if (tainted.has(base)) {
    if (!ops.length) return { pluginNoCall: true };
    if (isMethodCallAfter(0)) return { pluginNoCall: false };
    // 取属性 / 非调用访问：可能拿到插件或插件上的非函数成员，不允许直接 await
    return { pluginNoCall: true };
  }
  // 3) base 是容器变量（Plugins 映射）
  if (containers.has(base)) {
    if (!ops.length) return { pluginNoCall: true };
    if (ops[0].type === 'member' || ops[0].type === 'index') {
      // plugins.X.method(...) → 方法调用允许；plugins.X / plugins[name] → 插件
      if (isMethodCallAfter(1)) return { pluginNoCall: false };
      return { pluginNoCall: true };
    }
    return { pluginNoCall: false };
  }
  // 4) 链中出现 `.Plugins.X`
  for (let k = 0; k < ops.length; k++) {
    if (ops[k].type === 'member' && ops[k].name === 'Plugins') {
      const next = ops[k + 1];
      if (!next) return { pluginNoCall: true }; // 就是 Plugins 容器本身
      if (next.type === 'member' || next.type === 'index') {
        if (ops[k + 2] && ops[k + 2].type === 'member' && ops[k + 3] && ops[k + 3].type === 'call') {
          return { pluginNoCall: false };
        }
        // 继续看后面是否有别的方法调用（如 .Plugins.X.method() 已被上面覆盖）
        return { pluginNoCall: true };
      }
    }
  }
  // 5) 裸 Plugins 标识符（Test 反例 `Promise.resolve(Plugins)` 同口径）
  if (base === 'Plugins' && !ops.length) return { pluginNoCall: true };
  return { pluginNoCall: false };
}

/** 在 Promise 组合器参数文本里寻找没有经过方法调用的插件引用 */
function findPluginRefInArgs(args, ctx) {
  const { tainted, fnReturns, containers } = ctx;
  const checkAfter = (idx, len) => {
    const after = args.slice(idx + len);
    // 紧跟 `.method(` / `?.method(` → 方法调用结果，允许
    if (/^\s*(?:\?\.)?\.\s*[A-Za-z_$][\w$]*\s*\(/.test(after)) return true;
    return false;
  };
  // `.Plugins.X` / `.Plugins[...]`
  {
    const re = /\.Plugins\s*(?:\.\s*([A-Za-z_$][\w$]*)|\[\s*([A-Za-z_$][\w$]*|['"`][A-Za-z_$][\w$]*['"`])\s*\])/g;
    let m;
    while ((m = re.exec(args))) {
      if (!checkAfter(m.index, m[0].length)) return m[0];
    }
  }
  // 容器变量属性
  for (const c of containers) {
    const re = new RegExp(`\\b${esc(c)}\\s*(?:\\.\\s*[A-Za-z_$][\\w$]*|\\[[^\\]]*\\])`, 'g');
    let m;
    while ((m = re.exec(args))) {
      if (!checkAfter(m.index, m[0].length)) return m[0];
    }
  }
  // 取插件函数调用
  for (const fn of fnReturns) {
    const re = new RegExp(`\\b${esc(fn)}\\s*\\(`, 'g');
    let m;
    while ((m = re.exec(args))) {
      const open = args.indexOf('(', m.index);
      const close = matchBracket(args, open);
      if (close === -1) continue;
      const len = close - m.index + 1;
      if (!checkAfter(m.index, len)) return m[0].replace(/\s*\($/, '()');
    }
  }
  // 持插件变量
  for (const v of tainted) {
    const re = new RegExp(`(^|[^\\w$.])${esc(v)}\\b`, 'g');
    let m;
    while ((m = re.exec(args))) {
      const at = m.index + m[1].length;
      if (!checkAfter(at, v.length)) return v;
    }
  }
  // 裸 Plugins
  {
    const re = /(^|[^\w$.])Plugins\b/g;
    let m;
    while ((m = re.exec(args))) {
      const at = m.index + m[1].length;
      if (!checkAfter(at, 'Plugins'.length)) return 'Plugins';
    }
  }
  return null;
}

// ── 主流程 ────────────────────────────────────────────────────
const { root } = parseArgs(process.argv.slice(2));
const jsDir = path.join(root, 'public', 'js');
if (!fs.existsSync(jsDir)) {
  console.error(`✗ 找不到目录：${jsDir}`);
  process.exit(2);
}
const files = listJsFiles(jsDir);
const violations = [];
for (const file of files) {
  try {
    analyzeFile(file, fs.readFileSync(file, 'utf8'), root, violations);
  } catch (err) {
    console.error(`✗ 扫描失败：${path.relative(root, file)}: ${err.message}`);
    process.exit(2);
  }
}

if (violations.length > 0) {
  console.error(`\n✗ thenable 插件检查失败：发现 ${violations.length} 处违规（铁律八）\n`);
  for (const v of violations) {
    console.error(`  ${v.file}:${v.line}  ${v.msg}`);
  }
  console.error('\n规则：Capacitor 插件代理对象是 thenable，不能 await（除非 await 方法调用的返回值）、');
  console.error('不能作为 async 函数返回值、不能放进 Promise.resolve/all/...。');
  console.error('详见 docs/lessons/2026-10-02-capacitor-thenable.md 与 AGENTS.md 铁律八。\n');
  process.exit(1);
}
console.log(`✓ thenable 插件检查通过：扫描 ${files.length} 个文件，0 处违规`);
