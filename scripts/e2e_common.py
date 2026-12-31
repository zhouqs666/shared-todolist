"""
E2E 测试公共模块 —— 铁律一：测试必须物理隔离生产库

背景（2026-09-14 事故）：
    scripts/test_*.py 原本直连 http://localhost:3000（生产库托管的 public/），
    调试期间在生产库创建 27 条测试待办，并误解锁 legendary_1 传说贴纸。

    「测试用 E2E- 前缀 + 测完清理」这种软约定挡不住事故——清理在软删除语义下
    只是进回收站，且盲盒开奖发生在「添加」瞬间，开出的贴纸无法通过清待办撤销。

本模块提供两道硬闸：
    1. resolve_base()      —— 默认指向测试服务器（3100），不再默认 3000
    2. assert_test_server() —— 连上后必须自证是测试库，否则拒绝运行（fail-closed）

用法（每个 scripts/test_*.py 开头）：
    import os, sys
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    from e2e_common import resolve_base, load_test_creds, make_checker

    BASE = resolve_base()                    # 隔离校验不过就直接退出
    USERNAME, PASSWORD = load_test_creds()   # 测试库账号，非生产密码
    check = make_checker()
"""

import json
import os
import re
import sys
import time
import urllib.error
import urllib.request

# 与本项目生产库对应的「测试服务器」默认端口（见 scripts/serve-test.mjs）
DEFAULT_TEST_BASE = "http://localhost:3100"
# 生产库托管端口——明确禁止测试脚本使用
FORBIDDEN_PROD_PORTS = {"3000"}

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def _fail(msg):
    bar = "=" * 62
    print(f"\n{bar}", flush=True)
    print("✗ 铁律一拦截：测试不可连生产库，已拒绝运行", flush=True)
    print(bar, flush=True)
    print(msg, flush=True)
    print(f"{bar}\n", flush=True)
    sys.exit(2)


def _load_dotenv(path):
    if not os.path.exists(path):
        return {}
    out = {}
    with open(path, encoding="utf-8") as f:
        for line in f:
            t = line.strip()
            if not t or t.startswith("#") or "=" not in t:
                continue
            k, v = t.split("=", 1)
            out[k.strip()] = v.strip().strip('"').strip("'")
    return out


def resolve_base():
    """解析测试基址并做隔离校验。校验不过 → sys.exit(2)。

    环境变量 E2E_BASE 可覆盖，但仍必须通过隔离校验。
    """
    base = os.environ.get("E2E_BASE", DEFAULT_TEST_BASE).rstrip("/")

    # 显式拦 3000：那是 scripts/serve.mjs（生产库）的端口
    port = base.rsplit(":", 1)[-1]
    if port in FORBIDDEN_PROD_PORTS:
        _fail(
            f"E2E_BASE 指向 {base}（端口 {port}），那是托管生产库的服务。\n"
            "  请改用测试服务器：node scripts/serve-test.mjs   → http://localhost:3100"
        )

    assert_test_server(base)
    return base


def assert_test_server(base):
    """向 {base}/__dbinfo 求证：这必须是测试库服务器（fail-closed）。"""
    url = f"{base}/__dbinfo"
    try:
        with urllib.request.urlopen(url, timeout=5) as resp:
            raw = resp.read().decode("utf-8")
    except urllib.error.URLError as e:
        _fail(
            f"无法连接测试服务器 {base}（{e}）。\n"
            "  请先启动：node scripts/serve-test.mjs"
        )

    try:
        info = json.loads(raw)
    except (ValueError, TypeError):
        _fail(
            f"{base}/__dbinfo 未返回合法 JSON。\n"
            "  说明该服务的隔离性无法自证（可能是生产服务器 scripts/serve.mjs），拒绝运行。"
        )

    if info.get("project") != "test" or info.get("isolated") is not True:
        _fail(f"{base}/__dbinfo 自证不是测试库：{info}")

    prod = info.get("prodUrl")
    if not prod or info.get("supabaseUrl") == prod:
        _fail(f"{base} 的 supabaseUrl 与生产库相同：{info}")

    print(f"[隔离校验通过] 测试库: {info.get('supabaseUrl')}", flush=True)
    print(f"[隔离校验通过] 生产库: {prod}（本测试绝不触碰）", flush=True)


