import path from 'path';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Set ANDROID_HOME for Appium UiAutomator2 driver
// CI (ubuntu): ANDROID_HOME 由 GitHub Actions runner 预设
// 本地 Mac: 手动 fallback 到 ~/Library/Android/sdk
if (!process.env.ANDROID_HOME) {
  process.env.ANDROID_HOME = path.join(process.env.HOME, 'Library/Android/sdk');
}

// 测试专用 APK：优先找 release（build-test-apk.mjs 产出），fallback 到 debug（CI 产出）。
// 绝不能换成正式包——正式包指向生产库，跑测试即触碰生产数据（铁律一）。
const releasePath = path.resolve(__dirname, '../android/app/build/outputs/apk/release/app-release.apk');
const debugPath = path.resolve(__dirname, '../android/app/build/outputs/apk/debug/app-debug.apk');
const apkPath = existsSync(releasePath) ? releasePath : debugPath;

// 诊断日志：帮 CI 排查 APK 路径问题
console.log('[wdio] release exists:', existsSync(releasePath));
console.log('[wdio] debug exists:', existsSync(debugPath));
console.log('[wdio] apkPath:', apkPath);

if (!existsSync(apkPath)) {
  throw new Error(`APK 不存在: ${apkPath}（本地用 build-test-apk.mjs 构建，CI 用 assembleDebug）`);
}

export const config = {
  runner: 'local',

  hostname: 'localhost',
  port: 4723,
  path: '/',

  // 只收 wdio 路线的用例。todo.spec.js 已于 2026-12-04 改为 CDP 直连（mocha 直跑，
  // 见 README「驱动器路线」）——它自己 adb pm clear + am start，混进 wdio 会话会打架。
  specs: ['./tests/login.spec.js'],

  maxInstances: 1,

  capabilities: [
    {
      platformName: 'Android',
      // 本地 Mac: Medium_Phone_API_36.1；CI: 由 emulator-runner 创建，通过环境变量注入
      'appium:deviceName': process.env.DEVICE_NAME || 'Medium_Phone_API_36.1',
      'appium:automationName': 'UiAutomator2',
      // 真机跑测用 USE_INSTALLED=1 跳过「每次会话重装 APK」：
      // vivo/小米等机型对 adb install 有系统级确认框，无人值守会 INSTALL_FAILED_ABORTED；
      // 跳过重装的前提是设备上已装同一份测试包（build-test-apk.mjs 的产物）。
      ...(process.env.USE_INSTALLED === '1' ? {} : { 'appium:app': apkPath }),
      'appium:appPackage': 'com.love.todo',
      'appium:appActivity': '.MainActivity',
      // noReset:false = 每次会话开始清应用数据（fastReset），
      // 保证每个用例都从未登录状态起步，登录/待办流程可确定性复现
      // KEEP_SESSION=1 时复用已有登录态（不 fastReset）。
      // 用途：真机（vivo V2243A / Android 16）实测发现，点「登录」触发 WebView 导航后，
      // 同一个 UiAutomator2 会话里的后续查询会永久阻塞（findElement/findElements 均如此，
      // 30s / 3min 都不返回）。换新会话则正常（实测 70ms 命中），所以业务用例必须
      // 「先登录一次 → 新会话跑」，不能每条用例都 reloadSession 重新登录。
      'appium:noReset': process.env.KEEP_SESSION === '1',
      // 清数据会回收运行时权限，这里自动重授，避免启动时 POST_NOTIFICATIONS 系统弹窗挡住用例
      'appium:autoGrantPermissions': true,
      'appium:newCommandTimeout': 180,
      // ⚠️ 必须关掉 UiAutomator2 的「等应用 idle」（2026-09-17 定位；默认上限正是 10000ms）
      // 本应用有**常驻无限动画**（顶栏心跳、骨架屏 shimmer、隐藏款卡片的镀膜旋转），
      // 页面永远不会进入 idle ⇒ 每个动作都要把 10 秒等满才返回。
      // 实测代价：任一次 elementClick 都耗时约 10 秒（同一次运行里多处可佐证），
      // 直接导致「点那条只活 2.5 秒的撤销 Toast」这类用例**永远点不到**它
      // —— 而它以前"能过"，只是因为那个按钮收起后仍可点（缺陷，已在 v2.7.75 修掉）。
      // ⚠️ Appium 2 里这几个值属于 **settings**（`appium:settings`），
      //    旧的顶层 capability 写法（`appium:waitForIdleTimeout`）实测**不生效**：
      //    加了之后 elementClick 依然耗时 10.5 秒。所以两者都写上，以 settings 为准。
      'appium:settings': {
        waitForIdleTimeout: 0,
        waitForSelectorTimeout: 0,
        actionAcknowledgmentTimeout: 0,
      },
      'appium:waitForIdleTimeout': 0,
      // 关掉系统窗口动画，进一步减少与"等待界面稳定"相关的抖动
      'appium:disableWindowAnimation': true,
      // 2026-12-03 路线切换：DOM 操作走 WEBVIEW context（chromedriver/CDP 直连），
      // 绕开该设备上间歇性失联的 UiAutomation 树（健康会话里 findElements 也会挂 120s）。
      // 前提：测试包 capacitor.config.json android.webContentsDebuggingEnabled=true。
      //
      // Smartisan DE106（Android 8.1）的 WebView 实为定制 Chromium 62，必须用旧版
      // chromedriver（2.35 支持 Chrome 62-64；2.36+ 最低要求 63 会被拒）。
      // 下载：https://chromedriver.storage.googleapis.com/2.35/chromedriver_mac64.zip
      'appium:chromedriverExecutable': process.env.CHROMEDRIVER_EXEC || '/tmp/chromedriver',
      'appium:uiautomator2ServerLaunchTimeout': 60000,
      'appium:adbExecTimeout': 60000,
      'appium:androidHome': process.env.ANDROID_HOME || path.join(process.env.HOME, 'Library/Android/sdk'),
    },
  ],

  logLevel: 'info',

  framework: 'mocha',

  reporters: [
    'spec',
    [
      'allure',
      {
        outputDir: 'allure-results',
        disableWebdriverStepsReporting: false,
        disableWebdriverScreenshotsReporting: false,
      },
    ],
  ],

  mochaOpts: {
    ui: 'bdd',
    // 用例含多次 App 冷启动 + 登录 + 网络写库，给足单用例超时
    timeout: 180000,
  },

  afterTest: async function (test, context, { error, passed }) {
    // 失败自动截图进 Allure（Allure reporter 自动收集）
    if (!passed) {
      await browser.takeScreenshot();
    }
  },

  // 【已删除】曾经在这里用 before 钩子再下发一次 updateSettings({waitForIdleTimeout:0,...})。
  // 2026-12-03 真机（vivo V2243A / Android 16 / WebView 138）复验：settings 确实下发成功
  // （日志可见 POST /appium/settings 返回 200），但 elementClick 依旧等满上限、
  // 登录跳转后的查询依旧阻塞 —— 说明瓶颈不在 idle 设置，而在 WebView 侧的树不可用。
  // 该钩子无任何实际收益，故移除；配置层面的等待参数维持在 capabilities 的 appium:settings 里。
};
