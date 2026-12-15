"""
养花舞台（bloom.js）E2E —— 2026-12-15 真机事故的回归防线 + 顶栏图标四形态验收

事故：
    测试环境会给 <html> 挂 .e2e-stable（env-switch.js，给 Appium 省 idle），其 CSS
    `html.e2e-stable * { transition-duration: 1ms !important }` 叠加默认的
    transition-property: all —— 花房每帧改的 SVG transform / d 属性全被塞进 CSS transition，
    实测相机矩阵、茎路径、花头冻结在首帧。真机表现：
      · 花没有茎（茎路径停在 0 长度）
      · 抽叶/花苞阶段整株放大到出屏（相机停在 g=0 的 3.3 倍）
      · 动效僵硬（冻结 + 追赶）
    此前页面只改了 style.css 里的花房例外来止血；本用例把这个例外钉死，
    防止以后有人删掉/改写 e2e-stable 规则时它又悄悄坏掉。

断言（全部在真实测试环境壳里跑，即 html.e2e-stable 生效时）：
    1. 打开花房后，相机矩阵（getCTM）随播放从 ~3.2 缩到 ~1.5 —— 不能冻结
    2. 全程植株外接框不越出舞台（任何一侧溢出 ≤ 1px）
    3. 长成后茎可见（茎路径 bbox 高度 > 80px，不再缺茎）
    4. 盛放态花头可见且有风动（两次采样的花头 transform 不同）
    5. 顶栏迷你图标跟随 g 依次 种子→苗→苞→花，每形态只变一次；aria / data-form 同步；
       仅苞/花挂 sway（测试环境静止）；花房关闭后保留最后形态
    5b. 花房仅保留植物、第 N 天、花名、金线、阶段文案与右上角关闭按钮；
        eyebrow / 阶段节点 / 演示控件均已移除；点击 X 可关闭
    6. 390 与 360 宽下 #noteBell/#bloomEntry/#stickerEntry/#me 不相交、无横向溢出、
       elementFromPoint 能命中信封
    7. 降级通道（__e2e_fx_off=1）静态 g=1 → 顶栏直接呈盛放形态
    8. 阈值常量、独立导出 updateBloomEntry、prefers-reduced-motion 静止；
       顶栏入口段无 rAF / setInterval / setTimeout
    9. 全程零页面错误

跑法（铁律二：必须连测试库）：
    node scripts/serve-test.mjs
    python3 scripts/test_bloom_stage.py
"""
import os
import re
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from playwright.sync_api import sync_playwright

from e2e_common import (
    ROOT,
    resolve_base,
    load_test_creds,
    make_checker,
    cleanup_test_data,
    login,
)

BASE = resolve_base()
TEST_USER, TEST_PASSWORD = load_test_creds()
errors = []
check, results = make_checker()

EXPECTED_ARIA = {
    "seed": "你们的花：玫瑰 · 种子",
    "sprout": "你们的花：玫瑰 · 幼苗",
    "bud": "你们的花：玫瑰 · 花苞",
    "bloom": "你们的花：玫瑰 · 盛放",
}
EXPECTED_SWAY = {"seed": False, "sprout": False, "bud": True, "bloom": True}

SAMPLE_JS = """() => {
  const svg = document.querySelector('.bloom-stage__svg');
  const sr = svg.getBoundingClientRect();
  const plant = svg.querySelector('#bl-plant').getBoundingClientRect();
  const stem = svg.querySelector('#bl-stemFill');
  const sb = stem.getBBox();
  const flower = svg.querySelector('#bl-flower');
  const fb = flower.getBoundingClientRect();
  const c = svg.querySelector('#bl-baseFront path').getCTM();
  const btn = document.getElementById('bloomEntry');
  const art = document.getElementById('bloomEntryArt');
  const mini = art ? art.querySelector('svg') : null;
  return {
    ctmScale: c.a,
    overflow: {
      l: Math.round(sr.left - plant.left), r: Math.round(plant.right - sr.right),
      t: Math.round(sr.top - plant.top), b: Math.round(plant.bottom - sr.bottom),
    },
    stemBBox: [sb.x, sb.y, sb.width, sb.height],
    flowerRect: [fb.left, fb.top, fb.width, fb.height],
    flowerTransform: flower.getAttribute('transform'),
    flowerOpacity: parseFloat(flower.getAttribute('opacity') || '0'),
    day: (document.querySelector('[data-role="day"]') || {}).textContent,
    entry: btn && art && mini ? {
      stage: btn.dataset.bloomStage || '',
      aria: btn.getAttribute('aria-label') || '',
      form: mini.getAttribute('data-form') || '',
      viewBox: mini.getAttribute('viewBox') || '',
      sway: !!art.querySelector('.bloom-entry__sway'),
      layers: art.querySelectorAll('.bloom-entry__layer').length,
    } : null,
  };
}"""

