"""
你们的花（真实养花玩法 + 花谱 + 赏花）E2E —— 测试通道 3.10.16

覆盖（全部在真实测试环境壳里跑，默认 html.e2e-stable + __e2e_fx_off=1 降级通道，
另开 FX 开启 / 测试包真实通道（保留 e2e-stable 仅开 FX）/ prefers-reduced-motion 三个上下文）：
  1. 登录入账（+1 水滴，每账号每天幂等）+ 初始状态（玫瑰种子形态，无金点）
  2. 顶栏布局 390/360：信封→更新箭头→花→图鉴→头像 顺序、互不相交、不溢出、36×36
  3. 花房极简：无「第几天」/eyebrow/演示控件/生长演示文案；打开不自动播放；
     进度条「养分 0 / 30」可见、测试环境「测试重置」按钮可见、降级通道无动效（含赏花弹层过渡 none）
  4. 入账：新建 +1 化肥 / 完成 +2 化肥；取消再完成不重复；服务端幂等；
     每日每类前 3 个上限；非本人创建的待办 not_owner
  5. 手动浇灌：水滴 -1/+1、化肥 -1/+3；0/满 30 置灰 + 轻提示；
     差 1~2 点喂化肥溢出为「下一株余粮」+1/+2；满 30 保持盛放不自动重置；
     降级通道下 g 瞬时到位；阶段文案 6 段（0/5/8/16/23/27）与顶栏阈值 5/16/27 同步；
     进度条文本 / aria-valuenow / 填充比例每步更新
  6. 盛放入谱：轻触花朵→入谱卡片（标题/花语/日期/已入谱/按钮）→点背板可取消→
     点「收进花谱」→花谱更新，phase 进 seedbag / choosing（空状态隐藏进度条）；
     花谱卡改为「已盛开 + 首次盛开日期」；点已盛开卡打开赏花弹层（大号盛开图/花名/花语/日期/
     「再看一次盛开」），降级通道直接终态不播动画；Esc 先关弹层不关花谱
  7. 种子袋：随机抽未解锁品种、不重复、直接落土、继承余粮（仍显示待盛开→浇灌后正在养）、
     花谱立即出现新卡（未盛开为淡色剪影、状态「待盛开」、不可点）、非当前植株剪影固定 seed、
     书本金点亮起、重复调用被拒
  8. 5 种全部解锁 → choosing 引导去花谱自选 → 选中即种下；再次盛开次数累计；
     choosing 花谱卡片：已盛开 + 首次盛开 +「种这株」；点卡面仍可赏花、点「种这株」才选种
  9. SPECIES 注册表 × 4 形态（46×46）；FOLIAGE 5 品种叶形/叶序/单双子叶差异（玫瑰复叶+刺、
     郁金香宽带基生叶+抱茎鞘、百合螺旋细长叶、向日葵互生粗齿宽心叶、桔梗近对生锯齿卵叶；
     单子叶卷叶尖无子叶、双子叶两片子叶永久保留）；叶片五层稳定钩子（outline/base/lo/light/midrib，
     无 gloss 描边/无多段侧脉）；单双子叶顶芽/卷叶尖 5→15 持续贴茎顶、16 花苞实体接手；
     5 种花关键养分档花房视觉不溢出（含进度条）：玫瑰全量 9 档（0/5/8/16/22/23/25/27/30），
     其余 4 种各 6 个关键形态档（0/5/15/16/23/30）
 10. 新 context 重登一致性（每日登录不重复入账、快照与库一致）
 11. FX 开启路径（去掉 __e2e_fx_off 与 e2e-stable）：风动、g 弹簧平滑过渡、浇灌特效、
     施肥特效（金色主颗粒 + 6 金粒 + 2 金环 + 6 星点，同阶段无 glow）、跨阶段柔光、
     顶栏两层叠化、入谱卡片飞行、种子袋落土/选种特效
 12. prefers-reduced-motion：移除 fx 关与 e2e-stable 后仍静止（无 rAF/特效/叠化）；
     赏花「再看一次盛开」直接终态、无轻摆
 13. 测试包真实通道（保留 html.e2e-stable 仅去掉 __e2e_fx_off）：花房内动效/过渡/FX 生效
     （计算样式 animationName/duration 非 none/1ms），顶栏常驻动画与 bloomhint 呼吸仍静止；
     白名单含赏花弹层；自适应弹簧时长（+1 约 0.8–1.0s、+3 约 1.1–1.3s）；新施肥 FX inventory；
     跨阶段施肥保留 glow；赏花「再看一次盛开」多帧重播可反复播放；
     土屑一次性特效：4→5 真实浇水跨过破土阈值 n≈4.4 时触发一次（4 块实色、短弧上升 10–16 画面 px、
     旋转 ≤45°、落回贴土面沉入缩到 0 后隐藏、全程无 opacity 属性），之后重绘/加载/高养分重开不再触发
 14. 测试重置 + 养分 1→30 全量逐档：点「测试重置」→ 钱包 60/60、花谱仅玫瑰；未盛开剪影随真实
     养分取 seed/sprout/bud（bloom 映射 bud）；真实点水滴 30 次逐档核对文案 / 进度条 / 顶栏形态 /
     31 档画面连续指标（0–4 裂壳弧形裂缝(土堆 clip)+芽尖、5–7 种壳实色沉土+子叶实色展开、8–30 子叶
     常驻嫩绿→成熟绿缩到约 65% 靠拢茎基+真叶、16 花苞实体接手芽尖、16–22 闭合壳实色、23–30 壳实体
     隐藏+开瓣/外瓣/花心、23 起光尘围绕花头、27–30 柔光/光尘渐强/镜头推近、全程实体无 0<opacity<1、
     茎圆头且高光不穿顶、连续无死区）
 15. 静态源码守卫：无 setInterval、无 console.error、顶栏入口段无 rAF/setTimeout、
     bloom.js 无「尚未入谱」「盛开 N 次」旧文案与旧 X 裂缝、土堆 clipPath/土屑/五层叶片钩子/
     已删旧字段（SOIL_CRUMBS/cotylFall/cotylDroop/cotylYellow/flowerAppear/gloss/veins）、
     style.css 保留 e2e-stable 冻帧规则
 16. 全程零页面错误

跑法（铁律二：必须连测试库）：
    node scripts/serve-test.mjs
    python3 scripts/test_bloom_stage.py
"""
import http.client
import json
import os
import re
import ssl
import sys
import time
import urllib.error
import urllib.request
import urllib.parse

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
    "真叶一片片舒开，子叶守在茎基",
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


_REST_URL = urllib.parse.urlsplit(SUPABASE_URL)
_REST_HOST = _REST_URL.netloc
_REST_CONN = [None]


def _rest_conn():
    """测试库 REST 专用 keep-alive 连接：每次 urllib 都新建 TLS 握手约 1s，本用例几十次
    PATCH/GET 会白等几十秒（runner 单用例硬超时 300s）；复用同一条 HTTPS 连接约 0.45s/次。"""
    c = _REST_CONN[0]
    if c is None:
        c = http.client.HTTPSConnection(_REST_HOST, timeout=15, context=_SSL_CTX)
        _REST_CONN[0] = c
    return c


def _rest_drop_conn():
    c = _REST_CONN[0]
    _REST_CONN[0] = None
    if c is not None:
        try:
            c.close()
        except OSError:
            pass


