"""
你们的花（真实养花玩法 + 花谱）E2E —— 测试通道 3.10.14

覆盖（全部在真实测试环境壳里跑，默认 html.e2e-stable + __e2e_fx_off=1 降级通道，
另开 FX 开启 / 测试包真实通道（保留 e2e-stable 仅开 FX）/ prefers-reduced-motion 三个上下文）：
  1. 登录入账（+1 水滴，每账号每天幂等）+ 初始状态（玫瑰种子形态，无金点）
  2. 顶栏布局 390/360：信封→更新箭头→花→图鉴→头像 顺序、互不相交、不溢出、36×36
  3. 花房极简：无「第几天」/eyebrow/演示控件/生长演示文案；打开不自动播放；
     进度条「养分 0 / 30」可见、测试环境「测试重置」按钮可见、降级通道无动效
  4. 入账：新建 +1 化肥 / 完成 +2 化肥；取消再完成不重复；服务端幂等；
     每日每类前 3 个上限；非本人创建的待办 not_owner
  5. 手动浇灌：水滴 -1/+1、化肥 -1/+3；0/满 30 置灰 + 轻提示；
     差 1~2 点喂化肥溢出为「下一株余粮」+1/+2；满 30 保持盛放不自动重置；
     降级通道下 g 瞬时到位；阶段文案 6 段（0/5/8/16/23/27）与顶栏阈值 5/16/27 同步；
     进度条文本 / aria-valuenow / 填充比例每步更新
  6. 盛放入谱：轻触花朵→入谱卡片（标题/花语/日期/已入谱/按钮）→点背板可取消→
     点「收进花谱」→花谱更新，phase 进 seedbag / choosing（空状态隐藏进度条）
  7. 种子袋：随机抽未解锁品种、不重复、直接落土、继承余粮（仍显示待盛开→浇灌后正在养）、
     花谱立即出现新卡、书本金点亮起、重复调用被拒
  8. 5 种全部解锁 → choosing 引导去花谱自选 → 选中即种下；再次盛开次数累计
  9. 花谱：只列已解锁卡片（花名/花语/状态/首次入谱日期/次数）+ 末尾留白卡四句轮换；
     不露未解锁名、无 x/5；打开后金点熄灭
 10. 5 种 SPECIES 注册表 × 4 形态（46×46 迷你图标）与 5 种花房视觉不溢出（含进度条）
 11. 新 context 重登一致性（每日登录不重复入账、快照与库一致）
 12. FX 开启路径（去掉 __e2e_fx_off 与 e2e-stable）：风动、g 弹簧平滑过渡、浇灌特效、
     跨阶段柔光、顶栏两层叠化、入谱卡片飞行、种子袋落土/选种特效
 13. 测试包真实通道（保留 html.e2e-stable 仅去掉 __e2e_fx_off）：花房内动效/过渡/FX 生效
     （计算样式 animationName/duration 非 none/1ms），顶栏常驻动画与 bloomhint 呼吸仍静止
 14. prefers-reduced-motion：移除 fx 关与 e2e-stable 后仍静止（无 rAF/特效/叠化）
 15. 测试重置 + 养分 1→30 全量逐档：点「测试重置」→ 钱包 60/60、花谱仅玫瑰；真实点水滴
     30 次逐档核对文案 / 进度条（文本·aria·比例）/ 顶栏形态 / 玫瑰视觉指标（花苞闭合→开放）
 16. 静态源码守卫：无 setInterval、无 console.error、顶栏入口段无 rAF/setTimeout
 17. 全程零页面错误

跑法（铁律二：必须连测试库）：
    node scripts/serve-test.mjs
    python3 scripts/test_bloom_stage.py
"""
import json
import os
import re
import ssl
import sys
import time
import urllib.error
import urllib.request

try:
    import certifi
    _SSL_CTX = ssl.create_default_context(cafile=certifi.where())
except ImportError:  # 极旧环境：退回系统默认
    _SSL_CTX = ssl.create_default_context()

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from playwright.sync_api import sync_playwright

from e2e_common import (
    ROOT,
    resolve_base,
    load_test_creds,
    make_checker,
    cleanup_test_data,
    login,
    add_todo,
    wait_until,
    wait_toast_gone,
)

BASE = resolve_base()
TEST_USER, TEST_PASSWORD = load_test_creds()
errors = []
check, results = make_checker()

SPECIES_ORDER = ["rose", "tulip", "lily", "sunflower", "bellflower"]
SPECIES_META = {
    "rose": ("玫瑰", "偏爱 · 爱"),
    "tulip": ("郁金香", "温柔且热烈"),
    "lily": ("百合", "长久顺遂"),
    "sunflower": ("向日葵", "向着你"),
    "bellflower": ("桔梗", "真诚永恒"),
}
STAGE_KEYS = ["seed", "sprout", "bud", "bloom"]
STAGE_LABELS = {"seed": "种子", "sprout": "幼苗", "bud": "花苞", "bloom": "盛放"}
STAGE_SWAY = {"seed": False, "sprout": False, "bud": True, "bloom": True}
STAGE_COPY = [
    "埋在土里，还没醒",
    "顶出土了，先伸出两片子叶探探",
    "真叶一片片舒开，子叶慢慢退场",
    "枝头结出小花苞，还紧紧地合着",
    "花瓣慢慢舒开，就快开好了",
    "开得正好，就今天",
]
# 每档养分（0..30）应对应的阶段文案序号（与 bloom.js STAGES.min = 0/5/8/16/23/27 对齐）
STAGE_BY_N = [0] * 5 + [1] * 3 + [2] * 8 + [3] * 7 + [4] * 4 + [5] * 4
assert len(STAGE_BY_N) == 31
# 每档养分应对应的顶栏形态（阈值 5 / 16 / 27）
ENTRY_BY_N = (
    ["seed"] * 5 + ["sprout"] * 11 + ["bud"] * 11 + ["bloom"] * 4
)
assert len(ENTRY_BY_N) == 31

# ===== 测试库通道（service_role；仅测试库；fail-closed 见下方 _load_dbinfo）=====
def _load_env(path):
    env = {}
    with open(path, encoding="utf-8") as f:
        for line in f:
            t = line.strip()
            if t and not t.startswith("#") and "=" in t:
                k, v = t.split("=", 1)
                env[k.strip()] = v.strip().strip('"').strip("'")
    return env


_ENV = _load_env(os.path.join(ROOT, "app-e2e", ".env.test"))
SUPABASE_URL = _ENV["E2E_SUPABASE_URL"]
SERVICE_KEY = _ENV["E2E_SUPABASE_SERVICE_ROLE_KEY"]


def _load_dbinfo():
    """向测试服务器求证隔离，并确保 service_role 只发往它自证的测试库（fail-closed）。"""
    with urllib.request.urlopen(f"{BASE}/__dbinfo", timeout=5) as resp:
        info = json.loads(resp.read().decode("utf-8"))
    if info.get("project") != "test" or info.get("isolated") is not True:
        sys.exit(f"✗ 测试服务器自证不是测试库：{info}")
    if info.get("supabaseUrl") != SUPABASE_URL:
        sys.exit("✗ .env.test 的 E2E_SUPABASE_URL 与测试服务器指向不一致，拒绝使用 service_role")
    if not info.get("prodUrl") or info.get("prodUrl") == SUPABASE_URL:
        sys.exit("✗ 无法证明测试库与生产库不同，拒绝使用 service_role")
    return info


_DBINFO = _load_dbinfo()


def rest(method, path, payload=None, prefer=None):
    url = f"{SUPABASE_URL}/rest/v1/{path}"
    data = None if payload is None else json.dumps(payload).encode("utf-8")
    headers = {
        "apikey": SERVICE_KEY,
        "Authorization": f"Bearer {SERVICE_KEY}",
        "Content-Type": "application/json",
    }
    if prefer:
        headers["Prefer"] = prefer
    last_err = None
    for attempt in range(3):
        req = urllib.request.Request(url, data=data, headers=headers, method=method)
        try:
            with urllib.request.urlopen(req, timeout=15, context=_SSL_CTX) as resp:
                raw = resp.read().decode("utf-8")
                return json.loads(raw) if raw else None
        except urllib.error.HTTPError as e:
            body = e.read().decode("utf-8", "replace")
            raise RuntimeError(f"REST {method} {path} 失败 HTTP {e.code}: {body[:200]}")
        except (urllib.error.URLError, TimeoutError, OSError) as e:
            # 测试库偶发 SSL 握手/连接超时：短暂退避后重试（GET/PATCH 幂等；POST 探针重复由 reset 清理）
            last_err = e
            if attempt < 2:
                time.sleep(0.8 * (attempt + 1))
    raise RuntimeError(f"REST {method} {path} 网络失败（已重试 3 次）：{last_err}")


def patch_state(**fields):
    rows = rest("PATCH", "bloom_state?id=eq.1", fields, prefer="return=representation")
    return rows[0] if rows else None


def patch_wallet(**fields):
    rows = rest("PATCH", "bloom_wallet?id=eq.1", fields, prefer="return=representation")
    return rows[0] if rows else None


def get_wallet():
    rows = rest("GET", "bloom_wallet?select=*&id=eq.1")
    return rows[0] if rows else None


def get_state_row():
    rows = rest("GET", "bloom_state?select=*&id=eq.1")
    return rows[0] if rows else None


def get_book():
    return rest("GET", "bloom_book?select=*&order=species.asc") or []


def get_book_row(species):
    rows = rest("GET", f"bloom_book?select=*&species=eq.{species}")
    return rows[0] if rows else None


def get_ledger(reason=None):
    q = "bloom_ledger?select=*&order=created_at.asc"
    if reason:
        q += f"&reason=eq.{reason}"
    return rest("GET", q) or []


def set_planted(species="rose", nutrients=0, overflow=0, fed=False, **wallet):
    patch_state(phase="planted", species=species, nutrients=nutrients, overflow=overflow, fed=fed)
    if wallet:
        patch_wallet(**wallet)


# ===== 页面内钩子 =====
INIT_SCRIPT = r"""
(() => {
  // 1. 记录 bloom_* RPC 完成（用于确定性等待，不打扰请求本身）
  window.__rpcLog = [];
  const origFetch = window.fetch ? window.fetch.bind(window) : null;
  if (origFetch) {
    window.fetch = function (input, init) {
      const url = typeof input === 'string' ? input : ((input && input.url) || '');
      return origFetch(input, init).then((res) => {
        if (url.indexOf('/rpc/bloom_') >= 0) {
          const name = url.split('/rpc/')[1].split('?')[0];
          window.__rpcLog.push({ name, status: res.status, ok: res.ok });
        }
        return res;
      });
    };
  }
  // 2. 记录独立轻提示的出现（2.2s 自动消失，用观察者抓瞬态文案）
  window.__bloomHints = [];
  let hintWasShowing = false;
  const scanHint = () => {
    const el = document.querySelector('.bloom-hint');
    const txt = el ? (el.textContent || '').trim() : '';
    const showing = !!(el && el.classList.contains('bloom-hint--show') && txt);
    if (showing) {
      const log = window.__bloomHints;
      if (!log.length || log[log.length - 1] !== txt || !hintWasShowing) log.push(txt);
      hintWasShowing = true;
    } else {
      hintWasShowing = false;
    }
  };
  const attach = () => {
    const mo = new MutationObserver(scanHint);
    mo.observe(document.documentElement, {
      subtree: true, childList: true, characterData: true,
      attributes: true, attributeFilter: ['class'],
    });
    window.__bloomHintObserver = mo;
  };
  if (document.documentElement) attach();
  else document.addEventListener('DOMContentLoaded', attach, { once: true });
})();
"""

STAGE_JS = r"""() => {
  const stage = document.querySelector('.bloom-stage');
  if (!stage) return null;
  const q = (s) => stage.querySelector(s);
  const vis = (el) => {
    if (!el) return false;
    const cs = getComputedStyle(el);
    if (el.hidden || cs.display === 'none' || cs.visibility === 'hidden') return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  const copySpan = [...stage.querySelectorAll('.bloom-stage__copy span')].find((s) => !s.classList.contains('off'));
  const entryBtn = document.getElementById('bloomEntry');
  const entryArt = document.getElementById('bloomEntryArt');
  const names = (sel) => { const el = q(sel); return el ? el.textContent : ''; };
  const svg = q('.bloom-stage__svg');
  const water = q('[data-res="water"]');
  const fert = q('[data-res="fertilizer"]');
  const progress = q('[data-role="progress"]');
  const progressFill = q('[data-role="progressFill"]');
  const progressTrack = q('.bloom-stage__progress-track');
  const pf = progressFill ? progressFill.getBoundingClientRect() : null;
  const pt = progressTrack ? progressTrack.getBoundingClientRect() : null;
  return {
    phase: stage.dataset.phase || '',
    g: stage.dataset.g || '',
    motion: stage.classList.contains('bloom-stage--motion'),
    name: names('[data-role="name"]'),
    copy: copySpan ? copySpan.textContent : '',
    water: names('[data-role="water"]'),
    fertilizer: names('[data-role="fertilizer"]'),
    waterDisabled: water ? water.classList.contains('is-disabled') : null,
    waterAriaDisabled: water ? water.getAttribute('aria-disabled') : null,
    fertDisabled: fert ? fert.classList.contains('is-disabled') : null,
    fertAriaDisabled: fert ? fert.getAttribute('aria-disabled') : null,
    overflowHidden: q('[data-role="overflow"]') ? q('[data-role="overflow"]').hidden : null,
    overflowText: names('[data-role="overflow"]'),
    progressHidden: progress ? progress.hidden : null,
    progressRole: progress ? (progress.getAttribute('role') || '') : '',
    progressNow: progress ? (progress.getAttribute('aria-valuenow') || '') : '',
    progressMax: progress ? (progress.getAttribute('aria-valuemax') || '') : '',
    progressLabel: names('[data-role="progressLabel"]'),
    progressFillRatio: (pf && pt && pt.width > 0) ? (pf.width / pt.width) : null,
    progressFillStyleWidth: progressFill ? (progressFill.style.width || '') : '',
    testResetVisible: vis(q('[data-role="testReset"]')),
    testResetText: names('[data-role="testReset"]'),
    bloomHintVisible: vis(q('[data-role="bloomHint"]')),
    bloomHintText: names('[data-role="bloomHint"]'),
    seedbagVisible: vis(q('[data-role="seedbag"]')),
    chooserVisible: vis(q('[data-role="chooser"]')),
    chooserText: names('[data-role="chooser"]'),
    chooserBtnText: names('.bloom-stage__chooser-btn'),
    archiveVisible: vis(q('[data-role="archive"]')),
    archiveTitle: names('[data-role="archiveTitle"]'),
    archiveLang: names('[data-role="archiveLang"]'),
    archiveDate: names('[data-role="archiveDate"]'),
    archiveStamp: names('.bloom-archive__stamp'),
    archiveBtnText: names('.bloom-archive__btn'),
    bookOpen: !!(q('.bloom-book') && !q('.bloom-book').hidden && q('.bloom-book').classList.contains('bloom-book--show')),
    bookDotVisible: vis(q('[data-role="bookDot"]')),
    bookBtnVisible: vis(q('.bloom-stage__book')),
    closeVisible: vis(q('.bloom-stage__close')),
    plantAria: svg ? (svg.getAttribute('aria-label') || '') : '',
    evCounts: {
      day: stage.querySelectorAll('.bloom-stage__day').length,
      eyebrow: stage.querySelectorAll('.bloom-stage__eyebrow').length,
      path: stage.querySelectorAll('.bloom-stage__path, .bloom-node').length,
      demo: stage.querySelectorAll('.bloom-stage__demo, .bloom-stage__play, .bloom-stage__demo-tag').length,
      svg: stage.querySelectorAll('.bloom-stage__svg').length,
    },
    text: stage.innerText || '',
    entry: entryBtn ? {
      species: entryBtn.dataset.bloomSpecies || '',
      stage: entryBtn.dataset.bloomStage || '',
      aria: entryBtn.getAttribute('aria-label') || '',
    } : null,
    entryArtSvgCount: entryArt ? entryArt.querySelectorAll('svg').length : 0,
  };
}"""

