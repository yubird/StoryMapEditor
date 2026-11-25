import type { MapDocument } from '../../models/map.ts';
import type { Floorplan } from '../floorplan/model.ts';
import type { WorkPackage } from './work-package.ts';
import { modelFloors, restoreDrawingTiles } from './work-tiles.ts';

export type PreparedTileFiles = [string, Uint8Array<ArrayBuffer>][];

export type PreparedRegion = { document: MapDocument; readFloorplan: (id: string) => Promise<Floorplan> };
export type OpenWorkRegion = (id: string, source: () => Promise<WorkPackage>, name: string, verified: readonly string[], prepared?: PreparedRegion) => Promise<void>;
type Workspace = NonNullable<NonNullable<Window['desktop']>['workspace']>;

/** 検証済みの編集モデルを、作品を開いた時点のセッションに保持する。 */
export class PreparedWork {
  private session?: Promise<string>;
  private readonly revisions = new Map<string, number>();
  private readonly discarding = new Map<string, Promise<void>>();

  /** 一時領域を使い始める。@param workspace デスクトップの作業領域 @returns なし */
  constructor(private readonly workspace: Workspace) {}

  /** 検証済みモデルを確定する。@param key 地域・間取りの論理キー @param content Workerで直列化した編集項目 @param files 検証済みのタイルと目録 @returns 完了 */
  async write(key: string, content: string, files?: PreparedTileFiles): Promise<void> {
    this.session ??= this.workspace.create();
    if (files) await this.workspace.writePrepared(await this.session, key, content, files);
    else await this.workspace.write(await this.session, key, 0, content);
  }

  /** 編集途中のモデルを前の世代から更新する。@param key 論理キー @param content 編集モデル @returns 完了 */
  async stage(key: string, content: string): Promise<void> {
    await this.discarding.get(key);
    const session = this.session ??= this.workspace.create();
    try {
      const id = await session;
      const generation = await this.workspace.write(id, key, this.revisions.get(key) ?? 0, content);
      this.revisions.set(key, generation);
    } catch (error) {
      if (this.session === session && await session.catch(/** 作成失敗を判定する。@param なし @returns 作成失敗 */ () => null) === null) this.session = undefined;
      throw error;
    }
  }

  /** 参照先のない退避ファイルを削除する。@param key 論理キー @returns 完了 */
  discard(key: string): void {
    if (!this.session || !this.revisions.has(key) || this.discarding.has(key)) return;
    const removing = this.session.then(/** 作業ファイルを削除する。@param id セッションID @returns 完了 */ id => this.workspace.discard(id, key))
      .then(/** 削除済みキーの世代を忘れる。@param なし @returns なし */ () => { this.revisions.delete(key); })
      .catch(/** 失敗時は既存世代で再利用できるようにする。@param error 削除エラー @returns なし */ error => console.error('不要な作業ファイルの整理に失敗しました。', error))
      .finally(/** 削除完了を記録する。@param なし @returns なし */ () => { this.discarding.delete(key); });
    this.discarding.set(key, removing);
  }

  /** 編集途中の地域を読み戻す。@param id 地域ID @returns 編集モデル */
  draftRegion(id: string): Promise<MapDocument> { return this.read<MapDocument>(`region-${id}`, true); }

  /** 確定済み地域と間取りの読込口を返す。@param id 地域ID @param tiled 目録からタイルを配置するか @returns 編集用地域 */
  async region(id: string, tiled = false): Promise<PreparedRegion> {
    const document = tiled ? await this.readTiled(`region-${id}`, id) as unknown as MapDocument : await this.read<MapDocument>(`region-${id}`);
    return { document, readFloorplan: this.floorplan.bind(this, id, tiled) };
  }

  /** 間取りを読み込む。@param regionId 地域ID @param tiled タイル形式か @param id 間取りID @returns 編集用間取り */
  private async floorplan(regionId: string, tiled: boolean, id: string): Promise<Floorplan> {
    const key = `floorplan-${id}`;
    return tiled ? await this.readTiled(key, regionId, id) as unknown as Floorplan : this.read<Floorplan>(key);
  }

  /** 同じ検証済み目録の座標でタイルを展開し、編集項目に合成する。@param key 作業領域の論理キー @param regionId 地域ID @param planId 間取りID @returns 編集モデル */
  private async readTiled(key: string, regionId: string, planId?: string): Promise<Record<string, unknown>> {
    if (!this.session) throw new Error('検証済みの作業データを読み込めません。');
    const prepared = await this.workspace.readPrepared(await this.session, key), files = new Map(prepared.files);
    const model = JSON.parse(prepared.content) as Record<string, unknown>;
    const base = `regions/${regionId}`;
    if (planId === undefined) await restoreDrawingTiles(read, base, model, model, 'region', true);
    else for (const [floorId, floor] of modelFloors(model)) await restoreDrawingTiles(read, `${base}/floorplans/${planId}/${floorId}`, floor, floor, 'floor', true);
    return model;
    /** 検証後に確定した同じバイト列を返す。@param path ファイル名 @returns ファイル内容 */
    async function read(path: string): Promise<Uint8Array<ArrayBuffer>> {
      const bytes = files.get(path);
      if (!bytes) throw new Error('検証済みのタイルを作業領域から読み込めません。');
      return bytes;
    }
  }

  /** 確定済みモデルを読む。@param key 論理キー @param draft 編集中の世代を許すか @returns 編集モデル */
  private async read<Model>(key: string, draft = false): Promise<Model> {
    const data = this.session && await this.workspace.read(await this.session, key);
    if (!data || !draft && data.generation !== 1) throw new Error('検証済みの作業データを読み込めません。');
    return JSON.parse(data.content) as Model;
  }

  /** 作品の作業領域を破棄する。@param なし @returns 完了 */
  async dispose(): Promise<void> { if (this.session) { await Promise.all(this.discarding.values()); await this.workspace.release(await this.session); } }
}
