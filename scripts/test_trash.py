"""回收站 + 删除撤销 E2E：真实 DB 链路（删除→撤销→回收站恢复→两段彻底删除）；弹层/两段确认/失败回滚等组件断言已下沉 scripts/test_trash_component.mjs；铁律一：独立测试库自证，E2E-测试- 前缀，测后硬删。"""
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
    wait_add_settled,
    wait_until,
)

BASE = resolve_base()
TEST_USER, TEST_PASSWORD = load_test_creds()
errors = []
check, results = make_checker()


def delete_todo(page, text):
    """右键 → 删除，等本次软删除 PATCH（deleted_at）响应落库再返回；撤销 toast 串行 5s 会命中旧按钮，不能当落库信号。"""
    page.locator('.todo', has_text=text).first.click(button='right')
    page.wait_for_selector('.action-sheet__icon-btn[aria-label="删除"]', timeout=5000)
    with page.expect_response(lambda r: r.request.method == 'PATCH' and '/rest/v1/todos' in r.url
                              and 'deleted_at' in (r.request.post_data or ''), timeout=15000):
        page.locator('.action-sheet__icon-btn[aria-label="删除"]').click()
    page.wait_for_selector('.toast__action', timeout=8000)


def open_trash(page):
    page.locator('.topbar__avatar').click(button='right')
    page.wait_for_selector('.account-menu__item', timeout=5000)
    page.locator('.account-menu__item', has_text='回收站').first.click()
    page.wait_for_selector('.trash-item', timeout=8000)


with sync_playwright() as p:
    browser = p.chromium.launch(headless=True)
    page = browser.new_page()
    page.set_default_timeout(15000)
    page.on("console", lambda m: errors.append(f"[{m.type}] {m.text}") if m.type == "error" else None)
    page.on("pageerror", lambda e: errors.append(f"[pageerror] {e}"))

    print("== 1. 登录 ==", flush=True)
    check("登录成功进入主页", login(page, BASE, TEST_USER, TEST_PASSWORD), page.url)
    test_text = 'E2E-测试-回收站验证'

    print("== 2. 添加测试待办 ==", flush=True)
    check("测试待办已添加", add_todo(page, test_text))
    wait_add_settled(page, test_text)  # 开奖 toast 会浮在列表底部，可能拦住紧接着的右键点击

    print("== 3. H2 删除→撤销 ==", flush=True)
    delete_todo(page, test_text)
    undo_btn = page.locator('.toast__action').count() > 0
    # 等撤销 PATCH 响应再刷新（刷新同时清掉迟到的删除 Realtime 回声，并验证恢复真落库）
    with page.expect_response(lambda r: r.request.method == 'PATCH' and '/rest/v1/todos' in r.url
                              and 'deleted_at' in (r.request.post_data or '') and 'null' in (r.request.post_data or ''), timeout=25000):
        page.locator('.toast__action').first.click()
    page.reload(wait_until="commit")
    check("删除后出现「撤销」按钮且撤销后待办恢复（刷新仍在）", undo_btn and wait_until(
        page, lambda: page.locator('.todo', has_text=test_text).count() >= 1,
        timeout_ms=25000, desc="撤销后待办回到主列表"))

    print("== 4. H1 删除→回收站可见 ==", flush=True)
    delete_todo(page, test_text)
    check("主列表已移除", wait_until(
        page,
        lambda: page.locator('.todo', has_text=test_text).count() == 0,
        desc="删除后待办离开主列表",
    ))
    page.locator('.topbar__avatar').click(button='right')
    check("账号菜单出现「回收站」", wait_until(
        page,
        lambda: page.locator('.account-menu__item', has_text='回收站').count() >= 1,
        desc="账号菜单回收站项",
    ))
    page.locator('.account-menu__item', has_text='回收站').first.click()
    check("回收站可见已删待办", wait_until(
        page,
        lambda: page.locator('.trash-item', has_text=test_text).count() >= 1,
        timeout_ms=8000,
        desc="回收站出现已删待办",
    ))

    print("== 5. H1 回收站恢复 ==", flush=True)
    page.locator('.trash-item', has_text=test_text).first.locator('.trash-item__btn--restore').click()
    row_gone = wait_until(
        page,
        lambda: page.locator('.trash-item', has_text=test_text).count() == 0,
        desc="恢复后该行离开回收站",
    )
    page.locator('.trash-sheet__close').click()
    page.reload(wait_until="commit")
    check("恢复后回到主列表（行已离开回收站）", row_gone and wait_until(
        page, lambda: page.locator('.todo', has_text=test_text).count() >= 1,
        desc="恢复后主列表出现该待办"))

    print("== 6. H1 彻底删除（两段确认）==", flush=True)
    delete_todo(page, test_text)
    open_trash(page)
    purge = page.locator('.trash-item', has_text=test_text).first.locator('.trash-item__btn--purge')
    purge.click()
    check("彻底删除需二次确认", wait_until(
        page,
        lambda: page.locator('.trash-item__btn--armed').count() >= 1,
        desc="第一段点击后出现待确认态",
    ))
    page.locator('.trash-item__btn--armed').first.click()
    # 超时给到 25s（默认 10s 不够）：物理删除是一次真实请求，测试库免费层冷启动时实测会挂住
    # 十几秒（2026-09-16 观测到 1 次，随后 6 次连跑全过）。
    check("彻底删除后回收站清空", wait_until(
        page,
        lambda: page.locator('.trash-item', has_text=test_text).count() == 0,
        timeout_ms=25000,
        desc="彻底删除后回收站清空",
    ))

    print("== 7. 页面报错检查 ==", flush=True)
    real = [e for e in errors if "Failed to fetch" not in e and "net::" not in e and "favicon" not in e]
    check("无模块级报错", len(real) == 0, f"错误数 {len(real)}")
    for e in real[:5]:
        print(f"    {e}", flush=True)

    browser.close()
    # UI 删除/彻底删除后仍有行残留（软删除打时间戳）；关闭页面后硬删（跑批器已归零，单跑兜底防回写）
    if os.environ.get("E2E_RUNNER") != "1": cleanup_test_data()

print("=" * 40, flush=True)
print(f"通过: {results['pass']}  失败: {results['fail']}", flush=True)
sys.exit(0 if results["fail"] == 0 else 1)
