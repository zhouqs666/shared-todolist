/**
 * 测试通道热更新发布脚本（只发【测试项目】，与生产 release.mjs 完全隔离）
 *
 * 用法：
 *   node scripts/release-test.mjs <版本号> [选项]
 *
 * 示例：
 *   node scripts/release-test.mjs 3.5.1
 *   node scripts/release-test.mjs 3.5.1 --notes "引导重教" --from-git origin/main
 *   node scripts/release-test.mjs 3.5.1 --dry-run
 *
 * 与生产 release.mjs 的差异：
 *   - 目标库：app-e2e/.env.test 的 E2E_SUPABASE_URL（测试项目），启动即校验 ≠ 生产库
 *   - 认证：测试项目的 service_role key（E2E_SUPABASE_SERVICE_ROLE_KEY，同生产模式——
 *     release.mjs 用生产 service key）；测试库的表/bucket 由
 *     supabase/migration-test-release-channel.sql 建立（仅测试项目执行）
 *   - 内容护栏（铁律一，双环境切换后的新语义）：包内主默认 URL 必须 == 测试库
 *     （无标记设备的默认去向）+ 必须含 app_env 标记逻辑（切换能力）——
 *     check-test-schema 对启用包做同校验兜底
 *   - 无审批门/无 required checks/无设备冒烟仪式：测试发版面向业主本人，数据可随写随清
 *
 * 版本序列：独立于生产（各自的表各自唯一），建议与「打算发布的生产版本号」对齐。
 * 生效时机：真机测试包下次冷启动自动下载，再次启动生效（与生产同机制）。
 */

import { createClient } from '@supabase/supabase-js';
import {
  existsSync, mkdirSync, unlinkSync, statSync, cpSync, rmSync, readFileSync,
} from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { assertNewerThanLatest, compareVersions } from './_lib-version-check.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');
const PUBLIC_DIR = join(ROOT, 'public');

// ---------- 参数解析 ----------
const args = process.argv.slice(2);
if (args.length === 0 || args.includes('-h') || args.includes('--help')) {
  console.log(`测试通道热更新发布脚本（只发测试项目）

用法：
  node scripts/release-test.mjs <版本号> [选项]

选项：
  --notes "<说明>"      更新说明（可选，自动附带 commit 溯源）
  --from-git <ref>      内容取自该 git ref 的 public/（默认 = 当前工作树；
                        共享工作树上若停着别的分支，用它指定要测的内容）
  --dry-run             只打 zip 不上传，预演
  -h, --help            显示帮助
`);
  process.exit(0);
}

const VERSION = args[0];
if (!/^\d+\.\d+\.\d+$/.test(VERSION)) {
  console.error(`✗ 版本号格式错误：${VERSION}，应为 x.y.z`);
  process.exit(1);
}

let notes = '';
let dryRun = false;
let fromGit = null;
for (let i = 1; i < args.length; i++) {
  if (args[i] === '--notes') notes = args[++i] || '';
  else if (args[i] === '--dry-run') dryRun = true;
  else if (args[i] === '--from-git') fromGit = args[++i] || null;
}
if (fromGit === '') {
  console.error('✗ --from-git 需要跟一个 git ref（commit / tag / 分支名）');
  process.exit(1);
}

// ---------- 凭据（全部来自本地 env 文件，不入库） ----------
/**
 * 测试通道内容校验（铁律一，双环境切换后的新语义；发布前与发布后回读共用）：
 *   ① 主默认 URL == 测试库 —— 无标记设备（app_env 缺省）的默认去向；
 *   ② 含 app_env 标记逻辑 —— 老式单环境包上设备切换环境无效，属坏包。
 * 失败抛 Error（调用方决定 exit 还是传播）。
 */
function assertTestChannelContent(sbJsSource) {
  // 带分号尾巴：源文件头部注释里有同款正则字面，无分号会被它骗到（实测踩过）
  const primaryUrl = (sbJsSource.match(/const SUPABASE_URL = '([^']*)';/) || [])[1];
  if (primaryUrl !== TEST_URL) {
    throw new Error(`主默认 URL = ${primaryUrl || '(未解析到)'}，应为测试库 ${TEST_URL}（测试通道的包无标记设备默认进测试库）`);
  }
  if (!sbJsSource.includes('app_env')) {
    throw new Error('supabase.js 不含 app_env 环境标记逻辑（老式单环境包，设备上切换环境不会生效）');
  }
}

