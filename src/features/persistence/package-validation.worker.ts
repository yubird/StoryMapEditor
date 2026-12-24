import type { PackageSource } from './package-store.ts';
import { WorkPackage } from './work-package.ts';
import { packageMapDocument, loadPackageFloorplan } from './package-file.ts';

/** Workerへ渡す保存元と検証対象。 */
export interface ValidationRequest extends PackageSource {
  facilities: { id: string; floorplanId: string }[];
}
/** 一施設の検証結果。モデル本体は返さない。 */
export interface ValidationResult {
  id: string;
  error?: string;
}

/**
 * マップとは別のスレッドで各間取りを順番に検証し、結果だけを通知する。
 * @param event 圧縮保存元と対象
 * @returns 検証完了
 */
async function validate(event: MessageEvent<ValidationRequest>): Promise<void> {
  const { blob, regionId, facilities } = event.data;
  try {
    if (regionId === undefined) {
      throw new Error('検証対象の地域IDがありません。');
    }
    const store = await (await WorkPackage.open(blob)).regionStore(regionId);
    const doc = packageMapDocument(store);
    for (const item of facilities) {
      try {
        const facility = doc.facilities.find(
          /**
           * 保存元の施設を探す。
           * @param value 施設
           * @returns 一致するか
           */
          value => value.id === item.id,
        );
        if (!facility || facility.floorplanId !== item.floorplanId) {
          throw new Error('間取りの所属施設が一致しません。');
        }
        await loadPackageFloorplan(doc, facility, store);
        postMessage({ id: item.floorplanId } satisfies ValidationResult);
      } catch (error) {
        postMessage({
          id: item.floorplanId,
          error: error instanceof Error ? error.message : '間取りを検証できませんでした。',
        } satisfies ValidationResult);
      }
    }
  } catch (error) {
    for (const item of facilities) {
      postMessage({
        id: item.floorplanId,
        error: error instanceof Error ? error.message : '検証を開始できませんでした。',
      } satisfies ValidationResult);
    }
  }
}
self.onmessage = validate;
