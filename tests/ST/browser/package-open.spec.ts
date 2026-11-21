import { test, expect, type Page } from '@playwright/test';
import { addFacility } from '../../../src/features/map/document.ts';
import { createPackageZip, PackageZip } from '../../../src/features/persistence/package-zip.ts';
import { WorkPackage } from '../../../src/features/persistence/work-package.ts';
import { parseMapModel } from '../../../src/features/persistence/files.ts';
import { packageFixture } from '../../helpers/package.ts';
import { decodeFixture, encodeFixture } from '../../helpers/package-codec.ts';
import { enterFloorplan, enterRegionFromWorld, requestFloorplan, selectFacility, canvasPoint } from '../../helpers/canvas.ts';
import type { MapDocument } from '../../../src/models/map.ts';
import { applyPalette } from '../../../src/features/palette/palette.ts';

interface SaveState { outcome: 'save' | 'cancel' | 'fail'; contents: Uint8Array[]; pause?: boolean; release?: () => void }
declare global { interface Window { packageSaveState?: SaveState; releasePackageRead?: () => void } }

/** 保存の成功・取消・失敗を画面から再現する。@param なし @returns なし */
function installSaveStub(): void {
  window.packageSaveState = { outcome: 'save', contents: [] };
  /** 保存内容を保持し、指定された結果を返す。@param content 内容 @param filename 保存名 @param format 形式 @returns 保存結果 */
  async function saveFile(content: string | Uint8Array, filename: string, format: string): Promise<boolean> {
    void filename; if (format !== 'smepkg' || !(content instanceof Uint8Array)) throw new Error('作品パッケージのバイト列が必要です。');
    const state = window.packageSaveState!;
    if (state.pause) await new Promise<void>(/** IPCの応答をテストから制御する。@param resolve 保存再開 @returns なし */ resolve => { state.release = resolve; });
    if (state.outcome === 'fail') throw new Error('テスト用の保存失敗');
    if (state.outcome === 'cancel') return false; state.contents.push(content); return true;
  }
  /** ファイル選択の通知を受ける。@param なし @returns 完了 */
  async function setProjectFile(): Promise<boolean> { return false; }
  /** 閲覧状態の通知を受ける。@param なし @returns 完了 */
  async function setReadOnly(): Promise<void> {}
  /** ファイル選択のスタブ。@param なし @returns 取消 */
  async function chooseProjectFile(): Promise<null> { return null; }
  /** パス確定のスタブ。@param なし @returns 完了 */
  async function acceptProjectPath(): Promise<void> {}
  /** 閲覧ファイルを持たないスタブでは再読み込みを拒否する。@param なし @returns 失敗 */
  async function reloadProjectFile(): Promise<never> { throw new Error('再読み込み元がありません。'); }
  /** 状態通知を受ける。@param なし @returns なし */
  function setCommandState(): void {}
  /** メニュー通知を受ける。@param なし @returns なし */
  function onAction(): void {}
  /** Finder通知を受けるスタブ。@param なし @returns なし */
  function onExternalOpen(): void {}
  /** Finderのファイルを持たないスタブ。@param なし @returns エラー */
  async function takeExternalFile(): Promise<{error:string}> { return {error:'ファイルがありません。'}; }
  window.desktop = { saveFile, setProjectFile, setReadOnly, chooseProjectFile, acceptProjectPath, reloadProjectFile, setCommandState, onAction, onExternalOpen, takeExternalFile };
}

/** 試験用作品パッケージを開き、保存結果の制御と地域画面への遷移を準備する。@param page 画面 @param doc 地域文書 @param enter 地域まで入るか @returns 完了 */
async function openPackage(page: Page, doc: MapDocument, enter = true): Promise<void> {
  const bytes = encodeFixture(JSON.stringify(doc));
  await page.goto('/'); await page.evaluate(installSaveStub);
  await page.locator('#file').setInputFiles({ name: 'test.smepkg', mimeType: 'application/x-smepkg', buffer: bytes });
  if (enter) await enterRegionFromWorld(page);
}

