import assert from 'node:assert/strict';
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { cpus } from 'node:os';
import { fileURLToPath } from 'node:url';
import { createPackageZip, PackageZip } from '../../../src/features/persistence/package-zip.ts';
import { restoreDrawingTiles, saveDrawingTiles } from '../../../src/features/persistence/work-tiles.ts';
import { decodeTilePng, encodeTilePng } from '../../../src/features/persistence/tile-png.ts';
import { PAINTS } from '../../../src/models/map.ts';
import { cell, key } from '../../../src/utils/grid.ts';

const output = new URL('../../../output/work_20261221_route-search-review/', import.meta.url);
const path = 'regions/benchmark';
const base = 'tiles/' + path + '/';
const dimensions = { cols: 80, rows: 48, division: 4 };
const width = dimensions.cols * 4, height = dimensions.rows * 4, size = 128;
const columns = Math.ceil(width / size);
const repeat = Number(process.argv[2] ?? 12);
assert.ok(Number.isSafeInteger(repeat) && repeat >= 1 && repeat <= 100, '反復回数は1〜100');
const decoder = new TextDecoder();

/** 川、橋、街道と林を配置する。疎な図面では右下を含む空タイルを残す。@param dense 密な図面か @returns 塗り */
function terrain(dense) {
  const paint = {};
  for (let y = 0; y < height; y++) {
    const river = 127 + Math.round(9 * Math.sin(y / 26));
    for (let x = 0; x < width; x++) {
      let value;
      if (dense) value = (x - 225) ** 2 + (y - 64) ** 2 < 48 ** 2 ? 'forest' : 'earth';
      if (x < 72 && y < 55 && (x - 36) ** 2 + (y - 29) ** 2 < 21 ** 2) value = 'forest';
      if (dense && (x % 40 < 2 || y % 40 < 2)) value = 'street';
      if (Math.abs(x - river) < 6) value = 'water';
      if (y >= 70 && y < 74) value = 'road';
      if (x >= 60 && x < 63 && y < 100) value = 'street';
      if (value) paint[key(x, y)] = value;
    }
  }
  return paint;
}

/** 本体と同じ目録・PNGと、目録を圧縮した部分ZIPを作る。@param name 条件名 @param paint 初期状態 @returns メモリ上のZIP */
async function fixture(name, paint) {
  const files = new Map();
  await saveDrawingTiles(files, path, { paint }, dimensions, 'region');
  const folder = new URL(name + '/', output);
  await mkdir(new URL(base + 'terrain/', folder), { recursive: true });
  for (const [file, bytes] of files) await writeFile(new URL(file, folder), bytes);
  const archive = new URL('tiles.zip', folder);
  await writeFile(archive, new Uint8Array(await (await createPackageZip(files, true, true)).arrayBuffer()));
  return new Blob([await readFile(archive)]);
}

/** 既存の読み込み処理で座標キーの辞書を得る。@param zip 開いたZIP @returns 塗り */
async function readPaint(zip) {
  const drawing = {};
  await restoreDrawingTiles(zip.read.bind(zip), path, drawing, dimensions, 'region');
  return drawing.paint;
}

/** 文字列キーの編集モデル。@param paint 地形辞書 @returns 編集・道路抽出・保存処理 */
function strings(paint) {
  return {
    /** 地形を読む。@param x 列 @param y 行 @returns 地形または未塗り */
    get(x, y) { return paint[key(x, y)]; },
    /** 地形を更新する。@param x 列 @param y 行 @param value 地形または未塗り @returns 変更前の地形 */
    change(x, y, value) {
      const at = key(x, y);
      return this.changeKey(at, value);
    },
    /** 作成済みの座標キーで更新する。@param at 座標キー @param value 地形または未塗り @returns 変更前の地形 */
    changeKey(at, value) {
      const before = paint[at];
      if (before !== value) {
        if (value) paint[at] = value;
        else delete paint[at];
      }
      return before;
    },
    /** 実際のWorker入力と同じ形式で列挙する。@param なし @returns 道路キー列 */
    roads() {
      const roads = [];
      for (const [at, material] of Object.entries(paint)) {
        if (material === 'road' || material === 'street') roads.push(at);
      }
      return roads;
    },
    /** 本体の処理で前回のタイルを更新する。@param files 元ファイルの複製 @returns なし */
    async save(files) { await saveDrawingTiles(files, path, { paint }, dimensions, 'region'); }
  };
}

