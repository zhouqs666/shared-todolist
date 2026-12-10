#!/usr/bin/env node
/**
 * 从 JUnit XML 里挑出失败 / flaky / 归零失败的用例，输出成 markdown 列表。
 *
 * 为什么是独立脚本，而不是 workflow 里的 `node -e '...'`：
 *   1. 内联 JS 的单引号会触发 shellcheck SC2016，而 `Workflow Lint (actionlint)`
 *      是 required check —— 一条 info 级告警就足以让整个 PR 合不进去（2026-12-10 实测）。
 *   2. 内联代码无法单测：解析逻辑一旦与 `run-web-e2e.mjs` 的产出格式漂移，
 *      只有在「夜间回归失败」这个最不该再出问题的时刻才会暴露。
 *
 * 边界（刻意）：任何解析问题都**不**让调用方失败 —— 它是失败归因的辅助手段，
 * 不能自己变成新的失败源。读不到文件就输出空，由 workflow 退化成「见 run 日志」。
 *
 * 用法：node scripts/junit-failures.mjs /tmp/web-e2e-junit.xml
 * 退出码：0 = 解析成功或文件不存在（辅助步骤，不判失败）；2 = 参数用法错误。
 */

import { readFileSync } from 'node:fs';

const path = process.argv[2];
if (!path) {
  console.error('用法：node scripts/junit-failures.mjs <junit.xml>');
  process.exit(2);
}

/** 只解 XML 里实际会出现的那五个实体；顺序必须 &amp; 最后，否则二次解码。 */
function decodeEntities(s) {
  return String(s)
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

let xml;
try {
  xml = readFileSync(path, 'utf8');
} catch {
  // 文件不存在 = 失败发生在产出报告之前（预检 / 起服务 / 归零），交给调用方兜底
  process.exit(0);
}

// testcase 由 run-web-e2e.mjs 生成，恒为单行 `<testcase ...>body</testcase>`；
// 这里仍用 `[\s\S]*?` 容忍格式化后的多行输出。
const caseRe = /<testcase\b([^>]*)>([\s\S]*?)<\/testcase>/g;
const out = [];
let m;
while ((m = caseRe.exec(xml)) !== null) {
  const attrs = m[1];
  const body = m[2];
  // `\bname=` 不会命中 `classname=`：s 与 n 之间没有词边界
  const name = decodeEntities((attrs.match(/\bname="([^"]*)"/) || [])[1] || '');
  if (!name) continue;

  if (/<failure\b/.test(body)) {
    const type = (body.match(/<failure\b[^>]*\btype="([^"]+)"/) || [])[1] || 'failure';
    out.push(`- \`${name}\`（${type}）`);
  } else if (/<error\b/.test(body)) {
    // reset-fail：测试库归零失败会让后续用例全部中止，归因优先级最高，不能漏
    const type = (body.match(/<error\b[^>]*\btype="([^"]+)"/) || [])[1] || 'error';
    out.push(`- \`${name}\`（${type}）`);
  }
}

process.stdout.write(out.join('\n'));
