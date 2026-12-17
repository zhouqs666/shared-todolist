/**
 * 极简 PNG 解码器（零依赖，纯 Node）
 *
 * 为什么要自己解 PNG：图标资源的一致性检查需要**像素级**判断
 * （「这枚 Android 图标到底是不是透明底」「心心位置是不是实心」），
 * 而项目里没有图像库、也不打算为此引入依赖（docs/reference/tech-stack.md：原生 HTML/CSS/JS，
 * 脚本一律零依赖）。Chrome 只能渲染不能解码，node 自带的 zlib 够用了。
 *
 * 支持：8bit、非隔行、colorType 0(灰度)/2(RGB)/4(灰度+Alpha)/6(RGBA)。
 * 不支持：16bit、隔行、APNG —— 遇到了直接抛错（fail-closed，不猜）。
 */
import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';

const PNG_SIGNATURE = 0x89504e47;

/**
 * 解码 PNG 为原始像素。
 * @param {string} file 文件路径
 * @returns {{width:number,height:number,colorType:number,channels:number,data:Buffer}}
 */
export function decodePng(file) {
  const buf = readFileSync(file);
  if (buf.length < 8 || buf.readUInt32BE(0) !== PNG_SIGNATURE) {
    throw new Error('不是 PNG 文件');
  }

  let pos = 8;
  let width = 0, height = 0, bitDepth = 0, colorType = 0, interlace = 0;
  let sawIhdr = false, sawIend = false;
  const idat = [];

  while (pos + 8 <= buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.toString('ascii', pos + 4, pos + 8);
    const data = buf.subarray(pos + 8, pos + 8 + len);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
      interlace = data[12];
      sawIhdr = true;
    } else if (type === 'IDAT') {
      idat.push(data);
    } else if (type === 'tRNS') {
      // tRNS = 透明色（palette / 单色透明）。本库不实现它 ⇒ 必须报错，
      // 否则 colorType 2/3 的图会被当成"完全不透明"，像素守卫直接假绿。
      throw new Error('不支持 tRNS（透明色）块');
    } else if (type === 'IEND') {
      sawIend = true;
      break;
    }
    pos += 12 + len;
  }

  if (!sawIhdr) throw new Error('PNG 缺少 IHDR 块（文件不完整或不是 PNG）');
  if (!sawIend) throw new Error('PNG 缺少 IEND 块（文件被截断）');
  if (!(width > 0 && height > 0)) throw new Error(`PNG 尺寸非法：${width}×${height}`);
  if (bitDepth !== 8) throw new Error(`不支持的位深 ${bitDepth}（只支持 8）`);
  if (interlace !== 0) throw new Error('不支持隔行 PNG');
  const channels = { 0: 1, 2: 3, 4: 2, 6: 4 }[colorType];
  if (!channels) throw new Error(`不支持的 colorType ${colorType}`);

  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * channels;

  // ⚠️ 数据长度必须先对得上：**截断的 PNG（中断的 checkout / 坏拷贝 / 磁盘错误）
  // 以前会被"缺的部分当 0"悄悄解出来** —— `undefined & 0xff` === 0，
  // 于是截断图和合法图给出**同样的** alpha 采样点，像素守卫完全看不出来。
  // 少一个字节都必须报错，不许猜。
  if (raw.length < (stride + 1) * height) {
    throw new Error(`PNG 数据不足：解出 ${raw.length} 字节，至少需要 ${(stride + 1) * height}（可能被截断）`);
  }

  const out = Buffer.alloc(height * stride);

  let p = 0;
  for (let y = 0; y < height; y++) {
    if (p + 1 + stride > raw.length) {
      throw new Error(`PNG 第 ${y} 行数据不完整（可能被截断）`);
    }
    const filter = raw[p++];
    const line = raw.subarray(p, p + stride);
    p += stride;
    const cur = out.subarray(y * stride, (y + 1) * stride);
    const prev = y > 0 ? out.subarray((y - 1) * stride, y * stride) : null;

    for (let x = 0; x < stride; x++) {
      const a = x >= channels ? cur[x - channels] : 0;
      const b = prev ? prev[x] : 0;
      const c = prev && x >= channels ? prev[x - channels] : 0;
      let v = line[x];
      if (v === undefined) throw new Error(`PNG 第 ${y} 行第 ${x} 字节缺失`);
      switch (filter) {
        case 0: break;
        case 1: v += a; break;
        case 2: v += b; break;
        case 3: v += (a + b) >> 1; break;
        case 4: {
          const pp = a + b - c;
          const pa = Math.abs(pp - a), pb = Math.abs(pp - b), pc = Math.abs(pp - c);
          v += (pa <= pb && pa <= pc) ? a : (pb <= pc ? b : c);
          break;
        }
        default: throw new Error(`未知的行过滤器 ${filter}`);
      }
      cur[x] = v & 0xff;
    }
  }

  return { width, height, colorType, channels, data: out };
}

