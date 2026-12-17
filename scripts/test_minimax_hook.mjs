#!/usr/bin/env node
/**
 * 项目级 Hook（G8 / 铁律一）反例 + 集成测试。
 *
 * 验证两件事：
 *   1. `.minimax/hooks.json` 是合法配置：PreToolUse、matcher 含 bash、handler 为 command、
 *      name ≤ 64 字、timeout 为 1–10 的整数、command 指向存在的项目内脚本、文件 ≤ 256 KiB。
 *   2. 按 Hook 运行方式（/bin/sh -c <command>，cwd = 仓库根，stdin 喂 JSON）真实执行：
 *      · 写生产数据的命令 → exit 2 且 stderr 指向铁律一；
 *        curl 写方法（-X POST/PATCH/PUT/DELETE、-d/--json/-F/-T）、apply-sql prod+--apply、
 *        psql、supabase db（含 npx / PGPASSWORD 前缀 / 复合命令 / bash -c 嵌套）
 *      · 只读命令 → exit 0 且无拒绝输出；
 *        GET curl / -I / -G 带数据、apply-sql test 或 prod 无 --apply、psql --version、
 *        supabase status、which psql、echo "curl -X POST"、git status 等
 *      · 异常 fail-open → exit 0：空 stdin / 非法 JSON / 非 bash 工具 / 缺 command
 *      · 拦截日志写入 ${MINIMAX_HOOKS_DATA}/prod-write-guard.log（只含元信息与原因）
 *
 * 用法：node scripts/test_minimax_hook.mjs
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const HOOKS_JSON = join(ROOT, '.minimax', 'hooks.json');

let pass = 0;
let fail = 0;
function check(name, cond, detail = '') {
  if (cond) { pass++; console.log(`  OK ${name}`); }
  else { fail++; console.error(`  ✗ ${name}${detail ? ' —— ' + detail : ''}`); }
}

let COMMAND = '';
function runHook(payload, envExtra = {}) {
  const input = typeof payload === 'string' ? payload : JSON.stringify(payload);
  const r = spawnSync('/bin/sh', ['-c', COMMAND], {
    cwd: ROOT,
    env: { ...process.env, MINIMAX_HOOKS_DATA: '', ...envExtra },
    input,
    encoding: 'utf8',
    timeout: 10000,
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  return { code: r.status === null ? -1 : r.status, out: `${r.stdout || ''}${r.stderr || ''}` };
}
function bashPayload(command) {
  return {
    hook_event_name: 'PreToolUse',
    session_id: 'test-session',
    cwd: ROOT,
    tool_name: 'bash',
    tool_input: { command },
  };
}
function expectDeny(command) {
  const r = runHook(bashPayload(command));
  check(`拦截：${command}`, r.code === 2 && r.out.includes('铁律一 Hook') && r.out.includes('已拦截'),
    `code=${r.code}\n${r.out.slice(0, 400)}`);
}
function expectAllow(command) {
  const r = runHook(bashPayload(command));
  check(`放行：${command}`, r.code === 0 && !r.out.includes('已拦截'),
    `code=${r.code}\n${r.out.slice(0, 400)}`);
}

const LOG_DIR = mkdtempSync(join(tmpdir(), 'minimax-hook-logs-'));
try {
  // ── 1. hooks.json 结构与引用 ──
  check('.minimax/hooks.json 存在', existsSync(HOOKS_JSON));
  const size = statSync(HOOKS_JSON).size;
  check('hooks.json ≤ 256 KiB', size <= 256 * 1024, `${size} B`);
  let cfg = null;
  let parseErr = '';
  try { cfg = JSON.parse(readFileSync(HOOKS_JSON, 'utf8')); } catch (e) { parseErr = String(e.message || e); }
  check('hooks.json 是合法 JSON', cfg !== null, parseErr);
  const groups = cfg?.hooks?.PreToolUse;
  check('hooks.PreToolUse 是数组', Array.isArray(groups), JSON.stringify(cfg && Object.keys(cfg)));
  const group = Array.isArray(groups) ? groups.find((g) => typeof g?.matcher === 'string' && g.matcher.split('|').includes('bash')) : null;
  check('存在 matcher 含 bash 的 PreToolUse 组', Boolean(group), JSON.stringify(groups));
  const handler = group?.hooks?.[0];
  check('handler.type === "command"', handler?.type === 'command', JSON.stringify(handler));
  check('handler.command 非空', typeof handler?.command === 'string' && handler.command.trim().length > 0, JSON.stringify(handler));
  check('handler.name 非空且 ≤ 64 字', typeof handler?.name === 'string' && handler.name.length > 0 && handler.name.length <= 64,
    handler?.name ? `${handler.name.length} 字` : 'missing');
  check('handler.timeout 为 1–10 的整数', Number.isInteger(handler?.timeout) && handler.timeout >= 1 && handler.timeout <= 10,
    String(handler?.timeout));
  COMMAND = handler?.command || '';
  const mPath = COMMAND.match(/(\.minimax\/hooks\/[A-Za-z0-9._-]+\.mjs)/);
  check('command 引用了 .minimax/hooks/ 下的脚本且文件存在',
    Boolean(mPath) && existsSync(join(ROOT, mPath[1])), COMMAND);

  // ── 2. 反例红：写生产命令 → exit 2 ──
  expectDeny("curl https://api.example.com/x -X POST -d '{}'");
  expectDeny("curl -X PATCH https://api.example.com/items/1 -H 'X: y'");
  expectDeny('curl -XPUT --data-raw x https://api.example.com/x');
  expectDeny('curl --request DELETE https://api.example.com/x');
  expectDeny("curl -d 'a=1' https://api.example.com/x");
  expectDeny("curl --json '{}' https://api.example.com/x");
  expectDeny("curl -F 'file=@a.txt' https://api.example.com/x");
  expectDeny('curl -T file.txt https://api.example.com/x');
  expectDeny('node scripts/apply-sql.mjs supabase/migration-x.sql --project prod --apply --confirm migration-x.sql');
  expectDeny('node scripts/apply-sql.mjs supabase/migration-x.sql --apply --project=prod --confirm migration-x.sql');
  expectDeny('psql "postgres://u:p@db.example.com/postgres" -c "DELETE FROM todos"');
  expectDeny('PGPASSWORD=secret psql -h db.example.com -U postgres');
  expectDeny('supabase db push');
  expectDeny('npx -y supabase db reset');
  expectDeny('pnpm dlx supabase db push');
  expectDeny('echo hi && curl -X POST https://api.example.com/x -d "{}"');
  expectDeny("bash -c 'curl -X POST https://api.example.com/x'");
  expectDeny('sudo -u postgres psql -c "select 1"');

  // ── 3. 正向放行：只读 / 测试库 / 非命令位置 → exit 0 ──
  expectAllow('curl https://api.example.com/health');
  expectAllow('curl -sS -X GET https://api.example.com/items?x=1');
  expectAllow('curl -I https://api.example.com/');
  expectAllow("curl -G -d 'page=1' https://api.example.com/search");
  expectAllow('node scripts/apply-sql.mjs supabase/migration-x.sql --project test --apply');
  expectAllow('node scripts/apply-sql.mjs supabase/migration-x.sql --project test --apply --confirm migration-x.sql');
  expectAllow('node scripts/apply-sql.mjs supabase/migration-x.sql --project prod');
  expectAllow('psql --version');
  expectAllow('supabase status');
  expectAllow('which psql');
  expectAllow('echo "curl -X POST https://api.example.com"');
  expectAllow('git status --short');
  expectAllow('node scripts/release.mjs 9.9.9 --dry-run');

  // ── 4. 异常 fail-open → exit 0 ──
  {
    const empty = runHook('');
    check('空 stdin → fail-open exit 0', empty.code === 0 && !empty.out.includes('已拦截'), `code=${empty.code}\n${empty.out.slice(0, 200)}`);
    const bad = runHook('{not json');
    check('非法 JSON → fail-open exit 0', bad.code === 0 && !bad.out.includes('已拦截'), `code=${bad.code}\n${bad.out.slice(0, 200)}`);
    const nonBash = runHook({ hook_event_name: 'PreToolUse', tool_name: 'read', tool_input: { command: 'curl -X DELETE https://x' } });
    check('非 bash 工具 → 放行 exit 0', nonBash.code === 0 && !nonBash.out.includes('已拦截'), `code=${nonBash.code}`);
    const noCmd = runHook({ hook_event_name: 'PreToolUse', tool_name: 'bash', tool_input: {} });
    check('缺 tool_input.command → fail-open exit 0', noCmd.code === 0 && !noCmd.out.includes('已拦截'), `code=${noCmd.code}`);
  }

  // ── 5. 拦截日志落 ${MINIMAX_HOOKS_DATA} ──
  {
    const r = runHook(bashPayload('psql -h db.example.com'), { MINIMAX_HOOKS_DATA: LOG_DIR });
    const logPath = join(LOG_DIR, 'prod-write-guard.log');
    check('拦截请求 + 设置 MINIMAX_HOOKS_DATA → 写入日志文件', r.code === 2 && existsSync(logPath), `code=${r.code} exists=${existsSync(logPath)}`);
    let line = null;
    try { line = JSON.parse(readFileSync(logPath, 'utf8').trim().split('\n').pop()); } catch {}
    check('日志含 decision/rule/reason/session_id', line?.decision === 'blocked' && line?.rule === 'iron-law-1'
      && typeof line?.reason === 'string' && line.reason.includes('psql') && line?.session_id === 'test-session',
      JSON.stringify(line));
    check('日志只含元信息字段（不落命令正文/参数）',
      JSON.stringify(Object.keys(line || {}).sort()) === JSON.stringify(['decision', 'event', 'reason', 'rule', 'session_id', 'ts'])
        && !JSON.stringify(line || {}).includes('psql -h'),
      JSON.stringify(line));
    const allowR = runHook(bashPayload('curl https://api.example.com/health'), { MINIMAX_HOOKS_DATA: LOG_DIR });
    const countAfter = readFileSync(logPath, 'utf8').trim().split('\n').length;
    check('放行请求不写日志', allowR.code === 0 && countAfter === 1, `count=${countAfter}`);
  }
} finally {
  rmSync(LOG_DIR, { recursive: true, force: true });
}

console.log(`\n结果：${pass} 通过，${fail} 失败`);
if (fail > 0) process.exit(1);
