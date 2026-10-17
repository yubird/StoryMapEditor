import { rebuildRoomTopology } from './normalize-osafuneya.mts';
import { readFile, writeFile } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import { createDocument, addFacility } from '../../../src/features/map/document.ts';
import { createFloorplan, makeFixture } from '../../../src/features/floorplan/document.ts';
import { refreshPlanEntrances } from '../../../src/features/floorplan/entrances.ts';
import { FIXTURE_MATERIALS, type FixtureMaterialId } from '../../../src/features/floorplan/materials.ts';
import { parseDocument } from '../../../src/features/persistence/files.ts';
import { nearestEntrance } from '../../../src/features/placed-assets/entrances.ts';
import { validateObjects, type PlanObject } from '../../../src/features/placed-assets/objects.ts';
import { detectRoom, roomMatches } from '../../../src/features/floorplan/rooms.ts';
import type { Cell, CellKey, NameRange } from '../../../src/models/map.ts';
import type { PlanWall } from '../../../src/features/floorplan/model.ts';
import { bounds, cell, center, key, point, position, rectangle } from '../../../src/utils/grid.ts';

interface SourceCell { address: string; x: number; y: number; fill: number; color: string; text: string; rotation: number; merge?: string }
interface SourceRange { address: string; x: number; y: number; width: number; height: number; text: string; fill: number; rotation: number }
interface Source { source: string; sheet: string; cells: SourceCell[]; merges: SourceRange[]; fills: string[] }
const output = new URL('../output/osafune/', import.meta.url);
const source: Source = JSON.parse(await readFile(new URL('source-extracted.json', output), 'utf8'));
const SOURCE_ROWS = 103, METERS = .4, N = 4, PAD = 8;
const doc = createDocument(32, 32, 4); doc.name = '長船村（長船屋の試験移行・周辺はダミー）';
const facility = addFacility(doc, 10, 10); facility.id = 'osafuneya'; facility.name = '長船屋'; facility.appeared = true;
const plan = createFloorplan(doc, facility, false, 4); plan.id = 'osafuneya-1f'; plan.cols = 46; plan.rows = 69; plan.labels = []; plan.entrances = [];
facility.floorplan = plan;
const site = new Set<CellKey>(), sourceCells = new Map<string, SourceCell>(), assigned = new Map<string, string>();
const objects = new Map<string, SourceRange>(), fixtureRanges = new Map<string, SourceRange>();
let serial = 0;

/** 再実行時も安定する識別子を作る。@param prefix 要素分類 @returns ID */
function id(prefix: string): string { return `osafuneya:${prefix}:${++serial}`; }
/** 元シートの境界を0.25m格子へ丸める。@param value 元セル単位の座標 @returns 分割セル単位 */
function axis(value: number): number { return Math.round(value * METERS * N); }
/** 暁の間を含むDP〜DWの帯だけ計0.25m縮め、畳部分を十畳程度へ合わせる。@param value 元の列境界 @returns 補正後の分割セル座標 */
function axisX(value: number): number { return axis(value) - Math.max(0, Math.min(1, Math.round((value - 119) / 8))); }
/** 左が北の元座標を時計回りに回転して上が北へ変換する。@param x 元横位置 @param y 元縦位置 @returns 移行先座標 */
function transform(x: number, y: number): Cell { return { x: PAD + axis(SOURCE_ROWS) - axis(y), y: PAD + axisX(x) }; }
/** 元矩形を分割セル集合へ変換する。@param range 元矩形 @returns 移行先セル集合 */
function area(range: Pick<SourceRange, 'x' | 'y' | 'width' | 'height'>): CellKey[] {
  const a = transform(range.x, range.y + range.height), b = transform(range.x + range.width, range.y);
  return rectangle(a, { x: b.x - 1, y: b.y - 1 });
}
/** 元セル位置のキーを作る。@param x 元横位置 @param y 元縦位置 @returns キー */
function sourceKey(x: number, y: number): string { return `${x},${y}`; }
/** 文字セルが表す矩形を返す。@param c 文字セル @returns 結合範囲または1セル */
function rangeOf(c: SourceCell): SourceRange {
  for (const m of source.merges) if (m.x === c.x && m.y === c.y) return m;
  return { address: c.address, x: c.x, y: c.y, width: 1, height: 1, text: c.text, fill: c.fill, rotation: c.rotation };
}
/** 建具の語をアプリの素材へ対応させる。@param text 元名称 @returns 素材ID、建具以外なら未定義 */
function material(text: string): FixtureMaterialId | undefined {
  if (/門$/.test(text)) return 'wood-gate';
  if (/襖/.test(text)) return 'fusuma';
  if (/障子戸/.test(text)) return 'shoji-door';
  if (/木戸|蔵扉|^扉$|^表口$|^勝手口$/.test(text)) return 'wood-door';
  if (/格子|連子障子/.test(text)) return 'lattice-window';
  if (/高窓/.test(text)) return 'high-window';
  if (/下地窓/.test(text)) return 'low-base-window';
  if (/明障子/.test(text)) return 'full-shoji-window';
  return undefined;
}
/** 家具として移す名称かを判定する。@param text 元名称 @returns 家具か */
function isFurniture(text: string): boolean { return /^(机|姿見|箪笥|衣桁|書棚|棚|台|竈|窯|収納|受付)$/.test(text); }