/** 敷地を一箇所追加して未保存変更を作る。@param page 画面 @param x 基準セル X @returns 完了 */
async function editSite(page: Page, x = 1): Promise<void> {
  await page.getByRole('button', { name: '敷地を塗る', exact: true }).click();
  await page.locator('#map-canvas').click({ position: await canvasPoint(page, { x: x + .5, y: 1.5 }) });
  await expect(page.locator('#undo')).toBeEnabled();
}

/** 戻る際の保存・破棄を選択する。@param page 画面 @param choice 選択内容 @returns 完了 */
async function leaveChoice(page: Page, choice: '保存して戻る' | '変更を破棄して戻る'): Promise<void> {
  await page.locator('[data-action=map-back]').click();
  const dialog = page.getByRole('dialog'); await expect(dialog).toContainText('間取りの編集を保存しますか');
  await dialog.getByRole('combobox').selectOption(choice); await dialog.getByRole('button', { name: '実行', exact: true }).click();
}

/** 画面から保存したファイルを再読込する。@param page 画面 @returns 最後に保存した地域文書 */
async function savedDocument(page: Page): Promise<MapDocument> {
  const content = await page.evaluate(/** 最後の保存内容を取得する。@param なし @returns バイト列 */ () => Array.from(window.packageSaveState!.contents.at(-1)!));
  return parseMapModel(decodeFixture(Buffer.from(content)).toString());
}

/** v6.0作品パッケージ内の全エントリを展開して編集用に返す。@param bytes 作品パッケージバイト列 @returns パスとバイト列の対応、地域ID、間取りID */
async function unpackWorkEntries(bytes: Uint8Array<ArrayBuffer>): Promise<{ entries: Map<string, Uint8Array<ArrayBuffer>>; regionId: string; floorplanIds: string[] }> {
  const blob = new Blob([bytes]), zip = await PackageZip.open(blob), work = await WorkPackage.open(blob);
  const regionId = work.regions[0].id, floorplanIds = [...(work.floorplans.get(regionId) ?? [])];
  const entries = new Map<string, Uint8Array<ArrayBuffer>>();
  for (const path of zip.names()) entries.set(path, new Uint8Array(await zip.read(path)));
  return { entries, regionId, floorplanIds };
}

test('間取りから戻る際のキャンセル・保存取消・保存失敗・破棄と再読込', /** 戻る処理の各分岐を確認する。@param fixture 画面 @returns 完了 */ async ({ page }) => {
  const doc = packageFixture(), facility = doc.facilities[0]; await openPackage(page, doc);
  await selectFacility(page, facility); await enterFloorplan(page); await editSite(page);
  await page.locator('[data-action=map-back]').click(); await page.getByRole('dialog').getByRole('button', { name: 'キャンセル', exact: true }).click();
  await expect(page.locator('#plan-tools')).toBeVisible(); await expect(page.locator('#undo')).toBeEnabled();
  await page.evaluate(/** 保存を取消にする。@param なし @returns なし */ () => { window.packageSaveState!.outcome = 'cancel'; });
  await leaveChoice(page, '保存して戻る'); await expect(page.locator('#loading-dialog')).toBeHidden(); await expect(page.locator('#plan-tools')).toBeVisible(); await expect(page.locator('#undo')).toBeEnabled();
  await page.evaluate(/** 保存を失敗にする。@param なし @returns なし */ () => { window.packageSaveState!.outcome = 'fail'; });
  await leaveChoice(page, '保存して戻る'); await expect(page.locator('#toast')).toContainText('テスト用の保存失敗'); await expect(page.locator('#plan-tools')).toBeVisible(); await expect(page.locator('#loading-dialog')).toBeHidden();
  await leaveChoice(page, '変更を破棄して戻る'); await expect(page.locator('#map-tools')).toBeVisible(); await expect(page.locator('#undo')).toBeDisabled();
  await selectFacility(page, facility); await enterFloorplan(page);
  await page.evaluate(/** 保存を成功にする。@param なし @returns なし */ () => { window.packageSaveState!.outcome = 'save'; });
  await page.locator('[data-action=save]').first().click(); await expect(page.locator('#status')).toHaveText('保存ファイルを書き出しました。');
  const saved = await savedDocument(page); expect(saved.facilities[0].floorplan!.site).toEqual(facility.floorplan!.site); expect(saved.facilities[1].floorplan!.objects[0].name).toBe('棚');
  await page.locator('[data-action=map-back]').click(); await expect(page.locator('#map-tools')).toBeVisible();
});

