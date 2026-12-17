#!/usr/bin/env node
/**
 * RPC 暴露面白名单静态守卫（P0-1，2026-12-17）
 *
 * 为什么存在：
 *   夜间预检 `app-e2e/scripts/check-rls.mjs` 会核对 PostgREST 暴露面 —— 出现白名单外的
 *   函数就失败。2026-12 连续三次夜间红灯都是因为新迁移新增了 RPC 却没登记到
 *   `RPC_ALLOWLIST`（bloom_*、成就函数、purge_todo）。PR 门禁此前虽然有 check-rls 调用，
 *   但 admin/scripts/init-test-env.mjs 没传 serviceKey，白名单检查被静默跳过，
 *   于是问题一路合并到 main 才在夜间爆出来。
 *
 * 本脚本把「迁移里新增的 public 函数必须登记到 RPC_ALLOWLIST」提前到 PR 的 Node 回归里：
 *   - 扫描 supabase/migration-*.sql、supabase/schema.sql、supabase/test-only/*.sql
 *   - 提取 CREATE [OR REPLACE] FUNCTION 的函数名
 *   - 跳过 RETURNS trigger / event_trigger（Trigger 函数不通过 PostgREST RPC 暴露）
 *   - 其余函数必须全部出现在 app-e2e/scripts/check-rls.mjs 的 RPC_ALLOWLIST 中
 *
 * 只读、零依赖、秒级；不连数据库。反向自测用内存夹具验证解析器真能抓出未登记函数。
 *
 * 用法：node scripts/test_rpc_allowlist.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { RPC_ALLOWLIST } from '../app-e2e/scripts/check-rls.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FUNC_RE = /CREATE\s+(?:OR\s+REPLACE\s+)?FUNCTION\s+(?:(?:"?public"?\.)?)(?:"?([A-Za-z_][A-Za-z0-9_]*)"?)\s*\(/gi;

/**
 * 从 SQL 文本中提取「会成为 PostgREST RPC」的函数（排除 trigger 函数）。
 * @param {string} sql
 * @returns {Set<string>}
 */
export function extractRpcFunctions(sql) {
  const names = new Set();
  const re = new RegExp(FUNC_RE.source, 'gi');
  let m;
  while ((m = re.exec(sql)) !== null) {
    const tail = sql.slice(m.index, m.index + 1600);
    // 只看函数头部（到 AS $$ / AS $tag$ / BEGIN 之前），避免误把函数体里的 RETURNS trigger 当签名
    const head = tail.split(/\bAS\s+\$|\bBEGIN\b/i)[0] || tail;
    if (/\bRETURNS\s+(?:SETOF\s+)?(?:trigger|event_trigger)\b/i.test(head)) continue;
    names.add(m[1]);
  }
  return names;
}

/** 收集仓库里所有公开 SQL 定义文件中的 RPC 函数 */
export function collectRepoFunctions(root = ROOT) {
  const files = [];
  const supabaseDir = path.join(root, 'supabase');
  for (const f of fs.readdirSync(supabaseDir)) {
    if (/^migration-.*\.sql$/.test(f) || /\.sql$/.test(f)) {
      if (f === 'test-db-schema-sync.sql' || f === 'fix-notes-rls.sql' || f === 'schema.sql') {
        files.push(path.join(supabaseDir, f));
      } else if (/^migration-.*\.sql$/.test(f)) {
        files.push(path.join(supabaseDir, f));
      }
    }
  }
  const testOnly = path.join(supabaseDir, 'test-only');
  if (fs.existsSync(testOnly)) {
    for (const f of fs.readdirSync(testOnly)) {
      // 测试专用 SQL 也是合法迁移（如 bloom_test_reset），同样必须登记
      if (f.endsWith('.sql')) files.push(path.join(testOnly, f));
    }
  }
  const all = new Set();
  for (const file of files) {
    const sql = fs.readFileSync(file, 'utf8');
    for (const name of extractRpcFunctions(sql)) all.add(name);
  }
  return all;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  let pass = 0;
  let fail = 0;
  const check = (name, ok, detail = '') => {
    if (ok) { pass++; console.log(`  OK ${name}`); }
    else { fail++; console.error(`  ✗ ${name}${detail ? ' —— ' + detail : ''}`); }
  };

  console.log('\n=== RPC 白名单静态守卫 ===\n');

  // 解析器自测（反例）：未登记的普通函数被抓到、trigger 函数被正确跳过
  {
    const fixture = `
      CREATE OR REPLACE FUNCTION public.guard_todos_delete() RETURNS trigger AS $$
      BEGIN RETURN OLD; END $$ LANGUAGE plpgsql;
      CREATE OR REPLACE FUNCTION new_unregistered_rpc(p_id uuid) RETURNS void
      AS $$ BEGIN END $$ LANGUAGE plpgsql SECURITY DEFINER;
    `;
    const got = extractRpcFunctions(fixture);
    check('解析器：抓出普通函数 new_unregistered_rpc', got.has('new_unregistered_rpc'), [...got].join(','));
    check('解析器：跳过 RETURNS trigger 函数', !got.has('guard_todos_delete'), [...got].join(','));
  }

  const functions = [...collectRepoFunctions()].sort();
  const missing = functions.filter((n) => !RPC_ALLOWLIST.has(n));
  check(
    `仓库 SQL 中的 ${functions.length} 个 RPC 函数均已登记到 RPC_ALLOWLIST`,
    missing.length === 0,
    missing.length ? `未登记：${missing.join(', ')} —— 请补到 app-e2e/scripts/check-rls.mjs 的 RPC_ALLOWLIST 并写明用途` : '',
  );

  // 白名单里的每一项也要有出处，防止「已删除函数仍留在名单」制造虚假安全感
  const stale = [...RPC_ALLOWLIST.keys()].filter((n) => !functions.includes(n)).sort();
  check(
    'RPC_ALLOWLIST 无已不存在的过期条目',
    stale.length === 0,
    stale.length ? `过期条目：${stale.join(', ')}` : '',
  );

  console.log(`\n结果：${pass} 通过，${fail} 失败`);
  if (fail > 0) process.exit(1);
}
