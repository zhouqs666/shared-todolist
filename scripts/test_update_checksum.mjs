#!/usr/bin/env node
/**
 * 热更下载的 checksum 传递回归 —— **纯逻辑，不连数据库、不开浏览器、无任何网络**
 *
 * 为什么要有这个文件（2026-12-04 真机事故）：
 *   CapacitorUpdater **≥ 8.52** 在自建模式下**无条件**要求 download() 带 checksum
 *   （源码 requireBundleChecksum()：空值即抛 IOException("Checksum required")）。
 *   而 `update.js` 原先只传 {url, version} ⇒ 下载在插件层失败，
 *   客户端的 catch 又把失败**静默吞掉** ⇒ 界面毫无异常，版本永远停在旧的。
 *   现场证据只有真机 logcat 里一行 "Checksum required"。
 *
 *   这类缺陷不会自己暴露：Web E2E 跑在浏览器里（插件不存在 → no-op），
 *   模拟器也是浏览器内核 ⇒ **零覆盖**。所以口径必须钉在断言上。
 *
 * 覆盖：
 *   1. 版本行带 checksum → download 收到它（修复的主路径）
 *   2. 版本行无 checksum（旧行）→ download 不带这个键（老插件路径）
 *   3. 带 checksum 失败且错误与 checksum 有关 → 自动回退不带 checksum 重试
 *   4. 带 checksum 失败但**不是** checksum 问题（网络/404）→ 不重试（避免白等一个超时）
 *   5. 老插件（忽略 checksum 直接成功）→ 只下载一次
 *   6. 服务端版本 ≤ 本地 → 不下载；min_app_version 门槛 → 不下载
 *   7. 查询必须带出 checksum 字段（回归：加列后别忘了 select）
 *
 * 运行：node scripts/test_update_checksum.mjs
 * （readonly-guard 不适用：本文件不 import playwright / supabase-js，用假客户端，无任何网络）
 */

import { checkForUpdate, setUpdateSupabase } from '../public/js/update.js';

let pass = 0;
let fail = 0;
function check(name, cond, detail = '') {
  if (cond) { pass++; console.log(`  OK ${name}`); }
  else { fail++; console.error(`  ✗ ${name}${detail ? ' —— ' + detail : ''}`); }
}
function eq(name, actual, expected) {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  check(name, a === e, `期望 ${e}，实际 ${a}`);
}

// ── 浏览器/原生环境替身 ───────────────────────────────────
// update.js 面向浏览器 + Capacitor 原生两套环境：这里把两者都捏出来，
// 让 checkForUpdate() 能在纯 Node 里跑完整条路径。
const LOCAL_VERSION = '3.8.0';

function setupEnv(downloadImpl) {
  const downloadCalls = [];
  const reloadCalls = [];
  const setCalls = [];
  globalThis.document = {
    querySelector: (sel) => (sel === 'meta[name="app-version"]' ? { content: LOCAL_VERSION } : null),
  };
  globalThis.window = {
    Capacitor: {
      isNativePlatform: () => true,
      Plugins: {
        CapacitorUpdater: {
          download: async (params) => {
            downloadCalls.push(params);
            return downloadImpl(params, downloadCalls.length);
          },
          set: async (params) => { setCalls.push(params); },
          reload: async () => { reloadCalls.push(true); },
        },
      },
    },
  };
  return { downloadCalls, reloadCalls, setCalls };
}

/** 假 supabase 客户端：只实现 update.js 链式查询用到的那一小块，并记录调用形状 */
function makeClient(opts = {}) {
  const { row = null, error = null, errorSeq = null, selects = [] } = opts;
  let callIdx = 0;
  const client = {
    from(table) {
      return {
        select(columns) {
          selects.push({ table, columns });
          // errorSeq：按调用顺序给出不同的错误（模拟「第一次查新列报错、重查老列成功」）
          const err = errorSeq ? (errorSeq[callIdx] || null) : error;
          callIdx++;
          const result = { data: err ? null : row, error: err };
          // 链式查询的每一步都要返回**同一个链对象**（返回 promise 会让 .order() 消失）
          const chain = {
            eq() { return chain; },
            order() { return chain; },
            limit() { return chain; },
            maybeSingle: () => Promise.resolve(result),
            then: (...a) => Promise.resolve(result).then(...a),
          };
          return chain;
        },
      };
    },
    storage: {
      from: () => ({
        createSignedUrl: async (path, seconds) => ({
          data: { signedUrl: `https://example.invalid/${path}?sig=${seconds}` },
          error: null,
        }),
      }),
    },
  };
  return { client, selects };
}

