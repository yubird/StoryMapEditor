/**
 * @file ワールド地形の輪郭、集水と山岳・植生の独立した調整を確認する。
 * @see [ワールド地形生成](../../../docs/specs/L5/editor.world-terrain.md)
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { WorldDocument } from '../../../src/features/world/model.ts';
import { TerrainGenerator } from '../../../src/features/world/terrain/generator.ts';
import { generateOutline } from '../../../src/features/world/terrain/outline.ts';
import { TerrainPlan, measureTrial } from '../../../src/features/world/terrain/plan.ts';
import { LANDFORMS, MATERIAL, type TerrainSettings } from '../../../src/features/world/terrain/presets.ts';
import { drainage, elevation, moisture } from '../../../src/features/world/terrain/relief.ts';
import { WORLD_SCALES } from '../../../src/features/world/limits.ts';

const world: WorldDocument = {
  name: '試験',
  cols: 256,
  rows: 256,
  cellKilometers: 2,
  north: 'top',
  wideWorldApproved: false,
};
const settings: TerrainSettings = {
  seed: 42,
  mountainSeed: 0,
  landform: 'single',
  cover: 'grass',
  mountains: 30,
  humidity: 45,
};
const forms = Object.keys(LANDFORMS) as TerrainSettings['landform'][];

/** 上下左右の図面内の隣接位置を返す。@param p セル位置 @param cols 列数 @param size 全セル数 @returns 隣接位置 */
function neighbors(p: number, cols: number, size: number): number[] {
  const result: number[] = [];
  if (p % cols) {
    result.push(p - 1);
  }
  if (p % cols !== cols - 1) {
    result.push(p + 1);
  }
  if (p >= cols) {
    result.push(p - cols);
  }
  if (p + cols < size) {
    result.push(p + cols);
  }
  return result;
}

/** 完成した輪郭から陸と水のつながりを測る。@param cells 輪郭 @param cols 列数 @returns 水域・陸地それぞれの面積と接する辺 */
function areas(cells: Uint8Array, cols: number) {
  const seen = new Set<number>();
  const groups: { area: number; edges: number }[][] = [[], []];
  for (let p = 0; p < cells.length; p++) {
    if (seen.has(p)) {
      continue;
    }
    const pending = new Set([p]);
    let edges = 0;
    for (const q of pending) {
      seen.add(q);
      if (q % cols === 0) {
        edges |= 1;
      }
      if (q % cols === cols - 1) {
        edges |= 2;
      }
      if (q < cols) {
        edges |= 4;
      }
      if (q >= cells.length - cols) {
        edges |= 8;
      }
      for (const next of neighbors(q, cols, cells.length)) {
        if (cells[next] === cells[p]) {
          pending.add(next);
        }
      }
    }
    groups[cells[p]].push({ area: pending.size, edges });
  }
  return groups;
}

/** 指定した素材の面積を求める。@param cells 生成結果 @param id 素材番号 @returns セル数 */
function count(cells: Uint8Array, id: number): number {
  let total = 0;
  for (const cell of cells) {
    if (cell === id) {
      total++;
    }
  }
  return total;
}

