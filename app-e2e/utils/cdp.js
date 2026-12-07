/**
 * CDP 直连驱动（2026-12-03 Smartisan DE106 路线）
 *
 * 为什么不用 chromedriver：该机 WebView 实为定制 Chromium 62（DevTools 自报
 * Chrome/62.0.3202.84）。能覆盖 62 的 chromedriver 只有 ≤2.35，而 2.35 只说
 * 老 OSS 协议——Appium 3 的 appium-chromedriver 是 W3C-only，解析它的 /status
 * 直接报 "response to /status API is not valid"。两者区间不相交，chromedriver
 * 路线被证据否定（wdio 同为 W3C-only，同理不可用）。
 *
 * 为什么不用 UiAutomation 树：vivo V2243A 实测设备端 instrumentation 对树查询
 * 间歇性失联（健康会话首查也挂 120s）；本机（Smartisan）UIA2 虽健康，但既然
 * 三条用例全是纯 WebView 交互，CDP 直连最稳。
 *
 * 通道：adb forward → DevTools HTTP（/json 列 target）→ WebSocket（CDP 协议）。
 * 交互用 Input.dispatchTouchEvent 注入**真实触摸管线**事件（tap/long-press），
 * 文本用 Input.insertText；断言用 Runtime.evaluate 读 DOM（returnByValue）。
 * 页面导航（login.html → index.html）若导致 WS 断开，send() 自动重连同 target。
 */
import { execFileSync } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import WebSocket from 'ws';

const DEVICE = process.env.DEVICE_SERIAL || 'aa65888e';
export const APP_PACKAGE = 'com.love.todo';
const APP_ACTIVITY = '.MainActivity';
const FORWARD_PORT = 19222; // adb forward 本地端口（DevTools HTTP）

function adb(...args) {
  return execFileSync('adb', ['-s', DEVICE, ...args], { encoding: 'utf8', timeout: 30000 });
}
function adbShell(cmd, timeout = 30000) {
  return execFileSync('adb', ['-s', DEVICE, 'shell', cmd], { encoding: 'utf8', timeout });
}

/**
 * 归零 App 数据（等价 fastReset）并冷启动。pm clear 后无登录态，从登录页起步。
 */
export function resetAndLaunchApp() {
  adbShell(`pm clear ${APP_PACKAGE}`);
  // 通知权限预先授予。
  // 为什么需要（2026-12-07 实测）：Android 13+ 在 pm clear 后首次启动会弹系统权限对话框
  // 「Allow 有爱 to send you notifications?」，它盖在 WebView 之上 —— CDP 的
  // elementFromPoint 命中不到 #username，tap 报「无有效命中点」，整轮用例白跑。
  // 这不是产品问题，是测试环境该由测试自己安排好的前置条件（同 login() 里预置
  // __e2e_force_rarity / __e2e_fx_off 的做法）。
  // 低版本（API < 33）没有该运行时权限，pm grant 会以 "Unknown permission" 失败 —— 忽略。
  try {
    adbShell(`pm grant ${APP_PACKAGE} android.permission.POST_NOTIFICATIONS`);
  } catch { /* 老系统无此权限，忽略 */ }
  adbShell(`am start -n ${APP_PACKAGE}/${APP_ACTIVITY}`);
}

export function stopApp() {
  try { adbShell(`am force-stop ${APP_PACKAGE}`); } catch { /* 已停也无所谓 */ }
}

async function listPageTargets(port) {
  const res = await fetch(`http://127.0.0.1:${port}/json`);
  const targets = await res.json();
  return targets.filter((t) => t.type === 'page');
}

/**
 * 找到被测 App 的 DevTools socket 并建立端口转发。
 * 设备上可能有多个 webview（其他 App 的），用 /json/version 的 Android-Package 区分。
 */
async function findAndForwardDevtools() {
  const deadline = Date.now() + 60000;
  const lastErrors = [];
  while (Date.now() < deadline) {
    let sockets = [];
    try {
      const out = adbShell('cat /proc/net/unix');
      sockets = [...new Set([...out.matchAll(/@?(webview_devtools_remote_\d+)/g)].map((m) => m[1]))];
    } catch (e) { lastErrors.push(e.message); }
    for (const s of sockets) {
      try {
        execFileSync('adb', ['-s', DEVICE, 'forward', `tcp:${FORWARD_PORT}`, `localabstract:${s}`]);
        const res = await fetch(`http://127.0.0.1:${FORWARD_PORT}/json/version`);
        const info = await res.json();
        if (info['Android-Package'] === APP_PACKAGE) return s;
      } catch (e) {
        lastErrors.push(`${s}: ${e.message}`);
      }
    }
    await sleep(1500);
  }
  throw new Error(
    `60s 内未找到 ${APP_PACKAGE} 的 DevTools socket（测试包需含 webContentsDebuggingEnabled=true）` +
      (lastErrors.length ? `；最后一次错误：${lastErrors[lastErrors.length - 1]}` : '')
  );
}