const VERSION_ROW = {
  version: '3.8.1',
  storage_path: 'releases/3.8.1.zip',
  min_app_version: null,
  notes: '测试',
  checksum: 'a'.repeat(64),
};

// ---------------------------------------------------------- 1. 带 checksum 传递
console.log('\n== 1. 版本行带 checksum → download 必须收到它==');
{
  const env = setupEnv(async () => ({ id: 'bundle-1' }));
  const { client, selects } = makeClient({ row: VERSION_ROW });
  setUpdateSupabase(client);
  const res = await checkForUpdate();
  eq('download 只调用一次', env.downloadCalls.length, 1);
  eq('download 收到 url / version / checksum',
    env.downloadCalls[0] && {
      url: env.downloadCalls[0].url,
      version: env.downloadCalls[0].version,
      checksum: env.downloadCalls[0].checksum,
    },
    {
      url: 'https://example.invalid/releases/3.8.1.zip?sig=60',
      version: '3.8.1',
      checksum: 'a'.repeat(64),
    });
  check('下载成功后 set + reload 都被调用',
    env.setCalls.length === 1 && env.reloadCalls.length === 1,
    `set=${env.setCalls.length} reload=${env.reloadCalls.length}`);
  check('返回版本号', res && res.version === '3.8.1', JSON.stringify(res));
}

// ---------------------------------------------------------- 2. 无 checksum（旧行）
console.log('\n== 2. 版本行没有 checksum（旧版本行）→ 不带这个键==');
{
  const env = setupEnv(async () => ({ id: 'bundle-2' }));
  const { client } = makeClient({ row: { ...VERSION_ROW, checksum: null } });
  setUpdateSupabase(client);
  await checkForUpdate();
  eq('download 调用一次', env.downloadCalls.length, 1);
  check('download 参数里没有 checksum 键',
    env.downloadCalls[0] && !('checksum' in env.downloadCalls[0]),
    JSON.stringify(env.downloadCalls[0]));
}

// ---------------------------------------------------------- 3. checksum 类失败 → 回退重试
console.log('\n== 3. 带 checksum 失败（checksum 相关）→ 自动回退不带 checksum 重试==');
{
  const env = setupEnv(async (params, n) => {
    if (n === 1) throw new Error('Checksum required');
    return { id: 'bundle-3' };
  });
  const { client } = makeClient({ row: VERSION_ROW });
  setUpdateSupabase(client);
  const res = await checkForUpdate();
  eq('download 调用两次（第一次带 checksum，第二次不带）', env.downloadCalls.length, 2);
  check('第一次带 checksum', env.downloadCalls[0] && env.downloadCalls[0].checksum === 'a'.repeat(64));
  check('第二次不带 checksum', env.downloadCalls[1] && !('checksum' in env.downloadCalls[1]),
    JSON.stringify(env.downloadCalls[1]));
  check('回退成功后照常 set + reload', env.setCalls.length === 1 && env.reloadCalls.length === 1);
  check('返回版本号', res && res.version === '3.8.1', JSON.stringify(res));
}

// ---------------------------------------------------------- 4. 非 checksum 类失败 → 不重试
console.log('\n== 4. 失败原因与 checksum 无关 → 不重试（不白等一个超时）==');
{
  const env = setupEnv(async () => { throw new Error('Failed to download: timeout'); });
  const { client } = makeClient({ row: VERSION_ROW });
  setUpdateSupabase(client);
  const res = await checkForUpdate();
  eq('download 只调用一次（没有第二次重试）', env.downloadCalls.length, 1);
  check('失败被静默降级（返回 null，不影响 App 使用）', res === null, JSON.stringify(res));
  check('失败后不 set、不 reload', env.setCalls.length === 0 && env.reloadCalls.length === 0);
}

