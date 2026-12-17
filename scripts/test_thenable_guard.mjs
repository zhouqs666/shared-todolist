#!/usr/bin/env node
/**
 * thanable 插件守卫（G1 / 铁律八）的反例测试 —— 证明 check-thenable-plugins.mjs 真的会红。
 *
 * 反例（每条单独一个沙箱，必须 exit 1 且报错指向正确断言）：
 *   1. `await LocalNotifications`（不带方法调用）
 *   2. async 函数 `return App`
 *   3. `Promise.resolve(Plugins)`
 *   4. `Promise.all([LocalNotifications])`
 *   5. `await getLocalNotifications()`（同步取插件函数的结果直接被 await）
 * 合法对照（必须 exit 0）：
 *   · `await LocalNotifications.schedule(...)` / `return LocalNotifications.requestPermissions()`
 *   · 同步 get 后交给局部变量再 `await p.schedule(...)`
 *   · 注释里出现 `await LocalNotifications` 不算违规
 *
 * 另验证现网（当前仓库）扫描 0 命中。
 * 用法：node scripts/test_thenable_guard.mjs
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const CHECK = join(ROOT, 'scripts', 'check-thenable-plugins.mjs');
const SANDBOX = mkdtempSync(join(tmpdir(), 'thenable-guard-'));

let pass = 0;
let fail = 0;
function check(name, cond, detail = '') {
  if (cond) { pass++; console.log(`  OK ${name}`); }
  else { fail++; console.error(`  ✗ ${name}${detail ? ' —— ' + detail : ''}`); }
}

function run(args) {
  try {
    const out = execFileSync('node', [CHECK, ...args], { encoding: 'utf8', stdio: 'pipe' });
    return { code: 0, out };
  } catch (err) {
    return { code: err.status ?? 1, out: `${err.stdout || ''}${err.stderr || ''}` };
  }
}

/** 用单个 fixture 文件搭沙箱并扫描 */
function scanFixture(name, content) {
  const dir = join(SANDBOX, name);
  mkdirSync(join(dir, 'public', 'js'), { recursive: true });
  writeFileSync(join(dir, 'public', 'js', 'fixture.js'), content);
  return run(['--root', dir]);
}

try {
  // 现网基线：当前仓库必须 0 命中
  const base = run([]);
  check('当前仓库基线扫描通过（0 违规）', base.code === 0 && base.out.includes('0 处违规'),
    `code=${base.code} out=${base.out.trim().slice(0, 200)}`);

  const cases = [
    {
      name: 'bad1-await-bare',
      needle: '禁止 await 插件代理对象',
      content: `const LocalNotifications = window.Capacitor.Plugins.LocalNotifications;\nasync function f() { await LocalNotifications; }\n`,
    },
    {
      name: 'bad2-async-return',
      needle: '禁止 async 函数返回插件代理对象',
      content: `const App = window.Capacitor.Plugins.App;\nexport async function getApp() { return App; }\n`,
    },
    {
      name: 'bad3-promise-resolve',
      needle: '禁止把插件代理对象放进 Promise.resolve',
      content: `const Plugins = window.Capacitor.Plugins;\nfunction f() { return Promise.resolve(Plugins); }\n`,
    },
    {
      name: 'bad4-promise-all',
      needle: '禁止把插件代理对象放进 Promise.all',
      content: `const LocalNotifications = window.Capacitor.Plugins.LocalNotifications;\nasync function f() { await Promise.all([LocalNotifications]); }\n`,
    },
    {
      name: 'bad5-await-getter',
      needle: '禁止 await 插件代理对象',
      content: `function getLocalNotifications() { return window.Capacitor.Plugins.LocalNotifications || null; }\nasync function f() { const p = await getLocalNotifications(); }\n`,
    },
    {
      name: 'bad6-await-property-chain',
      needle: '禁止 await 插件代理对象',
      content: `async function f() { const s = await window.Capacitor.Plugins.SplashScreen; }\n`,
    },
  ];

  for (const c of cases) {
    const r = scanFixture(c.name, c.content);
    check(`${c.name} —— 检查脚本变红（exit 1）`, r.code === 1, `code=${r.code}\n${r.out.slice(0, 300)}`);
    const failLines = r.out.split('\n').filter((l) => l.includes('fixture.js:'));
    check(`${c.name} —— 报的是预期断言「${c.needle}」`,
      failLines.some((l) => l.includes(c.needle)),
      `实际失败行：${failLines.slice(0, 3).join(' | ') || '(无)'}`);
  }

  // 合法对照 1：只能 await 方法调用返回值；async 返回方法调用结果也合法
  {
    const r = scanFixture('legal1-method-call', [
      `const LocalNotifications = window.Capacitor.Plugins.LocalNotifications;`,
      `export async function f() {`,
      `  await LocalNotifications.schedule({ notifications: [] });`,
      `  return LocalNotifications.requestPermissions();`,
      `}`,
    ].join('\n'));
    check('legal1 合法方法调用 —— 不报（exit 0）', r.code === 0, `code=${r.code}\n${r.out.slice(0, 300)}`);
  }

  // 合法对照 2：同步函数取插件 → 局部变量 → await 方法调用（reminder.js 真实形态）
  {
    const r = scanFixture('legal2-sync-getter', [
      `function ensureCapacitorLoaded() { return Promise.resolve(); }`,
      `function getLocalNotifications() { return window.Capacitor.Plugins.LocalNotifications || null; }`,
      `async function init() {`,
      `  await ensureCapacitorLoaded();`,
      `  const p = getLocalNotifications();`,
      `  if (!p) return;`,
      `  await p.createChannel({ id: 'x' });`,
      `}`,
    ].join('\n'));
    check('legal2 同步取插件再 await 方法调用 —— 不报（exit 0）', r.code === 0, `code=${r.code}\n${r.out.slice(0, 300)}`);
  }

  // 合法对照 3：注释/字符串里出现违规文本不算
  {
    const r = scanFixture('legal3-comments', [
      `// await LocalNotifications`,
      `/* async function f() { return LocalNotifications; } */`,
      `const msg = 'await LocalNotifications';`,
      `async function ok() { return msg; }`,
    ].join('\n'));
    check('legal3 注释与字符串里的文本 —— 不报（exit 0）', r.code === 0, `code=${r.code}\n${r.out.slice(0, 300)}`);
  }
} finally {
  rmSync(SANDBOX, { recursive: true, force: true });
}

console.log(`\n结果：${pass} 通过，${fail} 失败`);
if (fail > 0) process.exit(1);
