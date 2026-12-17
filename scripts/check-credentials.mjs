#!/usr/bin/env node
/**
 * 静态把关：凭据卫生（铁律七）。真实凭据绝不进仓库。
 *
 * 为什么必须存在（2026-09-15 真实泄露事故）：
 *   admin/.env.test.example 在 public 仓库里写着真实账号邮箱 + 真实密码，躺了一周才被发现；
 *   生产账号同一个邮箱 ⇒ 密码复用即全面沦陷。凭据卫生失效不会报错、不会报警，只会以
 *   「莫名其妙的数据/登录」出现 —— 所以它必须是推送前的静态检查，不能靠「我记得没写过」。
 *
 * 规则（两条主规则 + 令牌指纹补充）：
 *   ① 凭据类赋值必须不是硬编码字面量
 *      键含 password / passwd / secret / token / api_key（大小写不敏感），后跟 `=`（排除 == / =>）
 *      或（仅 .yml/.yaml/.env/.example 行首）`:`。
 *      值允许：占位符（your-* / <...> / example / fake / ...）、环境变量读取（process.env / os.environ /
 *      ${{ secrets.* }} / ${VAR} / $VAR）、代码里的运行时表达式（属性 / 函数调用 / 变量引用）。
 *      值是不带占位符的字符串字面量 ⇒ 违规。
 *   ② 文档 / SQL / .example / 其它文件出现伪域名账号标识（*@todo.local）
 *      允许位置：
 *        · 客户端登录映射：public/js/auth.js、admin/src/auth/AuthContext.jsx
 *        · 看板管理员账号定义：admin/scripts/init-admin-user.mjs
 *        · 测试账号（local part 以 e2e- 开头，任意文件）
 *        · 测试脚本 / mock payload：scripts/test_*.*、scripts/_seed_test_*.mjs
 *      其它位置（尤其文档 / SQL / .example）必须写形状占位（如 `<拼音>@todo.local`），
 *      或在**同一行**写豁免 marker：`credential-scan-exempt: <原因>`（原因至少 10 字，否则视为无效）
 *   ③ 令牌指纹：sbp_（Supabase PAT）/ ghp_ 等 GitHub token / github_pat_ / AKIA(AWS) / 私钥块
 *      —— 任何文件出现即违规（占位符形态如 sbp_your-... 不会命中）。
 *
 * 排除文件（与 AGENTS.md 铁律七自查命令一致）：
 *   · AGENTS.md / CODE-REVIEW.md / docs/lessons/2026-09-15-credential-leak.md 仅对规则①③排除
 *     （它们要写出匹配命令/规则文本，会自匹配；规则②仍扫）
 *   · package-lock.json、admin/package-lock.json、public/js/vendor/**（第三方/锁文件）
 *   · 二进制文件（含 NUL 字节）
 *
 * 用法：node scripts/check-credentials.mjs [--root <repo>]
 * 退出码：0 = 通过；1 = 有违规；2 = 脚本自身故障。
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const DEFAULT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function parseArgs(argv) {
  let root = DEFAULT_ROOT;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--root' && argv[i + 1]) root = path.resolve(argv[++i]);
    else if (argv[i] === '-h' || argv[i] === '--help') {
      console.log('用法：node scripts/check-credentials.mjs [--root <repo>]');
      process.exit(0);
    } else {
      console.error(`✗ 未知参数：${argv[i]}`);
      process.exit(2);
    }
  }
  return { root };
}

const SELF_REF_DOCS = new Set([
  'AGENTS.md',
  'CODE-REVIEW.md',
  'docs/lessons/2026-09-15-credential-leak.md',
]);
const SKIP_PATH_RE = /^(?:package-lock\.json|admin\/package-lock\.json|public\/js\/vendor\/)/;
const SKIP_DIRS = new Set([
  'node_modules', '.git', 'vendor', 'dist', 'build', 'backups', '.workbuddy',
  '.probe', '.release-tmp', 'allure-results', 'allure-report', 'test-results', 'screenshots',
]);

function listFiles(root) {
  try {
    const out = execFileSync('git', ['-C', root, 'ls-files', '-z'], {
      encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'],
    });
    return out.split('\0').filter(Boolean);
  } catch {
    // 非 git 目录（反例测试沙箱）：递归遍历
    const out = [];
    const walk = (dir) => {
      for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, ent.name);
        if (ent.isDirectory()) {
          if (SKIP_DIRS.has(ent.name)) continue;
          walk(full);
        } else if (ent.isFile()) {
          out.push(path.relative(root, full).split(path.sep).join('/'));
        }
      }
    };
    walk(root);
    return out.sort();
  }
}

/** 键名：包含凭据关键词的标识符（大小写不敏感匹配，实际正则带 i） */
const CRED_KEY = '(?:[A-Za-z0-9_-]*(?:password|passwd|secret|token|api[_-]?key)[A-Za-z0-9_-]*)';
const ASSIGN_EQ_RE = new RegExp(`(^|[^\\w$.])(${CRED_KEY})\\s*=(?!=|>)\\s*(.+)$`, 'i');
const ASSIGN_COLON_RE = new RegExp(`^\\s*(?:-\\s*)?(${CRED_KEY})\\s*:\\s*(.+)$`, 'i');
const EMAIL_RE = /\b[A-Za-z0-9][A-Za-z0-9._+-]*@todo\.local\b/gi;
const MARKER_RE = /credential-scan-exempt:\s*(.+)$/;
const TOKEN_PATTERNS = [
  { name: 'Supabase PAT（sbp_）', re: /\bsbp_[A-Za-z0-9]{20,}\b/ },
  { name: 'GitHub token（gh*_）', re: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{30,}\b/ },
  { name: 'GitHub fine-grained PAT', re: /\bgithub_pat_[A-Za-z0-9_]{20,}\b/ },
  { name: 'AWS access key', re: /\bAKIA[0-9A-Z]{16}\b/ },
  { name: '私钥块', re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
];

function isLiteralContextFile(rel) {
  const base = path.basename(rel).toLowerCase();
  return /\.(ya?ml|env|example|sh|bash|md|sql|txt|properties|gradle|json)$/.test(base)
    || base.startsWith('.env');
}

function isPlaceholder(v) {
  const t = String(v).trim();
  if (!t) return true;
  if (t === '...' || t === '…') return true;
  if (/^<[^>]*>$/.test(t)) return true;
  if (/your[-_]/i.test(t) || /\byour\b/i.test(t)) return true; // your-test-password / sbp_your-scoped...
  if (/(?:^|[-_@.:/])(?:example|placeholder|fake|dummy|mock|changeme|xxx+|\*{3,})(?:[-_@.:/]|$)/i.test(t)) return true;
  if (/^\*{3,}$/.test(t)) return true;
  return false;
}

/** 取出开头的引号字符串字面量；不是引号开头返回 null */
function extractQuoted(v) {
  const q = v[0];
  if (q !== '"' && q !== "'" && q !== '`') return null;
  let out = '';
  for (let i = 1; i < v.length; i++) {
    if (v[i] === '\\') { out += v[i + 1] ?? ''; i++; continue; }
    if (v[i] === q) return { content: out, quote: q };
    out += v[i];
  }
  return { content: out, quote: q, unterminated: true };
}

function hasRuntimeEnvRef(v) {
  return /\$\{\{/.test(v)            // ${{ secrets.X }} / ${{ github.token }}
    || /\$\{[A-Za-z_][A-Za-z0-9_]*\}/.test(v) // ${VAR}
    || /\$[A-Za-z_][A-Za-z0-9_]*/.test(v)     // $VAR
    || /%[A-Za-z_][A-Za-z0-9_]*%/.test(v)
    || /\bprocess\.env\b/.test(v)
    || /\bimport\.meta\.env\b/.test(v)
    || /\bos\.environ\b/.test(v)
    || /\bgetenv\s*\(/.test(v);
}

/** 返回 null 表示允许；否则返回违规原因 */
function checkAssignmentValue(rawValue, rel, rawLine) {
  let v = rawValue.trim();
  // 去掉行尾 // 或 # 注释（简单处理：仅在引号外且前面有空白时）
  const trimmedLine = rawLine.trim();
  const isCommentLine = /^(\/\/|\/\*|\*|#|--|<!--)/.test(trimmedLine);
  const literalContext = isLiteralContextFile(rel) || isCommentLine;

  if (!v) return null;
  if (isPlaceholder(v)) return null;
  if (hasRuntimeEnvRef(v)) return null;

  const quoted = extractQuoted(v);
  if (quoted) {
    const content = quoted.content;
    if (quoted.quote === '`' && content.includes('${')) return null; // 模板插值 = 运行时
    if (isPlaceholder(content)) return null;
    if (hasRuntimeEnvRef(content)) return null;
    if (!content) return null;
    return `凭据类赋值使用了硬编码字面量（${content.length} 字符）`;
  }

  // 未加引号
  if (literalContext) {
    // env / yaml / 文档 / SQL / 注释行：裸值就是字面量
    if (/^(?:true|false|null|undefined|~|\d+(?:\.\d+)?)$/i.test(v)) return null;
    if (isPlaceholder(v)) return null;
    if (hasRuntimeEnvRef(v)) return null;
    return `凭据类赋值使用了疑似硬编码值（${v.slice(0, 24)}${v.length > 24 ? '…' : ''}）`;
  }
  // 代码文件里的非引号值：变量/属性/函数调用/表达式，不是硬编码字符串
  if (/^[A-Za-z_$][\w$]*(\??\.[A-Za-z_$][\w$]*|\[[^\]]*\]|\(.*\))?[,;)\s]*$/.test(v)) return null;
  if (/[=+\-*/?:&|]/.test(v) || /[(\[{]/.test(v)) return null;
  // 裸的、像不透明令牌的值（无符号长串）→ 可疑
  if (/^[A-Za-z0-9_\-+/=]{8,}$/.test(v)) return `凭据类赋值使用了疑似硬编码值（${v.slice(0, 16)}…）`;
  return null;
}

const { root } = parseArgs(process.argv.slice(2));
const files = listFiles(root);
const violations = [];
const exempted = [];
let scanned = 0;

const ALLOWED_TODO_EMAIL = (rel, local) => {
  if (rel === 'public/js/auth.js' || rel === 'admin/src/auth/AuthContext.jsx') return true; // 登录映射
  if (rel === 'admin/scripts/init-admin-user.mjs') return true; // 看板管理员账号定义
  if (/^scripts\/(?:test_|_seed_test_).+\.(?:mjs|js|py)$/.test(rel)) return true; // 测试脚本 / mock payload
  if (/^e2e[-_]/i.test(local)) return true; // 测试账号
  return false;
};

for (const rel of files) {
  if (SKIP_PATH_RE.test(rel)) continue;
  const abs = path.join(root, rel);
  let buf;
  try {
    buf = fs.readFileSync(abs);
  } catch {
    continue;
  }
  if (buf.includes(0)) continue; // 二进制
  const text = buf.toString('utf8');
  const lines = text.split(/\r?\n/);
  const isSelfRefDoc = SELF_REF_DOCS.has(rel);
  const colonRule = /\.(ya?ml|env|example)$/i.test(rel) || path.basename(rel).startsWith('.env');
  let touched = false;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const lineNo = i + 1;

    // 豁免 marker（同行有效；原因必须 ≥ 10 字）
    let markerOk = false;
    let markerReason = '';
    const mm = line.match(MARKER_RE);
    if (mm) {
      const reason = mm[1].replace(/\s*(?:-->|\*\/|--)\s*\|?\s*$/, '').trim();
      if (reason.length >= 10) {
        markerOk = true;
        markerReason = reason;
      }
    }
    let exemptRecorded = false;
    const recordExemption = () => {
      if (!exemptRecorded) {
        exemptRecorded = true;
        exempted.push(`${rel}:${lineNo} —— ${markerReason}`);
      }
    };

    // 规则②：@todo.local 账号标识
    {
      EMAIL_RE.lastIndex = 0;
      let em;
      while ((em = EMAIL_RE.exec(line))) {
        const email = em[0];
        const local = email.slice(0, email.indexOf('@'));
        if (ALLOWED_TODO_EMAIL(rel, local)) continue;
        if (markerOk) { recordExemption(); continue; }
        // 形状占位（如 `<拼音>@todo.local`）不会匹配到 EMAIL_RE；走到这里都是具体账号标识
        violations.push({
          file: rel, line: lineNo,
          msg: `账号标识「${email}」出现在不允许的位置（文档/SQL/.example 只能写形状占位；或加 credential-scan-exempt: <≥10字原因>）`,
        });
        touched = true;
      }
    }

    // 规则①③：规则自引用的三份文档排除（避免规则文本/命令自匹配），其它文件全扫
    if (isSelfRefDoc) continue;

    // 规则③：令牌指纹
    for (const pat of TOKEN_PATTERNS) {
      pat.re.lastIndex = 0;
      if (pat.re.test(line)) {
        if (markerOk) { recordExemption(); continue; }
        violations.push({ file: rel, line: lineNo, msg: `命中令牌指纹：${pat.name}` });
        touched = true;
      }
    }

    // 规则①：凭据类赋值
    let key = null;
    let value = null;
    const eq = line.match(ASSIGN_EQ_RE);
    if (eq) {
      key = eq[2];
      value = eq[3];
    } else if (colonRule) {
      const col = line.match(ASSIGN_COLON_RE);
      if (col) { key = col[1]; value = col[2]; }
    }
    if (key && value !== null) {
      const why = checkAssignmentValue(value, rel, line);
      if (why) {
        if (markerOk) { recordExemption(); continue; }
        violations.push({ file: rel, line: lineNo, msg: `${why}（键：${key}）` });
        touched = true;
      }
    }
  }
  if (touched || lines.length) scanned++;
}

for (const e of exempted) console.log(`  ⚠️  显式豁免：${e}`);

if (violations.length > 0) {
  console.error(`\n✗ 凭据卫生检查失败（铁律七）：发现 ${violations.length} 处违规\n`);
  for (const v of violations) {
    console.error(`  ${v.file}:${v.line}  ${v.msg}`);
  }
  console.error('\n规则：真实凭据只放本地 .env* 与 GitHub Secrets；文档/SQL/.example 写形状占位（如 <拼音>@todo.local）；');
  console.error('确实需要豁免时在**同一行**写 `credential-scan-exempt: <原因≥10字>`。');
  console.error('发现真实泄露：① 先轮换凭据 → ② 清理文件 → ③ 复核历史 → ④ 开 secret scanning + push protection。\n');
  process.exit(1);
}
console.log(`✓ 凭据卫生检查通过：扫描 ${scanned} 个文件，0 处违规${exempted.length ? `（${exempted.length} 处显式豁免）` : ''}`);