test('共有パレット削除の保存取消・失敗では編集と履歴を保持する', /** 削除確定時の保存失敗を確認する。@param fixture 画面 @returns 完了 */ async ({ page }) => {
  const doc = packageFixture(), facility = doc.facilities[0]; doc.palettes.map.push({ id: 'used', name: '使用色', color: '#123456' }); applyPalette(doc, 'map', facility, 'used');
  await openPackage(page, doc); await page.getByRole('button', { name: '水域', exact: true }).click();
  await page.locator('#map-canvas').click({ position: await canvasPoint(page, { x: 1.5, y: 1.5 }) }); await expect(page.locator('#undo')).toBeEnabled();
  for (const outcome of ['cancel', 'fail'] as const) {
    await page.evaluate(/** 保存結果を設定する。@param value 保存結果 @returns なし */ value => { window.packageSaveState!.outcome = value; }, outcome);
    await page.getByRole('button', { name: 'カラーパレット', exact: true }).click();
    await page.locator('.palette-editor').getByRole('button', { name: '使用色を削除', exact: true }).click();
    await page.getByRole('dialog').filter({ hasText: '使用中の色を削除' }).getByRole('button', { name: '削除', exact: true }).click();
    await page.locator('.palette-editor').getByRole('button', { name: '確定', exact: true }).click();
    await page.getByRole('dialog').filter({ hasText: '色の削除を保存' }).getByRole('button', { name: '保存する', exact: true }).click();
    await expect(page.locator('#loading-dialog')).toBeHidden(); await expect(page.locator('#undo')).toBeEnabled();
    if (outcome === 'fail') await expect(page.locator('#toast')).toContainText('テスト用の保存失敗');
    await page.getByRole('button', { name: 'カラーパレット', exact: true }).click(); await expect(page.locator('.palette-editor input[name=name]').nth(1)).toHaveValue('使用色');
    await page.locator('.palette-editor').getByRole('button', { name: 'キャンセル', exact: true }).click();
  }
  expect(await page.evaluate(/** 保存回数を返す。@param なし @returns 保存回数 */ () => window.packageSaveState!.contents.length)).toBe(0);
});

test('保存して戻る・再編集の破棄・未表示の間取りを含む地域保存', /** 保存後のアンロードと再取得を確認する。@param fixture 画面 @returns 完了 */ async ({ page }) => {
  const doc = packageFixture(), facility = doc.facilities[0]; await openPackage(page, doc);
  await selectFacility(page, facility); await enterFloorplan(page); await editSite(page);
  await leaveChoice(page, '保存して戻る'); await expect(page.locator('#map-tools')).toBeVisible();
  const first = await savedDocument(page); expect(first.facilities[0].floorplan!.site.length).toBeGreaterThan(facility.floorplan!.site.length);
  await selectFacility(page, facility); await enterFloorplan(page); await editSite(page, 3);
  await leaveChoice(page, '変更を破棄して戻る'); await expect(page.locator('#map-tools')).toBeVisible();
  await page.locator('[data-action=save]').first().click(); await expect(page.locator('#status')).toHaveText('保存ファイルを書き出しました。');
  const saved = await savedDocument(page); expect(saved.facilities[0].floorplan).toEqual(first.facilities[0].floorplan); expect(saved.facilities[1].floorplan).toEqual(first.facilities[1].floorplan);
  await selectFacility(page, doc.facilities[1]); await enterFloorplan(page); await expect(page.locator('#map-name')).toContainText('第二施設');
});

test('初回間取りの破棄と保存・再入場', /** 新規間取りの保存状態を確認する。@param fixture 画面 @returns 完了 */ async ({ page }) => {
  const doc = packageFixture(), facility = addFacility(doc, 12, 10); facility.name = '新規施設'; await openPackage(page, doc);
  await selectFacility(page, facility); await requestFloorplan(page); await page.getByRole('dialog').getByRole('combobox').selectOption('引き継がない'); await page.getByRole('dialog').getByRole('button', { name: '確定', exact: true }).click();
  await leaveChoice(page, '変更を破棄して戻る'); await expect(page.locator('#map-tools')).toBeVisible();
  await selectFacility(page, facility); await requestFloorplan(page); await expect(page.getByRole('dialog')).toContainText('間取りを作成'); await page.getByRole('dialog').getByRole('button', { name: '確定', exact: true }).click();
  await leaveChoice(page, '保存して戻る'); await expect(page.locator('#map-tools')).toBeVisible();
  await selectFacility(page, facility); await enterFloorplan(page); await expect(page.locator('#map-name')).toContainText('新規施設');
  expect((await savedDocument(page)).facilities[2].floorplan).toBeDefined();
});