ENTRY_JS = """() => {
  const btn = document.getElementById('bloomEntry');
  const art = document.getElementById('bloomEntryArt');
  const mini = art ? art.querySelector('svg') : null;
  if (!btn || !art) return null;
  return {
    stage: btn.dataset.bloomStage || '',
    aria: btn.getAttribute('aria-label') || '',
    form: mini ? mini.getAttribute('data-form') || '' : '',
    viewBox: mini ? mini.getAttribute('viewBox') || '' : '',
    sway: !!art.querySelector('.bloom-entry__sway'),
    layers: art.querySelectorAll('.bloom-entry__layer').length,
    hidden: btn.hidden,
  };
}"""

ENTRY_INSTALL_JS = """() => {
  const btn = document.getElementById('bloomEntry');
  const art = document.getElementById('bloomEntryArt');
  const snap = () => {
    const svg = art.querySelector('svg');
    return {
      stage: btn.dataset.bloomStage || '',
      aria: btn.getAttribute('aria-label') || '',
      form: svg ? svg.getAttribute('data-form') || '' : '',
      sway: !!art.querySelector('.bloom-entry__sway'),
      layers: art.querySelectorAll('.bloom-entry__layer').length,
    };
  };
  window.__bloomEntryLog = [snap()];
  window.__bloomArtChanges = 0;
  window.__bloomAttrChanges = 0;
  const push = () => {
    const s = snap();
    const last = window.__bloomEntryLog[window.__bloomEntryLog.length - 1];
    if (s.stage !== last.stage || s.aria !== last.aria || s.form !== last.form) {
      window.__bloomEntryLog.push(s);
    }
  };
  window.__bloomObserver = new MutationObserver((muts) => {
    let attr = false;
    for (const m of muts) {
      if (m.type === 'attributes' && m.target === btn) attr = true;
      if (m.type === 'childList' && m.target === art) window.__bloomArtChanges++;
    }
    if (attr) window.__bloomAttrChanges++;
    push();
  });
  window.__bloomObserver.observe(btn, { attributes: true, attributeFilter: ['data-bloom-stage', 'aria-label'] });
  window.__bloomObserver.observe(art, { childList: true });
  return window.__bloomEntryLog[0];
}"""

LAYOUT_JS = """() => {
  const bell = document.getElementById('noteBell');
  // 同一次 evaluate 内同步取消 hidden：避免页面数据加载完后异步把它设回 hidden
  bell.hidden = false;
  const ids = ['noteBell', 'bloomEntry', 'stickerEntry', 'me'];
  const rects = {};
  for (const id of ids) {
    const el = document.getElementById(id);
    const r = el.getBoundingClientRect();
    rects[id] = { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height };
  }
  const br = bell.getBoundingClientRect();
  const hit = document.elementFromPoint(br.left + br.width / 2, br.top + br.height / 2);
  return {
    rects,
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
    hitBell: !!(hit && hit.closest && hit.closest('#noteBell')),
    hitId: hit ? (hit.id || hit.tagName) : null,
    order: [...document.querySelectorAll('.topbar__right > *')].filter((el) => !el.hidden && el.id).map((el) => el.id),
  };
}"""


