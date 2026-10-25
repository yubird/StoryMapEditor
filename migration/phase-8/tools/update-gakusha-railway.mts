import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { gzipSync, gunzipSync } from 'node:zlib';
import assert from 'node:assert/strict';
import { setGakushaRailway } from './gakusha-railway.mts';
import { parseDocument } from '../../../src/features/persistence/files.ts';

const file = new URL('../output/okayama/岡山城下.storymap', import.meta.url), work = new URL('../work/okayama/', import.meta.url);
const bytes = await readFile(file), document = parseDocument(gunzipSync(bytes).toString());
let plan;
for (const facility of document.facilities) if (facility.id === 'okayama-gakusha') plan = facility.floorplan;
if (!plan) throw new Error('学舎1Fがありません。');
const before = structuredClone(document), originalPlan = structuredClone(plan);
await mkdir(work, { recursive: true }); await writeFile(new URL('before-railway-update.storymap', work), bytes);
setGakushaRailway(plan);
const verified = parseDocument(JSON.stringify(document)), restored = structuredClone(document);
for (const facility of restored.facilities) if (facility.id === 'okayama-gakusha' && facility.floorplan) { facility.floorplan.tracks = originalPlan.tracks; facility.floorplan.stations = originalPlan.stations; facility.floorplan.paint = originalPlan.paint; }
assert.deepEqual(restored, before);
// 直線区間の単線幅2m（8分割セル）と、駅の中央の線間隔を検証する。
let straight = 0; for (let y = 0; y < plan.rows * 4; y++) if (plan.tracks[`80,${y}`]) straight++;
assert.equal(straight, 8);
const strips: number[][] = []; for (let y = 0; y < plan.rows * 4; y++) if (plan.tracks[`155,${y}`]) { const last = strips[strips.length - 1]; if (last && last[last.length - 1] === y - 1) last.push(y); else strips.push([y]); }
assert.deepEqual(strips.map(stripWidth), [8, 8]); assert.equal(strips[1][0] - strips[0][7] - 1, 4);
/** 軌道帯のセル数を取得する。@param values 帯のセル座標 @returns セル数 */
function stripWidth(values: number[]): number { return values.length; }
await writeFile(file, gzipSync(JSON.stringify(verified)));
console.log(JSON.stringify({ singleTrackMeters: straight / 4, islandPlatformMeters: 1, trackCenterSeparationMeters: 3, stationPaintWidthMeters: 1.25, otherFloorplanDataPreserved: true }));