// ---------------------------------------------------------- 5. 老插件忽略 checksum
console.log('\n== 5. 老插件（≤8.51，忽略 checksum 直接成功）→ 只下载一次==');
{
  const env = setupEnv(async () => ({ id: 'bundle-5' }));
  const { client } = makeClient({ row: VERSION_ROW });
  setUpdateSupabase(client);
  const res = await checkForUpdate();
  eq('download 只调用一次（没走回退分支）', env.downloadCalls.length, 1);
  check('下载成功', res && res.version === '3.8.1', JSON.stringify(res));
}

// ---------------------------------------------------------- 6. 不该下载的两种情况
console.log('\n== 6. 不该下载的场景==');
{
  const env = setupEnv(async () => ({ id: 'x' }));
  const { client } = makeClient({ row: { ...VERSION_ROW, version: '3.8.0' } }); // == 本地
  setUpdateSupabase(client);
  const res = await checkForUpdate();
  eq('服务端版本 == 本地版本 → 不下载', env.downloadCalls.length, 0);
  check('返回 null', res === null);
}
{
  const env = setupEnv(async () => ({ id: 'x' }));
  const { client } = makeClient({ row: { ...VERSION_ROW, min_app_version: '9.9.9' } });
  setUpdateSupabase(client);
  const res = await checkForUpdate();
  eq('本地版本低于 min_app_version → 不下载', env.downloadCalls.length, 0);
  check('返回 null', res === null);
}

// ---------------------------------------------------------- 7. 查询形状
console.log('\n== 7. 查询必须带出 checksum 字段（回归：加列后别忘了 select）==');
{
  setupEnv(async () => ({ id: 'x' }));
  const { client, selects } = makeClient({ row: VERSION_ROW });
  setUpdateSupabase(client);
  await checkForUpdate();
  const appVersions = selects.find((s) => s.table === 'app_versions');
  check('查了 app_versions', !!appVersions);
  check('select 字段里包含 checksum',
    !!appVersions && /\bchecksum\b/.test(appVersions.columns),
    appVersions && appVersions.columns);
}

// ---------------------------------------------------------- 8. 库还没加 checksum 列 → 降级重查
console.log('\n== 8. 库还没加 checksum 列（迁移未执行）→ 降级重查，别让更新检查整体哑掉==');
{
  const env = setupEnv(async () => ({ id: 'bundle-8' }));
  const { client, selects } = makeClient({
    errorSeq: [
      { code: '42703', message: 'column app_versions.checksum does not exist' },
      null,
    ],
    row: { ...VERSION_ROW, checksum: null },
  });
  setUpdateSupabase(client);
  const res = await checkForUpdate();
  eq('查询了两次（第一次带 checksum 报错 → 第二次退回老列）', selects.length, 2);
  check('第一次 select 带 checksum', /\bchecksum\b/.test(selects[0].columns), selects[0].columns);
  check('第二次 select 不带 checksum', !/\bchecksum\b/.test(selects[1].columns), selects[1].columns);
  eq('download 调用一次', env.downloadCalls.length, 1);
  check('降级后下载不带 checksum（老协议）', env.downloadCalls[0] && !('checksum' in env.downloadCalls[0]),
    JSON.stringify(env.downloadCalls[0]));
  check('降级成功，返回版本号', res && res.version === '3.8.1', JSON.stringify(res));
}
{
  // 不是「缺列」的报错不许降级 —— 那是真故障，重查只是把错误藏起来
  const env = setupEnv(async () => ({ id: 'x' }));
  const { client, selects } = makeClient({
    error: { code: '42501', message: 'permission denied for table app_versions' },
  });
  setUpdateSupabase(client);
  const res = await checkForUpdate();
  eq('权限类错误不降级（只查一次）', selects.length, 1);
  eq('没有下载', env.downloadCalls.length, 0);
  check('失败被静默降级（返回 null）', res === null, JSON.stringify(res));
}

// ---------------------------------------------------------- 汇总
console.log(`\n${'='.repeat(48)}`);
if (fail === 0) {
  console.log(`✓ 热更 checksum 回归全部通过（${pass} 项）`);
  process.exit(0);
}
console.error(`✗ 热更 checksum 回归失败：${fail} 项失败 / 共 ${pass + fail} 项`);
process.exit(1);
