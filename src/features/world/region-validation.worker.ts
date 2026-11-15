/// <reference lib="webworker" />
import { WorkPackage } from '../persistence/work-package.ts';
import { loadPackageFloorplan } from '../persistence/package-file.ts';
import { validateWorkFloorFixtures } from '../persistence/work-fixtures-v7.ts';

/** 作品の地域を順番に検証して結果を返す。@param event 保存元パッケージ @returns 完了 */
async function validate(event: MessageEvent<Blob>): Promise<void> {
  try {
    const work = await WorkPackage.open(event.data);
    for (const region of work.regions) {
      let name = region.id;
      try {
        name = (await work.regionSummary(region.id)).name;
        const loaded = await work.loadRegion(region.id), plans: string[] = [];
        for (const facility of loaded.document.facilities) if (facility.floorplanId) { validateWorkFloorFixtures(await loaded.store.floorplan(facility.floorplanId, facility.id)); await loadPackageFloorplan(loaded.document, facility, loaded.store, false, 40); plans.push(facility.floorplanId); }
        const bytes = await work.thumbnailBytes(region.id), image = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
        image.close();
        postMessage({ id: region.id, name, status: 'ready', plans });
      } catch (error) { postMessage({ id: region.id, name, status: 'error', error: error instanceof Error ? error.message : '地域を検証できません。' }); }
    }
    postMessage({ status: 'complete' });
  } catch (error) { postMessage({ status: 'error', error: error instanceof Error ? error.message : '作品を検証できません。' }); }
}
self.addEventListener('message', validate);