def load_test_creds():
    """从 app-e2e/.env.test 读测试账号（测试库专用密码，非生产密码）。"""
    env = _load_dotenv(os.path.join(ROOT, "app-e2e", ".env.test"))
    user = env.get("E2E_TEST_USERNAME")
    pwd = env.get("E2E_TEST_PASSWORD")
    if not user or not pwd:
        _fail(
            "app-e2e/.env.test 缺少 E2E_TEST_USERNAME / E2E_TEST_PASSWORD。\n"
            "  测试账号必须来自测试库，禁止使用生产账号密码。"
        )
    return user, pwd


class StepClock:
    """步骤计时器（2026-12-30 P3）：相邻 check 之间的耗时与自创建起的累计耗时。

    为什么要在断言行上打耗时：CI 里拿不到「哪个步骤吃了时间」——运行器此前用 spawnSync
    捕获子进程 stdout、文件结束才一次性打印（同一文件所有行时间戳相同），流式转发后
    行级耗时仍需可读数据做预算归因；本地跑没有 Actions 时间戳，也靠它。
    """

    def __init__(self):
        self._t0 = time.monotonic()
        self._prev = self._t0

    def mark(self):
        now = time.monotonic()
        dt = now - self._prev
        self._prev = now
        return dt, now - self._t0


def format_timing(dt, total):
    """断言行尾的耗时后缀：距上一次 check 的增量 / 距 make_checker 创建的累计。"""
    return f"  ⏱ +{dt:.1f}s / 累计 {total:.1f}s"


def make_checker():
    """返回 (check, results)，与原各测试脚本的 check 签名保持一致。

    P3（2026-12-30）：每条断言行尾附「⏱ 距上次 / 累计」耗时，供时长预算做步骤级归因；
    判定与计数口径不变（仍只数 pass/fail）。
    """
    results = {"pass": 0, "fail": 0}
    clock = StepClock()

    def check(name, cond, detail=""):
        dt, total = clock.mark()
        tail = format_timing(dt, total)
        if cond:
            results["pass"] += 1
            print(f"  OK {name}{tail}", flush=True)
        else:
            results["fail"] += 1
            print(f"  FAIL {name} {detail}{tail}", flush=True)

    return check, results


# ============================================================================
# 显式等待与交互助手（flaky 治理）
#
# 为什么要有这一段（2026-09-14 批次 C）：
#   原 4 个脚本里散落 20 多处 page.wait_for_timeout(N)，其中多数不是「需要等这么久」，
#   而是「在赌这段时间够」——赌注是 CI 机器比本地慢几倍。本项目已经为同一类错误
#   付过学费：模拟器 E2E 的超时值按本地手感设，CI 上连挂 4 轮（见学习方案阶段 3 坑 4）。
#   行业实践（测试金字塔 §3.5）：99% 的 flaky 来自等待逻辑 —— 把「等多久」换成「等什么条件」，
#   命中即返回，慢机器上自动延长，快机器上不浪费时间。
# ============================================================================


def wait_until(page, fn, timeout_ms=10000, desc="条件", interval_ms=30):
    """显式等待：轮询 fn() 直到为真。返回 True/False（不抛异常，交给调用方 check 判定）。

    fn 里可以抛异常（元素暂时不存在等），异常视为「条件未成立」，最后会把最后一次的值打出来
    便于失败时定位 —— 失败信息必须能回答问题，而不是只报一个超时。

    超时**必然留证据**：截图存到 /tmp，并把路径打出来。CI（e2e-web-full.yml）失败时会
    归档 `/tmp/*.png`，于是「失败 → 先看截图」这条方法论在流水线里成立，
    不用等人肉复现（阶段 3 的教训：日志里的「元素找不到」永远只是表层现象）。
    """
    deadline = time.monotonic() + timeout_ms / 1000
    last = None
    while time.monotonic() < deadline:
        try:
            last = fn()
            if last:
                return True
        except Exception as e:  # noqa: BLE001 - 条件探测期的异常一律视为「未成立」
            last = f"{type(e).__name__}: {e}"
        page.wait_for_timeout(interval_ms)
    print(f"    [等待超时] {desc}（{timeout_ms}ms）；最后一次取值：{last}", flush=True)
    try:
        slug = re.sub(r"[^0-9A-Za-z\u4e00-\u9fff]+", "-", desc)[:40].strip("-") or "timeout"
        shot = f"/tmp/e2e-timeout-{slug}-{int(time.time())}.png"
        page.screenshot(path=shot, full_page=True)
        print(f"    [超时证据] 截图已存 {shot}（CI 会作为制品归档）", flush=True)
    except Exception as e:  # noqa: BLE001 - 截图失败不能掩盖原本的超时
        print(f"    [超时证据] 截图失败：{e}", flush=True)
    return False


