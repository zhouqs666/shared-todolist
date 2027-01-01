"""
你们的花（真实养花玩法 + 花谱 + 赏花）E2E —— 测试通道 3.10.16

覆盖（全部在真实测试环境壳里跑，默认 html.e2e-stable + __e2e_fx_off=1 降级通道，
另开 FX 开启 / 测试包真实通道（保留 e2e-stable 仅开 FX）/ prefers-reduced-motion 三个上下文）：
  1. 登录入账（+1 水滴，每账号每天幂等）+ 初始状态（玫瑰种子形态，无入口气泡/无金点）
  2. 顶栏布局 390/360：信封→更新箭头→花→图鉴→头像 顺序、互不相交、不溢出、36×36
  3. 花房极简：无「第几天」/eyebrow/演示控件/生长演示文案；打开不自动播放；
     进度条「养分 0 / 30」可见、测试环境「测试重置」按钮可见、无 bloomhint/旧入谱卡；
     无自选 chooser / 无金点 DOM / 无入口气泡；降级通道无动效（含赏花弹层过渡 none）
  4. 入账：新建 +1 花肥 / 完成 +2 花肥；取消再完成不重复；服务端幂等；
     每日每类前 3 个上限；非本人创建的待办 not_owner
  5. 手动浇灌：水滴 -1/+1、花肥 -1/+3；0/满 30 置灰 + 轻提示；
     差 1~2 点喂花肥溢出为「下一株余粮」+1/+2；满 30 保持盛放不自动重置；
     底部信息区出现主按钮「收进花谱」；降级通道下 g 瞬时到位；阶段文案 6 段（0/5/8/16/23/27）
     与顶栏阈值 5/16/27 同步；进度条文本 / aria-valuenow / 填充比例每步更新
  6. 一步入谱（降级）：仅底部按钮触发（点植株不再入谱）、busy 防重入只调一次 bloom_archive；
     不弹确认、不盖章不出花笺、直接进 seedbag；入口气泡「你们的玫瑰开好啦 · 去赏花 ›」+
     书本图标轻亮（仅本机一次）；点气泡直接打开花谱；花谱卡「已盛开 + 盛开于日期 + 赏花 ›」；
     首张已盛开新卡金边高亮；点卡打开赏花弹层（大号盛开图/花名/花语/盛开于日期/「再看一次盛开」），
     降级通道直接终态不播动画；Esc 先关弹层不关花谱；本地引导记录按用户落盘
  7. 种子袋（降级）：信息区不显示未解锁余量（bagMeta 不存在）、袋子底部贴真实土堆顶面（390/360）、
     点击单次 RPC、瞬时落土 + 结果文案「种子袋开出「X」+花语」可断言、点一下提前收起、
     新种子落在土堆区域内、随机抽未解锁品种、继承余粮（仍显示待盛开→浇灌后正在养）、
     花谱立即出现新卡（淡色剪影、状态「待盛开」、不可点、无「赏花 ›」）、非当前植株剪影固定 seed、
     未盛开花不亮入口气泡/金点/新卡高亮（无 newUnlock/book_seen_at 字段）、重复调用被拒
  8. 30 种全部解锁 → 终局态 done：名称「花谱已齐」/文案「这一批花都开好了，更多新花正在来的路上」/
     主按钮「去花谱赏花」、无植株/无进度/无余粮/资源置灰只提示「新花还在路上，先歇一歇吧」；
     再入谱次数累计仍回 done；前 4 次真实抽袋验证不重复（25 种剩余行以测试库 REST 预置为已盛开），
     主按钮「收进花谱」双点防重入只调一次 RPC；终局花谱 30 张已盛开卡 + 留白卡，每张「赏花 ›」、
     无选种按钮/「种这株」；多朵合并入口气泡；点「去花谱赏花」打开花谱清泡；
     新卡高亮一次只亮一张、关闭后按 book 顺序轮下一张并滚入可见区；
     旧选种 RPC/前端 db 方法已下线；花开全后开袋被拒（no_seedbag）
  9. 花房舞台视觉抽样（原注册表/FOLIAGE/曲线/写实开瓣/叶形五层/probe 几何已下沉 PR 门禁组件测试：
     scripts/test_bloom_registry.mjs、test_bloom_visual_probe.mjs、test_bloom_entry_icons.mjs、
     test_bloom_static_guards.mjs）：本文件只保留真实舞台整合抽样 —— 绣球（多小花）与铃兰（单子叶）
     满 30 养分在 390 与 360 宽均不溢出舞台、无横向滚动、信息区/资源栏在视口内、实体无 0<opacity<1、
     主按钮可见且无预置印章
 10. 新 context 重登一致性（每日登录不重复入账、快照与库一致；首次建立引导记录把当时 30 种
     已盛开一次性记为已见 baseline，不弹入口气泡/不亮新卡）
 11. FX 开启路径（去掉 __e2e_fx_off 与 e2e-stable）：风动、g 弹簧平滑过渡、浇灌特效、
     施肥特效（金色主颗粒 + 6 金粒 + 2 金环 + 6 星点，同阶段无 glow）、跨阶段柔光、
     顶栏两层叠化；点「收进花谱」花朵收束轻颤 → glow → 花卡飞向左上（约 400ms、实体不透明）
     → 书本按钮 hit 金环 → 花笺（花名/花语/日期/已入谱印章，仅在 ok=true 后出现）→ 点花笺提前收起
     进入终局 done；打开花谱留白第 1 句；赏花默认从花苞→盛开自动播一遍（2.2s，可点花图立即跳终态）
 12. prefers-reduced-motion：移除 fx 关与 e2e-stable 后仍静止（无 rAF/特效/叠化）；
     入谱瞬时完成不出花笺/不盖章直接 done；赏花打开与「再看一次盛开」直接终态、无轻摆
 13. 测试包真实通道（白名单动效/过渡、自适应弹簧、FX 种子袋/施肥/赏花重播/土屑/empty_pool）
     已整体下沉组件测试 scripts/test_bloom_fx_sweep_component.mjs（FX 通道 + 降级通道，35 项）；
     本文件不再保留独立 §13 上下文（真实库的种子袋 FX 保留在 §14）
 14. 测试重置 + 种子袋 FX（真实库 + 白名单动效）：点「测试重置」→ 钱包 60/60、花谱仅玫瑰、
     lockedCount=29、本机引导记录清空重建 baseline、保留 bloom_ledger；再次点击可反复重置；
     预置 28 种待盛开后走真实 RPC 入谱 → 种子袋摇袋→开袋暖光→抛物线落土→落地回弹/涟漪/土屑→
     揭晓自动收起、新种子在土堆区域、关闭清理 FX（剪影 seed/sprout/bud 与 30 档逐档 sweep 已下沉
     scripts/test_bloom_fx_sweep_component.mjs）
 15. 花房改版（双账号 Alpha/Beta + 日期替身 + Realtime）+ 来访者玩法：
     M 动效通道（真实库）四时场景抽样（春清晨/冬白天）；真实库来访者蝴蝶放走（is-fly + is-leaving、
     Canvas 2.05s 飞走 + 0 浮粒 + 首句提示 + 服务端原子占用 present=false/releasedBy=本人/warmth=null
     + 节点移除不重生 + 本人无余温）；
     M 照料（真实库）：进入快照最新一条基线（无圆点/无署名/16px/0.26s 过渡）、喂水只出署名浮条不插入
     轮播、B 端 Realtime 跨端只出署名且不把新事件插入照料行；
     B 降级（真实库）：空态 16px、冬白天寒雀无动画即时移除不重生、静态首条无轮播无圆点、
     喂水/施肥只出署名、满 30 入谱清空 care_events；
     双端来访者与余温（B 放走寒雀 → A 见 .bloom-warmth--sparrow 轻提示「E2E-Beta 放走了寒雀」、
     同舞台重复刷新不重复提示、轻点 is-pop + 带放走人名字的话；重新置位清余温；A 先点寒雀进入
     Canvas 起飞 → B 经 Realtime 同框移除并出现余温 + 轻提示「E2E-Alpha 放走了寒雀」+ 轻点读文案）；
     花礼全链路（重置清空 care/gifts、昨日未拆郁金香、铃铛双形态、收花卡文案/按钮/无 toast、
     「也送 ta 一朵」先收下再预填送花面板、花谱「X 送的」小标、赏花「送一朵花」面板与高态/降级、
     送出去→关花房→飞心（五瓣小花+2 尾迹+5 瓣散开+桃心 0.6s 心跳）→今日已送拦截、
     RPC 直调 6 类拒绝、B 端 Realtime 收花卡收下（降级 heart-flat 无飞心）、
     收下后花谱小标、重复收下 already_accepted、双形态优先（花礼 > 心里话）收下后回落桃心信封并打开心里话）；
     测试工具面板（真实渠道）：基线/展开几何、季节覆盖写 localStorage 与恢复真实、访客真实 RPC
     寒雀 ↔ 无、收起面板、全程无轻提示/无全局 toast；
     四时场景/降级静态与释放表现、照料轮播 4.2s/5 组时间桶/重进清空、面板四时全映射/访客/余温模拟细节
     已下沉组件测试 scripts/test_bloom_scene_component.mjs、scripts/test_bloom_care_tools_component.mjs
 16. 静态源码守卫已下沉 PR 门禁 scripts/test_bloom_static_guards.mjs（33 项：bloom.js/bloom-visitor.js/新 25 种模块/
     kit 源码、终局清理与来访者 SQL 契约、style.css 白名单等；不登录不连库）；本文件只保留真实链路与运行时断言
 17. 全程零页面错误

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
from datetime import datetime, timedelta, timezone
import urllib.error
import urllib.request
import urllib.parse

try:
    import certifi
    _SSL_CTX = ssl.create_default_context(cafile=certifi.where())
except ImportError:  # 极旧环境：退回系统默认
    _SSL_CTX = ssl.create_default_context()

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from playwright.sync_api import sync_playwright, TimeoutError as PlaywrightTimeoutError

from e2e_common import (
    ROOT,
    resolve_base,
    load_test_creds,
    make_checker,
    cleanup_test_data,
    login,
    add_todo,
    wait_until, wait_toast_gone, strip_events_409_noise,
)

BASE = resolve_base()
TEST_USER, TEST_PASSWORD = load_test_creds()
errors = []
bad_http = []  # 仅排障诊断（>=400 响应，方法+去参 URL），不参与"零页面错误"判定
events_409 = []  # track.js 幂等补投 /rest/v1/events 409 实锤（按条数抵扣网络层 console 噪声）
_base_check, results = make_checker()


def check(name, cond, detail=""):
    """断言：detail 允许传 lambda（仅失败时才求值）。

    高 RTT 测试库下，断言详情里的状态快照（bloom_snapshot/get_ledger 等）每次约 0.5s；
    成功路径上这些诊断信息没人看，惰性求值避免几十次无谓往返。
    """
    if callable(detail):
        if cond:
            detail = ""
        else:
            try:
                detail = detail()
            except Exception as e:  # 诊断求值失败不能盖掉原始失败
                detail = f"<详情求值失败：{e}>"
    return _base_check(name, cond, detail)

# 花种目录（30 种）：前 5 为初始 5 行，后 25 与 migration-bloom-species-expand.sql 的 sort_order 6..30 一致
SPECIES_ORDER = [
    "rose", "tulip", "lily", "sunflower", "bellflower",
    "cherry_blossom", "peony", "hydrangea", "carnation", "daisy",
    "lavender", "lily_of_the_valley", "hyacinth", "iris", "calla_lily",
    "camellia", "gardenia", "jasmine", "peach_blossom", "plum_blossom",
    "osmanthus", "kapok", "poppy", "cosmos", "dahlia",
    "pansy", "forget_me_not", "baby_breath", "hibiscus", "violet",
]
SPECIES_META = {
    "rose": ("玫瑰", "偏爱 · 爱"),
    "tulip": ("郁金香", "温柔且热烈"),
    "lily": ("百合", "长久顺遂"),
    "sunflower": ("向日葵", "向着你"),
    "bellflower": ("桔梗", "真诚永恒"),
    "cherry_blossom": ("樱花", "希望 · 纯真"),
    "peony": ("牡丹", "圆满 · 富贵"),
    "hydrangea": ("绣球", "团聚 · 希望"),
    "carnation": ("康乃馨", "温暖 · 牵挂"),
    "daisy": ("雏菊", "藏在心底的爱"),
    "lavender": ("薰衣草", "静候 · 等待爱情"),
    "lily_of_the_valley": ("铃兰", "幸福归来"),
    "hyacinth": ("风信子", "重生的爱"),
    "iris": ("鸢尾", "想念你"),
    "calla_lily": ("马蹄莲", "纯洁无瑕"),
    "camellia": ("山茶", "谦逊 · 理想的爱"),
    "gardenia": ("栀子", "永恒的爱 · 约定"),
    "jasmine": ("茉莉", "清芬 · 忠贞"),
    "peach_blossom": ("桃花", "爱情的俘虏"),
    "plum_blossom": ("梅花", "坚强 · 高洁"),
    "osmanthus": ("桂花", "收获 · 吉祥"),
    "kapok": ("木棉", "珍惜身边的人"),
    "poppy": ("虞美人", "安慰 · 遗忘"),
    "cosmos": ("波斯菊", "少女的纯情"),
    "dahlia": ("大丽花", "华丽 · 大吉大利"),
    "pansy": ("三色堇", "思念 · 快乐"),
    "forget_me_not": ("勿忘我", "永恒的记忆"),
    "baby_breath": ("满天星", "清纯 · 关怀"),
    "hibiscus": ("木槿", "温柔的坚持"),
    "violet": ("紫罗兰", "永恒的美与爱"),
}
assert len(SPECIES_ORDER) == 30 and len(set(SPECIES_ORDER)) == 30
assert list(SPECIES_META.keys()) == SPECIES_ORDER
# 新 25 种离屏 probe 配置（单子叶/叶数/花瓣数/小花数）已随第 9 节下沉 scripts/test_bloom_registry.mjs
STAGE_LABELS = {"seed": "种子", "sprout": "幼苗", "bud": "花苞", "bloom": "盛放"}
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


def state_core(snapshot):
    """快照 state 的五项旧核心字段（2026-12-24 花房改版起快照另含 careEvents）。"""
    st = (snapshot or {}).get("state") or {}
    return {k: st.get(k) for k in ("phase", "species", "nutrients", "overflow", "fed")}


def _nums(txt):
    """从 SVG transform 字符串提取数值（供第 11 节入谱收束/飞行位置断言使用）。"""
    return [float(v) for v in re.findall(r"-?\d+(?:\.\d+)?", txt or "")]


def get_book():
    return rest("GET", "bloom_book?select=*&order=species.asc") or []


def get_book_row(species):
    rows = rest("GET", f"bloom_book?select=*&species=eq.{species}")
    return rows[0] if rows else None


def seed_book_rows(species_list, bloomed=True):
    """测试库直接预置花谱行（幂等 upsert；仅测试库）。

    bloomed=True：已解锁且已盛开（bloom_count=1 + 首/末次盛开时间）；
    bloomed=False：仅已解锁待盛开（count=0、无盛开时间）。
    """
    if not species_list:
        return []
    now_iso = time.strftime("%Y-%m-%dT%H:%M:%S.000Z", time.gmtime())
    rows = [{
        "species": sp,
        "unlocked_at": now_iso,
        "first_bloom_at": now_iso if bloomed else None,
        "last_bloom_at": now_iso if bloomed else None,
        "bloom_count": 1 if bloomed else 0,
    } for sp in species_list]
    return rest(
        "POST", "bloom_book?on_conflict=species", rows,
        prefer="resolution=merge-duplicates,return=representation",
    )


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
  //    body 由 clone().json() 异步补写（所有 bloom_* 写 RPC 都返回完整快照 JSON）：
  //    等待服务端状态落地时可直接复用该权威响应，省掉额外一次 bloom_get_state 往返（RTT ~0.5s）。
  window.__rpcLog = [];
  // 1b. 记录被网络层拒绝（fetch reject、无 HTTP 响应）的 bloom_* RPC：跨境链路偶发连接重置/丢包时
  //     这类请求不会进入 __rpcLog，单独留痕供失败现场归因（只诊断，不改变请求行为）。
  window.__fetchErrors = [];
  // 1c. 诊断留痕：bloom.js 静默失败只 console.warn；另记资源按钮的 DOM click 次数，
  //     用于区分「点击事件没送达」与「事件送达但处理函数提前返回/抛错」（不改任何行为）。
  window.__warns = [];
  const origWarn = console.warn ? console.warn.bind(console) : null;
  if (origWarn) {
    console.warn = function () {
      try {
        const parts = [];
        for (let i = 0; i < arguments.length; i++) {
          const a = arguments[i];
          parts.push(typeof a === 'string' ? a : String((a && (a.message || a.name)) || a));
        }
        window.__warns.push(parts.join(' '));
      } catch (_) { /* 忽略诊断失败 */ }
      return origWarn.apply(console, arguments);
    };
  }
  window.__resClicks = [];
  window.addEventListener('click', (ev) => {
    const el = ev.target && ev.target.closest ? ev.target.closest('.bloom-stage__resbtn') : null;
    if (el) window.__resClicks.push({ res: el.dataset.res || '', t: performance.now() });
  }, true);
  const origFetch = window.fetch ? window.fetch.bind(window) : null;
  if (origFetch) {
    window.fetch = function (input, init) {
      const url = typeof input === 'string' ? input : ((input && input.url) || '');
      const t0 = performance.now();
      return origFetch(input, init).then((res) => {
        if (url.indexOf('/rpc/bloom_') >= 0) {
          const name = url.split('/rpc/')[1].split('?')[0];
          const entry = { name, status: res.status, ok: res.ok, t0, t1: performance.now(), body: null };
          window.__rpcLog.push(entry);
          if (res.ok) {
            try {
              res.clone().json().then((b) => { entry.body = b; }).catch(() => {});
            } catch (_) { /* 忽略：clone 失败只影响快照复用，等待会走真实 GET 兜底 */ }
          }
        }
        return res;
      }).catch((err) => {
        if (url.indexOf('/rpc/bloom_') >= 0) {
          const name = url.split('/rpc/')[1].split('?')[0];
          window.__fetchErrors.push({
            name, t0, t1: performance.now(),
            msg: String((err && (err.message || err.name)) || err),
          });
        }
        throw err;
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
  const garden = q('.bloom-stage__garden');
  const gr = garden ? garden.getBoundingClientRect() : null;
  const rel = (el) => {
    if (!el || !gr) return null;
    const r = el.getBoundingClientRect();
    return {
      left: r.left - gr.left, top: r.top - gr.top, right: r.right - gr.left, bottom: r.bottom - gr.top,
      width: r.width, height: r.height, cx: r.left + r.width / 2 - gr.left, cy: r.top + r.height / 2 - gr.top,
    };
  };
  const baseFront = svg ? svg.querySelector('#bl-baseFront') : null;
  let soilTop = null;
  try {
    if (svg && baseFront && gr) {
      const ctm = baseFront.getScreenCTM();
      const sp = svg.createSVGPoint();
      sp.x = 150; sp.y = 206.5;
      const mp = sp.matrixTransform(ctm);
      soilTop = { x: mp.x - gr.left, y: mp.y - gr.top };
    }
  } catch (_e) { soilTop = null; }
  const seedG = svg ? svg.querySelector('#bl-seed') : null;
  const seedRect = seedG && seedG.getAttribute('display') !== 'none' ? rel(seedG) : null;
  const seedbagBtn = q('.bloom-stage__seedbag-btn');
  const archiveAction = q('[data-role="archiveAction"]');
  const flycard = q('[data-role="flycard"]');
  const bookBtn = q('.bloom-stage__book');
  const noteEl = q('[data-role="archiveNote"]');
  const revealEl = q('[data-role="seedReveal"]');
  const archiveRect = archiveAction ? archiveAction.getBoundingClientRect() : null;
  const noteRect = noteEl ? noteEl.getBoundingClientRect() : null;
  const revealRect = revealEl ? revealEl.getBoundingClientRect() : null;
  const seedflyEl = q('.bloom-stage__seedflight');
  return {
    phase: stage.dataset.phase || '',
    g: stage.dataset.g || '',
    motion: stage.classList.contains('bloom-stage--motion'),
    archiveState: stage.dataset.archiveState || 'idle',
    seedbagState: stage.dataset.seedbagDraw || 'idle',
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
    seedbagVisible: (() => {
      const wrap = q('[data-role="seedbag"]');
      return !!(wrap && !wrap.hidden && vis(seedbagBtn));
    })(),
    seedbagBtnVisible: vis(seedbagBtn),
    seedbagRect: rel(seedbagBtn),
    soilTop,
    seedRect,
    bagMetaExists: !!q('[data-role="bagMeta"]'),
    bagMetaVisible: vis(q('[data-role="bagMeta"]')),
    bagMetaText: names('[data-role="bagMeta"]'),
    seedRevealVisible: vis(revealEl),
    seedRevealTitle: names('[data-role="seedRevealTitle"]'),
    seedRevealLang: names('[data-role="seedRevealLang"]'),
    bookTipVisible: vis(q('[data-role="bookTip"]')),
    bookTipText: names('[data-role="bookTip"]'),
    bookTipRect: (() => {
      const el = q('[data-role="bookTip"]');
      if (!vis(el)) return null;
      const r = el.getBoundingClientRect();
      return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
    })(),
    bookLit: !!(bookBtn && bookBtn.classList.contains('bloom-stage__book--lit')),
    bookDotExists: !!q('[data-role="bookDot"]'),
    doneActionVisible: vis(q('[data-role="doneAction"]')),
    doneActionText: names('[data-role="doneAction"]'),
    doneActionHidden: q('[data-role="doneAction"]') ? q('[data-role="doneAction"]').hidden : null,
    doneActionWithin: (() => {
      const el = q('[data-role="doneAction"]');
      if (!vis(el)) return false;
      const r = el.getBoundingClientRect();
      return r.left >= -1 && r.right <= innerWidth + 1 && r.top >= -1 && r.bottom <= innerHeight + 1;
    })(),
    archiveActionVisible: vis(archiveAction),
    archiveActionText: names('[data-role="archiveAction"]'),
    archiveActionInInfo: !!(archiveAction && archiveAction.closest && archiveAction.closest('.bloom-stage__info')),
    archiveActionHidden: archiveAction ? archiveAction.hidden : null,
    archiveBelowGarden: !!(archiveRect && gr) && archiveRect.top >= gr.bottom - 1,
    archiveInViewport: !!archiveRect && archiveRect.left >= -1 && archiveRect.right <= innerWidth + 1
      && archiveRect.top >= -1 && archiveRect.bottom <= innerHeight + 1,
    archiveNoteVisible: vis(noteEl),
    archiveNoteTitle: names('[data-role="noteTitle"]'),
    archiveNoteLang: names('[data-role="noteLang"]'),
    archiveNoteDate: names('[data-role="noteDate"]'),
    archiveNoteStamp: names('[data-role="noteStamp"]'),
    archiveNoteStampExists: !!q('[data-role="noteStamp"]'),
    archiveNoteText: noteEl && vis(noteEl) ? (noteEl.innerText || '') : '',
    archiveNoteWithin: !!noteRect && noteRect.left >= -1 && noteRect.right <= innerWidth + 1
      && noteRect.top >= -1 && noteRect.bottom <= innerHeight + 1,
    seedRevealWithin: !!revealRect && revealRect.left >= -1 && revealRect.right <= innerWidth + 1
      && revealRect.top >= -1 && revealRect.bottom <= innerHeight + 1,
    seedRevealText: revealEl && vis(revealEl) ? (revealEl.innerText || '') : '',
    flycardVisible: vis(flycard),
    flycardExists: !!flycard,
    flycardOpacity: flycard ? parseFloat(getComputedStyle(flycard).opacity) : null,
    flycardRect: rel(flycard),
    bookHit: !!(bookBtn && bookBtn.classList.contains('bloom-stage__book--hit')),
    seedbagSvgTransform: q('.bloom-seedbag__bag') ? (getComputedStyle(q('.bloom-seedbag__bag')).transform || '') : '',
    seedbagMouthTransform: q('.bloom-seedbag__mouth') ? (getComputedStyle(q('.bloom-seedbag__mouth')).transform || '') : '',
    seedflyVisible: vis(seedflyEl),
    seedflyRect: rel(seedflyEl),
    seedflyOpacity: seedflyEl ? parseFloat(getComputedStyle(seedflyEl).opacity) : null,
    seedbagBagDisplay: q('.bloom-seedbag__bag') ? getComputedStyle(q('.bloom-seedbag__bag')).display : '',
    seedbagBagAnim: q('.bloom-seedbag__bag') ? getComputedStyle(q('.bloom-seedbag__bag')).animationName : '',
    seedbagMouthAnim: q('.bloom-seedbag__mouth') ? getComputedStyle(q('.bloom-seedbag__mouth')).animationName : '',
    bookOpen: !!(q('.bloom-book') && !q('.bloom-book').hidden && q('.bloom-book').classList.contains('bloom-book--show')),
    bookBtnVisible: vis(bookBtn),
    closeVisible: vis(q('.bloom-stage__close')),
    plantAria: svg ? (svg.getAttribute('aria-label') || '') : '',
    stageHScroll: stage.scrollWidth - stage.clientWidth,
    gardenRect: gr ? { left: gr.left, top: gr.top, width: gr.width, height: gr.height, bottom: gr.bottom, right: gr.right } : null,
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
  const list = book.querySelector('.bloom-book__list');
  const lr = list ? list.getBoundingClientRect() : null;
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
    const go = c.querySelector('.bloom-book__go');
    const cr = c.getBoundingClientRect();
    return {
      species: c.dataset.species || '',
      status: c.dataset.status || '',
      blank: c.classList.contains('bloom-book__card--blank'),
      unopened: c.classList.contains('bloom-book__card--unopened'),
      bloomed: c.classList.contains('bloom-book__card--bloomed'),
      isNew: c.classList.contains('bloom-book__card--new'),
      inView: !!(lr && lr.height > 0 && cr.top >= lr.top - 1 && cr.bottom <= lr.bottom + 1),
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
      goText: go ? (go.textContent || '') : '',
      goExists: !!go,
      pickExists: !!c.querySelector('.bloom-book__pick'),
    };
  });
  return {
    open: !book.hidden && book.classList.contains('bloom-book--show'),
    hidden: book.hidden,
    title: (book.querySelector('.bloom-book__title') || {}).textContent || '',
    scrollTop: list ? list.scrollTop : 0,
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


# ===== 页面辅助 =====
def watch_page_errors(page):
    """挂错误采集：断言用的 errors（零页面错误）+ 仅作排障诊断的 bad_http（不计入成败）。"""
    page.on("console", lambda m: errors.append(f"[console.{m.type}] {m.text}") if m.type == "error" else None)
    page.on("pageerror", lambda e: errors.append(f"[pageerror] {e}"))
    page.on("response", lambda r: bad_http.append(f"[HTTP {r.status}] {r.request.method} {r.url.split('?')[0]}") if r.status >= 400 else None)
    page.on("response", lambda r: events_409.append(r.url) if r.status == 409 and "/rest/v1/events" in r.url else None)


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
    watch_page_errors(page)
    return ctx, page


def session_context(browser, src_ctx, **kwargs):
    """复用已登录会话开新 context（storage_state），省掉真实登录 UI 的数秒开销。

    仍完整加载应用（body[data-app-ready=1] + #bloomEntry 就绪）并挂同一份 INIT_SCRIPT，
    降级/e2e-stable 钩子与真实登录一致；reduced_motion 等 context 选项照常透传。

    复制登录态时剔除埋点本地补发队列（youai_track_queue*）：主 context 若偶发上报失败把事件
    暂存在 localStorage，直接复制会让每个新 context 用同一批事件 id 重投，撞 events 主键
    → PostgREST 返回 409（应用会逐行补投兜底，但浏览器仍记一条 "Failed to load resource: 409"
    控制台错误，污染「零页面错误」断言）。新会话本就该从空队列开始，不该替别的会话补发。
    """
    state = src_ctx.storage_state()
    for origin in state.get("origins", []):
        origin["localStorage"] = [
            kv for kv in origin.get("localStorage", [])
            if kv.get("name") not in ("youai_track_queue", "youai_track_queue@test")
        ]
    opts = dict(
        viewport={"width": 390, "height": 844},
        device_scale_factor=2,
        is_mobile=True,
        has_touch=True,
        storage_state=state,
    )
    opts.update(kwargs)
    ctx = browser.new_context(**opts)
    ctx.add_init_script(INIT_SCRIPT)
    page = ctx.new_page()
    page.set_default_timeout(15000)
    watch_page_errors(page)
    page.goto(BASE + "/", wait_until="domcontentloaded")
    page.wait_for_selector("body[data-app-ready='1']", timeout=20000)
    page.wait_for_selector("#bloomEntry:not([hidden])", timeout=10000)
    return ctx, page


def rpc_count(page, name):
    return page.evaluate(
        "(n) => ((window.__rpcLog || []).filter((e) => e.name === n)).length", name
    )


def wait_rpc(page, name, prev_count, timeout_ms=8000):
    # 页面内轮询 __rpcLog（wait_for_function，无逐次 CDP 往返；高 RTT 时 40ms 轮询的
    # Python 侧 evaluate 循环本身也会积出可观开销）
    try:
        page.wait_for_function(
            "(arg) => ((window.__rpcLog || []).filter((e) => e.name === arg.name)).length > arg.prev",
            arg={"name": name, "prev": prev_count},
            timeout=timeout_ms,
            polling=40,
        )
        return True
    except PlaywrightTimeoutError:
        print(f"    [等待超时] RPC {name} 完成（{timeout_ms}ms）", flush=True)
        return False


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


def hint_metrics(page):
    """当前轻提示节点的单行截断/越界体检（360 宽必需 scrollWidth <= clientWidth）。"""
    return page.evaluate("""() => {
      const el = document.querySelector('.bloom-hint');
      if (!el) return null;
      const cs = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      return {
        text: (el.textContent || '').trim(),
        shown: el.classList.contains('bloom-hint--show'),
        scrollWidth: el.scrollWidth, clientWidth: el.clientWidth,
        left: r.left, right: r.right, width: r.width,
        within: r.left >= -0.5 && r.right <= innerWidth + 0.5,
        whiteSpace: cs.whiteSpace, textOverflow: cs.textOverflow,
      };
    }""")


def wait_hint(page, text, timeout_ms=6000):
    try:
        page.wait_for_function(
            "(t) => (window.__bloomHints || []).indexOf(t) >= 0",
            arg=text, timeout=timeout_ms, polling=45,
        )
        return True
    except PlaywrightTimeoutError:
        print(f"    [等待超时] 轻提示「{text}」（{timeout_ms}ms）", flush=True)
        return False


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


def visitor_test_set(page, kind=None, released_by=None, released_at=None, month_count=0):
    """仅测试库的今日来访置位（supabase/test-only/bloom-visitor-test.sql）。

    需已登录页面调用（RPC 内校验 auth.uid() 非空）；返回同构快照 + ok。
    kind=None 表示今日无访客（钉住 visitor_day=今天，避免当天随机骰）。
    """
    return page.evaluate(
        """async (args) => {
          const { supabase } = await import('/js/supabase.js');
          const { data, error } = await supabase.rpc('bloom_visitor_test_set', {
            p_kind: args.kind,
            p_released_by: args.released_by,
            p_released_at: args.released_at,
            p_month_count: args.month_count,
          });
          if (error) throw new Error(error.message || String(error));
          return data;
        }""",
        {"kind": kind, "released_by": released_by, "released_at": released_at, "month_count": month_count},
    )


def refresh_bloom(page):
    return page.evaluate("""async () => {
      const mod = await import('/js/bloom.js');
      return await mod.refreshBloomState();
    }""")


def refresh_bloom_settled(page):
    """刷新并等并发去重队列落地：若首调撞上进行中的旧请求（只返回旧 promise 并排队），
    紧随其后的第二调会接上排队的刷新，确保页面内部快照已是最新（进花房照料快照用例前置）。"""
    return page.evaluate("""async () => {
      const mod = await import('/js/bloom.js');
      await mod.refreshBloomState();
      return await mod.refreshBloomState();
    }""")


def latest_rpc_snapshot(page):
    """本页最近一次 bloom_* RPC 响应体里的完整快照（clone 解析完成后即服务端权威响应）。

    约定：最新一条若还没解析出 body 就返回 None（等下一轮轮询，不回退到更旧的快照，
    避免旧值恰好满足条件造成假阳性）；最新条目 body 非快照（如 mark_book_seen）才向前找。
    """
    return page.evaluate("""() => {
      const log = window.__rpcLog || [];
      for (let i = log.length - 1; i >= 0; i--) {
        const e = log[i];
        if (e.body === null) return null;
        const b = e.body;
        if (b && b.wallet && b.state && b.book) return b;
      }
      return null;
    }""")


def wait_state(page, cond, desc, timeout_ms=8000):
    """等服务端状态满足条件：优先复用刚刚 RPC 的响应体，0.6s 未满足才发起真实 GET 回读。"""
    t0 = time.monotonic()

    def probe():
        s = latest_rpc_snapshot(page)
        if s and cond(s):
            return s
        if time.monotonic() - t0 >= 0.6:
            s2 = bloom_snapshot(page)
            if s2 and cond(s2):
                return s2
        return None

    return wait_until(page, probe, timeout_ms=timeout_ms, desc=desc, interval_ms=45)


def wait_state_snap(page, cond, desc, timeout_ms=8000):
    """同 wait_state，但命中时返回命中的快照字典（未命中/超时返回 False）。

    供需要继续断言快照字段（visitor.day / monthCount 等）的用例使用；
    wait_state 只返回布尔值（历史语义，不能下标取值）。
    """
    t0 = time.monotonic()
    hit = {"snap": None}

    def probe():
        s = latest_rpc_snapshot(page)
        if s and cond(s):
            hit["snap"] = s
            return True
        if time.monotonic() - t0 >= 0.6:
            s2 = bloom_snapshot(page)
            if s2 and cond(s2):
                hit["snap"] = s2
                return True
        return False

    ok = wait_until(page, probe, timeout_ms=timeout_ms, desc=desc, interval_ms=45)
    return hit["snap"] if ok else False


def stage_snap(page):
    return page.evaluate(STAGE_JS)


def wait_stage(page, cond, desc, timeout_ms=8000):
    last = {"value": None}

    def probe():
        s = page.evaluate(STAGE_JS)
        last["value"] = s
        return bool(s and cond(s))

    ok = wait_until(page, probe, timeout_ms=timeout_ms, desc=desc, interval_ms=45)
    # 成功返回最后一次快照（真值），超时返回 False（保持旧调用 `ok = wait_stage(...)` 的布尔语义）
    return last["value"] if ok else False


def wait_stage_js(page, pred_js, arg=None, timeout_ms=8000, desc="舞台条件", poll_ms=60):
    """页面内轮询 STAGE_JS 快照（wait_for_function）：动效播放/逐档连点等长等待用。

    pred_js 是 JS 箭头函数文本 `(s, arg) => boolean`；命中返回快照，超时返回 False。
    与 Python 侧 wait_stage 轮询相比，无逐次 CDP 往返，轮询本身不再拖慢动画帧与主线程。
    """
    fn = ("(arg) => { const s = (" + STAGE_JS + ")(); "
          "if (!(s && (" + pred_js + ")(s, arg))) return null; return s; }")
    try:
        handle = page.wait_for_function(fn, arg=arg, timeout=timeout_ms, polling=poll_ms)
        snap = handle.json_value()
        handle.dispose()
        return snap
    except PlaywrightTimeoutError:
        print(f"    [等待超时] {desc}（{timeout_ms}ms）", flush=True)
        return False


def entry_snap(page):
    return page.evaluate(ENTRY_JS)


def wait_entry(page, cond, desc, timeout_ms=8000):
    def probe():
        s = page.evaluate(ENTRY_JS)
        return s if (s and cond(s)) else None
    return wait_until(page, probe, timeout_ms=timeout_ms, desc=desc, interval_ms=45)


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

    ok = wait_until(page, probe, timeout_ms=timeout_ms, desc=desc, interval_ms=45)
    return last["value"] if ok else (last["value"] or {})


def open_showcase(page, species):
    page.locator(f'.bloom-book__card[data-species="{species}"][data-status="bloomed"] .bloom-book__art').click()
    return wait_view(page, lambda v: v["shown"], f"赏花弹层打开（{species}）")


def close_showcase(page):
    page.locator(".bloom-view__close").click()
    wait_until(
        page, lambda: (view_snap(page) or {}).get("shown") is False,
        timeout_ms=4000, desc="赏花弹层关闭", interval_ms=45,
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


def open_stage(page):
    page.locator("#bloomEntry").click()
    wait_until(
        page, lambda: page.locator(".bloom-stage--show").count() > 0,
        timeout_ms=8000, desc="花房打开", interval_ms=45,
    )
    return stage_snap(page)


def close_stage(page):
    if page.locator(".bloom-stage").count() == 0:
        return
    page.locator(".bloom-stage__close").click()
    wait_until(
        page, lambda: page.locator(".bloom-stage").count() == 0,
        timeout_ms=4000, desc="花房关闭", interval_ms=45,
    )


def open_book(page, trigger_selector=".bloom-stage__book"):
    page.locator(trigger_selector).click()
    wait_until(
        page, lambda: (book_snap(page) or {}).get("open") is True,
        timeout_ms=5000, desc="花谱打开", interval_ms=45,
    )
    return book_snap(page)


def bloom_hint_record(page):
    """读取本机新花引导存储（youai_bloom_hints_v1）中当前用户的记录。"""
    return page.evaluate("""() => {
      try {
        const store = JSON.parse(localStorage.getItem('youai_bloom_hints_v1') || 'null') || {};
        const keys = Object.keys(store);
        if (!keys.length) return null;
        const uid = keys[0];
        return { uid, count: keys.length, rec: store[uid] };
      } catch (_e) { return null; }
    }""")


def post_rpc_status(name, payload=None):
    """直接向测试库 PostgREST 发 RPC 请求，返回 HTTP 状态码（用于验证旧 RPC 已被删除）。"""
    url = f"{SUPABASE_URL}/rest/v1/rpc/{name}"
    data = json.dumps(payload or {}).encode("utf-8")
    req = urllib.request.Request(url, data=data, method="POST", headers={
        "apikey": SERVICE_KEY,
        "Authorization": f"Bearer {SERVICE_KEY}",
        "Content-Type": "application/json",
    })
    try:
        with urllib.request.urlopen(req, timeout=10, context=_SSL_CTX) as resp:
            return resp.status
    except urllib.error.HTTPError as e:
        return e.code


def close_book(page):
    page.locator(".bloom-book__back").click()
    wait_until(
        page, lambda: (book_snap(page) or {}).get("open") is False,
        timeout_ms=4000, desc="花谱关闭", interval_ms=45,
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
    """重置 Canvas FX 池日志（花房特效统一在 bloom-canvas-fx.js 的 FX 池中记录）。"""
    page.evaluate("""() => {
      window.__fxLog = [];
      const fx = window.__bloomCanvasFx;
      if (fx && typeof fx.resetFxLog === 'function') fx.resetFxLog();
    }""")


def reset_fx_log(page):
    install_fx_observer(page)


def fx_log(page):
    """读取 Canvas FX 池日志，映射为旧 DOM 类名形态（bloom-fx--<kind>）以复用断言口径。"""
    return page.evaluate("""() => {
      const fx = window.__bloomCanvasFx;
      const d = fx && typeof fx.debug === 'function' ? fx.debug() : null;
      const log = d && d.fx && Array.isArray(d.fx.log) ? d.fx.log : [];
      return log.map((k) => 'bloom-fx--' + k);
    }""")


def canvas_sig(page, selector):
    """读取 2D Canvas 像素签名：a=alpha>8 的像素数，sum=内容校验和（用于断言真实绘制与逐帧变化）。"""
    return page.evaluate("""(sel) => {
      const c = document.querySelector(sel);
      if (!c) return null;
      try {
        const ctx = c.getContext('2d');
        const d = ctx.getImageData(0, 0, c.width, c.height).data;
        let a = 0;
        let sum = 0;
        for (let i = 0; i < d.length; i += 4) {
          if (d[i + 3] > 8) { a += 1; sum = (sum + d[i] * 3 + d[i + 1] * 5 + d[i + 2] * 7 + i) % 1000003; }
        }
        return { w: c.width, h: c.height, a, sum };
      } catch (_e) {
        return { w: c.width, h: c.height, a: -1, sum: 0 };
      }
    }""", selector)


def install_flow_observer(page):
    """记录花房入谱/种子袋演出的状态跃迁（archiveState/seedbagDraw/flycard/bookHit/note/stamp/seedfly）。"""
    page.evaluate("""() => {
      const stage = document.querySelector('.bloom-stage');
      window.__flowLog = [];
      if (!stage) return;
      if (window.__flowObs) window.__flowObs.disconnect();
      const snapFlow = () => {
        const st = document.querySelector('.bloom-stage');
        if (!st) return null;
        const fly = st.querySelector('[data-role="flycard"]');
        const note = st.querySelector('[data-role="archiveNote"]');
        const reveal = st.querySelector('[data-role="seedReveal"]');
        const seedfly = st.querySelector('.bloom-stage__seedflight');
        const book = st.querySelector('.bloom-stage__book');
        const bagBtn = st.querySelector('.bloom-stage__seedbag-btn');
        const visible = (el) => !!el && !el.hidden && getComputedStyle(el).display !== 'none';
        const bookHit = !!(book && book.classList.contains('bloom-stage__book--hit'));
        return {
          archiveState: st.dataset.archiveState || 'idle',
          seedbagDraw: st.dataset.seedbagDraw || 'idle',
          flycard: !!fly,
          flycardOpacity: fly ? parseFloat(getComputedStyle(fly).opacity) : null,
          bookHit,
          bookHitAnim: bookHit ? getComputedStyle(book).animationName : '',
          noteVisible: visible(note),
          noteAnim: visible(note) ? getComputedStyle(note).animationName : '',
          stamp: !!(note && note.querySelector('[data-role="noteStamp"]')),
          revealVisible: visible(reveal),
          seedfly: !!seedfly,
          seedflyOpacity: seedfly ? parseFloat(getComputedStyle(seedfly).opacity) : null,
          bagShaking: !!(bagBtn && bagBtn.classList.contains('is-shaking')),
          bagOpening: !!(bagBtn && bagBtn.classList.contains('is-opening')),
        };
      };
      let last = '';
      const tick = () => {
        const s = snapFlow();
        if (!s) return;
        const key = JSON.stringify(s);
        if (key === last) return;
        last = key;
        window.__flowLog.push({ t: Math.round(performance.now()), ...s });
      };
      window.__flowObs = new MutationObserver(tick);
      window.__flowObs.observe(stage, {
        attributes: true, subtree: true, childList: true,
        attributeFilter: ['class', 'hidden', 'data-archive-state', 'data-seedbag-draw', 'style', 'data-role'],
      });
      tick();
    }""")


def flow_log(page):
    return page.evaluate("() => (window.__flowLog || []).slice()")


def install_seedfly_sampler(page, max_ms=1800):
    page.evaluate("""(maxMs) => {
      window.__seedflyS = [];
      window.__seedflyRun = true;
      const t0 = performance.now();
      const tick = () => {
        const stage = document.querySelector('.bloom-stage');
        const el = stage && stage.querySelector('.bloom-stage__seedflight');
        const garden = stage && stage.querySelector('.bloom-stage__garden');
        if (el && garden) {
          const r = el.getBoundingClientRect();
          const gr = garden.getBoundingClientRect();
          const cs = getComputedStyle(el);
          window.__seedflyS.push({
            t: Math.round(performance.now() - t0),
            x: r.left + r.width / 2 - gr.left, y: r.top + r.height / 2 - gr.top,
            w: r.width, h: r.height, op: parseFloat(cs.opacity), display: cs.display,
          });
        }
        if (performance.now() - t0 > maxMs) { window.__seedflyRun = false; return; }
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    }""", max_ms)


def seedfly_samples(page):
    return page.evaluate("() => (window.__seedflyS || []).slice()")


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


# ===== 2026-12-24 花房改版：测试辅助（四时场景 / 照料 / 花礼 / 双端 Realtime）=====

SECOND_USER = os.environ.get("E2E_SECOND_ACCOUNT", "e2e-beta")

# 仅替换 window.Date 的日期替身：无参 new Date() 与 Date.now() 返回固定时间，其余（带参构造 /
# parse / UTC）仍走真实 Date；不影响 setTimeout / rAF / performance.now 等计时（轮播/动画时长照常真实）。
DATE_STUB_JS = r"""
(() => {
  const RealDate = Date;
  let fixedNow = null;
  function FakeDate(...args) {
    if (!new.target) return new RealDate().toString();
    if (args.length === 0 && fixedNow != null) return new RealDate(fixedNow);
    return new RealDate(...args);
  }
  FakeDate.prototype = RealDate.prototype;
  FakeDate.now = () => (fixedNow != null ? fixedNow : RealDate.now());
  FakeDate.parse = RealDate.parse;
  FakeDate.UTC = RealDate.UTC;
  window.Date = FakeDate;
  window.__bloomRealDate = RealDate;
  window.__setFixedNow = (ms) => { fixedNow = Math.round(Number(ms) || 0); };
  window.__clearFixedNow = () => { fixedNow = null; };
})();
"""

SCENE_JS = r"""() => {
  const stage = document.querySelector('.bloom-stage');
  if (!stage) return null;
  const q = (s) => stage.querySelector(s);
  const qa = (s) => [...stage.querySelectorAll(s)];
  const cs = (el, pseudo) => (el ? getComputedStyle(el, pseudo || null) : null);
  const orb = q('.bloom-scene__orb');
  const clouds = q('.bloom-scene__clouds');
  const cloudGroups = qa('.bloom-clouds__g');
  const scene = q('.bloom-scene');
  const sceneKids = scene ? [...scene.children] : [];
  const orbRect = orb ? orb.getBoundingClientRect() : null;
  const sky = q('.bloom-scene__sky');
  const amb = q('.bloom-stage__ambient');
  const starLayer = q('.bloom-star-layer');
  const part = qa('.bloom-particle');
  const eggs = qa('.bloom-egg');
  const ambLayer = q('.bloom-ambient-layer');
  const ambFireflies = qa('.bloom-ambient-firefly');
  const warmthLayer = q('.bloom-warmth-layer');
  const warmths = qa('.bloom-warmth');
  const st = cs(stage);
  const star = q('.bloom-star');
  const firefly = eggs.find((e) => e.classList.contains('bloom-egg--firefly'));
  const bfly = eggs.find((e) => e.classList.contains('bloom-egg--butterfly'));
  const sparrow = eggs.find((e) => e.classList.contains('bloom-egg--sparrow'));
  const branch = q('.bloom-egg-prop--branch');
  const sparrowSnow = sparrow ? sparrow.querySelector('.bloom-sparrow__snow') : null;
  const branchSnow = branch ? branch.querySelector('.bloom-branch__snow') : null;
  const careWrap = q('.bloom-care');
  const ticker = careWrap ? careWrap.querySelector('.bloom-care__ticker') : null;
  const sig = q('.bloom-sig');
  const particlesHost = q('.bloom-particles');
  const pr = particlesHost ? particlesHost.getBoundingClientRect() : null;
  const sr = stage.getBoundingClientRect();
  const pCanvas = q('.bloom-particles-canvas');
  const eggsCanvasEl = q('.bloom-eggs-canvas');
  const sparrowCanvasEl = q('.bloom-sparrow-canvas');
  const fxCanvasEl = q('.bloom-fx-canvas');
  const fx = window.__bloomCanvasFx || null;
  const fxDbg = fx && typeof fx.debug === 'function' ? fx.debug() : null;
  const env = (fxDbg && fxDbg.env) || { total: 0, kinds: {}, depths: {}, w: 0, h: 0, canvas: null, time: '', season: '' };
  const envK = env.kinds || {};
  const envD = env.depths || {};
  const fxFireflies = (fxDbg && fxDbg.fireflies) || [];
  const fxState = (fxDbg && fxDbg.fx) || { active: 0, activeKinds: {}, log: [], lastFeed: null, lastSeedbag: null, items: [] };
  const dprNow = Math.min(2.5, window.devicePixelRatio || 1);
  const canvasInfo = (c) => {
    if (!c) return null;
    const r = c.getBoundingClientRect();
    const s = cs(c);
    return {
      cls: String(c.className || ''),
      parentCls: c.parentElement ? String(c.parentElement.className || '') : '',
      z: s.zIndex, display: s.display, pos: s.position, pe: s.pointerEvents,
      aria: c.getAttribute('aria-hidden') || '',
      w: c.width, h: c.height,
      cssW: Math.round(r.width), cssH: Math.round(r.height),
      stageW: Math.round(sr.width), stageH: Math.round(sr.height),
      dpr: env.canvas ? env.canvas.dpr : dprNow,
    };
  };
  const vis = (el) => {
    if (!el) return false;
    const s = cs(el);
    if (el.hidden || s.display === 'none' || s.visibility === 'hidden') return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  return {
    time: stage.dataset.time || '',
    season: stage.dataset.season || '',
    motion: stage.classList.contains('bloom-stage--motion'),
    stable: document.documentElement.classList.contains('e2e-stable'),
    vars: {
      skyTop: st.getPropertyValue('--sky-top').trim(),
      skyMid: st.getPropertyValue('--sky-mid').trim(),
      orbSize: st.getPropertyValue('--orb-size').trim(),
      orbX: st.getPropertyValue('--orb-x').trim(),
      orbY: st.getPropertyValue('--orb-y').trim(),
      wash: st.getPropertyValue('--season-wash').trim(),
    },
    skyBg: sky ? cs(sky).backgroundImage : '',
    orb: orb ? {
      w: cs(orb).width, h: cs(orb).height,
      boxShadow: cs(orb).boxShadow,
      mask: cs(orb).maskImage || cs(orb).webkitMaskImage || '',
      webkitMask: cs(orb).webkitMaskImage || '',
      filter: cs(orb).filter,
      bg: cs(orb).backgroundImage,
    } : null,
    orbGeo: orb && orbRect ? {
      cx: sr.width ? ((orbRect.left + orbRect.width / 2 - sr.left) / sr.width) * 100 : 0,
      cy: sr.height ? ((orbRect.top + orbRect.height / 2 - sr.top) / sr.height) * 100 : 0,
      transDur: cs(orb).transitionDuration,
      transProp: cs(orb).transitionProperty,
    } : null,
    clouds: {
      exists: !!clouds,
      groups: cloudGroups.length,
      dawn: cloudGroups[0] ? cs(cloudGroups[0]).opacity : '',
      day: cloudGroups[1] ? cs(cloudGroups[1]).opacity : '',
      dusk: cloudGroups[2] ? cs(cloudGroups[2]).opacity : '',
      paths: clouds ? clouds.querySelectorAll('path').length : 0,
      transDur: cloudGroups[0] ? cs(cloudGroups[0]).transitionDuration : '',
      order: sceneKids.map((el) => String(el.className || '').split(' ')[0]),
    },
    ambientFilter: amb ? cs(amb).filter : null,
    ambientCount: qa('.bloom-stage__ambient').length,
    canvasLayers: {
      particles: canvasInfo(pCanvas),
      eggs: canvasInfo(eggsCanvasEl),
      sparrow: canvasInfo(sparrowCanvasEl),
      fx: canvasInfo(fxCanvasEl),
    },
    particles: {
      total: env.total || 0,
      petal: envK.petal || 0,
      leaf: envK.leaf || 0,
      snow: envK.snow || 0,
      dust: envK.dust || 0,
      gold: envK.gold || 0,
      far: envD.far || 0,
      near: envD.near || 0,
      envTime: env.time || '',
      envSeason: env.season || '',
      envW: Math.round(env.w || 0),
      envH: Math.round(env.h || 0),
      domCount: part.length,
      canvas: !!pCanvas,
      canvasDisplay: pCanvas ? cs(pCanvas).display : '',
      canvasW: pCanvas ? pCanvas.width : 0,
      canvasH: pCanvas ? pCanvas.height : 0,
      canvasCssW: pCanvas ? Math.round(pCanvas.getBoundingClientRect().width) : 0,
      canvasCssH: pCanvas ? Math.round(pCanvas.getBoundingClientRect().height) : 0,
      canvasAria: pCanvas ? (pCanvas.getAttribute('aria-hidden') || '') : '',
      canvasPe: pCanvas ? cs(pCanvas).pointerEvents : '',
      canvasPos: pCanvas ? cs(pCanvas).position : '',
      dpr: env.canvas ? env.canvas.dpr : dprNow,
      hostRatio: pr && sr.height ? pr.height / sr.height : 0,
      html: particlesHost ? particlesHost.innerHTML.slice(0, 200) : '',
    },
    eggs: {
      total: eggs.length,
      leaving: eggs.filter((e) => e.classList.contains('is-leaving')).length,
      butterfly: eggs.filter((e) => e.classList.contains('bloom-egg--butterfly')).length,
      firefly: eggs.filter((e) => e.classList.contains('bloom-egg--firefly')).length,
      fireflyVisible: eggs.filter((e) => e.classList.contains('bloom-egg--firefly') && vis(e)).length,
      fireflyAnim: firefly ? {
        anim: cs(firefly).animationName,
        dur: cs(firefly).animationDuration,
        pe: cs(firefly).pointerEvents,
        cls: [...firefly.classList],
        spot: firefly.dataset.spot || '',
        transform: firefly.style.transform || '',
        fxX: firefly.style.getPropertyValue('--fx-x'),
        fxY: firefly.style.getPropertyValue('--fx-y'),
        dotAnim: cs(firefly.querySelector('.bloom-egg__dot')).animationName,
        dotDur: cs(firefly.querySelector('.bloom-egg__dot')).animationDuration,
        dotDelay: cs(firefly.querySelector('.bloom-egg__dot')).animationDelay,
        glowDur: firefly.style.getPropertyValue('--glow-dur'),
        glowDelay: firefly.style.getPropertyValue('--glow-delay'),
        dotOpacity: cs(firefly.querySelector('.bloom-egg__dot')).opacity,
      } : null,
      butterflyAnim: bfly ? {
        innerVis: cs(bfly.querySelector('.bloom-egg__inner')).visibility,
        innerAnim: cs(bfly.querySelector('.bloom-egg__inner')).animationName,
        innerDur: cs(bfly.querySelector('.bloom-egg__inner')).animationDuration,
        wingsAnim: cs(bfly.querySelector('.bloom-bfly__wings')).animationName,
        wingsDur: cs(bfly.querySelector('.bloom-bfly__wings')).animationDuration,
        bflyAnim: cs(bfly).animationName,
        bflyDur: cs(bfly).animationDuration,
        pe: cs(bfly).pointerEvents,
        aria: bfly.getAttribute('aria-label') || '',
        rect: (() => { const r = bfly.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)]; })(),
      } : null,
      sparrow: eggs.filter((e) => e.classList.contains('bloom-egg--sparrow')).length,
      branch: qa('.bloom-egg-prop--branch').length, branchBare: !!branch && branch.classList.contains('is-bare'), branchSnowOpacity: branchSnow ? cs(branchSnow).opacity : '',
      sparrowCanvas: qa('.bloom-sparrow-canvas').length,
      sparrowFxActive: !!window.__bloomSparrowFx,
      sparrowAnim: sparrow ? {
        innerVis: cs(sparrow.querySelector('.bloom-egg__inner')).visibility,
        innerAnim: cs(sparrow.querySelector('.bloom-egg__inner')).animationName,
        innerDur: cs(sparrow.querySelector('.bloom-egg__inner')).animationDuration,
        tailAnim: cs(sparrow.querySelector('.bloom-sparrow__tail')).animationName,
        tailDur: cs(sparrow.querySelector('.bloom-sparrow__tail')).animationDuration,
        eyeAnim: cs(sparrow.querySelector('.bloom-sparrow__eye')).animationName,
        eyeDur: cs(sparrow.querySelector('.bloom-sparrow__eye')).animationDuration,
        wingsOpacity: cs(sparrow.querySelector('.bloom-sparrow__wings')).opacity,
        snowAnim: sparrowSnow ? cs(sparrowSnow).animationName : '',
        snowDur: sparrowSnow ? cs(sparrowSnow).animationDuration : '',
        snowOpacity: sparrowSnow ? cs(sparrowSnow).opacity : '',
        snowPaths: sparrow.querySelectorAll('.bloom-sparrow__snow path').length,
        pe: cs(sparrow).pointerEvents,
        aria: sparrow.getAttribute('aria-label') || '',
        gone: sparrow.classList.contains('is-gone'),
        fly: sparrow.classList.contains('is-fly'),
        canvasFly: sparrow.classList.contains('is-canvas-fly'),
        leaving: sparrow.classList.contains('is-leaving'),
        rect: (() => { const r = sparrow.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)]; })(),
        branchShakeAnim: branch ? cs(branch).animationName : '',
        branchShakeDur: branch ? cs(branch).animationDuration : '',
        branchPe: branch ? cs(branch).pointerEvents : '',
        branchSnowAnim: branchSnow ? cs(branchSnow).animationName : '',
        branchSnowDur: branchSnow ? cs(branchSnow).animationDuration : '',
        branchSnowOpacity: branchSnow ? cs(branchSnow).opacity : '',
        branchSnowPaths: branch ? branch.querySelectorAll('.bloom-branch__snow path').length : 0,
      } : null,
    },
    fx: {
      motion: fxDbg ? fxDbg.motion : null,
      bfly: fxDbg ? fxDbg.bfly : null,
      sparrow: fxDbg ? fxDbg.sparrow : null,
      fireflies: fxFireflies,
      active: fxState.active || 0,
      activeKinds: fxState.activeKinds || {},
      log: fxState.log || [],
      lastFeed: fxState.lastFeed || null,
      lastSeedbag: fxState.lastSeedbag || null,
      items: fxState.items || [],
    },
    ambient: {
      layer: !!ambLayer,
      layerZ: ambLayer ? cs(ambLayer).zIndex : '',
      layerPe: ambLayer ? cs(ambLayer).pointerEvents : '',
      count: ambFireflies.length,
      anim: ambFireflies[0] ? cs(ambFireflies[0]).animationName : '',
      dur: ambFireflies[0] ? cs(ambFireflies[0]).animationDuration : '',
      dotAnim: ambFireflies[0] && ambFireflies[0].firstElementChild ? cs(ambFireflies[0].firstElementChild).animationName : '',
      dotDur: ambFireflies[0] && ambFireflies[0].firstElementChild ? cs(ambFireflies[0].firstElementChild).animationDuration : '',
      dotDelay: ambFireflies[0] && ambFireflies[0].firstElementChild ? cs(ambFireflies[0].firstElementChild).animationDelay : '',
      dotOpacity: ambFireflies[0] && ambFireflies[0].firstElementChild ? cs(ambFireflies[0].firstElementChild).opacity : '',
      dotAnims: ambFireflies.map((e) => (e.firstElementChild ? cs(e.firstElementChild).animationName : '')),
      dotDurs: ambFireflies.map((e) => (e.firstElementChild ? cs(e.firstElementChild).animationDuration : '')),
      dotDelays: ambFireflies.map((e) => (e.firstElementChild ? cs(e.firstElementChild).animationDelay : '')),
      glowVarsDur: ambFireflies.map((e) => e.style.getPropertyValue('--glow-dur')),
      glowVarsDelay: ambFireflies.map((e) => e.style.getPropertyValue('--glow-delay')),
      transforms: ambFireflies.map((e) => e.style.transform || ''),
      spots: ambFireflies.map((e) => e.dataset.spot || ''),
    },
    warmth: {
      layer: !!warmthLayer,
      layerZ: warmthLayer ? cs(warmthLayer).zIndex : '',
      layerPe: warmthLayer ? cs(warmthLayer).pointerEvents : '',
      count: warmths.length,
      kind: warmths[0] ? (warmths[0].dataset.warmth || '') : '',
      aria: warmths[0] ? (warmths[0].getAttribute('aria-label') || '') : '',
      pop: warmths[0] ? warmths[0].classList.contains('is-pop') : false,
      pe: warmths[0] ? cs(warmths[0]).pointerEvents : '',
      svgAnim: warmths[0] && warmths[0].querySelector('svg') ? cs(warmths[0].querySelector('svg')).animationName : '',
      glowAnim: warmths[0] && warmths[0].querySelector('.bloom-warmth__glow') ? cs(warmths[0].querySelector('.bloom-warmth__glow')).animationName : '',
      rect: warmths[0] ? (() => { const r = warmths[0].getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom, w: r.width, h: r.height }; })() : null,
    },
    starLayer: starLayer ? {
      opacity: cs(starLayer).opacity,
      transProp: cs(starLayer).transitionProperty,
      transDur: cs(starLayer).transitionDuration,
    } : null,
    stars: qa('.bloom-star').length,
    star: star ? {
      pe: cs(star).pointerEvents,
      anim: cs(star, '::before').animationName,
      dur: cs(star, '::before').animationDuration,
      opacity: cs(star, '::before').opacity,
    } : null,
    floats: qa('.bloom-float').length,
    care: careWrap ? {
      text: ticker ? ticker.textContent : '',
      height: cs(careWrap).height,
      switching: careWrap.classList.contains('is-switching'),
      dots: careWrap.querySelectorAll('.bloom-care__dot').length,
      childCount: careWrap.children.length,
      tickerChildCount: ticker ? ticker.children.length : 0,
      transProp: ticker ? cs(ticker).transitionProperty : '',
      transDur: ticker ? cs(ticker).transitionDuration : '',
    } : null,
    sig: sig ? {
      show: sig.classList.contains('is-show'),
      text: (q('[data-role="sigText"]') || {}).textContent || '',
      anim: cs(sig).animationName,
      dur: cs(sig).animationDuration,
      opacity: cs(sig).opacity,
      padding: cs(sig).padding,
      dots: sig.querySelectorAll('.bloom-sig__dot, [data-role="sigDot"]').length,
      rect: (() => { const r = sig.getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom }; })(),
    } : null,
    colorDots: qa('.bloom-care__dot, .bloom-sig__dot, [data-role="sigDot"]').length,
  };
}"""

TEST_PANEL_JS = r"""() => {
  const stage = document.querySelector('.bloom-stage');
  if (!stage) return null;
  const q = (s) => stage.querySelector(s);
  const rect = (el) => {
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, w: r.width, h: r.height };
  };
  const overlap = (a, b) => {
    if (!a || !b) return false;
    return !(a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom);
  };
  const toggle = q('[data-role="testSceneToggle"]');
  const panel = q('[data-role="testPanel"]');
  const closeBtn = q('.bloom-stage__close');
  const resetBtn = q('.bloom-stage__testreset');
  const noteEl = q('.bloom-testctl__note');
  const chips = [...stage.querySelectorAll('[data-test-kind]')].map((c) => ({
    kind: c.dataset.testKind, val: c.dataset.testVal, label: c.textContent,
    pressed: c.getAttribute('aria-pressed'), disabled: c.disabled,
  }));
  const toggleRect = rect(toggle);
  const resetRect = (resetBtn && !resetBtn.hidden) ? rect(resetBtn) : null;
  const panelRect = rect(panel);
  const stageRect = rect(stage);
  const tcs = toggle ? getComputedStyle(toggle) : null;
  const pcs = panel ? getComputedStyle(panel) : null;
  const panelVisible = !!panel && panel.hidden === false && pcs.display !== 'none'
    && panelRect.w > 0 && panelRect.h > 0;
  return {
    hasToggle: !!toggle, hasPanel: !!panel,
    toggleCount: document.querySelectorAll('[data-role="testSceneToggle"]').length,
    panelCount: document.querySelectorAll('[data-role="testPanel"]').length,
    toggleVisible: !!toggle && toggle.offsetParent !== null && toggleRect.w > 0 && toggleRect.h > 0,
    toggleText: toggle ? toggle.textContent : '',
    toggleAria: toggle ? toggle.getAttribute('aria-label') : '',
    expanded: toggle ? toggle.getAttribute('aria-expanded') : '',
    toggleRect, closeRect: rect(closeBtn), resetRect, panelRect, stageRect,
    toggleOverlapClose: toggle ? overlap(toggleRect, rect(closeBtn)) : null,
    toggleOverlapReset: toggle && resetRect ? overlap(toggleRect, resetRect) : null,
    panelOverlapToggle: panel && toggle ? overlap(panelRect, toggleRect) : null,
    panelHidden: panel ? panel.hidden : null,
    panelDisplay: pcs ? pcs.display : '',
    panelVisible,
    panelZ: pcs ? pcs.zIndex : '',
    toggleZ: tcs ? tcs.zIndex : '',
    togglePos: tcs ? tcs.position : '',
    chips, note: noteEl ? noteEl.textContent : '',
    testResetVisible: !!resetBtn && !resetBtn.hidden && rect(resetBtn).w > 0,
  };
}"""

GIFT_SHEET_JS = r"""() => {
  const el = document.querySelector('.bloom-sheet');
  if (!el) return null;
  const q = (s) => el.querySelector(s);
  const card = q('.bloom-sheet__card');
  const notice = q('[data-role="sheetNotice"]');
  const send = q('[data-role="sheetSend"]');
  const art = q('[data-role="sheetArt"]');
  const cs = (n) => getComputedStyle(n);
  const r = card ? card.getBoundingClientRect() : null;
  return {
    exists: true,
    hidden: el.hidden,
    show: el.classList.contains('bloom-sheet--show'),
    motion: el.classList.contains('bloom-motion'),
    aria: el.getAttribute('aria-label') || '',
    title: (q('.bloom-sheet__title') || {}).textContent || '',
    name: (q('[data-role="sheetName"]') || {}).textContent || '',
    lang: (q('[data-role="sheetLang"]') || {}).textContent || '',
    quota: (q('[data-role="sheetQuota"]') || {}).textContent || '',
    noticeHidden: notice ? notice.hidden : null,
    notice: notice ? notice.textContent : '',
    sendDisabled: send ? send.disabled : null,
    cancelText: (q('[data-act="sheet-cancel"]') || {}).textContent || '',
    sendText: send ? send.textContent : '',
    artSvgCount: art ? art.querySelectorAll('svg').length : 0,
    transitionDur: cs(el).transitionDuration,
    cardTransitionDur: card ? cs(card).transitionDuration : '',
    cardTransform: card ? cs(card).transform : '',
    within: !!r && r.left >= -1 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1,
  };
}"""

GIFT_REVEAL_JS = r"""() => {
  const el = document.querySelector('.bloom-gift');
  if (!el) return null;
  const q = (s) => el.querySelector(s);
  const card = q('[data-role="giftCard"]');
  const art = q('[data-role="giftArt"]');
  const btn = q('[data-act="gift-accept"]');
  const again = q('[data-act="gift-again"]');
  const cs = (n) => getComputedStyle(n);
  const r = card ? card.getBoundingClientRect() : null;
  return {
    exists: true,
    hidden: el.hidden,
    show: el.classList.contains('bloom-gift--show'),
    motion: el.classList.contains('bloom-motion'),
    aria: el.getAttribute('aria-label') || '',
    bowExists: !!q('.bloom-gift__bow'),
    eyebrow: (q('.bloom-gift__eyebrow') || {}).innerText || '',
    eyebrowName: (q('.bloom-gift__eyebrow b') || {}).textContent || '',
    name: (q('.bloom-gift__name') || {}).textContent || '',
    lang: (q('.bloom-gift__lang') || {}).textContent || '',
    date: (q('.bloom-gift__date') || {}).textContent || '',
    acceptText: btn ? btn.textContent : '',
    againText: again ? again.textContent : '',
    artSvgCount: art ? art.querySelectorAll('svg').length : 0,
    transitionDur: cs(el).transitionDuration,
    cardTransitionDur: card ? cs(card).transitionDuration : '',
    cardTransform: card ? cs(card).transform : '',
    within: !!r && r.left >= -1 && r.right <= innerWidth + 1 && r.top >= -1 && r.bottom <= innerHeight + 1,
  };
}"""

BELL_JS = r"""() => {
  const bell = document.getElementById('noteBell');
  if (!bell) return null;
  const heart = bell.querySelector('.note-bell__heart-shape');
  const flower = bell.querySelector('.note-bell__flower-shape');
  const modal = document.getElementById('noteModal');
  return {
    hidden: bell.hidden,
    kind: bell.dataset.kind || '',
    aria: bell.getAttribute('aria-label') || '',
    title: bell.getAttribute('title') || '',
    glow: bell.classList.contains('note-bell--glow'),
    heartDisplay: heart ? getComputedStyle(heart).display : '',
    flowerDisplay: flower ? getComputedStyle(flower).display : '',
    hasHeartShape: !!heart,
    hasFlowerShape: !!flower,
    modalHidden: modal ? modal.hidden : null,
  };
}"""

HEART_JS = r"""() => {
  const h = document.getElementById('anniHeart');
  if (!h) return null;
  const cs = getComputedStyle(h);
  const d = window.__bloomHeartFlight || null;
  return {
    cls: [...h.classList],
    receive: h.classList.contains('topbar__heart--receive'),
    motion: h.classList.contains('heart-motion'),
    flat: h.classList.contains('heart-flat'),
    anim: cs.animationName,
    dur: cs.animationDuration,
    canvases: document.querySelectorAll('.bloom-heart-canvas').length,
    debug: d ? {
      layer: !!d.layer, active: !!d.active, flights: d.flights || 0, sparks: d.sparks || 0,
      kinds: (d.kinds || []).slice(), lastKind: d.lastKind || '', lastBurst: d.lastBurst || 0,
      lastStart: d.lastStart || null, lastEnd: d.lastEnd || null, lastArc: d.lastArc || null,
      arrived: d.arrived || 0, reducedSkips: d.reducedSkips || 0,
    } : null,
  };
}"""

FLYER_JS = r"""() => {
  const d = window.__bloomHeartFlight || null;
  const canvas = document.querySelector('.bloom-heart-canvas');
  const cs = (el) => getComputedStyle(el);
  const debug = d ? {
    layer: !!d.layer, active: !!d.active, flights: d.flights || 0, sparks: d.sparks || 0,
    kinds: (d.kinds || []).slice(), lastKind: d.lastKind || '', lastBurst: d.lastBurst || 0,
    lastStart: d.lastStart || null, lastEnd: d.lastEnd || null, lastArc: d.lastArc || null,
    arrived: d.arrived || 0, reducedSkips: d.reducedSkips || 0,
  } : null;
  const flyers = document.querySelectorAll('.bloom-flyer').length;
  const petals = document.querySelectorAll('.bloom-fly-petal').length;
  const heartPetals = document.querySelectorAll('.bloom-heart-petal').length;
  const heartCanvasCount = document.querySelectorAll('.bloom-heart-canvas').length;
  if (!canvas) return { debug, canvas: null, flyers, petals, heartPetals, heartCanvasCount, painted: 0 };
  const r = canvas.getBoundingClientRect();
  const s = cs(canvas);
  let painted = -1;
  try {
    const ctx = canvas.getContext('2d');
    const px = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    painted = 0;
    for (let i = 3; i < px.length; i += 4) if (px[i] > 8) painted += 1;
  } catch (_e) { painted = -1; }
  return {
    debug,
    canvas: {
      parentIsBody: canvas.parentElement === document.body,
      cls: [...canvas.classList],
      pos: s.position, z: s.zIndex, pe: s.pointerEvents, display: s.display,
      margin: s.margin,
      inset: [s.top, s.right, s.bottom, s.left].join('/'),
      w: canvas.width, h: canvas.height,
      cssW: Math.round(r.width), cssH: Math.round(r.height),
      vw: window.innerWidth, vh: window.innerHeight,
      dpr: Math.min(2.5, window.devicePixelRatio || 1),
      aria: canvas.getAttribute('aria-hidden') || '',
    },
    painted,
    flyers, petals, heartPetals, heartCanvasCount,
  };
}"""

ARRIVAL_JS = r"""() => {
  const h = document.getElementById('anniHeart');
  const hcs = h ? getComputedStyle(h) : null;
  const d = window.__bloomHeartFlight || null;
  const canvas = document.querySelector('.bloom-heart-canvas');
  let painted = 0;
  if (canvas) {
    try {
      const px = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
      for (let i = 3; i < px.length; i += 4) if (px[i] > 8) painted += 1;
    } catch (_e) { painted = 0; }
  }
  return {
    heart: h ? {
      cls: [...h.classList],
      receive: h.classList.contains('topbar__heart--receive'),
      motion: h.classList.contains('heart-motion'),
      anim: hcs.animationName,
      dur: hcs.animationDuration,
    } : null,
    debug: d ? {
      layer: !!d.layer, active: !!d.active, flights: d.flights || 0, sparks: d.sparks || 0,
      kinds: (d.kinds || []).slice(), lastKind: d.lastKind || '', lastBurst: d.lastBurst || 0,
      arrived: d.arrived || 0, lastArc: d.lastArc || null,
    } : null,
    canvasCount: document.querySelectorAll('.bloom-heart-canvas').length,
    flyers: document.querySelectorAll('.bloom-flyer, .bloom-fly-petal, .bloom-heart-petal').length,
    sparksPainted: painted,
  };
}"""


def wait_js(page, expr, arg=None, timeout_ms=6000, desc="DOM 条件", polling=45):
    """等待页面内条件成立；超时打印而非抛出（交给断言给出证据）。"""
    try:
        page.wait_for_function(expr, arg=arg, timeout=timeout_ms, polling=polling)
        return True
    except PlaywrightTimeoutError:
        print(f"    [等待超时] {desc}（{timeout_ms}ms）", flush=True)
        return False


def shanghai_day_keys():
    """Asia/Shanghai 自然日：今天 / 昨天 / 前天（与 RPC 的 day_key 口径一致）。"""
    now_sh = datetime.now(timezone(timedelta(hours=8)))
    today = now_sh.date()
    return today.isoformat(), (today - timedelta(days=1)).isoformat(), (today - timedelta(days=2)).isoformat()


def set_scene_time(page, y, m, d, h):
    """设置日期替身并派发 visibilitychange → applyScene 立即按新四时重建粒子/彩蛋；等补拉完成。"""
    n = rpc_count(page, "bloom_get_state")
    page.evaluate(
        """({ y, m, d, h }) => {
          try { localStorage.setItem('bloom_test_day', new Date((window.__bloomRealDate ? window.__bloomRealDate.now() : Date.now()) + 8 * 3600 * 1000).toISOString().slice(0, 10)); } catch (_e) {} window.__setFixedNow(new Date(y, m - 1, d, h, 0, 0).getTime());
          document.dispatchEvent(new Event('visibilitychange'));
        }""",
        {"y": y, "m": m, "d": d, "h": h},
    )
    return wait_rpc(page, "bloom_get_state", n, timeout_ms=8000)


def clear_scene_time(page):
    n = rpc_count(page, "bloom_get_state")
    page.evaluate("""() => {
      if (window.__clearFixedNow) window.__clearFixedNow(); try { localStorage.removeItem('bloom_test_day'); } catch (_e) {}
      document.dispatchEvent(new Event('visibilitychange'));
    }""")
    return wait_rpc(page, "bloom_get_state", n, timeout_ms=8000)


def click_test_chip(page, kind, val):
    """点击测试面板的 chip（真实鼠标事件；顶栏/面板静态元素可直接 click）。"""
    page.locator(
        f'[data-role="testPanel"] [data-test-kind="{kind}"][data-test-val="{val}"]'
    ).click(timeout=5000)


def channel_topics(page):
    return page.evaluate("""async () => {
      const { supabase } = await import('/js/supabase.js');
      if (typeof supabase.getChannels !== 'function') return null;
      return supabase.getChannels().map((c) => c.topic || '');
    }""")


def toast_showing(page):
    return page.evaluate("""() => {
      const t = document.getElementById('toast');
      return !!(t && t.classList.contains('toast--show'));
    }""")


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
        "初始快照：水 1 / 肥 0 / 玫瑰 0 养分 / 花谱仅玫瑰待盛开 / lockedCount=29 / 无 newUnlock、无 book_seen_at",
        init_snap["wallet"] == {"water": 1, "fertilizer": 0}
        and state_core(init_snap) == {"phase": "planted", "species": "rose", "nutrients": 0, "overflow": 0, "fed": False}
        and len(init_snap["book"]) == 1
        and init_snap["book"][0]["species"] == "rose"
        and init_snap["book"][0]["status"] == "waiting"
        and init_snap["lockedCount"] == 29
        and "newUnlock" not in init_snap
        and "book_seen_at" not in init_snap["wallet"],
        str(init_snap),
    )
    init_hint = bloom_hint_record(page)
    check(
        "首次进入本机引导基线：按当前用户建记录 init=true，当前无已盛开→entry/card 为空",
        init_hint is not None and init_hint["count"] == 1 and init_hint["rec"]["init"] is True
        and init_hint["rec"]["entry"] == [] and init_hint["rec"]["card"] == [],
        str(init_hint),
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
        "花房只保留：左上纯图标花谱按钮（44×44/aria=花谱/对比度色）、右上关闭、测试重置、植物、资源栏、花名、进度条、阶段文案",
        st["bookBtnVisible"] and st["closeVisible"] and st["plantAria"] == "一株正在生长的玫瑰"
        and st["testResetVisible"] is True and st["testResetText"] == "测试重置"
        and st["name"] == "玫瑰" and st["copy"] == STAGE_COPY[0]
        and st["water"] == "1" and st["fertilizer"] == "0"
        and st["waterDisabled"] is False and st["fertDisabled"] is True
        and st["fertAriaDisabled"] == "true"
        and st["overflowHidden"] is True
        and st["seedbagVisible"] is False and st["doneActionVisible"] is False
        and st["seedbagBtnVisible"] is False and st["bagMetaExists"] is False and st["bagMetaVisible"] is False
        and st["archiveActionVisible"] is False and st["archiveActionHidden"] is True
        and st["archiveActionText"] == "收进花谱" and st["archiveActionInInfo"] is True
        and st["archiveNoteVisible"] is False and st["archiveNoteStampExists"] is False
        and st["seedRevealVisible"] is False
        and st["archiveState"] == "idle" and st["seedbagState"] == "idle"
        and st["bookTipVisible"] is False and st["bookLit"] is False and st["bookDotExists"] is False
        and st["doneActionHidden"] is True
        and st["g"] == "0.000" and st["evCounts"]["svg"] == 1
        and st["motion"] is False
        and page.locator(".bloom-stage__bloomhint").count() == 0
        and page.locator(".bloom-stage__archive").count() == 0
        and page.locator(".bloom-archive__btn").count() == 0
        and page.locator(".bloom-stage__chooser").count() == 0
        and page.locator('[data-role="bookDot"]').count() == 0,
        str(st),
    )
    book_style = page.evaluate("""() => {
      const b = document.querySelector('.bloom-stage__book');
      if (!b) return null;
      const r = b.getBoundingClientRect();
      const cs = getComputedStyle(b);
      return {
        w: r.width, h: r.height, aria: b.getAttribute('aria-label') || '',
        color: cs.color, text: (b.innerText || '').trim(),
        lit: b.classList.contains('bloom-stage__book--lit'),
        svgCount: b.querySelectorAll('svg').length,
      };
    }""")
    check(
        "花谱入口纯图标：无文字/胶囊、热区 44×44、aria-label=花谱、默认对比度 #8a7f82、未点亮（无 --lit）",
        book_style is not None and book_style["w"] >= 44 and book_style["h"] >= 44
        and book_style["aria"] == "花谱" and book_style["text"] == ""
        and book_style["svgCount"] == 1 and book_style["lit"] is False
        and book_style["color"] in ("rgb(138, 127, 130)", "rgb(138,127,130)"),
        str(book_style),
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
        and page.evaluate("""() => {
          const fx = window.__bloomCanvasFx;
          const d = fx && typeof fx.debug === 'function' ? fx.debug() : null;
          return !d || (d.fx.active === 0 && d.fx.log.length === 0);
        }"""),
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
        seedBagAnim: gcs('.bloom-seedbag__bag', 'animationName'),
        seedBagMouthAnim: gcs('.bloom-seedbag__mouth', 'animationName'),
        noteAnim: gcs('.bloom-stage__note', 'animationName'),
        revealAnim: gcs('.bloom-stage__reveal', 'animationName'),
        bookAnim: gcs('.bloom-stage__book', 'animationName'),
        archiveBtnTransition: gcs('.bloom-stage__archivebtn', 'transitionProperty'),
        stageTransition: gcs('.bloom-stage', 'transitionProperty'),
        copySpanTransition: gcs('.bloom-stage__copy span', 'transitionProperty'),
        progressFillTransition: gcs('.bloom-stage__progress-fill', 'transitionProperty'),
        viewTransition: gcs('.bloom-view', 'transitionProperty'),
        viewCardTransition: gcs('.bloom-view__card', 'transitionProperty'),
      };
    }""")
    check(
        "e2e-stable + 降级（__e2e_fx_off=1）下花房无动画/过渡（entry/hint/种子袋/花笺/书本 动画 none，stage/copy/进度条/赏花弹层过渡 none，motion 类不存在）",
        css_deg["entryAnim"] in ("none", "missing") and css_deg["hintAnim"] == "none"
        and css_deg["hintTransition"] == "none"
        and all(css_deg[k] == "none" for k in ("seedBagAnim", "seedBagMouthAnim", "noteAnim", "revealAnim", "bookAnim"))
        and css_deg["archiveBtnTransition"] == "none" and css_deg["stageTransition"] == "none"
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
    check("新建待办入账：花肥 +1 且弹「新建待办 · 花肥 +1」", wait_hint(page, "新建待办 · 花肥 +1") and bloom_snapshot(page)["wallet"]["fertilizer"] == 1, str(hints(page)))
    todo1 = rest("GET", f"todos?select=id,created_by&text=eq.{urllib.request.quote(t1)}")[0]
    ledger_create = get_ledger("create")
    check(
        "新建入账账本落 1 条（reason=create，ref_id=待办 id）",
        len(ledger_create) == 1 and ledger_create[0]["ref_id"] == todo1["id"],
        str(ledger_create),
    )
    dup_create = rpc_page(page, "bloomTodoReward", todo1["id"], "create")
    check(
        "重复调用新建入账被服务端拒绝（already_rewarded，不重复加花肥）",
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
            "对方创建的待办调用新建入账返回 not_owner 且不加花肥",
            steal["ok"] is False and steal["reason"] == "not_owner" and steal["wallet"]["fertilizer"] == 1,
            str(steal),
        )

    # 完成 +2
    reset_hints(page)
    rpc_before = rpc_count(page, "bloom_todo_reward")
    page.locator(f'.todo:has-text("{t1}") .todo__check').click()
    wait_rpc(page, "bloom_todo_reward", rpc_before)
    check(
        "完成待办入账：花肥 +2 且弹「完成待办 · 花肥 +2」",
        wait_hint(page, "完成待办 · 花肥 +2") and wait_state(page, lambda s: s["wallet"]["fertilizer"] == 3, "花肥余额 3")
        and len(get_ledger("complete")) == 1,
        lambda: str(hints(page)) + " " + str(bloom_snapshot(page)["wallet"]),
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
    check("取消完成不发入账（花肥仍为 3）", bloom_snapshot(page)["wallet"]["fertilizer"] == 3)
    reset_hints(page)
    rpc_before = rpc_count(page, "bloom_todo_reward")
    page.locator(f'.todo:has-text("{t1}") .todo__check').click()
    wait_rpc(page, "bloom_todo_reward", rpc_before)
    page.wait_for_timeout(350)  # 等前端把 RPC 结果落地（ok=false 不弹提示）
    check(
        "取消后再完成不重复入账（无入账提示、花肥仍 3、账本仍 1 条）",
        "完成待办 · 花肥 +2" not in hints(page)
        and bloom_snapshot(page)["wallet"]["fertilizer"] == 3
        and len(get_ledger("complete")) == 1,
        lambda: str(hints(page)) + " " + str(bloom_snapshot(page)["wallet"]),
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
            f"第 {idx} 个新建计入：花肥 {expect_fert-1}→{expect_fert} 且有提示",
            wait_hint(page, "新建待办 · 花肥 +1")
            and wait_state(page, lambda s, n=expect_fert: s["wallet"]["fertilizer"] == n, f"花肥余额 {expect_fert}"),
            lambda: str(bloom_snapshot(page)["wallet"]),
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
        "每日新建入账上限 3 个：第 4 条不计（无提示、花肥仍 5、账本 3 条、RPC 返回 daily_limit）",
        "新建待办 · 花肥 +1" not in hints(page)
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
            f"第 {idx} 个完成计入：花肥 {expect_fert-2}→{expect_fert} 且有提示",
            wait_hint(page, "完成待办 · 花肥 +2")
            and wait_state(page, lambda s, n=expect_fert: s["wallet"]["fertilizer"] == n, f"花肥余额 {expect_fert}"),
            lambda: str(bloom_snapshot(page)["wallet"]),
        )
    reset_hints(page)
    rpc_before = rpc_count(page, "bloom_todo_reward")
    page.locator(f'.todo:has-text("{t4}") .todo__check').click()
    wait_rpc(page, "bloom_todo_reward", rpc_before)
    page.wait_for_timeout(200)
    limit_complete = rpc_page(page, "bloomTodoReward", todo4["id"], "complete")
    check(
        "每日完成入账上限 3 个：第 4 条不计（无提示、花肥仍 9、账本 3 条、RPC 返回 daily_limit）",
        "完成待办 · 花肥 +2" not in hints(page)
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
    hint_rpc0 = rpc_count(page, "bloom_feed")
    page.locator('.bloom-stage__resbtn[data-res="fertilizer"]').click(force=True)
    check("花肥为 0 点击提示「新建或完成待办，都能攒下更多花肥哦」且不调 RPC", wait_hint(page, "新建或完成待办，都能攒下更多花肥哦") and rpc_count(page, "bloom_feed") == hint_rpc0, str(hints(page)))
    reset_hints(page)
    page.locator('.bloom-stage__resbtn[data-res="water"]').click(force=True)
    check("水滴为 0 点击提示「今天的水滴用光啦，明天登录还会有一滴～」且不调 RPC", wait_hint(page, "今天的水滴用光啦，明天登录还会有一滴～") and rpc_count(page, "bloom_feed") == hint_rpc0, str(hints(page)))
    # 360 宽：新提示文案必须单行完整显示（nowrap + ellipsis 下 scrollWidth <= clientWidth 且不越出视口）
    page.set_viewport_size({"width": 360, "height": 844})
    page.wait_for_timeout(150)
    fit_bad = []
    for kind, copy in (("fertilizer", "新建或完成待办，都能攒下更多花肥哦"), ("water", "今天的水滴用光啦，明天登录还会有一滴～")):
        reset_hints(page)
        page.locator(f'.bloom-stage__resbtn[data-res="{kind}"]').click(force=True)
        wait_hint(page, copy)
        hm = hint_metrics(page)
        if not (hm and hm["text"] == copy and hm["shown"] and hm["scrollWidth"] <= hm["clientWidth"]
                and hm["within"] and hm["whiteSpace"] == "nowrap" and hm["textOverflow"] == "ellipsis"):
            fit_bad.append(f"{kind}: {hm}")
    check("360 宽下零余额轻提示单行不截断（scrollWidth <= clientWidth、视口内完整显示）", not fit_bad, "; ".join(fit_bad))
    page.set_viewport_size({"width": 390, "height": 844})
    page.wait_for_timeout(150)
    # 双端竞态：前端快照以为有余额（1/1）而服务端实际为 0 → RPC 返回 no_resource → 复用同一份 helper 文案。
    # 先断开本页 Realtime 并等历史防抖/刷新落地：否则远端回声可能在我们点击前先把本地快照刷成 0/0，
    # 前端走「零余额早退」根本不发 RPC（竞态用例变成假阳性/假阴性，结果取决于广播与 REST 谁先到）。
    page.evaluate("""async () => {
      const m = await import('/js/supabase.js');
      m.supabase.removeAllChannels();
    }""")
    page.wait_for_timeout(900)
    for kind, copy, label in (("water", "今天的水滴用光啦，明天登录还会有一滴～", "水滴"),
                              ("fertilizer", "新建或完成待办，都能攒下更多花肥哦", "花肥")):
        patch_wallet(water=1, fertilizer=1)
        refresh_bloom(page)
        wait_stage(page, lambda s: s["water"] == "1" and s["fertilizer"] == "1" and s["g"] == "0.000", f"竞态前置 1/1（{label}）")
        patch_wallet(water=0, fertilizer=0)
        reset_hints(page)
        rpc0 = rpc_count(page, "bloom_feed")
        page.locator(f'.bloom-stage__resbtn[data-res="{kind}"]').click(force=True)
        check(
            f"服务端返回 no_resource（{label}）：与前端零余额文案共用同一 helper，不写第二份字符串",
            wait_hint(page, copy) and rpc_count(page, "bloom_feed") == rpc0 + 1 and hints(page) == [copy],
            f"hints={hints(page)} calls={rpc_count(page, 'bloom_feed') - rpc0}",
        )
        refresh_bloom(page)
        wait_stage(page, lambda s: s["water"] == "0" and s["fertilizer"] == "0", "竞态后同步 0/0")
    no_res = rpc_page(page, "bloomFeed", "water")
    check(
        "服务端同样拒绝零余额浇灌（no_resource，不扣不改）",
        no_res["ok"] is False and no_res["reason"] == "no_resource"
        and no_res["state"]["nutrients"] == 0 and no_res["wallet"]["water"] == 0,
        str(no_res),
    )

    # 水滴 +1 / 花肥 +3（降级通道：g 瞬时到位）
    set_planted("rose", 0, 0, False, water=2, fertilizer=1)
    refresh_bloom(page)
    wait_stage(page, lambda s: s["g"] == "0.000" and s["water"] == "2" and s["fertilizer"] == "1", "浇灌前置状态")
    install_g_observer(page)
    reset_hints(page)
    rpc_before = rpc_count(page, "bloom_feed")
    page.locator('.bloom-stage__resbtn[data-res="water"]').click()
    wait_rpc(page, "bloom_feed", rpc_before)
    wait_stage(page, lambda s: s["water"] == "1" and s["g"] == "0.033", "水滴后 g=0.033")
    st = stage_snap(page)
    gl = g_log(page)
    check(
        "水滴：扣 1 滴、养分 +1（g=0.033），降级通道瞬时到位（g 无中间值），进度条同步到 1/30，成功后不弹轻提示",
        st["water"] == "1" and st["g"] == "0.033" and gl == ["0.033"] and hints(page) == []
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
    reset_hints(page)
    rpc_before = rpc_count(page, "bloom_feed")
    page.locator('.bloom-stage__resbtn[data-res="fertilizer"]').click()
    wait_rpc(page, "bloom_feed", rpc_before)
    wait_stage(page, lambda s: s["fertilizer"] == "0" and s["g"] == "0.133", "花肥后 g=0.133")
    st = stage_snap(page)
    gl = g_log(page)
    check(
        "花肥：扣 1 份、养分 +3（0→4，g=0.133）；花肥 0 后按钮置灰、g 无中间值、进度 4/30，成功后不弹轻提示",
        st["fertilizer"] == "0" and st["g"] == "0.133" and gl == ["0.033", "0.133"] and hints(page) == []
        and st["progressLabel"] == "养分 4 / 30" and st["progressNow"] == "4"
        and fill_pct_style_ok(st["progressFillStyleWidth"], 4),
        f"gLog={gl} stage={st}",
    )
    check(
        "花肥 0 后按钮置灰（aria-disabled=true），水滴仍有 1 可用",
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
        "25 养分（半开）：文案切「花瓣慢慢舒开，就快开好了」，顶栏仍花苞，未到 30 不出现「收进花谱」主按钮，进度 25/30",
        en["stage"] == "bud" and en["forms"] == ["bud"] and en["aria"] == expected_aria("rose", "bud")
        and en["sway"] is True and st["copy"] == STAGE_COPY[4]
        and st["archiveActionVisible"] is False and st["archiveActionHidden"] is True
        and st["archiveNoteStampExists"] is False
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
        and st28["progressLabel"] == "养分 28 / 30" and st28["progressNow"] == "28"
        and st28["archiveActionVisible"] is False,
        str(st28),
    )
    install_g_observer(page)
    rpc_before = rpc_count(page, "bloom_feed")
    page.locator('.bloom-stage__resbtn[data-res="fertilizer"]').click()
    wait_rpc(page, "bloom_feed", rpc_before)
    wait_stage(page, lambda s: s["g"] == "1.000" and s["archiveActionVisible"] is True, "满 30 盛放出现在主按钮")
    st = stage_snap(page)
    check(
        "28 养分喂 1 份花肥立刻盛放：养分封顶 30、溢出余粮 +1、底部信息区出现「收进花谱」主按钮（不遮花/土堆、视口内）、进度 30/30",
        st["g"] == "1.000" and st["overflowHidden"] is False and st["overflowText"] == "下一株余粮 +1"
        and st["archiveActionVisible"] is True and st["archiveActionHidden"] is False
        and st["archiveActionText"] == "收进花谱" and st["archiveActionInInfo"] is True
        and st["archiveBelowGarden"] is True and st["archiveInViewport"] is True
        and st["archiveNoteVisible"] is False and st["archiveNoteStampExists"] is False
        and st["stageHScroll"] <= 0
        and st["copy"] == STAGE_COPY[5] and st["waterDisabled"] is True and st["fertDisabled"] is True
        and st["progressLabel"] == "养分 30 / 30" and st["progressNow"] == "30"
        and fill_pct_style_ok(st["progressFillStyleWidth"], 30)
        and st["progressFillRatio"] is not None and abs(st["progressFillRatio"] - 1.0) <= 0.02
        and g_log(page) == ["1.000"]
        and page.locator(".bloom-stage__bloomhint").count() == 0
        and "轻触花朵，收进花谱" not in st["text"],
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
        "盛放后不点就保持盛放（1s 后仍 planted / 主按钮仍在 / 无花笺无预置印章 / 不自动重置）",
        st["phase"] == "planted" and st["g"] == "1.000" and st["archiveActionVisible"] is True
        and st["archiveNoteVisible"] is False and st["archiveNoteStampExists"] is False
        and st["archiveState"] == "idle",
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
        "29 养分喂 1 份花肥：溢出余粮 +2，显示「下一株余粮 +2」，主按钮「收进花谱」出现",
        st["overflowHidden"] is False and st["overflowText"] == "下一株余粮 +2"
        and st["archiveActionVisible"] is True and st["g"] == "1.000",
        str(st),
    )

    print("== 6. 一步入谱（降级）：仅底部按钮触发/防重入/无花笺无印章 + 花谱首卡 ==", flush=True)
    today = local_today(page)
    rose_pre_row = get_book_row("rose")
    check("入谱前花谱 rose 尚未入谱（bloom_count=0）", rose_pre_row["bloom_count"] == 0, str(rose_pre_row))
    st_pre = stage_snap(page)
    check(
        "点击入谱前：主按钮「收进花谱」可见且在信息区底部安全区内；花笺隐藏、DOM 内无预置印章",
        st_pre["archiveActionVisible"] is True and st_pre["archiveActionText"] == "收进花谱"
        and st_pre["archiveActionInInfo"] is True and st_pre["archiveBelowGarden"] is True
        and st_pre["archiveInViewport"] is True and st_pre["stageHScroll"] <= 0
        and st_pre["archiveNoteVisible"] is False and st_pre["archiveNoteStampExists"] is False
        and st_pre["archiveNoteStamp"] == "" and st_pre["archiveState"] == "idle",
        str(st_pre),
    )
    # 2026-12-24 改版：去掉花与背景点击互动（无“碰一碰”），点植株/舞台不再入谱，只能点底部「收进花谱」
    rpc_before = rpc_count(page, "bloom_archive")
    page.evaluate("""() => {
      const svg = document.querySelector('.bloom-stage__svg');
      const stageEl = document.querySelector('.bloom-stage');
      const fire = (el, type) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 1 }));
      if (svg) {
        fire(svg, 'pointerdown'); fire(svg, 'pointerdown');
        fire(svg, 'click'); fire(svg, 'click');
      }
      if (stageEl) {
        fire(stageEl, 'pointerdown'); fire(stageEl, 'click');
      }
    }""")
    page.wait_for_timeout(450)
    st_no_touch = stage_snap(page)
    check(
        "点花/点背景不再入谱（无“碰一碰”互动）：pointerdown/click 植株与舞台后不调 bloom_archive、仍停在 planted 且主按钮可见",
        rpc_count(page, "bloom_archive") - rpc_before == 0
        and st_no_touch["phase"] == "planted"
        and st_no_touch["archiveActionVisible"] is True
        and st_no_touch["archiveActionHidden"] is False,
        f"calls={rpc_count(page, 'bloom_archive') - rpc_before} phase={st_no_touch['phase']}",
    )
    # 点底部「收进花谱」按钮：同一帧连点两次，验证 busy 守卫只调用一次 bloom_archive
    rpc_before = rpc_count(page, "bloom_archive")
    page.evaluate("""() => {
      const btn = document.querySelector('[data-role="archiveAction"]');
      btn.click(); btn.click();
    }""")
    wait_rpc(page, "bloom_archive", rpc_before)
    wait_stage(page, lambda s: s["phase"] == "seedbag" and s["seedbagVisible"] is True, "点按钮入谱进入种子袋阶段")
    check(
        "点「收进花谱」按钮入谱：不弹确认、busy 防重入（同帧两次点击只调用一次 bloom_archive）",
        rpc_count(page, "bloom_archive") - rpc_before == 1,
        f"calls={rpc_count(page, 'bloom_archive') - rpc_before}",
    )
    st = stage_snap(page)
    check(
        "仅按钮入谱（降级）：不出示花笺/不盖章、直接进种子袋；花名/文案/余粮 +2/无植株 g=0/进度隐藏/余量文案",
        st["archiveNoteVisible"] is False and st["archiveNoteStampExists"] is False
        and st["archiveNoteStamp"] == "" and st["archiveState"] == "idle"
        and st["archiveActionVisible"] is False
        and st["seedbagVisible"] is True and st["seedbagBtnVisible"] is True
        and st["doneActionVisible"] is False
        and st["bookTipVisible"] is True and st["bookTipText"] == "你们的玫瑰开好啦 · 去赏花 ›"
        and st["bookLit"] is True and st["bookDotExists"] is False
        and st["bagMetaExists"] is False and st["bagMetaVisible"] is False and st["bagMetaText"] == ""
        and "种未解锁" not in st["text"] and "未解锁" not in st["text"]
        and st["name"] == "种子袋" and st["copy"] == "点开种子袋，看看下一朵是什么花"
        and st["overflowHidden"] is False and st["overflowText"] == "下一株余粮 +2"
        and st["g"] == "0.000" and st["progressHidden"] is True
        and st["entry"]["species"] == "rose" and st["entry"]["stage"] == "seed"
        and st["seedbagState"] == "idle"
        and page.locator(".bloom-stage__bloomhint").count() == 0
        and "轻触花朵，收进花谱" not in st["text"],
        str(st),
    )
    # 种子袋贴土面定位（390）：袋子底部贴真实土堆顶面屏幕坐标、水平居中在土堆顶点、不溢出
    sbr = st["seedbagRect"]
    stop = st["soilTop"]
    check(
        "种子袋 390 贴土面：底部贴真实土堆顶面（getScreenCTM 映射）、水平居中对齐、按钮在视口与花房内、余量文案在信息区不遮土堆",
        sbr is not None and stop is not None
        and abs((sbr["bottom"] - stop["y"]) - 3.0) <= 2.5
        and abs(sbr["cx"] - stop["x"]) <= 2.0
        and sbr["top"] >= -1 and sbr["left"] >= -1 and sbr["right"] <= st["gardenRect"]["width"] + 1
        and st["stageHScroll"] <= 0,
        f"seedbagRect={sbr} soilTop={stop}",
    )
    # 360 宽：贴土面对齐、无横向溢出、信息区在视口内（resize 后重新定位）
    page.set_viewport_size({"width": 360, "height": 844})
    wait_stage(
        page,
        lambda s: s["seedbagBtnVisible"] and s["seedbagRect"] is not None and s["soilTop"] is not None
        and abs((s["seedbagRect"]["bottom"] - s["soilTop"]["y"]) - 3.0) <= 2.5
        and abs(s["seedbagRect"]["cx"] - s["soilTop"]["x"]) <= 2.0
        and s["seedbagRect"]["left"] >= -1 and s["seedbagRect"]["right"] <= s["gardenRect"]["width"] + 1,
        "360px 种子袋贴土面对齐",
        timeout_ms=3000,
    )
    st360 = stage_snap(page)
    m360 = page.evaluate(STAGE_METRICS_JS)
    check(
        "种子袋 360 贴土面：与土堆顶面对齐不穿帮、无横向滚动、信息区在视口内、余量文案可见",
        bool(st360) and st360["stageHScroll"] <= 0 and st360["gardenRect"]["left"] >= -0.5
        and st360["gardenRect"]["right"] <= 360.5
        and m360 is not None and m360["infoWithin"] is True and m360["hScroll"] <= 0
        and st360["bagMetaExists"] is False and st360["bagMetaVisible"] is False
        and "种未解锁" not in st360["text"]
        and st360["archiveActionVisible"] is False,
        str(st360) + " metrics=" + str(m360),
    )
    page.set_viewport_size({"width": 390, "height": 844})
    wait_stage(
        page,
        lambda s: s["seedbagBtnVisible"] and s["seedbagRect"] is not None and s["soilTop"] is not None
        and abs(s["seedbagRect"]["cx"] - s["soilTop"]["x"]) <= 2.0,
        "恢复 390 种子袋居中",
        timeout_ms=3000,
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
        and snap["lockedCount"] == 29 and "newUnlock" not in snap
        and "book_seen_at" not in snap["wallet"],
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
    # 无植株（seedbag 阶段）点水滴/花肥：只弹「还没种花呢，先种下一朵吧」、不调 RPC；360 宽单行不截断
    for width in (390, 360):
        page.set_viewport_size({"width": width, "height": 844})
        page.wait_for_timeout(150)
        for kind in ("water", "fertilizer"):
            reset_hints(page)
            rpc0 = rpc_count(page, "bloom_feed")
            page.locator(f'.bloom-stage__resbtn[data-res="{kind}"]').click(force=True)
            hm = hint_metrics(page)
            check(
                f"种子袋阶段（{width} 宽）点{('水滴' if kind == 'water' else '花肥')}提示「还没种花呢，先种下一朵吧」、不调 RPC、单行不截断",
                wait_hint(page, "还没种花呢，先种下一朵吧") and rpc_count(page, "bloom_feed") == rpc0
                and hm is not None and hm["text"] == "还没种花呢，先种下一朵吧" and hm["shown"]
                and hm["scrollWidth"] <= hm["clientWidth"] and hm["within"] and hints(page) == ["还没种花呢，先种下一朵吧"],
                f"hints={hints(page)} hm={hm} calls={rpc_count(page, 'bloom_feed') - rpc0}",
            )
    page.set_viewport_size({"width": 390, "height": 844})
    page.wait_for_timeout(150)
    # 入口气泡（单朵）可点：点气泡直接打开花谱，同时把该用户这朵花的入口引导记为已见
    open_before = stage_snap(page)
    check(
        "入口气泡（单朵）可见且文案正确、书本图标轻亮、气泡在视口内；整体可点直接打开花谱",
        open_before["bookTipVisible"] is True
        and open_before["bookTipText"] == "你们的玫瑰开好啦 · 去赏花 ›"
        and open_before["bookLit"] is True
        and open_before["bookTipRect"] is not None
        and open_before["bookTipRect"]["left"] >= -1 and open_before["bookTipRect"]["right"] <= 390 + 1
        and open_before["bookTipRect"]["top"] >= -1,
        str({k: open_before[k] for k in ("bookTipVisible", "bookTipText", "bookLit", "bookTipRect")}),
    )
    book1 = open_book(page, trigger_selector='[data-role="bookTip"]')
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
        "已盛开卡片改版：玫瑰 / 花语 / 已盛开 / 盛开于今日 / 右侧常驻「赏花 ›」/ 无「盛开 N 次」「首次盛开」/ 彩色盛开图 / 可点赏花 / 首张新卡金边高亮并在可见区",
        rc["species"] == "rose" and rc["name"] == "玫瑰" and rc["lang"] == "花语 · 偏爱 · 爱"
        and rc["status"] == "bloomed" and rc["statusText"] == "已盛开"
        and rc["date"] == f"盛开于 {today}" and rc["count"] == ""
        and rc["goText"] == "赏花 ›" and rc["goExists"] is True
        and rc["pickExists"] is False
        and rc["bloomed"] is True and rc["unopened"] is False
        and rc["isNew"] is True and rc["inView"] is True
        and rc["artBloom"] is True and rc["artSilhouette"] is False
        and rc["artForm"] == "bloom" and rc["artSvgForm"] == "bloom" and rc["artSvgCount"] == 1
        and rc["role"] == "button" and rc["tabindex"] == "0" and rc["aria"] == "赏花：玫瑰"
        and rc["artFilter"] == "none"
        and "首次盛开" not in book1["text"],
        str(rc),
    )
    check(
        "花谱不露未解锁品种名、无 x/30 或 /30、无选种按钮/「种这株」；无「尚未入谱」「盛开 N 次」旧文案",
        all(n not in book1["text"] for n in locked_names)
        and "/30" not in book1["text"] and "30 种" not in book1["text"]
        and "种未解锁" not in book1["text"] and "未解锁" not in book1["text"]
        and all(c["pickExists"] is False for c in book1["cards"])
        and "种这株" not in book1["text"] and "去花谱挑一株" not in book1["text"]
        and "尚未入谱" not in book1["text"] and "盛开 1 次" not in book1["text"]
        and "首次盛开" not in book1["text"],
        book1["text"],
    )
    # 打开花谱后：入口气泡消失、图标轻亮取消、entry 记为已见；新卡高亮仍在（点开或关闭花谱才记 card 已见）
    st_after_open = stage_snap(page)
    hint_open = bloom_hint_record(page)
    snap_open = bloom_snapshot(page)
    check(
        "打开花谱后入口气泡消失/图标轻亮取消；entry 记为已见、card 尚未记（新卡高亮仍亮）；快照无 newUnlock/book_seen_at",
        st_after_open["bookTipVisible"] is False and st_after_open["bookLit"] is False
        and st_after_open["bookDotExists"] is False
        and hint_open is not None and hint_open["rec"]["init"] is True
        and "rose" in hint_open["rec"]["entry"] and "rose" not in hint_open["rec"]["card"]
        and "newUnlock" not in snap_open and "book_seen_at" not in snap_open["wallet"],
        f"stage={st_after_open} hints={hint_open}",
    )
    # 点已盛开卡打开赏花弹层（降级通道：静态盛开图 + 重播直接终点、不播动画）
    v = open_showcase(page, "rose")
    check(
        "赏花弹层（降级）：大号盛开图 / 花名 / 花语 / 盛开于日期 /「再看一次盛开」/ 图与花名不重叠",
        v["shown"] is True and v["species"] == "rose" and v["svgCount"] == 1
        and v["name"] == "玫瑰" and v["lang"] == "花语 · 偏爱 · 爱"
        and v["date"] == f"盛开于 {today}" and v["replayText"] == "再看一次盛开"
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
    hint_after_book = bloom_hint_record(page)
    check(
        "关闭花谱后 card 也记为已见（点开赏花/关闭花谱均记），本机记录按用户落盘",
        hint_after_book is not None and hint_after_book["count"] == 1
        and hint_after_book["rec"]["init"] is True
        and "rose" in hint_after_book["rec"]["entry"] and "rose" in hint_after_book["rec"]["card"],
        str(hint_after_book),
    )

    print("== 7. 种子袋（降级）：贴土/单次 RPC/瞬时落土揭晓/继承余粮/新花未盛开不亮引导 ==", flush=True)
    reset_hints(page)
    rpc_before = rpc_count(page, "bloom_open_seedbag")
    # 同一帧连点两次：busy 守卫只允许一次 bloom_open_seedbag
    page.evaluate("""() => {
      const btn = document.querySelector('.bloom-stage__seedbag-btn');
      btn.click(); btn.click();
    }""")
    wait_rpc(page, "bloom_open_seedbag", rpc_before)
    wait_stage(
        page,
        lambda s: s["phase"] == "planted" and s["seedbagVisible"] is False
        and s["seedRevealVisible"] is True and s["seedRevealTitle"].startswith("种子袋开出「")
        and s["seedbagState"] == "reveal",
        "种子袋开出落土并静态揭晓",
    )
    check(
        "种子袋点击防重入：同帧双击只调用一次 bloom_open_seedbag",
        rpc_count(page, "bloom_open_seedbag") - rpc_before == 1,
        f"calls={rpc_count(page, 'bloom_open_seedbag') - rpc_before}",
    )
    snap = bloom_snapshot(page)
    drawn_first = snap["state"]["species"]
    drawn_name = SPECIES_META[drawn_first][0]
    drawn_lang = SPECIES_META[drawn_first][1]
    st = stage_snap(page)
    check(
        "种子袋随机抽出未解锁品种并瞬时落土（非玫瑰、继承余粮 2、overflow 清零、fed=false 待盛开）",
        drawn_first in SPECIES_ORDER[1:] and snap["state"]["phase"] == "planted"
        and snap["state"]["nutrients"] == 2 and snap["state"]["overflow"] == 0 and snap["state"]["fed"] is False
        and snap["lockedCount"] == 28 and len(snap["book"]) == 2,
        str(snap["state"]) + f" drawn={drawn_first}",
    )
    row_x = next(b for b in snap["book"] if b["species"] == drawn_first)
    check(
        "花谱立即出现新解锁卡片（状态待盛开——继承余粮不应显示正在养；尚未入谱；0 次）",
        row_x["status"] == "waiting" and row_x["firstBloomAt"] is None and row_x["bloomCount"] == 0,
        str(row_x),
    )
    check(
        "降级通道种子袋揭晓：种子袋隐藏、静态显示「种子袋开出「X」」+ 花语、无次数/首次文案、不弹旧轻提示",
        st["seedbagVisible"] is False
        and st["seedRevealVisible"] is True and st["seedRevealWithin"] is True
        and st["seedRevealTitle"] == f"种子袋开出「{drawn_name}」"
        and st["seedRevealLang"] == f"花语 · {drawn_lang}"
        and st["seedbagState"] == "reveal" and st["archiveState"] == "idle"
        and "首次" not in st["seedRevealText"] and "第" not in st["seedRevealText"]
        and "次" not in st["seedRevealText"]
        and f"种子袋里是「{drawn_name}」" not in hints(page),
        f"stage={st} hints={hints(page)}",
    )
    # 新种子落在真实土堆区域内（降级瞬时到位，DOM 可断言）
    sr = st["seedRect"]
    stop = st["soilTop"]
    check(
        "降级落土：新种子实体出现在土堆区域内（x 对齐土堆顶点、贴近土面、在 garden 内）",
        sr is not None and stop is not None
        and abs(sr["cx"] - stop["x"]) <= 12 and abs(sr["cy"] - stop["y"]) <= 18
        and sr["top"] >= 0 and sr["bottom"] <= st["gardenRect"]["height"] + 1
        and sr["left"] >= 0 and sr["right"] <= st["gardenRect"]["width"] + 1,
        f"seedRect={sr} soilTop={stop}",
    )
    # 点一下揭晓条提前收起
    t_reveal = time.time()
    page.locator('[data-role="seedReveal"]').click()
    wait_stage(page, lambda s: s["seedRevealVisible"] is False and s["seedbagState"] == "idle", "点揭晓提前收起")
    check(
        "种子袋揭晓可点一下提前收起（不必等 1.8s 自动收起）",
        time.time() - t_reveal < 0.8 and stage_snap(page)["seedRevealText"] == "",
        f"elapsed={time.time() - t_reveal:.2f}s",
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
        and en["sway"] is False
        and st["bookTipVisible"] is False and st["bookLit"] is False and st["bookDotExists"] is False,
        f"stage={st} entry={en}",
    )
    snap_waiting = bloom_snapshot(page)
    hint_waiting = bloom_hint_record(page)
    check(
        "新抽到的花尚未盛开（入谱才算开）：不亮入口气泡/图标轻亮/新卡高亮；快照无 newUnlock、无 book_seen_at",
        "newUnlock" not in snap_waiting
        and "book_seen_at" not in snap_waiting["wallet"]
        and hint_waiting is not None and drawn_first not in hint_waiting["rec"]["entry"]
        and drawn_first not in hint_waiting["rec"]["card"]
        and stage_snap(page)["bookTipVisible"] is False and stage_snap(page)["bookLit"] is False,
        f"hints={hint_waiting}",
    )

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
        and new_card["date"] == "" and new_card["count"] == ""
        and new_card["goText"] == "" and new_card["goExists"] is False
        and new_card["pickExists"] is False and new_card["isNew"] is False
        and new_card["unopened"] is True and new_card["bloomed"] is False
        and new_card["artSilhouette"] is True and new_card["artBloom"] is False
        and new_card["artForm"] == "seed" and new_card["artSvgForm"] == "seed" and new_card["artSvgCount"] == 1
        and "grayscale(1)" in new_card["artFilter"] and 0 < float(new_card["artOpacity"] or "1") <= 0.7
        and new_card["role"] == "" and new_card["tabindex"] == "" and new_card["aria"] == ""
        and rose_card2 is not None and rose_card2["status"] == "bloomed" and rose_card2["artBloom"] is True
        and rose_card2["artFilter"] == "none" and rose_card2["role"] == "button"
        and rose_card2["goText"] == "赏花 ›" and rose_card2["isNew"] is False
        and all(n not in book2["text"] for n in remaining_locked_names)
        and "/30" not in book2["text"] and "30 种" not in book2["text"]
        and all(c["pickExists"] is False for c in book2["cards"])
        and "种这株" not in book2["text"]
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
    st_b2 = stage_snap(page)
    snap_b2 = bloom_snapshot(page)
    check(
        "打开花谱后无新花：仍无入口气泡/无新卡高亮/无金点；无 newUnlock、无 book_seen_at",
        st_b2["bookTipVisible"] is False and st_b2["bookLit"] is False
        and st_b2["bookDotExists"] is False
        and not any(c["isNew"] for c in book2["cards"])
        and "newUnlock" not in snap_b2 and "book_seen_at" not in snap_b2["wallet"],
        str(st_b2),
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
        and drawn_card["date"] == "" and drawn_card["role"] == ""
        and drawn_card["goText"] == "" and drawn_card["goExists"] is False
        and drawn_card["isNew"] is False and drawn_card["pickExists"] is False
        and not any(c["isNew"] for c in book2b["cards"]),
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
        lambda: str(bloom_snapshot(page)),
    )

    print("== 8. 解锁全部 30 种 → 终局态 done（花谱已齐 + 更多新花正在来的路上）→ 盛开次数累计 ==", flush=True)
    unlocked = {"rose", drawn_first}
    drawn_all = [drawn_first]
    for i in range(3):
        patch_state(nutrients=30, overflow=0)
        cur_species = refresh_bloom(page)["state"]["species"]
        res = rpc_page(page, "bloomArchive")
        check(
            f"第 {i+1} 轮真实入谱成功（{SPECIES_META[cur_species][0]}，次数 1，进入种子袋）",
            res["ok"] is True and res["archived"] == cur_species and res["bloomCount"] == 1
            and res["state"]["phase"] == "seedbag",
            str(res.get("state")) + " " + str(res.get("reason")),
        )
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
        "种子袋连续真实抽取 4 个新品种：无重复且都不是玫瑰（30 种池子只抽未解锁）",
        len(set(drawn_all)) == 4 and len(drawn_all) == 4
        and all(sp in SPECIES_ORDER[1:] for sp in drawn_all),
        str(drawn_all),
    )
    # 30 种生态覆盖：剩余 25 种直接在测试库预置为「已解锁且已盛开」。
    # 理由：真实再抽 25 次袋 / 入谱 25 轮需要 ~100 次 RTT（高延迟测试库下超单用例时长预算）；
    # 预置只写 bloom_book，行结构与真实抽袋+入谱完全一致（unlocked_at/first/last/bloom_count=1），
    # 之后的「再入谱当前株 → 进入终局 done → 30 张已盛开卡赏花」仍走真实 RPC 与真实 UI 路径。
    remaining = [sp for sp in SPECIES_ORDER if sp not in unlocked]
    seeded = seed_book_rows(remaining, bloomed=True)
    check(
        "测试库预置剩余 25 种花谱行：已解锁且已盛开（bloom_count=1 + 首/末次盛开时间）",
        len(remaining) == 25 and seeded is not None and len(seeded) == 25
        and all(r["bloom_count"] == 1 and r["first_bloom_at"] is not None and r["last_bloom_at"] is not None
                for r in seeded),
        f"remaining={len(remaining)} seeded={len(seeded or [])}",
    )
    refresh_bloom(page)
    # 再入谱当前 W：点底部主按钮「收进花谱」（同帧双击验证 busy 防重入）→ 全部解锁 phase=done（终局）
    patch_state(nutrients=30, overflow=0)
    last_species = refresh_bloom(page)["state"]["species"]
    wait_stage(page, lambda s: s["g"] == "1.000" and s["archiveActionVisible"] is True, "主按钮「收进花谱」就绪")
    pre_btn = stage_snap(page)
    check(
        "点按钮前：主按钮在信息区、未预渲染印章/花笺",
        pre_btn["archiveActionText"] == "收进花谱" and pre_btn["archiveActionInInfo"] is True
        and pre_btn["archiveBelowGarden"] is True and pre_btn["archiveInViewport"] is True
        and pre_btn["archiveNoteVisible"] is False and pre_btn["archiveNoteStampExists"] is False,
        str(pre_btn),
    )
    rpc_before = rpc_count(page, "bloom_archive")
    page.evaluate("""() => {
      const btn = document.querySelector('[data-role="archiveAction"]');
      btn.click(); btn.click();
    }""")
    wait_rpc(page, "bloom_archive", rpc_before)
    wait_stage(page, lambda s: s["phase"] == "done" and s["doneActionVisible"] is True, "进入终局态 done")
    check(
        "点「收进花谱」主按钮与点花同一动作：busy 防重入（同帧双击只调用一次 bloom_archive）、降级不盖章不出花笺",
        rpc_count(page, "bloom_archive") - rpc_before == 1
        and stage_snap(page)["archiveState"] == "idle"
        and stage_snap(page)["archiveNoteVisible"] is False
        and stage_snap(page)["archiveNoteStampExists"] is False
        and get_book_row(last_species)["bloom_count"] >= 1,
        f"calls={rpc_count(page, 'bloom_archive') - rpc_before} stage={stage_snap(page)}",
    )
    snap = bloom_snapshot(page)
    check(
        "全部解锁后再入谱：phase=done、lockedCount=0、30 张花谱卡均盛开过至少 1 次、无种子袋、无 newUnlock/book_seen_at",
        snap["state"]["phase"] == "done" and snap["lockedCount"] == 0
        and len(snap["book"]) == 30 and all(b["bloomCount"] >= 1 and b["firstBloomAt"] for b in snap["book"])
        and all(b["status"] == "bloomed" for b in snap["book"])
        and "newUnlock" not in snap and "book_seen_at" not in snap["wallet"],
        str(snap["state"]) + " locked=" + str(snap["lockedCount"]),
    )
    st = stage_snap(page)
    check(
        "终局态界面：名称「花谱已齐」/文案「这一批花都开好了，更多新花正在来的路上」/主按钮「去花谱赏花」/无植株 g=0/无种子袋/无进度与余粮/资源置灰/顶栏最后品种种子形态",
        st["phase"] == "done" and st["doneActionVisible"] is True
        and st["doneActionText"] == "去花谱赏花" and st["doneActionHidden"] is False
        and st["doneActionWithin"] is True
        and st["name"] == "花谱已齐" and st["copy"] == "这一批花都开好了，更多新花正在来的路上"
        and st["seedbagVisible"] is False and st["archiveActionVisible"] is False
        and st["g"] == "0.000" and st["progressHidden"] is True and st["overflowHidden"] is True
        and st["waterDisabled"] is True and st["fertDisabled"] is True
        and st["waterAriaDisabled"] == "true" and st["fertAriaDisabled"] == "true"
        and st["entry"]["species"] == last_species and st["entry"]["stage"] == "seed"
        and st["bookDotExists"] is False
        and st["bookTipVisible"] is True and st["bookTipText"] == "你们的花开好啦 · 去赏花 ›"
        and st["bookLit"] is True,
        str(st),
    )
    # 终局态 360 宽：无横向溢出，气泡/主按钮都在视口内
    page.set_viewport_size({"width": 360, "height": 844})
    page.wait_for_timeout(160)
    st360_done = stage_snap(page)
    check(
        "终局态 360 宽：无横向滚动、主按钮与多朵合并入口气泡都在视口内",
        st360_done["stageHScroll"] <= 0 and st360_done["doneActionWithin"] is True
        and st360_done["bookTipVisible"] is True
        and st360_done["bookTipRect"] is not None
        and st360_done["bookTipRect"]["left"] >= -1
        and st360_done["bookTipRect"]["right"] <= 360 + 1,
        f"hScroll={st360_done['stageHScroll']} rect={st360_done['bookTipRect']} doneWithin={st360_done['doneActionWithin']}",
    )
    page.set_viewport_size({"width": 390, "height": 844})
    page.wait_for_timeout(160)
    # 终局态无植株：点水滴/花肥只提示「新花还在路上，先歇一歇吧」、不调 RPC（390/360 单行不截断）
    for width in (390, 360):
        page.set_viewport_size({"width": width, "height": 844})
        page.wait_for_timeout(150)
        for kind in ("water", "fertilizer"):
            reset_hints(page)
            rpc0 = rpc_count(page, "bloom_feed")
            page.locator(f'.bloom-stage__resbtn[data-res="{kind}"]').click(force=True)
            hm = hint_metrics(page)
            check(
                f"终局态（{width} 宽）点{('水滴' if kind == 'water' else '花肥')}提示「新花还在路上，先歇一歇吧」、不调 RPC、单行不截断",
                wait_hint(page, "新花还在路上，先歇一歇吧") and rpc_count(page, "bloom_feed") == rpc0
                and hm is not None and hm["text"] == "新花还在路上，先歇一歇吧" and hm["shown"]
                and hm["scrollWidth"] <= hm["clientWidth"] and hm["within"]
                and hints(page) == ["新花还在路上，先歇一歇吧"],
                f"hints={hints(page)} hm={hm} calls={rpc_count(page, 'bloom_feed') - rpc0}",
            )
    page.set_viewport_size({"width": 390, "height": 844})
    page.wait_for_timeout(150)
    bad_bag = rpc_page(page, "bloomOpenSeedbag")
    check(
        "终局态且无未解锁品种时开袋被拒（no_seedbag，phase 保持 done、花谱仍 30 行）",
        bad_bag["ok"] is False and bad_bag["reason"] == "no_seedbag"
        and bad_bag["state"]["phase"] == "done" and len(bad_bag["book"]) == 30,
        str(bad_bag),
    )
    # 从终局主按钮「去花谱赏花」打开花谱：清掉多朵合并入口气泡，定位并高亮第一张未见已盛开卡
    book3 = open_book(page, trigger_selector='[data-role="doneAction"]')
    book_open_count["n"] += 1
    blanks = [c for c in book3["cards"] if c["blank"]]
    cards = [c for c in book3["cards"] if not c["blank"]]
    new_cards = [c for c in cards if c["isNew"]]
    new_sp = new_cards[0]["species"] if len(new_cards) == 1 else ""
    check(
        "终局花谱：30 张已盛开卡 + 1 张留白卡，每张卡彩色盛开图 + 已盛开 + 盛开于日期 + 常驻「赏花 ›」，无选种按钮/「种这株」/「去花谱挑一株」",
        book3["open"] is True and len(book3["cards"]) == 31 and len(blanks) == 1
        and len(cards) == 30 and set(c["species"] for c in cards) == set(SPECIES_ORDER)
        and all(c["status"] == "bloomed" and c["statusText"] == "已盛开" and c["count"] == ""
                and c["date"].startswith("盛开于 ") and c["artBloom"] is True and c["artSilhouette"] is False
                and c["artForm"] == "bloom" and c["role"] == "button" and c["aria"].startswith("赏花：")
                and c["goText"] == "赏花 ›" and c["goExists"] is True and c["pickExists"] is False
                for c in cards)
        and "种这株" not in book3["text"] and "去花谱挑一株" not in book3["text"],
        str(book3["cards"][:1]) + " text=" + book3["text"][:80],
    )
    check(
        "终局花谱新卡高亮：多张未见时一次只亮一张、为已盛开卡、获得 --new 金边类且已滚入可见区",
        len(new_cards) == 1 and new_cards[0]["bloomed"] is True
        and new_cards[0]["isNew"] is True and new_cards[0]["inView"] is True
        and new_cards[0]["goText"] == "赏花 ›",
        f"new={new_cards}",
    )
    st_b3 = stage_snap(page)
    hint_b3 = bloom_hint_record(page)
    check(
        "点「去花谱赏花」打开花谱后多朵合并入口气泡消失/图标轻亮取消；entry 记全部 30 种已见，当前高亮卡尚未记 card 已见",
        st_b3["bookTipVisible"] is False and st_b3["bookLit"] is False
        and hint_b3 is not None and hint_b3["rec"]["init"] is True
        and set(hint_b3["rec"]["entry"]) == set(SPECIES_ORDER)
        and new_sp != "" and new_sp not in hint_b3["rec"]["card"],
        f"stageTip={st_b3['bookTipVisible']} hints={hint_b3}",
    )
    # 终局花谱点卡面赏花（降级通道直接落盛开终态、不播动画）
    v_ch = open_showcase(page, "sunflower")
    check(
        "终局花谱点卡面打开赏花（向日葵）：花名/花语/日期正确、降级直接终态、且 phase 仍 done",
        v_ch["shown"] is True and v_ch["species"] == "sunflower" and v_ch["name"] == "向日葵"
        and v_ch["lang"] == "花语 · 向着你" and v_ch["date"].startswith("盛开于 ")
        and v_ch["open"] == "1.000" and v_ch["state"] == "bloom"
        and bloom_snapshot(page)["state"]["phase"] == "done",
        str(v_ch),
    )
    close_showcase(page)
    # 新种赏花：牡丹（三层重瓣新花）走同一花谱卡面入口，bv- 命名空间无泄漏 id / 无重复 id
    v_pn = open_showcase(page, "peony")
    check(
        "终局花谱点新种卡面（牡丹）打开赏花：大号盛开图无泄漏/重复 id、花名/花语/日期正确、图与花名不重叠、phase 仍 done",
        v_pn["shown"] is True and v_pn["species"] == "peony" and v_pn["name"] == "牡丹"
        and v_pn["lang"] == "花语 · 圆满 · 富贵" and v_pn["date"].startswith("盛开于 ")
        and v_pn["svgCount"] == 1 and v_pn["nonBvIdCount"] == 0 and v_pn["dupIdCount"] == 0
        and v_pn["cardWithin"] is True and v_pn["noOverlap"] is True
        and v_pn["open"] == "1.000" and v_pn["state"] == "bloom"
        and bloom_snapshot(page)["state"]["phase"] == "done",
        str(v_pn),
    )
    close_showcase(page)
    b_after = book_snap(page)
    check(
        "关闭赏花后花谱仍打开（30 张已盛开卡均带「赏花 ›」、无种这株按钮）",
        b_after["open"] is True
        and sum(1 for c in b_after["cards"] if c["goText"] == "赏花 ›") == 30
        and all(c["pickExists"] is False for c in b_after["cards"]),
        str(b_after["cards"][:1]),
    )
    close_book(page)
    hint_closed3 = bloom_hint_record(page)
    st_closed3 = stage_snap(page)
    check(
        "关闭花谱后：入口气泡与图标轻亮保持隐藏（entry 已全见）；本地引导记录 card 已含当前高亮卡（点开或关闭都记已见）",
        st_closed3["bookTipVisible"] is False and st_closed3["bookLit"] is False
        and hint_closed3 is not None and new_sp != "" and new_sp in hint_closed3["rec"]["card"],
        f"stage={st_closed3['bookTipVisible']}/{st_closed3['bookLit']} hints={hint_closed3}",
    )
    # 留白卡四句轮换 + 新卡高亮一次一张、关闭后按 book 顺序轮下一张并滚入可见区（10 次开合覆盖远卡）
    rot_seen = []
    new_seen = []
    new_inview_bad = []
    scroll_positions = []
    for i in range(10):
        bk = open_book(page)
        book_open_count["n"] += 1
        rot_seen.append([c for c in bk["cards"] if c["blank"]][0]["blankText"])
        ncs = [c for c in bk["cards"] if c["isNew"]]
        new_seen.append([c["species"] for c in ncs])
        if len(ncs) != 1 or not ncs[0]["inView"]:
            new_inview_bad.append((i, [(c["species"], c["inView"]) for c in ncs]))
        scroll_positions.append(bk["scrollTop"])
        close_book(page)
    check(
        "留白卡四句文案按打开次数轮换且第 5 次回到第 1 句（4 句互不相同）",
        len(set(rot_seen[:4])) == 4 and rot_seen[4] == rot_seen[0],
        str(rot_seen[:5]),
    )
    check(
        "终局花谱新卡高亮：一次只亮一张、关闭后按 book 顺序轮下一张（10 次互不相同），每张都滚入可见区且远卡触发滚动",
        all(len(ns) == 1 for ns in new_seen) and len(set(ns[0] for ns in new_seen)) == 10
        and not new_inview_bad and any(top > 0 for top in scroll_positions),
        f"new={new_seen} bad={new_inview_bad} scroll={[round(x) for x in scroll_positions]}",
    )
    # 再次盛开：次数累计为 2，首次入谱时间不变，仍回终局 done
    tulip_before = get_book_row("tulip")
    patch_state(phase="planted", species="tulip", nutrients=30, overflow=0, fed=True)
    refresh_bloom(page)
    wait_stage(page, lambda s: s["phase"] == "planted" and s["name"] == "郁金香" and s["g"] == "1.000", "切到郁金香 30 养分")
    res = rpc_page(page, "bloomArchive")
    refresh_bloom(page)
    wait_stage(page, lambda s: s["phase"] == "done" and s["doneActionVisible"] is True, "再次入谱回终局 done")
    tulip_after = get_book_row("tulip")
    snap = bloom_snapshot(page)
    tulip_book = next(b for b in snap["book"] if b["species"] == "tulip")
    check(
        "再次盛开次数累计：郁金香 bloom_count 1→2，first_bloom_at 不变，phase 仍回 done",
        res["ok"] is True and res["archived"] == "tulip" and res["bloomCount"] == 2
        and tulip_after["bloom_count"] == 2
        and tulip_after["first_bloom_at"] == tulip_before["first_bloom_at"]
        and tulip_after["last_bloom_at"] is not None
        and tulip_book["bloomCount"] == 2 and tulip_book["status"] == "bloomed"
        and res["state"]["phase"] == "done" and snap["state"]["phase"] == "done",
        f"before={tulip_before} after={tulip_after} res={res.get('bloomCount')}",
    )
    # 未来扩充新花分支：done 且 lockedCount>0 → 「新花到了」→「新花到了 · 种下新花」直开袋抽种落土
    ext_species = next(sp for sp in SPECIES_ORDER if sp not in ("rose", "tulip"))
    ext_name = SPECIES_META[ext_species][0]
    rest("DELETE", f"bloom_book?species=eq.{ext_species}")
    refresh_bloom(page)
    wait_stage(
        page,
        lambda s: s["phase"] == "done" and s["doneActionVisible"] is True
        and s["doneActionText"] == "新花到了 · 种下新花",
        "终局后新增花种提示",
    )
    st_ext = stage_snap(page)
    snap_ext = bloom_snapshot(page)
    check(
        "终局后扩充新花（done 且 lockedCount>0）：名称「新花到了」/文案「新的花种到啦，种下这一朵吧」/主按钮「新花到了 · 种下新花」",
        st_ext["name"] == "新花到了" and st_ext["copy"] == "新的花种到啦，种下这一朵吧"
        and st_ext["doneActionText"] == "新花到了 · 种下新花"
        and st_ext["seedbagVisible"] is False
        and snap_ext["state"]["phase"] == "done" and snap_ext["lockedCount"] == 1,
        f"stage={st_ext['name']}/{st_ext['copy']}/{st_ext['doneActionText']} snap={snap_ext['state']} locked={snap_ext['lockedCount']}",
    )
    reset_hints(page)
    rpc0 = rpc_count(page, "bloom_feed")
    page.locator('.bloom-stage__resbtn[data-res="water"]').click(force=True)
    check(
        "终局后仍有新花时点资源提示「先种下新花吧」且不调 RPC",
        wait_hint(page, "先种下新花吧") and rpc_count(page, "bloom_feed") == rpc0
        and hints(page) == ["先种下新花吧"],
        f"hints={hints(page)}",
    )
    rpc_before = rpc_count(page, "bloom_open_seedbag")
    page.locator('[data-role="doneAction"]').click()
    wait_rpc(page, "bloom_open_seedbag", rpc_before)
    wait_stage(
        page,
        lambda s: s["phase"] == "planted" and s["name"] == ext_name
        and s["seedRevealVisible"] is True and s["seedbagVisible"] is False
        and s["seedRevealTitle"] == f"种子袋开出「{ext_name}」",
        "终局后再开袋抽中新花落土",
    )
    snap_ext2 = bloom_snapshot(page)
    check(
        "终局「新花到了 · 种下新花」调 bloom_open_seedbag：抽中缺失品种并落土（planted/养分 0）、花谱补齐 30 行、lockedCount 归零",
        state_core(snap_ext2) == {"phase": "planted", "species": ext_species, "nutrients": 0, "overflow": 0, "fed": False}
        and snap_ext2["lockedCount"] == 0 and len(snap_ext2["book"]) == 30,
        f"snap={snap_ext2['state']} locked={snap_ext2['lockedCount']} book={len(snap_ext2['book'])}",
    )
    # 还原该花谱行为已盛开（避免影响后续快照/计数断言），并清掉它带来的入口引导
    seed_book_rows([ext_species], bloomed=True)
    refresh_bloom(page)
    open_book(page)
    close_book(page)
    db_methods = page.evaluate("""async () => {
      const mod = await import('/js/db.js');
      return { choose: typeof mod.db.bloomChooseSpecies, mark: typeof mod.db.bloomMarkBookSeen };
    }""")
    check(
        "前端 db 已删除旧选种/金点方法（bloomChooseSpecies/bloomMarkBookSeen undefined）",
        db_methods == {"choose": "undefined", "mark": "undefined"},
        str(db_methods),
    )
    code_choose = post_rpc_status("bloom_choose_species", {"p_species": "rose"})
    code_mark = post_rpc_status("bloom_mark_book_seen")
    check(
        "旧 RPC 已从测试库删除（bloom_choose_species / bloom_mark_book_seen 均 404）",
        code_choose == 404 and code_mark == 404,
        f"{code_choose}/{code_mark}",
    )
    close_stage(page)

    print("== 9. 花房舞台视觉抽样（30 种几何/写实开瓣/叶形 DOM 已下沉 PR 门禁组件测试）==", flush=True)
    # 原第 9 节「5 种花 8-9 档养分不溢出 / 新增 25 种满 30 养分 390·360 宽 / 写实分层开瓣关键帧 /
    # 现有 5 种叶形 DOM 分化 + 叶片五层钩子」均为布局/视觉/几何细断言，已在 PR 门禁组件测试中
    # 用产品真实 createBloomProbe 离屏逐帧覆盖（30 种 × 关键养分档 + 390/360 宽 + 同口径开瓣/叶形断言）：
    #   · scripts/test_bloom_visual_probe.mjs（视觉探针：不溢出/实体实色/开瓣交接/叶形五层）
    #   · scripts/test_bloom_registry.mjs（注册表/FOLIAGE/曲线/顶栏 30×4 渲染/新 25 种 probe/叶形互异）
    #   · scripts/test_bloom_static_guards.mjs（静态守卫）
    #   · scripts/test_bloom_entry_icons.mjs（30×4 顶栏迷你图标几何审计）
    # 这里只保留一次真实舞台整合抽样（多小花绣球 + 单子叶铃兰，满 30 养分 390 与 360 宽）：
    # 验证真实登录态渲染路径下的舞台滚动/信息区/资源栏/主按钮/印章与舞台内几何，不再逐种 PATCH 状态。
    stage_problems = []
    for sid in ("hydrangea", "lily_of_the_valley"):
        name = SPECIES_META[sid][0]
        before_count = len(stage_problems)
        set_planted(sid, 30, 0, True)
        refresh_bloom(page)
        wait_entry(page, lambda e, s=sid: e["species"] == s, f"入口切到 {name}")
        open_stage(page)
        for width in (390, 360):
            page.set_viewport_size({"width": width, "height": 844})
            page.wait_for_timeout(150)
            res = page.evaluate("() => ({ st: (" + STAGE_JS + ")(), m: (" + STAGE_METRICS_JS + ")() })") or {}
            st_n, m = res.get("st"), res.get("m")
            if not (st_n and m and m["hScroll"] <= 0 and m["infoWithin"] and m["resWithin"]
                    and m["solidOpacityBad"] == [] and max(m["overflow"].values()) <= 1
                    and st_n["archiveActionVisible"] is True and st_n["archiveNoteStampExists"] is False
                    and st_n["stageHScroll"] <= 0
                    and st_n["gardenRect"]["left"] >= -0.5
                    and st_n["gardenRect"]["right"] <= width + 0.5):
                stage_problems.append(f"{sid}@{width} st={st_n} m={m}")
            page.set_viewport_size({"width": 390, "height": 844})
            page.wait_for_timeout(150)
        close_stage(page)
        check(
            f"{name} 真实舞台整合抽样（390 与 360 宽，满 30 养分）：植株/花头不溢出舞台、无横向滚动、信息区与资源栏在视口内、实体无 0<opacity<1、主按钮可见且无预置印章",
            len(stage_problems) == before_count,
            "; ".join(stage_problems[before_count:]),
        )

    print("== 10. 新 context 重登一致性（每日登录不重复入账 + 首次引导基线）==", flush=True)
    set_planted("rose", 15, 0, False, water=5, fertilizer=5)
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
        "新 context 快照与库一致：钱包 5/5、玫瑰 15 养分、30 张花谱卡（玫瑰1/郁金香2/其余28种1）、lockedCount=0、无 newUnlock/book_seen_at",
        snap_fx["wallet"] == {"water": 5, "fertilizer": 5}
        and state_core(snap_fx) == {"phase": "planted", "species": "rose", "nutrients": 15, "overflow": 0, "fed": False}
        and len(snap_fx["book"]) == 30 and snap_fx["lockedCount"] == 0
        and "newUnlock" not in snap_fx and "book_seen_at" not in snap_fx["wallet"]
        and book_counts == {s_: (2 if s_ == "tulip" else 1) for s_ in SPECIES_ORDER},
        str(snap_fx),
    )
    hint_base = bloom_hint_record(page_fx)
    check(
        "新 context 首次建立本机引导记录：当前用户 init=true，30 种已盛开一次性全记为已见（entry/card 基线，老花不打扰）",
        hint_base is not None and hint_base["count"] == 1
        and hint_base["rec"]["init"] is True
        and set(hint_base["rec"]["entry"]) == set(SPECIES_ORDER)
        and set(hint_base["rec"]["card"]) == set(SPECIES_ORDER),
        str(hint_base),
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
    wait_stage_js(page_fx, "(s) => s.g === '0.500'", desc="FX 花房打开 g=0.500")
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
    wait_stage_js(page_fx, "(s) => s.g === '0.533'", timeout_ms=5000, desc="FX g 平滑到 0.533")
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
    # 花肥特效（金色主颗粒 + 6 金粒 + 2 金环 + 星点）；同一阶段（16→19）不跨阶段 ⇒ 不额外出 glow
    reset_fx_log(page_fx)
    rpc_before = rpc_count(page_fx, "bloom_feed")
    page_fx.locator('.bloom-stage__resbtn[data-res="fertilizer"]').click()
    wait_rpc(page_fx, "bloom_feed", rpc_before)
    wait_state(page_fx, lambda s: s["state"]["nutrients"] == 19 and s["wallet"]["fertilizer"] == 4, "FX 花肥后 19 养分")
    fert_fx = wait_until(
        page_fx,
        lambda: all(("bloom-fx--" + k) in fx_log(page_fx) for k in ("goldmain", "grain", "goldring", "spark")),
        timeout_ms=2000, desc="花肥特效元素出现",
    )
    fx_log_now = fx_log(page_fx)
    grain_n = fx_log_now.count("bloom-fx--grain")
    ring_n = fx_log_now.count("bloom-fx--goldring")
    spark_n = fx_log_now.count("bloom-fx--spark")
    check(
        "FX 开启：花肥浇灌生成 金色主颗粒 + 6 金粒 + 2 金环 + 星点 特效元素（同阶段无 glow），最终 g 平滑到 0.633",
        fert_fx and grain_n == 6 and ring_n == 2 and spark_n >= 4
        and "bloom-fx--goldmain" in fx_log_now and "bloom-fx--glow" not in fx_log_now
        and wait_stage_js(page_fx, "(s) => s.g === '0.633'", timeout_ms=5000, desc="FX g=0.633"),
        str(fx_log_now[:24]),
    )
    # 入谱仪式（动效通道）：点花 → 收束轻颤 + RPC 并发 → 花卡飞向左上花谱 → 书本反馈 → 成功后花笺（动态印章）
    today_fx = local_today(page_fx)
    reset_fx_log(page_fx)
    patch_state(phase="planted", species="rose", nutrients=30, overflow=0, fed=True)
    refresh_bloom(page_fx)
    wait_stage_js(page_fx, "(s) => s.g === '1.000' && s.archiveActionVisible === true", timeout_ms=5000, desc="FX 平滑到满 30 盛放")
    st_fx0 = stage_snap(page_fx)
    check(
        "FX 开启：满 30 主按钮「收进花谱」在信息区底部安全区；点击前无花笺、DOM 无预置印章",
        st_fx0["archiveActionVisible"] is True and st_fx0["archiveActionText"] == "收进花谱"
        and st_fx0["archiveActionInInfo"] is True and st_fx0["archiveBelowGarden"] is True
        and st_fx0["archiveInViewport"] is True and st_fx0["stageHScroll"] <= 0
        and st_fx0["archiveNoteVisible"] is False and st_fx0["archiveNoteStampExists"] is False
        and st_fx0["archiveState"] == "idle",
        str({k: st_fx0[k] for k in ("archiveActionText", "archiveActionVisible", "archiveNoteVisible", "archiveNoteStampExists", "archiveState")}),
    )
    head_before = page_fx.evaluate("() => document.querySelector('#bl-flower').getAttribute('transform') || ''")
    install_fx_observer(page_fx)
    install_flow_observer(page_fx)
    # 采样：#bl-flower transform（收束轻颤多帧）与飞行花卡轨迹（花头 → 左上花谱按钮）
    page_fx.evaluate("""() => {
      window.__headByState = {};
      window.__headRun = true;
      const t0 = performance.now();
      const tick = () => {
        if (!window.__headRun || performance.now() - t0 > 15000) return;
        const h = document.querySelector('#bl-flower');
        const st = document.querySelector('.bloom-stage');
        if (h && st) {
          const k = st.dataset.archiveState || 'idle';
          const v = h.getAttribute('transform') || '';
          const arr = window.__headByState[k] || (window.__headByState[k] = []);
          if (arr.indexOf(v) === -1) arr.push(v);
        }
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    }""")
    page_fx.evaluate("""() => {
      window.__flyS = [];
      window.__flyRun = true;
      const t0 = performance.now();
      const tick = () => {
        if (!window.__flyRun || performance.now() - t0 > 15000) return;
        const st = document.querySelector('.bloom-stage');
        const el = st && st.querySelector('.bloom-stage__flycard');
        if (el && st) {
          const sr = st.getBoundingClientRect();
          const r = el.getBoundingClientRect();
          window.__flyS.push({
            x: r.left + r.width / 2 - sr.left, y: r.top + r.height / 2 - sr.top,
            w: r.width, h: r.height, op: parseFloat(getComputedStyle(el).opacity),
          });
        }
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    }""")
    rpc_before = rpc_count(page_fx, "bloom_archive")
    page_fx.locator('[data-role="archiveAction"]').click()
    wait_rpc(page_fx, "bloom_archive", rpc_before)
    wait_stage_js(
        page_fx,
        "(s) => s.archiveNoteVisible === true && s.archiveState === 'note'",
        timeout_ms=8000, desc="FX 入谱花笺出现",
    )
    st_note = stage_snap(page_fx)
    head_note = page_fx.evaluate("() => document.querySelector('#bl-flower').getAttribute('transform') || ''")
    head_by_state = page_fx.evaluate("() => window.__headByState || {}")
    fly_s = page_fx.evaluate("() => (window.__flyS || []).slice()")
    page_fx.evaluate("() => { window.__flyRun = false; window.__headRun = false; }")
    fl_fx = flow_log(page_fx)
    fx_now = fx_log(page_fx)
    hb, hn = _nums(head_before), _nums(head_note)
    arch_states = []
    for e in fl_fx:
        if not arch_states or arch_states[-1] != e["archiveState"]:
            arch_states.append(e["archiveState"])
    arch_order_ok = all(x in arch_states for x in ("gathering", "flying", "note")) and (
        arch_states.index("gathering") < arch_states.index("flying") < arch_states.index("note")
    )
    fly_rows = [e for e in fl_fx if e["flycard"]]
    fly_solid = bool(fly_rows) and all(e["flycardOpacity"] is not None and e["flycardOpacity"] >= 0.99 for e in fly_rows)
    hit_rows = [e for e in fl_fx if e["bookHit"]]
    note_rows = [e for e in fl_fx if e["noteVisible"] and e["stamp"]]
    check(
        "FX 入谱状态机：gathering → flying（花卡实色不淡出）→ note（花笺+动态印章）；期间花朵轻颤收束（#bl-flower 多帧变化、花笺阶段花瓣收束）",
        arch_order_ok and fly_solid and "bloom-fx--glow" in fx_now
        and len(head_by_state.get("gathering", [])) >= 2
        and len(hb) >= 5 and len(hn) >= 5 and hn[3] < hb[3] * 0.95 and hn[4] < hb[4] * 0.98
        and any(e["bookHitAnim"] == "bloom-book-hit" for e in hit_rows)
        and any(e["noteAnim"] == "bloom-note-in" for e in note_rows),
        f"states={arch_states} glow={'bloom-fx--glow' in fx_now} gather={len(head_by_state.get('gathering', []))} "
        f"scale={hb[-2:] if len(hb) >= 2 else hb}->{hn[-2:] if len(hn) >= 2 else hn} "
        f"hit={[(e['bookHit'], e['bookHitAnim']) for e in hit_rows]} note={[(e['noteVisible'], e['stamp'], e['noteAnim']) for e in note_rows]}",
    )
    # 花卡从花头飞向左上角花谱按钮（约 400ms），最后落到按钮中心附近
    btn_rel = page_fx.evaluate("""() => {
      const st = document.querySelector('.bloom-stage');
      const b = st.querySelector('.bloom-stage__book');
      const sr = st.getBoundingClientRect();
      const r = b.getBoundingClientRect();
      return { x: r.left + r.width / 2 - sr.left, y: r.top + r.height / 2 - sr.top };
    }""")
    fly_ok = (
        len(fly_s) >= 4
        and all(s["op"] >= 0.99 and s["w"] > 2 and s["h"] > 2 for s in fly_s)
        and fly_s[-1]["y"] < fly_s[0]["y"] - 40 and fly_s[-1]["x"] < fly_s[0]["x"] - 40
        and ((fly_s[-1]["x"] - btn_rel["x"]) ** 2 + (fly_s[-1]["y"] - btn_rel["y"]) ** 2) ** 0.5 <= 22
    )
    check(
        "FX 入谱花卡：实体花卡从花头可见飞向左上花谱按钮（多帧位移、opacity 恒 1、终点落到按钮中心附近）",
        fly_ok,
        f"samples={len(fly_s)} first={fly_s[0] if fly_s else None} last={fly_s[-1] if fly_s else None} btn={btn_rel}",
    )
    note_text = st_note["archiveNoteText"]
    check(
        "FX 花笺：仅 ok=true 后出现「玫瑰 / 花语 · 偏爱 · 爱 / YYYY.MM.DD / 已入谱」印章，无次数文案；演出期间舞台保持旧画面（仍 30/30、玫瑰、无按钮/种子袋/引导）",
        st_note["archiveNoteTitle"] == "玫瑰" and st_note["archiveNoteLang"] == "花语 · 偏爱 · 爱"
        and st_note["archiveNoteDate"] == today_fx and st_note["archiveNoteStamp"] == "已入谱"
        and st_note["archiveNoteWithin"] is True
        and "第" not in note_text and "次" not in note_text and "首次" not in note_text
        and st_note["phase"] == "planted" and st_note["g"] == "1.000" and st_note["name"] == "玫瑰"
        and st_note["copy"] == STAGE_COPY[5]
        and st_note["progressLabel"] == "养分 30 / 30" and st_note["progressNow"] == "30"
        and st_note["archiveActionVisible"] is False
        and st_note["seedbagVisible"] is False and st_note["doneActionVisible"] is False,
        f"stage={st_note} noteText={note_text!r}",
    )
    # 点花笺提前收起 → 按最新快照进入终局 done（全部已解锁）
    t_note_end = time.time()
    page_fx.locator('[data-role="archiveNote"]').click()
    wait_stage_js(
        page_fx,
        "(s) => s.archiveState === 'idle' && s.phase === 'done' && s.doneActionVisible === true && s.archiveNoteVisible === false",
        timeout_ms=4000, desc="点花笺提前收起进入终局 done",
    )
    st_after_note = stage_snap(page_fx)
    hint_fx_done = bloom_hint_record(page_fx)
    check(
        "FX 花笺点一下提前收起（<0.8s）：花笺隐藏、印章从 DOM 移除、终局态出现（花谱已齐/去花谱赏花）、玫瑰入谱次数累计为 2、无入口气泡（基线已见）",
        time.time() - t_note_end < 0.8
        and st_after_note["archiveNoteStampExists"] is False and st_after_note["archiveNoteText"] == ""
        and st_after_note["archiveNoteStamp"] == "" and st_after_note["seedbagVisible"] is False
        and st_after_note["doneActionVisible"] is True and st_after_note["doneActionText"] == "去花谱赏花"
        and st_after_note["doneActionWithin"] is True
        and st_after_note["name"] == "花谱已齐"
        and st_after_note["copy"] == "这一批花都开好了，更多新花正在来的路上"
        and st_after_note["bookTipVisible"] is False and st_after_note["bookLit"] is False
        and hint_fx_done is not None and hint_fx_done["rec"]["init"] is True
        and set(hint_fx_done["rec"]["entry"]) == set(SPECIES_ORDER)
        and set(hint_fx_done["rec"]["card"]) == set(SPECIES_ORDER)
        and bloom_snapshot(page_fx)["state"]["phase"] == "done"
        and next(b for b in bloom_snapshot(page_fx)["book"] if b["species"] == "rose")["bloomCount"] == 2
        and get_book_row("rose")["bloom_count"] == 2,
        f"elapsed={time.time() - t_note_end:.2f}s stage={st_after_note} hints={hint_fx_done}",
    )
    # 终局「去花谱赏花」打开花谱（新花房实例首次打开 → 留白卡第 1 句；基线已见无新卡高亮）
    reset_hints(page_fx)
    blank_line0 = page_fx.evaluate("async () => (await import('/js/bloom.js')).BLANK_CARD_LINES[0]")
    book_fx = open_book(page_fx, trigger_selector='[data-role="doneAction"]')
    blanks_fx = [c for c in book_fx["cards"] if c["blank"]]
    check(
        "FX 终局「去花谱赏花」打开花谱：30 张已盛开卡无新卡高亮（基线已见，无 --new）+ 留白卡第 1 句",
        book_fx["open"] is True and len(book_fx["cards"]) == 31 and len(blanks_fx) == 1
        and blanks_fx[0]["blankText"] == blank_line0
        and all(c["isNew"] is False and c["pickExists"] is False for c in book_fx["cards"])
        and sum(1 for c in book_fx["cards"] if c["goText"] == "赏花 ›") == 30,
        str(blanks_fx) + " new=" + str(sum(1 for c in book_fx["cards"] if c["isNew"])),
    )
    # 赏花默认自动播一遍：打开即从花苞 → 盛开（2.2s），无需点「再看一次盛开」
    install_view_observer(page_fx)
    page_fx.locator('.bloom-book__card[data-species="sunflower"] .bloom-book__art').click()
    wait_view(page_fx, lambda v: v["shown"] and v["state"] == "playing", "FX 赏花默认从花苞开始播放")
    wait_view(page_fx, lambda v: v["state"] == "bloom" and v["open"] == "1.000", "FX 赏花自动播到盛开终态", timeout_ms=6000)
    v_auto = view_snap(page_fx)
    auto_log = view_log(page_fx)
    auto_play = [e for e in auto_log if e["state"] == "playing"]
    auto_opens = [float(e["open"]) for e in auto_play]
    check(
        "FX 赏花默认自动播一遍：打开即 playing 多帧递增（open<0.2 → 中间帧 → 1.000）并停在盛开终态（无需点「再看一次盛开」）",
        v_auto["shown"] is True and v_auto["species"] == "sunflower"
        and v_auto["state"] == "bloom" and v_auto["open"] == "1.000"
        and len({e["open"] for e in auto_play}) >= 6
        and any(x < 0.2 for x in auto_opens) and any(0.3 < x < 0.95 for x in auto_opens)
        and auto_log[-1]["state"] == "bloom" and auto_log[-1]["open"] == "1.000",
        f"playFrames={len(auto_play)} opens={auto_opens[:6]}..{auto_opens[-3:]} log={auto_log[:4]}..{auto_log[-2:]}",
    )
    close_showcase(page_fx)
    wait_until(page_fx, lambda: (view_snap(page_fx) or {}).get("shown") is False, timeout_ms=4000, desc="关闭赏花")
    # 播放中点花图 → 立即跳终态（不必等 2.2s）
    install_view_observer(page_fx)
    page_fx.locator('.bloom-book__card[data-species="peony"] .bloom-book__art').click()
    v_p0 = wait_view(page_fx, lambda v: v["shown"] and v["state"] == "playing", "牡丹赏花开始播放")
    page_fx.wait_for_timeout(120)
    t_skip = time.time()
    page_fx.locator('[data-role="viewArt"]').click()
    v_skip = wait_view(page_fx, lambda v: v["state"] == "bloom" and v["open"] == "1.000", "点花图立即跳到盛开终态", timeout_ms=700)
    skip_log = view_log(page_fx)
    check(
        "FX 赏花播放中点花图立即跳到盛开终态（<0.45s，data-open=1.000）且保留大号盛开图",
        v_p0["state"] == "playing" and v_p0["open"] != "1.000"
        and v_skip["state"] == "bloom" and v_skip["open"] == "1.000"
        and skip_log[-1]["state"] == "bloom" and skip_log[-1]["open"] == "1.000"
        and time.time() - t_skip < 0.45
        and v_skip["svgCount"] == 1 and v_skip["name"] == "牡丹",
        f"early={v_p0['open']}/{v_p0['state']} skip={v_skip['open']}/{v_skip['state']} dt={time.time() - t_skip:.2f}s log={skip_log[-3:]}",
    )
    close_showcase(page_fx)
    close_book(page_fx)
    ctx_fx.close()

    print("== 12. prefers-reduced-motion：即使移除了 fx 关与 e2e-stable 也完全静止 ==", flush=True)
    set_planted("rose", 4, 0, False, water=1, fertilizer=0)
    ctx_rm, page_rm = session_context(browser, ctx, reduced_motion="reduce")
    check(
        "reduced-motion context 复用已登录会话就绪（非登录页、应用主界面已挂载）",
        page_rm.evaluate("() => document.body.dataset.appReady === '1'") and page_rm.locator("#bloomEntry:not([hidden])").count() == 1,
        page_rm.url,
    )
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
    check("复用会话打开不再触发登录入账（水仍 1、无登录入账提示）", get_wallet()["water"] == 1 and "今日登录 · 水滴 +1" not in hints(page_rm), str(hints(page_rm)))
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
        seedbagBag: g('.bloom-seedbag__bag'),
        seedbagMouth: g('.bloom-seedbag__mouth'),
        note: g('.bloom-stage__note'),
        reveal: g('.bloom-stage__reveal'),
        book: g('.bloom-stage__book'),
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
        "reduced-motion：花谱 30 张已盛开卡（彩色盛开图 + 已盛开 + 盛开于日期）",
        book_rm["open"] is True
        and sum(1 for c in book_rm["cards"]
                if c["status"] == "bloomed" and c["artBloom"] is True and c["statusText"] == "已盛开"
                and c["date"].startswith("盛开于 ")) == 30,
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
    # reduced-motion 入谱：一步完成直接进终局 done，无飞卡/花笺/印章/书本反馈
    patch_state(nutrients=30, overflow=0, fed=True)
    refresh_bloom(page_rm)
    wait_stage(page_rm, lambda s: s["g"] == "1.000" and s["archiveActionVisible"] is True, "reduced-motion 满 30 主按钮就绪")
    install_flow_observer(page_rm)
    reset_fx_log(page_rm)
    rpc_before = rpc_count(page_rm, "bloom_archive")
    page_rm.locator('[data-role="archiveAction"]').click()
    wait_rpc(page_rm, "bloom_archive", rpc_before)
    wait_stage(
        page_rm,
        lambda s: s["phase"] == "done" and s["doneActionVisible"] is True
        and s["archiveState"] == "idle" and s["archiveNoteVisible"] is False
        and s["archiveActionVisible"] is False and s["seedbagVisible"] is False,
        "reduced-motion 入谱瞬时进入终局 done",
    )
    st_rm_arch = stage_snap(page_rm)
    rm_flow = flow_log(page_rm)
    check(
        "reduced-motion 入谱：点按钮一步完成进入终局 done（花谱已齐 +「去花谱赏花」），无花笺/无印章/无飞卡/无书本反馈、archiveState 始终 idle、无 glow 特效；玫瑰次数 +1",
        rpc_count(page_rm, "bloom_archive") - rpc_before == 1
        and all(e["archiveState"] == "idle" and not e["flycard"] and not e["noteVisible"]
                and not e["stamp"] and not e["bookHit"] for e in rm_flow)
        and st_rm_arch["archiveNoteStampExists"] is False
        and st_rm_arch["name"] == "花谱已齐"
        and st_rm_arch["copy"] == "这一批花都开好了，更多新花正在来的路上"
        and st_rm_arch["doneActionText"] == "去花谱赏花"
        and "bloom-fx--glow" not in fx_log(page_rm)
        and next(b for b in bloom_snapshot(page_rm)["book"] if b["species"] == "rose")["bloomCount"] == 3
        and get_book_row("rose")["bloom_count"] == 3
        and bloom_snapshot(page_rm)["state"]["phase"] == "done",
        f"flow={rm_flow[:6]} fx={fx_log(page_rm)} stage={st_rm_arch}",
    )
    ctx_rm.close()

    # §13 测试包真实通道（白名单动效/过渡、自适应弹簧、FX 种子袋、赏花重播、土屑、empty_pool）已整体下沉组件测试
    # scripts/test_bloom_fx_sweep_component.mjs（35 项：FX 通道 + 降级通道，零页面错误 + 只读守卫）。

    print("== 14. 测试重置（真实库）+ 种子袋 FX（剪影与 30 档 sweep 已下沉组件测试）==", flush=True)
    ctx_sw, page_sw = session_context(browser, ctx)
    check(
        "全量逐档 context 复用已登录会话就绪（非登录页、应用主界面已挂载）",
        page_sw.evaluate("() => document.body.dataset.appReady === '1'") and page_sw.locator("#bloomEntry:not([hidden])").count() == 1,
        page_sw.url,
    )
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
        "测试重置「测试重置」按钮：重置为玫瑰 0 养分、水滴/花肥各 60、进度 0/30、提示「已重置」",
        rs["phase"] == "planted" and rs["name"] == "玫瑰" and rs["g"] == "0.000"
        and rs["copy"] == STAGE_COPY[0] and rs["water"] == "60" and rs["fertilizer"] == "60"
        and rs["progressHidden"] is False and rs["progressLabel"] == "养分 0 / 30"
        and rs["progressNow"] == "0" and fill_pct_style_ok(rs["progressFillStyleWidth"], 0)
        and rs["waterDisabled"] is False and rs["fertDisabled"] is False
        and wait_hint(page_sw, "已重置：养分清零，水滴/花肥各 60"),
        f"stage={rs} hints={hints(page_sw)}",
    )
    hint_rs = bloom_hint_record(page_sw)
    check(
        "测试重置落库：wallet 60/60、state planted/rose/0/0/false、花谱仅玫瑰（未入谱 0 次）、lockedCount=29、无 newUnlock/book_seen_at；本机引导记录清空重建 baseline",
        snap_rs["wallet"] == {"water": 60, "fertilizer": 60}
        and state_core(snap_rs) == {"phase": "planted", "species": "rose", "nutrients": 0, "overflow": 0, "fed": False}
        and len(snap_rs["book"]) == 1 and snap_rs["book"][0]["species"] == "rose"
        and snap_rs["book"][0]["status"] == "waiting" and snap_rs["book"][0]["bloomCount"] == 0
        and snap_rs["book"][0]["firstBloomAt"] is None
        and snap_rs["lockedCount"] == 29
        and "newUnlock" not in snap_rs and "book_seen_at" not in snap_rs["wallet"]
        and len(book_rs) == 1 and book_rs[0]["species"] == "rose"
        and book_rs[0]["bloom_count"] == 0 and book_rs[0]["first_bloom_at"] is None
        and book_rs[0]["last_bloom_at"] is None
        and get_book_row("tulip") is None and get_book_row("lily") is None
        and rs["bookTipVisible"] is False and rs["bookLit"] is False
        and hint_rs is not None and hint_rs["rec"]["init"] is True
        and hint_rs["rec"]["entry"] == [] and hint_rs["rec"]["card"] == [],
        f"snap={snap_rs['wallet']}/{snap_rs['state']} book={book_rs} hints={hint_rs}",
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
    # 未盛开剪影（seed/sprout/bud）、真实点击水滴 30 次逐档（文案/进度条/顶栏 5/16/27 阈值、31 档画面指标、
    # 30 养分主按钮无预置印章）已下沉组件测试 scripts/test_bloom_fx_sweep_component.mjs（降级通道 30 档 sweep）；
    # 下面保留「再次点击测试重置可反复」真实库校验。
    # 再点一次重置：可反复测试；也把库留给后续人工测试（60/60）
    rpc_before = rpc_count(page_sw, "bloom_test_reset")
    page_sw.locator(".bloom-stage__testreset").click()
    wait_rpc(page_sw, "bloom_test_reset", rpc_before)
    ok_re = wait_stage_js(
        page_sw,
        "(s) => s.g === '0.000' && s.water === '60' && s.fertilizer === '60' && s.progressLabel === '养分 0 / 30' && s.archiveActionVisible === false && s.archiveActionHidden === true",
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
    # 预置：除玫瑰与紫罗兰外 28 种全部已解锁待盛开（bloom_count=0），使种子袋抽奖池只剩紫罗兰 → 确定性抽中
    pool_fix = [sp for sp in SPECIES_ORDER if sp not in ("rose", "violet")]
    pool_rows = seed_book_rows(pool_fix, bloomed=False)
    check(
        "测试库预置花谱 28 行已解锁待盛开（除玫瑰/紫罗兰）→ 抽奖池仅剩紫罗兰（lockedCount=1）",
        len(pool_fix) == 28 and pool_rows is not None and len(pool_rows) == 28
        and all(r["bloom_count"] == 0 and r["first_bloom_at"] is None and r["last_bloom_at"] is None
                for r in pool_rows),
        f"n={len(pool_fix)} rows={len(pool_rows or [])}",
    )
    # === FX 种子袋演出（保留 html.e2e-stable 仅移除 __e2e_fx_off：白名单下摇袋 → 开袋 → 落土 → 揭晓）===
    patch_state(nutrients=30, overflow=2, fed=True)
    arch_setup = rpc_page(page_sw, "bloomArchive")
    refresh_bloom(page_sw)
    wait_stage_js(
        page_sw,
        "(s) => s.phase === 'seedbag' && s.seedbagVisible === true && s.seedbagState === 'idle'",
        desc="FX 种子袋前置 phase=seedbag（降级态）",
    )
    check(
        "FX 种子袋前置：玫瑰入谱 → phase=seedbag、溢余粮 2 保留给下一株",
        arch_setup["ok"] is True and arch_setup["state"]["phase"] == "seedbag"
        and arch_setup["state"]["overflow"] == 2 and arch_setup["state"]["nutrients"] == 0,
        str(arch_setup.get("state")),
    )
    close_stage(page_sw)
    page_sw.evaluate("() => { localStorage.removeItem('__e2e_fx_off'); }")
    bag_env = page_sw.evaluate("""() => ({
      stable: document.documentElement.classList.contains('e2e-stable'),
      fxOff: localStorage.getItem('__e2e_fx_off'),
      reduced: matchMedia('(prefers-reduced-motion: reduce)').matches,
    })""")
    check(
        "FX 种子袋前置：保留 html.e2e-stable 仅移除 __e2e_fx_off（真实测试通道白名单动效），非 reduced-motion",
        bag_env["stable"] is True and bag_env["fxOff"] is None and bag_env["reduced"] is False,
        str(bag_env),
    )
    open_stage(page_sw)
    wait_stage_js(
        page_sw,
        "(s) => s.motion === true && s.phase === 'seedbag' && s.seedbagVisible === true && s.seedbagBtnVisible === true && s.seedbagState === 'idle' && s.seedbagRect != null && s.soilTop != null",
        desc="FX 种子袋界面打开（动效通道）",
    )
    st_bag0 = stage_snap(page_sw)
    bag_css = page_sw.evaluate("""() => {
      const el = document.querySelector('.bloom-seedbag__bag');
      if (!el) return null;
      const s = getComputedStyle(el);
      return { anim: s.animationName, dur: s.animationDuration, count: s.animationIterationCount };
    }""")
    sbr0, stop0 = st_bag0["seedbagRect"], st_bag0["soilTop"]
    check(
        "FX 种子袋静置土面：底部贴真实土堆顶面（+3px 压边）、水平居中；信息区不再显示「还有 N 种未解锁」（bagMeta 不存在）+ 余粮 +2 +「点开种子袋，看看下一朵是什么花」；白名单呼吸动画 bloom-seedbag-breathe 3.4s infinite",
        abs((sbr0["bottom"] - stop0["y"]) - 3.0) <= 2.5 and abs(sbr0["cx"] - stop0["x"]) <= 2.0
        and st_bag0["bagMetaExists"] is False and st_bag0["bagMetaVisible"] is False
        and "种未解锁" not in st_bag0["text"]
        and st_bag0["overflowHidden"] is False and st_bag0["overflowText"] == "下一株余粮 +2"
        and st_bag0["overflowHidden"] is False and st_bag0["overflowText"] == "下一株余粮 +2"
        and st_bag0["copy"] == "点开种子袋，看看下一朵是什么花"
        and st_bag0["archiveActionVisible"] is False
        and bag_css is not None and bag_css["anim"] == "bloom-seedbag-breathe"
        and bag_css["dur"] == "3.4s" and bag_css["count"] == "infinite",
        f"rect={sbr0} soil={stop0} css={bag_css} stage={st_bag0}",
    )
    install_flow_observer(page_sw)
    reset_fx_log(page_sw)
    install_fx_observer(page_sw)
    install_seedfly_sampler(page_sw, 1900)
    # 页面内（MutationObserver）记录摇袋/开袋瞬间的计算样式：shaking 480ms、opening 仅 200ms，
    # 若等 wait_for_function 看到 falling 后再发 evaluate 读 class，慢环境下 opening 已结束
    # （2026-12-16 runner 复跑实际踩到：读到时 is-opening 已撤、袋口动画已 none）。
    page_sw.evaluate("""() => {
      const btn = document.querySelector('.bloom-stage__seedbag-btn');
      window.__bagPhase = [];
      if (!btn) return;
      if (window.__bagPhaseObs) window.__bagPhaseObs.disconnect();
      let lastKey = '';
      const capture = () => {
        const b = document.querySelector('.bloom-stage__seedbag-btn');
        if (!b) return;
        const sh = b.classList.contains('is-shaking');
        const op = b.classList.contains('is-opening');
        const key = (sh ? 's' : '') + (op ? 'o' : '');
        if (key === lastKey) return;
        lastKey = key;
        const bag = document.querySelector('.bloom-seedbag__bag');
        const mouth = document.querySelector('.bloom-seedbag__mouth');
        const bs = bag ? getComputedStyle(bag) : null;
        const ms = mouth ? getComputedStyle(mouth) : null;
        window.__bagPhase.push({
          t: Math.round(performance.now()), shaking: sh, opening: op,
          bagAnim: bs ? bs.animationName : '', bagDur: bs ? bs.animationDuration : '', bagCount: bs ? bs.animationIterationCount : '',
          mouthAnim: ms ? ms.animationName : '', mouthDur: ms ? ms.animationDuration : '', mouthFill: ms ? ms.animationFillMode : '',
        });
      };
      window.__bagPhaseObs = new MutationObserver(capture);
      window.__bagPhaseObs.observe(btn, { attributes: true, attributeFilter: ['class'] });
      capture();
    }""")
    rpc_before = rpc_count(page_sw, "bloom_open_seedbag")
    click_res = page_sw.evaluate("""() => {
      const b = document.querySelector('.bloom-stage__seedbag-btn');
      b.click(); b.click();
      const stage = document.querySelector('.bloom-stage');
      const el = document.querySelector('.bloom-seedbag__bag');
      const s = el ? getComputedStyle(el) : null;
      return {
        seedbagState: stage ? (stage.dataset.seedbagDraw || '') : '',
        shakeCls: b.classList.contains('is-shaking'),
        anim: s ? s.animationName : '', dur: s ? s.animationDuration : '', count: s ? s.animationIterationCount : '',
      };
    }""")
    wait_rpc(page_sw, "bloom_open_seedbag", rpc_before)
    check(
        "FX 种子袋摇袋：点击瞬间进入 shaking（is-shaking，袋子 squash & stretch bloom-seedbag-shake 0.48s）；同帧双击 busy 守卫只调用一次 bloom_open_seedbag",
        click_res["seedbagState"] == "shaking"
        and click_res["shakeCls"] is True
        and click_res["anim"] == "bloom-seedbag-shake" and click_res["dur"] == "0.48s" and click_res["count"] == "1"
        and rpc_count(page_sw, "bloom_open_seedbag") - rpc_before == 1,
        f"click={click_res} calls={rpc_count(page_sw, 'bloom_open_seedbag') - rpc_before}",
    )
    try:
        page_sw.wait_for_function(
            "() => (window.__flowLog || []).some((e) => e.seedbagDraw === 'falling')",
            timeout=2500, polling=30,
        )
        falling_seen = True
    except PlaywrightTimeoutError:
        print("    [等待超时] FX 种子袋进入 falling 阶段（2500ms）", flush=True)
        falling_seen = False
    bag_phases = page_sw.evaluate("() => { if (window.__bagPhaseObs) window.__bagPhaseObs.disconnect(); return (window.__bagPhase || []).slice(); }")
    opening_rec = next((p for p in bag_phases if p.get("opening") and not p.get("shaking")), None)
    check(
        "FX 种子袋开袋：shaking → opening（is-opening），袋口动画 bloom-seedbag-mouth 0.2s forwards 展开，暖光团 bloom-fx--bagglow + 3 星点 bloom-fx--bagspark 溢出（光效半透明，袋子实体实色）",
        falling_seen and opening_rec is not None
        and opening_rec["mouthAnim"] == "bloom-seedbag-mouth"
        and opening_rec["mouthDur"] == "0.2s" and opening_rec["mouthFill"] == "forwards"
        and fx_log(page_sw).count("bloom-fx--bagglow") >= 1
        and fx_log(page_sw).count("bloom-fx--bagspark") == 3,
        f"falling={falling_seen} phases={bag_phases} fx={fx_log(page_sw)[:14]}",
    )
    t_rev_seen = None
    wait_stage_js(
        page_sw,
        "(s) => s.seedbagState === 'reveal' && s.seedRevealVisible === true && s.phase === 'planted' && s.seedbagVisible === false && s.seedRevealTitle.indexOf('种子袋开出「') === 0 && s.seedRect != null",
        timeout_ms=6000, desc="FX 种子袋落土后揭晓",
    )
    # 揭晓时新花种会 rebuildPlant（新 SVG 的 #bl-plantWrap 初始无 transform，动效通道在下一帧 rAF 才写入镜头变换）：
    # 若在首帧绘制前用 getScreenCTM 采样土堆坐标，会拿到未变换的 viewBox 坐标（x=150/y=232.5）而非真实落点。
    rev_painted = wait_js(page_sw, """() => {
      const st = document.querySelector('.bloom-stage');
      const pw = document.querySelector('.bloom-stage__svg #bl-plantWrap');
      const t = pw && pw.getAttribute('transform');
      return !!(st && pw && t && t.indexOf('scale(') >= 0 && st.dataset.phase === 'planted');
    }""", timeout_ms=2500, desc="揭晓后新植株首帧已绘制（plantWrap 变换就位）")
    st_rev = stage_snap(page_sw)
    t_rev_seen = time.time()
    snap_rev = bloom_snapshot(page_sw)
    drawn_fx = snap_rev["state"]["species"]
    drawn_fx_name = SPECIES_META[drawn_fx][0]
    drawn_fx_lang = SPECIES_META[drawn_fx][1]
    rev_text = st_rev["seedRevealText"]
    sr_rev, stop_rev = st_rev["seedRect"], st_rev["soilTop"]
    en_rev = entry_snap(page_sw)
    check(
        "FX 种子袋揭晓：抽中唯一未解锁的紫罗兰并落土、继承余粮 2（养分 2/30、overflow 清零、余粮提示隐藏）、新种子实体落在土堆区域内；种子袋退场、顶栏同步；揭晓「种子袋开出「紫罗兰」」+ 花语、无次数文案、不遮挡",
        drawn_fx == "violet"
        and state_core(snap_rev) == {"phase": "planted", "species": "violet", "nutrients": 2, "overflow": 0, "fed": False}
        and snap_rev["lockedCount"] == 0 and len(snap_rev["book"]) == 30
        and st_rev["name"] == drawn_fx_name and st_rev["plantAria"] == f"一株正在生长的{drawn_fx_name}"
        and st_rev["copy"] == STAGE_COPY[0]
        and st_rev["progressHidden"] is False and st_rev["progressLabel"] == "养分 2 / 30" and st_rev["progressNow"] == "2"
        and st_rev["overflowHidden"] is True and st_rev["seedbagVisible"] is False
        and st_rev["seedRevealTitle"] == f"种子袋开出「{drawn_fx_name}」"
        and st_rev["seedRevealLang"] == f"花语 · {drawn_fx_lang}"
        and st_rev["seedRevealWithin"] is True
        and "首次" not in rev_text and "第" not in rev_text and "次" not in rev_text
        and sr_rev is not None and stop_rev is not None
        and abs(sr_rev["cx"] - stop_rev["x"]) <= 12 and abs(sr_rev["cy"] - stop_rev["y"]) <= 18
        and sr_rev["top"] >= 0 and sr_rev["bottom"] <= st_rev["gardenRect"]["height"] + 1
        and sr_rev["left"] >= 0 and sr_rev["right"] <= st_rev["gardenRect"]["width"] + 1
        and en_rev["species"] == drawn_fx and en_rev["stage"] == "seed"
        and en_rev["aria"] == expected_aria(drawn_fx, "seed"),
        f"snap={snap_rev['state']} drawn={drawn_fx} stage={st_rev} entry={en_rev}",
    )
    fl_bag = flow_log(page_sw)
    bag_states = []
    for e in fl_bag:
        if not bag_states or bag_states[-1] != e["seedbagDraw"]:
            bag_states.append(e["seedbagDraw"])
    bag_order_ok = all(st in bag_states for st in ("shaking", "opening", "falling", "landed", "reveal")) and (
        bag_states.index("shaking") < bag_states.index("opening") < bag_states.index("falling")
        < bag_states.index("landed") < bag_states.index("reveal")
    )
    fx_bag = fx_log(page_sw)
    sf = seedfly_samples(page_sw)
    sf_ok = (
        len(sf) >= 6
        and all(s["display"] != "none" and s["op"] >= 0.99 and s["w"] > 2 and s["h"] > 2 for s in sf)
        and max(s["y"] for s in sf) > min(s["y"] for s in sf) + 20
        and min(s["y"] for s in sf) < sf[0]["y"] - 1.5
        and ((sf[-1]["x"] - stop_rev["x"]) ** 2 + (sf[-1]["y"] - stop_rev["y"]) ** 2) ** 0.5 <= 10
        and all(abs(s["x"] - stop_rev["x"]) <= 6 for s in sf)
    )
    check(
        "FX 种子袋演出序列：shaking → opening → falling（种子实体实色抛物线下落：多帧位移、先微升后落、落点=真实土堆顶面 getScreenCTM 坐标）→ landed（土面涟漪 + 3 土屑）→ reveal；期间揭晓条未提前出现",
        bag_order_ok and sf_ok
        and fx_bag.count("bloom-fx--soilripple") >= 1 and fx_bag.count("bloom-fx--soilcrumb") == 3
        and all(not e["revealVisible"] for e in fl_bag if e["seedbagDraw"] != "reveal")
        and any(e["bagShaking"] for e in fl_bag) and any(e["bagOpening"] for e in fl_bag)
        and any(e["seedfly"] and (e["seedflyOpacity"] or 0) >= 0.99 for e in fl_bag),
        f"states={bag_states} sf_n={len(sf)} first={sf[0] if sf else None} last={sf[-1] if sf else None} soil={stop_rev} "
        f"painted={rev_painted} "
        f"fx={{glow:{fx_bag.count('bloom-fx--bagglow')},spark:{fx_bag.count('bloom-fx--bagspark')},ripple:{fx_bag.count('bloom-fx--soilripple')},crumb:{fx_bag.count('bloom-fx--soilcrumb')}}}",
    )
    wait_stage_js(
        page_sw,
        "(s) => s.seedbagState === 'idle' && s.seedRevealVisible === false && s.seedRevealText === ''",
        timeout_ms=4000, desc="FX 种子袋揭晓自动收起（~1.8s）",
    )
    st_auto = stage_snap(page_sw)
    auto_dt = time.time() - t_rev_seen
    leftover = page_sw.evaluate("""() => {
      const st = document.querySelector('.bloom-stage');
      if (!st) return null;
      const btn = st.querySelector('.bloom-stage__seedbag-btn');
      return {
        fx: (() => {
          const f = window.__bloomCanvasFx;
          const d = f && typeof f.debug === 'function' ? f.debug() : null;
          return d && d.fx ? d.fx.active : 0;
        })(),
        flycard: st.querySelectorAll('.bloom-stage__flycard, [data-role="flycard"]').length,
        seedfly: st.querySelectorAll('.bloom-stage__seedflight').length,
        shakeCls: !!(btn && (btn.classList.contains('is-shaking') || btn.classList.contains('is-opening'))),
        revealHidden: st.querySelector('[data-role="seedReveal"]').hidden,
        stampExists: !!st.querySelector('[data-role="noteStamp"]'),
        noteHidden: st.querySelector('[data-role="archiveNote"]').hidden,
      };
    }""")
    check(
        "FX 种子袋揭晓自动收起（约 1.8s 无需点击）：阶段状态回 idle、无残留特效/飞行种子/花卡/印章/花笺，新植株与新种子仍在土堆上",
        st_auto["seedbagState"] == "idle" and st_auto["seedRevealVisible"] is False
        and st_auto["phase"] == "planted" and st_auto["name"] == drawn_fx_name
        and st_auto["g"] == "0.067" and st_auto["copy"] == STAGE_COPY[0]
        and st_auto["progressLabel"] == "养分 2 / 30" and st_auto["progressNow"] == "2"
        and 1.4 <= auto_dt <= 2.2
        and leftover is not None and leftover["fx"] == 0 and leftover["flycard"] == 0 and leftover["seedfly"] == 0
        and leftover["shakeCls"] is False and leftover["revealHidden"] is True
        and leftover["stampExists"] is False and leftover["noteHidden"] is True
        and st_auto["seedRect"] is not None,
        f"auto={auto_dt:.2f}s stage={st_auto} leftover={leftover}",
    )
    ctx_sw.close()

    print("== 15. 花房改版：真实库来访者/照料 Realtime/花礼/测试工具（视觉/轮播/面板细节已下沉组件测试）==", flush=True)
    # ---------- 15.1 准备：M（动效通道：保留 e2e-stable 仅移除 __e2e_fx_off + 日期替身）、B（e2e-beta 降级默认） ----------
    ctx_m, page_m = session_context(browser, ctx)
    ctx_m.add_init_script(DATE_STUB_JS)
    page_m.evaluate("() => { localStorage.removeItem('__e2e_fx_off'); }")
    page_m.reload(wait_until="domcontentloaded")
    page_m.wait_for_selector("body[data-app-ready='1']", timeout=20000)
    page_m.wait_for_selector("body[data-list-ready='1']", timeout=20000)
    page_m.wait_for_selector("#bloomEntry:not([hidden])", timeout=10000)
    m_env = page_m.evaluate("""() => ({
      stable: document.documentElement.classList.contains('e2e-stable'),
      fxOff: localStorage.getItem('__e2e_fx_off'),
      reduced: matchMedia('(prefers-reduced-motion: reduce)').matches,
      dateStub: typeof window.__setFixedNow === 'function' && typeof window.__clearFixedNow === 'function',
    })""")
    check(
        "花房改版 M（动效）前置：复用已登录会话 + 保留 html.e2e-stable 仅移除 __e2e_fx_off + 日期替身生效、非 reduced-motion",
        page_m.evaluate("() => document.body.dataset.appReady === '1'") is True
        and m_env["stable"] is True and m_env["fxOff"] is None and m_env["reduced"] is False
        and m_env["dateStub"] is True,
        str(m_env),
    )

    ctx_b, page_b = new_test_context(browser)
    ctx_b.add_init_script(DATE_STUB_JS)
    check("第二账号（e2e-beta）登录成功进入主页", login(page_b, BASE, SECOND_USER, TEST_PASSWORD), page_b.url)
    b_env = page_b.evaluate("""() => ({
      stable: document.documentElement.classList.contains('e2e-stable'),
      fxOff: localStorage.getItem('__e2e_fx_off'),
      dateStub: typeof window.__setFixedNow === 'function',
    })""")
    check(
        "花房改版 B（降级）前置：html.e2e-stable + __e2e_fx_off=1（降级通道）+ 日期替身就绪",
        b_env["stable"] is True and b_env["fxOff"] == "1" and b_env["dateStub"] is True,
        str(b_env),
    )

    me = page_m.evaluate("""async () => {
      const m = await import('/js/auth.js');
      return await m.auth.getCurrentUser();
    }""")
    profs = rest("GET", "profiles?select=id,username,display_name") or []
    prof_by_id = {p["id"]: p for p in profs}
    alpha_prof = next((p for p in profs if p["username"] == "e2e-alpha"), None)
    beta_prof = next((p for p in profs if p["username"] == SECOND_USER), None)
    if not alpha_prof and me and me.get("id") in prof_by_id:
        alpha_prof = prof_by_id[me["id"]]
    me_id = (alpha_prof or {}).get("id") or (me or {}).get("id")
    ALPHA_NAME = (alpha_prof or {}).get("display_name") or (me or {}).get("displayName") or "E2E-Alpha"
    BETA_ID = (beta_prof or {}).get("id") or ""
    BETA_NAME = (beta_prof or {}).get("display_name") or "E2E-Beta"
    check(
        "测试库账号解析：当前登录为 e2e-alpha（E2E-Alpha）、对方为 e2e-beta（E2E-Beta），并含 admin 分析看板账号（被排除）",
        bool(me_id) and bool(BETA_ID) and me_id != BETA_ID
        and ALPHA_NAME == "E2E-Alpha" and BETA_NAME == "E2E-Beta"
        and any(p.get("username") == "admin" for p in profs),
        f"me={me and {k: me.get(k) for k in ('id','username','displayName')}} names={ALPHA_NAME}/{BETA_NAME}",
    )

    rpc_page(page_m, "bloomTestReset")
    set_planted("rose", 10, 0, False, water=10, fertilizer=10)
    # 2026-12-26 来访者玩法：测试重置会清空 visitor 列，随后 bloom_get_state 的懒评估会按当天骰
    # 随机决定是否来客；E2E 用测试置位钉死「今日无访客」，下面按场景显式置入访客。
    visitor_test_set(page_m, None)
    refresh_bloom(page_m)
    refresh_bloom(page_b)
    page_m.wait_for_timeout(150)
    reset_snap_m = bloom_snapshot(page_m)
    topics_m = channel_topics(page_m)
    today_visitor_day, _, _ = shanghai_day_keys()
    check(
        "改版初始快照与频道：快照含 state.careEvents=[] 与 gift:{incoming:null,outgoingUnopened:false,sentToday:false,received:[]}；visitor 结构齐全且测试置位后今日无访客（present=false/kind=null/warmth=null/monthCount=0）；Realtime 主频道 bloom-changes 与花礼独立频道 bloom-gift-changes 均已订阅",
        reset_snap_m["state"]["careEvents"] == []
        and reset_snap_m["gift"] == {"incoming": None, "outgoingUnopened": False, "sentToday": False, "received": []}
        and reset_snap_m["visitor"] == {
            "day": today_visitor_day, "kind": None, "present": False,
            "releasedBy": None, "releasedAt": None, "warmth": None, "monthCount": 0,
        }
        and topics_m is not None and "realtime:bloom-changes" in topics_m and "realtime:bloom-gift-changes" in topics_m,
        lambda: f"gift={reset_snap_m.get('gift')} care={reset_snap_m.get('state', {}).get('careEvents')} "
                f"visitor={reset_snap_m.get('visitor')} topics={topics_m}",
    )

    # ---------- 15.2 M 动效通道：真实库来访者蝴蝶放走（四时场景/粒子/入场悬停/寒雀/萤火虫细节已下沉组件测试） ----------
    open_stage(page_m)
    wait_stage_js(page_m, "(s) => s.motion === true && s.g === '0.333'", desc="15.2 M 花房打开（动效通道，g=0.333）")
    t_ok = set_scene_time(page_m, 2026, 4, 15, 7)
    spring_ok = wait_js(page_m, """() => {
      const st = document.querySelector('.bloom-stage');
      if (!st || st.dataset.time !== 'dawn' || st.dataset.season !== 'spring') return false;
      const fx = window.__bloomCanvasFx;
      const d = fx && typeof fx.debug === 'function' ? fx.debug() : null;
      if (!d || !d.env) return false;
      return d.motion === true && d.env.time === 'dawn' && d.env.season === 'spring' && d.env.total === 6;
    }""", timeout_ms=4000, desc="春·清晨场景生效")
    v_spring_res = visitor_test_set(page_m, "butterfly")
    refresh_bloom_settled(page_m)
    bfly_ready = wait_js(page_m, """() => {
      const b = document.querySelector('.bloom-egg--butterfly');
      const fx = window.__bloomCanvasFx;
      const d = fx && typeof fx.debug === 'function' ? fx.debug() : null;
      if (!b || b.classList.contains('is-leaving') || !(d && d.bfly && d.bfly.mode === 'idle'
          && d.bfly.placed && !d.bfly.entry && !d.bfly.air && !d.bfly.wander)) return false;
      const r = b.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && r.left >= 0 && r.top >= 0 && r.right <= window.innerWidth && r.bottom <= window.innerHeight;
    }""", timeout_ms=16000, desc="置位蝴蝶访客后春清晨飞入并停驻花/叶视口内（DOM + Canvas）")
    bfly_box = page_m.locator(".bloom-egg--butterfly").bounding_box() if bfly_ready else None
    reset_hints(page_m)
    if bfly_ready:
        # 蝴蝶命中区（透明 DOM 按钮）逐帧跟随 Canvas 蝴蝶位置/风摆：Playwright 默认稳定性检查会一直等
        # “两帧包围盒不变”而超时；force=True 跳过稳定性但仍按命中区中心发真实鼠标事件。
        page_m.locator(".bloom-egg--butterfly").click(force=True)
    bfly_seen = wait_js(page_m, """() => {
      const b = document.querySelector('.bloom-egg--butterfly');
      const fx = window.__bloomCanvasFx;
      const d = fx && typeof fx.debug === 'function' ? fx.debug() : null;
      return !!b && b.classList.contains('is-fly')
        && !!(d && d.bfly && d.bfly.mode === 'fly' && d.bfly.hasOnDone === true);
    }""", timeout_ms=2500, desc="蝴蝶点击后 is-fly + Canvas 飞走（mode=fly/hasOnDone）") if bfly_ready else False
    bfly_after = page_m.evaluate("""() => {
      const b = document.querySelector('.bloom-egg--butterfly');
      if (!b) return null;
      const cs = getComputedStyle(b);
      const fx = window.__bloomCanvasFx;
      const d = fx && typeof fx.debug === 'function' ? fx.debug() : null;
      const bf = d && d.bfly ? d.bfly : null;
      return {
        cls: [...b.classList], anim: cs.animationName, dur: cs.animationDuration, pe: cs.pointerEvents,
        floats: document.querySelectorAll('.bloom-float').length,
        petalFloats: document.querySelectorAll('.bloom-float--petal').length,
        state: bf ? { mode: bf.mode, hasOnDone: bf.hasOnDone, flyDur: bf.flyDur, placed: bf.placed } : null,
      };
    }""") if bfly_ready else None
    hint_bfly = wait_hint(page_m, "蝴蝶扇了扇翅膀，飞走了。") if bfly_ready else False
    bfly_rel_snap = wait_state_snap(
        page_m,
        lambda s: s["visitor"]["present"] is False and s["visitor"]["kind"] == "butterfly"
        and s["visitor"]["releasedBy"] == me_id and s["visitor"]["warmth"] is None,
        "放走蝴蝶后服务端：present=false/kind=butterfly/releasedBy=本人/warmth=null",
    ) if bfly_ready else False
    bfly_gone = wait_js(page_m, """() => {
      const fx = window.__bloomCanvasFx;
      const d = fx && typeof fx.debug === 'function' ? fx.debug() : null;
      return document.querySelectorAll('.bloom-egg').length === 0
        && document.querySelectorAll('.bloom-egg-prop--branch').length === 0
        && document.querySelectorAll('.bloom-eggs-canvas').length === 1
        && !!d && d.bfly === null;
    }""", timeout_ms=3500, desc="蝴蝶约 2.05s 飞走后节点移除、Canvas 清空（常驻画布保留、不重生）") if bfly_ready else False
    sc_bfly_after = page_m.evaluate(SCENE_JS)
    bfly_cv_end = canvas_sig(page_m, ".bloom-eggs-canvas")
    check(
        "来访者·蝴蝶放走（真实库 + 动效通道）：春清晨置入 butterfly → .bloom-egg--butterfly（可点命中区）+ Canvas 待机；点击后 is-fly/is-leaving、无 CSS 飞走动画、Canvas 2.05s 飞走（mode=fly/flyDur=2050/hasOnDone）、0 浮粒/0 花瓣浮粒、轻提示「蝴蝶扇了扇翅膀，飞走了。」、不弹全局 toast；服务端原子占用 present=false/kind=butterfly/releasedBy=本人/warmth=null；约 2.05s 后节点移除、常驻 .bloom-eggs-canvas 保留且像素清零、不重生、0 彩蛋/0 枯枝/0 余温",
        t_ok and spring_ok and v_spring_res and v_spring_res.get("ok") is True
        and v_spring_res.get("visitor", {}).get("present") is True
        and v_spring_res.get("visitor", {}).get("kind") == "butterfly"
        and v_spring_res.get("visitor", {}).get("day") == today_visitor_day
        and bfly_ready and bfly_box is not None and bfly_box["width"] > 0 and bfly_box["height"] > 0
        and bfly_seen and hint_bfly and bfly_after is not None
        and "is-fly" in bfly_after["cls"] and "is-leaving" in bfly_after["cls"]
        and bfly_after["anim"] == "none" and bfly_after["dur"] == "0s" and bfly_after["pe"] == "none"
        and bfly_after["state"] is not None and bfly_after["state"]["mode"] == "fly"
        and bfly_after["state"]["hasOnDone"] is True and bfly_after["state"]["flyDur"] == 2050
        and bfly_after["floats"] == 0 and bfly_after["petalFloats"] == 0
        and "蝴蝶扇了扇翅膀，飞走了。" in hints(page_m)
        and toast_showing(page_m) is False
        and isinstance(bfly_rel_snap, dict)
        and bfly_rel_snap["visitor"]["day"] == today_visitor_day
        and bfly_gone and sc_bfly_after is not None
        and sc_bfly_after["eggs"]["total"] == 0 and sc_bfly_after["eggs"]["butterfly"] == 0
        and sc_bfly_after["eggs"]["sparrowCanvas"] == 1
        and sc_bfly_after["fx"]["bfly"] is None
        and bfly_cv_end is not None and bfly_cv_end["a"] == 0
        and sc_bfly_after["ambient"]["count"] == 0 and sc_bfly_after["warmth"]["count"] == 0,
        lambda: f"t={t_ok}/{spring_ok} v={v_spring_res and v_spring_res.get('visitor')} ready={bfly_ready} box={bfly_box} "
                f"seen={bfly_seen} hint={hint_bfly} after={bfly_after} "
                f"snap={bfly_rel_snap and isinstance(bfly_rel_snap, dict) and bfly_rel_snap.get('visitor')} "
                f"gone={bfly_gone} sc={sc_bfly_after and {k: sc_bfly_after[k] for k in ('eggs', 'ambient', 'warmth')}} sig={bfly_cv_end}",
    )
    close_stage(page_m)
    page_m.evaluate("() => { if (window.__clearFixedNow) window.__clearFixedNow(); try { localStorage.removeItem('bloom_test_day'); } catch (_e) {} }")

    # ---------- 15.3 M 动效通道：真实库喂水 + 署名浮条 + 双端 Realtime（轮播/重进/清空细节已下沉组件测试） ----------
    now_ms = int(time.time() * 1000)
    care_seed = [
        {"actor": BETA_ID, "kind": "fertilizer", "at": now_ms - 3 * 3600 * 1000},
        {"actor": me_id, "kind": "water", "at": now_ms - 5 * 60 * 1000},
        {"actor": me_id, "kind": "fertilizer", "at": now_ms - 10 * 1000},
    ]
    patch_state(care_events=care_seed)
    refresh_bloom_settled(page_m)
    open_stage(page_m)
    wait_stage_js(page_m, "(s) => s.motion === true && s.g === '0.333'", desc="照料测试 M 花房打开（g=0.333）")
    page_m.wait_for_timeout(180)
    sc_care0 = page_m.evaluate(SCENE_JS)
    care0_trans_durs = [x.strip() for x in sc_care0["care"]["transDur"].split(",")]
    check(
        "照料轮播基线与无圆点（M 动效，真实库快照）：进入花房按进入瞬间快照显示最新一条「E2E-Alpha · 刚刚施了肥」，无 .bloom-care__dot/.bloom-sig__dot/[data-role=sigDot]（ticker 仅文本子节点，全舞台 colorDots=0）；不显示署名浮条；ticker 白名单过渡 opacity/transform 0.26s；照料行高 16px；署名浮条内边距对称 7px 12px",
        sc_care0 and sc_care0["care"]["text"] == f"{ALPHA_NAME} · 刚刚施了肥"
        and sc_care0["colorDots"] == 0
        and sc_care0["care"]["dots"] == 0 and sc_care0["sig"]["dots"] == 0
        and sc_care0["care"]["tickerChildCount"] == 1
        and sc_care0["care"]["transProp"] == "opacity, transform"
        and len(care0_trans_durs) in (1, 2) and all(d == "0.26s" for d in care0_trans_durs)
        and sc_care0["care"]["height"] == "16px"
        and sc_care0["sig"]["show"] is False and sc_care0["sig"]["text"] == ""
        and sc_care0["sig"]["padding"] == "7px 12px",
        lambda: f"care={sc_care0 and sc_care0['care']} sig={sc_care0 and sc_care0['sig']} dots={sc_care0 and sc_care0['colorDots']}",
    )

    # 进入后立即喂水：只出现署名浮条；不把刚喂的事件插入/重置进入快照轮播
    rpc_before = rpc_count(page_m, "bloom_feed")
    page_m.locator('.bloom-stage__resbtn[data-res="water"]').click()
    feed_ok = wait_rpc(page_m, "bloom_feed", rpc_before)
    sig_show_ok = wait_js(page_m, """(a) => {
      const s = document.querySelector('.bloom-sig');
      const x = document.querySelector('.bloom-care .bloom-care__text');
      return !!s && s.classList.contains('is-show')
        && (document.querySelector('[data-role="sigText"]') || {}).textContent === a.sig
        && !!x && x.textContent !== a.forbidden
        && s.querySelectorAll('.bloom-sig__dot').length === 0
        && document.querySelectorAll('.bloom-care__dot, .bloom-sig__dot, [data-role="sigDot"]').length === 0;
    }""", arg={"sig": f"{ALPHA_NAME} 给花喂了 1 滴水", "forbidden": f"{ALPHA_NAME} · 刚刚浇了水"}, timeout_ms=5000, desc="喂水后署名浮条出现且无圆点")
    wait_state(page_m, lambda s: s["state"]["nutrients"] == 11 and len(s["state"]["careEvents"]) == 4, "喂水后快照养分 11 / careEvents 4 条")
    snap_feed = latest_rpc_snapshot(page_m) or bloom_snapshot(page_m)
    sc_feed = page_m.evaluate(SCENE_JS)
    sig_rect = sc_feed["sig"]["rect"]
    feed_care_text = sc_feed["care"]["text"]
    check(
        "喂水成功（M 动效，真实 RPC）：快照 careEvents 追加 1 条（actor=本人/kind=water），但不触发/不重置/不插入本次轮播（轮播文案仍为进入快照中的一条，绝不出现刚喂的「E2E-Alpha · 刚刚浇了水」）；署名浮条「E2E-Alpha 给花喂了 1 滴水」无圆点、内边距 7px 12px、bloom-sig-in 2.4s 白名单动画、位于视口内不溢出",
        feed_ok and sig_show_ok and snap_feed
        and snap_feed["state"]["nutrients"] == 11 and len(snap_feed["state"]["careEvents"]) == 4
        and snap_feed["state"]["careEvents"][-1]["kind"] == "water"
        and snap_feed["state"]["careEvents"][-1]["actor"] == me_id
        and feed_care_text in {
            f"{ALPHA_NAME} · 刚刚施了肥",
            f"{ALPHA_NAME} · 5 分钟前浇了水",
            f"{BETA_NAME} · 3 小时前施了肥",
        }
        and feed_care_text != f"{ALPHA_NAME} · 刚刚浇了水"
        and sc_feed["sig"]["show"] is True and sc_feed["sig"]["text"] == f"{ALPHA_NAME} 给花喂了 1 滴水"
        and sc_feed["sig"]["padding"] == "7px 12px"
        and sc_feed["sig"]["dots"] == 0 and sc_feed["care"]["dots"] == 0 and sc_feed["colorDots"] == 0
        and sc_feed["sig"]["anim"] == "bloom-sig-in" and sc_feed["sig"]["dur"] == "2.4s"
        and sig_rect is not None and sig_rect["l"] >= -0.5 and sig_rect["r"] <= 390.5,
        lambda: f"feed={feed_ok} show={sig_show_ok} snap={snap_feed and snap_feed.get('state')} sig={sc_feed and sc_feed['sig']} care={sc_feed and sc_feed['care']}",
    )

    # 双端 Realtime：B 端喂水 → A 端不刷新即出署名浮条、不把新事件插入照料行（主频道 bloom-changes）
    cross_res = rpc_page(page_b, "bloomFeed", "water")
    cross_ok = wait_js(page_m, """(a) => {
      const s = document.querySelector('.bloom-sig');
      const c = document.querySelector('.bloom-care');
      const x = c ? c.querySelector('.bloom-care__text') : null;
      return !!s && s.classList.contains('is-show')
        && (document.querySelector('[data-role="sigText"]') || {}).textContent === a.sig
        && !!c && (!x || x.textContent !== a.forbidden)
        && s.querySelectorAll('.bloom-sig__dot').length === 0
        && document.querySelectorAll('.bloom-care__dot, .bloom-sig__dot, [data-role="sigDot"]').length === 0;
    }""", arg={"sig": f"{BETA_NAME} 给花喂了 1 滴水", "forbidden": f"{BETA_NAME} · 刚刚浇了水"}, timeout_ms=9000, desc="双端 Realtime：B 喂水后 A 只出署名、不插入照料行")
    sc_cross = page_m.evaluate(SCENE_JS)
    check(
        "双端 Realtime 照料（主频道 bloom-changes，真实库）：B 端喂水后 A 端不刷新即显示署名「E2E-Beta 给花喂了 1 滴水」（无圆点、内边距 7px 12px），照料行不插入刚喂的「E2E-Beta · 刚刚浇了水」；快照 careEvents=5 条、末条 actor=B/kind=water",
        cross_ok and cross_res and cross_res.get("ok") is True
        and len(cross_res["state"]["careEvents"]) == 5
        and cross_res["state"]["careEvents"][-1]["actor"] == BETA_ID
        and cross_res["state"]["careEvents"][-1]["kind"] == "water"
        and sc_cross["care"]["text"] != f"{BETA_NAME} · 刚刚浇了水"
        and sc_cross["care"]["dots"] == 0
        and sc_cross["sig"]["show"] is True and sc_cross["sig"]["text"] == f"{BETA_NAME} 给花喂了 1 滴水"
        and sc_cross["sig"]["padding"] == "7px 12px" and sc_cross["sig"]["dots"] == 0 and sc_cross["colorDots"] == 0,
        lambda: f"cross={cross_ok} res={cross_res and cross_res.get('state')} care={sc_cross and sc_cross['care']} sig={sc_cross and sc_cross['sig']}",
    )
    close_stage(page_m)

    # ---------- 15.4 B 降级通道：照料空态 / 真实库寒雀与放走（场景/时间桶/无轮播已下沉组件测试） ----------
    patch_state(care_events=[])
    refresh_bloom_settled(page_b)
    open_stage(page_b)
    wait_stage_js(page_b, "(s) => s.motion === false", desc="B 降级花房打开")
    # 等快照刷新落地：patch_state(care_events=[]) 触发的 Realtime 回声/刷新可能排在 open 之后，
    # 否则会读到上一段 cross-feed 的旧轮播文案（时序敏感，非产品缺陷）。
    care_clear_ok = wait_js(page_b, """() => {
      const c = document.querySelector('[data-role="care"]'); const x = c ? c.querySelector('.bloom-care__text') : null;
      return !!x && ['花瓣上好像还留着一点风','叶尖好像还轻轻晃着','花蕊上好像还留着一点甜'].includes(x.textContent);
    }""", timeout_ms=5000, desc="B 降级花房访客痕迹静态首条到位")
    sc_b0 = page_b.evaluate(SCENE_JS)
    check(
        "照料轮播空态（B 降级）：0 条真实照料事件 + B 端持有蝴蝶余温时静态展示访客痕迹文案（3 句之一，余温优先且不伪造照料历史；高度 16px、无署名浮条、无圆点，浮条内边距 7px 12px）",
        care_clear_ok and sc_b0 and sc_b0["motion"] is False
        and sc_b0["care"]["text"] in ("花瓣上好像还留着一点风", "叶尖好像还轻轻晃着", "花蕊上好像还留着一点甜") and sc_b0["care"]["height"] == "16px"
        and sc_b0["sig"]["show"] is False and sc_b0["sig"]["text"] == ""
        and sc_b0["care"]["dots"] == 0 and sc_b0["sig"]["dots"] == 0 and sc_b0["colorDots"] == 0
        and sc_b0["sig"]["padding"] == "7px 12px",
        lambda: f"clear={care_clear_ok} care={sc_b0 and sc_b0['care']} sig={sc_b0 and sc_b0['sig']}",
    )

    t_ok = set_scene_time(page_b, 2026, 1, 15, 12)
    bwd_ok = wait_js(page_b, """(a) => {
      const st = document.querySelector('.bloom-stage');
      if (!st || st.dataset.time !== a.t || st.dataset.season !== a.s) return false;
      const fx = window.__bloomCanvasFx;
      const d = fx && typeof fx.debug === 'function' ? fx.debug() : null;
      if (!d || !d.env) return false;
      return d.motion === a.motion && d.env.time === a.t && d.env.season === a.s && d.env.total === a.n;
    }""", arg={"t": "day", "s": "winter", "n": 5, "motion": False}, timeout_ms=4000, desc="B 降级冬·白天场景生效")
    v_b_sp = visitor_test_set(page_m, "sparrow")
    refresh_bloom_settled(page_b)
    b_sp_wait = wait_js(page_b, """() => {
      const b = document.querySelector('.bloom-egg--sparrow');
      const br = document.querySelector('.bloom-egg-prop--branch');
      return !!b && !!br && !b.classList.contains('is-leaving');
    }""", timeout_ms=4000, desc="B 降级冬白天寒雀访客出场（寒雀 + 带雪枯枝）")
    sc_bw = page_b.evaluate(SCENE_JS)
    bse = sc_bw["eggs"] if sc_bw else None
    b_sp_sig = canvas_sig(page_b, ".bloom-sparrow-canvas")
    reset_hints(page_b)
    if b_sp_wait:
        page_b.evaluate("() => { const b = document.querySelector('.bloom-egg--sparrow'); if (b) b.click(); }")
    b_sp_gone = wait_js(page_b, """() => {
      const fx = window.__bloomCanvasFx;
      const d = fx && typeof fx.debug === 'function' ? fx.debug() : null;
      return document.querySelectorAll('.bloom-egg--sparrow').length === 0
        && document.querySelectorAll('.bloom-egg-prop--branch.is-bare').length === 1
        && document.querySelectorAll('.bloom-sparrow-canvas').length === 1
        && !window.__bloomSparrowFx
        && !!(d && d.sparrow === null);
    }""", timeout_ms=2500, desc="降级寒雀点击即时移除（不播动画；常驻画布保留并清帧）") if b_sp_wait else False
    b_sp_after = page_b.evaluate("""() => {
      const fx = window.__bloomCanvasFx;
      const d = fx && typeof fx.debug === 'function' ? fx.debug() : null;
      return {
        eggs: document.querySelectorAll('.bloom-egg').length,
        branch: document.querySelectorAll('.bloom-egg-prop--branch.is-bare').length,
        floats: document.querySelectorAll('.bloom-float').length,
        canvas: document.querySelectorAll('.bloom-sparrow-canvas').length,
        fx: !!window.__bloomSparrowFx,
        warmth: document.querySelectorAll('.bloom-warmth').length,
        fxSparrow: d ? d.sparrow : 'no-debug',
        fxMotion: d ? d.motion : null,
      };
    }""")
    b_sp_cv_end = canvas_sig(page_b, ".bloom-sparrow-canvas")
    b_sp_hint = wait_hint(page_b, "寒雀抖了抖翅膀，飞走了。") if b_sp_wait else False
    b_sp_rel = wait_state_snap(
        page_b,
        lambda s: s["visitor"]["present"] is False and s["visitor"]["kind"] == "sparrow"
        and s["visitor"]["releasedBy"] == BETA_ID and s["visitor"]["warmth"] is None,
        "B 降级放走寒雀后服务端：present=false/releasedBy=E2E-Beta/warmth=null",
    ) if b_sp_wait else False
    b_sp_after_wait = page_b.evaluate(SCENE_JS)
    check(
        "降级通道·冬白天寒雀与放走（真实库 + 无动画）：舞台无 bloom-stage--motion、Canvas 风场 5 雪（DOM 无粒子、画布 display none、特效画布 display none、fx.motion=false）；寒雀 1 只 + 带雪枯枝 1 根（非 is-bare）+ 常驻 .bloom-sparrow-canvas 静态待机帧有像素（调试 mode=idle/fx=false）、无余温；点击即时移除寒雀、留 1 根今日 is-bare 空枝（雪隐藏；无浮粒/无持久态/常驻画布保留且清帧 a=0、无 __bloomSparrowFx、调试 sparrow=null）、轻提示「寒雀抖了抖翅膀，飞走了。」、不弹全局 toast；服务端 present=false/kind=sparrow/releasedBy=E2E-Beta/warmth=null；不重生寒雀、空枝仍在、放走者本人无余温",
        t_ok and bwd_ok and v_b_sp and v_b_sp.get("ok") is True and b_sp_wait and sc_bw is not None
        and sc_bw["time"] == "day" and sc_bw["season"] == "winter"
        and sc_bw["motion"] is False
        and sc_bw["particles"]["total"] == 5 and sc_bw["particles"]["snow"] == 5
        and sc_bw["particles"]["domCount"] == 0 and sc_bw["particles"]["canvasDisplay"] == "none"
        and sc_bw["canvasLayers"]["particles"]["display"] == "none"
        and sc_bw["canvasLayers"]["fx"]["display"] == "none"
        and sc_bw["fx"]["motion"] is False
        and bse is not None and bse["sparrow"] == 1 and bse["branch"] == 1 and bse["branchBare"] is False
        and bse["sparrowCanvas"] == 1 and bse["sparrowFxActive"] is False
        and sc_bw["fx"]["sparrow"] is not None
        and sc_bw["fx"]["sparrow"]["mode"] == "idle"
        and sc_bw["fx"]["sparrow"]["fx"] is False
        and b_sp_sig is not None and b_sp_sig["a"] > 30
        and sc_bw["warmth"]["count"] == 0
        and b_sp_gone and b_sp_hint and b_sp_after is not None
        and b_sp_after["eggs"] == 0 and b_sp_after["branch"] == 1
        and b_sp_after["floats"] == 0 and b_sp_after["canvas"] == 1 and b_sp_after["fx"] is False
        and b_sp_after["warmth"] == 0
        and b_sp_after["fxSparrow"] is None and b_sp_after["fxMotion"] is False
        and b_sp_cv_end is not None and b_sp_cv_end["a"] == 0
        and "寒雀抖了抖翅膀，飞走了。" in hints(page_b)
        and toast_showing(page_b) is False
        and isinstance(b_sp_rel, dict)
        and b_sp_after_wait is not None
        and b_sp_after_wait["eggs"]["total"] == 0 and b_sp_after_wait["eggs"]["sparrow"] == 0
        and b_sp_after_wait["eggs"]["branch"] == 1 and b_sp_after_wait["eggs"]["branchBare"] is True and b_sp_after_wait["eggs"]["branchSnowOpacity"] == "0"
        and b_sp_after_wait["eggs"]["sparrowCanvas"] == 1
        and b_sp_after_wait["fx"]["sparrow"] is None
        and b_sp_after_wait["eggs"]["sparrowFxActive"] is False
        and b_sp_after_wait["warmth"]["count"] == 0,
        lambda: f"t={t_ok}/{bwd_ok} v={v_b_sp and v_b_sp.get('visitor')} wait={b_sp_wait} motion={sc_bw and sc_bw['motion']} "
                f"eggs={bse} sig={b_sp_sig} fxsp={sc_bw and sc_bw['fx']['sparrow']} gone={b_sp_gone} hint={b_sp_hint} "
                f"after={b_sp_after} snap={b_sp_rel and isinstance(b_sp_rel, dict) and b_sp_rel.get('visitor')} "
                f"afterWait={b_sp_after_wait and {k: b_sp_after_wait[k] for k in ('eggs', 'warmth')}} hints={hints(page_b)}",
    )
    # 等 A 端快照与 B 端放走结果对齐（A 舞台仍关闭 → 不补播离场动画），再进入 15.4b 余温断言
    refresh_bloom_settled(page_m)

    # ---------- 15.4b 双端来访者：余温（放走者不可见 / 另一伴轻点读带名字的话）与同框远端放走 ----------
    reset_hints(page_m)
    open_stage(page_m)
    t_am = set_scene_time(page_m, 2026, 1, 15, 12)
    wait_js(page_m, """() => {
      const st = document.querySelector('.bloom-stage');
      if (!st || st.dataset.time !== 'day' || st.dataset.season !== 'winter') return false;
      const fx = window.__bloomCanvasFx;
      const d = fx && typeof fx.debug === 'function' ? fx.debug() : null;
      if (!d || !d.env) return false;
      return d.motion === true && d.env.time === 'day' && d.env.season === 'winter' && d.env.total === 5;
    }""", timeout_ms=4000, desc="A 冬·白天场景生效")
    w_alpha = wait_js(page_m, """() => {
      const w = document.querySelector('.bloom-warmth');
      if (!w || w.dataset.warmth !== 'sparrow') return false;
      const r = w.getBoundingClientRect();
      const svg = w.querySelector('svg');
      return w.classList.contains('is-arrive') && r.width === 40 && r.height === 40
        && !!svg && getComputedStyle(svg).width === '20px'
        && getComputedStyle(w, '::before').animationName === 'bloom-warmth-halo';
    }""", timeout_ms=4000, desc="A 看到 B 放走寒雀留下的余温（羽毛 + 40px 命中区 + 进场 halo）")
    w_hint = wait_hint(page_m, f"{BETA_NAME} 放走了寒雀")
    sc_w = page_m.evaluate(SCENE_JS)
    w_rect = sc_w["warmth"]["rect"] if sc_w else None
    check(
        "来访者·余温（A 视角，B 先放走寒雀）：A 花房出现 .bloom-warmth--sparrow（aria=寒雀留下的羽毛、40×40 命中区 + 20px 图标 + 进场 bloom-warmth-halo、pointer-events auto）且每次进房轻提示一次「E2E-Beta 放走了寒雀」；A 端 0 彩蛋/1 根今日 is-bare 空枝（积雪隐藏）/0 氛围光点，4 张常驻画布保留（粒子画布可见、无 DOM 粒子；彩蛋/寒雀/特效画布在但无飞行或特效，调试 sparrow/bfly=null）；不弹全局 toast",
        t_am and w_alpha and w_hint and sc_w is not None
        and sc_w["warmth"]["count"] == 1 and sc_w["warmth"]["kind"] == "sparrow"
        and sc_w["warmth"]["aria"] == "寒雀留下的羽毛" and sc_w["warmth"]["pe"] == "auto"
        and sc_w["warmth"]["svgAnim"] == "bloom-warmth-sway"
        and w_rect is not None and w_rect["w"] >= 40 and w_rect["h"] >= 40
        and sc_w["eggs"]["total"] == 0 and sc_w["eggs"]["branch"] == 1 and sc_w["eggs"]["branchBare"] is True and sc_w["eggs"]["branchSnowOpacity"] == "0"
        and sc_w["eggs"]["sparrowCanvas"] == 1
        and sc_w["fx"]["sparrow"] is None and sc_w["fx"]["bfly"] is None
        and sc_w["fx"]["motion"] is True and sc_w["fx"]["active"] == 0
        and sc_w["canvasLayers"]["particles"] is not None
        and sc_w["canvasLayers"]["particles"]["display"] == "block"
        and sc_w["canvasLayers"]["eggs"] is not None and sc_w["canvasLayers"]["fx"] is not None
        and sc_w["particles"]["domCount"] == 0
        and sc_w["ambient"]["count"] == 0
        and toast_showing(page_m) is False,
        lambda: f"t={t_am} seen={w_alpha} hint={w_hint} warmth={sc_w and sc_w['warmth']} eggs={sc_w and sc_w['eggs']} "
                f"fx={sc_w and {k: sc_w['fx'][k] for k in ('motion', 'sparrow', 'bfly', 'active')}} hints={hints(page_m)}",
    )
    # 同一舞台重复刷新不重复轻提示
    reset_hints(page_m)
    refresh_bloom_settled(page_m)
    page_m.wait_for_timeout(450)
    w_dup = f"{BETA_NAME} 放走了寒雀" in hints(page_m)
    check(
        "来访者·余温提示去重：同一舞台刷新快照不会重复轻提示同一余温（按 kind|by|at 去重）",
        w_dup is False,
        lambda: f"hints={hints(page_m)}",
    )
    reset_hints(page_m)
    page_m.locator(".bloom-warmth--sparrow").click()
    w_pop = wait_js(page_m, "() => !!document.querySelector('.bloom-warmth.is-pop')", timeout_ms=1500, desc="余温轻点 is-pop")
    w_line = wait_hint(page_m, f"{BETA_NAME} 放走了寒雀，一根羽毛留在枝头。")
    check(
        "来访者·余温轻点：加 is-pop（bloom-warmth-pop 0.65s）并出带放走人名字的文案「E2E-Beta 放走了寒雀，一根羽毛留在枝头。」；不弹全局 toast",
        w_pop and w_line
        and f"{BETA_NAME} 放走了寒雀，一根羽毛留在枝头。" in hints(page_m)
        and toast_showing(page_m) is False,
        lambda: f"pop={w_pop} line={w_line} hints={hints(page_m)}",
    )

    # 重新置位寒雀（清余温）→ 双端同框：A 先点先得，B 经 Realtime 同框移除并出现余温与轻提示
    v_same = visitor_test_set(page_m, "sparrow")
    refresh_bloom_settled(page_m)
    refresh_bloom_settled(page_b)
    both_ready = wait_js(page_m, """() => {
      const fx = window.__bloomCanvasFx;
      const d = fx && typeof fx.debug === 'function' ? fx.debug() : null;
      return document.querySelectorAll('.bloom-egg--sparrow').length === 1
        && document.querySelectorAll('.bloom-warmth').length === 0 && document.querySelectorAll('.bloom-egg-prop--branch:not(.is-bare)').length === 1
        && !!(d && d.sparrow && d.sparrow.mode === 'idle');
    }""", timeout_ms=4000, desc="A 端重新置位寒雀：寒雀出现、余温清空、Canvas 待机就绪")
    b_ready = wait_js(page_b, """() => {
      const fx = window.__bloomCanvasFx;
      const d = fx && typeof fx.debug === 'function' ? fx.debug() : null;
      return document.querySelectorAll('.bloom-egg--sparrow').length === 1
        && document.querySelectorAll('.bloom-warmth').length === 0 && document.querySelectorAll('.bloom-egg-prop--branch:not(.is-bare)').length === 1
        && document.querySelectorAll('.bloom-sparrow-canvas').length === 1
        && !!(d && d.sparrow && d.sparrow.mode === 'idle');
    }""", timeout_ms=4000, desc="B 端同步重新置位寒雀：寒雀出现、余温清空、Canvas 静态帧就绪")
    check(
        "来访者·重新置位清余温：测试置位新访客（寒雀）后双端余温清空、寒雀同时在场（A 冬白天与 B 降级冬白天各 1 只，wait 到两端就绪）",
        v_same and v_same.get("ok") is True and both_ready and b_ready,
        lambda: f"v={v_same and v_same.get('visitor')} a={both_ready} b={b_ready}",
    )
    reset_hints(page_b)
    page_m.locator(".bloom-egg--sparrow").click()
    a_same_seen = wait_js(page_m, """() => {
      const fx = window.__bloomCanvasFx;
      const d = fx && typeof fx.debug === 'function' ? fx.debug() : null;
      return !!document.querySelector('.bloom-egg--sparrow.is-canvas-fly')
        && document.querySelectorAll('.bloom-sparrow-canvas').length === 1
        && !!window.__bloomSparrowFx
        && !!(d && d.sparrow && d.sparrow.mode === 'fly' && d.sparrow.fx === true);
    }""", timeout_ms=2500, desc="A 先点寒雀进入 Canvas 飞行（mode=fly + __bloomSparrowFx）")
    a_same_rel = wait_state_snap(
        page_m,
        lambda s: s["visitor"]["present"] is False and s["visitor"]["kind"] == "sparrow"
        and s["visitor"]["releasedBy"] == me_id and s["visitor"]["warmth"] is None,
        "A 先放走寒雀：服务端 releasedBy=E2E-Alpha/warmth=null",
    )
    # 等 A 端 1.85s 起飞收尾（DOM 移除/Canvas 清理）后再取 A 端快照，避免在飞行途中误判为「仍有彩蛋」
    a_same_gone = wait_js(page_m, """() => {
      const fx = window.__bloomCanvasFx;
      const d = fx && typeof fx.debug === 'function' ? fx.debug() : null;
      return document.querySelectorAll('.bloom-egg').length === 0
        && document.querySelectorAll('.bloom-egg-prop--branch.is-bare').length === 1
        && document.querySelectorAll('.bloom-sparrow-canvas').length === 1
        && !window.__bloomSparrowFx
        && !!(d && d.sparrow === null);
    }""", timeout_ms=4000, desc="A 端寒雀飞走后移除寒雀、留 1 根 is-bare 空枝、清空飞行钩子（常驻画布保留、调试 sparrow=null）")
    b_remote = wait_js(page_b, """(name) => {
      const w = document.querySelector('.bloom-warmth');
      const fx = window.__bloomCanvasFx;
      const d = fx && typeof fx.debug === 'function' ? fx.debug() : null;
      return document.querySelectorAll('.bloom-egg').length === 0
        && document.querySelectorAll('.bloom-egg-prop--branch.is-bare').length === 1
        && document.querySelectorAll('.bloom-sparrow-canvas').length === 1
        && !window.__bloomSparrowFx
        && !!(d && d.sparrow === null)
        && !!w && w.dataset.warmth === 'sparrow'
        && w.getAttribute('aria-label') === '寒雀留下的羽毛'
        && (window.__bloomHints || []).indexOf(name + ' 放走了寒雀') >= 0;
    }""", arg=ALPHA_NAME, timeout_ms=12000, desc="A 放走寒雀后 B 经 Realtime 移除寒雀、留 1 根 is-bare 空枝、清空飞行钩子（常驻画布保留）、出现余温并轻提示")
    sc_a_same = page_m.evaluate(SCENE_JS)
    sc_b_remote = page_b.evaluate(SCENE_JS)
    check(
        "来访者·同框远端放走（先点先得）：A 点击寒雀进入 is-canvas-fly + 常驻 Canvas + __bloomSparrowFx（调试 mode=fly），服务端 releasedBy=E2E-Alpha；B 经 Realtime 收到 present=false 且带 releasedBy → 同框移除寒雀、留 1 根今日 is-bare 空枝（雪隐藏）、清空飞行钩子并清帧（常驻 .bloom-sparrow-canvas 保留、调试 sparrow=null）、出现 .bloom-warmth--sparrow（aria=寒雀留下的羽毛）并轻提示「E2E-Alpha 放走了寒雀」；A 端（放走者）无余温且飞走后 0 彩蛋/1 根 is-bare 空枝（常驻画布保留、调试 sparrow=null）；无全局 toast",
        a_same_seen and a_same_rel is not None and a_same_gone and b_remote
        and sc_a_same is not None and sc_b_remote is not None
        and sc_a_same["eggs"]["total"] == 0 and sc_a_same["eggs"]["branch"] == 1 and sc_a_same["eggs"]["branchBare"] is True and sc_a_same["eggs"]["branchSnowOpacity"] == "0"
        and sc_a_same["eggs"]["sparrowCanvas"] == 1
        and sc_a_same["fx"]["sparrow"] is None
        and sc_a_same["warmth"]["count"] == 0
        and sc_b_remote["eggs"]["total"] == 0 and sc_b_remote["eggs"]["branch"] == 1 and sc_b_remote["eggs"]["branchBare"] is True and sc_b_remote["eggs"]["branchSnowOpacity"] == "0"
        and sc_b_remote["eggs"]["sparrowCanvas"] == 1
        and sc_b_remote["fx"]["sparrow"] is None
        and sc_b_remote["warmth"]["count"] == 1 and sc_b_remote["warmth"]["kind"] == "sparrow"
        and sc_b_remote["warmth"]["aria"] == "寒雀留下的羽毛"
        and toast_showing(page_m) is False and toast_showing(page_b) is False,
        lambda: f"seen={a_same_seen} rel={a_same_rel and a_same_rel.get('visitor')} remote={b_remote} "
                f"a={sc_a_same and {k: sc_a_same[k] for k in ('eggs', 'warmth')}} aFx={sc_a_same and sc_a_same['fx']['sparrow']} "
                f"b={sc_b_remote and {k: sc_b_remote[k] for k in ('eggs', 'warmth')}} bFx={sc_b_remote and sc_b_remote['fx']['sparrow']} "
                f"hintsB={hints(page_b)}",
    )
    reset_hints(page_b)
    page_b.locator(".bloom-warmth--sparrow").click()
    b_w_line = wait_hint(page_b, f"{ALPHA_NAME} 放走了寒雀，一根羽毛留在枝头。")
    check(
        "来访者·远端余温轻点（B 降级）：轻点同框出现的余温出带放走人名字的文案「E2E-Alpha 放走了寒雀，一根羽毛留在枝头。」、不弹全局 toast",
        b_w_line and f"{ALPHA_NAME} 放走了寒雀，一根羽毛留在枝头。" in hints(page_b)
        and toast_showing(page_b) is False,
        lambda: f"line={b_w_line} hints={hints(page_b)}",
    )
    close_stage(page_m)
    page_m.evaluate("() => { if (window.__clearFixedNow) window.__clearFixedNow(); try { localStorage.removeItem('bloom_test_day'); } catch (_e) {} }")
    close_stage(page_b)
    clear_ok = clear_scene_time(page_b)
    check(
        "降级场景恢复真实时钟：日期替身清除后 Date.now() 回到真实时间（供后续真实时间戳照料断言）",
        clear_ok is True and page_b.evaluate("() => Math.abs(Date.now() - window.__bloomRealDate.now()) < 5000") is True,
        f"clear={clear_ok}",
    )

    now_ms3 = int(time.time() * 1000)
    patch_state(care_events=[
        {"actor": BETA_ID, "kind": "fertilizer", "at": now_ms3 - 3 * 3600 * 1000},
        {"actor": me_id, "kind": "water", "at": now_ms3 - 5000},
    ])
    refresh_bloom_settled(page_b)
    open_stage(page_b)
    wait_stage_js(page_b, "(s) => s.motion === false", desc="15.4c B 降级花房打开")
    b_entry_text = wait_js(page_b, """(t) => {
      const x = document.querySelector('.bloom-care .bloom-care__text');
      return !!x && t.includes(x.textContent);
    }""", arg=["枝头的雪好像被谁踩过", "枝桠好像还轻轻弹着", "枝上好像还留着一点暖"], timeout_ms=5000, desc="降级访客痕迹静态首条到位")
    sc_b_entry = page_b.evaluate(SCENE_JS)
    check(
        "降级通道照料静态首条（B 降级，真实库）：进入花房有 2 条照料事件 + B 端持有寒雀余温时静态展示访客痕迹文案（3 句之一，余温固定第一）——ticker 无过渡（0s）、行高 16px、不显示署名、无圆点、浮条内边距 7px 12px（轮播节奏/重进清空/时间桶文案已下沉组件测试）",
        b_entry_text and sc_b_entry is not None
        and sc_b_entry["motion"] is False
        and sc_b_entry["care"]["text"] in ("枝头的雪好像被谁踩过", "枝桠好像还轻轻弹着", "枝上好像还留着一点暖")
        and sc_b_entry["care"]["height"] == "16px"
        and not sc_b_entry["care"]["switching"]
        and all(x.strip() == "0s" for x in sc_b_entry["care"]["transDur"].split(","))
        and sc_b_entry["sig"]["show"] is False
        and sc_b_entry["care"]["dots"] == 0 and sc_b_entry["sig"]["dots"] == 0
        and sc_b_entry["colorDots"] == 0 and sc_b_entry["sig"]["padding"] == "7px 12px",
        lambda: f"care={sc_b_entry and sc_b_entry['care']} sig={sc_b_entry and sc_b_entry['sig']}",
    )

    rpc_before = rpc_count(page_b, "bloom_feed")
    page_b.locator('.bloom-stage__resbtn[data-res="water"]').click()
    bw_ok = wait_rpc(page_b, "bloom_feed", rpc_before)
    bw_sig_ok = wait_js(page_b, """(a) => {
      const s = document.querySelector('.bloom-sig');
      const x = document.querySelector('.bloom-care .bloom-care__text');
      return !!s && s.classList.contains('is-show')
        && (document.querySelector('[data-role="sigText"]') || {}).textContent === a.sig
        && !!x && a.cares.includes(x.textContent)
        && s.querySelectorAll('.bloom-sig__dot').length === 0
        && document.querySelectorAll('.bloom-care__dot, .bloom-sig__dot, [data-role="sigDot"]').length === 0;
    }""", arg={"sig": f"{BETA_NAME} 给花喂了 1 滴水", "cares": ["枝头的雪好像被谁踩过", "枝桠好像还轻轻弹着", "枝上好像还留着一点暖"]}, timeout_ms=6000, desc="B 降级喂水只出署名、照料行保持访客痕迹首条")
    sc_b_water = page_b.evaluate(SCENE_JS)
    rpc_before = rpc_count(page_b, "bloom_feed")
    page_b.locator('.bloom-stage__resbtn[data-res="fertilizer"]').click()
    bf_ok = wait_rpc(page_b, "bloom_feed", rpc_before)
    bf_sig_ok = wait_js(page_b, """(a) => {
      const s = document.querySelector('.bloom-sig');
      const x = document.querySelector('.bloom-care .bloom-care__text');
      return !!s && s.classList.contains('is-show')
        && (document.querySelector('[data-role="sigText"]') || {}).textContent === a.sig
        && !!x && a.cares.includes(x.textContent)
        && s.querySelectorAll('.bloom-sig__dot').length === 0
        && document.querySelectorAll('.bloom-care__dot, .bloom-sig__dot, [data-role="sigDot"]').length === 0;
    }""", arg={"sig": f"{BETA_NAME} 给花施了 1 份花肥", "cares": ["枝头的雪好像被谁踩过", "枝桠好像还轻轻弹着", "枝上好像还留着一点暖"]}, timeout_ms=6000, desc="B 降级施肥只出署名、照料行保持访客痕迹首条")
    sc_b_fert = page_b.evaluate(SCENE_JS)
    snap_b_after = bloom_snapshot(page_b)
    check(
        "降级通道真实喂水/施肥（B）：RPC 成功、快照 careEvents 追加本人两条（water + fertilizer）；不触发/不更新照料行（仍静态停在进入快照的寒雀访客痕迹文案，3 句之一），只依次显示署名浮条「E2E-Beta 给花喂了 1 滴水」「E2E-Beta 给花施了 1 份花肥」（无圆点、内边距 7px 12px）；署名静态 opacity 1、animation none；ticker 无过渡（0s）",
        bw_ok and bf_ok and bw_sig_ok and bf_sig_ok
        and sc_b_water["sig"]["show"] is True and sc_b_water["sig"]["text"] == f"{BETA_NAME} 给花喂了 1 滴水"
        and sc_b_water["sig"]["opacity"] == "1" and sc_b_water["sig"]["anim"] == "none"
        and sc_b_water["sig"]["padding"] == "7px 12px"
        and sc_b_water["sig"]["dots"] == 0 and sc_b_water["colorDots"] == 0
        and sc_b_water["care"]["text"] in ("枝头的雪好像被谁踩过", "枝桠好像还轻轻弹着", "枝上好像还留着一点暖")
        and sc_b_fert["sig"]["show"] is True and sc_b_fert["sig"]["text"] == f"{BETA_NAME} 给花施了 1 份花肥"
        and sc_b_fert["sig"]["opacity"] == "1" and sc_b_fert["sig"]["anim"] == "none"
        and sc_b_fert["sig"]["padding"] == "7px 12px"
        and sc_b_fert["sig"]["dots"] == 0 and sc_b_fert["colorDots"] == 0
        and sc_b_fert["care"]["text"] in ("枝头的雪好像被谁踩过", "枝桠好像还轻轻弹着", "枝上好像还留着一点暖")
        and all(x.strip() == "0s" for x in sc_b_water["care"]["transDur"].split(","))
        and all(x.strip() == "0s" for x in sc_b_fert["care"]["transDur"].split(","))
        and len(snap_b_after["state"]["careEvents"]) == 4
        and snap_b_after["state"]["careEvents"][-2]["actor"] == BETA_ID
        and snap_b_after["state"]["careEvents"][-2]["kind"] == "water"
        and snap_b_after["state"]["careEvents"][-1]["actor"] == BETA_ID
        and snap_b_after["state"]["careEvents"][-1]["kind"] == "fertilizer",
        lambda: f"bw={bw_ok}/{bw_sig_ok} bf={bf_ok}/{bf_sig_ok} water={sc_b_water and (sc_b_water['sig'], sc_b_water['care'])} "
                f"fert={sc_b_fert and (sc_b_fert['sig'], sc_b_fert['care'])} events={snap_b_after and snap_b_after.get('state', {}).get('careEvents')}",
    )

    now_ms4 = int(time.time() * 1000)
    patch_state(nutrients=30, fed=True, care_events=[{"actor": me_id, "kind": "water", "at": now_ms4 - 5000}])
    refresh_bloom(page_b)
    wait_stage_js(page_b, "(s) => s.phase === 'planted' && s.g === '1.000' && s.archiveActionVisible === true", desc="B 降级满 30 主按钮就绪")
    rpc_before = rpc_count(page_b, "bloom_archive")
    page_b.locator('[data-role="archiveAction"]').click()
    arch_ok = wait_rpc(page_b, "bloom_archive", rpc_before)
    wait_stage_js(page_b, "(s) => s.phase === 'seedbag' && s.seedbagVisible === true", desc="B 入谱进入种子袋")
    sc_b_arch = page_b.evaluate(SCENE_JS)
    arch_snap = wait_state_snap(page_b, lambda s: s["state"]["phase"] == "seedbag" and s["state"]["careEvents"] == [], "入谱后快照 careEvents 清空")
    row_after_arch = get_state_row()
    check(
        "入谱清空照料（B 降级）：满 30 点「收进花谱」→ phase=seedbag、快照与库 care_events=[]；舞台照料行清空（无 ticker、高度 16px）且署名不显示、无圆点",
        arch_ok and arch_snap is not False and row_after_arch["care_events"] == []
        and sc_b_arch["care"]["text"] == "" and sc_b_arch["care"]["height"] == "16px"
        and sc_b_arch["care"]["childCount"] == 0 and sc_b_arch["colorDots"] == 0
        and sc_b_arch["sig"]["show"] is False,
        lambda: f"arch={arch_ok} snap={arch_snap and arch_snap.get('state')} row={row_after_arch and row_after_arch.get('care_events')} "
                f"care={sc_b_arch and sc_b_arch['care']} sig={sc_b_arch and sc_b_arch['sig']}",
    )
    close_stage(page_b)

    # ---------- 15.5 花礼（送花 / 收花 / 顶栏双形态 / 归心弧线 / 双端 Realtime） ----------
    rpc_page(page_m, "bloomTestReset")
    visitor_test_set(page_m, None)
    page_m.evaluate("() => { try { localStorage.removeItem('youai_bloom_hints_v1'); } catch (_e) {} }")
    page_b.evaluate("() => { try { localStorage.removeItem('youai_bloom_hints_v1'); } catch (_e) {} }")
    seed_book_rows(["rose", "tulip"], True)
    seed_book_rows(["peony"], False)
    set_planted("rose", 10, 0, False, water=10, fertilizer=10)
    refresh_bloom(page_m)
    refresh_bloom(page_b)
    page_m.wait_for_timeout(120)
    snap_g0_m = bloom_snapshot(page_m)
    snap_g0_b = bloom_snapshot(page_b)
    gift_rows0 = rest("GET", "bloom_gifts?select=id")
    state_row0 = get_state_row()
    check(
        "花礼前置：测试重置清空 care_events 与 bloom_gifts（库表空、快照 gift 空结构）；花谱预置 rose/tulip 已盛开 + peony 待盛开；双方快照同步",
        state_row0["care_events"] == []
        and (gift_rows0 == [] or gift_rows0 is None)
        and snap_g0_m["state"]["careEvents"] == []
        and snap_g0_m["gift"] == {"incoming": None, "outgoingUnopened": False, "sentToday": False, "received": []}
        and snap_g0_b["gift"] == {"incoming": None, "outgoingUnopened": False, "sentToday": False, "received": []}
        and {r["species"]: r["status"] for r in snap_g0_m["book"]} == {"rose": "bloomed", "tulip": "bloomed", "peony": "waiting"},
        lambda: f"row={state_row0 and state_row0.get('care_events')} gifts={gift_rows0} gm={snap_g0_m and snap_g0_m.get('gift')} "
                f"gb={snap_g0_b and snap_g0_b.get('gift')} book={snap_g0_m and snap_g0_m.get('book')}",
    )

    today_key, yesterday_key, day2_key = shanghai_day_keys()
    today_dot = local_today(page_b)
    yday_rows = rest("POST", "bloom_gifts", {
        "sender_id": me_id, "recipient_id": BETA_ID, "species": "tulip", "day_key": yesterday_key,
    }, prefer="return=representation")
    gift_yday = yday_rows[0] if yday_rows else None
    refresh_bloom(page_m)
    refresh_bloom(page_b)
    snap_m1 = bloom_snapshot(page_m)
    snap_b1 = bloom_snapshot(page_b)
    bell_b1 = page_b.evaluate(BELL_JS)
    check(
        "花礼状态（跨日未拆）：预置昨日 A→B 郁金香未拆 → A 快照 sentToday=false/outgoingUnopened=true；B 快照 incoming=郁金香(sender=A)、received=[]；B 顶栏心意图标切小花信封（data-kind=flower、aria=收到E2E-Alpha送的一朵郁金香、桃心隐藏/五瓣小花显示）",
        gift_yday is not None and gift_yday["accepted_at"] is None
        and snap_m1["gift"]["sentToday"] is False and snap_m1["gift"]["outgoingUnopened"] is True
        and snap_m1["gift"]["incoming"] is None
        and snap_b1["gift"]["incoming"] and snap_b1["gift"]["incoming"]["id"] == gift_yday["id"]
        and snap_b1["gift"]["incoming"]["species"] == "tulip"
        and snap_b1["gift"]["incoming"]["senderId"] == me_id
        and snap_b1["gift"]["received"] == []
        and bell_b1["hidden"] is False and bell_b1["kind"] == "flower"
        and bell_b1["aria"] == f"收到{ALPHA_NAME}送的一朵郁金香"
        and bell_b1["title"] == f"收到{ALPHA_NAME}送的郁金香"
        and bell_b1["glow"] is True
        and bell_b1["hasHeartShape"] and bell_b1["hasFlowerShape"]
        and bell_b1["heartDisplay"] == "none" and bell_b1["flowerDisplay"] != "none",
        lambda: f"gift={gift_yday} gm={snap_m1 and snap_m1.get('gift')} gb={snap_b1 and snap_b1.get('gift')} bell={bell_b1}",
    )

    topics_b = channel_topics(page_b)
    check(
        "花礼 Realtime 独立频道：B 端已订阅 realtime:bloom-gift-changes 与 realtime:bloom-changes（独立频道、快照含 gift 后才建立）",
        topics_b is not None and "realtime:bloom-gift-changes" in topics_b and "realtime:bloom-changes" in topics_b,
        str(topics_b),
    )

    reset_hints(page_b)
    page_b.locator("#noteBell").click()
    wait_js(page_b, """() => {
      const g = document.querySelector('.bloom-gift');
      return !!g && !g.hidden && g.classList.contains('bloom-gift--show');
    }""", timeout_ms=3000, desc="B 点击心意图标打开收花卡")
    rv1 = page_b.evaluate(GIFT_REVEAL_JS)
    check(
        "收花卡（B 降级）：点击心意图标直接开收花卡；蝴蝶结 +「E2E-Alpha 送你一朵」+ 大号盛开图 + 郁金香 + 花语「温柔且热烈」+ 日期「YYYY.MM.DD · 来自 E2E-Alpha 的心意」+ 按钮「收 下」「也送 ta 一朵」；dialog、不溢出；无 bloom-motion、过渡 none、卡片无位移",
        rv1 is not None and rv1["show"] is True and rv1["hidden"] is False and rv1["motion"] is False
        and rv1["aria"] == "收到一朵花" and rv1["bowExists"] is True and rv1["artSvgCount"] == 1
        and rv1["eyebrowName"] == ALPHA_NAME and rv1["eyebrow"].strip() == f"{ALPHA_NAME} 送你一朵"
        and rv1["name"] == "郁金香" and rv1["lang"] == "花语 · 温柔且热烈"
        and rv1["date"] == f"{today_dot} · 来自 {ALPHA_NAME} 的心意"
        and rv1["acceptText"] == "收 下" and rv1["againText"] == "也送 ta 一朵"
        and rv1["transitionDur"] == "0s" and rv1["cardTransform"] == "none" and rv1["within"] is True,
        str(rv1),
    )

    hf_b_before = page_b.evaluate("() => (window.__bloomHeartFlight && window.__bloomHeartFlight.reducedSkips) || 0")
    rpc_before = rpc_count(page_b, "bloom_accept_gift")
    page_b.locator('[data-act="gift-again"]').click()
    try:
        hh = page_b.wait_for_function("""() => {
          const h = document.getElementById('anniHeart');
          if (!h || !h.classList.contains('topbar__heart--receive') || !h.classList.contains('heart-flat')) return null;
          const cs = getComputedStyle(h);
          const d = window.__bloomHeartFlight || null;
          return {
            cls: [...h.classList], receive: true, flat: true,
            anim: cs.animationName, dur: cs.animationDuration,
            flyers: document.querySelectorAll('.bloom-flyer, .bloom-fly-petal, .bloom-heart-petal').length,
            canvases: document.querySelectorAll('.bloom-heart-canvas').length,
            debug: d ? {
              layer: !!d.layer, active: !!d.active, flights: d.flights || 0, sparks: d.sparks || 0,
              kinds: (d.kinds || []).slice(), lastKind: d.lastKind || '', lastBurst: d.lastBurst || 0,
              arrived: d.arrived || 0, reducedSkips: d.reducedSkips || 0,
            } : null,
          };
        }""", timeout=6000, polling=25)
        heart_flat1 = hh.json_value()
        hh.dispose()
    except PlaywrightTimeoutError:
        heart_flat1 = None
        print("    [等待超时] 也送 ta 一朵：降级收花桃心 heart-flat", flush=True)
    wait_rpc(page_b, "bloom_accept_gift", rpc_before)
    wait_js(page_b, """() => {
      const s = document.querySelector('.bloom-sheet');
      return !!s && !s.hidden && s.classList.contains('bloom-sheet--show');
    }""", timeout_ms=3000, desc="也送 ta 一朵：收下后打开送花面板")
    sh_b1 = page_b.evaluate(GIFT_SHEET_JS)
    g_row_yday = rest("GET", f"bloom_gifts?select=id,accepted_at&id=eq.{gift_yday['id']}")
    snap_b2 = bloom_snapshot(page_b)
    check(
        "收花卡「也送 ta 一朵」= 先收下（bloom_accept_gift 写 accepted_at）再打开送花面板并预填该花（郁金香）：标题送 ta 一朵 / 花语 / 额度「今天还可送 1 朵」/ 无拦截提示 / 送出可用；降级不创建 Canvas 覆盖层（.bloom-heart-canvas=0）也不飞心（无 DOM 飞心），桃心以 heart-flat 静态接收（animation none），调试快照 reducedSkips+1 / lastKind=flower / layer=false / arrived=0",
        heart_flat1 is not None and heart_flat1["flat"] and heart_flat1["receive"]
        and heart_flat1["anim"] == "none" and heart_flat1["flyers"] == 0
        and heart_flat1["canvases"] == 0
        and heart_flat1["debug"] is not None
        and heart_flat1["debug"]["layer"] is False and heart_flat1["debug"]["active"] is False
        and heart_flat1["debug"]["flights"] == 0 and heart_flat1["debug"]["sparks"] == 0
        and heart_flat1["debug"]["kinds"] == [] and heart_flat1["debug"]["lastKind"] == "flower"
        and heart_flat1["debug"]["lastBurst"] == 0 and heart_flat1["debug"]["arrived"] == 0
        and heart_flat1["debug"]["reducedSkips"] == hf_b_before + 1
        and g_row_yday and g_row_yday[0]["accepted_at"] is not None
        and snap_b2["gift"]["incoming"] is None
        and any(r["species"] == "tulip" and r["senderId"] == me_id for r in snap_b2["gift"]["received"])
        and sh_b1 is not None and sh_b1["show"] and sh_b1["hidden"] is False and sh_b1["motion"] is False
        and sh_b1["title"] == "送 ta 一朵" and sh_b1["name"] == "郁金香" and sh_b1["lang"] == "花语 · 温柔且热烈"
        and sh_b1["quota"] == "今天还可送 1 朵" and sh_b1["noticeHidden"] is True
        and sh_b1["sendDisabled"] is False and sh_b1["cancelText"] == "再想想" and sh_b1["sendText"] == "送出去"
        and sh_b1["transitionDur"] == "0s" and sh_b1["cardTransform"] == "none" and sh_b1["within"] is True
        and toast_showing(page_b) is False and hints(page_b) == [],
        lambda: f"heart={heart_flat1} row={g_row_yday} gb={snap_b2 and snap_b2.get('gift')} sheet={sh_b1} hints={hints(page_b)}",
    )
    page_b.locator('[data-act="sheet-cancel"]').click()
    wait_js(page_b, "() => { const s = document.querySelector('.bloom-sheet'); return !!s && s.hidden; }", timeout_ms=2000, desc="B 送花面板取消关闭")
    bell_b2 = page_b.evaluate(BELL_JS)
    check(
        "收下后顶栏心意图标隐藏并回到 note 形态（无未拆花礼/无未读心里话）",
        bell_b2["hidden"] is True and bell_b2["kind"] == "note",
        str(bell_b2),
    )

    open_stage(page_b)
    open_book(page_b)
    book_b1 = book_snap(page_b)
    cards_b1 = {c["species"]: c for c in book_b1["cards"]}
    chip_tulip = page_b.evaluate("""() => {
      const c = document.querySelector('.bloom-book__card[data-species="tulip"]');
      const chip = c ? c.querySelector('.bloom-book__gifted') : null;
      return chip ? { text: chip.textContent, parent: chip.parentElement ? chip.parentElement.className : '' } : null;
    }""")
    rose_chip_b = page_b.evaluate("() => !!document.querySelector('.bloom-book__card[data-species=\"rose\"] .bloom-book__gifted')")
    check(
        "收下后花谱卡「X 送的」小标（B 降级）：郁金香卡在花名旁显示 .bloom-book__gifted「E2E-Alpha 送的」，玫瑰卡无此小标",
        book_b1["open"] is True and cards_b1.get("tulip", {}).get("bloomed") is True
        and chip_tulip is not None and chip_tulip["text"] == f"{ALPHA_NAME} 送的"
        and "bloom-book__name" in chip_tulip["parent"] and rose_chip_b is False,
        lambda: f"chip={chip_tulip} roseChip={rose_chip_b} cards={list(cards_b1.keys())}",
    )
    close_book(page_b)
    close_stage(page_b)

    # A：赏花「送一朵花」→ 面板文案 / Escape / 送出 / 飞心
    open_stage(page_m)
    open_book(page_m)
    open_showcase(page_m, "rose")
    v_m1 = view_snap(page_m)
    send_btn_m = page_m.evaluate("""() => {
      const a = document.querySelector('[data-role="viewActions"]');
      const b = document.querySelector('[data-act="open-send"]');
      return a ? {
        hidden: a.hidden, hasBtn: !!b, text: b ? b.innerText.trim() : '',
        rect: b ? (() => { const r = b.getBoundingClientRect(); return { w: r.width, h: r.height, l: r.left, r: r.right }; })() : null,
      } : null;
    }""")
    page_m.locator('[data-act="open-send"]').click()
    wait_js(page_m, """() => {
      const s = document.querySelector('.bloom-sheet');
      return !!s && !s.hidden && s.classList.contains('bloom-sheet--show');
    }""", timeout_ms=3000, desc="A 送花面板打开")
    sheet_settle = wait_js(page_m, """() => {
      const s = document.querySelector('.bloom-sheet');
      const c = s && s.querySelector('.bloom-sheet__card');
      if (!s || s.hidden || !s.classList.contains('bloom-sheet--show') || !c) return false;
      const tf = getComputedStyle(c).transform;
      return tf === 'none' || tf === 'matrix(1, 0, 0, 1, 0, 0)';
    }""", timeout_ms=2000, desc="A 送花面板卡片入场过渡到位")
    sh_m1 = page_m.evaluate(GIFT_SHEET_JS)
    page_m.keyboard.press("Escape")
    esc_ok = wait_js(page_m, """() => {
      const s = document.querySelector('.bloom-sheet');
      const stage = document.querySelector('.bloom-stage');
      const view = document.querySelector('.bloom-view');
      const book = document.querySelector('.bloom-book');
      return !!s && s.hidden && !!stage && !!view && !view.hidden && !!book
        && !book.hidden && book.classList.contains('bloom-book--show');
    }""", timeout_ms=2000, desc="Escape 只关送花面板")
    check(
        "送花面板（A 动效）：赏花弹层「送一朵花」打开面板——标题/花图/花名/花语/额度「今天还可送 1 朵」/无拦截提示/「再想想」「送出去」可用/带 bloom-motion 白名单过渡（面板 0.2s、卡片 0.28s）；Escape 只关面板，花房/花谱/赏花仍开着",
        v_m1.get("shown") is True and send_btn_m is not None and send_btn_m["hidden"] is False
        and send_btn_m["hasBtn"] is True and send_btn_m["text"] == "送一朵花"
        and send_btn_m["rect"] is not None and send_btn_m["rect"]["w"] > 0
        and sh_m1 is not None and sh_m1["show"] and sh_m1["hidden"] is False and sh_m1["motion"] is True
        and sh_m1["title"] == "送 ta 一朵" and sh_m1["name"] == "玫瑰" and sh_m1["lang"] == "花语 · 偏爱 · 爱"
        and sh_m1["quota"] == "今天还可送 1 朵" and sh_m1["noticeHidden"] is True
        and sh_m1["sendDisabled"] is False and sh_m1["cancelText"] == "再想想" and sh_m1["sendText"] == "送出去"
        and sh_m1["artSvgCount"] == 1 and sh_m1["within"] is True
        and sh_m1["transitionDur"] == "0.2s" and sh_m1["cardTransitionDur"] == "0.28s"
        and esc_ok,
        lambda: f"view={v_m1 and v_m1.get('shown')} btn={send_btn_m} sheet={sh_m1} settle={sheet_settle} esc={esc_ok}",
    )

    page_m.locator('[data-act="open-send"]').click()
    wait_js(page_m, """() => {
      const s = document.querySelector('.bloom-sheet');
      return !!s && !s.hidden && s.classList.contains('bloom-sheet--show');
    }""", timeout_ms=3000, desc="A 重新打开送花面板")
    reset_hints(page_m)
    hf_arrived0 = page_m.evaluate("() => (window.__bloomHeartFlight && window.__bloomHeartFlight.arrived) || 0")
    rpc_before = rpc_count(page_m, "bloom_send_gift")
    page_m.locator('[data-role="sheetSend"]').click()
    send_ok = wait_rpc(page_m, "bloom_send_gift", rpc_before, timeout_ms=8000)
    flyer_ready = wait_js(page_m, """() => {
      const h = window.__bloomHeartFlight || null;
      const cv = document.querySelector('.bloom-heart-canvas');
      if (!cv || !h || !h.layer || h.active !== true) return false;
      if (!Array.isArray(h.kinds) || h.kinds.indexOf('flower') < 0 || h.flights < 1 || h.lastKind !== 'flower') return false;
      try {
        const px = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
        let a = 0;
        for (let i = 3; i < px.length; i += 4) if (px[i] > 8) a += 1;
        return a > 20;
      } catch (_e) { return false; }
    }""", timeout_ms=3000, desc="送花归心弧线起飞（Canvas 覆盖层 + flower 飞行中且已绘制）", polling=20)
    flyer_m = page_m.evaluate(FLYER_JS)
    try:
        ah = page_m.wait_for_function("""(prev) => {
          const h = document.getElementById('anniHeart');
          const d = window.__bloomHeartFlight || null;
          if (!h || !h.classList.contains('topbar__heart--receive') || !h.classList.contains('heart-motion')) return null;
          if (!d || !(d.arrived > prev)) return null;
          const canvas = document.querySelector('.bloom-heart-canvas');
          if (!canvas) return null;
          let painted = 0;
          try {
            const px = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
            for (let i = 3; i < px.length; i += 4) if (px[i] > 8) painted += 1;
          } catch (_e) { painted = 0; }
          if (painted <= 5) return null;
          const cs = getComputedStyle(h);
          return {
            heart: { cls: [...h.classList], receive: true, motion: true, anim: cs.animationName, dur: cs.animationDuration },
            debug: {
              layer: !!d.layer, active: !!d.active, flights: d.flights || 0, sparks: d.sparks || 0,
              kinds: (d.kinds || []).slice(), lastKind: d.lastKind || '', lastBurst: d.lastBurst || 0,
              arrived: d.arrived || 0, reducedSkips: d.reducedSkips || 0,
              lastStart: d.lastStart || null, lastEnd: d.lastEnd || null, lastArc: d.lastArc || null,
            },
            sparksPainted: painted,
            canvasCount: document.querySelectorAll('.bloom-heart-canvas').length,
            flyers: document.querySelectorAll('.bloom-flyer, .bloom-fly-petal, .bloom-heart-petal').length,
            stageCount: document.querySelectorAll('.bloom-stage').length,
            stageOpen: document.querySelectorAll('.bloom-stage--show').length,
            sheetHidden: (() => { const s = document.querySelector('.bloom-sheet'); return !s || s.hidden; })(),
          };
        }""", arg=hf_arrived0, timeout=4500, polling=20)
        arrival_m = ah.json_value()
        ah.dispose()
    except PlaywrightTimeoutError:
        arrival_m = None
        print("    [等待超时] 送花到达桃心（5 瓣 Canvas 散开 + heart-motion）", flush=True)
    hf_drained_ok = wait_js(page_m, """() => {
      const d = window.__bloomHeartFlight || null;
      return !!d && d.active === false && d.flights === 0 && d.sparks === 0;
    }""", timeout_ms=2500, desc="送花散瓣 0.76s 结束后 Canvas 停表清空")
    hf_cv_end = canvas_sig(page_m, ".bloom-heart-canvas")
    today_rows = rest("GET", f"bloom_gifts?select=id,sender_id,recipient_id,species,day_key,accepted_at&sender_id=eq.{me_id}&day_key=eq.{today_key}")
    gift_today = today_rows[0] if today_rows else None
    snap_m2 = bloom_snapshot(page_m)
    rose_after = next((r for r in snap_m2["book"] if r["species"] == "rose"), None)
    flyer_debug = (flyer_m or {}).get("debug") or {}
    flyer_canvas = (flyer_m or {}).get("canvas") or {}
    flyer_arc = flyer_debug.get("lastArc") or {}
    flyer_p0 = flyer_arc.get("p0") or {}
    flyer_c1 = flyer_arc.get("c1") or {}
    flyer_p3 = flyer_arc.get("p3") or {}
    flyer_cross = None
    if flyer_p0 and flyer_c1 and flyer_p3:
        fx_ = flyer_c1.get("x", 0) - flyer_p0.get("x", 0)
        fy_ = flyer_c1.get("y", 0) - flyer_p0.get("y", 0)
        ex_ = flyer_p3.get("x", 0) - flyer_p0.get("x", 0)
        ey_ = flyer_p3.get("y", 0) - flyer_p0.get("y", 0)
        flyer_cross = fx_ * ey_ - fy_ * ex_
    check(
        "送花成功（A 动效）：今日落库 1 条 A→B 玫瑰未拆（day_key=Asia/Shanghai 今天）；花谱玫瑰不消耗；A 快照 sentToday=true/outgoingUnopened=true；自动关闭花房回首页/面板关闭/无 toast 无轻提示；归心弧线走 body 级 Canvas 覆盖层 .bloom-heart-canvas（fixed 全视口 inset 0 / z13305 / pointer-events none / aria-hidden，1 张，像素=视口×DPR，飞行中已绘制 painted>20）：0.95s 三次贝塞尔弧线（debug layer/active/flights≥1/kinds 含 flower/lastKind=flower；lastArc 不共线 p0=lastStart、p3=lastEnd、控制点偏移）+ 2 片 Canvas 尾迹，无任何 DOM 飞心/尾迹/散瓣；到达桃心 topbar__heart--receive + heart-motion（heart-receive 0.6s）+ 调试 arrived+1 / lastBurst=5 / sparks=5，Canvas 5 瓣散开（sparksPainted>5），散瓣 0.76s 结束后停表清屏（active=false、像素 a=0）；舞台/面板关闭",
        send_ok and gift_today is not None and gift_today["species"] == "rose"
        and gift_today["recipient_id"] == BETA_ID and gift_today["accepted_at"] is None
        and gift_today["day_key"] == today_key
        and snap_m2["gift"]["sentToday"] is True and snap_m2["gift"]["outgoingUnopened"] is True
        and rose_after is not None and rose_after["status"] == "bloomed" and rose_after["bloomCount"] == 1
        and flyer_ready and flyer_m is not None and arrival_m is not None
        and flyer_debug.get("layer") is True and flyer_debug.get("active") is True
        and flyer_debug.get("flights", 0) >= 1
        and "flower" in (flyer_debug.get("kinds") or [])
        and flyer_debug.get("lastKind") == "flower"
        and flyer_debug.get("lastStart") is not None and flyer_debug.get("lastEnd") is not None
        and flyer_debug.get("lastStart") != flyer_debug.get("lastEnd")
        and flyer_arc != {} and flyer_p0 == flyer_debug.get("lastStart")
        and flyer_p3 == flyer_debug.get("lastEnd")
        and flyer_c1 != flyer_p0
        and flyer_cross is not None and abs(flyer_cross) > 1
        and flyer_canvas.get("parentIsBody") is True
        and "bloom-heart-canvas" in (flyer_canvas.get("cls") or [])
        and flyer_canvas.get("pos") == "fixed" and flyer_canvas.get("z") == "13305"
        and flyer_canvas.get("pe") == "none" and flyer_canvas.get("display") == "block"
        and flyer_canvas.get("inset") == "0px/0px/0px/0px"
        and flyer_canvas.get("aria") == "true"
        and abs(flyer_canvas.get("cssW", 0) - flyer_canvas.get("vw", 0)) <= 1
        and abs(flyer_canvas.get("cssH", 0) - flyer_canvas.get("vh", 0)) <= 1
        and abs(flyer_canvas.get("w", 0) - round(flyer_canvas.get("vw", 0) * flyer_canvas.get("dpr", 1))) <= 1
        and abs(flyer_canvas.get("h", 0) - round(flyer_canvas.get("vh", 0) * flyer_canvas.get("dpr", 1))) <= 1
        and flyer_m.get("painted", 0) > 20
        and flyer_m.get("flyers") == 0 and flyer_m.get("petals") == 0 and flyer_m.get("heartPetals") == 0
        and flyer_m.get("heartCanvasCount") == 1
        and arrival_m["heart"]["cls"] and "topbar__heart--receive" in arrival_m["heart"]["cls"]
        and "heart-motion" in arrival_m["heart"]["cls"]
        and arrival_m["heart"]["anim"] == "heart-receive" and arrival_m["heart"]["dur"] == "0.6s"
        and arrival_m["debug"]["arrived"] == hf_arrived0 + 1
        and arrival_m["debug"]["lastBurst"] == 5 and arrival_m["debug"]["sparks"] == 5
        and arrival_m["debug"]["lastKind"] == "flower"
        and arrival_m["debug"]["flights"] == 0 and arrival_m["debug"]["active"] is True
        and arrival_m["sparksPainted"] > 5
        and arrival_m["canvasCount"] == 1 and arrival_m["flyers"] == 0
        and arrival_m["stageCount"] == 0 and arrival_m["stageOpen"] == 0 and arrival_m["sheetHidden"] is True
        and hf_drained_ok and hf_cv_end is not None and hf_cv_end["a"] == 0
        and toast_showing(page_m) is False and hints(page_m) == [],
        lambda: f"send={send_ok} today={today_rows} gift={snap_m2 and snap_m2.get('gift')} rose={rose_after} "
                f"flyer={flyer_m} cross={flyer_cross} arrival={arrival_m} drained={hf_drained_ok} end={hf_cv_end} "
                f"hints={hints(page_m)} toast={toast_showing(page_m)}",
    )

    open_stage(page_m)
    open_book(page_m)
    open_showcase(page_m, "rose")
    page_m.locator('[data-act="open-send"]').click()
    wait_js(page_m, """() => {
      const s = document.querySelector('.bloom-sheet');
      return !!s && !s.hidden && s.classList.contains('bloom-sheet--show');
    }""", timeout_ms=3000, desc="A 再开送花面板（今日已送拦截）")
    sh_m2 = page_m.evaluate(GIFT_SHEET_JS)
    check(
        "送花拦截（今日已送）：再次打开面板显示「E2E-Alpha今天已经送过一朵啦，明天再来」、额度「现在送不了」、送出去按钮置灰",
        sh_m2 is not None and sh_m2["noticeHidden"] is False
        and sh_m2["notice"] == f"{ALPHA_NAME}今天已经送过一朵啦，明天再来"
        and sh_m2["quota"] == "现在送不了" and sh_m2["sendDisabled"] is True,
        str(sh_m2),
    )
    page_m.locator('[data-act="sheet-cancel"]').click()
    wait_js(page_m, "() => { const s = document.querySelector('.bloom-sheet'); return !!s && s.hidden; }", timeout_ms=2000, desc="A 拦截面板关闭")
    close_showcase(page_m)
    close_book(page_m)
    close_stage(page_m)

    r_daily = rpc_page(page_m, "bloomSendGift", "rose", BETA_ID)
    r_species = rpc_page(page_m, "bloomSendGift", "no_such_flower", BETA_ID)
    r_notbloom = rpc_page(page_m, "bloomSendGift", "peony", BETA_ID)
    r_self = rpc_page(page_m, "bloomSendGift", "rose", me_id)
    r_accept_notmine = rpc_page(page_m, "bloomAcceptGift", gift_today["id"]) if gift_today else None
    check(
        "花礼 RPC 规则校验：今日已送→daily_limit；不存在花种→invalid_species；未盛开（牡丹）→not_bloomed；不能送自己→invalid_recipient；非接收者收花→not_found（均 ok=false 不落行）",
        r_daily and r_daily.get("ok") is False and r_daily.get("reason") == "daily_limit"
        and r_species and r_species.get("ok") is False and r_species.get("reason") == "invalid_species"
        and r_notbloom and r_notbloom.get("ok") is False and r_notbloom.get("reason") == "not_bloomed"
        and r_self and r_self.get("ok") is False and r_self.get("reason") == "invalid_recipient"
        and r_accept_notmine and r_accept_notmine.get("ok") is False and r_accept_notmine.get("reason") == "not_found",
        lambda: f"daily={r_daily and (r_daily.get('ok'), r_daily.get('reason'))} "
                f"species={r_species and r_species.get('reason')} notbloom={r_notbloom and r_notbloom.get('reason')} "
                f"self={r_self and r_self.get('reason')} accept={r_accept_notmine and r_accept_notmine.get('reason')}",
    )

    # B：经 Realtime 收到今日玫瑰花礼（不手动刷新）→ 收下 → 花谱小标
    reset_hints(page_b)
    rt_bell_ok = wait_js(page_b, """(a) => {
      const bell = document.getElementById('noteBell');
      return !!bell && !bell.hidden && bell.dataset.kind === 'flower'
        && bell.getAttribute('aria-label') === a.aria;
    }""", arg={"aria": f"收到{ALPHA_NAME}送的一朵玫瑰"}, timeout_ms=9000, desc="B 端 Realtime 收到花礼 → 小花信封")
    bell_b3 = page_b.evaluate(BELL_JS)
    page_b.locator("#noteBell").click()
    wait_js(page_b, """() => {
      const g = document.querySelector('.bloom-gift');
      return !!g && !g.hidden && g.classList.contains('bloom-gift--show');
    }""", timeout_ms=3000, desc="B 打开玫瑰收花卡")
    rv2 = page_b.evaluate(GIFT_REVEAL_JS)
    check(
        "跨端 Realtime 花礼（独立频道 bloom-gift-changes）：B 不刷新自动变小花信封（aria=收到E2E-Alpha送的一朵玫瑰）；点开收花卡为玫瑰（发送者/花名/花语/日期+心意/按钮）；降级无 bloom-motion、过渡 none、卡片无位移",
        rt_bell_ok and bell_b3["kind"] == "flower"
        and bell_b3["heartDisplay"] == "none" and bell_b3["flowerDisplay"] != "none"
        and rv2 is not None and rv2["show"] and rv2["motion"] is False
        and rv2["name"] == "玫瑰" and rv2["lang"] == "花语 · 偏爱 · 爱"
        and rv2["eyebrowName"] == ALPHA_NAME
        and rv2["date"] == f"{today_dot} · 来自 {ALPHA_NAME} 的心意"
        and rv2["acceptText"] == "收 下" and rv2["againText"] == "也送 ta 一朵"
        and rv2["transitionDur"] == "0s" and rv2["cardTransform"] == "none" and rv2["within"] is True,
        lambda: f"rt={rt_bell_ok} bell={bell_b3} reveal={rv2}",
    )
    hf_b2_before = page_b.evaluate("() => (window.__bloomHeartFlight && window.__bloomHeartFlight.reducedSkips) || 0")
    rpc_before = rpc_count(page_b, "bloom_accept_gift")
    page_b.locator('[data-act="gift-accept"]').click()
    try:
        hh2 = page_b.wait_for_function("""() => {
          const h = document.getElementById('anniHeart');
          if (!h || !h.classList.contains('topbar__heart--receive') || !h.classList.contains('heart-flat')) return null;
          const cs = getComputedStyle(h);
          const d = window.__bloomHeartFlight || null;
          return {
            cls: [...h.classList], receive: true, flat: true, anim: cs.animationName,
            flyers: document.querySelectorAll('.bloom-flyer, .bloom-fly-petal, .bloom-heart-petal').length,
            canvases: document.querySelectorAll('.bloom-heart-canvas').length,
            debug: d ? {
              layer: !!d.layer, active: !!d.active, flights: d.flights || 0, sparks: d.sparks || 0,
              kinds: (d.kinds || []).slice(), lastKind: d.lastKind || '', lastBurst: d.lastBurst || 0,
              arrived: d.arrived || 0, reducedSkips: d.reducedSkips || 0,
            } : null,
          };
        }""", timeout=6000, polling=25)
        heart_flat2 = hh2.json_value()
        hh2.dispose()
    except PlaywrightTimeoutError:
        heart_flat2 = None
        print("    [等待超时] B 收下花礼桃心 heart-flat", flush=True)
    acc2_ok = wait_rpc(page_b, "bloom_accept_gift", rpc_before)
    wait_js(page_b, """() => {
      const g = document.querySelector('.bloom-gift');
      const bell = document.getElementById('noteBell');
      return !!g && g.hidden && !!bell && bell.hidden && bell.dataset.kind === 'note';
    }""", timeout_ms=3000, desc="收下后收花卡关闭、铃铛隐藏回 note")
    bell_b4 = page_b.evaluate(BELL_JS)
    g_row_today = rest("GET", f"bloom_gifts?select=id,accepted_at&id=eq.{gift_today['id']}")
    snap_b3 = bloom_snapshot(page_b)
    check(
        "收下花礼（B 降级）：bloom_accept_gift 写 accepted_at；收花卡关闭、铃铛隐藏回 note 形态；不弹 toast 无轻提示；降级不创建 Canvas 覆盖层（.bloom-heart-canvas=0）也不飞心（无 DOM 飞心），桃心以 heart-flat 静态接收（animation none），调试快照 reducedSkips+1 / lastKind=flower / layer=false / arrived=0；B 快照收到玫瑰+郁金香",
        acc2_ok and heart_flat2 is not None and heart_flat2["flat"] and heart_flat2["receive"]
        and heart_flat2["anim"] == "none" and heart_flat2["flyers"] == 0
        and heart_flat2["canvases"] == 0
        and heart_flat2["debug"] is not None
        and heart_flat2["debug"]["layer"] is False and heart_flat2["debug"]["active"] is False
        and heart_flat2["debug"]["flights"] == 0 and heart_flat2["debug"]["sparks"] == 0
        and heart_flat2["debug"]["kinds"] == [] and heart_flat2["debug"]["lastKind"] == "flower"
        and heart_flat2["debug"]["lastBurst"] == 0 and heart_flat2["debug"]["arrived"] == 0
        and heart_flat2["debug"]["reducedSkips"] == hf_b2_before + 1
        and g_row_today and g_row_today[0]["accepted_at"] is not None
        and bell_b4["hidden"] is True and bell_b4["kind"] == "note"
        and snap_b3["gift"]["incoming"] is None and snap_b3["gift"]["outgoingUnopened"] is False
        and {r["species"] for r in snap_b3["gift"]["received"]} == {"rose", "tulip"}
        and all(r["senderId"] == me_id for r in snap_b3["gift"]["received"])
        and toast_showing(page_b) is False and hints(page_b) == [],
        lambda: f"acc={acc2_ok} heart={heart_flat2} row={g_row_today} bell={bell_b4} gift={snap_b3 and snap_b3.get('gift')} hints={hints(page_b)}",
    )

    open_stage(page_b)
    open_book(page_b)
    chip_rose = page_b.evaluate("""() => {
      const c = document.querySelector('.bloom-book__card[data-species="rose"]');
      const chip = c ? c.querySelector('.bloom-book__gifted') : null;
      return chip ? { text: chip.textContent, parent: chip.parentElement ? chip.parentElement.className : '' } : null;
    }""")
    check(
        "收下玫瑰后花谱玫瑰卡显示「E2E-Alpha 送的」小标（.bloom-book__gifted 位于花名内）",
        chip_rose is not None and chip_rose["text"] == f"{ALPHA_NAME} 送的"
        and "bloom-book__name" in chip_rose["parent"],
        str(chip_rose),
    )
    close_book(page_b)
    close_stage(page_b)
    acc_again = rpc_page(page_b, "bloomAcceptGift", gift_yday["id"])
    check(
        "重复收下同一花礼被拒：bloom_accept_gift 返回 ok=false / already_accepted（不重复写 accepted_at）",
        acc_again and acc_again.get("ok") is False and acc_again.get("reason") == "already_accepted",
        lambda: acc_again and {k: acc_again.get(k) for k in ("ok", "reason")},
    )

    # 心意图标双形态 / 花礼优先 / 拆完回心里话
    note_rows = rest("POST", "daily_notes", {"author_id": me_id, "content": "E2E-测试-花礼优先"}, prefer="return=representation")
    note_id = note_rows[0]["id"] if note_rows else None
    page_b.evaluate("""async () => {
      const m = await import('/js/messages.js');
      await m.refreshNotes();
    }""")
    note_bell_ok = wait_js(page_b, """(a) => {
      const bell = document.getElementById('noteBell');
      return !!bell && !bell.hidden && bell.dataset.kind === 'note'
        && bell.getAttribute('aria-label') === a.aria && bell.getAttribute('title') === a.title;
    }""", arg={"aria": "ta 给你留了 1 条话", "title": "心里话 · 1 条未读"}, timeout_ms=5000, desc="B 补拉留言后铃铛桃心形态")
    bell_n1 = page_b.evaluate(BELL_JS)
    p2_rows = rest("POST", "bloom_gifts", {
        "sender_id": me_id, "recipient_id": BETA_ID, "species": "rose", "day_key": day2_key,
    }, prefer="return=representation")
    gift_old2 = p2_rows[0] if p2_rows else None
    prio_ok = wait_js(page_b, """(a) => {
      const bell = document.getElementById('noteBell');
      return !!bell && !bell.hidden && bell.dataset.kind === 'flower'
        && bell.getAttribute('aria-label') === a.aria;
    }""", arg={"aria": f"收到{ALPHA_NAME}送的一朵玫瑰"}, timeout_ms=9000, desc="花礼优先：有未读心里话时花礼仍切小花信封（Realtime）")
    bell_n2 = page_b.evaluate(BELL_JS)
    reset_hints(page_b)
    page_b.locator("#noteBell").click()
    wait_js(page_b, "() => { const g = document.querySelector('.bloom-gift'); return !!g && !g.hidden; }", timeout_ms=3000, desc="花礼优先：点铃铛开收花卡")
    bell_n3 = page_b.evaluate(BELL_JS)
    rv3 = page_b.evaluate(GIFT_REVEAL_JS)
    check(
        "心意图标双形态与花礼优先：有未读心里话呈桃心信封（data-kind=note，桃心显示/小花隐藏）；再来未拆花礼（Realtime）即切小花信封；点铃铛直接开收花卡、心里话弹窗保持关闭",
        note_id is not None and gift_old2 is not None
        and note_bell_ok and bell_n1["kind"] == "note"
        and bell_n1["heartDisplay"] != "none" and bell_n1["flowerDisplay"] == "none"
        and bell_n1["aria"] == "ta 给你留了 1 条话" and bell_n1["title"] == "心里话 · 1 条未读"
        and prio_ok and bell_n2["kind"] == "flower"
        and bell_n2["heartDisplay"] == "none" and bell_n2["flowerDisplay"] != "none"
        and bell_n2["aria"] == f"收到{ALPHA_NAME}送的一朵玫瑰"
        and bell_n3["modalHidden"] is True and rv3 is not None and rv3["show"] and rv3["name"] == "玫瑰",
        lambda: f"note={note_id} b1={bell_n1} prio={prio_ok} b2={bell_n2} modal={bell_n3 and bell_n3.get('modalHidden')} rv={rv3}",
    )

    rpc_before = rpc_count(page_b, "bloom_accept_gift")
    page_b.locator('[data-act="gift-accept"]').click()
    back_note_ok = wait_js(page_b, """(a) => {
      const bell = document.getElementById('noteBell');
      return !!bell && !bell.hidden && bell.dataset.kind === 'note'
        && bell.getAttribute('aria-label') === a.aria;
    }""", arg={"aria": "ta 给你留了 1 条话"}, timeout_ms=6000, desc="拆完花礼后铃铛回到桃心信封")
    wait_rpc(page_b, "bloom_accept_gift", rpc_before)
    wait_js(page_b, "() => { const g = document.querySelector('.bloom-gift'); return !!g && g.hidden; }", timeout_ms=3000, desc="收下后收花卡关闭（优先流程）")
    page_b.locator("#noteBell").click()
    note_modal_ok = wait_js(page_b, """() => {
      const m = document.getElementById('noteModal');
      const c = document.getElementById('noteContent');
      return !!m && !m.hidden && m.classList.contains('note-modal--show')
        && !!c && (c.textContent || '').includes('E2E-测试-花礼优先');
    }""", timeout_ms=4000, desc="无花礼后点铃铛打开心里话弹窗")
    box = page_b.locator("#noteDismiss").bounding_box()  # 阅读态无关闭入口：长按 600ms「珍藏」焚毁退出
    page_b.mouse.move(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2); page_b.mouse.down()
    page_b.wait_for_timeout(700); page_b.mouse.up()
    note_closed_ok = wait_js(page_b, "() => { const m = document.getElementById('noteModal'); const r = document.getElementById('noteRead'); return !!m && m.hidden && !!r && r.hidden; }", timeout_ms=10000, desc="长按珍藏焚毁后关闭心里话弹窗")
    burn_ok = wait_until(page_b, lambda: not note_id or bool((rest("GET", f"daily_notes?id=eq.{note_id}&select=deleted_at") or [{}])[0].get("deleted_at")), timeout_ms=6000, desc="长按珍藏后产品阅后即焚软删已落库")
    note_del = rest("DELETE", f"daily_notes?id=eq.{note_id}", prefer="return=representation") if note_id else None
    page_b.evaluate("async () => { const m = await import('/js/messages.js'); await m.refreshNotes(); }")
    bell_end_ok = wait_js(page_b, "() => { const b = document.getElementById('noteBell'); return !!b && b.hidden; }", timeout_ms=4000, desc="焚毁后补拉铃铛隐藏")
    check(
        "花礼拆完自动回到心里话：收下后铃铛仍显示且切回桃心信封（aria=ta 给你留了 1 条话）；点铃铛打开心里话弹窗并显示内容；长按 600ms「珍藏」焚毁关闭；删除留言并补拉后铃铛隐藏、不弹 toast",
        back_note_ok and note_modal_ok and note_closed_ok and burn_ok and bell_end_ok
        and note_del is not None and len(note_del) == 1
        and toast_showing(page_b) is False,
        lambda: f"back={back_note_ok} modal={note_modal_ok} closed={note_closed_ok} burn={burn_ok} del={note_del} end={bell_end_ok}",
    )

    # ---------- 15.6 测试渠道专用：花房「场景测试」面板（真实渠道 RPC 抽样；面板/chips/四时映射/余温已下沉组件测试） ----------
    def wait_test_scene(season_val, time_val, total, kinds=None):
        arg = {"s": season_val, "t": time_val, "n": total, "k": kinds or {}}
        return wait_js(page_m, """(a) => {
          const st = document.querySelector('.bloom-stage');
          const fx = window.__bloomCanvasFx;
          const d = fx && typeof fx.debug === 'function' ? fx.debug() : null;
          if (!st || st.dataset.season !== a.s || st.dataset.time !== a.t) return false;
          if (!d || !d.env || d.env.season !== a.s || d.env.time !== a.t || d.env.total !== a.n) return false;
          const kinds = d.env.kinds || {};
          for (const key of Object.keys(a.k)) {
            if ((kinds[key] || 0) !== a.k[key]) return false;
          }
          return true;
        }""", arg=arg, timeout_ms=2500, desc=f"面板场景 {season_val}/{time_val} 生效")

    page_m.evaluate("() => { try { localStorage.removeItem('bloom_test_scene'); } catch (_e) {} }")
    visitor_test_set(page_m, None)
    refresh_bloom_settled(page_m)
    wait_state(page_m, lambda s: s["visitor"]["present"] is False and s["visitor"]["kind"] is None,
               "15.6 前置：今日无访客（测试置位 none）")
    set_scene_time(page_m, 2026, 12, 26, 14)
    reset_hints(page_m)
    open_stage(page_m)
    wait_stage_js(page_m, "(s) => s.motion === true", desc="15.6 花房打开（动效通道）")
    base_scene_ok = wait_test_scene("winter", "day", 5, {"snow": 5})
    sc_real = page_m.evaluate(SCENE_JS)
    panel0 = page_m.evaluate(TEST_PANEL_JS)
    chips_expect = [
        ("season", "auto", "真实", "true"),
        ("season", "spring", "春", "false"),
        ("season", "summer", "夏", "false"),
        ("season", "autumn", "秋", "false"),
        ("season", "winter", "冬", "false"),
        ("time", "auto", "真实", "true"),
        ("time", "dawn", "清晨", "false"),
        ("time", "day", "白天", "false"),
        ("time", "dusk", "黄昏", "false"),
        ("time", "night", "夜晚", "false"),
        ("visitor", "none", "无", "true"),
        ("visitor", "butterfly", "蝴蝶", "false"),
        ("visitor", "firefly", "萤火虫", "false"),
        ("visitor", "sparrow", "寒雀", "false"),
        ("warmth", "butterfly", "蝴蝶", "false"),
        ("warmth", "firefly", "萤火虫", "false"),
        ("warmth", "sparrow", "寒雀", "false"),
    ]
    panel_chips = [(c["kind"], c["val"], c["label"], c["pressed"]) for c in panel0["chips"]] if panel0 else []
    sc_real_dbg = ({'season': sc_real['season'], 'time': sc_real['time'], 'p': sc_real['particles'],
                    'eggs': sc_real['eggs']['total'], 'warmth': sc_real['warmth']['count']}
                   if sc_real else None)
    check(
        "测试工具·场景面板基线（测试渠道 + 测试环境）：顶栏出现「场景测试」按钮（aria-label=测试工具：切换季节、时段与访客，aria-expanded=false，不与关闭/测试重置重叠）；面板默认 hidden；四行 [data-test-kind] chips 顺序/文案/默认按下正确（季节 真实/春/夏/秋/冬，时段 真实/清晨/白天/黄昏/夜晚，访客 无/蝴蝶/萤火虫/寒雀，余温 蝴蝶/萤火虫/寒雀 模拟另一伴放走；跨日/轮播新行不进入该契约）；提示含访客体感条件与余温说明；测试重置按钮仍可见；固定 2026-12-26 14:00 基线为 冬·白天（Canvas 5 雪/4 远 1 近、无访客/无余温）",
        base_scene_ok and sc_real is not None and panel0 is not None
        and sc_real["season"] == "winter" and sc_real["time"] == "day"
        and sc_real["particles"]["total"] == 5 and sc_real["particles"]["snow"] == 5
        and sc_real["particles"]["far"] == 4 and sc_real["particles"]["near"] == 1
        and sc_real["eggs"]["total"] == 0 and sc_real["warmth"]["count"] == 0
        and panel0["hasToggle"] and panel0["hasPanel"] and panel0["toggleVisible"]
        and panel0["toggleCount"] == 1 and panel0["panelCount"] == 1
        and panel0["toggleText"] == "场景测试"
        and panel0["toggleAria"] == "测试工具：切换季节、时段与访客"
        and panel0["expanded"] == "false" and panel0["togglePos"] == "absolute"
        and panel0["panelHidden"] is True and panel0["panelVisible"] is False
        and panel0["toggleRect"]["w"] > 0 and panel0["toggleRect"]["h"] > 0
        and panel0["toggleOverlapClose"] is False and panel0["toggleOverlapReset"] is False
        and panel0["testResetVisible"] is True
        and panel_chips == chips_expect
        and "仅测试环境可见" in panel0["note"]
        and "蝴蝶 春夏非夜 / 萤火虫 夏秋夜 / 寒雀 冬非夜" in panel0["note"]
        and "余温行模拟另一伴放走（点舞台余温读带名字的话）" in panel0["note"],
        lambda: f"base={base_scene_ok} sc={sc_real_dbg} panel={panel0}",
    )

    page_m.locator('[data-role="testSceneToggle"]').click(timeout=5000)
    panel_open = wait_js(page_m, """() => {
      const t = document.querySelector('[data-role="testSceneToggle"]');
      const p = document.querySelector('[data-role="testPanel"]');
      if (!t || !p) return false;
      const cs = getComputedStyle(p);
      const r = p.getBoundingClientRect();
      return p.hidden === false && t.getAttribute('aria-expanded') === 'true'
        && cs.display !== 'none' && r.width > 100 && r.height > 80;
    }""", timeout_ms=2500, desc="场景测试面板展开")
    panel1 = page_m.evaluate(TEST_PANEL_JS)
    check(
        "测试工具·面板展开：点「场景测试」→ aria-expanded=true、面板可见（hidden=false、display 非 none、宽高>0）、面板/按钮 z-index=12、位于顶栏下方不与按钮重叠、宽度在舞台内不溢出（Mobile 390 竖屏）",
        panel_open and panel1 is not None and panel1["expanded"] == "true"
        and panel1["panelHidden"] is False and panel1["panelVisible"] is True
        and panel1["panelDisplay"] != "none"
        and panel1["panelZ"] == "12" and panel1["toggleZ"] == "12"
        and panel1["panelRect"]["w"] > 100 and panel1["panelRect"]["h"] > 80
        and panel1["panelOverlapToggle"] is False
        and panel1["panelRect"]["top"] >= panel1["toggleRect"]["bottom"]
        and panel1["panelRect"]["left"] >= panel1["stageRect"]["left"] - 0.5
        and panel1["panelRect"]["right"] <= panel1["stageRect"]["right"] + 0.5
        and panel1["toggleOverlapClose"] is False,
        lambda: f"open={panel_open} p={panel1}",
    )

    # 季节覆盖 → 舞台重建 → 回「真实」清空（其余三时映射与时间维度已由组件测试全量覆盖）
    click_test_chip(page_m, "season", "spring")
    s_spring = wait_test_scene("spring", "day", 6, {"petal": 6})
    sc_spring = page_m.evaluate(SCENE_JS)
    stored_spring = page_m.evaluate("() => localStorage.getItem('bloom_test_scene')")
    pn_spring = page_m.evaluate(TEST_PANEL_JS)
    sp_chips = {(c["kind"], c["val"]): c["pressed"] for c in (pn_spring or {}).get("chips", [])}
    spring_p = (sc_spring or {}).get("particles") or {}
    click_test_chip(page_m, "season", "auto")
    s_restored = wait_test_scene("winter", "day", 5, {"snow": 5})
    stored_auto = page_m.evaluate("() => localStorage.getItem('bloom_test_scene')")
    pn_auto = page_m.evaluate(TEST_PANEL_JS)
    au_chips = {(c["kind"], c["val"]): c["pressed"] for c in (pn_auto or {}).get("chips", [])}
    check(
        "测试工具·季节覆盖与恢复真实（真实渠道）：展开面板点季节「春」→ 写 localStorage bloom_test_scene={\"season\":\"spring\",\"time\":\"\"}、春 chip aria-pressed=true/真实=false、舞台为春·白天（Canvas 6 花瓣 4 远 2 近、无雪）；面板保持展开；点季节「真实」→ storage 键移除（null）、恢复替身冬·白天（5 雪 4 远 1 近）、季节 auto 重新按下",
        panel_open and s_spring and sc_spring is not None
        and sc_spring["season"] == "spring" and sc_spring["time"] == "day"
        and spring_p.get("total") == 6 and spring_p.get("petal") == 6
        and spring_p.get("far") == 4 and spring_p.get("near") == 2 and spring_p.get("snow") == 0
        and stored_spring == '{"season":"spring","time":""}'
        and sp_chips.get(("season", "spring")) == "true" and sp_chips.get(("season", "auto")) == "false"
        and pn_spring is not None and pn_spring["panelHidden"] is False
        and s_restored and stored_auto is None
        and pn_auto is not None and pn_auto["panelHidden"] is False
        and au_chips.get(("season", "auto")) == "true" and au_chips.get(("season", "spring")) == "false",
        lambda: f"spring={s_spring}/{stored_spring} p={spring_p} chips={sp_chips} panelOpen={panel_open} "
                f"restored={s_restored}/{stored_auto} au={au_chips}",
    )

    # 访客真实 RPC：寒雀 → 无
    rpc_before = rpc_count(page_m, "bloom_visitor_test_set")
    click_test_chip(page_m, "visitor", "sparrow")
    sp_rpc = wait_rpc(page_m, "bloom_visitor_test_set", rpc_before, timeout_ms=8000)
    sp_state = wait_state(page_m, lambda s: s["visitor"]["present"] is True and s["visitor"]["kind"] == "sparrow",
                          "面板置入寒雀：服务端 present=true/kind=sparrow")
    sp_dom = wait_js(page_m, """() => {
      const p = document.querySelector('[data-role="testPanel"]');
      const egg = document.querySelector('.bloom-egg--sparrow');
      const br = document.querySelector('.bloom-egg-prop--branch');
      const chip = document.querySelector('[data-role="testPanel"] [data-test-kind="visitor"][data-test-val="sparrow"]');
      const none = document.querySelector('[data-role="testPanel"] [data-test-kind="visitor"][data-test-val="none"]');
      return !!p && p.hidden === false
        && document.querySelectorAll('.bloom-egg--sparrow').length === 1
        && document.querySelectorAll('.bloom-egg-prop--branch').length === 1
        && !!egg && !!br
        && !!chip && chip.getAttribute('aria-pressed') === 'true' && chip.disabled === false
        && !!none && none.getAttribute('aria-pressed') === 'false' && none.disabled === false;
    }""", timeout_ms=4000, desc="面板置入寒雀：寒雀与枯枝出现、面板保持展开、寒雀 chip 高亮")
    rpc_before = rpc_count(page_m, "bloom_visitor_test_set")
    click_test_chip(page_m, "visitor", "none")
    none_rpc = wait_rpc(page_m, "bloom_visitor_test_set", rpc_before, timeout_ms=8000)
    none_state = wait_state(page_m, lambda s: s["visitor"]["present"] is False and s["visitor"]["kind"] is None
                            and s["visitor"].get("warmth") is None,
                            "面板清除访客：服务端 present=false/kind=null/warmth=null")
    none_dom = wait_js(page_m, """() => {
      const p = document.querySelector('[data-role="testPanel"]');
      const chip = document.querySelector('[data-role="testPanel"] [data-test-kind="visitor"][data-test-val="none"]');
      const sp = document.querySelector('[data-role="testPanel"] [data-test-kind="visitor"][data-test-val="sparrow"]');
      return document.querySelectorAll('.bloom-egg, .bloom-egg-prop--branch').length === 0
        && document.querySelectorAll('.bloom-warmth').length === 0
        && !!p && p.hidden === false
        && !!chip && chip.getAttribute('aria-pressed') === 'true' && chip.disabled === false
        && !!sp && sp.getAttribute('aria-pressed') === 'false' && sp.disabled === false;
    }""", timeout_ms=4000, desc="面板置无访客：访客 DOM 清空、无 chip 高亮")
    stored_end = page_m.evaluate("() => localStorage.getItem('bloom_test_scene')")
    check(
        "测试工具·访客真实 RPC（寒雀 → 无）：点「寒雀」→ 调 bloom_visitor_test_set（快照 present=true/kind=sparrow），舞台出现 1 只 .bloom-egg--sparrow + 1 根带雪枯枝，面板保持展开、寒雀 chip=true/无=false 且禁用解除；点「无」→ 再次 RPC 置空（present=false/kind=null/warmth=null），访客与余温 DOM 全清、无 chip=true/寒雀=false；真实覆盖保持 cleared（storage null）",
        sp_rpc and sp_state and sp_dom and none_rpc and none_state and none_dom
        and stored_end is None,
        lambda: f"sp={sp_rpc}/{sp_state}/{sp_dom} none={none_rpc}/{none_state}/{none_dom} stored={stored_end}",
    )

    page_m.locator('[data-role="testSceneToggle"]').click(timeout=5000)
    panel_collapsed = wait_js(page_m, """() => {
      const t = document.querySelector('[data-role="testSceneToggle"]');
      const p = document.querySelector('[data-role="testPanel"]');
      return !!t && t.getAttribute('aria-expanded') === 'false' && !!p && p.hidden === true;
    }""", timeout_ms=2500, desc="再次点击场景测试收起面板")
    hints_end = hints(page_m)
    toast_end = toast_showing(page_m)
    check(
        "测试工具·收起面板与全程无副作用：再点「场景测试」按钮收起（aria-expanded=false/hidden=true）；面板操作全程无轻提示、无全局 toast",
        panel_collapsed and toast_end is False and hints_end == [],
        lambda: f"collapsed={panel_collapsed} hints={hints_end} toast={toast_end}",
    )
    close_stage(page_m)
    page_m.evaluate("() => { if (window.__clearFixedNow) window.__clearFixedNow(); try { localStorage.removeItem('bloom_test_day'); } catch (_e) {} }")

    ctx_m.close()
    ctx_b.close()

    print("\n===== 页面错误 =====", flush=True)
    if bad_http:
        # 诊断用：不参与断言，只在出现控制台错误时帮助定位是哪条请求返回了 >=400
        print(f"  [排障] >=400 响应 {len(bad_http)} 条（去重）：", flush=True)
        for line in sorted(set(bad_http))[:12]:
            print("    " + line, flush=True)
    real_errors = strip_events_409_noise([e for e in errors if "favicon" not in e.lower()], events_409)
    for e in real_errors[:12]:
        print("  " + e, flush=True)
    check("全程零页面错误（控制台 error + pageerror）", len(real_errors) == 0, f"{len(real_errors)} 条")

    ctx.close()
    browser.close()

if os.environ.get("E2E_RUNNER") != "1": cleanup_test_data()  # 跑批器每文件前已归零

print("\n===== 汇总 =====", flush=True)
print(f"通过 {results['pass']} / 失败 {results['fail']}", flush=True)
sys.exit(0 if results["fail"] == 0 else 1)
