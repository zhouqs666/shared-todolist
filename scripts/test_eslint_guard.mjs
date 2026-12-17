#!/usr/bin/env node
/**
 * ESLint 守卫回归（CI/CD P1-4，替代 scripts/check-undefined-refs.mjs 的能力证明）。
 *
 * 用 ESLint Node API 对「虚拟文件」lintText，验证配置真的在拦两类历史事故：
 *   A. no-undef             —— 调用了全项目未定义的标识符（2026-10-29 编辑待办保存失效事故）
 *   B. import-x/named       —— import 了目标模块没导出的名字（删 export 忘删 import）
 *   C. import-x/no-unresolved —— import 路径拼错/文件不存在
 *   D. import-x/default     —— default import 的目标没有默认导出
 *   E. no-unused-vars       —— 未使用变量/导入（P1-4 同时清零存量）
 * 并验证干净样例零报错（避免规则写错导致全量误报而不自知）。
 *
 * 用法：node scripts/test_eslint_guard.mjs
 */
import { join } from 'node:path';
import { ESLint } from 'eslint';

const PROBE = join(process.cwd(), 'public', 'js', '__eslint_probe__.js');
const eslint = new ESLint({ cwd: process.cwd() });

let pass = 0;
let fail = 0;
function check(name, cond, detail = '') {
  if (cond) { pass++; console.log(`  OK ${name}`); }
  else { fail++; console.error(`  ✗ ${name}${detail ? ' —— ' + detail : ''}`); }
}

async function rulesOf(code) {
  const [res] = await eslint.lintText(code, { filePath: PROBE });
  return res.messages.map((m) => m.ruleId);
}

const clean = await rulesOf("import { sortTodos } from './state.js';\nexport function f(list) { return sortTodos(list); }");
check('干净样例零报错', clean.length === 0, JSON.stringify(clean));

const undef = await rulesOf('export function f() { return missingFn(); }');
check('no-undef：未定义调用被拦', undef.includes('no-undef'), JSON.stringify(undef));

const unused = await rulesOf('export function f() { const x = 1; return 2; }');
check('no-unused-vars：未使用变量被拦', unused.includes('no-unused-vars'), JSON.stringify(unused));

const named = await rulesOf("import { __noSuchExport__ } from './state.js';\nexport const a = __noSuchExport__;");
check('import-x/named：缺失具名导出被拦', named.includes('import-x/named'), JSON.stringify(named));

const unresolved = await rulesOf("import { x } from './__no_such_file__.js';\nexport const a = x;");
check('import-x/no-unresolved：不存在模块被拦', unresolved.includes('import-x/no-unresolved'), JSON.stringify(unresolved));

const dflt = await rulesOf("import x from './state.js';\nexport const a = x;");
check('import-x/default：无默认导出被拦', dflt.some((r) => r === 'import-x/default' || r === 'import-x/named'), JSON.stringify(dflt));

console.log(`\n结果：${pass} 通过，${fail} 失败`);
process.exit(fail > 0 ? 1 : 0);
