"""
待办图片 · 相机拍摄（图源二级选择）E2E 测试（2026-10-02）

覆盖真实上传链路：添加面板拍照/相册 → 预览 → 提交带图；菜单拍照大图 canvas 压缩 → 徽标；
菜单相册多选 2 张 → 「已配 2 张图」。二级选择与 capture/accept content attribute 契约已下沉
PR 门禁 scripts/test_image_source_contract.mjs；Storage 上传为真实链路（不 mock），漂移会真实红。
真机拉起系统相机/前后置切换属于 Playwright 硬限制，发布后真机冒烟验证。
跑法（铁律一）：node scripts/serve-test.mjs（:3100）→ python3 scripts/test_camera_image.py。
"""
import os
import struct
import sys
import zlib

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from playwright.sync_api import sync_playwright
from e2e_common import (
    resolve_base,
    load_test_creds,
    make_checker,
    cleanup_test_data,
    add_todo,
    login,
    open_add_panel,
    wait_add_settled,
    wait_until,
)

BASE = resolve_base()
TEST_USER, TEST_PASSWORD = load_test_creds()
errors = []
check, results = make_checker()


def make_png(width, height, color=(226, 87, 133)):
    """生成纯色 PNG（不依赖 PIL）：测试用图，content 无关紧要，尺寸才是变量。

    小图（短边 ≤1280）走 image-utils 的原文件直传分支；大图（>1280）走 canvas
    压缩分支 —— 两分支都用真实上传链路覆盖。
    """
    def chunk(typ, data):
        return (struct.pack(">I", len(data)) + typ + data
                + struct.pack(">I", zlib.crc32(typ + data) & 0xFFFFFFFF))

    row = b"\x00" + bytes(color) * width
    raw = row * height
    return (b"\x89PNG\r\n\x1a\n"
            + chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress(raw))
            + chunk(b"IEND", b""))


def wait_sel(page, selector, timeout_ms=15000):
    """等元素可见（Playwright 原生等待，避免 Python 轮询 30ms 尾延迟）；超时返回 False 交给 check。"""
    try:
        page.wait_for_selector(selector, timeout=timeout_ms)
        return True
    except Exception as e:  # noqa: BLE001 - 失败由调用方断言，不在此抛出
        print(f"    [等待超时] {selector}（{timeout_ms}ms）：{e}", flush=True)
        return False


def open_chooser_and_pick(page, item_text, files):
    """点图片入口 → 二级选择里点 item_text → 接住动态 file input → 塞文件。

    二级菜单两个来源与 capture/accept content attribute 契约已下沉到 PR 门禁
    scripts/test_image_source_contract.mjs（真实模块 + 本地静态台架，不登录不上传）；
    这里保留真实 file chooser 回传 → 预览 → 压缩/上传 → 落库链路。
    """
    with page.expect_file_chooser() as fc_info:
        page.locator('.img-src-menu__item', has_text=item_text).click()
    fc_info.value.set_files(files)


