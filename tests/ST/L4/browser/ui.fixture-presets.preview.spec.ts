/**
 * @file 建具の設定や候補の違いがプレビューに反映されることを確認する。
 * @see [戸・窓の配置と設定](../../../../docs/specs/L5/editor.fixtures.md)
 */
import { test, expect } from '@playwright/test';

/** サンプルの正面図をブラウザで表示する。@param page ページ @returns なし */
async function renderPreview(page: import('@playwright/test').Page): Promise<void> {
  await page.goto('/');
  await page.evaluate(async () => {
    const modulePath = '/src/features/fixture-presets/preview.ts';
    const { fixturePreview } = await import(modulePath);
    const svg = fixturePreview('window', { sillHeightCm: 80, openingHeightCm: 60, treatment: 'materials', segments: [{ materialId: 'lattice', heightCm: 30 }, { materialId: 'open', heightCm: 30 }] });
    svg.dataset.testPreview = ''; document.body.append(svg);
  });
}

/** 正面図の開口位置、分割、素材画像の読み込みを確認する。@param context テスト環境 @returns なし */
async function previewTest({ page }: { page: import('@playwright/test').Page }): Promise<void> {
  await renderPreview(page);
  const svg = page.locator('[data-test-preview]');
  await expect(svg).toHaveAttribute('aria-label', '窓の正面図');
  await expect(svg.locator('rect').nth(1)).toHaveAttribute('y', '80');
  await expect(svg.locator('rect').nth(1)).toHaveAttribute('width', '120');
  await expect(svg.locator('[data-boundary=ceiling]')).toHaveAttribute('y', '-14'); await expect(svg.locator('[data-boundary=floor]')).toHaveAttribute('y', '220');
  await expect(svg.locator('text')).toHaveText(['天井', '床']);
  await expect(svg.locator('image')).toHaveCount(1);
  await expect(svg.locator('image')).toHaveAttribute('height', '30');
  const href = await svg.locator('image').getAttribute('href');
  expect(href).toBeTruthy();
  const imageLoaded = await page.evaluate(/** SVG素材を画像として読み込む。@param url 素材URL @returns 読み込めたか */ async url => {
    const image = new Image(); image.src = url;
    try { await image.decode(); return image.naturalWidth > 0; } catch { return false; }
  }, href!);
  expect(imageLoaded).toBe(true);
}
test('建具の正面図に開口と素材を表示する', previewTest);

test('建具の切り替え画面の天井帯で、現在値と候補それぞれの追従状態を比較できる', /** 同寸法で追従だけが異なる窓の選択と適用を検証する。@param context ブラウザー @returns 完了 */ async ({ page }) => {
  await page.goto('/');
  await page.evaluate(/** 追従指定のない旧建具と、追従・非追従の候補を開く。@param なし @returns ダイアログの表示完了 */ async () => {
    const path = '/src/features/fixture-presets/confirmation.ts';
    const { FixtureConfirmation } = await import(path);
    const config = { treatment: 'opening', sillHeightCm: 80, openingHeightCm: 80 };
    void new FixtureConfirmation().open('window', [{ widthMeters: 1.5, configuration: config }], [
      { id: 'fixed', name: '実寸窓', configuration: { ...config, fitToCeiling: false } },
      { id: 'fit', name: '追従窓', configuration: { ...config, fitToCeiling: true } },
    ]);
  });
  const dialog = page.getByRole('dialog', { name: '建具を設定' });
  const previews = dialog.getByRole('img', { name: '窓の正面図' });
  const current = previews.first(), candidate = previews.nth(1);
  await expect(previews).toHaveCount(1);
  await expect(current.locator('text')).toHaveText(['天井（追従）', '床']);
  await dialog.getByRole('button', { name: '実寸窓', exact: true }).click();
  await expect(current).toHaveAccessibleDescription('天井（追従）');
  await expect(candidate.locator('text')).toHaveText(['天井（非追従）', '床']);
  for (const preview of [current, candidate]) {
    for (const name of ['ceiling', 'floor']) {
      const band = preview.locator(`[data-boundary=${name}]`);
      const bounds = (await band.boundingBox())!, label = (await band.locator('+ text').boundingBox())!;
      expect(bounds.height).toBeGreaterThan(14);
      expect(label.x).toBeGreaterThanOrEqual(bounds.x);
      expect(label.x + label.width).toBeLessThanOrEqual(bounds.x + bounds.width);
      expect(label.y).toBeGreaterThanOrEqual(bounds.y);
      expect(label.y + label.height).toBeLessThanOrEqual(bounds.y + bounds.height);
    }
  }
  await dialog.getByRole('button', { name: 'プリセットを適用' }).click();
  await expect(dialog.getByRole('heading', { name: '変更後の建具' })).toBeVisible();
  await dialog.getByRole('button', { name: '追従窓', exact: true }).click();
  await expect(current.locator('text')).toHaveText(['天井（非追従）', '床']);
  await expect(candidate.locator('text')).toHaveText(['天井（追従）', '床']);
});