def measure_layout(page, width):
    page.set_viewport_size({"width": width, "height": 844})
    page.wait_for_timeout(150)
    data = page.evaluate(LAYOUT_JS)
    rects = data["rects"]
    ids = ["noteBell", "bloomEntry", "stickerEntry", "me"]
    sorted_ids = sorted(ids, key=lambda k: rects[k]["left"])
    disjoint = True
    worst_gap = None
    for a, b in zip(sorted_ids, sorted_ids[1:]):
        gap = rects[b]["left"] - rects[a]["right"]
        worst_gap = gap if worst_gap is None else min(worst_gap, gap)
        if gap < -0.01:
            disjoint = False
    in_view = all(
        rects[k]["left"] >= -0.5 and rects[k]["right"] <= width + 0.5
        for k in ids
    )
    order = data["order"]
    pairs = [("noteBell", "bloomEntry"), ("bloomEntry", "stickerEntry"), ("stickerEntry", "me")]
    order_ok = all(k in order for k in ids) and all(order.index(x) < order.index(y) for x, y in pairs)
    return {
        "disjoint": disjoint,
        "worst_gap": worst_gap,
        "in_view": in_view,
        "no_overflow": data["scrollWidth"] <= data["innerWidth"],
        "hit": data["hitBell"],
        "hit_id": data["hitId"],
        "order_ok": order_ok,
        "rects": rects,
        "scrollWidth": data["scrollWidth"],
        "innerWidth": data["innerWidth"],
    }


