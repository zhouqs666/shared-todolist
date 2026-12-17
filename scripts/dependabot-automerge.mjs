#!/usr/bin/env node
/**
 * Dependabot PR 自动合并 CLI（只由 .github/workflows/dependabot-auto-merge.yml 调用）。
 *
 * 做什么：
 *   1. 通过 gh api 读取 PR 元数据、变更文件、base 分支的 package.json（只读）
 *   2. 交给 _lib-dependabot-automerge.mjs 做 fail-closed 分类
 *   3. 分类通过 → `gh pr merge --auto --squash --match-head-commit <head sha>`
 *      仅开启 auto-merge（等 required checks 全绿后由 GitHub 自动 squash 合并）
 *   4. 分类不通过 → 打印原因并 exit 0（不自动合并，交给人工）
 *
 * 安全性：不检出、不执行 PR 代码；只请求本仓库 GitHub API。
 *
 * 用法：node scripts/dependabot-automerge.mjs <PR号> [--dry-run]
 * 退出码：0 = 已开启 auto-merge / 按策略跳过 / dry-run；1 = API 或合并操作失败；2 = 用法错误
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { classifyDependabotPr } from './_lib-dependabot-automerge.mjs';

function usage(exitCode = 2) {
  console.log('用法：node scripts/dependabot-automerge.mjs <PR号> [--dry-run]');
  process.exit(exitCode);
}

function parseArgs(argv) {
  let prNumber = null;
  let dryRun = false;
  for (const arg of argv) {
    if (arg === '-h' || arg === '--help') usage(0);
    else if (arg === '--dry-run') dryRun = true;
    else if (arg.startsWith('--')) {
      console.error(`✗ 未知参数：${arg}`);
      process.exit(2);
    } else if (!prNumber) {
      prNumber = arg;
    } else {
      console.error(`✗ 多余参数：${arg}`);
      process.exit(2);
    }
  }
  if (!prNumber || !/^\d+$/.test(prNumber) || Number(prNumber) <= 0) {
    console.error(`✗ PR 号必须是正整数（got: ${prNumber ?? '空'}）`);
    process.exit(2);
  }
  return { prNumber: Number(prNumber), dryRun };
}

function gh(args) {
  try {
    return execFileSync('gh', args, {
      encoding: 'utf8',
      env: { ...process.env },
      stdio: ['ignore', 'pipe', 'pipe'],
      timeout: 30000,
      maxBuffer: 16 * 1024 * 1024,
    });
  } catch (e) {
    const detail = String(e?.stderr || e?.message || '').trim().split('\n')[0].slice(0, 200);
    throw new Error(`gh ${args.slice(0, 2).join(' ')} 失败：${detail || '未知错误'}`);
  }
}

function ghJson(args) {
  return JSON.parse(gh(args));
}

function readBaseManifest(repo, baseSha, manifestPath) {
  const endpoint = `repos/${repo}/contents/${manifestPath}?ref=${baseSha}`;
  const data = ghJson(['api', endpoint]);
  if (!data || data.type !== 'file' || typeof data.content !== 'string') {
    throw new Error(`${manifestPath}@${baseSha.slice(0, 8)} 不是可读取的文件内容`);
  }
  return JSON.parse(Buffer.from(data.content, 'base64').toString('utf8'));
}

const { prNumber, dryRun } = parseArgs(process.argv.slice(2));

try {
  const repo = process.env.GITHUB_REPOSITORY
    || gh(['repo', 'view', '--json', 'nameWithOwner', '--jq', '.nameWithOwner']).trim();

  const pr = ghJson(['api', `repos/${repo}/pulls/${prNumber}`]);
  const filesRaw = ghJson(['api', `repos/${repo}/pulls/${prNumber}/files?per_page=100`]);
  if (!Array.isArray(filesRaw)) throw new Error('PR files API 返回的不是数组');

  const changedCount = Number(pr.changed_files);
  if (Number.isFinite(changedCount) && changedCount > filesRaw.length) {
    console.log(`PR #${prNumber} 分类：不自动合并（变更文件 ${changedCount} 个，超过单页上限 100，fail-closed）`);
    process.exit(0);
  }

  const manifests = {};
  const manifestPaths = new Set(['package.json', 'admin/package.json', 'app-e2e/package.json']);
  for (const f of filesRaw) {
    if (!f || !manifestPaths.has(f.filename)) continue;
    manifests[f.filename] = readBaseManifest(repo, pr.base.sha, f.filename);
  }

  const result = classifyDependabotPr({
    repo,
    pr: {
      number: pr.number,
      title: pr.title,
      body: pr.body || '',
      draft: Boolean(pr.draft),
      state: pr.state,
      userLogin: pr.user?.login,
      headRef: pr.head?.ref,
      headRepo: pr.head?.repo?.full_name,
      baseRef: pr.base?.ref,
    },
    files: filesRaw.map((f) => ({ filename: f.filename, status: f.status })),
    manifests,
  });

  console.log(`PR #${prNumber} 分类：${result.eligible ? '允许自动合并' : '不自动合并'}（${result.reason}）`);

  if (!result.eligible) process.exit(0);
  if (dryRun) {
    console.log('dry-run：仅打印分类结果，不调用 gh pr merge');
    process.exit(0);
  }
  if (pr.auto_merge) {
    console.log('auto-merge 已开启，无需重复操作');
    // 已开启时也让工作流进入等待合并 + 补发 main CI 的步骤（防上次等待超时后无人补发）
    if (process.env.GITHUB_OUTPUT) {
      appendFileSync(process.env.GITHUB_OUTPUT, 'enabled=true\n', 'utf8');
    }
    process.exit(0);
  }
  // 注意：新建 PR 的 mergeable_state 可能是 unknown（GitHub 异步计算中），不能据此跳过；
  // 只有明确算出冲突（mergeable=false 且 dirty）才跳过，其余交给 gh pr merge 判定。
  if (pr.mergeable === false && pr.mergeable_state === 'dirty') {
    console.log('PR 当前存在合并冲突（dirty），跳过 auto-merge，等待人工/Dependabot 处理');
    process.exit(0);
  }

  const headSha = pr.head?.sha;
  if (!headSha) throw new Error('PR head sha 缺失');

  // --match-head-commit：确保开启 auto-merge 的对象就是我们刚刚分类过的那个 commit
  const merge = spawnSync(
    'gh',
    ['pr', 'merge', String(prNumber), '--auto', '--squash', '--match-head-commit', headSha, '--repo', repo],
    { encoding: 'utf8', timeout: 60000, env: { ...process.env }, stdio: ['ignore', 'pipe', 'pipe'] },
  );
  if (merge.status !== 0) {
    const detail = String(merge.stderr || merge.stdout || '').trim().split('\n').slice(0, 3).join(' | ');
    console.error(`✗ 开启 auto-merge 失败（PR #${prNumber}）：${detail}`);
    process.exit(1);
  }
  console.log(`✓ 已为 PR #${prNumber} 开启 auto-merge（squash，required checks 全绿后自动合并）`);
  // 供工作流后续步骤判断是否需要等待合并并补发 main 的 CI（见 dependabot-auto-merge.yml）
  if (process.env.GITHUB_OUTPUT) {
    appendFileSync(process.env.GITHUB_OUTPUT, 'enabled=true\n', 'utf8');
  }
} catch (e) {
  console.error(`✗ ${e.message || e}`);
  process.exit(1);
}
