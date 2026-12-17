/**
 * 发布脚本本地前置守卫（G4 / 铁律三）—— release.mjs / release-apk.mjs 共用
 *
 * 铁律三要求「先合并到 main 再发布，本地发布也在 main、工作区干净时执行」。
 * 2026-12 之前 release.mjs / release-apk.mjs 只把 dirty 当**警告**打印（不阻断），
 * 也完全不检查分支 —— 在 feature 分支或带着未提交的 public/ 改动本地发版，
 * 会把没合并的代码直接推到线上。本模块把这两条变成**拒绝**（exit 2）：
 *
 *   1. 当前 git 分支必须 main（detached HEAD 也拒）。
 *      `--from-git <ref>` 回退模式（release.mjs）**仅豁免分支检查**：包内容取自旧 ref，
 *      不是当前工作树新写的代码（见 release.mjs 文件头注释）；发布范围干净仍要满足。
 *   2. 发布范围无未提交改动 / 未跟踪文件：
 *        通道 A（web）：['public']
 *        通道 B（apk）：['public', 'android']
 *      （`git status --porcelain -- <paths>`；范围外与 .gitignore 忽略的文件不阻塞）
 *
 * 为什么是 exit 2：与「版本号格式/版本号过低/缺凭据」（exit 1）区分 —— 2 表示
 * 「环境前置不满足，修好分支/工作区再来」，不涉及发布逻辑本身。
 *
 * CI（GITHUB_ACTIONS=true）：
 *   - 分支检查仍生效（release-web.yml / release-apk.yml 只允许从 main 触发）。
 *   - **跳过干净检查**：`release-apk.yml` 在调用 release-apk.mjs 之前会故意修改
 *     `android/gradle.properties`（CI 的 JAVA_HOME）并写入被忽略的 keystore.properties；
 *     runner 每次都是全新 checkout，不存在「带脏改动发布」的风险，且 workflow 自带
 *     main 门 + 输入校验 + 环境审批门。若此处不跳过，release-apk.yml 会必然被自己拦死。
 *   - 本地运行只要不设置 GITHUB_ACTIONS 就始终走完整检查（fail-closed）。
 *
 * 调用位置：参数解析之后、`loadEnv()` / 任何凭据读取 / 网络请求 / 文件写入之前。
 * 只读：只跑 `git rev-parse` 与 `git status`，不修改仓库、不写文件。
 */
import { execFileSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function git(args, cwd) {
  return execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    timeout: 15000,
  }).trim();
}

function shortErr(e) {
  const raw = e?.stderr ?? e?.message ?? e ?? '';
  return String(raw).trim().split('\n')[0].slice(0, 160);
}

/**
 * 检查发布前置条件（纯读取，不退出）。
 *
 * @param {object}  [opts]
 * @param {string[]} [opts.paths]  发布范围（相对仓库根的路径），默认 ['public']
 * @param {string?}  [opts.fromGit] release.mjs --from-git 的 ref；非空时仅豁免分支检查
 * @param {object}   [opts.env]    环境变量对象（默认 process.env；测试可注入）
 * @param {string}   [opts.cwd]    仓库根目录（默认脚本所在仓库根）
 * @returns {{ ok: boolean, problems: string[], notes: string[] }}
 */
export function checkReleasePreconditions({
  paths = ['public'],
  fromGit = null,
  env = process.env,
  cwd = ROOT,
} = {}) {
  const problems = [];
  const notes = [];
  const inCi = env?.GITHUB_ACTIONS === 'true';

  // ① 分支必须 main（--from-git 回退模式豁免）
  if (fromGit) {
    notes.push(`--from-git ${fromGit} 回退模式：豁免「必须在 main」检查（包内容取自该 ref，不是当前工作树）`);
  } else {
    try {
      const branch = git(['rev-parse', '--abbrev-ref', 'HEAD'], cwd);
      if (branch !== 'main') {
        const shown = branch === 'HEAD' ? 'detached HEAD' : (branch || '(未知)');
        problems.push(`当前分支 ${shown} ≠ main —— 发布必须从 main 出包（铁律三：先把改动合并到 main）`);
      }
    } catch (e) {
      problems.push(`git 分支检查失败：${shortErr(e)}`);
    }
  }

  // ② 发布范围必须干净（CI 跳过：构建准备步骤会故意改 android/gradle.properties）
  if (inCi) {
    notes.push('CI 环境（GITHUB_ACTIONS=true）：跳过工作区干净检查（release-apk.yml 构建准备会改 android/gradle.properties；runner 全新 checkout + workflow 自带 main 门与审批门）');
  } else {
    try {
      const status = git(['status', '--porcelain', '--', ...paths], cwd);
      if (status) {
        const lines = status.split('\n').filter(Boolean);
        problems.push(`${paths.join('、')} 发布范围内有未提交/未跟踪改动（${lines.length} 项）：\n${lines.map((l) => `      ${l}`).join('\n')}`);
      }
    } catch (e) {
      problems.push(`git status 检查失败：${shortErr(e)}`);
    }
  }

  return { ok: problems.length === 0, problems, notes };
}

/**
 * 断言发布前置条件；不满足时打印原因并 process.exit(2)。
 * 必须在 loadEnv() / 网络 / 写操作之前调用。
 *
 * @param {object} [opts] 同 checkReleasePreconditions
 */
export function assertReleasePreconditions(opts = {}) {
  const { ok, problems, notes } = checkReleasePreconditions(opts);
  for (const n of notes) console.log(`  ℹ️ ${n}`);
  if (!ok) {
    const paths = opts.paths || ['public'];
    console.error('\n✗ 发布前置守卫拒绝（exit 2）：');
    for (const p of problems) console.error(`  · ${p}`);
    console.error(`  修复：切回 main 并将发布范围（${paths.join('、')}）内的改动提交或清理后重试（铁律三）。`);
    process.exit(2);
  }
  const env = opts.env || process.env;
  const inCi = env.GITHUB_ACTIONS === 'true';
  console.log(`  ✓ 发布前置守卫通过：${opts.fromGit ? '回退模式（分支检查已豁免）' : 'main 分支'}，${inCi ? 'CI 跳过干净检查' : '发布范围干净'}`);
}
