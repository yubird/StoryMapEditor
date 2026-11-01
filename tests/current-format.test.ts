import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDocument, addFacility } from '../src/features/map/document.ts';
import { createFloorplan } from '../src/features/floorplan/document.ts';
import { installConnection } from '../src/features/floorplan/levels.ts';
import { parseDocument } from '../src/features/persistence/files.ts';
import { rectangle } from '../src/utils/grid.ts';
import { DOCUMENT_VERSION } from '../src/models/map.ts';

/** 現形式の地下接続を往復保存し、旧バージョンと旧接続の補完を拒否する。@param なし @returns なし */
function currentFormat(): void {
  const doc = createDocument(), facility = addFacility(doc, 2, 2), plan = createFloorplan(doc, facility, false); facility.floorplan = plan;
  plan.entrances = []; plan.site = rectangle({ x: 8, y: 8 }, { x: 11, y: 11 }); plan.floors['8,8'] = 'wood';
  installConnection(plan, { id: 'ladder', kind: 'ladder', stairKind: 'standard', direction: 'bottom', sourceLevel: 1, target: 0, width: 1, origin: { x: 2, y: 2 }, previousFloors: {} });
  assert.equal(doc.version, DOCUMENT_VERSION); assert.deepEqual(parseDocument(JSON.stringify(doc)), doc);
  for (const field of ['version', 'target', 'sourceLevel', 'width']) {
    const raw = JSON.parse(JSON.stringify(doc));
    if (field === 'version') raw.version = 1;
    else if (field === 'target') raw.facilities[0].floorplan.connections[0].target = 'basement';
    else delete raw.facilities[0].floorplan.connections[0][field];
    assert.throws(readOld);
    /** 旧形式または必須項目省略のデータを読む。@param なし @returns なし */
    function readOld(): void { parseDocument(JSON.stringify(raw)); }
  }
}
test('現保存形式を往復し旧バージョン・旧地下文字列・接続幅と元階の省略を拒否', currentFormat);
