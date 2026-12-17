#!/usr/bin/env node
/**
 * 状态出口不变量回归 —— **纯逻辑，不连数据库、不开浏览器**
 * （只 import public/js/state.js，无 playwright / supabase-js、零网络）
 *
 * 为什么要有这个文件（2026-12-16 定位）：
 *   `test_undo_complete.py` 的 H1[legendary] 曾两次在 runner 里失败：
 *   点「撤销」后待办仍停在已完成。用延迟 createTodo 响应做确定性复现后发现根因：
 *   新建待办时 Realtime INSERT 自我回声可能**早于** createTodo() 的 HTTP 响应到达 ——
 *   回声先把条目放进 state，addTodo 的 await 返回后又无条件 append 同一 id，于是 state 里
 *   出现两个同 id 对象。完成只改了其中一个，撤销时 `getTodos().find(id)` 命中的是排在前面的
 *   另一个（completed=false）⇒ `toggleComplete` 的幂等检查直接 return（界面完全不动）。
 *   失败现场截图里「今天 · 已完成 2 件」却只有一张卡片，就是 state 重复的直接证据。
 *
 * 修复放在唯一出口 `setTodos`（与墓碑过滤同层）：按 id 去重、保留最后写入的一项。
 * 这个测试把这个不变量钉死，并覆盖墓碑过滤与订阅分发不受影响。
 *
 * 运行：node scripts/test_state_dedupe.mjs
 */

import {
  setTodos,
  getTodos,
  subscribe,
  markTodoRemoved,
  unmarkTodoRemoved,
} from '../public/js/state.js';

let pass = 0;
let fail = 0;
function check(name, cond, detail = '') {
  if (cond) { pass++; console.log(`  OK ${name}`); }
  else { fail++; console.error(`  ✗ ${name}${detail ? ' —— ' + detail : ''}`); }
}
function eq(name, actual, expected) {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  check(name, a === e, `期望 ${e}，实际 ${a}`);
}

function todo(id, opts = {}) {
  const { text = `T-${id}`, completed = false } = opts;
  return {
    id,
    text,
    completed,
    completedBy: null,
    completedAt: null,
    createdAt: '2026-12-16T12:00:00.000Z',
  };
}

console.log('\n== 1. 同 id 重复写入：去重保留最后一项 ==');
{
  // 模拟真实竞态顺序：回声副本先入列 → 其它待办 → createTodo 响应副本后到
  const echo = todo('t1', { text: 'echo-copy' });
  const other = todo('t2');
  const resp = todo('t1', { text: 'http-response' });
  setTodos([echo, other, resp]);
  const list = getTodos();
  eq('同 id 只保留一份', list.filter((t) => t.id === 't1').length, 1);
  eq('保留的是最后写入的副本', list.find((t) => t.id === 't1').text, 'http-response');
  eq('其它待办不受影响且相对顺序稳定', list.map((t) => t.id), ['t2', 't1']);
  check('保留项与最后传入对象同一引用', list.find((t) => t.id === 't1') === resp);
}

console.log('\n== 2. 回归形状：回声先到 + addTodo 后 append 后仍能正确撤销 ==');
{
  // 回声先入列（completed=false）
  setTodos([todo('u1', { text: 'echo' })]);
  // addTodo 的 await 返回后无条件 append 同一 id（修复前这里变成两份）
  const resp = todo('u1', { text: 'resp' });
  setTodos([...getTodos(), resp]);
  // 完成：模拟 toggleComplete 只改 find(id) 命中的对象
  const current = getTodos().find((t) => t.id === 'u1');
  current.completed = true;
  current.completedAt = '2026-12-16T12:01:00.000Z';
  setTodos([...getTodos()]);
  // 撤销：再次 find(id) 必须仍拿到 completed=true 的那唯一一份（否则幂等早退）
  const beforeUndo = getTodos().find((t) => t.id === 'u1');
  check('撤销前 find(id) 命中的唯一对象已完成', beforeUndo && beforeUndo.completed === true);
  beforeUndo.completed = false;
  beforeUndo.completedAt = null;
  setTodos([...getTodos()]);
  const afterUndo = getTodos().find((t) => t.id === 'u1');
  check('撤销后唯一对象恢复未完成', afterUndo && afterUndo.completed === false);
  eq('状态里仍只有一份', getTodos().filter((t) => t.id === 'u1').length, 1);
}

console.log('\n== 3. 唯一列表不改变顺序与引用 ==');
{
  const a = todo('a');
  const b = todo('b');
  const c = todo('c');
  setTodos([a, c, b]);
  eq('顺序保持传入顺序', getTodos().map((t) => t.id), ['a', 'c', 'b']);
  check('对象引用未被复制', getTodos()[0] === a && getTodos()[1] === c && getTodos()[2] === b);
}

console.log('\n== 4. 墓碑过滤仍生效（去重不绕过删除守卫） ==');
{
  const a = todo('d1');
  const b = todo('d2');
  markTodoRemoved('d2');
  setTodos([a, b, todo('d2', { text: 'late-echo' })]);
  eq('已删除 id 的重复条目全部被过滤', getTodos().map((t) => t.id), ['d1']);
  unmarkTodoRemoved('d2');
  setTodos([a, b]);
  eq('撤销墓碑后可恢复', getTodos().map((t) => t.id), ['d1', 'd2']);
}

console.log('\n== 5. 订阅者拿到去重后的列表 ==');
{
  const got = [];
  const unsub = subscribe('render', (list) => got.push(list.map((t) => t.id)));
  setTodos([todo('s1'), todo('s2'), todo('s1', { text: 'last' })]);
  eq('render 回调只收到去重后的 id', got[got.length - 1], ['s2', 's1']);
  unsub();
  const before = got.length;
  setTodos([todo('s3')]);
  eq('unsubscribe 后不再收到回调', got.length, before);
}

setTodos([]);

console.log(`\n== 结果: ${pass} 通过 / ${fail} 失败 ==\n`);
process.exit(fail > 0 ? 1 : 0);
