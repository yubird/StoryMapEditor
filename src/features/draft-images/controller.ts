import { PanelActions } from '../../components/panel-actions.ts';
import { presetSummary } from '../../components/inspector-details.ts';
import { themedSwitch } from '../../components/themed-switch.ts';
import { WaInput } from '../../components/themed-input.ts';
import { focusRendered } from '../../utils/element.ts';
import { movePresetRow } from '../../utils/list.ts';
import type { MountPanel } from '../../app/extension-panels.ts';
import { InputDialog } from '../../components/dialog.ts';
import { labelButton, pressButton, themedButton } from '../../components/themed-button.ts';
import type { HistoryDirection, WorkEdit, WorkHistory } from '../history/work-history.ts';
import type { WorldState } from '../world/editing.ts';
import {
  fitDraft,
  sameTarget,
  validDraftName,
  type DraftImages,
  type DraftPlacement,
  type DraftTarget,
} from './model.ts';
import { adjustDraft, type DraftAdjustment, type DraftView } from './adjust.ts';
import type { DraftLayer } from './render.ts';
import './draft.css';

type DraftImage = DraftImages['images'][number];

/** 表示中の原画像を1枚だけ保持し、登録と図面ごとの編集を分離する。 */
export class DraftController {
  private static dialog?: InputDialog;
  private cached?: { id: string; image: ImageBitmap };
  private loading?: string;
  private unavailable = new Set<string>();
  private syncView?: () => void;
  private adjustment?: DraftAdjustment;
  /**
   * 図面が下書き調整中か確認する。
   * @param なし
   * @returns 調整中か
   */
  get adjusting(): boolean {
    return !!this.preview;
  }
  private preview?: DraftPlacement;
  private selected?: string;
  private redraw?: () => void;
  private refresh?: () => void;
  private revision = 0;
  private registryRevision = 0;
  private available = new Map<string, string | undefined>();

  /**
   * 作品に紐付ける。
   * @param state 現在のモデル
   * @param history 作品履歴
   * @returns 管理状態
   */
  constructor(
    private state: () => WorldState,
    private history: WorkHistory,
  ) {}

  /**
   * 設定画面での登録照合に使う。
   * @param なし
   * @returns 作品の登録ID
   */
  ids(): Set<string> {
    return new Set(
      this.state().draftImages?.images.map(
        /**
         * IDを取り出す。
         * @param item 登録
         * @returns ID
         */
        item => item.id,
      ),
    );
  }

  /**
   * 図面ごとの配置を取り出す。
   * @param target 図面
   * @returns 設定
   */
  private current(target: DraftTarget): DraftPlacement | undefined {
    return this.state().draftImages?.placements.find(
      /**
       * 同じ図面だけを探す。
       * @param p 配置
       * @returns 一致か
       */
      p => sameTarget(p, target),
    );
  }

  /**
   * 配置を反映する。
   * @param target 図面
   * @param placement 新設定
   * @param record 履歴に積むか
   * @returns なし
   */
  private place(target: DraftTarget, placement?: DraftPlacement, record = true): void {
    const data = this.state().draftImages;
    if (!data) {
      return;
    }
    const previous = this.current(target);
    if (record) {
      this.history.record({ kind: 'draft', diagram: target }, previous, placement);
    }
    if (previous) {
      data.placements.splice(data.placements.indexOf(previous), 1);
    }
    if (placement && this.ids().has(placement.imageId)) {
      data.placements.push({ ...placement });
    }
  }

  /**
   * 現在の表示先を変えずに対象図面の配置を戻す。
   * @param edit 操作
   * @param direction 方向
   * @returns なし
   */
  replay(edit: WorkEdit, direction: HistoryDirection): void {
    if (edit.position.kind === 'draft' && 'before' in edit.delta) {
      this.place(
        edit.position.diagram,
        edit.delta[direction === 'undo' ? 'before' : 'after'] as DraftPlacement | undefined,
        false,
      );
      this.refresh?.();
    }
  }

  /**
   * 表示中の原画像と読み込みを破棄する。
   * @param なし
   * @returns なし
   */
  release(): void {
    this.revision++;
    this.cached?.image.close();
    this.cached = undefined;
    this.loading = undefined;
  }

