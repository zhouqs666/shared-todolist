#!/usr/bin/env node
/**
 * 指令预算检查（G7 / 铁律四 + AGENTS.md 加载预算）
 *
 * 为什么存在：
 *   AGENTS.md 每次会话注入给 Agent，但存在**加载预算 32,768 B**——超出部分会被静默截断
 *   （基线实测 42,902 B 时第 404 行起 88 行默认不可见，铁律八/九后半段等于没有）。
 *   同时，指令里引用的仓内文件一旦被移动/删除，Agent 会照着失效路径去找——文档漂移。
 *
 * 规则（两条硬红线）：
 *   ① 大小：`AGENTS.md` 字节数 > 32,768 B → 违规。
 *      （≤ 32,768 但 > 12,288 B 只打印「超过瘦身目标」警告，不阻断）
 *   ② 引用路径必须存在：解析 `AGENTS.md` 的
 *      · Markdown 链接/图片 `[text](path)`：仓内相对路径 → 必须存在
 *        （跳过 http(s)/mailto 等协议、`#anchor`、站点绝对路径 `/...`、含通配符的）
 *      · 反引号行内代码 `` `path` ``：以仓内顶层目录开头的路径 token
 *        （scripts/ docs/ public/ supabase/ android/ app-e2e/ admin/ .github/ .minimax/ tests/）
 *        → 去掉 `:行号`、`#anchor` 后必须存在；含通配符/占位符/空格的跳过
 *      · 围栏代码块（``` / ~~~）内的文本不参与引用解析（命令示例不是路径引用）
 *
 * 用法：node scripts/check-instructions-budget.mjs [--root <repo>]
 * 退出码：0 = 通过（可带超目标警告）；1 = 有违规；2 = 用法错误 / 找不到 AGENTS.md。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const MAX_BYTES = 32768;
const TARGET_BYTES = 12288;
const DEFAULT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PATH_TOKEN_RE = /^(?:scripts|docs|public|supabase|android|app-e2e|admin|\.github|\.minimax|tests)\/\S+$/;

function parseArgs(argv) {
  let root = DEFAULT_ROOT;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--root' && argv[i + 1]) root = path.resolve(argv[++i]);
    else if (argv[i] === '-h' || argv[i] === '--help') {
      console.log('用法：node scripts/check-instructions-budget.mjs [--root <repo>]');
      process.exit(0);
    } else {
      console.error(`✗ 未知或缺少值的参数：${argv[i]}`);
      process.exit(2);
    }
  }
  return { root };
}

/** @returns {{raw:string, rel:string, line:number, kind:string}[]} */
function collectRefs(text) {
  const refs = [];
  const lines = text.split('\n');
  let inFence = false;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^\s*(?:```|~~~)/.test(line)) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;

    // Markdown 链接 / 图片
    const linkRe = /!?\[[^\]]*\]\(([^)]+)\)/g;
    let m;
    while ((m = linkRe.exec(line))) {
      let target = m[1].trim().split(/\s+/)[0] || '';
      if (target.startsWith('<') && target.endsWith('>')) target = target.slice(1, -1);
      if (!target) continue;
      if (/^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i.test(target)) continue; // 外部 URL / mailto / 锚点
      if (target.startsWith('/')) continue; // 站点绝对路径，不是仓内相对路径
      const clean = target.replace(/[?#].*$/, '');
      if (!clean || /[*?{}<>|]/.test(clean)) continue;
      refs.push({ raw: target, rel: clean, line: i + 1, kind: 'Markdown 链接' });
    }

    // 反引号行内代码中的仓内路径
    const codeRe = /`([^`\n]+)`/g;
    while ((m = codeRe.exec(line))) {
      let tok = m[1].trim();
      if (!PATH_TOKEN_RE.test(tok)) continue;
      if (/[*?{}<>$|\\,;'"]/.test(tok)) continue; // 通配符 / 模板 / 占位符
      tok = tok.replace(/:\d+(?:-\d+)?$/, '').replace(/#.*$/, '');
      if (!tok || tok.endsWith(':')) continue;
      refs.push({ raw: m[1].trim(), rel: tok, line: i + 1, kind: '反引号路径' });
    }
  }
  return refs;
}

const { root } = parseArgs(process.argv.slice(2));
const agentsPath = path.join(root, 'AGENTS.md');
if (!fs.existsSync(agentsPath)) {
  console.error(`✗ 找不到 AGENTS.md：${agentsPath}`);
  process.exit(2);
}

const buf = fs.readFileSync(agentsPath);
const size = buf.length;
const text = buf.toString('utf8');
const violations = [];

if (size > MAX_BYTES) {
  violations.push(`AGENTS.md 超加载预算：${size} B > ${MAX_BYTES} B（超出 ${size - MAX_BYTES} B；超出部分默认不可见）`);
}

const refs = collectRefs(text);
const missing = new Map(); // rel -> { lines:Set<number>, kinds:Set<string> }
for (const ref of refs) {
  const abs = path.resolve(root, ref.rel);
  if (fs.existsSync(abs)) continue;
  if (!missing.has(ref.rel)) missing.set(ref.rel, { lines: new Set(), kinds: new Set() });
  const ent = missing.get(ref.rel);
  ent.lines.add(ref.line);
  ent.kinds.add(ref.kind);
}
for (const [rel, info] of missing) {
  violations.push(`第 ${[...info.lines].sort((a, b) => a - b).join('、')} 行：${[...info.kinds].join('/')}引用的仓内路径不存在：${rel}`);
}

if (violations.length > 0) {
  console.error(`\n✗ 指令预算检查失败（铁律四）：${violations.length} 项违规\n`);
  for (const v of violations) console.error(`  · ${v}`);
  console.error('\n规则：AGENTS.md ≤ 32,768 B 加载预算；正文引用的仓内路径必须存在（Markdown 链接 + 反引号仓内路径）。');
  process.exit(1);
}

if (size > TARGET_BYTES) {
  console.log(`  ⚠️ 超过瘦身目标 12,288 B（当前 ${size} B；硬上限 32,768 B）`);
}
console.log(`✓ 指令预算检查通过：AGENTS.md ${size} B / ${MAX_BYTES} B；引用仓内路径 ${refs.length} 处全部存在`);
