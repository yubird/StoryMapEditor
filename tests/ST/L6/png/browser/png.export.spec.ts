import { test, expect, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { createDocument } from '../../../../../src/features/map/document.ts';
import { key } from '../../../../../src/utils/grid.ts';
import { pngPath } from '../../../../helpers/evidence.ts';
import { selectChoice } from '../../../../helpers/dropdown.ts';
import { setSwitch } from '../../../../helpers/switch.ts';
import { enterRegionFromWorld } from '../../../../helpers/canvas.ts';
import { encodeFixture } from '../../../../helpers/package-codec.ts';
import { begin, drag, setRoom } from '../../../../helpers/floorplan-editor.ts';
import { confirm } from '../../../../helpers/region-editor.ts';

/** 入力ファイルを開く。@param page 画面 @param doc 文書 @returns 完了 */
async function load(page: Page, doc: ReturnType<typeof createDocument>): Promise<void> {
  await page.goto('/'); await page.locator('#file').setInputFiles({ name: 'png.smepkg', mimeType: 'application/x-smepkg', buffer: await encodeFixture(JSON.stringify(doc)) }); await enterRegionFromWorld(page);
}

/** 新規縮尺とPNG書き出しを検証する。@param fixture 画面 @returns 検証完了 */
async function fileWorkflow({ page }: { page: Page }): Promise<void> {
  await page.goto('/'); await page.locator('.header-actions').getByRole('button', { name: '新規作成', exact: true }).click();
  await page.getByRole('dialog').getByLabel('作品名').fill('試験ワールド'); await page.getByRole('dialog').getByRole('button', { name: '作成', exact: true }).click();
  await page.getByRole('button', { name: '地域', exact: true }).click();
  const box = (await page.getByLabel('ワールド表示キャンバス').boundingBox())!;
  await page.mouse.click(box.x + 32 + 2.5 * 16, box.y + 32 + 2.5 * 16);
  await page.getByRole('dialog').getByLabel('地域名').fill('試験地域');
  await page.getByRole('dialog').locator('input[name=cols]').fill('16'); await page.getByRole('dialog').locator('input[name=rows]').fill('16'); await confirm(page);
  await page.getByRole('button', { name: '地域を編集', exact: true }).click();
  await expect(page.locator('#map-info')).toContainText('128 m × 128 m');
  const waiting = page.waitForEvent('download'); await page.getByRole('button', { name: 'PNG出力' }).click(); await confirm(page); const download = await waiting;
  const buffer = await readFile((await download.path())!); expect(buffer.subarray(1, 4).toString()).toBe('PNG'); expect(buffer.readUInt32BE(16)).toBe(512);
}
test('作成画面とPNG出力', fileWorkflow);

/** PNG右端にあるアイコンの有色画素と製品名の文字を調べる。@param input PNGとフッター内の行中心 @returns アイコンと文字の画素数 */
async function brandPixels(input: { png: string; center: number }): Promise<number[]> {
  const image = new Image();
  image.src = 'data:image/png;base64,' + input.png;
  await image.decode();
  const canvas = document.createElement('canvas');
  canvas.width = image.width; canvas.height = 48;
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(image, 0, 48 - image.height);
  ctx.font = '600 12px system-ui, sans-serif';
  const labelWidth = Math.ceil(ctx.measureText('StoryMapEditor').width);
  const end = image.width - 16;
  const icon = ctx.getImageData(end - labelWidth - 26, input.center - 10, 20, 20).data;
  const text = ctx.getImageData(end - labelWidth, input.center - 10, labelWidth, 20).data;
  let colored = 0, dark = 0;
  for (let i = 0; i < icon.length; i += 4) if (Math.max(icon[i], icon[i+1], icon[i+2]) - Math.min(icon[i], icon[i+1], icon[i+2]) > 30) colored++;
  for (let i = 0; i < text.length; i += 4) if (text[i] < 120) dark++;
  return [colored, dark];
}

/** 地域の出力方法と概観PNGの寸法を確認する。@param fixture 画面 @returns 完了 */
async function output({ page }: { page: Page }): Promise<void> {
  const dialog = page.getByRole('dialog', {name:'PNG出力'});
  for (const [rows, includeSummary, width, height] of [[16, false, 512, 512], [16, true, 512, 560], [256, true, 253, 4096]] as const) {
    const doc = createDocument(16, rows); doc.paint['0,0'] = 'water'; await load(page, doc);
    await page.getByRole('button', {name:'PNG出力', exact:true}).click();
    const mode = dialog.locator('select[name=mode]');
    await expect(mode.locator('option')).toHaveText(['全体の概観','現在の表示範囲','選択物を中央']);
    await expect(dialog.locator('[name=x], [name=y], [name=endX], [name=endY]')).toHaveCount(0);
    const summary = dialog.getByRole('switch', {name:'描画範囲の概要を含める'});
    await expect(summary).not.toBeChecked();
    await setSwitch(summary,includeSummary);
    const waiting = page.waitForEvent('download');
    await confirm(page);
    const file = await waiting;
    expect(file.suggestedFilename()).toMatch(/\.png$/);
    const png = await readFile((await file.path())!);
    expect(png.subarray(1,4).toString()).toBe('PNG');
    expect(png.readUInt32BE(16)).toBe(width);
    expect(png.readUInt32BE(20)).toBe(height);
    if (includeSummary) {
      const [icon, title] = await page.evaluate(brandPixels, { png: png.toString('base64'), center: rows === 16 ? 24 : 36 });
      expect(icon).toBeGreaterThan(20);
      expect(title).toBeGreaterThan(40);
    }
  }
}
test('地域の出力方法3種と概観PNGの画素寸法', output);

/** PNG右上の矢印・赤いNの位置と円内の地図色を調べる。@param png Base64形式のPNG @returns 各部の画素から得た表示状態 */
async function compassPixels(png: string) {
  const image = new Image();
  image.src = 'data:image/png;base64,' + png;
  await image.decode();
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 80;
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(image, 80 - image.width, 0);
  const directions: string[] = [];
  for (const [direction, x, y] of [['top',40,28], ['right',54,42], ['bottom',40,56], ['left',26,42]] as const) {
    const samples = ctx.getImageData(x-1,y-1,2,2).data;
    let darkest = 255;
    for (let i = 0; i < samples.length; i += 4) darkest = Math.min(darkest, samples[i]);
    if (darkest < 100) directions.push(direction);
  }
  const pixels = ctx.getImageData(0,0,80,80).data;
  const red: number[] = [];
  for (let i = 0; i < pixels.length; i += 4) {
    if (pixels[i] > pixels[i+1]+60 && pixels[i] > pixels[i+2]+60) red.push(i / 4);
  }
  // 円環の内側かつ、回転する矢印の外側にある地形を比較する。
  const background = Array.from(ctx.getImageData(21,26,4,4).data);
  return {directions, red, background};
}

/** 地域の四方位を実画像で照合し、コンパスとフッターの独立性を検証する。@param fixture テスト画面 @returns 完了 */
async function compassPNG({page}: {page: Page}): Promise<void> {
  const doc = createDocument(16, 16);
  for (let y = 0; y < 3 * doc.division; y++) for (let x = 13 * doc.division; x < 16 * doc.division; x++) doc.paint[key(x,y)] = 'water';
  await load(page, doc);
  let mapPixels: number[] | undefined, fixedN: number[] | undefined;
  for (const [direction, compass, footer] of [
    ['top', false, false], ['top', false, true], ['top', true, false],
    ['right', true, true], ['bottom', true, false], ['left', true, true],
  ] as const) {
    await selectChoice(page.locator('#north'), direction);
    await page.getByRole('button', {name:'PNG出力', exact:true}).click();
    const dialog = page.getByRole('dialog', {name:'PNG出力'});
    const compassSwitch = dialog.getByRole('switch', {name:'コンパスを表示する'});
    const footerSwitch = dialog.getByRole('switch', {name:'描画範囲の概要を含める'});
    await expect(compassSwitch).not.toBeChecked();
    await expect(footerSwitch).not.toBeChecked();
    await setSwitch(compassSwitch, compass);
    await setSwitch(footerSwitch, footer);
    const waiting = page.waitForEvent('download');
    await confirm(page);
    const download = await waiting;
    const png = await readFile((await download.path())!);
    expect(png.readUInt32BE(20)).toBe(footer ? 560 : 512);
    if (direction === 'right') await download.saveAs(pngPath('compass-east.png'));
    const {directions, red, background} = await page.evaluate(compassPixels, png.toString('base64'));
    expect(directions).toEqual(compass ? [direction] : []);
    mapPixels ??= background;
    expect(background).toEqual(mapPixels);
    if (compass) {
      expect(red.length).toBeGreaterThan(15);
      for (const pixel of red) {
        expect(pixel % 80).toBeGreaterThanOrEqual(35);
        expect(pixel % 80).toBeLessThan(46);
        expect(Math.floor(pixel / 80)).toBeLessThan(20);
      }
      fixedN ??= red;
      expect(red).toEqual(fixedN);
    } else expect(red).toHaveLength(0);
  }
}
test('PNG右上のコンパスは地域の北を指し、フッターと個別に出力できる', compassPNG);

/** ワールドの表示範囲を通常入口から出力する。@param fixture 画面 @returns 完了 */
async function worldPNG({page}:{page:Page}):Promise<void> {
  await page.clock.setFixedTime(new Date(2027,0,3,12));
  await page.goto('/');
  await page.locator('#file').setInputFiles({name:'world.smepkg',mimeType:'application/x-smepkg',buffer:await encodeFixture(JSON.stringify(createDocument()))});
  const stage = page.locator('.world-stage');
  await expect(stage).toBeVisible();
  const size = await stage.evaluate(/** 定規を除く画素寸法を求める。@param el 表示領域 @returns 幅と高さ */ el => [el.clientWidth-32,el.clientHeight-32]);
  for (const includeSummary of [true, false]) {
    await page.locator('.world-header').getByRole('button',{name:'PNG出力',exact:true}).click();
    const dialog = page.getByRole('dialog',{name:'PNG出力'});
    await selectChoice(dialog.locator('[name=mode]'),'現在の表示範囲');
    const summary = dialog.getByRole('switch',{name:'描画範囲の概要を含める'});
    await expect(summary).toBeVisible();
    await expect(summary).not.toBeChecked();
    await setSwitch(dialog.getByRole('switch',{name:'コンパスを表示する'}), !includeSummary);
    await setSwitch(summary,includeSummary);
    const waiting = page.waitForEvent('download'); await confirm(page);
    const download = await waiting;
    expect(download.suggestedFilename()).toBe('2027-01-03_試験ワールド.png');
    const bytes = await readFile((await download.path())!);
    expect([bytes.readUInt32BE(16),bytes.readUInt32BE(20)]).toEqual([size[0], size[1] + (includeSummary ? 48 : 0)]);
  }
}
test('ワールドの現在の表示範囲を画面と同じ寸法のPNGで出力',worldPNG);

/** 部屋中心の3段階と倍率を通常の出力操作で照合する。@param fixture 画面 @returns 完了 */
async function centeredRoomPNG({ page }: { page: Page }): Promise<void> {
  await begin(page); await confirm(page);
  await page.getByRole('button', { name: '壁を描く', exact: true }).click();
  const corners: [number,number][] = [[8,8],[16,8],[16,16],[8,16]];
  for (let i = 0; i < corners.length; i++) await drag(page,corners[i],corners[(i+1)%4]);
  await setRoom(page,10,10,'客間');
  for (const [size, zoom, width] of [['近傍',100,384],['周辺',100,768],['広域',100,1152],['近傍',200,768]] as const) {
    await page.getByRole('button',{name:'PNG出力',exact:true}).click();
    const dialog = page.getByRole('dialog',{name:'PNG出力'});
    await selectChoice(dialog.locator('select[name=mode]'),'選択物を中央');
    const summary = dialog.getByRole('switch', {name:'描画範囲の概要を含める'});
    await expect(summary).not.toBeChecked();
    await setSwitch(dialog.getByRole('switch', {name:'コンパスを表示する'}), size === '近傍');
    const includeSummary = size === '周辺';
    await setSwitch(summary,includeSummary);
    await selectChoice(dialog.locator('select[name=size]'),size);
    await dialog.getByRole('spinbutton',{name:'倍率（%）'}).fill(String(zoom));
    const waiting = page.waitForEvent('download');
    await confirm(page);
    const bytes = await readFile((await (await waiting).path())!);
    expect(bytes.readUInt32BE(16)).toBe(width);
    expect(bytes.readUInt32BE(20)).toBe(width + (includeSummary ? 48 : 0));
  }
}
test('選択した部屋を中央に近傍・周辺・広域と指定倍率でPNGへ出力',centeredRoomPNG);

/** ブラウザとPNGで線路線・背景の描画を確認する。@param fixture 画面 @returns 完了 */
async function outputWorkflow({ page }: { page: Page }): Promise<void> {
  await page.goto('/'); const result = await page.evaluate(renderOutputs);
  expect(result.line).toBeGreaterThan(0); expect(result.background).toBeGreaterThan(result.line); expect(result.pngLine).toBeGreaterThan(0); expect(result.directionPixels).toBeGreaterThan(0); expect(result.overviewPixels).toBeGreaterThan(0); expect(result.pngPixels).toBeGreaterThan(0);
}
/** 実描画とPNGの黄色い線路画素を数える。@param なし @returns 描画結果 */
async function renderOutputs(): Promise<{ line: number; background: number; pngLine: number; directionPixels: number; overviewPixels: number; pngPixels: number }> {
  const renderPath = '/src/features/canvas/render.ts', mapPath = '/src/features/map/document.ts', pngPath = '/src/features/export/map-png.ts', framePath = '/src/features/export/frame.ts';
  const { drawDocument } = await import(renderPath), { createDocument } = await import(mapPath), { renderMapPNG } = await import(pngPath), { exportFrame } = await import(framePath);
  const canvas = document.createElement('canvas'); canvas.width = 512; canvas.height = 560; const ctx = canvas.getContext('2d')!;
  const doc = createDocument(16, 16); doc.trackLines = [{ id: 'line', start: { X: 2, Y: 2, SX: 0, SY: 0 }, end: { X: 6, Y: 2, SX: 0, SY: 0 } }];
  /** 指定範囲の線路と背景の画素を数える。@param なし @returns 線路・背景の数 */
  function pixels(): { line: number; background: number } {
    const data = ctx.getImageData(64, 64, 136, 8).data; let line = 0, background = 0;
    for (let i = 0; i < data.length; i += 4) { if (data[i] > 200 && data[i + 1] > 140 && data[i + 1] < 210 && data[i + 2] < 120) line++; if (data[i] > 245 && data[i + 1] > 245) background++; }
    return { line, background };
  }
  /** 指定範囲の暗い画素を数える。@param x 横位置 @param y 縦位置 @param size 幅 @returns 画素数 */
  function dark(x: number, y: number, size: number): number { const data = ctx.getImageData(x, y, size, size).data; let count = 0; for (let i = 0; i < data.length; i += 4) if (data[i] < 190 && data[i + 1] < 190 && data[i + 2] < 190 && data[i + 3]) count++; return count; }
  doc.paint['24,24'] = 'earth'; doc.directions.push({ id: 'to', name: '西大寺へ', position: { X: 6, Y: 6, SX: 2, SY: 2 }, warning: true });
  drawDocument(ctx, doc, 32, 0, 0, false); const result = pixels(), directionPixels = dark(200, 200, 16);
  ctx.clearRect(0, 0, 512, 560); drawDocument(ctx, doc, 1, 20, 20, true); const overviewPixels = dark(22, 22, 12);
  const bitmap = await createImageBitmap(await renderMapPNG(doc, exportFrame('region', doc, { kind: 'whole' }))); ctx.clearRect(0, 0, 512, 560); ctx.drawImage(bitmap, 0, 0); bitmap.close();
  return { ...result, pngLine: pixels().line, directionPixels, overviewPixels, pngPixels: dark(200, 200, 16) };
}
test('線路の細い黄色線・背景の保持とPNG出力', outputWorkflow);
