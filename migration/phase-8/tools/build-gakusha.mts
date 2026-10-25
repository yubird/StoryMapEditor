import { setGakushaRailway } from './gakusha-railway.mts';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { gzipSync, gunzipSync } from 'node:zlib';
import { createDocument, addFacility } from '../../../src/features/map/document.ts';
import { createFloorplan, makeFixture } from '../../../src/features/floorplan/document.ts';
import { FIXTURE_MATERIALS, type FixtureMaterialId } from '../../../src/features/floorplan/materials.ts';
import { parseDocument } from '../../../src/features/persistence/files.ts';
import { detectRoom } from '../../../src/features/floorplan/rooms.ts';
import { validateObjects, type PlanObject } from '../../../src/features/placed-assets/objects.ts';
import { nearestEntrance } from '../../../src/features/placed-assets/entrances.ts';
import type { CellKey, Cell } from '../../../src/models/map.ts';
import type { PlanWall, FloorMaterial } from '../../../src/features/floorplan/model.ts';
import { bounds, cell, center, key, point, position, rectangle } from '../../../src/utils/grid.ts';

interface SourceCell { address: string; x: number; y: number; fill: number; color: string; text: string; rotation: number; borders: Record<string, string> }
interface Range { address: string; x: number; y: number; width: number; height: number; text: string; fill: number; rotation: number }
interface Source { cells: SourceCell[]; merges: Range[] }
const work = new URL('../work/okayama/', import.meta.url), output = new URL('../output/okayama/', import.meta.url);
const source: Source = JSON.parse(await readFile(new URL('source-extracted.json', work), 'utf8'));
const previous = JSON.parse(gunzipSync(await readFile(new URL('../output/osafune/長船村.storymap', import.meta.url))).toString());
let guestPlan: any, guestRoom: any;
for (const facility of previous.facilities) if (facility.name === '長船屋') { guestPlan = facility.floorplan; for (const room of guestPlan.rooms) if (room.name === '客間') guestRoom = room; }
let guestTatami = 0; for (const at of guestRoom.cells) if (guestPlan.floors[at] === 'tatami') guestTatami++;
const baselineM2 = guestTatami / guestPlan.division ** 2;
if (baselineM2 !== 9) throw new Error(`基準の畳面積が変わっています: ${baselineM2}`);
// 横9セル・縦6セルの畳を4m×2.25mへ換算する。各寮室で同じ幅を保つ。
const N = 4, PAD = 16, MX = 4 / 9, MY = .375, adjacent = [[-1, 0], [1, 0], [0, -1], [0, 1]];
const doc = createDocument(32, 32, 4); doc.name = '岡山城下（地域ダミー・学舎1F試験移行）';
const facility = addFacility(doc, 8, 8); facility.id = 'okayama-gakusha'; facility.name = '備前神通意学舎'; facility.appeared = true;
const plan = createFloorplan(doc, facility, false, N); facility.floorplan = plan; plan.id = 'okayama-gakusha-1f'; plan.cols = 90; plan.rows = 78; plan.labels = []; plan.entrances = [];
let serial = 0;
const cells = new Map<CellKey, SourceCell>(), merges = new Map<CellKey, Range>(), mapped = new Map<string, string>();
for (const c of source.cells) cells.set(key(c.x, c.y), c);
for (const range of source.merges) merges.set(key(range.x, range.y), range);
/** 安定した識別子を生成する。@param kind 要素種別 @returns ID */
function id(kind: string): string { return `gakusha:${kind}:${++serial}`; }
/** 元座標を0.25m格子へ写す。@param x 元列境界 @param y 元行境界 @returns 格子座標 */
function transform(x: number, y: number): Cell { return { x: PAD + Math.round(x * MX * N), y: PAD + Math.round(y * MY * N) }; }
/** 元矩形を移行先セルへ展開する。@param r 元矩形 @returns セル集合 */
function area(r: Pick<Range, 'x' | 'y' | 'width' | 'height'>): CellKey[] { const a = transform(r.x, r.y), b = transform(r.x + r.width, r.y + r.height); return rectangle(a, { x: b.x - 1, y: b.y - 1 }); }
/** 文字セルの結合範囲を取得する。@param c 文字セル @returns 範囲 */
function rangeOf(c: SourceCell): Range { return merges.get(key(c.x, c.y)) ?? { ...c, width: 1, height: 1 }; }
/** 建具名を素材へ対応させる。@param text 元名称 @returns 素材、対象外は未定義 */
function material(text: string): FixtureMaterialId | undefined {
  if (/鳥居門/.test(text)) return 'wood-gate';
  if (/襖/.test(text)) return 'fusuma';
  if (/障子戸/.test(text)) return 'shoji-door';
  if (/木戸|蔵扉|石戸|脇戸/.test(text)) return 'wood-door';
  if (/格子|連子障子/.test(text)) return 'lattice-window';
  if (/高窓/.test(text)) return 'high-window';
  if (/明障子/.test(text)) return 'full-shoji-window';
  if (/受渡窓|司書窓口|^受付$/.test(text)) return 'lattice-window';
  return undefined;
}
/** 家具として移す名称を判定する。@param text 元名称 @returns 家具か */
function furniture(text: string): boolean { return /^(机|卓|棚|書棚|下駄箱|収納|教卓|工作台|用具棚|工具棚|冶具棚|小箱箪笥|寝台|竈|台|寮監台)$/.test(text); }
/** 室名として扱う文字を判定する。@param text 元名称 @returns 室名か */
function roomName(text: string): boolean { return /の間|教室|専攻室|実習室|書庫|詰所|司書室|寮監宿|職員宿|食堂|医務室|工作室|社務所|社殿|蔵$|物置|資材小屋|鶏小屋|湯沸室|^風呂$|^脱衣所$|^厠$|門役|払出所/.test(text); }
const fixtures: Range[] = [], blocked = new Set<CellKey>();
for (const c of source.cells) if (c.text && material(c.text)) { const r = rangeOf(c); fixtures.push(r); for (let y = r.y; y < r.y + r.height; y++) for (let x = r.x; x < r.x + r.width; x++) blocked.add(key(x, y)); }

