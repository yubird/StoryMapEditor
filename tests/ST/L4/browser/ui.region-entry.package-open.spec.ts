/**
 * @file 作品を開いた後の地域入場制限と、検証に失敗した間取りを保存時にも保持することを確認する。
 * @see [地域と間取りの入場制限](../../../../docs/specs/L4/ui.region-entry.md)
 */
import { test, expect } from '@playwright/test';
import { createPackageZip } from '../../../../src/features/persistence/package-zip.ts';
import { WorkPackage } from '../../../../src/features/persistence/work-package.ts';
import { packageFixture } from '../../../helpers/package.ts';
import { encodeFixture } from '../../../helpers/package-codec.ts';
import { enterFloorplan, selectFacility } from '../../../helpers/canvas.ts';
import { installSaveStub, unpackWorkEntries } from '../../../helpers/package-open.ts';

test('Workerの検証中は地域をロックし、検証完了後に開ける', /** Worker開始を保留して検証中の操作と表示を確認する。@param fixture 画面 @returns 完了 */ async ({ page }) => {
  const doc = packageFixture(), { entries } = await unpackWorkEntries(await encodeFixture(JSON.stringify(doc)));
  const blob = await createPackageZip(entries, true, true);
  await page.goto('/');
  await page.evaluate(/** Workerへの要求を一時保留する。@param なし @returns なし */ () => {
    const Original = window.Worker;
    window.Worker = class extends Original {
      /** Workerを作り、開始要求を保留する。@param url WorkerURL @param options オプション @returns Worker */
      constructor(url: string | URL, options?: WorkerOptions) {
        super(url, options);
        const send = this.postMessage.bind(this);
        this.postMessage = /** 開始データを解放操作まで保持する。@param data 開始要求 @returns なし */ (data: unknown): void => { window.releasePackageRead = /** Workerを開始する。@param なし @returns なし */ () => send(data); };
      }
    };
  });
  await page.locator('#file').setInputFiles({ name: 'wait.smepkg', mimeType: 'application/x-smepkg', buffer: Buffer.from(await blob.arrayBuffer()) });
  const canvas = page.getByLabel('ワールド表示キャンバス'); await expect(canvas).toBeVisible();
  const box = (await canvas.boundingBox())!; await page.mouse.click(box.x + 32 + 2.5 * 16, box.y + 32 + 2.5 * 16);
  await expect(page.getByRole('button', { name: '地域を編集', exact: true })).toBeDisabled();
  await expect(page.locator('.world-info [data-selection-details]')).toContainText('検証中');
  await page.evaluate(/** Workerの検証を再開する。@param なし @returns なし */ () => window.releasePackageRead!());
  await expect(page.getByRole('button', { name: '地域を編集', exact: true })).toBeEnabled();
  await page.getByRole('button', { name: '地域を編集', exact: true }).click();
  await expect(page.locator('#map-tools')).toBeVisible();
  await selectFacility(page, doc.facilities[0]); await enterFloorplan(page); await expect(page.locator('#plan-tools')).toBeVisible();
});

test('検証エラーの地域をロックし、ワールド保存しても元の間取りを保持する', /** 不正な間取りの検出と保存時の保持を確認する。@param fixture 画面 @returns 完了 */ async ({ page }) => {
  const doc = packageFixture(), { entries, regionId, floorplanIds } = await unpackWorkEntries(new Uint8Array(await encodeFixture(JSON.stringify(doc))));
  const id = floorplanIds[0], path = `regions/${regionId}/floorplans/${id}.json`;
  const parsed = JSON.parse(new TextDecoder().decode(entries.get(path)!)) as { floorplan: { objects: unknown } };
  parsed.floorplan.objects = null;
  entries.set(path, new TextEncoder().encode(JSON.stringify(parsed)));
  const blob = await createPackageZip(entries, true, true);
  await page.goto('/'); await page.evaluate(installSaveStub);
  await page.locator('#file').setInputFiles({ name: 'broken-plan.smepkg', mimeType: 'application/x-smepkg', buffer: Buffer.from(await blob.arrayBuffer()) });
  const canvas = page.getByLabel('ワールド表示キャンバス'); await expect(canvas).toBeVisible();
  const box = (await canvas.boundingBox())!; await page.mouse.click(box.x + 32 + 2.5 * 16, box.y + 32 + 2.5 * 16);
  await expect(page.locator('.world-info [data-selection-details]')).toContainText('検証失敗');
  await expect(page.getByRole('button', { name: '地域を編集', exact: true })).toBeDisabled();
  await page.locator('.world-header [data-world-command=save]').click(); await expect(page.locator('.world-status')).toContainText('作品を保存しました');
  const content = await page.evaluate(/** 保存結果を取得する。@param なし @returns バイト列 */ () => Array.from(window.packageSaveState!.contents.at(-1)!));
  const savedWork = await WorkPackage.open(new Blob([Buffer.from(content)]));
  expect(Buffer.from(await savedWork.floorplanBytes(regionId, id))).toEqual(Buffer.from(entries.get(path)!));
});
