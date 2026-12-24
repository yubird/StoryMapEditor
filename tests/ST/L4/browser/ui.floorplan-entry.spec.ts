/**
 * @file 間取りの検証結果と読込状態に応じて地域や施設へ入れることを確認する。
 * @see [地域と間取りの入場制限](../../../../docs/specs/L4/ui.region-entry.md)
 */
import { test, expect } from '@playwright/test';
import { createPackageZip } from '../../../../src/features/persistence/package-zip.ts';
import { packageFixture } from '../../../helpers/package.ts';
import { encodeFixture } from '../../../helpers/package-codec.ts';
import { selectFacility } from '../../../helpers/canvas.ts';
import { openPackage, unpackWorkEntries } from '../../../helpers/package-open.ts';

test('間取りの参照エラーはWorkerで検出し、ワールド画面で遷移をロックする', /** 間取り単位の読み込み失敗をワールド検証で検出することを確認する。@param fixture 画面 @returns 完了 */ async ({ page }) => {
  const doc = packageFixture(), { entries, regionId, floorplanIds } = await unpackWorkEntries(new Uint8Array(await encodeFixture(JSON.stringify(doc))));
  const path = `regions/${regionId}/floorplans/${floorplanIds[0]}.json`;
  const parsed = JSON.parse(new TextDecoder().decode(entries.get(path)!)) as { facilityId: string };
  parsed.facilityId = 'wrong';
  entries.set(path, new TextEncoder().encode(JSON.stringify(parsed)));
  await page.goto('/');
  await page.locator('#file').setInputFiles({ name: 'bad-plan.smepkg', mimeType: 'application/x-smepkg', buffer: Buffer.from(await (await createPackageZip(entries)).arrayBuffer()) });
  const canvas = page.getByLabel('ワールド表示キャンバス'); await expect(canvas).toBeVisible();
  const box = (await canvas.boundingBox())!; await page.mouse.click(box.x + 32 + 2.5 * 16, box.y + 32 + 2.5 * 16);
  await expect(page.locator('.world-info [data-selection-details]')).toContainText('ID が一致しません');
  await expect(page.getByRole('button', { name: '地域を編集', exact: true })).toBeDisabled();
  await expect(page.locator('#loading-dialog')).toBeHidden();
});

/** 間取りの展開を明示的に再開するまで止める。@param なし @returns なし */
function delayPackageRead(): void {
  const original = Blob.prototype.stream; let release!: () => void;
  const gate = new Promise<void>(/** 再開通知を保持する。@param resolve 再開 @returns なし */ resolve => { release = resolve; });
  Blob.prototype.stream = stream;
  /** 展開チャンクを遅らせる。@param なし @returns ストリーム */
  function stream(this: Blob): ReadableStream<Uint8Array<ArrayBuffer>> { return original.call(this).pipeThrough(new TransformStream({ transform })); }
  /** 再開後にチャンクを流す。@param chunk 内容 @param controller 出力先 @returns 完了 */
  async function transform(chunk: Uint8Array<ArrayBuffer>, controller: TransformStreamDefaultController<Uint8Array<ArrayBuffer>>): Promise<void> { await gate; controller.enqueue(chunk); }
  /** 遅延を解除する。@param なし @returns なし */
  function resume(): void { Blob.prototype.stream = original; release(); }
  window.releasePackageRead = resume;
}

test('間取りへの入場とアンロード後の再入場で読み込み表示を出す', /** 再取得と読み込み中の操作抑止を確認する。@param fixture 画面 @returns 完了 */ async ({ page }) => {
  const doc = packageFixture(); await openPackage(page, doc);
  for (let i = 0; i < 2; i++) {
    await selectFacility(page, doc.facilities[0]); await page.evaluate(delayPackageRead);
    await page.getByRole('button', { name: '間取りを編集', exact: true }).click();
    const dialog = page.locator('#loading-dialog'); await expect(dialog).toBeVisible(); await expect(dialog).toContainText('間取りを開く準備');
    await page.keyboard.press('Escape'); await expect(dialog).toBeVisible();
    await page.evaluate(/** 読み込みを再開する。@param なし @returns なし */ () => window.releasePackageRead!());
    await expect(page.locator('#plan-tools')).toBeVisible(); await expect(dialog).toBeHidden();
    await page.locator('[data-action=map-back]').click(); await expect(page.locator('#map-tools')).toBeVisible();
  }
});