// 塗りの連結成分を読む。庭・設備・外部の白地を室内にしない。
const available = new Set<CellKey>(), visited = new Set<CellKey>(), regions: Array<{ cells: CellKey[]; names: string[]; indoor: boolean }> = [], sourceOwner = new Map<CellKey, number>();
for (const c of source.cells) if ([0, 13, 14, 15, 16, 20].includes(c.fill) && !blocked.has(key(c.x, c.y))) available.add(key(c.x, c.y));
for (const at of available) {
  if (visited.has(at)) continue;
  const queue = [at], names: string[] = []; visited.add(at); let indoor = false;
  for (let i = 0; i < queue.length; i++) { const p = cell(queue[i]), c = cells.get(queue[i])!; if ([14, 15, 16].includes(c.fill)) indoor = true; if (c.text && roomName(c.text)) { names.push(c.text.replaceAll('\n', ' ')); indoor = true; }
    for (const [dx, dy] of adjacent) { const next = key(p.x + dx, p.y + dy); if (available.has(next) && !visited.has(next)) { visited.add(next); queue.push(next); } }
  }
  const owner = regions.length; regions.push({ cells: queue, names, indoor }); for (const value of queue) sourceOwner.set(value, indoor ? owner : -1);
}

// 元図で壁色帯が途切れた職員宿二室を、各室名の中央間の境界で分ける。
for (const region of [...regions]) if (region.names.length > 1 && region.names.every(isStaffRoom)) {
  const seeds: SourceCell[] = []; for (const at of region.cells) { const c = cells.get(at)!; if (c.text === '職員宿') seeds.push(c); }
  seeds.sort(bySourceRow);
  for (let i = 0; i < seeds.length; i++) {
    const low = i ? (seeds[i - 1].y + seeds[i].y) / 2 + 3 : -Infinity, high = i + 1 < seeds.length ? (seeds[i].y + seeds[i + 1].y) / 2 + 3 : Infinity;
    const group: CellKey[] = []; for (const at of region.cells) { const p = cell(at); if (p.y >= low && p.y < high) group.push(at); }
    const owner = regions.length; regions.push({ cells: group, names: ['職員宿'], indoor: true }); for (const at of group) sourceOwner.set(at, owner);
  }
}
/** 職員宿の室名かを判定する。@param name 名称 @returns 一致するか */
function isStaffRoom(name: string): boolean { return name === '職員宿'; }
/** 元の行順に並べる。@param a セル @param b セル @returns 比較値 */
function bySourceRow(a: SourceCell, b: SourceCell): number { return a.y - b.y; }

