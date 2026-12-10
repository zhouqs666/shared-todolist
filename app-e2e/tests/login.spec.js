import { strict as assert } from 'node:assert';
import { CdpDriver, resetAndLaunchApp, stopApp } from '../utils/cdp.js';
import { LoginPage } from '../pages/LoginPage.js';
import { DashboardPage } from '../pages/DashboardPage.js';
import { getTestCredentials } from '../utils/test-data.js';

/**
 * 登录用例（CDP 直连架构）
 *
 * 2026-12-10 修复：本文件此前用 `new LoginPage(browser)` 传 wdio 的 WebDriver 对象，
 * 而 LoginPage / DashboardPage 的方法（waitFor / type / tap / eval）是 CdpDriver 的 ——
 * `browser.waitFor` 在 webdriverio 9 与 10 里都不存在，所以这两个用例**在迁移到 CDP
 * 架构后就已经跑不通**，只是 app-e2e 自 2026-09-17 从 CI 移除后没人跑过。
 * 现按 todo.spec.js 的写法统一为纯 CDP：App 生命周期用 adb（resetAndLaunchApp），
 * DOM 操作走 CdpDriver。
 */

let credentials;
let driver;
let loginPage;
let dashboardPage;

before(async () => {
  credentials = getTestCredentials();

  // 归零 App 数据 + 冷启动，保证从登录页起步（fastReset 等价）
  stopApp();
  resetAndLaunchApp();
  driver = new CdpDriver();
  await driver.connect();
});

after(async () => {
  driver?.close();
});

describe('APP 登录', () => {
  beforeEach(() => {
    loginPage = new LoginPage(driver);
    dashboardPage = new DashboardPage(driver);
  });

  it('正确账号密码登录成功，进入主界面', async () => {
    await loginPage.waitForLoaded();

    await loginPage.login(credentials.username, credentials.password);

    // 登录成功 → 跳转主界面，待办列表可见
    await dashboardPage.waitForLoaded();
    const listVisible = await driver.exists(dashboardPage.todoList, 15000);
    assert.ok(listVisible, '登录后待办列表应可见');
  });

  it('错误密码提示错误信息，停留在登录页', async () => {
    // 重新归零 + 冷启动回到未登录状态；WebView 重建后需要重连 CDP
    stopApp();
    resetAndLaunchApp();
    await driver.connect();
    await loginPage.waitForLoaded();

    await loginPage.login(credentials.username, 'wrong-password-123456');

    const errorMsg = await loginPage.getErrorMessage();
    assert.ok(errorMsg, '错误密码应显示错误信息');
    assert.ok(errorMsg.includes('错误'), `错误信息应包含「错误」，实际：${errorMsg}`);

    // 仍停留在登录页：登录按钮依旧可见
    const stillOnLogin = await driver.exists(loginPage.submitButton, 10000);
    assert.ok(stillOnLogin, '登录失败后应停留在登录页');
  });
});