test('間取りの参照エラーはWorkerで検出し、ワールド画面で遷移をロックする', /** 間取り単位の読み込み失敗をワールド検証で検出することを確認する。@param fixture 画面 @returns 完了 */ async ({ page }) => {
  const doc = packageFixture(), { entries, regionId, floorplanIds } = await unpackWorkEntries(new Uint8Array(encodeFixture(JSON.stringify(doc))));
  const path = `regions/${regionId}/floorplans/${floorplanIds[0]}.json`;
  const parsed = JSON.parse(new TextDecoder().decode(entries.get(path)!)) as { facilityId: string };
  parsed.facilityId = 'wrong';
  entries.set(path, new TextEncoder().encode(JSON.stringify(parsed)));
  await page.goto('/');
  await page.locator('#file').setInputFiles({ name: 'bad-plan.smepkg', mimeType: 'application/x-smepkg', buffer: Buffer.from(await (await createPackageZip(entries)).arrayBuffer()) });
  const canvas = page.getByLabel('ワールド表示キャンバス'); await expect(canvas).toBeVisible();
  const box = (await canvas.boundingBox())!; await page.mouse.click(box.x + 32 + 2.5 * 16, box.y + 32 + 2.5 * 16);
  await expect(page.locator('.world-selection')).toContainText('ID が一致しません');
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
    await page.getByRole('button', { name: '間取りの編集', exact: true }).click();
    const dialog = page.locator('#loading-dialog'); await expect(dialog).toBeVisible(); await expect(dialog).toContainText('間取りを開く準備');
    await page.keyboard.press('Escape'); await expect(dialog).toBeVisible();
    await page.evaluate(/** 読み込みを再開する。@param なし @returns なし */ () => window.releasePackageRead!());
    await expect(page.locator('#plan-tools')).toBeVisible(); await expect(dialog).toBeHidden();
    await page.locator('[data-action=map-back]').click(); await expect(page.locator('#map-tools')).toBeVisible();
  }
});

test('間取りでのパレット取り込みを破棄すると地域の色も戻り、入場前の地域編集は残る', /** 共有項目の破棄範囲を確認する。@param fixture 画面 @returns 完了 */ async ({ page }) => {
  const doc = packageFixture(), facility = doc.facilities[0]; applyPalette(doc, 'map', facility, 'standard'); await openPackage(page, doc);
  await page.locator('#north').selectOption('right'); await selectFacility(page, facility); await enterFloorplan(page);
  await page.getByRole('button', { name: 'カラーパレット', exact: true }).click(); const editor = page.locator('.palette-editor'); await editor.getByRole('button', { name: 'インポート', exact: true }).click();
  const chooser = page.waitForEvent('filechooser'); await page.getByRole('button', { name: 'ファイルを選んで取り込む', exact: true }).click();
  const incoming = { format: 'StoryMapEditorPalette', version: 1, palettes: { map: [{ id: 'standard', name: '標準色', color: '#86ab70' }, { id: 'new-map', name: '追加色', color: '#abcdef' }], floorplan: [{ id: 'standard', name: '標準色', color: '#86ab70' }, { id: 'custom', name: '試験色', color: '#fedcba' }] } };
  await (await chooser).setFiles({ name: 'test.smepalette', mimeType: 'application/x-storymap-palette', buffer: Buffer.from(JSON.stringify(incoming)) }); await editor.getByRole('button', { name: '確定', exact: true }).click();
  await leaveChoice(page, '変更を破棄して戻る'); await expect(page.locator('#map-tools')).toBeVisible();
  await page.locator('[data-action=save]').first().click(); await expect(page.locator('#status')).toHaveText('保存ファイルを書き出しました。');
  const saved = await savedDocument(page); expect(saved.north).toBe('right'); expect(saved.palettes).toEqual(doc.palettes); expect(saved.facilities[0].paletteId).toBe('standard'); expect(saved.facilities[0].fillColor).toBe(facility.fillColor); expect(saved.facilities[1].floorplan!.objects[0].color).toBe('#123456');
});