REALTIME_SETTLE_MS = 3000  # product realtime.js: SUBSCRIBED 后仍需 ~2-3s 才真正开始推送


def wait_realtime_joined(page, topics, timeout_ms=8000, desc="Realtime 频道 joined", settle_ms=REALTIME_SETTLE_MS):
    """等指定 Supabase Realtime 频道 state=joined（替代固定 4~4.5s sleep 等订阅惯性）。

    通过页面内动态 import 已加载的 /js/supabase.js，读取 getChannels() 的公开 state；
    不新增产品钩子、不发写请求。joined 后再留 settle_ms 让服务端推送槽就绪。
    """
    if isinstance(topics, str):
        topics = [topics]

    def _ready():
        return page.evaluate("""async (topics) => {
          try {
            const m = await import('/js/supabase.js');
            const cs = m.supabase.getChannels ? m.supabase.getChannels() : [];
            return topics.every((t) => cs.some((c) => c.topic === t && c.state === 'joined'));
          } catch (_e) { return false; }
        }""", topics)

    ok = wait_until(page, _ready, timeout_ms=timeout_ms, desc=desc, interval_ms=30)
    if ok and settle_ms > 0:
        page.wait_for_timeout(settle_ms)
    return ok


def login(page, base, username, password, timeout_ms=30000, wait_list=True):
    """登录并等到应用**可交互**为止。返回是否已离开登录页。

    就绪信号用 body[data-app-ready]（app.js 在 bindEvents() 之后打上的标记），
    而不是「等 1500ms 猜事件绑好了」。这一处不是洁癖：头像（renderMe）出现时，
    app 还差一个 await db.listProfiles() 才走到 bindEvents()，此时点 FAB / 图鉴入口
    会点在尚未绑定的处理器上 —— 本项目的 test_sticker_wiggle.mjs 就被这个竞态
    长期误诊为「CI flaky」（2026-09-14 定位，见 CODE-REVIEW F2）。

    登录前统一打两个测试钩子（都在 localStorage，生产代码没有任何入口写它们，
    行为与不加钩子一致；盲盒用例可自行覆盖）：
      __e2e_force_rarity=common —— 把 15% 的随机开奖钉死为普通款。否则任何用例的
        随机一次添加都可能开出隐藏款 → 弹开出卡片 + 解锁贴纸，把与用例无关的
        全屏弹层/图鉴副作用带进断言（flaky 源，且污染共享图鉴计数）。
      __e2e_fx_off=1 —— E2E 跑批默认走降级通道（技术方案 §12）：开出卡片退化为
        静态精卡（信息全保留、立即可关）。fx 全开冒烟见 test_blindbox.py 7.0。
      __e2e_achievement_feedback=off —— 关闭成就反馈层（全屏解锁卡 / 底部胶囊）。
        它们是**整屏/贴底遮罩**，会在其它用例完成待办后挡住 toast 与长按菜单；
        成就本身（列表、写库）不受影响。test_achievements.py 会主动清掉这个键，
        真跑三层反馈（与 fx 全开冒烟同一思路）。
    """
    page.goto(f"{base}/login.html", wait_until="domcontentloaded")
    page.evaluate("() => localStorage.setItem('__e2e_force_rarity', 'common')")
    page.evaluate("() => localStorage.setItem('__e2e_fx_off', '1')")
    page.evaluate("() => localStorage.setItem('__e2e_achievement_feedback', 'off')")
    # #username 位于登录页静态 HTML（goto 已等 DOMContentLoaded），fill/click 自动等待可交互；
    # 登录成功后的 .topbar__avatar 亦由 app-ready/list-ready 蕴含，少两次协议往返。
    page.fill("#username", username)
    page.fill("#password", password)
    page.click("#submitBtn")
    # 首屏基线落地 + 启动期 Realtime 事件重放完成（app.js finally 设 data-list-ready）。
    # 只等 app-ready 不够：它早于首屏列表拉取，登录后立刻添加的待办会被迟到的基线旧快照
    # 整份替换掉（2026-12-17 test_pin 实测：甲刚添加就被抹掉，见 docs/nightly-regression.md §4）。
    # 不读列表的用例（wait_list=False，如 env_switch）只需 bindEvents 后的 app-ready。
    target = "body[data-list-ready='1']" if wait_list else "body[data-app-ready='1']"
    page.wait_for_selector(target, timeout=timeout_ms)
    return "login" not in page.url


