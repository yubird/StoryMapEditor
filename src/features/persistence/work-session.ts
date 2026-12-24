/**
 * @file 編集中の作品ごとに作業データの読み書き失敗を記録し、後続の操作を停止する。
 * @see [作業領域](../../../docs/specs/L2/io.workspace.md)
 */
import type { PreparedWork } from './prepared-work.ts';
import { draftJSON } from './serialization.ts';
import { allFloors } from '../floorplan/floors.ts';
import type { Floorplan } from '../floorplan/model.ts';
import type { Facility, MapDocument } from '../../models/map.ts';

type WorkArea = Pick<PreparedWork, 'stage' | 'draftRegion' | 'draftFloorplan' | 'discard'>;

/**
 * 全階を外しても地域で必要な間取りIDと家具名を残す。
 * @param facility 編集中の施設
 * @returns 地域に残す施設
 */
export function facilityIndex(facility: Facility): Facility {
  const { floorplan, ...index } = facility;
  if (!floorplan) {
    return facility;
  }
  const names = new Set<string>();
  for (const floor of allFloors(floorplan)) {
    for (const item of floor.objects) {
      if (item.kind === 'furniture') {
        names.add(item.name);
      }
    }
  }
  index.floorplanId ??= floorplan.id;
  index.floorplanFurnitureNames = [...names];
  return index;
}

/** 一時保存が必要な作品の操作可否を管理する。 */
export class WorkSession {
  private readonly area: WorkArea;
  private readonly floorplans = new Set<string>();
  private failure?: Error;
  onStop?: (error: Error) => void;

  /**
   * 作品固有の退避先を受け取る。
   * @param area 作業領域
   * @returns なし
   */
  constructor(area: WorkArea) {
    this.area = area;
  }

  /**
   * 退避の整合性を保証できるか調べる。
   * @param なし
   * @returns 操作を停止したか
   */
  get stopped(): boolean {
    return !!this.failure;
  }

  /**
   * 最初の異常だけを通知し、並行していた処理も停止後には確定させない。
   * @param operation 作業データの読み書き
   * @returns 成功した結果
   */
  private async run<T>(operation: () => Promise<T>): Promise<T> {
    if (this.failure) {
      throw this.failure;
    }
    try {
      const result = await operation();
      if (this.failure) {
        throw this.failure;
      }
      return result;
    } catch (cause) {
      if (!this.failure) {
        const reason = cause instanceof Error ? cause.message : String(cause);
        this.failure = new Error(
          '作業データを読み書きできません。この作品の編集・移動・保存を停止しました。' + reason,
          { cause },
        );
        this.onStop?.(this.failure);
      }
      throw this.failure;
    }
  }

  /**
   * 確定した変更を退避する。
   * @param key 退避キー
   * @param content 編集内容
   * @returns 完了
   */
  stage(key: string, content: string): Promise<void> {
    return this.run(this.area.stage.bind(this.area, key, content));
  }

  /**
   * 全階と地域索引の書き込みがともに成功してから退避先を公開する。
   * @param id 地域ID
   * @param doc 地域と展開中の施設
   * @returns 退避完了
   */
  async stageRegion(id: string, doc: MapDocument): Promise<void> {
    const facilities = doc.facilities.map(facilityIndex);
    const written: string[] = [];
    await this.run(
      /**
       * 途中で失敗した作品の後続利用を止める。
       * @param なし
       * @returns 書込完了
       */
      async () => {
        for (const [i, facility] of doc.facilities.entries()) {
          if (!facility.floorplan) {
            continue;
          }
          const planId = facilities[i].floorplanId!;
          await this.area.stage(`floorplan-${planId}`, draftJSON(facility.floorplan));
          written.push(planId);
        }
        await this.area.stage(`region-${id}`, draftJSON({ ...doc, facilities }));
      },
    );
    for (const planId of written) {
      this.floorplans.add(planId);
    }
  }

  /**
   * 検証済みの保存元より優先する退避があるか調べる。
   * @param id 間取りID
   * @returns 登録の有無
   */
  hasFloorplan(id: string): boolean {
    return this.floorplans.has(id);
  }

  /**
   * 登録済みの間取りだけを読み戻す。
   * @param id 間取りID
   * @returns 全階
   */
  draftFloorplan(id: string): Promise<Floorplan> {
    return this.run(this.area.draftFloorplan.bind(this.area, id));
  }

  /**
   * 作品に反映した間取りは新しい保存元に切り替える。
   * @param ids 保存済みの間取りID
   * @returns なし
   */
  discardFloorplans(ids: Iterable<string>): void {
    for (const id of ids) {
      if (this.floorplans.delete(id)) {
        this.area.discard(`floorplan-${id}`);
      }
    }
  }

  /**
   * 未保存の地域を読み戻す。
   * @param id 退避ID
   * @returns 地域の編集内容
   */
  draftRegion(id: string): Promise<MapDocument> {
    return this.run(this.area.draftRegion.bind(this.area, id));
  }
}
