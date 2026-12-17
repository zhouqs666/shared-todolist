#!/usr/bin/env node
/**
 * 从单一 schema（scripts/_lib-e2e-env-schema.mjs）生成 / 校验 E2E 环境文件（P1-7）。
 *
 * 用法：
 *   node scripts/generate-e2e-env.mjs --example [path]          # 写入模板（默认 app-e2e/.env.test.example）
 *   node scripts/generate-e2e-env.mjs --example [path] --check  # 只校验模板与 schema 逐字一致（漂移 exit 1）
 *   node scripts/generate-e2e-env.mjs --out <path>              # 从当前进程 env 生成 .env.test（缺键/空值 fail-closed）
 *
 * 安全约束：
 *   · `--out` 只从 env 读取凭证，缺任何键都 exit 1 且**不落盘**（避免半份 .env.test 让 CI 跑到一半才挂）；
 *   · 输出只打印键名与数量，**绝不打印凭证值**；文件权限 0600。
 *
 * 退出码：0 = 成功 / 校验通过；1 = 校验失败 / 缺键；2 = 用法错误。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  E2E_ENV_EXAMPLE_PATH,
  E2E_ENV_KEYS,
  renderEnvFile,
  renderExampleFile,
} from './_lib-e2e-env-schema.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function usage(msg) {
  if (msg) console.error(`✗ ${msg}`);
  console.error('用法：');
  console.error('  node scripts/generate-e2e-env.mjs --example [path] [--check]');
  console.error('  node scripts/generate-e2e-env.mjs --out <path>');
  process.exit(2);
}

function parseArgs(argv) {
  let example = null;
  let exampleExplicit = false;
  let check = false;
  let out = null;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--check') {
      check = true;
    } else if (arg === '--example') {
      if (example !== null) usage('--example 只能出现一次');
      const next = argv[i + 1];
      if (next && !next.startsWith('--')) {
        example = path.resolve(process.cwd(), next);
        exampleExplicit = true;
        i++;
      } else {
        example = path.join(ROOT, E2E_ENV_EXAMPLE_PATH);
      }
    } else if (arg === '--out') {
      const next = argv[i + 1];
      if (!next || next.startsWith('--')) usage('--out 缺少路径');
      out = path.resolve(process.cwd(), next);
      i++;
    } else if (arg === '-h' || arg === '--help') {
      console.log('用法：node scripts/generate-e2e-env.mjs --example [path] [--check] | --out <path>');
      process.exit(0);
    } else {
      usage(`未知或缺少值的参数：${arg}`);
    }
  }
  if (example !== null && out !== null) usage('--example 与 --out 不能同时使用');
  if (example === null && out === null) usage('需要 --example 或 --out');
  if (check && out !== null) usage('--check 仅用于 --example');
  return { example, exampleExplicit, check, out };
}

const { example, exampleExplicit, check, out } = parseArgs(process.argv.slice(2));

if (example !== null) {
  const expected = renderExampleFile();
  const rel = path.relative(process.cwd(), example) || example;
  if (check) {
    let actual = null;
    try { actual = fs.readFileSync(example, 'utf8'); } catch { actual = null; }
    if (actual === null) {
      console.error(`✗ 找不到模板文件：${rel}`);
      process.exit(1);
    }
    if (actual !== expected) {
      console.error(`✗ 模板与 schema 不一致：${rel}`);
      console.error('  修复：node scripts/generate-e2e-env.mjs --example app-e2e/.env.test.example');
      process.exit(1);
    }
    console.log(`✓ ${rel} 与 schema 一致（${E2E_ENV_KEYS.length} 个键）`);
    process.exit(0);
  }
  fs.mkdirSync(path.dirname(example), { recursive: true });
  fs.writeFileSync(example, expected);
  const note = exampleExplicit ? '' : '（默认路径）';
  console.log(`✓ 已生成 ${rel}${note}：${E2E_ENV_KEYS.length} 个键（来自 scripts/_lib-e2e-env-schema.mjs）`);
  process.exit(0);
}

// --out：从进程 env 生成 .env.test
const rendered = renderEnvFile(process.env);
if (!rendered.ok) {
  if (rendered.missing.length) {
    console.error(`::error::缺少 E2E 环境变量：${rendered.missing.join(', ')}（已 fail-closed，未写入 .env.test）`);
    console.error(`✗ 缺少 E2E 环境变量：${rendered.missing.join(', ')}`);
  }
  if (rendered.invalid.length) {
    console.error(`::error::E2E 环境变量含换行符：${rendered.invalid.join(', ')}（已 fail-closed，未写入 .env.test）`);
    console.error(`✗ E2E 环境变量含换行符：${rendered.invalid.join(', ')}`);
  }
  process.exit(1);
}
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, rendered.content, { mode: 0o600 });
try { fs.chmodSync(out, 0o600); } catch {}
const relOut = path.relative(process.cwd(), out) || out;
console.log(`✓ 已生成 ${relOut}：${E2E_ENV_KEYS.length} 个键（来自 schema；值未打印）`);