test('12地形の面積と外周への接続を最小寸法と縦長・横長で守る', /** 変形と小島整理後の輪郭を確認する。@param なし @returns なし */ () => {
  assert.equal(forms.length, 12);
  const roots = new Set<number>();
  for (const [cols, rows] of [
    [64, 64],
    [128, 64],
    [64, 128],
  ]) {
    for (const seed of [42, 16, 817, 0, 1, 2]) {
      for (const id of forms) {
        const cells = generateOutline(cols, rows, LANDFORMS[id], seed);
        const [water, land] = areas(cells, cols);
        const total = cols * rows;
        const size = count(cells, 1);
        assert.equal(cells.length, total);
        if (id === 'inland') {
          assert.equal(size, total);
        } else if (id === 'channel' || id === 'bridge') {
          const [strip, sides] = id === 'channel' ? [water, land] : [land, water];
          assert.equal(strip.length, 1);
          assert.ok([3, 12].includes(strip[0].edges));
          assert.equal(sides.length, 2);
          for (const side of sides) {
            assert.ok(side.area >= total * 0.14);
          }
        } else {
          assert.equal(water.length, 1);
          if (id === 'single' || id === 'satellite' || id === 'archipelago') {
            let main = 0;
            for (const island of land) {
              assert.equal(island.edges, 0);
              main = Math.max(main, island.area);
            }
            if (id === 'single') {
              assert.ok(land.length <= 3 && main >= total * 0.43 && size - main <= total * 0.004);
            }
            if (id === 'satellite') {
              assert.ok(land.length >= 4 && land.length <= 7 && main >= size * 0.62);
            }
            if (id === 'archipelago') {
              assert.ok(land.length >= 5 && land.length <= 9 && main <= size * 0.47);
            }
          } else if (id === 'peninsula') {
            assert.equal(land.length, 1);
            assert.ok([1, 2, 4, 8].includes(land[0].edges));
            roots.add(land[0].edges);
          } else if (id === 'lake' || id === 'inlet') {
            assert.equal(land.length, 1);
            if (id === 'lake') {
              assert.equal(water[0].edges, 0);
              assert.ok(water[0].area > total * 0.15 && water[0].area < total * 0.49);
            } else {
              assert.ok([7, 11, 13, 14].includes(water[0].edges));
            }
          } else {
            assert.ok(id === 'offshore' ? land.length >= 3 && land.length <= 6 : land.length === 1);
            let mainland = 0;
            for (const part of land) {
              if (id === 'offshore' && (part.edges & water[0].edges) === part.edges) {
                continue;
              }
              if (part.edges) {
                mainland++;
                assert.ok(
                  [
                    [7, 11],
                    [11, 7],
                    [13, 14],
                    [14, 13],
                  ].some(
                    /** 陸と海が向かい合うか調べる。@param pair 辺の組 @returns 判定 */ pair =>
                      part.edges === pair[0] && water[0].edges === pair[1],
                  ),
                );
              }
            }
            assert.equal(mainland, 1);
          }
        }
      }
    }
  }
  assert.equal(roots.size, 4);
});

test('大陸と島々では沖の島が図面の四辺まで自然に続く', /** 以前は端の3セルが海になった例を各辺で調べる。@param なし @returns なし */ () => {
  const n = 128;
  for (const [seed, edge, start, step] of [
    [6, 1, 50 * n, 1],
    [48, 2, 84 * n + n - 1, -1],
    [11, 4, 76, n],
    [13, 8, (n - 1) * n + 75, -n],
  ]) {
    const cells = generateOutline(n, n, LANDFORMS.offshore, seed);
    const [water, land] = areas(cells, n);
    assert.equal(water.length, 1);
    assert.ok(land.length >= 3 && land.length <= 6);
    assert.ok(land.some(/** 大陸から離れた島を探す。@param part 陸地 @returns 指定の一辺だけに届くか */ part => part.edges === edge));
    for (let offset = 0; offset <= 3; offset++) {
      assert.equal(cells[start + offset * step], 1);
    }
  }
});

