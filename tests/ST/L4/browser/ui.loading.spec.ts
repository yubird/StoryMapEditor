/**
 * @file 読込中に操作を制限し、読込終了後に操作を再開できることを確認する。
 * @see [作品を開く・閉じる](../../../../docs/specs/L4/ui.document-open.md)
 */
import { pngPath } from '../../../helpers/evidence.ts';
import { enterRegionFromWorld } from '../../../helpers/canvas.ts';
import { test, expect, type Page } from '@playwright/test';
import { encodeFixture } from '../../../helpers/package-codec.ts';
import { createDocument } from '../../../../src/features/map/document.ts';

/** 遅い読み込み中の表示、Escape抑止、完了・失敗・取消後の復帰を検証する。@param fixture 画面 @returns 完了 */
async function loadingFeedback({ page }: { page: Page }): Promise<void> {
  await page.goto('/'); await page.evaluate(delayRead);
  const doc = createDocument(16, 16); doc.name = '読み込み確認';
  const file = { name: 'loading.smepkg', mimeType: 'application/x-smepkg', buffer: await encodeFixture(JSON.stringify(doc)) };
  await page.keyboard.press('Tab');
  await page.locator('#file').setInputFiles(file);
  const indicator = page.locator('#loading-dialog'); await expect(indicator).toBeVisible(); await expect(indicator).toContainText('読み込んでいます…'); await expect(page.locator('#status')).not.toHaveText('読み込んでいます…'); await expect(page.locator('#toast')).toBeHidden();
  await expect(indicator).toBeFocused();
  await expect(indicator).toHaveCSS('outline-style', 'none');
  await expect(indicator.locator('.loading-spinner')).toBeVisible(); await expect(indicator.locator('#loading-detail')).toHaveText('マップを開く準備をしています');
  await page.emulateMedia({ reducedMotion: 'reduce' }); await expect(indicator.locator('.loading-spinner')).toHaveCSS('animation-name', 'none'); await page.emulateMedia({ reducedMotion: 'no-preference' }); await expect(indicator.locator('.loading-spinner')).toHaveCSS('animation-name', 'loading-spin');
  await page.keyboard.press('Escape'); await expect(indicator).toBeVisible(); await page.screenshot({ path: pngPath('loading-indicator.png') });
  await page.evaluate(releaseRead); await expect(indicator).not.toBeVisible(); await expect(page.locator('#toast')).toBeHidden(); await enterRegionFromWorld(page); await expect(page.locator('#toast')).toBeHidden();
  await page.locator('#file').setInputFiles({ name: 'broken.smepkg', mimeType: 'application/x-smepkg', buffer: Buffer.from('broken') });
  await expect(page.locator('#toast')).toHaveClass('toast error'); await expect(indicator).not.toBeVisible(); await expect(page.locator('#map-name')).toContainText(doc.name);
  await page.getByRole('button', { name: '水域', exact: true }).click(); await page.locator('#map-canvas').click({ position: { x: 36, y: 36 } });
  await page.locator('#file').setInputFiles(file); await expect(page.getByRole('dialog')).toContainText('保存していない編集があります'); await expect(indicator).not.toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: 'キャンセル', exact: true }).click(); await expect(page.locator('#status')).toHaveText('読み込みをキャンセルしました。'); await expect(page.locator('#toast')).toHaveText('読み込みをキャンセルしました。'); await expect(page.locator('#toast')).toBeVisible(); await expect(page.locator('#undo').getByRole('button')).toBeEnabled();
  /** ファイルの最初のチャンクを明示的に解放するまで遅延させる。@param なし @returns なし */
  function delayRead(): void {
    const original = Blob.prototype.stream; const gate = new Promise<void>(hold);
    /** テスト用の読込再開を登録する。@param resolve 再開通知 @returns なし */
    function hold(resolve: () => void): void { (window as Window & { releaseLoad?: () => void }).releaseLoad = resolve; }
    /** Blobの読み出しを遅延する。@param なし @returns 遅延ストリーム */
    function stream(this: Blob): ReadableStream<Uint8Array<ArrayBuffer>> { return original.call(this).pipeThrough(new TransformStream({ transform })); }
    /** チャンクを再開後に転送する。@param chunk 読み出したデータ @param controller 転送先 @returns 転送完了 */
    async function transform(chunk: Uint8Array<ArrayBuffer>, controller: TransformStreamDefaultController<Uint8Array<ArrayBuffer>>): Promise<void> { await gate; controller.enqueue(chunk); }
    Blob.prototype.stream = stream;
  }
  /** 読み込み遅延を解放する。@param なし @returns なし */
  function releaseRead(): void { (window as Window & { releaseLoad?: () => void }).releaseLoad?.(); }
}
test('読込中表示・Escape抑止・成功と破損と未保存取消後の復帰', loadingFeedback);
