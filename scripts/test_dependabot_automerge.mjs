#!/usr/bin/env node
/**
 * Dependabot auto-merge 分类器单测（scripts/_lib-dependabot-automerge.mjs）。
 *
 * 覆盖：
 *   · 正向：root/admin/app-e2e npm 纯开发工具 minor/patch、pip playwright、actions 组 → 允许
 *   · 拒绝：非 Dependabot 作者 / fork head / 非 dependabot 分支 / 非 main / draft / 非 modified 文件
 *   · 拒绝：文件不在白名单（产品代码 / 混合生态 / 只有 lock 没有 package.json）
 *   · 拒绝：major（react 19、capacitor 9、dotenv 17→18、actions major）、0.x minor、预发布、降级
 *   · 拒绝：排除前缀 @supabase/@capacitor/@capgo、root/admin 运行时依赖、不在 devDependencies、
 *           缺少 base manifest、pip 非 playwright、正文解析不到更新项
 *   · 解析：分组 PR / 单包 PR / 旧模板 Bumps `pkg` 都能解析且不吞句末句号
 *
 * 用法：node scripts/test_dependabot_automerge.mjs
 */
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  classifyDependabotPr,
  parseDependabotUpdates,
  parseSemver,
} from './_lib-dependabot-automerge.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const CLI = join(ROOT, 'scripts', 'dependabot-automerge.mjs');

const REPO = 'owner/repo';
let pass = 0;
let fail = 0;
function check(name, cond, detail = '') {
  if (cond) { pass++; console.log(`  OK ${name}`); }
  else { fail++; console.error(`  ✗ ${name}${detail ? ' —— ' + detail : ''}`); }
}

const ROOT_MANIFEST = {
  dependencies: { '@supabase/supabase-js': '^2.120.0', '@capacitor/core': '^8.5.2' },
  devDependencies: {
    '@playwright/test': '^1.65.2',
    playwright: '^1.65.2',
    esbuild: '^0.28.2',
    eslint: '^10.17.0',
    typescript: '^7.0.2',
  },
};
const ADMIN_MANIFEST = {
  dependencies: { react: '^18.3.1', 'react-dom': '^18.3.1' },
  devDependencies: { '@playwright/test': '^1.65.2', 'allure-playwright': '^3.15.0', dotenv: '^18.0.10' },
};
const APP_E2E_MANIFEST = {
  devDependencies: { dotenv: '^17.4.2', '@supabase/supabase-js': '^2.120.0', webdriverio: '^10.2.0' },
};

function basePr(overrides = {}) {
  return {
    number: 1,
    title: 'chore(deps): bump',
    body: '',
    draft: false,
    state: 'open',
    userLogin: 'dependabot[bot]',
    headRef: 'dependabot/npm_and_yarn/playwright-1.66.0',
    headRepo: REPO,
    baseRef: 'main',
    ...overrides,
  };
}

function classifyRoot(updates, files = ['package.json', 'package-lock.json'], manifest = ROOT_MANIFEST, prOverrides = {}) {
  const body = updates.map((u) => `Updates \`${u.name}\` from ${u.from} to ${u.to}`).join('\n');
  return classifyDependabotPr({
    repo: REPO,
    pr: basePr({ body, ...prOverrides }),
    files: files.map((filename) => ({ filename, status: 'modified' })),
    manifests: manifest ? { 'package.json': manifest } : {},
  });
}

