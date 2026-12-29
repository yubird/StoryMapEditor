/**
 * @file 海岸からの距離と起伏から流出先と集水量を決め、植生に使う水分を計算する。
 * @see [ワールド](../../../../docs/specs/L5/editor.world.md)
 */
import { hills } from './noise.ts';
import { MATERIAL } from './presets.ts';

// 水分補正は小数第2位まで保持し、スライダー1段分の小さな差を残す。
export const MOISTURE_SCALE = 100;

/**
 * 横と縦の往復で最も近い海・湖までのマンハッタン距離を求める。
 * @param cols 列数
 * @param land 陸が1のセル配列
 * @returns 陸地の面積と水域までの距離
 */
function coastDistance(cols: number, land: Uint8Array) {
  const distance = new Uint16Array(land.length);
  // 未到達値には図面内の最大距離より大きく、隣接セルで1を足しても収まる値を使う。
  const far = cols + land.length / cols;
  let area = 0;
  for (let p = 0; p < land.length; p++) {
    if (!land[p]) {
      continue;
    }
    area++;
    distance[p] = Math.min(far, p % cols ? distance[p - 1] + 1 : far, p >= cols ? distance[p - cols] + 1 : far);
  }
  for (let p = land.length - 1; p >= 0; p--) {
    if (!land[p]) {
      continue;
    }
    if (p % cols !== cols - 1) {
      distance[p] = Math.min(distance[p], distance[p + 1] + 1);
    }
    if (p + cols < land.length) {
      distance[p] = Math.min(distance[p], distance[p + cols] + 1);
    }
  }
  return { distance, area };
}

/**
 * 分水界を決める起伏と、山岳度から山の面積を決めるための標高順を作る。
 * @param cols 列数
 * @param land 陸が1のセル配列
 * @param seed 山並みの種
 * @returns セルごとの標高と陸地の標高の昇順配列
 */
export function elevation(cols: number, land: Uint8Array, seed: number) {
  const rows = land.length / cols;
  const short = Math.min(cols, rows);
  const { distance, area } = coastDistance(cols, land);
  const height = new Float32Array(land.length);
  const sorted = new Float32Array(area);
  let used = 0;
  for (let p = 0; p < land.length; p++) {
    if (!land[p]) {
      continue;
    }
    const x = ((p % cols) + 0.5) / cols;
    const y = (Math.floor(p / cols) + 0.5) / rows;
    const raw = 1.4 + 0.5 * hills(4 * x, 4 * y, seed + 8) + 0.44 * (1 - Math.abs(hills(7 * x, 7 * y, seed + 32)));
    const t = Math.min(1, distance[p] / (short * 0.036));
    height[p] = 0.01 + t * (2 - t) * Math.max(0.01, raw);
    sorted[used++] = height[p];
  }
  sorted.sort();
  return { height, sorted };
}

/**
 * 外周と岸辺から低い順にくぼみを埋めながら上流へ進み、逆順に集水する。
 * @param cols 列数
 * @param height 地形の標高
 * @param land 陸が1のセル配列
 * @returns 流出先（出口は-1、水域は-2）と各セルに集まる陸地の面積
 */