for (const c of source.cells) {
  if (c.y >= SOURCE_ROWS) continue;
  sourceCells.set(sourceKey(c.x, c.y), c);
  if (c.text) {
    const range = rangeOf(c);
    if (material(c.text)) fixtureRanges.set(range.address, range);
    else if (isFurniture(c.text)) objects.set(range.address, range);
  }
}

// 水面のうち船溜まりを含む内側と口部までを敷地へ含める。川の余白は含めない。
for (const c of sourceCells.values()) {
  const values = area({ ...c, width: 1, height: 1 });
  const inside = c.y >= 5 && c.y <= 97 || c.y >= 98 && c.fill === 2 && c.x >= 83 && c.x <= 96;
  for (const at of values) {
    if (inside) site.add(at);
    if (c.fill === 2) plan.paint[at] = 'water';
    else if (c.fill === 5) plan.paint[at] = 'street';
    else if ([9, 10, 18, 19].includes(c.fill)) plan.paint[at] = 'stone';
    else if (c.fill === 12) plan.paint[at] = 'forest';
    else if (c.fill === 14) plan.floors[at] = 'tatami';
    else if ([15, 16, 17].includes(c.fill)) plan.floors[at] = 'wood';
    else if ([11, 20].includes(c.fill)) plan.floors[at] = 'earth';
    else if ([0, 8, 13].includes(c.fill) && inside) plan.floors[at] = 'wood';
  }
}
plan.site = [...site];

interface Segment { a: Cell; b: Cell; kind: PlanWall['kind'] }
const segments: Segment[] = [];
/** 元壁の連続した塗りから直線を追加する。@param values 壁セルの列または行 @param horizontal 横の連続か @returns なし */
function runs(values: SourceCell[], horizontal: boolean): void {
  let start: SourceCell | undefined, last: SourceCell | undefined;
  /** 直前までの連続区間を壁候補へ確定する。@param なし @returns なし */
  function finish(): void {
    if (!start || !last || start === last) return;
    const a = horizontal ? { x: start.x, y: start.y + .5 } : { x: start.x + .5, y: start.y };
    const b = horizontal ? { x: last.x + 1, y: last.y + .5 } : { x: last.x + .5, y: last.y + 1 };
    const outer = horizontal ? start.y === 5 || start.y === 97 : start.x === 0 || start.x === 160;
    segments.push({ a, b, kind: outer ? 'fence' : 'wall' });
  }
  for (const c of values) {
    if (c.fill !== 7) { finish(); start = undefined; last = undefined; continue; }
    if (!start) start = c; last = c;
  }
  finish();
}
for (let y = 0; y < SOURCE_ROWS; y++) { const values: SourceCell[] = []; for (let x = 0; x < 161; x++) values.push(sourceCells.get(sourceKey(x, y))!); runs(values, true); }
for (let x = 0; x < 161; x++) { const values: SourceCell[] = []; for (let y = 0; y < SOURCE_ROWS; y++) values.push(sourceCells.get(sourceKey(x, y))!); runs(values, false); }

const calibrations = [
  { name: '客間', body: { x: 148, y: 14, width: 7, height: 8 }, floor: [{ x: 148, y: 14, width: 7, height: 9 }], polygon: [[148, 14], [155, 14], [155, 23], [148, 23]], bounds: [147.5, 13.5, 155.5, 23.5], target: 6 },
  { name: '暁の間（客室）', body: { x: 119, y: 73, width: 8, height: 14 }, floor: [{ x: 119, y: 73, width: 8, height: 14 }, { x: 116, y: 80, width: 3, height: 7 }], polygon: [[119, 73], [127, 73], [127, 87], [116, 87], [116, 80], [119, 80]], bounds: [118.5, 72.5, 127.5, 87.5], target: 10 },
];

