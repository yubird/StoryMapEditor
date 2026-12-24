/**
 * 同じ寸法・色違いでも木目や塗りむらの位置を再現する。
 * @param seed 初期値
 * @returns 乱数の生成関数
 */
export function materialRandom(seed: number): () => number {
  /**
   * 次の値を求める。
   * @param なし
   * @returns 0以上1未満の値
   */
  function next(): number {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  }
  return next;
}

/**
 * 板や塗り面の陰影を定義する。
 * @param id 参照名
 * @param axis 色の変化方向
 * @param stops 位置・色・不透明度
 * @returns SVGのグラデーション
 */
export function grad(id: string, axis: 'x' | 'y', stops: [number, string, number?][]): string {
  let def = `<linearGradient id="${id}" x2="${axis === 'x' ? 1 : 0}" y2="${axis === 'y' ? 1 : 0}">`;
  for (const [offset, color, opacity = 1] of stops) {
    def += `<stop offset="${offset}" stop-color="${color}" stop-opacity="${opacity}"/>`;
  }
  return def + '</linearGradient>';
}
