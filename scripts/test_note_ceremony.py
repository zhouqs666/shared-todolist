"""
心里话 · 3D 玩具 / 弹簧果冻动效 E2E 测试（2026-12-30 定稿落地）

覆盖真实双端链路：发送两段收点顺序（弹窗先关、顶栏接收后至）与收尾复位、铃铛首亮、
阅读态（云朵信箱封窗 + 玫瑰纸页、无任何关闭入口：无 X / 点空白 / ESC 不关闭）、逐字充能/光爆第一收点/弹窗淡出/顶栏第二收点、
阅后即焚（deleteNote PATCH 落库 + 重载铃铛熄灭）、多条翻页逐条即焚、reduced-motion 降级即时收尾。
逐字渲染/样式/阶段回调/充能光珠等细节断言已下沉 PR 门禁 scripts/test_note_ceremony_component.mjs。

跑法（铁律二）：node scripts/serve-test.mjs（:3100）→ python3 scripts/test_note_ceremony.py。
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
    login,
    wait_until, wait_realtime_joined,
)

BASE = resolve_base()
TEST_USER, TEST_PASSWORD = load_test_creds()
SECOND_USER = os.environ.get("E2E_SECOND_ACCOUNT", "e2e-beta")
errors = []
burn_patches = {}
check, results = make_checker()

# 事件顺序探针：记录弹窗 hidden 与桃心 receive 出现的相对时刻（与时序解耦的顺序断言用）
ORDER_PROBE = """() => {
  window.__order = {modalHidden: null, heartAdd: null};
  const t0 = performance.now();
  const h = document.getElementById('anniHeart');
  const m = document.getElementById('noteModal');
  new MutationObserver(() => {
    if (m.hidden && window.__order.modalHidden === null) window.__order.modalHidden = Math.round(performance.now() - t0);
  }).observe(m, {attributes: true, attributeFilter: ['hidden']});
  new MutationObserver(() => {
    if (h.className.includes('topbar__heart--receive') && window.__order.heartAdd === null) {
      window.__order.heartAdd = Math.round(performance.now() - t0);
    }
  }).observe(h, {attributes: true});
}"""

NOTE_SEND = "E2E-测试-心里话-发送收点"
NOTE_FLIP_A = "E2E-测试-心里话-翻页甲"
NOTE_FLIP_B = "E2E-测试-心里话-翻页乙"
NOTE_RM = "E2E-测试-心里话-降级"


def watch(page, tag):
    page.on("console", lambda m: errors.append(f"[{tag}][{m.type}] {m.text}") if m.type == "error" else None)
    page.on("pageerror", lambda e: errors.append(f"[{tag}][pageerror] {e}"))
    burn_patches[tag] = 0
    page.on("response", lambda r: burn_patches.__setitem__(tag, burn_patches[tag] + 1)
            if r.request.method == "PATCH" and "/rest/v1/daily_notes" in r.url
            and "deleted_at" in (r.request.post_data or "") else None)


def wait_burn_persisted(page, tag, prev, count=1, timeout_ms=8000):
    """等阅后即焚链 markNoteRead→deleteNote 的 delete PATCH 落库（替代固定 3s sleep）；count=条数。"""
    return wait_until(page, lambda: burn_patches.get(tag, 0) >= prev + count, timeout_ms=timeout_ms,
                      desc=f"{tag} 阅后即焚 deleteNote PATCH 落库 ×{count}")


def send_note(page, text, wait_closed=True):
    """A 端经 UI 发一条心里话；wait_closed=False 供观察中间态，默认等发送闭环。"""
    page.click("#anniHeart")
    page.wait_for_selector("#writeNoteBtn", state="visible", timeout=8000)
    page.click("#writeNoteBtn")
    page.wait_for_selector("#noteInput", state="visible", timeout=8000)
    page.fill("#noteInput", text)
    page.click("#noteSend")
    if wait_closed:
        page.wait_for_selector("#noteModal", state="hidden", timeout=8000)


def long_press_cherish(page, hold_ms=700, sample_lit=True):
    """在「长按珍藏」按钮上真实长按；抽样中途逐字点亮 + 紧贴按钮进度环充能（无外圈暖光/印章）。"""
    box = page.locator("#noteDismiss").bounding_box()
    page.mouse.move(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2)
    page.mouse.down()
    lit_mid, charging = 0, False
    if sample_lit:
        page.wait_for_timeout(min(300, hold_ms // 2))
        lit_mid = page.locator(".note-read__char--lit").count()
        ring_off = page.evaluate("() => parseFloat(document.querySelector('.note-read__dismiss-ring rect')?.style.strokeDashoffset || '100')")
        charging = ("note-read__dismiss--pressing" in (page.locator("#noteDismiss").get_attribute("class") or "")
                    and ring_off < 100 and page.locator(".note-read__dismiss-glow, .note-read__dismiss-warmring, .note-read__seal, .note-read__close").count() == 0)
    page.wait_for_timeout(max(0, hold_ms - (300 if sample_lit else 0)))
    page.mouse.up()
    return lit_mid, charging

with sync_playwright() as p:
    browser = p.chromium.launch()
    ctx_a = browser.new_context(viewport={"width": 390, "height": 844})
    ctx_b = browser.new_context(viewport={"width": 390, "height": 844})
    a = ctx_a.new_page()
    b = ctx_b.new_page()
    a.set_default_timeout(15000)
    b.set_default_timeout(15000)
    watch(a, "A")
    watch(b, "B")

    print("\n== 1. 发送路径：两段收点（弹窗先关，顶栏接收随后可见） ==", flush=True)
    check("A 登录成功", login(a, BASE, TEST_USER, TEST_PASSWORD, wait_list=False), a.url)
    # 顺序探针语义「弹窗先关、接收后至」；绝对值受 click actionability 影响会 flaky。
    a.evaluate(ORDER_PROBE)
    send_note(a, NOTE_SEND, wait_closed=False)
    check("发送动效启动：按钮蓄力（nm-press）+ 全屏动效层 .nm-layer--send", wait_until(
        a, lambda: "nm-press" in (a.locator("#noteSend").get_attribute("class") or "")
        and a.locator(".nm-layer--send").count() > 0, 6000, "发送动效启动",
    ))
    check("发送收点顺序正确（弹窗先关、接收后至）且动效收尾复位", wait_until(
        a,
        lambda: (lambda o: bool(o) and o["modalHidden"] is not None and o["heartAdd"] is not None
                and o["modalHidden"] < o["heartAdd"])(a.evaluate("() => window.__order"))
        and a.locator(".nm-layer--send").count() == 0 and not a.locator("#noteSend").is_disabled(),
        8000, "发送收点顺序与收尾复位",
    ))

    print("\n== 2. 铃铛首亮（B 端 Realtime 收到）+ 阅读态 ==", flush=True)
    check("B 登录成功", login(b, BASE, SECOND_USER, TEST_PASSWORD, wait_list=False), b.url)
    # Realtime 双端同步：不刷新页面，等铃铛自己亮（订阅惯性 2-3s，给 15s 窗口）
    check("铃铛经 Realtime 首亮",
          wait_until(b, lambda: b.locator("#noteBell").is_visible(), 15000, "铃铛出现"))
    check("铃铛含入场动画 class（P1-10）",
          wait_until(b, lambda: "note-bell--arrive" in (b.locator("#noteBell").get_attribute("class") or ""), 3000, "铃铛入场"))
    b.click("#noteBell")
    check("阅读态打开", wait_until(b, lambda: b.locator("#noteRead").is_visible(), 5000, "阅读态"))
    content = b.locator("#noteContent").text_content() or ""  # --show 首帧 opacity=0 时 innerText 为空串
    # 阅读页没有任何关闭入口：无 #noteReadClose，点空白/ESC 均不关闭不消费（退出只能「下一条」/长按「珍藏」）
    b.mouse.click(6, 420); b.keyboard.press("Escape"); b.wait_for_timeout(350)
    no_close = (b.locator("#noteReadClose, .note-read__close").count() == 0
                and b.locator("#noteRead").is_visible() and b.locator("#noteModal").is_visible()
                and b.locator("#noteBell").is_visible() and "1 条" in (b.locator("#noteBell").get_attribute("aria-label") or ""))
    check("留言正确/按钮「长按珍藏」，无任何关闭入口（无 X，ESC/点空白均不关闭且不消费）", wait_until(
        b, lambda: NOTE_SEND in content and b.locator(".note-read__dismiss-text").text_content() == "长按珍藏",
        5000, "阅读态文案") and no_close, f"no_close={no_close}")

    print("\n== 3. 充能 + 珍藏仪式（3D 玩具 / 弹簧果冻）：两段收点 + 阅后即焚 ==", flush=True)
    burn_before = burn_patches["B"]
    lit_mid, charging = long_press_cherish(b, hold_ms=700)
    check("长按中途逐字点亮 + 进度环充能（紧贴按钮，无外圈暖光/印章，P0#5）", lit_mid > 0 and charging, f"lit={lit_mid} charging={charging}")
    # 收点必须弹窗仍在（曾被长按 click 穿透误关），连暗场 class 与可见性一起断言。
    check("仪式暗场 + 第一收点：封缄桃心位置光爆（弹窗仍在，收点可见）", wait_until(
        b,
        lambda: "note-read--ceremony" in (b.locator("#noteRead").get_attribute("class") or "")
        and b.locator('.nm-layer--cherish[data-phase="seal"]').count() > 0 and b.locator("#noteModal").is_visible(),
        6000, "暗场与光爆接收"))
    check("弹窗在仪式尾段淡出（onModalFade）",
          wait_until(b, lambda: b.locator("#noteModal").is_hidden(), 8000, "弹窗关闭"))
    check("第二收点：顶栏桃心接收（弹窗已隐，全程可见）",
          wait_until(b, lambda: "topbar__heart--receive" in (b.locator("#anniHeart").get_attribute("class") or ""), 4000, "顶栏接收"))
    # 阅后即焚：等 done 里焚毁链（markNoteRead → deleteNote）真实 PATCH 落定再重载（否则会掐断在途 fetch）
    burned = wait_burn_persisted(b, "B", burn_before)
    b.reload(wait_until="commit")
    b.wait_for_selector("body[data-app-ready='1']", timeout=20000)
    check("焚毁 PATCH 已落库且重载后铃铛熄灭（留言已从库中焚毁）",
          burned and wait_until(b, lambda: b.locator("#noteBell").is_hidden(), 8000, "铃铛熄灭"))
    # 关键同步点：reload 后等主 Realtime 频道真正 joined（替代固定等 4.5s 订阅惯性）
    wait_realtime_joined(b, "realtime:todos-changes", desc="B 重载后主 Realtime 频道 joined")

    print("\n== 4. 多条翻页：逐条即焚（P1-12 实测点） ==", flush=True)
    send_note(a, NOTE_FLIP_A)
    send_note(a, NOTE_FLIP_B)
    # 等「两条未读」再点开（aria-label 是产品可观测信号）：铃铛首条就亮，早开会绑死单条手势。
    check("B 收到两条未读（Realtime）",
          wait_until(b, lambda: "2 条" in (b.locator("#noteBell").get_attribute("aria-label") or ""),
                     15000, "两条未读"))
    b.click("#noteBell")
    check("多条时按钮文案为「下一条」",
          wait_until(b, lambda: b.locator(".note-read__dismiss-text").text_content() == "下一条", 5000, "下一条文案"))
    first_content = b.locator("#noteContent").text_content() or ""
    burn_before2 = burn_patches["B"]
    b.click("#noteDismiss")
    flipped = wait_until(b, lambda: (b.locator("#noteContent").text_content() or "") != first_content, 5000, "翻页")
    second_content = b.locator("#noteContent").text_content() or ""
    check("点按翻页到第二条（内容变化且为两条之一）",
          flipped and (NOTE_FLIP_A in second_content or NOTE_FLIP_B in second_content),
          f"实际: {second_content[:30]}")
    long_press_cherish(b, hold_ms=700, sample_lit=False)
    check("最后一条仪式完成（弹窗关闭且无珍藏 toast）",
          wait_until(b, lambda: b.locator("#noteModal").is_hidden() and b.locator(".toast").count() == 0, 10000, "弹窗关闭"))
    burned2 = wait_burn_persisted(b, "B", burn_before2, count=2)
    b.reload(wait_until="commit")
    b.wait_for_selector("body[data-app-ready='1']", timeout=20000)
    check("两条均焚毁（PATCH 落库）且铃铛熄灭",
          burned2 and wait_until(b, lambda: b.locator("#noteBell").is_hidden(), 8000, "铃铛熄灭"))

    print("\n== 5. reduced-motion 降级：无动画也要完成 + 焚毁 ==", flush=True)
    ctx_rm = browser.new_context(viewport={"width": 390, "height": 844}, reduced_motion="reduce")
    b2 = ctx_rm.new_page()
    b2.set_default_timeout(15000)
    watch(b2, "B2")
    send_note(a, NOTE_RM)
    check("降级端登录成功", login(b2, BASE, SECOND_USER, TEST_PASSWORD, wait_list=False), b2.url)
    check("降级端铃铛亮起", wait_until(b2, lambda: b2.locator("#noteBell").is_visible(), 15000, "铃铛出现"))
    b2.click("#noteBell")
    check("降级端阅读态打开",
          wait_until(b2, lambda: b2.locator("#noteRead").is_visible(), 5000, "阅读态"))
    burn_before_rm = burn_patches["B2"]
    long_press_cherish(b2, hold_ms=700, sample_lit=False)
    # 降级路径应立即收尾（note-motion.js runNoteCherish 直接 done），不进 4s 仪式
    check("降级路径立即关闭弹窗（不等 4s 仪式）",
          wait_until(b2, lambda: b2.locator("#noteModal").is_hidden(), 8000, "弹窗关闭"))
    burned_rm = wait_burn_persisted(b2, "B2", burn_before_rm)
    b2.reload(wait_until="commit")
    b2.wait_for_selector("body[data-app-ready='1']", timeout=20000)
    check("降级路径照常焚毁（PATCH 落库）且铃铛熄灭",
          burned_rm and wait_until(b2, lambda: b2.locator("#noteBell").is_hidden(), 8000, "铃铛熄灭"))
    # 汇总
    print(f"\n== 结果: {results['pass']} 通过 / {results['fail']} 失败 ==", flush=True)
    if errors:
        print(f"\n控制台错误 ({len(errors)}):", flush=True)
        for e in errors[:10]:
            print(f"  {e}", flush=True)

    browser.close()

if os.environ.get("E2E_RUNNER") != "1": cleanup_test_data()  # 跑批器每文件前已归零
sys.exit(1 if results["fail"] > 0 else 0)
