/**
 * @file 海岸からの距離と起伏から流出先と集水量を決め、植生に使う水分を計算する。
 * @see [ワールド地形生成](../../../../docs/specs/L5/editor.world-terrain.md)
 */
import { hills } from './noise.ts';
import { MATERIAL } from './presets.ts';

// 水分補正は小数第2位まで保持し、スライダー1段分の小さな差を残す。
export const MOISTURE_SCALE = 100;

/**
 * 上下左右を1、斜めを√2として最も近い水域までの距離を往復走査で近似する。
 * @param cols 列数
 * @param land 陸が1のセル配列
 * @returns 陸地の面積と水域までの距離
 */
function coastDistance(cols: number, land: Uint8Array) {
  const distance = new Float32Array(land.length);
  let area = 0;
  for (let p = 0; p < land.length; p++) {
    if (land[p]) {
      area++;
      distance[p] = Infinity;
    }
  }
  // 往路は左と上の3セル、復路は右と下の3セルを参照する。
  for (const step of [1, -1]) {
    const start = step === 1 ? 0 : land.length - 1;
    for (let p = start; p >= 0 && p < land.length; p += step) {
      if (!land[p]) {
        continue;
      }
      const x = p % cols;
      const previous = p - step * cols;
      let d = distance[p];
      if (x - step >= 0 && x - step < cols) {
        d = Math.min(d, distance[p - step] + 1);
      }
      if (previous >= 0 && previous < land.length) {
        d = Math.min(d, distance[previous] + 1);
        if (x > 0) {
          d = Math.min(d, distance[previous - 1] + Math.SQRT2);
        }
        if (x + 1 < cols) {
          d = Math.min(d, distance[previous + 1] + Math.SQRT2);
        }
      }
      distance[p] = d;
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
    // 海岸平野の奥行きに緩やかな凹凸をつけ、海に近いほど勾配を緩める。
    let slope = 1;
    if (distance[p] < short * 0.06) {
      const variation = hills(24 * x, 24 * y, seed + 63);
      const width = short * Math.max(0.02, Math.min(0.06, 0.04 + 0.014 * variation));
      const t = Math.min(1, distance[p] / width);
      slope = t * t * (3 - 2 * t);
    }
    height[p] = 0.01 + slope * Math.max(0.01, raw);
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
    // 外周と水際は登録済み。対角方向も含めて内陸のくぼみをたどる。
    const x = p % cols;
    for (let row = p - cols; row <= p + cols; row += cols) {
      if (row < 0 || row >= size) {
        continue;
      }
      const first = x ? row - 1 : row;
      const last = x + 1 < cols ? row + 1 : row;
      for (let q = first; q <= last; q++) {
        if (land[q] && down[q] === -2) {
          push(q, p);
        }
      }
    }
  }
  // 岸と外周以外は必ず8近傍を持つ。低い順に処理済みなので逆順で支流の分も集まる。
  const steps = [-1, 1, -cols, cols, -cols - 1, -cols + 1, cols - 1, cols + 1];
  for (let j = used - 1; j >= 0; j--) {
    const p = order[j];
    if (down[p] < 0) {
      continue;
    }
    // 比高を移動距離で割り、斜めに偏らず最も急な下りへ流す。
    let steepest = 0;
    for (let k = 0; k < steps.length; k++) {
      const q = p + steps[k];
      const gradient = (level[p] - level[q]) * (k < 4 ? 1 : Math.SQRT1_2);
      if (land[q] && gradient > steepest) {
        steepest = gradient;
        down[p] = q;
      }
    }
    flow[down[p]] += flow[p];
  }
  return { flow, down };
}

/**
 * 合流で増えた水分を強い地点から順に周囲の陸へ伝える。平地では遠くまで届き、尾根を越えにくい。
 * @param cols 列数
 * @param height 標高
 * @param flow セルごとの集水量
 * @returns 基準の湿潤度に加える水分
 */
export function moisture(cols: number, height: Float32Array, flow: Uint32Array): Uint8Array {
  const near = new Uint8Array(height.length);
  const short = Math.min(cols, height.length / cols);
  // 大きな図面では短い並行流を弱め、まとまった流れには広い平地を潤す余地を持たせる。
  const scale = Math.max(1, (short / 256) ** 0.4);
  const threshold = Math.max(64, short / 4);
  const buckets: number[][] = [];
  const maximum = 48;
  for (let i = 0; i <= maximum; i++) {
    buckets.push([]);
  }
  for (let p = 0; p < flow.length; p++) {
    if (flow[p] < threshold) {
      continue;
    }
    const water = Math.min(maximum, Math.round(23 + 4 * Math.log2(flow[p] / threshold)));
    near[p] = water;
    buckets[water].push(p);
  }
  // 水分が必ず1以上減るので、確定した地点を再探索する必要はない。
  for (let water = maximum; water > 1; water--) {
    // 水量が多いほど距離による減衰を抑える。高い側への移動はさらに急速に減衰させる。
    const loss = (6 - 0.11 * (water - 20)) / scale;
    for (const p of buckets[water]) {
      if (near[p] !== water) {
        continue;
      }
      const x = p % cols;
      for (let row = p - cols; row <= p + cols; row += cols) {
        if (row < 0 || row >= flow.length) {
          continue;
        }
        const first = x ? row - 1 : row;
        const last = x + 1 < cols ? row + 1 : row;
        for (let q = first; q <= last; q++) {
          if (!flow[q] || near[q] >= water - 1) {
            continue;
          }
          const diagonal = q !== row && row !== p;
          // 角で接するだけの別の陸地へは水分を渡さない。
          if (diagonal && !flow[row] && !flow[p + (q - row)]) {
            continue;
          }
          const rise = height[q] - height[p];
          const step = diagonal ? Math.SQRT2 : 1;
          const next = water - Math.max(1, Math.round(loss * step + Math.abs(rise) * (rise > 0 ? 65 : 18)));
          if (next > near[q]) {
            near[q] = next;
            buckets[next].push(q);
          }
        }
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
