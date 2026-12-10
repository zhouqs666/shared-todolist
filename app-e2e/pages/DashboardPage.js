/**
 * Page Object：APP 主界面（待办列表）（CDP 直连 WebView DOM，见 utils/cdp.js）
 *
 * 定位基于 app.js 的 DOM 钩子：
 *   - 待办卡片：li#todo-{uuid}（app.js renderItem 落 id）
 *   - 复选框：li#todo-{uuid} button[role="checkbox"]，aria-checked 反映完成态
 *   - 长按菜单「撤销完成」：button[aria-label="撤销完成"]（action-sheet.js）
 * 以 DB 拿到的 uuid 定位 UI 元素 = UI↔库一致性由定位器本身钉住。
 *
 * 交互全部走真实触摸管线（Input.dispatchTouchEvent）：tap 合成 click，
 * longPress 按住 >350ms 触发卡片长按计时器（app.js startPress）。
 */
const itemSel = (id) => `li#todo-${id}`;
const checkSel = (id) => `li#todo-${id} button[role="checkbox"]`;
const UNCOMPLETE_BTN = 'button[aria-label="撤销完成"]';

export class DashboardPage {
  constructor(driver) {
    this.driver = driver;
    this.todoList = '#todoList';
    this.fabBtn = '#fabBtn';
    this.todoInput = '#todoInput';
    this.addBtn = '#addBtn';
  }

  /** 主界面加载完成：FAB（静态）或列表容器任一可见 */
  async waitForLoaded(timeout = 60000) {
    // 两个选择器都走参数传递（driver.pollOnPage），不拼进页面源码
    const found = await this.driver.pollOnPage(`function (a, b) {
      var el = document.querySelector(a) || document.querySelector(b);
      if (!el) return null;
      var r = el.getBoundingClientRect();
      return (r.width === 0 && r.height === 0) ? null : true;
    }`, [this.fabBtn, this.todoList], timeout, 1000);
    if (!found) throw new Error(`主界面未在 ${timeout}ms 内出现（#fabBtn/#todoList 均不可见）`);
  }

  /**
   * 点击 FAB 打开添加面板
   *
   * ⚠️ 面板是否真的开着必须看 `.add-panel--show` 类（app.js 的显隐开关）：
   * 关闭态的 panel markup **常驻 DOM** 且 rect 有尺寸（实测 #todoInput 在视口外
   * y=880），"元素存在/有尺寸"判断不可靠——曾因此导致面板没开就把文本写进
   * 隐形输入框、点隐形 ✓ 按钮，用例全绿但库里 0 条。
   * 面板打开后 app.js 会自动聚焦输入框（IME 弹出、视口收缩），等几何稳定再返回。
   */
  async openAddPanel(timeout = 20000) {
    const isOpen = `(function () {
      const p = document.querySelector('.add-panel');
      return !!(p && p.classList.contains('add-panel--show'));
    })()`;

    if (await this.driver.eval(isOpen)) return;

    if (!(await this.driver.exists(this.fabBtn, 10000))) {
      throw new Error('#fabBtn 不可见（主界面未加载）');
    }
    // FAB click 计数：区分「触摸没产生 click」与「click 了但面板没开」
    await this.driver.callOnPage(`function (sel) {
      window.__fabClicks = 0;
      document.querySelector(sel).addEventListener('click', function () { window.__fabClicks++; });
      return null;
    }`, [this.fabBtn]);
    // tap → 验证面板已开 → 未开则重试。
    // 为什么要重试：主界面刚渲染完（数据刚回来）的一瞬间，app.js 的 FAB 监听器
    // 可能尚未挂载（登录后立刻 tap 会 click 落空，实测 click 计数=1 但面板未开），
    // 重试等价于真实用户的多点一下。
    const deadline = Date.now() + timeout;
    let taps = 0;
    while (Date.now() < deadline) {
      taps++;
      await this.driver.tap(this.fabBtn, 10000);
      // 面板打开 → 自动聚焦 → IME 弹出 → 视口重排，给布局一点稳定时间
      await new Promise((r) => setTimeout(r, 600));
      if (await this.driver.eval(isOpen)) return;
      await new Promise((r) => setTimeout(r, 800));
    }
    const clicks = await this.driver.eval('window.__fabClicks || 0');
    throw new Error(
      `添加面板未打开：${taps} 次 tap / FAB click ${clicks} 次 / ${timeout}ms 内未出现` +
        (clicks > 0 ? '（click 已触发但面板逻辑未开）' : '（click 未触发，触摸落在无效位置）')
    );
  }

