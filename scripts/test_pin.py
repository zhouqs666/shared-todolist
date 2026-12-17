"""
置顶章节 E2E 测试（v2.7.72：置顶从「排序优先级」改成「页首独立章节」）

为什么这个文件必须存在（2026-09-17 补）：
置顶从上线到 v2.7.72 之间**一条测试都没有** —— 于是它在两次改版里静默失效而没人发现：
  · v2.7.68「纸与光」把卡片背景改成不透明纸质渐变后，`.todo--pinned` 的半透明覆盖成了
    页面上唯一没有纸面的卡（视觉语义反转）；
  · v2.7.70 时光章节上线后，分章会对章内重排（按完成时间），`sortTodos` 的置顶优先级被
    整条丢掉 —— 线上两条置顶（迪士尼计划 / 拉臭恐惧消除计划）实际"置顶了却纹丝不动"。
两次都是"点了没反应/看着不对"，但没有任何自动化能发现。本文件把新契约钉住：
置顶项搬到页首「置顶」章、只出现一次、章头小计记"账"并点出差额、名下条目全被置顶时不留空章。

跑法（铁律二：必须连测试库）：
    node scripts/serve-test.mjs          # :3100 独立测试库
    python3 scripts/test_pin.py          # 本文件自动连 3100 + 自证隔离

⚠️ **同一测试库上不要并发跑两个 E2E**（2026-09-17 实测踩到）：本文件有几处断言依赖
"页面上只有我造的这两条"（例如"某天唯一一条被置顶后该天章头消失"）。另一个用例同时在同一
测试库造数据时，页面会多出别人的卡片，这些断言会失败 —— 而报告看起来像布局 bug，实际是
测试环境串台。走 `run-web-e2e.mjs` 时它是**逐个串行**且在每例前归零，不存在这个问题；
手工单跑时请确认没有别的用例在跑。
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from playwright.sync_api import sync_playwright
import re

from e2e_common import(
    resolve_base,
    load_test_creds,
    make_checker,
    cleanup_test_data,
    add_todo,
    login,
    wait_add_settled,
    wait_toast_gone,
    wait_until,
)

BASE = resolve_base()
TEST_USER, TEST_PASSWORD = load_test_creds()
errors = []
check, results = make_checker()

# 页内探针：读章节结构。用 evaluate 而不是散落的 locator 断言 —— 判断"某条待办属于哪个章"
# 必须看**兄弟顺序**（章节头与卡片是 #todoList 的平级子节点），CSS 选择器表达不了这层关系。
JS_CHAPTERS = """() => [...document.querySelectorAll('#todoList > .tl-chap')].map((el) => ({
  key: el.dataset.chapKey,
  label: (el.querySelector('.tl-chap__label') || {}).textContent || '',
  sum: (el.querySelector('.tl-chap__sum') || {}).textContent || '',
  isPinned: el.classList.contains('tl-chap--pinned'),
  // 章头这一行里除文案/小计/分隔线之外的"图形成员"个数（只数直接子元素，图标的 svg 挂在
  // 自己的 span 里，不该被数两次）。v2.7.74 删掉了置顶章头左侧那枚图钉，这里把它钉成结构
  // 不变量：章头是纯文字行，任何图标回来都会被这条断言抓住（旧代码上实测红：__pinned__ = 1）。
  icons: [...el.children].filter((c) =>
    c.tagName === 'SVG' || c.tagName === 'IMG' || c.classList.contains('tl-chap__pin')).length,
}))"""

JS_CHAPTER_OF = """(text) => {
  let cur = null;
  for (const el of document.getElementById('todoList').children) {
    if (el.classList.contains('tl-chap')) cur = el.dataset.chapKey;
    else if (el.classList.contains('todo') && el.textContent.includes(text))
      return { key: cur, isPinned: !!(el.className || '').includes('todo--pinned') };
  }
  return null;
}"""

JS_CARD_COUNT = """(text) =>
  [...document.querySelectorAll('#todoList > .todo')].filter((el) => el.textContent.includes(text)).length"""

# 空 day 章头：章头存在但其后到下一个章头之间一张 .todo 都没有。
# 测试库合法承载业主真机人工数据（见 done_count 注释），「唯一一条被置顶后页面不再有任何
# day 章」不再恒成立；但「不留只有标签的空章头」这个真正的不变量仍然成立且可判定。
JS_EMPTY_DAY_CHAPTERS = """() => {
  const counts = new Map();
  let cur = null;
  for (const el of document.getElementById('todoList').children) {
    if (el.classList.contains('tl-chap')) {
      cur = el.dataset.chapKey || '';
      if (cur.startsWith('day:')) counts.set(cur, 0);
    } else if (el.classList.contains('todo') && counts.has(cur)) {
      counts.set(cur, counts.get(cur) + 1);
    }
  }
  return [...counts.entries()].filter(([, n]) => n === 0).map(([k]) => k);
}"""


def chapters(page):
    return page.evaluate(JS_CHAPTERS)


def chapter_of(page, text):
    return page.evaluate(JS_CHAPTER_OF, text)


def card_count(page, text):
    return page.evaluate(JS_CARD_COUNT, text)


def empty_day_chapters(page):
    return page.evaluate(JS_EMPTY_DAY_CHAPTERS)


def keys(page):
    return [c["key"] for c in chapters(page)]


def pinned_chapter(page):
    return next((c for c in chapters(page) if c["isPinned"]), None)


def day_chapter(page):
    return next((c for c in chapters(page) if c["key"].startswith("day:")), None)


def wait_pin_toast(page, text, timeout_ms=15000):
    """等置顶/取消置顶**写库成功**后的确认 toast（togglePin 在 await db.togglePin 成功后才弹）。

    为什么不能只看页面变化（2026-12-17 实测，docs/cicd-audit.md 记录的既有 flaky 形态）：
      togglePin() 是乐观更新 —— 先 setTodos 让卡片立刻搬进「置顶」章，再异步 PATCH 落库。
      旧代码在 UI 一变就 reload 做「冷启动」断言；若 PATCH 还没完成就被页面卸载截断，
      reload 后置顶状态回退成未置顶 →「冷启动后置顶章仍在页首」失败。
      以「落库成功才弹出的 toast」为准，才是在断言「持久化」而不是「乐观渲染」。
    """
    return wait_until(
        page,
        lambda: page.evaluate(
            "() => { const t = document.getElementById('toast');"
            " return t && t.classList.contains('toast--show') ? t.textContent.trim() : ''; }"
        ) == text,
        timeout_ms=timeout_ms,
        desc=f"置顶状态已落库（提示「{text}」）",
    )


def pin(page, text):
    """右键该卡片 → 菜单 → 置顶；等写库确认 toast 后返回是否成功。"""
    page.locator(".todo", has_text=text).first.click(button="right")
    page.wait_for_selector('.action-sheet__icon-btn[aria-label="置顶"]', timeout=5000)
    page.locator('.action-sheet__icon-btn[aria-label="置顶"]').click()
    return wait_pin_toast(page, "已置顶")


def unpin(page, text):
    """右键该卡片 → 菜单 → 取消置顶；等写库确认 toast 后返回是否成功。"""
    page.locator(".todo", has_text=text).first.click(button="right")
    page.wait_for_selector('.action-sheet__icon-btn[aria-label="取消置顶"]', timeout=5000)
    page.locator('.action-sheet__icon-btn[aria-label="取消置顶"]').click()
    return wait_pin_toast(page, "已取消置顶")


def done_count(sum_text):
    """day 章小计『已完成 N 件』→ N（格式外 -1）。

    【2026-10-06 断言改增量】测试库现在**合法承载业主真机人工数据**（环境切换上线后
    业主直接在测试环境长时间测试，24 条非 E2E 待办实测在场）——day 章小计与页面总
    章节数都掺着人工数据，绝对值断言必然假红（与 admin 统计断言同构，PR#117 已修同款）。
    改为「本用例基线（2 条）+ 差额提示方向」的增量判据，人工数据只增不减不影响。
    """
    m = re.match(r"已完成 (\d+) 件", sum_text or "")
    return int(m.group(1)) if m else -1


A = "E2E-测试-置顶甲"
B = "E2E-测试-置顶乙"

with sync_playwright() as p:
    browser = p.chromium.launch(headless=True)
    page = browser.new_page()
    page.set_default_timeout(15000)
    page.on("console", lambda m: errors.append(f"[{m.type}] {m.text}") if m.type == "error" else None)
    page.on("pageerror", lambda e: errors.append(f"[pageerror] {e}"))

    print("== 1. 登录 ==", flush=True)
    check("登录成功进入主页", login(page, BASE, TEST_USER, TEST_PASSWORD), page.url)

    print("== 2. 添加两条并都完成（构出「今天章有 2 件」）==", flush=True)
    check("甲已添加", add_todo(page, A))
    wait_add_settled(page, A)
    check("乙已添加", add_todo(page, B))
    wait_add_settled(page, B)
    for t in (A, B):
        page.locator(".todo", has_text=t).first.locator(".todo__check").click()
    wait_toast_gone(page)  # 完成后的撤销 toast 会挡住紧接着的右键
    check("两条都落在「今天」章", wait_until(
        page,
        lambda: chapter_of(page, A) and chapter_of(page, A)["key"] == chapter_of(page, B)["key"]
        and (chapter_of(page, A)["key"] or "").startswith("day:"),
        desc="两条完成项归入同一个 day: 章",
    ))
    _sum = (day_chapter(page) or {}).get("sum")
    check("今天章小计 ≥ 已完成 2 件且无置顶差额", done_count(_sum) >= 2 and "在置顶" not in (_sum or ""),
          f"实际 {_sum!r}")
    check("此时没有置顶章（无置顶项 ⇒ 整章不渲染）", pinned_chapter(page) is None)

    print("== 3. 置顶「甲」⇒ 搬到页首「置顶」章 ==", flush=True)
    check("置顶已落库（提示「已置顶」）", pin(page, A))
    check("页首出现「置顶」章", wait_until(
        page, lambda: (pinned_chapter(page) or {}).get("key") == "__pinned__", desc="置顶章出现",
    ))
    pc = pinned_chapter(page) or {}
    check("置顶章在列表最前（页首）", (keys(page) or [None])[0] == "__pinned__", f"实际章的次序 {keys(page)}")
    check("置顶章文案 = 「置顶 · 1」", (pc.get("label"), pc.get("sum")) == ("置顶", "· 1"),
          f"实际 {(pc.get('label'), pc.get('sum'))!r}")
    check("章头只有文字，不带任何图标（v2.7.74 起）", pc.get("icons") == 0,
          f"实际章头图形元素 {pc.get('icons')} 个")
    check("所有章头都不带图标（置顶 / 要做的 / 时光章一致）",
          all(c.get("icons") == 0 for c in chapters(page)),
          f"实际 {[(c.get('key'), c.get('icons')) for c in chapters(page)]}")
    check("甲落在置顶章内", (chapter_of(page, A) or {}).get("key") == "__pinned__",
          f"实际 {(chapter_of(page, A) or {}).get('key')!r}")
    check("甲只出现一次（不在时光章里重复出现）", card_count(page, A) == 1, f"实际 {card_count(page, A)} 次")
    check("乙仍在今天章", (chapter_of(page, B) or {}).get("key", "").startswith("day:"),
          f"实际 {(chapter_of(page, B) or {}).get('key')!r}")
    _sum = (day_chapter(page) or {}).get("sum")
    check("今天章小计仍记那天的账，并把差额点出来",
          done_count(_sum) >= 2 and "（1 件在置顶）" in (_sum or ""),
          f"实际 {_sum!r}")
    page.screenshot(path="/tmp/pin-e2e-pinned.png", full_page=True)

    print("== 4. 冷启动（持久化 + 冷启动渲染）==", flush=True)
    page.reload(wait_until="domcontentloaded")
    page.wait_for_selector("body[data-app-ready='1']", timeout=30000)
    # 首屏基线落地后再断言：只等 app-ready 时列表可能还没拉回来，断言读到的是空列表/半成品
    page.wait_for_selector("body[data-list-ready='1']", timeout=30000)
    check("冷启动后置顶章仍在页首", wait_until(
        page, lambda: (keys(page) or [None])[0] == "__pinned__", desc="冷启动后置顶章仍在最前",
    ))
    check("冷启动后甲仍在置顶章内", (chapter_of(page, A) or {}).get("key") == "__pinned__",
          f"实际 {(chapter_of(page, A) or {}).get('key')!r}")

    print("== 5. 取消置顶 ⇒ 卡片回原位、章消失 ==", flush=True)
    unpin(page, A)
    check("取消置顶后置顶章消失", wait_until(
        page, lambda: pinned_chapter(page) is None, desc="无置顶项时置顶章不再渲染",
    ))
    check("甲回到今天章", (chapter_of(page, A) or {}).get("key", "").startswith("day:"),
          f"实际 {(chapter_of(page, A) or {}).get('key')!r}")
    _sum = (day_chapter(page) or {}).get("sum")
    check("今天章小计回到「已完成 N 件」（差额提示随之消失）",
          done_count(_sum) >= 2 and "在置顶" not in (_sum or ""),
          f"实际 {_sum!r}")

    print("== 6. 名下条目全被置顶 ⇒ 不留空章头 ==", flush=True)
    page.locator(".todo", has_text=B).first.click(button="right")
    page.wait_for_selector('.action-sheet__icon-btn[aria-label="删除"]', timeout=5000)
    page.locator('.action-sheet__icon-btn[aria-label="删除"]').click()
    wait_toast_gone(page)
    check("乙已离开主列表（今天章只剩甲）", wait_until(
        page, lambda: card_count(page, B) == 0, desc="乙从主列表消失",
    ))
    pin(page, A)
    # 人工数据在场时 day 章会因其它卡片继续存在；真正的不变量是「不留只有标签的空章头」：
    # 无人工数据时今天章整个消失（counts 里没有 day: 项，空列表），有人工数据时该日章仍有卡。
    check("唯一一条被置顶后不留空 day 章头（无人工数据时该天章头不再渲染）", wait_until(
        page,
        lambda: len(empty_day_chapters(page)) == 0,
        desc="无空 day 章头",
    ), f"空章={empty_day_chapters(page)} keys={keys(page)}")
    # 「页面总 keys 恰好一个」依赖测试库纯净——该前提已被真机人工数据永久打破（见 done_count 注释）。
    # 本用例不变量收窄为：甲在置顶章 + 页面无 day: 章（上一条已断言）+ 乙不在页面（上一条已断言）
    check("此时甲在置顶章（页面唯一性不作断言）",
          (chapter_of(page, A) or {}).get("key") == "__pinned__",
          f"实际 keys={keys(page)} 甲章={(chapter_of(page, A) or {}).get('key')!r}")

    print("== 7. 取消置顶 ⇒ 该天章头回来 ==", flush=True)
    unpin(page, A)
    check("取消置顶后 day: 章头恢复，甲回到其中", wait_until(
        page,
        lambda: (chapter_of(page, A) or {}).get("key", "").startswith("day:"),
        desc="day: 章头恢复且甲在其内",
    ))

    print("== 8. 对端设备（Realtime 双账号）==", flush=True)
    # 为什么要这一节：置顶的写入方是本端，但「卡片搬到页首」必须**对方端也照着变** ——
    # 两个人共用一个列表，一端置顶而另一端看不到，就等于这功能只对一半人有效。
    # 前面的步骤都只在本端往返（含冷启动），碰不到 Realtime 这条链。
    context2 = browser.new_context()
    page2 = context2.new_page()
    page2.set_default_timeout(15000)
    second_user = os.environ.get("E2E_SECOND_ACCOUNT", "e2e-beta")
    check("第二账号登录成功", login(page2, BASE, second_user, TEST_PASSWORD), page2.url)
    # 等 Realtime 订阅真正开始推送：本项目已记录「订阅变 SUBSCRIBED 后仍需 ~2-3 秒」，
    # 这里等的是一个观察窗口（被测对象的已知时序），不是拿固定毫秒去赌某个异步过程。
    page2.wait_for_timeout(4000)
    check("对端此时没有置顶章（基线：本端已取消置顶）", (page2.evaluate(JS_CHAPTERS) or [None])[0] is not None
          and not any(c["isPinned"] for c in page2.evaluate(JS_CHAPTERS)),
          f"对端章节 {page2.evaluate(JS_CHAPTERS)}")

    pin(page, A)  # 本端置顶
    check("对端**不刷新**就看到置顶章出现（Realtime）", wait_until(
        page2,
        lambda: (page2.evaluate(JS_CHAPTERS) or [None])[0].get("isPinned"),
        desc="对端出现置顶章",
    ))
    check("对端置顶章内就是甲", wait_until(
        page2,
        lambda: (page2.evaluate(JS_CHAPTER_OF, A) or {}).get("key") == "__pinned__",
        desc="对端甲落在置顶章内",
    ))

    unpin(page2, A)  # 对端取消置顶 → 反方向也要同步
    check("本端**不刷新**看到置顶章消失（反方向 Realtime）", wait_until(
        page,
        lambda: pinned_chapter(page) is None,
        desc="本端置顶章消失",
    ))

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
