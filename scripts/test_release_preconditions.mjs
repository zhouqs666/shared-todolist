#!/usr/bin/env node
/**
 * 发布前置守卫（G4 / 铁律三）反例 + 集成测试。
 *
 * 沙箱：临时 git 仓库（main 分支）+ 复制 release.mjs / release-apk.mjs 及 _lib-* 依赖
 *       + 符号链接本仓库 node_modules（供 @supabase/supabase-js 解析）；不连网络、无凭据。
 * 断言：
 *   · 非 main 分支：release.mjs / release-apk.mjs 的 --dry-run 都 exit 2，报错指向分支 ≠ main
 *   · main 但发布范围脏（public/ 未跟踪或已跟踪改动）：两个脚本都 exit 2，报错列出文件
 *   · android/ 脏：release-apk.mjs exit 2；release.mjs（web 范围外）通过守卫
 *   · 范围外未跟踪文件（根目录 / docs）：不阻塞，守卫通过
 *   · --from-git：非 main 豁免分支检查；但 public/ 仍脏时仍 exit 2
 *   · detached HEAD：拒（helper）
 *   · CI（GITHUB_ACTIONS=true）：跳过干净检查（release-apk.yml 会改 android/gradle.properties），
 *     分支检查仍生效
 *   · APK 本地正式发布（非 dry-run 且非 GitHub Actions）→ exit 2；--dry-run 放行；
 *     CI 环境（GITHUB_ACTIONS=true）正式发布放行到凭据阶段
 *   · 守卫拒绝发生在 loadEnv/网络/写入之前（输出无「找不到 .env」，沙箱无临时产物）
 *
 * 用法：node scripts/test_release_preconditions.mjs
 */
import { execFileSync, spawnSync } from 'node:child_process';
import {
  cpSync, existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, unlinkSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkReleasePreconditions } from './_lib-release-preconditions.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SANDBOX = mkdtempSync(join(tmpdir(), 'release-preconditions-'));

let pass = 0;
let fail = 0;
function check(name, cond, detail = '') {
  if (cond) { pass++; console.log(`  OK ${name}`); }
  else { fail++; console.error(`  ✗ ${name}${detail ? ' —— ' + detail : ''}`); }
}

// 子进程环境：去掉 CI 与凭据相关变量，确保走本地完整检查、且停在 loadEnv 前不碰网络
const baseEnv = { ...process.env };
for (const k of ['GITHUB_ACTIONS', 'SUPABASE_URL', 'SUPABASE_KEY', 'SUPABASE_SERVICE_ROLE_KEY']) {
  delete baseEnv[k];
}