  /**
   * Mac側の削除だけを反映する。
   * @param ids 削除したID
   * @returns なし
   */
  removed(ids: string[]): void {
    this.registryRevision++;
    for (const id of ids) {
      this.available.delete(id);
      this.unavailable.add(id);
      if (this.cached?.id === id || this.loading === id) {
        this.release();
      }
    }
    this.refresh?.();
    this.redraw?.();
  }

  /**
   * 作品と設定画面に同じ検査結果を反映する。
   * @param all 設定画面用に全登録を取得するか
   * @returns 確認した登録一覧
   */
  async checkReferences(all = false) {
    const request = window.desktop?.draftImages;
    const ids = this.ids();
    if (!request || (!all && !ids.size)) {
      return [];
    }
    const revision = ++this.registryRevision;
    const rows = await request('list', all ? undefined : [...ids]);
    if (revision !== this.registryRevision) {
      return rows;
    }
    const next = new Map<string, string | undefined>();
    for (const row of rows) {
      if (ids.has(row.id) && row.available) {
        next.set(row.id, row.stamp);
      }
    }
    const active = this.cached?.id ?? this.loading;
    if (active && (!next.has(active) || next.get(active) !== this.available.get(active))) {
      this.release();
    }
    this.available = next;
    this.unavailable.clear();
    for (const id of ids) {
      if (!next.has(id)) {
        this.unavailable.add(id);
      }
    }
    this.refresh?.();
    this.redraw?.();
    return rows;
  }

  /**
   * 表示中の画像だけ非同期に展開する。
   * @param id 登録ID
   * @param token 読み込み世代
   * @returns 完了
   */
  private async load(id: string, token: number): Promise<void> {
    try {
      const bytes = await window.desktop!.draftImages!('load', id);
      const image = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
      if (token !== this.revision) {
        image.close();
        return;
      }
      if (!this.available.has(id)) {
        this.available.set(id, undefined);
      }
      this.cached = { id, image };
      this.adjustment?.updateImage(image);
    } catch {
      if (token !== this.revision) {
        return;
      }
      this.unavailable.add(id);
    }
    this.loading = undefined;
    this.refresh?.();
    this.redraw?.();
  }

  /**
   * 編集キャンバスにだけ原画像を渡す。
   * @param target 図面
   * @param render 読み込み完了時の再描画
   * @returns 表示可能な下書き
   */
  layer(target: DraftTarget, render: () => void): DraftLayer | undefined {
    this.redraw = render;
    this.syncView?.();
    const p = this.preview ?? this.current(target);
    if ((this.cached && this.cached.id !== p?.imageId) || (this.loading && this.loading !== p?.imageId)) {
      this.release();
    }
    if (!p?.visible || this.unavailable.has(p.imageId) || !window.desktop?.draftImages) {
      return;
    }
    if (this.cached) {
      return { image: this.cached.image, placement: p };
    }
    if (!this.loading) {
      this.loading = p.imageId;
      void this.load(p.imageId, ++this.revision);
    }
  }