/** 基準室の色帯を壁厚と解釈せず、床範囲の境界へ壁を寄せる。@param segment 元壁候補 @returns 残す壁区間 */
function trimCalibration(segment: Segment): Segment[] {
  let pieces = [segment];
  for (const calibration of calibrations) {
    const [left, top, right, bottom] = calibration.bounds, next: Segment[] = [];
    for (const piece of pieces) {
      const horizontal = piece.a.y === piece.b.y, start = horizontal ? piece.a.x : piece.a.y, end = horizontal ? piece.b.x : piece.b.y;
      const cross = horizontal ? piece.a.y >= top && piece.a.y <= bottom : piece.a.x >= left && piece.a.x <= right;
      const from = horizontal ? left : top, to = horizontal ? right : bottom;
      if (!cross || end <= from || start >= to) { next.push(piece); continue; }
      if (start < from) next.push({ ...piece, b: horizontal ? { x: from, y: piece.b.y } : { x: piece.b.x, y: from } });
      if (end > to) next.push({ ...piece, a: horizontal ? { x: to, y: piece.a.y } : { x: piece.a.x, y: to } });
    }
    pieces = next;
  }
  return pieces;
}
/** 元座標の線分をネイティブ壁として追加する。@param a 始点 @param b 終点 @param kind 壁または塀 @returns 追加壁 */
function addWall(a: Cell, b: Cell, kind: PlanWall['kind'] = 'wall'): PlanWall {
  const p = transform(a.x, a.y), q = transform(b.x, b.y), wall: PlanWall = { id: id('wall'), kind, start: point(p.x, p.y, N), end: point(q.x, q.y, N) };
  if (p.x !== q.x || p.y !== q.y) plan.walls.push(wall); return wall;
}
for (const segment of segments) for (const piece of trimCalibration(segment)) addWall(piece.a, piece.b, piece.kind);

for (const calibration of calibrations) {
  for (let i = 0; i < calibration.polygon.length; i++) {
    const a = calibration.polygon[i], b = calibration.polygon[(i + 1) % calibration.polygon.length]; addWall({ x: a[0], y: a[1] }, { x: b[0], y: b[1] });
  }
  const cells = new Set<CellKey>(); for (const rect of calibration.floor) for (const at of area(rect)) cells.add(at);
  plan.rooms.push({ id: id('room'), name: calibration.name, cells: [...cells] });
}

/** 元建具を壁付きのネイティブ建具として配置する。@param range 元の帯状範囲 @returns なし */
function addSourceFixture(range: SourceRange): void {
  const materialId = material(range.text)!;
  let a: Cell, b: Cell;
  if (range.width >= range.height) { a = { x: range.x, y: range.y + range.height / 2 }; b = { x: range.x + range.width, y: a.y }; }
  else { a = { x: range.x + range.width / 2, y: range.y }; b = { x: a.x, y: range.y + range.height }; }
  if (range.address === 'ES14:EY14') { a.y = 14; b.y = 14; }
  if (range.address === 'EZ17:EZ20') { a.x = 155; b.x = 155; }
  if (range.address === 'DQ73:DV73') { a.y = 73; b.y = 73; }
  if (range.address === 'DP88:DW88') { a.y = 87; b.y = 87; }
  if (range.address === 'DO74:DO79') { a.x = 119; b.x = 119; }
  const p = transform(a.x, a.y), q = transform(b.x, b.y);
  let parent: PlanWall | undefined, offset = 0;
  for (const wall of plan.walls) {
    const s = { x: wall.start.X * N + wall.start.SX, y: wall.start.Y * N + wall.start.SY }, e = { x: wall.end.X * N + wall.end.SX, y: wall.end.Y * N + wall.end.SY };
    const length = Math.abs(e.x - s.x) + Math.abs(e.y - s.y), dx = Math.sign(e.x - s.x), dy = Math.sign(e.y - s.y);
    const t = (p.x - s.x) * dx + (p.y - s.y) * dy, u = (q.x - s.x) * dx + (q.y - s.y) * dy;
    if (p.x === s.x + dx * t && p.y === s.y + dy * t && q.x === s.x + dx * u && q.y === s.y + dy * u && t >= 0 && u > t && u <= length && (materialId === 'wood-gate' ? wall.kind === 'fence' : wall.kind === 'wall')) { parent = wall; offset = t; break; }
  }
  if (!parent) parent = addWall(a, b, materialId === 'wood-gate' ? 'fence' : 'wall');
  const info = FIXTURE_MATERIALS[materialId], fixture = makeFixture(parent, N, info.kind, offset, Math.abs(q.x - p.x) + Math.abs(q.y - p.y));
  fixture.id = id('fixture'); fixture.materialId = materialId; fixture.material = info.name; fixture.transparency = info.transparency;
  plan.fixtures.push(fixture); assigned.set(range.address, fixture.id);
}
for (const range of fixtureRanges.values()) addSourceFixture(range);

