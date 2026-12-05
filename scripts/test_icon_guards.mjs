#!/usr/bin/env node
/**
 * 图标守卫的反例测试 —— 证明 `check-icon-assets.mjs` 的断言**真的会变红**。
 *
 * 为什么需要这个文件（2026-12-04 独立审查抓出 4 条假绿之后）：
 *   「检查脚本全绿」这句话本身没有信息量。真正的问题是：
 *   **把产物搞坏之后，它真的会红吗？**
 *   审查实测出 5 种坏产物，检查脚本**全部放行**（半透明心心除外）：
 *     ① 改了源但没重跑生成脚本 ⇒ 产物还是旧的 ⇒ 像素全对 ⇒ 绿
 *     ② 产物被截断（坏拷贝 / 中断的 checkout）⇒ 解码器把缺失当 0 ⇒ 绿
 *     ③ 粉色实心圆（业主投诉的那个本体）⇒ 四角透明 + 中心不透明 ⇒ 绿
 *     ④ 裸心形冒充 PWA 图标（用错源生成）⇒ 绿
 *     ⑤ 手改产物 ⇒ 绿
 *   这五条现在都被守卫挡住。本文件把反例**固化成用例**，
 *   以后谁动了守卫（放宽阈值、删断言、改判定），CI 会立刻红。
 *
 * 2026-12-05 第四版图标新增六个反例（配合"恢复自适应图标 + 背景层全透明"）：
 *   ⑧ 自适应图标定义被删掉（退回 legacy ⇒ 桌面图标又套系统白圈）
 *   ⑨ 背景层被改成不透明（"外圈"回来了）
 *   ⑩ 前景的心超出 66dp 安全圆（会被启动器圆形遮罩裁掉一截）
 *   ⑪ adaptive XML **注释里**塞一条假的透明 background（正则先命中注释 ⇒ 假绿）
 *   ⑫ 背景层指向"提到过 transparent 但其实不透明"的 drawable（宽松文本匹配 ⇒ 假绿）
 *   ⑬ adaptive XML 的根标签被写成 <vector>（aapt 照样编译通过，但设备会退回 legacy）
 *
 * 2026-12-05 第五版图标（业主选定「粉底 + 奶白手写字标 l♥ve」）把 ⑨⑪⑫ **语义反转**，
 * 并新增三条：
 *   ⚠️ 第四版把"背景层必须透明"当成铁律写进了守卫 —— 那是**错的**：
 *      Android 8.0 的 AdaptiveIconDrawable.draw() 会先 `drawColor(Color.BLACK)`
 *      把整块画布铺成不透明黑，再画背景层 ⇒ 背景层写"透明色" = 在黑底上画透明色
 *      = 什么都没画 ⇒ **黑底原样露出**（真机实证：纯黑圆盘）。
 *      ⇒ 反过来：**背景层必须是不透明位图**（`@mipmap/ic_launcher_background`）。
 *   ⇒ 反例 ⑨ 改成：背景层换成 `@android:color/transparent` ⇒ **必须变红**。
 *   ⇒ 反例 ⑪ 改成：注释里塞一条假的 `@mipmap/ic_launcher_background`，
 *      真实背景层改成透明色 ⇒ **必须变红**（不去注释的正则会先命中注释里的假值 ⇒ 假绿）。
 *   ⇒ 反例 ⑫ 改成：背景层指向一个"文件里提到过 ic_launcher_background、但本身是透明
 *      shape"的 drawable ⇒ **必须变红**（宽松文本匹配会放行）。
 *   ⇒ 反例 ⑭：XML 正确、但背景位图本身是透明的 ⇒ 必须变红（位图层坏了）。
 *   ⇒ 反例 ⑮：前景被换成上一版的粉心（不是奶白字标）⇒ 必须变红。
 *   ⇒ 反例 ⑯：前景被换成纯白方块（一坨，不是字标）⇒ 必须变红。
 *
 * 判据不是"输出为空"，而是"**能真的变红**"——与 AGENTS.md 凭据自查同一条纪律。
 *
 * 用法：node scripts/test_icon_guards.mjs
 * 不连网络、不连数据库、不需要 Chrome（反例全部用现成产物改造）。
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertProduct } from './_lib-render-verify.mjs';
import { makePng } from './_lib-png-build.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SANDBOX = mkdtempSync(join(tmpdir(), 'icon-guards-'));

let fail = 0;
function check(name, cond, detail = '') {
  if (cond) console.log(`  OK ${name}`);
  else { fail++; console.error(`  ✗ ${name}${detail ? ' —— ' + detail : ''}`); }
}

// ── 搭建沙箱（只拷检查脚本需要的东西）───────────────────────
const CHECK = join(SANDBOX, 'scripts', 'check-icon-assets.mjs');

/**
 * ⚠️ 整个反例主体必须包在 try/finally 里：
 *   否则中途任何一次未捕获异常都会跳过清理，在 os.tmpdir() 里留下 1.6 MB 的沙箱
 *   越积越多（复核实测过：0 → 1 个残留目录）。
 */
