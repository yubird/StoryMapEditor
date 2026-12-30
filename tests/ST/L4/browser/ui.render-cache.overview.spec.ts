/**
 * @file 地域の概観画像の再利用と部分更新、地形を戻した後の画素や施設と線路の重なりを確認する。
 * @see [描画キャッシュ・共通寸法](../../../../docs/specs/L4/ui.render-cache.md)
 */
import { test, expect, type Page } from '@playwright/test';

/** 縮小キャッシュの再利用、塗り・施設の更新、PNG用の詳細経路を確認する。@param fixture 画面 @returns 完了 */
async function overviewCache({ page }: { page: Page }): Promise<void> {
  await page.goto('/');
  const result = await page.evaluate(checkRendering);
  expect(result.reused).toBe(1); expect(result.changed).toEqual([145, 197, 143]);
  expect(result.before).toEqual([180, 198, 231]); expect(result.restored).toEqual(result.before);
  expect(result.assetChanged).toBeGreaterThan(1); expect(result.exportDraws).toBeGreaterThan(1);
  /** 実際のCanvasで再利用と編集無効化を検証する。@param なし @returns 色と描画回数 */
  async function checkRendering(): Promise<{ reused: number; changed: number[]; before: number[]; restored: number[]; assetChanged: number; exportDraws: number }> {
    const renderPath = '/src/features/canvas/render.ts', mapPath = '/src/features/map/document.ts', blockPath = '/src/features/canvas/map-blocks.ts';
    const { drawDocument } = await import(renderPath), { createDocument, addFacility } = await import(mapPath), { invalidateMapCell } = await import(blockPath);
    const doc = createDocument(128, 128), canvas = document.createElement('canvas'); canvas.width = 256; canvas.height = 256;
    const ctx = canvas.getContext('2d')!, original = CanvasRenderingContext2D.prototype.drawImage;
    let draws = 0;
    /** 画像描画呼び出しを数える。@param image 描画画像 @param args 描画座標 @returns なし */
    function countImages(this: CanvasRenderingContext2D, image: CanvasImageSource, ...args: number[]): void { draws++; Reflect.apply(original, this, [image, ...args]); }
    /** 対象セル中央の色を取得する。@param なし @returns RGB */
    function color(): number[] { return Array.from(ctx.getImageData(4, 4, 1, 1).data).slice(0, 3); }
    CanvasRenderingContext2D.prototype.drawImage = countImages;
    try {
      for (let y = 16; y < 32; y++) for (let x = 16; x < 32; x++) doc.paint[`${x},${y}`] = 'water';
      doc.paint['200,200'] = 'water';
      drawDocument(ctx, doc, 1, 0, 0, true); const before = color();
      draws = 0; drawDocument(ctx, doc, .5, 0, 0, true); const reused = draws;
      for (let y = 16; y < 32; y++) for (let x = 16; x < 32; x++) { const at = `${x},${y}`; doc.paint[at] = 'forest'; invalidateMapCell(doc, at); }
      drawDocument(ctx, doc, 1, 0, 0, true); const changed = color();
      const restoredPaint = { ...doc.paint }; for (let y = 16; y < 32; y++) for (let x = 16; x < 32; x++) restoredPaint[`${x},${y}`] = 'water';
      doc.paint = restoredPaint; drawDocument(ctx, doc, 1, 0, 0, true); const restored = color();
      const facility = addFacility(doc, 10, 10); drawDocument(ctx, doc, 1, 0, 0, true);
      facility.appeared = !facility.appeared; draws = 0; drawDocument(ctx, doc, 1, 0, 0, true); const assetChanged = draws;
      draws = 0; drawDocument(ctx, doc, 1, 0, 0, false); const exportDraws = draws;
      return { reused, changed, before, restored, assetChanged, exportDraws };
    } finally { CanvasRenderingContext2D.prototype.drawImage = original; }
  }
}
test('縮小画像の再利用・セル更新・辞書差替え・施設変更・出力詳細経路', overviewCache);

