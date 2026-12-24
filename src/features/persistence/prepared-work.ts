/**
 * @file 検証済みの地域・間取りと編集中の退避データを作品ごとに管理する。
 * @see [作業領域](../../../docs/specs/L2/io.workspace.md)
 * @see [地域と間取りの入場制限](../../../docs/specs/L4/ui.region-entry.md)
 */
import { draftDocument } from './serialization.ts';
import type { MapDocument } from '../../models/map.ts';
import type { Floorplan } from '../floorplan/model.ts';
import { modelFloors, restoreDrawingTiles } from './work-tiles.ts';

export type PreparedTileFiles = [string, Uint8Array<ArrayBuffer>][];

export type PreparedRegion = { document: MapDocument; readFloorplan: (id: string) => Promise<Floorplan> };
type Workspace = NonNullable<NonNullable<Window['desktop']>['workspace']>;

/** 検証済みの編集モデルを、作品を開いた時点のセッションに保持する。 */
export class PreparedWork {
  private readonly workspace: Workspace;
  private session?: Promise<string>;
  private readonly revisions = new Map<string, number>();
  private readonly discarding = new Map<string, Promise<void>>();

  /**
   * 一時領域を使い始める。
   * @param workspace デスクトップの作業領域
   * @returns なし
   */
  constructor(workspace: Workspace) {
    this.workspace = workspace;
  }

  /**
   * 検証済みモデルを確定する。
   * @param key 地域・間取りの論理キー
   * @param content Workerで直列化した編集項目
   * @param files 検証済みのタイルと目録
   * @returns 完了
   */
  async write(key: string, content: string, files: PreparedTileFiles): Promise<void> {
    this.session ??= this.workspace.create();
    await this.workspace.writePrepared(await this.session, key, content, files);
  }

  /**
   * 編集途中のモデルを前の世代から更新する。
   * @param key 論理キー
   * @param content 編集モデル
   * @returns 完了
   */
  async stage(key: string, content: string): Promise<void> {
    await this.discarding.get(key);
    const session = (this.session ??= this.workspace.create());
    try {
      const id = await session;
      const generation = await this.workspace.write(id, key, this.revisions.get(key) ?? 0, content);
      this.revisions.set(key, generation);
    } catch (error) {
      if (
        this.session === session &&
        (await session.catch(
          /**
           * 作成失敗を判定する。
           * @param なし
           * @returns 作成失敗
           */
          () => null,
        )) === null
      ) {
        this.session = undefined;
      }
      throw error;
    }
  }

  /**
   * 参照先のない退避ファイルを削除する。
   * @param key 論理キー
   * @returns 完了
   */
  discard(key: string): void {
    if (!this.session || !this.revisions.has(key) || this.discarding.has(key)) {
      return;
    }
    const removing = this.session
      .then(
        /**
         * 作業ファイルを削除する。
         * @param id セッションID
         * @returns 完了
         */
        id => this.workspace.discard(id, key),
      )
      .then(
        /**
         * 削除済みキーの世代を忘れる。
         * @param なし
         * @returns なし
         */
        () => {
          this.revisions.delete(key);
        },
      )
      .catch(
        /**
         * 失敗時は既存世代で再利用できるようにする。
         * @param error 削除エラー
         * @returns なし
         */
        error => console.error('不要な作業ファイルの整理に失敗しました。', error),
      )
      .finally(
        /**
         * 削除完了を記録する。
         * @param なし
         * @returns なし
         */
        () => {
          this.discarding.delete(key);
        },
      );
    this.discarding.set(key, removing);
  }

  /**
   * 編集途中の地域を読み戻す。
   * @param id 地域ID
   * @returns 編集モデル
   */
  async draftRegion(id: string): Promise<MapDocument> {
    const data = this.session && (await this.workspace.read(await this.session, `region-${id}`));
    if (!data) {
      throw new Error('編集途中の地域を読み込めません。');
    }
    return draftDocument(data.content);
  }

  /**
   * 施設を離れた時点の全階を読み戻す。
   * @param id 間取りID
   * @returns 退避した全階
   */
  async draftFloorplan(id: string): Promise<Floorplan> {
    const data = this.session && (await this.workspace.read(await this.session, `floorplan-${id}`));
    if (!data) {
      throw new Error('編集途中の間取りを読み込めません。');
    }
    return draftDocument<Floorplan>(data.content);
  }

  /**
   * 確定済み地域と間取りの読込口を返す。
   * @param id 地域ID
   * @returns 編集用地域
   */
  async region(id: string): Promise<PreparedRegion> {
    const document = (await this.readTiled(`region-${id}`, id)) as unknown as MapDocument;
    return { document, readFloorplan: this.floorplan.bind(this, id) };
  }

  /**
   * 間取りを読み込む。
   * @param regionId 地域ID
   * @param id 間取りID
   * @returns 編集用間取り
   */
  private async floorplan(regionId: string, id: string): Promise<Floorplan> {
    return (await this.readTiled(`floorplan-${id}`, regionId, id)) as unknown as Floorplan;
  }

  /**
   * 同じ検証済み目録の座標でタイルを展開し、編集項目に合成する。
   * @param key 作業領域の論理キー
   * @param regionId 地域ID
   * @param planId 間取りID
   * @returns 編集モデル
   */
  private async readTiled(key: string, regionId: string, planId?: string): Promise<Record<string, unknown>> {
    if (!this.session) {
      throw new Error('検証済みの作業データを読み込めません。');
    }
    const prepared = await this.workspace.readPrepared(await this.session, key);
    const files = new Map(prepared.files);
    const model = JSON.parse(prepared.content) as Record<string, unknown>;
    const base = `regions/${regionId}`;
    if (planId === undefined) {
      await restoreDrawingTiles(read, base, model, model, 'region', true);
    } else {
      for (const [floorId, floor] of modelFloors(model)) {
        await restoreDrawingTiles(read, `${base}/floorplans/${planId}/${floorId}`, floor, floor, 'floor', true);
      }
    }
    return model;
    /**
     * 検証後に確定した同じバイト列を返す。
     * @param path ファイル名
     * @returns ファイル内容
     */
    async function read(path: string): Promise<Uint8Array<ArrayBuffer>> {
      const bytes = files.get(path);
      if (!bytes) {
        throw new Error('検証済みのタイルを作業領域から読み込めません。');
      }
      return bytes;
    }
  }

  /**
   * 作品の作業領域を破棄する。
   * @param なし
   * @returns 完了
   */
  async dispose(): Promise<void> {
    if (this.session) {
      await Promise.all(this.discarding.values());
      await this.workspace.release(await this.session);
    }
  }
}
