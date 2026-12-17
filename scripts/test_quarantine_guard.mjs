#!/usr/bin/env node
/**
 * QUARANTINE 隔离名单校验单测（scripts/_lib-quarantine.mjs）。
 *
 * 覆盖：
 *   · 空名单通过（当前仓库状态）
 *   · 完整四字段且未过期 → 通过
 *   · 未知用例 / 重复条目 → 失败
 *   · 缺 reason / owner / reintroduce（或仅空白）→ 失败
 *   · 缺 expires / 格式错 / 假日期（2026-02-31）→ 失败
 *   · expires 已过期（早于今天）→ 失败；当天到期 → 仍通过（当天还能复核）
 *
 * 用法：node scripts/test_quarantine_guard.mjs
 */
import { validateQuarantine, utcDateString } from './_lib-quarantine.mjs';

const ALL = ['test_pin', 'test_reminder'];
const TODAY = new Date('2026-12-17T08:00:00Z');
const VALID = {
  file: 'test_reminder',
  reason: '对账时序竞态',
  owner: 'zhouqs666',
  expires: '2026-12-31',
  reintroduce: '按通知 id 断言且连续 3 晚通过后放回',
};

let pass = 0;
let fail = 0;
function check(name, cond, detail = '') {
  if (cond) { pass++; console.log(`  OK ${name}`); }
  else { fail++; console.error(`  ✗ ${name}${detail ? ' —— ' + detail : ''}`); }
}
const hasError = (errors, re) => errors.some((e) => re.test(e));

check('utcDateString 输出 YYYY-MM-DD', utcDateString(TODAY) === '2026-12-17');
check('空名单通过', validateQuarantine([], ALL, TODAY).length === 0);
check('完整条目通过', validateQuarantine([VALID], ALL, TODAY).length === 0);
check('当天到期仍通过（当天可复核）',
  validateQuarantine([{ ...VALID, expires: '2026-12-17' }], ALL, TODAY).length === 0);

{
  const e = validateQuarantine([{ ...VALID, file: 'test_unknown' }], ALL, TODAY);
  check('未知用例被拒', hasError(e, /未知用例/), JSON.stringify(e));
}
{
  const e = validateQuarantine([VALID, { ...VALID }], ALL, TODAY);
  check('重复条目被拒', hasError(e, /重复出现/), JSON.stringify(e));
}
for (const field of ['reason', 'owner', 'reintroduce']) {
  const e1 = validateQuarantine([{ ...VALID, [field]: '' }], ALL, TODAY);
  check(`缺 ${field} 被拒`, hasError(e1, new RegExp(`缺少 ${field}`)), JSON.stringify(e1));
  const e2 = validateQuarantine([{ ...VALID, [field]: '   ' }], ALL, TODAY);
  check(`${field} 仅空白被拒`, hasError(e2, new RegExp(`缺少 ${field}`)), JSON.stringify(e2));
}
{
  const e = validateQuarantine([{ ...VALID, expires: undefined }], ALL, TODAY);
  check('缺 expires 被拒', hasError(e, /expires/), JSON.stringify(e));
  const e2 = validateQuarantine([{ ...VALID, expires: '2026/12/31' }], ALL, TODAY);
  check('expires 格式错被拒', hasError(e2, /YYYY-MM-DD/), JSON.stringify(e2));
  const e3 = validateQuarantine([{ ...VALID, expires: '2026-02-31' }], ALL, TODAY);
  check('假日期 2026-02-31 被拒', hasError(e3, /不是合法日期/), JSON.stringify(e3));
}
{
  const e = validateQuarantine([{ ...VALID, expires: '2026-12-16' }], ALL, TODAY);
  check('已过期被拒', hasError(e, /隔离已过期/), JSON.stringify(e));
}
check('非数组输入被拒', hasError(validateQuarantine(null, ALL, TODAY), /必须是数组/));

console.log(`\n结果：${pass} 通过，${fail} 失败`);
process.exit(fail > 0 ? 1 : 0);
