import { infillRegion } from './infill-osafune-region.mts';
import { readFile, writeFile } from 'node:fs/promises';
import { gzipSync, gunzipSync } from 'node:zlib';
import assert from 'node:assert/strict';
import { createDocument, facilityCells } from '../../../src/features/map/document.ts';
import { nearestEntrance } from '../../../src/features/placed-assets/entrances.ts';
import { parseDocument } from '../../../src/features/persistence/files.ts';
import { bounds, cell, center, key, point, position, rectangle } from '../../../src/utils/grid.ts';
import type { Cell, CellKey, Edge, Facility, NameRange, Paint } from '../../../src/models/map.ts';

interface SourceRange { address: string; x: number; y: number; width: number; height: number; text: string; fill: number; rotation: number }
interface SourceCell { address: string; x: number; y: number; fill: number; text: string; rotation: number }
interface Source { cells: SourceCell[]; merges: SourceRange[]; roadPaths: { kind: 'road' | 'street'; points: number[][] }[] }
interface Anchor { cell: string; x: number; y: number; latitude: number; longitude: number; target: Cell }
interface Road { a: Cell; b: Cell; kind: 'road' | 'street'; width: number }
const output = new URL('../output/osafune/', import.meta.url);
const source: Source = JSON.parse(await readFile(new URL('region-source-extracted.json', output), 'utf8'));
const analysis = JSON.parse(await readFile(new URL('../source/coordinate-analysis-2026-10-13.json', import.meta.url), 'utf8'));
const prototype = JSON.parse(gunzipSync(await readFile(new URL('osafune-osafuneya.storymap', output))).toString('utf8'));
const osafuneya: Facility = structuredClone(prototype.facilities[0]);
const originalPlan = structuredClone(osafuneya.floorplan!), originalCells = [...osafuneya.cells];
const anchors: Anchor[] = [], R = 6371008.8, latitude = 34.72173338393054, longitude = 134.10200000101506;
for (const value of analysis.regions[0].points) anchors.push({ ...value, x: value.x + .5, y: value.y + .5, target: { x: R * Math.cos(latitude * Math.PI / 180) * (value.longitude - longitude) * Math.PI / 180, y: -R * (value.latitude - latitude) * Math.PI / 180 } });
/** 元図の縦横を保ち、概算範囲に収まる独立した軸へ換算する。@param x 元列境界 @param y 元行境界 @returns 元範囲左上からのm */
function project(x: number, y: number): Cell {
  return { x: x * 19, y: y * 19 };
}
let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
for (let x = 0; x <= 48; x++) for (const y of [0, 65]) { const p = project(x, y); minX = Math.min(minX, p.x); minY = Math.min(minY, p.y); maxX = Math.max(maxX, p.x); maxY = Math.max(maxY, p.y); }
for (let y = 0; y <= 65; y++) for (const x of [0, 48]) { const p = project(x, y); minX = Math.min(minX, p.x); minY = Math.min(minY, p.y); maxX = Math.max(maxX, p.x); maxY = Math.max(maxY, p.y); }
const offset = { x: 16 - Math.floor(minX / 8) * 8, y: 16 - Math.floor(minY / 8) * 8 };
const doc = createDocument(Math.ceil((maxX + offset.x + 16) / 8), Math.ceil((maxY + offset.y + 16) / 8), 4); doc.name = '長船村（地域配置案・長船屋間取り付き）';
/** 元シートの位置を地域の2m格子座標へ換算する。@param x 元横位置 @param y 元縦位置 @returns 小数を含む分割位置 */
function at(x: number, y: number): Cell { const p = project(x, y); return { x: (p.x + offset.x) / 2, y: (p.y + offset.y) / 2 }; }
/** 点が多角形内にあるか調べる。@param p 対象点 @param polygon 頂点 @returns 内部か */
function inside(p: Cell, polygon: Cell[]): boolean { let hit = false; for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) { const a = polygon[i], b = polygon[j]; if ((a.y > p.y) !== (b.y > p.y) && p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x) hit = !hit; } return hit; }
/** 多角形を2m格子で塗る。@param polygon 頂点 @param paint 地形 @returns なし */
function polygon(polygon: Cell[], paint: Paint): void {
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
  for (const p of polygon) { left = Math.min(left, p.x); top = Math.min(top, p.y); right = Math.max(right, p.x); bottom = Math.max(bottom, p.y); }
  for (let y = Math.max(0, Math.floor(top)); y < Math.min(doc.rows * 4, Math.ceil(bottom)); y++) for (let x = Math.max(0, Math.floor(left)); x < Math.min(doc.cols * 4, Math.ceil(right)); x++) if (inside({ x: x + .5, y: y + .5 }, polygon)) doc.paint[key(x, y)] = paint;
}
// 基準地点は街道上の「間口南端」。施設中心へ割り当てない。
const reference = at(17.5, 54.5), extent = bounds(osafuneya.cells), origin = { x: Math.round(reference.x - 1.5 - extent.width), y: Math.round(reference.y - extent.height) };
osafuneya.origin = point(origin.x, origin.y, 4); osafuneya.label = center(facilityCells(osafuneya, 4), 4); doc.facilities.push(osafuneya);
const occupied = new Set<CellKey>(facilityCells(osafuneya, 4));
// 船溜まりの口から吉井川へ水面を接続するため、東岸を局所的に調整する。
let mouthY = origin.y + 18;
if (osafuneya.floorplan) { const plan = osafuneya.floorplan, pb = bounds(plan.site); let total = 0, count = 0; for (const value of plan.site) { const p = cell(value); if (p.x <= pb.x + 8 && plan.paint[value] === 'water') { total += p.y; count++; } } if (count) mouthY = origin.y + (total / count - pb.y) / 8; }

