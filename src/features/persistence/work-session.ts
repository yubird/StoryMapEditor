/**
 * @file 編集中の作品ごとに作業データの読み書き失敗を記録し、後続の操作を停止する。
 * @see [作業領域](../../../docs/specs/L2/io.workspace.md)
 */
import type { PreparedWork } from './prepared-work.ts';
import type { MapDocument } from '../../models/map.ts';

/** 一時保存が必要な作品の操作可否を管理する。 */
export class WorkSession {
  private readonly area: Pick<PreparedWork, 'stage' | 'draftRegion'>;
  private failure?: Error;
  onStop?: (error: Error) => void;

  /** 作品固有の退避先を受け取る。@param area 作業領域 @returns なし */
  constructor(area: Pick<PreparedWork, 'stage' | 'draftRegion'>) { this.area = area; }

  /** 退避の整合性を保証できるか調べる。@param なし @returns 操作を停止したか */
  get stopped(): boolean { return !!this.failure; }

  /** 最初の異常だけを通知し、並行していた処理も停止後には確定させない。
   * @param operation 作業データの読み書き @returns 成功した結果 */
  private async run<T>(operation: () => Promise<T>): Promise<T> {
    if (this.failure) throw this.failure;
    try {
      const result = await operation();
      if (this.failure) throw this.failure;
      return result;
    } catch (cause) {
      if (!this.failure) {
        const reason = cause instanceof Error ? cause.message : String(cause);
        this.failure = new Error('作業データを読み書きできません。この作品の編集・移動・保存を停止しました。' + reason, { cause });
        this.onStop?.(this.failure);
      }
      throw this.failure;
    }
  }

  /** 確定した変更を退避する。@param key 退避キー @param content 編集内容 @returns 完了 */
  stage(key: string, content: string): Promise<void> { return this.run(this.area.stage.bind(this.area, key, content)); }

  /** 未保存の地域を読み戻す。@param id 退避ID @returns 地域の編集内容 */
  draftRegion(id: string): Promise<MapDocument> { return this.run(this.area.draftRegion.bind(this.area, id)); }
}