export class CdpDriver {
  constructor() {
    this.ws = null;
    this.msgId = 0;
    this.pending = new Map(); // id -> {resolve, reject}
    this.socket = null;
  }

  /**
   * 连接 page target（App 已由调用方启动）。导航导致的 WS 断开由 _attach 自动重连。
   */
  async connect() {
    this.socket = await findAndForwardDevtools();
    console.log(`[cdp] DevTools socket: ${this.socket} → 127.0.0.1:${FORWARD_PORT}`);
    await this._attach();
  }

  async _attach() {
    const pages = await listPageTargets(FORWARD_PORT);
    // 优先当前页（localhost / login / index 都算）
    const page = pages.find((t) => (t.url || '').startsWith('https://localhost')) || pages[0];
    if (!page) throw new Error('DevTools 里没有可用的 page target');
    const url = page.webSocketDebuggerUrl;
    if (!url) throw new Error(`page target 没有 webSocketDebuggerUrl: ${JSON.stringify(page)}`);

    await new Promise((resolve, reject) => {
      this.ws = new WebSocket(url, { perMessageDeflate: false });
      this.ws.once('open', resolve);
      this.ws.once('error', reject);
    });
    this.ws.on('message', (raw) => {
      const m = JSON.parse(raw.toString());
      if (m.id && this.pending.has(m.id)) {
        const { resolve, reject } = this.pending.get(m.id);
        this.pending.delete(m.id);
        if (m.error) reject(new Error(`CDP ${m.error.message} (${m.id})`));
        else resolve(m.result);
      }
      // 事件（console/exception）不订阅——断言全部走显式 evaluate，避免事件流噪音
    });
    this.ws.on('close', () => { this.ws = null; });
    // 老 WebView 上 Page.captureScreenshot 需要先 enable（Chrome 62 实测不 enable 会超时）
    try { await this.send('Page.enable'); } catch { /* ignore */ }
  }

