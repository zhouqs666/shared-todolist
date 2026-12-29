"""
离线 addTodo E2E 测试（批3：M2 离线待办 MVP）

验证：断网添加待办 → 本地半透明 pending 显示 + 「待同步」小标
      → 恢复网络 → 自动补发 → pending 被真实待办替换（变实色、标移除、队列清空）。

遵循 AGENTS.md 铁律一：跑在独立测试库（scripts/serve-test.mjs + e2e_common 隔离校验）。
测试待办用 "E2E-测试-" 前缀，测后软删除 + 回收站彻底删除。
用 wait_for 精准等待，避免固定 sleep 超时。

离线队列分键/FIFO/removeOfflineOp/isOfflineError 等纯模块断言已下沉 PR 门禁
scripts/test_offline_queue_env.mjs；本文件保留真实断网→补发→清理链路。
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from playwright.sync_api import sync_playwright
from e2e_common import (
    resolve_base,
    load_test_creds,
    make_checker,
    cleanup_test_data,
    add_todo,
    login,
    wait_until,
)

BASE = resolve_base()
# 【2026-10-06 双环境切换】队列键按环境分（public/js/offline-queue.js）：
# 本用例固定跑测试服务器 3100 = 测试环境 → 键带 @test 后缀（生产环境沿用历史键不带后缀）。
TEST_USER, TEST_PASSWORD = load_test_creds()
errors = []
check, results = make_checker()


def delete_todo(page, text):
    """右键 → 删除，等软删除成功的真实信号（撤销提示）。"""
    page.locator('.todo', has_text=text).first.click(button='right')
    page.wait_for_selector('.action-sheet__icon-btn[aria-label="删除"]', timeout=5000)
    page.locator('.action-sheet__icon-btn[aria-label="删除"]').click()
    page.wait_for_selector('.toast__action', timeout=8000)


def purge_from_trash(page, text, desc_prefix):
    """头像菜单 → 回收站 → 找到该条 → 两段确认彻底删除。返回是否清空。"""
    page.locator('.topbar__avatar').click(button='right')
    page.wait_for_selector('.account-menu__item', timeout=5000)
    page.locator('.account-menu__item', has_text='回收站').first.click()
    # 等**这一条**出现在回收站，而不是「有任意一条 .trash-item」就往下走。
    # 回收站是服务端查询，而软删除的落库是异步的 ⇒ 面板里可能先出现别的残留条目。
    wait_until(
        page,
        lambda: page.locator('.trash-item', has_text=text)
                  .first.locator('.trash-item__btn--purge').count() > 0,
        timeout_ms=15000,
        desc=f"{desc_prefix}出现在回收站",
    )
    page.locator('.trash-item', has_text=text).first.locator('.trash-item__btn--purge').click()
    wait_until(
        page,
        lambda: page.locator('.trash-item__btn--armed').count() >= 1,
        desc=f"{desc_prefix}彻底删除待确认态出现",
    )
    page.locator('.trash-item__btn--armed').first.click()
    return wait_until(
        page,
        lambda: page.locator('.trash-item', has_text=text).count() == 0,
        desc=f"{desc_prefix}彻底删除后回收站清空",
    )


with sync_playwright() as p:
    browser = p.chromium.launch(headless=True)
    context = browser.new_context()
    page = context.new_page()
    page.set_default_timeout(15000)
    page.on("console", lambda m: errors.append(f"[{m.type}] {m.text}") if m.type == "error" else None)
    page.on("pageerror", lambda e: errors.append(f"[pageerror] {e}"))

    print("== 1. 登录 ==", flush=True)
    check("登录成功进入主页", login(page, BASE, TEST_USER, TEST_PASSWORD), page.url)

    # 清空离线队列（隔离上次残留），不影响登录态
    page.evaluate("() => localStorage.removeItem('youai_offline_queue@test')")

    test_text = 'E2E-测试-离线待办'

    # 断网前必须等 SW 注册真正落地（2026-09-28 定位的夜跑 flaky 根因）：
    # app.js 的 SW 注册在 data-app-ready **之后**，中间隔着 listStickers 等网络调用。
    # login() 一返回就 set_offline(True) 的话，register() 可能还没执行 —— 它会在
    # 离线状态下才去拉 /sw.js，失败时 Chromium 会打一条页面 JS 接不住的 console error，
    # 落进末尾「无模块级报错」断言。等 getRegistration() 非空 = 脚本已拉取成功。
    check("SW 注册已落地（断网前）", wait_until(
        page,
        lambda: page.evaluate("() => navigator.serviceWorker.getRegistration().then(r => !!r)"),
        timeout_ms=30000,
        desc="SW 注册完成（getRegistration 非空）",
    ))

    print("== 2. 断网 ==", flush=True)
    context.set_offline(True)
    check("浏览器判定离线", wait_until(
        page,
        lambda: page.evaluate("() => navigator.onLine === false"),
        desc="navigator.onLine 变为 false",
    ))

    print("== 3. 离线添加待办 → pending ==", flush=True)
    check("离线添加后本地显示", add_todo(page, test_text))
    check("带 pending 态且显示「待同步」小标",
          page.locator(f'.todo--pending:has-text("{test_text}")').count() >= 1
          and page.locator('.todo__pending-badge', has_text='待同步').count() >= 1)
    check("已入队", page.evaluate(
        "() => JSON.parse(localStorage.getItem('youai_offline_queue@test') || '[]').length === 1"))

    print("== 4. 恢复网络 → 自动补发 ==", flush=True)
    context.set_offline(False)
    # 等 online 事件触发 replay，pending 被真实待办替换后 detach
    page.wait_for_selector('.todo--pending', state='detached', timeout=30000)
    check("补发后 pending 消失且真实待办存在",
          page.locator(f'.todo--pending:has-text("{test_text}")').count() == 0
          and wait_until(
              page,
              lambda: page.locator('.todo', has_text=test_text).count() >= 1,
              desc="补发后真实待办出现",
          ))
    # 回归（2026-09-16）：'online' 事件可能连续触发两次，而队列项要等 createTodo 回来才被移除 ——
    # 并发重放会把同一条 op 补发成两条重复待办。断言同文案只有一条。
    same_text_count = page.locator(f'.todo:has-text("{test_text}")').count()
    check("补发后只有一条（同文案不会重复创建）", same_text_count == 1, f"实际 {same_text_count} 条")
    check("「待同步」小标已移除", page.locator('.todo__pending-badge', has_text='待同步').count() == 0)
    check("队列已清空", wait_until(
        page,
        lambda: page.evaluate("() => JSON.parse(localStorage.getItem('youai_offline_queue@test') || '[]').length === 0"),
        desc="离线队列清空",
    ))

    print("== 5. 清理测试数据（软删除 + 彻底删除）==", flush=True)
    delete_todo(page, test_text)
    check("主列表已移除", wait_until(
        page,
        lambda: page.locator('.todo', has_text=test_text).count() == 0,
        desc="删除后待办离开主列表",
    ))
    # 回归（2026-09-16）：迟到的 Realtime 回声曾把刚删掉的待办塞回主列表。
    # 这里刻意再观察 3 秒：断言的不是"某一刻不在"，而是"撤销窗口过后不会自己冒回来"。
    # （这是观察窗口，不是用固定 sleep 去赌异步同步，所以不用条件等待替换它。）
    page.wait_for_timeout(3000)
    check("删除后不会自己冒回主列表（迟到回声已被墓碑拦住）",
          page.locator('.todo', has_text=test_text).count() == 0, "删除 3 秒后该待办仍出现在主列表")
    check("测试数据已彻底清理", purge_from_trash(page, test_text, "待办"))

    print("== 5b. 冷启动补发（队列残留 + 联网重开）==", flush=True)
    test_text2 = 'E2E-测试-离线冷启动'
    # 模拟上次离线会话残留的队列项（不入列表，只入队），不依赖 UI
    page.evaluate("""(text) => {
      const q = JSON.parse(localStorage.getItem('youai_offline_queue@test') || '[]');
      q.push({ localId: 'offline-cold-' + Date.now(), text: text, rarity: 'common', ts: Date.now() });
      localStorage.setItem('youai_offline_queue@test', JSON.stringify(q));
    }""", test_text2)
    page.reload(wait_until='domcontentloaded')
    page.wait_for_selector('.topbar__avatar', timeout=30000)
    page.wait_for_selector(f'.todo:has-text("{test_text2}")', timeout=30000)
    check("冷启动自动补发并显示", page.locator('.todo', has_text=test_text2).count() >= 1)
    check("冷启动后队列清空", wait_until(
        page,
        lambda: page.evaluate("() => JSON.parse(localStorage.getItem('youai_offline_queue@test') || '[]').length === 0"),
        desc="冷启动补发后队列清空",
    ))
    delete_todo(page, test_text2)
    check("冷启动测试数据已清理", purge_from_trash(page, test_text2, "冷启动待办"))

    print("== 6. 页面报错检查 ==", flush=True)
    real = [e for e in errors if "Failed to fetch" not in e and "net::" not in e and "favicon" not in e]
    check("无模块级报错", len(real) == 0, f"错误数 {len(real)}")
    for e in real[:5]:
        print(f"    {e}", flush=True)

    browser.close()
    # UI 删除是软删除，行仍在表里；跑批器每文件前已归零，单跑时兜底清理
    if os.environ.get("E2E_RUNNER") != "1": cleanup_test_data()

print("=" * 40, flush=True)
print(f"通过: {results['pass']}  失败: {results['fail']}", flush=True)
sys.exit(0 if results["fail"] == 0 else 1)
