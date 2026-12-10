/**
 * Page Object：APP 登录页（CDP 直连 WebView DOM，见 utils/cdp.js 路线说明）
 *
 * 历史教训仍然有效：输入必须落 DOM value（insertText 直接插入文本节点，
 * 等价逐字键入；老路线 setValue 不回写 DOM 的坑在这里不存在）。
 */
export class LoginPage {
  constructor(driver) {
    this.driver = driver;
    this.usernameInput = '#username';
    this.passwordInput = '#password';
    this.submitButton = '#submitBtn';
    this.errorMsg = '#errorMsg';
  }

  /** 登录页加载完成 = 表单最后渲染的 submitBtn 可见 */
  async waitForLoaded(timeout = 60000) {
    await this.driver.waitFor(this.submitButton, timeout);
  }

  async login(username, password) {
    await this.driver.type(this.usernameInput, username);
    await this.driver.type(this.passwordInput, password);
    // 收 IME：vivo 上聚焦输入框会弹真实键盘、视口收缩，提交按钮会被挤出命中区
    // （elementFromPoint 返回 null）。blur 焦点让视口恢复后再点。
    await this.driver.eval(
      'document.activeElement && document.activeElement.blur && document.activeElement.blur(); null'
    );
    await new Promise((r) => setTimeout(r, 500));
    await this.driver.tap(this.submitButton, 20000);
  }

  /** 登录失败提示文本（未显示返回 null） */
  async getErrorMessage(timeout = 20000) {
    // 选择器走参数传递（driver.pollOnPage），不拼进页面源码 ——
    // 原来用 `${JSON.stringify(this.errorMsg)}` 拼进 evalPoll，属于
    // CodeQL js/bad-code-sanitization 的模式（JSON.stringify 不是合格的 JS 字面量清洗器）。
    const shown = await this.driver.pollOnPage(`function (sel) {
      var el = document.querySelector(sel);
      if (!el) return null;
      if (getComputedStyle(el).display === 'none') return null;
      var t = el.textContent.trim();
      return t || null;
    }`, [this.errorMsg], timeout);
    return typeof shown === 'string' ? shown : null;
  }
}