/** 生成した整列済みタイル専用の試作。@param zip 開いたZIP @param batch 同時に展開する枚数 @returns 編集・道路抽出・保存処理 */
async function numeric(zip, batch) {
  const index = JSON.parse(decoder.decode(await zip.read(base + 'index.json')));
  const { terrain } = index.layers;
  const { palette, tiles } = terrain;
  const ids = new Map();
  for (const [i, material] of palette.entries()) ids.set(material ?? undefined, i);
  const blocks = new Map();
  let lastId = 0;

  /** 座標をブロック番号に変換する。@param x 列 @param y 行 @returns 番号 */
  function block(x, y) { return Math.floor(y / size) * columns + Math.floor(x / size); }

  /** 1枚を展開する。@param tile 位置・寸法 @returns 画素と位置 */
  async function unpack(tile) {
    const { x, y, width: w, height: h, tileId } = tile;
    assert.ok(x % size === 0 && y % size === 0 && w === Math.min(width - x, size) && h === Math.min(height - y, size));
    const bytes = await zip.read(base + 'terrain/' + tileId + '.png');
    return { tile, pixels: await decodeTilePng(bytes, w, h, palette.length), dirty: false };
  }
  for (let i = 0; i < tiles.length; i += batch) {
    for (const entry of await Promise.all(tiles.slice(i, i + batch).map(unpack))) {
      const { x, y, tileId } = entry.tile;
      blocks.set(block(x, y), entry);
      lastId = Math.max(lastId, tileId);
    }
  }
  return {
    /** 地形を読む。@param x 列 @param y 行 @returns 地形または未塗り */
    get(x, y) {
      const entry = blocks.get(block(x, y));
      if (!entry) return undefined;
      const { tile, pixels } = entry;
      return palette[pixels[(y - tile.y) * tile.width + x - tile.x]] ?? undefined;
    },
    /** 作成済みの座標キーを展開して更新する。@param at 座標キー @param value 地形または未塗り @returns 変更前の地形 */
    changeKey(at, value) {
      const { x, y } = cell(at);
      return this.change(x, y, value);
    },
    /** 空ブロックは初めて塗るときに確保する。@param x 列 @param y 行 @param value 地形または未塗り @returns 変更前の地形 */
    change(x, y, value) {
      const slot = block(x, y);
      let entry = blocks.get(slot);
      if (!entry) {
        if (!value) return;
        const left = x - x % size, top = y - y % size;
        const tile = { x: left, y: top, width: Math.min(size, width - left), height: Math.min(size, height - top), tileId: ++lastId };
        entry = { tile, pixels: new Uint8Array(tile.width * tile.height), dirty: true };
        blocks.set(slot, entry);
      }
      const { tile, pixels } = entry;
      const at = (y - tile.y) * tile.width + x - tile.x;
      const id = ids.get(value);
      if (id === undefined) throw new Error('パレット外の地形 ' + value);
      const before = pixels[at];
      if (before !== id) { pixels[at] = id; entry.dirty = true; }
      return palette[before] ?? undefined;
    },
    /** 数値で道路を判定してWorker用のキーを作る。@param なし @returns 道路キー列 */
    roads() {
      const roads = [], road = ids.get('road'), street = ids.get('street');
      for (const { tile, pixels } of blocks.values()) {
        for (let i = 0; i < pixels.length; i++) {
          if (pixels[i] === road || pixels[i] === street) {
            roads.push(key(tile.x + i % tile.width, tile.y + Math.floor(i / tile.width)));
          }
        }
      }
      return roads;
    },
    /** 更新対象のPNGと目録を書き出す。@param files 元ファイルの複製 @returns なし */
    async save(files) {
      const colors = [];
      for (const material of palette) colors.push(material ? PAINTS[material].color : '#000000');
      terrain.tiles = [];
      for (const { tile, pixels, dirty } of blocks.values()) {
        const file = base + 'terrain/' + tile.tileId + '.png';
        if (dirty) {
          if (!pixels.some(Boolean)) { files.delete(file); continue; }
          files.set(file, await encodeTilePng(tile.width, tile.height, pixels, colors));
        }
        terrain.tiles.push(tile);
      }
      files.set(base + 'index.json', new TextEncoder().encode(JSON.stringify(index)));
    }
  };
}

