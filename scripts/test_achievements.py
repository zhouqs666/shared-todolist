"""
成就（骨架）E2E 测试 —— 入口 = 图鉴弹层标题行并排的「收集图鉴」/「成就」切换

为什么这个文件必须存在（2026-12-04）：
  成就入口不是独立图标，而是**图鉴弹层里的并排切换** —— 于是它和图鉴的「已看 / 红点」
  语义耦合：成就视图下关闭弹层**不能**把贴纸标记为已看，否则用户根本没看图鉴、
  红点却被清掉。这条约束没有任何既有测试覆盖，改版时最容易悄悄坏掉的也正是它。
  本文件把契约钉住：
    · 标题行并排两个可点文字，激活态高亮；每次打开默认「收集图鉴」
    · 切到成就视图：只有标题 + 一句「敬请期待」+ 空态占位块，图鉴元素全部隐藏
    · 切回图鉴：内容与状态原样恢复（不重绘、不重拉数据、不重放入场动画）
    · 三种关闭方式都有效；关闭后回到默认视图、背景滚动恢复
    · 红点：成就视图下关闭不清；图鉴视图下关闭才清
    · 窄屏（360×640）标题行不换行、不遮挡关闭按钮

跑法（铁律二：必须连测试库）：
    node scripts/serve-test.mjs            # :3100 独立测试库
    python3 scripts/test_achievements.py   # 本文件自动连 3100 + 自证隔离

⚠️ 本用例**只测骨架**：成就的条目 / 条件 / 进度 / 动效都还没做，这里一条都不断言，
   也不该断言（玩法未定）。集齐态下的「已集齐」徽章与金色光晕在成就视图里被挡掉，
   那条路径需要 12 张贴纸的重量级铺垫，由 test_blindbox.py 覆盖集齐本身，
   本文件只断言"面板修饰类确实切换了"这个机制。
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from playwright.sync_api import sync_playwright
from e2e_common import (
    resolve_base,
    load_test_creds,
    make_checker,
    login,
    wait_until,
    add_todo,
    wait_add_settled,
    wait_reveal_card,
    close_reveal_card,
    cleanup_test_data,
)

BASE = resolve_base()
TEST_USER, TEST_PASSWORD = load_test_creds()
errors = []
check, results = make_checker()

# 切换视图期间不该有任何 PostgREST 请求（成就骨架不拉数据；图鉴也不该被重拉）
rest_calls = []


def track_request(req):
    if "/rest/v1/" in req.url:
        rest_calls.append(req.url)


def badge_on(page):
    """顶栏图鉴红点是否亮。红点由 .hidden class 驱动 —— 读 class 而不是可见性，
    避免"弹层遮住顶栏"这类与本用例无关的几何因素混进断言。"""
    return page.evaluate(
        "() => !document.getElementById('stickerBadge').classList.contains('hidden')"
    )


def seen_keys(page):
    return page.evaluate("() => localStorage.getItem('seenStickerKeys')")


def ls_keys(page):
    return page.evaluate("() => Object.keys(localStorage).sort().join(',')")


def grid_stable(page, window_ms=600, tries=5):
    """等图鉴网格**停止重绘**：给首格打标记，要求标记在一个观察窗口内一直存活。

    为什么需要：打开弹层后还可能有晚到的渲染 —— 启动时的 db.listStickers()（app.js）、
    解锁 / 升星后的对齐补拉（blindbox.js 的 syncStickersFromDb）、Realtime 回声
    都会 setStickers → 触发重绘。2026-12-04 首跑就是拿"网格已出现格子"当就绪信号，
    结果标记被晚到的那次重绘抹掉、把"切换不重绘"跑成假红（MutationObserver 证实切换本身零重绘）。
    这里等的是「节点身份稳定」这个真实条件，不赌固定毫秒。
    成功时标记仍留在首格上，后续"切换不重绘"断言直接复用它。"""
    for _ in range(tries):
        page.evaluate(
            "() => { const c = document.querySelector('#stickerGrid .sticker-cell');"
            " if (c) c.dataset.e2eMarker = '1'; }"
        )
        page.wait_for_timeout(window_ms)
        if page.locator('#stickerGrid .sticker-cell[data-e2e-marker="1"]').count() == 1:
            return True
    return False


def open_book(page):
    """打开图鉴弹层并等它**落定**：弹层是先显示、数据后到（openStickerBook 里 await listStickers
    后才渲染，且入场过渡约 0.3s），之后还可能有晚到的重绘（见 grid_stable）。
    只等「弹层可见」会在网格还空、面板还在过渡时就开始断言 —— 首跑 7 条假红就是这么来的。"""
    page.locator("#stickerEntry").click()
    if not wait_until(page, lambda: page.locator("#stickerModal").is_visible(), desc="图鉴弹层可见"):
        return False
    if not wait_until(
        page,
        lambda: page.locator("#stickerGrid .sticker-cell").count() > 0
        and page.locator("#stickerGrid").is_visible(),
        timeout_ms=15000,
        desc="图鉴网格渲染完成且可见",
    ):
        return False
    return grid_stable(page)


def close_book(page):
    page.locator("#stickerModalClose").click()
    return wait_until(page, lambda: not page.locator("#stickerModal").is_visible(), desc="图鉴弹层收起")


with sync_playwright() as p:
    browser = p.chromium.launch(headless=True)
    page = browser.new_page()

    page.on("console", lambda msg: errors.append(f"[console.{msg.type}] {msg.text}") if msg.type == "error" else None)
    page.on("pageerror", lambda err: errors.append(f"[pageerror] {err}"))
    page.on("request", track_request)

    print("== 1. 登录 ==", flush=True)
    on_home = login(page, BASE, TEST_USER, TEST_PASSWORD, timeout_ms=30000)
    check("登录成功进入主页", on_home, page.url)

    print("== 2. 标题行并排入口 ==", flush=True)
    check("打开图鉴弹层并落定（网格停止重绘）", open_book(page))
    tab_book = page.locator("#stickerTabBook")
    tab_ach = page.locator("#stickerTabAchievements")
    check("标题行有「收集图鉴」可点文字",
          tab_book.is_visible() and tab_book.inner_text().strip() == "收集图鉴")
    check("标题行有「成就」可点文字",
          tab_ach.is_visible() and tab_ach.inner_text().strip() == "成就")
    # ⚠️ 选择器必须限定在标题行内：图鉴视图里还有「册 tab」（stickerBookTabs，同为 role=tablist/tab），
    #    不限定会把两套 tab 一起数进来（首跑第二遍就是这么假红的）
    check("两个入口同属标题行的同一个 tablist", page.locator(
        '#stickerModal .sticker-modal__heading [role="tablist"] > [role="tab"]').count() == 2)
    check("册 tab 落在图鉴视图容器内（不在标题行）", page.evaluate(
        "() => { const t = document.getElementById('stickerBookTabs');"
        " return !t || !!t.closest('#stickerBookView'); }"))

    print("== 3. 默认视图 = 收集图鉴（成就隐藏）==", flush=True)
    check("默认激活「收集图鉴」",
          tab_book.get_attribute("aria-selected") == "true"
          and tab_ach.get_attribute("aria-selected") == "false")
    check("默认显示图鉴视图", page.locator("#stickerBookView").is_visible())
    check("默认隐藏成就视图", not page.locator("#achievementView").is_visible())
    check("图鉴网格可见", page.locator("#stickerGrid").is_visible())
    check("弹层无障碍名称仍是「收集图鉴」",
          page.locator("#stickerModal").get_attribute("aria-label") == "收集图鉴")

    print("== 4. 切到成就视图 ==", flush=True)
    # 标记已由 open_book → grid_stable 打在首格上：切走再切回后它还在 → 网格没被重绘
    # （= 不重放入场动画）。这里只读它，不再重打，避免把"重绘"和"标记丢失"混在一起。
    cells_before = page.locator("#stickerGrid .sticker-cell").count()
    ls_before = ls_keys(page)
    rest_calls.clear()

    tab_ach.click()
    check("成就视图可见", page.locator("#achievementView").is_visible())
    check("图鉴视图整块隐藏", not page.locator("#stickerBookView").is_visible())
    check("图鉴网格不可见", not page.locator("#stickerGrid").is_visible())
    check("册 tab 不在成就视图里露出", not page.locator("#stickerBookTabs").is_visible())
    check("成就视图标题为「成就」",
          page.locator(".achievement-view__title").inner_text().strip() == "成就")
    check("占位说明含「敬请期待」",
          "敬请期待" in page.locator(".achievement-view__hint").inner_text())
    check("空态占位块可见", page.locator(".achievement-view__empty").is_visible())
    check("成就视图里没有任何成就条目 / 进度",
          page.locator("#achievementView .sticker-cell, #achievementView [role='progressbar']").count() == 0)
    check("激活态切到「成就」",
          tab_ach.get_attribute("aria-selected") == "true"
          and tab_book.get_attribute("aria-selected") == "false")
    check("弹层无障碍名称跟着变成「成就」",
          page.locator("#stickerModal").get_attribute("aria-label") == "成就")
    check("面板带上成就视图修饰类", page.evaluate(
        "() => document.querySelector('#stickerModal .sticker-modal__panel')"
        ".classList.contains('sticker-modal__panel--achievements')"))
    page.screenshot(path="/tmp/achievements-view.png", full_page=True)

    print("== 5. 切回图鉴：内容与状态原样恢复 ==", flush=True)
    tab_book.click()
    check("切回后图鉴视图可见", page.locator("#stickerBookView").is_visible())
    check("切回后成就视图隐藏", not page.locator("#achievementView").is_visible())
    check("格子数不变", page.locator("#stickerGrid .sticker-cell").count() == cells_before,
          f"切前 {cells_before} / 切后 {page.locator('#stickerGrid .sticker-cell').count()}")
    check("网格未被重绘（标记仍在 → 不重放入场动画）",
          page.locator('#stickerGrid .sticker-cell[data-e2e-marker="1"]').count() == 1)
    check("两次切换期间没有任何 PostgREST 请求（不重新拉数据）",
          rest_calls == [], f"实际: {rest_calls[:3]}")
    check("两次切换期间没有新增 localStorage 键", ls_keys(page) == ls_before)
    check("激活态切回「收集图鉴」", tab_book.get_attribute("aria-selected") == "true")

    print("== 6. 三种关闭方式 + 关闭后回到默认视图 ==", flush=True)
    tab_ach.click()
    check("（前置）已切到成就视图", page.locator("#achievementView").is_visible())
    page.keyboard.press("Escape")
    check("ESC 关闭弹层", wait_until(
        page, lambda: not page.locator("#stickerModal").is_visible(), desc="ESC 后弹层收起"))
    check("关闭后背景滚动恢复", page.evaluate("() => document.body.style.overflow === ''"))
    check("重新打开弹层", open_book(page))
    check("重新打开默认是「收集图鉴」（成就视图已复位）",
          page.locator("#stickerBookView").is_visible()
          and not page.locator("#achievementView").is_visible())
    page.mouse.click(4, 4)  # 弹层顶部是遮罩（面板贴底对齐）
    check("点遮罩关闭弹层", wait_until(
        page, lambda: not page.locator("#stickerModal").is_visible(), desc="点遮罩后弹层收起"))
    check("再次打开弹层", open_book(page))
    check("关闭按钮关闭弹层", close_book(page))

    print("== 7. 窄屏（360×640）标题行不换行、不遮挡关闭按钮 ==", flush=True)
    page.set_viewport_size({"width": 360, "height": 640})
    check("窄屏打开弹层", open_book(page))
    boxes = page.evaluate("""() => {
      const r = (id) => {
        const b = document.getElementById(id).getBoundingClientRect();
        return { x: b.x, y: b.y, right: b.right, w: b.width };
      };
      return {
        book: r('stickerTabBook'), ach: r('stickerTabAchievements'),
        close: r('stickerModalClose'), vw: window.innerWidth,
      };
    }""")
    check("两个入口在同一行（不换行）",
          abs(boxes["book"]["y"] - boxes["ach"]["y"]) < 2, f"实际 {boxes}")
    check("「成就」入口没有被关闭按钮遮挡",
          boxes["ach"]["right"] <= boxes["close"]["x"] + 1, f"实际 {boxes}")
    check("两个入口都完整落在视口内",
          boxes["book"]["x"] >= 0 and boxes["ach"]["right"] <= boxes["vw"], f"实际 {boxes}")
    page.screenshot(path="/tmp/achievements-narrow.png", full_page=True)
    check("窄屏关闭弹层", close_book(page))
    page.set_viewport_size({"width": 1280, "height": 720})

    print("== 8. 红点语义：成就视图下关闭不清红点 ==", flush=True)
    page.evaluate("() => localStorage.setItem('__e2e_force_rarity', 'rare')")
    text = "E2E-测试-成就红点"
    check("添加一条强制隐藏款待办", add_todo(page, text))
    snap = wait_reveal_card(page)
    check("开出卡片弹出（隐藏款）", snap is not None)
    if snap is not None:
        check("开出卡片可关闭", close_reveal_card(page))
    wait_add_settled(page, text)
    check("解锁后图鉴红点亮起", wait_until(page, lambda: badge_on(page), desc="红点亮起"))

    seen_before = seen_keys(page)
    check("打开弹层", open_book(page))
    # 用轮询而不是瞬时断言：解锁链上有 Realtime 回声 / 对齐补拉（syncStickersFromDb），
    # 它们都会 setStickers → 重绘，角标可能在打开后一两拍才出现
    check("图鉴视图里新贴纸带「新」角标", wait_until(
        page, lambda: page.locator("#stickerGrid .sticker-cell__new").count() >= 1,
        desc="新角标出现"))
    page.locator("#stickerTabAchievements").click()
    check("切到成就视图", page.locator("#achievementView").is_visible())
    check("在成就视图下关闭弹层", close_book(page))
    check("成就视图下关闭后红点仍亮（没看图鉴不能清红点）", badge_on(page))
    check("成就视图下关闭后已看集合未变", seen_keys(page) == seen_before,
          f"前 {seen_before!r} / 后 {seen_keys(page)!r}")

    check("再次打开弹层", open_book(page))
    check("默认仍是「收集图鉴」视图", page.locator("#stickerBookView").is_visible())
    check("「新」角标仍在（上次关闭没标记已看）", wait_until(
        page, lambda: page.locator("#stickerGrid .sticker-cell__new").count() >= 1,
        desc="新角标仍在"))
    check("在图鉴视图下关闭弹层", close_book(page))
    check("图鉴视图下关闭后红点熄灭",
          wait_until(page, lambda: not badge_on(page), desc="红点熄灭"))
    check("已看集合已写入该贴纸 key",
          "rare_" in (seen_keys(page) or ""), f"实际 {seen_keys(page)!r}")

    print("== 9. 页面报错检查 ==", flush=True)
    real = [e for e in errors if "Failed to fetch" not in e and "net::" not in e and "favicon" not in e]
    check("无模块级报错", len(real) == 0, f"错误数 {len(real)}")
    for e in real[:5]:
        print(f"    {e}", flush=True)

    cleanup_test_data()
    browser.close()

print("=" * 40, flush=True)
print(f"通过: {results['pass']}  失败: {results['fail']}", flush=True)
sys.exit(0 if results["fail"] == 0 else 1)
