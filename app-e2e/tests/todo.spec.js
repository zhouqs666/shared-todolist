import { strict as assert } from 'node:assert';
import { CdpDriver, resetAndLaunchApp, stopApp } from '../utils/cdp.js';
import { LoginPage } from '../pages/LoginPage.js';
import { DashboardPage } from '../pages/DashboardPage.js';
import {
  createTestClient,
  getTestUserId,
  seedTodo,
  cleanupE2EData,
  getTestCredentials,
  findTodosByText,
  waitForTodoCompleted,
  E2E_PREFIX,
} from '../utils/test-data.js';

let client;
let userId;
let credentials;
let driver;
let loginPage;
let dashboardPage;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * 无差别重试（spec 层兜底）：本机双网卡同网段（en0 Wi-Fi / en10 USB LAN，
 * 都是 192.168.0.x）导致路由抖动，测试库连接间歇性失败（一天内复现 4 次，
 * 每次 10-60s 窗口）。重试窗口 ~40s 足够穿过抖动期。
 * 只用于幂等操作（读库、幂等的种子插入），不用于可能重复写的调用。
 */
async function retryAll(fn, tries = 8, delayMs = 5000) {
  let lastErr;
  for (let i = 0; i < tries; i++) {
    try {
      return await fn();
    } catch (e) {
      lastErr = e;
      if (i === tries - 1) throw e;
      // 刻意不打印 e.message：supabase 客户端的错误对象可能带上连接串/凭据片段，
      // 「env → error.message → 日志」是实打实的泄露面（CodeQL 在本 PR 标了 high）。
      // 只留错误类型与码，足够区分「网络抖动」和「断言失败」。
      const kind = [e?.name, e?.code].filter(Boolean).join('/') || 'Error';
      console.warn(`[spec] 第 ${i + 1}/${tries} 次尝试失败（${kind}），${delayMs}ms 后重试`);
      await sleep(delayMs);
    }
  }
  throw lastErr;
}

/**
 * 幂等种子：重试前先查存在性（网络失败可能发生在写成功之后，盲目重试会重复插入）
 */
async function seedWithRetry(text) {
  return retryAll(async () => {
    const existing = await findTodosByText(client, text);
    if (existing.length >= 1) return existing[0];
    return seedTodo(client, { userId, text });
  });
}

/**
 * 确保处于已登录主界面（幂等）。pm clear 后无登录态 → 登录页起步。
 */
async function ensureLoggedIn() {
  loginPage = new LoginPage(driver);
  dashboardPage = new DashboardPage(driver);

  const onLogin = await driver.exists(loginPage.submitButton, 30000);
  if (onLogin) {
    await loginPage.login(credentials.username, credentials.password);
  }
  try {
    await dashboardPage.waitForLoaded();
  } catch (e) {
    // 登录后主界面未出现：输出页面侧诊断（URL、错误提示）帮助定位
    const diag = await driver
      .eval(`JSON.stringify({
        url: location.pathname,
        loginVisible: !!document.querySelector('#submitBtn'),
        errorMsg: (function () { const el = document.querySelector('#errorMsg'); return el ? el.textContent.trim() : null; })(),
      })`)
      .catch((e2) => '诊断失败: ' + e2.message);
    throw new Error(`${e.message}；页面诊断：${diag}`);
  }
}

/**
 * 轮询等待 UI 创建的待办真实落库（点击 → 网络写入有延迟，不能点完立刻查）。
 * 失败前输出页面侧诊断（输入框值、列表内容、toast）与截图。
 */
async function waitForTodoCreated(text, timeout = 20000) {
  const deadline = Date.now() + timeout;
  let rows = [];
  while (Date.now() < deadline) {
    rows = await findTodosByText(client, text);
    if (rows.length >= 1) return rows;
    await new Promise((r) => setTimeout(r, 500));
  }
  try {
    // ⚠️ eval 表达式必须 ES2019 语法（Chromium 62 解析不了 ?. / ??）
    const diag = await driver.eval(`JSON.stringify({
      inputValue: (function () { const el = document.querySelector('#todoInput'); return el ? el.value : null; })(),
      inputVisible: (function () { const el = document.querySelector('#todoInput'); if (!el) return false; const r = el.getBoundingClientRect(); return r.width > 0 || r.height > 0; })(),
      listTexts: Array.prototype.slice.call(document.querySelectorAll('#todoList .todo')).map(function (li) { return li.textContent.trim().slice(0, 30); }).slice(0, 5),
      toast: (function () { const el = document.querySelector('.toast'); return el ? el.textContent.trim() : null; })(),
    })`);
    console.warn(`[诊断-创建待办] ${diag}`);
    await driver.screenshot('/tmp/failed-create.png');
    console.warn('[诊断-创建待办] 截图：/tmp/failed-create.png');
  } catch (e) {
    console.warn(`[诊断-创建待办] 诊断本身失败：${e.message}`);
  }
  return rows;
}

