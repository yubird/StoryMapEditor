import type { CommentData, WorkComment } from '../../src/features/comments/model.ts';
import { createFloorplan } from '../../src/features/floorplan/document.ts';
import { installConnection } from '../../src/features/floorplan/levels.ts';
import { addFacility } from '../../src/features/map/document.ts';
import { rectangle } from '../../src/utils/grid.ts';
import { TEST_REGION_ID } from './package-codec.ts';
import { singleFloorplanFixture } from './package.ts';

/** コメントの表示・削除で使う参照先を作る。@param layout 階や別施設のコメントも必要か @returns 地域、最初の施設、作品コメント */
export function commentFixture(layout: 'single' | 'upper-floor' | 'two-facilities' = 'single') {
  const { region, facility } = singleFloorplanFixture();
  const plan = facility.floorplan!;
  const chapter = crypto.randomUUID(), scene = crypto.randomUUID();
  const timestamp = '2026-11-11T00:00:00.000Z';
  const world: WorkComment = {
    commentId: crypto.randomUUID(), commentTarget: 'world', scenarioItemId: scene, order: 0,
    memo: 'ワールドの場面', position: { X: 8, Y: 12, SX: 0, SY: 0 },
    createdTimestamp: timestamp, updatedTimestamp: timestamp,
  };
  const floor: WorkComment = { ...world, commentId: crypto.randomUUID(), commentTarget: 'floorplan',
    regionId: TEST_REGION_ID, floorplanId: facility.floorplanId, floorId: 1, order: 1,
    position: { X: 2, Y: 3, SX: 0, SY: 0 }, memo: '1階の場面' };
  const data: CommentData = {
    scenarioItems: [{ id: chapter, parentId: null, value: 1, order: 0 }, { id: scene, parentId: chapter, value: 2, order: 0 }],
    comments: [world, floor, { ...world, commentId: crypto.randomUUID(), commentTarget: 'region', regionId: TEST_REGION_ID,
      scenarioItemId: chapter, position: { X: 0, Y: 0, SX: 0, SY: 0 }, memo: '地域の場面' }],
  };
  if (layout !== 'single') {
    plan.entrances = [];
    plan.site = rectangle({ x: 4, y: 4 }, { x: 31, y: 31 });
    for (const cell of plan.site) plan.floors[cell] = 'wood';
    installConnection(plan, { id: 'up', kind: 'stairs', stairKind: 'steep', length: 2.5, width: 1,
      direction: 'right', sourceLevel: 1, target: 2, origin: { x: 4, y: 3 }, previousFloors: {} });
    data.comments.push({ ...floor, commentId: crypto.randomUUID(), floorId: 2, order: 2, memo: '2階の場面' });
  }
  if (layout === 'two-facilities') {
    const other = addFacility(region, 10, 2);
    other.floorplan = createFloorplan(region, other, false);
    other.floorplanId = other.floorplan.id;
    data.comments.push({ ...floor, commentId: crypto.randomUUID(), floorplanId: other.floorplanId, order: 3, memo: '別施設の場面' });
  }
  region.workComments = { regionId: TEST_REGION_ID, layers: [{ name: '章', type: 'integer' }, { name: '話', type: 'integer', optional: true }], data };
  return { region, facility, data };
}