/** 元名称と範囲を編集可能な名前範囲として追加する。@param name 名称 @param cells 範囲 @param fontSize 文字サイズ @returns 追加ラベル */
function addLabel(name: string, cells: CellKey[], fontSize = 14): NameRange {
  const label = { id: id('label'), name: name.replaceAll('\n', ' '), cells, label: center(cells, N), fontSize }; plan.labels!.push(label); return label;
}
/** 元の家具領域を床付きのネイティブ家具へ変換する。@param range 元矩形 @returns なし */
function addObject(range: SourceRange): void {
  const cells = area(range), b = bounds(cells), color = range.fill === 16 ? '#663300' : range.fill === 17 ? '#e2a14a' : '#c9a674';
  const object: PlanObject = { id: id('object'), kind: 'furniture', name: range.text, color, writing: 'horizontal', origin: point(b.x, b.y, N), cells: [], brushed: false, label: center(cells, N), fontSize: 12 };
  for (const value of cells) { const at = cell(value); object.cells.push(key(at.x - b.x, at.y - b.y)); site.add(value); if (!plan.floors[value]) plan.floors[value] = 'wood'; delete plan.paint[value]; }
  plan.objects.push(object); assigned.set(range.address, object.id);
}
for (const range of objects.values()) addObject(range);
for (const c of sourceCells.values()) {
  if (!c.text) continue; const range = rangeOf(c);
  if (assigned.has(range.address)) continue;
  if (c.text === '客間' || c.text === '暁の間（客室）') { assigned.set(range.address, plan.rooms[c.text === '客間' ? 0 : 1].id); continue; }
  if (/^風呂$|脱衣所|洗い場|^厠$|手洗い/.test(c.text)) for (const at of area(range)) plan.floors[at] = 'stone';
  if (c.text === '焼き場') for (const at of area(range)) { delete plan.floors[at]; plan.paint[at] = 'earth'; }
  const name = c.text === '魔導牽引車用軌道' ? '魔導牽引車用軌道（単線2本）' : c.text;
  assigned.set(range.address, addLabel(name, area(range)).id);
}
addLabel('床の間', area({ x: 116, y: 80, width: 3, height: 7 }), 12);

// 軌道は乗客用の神通軌道とは別扱いの仮幅0.5m。元の二本の線を外側へ各0.5mずらす。
const rails = [
  { offset: -.5, path: [[3.5, 72], [3.5, 43.5], [9.5, 37.5], [47.5, 37.5], [52.5, 42.5], [88.5, 42.5], [92.5, 38.5], [92.5, 34]] },
  { offset: .5, path: [[7.5, 72], [7.5, 45.5], [11.5, 41.5], [46.5, 41.5], [51.5, 46.5], [90.5, 46.5], [96.5, 40.5], [96.5, 34]] },
];
/** 線分から点までの距離を求める。@param p 点 @param a 始点 @param b 終点 @returns 距離 */
function segmentDistance(p: Cell, a: Cell, b: Cell): number {
  const dx = b.x - a.x, dy = b.y - a.y, t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
}
for (const rail of rails) {
  const path: Cell[] = [];
  for (const [x, y] of rail.path) {
    const p = transform(x, y); path.push({ x: p.x - rail.offset * N, y: p.y + rail.offset * N });
  }
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i], half = 1;
    for (let y = Math.floor(Math.min(a.y, b.y) - half); y < Math.ceil(Math.max(a.y, b.y) + half); y++) for (let x = Math.floor(Math.min(a.x, b.x) - half); x < Math.ceil(Math.max(a.x, b.x) + half); x++) {
      if (segmentDistance({ x: x + .5, y: y + .5 }, a, b) <= half) { const at = key(x, y); plan.tracks[at] = { kind: 'single' }; if (!plan.paint[at]) plan.paint[at] = 'stone'; }
    }
  }
}