# ============================================================================
# 开出卡片（reveal-card，2026-10-05 批次 3）助手
# 断言迁移约定（技术方案 §12）：v1 解锁时刻的旧「合并提示 toast」断言 → 改断言卡片内容；
# 第二册（story，暂无专属卡）与升星/集齐兜底仍走 toast，断言不变。
# ============================================================================

REVEAL_CARD_SEL = '[data-testid="reveal-card"]'


def reveal_card_snapshot(page):
    """读取开出卡片的关键内容（供断言）；卡片不在屏时返回 None。

    name/tier/meta 来自卡面 data-testid 节点；noAnim/notifyBadge/newVisible/flippedVisible
    是降级与模式断言的判据（fx off → no-anim；通知卡有角标无 NEW；翻面后档案铭牌可见）。
    """
    if page.locator(REVEAL_CARD_SEL).count() == 0:
        return None
    if not page.locator(REVEAL_CARD_SEL).is_visible():
        return None
    return page.evaluate("""() => {
        const overlay = document.querySelector('[data-testid="reveal-card"]');
        const txt = (sel) => { const n = overlay.querySelector(sel); return n ? n.textContent.trim() : ''; };
        const visible = (sel) => {
            const n = overlay.querySelector(sel);
            if (!n) return false;
            const style = getComputedStyle(n);
            if (style.display === 'none' || style.visibility === 'hidden') return false;
            if (parseFloat(style.opacity || '1') <= 0.05) return false;
            // transform 也要查：被 scale(0) 缩没的元素 display/opacity 全正常但视觉不存在
            const rect = n.getBoundingClientRect();
            return rect.width > 0 && rect.height > 0;
        };
        return {
            name: txt('[data-testid="reveal-card-name"]'),
            nameVisible: visible('[data-testid="reveal-card-name"]'),
            tier: txt('.f-tier'),
            meta: txt('[data-testid="reveal-card-meta"]'),
            metaVisible: visible('[data-testid="reveal-card-meta"]'),
            notifyBadge: txt('[data-testid="reveal-card-notify-badge"]'),
            noAnim: overlay.classList.contains('no-anim'),
            tierRare: overlay.classList.contains('tier-rare'),
            tierEpic: overlay.classList.contains('tier-epic'),
            tierLegendary: overlay.classList.contains('tier-legendary'),
            modeNotify: overlay.classList.contains('mode-notify'),
            modeQuiet: overlay.classList.contains('mode-quiet'),
            phaseIdle: overlay.classList.contains('phase-idle'),
            newVisible: visible('.f-new'),
            flippedVisible: visible('[data-testid="reveal-card-plaque"]'),
            plaqueText: txt('[data-testid="reveal-card-plaque"]'),
        };
    }""")


def wait_reveal_card(page, timeout_ms=15000, desc="开出卡片弹出"):
    """等开出卡片出现在屏上（解锁是网络往返，卡片在待办入列之后才弹）。返回快照或 None。"""
    ok = wait_until(page, lambda: reveal_card_snapshot(page) is not None,
                    timeout_ms=timeout_ms, desc=desc)
    return reveal_card_snapshot(page) if ok else None


def close_reveal_card(page, timeout_ms=10000):
    """关闭屏上的开出卡片（✕ 按钮），并等它真的收起。返回是否成功收起。

    ⚠️ 队列场景（通知卡逐张播）下，关闭一张后下一张立即顶上 —— "收起"判定会读到
    新开的那张而返回 False；队列里请用 dismiss_reveal_card()。
    """
    if reveal_card_snapshot(page) is None:
        return False
    try:
        page.locator('[data-testid="reveal-card-close"]').click(timeout=3000)
    except Exception:  # noqa: BLE001 - 动画中被遮挡则等一拍再点
        page.wait_for_timeout(400)
        page.locator('[data-testid="reveal-card-close"]').click(timeout=3000)
    return wait_until(page, lambda: reveal_card_snapshot(page) is None,
                      timeout_ms=timeout_ms, desc="开出卡片收起")