test('内海・大湖・半島・大陸と半島の岸が外周に沿って長い直線で切れない', /** 固定幅で切れていた岸とその周辺を調べる。@param なし @returns なし */ () => {
  for (const [id, seed, n] of [
    ['inlet', 24, 360],
    ['inlet', 61, 128],
    ['lake', 191, 128],
    ['peninsula', 35, 128],
    ['cape', 202, 128],
  ] as const) {
    const cells = generateOutline(n, n, LANDFORMS[id], seed);
    // 再抽選による向きの変化も考慮し、四辺から10%以内の縦横の岸を調べる。
    let longest = 0;
    for (const [start, along, inward] of [[0, 1, n], [n * (n - 1), 1, -n], [0, n, 1], [n - 1, n, -1]]) {
      for (let depth = 1; depth <= n * 0.1; depth++) {
        let run = 0;
        for (let i = 0; i < n; i++) {
          const p = start + depth * inward + i * along;
          run = cells[p] !== cells[p - inward] ? run + 1 : 0;
          longest = Math.max(longest, run);
        }
      }
    }
    // 旧版では最短でも128セル中12セル、内海の下岸は360セル中107セルが連続した。
    assert.ok(longest < n * 0.09, `${id} seed=${seed} 最長${longest}セル`);
  }
});

test('地形定義ごとに抽選し、条件を満たせないときは生成を中止する', /** 既存定義への影響を確認する。@param なし @returns なし */ () => {
  const original = generateOutline(64, 64, LANDFORMS.single, 42);
  const extra = { ...LANDFORMS.single, title: '追加の島', salt: 123 };
  assert.notDeepEqual(generateOutline(64, 64, extra, 42), original);
  assert.throws(
    /** 海の余地がない島を試す。@param なし @returns なし */ () => {
      generateOutline(64, 64, { ...extra, minArea: 1 }, 42);
    },
    /輪郭/,
  );
  assert.deepEqual(generateOutline(64, 64, LANDFORMS.single, 42), original);
});

test('陸の水は隣接セルを通って岸か外周に全量流出する', /** 川筋の循環、行またぎと水域への混入を検出する。@param なし @returns なし */ () => {
  for (const id of forms) {
    const land = generateOutline(96, 64, LANDFORMS[id], 42);
    const { height, sorted } = elevation(96, land, 42);
    if (id === 'inland') {
      assert.ok(sorted[0] > 0.019);
    }
    const { down, flow } = drainage(96, height, land);
    let out = 0;
    const incoming = new Uint32Array(land.length);
    for (let p = 0; p < land.length; p++) {
      if (!land[p]) {
        assert.equal(down[p], -2);
        assert.equal(flow[p], 0);
        continue;
      }
      const adjacent = neighbors(p, 96, land.length);
      if (down[p] === -1) {
        assert.ok(
          adjacent.length < 4 ||
            adjacent.some(/** 水域への接触を調べる。@param q 隣接位置 @returns 水域か */ q => !land[q]),
        );
        out += flow[p];
      } else {
        const q = down[p];
        assert.ok(q >= 0 && q < land.length && land[q]);
        assert.equal(Math.max(Math.abs(p % 96 - q % 96), Math.abs(Math.floor(p/96)-Math.floor(q/96))), 1);
        incoming[q] += flow[p];
        assert.ok(flow[down[p]] > flow[p]);
      }
    }
    assert.equal(out, count(land, 1));
    for (let p=0;p<land.length;p++) {
      assert.equal(flow[p], incoming[p] + land[p]);
    }
  }
});

test('水は斜めの距離も考慮し、最も勾配の急な下流へ合流する', /** 斜めが最も低い場合と最も急な場合を分ける。@param なし @returns なし */ () => {
  const cols = 9;
  const land = new Uint8Array(cols * cols).fill(1);
  const height = new Float32Array(land.length);
  const center = 4 * cols + 4;
  for (const across of [0.25, 1]) {
    for (let p=0;p<land.length;p++) {
      height[p] = 20 - Math.floor(p / cols) - across * (p % cols);
    }
    const {down} = drainage(cols,height,land);
    assert.equal(down[center], center + cols + (across === 1 ? 1 : 0));
  }
});

