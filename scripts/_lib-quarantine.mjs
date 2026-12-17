/**
 * Web 全量回归隔离名单（QUARANTINE）校验 —— 纯函数，供 run-web-e2e.mjs 与单测共用。
 *
 * 为什么把「隔离」做成带字段校验的结构（2026-12-17，CI/CD P0-3）：
 *   隔离的初衷是「长期红且短期修不掉的用例显式跳过，不把真 bug 藏起来」。只校验 reason
 *   会出现两种退化：① 写上「时序问题」就永远躺在名单里，没人负责、没有复核日；
 *   ② 修复后也没人知道什么时候该放回去（放回条件没写 = 没打算放回）。
 *   所以每条隔离必须写清四件事：谁负责（owner）、到哪天必须复核（expires，YYYY-MM-DD，
 *   过期仍留在名单里 → 校验失败 exit 2，逼一次显式复核决定）、什么条件放回（reintroduce）、
 *   为什么隔离（reason）。仓库里 QUARANTINE 为空时也必须通过校验（当前即如此）。
 */

/** 必填的非空字符串字段及其报错文案 */
const REQUIRED_TEXT_FIELDS = [
  ['reason', '隔离理由'],
  ['owner', '负责人（owner）'],
  ['reintroduce', '放回条件（reintroduce）'],
];

/** 取 UTC 日期 YYYY-MM-DD（CI 与本地跨时区时比较口径一致） */
export function utcDateString(date = new Date()) {
  return date.toISOString().slice(0, 10);
}

/**
 * 校验 QUARANTINE 名单。返回错误文案数组（空数组 = 通过）。
 * @param {Array<{file:string, reason?:string, owner?:string, expires?:string, reintroduce?:string}>} list
 * @param {string[]} allFiles 合法用例名（不含 .py）
 * @param {Date} [today] 可注入当前时间（测试用）
 * @returns {string[]}
 */
export function validateQuarantine(list, allFiles, today = new Date()) {
  const errors = [];
  if (!Array.isArray(list)) return ['QUARANTINE 必须是数组'];

  const known = new Set(allFiles);
  const seen = new Set();
  const todayStr = utcDateString(today);

  for (const entry of list) {
    if (!entry || typeof entry !== 'object') {
      errors.push('QUARANTINE 里存在非对象条目');
      continue;
    }
    const file = entry.file;
    if (!known.has(file)) {
      errors.push(`未知用例：${file}（可用：${allFiles.join(', ')}）`);
      continue;
    }
    if (seen.has(file)) errors.push(`重复出现：${file}`);
    seen.add(file);

    for (const [field, label] of REQUIRED_TEXT_FIELDS) {
      if (!entry[field] || !String(entry[field]).trim()) {
        errors.push(`${file} 缺少 ${field}（${label}）`);
      }
    }

    const expires = entry.expires;
    if (!expires || !/^\d{4}-\d{2}-\d{2}$/.test(String(expires))) {
      errors.push(`${file} 缺少 expires 或格式不是 YYYY-MM-DD`);
    } else {
      const d = new Date(`${expires}T00:00:00Z`);
      // 拒绝 2026-02-31 这类能过正则但会进位的假日期
      if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== expires) {
        errors.push(`${file} 的 expires 不是合法日期：${expires}`);
      } else if (String(expires) < todayStr) {
        errors.push(
          `${file} 的隔离已过期（expires=${expires}，今天=${todayStr}）—— 请显式复核：修好就放回 ALL_FILES、`
          + '仍需隔离就写新的 expires 并说明原因'
        );
      }
    }
  }
  return errors;
}
