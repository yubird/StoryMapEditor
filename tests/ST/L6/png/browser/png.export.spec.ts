/**
 * @file 各モードのPNG出力範囲と画素寸法、表示項目や倍率の設定が出力画像に反映されることを確認する。
 * @see [PNG出力](../../../../../docs/specs/L6/png/png.export.md)
 */
import { test, expect, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { createDocument } from '../../../../../src/features/map/document.ts';
import { key } from '../../../../../src/utils/grid.ts';
import { pngPath } from '../../../../helpers/evidence.ts';
import { selectChoice } from '../../../../helpers/dropdown.ts';
import { openContent } from '../../../../helpers/png.ts';
import { setSwitch } from '../../../../helpers/switch.ts';
import { enterFloorplan, enterRegionFromWorld, selectFacility, switchFloor } from '../../../../helpers/canvas.ts';
import { structureDocument } from '../../../../helpers/structure.ts';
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

/** フッターの左右の項目を別々に採色する。@param input PNGとアプリ名の行中心 @returns アイコン・アプリ名・座標概要の画素数 */
async function footerPixels(input: { png: string; center: number }): Promise<number[]> {
  const image = new Image();
  image.src = 'data:image/png;base64,' + input.png;
  await image.decode();
  const canvas = document.createElement('canvas');
  const ratio = Math.max(1,image.width/1024);
  canvas.width = image.width / ratio; canvas.height = 48;
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(image, 0, 48 - image.height / ratio, canvas.width, image.height / ratio);
  ctx.font = '600 12px system-ui, sans-serif';
  const labelWidth = Math.ceil(ctx.measureText('StoryMapEditor').width);
  const end = canvas.width - 16;
  const icon = ctx.getImageData(end - labelWidth - 26, input.center - 10, 20, 20).data;
  const text = ctx.getImageData(end - labelWidth, input.center - 10, labelWidth, 20).data;
  let colored = 0, dark = 0;
  for (let i = 0; i < icon.length; i += 4) if (Math.max(icon[i], icon[i+1], icon[i+2]) - Math.min(icon[i], icon[i+1], icon[i+2]) > 30) colored++;
  for (let i = 0; i < text.length; i += 4) if (text[i] < 120) dark++;
  const left = ctx.getImageData(16, input.center === 36 ? 2 : 14, 80, 20).data;
  let coordinates = 0;
  for (let i = 0; i < left.length; i += 4) if (left[i] < 120) coordinates++;
  return [colored, dark, coordinates];
}

/** 地域の出力方法と概観PNGの寸法を確認する。@param fixture 画面 @returns 完了 */
async function output({ page }: { page: Page }): Promise<void> {
  const dialog = page.getByRole('dialog', {name:'PNG出力'});
  for (const [cols, rows, coordinates, brand, width, height] of [
    [16,16,false,false,512,512], [16,16,true,false,512,560], [16,16,false,true,512,560],
    [16,16,true,true,512,560], [16,256,true,true,253,4096], [128,16,true,true,4096,704],
  ] as const) {
    const doc = createDocument(cols, rows);
    doc.paint['0,0'] = 'water';
    doc.paint['8,8'] = 'grass';
    doc.paint['9,8'] = 'forest';
    doc.paint['10,8'] = 'mountain';
    await load(page, doc);
    await page.getByRole('button', {name:'PNG出力', exact:true}).click();
    const mode = dialog.locator('select[name=mode]');
    await expect(mode.locator('option')).toHaveText(['全体の概観','現在の表示範囲','選択物を中央']);
    await expect(dialog.locator('[name=x], [name=y], [name=endX], [name=endY]')).toHaveCount(0);
    const settings=await openContent(page);
    await expect(settings.getByRole('switch',{checked:true})).toHaveCount(0);
    await setSwitch(settings.getByRole('switch',{name:'座標概要'}),coordinates);
    await setSwitch(settings.getByRole('switch',{name:'アイコンとアプリ名'}),brand);
    await settings.getByRole('button',{name:'確定'}).click();
    await expect(dialog.locator('output')).toContainText(`${width} × ${height} px`);
    const waiting = page.waitForEvent('download');
    await confirm(page);
    const file = await waiting;
    expect(file.suggestedFilename()).toMatch(/\.png$/);
    const png = await readFile((await file.path())!);
    expect(png.subarray(1,4).toString()).toBe('PNG');
    expect(png.readUInt32BE(16)).toBe(width);
    expect(png.readUInt32BE(20)).toBe(height);
    if (width === 512 && height === 512) {
      const pixels = await page.evaluate(
        /** 方眼を避けて草・森林・山の中央画素を読む。@param data 出力PNG @returns 各地形のRGBA */
        async data => {
          const image = new Image();
          image.src = 'data:image/png;base64,' + data;
          await image.decode();
          const ctx = document.createElement('canvas').getContext('2d')!;
          ctx.drawImage(image, 0, 0);
          return [68, 76, 84].map(
            /** 各セルの中心色を返す。@param x 横位置 @returns RGBA */
            x => [...ctx.getImageData(x, 68, 1, 1).data]);
        }, png.toString('base64'));
      expect(pixels).toEqual([[210, 230, 157, 255], [145, 197, 143, 255], [118, 140, 161, 255]]);
    }
    if (coordinates || brand) {
      const [icon, title, detail] = await page.evaluate(footerPixels, { png: png.toString('base64'), center: rows === 16 ? 24 : 36 });
      if (brand) {
        expect(icon).toBeGreaterThan(20);
        expect(title).toBeGreaterThan(40);
      } else expect([icon,title]).toEqual([0,0]);
      if (coordinates) expect(detail).toBeGreaterThan(40);
      else expect(detail).toBe(0);
    }
  }
}
test('地域の出力方法3種と概観PNGの画素寸法', output);

/** 設定の取消と確定、縮小と方眼の境界を保存前に照合する。@param fixture ブラウザ @returns 完了 */
async function contentResult({page}:{page:Page}):Promise<void> {
  await load(page,createDocument(16,256));
  await page.getByRole('button',{name:'PNG出力',exact:true}).click();
  const dialog=page.getByRole('dialog',{name:'PNG出力'}),result=dialog.locator('output');
  await expect(result).toContainText('256 × 4096 px');
  let settings=await openContent(page);
  await expect(settings.getByRole('switch')).toHaveCount(11);
  await expect(settings.getByRole('switch',{checked:true})).toHaveCount(0);
  await setSwitch(settings.getByRole('switch',{name:'方眼を表示する'}),true);
  await settings.getByRole('button',{name:'キャンセル'}).click();
  await expect(result).toContainText('方眼　なし');
  settings=await openContent(page);
  await expect(settings.getByRole('switch',{checked:true})).toHaveCount(0);
  for (const name of ['方眼を表示する','座標概要']) await setSwitch(settings.getByRole('switch',{name}),true);
  await settings.getByRole('button',{name:'確定'}).click();
  await expect(result).toContainText('253 × 4096 px');
  await expect(result).toContainText('49.4141%');
  await expect(result).toContainText('基準線のみ');
  for (const [zoom,label] of [['18.74','なし'],['18.75','基準線のみ']]) {
    await dialog.getByRole('spinbutton',{name:'倍率（%）'}).fill(zoom);
    await expect(result).toContainText('方眼　'+label);
  }
  await dialog.locator('[part~=stepper-decrement]').click();
  await expect(result).toContainText('方眼　なし');
  await dialog.locator('[part~=stepper-increment]').click();
  await expect(result).toContainText('方眼　基準線のみ');
  const waiting=page.waitForEvent('download');
  await confirm(page);
  const png=await readFile((await (await waiting).path())!);
  expect([png.readUInt32BE(16),png.readUInt32BE(20)]).toEqual([96,1584]);
  await page.getByRole('button',{name:'PNG出力',exact:true}).click();
  await expect(dialog.getByRole('spinbutton',{name:'倍率（%）'})).toHaveValue('100');
  await expect(result).toContainText('253 × 4096 px');
  await expect(result).toContainText('基準線のみ');
  settings=await openContent(page);
  await setSwitch(settings.getByRole('switch',{name:'座標概要'}),false);
  await settings.getByRole('button',{name:'キャンセル'}).click();
  await selectChoice(dialog.getByLabel('出力方法',{exact:true}),'現在の表示範囲');
  await dialog.getByRole('spinbutton',{name:'倍率（%）'}).fill('75');
  await expect(dialog.getByRole('button',{name:'閉じる'})).toHaveCount(0);
  await dialog.locator('.dialog-actions').getByRole('button',{name:'キャンセル'}).click();
  await expect(page.locator('dialog:modal')).toHaveCount(0);
  await page.getByRole('button',{name:'PNG出力',exact:true}).click();
  await expect(dialog.locator('select[name=mode]')).toHaveValue('全体の概観');
  await expect(dialog.getByRole('spinbutton',{name:'倍率（%）'})).toHaveValue('100');
  const repeated=page.waitForEvent('download');
  await confirm(page);
  const next=await readFile((await (await repeated).path())!);
  expect([next.readUInt32BE(16),next.readUInt32BE(20)]).toEqual([253,4096]);
}
test('PNG設定の取消・自動縮小と方眼の表示結果',contentResult);

/** 間取りの文字を描くときの画素比と寸法を記録する。@param なし @returns なし */
function observeRoomText():void {
  const fillText=CanvasRenderingContext2D.prototype.fillText;
  CanvasRenderingContext2D.prototype.fillText=/** 部屋名の描画先と座標を取得する。@param args 文字と位置 @returns なし */
    function(this:CanvasRenderingContext2D,...args:Parameters<typeof fillText>):void {
      if (args[0]==='本館' && !this.canvas.isConnected) {
        document.body.dataset.roomText=JSON.stringify([this.canvas.width,this.getTransform().a,this.font,args[1],args[2]]);
      }
      fillText.apply(this,args);
    };
}

/** 文字を元の位置で描き直し、方眼の判定と倍率を保つことを検証する。@param fixture ブラウザ @returns 完了 */
async function sharpPNG({page}:{page:Page}):Promise<void> {
  const doc=structureDocument();
  await load(page,doc);
  await selectFacility(page,doc.facilities[0],doc.division);
  await enterFloorplan(page);
  await page.evaluate(observeRoomText);
  const dialog=page.getByRole('dialog',{name:'PNG出力'}), result=dialog.locator('output');
  const open=page.getByRole('button',{name:'PNG出力',exact:true});
  for (const enabled of [false,true]) {
    await open.click();
    await dialog.getByRole('spinbutton',{name:'倍率（%）'}).fill('50');
    const settings=await openContent(page);
    await setSwitch(settings.getByRole('switch',{name:'高精細化'}),enabled);
    for (const name of ['部屋名','方眼を表示する']) await setSwitch(settings.getByRole('switch',{name}),true);
    await settings.getByRole('button',{name:'確定'}).click();
    const size=enabled?4096:512;
    await expect(result).toContainText(`${size} × ${size} px`);
    await expect(result).toContainText('実際の倍率　50%');
    await expect(result).toContainText('方眼　基準線のみ');
    const waiting=page.waitForEvent('download');
    await confirm(page);
    const png=await readFile((await (await waiting).path())!);
    expect([png.readUInt32BE(16),png.readUInt32BE(20)]).toEqual([size,size]);
    const text=JSON.parse((await page.locator('body').getAttribute('data-room-text'))!);
    expect(text).toEqual([size,enabled?8:1,'8px sans-serif',80,80]);
  }
  await open.click();
  const settings=await openContent(page);
  await expect(settings.getByRole('switch',{name:'高精細化'})).toBeChecked();
  await setSwitch(settings.getByRole('switch',{name:'高精細化'}),false);
  await settings.getByRole('button',{name:'確定'}).click();
  await expect(result).toContainText('1024 × 1024 px');
}
test('高精細化は間取りの部屋名を高解像度で描き直し、方眼と表示倍率を保つ',sharpPNG);

/** 地域の設定を間取りへ引き継ぎ、別の階で非表示になる項目を維持する。@param fixture ブラウザ @returns 完了 */
async function floorContent({page}:{page:Page}):Promise<void> {
  const doc=structureDocument();
  await load(page,doc);
  const open=page.getByRole('button',{name:'PNG出力',exact:true});
  const dialog=page.getByRole('dialog',{name:'PNG出力'});
  await open.click();
  const region=await openContent(page);
  for (const name of ['座標概要','線路','施設・駅名']) await setSwitch(region.getByRole('switch',{name}),true);
  await region.getByRole('button',{name:'確定'}).click();
  await dialog.getByRole('button',{name:'キャンセル'}).click();
  await selectFacility(page,doc.facilities[0],doc.division);
  await enterFloorplan(page);
  await switchFloor(page,'2階');
  await open.click();
  await expect(dialog.locator('output')).toContainText('1024 × 1024 px');
  const upper=await openContent(page);
  for (const name of ['座標概要','線路','駅名']) await expect(upper.getByRole('switch',{name})).toHaveCount(0);
  await setSwitch(upper.getByRole('switch',{name:'建物名'}),true);
  await upper.getByRole('button',{name:'確定'}).click();
  await dialog.getByRole('button',{name:'キャンセル'}).click();
  await switchFloor(page,'1階');
  await open.click();
  const first=await openContent(page);
  for (const name of ['線路','駅名','建物名']) await expect(first.getByRole('switch',{name})).toBeChecked();
  await expect(first.getByRole('switch',{checked:true})).toHaveCount(3);
}
test('PNG出力で地域と間取りの共通項目を引き継ぎ、別の階で非表示の項目も保持する',floorContent);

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
  let previousCompass=false, previousFooter=false;
  for (const [direction, compass, footer] of [
    ['top', false, false], ['top', false, true], ['top', true, false],
    ['right', true, true], ['bottom', true, false], ['left', true, true],
  ] as const) {
    await selectChoice(page.locator('#north'), direction);
    await page.getByRole('button', {name:'PNG出力', exact:true}).click();
    const dialog = page.getByRole('dialog', {name:'PNG出力'});
    const settings=await openContent(page);
    const compassSwitch = settings.getByRole('switch', {name:'コンパスを表示する'});
    const footerSwitch = settings.getByRole('switch', {name:'座標概要'});
    await expect(compassSwitch).toBeChecked({checked:previousCompass});
    await expect(footerSwitch).toBeChecked({checked:previousFooter});
    previousCompass=compass;
    previousFooter=footer;
    await setSwitch(compassSwitch, compass);
    await setSwitch(footerSwitch, footer);
    await settings.getByRole('button',{name:'確定'}).click();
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
  let previousCoordinates=false;
  for (const includeCoordinates of [true, false]) {
    await page.locator('.world-header').getByRole('button',{name:'PNG出力',exact:true}).click();
    const dialog = page.getByRole('dialog',{name:'PNG出力'});
    await expect(dialog.locator('select[name=mode]')).toHaveValue('全体の概観');
    await selectChoice(dialog.locator('[name=mode]'),'現在の表示範囲');
    const settings=await openContent(page);
    const summary = settings.getByRole('switch',{name:'座標概要'});
    await expect(summary).toBeVisible();
    await expect(summary).toBeChecked({checked:previousCoordinates});
    await expect(settings.getByRole('switch')).toHaveCount(9);
    await expect(settings.getByRole('switch',{checked:true})).toHaveCount(Number(previousCoordinates));
    previousCoordinates=includeCoordinates;
    await setSwitch(settings.getByRole('switch',{name:'コンパスを表示する'}), !includeCoordinates);
    await setSwitch(summary,includeCoordinates);
    await settings.getByRole('button',{name:'確定'}).click();
    const waiting = page.waitForEvent('download'); await confirm(page);
    const download = await waiting;
    expect(download.suggestedFilename()).toBe('2027-01-03_試験ワールド.png');
    const bytes = await readFile((await download.path())!);
    expect([bytes.readUInt32BE(16),bytes.readUInt32BE(20)]).toEqual([size[0], size[1] + (includeCoordinates ? Math.max(48,Math.round(size[0]*48/1024)) : 0)]);
  }
}
test('ワールドの現在の表示範囲を画面と同じ寸法のPNGで出力',worldPNG);

/** 部屋中心の3段階と倍率を通常の出力操作で照合する。@param fixture 画面 @returns 完了 */
async function centeredRoomPNG({ page }: { page: Page }): Promise<void> {
  await begin(page); await confirm(page);
  await page.getByRole('button', { name: '壁', exact: true }).click();
  const corners: [number,number][] = [[8,8],[16,8],[16,16],[8,16]];
  for (let i = 0; i < corners.length; i++) await drag(page,corners[i],corners[(i+1)%4]);
  await setRoom(page,10,10,'客間');
  let previousBrand=false, previousCompass=false;
  for (const [size, zoom, width] of [['近傍',100,384],['周辺',100,768],['広域',100,1152],['近傍',200,768]] as const) {
    await page.getByRole('button',{name:'PNG出力',exact:true}).click();
    const dialog = page.getByRole('dialog',{name:'PNG出力'});
    await selectChoice(dialog.locator('select[name=mode]'),'選択物を中央');
    const settings=await openContent(page);
    const brand = settings.getByRole('switch', {name:'アイコンとアプリ名'});
    await expect(brand).toBeChecked({checked:previousBrand});
    await expect(settings.getByRole('switch',{name:'コンパスを表示する'})).toBeChecked({checked:previousCompass});
    await expect(settings.getByRole('switch',{name:'座標概要'})).toHaveCount(0);
    await expect(settings.getByRole('switch')).toHaveCount(10);
    await expect(settings.getByRole('switch',{checked:true})).toHaveCount(Number(previousBrand)+Number(previousCompass));
    await expect(settings.getByRole('switch',{name:'建物名'})).toBeVisible();
    await setSwitch(settings.getByRole('switch', {name:'コンパスを表示する'}), size === '近傍');
    const includeBrand = size !== '近傍';
    await setSwitch(brand,includeBrand);
    previousBrand=includeBrand;
    previousCompass=size==='近傍';
    await settings.getByRole('button',{name:'確定'}).click();
    await selectChoice(dialog.locator('select[name=size]'),size);
    await dialog.getByRole('spinbutton',{name:'倍率（%）'}).fill(String(zoom));
    const waiting = page.waitForEvent('download');
    await confirm(page);
    const bytes = await readFile((await (await waiting).path())!);
    expect(bytes.readUInt32BE(16)).toBe(width);
    expect(bytes.readUInt32BE(20)).toBe(width + (includeBrand ? Math.max(48,Math.round(width*48/1024)) : 0));
  }
}
test('選択した部屋を中央に近傍・周辺・広域と指定倍率でPNGへ出力',centeredRoomPNG);

/** ブラウザとPNGで線路線・背景の描画を確認する。@param fixture 画面 @returns 完了 */
async function outputWorkflow({ page }: { page: Page }): Promise<void> {
  await page.goto('/'); const result = await page.evaluate(renderOutputs);
  expect(result.line).toBeGreaterThan(0); expect(result.background).toBeGreaterThan(result.line); expect(result.pngLine).toBeGreaterThan(0); expect(result.defaultLine).toBe(0); expect(result.directionPixels).toBeGreaterThan(0); expect(result.overviewPixels).toBeGreaterThan(0); expect(result.pngPixels).toBeGreaterThan(0);
}
/** 実描画とPNGの黄色い線路画素を数える。@param なし @returns 描画結果 */
async function renderOutputs(): Promise<{ line: number; background: number; pngLine: number; defaultLine:number; directionPixels: number; overviewPixels: number; pngPixels: number }> {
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
  const defaultLine=pixels().line;
  const enabled=await createImageBitmap(await renderMapPNG(doc,exportFrame('region',doc,{kind:'whole'}),{includeTracks:true}));
  ctx.drawImage(enabled,0,0); enabled.close();
  return { ...result,defaultLine, pngLine: pixels().line, directionPixels, overviewPixels, pngPixels: dark(200, 200, 16) };
}
test('線路の細い黄色線・背景の保持とPNG出力', outputWorkflow);

/** 3モードのPNGを読み戻し基準線・分割線・家具・建物名を採色する。@param なし @returns 倍率別の線と家具・建物の表示結果 */
async function imageSamples() {
  const root='/src/features/';
  const {createDocument,addFacility}=await import(root+'map/document.ts');
  const {createFloorplan}=await import(root+'floorplan/document.ts');
  const {drawFloorplan}=await import(root+'floorplan/render.ts');
  const {drawBuildingNames}=await import(root+'floorplan/building-render.ts');
  const {drawDocument}=await import(root+'canvas/render.ts');
  const {emptyContent}=await import(root+'export/content.ts');
  const {renderPNG,exportFrame,exportBase}=await import(root+'export/frame.ts');
  const {rectangle}=await import('/src/'+'utils/grid.ts');
  const region=createDocument(16,16), world=createDocument(16,16,1);
  const source=createDocument(),plan=createFloorplan(source,addFacility(source,2,2),false);
  plan.cols=plan.rows=16;plan.entrances=[];
  const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d',{willReadFrequently:true})!;
  /** PNGへ変換して同じ倍率で読み戻す。@param mode 図面 @param scale 基準セル画素 @param grid 方眼 @param buildings 建物名 @returns 完了 */
  async function sample(mode:string,scale:number,grid:boolean,buildings=false) {
    const surface=mode==='world'?world:mode==='region'?region:plan;
    const frame=exportFrame(mode,surface,{kind:'whole'},{zoom:scale/exportBase(mode)});
    const content={...emptyContent(),includeGrid:grid};
    const blob=await renderPNG(frame,
      /** 図面と名称を描く。@param target 出力先 @param size 基準セル幅 @param x 横原点 @param y 縦原点 @returns なし */
      (target:CanvasRenderingContext2D,size:number,x:number,y:number)=>{
        if (mode==='floorplan') drawFloorplan(target,plan,size,x,y,content);
        else drawDocument(target,surface,size,x,y,content);
        if (buildings) drawBuildingNames(target,plan,plan,size,x,y);
      },{north:'top'});
    const image=await createImageBitmap(blob);
    canvas.width=image.width;canvas.height=image.height;
    ctx.drawImage(image,0,0);image.close();
  }
  /** 無地の下地以外の画素を数える。@param x 左端 @param y 上端 @param w 横幅 @param h 高さ @returns 変化した画素数 */
  function ink(x:number,y:number,w:number,h:number):number {
    const data=ctx.getImageData(x,y,w,h).data;
    let count=0;
    for (let i=0;i<data.length;i+=4) if (data[i]!==255 || data[i+1]!==254 || data[i+2]!==249) count++;
    return count;
  }
  const grids=[];
  for (const mode of ['world','region','floorplan']) {
    for (const [scale,grid] of [[24,false],[5.99,true],[6,true],[23.99,true],[24,true]] as const) {
      await sample(mode,scale,grid);
      grids.push([mode,scale,grid,ink(2,2,48,48)>0,scale>=23 && ink(4,3,4,2)>0]);
    }
  }
  // 幅8.25、高さ3.5分割セルの右端は260px、下端は184px。切り上げた端は背景色を保つ。
  const {makeObject,setObjectSize}=await import(root+'placed-assets/objects.ts');
  const desk=makeObject('furniture',2,2,4);
  setObjectSize(desk,8.25,3.5);
  plan.objects=[desk];
  await sample('floorplan',64,false);
  const furniture=[ink(254,178,3,3),ink(264,150,3,3),ink(150,187,3,3)];
  plan.objects=[];
  plan.buildings=[{name:'本館',subtitle:'別称',fontSize:16,label:{x:32,y:32},needsReview:true,
    selection:{levels:{1:{floors:rectangle({x:12,y:12},{x:51,y:51}),walls:[],pillars:[],site:[]}}}}];
  await sample('floorplan',32,false);
  const off=ink(0,0,512,512);
  await sample('floorplan',32,false,true);
  const name=ink(235,246,42,18),note=ink(235,266,42,14),outside=ink(0,0,222,512)+ink(290,0,222,512);
  const review=canvas.toDataURL();
  plan.buildings[0].needsReview=false;
  await sample('floorplan',32,false,true);
  return {grids,furniture,off,name,note,outside,same:review===canvas.toDataURL()};
}
/** 出力画像上の方眼しきい値と登録表示の除外を確認する。@param fixture ブラウザ @returns 完了 */
async function verifySamples({page}:{page:Page}) {
  await page.goto('/');
  const samples=await page.evaluate(imageSamples);
  for (const [mode,scale,grid,base,division] of samples.grids) {
    expect([base,division],String([mode,scale,grid])).toEqual([grid && Number(scale)>=6,grid && mode!=='world' && Number(scale)>=24]);
  }
  expect(samples.furniture).toEqual([9,0,0]);
  expect(samples).toMatchObject({off:0,outside:0,same:true});
  expect(samples.name).toBeGreaterThan(0);
  expect(samples.note).toBeGreaterThan(0);
}
test('3モードのPNGを採色し方眼の6pxと24pxの境界・建物名と補足だけの出力を確認する',verifySamples);
