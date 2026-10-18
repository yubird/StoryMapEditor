import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gunzipSync, gzipSync } from 'node:zlib';
import { createDocument, addFacility } from '../src/features/map/document.ts';
import { createFloorplan } from '../src/features/floorplan/document.ts';
import { encodeProject, decodeProject, PROJECT_MIME } from '../src/features/persistence/project-file.ts';
import { key } from '../src/utils/grid.ts';

/** UTF-8の地図と間取りをgzip保存し、平文JSONと破損ファイルの拒否を確認する。@param なし @returns 検証完了 */
async function compressedProject(): Promise<void> {
  const doc = createDocument(); doc.name = '旭川・京橋'; const facility = addFacility(doc, 2, 2); facility.name = '日本語の施設'; facility.floorplan = createFloorplan(doc, facility, true);
  for (let y = 4; y < 60; y++) for (let x = 4; x < 60; x++) doc.paint[key(x, y)] = 'water';
  const blob = await encodeProject(doc), bytes = new Uint8Array(await blob.arrayBuffer()); assert.equal(blob.type, PROJECT_MIME); assert.deepEqual([...bytes.slice(0, 2)], [0x1f, 0x8b]); assert.ok(blob.size < new Blob([JSON.stringify(doc)]).size / 2);
  const stored = JSON.parse(JSON.stringify(doc)); delete stored.objectColors;
  assert.deepEqual(JSON.parse(gunzipSync(bytes).toString('utf8')), stored); assert.deepEqual(await decodeProject(blob), doc);
  await assert.rejects(decodeProject(new Blob([JSON.stringify(doc)])), /展開できません/);
  const bad = bytes.slice(); bad[bad.length - 1] ^= 1;
  await assert.rejects(decodeProject(new Blob([bad])), /展開できません/); await assert.rejects(decodeProject(blob.slice(0, 10)), /展開できません/);
  await assert.rejects(decodeProject(new Blob([gzipSync('{"version":1}')])), /対応していない/);
}
test('独自ファイルはUTF-8 JSONのgzip・間取り保持・平文拒否・破損拒否', compressedProject);
