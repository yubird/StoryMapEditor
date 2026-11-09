import { test, expect, type Page } from '@playwright/test';
import { addFacility } from '../src/features/map/document.ts';
import { encodePackage, packageMapDocument } from '../src/features/persistence/package-file.ts';
import { PackageStore } from '../src/features/persistence/package-store.ts';
import { createPackageZip } from '../src/features/persistence/package-zip.ts';
import { joinPackage } from '../src/features/persistence/package-schema.ts';
import { parseMapModel } from '../src/features/persistence/files.ts';
import { packageFixture } from './helpers/package.ts';
import { formatSample } from './helpers/format-conv.ts';
import { jsonObject } from '../src/format-conv/json.ts';
import { enterFloorplan, requestFloorplan, selectFacility, canvasPoint } from './helpers/canvas.ts';
import type { MapDocument } from '../src/models/map.ts';
import { applyPalette } from '../src/features/palette/palette.ts';

interface SaveState { outcome: 'save' | 'cancel' | 'fail'; contents: string[] }
declare global { interface Window { packageSaveState?: SaveState; releasePackageRead?: () => void } }

/** 保存の成功・取消・失敗を画面から再現する。@param なし @returns なし */
function installSaveStub(): void {
  window.packageSaveState = { outcome: 'save', contents: [] };
  /** 保存内容を保持し、指定された結果を返す。@param content 内容 @param filename 保存名 @param format 形式 @returns 保存結果 */
  async function saveFile(content: string, filename: string, format: string): Promise<boolean> {
    void filename; if (format !== 'smepkg') throw new Error('パッケージ以外の保存です。');
    const state = window.packageSaveState!; if (state.outcome === 'fail') throw new Error('テスト用の保存失敗');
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

/** 試験用パッケージを開き、保存結果の制御を準備する。@param page 画面 @param doc 文書 @returns 完了 */
async function openPackage(page: Page, doc: MapDocument): Promise<void> {
  const bytes = Buffer.from(await (await encodePackage(doc, new Map())).arrayBuffer());
  await page.goto('/'); await page.evaluate(installSaveStub);
  await page.locator('#file').setInputFiles({ name: 'test.smepkg', mimeType: 'application/x-smepkg', buffer: bytes });
  await expect(page.locator('#status')).toHaveText('パッケージを読み込みました。');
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

/** 画面から保存したファイルを再読込する。@param page 画面 @returns 最後に保存した文書 */
async function savedDocument(page: Page): Promise<MapDocument> {
  const content = await page.evaluate(/** 最後の保存内容を取得する。@param なし @returns Base64 */ () => window.packageSaveState!.contents.at(-1)!);
  const store = await PackageStore.open(new Blob([Buffer.from(content, 'base64')]));
  return parseMapModel(JSON.stringify(joinPackage(await store.allDocuments())));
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

test('間取りの参照エラーはWorkerで検出し、地域画面で遷移をロックする', /** 間取り単位の読み込み失敗を確認する。@param fixture 画面 @returns 完了 */ async ({ page }) => {
  const doc = packageFixture(), source = await PackageStore.open(await encodePackage(doc, new Map())), files = await source.allDocuments();
  const manifest = files['manifest.json'] as { floorplans: string[] }; (files[`floorplans/${manifest.floorplans[0]}.json`] as { facilityId: string }).facilityId = 'wrong';
  const values = new Map<string, Uint8Array<ArrayBuffer>>(); for (const [path, value] of Object.entries(files)) values.set(path, new TextEncoder().encode(JSON.stringify(value)));
  await page.goto('/'); await page.locator('#file').setInputFiles({ name: 'bad-plan.smepkg', mimeType: 'application/x-smepkg', buffer: Buffer.from(await (await createPackageZip(values)).arrayBuffer()) });
  await expect(page.locator('#status')).toHaveText('パッケージを読み込みました。'); await selectFacility(page, doc.facilities[0]);
  await expect(page.locator('#selection-actions')).toContainText('ID が一致しません');
  await expect(page.getByRole('button', { name: '間取りの編集', exact: true })).toBeDisabled();
  await expect(page.locator('#loading-dialog')).toBeHidden(); await expect(page.locator('#map-tools')).toBeVisible();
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
  await page.getByRole('button', { name: 'カラーパレットを表示', exact: true }).click(); const editor = page.locator('.palette-editor'); await editor.getByRole('button', { name: 'インポート', exact: true }).click();
  const chooser = page.waitForEvent('filechooser'); await page.getByRole('button', { name: 'ファイルを選んで取り込む', exact: true }).click();
  const incoming = { format: 'StoryMapEditorPalette', version: 1, palettes: { map: [{ id: 'new-map', name: '標準色', color: '#abcdef' }], floorplan: [{ id: 'new-floor', name: '標準色', color: '#fedcba' }] } };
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
  const bytes = Buffer.from(await (await encodePackage(doc, new Map())).arrayBuffer());
  await page.locator('#file').setInputFiles({ name: 'again.smepkg', mimeType: 'application/x-smepkg', buffer: bytes }); await expect(page.locator('#status')).toHaveText('パッケージを読み込みました。'); await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('Workerの検証中は間取りをロックし、検証完了後に開ける', /** Worker開始を保留して検証中の操作と表示を確認する。@param fixture 画面 @returns 完了 */ async ({ page }) => {
  await page.addInitScript(/** Workerへの要求を一時保留する。@param なし @returns なし */ () => {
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
  const doc = packageFixture(); await openPackage(page, doc); await selectFacility(page, doc.facilities[0]);
  await expect(page.locator('#selection-actions [data-action=floorplan]')).toBeDisabled();
  await expect(page.locator('#selection-actions')).toContainText('間取りを検証中');
  await expect(page.locator('.plan-validation[data-state=checking]').first()).toBeVisible();
  await page.evaluate(/** Workerの検証を再開する。@param なし @returns なし */ () => window.releasePackageRead!());
  await expect(page.locator('#selection-actions [data-action=floorplan]')).toBeEnabled();
  await expect(page.locator('.plan-validation')).toHaveCount(0);
  await enterFloorplan(page); await expect(page.locator('#plan-tools')).toBeVisible();
});

test('検証エラーの施設だけをロックし、保存しても元の間取りを保持する', /** 不正な間取りの隔離と保存時の保持を確認する。@param fixture 画面 @returns 完了 */ async ({ page }) => {
  const doc = packageFixture(), initial = await PackageStore.open(await encodePackage(doc, new Map())), entries = await initial.allDocuments();
  const id = (entries['manifest.json'] as { floorplans: string[] }).floorplans[0], path = `floorplans/${id}.json`;
  (entries[path] as { floorplan: { objects: unknown } }).floorplan.objects = null;
  const files = new Map<string, Uint8Array<ArrayBuffer>>(); for (const [name, value] of Object.entries(entries)) files.set(name, new TextEncoder().encode(JSON.stringify(value)));
  const blob = await createPackageZip(files);
  await page.goto('/'); await page.evaluate(installSaveStub);
  await page.locator('#file').setInputFiles({ name: 'broken-plan.smepkg', mimeType: 'application/x-smepkg', buffer: Buffer.from(await blob.arrayBuffer()) });
  await expect(page.locator('#status')).toHaveText('パッケージを読み込みました。');
  await selectFacility(page, doc.facilities[0]); await expect(page.locator('#selection-actions')).toContainText('間取りを開けません');
  await expect(page.locator('#selection-actions [data-action=floorplan]')).toBeDisabled();
  await expect(page.locator('.plan-validation[data-state=error]')).toHaveCount(1);
  await page.locator('[data-action=save]').first().click(); await expect(page.locator('#status')).toHaveText('保存ファイルを書き出しました。');
  const content = await page.evaluate(/** 保存結果を取得する。@param なし @returns Base64 */ () => window.packageSaveState!.contents.at(-1)!);
  const saved = await PackageStore.open(new Blob([Buffer.from(content, 'base64')]));
  expect(Buffer.from(await saved.floorplanBytes(id))).toEqual(Buffer.from(files.get(path)!));
  await selectFacility(page, doc.facilities[1]); await enterFloorplan(page); await expect(page.locator('#map-name')).toContainText('第二施設');
});


test('5.0に残った個別版番号はWorkerが検出し、元の間取りを保持する', /** 廃止項目を含む間取りを隔離し、保存時に元JSONを保持する。@param fixture 画面 @returns 完了 */ async ({ page }) => {
  for (const field of ['fixtureVersion', 'layoutVersion'] as const) {
    const entries = await formatSample('v5.0'), id = (jsonObject(entries['manifest.json']).floorplans as string[])[0], path = `floorplans/${id}.json`;
    const plan = jsonObject(jsonObject(entries[path]).floorplan);
    const item = jsonObject((plan[field === 'fixtureVersion' ? 'fixtures' : 'connections'] as unknown[])[0]); item[field] = field === 'fixtureVersion' ? 1 : 2;
    const files = new Map<string, Uint8Array<ArrayBuffer>>(); for (const [name, value] of Object.entries(entries)) files.set(name, new TextEncoder().encode(JSON.stringify(value)));
    const blob = await createPackageZip(files), store = await PackageStore.open(blob), doc = packageMapDocument(store);
    await page.goto('/'); await page.evaluate(installSaveStub);
    await page.locator('#file').setInputFiles({ name: `${field}.smepkg`, mimeType: 'application/x-smepkg', buffer: Buffer.from(await blob.arrayBuffer()) });
    await expect(page.locator('#status')).toHaveText('パッケージを読み込みました。');
    await selectFacility(page, doc.facilities[0]);
    await expect(page.locator('#selection-actions')).toContainText(field);
    await expect(page.locator('#selection-actions [data-action=floorplan]')).toBeDisabled();
    await expect(page.locator('.plan-validation[data-state=error]')).toHaveCount(1);
    await page.locator('[data-action=save]').first().click(); await expect(page.locator('#status')).toHaveText('保存ファイルを書き出しました。');
    const content = await page.evaluate(/** 保存結果を取得する。@param なし @returns Base64 */ () => window.packageSaveState!.contents.at(-1)!);
    const saved = await PackageStore.open(new Blob([Buffer.from(content, 'base64')]));
    expect(Buffer.from(await saved.floorplanBytes(id))).toEqual(Buffer.from(files.get(path)!));
  }
});
