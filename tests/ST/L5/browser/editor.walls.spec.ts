import { pngPath } from '../../../helpers/evidence.ts';
import { enterFloorplan, canvasPoint, enterRegionFromWorld } from '../../../helpers/canvas.ts';
import { encodeFixture } from '../../../helpers/package-codec.ts';
import { test, expect, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { chooseErase, confirm, clickCell, drag, saved, applyOpeningPreset, begin, setRoom } from '../../../helpers/floorplan-editor.ts';

/** 壁上の分割区間の中央をShiftクリックする。@param page 画面 @param x 列位置 @param y 行位置 @returns 完了 */
async function eraseSegment(page: Page, x: number, y: number): Promise<void> {
  const at = await canvasPoint(page, { x: x / 4, y: y / 4 }); await page.locator('#map-canvas').click({ position: at, modifiers: ['Shift'] });
}

/** はみ出した壁の消去・建具位置維持・途中分割・建具の即時削除と履歴を検証する。@param fixture 画面 @returns 検証完了 */
async function eraseWorkflow({ page }: { page: Page }): Promise<void> {
  await begin(page); await confirm(page); const doc = await saved(page), plan = doc.facilities[0].floorplan!;
  plan.walls.push({ id: 'old-fence', kind: 'fence', start: { X: 0, SX: 3, Y: 1, SY: 0 }, end: { X: 6, SX: 1, Y: 1, SY: 0 } });
  plan.fixtures.push({ id: 'door', parentId: 'old-fence', kind: 'door', start: { X: 1, SX: 1, Y: 0, SY: 0 }, end: { X: 2, SX: 1, Y: 0, SY: 0 }, materialId: 'wood-door', material: '木戸', transparency: 0, configuration: { sillHeightCm: 0, openingHeightCm: 180, treatment: 'materials', segments: [{ materialId: 'wood', heightCm: 180 }] }, bodyState: 'closed' });
  await page.locator('#file').setInputFiles({ name: 'overhanging.smepkg', mimeType: 'application/x-smepkg', buffer: await encodeFixture(JSON.stringify(doc)) }); await enterRegionFromWorld(page); await expect(page.locator('#loading-dialog')).toBeHidden();
  await clickCell(page, 8, 8); await enterFloorplan(page);
  await page.getByRole('button', { name: '塀を描く', exact: true }).click(); await eraseSegment(page, 3.5, 4);
  let edited = (await saved(page)).facilities[0].floorplan!; expect(edited.walls[0].start).toEqual({ X: 1, SX: 0, Y: 1, SY: 0 }); expect(edited.fixtures[0].start).toEqual({ X: 1, SX: 0, Y: 0, SY: 0 });
  await eraseSegment(page, 24.5, 4); edited = (await saved(page)).facilities[0].floorplan!; expect(edited.walls[0].end).toEqual({ X: 6, SX: 0, Y: 1, SY: 0 });
  await eraseSegment(page, 6.5, 4); edited = (await saved(page)).facilities[0].floorplan!; expect(edited.walls).toHaveLength(2); expect(edited.fixtures[0].parentId).toBe(edited.walls[1].id); expect(edited.fixtures[0].start).toEqual({ X: 0, SX: 1, Y: 0, SY: 0 });
  await eraseSegment(page, 8.5, 4); await expect(page.getByRole('dialog')).toBeHidden(); expect((await saved(page)).facilities[0].floorplan!.fixtures).toHaveLength(0);
  await page.getByRole('button', { name: '戻す', exact: true }).click(); expect((await saved(page)).facilities[0].floorplan).toEqual(edited);
  await page.getByRole('button', { name: '戻す', exact: true }).click(); expect((await saved(page)).facilities[0].floorplan!.walls).toHaveLength(1);
  await page.getByRole('button', { name: 'やり直す', exact: true }).click(); expect((await saved(page)).facilities[0].floorplan).toEqual(edited);
}

test('Shiftクリックで塀・壁を1区間消去・建具位置保持・途中分割・建具の即時削除・Undo／Redo', eraseWorkflow);

/** PNG出力を読み取る。@param page 画面 @returns PNGバイト列 */
async function pngBytes(page: Page): Promise<Buffer> {
  const waiting = page.waitForEvent('download'); await page.getByRole('button', { name: 'PNG出力' }).click(); await page.getByRole('dialog').getByRole('button', { name: '確定', exact: true }).click(); const download = await waiting; return readFile((await download.path())!);
}

/** 圧縮方式によらずPNGの画素を比較する。@param page 画面 @param before 前画像 @param after 後画像 @returns 画素差の数と最初の位置 */
async function pixelDifference(page: Page, before: Buffer, after: Buffer): Promise<{ count: number; first: number; maxDelta: number }> {
  return page.evaluate(compareImages, [before.toString('base64'), after.toString('base64')]);
  /** PNGを復号してRGBA画素を比較する。@param images Base64画像2枚 @returns 差分画素数と先頭位置 */
  async function compareImages(images: string[]): Promise<{ count: number; first: number; maxDelta: number }> {
    const data: Uint8ClampedArray[] = [];
    for (const image of images) {
      const binary = atob(image), bytes = new Uint8Array(binary.length); for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' })), canvas = document.createElement('canvas'); canvas.width = bitmap.width; canvas.height = bitmap.height;
      const ctx = canvas.getContext('2d')!; ctx.drawImage(bitmap, 0, 0); data.push(ctx.getImageData(0, 0, canvas.width, canvas.height).data); bitmap.close();
    }
    let count = 0, first = -1, maxDelta = 0;
    for (let i = 0; i < data[0].length; i += 4) if (data[0][i] !== data[1][i] || data[0][i + 1] !== data[1][i + 1] || data[0][i + 2] !== data[1][i + 2] || data[0][i + 3] !== data[1][i + 3]) { if (first < 0) first = i / 4; count++; for (let c = 0; c < 4; c++) maxDelta = Math.max(maxDelta, Math.abs(data[0][i + c] - data[1][i + c])); }
    return { count, first, maxDelta };
  }
}

/** ユーザ操作による接続・確認取消・見た目維持・再カット・履歴を検証する。@param fixture 画面 @returns 検証完了 */
async function extensionWorkflow({ page }: { page: Page }): Promise<void> {
  await begin(page); await confirm(page);
  await page.getByRole('button', { name: '塀を描く', exact: true }).click(); await drag(page, [4, 4], [12, 4]);
  await page.getByRole('button', { name: '戸を置く', exact: true }).click(); await drag(page, [6, 4], [10, 4]);
  await page.getByRole('button', { name: '塀を描く', exact: true }).click(); await drag(page, [12, 4], [20, 4]);
  let before = (await saved(page)).facilities[0].floorplan!; expect(before.walls).toHaveLength(2);
  await page.getByRole('button', { name: '戸を置く', exact: true }).click(); await drag(page, [14, 4], [18, 4]); before = (await saved(page)).facilities[0].floorplan!;
  const image = await pngBytes(page);
  await page.getByRole('button', { name: '塀・壁の再接続', exact: true }).click(); await expect(page.getByRole('dialog')).toContainText('2面の連続する塀・壁が存在します。接続しますか？'); await page.getByRole('dialog').getByRole('button', { name: 'キャンセル', exact: true }).click(); expect((await saved(page)).facilities[0].floorplan).toEqual(before);
  await page.getByRole('button', { name: '塀・壁の再接続', exact: true }).click(); await page.getByRole('dialog').getByRole('button', { name: '接続', exact: true }).click();
  await expect(page.locator('#plan-tools').getByRole('button', { name: '選択', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#map-canvas')).toBeFocused();
  const after = (await saved(page)).facilities[0].floorplan!; expect(after.walls).toHaveLength(1); expect(after.walls[0].id).toBe(before.walls[0].id); expect(after.walls[0].end.X).toBe(5); expect(after.fixtures[0]).toEqual(before.fixtures[0]); expect(after.fixtures[1].parentId).toBe(after.walls[0].id); expect(after.fixtures[1].start.X).toBe(2); expect(after.fixtures[1].start.SX).toBe(2); expect(await pixelDifference(page, image, await pngBytes(page))).toEqual({ count: 0, first: -1, maxDelta: 0 });
  await page.getByRole('button', { name: '戻す', exact: true }).click(); expect((await saved(page)).facilities[0].floorplan).toEqual(before);
  await page.getByRole('button', { name: 'やり直す', exact: true }).click(); expect((await saved(page)).facilities[0].floorplan).toEqual(after);
  await page.getByRole('button', { name: 'カット', exact: true }).click(); await page.locator('#map-canvas').click({ position: { x: 32 + 12 * 8, y: 32 + 4 * 8 } }); expect((await saved(page)).facilities[0].floorplan!.walls).toHaveLength(2);
  await page.getByRole('button', { name: '塀・壁の再接続', exact: true }).click(); await page.getByRole('dialog').getByRole('button', { name: '接続', exact: true }).click(); expect((await saved(page)).facilities[0].floorplan).toEqual(after);
}

test('壁・塀をボタンで接続・確認取消・PNG見た目維持・建具保持・カット再接続・Undo／Redo', extensionWorkflow);

/** Commandを押して建具上からも壁をドラッグする。@param page 画面 @param a 始点 @param b 終点 @returns 完了 */
async function moveWall(page: Page, a: [number, number], b: [number, number]): Promise<void> {
  await page.keyboard.down('Meta'); await drag(page, a, b); await page.keyboard.up('Meta');
}

/** 壁移動・全建具追従・交差取消・平行間隔制限・カットと素材選択を検証する。@param fixture 画面 @returns 検証完了 */
async function wallEditingWorkflow({ page }: { page: Page }): Promise<void> {
  await begin(page); await confirm(page);
  await page.getByRole('button', { name: '壁を描く', exact: true }).click(); await drag(page, [4, 8], [20, 8]);
  await page.getByRole('button', { name: '戸を置く', exact: true }).click(); await drag(page, [6, 8], [10, 8]);
  await page.getByRole('button', { name: '窓を置く', exact: true }).click(); await drag(page, [14, 8], [18, 8]);
  await page.locator('#plan-tools').getByRole('button', { name: '選択', exact: true }).click(); const before = (await saved(page)).facilities[0].floorplan!;
  await drag(page, [12, 8], [12, 12]); let plan = (await saved(page)).facilities[0].floorplan!; expect(plan.walls[0].start.Y).toBe(3); expect(plan.fixtures).toEqual(before.fixtures);
  await page.getByRole('button', { name: '戻す', exact: true }).click(); expect((await saved(page)).facilities[0].floorplan).toEqual(before); await page.getByRole('button', { name: 'やり直す', exact: true }).click();
  await page.getByRole('button', { name: '塀を描く', exact: true }).click(); await drag(page, [4, 20], [20, 20]);
  await page.getByRole('button', { name: '戸を置く', exact: true }).click(); await drag(page, [6, 20], [10, 20]);
  await page.locator('#plan-tools').getByRole('button', { name: '選択', exact: true }).click(); const gate = (await saved(page)).facilities[0].floorplan!.fixtures[2]; await drag(page, [12, 20], [12, 18]); plan = (await saved(page)).facilities[0].floorplan!; expect(plan.walls[1].start.SY).toBe(2); expect(plan.fixtures[2]).toEqual(gate);
  await page.getByRole('button', { name: '壁を描く', exact: true }).click(); await drag(page, [12, 14], [12, 22]);
  const crossed = (await saved(page)).facilities[0].floorplan!; await page.locator('#plan-tools').getByRole('button', { name: '選択', exact: true }).click(); await moveWall(page, [8, 12], [8, 16]);
  await expect(page.locator('#toast')).toContainText('横切る'); expect((await saved(page)).facilities[0].floorplan).toEqual(crossed);
  await page.getByRole('button', { name: '戻す', exact: true }).click();
  await moveWall(page, [12, 12], [12, 20]); await expect(page.locator('#toast')).toContainText('1セル'); plan = (await saved(page)).facilities[0].floorplan!;
  const movingId = before.walls[0].id; const moving = plan.walls.find(matchesMoving)!; expect(moving.start.Y).toBe(4); expect(moving.start.SY).toBe(1); expect(plan.fixtures.slice(0, 2)).toEqual(before.fixtures);
  /** 最初の壁を照合する。@param wall 壁 @returns 対象か */
  function matchesMoving(wall: { id: string }): boolean { return wall.id === movingId; }
  await page.getByRole('button', { name: '塀を描く', exact: true }).click(); await drag(page, [6, 17], [10, 17]); await expect(page.locator('#toast')).toContainText('1セル'); expect((await saved(page)).facilities[0].floorplan).toEqual(plan);
  await page.locator('#plan-tools').getByRole('button', { name: '選択', exact: true }).click();
  await page.locator('#map-canvas').click({ position: { x: 32 + 8 * 8, y: 32 + 17 * 8 } }); await expect(page.getByRole('button', { name: '始点・終点を変更', exact: true })).toHaveCount(0); await applyOpeningPreset(page, 'door');
  plan = (await saved(page)).facilities[0].floorplan!; expect(plan.fixtures[0].configuration?.treatment).toBe('opening');
  await page.getByRole('button', { name: 'カット', exact: true }).click(); await page.locator('#map-canvas').click({ position: { x: 32 + 8 * 8, y: 32 + 17 * 8 } }); await expect(page.locator('#toast')).toContainText('建具の途中');
  await page.locator('#map-canvas').click({ position: { x: 32 + 12 * 8, y: 32 + 17 * 8 } }); plan = (await saved(page)).facilities[0].floorplan!; expect(plan.walls).toHaveLength(3);
  const right = plan.walls[2], cutWindow = plan.fixtures[1]; expect(cutWindow.parentId).toBe(right.id); expect(cutWindow.start.SX).toBe(2);
  await page.locator('#plan-tools').getByRole('button', { name: '選択', exact: true }).click(); await moveWall(page, [16, 17], [16, 14]); plan = (await saved(page)).facilities[0].floorplan!; expect(plan.walls[2].start.Y).toBe(3); expect(plan.walls[2].start.SY).toBe(2); expect(plan.fixtures[1]).toEqual(cutWindow); expect(plan.walls[1].start.SY).toBe(1);
  await moveWall(page, [16, 14], [8, 14]); plan = (await saved(page)).facilities[0].floorplan!; expect(plan.walls[2].start.X).toBe(1); expect(plan.fixtures[1]).toEqual(cutWindow); await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.locator('#map-canvas').click({ position: { x: 32 + 8 * 8, y: 32 + 14 * 8 } }); await applyOpeningPreset(page, 'window');
  plan = (await saved(page)).facilities[0].floorplan!; expect(plan.fixtures[1].configuration?.treatment).toBe('opening');
  await page.screenshot({ path: pngPath('wall-move-cut.png') });
  const file = await saved(page); await page.locator('#file').setInputFiles({ name: 'moved-cut.smepkg', mimeType: 'application/x-smepkg', buffer: await encodeFixture(JSON.stringify(file)) }); await enterRegionFromWorld(page); await expect(page.locator('#loading-dialog')).toBeHidden(); expect(await saved(page)).toEqual(file);
}

test('壁・塀の通常ドラッグ移動・建具追従・交差取消・間隔制限・カット・素材選択・保存', wallEditingWorkflow);

/** 壁の全削除・部分削除・消しゴムで崩れた部屋を確認解除し、取消と履歴を確認する。@param fixture 画面 @returns 検証完了 */
async function invalidRoomWorkflow({ page }: { page: Page }): Promise<void> {
  for (const mode of ['delete', 'segment', 'erase'] as const) {
    await begin(page); await confirm(page); await page.getByRole('button', { name: '壁を描く', exact: true }).click();
    for (const [a, b] of [[[8, 8], [16, 8]], [[16, 8], [16, 12]], [[16, 12], [8, 12]], [[8, 12], [8, 8]], [[12, 8], [12, 12]], [[20, 8], [24, 8]], [[24, 8], [24, 12]], [[24, 12], [20, 12]], [[20, 12], [20, 8]]] as [number[], number[]][]) await drag(page, a as [number, number], b as [number, number]);
    await page.getByRole('button', { name: '板張り', exact: true }).click(); await clickCell(page, 9, 9);
    await setRoom(page, 9, 9, '左室'); await setRoom(page, 13, 9, '右室'); await setRoom(page, 21, 9, '別室');
    const original = (await saved(page)).facilities[0].floorplan!;
    await removeSharedWall(); await expect(page.getByRole('dialog')).toContainText('部屋の設定を解除'); await expect(page.getByRole('dialog')).toContainText('左室'); await expect(page.getByRole('dialog')).toContainText('右室'); await expect(page.getByRole('dialog')).not.toContainText('別室');
    await page.getByRole('dialog').getByRole('button', { name: 'キャンセル', exact: true }).click(); expect((await saved(page)).facilities[0].floorplan).toEqual(original);
    await removeSharedWall(); await page.getByRole('dialog').getByRole('button', { name: '設定を解除して続ける', exact: true }).click();
    const changed = (await saved(page)).facilities[0].floorplan!; expect(changed.rooms).toHaveLength(1); expect(changed.rooms[0].name).toBe('別室'); expect(changed.floors).toEqual(original.floors);
    await page.getByRole('button', { name: '戻す', exact: true }).click(); expect((await saved(page)).facilities[0].floorplan).toEqual(original);
    await page.getByRole('button', { name: 'やり直す', exact: true }).click(); expect((await saved(page)).facilities[0].floorplan).toEqual(changed);
    /** 試験経路に応じて共有壁を削除する。@param なし @returns 操作完了 */
    async function removeSharedWall(): Promise<void> {
      if (mode === 'erase') { await chooseErase(page, 'walls'); await clickCell(page, 12, 10); }
      else {
        await page.getByRole('button', { name: '選択', exact: true }).click();
        // 部屋名の文字領域に重ならない共有壁の下側を選ぶ。
        const at = await canvasPoint(page, { x: 3, y: 2.875 }); await page.locator('#map-canvas').click({ position: at, modifiers: mode === 'segment' ? ['Shift'] : [] });
        if (mode === 'delete') await page.getByRole('button', { name: '壁を削除', exact: true }).click();
      }
    }
  }
}

test('壁の削除で共有する部屋を確認解除・影響のない部屋と床を保持・取消とUndo／Redo', invalidRoomWorkflow);