function loadDotenv(filePath) {
  if (!existsSync(filePath)) return {};
  const out = {};
  for (const line of readFileSync(filePath, 'utf8').split('\n')) {
    const t = line.trim();
    if (!t || t.startsWith('#') || !t.includes('=')) continue;
    const eq = t.indexOf('=');
    let v = t.slice(eq + 1).trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    out[t.slice(0, eq).trim()] = v;
  }
  return out;
}
const testEnv = loadDotenv(join(ROOT, 'app-e2e', '.env.test'));
const TEST_URL = testEnv.E2E_SUPABASE_URL;
const TEST_ANON_KEY = testEnv.E2E_SUPABASE_ANON_KEY; // 进包：设备端应用就是用它访问测试项目
const TEST_SERVICE_KEY = testEnv.E2E_SUPABASE_SERVICE_ROLE_KEY;
const PROD_URL = loadDotenv(join(ROOT, '.env')).SUPABASE_URL;

if (!TEST_URL || !TEST_ANON_KEY || !TEST_SERVICE_KEY) {
  console.error('✗ app-e2e/.env.test 缺少 E2E_SUPABASE_URL / E2E_SUPABASE_ANON_KEY / E2E_SUPABASE_SERVICE_ROLE_KEY');
  process.exit(1);
}
// 【铁律一 fail-closed】目标必须是测试项目：URL 与生产库相同直接拒绝
if (!PROD_URL) {
  console.error('✗ 根 .env 读不到 SUPABASE_URL（生产库地址），无法做隔离比对');
  process.exit(1);
}
if (TEST_URL === PROD_URL) {
  console.error('✗ 测试库 URL 与生产库相同，拒绝发版（铁律一：测试必须物理隔离）');
  process.exit(1);
}

