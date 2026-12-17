#!/usr/bin/env node
/**
 * MiniMax Code 项目级 Hook：PreToolUse(bash) —— 铁律一的机器兜底。
 *
 * 配置在 `.minimax/hooks.json`。**必须由业主在 设置 → 钩子 → 项目 手动开启**才会生效
 * （改事件 / matcher / command / timeout 会再次关闭；改动下一轮生效）。
 *
 * 职责：读 stdin 的 Hook JSON（`tool_name` / `tool_input.command`），在 bash 工具执行前
 * 拒绝「可能写生产数据」的命令（退出码 2 + stderr 原因，Agent 能看到）。
 *
 * 拦截清单（只拦写，不拦只读）：
 *   1. curl 写方法：`-X/--request POST|PUT|PATCH|DELETE`（含 `-XPOST`、`--request=...`）
 *      或隐含写请求体的参数（`-d/--data*`、`--json`、`-F/--form*`、`-T/--upload-file`），
 *      除非带 `-G/--get` 且没有显式写方法。只读 curl（GET/HEAD/默认）放行。
 *   2. `apply-sql`（`scripts/apply-sql.mjs` 等）同时带 `--project prod` 与 `--apply`。
 *      dry-run（无 `--apply`）与 `--project test --apply` 放行。
 *   3. `psql`（任何直连，`--version/-V/--help/-?` 除外）与 `supabase db ...`
 *      （含 `npx supabase db push`、`pnpm dlx supabase db ...`）。
 *
 * 解析口径：
 *   - 按 shell 片段（`;` `&&` `||` `|` 换行 括号）切分，逐段去掉环境变量赋值与包装器
 *     （sudo/env/nohup/time/command/exec/npx/pnpm dlx/yarn dlx 等）后看程序名；
 *     `sh -c '...'` / `bash -c '...'` 递归一层。
 *   - 只检查命令位置（`which psql`、`echo "curl -X POST"` 不拦）。
 *   - 异常一律 **fail-open**（exit 0）：Hook 自身故障不能阻塞正常工具调用。
 *   - 拦截日志（只记事件/会话/原因，不记命令正文）追加到 `${MINIMAX_HOOKS_DATA}/prod-write-guard.log`；
 *     日志写入失败不影响拦截判定。
 *
 * 退出码：2 = 拦截（stderr 给原因）；0 = 放行或 fail-open。
 */
import fs from 'node:fs';
import path from 'node:path';

const WRAPPERS = new Set([
  'sudo', 'env', 'nohup', 'time', 'command', 'exec', 'npx', 'pnpm', 'yarn', 'bunx',
]);
const CURL_WRITE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/** 极简引号感知拆分：返回若干命令片段（每段是 token 数组）。 */
function splitSegments(cmd) {
  const segments = [];
  let tokens = [];
  let cur = '';
  let quote = null;

  const flushTok = () => {
    if (cur.length > 0) { tokens.push(cur); cur = ''; }
  };
  const flushSeg = () => {
    flushTok();
    if (tokens.length > 0) { segments.push(tokens); tokens = []; }
  };

  for (let i = 0; i < cmd.length; i++) {
    const ch = cmd[i];
    if (quote) {
      if (ch === quote) quote = null;
      else if (ch === '\\' && quote === '"' && i + 1 < cmd.length) cur += cmd[++i];
      else cur += ch;
      continue;
    }
    if (ch === "'" || ch === '"') { quote = ch; continue; }
    if (ch === '\\' && i + 1 < cmd.length) { cur += cmd[++i]; continue; }

    if (ch === '\n' || ch === ';' || ch === '|' || ch === '(' || ch === ')') {
      if (ch === '|' && cmd[i + 1] === '|') i++;
      flushSeg();
      continue;
    }
    if (ch === '&') {
      const prev = i > 0 ? cmd[i - 1] : '';
      const next = cmd[i + 1] || '';
      // `2>&1` / `&>file` 属于重定向，不当作后台/连接符
      if (prev === '>' || next === '>') { cur += ch; continue; }
      if (next === '&') i++;
      flushSeg();
      continue;
    }
    if (ch === ' ' || ch === '\t' || ch === '\r') { flushTok(); continue; }
    cur += ch;
  }
  flushSeg();
  return segments;
}

function baseName(tok) {
  const base = String(tok).split('/').pop() || '';
  return base.replace(/\.exe$/i, '');
}

function programName(tok) {
  return baseName(tok).replace(/@.*$/, '');
}

/** 跳过环境变量赋值与包装器，返回 (program, args) 的 tokens 视图。 */
function stripWrappers(tokens) {
  let i = 0;
  while (i < tokens.length) {
    const t = tokens[i];
    if (/^[A-Za-z_][A-Za-z0-9_]*=/.test(t)) { i++; continue; }
    const base = baseName(t);
    if (!WRAPPERS.has(base)) break;
    i++;
    while (i < tokens.length && tokens[i].startsWith('-')) {
      const opt = tokens[i];
      i++;
      if (opt === '--') break;
      if ((base === 'sudo' && (opt === '-u' || opt === '-g' || opt === '-C'))
        || (base === 'env' && (opt === '-u' || opt === '-C' || opt === '-S'))
        || ((base === 'npx' || base === 'bunx') && (opt === '-p' || opt === '--package'))
        || ((base === 'pnpm' || base === 'yarn') && (opt === '-p' || opt === '--package'))) {
        i++;
      }
    }
    if ((base === 'pnpm' || base === 'yarn') && (tokens[i] === 'dlx' || tokens[i] === 'exec')) i++;
  }
  return tokens.slice(i);
}

