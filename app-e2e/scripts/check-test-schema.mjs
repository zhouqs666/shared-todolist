/**
 * 测试库 schema 契约检查（preflight）
 *
 * 为什么需要（2026-09-14 血泪教训）：
 *   测试库是生产 schema 的镜像。迁移只要漏执行到测试库，App 的查询就会**静默失败**——
 *   例如 todos 缺 pinned 列时 listTodos 的 ORDER BY 报 42703，整个列表请求失败，
 *   界面显示「空列表」。E2E 只会报「元素找不到 / 期望 true 收到 false」，
 *   极易被误判成元素定位或时序问题（实际排查烧了好几轮 CI）。
 *
 * 做法：从 supabase/*.sql 自动推导期望的表与列（不手写清单，新迁移自动纳入契约），
 *      与测试库实际 schema 比对；有漂移就打印清单 + 可直接粘贴执行的修复 SQL，
 *      并以非零码退出，让 CI 在几十秒内失败，而不是等模拟器跑完 15 分钟。
 *
 * 用法：node scripts/check-test-schema.mjs   （app-e2e 目录下）
 * 依赖：app-e2e/.env.test（E2E_SUPABASE_URL + E2E_SUPABASE_SERVICE_ROLE_KEY）
 */

import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const APP_E2E = resolve(__dirname, '..');
const ROOT = resolve(APP_E2E, '..');
const SQL_DIR = join(ROOT, 'supabase');

function loadDotenv(filePath) {
  if (!existsSync(filePath)) return {};
  const out = {};
  for (const line of readFileSync(filePath, 'utf8').split('\n')) {
    const t = line.trim();
    if (!t || t.startsWith('#')) continue;
    const eq = t.indexOf('=');
    if (eq < 0) continue;
    let v = t.slice(eq + 1).trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    out[t.slice(0, eq).trim()] = v;
  }
  return out;
}

const env = loadDotenv(join(APP_E2E, '.env.test'));
if (!env.E2E_SUPABASE_URL || !env.E2E_SUPABASE_SERVICE_ROLE_KEY) {
  console.error('✗ 缺少 E2E_SUPABASE_URL / E2E_SUPABASE_SERVICE_ROLE_KEY（检查 app-e2e/.env.test）');
  process.exit(1);
}

// ---------- 1. 从迁移 SQL 推导期望 schema ----------
// 期望列：table -> { col -> { def, file } }；def 是 ADD COLUMN 之后的完整定义文本
const expectedTables = new Map(); // table -> file
const expectedColumns = new Map(); // table -> Map(col -> {def, file})
const expectedFunctions = new Map(); // fn -> file

if (!existsSync(SQL_DIR)) {
  console.error(`✗ 找不到迁移目录 ${SQL_DIR}`);
  process.exit(1);
}