before(async () => {
  client = createTestClient();
  credentials = getTestCredentials();
  userId = await retryAll(() => getTestUserId(client, credentials.username));

  // 归零 App 数据 + 冷启动 + CDP 连接 WebView（fastReset 等价，保证从登录页起步）
  stopApp();
  resetAndLaunchApp();
  driver = new CdpDriver();
  await driver.connect();
});

after(async function () {
  this.timeout(60000);
  await retryAll(() => cleanupE2EData(client), 3);
  driver?.close();
});

describe('APP 待办管理', () => {
  beforeEach(async () => {
    loginPage = new LoginPage(driver);
    dashboardPage = new DashboardPage(driver);
  });

  afterEach(async () => {
    await retryAll(() => cleanupE2EData(client), 3);
  });

  it('列表显示已存在的待办（service_role 造数 → UI 可见）', async () => {
    const seeded = await seedWithRetry('查看列表-目标待办');

    await ensureLoggedIn();

    assert.ok(await dashboardPage.hasTodoById(seeded.id), `列表中未出现 li#todo-${seeded.id}`);
    // UI 文案必须包含库里的 text（UI↔库一致）
    const uiText = await dashboardPage.getTodoTextById(seeded.id);
    assert.ok(
      uiText.includes(seeded.text),
      `UI 文案不含 DB text：UI="${uiText.slice(0, 80)}" DB="${seeded.text}"`
    );
  });

  it('创建新待办：出现在列表中，且已写入测试库', async () => {
    await ensureLoggedIn();

    const text = `${E2E_PREFIX}新建待办-${Date.now()}`;
    await dashboardPage.openAddPanel();
    await dashboardPage.addTodo(text);

    // 落库验证：不只看 UI，测试库里必须真的有这条且未完成
    const rows = await waitForTodoCreated(text);
    assert.equal(rows.length, 1, `测试库中应有 1 条「${text}」，实际 ${rows.length} 条`);
    assert.equal(rows[0].completed, false, '新建待办应为未完成状态');

    // 用库里返回的 uuid 反向钉 UI：卡片 li 的 DOM id 就是 todo-{uuid}
    assert.ok(await dashboardPage.hasTodoById(rows[0].id), `列表中未出现 li#todo-${rows[0].id}`);
    const uiText = await dashboardPage.getTodoTextById(rows[0].id);
    assert.ok(uiText.includes(text), `UI 文案不含刚创建的 text："${uiText.slice(0, 80)}"`);
  });

  it('点击复选框标记完成；取消完成走长按菜单（写库验证）', async () => {
    const seeded = await seedWithRetry('标记完成-目标待办');

    await ensureLoggedIn();

    // ① 点复选框 → 完成（先等库翻转，再确认 UI 状态）
    await dashboardPage.toggleTodoById(seeded.id);
    await waitForTodoCompleted(client, seeded.text, true);
    assert.ok(
      await dashboardPage.isTodoMarkedDone(seeded.id),
      `库已翻转但 UI 的 aria-checked 未变为 true（li#todo-${seeded.id}）`
    );

    // ② 撤销完成 → 走长按菜单里的「撤销完成」
    //
    // 为什么不走「撤销」Toast（2026-09-17 定论，仍然成立）：完成款撤销 Toast
    // 只在屏上停留约 2.5 秒，点击延迟抖动可能错过；长按菜单没有时间窗口。
    // Toast 路径由 web E2E 覆盖（H1/H3）。
    await dashboardPage.uncompleteByMenu(seeded.id);
    await waitForTodoCompleted(client, seeded.text, false);
    assert.ok(
      !(await dashboardPage.isTodoMarkedDone(seeded.id)),
      '撤销完成后 UI 的 aria-checked 仍为 true'
    );
    assert.ok(await dashboardPage.hasTodoById(seeded.id), '撤销完成后卡片应仍在列表中');
  });
});
