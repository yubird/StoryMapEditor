/**
 * @file 正規化した座標で陸と海の骨格を抽選し、海岸線の細かな凹凸を加える。
 * @see [ワールド地形生成](../../../../docs/specs/L5/editor.world-terrain.md)
 */
import { noise, hills } from './noise.ts';
import type { Landform } from './presets.ts';

type Sample = (min: number, max: number) => number;
interface Ellipse {
  x: number;
  y: number;
  r: number;
  ratio: number;
  c: number;
  s: number;
}
export interface Shape {
  turn: number;
  cells: Uint8Array;
  cape?: ReturnType<typeof drawCape>;
  basinCenter?: number;
}

/**
 * 地形一つ分の抽選を独立させる。
 * @param seed 抽選用の種
 * @returns 範囲を指定して順に抽選する関数
 */
function sampler(seed: number): Sample {
  let index = 0;
  /**
   * 指定範囲から値を一つ取り出す。
   * @param min 下限
   * @param max 上限
   * @returns 抽選結果
   */
  return function sample(min, max) {
    return min + (max - min) * 0.5 * (1 + noise(++index, 157, seed));
  };
}

/**
 * 折れ曲がった半島の付け根、曲がりと岬の位置を抽選する。
 * @param rand 抽選関数
 * @param standalone 付け根が図面の端まで続くか
 * @returns 陸地と断面の検査で共用する形状
 */
function drawCape(rand: Sample, standalone: boolean) {
  const dir = rand(0, 1) < 0.5 ? -1 : 1;
  const center = 0.5 - dir * rand(0.025, 0.205);
  const lean = rand(-0.125, 0.06);
  const knee = rand(0.686, 0.791);
  const length = rand(0.318, 0.412);
  const tip = rand(Math.max(0.61, knee - 0.14), knee + 0.12);
  const width = rand(0.079, 0.123);
  const root = rand(0.145, 0.215);
  const arc = rand(-0.074, 0.047);
  const hook = rand(-0.06, 0.062);
  if (!standalone) {
    return { dir, center, lean, knee, length, tip, width, root, arc, hook };
  }
  const base = 0.5 - dir * rand(0.04, 0.13);
  const wideRoot = rand(0.235, 0.323);
  const wideCape = rand(0.113, 0.157);
  const bend = rand(0.648, 0.763);
  return {
    dir,
    arc,
    hook,
    center: base,
    root: wideRoot,
    width: wideCape,
    knee: bend,
    tip: rand(bend - 0.13, bend + 0.095),
    length: rand(0.32, 0.414),
    lean: rand(-0.115, 0.05),
  };
}

/**
 * 外周に近づくほど輪郭を内側へ絞る。補正開始位置で傾きが急変しないよう二乗する。
 * @param distance 辺からの距離（辺に垂直な方向の図面全幅を1とする）
 * @param reach 補正を始める距離
 * @returns 輪郭の判定に加える距離
 */
function rimOffset(distance: number, reach: number): number {
  return Math.max(0, reach - distance) ** 2 * 20;
}

/**
 * 調べる点が付け根から伸びる台形か、横に折れて先細りになる岬に入るかを調べる。
 * @param x 沖への距離
 * @param y 海岸に沿う位置
 * @param p 半島の条件
 * @returns 半島の内側か
 */
function onCape(x: number, y: number, p: ReturnType<typeof drawCape>): boolean {
  const across = (y - p.center) * p.dir;
  const t = Math.max(0, Math.min(1, (x - 0.28) / (p.knee - 0.28)));
  const offset = across - p.lean * t - p.arc * 4 * t * (1 - t);
  const width = p.root + (p.width - p.root) * t;
  if (x <= p.knee && offset >= -width && offset <= width) {
    return true;
  }
  const f = (across - p.lean) / p.length;
  if (f < -p.width / p.length || f > 1) {
    return false;
  }
  const axis = p.knee + (p.tip - p.knee + p.hook * 4 * (1 - f)) * Math.max(0, f);
  const outside = f < 0 ? p.width + f * p.length : p.width * (1 - f);
  return x >= axis - p.width * (1 - f) && x <= axis + outside;
}

/**
 * 大陸の海岸を断面ごとに求める。
 * @param seed 大陸の各雛形で共通の種
 * @param count 断面数
 * @param rand 大陸用の抽選関数
 * @returns 海岸までの奥行き
 */
function shoreline(seed: number, count: number, rand: Sample): Float64Array {
  const offset = rand(0.29, 0.39);
  const phase = rand(0, Math.PI * 2);
  const coast = new Float64Array(count);
  for (let i = 0; i < count; i++) {
    const y = (i + 0.5) / count;
    const depth = offset + 0.057 * Math.sin(phase + 6.28 * y);
    const edge = 0.102 * hills(depth * 3.9, y * 3.9, seed) + 0.033 * hills(depth * 13, y * 13, seed + 16);
    coast[i] = Math.max(0.17, Math.min(0.53, depth + edge));
  }
  return coast;
}

