/**
 * 极简 PNG 解码器（零依赖，纯 Node）
 *
 * 为什么要自己解 PNG：图标资源的一致性检查需要**像素级**判断
 * （「这枚 Android 图标到底是不是透明底」「心心位置是不是实心」），
 * 而项目里没有图像库、也不打算为此引入依赖（AGENTS.md 附二：原生 HTML/CSS/JS，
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
    } else if (type === 'IDAT') {
      idat.push(data);
    } else if (type === 'IEND') {
      break;
    }
    pos += 12 + len;
  }

  if (bitDepth !== 8) throw new Error(`不支持的位深 ${bitDepth}（只支持 8）`);
  if (interlace !== 0) throw new Error('不支持隔行 PNG');
  const channels = { 0: 1, 2: 3, 4: 2, 6: 4 }[colorType];
  if (!channels) throw new Error(`不支持的 colorType ${colorType}`);

  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * channels;
  const out = Buffer.alloc(height * stride);

  let p = 0;
  for (let y = 0; y < height; y++) {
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