// ===== parseSemver / 正文解析 =====
{
  const v = parseSemver('v4.39.5');
  check('parseSemver 兼容 v 前缀', v && v.major === 4 && v.minor === 39 && v.patch === 5);
  check('parseSemver 拒绝非 semver', parseSemver('latest') === null && parseSemver('1.2') === null);
  const pre = parseSemver('1.2.3-beta.1');
  check('parseSemver 识别预发布', pre && pre.prerelease === 'beta.1');
}
{
  const body = [
    'Bumps the root-minor-patch group with 2 updates: [@playwright/test](https://x) and [playwright](https://x).',
    '',
    'Updates `@playwright/test` from 1.65.2 to 1.66.0',
    'Updates `playwright` from 1.65.2 to 1.66.0',
  ].join('\n');
  const parsed = parseDependabotUpdates(body);
  check('解析分组 PR 两条 Updates', parsed.length === 2 && parsed[0].name === '@playwright/test' && parsed[1].to === '1.66.0', JSON.stringify(parsed));
}
{
  const body = 'Bumps [dotenv](https://github.com/motdotla/dotenv) from 17.4.2 to 18.0.10.\n\n<details>';
  const parsed = parseDependabotUpdates(body);
  check('解析单包 Bumps，不吞句末句号', parsed.length === 1 && parsed[0].name === 'dotenv' && parsed[0].to === '18.0.10', JSON.stringify(parsed));
}
{
  const body = 'Bumps the actions-minor-patch group with 2 updates in the / directory: [a](https://x) and [b](https://x).\n\nUpdates `actions/upload-artifact` from 7.0.1 to 7.0.2\nUpdates `github/codeql-action/init` from 4.39.5 to 4.39.6\nUpdates `github/codeql-action/analyze` from 4.39.5 to 4.39.6';
  const parsed = parseDependabotUpdates(body);
  check('解析 actions 组三条（不重复）', parsed.length === 3 && parsed.every((u) => u.to !== '0'), JSON.stringify(parsed));
}
{
  const body = 'Bumps `foo` from 1.0.0 to 1.0.1';
  const parsed = parseDependabotUpdates(body);
  check('解析旧模板 Bumps `pkg`', parsed.length === 1 && parsed[0].name === 'foo' && parsed[0].to === '1.0.1', JSON.stringify(parsed));
  check('无法解析正文 → 空数组', parseDependabotUpdates('no version info').length === 0);
}

// ===== 正向 =====
{
  const r = classifyRoot([
    { name: '@playwright/test', from: '1.65.2', to: '1.66.0' },
    { name: 'playwright', from: '1.65.2', to: '1.66.0' },
  ]);
  check('root npm 纯开发工具 minor → 允许', r.eligible === true && r.ecosystem === 'npm-root', JSON.stringify(r));
}
{
  const body = 'Updates `@playwright/test` from 1.65.2 to 1.66.0\nUpdates `allure-playwright` from 3.15.0 to 3.16.0';
  const r = classifyDependabotPr({
    repo: REPO,
    pr: basePr({ body, headRef: 'dependabot/npm_and_yarn/admin/admin-minor-patch-abc' }),
    files: [
      { filename: 'admin/package.json', status: 'modified' },
      { filename: 'admin/package-lock.json', status: 'modified' },
    ],
    manifests: { 'admin/package.json': ADMIN_MANIFEST },
  });
  check('admin npm 纯开发工具 minor → 允许', r.eligible === true && r.ecosystem === 'npm-admin', JSON.stringify(r));
}
{
  const body = 'Updates `dotenv` from 17.4.2 to 17.4.3';
  const r = classifyDependabotPr({
    repo: REPO,
    pr: basePr({ body, headRef: 'dependabot/npm_and_yarn/app-e2e/dotenv-17.4.3' }),
    files: [
      { filename: 'app-e2e/package.json', status: 'modified' },
      { filename: 'app-e2e/package-lock.json', status: 'modified' },
    ],
    manifests: { 'app-e2e/package.json': APP_E2E_MANIFEST },
  });
  check('app-e2e npm patch devDependency → 允许', r.eligible === true && r.ecosystem === 'npm-app-e2e', JSON.stringify(r));
}
{
  const body = 'Bumps the actions-minor-patch group with 2 updates in the / directory: [a](https://x) and [b](https://x).\n\nUpdates `actions/upload-artifact` from 7.0.1 to 7.0.2\nUpdates `github/codeql-action/init` from 4.39.5 to 4.39.6\nUpdates `github/codeql-action/analyze` from 4.39.5 to 4.39.6';
  const r = classifyDependabotPr({
    repo: REPO,
    pr: basePr({ body, headRef: 'dependabot/github_actions/actions-minor-patch-abc' }),
    files: [
      { filename: '.github/workflows/ci.yml', status: 'modified' },
      { filename: '.github/workflows/codeql.yml', status: 'modified' },
    ],
  });
  check('actions minor/patch（CodeQL init/analyze 同版本）→ 允许', r.eligible === true && r.ecosystem === 'actions', JSON.stringify(r));
}
{
  const body = 'Updates `github/codeql-action/analyze` from 4.39.5 to 4.39.6';
  const r = classifyDependabotPr({
    repo: REPO,
    pr: basePr({ body, headRef: 'dependabot/github_actions/actions-minor-patch-abc' }),
    files: [{ filename: '.github/workflows/codeql.yml', status: 'modified' }],
  });
  check('CodeQL 只升 analyze 未升 init → 拒绝', r.eligible === false && r.reason.includes('同时更新到同一版本'), JSON.stringify(r));
}
{
  const body = 'Updates `github/codeql-action/init` from 4.39.5 to 4.39.6\nUpdates `github/codeql-action/analyze` from 4.39.5 to 4.39.7';
  const r = classifyDependabotPr({
    repo: REPO,
    pr: basePr({ body, headRef: 'dependabot/github_actions/actions-minor-patch-abc' }),
    files: [{ filename: '.github/workflows/codeql.yml', status: 'modified' }],
  });
  check('CodeQL init/analyze 版本不一致 → 拒绝', r.eligible === false && r.reason.includes('同时更新到同一版本'), JSON.stringify(r));
}
{
  const body = 'Bumps the python-minor-patch group in /scripts with 1 update: [playwright](https://x).\n\nUpdates `playwright` from 1.65.3 to 1.66.0';
  const r = classifyDependabotPr({
    repo: REPO,
    pr: basePr({ body, headRef: 'dependabot/pip/scripts/python-minor-patch-abc' }),
    files: [{ filename: 'scripts/requirements-e2e.txt', status: 'modified' }],
  });
  check('pip playwright minor → 允许', r.eligible === true && r.ecosystem === 'pip-e2e', JSON.stringify(r));
}
{
  const r = classifyRoot([{ name: 'esbuild', from: '0.28.2', to: '0.28.3' }]);
  check('0.x 依赖 patch → 允许', r.eligible === true, JSON.stringify(r));
}