  /**
   * 输入待办内容并提交
   *
   * 提交路径（2026-12-03 本机定案）：
   * 1. 优先真实触摸 #addBtn（tap 内置命中验证，几何抖动自动重试）；
   * 2. 观察提交信号 2.5s：addBtn.disabled / 面板关闭 / 输入框清空 任一出现即提交已开始；
   * 3. 若真实触摸的 click 计数为 0 且无提交信号 → JS click 兜底（走 app 真实
   *    addTodo 处理器，DB 写入仍是业务代码路径）。理由：无 IME 的 CDP 流程下，
   *    addBtn 可能稳定落在视口外（真实用户 IME 会抬升面板，永远不会遇到）。
   *    若 click 已触发（计数>0）但无提交信号 = 提交失败（多为设备网络），
   *    **不能**再 JS click 补刀——可能造成重复插入，直接失败。
   */
  async addTodo(text) {
    if (!(await this.driver.exists(this.todoInput, 10000))) {
      throw new Error('#todoInput 不可见（添加面板未打开）');
    }
    await this.driver.type(this.todoInput, text);

    // 挂 click 计数（区分"没触发"与"触发了但提交失败"）
    await this.driver.callOnPage(`function (sel) {
      window.__addBtnClicks = 0;
      document.querySelector(sel).addEventListener('click', function () { window.__addBtnClicks++; });
      return null;
    }`, [this.addBtn]);

    const submitSignal = async () => JSON.parse(await this.driver.eval(`(function () {
      const b = document.querySelector('#addBtn');
      const inp = document.querySelector('#todoInput');
      return JSON.stringify({
        clicks: window.__addBtnClicks || 0,
        disabled: b ? b.disabled : null,
        inputGone: !inp,
        value: inp ? inp.value : null,
      });
    })()`));

    let submitted = false;
    let clicks = 0;
    try {
      await this.driver.tap(this.addBtn, 8000);
    } catch (e) {
      console.warn(`[addTodo] 真实触摸未命中：${e.message}`);
    }
    for (let i = 0; i < 5; i++) {
      await new Promise((r) => setTimeout(r, 500));
      const st = await submitSignal();
      clicks = st.clicks;
      if (st.disabled === true || st.inputGone || st.value === '') { submitted = true; break; }
    }
    if (!submitted && clicks === 0) {
      console.warn('[addTodo] 真实触摸未触发 click，回退 JS click');
      await this.driver.callOnPage(`function (sel) {
        var el = document.querySelector(sel);
        if (!el) throw new Error('元素不存在: ' + sel);
        el.click();
        return null;
      }`, [this.addBtn]);
      for (let i = 0; i < 5; i++) {
        await new Promise((r) => setTimeout(r, 500));
        const st = await submitSignal();
        if (st.disabled === true || st.inputGone || st.value === '') { submitted = true; break; }
      }
    }
    if (!submitted) {
      throw new Error(
        clicks > 0
          ? 'addBtn click 已触发但提交未发生（疑似设备网络写库失败，输入框内容被保留）'
          : '添加提交未发生：真实触摸与 JS click 均未触发提交'
      );
    }
  }

  /** 列表中是否存在指定 id 的待办卡片（uuid 来自 DB） */
  async hasTodoById(id, timeout = 30000) {
    return this.driver.exists(itemSel(id), timeout);
  }

  /** 读取指定待办卡片的可见文本（供断言 UI 文案与 DB text 一致） */
  async getTodoTextById(id, timeout = 10000) {
    if (!(await this.driver.exists(itemSel(id), timeout))) {
      throw new Error(`未找到待办卡片 li#todo-${id}`);
    }
    return this.driver.eval(
      `document.querySelector(${JSON.stringify(itemSel(id))}).textContent.trim()`
    );
  }

  /** 点击指定待办的圆形复选框（切换完成/未完成）；调用方必须自行断言结果 */
  async toggleTodoById(id) {
    if (!(await this.driver.exists(checkSel(id), 10000))) {
      throw new Error(`未找到待办 ${id} 的复选框`);
    }
    await this.driver.tap(checkSel(id));
  }

  /** 该待办是否被标记为已完成（aria-checked 是 DOM 里的唯一事实源） */
  async isTodoMarkedDone(id, timeout = 5000) {
    return this.driver.evalPoll(
      `!!document.querySelector(${JSON.stringify(checkSel(id) + '[aria-checked="true"]')})`,
      timeout,
      300
    );
  }

  /** 长按卡片 → 长按菜单点「撤销完成」（无时间窗口的可靠入口） */
  async uncompleteByMenu(id, timeout = 10000) {
    if (!(await this.driver.exists(itemSel(id), timeout))) {
      throw new Error(`未找到待办卡片 li#todo-${id}`);
    }
    await this.driver.longPress(itemSel(id), 600);
    if (!(await this.driver.exists(UNCOMPLETE_BTN, timeout))) {
      throw new Error('长按菜单中未找到「撤销完成」按钮');
    }
    await this.driver.tap(UNCOMPLETE_BTN);
  }
}