  async _ensureConnected() {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) return;
    await this._attach();
  }

  async send(method, params = {}) {
    await this._ensureConnected();
    const id = ++this.msgId;
    const p = new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      setTimeout(() => {
        if (this.pending.has(id)) {
          this.pending.delete(id);
          reject(new Error(`CDP 命令超时: ${method}`));
        }
      }, 20000).unref?.();
    });
    this.ws.send(JSON.stringify({ id, method, params }));
    return p;
  }

  /**
   * 在页面里求值并返回值。表达式抛错时抛出（带页面侧错误信息）。
   *
   * 调用约定（CodeQL 的 code-construction 提示在此豁免）：expression 只由本驱动和
   * pages/ 构造，插值一律走 JSON.stringify；入参要么是字面量常量，要么是库里的 uuid
   * （`li#todo-${uuid}`）。不接受外部/用户输入，也不拼接未经转义的字符串。
   */
  async eval(expression) {
    const r = await this.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: false });
    if (r.exceptionDetails) {
      const d = r.exceptionDetails;
      throw new Error(`页面求值异常: ${d.exception?.description || d.text} @ ${d.url || ''}:${d.lineNumber}`);
    }
    return r.result?.value;
  }

  /**
   * 轮询求值直到真值或超时；返回最后一个值（假值也返回，让断言给出真实状态）。
   */
  async evalPoll(expression, timeout = 15000, interval = 500) {
    const deadline = Date.now() + timeout;
    let last;
    while (Date.now() < deadline) {
      try {
        last = await this.eval(expression);
        if (last) return last;
      } catch (e) {
        last = `eval 失败: ${e.message}`; // 导航过渡期 evaluate 可能瞬时抛错，继续轮询
      }
      await sleep(interval);
    }
    return last;
  }

  /**
   * 在页面里执行一个函数，**参数走 CDP arguments 传值，不做字符串拼接**。
   *
   * 为什么不用 `eval(\`...querySelector(${JSON.stringify(sel)})...\`)`（原来的写法）：
   *   `JSON.stringify` 不是合格的 JS 字面量清洗器 —— 它不转义 U+2028 / U+2029，
   *   而这两个字符在 ES2019 之前是 JS 源码里的非法行终止符。CodeQL 的
   *   `js/bad-code-sanitization` 正是针对「拿 JSON.stringify 当 sanitizer」告警
   *   （2026-12-07 的 alert #10，位置就是 waitFor 那行拼接）。
   *   参数化之后页面侧拿到的是真正的字符串**值**，不存在闭合引号/注入语句的可能，
   *   也不用再讨论「清洗够不够」——sink 里根本没有拼接。
   *
   * 兼容性：`Runtime.callFunctionOn` 是 CDP 最早一批域方法，Chromium 62 支持。
   * 页面侧函数体仍需 ES2019 以下语法（该机的 V8 解析不了 `?.` / `??`）。
   *
   * @param {string} functionDeclaration 形如 `function (sel) { ... }`
   * @param {Array} args 依次传给函数的参数（走 RemoteObject 的 value）
   */
  async callOnPage(functionDeclaration, args = []) {
    // ⚠️ 句柄**不能缓存**（2026-12-07 实测踩过）：页面导航后旧执行上下文可能还活着，
    //    拿旧 objectId 调 callFunctionOn 不会报错，而是在**旧页面的 document** 上求值 ——
    //    _hitPoint 因此返回旧坐标，touch 打在空气里（表现是登录后主界面一直不出现、
    //    点复选框 completed 不变，而错误信息完全不指向这里）。
    //    每次重新 evaluate('globalThis') 才能保证落在当前默认上下文，多两次 WS 往返是必要成本。
    const root = await this.send('Runtime.evaluate', { expression: 'globalThis' });
    const objectId = root.result && root.result.objectId;
    if (!objectId) throw new Error('Runtime.evaluate 未返回 globalThis 句柄');
    try {
      const r = await this.send('Runtime.callFunctionOn', {
        objectId,
        functionDeclaration,
        arguments: args.map((v) => ({ value: v })),
        returnByValue: true,
        awaitPromise: false,
      });
      if (r.exceptionDetails) {
        // 页面内异常是**业务结果**（例如选择器不存在），原样抛出，不做重试
        const d = r.exceptionDetails;
        throw new Error(
          `页面调用异常: ${(d.exception && d.exception.description) || d.text} @ ${d.url || ''}:${d.lineNumber}`
        );
      }
      return r.result ? r.result.value : undefined;
    } finally {
      try { await this.send('Runtime.releaseObject', { objectId }); } catch { /* 页面已导航时忽略 */ }
    }
  }

  /**
   * 轮询页面侧的判断函数，直到返回真值或超时；返回最后一个值（假值也返回，让断言看到真实状态）。
   *
   * 与 `evalPoll(expression)` 的区别：函数体和参数分开传，选择器不用拼进源码。
   * 页面对象里凡是「等某个元素/状态出现」的地方都该用这个（见 LoginPage.getErrorMessage、
   * DashboardPage.waitForLoaded），别再退回去拼字符串。
   */
  async pollOnPage(functionDeclaration, args = [], timeout = 15000, interval = 500) {
    const deadline = Date.now() + timeout;
    let last;
    while (Date.now() < deadline) {
      try {
        last = await this.callOnPage(functionDeclaration, args);
        if (last) return last;
      } catch (e) {
        // 导航过渡期上下文会瞬时失效，继续轮询（与 evalPoll 同语义）
        last = `eval 失败: ${e.message}`;
      }
      await sleep(interval);
    }
    return last;
  }

  /**
   * 元素的「可点击命中点」：中心坐标 + elementFromPoint 命中验证。
   * 返回 null 表示：不在 DOM / 零尺寸 / 中心点落在视口外或压在别的元素上。
   * tap / longPress 共用（两处原来各抄一份相同的表达式）。
   */
  async _hitPoint(selector) {
    return this.callOnPage(`function (sel) {
      var el = document.querySelector(sel);
      if (!el) return null;
      var r = el.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) return null;
      var x = Math.round(r.x + r.width / 2), y = Math.round(r.y + r.height / 2);
      var hit = document.elementFromPoint(x, y);
      if (!hit) return null;
      if (!(hit === el || el.contains(hit) || hit.contains(el))) return null;
      return { x: x, y: y };
    }`, [selector]);
  }

  /** 元素中心坐标（CSS px，与 Input 域坐标一致）；元素不在 DOM 或零尺寸返回 null */
  async _centerOf(selector) {
    return this.callOnPage(`function (sel) {
      var el = document.querySelector(sel);
      if (!el) return null;
      var r = el.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) return null;
      return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) };
    }`, [selector]);
  }

  async waitFor(selector, timeout = 15000) {
    const deadline = Date.now() + timeout;
    while (Date.now() < deadline) {
      try {
        const r = await this._centerOf(selector);
        if (r) return r;
      } catch (e) {
        // 导航过渡期页面上下文会瞬时失效，继续轮询即可（与 evalPoll 同语义）
      }
      await sleep(500);
    }
    throw new Error(`元素 ${selector} 在 ${timeout}ms 内不可见（不在 DOM 或零尺寸）`);
  }

  async exists(selector, timeout = 15000) {
    try {
      await this.waitFor(selector, timeout);
      return true;
    } catch {
      return false;
    }
  }

  /**
   * 真实触摸 tap（带命中验证 + 重试）。
   *
   * 为什么必须命中验证：本机 WebView 的视口高度随 IME 开关在 864/552 间跳，
   * 底部锚定元素的 rect 会跟着跳（实测 #addBtn 在 881↔503 之间摆），按下瞬间
   * 若坐标刚好在视口外，触摸会被静默丢弃（elementFromPoint 返回 null，
   * click 计数为 0）。所以每次尝试都先 elementFromPoint 确认命中目标或其后代，
   * 未命中就重算坐标重试——几何抖动期间总有一轮落在正确位置。
   */
  async tap(selector, timeout = 15000) {
    const deadline = Date.now() + timeout;
    let pt = null;
    while (Date.now() < deadline) {
      pt = await this._hitPoint(selector);
      if (pt) break;
      await sleep(400);
    }
    if (!pt) {
      throw new Error(`元素 ${selector} ${timeout}ms 内无有效命中点（不在 DOM / 零尺寸 / 视口外）`);
    }
    await this.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: pt.x, y: pt.y }] });
    await sleep(80);
    await this.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  }

  /**
   * 真实长按：touchStart 按住 ms → touchMove 偏移 → touchEnd。
   * ⚠️ 抬起前的偏移是关键（2026-12-04 vivo 定案）：菜单 350ms 弹出时手指还在
   * 屏上，touchEnd 会被 WebView 合成一次 tap-click，点在手指下方的菜单元素上
   * （实测 vivo 上正好点中「删除」→ 菜单被关 + 卡片被删）。touchMove 超出点击
   * slop 后浏览器不再合成 click，而 app 的 cancelPress 只清视觉类，菜单保留。
   * 命中验证同 tap。
   */
  async longPress(selector, ms = 600, timeout = 15000) {
    const deadline = Date.now() + timeout;
    let pt = null;
    while (Date.now() < deadline) {
      pt = await this._hitPoint(selector);
      if (pt) break;
      await sleep(400);
    }
    if (!pt) {
      throw new Error(`元素 ${selector} ${timeout}ms 内无有效命中点（不在 DOM / 零尺寸 / 视口外）`);
    }
    await this.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: pt.x, y: pt.y }] });
    await sleep(ms);
    // 抬起前偏移，取消 touchEnd 的 click 合成（菜单已被 350ms 计时器打开，不受影响）
    const dodge = { x: pt.x + 40, y: Math.max(pt.y - 30, 10) };
    await this.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x: dodge.x, y: dodge.y }],
    });
    await sleep(120);
    await this.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  }

  /**
   * 点击输入框聚焦后逐字键入，并校验 value 确实落上。
   * ⚠️ 不能用 Input.insertText——那是 Chrome 71+ 的域方法，Chromium 62 会报
   * "CDP 'Input.insertText' wasn't found"。
   * 校验兜底：逐字 keyevent 偶发不落（焦点/时序），此时用 native setter 直接
   * 写 value + 派发 input 事件（与用户输入等效，表单读的是 value 本身）。
   */
  async type(selector, text, timeout = 15000) {
    await this.tap(selector, timeout);
    await sleep(300);
    for (const ch of text) {
      await this.send('Input.dispatchKeyEvent', { type: 'char', text: ch, unmodifiedText: ch });
    }
    await sleep(200);

    // ⚠️ 页面侧表达式必须 ES2019 以下语法（Chromium 62 的 V8 解析不了 ?. / ??）
    const readValue = `function (sel) {
      var el = document.querySelector(sel);
      return el ? el.value : null;
    }`;
    const value = await this.callOnPage(readValue, [selector]);
    if (value !== text) {
      console.warn(`[cdp] keyevent 打字未落（value=${JSON.stringify(value)}），回退 value setter`);
      await this.callOnPage(`function (sel, val) {
        var el = document.querySelector(sel);
        var setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
        setter.call(el, val);
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
      }`, [selector, text]);
      const after = await this.callOnPage(readValue, [selector]);
      if (after !== text) throw new Error(`输入失败：value=${JSON.stringify(after)} 期望=${JSON.stringify(text)}`);
    }
  }

  /** 截图存档（base64 PNG） */
  async screenshot(filePath) {
    const { writeFileSync } = await import('node:fs');
    const r = await this.send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(filePath, Buffer.from(r.data, 'base64'));
    return filePath;
  }

  close() {
    try { this.ws?.close(); } catch { /* ignore */ }
    try { adb('forward', '--remove', `tcp:${FORWARD_PORT}`); } catch { /* ignore */ }
  }
}