// ===== 拒绝：身份 / 分支 / 状态 =====
{
  const r = classifyRoot([{ name: 'playwright', from: '1.65.2', to: '1.66.0' }], ['package.json'], ROOT_MANIFEST, { userLogin: 'some-user' });
  check('非 Dependabot 作者 → 拒绝', r.eligible === false && r.reason.includes('不是 Dependabot'), JSON.stringify(r));
}
{
  const r = classifyRoot([{ name: 'playwright', from: '1.65.2', to: '1.66.0' }], ['package.json'], ROOT_MANIFEST, { headRepo: 'fork/repo' });
  check('fork head repo → 拒绝', r.eligible === false && r.reason.includes('head repo'), JSON.stringify(r));
}
{
  const r = classifyRoot([{ name: 'playwright', from: '1.65.2', to: '1.66.0' }], ['package.json'], ROOT_MANIFEST, { headRef: 'feature/playwright' });
  check('非 dependabot/* headRef → 拒绝', r.eligible === false && r.reason.includes('dependabot/*'), JSON.stringify(r));
}
{
  const r = classifyRoot([{ name: 'playwright', from: '1.65.2', to: '1.66.0' }], ['package.json'], ROOT_MANIFEST, { baseRef: 'develop' });
  check('base 非 main → 拒绝', r.eligible === false && r.reason.includes('不是 main'), JSON.stringify(r));
}
{
  const r = classifyRoot([{ name: 'playwright', from: '1.65.2', to: '1.66.0' }], ['package.json'], ROOT_MANIFEST, { draft: true });
  check('draft PR → 拒绝', r.eligible === false && r.reason.includes('draft'), JSON.stringify(r));
}
{
  const r = classifyRoot([{ name: 'playwright', from: '1.65.2', to: '1.66.0' }], ['package.json'], ROOT_MANIFEST, { state: 'closed' });
  check('非 open PR → 拒绝', r.eligible === false && r.reason.includes('不是 open'), JSON.stringify(r));
}

// ===== 拒绝：文件白名单 =====
{
  const r = classifyRoot([{ name: 'playwright', from: '1.65.2', to: '1.66.0' }], ['package.json', 'public/js/app.js']);
  check('变更含产品代码 → 拒绝', r.eligible === false && r.reason.includes('白名单'), JSON.stringify(r));
}
{
  const body = 'Updates `playwright` from 1.65.3 to 1.66.0';
  const r = classifyDependabotPr({
    repo: REPO,
    pr: basePr({ body }),
    files: [
      { filename: 'package.json', status: 'modified' },
      { filename: 'scripts/requirements-e2e.txt', status: 'modified' },
    ],
    manifests: { 'package.json': ROOT_MANIFEST },
  });
  check('混合生态文件 → 拒绝', r.eligible === false && r.reason.includes('白名单'), JSON.stringify(r));
}
{
  const r = classifyRoot([{ name: 'playwright', from: '1.65.2', to: '1.66.0' }], ['package-lock.json']);
  check('只有 lock 没有 package.json → 拒绝', r.eligible === false, JSON.stringify(r));
}
{
  const r = classifyDependabotPr({
    repo: REPO,
    pr: basePr({ body: 'Updates `playwright` from 1.65.2 to 1.66.0' }),
    files: [{ filename: 'package.json', status: 'removed' }],
    manifests: { 'package.json': ROOT_MANIFEST },
  });
  check('非 modified 文件变更 → 拒绝', r.eligible === false && r.reason.includes('非 modified'), JSON.stringify(r));
}
{
  const r = classifyDependabotPr({
    repo: REPO,
    pr: basePr({ body: 'Updates `playwright` from 1.65.2 to 1.66.0' }),
    files: [],
    manifests: {},
  });
  check('文件列表为空 → 拒绝', r.eligible === false, JSON.stringify(r));
}