try {
  // ── 搭沙箱（放在 try 里：准备失败时的 process.exit 也必须走 finally）──
  const COPIED = [
    'scripts/check-icon-assets.mjs',
    'scripts/_lib-png.mjs',
    'scripts/icon-assets.lock.json',
    'scripts/icon-source',
    'android/app/src/main/res',
    'public/icons',
    'public/manifest.webmanifest',
    'public/favicon.svg',
  ];
  for (const rel of COPIED) {
    const from = join(ROOT, rel);
    if (!existsSync(from)) {
      console.error(`✗ 沙箱准备失败：仓库里没有 ${rel}`);
      process.exit(1);
    }
    cpSync(from, join(SANDBOX, rel), { recursive: true });
  }

/** 在沙箱里跑检查脚本，返回 { code, out } */
function runCheck() {
  try {
    const out = execFileSync('node', [CHECK], { encoding: 'utf8', stdio: 'pipe' });
    return { code: 0, out };
  } catch (err) {
    return { code: err.status ?? 1, out: `${err.stdout || ''}${err.stderr || ''}` };
  }
}

function assertGreen(label) {
  const r = runCheck();
  check(`${label} —— 基准状态是绿的`, r.code === 0,
    r.code !== 0 ? `退出码 ${r.code}\n${r.out.split('\n').filter(l => l.includes('✗')).slice(0, 4).join('\n')}` : '');
}

function assertRed(label, needle) {
  const r = runCheck();
  check(`${label} —— 检查脚本变红`, r.code !== 0, `退出码 ${r.code}（没变红！）`);
  if (r.code !== 0 && needle) {
    // ⚠️ 必须匹配 **✗ 行**，不能只判断"输出里出现过这个词"：
    //   输出里同时有 OK 行和 ✗ 行，只用 includes 会把**别的产物的 OK 行**当成命中，
    //   于是"把阈值放宽到形状层失效"这种回归照样判 PASS（复核实测过）。
    const failing = r.out.split('\n').filter(l => l.includes('✗') && !l.includes('一致性检查失败'));
    check(`${label} —— 报的是预期的那条`, failing.some(l => l.includes(needle)),
      `✗ 行里找不到「${needle}」；实际的 ✗ 行：\n    ${failing.slice(0, 4).join('\n    ')}`);
  }
}

/**
 * 把沙箱里 lock 文件的某条产物 hash 同步成磁盘现状。
 *
 * 为什么需要：lock 会先于形状断言抓到"产物被改过"，
 * 于是**形状层根本没被测到**。要单独验证形状层，就得先把 lock 对齐，
 * 让唯一的失败原因就是形状断言。
 */
function syncLock(relPath) {
  const lockPath = join(SANDBOX, 'scripts', 'icon-assets.lock.json');
  const lock = JSON.parse(readFileSync(lockPath, 'utf8'));
  const hash = createHash('sha256').update(readFileSync(join(SANDBOX, relPath))).digest('hex');
  lock.products[relPath] = hash;
  writeFileSync(lockPath, JSON.stringify(lock, null, 2) + '\n');
}

/**
 * 把沙箱里 lock 文件的某条**源** hash 同步成磁盘现状。
 *
 * 为什么需要（反例 7）：改了源文件后，lock 会先于形状断言抓到"源与磁盘不一致"，
 * 于是**心形路径那条断言根本没被测到** ⇒ 必须先对齐 lock，
 * 让唯一的失败原因就是我们要验证的那条断言。
 */
function syncLockSource(key, relPath) {
  const lockPath = join(SANDBOX, 'scripts', 'icon-assets.lock.json');
  const lock = JSON.parse(readFileSync(lockPath, 'utf8'));
  const hash = createHash('sha256').update(readFileSync(join(SANDBOX, relPath))).digest('hex');
  lock.sources[key].sha256 = hash;
  writeFileSync(lockPath, JSON.stringify(lock, null, 2) + '\n');
}

/** 把沙箱恢复到"干净"状态：重拷被改过的文件 */
function restore(...rels) {
  for (const rel of rels) {
    const from = join(ROOT, rel);
    const to = join(SANDBOX, rel);
    rmSync(to, { force: true, recursive: true });
    cpSync(from, to, { recursive: true });
  }
}

/**
 * 合成一颗"裸心"（没有底衬的粉色心形）。
 *
 * 用途：冒充"用错源生成"的产物（第四版反例 ⑤ 的第五版等价物）——
 *   PWA 图标必须是不透明底 + 心；拿一颗裸心去 ⇒ 底没了。
 */
function bareHeartPng(size, scale = 0.42) {
  return makePng(size, size, (x, y) => {
    const u = (x - (size - 1) / 2) / (size * scale);
    const v = (y - (size - 1) / 2) / (size * scale);
    const t = Math.pow(u * u + v * v - 1, 3) - u * u * Math.pow(v, 3);
    return t <= 0 ? [214, 101, 143, 255] : [0, 0, 0, 0];
  });
}

// ── 反例 0：基准必须绿 ─────────────────────────────────────
console.log('\n== 反例 0：基准状态==');
assertGreen('未改动的沙箱');

// ── 反例 0b：渲染产物的落盘校验（R1）───────────────────────
// Chrome 在"目录不存在 / 目录只读"时依然 exit 0 但**一个字节都没写**，
// 只看退出码 ⇒ 生成脚本报"全部成功"而磁盘上还是旧图标。
// 这条校验（scripts/_lib-render-verify.mjs）必须对每种假产物都报错。
console.log('\n== 反例 0b：渲染产物的落盘校验==');
{
  const probe = join(SANDBOX, 'probe.png');
  check('产物校验：文件不存在 → 报错', !(() => {
    try { assertProduct(probe, 48, 48); return true; } catch { return false; }
  })(), '没有抛错');
  check('产物校验：文件不存在 → 报错信息说人话', (() => {
    try { assertProduct(probe, 48, 48); return false; } catch (e) { return e.message.includes('没有产出文件'); }
  })());

  writeFileSync(probe, Buffer.alloc(0));
  check('产物校验：空文件 → 报错', (() => {
    try { assertProduct(probe, 48, 48); return false; } catch { return true; }
  })());

  writeFileSync(probe, Buffer.from('not a png at all'));
  check('产物校验：不是 PNG → 报错', (() => {
    try { assertProduct(probe, 48, 48); return false; } catch { return true; }
  })());

  writeFileSync(probe, makePng(16, 16, () => [1, 2, 3, 255]));
  check('产物校验：尺寸不对 → 报错', (() => {
    try { assertProduct(probe, 48, 48); return false; } catch (e) { return e.message.includes('尺寸'); }
  })());

  writeFileSync(probe, makePng(48, 48, () => [1, 2, 3, 255]));
  check('产物校验：合法产物 → 放行', (() => {
    try { assertProduct(probe, 48, 48); return true; } catch { return false; }
  })());
  rmSync(probe, { force: true });
}

// ── 反例 1：改了源但没重跑生成脚本 ─────────────────────────
console.log('\n== 反例 1：改了源却没重跑生成脚本==');
{
  // ⚠️ 第五版起，"桌面粉底"的渐变终点色在 **背景层源**（app-icon-bg.svg）里，
  //    不在主源（app-icon.svg 已经是奶白字标）—— 改错文件等于没改。
  const f = join(SANDBOX, 'scripts', 'icon-source', 'app-icon-bg.svg');
  const src = readFileSync(f, 'utf8');
  // ⚠️ 必须先确认"这一处颜色真的存在"：改一个不存在的字符串等于没改，
  // 而"没改"恰恰是这条反例要断言的场景 ⇒ 断言会**假绿**。
  const needle = '#c03068';
  check('反例 1 的前提：源里确实有要改的颜色', src.includes(needle), `没找到 ${needle}`);
  const changed = src.replace(needle, '#c03069');
  check('反例 1 的前提：文件内容真的变了', changed !== src);
  writeFileSync(f, changed);
  assertRed('改了源没重跑', 'lock 里的源 bg 与磁盘一致');
  restore('scripts/icon-source');
}

// ── 反例 2：产物被手工改动 ─────────────────────────────────
console.log('\n== 反例 2：产物被手工改动==');
{
  const rel = 'android/app/src/main/res/mipmap-xxxhdpi/ic_launcher.png';
  const f = join(SANDBOX, rel);
  const buf = readFileSync(f);
  buf[buf.length - 20] ^= 0xff;  // 翻一个字节
  writeFileSync(f, buf);
  assertRed('产物被手改', 'lock 里的产物未被手改');
  restore(rel);
}

// ── 反例 3：产物被截断 ─────────────────────────────────────
console.log('\n== 反例 3：产物被截断（坏拷贝 / 中断的 checkout）==');
{
  const rel = 'android/app/src/main/res/mipmap-mdpi/ic_launcher.png';
  const f = join(SANDBOX, rel);
  const buf = readFileSync(f);
  writeFileSync(f, buf.subarray(0, buf.length - 40));  // 砍掉最后一行像素
  assertRed('产物被截断', '可解码');
  restore(rel);
}

// ── 反例 4：粉色实心圆（业主投诉的那个本体）─────────────────
console.log('\n== 反例 4：把图标换成粉色实心圆==');
{
  const rel = 'android/app/src/main/res/mipmap-mdpi/ic_launcher.png';
  const f = join(SANDBOX, rel);
  writeFileSync(f, makePng(48, 48, (x, y) => {
    const dx = x - 23.5, dy = y - 23.5;
    const inside = Math.hypot(dx, dy) <= 21;   // 一个实心圆
    return inside ? [214, 101, 143, 255] : [0, 0, 0, 0];
  }));
  syncLock(rel);   // 让 lock 不再抢戏：失败的唯一原因必须是形状断言
  assertRed('粉色实心圆', 'mipmap-mdpi/ic_launcher.png 不透明占比');
  restore(rel, 'scripts/icon-assets.lock.json');
}

// ── 反例 5：裸心冒充 PWA 图标（用错源生成）───────────
// 第五版：PWA 图标仍是「圆角方块底 + 奶白心」（网页端不改），
// 所以"用错源生成"的等价物 = **拿一颗裸心去当 PWA 图标**（底没了）。
console.log('\n== 反例 5：裸心冒充 PWA 图标==');
{
  const rel = 'public/icons/icon-192.png';
  const f = join(SANDBOX, rel);
  writeFileSync(f, bareHeartPng(192));
  syncLock(rel);
  assertRed('裸心冒充 PWA 图标', 'icon-192.png 不透明占比');
  restore(rel, 'scripts/icon-assets.lock.json');
}

// ── 反例 6：圆角图冒充 maskable（平台要求满版）──────────────
console.log('\n== 反例 6：圆角图冒充 maskable==');
{
  const rel = 'public/icons/icon-maskable-512.png';
  const f = join(SANDBOX, rel);
  cpSync(join(SANDBOX, 'public/icons/icon-512.png'), f);
  syncLock(rel);
  assertRed('圆角图冒充 maskable', 'icon-maskable-512.png 四角不透明');
  restore(rel, 'scripts/icon-assets.lock.json');
}

// ── 反例 7：注释里的假心形路径（正则误匹配的经典陷阱）──────
console.log('\n== 反例 7：注释里塞一条假心形路径==');
{
  const FAKE = '<path id="heart" d="M0 0 FAKE-PATH-IN-A-COMMENT"/>';
  // 第五版有 **5 个含心形的源**（app-icon-bg.svg 是纯底，没有心形）
  const files = [
    'app-icon.svg', 'app-icon-heart.svg', 'app-icon-opaque.svg',
    'app-icon-square.svg', 'app-icon-favicon.svg',
  ];
  for (const name of files) {
    const f = join(SANDBOX, 'scripts', 'icon-source', name);
    const src = readFileSync(f, 'utf8');
    // 注释放在**真实 path 之前** ⇒ 不去注释的正则会先命中注释里的假路径
    const changed = src.replace(/(<defs>)/, `<!-- ${FAKE} -->\n  $1`);
    check(`反例 7 的前提：${name} 真的插入了假路径`, changed !== src);
    writeFileSync(f, changed);
  }
  // 再把其中一个源的真实心形改掉：去注释后应当能发现"各源不一致"
  const f = join(SANDBOX, 'scripts', 'icon-source', 'app-icon-square.svg');
  const src = readFileSync(f, 'utf8');
  const changed = src.replace('M54 86 C54 86, 21 64', 'M54 86 C54 86, 21 65');
  check('反例 7 的前提：心形路径真的被改了', changed !== src);
  writeFileSync(f, changed);

  // ⚠️ **必须先把 lock 的源 hash 对齐**，否则失败原因会是"lock 里的源与磁盘不一致"
  //   （lock 抢戏）⇒ 这条反例就测不到"心形路径"那条断言了 ——
  //   而"stripComments 被改坏 ⇒ 匹配到注释里的假路径"恰恰是它要测的回归。
  for (const [key, name] of [['word', 'app-icon.svg'], ['heart', 'app-icon-heart.svg'],
    ['opaque', 'app-icon-opaque.svg'], ['square', 'app-icon-square.svg'],
    ['favicon', 'app-icon-favicon.svg']]) {
    syncLockSource(key, `scripts/icon-source/${name}`);
  }
  const r = runCheck();
  check('注释里的假路径不能骗过检查 —— 检查脚本变红', r.code !== 0, `退出码 ${r.code}`);
  // ⚠️ 必须匹配 **✗ 行**（旧版用 out.includes 会命中 **OK 行** ⇒ 恒真 ⇒ 反例自欺）
  const failing7 = r.out.split('\n').filter(l => l.includes('✗') && !l.includes('一致性检查失败'));
  check('报的是"心形路径不一致"那条',
    failing7.some(l => l.includes('心形路径逐字一致')),
    `实际的 ✗ 行：\n    ${failing7.slice(0, 4).join('\n    ')}`);
  restore('scripts/icon-source', 'scripts/icon-assets.lock.json');
}

// ── 反例 8：自适应图标定义被删掉 ───────────────────────────
// 桌面图标上的白色圆圈 = Android 8.0+ 给「传统图标」自动套的固定白底。
// 一旦 adaptive 定义没了 ⇒ 退回 legacy ⇒ 白圈回来（业主 2026-12-04 踩过）。
console.log('\n== 反例 8：自适应图标定义被删掉==');
{
  const rel = 'android/app/src/main/res/mipmap-anydpi-v26/ic_launcher.xml';
  rmSync(join(SANDBOX, rel), { force: true });
  assertRed('adaptive 定义被删', 'mipmap-anydpi-v26/ic_launcher.xml 存在');
  restore(rel);
}

// ── 反例 9：背景层被改成透明色（**第五版语义已反转**）──────
//
// ⚠️ 第四版的反例是"背景层改成不透明 ⇒ 必须变红"，第五版**反过来**：
//   桌面那层黑圆盘 = Android 8.0 的 AdaptiveIconDrawable 先 drawColor(BLACK)
//   再画背景层 ⇒ 背景层写透明色 ⇒ 什么都没画 ⇒ 黑底原样露出。
//   ⇒ 现在**必须不透明**：背景层 = `@mipmap/ic_launcher_background`（满幅粉底位图）。
console.log('\n== 反例 9：自适应图标的背景层被改成透明色==');
{
  const rel = 'android/app/src/main/res/mipmap-anydpi-v26/ic_launcher.xml';
  const f = join(SANDBOX, rel);
  const src = readFileSync(f, 'utf8');
  const changed = src.replace(
    'android:drawable="@mipmap/ic_launcher_background"',
    'android:drawable="@android:color/transparent"');
  check('反例 9 的前提：背景层引用真的被改了', changed !== src);
  writeFileSync(f, changed);
  assertRed('背景层透明色', '背景层是**不透明**');
  restore(rel);
}

// ── 反例 10：前景超出 66dp 安全圆 ──────────────────────────
// 安全圆是**几何硬约束**：超了会被启动器的圆形遮罩裁掉一截，
// 而"被裁掉一截"在缩略图上几乎看不出来。
//
// ⚠️ 这个反例**造的是一张"字标合规、只有晕影越界"的图**：
//   4 个白色字块（不透明占比 0.048、包围盒 0.48×0.20、连通块 4、轴上最亮 255）
//   ⇒ 除了安全圆，**其它所有字标断言都通过**；
//   唯一越界的是那圈 alpha=40 的半透明晕影（墨迹半径 0.35 > 0.3056）。
//   ⇒ 失败原因必须**唯一**是安全圆那条（否则说明还有别的断言在替它背锅）。
console.log('\n== 反例 10：前景的字标超出安全圆（半透明晕影越界）==');
{
  const rel = 'android/app/src/main/res/mipmap-xxxhdpi/ic_launcher_foreground.png';
  const f = join(SANDBOX, rel);
  const S = 432;
  // 4 个字块：横向铺开 0.48 画布宽、纵向 0.20 高、白色不透明
  const LETTERS = [0.29, 0.43, 0.57, 0.71];
  writeFileSync(f, makePng(S, S, (x, y) => {
    const fx = x / S, fy = y / S;
    for (const c of LETTERS) {
      if (fx >= c - 0.03 && fx <= c + 0.03 && fy >= 0.40 && fy <= 0.60) {
        return [255, 255, 255, 255];
      }
    }
    // 半透明晕影：半径 0.35 画布 ⇒ 37.8dp > 33dp 安全半径
    const dx = x - (S - 1) / 2, dy = y - (S - 1) / 2;
    if (Math.hypot(dx, dy) / S <= 0.35) return [255, 255, 255, 40];
    return [0, 0, 0, 0];
  }));
  syncLock(rel);
  const r = runCheck();
  // ⚠️ 末尾那句"检查失败：N 项"也是 ✗ 行，但它不是**断言**失败 ⇒ 计数时要排除
  const failing = r.out.split('\n').filter(l => l.includes('✗') && !l.includes('一致性检查失败'));
  check('反例 10 —— 检查脚本变红', r.code !== 0, `退出码 ${r.code}`);
  check('反例 10 —— 报的是安全圆那条',
    failing.some(l => l.includes('最远墨迹在安全圆内')),
    `实际的 ✗ 行：\n    ${failing.slice(0, 5).join('\n    ')}`);
  check('反例 10 —— 失败原因**唯一**（其它字标断言都没误判）',
    failing.length === 1,
    `实际有 ${failing.length} 条 ✗：\n    ${failing.slice(0, 5).join('\n    ')}`);
  restore(rel, 'scripts/icon-assets.lock.json');
}

// ── 反例 11：adaptive XML 注释里塞一条"假"的背景层 ────────
// 不去注释的正则会先命中注释里的假值 ⇒ 守卫假绿（Y-1）。
// ⚠️ 第五版把语义反转了：假注释里放的是"**指向背景位图**"的假 background，
//    真实背景层改成透明色 ⇒ 不去注释的守卫会匹配到假值 ⇒ 判定"背景层 OK" ⇒ 假绿。
console.log('\n== 反例 11：adaptive XML 注释里的假 background==');
{
  const rel = 'android/app/src/main/res/mipmap-anydpi-v26/ic_launcher.xml';
  const f = join(SANDBOX, rel);
  const src = readFileSync(f, 'utf8');
  const FAKE = '    <!-- <background android:drawable="@mipmap/ic_launcher_background" /> -->';
  // ⚠️ **顺序很重要**：先改真实的 background，再插入假注释。
  //   反过来做的话，第二次 replace 会命中**刚插进去的假注释**里的那段字符串
  //   ⇒ 假注释被改成透明色、真实背景层仍指着位图 ⇒ 守卫当然放行 ⇒ 反例自欺。
  //   （前提断言就是为这类"反例自身写错"准备的。）
  const changed = src
    .replace('android:drawable="@mipmap/ic_launcher_background"',
             'android:drawable="@android:color/transparent"')
    .replace('<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">',
             `<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">\n${FAKE}`);
  check('反例 11 的前提：注释与真实背景层都改了',
    changed !== src && changed.includes(FAKE) && changed.includes('@android:color/transparent'));
  writeFileSync(f, changed);
  assertRed('注释里的假 background', '背景层是**不透明**');
  restore(rel);
}

// ── 反例 12：背景层指向"文件里提到过 ic_launcher_background 但本身是透明"的 drawable ──
// 宽松的文本匹配（整个 res 目录里搜到 'ic_launcher_background' 就算数）会放行它。
console.log('\n== 反例 12：背景层指向一个"提到过背景位图但本身透明"的 drawable==');
{
  const rel = 'android/app/src/main/res/mipmap-anydpi-v26/ic_launcher.xml';
  const drawRel = 'android/app/src/main/res/drawable/ic_launcher_bg_probe.xml';
  const drawFile = join(SANDBOX, drawRel);
  writeFileSync(drawFile, `<?xml version="1.0" encoding="utf-8"?>
<!-- 这个文件里提到过 @mipmap/ic_launcher_background，但它其实是个全透明的 shape -->
<shape xmlns:android="http://schemas.android.com/apk/res/android">
    <solid android:color="#00000000" />
</shape>
`);
  const f = join(SANDBOX, rel);
  const src = readFileSync(f, 'utf8');
  const changed = src.replace(
    'android:drawable="@mipmap/ic_launcher_background"',
    'android:drawable="@drawable/ic_launcher_bg_probe"');
  check('反例 12 的前提：背景层引用真的被改了', changed !== src);
  writeFileSync(f, changed);
  assertRed('不透明的背景 drawable', '背景层是**不透明**');
  restore(rel);
  rmSync(drawFile, { force: true });
}

// ── 反例 13：adaptive XML 的根标签被写成别的 ────────────────
// aapt 对 `<vector>` 里的 background/foreground 子元素**照样编译通过**（实测 EXIT=0），
// 但设备上启动器找不到 adaptive 图标 ⇒ 退回 legacy ⇒ 白圈回来（Y-3）。
console.log('\n== 反例 13：adaptive XML 根标签被改成 <vector>==');
{
  const rel = 'android/app/src/main/res/mipmap-anydpi-v26/ic_launcher.xml';
  const f = join(SANDBOX, rel);
  const src = readFileSync(f, 'utf8');
  const changed = src.replace('<adaptive-icon', '<vector').replace('</adaptive-icon>', '</vector>');
  check('反例 13 的前提：根标签真的被改了', changed !== src && changed.includes('<vector'));
  writeFileSync(f, changed);
  assertRed('根标签不是 adaptive-icon', '根标签是 <adaptive-icon>');
  restore(rel);
}

// ── 反例 14：背景位图本身是透明的（XML 对、位图坏）─────────
// 这一条是第五版特有的：**光看 XML 是不够的** ——
// 背景层指向 `@mipmap/ic_launcher_background`，但那个 PNG 要是半透明/空的，
// 框架铺的黑底照样从它下面透出来（真机上 = 黑圆盘）。
// ⇒ 守卫必须**逐密度查背景位图的像素**。
console.log('\n== 反例 14：背景位图本身是透明的==');
{
  const rel = 'android/app/src/main/res/mipmap-xxxhdpi/ic_launcher_background.png';
  const f = join(SANDBOX, rel);
  writeFileSync(f, makePng(432, 432, () => [0, 0, 0, 0]));
  syncLock(rel);
  assertRed('背景位图是透明的', 'ic_launcher_background.png 四角不透明');
  restore(rel, 'scripts/icon-assets.lock.json');
}

// ── 反例 15：前景被换成上一版的粉心（不是奶白字标）─────────
// 桌面图标改成字标之后，"前景还是上一版那颗心"是一个真实可能的回归
// （源文件换回来 / 拿错源生成）。守卫必须靠"墨迹够亮 + 多个连通块"抓住它。
console.log('\n== 反例 15：前景被换成上一版的粉心==');
{
  const rel = 'android/app/src/main/res/mipmap-xxxhdpi/ic_launcher_foreground.png';
  const f = join(SANDBOX, rel);
  writeFileSync(f, bareHeartPng(432, 0.22));
  syncLock(rel);
  assertRed('前景是粉心不是奶白字标', '墨迹够亮');
  restore(rel, 'scripts/icon-assets.lock.json');
}

// ── 反例 16：前景被换成纯白方块（一坨）─────────────────────
// "够亮、在安全圆内、不透明占比达标"都能被一坨白色实心方块满足
// ⇒ 只有"连通块 ≥ 3（是几个字形，不是一坨）"能抓住它。
console.log('\n== 反例 16：前景被换成纯白方块==');
{
  const rel = 'android/app/src/main/res/mipmap-xxxhdpi/ic_launcher_foreground.png';
  const f = join(SANDBOX, rel);
  writeFileSync(f, makePng(432, 432, () => [255, 255, 255, 255]));
  syncLock(rel);
  assertRed('前景是一坨白方块', '独立字形组成');
  restore(rel, 'scripts/icon-assets.lock.json');
}

// ── 反例 17：背景位图换成**纯黑**（12-05 真机事故的形状）──────
// 只查 alpha 的话，纯黑位图 alpha=255、占比 1.0 ⇒ 全绿通过。
// ⇒ 守卫必须额外判定"这是品牌粉底，不是黑底"。
console.log('\n== 反例 17：背景位图被换成纯黑==');
{
  const rel = 'android/app/src/main/res/mipmap-xxxhdpi/ic_launcher_background.png';
  const f = join(SANDBOX, rel);
  writeFileSync(f, makePng(432, 432, () => [0, 0, 0, 255]));
  syncLock(rel);
  assertRed('背景是纯黑', '是品牌粉底');
  restore(rel, 'scripts/icon-assets.lock.json');
}

// ── 反例 18：anydpi 目录里放**影子资源** ──────────────────────
// Android 资源解析里 `anydpi-v26` 的优先级**高于所有密度限定目录**（v26 版本限定先于密度匹配）
// ⇒ 一个同名 XML 会顶掉我们生成的 PNG，真机上背景层变成那个 shape ⇒ 框架铺的黑原样露出。
console.log('\n== 反例 18：anydpi 目录里塞同名影子资源==');
{
  const rel = 'android/app/src/main/res/mipmap-anydpi-v26/ic_launcher_background.xml';
  const f = join(SANDBOX, rel);
  writeFileSync(f, `<?xml version="1.0" encoding="utf-8"?>
<shape xmlns:android="http://schemas.android.com/apk/res/android">
    <solid android:color="#00000000" />
</shape>
`);
  assertRed('anydpi 影子资源', '只有 PNG');
  rmSync(f, { force: true });
}

// ── 反例 19：背景位图整体 alpha=200（半透明）──────────────────
// opaqueFrac 用 alpha≥128 计数 ⇒ 这种图会被算成"满幅不透明" ⇒ 必须靠 minAlpha 抓住。
console.log('\n== 反例 19：背景位图整体半透明（alpha=200）==');
{
  const rel = 'android/app/src/main/res/mipmap-xxxhdpi/ic_launcher_background.png';
  const f = join(SANDBOX, rel);
  writeFileSync(f, makePng(432, 432, () => [237, 100, 149, 200]));
  syncLock(rel);
  assertRed('背景整体半透明', '没有半透明像素');
  restore(rel, 'scripts/icon-assets.lock.json');
}

// ── 反例 20：legacy 合成图只剩粉底（字标没了）─────────────────
// "轴上明暗对比"那条在"粉底 + 大白环"时会被白环满足 ⇒ 额外用"奶白字标在不在"来判。
console.log('\n== 反例 20：legacy 合成图里字标没了==');
{
  const rel = 'android/app/src/main/res/mipmap-xxxhdpi/ic_launcher.png';
  const f = join(SANDBOX, rel);
  writeFileSync(f, makePng(192, 192, () => [243, 119, 163, 255]));
  syncLock(rel);
  assertRed('legacy 只剩粉底', '奶白字标在');
  restore(rel, 'scripts/icon-assets.lock.json');
}

// ── 反例 21：legacy 合成图 = 粉底 + 一个大白环 ─────────────────
// 12-04 真机事故的形状（平台给 legacy 套白色圆形底衬）——
// "轴上明暗对比"这条在白环存在时会被满足（白 255 − 粉 132 = 123 ≥ 90）⇒
// 必须靠"奶白字标在不在 + 亮像素占比"来判。
console.log('\n== 反例 21：legacy 是"粉底 + 大白环"==');
{
  const rel = 'android/app/src/main/res/mipmap-xxxhdpi/ic_launcher.png';
  const f = join(SANDBOX, rel);
  writeFileSync(f, makePng(192, 192, (x, y) => {
    const r = Math.hypot(x - 95.5, y - 95.5);
    if (r <= 80) return [243, 119, 163, 255];       // 粉底
    if (r <= 96) return [255, 255, 255, 255];       // 白环
    return [255, 255, 255, 0];
  }));
  syncLock(rel);
  assertRed('legacy 套了个白环', '奶白字标在');
  restore(rel, 'scripts/icon-assets.lock.json');
}

// ── 反例 22：背景层中间有一条透明缝 ─────────────────────────
// "不透明占比 ≥ 0.97"会放过一条 12px 的缝（实测 0.9726 ⇒ 全绿）——
// 而真机上框架的黑底就从那条缝里透出来。⇒ 必须靠 minAlpha 抓住。
console.log('\n== 反例 22：背景层中间有一条透明缝==');
{
  const rel = 'android/app/src/main/res/mipmap-xxxhdpi/ic_launcher_background.png';
  const f = join(SANDBOX, rel);
  writeFileSync(f, makePng(432, 432, (x) =>
    (x >= 210 && x < 222) ? [0, 0, 0, 0] : [237, 100, 149, 255]));
  syncLock(rel);
  assertRed('背景有透明缝', '没有半透明像素');
  restore(rel, 'scripts/icon-assets.lock.json');
}

// ── 汇总 ───────────────────────────────────────────────────
// ⚠️ 清理必须放在 finally 里：中途抛错时，临时沙箱（1.6 MB）会留在 os.tmpdir() 里
// 越积越多（复核实测过）。
console.log('\n== 收尾：全部反例还原后必须恢复绿==');
  assertGreen('还原后的沙箱');

} finally {
  rmSync(SANDBOX, { recursive: true, force: true });
}

console.log(`\n${'='.repeat(48)}`);
if (fail === 0) {
  console.log('✓ 图标守卫反例测试全部通过（每个反例都让检查脚本变红了）');
  process.exit(0);
}
console.error(`✗ 图标守卫反例测试失败：${fail} 项`);
process.exit(1);
