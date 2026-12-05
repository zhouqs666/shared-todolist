#!/usr/bin/env node
/**
 * 发布链路的「库指向」正则一致性检查（纯静态，零依赖，秒级）
 *
 * 为什么要有这个文件（2026-12-04 实测事故）：
 *   `public/js/supabase.js` 的**文件头注释里写着改写用的正则字面量本身**：
 *
 *     "改写目标（正则 `/const SUPABASE_URL = '[^']*';/` 的首个匹配必须是它），勿改格式"
 *
 *   而 `release-apk.mjs` 的门禁用的是**少了结尾分号**的版本：
 *
 *     /const SUPABASE_URL = '([^']*)'/     ← 没有 ';'
 *
 *   正则没有分号时会匹配到**注释里那行**（因为注释里的字面量形如 `'[^']*';"`，
 *   少分号的正则能吃下 `'[^`），取出来的"URL"变成 `[^` ——
 *   于是门禁报「assets 未指向生产库」并**中止发布**。
 *
 *   后果不是"误报一次"，而是：**正式通道 B 从 2026-10-06 双环境改造那次加注释起
 *   就一直是坏的**（线上正式壳因此停在 9 月的 2.1.28，半年没发过正式壳），
 *   而它自己报的是"疑似测试构建残留"——**错误信息指向了错误的方向**。
 *
 * 检查项：
 *   1. 用**带分号**的正则能从 supabase.js 取到主默认（= 生产库）
 *   2. 同一份源码里，**少了分号**的正则取到的不是主默认（把陷阱钉住：注释还在，
 *      谁再写一次不带分号的正则就会取错值）
 *   3. 四个用到该正则的地方（release-apk / release-test / build-test-apk / serve-test）
 *      **写法一致且都带分号**
 *   4. 带分号的改写能把主默认换成目标 URL（改的是**真代码行**，不是注释）
 *
 * 运行：node scripts/test_release_guards.mjs
 */
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

let pass = 0;
let fail = 0;
function check(name, cond, detail = '') {
  if (cond) { pass++; console.log(`  OK ${name}`); }
  else { fail++; console.error(`  ✗ ${name}${detail ? ' —— ' + detail : ''}`); }
}

const PROD_URL = 'https://zyceucmmtstszdnugimn.supabase.co';
const TEST_URL = 'https://fsmzgpkldwulmzlukvke.supabase.co';

// 带分号（正确）/ 不带分号（陷阱）两种正则
const RE_OK = /const SUPABASE_URL = '([^']*)';/;
const RE_TRAP = /const SUPABASE_URL = '([^']*)'/;

const src = readFileSync(join(ROOT, 'public', 'js', 'supabase.js'), 'utf8');

console.log('\n== 1. 带分号的正则取到主默认 ==');
{
  const m = src.match(RE_OK);
  check('能匹配到主默认', !!m);
  check('主默认 = 生产库', m && m[1] === PROD_URL, m ? m[1] : '(未匹配)');
}

console.log('\n== 2. 陷阱仍在：注释里那行会让「无分号」正则取错值 ==');
{
  const trap = src.match(RE_TRAP);
  const ok = src.match(RE_OK);
  check('注释里的正则字面量仍存在（陷阱来源）', /正则 `\/?const SUPABASE_URL/.test(src) || /const SUPABASE_URL = '\[\^'\]\*'/.test(src),
    '注释若已被删除，本项断言需要同步更新');
  check('无分号的正则取到的 ≠ 主默认（正是 bug 的形状）',
    !!trap && !!ok && trap[1] !== ok[1],
    trap ? `无分号取到「${trap[1]}」` : '(未匹配)');
}

console.log('\n== 3. 四处写法一致且都带分号 ==');
{
  const files = [
    'scripts/release-apk.mjs',
    'scripts/release-test.mjs',
    'scripts/build-test-apk.mjs',
    'scripts/serve-test.mjs',
  ];
  for (const f of files) {
    const code = readFileSync(join(ROOT, f), 'utf8');
    // 找所有出现 `const SUPABASE_URL` 正则字面量的地方
    const uses = [...code.matchAll(/const SUPABASE_URL = '\\?\[?'?\^\?'?\]\*'/g)];
    const all = [...code.matchAll(/\/(?![/*])[^\n/]*const SUPABASE_URL[^\n/]*\/[gimsuy]*/g)];
    const withSemicolon = all.filter((m) => /;/.test(m[0].replace(/\\;/g, ';')) && /';\)|';/.test(m[0]));
    check(`${f}：用到该正则且带结尾分号`,
      all.length > 0 && all.length === withSemicolon.length,
      `共 ${all.length} 处，带分号 ${withSemicolon.length} 处`);
  }
}

console.log('\n== 4. 改写能命中真代码行 ==');
{
  const rewritten = src.replace(RE_OK, `const SUPABASE_URL = '${TEST_URL}';`);
  const line = rewritten.split('\n').find((l) => l.startsWith('const SUPABASE_URL = '));
  check('改写后主默认行 = 测试库', line === `const SUPABASE_URL = '${TEST_URL}';`, line);
  check('注释行没有被改（说明匹配的是代码行）',
    rewritten.includes("正则 `/const SUPABASE_URL = '[^']*';/`"));
}

console.log('\n== 5. 发布成功后必须把**刚发布的那份**留档到桌面 ==');
{
  // 2026-12-05 实测：release-apk.mjs 原来**不**拷桌面，而 runbook 写着"本地跑时覆盖
  // ~/Desktop/有爱.apk" ⇒ 发完 2.8.5，桌面上还是 2.8.4 —— 用户装的就是那个旧文件。
  // ⇒ 这条把"桌面留档"钉成机器判定：拷贝 + SHA-256 比对，两样都得在。
  const code = readFileSync(join(ROOT, 'scripts', 'release-apk.mjs'), 'utf8');
  check('release-apk.mjs 有桌面留档这一步',
    code.includes("'有爱.apk'") && code.includes("'Desktop'"),
    '找不到 ~/Desktop/有爱.apk 的拷贝');
  check('桌面留档后必须比对 SHA-256（不一致就报错退出）',
    code.includes('copied !== sha256'),
    '没看到 SHA-256 比对');
  check('桌面留档发生在**上传与写表之后**（不许在发布失败时覆盖桌面）',
    code.indexOf('桌面留档') > code.indexOf('写入 app_native_versions 表'),
    '顺序不对：留档早于写表');
  // runbook 曾经写着"本地跑时覆盖 ~/Desktop/有爱.apk"，而脚本根本不拷 ⇒ 文档说谎
  const runbook = readFileSync(join(ROOT, 'docs', 'release-runbook.md'), 'utf8');
  check('runbook 对桌面留档的描述与脚本一致（不再声称脚本会拷）',
    !runbook.includes('（本地跑时）覆盖 `~/Desktop/有爱.apk`'),
    'runbook 仍写着"本地跑时覆盖桌面 APK"，但脚本在这次改动前根本不拷');
}

console.log(`\n${'='.repeat(48)}`);
if (fail === 0) {
  console.log(`✓ 发布链路库指向正则一致性检查通过（${pass} 项）`);
  process.exit(0);
}
console.error(`✗ 检查失败：${fail} 项失败 / 共 ${pass + fail} 项`);
process.exit(1);