def rest(method, path, payload=None, prefer=None):
    full_path = f"/rest/v1/{path}"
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
        conn = _rest_conn()
        try:
            conn.request(method, full_path, body=data, headers=headers)
            resp = conn.getresponse()
            raw = resp.read().decode("utf-8", "replace")
            if resp.status >= 400:
                raise RuntimeError(f"REST {method} {path} 失败 HTTP {resp.status}: {raw[:200]}")
            return json.loads(raw) if raw.strip() else None
        except RuntimeError:
            raise
        except (http.client.HTTPException, TimeoutError, OSError) as e:
            # 复用连接可能被服务端空闲关闭 / 偶发网络抖动：丢弃重建后重试
            last_err = e
            _rest_drop_conn()
            if attempt < 2:
                time.sleep(0.6 * (attempt + 1))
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
  const cards = [...book.querySelectorAll('.bloom-book__card')].map((c) => {
    const art = c.querySelector('.bloom-book__art');
    const svg = art ? art.querySelector('svg') : null;
    let artFilter = '';
    let artOpacity = '';
    if (svg) {
      const cs = getComputedStyle(svg);
      artFilter = cs.filter || '';
      artOpacity = cs.opacity || '';
    }
    return {
      species: c.dataset.species || '',
      status: c.dataset.status || '',
      blank: c.classList.contains('bloom-book__card--blank'),
      unopened: c.classList.contains('bloom-book__card--unopened'),
      bloomed: c.classList.contains('bloom-book__card--bloomed'),
      artForm: c.dataset.artForm || '',
      artSilhouette: !!(art && art.classList.contains('bloom-book__art--silhouette')),
      artBloom: !!(art && art.classList.contains('bloom-book__art--bloom')),
      artSvgForm: svg ? (svg.getAttribute('data-form') || '') : '',
      artSvgCount: art ? art.querySelectorAll('svg').length : 0,
      artFilter,
      artOpacity,
      role: c.getAttribute('role') || '',
      tabindex: c.getAttribute('tabindex') || '',
      aria: c.getAttribute('aria-label') || '',
      name: (c.querySelector('.bloom-book__name') || {}).textContent || '',
      lang: (c.querySelector('.bloom-book__lang') || {}).textContent || '',
      statusText: (c.querySelector('.bloom-book__status') || {}).textContent || '',
      date: (c.querySelector('.bloom-book__date') || {}).textContent || '',
      count: (c.querySelector('.bloom-book__count') || {}).textContent || '',
      blankText: (c.querySelector('.bloom-book__blank-text') || {}).textContent || '',
      pick: (c.querySelector('.bloom-book__pick') || {}).textContent || '',
      pickAttr: c.querySelector('.bloom-book__pick') ? (c.querySelector('.bloom-book__pick').dataset.pick || '') : '',
    };
  });
  return {
    open: !book.hidden && book.classList.contains('bloom-book--show'),
    hidden: book.hidden,
    title: (book.querySelector('.bloom-book__title') || {}).textContent || '',
    cards,
    text: book.innerText || '',
  };
}"""

VIEW_JS = r"""() => {
  const v = document.querySelector('.bloom-view');
  if (!v) return null;
  const q = (s) => v.querySelector(s);
  const vis = (el) => {
    if (!el) return false;
    const cs = getComputedStyle(el);
    if (el.hidden || cs.display === 'none' || cs.visibility === 'hidden') return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  const art = q('[data-role="viewArt"]');
  const svg = art ? art.querySelector('svg') : null;
  const head = v.querySelector('.bloom-view__head');
  const name = q('[data-role="viewName"]');
  const card = q('[data-role="viewCard"]');
  const nr = name ? name.getBoundingClientRect() : null;
  const hr = head ? head.getBoundingClientRect() : null;
  const cr = card ? card.getBoundingClientRect() : null;
  const halo = v.querySelector('.bloom-view__halo');
  const ids = svg ? [...svg.querySelectorAll('[id]')].map((e) => e.id) : [];
  const dangling = ids.filter((id) => document.querySelectorAll('#' + CSS.escape(id)).length > 1);
  return {
    exists: true,
    hidden: v.hidden,
    shown: v.classList.contains('bloom-view--show'),
    open: v.dataset.open || '',
    state: v.dataset.replayState || '',
    species: svg ? (svg.getAttribute('data-species') || '') : '',
    svgCount: art ? art.querySelectorAll('svg').length : 0,
    name: name ? name.textContent : '',
    lang: (q('[data-role="viewLang"]') || {}).textContent || '',
    date: (q('[data-role="viewDate"]') || {}).textContent || '',
    replayText: (q('[data-role="viewReplay"]') || {}).textContent ? q('[data-role="viewReplay"]').textContent.trim() : '',
    closeVisible: vis(q('.bloom-view__close')),
    replayVisible: vis(q('[data-role="viewReplay"]')),
    cardWithin: !!cr && cr.left >= -1 && cr.right <= innerWidth + 1 && cr.top >= -1 && cr.bottom <= innerHeight + 1,
    noOverlap: !!(hr && nr) && hr.bottom <= nr.top + 0.5,
    headTransform: head ? (head.getAttribute('transform') || '') : '',
    haloOpacity: halo ? parseFloat(halo.getAttribute('opacity')) : null,
    nonBvIdCount: ids.filter((id) => !id.startsWith('bv-')).length,
    dupIdCount: dangling.length,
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
  const A = (el, n) => (el ? (el.getAttribute(n) || '') : null);
  const ALLOW_OPACITY = new Set(['bl-ground', 'bl-halo']);
  const solidOpacityBad = [];
  for (const el of svg.querySelectorAll('#bl-plantWrap [opacity], #bl-plantWrap [style*="opacity"]')) {
    if (ALLOW_OPACITY.has(el.id)) continue;
    if (el.closest && el.closest('#bl-halo')) continue;
    const attr = el.getAttribute('opacity');
    const stRaw = el.style ? el.style.opacity : '';
    const v1 = attr !== null ? parseFloat(attr) : null;
    const v2 = stRaw !== '' ? parseFloat(stRaw) : null;
    const badV = (v1 !== null && Number.isFinite(v1) && v1 < 0.999) ? v1
      : ((v2 !== null && Number.isFinite(v2) && v2 < 0.999) ? v2 : null);
    if (badV !== null) solidOpacityBad.push((el.id || el.getAttribute('class') || el.tagName) + ':' + badV);
  }
  // 3.10.16 实体部件改 display:none 后，n=0 时 #bl-plant 内无可见几何（bbox 退化为 0×0 点），
  // 此时不存在越界实体；非空植株才按包围盒判越界
  const plantEmpty = pr.width < 1 && pr.height < 1;
  const overflow = plantEmpty
    ? { l: -999, r: -999, t: -999, b: -999 }
    : {
        l: Math.round(sr.left - pr.left),
        r: Math.round(pr.right - sr.right),
        t: Math.round(sr.top - pr.top),
        b: Math.round(pr.bottom - sr.bottom),
      };
  return {
    overflow,
    flowerSize: [Math.round(fr.width), Math.round(fr.height)],
    hScroll: stage.scrollWidth - stage.clientWidth,
    infoWithin: !!ir && ir.bottom <= innerHeight + 1 && ir.left >= -1 && ir.right <= innerWidth + 1,
    resWithin: !rr || (rr.left >= -1 && rr.right <= innerWidth + 1),
    solidOpacityBad,
    plantDisplay: A(plant, 'display'),
    flowerDisplay: A(flower, 'display'),
    tipDisplay: A(svg.querySelector('#bl-tip'), 'display'),
    spearDisplay: A(svg.querySelector('#bl-spear'), 'display'),
    cotylDisplay: A(svg.querySelector('#bl-cotyl'), 'display'),
    shellDisplay: A(svg.querySelector('#bl-shell'), 'display'),
  };
}"""

# 0→30 逐档画面指标（玫瑰，降级通道固定风时间 t=0）：覆盖种子(实色沉土)/裂缝(clip+全点在内)/
# 土屑(恒隐藏)/茎(圆头+高光内嵌)/子叶(常驻绿+缩小)/顶芽(贴茎顶→实体交接)/真叶(display)/
# 花托/花头/花瓣/花苞壳(display 交接)/柔光/光尘(23 起, 环绕花头 28–58)/实体无中间 opacity/镜头/环境光
SWEEP_METRICS_JS = r"""() => {
  const stage = document.querySelector('.bloom-stage');
  if (!stage) return null;
  const svg = stage.querySelector('.bloom-stage__svg');
  if (!svg) return null;
  const $ = (id) => svg.querySelector('#' + id);
  const A = (el, n) => (el ? (el.getAttribute(n) || '') : '');
  const N = (el, n) => { const v = parseFloat(A(el, n)); return Number.isFinite(v) ? v : null; };
  const nn = (s) => (String(s || '').match(/-?\d+(?:\.\d+)?/g) || []).map(Number);
  const seed = $('bl-seed'), seedL = $('bl-seedL'), seedR = $('bl-seedR');
  const mound = $('bl-baseFront');
  const crack = $('bl-crack');
  const crackPaths = crack ? [...crack.querySelectorAll('path')] : [];
  const crumbs = mound ? [...mound.querySelectorAll('.bl-crumb')] : [];
  const crumbPaths = crumbs.map((g) => g.querySelector('path'));
  const stemFill = $('bl-stemFill');
  const stemHi = $('bl-stemHi');
  const stemD = A(stemFill, 'd');
  // 茎轮廓：M+24L（左侧）→ C 三次贝塞尔圆头 → 24L（右侧逆序）→ Z
  const cmds = stemD.match(/[MLCZ][^MLCZ]*/g) || [];
  const cIdx = cmds.findIndex((s) => s[0] === 'C');
  let stemHasCap = cIdx > 0;
  let stemTopW = null, stemMidW = null, stemRatio = null;
  if (cIdx > 0) {
    const left = cmds.slice(0, cIdx).map((s) => { const p = nn(s.slice(1)); return [p[0], p[1]]; });
    const cpts = nn(cmds[cIdx].slice(1));
    // 只取 L 段（排除尾部 Z；否则会多出一个 [undefined, undefined] 让右列错位）
    const right = cmds.slice(cIdx + 1).filter((s) => s[0] === 'L').map((s) => { const p = nn(s.slice(1)); return [p[0], p[1]]; }).reverse();
    if (cpts.length >= 6) right.push([cpts[4], cpts[5]]);
    const dist = (i) => {
      if (!left[i] || !right[i]) return null;
      return Math.hypot(left[i][0] - right[i][0], left[i][1] - right[i][1]);
    };
    stemTopW = dist(left.length - 1);
    stemMidW = dist(Math.round((left.length - 1) * 0.3));
    stemRatio = (stemTopW != null && stemMidW) ? stemTopW / stemMidW : null;
  }
  const hiPts = nn(A(stemHi, 'd'));
  let stemHiInside = hiPts.length >= 2;
  let stemHiTopY = null;
  for (let i = 0; i + 1 < hiPts.length; i += 2) {
    const pt = svg.createSVGPoint(); pt.x = hiPts[i]; pt.y = hiPts[i + 1];
    if (stemHiTopY === null || pt.y < stemHiTopY) stemHiTopY = pt.y;
    try { if (!stemFill.isPointInFill(pt)) stemHiInside = false; } catch (_e) { /* ignore */ }
  }
  // 裂缝所有采样点都落在土堆轮廓内（clipPath 与土堆共用 MOUND_D）
  const moundPath = document.querySelector('#bl-moundClip path');
  const crackClip = A(crack, 'clip-path');
  let crackInside = !!moundPath && crackPaths.length > 0;
  if (moundPath) {
    for (const p of crackPaths) {
      let len = 0;
      try { len = p.getTotalLength(); } catch (_e) { len = 0; }
      for (let k = 0; k <= 12; k++) {
        const q = p.getPointAtLength(len * k / 12);
        const sp = svg.createSVGPoint(); sp.x = q.x; sp.y = q.y;
        try { if (!moundPath.isPointInFill(sp)) crackInside = false; } catch (_e) { /* ignore */ }
      }
    }
  }
  const leavesG = $('bl-leaves');
  const petG = $('bl-petioles');
  const petGroups = petG ? [...petG.children] : [];
  const leafEls = leavesG ? [...leavesG.querySelectorAll('.bl-leaf, .bl-leaflet')] : [];
  const cotyl = $('bl-cotyl');
  const cotylLeaf = cotyl ? cotyl.querySelector('.bl-cotyl__leaf') : null;
  const cotylFillEl = cotyl ? cotyl.querySelector('.bl-cotyl__fill') : null;
  const cotylLeafNums = nn(A(cotylLeaf, 'transform'));
  const tip = $('bl-tip'), spear = $('bl-spear');
  const halo = $('bl-halo');
  const flower = $('bl-flower');
  const fT = nn(A(flower, 'transform'));
  const petals = flower ? [...flower.querySelectorAll('#bl-petals > g')] : [];
  const petalTs = petals.map((g) => nn(A(g, 'transform')));
  const outer = petalTs.slice(0, 5);
  const avg = (arr, ix) => (arr.length ? arr.reduce((a, t) => a + (Number.isFinite(t[ix]) ? t[ix] : 0), 0) / arr.length : null);
  const core = $('bl-core');
  const coreN = nn(A(core, 'transform'));
  const shell = $('bl-shell');
  const motesEls = $('bl-motes') ? [...$('bl-motes').children] : [];
  const motesShown = motesEls.filter((c) => A(c, 'display') !== 'none').length;
  const thorns = svg.querySelectorAll('#bl-thorns .bl-thorn');
  const sun = stage.querySelector('.bloom-stage__ambient--sun');
  const pw = nn(A($('bl-plantWrap'), 'transform'));
  // 花头世界坐标（含 plantWrap 平移/缩放与弹性挤压；SOIL=212）：x = BX + sx*(ax-150), y = BY + sy*(ay-212)
  let headWorld = null;
  if (pw.length >= 4 && fT.length >= 2) headWorld = [pw[0] + pw[2] * (fT[0] - 150), pw[1] + pw[3] * (fT[1] - 212)];
  const motesInfo = motesEls.map((c) => {
    const op = N(c, 'opacity');
    const d = A(c, 'display');
    const cx = N(c, 'cx'), cy = N(c, 'cy');
    const vis = d !== 'none' && op !== null && op > 0.001;
    return { d, op, cx, cy, r: N(c, 'r'), vis };
  });
  const moteVisList = motesInfo.filter((m) => m.vis);
  const moteDists = headWorld ? moteVisList.map((m) => Math.hypot(m.cx - headWorld[0], m.cy - headWorld[1])) : [];
  // 实体部件透明度违规：plantWrap 内除「地面阴影 / 花头柔光」外，任何元素不得带 0<opacity<1 的透明度
  const ALLOW_OPACITY = new Set(['bl-ground', 'bl-halo']);
  const solidOpacityBad = [];
  for (const el of svg.querySelectorAll('#bl-plantWrap [opacity], #bl-plantWrap [style*="opacity"]')) {
    if (ALLOW_OPACITY.has(el.id)) continue;
    if (el.closest && el.closest('#bl-halo')) continue;
    const attr = el.getAttribute('opacity');
    const stRaw = el.style ? el.style.opacity : '';
    const v1 = attr !== null ? parseFloat(attr) : null;
    const v2 = stRaw !== '' ? parseFloat(stRaw) : null;
    const badV = (v1 !== null && Number.isFinite(v1) && v1 < 0.999) ? v1
      : ((v2 !== null && Number.isFinite(v2) && v2 < 0.999) ? v2 : null);
    if (badV !== null) solidOpacityBad.push((el.id || el.getAttribute('class') || el.tagName) + ':' + badV);
  }
  const crumbInfo = crumbs.map((g, i) => ({ d: A(g, 'display'), tr: A(g, 'transform'), op: N(g, 'opacity'), pop: N(crumbPaths[i], 'opacity') }));
  const stemNums = nn(stemD);
  let stemYTop = null;
  for (let i = 1; i < stemNums.length; i += 2) {
    if (stemYTop === null || stemNums[i] < stemYTop) stemYTop = stemNums[i];
  }
  return {
    solidOpacityBad,
    plantDisplay: A($('bl-plant'), 'display'),
    seedDisplay: A(seed, 'display'),
    seedOpacity: N(seed, 'opacity'),
    seedTransform: A(seed, 'transform'),
    seedLTransform: A(seedL, 'transform'),
    seedRTransform: A(seedR, 'transform'),
    seedLNums: nn(A(seedL, 'transform')),
    seedRNums: nn(A(seedR, 'transform')),
    moundTransform: A(mound, 'transform'),
    moundNums: nn(A(mound, 'transform')),
    crackDisplay: A(crack, 'display'),
    crackOpacity: N(crack, 'opacity'),
    crackClip,
    crackInside,
    crackDash: crackPaths.map((p) => N(p, 'stroke-dashoffset')),
    crackDashTotal: crackPaths.map((p) => {
      const da = A(p, 'stroke-dasharray').split(/\s+/).map(Number);
      return Number.isFinite(da[0]) ? da[0] : null;
    }),
    crumbsShown: crumbInfo.filter((c) => c.d !== 'none').length,
    crumbInfo,
    crumbOpacity: crumbInfo.length ? crumbInfo[0].op : null,
    crumbTransform: crumbInfo.length ? crumbInfo[0].tr : '',
    stemDisplay: A(stemFill, 'display'),
    stemOpacity: N(stemFill, 'opacity'),
    stemD,
    stemHasCap,
    stemTopW,
    stemMidW,
    stemRatio,
    stemHiInside,
    stemHiTopY,
    stemYTop,
    cotylExists: !!cotyl,
    cotylFallExists: !!$('bl-cotylFall'),
    cotylDisplay: A(cotyl, 'display'),
    cotylOpacity: N(cotyl, 'opacity'),
    cotylTransform: A(cotyl, 'transform'),
    cotylLeafTransform: A(cotylLeaf, 'transform'),
    cotylLeafRot: cotylLeafNums.length ? cotylLeafNums[0] : null,
    cotylLeafScale: cotylLeafNums.length >= 2 ? cotylLeafNums[1] : null,
    cotylFill: A(cotylFillEl, 'fill'),
    tipDisplay: A(tip, 'display'),
    tipOpacity: N(tip, 'opacity'),
    tipTransform: A(tip, 'transform'),
    tipNums: nn(A(tip, 'transform')),
    spearDisplay: A(spear, 'display'),
    leafNodesShown: petGroups.filter((g) => A(g, 'display') !== 'none').length,
    leafSig: leafEls.map((el) => A(el, 'transform')),
    petDisplay: petGroups.map((g) => A(g, 'display')),
    thornsShown: [...thorns].filter((g) => A(g, 'display') !== 'none').length,
    thornSig: [...thorns].map((g) => A(g, 'transform')),
    flowerDisplay: A(flower, 'display'),
    flowerOpacity: N(flower, 'opacity'),
    flowerTransform: A(flower, 'transform'),
    flowerScale: fT.length >= 5 ? fT[4] : null,
    flowerRot: fT.length >= 3 ? fT[2] : null,
    flowerTranslate: fT.length >= 2 ? [fT[0], fT[1]] : null,
    shellDisplay: A(shell, 'display'),
    shellOpacity: N(shell, 'opacity'),
    shellTransform: A(shell, 'transform'),
    coreScale: coreN.length ? coreN[0] : null,
    petalCount: petals.length,
    petalSig: petals.map((g) => A(g, 'transform')),
    outerAvgK: avg(outer, 5),
    outerAvgTilt: avg(outer, 3),
    haloOpacity: N(halo, 'opacity'),
    haloDisplay: A(halo, 'display'),
    haloTransform: A(halo, 'transform'),
    moteTotal: motesEls.length,
    moteShown: motesShown,
    moteCount: moteVisList.length,
    moteR: motesEls.length ? N(motesEls[0], 'r') : null,
    moteMinDist: moteDists.length ? Math.min(...moteDists) : null,
    moteMaxDist: moteDists.length ? Math.max(...moteDists) : null,
    moteOpMin: moteVisList.length ? Math.min(...moteVisList.map((m) => m.op)) : null,
    moteOpMax: moteVisList.length ? Math.max(...moteVisList.map((m) => m.op)) : null,
    moteBounds: moteVisList.length ? [
      Math.min(...moteVisList.map((m) => m.cx)), Math.max(...moteVisList.map((m) => m.cx)),
      Math.min(...moteVisList.map((m) => m.cy)), Math.max(...moteVisList.map((m) => m.cy)),
    ] : null,
    moteSig: motesInfo.map((m) => (m.vis ? [m.cx, m.cy, m.r, m.op].join(',') : 'off')).join('|'),
    sunOpacity: sun ? parseFloat(sun.style.opacity || '0') : null,
    plantWrap: A($('bl-plantWrap'), 'transform'),
    G: pw.length >= 3 ? pw[2] : null,
    groundCx: N($('bl-ground'), 'cx'),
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
        timeout_ms=timeout_ms, desc=f"RPC {name} 完成", interval_ms=50,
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
    return wait_until(page, lambda: text in hints(page), timeout_ms=timeout_ms, desc=f"轻提示「{text}」", interval_ms=60)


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
    return wait_until(page, probe, timeout_ms=timeout_ms, desc=desc, interval_ms=60)


def stage_snap(page):
    return page.evaluate(STAGE_JS)


def wait_stage(page, cond, desc, timeout_ms=8000):
    def probe():
        s = page.evaluate(STAGE_JS)
        return s if (s and cond(s)) else None
    return wait_until(page, probe, timeout_ms=timeout_ms, desc=desc, interval_ms=60)


def entry_snap(page):
    return page.evaluate(ENTRY_JS)


def wait_entry(page, cond, desc, timeout_ms=8000):
    def probe():
        s = page.evaluate(ENTRY_JS)
        return s if (s and cond(s)) else None
    return wait_until(page, probe, timeout_ms=timeout_ms, desc=desc, interval_ms=60)


def book_snap(page):
    return page.evaluate(BOOK_JS)


def view_snap(page):
    return page.evaluate(VIEW_JS)


def wait_view(page, cond, desc, timeout_ms=6000):
    last = {"value": None}

    def probe():
        s = page.evaluate(VIEW_JS)
        last["value"] = s
        return bool(s and cond(s))

    ok = wait_until(page, probe, timeout_ms=timeout_ms, desc=desc, interval_ms=60)
    return last["value"] if ok else (last["value"] or {})


def open_showcase(page, species):
    page.locator(f'.bloom-book__card[data-species="{species}"][data-status="bloomed"] .bloom-book__art').click()
    return wait_view(page, lambda v: v["shown"], f"赏花弹层打开（{species}）")


def close_showcase(page):
    page.locator(".bloom-view__close").click()
    wait_until(
        page, lambda: (view_snap(page) or {}).get("shown") is False,
        timeout_ms=4000, desc="赏花弹层关闭",
    )


def install_view_observer(page):
    page.evaluate("""() => {
      const v = document.querySelector('.bloom-view');
      window.__viewLog = [];
      if (!v) return;
      if (window.__viewObs) window.__viewObs.disconnect();
      const rec = () => {
        const cur = { open: v.dataset.open || '', state: v.dataset.replayState || '' };
        const log = window.__viewLog;
        const last = log[log.length - 1];
        if (!last || last.open !== cur.open || last.state !== cur.state) log.push(cur);
      };
      rec();
      window.__viewObs = new MutationObserver(rec);
      window.__viewObs.observe(v, { attributes: true, attributeFilter: ['data-open', 'data-replay-state'] });
    }""")


def view_log(page):
    return page.evaluate("() => (window.__viewLog || []).slice()")


def install_g_timer(page):
    page.evaluate("""() => {
      const stage = document.querySelector('.bloom-stage');
      window.__gTimes = [];
      if (!stage) return;
      const push = () => window.__gTimes.push([performance.now(), stage.dataset.g || '']);
      push();
      if (window.__gTimeObs) window.__gTimeObs.disconnect();
      window.__gTimeObs = new MutationObserver(push);
      window.__gTimeObs.observe(stage, { attributes: true, attributeFilter: ['data-g'] });
    }""")


def g_times(page):
    return page.evaluate("() => (window.__gTimes || []).slice()")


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


CRUMB_SAMPLER_JS = r"""(maxMs) => {
  window.__crumbSamples = [];
  window.__crumbRun = true;
  window.__crumbSeen = false;
  const t0 = performance.now();
  const tick = () => {
    const now = performance.now();
    const pw = document.querySelector('#bl-plantWrap');
    const pm = (pw && (pw.getAttribute('transform') || '').match(/-?\d+(?:\.\d+)?/g)) || [];
    const gScale = pm.length >= 3 ? +pm[2] : 0;
    const gs = [...document.querySelectorAll('#bl-crumbs .bl-crumb')];
    const row = { t: Math.round(now - t0), g: gScale, c: [] };
    let any = false;
    for (const el of gs) {
      const d = el.getAttribute('display') || '';
      const tr = el.getAttribute('transform') || '';
      const m = tr.match(/-?\d+(?:\.\d+)?/g) || [];
      const p = el.querySelector('path');
      if (d !== 'none') any = true;
      row.c.push({
        d,
        x: m.length > 0 ? +m[0] : null, y: m.length > 1 ? +m[1] : null,
        rot: m.length > 2 ? +m[2] : null, sc: m.length > 3 ? +m[3] : null,
        op: el.getAttribute('opacity'), pop: p ? p.getAttribute('opacity') : null,
        fill: p ? (p.getAttribute('fill') || '') : '',
      });
    }
    row.any = any;
    if (any) window.__crumbSeen = true;
    window.__crumbSamples.push(row);
    const elapsed = now - t0;
    if (elapsed > maxMs || (window.__crumbSeen && !any && elapsed > 250)) {
      window.__crumbRun = false;
      return;
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}"""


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


def strict_inc(vals, eps=1e-9):
    return all(vals[i + 1] > vals[i] + eps for i in range(len(vals) - 1))


def strict_dec(vals, eps=1e-9):
    return all(vals[i + 1] < vals[i] - eps for i in range(len(vals) - 1))


def spring_duration(times):
    """由 data-g 时间戳序列算弹簧时长：首个变化帧 → 最后变化帧（不含点击到 RPC 返回的延迟）。"""
    if not times or len(times) < 3:
        return None, len(times or [])
    return (times[-1][0] - times[1][0]) / 1000.0, len(times)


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
        viewTransition: gcs('.bloom-view', 'transitionProperty'),
        viewCardTransition: gcs('.bloom-view__card', 'transitionProperty'),
      };
    }""")
    check(
        "e2e-stable + 降级（__e2e_fx_off=1）下花房无动画/过渡（entry/hint/bloomhint 动画 none，stage/copy/进度条/赏花弹层过渡 none）",
        css_deg["entryAnim"] in ("none", "missing") and css_deg["hintAnim"] == "none"
        and css_deg["hintTransition"] == "none" and css_deg["bloomhintAnim"] == "none"
        and css_deg["archiveTransition"] == "none" and css_deg["stageTransition"] == "none"
        and css_deg["copySpanTransition"] == "none" and css_deg["progressFillTransition"] == "none"
        and css_deg["viewTransition"] == "none" and css_deg["viewCardTransition"] == "none",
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
        "已盛开卡片改版：玫瑰 / 花语 / 已盛开 / 首次盛开今日 / 无「盛开 N 次」/ 彩色盛开图 / 可点赏花",
        rc["species"] == "rose" and rc["name"] == "玫瑰" and rc["lang"] == "花语 · 偏爱 · 爱"
        and rc["status"] == "bloomed" and rc["statusText"] == "已盛开"
        and rc["date"] == f"首次盛开 {today}" and rc["count"] == "" and rc["pick"] == ""
        and rc["bloomed"] is True and rc["unopened"] is False
        and rc["artBloom"] is True and rc["artSilhouette"] is False
        and rc["artForm"] == "bloom" and rc["artSvgForm"] == "bloom" and rc["artSvgCount"] == 1
        and rc["role"] == "button" and rc["tabindex"] == "0" and rc["aria"] == "赏花：玫瑰"
        and rc["artFilter"] == "none",
        str(rc),
    )
    check(
        "花谱不露未解锁品种名、无 x/5 或 /5、无选种按钮；无「尚未入谱」「盛开 N 次」旧文案",
        all(n not in book1["text"] for n in locked_names)
        and "/5" not in book1["text"] and "5 种" not in book1["text"]
        and all(c["pick"] == "" for c in book1["cards"])
        and "尚未入谱" not in book1["text"] and "盛开 1 次" not in book1["text"],
        book1["text"],
    )
    page.wait_for_timeout(150)
    check("花谱打开后无新解锁 → 书本金点保持隐藏（newUnlock=false）", stage_snap(page)["bookDotVisible"] is False and bloom_snapshot(page)["newUnlock"] is False, str(stage_snap(page)))
    # 点已盛开卡打开赏花弹层（降级通道：静态盛开图 + 重播直接终点、不播动画）
    v = open_showcase(page, "rose")
    check(
        "赏花弹层（降级）：大号盛开图 / 花名 / 花语 / 首次盛开日期 /「再看一次盛开」/ 图与花名不重叠",
        v["shown"] is True and v["species"] == "rose" and v["svgCount"] == 1
        and v["name"] == "玫瑰" and v["lang"] == "花语 · 偏爱 · 爱"
        and v["date"] == f"首次盛开 {today}" and v["replayText"] == "再看一次盛开"
        and v["closeVisible"] is True and v["replayVisible"] is True
        and v["cardWithin"] is True and v["noOverlap"] is True
        and v["open"] == "1.000" and v["state"] == "bloom"
        and v["nonBvIdCount"] == 0 and v["dupIdCount"] == 0
        and v["haloOpacity"] is not None and v["haloOpacity"] > 0.3,
        str(v),
    )
    install_view_observer(page)
    h_before = view_snap(page)["headTransform"]
    page.locator('[data-role="viewReplay"]').click()
    page.wait_for_timeout(220)
    v_re = view_snap(page)
    vl = view_log(page)
    check(
        "赏花「再看一次盛开」降级通道：直接落终态（data-open 始终 1.000、无 playing 中间态、不播动画）",
        v_re["open"] == "1.000" and v_re["state"] == "bloom"
        and all(e["open"] == "1.000" for e in vl)
        and all(e["state"] != "playing" for e in vl)
        and v_re["headTransform"] == h_before,
        f"v={v_re} log={vl}",
    )
    # Esc 先关赏花弹层，不关花谱
    page.keyboard.press("Escape")
    wait_until(page, lambda: (view_snap(page) or {}).get("shown") is False, timeout_ms=4000, desc="Esc 关闭赏花")
    check("Esc 先关闭赏花弹层、花谱仍打开", (book_snap(page) or {}).get("open") is True, str(book_snap(page)))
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
    new_card = next((c for c in species_cards if c["species"] == drawn_first), None)
    rose_card2 = next((c for c in species_cards if c["species"] == "rose"), None)
    check(
        "花谱第二次打开：2 张已解锁卡 + 1 张留白卡；新卡为淡色剪影（待盛开/seed 形态/无日期次数/不可点），玫瑰卡仍彩色已盛开",
        len(species_cards) == 2 and len(blank_cards) == 1 and len(book2["cards"]) == 3
        and new_card is not None and new_card["status"] == "waiting" and new_card["statusText"] == "待盛开"
        and new_card["date"] == "" and new_card["count"] == "" and new_card["pick"] == ""
        and new_card["unopened"] is True and new_card["bloomed"] is False
        and new_card["artSilhouette"] is True and new_card["artBloom"] is False
        and new_card["artForm"] == "seed" and new_card["artSvgForm"] == "seed" and new_card["artSvgCount"] == 1
        and "grayscale(1)" in new_card["artFilter"] and 0 < float(new_card["artOpacity"] or "1") <= 0.7
        and new_card["role"] == "" and new_card["tabindex"] == "" and new_card["aria"] == ""
        and rose_card2 is not None and rose_card2["status"] == "bloomed" and rose_card2["artBloom"] is True
        and rose_card2["artFilter"] == "none" and rose_card2["role"] == "button"
        and all(n not in book2["text"] for n in remaining_locked_names)
        and "/5" not in book2["text"] and all(c["pick"] == "" for c in book2["cards"])
        and "尚未入谱" not in book2["text"] and "盛开 0 次" not in book2["text"],
        str(book2),
    )
    # 未盛开卡不可点：点击淡色剪影卡不打开赏花弹层
    page.locator(f'.bloom-book__card[data-species="{drawn_first}"]').click()
    page.wait_for_timeout(220)
    v_wait = view_snap(page)
    check(
        "未盛开卡不可点：点击淡色剪影卡不打开赏花弹层",
        (v_wait or {}).get("shown") is not True,
        str(v_wait),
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
    # 非当前植株的未盛开卡固定用 seed 未开形态（即使它曾被养过 / 当前是别的花）
    patch_state(species="rose", nutrients=30, fed=True, phase="planted")
    refresh_bloom(page)
    wait_stage(page, lambda s: s["name"] == "玫瑰" and s["g"] == "1.000", "切回玫瑰 30 养分")
    book2b = open_book(page)
    drawn_card = next((c for c in book2b["cards"] if c["species"] == drawn_first), None)
    check(
        "非当前植株的未盛开卡固定用 seed 剪影（不随当前品种养分变形态），不露颜色形态",
        len(book2b["cards"]) == 3 and drawn_card is not None
        and drawn_card["status"] == "waiting" and drawn_card["artForm"] == "seed"
        and drawn_card["artSvgForm"] == "seed" and drawn_card["artSilhouette"] is True
        and "grayscale(1)" in drawn_card["artFilter"]
        and drawn_card["date"] == "" and drawn_card["role"] == "",
        str(book2b),
    )
    close_book(page)
    patch_state(species=drawn_first, nutrients=2, fed=False, overflow=0)
    refresh_bloom(page)
    wait_stage(page, lambda s: s["name"] == drawn_name and s["g"] == "0.067", "恢复新株状态")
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
        "choosing 花谱：5 张已盛开卡 + 1 张留白卡，每张卡彩色盛开图 + 已盛开 + 首次盛开日期 +「种这株」",
        book3["open"] is True and len(book3["cards"]) == 6 and len(blanks) == 1
        and len(cards) == 5 and all(c["pick"] == "种这株" and c["pickAttr"] == c["species"] for c in cards)
        and set(c["species"] for c in cards) == set(SPECIES_ORDER)
        and all(c["status"] == "bloomed" and c["statusText"] == "已盛开" and c["count"] == ""
                and c["date"].startswith("首次盛开 ") and c["artBloom"] is True and c["artSilhouette"] is False
                and c["artForm"] == "bloom" and c["role"] == "button" and c["aria"].startswith("赏花：") for c in cards),
        str(book3),
    )
    # choosing 阶段点卡面（非「种这株」）仍可赏花，点「种这株」才选种
    v_ch = open_showcase(page, "sunflower")
    check(
        "choosing 花谱点卡面打开赏花（向日葵，不选种）：花名/花语/日期正确，且 phase 仍 choosing",
        v_ch["shown"] is True and v_ch["species"] == "sunflower" and v_ch["name"] == "向日葵"
        and v_ch["lang"] == "花语 · 向着你" and v_ch["date"].startswith("首次盛开 ")
        and v_ch["open"] == "1.000" and v_ch["state"] == "bloom"
        and bloom_snapshot(page)["state"]["phase"] == "choosing",
        str(v_ch),
    )
    close_showcase(page)
    b_after = book_snap(page)
    check(
        "关闭赏花后花谱仍打开（5 张已盛开卡 + 种这株仍在）",
        b_after["open"] is True and sum(1 for c in b_after["cards"] if c["pick"] == "种这株") == 5,
        str(b_after["cards"][:1]),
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
    # 留白卡四句轮换（自包含连续开合 5 次：前 4 句互不相同，第 5 次回到第 1 句）
    rot_seen = []
    for _ in range(5):
        bk = open_book(page)
        book_open_count["n"] += 1
        rot_seen.append([c for c in bk["cards"] if c["blank"]][0]["blankText"])
        close_book(page)
    check(
        "留白卡四句文案按打开次数轮换且第 5 次回到第 1 句（4 句互不相同）",
        len(set(rot_seen[:4])) == 4 and rot_seen[4] == rot_seen[0],
        str(rot_seen),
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
        foliage: {},
        curve: [],
        growthKeys: [],
        oldGrowthKeys: [],
        species: {},
        renders: [],
      };
      const gm0 = m.growthAt(0);
      out.growthKeys = Object.keys(gm0);
      out.oldGrowthKeys = ['cotylDroop', 'cotylYellow', 'flowerAppear'].filter((k) => k in gm0);
      for (const [id, p] of Object.entries(m.FOLIAGE_PROFILES)) {
        out.foliage[id] = {
          id: p.id, budType: p.budType, kind: p.kind,
          leaflet: !!p.leaflet, thorns: !!p.thorns, sheath: !!p.sheath,
          petioleLen: p.petiole.len, nodeCount: p.nodes.length,
          closedDeg: p.closedDeg === undefined ? null : p.closedDeg,
          restDeg: p.restDeg === undefined ? null : p.restDeg,
          base: p.base.join(','), line: p.line, vein: p.vein,
          hasGloss: 'gloss' in p, hasVeins: 'veins' in p,
        };
      }
      for (let n = 0; n <= 30; n++) {
        const M = m.growthAt(n / 30);
        out.curve.push({
          n,
          stem: M.stem, leaf: M.leaf, headScale: M.headScale, open: M.open, tension: M.tension,
          coreFull: M.coreFull, cam: M.cam, G: M.G, BY: M.BY, light: M.light, motes: M.motes,
          glow: M.glow, seedSplit: M.seedSplit, seedDrop: M.seedDrop, mound: M.mound,
          crackGrow: M.crackGrow, crackClose: M.crackClose, cotylEmerge: M.cotylEmerge,
          cotylMature: M.cotylMature, late: M.late,
        });
      }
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
    fol = api["foliage"]
    check(
        "五种花各有独立 FOLIAGE 叶形配置：玫瑰复叶+刺、郁金香宽带叶+抱茎鞘、百合螺旋细长叶、向日葵互生心形叶、桔梗近对生锯齿叶；单/双子叶正确",
        list(fol.keys()) == SPECIES_ORDER
        and fol["rose"]["budType"] == "dicot" and fol["rose"]["leaflet"] is True and fol["rose"]["thorns"] is True
        and fol["tulip"]["budType"] == "monocot" and fol["tulip"]["sheath"] is True
        and fol["tulip"]["petioleLen"] == 0 and fol["tulip"]["nodeCount"] == 3
        and fol["lily"]["budType"] == "monocot" and fol["lily"]["kind"] == "spiral"
        and fol["lily"]["nodeCount"] == 8 and fol["lily"]["petioleLen"] > 0
        and fol["sunflower"]["budType"] == "dicot" and fol["sunflower"]["kind"] == "alternate"
        and fol["sunflower"]["nodeCount"] == 5 and fol["sunflower"]["petioleLen"] > 0
        and fol["bellflower"]["budType"] == "dicot" and fol["bellflower"]["kind"] == "opposite"
        and fol["bellflower"]["nodeCount"] == 7 and fol["bellflower"]["petioleLen"] > 0
        and all(fol[k]["closedDeg"] < fol[k]["restDeg"] for k in ["tulip", "lily", "sunflower", "bellflower"])
        and all(fol[k]["hasGloss"] is False and fol[k]["hasVeins"] is False for k in SPECIES_ORDER)
        and len({json.dumps(fol[k], sort_keys=True) for k in SPECIES_ORDER}) == 5,
        str(fol),
    )
    check(
        "growthAt 导出 cotylMature（子叶成熟度），旧字段 cotylDroop/cotylYellow/flowerAppear 已移除，FOLIAGE 无 gloss/veins 配置",
        "cotylMature" in api["growthKeys"] and api["oldGrowthKeys"] == []
        and all(fol[k]["hasGloss"] is False and fol[k]["hasVeins"] is False for k in SPECIES_ORDER),
        f"growthKeys={api['growthKeys']} old={api['oldGrowthKeys']}",
    )
    cv = api["curve"]
    assert len(cv) == 31
    col = lambda k: [r[k] for r in cv]
    c_at = lambda n: cv[n]
    curve_bad = []
    # 关键帧与分段单调（0 / 5 / 8 / 16 / 23 / 27 / 30）
    if not (abs(c_at(0)["seedSplit"]) < 1e-9 and strict_inc([r["seedSplit"] for r in cv[:5]])
            and all(abs(c_at(n)["seedSplit"] - 1) < 1e-9 for n in range(5, 31))):
        curve_bad.append("seedSplit 0→4 递增到 1")
    if not (all(abs(c_at(n)["seedDrop"]) < 1e-9 for n in range(0, 6))
            and strict_inc([r["seedDrop"] for r in cv[5:9]])
            and all(abs(c_at(n)["seedDrop"] - 1) < 1e-9 for n in range(8, 31))):
        curve_bad.append("seedDrop 5→8 退场到 1")
    if not (strict_inc([r["mound"] for r in cv[:6]]) and strict_dec([r["mound"] for r in cv[5:]])):
        curve_bad.append("mound 0→5 隆起、5→30 回落")
    if not (strict_inc([r["crackGrow"] for r in cv[:5]]) and all(abs(c_at(n)["crackGrow"] - 1) < 1e-9 for n in range(5, 31))):
        curve_bad.append("crackGrow 0→4 裂缝生长")
    if not (all(abs(c_at(n)["crackClose"]) < 1e-9 for n in range(0, 6))
            and strict_inc([r["crackClose"] for r in cv[5:10]])
            and all(abs(c_at(n)["crackClose"] - 1) < 1e-9 for n in range(9, 31))):
        curve_bad.append("crackClose 5→8 合拢")
    if not (strict_inc(col("stem")) and strict_inc(col("leaf"))):
        curve_bad.append("stem/leaf 0→30 全程递增")
    if not (all(abs(c_at(n)["headScale"]) < 1e-9 for n in range(0, 16))
            and abs(c_at(16)["headScale"] - 0.45) < 1e-9
            and strict_inc([r["headScale"] for r in cv[16:]])
            and abs(c_at(30)["headScale"] - 1) < 1e-9):
        curve_bad.append("headScale 0–15 不存在、16 起 0.45→30 递增到 1")
    if not (all(abs(c_at(n)["open"]) < 1e-9 for n in range(0, 23))
            and strict_inc([r["open"] for r in cv[22:31]])
            and abs(c_at(30)["open"] - 1) < 1e-9):
        curve_bad.append("open 22 前紧闭、22→30 递增到 1")
    if not (all(abs(c_at(n)["motes"]) < 1e-9 for n in range(0, 23))
            and abs(c_at(23)["motes"] - 0.45) < 1e-9
            and strict_inc([r["motes"] for r in cv[22:31]])
            and abs(c_at(30)["motes"] - 1) < 1e-9
            and max(abs(col("motes")[i + 1] - col("motes")[i]) for i in range(23, 30)) <= 0.25):
        curve_bad.append("motes 0–22 恒 0、23 起 0.45→30 渐强到 1（23→30 单步 ≤0.25）")
    if not (strict_inc(col("tension")) and strict_inc([r["coreFull"] for r in cv[5:]])
            and strict_inc(col("light"))
            and all(abs(c_at(n)["glow"]) < 1e-9 for n in range(0, 6)) and strict_inc([r["glow"] for r in cv[5:]])):
        curve_bad.append("tension/coreFull/light/glow 递进")
    if not (all(abs(c_at(n)["cotylEmerge"]) < 1e-9 for n in range(0, 5))
            and strict_inc([r["cotylEmerge"] for r in cv[4:7]])
            and all(abs(c_at(n)["cotylEmerge"] - 1) < 1e-9 for n in range(6, 31))):
        curve_bad.append("cotylEmerge 4.2→5.2 出土")
    if not (all(abs(c_at(n)["cotylMature"]) < 1e-9 for n in range(0, 9))
            and strict_inc([r["cotylMature"] for r in cv[8:28]])
            and all(abs(c_at(n)["cotylMature"] - 1) < 1e-9 for n in range(27, 31))):
        curve_bad.append("cotylMature 8→27 递增到 1（之后恒 1）")
    if not (all(abs(c_at(n)["late"]) < 1e-9 for n in range(0, 28)) and strict_inc([r["late"] for r in cv[27:31]])
            and abs(c_at(30)["late"] - 1) < 1e-9):
        curve_bad.append("late 27→30 终端舒展")
    G = col("G")
    if not (strict_dec(G[:28]) and strict_inc(G[27:]) and abs(G[0] - 3.30) < 1e-6
            and 1.03 <= G[30] / G[27] <= 1.05):
        curve_bad.append(f"镜头 0→27 拉远、27→30 轻推 3–5%（G0={G[0]} G27={G[27]} G30={G[30]}）")
    check(
        "growthAt 曲线：关键帧 0/5/8/16/23/27/30 落点正确、分段单调、27→30 末端舒展（开放/张力/花心/柔光/光尘/镜头推近约 4%）",
        not curve_bad,
        "; ".join(curve_bad),
    )
    # 每加 1 点养分都有可见变化（相邻整数无死区）：镜头 G 每一步都变（且单步不超过 0.12，无跳变）
    g_steps = [abs(G[i + 1] - G[i]) for i in range(30)]
    check(
        "0→30 连续无死区：每个整数养分相邻步进镜头 G 都在变化（无平台期），单步 |ΔG| ≤ 0.12 无跳变",
        all(d > 0.004 for d in g_steps) and max(g_steps) <= 0.12,
        f"minStep={min(g_steps):.4f} maxStep={max(g_steps):.4f}",
    )
    # 关键段：step 变化量有界（无突变）
    jump_bad = []
    for key, lim in (("open", 0.25), ("late", 0.50), ("glow", 0.22),
                     ("light", 0.08), ("tension", 0.10), ("coreFull", 0.14)):
        vals = col(key)
        mx = max(abs(vals[i + 1] - vals[i]) for i in range(30))
        if mx > lim:
            jump_bad.append(f"{key} maxStep={mx:.4f}>{lim}")
    hs_steps = [abs(cv[i + 1]["headScale"] - cv[i]["headScale"]) for i in range(16, 30)]
    if max(hs_steps) > 0.15 or abs(cv[16]["headScale"] - cv[15]["headScale"] - 0.45) > 1e-9:
        jump_bad.append(f"headScale 16 起 0.45 单步接管/后续单步≤0.15 max={max(hs_steps):.4f}")
    check("growthAt 各段单步变化有界（无突然跳变）", not jump_bad, "; ".join(jump_bad))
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

    # 5 种花养分档位打开花房：植株不越出舞台、无横向滚动、信息区在视口内
    # 玫瑰全量 9 档（0/5/8/16/22/23/25/27/30，配合第 14 节 0→30 连续扫描）；
    # 其余 4 种取 5 个关键形态档（种子/出芽/花苞/初开/盛开）——全量 45 档会把本用例顶过 runner 300s 超时。
    FULL_SWEEP_KEYS = (0, 5, 8, 16, 22, 23, 25, 27, 30)
    COMMON_SWEEP_KEYS = (0, 5, 15, 16, 23, 30)
    PROF_JS = r"""() => {
      const stage = document.querySelector('.bloom-stage');
      const svg = stage && stage.querySelector('.bloom-stage__svg');
      if (!svg) return null;
      const q = (s) => svg.querySelector(s);
      const disp = (id) => { const el = q('#' + id); return el ? (el.getAttribute('display') || '') : null; };
      const leaves = [...svg.querySelectorAll('#bl-leaves .bl-leaf, #bl-leaves .bl-leaflet')];
      const firstDs = [...new Set(leaves.map((l) => { const p = l.querySelector('path'); return p ? (p.getAttribute('d') || '') : ''; }))];
      const leafPaths = leaves.map((l) => l.querySelectorAll('path').length);
      const petGroup = q('#bl-petioles');
      const layerCls = ['bl-leaf__outline', 'bl-leaf__base', 'bl-leaf__lo', 'bl-leaf__light', 'bl-leaf__midrib'];
      const layerBad = [];
      for (const l of leaves) {
        const kids = [...l.children];
        for (const cls of layerCls) {
          const els = kids.filter((c) => (c.getAttribute('class') || '') === cls);
          if (els.length !== 1) layerBad.push(cls + '=' + els.length);
          else if ((els[0].getAttribute('data-layer') || '') !== cls.replace('bl-leaf__', '')) layerBad.push(cls + ':layer');
        }
        if (kids.some((c) => (c.getAttribute('class') || '').indexOf('bl-leaf__') === 0 && !layerCls.includes(c.getAttribute('class')))) layerBad.push('extra');
      }
      const l0 = leaves[0] || null;
      const lightEl = l0 ? l0.querySelector('.bl-leaf__light') : null;
      const midEl = l0 ? l0.querySelector('.bl-leaf__midrib') : null;
      return {
        hasCotyl: !!q('#bl-cotyl'),
        cotylDisplay: disp('bl-cotyl'),
        hasTip: !!q('#bl-tip'),
        tipDisplay: disp('bl-tip'),
        hasSpear: !!q('#bl-spear'),
        spearDisplay: disp('bl-spear'),
        flowerDisplay: disp('bl-flower'),
        leafClass: leaves.length ? (leaves[0].getAttribute('class') || '') : '',
        leafCount: leaves.length,
        leafletCount: svg.querySelectorAll('#bl-leaves .bl-leaflet').length,
        leafShapeDs: firstDs,
        leafPathCounts: [...new Set(leafPaths)],
        leafHostCount: leaves.length,
        layerBad,
        lightFill: lightEl ? lightEl.getAttribute('fill') : null,
        lightStroke: lightEl ? lightEl.getAttribute('stroke') : null,
        midFill: midEl ? midEl.getAttribute('fill') : null,
        midD: midEl ? (midEl.getAttribute('d') || '') : '',
        hasOldVein: l0 ? !!l0.querySelector('.bl-leaf__veins, .bl-leaf__vein, .bl-leaf__gloss') : false,
        petioleNodes: petGroup ? petGroup.children.length : 0,
        petiolePaths: svg.querySelectorAll('#bl-petioles path').length,
        thorns: svg.querySelectorAll('#bl-thorns .bl-thorn').length,
        thornsShown: [...svg.querySelectorAll('#bl-thorns .bl-thorn')].filter((g) => (g.getAttribute('display') || '') !== 'none').length,
      };
    }"""
    stage_problems = []
    prof_obs = {}
    for sid in SPECIES_ORDER:
        name = SPECIES_META[sid][0]
        before_count = len(stage_problems)
        keys = FULL_SWEEP_KEYS if sid == "rose" else COMMON_SWEEP_KEYS
        # 每种花只开/关花房一次：花房打开期间改库 + refreshBloomState 会原位重建植株（syncStage → rebuildPlant），
        # 保留多档覆盖的同时省掉关闭等待（总时长需留在 runner 300s 超时内）。
        set_planted(sid, keys[0], 0, True)
        refresh_bloom(page)
        wait_entry(page, lambda e, s=sid: e["species"] == s, f"入口切到 {name}")
        open_stage(page)
        for nutrients in keys:
            if nutrients != keys[0]:
                set_planted(sid, nutrients, 0, True)
                refresh_bloom(page)
            wait_stage(page, lambda s, n=nutrients: s["g"] == f"{min(1.0, n / 30):.3f}" and s["plantAria"] == f"一株正在生长的{name}", f"{name} g={nutrients}")
            m = page.evaluate(STAGE_METRICS_JS)
            max_ov = max(m["overflow"].values()) if m else 999
            ok = (
                m is not None and max_ov <= 1 and m["hScroll"] <= 0
                and m["infoWithin"] and m["resWithin"]
                and m["solidOpacityBad"] == []
                and (nutrients != 30 or stage_snap(page)["bloomHintVisible"] is True)
            )
            if not ok:
                stage_problems.append(f"{sid}@{nutrients} metrics={m}")
            if nutrients == 5:
                prof_obs[sid] = {"at5": page.evaluate(PROF_JS)}
            elif nutrients == 15:
                prof_obs.setdefault(sid, {})["at15"] = page.evaluate(PROF_JS)
            elif nutrients == 16:
                prof_obs.setdefault(sid, {})["at16"] = page.evaluate(PROF_JS)
            elif nutrients == 23:
                prof_obs.setdefault(sid, {})["at23"] = page.evaluate(PROF_JS)
        close_stage(page)
        wait_entry(page, lambda e, s=sid: e["species"] == s, f"关闭后入口保持 {name}")
        check(
            f"{name} 花房视觉：{len(keys)} 个养分档（{'/'.join(map(str, keys))}）均不溢出舞台、无横向滚动、信息区与资源栏在视口内、实体无 0<opacity<1",
            len(stage_problems) == before_count,
            "; ".join(stage_problems[before_count:]),
        )
    # 5 种叶形 / 叶序 / 出芽方式 DOM 分化
    def layer_ok(o):
        return (
            o["layerBad"] == [] and o["leafHostCount"] > 0
            and o["lightFill"] == "url(#bl-leafHiG)" and o["lightStroke"] is None
            and o["midFill"] == "none" and o["midD"].count("Q") == 1
            and o["hasOldVein"] is False
        )
    pr_bad = []
    r5, r16, r23 = prof_obs["rose"]["at5"], prof_obs["rose"]["at16"], prof_obs["rose"]["at23"]
    # 玫瑰 15 养分（顶芽贴顶）由第 14 节 1→30 逐档 sweep 覆盖（这里玫瑰只开 9 档）
    if not (r16["leafletCount"] == 15 and "bl-leaflet--rose" in r16["leafClass"]
            and r16["thorns"] == 4 and r16["thornsShown"] == 3
            and r16["hasCotyl"] and r16["hasTip"] and not r16["hasSpear"]
            and r5["cotylDisplay"] == "inline" and r5["tipDisplay"] != "none" and r5["flowerDisplay"] == "none"
            and r16["cotylDisplay"] == "inline" and r16["tipDisplay"] == "none" and r16["flowerDisplay"] != "none"
            and r23["cotylDisplay"] == "inline" and r23["tipDisplay"] == "none" and r23["flowerDisplay"] != "none"
            and r16["layerBad"] == [] and r16["leafHostCount"] == 15
            and r16["lightFill"] == "url(#bl-leafHiG)" and r16["lightStroke"] is None
            and r16["midFill"] == "none" and r16["midD"].count("Q") == 1 and r16["hasOldVein"] is False):
        pr_bad.append(f"rose5={r5} rose16={r16} rose23={r23}")
    for sid in ("tulip", "lily"):
        o5, o15, o16, o23 = (prof_obs[sid]["at5"], prof_obs[sid]["at15"],
                             prof_obs[sid]["at16"], prof_obs[sid]["at23"])
        exp_nodes = {"tulip": 3, "lily": 8}[sid]
        exp_paths = {"tulip": 6, "lily": 5}[sid]  # 郁金香多一片抱茎小鞘
        if not (not o16["hasCotyl"] and o16["hasSpear"] and not o16["hasTip"]
                and ("bl-leaf bl-leaf--" + sid) == o16["leafClass"]
                and o16["leafCount"] == exp_nodes and o16["leafPathCounts"] == [exp_paths]
                and o16["petioleNodes"] == exp_nodes
                and o5["spearDisplay"] == "inline" and o5["flowerDisplay"] == "none"
                and o15["spearDisplay"] == "inline" and o15["flowerDisplay"] == "none"
                and o16["spearDisplay"] == "none" and o16["flowerDisplay"] != "none"
                and o23["spearDisplay"] == "none" and o23["flowerDisplay"] != "none"
                and layer_ok(o16)
                and (sid != "tulip" or o16["petiolePaths"] == 0)
                and (sid != "lily" or o16["petiolePaths"] == exp_nodes * 2)):
            pr_bad.append(f"{sid}5={o5} {sid}15={o15} {sid}16={o16} {sid}23={o23}")
    for sid, nodes in (("sunflower", 5), ("bellflower", 7)):
        o5, o15, o16, o23 = (prof_obs[sid]["at5"], prof_obs[sid]["at15"],
                             prof_obs[sid]["at16"], prof_obs[sid]["at23"])
        if not (o16["hasCotyl"] and o16["hasTip"] and not o16["hasSpear"]
                and ("bl-leaf bl-leaf--" + sid) == o16["leafClass"]
                and o16["leafCount"] == nodes and o16["leafPathCounts"] == [5]
                and o16["petioleNodes"] == nodes and o16["petiolePaths"] == nodes * 2
                and o5["cotylDisplay"] == "inline" and o5["tipDisplay"] != "none" and o5["flowerDisplay"] == "none"
                and o15["cotylDisplay"] == "inline" and o15["tipDisplay"] != "none" and o15["flowerDisplay"] == "none"
                and o16["cotylDisplay"] == "inline" and o16["tipDisplay"] == "none" and o16["flowerDisplay"] != "none"
                and o23["cotylDisplay"] == "inline" and o23["tipDisplay"] == "none" and o23["flowerDisplay"] != "none"
                and layer_ok(o16)):
            pr_bad.append(f"{sid}5={o5} {sid}15={o15} {sid}16={o16} {sid}23={o23}")
    shape_sets = {sid: tuple(sorted(prof_obs[sid]["at16"]["leafShapeDs"])) for sid in SPECIES_ORDER}
    check(
        "5 种叶形 DOM 分化与叶片五层稳定钩子：玫瑰羽状复叶（5 节×3 小叶+4 刺）/郁金香宽带抱茎叶（3 叶 6 路径+无叶柄）/百合螺旋细长叶（8 叶）/向日葵互生（5 叶）/桔梗近对生（7 叶）；每片叶 outline/base/lo/light/midrib 各一、light 无描边 url(#bl-leafHiG)、midrib 单条曲线且 fill=none、无旧 gloss/veins；单/双子叶出芽分离且顶芽/卷叶尖 5→15 贴茎顶、16 花苞实体接手、双子叶两片子叶永久保留",
        not pr_bad and len(set(shape_sets.values())) == 5 and all(len(v) >= 1 for v in shape_sets.values()),
        "; ".join(pr_bad) + " shapes=" + str({k: len(v) for k, v in shape_sets.items()}),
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
    wind1 = page_fx.evaluate("() => document.querySelector('#bl-stemFill').getAttribute('d')")
    page_fx.wait_for_timeout(350)
    wind2 = page_fx.evaluate("() => document.querySelector('#bl-stemFill').getAttribute('d')")
    check("FX 开启：花房 rAF 风动在跑（两次采样茎路径不同）", wind1 is not None and wind2 is not None and wind1 != wind2, f"{wind1} vs {wind2}")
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
    # 化肥特效（金色主颗粒 + 6 金粒 + 2 金环 + 星点）；同一阶段（16→19）不跨阶段 ⇒ 不额外出 glow
    page_fx.evaluate("() => { window.__fxLog = []; }")
    rpc_before = rpc_count(page_fx, "bloom_feed")
    page_fx.locator('.bloom-stage__resbtn[data-res="fertilizer"]').click()
    wait_rpc(page_fx, "bloom_feed", rpc_before)
    wait_state(page_fx, lambda s: s["state"]["nutrients"] == 19 and s["wallet"]["fertilizer"] == 4, "FX 化肥后 19 养分")
    fert_fx = wait_until(
        page_fx,
        lambda: all(("bloom-fx--" + k) in fx_log(page_fx) for k in ("goldmain", "grain", "goldring", "spark")),
        timeout_ms=2000, desc="化肥特效元素出现",
    )
    fx_log_now = fx_log(page_fx)
    grain_n = fx_log_now.count("bloom-fx--grain")
    ring_n = fx_log_now.count("bloom-fx--goldring")
    spark_n = fx_log_now.count("bloom-fx--spark")
    check(
        "FX 开启：化肥浇灌生成 金色主颗粒 + 6 金粒 + 2 金环 + 星点 特效元素（同阶段无 glow），最终 g 平滑到 0.633",
        fert_fx and grain_n == 6 and ring_n == 2 and spark_n >= 4
        and "bloom-fx--goldmain" in fx_log_now and "bloom-fx--glow" not in fx_log_now
        and wait_stage(page_fx, lambda s: s["g"] == "0.633", "FX g=0.633", timeout_ms=5000),
        str(fx_log_now[:24]),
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
    t1 = page_rm.evaluate("() => document.querySelector('#bl-stemFill').getAttribute('d')")
    page_rm.wait_for_timeout(350)
    t2 = page_rm.evaluate("() => document.querySelector('#bl-stemFill').getAttribute('d')")
    check("reduced-motion：花房无 rAF 风动（两次采样茎路径相同）", t1 is not None and t1 == t2, f"{t1} vs {t2}")
    # reduced-motion 下赏花：静态盛开图，重播直接终态、不轻摆
    book_rm = open_book(page_rm)
    check(
        "reduced-motion：花谱 5 张已盛开卡（彩色盛开图 + 已盛开 + 首次盛开日期）",
        book_rm["open"] is True
        and sum(1 for c in book_rm["cards"]
                if c["status"] == "bloomed" and c["artBloom"] is True and c["statusText"] == "已盛开"
                and c["date"].startswith("首次盛开 ")) == 5,
        str(book_rm["cards"][:1]),
    )
    v_rm = open_showcase(page_rm, "rose")
    install_view_observer(page_rm)
    h_rm1 = v_rm["headTransform"]
    page_rm.locator('[data-role="viewReplay"]').click()
    page_rm.wait_for_timeout(260)
    v_rm2 = view_snap(page_rm)
    vl_rm = view_log(page_rm)
    page_rm.wait_for_timeout(220)
    h_rm2 = view_snap(page_rm)["headTransform"]
    check(
        "reduced-motion：赏花打开即终态，「再看一次盛开」直接落终态（无 playing、无多帧、无轻摆）",
        v_rm["shown"] is True and v_rm["open"] == "1.000" and v_rm["state"] == "bloom"
        and v_rm2["open"] == "1.000" and v_rm2["state"] == "bloom"
        and all(e["open"] == "1.000" and e["state"] != "playing" for e in vl_rm)
        and h_rm1 == h_rm2 == v_rm2["headTransform"],
        f"v1={v_rm} v2={v_rm2} log={vl_rm}",
    )
    close_showcase(page_rm)
    close_book(page_rm)
    ctx_rm.close()

    print("== 13. 测试包真实通道：保留 html.e2e-stable 仅开 FX（花房动效生效、顶栏仍静止）==", flush=True)
    set_planted("rose", 15, 0, False, water=3, fertilizer=3)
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
    tw1 = page_te.evaluate("() => document.querySelector('#bl-stemFill').getAttribute('d')")
    page_te.wait_for_timeout(350)
    tw2 = page_te.evaluate("() => document.querySelector('#bl-stemFill').getAttribute('d')")
    check(
        "测试包真实通道：e2e-stable 下花房仍挂 bloom-stage--motion、rAF 风动在跑（茎路径两次采样不同）",
        te_st["motion"] is True and tw1 is not None and tw2 is not None and tw1 != tw2,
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
    install_g_timer(page_te)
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
    wait_stage(page_te, lambda s: s["g"] == "0.533", "测试包真实通道 g 平滑到 0.533", timeout_ms=9000)
    wait_entry(page_te, lambda e: e["stage"] == "bud", "测试包真实通道顶栏切花苞")
    te_gl = g_log(page_te)
    te_st = stage_snap(page_te)
    te_en = entry_snap(page_te)
    te_fx = fx_log(page_te)
    te_spring1, te_n1 = spring_duration(g_times(page_te))
    te_nums = [float(v) for v in te_gl]
    te_mono = all(te_nums[i + 1] >= te_nums[i] - 1e-9 for i in range(len(te_nums) - 1))
    check(
        "测试包真实通道：浇灌有平滑中间帧（g_log 多值且单调）、跨阶段出 glow、文案/进度同步、顶栏直接换形态不做叠化",
        len(te_gl) >= 3 and te_gl[-1] == "0.533" and te_mono
        and "bloom-fx--glow" in te_fx and te_st["copy"] == STAGE_COPY[3]
        and te_st["progressLabel"] == "养分 16 / 30" and te_st["progressNow"] == "16"
        and te_en["stage"] == "bud" and te_en["layers"] == 0
        and page_te.evaluate("() => window.__entryLayerMax || 0") == 0,
        f"gLog={te_gl[:10]} fx={te_fx[:12]} stage={te_st['copy']} entry={te_en}",
    )
    check(
        "测试包真实通道：浇水 +1 自适应弹簧过渡约 0.8–1.0s（实测 0.65–1.15s 窗口、采样充足）",
        te_spring1 is not None and 0.65 <= te_spring1 <= 1.15 and te_n1 >= 6,
        f"spring={te_spring1}s samples={te_n1}",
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
    wait_stage(page_te, lambda s: s["g"] == "0.567", "测试包真实通道 g 平滑到 0.567", timeout_ms=9000)
    te_st2 = stage_snap(page_te)
    check(
        "测试包真实通道：花没有跨阶段（16→17）也有 drop/ripple 轻量动效、无 glow，进度即时 17/30",
        same_fx and "bloom-fx--glow" not in fx_log(page_te)
        and te_st2["copy"] == STAGE_COPY[3] and te_st2["progressLabel"] == "养分 17 / 30"
        and te_st2["progressNow"] == "17" and te_st2["motion"] is True,
        f"fx={fx_log(page_te)[:10]} stage={te_st2}",
    )
    # 化肥 17→20（同阶段）：金色主颗粒 + 6 金粒 + 2 金环 + 6 星点，无 glow；+3 弹簧约 1.1–1.3s
    page_te.evaluate("() => { window.__fxLog = []; }")
    install_g_observer(page_te)
    install_g_timer(page_te)
    rpc_before = rpc_count(page_te, "bloom_feed")
    page_te.locator('.bloom-stage__resbtn[data-res="fertilizer"]').click()
    wait_rpc(page_te, "bloom_feed", rpc_before)
    live_fert = wait_until(
        page_te,
        lambda: page_te.evaluate("() => !!document.querySelector('.bloom-fx--goldmain')"),
        timeout_ms=2500, desc="测试包真实通道金色主颗粒出现",
    )
    fert_css = page_te.evaluate("""() => {
      const inv = (sel) => [...document.querySelectorAll(sel)].map((el) => {
        const s = getComputedStyle(el);
        return {
          anim: s.animationName, dur: s.animationDuration, delay: s.animationDelay,
          count: s.animationIterationCount, fill: s.animationFillMode,
          w: Math.round(parseFloat(s.width) * 10) / 10, h: Math.round(parseFloat(s.height) * 10) / 10,
          sx: el.style.getPropertyValue('--fx-sx'), sy: el.style.getPropertyValue('--fx-sy'),
          mx: el.style.getPropertyValue('--fx-mx'), my: el.style.getPropertyValue('--fx-my'),
          x: el.style.getPropertyValue('--fx-x'), y: el.style.getPropertyValue('--fx-y'),
          dx: el.style.getPropertyValue('--fx-dx'), dy: el.style.getPropertyValue('--fx-dy'),
        };
      });
      return {
        main: inv('.bloom-fx--goldmain'), grains: inv('.bloom-fx--grain'),
        rings: inv('.bloom-fx--goldring'), sparks: inv('.bloom-fx--spark'),
      };
    }""")
    main_ok = (
        len(fert_css["main"]) == 1 and fert_css["main"][0]["anim"] == "bloom-fx-goldmain"
        and fert_css["main"][0]["dur"] == "0.7s" and fert_css["main"][0]["count"] == "1"
        and fert_css["main"][0]["fill"] == "forwards"
        and fert_css["main"][0]["x"].endswith("px") and fert_css["main"][0]["y"].endswith("px")
        and abs(fert_css["main"][0]["w"] - 15) <= 0.5 and abs(fert_css["main"][0]["h"] - 15) <= 0.5
    )
    grains = fert_css["grains"]
    grains_ok = (
        len(grains) == 6
        and all(g["anim"] == "bloom-fx-grain" and g["count"] == "1" and g["fill"] == "forwards" for g in grains)
        and len({g["w"] for g in grains}) >= 4
        and len({g["delay"] for g in grains}) >= 4
        and len({(g["sx"], g["sy"]) for g in grains}) == 6
        and len({(g["mx"], g["my"]) for g in grains}) >= 4
        and all(g["sx"].endswith("px") and g["sy"].endswith("px") for g in grains)
        and all(float(g["sy"].rstrip("px")) < -80 for g in grains)
        and all(abs(float(g["sx"].rstrip("px"))) > 10 for g in grains)
    )
    rings = fert_css["rings"]
    rings_ok = (
        len(rings) == 2
        and all(r["anim"] == "bloom-fx-goldring" and r["count"] == "1" and r["fill"] == "forwards" for r in rings)
        and rings[0]["w"] != rings[1]["w"] and rings[0]["delay"] != rings[1]["delay"]
        and rings[0]["dur"] != rings[1]["dur"]
    )
    sparks = fert_css["sparks"]
    sparks_ok = (
        len(sparks) == 6
        and all(s["anim"] == "bloom-fx-spark" and s["count"] == "1" and s["fill"] == "forwards" for s in sparks)
        and len({s["dx"] for s in sparks}) == 6 and len({s["w"] for s in sparks}) == 6
        and len({s["delay"] for s in sparks}) == 6
    )
    check(
        "测试包真实通道：施肥 FX inventory＝1 颗 15px 金色主颗粒（bloom-fx-goldmain 0.7s）+ 6 颗金粒（大小/延迟/起点弧线各异，非横排）+ 2 个金环（大小/延迟/时长不同）+ 6 星点",
        live_fert and main_ok and grains_ok and rings_ok and sparks_ok,
        f"main={fert_css['main'][:1]} grains={[(g['w'], g['delay'], g['sx'], g['sy'], g['mx'], g['my']) for g in grains]} rings={[(r['w'], r['delay'], r['dur']) for r in rings]} sparks={[(s['dx'], s['w'], s['delay']) for s in sparks]}",
    )
    wait_state(page_te, lambda s: s["state"]["nutrients"] == 20 and s["wallet"]["fertilizer"] == 2, "测试包真实通道化肥后 20 养分")
    wait_stage(page_te, lambda s: s["g"] == "0.667", "测试包真实通道 g 平滑到 0.667", timeout_ms=9000)
    te_gl3 = g_log(page_te)
    te_spring3, te_n3 = spring_duration(g_times(page_te))
    te_nums3 = [float(v) for v in te_gl3]
    te_mono3 = all(te_nums3[i + 1] >= te_nums3[i] - 1e-9 for i in range(len(te_nums3) - 1))
    check(
        "测试包真实通道：化肥 +3 自适应弹簧过渡约 1.1–1.3s（实测 0.95–1.55s 窗口、多帧单调）、同阶段无 glow",
        te_spring3 is not None and 0.95 <= te_spring3 <= 1.55 and te_n3 >= 10 and te_mono3
        and te_gl3[-1] == "0.667" and "bloom-fx--glow" not in fx_log(page_te)
        and stage_snap(page_te)["progressLabel"] == "养分 20 / 30" and stage_snap(page_te)["progressNow"] == "20",
        f"spring={te_spring3}s samples={te_n3} mono={te_mono3} gLog={te_gl3[:8]}..{te_gl3[-2:]}",
    )
    # 化肥 20→23 跨阶段（16–22 → 23–26 文案/开瓣）：金色主颗粒 + 跨阶段 glow 保留，花瓣开始舒展
    page_te.evaluate("() => { window.__fxLog = []; }")
    rpc_before = rpc_count(page_te, "bloom_feed")
    page_te.locator('.bloom-stage__resbtn[data-res="fertilizer"]').click()
    wait_rpc(page_te, "bloom_feed", rpc_before)
    wait_state(page_te, lambda s: s["state"]["nutrients"] == 23 and s["wallet"]["fertilizer"] == 1, "测试包真实通道化肥后 23 养分")
    cross_seen = wait_until(
        page_te,
        lambda: "bloom-fx--goldmain" in fx_log(page_te) and "bloom-fx--glow" in fx_log(page_te),
        timeout_ms=2500, desc="跨阶段施肥金色主颗粒 + 花头 glow",
    )
    wait_stage(page_te, lambda s: s["g"] == "0.767", "测试包真实通道 g 平滑到 0.767", timeout_ms=9000)
    m23 = page_te.evaluate(SWEEP_METRICS_JS)
    te_st23 = stage_snap(page_te)
    check(
        "测试包真实通道：施肥 20→23 跨阶段保留花头 glow，金色主颗粒仍在，开瓣启动（闭合花苞壳直接实体隐藏、无半透明残影、文案切「花瓣慢慢舒开」）",
        cross_seen and m23 is not None and m23["shellDisplay"] == "none"
        and m23["shellOpacity"] is None and m23["solidOpacityBad"] == []
        and m23["flowerDisplay"] != "none"
        and te_st23["copy"] == STAGE_COPY[4]
        and te_st23["progressLabel"] == "养分 23 / 30" and te_st23["progressNow"] == "23",
        f"fx={fx_log(page_te)[:20]} shell={m23 and (m23.get('shellDisplay'), m23.get('shellOpacity'))} copy={te_st23['copy']}",
    )
    # 赏花弹层（真实通道·保留 e2e-stable）：白名单过渡放行；「再看一次盛开」多帧重播可反复播放
    book_te = open_book(page_te)
    check(
        "测试包真实通道：花谱 5 张已盛开卡（彩色盛开图 + 已盛开 + 首次盛开日期）",
        book_te["open"] is True
        and sum(1 for c in book_te["cards"]
                if c["status"] == "bloomed" and c["artBloom"] is True and c["statusText"] == "已盛开"
                and c["date"].startswith("首次盛开 ")) == 5,
        str(book_te["cards"][:1]),
    )
    v_te = open_showcase(page_te, "rose")
    te_view_css = page_te.evaluate("""() => {
      const g = (sel) => {
        const el = document.querySelector(sel);
        if (!el) return null;
        const s = getComputedStyle(el);
        return { prop: s.transitionProperty, dur: s.transitionDuration, anim: s.animationName };
      };
      return { view: g('.bloom-view'), card: g('.bloom-view__card'), back: g('.bloom-book__back'), book: g('.bloom-book') };
    }""")
    check(
        "测试包真实通道：赏花弹层白名单过渡放行（.bloom-view opacity 0.2s / .bloom-view__card transform+opacity 0.28s,0.22s）；非白名单元素仍冻帧（transition none / animation none）",
        te_view_css["view"]["prop"] == "opacity" and te_view_css["view"]["dur"] == "0.2s"
        and te_view_css["card"]["prop"] == "transform, opacity"
        and te_view_css["card"]["dur"] == "0.28s, 0.22s"
        and te_view_css["book"]["prop"] == "opacity" and te_view_css["book"]["dur"] == "0.2s"
        and te_view_css["back"]["prop"] == "none" and te_view_css["back"]["anim"] == "none",
        str(te_view_css),
    )
    check(
        "测试包真实通道：赏花弹层打开即盛开终态（玫瑰 / 花语 / 首次盛开 / 不重叠 / bv- 独立 id 无冲突）",
        v_te["shown"] is True and v_te["species"] == "rose" and v_te["name"] == "玫瑰"
        and v_te["lang"] == "花语 · 偏爱 · 爱" and v_te["date"].startswith("首次盛开 ")
        and v_te["replayText"] == "再看一次盛开" and v_te["noOverlap"] is True and v_te["cardWithin"] is True
        and v_te["open"] == "1.000" and v_te["state"] == "bloom"
        and v_te["nonBvIdCount"] == 0 and v_te["dupIdCount"] == 0
        and v_te["haloOpacity"] is not None and v_te["haloOpacity"] > 0.3,
        str(v_te),
    )
    install_view_observer(page_te)
    page_te.locator('[data-role="viewReplay"]').click()
    early_v = wait_until(
        page_te,
        lambda: (view_snap(page_te) or {}).get("state") == "playing" and float((view_snap(page_te) or {}).get("open") or "1") < 0.5,
        timeout_ms=1500, desc="重播回到花苞阶段",
    )
    mid_v = wait_view(
        page_te,
        lambda v: v["state"] == "playing" and 0.25 <= float(v["open"]) <= 0.98,
        "重播半开中间帧", timeout_ms=2500,
    )
    wait_view(page_te, lambda v: v["state"] == "bloom" and v["open"] == "1.000", "重播回到盛开终态", timeout_ms=6000)
    # 盛开终态后独立采样轻摆（与 open 变化解耦）
    sway1 = view_snap(page_te)["headTransform"]
    page_te.wait_for_timeout(220)
    sway2 = view_snap(page_te)["headTransform"]
    log1 = view_log(page_te)
    play1 = [e for e in log1 if e["state"] == "playing"]
    opens1 = [float(e["open"]) for e in play1]
    check(
        "测试包真实通道：赏花「再看一次盛开」多帧重播（花苞 open<0.2 → 多帧递增 → 1.000；playing → bloom；轻摆/柔光在动）",
        early_v and len({e["open"] for e in play1}) >= 6
        and any(v < 0.2 for v in opens1) and any(0.3 < v < 0.95 for v in opens1)
        and log1[0]["state"] == "bloom" and "playing" in [e["state"] for e in log1]
        and log1[-1]["state"] == "bloom" and log1[-1]["open"] == "1.000"
        and mid_v.get("shown") is True and float(mid_v.get("open") or "1") < 1.0
        and sway1 != sway2,
        f"playFrames={len(play1)} opens={opens1[:6]}..{opens1[-3:]} log1={log1[:5]}..{log1[-2:]} mid={mid_v.get('open')} sway={sway1} vs {sway2}",
    )
    install_view_observer(page_te)
    page_te.locator('[data-role="viewReplay"]').click()
    early_v2 = wait_until(
        page_te,
        lambda: (view_snap(page_te) or {}).get("state") == "playing" and float((view_snap(page_te) or {}).get("open") or "1") < 0.5,
        timeout_ms=1500, desc="第二次重播回到花苞阶段",
    )
    wait_view(page_te, lambda v: v["state"] == "bloom" and v["open"] == "1.000", "第二次重播回到盛开终态", timeout_ms=6000)
    log2 = view_log(page_te)
    play2 = [e for e in log2 if e["state"] == "playing"]
    check(
        "测试包真实通道：赏花「再看一次盛开」可反复播放（第二次仍多帧 playing → bloom → 1.000）",
        early_v2 and len({e["open"] for e in play2}) >= 6
        and log2[-1]["state"] == "bloom" and log2[-1]["open"] == "1.000",
        f"playFrames={len(play2)} log2={log2[:4]}..{log2[-2:]}",
    )
    close_showcase(page_te)
    close_book(page_te)
    # 土屑一次性特效（真实动效通道）：重置到 4 养分，真实浇水 4→5 跨过破土阈值 n≈4.4
    set_planted("rose", 4, 0, False, water=3, fertilizer=3)
    refresh_bloom(page_te)
    wait_entry(page_te, lambda e: e["species"] == "rose" and e["stage"] == "seed", "土屑前置入口玫瑰种子")
    wait_stage(page_te, lambda s: s["g"] == "0.133" and s["motion"] is True, "土屑前置 g=0.133 动效通道")
    pre_crumbs = page_te.evaluate("""() => [...document.querySelectorAll('#bl-crumbs .bl-crumb')].map((g) => {
      const p = g.querySelector('path');
      return {
        d: g.getAttribute('display') || '', tr: g.getAttribute('transform') || '',
        op: g.getAttribute('opacity'), pop: p ? p.getAttribute('opacity') : null,
      };
    })""")
    check(
        "土屑前置：4 个 .bl-crumb 全部 display:none、无 opacity 属性（降级/静态/重绘不显示土屑）",
        len(pre_crumbs) == 4 and all(c["d"] == "none" and c["op"] is None and c["pop"] is None for c in pre_crumbs),
        str(pre_crumbs),
    )
    page_te.evaluate(CRUMB_SAMPLER_JS, 2600)
    rpc_before = rpc_count(page_te, "bloom_feed")
    page_te.locator('.bloom-stage__resbtn[data-res="water"]').click()
    wait_rpc(page_te, "bloom_feed", rpc_before)
    wait_state(page_te, lambda s: s["state"]["nutrients"] == 5 and s["wallet"]["water"] == 2, "土屑触发后 5 养分")
    page_te.wait_for_function("() => window.__crumbRun === false", timeout=5000)
    cs = page_te.evaluate("() => window.__crumbSamples.slice()")
    crumb_bad = []
    vis_rows = [r for r in cs if r["any"]]
    if len(cs) < 10 or not vis_rows:
        crumb_bad.append(f"无任何土屑可见帧 samples={len(cs)}")
    else:
        if max(sum(1 for c in r["c"] if c["d"] != "none") for r in cs) != 4:
            crumb_bad.append("4 块土屑未同时可见")
        if any(c["op"] is not None or c["pop"] is not None for r in cs for c in r["c"]):
            crumb_bad.append("土屑带 opacity 属性（应全程实色）")
        vis_cells = [c for r in cs for c in r["c"] if c["d"] != "none"]
        if any(c["fill"] in ("", "none") or c["fill"].startswith("url(") for c in vis_cells):
            crumb_bad.append("土屑填充非实色")
        Gc = vis_rows[0]["g"] or 3.0
        for i in range(4):
            vs = [r for r in cs if r["c"][i]["d"] != "none"]
            if len(vs) < 3:
                crumb_bad.append(f"crumb{i} 可见帧过少 {len(vs)}")
                continue
            ys = [r["c"][i]["y"] for r in vs]
            rots = [r["c"][i]["rot"] for r in vs]
            scs = [r["c"][i]["sc"] for r in vs]
            y0, ymin, ylast = ys[0], min(ys), ys[-1]
            lift = y0 - ymin
            screen_lift = lift * Gc
            if not (3.2 <= lift <= 5.6 and 10.0 <= screen_lift <= 17.0):
                crumb_bad.append(f"crumb{i} 上升幅度 local={lift:.2f} screen={screen_lift:.2f}")
            if not (5.0 <= max(rots) - min(rots) <= 45.5):
                crumb_bad.append(f"crumb{i} 旋转 {max(rots) - min(rots):.1f}° 应 >0 且 ≤45°")
            if not (ylast - y0 >= 1.2 and max(ys) - ymin >= 2.5):
                crumb_bad.append(f"crumb{i} 未落回贴土面 y0={y0:.2f} ymin={ymin:.2f} ylast={ylast:.2f} max={max(ys):.2f}")
            if not (0.95 <= max(scs) <= 1.001 and scs[-1] <= 0.2):
                crumb_bad.append(f"crumb{i} 缩放应 1→0 缩没 max={max(scs):.3f} last={scs[-1]:.3f}")
        vis_dur = (vis_rows[-1]["t"] - vis_rows[0]["t"]) / 1000.0
        if not (1.1 <= vis_dur <= 1.5):
            crumb_bad.append(f"土屑总时长应约 1.2–1.5s 实测 {vis_dur:.2f}s")
        if cs[-1]["any"] or any(c["d"] != "none" for c in cs[-1]["c"]):
            crumb_bad.append("采样结束时仍有土屑")
    check(
        "土屑一次性特效（真实通道浇水 4→5 跨过 n≈4.4）：4 块实色土屑短弧上升约 10–16 画面 px、旋转 ≤45°、落回贴土面沉入缩到 0 后隐藏，全程无 opacity 属性，约 1.2–1.5s 后全部 display:none",
        not crumb_bad,
        "; ".join(crumb_bad[:8]) + f" samples={len(cs)} vis={len(vis_rows)}",
    )
    # 重绘不重复触发：同养分 refresh（Realtime 回声/重绘等价路径）后 600ms 内不得出现土屑
    page_te.evaluate(CRUMB_SAMPLER_JS, 600)
    refresh_bloom(page_te)
    page_te.wait_for_function("() => window.__crumbRun === false", timeout=3000)
    cs_re = page_te.evaluate("() => window.__crumbSamples.slice()")
    check(
        "土屑不重复触发：5 养分重绘/刷新（refreshBloomState）后 600ms 内无任何土屑显示",
        len(cs_re) >= 5 and not any(r["any"] for r in cs_re),
        f"samples={len(cs_re)} any={sum(1 for r in cs_re if r['any'])}",
    )
    # 已达高养分重新打开花房不触发
    close_stage(page_te)
    set_planted("rose", 12, 0, False, water=3, fertilizer=3)
    refresh_bloom(page_te)
    wait_entry(page_te, lambda e: e["species"] == "rose", "高养分重开前置入口")
    open_stage(page_te)
    wait_stage(page_te, lambda s: s["g"] == "0.400" and s["motion"] is True, "高养分重开 g=0.400 动效通道")
    page_te.evaluate(CRUMB_SAMPLER_JS, 700)
    page_te.wait_for_function("() => window.__crumbRun === false", timeout=3000)
    cs_hi = page_te.evaluate("() => window.__crumbSamples.slice()")
    check(
        "土屑不重复触发：12 养分重新打开花房（已达破土阈值）动效通道 700ms 内无任何土屑显示",
        len(cs_hi) >= 5 and not any(r["any"] for r in cs_hi),
        f"samples={len(cs_hi)} any={sum(1 for r in cs_hi if r['any'])}",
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
    # 未盛开剪影随当前植株真实养分取形态（seed / sprout / bud；bloom 映射 bud，不提前露彩色盛开图）
    sil_bad = []
    for n_sil, want_form in ((1, "seed"), (8, "sprout"), (22, "bud"), (30, "bud")):
        patch_state(nutrients=n_sil, fed=True, overflow=0)
        refresh_bloom(page_sw)
        target_g = f"{n_sil / 30:.3f}"
        wait_stage(page_sw, lambda s, tg=target_g: s["g"] == tg, f"剪影前置 {n_sil} 养分")
        b_sil = open_book(page_sw)
        cards_sil = [c for c in b_sil["cards"] if not c["blank"]]
        rc_sil = next((c for c in cards_sil if c["species"] == "rose"), None)
        if not (len(cards_sil) == 1 and rc_sil is not None
                and rc_sil["status"] == "growing" and rc_sil["statusText"] == "正在生长"
                and rc_sil["unopened"] is True and rc_sil["bloomed"] is False
                and rc_sil["artSilhouette"] is True and rc_sil["artBloom"] is False
                and rc_sil["artForm"] == want_form and rc_sil["artSvgForm"] == want_form
                and rc_sil["artSvgCount"] == 1 and "grayscale(1)" in rc_sil["artFilter"]
                and 0 < float(rc_sil["artOpacity"] or "1") <= 0.7
                and rc_sil["date"] == "" and rc_sil["count"] == ""
                and rc_sil["role"] == "" and rc_sil["pick"] == ""):
            sil_bad.append(f"n={n_sil} want={want_form} got={rc_sil}")
        close_book(page_sw)
    check(
        "未盛开花谱剪影随真实养分（未入谱但已施肥）：1→seed / 8→sprout / 22→bud / 30→bud（不提前显示彩色盛开图），状态「正在生长」，不可点",
        not sil_bad,
        "; ".join(sil_bad),
    )
    # 恢复 0 养分进入逐档点击，并采集 0 养分基准画面指标
    patch_state(nutrients=0, fed=False, overflow=0)
    refresh_bloom(page_sw)
    wait_stage(page_sw, lambda s: s["g"] == "0.000" and s["progressLabel"] == "养分 0 / 30" and s["water"] == "60", "剪影检查后归零")
    m0 = page_sw.evaluate(SWEEP_METRICS_JS)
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
        # 全程：植株实体可见、实体部件无 0<opacity<1、降级/静帧土屑恒隐藏、旧 cotylFall 已移除
        if m["plantDisplay"] == "none":
            visual_bad.append(f"n={n} 植株不应隐藏")
        if m["solidOpacityBad"]:
            visual_bad.append(f"n={n} 实体部件出现 0<opacity<1 {m['solidOpacityBad']}")
        if m["crumbsShown"] != 0:
            visual_bad.append(f"n={n} 降级/静帧土屑应隐藏 crumbs={m['crumbsShown']}")
        if m["cotylFallExists"]:
            visual_bad.append(f"n={n} 旧 cotylFall DOM 仍存在")
        # 种子：0–5 完整实色；5→7 两瓣实色下落沉入土堆（y 递增），8 起 display:none
        if n <= 7:
            if not (m["seedDisplay"] != "none" and m["seedOpacity"] is None):
                visual_bad.append(f"n={n} 种子应实色可见 seed={m['seedDisplay']}/{m['seedOpacity']}")
            if n <= 4:
                sl, sr = m["seedLNums"] or [], m["seedRNums"] or []
                if not (len(sl) >= 3 and len(sr) >= 3 and sl[0] < -0.1 and sr[0] > 0.1
                        and sl[2] < -0.5 and sr[2] > 0.5):
                    visual_bad.append(f"n={n} 裂壳两瓣应分开 seedL={sl} seedR={sr}")
            else:
                if not (len(m["seedLNums"]) >= 2 and len(m["seedRNums"]) >= 2):
                    visual_bad.append(f"n={n} 种壳位移缺失")
                elif n == 7 and not (m["seedLNums"][1] >= 12.0 and m["seedRNums"][1] >= 12.0):
                    visual_bad.append(f"n=7 种壳应已下落入土堆 y={m['seedLNums'][1]}/{m['seedRNums'][1]}")
        elif m["seedDisplay"] != "none":
            visual_bad.append(f"n={n} 种子应已退场 seed={m['seedDisplay']}")
        # 弧形裂缝：clip 在土堆轮廓内、只用 dashoffset；0 none，1–8 可见，9 起 none；无 opacity
        if m["crackClip"] != "url(#bl-moundClip)" or m["crackInside"] is not True:
            visual_bad.append(f"n={n} 裂缝应落在土堆 clip 内 clip={m['crackClip']} inside={m['crackInside']}")
        if m["crackOpacity"] is not None:
            visual_bad.append(f"n={n} 裂缝不应带 opacity={m['crackOpacity']}")
        if n == 0 or n >= 9:
            if m["crackDisplay"] != "none":
                visual_bad.append(f"n={n} 裂缝应隐藏 crack={m['crackDisplay']}")
        elif m["crackDisplay"] != "inline":
            visual_bad.append(f"n={n} 裂缝应可见 crack={m['crackDisplay']}")
        # 茎：0–2 尚未抽出（display:none），3 起 inline 实色；圆顶贝塞尔封口、顶端宽/中下宽 45–60%、高光不出圆顶
        if n <= 2:
            if m["stemDisplay"] != "none":
                visual_bad.append(f"n={n} 茎尚未抽出 stem={m['stemDisplay']}")
        elif m["stemDisplay"] == "none":
            visual_bad.append(f"n={n} 茎应可见")
        if m["stemOpacity"] is not None:
            visual_bad.append(f"n={n} 茎不应带 opacity={m['stemOpacity']}")
        if not (m["stemHasCap"] is True and m["stemRatio"] is not None and 0.45 <= m["stemRatio"] <= 0.60):
            visual_bad.append(f"n={n} 茎顶应圆头封顶且顶端/中下宽 45–60% cap={m['stemHasCap']} ratio={m['stemRatio']}")
        if n >= 3:
            if m["stemHiInside"] is not True:
                visual_bad.append(f"n={n} 茎高光应完全在茎体内（不穿出圆顶）")
            elif not (m["stemHiTopY"] is not None and m["stemYTop"] is not None and m["stemHiTopY"] > m["stemYTop"] + 0.05):
                visual_bad.append(f"n={n} 茎高光顶端应低于圆顶 stemHiTop={m['stemHiTopY']} stemTop={m['stemYTop']}")
        # 顶芽/卷叶尖：1–15 贴茎顶实性可见（随株高放大），16 起花苞实体接手 display:none
        if 1 <= n <= 15:
            if not (m["tipDisplay"] != "none" and m["tipOpacity"] is None):
                visual_bad.append(f"n={n} 顶芽应实色可见 tip={m['tipDisplay']}/{m['tipOpacity']}")
            tn = m["tipNums"] or []
            if len(tn) >= 4 and m["stemDisplay"] != "none":
                dy = tn[1] - (m["stemYTop"] or 0)
                if not (0.0 <= dy <= 3.5):
                    visual_bad.append(f"n={n} 顶芽基座应贴茎顶 dy={dy:.2f}")
        elif m["tipDisplay"] != "none":
            visual_bad.append(f"n={n} 花苞接手后顶芽应隐藏 tip={m['tipDisplay']}")
        if m["spearDisplay"] not in ("", "none"):
            visual_bad.append(f"n={n} 玫瑰不应出现单子叶卷叶尖 spear={m['spearDisplay']}")
        # 双子叶子叶：5–30 永久实色可见，嫩绿→成熟绿（不黄不褐），缩到约 65% 并向茎基靠拢
        if n <= 4:
            if m["cotylDisplay"] != "none":
                visual_bad.append(f"n={n} 子叶尚未出土 cotyl={m['cotylDisplay']}")
        else:
            if not (m["cotylDisplay"] != "none" and m["cotylOpacity"] is None):
                visual_bad.append(f"n={n} 子叶应实色常驻 cotyl={m['cotylDisplay']}/{m['cotylOpacity']}")
            fill = m["cotylFill"] or ""
            if n <= 8 and fill != "#8fb37c":
                visual_bad.append(f"n={n} 子叶应嫩绿 fill={fill}")
            elif n >= 27 and fill != "#6f9e66":
                visual_bad.append(f"n={n} 子叶应成熟绿 fill={fill}")
            if len(fill) == 7 and fill.startswith("#"):
                r0, g0, b0 = int(fill[1:3], 16), int(fill[3:5], 16), int(fill[5:7], 16)
                if not (g0 > r0 and g0 > b0):
                    visual_bad.append(f"n={n} 子叶应保持绿色（不黄不褐） fill={fill}")
        if n >= 12 and m["leafNodesShown"] < 1:
            visual_bad.append(f"n={n} 真叶应已萌发 leafNodesShown={m['leafNodesShown']}")
        # 花头/花托：n≤15 display:none；16 起实色完整可见；柔光仅 16 起
        if n <= 15:
            if m["flowerDisplay"] != "none":
                visual_bad.append(f"n={n} 花头不应出现 flowerDisplay={m['flowerDisplay']}")
            if m["flowerOpacity"] is not None:
                visual_bad.append(f"n={n} 花头不应带 opacity={m['flowerOpacity']}")
            if m["haloDisplay"] != "none":
                visual_bad.append(f"n={n} 柔光不应出现 haloDisplay={m['haloDisplay']}")
        else:
            if not (m["flowerDisplay"] != "none" and m["flowerOpacity"] is None):
                visual_bad.append(f"n={n} 花头应实色可见 flower={m['flowerDisplay']}/{m['flowerOpacity']}")
            if m["haloDisplay"] == "none" or not (m["haloOpacity"] and m["haloOpacity"] > 0):
                visual_bad.append(f"n={n} 柔光未出现 halo={m['haloDisplay']}/{m['haloOpacity']}")
        # 花苞壳（玫瑰）：16–22 闭合实色 inline，23 开瓣即 display:none；全程无 opacity 属性
        if m["shellOpacity"] is not None:
            visual_bad.append(f"n={n} 花苞壳不应带 opacity={m['shellOpacity']}")
        if 16 <= n <= 22 and m["shellDisplay"] != "inline":
            visual_bad.append(f"n={n} 闭合花苞壳应实色显示 shell={m['shellDisplay']}")
        if n >= 23 and m["shellDisplay"] != "none":
            visual_bad.append(f"n={n} 开瓣后花苞壳应实体隐藏 shell={m['shellDisplay']}")
        # 光尘（光效）：n≤22 完全不可见；23 起可见，总数 9 围绕花头 28–58
        if m["moteTotal"] != 9:
            visual_bad.append(f"n={n} 光尘总数应 9 实测 {m['moteTotal']}")
        if n <= 22:
            if not (m["moteShown"] == 0 and m["moteCount"] == 0):
                visual_bad.append(f"n={n} 光尘应完全不可见 shown={m['moteShown']} vis={m['moteCount']}")
        else:
            if not (4 <= m["moteCount"] <= 10 and m["moteShown"] == m["moteCount"]):
                visual_bad.append(f"n={n} 光尘应实显 4–10 粒 shown={m['moteShown']} vis={m['moteCount']}")
            if not (m["moteMinDist"] is not None and m["moteMinDist"] >= 28 and m["moteMaxDist"] <= 58):
                visual_bad.append(f"n={n} 光尘应围绕花头 28–58 实测 {m['moteMinDist']}/{m['moteMaxDist']}")
            if not (m["moteOpMin"] is not None and m["moteOpMin"] > 0.05 and m["moteOpMax"] <= 1.0):
                visual_bad.append(f"n={n} 光尘透明度异常 {m['moteOpMin']}/{m['moteOpMax']}")
    check("1→30 逐档文案与画面一致（6 段 0/5/8/16/23/27 全部命中）", not copy_bad, "; ".join(copy_bad[:6]))
    check("1→30 逐档进度条：文本 / aria-valuenow / 填充宽度比例全部随养分变化", not prog_bad, "; ".join(prog_bad[:6]))
    check("1→30 逐档顶栏形态与阈值 5/16/27 对齐（seed/sprout/bud/bloom）", not entry_bad, "; ".join(entry_bad[:6]))
    check("1→30 逐档画面指标：种子实色→裂壳弧形裂缝(clip 内)+顶芽→种壳实色沉土→子叶常驻绿/缩小→顶芽贴茎顶到 15→16 花苞实体接手→闭合壳实色→23 壳实体隐藏→开瓣/光尘→全程实体无 0<opacity<1、茎圆头高光内嵌，与阶段文案真实同步", not visual_bad, "; ".join(visual_bad[:12]))

    # === 连续性 / 分段演进（真实 DOM 指标：0 养分基准 + 1..30 sweep）===
    M = {0: m0}
    M.update({r["n"]: r["metrics"] for r in sweep if r["metrics"]})
    cont_bad = []
    sig_keys = ("seedDisplay", "seedTransform", "seedLTransform", "seedRTransform", "moundTransform",
                "crackDisplay", "crackDash", "crumbsShown", "stemDisplay", "stemD", "stemHiTopY",
                "cotylDisplay", "cotylTransform", "cotylLeafTransform", "cotylLeafRot", "cotylLeafScale", "cotylFill",
                "tipDisplay", "tipTransform", "leafSig", "petDisplay", "thornsShown", "thornSig",
                "flowerDisplay", "flowerScale", "shellDisplay", "shellOpacity",
                "petalSig", "coreScale", "haloOpacity", "haloDisplay",
                "moteShown", "moteCount", "moteR", "moteOpMin", "G", "sunOpacity")
    for n in range(0, 30):
        a, b = M.get(n), M.get(n + 1)
        if not a or not b:
            cont_bad.append(f"n={n} 缺指标")
            continue
        if all(a.get(k) == b.get(k) for k in sig_keys):
            cont_bad.append(f"n={n}→{n + 1} 画面零变化")
    check("0→30 全程无死区：每一对相邻整数养分的画面指标至少一项变化（真实 DOM 指标）", not cont_bad, "; ".join(cont_bad[:10]))

    seg_bad = []
    crack_dash = [M[n]["crackDash"][0] if M.get(n) and M[n]["crackDash"] else None for n in range(0, 10)]
    if not (all(v is not None for v in crack_dash[:6]) and strict_dec(crack_dash[:6])):
        seg_bad.append(f"弧形裂缝 0→5 应逐档生长（dashoffset 递减）{crack_dash[:6]}")
    if not (all(v is not None for v in crack_dash[5:10]) and strict_inc(crack_dash[5:10])):
        seg_bad.append(f"裂缝 5→9 应逐档合拢（dashoffset 递增）{crack_dash[5:10]}")
    mound_y = [M[n]["moundNums"][1] if M[n].get("moundNums") else None for n in range(0, 9)]
    if not (all(v is not None for v in mound_y[:6]) and strict_dec(mound_y[:6])):
        seg_bad.append(f"土面 0→5 应逐档隆起 {mound_y[:6]}")
    # 顶芽 1→15 随株高持续放大（6 养分起进入稳定增长；16 交给花苞）
    tip_k = [M[n]["tipNums"][3] if len(M[n].get("tipNums") or []) >= 4 else None for n in range(1, 16)]
    if not (all(v is not None for v in tip_k) and strict_inc(tip_k) and strict_inc(tip_k[4:])):
        seg_bad.append(f"顶芽 1→15 应逐档放大（5→15 持续递增）{tip_k}")
    # 种壳 5→7 实色下落（y 递增、不靠透明度退场）
    seed_y = [M[n]["seedLNums"][1] if len(M[n].get("seedLNums") or []) >= 2 else None for n in (5, 6, 7)]
    if not (all(v is not None for v in seed_y) and strict_inc(seed_y) and seed_y[-1] >= 12.0):
        seg_bad.append(f"种壳 5→7 应实色下沉（y 递增到 ≥12）{seed_y}")
    # 子叶：5→6 展开到满、6–8 保持；8→27 缩到约 65%（60–70%）；转向内收不散开/不脱落
    if not (M[5]["cotylLeafScale"] < M[6]["cotylLeafScale"]
            and abs(M[6]["cotylLeafScale"] - 1.0) < 1e-6 and abs(M[7]["cotylLeafScale"] - 1.0) < 1e-6
            and abs(M[8]["cotylLeafScale"] - 1.0) < 1e-6):
        seg_bad.append(f"子叶 5→6 展开到满、6–8 保持展开 {[M[n]['cotylLeafScale'] for n in (5, 6, 7, 8)]}")
    cot_scale = [M[n]["cotylLeafScale"] for n in range(8, 28)]
    if not strict_dec(cot_scale):
        seg_bad.append(f"子叶 8→27 应逐档缩小 {cot_scale}")
    if not all(abs(M[n]["cotylLeafScale"] - 0.65) < 1e-6 for n in range(27, 31)) or not (0.60 <= M[30]["cotylLeafScale"] <= 0.70):
        seg_bad.append(f"子叶 27→30 应稳定在约 65%（60–70%）{[M[n]['cotylLeafScale'] for n in (27, 28, 29, 30)]}")
    cot_rot = [M[n]["cotylLeafRot"] for n in range(5, 31)]
    if not (all(v < 0 for v in cot_rot) and abs(M[5]["cotylLeafRot"]) < abs(M[6]["cotylLeafRot"]) - 0.5):
        seg_bad.append(f"子叶应全程同向实色展开（5→6 展开）{cot_rot[:3]}")
    cot_rot_abs = [abs(M[n]["cotylLeafRot"]) for n in range(8, 28)]
    if not (strict_dec(cot_rot_abs) and abs(M[27]["cotylLeafRot"]) <= abs(M[6]["cotylLeafRot"]) * 0.78
            and all(abs(abs(M[n]["cotylLeafRot"]) - abs(M[30]["cotylLeafRot"])) < 1e-6 for n in range(27, 31))):
        seg_bad.append(f"子叶 8→27 应向茎基内收（转角幅值递减约 28%）并稳定到 30 {cot_rot_abs[:3]}..{cot_rot_abs[-2:]}")
    cot_y = []
    for _n in range(0, 31):
        _nums = [float(v) for v in re.findall(r"-?\d+(?:\.\d+)?", (M[_n].get("cotylTransform") or ""))]
        cot_y.append(_nums[1] if len(_nums) >= 2 else None)
    cot_y_seg = cot_y[8:28]
    if not (all(v is not None for v in cot_y_seg) and strict_inc(cot_y_seg) and cot_y[30] - cot_y[8] >= 2.0):
        seg_bad.append(f"子叶 8→27 应逐档向茎基靠拢（y 递增 ≥2）y8={cot_y[8]} y27={cot_y[27]}")
    stem_top = [M[n]["stemYTop"] for n in range(0, 31)]
    if not (all(v is not None for v in stem_top) and strict_dec(stem_top)):
        seg_bad.append("茎高 0→30 应逐档上升（stemYTop 递减）")
    stem_ratio = [M[n]["stemRatio"] for n in range(0, 31)]
    if not (all(v is not None for v in stem_ratio) and all(0.45 <= v <= 0.60 for v in stem_ratio)
            and max(stem_ratio) - min(stem_ratio) < 0.01):
        seg_bad.append(f"茎顶端宽/中下宽 0→30 应恒定在 45–60%（极差 <1%）{stem_ratio[:3]}..")
    f_sc = [M[n]["flowerScale"] for n in range(16, 31)]
    if not strict_inc(f_sc):
        seg_bad.append(f"花头 16→30 应逐档长大 {f_sc}")
    halo_op = [M[n]["haloOpacity"] for n in range(16, 31)]
    if not strict_inc(halo_op):
        seg_bad.append(f"柔光 16→30 应逐档增强 {halo_op}")
    # 光尘：0–22 恒隐藏（r 保持基线 0.95），23→30 首粒半径逐档增大、可见粒数 5→9 不回落
    mote_r_pre = [M[n]["moteR"] for n in range(0, 23)]
    if not (all(v is not None and abs(v - 0.95) < 1e-6 for v in mote_r_pre)):
        seg_bad.append(f"光尘 0–22 应隐藏且半径保持基线 0.95 {mote_r_pre[:3]}..")
    mote_r = [M[n]["moteR"] for n in range(23, 31)]
    if not strict_inc(mote_r):
        seg_bad.append(f"光尘 23→30 应逐档变大 {mote_r}")
    mote_counts = [M[n]["moteCount"] for n in range(23, 31)]
    if not (mote_counts[0] >= 4 and mote_counts[-1] == 9
            and all(mote_counts[i + 1] >= mote_counts[i] for i in range(len(mote_counts) - 1))):
        seg_bad.append(f"光尘 23→30 可见粒数应增至 9 且不回落 {mote_counts}")
    if not (M[30]["moteOpMin"] > M[23]["moteOpMin"]):
        seg_bad.append(f"光尘 27→30 应渐强 opMin={M[23]['moteOpMin']}→{M[30]['moteOpMin']}")
    open_k = [M[n]["outerAvgK"] for n in range(23, 31)]
    open_t = [M[n]["outerAvgTilt"] for n in range(23, 31)]
    if not strict_inc(open_k):
        seg_bad.append(f"外瓣 23→30 应逐档张开（scale 递增）{open_k}")
    if not strict_inc(open_t):
        seg_bad.append(f"外瓣 23→30 倾角应逐档外展 {open_t}")
    core_sc = [M[n]["coreScale"] for n in range(22, 31)]
    if not strict_inc(core_sc):
        seg_bad.append(f"花心 22→30 应逐档饱满 {core_sc}")
    Gs = [M[n]["G"] for n in range(0, 31)]
    if not (strict_dec(Gs[:28]) and strict_inc(Gs[27:])):
        seg_bad.append(f"镜头 0→27 拉远、27→30 轻推 {Gs[0]}..{Gs[27]}..{Gs[30]}")
    if not (1.03 <= Gs[30] / Gs[27] <= 1.05):
        seg_bad.append(f"27→30 镜头推近幅度应 3–5% 实测 {(Gs[30] / Gs[27] - 1) * 100:.2f}%")
    check(
        "分段演进连续：0→4 裂缝/土隆/顶芽 · 5→7 种壳实色沉土+子叶展开 · 8→15 子叶常驻绿/内收缩小+真叶 · 1→15 顶芽随株高放大 · 16→22 花苞闭合长大 · 23→30 壳实体隐藏/外瓣/花心/柔光/光尘/花头逐档增长 · 27→30 镜头推近 3–5%",
        not seg_bad,
        "; ".join(seg_bad),
    )
    m30_a = page_sw.evaluate(SWEEP_METRICS_JS)
    m30_b = page_sw.evaluate(SWEEP_METRICS_JS)
    check(
        "30 养分光尘定型可复现：降级/静帧通道重复采样完全一致，9 粒全部可见且无实体半透明",
        m30_a is not None and m30_b is not None
        and m30_a["moteSig"] == m30_b["moteSig"] == M[30]["moteSig"]
        and m30_a["moteCount"] == 9 and m30_a["moteShown"] == 9 and m30_a["solidOpacityBad"] == [],
        f"match={(m30_a or {}).get('moteSig') == (m30_b or {}).get('moteSig')} count={(m30_a or {}).get('moteCount')}",
    )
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
    with open(os.path.join(ROOT, "public", "css", "style.css"), encoding="utf-8") as f:
        css_src = f.read()
    check(
        "bloom.js 花谱旧文案/旧结构已移除（无「尚未入谱」、无「盛开 ${…} 次」模板、无 bloom-book__count）",
        "尚未入谱" not in bloom_src and "bloom-book__count" not in bloom_src
        and re.search(r"盛开\s*\$\{[^}]*\}\s*次", bloom_src) is None
        and "首次盛开" in bloom_src and "正在生长" in bloom_src and "再看一次盛开" in bloom_src,
        f"oldText={'尚未入谱' in bloom_src} count={'bloom-book__count' in bloom_src}",
    )
    check(
        "bloom.js 裂缝为弧形分叉路径（无旧直线 X 路径 M150,207 L142.5,203.5），土堆 clipPath 共用 MOUND_D 且裂缝组挂 clip-path，导出 FOLIAGE_PROFILES 与 growthAt",
        "M150,207 L142.5,203.5" not in bloom_src
        and "CRACK_PATHS" in bloom_src and "M145.5,211.6 C" in bloom_src
        and 'id="bl-moundClip"' in bloom_src and "url(#bl-moundClip)" in bloom_src
        and "export function growthAt" in bloom_src and "export const FOLIAGE_PROFILES" in bloom_src,
        "crack/moundClip/foliage/growthAt",
    )
    op_lines = [ln.strip() for ln in bloom_src.splitlines() if "setAttribute('opacity'" in ln]
    check(
        "3.10.16 视觉收尾静态守卫：无旧 SOIL_CRUMBS/cotylFall/cotylDroop/cotylYellow/flowerAppear/gloss/veins；土屑 4 块实色一次性（CRUMB_TRIGGER_N=4.4/CRUMB_FX_DUR=1.42）；五层叶片钩子与 bl-leafHiG；文案「子叶守在茎基」；setAttribute('opacity') 只用于光效（halo/motes）",
        "SOIL_CRUMBS" not in bloom_src
        and "CRUMB_TRIGGER_N = 4.4" in bloom_src and "CRUMB_FX_DUR = 1.42" in bloom_src
        and "class: 'bl-crumb'" in bloom_src
        and "cotylFall" not in bloom_src and "cotylDroop" not in bloom_src
        and "cotylYellow" not in bloom_src and "flowerAppear" not in bloom_src
        and "prof.gloss" not in bloom_src and re.search(r"\bgloss\s*:", bloom_src) is None
        and "prof.veins" not in bloom_src and re.search(r"\bveins\s*:", bloom_src) is None
        and all(c in bloom_src for c in ("bl-leaf__outline", "bl-leaf__base", "bl-leaf__lo", "bl-leaf__light", "bl-leaf__midrib"))
        and "url(#bl-leafHiG)" in bloom_src and "data-layer" in bloom_src
        and "子叶守在茎基" in bloom_src and "子叶慢慢退场" not in bloom_src
        and len(op_lines) >= 3 and all(("halo" in ln or "m.el" in ln) for ln in op_lines),
        f"opLines={op_lines}",
    )
    freeze_ok = re.search(
        r"html\.e2e-stable\s+\.bloom-stage,\s*html\.e2e-stable\s+\.bloom-stage\s*\*,[\s\S]{0,200}?"
        r"transition-property:\s*none\s*!important;[\s\S]{0,120}?transition-duration:\s*0s\s*!important;",
        css_src,
    ) is not None
    check(
        "style.css 守卫：保留 html.e2e-stable .bloom-stage 冻帧规则（transition-property none / duration 0s）、花谱剪影滤镜、赏花弹层与金色主颗粒/金环 keyframes、reduced-motion 静止规则",
        freeze_ok
        and ".bloom-book__art--silhouette svg" in css_src and "grayscale(1)" in css_src
        and ".bloom-view__card" in css_src and "@keyframes bloom-fx-goldmain" in css_src
        and "@keyframes bloom-fx-goldring" in css_src
        and "html.e2e-stable .bloom-stage--motion .bloom-view" in css_src
        and "prefers-reduced-motion: reduce" in css_src,
        f"freeze={freeze_ok}",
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