const owners = new Map<CellKey, number>(), territory = new Set<CellKey>();
const siteStart = transform(2, 2), siteEnd = transform(182, 169), site = new Set<CellKey>(rectangle(siteStart, { x: siteEnd.x - 1, y: siteEnd.y - 1 }));
for (const c of source.cells) {
  const target = area({ ...c, width: 1, height: 1 }), owner = sourceOwner.get(key(c.x, c.y));
  // 外周の塀（C3:FZ169）までを暫定敷地とし、南側の軌道・道路を除外する。
  const inside = c.x >= 2 && c.x < 182 && c.y >= 2 && c.y < 169;
  for (const at of target) {
    if (inside) site.add(at);
    territory.add(at);
    if (owner !== undefined) owners.set(at, owner);
    else if (c.fill !== 7 && c.fill !== 8 && !blocked.has(key(c.x, c.y))) owners.set(at, -1);
    if (c.fill === 2) plan.paint[at] = 'water';
    else if ([5, 9, 10, 25].includes(c.fill)) plan.paint[at] = 'stone';
    else if (c.fill === 12) plan.paint[at] = 'forest';
    else if (owner !== undefined && owner >= 0) plan.floors[at] = c.fill === 14 ? 'tatami' : c.fill === 20 ? 'earth' : 'wood';
    else if (c.fill === 20) plan.paint[at] = 'earth';
  }
}
// 壁色帯と建具帯を近傍の室内／屋外へ配分し、共有境界を一本にする。
const expansion = [...owners.keys()];
for (let i = 0; i < expansion.length; i++) { const at = expansion[i], p = cell(at), owner = owners.get(at)!; for (const [dx, dy] of adjacent) { const next = key(p.x + dx, p.y + dy); if (territory.has(next) && !owners.has(next)) { owners.set(next, owner); expansion.push(next); if (owner >= 0) plan.floors[next] = plan.floors[at] ?? 'wood'; } } }
const edges = new Map<string, Set<number>>();
/** 壁の単位辺を重複なく集める。@param horizontal 横辺か @param fixed 固定座標 @param value 可変座標 @returns なし */
function edge(horizontal: boolean, fixed: number, value: number): void { const k = `${horizontal}:${fixed}`, group = edges.get(k) ?? new Set<number>(); group.add(value); edges.set(k, group); }
for (const [at, owner] of owners) if (owner >= 0) { const p = cell(at); if (owners.get(key(p.x, p.y - 1)) !== owner) edge(true, p.y, p.x); if (owners.get(key(p.x, p.y + 1)) !== owner) edge(true, p.y + 1, p.x); if (owners.get(key(p.x - 1, p.y)) !== owner) edge(false, p.x, p.y); if (owners.get(key(p.x + 1, p.y)) !== owner) edge(false, p.x + 1, p.y); }
/** 昇順で比較する。@param a 数値 @param b 数値 @returns 比較値 */
function ascending(a: number, b: number): number { return a - b; }
/** 格子座標の直線壁を追加する。@param a 始点 @param b 終点 @param kind 壁種別 @returns 壁 */
function wall(a: Cell, b: Cell, kind: PlanWall['kind'] = 'wall'): PlanWall { const result = { id: id('wall'), kind, start: point(a.x, a.y, N), end: point(b.x, b.y, N) }; plan.walls.push(result); return result; }
for (const [k, values] of edges) { const [orientation, fixedText] = k.split(':'), horizontal = orientation === 'true', fixed = Number(fixedText), sorted = [...values].sort(ascending); let low = sorted[0], high = low + 1;
  /** 連続区間を一本の壁にする。@param なし @returns なし */
  function finish(): void { wall({ x: horizontal ? low : fixed, y: horizontal ? fixed : low }, { x: horizontal ? high : fixed, y: horizontal ? fixed : high }); }
  for (let i = 1; i < sorted.length; i++) if (sorted[i] === high) high++; else { finish(); low = sorted[i]; high = low + 1; } finish();
}
// 敷地外周。南の鳥居門区間も同じ塀へ接続する。
const topLeft = transform(2.5, 2.5), bottomRight = transform(181.5, 168.5);
wall(topLeft, { x: bottomRight.x, y: topLeft.y }, 'fence'); wall(topLeft, { x: topLeft.x, y: bottomRight.y }, 'fence'); wall({ x: bottomRight.x, y: topLeft.y }, bottomRight, 'fence'); wall({ x: topLeft.x, y: bottomRight.y }, bottomRight, 'fence');
const unattached: string[] = [], fixtureAssignments: Record<string, string> = {};
for (const r of fixtures) {
  const mat = material(r.text)!, info = FIXTURE_MATERIALS[mat], horizontal = r.width >= r.height;
  const a = transform(horizontal ? r.x : r.x + r.width / 2, horizontal ? r.y + r.height / 2 : r.y), b = transform(horizontal ? r.x + r.width : r.x + r.width / 2, horizontal ? r.y + r.height / 2 : r.y + r.height);
  const fixed = horizontal ? a.y : a.x, low = horizontal ? a.x : a.y, high = horizontal ? b.x : b.y;
  let best: PlanWall | undefined, bestScore = Infinity, lo = low, hi = high;
  for (const candidate of plan.walls) { if ((info.kind === 'gate') !== (candidate.kind === 'fence')) continue; const s = position(candidate.start, N), e = position(candidate.end, N); if ((s.y === e.y) !== horizontal) continue; const cf = horizontal ? s.y : s.x, cl = horizontal ? s.x : s.y, ch = horizontal ? e.x : e.y, overlap = Math.min(high, ch) - Math.max(low, cl), distance = Math.abs(fixed - cf); if (overlap <= 0 || distance > 5) continue;
    const l = Math.max(low, cl), h = Math.min(high, ch); let occupied = false;
    for (const f of plan.fixtures) if (f.parentId === candidate.id) { const fs = position(f.start, N), fe = position(f.end, N), fl = cl + (horizontal ? fs.x : fs.y), fh = cl + (horizontal ? fe.x : fe.y); if (l < fh && h > fl) occupied = true; }
    const score = distance * 20 + high - low - overlap; if (!occupied && score < bestScore) { best = candidate; bestScore = score; lo = l; hi = h; }
  }
  if (!best) { unattached.push(r.address); best = wall(a, b, info.kind === 'gate' ? 'fence' : 'wall'); }
  const start = position(best.start, N), offset = lo - (horizontal ? start.x : start.y), f = makeFixture(best, N, info.kind, offset, hi - lo); f.id = id('fixture'); f.materialId = mat; f.material = info.name; f.transparency = info.transparency; plan.fixtures.push(f); mapped.set(r.address, f.id); fixtureAssignments[r.address] = best.id;
}