test('地域の概観でも施設の凹みと駅の穴を保ち、線路を施設・駅と坑口の奥に描く', /** 概観の切替前後とPNGの描画経路を照合する。@param fixture ブラウザ @returns 完了 */ async ({ page }) => {
  await page.goto('/');
  const samples = await page.evaluate(/** 凹みと穴の色、線路と輪郭・坑口の描画順を調べる。@param なし @returns 倍率別の描画結果 */ async () => {
    const render = '/src/features/canvas/render.ts', model = '/src/features/map/document.ts';
    const grid = '/src/utils/grid.ts', tunnels = '/src/features/tunnel/endpoints.ts';
    const { drawDocument } = await import(render), { createDocument, addFacility } = await import(model);
    const { point } = await import(grid), { createEndpointTunnel } = await import(tunnels);
    const doc = createDocument(128, 64);
    for (const left of [4, 28, 90]) {
      const item = addFacility(doc, left, 8, left === 90 ? 'station' : 'facility');
      item.cells = [];
      for (let x = 0; x < 64; x++) for (let y = 0; y < 64; y++) {
        if (x < 12 || y >= 52 || (left !== 4 && (x >= 52 || y < 12))) item.cells.push(x + ',' + y);
        else doc.paint[(left * 4 + x) + ',' + (32 + y)] = left === 4 ? 'road' : 'water';
      }
    }
    const track = { id: 'rail', start: point(208, 57, 4), end: point(359, 57, 4), endConnection: { stationId: doc.facilities[2].id } };
    doc.trackLines = [track];
    doc.tunnels = [createEndpointTunnel({ x: 256, y: 57.5 }, { x: 312, y: 57.5 }, 12)];
    const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d')!;
    canvas.width = 512; canvas.height = 256;
    const samples = [], colors: string[] = [], original = CanvasRenderingContext2D.prototype.stroke;
    let crosses: boolean | undefined;
    /** 概観の合成面と最終画像に描く線の順番を記録する。@param args パス @returns なし */
    function record(this: CanvasRenderingContext2D, ...args: unknown[]): void {
      colors.push(String(this.strokeStyle));
      if (this.strokeStyle === '#e5b93f') {
        const probe = this.getTransform().transformPoint({ x: 220, y: 57.5 });
        crosses = this.isPointInStroke(probe.x, probe.y);
      }
      Reflect.apply(original, this, args);
    }
    CanvasRenderingContext2D.prototype.stroke = record;
    try {
      for (const scale of [1, 1.984, 2, 2.048, 4]) {
        for (const screen of [true, false]) {
          // ブロックの縮小合成で変わる地色は同じ倍率・経路の下地と比較する。
          drawDocument(ctx, { ...doc, facilities: [], trackLines: [] }, scale, 0, 0, screen);
          const road = pixel(12, 16), water = pixel(36, 16), pond = pixel(98, 16);
          colors.length = 0; crosses = undefined;
          drawDocument(ctx, doc, scale, 0, 0, screen);
          /** 基準セル位置のRGBを読む。@param x 列 @param y 行 @returns RGB */
          function pixel(x: number, y: number): number[] { return [...ctx.getImageData(x * scale, y * scale, 1, 1).data].slice(0, 3); }
          const trackIndex = colors.indexOf('#e5b93f'), outlineIndex = colors.indexOf('#60645b'), portalIndex = colors.indexOf('#595959');
          const rail = crosses;
          crosses = undefined;
          track.start = point(240, 57, 4);
          drawDocument(ctx, doc, scale, 0, 0, screen);
          const moved = crosses;
          track.start = point(208, 57, 4);
          samples.push({ scale, screen, road, water, pond, trackIndex, outlineIndex, portalIndex, rail, moved,
            notch: pixel(12, 16), yard: pixel(36, 16), station: pixel(98, 16), wall: pixel(5, 16) });
        }
      }
    } finally { CanvasRenderingContext2D.prototype.stroke = original; }
    return samples;
  });
  for (const sample of samples) {
    expect(sample.road[0]).toBeLessThan(120);
    expect(sample.water[2]).toBeGreaterThan(sample.water[0]);
    expect(sample).toMatchObject({ notch: sample.road, yard: sample.water, station: sample.pond, wall: [255, 255, 255] });
    expect(sample.trackIndex).toBeGreaterThanOrEqual(0);
    expect(sample.outlineIndex).toBeGreaterThan(sample.trackIndex);
    expect(sample.portalIndex).toBeGreaterThan(sample.outlineIndex);
    expect(sample).toMatchObject({ rail: true, moved: false });
  }
});

