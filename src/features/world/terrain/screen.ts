/**
 * @file 新規作成中だけ地形の入力値と表示中の候補を保持し、手動での再生成を制御する。
 * @see [ワールド地形生成](../../../../docs/specs/L5/editor.world-terrain.md)
 */
import { themedButton } from '../../../components/themed-button.ts';
import { mountDropdown } from '../../../components/themed-dropdown.ts';
import type { WorldDocument } from '../model.ts';
import { COVERS, DEFAULT_HUMIDITY, LANDFORMS, type TerrainSettings } from './presets.ts';
import { TerrainPlan, type PlannedRegion } from './plan.ts';
import { TerrainPlanning } from './plan-editor.ts';
import { TerrainPreview } from './preview.ts';
import type { TerrainOutput, TerrainRequest, TerrainResult } from './terrain.worker.ts';

export type PrepareTerrain<T> = (
  world: WorldDocument,
  cells: Uint8Array,
  regions: readonly PlannedRegion[],
  signal: AbortSignal,
) => Promise<T>;
type TerrainExit<T> = { world: WorldDocument } | { world: WorldDocument; prepared: T };

export interface TerrainDraft {
  plan?: TerrainPlan;
  input?: TerrainSettings;
  candidate?: TerrainRequest & TerrainOutput;
}

/**
 * 直前とは異なる内部シードを引く。
 * @param previous 直前の値
 * @returns 新しい値
 */
function drawSeed(previous?: number): number {
  const seed = crypto.getRandomValues(new Uint32Array(1))[0];
  return previous === seed ? (seed + 1) >>> 0 : seed;
}

/**
 * 生成画面の初期設定を作る。
 * @param なし
 * @returns 設定値
 */
function defaults(): TerrainSettings {
  return {
    cover: 'grass',
    landform: 'single',
    humidity: DEFAULT_HUMIDITY,
    mountains: 30,
    seed: drawSeed(),
    mountainSeed: drawSeed(),
  };
}

/**
 * 作品名以外で再生成が必要な設定を比較する。
 * @param a 前の設定
 * @param b 新しい設定
 * @returns 縮尺・寸法・広域許可が同じか
 */
function sameSize(a: WorldDocument, b: WorldDocument): boolean {
  return (
    a.cols === b.cols &&
    a.rows === b.rows &&
    a.cellKilometers === b.cellKilometers &&
    a.wideWorldApproved === b.wideWorldApproved
  );
}

/**
 * 地形と素材の選択欄を作る。
 * @param definitions 項目
 * @param value 初期値
 * @param name 欄の名前
 * @returns 選択欄
 */
function preset(definitions: Record<string, { title: string }>, value: string, name: string): HTMLSelectElement {
  const select = document.createElement('select');
  select.setAttribute('aria-label', name);
  for (const [key, item] of Object.entries(definitions)) {
    select.add(new Option(item.title, key, false, value === key));
  }
  return select;
}

/**
 * 生成専用画面を開く。
 * @param initial 新規作成時の入力
 * @param draft 戻る操作で引き継ぐ候補と入力
 * @param resize 縮尺・寸法の入力
 * @param prepare 表示中の候補から作品を準備する処理
 * @returns 新規作成画面に戻す設定または組み立てた作品
 */