/** 境界と右下端を含む固定の編集列を作る。@param なし @returns 工程別の変更列 */
function edits() {
  const draw = [], erase = [];
  for (let y = 112; y < 144; y++) {
    for (let x = 96; x < 288; x++) draw.push([x, y, 'street']);
  }
  for (let y = 176; y < height; y++) {
    for (let x = 304; x < width; x++) draw.push([x, y, 'road']);
  }
  for (let y = 120; y < 136; y++) {
    for (let x = 112; x < 272; x++) erase.push([x, y, undefined]);
  }
  return { draw, erase };
}
const { draw, erase } = edits();
const keyed = [];
for (const [x, y, value] of [...draw, ...erase]) keyed.push([key(x, y), value]);

/** ブラシが既にキーを作った場合の塗りと消去。@param model 対象 @returns 復元用の変更列 */
function editKeys(model) {
  const undo = [];
  for (const [at, value] of keyed) {
    const before = model.changeKey(at, value);
    if (before !== value) undo.push([at, before]);
  }
  return undo;
}

/** 各セルの元の地形を記録しながら編集する。@param model 対象 @param changes 重複座標のない変更列 @returns 復元用の変更列 */
function edit(model, changes) {
  const undo = [];
  for (const [x, y, value] of changes) {
    const before = model.change(x, y, value);
    if (before === value) continue;
    undo.push([x, y, before]);
  }
  return undo;
}

/** 全セルを比較するための表現を得る。@param model 対象 @returns 行優先の地形列 */
function snapshot(model) {
  const result = [];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) result.push(model.get(x, y));
  }
  return result;
}

/** ディスク入出力と検証を計測外にして1回分を実行する。@param archive 元ZIP @param mode 参照方式 @param expected 初回照合用の期待値 @returns 工程別時間と道路数 */
async function run(archive, mode, expected) {
  const start = performance.now();
  const zip = await PackageZip.open(archive);
  const model = mode === 'keys' ? strings(await readPaint(zip)) : await numeric(zip, mode === 'tiles' ? 1 : 4);
  const read = performance.now() - start;
  if (expected) assert.deepEqual(snapshot(model), expected.initial);
  const before = performance.now();
  const undoDraw = edit(model, draw);
  const middle = performance.now();
  const undoErase = edit(model, erase);
  const after = performance.now();
  const roads = model.roads();
  const extracted = performance.now();
  const files = new Map();
  for (const file of zip.names()) files.set(file, await zip.read(file));
  const saveStart = performance.now();
  await model.save(files);
  const saved = await createPackageZip(files, true, true);
  const save = performance.now() - saveStart;
  const fresh = mode === 'keys' ? strings(await readPaint(zip)) : await numeric(zip, 1);
  const keyStart = performance.now();
  const keyUndo = editKeys(fresh);
  const keyEdit = performance.now() - keyStart;
  assert.equal(keyUndo.length, undoDraw.length + undoErase.length);
  if (expected) {
    assert.deepEqual(snapshot(fresh), expected.edited);
    assert.deepEqual(snapshot(model), expected.edited);
    assert.deepEqual(roads.sort(), expected.roads);
    const restored = await readPaint(await PackageZip.open(saved));
    assert.deepEqual(restored, expected.paint);
    const redoErase = edit(model, undoErase);
    assert.deepEqual(snapshot(model), expected.drawn);
    const redoDraw = edit(model, undoDraw);
    assert.deepEqual(snapshot(model), expected.initial);
    edit(model, redoDraw);
    edit(model, redoErase);
    assert.deepEqual(snapshot(model), expected.edited);
  }
  return { read, draw: middle - before, erase: after - middle, keyEdit, roads: extracted - after, save, roadCount: roads.length };
}

