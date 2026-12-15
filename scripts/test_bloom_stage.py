"""
养花舞台（bloom.js）E2E —— 2026-12-15 真机事故的回归防线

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
    5. 全程零页面错误

跑法（铁律二：必须连测试库）：
    node scripts/serve-test.mjs
    python3 scripts/test_bloom_stage.py
"""
import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from playwright.sync_api import sync_playwright

from e2e_common import (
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

SAMPLE_JS = """() => {
  const svg = document.querySelector('.bloom-stage__svg');
  const sr = svg.getBoundingClientRect();
  const plant = svg.querySelector('#bl-plant').getBoundingClientRect();
  const stem = svg.querySelector('#bl-stemFill');
  const sb = stem.getBBox();
  const flower = svg.querySelector('#bl-flower');
  const fb = flower.getBoundingClientRect();
  const c = svg.querySelector('#bl-baseFront path').getCTM();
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
  };
}"""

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

    # 默认登录会打 __e2e_fx_off=1 关动效；花房要测的是动效开的那条路
    page.evaluate("() => localStorage.removeItem('__e2e_fx_off')")
    check("花房入口可见", page.locator("#bloomEntry").is_visible())
    page.locator("#bloomEntry").click()
    page.wait_for_selector(".bloom-stage", timeout=8000)

    print("== 2. 自动播放全程采样（15s） ==", flush=True)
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

    print("== 3. 长成后的形态 ==", flush=True)
    end = page.evaluate(SAMPLE_JS)
    check("生长跑完（第 12 天）", end["day"] == "第 12 天", end["day"])
    stem_h = end["stemBBox"][3]
    check("茎可见（茎路径 bbox 高 >80px）", stem_h > 80, f"stem h={stem_h:.1f}")
    fw, fh = end["flowerRect"][2], end["flowerRect"][3]
    check("花头可见（盛放态 opacity≈1 且有尺寸）", end["flowerOpacity"] > 0.9 and fw > 80 and fh > 80, f"rect={fw:.0f}x{fh:.0f} op={end['flowerOpacity']}")

    print("== 4. 风动仍在（两次采样花头 transform 不同） ==", flush=True)
    a = page.evaluate(SAMPLE_JS)["flowerTransform"]
    time.sleep(0.8)
    b = page.evaluate(SAMPLE_JS)["flowerTransform"]
    check("花头随风动变化", a != b, f"a={a[:40]} b={b[:40]}")

    print("== 5. 关闭 ==", flush=True)
    page.keyboard.press("Escape")
    time.sleep(0.5)
    check("ESC 关闭花房并移除节点", page.locator(".bloom-stage").count() == 0)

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