for (const file of readdirSync(SQL_DIR).filter((f) => f.endsWith('.sql')).sort()) {
  const raw = readFileSync(join(SQL_DIR, file), 'utf8');
  // 先剥离行注释：迁移文件里常有「表用 CREATE TABLE IF NOT EXISTS」这类
  // 说明性注释，不剥离会被当成真实建表语句，并让同一分块里的列解析被跳过。
  const sql = raw.replace(/--[^\n]*/g, '');

  for (const chunk of sql.split(';')) {
    const stmt = chunk.trim();
    if (!stmt) continue;

    // 表名：兼容 CREATE TABLE [IF NOT EXISTS] [public.]name
    const mTable = stmt.match(
      /CREATE TABLE\s+(?:IF NOT EXISTS\s+)?(?:["']?public["']?\s*\.\s*)?["']?([a-z_][a-z0-9_]*)["']?/i
    );
    if (mTable) {
      const t = mTable[1].toLowerCase();
      if (!expectedTables.has(t)) expectedTables.set(t, file);
    }

    // 列：同一分块可能既有建表又有加列，所以不做 continue，逐条独立匹配
    const mCol = stmt.match(
      /ALTER TABLE\s+(?:["']?public["']?\s*\.\s*)?["']?([a-z_][a-z0-9_]*)["']?\s+ADD COLUMN\s+(?:IF NOT EXISTS\s+)?([a-z_][a-z0-9_]*)\s+([\s\S]+)$/i
    );
    if (mCol) {
      const t = mCol[1].toLowerCase();
      const col = mCol[2].toLowerCase();
      if (!expectedColumns.has(t)) expectedColumns.set(t, new Map());
      // 保留原始类型/默认值定义（去掉多余空白与换行）
      const def = mCol[3].replace(/\s+/g, ' ').trim();
      if (!expectedColumns.get(t).has(col)) expectedColumns.get(t).set(col, { def, file });
    }

    // RPC 函数：只取函数名。函数体里有分号（$$ ... $$），会被 split(';') 切开，
    // 但函数头（含 RETURNS 类型）总在第一个分块里，够用。
    // 排除 RETURNS TRIGGER：触发器函数 PostgREST 不暴露为 /rpc/*，校验它必然误报。
    const mFn = stmt.match(
      /CREATE\s+(?:OR\s+REPLACE\s+)?FUNCTION\s+(?:["']?public["']?\s*\.\s*)?["']?([a-z_][a-z0-9_]*)["']?\s*\([^)]*\)\s*RETURNS\s+([a-z_][a-z0-9_]*)/i
    );
    if (mFn && mFn[2].toLowerCase() !== 'trigger') {
      const fn = mFn[1].toLowerCase();
      if (!expectedFunctions.has(fn)) expectedFunctions.set(fn, file);
    }

    // 后续迁移显式下线的对象：DROP FUNCTION / ALTER TABLE … DROP COLUMN。
    // 历史迁移里的 CREATE/ADD COLUMN 仍会先被扫到，这里按文件顺序（迁移幂等且只前进）反向移除，
    // 否则已下线对象会被当成「测试库缺函数」（例：bloom_choose_species / bloom_mark_book_seen）。
    const mDropFn = stmt.match(
      /DROP\s+FUNCTION\s+(?:IF\s+EXISTS\s+)?(?:["']?public["']?\s*\.\s*)?["']?([a-z_][a-z0-9_]*)["']?\s*\(/i
    );
    if (mDropFn) expectedFunctions.delete(mDropFn[1].toLowerCase());
    const mDropCol = stmt.match(
      /ALTER\s+TABLE\s+(?:["']?public["']?\s*\.\s*)?["']?([a-z_][a-z0-9_]*)["']?\s+DROP\s+COLUMN\s+(?:IF\s+EXISTS\s+)?["']?([a-z_][a-z0-9_]*)["']?/i
    );
    if (mDropCol) expectedColumns.get(mDropCol[1].toLowerCase())?.delete(mDropCol[2].toLowerCase());
  }
}

console.log(`📋 契约来源：supabase/*.sql（${expectedTables.size} 张表，${[...expectedColumns.values()].reduce((n, m) => n + m.size, 0)} 个列，${expectedFunctions.size} 个函数）`);

// ---------- 2. 例子外：测试库刻意不建的表 ----------
// 热更新相关的表。理由（铁律一）：App 冷启动会查 app_versions，若存在「启用」的版本，
// 就会从 Storage 下载 bundle 覆盖壳内资源——而这个 bundle 指向生产库，
// 于是 E2E 实际打在生产数据上。测试库不建这两张表 = 结构性保证
// 「测试环境永远不可能加载已发布 bundle」，比「建表但要求为空」更强（无法被误操作破坏）。
const INTENTIONALLY_ABSENT_TABLES = new Set([
  'app_versions',
  'app_native_versions',
  'app_updates',
]);

// ---------- 3. 与测试库实际 schema 比对 ----------
const client = createClient(env.E2E_SUPABASE_URL, env.E2E_SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const missingTables = [];
const missingColumns = [];

for (const [table, file] of expectedTables) {
  if (INTENTIONALLY_ABSENT_TABLES.has(table)) continue;
  const { error } = await client.from(table).select('*').limit(1);
  if (error) {
    missingTables.push({ table, file });
    continue; // 表都不在，列检查无意义
  }
  const cols = expectedColumns.get(table);
  if (!cols) continue;
  for (const [col, meta] of cols) {
    const r = await client.from(table).select(col).limit(1);
    if (r.error) missingColumns.push({ table, col, ...meta });
  }
}

// 表存在但单独漏了列的情况（表不在 expectedTables 里时也要查）
for (const [table, cols] of expectedColumns) {
  if (expectedTables.has(table) || INTENTIONALLY_ABSENT_TABLES.has(table)) continue;
  const { error } = await client.from(table).select('*').limit(1);
  if (error) continue;
  for (const [col, meta] of cols) {
    const r = await client.from(table).select(col).limit(1);
    if (r.error) missingColumns.push({ table, col, ...meta });
  }
}

// ---------- 3b. RPC 函数契约 ----------
// 只读实现：读 PostgREST OpenAPI 的 /rest/v1/ 里 /rpc/* 路径清单，不调用函数。
// （不用「调用函数探测是否存在」——increment/consume 都是写操作，preflight 必须只读。）
// 背景：补齐 SQL 曾只加了 profiles 列、漏掉两个 RPC，检查器仍报「无漂移」（假绿），
//       直到 E2E 冷启动调用 increment_login_count 拿到 404 才暴露。
const missingFunctions = [];
{
  const base = env.E2E_SUPABASE_URL.replace(/\/$/, '');
  const res = await fetch(`${base}/rest/v1/`, {
    headers: {
      apikey: env.E2E_SUPABASE_SERVICE_ROLE_KEY,
      Authorization: `Bearer ${env.E2E_SUPABASE_SERVICE_ROLE_KEY}`,
    },
  });
  if (!res.ok) {
    console.error(`⚠️ 读不到 PostgREST OpenAPI（HTTP ${res.status}），跳过函数契约检查`);
  } else {
    const spec = await res.json();
    const rpcNames = new Set(
      Object.keys(spec.paths || {})
        .filter((p) => p.startsWith('/rpc/'))
        .map((p) => p.slice('/rpc/'.length))
    );
    for (const [fn, file] of expectedFunctions) {
      if (!rpcNames.has(fn)) missingFunctions.push({ fn, file });
    }
  }
}

// ---------- 3c. 你们的花：目录种子数据 ----------
// bloom_species 是种子袋抽奖池的数据源（RPC 按目录动态计算未解锁品种，不写死数量）。
// 目录缺行不会让查询报错，但会让种子袋抽不到 / 花谱少一种 ⇒ E2E 才暴露；这里提前判红。
const EXPECTED_BLOOM_SPECIES = [
  // 现有 5 种（sort_order 1..5）
  'rose', 'tulip', 'lily', 'sunflower', 'bellflower',
  // 扩充 25 种（sort_order 6..30，supabase/migration-bloom-species-expand.sql）
  'cherry_blossom', 'peony', 'hydrangea', 'carnation', 'daisy',
  'lavender', 'lily_of_the_valley', 'hyacinth', 'iris', 'calla_lily',
  'camellia', 'gardenia', 'jasmine', 'peach_blossom', 'plum_blossom',
  'osmanthus', 'kapok', 'poppy', 'cosmos', 'dahlia',
  'pansy', 'forget_me_not', 'baby_breath', 'hibiscus', 'violet',
];
const missingBloomSpecies = [];
{
  const { data, error } = await client.from('bloom_species').select('species_key');
  // error（表不存在）已由上面的缺表检查覆盖，这里不重复报
  if (!error) {
    const keys = new Set((data || []).map((r) => r.species_key));
    for (const key of EXPECTED_BLOOM_SPECIES) {
      if (!keys.has(key)) missingBloomSpecies.push(key);
    }
  }
}

// ---------- 4. 安全断言：启用中的测试发版包（只查最新一条——设备只拿最新） ----------
// 双环境切换（2026-10-06）后的语义：包内含两套 anon 配置是设计，隔离载体 =
// 「app_env 标记 + 双发版通道分离」。数据安全的硬判据是：
//   ① 主默认 URL == 测试库 —— 清过数据/无标记的设备（app_env 缺省）靠它进对的库；
//   ② 包内 meta == 行版本号 —— 错包防护（写成功 ≠ 客户端拿得到）。
// 「含 app_env 切换标记」是质量项（老式包设备切不了环境）→ 警告不判红：
// 当前线上最新 3.5.1 即老式包（本断言上线前发布的），重发即转正。
// 发布脚本 release-test.mjs 对同两条+标记做 fail-closed 硬校验；这里兜底手工塞行。
const safetyProblems = [];
{
  const { data, error } = await client
    .from('app_versions')
    .select('version, storage_path')
    .eq('enabled', true)
    .order('released_at', { ascending: false })
    .limit(1);
  // error（表不存在）属预期：未启用测试发版通道的测试库没有这张表
  if (!error && data && data.length > 0) {
    const row = data[0];
    const testUrl = env.E2E_SUPABASE_URL;
    try {
      const { data: signed, error: signErr } = await client.storage
        .from('app_updates').createSignedUrl(row.storage_path, 60);
      if (signErr || !signed?.signedUrl) throw new Error(signErr?.message || '签名 URL 生成失败');
      const dl = await fetch(signed.signedUrl);
      if (!dl.ok) throw new Error(`HTTP ${dl.status}`);
      const { writeFileSync, unlinkSync } = await import('node:fs');
      const { execFileSync } = await import('node:child_process');
      const { tmpdir } = await import('node:os');
      const tmpZip = join(tmpdir(), `check-schema-${row.version}.zip`);
      writeFileSync(tmpZip, Buffer.from(await dl.arrayBuffer()));
      const idx = execFileSync('unzip', ['-p', tmpZip, 'index.html'],
        { encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 });
      const sbJs = execFileSync('unzip', ['-p', tmpZip, 'js/supabase.js'],
        { encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 });
      unlinkSync(tmpZip);
      // 带分号尾巴：源文件头部注释里有同款正则字面，无分号会被它骗到（实测踩过）
      const primaryUrl = (sbJs.match(/const SUPABASE_URL = '([^']*)';/) || [])[1];
      if (primaryUrl !== testUrl) {
        safetyProblems.push(
          `app_versions 最新启用包 ${row.version} 的主默认 URL = ${primaryUrl || '(未解析到)'}，应为测试库 —— 无标记设备会连到别的库（铁律一），请下线或用 release-test.mjs 重发`
        );
      }
      if (!idx.includes(`<meta name="app-version" content="${row.version}" />`)) {
        safetyProblems.push(`app_versions 启用包 ${row.version} 的包内 meta 与行版本不一致 —— 客户端下完会判定"还有新版本"循环下载，请重发`);
      }
      if (!sbJs.includes('app_env')) {
        console.log(`  ⚠️  最新启用包 ${row.version} 不含 app_env 切换标记（老式包）：设备上切环境不会生效 —— 用 release-test.mjs 重发可转正`);
      }
    } catch (e) {
      safetyProblems.push(`app_versions 启用包 ${row.version} 无法校验（${e.message}）——无法证明它默认指向测试库，请下线或重发`);
    }
  }
}

// ---------- 5. 输出结果 ----------
if (missingTables.length === 0 && missingColumns.length === 0 && missingFunctions.length === 0
  && missingBloomSpecies.length === 0 && safetyProblems.length === 0) {
  console.log('✅ 测试库 schema 与迁移一致，无漂移');
  process.exit(0);
}

if (safetyProblems.length > 0) {
  console.error('\n🛑 数据安全风险（铁律一）\n');
  for (const p of safetyProblems) console.error(`  ${p}`);
}

if (missingTables.length > 0 || missingColumns.length > 0 || missingFunctions.length > 0
  || missingBloomSpecies.length > 0) {
  console.error('\n❌ 测试库 schema 落后于迁移（会导致 App 查询静默失败、E2E 假失败）\n');

  for (const { table, col, file } of missingColumns) {
    console.error(`  缺列：${table}.${col}   （定义来自 supabase/${file}）`);
  }
  for (const { table, file } of missingTables) {
    console.error(`  缺表：${table}   （请执行 supabase/${file}）`);
  }
  for (const { fn, file } of missingFunctions) {
    console.error(`  缺函数：${fn}()   （请执行 supabase/${file}）`);
  }
  for (const key of missingBloomSpecies) {
    console.error(`  缺花种目录行：bloom_species.${key}   （请执行 supabase/migration-bloom-gameplay.sql 与 supabase/migration-bloom-species-expand.sql）`);
  }

  const fixSql = [
    '-- 测试库 schema 补齐（幂等，可重复执行）',
    '-- 执行位置：测试项目 Supabase Dashboard → SQL Editor',
    ...missingColumns.map(
      (m) => `ALTER TABLE ${m.table} ADD COLUMN IF NOT EXISTS ${m.col} ${m.def};`
    ),
    ...missingTables.map((m) => `-- 缺表 ${m.table}：请执行仓库内 supabase/${m.file}`),
    ...missingFunctions.map((m) => `-- 缺函数 ${m.fn}()：请执行仓库内 supabase/${m.file}`),
    ...missingBloomSpecies.map((key) => `-- 缺花种 ${key}：请执行仓库内 supabase/migration-bloom-gameplay.sql`),
    '',
    '-- 完整版（含带注释的 RPC 定义）存档在 supabase/test-db-schema-sync.sql',
  ];

  console.error('\n--- 可复制的修复 SQL ---\n');
  console.error(fixSql.join('\n'));
  console.error('\n------------------------\n');
}

process.exit(1);