  /**
   * 一覧と現在の図面の操作をマウントする。
   * @param view 編集面
   * @param usages 使用先名の取得
   * @param mount 拡張パネルへの接続
   * @returns 閉鎖
   */
  async open(
    view: DraftView,
    usages: (places: DraftPlacement[]) => Promise<string[]>,
    mount: MountPanel,
  ): Promise<void> {
    const root = document.createElement('section');
    const request = window.desktop?.draftImages;
    root.className = 'draft-panel';
    root.innerHTML = `<h2>下書き画像</h2>
      <div class="draft-gallery fixture-preset-layout">
        <div class="panel-list-group"><div class="fixture-preset-list" aria-label="下書き画像一覧"></div></div>
        <div class="fixture-preset-detail"><div class="draft-preview"></div>
          <div class="draft-image-actions"></div><div class="draft-name"></div></div>
      </div>
      <section class="draft-target"><h3 class="section-heading"></h3>
        <div class="draft-assignment"></div><div class="draft-controls"></div><div class="draft-settings"></div>
      </section>`;
    const gallery = root.querySelector<HTMLElement>('.draft-gallery')!;
    const list = gallery.querySelector<HTMLElement>('.fixture-preset-list')!;
    const detail = root.querySelector<HTMLElement>('.fixture-preset-detail')!;
    const nameControls = root.querySelector<HTMLElement>('.draft-name')!;
    const controls = root.querySelector<HTMLElement>('.draft-controls')!;
    const adjustControls = root.querySelector<HTMLElement>('.draft-settings')!;
    const heading = root.querySelector<HTMLElement>('h3')!;
    const status = document.createElement('p');
    status.setAttribute('role', 'status');
    const locked = !request;
    let editing = false;
    let order: DraftImage[] | undefined;
    let thumbnailKey: string | undefined;
    let thumbnailRevision = 0;
    const controller = this;
    const target = view.target;
    const title = { world: 'ワールド', region: '地域', floorplan: '間取り' }[target.target];
    let busy = false;
    let closed = false;
    const dialog = (DraftController.dialog ??= new InputDialog());
    /**
     * パネル操作を直列化する。
     * @param action 編集操作
     * @returns 完了
     */
    async function run(action: () => Promise<void>): Promise<void> {
      if (busy || closed || !request) {
        return;
      }
      busy = true;
      root.inert = true;
      status.textContent = '';
      try {
        await action();
      } catch (error) {
        status.textContent = error instanceof Error ? error.message : '画像の操作に失敗しました。';
      } finally {
        busy = false;
        root.inert = false;
        refresh();
      }
    }
    /**
     * ファイル選択後に一覧と参照先を同時に確定する。
     * @param replace 再指定か
     * @returns 完了
     */
    async function choose(replace: boolean): Promise<void> {
      const choice = await request!('choose');
      if (!choice) {
        return;
      }
      const state = controller.state();
      const data = (state.draftImages ??= { images: [], placements: [] });
      const id = choice.id;
      if (replace) {
        const old = controller.selected!;
        const item = data.images.find(
          /**
           * 対象登録を探す。
           * @param row 登録
           * @returns 一致か
           */
          row => row.id === old,
        )!;
        item.id = id;
        for (const p of data.placements) {
          if (p.imageId === old) {
            p.imageId = id;
          }
        }
        controller.history.replaceDraftId(old, id);
      } else {
        let n = 1;
        while (
          data.images.some(
            /**
             * 使用中の初期名を避ける。
             * @param row 登録
             * @returns 一致か
             */
            row => row.name === '下書き' + n,
          )
        ) {
          n++;
        }
        const item = { id, name: '下書き' + n };
        data.images.push(item);
        order?.push(item);
        controller.history.markOtherChange();
      }
      controller.registryRevision++;
      controller.available.set(id, choice.stamp);
      controller.selected = id;
      view.update();
    }
    /**
     * 選択中の別名をパネル内で編集する。
     * @param なし
     * @returns なし
     */
    function rename(): void {
      editing = true;
      nameInput.value = selectedName.textContent!;
      refresh();
      syncName();
      void focusRendered(nameInput);
    }
    /**
     * 別名の変更状態に合わせて確定操作を更新する。
     * @param なし
     * @returns なし
     */
    function syncName(): void {
      nameActions.update(nameInput.value !== selectedName.textContent, false, true);
    }
    /**
     * 別名を反映して一覧に戻る。
     * @param apply 確定するか
     * @returns なし
     */
    function finishRename(apply: boolean): void {
      if (apply) {
        if (!validDraftName(nameInput.value)) {
          status.textContent = '別名は空白のみを避け、1行300文字以内で指定してください。';
          return;
        }
        const item = controller.state().draftImages!.images.find(
          /**
           * 対象登録を探す。
           * @param row 登録
           * @returns 一致か
           */
          row => row.id === controller.selected,
        )!;
        item.name = nameInput.value;
        controller.history.markOtherChange();
        view.update();
      }
      editing = false;
      select(controller.selected!);
    }
    /**
     * 使用先を確認して作品から一括削除する。
     * @param id 操作した行の登録ID
     * @returns 完了
     */
    async function remove(id: string): Promise<void> {
      const state = controller.state();
      const data = state.draftImages!;
      const item = data.images.find(
        /**
         * 選択項目を探す。
         * @param row 登録
         * @returns 一致か
         */
        row => row.id === id,
      )!;
      const places = data.placements.filter(
        /**
         * 全使用先を抽出する。
         * @param p 配置
         * @returns 使用中か
         */
        p => p.imageId === id,
      );
      if (usable(id) && places.length) {
        const names = await usages(places);
        if (
          names.length &&
          !(await dialog.open(
            '作品から削除しますか？',
            [],
            ['「' + item.name + '」の使用先', ...names].join('\n'),
            undefined,
            '削除',
          ))
        ) {
          return;
        }
      }
      data.images.splice(data.images.indexOf(item), 1);
      data.placements = data.placements.filter(
        /**
         * 他の画像の割り当てを維持する。
         * @param p 配置
         * @returns 残すか
         */
        p => p.imageId !== id,
      );
      if (!data.images.length) {
        delete state.draftImages;
      }
      controller.history.replaceDraftId(id);
      if (order) {
        order.splice(order.indexOf(item), 1);
      }
      if (!reordered()) {
        order = undefined;
      }
      if (controller.selected === id) {
        controller.selected = undefined;
      }
      view.update();
    }
    /**
     * 選択した画像を初期配置する。
     * @param なし
     * @returns 完了
     */
    async function assign(): Promise<void> {
      const id = controller.selected!;
      let image: ImageBitmap;
      try {
        image = await createImageBitmap(new Blob([await request!('load', id)], { type: 'image/png' }));
      } catch {
        controller.removed([id]);
        throw new Error('下書き画像を参照できません。');
      }
      controller.release();
      controller.cached = { id, image };
      controller.place(target, fitDraft(target, id, view.grid, image));
      view.update();
    }
    /**
     * 図面での調整を開始する。
     * @param なし
     * @returns なし
     */
    function adjust(): void {
      const p = controller.current(target);
      if (!p || !controller.cached || controller.cached.id !== p.imageId || controller.adjusting) {
        return;
      }
      controller.preview = { ...p };
      controller.adjustment = adjustDraft(
        view,
        controller.preview,
        controller.cached.image,
        adjustControls,
        finishAdjustment,
      );
      refresh();
      root.parentElement!.scrollTop = 0;
    }
    /**
     * 調整をまとめて確定するか破棄する。
     * @param apply 確定するか
     * @returns なし
     */
    function finishAdjustment(apply: boolean): void {
      const p = controller.preview;
      if (apply && p && usable(p.imageId)) {
        controller.place(target, p);
      }
      controller.adjustment?.close();
      controller.adjustment = undefined;
      controller.preview = undefined;
      refresh();
      view.update();
    }
    /**
     * 登録とファイルが両方有効か確認する。
     * @param id 画像ID
     * @returns 有効か
     */
    function usable(id: string): boolean {
      return controller.available.has(id) && !controller.unavailable.has(id);
    }

    const add = themedButton('追加する', run.bind(null, choose.bind(null, false)));
    const edit = themedButton('編集', rename);
    const change = themedButton('再指定', run.bind(null, choose.bind(null, true)));
    const set = themedButton('現在の' + title + 'に割り当て', run.bind(null, assign));
    const tune = themedButton('下書き画像を調整', adjust);
    const clear = themedButton(
      '割り当てを解除',
      /**
       * 現在の図面だけ解除する。
       * @param なし
       * @returns なし
       */
      () => {
        controller.place(target);
        view.update();
        refresh();
      },
    );
    const toggle = themedSwitch('下書きを表示', false);
    const thumbnail = document.createElement('img');
    thumbnail.className = 'draft-thumbnail';
    const selectedName = document.createElement('span');
    const current = document.createElement('span');
    current.className = 'draft-current';
    const summary = presetSummary([['別名', selectedName]]);
    summary.setAttribute('aria-label', '選択中の下書き画像');
    const assigned = presetSummary([['割り当て中の画像', current]]);
    assigned.setAttribute('aria-label', '現在の図面の下書き画像');
    const nameInput = new WaInput();
    nameInput.label = '別名';
    nameInput.maxlength = 300;
    const nameActions = new PanelActions(finishRename.bind(null, true), finishRename.bind(null, false));
    const orderActions = new PanelActions(finishOrder.bind(null, true), finishOrder.bind(null, false));
    root.querySelector('.panel-list-group')!.append(add);
    root.querySelector('.draft-preview')!.append(summary, thumbnail);
    root.querySelector('.draft-image-actions')!.append(edit, change);
    nameControls.append(nameInput, nameActions.element);
    root.querySelector('.draft-assignment')!.append(assigned, toggle);
    root.querySelector('.draft-controls')!.append(set, tune, clear);
    root.append(orderActions.element, status);
    nameInput.oninput = syncName;
    toggle.addEventListener(
      'change',
      /**
       * 表示フラグを保存対象にする。
       * @param なし
       * @returns なし
       */
      () => {
        controller.place(target, { ...controller.current(target)!, visible: toggle.checked });
        view.update();
        refresh();
      },
    );
    /**
     * 作品の確定済み順序と並べ替え中の順序を比較する。
     * @param なし
     * @returns 変更の有無
     */
    function reordered(): boolean {
      const images = controller.state().draftImages?.images ?? [];
      return !!order?.some(
        /**
         * 登録位置を照合する。
         * @param item 登録
         * @param i 位置
         * @returns 移動したか
         */
        (item, i) => images[i]?.id !== item.id,
      );
    }
    /**
     * 一覧の上下操作で固定行のない並びを更新する。
     * @param index 位置
     * @param direction 移動方向
     * @returns なし
     */
    function move(index: number, direction: -1 | 1): void {
      order ??= [...controller.state().draftImages!.images];
      if (movePresetRow(order, index, direction, 0)) {
        select(order[index + direction].id);
      }
      if (!reordered()) {
        order = undefined;
      }
    }
    /**
     * 並べ替えだけを確定または取り消す。
     * @param apply 確定するか
     * @returns なし
     */
    function finishOrder(apply: boolean): void {
      if (apply && order && reordered()) {
        controller.state().draftImages!.images = order;
        controller.history.markOtherChange();
        view.update();
      }
      order = undefined;
      refresh();
    }
    /**
     * 選択だけを変更し移動後の行にフォーカスを戻す。
     * @param id 登録ID
     * @returns なし
     */
    function select(id: string): void {
      controller.selected = id;
      status.textContent = '';
      refresh();
      void focusRendered(
        list.querySelector<ReturnType<typeof themedButton>>('.fixture-preset-name[aria-pressed=true]'),
      );
    }
    /**
     * 選択画像だけを縮小表示し、切り替え前の読込結果を無視する。
     * @param id 参照できる登録ID
     * @returns 完了
     */
    async function showThumbnail(id?: string): Promise<void> {
      const key = id && id + '/' + controller.available.get(id);
      if (thumbnailKey === key) {
        return;
      }
      thumbnailKey = key;
      const revision = ++thumbnailRevision;
      thumbnail.hidden = true;
      thumbnail.removeAttribute('src');
      if (!id || !request) {
        return;
      }
      try {
        const src = await request('thumbnail', id);
        if (closed || revision !== thumbnailRevision) {
          return;
        }
        thumbnail.src = src;
        thumbnail.hidden = false;
      } catch {
        if (!closed && revision === thumbnailRevision) {
          controller.removed([id]);
        }
      }
    }
    /**
     * プリセットと共通の行、移動ボタン、削除ボタンを表示する。
     * @param なし
     * @returns なし
     */
    function renderList(): void {
      const images = order ?? controller.state().draftImages?.images ?? [];
      const scroll = list.scrollTop;
      list.replaceChildren();
      for (const [index, item] of images.entries()) {
        const row = document.createElement('div');
        row.className = 'fixture-preset-row';
        row.dataset.draftId = item.id;
        const name = themedButton(displayName(item), select.bind(null, item.id));
        name.className = 'fixture-preset-name';
        name.title = displayName(item);
        name.disabled = editing;
        pressButton(name, item.id === controller.selected);
        row.append(name);
        if (!locked) {
          for (const direction of [-1, 1] as const) {
            const up = direction === -1;
            const button = themedButton(up ? '↑' : '↓', move.bind(null, index, direction));
            button.title = item.name + (up ? 'を上へ移動' : 'を下へ移動');
            labelButton(button, button.title);
            button.disabled = editing || (up ? index === 0 : index === images.length - 1);
            row.append(button);
          }
          const del = themedButton('×', run.bind(null, remove.bind(null, item.id)));
          del.title = item.name + 'を削除';
          labelButton(del, del.title);
          del.disabled = editing;
          row.append(del);
        }
        list.append(row);
      }
      list.scrollTop = scroll;
    }
    /**
     * 参照不可の場合に状態を添える。
     * @param item 登録
     * @returns 表示名
     */
    function displayName(item: DraftImage): string {
      return item.name + (usable(item.id) ? '' : '（参照不可）');
    }
    /**
     * 図面名とハンドルを描画時に同期する。
     * @param なし
     * @returns なし
     */
    function syncView(): void {
      const name = view.name();
      if (heading.textContent !== name) {
        heading.textContent = heading.title = name;
      }
      controller.adjustment?.sync();
    }
    /**
     * 表示状態と操作可否を同期する。
     * @param なし
     * @returns なし
     */
    function refresh(): void {
      if (closed) {
        return;
      }
      const images = controller.state().draftImages?.images ?? [];
      const p = controller.current(target);
      if (controller.preview && !usable(controller.preview.imageId)) {
        finishAdjustment(false);
        return;
      }
      if (!controller.ids().has(controller.selected!)) {
        controller.selected = p?.imageId ?? images[0]?.id;
      }
      const item = images.find(
        /**
         * 選択登録を照合する。
         * @param row 登録
         * @returns 選択中か
         */
        row => row.id === controller.selected,
      );
      const active = images.find(
        /**
         * 割り当てを照合する。
         * @param row 登録
         * @returns 割り当て中か
         */
        row => row.id === p?.imageId,
      );
      const tuning = controller.adjusting;
      gallery.hidden = tuning;
      adjustControls.hidden = !tuning;
      controls.hidden = tuning || locked;
      toggle.hidden = tuning;
      toggle.disabled = locked || editing || !p || !usable(p.imageId);
      toggle.checked = !!p?.visible && usable(p.imageId) && !locked;
      current.textContent = active ? displayName(active) : '未設定';
      add.disabled = editing || locked;
      detail.hidden = !item;
      edit.parentElement!.hidden = locked || editing;
      summary.hidden = editing;
      nameControls.hidden = !editing;
      orderActions.element.hidden = editing || tuning || !reordered();
      orderActions.update(reordered());
      set.disabled = editing || !item || !usable(item.id) || item.id === p?.imageId;
      tune.disabled = editing || !toggle.checked || controller.cached?.id !== p?.imageId;
      clear.disabled = editing || !p;
      selectedName.textContent = item?.name ?? '';
      thumbnail.alt = (item?.name ?? '') + 'のサムネイル';
      void showThumbnail(item && usable(item.id) && !locked && !tuning ? item.id : undefined);
      if (!tuning) {
        renderList();
      }
      syncView();
    }
    this.syncView = syncView;
    this.refresh = refresh;
    refresh();
    await new Promise<void>(
      /**
       * パネルの寿命を管理する。
       * @param resolve 閉鎖通知
       * @returns なし
       */
      resolve => {
        mount({
          element: root,
          dirty:
            /**
             * 未確定の変更を確認する。
             * @param なし
             * @returns 変更の有無
             */
            () =>
              reordered() ||
              (editing && nameInput.value !== selectedName.textContent) ||
              !!controller.adjustment?.dirty(),
          busy:
            /**
             * 操作中か確認する。
             * @param なし
             * @returns 処理中か
             */
            () => busy,
          discard:
            /**
             * 仮配置とパネルを閉じる。
             * @param なし
             * @returns なし
             */
            () => {
              closed = true;
              controller.refresh = controller.syncView = undefined;
              if (controller.adjusting) {
                finishAdjustment(false);
              }
              resolve();
            },
        });
        void controller.checkReferences().catch(
          /**
           * 登録エラーを表示する。
           * @param なし
           * @returns なし
           */
          () => {
            status.textContent = '下書き画像の対応表を読み込めません。';
          },
        );
      },
    );
  }
}
