/**
 * 登录页交互（V2 / PWA + Supabase 版）
 * 改用 auth.login() 直连 Supabase Auth，无后端。
 */

import { auth } from './auth.js';
import { applyEnvBadges, isTestEnv } from './env-switch.js';

const SUBMIT_LABEL = '进入我们的小世界';

(async function init() {
  const form = document.getElementById('loginForm');
  const usernameInput = document.getElementById('username');
  const passwordInput = document.getElementById('password');
  const errorEl = document.getElementById('errorMsg');
  const submitBtn = document.getElementById('submitBtn');

  // 环境角标（安全件）：测试环境登录页显示「测试环境」——登录前就知道自己在哪个库
  applyEnvBadges();

  function showError(msg) {
    errorEl.textContent = msg;
    errorEl.hidden = false;
  }

  function clearError() {
    errorEl.hidden = true;
    errorEl.textContent = '';
  }

  // 已经登录直接跳主页（避免重复登录）
  try {
    const user = await auth.getCurrentUser();
    if (user) {
      window.location.href = '/';
      return;
    }
  } catch (_) {
    // 忽略，继续显示登录页
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearError();

    const username = usernameInput.value.trim();
    const password = passwordInput.value;

    if (!username || !password) {
      showError('请输入用户名和密码');
      return;
    }

    submitBtn.disabled = true;
    submitBtn.textContent = '进入中...';

    try {
      await auth.login(username, password);
      // 登录成功，跳主页
      window.location.href = '/';
    } catch (err) {
      console.error('[login] error:', err);
      const msg =
        err?.code === 'INVALID_INPUT' ? err.message :
        err?.code === 'INVALID_CREDENTIALS' ? '用户名或密码错误' :
        err instanceof TypeError ? '网络异常，请检查网络后重试' :
        '登录失败，请稍后重试';
      showError(msg);
      passwordInput.value = '';
      // 测试环境不重新聚焦（理由见文件末尾「自动聚焦用户名」处注释）
      if (!isTestEnv()) passwordInput.focus();
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = SUBMIT_LABEL;
    }
  });

  // 输入时清掉错误提示
  [usernameInput, passwordInput].forEach((el) => {
    el.addEventListener('input', clearError);
  });

  // 自动聚焦用户名（生产环境：省一次点击，体验更好）
  //
  // 测试环境刻意不聚焦（2026-12-03 真机定位）：focus 会自动弹出软键盘，
  // 输入光标持续闪烁 + 键盘弹出动画 ⇒ Chromium 侧永不停止重绘 ⇒
  // UiAutomator2 等不到 idle，元素查询在第 N 次轮询时直接阻塞到超时
  // （真机日志：冷启动后 17 次 findElements 每次 100ms 正常返回，第 18 次
  //   挂 58 秒直到 waitForExist 超时；同屏截图显示键盘已弹、输入框聚焦）。
  // 测试自己会 addValue 输入，不需要这份"省一次点击"。
  if (!isTestEnv()) usernameInput.focus();
})();
