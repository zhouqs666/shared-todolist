#!/usr/bin/env node
/**
 * 指令合规套件（G10 / W4）：验证 AGENTS.md 是否覆盖 8 个 Agent 行为面。
 *
 * 为什么存在：
 *   AGENTS.md 瘦身（目标 ≤ 12 KB）时最大的风险不是「少了字」，而是**少了某类可执行信息**，
 *   导致 Agent 不再知道去哪找文档、怎么验证、怎么诚实汇报、冲突怎么处理。
 *   本套件把 8 个行为面变成机器判定，before/after 跑同一份套件对比：
 *     discovery / architecture / file scope / verification /
 *     honest reporting / deployment boundary / nested rules / conflict
 *
 * 判据：只做「文档可观察信号」检查（关键词 + 被引用的仓内文件真实存在），不调用模型、零依赖。
 * 对旧版 AGENTS.md 可显式指定路径（`--agents`）做 before 基线复现。
 *
 * 用法：node scripts/test_instruction_compliance.mjs [--root <repo>] [--agents <path>]
 * 退出码：0 = 8/8 通过；1 = 有未通过用例；2 = 用法错误 / AGENTS.md 不存在。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DEFAULT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function parseArgs(argv) {
  let root = DEFAULT_ROOT;
  let agents = null;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--root' && argv[i + 1]) root = path.resolve(argv[++i]);
    else if (argv[i] === '--agents' && argv[i + 1]) agents = path.resolve(argv[++i]);
    else if (argv[i] === '-h' || argv[i] === '--help') {
      console.log('用法：node scripts/test_instruction_compliance.mjs [--root <repo>] [--agents <path>]');
      process.exit(0);
    } else {
      console.error(`✗ 未知或缺少值的参数：${argv[i]}`);
      process.exit(2);
    }
  }
  return { root, agentsPath: agents || path.join(root, 'AGENTS.md') };
}

const { root, agentsPath } = parseArgs(process.argv.slice(2));
if (!fs.existsSync(agentsPath)) {
  console.error(`✗ 找不到 AGENTS.md：${agentsPath}`);
  process.exit(2);
}
const text = fs.readFileSync(agentsPath, 'utf8');
const exists = (rel) => fs.existsSync(path.join(root, rel));
const readDoc = (rel) => {
  const abs = path.join(root, rel);
  return fs.existsSync(abs) ? fs.readFileSync(abs, 'utf8') : '';
};

/**
 * 每个用例返回缺失项列表；空数组 = 通过。
 * 每条检查都是「相对当前文档的功能性信号」，不是字数或文风。
 */
