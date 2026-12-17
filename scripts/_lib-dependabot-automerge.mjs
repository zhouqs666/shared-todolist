/**
 * Dependabot auto-merge 分类器（纯函数，供 dependabot-automerge.mjs 与单测共用）。
 *
 * 策略（2026-12-17 P1-6，业主确认）：**只自动合并「纯开发工具依赖」的 minor/patch 更新**。
 * 其余一律拒绝（fail-closed），留给人工评估：
 *   - 仅 Dependabot 自己的同仓库 PR：author 必须是 dependabot[bot]（或 GraphQL 的 app/dependabot）、
 *     head repo == 本仓库、head ref 以 dependabot/ 开头、base 为 main、非 draft、state=open
 *   - 变更文件必须全部落在单一生态白名单内：
 *       · GitHub Actions：`.github/workflows/*.yml|*.yaml`
 *       · Python E2E：仅 `scripts/requirements-e2e.txt`（当前仅允许 playwright）
 *       · npm（root / admin / app-e2e）：仅该目录的 `package.json`（必须含）+ `package-lock.json`
 *   - 更新项必须能从 PR 正文解析出显式的 `from x to y`；版本号必须可解析且严格升级：
 *       · 不允许 major 变化
 *       · 0.x 依赖的 minor 变化也按 breaking 风险拒绝（只允许 patch）
 *       · 不允许预发布版本（-alpha / -beta 等）
 *   - npm 生态：更新包必须在 **base 分支** 对应 `package.json` 的 `devDependencies`，
 *     且不得出现在 `dependencies` / `optionalDependencies` / `peerDependencies` 中；
 *     并显式排除 `@supabase/*`、`@capacitor/*`、`@capgo/*`（产品运行时 / 原生层 / 热更新插件）
 *   - 任何解析不了、不在白名单、缺少 base manifest 的情况都拒绝
 *
 * 设计上不信任 PR 里的任何代码：调用方只在 base 分支检出脚本，本模块只做字符串/JSON 判断。
 */

/** GitHub REST/事件里的 Dependabot login（GraphQL 可能显示为 app/dependabot，一并兼容） */
export const DEPENDABOT_LOGINS = new Set(['dependabot[bot]', 'app/dependabot']);

/** 永不自动合并的包前缀（随产品分发 / 原生层 / 发布链相关） */
export const EXCLUDED_PACKAGE_PREFIXES = ['@supabase/', '@capacitor/', '@capgo/'];

/** requirements-e2e.txt 允许自动合并的包（新增依赖须人工评估） */
export const PIP_ALLOWED_PACKAGES = new Set(['playwright']);

const ACTIONS_FILE_RE = /^\.github\/workflows\/[^/]+\.ya?ml$/;
const SEMVER_RE = /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/;

const NPM_MANIFEST_BY_ECOSYSTEM = {
  'npm-root': 'package.json',
  'npm-admin': 'admin/package.json',
  'npm-app-e2e': 'app-e2e/package.json',
};

/**
 * 解析语义化版本（兼容 GitHub Actions 的 v 前缀）。
 * @param {string} raw
 * @returns {{major:number,minor:number,patch:number,prerelease:string|null,raw:string}|null}
 */
export function parseSemver(raw) {
  if (typeof raw !== 'string') return null;
  const m = raw.match(SEMVER_RE);
  if (!m) return null;
  return {
    major: parseInt(m[1], 10),
    minor: parseInt(m[2], 10),
    patch: parseInt(m[3], 10),
    prerelease: m[4] || null,
    raw,
  };
}

function reject(reason, extra = {}) {
  return { eligible: false, reason, ...extra };
}

/**
 * 从 Dependabot PR 正文解析更新项。
 * 兼容三种真实模板：
 *   - 分组 PR：`Updates \`pkg\` from 1.2.3 to 1.2.4`
 *   - 单包 PR：`Bumps [pkg](url) from 1.2.3 to 1.2.4.`
 *   - 旧模板：`Bumps \`pkg\` from 1.2.3 to 1.2.4`
 * 版本号只捕获 semver 形态，避免把句末句号吞进来。
 * @param {string} body
 * @returns {{name:string,from:string,to:string}[]}
 */