def dismiss_reveal_card(page, settle_ms=700):
    """队列场景专用：点 ✕ 关掉当前这张（下一张会立即顶上，不判定"收起"）。

    返回点击前的快照（调用方留作断言）；屏上无卡片则返回 None。
    settle_ms 覆盖关闭动画（≤500ms）与队列放行下一张的间隙。
    """
    snap = reveal_card_snapshot(page)
    if snap is None:
        return None
    try:
        page.locator('[data-testid="reveal-card-close"]').click(timeout=3000)
    except Exception:  # noqa: BLE001 - 动画中被遮挡则等一拍再点
        page.wait_for_timeout(400)
        page.locator('[data-testid="reveal-card-close"]').click(timeout=3000)
    page.wait_for_timeout(settle_ms)
    return snap


def open_add_panel(page, timeout_ms=15000, attempts=3):
    """点 FAB 打开添加面板，带重试（点击被投递到未绑定的处理器上时由重试兜住）。

    openAddPanel 只是加 class + 聚焦输入框，重复点击无副作用，所以重试是安全的。
    点击本身也纳入 try：底部 toast（撤销条）与 FAB 位置相近时可能拦截点击，
    Playwright 会以「元素被遮挡」抛错 —— 那种情况下重试比直接崩掉测试更有意义。
    """
    per_try = max(1000, timeout_ms // attempts)
    for i in range(attempts):
        try:
            page.locator("#fabBtn").click(timeout=per_try)
            page.wait_for_selector("#addPanel.add-panel--show", timeout=per_try)
            return True
        except Exception:  # noqa: BLE001 - 没打开就再点一次
            print(f"    [重试] FAB 第 {i + 1} 次点击未打开面板", flush=True)
    return False


def add_todo(page, text, timeout_ms=15000):
    """通过 UI 添加一条待办，等到它（或它的 pending 占位）出现在列表里。返回是否出现。

    用「等元素出现」而不是「点完等 3 秒再数」：后者在 CI 上会在 createTodo 还没回来时
    就数数，把「还没渲染」误报成「添加失败」。
    离线场景下出现的是 .todo--pending，:has-text 一样能命中。

    注意：本函数**只保证「待办出现了」**，不保证「添加这条链已经落定」——
    若后面紧接着要点击这条待办或读 toast，请再调 wait_add_settled()。
    """
    if not open_add_panel(page):
        return False
    page.fill("#todoInput", text)
    page.locator("#addBtn").click()
    try:
        page.wait_for_selector(f'.todo:has-text("{text}")', timeout=timeout_ms)
        return True
    except Exception:  # noqa: BLE001 - 由调用方 check 判定失败
        return False


def wait_add_settled(page, text, quiet_ms=2500, timeout_ms=20000):
    """等「添加待办」这条链彻底安静下来，再执行下一个动作。

    为什么需要（2026-09-14 用诊断日志定位到的真实竞态，不是猜的）：
      addTodo() 命中隐藏款时的顺序是「插入成功 → 渲染待办 → 补两条 toast」：
        ① setTimeout(celebrateRarity, 60)      → 「🌟 开出史诗款！」（本地，60ms 后）
        ② onRollRarity(todo, ...)（网络往返）   → 「🎨 解锁贴纸「初心」！图鉴 1/12」
      而 toast 是**单例元素**：showToast() 复用 #toast，先 `textContent = ''` 清空再写。
      于是紧跟「添加」的下一个动作会撞上这些 toast —— 实测到的失败长这样：

          点击完成 → 出现「撤销」按钮 → 开奖/解锁 toast 到达 → 按钮被连内容一起清掉
          诊断快照：{cls: 'todo todo--done todo--epic',
                     toastText: '🌟 开出史诗款！', actionButtons: 0}

      命中隐藏款约 15%，且**第一条 toast 消失后第二条才到**，所以「等一条 toast 出现再等它消失」
      是不够的（第一版就是这么写的，实测仍然 1/5 失败）。真正的就绪条件是「安静」：
      连续 quiet_ms 内没有任何 toast 在显示 —— 这条链的后续 toast 都在 ~1.5s 内到齐、
      每条持续 2.5~4s，所以 2.5s 的安静窗口足以覆盖（判定窗口来自实测时序，不是随手取的数）。

    判定依据不是猜时间，而是读这条待办自己的**稀有度 class**（applyRarity 在渲染时打上）：
      - 普通款：添加流程不产生任何 toast → 立刻返回（85% 的路径零额外开销）
      - 隐藏款：等「安静窗口」

    【2026-09-16 更新】上面那个「按钮被清掉」的缺陷已在产品侧修掉：toast 改为**串行展示**
    （上一条还在显示时新提示排队，不再覆盖），且一次开奖只发**一条**合并提示（开奖文案 + 解锁结果），
    完成待办时的那种提示也不再被开奖提示顶掉。本函数保留 —— 「等这条链彻底安静」仍然是
    点击下一条待办前该有的就绪条件，且对未来的提示改动不敏感。
    """
    row = page.locator('.todo', has_text=text).first
    cls = row.get_attribute('class') or ''
    if not any(k in cls for k in ('todo--rare', 'todo--epic', 'todo--legendary')):
        return True

    deadline = time.monotonic() + timeout_ms / 1000
    quiet_since = None
    while time.monotonic() < deadline:
        if page.locator('.toast--show').count() > 0:
            quiet_since = None
        elif quiet_since is None:
            quiet_since = time.monotonic()
        elif (time.monotonic() - quiet_since) * 1000 >= quiet_ms:
            return True
        page.wait_for_timeout(150)
    print(f"    [等待超时] 添加后的 toast 一直没安静下来（quiet_ms={quiet_ms}）", flush=True)
    return False


def wait_toast_gone(page, timeout_ms=15000):
    """等到撤销 toast 收起（即「5 秒撤销窗口」真的过去了）。

    原来写的是固定 `wait_for_timeout(5500)`（对应 app.js 里 duration: 5000），
    表面安全，实际是拿客户端定时器去对赌固定毫秒数。这里改成等真实信号：
    toast 的收起由浏览器端 setTimeout 驱动，与 CI 机器快慢无关。
    """
    return wait_until(
        page,
        lambda: page.locator(".toast--show").count() == 0,
        timeout_ms=timeout_ms,
        desc="撤销 toast 收起",
    )


def dump_dom_state(page, errors=None, tag="诊断"):
    """失败时的现场快照：列表里有什么、toast 什么状态、控制台报了什么。

    为什么需要它：断言失败时最没用的信息是「Timeout 5000ms exceeded」——
    它只说明「没等到」，不说明「当时屏幕上是什么」。E2E 排查的第一动作本来是看截图，
    但在 CI 里没法回放，所以把关键状态直接打进日志（与超时自动截图配套）。
    """
    try:
        state = page.evaluate(
            """() => {
              const t = document.getElementById('toast');
              return {
                todos: [...document.querySelectorAll('#todoList .todo')].map(
                  (li) => ({ cls: li.className, text: (li.querySelector('.todo__text') || {}).textContent || '' })
                ),
                toastExists: !!t,
                toastClass: t ? t.className : null,
                toastText: t ? t.textContent : null,
                actionButtons: document.querySelectorAll('.toast__action').length,
              };
            }"""
        )
        print(f"    [{tag}] {state}", flush=True)
    except Exception as e:  # noqa: BLE001 - 诊断本身不能掩盖原始失败
        print(f"    [{tag}] 抓取失败：{e}", flush=True)
    if errors:
        print(f"    [{tag}] 控制台报错 {len(errors)} 条，前 5 条：", flush=True)
        for e in errors[:5]:
            print(f"        {e}", flush=True)


def strip_events_409_noise(errors, events_409_responses):
    """扣除 track.js 幂等补投 /rest/v1/events 409 的网络层控制台噪声（按 response 实锤条数抵扣）。

    页面 reload 打断在途 events 批量上报后，下次冷启动重投已落库主键：整批 409 → 逐行补投仍 409，
    track.js 按错误码 23505 幂等恢复；浏览器网络层仍各记一条 console error。仅抵扣与实锤
    response 数相等的 console 409，其它 409 与页面异常照常保留。
    """
    out = list(errors)
    for _ in range(len(events_409_responses)):
        idx = next((i for i, e in enumerate(out) if "status of 409" in e), None)
        if idx is not None:
            out.pop(idx)
    return out


def cleanup_test_data():
    """硬删测试库里的 E2E 数据（待办 + 贴纸）。

    为什么不能只靠测试内部的 UI 删除：那是**软删除**（deleted_at 打时间戳），
    行永远留在表里 —— 看起来清了，其实越跑越脏。贴纸更麻烦：sticker_key 有
    UNIQUE 约束，一旦解锁就幂等，之后再也测不了「首次解锁」路径。
    所以清理以 scripts/reset-test-db.mjs 为准（它自带生产库硬闸）。

    设 E2E_KEEP_DATA=1 可跳过（排查失败用例时保留现场）。
    返回 True 表示清理成功。
    """
    if os.environ.get("E2E_KEEP_DATA") == "1":
        print("\n[清理] E2E_KEEP_DATA=1，跳过清理（保留现场）")
        return True
    import subprocess

    script = os.path.join(ROOT, "scripts", "reset-test-db.mjs")
    print("\n[清理] 归零测试库…", flush=True)
    r = subprocess.run(["node", script], capture_output=True, text=True)
    tail = [l for l in (r.stdout or "").splitlines() if l.strip()][-3:]
    for l in tail:
        print(f"  {l}")
    if r.returncode != 0:
        print("  ⚠️ 清理未完全成功（见上方输出）")
        return False
    return True


# ============================================================================
# 异常路径截图（2026-12-10 加）
#
# 为什么需要：wait_until() 超时会截图，但**裸 Playwright 调用**（wait_for_selector /
# click / fill 等）抛 TimeoutError 时不走那条路径 —— 脚本直接崩，CI 上一个截图都没有。
# 实测：test_note_ceremony 在 12-05/06/07 三天都是 `#noteInput` 8 秒超时崩溃，
# 而那三天的失败截图 artifact 里**一张图都没有**（docs/cicd-audit.md 第二节）。
# 「失败 → 先看截图」这条方法论在崩溃这条路上是断的。
#
# 做法：不在 12 个用例里各写一遍 try/except（易漏，而崩溃点正是最容易忘的地方），
# 而是在本模块挂两个钩子（所有用例都 import 本模块，零改动覆盖全部）：
#   1. 包住 Browser.new_page / BrowserContext.new_page → 记下所有打开的 page
#   2. 包住 sync_playwright() 上下文管理器的 __exit__ → 异常正在传播时先截图，再交给原实现
# 为什么钩 __exit__ 而不是 sys.excepthook：excepthook 触发时 with 块已经退完、
# 浏览器已被关掉，截不到图。
#
# 边界：
#   - 只在「异常正在传播」时动作；用例正常收尾走 sys.exit()（SystemExit），不产生噪音截图
#   - 截图失败一律吞掉：诊断手段绝不能盖掉原始异常
#   - 钩子装不上（playwright 结构变了）时打印一行警告后继续，绝不让测试因此跑不起来
# ============================================================================

_CRASH_PAGES = []


def _register_page(page):
    _CRASH_PAGES.append(page)
    return page


def _shoot_crash_pages(exc_type, exc):
    """给所有还开着的 page 各截一张图，路径打到 stdout（CI 归档 /tmp/*.png）。"""
    for i, page in enumerate(list(_CRASH_PAGES)):
        try:
            if page.is_closed():
                continue
            shot = f"/tmp/e2e-crash-{i}-{int(time.time())}.png"
            page.screenshot(path=shot, full_page=True)
            print(f"    [崩溃证据] {exc_type.__name__} → 截图已存 {shot}（CI 会作为制品归档）", flush=True)
        except Exception as e:  # noqa: BLE001 - 诊断本身不能掩盖原始异常
            print(f"    [崩溃证据] 截图失败：{e}", flush=True)


def install_crash_screenshot():
    """装上异常路径截图钩子。返回是否装成功（装不上只警告，不阻断测试）。"""
    try:
        from playwright.sync_api import Browser, BrowserContext, PlaywrightContextManager
    except Exception as e:  # noqa: BLE001 - playwright 不可用时不该让用例起不来
        print(f"[崩溃截图] 未启用（playwright 不可用：{e}）", flush=True)
        return False

    for cls in (Browser, BrowserContext):
        orig_new_page = cls.new_page

        def _make_new_page(orig):
            def new_page(self, *args, **kwargs):
                return _register_page(orig(self, *args, **kwargs))
            return new_page

        cls.new_page = _make_new_page(orig_new_page)

    orig_exit = PlaywrightContextManager.__exit__

    def __exit__(self, *args):
        exc_type = args[0] if args else None
        if exc_type is not None and not issubclass(exc_type, (SystemExit, KeyboardInterrupt)):
            _shoot_crash_pages(exc_type, args[1] if len(args) > 1 else None)
        return orig_exit(self, *args)

    PlaywrightContextManager.__exit__ = __exit__
    return True


install_crash_screenshot()
