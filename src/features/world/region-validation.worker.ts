/**
 * @file 地域と間取りを順に検証し、作業領域に渡すモデルごとに受信確認を待つ。
 * @see [作品の作業領域](../../../docs/specs/L2/io.workspace.md)
 */
/// <reference lib="webworker" />
import { saveRailRoutes, type SavedRailRoute } from '../routing/rail-persistence.ts';
import { WorkPackage } from '../persistence/work-package.ts';
import { restorePackageFloorplan } from '../persistence/package-file.ts';
import { validateWorkFloorFixtures } from '../persistence/work-fixtures.ts';
import { compactDrawing, floorDrawings, modelFloors, type TileFiles } from '../persistence/work-tiles.ts';
import type { PreparedTileFiles } from '../persistence/prepared-work.ts';

export type RegionValidationResult =
  | { status: 'floorplan'; id: string; planId: string; content: string; files: PreparedTileFiles }
  | {
      status: 'ready';
      id: string;
      name: string;
      plans: string[];
      routeModes: Map<string, string>;
      railRoutes: SavedRailRoute[];
      content?: string;
      files?: PreparedTileFiles;
    }
  | { status: 'error'; id?: string; name?: string; error: string }
  | { status: 'complete' };

/**
 * 確定側が一単位を受け取るまで次のモデルを展開しない。
 * @param result 地域または間取りの検証結果
 * @param tiles 検証したタイル
 * @returns 受信側の応答
 */
function deliver(
  result:
    | Omit<Extract<RegionValidationResult, { status: 'floorplan' }>, 'files'>
    | Omit<Extract<RegionValidationResult, { status: 'ready' }>, 'files'>,
  tiles: TileFiles,
): Promise<void> {
  return new Promise<void>(
    /**
     * 応答を受ける準備をして結果を届ける。
     * @param resolve 完了通知
     * @returns なし
     */
    resolve => {
      self.addEventListener(
        'message',
        /**
         * 受信確認で次の単位へ進める。
         * @param なし
         * @returns なし
         */
        () => resolve(),
        { once: true },
      );
      const files = [...tiles];
      const transfer = files.map(
        /**
         * 転送するバッファを取得する。
         * @param file ファイル名とバイト列
         * @returns バッファ
         */
        ([, bytes]) => bytes.buffer,
      );
      postMessage({ ...result, files }, { transfer });
    },
  );
}

/**
 * 検証済み間取りの各階から、タイルで復元できるセルを取り除く。
 * @param model 編集モデル
 * @param saved 保存用間取り
 * @returns メタデータだけの間取り
 */
function compactPlan(model: Record<string, unknown>, saved: unknown): Record<string, unknown> {
  const original = floorDrawings(saved);
  const packed = new Map<number, Record<string, unknown>>();
  for (const [id, floor] of modelFloors(model)) {
    packed.set(id, compactDrawing(floor, original.get(id)!, 'floor'));
  }
  const root = packed.get(1)!;
  if (packed.has(0)) {
    root.basement = packed.get(0);
  }
  if (Array.isArray(model.upperFloors)) {
    root.upperFloors = [...packed]
      .filter(
        /**
         * 上階だけに絞る。
         * @param entry 階番号と図面
         * @returns 上階か
         */
        ([id]) => id > 1,
      )
      .map(
        /**
         * 図面を取り出す。
         * @param entry 階番号と図面
         * @returns 図面
         */
        ([, floor]) => floor,
      );
  }
  return root;
}

/**
 * 作品の地域を順番に検証して結果を返す。
 * @param event 保存元パッケージ
 * @returns 完了
 */
async function validate(event: MessageEvent<{ blob: Blob; prepare: boolean }>): Promise<void> {
  try {
    const work = await WorkPackage.open(event.data.blob);
    for (const region of work.regions) {
      let name: string | undefined;
      try {
        const tiles: TileFiles | undefined = event.data.prepare ? new Map() : undefined;
        const loaded = await work.loadRegion(region.id, tiles);
        const plans: string[] = [];
        name = loaded.document.name;
        for (const facility of loaded.document.facilities) {
          if (facility.floorplanId) {
            const planTiles: TileFiles | undefined = tiles && new Map();
            const saved = (await loaded.store.floorplan(facility.floorplanId, facility.id, planTiles)) as {
              floorplan: unknown;
            };
            validateWorkFloorFixtures(saved);
            const plan = restorePackageFloorplan(
              loaded.document,
              saved.floorplan,
              loaded.store.palettesFor(facility.floorplanId),
              false,
            );
            if (planTiles) {
              const content = JSON.stringify(compactPlan(plan as unknown as Record<string, unknown>, saved));
              await deliver({ status: 'floorplan', id: region.id, planId: facility.floorplanId, content }, planTiles);
            }
            plans.push(facility.floorplanId);
          }
        }
        const bytes = await work.thumbnailBytes(region.id);
        const image = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
        image.close();
        const routeModes = new Map<string, string>();
        for (const route of loaded.document.routes ?? []) {
          routeModes.set(route.id, route.travelModeId);
        }
        const result = {
          id: region.id,
          name,
          status: 'ready',
          plans,
          routeModes,
          railRoutes: saveRailRoutes(loaded.document.railRoutes ?? []),
        } as const;
        if (tiles) {
          const saved = loaded.store.region as { drawingData: Record<string, unknown> };
          const content = JSON.stringify(
            compactDrawing(loaded.document as unknown as Record<string, unknown>, saved.drawingData, 'region'),
          );
          await deliver({ ...result, content }, tiles);
        } else {
          postMessage(result satisfies RegionValidationResult);
        }
      } catch (error) {
        if (name === undefined) {
          try {
            name = (await work.regionSummary(region.id)).name;
          } catch {
            name = region.id;
          }
        }
        postMessage({
          id: region.id,
          name,
          status: 'error',
          error: error instanceof Error ? error.message : '地域を検証できません。',
        } satisfies RegionValidationResult);
      }
    }
    postMessage({ status: 'complete' } satisfies RegionValidationResult);
  } catch (error) {
    postMessage({
      status: 'error',
      error: error instanceof Error ? error.message : '作品を検証できません。',
    } satisfies RegionValidationResult);
  }
}
self.addEventListener('message', validate, { once: true });
