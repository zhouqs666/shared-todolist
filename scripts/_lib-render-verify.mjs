/**
 * 渲染产物的落盘校验（生成脚本与测试共用）。
 *
 * ⚠️ 为什么单独抽出来：**Chrome 的退出码不可信**。
 * 目标目录不存在、目录只读、profile 被锁住时，Chrome 依然 `exit 0`，
 * 但**一个字节都没写**。只看退出码 ⇒ 脚本报"全部生成成功"，
 * 而磁盘上还是旧图标 —— 恰好是这套体系要消灭的那种漂移，
 * 而且生成脚本与检查脚本会**互相掩护**（一个说成功了，另一个看像素全对）。
 *
 * 判据：**产物本身**才是判据，退出码只是必要条件。
 */
import { existsSync, readFileSync, statSync } from 'node:fs';

const PNG_SIGNATURE = 0x89504e47;

/**
 * 校验渲染产物真的落盘了，且是尺寸正确的 PNG。
 * @param {string} file 产物路径
 * @param {number} expectW 期望宽
 * @param {number} expectH 期望高
 */
export function assertProduct(file, expectW, expectH) {
  if (!existsSync(file)) {
    throw new Error('渲染器没有产出文件（Chrome 退出码不可信：目录不存在/只读/profile 被锁时它照样 exit 0）');
  }
  const size = statSync(file).size;
  if (!size) throw new Error('产物是空文件');

  const buf = readFileSync(file);
  if (buf.length < 24 || buf.readUInt32BE(0) !== PNG_SIGNATURE) {
    throw new Error('产物不是合法 PNG（可能被写坏了）');
  }
  const w = buf.readUInt32BE(16), h = buf.readUInt32BE(20);
  if (w !== expectW || h !== expectH) {
    throw new Error(`产物尺寸 ${w}×${h}，期望 ${expectW}×${expectH}（可能被截到一半）`);
  }
  return true;
}
