/**
 * @file 地形の抽選と起伏に使う滑らかな乱数を座標とシードから再現する。
 * @see [ワールド地形生成](../../../../docs/specs/L5/editor.world-terrain.md)
 */
/**
 * 格子の乱数を滑らかにつなぐ。
 * @param x 横位置
 * @param y 縦位置
 * @param seed 乱数の種
 * @returns -1〜1の揺らぎ
 */
export function noise(x: number, y: number, seed: number): number {
  const a = Math.floor(x);
  const b = Math.floor(y);
  let u = x - a;
  let v = y - b;
  u = u * u * (3 - 2 * u);
  v = v * v * (3 - 2 * v);
  /**
   * 格子点の値を計算する。
   * @param i 列
   * @param j 行
   * @returns 乱数値
   */
  function point(i: number, j: number): number {
    let z = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(seed, 1597334677);
    z = Math.imul(z ^ (z >>> 16), 0x7feb352d);
    z = Math.imul(z ^ (z >>> 15), 0x846ca68b);
    return (z ^ (z >>> 16)) / 2147483648;
  }
  return (
    (1 - v) * ((1 - u) * point(a, b) + u * point(a + 1, b)) + v * ((1 - u) * point(a, b + 1) + u * point(a + 1, b + 1))
  );
}
/**
 * 粗い起伏と細かな凹凸を重ねる。
 * @param x 横位置
 * @param y 縦位置
 * @param seed 乱数の種
 * @returns 合成値
 */
export function hills(x: number, y: number, seed: number): number {
  let value = 0;
  let weight = 1;
  for (let k = 0; k < 6; k++) {
    value += weight * noise(x, y, seed + k);
    const next = 1.71 * x - 1.13 * y;
    y = 1.13 * x + 1.71 * y;
    x = next;
    weight *= 0.54;
  }
  return value;
}