test('同じ平地では集水量が増すほど広く潤い、尾根と対岸への広がりは抑える', /** 合流前後に相当する集水量で水分の到達範囲を比べる。@param なし @returns なし */ () => {
  const cols = 65;
  const height = new Float32Array(cols * cols);
  const flow = new Uint32Array(height.length).fill(1);
  const center = 32 * cols + 32;
  flow[center] = 63;
  assert.ok(!moisture(cols,height,flow).some(Boolean));
  flow[center] = 64;
  const tributary = moisture(cols,height,flow);
  flow[center] = 4096;
  const main = moisture(cols,height,flow);
  assert.ok(tributary[center] > 0 && main[center] > tributary[center]);
  assert.equal(tributary[center+6],0);
  assert.ok(main[center+6] > 0);
  for(let y=0;y<cols;y++) {
    height[y*cols+35] = 1;
    flow[y*cols+29] = 0;
  }
  const valley = moisture(cols,height,flow);
  assert.ok(valley[center+2] > 0);
  assert.equal(valley[center+6],0);
  assert.equal(valley[center-6],0);
  flow.fill(0);
  flow[center] = 4096;
  flow[center+cols+1] = 1;
  assert.equal(moisture(cols,height,flow)[center+cols+1],0);
});

test('乾燥した大きな島の南岸に草を残しながら櫛状の縦筋を抑える', /** 南の海から内陸へ向けて細い草だけが並ぶ列を数える。@param なし @returns なし */ () => {
  const n = 1024;
  const cells = new TerrainGenerator().generate(
    { ...world, cols: n, rows: n },
    { ...settings, mountains: 51, humidity: 11 },
  );
  let coast = 0;
  let green = 0;
  let thin = 0;
  for (let x = 1; x < n - 1; x++) {
    let p = (n - 1) * n + x;
    while (p >= 0 && cells[p] === MATERIAL.water) {
      p -= n;
    }
    if (p < 0) {
      continue;
    }
    coast++;
    let streak = 0;
    let plants = false;
    for (let q = p; q >= 0 && q > p - n * 36 && cells[q] !== MATERIAL.water; q -= n) {
      if (cells[q] === MATERIAL.grass || cells[q] === MATERIAL.forest) {
        plants = true;
      }
      if (cells[q] === MATERIAL.grass && cells[q - 1] === MATERIAL.earth && cells[q + 1] === MATERIAL.earth) {
        streak++;
      }
    }
    if (plants) green++;
    if (streak >= 8) thin++;
  }
  assert.ok(green > coast * 0.1);
  assert.ok(thin < coast * 0.01);
});

test('水域のみでは山も塗らず、山岳位置を変えても海岸線と山の面積を保つ', /** 山の境界の同高セルと調整値の端を含めて比較する。@param なし @returns なし */ () => {
  const generator = new TerrainGenerator();
  for (const landform of forms) {
    const options = { ...settings, landform, seed: 817 };
    const water = generator.generate(world, { ...options, cover: 'water' });
    const area = count(water, 0);
    assert.equal(area + count(water, MATERIAL.water), water.length);
    if (landform === 'inland') {
      assert.equal(area, water.length);
    }
    for (const mountains of [0, 30, 100]) {
      const first = generator.generate(world, { ...options, mountains });
      const other = generator.generate(world, { ...options, mountains, mountainSeed: 1 });
      let changed = 0;
      for (let p = 0; p < water.length; p++) {
        assert.equal(first[p] === MATERIAL.water, water[p] !== 0);
        assert.equal(other[p] === MATERIAL.water, water[p] !== 0);
        if ((first[p] === MATERIAL.mountain) !== (other[p] === MATERIAL.mountain)) {
          changed++;
        }
      }
      if (mountains) {
        assert.ok(changed > 0);
      }
      assert.equal(count(first, MATERIAL.mountain), Math.ceil((area * mountains * 6) / 1000));
      assert.equal(count(other, MATERIAL.mountain), count(first, MATERIAL.mountain));
    }
  }
});

