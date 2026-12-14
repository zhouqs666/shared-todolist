"""
成就（F-21）E2E —— S4 视图 + S5 反馈层

范围（对应 docs/achievements-requirements.md 的 G-01 / G-02 / G-03）：
  · 入口与切换：图鉴弹层标题行「收集图鉴 / 成就」，默认图鉴；切回图鉴不重绘
  · S4 视图：统计行 / 分组（继续 · 合体 · 月份 · 等你去点亮）/ 四种卡片形态 /
    星阶 / 「一件一件」唯一数字进度 / 灰态**不显示条件与次数**
  · 人称：同一份账本，触发者看到「你…」、另一方看到「ta…」（G-02.7）
  · S5 三层反馈：新解锁 → 全屏卡（触发者）；对方在线 → 底部胶囊「ta 帮你们解锁了…」；
    升阶 → 底部胶囊；普通进度推进无提示
  · 双端去重：同一条成就重复写入不二次弹窗（G-03.6）
  · 冷启动不补弹历史解锁，但列表里可见（G-03.5 / G-04.4）
  · 红点语义（2026-12-04 的既有契约，不能因 S4 改版丢掉）：
    成就视图下关闭弹层不标记贴纸已看；图鉴视图下关闭才清红点
  · 窄屏 360×640：标题行不换行、列表不横向溢出
  · S6 奖励：等级（只由已解锁数算）、养花（8 条非里程碑成就各 1 份，5 阶段）、
    称号（默认戴最新解锁的 / 点条目换戴 / **出现在完成待办的庆祝文案里** / 未佩戴保持原样）
  · S7 presence：切后台 = 离线（suspend → untrack，对方的「紧张心跳」随之熄灭）

跑法（铁律二：必须连测试库）：
    node scripts/serve-test.mjs            # :3100 独立测试库
    python3 scripts/test_achievements.py   # 本文件自动连 3100 + 自证隔离

数据准备：新解锁用**产品自己的 RPC**（unlock_achievement / merge_achievement）以当前登录身份写入，
  triggered_by 因此就是该账号 —— 和人称断言要的语义完全一致，不需要伪造库表。
  用完按 key 删除这两张表的测试行（与 scripts/reset-test-db.mjs 的清理口径一致，仅测试库）。
"""
import json
import os
import re
import sys
import time
import urllib.parse
import urllib.request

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
    wait_toast_gone,
    wait_reveal_card,
    close_reveal_card,
    cleanup_test_data,
)

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BASE = resolve_base()
TEST_USER, TEST_PASSWORD = load_test_creds()
# 双账号：第二个测试账号（与 test_note_ceremony.py 同一口径）
PARTNER_USER = os.environ.get("E2E_SECOND_ACCOUNT", "e2e-beta")
errors = []
check, results = make_checker()

# 本文件会写库的成就键（清理时按 key 精确删除，绝不按谓词一把梭）
TOUCHED_KEYS = ["night_owl", "one_by_one", "frequent_visit"]


# ===== 测试库清理（只删本用例写入的 key）=====

def load_test_env():
    env = {}
    path = os.path.join(ROOT, "app-e2e", ".env.test")
    if not os.path.exists(path):
        return env
    with open(path, encoding="utf-8") as f:
        for line in f:
            t = line.strip()
            if not t or t.startswith("#") or "=" not in t:
                continue
            k, v = t.split("=", 1)
            env[k.strip()] = v.strip().strip('"').strip("'")
    return env


def cleanup_achievements(keys):
    """删除本用例写入的成就行（仅测试库；与 reset-test-db.mjs 同一清理口径）"""
    env = load_test_env()
    url_base = env.get("E2E_SUPABASE_URL")
    key = env.get("E2E_SUPABASE_SERVICE_ROLE_KEY")
    if not url_base or not key:
        print("⚠️ 缺少 service_role，跳过成就行清理（下一次 reset-test-db 会清）", flush=True)
        return
    headers = {
        "apikey": key,
        "Authorization": f"Bearer {key}",
        "Prefer": "return=minimal",
    }
    for table, col in (("achievements", "key"), ("achievement_progress", "achievement_key")):
        q = urllib.parse.urlencode({col: f"in.({','.join(keys)})"})
        req = urllib.request.Request(
            f"{url_base}/rest/v1/{table}?{q}", method="DELETE", headers=headers
        )
        try:
            with urllib.request.urlopen(req, timeout=10) as resp:
                resp.read()
        except Exception as e:  # 清理失败不该把用例判红（数据只会被下一次归零带走）
            print(f"⚠️ 清理 {table} 失败：{e}", flush=True)


# ===== 称号（profiles.equipped_title）读写：仅测试库 =====

def _sb_request(method, path, payload=None):
    """直连测试库 REST（service_role）。仅用于测试数据准备/清理，绝不指向生产库。"""
    env = load_test_env()
    url_base = env.get("E2E_SUPABASE_URL")
    key = env.get("E2E_SUPABASE_SERVICE_ROLE_KEY")
    if not url_base or not key:
        print("⚠️ 缺少 service_role，跳过称号读写", flush=True)
        return None
    headers = {
        "apikey": key,
        "Authorization": f"Bearer {key}",
        "Content-Type": "application/json",
        "Prefer": "return=representation",
    }
    data = json.dumps(payload).encode() if payload is not None else None
    req = urllib.request.Request(f"{url_base}/rest/v1/{path}", data=data, method=method, headers=headers)
    try:
        with urllib.request.urlopen(req, timeout=10) as resp:
            raw = resp.read()
            return json.loads(raw) if raw else []
    except Exception as e:  # noqa: BLE001 - 测试数据准备失败由断言体现
        print(f"⚠️ 测试库 {method} {path} 失败：{e}", flush=True)
        return None


def set_equipped_title(user_id, title):
    if user_id:
        _sb_request("PATCH", f"profiles?id=eq.{user_id}", {"equipped_title": title})


def equipped_title_of(user_id):
    rows = _sb_request("GET", f"profiles?id=eq.{user_id}&select=equipped_title") or []
    return rows[0].get("equipped_title") if rows else None


