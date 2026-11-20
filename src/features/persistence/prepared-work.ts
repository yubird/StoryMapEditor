import type { MapDocument } from '../../models/map.ts';
import type { Floorplan } from '../floorplan/model.ts';
import type { WorkPackage } from './work-package.ts';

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

  /** 検証済みモデルを確定する。@param key 地域・間取りの論理キー @param content Workerで直列化した編集モデル @returns 完了 */
  async write(key: string, content: string): Promise<void> {
    this.session ??= this.workspace.create();
    await this.workspace.write(await this.session, key, 0, content);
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

  /** 確定済み地域と間取りの読込口を返す。@param id 地域ID @returns 編集用地域 */
  async region(id: string): Promise<PreparedRegion> {
    return { document: await this.read<MapDocument>(`region-${id}`), readFloorplan: this.floorplan.bind(this) };
  }

  /** 間取りを読み込む。@param id 間取りID @returns 編集用間取り */
  private floorplan(id: string): Promise<Floorplan> { return this.read<Floorplan>(`floorplan-${id}`); }

  /** 確定済みモデルを読む。@param key 論理キー @param draft 編集中の世代を許すか @returns 編集モデル */
  private async read<Model>(key: string, draft = false): Promise<Model> {
    const data = this.session && await this.workspace.read(await this.session, key);
    if (!data || !draft && data.generation !== 1) throw new Error('検証済みの作業データを読み込めません。');
    return JSON.parse(data.content) as Model;
  }

  /** 作品の作業領域を破棄する。@param なし @returns 完了 */
  async dispose(): Promise<void> { if (this.session) { await Promise.all(this.discarding.values()); await this.workspace.release(await this.session); } }
}