test('未表示の間取りを持つ施設をコピーして独立した間取りとして保存する', /** 遅延読み込みとコピーの参照分離を確認する。@param fixture 画面 @returns 完了 */ async ({ page }) => {
  const doc = packageFixture(); await openPackage(page, doc); await selectFacility(page, doc.facilities[0]);
  await expect(page.locator('#selection-actions [data-action=floorplan]')).toBeEnabled();
  await page.keyboard.press('ControlOrMeta+c'); await expect(page.locator('#status')).toContainText('コピーしました'); await page.keyboard.press('ControlOrMeta+v');
  await page.locator('#map-canvas').click({ position: await canvasPoint(page, { x: 12.5, y: 12.5 }) }); await expect(page.locator('#status')).toContainText('複製しました');
  await page.locator('[data-action=save]').first().click(); await expect(page.locator('#status')).toHaveText('保存ファイルを書き出しました。');
  const saved = await savedDocument(page); expect(saved.facilities).toHaveLength(3); expect(saved.facilities[2].floorplan!.objects[0].name).toBe('机'); expect(saved.facilities[2].floorplan!.id).not.toBe(saved.facilities[0].floorplan!.id); expect(saved.facilities[2].floorplan!.objects[0].id).not.toBe(saved.facilities[0].floorplan!.objects[0].id);
});