with sync_playwright() as p:
    cleanup_test_data()
    browser = p.chromium.launch(headless=True)
    # 用真机尺寸（390×844 @2x），否则桌面宽屏下「出屏」类回归测不出来
    ctx = browser.new_context(
        viewport={"width": 390, "height": 844},
        device_scale_factor=2,
        is_mobile=True,
        has_touch=True,
    )
    page = ctx.new_page()
    page.set_default_timeout(15000)
    page.on("console", lambda m: errors.append(f"[console.{m.type}] {m.text}") if m.type == "error" else None)
    page.on("pageerror", lambda e: errors.append(f"[pageerror] {e}"))

    print("== 1. 登录（测试环境：html.e2e-stable 生效） ==", flush=True)
    check("登录成功进入主页", login(page, BASE, TEST_USER, TEST_PASSWORD), page.url)
    stable = page.evaluate("() => document.documentElement.classList.contains('e2e-stable')")
    check("测试环境稳定模式已生效（本用例的前提）", stable)

    print("== 2. 初始顶栏入口（种子形态） ==", flush=True)
    page.wait_for_selector("#bloomEntry:not([hidden])", timeout=8000)
    initial = page.evaluate("""() => {
      const btn = document.getElementById('bloomEntry');
      const art = document.getElementById('bloomEntryArt');
      const svg = art.querySelector('svg');
      return {
        stage: btn.dataset.bloomStage || '',
        aria: btn.getAttribute('aria-label') || '',
        form: svg ? svg.getAttribute('data-form') : '',
        viewBox: svg ? svg.getAttribute('viewBox') : '',
        sway: !!art.querySelector('.bloom-entry__sway'),
      };
    }""")
    check(
        "初始为种子形态且 aria 同步",
        initial["stage"] == "seed" and initial["form"] == "seed"
        and initial["aria"] == EXPECTED_ARIA["seed"] and initial["viewBox"] == "0 0 46 46",
        str(initial),
    )
    check("种子形态不挂 sway（静止）", initial["sway"] is False, str(initial))

    print("== 3. 顶栏布局：390 / 360 宽（信封手动显示模拟最坏情况） ==", flush=True)
    orig_bell_hidden = page.evaluate("() => document.getElementById('noteBell').hidden")
    page.evaluate("() => { document.getElementById('noteBell').hidden = false; }")
    for width in (390, 360):
        lay = measure_layout(page, width)
        r = lay["rects"]
        detail = (f"gap={lay['worst_gap']:.1f}px scrollW={lay['scrollWidth']}/{lay['innerWidth']} "
                  f"hit={lay['hit_id']} rects=" + ",".join(
                      f"{k}:{r[k]['left']:.0f}-{r[k]['right']:.0f}" for k in r))
        print(f"    [layout {width}px] {detail}", flush=True)
        check(f"{width}px 四个顶栏图标矩形互不相交", lay["disjoint"], detail)
        check(f"{width}px 顶栏无横向溢出且图标都在视口内", lay["in_view"] and lay["no_overflow"], detail)
        check(f"{width}px 图标顺序保持 信封→花→图鉴→头像", lay["order_ok"], str(lay["order_ok"]))
        check(f"{width}px elementFromPoint 点信封中心命中 #noteBell", lay["hit"], detail)
        check(
            f"{width}px 花入口尺寸保持 36×36",
            abs(r["bloomEntry"]["width"] - 36) <= 0.5 and abs(r["bloomEntry"]["height"] - 36) <= 0.5,
            f"{r['bloomEntry']['width']}x{r['bloomEntry']['height']}",
        )
    page.evaluate("(h) => { document.getElementById('noteBell').hidden = h; }", orig_bell_hidden)
    page.set_viewport_size({"width": 390, "height": 844})
    page.wait_for_timeout(120)

    # 默认登录会打 __e2e_fx_off=1 关动效；花房要测的是动效开的那条路
    page.evaluate("() => localStorage.removeItem('__e2e_fx_off')")
    check("花房入口可见", page.locator("#bloomEntry").is_visible())
    install = page.evaluate(ENTRY_INSTALL_JS)
    check(
        "入口观测起点为种子形态",
        install["stage"] == "seed" and install["aria"] == EXPECTED_ARIA["seed"],
        str(install),
    )
    page.locator("#bloomEntry").click()
    page.wait_for_selector(".bloom-stage", timeout=8000)
    header = page.evaluate("""() => {
      const stage = document.querySelector('.bloom-stage');
      const close = document.querySelector('.bloom-stage__close');
      const cr = close ? close.getBoundingClientRect() : null;
      const svg = document.querySelector('.bloom-stage__svg');
      return {
        eyebrowCount: document.querySelectorAll('.bloom-stage__eyebrow').length,
        name: (document.querySelector('.bloom-stage__name') || {}).textContent,
        day: (document.querySelector('.bloom-stage__day') || {}).textContent || '',
        hairCount: document.querySelectorAll('.bloom-stage__hair').length,
        copy: (document.querySelector('.bloom-stage__copy') || {}).textContent || '',
        closeVisible: !!(cr && cr.width > 0 && cr.height > 0),
        closeAria: close ? close.getAttribute('aria-label') : '',
        pathCount: document.querySelectorAll('.bloom-stage__path, .bloom-node').length,
        demoCount: document.querySelectorAll('.bloom-stage__demo, .bloom-stage__play, .bloom-stage__demo-tag').length,
        text: stage ? stage.innerText : '',
        svgAria: svg ? svg.getAttribute('aria-label') : '',
      };
    }""")
    check(
        "花房只保留图中元素 + 右上角关闭按钮（无 eyebrow/阶段节点/演示控件）",
        header["eyebrowCount"] == 0 and header["name"] == "玫瑰"
        and header["day"].startswith("第 ") and header["day"].endswith(" 天")
        and header["hairCount"] == 1 and header["copy"].strip() != ""
        and header["closeVisible"] and header["closeAria"] == "关闭"
        and header["pathCount"] == 0 and header["demoCount"] == 0
        and "生 长 演 示" not in header["text"] and "正 式 版 隐 藏" not in header["text"]
        and "玫 瑰" not in header["text"] and "第 1 株" not in header["text"]
        and header["svgAria"] == "一株正在生长的玫瑰",
        str(header),
    )

    print("== 4. 自动播放全程采样（15s） ==", flush=True)
    samples = []
    t0 = time.time()
    while time.time() - t0 < 15.0:
        samples.append(page.evaluate(SAMPLE_JS))
        time.sleep(0.25)

    first_scale = samples[0]["ctmScale"]
    last_scale = samples[-1]["ctmScale"]
    min_scale = min(s["ctmScale"] for s in samples)
    max_overflow = max(max(s["overflow"].values()) for s in samples)
    check(
        "相机随生长拉远，不冻结在首帧",
        first_scale > 2.2 and last_scale < 1.7 and (first_scale - min_scale) > 1.2,
        f"first={first_scale:.2f} last={last_scale:.2f} min={min_scale:.2f}",
    )
    check(
        "全程植株不越出舞台（任意一侧溢出 ≤1px）",
        max_overflow <= 1,
        f"max_overflow={max_overflow}px",
    )

    print("== 5. 顶栏图标四形态序列与 aria ==", flush=True)
    entry_log = page.evaluate("() => window.__bloomEntryLog")
    art_changes = page.evaluate("() => window.__bloomArtChanges")
    attr_changes = page.evaluate("() => window.__bloomAttrChanges")
    stages = [e["stage"] for e in entry_log]
    check(
        "顶栏图标依次 种子→苗→苞→花，每阶段只出现一次",
        stages == ["seed", "sprout", "bud", "bloom"],
        str(stages),
    )
    aria_ok = all(e["aria"] == EXPECTED_ARIA.get(e["stage"]) for e in entry_log)
    form_ok = all(e["form"] == e["stage"] for e in entry_log)
    check("各阶段 aria-label 与形态同步", aria_ok, str([(e["stage"], e["aria"]) for e in entry_log]))
    check("各阶段 46×46 迷你 SVG data-form 与阶段一致", form_ok, str([(e["stage"], e["form"]) for e in entry_log]))
    sway_ok = all(e["sway"] == EXPECTED_SWAY.get(e["stage"]) for e in entry_log)
    check("sway 仅挂在苞/花形态（种子/苗静止）", sway_ok, str([(e["stage"], e["sway"]) for e in entry_log]))
    check(
        "每个形态只换一次 DOM（3 次形态切换，无重复改写）",
        art_changes == 3 and attr_changes == 3,
        f"artChanges={art_changes} attrChanges={attr_changes}",
    )
    check(
        "测试环境 e2e-stable 下形态切换无过渡层（静止直换）",
        all(e["layers"] == 0 for e in entry_log),
        str([e["layers"] for e in entry_log]),
    )

    print("== 6. 长成后的形态 ==", flush=True)
    end = page.evaluate(SAMPLE_JS)
    check("生长跑完（第 12 天）", end["day"] == "第 12 天", end["day"])
    stem_h = end["stemBBox"][3]
    check("茎可见（茎路径 bbox 高 >80px）", stem_h > 80, f"stem h={stem_h:.1f}")
    fw, fh = end["flowerRect"][2], end["flowerRect"][3]
    check("花头可见（盛放态 opacity≈1 且有尺寸）", end["flowerOpacity"] > 0.9 and fw > 80 and fh > 80, f"rect={fw:.0f}x{fh:.0f} op={end['flowerOpacity']}")
    final_ui = page.evaluate("""() => {
      const shown = [...document.querySelectorAll('.bloom-stage__copy span')].find((el) => !el.classList.contains('off'));
      const close = document.querySelector('.bloom-stage__close');
      const cr = close ? close.getBoundingClientRect() : null;
      return {
        day: (document.querySelector('.bloom-stage__day') || {}).textContent,
        name: (document.querySelector('.bloom-stage__name') || {}).textContent,
        hair: document.querySelectorAll('.bloom-stage__hair').length,
        copy: shown ? shown.textContent : '',
        eyebrowCount: document.querySelectorAll('.bloom-stage__eyebrow').length,
        pathCount: document.querySelectorAll('.bloom-stage__path, .bloom-node').length,
        demoCount: document.querySelectorAll('.bloom-stage__demo, .bloom-stage__play, .bloom-stage__demo-tag').length,
        closeVisible: !!(cr && cr.width > 0 && cr.height > 0),
      };
    }""")
    check(
        "花房盛放态仅展示：第 12 天 / 玫瑰 / 金线 / 开得正好，就今天（+关闭按钮）",
        final_ui["day"] == "第 12 天" and final_ui["name"] == "玫瑰" and final_ui["hair"] == 1
        and final_ui["copy"] == "开得正好，就今天" and final_ui["eyebrowCount"] == 0
        and final_ui["pathCount"] == 0 and final_ui["demoCount"] == 0 and final_ui["closeVisible"],
        str(final_ui),
    )

    print("== 7. 风动仍在（两次采样花头 transform 不同） ==", flush=True)
    a = page.evaluate(SAMPLE_JS)["flowerTransform"]
    time.sleep(0.8)
    b = page.evaluate(SAMPLE_JS)["flowerTransform"]
    check("花头随风动变化", a != b, f"a={a[:40]} b={b[:40]}")

    print("== 8. 关闭后图标保留最后形态、无后台更新 ==", flush=True)
    page.keyboard.press("Escape")
    time.sleep(0.5)
    check("ESC 关闭花房并移除节点", page.locator(".bloom-stage").count() == 0)
    closed = page.evaluate(ENTRY_JS)
    check(
        "花房关闭后顶栏保留盛放形态与 aria",
        closed and closed["stage"] == "bloom" and closed["aria"] == EXPECTED_ARIA["bloom"]
        and closed["form"] == "bloom" and closed["sway"] is True and closed["hidden"] is False,
        str(closed),
    )
    art_before = page.evaluate("() => document.getElementById('bloomEntryArt').innerHTML")
    changes_before = page.evaluate("() => window.__bloomArtChanges")
    time.sleep(0.9)
    art_after = page.evaluate("() => document.getElementById('bloomEntryArt').innerHTML")
    changes_after = page.evaluate("() => window.__bloomArtChanges")
    check(
        "花房关闭后顶栏无后台 DOM 更新（无常驻定时器/rAF）",
        art_before == art_after and changes_before == changes_after,
        f"changes={changes_before}->{changes_after}",
    )
    check(
        "测试环境 e2e-stable 下 sway 动画为 none（静止）",
        page.evaluate("""() => {
          const el = document.querySelector('#bloomEntryArt .bloom-entry__sway');
          return el ? getComputedStyle(el).animationName : 'missing';
        }""") == "none",
    )

    print("== 9. 降级通道（__e2e_fx_off=1 → 静态 g=1） ==", flush=True)
    # 用全新 context 登录（login 默认写 __e2e_fx_off=1），避免同一页 reload 触发埋点队列的
    # 既有 409 重投噪声（与本功能无关），同时验证降级冷启动的初始形态
    deg_ctx = browser.new_context(
        viewport={"width": 390, "height": 844},
        device_scale_factor=2,
        is_mobile=True,
        has_touch=True,
    )
    deg_page = deg_ctx.new_page()
    deg_page.set_default_timeout(15000)
    deg_page.on("console", lambda m: errors.append(f"[deg console.{m.type}] {m.text}") if m.type == "error" else None)
    deg_page.on("pageerror", lambda e: errors.append(f"[deg pageerror] {e}"))
    check("降级通道登录成功", login(deg_page, BASE, TEST_USER, TEST_PASSWORD), deg_page.url)
    deg_page.wait_for_selector("#bloomEntry:not([hidden])", timeout=8000)
    deg_start = deg_page.evaluate("""() => {
      const btn = document.getElementById('bloomEntry');
      const svg = document.querySelector('#bloomEntryArt svg');
      return {
        stage: btn.dataset.bloomStage || '',
        aria: btn.getAttribute('aria-label') || '',
        form: svg ? svg.getAttribute('data-form') : '',
        stable: document.documentElement.classList.contains('e2e-stable'),
        fxOff: localStorage.getItem('__e2e_fx_off') === '1',
      };
    }""")
    check(
        "降级通道冷启动初始为种子形态（e2e-stable 生效且 __e2e_fx_off=1）",
        deg_start["stage"] == "seed" and deg_start["aria"] == EXPECTED_ARIA["seed"]
        and deg_start["form"] == "seed" and deg_start["stable"] is True and deg_start["fxOff"] is True,
        str(deg_start),
    )
    deg_page.locator("#bloomEntry").click()
    deg_page.wait_for_selector(".bloom-stage", timeout=8000)
    deg_ready = False
    for _ in range(40):
        st = deg_page.evaluate("() => document.getElementById('bloomEntry').dataset.bloomStage")
        if st == "bloom":
            deg_ready = True
            break
        time.sleep(0.1)
    deg = deg_page.evaluate(SAMPLE_JS)
    check(
        "降级打开花房（静态 g=1）后顶栏直接呈盛放形态，aria 同步",
        deg_ready and deg["entry"]["stage"] == "bloom"
        and deg["entry"]["aria"] == EXPECTED_ARIA["bloom"]
        and deg["entry"]["form"] == "bloom" and deg["entry"]["sway"] is True,
        str(deg["entry"]),
    )
    check("降级通道花房静态停在第 12 天（g=1）", deg["day"] == "第 12 天", str(deg["day"]))
    f1 = deg["flowerTransform"]
    time.sleep(0.6)
    f2 = deg_page.evaluate(SAMPLE_JS)["flowerTransform"]
    check("降级通道无 rAF 风动（花头 transform 不变）", f1 == f2, f"f1={str(f1)[:36]} f2={str(f2)[:36]}")
    deg_page.locator(".bloom-stage__close").click()
    time.sleep(0.45)
    deg_closed = deg_page.evaluate(ENTRY_JS)
    check(
        "点击右上角 X 可关闭花房，关闭后仍保留盛放形态",
        deg_page.locator(".bloom-stage").count() == 0 and deg_closed
        and deg_closed["stage"] == "bloom" and deg_closed["aria"] == EXPECTED_ARIA["bloom"],
        str(deg_closed),
    )
    deg_ctx.close()

    print("== 10. 阈值常量 / 独立导出 / 过渡路径 / reduced-motion ==", flush=True)
    api = page.evaluate("""async () => {
      const m = await import('/js/bloom.js');
      const T = m.ENTRY_STAGE_THRESHOLDS;
      const gs = [0, 0.159, 0.16, 0.549, 0.55, 0.799, 0.80, 1];
      return {
        T: { sprout: T.sprout, bud: T.bud, bloom: T.bloom },
        seq: gs.map((g) => m.entryStageOfG(g)),
        hasUpdate: typeof m.updateBloomEntry === 'function',
        hasRender: typeof m.renderBloomEntry === 'function',
        hasSpecies: !!(m.SPECIES && m.SPECIES.rose && Object.keys(m.SPECIES.rose.stages).length === 4),
      };
    }""")
    check(
        "四形态阈值集中为常量 0.16 / 0.55 / 0.80",
        api["T"] == {"sprout": 0.16, "bud": 0.55, "bloom": 0.80},
        str(api["T"]),
    )
    check(
        "entryStageOfG 边界落点正确",
        api["seq"] == ["seed", "seed", "sprout", "sprout", "bud", "bud", "bloom", "bloom"],
        str(api["seq"]),
    )
    check(
        "导出 updateBloomEntry / renderBloomEntry / SPECIES(4 形态)",
        api["hasUpdate"] and api["hasRender"] and api["hasSpecies"],
        str(api),
    )
    page.evaluate("() => document.documentElement.classList.remove('e2e-stable')")
    trans = page.evaluate("""async () => {
      const m = await import('/js/bloom.js');
      m.updateBloomEntry({ species: 'rose', stageKey: 'sprout' });
      const art = document.getElementById('bloomEntryArt');
      const inLayer = art.querySelector('.bloom-entry__layer--in');
      const btn = document.getElementById('bloomEntry');
      return {
        layers: art.querySelectorAll('.bloom-entry__layer').length,
        stage: btn.dataset.bloomStage || '',
        aria: btn.getAttribute('aria-label') || '',
        form: inLayer && inLayer.querySelector('svg') ? inLayer.querySelector('svg').getAttribute('data-form') : '',
        inAnim: inLayer ? getComputedStyle(inLayer).animationName : '',
        inSway: !!(inLayer && inLayer.querySelector('.bloom-entry__sway')),
      };
    }""")
    check(
        "动效开且非 e2e-stable：形态切换走两层叠化 + 轻微回弹（~180ms）",
        trans["layers"] == 2 and trans["stage"] == "sprout"
        and trans["aria"] == EXPECTED_ARIA["sprout"] and trans["form"] == "sprout"
        and trans["inAnim"] == "bloom-entry-in" and trans["inSway"] is False,
        str(trans),
    )
    time.sleep(0.45)
    trans_done = page.evaluate("""() => {
      const art = document.getElementById('bloomEntryArt');
      const svg = art.querySelector('svg');
      const btn = document.getElementById('bloomEntry');
      return {
        layers: art.querySelectorAll('.bloom-entry__layer').length,
        forms: [...art.querySelectorAll('svg')].map((s) => s.getAttribute('data-form')),
        stage: btn.dataset.bloomStage || '',
        aria: btn.getAttribute('aria-label') || '',
        childClasses: [...art.children].map((c) => c.className),
        sway: !!art.querySelector('.bloom-entry__sway'),
      };
    }""")
    check(
        "过渡结束后旧层已清理（animationend，无定时器残留）且苗形态无 sway",
        trans_done["layers"] == 1 and trans_done["forms"] == ["sprout"]
        and trans_done["stage"] == "sprout" and trans_done["childClasses"] == ["bloom-entry__layer"]
        and trans_done["sway"] is False,
        str(trans_done),
    )
    page.emulate_media(reduced_motion="reduce")
    reduced = page.evaluate("""async () => {
      const m = await import('/js/bloom.js');
      m.updateBloomEntry({ species: 'rose', stageKey: 'seed' });
      m.updateBloomEntry({ species: 'rose', stageKey: 'bloom' });
      const art = document.getElementById('bloomEntryArt');
      const btn = document.getElementById('bloomEntry');
      const sway = art.querySelector('.bloom-entry__sway');
      return {
        layers: art.querySelectorAll('.bloom-entry__layer').length,
        stage: btn.dataset.bloomStage || '',
        aria: btn.getAttribute('aria-label') || '',
        form: (art.querySelector('svg') || { getAttribute: () => '' }).getAttribute('data-form'),
        animationName: sway ? getComputedStyle(sway).animationName : 'missing',
      };
    }""")
    check(
        "prefers-reduced-motion 下直接换图（无过渡层）且 sway 静止",
        reduced["layers"] == 0 and reduced["stage"] == "bloom"
        and reduced["aria"] == EXPECTED_ARIA["bloom"] and reduced["form"] == "bloom"
        and reduced["animationName"] == "none",
        str(reduced),
    )

    print("== 11. 静态源码守卫：无 setInterval；顶栏段无 rAF ==", flush=True)
    with open(os.path.join(ROOT, "public", "js", "bloom.js"), encoding="utf-8") as f:
        bloom_src = f.read()
    entry_marker = "/* ───────────────────────── 顶栏入口"
    entry_src = bloom_src[bloom_src.index(entry_marker):] if entry_marker in bloom_src else ""
    check("bloom.js 无 setInterval 调用", re.search(r"\bsetInterval\s*\(", bloom_src) is None)
    timer_res = (r"\brequestAnimationFrame\s*\(", r"\bsetInterval\s*\(", r"\bsetTimeout\s*\(")
    check(
        "顶栏入口段无 rAF / setInterval / setTimeout 调用",
        bool(entry_src) and all(re.search(pat, entry_src) is None for pat in timer_res),
    )

    print("\n===== 页面错误 =====", flush=True)
    real_errors = [e for e in errors if "favicon" not in e.lower()]
    for e in real_errors:
        print("  " + e, flush=True)
    check("全程零页面错误", len(real_errors) == 0, f"{len(real_errors)} 条")

    page.screenshot(path="/tmp/e2e-bloom-final.png")
    ctx.close()
    browser.close()

cleanup_test_data()

print("\n===== 汇总 =====", flush=True)
print(f"通过 {results['pass']} / 失败 {results['fail']}", flush=True)
sys.exit(0 if results["fail"] == 0 else 1)