/**
 * 取某个像素的 alpha（0~255）。
 * RGB（无 alpha 通道）一律按 255 处理 —— 那本身就是"满版不透明"。
 */
export function alphaAt(img, x, y) {
  if (x < 0 || y < 0 || x >= img.width || y >= img.height) return 0;
  const i = (y * img.width + x) * img.channels;
  if (img.channels === 4) return img.data[i + 3];
  if (img.channels === 2) return img.data[i + 1];
  return 255;
}

/** 四角 + 中心五个采样点的 alpha */
export function alphaSamples(img) {
  const w = img.width, h = img.height;
  return {
    corners: [
      alphaAt(img, 0, 0),
      alphaAt(img, w - 1, 0),
      alphaAt(img, 0, h - 1),
      alphaAt(img, w - 1, h - 1),
    ],
    center: alphaAt(img, Math.floor(w / 2), Math.floor(h / 2)),
  };
}

/** 取某个像素的 RGB（灰度图按灰度补齐三通道） */
export function rgbAt(img, x, y) {
  const i = (y * img.width + x) * img.channels;
  switch (img.channels) {
    case 1: return [img.data[i], img.data[i], img.data[i]];
    case 2: return [img.data[i], img.data[i], img.data[i]];
    case 3: return [img.data[i], img.data[i + 1], img.data[i + 2]];
    case 4: return [img.data[i], img.data[i + 1], img.data[i + 2]];
    default: return [0, 0, 0];
  }
}

/** 感知亮度（0–255） */
export function luminance(img, x, y) {
  const [r, g, b] = rgbAt(img, x, y);
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

/**
 * 形状指标 —— 用来判断"这张图到底是不是心形"。
 *
 * 为什么需要它：只看"四角透明 + 中心不透明"分不出**心形**与**别的东西**：
 * 粉色实心圆（业主投诉的那个）、裸心、纯粉方块都能通过那两条断言。
 * 这里给出的是**形状**本身的量化：
 *   · opaqueFrac —— 不透明像素占比（心形约 0.24；实心圆约 0.78；满版方块 1.0）
 *   · bboxW/H   —— 不透明区域的包围盒（心形约 0.62×0.54）
 *   · edgeMid   —— 四条边中点的 alpha（心形四个中点都在心外 ⇒ 全 0）
 *   · minAxisLum —— 穿过心形中心的那条横线/竖线上的**最暗**像素
 *                    （深玫红描边约 92–120；纯色背景 182–236 ⇒ 描边在不在，一测便知）
 */
export function shapeStats(img) {
  const w = img.width, h = img.height;
  let opaque = 0, minX = w, maxX = -1, minY = h, maxY = -1;
  let minAlpha = 255;
  // 平均色 + 亮像素占比（第五版引入：判定"背景层是粉底还是黑底"、"字标画上去了没有"）
  let sumR = 0, sumG = 0, sumB = 0, bright = 0;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const a = alphaAt(img, x, y);
      if (a < minAlpha) minAlpha = a;
      if (a >= 128) {
        opaque++;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
        const [r, g, b] = rgbAt(img, x, y);
        sumR += r; sumG += g; sumB += b;
        if (0.299 * r + 0.587 * g + 0.114 * b >= 200) bright++;
      }
    }
  }

  const cx = Math.floor(w / 2), cy = Math.floor(h / 2);
  let minRow = Infinity, minCol = Infinity;
  let maxRow = -Infinity, maxCol = -Infinity;
  for (let x = 0; x < w; x++) {
    if (alphaAt(img, x, cy) >= 128) {
      const l = luminance(img, x, cy);
      minRow = Math.min(minRow, l); maxRow = Math.max(maxRow, l);
    }
  }
  for (let y = 0; y < h; y++) {
    if (alphaAt(img, cx, y) >= 128) {
      const l = luminance(img, cx, y);
      minCol = Math.min(minCol, l); maxCol = Math.max(maxCol, l);
    }
  }

  // ⚠️ **fail-closed**：中心行/中心列上**一条墨迹都没有**时，min/max 是 Infinity
  //   （`Math.min(Infinity, Infinity)`）—— 那会让"墨迹够亮 ≥ 200"这类断言**恒真**。
  //   ⇒ 这时按"最暗 0 / 最亮 0"处理（= 没有任何可判定的墨迹 ⇒ 让断言去红）。
  const axisMin = Math.min(minRow, minCol);
  const axisMax = Math.max(maxRow, maxCol);
  const hasAxisInk = Number.isFinite(axisMin);

  return {
    opaqueFrac: opaque / (w * h),
    // 全图最小 alpha —— 用来判定"是不是**真的**满幅不透明"：
    // opaqueFrac 用 alpha≥128 计数，整体 alpha=200 的图会被算成"不透明"（假绿）。
    minAlpha,
    // 不透明像素的**平均色**（判定"这是不是粉底"：黑底 (0,0,0) / 灰底 / 白底都会在这里露馅）
    meanRGB: {
      r: opaque ? Math.round(sumR / opaque) : 0,
      g: opaque ? Math.round(sumG / opaque) : 0,
      b: opaque ? Math.round(sumB / opaque) : 0,
    },
    // **亮像素占比**（亮度 ≥ 200 的不透明像素）：奶白字标 ≈ 0.029（自适应前景）/
    // ≈ 0.065（legacy 合成图，字标被放大）；纯粉底 ≈ 0；一个大白环 ≫ 0.2
    brightFrac: bright / (w * h),
    bboxW: maxX < 0 ? 0 : (maxX - minX + 1) / w,
    bboxH: maxY < 0 ? 0 : (maxY - minY + 1) / h,
    // 包围盒的**位置**（字标要居中 ⇒ 需要位置，光有宽高判不了）
    bboxMinX: minX, bboxMaxX: maxX, bboxMinY: minY, bboxMaxY: maxY,
    edgeMid: [
      alphaAt(img, cx, 0),
      alphaAt(img, 0, cy),
      alphaAt(img, w - 1, cy),
      alphaAt(img, cx, h - 1),
    ],
    minAxisLum: hasAxisInk ? axisMin : 0,
    maxAxisLum: hasAxisInk ? axisMax : 0,
    // ⚠️ 用**相对对比**而不是绝对亮度阈值：绝对阈值（比如"最暗像素 < 160"）
    // 在背景变深时会**静默失效** —— 实测用深玫红实心方块（亮度 105）冒充
    // 满版图标，绝对阈值版守卫全绿，对比度版判红。
    axisContrast: hasAxisInk ? axisMax - axisMin : 0,
    lumCenter: luminance(img, cx, cy),
    lumCorner: luminance(img, 0, 0),
    // 可见墨迹到画布中心的**最远半径**（按短边归一化）。
    //
    // 为什么需要它（2026-12-05 第四版图标引入）：
    //   自适应图标的**安全圆**（直径 66dp / 画布 108dp）是硬约束 —— 超出就会被
    //   启动器的圆形遮罩裁掉。之前没有这项指标，心形画大一点也测不出来
    //   （实测：手绘的心最远半径 34.1dp > 33dp ⇒ 会被裁掉一截，肉眼很难发现）。
    //   ⇒ 这项指标把"心有没有超出安全圆"变成机器判定。
    maxRadiusFrac: maxRadiusFrac(img),
  };
}