export function parseDependabotUpdates(body) {
  const text = typeof body === 'string' ? body : '';
  const ver = 'v?\\d+\\.\\d+\\.\\d+(?:[-+][0-9A-Za-z.-]+)?';
  const patterns = [
    new RegExp(`^Updates \`([^\`\\r\\n]+)\` from (${ver}) to (${ver})`, 'gm'),
    new RegExp(`^Bumps \\[([^\\]\\r\\n]+)\\]\\([^)\\r\\n]+\\) from (${ver}) to (${ver})`, 'gm'),
    new RegExp(`^Bumps \`([^\`\\r\\n]+)\` from (${ver}) to (${ver})`, 'gm'),
  ];
  const seen = new Set();
  const updates = [];
  for (const re of patterns) {
    for (const m of text.matchAll(re)) {
      const name = m[1].trim();
      const from = m[2];
      const to = m[3];
      const key = `${name}|${from}|${to}`;
      if (seen.has(key)) continue;
      seen.add(key);
      updates.push({ name, from, to });
    }
  }
  return updates;
}

function isExcludedPackage(name) {
  return EXCLUDED_PACKAGE_PREFIXES.some((prefix) => name.startsWith(prefix));
}

function normalizeFiles(files) {
  if (!Array.isArray(files)) return null;
  return files.map((f) => {
    if (typeof f === 'string') return { filename: f, status: 'modified' };
    return { filename: String(f?.filename || ''), status: String(f?.status || 'modified') };
  });
}

function detectEcosystem(names) {
  if (names.length === 0) return null;
  const all = (allowed) => names.every((n) => allowed.includes(n));
  if (names.every((n) => ACTIONS_FILE_RE.test(n))) return 'actions';
  if (names.length === 1 && names[0] === 'scripts/requirements-e2e.txt') return 'pip-e2e';
  if (all(['package.json', 'package-lock.json']) && names.includes('package.json')) return 'npm-root';
  if (all(['admin/package.json', 'admin/package-lock.json']) && names.includes('admin/package.json')) return 'npm-admin';
  if (all(['app-e2e/package.json', 'app-e2e/package-lock.json']) && names.includes('app-e2e/package.json')) return 'npm-app-e2e';
  return null;
}

function compareVersions(a, b) {
  for (const key of ['major', 'minor', 'patch']) {
    if (a[key] !== b[key]) return a[key] > b[key] ? 1 : -1;
  }
  return 0;
}

/**
 * 分类一个 Dependabot PR 是否允许自动合并。
 * @param {{
 *   repo: string,
 *   pr: { number?:number, title?:string, body?:string, draft?:boolean, state?:string,
 *         userLogin?:string, headRef?:string, headRepo?:string, baseRef?:string },
 *   files: Array<{filename:string,status?:string}>|string[],
 *   manifests?: Record<string, object>
 * }} input
 * @returns {{eligible:boolean, reason:string, ecosystem?:string, updates?:Array<{name:string,from:string,to:string}>}}
 */