def reset_open_count(user_ids):
    """把打开计数归零（**仅测试库**）。用例里会 reload 若干次，每次冷启动 +1；
    不归零的话「常来看看」会在中途解锁并弹全屏卡，把后续点击全挡住（实测踩过）。"""
    ids = [u for u in user_ids if u]
    if not ids:
        return
    _sb_request("PATCH", f"profiles?id=in.({','.join(ids)})", {"total_open_count": 0})


def my_id(page):
    """当前登录账号的 id（走页面自己的 supabase 会话，不用再敲一次密码）"""
    return page.evaluate(
        """async () => {
            const m = await import('/js/supabase.js');
            const { data } = await m.supabase.auth.getUser();
            return (data && data.user && data.user.id) || null;
        }"""
    )


def toast_text(page):
    """当前 Toast 的文本（没弹出来时返回空串，不抛异常）"""
    loc = page.locator("#toast")
    try:
        if loc.count() == 0:
            return ""
        return loc.inner_text()
    except Exception:  # noqa: BLE001 - 正在重绘时读不到不算错
        return ""


def presence_has(pg, user_id):
    """对方的 presence 记录是否还在（S7 的判据看到的就是这份状态）"""
    return pg.evaluate("""(uid) => {
        if (!window.__e2ePresence) return false;
        const st = window.__e2ePresence.channel.presenceState();
        return Object.values(st).some((rs) => (rs || []).some((r) => r && r.userId === uid));
    }""", user_id)


def dismiss_unlock_card(page):
    """把所有排队中的全屏解锁卡收掉（Realtime 迟到的卡会一直压着整屏，点不到任何东西）"""
    for _ in range(6):
        if not page.locator("#achievementUnlock").is_visible():
            return True
        try:
            page.locator(".achievement-unlock__btn").click(timeout=4000)
        except Exception:  # noqa: BLE001 - 卡在动画/重排中，下一轮再试
            page.wait_for_timeout(400)
        page.wait_for_timeout(350)
    return not page.locator("#achievementUnlock").is_visible()


def close_book_if_open(page):
    """弹层开着就关掉（用例中途切过视图的账号，弹层会一直压着 FAB）"""
    if not page.locator("#stickerModal").is_visible():
        return True
    page.locator("#stickerModalClose").click()
    return wait_until(page, lambda: not page.locator("#stickerModal").is_visible(), desc="弹层收起")


def close_add_panel(page):
    """收起添加面板（它是一层全屏遮罩，开着时点不到列表里的待办）"""
    if page.locator("#addOverlay.add-overlay--show").count():
        page.keyboard.press("Escape")
    return wait_until(page, lambda: page.locator("#addOverlay.add-overlay--show").count() == 0,
                      timeout_ms=6000, desc="添加面板收起")


def heart_excited(pg):
    """顶栏爱心的「紧张心跳」态（presence 检测到对方在线时才亮）——产品级可观测信号"""
    return pg.evaluate(
        "() => { const h = document.getElementById('anniHeart');"
        " return !!(h && h.classList.contains('topbar__heart--excited')); }"
    )


# ===== 页面操作 =====

def badge_on(page):
    """顶栏图鉴红点是否亮（读 class，不受弹层几何影响）"""
    return page.evaluate(
        "() => !document.getElementById('stickerBadge').classList.contains('hidden')"
    )


def seen_keys(page):
    return page.evaluate("() => localStorage.getItem('seenStickerKeys')")


def grid_stable(page, window_ms=600, tries=4):
    """等图鉴网格**停止重绘**（晚到的 setStickers 会重建格子）。

    成就 S4 起，切视图不再重绘图鉴，但启动期仍有异步 setStickers；
    这里等的是「节点身份稳定」这个真实条件，不赌固定毫秒。"""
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
    """打开图鉴弹层并等网格落定"""
    page.locator("#stickerEntry").click()
    if not wait_until(page, lambda: page.locator("#stickerModal").is_visible(), desc="图鉴弹层可见"):
        return False
    if not wait_until(
        page,
        lambda: page.locator("#stickerGrid .sticker-cell").count() > 0
        and page.locator("#stickerGrid").is_visible(),
        timeout_ms=15000,
        desc="图鉴网格渲染完成",
    ):
        return False
    return grid_stable(page)


def open_achievements(page):
    """切到成就视图并等列表渲染（冷启动对账可能还在路上）"""
    if not open_book(page):
        return False
    page.locator("#stickerTabAchievements").click()
    if not wait_until(page, lambda: page.locator("#achievementView").is_visible(), desc="成就视图可见"):
        return False
    return wait_until(
        page,
        lambda: page.locator("#achievementView .achievement-card").count() >= 11,
        timeout_ms=20000,
        desc="成就列表渲染（11 条）",
    )


def close_book(page):
    page.locator("#stickerModalClose").click()
    return wait_until(page, lambda: not page.locator("#stickerModal").is_visible(), desc="弹层收起")


def enable_feedback(page):
    """打开成就反馈层（login() 为其它用例默认关掉了它，本文件要真跑三层反馈）"""
    page.evaluate("() => localStorage.removeItem('__e2e_achievement_feedback')")


def card(page, key):
    """主成就卡片（合体卡的 data-key 与主成就相同，用 data-merge 区分）"""
    return page.locator(
        f"#achievementView .achievement-card[data-key='{key}']:not([data-merge])")


# ===== 数据准备（走产品自己的 RPC）=====

def now_moment():
    """当前时刻（带 +08:00 偏移）—— 让"刚刚解锁"落在反馈的新鲜窗口内"""
    tz = time.strftime("%z")
    return time.strftime("%Y-%m-%dT%H:%M:%S") + f"{tz[:3]}:{tz[3:]}"


def rpc(page, fn, args):
    return page.evaluate(
        """async ([fn, args]) => {
            const m = await import('/js/supabase.js');
            const { data, error } = await m.supabase.rpc(fn, args);
            if (error) return { error: error.message };
            return { data };
        }""",
        [fn, args],
    )


