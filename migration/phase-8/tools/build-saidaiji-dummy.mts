import { mkdir, readFile, writeFile, access } from 'node:fs/promises';
import { gzipSync, gunzipSync } from 'node:zlib';
import { createDocument, addFacility } from '../../../src/features/map/document.ts';
import { createFloorplan } from '../../../src/features/floorplan/document.ts';
import { decodePaletteSet, importPaletteSet } from '../../../src/features/palette/file.ts';
import { parseDocument } from '../../../src/features/persistence/files.ts';
import { nearestEntrance } from '../../../src/features/placed-assets/entrances.ts';
import { key } from '../../../src/utils/grid.ts';

const output = new URL('../output/saidaiji/', import.meta.url);
const target = new URL('西大寺.storymap', output);
let exists = true;
try { await access(target); } catch { exists = false; }
if (exists) throw new Error('ユーザー編集を保護するため、既存の西大寺.storymapは上書きしません。');
const doc = createDocument(16, 16, 4);
doc.name = '西大寺';
const residence = addFacility(doc, 7, 7);
residence.id = 'saidaiji-residence';
residence.name = '住居';
residence.subtitle = '間取り編集用・敷地寸法未確定';
residence.entrances = [nearestEntrance(residence, 4, { x: .5, y: 0 }, 'top')];
residence.floorplan = createFloorplan(doc, residence, false, 4);
residence.floorplan.id = 'saidaiji-residence-1f';
// 北側の道と8m角の住居は編集開始用の仮配置。実寸・方位の採用条件にしない。
for (let x = 16; x < 48; x++) for (let y = 26; y < 28; y++) doc.paint[key(x, y)] = 'street';
const palettes = await decodePaletteSet(new Blob([await readFile(new URL('../output/カラーパレット.smepalette', import.meta.url))]));
importPaletteSet(doc, palettes);
const housing = palettes.map.find(isHousing);
if (!housing) throw new Error('共通パレットの住居色がありません。');
residence.paletteId = housing.id;
residence.fillColor = housing.color;
const verified = parseDocument(JSON.stringify(doc));
await mkdir(output, { recursive: true });
await writeFile(target, gzipSync(JSON.stringify(verified)), { flag: 'wx' });
const loaded = parseDocument(gunzipSync(await readFile(target)).toString());
if (JSON.stringify(loaded) !== JSON.stringify(verified)) throw new Error('保存再読込で差分が生じました。');
console.log(JSON.stringify({ file: target.pathname, facilities: loaded.facilities.length, blankFloorplan: loaded.facilities[0].floorplan?.rooms.length === 0, paletteId: loaded.facilities[0].paletteId, roundtrip: true }));

/** 共通パレットの住居色を選ぶ。@param entry パレット項目 @returns 住居色か。 */
function isHousing(entry: { name: string }): boolean { return entry.name === '住居'; }
