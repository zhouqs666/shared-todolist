#!/usr/bin/env node
/**
 * 铁律九 · W5 阶段②：todos 直删守卫触发器迁移回归测试（零凭据，PGlite 真 Postgres，进 CI）
 *
 * 验证三件事：
 *   ① 静态一致性：migration up / schema.sql / test-db-schema-sync.sql 的
 *      guard_todos_delete 触发器块逐字一致（归一化空白），down 幂等且不误伤 purge_todo。
 *   ② 反例（contract）：authenticated 直删被拒（P0001 + TODO_DIRECT_DELETE_BLOCKED）、
 *      批量 DELETE 被拒、SQL Editor 身份（表属主）直删被拒、TRUNCATE 被拒；
 *      purge_todo RPC 仍可删除软删行（事务本地标记通道）；
 *      service_role 直删仍可用（测试清理通道）；事务内 RPC 返回后标记已清空。
 *   ③ 幂等与回滚：up 跑两遍、down 跑两遍、down 后触发器/函数消失且直删恢复可用。
 *
 * 用法：node scripts/test_purge_todo_guard_migration.mjs
 * 退出码：0 = 全绿；1 = 有断言失败
 */
import { readFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const UP_PATH = join(ROOT, 'supabase', 'migration-purge-todo-guard.sql');
const DOWN_PATH = join(ROOT, 'supabase', 'down', 'migration-purge-todo-guard.sql');
const RPC_PATH = join(ROOT, 'supabase', 'migration-purge-todo-rpc.sql');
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

/** 截取 guard_todos_delete 触发器块（函数 + 两个触发器 + COMMENT）用于三处逐字比对 */
function extractGuardBlock(text) {
  const start = text.search(/CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.guard_todos_delete/i);
  if (start < 0) return '';
  const rest = text.slice(start);
  const m = rest.match(/COMMENT\s+ON\s+FUNCTION\s+public\.guard_todos_delete\(\)\s+IS[\s\S]*?;/i);
  if (!m) return '';
  return rest.slice(0, m.index + m[0].length);
}

console.log('\n=== ① 静态一致性 ===');
const up = readFileSync(UP_PATH, 'utf8');
const down = readFileSync(DOWN_PATH, 'utf8');
const rpcUp = readFileSync(RPC_PATH, 'utf8');
const schema = readFileSync(SCHEMA_PATH, 'utf8');
const sync = readFileSync(SYNC_PATH, 'utf8');

const upBlock = norm(extractGuardBlock(up));
check(upBlock.length > 0, 'migration up 定义了 guard_todos_delete + 触发器 + COMMENT');
check(upBlock === norm(extractGuardBlock(schema)), 'schema.sql 的守卫定义与 migration up 逐字一致');
check(upBlock === norm(extractGuardBlock(sync)), 'test-db-schema-sync.sql 的守卫定义与 migration up 逐字一致');
check(/BEFORE DELETE ON public\.todos\s+FOR EACH ROW/i.test(up) && /trg_todos_guard_delete/i.test(up), 'up 定义 BEFORE DELETE 行级触发器');
check(/BEFORE TRUNCATE ON public\.todos\s+FOR EACH STATEMENT/i.test(up) && /trg_todos_guard_truncate/i.test(up), 'up 定义 BEFORE TRUNCATE 语句级触发器');
check(/SECURITY INVOKER/i.test(upBlock) && !/SECURITY DEFINER/i.test(upBlock), '触发器函数是 SECURITY INVOKER（current_user 才是调用方角色）');
check(/current_user::text = 'service_role'/i.test(up), '放行通道包含 current_user = service_role');
check(/current_setting\('app\.allow_todo_purge', true\)/i.test(up), '放行通道包含事务本地标记 app.allow_todo_purge');
check(/DROP\s+TRIGGER\s+IF\s+EXISTS\s+trg_todos_guard_delete/i.test(down) && /DROP\s+TRIGGER\s+IF\s+EXISTS\s+trg_todos_guard_truncate/i.test(down), 'down 幂等 DROP 两个触发器');
check(/DROP\s+FUNCTION\s+IF\s+EXISTS\s+public\.guard_todos_delete\(\)\s*;/i.test(down), 'down 幂等 DROP FUNCTION IF EXISTS');
check(!/purge_todo/i.test(down), 'down 不误伤阶段①的 purge_todo');

console.log('\n=== ② 反例与行为（PGlite 真 Postgres） ===');
const db = new PGlite();
const q = async (sql) => {
  try {
    const r = await db.query(sql);
    return { rows: r.rows };
  } catch (e) {
    return { err: e.code || e.message, msg: e.message };
  }
};
const asRole = async (role, sql) => {
  await q(`set role ${role}`);
  const r = await q(sql);
  await q('reset role');
  return r;
};
const count = async (where = '') =>
  (await db.query(`select count(*)::int as n from public.todos ${where}`)).rows[0].n;
const triggerNames = async () =>
  (
    await db.query(`
      select t.tgname as name
        from pg_trigger t
        join pg_class c on c.oid = t.tgrelid
        join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'public' and c.relname = 'todos' and not t.tgisinternal
       order by t.tgname`)
  ).rows.map((r) => r.name);
const isBlocked = (r) => r.err === 'P0001' && /TODO_DIRECT_DELETE_BLOCKED/.test(r.msg || '');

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
const SOFT_C = '44444444-4444-4444-4444-444444444444';
const SOFT_D = '55555555-5555-5555-5555-555555555555';
await db.exec(`
insert into public.todos (id, text, deleted_at) values
  ('${ACTIVE}', 'active', null),
  ('${SOFT_A}', 'soft-a', now()),
  ('${SOFT_B}', 'soft-b', now()),
  ('${SOFT_C}', 'soft-c', now()),
  ('${SOFT_D}', 'soft-d', now());
`);

// 阶段①先应用，再应用阶段②（真实部署顺序）
await db.exec(rpcUp);
await db.exec(up);

check(
  JSON.stringify(await triggerNames()) === JSON.stringify(['trg_todos_guard_delete', 'trg_todos_guard_truncate']),
  `up 后两个守卫触发器就位（实际：${(await triggerNames()).join(', ')}）`
);

const tableOwner = (await q('select current_user::text as u')).rows[0].u;
check(tableOwner !== 'service_role', `表属主身份不是 service_role（实际：${tableOwner}）`);

// 反例 1：表属主（SQL Editor / Dashboard 身份）直删
const ownerDel = await q(`delete from public.todos where id = '${SOFT_A}'`);
check(isBlocked(ownerDel), `表属主直删被拒（${ownerDel.err}）：${ownerDel.msg || ''}`.slice(0, 110));
check((await count(`where id = '${SOFT_A}'`)) === 1, '被拒后该行仍在');

// 反例 2：authenticated 单条直删（软删行）
const authDel = await asRole('authenticated', `delete from public.todos where id = '${SOFT_A}'`);
check(isBlocked(authDel), `authenticated 直删软删行被拒（${authDel.err}）`);
check((await count(`where id = '${SOFT_A}'`)) === 1, '被拒后软删行仍在');

// 反例 3：authenticated 批量直删（模拟误删全表）
const batchDel = await asRole('authenticated', `delete from public.todos where deleted_at is not null`);
check(isBlocked(batchDel), `批量 DELETE 被拒（${batchDel.err}）`);
check((await count(`where deleted_at is not null`)) === 4, '批量被拒后 4 条软删行全在');

// 反例 4：authenticated 直删活跃行也不放行
const activeDel = await asRole('authenticated', `delete from public.todos where id = '${ACTIVE}'`);
check(isBlocked(activeDel), `active 行直接 DELETE 同样被拒（${activeDel.err}）`);
check((await count(`where id = '${ACTIVE}'`)) === 1, '活跃待办仍在');

// 反例 5：TRUNCATE 同样被拒
const truncAuth = await asRole('authenticated', 'truncate public.todos');
check(isBlocked(truncAuth), `authenticated TRUNCATE 被拒（${truncAuth.err}）`);
check((await count()) === 5, 'TRUNCATE 被拒后 5 行全在');

// 正例 1：purge_todo RPC 仍可删软删行（事务本地标记通道）
const rpcRes = await asRole('authenticated', `select public.purge_todo('${SOFT_A}') as ok`);
check(rpcRes.rows?.[0]?.ok === true, 'purge_todo RPC 返回 true');
check((await count(`where id = '${SOFT_A}'`)) === 0, 'purge_todo 成功物理删除软删行（守卫放行）');

// 正例 2：同一事务内 RPC 返回后标记已清空，紧接着的直删仍被拒
await q('set role authenticated');
await q('begin');
const inTxRpc = await q(`select public.purge_todo('${SOFT_C}') as ok`);
const markerAfterRpc = await q(`select coalesce(current_setting('app.allow_todo_purge', true), '') as v`);
const inTxDel = await q(`delete from public.todos where id = '${SOFT_D}'`);
await q('rollback');
await q('reset role');
check(inTxRpc.rows?.[0]?.ok === true, '事务内 purge_todo 成功');
check(markerAfterRpc.rows?.[0]?.v === '', `purge_todo 返回后标记已清空（实际：'${markerAfterRpc.rows?.[0]?.v}'）`);
check(isBlocked(inTxDel), `同事务内随后的直删仍被拒（${inTxDel.err}）`);
check((await count(`where id in ('${SOFT_C}', '${SOFT_D}')`)) === 2, 'rollback 后两条软删行都还在');

// 正例 3：service_role 直删仍可用（测试清理通道）
const svcDel = await asRole('service_role', `delete from public.todos where id = '${SOFT_B}'`);
check(!svcDel.err, `service_role 直删放行（无错）`);
check((await count(`where id = '${SOFT_B}'`)) === 0, 'service_role 删除已生效');

// 正例 4：service_role TRUNCATE 也可用
const svcTrunc = await asRole('service_role', 'truncate public.todos');
check(!svcTrunc.err, 'service_role TRUNCATE 放行（测试清理通道）');
check((await count()) === 0, 'service_role TRUNCATE 已清空');

// 幂等：up 重复执行
await db.exec(up);
check(
  JSON.stringify(await triggerNames()) === JSON.stringify(['trg_todos_guard_delete', 'trg_todos_guard_truncate']),
  'up 重复执行幂等（触发器不重复、不报错）'
);
await db.exec(`insert into public.todos (id, text, deleted_at) values ('${SOFT_A}', 'again', now())`);
const againDel = await asRole('authenticated', `delete from public.todos where id = '${SOFT_A}'`);
check(isBlocked(againDel), '重复 up 后守卫仍生效');
check((await count(`where id = '${SOFT_A}'`)) === 1, '行仍在');

console.log('\n=== ③ 回滚 ===');
await db.exec(down);
check((await triggerNames()).length === 0, 'down 执行后触发器消失');
check((await q(`select to_regprocedure('public.guard_todos_delete()') is not null as ok`)).rows[0].ok === false, 'down 执行后守卫函数消失');
check((await q(`select to_regprocedure('public.purge_todo(uuid)') is not null as ok`)).rows[0].ok === true, 'down 后阶段① purge_todo 仍在');
const afterDownDel = await asRole('authenticated', `delete from public.todos where id = '${SOFT_A}'`);
check(!afterDownDel.err, 'down 后直接 DELETE 恢复可用（回滚完整）');
check((await count(`where id = '${SOFT_A}'`)) === 0, 'down 后直删生效');
await db.exec(down);
check((await triggerNames()).length === 0, 'down 重复执行幂等');

const status = failed ? 1 : 0;
console.log(failed ? `\nFAILED: ${failed} 项失败\n` : '\nOK: todos 直删守卫触发器迁移静态一致 + PGlite 反例/权限/幂等全部通过\n');
process.exit(status);