test('山並みで流路が変わり、川筋の周囲では乾いた設定でも緑が残る', /** 集水が植生に及ぼす影響を確認する。@param なし @returns なし */ () => {
  const land = generateOutline(world.cols, world.rows, LANDFORMS.single, settings.seed);
  const { height } = elevation(world.cols, land, settings.seed);
  const { flow, down } = drainage(world.cols, height, land);
  const other = elevation(world.cols, land, settings.seed + 1);
  assert.notDeepEqual(down, drainage(world.cols, other.height, land).down);
  const result = new TerrainGenerator().generate(world, { ...settings, mountains: 0, humidity: 20 });
  let stream = 0;
  let green = 0;
  let dryGreen = 0;
  for (let p = 0; p < flow.length; p++) {
    const plant = result[p] === MATERIAL.grass || result[p] === MATERIAL.forest;
    if (flow[p] >= 64) {
      stream++;
      if (plant) {
        green++;
      }
    } else if (plant) {
      dryGreen++;
    }
  }
  assert.ok(green > 0 && stream > 0);
  assert.ok(green / stream > dryGreen / (count(land, 1) - stream));
});

test('湿潤度と素材の変更では山と水域を保ち、平地の配分だけを変える', /** 素材ごとの傾向と湿潤度の両端を確認する。@param なし @returns なし */ () => {
  const generator = new TerrainGenerator();
  const base = generator.generate(world, settings);
  const plains = base.length - count(base, MATERIAL.water) - count(base, MATERIAL.mountain);
  for (const cover of ['forest', 'grass', 'dry'] as const) {
    const normal = generator.generate(world, { ...settings, cover });
    const target =
      cover === 'forest'
        ? count(normal, MATERIAL.forest)
        : cover === 'grass'
          ? count(normal, MATERIAL.grass)
          : count(normal, MATERIAL.earth) + count(normal, MATERIAL.gravel);
    assert.ok(target > plains / 2);
    const low = generator.generate(world, { ...settings, cover, humidity: 0 });
    const high = generator.generate(world, { ...settings, cover, humidity: 100 });
    for (const cells of [normal, low, high]) {
      for (let p = 0; p < cells.length; p++) {
        assert.equal(cells[p] === MATERIAL.water, base[p] === MATERIAL.water);
        assert.equal(cells[p] === MATERIAL.mountain, base[p] === MATERIAL.mountain);
      }
    }
    assert.ok(count(high, MATERIAL.forest) > count(low, MATERIAL.forest));
  }
});

test('縮尺の変更や転送、別の地形の生成を挟んでも同じ条件を再現する', /** 再利用時の配列の独立性と再計算を確認する。@param なし @returns なし */ () => {
  const generator = new TerrainGenerator();
  const base = generator.generate(world, settings);
  const expected = structuredClone(base, { transfer: [base.buffer] });
  for (const cellKilometers of WORLD_SCALES) {
    assert.deepEqual(generator.generate({ ...world, cellKilometers }, settings), expected);
  }
  for (const seed of [0, 0xffffffff]) {
    const next = { ...settings, seed, mountainSeed: 0xffffffff };
    for (const [cols, rows] of [
      [256, 256],
      [128, 64],
      [64, 128],
      [256, 256],
    ]) {
      const size = { ...world, cols, rows };
      assert.deepEqual(generator.generate(size, next), new TerrainGenerator().generate(size, next));
    }
  }
  assert.deepEqual(generator.generate(world, settings), expected);
});

test('ワールドの作成条件と生成パラメータの範囲外を拒否する', /** 広域の未承認や不正な設定を検出する。@param なし @returns なし */ () => {
  const generator = new TerrainGenerator();
  for (const invalid of [
    { cols: 63 },
    { rows: 2049 },
    { wideWorldApproved: true, cols: 4097 },
    { cellKilometers: 3 },
    { name: '' },
  ]) {
    assert.throws(
      /** 作成できない寸法や縮尺を渡す。@param なし @returns なし */ () => {
        generator.generate({ ...world, ...invalid } as WorldDocument, settings);
      },
      RangeError,
    );
  }
  for (const invalid of [
    { seed: -1 },
    { mountainSeed: 2 ** 32 },
    { humidity: 101 },
    { humidity: NaN },
    { mountains: -1 },
    { mountains: 2.5 },
    { landform: 'unknown' },
    { cover: 'constructor' },
  ]) {
    assert.throws(
      /** 不正な生成設定を渡す。@param なし @returns なし */ () => {
        generator.generate(world, { ...settings, ...invalid } as TerrainSettings);
      },
      RangeError,
    );
  }
});

