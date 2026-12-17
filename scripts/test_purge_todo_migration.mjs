#!/usr/bin/env node
/**
 * 铁律九 · W5 阶段①：purge_todo RPC 迁移回归测试（零凭据，PGlite 真 Postgres，进 CI）
 *
 * 验证三件事：
 *   ① 静态一致性：migration up / schema.sql / test-db-schema-sync.sql 的
 *      purge_todo 函数定义逐字一致（归一化空白），down 文件存在且是幂等 DROP。
 *   ② 行为：只允许删「已软删」的单条 todos；活跃待办被拒（TODO_NOT_SOFT_DELETED）；
 *      不存在返回 false（幂等）；NULL 拒绝；阶段①不改策略（直接 DELETE 仍可用 = expand）。
 *   ③ 权限：PUBLIC/anon 不可执行，authenticated/service_role 可执行。
 *      幂等：up 跑两遍、down 跑两遍、down 后函数消失。
 *
 * 用法：node scripts/test_purge_todo_migration.mjs
 * 退出码：0 = 全绿；1 = 有断言失败
 */
import { readFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const UP_PATH = join(ROOT, 'supabase', 'migration-purge-todo-rpc.sql');
const DOWN_PATH = join(ROOT, 'supabase', 'down', 'migration-purge-todo-rpc.sql');
const SCHEMA_PATH = join(ROOT, 'supabase', 'schema.sql');
const SYNC_PATH = join(ROOT, 'supabase', 'test-db-schema-sync.sql');

let failed = 0;
const check = (cond, m) => {
  if (cond) console.log(`  OK ${m}`);
  else {
    failed++;
    console.error(`  FAIL ${m}`);
  }
};

const norm = (s) => s.replace(/\r/g, '').replace(/--[^\n]*/g, '').replace(/\s+/g, ' ').trim();

/** 截取 CREATE OR REPLACE FUNCTION public.purge_todo ... GRANT EXECUTE 段用于三处逐字比对 */
function extractRpcBlock(text) {
  const start = text.search(/CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.purge_todo/i);
  if (start < 0) return '';
  const endMarker = /GRANT\s+EXECUTE\s+ON\s+FUNCTION\s+public\.purge_todo\(UUID\)\s+TO\s+authenticated\s*,\s*service_role\s*;/i;
  const rest = text.slice(start);
  const m = rest.match(endMarker);
  if (!m) return '';
  return rest.slice(0, m.index + m[0].length);
}

console.log('\n=== ① 静态一致性 ===');
const up = readFileSync(UP_PATH, 'utf8');
const down = readFileSync(DOWN_PATH, 'utf8');
const schema = readFileSync(SCHEMA_PATH, 'utf8');
const sync = readFileSync(SYNC_PATH, 'utf8');

const upBlock = norm(extractRpcBlock(up));
check(upBlock.length > 0, 'migration up 定义了 public.purge_todo + REVOKE/GRANT');
check(upBlock === norm(extractRpcBlock(schema)), 'schema.sql 的 purge_todo 定义与 migration up 逐字一致');
check(upBlock === norm(extractRpcBlock(sync)), 'test-db-schema-sync.sql 的 purge_todo 定义与 migration up 逐字一致');
check(/REVOKE\s+ALL\s+ON\s+FUNCTION\s+public\.purge_todo\(UUID\)\s+FROM\s+public\s*,\s*anon/i.test(up), 'up 已 REVOKE PUBLIC + anon');
check(/DROP\s+FUNCTION\s+IF\s+EXISTS\s+public\.purge_todo\(UUID\)\s*;/i.test(down), 'down 是幂等的 DROP FUNCTION IF EXISTS');

console.log('\n=== ② 行为（PGlite 真 Postgres） ===');
const db = new PGlite();
const q = async (sql) => {
  try {
    const r = await db.query(sql);
    return { rows: r.rows };
  } catch (e) {
    return { err: e.code || e.message, msg: e.message };
  }
};

await db.exec(`
create role anon;
create role authenticated;
create role service_role;
create table public.todos (
  id uuid primary key default gen_random_uuid(),
  text text not null,
  deleted_at timestamptz
);
grant usage on schema public to anon, authenticated, service_role;
grant all on table public.todos to anon, authenticated, service_role;
`);

const ACTIVE = '11111111-1111-1111-1111-111111111111';
const SOFT_A = '22222222-2222-2222-2222-222222222222';
const SOFT_B = '33333333-3333-3333-3333-333333333333';
await db.exec(`
insert into public.todos (id, text, deleted_at) values
  ('${ACTIVE}', 'active', null),
  ('${SOFT_A}', 'soft-a', now()),
  ('${SOFT_B}', 'soft-b', now());
`);

await db.exec(up);

const hasFn = async (row) => (await q(`select to_regprocedure('public.purge_todo(uuid)') is not null as ok`)).rows?.[0]?.ok;
check(await hasFn(), 'up 执行后 purge_todo(uuid) 存在');
check((await db.query(`select has_function_privilege('anon', 'public.purge_todo(uuid)', 'execute') as ok`)).rows?.[0]?.ok === false, 'anon 不可执行 purge_todo');
check((await db.query(`select has_function_privilege('authenticated', 'public.purge_todo(uuid)', 'execute') as ok`)).rows?.[0]?.ok === true, 'authenticated 可执行 purge_todo');
check((await db.query(`select has_function_privilege('service_role', 'public.purge_todo(uuid)', 'execute') as ok`)).rows?.[0]?.ok === true, 'service_role 可执行 purge_todo');

// 以 authenticated 身份调用（模拟 PostgREST 登录用户）
const asAuth = async (sql) => {
  const r1 = await q('set role authenticated');
  const r = await q(sql);
  await q('reset role');
  return r;
};

const activeRes = await asAuth(`select public.purge_todo('${ACTIVE}')`);
check(activeRes.err === 'P0001', `活跃待办被拒（P0001），实际：${activeRes.err || '无错'}`);
check((await db.query(`select count(*)::int as n from public.todos where id = '${ACTIVE}'`)).rows[0].n === 1, '被拒后活跃待办仍在');

const softRes = await asAuth(`select public.purge_todo('${SOFT_A}') as ok`);
check(softRes.rows?.[0]?.ok === true, '软删待办 purge 返回 true');
check((await db.query(`select count(*)::int as n from public.todos where id = '${SOFT_A}'`)).rows[0].n === 0, '软删待办已被物理删除');
const again = await asAuth(`select public.purge_todo('${SOFT_A}') as ok`);
check(again.rows?.[0]?.ok === false, '重复 purge 不存在行返回 false（幂等）');

const nullRes = await asAuth(`select public.purge_todo(null)`);
check(nullRes.err === '22004', `NULL 参数被拒（22004），实际：${nullRes.err || '无错'}`);

// 阶段①为 expand：不改策略/触发器，直接 DELETE 仍然可用（旧客户端兼容）
const direct = await asAuth(`delete from public.todos where id = '${SOFT_B}'`);
check(!direct.err, '阶段①未拦直接 DELETE（旧客户端仍可工作 = expand）');
check((await db.query(`select count(*)::int as n from public.todos where id = '${SOFT_B}'`)).rows[0].n === 0, '直接 DELETE（阶段①）已生效');

await db.exec(up);
check(await hasFn(), 'up 重复执行幂等');

await db.exec(down);
check((await hasFn()) === false, 'down 执行后 purge_todo 消失');
await db.exec(down);
check((await hasFn()) === false, 'down 重复执行幂等');

const status = failed ? 1 : 0;
console.log(failed ? `\nFAILED: ${failed} 项失败\n` : '\nOK: purge_todo 迁移静态一致 + PGlite 行为/权限/幂等全部通过\n');
process.exit(status);
