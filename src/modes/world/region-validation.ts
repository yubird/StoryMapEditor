import { PreparedWork, type PreparedRegion } from '../../features/persistence/prepared-work.ts';
import type { WorkPackage } from '../../features/persistence/work-package.ts';
import type { RegionValidationResult } from '../../features/world/region-validation.worker.ts';
import type { WorldRegion } from '../../features/world/regions.ts';

export type WorldRegionStatus = { status: 'checking' | 'ready' | 'error'; routeModes?: Map<string, string>; name?: string; error?: string };

/** 作品を開いたときの地域検証と検証済み作業データを管理する。 */
export class WorldRegionValidation {
  readonly states = new Map<string, WorldRegionStatus>();
  readonly verifiedPlans = new Map<string, string[]>();
  private worker: Worker | null = null;
  private preparedWork?: PreparedWork;
  private readonly preparedRegions = new Map<string, WorkPackage>();

  /** 画面への通知先を受け取る。@param changed 地域の検証状態が変わった時の処理 @param notify 画面への案内 @returns なし */
  constructor(private readonly changed: () => void, private readonly notify: (message: string) => void) {}

  /** 保存元の地域をWorkerで順次検証する。@param source 元の作品 @param regions 地域一覧 @param archive 地域ごとの現在の保存元 @returns なし */
  begin(source: WorkPackage | undefined, regions: readonly WorldRegion[], archive: ReadonlyMap<string, WorkPackage>): void {
    if (!source || !regions.length) return;
    for (const region of regions) this.states.set(region.id, { status: 'checking' });
    const bridge = window.desktop?.workspace;
    const prepared = bridge ? new PreparedWork(bridge) : undefined;
    this.preparedWork = prepared;
    const worker = new Worker(new URL('../../features/world/region-validation.worker.ts', import.meta.url), { type: 'module' });
    this.worker = worker;
    const failed = new Set<string>();
    worker.addEventListener('message', /** 検証結果を作業領域に確定してから入場を許可する。@param event 検証結果 @returns 完了 */ async (event: MessageEvent<RegionValidationResult>) => {
      if (this.worker !== worker) return;
      const result = event.data;
      if (result.status === 'floorplan' || result.status === 'ready') {
        try {
          if (archive.get(result.id) !== source || failed.has(result.id)) return;
          if (result.status === 'floorplan') {
            await prepared?.write(`floorplan-${result.planId}`, result.content, result.files);
            return;
          }
          if (prepared && result.content && result.files) await prepared.write(`region-${result.id}`, result.content, result.files);
          if (this.worker !== worker || archive.get(result.id) !== source) return;
          if (prepared && result.content && result.files) this.preparedRegions.set(result.id, source);
          this.verifiedPlans.set(result.id, result.plans);
          this.states.set(result.id, { status: 'ready', routeModes: result.routeModes, name: result.name });
        } catch (error) {
          if (this.worker !== worker || archive.get(result.id) !== source) return;
          failed.add(result.id);
          this.states.set(result.id, { status: 'error', error: '検証済みデータを作業領域へ保存できません。作品を開き直してください。' });
          this.notify(error instanceof Error ? error.message : '作業領域に書き込めません。');
        } finally {
          if (this.worker === worker) { if (prepared) worker.postMessage(null); this.changed(); }
        }
        return;
      }
      if (result.status === 'error') {
        if (result.id && archive.get(result.id) === source) this.states.set(result.id, { status: 'error', error: result.error });
        this.notify(`地域の検証に失敗しました。${result.name ?? ''}\n${result.error}`);
      }
      if (result.status === 'complete' || result.status === 'error' && !result.id) {
        for (const [id, state] of this.states) if (state.status === 'checking') this.states.set(id, { status: 'error', error: result.status === 'error' ? result.error : '地域の検証が完了しませんでした。' });
        worker.terminate(); this.worker = null;
      }
      this.changed();
    });
    worker.addEventListener('error', /** Workerの実行失敗を未検証地域へ反映する。@param event エラー @returns なし */ event => {
      if (this.worker !== worker) return;
      for (const [id, state] of this.states) if (state.status === 'checking') this.states.set(id, { status: 'error', error: event.message || '地域の検証Workerが停止しました。' });
      worker.terminate(); this.worker = null; this.changed();
    });
    worker.postMessage({ blob: source.sourceBlob(), prepare: !!prepared });
  }
  /** 現在の保存元と一致する検証済み地域を取得する。@param id 地域ID @param source 現在の作品 @param archived 地域ごとの保存元 @returns 再利用できる地域の編集データ */
  async preparedRegion(id: string, source: WorkPackage, archived: WorkPackage | undefined): Promise<PreparedRegion | undefined> {
    const original = this.preparedRegions.get(id);
    if (!original || !this.preparedWork || original !== archived) return;
    if (source !== original && JSON.stringify(await source.sharedPalettes()) !== JSON.stringify(await original.sharedPalettes())) return;
    return this.preparedWork.region(id);
  }

  /** 検証Workerの稼働状況を返す。@param なし @returns 検証中か */
  running(): boolean { return this.worker !== null; }

  /** 不要になった地域の検証結果を解放する。@param id 地域ID @returns なし */
  forget(id: string): void {
    this.preparedRegions.delete(id);
    this.verifiedPlans.delete(id);
    this.states.delete(id);
  }

  /** 検証Workerを止め、作業領域を解放する。@param なし @returns なし */
  dispose(): void {
    this.worker?.terminate();
    this.worker = null;
    void this.preparedWork?.dispose().catch(/** 作業領域の整理失敗を記録する。@param error 整理エラー @returns なし */ error => console.error(error));
    this.preparedRegions.clear();
  }
}