test('各素材で湿潤度45の配分を保ち、高い湿潤度でも森林が段階的に増える', /** 同じ半島の湿潤度を変え、初期値と変化の方向を検証する。@param なし @returns なし */ () => {
  const generator = new TerrainGenerator();
  // 8方向の集水と平地への水分伝播を適用した半島、全体シード42、山岳位置0、山岳度30の森林と草のセル数。
  const original = { forest: [15876, 4413], grass: [5966, 13107], dry: [1380, 3996] };
  for (const cover of ['forest', 'grass', 'dry'] as const) {
    let forests = 0;
    let green = 0;
    for (let humidity = 0; humidity <= 100; humidity++) {
      const cells = generator.generate(world, { ...settings, cover, landform: 'peninsula', humidity });
      const trees = count(cells, MATERIAL.forest);
      const grass = count(cells, MATERIAL.grass);
      if (humidity === 45) assert.deepEqual([trees, grass], original[cover]);
      assert.ok(trees >= forests && trees + grass >= green);
      if (humidity > 45) assert.ok(trees > forests, cover + ' ' + humidity);
      forests = trees;
      green = trees + grass;
    }
  }
});

test('地域間の仮ルートは各縮尺で折れ線の総距離を徒歩時間に換算し、端点の移動と削除に追従する', /** 候補内の参照と計測を確認する。@param なし @returns なし */ () => {
  const plan = new TerrainPlan();
  const start = { x: 4.5, y: 2.5, name: '港', cols: 16, rows: 2048 };
  const end = { ...start, x: 12.5, y: 10.5, name: '王都' };
  const other = { ...start, x: 23.5, name: '村' };
  plan.add(start);
  assert.equal(plan.available({ x: 5.5, y: 2.5 }), false);
  assert.equal(plan.available({ x: 5.5, y: 3.5 }), true);
  assert.equal(plan.available(start, start), true);
  plan.add(end);
  plan.add(other);
  const route = { start, end, via: [{ x: 12.5, y: 2.5 }] };
  const onward = { start: end, end: other, via: [] };
  plan.routes.push(route, onward, { start: other, end: start, via: [] });
  for (const km of WORLD_SCALES) {
    assert.deepEqual(measureTrial(route, km), { meters: 16000 * km, minutes: 240 * km });
  }
  start.x += 2;
  assert.equal(measureTrial(route, 2).meters, 28000);
  assert.equal(measureTrial(plan.routes[2], 2).meters, 34000);
  route.via[0].y += 2;
  assert.equal(measureTrial(route, 2).meters, (Math.hypot(6, 2) + 6) * 2000);
  plan.remove(start);
  assert.deepEqual(plan.routes, [onward]);
  assert.deepEqual(plan.regions, [end, other]);
});

test('地域の配置数に上限を設けず、10件目の通知は再生成後にも繰り返さない', /** 通知は新規作成中に一度に限る。@param なし @returns なし */ () => {
  const plan = new TerrainPlan();
  for (let round = 0; round < 2; round++) {
    for (let i = 0; i < 100; i++) {
      assert.equal(plan.add({ x: i * 2 + 0.5, y: 0.5, name: String(i), cols: 128, rows: 128 }), round === 0 && i === 9);
    }
    assert.equal(plan.regions.length, 100);
    plan.clear();
    assert.equal(plan.regions.length, 0);
  }
});