ENTRY_JS = r"""() => {
  const btn = document.getElementById('bloomEntry');
  const art = document.getElementById('bloomEntryArt');
  const svgs = art ? [...art.querySelectorAll('svg')] : [];
  return {
    hidden: btn ? btn.hidden : null,
    species: btn ? (btn.dataset.bloomSpecies || '') : '',
    stage: btn ? (btn.dataset.bloomStage || '') : '',
    aria: btn ? (btn.getAttribute('aria-label') || '') : '',
    forms: svgs.map((s) => s.getAttribute('data-form') || ''),
    viewBoxes: svgs.map((s) => s.getAttribute('viewBox') || ''),
    sway: !!(art && art.querySelector('.bloom-entry__sway')),
    layers: art ? art.querySelectorAll('.bloom-entry__layer').length : 0,
    artRect: art ? (() => { const r = art.getBoundingClientRect(); return [r.width, r.height]; })() : null,
    btnRect: btn ? (() => { const r = btn.getBoundingClientRect(); return [r.width, r.height]; })() : null,
    clickable: btn ? !btn.disabled : false,
  };
}"""

BOOK_JS = r"""() => {
  const book = document.querySelector('.bloom-book');
  if (!book) return null;
  const cards = [...book.querySelectorAll('.bloom-book__card')].map((c) => ({
    species: c.dataset.species || '',
    status: c.dataset.status || '',
    blank: c.classList.contains('bloom-book__card--blank'),
    name: (c.querySelector('.bloom-book__name') || {}).textContent || '',
    lang: (c.querySelector('.bloom-book__lang') || {}).textContent || '',
    statusText: (c.querySelector('.bloom-book__status') || {}).textContent || '',
    date: (c.querySelector('.bloom-book__date') || {}).textContent || '',
    count: (c.querySelector('.bloom-book__count') || {}).textContent || '',
    blankText: (c.querySelector('.bloom-book__blank-text') || {}).textContent || '',
    pick: (c.querySelector('.bloom-book__pick') || {}).textContent || '',
  }));
  return {
    open: !book.hidden && book.classList.contains('bloom-book--show'),
    hidden: book.hidden,
    title: (book.querySelector('.bloom-book__title') || {}).textContent || '',
    cards,
    text: book.innerText || '',
  };
}"""

LAYOUT_JS = r"""() => {
  const bell = document.getElementById('noteBell');
  const apk = document.getElementById('apkUpdateEntry');
  // 同一次 evaluate 内只取消信封的 hidden（历史最坏情况：信封可见；更新箭头仅在 DOM 顺序里验证）
  bell.hidden = false;
  const ids = ['noteBell', 'apkUpdateEntry', 'bloomEntry', 'stickerEntry', 'me'];
  const rects = {};
  for (const id of ids) {
    const el = document.getElementById(id);
    const r = el ? el.getBoundingClientRect() : { left: 0, right: 0, top: 0, bottom: 0, width: 0, height: 0 };
    rects[id] = {
      left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height,
      hidden: el ? el.hidden : null,
    };
  }
  const br = bell.getBoundingClientRect();
  const hit = document.elementFromPoint(br.left + br.width / 2, br.top + br.height / 2);
  return {
    rects,
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
    hitBell: !!(hit && hit.closest && hit.closest('#noteBell')),
    hitId: hit ? (hit.id || hit.tagName) : null,
    domOrder: [...document.querySelectorAll('.topbar__right > *')].filter((el) => el.id).map((el) => el.id),
  };
}"""

STAGE_METRICS_JS = r"""() => {
  const stage = document.querySelector('.bloom-stage');
  if (!stage) return null;
  const svg = stage.querySelector('.bloom-stage__svg');
  const plant = svg ? svg.querySelector('#bl-plant') : null;
  const flower = svg ? svg.querySelector('#bl-flower') : null;
  if (!svg || !plant) return null;
  const sr = svg.getBoundingClientRect();
  const pr = plant.getBoundingClientRect();
  const fr = flower ? flower.getBoundingClientRect() : { width: 0, height: 0 };
  const info = stage.querySelector('.bloom-stage__info');
  const res = stage.querySelector('.bloom-stage__res');
  const ir = info ? info.getBoundingClientRect() : null;
  const rr = res ? res.getBoundingClientRect() : null;
  return {
    overflow: {
      l: Math.round(sr.left - pr.left),
      r: Math.round(pr.right - sr.right),
      t: Math.round(sr.top - pr.top),
      b: Math.round(pr.bottom - sr.bottom),
    },
    flowerSize: [Math.round(fr.width), Math.round(fr.height)],
    hScroll: stage.scrollWidth - stage.clientWidth,
    infoWithin: !!ir && ir.bottom <= innerHeight + 1 && ir.left >= -1 && ir.right <= innerWidth + 1,
    resWithin: !rr || (rr.left >= -1 && rr.right <= innerWidth + 1),
  };
}"""

# 1→30 逐档视觉指标：玫瑰的种子 / 茎 / 花头 / 花苞壳 / 开放程度
SWEEP_METRICS_JS = r"""() => {
  const stage = document.querySelector('.bloom-stage');
  if (!stage) return null;
  const svg = stage.querySelector('.bloom-stage__svg');
  if (!svg) return null;
  const num = (sel, attr) => {
    const el = svg.querySelector(sel);
    if (!el) return null;
    const v = parseFloat(el.getAttribute(attr));
    return Number.isFinite(v) ? v : null;
  };
  return {
    seedOpacity: num('#bl-seed', 'opacity'),
    stemOpacity: num('#bl-stemFill', 'opacity'),
    flowerOpacity: num('#bl-flower', 'opacity'),
    shellOpacity: num('#bl-shell', 'opacity'),
    plantOpacity: num('#bl-plant', 'opacity'),
    flowerTransform: (svg.querySelector('#bl-flower') || { getAttribute: () => '' }).getAttribute('transform') || '',
  };
}"""


# ===== 页面辅助 =====
def new_test_context(browser, **kwargs):
    opts = dict(
        viewport={"width": 390, "height": 844},
        device_scale_factor=2,
        is_mobile=True,
        has_touch=True,
    )
    opts.update(kwargs)
    ctx = browser.new_context(**opts)
    ctx.add_init_script(INIT_SCRIPT)
    page = ctx.new_page()
    page.set_default_timeout(15000)
    page.on("console", lambda m: errors.append(f"[console.{m.type}] {m.text}") if m.type == "error" else None)
    page.on("pageerror", lambda e: errors.append(f"[pageerror] {e}"))
    return ctx, page


def rpc_count(page, name):
    return page.evaluate(
        "(n) => ((window.__rpcLog || []).filter((e) => e.name === n)).length", name
    )


def wait_rpc(page, name, prev_count, timeout_ms=8000):
    return wait_until(
        page, lambda: rpc_count(page, name) > prev_count,
        timeout_ms=timeout_ms, desc=f"RPC {name} 完成",
    )


def reset_hints(page):
    page.evaluate("""() => {
      window.__bloomHints = [];
      // 同时收起上一条仍在 2.2s 展示窗口内的轻提示：否则观察者会在后续任意 DOM 变动时
      // 把旧文案重新记进空日志，造成「未入账却看到入账提示」的假阳性。
      const el = document.querySelector('.bloom-hint');
      if (el) {
        el.classList.remove('bloom-hint--show');
        el.classList.add('bloom-hint--out');
      }
    }""")


def hints(page):
    return page.evaluate("() => (window.__bloomHints || []).slice()")


def wait_hint(page, text, timeout_ms=6000):
    return wait_until(page, lambda: text in hints(page), timeout_ms=timeout_ms, desc=f"轻提示「{text}」")


def bloom_snapshot(page):
    return page.evaluate("""async () => {
      const mod = await import('/js/db.js');
      return await mod.db.bloomGetState();
    }""")


def rpc_page(page, method, *args):
    return page.evaluate(
        """async ({ method, args }) => {
          const mod = await import('/js/db.js');
          return await mod.db[method](...args);
        }""",
        {"method": method, "args": list(args)},
    )


def refresh_bloom(page):
    return page.evaluate("""async () => {
      const mod = await import('/js/bloom.js');
      return await mod.refreshBloomState();
    }""")


def wait_state(page, cond, desc, timeout_ms=8000):
    def probe():
        s = bloom_snapshot(page)
        return s if (s and cond(s)) else None
    return wait_until(page, probe, timeout_ms=timeout_ms, desc=desc)


def stage_snap(page):
    return page.evaluate(STAGE_JS)


def wait_stage(page, cond, desc, timeout_ms=8000):
    def probe():
        s = page.evaluate(STAGE_JS)
        return s if (s and cond(s)) else None
    return wait_until(page, probe, timeout_ms=timeout_ms, desc=desc)


def entry_snap(page):
    return page.evaluate(ENTRY_JS)


def wait_entry(page, cond, desc, timeout_ms=8000):
    def probe():
        s = page.evaluate(ENTRY_JS)
        return s if (s and cond(s)) else None
    return wait_until(page, probe, timeout_ms=timeout_ms, desc=desc)


def book_snap(page):
    return page.evaluate(BOOK_JS)


def open_stage(page):
    page.locator("#bloomEntry").click()
    wait_until(
        page, lambda: page.locator(".bloom-stage--show").count() > 0,
        timeout_ms=8000, desc="花房打开",
    )
    return stage_snap(page)


def close_stage(page):
    if page.locator(".bloom-stage").count() == 0:
        return
    page.locator(".bloom-stage__close").click()
    wait_until(
        page, lambda: page.locator(".bloom-stage").count() == 0,
        timeout_ms=4000, desc="花房关闭",
    )


def open_book(page, trigger_selector=".bloom-stage__book"):
    rpc_before = rpc_count(page, "bloom_mark_book_seen")
    page.locator(trigger_selector).click()
    wait_until(
        page, lambda: (book_snap(page) or {}).get("open") is True,
        timeout_ms=5000, desc="花谱打开",
    )
    wait_rpc(page, "bloom_mark_book_seen", rpc_before)
    return book_snap(page)


def close_book(page):
    page.locator(".bloom-book__back").click()
    wait_until(
        page, lambda: (book_snap(page) or {}).get("open") is False,
        timeout_ms=4000, desc="花谱关闭",
    )


def install_g_observer(page):
    page.evaluate("""() => {
      const stage = document.querySelector('.bloom-stage');
      window.__gLog = [];
      if (window.__gObs) window.__gObs.disconnect();
      window.__gObs = new MutationObserver(() => {
        const v = stage.dataset.g || '';
        const log = window.__gLog;
        if (!log.length || log[log.length - 1] !== v) log.push(v);
      });
      window.__gObs.observe(stage, { attributes: true, attributeFilter: ['data-g'] });
    }""")


def g_log(page):
    return page.evaluate("() => (window.__gLog || []).slice()")


def install_entry_observer(page):
    page.evaluate("""() => {
      const art = document.getElementById('bloomEntryArt');
      window.__entryLayerMax = 0;
      if (window.__entryObs) window.__entryObs.disconnect();
      window.__entryObs = new MutationObserver(() => {
        const n = art.querySelectorAll('.bloom-entry__layer').length;
        if (n > window.__entryLayerMax) window.__entryLayerMax = n;
      });
      window.__entryObs.observe(art, { childList: true, subtree: true, attributes: true });
    }""")


def install_fx_observer(page):
    page.evaluate("""() => {
      const garden = document.querySelector('.bloom-stage__garden');
      window.__fxLog = [];
      if (window.__fxObs) window.__fxObs.disconnect();
      window.__fxObs = new MutationObserver((muts) => {
        for (const m of muts) {
          for (const n of m.addedNodes) {
            if (n.nodeType === 1 && n.classList && n.classList.contains('bloom-fx')) {
              window.__fxLog.push(...n.classList);
            }
          }
        }
      });
      window.__fxObs.observe(garden, { childList: true });
    }""")


def fx_log(page):
    return page.evaluate("() => (window.__fxLog || []).slice()")


def local_today(page):
    return page.evaluate("""() => {
      const d = new Date();
      const p = (n) => String(n).padStart(2, '0');
      return `${d.getFullYear()}.${p(d.getMonth() + 1)}.${p(d.getDate())}`;
    }""")


def expected_aria(species, stage):
    return f"你们的花：{SPECIES_META[species][0]} · {STAGE_LABELS[stage]}"


def fill_pct_style_ok(style, n):
    """浏览器会把 0.00% / 100.00% 规范化成 0% / 100%，按数值比较（容差 0.05 个百分点）。"""
    try:
        got = float(str(style).strip().rstrip("%"))
    except (TypeError, ValueError):
        return False
    return abs(got - min(1.0, n / 30) * 100) <= 0.05