const regionCells = new Map<number, CellKey[]>();
for (const [at, owner] of owners) if (owner >= 0) { const group = regionCells.get(owner) ?? []; group.push(at); regionCells.set(owner, group); }
const roomAudit: unknown[] = [];
for (const [owner, group] of regionCells) { const names = regions[owner].names; if (!names.length) continue; const detected = detectRoom(plan, cell(group[0]), false); if (!detected) throw new Error(`部屋が閉じていません: ${names.join('/')}`); const room = { id: id('room'), name: names.join('・'), cells: detected.cells }; plan.rooms.push(room); roomAudit.push({ names, areaM2: room.cells.length / 16, closed: true }); }

const deskAudit: unknown[] = [];
for (const c of source.cells) {
  if (!c.text) continue; const r = rangeOf(c); if (mapped.has(r.address)) continue;
  if (furniture(c.text)) {
    let target = area(r);
    if (c.text === '机') {
      const owner = sourceOwner.get(key(c.x, c.y)), names = owner === undefined ? [] : regions[owner]?.names ?? [], originalBounds = bounds(target); let minimum = 0;
      for (const name of names) if (/小教室/.test(name)) minimum = 3; else if (/大教室|専攻室/.test(name)) minimum = 2;
      const horizontal = originalBounds.width >= originalBounds.height, width = horizontal ? originalBounds.width : Math.max(minimum, originalBounds.width), height = horizontal ? Math.max(minimum, originalBounds.height) : originalBounds.height;
      const candidate = rectangle({x:originalBounds.x,y:originalBounds.y},{x:originalBounds.x+width-1,y:originalBounds.y+height-1});
      let fits = true; for (const at of candidate) if ((owners.get(at) ?? -1) < 0) fits = false;
      if (fits) target = candidate;
    }
    const b = bounds(target), object: PlanObject = { id: id('furniture'), name: c.text, kind: 'furniture', color: '#b68956', writing: c.rotation === 255 ? 'vertical' : 'horizontal', origin: point(b.x, b.y, N), cells: [], brushed: false, label: center(target, N), fontSize: 10 };
    for (const at of target) { const p = cell(at); object.cells.push(key(p.x - b.x, p.y - b.y)); if (!plan.floors[at]) plan.floors[at] = 'wood'; site.add(at); delete plan.paint[at]; }
    plan.objects.push(object); mapped.set(r.address, object.id);
    if (c.text === '机') { const owner = sourceOwner.get(key(c.x, c.y)), names = owner === undefined ? [] : regions[owner]?.names ?? []; let seats: number | null = null; for (const name of names) { if (/大教室/.test(name)) seats = 2; else if (/小教室/.test(name)) seats = 4; else if (/専攻室/.test(name)) seats = 1; } deskAudit.push({ source: r.address, rooms: names, seats, widthM: b.width / N, heightM: b.height / N }); }
  } else {
    let represented = false; if (roomName(c.text)) for (const room of plan.rooms) if (room.name.includes(c.text.replaceAll('\n', ' '))) represented = true;
    if (represented) { mapped.set(r.address, 'room'); continue; }
    if (c.text === '学舎前駅') continue;
    const target = area(r), label = { id: id('label'), name: c.text.replaceAll('\n', ' '), writing: c.rotation === 255 ? 'vertical' as const : 'horizontal' as const, cells: target, label: center(target, N), fontSize: 12 }; plan.labels!.push(label); mapped.set(r.address, label.id);
  }
}

