/**
 * @file 同じ入力から同じワールド地形を生成し、変更した設定に関係する部分だけを再計算する。
 * @see [ワールド地形生成](../../../../docs/specs/L5/editor.world-terrain.md)
 */
import { worldCreationError, type WorldDocument } from '../model.ts';
import { generateOutline } from './outline.ts';
import { COVERS, DEFAULT_HUMIDITY, LANDFORMS, MATERIAL, type TerrainSettings } from './presets.ts';
import { createRelief, MOISTURE_SCALE } from './relief.ts';

type Relief = ReturnType<typeof createRelief>;
type Vegetation = NonNullable<(typeof COVERS)[keyof typeof COVERS]['vegetation']>;
interface Landscape {
  cols: number;
  rows: number;
  seed: number;
  landform: TerrainSettings['landform'];
  land: Uint8Array;
  relief?: { seed: number; data: Relief };
}

/**
 * ワールド作成条件と抽選・調整値を配列の確保前に検査する。
 * @param world 新規作成時の設定
 * @param settings 地形の生成条件
 * @returns なし
 */
function checkSettings(world: WorldDocument, settings: TerrainSettings): void {
  const error = worldCreationError(world.name, world.cols, world.rows, world.cellKilometers, world.wideWorldApproved);
  if (error) {
    throw new RangeError(error);
  }
  if (!Object.hasOwn(LANDFORMS, settings.landform) || !Object.hasOwn(COVERS, settings.cover)) {
    throw new RangeError('地形または素材のプリセットが不正です。');
  }
  for (const value of [settings.mountains, settings.humidity]) {
    if (!Number.isInteger(value) || value < 0 || value > 100) {
      throw new RangeError('山岳度と湿潤度は0〜100の整数で指定してください。');
    }
  }
  for (const seed of [settings.seed, settings.mountainSeed]) {
    if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) {
      throw new RangeError('地形のシードが不正です。');
    }
  }
}

/**
 * 陸地の上位0〜60%を山にする。同じ高さのセルが境界に並んでも山の総数を保つ。
 * @param sorted 陸地の標高の昇順配列
 * @param mountains 山岳度
 * @returns 境界標高とその高さから採用するセル数
 */
function mountainBoundary(sorted: Float32Array, mountains: number) {
  const count = Math.ceil((sorted.length * mountains * 6) / 1000);
  const start = sorted.length - count;
  const limit = sorted[start] ?? Infinity;
  let end = start;
  while (end < sorted.length && sorted[end] === limit) {
    end++;
  }
  return { limit, ties: end - start };
}

/**
 * 初期値を境に、素材ごとの乾燥側・湿潤側の範囲へそれぞれ線形に割り当てる。
 * @param humidity スライダーの値
 * @param range 湿潤度0と100で使う水分
 * @returns 地形補正と同じ単位の水分
 */
function baseMoisture(humidity: number, range: readonly [number, number]): number {
  const [low, high] = range;
  const center = DEFAULT_HUMIDITY;
  const value =
    humidity < center
      ? low + ((center - low) * humidity) / center
      : center + ((high - center) * (humidity - center)) / (100 - center);
  return Math.round(value * MOISTURE_SCALE);
}

/**
 * 地形の素材を決める。川筋そのものは水域として描かない。
 * @param land 陸地の位置
 * @param relief 起伏と水分
 * @param settings 生成設定
 * @param vegetation 草と森林の下限値と高地の砂利への補正
 * @returns 生成用パレットを参照する行優先のセル列
 */
function paint(land: Uint8Array, relief: Relief, settings: TerrainSettings, vegetation: Vegetation): Uint8Array {
  const { height, sorted, dry, bias } = relief;
  const boundary = mountainBoundary(sorted, settings.mountains);
  const base = baseMoisture(settings.humidity, vegetation.moistureRange);
  const forest = vegetation.forest * MOISTURE_SCALE - base;
  const grass = vegetation.grass * MOISTURE_SCALE - base;
  const cells = new Uint8Array(land.length);
  for (let p = 0; p < land.length; p++) {
    if (!land[p]) {
      cells[p] = MATERIAL.water;
      continue;
    }
    const h = height[p];
    if (h > boundary.limit || (h === boundary.limit && boundary.ties > 0)) {
      if (h === boundary.limit) {
        boundary.ties--;
      }
      cells[p] = MATERIAL.mountain;
      continue;
    }
    if (bias[p] >= forest) {
      cells[p] = MATERIAL.forest;
    } else if (bias[p] >= grass) {
      cells[p] = MATERIAL.grass;
    } else if (dry[p] === MATERIAL.earth && h > vegetation.gravelAbove) {
      cells[p] = MATERIAL.gravel;
    } else {
      cells[p] = dry[p];
    }
  }
  return cells;
}

/** 一つの生成画面で直近の輪郭と起伏を再利用する。 */
export class TerrainGenerator {
  private last?: Landscape;
  /**
   * ワールドの地形を生成する。セル数が同じなら縮尺は地形の判定に影響しない。
   * @param world 寸法・縮尺を含むワールド設定
   * @param settings 選択した雛形、素材と調整値
   * @returns 転送しても内部の再計算に影響しない生成用パレットのセル列
   */
  generate(world: WorldDocument, settings: TerrainSettings): Uint8Array {
    checkSettings(world, settings);
    const { cols, rows } = world;
    const { seed, landform, cover, mountainSeed } = settings;
    let current = this.last;
    if (
      !current ||
      current.cols !== cols ||
      current.rows !== rows ||
      current.seed !== seed ||
      current.landform !== landform
    ) {
      const land = generateOutline(cols, rows, LANDFORMS[landform], seed);
      current = { cols, rows, seed, landform, land };
    }
    const { land } = current;
    const { vegetation } = COVERS[cover];
    let result: Uint8Array;
    if (!vegetation) {
      result = new Uint8Array(land.length);
      for (let p = 0; p < land.length; p++) {
        if (!land[p]) {
          result[p] = MATERIAL.water;
        }
      }
    } else {
      if (current.relief?.seed !== mountainSeed) {
        const data = createRelief(cols, land, seed, mountainSeed);
        current.relief = { seed: mountainSeed, data };
      }
      result = paint(land, current.relief.data, settings, vegetation);
    }
    this.last = current;
    return result;
  }
}
