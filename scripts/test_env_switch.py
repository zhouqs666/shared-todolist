"""
双环境切换 E2E（测试 ↔ 生产，一个包）：角标/账号菜单/确认条取消不生效/真实切换落登录页/
生产请求全部 route 拦截（铁律一，含主动探测 fail-closed）/离线草稿分键保留/清理还原。
离线队列分键纯模块断言已下沉 PR 门禁 scripts/test_offline_queue_env.mjs。
数据安全：全程零库写入（仅 localStorage 标记/队列与 session 读）。
铁律一：只跑独立测试服务器（3100，e2e_common 隔离校验）。
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from playwright.sync_api import sync_playwright
from e2e_common import (
    resolve_base,
    load_test_creds,
    cleanup_test_data,
    login,
    wait_until, strip_events_409_noise, StepClock, format_timing,
)

BASE = resolve_base()
TEST_USER, TEST_PASSWORD = load_test_creds()
errors, events_409 = [], []  # track.js 幂等补投 /rest/v1/events 409 实锤（同 reminder/bloom 按 response 条数抵扣）

# route.abort() 必留 net::ERR_FAILED（闸门生效证据）；仅过滤无 URL 网络噪声，events 409 按 response 实锤等量抵扣（同 reminder/bloom），其它报错照常计错。
ABORT_NOISE = ("net::ERR_FAILED", "net::ERR_ABORTED", "Failed to fetch")


def _record_console(msg):
    if msg.type != "error":
        return
    text = msg.text or ""
    if any(noise in text for noise in ABORT_NOISE):
        return
    errors.append(f"[{msg.type}] {text}")
test_results = {"pass": 0, "fail": 0, "checks": []}; _step_clock = StepClock()

PROD_HOST = "zyceucmmtstszdnugimn"  # 生产库 host 片段（隔离拦截判据）


def check(name, condition, detail=""):
    status = "PASS" if condition else "FAIL"; tail = format_timing(*_step_clock.mark())
    test_results["pass" if condition else "fail"] += 1
    test_results["checks"].append(f"[{status}] {name}" + (f" — {detail}" if detail else ""))
    print(f"  {'✓' if condition else '✗'} {name}{tail}" + (f"  {detail}" if detail and not condition else ""))


with sync_playwright() as p:
    browser = p.chromium.launch(headless=True)
    page = browser.new_page()
    page.set_default_timeout(15000)
    page.on("console", _record_console)
    page.on("response", lambda r: events_409.append(r.url) if r.status == 409 and "/rest/v1/events" in r.url else None)
    page.on("pageerror", lambda e: errors.append(f"[pageerror] {e}"))

    print("=" * 60)
    print("1. 登录 + 测试环境角标")
    print("=" * 60)
    check("登录成功进入主页", login(page, BASE, TEST_USER, TEST_PASSWORD, wait_list=False), page.url)  # 本用例不读待办列表
    badge = page.locator(".topbar__env")  # login 已等到 app-ready；applyEnvBadges 紧随其后同步执行
    check("顶栏显示「测试」角标（测试环境身份可见）", "测试" in (badge.text_content() or ""),
          f"hidden={badge.get_attribute('hidden')}")
    # 标记缺省（serve-test 改写主默认 → 测试库）：app_env 不应存在
    marker0 = page.evaluate("() => localStorage.getItem('app_env')")
    check("app_env 标记缺省（跟随渠道身份）", marker0 is None, f"got {marker0}")

    print()
    print("=" * 60)
    print("2. 账号菜单（长按头像；桌面右键兜底）")
    print("=" * 60)
    page.locator(".topbar__avatar").click(button="right")
    page.locator('[data-testid="switch-env"]').wait_for(state="visible", timeout=8000)
    check("右键头像 → 账号菜单弹出且含「切换环境」/回收站/退出登录",
          page.locator('[data-testid="switch-env"]').is_visible()
          and page.locator(".account-menu__label", has_text="回收站").count() == 1
          and page.locator(".account-menu__label", has_text="退出登录").count() == 1)

    print()
    print("=" * 60)
    print("3. 确认条：取消不切换")
    print("=" * 60)
    page.locator('[data-testid="switch-env"]').click()
    page.locator('[data-testid="confirm-switch-env"]').wait_for(state="visible", timeout=8000)
    # role=dialog 区分确认条与账号菜单（菜单关闭有 250ms 淡出，两者会短暂并存）
    preview_text = (page.locator('.action-sheet[role="dialog"] .action-sheet__preview').text_content() or "")
    check("确认条弹出（文案指向生产环境）", "切换到生产环境" in preview_text,
          f"实际: {preview_text}")
    page.locator('.action-sheet[role="dialog"] .action-sheet__close').click()
    check("取消后标记未写、未重载",
          page.evaluate("() => localStorage.getItem('app_env')") is None
          and page.locator(".topbar__avatar").count() > 0)

    print()
    print("=" * 60)
    print("4. 真实切换到生产环境（生产请求全部拦截出网）")
    print("=" * 60)
    # 先造测试环境离线草稿；入队前等 listReady：app init 末尾同一同步段会补发已有离线队列，抢先入队会被当成待联网重放（分键断言见 test_offline_queue_env.mjs）
    wait_until(page, lambda: page.evaluate("() => document.body.dataset.listReady === '1'"), desc="启动初始化完成（离线补发检查已过）")
    page.evaluate("""async () => {
        const q = await import('/js/offline-queue.js');
        q.enqueueOffline({ localId: 'e2e-envswitch-1', text: 'E2E-测试-环境切换草稿', rarity: 'common', ts: Date.now() });
    }""")
    blocked = []
    page.route(f"**{PROD_HOST}**", lambda route: (blocked.append(route.request.url), route.abort()))

    page.locator(".topbar__avatar").click(button="right")
    page.locator('[data-testid="switch-env"]').click()  # click 自动等菜单项可见可点
    page.locator('[data-testid="confirm-switch-env"]').click()

    # reload 后：marker=prod → getCurrentUser 对生产 auth 的探测被拦截 → error → 跳登录页
    landed_login = wait_until(page, lambda: "login" in page.url, timeout_ms=20000,
                              desc="切换后落在登录页", interval_ms=30)
    marker1 = page.evaluate("() => localStorage.getItem('app_env')")
    check("确认切换：标记写入 prod", marker1 == "prod", f"got {marker1}")
    check("切换后落在登录页（生产环境无该 origin 的 session）", landed_login, page.url)
    page.locator('[data-env-badge]').first.wait_for(state="hidden", timeout=8000)
    check("生产环境角标隐藏", page.locator('[data-env-badge]').first.is_hidden())
    # 【2026-12-14 去 flaky】原先直接断言 len(blocked) > 0，隐含假设「切到生产后产品必然
    # 自发向生产发请求」。这个假设不成立：本地无该 origin 的 session 时，supabase-js 的
    # getSession 直接返回空、**不发网络探测**，于是拦截数可能是 0（全量跑批第一次就红了，
    # 重试时因上一轮留下的状态才有请求 —— 典型的状态依赖，不是产品缺陷）。
    # 改法：先给产品最多 6s 的自发请求时间；仍为 0 就**主动打一发生产 URL**。
    # 断言对象回到它本来的语义 —— 「隔离闸真的能拦住出网」，且仍是 fail-closed：
    # 主动探测都拦不住 = route 失效 = 红。
    # 不再空等产品自发探测：无缓存 session 时它通常不发请求（旧逻辑白等 600ms）。
    # 若确已自发发出则 blocked 非空；否则立即主动打一发生产 URL 验证隔离闸 fail-closed。
    if not blocked:
        page.evaluate(
            "(h) => { fetch(`https://${h}.supabase.co/rest/v1/`).catch(() => {}); }",
            PROD_HOST,
        )
        wait_until(page, lambda: len(blocked) > 0, timeout_ms=3000, desc="主动探测被拦截", interval_ms=30)
    check("对生产库的请求全部被拦截出网（铁律一）", len(blocked) > 0,
          f"拦截 {len(blocked)} 条（0 条 = 隔离闸未生效，连主动探测都放行了）")
    for u in blocked[:5]:
        print(f"      拦截: {u[:90]}")

    q2 = page.evaluate("""() => ({
        testKey: localStorage.getItem('youai_offline_queue@test'),
        prodKey: localStorage.getItem('youai_offline_queue'),
    })""")
    check("测试草稿在生产环境仍原样保留（不串键）",
          q2["testKey"] is not None and "e2e-envswitch-1" in q2["testKey"], f"got {q2}")
    check("生产键仍未被污染", q2["prodKey"] is None, f"got {q2['prodKey']}")

    print()
    print("=" * 60)
    print("5. 清理：回测试环境")
    print("=" * 60)
    page.unroute(f"**{PROD_HOST}**")
    page.evaluate("() => localStorage.removeItem('app_env')")
    page.evaluate("""() => {
        const arr = JSON.parse(localStorage.getItem('youai_offline_queue@test') || '[]');
        localStorage.setItem('youai_offline_queue@test',
            JSON.stringify(arr.filter((op) => op.localId !== 'e2e-envswitch-1')));
    }""")
    page.goto(BASE + "/", wait_until="commit")
    page.locator(".topbar__env").wait_for(state="visible", timeout=10000)
    check("回测试环境：角标重现", page.locator(".topbar__env").is_visible())
    check("标记已清理", page.evaluate("() => localStorage.getItem('app_env')") is None)

    check("全程无页面 JS 错误", len((real := strip_events_409_noise(errors, events_409))) == 0, " | ".join(real[:4]))
    browser.close()

# 本用例全程零库写入：跑批器（run-web-e2e.mjs）每个文件前都会归零测试库，无需再起一次
# reset-test-db 子进程（实测省约 1.7s 本地 / 0.8s CI）；仅单跑时兜底清理收尾。
if os.environ.get("E2E_RUNNER") != "1":
    cleanup_test_data()

print()
print("=" * 60)
print("测试结果汇总")
print("=" * 60)
for c in test_results["checks"]:
    print(f"  {c}")
print()
print(f"通过: {test_results['pass']}  失败: {test_results['fail']}")
sys.exit(0 if test_results["fail"] == 0 else 1)
