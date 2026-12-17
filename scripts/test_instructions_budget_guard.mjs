#!/usr/bin/env node
/**
 * 指令预算检查（G7 / 铁律四）反例 + 集成测试。
 *
 * 沙箱：临时目录（非 git）+ 真实脚本 `--root <沙箱>`。
 * 断言：
 *   · 合法小文档（链接/锚点/外部 URL/通配符/模板/命令示例/反引号路径）→ exit 0
 *   · 字节边界：恰好 32,768 B 通过；32,769 B → exit 1 且指出超预算与超出字节数
 *   · 12,288 < size ≤ 32,768 → exit 0 但打印超瘦身目标警告
 *   · Markdown 链接指向不存在的仓内路径 → exit 1 且带行号 / 路径
 *   · 反引号仓内路径不存在 → exit 1 且列出路径
 *   · 围栏代码块内的假路径不参与解析 → exit 0
 *   · 反引号路径带 `:行号` / `#anchor` 仍能解析（存在则通过）
 *   · 找不到 AGENTS.md / 未知参数 → exit 2
 *
 * 用法：node scripts/test_instructions_budget_guard.mjs
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SCRIPT = join(ROOT, 'scripts', 'check-instructions-budget.mjs');
const SANDBOX = mkdtempSync(join(tmpdir(), 'instructions-budget-'));

let pass = 0;
let fail = 0;
function check(name, cond, detail = '') {
  if (cond) { pass++; console.log(`  OK ${name}`); }
  else { fail++; console.error(`  ✗ ${name}${detail ? ' —— ' + detail : ''}`); }
}

function run(args = ['--root', SANDBOX]) {
  const r = spawnSync(process.execPath, [SCRIPT, ...args], {
    encoding: 'utf8',
    timeout: 15000,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  return { code: r.status === null ? -1 : r.status, out: `${r.stdout || ''}${r.stderr || ''}` };
}

function writeAgents(content) {
  writeFileSync(join(SANDBOX, 'AGENTS.md'), content);
}

const BASE = [
  '# Rules',
  'See [a](docs/a.md) and [b anchored](docs/lessons/b.md#sec) and [ext](https://example.com/x).',
  'Read `scripts/release.mjs` and `scripts/release.mjs:12`; ignore `scripts/test_*.py`,',
  '`node scripts/release.mjs <版本号>`, `docs/${name}.md`, `scripts/_debug-*.mjs`.',
  '',
].join('\n');

function padToBytes(n) {
  const baseBytes = Buffer.byteLength(BASE, 'utf8');
  if (n < baseBytes) throw new Error('padToBytes 目标过小');
  return BASE + 'a'.repeat(n - baseBytes);
}

try {
  // 沙箱文件（供引用存在性判定）
  mkdirSync(join(SANDBOX, 'docs', 'lessons'), { recursive: true });
  mkdirSync(join(SANDBOX, 'scripts'), { recursive: true });
  writeFileSync(join(SANDBOX, 'docs', 'a.md'), '# a\n');
  writeFileSync(join(SANDBOX, 'docs', 'lessons', 'b.md'), '# b\n');
  writeFileSync(join(SANDBOX, 'scripts', 'release.mjs'), '// stub\n');

  // ── 1. 合法文档 → 通过 ──
  {
    writeAgents(BASE);
    const r = run();
    check('合法小文档（链接/锚点/外链/通配符/模板/命令/反引号路径）→ exit 0',
      r.code === 0 && r.out.includes('指令预算检查通过'),
      `code=${r.code}\n${r.out.slice(0, 600)}`);
    check('通过输出包含字节数与引用计数', /AGENTS\.md \d+ B \/ 32768 B/.test(r.out) && r.out.includes('引用仓内路径'), r.out.slice(0, 400));
  }

  // ── 2. 字节边界：32768 通过；32769 红 ──
  {
    writeAgents(padToBytes(32768));
    const ok = run();
    check('恰好 32,768 B → exit 0（边界不误杀）',
      ok.code === 0 && ok.out.includes('越过') === false && ok.out.includes('32768 B'),
      `code=${ok.code}\n${ok.out.slice(0, 500)}`);
    check('超过 12,288 B 时打印超瘦身目标警告（不阻断）',
      ok.out.includes('超过瘦身目标') && ok.out.includes('12288') === false && ok.out.includes('12,288'),
      ok.out.slice(0, 400));

    writeAgents(padToBytes(32769));
    const bad = run();
    check('32,769 B → exit 1 且指出超加载预算与超出 1 B',
      bad.code === 1 && bad.out.includes('超加载预算') && bad.out.includes('32769') && bad.out.includes('32768') && bad.out.includes('超出 1 B'),
      `code=${bad.code}\n${bad.out.slice(0, 600)}`);
  }

  // ── 3. 链接不存在 → 红，带行号与路径 ──
  {
    writeAgents(BASE + '[missing](docs/missing.md)\n');
    const r = run();
    check('Markdown 链接指向不存在的仓内路径 → exit 1',
      r.code === 1 && r.out.includes('docs/missing.md') && r.out.includes('Markdown 链接') && /第 \d+ 行/.test(r.out),
      `code=${r.code}\n${r.out.slice(0, 700)}`);
    check('违规提示指向引用路径存在性规则', r.out.includes('引用的仓内路径不存在'), r.out.slice(0, 500));
  }

  // ── 4. 反引号仓内路径不存在 → 红 ──
  {
    writeAgents(BASE + 'Run `scripts/does-not-exist.mjs` now.\n');
    const r = run();
    check('反引号仓内路径不存在 → exit 1 且列出路径',
      r.code === 1 && r.out.includes('scripts/does-not-exist.mjs') && r.out.includes('反引号路径'),
      `code=${r.code}\n${r.out.slice(0, 700)}`);
  }

  // ── 5. 围栏代码块内的假路径不参与解析 → 绿 ──
  {
    writeAgents(`${BASE}\n\`\`\`bash\nsee \`scripts/missing-inside-fence.mjs\`\n[bad](docs/also-missing.md)\n\`\`\`\n`);
    const r = run();
    check('围栏代码块内假路径/链接被忽略 → exit 0',
      r.code === 0 && r.out.includes('指令预算检查通过'),
      `code=${r.code}\n${r.out.slice(0, 600)}`);
  }

  // ── 6. 找不到 AGENTS.md / 未知参数 → exit 2 ──
  {
    rmSync(join(SANDBOX, 'AGENTS.md'));
    const r = run();
    check('找不到 AGENTS.md → exit 2 且提示路径',
      r.code === 2 && r.out.includes('找不到 AGENTS.md'),
      `code=${r.code}\n${r.out.slice(0, 400)}`);
    const u = run(['--bogus']);
    check('未知参数 → exit 2', u.code === 2 && u.out.includes('未知或缺少值的参数'),
      `code=${u.code}\n${u.out.slice(0, 400)}`);
    const h = run(['--help']);
    check('--help → exit 0 且打印用法', h.code === 0 && h.out.includes('用法：node scripts/check-instructions-budget.mjs'),
      `code=${h.code}\n${h.out.slice(0, 300)}`);
  }
} finally {
  rmSync(SANDBOX, { recursive: true, force: true });
}

console.log(`\n结果：${pass} 通过，${fail} 失败`);
if (fail > 0) process.exit(1);