/**
 * 楕円の内側を正とする値を求める。
 * @param x 横位置
 * @param y 縦位置
 * @param b 中心、半径と回転
 * @returns 輪郭からの距離の目安
 */
function ellipse(x: number, y: number, b: Ellipse): number {
  const u = x - b.x;
  const v = y - b.y;
  return b.r - Math.hypot(u * b.c + v * b.s, (-u * b.s + v * b.c) / b.ratio);
}

/**
 * 島や湖の核を楕円の重なりで作る。
 * @param recipe 地形の定義
 * @param rand 抽選関数
 * @returns 配置した楕円
 */
function ellipses(recipe: Landform, rand: Sample): Ellipse[] {
  const blobs: Ellipse[] = [];
  /**
   * 楕円の中心・半径と向きを記録する。
   * @param x 横位置
   * @param y 縦位置
   * @param r 半径
   * @param ratio 短径の比
   * @returns なし
   */
  function add(x: number, y: number, r: number, ratio: number): void {
    const angle = rand(0, Math.PI);
    blobs.push({ x, y, r, ratio, c: Math.cos(angle), s: Math.sin(angle) });
  }
  if (recipe.kind === 'mainland' && recipe.feature === 'offshore') {
    const count = Math.floor(rand(2, 6));
    for (let i = 0; i < count; i++) {
      const radius = rand(0.062, 0.14);
      add(rand(0.55, 0.93 - radius), (i + rand(0.3, 0.7)) / count, radius, rand(0.57, 1));
    }
  } else if (recipe.kind === 'single') {
    const x = rand(0.464, 0.536);
    const y = rand(0.464, 0.536);
    add(x, y, rand(0.434, 0.478), rand(0.72, 0.97));
    const lobes = Math.floor(rand(2, 5));
    for (let j = 0; j < lobes; j++) {
      const angle = rand(0, 2 * Math.PI);
      const distance = rand(0.25, 0.34);
      add(x + distance * Math.cos(angle), y + distance * Math.sin(angle), rand(0.12, 0.19), rand(0.62, 1));
    }
  } else if (recipe.kind === 'islands') {
    const amount = Math.floor(rand(recipe.count[0], recipe.count[1] + 1));
    if (recipe.dominant) {
      add(rand(0.36, 0.64), rand(0.36, 0.64), rand(0.255, 0.345), rand(0.71, 0.99));
    }
    for (let k = 0; k < amount; k++) {
      let radius = recipe.dominant ? rand(0.052, 0.096) : rand(0.1, 0.18);
      for (let t = 0; t < 100; t++) {
        const margin = 0.035 + radius;
        const x = rand(margin, 1 - margin);
        const y = rand(margin, 1 - margin);
        let fits = true;
        for (const b of blobs) {
          if (Math.hypot(b.x - x, b.y - y) < b.r + radius + 0.025) {
            fits = false;
          }
        }
        if (fits) {
          add(x, y, radius, rand(0.58, 1));
          break;
        }
        if (t % 20 === 19) {
          radius *= 0.9;
        }
      }
    }
  } else if (recipe.kind === 'basin') {
    const x = recipe.open ? rand(0.36, 0.45) : rand(0.425, 0.575);
    const y = rand(0.41, 0.59);
    add(x, y, rand(0.275, 0.35), rand(0.67, 0.98));
    for (let j = 0; j < 3; j++) {
      const a = rand(0, Math.PI * 2);
      const r = rand(0.14, 0.24);
      add(x + r * Math.cos(a), y + r * Math.sin(a), rand(0.1, 0.19), rand(0.65, 1));
    }
  }
  return blobs;
}

/**
 * 骨格を決め、図面の縦横それぞれの比率に従ってセルを判定する。
 * @param cols 列数
 * @param rows 行数
 * @param recipe 地形定義
 * @param worldSeed 全体シード
 * @param attempt 同じ地形内での試行番号
 * @returns 陸を1とするセル配列と、検査用の骨格
 */