const station = setGakushaRailway(plan);
for (const r of source.merges) if (r.text === '学舎前駅') mapped.set(r.address, station.id);

plan.site = [...site]; const sb = bounds(plan.site), footprint = new Set<CellKey>();
for (const at of site) { const p = cell(at); footprint.add(key(Math.floor((p.x - sb.x) / 8), Math.floor((p.y - sb.y) / 8))); }
facility.cells = [...footprint]; facility.brushed = true; const fb = bounds(facility.cells); facility.label = point(32 + fb.width / 2, 32 + fb.height / 2, N); facility.entrances = [nearestEntrance(facility, N, { x: fb.width / 8, y: fb.height / 4 }, 'bottom')];
const gate = transform(80, 169); plan.entrances = [{ id: id('entrance'), number: 1, side: 'bottom', order: 0, x: gate.x / N, y: (sb.y + sb.height) / N }];
for (let y = 32 + fb.height; y < 36 + fb.height; y++) for (let x = 28; x < 38 + fb.width; x++) doc.paint[key(x, y)] = 'street';
doc.objectNames.furniture = []; for (const object of plan.objects) if (object.kind === 'furniture' && !doc.objectNames.furniture.includes(object.name)) doc.objectNames.furniture.push(object.name);
doc.objectNames.landscape = [];
validateObjects(plan);
const verified = parseDocument(JSON.stringify(doc));
const calibration: unknown[] = [];
for (const r of source.merges) if (/水[西東]・/.test(r.text)) { let count = 0; for (const at of area(r)) if (plan.floors[at] === 'tatami') count++; if (count / 16 !== baselineM2) throw new Error(`寮室の畳面積不一致: ${r.address} ${count / 16}`); calibration.push({ source: r.address, name: r.text, tatamiM2: count / 16, targetTatami: 6, capacity: 3 }); }
await mkdir(output, { recursive: true });
await writeFile(new URL('岡山城下.storymap', output), gzipSync(JSON.stringify(verified)));
const report = { sourceSheet: '岡山城下_神通意学舎間取り1F', baselineGuestTatamiM2: baselineM2, metersPerSourceColumn: MX, metersPerSourceRow: MY, calibration, siteAreaM2: site.size / 16, siteBoundsMeters: { width: sb.width / N, height: sb.height / N }, osafuneyaSiteAreaM2: guestPlan.site.length / guestPlan.division ** 2, siteRatio: (site.size / 16) / (guestPlan.site.length / guestPlan.division ** 2), roomAudit, deskAudit, fallbackFixtureRanges: unattached, sourceTextCount: mapped.size, walls: plan.walls.length, fixtures: plan.fixtures.length, objects: plan.objects.length, roomCount: plan.rooms.length, labels: plan.labels!.length, assumptions: ['上方向を暫定の北とし元図を回転しない。方位図形は元Excelにないため未確定。', '敷地はC3:FZ169の外周を暫定採用。南の道路・軌道・駅は敷地外。', '2F・地下階は作らず階段を名称範囲で保持。', '石戸は木戸素材で仮表現。受付・受渡窓は格子窓素材で仮表現。', '机は元矩形を換算し、大教室の奥行を最低0.5m、小教室の短辺を最低0.75m、専攻室の短辺を最低0.5mへ補正。座席・椅子は推測追加しない。職員宿二組の連結を室名位置で分割。', '単線幅2m。駅は幅1mのホームを基本に北側軌道へ0.25mだけ重ねる。駅付近の中心線間隔3m。カーブの車体はみ出しを考慮しない。'] };
await writeFile(new URL('migration-report.json', work), JSON.stringify(report, null, 2));
console.log(JSON.stringify({ ...report, calibration: calibration.length, deskAudit: deskAudit.length, roomAudit: roomAudit.length }, null, 2));