test('間取りの変更を全てUndoすると戻る確認と未保存状態を残さない', /** Undoで入場時に戻った場合を確認する。@param fixture 画面 @returns 完了 */ async ({ page }) => {
  const doc = packageFixture(); await openPackage(page, doc); await selectFacility(page, doc.facilities[0]); await enterFloorplan(page); await editSite(page); await page.locator('#undo').click();
  await page.locator('[data-action=map-back]').click(); await expect(page.locator('#map-tools')).toBeVisible();
  await page.locator('[data-action=world-back]').click(); await expect(page.locator('.world-view')).toBeVisible();
  await page.locator('#file').setInputFiles({ name: 'again.smepkg', mimeType: 'application/x-smepkg', buffer: encodeFixture(JSON.stringify(doc)) });
  await expect(page.locator('.world-view')).toBeVisible(); await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('Workerの検証中は地域をロックし、検証完了後に開ける', /** Worker開始を保留して検証中の操作と表示を確認する。@param fixture 画面 @returns 完了 */ async ({ page }) => {
  const doc = packageFixture(); await page.goto('/');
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
  await page.locator('#file').setInputFiles({ name: 'wait.smepkg', mimeType: 'application/x-smepkg', buffer: encodeFixture(JSON.stringify(doc)) });
  const canvas = page.getByLabel('ワールド表示キャンバス'); await expect(canvas).toBeVisible();
  const box = (await canvas.boundingBox())!; await page.mouse.click(box.x + 32 + 2.5 * 16, box.y + 32 + 2.5 * 16);
  await expect(page.getByRole('button', { name: '地域を編集', exact: true })).toBeDisabled();
  await expect(page.locator('.world-selection')).toContainText('地域を検証中');
  await page.evaluate(/** Workerの検証を再開する。@param なし @returns なし */ () => window.releasePackageRead!());
  await expect(page.getByRole('button', { name: '地域を編集', exact: true })).toBeEnabled();
  await page.getByRole('button', { name: '地域を編集', exact: true }).click();
  await expect(page.locator('#map-tools')).toBeVisible();
  await selectFacility(page, doc.facilities[0]); await enterFloorplan(page); await expect(page.locator('#plan-tools')).toBeVisible();
});

test('検証エラーの地域をロックし、ワールド保存しても元の間取りを保持する', /** 不正な間取りの検出と保存時の保持を確認する。@param fixture 画面 @returns 完了 */ async ({ page }) => {
  const doc = packageFixture(), { entries, regionId, floorplanIds } = await unpackWorkEntries(new Uint8Array(encodeFixture(JSON.stringify(doc))));
  const id = floorplanIds[0], path = `regions/${regionId}/floorplans/${id}.json`;
  const parsed = JSON.parse(new TextDecoder().decode(entries.get(path)!)) as { floorplan: { objects: unknown } };
  parsed.floorplan.objects = null;
  entries.set(path, new TextEncoder().encode(JSON.stringify(parsed)));
  const blob = await createPackageZip(entries);
  await page.goto('/'); await page.evaluate(installSaveStub);
  await page.locator('#file').setInputFiles({ name: 'broken-plan.smepkg', mimeType: 'application/x-smepkg', buffer: Buffer.from(await blob.arrayBuffer()) });
  const canvas = page.getByLabel('ワールド表示キャンバス'); await expect(canvas).toBeVisible();
  const box = (await canvas.boundingBox())!; await page.mouse.click(box.x + 32 + 2.5 * 16, box.y + 32 + 2.5 * 16);
  await expect(page.locator('.world-selection')).toContainText('検証失敗');
  await expect(page.getByRole('button', { name: '地域を編集', exact: true })).toBeDisabled();
  await page.locator('.world-header [data-world-command=save]').click(); await expect(page.locator('.world-status')).toContainText('作品を保存しました');
  const content = await page.evaluate(/** 保存結果を取得する。@param なし @returns バイト列 */ () => Array.from(window.packageSaveState!.contents.at(-1)!));
  const savedWork = await WorkPackage.open(new Blob([Buffer.from(content)])), savedStore = await savedWork.regionStore(regionId);
  expect(Buffer.from(await savedStore.floorplanBytes(id))).toEqual(Buffer.from(entries.get(path)!));
});

for (const mode of ['world', 'region', 'floorplan'] as const) {
  test(`${mode}の保存表示は書き込み中の編集を抑止し成功時に共通の完了通知を出す`, /** 各モードの操作と保存表示の解除を確認する。@param fixture 画面 @returns 完了 */ async ({ page }) => {
    const doc = packageFixture();
    await openPackage(page, doc, mode !== 'world');
    if (mode === 'floorplan') {
      await selectFacility(page, doc.facilities[0]);
      await enterFloorplan(page);
    }
    const toolbar = page.locator(mode === 'world' ? '.world-header' : '.shell .header');
    const save = toolbar.getByRole('button', { name: '保存', exact: true });
    const settings = toolbar.getByRole('button', { name: 'カラーパレット', exact: true });
    const progress = page.locator('#loading-dialog');
    await page.evaluate(/** 保存結果を保留する。@param なし @returns なし */ () => {
      const state = window.packageSaveState!;
      state.pause = true;
      state.outcome = 'fail';
    });
    await save.click();
    await expect(progress).toHaveAccessibleName('保存しています…');
    await expect.poll(/** 書き込みの応答待ちになったか調べる。@param なし @returns 応答待ちならtrue */ () => page.evaluate(
      /** 保存保留中か確認する。@param なし @returns 応答待ちならtrue */ () => !!window.packageSaveState?.release
    )).toBe(true);
    await page.keyboard.press('Escape');
    const position = (await settings.boundingBox())!;
    await page.mouse.click(position.x + position.width / 2, position.y + position.height / 2);
    await expect(progress).toBeVisible();
    await expect(page.locator('.palette-editor[open]')).toHaveCount(0);

    await page.evaluate(/** 保留した保存結果を返す。@param なし @returns なし */ () => window.packageSaveState!.release!());
    await expect(progress).toBeHidden();
    await expect(page.locator(mode === 'world' ? '.world-status' : '#toast')).toContainText('テスト用の保存失敗');
    await settings.click();
    const palette = page.locator('.palette-editor[open]');
    await expect(palette).toBeVisible();
    await palette.getByRole('button', { name: 'キャンセル', exact: true }).click();
    await page.evaluate(/** 次の保存を成功させる。@param なし @returns なし */ () => {
      const state = window.packageSaveState!;
      state.pause = false;
      state.outcome = 'save';
    });
    await save.click();
    const toast = page.locator('#toast');
    await expect(toast).toHaveText('保存ファイルを書き出しました。');
    await expect(toast).toBeVisible();
    await expect(toast).not.toHaveClass(/error/);
    await expect(progress).toBeHidden();
  });
}