test('全建具素材の代表寸法と取っ手のSVGを読み込める', /** 各部品の参照と画像の復号を確認する。@param fixtures ブラウザ @returns 完了 */ async ({page}) => {
  await page.goto('/');
  const counts = await page.evaluate(/** 全素材の寸法別画像と取っ手を復号する。引数なし @returns 画像数 */ async () => {
    const directory = '/src/features/fixture-presets/';
    const { MATERIALS, HANDLES } = await import(directory + 'model.ts');
    const { materialImage, handleImage } = await import(directory + 'material-renderer.ts');
    const urls: string[] = [];
    for (const id of Object.keys(MATERIALS)) {
      for (const height of [10, 30, 90, 180, 300]) {
        const url = materialImage(id, height);
        if (id === 'open' && !url) continue;
        urls.push(url);
      }
    }
    const materials = urls.length;
    for (const id of Object.keys(HANDLES)) urls.push(handleImage(id));
    const parser = new DOMParser();
    for (const url of urls) {
      const source = decodeURIComponent(url.split(',')[1]);
      const doc = parser.parseFromString(source, 'image/svg+xml');
      if (/NaN|undefined|Infinity/.test(source)) throw new Error('SVGの座標または色が不正です');
      for (const match of source.matchAll(/(?:url\(#|href="#)([\w-]+)/g)) {
        if (!doc.getElementById(match[1])) throw new Error('参照先のないSVG部品 ' + match[1]);
      }
      const image = new Image();
      image.src = url;
      await image.decode();
    }
    return [materials, urls.length - materials];
  });
  expect(counts).toEqual([68 * 5, 12]);
});

test('面付けの丸引手は左右とも枠の内側から建具幅の2％離す', /** 素材と段境界ごとの余白を確認する。@param context ブラウザ @returns 完了 */ async ({page}) => {
  await page.goto('/');
  const gaps = await page.evaluate(/** 正面図上の枠から取っ手画像までの距離を測る。引数なし @returns 建具幅に対する余白の比率 */ async () => {
    const modulePath = '/src/features/fixture-presets/preview.ts';
    const {fixturePreview} = await import(modulePath);
    const ratios: number[] = [];
    for (const [materials, frame] of [[['wood'],5], [['fusuma'],3], [['beam-fade'],3.375], [['fusuma','wood'],5]] as const) {
      const segments = materials.map(/** 各段を等分する。@param materialId 素材 @returns 段の設定 */ materialId => ({ materialId, heightCm:180/materials.length }));
      for (const side of ['left','right']) {
        const svg: SVGSVGElement = fixturePreview('door', {sillHeightCm:0, openingHeightCm:180, treatment:'materials', segments, handle:{id:'round',side}});
        document.body.append(svg);
        const surface = svg.querySelector('[data-segment]')!.getBoundingClientRect();
        const handle = svg.querySelector('[data-fitting]')!.getBoundingClientRect();
        const inset = side === 'left' ? handle.left - surface.left : surface.right - handle.right;
        ratios.push(inset / surface.width - frame / 120);
        svg.remove();
      }
    }
    return ratios;
  });
  for (const gap of gaps) expect(gap).toBeCloseTo(0.02, 5);
});

test('舟底・長方形引手は左右の縦枠に収まり、台座の中央に付く', /** 枠付けの位置と左右の反転を検証する。@param context ブラウザ @returns 完了 */ async ({page}) => {
  await page.goto('/');
  const mounts = await page.evaluate(/** 枠の外端と取っ手の左右の余白を測る。引数なし @returns 外端差と左右の余白 */ async () => {
    const modulePath = '/src/features/fixture-presets/preview.ts';
    const {fixturePreview} = await import(modulePath);
    const result = [];
    for (const id of ['boat','inset']) for (const side of ['left','right'] as const) {
      const svg: SVGSVGElement = fixturePreview('door', {sillHeightCm:0, openingHeightCm:180, treatment:'materials',
        segments:[{materialId:'shoji',heightCm:120},{materialId:'wood',heightCm:60}], handle:{id,side}});
      document.body.append(svg);
      const surface = svg.querySelector('[data-segment]')!.getBoundingClientRect();
      const base = svg.querySelector('[data-fitting-base]')!.getBoundingClientRect();
      const handle = svg.querySelector('[data-fitting]')!.getBoundingClientRect();
      const unit = surface.width / 120;
      result.push({edge:base[side] - surface[side], left:(handle.left-base.left)/unit, right:(base.right-handle.right)/unit,
        top:(handle.top-base.top)/unit, bottom:(base.bottom-handle.bottom)/unit, height:handle.height/unit, width:handle.width/unit, id});
      svg.remove();
    }
    return result;
  });
  for (const mount of mounts) {
    expect(mount.edge).toBeCloseTo(0, 3);
    expect(mount.left).toBeCloseTo(1.6, 3);
    expect(mount.top).toBeCloseTo(2.2, 3);
    expect(mount.bottom).toBeCloseTo(2.2, 3);
    expect(mount.height).toBeCloseTo(14 * 1.15 * 1.1, 3);
    expect(mount.width).toBeCloseTo((mount.id === 'boat' ? 5 : 6) * 1.15 * 1.2, 3);
    expect(mount.left).toBeCloseTo(mount.right, 3);
  }
});

test('格子・障子の横桟は等間隔で木板の格子窓は補強帯の間に収まる', /** 各段の高さで描画済みのSVGを測る。@param context ブラウザ @returns 完了 */ async ({page}) => {
  await page.goto('/');
  const failures = await page.evaluate(/** 桟の間隔と帯鉄からの余白を調べる。引数なし @returns 不整合のある素材と高さ */ async () => {
    const modulePath = '/src/features/fixture-presets/material-renderer.ts';
    const {materialImage} = await import(modulePath);
    const errors: string[] = [];
    for (let height = 10; height <= 300; height += 10) {
      for (const id of ['shoji','lattice-shoji','shoji-horizontal','shoji-glass','shoji-round','wood-banded-peep','lattice','iron-grille','lattice-glass']) {
        const url: string = materialImage(id, height);
        const svg = new DOMParser().parseFromString(decodeURIComponent(url.split(',')[1]), 'image/svg+xml').documentElement;
        svg.setAttribute('width','120');
        svg.setAttribute('height',String(height));
        document.body.append(svg);
        const parts = new Map<string, DOMRect[]>();
        for (const use of svg.querySelectorAll('use')) {
          const key = use.href.baseVal;
          if (!parts.has(key)) parts.set(key, []);
          parts.get(key)!.push(use.getBoundingClientRect());
        }
        if (id === 'wood-banded-peep') {
          const [upper, lower] = parts.get('#part-bands')!;
          const [window] = parts.get('#part-peep')!;
          if (!(upper.bottom < window.top && window.top < window.bottom && window.bottom < lower.top)) errors.push(id + height);
        } else {
          const lattice = ['lattice','iron-grille','lattice-glass'].includes(id);
          const key = id === 'lattice' ? 'lattice' : id === 'iron-grille' ? 'grille' : 'bars';
          const part = lattice ? key : id === 'shoji-horizontal' ? 'fine' : 'screen';
          const rails = parts.get('#part-' + part + '-rail') ?? [];
          const count = (part === 'bars' ? 3 : 2) * Math.max(1, Math.round(height / 120));
          if (lattice ? rails.length !== count : height >= 90 && rails.length < 3) errors.push(id + height);
          for (let i = 2; i < rails.length; i++) {
            if (Math.abs(rails[i].top - 2 * rails[i-1].top + rails[i-2].top) > 0.01) errors.push(id + height);
          }
        }
        svg.remove();
      }
    }
    return errors;
  });
  expect(failures).toEqual([]);
});

test('木材4色の四方枠と鋲・帯鉄は短い段でも内寸に収まる',
  /** 色別の縦枠、横枠と金具の描画範囲を測る。@param context ブラウザ @returns 完了 */
  async ({page}) => {
    await page.goto('/');
    const results = await page.evaluate(
      /** 枠の色と、各金具が内側に残す余白を取得する。@param なし @returns 色と余白 */
      async () => {
        const directory = '/src/features/fixture-presets/';
        const {MATERIALS} = await import(directory+'model.ts');
        const {materialImage,materialFrameWidth} = await import(directory+'material-renderer.ts');
        const parser = new DOMParser(), frames = new Map<string,string>();
        let studs = 0, straps = 0, margin = Infinity;
        for (const id of Object.keys(MATERIALS)) {
          const item = MATERIALS[id];
          if (item.category !== '木材' || item.shape === 'panel') continue;
          for (const h of [10,30,120,180]) {
            const svg = parser.parseFromString(decodeURIComponent(materialImage(id,h).split(',')[1]),'image/svg+xml');
            const w = materialFrameWidth(id,h);
            const root = svg.documentElement;
            const rails = root.querySelectorAll(':scope > rect[fill="url(#rail)"]');
            if (!root.querySelector(':scope > path[fill="url(#oak)"]') || rails.length!==2 ||
              Number(rails[0].getAttribute('height'))!==w || Number(rails[1].getAttribute('y'))!==h-w) throw Error(id+' 枠');
            const paint = svg.getElementById('oak')!.outerHTML + svg.getElementById('rail')!.outerHTML;
            if (frames.has(item.color) && frames.get(item.color)!==paint) throw Error(id+' 枠の色');
            frames.set(item.color,paint);
            for (const use of root.querySelectorAll(':scope > use')) {
              const ref = use.getAttribute('xlink:href');
              if (ref!=='#oak-stud' && ref!=='#part-strap') continue;
              const transform = (use as SVGUseElement).transform.baseVal.consolidate()!.matrix;
              const {a:sx,d:sy,e:x,f:y} = transform;
              if (ref==='#oak-stud') {
                studs++;
                margin=Math.min(margin,x-3*sx-w,120-w-x-3*sx,y-3.4*sy-w,h-w-y-3.4*sy);
              } else {
                straps++;
                margin=Math.min(margin,y-4.5*sy-w,h-w-y-5.5*sy);
              }
            }
          }
        }
        return {colors:new Set(frames.values()).size, studs, straps, margin};
      });
    expect(results.colors).toBe(4);
    expect(results.studs).toBe(2*4*4*16);
    expect(results.straps).toBe(4*4*2);
    expect(results.margin).toBeGreaterThan(0);
  });

test('襖紙は絵柄より高い段でも全面を覆う', /** 開口背景が透ける画素を調べる。@param context ブラウザ @returns 完了 */ async ({page}) => {
  await page.goto('/');
  const transparent = await page.evaluate(/** 襖紙の描画結果から透明部分を検出する。引数なし @returns 透明部分のある素材と高さ */ async () => {
    const directory = '/src/features/fixture-presets/';
    const { MATERIALS } = await import(directory + 'model.ts');
    const { materialImage } = await import(directory + 'material-renderer.ts');
    const canvas = document.createElement('canvas');
    canvas.width = 120;
    const ctx = canvas.getContext('2d', {willReadFrequently:true})!;
    const failures: string[] = [];
    for (const id of Object.keys(MATERIALS)) {
      if (!id.startsWith('fusuma')) continue;
      for (const height of [90,120,180,300]) {
        canvas.height = height;
        const image = new Image();
        image.src = materialImage(id, height);
        await image.decode();
        ctx.drawImage(image, 0, 0, canvas.width, height);
        const pixels = ctx.getImageData(0, 0, canvas.width, height).data;
        for (let i = 3; i < pixels.length; i += 4) {
          if (pixels[i] !== 255) { failures.push(id + ' ' + height); break; }
        }
      }
    }
    return failures;
  });
  expect(transparent).toEqual([]);
});

test('開口の外枠は戸で三方、窓で四方を囲み、素材を入れても残る', /** 床側の枠、開口状態、素材との重なりを確認する。@param context ブラウザ @returns 完了 */ async ({page}) => {
  await page.goto('/');
  const results = await page.evaluate(/** 外枠の各辺に線があるか調べる。引数なし @returns 各状態の描画結果 */ async () => {
    const path = '/src/features/fixture-presets/preview.ts';
    const {fixturePreview} = await import(path);
    const checks = [];
    for (const kind of ['door','window']) {
      for (const treatment of ['opening','materials']) {
        const sillHeightCm = kind === 'door' ? 0 : 80;
        const config = {sillHeightCm, openingHeightCm:120, treatment,
          ...(treatment === 'materials' ? {segments:[{materialId:'shoji', heightCm:60},{materialId:'open',heightCm:60}]} : {})};
        const svg: SVGSVGElement = fixturePreview(kind, config);
        document.body.append(svg);
        const frame = svg.querySelector<SVGPathElement>('[data-opening-frame] path')!;
        const bottom = 220 - sillHeightCm;
        checks.push({
          left:frame.isPointInStroke(new DOMPoint(38,bottom-60)),
          right:frame.isPointInStroke(new DOMPoint(162,bottom-60)),
          head:frame.isPointInStroke(new DOMPoint(100,bottom-122)),
          sill:frame.isPointInStroke(new DOMPoint(100,bottom+2)),
          segments:svg.querySelectorAll('[data-segment]').length,
        });
        svg.remove();
      }
    }
    return checks;
  });
  for (const [index,result] of results.entries()) {
    expect(result).toEqual({left:true, right:true, head:true, sill:index>=2, segments:index%2});
  }
});

test('角引手は縦長、縦棒ハンドルは握りだけを太くし、鋲と輪の間に余白を残す', /** 表示寸法と鋲の位置を確認する。@param context ブラウザ @returns 完了 */ async ({page}) => {
  await page.goto('/');
  const result = await page.evaluate(/** 正面図の取っ手とSVG部品を測定する。@param なし @returns 表示寸法と左右の間隔 */ async () => {
    const modulePath = '/src/features/fixture-presets/preview.ts';
    const { fixturePreview } = await import(modulePath);
    const sizes: number[][] = [], gaps: number[] = [];
    let grip = 0;
    for (const id of ['square','bar','round','wood-pull','ring','deep-inset','recessed-pull']) for (const side of ['left','right']) {
      const svg: SVGSVGElement = fixturePreview('door', {sillHeightCm:0, openingHeightCm:180, treatment:'materials',
        segments:[{materialId:'wood-studded',heightCm:180}],handle:{id,side}});
      const fitting = svg.querySelector('image[data-fitting]')!;
      const width = Number(fitting.getAttribute('width'));
      if (side === 'left') sizes.push([width, Number(fitting.getAttribute('height'))]);
      if (id === 'bar') {
        const doc = new DOMParser().parseFromString(decodeURIComponent(fitting.getAttribute('href')!.split(',')[1]),'image/svg+xml');
        grip = Number(doc.querySelector('#bar rect')!.getAttribute('width'));
      }
      if (id === 'ring') {
        document.body.append(svg);
        const surface = svg.querySelector('[data-segment]')!.getBoundingClientRect();
        const ring = fitting.getBoundingClientRect();
        const inset = side === 'left' ? ring.left - surface.left : surface.right - ring.right;
        gaps.push(inset * 120 / surface.width - 5);
        gaps.push(Math.min(ring.top - surface.top, surface.bottom - ring.bottom) * 180 / surface.height - (32 + 2.2 * .82));
        svg.remove();
      }
    }
    return {sizes,grip,gaps};
  });
  expect(result.grip).toBe(32);
  for (const [index,[w,h]] of [[8,10.4],[6,22],[8,8],[4,24],[12,16],[16,30],[18,28]].entries()) {
    expect(result.sizes[index][0]).toBeCloseTo(w * 1.15);
    expect(result.sizes[index][1]).toBeCloseTo(h * 1.15);
  }
  for (const gap of result.gaps) expect(gap).toBeGreaterThan(1);
});

test('竹組みの色と鉄板・漆喰の金具を素材ごとに切り替える', /** 全面と短い窓で竹・金具・小舞の本数と間隔を確認する。@param context ブラウザ @returns 完了 */ async ({page}) => {
  await page.goto('/');
  const results = await page.evaluate(/** 生成画像の部品を数える。@param なし @returns 寸法別の検証結果 */ async () => {
    const modulePath = '/src/features/fixture-presets/material-renderer.ts';
    const {materialImage} = await import(modulePath);
    const parser = new DOMParser();
    const rows = [];
    for (const h of [60,180]) {
      /** 指定した素材の描画要素を取得する。@param id 素材ID @returns SVG文書 */
      function surface(id: string): Document {
        return parser.parseFromString(decodeURIComponent(materialImage(id,h).split(',')[1]), 'image/svg+xml');
      }
      const bamboo = surface('bamboo'), amber = surface('bamboo-amber'), komai = surface('komai');
      const rails = komai.querySelectorAll('rect[fill="url(#rear)"]');
      const gap = (h - 10) / (rails.length + 1);
      let even = true;
      for (const [i, rail] of rails.entries()) {
        const center = Number(rail.getAttribute('y')) + Number(rail.getAttribute('height')) / 2;
        if (Math.abs(center - 5 - gap * (i + 1)) > .002) even = false;
      }
      rows.push([
        bamboo.querySelectorAll('rect[fill="url(#b)"]').length, amber.querySelectorAll('rect[fill="url(#b)"]').length,
        bamboo.getElementById('b')!.outerHTML !== amber.getElementById('b')!.outerHTML,
        komai.querySelectorAll('rect[fill="url(#cane)"]').length, rails.length, even,
        surface('iron').querySelectorAll('use[href="#rivet"]').length, surface('iron-banded').querySelectorAll('use[href="#rivet"]').length,
        surface('plaster').querySelectorAll('use[fill="url(#blacksmith)"]').length, surface('plaster-corners').querySelectorAll('use[fill="url(#blacksmith)"]').length,
      ]);
    }
    return rows;
  });
  expect(results).toEqual([[17,17,true,12,6,true,0,7,0,4], [17,17,true,12,12,true,0,14,0,4]]);
});

test('MCPの塀の戸の正面図は天井高を持たず空と左右の塀を描く',
  /** 出力したPNGの塀の上下と返却する寸法を確認する。@param context ブラウザー @returns 完了 */
  async ({page}) => {
    await page.goto('/');
    const data = await page.evaluate(/** 床に接する門の正面図を生成する。@param なし @returns 出力情報と代表色 */ async () => {
      const render = '/src/features/mcp/render-fixture.ts', documentPath = '/src/features/floorplan/document.ts', grid = '/src/utils/grid.ts';
      const {renderFixture} = await import(render), {makeFixture} = await import(documentPath), {point} = await import(grid);
      const wall = {id:'gate',kind:'fence',start:point(80,80,4),end:point(96,80,4)};
      const gate = makeFixture(wall,4,'door',2,4);
      gate.configuration = {sillHeightCm:0,openingHeightCm:180,treatment:'opening'};
      const root = {division:4,walls:[wall],fixtures:[gate],floors:{'84,80':'wood'}};
      const {png,ceilingHeightCm,previewCeilingHeightCm,openingHeightCm,fixtureReferenceNote} = await renderFixture(root,root,gate.id,new AbortController().signal);
      const image = await createImageBitmap(new Blob([png]));
      const ctx = new OffscreenCanvas(image.width,image.height).getContext('2d')!;
      ctx.drawImage(image,0,0); image.close();
      return {ceilingHeightCm,previewCeilingHeightCm,openingHeightCm,fixtureReferenceNote,
        sky:[...ctx.getImageData(10,100,1,1).data],side:[...ctx.getImageData(10,700,1,1).data]};
    });
    expect(data).toMatchObject({ceilingHeightCm:null,previewCeilingHeightCm:null,openingHeightCm:180,sky:[216,234,240,255],side:[216,211,198,255]});
    expect(data.fixtureReferenceNote).toContain('上部開放');
  });