const dockCells: CellKey[] = []; for (const c of sourceCells.values()) if (c.fill === 19) dockCells.push(...area({ ...c, width: 1, height: 1 }));
if (dockCells.length) {
  const b = bounds(dockCells), object: PlanObject = { id: id('dock'), kind: 'landscape', name: '滑車・船溜まりの桟橋', color: '#7b7b7b', writing: 'horizontal', origin: point(b.x, b.y, N), cells: [], brushed: true, label: center(dockCells, N), fontSize: 12 };
  for (const value of dockCells) { const p = cell(value); object.cells.push(key(p.x - b.x, p.y - b.y)); site.add(value); plan.paint[value] = 'stone'; delete plan.floors[value]; }
  plan.objects.push(object);
  const labels: NameRange[] = []; for (const label of plan.labels!) if (label.name !== '滑車') labels.push(label); plan.labels = labels;
  assigned.set('BZ41:CC49', object.id);
}
plan.site = [...site];
const normalization = rebuildRoomTopology(plan, [...sourceCells.values()], [...fixtureRanges.values()], transform);
const roomAudit: Array<{ name: string; source: string; closed: boolean; areaM2: number | null; doors: number; missingFloorCells: number }> = [];
const floorFilled = normalization.floorFilled;
for (const c of sourceCells.values()) {
  if (!c.text || material(c.text) || isFurniture(c.text) || !/蔵|客間|客室|宿|女中|居間|居室|寝室|長太郎|喜次郎|澄|空き部屋|風呂|脱衣所|湯沸室|物置|厠|小屋|帳場|書院|仏間|廊下|土間/.test(c.text)) continue;
  const range = rangeOf(c), seed = transform(range.x + range.width / 2, range.y + range.height / 2);
  seed.x = Math.floor(seed.x); seed.y = Math.floor(seed.y);
  const found = detectRoom(plan, seed, false); let doors = 0;
  if (found) {
    for (const fixture of plan.fixtures) if (fixture.kind === 'door' || fixture.kind === 'gate') {
      const start = position(fixture.start, N), end = position(fixture.end, N), lo = Math.abs(start.x) + Math.abs(start.y), hi = Math.abs(end.x) + Math.abs(end.y);
      for (const portion of found.portions) if (portion.wallId === fixture.parentId && Math.min(hi, portion.end) > Math.max(lo, portion.start)) { doors++; break; }
    }
  }
  let missingFloorCells = 0; if (found) for (const at of found.cells) if (!plan.floors[at]) missingFloorCells++;
  roomAudit.push({ name: c.text, source: range.address, closed: !!found, areaM2: found ? found.cells.length / 16 : null, doors, missingFloorCells });
}
for (const audit of roomAudit) if (!audit.closed || !audit.doors || audit.missingFloorCells) throw new Error(`部屋の閉塞・入口・床検査に失敗: ${audit.name}`);
for (const room of plan.rooms) { const found = detectRoom(plan, cell(room.cells[0]), false); if (found) room.cells = found.cells; }
const walking = new Set<CellKey>(); for (const at of site) if (plan.floors[at] || plan.paint[at] && plan.paint[at] !== 'water') walking.add(at); plan.walkable = [...walking];

// 施設は間取りの敷地を2m格子で外包する。河川や周辺施設の位置は今回のダミー配置。
const siteBounds = bounds(plan.site), minimumX = Math.floor(siteBounds.x / 8), minimumY = Math.floor(siteBounds.y / 8), facilityCells = new Set<CellKey>();
for (const value of plan.site) { const p = cell(value); facilityCells.add(key(Math.floor(p.x / 8) - minimumX, Math.floor(p.y / 8) - minimumY)); }
facility.cells = [...facilityCells]; facility.brushed = true;
const footprint = bounds(facility.cells); facility.label = point(40 + footprint.width / 2, 40 + footprint.height / 2, 4); facility.fontSize = 20;
const entranceSource = [{ number: 1, x: 136, order: 2 }, { number: 2, x: 115, order: 1 }, { number: 3, x: 68, order: 0 }];
facility.entrances = [];
for (const entry of entranceSource) {
  facility.entrances.push(nearestEntrance(facility, 4, { x: footprint.width / 4, y: (PAD + axisX(entry.x) - minimumY * 8) / 32 }, 'right'));
  const at = transform(entry.x, 5);
  plan.entrances.push({ id: `osafuneya:entrance:${entry.number}`, number: entry.number as 1 | 2 | 3, side: 'right', order: entry.order, x: (siteBounds.x + siteBounds.width) / N, y: Math.round(at.y * 2) / (N * 2) });
}
refreshPlanEntrances(plan);
// 地域上の右側に街道、船溜まり側に水域を仮置きする。
for (let y = 28; y < 40 + footprint.height + 12; y++) for (let x = 40 + footprint.width; x < 44 + footprint.width; x++) doc.paint[key(x, y)] = 'road';
for (let y = 40; y < 40 + footprint.height; y++) for (let x = 30; x < 39; x++) doc.paint[key(x, y)] = 'water';
const dummyName = { id: 'dummy-road', name: '表通り（仮配置）', cells: rectangle({ x: 40 + footprint.width, y: 36 }, { x: 43 + footprint.width, y: 44 }), label: point(42 + footprint.width, 40, 4), fontSize: 14 }; doc.labels.push(dummyName);
const names = new Set<string>(); for (const object of plan.objects) if (object.kind === 'furniture') names.add(object.name); doc.objectNames.furniture = [...names]; doc.objectNames.landscape = ['滑車・船溜まりの桟橋'];