def unlock(page, key, stage=1, progress=None):
    return rpc(page, "unlock_achievement", {
        "p_key": key,
        "p_stage": stage,
        "p_moment": now_moment(),
        "p_progress": progress or {},
    })


def merge(page, key):
    return rpc(page, "merge_achievement", {"p_key": key, "p_moment": now_moment()})


def close_unlock(page, timeout_ms=15000):
    ok = wait_until(page, lambda: page.locator("#achievementUnlock").is_visible(),
                    timeout_ms=timeout_ms, desc="解锁卡弹出")
    if not ok:
        return False
    page.locator(".achievement-unlock__btn").click()
    return wait_until(page, lambda: not page.locator("#achievementUnlock").is_visible(),
                      desc="解锁卡收起")


def capsule_text(page, timeout_ms=10000):
    ok = wait_until(page, lambda: page.locator("#achievementCapsule").is_visible(),
                    timeout_ms=timeout_ms, desc="底部胶囊可见")
    return page.locator("#achievementCapsule").inner_text() if ok else ""


# 先清掉上一次（可能是崩溃的）运行留下的行：否则冷启动会把它们当历史解锁标记已播，
# 用例就再也看不到"新解锁"的反馈层了（首跑踩过，白查半小时）。
cleanup_achievements(TOUCHED_KEYS)