// ===== 拒绝：版本策略 =====
{
  const r = classifyRoot([{ name: '@playwright/test', from: '1.65.2', to: '2.0.0' }]);
  check('major 升级 → 拒绝', r.eligible === false && r.reason.includes('major'), JSON.stringify(r));
}
{
  const body = 'Updates `react` from 18.3.1 to 19.3.1';
  const r = classifyDependabotPr({
    repo: REPO,
    pr: basePr({ body }),
    files: [{ filename: 'admin/package.json', status: 'modified' }],
    manifests: { 'admin/package.json': ADMIN_MANIFEST },
  });
  check('admin react 19 major（且为运行时依赖）→ 拒绝', r.eligible === false && r.reason.includes('major'), JSON.stringify(r));
}
{
  const body = 'Updates `dotenv` from 17.4.2 to 18.0.10';
  const r = classifyDependabotPr({
    repo: REPO,
    pr: basePr({ body }),
    files: [{ filename: 'app-e2e/package.json', status: 'modified' }],
    manifests: { 'app-e2e/package.json': APP_E2E_MANIFEST },
  });
  check('app-e2e dotenv 17→18 major → 拒绝', r.eligible === false && r.reason.includes('major'), JSON.stringify(r));
}
{
  const body = 'Updates `@capacitor/core` from 8.5.2 to 9.1.1';
  const r = classifyDependabotPr({
    repo: REPO,
    pr: basePr({ body }),
    files: [{ filename: 'package.json', status: 'modified' }],
    manifests: { 'package.json': ROOT_MANIFEST },
  });
  check('capacitor major → 拒绝（major / 排除项）', r.eligible === false && /major|排除项/.test(r.reason), JSON.stringify(r));
}
{
  const body = 'Updates `@capacitor/core` from 8.5.2 to 8.5.3';
  const r = classifyDependabotPr({
    repo: REPO,
    pr: basePr({ body }),
    files: [{ filename: 'package.json', status: 'modified' }],
    manifests: { 'package.json': ROOT_MANIFEST },
  });
  check('capacitor patch → 仍因排除前缀拒绝', r.eligible === false && r.reason.includes('排除项'), JSON.stringify(r));
}
{
  const body = 'Updates `@supabase/supabase-js` from 2.120.0 to 2.120.1';
  const r = classifyDependabotPr({
    repo: REPO,
    pr: basePr({ body }),
    files: [{ filename: 'app-e2e/package.json', status: 'modified' }],
    manifests: { 'app-e2e/package.json': APP_E2E_MANIFEST },
  });
  check('@supabase/* patch → 排除前缀拒绝', r.eligible === false && r.reason.includes('排除项'), JSON.stringify(r));
}
{
  const r = classifyRoot([{ name: 'esbuild', from: '0.28.2', to: '0.29.0' }]);
  check('0.x minor → 拒绝（按 breaking 风险）', r.eligible === false && r.reason.includes('0.x'), JSON.stringify(r));
}
{
  const r = classifyRoot([{ name: 'playwright', from: '1.65.2', to: '1.65.3-beta.1' }]);
  check('预发布版本 → 拒绝', r.eligible === false && r.reason.includes('预发布'), JSON.stringify(r));
}
{
  const r = classifyRoot([{ name: 'playwright', from: '1.65.2', to: '1.65.1' }]);
  check('降级 → 拒绝', r.eligible === false && r.reason.includes('严格升级'), JSON.stringify(r));
}
{
  const body = 'Updates `@playwright/test` from 1.65.2 to 1.66.0\nUpdates `foo` from 1.0.0 to 2.0.0';
  const r = classifyDependabotPr({
    repo: REPO,
    pr: basePr({ body }),
    files: [{ filename: 'package.json', status: 'modified' }],
    manifests: { 'package.json': ROOT_MANIFEST },
  });
  check('组里混入一项 major → 整单拒绝（不部分合并）', r.eligible === false && r.reason.includes('major'), JSON.stringify(r));
}
{
  const r = classifyDependabotPr({
    repo: REPO,
    pr: basePr({ body: 'nothing parseable' }),
    files: [{ filename: 'package.json', status: 'modified' }],
    manifests: { 'package.json': ROOT_MANIFEST },
  });
  check('正文解析不到更新项 → 拒绝', r.eligible === false && r.reason.includes('无法从 PR 正文解析'), JSON.stringify(r));
}