export function drainage(cols: number, height: Float32Array, land: Uint8Array) {
  const size = land.length;
  const heap = new Int32Array(size);
  const down = new Int32Array(size).fill(-2);
  const order = new Int32Array(size);
  const flow = new Uint32Array(size);
  const level = height.slice();
  let count = 0;
  let used = 0;
  /**
   * 未処理の地点を高さ順のヒープに加える。
   * @param p 追加する位置
   * @param parent 下流位置
   * @returns なし
   */
  function push(p: number, parent: number): void {
    if (down[p] !== -2) {
      return;
    }
    down[p] = parent;
    if (parent >= 0) {
      level[p] = Math.max(level[p], level[parent] + 0.0004 * (1 + (Math.imul(p ^ (p >>> 5), 1597334677) >>> 29)));
    }
    let j = count++;
    while (j) {
      const i = (j - 1) >> 1;
      if (level[heap[i]] <= level[p]) {
        break;
      }
      heap[j] = heap[i];
      j = i;
    }
    heap[j] = p;
  }
  for (let p = 0; p < size; p++) {
    if (!land[p]) {
      continue;
    }
    flow[p] = 1;
    const x = p % cols;
    if (
      !x ||
      x === cols - 1 ||
      p < cols ||
      p >= size - cols ||
      !land[p - 1] ||
      !land[p + 1] ||
      !land[p - cols] ||
      !land[p + cols]
    ) {
      push(p, -1);
    }
  }
  while (count) {
    const p = heap[0];
    const last = heap[--count];
    order[used++] = p;
    let i = 0;
    while (2 * i + 1 < count) {
      let j = 2 * i + 1;
      if (j + 1 < count && level[heap[j + 1]] < level[heap[j]]) {
        j++;
      }
      if (level[last] <= level[heap[j]]) {
        break;
      }
      heap[i] = heap[j];
      i = j;
    }
    heap[i] = last;
    if (p % cols && land[p - 1]) {
      push(p - 1, p);
    }
    if (p % cols !== cols - 1 && land[p + 1]) {
      push(p + 1, p);
    }
    if (p >= cols && land[p - cols]) {
      push(p - cols, p);
    }
    if (p < size - cols && land[p + cols]) {
      push(p + cols, p);
    }
  }
  for (let j = used - 1; j >= 0; j--) {
    const p = order[j];
    if (down[p] >= 0) {
      flow[down[p]] += flow[p];
    }
  }
  return { flow, down };
}
/**
 * 集水域が広いほど川筋の影響範囲を広げ、標高差で斜面への広がりを抑える。
 * @param cols 列数
 * @param height 標高
 * @param flow セルごとの集水量
 * @returns 基準の湿潤度に加える水分
 */
function moisture(cols: number, height: Float32Array, flow: Uint32Array): Uint8Array {
  const rows = height.length / cols;
  const near = new Uint8Array(height.length);
  for (let p = 0; p < flow.length; p++) {
    if (flow[p] < 64) {
      continue;
    }
    const x = p % cols;
    const y = Math.floor(p / cols);
    const strength = Math.min(1, Math.log2(flow[p] / 64) / 5);
    const radius = 4 + 6 * strength;
    for (let j = Math.max(0, Math.ceil(y - radius)); j <= Math.min(rows - 1, y + radius); j++) {
      for (let i = Math.max(0, Math.ceil(x - radius)); i <= Math.min(cols - 1, x + radius); i++) {
        const q = j * cols + i;
        if (!flow[q]) {
          continue;
        }
        const horizontal = 1 - Math.sqrt((x - i) ** 2 + (y - j) ** 2) / radius;
        if (horizontal <= 0) {
          continue;
        }
        const weight = horizontal * Math.exp(-Math.max(0, height[q] - height[p]) * 3);
        near[q] = Math.max(near[q], Math.round(Math.fround(weight * (23 + 20 * strength))));
      }
    }
  }
  return near;
}

/**
 * 山並みが同じ間は設定変更後も利用できる水分補正と乾燥時の素材を求める。
 * @param cols 列数
 * @param land 陸が1のセル配列
 * @param seed 全体シード
 * @param mountainSeed 山岳位置を変える種
 * @returns 標高、陸地の標高順、水分補正と乾いた土地の素材
 */
export function createRelief(cols: number, land: Uint8Array, seed: number, mountainSeed: number) {
  const rows = land.length / cols;
  const { height, sorted } = elevation(cols, land, seed + mountainSeed * 1000003);
  const { flow } = drainage(cols, height, land);
  const near = moisture(cols, height, flow);
  const dry = new Uint8Array(land.length);
  const bias = new Int16Array(land.length);
  for (let p = 0; p < land.length; p++) {
    if (!land[p]) {
      continue;
    }
    const x = p % cols;
    const y = Math.floor(p / cols);
    const woods = Math.fround(hills((8 * (x + 0.5)) / cols, (8 * (y + 0.5)) / rows, seed + 17));
    // 従来の四捨五入の境界で素材が変わるようにし、境界間の差も残す。
    const local = woods * 13 + 6 - 5 * height[p];
    bias[p] = Math.floor((local + 0.5) * MOISTURE_SCALE) + near[p] * MOISTURE_SCALE;
    if (hills((5 * x) / cols, (5 * y) / rows, seed + 102) <= 0.99) {
      dry[p] =
        hills((6 * x) / cols, (6 * y) / rows, seed + 70) + 0.8 * height[p] > 1.66 ? MATERIAL.gravel : MATERIAL.earth;
    }
  }
  return { height, sorted, bias, dry };
}