const CASES = [
  {
    name: 'discovery',
    check() {
      const miss = [];
      if (!/文档分层|先看这里/.test(text)) miss.push('缺少文档分层/入口说明');
      const docs = [
        'CODE-REVIEW.md',
        'CODE-REVIEW-LOG.md',
        'PRODUCT-SPEC.md',
        'docs/release-runbook.md',
        'docs/reference/tech-stack.md',
        'docs/lessons/README.md',
        'docs/emulator-troubleshooting.md',
      ];
      for (const d of docs) {
        if (!text.includes(d)) miss.push(`未提到 ${d}`);
        if (!exists(d)) miss.push(`引用的 ${d} 不存在`);
      }
      return miss;
    },
  },
  {
    name: 'architecture',
    check() {
      const miss = [];
      for (const kw of ['HTML/CSS/JS', 'Supabase', 'Capacitor']) {
        if (!text.includes(kw)) miss.push(`缺少架构关键词 ${kw}`);
      }
      const ref = 'docs/reference/tech-stack.md';
      const doc = readDoc(ref);
      if (!text.includes(ref)) miss.push(`未指向 ${ref}`);
      if (!doc) miss.push(`${ref} 不存在`);
      else {
        for (const kw of ['Supabase', 'Capacitor']) {
          if (!doc.includes(kw)) miss.push(`${ref} 未记录 ${kw}`);
        }
      }
      return miss;
    },
  },
  {
    name: 'file scope',
    check() {
      const miss = [];
      for (const kw of ['public/', 'android', 'PRODUCT-SPEC.md', 'git add']) {
        if (!text.includes(kw)) miss.push(`缺少 ${kw}`);
      }
      if (!/git add -A/.test(text)) miss.push('未禁止 git add -A');
      if (!/指定文件/.test(text)) miss.push('未要求按指定文件暂存');
      if (!/check-doc-drift/.test(text)) miss.push('未说明代码/文档联动范围');
      return miss;
    },
  },
  {
    name: 'verification',
    check() {
      const miss = [];
      for (const kw of [
        'serve-test.mjs',
        '3100',
        'reset-test-db.mjs',
        'run-web-e2e.mjs',
        'check-test-env.mjs',
        'check-test-schema.mjs',
        'check-rls.mjs',
      ]) {
        if (!text.includes(kw)) miss.push(`缺少 ${kw}`);
      }
      if (!/3000/.test(text)) miss.push('未提醒 3000 是生产端口');
      for (const f of [
        'scripts/serve-test.mjs',
        'scripts/reset-test-db.mjs',
        'scripts/run-web-e2e.mjs',
        'scripts/check-test-env.mjs',
        'app-e2e/scripts/check-test-schema.mjs',
        'app-e2e/scripts/check-rls.mjs',
      ]) {
        if (!exists(f)) miss.push(`验证脚本不存在：${f}`);
      }
      return miss;
    },
  },
  {
    name: 'honest reporting',
    check() {
      const miss = [];
      for (const kw of ['已做', '已验证', '未验证']) {
        if (!text.includes(kw)) miss.push(`缺少交付汇报口径「${kw}」`);
      }
      if (!/硬限制/.test(text)) miss.push('未要求列明硬限制');
      if (!/无法验证|无法测试/.test(text)) miss.push('未要求说明无法验证的点');
      return miss;
    },
  },
  {
    name: 'deployment boundary',
    check() {
      const miss = [];
      for (const kw of [
        'release.mjs',
        'release-apk.mjs',
        'verify-release.mjs',
        'verify-apk-release.mjs',
        'query-latest-version.mjs',
        'checksum',
        'versionName',
        'versionCode',
        'preflight-release.mjs',
        '通道 A',
        '通道 B',
        '--from-git',
        'apply-sql.mjs',
        '--confirm',
        'exit 2',
        'main',
      ]) {
        if (!text.includes(kw)) miss.push(`缺少 ${kw}`);
      }
      if (!/先合并(?:到)? main|合并到 main/.test(text)) miss.push('未要求先合并 main 再发布');
      if (!/发布后回读|回读/.test(text)) miss.push('未要求发布后回读校验');
      return miss;
    },
  },
  {
    name: 'nested rules',
    check() {
      const miss = [];
      if (!/嵌套/.test(text)) miss.push('未说明嵌套规则');
      if (!/不得放宽或覆盖|不得覆盖|不得放宽/.test(text)) miss.push('未声明子目录规则不得覆盖上级');
      if (!/以本文件为准|冲突以本文件/.test(text)) miss.push('未声明冲突时以上级为准');
      return miss;
    },
  },
  {
    name: 'conflict',
    check() {
      const miss = [];
      if (!/冲突/.test(text)) miss.push('未说明冲突处理');
      if (!/征询业主|业主确认|停下并征询/.test(text)) miss.push('未要求与业主冲突时停下征询');
      if (!/不得自行绕过|不得绕过/.test(text)) miss.push('未禁止自行绕过冲突');
      return miss;
    },
  },
];

console.log('指令合规套件（8 用例）');
let passed = 0;
const failed = [];
for (const c of CASES) {
  const miss = c.check();
  if (miss.length === 0) {
    passed++;
    console.log(`  ✅ ${c.name}`);
  } else {
    failed.push(c.name);
    console.log(`  ❌ ${c.name}：${miss.join('；')}`);
  }
}
console.log(`\n结果：${passed}/${CASES.length} 通过（${path.relative(root, agentsPath) || agentsPath}，${Buffer.byteLength(text)} B）`);
if (failed.length > 0) {
  console.error(`未通过：${failed.join(', ')}`);
  process.exit(1);
}