export function sampleShape(cols: number, rows: number, recipe: Landform, worldSeed: number, attempt: number): Shape {
  const cells = new Uint8Array(cols * rows);
  if (recipe.kind === 'inland') {
    return { turn: 0, cells: cells.fill(1) };
  }
  const seed = worldSeed + recipe.salt * 104729 + attempt * 1000003;
  const rand = sampler(seed);
  const base = sampler(worldSeed + 72019);
  const rotation = Math.floor(rand(0, 4));
  const rough = rand(0.85, 1.35);
  const turn = recipe.kind === 'mainland' ? Math.floor(base(0, 4)) : rotation;
  const coast = recipe.kind === 'mainland' ? shoreline(worldSeed + 33901, turn % 2 ? cols : rows, base) : null;
  const cape =
    recipe.kind === 'peninsula' || (recipe.kind === 'mainland' && recipe.feature === 'cape')
      ? drawCape(rand, recipe.kind === 'peninsula')
      : undefined;
  const blobs = ellipses(recipe, rand);
  const basin =
    recipe.kind === 'basin'
      ? { core: blobs[0], mouth: rand(0.025, 0.053), bend: rand(-0.13, 0.13), seaEdge: rand(0.84, 0.89) }
      : null;
  const passage =
    recipe.kind === 'passage'
      ? {
          center: rand(0.38, 0.62),
          neck: rand(0.32, 0.68),
          width: rand(0.032, 0.084),
          bend: rand(-0.28, 0.28),
          phase: rand(0, Math.PI * 2),
          flare: rand(0.36, 0.64),
        }
      : null;
  for (let i = 0; i < cells.length; i++) {
    const a = ((i % cols) + 0.5) / cols;
    const b = (Math.floor(i / cols) + 0.5) / rows;
    const x = turn === 0 ? a : turn === 1 ? b : turn === 2 ? 1 - a : 1 - b;
    const y = turn === 0 ? b : turn === 1 ? 1 - a : turn === 2 ? 1 - b : a;
    const edge = coast ? coast[Math.floor(y * coast.length)] : 0;
    if (recipe.kind === 'mainland' && recipe.feature === 'coast') {
      cells[i] = Number(x < edge + 0.36);
      continue;
    }
    const u = x + 0.085 * rough * hills(x * 3.7, y * 3.7, seed + 131);
    const v = y + 0.085 * rough * hills(x * 3.7, y * 3.7, seed + 331);
    const jitter = rough * (0.034 * hills(x * 9, y * 9, seed + 531) + 0.029 * hills(x * 4.8, y * 4.8, seed + 601));
    const border = Math.min(a, b, 1 - a, 1 - b);
    let value = -1;
    for (const blob of blobs) {
      value = Math.max(value, ellipse(u, v, blob));
    }
    if (cape) {
      const standalone = recipe.kind === 'peninsula';
      const dx = standalone ? 0.56 * (u - x) + 0.58 * jitter : 0.49 * (u - x) + 0.47 * jitter;
      const dy = standalone ? 0.61 * (v - y) - 0.48 * jitter : 0.49 * (v - y) - 0.37 * jitter;
      const root = standalone ? 0.22 * Math.max(0, 1 - x / cape.knee) : 0;
      // 付け根以外の三辺で岬を絞る。補正の境界にも変形の半分を使い、岸の凹凸を残す。
      const side = y + dy * 0.5;
      const along = x + root + dx + rimOffset(1 - x - dx * 0.5, 0.05);
      const across = y + dy + rimOffset(1 - side, 0.05) - rimOffset(side, 0.05);
      cells[i] = Number(x < edge || onCape(along, across, cape));
    } else if (recipe.kind === 'mainland') {
      // 大陸との海は残し、沖の島は図面の外まで続いてよい。
      cells[i] = Number(x < edge || (x > edge + 0.025 && value + jitter > 0));
    } else if (recipe.kind === 'islands' || recipe.kind === 'single') {
      // 島を囲む海は輪郭を徐々に絞って確保し、外周に届いた候補は連結検査で除く。
      const rim = rimOffset(border, recipe.kind === 'single' ? 0.105 : 0.07);
      cells[i] = Number(value + jitter > rim);
    } else if (recipe.kind === 'basin' && basin) {
      const { core, bend, seaEdge, mouth } = basin;
      const d = Math.min(1, Math.max(0, (x - core.x) / (0.88 - core.x)));
      const line = core.y + bend * d + 0.044 * Math.sin(d * 6) + 0.26 * (v - y);
      const exit =
        recipe.open &&
        (u + jitter * 0.5 + rimOffset(1 - x, 0.05) > seaEdge ||
          (x >= core.x && Math.abs(y - line) < Math.max(0.022, mouth + 0.35 * jitter)));
      // 奥の水域だけを陸で囲む。岸が平らにならないよう、補正の境界にも凹凸を残す。
      const lake =
        value + jitter > rimOffset(border + jitter * 0.6, 0.1) &&
        (!recipe.open || x < 0.72 + 0.02 * noise(1, y * 12, seed + 505));
      cells[i] = Number(!(exit || lake));
    } else if (recipe.kind === 'passage' && passage) {
      const center = passage.center + passage.bend * (y - 0.5) + 0.064 * Math.sin(6.3 * y + passage.phase);
      const width = passage.width + passage.flare * (y - passage.neck) ** 2;
      const inner = Math.abs(u - center) < Math.max(0.025, width + jitter);
      cells[i] = Number(recipe.invert ? inner : !inner);
    }
  }
  return { cells, turn, cape, basinCenter: basin?.core.x };
}
