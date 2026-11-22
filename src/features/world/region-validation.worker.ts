/// <reference lib="webworker" />
import { WorkPackage } from '../persistence/work-package.ts';
import { loadPackageFloorplan } from '../persistence/package-file.ts';
import { validateWorkFloorFixtures } from '../persistence/work-fixtures.ts';
import { LEGACY_WINDOW_TOP_LIMIT_CM } from '../fixture-presets/model.ts';

export type RegionValidationResult =
  | { status: 'floorplan'; id: string; planId: string; content: string }
  | { status: 'ready'; id: string; name: string; plans: string[]; content?: string }
  | { status: 'error'; id?: string; name?: string; error: string }
  | { status: 'complete' };

/** 確定側が一単位を受け取るまで次のモデルを展開しない。@param result 地域または間取りの検証結果 @returns 受信側の応答 */
function deliver(result: RegionValidationResult): Promise<void> {
  return new Promise<void>(/** 応答を受ける準備をして結果を届ける。@param resolve 完了通知 @returns なし */ (resolve) => {
    self.addEventListener('message', /** 受信確認で次の単位へ進める。@param なし @returns なし */ () => resolve(), { once: true });
    postMessage(result);
  });
}

/** 作品の地域を順番に検証して結果を返す。@param event 保存元パッケージ @returns 完了 */
async function validate(event: MessageEvent<{ blob: Blob; prepare: boolean }>): Promise<void> {
  try {
    const work = await WorkPackage.open(event.data.blob);
    for (const region of work.regions) {
      let name: string | undefined;
      try {
        const loaded = await work.loadRegion(region.id), plans: string[] = [];
        name = loaded.document.name;
        for (const facility of loaded.document.facilities) if (facility.floorplanId) {
          validateWorkFloorFixtures(await loaded.store.floorplan(facility.floorplanId, facility.id), work.subsetVersion === 0 ? LEGACY_WINDOW_TOP_LIMIT_CM : undefined);
          const plan = await loadPackageFloorplan(loaded.document, facility, loaded.store, false, 40);
          if (event.data.prepare) await deliver({ status: 'floorplan', id: region.id, planId: facility.floorplanId, content: JSON.stringify(plan) });
          plans.push(facility.floorplanId);
        }
        const bytes = await work.thumbnailBytes(region.id), image = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
        image.close();
        const result = { id: region.id, name, status: 'ready', plans } as const;
        if (event.data.prepare) await deliver({ ...result, content: JSON.stringify(loaded.document) });
        else postMessage(result satisfies RegionValidationResult);
      } catch (error) {
        if (name === undefined) {
          try { name = (await work.regionSummary(region.id)).name; }
          catch { name = region.id; }
        }
        postMessage({ id: region.id, name, status: 'error', error: error instanceof Error ? error.message : '地域を検証できません。' } satisfies RegionValidationResult);
      }
    }
    postMessage({ status: 'complete' } satisfies RegionValidationResult);
  } catch (error) { postMessage({ status: 'error', error: error instanceof Error ? error.message : '作品を検証できません。' } satisfies RegionValidationResult); }
}
self.addEventListener('message', validate, { once: true });