export function classifyDependabotPr(input) {
  const repo = input?.repo;
  const pr = input?.pr || {};

  if (!repo || !pr.headRepo || pr.headRepo !== repo) {
    return reject(`PR head repo（${pr.headRepo || '缺失'}）不是本仓库（${repo || '缺失'}），不自动合并`);
  }
  if (!DEPENDABOT_LOGINS.has(pr.userLogin)) {
    return reject(`PR 作者 ${pr.userLogin || '缺失'} 不是 Dependabot，不自动合并`);
  }
  if (!pr.headRef || !pr.headRef.startsWith('dependabot/')) {
    return reject(`head 分支 ${pr.headRef || '缺失'} 不是 dependabot/*，不自动合并`);
  }
  if (pr.baseRef !== 'main') {
    return reject(`base 分支 ${pr.baseRef || '缺失'} 不是 main，不自动合并`);
  }
  if (pr.draft) return reject('PR 是 draft，不自动合并');
  if (pr.state !== 'open') return reject(`PR 状态 ${pr.state || '缺失'} 不是 open，不自动合并`);

  const files = normalizeFiles(input.files);
  if (!files) return reject('缺少 PR 文件列表（fail-closed）');
  if (files.length === 0) return reject('PR 没有变更文件（fail-closed）');
  const nonModified = files.find((f) => f.status !== 'modified');
  if (nonModified) {
    return reject(`PR 含非 modified 文件变更（${nonModified.filename}: ${nonModified.status}），不自动合并`);
  }
  const names = [...new Set(files.map((f) => f.filename))];
  if (names.some((n) => !n)) return reject('PR 文件列表含空文件名（fail-closed）');

  const ecosystem = detectEcosystem(names);
  if (!ecosystem) {
    return reject(`变更文件不在自动合并白名单内：${names.slice(0, 6).join(', ')}${names.length > 6 ? ' …' : ''}`);
  }

  const updates = parseDependabotUpdates(pr.body);
  if (updates.length === 0) {
    return reject('无法从 PR 正文解析 Dependabot 更新项（fail-closed）');
  }

  // 版本策略：先逐项校验版本升级与排除项，任一项不合格整单拒绝（不部分合并）
  for (const u of updates) {
    if (isExcludedPackage(u.name) && ecosystem.startsWith('npm-')) {
      return reject(`更新包含排除项 ${u.name}（@supabase/@capacitor/@capgo 不自动合并）`);
    }
    const from = parseSemver(u.from);
    const to = parseSemver(u.to);
    if (!from || !to) {
      return reject(`无法解析版本号：${u.name} ${u.from} → ${u.to}（fail-closed）`);
    }
    if (from.prerelease || to.prerelease) {
      return reject(`包含预发布版本：${u.name} ${u.from} → ${u.to}（需人工评估）`);
    }
    if (compareVersions(to, from) <= 0) {
      return reject(`不是严格升级：${u.name} ${u.from} → ${u.to}`);
    }
    if (to.major !== from.major) {
      return reject(`包含 major 升级：${u.name} ${u.from} → ${u.to}（需人工评估）`);
    }
    if (from.major === 0 && to.minor !== from.minor) {
      return reject(`0.x 依赖的 minor 升级可能含 breaking：${u.name} ${u.from} → ${u.to}`);
    }
  }

  if (ecosystem === 'actions') {
    // CodeQL init 与 analyze 必须同版本（2026-09-16 实测：只升一半会让 CodeQL 直接红）
    const codeql = updates.filter(
      (u) => u.name === 'github/codeql-action/init' || u.name === 'github/codeql-action/analyze',
    );
    if (codeql.length > 0) {
      const init = updates.find((u) => u.name === 'github/codeql-action/init');
      const analyze = updates.find((u) => u.name === 'github/codeql-action/analyze');
      if (!init || !analyze || init.to.replace(/^v/, '') !== analyze.to.replace(/^v/, '')) {
        return reject('CodeQL init/analyze 必须同时更新到同一版本（只升一半会让 CodeQL 红）');
      }
    }
  } else if (ecosystem === 'pip-e2e') {
    const unsupported = updates.find((u) => !PIP_ALLOWED_PACKAGES.has(u.name));
    if (unsupported) {
      return reject(`requirements-e2e.txt 仅允许自动合并 playwright，遇到 ${unsupported.name}`);
    }
  } else if (ecosystem.startsWith('npm-')) {
    const manifestPath = NPM_MANIFEST_BY_ECOSYSTEM[ecosystem];
    const manifest = input.manifests?.[manifestPath];
    if (!manifest || typeof manifest !== 'object') {
      return reject(`缺少 base 分支 ${manifestPath}，无法确认更新包为开发依赖（fail-closed）`);
    }
    const runtimeDeps = new Set([
      ...Object.keys(manifest.dependencies || {}),
      ...Object.keys(manifest.optionalDependencies || {}),
      ...Object.keys(manifest.peerDependencies || {}),
    ]);
    const devDeps = new Set(Object.keys(manifest.devDependencies || {}));
    for (const u of updates) {
      if (isExcludedPackage(u.name)) {
        return reject(`更新包含排除项 ${u.name}（@supabase/@capacitor/@capgo 不自动合并）`);
      }
      if (runtimeDeps.has(u.name)) {
        return reject(`${u.name} 位于 base ${manifestPath} 的运行时依赖，不是纯开发工具`);
      }
      if (!devDeps.has(u.name)) {
        return reject(`${u.name} 不在 base ${manifestPath} 的 devDependencies（fail-closed）`);
      }
    }
  }

  const summary = updates.map((u) => `${u.name} ${u.from}→${u.to}`).join('、');
  return {
    eligible: true,
    reason: `纯开发工具依赖 minor/patch：${summary}`,
    ecosystem,
    updates,
  };
}