// ===== 拒绝：依赖位置 / manifest / pip 白名单 =====
{
  const r = classifyRoot([{ name: 'playwright', from: '1.65.2', to: '1.66.0' }], ['package.json'], null);
  check('缺少 base manifest → 拒绝', r.eligible === false && r.reason.includes('缺少 base'), JSON.stringify(r));
}
{
  const r = classifyRoot([{ name: 'not-in-manifest', from: '1.0.0', to: '1.0.1' }]);
  check('包不在 base devDependencies → 拒绝', r.eligible === false && r.reason.includes('devDependencies'), JSON.stringify(r));
}
{
  const manifest = { dependencies: { 'react-dom': '^18.3.1' }, devDependencies: {} };
  const r = classifyRoot([{ name: 'react-dom', from: '18.3.1', to: '18.3.2' }], ['package.json'], manifest);
  check('运行时依赖即使 patch 也拒绝', r.eligible === false && r.reason.includes('运行时依赖'), JSON.stringify(r));
}
{
  const body = 'Updates `react` from 18.3.1 to 18.3.2';
  const r = classifyDependabotPr({
    repo: REPO,
    pr: basePr({ body }),
    files: [{ filename: 'admin/package.json', status: 'modified' }],
    manifests: { 'admin/package.json': ADMIN_MANIFEST },
  });
  check('admin react patch（dependencies）→ 拒绝', r.eligible === false && r.reason.includes('运行时依赖'), JSON.stringify(r));
}
{
  const body = 'Updates `lodash` from 4.17.20 to 4.17.21';
  const r = classifyDependabotPr({
    repo: REPO,
    pr: basePr({ body, headRef: 'dependabot/pip/scripts/python-minor-patch-abc' }),
    files: [{ filename: 'scripts/requirements-e2e.txt', status: 'modified' }],
  });
  check('pip 非 playwright → 拒绝', r.eligible === false && r.reason.includes('仅允许自动合并 playwright'), JSON.stringify(r));
}
{
  const body = 'Updates `actions/upload-artifact` from 7.0.1 to 8.0.0';
  const r = classifyDependabotPr({
    repo: REPO,
    pr: basePr({ body, headRef: 'dependabot/github_actions/actions-minor-patch-abc' }),
    files: [{ filename: '.github/workflows/ci.yml', status: 'modified' }],
  });
  check('actions major → 拒绝', r.eligible === false && r.reason.includes('major'), JSON.stringify(r));
}