with sync_playwright() as p:
    browser = p.chromium.launch(headless=True)
    ctx_a = browser.new_context(viewport={"width": 390, "height": 844})
    page = ctx_a.new_page()
    page.on("console", lambda m: errors.append(f"A[console.{m.type}] {m.text}") if m.type == "error" else None)
    page.on("pageerror", lambda e: errors.append(f"A[pageerror] {e}"))

    print("== 1. 登录 + 标题行并排入口 ==", flush=True)
    check("alpha 登录成功进入主页", login(page, BASE, TEST_USER, TEST_PASSWORD, timeout_ms=30000), page.url)
    enable_feedback(page)
    check("打开图鉴弹层并落定（网格停止重绘）", open_book(page))
    tab_book = page.locator("#stickerTabBook")
    tab_ach = page.locator("#stickerTabAchievements")
    check("标题行有「收集图鉴」可点文字",
          tab_book.is_visible() and tab_book.inner_text().strip() == "收集图鉴")
    check("标题行有「成就」可点文字",
          tab_ach.is_visible() and tab_ach.inner_text().strip() == "成就")
    check("两个入口同属标题行的同一个 tablist", page.locator(
        '#stickerModal .sticker-modal__heading [role="tablist"] > [role="tab"]').count() == 2)

    print("== 2. 切到成就视图：身份与切换态 ==", flush=True)
    cells_before = page.locator("#stickerGrid .sticker-cell").count()
    seen_before = seen_keys(page)
    # 切换前一刻打标记：只验证"切换本身不重绘"，不把启动期晚到的 setStickers 混进来
    page.wait_for_timeout(800)
    page.evaluate(
        "() => { const c = document.querySelector('#stickerGrid .sticker-cell');"
        " if (c) c.dataset.e2eMarker = 'switch'; }")
    tab_ach.click()
    check("成就视图可见", page.locator("#achievementView").is_visible())
    check("图鉴视图整块隐藏", not page.locator("#stickerBookView").is_visible())
    check("激活态切到「成就」",
          tab_ach.get_attribute("aria-selected") == "true"
          and tab_book.get_attribute("aria-selected") == "false")
    check("弹层无障碍名称变成「成就」",
          page.locator("#stickerModal").get_attribute("aria-label") == "成就")
    check("面板带上成就视图修饰类", page.evaluate(
        "() => document.querySelector('#stickerModal .sticker-modal__panel')"
        ".classList.contains('sticker-modal__panel--achievements')"))
    check("成就列表渲染（11 条）", wait_until(
        page, lambda: page.locator("#achievementView .achievement-card").count() >= 11,
        timeout_ms=20000, desc="列表 11 条"))

    print("== 3. 统计行 + 分组 ==", flush=True)
    stat_text = page.locator(".achievement-stat").inner_text()
    check("统计行含「已解锁 N / 11」", re.search(r"已解锁\s*\d+\s*/\s*11", stat_text) is not None, stat_text)
    check("统计行含「合体 M」", re.search(r"合体\s*\d+", stat_text) is not None, stat_text)
    check("11 条成就全部渲染（不抽条）",
          page.locator("#achievementView .achievement-card").count() == 11)
    groups = page.locator(".achievement-group__label").all_inner_texts()
    check("未解锁条目垫底（有「等你去点亮」分组）", any("等你去点亮" in g for g in groups), str(groups))
    check("已解锁条目落在「YYYY 年 M 月」月份分组", page.evaluate(
        "() => Array.from(document.querySelectorAll('.achievement-group__label'))"
        ".some(g => /\\d{4}\\s*年\\s*\\d{1,2}\\s*月/.test(g.textContent))"
        " || document.querySelectorAll('#achievementView .achievement-card:not(.achievement-card--locked)').length === 0"))

    print("== 4. 灰态：只有图标 + 名称 + 一句 flavor，不泄露条件/次数/星阶 ==", flush=True)
    locked = page.locator("#achievementView .achievement-card--locked").first
    check("有灰态卡片", locked.count() == 1)
    locked_text = locked.inner_text()
    check("灰态不显示星阶", locked.locator(".achievement-stars").count() == 0)
    check("灰态不显示日期", locked.locator(".achievement-card__date").count() == 0)
    check("灰态不显示进度条 / 数字进度", locked.locator(".achievement-card__progress").count() == 0)
    check("灰态文案里没有任何数字（不显示次数 / 还差 N）",
          re.search(r"\d", locked_text) is None, locked_text)
    check("灰态文案 = 味道文案（非真实时刻）",
          any(k in locked_text for k in ("有些事", "也有人", "一切从这里开始", "一件一件",
                                         "来过一次", "某一天", "你们有时", "你们总在",
                                         "你总是在", "有些话")), locked_text)
    page.screenshot(path="/tmp/achievements-view.png", full_page=True)

    print("== 5. 切回图鉴：不重绘、不动已看集合 ==", flush=True)
    tab_book.click()
    check("切回后图鉴视图可见", page.locator("#stickerBookView").is_visible())
    check("切回后成就视图隐藏", not page.locator("#achievementView").is_visible())
    check("格子数不变", page.locator("#stickerGrid .sticker-cell").count() == cells_before,
          f"切前 {cells_before} / 切后 {page.locator('#stickerGrid .sticker-cell').count()}")
    check("网格未被重绘（切换前打的标记仍在 → 不重放入场动画）",
          page.locator('#stickerGrid .sticker-cell[data-e2e-marker="switch"]').count() == 1)
    check("切换期间没有标记贴纸已看", seen_keys(page) == seen_before)

    print("== 6. 双账号：同一份账本的两个人称 ==", flush=True)
    ctx_b = browser.new_context(viewport={"width": 390, "height": 844})
    page_b = ctx_b.new_page()
    page_b.on("console", lambda m: errors.append(f"B[console.{m.type}] {m.text}") if m.type == "error" else None)
    page_b.on("pageerror", lambda e: errors.append(f"B[pageerror] {e}"))
    check("beta 登录成功", login(page_b, BASE, PARTNER_USER, TEST_PASSWORD, timeout_ms=30000), page_b.url)
    enable_feedback(page_b)
    check("beta 打开成就视图", open_achievements(page_b))
    check("两个账号看到同一条统计口径（已解锁数一致）", page.evaluate(
        "() => document.querySelector('.achievement-stat').textContent.replace(/\\s/g, '')")
        == page_b.evaluate(
        "() => document.querySelector('.achievement-stat').textContent.replace(/\\s/g, '')"))

    alpha_id = my_id(page)
    beta_id = my_id(page_b)
    check("拿到两个测试账号的 id（称号读写用）", bool(alpha_id) and bool(beta_id), f"{alpha_id} / {beta_id}")
    # 本文件会写 equipped_title：先清成"从没戴过"，让下文的"默认佩戴"与"未佩戴"两条路都可测
    set_equipped_title(alpha_id, None)
    set_equipped_title(beta_id, None)
    reset_open_count([alpha_id, beta_id])

    print("== 7. 新解锁 → 触发者全屏卡（G-03.1）==", flush=True)
    # alpha 侧保持在成就视图：反馈层在任意界面都应弹出，这里顺便验证"不依赖页面处于成就页"
    tab_ach.click()
    res = unlock(page, "night_owl", 1)
    check("RPC unlock_achievement 写入成功",
          isinstance(res, dict) and "error" not in res, str(res)[:200])
    card_seen = wait_until(page, lambda: page.locator("#achievementUnlock").is_visible(),
                           timeout_ms=15000, desc="alpha 收到全屏解锁卡")
    check("触发者端弹出全屏解锁卡", card_seen)
    if card_seen:
        box = page.evaluate(
            "() => { const r = document.querySelector('.achievement-unlock__card')"
            ".getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)] }")
        check("卡面 286×352（设计稿 02）", box == [286, 352], str(box))
        unlock_text = page.locator("#achievementUnlock").inner_text()
        check("卡面有成就名", "夜猫子" in unlock_text, unlock_text)
        check("卡面有解锁日期", re.search(r"\d+月\d+日", unlock_text) is not None, unlock_text)
        check("卡面有一句文案", "凌晨" in unlock_text or "这个点" in unlock_text, unlock_text)
        check("卡面有双头像署名",
              page.locator("#achievementUnlock .achievement-unlock__face").count() == 2)
        check("署名区分触发者（实）与另一位（淡）",
              page.locator("#achievementUnlock .achievement-unlock__face--on").count() == 1
              and page.locator("#achievementUnlock .achievement-unlock__face--off").count() == 1)
        check("有「收下」按钮",
              page.locator(".achievement-unlock__btn").inner_text().replace(" ", "") == "收下")
        page.screenshot(path="/tmp/achievements-unlock-card.png")

    print("== 8. 对方在线 → 底部胶囊（G-03.4）==", flush=True)
    cap_b = capsule_text(page_b)
    check("对方端出现底部胶囊", cap_b != "", "未出现")
    check("胶囊文案为「ta 帮你们解锁了「夜猫子」」", "ta 帮你们解锁了「夜猫子」" in cap_b, cap_b)
    check("胶囊含三星图标", page_b.locator("#achievementCapsule .achievement-star").count() == 3)
    check("胶囊含「看看」入口", "看看" in cap_b, cap_b)
    page_b.screenshot(path="/tmp/achievements-capsule.png")
    if card_seen:
        close_unlock(page, timeout_ms=3000)
    wait_until(page, lambda: not page.locator("#achievementUnlock").is_visible(), desc="解锁卡已收起")

    print("== 9. 人称随视角切换（G-02.7）==", flush=True)
    a_text = card(page, "night_owl").inner_text()
    b_text = card(page_b, "night_owl").inner_text()
    check("触发者端解锁文案用「你」", "你在凌晨" in a_text, a_text)
    check("另一方端解锁文案用「ta」", "ta 在凌晨" in b_text, b_text)
    check("两侧都不显示触发条件/次数", "次" not in a_text and "次" not in b_text,
          a_text + " | " + b_text)

    print("== 10. 双端去重：同一条成就不再弹（G-03.6）==", flush=True)
    wait_until(page_b, lambda: not page_b.locator("#achievementCapsule").is_visible(),
               timeout_ms=8000, desc="胶囊 4 秒自动消失")
    unlock(page, "night_owl", 1)
    check("重复写入后触发者端不再弹卡",
          not wait_until(page, lambda: page.locator("#achievementUnlock").is_visible(),
                         timeout_ms=4500, desc="（不应出现）第二张卡"))
    check("重复写入后对方端不再弹胶囊",
          not wait_until(page_b, lambda: page_b.locator("#achievementCapsule").is_visible(),
                         timeout_ms=3000, desc="（不应出现）第二个胶囊"))

    print("== 11. 升阶 → 底部胶囊（G-03.2），不是全屏卡 ==", flush=True)
    # 一件一件：无主体成就（文案里不能出现你/ta），升到 ★★ 同时给后文的进度条铺垫
    res = unlock(page, "one_by_one", 2, {"count": 100, "days": 40})
    check("RPC 升阶到 ★★ 成功", isinstance(res, dict) and "error" not in res, str(res)[:200])
    cap_a = capsule_text(page)
    check("触发者端升阶弹底部胶囊", cap_a != "", "未出现")
    check("胶囊主文案为「一件一件 · 升到 ★★」", "一件一件 · 升到 ★★" in cap_a, cap_a)
    check("升阶不弹全屏卡", not page.locator("#achievementUnlock").is_visible())
    check("胶囊高 66 / 圆角 20（设计稿 04）", page.evaluate(
        "() => { const c = document.getElementById('achievementCapsule');"
        " if (!c) return false;"
        " const r = c.getBoundingClientRect(); const s = getComputedStyle(c);"
        " return Math.round(r.height) === 66 && s.borderRadius === '20px' }"))
    cap_b2 = capsule_text(page_b)
    check("对方端也收到升阶胶囊（无主体成就不写你/ta）",
          "一件一件" in cap_b2 and "★★" in cap_b2 and "ta " not in cap_b2, cap_b2)

    print("== 12. 合体：全屏卡 + 合体分组卡片（G-01.5 / 设计稿 05）==", flush=True)
    wait_until(page, lambda: not page.locator("#achievementCapsule").is_visible(),
               timeout_ms=8000, desc="胶囊消失")
    res = merge(page, "night_owl")
    check("RPC merge_achievement 写入成功",
          isinstance(res, dict) and "error" not in res, str(res)[:200])
    # 卡片是队列式展示：等到「这一张」是合体卡（而不是只看"有卡在屏上"）
    merge_seen = wait_until(
        page,
        lambda: page.locator("#achievementUnlock").is_visible()
        and "一起熬过的夜" in page.locator("#achievementUnlock").inner_text(),
        timeout_ms=15000,
        desc="合体全屏卡弹出")
    check("合体弹全屏卡（二次庆祝）", merge_seen)
    if merge_seen:
        check("合体卡面走金色变体",
              page.evaluate("() => document.getElementById('achievementUnlock')"
                            ".classList.contains('achievement-unlock--merge')"))
        check("合体卡名 = 一起熬过的夜",
              "一起熬过的夜" in page.locator("#achievementUnlock").inner_text(),
              page.locator("#achievementUnlock").inner_text())
        page.screenshot(path="/tmp/achievements-merge-unlock.png")
        page.locator(".achievement-unlock__btn").click()
        wait_until(page, lambda: not page.locator("#achievementUnlock").is_visible(),
                   desc="合体卡收起")
    # beta 端也会收到合体卡（各自庆祝一次），收掉避免挡住后续断言
    if page_b.locator("#achievementUnlock").is_visible():
        page_b.locator(".achievement-unlock__btn").click()

    wait_until(page, lambda: page.locator("#achievementView .achievement-card--merge").count() >= 1,
               timeout_ms=12000, desc="合体卡片渲染")
    groups = page.locator(".achievement-group__label").all_inner_texts()
    check("出现「合体」分组", "合体" in [g.strip() for g in groups], str(groups))
    merge_card = page.locator("#achievementView .achievement-card--merge").first
    check("合体卡有「合体」标签",
          merge_card.locator(".achievement-card__tag").inner_text().strip() == "合体")
    check("合体卡有双头像（两个都实心）",
          merge_card.locator(".achievement-card__face").count() == 2)
    check("合体卡文案不是「还差 ta」", "还差" not in merge_card.inner_text(), merge_card.inner_text())
    check("合体卡金边 #f0cd88", page.evaluate(
        "() => getComputedStyle(document.querySelector('#achievementView .achievement-card--merge'))"
        ".borderTopColor === 'rgb(240, 205, 136)'"))
    page.screenshot(path="/tmp/achievements-merge-view.png", full_page=True)

    print("== 13. 「一件一件」是唯一显示数字进度的成就 ==", flush=True)
    wait_until(page, lambda: card(page, "one_by_one").locator(
        ".achievement-card__progress").count() == 1,
        timeout_ms=12000, desc="一件一件进度条出现")
    one = card(page, "one_by_one")
    one_text = one.inner_text()
    check("一件一件显示「N / 365」", re.search(r"\d+\s*/\s*365", one_text) is not None, one_text)
    check("一件一件有进度条", one.locator(".achievement-card__bar").count() == 1)
    check("星阶 3 档、亮 2 颗",
          one.locator(".achievement-star").count() == 3
          and one.locator(".achievement-star--on").count() == 2)
    check("其他已解锁卡不显示数字进度", page.evaluate(
        "() => Array.from(document.querySelectorAll"
        "('#achievementView .achievement-card:not(.achievement-card--locked)'))"
        ".filter(c => c.dataset.key !== 'one_by_one')"
        ".every(c => !c.querySelector('.achievement-card__progress'))"))
    page.screenshot(path="/tmp/achievements-progress.png", full_page=True)

    print("== 13.5 等级 / 养花 / 已获得装饰（S6 §4.1 §4.2）==", flush=True)
    check("顶部有养花插画区", page.locator(".achievement-bloom").count() == 1)
    bloom_box = page.evaluate(
        "() => { const b = document.querySelector('.achievement-bloom').getBoundingClientRect();"
        " return [Math.round(b.height), Math.round(b.width)] }")
    check("养花区高约 80px", 70 <= bloom_box[0] <= 92, str(bloom_box))
    check("养花区是静态 SVG 插画", page.locator(".achievement-bloom__art svg").count() == 1)
    bloom_hint = page.locator(".achievement-bloom__hint").inner_text().strip()
    check("养花区有一行小字（还差 N 份花肥 / 或已开）",
          re.search(r"还差 \d+ 份花肥|花开了", bloom_hint) is not None, bloom_hint)
    check("阶段名在 5 阶之内（种子/芽/叶/花/盛放）",
          page.locator(".achievement-bloom__name").inner_text().strip()
          in ("种子", "芽", "叶", "花", "盛放"))
    bloom_dom = page.evaluate(
        "() => ({ stage: document.querySelector('.achievement-bloom').dataset.stage,"
        " count: document.querySelector('.achievement-bloom').dataset.count })")
    flower = page.evaluate("() => window.__e2eAchievements.flower()")
    check("养花 DOM 与模块快照同口径",
          bloom_dom["stage"] == str(flower["stage"]) and bloom_dom["count"] == str(flower["count"]),
          f"{bloom_dom} vs {flower}")
    # 花肥只数那 8 条非里程碑成就（第一件事 / 一件一件 / 常来看看不产）
    FERTILIZER = {"night_owl", "early_bird", "procrastinator", "cleaner",
                  "telepathy", "heart_sync", "remember_for_them", "ten_letters"}
    snap6 = page.evaluate("""() => {
        const s = window.__e2eAchievements.snapshot();
        return { unlocked: s.unlockedCount, level: s.level, flower: s.flower,
                 keys: s.items.filter((i) => i.achieved).map((i) => i.key) };
    }""")
    expected_fertilizer = len([k for k in snap6["keys"] if k in FERTILIZER])
    check("花肥数 = 已解锁里属于那 8 条的个数",
          snap6["flower"]["count"] == expected_fertilizer,
          f"{snap6['flower']['count']} vs {expected_fertilizer}（已解锁 {snap6['keys']}）")
    check("夜猫子产花肥（已解锁）", "night_owl" in snap6["keys"])
    check("一件一件不产花肥（已解锁但未计入）",
          "one_by_one" in snap6["keys"] and "one_by_one" not in FERTILIZER)
    exp_level = min(6, snap6["unlocked"] // 2 + 1)
    check("等级只由已解锁数算出（min(6, n/2+1)）",
          snap6["level"]["level"] == exp_level, f"{snap6['level']} / 已解锁 {snap6['unlocked']}")
    check("统计行显示 Lv.N",
          page.locator(".achievement-stat__level").inner_text().strip() == f"Lv.{exp_level}")
    rewards_text = page.locator(".achievement-rewards").inner_text()
    check("Lv.2 起显示「已获得 · 头像边框 · 樱」", "头像边框 · 樱" in rewards_text, rewards_text)
    check("未到 Lv.6 不显示「称号金框」", "称号金框" not in rewards_text, rewards_text)
    check("Lv.7 起的灰字当前不出现", "还有更多在路上" not in page.locator("#achievementView").inner_text())
    page.screenshot(path="/tmp/achievements-rewards.png", full_page=True)

    print("== 13.6 称号：默认佩戴 / 更换入口 / 完成文案（S6 §4.4）==", flush=True)
    # 清空 + 重载：称号缓存建在 userMap 上，只有重新进"首次进入"这一趟，
    # 「从没戴过 → 自动戴最新解锁的」才是可复现的（内存缓存不会被库里的 NULL 覆盖）
    set_equipped_title(alpha_id, None)
    reset_open_count([alpha_id, beta_id])
    page.reload()
    check("重载后 App 就绪（首次进入，无称号）", wait_until(
        page, lambda: page.evaluate("() => document.body.dataset.appReady === '1'"),
        timeout_ms=30000, desc="App 就绪"))
    check("重载后收掉可能的全屏解锁卡", dismiss_unlock_card(page))
    check("从没戴过时自动佩戴称号（已落库）", wait_until(
        page, lambda: bool(equipped_title_of(alpha_id)), timeout_ms=20000, desc="默认称号落库"))
    check("重载后重新打开成就视图", open_achievements(page))
    check("本地称号缓存同步", wait_until(
        page, lambda: bool(page.evaluate("() => window.__e2eAchievements.equipped()")),
        timeout_ms=15000, desc="本地称号缓存"))
    equipped_now = page.evaluate("() => window.__e2eAchievements.equipped()")
    latest_name = page.evaluate("""() => {
        const s = window.__e2eAchievements.snapshot();
        const un = s.items.filter((i) => i.achieved).slice()
          .sort((a, b) => (Date.parse(b.lastAt || b.at) || 0) - (Date.parse(a.lastAt || a.at) || 0));
        return un.length ? un[0].name : '';
    }""")
    check("默认称号 = 最近解锁/升阶的那条", equipped_now == latest_name,
          f"{equipped_now} vs {latest_name}")
    check("称号已落库（profiles.equipped_title）", equipped_title_of(alpha_id) == equipped_now,
          str(equipped_title_of(alpha_id)))

    card(page, "night_owl").click()
    sheet = page.locator("[data-testid='achievement-title-sheet']")
    check("点已解锁条目弹出称号 sheet", wait_until(page, lambda: sheet.is_visible(), desc="称号 sheet"))
    check("sheet 复用项目已有的 action-sheet 结构", sheet.locator(".action-sheet").count() == 1)
    sheet_text = sheet.inner_text()
    check("sheet 显示称号名（= 成就名）", "夜猫子" in sheet_text, sheet_text)
    check("sheet 显示解锁日期", re.search(r"\d+月\d+日", sheet_text) is not None, sheet_text)
    check("sheet 有「佩戴」按钮", sheet.locator("[data-testid='achievement-equip-title']").count() == 1)
    if "佩戴中" not in sheet_text:
        sheet.locator("[data-testid='achievement-equip-title']").click()
        check("点佩戴后称号落库为夜猫子", wait_until(
            page, lambda: equipped_title_of(alpha_id) == "夜猫子", timeout_ms=12000, desc="称号落库"))
        check("点佩戴后有提示", "已佩戴称号「夜猫子」" in toast_text(page), toast_text(page))
        check("佩戴后 sheet 收起", wait_until(page, lambda: not sheet.is_visible(), desc="sheet 收起"))
    check("本地称号缓存已更新", page.evaluate("() => window.__e2eAchievements.equipped()") == "夜猫子")
    card(page, "night_owl").click()
    if wait_until(page, lambda: sheet.is_visible(), timeout_ms=6000, desc="称号 sheet 再开"):
        check("已佩戴时按钮显示「佩戴中」", "佩戴中" in sheet.inner_text(), sheet.inner_text())
        sheet.locator(".action-sheet__close").click()
        wait_until(page, lambda: not sheet.is_visible(), desc="sheet 关闭")

    # 完成待办的庆祝文案 = 称号的 P1 展示位
    check("关闭弹层回到列表", close_book(page))
    title_todo = "E2E-测试-称号文案"
    check("添加一条待办（验证称号文案）", add_todo(page, title_todo))
    wait_add_settled(page, title_todo)
    check("收起添加面板", close_add_panel(page))
    page.wait_for_timeout(400)
    page.locator(".todo", has_text=title_todo).first.locator(".todo__check").click()
    titled = wait_until(
        page, lambda: "完成了「" in toast_text(page),
        timeout_ms=10000, desc="完成文案带称号")
    done_text = toast_text(page)
    compact = re.sub(r"\s+", "", done_text)
    check("完成文案形如「夜猫子 完成了「正文」」",
          titled and f"夜猫子完成了「{title_todo}」" in compact, done_text)
    check("称号部分加粗显示", page.locator("#toast .toast__strong").count() == 1
          and page.locator("#toast .toast__strong").inner_text().strip() == "夜猫子")
    check("称号字重 700", page.evaluate(
        "() => getComputedStyle(document.querySelector('#toast .toast__strong')).fontWeight")
        in ("700", "bold"))
    page.screenshot(path="/tmp/achievements-title-toast.png")

    print("== 13.7 presence：切后台 = 离线（S7 · US-09 AC3/AC14）==", flush=True)
    # 判据分两层：
    #   ① presence 记录（S7 改动的直接语义：suspend → untrack，对方立刻看不到；resume → track）
    #   ② 顶栏爱心的「紧张心跳」（产品级观感）：只在 partnerId 解析正确时严格断言 ——
    #      测试库里有第三个账号（admin 看板），partnerId 取"除自己外的第一个"时可能落到它，
    #      那种环境下心跳本来就不会亮（与本期改动无关），跳过并打印原因，不写"已验证"
    page.evaluate("() => { if (window.__e2ePresence) window.__e2ePresence.resume(); }")
    page_b.evaluate("() => { if (window.__e2ePresence) window.__e2ePresence.resume(); }")
    beta_partner = page_b.evaluate("() => window.__e2ePresence ? window.__e2ePresence.partnerId : null")
    heart_ok = beta_partner == alpha_id
    print(f"    presence 诊断：beta.partnerId={beta_partner} / alpha={alpha_id} / 心跳可断={heart_ok}", flush=True)
    check("对方（beta）的 presence 里有 alpha", wait_until(
        page_b, lambda: presence_has(page_b, alpha_id), timeout_ms=25000, desc="beta 看到 alpha 在线"))
    page.evaluate("() => { if (window.__e2ePresence) window.__e2ePresence.suspend(); }")
    check("alpha 切后台（suspend → untrack）后对方立刻看到离线", wait_until(
        page_b, lambda: not presence_has(page_b, alpha_id), timeout_ms=20000, desc="beta 看到 alpha 离线"))
    page.evaluate("() => { if (window.__e2ePresence) window.__e2ePresence.resume(); }")
    check("alpha 回前台（resume → track）后对方重新看到在线", wait_until(
        page_b, lambda: presence_has(page_b, alpha_id), timeout_ms=25000, desc="beta 重新看到 alpha"))
    if heart_ok:
        check("对方在线 → beta 的爱心「紧张心跳」亮起", wait_until(
            page_b, lambda: heart_excited(page_b), timeout_ms=20000, desc="beta 心跳亮起"))
        page.evaluate("() => { if (window.__e2ePresence) window.__e2ePresence.suspend(); }")
        check("alpha 切后台后 beta 的「紧张心跳」熄灭", wait_until(
            page_b, lambda: not heart_excited(page_b), timeout_ms=20000, desc="beta 心跳熄灭"))
        page.evaluate("() => { if (window.__e2ePresence) window.__e2ePresence.resume(); }")
        check("alpha 回前台后 beta 的「紧张心跳」再次亮起", wait_until(
            page_b, lambda: heart_excited(page_b), timeout_ms=25000, desc="beta 心跳再次亮起"))
    else:
        print("    [跳过] 爱心心跳断言：测试库 partnerId 落到第三个账号（admin 看板），"
              "此环境下心跳不会亮（与本期改动无关）", flush=True)
    # 后续用例（14 冷启动）默认从"弹层开着"出发，这里把状态接回去
    wait_toast_gone(page)
    check("重新打开弹层（衔接后续用例）", open_achievements(page))

    print("== 14. 冷启动：历史解锁不补弹，但列表里可见 ==", flush=True)
    close_book(page)
    page.reload()
    wait_until(page, lambda: page.evaluate("() => document.body.dataset.appReady === '1'"),
               timeout_ms=30000, desc="App 就绪")
    page.wait_for_timeout(3000)
    check("刷新后没有补弹解锁卡", not page.locator("#achievementUnlock").is_visible())
    check("刷新后重开成就视图", open_achievements(page))
    check("历史解锁仍在列表里（夜猫子已解锁）",
          "achievement-card--locked" not in (card(page, "night_owl").get_attribute("class") or ""))
    check("合体仍显示", page.locator("#achievementView .achievement-card--merge").count() >= 1)

    print("== 15. 红点语义：成就视图下关闭不清红点 ==", flush=True)
    close_book(page)
    page.evaluate("() => localStorage.setItem('__e2e_force_rarity', 'rare')")
    text = "E2E-测试-成就红点"
    check("添加一条强制隐藏款待办", add_todo(page, text))
    snap = wait_reveal_card(page)
    check("开出卡片弹出（隐藏款）", snap is not None)
    if snap is not None:
        check("开出卡片可关闭", close_reveal_card(page))
    wait_add_settled(page, text)
    check("解锁后图鉴红点亮起", wait_until(page, lambda: badge_on(page), desc="红点亮起"))

    seen_snapshot = seen_keys(page)
    check("打开弹层", open_book(page))
    check("图鉴视图里新贴纸带「新」角标", wait_until(
        page, lambda: page.locator("#stickerGrid .sticker-cell__new").count() >= 1,
        desc="新角标出现"))
    page.locator("#stickerTabAchievements").click()
    check("切到成就视图", page.locator("#achievementView").is_visible())
    check("在成就视图下关闭弹层", close_book(page))
    check("成就视图下关闭后红点仍亮（没看图鉴不能清红点）", badge_on(page))
    check("成就视图下关闭后已看集合未变", seen_keys(page) == seen_snapshot,
          f"前 {seen_snapshot!r} / 后 {seen_keys(page)!r}")

    check("再次打开弹层", open_book(page))
    check("默认仍是「收集图鉴」视图", page.locator("#stickerBookView").is_visible())
    check("在图鉴视图下关闭弹层", close_book(page))
    check("图鉴视图下关闭后红点熄灭",
          wait_until(page, lambda: not badge_on(page), desc="红点熄灭"))
    check("已看集合已写入该贴纸 key",
          "rare_" in (seen_keys(page) or ""), f"实际 {seen_keys(page)!r}")

    print("== 16. 窄屏 360×640：标题行不换行、列表不横向溢出 ==", flush=True)
    page.set_viewport_size({"width": 360, "height": 640})
    open_book(page)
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
    check("窄屏两个入口在同一行（不换行）",
          abs(boxes["book"]["y"] - boxes["ach"]["y"]) < 2, str(boxes))
    check("窄屏「成就」入口不被关闭按钮遮挡",
          boxes["ach"]["right"] <= boxes["close"]["x"] + 1, str(boxes))
    page.locator("#stickerTabAchievements").click()
    wait_until(page, lambda: page.locator("#achievementView .achievement-card").count() >= 11,
               timeout_ms=12000, desc="窄屏成就列表")
    overflow = page.evaluate("""() => {
      const cards = Array.from(document.querySelectorAll('#achievementView .achievement-card'));
      const vw = window.innerWidth;
      return {
        page: document.documentElement.scrollWidth > vw + 1,
        card: cards.some((c) => c.getBoundingClientRect().right > vw + 1),
        stat: document.querySelector('.achievement-stat').getBoundingClientRect().right > vw + 1,
      };
    }""")
    check("窄屏列表不横向溢出", overflow["page"] is False and overflow["card"] is False,
          str(overflow))
    check("窄屏统计行不溢出", overflow["stat"] is False, str(overflow))
    check("窄屏卡片名称不折行（单行省略）", page.evaluate(
        "() => Array.from(document.querySelectorAll('#achievementView .achievement-card__name'))"
        ".every(n => n.scrollHeight <= n.clientHeight + 1)"))
    page.screenshot(path="/tmp/achievements-narrow.png", full_page=True)
    close_book(page)

    print("== 17.5 未佩戴称号：完成文案保持原样（S6 §4.4）==", flush=True)
    # 清空称号 + 重载本端：称号缓存建在 userMap 上，reload 才读得到"未佩戴"
    set_equipped_title(alpha_id, None)
    reset_open_count([alpha_id, beta_id])
    page.reload()
    check("重载后 App 就绪", wait_until(
        page, lambda: page.evaluate("() => document.body.dataset.appReady === '1'"),
        timeout_ms=30000, desc="App 就绪"))
    page.wait_for_timeout(3000)  # 等 Realtime 频道重连（远端完成提示靠它推送）
    plain_todo = "E2E-测试-无称号完成"
    check("beta 收掉遗留的全屏解锁卡", dismiss_unlock_card(page_b))
    check("beta 收起压着 FAB 的弹层", close_book_if_open(page_b))
    check("beta 添加一条待办（无称号路径）", add_todo(page_b, plain_todo))
    wait_add_settled(page_b, plain_todo)
    check("beta 收起添加面板", close_add_panel(page_b))
    page_b.locator(".todo", has_text=plain_todo).first.locator(".todo__check").click()
    seen = wait_until(
        page, lambda: page.locator("#toast.toast--success.toast--show").count() == 1,
        timeout_ms=20000, desc="本端收到对方完成提示")
    plain_text = toast_text(page)
    check("未佩戴称号时不出现「完成了「正文」」句式",
          seen and "完成了「" not in plain_text and "」" not in plain_text, plain_text)
    check("未佩戴称号时没有加粗前缀", page.locator("#toast .toast__strong").count() == 0)
    check("未佩戴时仍是既有鼓励文案之一",
          any(k in plain_text for k in ("太棒了", "又搞定一个", "干净利落",
                                        "一步一步来", "心头一件事")), plain_text)

    print("== 17. 页面报错检查 ==", flush=True)
    real = [e for e in errors
            if "Failed to fetch" not in e and "net::" not in e and "favicon" not in e]
    check("无模块级报错", len(real) == 0, f"错误数 {len(real)}")
    for e in real[:6]:
        print(f"    {e}", flush=True)

    # 称号是 profiles 上的持久态：用完必须清回 null（否则后续用例的完成文案会被前缀污染）
    set_equipped_title(alpha_id, None)
    set_equipped_title(beta_id, None)
    cleanup_test_data()
    cleanup_achievements(TOUCHED_KEYS)
    browser.close()

print("=" * 40, flush=True)
print(f"通过: {results['pass']}  失败: {results['fail']}", flush=True)
sys.exit(0 if results["fail"] == 0 else 1)