# ===== 开始 =====
with sync_playwright() as p:
    cleanup_test_data()
    browser = p.chromium.launch(headless=True)
    ctx, page = new_test_context(browser)
    book_open_count = {"n": 0}

    print("== 1. 登录入账（+1 水滴，幂等）+ 初始状态 ==", flush=True)
    check("登录成功进入主页", login(page, BASE, TEST_USER, TEST_PASSWORD), page.url)
    check(
        "测试环境稳定模式生效（html.e2e-stable）且默认走降级通道（__e2e_fx_off=1）",
        page.evaluate("() => document.documentElement.classList.contains('e2e-stable')")
        and page.evaluate("() => localStorage.getItem('__e2e_fx_off')") == "1",
    )
    wait_rpc(page, "bloom_daily_login", 0)
    check("首次登录弹出「今日登录 · 水滴 +1」轻提示", wait_hint(page, "今日登录 · 水滴 +1"), str(hints(page)))
    page.wait_for_selector("#bloomEntry:not([hidden])", timeout=8000)
    init_snap = bloom_snapshot(page)
    check(
        "初始快照：水 1 / 肥 0 / 玫瑰 0 养分 / 花谱仅玫瑰待盛开 / lockedCount=4 / 无新解锁",
        init_snap["wallet"] == {"water": 1, "fertilizer": 0}
        and init_snap["state"] == {"phase": "planted", "species": "rose", "nutrients": 0, "overflow": 0, "fed": False}
        and len(init_snap["book"]) == 1
        and init_snap["book"][0]["species"] == "rose"
        and init_snap["book"][0]["status"] == "waiting"
        and init_snap["lockedCount"] == 4
        and init_snap["newUnlock"] is False,
        str(init_snap),
    )
    login_ledger = get_ledger("login")
    check(
        "登录入账落账本：本账号当日 1 条 login 记录，钱包 water=1",
        len(login_ledger) == 1 and get_wallet()["water"] == 1,
        f"ledger={len(login_ledger)} wallet={get_wallet()}",
    )
    init_entry = entry_snap(page)
    check(
        "顶栏迷你图标初始为玫瑰种子形态（46×46，不挂 sway）",
        init_entry["hidden"] is False and init_entry["species"] == "rose"
        and init_entry["stage"] == "seed" and init_entry["aria"] == expected_aria("rose", "seed")
        and init_entry["forms"] == ["seed"] and init_entry["viewBoxes"] == ["0 0 46 46"]
        and init_entry["sway"] is False and init_entry["layers"] == 0,
        str(init_entry),
    )

    print("== 2. 顶栏布局：390 / 360 宽（信封可见；更新箭头验 DOM 顺序与隐藏态；花/图鉴/头像全显示）==", flush=True)
    orig_bell = page.evaluate("() => document.getElementById('noteBell').hidden")
    for width in (390, 360):
        page.set_viewport_size({"width": width, "height": 844})
        page.wait_for_timeout(120)
        data = page.evaluate(LAYOUT_JS)
        rects = data["rects"]
        order = data["domOrder"]
        check(f"{width}px 顶栏 DOM 顺序为 信封→更新箭头→花→图鉴→头像", order == ["noteBell", "apkUpdateEntry", "bloomEntry", "stickerEntry", "me"], str(order))
        check(
            f"{width}px 更新箭头保持隐藏（不占窄屏宽度）",
            rects["apkUpdateEntry"]["hidden"] is True and rects["apkUpdateEntry"]["width"] == 0,
            str(rects["apkUpdateEntry"]),
        )
        vis_ids = [k for k in rects if rects[k]["width"] > 0]
        sorted_ids = sorted(vis_ids, key=lambda k: rects[k]["left"])
        check(
            f"{width}px 可见图标从左到右为 信封→花→图鉴→头像",
            sorted_ids == ["noteBell", "bloomEntry", "stickerEntry", "me"], str(sorted_ids),
        )
        gaps = [rects[b]["left"] - rects[a]["right"] for a, b in zip(sorted_ids, sorted_ids[1:])]
        disjoint = all(gap >= -0.01 for gap in gaps)
        in_view = all(rects[k]["left"] >= -0.5 and rects[k]["right"] <= width + 0.5 for k in sorted_ids)
        detail = (
            f"gaps={[round(g, 1) for g in gaps]} scrollW={data['scrollWidth']}/{data['innerWidth']} "
            f"hit={data['hitId']} rects=" + ",".join(f"{k}:{rects[k]['left']:.0f}-{rects[k]['right']:.0f}" for k in sorted_ids)
        )
        check(f"{width}px 可见图标矩形互不相交", disjoint, detail)
        check(f"{width}px 顶栏无横向溢出且图标都在视口内", in_view and data["scrollWidth"] <= data["innerWidth"], detail)
        check(f"{width}px elementFromPoint 点信封中心命中 #noteBell", data["hitBell"], detail)
        b = rects["bloomEntry"]
        check(f"{width}px 花入口尺寸保持 36×36", abs(b["width"] - 36) <= 0.5 and abs(b["height"] - 36) <= 0.5, f"{b['width']}x{b['height']}")
    page.evaluate(
        "(v) => { document.getElementById('noteBell').hidden = v.bell; }",
        {"bell": orig_bell},
    )
    page.set_viewport_size({"width": 390, "height": 844})
    page.wait_for_timeout(100)
    check("顶栏入口可点击", entry_snap(page)["clickable"] is True)

    print("== 3. 花房极简 + 打开不自动播放 + 降级通道静止 ==", flush=True)
    st = open_stage(page)
    ev = st["evCounts"]
    check(
        "花房无「第几天」/eyebrow/阶段节点/演示控件，无「生长演示」「正式版隐藏」文案",
        ev["day"] == 0 and ev["eyebrow"] == 0 and ev["path"] == 0 and ev["demo"] == 0
        and "生长演示" not in st["text"] and "生 长 演 示" not in st["text"]
        and "正式版隐藏" not in st["text"] and "正 式 版 隐 藏" not in st["text"]
        and not re.search(r"第\s*\d+\s*天", st["text"]),
        str(ev) + " text=" + st["text"][:120],
    )
    check(
        "花房只保留：左上花谱按钮、右上关闭、测试重置、植物、资源栏、花名、进度条、阶段文案",
        st["bookBtnVisible"] and st["closeVisible"] and st["plantAria"] == "一株正在生长的玫瑰"
        and st["testResetVisible"] is True and st["testResetText"] == "测试重置"
        and st["name"] == "玫瑰" and st["copy"] == STAGE_COPY[0]
        and st["water"] == "1" and st["fertilizer"] == "0"
        and st["waterDisabled"] is False and st["fertDisabled"] is True
        and st["fertAriaDisabled"] == "true"
        and st["overflowHidden"] is True and st["bloomHintVisible"] is False
        and st["seedbagVisible"] is False and st["chooserVisible"] is False
        and st["archiveVisible"] is False and st["bookDotVisible"] is False
        and st["g"] == "0.000" and st["evCounts"]["svg"] == 1
        and st["motion"] is False,
        str(st),
    )
    check(
        "花房初始进度：progressbar「养分 0 / 30」可见、aria-valuenow=0 / max=30、填充 0%",
        st["progressHidden"] is False and st["progressRole"] == "progressbar"
        and st["progressNow"] == "0" and st["progressMax"] == "30"
        and st["progressLabel"] == "养分 0 / 30"
        and fill_pct_style_ok(st["progressFillStyleWidth"], 0)
        and st["progressFillRatio"] is not None and abs(st["progressFillRatio"]) <= 0.02,
        str({k: st[k] for k in ("progressHidden", "progressRole", "progressNow", "progressMax", "progressLabel", "progressFillRatio", "progressFillStyleWidth")}),
    )
    page.wait_for_timeout(1200)
    st2 = stage_snap(page)
    check(
        "打开花房不自动播放（1.2s 后 g 仍为 0.000、仍在 planted、无特效元素残留）",
        st2["g"] == "0.000" and st2["phase"] == "planted"
        and page.locator(".bloom-stage .bloom-fx").count() == 0,
        str(st2),
    )
    css_deg = page.evaluate("""() => {
      const gcs = (sel, prop) => {
        const el = document.querySelector(sel);
        return el ? getComputedStyle(el)[prop] : 'missing';
      };
      return {
        entryAnim: gcs('.bloom-entry', 'animationName'),
        hintAnim: gcs('.bloom-hint', 'animationName'),
        hintTransition: gcs('.bloom-hint', 'transitionProperty'),
        bloomhintAnim: gcs('.bloom-stage__bloomhint', 'animationName'),
        archiveTransition: gcs('.bloom-stage__archive', 'transitionProperty'),
        stageTransition: gcs('.bloom-stage', 'transitionProperty'),
        copySpanTransition: gcs('.bloom-stage__copy span', 'transitionProperty'),
        progressFillTransition: gcs('.bloom-stage__progress-fill', 'transitionProperty'),
      };
    }""")
    check(
        "e2e-stable + 降级（__e2e_fx_off=1）下花房无动画/过渡（entry/hint/bloomhint 动画 none，stage/copy/进度条过渡 none）",
        css_deg["entryAnim"] in ("none", "missing") and css_deg["hintAnim"] == "none"
        and css_deg["hintTransition"] == "none" and css_deg["bloomhintAnim"] == "none"
        and css_deg["archiveTransition"] == "none" and css_deg["stageTransition"] == "none"
        and css_deg["copySpanTransition"] == "none" and css_deg["progressFillTransition"] == "none",
        str(css_deg),
    )
    close_stage(page)

    print("== 4. 入账：新建 / 完成 / 幂等 / 每日上限 3 / 归属校验 ==", flush=True)
    t1 = "E2E-测试-养花-新建1"
    reset_hints(page)
    rpc_before = rpc_count(page, "bloom_todo_reward")
    check("新建第 1 条待办成功上屏", add_todo(page, t1))
    wait_rpc(page, "bloom_todo_reward", rpc_before)
    check("新建待办入账：化肥 +1 且弹「新建待办 · 化肥 +1」", wait_hint(page, "新建待办 · 化肥 +1") and bloom_snapshot(page)["wallet"]["fertilizer"] == 1, str(hints(page)))
    todo1 = rest("GET", f"todos?select=id,created_by&text=eq.{urllib.request.quote(t1)}")[0]
    check(
        "新建入账账本落 1 条（reason=create，ref_id=待办 id）",
        len(get_ledger("create")) == 1 and get_ledger("create")[0]["ref_id"] == todo1["id"],
        str(get_ledger("create")),
    )
    dup_create = rpc_page(page, "bloomTodoReward", todo1["id"], "create")
    check(
        "重复调用新建入账被服务端拒绝（already_rewarded，不重复加化肥）",
        dup_create["ok"] is False and dup_create["reason"] == "already_rewarded"
        and dup_create["wallet"]["fertilizer"] == 1,
        str(dup_create),
    )
    # 越权：非本人创建的待办不能计入新建入账
    profile_ids = [r["id"] for r in rest("GET", "profiles?select=id")]
    other_id = next((i for i in profile_ids if i != todo1["created_by"]), None)
    check("测试库存在两个账号（可验证归属校验）", other_id is not None, str(profile_ids))
    if other_id:
        probe_rows = rest(
            "POST", "todos",
            {"text": "E2E-测试-养花-越权探针", "created_by": other_id},
            prefer="return=representation",
        )
        probe_id = probe_rows[0]["id"]
        steal = rpc_page(page, "bloomTodoReward", probe_id, "create")
        check(
            "对方创建的待办调用新建入账返回 not_owner 且不加化肥",
            steal["ok"] is False and steal["reason"] == "not_owner" and steal["wallet"]["fertilizer"] == 1,
            str(steal),
        )

    # 完成 +2
    reset_hints(page)
    rpc_before = rpc_count(page, "bloom_todo_reward")
    page.locator(f'.todo:has-text("{t1}") .todo__check').click()
    wait_rpc(page, "bloom_todo_reward", rpc_before)
    check(
        "完成待办入账：化肥 +2 且弹「完成待办 · 化肥 +2」",
        wait_hint(page, "完成待办 · 化肥 +2") and wait_state(page, lambda s: s["wallet"]["fertilizer"] == 3, "化肥余额 3")
        and len(get_ledger("complete")) == 1,
        str(hints(page)) + " " + str(bloom_snapshot(page)["wallet"]),
    )
    # 取消完成再完成：不重复计（已完成待办复选框 pointer-events:none，走长按菜单「撤销完成」）
    wait_toast_gone(page)
    card1 = page.locator('.todo', has_text=t1).first
    card1.click(button='right')
    page.wait_for_selector('.action-sheet__icon-btn[aria-label="撤销完成"]', timeout=5000)
    check(
        "已完成待办长按菜单提供「撤销完成」入口",
        page.locator('.action-sheet__icon-btn[aria-label="撤销完成"]').count() >= 1,
    )
    page.locator('.action-sheet__icon-btn[aria-label="撤销完成"]').click()
    wait_until(
        page, lambda: page.locator(f'.todo:has-text("{t1}") .todo__check--done').count() == 0,
        timeout_ms=8000, desc="撤销完成生效",
    )
    page.wait_for_timeout(250)
    check("取消完成不发入账（化肥仍为 3）", bloom_snapshot(page)["wallet"]["fertilizer"] == 3)
    reset_hints(page)
    rpc_before = rpc_count(page, "bloom_todo_reward")
    page.locator(f'.todo:has-text("{t1}") .todo__check').click()
    wait_rpc(page, "bloom_todo_reward", rpc_before)
    page.wait_for_timeout(350)  # 等前端把 RPC 结果落地（ok=false 不弹提示）
    check(
        "取消后再完成不重复入账（无入账提示、化肥仍 3、账本仍 1 条）",
        "完成待办 · 化肥 +2" not in hints(page)
        and bloom_snapshot(page)["wallet"]["fertilizer"] == 3
        and len(get_ledger("complete")) == 1,
        str(hints(page)) + " " + str(bloom_snapshot(page)["wallet"]),
    )
    dup_complete = rpc_page(page, "bloomTodoReward", todo1["id"], "complete")
    check(
        "重复调用完成入账被服务端拒绝（already_rewarded，reward=2，余额不变）",
        dup_complete["ok"] is False and dup_complete["reason"] == "already_rewarded"
        and dup_complete["reward"] == 2 and dup_complete["wallet"]["fertilizer"] == 3,
        str(dup_complete),
    )

    # 每日上限：新建前 3 个计入，第 4 个不计
    for idx, (text, expect_fert) in enumerate([("E2E-测试-养花-新建2", 4), ("E2E-测试-养花-新建3", 5)], start=2):
        reset_hints(page)
        rpc_before = rpc_count(page, "bloom_todo_reward")
        check(f"新建第 {idx} 条待办成功上屏", add_todo(page, text))
        wait_rpc(page, "bloom_todo_reward", rpc_before)
        check(
            f"第 {idx} 个新建计入：化肥 {expect_fert-1}→{expect_fert} 且有提示",
            wait_hint(page, "新建待办 · 化肥 +1")
            and wait_state(page, lambda s, n=expect_fert: s["wallet"]["fertilizer"] == n, f"化肥余额 {expect_fert}"),
            str(bloom_snapshot(page)["wallet"]),
        )
    t4 = "E2E-测试-养花-新建4"
    reset_hints(page)
    rpc_before = rpc_count(page, "bloom_todo_reward")
    check("新建第 4 条待办成功上屏", add_todo(page, t4))
    wait_rpc(page, "bloom_todo_reward", rpc_before)
    page.wait_for_timeout(200)
    todo4 = rest("GET", f"todos?select=id&text=eq.{urllib.request.quote(t4)}")[0]
    limit_create = rpc_page(page, "bloomTodoReward", todo4["id"], "create")
    check(
        "每日新建入账上限 3 个：第 4 条不计（无提示、化肥仍 5、账本 3 条、RPC 返回 daily_limit）",
        "新建待办 · 化肥 +1" not in hints(page)
        and bloom_snapshot(page)["wallet"]["fertilizer"] == 5
        and len(get_ledger("create")) == 3
        and limit_create["ok"] is False and limit_create["reason"] == "daily_limit",
        str(hints(page)) + " " + str(limit_create),
    )
    # 完成第 2/3 条 +2；第 4 条超上限不计
    for idx, (text, expect_fert) in enumerate([("E2E-测试-养花-新建2", 7), ("E2E-测试-养花-新建3", 9)], start=2):
        reset_hints(page)
        rpc_before = rpc_count(page, "bloom_todo_reward")
        page.locator(f'.todo:has-text("{text}") .todo__check').click()
        wait_rpc(page, "bloom_todo_reward", rpc_before)
        check(
            f"第 {idx} 个完成计入：化肥 {expect_fert-2}→{expect_fert} 且有提示",
            wait_hint(page, "完成待办 · 化肥 +2")
            and wait_state(page, lambda s, n=expect_fert: s["wallet"]["fertilizer"] == n, f"化肥余额 {expect_fert}"),
            str(bloom_snapshot(page)["wallet"]),
        )
    reset_hints(page)
    rpc_before = rpc_count(page, "bloom_todo_reward")
    page.locator(f'.todo:has-text("{t4}") .todo__check').click()
    wait_rpc(page, "bloom_todo_reward", rpc_before)
    page.wait_for_timeout(200)
    limit_complete = rpc_page(page, "bloomTodoReward", todo4["id"], "complete")
    check(
        "每日完成入账上限 3 个：第 4 条不计（无提示、化肥仍 9、账本 3 条、RPC 返回 daily_limit）",
        "完成待办 · 化肥 +2" not in hints(page)
        and bloom_snapshot(page)["wallet"]["fertilizer"] == 9
        and len(get_ledger("complete")) == 3
        and limit_complete["ok"] is False and limit_complete["reason"] == "daily_limit",
        str(hints(page)) + " " + str(limit_complete),
    )

    print("== 5. 手动浇灌：0/满置灰提示、+1/+3、溢出余粮、阈值同步、降级瞬时 ==", flush=True)
    open_stage(page)
    # 两个都 0：置灰 + 点击给轻提示（仍可点，不消耗）
    patch_wallet(water=0, fertilizer=0)
    refresh_bloom(page)
    wait_stage(page, lambda s: s["water"] == "0" and s["fertilizer"] == "0", "资源按钮显示 0/0")
    st = stage_snap(page)
    check(
        "资源为 0 时两按钮置灰（is-disabled + aria-disabled）",
        st["waterDisabled"] is True and st["fertDisabled"] is True
        and st["waterAriaDisabled"] == "true" and st["fertAriaDisabled"] == "true",
        str(st),
    )
    reset_hints(page)
    # 置灰按钮带 aria-disabled=true（供读屏）但产品有意保持可点以给出轻提示；
    # Playwright 把 aria-disabled 当不可启用，用 force=True 发真实指针点击绕过可操作门。
    page.locator('.bloom-stage__resbtn[data-res="fertilizer"]').click(force=True)
    check("化肥为 0 点击提示「新建或完成待办可以攒化肥」", wait_hint(page, "新建或完成待办可以攒化肥"), str(hints(page)))
    reset_hints(page)
    page.locator('.bloom-stage__resbtn[data-res="water"]').click(force=True)
    check("水滴为 0 点击提示「今天登录就有 1 滴水啦」", wait_hint(page, "今天登录就有 1 滴水啦"), str(hints(page)))
    no_res = rpc_page(page, "bloomFeed", "water")
    check(
        "服务端同样拒绝零余额浇灌（no_resource，不扣不改）",
        no_res["ok"] is False and no_res["reason"] == "no_resource"
        and no_res["state"]["nutrients"] == 0 and no_res["wallet"]["water"] == 0,
        str(no_res),
    )

    # 水滴 +1 / 化肥 +3（降级通道：g 瞬时到位）
    set_planted("rose", 0, 0, False, water=2, fertilizer=1)
    refresh_bloom(page)
    wait_stage(page, lambda s: s["g"] == "0.000" and s["water"] == "2" and s["fertilizer"] == "1", "浇灌前置状态")
    install_g_observer(page)
    rpc_before = rpc_count(page, "bloom_feed")
    page.locator('.bloom-stage__resbtn[data-res="water"]').click()
    wait_rpc(page, "bloom_feed", rpc_before)
    wait_stage(page, lambda s: s["water"] == "1" and s["g"] == "0.033", "水滴后 g=0.033")
    st = stage_snap(page)
    gl = g_log(page)
    check(
        "水滴：扣 1 滴、养分 +1（g=0.033），降级通道瞬时到位（g 无中间值），进度条同步到 1/30",
        st["water"] == "1" and st["g"] == "0.033" and gl == ["0.033"]
        and st["progressHidden"] is False and st["progressLabel"] == "养分 1 / 30"
        and st["progressNow"] == "1" and fill_pct_style_ok(st["progressFillStyleWidth"], 1)
        and st["progressFillRatio"] is not None and abs(st["progressFillRatio"] - 1 / 30) <= 0.02
        and wait_state(page, lambda s: s["state"]["nutrients"] == 1 and s["state"]["fed"] is True, "养分 1/fed"),
        f"gLog={gl} stage={st}",
    )
    snap = bloom_snapshot(page)
    rose_row = next((b for b in snap["book"] if b["species"] == "rose"), None)
    check("首次浇灌后花谱状态变为「正在养」（feeding status=growing）", rose_row is not None and rose_row["status"] == "growing", str(rose_row))
    archive_early = rpc_page(page, "bloomArchive")
    check(
        "养分未满时入谱被拒（not_bloomed）",
        archive_early["ok"] is False and archive_early["reason"] == "not_bloomed",
        str(archive_early),
    )
    rpc_before = rpc_count(page, "bloom_feed")
    page.locator('.bloom-stage__resbtn[data-res="fertilizer"]').click()
    wait_rpc(page, "bloom_feed", rpc_before)
    wait_stage(page, lambda s: s["fertilizer"] == "0" and s["g"] == "0.133", "化肥后 g=0.133")
    st = stage_snap(page)
    gl = g_log(page)
    check(
        "化肥：扣 1 份、养分 +3（0→4，g=0.133）；化肥 0 后按钮置灰、g 无中间值、进度 4/30",
        st["fertilizer"] == "0" and st["g"] == "0.133" and gl == ["0.033", "0.133"]
        and st["progressLabel"] == "养分 4 / 30" and st["progressNow"] == "4"
        and fill_pct_style_ok(st["progressFillStyleWidth"], 4),
        f"gLog={gl} stage={st}",
    )
    check(
        "化肥 0 后按钮置灰（aria-disabled=true），水滴仍有 1 可用",
        st["fertDisabled"] is True and st["fertAriaDisabled"] == "true"
        and st["waterDisabled"] is False and st["water"] == "1",
        str(st),
    )
    check(
        "4 养分文案仍为阶段 0「埋在土里」，topbar 仍为 seed",
        st["copy"] == STAGE_COPY[0] and st["entry"]["stage"] == "seed",
        str(st),
    )

    # 跨阈值：4→5（5/30 → sprout + 文案切「顶出土了」）
    patch_state(nutrients=4, fed=True)
    patch_wallet(water=1)
    refresh_bloom(page)
    wait_stage(page, lambda s: s["g"] == "0.133" and s["water"] == "1", "前置 4 养分")
    install_g_observer(page)
    rpc_before = rpc_count(page, "bloom_feed")
    page.locator('.bloom-stage__resbtn[data-res="water"]').click()
    wait_rpc(page, "bloom_feed", rpc_before)
    wait_stage(page, lambda s: s["g"] == "0.167" and s["water"] == "0", "5 养分 g=0.167")
    wait_entry(page, lambda e: e["stage"] == "sprout", "顶栏苗形态")
    st = stage_snap(page)
    en = entry_snap(page)
    gl = g_log(page)
    check(
        "5 养分跨 5/30 阈值：顶栏切幼苗（aria/形态），文案切「顶出土了」，进度 5/30，降级 g 瞬时 0.167",
        en["species"] == "rose" and en["stage"] == "sprout" and en["forms"] == ["sprout"]
        and en["aria"] == expected_aria("rose", "sprout") and en["sway"] is False and en["layers"] == 0
        and st["g"] == "0.167" and gl == ["0.167"] and st["copy"] == STAGE_COPY[1]
        and st["progressLabel"] == "养分 5 / 30" and st["progressNow"] == "5"
        and st["waterDisabled"] is True and st["waterAriaDisabled"] == "true",
        f"entry={en} gLog={gl} stage={st}",
    )

    # 跨阈值：15→18（16/30 → bud；文案 15 真叶 → 18 花苞）
    patch_state(nutrients=15, fed=True)
    patch_wallet(water=0, fertilizer=1)
    refresh_bloom(page)
    wait_stage(page, lambda s: s["g"] == "0.500", "前置 15 养分")
    en0 = entry_snap(page)
    st0 = stage_snap(page)
    check(
        "15 养分（g=0.500）顶栏仍为幼苗，文案阶段 2「真叶一片片舒开」",
        en0["stage"] == "sprout" and st0["copy"] == STAGE_COPY[2]
        and st0["progressLabel"] == "养分 15 / 30",
        f"{en0} {st0}",
    )
    rpc_before = rpc_count(page, "bloom_feed")
    page.locator('.bloom-stage__resbtn[data-res="fertilizer"]').click()
    wait_rpc(page, "bloom_feed", rpc_before)
    wait_stage(page, lambda s: s["g"] == "0.600" and s["fertilizer"] == "0", "18 养分 g=0.600")
    wait_entry(page, lambda e: e["stage"] == "bud", "顶栏花苞形态")
    en = entry_snap(page)
    st = stage_snap(page)
    check(
        "18 养分跨 16/30 阈值：顶栏切花苞（挂 sway、aria 花苞），文案切「枝头结出小花苞」，进度 18/30",
        en["stage"] == "bud" and en["forms"] == ["bud"] and en["aria"] == expected_aria("rose", "bud")
        and en["sway"] is True and en["layers"] == 0
        and st["copy"] == STAGE_COPY[3] and st["g"] == "0.600"
        and st["progressLabel"] == "养分 18 / 30" and st["progressNow"] == "18",
        f"entry={en} stage={st}",
    )

    # 跨文案：22→25（花苞闭合 → 花瓣慢慢舒开；顶栏仍为花苞，27 才盛放）
    patch_state(nutrients=22, fed=True)
    patch_wallet(fertilizer=1)
    refresh_bloom(page)
    wait_stage(page, lambda s: s["g"] == "0.733", "前置 22 养分")
    st22 = stage_snap(page)
    check(
        "22 养分（g=0.733，花苞闭合）文案「枝头结出小花苞，还紧紧地合着」，顶栏花苞，进度 22/30",
        st22["copy"] == STAGE_COPY[3] and st22["entry"]["stage"] == "bud"
        and st22["progressLabel"] == "养分 22 / 30" and st22["progressNow"] == "22",
        str(st22),
    )
    rpc_before = rpc_count(page, "bloom_feed")
    page.locator('.bloom-stage__resbtn[data-res="fertilizer"]').click()
    wait_rpc(page, "bloom_feed", rpc_before)
    wait_stage(page, lambda s: s["g"] == "0.833" and s["fertilizer"] == "0", "25 养分 g=0.833")
    en = entry_snap(page)
    st = stage_snap(page)
    check(
        "25 养分（半开）：文案切「花瓣慢慢舒开，就快开好了」，顶栏仍花苞，未到 30 不出现盛放提示，进度 25/30",
        en["stage"] == "bud" and en["forms"] == ["bud"] and en["aria"] == expected_aria("rose", "bud")
        and en["sway"] is True and st["copy"] == STAGE_COPY[4] and st["bloomHintVisible"] is False
        and st["progressLabel"] == "养分 25 / 30" and st["progressNow"] == "25",
        f"entry={en} stage={st}",
    )

    # 跨顶栏阈值：25→28（27/30 → bloom + 文案「开得正好，就今天」）；差 2 点满 30 溢出 +1
    patch_state(nutrients=28, fed=False, overflow=0)
    patch_wallet(water=1, fertilizer=1)
    refresh_bloom(page)
    wait_stage(page, lambda s: s["g"] == "0.933", "前置 28 养分")
    wait_entry(page, lambda e: e["stage"] == "bloom", "顶栏盛放形态")
    st28 = stage_snap(page)
    check(
        "28 养分（g=0.933，全开）：文案「开得正好，就今天」，顶栏切盛放（挂 sway），进度 28/30",
        st28["copy"] == STAGE_COPY[5] and st28["entry"]["stage"] == "bloom"
        and st28["entry"]["aria"] == expected_aria("rose", "bloom")
        and st28["progressLabel"] == "养分 28 / 30" and st28["progressNow"] == "28",
        str(st28),
    )
    install_g_observer(page)
    rpc_before = rpc_count(page, "bloom_feed")
    page.locator('.bloom-stage__resbtn[data-res="fertilizer"]').click()
    wait_rpc(page, "bloom_feed", rpc_before)
    wait_stage(page, lambda s: s["g"] == "1.000" and s["bloomHintVisible"] is True, "满 30 盛放")
    st = stage_snap(page)
    check(
        "28 养分喂 1 份化肥立刻盛放：养分封顶 30、溢出余粮 +1、提示「轻触花朵，收进花谱」、进度 30/30",
        st["g"] == "1.000" and st["overflowHidden"] is False and st["overflowText"] == "下一株余粮 +1"
        and st["bloomHintVisible"] is True and st["bloomHintText"] == "轻触花朵，收进花谱"
        and st["copy"] == STAGE_COPY[5] and st["waterDisabled"] is True and st["fertDisabled"] is True
        and st["progressLabel"] == "养分 30 / 30" and st["progressNow"] == "30"
        and fill_pct_style_ok(st["progressFillStyleWidth"], 30)
        and st["progressFillRatio"] is not None and abs(st["progressFillRatio"] - 1.0) <= 0.02
        and g_log(page) == ["1.000"],
        str(st),
    )
    snap = bloom_snapshot(page)
    check(
        "满 30 状态落库：nutrients=30 / overflow=1 / fed=true；顶栏盛放",
        snap["state"]["nutrients"] == 30 and snap["state"]["overflow"] == 1 and snap["state"]["fed"] is True
        and entry_snap(page)["stage"] == "bloom",
        str(snap["state"]),
    )
    reset_hints(page)
    rpc_before = rpc_count(page, "bloom_feed")
    page.locator('.bloom-stage__resbtn[data-res="water"]').click(force=True)
    check(
        "盛放后资源按钮置灰：再点不出 RPC，轻提示「花开好了，先收进花谱吧」",
        wait_hint(page, "花开好了，先收进花谱吧") and rpc_count(page, "bloom_feed") == rpc_before,
        str(hints(page)),
    )
    full_rpc = rpc_page(page, "bloomFeed", "water")
    check(
        "服务端同样拒绝盛放后浇灌（full，不扣资源不改养分）",
        full_rpc["ok"] is False and full_rpc["reason"] == "full"
        and full_rpc["state"]["nutrients"] == 30 and full_rpc["wallet"]["water"] == 1,
        str(full_rpc),
    )
    page.wait_for_timeout(1000)
    st = stage_snap(page)
    check(
        "盛放后不点就保持盛放（1s 后仍 planted / 提示仍在 / 不自动重置）",
        st["phase"] == "planted" and st["g"] == "1.000" and st["bloomHintVisible"] is True
        and st["archiveVisible"] is False,
        str(st),
    )

    # 差 1 点满 30：溢出余粮 +2（为入谱后种子袋继承余粮做前置）
    patch_state(nutrients=29, fed=True, overflow=0)
    patch_wallet(water=0, fertilizer=1)
    refresh_bloom(page)
    wait_stage(page, lambda s: s["g"] == "0.967" and s["overflowHidden"] is True, "前置 29 养分")
    st29 = stage_snap(page)
    check(
        "29 养分（g=0.967）文案「开得正好，就今天」，进度 29/30，顶栏盛放",
        st29["copy"] == STAGE_COPY[5] and st29["progressLabel"] == "养分 29 / 30"
        and st29["progressNow"] == "29" and st29["entry"]["stage"] == "bloom",
        str(st29),
    )
    rpc_before = rpc_count(page, "bloom_feed")
    page.locator('.bloom-stage__resbtn[data-res="fertilizer"]').click()
    wait_rpc(page, "bloom_feed", rpc_before)
    wait_stage(page, lambda s: s["g"] == "1.000" and s["overflowText"] == "下一株余粮 +2", "溢出余粮 +2")
    st = stage_snap(page)
    check(
        "29 养分喂 1 份化肥：溢出余粮 +2，显示「下一株余粮 +2」，发光提示出现",
        st["overflowHidden"] is False and st["overflowText"] == "下一株余粮 +2"
        and st["bloomHintVisible"] is True and st["g"] == "1.000",
        str(st),
    )

    print("== 6. 盛放入谱小仪式 + 花谱首个已解锁卡片 ==", flush=True)
    today = local_today(page)
    check("入谱前花谱 rose 尚未入谱（bloom_count=0）", get_book_row("rose")["bloom_count"] == 0, str(get_book_row("rose")))
    page.locator(".bloom-stage__svg").click()
    wait_stage(page, lambda s: s["archiveVisible"] is True, "入谱卡片出现")
    st = stage_snap(page)
    check(
        "轻触花朵出现入谱卡片：玫瑰 · 第 1 次入谱 / 花语 · 偏爱 · 爱 / 今日日期 / 已入谱印章 / 收进花谱按钮",
        st["archiveTitle"] == "玫瑰 · 第 1 次入谱" and st["archiveLang"] == "花语 · 偏爱 · 爱"
        and st["archiveDate"] == today and re.match(r"^\d{4}\.\d{2}\.\d{2}$", st["archiveDate"]) is not None
        and st["archiveStamp"] == "已入谱" and st["archiveBtnText"] == "收进花谱"
        and st["bloomHintVisible"] is False,
        str(st),
    )
    # 点背板取消卡片：不消失花朵，仍可重新打开
    page.locator('.bloom-stage__archive').click(position={"x": 8, "y": 8})
    wait_stage(page, lambda s: s["archiveVisible"] is False and s["bloomHintVisible"] is True, "背板关闭入谱卡片")
    check(
        "点入谱卡片背板关闭卡片：不入谱、仍保持盛放（phase=planted，提示回来）",
        stage_snap(page)["phase"] == "planted" and get_book_row("rose")["bloom_count"] == 0,
        str(stage_snap(page)),
    )
    page.locator(".bloom-stage__svg").click()
    wait_stage(page, lambda s: s["archiveVisible"] is True, "入谱卡片再次出现")
    rpc_before = rpc_count(page, "bloom_archive")
    page.locator(".bloom-archive__btn").click()
    wait_rpc(page, "bloom_archive", rpc_before)
    wait_stage(page, lambda s: s["phase"] == "seedbag" and s["seedbagVisible"] is True, "入谱后进入种子袋阶段")
    st = stage_snap(page)
    check(
        "点「收进花谱」后：卡片关闭、花谱入账、进入种子袋（名称/文案/余粮保留 +2/无植株 g=0/进度隐藏）",
        st["archiveVisible"] is False and st["bloomHintVisible"] is False
        and st["seedbagVisible"] is True and st["chooserVisible"] is False
        and st["name"] == "种子袋" and st["copy"] == "点开种子袋，看看下一朵是什么花"
        and st["overflowHidden"] is False and st["overflowText"] == "下一株余粮 +2"
        and st["g"] == "0.000" and st["progressHidden"] is True
        and st["entry"]["species"] == "rose" and st["entry"]["stage"] == "seed"
        and st["bookDotVisible"] is False,
        str(st),
    )
    snap = bloom_snapshot(page)
    row = next(b for b in snap["book"] if b["species"] == "rose")
    rose_db = get_book_row("rose")
    check(
        "入谱落库：rose 首次入谱时间/次数 1/状态已盛开；state phase=seedbag / nutrients=0 / overflow=2 / fed=false",
        snap["state"]["phase"] == "seedbag" and snap["state"]["species"] == "rose"
        and snap["state"]["nutrients"] == 0 and snap["state"]["overflow"] == 2 and snap["state"]["fed"] is False
        and row["bloomCount"] == 1 and row["firstBloomAt"] is not None and row["status"] == "bloomed"
        and rose_db["bloom_count"] == 1 and rose_db["first_bloom_at"] is not None and rose_db["last_bloom_at"] is not None
        and snap["lockedCount"] == 4 and snap["newUnlock"] is False,
        f"snap={snap['state']} row={row} db={rose_db}",
    )
    no_plant_feed = rpc_page(page, "bloomFeed", "water")
    no_plant_archive = rpc_page(page, "bloomArchive")
    check(
        "种子袋阶段服务端拒绝浇灌/入谱（no_plant）",
        no_plant_feed["ok"] is False and no_plant_feed["reason"] == "no_plant"
        and no_plant_archive["ok"] is False and no_plant_archive["reason"] == "no_plant",
        f"{no_plant_feed} {no_plant_archive}",
    )
    # 打开花谱：只有已解锁（1 张卡 + 留白卡），无未解锁名、无 x/5
    book1 = open_book(page)
    book_open_count["n"] += 1
    species_cards = [c for c in book1["cards"] if not c["blank"]]
    blank_cards = [c for c in book1["cards"] if c["blank"]]
    locked_names = [SPECIES_META[s][0] for s in SPECIES_ORDER if s != "rose"]
    check(
        "花谱（入谱后）：标题花谱、仅 1 张已解锁卡 + 1 张留白卡，留白卡第 1 句",
        book1["open"] is True and book1["title"] == "花谱"
        and len(species_cards) == 1 and len(blank_cards) == 1
        and blank_cards[0]["blankText"] in ("这里还空着，等一朵花来住。", "土已经松好了，种子还在路上。", "别急，下一朵花也在挑好日子。", "空花盆一只，先晒晒太阳。"),
        str(book1),
    )
    rc = species_cards[0]
    check(
        "已解锁卡片内容：玫瑰 / 花语 · 偏爱 · 爱 / 已盛开 / 首次入谱今日 / 盛开 1 次",
        rc["species"] == "rose" and rc["name"] == "玫瑰" and rc["lang"] == "花语 · 偏爱 · 爱"
        and rc["status"] == "bloomed" and rc["statusText"] == "已盛开"
        and rc["date"] == f"首次入谱 {today}" and rc["count"] == "盛开 1 次" and rc["pick"] == "",
        str(rc),
    )
    check(
        "花谱不露未解锁品种名、无 x/5 或 /5、无选种按钮",
        all(n not in book1["text"] for n in locked_names)
        and "/5" not in book1["text"] and "5 种" not in book1["text"]
        and all(c["pick"] == "" for c in book1["cards"]),
        book1["text"],
    )
    page.wait_for_timeout(150)
    check("花谱打开后无新解锁 → 书本金点保持隐藏（newUnlock=false）", stage_snap(page)["bookDotVisible"] is False and bloom_snapshot(page)["newUnlock"] is False, str(stage_snap(page)))
    close_book(page)

    print("== 7. 种子袋：随机未解锁/不重复/直接落土/继承余粮/金点 ==", flush=True)
    reset_hints(page)
    rpc_before = rpc_count(page, "bloom_open_seedbag")
    page.locator(".bloom-stage__seedbag-btn").click()
    wait_rpc(page, "bloom_open_seedbag", rpc_before)
    wait_stage(page, lambda s: s["phase"] == "planted" and s["seedbagVisible"] is False, "种子袋开出落土")
    snap = bloom_snapshot(page)
    drawn_first = snap["state"]["species"]
    drawn_name = SPECIES_META[drawn_first][0]
    st = stage_snap(page)
    check(
        "种子袋随机抽出未解锁品种并直接落土（非玫瑰、继承余粮 2、overflow 清零、fed=false 待盛开）",
        drawn_first in SPECIES_ORDER[1:] and snap["state"]["phase"] == "planted"
        and snap["state"]["nutrients"] == 2 and snap["state"]["overflow"] == 0 and snap["state"]["fed"] is False
        and snap["lockedCount"] == 3 and len(snap["book"]) == 2,
        str(snap["state"]) + f" drawn={drawn_first}",
    )
    row_x = next(b for b in snap["book"] if b["species"] == drawn_first)
    check(
        "花谱立即出现新解锁卡片（状态待盛开——继承余粮不应显示正在养；尚未入谱；0 次）",
        row_x["status"] == "waiting" and row_x["firstBloomAt"] is None and row_x["bloomCount"] == 0,
        str(row_x),
    )
    check(
        "种子袋开出提示「种子袋里是「X」」",
        wait_hint(page, f"种子袋里是「{drawn_name}」"),
        str(hints(page)),
    )
    en = entry_snap(page)
    check(
        "落土后花房与顶栏切到新品种：名称/植株 aria/顶栏品种与种子形态/g=0.067/余粮提示隐藏/进度 2/30",
        st["name"] == drawn_name and st["copy"] == STAGE_COPY[0]
        and st["plantAria"] == f"一株正在生长的{drawn_name}"
        and st["g"] == "0.067" and st["overflowHidden"] is True
        and st["progressHidden"] is False and st["progressLabel"] == "养分 2 / 30"
        and st["progressNow"] == "2"
        and en["species"] == drawn_first and en["stage"] == "seed"
        and en["forms"] == ["seed"] and en["aria"] == expected_aria(drawn_first, "seed")
        and en["sway"] is False and st["bookDotVisible"] is True,
        f"stage={st} entry={en}",
    )
    check("新解锁后书本金点亮起（newUnlock=true）", bloom_snapshot(page)["newUnlock"] is True and stage_snap(page)["bookDotVisible"] is True)

    book2 = open_book(page)
    book_open_count["n"] += 1
    blank_cards = [c for c in book2["cards"] if c["blank"]]
    species_cards = [c for c in book2["cards"] if not c["blank"]]
    unlocked_now = {"rose", drawn_first}
    remaining_locked_names = [SPECIES_META[s][0] for s in SPECIES_ORDER if s not in unlocked_now]
    check(
        "花谱第二次打开：2 张已解锁卡 + 1 张留白卡；新卡显示待盛开/尚未入谱/盛开 0 次",
        len(species_cards) == 2 and len(blank_cards) == 1 and len(book2["cards"]) == 3
        and any(c["species"] == drawn_first and c["status"] == "waiting" and c["statusText"] == "待盛开"
                and c["date"] == "尚未入谱" and c["count"] == "盛开 0 次" for c in species_cards)
        and all(n not in book2["text"] for n in remaining_locked_names)
        and "/5" not in book2["text"] and all(c["pick"] == "" for c in book2["cards"]),
        str(book2),
    )
    check(
        "留白卡文案按打开次数轮换（第 1 次与第 2 次不同，四句之一）",
        len(blank_cards) == 1 and blank_cards[0]["blankText"] != book1["cards"][-1]["blankText"],
        f"1={book1['cards'][-1]['blankText']} 2={blank_cards[0]['blankText'] if blank_cards else ''}",
    )
    page.wait_for_timeout(150)
    check(
        "打开花谱后金点熄灭（newUnlock=false、book_seen_at 已更新）",
        wait_stage(page, lambda s: s["bookDotVisible"] is False, "金点熄灭") and bloom_snapshot(page)["newUnlock"] is False,
        str(stage_snap(page)),
    )
    close_book(page)
    dup_bag = rpc_page(page, "bloomOpenSeedbag")
    check(
        "非种子袋阶段重复调用开袋被拒（no_seedbag，状态不变）",
        dup_bag["ok"] is False and dup_bag["reason"] == "no_seedbag"
        and dup_bag["state"]["species"] == drawn_first and len(dup_bag["book"]) == 2,
        str(dup_bag),
    )
    # 浇灌一次：待盛开 → 正在养
    patch_wallet(water=1)
    refresh_bloom(page)
    rpc_before = rpc_count(page, "bloom_feed")
    page.locator('.bloom-stage__resbtn[data-res="water"]').click()
    wait_rpc(page, "bloom_feed", rpc_before)
    check(
        "继承余粮的新株浇灌后状态从待盛开→正在养（fed=true，养分 2→3）",
        wait_state(
            page,
            lambda s: s["state"]["nutrients"] == 3 and next(b for b in s["book"] if b["species"] == drawn_first)["status"] == "growing",
            "新株进入正在养",
        ),
        str(bloom_snapshot(page)),
    )

    print("== 8. 解锁全部 5 种 → choosing 引导自选 → 盛开次数累计 ==", flush=True)
    unlocked = {"rose", drawn_first}
    drawn_all = [drawn_first]
    for i in range(3):
        patch_state(nutrients=30, overflow=0)
        refresh_bloom(page)
        cur_species = bloom_snapshot(page)["state"]["species"]
        res = rpc_page(page, "bloomArchive")
        check(
            f"第 {i+1} 轮真实入谱成功（{SPECIES_META[cur_species][0]}，次数 1，进入种子袋）",
            res["ok"] is True and res["archived"] == cur_species and res["bloomCount"] == 1
            and res["state"]["phase"] == "seedbag",
            str(res.get("state")) + " " + str(res.get("reason")),
        )
        refresh_bloom(page)
        res2 = rpc_page(page, "bloomOpenSeedbag")
        drawn = res2.get("drawn")
        check(
            f"第 {i+1} 轮种子袋抽出未解锁且不重复的新品种并落土",
            res2["ok"] is True and drawn in SPECIES_ORDER and drawn not in unlocked
            and res2["state"]["phase"] == "planted" and res2["state"]["species"] == drawn
            and res2["state"]["nutrients"] == 0 and res2["state"]["overflow"] == 0
            and res2["state"]["fed"] is False,
            str(res2.get("drawn")) + " " + str(res2.get("state")),
        )
        unlocked.add(drawn)
        drawn_all.append(drawn)
        refresh_bloom(page)
    check(
        "种子袋连续抽满 4 个品种：无重复、恰好覆盖除玫瑰外全部品种",
        len(set(drawn_all)) == 4 and set(drawn_all) == set(SPECIES_ORDER) - {"rose"},
        str(drawn_all),
    )
    # 再入谱当前 W：全部解锁 → phase=choosing
    patch_state(nutrients=30, overflow=0)
    refresh_bloom(page)
    last_species = bloom_snapshot(page)["state"]["species"]
    res = rpc_page(page, "bloomArchive")
    refresh_bloom(page)
    wait_stage(page, lambda s: s["phase"] == "choosing" and s["chooserVisible"] is True, "进入选种阶段")
    snap = bloom_snapshot(page)
    check(
        "全部解锁后再入谱：phase=choosing、lockedCount=0、5 张花谱卡均盛开过至少 1 次、无种子袋",
        res["ok"] is True and res["archived"] == last_species and res["state"]["phase"] == "choosing"
        and snap["state"]["phase"] == "choosing" and snap["lockedCount"] == 0
        and len(snap["book"]) == 5 and all(b["bloomCount"] >= 1 and b["firstBloomAt"] for b in snap["book"])
        and all(b["status"] == "bloomed" for b in snap["book"]),
        str(snap["state"]) + " locked=" + str(snap["lockedCount"]),
    )
    st = stage_snap(page)
    check(
        "choosing 引导界面：名称「下一株」/文案去花谱挑/按钮「去花谱挑一株」/无植株 g=0/进度隐藏/顶栏显示最后品种种子形态",
        st["chooserVisible"] is True and st["seedbagVisible"] is False
        and "花开好了，去花谱挑一株，种下下一朵吧" in st["chooserText"]
        and st["chooserBtnText"] == "去花谱挑一株"
        and st["name"] == "下一株" and st["copy"] == "去花谱挑一株，种下下一朵花"
        and st["g"] == "0.000" and st["progressHidden"] is True
        and st["entry"]["species"] == last_species and st["entry"]["stage"] == "seed"
        and st["bookDotVisible"] is True,
        str(st),
    )
    # 从 choosing 打开花谱（经「去花谱挑一株」按钮）：5 张卡都带种这株
    book3 = open_book(page, trigger_selector=".bloom-stage__chooser-btn")
    book_open_count["n"] += 1
    blanks = [c for c in book3["cards"] if c["blank"]]
    cards = [c for c in book3["cards"] if not c["blank"]]
    check(
        "choosing 花谱：5 张已解锁卡 + 1 张留白卡，每张卡带「种这株」按钮",
        book3["open"] is True and len(book3["cards"]) == 6 and len(blanks) == 1
        and len(cards) == 5 and all(c["pick"] == "种这株" for c in cards)
        and set(c["species"] for c in cards) == set(SPECIES_ORDER),
        str(book3),
    )
    check(
        "choosing 花谱卡片：全部已盛开、首次入谱日期、盛开 1 次",
        all(c["status"] == "bloomed" and c["statusText"] == "已盛开" and c["count"] == "盛开 1 次"
            and c["date"].startswith("首次入谱 ") for c in cards),
        str(cards[:2]),
    )
    page.wait_for_timeout(150)
    check("打开花谱后金点熄灭（newUnlock=false）", wait_stage(page, lambda s: s["bookDotVisible"] is False, "金点熄灭") and bloom_snapshot(page)["newUnlock"] is False, str(stage_snap(page)))
    # 从花谱选择郁金香种下（UI 路径）
    tulip_before = get_book_row("tulip")
    reset_hints(page)
    rpc_before = rpc_count(page, "bloom_choose_species")
    page.locator('.bloom-book__pick[data-pick="tulip"]').click()
    wait_rpc(page, "bloom_choose_species", rpc_before)
    wait_stage(page, lambda s: s["phase"] == "planted" and s["name"] == "郁金香" and s["bookOpen"] is False, "自选种下郁金香")
    snap = bloom_snapshot(page)
    en = entry_snap(page)
    check(
        "自选种下后：state planted/郁金香/养分 0/余粮 0/fed=false；花房与顶栏同步；进度 0/30；提示「种下了「郁金香」」",
        snap["state"] == {"phase": "planted", "species": "tulip", "nutrients": 0, "overflow": 0, "fed": False}
        and stage_snap(page)["plantAria"] == "一株正在生长的郁金香"
        and stage_snap(page)["copy"] == STAGE_COPY[0] and stage_snap(page)["g"] == "0.000"
        and stage_snap(page)["progressHidden"] is False and stage_snap(page)["progressLabel"] == "养分 0 / 30"
        and en["species"] == "tulip" and en["stage"] == "seed" and en["aria"] == expected_aria("tulip", "seed")
        and wait_hint(page, "种下了「郁金香」"),
        f"snap={snap['state']} entry={en} hints={hints(page)}",
    )
    # 再次盛开：次数累计为 2，首次入谱时间不变
    patch_state(nutrients=30, overflow=0)
    refresh_bloom(page)
    res = rpc_page(page, "bloomArchive")
    refresh_bloom(page)
    tulip_after = get_book_row("tulip")
    snap = bloom_snapshot(page)
    tulip_book = next(b for b in snap["book"] if b["species"] == "tulip")
    check(
        "再次盛开次数累计：郁金香 bloom_count 1→2，first_bloom_at 不变，phase 回 choosing",
        res["ok"] is True and res["archived"] == "tulip" and res["bloomCount"] == 2
        and tulip_after["bloom_count"] == 2
        and tulip_after["first_bloom_at"] == tulip_before["first_bloom_at"]
        and tulip_after["last_bloom_at"] is not None
        and tulip_book["bloomCount"] == 2 and tulip_book["status"] == "bloomed"
        and res["state"]["phase"] == "choosing",
        f"before={tulip_before} after={tulip_after} res={res.get('bloomCount')}",
    )
    # 选种校验：未解锁品种/非 choosing 阶段被拒
    bad_choose = rpc_page(page, "bloomChooseSpecies", "not-a-species")
    check(
        "choosing 阶段选不存在的品种被拒（locked）",
        bad_choose["ok"] is False and bad_choose["reason"] == "locked"
        and bad_choose["state"]["phase"] == "choosing",
        str(bad_choose),
    )
    rose_choose = rpc_page(page, "bloomChooseSpecies", "rose")
    refresh_bloom(page)
    wait_stage(page, lambda s: s["phase"] == "planted" and s["name"] == "玫瑰", "RPC 自选玫瑰落土")
    wrong_phase = rpc_page(page, "bloomChooseSpecies", "rose")
    check(
        "非 choosing 阶段调用选种被拒（not_choosing，不改变当前植株）",
        rose_choose["ok"] is True and rose_choose["state"]["species"] == "rose"
        and wrong_phase["ok"] is False and wrong_phase["reason"] == "not_choosing"
        and wrong_phase["state"]["species"] == "rose",
        str(wrong_phase),
    )
    # 留白卡四句轮换（同一花房实例内：打开 #4 → 第 4 句；再打开 #5 → 回到第 1 句）
    book4 = open_book(page)
    book_open_count["n"] += 1
    line4 = [c for c in book4["cards"] if c["blank"]][0]["blankText"]
    close_book(page)
    book5 = open_book(page)
    book_open_count["n"] += 1
    line5 = [c for c in book5["cards"] if c["blank"]][0]["blankText"]
    close_book(page)
    lines_seen = [
        [c for c in book1["cards"] if c["blank"]][0]["blankText"],
        [c for c in book2["cards"] if c["blank"]][0]["blankText"],
        [c for c in book3["cards"] if c["blank"]][0]["blankText"],
        line4,
        line5,
    ]
    check(
        "留白卡四句文案按打开次数轮换且第 5 次回到第 1 句（4 句互不相同）",
        len(set(lines_seen[:4])) == 4 and line5 == lines_seen[0],
        str(lines_seen),
    )
    close_stage(page)

    print("== 9. 5 种 SPECIES 注册表 × 4 形态（46×46）与各花房视觉不溢出 ==", flush=True)
    api = page.evaluate("""async () => {
      const m = await import('/js/bloom.js');
      const out = {
        T: { ...m.ENTRY_STAGE_THRESHOLDS },
        seq: [0, 5 / 30 - 0.0001, 5 / 30, 16 / 30 - 0.0001, 16 / 30, 27 / 30 - 0.0001, 27 / 30, 1]
          .map((g) => m.entryStageOfG(g)),
        blankLines: m.BLANK_CARD_LINES.slice(),
        species: {},
        renders: [],
      };
      for (const [id, sp] of Object.entries(m.SPECIES)) {
        const stages = {};
        for (const [k, v] of Object.entries(sp.stages)) {
          stages[k] = {
            label: v.label,
            sway: v.sway,
            viewBox: (v.svg.match(/viewBox="([^"]+)"/) || [])[1] || '',
            form: (v.svg.match(/data-form="([^"]+)"/) || [])[1] || '',
            startsSvg: v.svg.indexOf('<svg') === 0,
            len: v.svg.length,
          };
        }
        out.species[id] = { name: sp.name, language: sp.language, accent: sp.accent, entryLabel: sp.entryLabel, stages };
      }
      for (const id of Object.keys(m.SPECIES)) {
        for (const key of ['seed', 'sprout', 'bud', 'bloom']) {
          const r = m.renderBloomEntry(id, key);
          const btn = document.getElementById('bloomEntry');
          const art = document.getElementById('bloomEntryArt');
          const svgs = art.querySelectorAll('svg');
          const svg = svgs[svgs.length - 1];
          const ar = art.getBoundingClientRect();
          out.renders.push({
            id, key,
            retOk: !!r && r.species === id && r.stage === key,
            species: btn.dataset.bloomSpecies || '',
            stage: btn.dataset.bloomStage || '',
            aria: btn.getAttribute('aria-label') || '',
            viewBox: svg ? svg.getAttribute('viewBox') || '' : '',
            form: svg ? svg.getAttribute('data-form') || '' : '',
            layers: art.querySelectorAll('.bloom-entry__layer').length,
            sway: !!art.querySelector('.bloom-entry__sway'),
            artW: ar.width, artH: ar.height,
          });
        }
      }
      return out;
    }""")
    check(
        "四形态阈值集中为常量 5/30、16/30、27/30（与画面/文案节点一致），边界落点正确",
        api["T"] == {"sprout": 5 / 30, "bud": 16 / 30, "bloom": 27 / 30}
        and api["seq"] == ["seed", "seed", "sprout", "sprout", "bud", "bud", "bloom", "bloom"],
        str(api["T"]) + " " + str(api["seq"]),
    )
    check(
        "留白卡四句导出为 4 条互不相同文案",
        len(api["blankLines"]) == 4 and len(set(api["blankLines"])) == 4 and all(s.strip() for s in api["blankLines"]),
        str(api["blankLines"]),
    )
    check(
        "SPECIES 注册表含 5 种花且名称/花语正确（玫瑰/郁金香/百合/向日葵/桔梗）",
        list(api["species"].keys()) == SPECIES_ORDER
        and all(api["species"][k]["name"] == v[0] and api["species"][k]["language"] == v[1] for k, v in SPECIES_META.items())
        and all(api["species"][k]["entryLabel"] == "你们的花" for k in SPECIES_ORDER),
        str({k: (v["name"], v["language"]) for k, v in api["species"].items()}),
    )
    stage_problems = []
    for sid in SPECIES_ORDER:
        stages = api["species"][sid]["stages"]
        if list(stages.keys()) != STAGE_KEYS:
            stage_problems.append(f"{sid} keys={list(stages.keys())}")
        for k in STAGE_KEYS:
            st = stages.get(k) or {}
            if not (st.get("startsSvg") and st.get("viewBox") == "0 0 46 46" and st.get("form") == k
                    and st.get("label") == STAGE_LABELS[k] and st.get("sway") == STAGE_SWAY[k]
                    and st.get("len", 0) > 120):
                stage_problems.append(f"{sid}.{k} {st}")
    check("每种花 4 形态齐全：viewBox=0 0 46 46、data-form 对应、label 正确、sway 仅苞/花", not stage_problems, "; ".join(stage_problems[:3]))
    render_problems = []
    for r in api["renders"]:
        if not (r["retOk"] and r["species"] == r["id"] and r["stage"] == r["key"]
                and r["aria"] == expected_aria(r["id"], r["key"])
                and r["viewBox"] == "0 0 46 46" and r["form"] == r["key"]
                and r["layers"] == 0 and r["sway"] == STAGE_SWAY[r["key"]]
                and abs(r["artW"] - 30) <= 0.5 and abs(r["artH"] - 30) <= 0.5):
            render_problems.append(str(r))
    check("5 种 × 4 形态顶栏渲染：aria/形态/sway/30×30 画布（46×46 viewBox）全部正确", len(api["renders"]) == 20 and not render_problems, "; ".join(render_problems[:2]))
    refresh_bloom(page)
    check("注册表渲染后恢复真实状态（玫瑰种子形态）", wait_entry(page, lambda e: e["species"] == "rose" and e["stage"] == "seed", "恢复入口"))

    # 5 种花 × 2 个生长点（16 / 30 养分）打开花房：植株不越出舞台、无横向溢出、信息区在视口内
    stage_problems = []
    for sid in SPECIES_ORDER:
        name = SPECIES_META[sid][0]
        before_count = len(stage_problems)
        for nutrients in (16, 30):
            set_planted(sid, nutrients, 0, True)
            refresh_bloom(page)
            wait_entry(page, lambda e, s=sid: e["species"] == s, f"入口切到 {name}")
            open_stage(page)
            wait_stage(page, lambda s, n=nutrients: s["g"] == f"{min(1.0, n / 30):.3f}" and s["plantAria"] == f"一株正在生长的{name}", f"{name} g={nutrients}")
            m = page.evaluate(STAGE_METRICS_JS)
            max_ov = max(m["overflow"].values()) if m else 999
            ok = (
                m is not None and max_ov <= 1 and m["hScroll"] <= 0
                and m["infoWithin"] and m["resWithin"]
                and (nutrients != 30 or stage_snap(page)["bloomHintVisible"] is True)
            )
            if not ok:
                stage_problems.append(f"{sid}@{nutrients} metrics={m}")
            close_stage(page)
        check(
            f"{name} 花房视觉：2 个生长点均不溢出舞台、无横向滚动、信息区与资源栏在视口内",
            len(stage_problems) == before_count,
            "; ".join(stage_problems[before_count:]),
        )
    set_planted("rose", 0, 0, False)
    refresh_bloom(page)

    print("== 10. 新 context 重登一致性（每日登录不重复入账）==", flush=True)
    set_planted("rose", 15, 0, False, water=5, fertilizer=5)
    now_iso = time.strftime("%Y-%m-%dT%H:%M:%S.000Z", time.gmtime())
    patch_wallet(book_seen_at=now_iso)
    ledger_login_before = len(get_ledger("login"))
    ctx_fx, page_fx = new_test_context(browser)
    check("新 context 登录成功", login(page_fx, BASE, TEST_USER, TEST_PASSWORD), page_fx.url)
    wait_rpc(page_fx, "bloom_daily_login", 0)
    page_fx.wait_for_timeout(200)
    check(
        "同账号同日重登不重复入账（无「今日登录 · 水滴 +1」提示，水仍 5，login 账本仍 1 条）",
        "今日登录 · 水滴 +1" not in hints(page_fx)
        and get_wallet()["water"] == 5
        and len(get_ledger("login")) == ledger_login_before == 1,
        f"hints={hints(page_fx)} wallet={get_wallet()} ledger={len(get_ledger('login'))}",
    )
    wait_entry(page_fx, lambda e: e["species"] == "rose" and e["stage"] == "sprout", "新 context 入口按真实 g 显示幼苗")
    snap_fx = bloom_snapshot(page_fx)
    book_counts = {b["species"]: b["bloomCount"] for b in snap_fx["book"]}
    check(
        "新 context 快照与库一致：钱包 5/5、玫瑰 15 养分、5 张花谱卡（玫瑰1/郁金香2/其余1）、lockedCount=0、无新解锁",
        snap_fx["wallet"] == {"water": 5, "fertilizer": 5}
        and snap_fx["state"] == {"phase": "planted", "species": "rose", "nutrients": 15, "overflow": 0, "fed": False}
        and len(snap_fx["book"]) == 5 and snap_fx["lockedCount"] == 0 and snap_fx["newUnlock"] is False
        and book_counts == {"rose": 1, "tulip": 2, "lily": 1, "sunflower": 1, "bellflower": 1},
        str(snap_fx),
    )
    db_wallet = get_wallet()
    db_state = get_state_row()
    check(
        "库内行与快照一致（bloom_wallet water=5/fertilizer=5，bloom_state rose/15/0/false）",
        db_wallet["water"] == 5 and db_wallet["fertilizer"] == 5
        and db_state["phase"] == "planted" and db_state["species"] == "rose"
        and db_state["nutrients"] == 15 and db_state["overflow"] == 0 and db_state["fed"] is False,
        f"wallet={db_wallet} state={db_state}",
    )

    print("== 11. FX 开启路径：风动 / g 平滑 / 特效 / 叠化 / 入谱飞行 / 落土特效 ==", flush=True)
    page_fx.evaluate("""() => {
      localStorage.removeItem('__e2e_fx_off');
      document.documentElement.classList.remove('e2e-stable');
    }""")
    fx_restore = page_fx.evaluate("""() => ({
      stable: document.documentElement.classList.contains('e2e-stable'),
      fxOff: localStorage.getItem('__e2e_fx_off'),
      reduced: matchMedia('(prefers-reduced-motion: reduce)').matches,
    })""")
    check(
        "FX 测试前置：已移除 __e2e_fx_off 与 e2e-stable，且非 reduced-motion",
        fx_restore["stable"] is False and fx_restore["fxOff"] is None and fx_restore["reduced"] is False,
        str(fx_restore),
    )
    install_entry_observer(page_fx)
    open_stage(page_fx)
    wait_stage(page_fx, lambda s: s["g"] == "0.500", "FX 花房打开 g=0.500")
    page_fx.wait_for_timeout(200)
    wind1 = page_fx.evaluate("() => document.querySelector('#bl-flower').getAttribute('transform')")
    page_fx.wait_for_timeout(350)
    wind2 = page_fx.evaluate("() => document.querySelector('#bl-flower').getAttribute('transform')")
    check("FX 开启：花房 rAF 风动在跑（两次采样花头 transform 不同）", wind1 != wind2, f"{wind1} vs {wind2}")
    install_g_observer(page_fx)
    install_fx_observer(page_fx)
    rpc_before = rpc_count(page_fx, "bloom_feed")
    page_fx.locator('.bloom-stage__resbtn[data-res="water"]').click()
    wait_rpc(page_fx, "bloom_feed", rpc_before)
    wait_state(page_fx, lambda s: s["state"]["nutrients"] == 16 and s["wallet"]["water"] == 4, "FX 水滴后 16 养分")
    wait_entry(page_fx, lambda e: e["stage"] == "bud", "FX 跨阈值顶部切花苞")
    wait_stage(page_fx, lambda s: s["g"] == "0.533", "FX g 平滑到 0.533", timeout_ms=5000)
    fx_seen = wait_until(
        page_fx,
        lambda: "bloom-fx--drop" in fx_log(page_fx) and "bloom-fx--ripple" in fx_log(page_fx),
        timeout_ms=2000, desc="水滴特效元素出现",
    )
    check("FX 开启：水滴浇灌生成 drop/ripple 特效元素，跨阶段额外叠花头 glow 柔光", fx_seen and "bloom-fx--glow" in fx_log(page_fx), str(fx_log(page_fx)[:12]))
    gl = g_log(page_fx)
    check(
        "FX 开启：g 弹簧平滑过渡（MutationObserver 记录到多个中间值，最终落到 0.533）",
        len(gl) >= 3 and gl[-1] == "0.533",
        str(gl[:12]) + " ... len=" + str(len(gl)),
    )
    layer_seen = wait_until(page_fx, lambda: page_fx.evaluate("() => window.__entryLayerMax || 0") >= 2, timeout_ms=1500, desc="顶栏叠化两层出现")
    check("FX 开启：跨阈值顶栏形态切换走两层叠化 + 回弹", layer_seen, str(page_fx.evaluate("() => window.__entryLayerMax")))
    page_fx.wait_for_timeout(400)
    en = entry_snap(page_fx)
    sway_anim = page_fx.evaluate("() => { const el = document.querySelector('#bloomEntryArt .bloom-entry__sway'); return el ? getComputedStyle(el).animationName : 'missing'; }")
    check(
        "FX 叠化结束旧层清理（1 个 svg）、顶栏花苞挂 sway 且动画 bloom-sway 生效",
        en["stage"] == "bud" and en["forms"] == ["bud"] and en["layers"] == 1
        and en["aria"] == expected_aria("rose", "bud") and en["sway"] is True
        and sway_anim == "bloom-sway",
        f"entry={en} swayAnim={sway_anim}",
    )
    # 化肥特效（grain + spark）；同一阶段（16→19）不跨阶段 ⇒ 不额外出 glow
    page_fx.evaluate("() => { window.__fxLog = []; }")
    rpc_before = rpc_count(page_fx, "bloom_feed")
    page_fx.locator('.bloom-stage__resbtn[data-res="fertilizer"]').click()
    wait_rpc(page_fx, "bloom_feed", rpc_before)
    wait_state(page_fx, lambda s: s["state"]["nutrients"] == 19 and s["wallet"]["fertilizer"] == 4, "FX 化肥后 19 养分")
    fert_fx = wait_until(
        page_fx,
        lambda: "bloom-fx--grain" in fx_log(page_fx) and "bloom-fx--spark" in fx_log(page_fx),
        timeout_ms=2000, desc="化肥特效元素出现",
    )
    check(
        "FX 开启：化肥浇灌生成 grain/spark 特效元素（同阶段无 glow），最终 g 平滑到 0.633",
        fert_fx and "bloom-fx--glow" not in fx_log(page_fx)
        and wait_stage(page_fx, lambda s: s["g"] == "0.633", "FX g=0.633", timeout_ms=5000),
        str(fx_log(page_fx)[:12]),
    )
    # 入谱卡片：glow 特效 + 飞行入书（真实状态 phase planted rose 30 → choosing）
    page_fx.evaluate("() => { window.__fxLog = []; }")
    patch_state(phase="planted", species="rose", nutrients=30, overflow=0, fed=True)
    refresh_bloom(page_fx)
    wait_stage(page_fx, lambda s: s["g"] == "1.000" and s["bloomHintVisible"] is True, "FX 平滑到满 30 盛放", timeout_ms=5000)
    bh_anim = page_fx.evaluate("() => { const el = document.querySelector('.bloom-stage__bloomhint'); return el ? getComputedStyle(el).animationName : 'missing'; }")
    check("FX 开启：盛放提示呼吸动画 bloom-bloomhint-pulse 生效", bh_anim == "bloom-bloomhint-pulse", str(bh_anim))
    page_fx.locator(".bloom-stage__svg").click()
    wait_stage(page_fx, lambda s: s["archiveVisible"] is True, "FX 入谱卡片出现")
    glow_seen = wait_until(page_fx, lambda: "bloom-fx--glow" in fx_log(page_fx), timeout_ms=1500, desc="入谱 glow 特效出现")
    st_fx = stage_snap(page_fx)
    check(
        "FX 开启：点花出卡（玫瑰 · 第 2 次入谱）+ glow 特效",
        glow_seen and st_fx["archiveTitle"] == "玫瑰 · 第 2 次入谱" and st_fx["archiveLang"] == "花语 · 偏爱 · 爱",
        f"glow={glow_seen} card={st_fx['archiveTitle']} fx={fx_log(page_fx)}",
    )
    page_fx.evaluate("""() => {
      const arch = document.querySelector('[data-role="archive"]');
      window.__archiveFlySeen = false;
      window.__archiveFlyVisible = false;
      if (window.__archObs) window.__archObs.disconnect();
      window.__archObs = new MutationObserver(() => {
        if (arch.classList.contains('bloom-stage__archive--fly')) {
          window.__archiveFlySeen = true;
          window.__archiveFlyVisible = !arch.hidden && getComputedStyle(arch).display !== 'none';
        }
      });
      window.__archObs.observe(arch, { attributes: true, attributeFilter: ['class', 'hidden'] });
    }""")
    rpc_before = rpc_count(page_fx, "bloom_archive")
    page_fx.locator(".bloom-archive__btn").click()
    wait_rpc(page_fx, "bloom_archive", rpc_before)
    fly_seen = wait_until(page_fx, lambda: page_fx.evaluate("() => !!window.__archiveFlySeen"), timeout_ms=2000, desc="入谱卡片飞行 class 出现")
    fly_visible = page_fx.evaluate("() => !!window.__archiveFlyVisible")
    wait_stage(page_fx, lambda s: s["phase"] == "choosing" and s["chooserVisible"] is True and s["archiveVisible"] is False, "飞行结束进入选种", timeout_ms=5000)
    check(
        "FX 开启：点「收进花谱」卡片可见地飞行（--fly 且未被提前隐藏）→ 落下后消失、选种引导出现、玫瑰次数累计为 2",
        fly_seen and fly_visible and bloom_snapshot(page_fx)["state"]["phase"] == "choosing"
        and next(b for b in bloom_snapshot(page_fx)["book"] if b["species"] == "rose")["bloomCount"] == 2
        and get_book_row("rose")["bloom_count"] == 2,
        f"seen={fly_seen} visible={fly_visible} stage={stage_snap(page_fx)}",
    )
    # choosing 经花谱自选：seedfall 特效（新花房实例首次打开花谱 → 留白卡第 1 句）
    reset_hints(page_fx)
    page_fx.evaluate("() => { window.__fxLog = []; }")
    rpc_mark = rpc_count(page_fx, "bloom_mark_book_seen")
    page_fx.locator(".bloom-stage__chooser-btn").click()
    wait_until(page_fx, lambda: (book_snap(page_fx) or {}).get("open") is True, timeout_ms=5000, desc="FX 花谱打开")
    wait_rpc(page_fx, "bloom_mark_book_seen", rpc_mark)
    book_fx = book_snap(page_fx)
    blanks_fx = [c for c in book_fx["cards"] if c["blank"]]
    check(
        "FX 新花房实例首次打开花谱：留白卡从第 1 句开始",
        len(blanks_fx) == 1 and blanks_fx[0]["blankText"] == api["blankLines"][0],
        str(blanks_fx),
    )
    rpc_before = rpc_count(page_fx, "bloom_choose_species")
    page_fx.locator('.bloom-book__pick[data-pick="tulip"]').click()
    wait_rpc(page_fx, "bloom_choose_species", rpc_before)
    wait_stage(page_fx, lambda s: s["phase"] == "planted" and s["name"] == "郁金香" and s["bookOpen"] is False, "FX 自选郁金香落土")
    seedfall_seen = wait_until(page_fx, lambda: "bloom-fx--seedfall" in fx_log(page_fx), timeout_ms=2000, desc="落土种子特效出现")
    check(
        "FX 开启：花谱自选种下落土生成 seedfall 特效并提示「种下了「郁金香」」",
        seedfall_seen and bloom_snapshot(page_fx)["state"]["species"] == "tulip"
        and bloom_snapshot(page_fx)["state"]["nutrients"] == 0
        and wait_hint(page_fx, "种下了「郁金香」"),
        f"fx={fx_log(page_fx)[:8]} hints={hints(page_fx)}",
    )
    ctx_fx.close()

    print("== 12. prefers-reduced-motion：即使移除了 fx 关与 e2e-stable 也完全静止 ==", flush=True)
    set_planted("rose", 4, 0, False, water=1, fertilizer=0)
    ctx_rm, page_rm = new_test_context(browser, reduced_motion="reduce")
    check("reduced-motion context 登录成功", login(page_rm, BASE, TEST_USER, TEST_PASSWORD), page_rm.url)
    wait_rpc(page_rm, "bloom_daily_login", 0)
    page_rm.wait_for_timeout(200)
    rm_env = page_rm.evaluate("""() => {
      localStorage.removeItem('__e2e_fx_off');
      document.documentElement.classList.remove('e2e-stable');
      return {
        reduced: matchMedia('(prefers-reduced-motion: reduce)').matches,
        stable: document.documentElement.classList.contains('e2e-stable'),
        fxOff: localStorage.getItem('__e2e_fx_off'),
      };
    }""")
    check("reduced-motion 生效且 fx 关/e2e-stable 已移除", rm_env["reduced"] is True and rm_env["stable"] is False and rm_env["fxOff"] is None, str(rm_env))
    check("同账号同日第三次登录仍不重复入账（水仍 1）", get_wallet()["water"] == 1 and "今日登录 · 水滴 +1" not in hints(page_rm), str(hints(page_rm)))
    open_stage(page_rm)
    wait_stage(page_rm, lambda s: s["g"] == "0.133", "reduced 花房打开 g=0.133")
    install_g_observer(page_rm)
    install_fx_observer(page_rm)
    rpc_before = rpc_count(page_rm, "bloom_feed")
    page_rm.locator('.bloom-stage__resbtn[data-res="water"]').click()
    wait_rpc(page_rm, "bloom_feed", rpc_before)
    wait_state(page_rm, lambda s: s["state"]["nutrients"] == 5, "reduced 水滴后 5 养分")
    wait_stage(page_rm, lambda s: s["g"] == "0.167", "reduced g=0.167")
    wait_entry(page_rm, lambda e: e["stage"] == "sprout", "reduced 顶栏切苗")
    page_rm.wait_for_timeout(250)
    gl_rm = g_log(page_rm)
    fx_rm = fx_log(page_rm)
    en_rm = entry_snap(page_rm)
    rm_anim = page_rm.evaluate("""() => {
      const g = (sel) => { const el = document.querySelector(sel); return el ? getComputedStyle(el).animationName : 'missing'; };
      return {
        bloomhint: g('.bloom-stage__bloomhint'),
        seedbagSvg: g('.bloom-stage__seedbag-btn svg'),
        entry: g('.bloom-entry'),
        entryChild: g('#bloomEntryArt svg'),
      };
    }""")
    check(
        "reduced-motion：g 瞬时到位（仅 [0.167]）、无特效元素、顶栏无叠化层（单层替换）",
        gl_rm == ["0.167"] and fx_rm == [] and en_rm["layers"] == 0 and en_rm["forms"] == ["sprout"] and en_rm["stage"] == "sprout",
        f"gLog={gl_rm} fx={fx_rm} entry={en_rm}",
    )
    check(
        "reduced-motion：花房/顶栏 CSS 动画全部 none",
        all(v in ("none",) for v in rm_anim.values()),
        str(rm_anim),
    )
    t1 = page_rm.evaluate("() => document.querySelector('#bl-flower').getAttribute('transform')")
    page_rm.wait_for_timeout(350)
    t2 = page_rm.evaluate("() => document.querySelector('#bl-flower').getAttribute('transform')")
    check("reduced-motion：花头无 rAF 风动（两次采样 transform 相同）", t1 == t2, f"{t1} vs {t2}")
    ctx_rm.close()

    print("== 13. 测试包真实通道：保留 html.e2e-stable 仅开 FX（花房动效生效、顶栏仍静止）==", flush=True)
    set_planted("rose", 15, 0, False, water=3, fertilizer=2)
    ctx_te, page_te = new_test_context(browser)
    check("测试包真实通道 context 登录成功", login(page_te, BASE, TEST_USER, TEST_PASSWORD), page_te.url)
    wait_rpc(page_te, "bloom_daily_login", 0)
    te_env = page_te.evaluate("""() => {
      localStorage.removeItem('__e2e_fx_off');
      return {
        stable: document.documentElement.classList.contains('e2e-stable'),
        fxOff: localStorage.getItem('__e2e_fx_off'),
        reduced: matchMedia('(prefers-reduced-motion: reduce)').matches,
      };
    }""")
    check(
        "测试包真实前置：html.e2e-stable 仍在（测试包固有），__e2e_fx_off 已移除，非 reduced-motion",
        te_env["stable"] is True and te_env["fxOff"] is None and te_env["reduced"] is False,
        str(te_env),
    )
    install_entry_observer(page_te)
    open_stage(page_te)
    install_fx_observer(page_te)
    wait_stage(page_te, lambda s: s["g"] == "0.500", "测试包真实通道花房打开 g=0.500")
    te_st = stage_snap(page_te)
    page_te.wait_for_timeout(200)
    tw1 = page_te.evaluate("() => document.querySelector('#bl-flower').getAttribute('transform')")
    page_te.wait_for_timeout(350)
    tw2 = page_te.evaluate("() => document.querySelector('#bl-flower').getAttribute('transform')")
    check(
        "测试包真实通道：e2e-stable 下花房仍挂 bloom-stage--motion、rAF 风动在跑（不再被 e2e-stable 关掉）",
        te_st["motion"] is True and tw1 != tw2,
        f"motion={te_st['motion']} {tw1} vs {tw2}",
    )
    te_css = page_te.evaluate("""() => {
      const cs = (sel) => {
        const el = document.querySelector(sel);
        if (!el) return { missing: true };
        const s = getComputedStyle(el);
        return {
          anim: s.animationName,
          dur: s.animationDuration,
          transProp: s.transitionProperty,
          transDur: s.transitionDuration,
        };
      };
      return {
        stage: cs('.bloom-stage'),
        copy: cs('.bloom-stage__copy span'),
        progressFill: cs('.bloom-stage__progress-fill'),
        bloomhint: cs('.bloom-stage__bloomhint'),
        entry: cs('#bloomEntry'),
        entryArt: cs('#bloomEntryArt'),
        switcher: cs('.bloom-stage__testreset'),
      };
    }""")
    check(
        "测试包真实通道：白名单过渡已放行（stage opacity 0.22s / copy opacity 0.4s / 进度条 width 0.32s）",
        te_css["stage"]["transProp"] == "opacity" and te_css["stage"]["transDur"] == "0.22s"
        and te_css["copy"]["transProp"] == "opacity" and te_css["copy"]["transDur"] == "0.4s"
        and te_css["progressFill"]["transProp"] == "width" and te_css["progressFill"]["transDur"] == "0.32s",
        str({k: te_css[k] for k in ("stage", "copy", "progressFill")}),
    )
    check(
        "测试包真实通道：顶栏常驻动画与 bloomhint 呼吸仍静止（Appium idle 前提不变）",
        te_css["entry"]["anim"] == "none" and te_css["entryArt"]["anim"] == "none"
        and te_css["bloomhint"]["anim"] == "none",
        str({k: te_css[k] for k in ("entry", "entryArt", "bloomhint")}),
    )
    # 浇 1 滴（15→16，跨文案阶段 2→3 + 顶栏幼苗→花苞）
    install_g_observer(page_te)
    rpc_before = rpc_count(page_te, "bloom_feed")
    page_te.locator('.bloom-stage__resbtn[data-res="water"]').click()
    wait_rpc(page_te, "bloom_feed", rpc_before)
    live_fx = wait_until(
        page_te,
        lambda: page_te.evaluate("() => !!document.querySelector('.bloom-fx--drop')"),
        timeout_ms=2000, desc="测试包真实通道水滴特效出现",
    )
    fx_css = page_te.evaluate("""() => {
      const el = document.querySelector('.bloom-fx--drop');
      if (!el) return null;
      const s = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      return {
        anim: s.animationName, dur: s.animationDuration, count: s.animationIterationCount,
        fill: s.animationFillMode, x: el.style.getPropertyValue('--fx-x'), y: el.style.getPropertyValue('--fx-y'),
        w: r.width, h: r.height,
      };
    }""")
    check(
        "测试包真实通道：水滴特效真实可见（animationName=bloom-fx-drop、时长 0.62s 非 1ms、锚点为真实土壤坐标）",
        live_fx and fx_css is not None and fx_css["anim"] == "bloom-fx-drop"
        and fx_css["dur"] == "0.62s" and fx_css["count"] == "1" and fx_css["fill"] == "forwards"
        and fx_css["x"].endswith("px") and fx_css["y"].endswith("px") and fx_css["w"] > 0 and fx_css["h"] > 0,
        f"live={live_fx} css={fx_css}",
    )
    wait_state(page_te, lambda s: s["state"]["nutrients"] == 16 and s["wallet"]["water"] == 2, "测试包真实通道水滴后 16 养分")
    wait_stage(page_te, lambda s: s["g"] == "0.533", "测试包真实通道 g 平滑到 0.533", timeout_ms=5000)
    wait_entry(page_te, lambda e: e["stage"] == "bud", "测试包真实通道顶栏切花苞")
    te_gl = g_log(page_te)
    te_st = stage_snap(page_te)
    te_en = entry_snap(page_te)
    te_fx = fx_log(page_te)
    check(
        "测试包真实通道：浇灌有平滑中间帧（g_log 多值）、跨阶段出 glow、文案/进度同步、顶栏直接换形态不做叠化",
        len(te_gl) >= 3 and te_gl[-1] == "0.533"
        and "bloom-fx--glow" in te_fx and te_st["copy"] == STAGE_COPY[3]
        and te_st["progressLabel"] == "养分 16 / 30" and te_st["progressNow"] == "16"
        and te_en["stage"] == "bud" and te_en["layers"] == 0
        and page_te.evaluate("() => window.__entryLayerMax || 0") == 0,
        f"gLog={te_gl[:10]} fx={te_fx[:12]} stage={te_st['copy']} entry={te_en}",
    )
    # 同一阶段再浇 1 滴（16→17）：画面无阶段变化也要有轻量水滴动效（且无 glow）
    page_te.evaluate("() => { window.__fxLog = []; }")
    rpc_before = rpc_count(page_te, "bloom_feed")
    page_te.locator('.bloom-stage__resbtn[data-res="water"]').click()
    wait_rpc(page_te, "bloom_feed", rpc_before)
    wait_state(page_te, lambda s: s["state"]["nutrients"] == 17 and s["wallet"]["water"] == 1, "测试包真实通道同阶段水滴后 17")
    same_fx = wait_until(
        page_te,
        lambda: "bloom-fx--drop" in fx_log(page_te) and "bloom-fx--ripple" in fx_log(page_te),
        timeout_ms=2000, desc="同阶段水滴特效出现",
    )
    wait_stage(page_te, lambda s: s["g"] == "0.567", "测试包真实通道 g 平滑到 0.567", timeout_ms=5000)
    te_st2 = stage_snap(page_te)
    check(
        "测试包真实通道：花没有跨阶段（16→17）也有 drop/ripple 轻量动效、无 glow，进度即时 17/30",
        same_fx and "bloom-fx--glow" not in fx_log(page_te)
        and te_st2["copy"] == STAGE_COPY[3] and te_st2["progressLabel"] == "养分 17 / 30"
        and te_st2["progressNow"] == "17" and te_st2["motion"] is True,
        f"fx={fx_log(page_te)[:10]} stage={te_st2}",
    )
    ctx_te.close()

    print("== 14. 测试重置 + 养分 1→30 全量逐档（真实点击水滴 30 次，逐档核对文案/进度/顶栏/画面指标）==", flush=True)
    ctx_sw, page_sw = new_test_context(browser)
    check("全量逐档 context 登录成功", login(page_sw, BASE, TEST_USER, TEST_PASSWORD), page_sw.url)
    wait_rpc(page_sw, "bloom_daily_login", 0)
    open_stage(page_sw)
    wait_stage(page_sw, lambda s: s["testResetVisible"] is True, "全量逐档花房打开")
    ledger_before = {
        "login": len(get_ledger("login")),
        "create": len(get_ledger("create")),
        "complete": len(get_ledger("complete")),
    }
    reset_hints(page_sw)
    rpc_before = rpc_count(page_sw, "bloom_test_reset")
    page_sw.locator(".bloom-stage__testreset").click()
    wait_rpc(page_sw, "bloom_test_reset", rpc_before)
    wait_stage(
        page_sw,
        lambda s: s["g"] == "0.000" and s["water"] == "60" and s["fertilizer"] == "60"
        and s["progressLabel"] == "养分 0 / 30" and s["copy"] == STAGE_COPY[0],
        timeout_ms=5000, desc="测试重置后回到玫瑰 0 养分 / 60 水 / 60 肥",
    )
    rs = stage_snap(page_sw)
    snap_rs = bloom_snapshot(page_sw)
    book_rs = get_book()
    check(
        "测试重置「测试重置」按钮：重置为玫瑰 0 养分、水滴/化肥各 60、进度 0/30、提示「已重置」",
        rs["phase"] == "planted" and rs["name"] == "玫瑰" and rs["g"] == "0.000"
        and rs["copy"] == STAGE_COPY[0] and rs["water"] == "60" and rs["fertilizer"] == "60"
        and rs["progressHidden"] is False and rs["progressLabel"] == "养分 0 / 30"
        and rs["progressNow"] == "0" and fill_pct_style_ok(rs["progressFillStyleWidth"], 0)
        and rs["waterDisabled"] is False and rs["fertDisabled"] is False
        and wait_hint(page_sw, "已重置：养分清零，水滴/化肥各 60"),
        f"stage={rs} hints={hints(page_sw)}",
    )
    check(
        "测试重置落库：wallet 60/60、state planted/rose/0/0/false、花谱仅玫瑰（未入谱 0 次）、lockedCount=4、newUnlock=false",
        snap_rs["wallet"] == {"water": 60, "fertilizer": 60}
        and snap_rs["state"] == {"phase": "planted", "species": "rose", "nutrients": 0, "overflow": 0, "fed": False}
        and len(snap_rs["book"]) == 1 and snap_rs["book"][0]["species"] == "rose"
        and snap_rs["book"][0]["status"] == "waiting" and snap_rs["book"][0]["bloomCount"] == 0
        and snap_rs["book"][0]["firstBloomAt"] is None
        and snap_rs["lockedCount"] == 4 and snap_rs["newUnlock"] is False
        and len(book_rs) == 1 and book_rs[0]["species"] == "rose"
        and book_rs[0]["bloom_count"] == 0 and book_rs[0]["first_bloom_at"] is None
        and book_rs[0]["last_bloom_at"] is None
        and get_book_row("tulip") is None and get_book_row("lily") is None,
        f"snap={snap_rs['wallet']}/{snap_rs['state']} book={book_rs}",
    )
    ledger_after = {
        "login": len(get_ledger("login")),
        "create": len(get_ledger("create")),
        "complete": len(get_ledger("complete")),
    }
    check(
        "测试重置保留 bloom_ledger（每日/待办入账幂等账本不被清空；重置后再登录不白送水滴）",
        ledger_after == ledger_before and ledger_before["login"] == 1,
        f"before={ledger_before} after={ledger_after}",
    )
    # 真实点击水滴 30 次（60 → 30），逐档收集快照与画面指标
    sweep = []
    for n in range(1, 31):
        rpc_before = rpc_count(page_sw, "bloom_feed")
        page_sw.locator('.bloom-stage__resbtn[data-res="water"]').click()
        wait_rpc(page_sw, "bloom_feed", rpc_before)
        target_g = f"{min(1.0, n / 30):.3f}"
        ok = wait_stage(
            page_sw,
            lambda s, n=n, tg=target_g: s["g"] == tg and s["water"] == str(60 - n)
            and s["progressNow"] == str(n) and s["progressLabel"] == f"养分 {n} / 30",
            timeout_ms=5000, desc=f"逐档养分 {n}",
        )
        snap_n = stage_snap(page_sw)
        metrics_n = page_sw.evaluate(SWEEP_METRICS_JS)
        sweep.append({"n": n, "ok": ok, "snap": snap_n, "metrics": metrics_n})
    check("逐档点击水滴 30 次全部到达（每档 g/水位/进度同步）", len(sweep) == 30 and all(r["ok"] for r in sweep), str([r["n"] for r in sweep if not r["ok"]]))
    copy_bad, prog_bad, entry_bad, visual_bad = [], [], [], []
    for r in sweep:
        n, s, m = r["n"], r["snap"], r["metrics"]
        want_copy = STAGE_COPY[STAGE_BY_N[n]]
        if s["copy"] != want_copy:
            copy_bad.append(f"n={n} copy={s['copy']!r} want={want_copy!r}")
        ratio = s["progressFillRatio"]
        if not (
            s["progressHidden"] is False and s["progressRole"] == "progressbar"
            and s["progressMax"] == "30" and s["progressNow"] == str(n)
            and s["progressLabel"] == f"养分 {n} / 30"
            and fill_pct_style_ok(s["progressFillStyleWidth"], n)
            and ratio is not None and abs(ratio - n / 30) <= 0.02
        ):
            prog_bad.append(f"n={n} label={s['progressLabel']} now={s['progressNow']} width={s['progressFillStyleWidth']} ratio={ratio}")
        want_entry = ENTRY_BY_N[n]
        if not (s["entry"]["stage"] == want_entry and s["entry"]["species"] == "rose"
                and s["entry"]["aria"] == expected_aria("rose", want_entry)
                and s["name"] == "玫瑰" and s["plantAria"] == "一株正在生长的玫瑰"):
            entry_bad.append(f"n={n} entry={s['entry']} name={s['name']}")
        if m is None:
            visual_bad.append(f"n={n} metrics=None")
            continue
        # 画面真实窗口（与 renderPlant 的 0.11/0.13/0.15/0.29/0.50/0.57/0.76/0.99 + 文案阈值对齐）
        if m["plantOpacity"] != 1.0:
            visual_bad.append(f"n={n} plantOpacity={m['plantOpacity']}")
        if n <= 3:
            if not (m["seedOpacity"] == 1.0 and m["stemOpacity"] == 0.0 and m["flowerOpacity"] == 0.0):
                visual_bad.append(f"n={n} 埋土期 seed/stem/flower={m['seedOpacity']}/{m['stemOpacity']}/{m['flowerOpacity']}")
        elif n == 4:
            if not (0.0 < m["seedOpacity"] < 1.0 and m["stemOpacity"] == 0.0 and m["flowerOpacity"] == 0.0):
                visual_bad.append(f"n=4 裂壳期 seed/stem/flower={m['seedOpacity']}/{m['stemOpacity']}/{m['flowerOpacity']}")
        elif 5 <= n <= 7:
            if not (0.0 < m["seedOpacity"] < 1.0 and m["stemOpacity"] == 1.0 and m["flowerOpacity"] == 0.0):
                visual_bad.append(f"n={n} 子叶期 seed/stem/flower={m['seedOpacity']}/{m['stemOpacity']}/{m['flowerOpacity']}")
        elif 8 <= n <= 15:
            if not (m["seedOpacity"] == 0.0 and m["stemOpacity"] == 1.0 and m["flowerOpacity"] == 0.0):
                visual_bad.append(f"n={n} 真叶期 seed/stem/flower={m['seedOpacity']}/{m['stemOpacity']}/{m['flowerOpacity']}")
        elif n == 16:
            if not (m["flowerOpacity"] is not None and 0.3 < m["flowerOpacity"] < 1.0 and (m["shellOpacity"] or 0) == 1.0):
                visual_bad.append(f"n=16 初苞 flower/shell={m['flowerOpacity']}/{m['shellOpacity']}")
        elif n == 17:
            if not (m["flowerOpacity"] is not None and 0.9 < m["flowerOpacity"] < 1.0 and m["shellOpacity"] == 1.0):
                visual_bad.append(f"n=17 花苞渐显 flower/shell={m['flowerOpacity']}/{m['shellOpacity']}")
        elif 18 <= n <= 22:
            if not (m["flowerOpacity"] == 1.0 and m["shellOpacity"] == 1.0):
                visual_bad.append(f"n={n} 闭合花苞 flower/shell={m['flowerOpacity']}/{m['shellOpacity']}")
        elif n == 23:
            if not (m["flowerOpacity"] == 1.0 and 0.0 < m["shellOpacity"] < 1.0):
                visual_bad.append(f"n=23 初开 flower/shell={m['flowerOpacity']}/{m['shellOpacity']}")
        else:  # 24..30 已全开（壳消失）
            if not (m["flowerOpacity"] == 1.0 and m["shellOpacity"] == 0.0):
                visual_bad.append(f"n={n} 盛开 flower/shell={m['flowerOpacity']}/{m['shellOpacity']}")
    check("1→30 逐档文案与画面一致（6 段 0/5/8/16/23/27 全部命中）", not copy_bad, "; ".join(copy_bad[:6]))
    check("1→30 逐档进度条：文本 / aria-valuenow / 填充宽度比例全部随养分变化", not prog_bad, "; ".join(prog_bad[:6]))
    check("1→30 逐档顶栏形态与阈值 5/16/27 对齐（seed/sprout/bud/bloom）", not entry_bad, "; ".join(entry_bad[:6]))
    check("1→30 逐档画面指标：种子→茎→花苞闭合壳=1→初开壳渐隐→全开壳=0，与阶段文案真实同步", not visual_bad, "; ".join(visual_bad[:8]))
    st30 = stage_snap(page_sw)
    check(
        "30 养分终点：满进度 30/30（100%）、文案「开得正好，就今天」、盛放提示出现、资源按钮置灰、水位 30",
        st30["g"] == "1.000" and st30["copy"] == STAGE_COPY[5]
        and st30["progressLabel"] == "养分 30 / 30" and st30["progressNow"] == "30"
        and fill_pct_style_ok(st30["progressFillStyleWidth"], 30)
        and st30["bloomHintVisible"] is True and st30["bloomHintText"] == "轻触花朵，收进花谱"
        and st30["waterDisabled"] is True and st30["fertDisabled"] is True
        and st30["water"] == "30" and st30["entry"]["stage"] == "bloom",
        str(st30),
    )
    # 再点一次重置：可反复测试；也把库留给后续人工测试（60/60）
    rpc_before = rpc_count(page_sw, "bloom_test_reset")
    page_sw.locator(".bloom-stage__testreset").click()
    wait_rpc(page_sw, "bloom_test_reset", rpc_before)
    ok_re = wait_stage(
        page_sw,
        lambda s: s["g"] == "0.000" and s["water"] == "60" and s["fertilizer"] == "60"
        and s["progressLabel"] == "养分 0 / 30" and s["bloomHintVisible"] is False,
        timeout_ms=5000, desc="再次重置回到 0 养分 / 60 水 / 60 肥",
    )
    snap_re = bloom_snapshot(page_sw)
    check(
        "再次点击「测试重置」可反复重置（回到 0 养分 / 60 水 / 60 肥 / 花谱仅玫瑰）",
        ok_re and snap_re["wallet"] == {"water": 60, "fertilizer": 60}
        and snap_re["state"]["species"] == "rose" and snap_re["state"]["nutrients"] == 0
        and len(snap_re["book"]) == 1 and snap_re["book"][0]["species"] == "rose",
        f"snap={snap_re['wallet']}/{snap_re['state']} book={snap_re['book']}",
    )
    ctx_sw.close()

    print("== 15. 静态源码守卫 ==", flush=True)
    with open(os.path.join(ROOT, "public", "js", "bloom.js"), encoding="utf-8") as f:
        bloom_src = f.read()
    entry_marker = "/* ───────────────────────── 顶栏入口"
    idx = bloom_src.rfind(entry_marker)
    entry_src = bloom_src[idx:] if idx >= 0 else ""
    check("bloom.js 无 setInterval 调用", re.search(r"\bsetInterval\s*\(", bloom_src) is None)
    check("bloom.js 无 console.error 调用（入账/同步失败只 warn 或静默）", "console.error" not in bloom_src)
    timer_res = (r"\brequestAnimationFrame\s*\(", r"\bsetInterval\s*\(", r"\bsetTimeout\s*\(")
    check(
        "顶栏入口段无 rAF / setInterval / setTimeout 调用",
        bool(entry_src) and all(re.search(pat, entry_src) is None for pat in timer_res),
        str([pat for pat in timer_res if entry_src and re.search(pat, entry_src)]),
    )

    print("\n===== 页面错误 =====", flush=True)
    real_errors = [e for e in errors if "favicon" not in e.lower()]
    for e in real_errors[:12]:
        print("  " + e, flush=True)
    check("全程零页面错误（控制台 error + pageerror）", len(real_errors) == 0, f"{len(real_errors)} 条")

    ctx.close()
    browser.close()

cleanup_test_data()

print("\n===== 汇总 =====", flush=True)
print(f"通过 {results['pass']} / 失败 {results['fail']}", flush=True)
sys.exit(0 if results["fail"] == 0 else 1)
