/**
 * 夜间 E2E 时长预算判定（P0 阶段 0：只报告；P2 起支持 `--enforce-budget` 硬约束）。
 *
 * 由 `run-web-e2e.mjs` 在汇总时调用，由 `test_e2e_layering.mjs` 用夹具负例自证；
 * 预算数值唯一来源是 `scripts/e2e-nightly-manifest.json` 的 maxDurationSec / totalMaxDurationSec。
 */
export function collectDurationOverruns(results, budgets, { requested = false, allFiles = [] } = {}) {
  const overruns = [];
  for (const r of results) {
    if (r.attempt1 === 'RESET-FAIL') continue;
    const limit = budgets.perFile?.get(r.file);
    if (typeof limit === 'number' && r.seconds > limit) {
      overruns.push({ name: `${r.file}.py`, actual: r.seconds, limit });
    }
  }
  const total = results.reduce((a, r) => a + r.seconds, 0);
  // 只有「全量跑」才比较总时长：--files 点名只跑子集时总耗时天然小于总预算
  const fullRun = !requested && results.length === allFiles.length;
  if (fullRun && typeof budgets.totalMax === 'number' && total > budgets.totalMax) {
    overruns.push({ name: '全量总耗时', actual: total, limit: budgets.totalMax });
  }
  return overruns;
}

/**
 * 时长预算是否应判失败（P2 硬约束）：
 * 只有显式 `--enforce-budget` 且确实存在超限项时才失败；默认（未传 flag）仅报告，不参与退出码。
 * `--files` 子集是否比较总时长由 collectDurationOverruns 的 fullRun 判定，本函数不重复判断。
 */
export function shouldFailForBudget(overruns, { enforceBudget = false } = {}) {
  return enforceBudget === true && Array.isArray(overruns) && overruns.length > 0;
}