// 川の両岸は空白域でなめらかに補間する。旧施設内の小さな水面を地域縮尺で膨らませない。
const banks: { y: number; left: number; right: number }[] = [];
for (let y = 0; y < 65; y++) {
  const values = new Set<number>(); for (const c of source.cells) if (c.y === y && c.fill === 2) values.add(c.x);
  let left = Infinity; for (const x of values) left = Math.min(left, x); let right = left; while (values.has(right)) right++;
  banks.push({ y: y + .5, left, right });
}
const smoothBanks: typeof banks = [];
for (let i = 0; i < banks.length; i++) { let left = 0, right = 0, count = 0; for (let j = Math.max(0, i - 2); j <= Math.min(banks.length - 1, i + 2); j++) { left += banks[j].left; right += banks[j].right; count++; } smoothBanks.push({ y: banks[i].y, left: left / count, right: right / count }); }
/** 施設のない区間で川幅を保ち、船溜まりに向けて両岸を一緒に曲げる。@param bank 元の河岸 @param right 東岸か @returns 曲げた河岸の位置 */
function riverBank(bank: { y: number; left: number; right: number }, right: boolean): Cell {
  const east = at(bank.right, bank.y), p = at(right ? bank.right : bank.left, bank.y), distance = Math.abs(east.y - mouthY), t = Math.max(0, Math.min(1, (distance - 20) / 100)), weight = (1 + Math.cos(Math.PI * t)) / 2;
  return { x: p.x + (origin.x - east.x) * weight, y: p.y };
}
const river: Cell[] = [];
river.push(riverBank({ ...smoothBanks[0], y: 0 }, false));
for (const bank of smoothBanks) river.push(riverBank(bank, false)); river.push(riverBank({ ...smoothBanks[64], y: 65 }, false), riverBank({ ...smoothBanks[64], y: 65 }, true));
for (let i = smoothBanks.length - 1; i >= 0; i--) river.push(riverBank(smoothBanks[i], true)); river.push(riverBank({ ...smoothBanks[0], y: 0 }, true)); polygon(river, 'water');
/** 線分上の最近点を返す。@param p 対象点 @param a 始点 @param b 終点 @returns 最近点 */
function nearest(p: Cell, a: Cell, b: Cell): Cell { const dx = b.x - a.x, dy = b.y - a.y, denominator = dx * dx + dy * dy, t = denominator ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / denominator)) : 0; return { x: a.x + dx * t, y: a.y + dy * t }; }
/** 道の線分が占める分割セルを列挙する。@param a 始点 @param b 終点 @param width 幅m @returns 範囲内の占有セル */
function lineCells(a: Cell, b: Cell, width: number): CellKey[] {
  const radius = width / 4, cells: CellKey[] = [];
  for (let y = Math.floor(Math.min(a.y, b.y) - radius); y <= Math.ceil(Math.max(a.y, b.y) + radius); y++) for (let x = Math.floor(Math.min(a.x, b.x) - radius); x <= Math.ceil(Math.max(a.x, b.x) + radius); x++) { if (x < 0 || y < 0 || x >= doc.cols * 4 || y >= doc.rows * 4) continue; const p = { x: x + .5, y: y + .5 }, q = nearest(p, a, b); if (Math.hypot(p.x - q.x, p.y - q.y) <= radius + 1e-8) cells.push(key(x,y)); }
  return cells;
}
/** 実寸幅で道を描く。@param a 始点 @param b 終点 @param width 幅m @param kind 道の種別 @returns なし */
function stroke(a: Cell, b: Cell, width: number, kind: 'road' | 'street'): void { for (const value of lineCells(a,b,width)) if (kind === 'road' || doc.paint[value] !== 'road') doc.paint[value] = kind; }
const roads: Road[] = [];
const roadLayouts: { kind: 'road' | 'street'; points: number[][]; note: string }[] = [
  { kind:'road',points:[[44.5,2.5],[25.5,2.5],[25.5,39.5],[17.5,39.5],[17.5,62.5]],note:'西国街道。神社・寺子屋への約15分を優先して町中の長さを設定。' },
  { kind:'street',points:[[18.5,16.5],[25.5,16.5]],note:'神社近くの商いの道。' },
  { kind:'street',points:[[25.5,15.5],[38.5,15.5]],note:'北の集落端。これより北に格子状の路地を増やさない。' },
  { kind:'street',points:[[25.5,23.5],[41.5,23.5]],note:'北側街区の横道。' },
  { kind:'street',points:[[25.5,28.5],[41.5,28.5]],note:'寺子屋へ遠回りせず歩く横道。' },
  { kind:'street',points:[[34.5,15.5],[34.5,23.5]],note:'北側の中心街区に広大な空白を残さない住宅路地。' },
  { kind:'street',points:[[25.5,19.5],[38.5,19.5]],note:'集落内の北側街区を二列の敷地へ小分け。農地側へは延ばさない。' },
  { kind:'street',points:[[20.5,24.5],[20.5,39.5]],note:'市場・米問屋付近の深すぎる街区を裏路地で整理。' },
  { kind:'street',points:[[30.5,33.5],[38.5,33.5]],note:'中央街区の横道。' },
  { kind:'street',points:[[30.5,37.5],[41.5,37.5]],note:'中央の住宅街を小分け。' },
  { kind:'street',points:[[16.5,24.5],[16.5,31.5],[25.5,31.5]],note:'枡屋と市場北側の道。' },
  { kind:'street',points:[[16.5,31.5],[16.5,39.5],[17.5,39.5]],note:'市場西側の道。' },
  { kind:'street',points:[[24.5,40.5],[41.5,40.5]],note:'工房街北側の道。' },
  { kind:'street',points:[[17.5,44.5],[38.5,44.5]],note:'中心部の街区の奥行きを小さくする横道。' },
  { kind:'street',points:[[17.5,47.5],[41.5,47.5]],note:'工房街と店並みをつなぐ横道。' },
  { kind:'street',points:[[17.5,51.5],[38.5,51.5]],note:'長船屋前から住宅へ入る横道。' },
  { kind:'street',points:[[17.5,54.5],[38.5,54.5]],note:'母屋側間口南端の街区をつなぐ道。' },
  { kind:'street',points:[[17.5,58.5],[30.5,58.5]],note:'南側の住居並びの道。' },
  { kind:'street',points:[[21,40.5],[21,58.5]],note:'長船屋向かいの大きすぎた街区を二列の敷地へ分割。' },
  { kind:'street',points:[[24.5,40.5],[24.5,58.5]],note:'商店街の裏手の道。' },
  { kind:'street',points:[[30.5,15.5],[30.5,54.5]],note:'中央の住宅・工房の縦道。' },
  { kind:'street',points:[[33.5,23.5],[33.5,54.5]],note:'中央街区を二列の敷地で構成する道。' },
  { kind:'street',points:[[36,23.5],[36,54.5]],note:'AL西側の路地。' },
  { kind:'street',points:[[38.5,15.5],[38.5,54.5]],note:'AL付近の住居が並ぶ道。' },
  { kind:'street',points:[[41.5,20.5],[41.5,47.5]],note:'枡屋奥・寺子屋への道。南北へ無制限には延ばさない。' },
];
/** 中心線を道路網へ追加する。@param a 始点 @param b 終点 @param kind 道の種別 @returns なし */
function roadSegment(a: Cell, b: Cell, kind: 'road' | 'street'): void { const width = kind === 'road' ? 6 : 4; roads.push({ a, b, kind, width }); stroke(a, b, width, kind); }
for (const layout of roadLayouts) for (let i = 1; i < layout.points.length; i++) roadSegment(at(layout.points[i - 1][0], layout.points[i - 1][1]), at(layout.points[i][0], layout.points[i][1]), layout.kind);
/** 施設のない区間の道を滑らかにつなぐ。@param a 元始点 @param b 元終点 @param vertical 主に縦方向か @param kind 道の種別 @returns なし */
function emptyAreaCurve(a: Cell, b: Cell, vertical: boolean, kind: 'road' | 'street'): void { let previous = at(a.x, a.y); for (let i = 1; i <= 32; i++) { const t = i / 32, eased = t * t * (3 - 2 * t), p = at(a.x + (b.x - a.x) * (vertical ? eased : t), a.y + (b.y - a.y) * (vertical ? t : eased)); roadSegment(previous, p, kind); previous = p; } }
emptyAreaCurve({ x:17.5,y:62.5 },{ x:17,y:65 },true,'road');
emptyAreaCurve({ x:41.5,y:23.5 },{ x:48,y:22.5 },false,'street');
for (const value of occupied) delete doc.paint[value];
const ranges: SourceRange[] = [];
for (const c of source.cells) if (c.text) { let range: SourceRange = { ...c, width: 1, height: 1 }; for (const m of source.merges) if (m.x === c.x && m.y === c.y) { range = m; break; } ranges.push(range); }
// 元図の母屋側「表通り」DF1:EY5（元x109〜155）を間口の基準にする。
const motherFrontageMeters = (Math.round(155*.4*4)-1-Math.round(109*.4*4))/4;
const halfFrontageMeters = Math.round(motherFrontageMeters*.5/2)*2, wineFrontageMeters = Math.round(motherFrontageMeters*.7/2)*2;
const frontageRules = { source: 'DF1:EY5に対応する母屋側の間口', motherFrontageMeters, wineFrontageMeters, oilAndCooperFrontageMeters: halfFrontageMeters, masuyaFrontageMeters: halfFrontageMeters+2, rounding:'地域の2m刻みへ丸める。奥行きは別の仮設定。' };
/** 用途別の仮敷地寸法を定める。@param range 元施設 @returns 東西・南北m */
function dimensions(range: SourceRange): { width: number; height: number; note: string } {
  const name = range.text; let width = 16, height = 26;
  if (/備前酒舗/.test(name)) return { width:30, height:wineFrontageMeters, note:'母屋側間口の約7割。奥行き30mは仮設定。' };
  if (/御野油店|樽勘/.test(name)) return { width:28, height:halfFrontageMeters, note:'母屋側間口の約半分。奥行き28mは仮設定。' };
  if (/枡屋/.test(name)) return { width:name.includes('奥')?26:32, height:halfFrontageMeters+2, note:'御野油店の間口+2m。奥行きは仮設定。' };
  if (/^店舗$/.test(name)) return range.rotation === 255 ? { width:halfFrontageMeters,height:28,note:'御野油店・樽勘と同じ間口。' } : { width:28,height:halfFrontageMeters,note:'御野油店・樽勘と同じ間口。' };
  if (/神社/.test(name)) { width = 60; height = 70; }
  else if (/市場/.test(name)) { width = 50; height = 64; }
  else if (/寺子屋/.test(name)) { width = 20; height = 30; }
  else if (/水場/.test(name)) { width = 8; height = 8; }
  else if (/久木屋/.test(name)) { width = 24; height = 32; }
  else if (/鍛冶屋/.test(name)) { width = 18; height = 30; }
  else if (/工房/.test(name)) { width = 16; height = 28; }
  else if (/蔵/.test(name)) { width = 14; height = 24; }
  else if (/店舗/.test(name)) { width = 14; height = 24; }
  else if (/杉浦|酒舗/.test(name)) { width = 20; height = 30; }
  else if (/吉乃庵|茶屋|油店|樽勘/.test(name)) { width = 16; height = 30; }
  else if (/こより|こがね/.test(name)) { width = 14; height = 26; }
  // 横書きは左右、縦書きは上下の出入口とし、奥行きを道路と直交させる。
  if (range.rotation !== 255 && width < height) [width, height] = [height, width];
  return { width, height, note: '用途による仮敷地。間取り・作中寸法から確定した値ではない。' };
}
const mappings: unknown[] = [{ source: 'O49:Q53（周囲の同色敷地を含む）', name: '長船屋', id: osafuneya.id, floorplanAreaM2: originalPlan.site.length / 16, regionalAreaM2: osafuneya.cells.length * 4, sourceReference: 'R55は街道上の間口南端。施設中心ではない。' }];
const contactChecks: { id: string; name: string; side: Edge; entrance: Cell; road: Cell; spurMeters: number }[] = [];
/** 施設の出入口から道までをつなぐ。@param facility 施設 @param roadPoint 道上の接点 @param side 出入口面 @returns なし */
function connect(facility: Facility, roadPoint: Cell, side: Edge): void {
  const abs = position(facility.origin, 4), e = facility.entrances[0], entrance = { x: abs.x + e.x * 4, y: abs.y + e.y * 4 };
  stroke(entrance, roadPoint, 2, 'street'); for (const value of facilityCells(facility, 4)) delete doc.paint[value];
  contactChecks.push({ id: facility.id, name: facility.name, side, entrance, road: roadPoint, spurMeters: Math.hypot(entrance.x - roadPoint.x, entrance.y - roadPoint.y) * 2 });
}
for (const e of osafuneya.entrances) { const entrance = { x: origin.x + e.x * 4, y: origin.y + e.y * 4 }; let best = roads[0], target = nearest(entrance, best.a, best.b), distance = Infinity; for (const road of roads) if (road.kind === 'road') { const q = nearest(entrance, road.a, road.b), d = Math.hypot(q.x - entrance.x, q.y - entrance.y); if (d < distance) { best = road; target = q; distance = d; } } stroke(entrance, target, 2, 'street'); contactChecks.push({ id: osafuneya.id, name: osafuneya.name, side: e.side, entrance, road: target, spurMeters: Math.hypot(entrance.x-target.x,entrance.y-target.y)*2 }); }
for (const value of occupied) delete doc.paint[value];
for (const range of ranges) {
  const name = range.text.replaceAll('\n', ' '); if (/長船屋|吉井川|西国街道|^至[：:]/.test(name)) continue;
  const desired = at(range.x + range.width / 2, range.y + range.height / 2), size = dimensions(range), width = size.width / 2, height = size.height / 2;
  let preferHighway = false; for (const c of source.cells) if (c.fill === 3 && c.x >= range.x - 1 && c.x < range.x + range.width + 1 && c.y >= range.y - 1 && c.y < range.y + range.height + 1) preferHighway = true;
  let chosen: Road | undefined, target: Cell | undefined, distance = Infinity;
  for (const road of roads) { if (preferHighway && road.kind !== 'road') continue; const q = nearest(desired, road.a, road.b), d = Math.hypot(q.x - desired.x, q.y - desired.y); if (range.rotation === 255 ? Math.abs(road.a.y - road.b.y) > 1e-8 : Math.abs(road.a.x - road.b.x) > 1e-8) continue; if (d < distance) { chosen = road; target = q; distance = d; } }
  if (!chosen || !target) throw new Error(`接続道路がありません: ${range.address}`);
  const side: Edge = range.rotation === 255 ? target.y < desired.y ? 'top' : 'bottom' : target.x < desired.x ? 'left' : 'right';
  const halfRoad = chosen.width / 4, dx = side === 'left' ? 1 : side === 'right' ? -1 : 0, dy = side === 'top' ? 1 : side === 'bottom' ? -1 : 0;
  let candidate: Facility | undefined, finalTarget = target;
  const roadLength = Math.hypot(chosen.b.x - chosen.a.x, chosen.b.y - chosen.a.y), tx = (chosen.b.x - chosen.a.x) / roadLength, ty = (chosen.b.y - chosen.a.y) / roadLength;
  for (let slide = 0; slide <= 60 && !candidate; slide++) for (const sign of slide ? [1, -1] : [0]) for (let setback = 0; setback <= 40 && !candidate; setback++) {
    const probe = { x: target.x + tx * slide * sign, y: target.y + ty * slide * sign }; let q = target, nearestDistance = Infinity;
    for (const road of roads) if (road.kind === chosen.kind && (range.rotation === 255 ? Math.abs(road.a.y - road.b.y) < 1e-8 : Math.abs(road.a.x - road.b.x) < 1e-8)) { const next = nearest(probe, road.a, road.b), d = Math.hypot(next.x - probe.x, next.y - probe.y); if (d < nearestDistance) { q = next; nearestDistance = d; } }
    if (range.rotation === 255) q = { x: Math.floor(q.x) + .5, y: q.y }; else q = { x: q.x, y: Math.floor(q.y) + .5 };
    const x = Math.round(q.x + dx * (width / 2 + halfRoad + .5 + setback) - width / 2), y = Math.round(q.y + dy * (height / 2 + halfRoad + .5 + setback) - height / 2);
    const absolute = rectangle({ x, y }, { x: x + width - 1, y: y + height - 1 }); let valid = true;
    for (const value of absolute) { const p = cell(value); if (p.x < 0 || p.y < 0 || p.x >= doc.cols * 4 || p.y >= doc.rows * 4 || occupied.has(value) || doc.paint[value] === 'water' || doc.paint[value] === 'road' || doc.paint[value] === 'street') { valid = false; break; } }
    if (!valid) continue;
    candidate = { id: `osafune:${range.address}`, name, kind: 'facility', appeared: [4, 6].includes(range.fill), origin: point(x, y, 4), cells: rectangle({ x: 0, y: 0 }, { x: width - 1, y: height - 1 }), brushed: false, fontSize: 14, label: center(absolute, 4), entrances: [] };
    candidate.entrances.push(nearestEntrance(candidate, 4, { x: side === 'left' ? 0 : side === 'right' ? width / 4 : (q.x - x) / 4, y: side === 'top' ? 0 : side === 'bottom' ? height / 4 : (q.y - y) / 4 }, side));
    const e = candidate.entrances[0], entrance = { x: x + e.x * 4, y: y + e.y * 4 };
    for (const value of lineCells(entrance, q, 2)) if (occupied.has(value) || doc.paint[value] === 'water') { valid = false; break; }
    if (!valid) { candidate = undefined; continue; }
    finalTarget = q;
  }
  if (!candidate) throw new Error(`施設が収まりません: ${range.address} ${name}`);
  for (const value of facilityCells(candidate, 4)) occupied.add(value); doc.facilities.push(candidate); connect(candidate, finalTarget, side);
  mappings.push({ source: range.address, name, id: candidate.id, appeared: candidate.appeared, writing: range.rotation === 255 ? 'vertical' : 'horizontal', dimensionsMeters: size, areaM2: candidate.cells.length * 4, positionAdjustmentMeters: Math.hypot(position(candidate.label, 4).x - desired.x, position(candidate.label, 4).y - desired.y) * 2 });
}
const originalFacilities = doc.facilities.length;
const infill = infillRegion({ doc, occupied, at, roads, lineCells, connect });
for (const range of ranges) if (/吉井川|西国街道/.test(range.text)) {
  const p = at(range.x + range.width / 2, range.y + range.height / 2), cells: CellKey[] = [];
  if (range.text === '吉井川') { for (let y = Math.floor(p.y - 12); y < p.y + 12; y++) for (let x = Math.floor(p.x - 8); x < p.x + 8; x++) if (doc.paint[key(x,y)] === 'water') cells.push(key(x,y)); }
  else { for (let y = Math.floor(p.y - 30); y < p.y + 30; y++) for (let x = Math.floor(p.x - 30); x < p.x + 30; x++) if (doc.paint[key(x,y)] === 'road') cells.push(key(x,y)); }
  if (!cells.length) throw new Error(`名称の対象がありません: ${range.text}`);
  const label: NameRange = { id: `osafune:label:${range.address}`, name: range.text, cells, label: center(cells, 4), fontSize: 20 }; doc.labels.push(label);
}
for (const range of ranges) if (/^至[：:]/.test(range.text)) { const p = at(range.x + range.width / 2, range.y + range.height / 2); let q = p, distance = Infinity; for (const road of roads) if (road.kind === 'road') { const a = nearest(p, road.a, road.b), d = Math.hypot(p.x - a.x, p.y - a.y); if (d < distance) { q = a; distance = d; } } doc.directions.push({ id: `osafune:direction:${range.address}`, name: range.text, position: point(Math.round(q.x * 2) / 2, Math.round(q.y * 2) / 2, 4), warning: false }); }
// 重なり・敷地保持・出入口接続を出力前に検証する。
const all = new Set<CellKey>(); for (const facility of doc.facilities) for (const value of facilityCells(facility, 4)) { assert(!all.has(value), `施設が重複: ${facility.name}`); all.add(value); assert(doc.paint[value] === undefined, `施設が地形・道路と重複: ${facility.name}`); }
const walk = new Set<CellKey>(); for (const [value, paint] of Object.entries(doc.paint)) if (paint === 'road' || paint === 'street') walk.add(value as CellKey);
const first = walk.values().next().value!; const reached = new Set<CellKey>([first]), queue = [first];
for (let i = 0; i < queue.length; i++) { const p = cell(queue[i]); for (const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]) { const next = key(p.x+dx,p.y+dy); if (walk.has(next) && !reached.has(next)) { reached.add(next); queue.push(next); } } }
assert.equal(reached.size, walk.size, '道路網が分断されています。');
for (const contact of contactChecks) {
  const p = contact.entrance, x = Math.floor(p.x + (contact.side === 'right' ? .01 : contact.side === 'left' ? -.01 : 0)), y = Math.floor(p.y + (contact.side === 'bottom' ? .01 : contact.side === 'top' ? -.01 : 0));
  assert(reached.has(key(x,y)), `入口が道路網に接続されていません: ${contact.name}`);
  assert(Math.abs(p.x-contact.road.x)<1e-8 || Math.abs(p.y-contact.road.y)<1e-8, `敷地の接続路が斜めです: ${contact.name}`);
}
/** 出入口に隣接する道のセルを求める。@param facility 施設 @returns 道上のセル */
function roadEntry(facility:Facility):CellKey { const o=position(facility.origin,4),e=facility.entrances[0],x=o.x+e.x*4,y=o.y+e.y*4; return key(Math.floor(x+(e.side==='right'?.01:e.side==='left'?-.01:0)),Math.floor(y+(e.side==='bottom'?.01:e.side==='top'?-.01:0))); }
const startEntry=roadEntry(osafuneya),routeLengths=new Map<CellKey,number>([[startEntry,0]]),routeQueue=[startEntry];
for(let i=0;i<routeQueue.length;i++){const p=cell(routeQueue[i]);for(const[dx,dy]of[[1,0],[-1,0],[0,1],[0,-1]]){const next=key(p.x+dx,p.y+dy);if(walk.has(next)&&!routeLengths.has(next)){routeLengths.set(next,routeLengths.get(routeQueue[i])!+2);routeQueue.push(next);}}}
const walkingTimes=[];
for(const facility of doc.facilities)if(/靱負神社|寺子屋/.test(facility.name)){const distanceMeters=routeLengths.get(roadEntry(facility))!;const minutes=distanceMeters/4000*60;assert(minutes>=12&&minutes<=18,`徒歩15±3分に収まりません: ${facility.name} ${minutes}分`);walkingTimes.push({from:'長船屋の主出入口',to:facility.name,distanceMeters,assumedSpeedKmH:4,minutes,targetMinutes:15,toleranceMinutes:3,withinTarget:true,note:'道に沿う最短経路の設計換算。年齢だけから歩行速度を確定せず、境内・施設内の移動と立ち止まりは含めない。'});}
assert.deepEqual(osafuneya.floorplan, originalPlan); assert.deepEqual(osafuneya.cells, originalCells);
const verified = parseDocument(JSON.stringify(doc));
await writeFile(new URL('osafune-region.storymap', output), gzipSync(JSON.stringify(verified)));
const calibration = []; for (const anchor of anchors) { const p = at(anchor.x, anchor.y); calibration.push({ source: anchor.cell, insideDrawing:anchor.x<48&&anchor.y<65, note: '緯度経度は範囲・距離の概算用。厳密な測量・施設入口の座標ではない。', meters: { x: p.x * 2, y: p.y * 2 }, gridPoint: anchor.x<48&&anchor.y<65 ? point(Math.round(p.x), Math.round(p.y), 4) : null, roundingErrorMeters: Math.hypot(p.x - Math.round(p.x), p.y - Math.round(p.y)) * 2 }); }
const distances = []; for (const pair of analysis.regions[0].pairs) { let a: Anchor | undefined, b: Anchor | undefined; for (const p of anchors) { if (p.cell === pair.from) a = p; if (p.cell === pair.to) b = p; } if (a && b) distances.push({ from: pair.from, to: pair.to, referenceStraightMeters: pair.distanceMeters, mapStraightMeters: Math.hypot(project(a.x,a.y).x - project(b.x,b.y).x, project(a.x,a.y).y - project(b.x,b.y).y) }); }
const report = { source: 'region-map-2026-10-13-coordinates.xlsx', sheet: '長船村_地域マップ', sourceExtent: 'A1:AV65', drawingMeters: { width: doc.cols * 8, height: doc.rows * 8 }, cols: doc.cols, rows: doc.rows, division: 4, north: 'top', method: 'A1:AV65に限定し、元1セル約19mで町中を組み直す。長船屋から神社・寺子屋まで徒歩15±3分を設計条件とし、換算速度は仮に4km/h。緯度経度は参考に留め、範囲外の点を描画範囲へ含めない。', origin: offset, calibration, distances, roadLayouts, walkingTimes, frontageRules, originalFacilities, infill, roadWidthsMeters: { highway: 6, street: 4, facilityAccess: 2 }, roadWidthStatus: '地域図に幅員の指定がないため仮採用。岡山城下の軌道条件は適用しない。', sourceTextCount: ranges.length, facilities: doc.facilities.length, labels: doc.labels.length, directions: doc.directions.length, osafuneya: { floorplanAreaM2: originalPlan.site.length / 16, regionalEnclosureAreaM2: osafuneya.cells.length * 4, floorplanUnchanged: true, regionalShapeUnchanged: true, reference: 'R55の街道基準を敷地東側の南端に置く。建物中心にはしない。', riverAdjustment: '空白域で川幅を保ちながら両岸を一緒に曲げ、船溜まりの口へ接続。'  }, mappings, contactChecks, checks: { noFacilityOverlap: true, noFacilityOnWaterOrRoad: true, parserAccepted: true, connectedRoadNetwork: true, entrancesConnected: contactChecks.length, axisAlignedFacilityAccess: true }, pending: ['間口の比率は利用者指定。奥行き・追加施設の寸法・空き地は仮設定。', '本文の所要時間は範囲外地点を含む経路が未確定のため評価していない。', '長船屋の間取りは採用可否確認中の試験データをそのまま保持。'] };
await writeFile(new URL('region-migration-report.json', output), JSON.stringify(report, null, 2));
console.log(JSON.stringify({ cols: doc.cols, rows: doc.rows, facilities: doc.facilities.length, labels: doc.labels.length, directions: doc.directions.length, floorplanArea: report.osafuneya.floorplanAreaM2, paintCells: Object.keys(doc.paint).length }, null, 2));