// ===== CLI 集成（沙箱假 gh，不连网络/不真合并）=====
const DIR = mkdtempSync(join(tmpdir(), 'dependabot-automerge-'));
try {
  const BIN = join(DIR, 'bin');
  mkdirSync(BIN, { recursive: true });
  const LOG = join(DIR, 'gh.log');
  const OUT = join(DIR, 'github-output.txt');
  // 用 node 写假 gh，避免依赖沙箱里的 base64 / curl 命令差异
  const fakeGh = `#!/usr/bin/env node
import { appendFileSync } from 'node:fs';
const args = process.argv.slice(2);
appendFileSync(process.env.FAKE_GH_LOG, args.join(' ') + '\\n');
const mode = process.env.FAKE_GH_MODE || 'eligible';
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64');
if (args[0] === 'api' && args[1] && args[1].includes('/pulls/42')) {
  if (args[1].endsWith('/files?per_page=100')) {
    const files = mode === 'ineligible'
      ? [{ filename: 'admin/package.json', status: 'modified' }]
      : [{ filename: 'package.json', status: 'modified' }, { filename: 'package-lock.json', status: 'modified' }];
    console.log(JSON.stringify(files));
  } else {
    const pr = mode === 'ineligible'
      ? { number: 42, title: 'chore(deps): bump react in /admin', body: 'Bumps [react](https://x) from 18.3.1 to 19.3.1.', draft: false, state: 'open', user: { login: 'dependabot[bot]' }, head: { ref: 'dependabot/npm_and_yarn/admin/react-19.3.1', repo: { full_name: 'owner/repo' }, sha: 'headsha2' }, base: { ref: 'main', sha: 'basesha' }, changed_files: 1, mergeable_state: 'unknown', auto_merge: null }
      : { number: 42, title: 'chore(deps): bump the root-minor-patch group with 1 update', body: ['Updates ' + String.fromCharCode(96) + 'playwright' + String.fromCharCode(96) + ' from 1.65.2 to 1.66.0'].join('\\n'), draft: false, state: 'open', user: { login: 'dependabot[bot]' }, head: { ref: 'dependabot/npm_and_yarn/root-minor-patch-abc', repo: { full_name: 'owner/repo' }, sha: 'headsha1' }, base: { ref: 'main', sha: 'basesha' }, changed_files: 2, mergeable_state: 'unknown', auto_merge: null };
    console.log(JSON.stringify(pr));
  }
} else if (args[0] === 'api' && args[1] && args[1].includes('/contents/package.json')) {
  console.log(JSON.stringify({ type: 'file', encoding: 'base64', content: b64({ devDependencies: { playwright: '^1.65.2' } }) }));
} else if (args[0] === 'api' && args[1] && args[1].includes('/contents/admin/package.json')) {
  console.log(JSON.stringify({ type: 'file', encoding: 'base64', content: b64({ dependencies: { react: '^18.3.1' }, devDependencies: { '@playwright/test': '^1.65.2' } }) }));
} else if (args[0] === 'pr' && args[1] === 'merge') {
  console.log('merge enabled');
} else {
  console.error('unexpected fake gh call: ' + args.join(' '));
  process.exit(1);
}
`;
  writeFileSync(join(DIR, 'fake-gh.mjs'), fakeGh);
  const ghWrapper = join(BIN, 'gh');
  writeFileSync(ghWrapper, `#!/bin/sh\nexec "${process.execPath}" "${join(DIR, 'fake-gh.mjs')}" "$@"\n`);
  chmodSync(ghWrapper, 0o755);

  const runCli = (args, envExtra = {}) => {
    if (envExtra.RESET_LOG !== false) writeFileSync(LOG, '');
    writeFileSync(OUT, '');
    const r = spawnSync(process.execPath, [CLI, ...args], {
      cwd: ROOT,
      encoding: 'utf8',
      timeout: 20000,
      env: {
        ...process.env,
        PATH: `${BIN}:${process.env.PATH}`,
        GITHUB_REPOSITORY: 'owner/repo',
        GH_TOKEN: 'fake',
        GITHUB_OUTPUT: OUT,
        FAKE_GH_LOG: LOG,
        ...envExtra,
      },
    });
    return { code: r.status, out: `${r.stdout || ''}${r.stderr || ''}`, log: readFileSync(LOG, 'utf8'), ghOut: readFileSync(OUT, 'utf8') };
  };

  const ok = runCli(['42']);
  check('CLI 合格 PR → exit 0 并开启 auto-merge（带 --auto --squash --match-head-commit）',
    ok.code === 0 && ok.log.includes('pr merge 42 --auto --squash --match-head-commit headsha1 --repo owner/repo'),
    JSON.stringify(ok));
  check('CLI 合格 PR → 写 GITHUB_OUTPUT enabled=true（供工作流等待合并并补发 CI）',
    ok.ghOut.includes('enabled=true'), JSON.stringify(ok));

  const dry = runCli(['42', '--dry-run']);
  check('CLI --dry-run → exit 0、不调用 gh pr merge、不写 enabled', dry.code === 0 && !dry.log.includes('pr merge') && !dry.ghOut.includes('enabled'), JSON.stringify(dry));

  const no = runCli(['42'], { FAKE_GH_MODE: 'ineligible' });
  check('CLI 不合格 PR（react major）→ exit 0、不调用 gh pr merge、写拒绝原因',
    no.code === 0 && !no.log.includes('pr merge') && no.out.includes('包含 major 升级'), JSON.stringify(no));

  const bad = runCli(['abc']);
  check('CLI 非数字 PR 号 → exit 2', bad.code === 2, JSON.stringify(bad));
} finally {
  rmSync(DIR, { recursive: true, force: true });
}

console.log(`\n结果：${pass} 通过，${fail} 失败`);
process.exit(fail > 0 ? 1 : 0);