function detectCurl(args) {
  let method = null;
  let hasData = false;
  let forceGet = false;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '-X' || a === '--request') {
      method = String(args[i + 1] || '').toUpperCase();
      i++;
    } else if (a.startsWith('--request=')) {
      method = a.slice('--request='.length).toUpperCase();
    } else if (a.startsWith('-X') && a.length > 2) {
      method = a.slice(2).toUpperCase();
    } else if (a === '-G' || a === '--get') {
      forceGet = true;
    } else if (a === '-d' || a === '--data' || a === '--data-raw' || a === '--data-binary'
      || a === '--data-urlencode' || a === '--data-ascii' || a === '--json'
      || a === '-F' || a === '--form' || a === '--form-string' || a === '-T' || a === '--upload-file') {
      hasData = true;
    } else if (/^--(?:data(?:-raw|-binary|-urlencode|-ascii)?|json|form(?:-string)?|upload-file)=/.test(a)) {
      hasData = true;
    } else if (!a.startsWith('--') && /^-[dFT].+/.test(a)) {
      hasData = true;
    }
  }
  if (method && CURL_WRITE_METHODS.has(method)) return `curl 写方法 ${method}`;
  if (hasData && !forceGet) return 'curl 携带请求体（-d/--data/--json/-F/-T，默认写请求）';
  return null;
}

function detectApplySql(tokens) {
  const hasApplySql = tokens.some((t) => {
    const b = baseName(t);
    return b === 'apply-sql' || b === 'apply-sql.mjs' || b.startsWith('apply-sql.');
  });
  if (!hasApplySql) return null;
  let project = null;
  let apply = false;
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (t === '--project') { project = tokens[i + 1] || null; i++; }
    else if (t.startsWith('--project=')) project = t.slice('--project='.length);
    else if (t === '--apply') apply = true;
  }
  if (apply && typeof project === 'string' && project.toLowerCase() === 'prod') {
    return 'apply-sql 对生产项目（--project prod）执行 --apply';
  }
  return null;
}

function detectPsql(tokens) {
  const base = programName(tokens[0] || '');
  if (base !== 'psql') return null;
  const args = tokens.slice(1);
  const harmless = ['--version', '-V', '--help', '-?'];
  if (args.length > 0 && args.every((a) => harmless.includes(a))) return null;
  return 'psql 直连数据库（可能写生产数据）';
}

function detectSupabaseDb(tokens) {
  const base = programName(tokens[0] || '');
  if (base !== 'supabase') return null;
  let sub = null;
  for (let i = 1; i < tokens.length; i++) {
    const t = tokens[i];
    if (t.startsWith('-')) {
      if (t === '--workdir' || t === '-w') i++;
      continue;
    }
    sub = t;
    break;
  }
  if (sub === 'db' || (typeof sub === 'string' && sub.startsWith('db:'))) {
    return 'supabase db 子命令（可能修改数据库）';
  }
  return null;
}

function analyzeCommand(command, depth = 0) {
  for (const rawTokens of splitSegments(command)) {
    const tokens = stripWrappers(rawTokens);
    if (tokens.length === 0) continue;

    const applyHit = detectApplySql(tokens);
    if (applyHit) return applyHit;

    const prog = programName(tokens[0]);

    if (prog === 'sh' || prog === 'bash' || prog === 'zsh' || prog === 'dash') {
      const cIdx = tokens.indexOf('-c');
      if (cIdx >= 0 && depth < 2 && typeof tokens[cIdx + 1] === 'string') {
        const inner = analyzeCommand(tokens[cIdx + 1], depth + 1);
        if (inner) return inner;
      }
      continue;
    }
    if (prog === 'curl') {
      const hit = detectCurl(tokens.slice(1));
      if (hit) return hit;
    } else if (prog === 'psql') {
      const hit = detectPsql(tokens);
      if (hit) return hit;
    } else if (prog === 'supabase') {
      const hit = detectSupabaseDb(tokens);
      if (hit) return hit;
    }
  }
  return null;
}

function logBlocked(payload, reason) {
  const dir = process.env.MINIMAX_HOOKS_DATA;
  if (!dir) return;
  try {
    fs.mkdirSync(dir, { recursive: true });
    const entry = {
      ts: new Date().toISOString(),
      event: payload?.hook_event_name ?? null,
      session_id: payload?.session_id ?? null,
      decision: 'blocked',
      rule: 'iron-law-1',
      reason,
    };
    fs.appendFileSync(path.join(dir, 'prod-write-guard.log'), `${JSON.stringify(entry)}\n`, 'utf8');
  } catch {
    // 日志失败不影响拦截
  }
}

try {
  const raw = fs.readFileSync(0, 'utf8');
  if (!raw || !raw.trim()) process.exit(0);
  const payload = JSON.parse(raw);
  if (!payload || payload.tool_name !== 'bash') process.exit(0);
  const command = payload.tool_input && payload.tool_input.command;
  if (typeof command !== 'string' || !command.trim()) process.exit(0);

  const hit = analyzeCommand(command);
  if (!hit) process.exit(0);

  logBlocked(payload, hit);
  process.stderr.write(
    `[铁律一 Hook] 已拦截：${hit}。\n`
    + '原因：该命令可能写生产数据（铁律一：绝不触碰生产数据——禁止用生产库做测试/演示/验证）。\n'
    + '放行路径：只读查询用只读 curl；SQL 先 `--project test --apply` 在测试库验证；'
    + '写生产属业务动作，须由业主在本机手动执行。\n',
  );
  process.exit(2);
} catch {
  // fail-open：Hook 自身异常（非法 JSON / 缺字段 / 内部错误）一律放行，不阻塞正常工具调用
  process.exit(0);
}