/** 生成元に変更を直接適用し、比較用の期待値を計算する。@param initial 初期の塗り @returns 各段階の地形と道路 */
function reference(initial) {
  const paint = { ...initial };
  const model = strings(paint);
  const original = snapshot(model);
  for (const [x, y, value] of draw) paint[key(x, y)] = value;
  const drawn = snapshot(model);
  for (const [x, y] of erase) delete paint[key(x, y)];
  return { initial: original, drawn, paint, edited: snapshot(model), roads: model.roads().sort() };
}

/** 中央値を算出する。@param values ミリ秒の配列 @returns 中央値 */
function median(values) {
  values.sort(/** 数値を昇順に並べる。@param a 左 @param b 右 @returns 差 */ (a, b) => a - b);
  const mid = Math.floor(values.length / 2);
  return (values[mid] + values[values.length - 1 - mid]) / 2;
}

const modes = ['keys', 'tiles', 'tiles4'];
const results = { node: process.version, cpu: cpus()[0].model, platform: process.platform, arch: process.arch,
  date: new Date().toISOString(), repeat, width, height, draw: draw.length, erase: erase.length, cases: {} };
const report = ['# 地形タイルの比較', '',
  results.date + ' / ' + results.node + ' / ' + results.cpu,
  '', '時間は各方式' + repeat + '回の中央値（ms）。keys は座標文字列、tiles は数値タイル、tiles4 は4枚ずつ並行展開。', '',
  '塗り・消去はXY数値入力。文字列入力は同じ2操作の合計で、キーの生成は含めない。保存はタイル部分のみ。', '',
  '| 図面 | 方式 | 読込 | 塗り | 消去 | 文字列入力 | 道路抽出 | 保存 |', '| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |'];
for (const name of ['dense', 'sparse']) {
  const paint = terrain(name === 'dense');
  const archive = await fixture(name, paint);
  const expected = reference(paint);
  const stats = results.cases[name] = {
    painted: Object.keys(paint).length, png: [...(await PackageZip.open(archive)).names()].length - 1,
    zipBytes: archive.size, roads: expected.roads.length, samples: [], medianMs: {}
  };
  for (const mode of modes) {
    await run(archive, mode, expected);
    await run(archive, mode);
  }
  console.log(name, stats.png, 'PNG /', stats.painted, 'painted /', stats.roads, 'roads / verified');
  for (let i = 0; i < repeat; i++) {
    for (let j = 0; j < modes.length; j++) {
      const mode = modes[(i + j) % modes.length];
      const sample = await run(archive, mode);
      assert.equal(sample.roadCount, stats.roads);
      stats.samples.push({ round: i + 1, mode, ...sample });
    }
  }
  for (const mode of modes) {
    const summary = stats.medianMs[mode] = {};
    const row = [name, mode];
    for (const field of ['read', 'draw', 'erase', 'keyEdit', 'roads', 'save']) {
      const values = [];
      for (const sample of stats.samples) if (sample.mode === mode) values.push(sample[field]);
      summary[field] = median(values);
      row.push(summary[field].toFixed(3));
    }
    report.push('| ' + row.join(' | ') + ' |');
  }
}
await writeFile(new URL('results.json', output), JSON.stringify(results, null, 2) + '\n');
await writeFile(new URL('report.md', output), report.join('\n') + '\n');
console.log(report.join('\n'), '\n', fileURLToPath(output));