validateObjects(plan);
const verified = parseDocument(JSON.stringify(doc));
const checks = [];
for (const calibration of calibrations) {
  const body = area(calibration.body), tatami: CellKey[] = [];
  for (const at of body) if (plan.floors[at] === 'tatami') tatami.push(at);
  const room = plan.rooms[calibration.name === '客間' ? 0 : 1], matched = roomMatches(plan, room);
  const found = detectRoom(plan, cell(room.cells[0]));
  checks.push({ name: calibration.name, sourceReference: calibration.name === '客間' ? 'ES15:EY22' : 'DP74:DP87（畳領域の左端。全体はDP74:DW87）', targetTatami: calibration.target, tatamiFloorM2: tatami.length / 16, edoTatami: tatami.length / 16 / (0.88 * 1.76), kyoTatami: tatami.length / 16 / (0.955 * 1.91), registeredAreaM2: room.cells.length / 16, registeredRoomMatchesWalls: matched, detectedAreaM2: found ? found.cells.length / 16 : null });
}
await writeFile(new URL('osafune-osafuneya.storymap', output), gzipSync(JSON.stringify(verified)));
const report = {
  source: source.source, sheet: source.sheet, metersPerSourceCell: METERS, quarterMeterRounding: true,
  localScaleAdjustment: 'DP〜DWの列帯を計0.25m縮める。以降の列は同量だけ移動し、他の部屋の寸法を保つ。',
  rotation: 'clockwise 90 degrees (source left = north)', sourceCrop: 'A1:FE103',
  omitted: 'A104:FE157の川の余白（船溜まりの口部は残す）。DP29の梯子は接続先不明のため名称のみ。',
  rails: { widthMeters: .5, straightClearGapMeters: 2, kind: 'two independent single tracks', note: '牽引車用の幅は未指定のため仮採用。岡山城下の旅客用軌道幅を自動適用しない。' },
  regionalFacility: { cols: doc.cols, rows: doc.rows, cellMeters: 8, division: doc.division, areaM2: facility.cells.length * 4, boundsMeters: { width: footprint.width * 2, height: footprint.height * 2 }, rule: '間取りの敷地を地域の最小2m格子で外包する。周辺はダミー。' },
  floorplan: { cols: plan.cols, rows: plan.rows, siteAreaM2: plan.site.length / 16, siteBoundsMeters: { width: siteBounds.width / 4, height: siteBounds.height / 4 }, rooms: plan.rooms.length, labels: plan.labels?.length, objects: plan.objects.length, walls: plan.walls.length, fixtures: plan.fixtures.length, trackCells: Object.keys(plan.tracks).length },
  normalization, floorFilled, roomAudit, sourceLabels: [...sourceCells.values()].filter(hasText).length, mappedLabels: assigned.size, calibration: checks, mappings: [...assigned],
};
await writeFile(new URL('migration-report.json', output), JSON.stringify(report, null, 2));
/** 文字のあるセルだけを選ぶ。@param c 元セル @returns 文字を持つか */
function hasText(c: SourceCell): boolean { return !!c.text; }
console.log(JSON.stringify({ calibration: checks, siteArea: plan.site.length / 16, walls: plan.walls.length, fixtures: plan.fixtures.length, objects: plan.objects.length, output: new URL('osafune-osafuneya.storymap', output).pathname }, null, 2));