export function showTerrain<T>(
  initial: WorldDocument,
  draft: TerrainDraft,
  resize: (world: WorldDocument) => Promise<WorldDocument | null>,
  prepare: PrepareTerrain<T>,
): Promise<TerrainExit<T>> {
  const dialog = document.createElement('dialog');
  dialog.className = 'terrain-screen';
  dialog.setAttribute('aria-labelledby', 'terrain-title');
  dialog.innerHTML = `
    <div class="terrain-layout">
      <header class="world-header ui-divider">
        <h2 id="terrain-title">地形を生成</h2><span class="terrain-name"></span>
      </header>
      <div class="world-toolbar ui-divider">
        <div class="terrain-dimensions">
          <span class="terrain-size"></span>
        </div>
        <div class="terrain-zoom">
          <wa-button appearance="filled-outlined" data-zoom-label="縮小">−</wa-button>
          <wa-number-input class="zoom-value" inputmode="decimal" step="0.1" without-steppers><span slot="end" aria-hidden="true">%</span></wa-number-input>
          <wa-button appearance="filled-outlined" data-zoom-label="拡大">＋</wa-button>
          <wa-button appearance="filled-outlined" class="terrain-fit">全体表示</wa-button>
        </div>
      </div>
      <div class="terrain-map">
        <div class="terrain-stage ui-canvas-background" tabindex="0"><div class="terrain-sheet">
          <div class="terrain-surface"><div class="terrain-overlay"></div></div>
        </div></div>
        <div class="toast" role="status" hidden></div>
        <details class="terrain-legend ui-surface" open hidden><summary>凡例</summary><ul></ul></details>
      </div>
      <aside>
        <h3 class="section-heading"><span>生成設定<span class="terrain-pending" hidden>未反映</span></span></h3>
        <div class="terrain-presets"></div>
        <label>山岳度<output></output><input type="range" min="0" max="100" step="1" aria-label="山岳度"></label>
        <label>湿潤度<output></output><input type="range" min="0" max="100" step="1" aria-label="湿潤度"></label>
        <div class="terrain-actions"></div>
        <p class="world-error" role="alert"></p>
        <h3 class="section-heading"><span>地域と仮ルート</span></h3>
        <div class="terrain-tools"></div>
        <div class="terrain-list"></div>
      </aside>
    </div>`;
  const layout = dialog.querySelector<HTMLElement>('.terrain-layout')!;
  const toolbar = layout.querySelector<HTMLElement>('.world-toolbar')!;
  const header = layout.querySelector('header')!;
  const plan = (draft.plan ??= new TerrainPlan());
  const planning = new TerrainPlanning(layout, plan);
  const preview = new TerrainPreview(layout);
  const name = layout.querySelector<HTMLElement>('.terrain-name')!;
  name.textContent = name.title = initial.name;
  const input = (draft.input ??= defaults());
  const cover = preset(COVERS, input.cover, '素材');
  const landform = preset(LANDFORMS, input.landform, '地形');
  layout.querySelector('.terrain-presets')!.append(cover, landform);
  mountDropdown(cover, '素材');
  mountDropdown(landform, '地形');
  const [mountains, humidity] = layout.querySelectorAll<HTMLInputElement>('input[type=range]');
  mountains.value = String(input.mountains);
  humidity.value = String(input.humidity);
  const error = layout.querySelector<HTMLElement>('.world-error')!;
  const pending = layout.querySelector<HTMLElement>('.terrain-pending')!;
  let world = initial;
  let confirming = false;
  let worker: Worker | undefined;
  let cancelJob: (() => void) | undefined;
  const busy = document.createElement('dialog');
  busy.className = 'terrain-busy';
  busy.innerHTML =
    '<div class="loading-content"><div class="loading-spinner"></div><strong></strong></div><div class="dialog-actions"></div>';
  const stop = themedButton(
    'キャンセル',
    /**
     * 進行中の計算を中止する。
     * @param なし
     * @returns なし
     */
    () => cancelJob?.(),
  );
  busy.querySelector('.dialog-actions')!.append(stop);
  busy.addEventListener(
    'cancel',
    /**
     * モーダルを閉じて計算を中止する。
     * @param event 取消
     * @returns なし
     */
    event => {
      event.preventDefault();
      cancelJob?.();
    },
  );

  /**
   * 表示中の候補と入力中の設定を比較する。内部シードの変更は含めない。
   * @param shown 表示中の設定
   * @returns 設定欄に未反映の変更があるか
   */
  function hasChanges(shown: TerrainSettings): boolean {
    return (
      input.cover !== shown.cover ||
      input.landform !== shown.landform ||
      input.mountains !== shown.mountains ||
      input.humidity !== shown.humidity
    );
  }

  /**
   * 変更を入力欄だけに保持し、表示中の候補とは分ける。
   * @param なし
   * @returns なし
   */
  function update(): void {
    input.cover = cover.value as TerrainSettings['cover'];
    input.landform = landform.value as TerrainSettings['landform'];
    input.mountains = Number(mountains.value);
    input.humidity = Number(humidity.value);
    const water = input.cover === 'water';
    for (const field of [mountains, humidity]) {
      field.disabled = water;
      field.parentElement!.querySelector('output')!.value = field.value;
    }
    const shown = draft.candidate?.settings;
    anotherRange.disabled = water || !shown || shown.cover === 'water';
    pending.hidden = !shown || !hasChanges(shown);
    const { cols, rows, cellKilometers: km } = world;
    toolbar.querySelector('.terrain-size')!.textContent = `1セル ${km}km / ${cols * km}km × ${rows * km}km`;
    toolbar.inert = !shown;
    create.disabled = !shown;
  }

  /**
   * 地形の計算と作品の組み立てで同じ待機表示と取消操作を使う。
   * @param label 待機表示
   * @returns この処理の取消状態と終了処理
   */
  function beginJob(label: string) {
    const controller = new AbortController();
    busy.setAttribute('aria-label', label);
    busy.querySelector('strong')!.textContent = label + '…';
    const focus = draft.candidate && document.activeElement instanceof HTMLElement ? document.activeElement : first;
    error.textContent = '';
    layout.inert = true;
    dialog.focus();
    const timer = window.setTimeout(
      /**
       * 長い計算だけ待機表示を出す。
       * @param なし
       * @returns なし
       */
      () => {
        busy.showModal();
        stop.focus();
      },
      150,
    );
    /**
     * 実行中の計算だけを終了し、次の操作を可能にする。
     * @param terminate Workerも破棄するか
     * @returns なし
     */
    function finish(terminate: boolean): void {
      if (cancelJob !== cancel) {
        return;
      }
      cancelJob = undefined;
      controller.abort();
      window.clearTimeout(timer);
      if (worker) {
        worker.onmessage = worker.onerror = worker.onmessageerror = null;
        if (terminate) {
          worker.terminate();
          worker = undefined;
        }
      }
      if (busy.open) {
        busy.close();
      }
      layout.inert = false;
      if (layout.contains(focus)) {
        focus.focus();
      }
      if (!layout.contains(document.activeElement)) {
        first.focus();
      }
    }
    /**
     * 計算を取り消す。
     * @param なし
     * @returns なし
     */
    function cancel(): void {
      finish(true);
    }
    cancelJob = cancel;
    return { signal: controller.signal, finish };
  }

  /**
   * 取消、失敗時には画面も設定も変更せず、同じWorkerからの遅延通知も無視する。
   * @param next 生成する条件
   * @returns 生成開始または確認の取消
   */
  async function generate(next: TerrainRequest): Promise<void> {
    if (confirming || cancelJob || !dialog.open) {
      return;
    }
    if (plan.regions.length) {
      confirming = true;
      try {
        if (!(await planning.confirmReset()) || !dialog.open) {
          return;
        }
      } finally {
        confirming = false;
      }
    }
    const { signal, finish } = beginJob('地形を生成中');
    /**
     * 異常終了したWorkerは使い回さない。
     * @param なし
     * @returns なし
     */
    function fail(): void {
      if (signal.aborted) {
        return;
      }
      error.textContent = '地形を生成できませんでした。';
      finish(true);
    }
    try {
      worker ??= new Worker(new URL('./terrain.worker.ts', import.meta.url), { type: 'module' });
      worker.onerror = fail;
      worker.onmessageerror = fail;
      worker.onmessage =
        /**
         * 生成できた候補と内部シードを採用する。
         * @param event Workerの結果
         * @returns なし
         */
        (event: MessageEvent<TerrainResult>) => {
          if (signal.aborted) {
            return;
          }
          const result = event.data;
          if ('error' in result) {
            error.textContent = result.error;
            finish(false);
            return;
          }
          try {
            preview.show(result);
            draft.candidate = { ...next, ...result };
            world = next.world;
            planning.show(world, true);
            input.seed = next.settings.seed;
            input.mountainSeed = next.settings.mountainSeed;
            update();
            finish(false);
          } catch {
            fail();
          }
        };
      worker.postMessage(next);
    } catch {
      fail();
    }
  }

  /**
   * 縮尺だけの変更でも地形全体を再抽選する。未反映の入力は次の「生成」まで残す。
   * @param size 変更案
   * @returns なし
   */
  function changeSize(size: WorldDocument): void {
    const shown = draft.candidate?.settings;
    const settings = shown ? { ...shown, seed: drawSeed(shown.seed) } : { ...input };
    generate({ world: size, settings });
  }

  const anotherRange = themedButton(
    '別の山並み',
    /**
     * 表示中の山岳位置だけを再抽選する。
     * @param なし
     * @returns なし
     */
    () => {
      const shown = draft.candidate?.settings;
      if (shown && !anotherRange.disabled) {
        generate({ world, settings: { ...shown, mountainSeed: drawSeed(shown.mountainSeed) } });
      }
    },
  );
  const apply = themedButton(
    '生成',
    /**
     * 同じ地形で素材や調整値だけを変える場合に限り、輪郭と起伏を維持する。
     * @param なし
     * @returns なし
     */
    () => {
      const shown = draft.candidate?.settings;
      const keep = shown && input.landform === shown.landform && hasChanges(shown);
      generate({ world, settings: { ...input, seed: keep ? shown.seed : drawSeed(input.seed) } });
    },
    true,
  );
  const sizeButton = themedButton(
    '変更',
    /**
     * 現在の設定から縮尺と寸法の見直しを始める。
     * @param なし
     * @returns なし
     */
    async () => {
      if (cancelJob) {
        return;
      }
      const proposal = await resize(world);
      if (proposal) {
        changeSize(proposal);
      }
    },
  );
  toolbar.querySelector('.terrain-size')!.after(sizeButton);
  layout.querySelector('.terrain-actions')!.append(anotherRange, apply);
  const first = layout.querySelector<ReturnType<typeof themedButton>>('.terrain-presets .dropdown-trigger')!;
  for (const field of [cover, landform, mountains, humidity]) {
    field.addEventListener('input', update);
  }

  const create = themedButton('作品を作成', undefined, true);
  header.append(create);
  return new Promise(
    /**
     * 戻る操作または作品の確定を待つ。
     * @param resolve 遷移先への通知
     * @returns なし
     */
    resolve => {
      /**
       * 生成画面に属する資源を解放する。
       * @param result 確定した作品または戻り先の設定
       * @returns なし
       */
      function close(result: TerrainExit<T>): void {
        if (cancelJob || !dialog.open) {
          return;
        }
        worker?.terminate();
        planning.dispose();
        preview.dispose();
        busy.remove();
        dialog.close();
        dialog.remove();
        resolve(result);
      }
      /**
       * 新規作成の設定に戻る。
       * @param なし
       * @returns なし
       */
      function back(): void {
        close({ world });
      }
      /**
       * 表示中の地形と配置だけを確定し、失敗時は候補と計測を残す。
       * @param なし
       * @returns なし
       */
      async function commit(): Promise<void> {
        if (!draft.candidate || confirming || cancelJob || !dialog.open) {
          return;
        }
        const { signal, finish } = beginJob('作品を作成中');
        try {
          const prepared = await prepare(world, draft.candidate.cells, structuredClone(plan.regions), signal);
          if (!signal.aborted) {
            finish(true);
            close({ world, prepared });
          }
        } catch {
          if (!signal.aborted) {
            error.textContent = '作品を作成できませんでした。';
            finish(false);
          }
        }
      }
      create.addEventListener('click', commit);
      header.prepend(themedButton('戻る', back));
      dialog.addEventListener(
        'cancel',
        /**
         * 計算中はその取消だけを扱う。
         * @param event 取消
         * @returns なし
         */
        event => {
          event.preventDefault();
          if (cancelJob) {
            cancelJob();
          } else if (!planning.escape()) {
            back();
          }
        },
      );
      document.body.append(dialog, busy);
      dialog.showModal();
      if (draft.candidate) {
        world = { ...draft.candidate.world, name: initial.name };
        preview.show(draft.candidate);
        planning.show(world, false);
      }
      update();
      void first.updateComplete.then(
        /**
         * 最初の生成が同期的に失敗しても復帰できるよう、入力欄の描画を待つ。
         * @param なし
         * @returns なし
         */
        () => {
          if (!dialog.open) {
            return;
          }
          first.focus();
          if (!draft.candidate || !sameSize(world, initial)) {
            changeSize(initial);
          }
        },
      );
    },
  );
}
