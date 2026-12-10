/**
 * 设备层辅助：处理 Android 系统弹窗与软键盘
 *
 * CI 背景（阶段 3.6 血泪教训）：2 核 runner + swiftshader 软件渲染下，
 * `browser.reloadSession()` 会让 App 短暂切到后台，桌面启动器扛不住直接 ANR，
 * 系统弹出「Pixel Launcher isn't responding」对话框。该弹窗会盖住 App 并劫持
 * UiAutomator2 的无障碍树，使后续所有元素查找失败——表现为「第一个用例通过、
 * 其余全挂」，极易被误判成元素定位或时序问题。
 *
 * 主防线在 ci-run.sh：`settings put global hide_error_dialogs 1` 让系统不再弹窗。
 * 本文件是兜底：万一弹窗仍出现，自动点掉它，避免整轮用例连锁失败。
 *
 * 另一类同源陷阱（2026-09-14 截图定位）：**软键盘遮挡**。
 * 手机上输入完密码，软键盘会盖住页面下半部分。此时「登录」按钮（以及主界面
 * 右下角的 FAB）在 DOM 里存在、能被定位，但被遮挡后 UiAutomator2 判定为
 * `displayed=false`，waitForDisplayed 必然超时——日志只会说「元素找不到」，
 * 看截图才发现按钮好好地躺在键盘底下。点击下半屏元素前必须先收键盘。
 */

// 「Wait / 等待」按钮在 ANR 弹窗上始终存在，且点击后不影响被测 App 状态；
// 「Close app / 关闭应用」会杀掉后台进程，故优先尝试 Wait。
const DISMISS_BUTTON_TEXTS = ['Wait', '等待'];

/**
 * 用 findElements（POST /elements，复数）轮询查找元素，直到命中或超时。
 *
 * 2026-12-03 真机（vivo V2243A / Android 16 / UIA2 8.6.0 / WebView 138）定位：
 * 单数 findElement（POST /element）在该设备上会**永久阻塞**——页面过渡期、
 * 列表重渲染期间均如此（wdio 报 Request timed out，3 分钟无响应），
 * 连会话 DELETE 都会被它拖住 258s；而复数 findElements 全程 30-80ms 返回。
 * 点击探针实验佐证：全程只用 /elements 轮询时，登录点击 47ms、复选框点击 82ms
 * 返回且真实写库（completed 10s 内翻转）——点击本身没有问题，挂的是单数查找。
 *
 * ⇒ 真机上唯一可靠的查找方式。返回第一个命中的 Element 句柄，未命中返回 null。
 */
export async function findByPoll(driver, xpath, { timeout = 15000, interval = 800 } = {}) {
  const deadline = Date.now() + timeout;
  const errors = [];
  while (Date.now() < deadline) {
    try {
      const els = await driver.$$(xpath);
      if (els.length > 0) return els[0];
    } catch (e) {
      // WebView 导航/重渲染期间查找可能瞬时抛错（如 "no such window"），继续轮询
      errors.push(e && e.message);
    }
    await driver.pause(interval);
  }
  if (errors.length) {
    console.warn(`[findByPoll] ${timeout}ms 内未命中，期间捕获 ${errors.length} 次查找异常，最后一次：${errors[errors.length - 1]}`);
  }
  return null;
}

/**
 * findByPoll 的存在性判断便捷封装
 */
export async function existsByPoll(driver, selector, timeout = 15000) {
  return (await findByPoll(driver, selector, { timeout })) !== null;
}

/**
 * 切换到被测 App 的 WEBVIEW context（chromedriver / CDP 直连 DOM）。
 * 已在 WEBVIEW 时幂等返回。
 *
 * 2026-12-03 路线切换依据（vivo V2243A / Android 16 / UIA2 8.6.0 / WebView 138）：
 * 点击探针实验证明 UIA2 点击本身有效（82ms 返回、库 10s 翻转），但设备端
 * instrumentation 对树查询**间歇性失联**——健康会话里第一次 findElements 也可能
 * 120s 无响应（Appium 日志：代理到 8200 端口后石沉大海；进程未冻结、白名单齐全）。
 * 混合 App 的标准解法是 DOM 操作走 chromedriver，绕开 UiAutomation 管线；
 * 前提：capacitor.config.json android.webContentsDebuggingEnabled=true（测试包）。
 */
export async function switchToWebView(driver, timeout = 60000) {
  const current = await driver.getContext().catch(() => null);
  if (current && String(current).startsWith('WEBVIEW')) return current;

  const deadline = Date.now() + timeout;
  const errors = [];
  while (Date.now() < deadline) {
    try {
      const contexts = await driver.getContexts();
      const webview = contexts
        .map((c) => String(c))
        .find((c) => c.startsWith('WEBVIEW') && c.includes('com.love.todo'))
        || contexts.map((c) => String(c)).find((c) => c.startsWith('WEBVIEW'));
      if (webview) {
        await driver.switchContext(webview);
        console.log(`[device] 已切换 context → ${webview}`);
        return webview;
      }
    } catch (e) {
      errors.push(e && e.message);
    }
    await driver.pause(1500);
  }
  throw new Error(
    `未找到 WEBVIEW context（${timeout}ms）——检查测试包是否含 webContentsDebuggingEnabled=true；` +
      (errors.length ? `最后一次错误：${errors[errors.length - 1]}` : '期间未捕获异常')
  );
}

/**
 * 若存在系统 ANR/无响应弹窗，点掉它。
 * @returns {Promise<boolean>} 是否处理了弹窗
 */
export async function dismissAnrDialogIfPresent(driver) {
  for (const text of DISMISS_BUTTON_TEXTS) {
    let btn;
    try {
      btn = await driver.$(`android=new UiSelector().text("${text}")`);
      if (!(await btn.isExisting())) continue;
    } catch {
      continue;
    }
    console.log(`[device] 检测到系统无响应弹窗，点击「${text}」关闭`);
    await btn.click().catch(() => {});
    await driver.pause(500);
    return true;
  }
  return false;
}

/**
 * 收起软键盘（仅在键盘展开时按 BACK）。
 *
 * 为什么用 BACK 而不是 hideKeyboard()：WebView 上 hideKeyboard() 会抛错并让
 * a11y 树卡在过渡态（项目实测结论，见 DashboardPage 注释）。而键盘展开时，
 * Android 会把 BACK 交给输入法消费，不会传到 WebView 触发返回。
 * isKeyboardShown() 守卫是必须的——键盘没展开时按 BACK 会让 WebView 后退。
 *
 * @returns {Promise<boolean>} 是否执行了收起动作
 */
export async function dismissKeyboard(driver) {
  const shown = await driver.isKeyboardShown().catch(() => false);
  if (!shown) return false;

  // 2026-12-03 真机（vivo V2243A / Android 16）改法：
  // 优先用 UIA2 原生的 mobile: hideKeyboard（走 InputMethodManager），
  // 不再用 pressKey(4)。BACK 是系统级返回键，键盘没真正展开时会被 WebView
  // 消费掉变成页面后退，之后无障碍树进入过渡态、后续元素查询全部超时
  // （真机日志：pressKey(4) 之后的第一个 findElement 直接挂死，
  //   而它之前的 username / password 查询都是几十毫秒返回）。
  // 保留 BACK 只作为 UIA2 命令不可用时的兜底。
  let ok = false;
  try {
    await driver.executeScript('mobile: hideKeyboard', {});
    ok = true;
  } catch {
    await driver.pressKeyCode(4).catch(() => {});
  }
  await driver.pause(ok ? 500 : 800); // 等键盘收起动画结束、布局回弹，避免句柄位置过期
  return true;
}
