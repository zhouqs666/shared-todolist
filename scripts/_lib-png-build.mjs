/**
 * 造 PNG 的小工具（零依赖）—— 给 `_lib-png.mjs` 的单元测试与守卫反例测试用。
 *
 * ⚠️ **刻意不依赖 `_lib-png.mjs`**：被测代码不能同时给测试提供"标准答案"，
 * 否则测的是"解码器和自己一致"，不是"解码器和规范一致"。
 * 这里按 PNG 规范手写 chunk + CRC + zlib 压缩。
 */
import { deflateSync } from 'node:zlib';

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
    t[n] = c >>> 0;
  }
  return t;
})();

export function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  let c = 0xFFFFFFFF;
  for (const b of td) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE((c ^ 0xFFFFFFFF) >>> 0);
  return Buffer.concat([len, td, crc]);
}

export const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/**
 * 造一张 PNG。
 * @param {number} w
 * @param {number} h
 * @param {(x:number,y:number)=>number[]} pixel 返回该点的通道值数组
 * @param {object} opts { colorType, bitDepth, interlace, extraChunks }
 */
export function makePng(w, h, pixel, opts = {}) {
  const colorType = opts.colorType ?? 6;
  const bitDepth = opts.bitDepth ?? 8;
  const channels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[colorType];
  if (!channels) throw new Error(`不支持的 colorType ${colorType}`);
  const bytesPerSample = bitDepth === 16 ? 2 : 1;
  const stride = w * channels * bytesPerSample;

  const raw = Buffer.alloc(h * (1 + stride));
  for (let y = 0; y < h; y++) {
    raw[y * (1 + stride)] = 0; // filter: none
    for (let x = 0; x < w; x++) {
      const vals = pixel(x, y);
      let i = y * (1 + stride) + 1 + x * channels * bytesPerSample;
      for (let c = 0; c < channels; c++) {
        if (bitDepth === 16) { raw.writeUInt16BE(vals[c] & 0xffff, i); i += 2; }
        else { raw[i++] = vals[c] & 0xff; }
      }
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = bitDepth;
  ihdr[9] = colorType;
  ihdr[10] = 0; ihdr[11] = 0;
  ihdr[12] = opts.interlace ?? 0;

  const chunks = [PNG_SIGNATURE, pngChunk('IHDR', ihdr)];
  if (opts.extraChunks) for (const [type, data] of opts.extraChunks) chunks.push(pngChunk(type, data));
  // truncateRows: 只把前 N 行压进 IDAT ⇒ 解压出来的数据**比需要的少**，
  // 但 zlib 流本身是完整的 ⇒ 专门用来测解码器自己的"数据不足"检查
  // （直接砍文件尾会先被 inflate 的 "unexpected end of file" 拦掉，测不到那一层）。
  const payload = opts.truncateRows ? raw.subarray(0, opts.truncateRows * (1 + stride)) : raw;
  chunks.push(pngChunk('IDAT', deflateSync(payload)));
  chunks.push(pngChunk('IEND', Buffer.alloc(0)));
  return Buffer.concat(chunks);
}