test('地域の概観で地形を塗り戻すと初期表示と再構築後の全画素に一致する',
  /** 部分補修で生じる色差を検出する。@param fixture ブラウザ @returns 完了 */
  async ({ page }) => {
    await page.goto('/');
    const result = await page.evaluate(
      /** 同じ辞書を更新し、最終表示のRGBAを比較する。@param なし @returns 各段階の差の有無 */
      async () => {
        const renderPath = '/src/features/canvas/render.ts', mapPath = '/src/features/map/document.ts', blockPath = '/src/features/canvas/map-blocks.ts';
        const { drawDocument, invalidateMapRendering } = await import(renderPath);
        const { createDocument } = await import(mapPath), { invalidateMapCell } = await import(blockPath);
        const doc = createDocument(64, 64, 4), canvas = document.createElement('canvas');
        canvas.width = canvas.height = 64;
        const ctx = canvas.getContext('2d')!;
        for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) doc.paint[`${x},${y}`] = x % 32 < 16 ? 'water' : 'forest';

        /** 左上を塗り替えて概観を描く。@param kind 変更する地形。省略時は描画のみ @returns 表示画素 */
        function draw(kind?: 'mountain' | 'water'): Uint8ClampedArray {
          if (kind) for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
            const key = `${x},${y}`;
            doc.paint[key] = kind;
            invalidateMapCell(doc, key);
          }
          drawDocument(ctx, doc, 1, 0, 0, true);
          return ctx.getImageData(0, 0, 64, 64).data;
        }
        const before = draw(), changed = draw('mountain'), restored = draw('water');
        invalidateMapRendering(doc);
        const rebuilt = draw();
        /** 初期画像との違いを調べる。@param value 成分値 @param index 成分位置 @returns 初期値と異なるか */
        function differs(value: number, index: number): boolean { return value !== before[index]; }
        return { changed: changed.some(differs), restored: restored.some(differs), rebuilt: rebuilt.some(differs) };
      });
    expect(result).toEqual({ changed: true, restored: false, rebuilt: false });
  });

/** 駅の旧色と画面の強調色が出力に残らず、概観の再描画でも元の色へ戻ることを確認する。@param fixture 画面 @returns 完了 */
async function stationHighlight({page}:{page:Page}):Promise<void>{
  await page.goto('/');
  const result=await page.evaluate(
    /** 大きい駅の左上寄りで方眼と名前を避け、塗りの色を比較する。@param なし @returns 各操作の画素と凡例 */
    async()=>{
      const render='/src/features/canvas/render.ts',model='/src/features/map/document.ts',grid='/src/utils/grid.ts';
      const legend='/src/features/mcp/legend.ts',mcp='/src/features/mcp/render.ts',framePath='/src/features/export/frame.ts';
      const {drawDocument}=await import(render),{createDocument,addFacility}=await import(model),{rectangle}=await import(grid);
      const {mapLegend}=await import(legend),{renderLayers}=await import(mcp),{exportFrame}=await import(framePath);
      const doc=createDocument(16,16);
      const station=addFacility(doc,2,2,'station');
      station.cells=rectangle({x:0,y:0},{x:31,y:31});
      station.paletteId='old';
      station.fillColor='#aa2255';
      doc.palettes.map.push({id:'old',name:'旧指定',color:station.fillColor});
      const canvas=document.createElement('canvas');
      canvas.width=512;canvas.height=512;
      const ctx=canvas.getContext('2d')!;
      const data={mode:'region',drawing:doc,palette:doc.palettes.map};
      const frame=exportFrame('region',doc,{kind:'whole'},{});
      const layers=renderLayers({includeFacilityNames:false},data);
      const colors=[];
      for(const scale of [1,32]){
        for(const state of ['通常','強調','解除','出力']){
          const selection=state==='強調'?new Set([station.id]):undefined;
          drawDocument(ctx,doc,scale,0,0,state==='出力'?layers:true,undefined,undefined,undefined,undefined,undefined,selection);
          const at=Math.floor(6.125*scale);
          colors.push(Array.from(ctx.getImageData(at,at,1,1).data).slice(0,3));
        }
      }
      const entry=mapLegend({frame,data,layers,modes:[],comments:[]},{id:station.id}).entries[0];
      const { point } = await import(grid);
      doc.trackLines = [{ id: 'line', start: point(2, 2, 4), end: point(6, 2, 4) }];
      const visible = mapLegend({ frame, data, layers, modes: [], comments: [] }, {});
      const hidden = mapLegend({ frame, data, layers: renderLayers({ includeTracks: false }, data), modes: [], comments: [] }, {});
      return {colors,color:entry.color,palette:entry.palette,visible:visible.entries,hidden:hidden.entries};
    });
  const yellow=[255,192,0],cyan=[65,226,255];
  expect(result.colors).toEqual([yellow,cyan,yellow,yellow,yellow,cyan,yellow,yellow]);
  expect(result.color).toBe('#ffc000');
  expect(result.palette).toBeUndefined();
  expect(result.visible).toContainEqual(expect.objectContaining({ kind: 'track', id: 'line' }));
  expect(result.visible).not.toContainEqual(expect.objectContaining({ kind: 'trackCells' }));
  expect(result.hidden).not.toContainEqual(expect.objectContaining({ kind: 'track' }));
}
test('駅の強調色は選択中だけ使い、概観・詳細の解除後と画像出力・凡例は標準色に戻る',stationHighlight);