// ---------- 主流程 ----------
async function main() {
  console.log(`\n🧪 测试通道发布热更新版本 ${VERSION}（→ 测试项目）\n`);
  console.log(`  测试库：${TEST_URL}`);

  // 1. service_role 客户端（与生产 release.mjs 同构；写权限绕 RLS，读用于守卫与回读）
  const sb = createClient(TEST_URL, TEST_SERVICE_KEY, { auth: { persistSession: false } });
  const { error: pingErr } = await sb.from('app_versions').select('version').limit(1);
  if (pingErr) {
    console.error(`✗ 测试项目热更新表不可用（${pingErr.message}）\n`
      + '  → 先对测试项目执行基线迁移：node scripts/apply-sql.mjs supabase/migration-test-release-channel.sql --project test --apply');
    process.exit(1);
  }
  console.log('  ✓ 热更新表就绪（service_role 写通道）');

  // 2. 幂等预检：这个号是不是已经发过？
  //    2026-12-14 两次实发（3.5.3 / 3.10.4）都出现「✗ 版本号必须大于最高 X」而 X 正是本次的号，
  //    但发布其实已经成功（行 + 对象 + checksum 全在）。原提示会把人引向"版本号太低"，
  //    进而用更高号重发、浪费版本号。这里先查存在性，把语义纠正为"已发布过，别重发"。
  const { data: existingRow } = await sb.from('app_versions')
    .select('version, storage_path, enabled').eq('version', VERSION).maybeSingle();
  if (existingRow) {
    const { data: objList } = await sb.storage.from('app_updates').list('releases', { search: `${VERSION}.zip` });
    const hasObj = Array.isArray(objList) && objList.some((o) => o.name === `${VERSION}.zip`);
    console.error(`✗ 测试库已存在版本 ${VERSION}（enabled=${existingRow.enabled}，包对象${hasObj ? '在' : '缺失'}）。`);
    console.error('  若上一次发布已成功（行为 enabled + 对象可下载 + checksum 一致），不要重发；');
    console.error('  要改内容请用更高版本号（同号在客户端判定为「无更新」，覆盖不了设备）。');
    if (!hasObj) {
      console.error('  ⚠️ 对象缺失 = 客户端下载会失败且静默：先补发对象，或下线该行。');
    }
    process.exit(1);
  }

  // 3. 版本守卫：测试项目内版本号必须语义化大于历史最高（含已下线，同生产语义）
  await assertNewerThanLatest(sb, 'app_versions', 'version', VERSION,
    '  测试通道同理：版本号低，测试包判定无更新，永远收不到。');

  // 2a.【fail-closed】测试版本还必须高于**生产通道最高版本**（2026-12-14 事故）
  //
  // 为什么测试库内的守卫不够：Capgo 的 bundle 是**跨环境共享**的 —— 设备切到测试环境时，
  // 本地 bundle 仍是生产通道最后一次下发的那个版本，不会重置。而客户端判定是
  // 「服务端版本 <= 本地版本 → 无更新」（update.js compareVersions），所以只要测试版本
  // 低于生产最高，切环境后恒判定无更新：角标变了、库连对了、功能一条都不会来。
  // 实测：测试发 3.5.3，生产已到 3.10.2 → 手机切测试环境后毫无变化。
  // 这类"静默无更新"与 2026-08-07 同形（版本号低 → 用户永远收不到），只是错位发生在两条通道之间。
  const prodKey = process.env.SUPABASE_KEY || loadDotenv(join(ROOT, '.env')).SUPABASE_KEY;
  if (!PROD_URL || !prodKey) {
    console.error('✗ 读不到生产库凭据（SUPABASE_URL / SUPABASE_KEY），无法校验跨通道版本号，已中止。');
    console.error('  说明：bundle 跨环境共享，测试版本必须高于生产最高，否则设备收到的是"无更新"。');
    process.exit(1);
  }
  const prodSb = createClient(PROD_URL, prodKey, { auth: { persistSession: false } });
  const { data: prodRows, error: prodErr } = await prodSb.from('app_versions').select('version');
  if (prodErr) {
    console.error(`✗ 查询生产通道版本失败：${prodErr.message}（跨通道版本守卫无法判定，已中止）`);
    process.exit(1);
  }
  let highestProd = null;
  for (const row of prodRows || []) {
    if (!highestProd || compareVersions(row.version, highestProd) > 0) highestProd = row.version;
  }
  if (highestProd && compareVersions(VERSION, highestProd) <= 0) {
    console.error(`✗ 版本号 ${VERSION} 不高于生产通道最高 ${highestProd}，已中止发布。`);
    console.error(`  原因：设备切环境时本地 bundle 仍是生产通道下发的 ${highestProd}，`);
    console.error('        客户端判定「服务端版本 <= 本地版本 → 无更新」⇒ 测试环境看不到任何新功能。');
    console.error(`  修复：用一个大于 ${highestProd} 的版本号重发（例如按生产序列下一个号）。`);
    process.exit(1);
  }
  console.log(`  ✓ 跨通道版本守卫通过（生产最高 ${highestProd || '无记录'} < ${VERSION}）`);

  // 2b.【fail-closed】测试库也必须有 checksum 列 —— 测试壳正是带 Capgo ≥8.52 的那类，
  //     缺这一列 = 测试通道发出去的版本在真机上装不上（且失败是静默的）。
  const { error: checksumColErr } = await sb
    .from('app_versions').select('checksum').limit(1);
  if (checksumColErr) {
    console.error('✗ 测试库的 app_versions 表缺少 checksum 列，已中止发布。');
    console.error('  原因：Capgo ≥8.52 的 CapacitorUpdater 要求 download() 带 sha256 校验和。');
    console.error('  修复：先给测试库执行迁移：');
    console.error('    node scripts/apply-sql.mjs supabase/migration-app-hot-update-checksum.sql --project test --apply');
    process.exit(1);
  }

  const META_RE = /<meta name="app-version" content="[^"]*" \/>/;

  // 3. 溯源（记进 notes，翻表就知道这个测试包是哪个 commit）
  let sha = null;
  try {
    const ref = fromGit || 'HEAD';
    sha = execFileSync('git', ['rev-parse', '--verify', `${ref}^{commit}`],
      { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  } catch { /* 溯源失败不阻塞 */ }

  const TMP_DIR = join(ROOT, '.release-tmp');
  if (!existsSync(TMP_DIR)) mkdirSync(TMP_DIR);
  const ZIP_PATH = join(TMP_DIR, `release-test-${VERSION}.zip`);
  if (existsSync(ZIP_PATH)) unlinkSync(ZIP_PATH);
  const STAGE_DIR = join(TMP_DIR, 'stage-test');
  const GIT_SRC_DIR = join(TMP_DIR, 'git-src-test');
  const GIT_TAR_PATH = join(TMP_DIR, 'public-from-git-test.tar');

  try {
    // 4. 暂存副本 + 注入版本号（不动仓库工作区——工作树可能停着别的分支）
    rmSync(STAGE_DIR, { recursive: true, force: true });
    if (fromGit) {
      let shaRef;
      try {
        shaRef = execFileSync('git', ['rev-parse', '--verify', `${fromGit}^{commit}`],
          { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
      } catch {
        console.error(`✗ 找不到 git ref：${fromGit}`);
        process.exit(1);
      }
      try {
        execFileSync('git', ['cat-file', '-e', `${shaRef}:public/index.html`], { cwd: ROOT, stdio: 'pipe' });
      } catch {
        console.error(`✗ ${fromGit} 里没有 public/index.html，不能作为发版内容来源`);
        process.exit(1);
      }
      console.log(`  → 内容取自 ${fromGit}（${shaRef.slice(0, 8)}）`);
      rmSync(GIT_SRC_DIR, { recursive: true, force: true });
      mkdirSync(GIT_SRC_DIR, { recursive: true });
      execFileSync('git', ['archive', `--output=${GIT_TAR_PATH}`, shaRef, 'public'], { cwd: ROOT });
      execFileSync('tar', ['-xf', GIT_TAR_PATH, '-C', GIT_SRC_DIR]);
      cpSync(join(GIT_SRC_DIR, 'public'), STAGE_DIR, { recursive: true });
    } else {
      console.log('  → 复制当前工作树 public/ 到暂存目录并注入版本号 ...');
      cpSync(PUBLIC_DIR, STAGE_DIR, { recursive: true });
    }
    const stagedIndex = join(STAGE_DIR, 'index.html');
    const stagedHtml = await readFile(stagedIndex, 'utf8');
    if (!META_RE.test(stagedHtml)) {
      console.error('✗ index.html 未找到 <meta name="app-version">');
      process.exit(1);
    }
    await writeFile(stagedIndex, stagedHtml.replace(
      META_RE, `<meta name="app-version" content="${VERSION}" />`
    ), 'utf8');

    // 4b. 测试包专属改写：supabase.js 指向测试库（build-test-apk.mjs 对 APK assets 做的
    //     同一件事——不发这步，真机测试包热更后会读写生产库，铁律一）。anon key 本就是
    //     设计公开的；service key 绝不进包。
    const stagedSbPath = join(STAGE_DIR, 'js', 'supabase.js');
    let stagedSb = await readFile(stagedSbPath, 'utf8');
    const sbBefore = stagedSb;
    stagedSb = stagedSb
      .replace(/const SUPABASE_URL = '[^']*';/, `const SUPABASE_URL = '${TEST_URL}';`)
      .replace(/const SUPABASE_ANON_KEY = '[^']*';/, `const SUPABASE_ANON_KEY = '${TEST_ANON_KEY}';`);
    if (stagedSb === sbBefore || !stagedSb.includes(TEST_URL)) {
      console.error('✗ supabase.js 改写失败：URL/KEY 字面量未命中，请检查文件结构');
      process.exit(1);
    }
    await writeFile(stagedSbPath, stagedSb, 'utf8');
    console.log('  ✓ supabase.js 已改写指向测试库');

    // 5. 打包（zip 根目录即 web 内容，@capgo 要求）
    console.log('  → 打包为 zip ...');
    try {
      execFileSync('zip', ['-r', '-q', ZIP_PATH, '.', '-x', './.*'],
        { cwd: STAGE_DIR, stdio: 'pipe' });
    } catch (e) {
      throw new Error(`zip 命令失败：${e.message}（请确认系统已安装 zip）`);
    }
    const zipSize = statSync(ZIP_PATH).size;
    console.log(`  ✓ 已打包：${ZIP_PATH}（${(zipSize / 1024).toFixed(1)} KB）`);

    // 5b. 算 zip 的 sha256（写进 app_versions.checksum，客户端 download() 必须带它）
    const zipBuf = await readFile(ZIP_PATH);
    const checksum = createHash('sha256').update(zipBuf).digest('hex');
    console.log(`  ✓ zip sha256 = ${checksum}`);

    // 6. 回读校验①：meta 进包
    let inZipIndex = '';
    try {
      inZipIndex = execFileSync('unzip', ['-p', ZIP_PATH, 'index.html'],
        { encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 });
    } catch (e) {
      console.error(`✗ 回读校验失败：读不出 zip 内的 index.html（${e.message}）`);
      process.exit(1);
    }
    if (!inZipIndex.includes(`<meta name="app-version" content="${VERSION}" />`)) {
      console.error(`✗ 回读校验不过：包内 app-version 不是 ${VERSION}，拒绝发布。`);
      process.exit(1);
    }
    console.log(`  ✓ 回读校验：包内 meta = ${VERSION}`);

    // 7.【铁律一内容护栏，fail-closed】语义与判据见 assertTestChannelContent（发布后回读共用）
    let inZipSb = '';
    try {
      inZipSb = execFileSync('unzip', ['-p', ZIP_PATH, 'js/supabase.js'],
        { encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 });
    } catch (e) {
      console.error(`✗ 内容护栏校验失败：读不出 zip 内 js/supabase.js（${e.message}）`);
      process.exit(1);
    }
    try {
      assertTestChannelContent(inZipSb);
    } catch (e) {
      console.error(`✗ 内容护栏不过：${e.message}。拒绝发布。`);
      process.exit(1);
    }
    console.log('  ✓ 内容护栏：主默认=测试库 + 含环境切换标记（app_env）');

    if (dryRun) {
      console.log('\n🟡 --dry-run：跳过上传。zip 保留在 .release-tmp/ 供检查。');
      return;
    }

    // 8. 上传 + 写版本表
    const storagePath = `releases/${VERSION}.zip`;
    console.log(`  → 上传到 app_updates/${storagePath} ...`);
    const { error: upErr } = await sb.storage
      .from('app_updates')
      .upload(storagePath, zipBuf, { contentType: 'application/zip', upsert: true });
    if (upErr) throw new Error(`上传失败：${upErr.message}（测试项目缺 app_updates bucket 或写策略？见 migration-test-release-channel.sql）`);
    console.log('  ✓ 上传成功');

    const finalNotes = `[test] ${sha ? `main内容溯源 ${sha.slice(0, 8)}${fromGit ? `（${fromGit}）` : ''}` : '溯源失败'}`
      + `${notes ? '：' + notes : ''}`;
    console.log('  → 写入 app_versions 表...');
    const { error: insErr } = await sb.from('app_versions').insert({
      version: VERSION,
      storage_path: storagePath,
      // checksum：Capgo ≥8.52 强制要求，缺失则真机下载静默失败
      checksum,
      enabled: true,
      notes: finalNotes,
    });
    if (insErr) throw new Error(`写 app_versions 失败：${insErr.message}（缺表或缺写策略？见 migration-test-release-channel.sql）`);
    console.log('  ✓ 版本行已写入（enabled=true）');

    // 9. 发布后回读校验（写成功 ≠ 客户端拿得到，铁律三同款语义）
    const { data: row, error: rowErr } = await sb.from('app_versions')
      .select('version, storage_path, enabled, checksum').eq('version', VERSION).single();
    if (rowErr || !row || row.enabled !== true) {
      throw new Error(`回读失败：版本行不是 enabled=true（${rowErr ? rowErr.message : JSON.stringify(row)}）`);
    }
    const { data: signed, error: signErr } = await sb.storage
      .from('app_updates').createSignedUrl(storagePath, 60);
    if (signErr || !signed?.signedUrl) throw new Error(`签名 URL 生成失败：${signErr?.message}`);
    const dl = await fetch(signed.signedUrl);
    if (!dl.ok) throw new Error(`回读下载失败：HTTP ${dl.status}`);
    const dlBuf = Buffer.from(await dl.arrayBuffer());
    // checksum 一致性：客户端 Capgo ≥8.52 靠它才装得上，对不上就是静默失败
    const dlChecksum = createHash('sha256').update(dlBuf).digest('hex');
    if (row.checksum !== dlChecksum) {
      throw new Error(`回读校验不过：checksum 不一致（表=${row.checksum}，实际=${dlChecksum}）`);
    }
    console.log('  ✓ 回读校验：checksum 一致');
    const TMP_DL = join(TMP_DIR, `readback-test-${VERSION}.zip`);
    await writeFile(TMP_DL, dlBuf);
    const dlMeta = execFileSync('unzip', ['-p', TMP_DL, 'index.html'],
      { encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 });
    if (!dlMeta.includes(`<meta name="app-version" content="${VERSION}" />`)) {
      throw new Error('回读校验不过：下载到的包内 meta 不是本次版本');
    }
    const dlSb = execFileSync('unzip', ['-p', TMP_DL, 'js/supabase.js'],
      { encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 });
    try {
      assertTestChannelContent(dlSb);
    } catch (e) {
      throw new Error(`回读校验不过：下载到的包 ${e.message}`);
    }
    console.log(`  ✓ 回读校验通过：版本行 enabled、对象可下载（${(dlBuf.length / 1024).toFixed(1)} KB）、主默认=测试库 + 含切换标记`);

    console.log(`
✅ 测试通道发布成功！
   版本：${VERSION}（测试项目 app_versions）
   说明：${finalNotes}
   真机测试包下次冷启动自动下载，再次启动生效。`);
  } finally {
    rmSync(STAGE_DIR, { recursive: true, force: true });
    rmSync(GIT_SRC_DIR, { recursive: true, force: true });
    try { if (existsSync(GIT_TAR_PATH)) unlinkSync(GIT_TAR_PATH); } catch { /* ignore */ }
  }
}

main().catch((e) => {
  console.error(`\n✗ ${e.message}`);
  process.exit(1);
});