/**
 * 可见像素（alpha ≥ 16）到画布中心的最大距离，按短边归一化。
 *
 * 归一化后：自适应前景（108dp 画布）的 33dp 安全半径 = 33/108 ≈ 0.3056。
 */
export function maxRadiusFrac(img) {
  const w = img.width;
  const h = img.height;
  const cx = (w - 1) / 2;
  const cy = (h - 1) / 2;
  let maxR = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (alphaAt(img, x, y) >= 16) {
        const r = Math.hypot(x - cx, y - cy);
        if (r > maxR) maxR = r;
      }
    }
  }
  return maxR / Math.min(w, h);
}

/**
 * **墨迹连通块数量**（alpha ≥ minAlpha 的 4 邻域连通分量数）。
 *
 * 为什么需要它（2026-12-05 第五版字标引入）：
 *   "这是一张手写字标"没法用亮度/占比判定 —— 一坨白色实心块也能满足
 *   "不透明占比够、够亮、在安全圆内"。而**字标天然由几个互不相连的字形组成**
 *   （l / 心 / v / e），所以：
 *     · 连通块 ≥ 3 ⇒ 它确实是"几个字形"，不是一坨
 *     · 连通块 = 1（实心方块/圆块）⇒ 一定判红
 *   这条把"形状"从"看起来像"变成机器判定。
 */
export function inkComponents(img, minAlpha = 128) {
  const { width: w, height: h } = img;
  const seen = new Uint8Array(w * h);
  let count = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (seen[i] || alphaAt(img, x, y) < minAlpha) continue;
      count++;
      const stack = [i];
      seen[i] = 1;
      while (stack.length) {
        const k = stack.pop();
        const kx = k % w;
        const ky = (k - kx) / w;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = kx + dx;
          const ny = ky + dy;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          const ni = ny * w + nx;
          if (seen[ni] || alphaAt(img, nx, ny) < minAlpha) continue;
          seen[ni] = 1;
          stack.push(ni);
        }
      }
    }
  }
  return count;
}