with sync_playwright() as p:
    browser = p.chromium.launch(headless=True)
    page = browser.new_page()
    page.set_default_timeout(15000)
    page.on("console", lambda m: errors.append(f"[{m.type}] {m.text}") if m.type == "error" else None)
    page.on("pageerror", lambda e: errors.append(f"[pageerror] {e}"))

    # Storage 上传走真实链路；本计数器只作旁证统计，不做 mock。
    # 用被动 response 监听计数（page.route 的 continue 会把每次上传多绕一趟 Python）。
    upload_hits = []

    def _count_storage(resp):
        if "/storage/v1/object/todo-attachments/" in resp.url:
            upload_hits.append(resp.request.method)

    page.on("response", _count_storage)

    # 测试图：/tmp 落盘（filechooser.set_files 只收路径）
    img_small = "/tmp/e2e-cam-small.png"
    img_album = "/tmp/e2e-album-1.png"
    img_album2 = "/tmp/e2e-album-2.png"
    img_large = "/tmp/e2e-cam-large.png"  # 1300×1300 → 短边>1280，走 canvas 压缩分支
    for path, (w, h) in [(img_small, (8, 8)), (img_album, (64, 64)), (img_album2, (64, 64)),
                         (img_large, (1300, 1300))]:
        with open(path, "wb") as f:
            f.write(make_png(w, h))

    print("== 1. 登录 ==", flush=True)
    check("登录成功进入主页", login(page, BASE, TEST_USER, TEST_PASSWORD), page.url)  # 登录等首屏基线落地（wait_list 默认 True）：只等 app-ready 时启动基线可能在首条待办建好后整份替换列表（app.js 已知边界）；CI 分步计时 wait_list=False 反而更慢（10.3s vs 9.7s）

    text_cam = 'E2E-测试-拍照预挂图'
    text_album = 'E2E-测试-相册预挂图'
    text_menu = 'E2E-测试-菜单拍照配图'

    # ---------- 用例 1：添加面板 → 拍照 ----------
    print("== 2. 添加面板：拍照（capture 属性 + 预挂图 + 提交）==", flush=True)
    opened = open_add_panel(page)
    page.locator("#attachBtn").click()
    open_chooser_and_pick(page, '拍照', img_small)
    check("打开添加面板并选图后浮现预览缩略图", opened and wait_sel(page, "#attachPreview img"))
    page.fill("#todoInput", text_cam)
    page.locator("#addBtn").click()
    # 25000ms 含图片真实上传（测试库免费层冷启动可能慢，同 test_trash 口径）
    check("待办创建且带图徽标", wait_sel(page, f'.todo:has-text("{text_cam}") .todo__image-badge', 25000))

    # ---------- 用例 2：添加面板 → 从相册选（旧路径回归） ----------
    print("== 3. 添加面板：从相册选（旧路径回归）==", flush=True)
    opened2 = open_add_panel(page)
    page.locator("#attachBtn").click()
    open_chooser_and_pick(page, '从相册选', img_album)
    check("再次打开面板并从相册选图后浮现预览", opened2 and wait_sel(page, "#attachPreview img"))
    page.fill("#todoInput", text_album)
    page.locator("#addBtn").click()
    check("待办创建且带图徽标", wait_sel(page, f'.todo:has-text("{text_album}") .todo__image-badge', 25000))

    # ---------- 用例 3：长按菜单 → 配图 → 拍照（大图走 canvas 压缩） ----------
    print("== 4. 长按菜单：拍照配图（大图压缩分支）==", flush=True)
    check("菜单用待办已添加", add_todo(page, text_menu))
    wait_add_settled(page, text_menu)
    page.locator('.todo', has_text=text_menu).first.click(button='right')
    page.locator('.action-sheet__icon-btn[aria-label="配图"]').click()
    open_chooser_and_pick(page, '拍照', img_large)
    check("大图压缩上传后卡片带图徽标", wait_sel(page, f'.todo:has-text("{text_menu}") .todo__image-badge', 25000))

    # ---------- 用例 4：长按菜单 → 配图 → 从相册选（多图回归） ----------
    print("== 5. 长按菜单：从相册选配图（多图回归）==", flush=True)
    page.locator('.todo', has_text=text_menu).first.click(button='right')
    page.locator('.action-sheet__icon-btn[aria-label="加图"]').click()
    with page.expect_file_chooser() as fc_info:
        page.locator('.img-src-menu__item', has_text='从相册选').click()
    fc_info.value.set_files([img_album, img_album2])
    check("多图上传提示「已配 2 张图」", wait_sel(page, '.toast--show:has-text("已配 2 张图")', 25000))

    print("== 6. 上传请求统计 + 页面报错检查 ==", flush=True)
    # 预挂图 2 次 + 菜单拍照 1 次 + 菜单单选 2 次 = 5 个真实上传请求（旁证计数）
    check("storage 上传请求已发出 5 次", len(upload_hits) == 5, f"实际 {upload_hits}")
    real = [e for e in errors if "Failed to fetch" not in e and "net::" not in e and "favicon" not in e]
    check("无模块级报错", len(real) == 0, f"错误数 {len(real)}")
    for e in real[:5]:
        print(f"    {e}", flush=True)

    # 测试图走真实上传（测试库 Storage），行数据统一硬删；跑批器已归零，单跑时兜底清理
    if os.environ.get("E2E_RUNNER") != "1": cleanup_test_data()
    browser.close()

print("=" * 40, flush=True)
print(f"通过: {results['pass']}  失败: {results['fail']}", flush=True)
sys.exit(0 if results["fail"] == 0 else 1)