function runScript(script, args, envExtra = {}) {
  const r = spawnSync(process.execPath, [join(SANDBOX, 'scripts', script), ...args], {
    cwd: SANDBOX,
    env: { ...baseEnv, ...envExtra },
    encoding: 'utf8',
    timeout: 20000,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  return { code: r.status === null ? -1 : r.status, out: `${r.stdout || ''}${r.stderr || ''}` };
}

const g = (args) => execFileSync('git', args, { cwd: SANDBOX, stdio: 'pipe', encoding: 'utf8' }).trim();

try {
  // ── 沙箱搭建 ──
  mkdirSync(join(SANDBOX, 'scripts'), { recursive: true });
  mkdirSync(join(SANDBOX, 'public', 'js'), { recursive: true });
  mkdirSync(join(SANDBOX, 'android', 'app'), { recursive: true });

  for (const f of [
    'release.mjs', 'release-apk.mjs', '_lib-release-preconditions.mjs',
    '_lib-version-check.mjs', '_lib-env.mjs', '_lib-release-meta.mjs',
  ]) {
    cpSync(join(ROOT, 'scripts', f), join(SANDBOX, 'scripts', f));
  }

  const publicHtml = '<!doctype html><title>sandbox</title>\n';
  writeFileSync(join(SANDBOX, 'public', 'index.html'), publicHtml);
  writeFileSync(join(SANDBOX, 'public', 'js', 'app.js'), '// sandbox\n');
  writeFileSync(join(SANDBOX, 'android', 'app', 'build.gradle'),
    'versionCode 1\nversionName "0.0.0"\n');
  writeFileSync(join(SANDBOX, '.gitignore'), 'node_modules\n.env\n.release-tmp\n');

  g(['init', '-q']);
  g(['checkout', '-q', '-b', 'main']);
  g(['config', 'user.email', 'sandbox@example.com']);
  g(['config', 'user.name', 'sandbox']);
  g(['add', '.']);
  g(['commit', '-q', '-m', 'init']);
  g(['tag', 'v1.0.0']);

  // node_modules 符号链接（@supabase/supabase-js 解析用；不进 git）
  if (!existsSync(join(ROOT, 'node_modules'))) {
    throw new Error('缺少本仓库 node_modules，请先安装依赖');
  }
  symlinkSync(join(ROOT, 'node_modules'), join(SANDBOX, 'node_modules'), 'dir');

  // ── 1. main + 干净：helper 与两个脚本都通过守卫 ──
  {
    const h = checkReleasePreconditions({ paths: ['public'], cwd: SANDBOX, env: {} });
    check('helper：main + 干净 → ok', h.ok === true && h.problems.length === 0, JSON.stringify(h));
    const ha = checkReleasePreconditions({ paths: ['public', 'android'], cwd: SANDBOX, env: {} });
    check('helper：apk 范围 main + 干净 → ok', ha.ok === true, JSON.stringify(ha));

    const r = runScript('release.mjs', ['9.9.9', '--dry-run']);
    check('release.mjs：main+干净 通过前置守卫（随后因沙箱无凭据 exit 1）',
      r.code === 1 && r.out.includes('发布前置守卫通过') && r.out.includes('main 分支') && !r.out.includes('发布前置守卫拒绝'),
      `code=${r.code}\n${r.out.slice(0, 600)}`);
    const a = runScript('release-apk.mjs', ['9.9.9', '--dry-run']);
    check('release-apk.mjs：main+干净 通过前置守卫（随后 exit 1）',
      a.code === 1 && a.out.includes('发布前置守卫通过') && !a.out.includes('发布前置守卫拒绝'),
      `code=${a.code}\n${a.out.slice(0, 600)}`);
  }

  // ── 2. 非 main 分支：两个脚本都 exit 2 ──
  g(['checkout', '-q', '-b', 'feature/guard-g4']);
  {
    const h = checkReleasePreconditions({ paths: ['public'], cwd: SANDBOX, env: {} });
    check('helper：非 main → 拒且指出分支名 ≠ main',
      !h.ok && /feature\/guard-g4/.test(h.problems.join('\n')) && h.problems.join('\n').includes('≠ main'),
      JSON.stringify(h));

    for (const script of ['release.mjs', 'release-apk.mjs']) {
      const r = runScript(script, ['9.9.9', '--dry-run']);
      check(`${script}：非 main 的 --dry-run → exit 2`, r.code === 2, `code=${r.code}\n${r.out.slice(0, 600)}`);
      check(`${script}：拒绝信息指向分支且未走到凭据阶段`,
        r.out.includes('发布前置守卫拒绝') && r.out.includes('feature/guard-g4') && !r.out.includes('找不到 .env'),
        r.out.slice(0, 600));
    }
  }

  // ── 3. --from-git：豁免分支，但仍拦 public 脏 ──
  {
    const r = runScript('release.mjs', ['9.9.9', '--dry-run', '--from-git', 'v1.0.0']);
    check('release.mjs --from-git：非 main 豁免分支检查（守卫通过，随后 exit 1）',
      r.code === 1 && r.out.includes('回退模式') && r.out.includes('发布前置守卫通过') && !r.out.includes('≠ main'),
      `code=${r.code}\n${r.out.slice(0, 600)}`);

    writeFileSync(join(SANDBOX, 'public', 'js', 'dirty-from-git.js'), '// dirty\n');
    const h = checkReleasePreconditions({ paths: ['public'], fromGit: 'v1.0.0', cwd: SANDBOX, env: {} });
    check('helper：--from-git 仍拦 public 脏',
      !h.ok && h.problems.join('\n').includes('dirty-from-git.js') && !h.problems.join('\n').includes('≠ main'),
      JSON.stringify(h));
    const r2 = runScript('release.mjs', ['9.9.9', '--dry-run', '--from-git', 'v1.0.0']);
    check('release.mjs --from-git + public 脏 → exit 2',
      r2.code === 2 && r2.out.includes('dirty-from-git.js') && r2.out.includes('发布前置守卫拒绝'),
      `code=${r2.code}\n${r2.out.slice(0, 600)}`);
    rmSync(join(SANDBOX, 'public', 'js', 'dirty-from-git.js'));
  }

  // ── 4. main + public 未跟踪文件：两个脚本都 exit 2 ──
  g(['checkout', '-q', 'main']);
  {
    writeFileSync(join(SANDBOX, 'public', 'js', 'untracked.js'), '// untracked\n');
    for (const script of ['release.mjs', 'release-apk.mjs']) {
      const r = runScript(script, ['9.9.9', '--dry-run']);
      check(`${script}：public/ 未跟踪文件 → exit 2`, r.code === 2, `code=${r.code}\n${r.out.slice(0, 600)}`);
      const scopeLabel = script === 'release.mjs' ? 'public 发布范围内' : 'public、android 发布范围内';
      check(`${script}：拒绝信息列出文件名且未走到凭据阶段`,
        r.out.includes('untracked.js') && r.out.includes(scopeLabel) && !r.out.includes('找不到 .env'),
        r.out.slice(0, 600));
    }
    rmSync(join(SANDBOX, 'public', 'js', 'untracked.js'));

    // 已跟踪文件被改动
    writeFileSync(join(SANDBOX, 'public', 'index.html'), `${publicHtml}<!-- dirty -->\n`);
    const r = runScript('release.mjs', ['9.9.9', '--dry-run']);
    check('release.mjs：public/ 已跟踪文件改动 → exit 2 且列出 index.html',
      r.code === 2 && r.out.includes('index.html') && r.out.includes('发布前置守卫拒绝'),
      `code=${r.code}\n${r.out.slice(0, 600)}`);
    g(['checkout', '-q', '--', 'public/index.html']);
  }

  // ── 5. main + android 脏：APK 拒；web 范围外放行 ──
  {
    writeFileSync(join(SANDBOX, 'android', 'app', 'build.gradle'),
      'versionCode 1\nversionName "0.0.0"\n// dirty\n');
    const a = runScript('release-apk.mjs', ['9.9.9', '--dry-run']);
    check('release-apk.mjs：android/ 脏 → exit 2 且列出文件',
      a.code === 2 && a.out.includes('android/app/build.gradle') && a.out.includes('public、android 发布范围内'),
      `code=${a.code}\n${a.out.slice(0, 600)}`);
    const w = runScript('release.mjs', ['9.9.9', '--dry-run']);
    check('release.mjs：android/ 脏属范围外 → 守卫通过（随后 exit 1）',
      w.code === 1 && w.out.includes('发布前置守卫通过') && !w.out.includes('发布前置守卫拒绝'),
      `code=${w.code}\n${w.out.slice(0, 600)}`);
    g(['checkout', '-q', '--', 'android/app/build.gradle']);
  }

  // ── 6. 范围外未跟踪文件（根目录 / docs）：不阻塞两个脚本 ──
  {
    writeFileSync(join(SANDBOX, 'debug-notes.txt'), 'scratch\n');
    mkdirSync(join(SANDBOX, 'docs'), { recursive: true });
    writeFileSync(join(SANDBOX, 'docs', 'scratch.md'), '# scratch\n');
    for (const script of ['release.mjs', 'release-apk.mjs']) {
      const r = runScript(script, ['9.9.9', '--dry-run']);
      check(`${script}：范围外未跟踪文件不阻塞（守卫通过，随后 exit 1）`,
        r.code === 1 && r.out.includes('发布前置守卫通过') && !r.out.includes('发布前置守卫拒绝'),
        `code=${r.code}\n${r.out.slice(0, 600)}`);
    }
    rmSync(join(SANDBOX, 'debug-notes.txt'));
    rmSync(join(SANDBOX, 'docs'), { recursive: true, force: true });
  }

  // ── 7. detached HEAD → 拒 ──
  {
    g(['checkout', '-q', '--detach', 'HEAD']);
    const h = checkReleasePreconditions({ paths: ['public'], cwd: SANDBOX, env: {} });
    check('helper：detached HEAD → 拒且提示 detached HEAD',
      !h.ok && h.problems.join('\n').includes('detached HEAD'), JSON.stringify(h));
    g(['checkout', '-q', 'main']);
  }

  // ── 8. CI 环境：跳过干净检查，但分支检查仍生效 ──
  {
    writeFileSync(join(SANDBOX, 'public', 'js', 'ci-dirty.js'), '// ci\n');
    const h = checkReleasePreconditions({ paths: ['public'], cwd: SANDBOX, env: { GITHUB_ACTIONS: 'true' } });
    check('helper：CI 下 main+脏 public 仍 ok 且有跳过说明',
      h.ok === true && h.notes.some((n) => n.includes('跳过工作区干净检查')), JSON.stringify(h));

    const r = runScript('release.mjs', ['9.9.9', '--dry-run'], { GITHUB_ACTIONS: 'true' });
    check('release.mjs：CI 下跳过干净检查（不误杀 release-apk.yml 构建准备）',
      r.code === 1 && r.out.includes('CI 跳过干净检查') && r.out.includes('发布前置守卫通过'),
      `code=${r.code}\n${r.out.slice(0, 600)}`);

    g(['checkout', '-q', '-b', 'feature/ci-branch']);
    const r2 = runScript('release.mjs', ['9.9.9', '--dry-run'], { GITHUB_ACTIONS: 'true' });
    check('release.mjs：CI 下分支检查仍生效（非 main 仍 exit 2）',
      r2.code === 2 && r2.out.includes('feature/ci-branch') && r2.out.includes('发布前置守卫拒绝'),
      `code=${r2.code}\n${r2.out.slice(0, 600)}`);
    g(['checkout', '-q', 'main']);
    rmSync(join(SANDBOX, 'public', 'js', 'ci-dirty.js'));
  }

  // ── 8b. 通道 B CD 收口：本地只许 dry-run；正式发布必须 GitHub Actions ──
  {
    const local = runScript('release-apk.mjs', ['9.9.9']);
    check('release-apk.mjs：本地正式发布 → exit 2（只允许 GitHub Actions CD）',
      local.code === 2 && local.out.includes('APK 正式发布只允许通过 GitHub Actions CD')
      && !local.out.includes('找不到 .env'),
      `code=${local.code}\n${local.out.slice(0, 700)}`);
    const localDry = runScript('release-apk.mjs', ['9.9.9', '--dry-run']);
    check('release-apk.mjs：本地 --dry-run 放行（随后因无凭据 exit 1）',
      localDry.code === 1 && !localDry.out.includes('只允许通过 GitHub Actions CD')
      && localDry.out.includes('发布前置守卫通过'),
      `code=${localDry.code}\n${localDry.out.slice(0, 700)}`);
    const ciFormal = runScript('release-apk.mjs', ['9.9.9'], { GITHUB_ACTIONS: 'true' });
    check('release-apk.mjs：GitHub Actions 正式发布放行守卫（随后因无凭据 exit 1）',
      ciFormal.code === 1 && !ciFormal.out.includes('只允许通过 GitHub Actions CD')
      && ciFormal.out.includes('发布前置守卫通过'),
      `code=${ciFormal.code}\n${ciFormal.out.slice(0, 700)}`);
  }

  // ── 9. 无副作用：拒绝路径不创建临时文件/凭据文件，工作区回到干净 ──
  {
    check('拒绝路径未创建 .release-tmp / .env',
      !existsSync(join(SANDBOX, '.release-tmp')) && !existsSync(join(SANDBOX, '.env')),
      `tmp=${existsSync(join(SANDBOX, '.release-tmp'))} env=${existsSync(join(SANDBOX, '.env'))}`);
    check('测试结束沙箱 git status 干净（无脚本遗留文件）',
      g(['status', '--porcelain']) === '', g(['status', '--porcelain']));
  }
} finally {
  try { unlinkSync(join(SANDBOX, 'node_modules')); } catch {}
  rmSync(SANDBOX, { recursive: true, force: true });
}

console.log(`\n结果：${pass} 通过，${fail} 失败`);
if (fail > 0) process.exit(1);
