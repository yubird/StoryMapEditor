import { cloneDrawing } from '../../models/tile-layer.ts';
import { adjacentRoomCopyLevels, copyRoomsToLevel } from '../../features/floorplan/room-level-copy.ts';
import { roomGroupContents, placeRoomGroup, type MirrorAxis } from '../../features/floorplan/room-group.ts';
import { layoutLevelCells } from '../../features/floorplan/connection-layout.ts';
import { subtitleField } from '../../features/labels/subtitle.ts';
import { editSnapshot } from '../../features/history/edit-snapshot.ts';
import { writingField, selectedWriting } from '../../features/labels/writing.ts';
import { floorAt, floorNumber } from '../../features/floorplan/floors.ts';
import { validateLevels } from '../../features/floorplan/levels.ts';
import type { LevelConnection } from '../../features/floorplan/model.ts';
import { registerRoomCells, selectRoomCells } from '../../features/floorplan/rooms.ts';
import { InputDialog } from '../../components/dialog.ts';
import type { Cell, CellKey, Facility, MapDocument } from '../../models/map.ts';
import { type Floorplan, type PlanRoom } from '../../features/floorplan/model.ts';

import type { FloorplanEditor } from './editor.ts';

interface RoomEditorHost {
  readonly activeId: string | null;
  activeLevel: Floorplan['level'];
  selection: FloorplanEditor['selection'];
  gesture: FloorplanEditor['gesture'];
  tool: FloorplanEditor['tool'];
  button(parent: HTMLElement, action: string, name: string): void;
  connections(): LevelConnection[];
  facility(): Facility | undefined;
  plan(): Floorplan | undefined;
  planFrom(doc: MapDocument): Floorplan;
  replacePlan(plan: Floorplan): void;
  setFloor(root: Floorplan, plan: Floorplan): void;
}

interface RoomDocumentHost {
  document(): MapDocument;
  replace(doc: MapDocument): void;
  commit(before: MapDocument): void;
  refresh(): void;
  notify(message: string, error?: boolean): void;
  dialog: InputDialog;
}

/** 部屋の範囲選択と部屋グループのコピー・移動を管理する。 */
export class FloorplanRoomEditing {
  roomPreview: Floorplan | null = null;
  roomOperation: '移動' | 'コピー' = '移動';
  roomMirror = false;
  private roomOperationIds: string[] = [];
  roomAxis: MirrorAxis | null = null;
  choosingRoomAxis = false;
  roomAxisDraft: MirrorAxis | null = null;
  roomDraftId: string | null = null;
  roomRegionPreview: PlanRoom['cells'] | null = null;

  /**
   * 間取りと文書を操作する窓口を受け取る。
   * @param editor 間取りの操作
   * @param host 文書の操作
   * @returns なし
   */
  constructor(
    private readonly editor: RoomEditorHost,
    private readonly host: RoomDocumentHost,
  ) {}

  /**
   * 選択対象がなくなった部屋グループ操作を解除する。
   * @param なし
   * @returns なし
   */
  reconcile(): void {
    const selected = this.selectedRoomIds();
    if (
      !this.editor.gesture &&
      (!selected.length ||
        (this.roomOperationIds.length &&
          !this.roomOperationIds.some(
            /**
             * 対象が引き続き選択されているか確認する。
             * @param id 部屋ID
             * @returns 選択中か
             */
            id => selected.includes(id),
          )))
    ) {
      this.resetRoomOperation();
    }
  }

  /**
   * 部屋の操作待ち状態を終了し、次の選択へ持ち越さない。
   * @param なし
   * @returns なし
   */
  resetRoomOperation(): void {
    this.roomOperation = '移動';
    this.roomMirror = false;
    this.roomOperationIds = [];
    this.roomAxis = null;
    this.roomAxisDraft = null;
    this.choosingRoomAxis = false;
    this.roomPreview = null;
  }
  /**
   * 選択中の部屋IDを取得する。
   * @param なし
   * @returns ID一覧
   */
  selectedRoomIds(): string[] {
    return this.editor.selection?.kind === 'rooms'
      ? this.editor.selection.ids
      : this.editor.selection?.kind === 'room'
        ? [this.editor.selection.id]
        : [];
  }
  /**
   * 部屋群の反転プレビューを更新する。
   * @param なし
   * @returns なし
   */
  refreshRoomPreview(): void {
    try {
      this.roomPreview =
        this.roomMirror && this.roomAxis && this.selectedRoomIds().length
          ? roomGroupContents(
              this.editor.plan()!,
              this.selectedRoomIds(),
              { x: 0, y: 0 },
              this.roomAxis,
              this.roomOperation === 'コピー',
              true,
            ).moving
          : null;
    } catch (error) {
      this.roomPreview = null;
      this.host.notify((error as Error).message, true);
    }
  }
  /**
   * 他階と接続する部屋の一括配置を拒否する。
   * @param なし
   * @returns なし
   */
  private validateRoomConnections(): void {
    const selectedCells = new Set<CellKey>();
    for (const room of this.editor.plan()!.rooms) {
      if (this.selectedRoomIds().includes(room.id)) {
        for (const value of room.cells) {
          selectedCells.add(value);
        }
      }
    }
    for (const connection of this.editor.connections()) {
      if (
        layoutLevelCells(connection, floorNumber(this.editor.plan()!), this.editor.plan()!.division).some(
          /**
           * 接続が選択範囲に触れるか調べる。
           * @param value セル
           * @returns 接触か
           */
          value => selectedCells.has(value),
        )
      ) {
        throw new Error('階段・梯子を含む部屋群は移動・コピーできません。');
      }
    }
  }
  /**
   * 部屋群のドラッグを開始する。
   * @param event ポインタ
   * @param at 開始位置
   * @returns なし
   */
  startRoomGroup(event: PointerEvent, at: Cell): void {
    if (this.roomMirror && !this.roomAxis) {
      this.choosingRoomAxis = true;
      this.host.refresh();
      return;
    }
    this.validateRoomConnections();
    const ids = this.selectedRoomIds();
    const before = editSnapshot(this.host.document(), this.editor.activeId!);
    this.roomPreview = roomGroupContents(
      this.editor.plan()!,
      ids,
      { x: 0, y: 0 },
      this.roomMirror ? this.roomAxis : null,
      this.roomOperation === 'コピー',
      true,
    ).moving;
    this.editor.gesture = {
      mode: 'room',
      roomIds: ids,
      before,
      start: { x: Math.round(at.x), y: Math.round(at.y) },
      last: at,
      fine: true,
      delta: { x: 0, y: 0 },
    };
    (event.currentTarget as HTMLCanvasElement).setPointerCapture(event.pointerId);
    this.host.refresh();
  }
  /**
   * サブウィンドウで部屋群の操作条件を指定する。
   * @param なし
   * @returns 操作条件の反映完了
   */
  async configureRoomOperation(): Promise<void> {
    const root = this.editor.facility()!.floorplan!;
    const sourceLevel = floorNumber(this.editor.plan()!);
    const ids = this.selectedRoomIds();
    const levels = adjacentRoomCopyLevels(root, sourceLevel);
    const targets = levels.map(
      /**
       * コピー先の表示名を作る。
       * @param level 階番号
       * @returns 選択肢
       */
      level => `${level}階（同じ位置へコピー）`,
    );
    const blocked: string[] = [];
    const reasons: string[] = [];
    for (let i = 0; i < levels.length; i++) {
      try {
        copyRoomsToLevel(root, sourceLevel, levels[i], ids);
      } catch (error) {
        blocked.push(targets[i]);
        reasons.push(`${levels[i]}階：${(error as Error).message}`);
      }
    }
    const current = '現在の階';
    const showHere = levels.length ? { showWhen: { id: 'destination', value: current } } : {};
    const values = await this.host.dialog.open(
      'コピーと移動',
      [
        ...(levels.length
          ? [
              {
                id: 'destination',
                label: '配置先',
                type: 'select' as const,
                value: current,
                options: [current, ...targets],
                disabledOptions: blocked,
              },
            ]
          : []),
        {
          id: 'operation',
          label: '操作',
          type: 'select',
          value: this.roomOperation,
          options: ['移動', 'コピー'],
          ...showHere,
        },
        { id: 'mirror', label: '鏡面', type: 'switch', value: String(this.roomMirror), ...showHere },
      ],
      '',
      /**
       * 配置先の条件と操作を説明する。
       * @param inputs 入力値
       * @returns 説明
       */
      (inputs: Record<string, string>): string => {
        if (inputs.destination && inputs.destination !== current) {
          return `${sourceLevel}階の選択部屋を、${levels[targets.indexOf(inputs.destination)]}階の同じ位置へコピーします。座標と部屋名を保持し、壁・建具・床・家具・柱・名称範囲もコピーします。階段・梯子とその出口は保持します。`;
        }
        return (
          '' +
          (!levels.length ? '\nコピーできる接続先の階がありません。' : '') +
          (reasons.length ? '\n' + reasons.join('\n') : '')
        );
      },
      '操作を開始',
    );
    if (!values) {
      return;
    }
    if (values.destination && values.destination !== current) {
      const index = targets.indexOf(values.destination);
      if (index < 0) {
        throw new Error('コピー先の階が不正です。');
      }
      const before = editSnapshot(this.host.document(), this.editor.activeId!);
      const copied = copyRoomsToLevel(this.editor.facility()!.floorplan!, sourceLevel, levels[index], ids);
      this.editor.facility()!.floorplan = copied.root;
      this.resetRoomOperation();
      this.editor.activeLevel = floorAt(copied.root, levels[index])!.level;
      this.editor.selection = { kind: 'rooms', ids: copied.ids };
      this.editor.tool = 'select';
      this.host.commit(before);
      this.host.notify(`${ids.length}部屋を${levels[index]}階の同じ位置へコピーしました。`);
      return;
    }
    this.roomOperationIds = [...this.selectedRoomIds()];
    this.roomOperation = values.operation as '移動' | 'コピー';
    this.roomMirror = values.mirror === 'true';
    this.roomAxis = null;
    this.roomAxisDraft = null;
    this.choosingRoomAxis = this.roomMirror;
    this.roomPreview = null;
    this.host.refresh();
  }
  /**
   * 部屋群の操作開始ボタンと配置補助を追加する。
   * @param actions パネル
   * @returns なし
   */
  roomControls(actions: HTMLElement): void {
    this.editor.button(actions, 'plan-room-operation', 'コピーと移動');
    if (this.roomMirror && this.roomAxis && !this.choosingRoomAxis) {
      this.editor.button(actions, 'plan-room-axis', '基準線を選び直す');
      this.editor.button(actions, 'plan-room-place', 'この位置で配置');
    }
  }

  /**
   * 選択した閉塞空間を部屋名・補足とともに確定する。取消時は下書きを維持する。
   * @param なし
   * @returns 完了
   */
  async saveRoomDraft(): Promise<void> {
    const plan = this.editor.plan();
    const cells = this.roomRegionPreview;
    if (!plan || !cells?.length) {
      return;
    }
    let existing: PlanRoom | undefined;
    for (const room of plan.rooms) {
      if (room.id === this.roomDraftId) {
        existing = room;
      }
    }
    const values = await this.host.dialog.open(
      '部屋を設定',
      [
        { id: 'name', label: '部屋名', required: true, value: existing?.name ?? '部屋' },
        subtitleField(existing?.subtitle),
        writingField(existing?.writing),
      ],
      '選択した閉塞空間を一部屋にまとめます。内部の仕切り壁・建具も移動・コピーの対象になります。',
    );
    if (!values) {
      return;
    }
    const before = editSnapshot(this.host.document(), this.editor.activeId!);
    const candidate = cloneDrawing(plan);
    const room = registerRoomCells(candidate, cells, values.name, this.roomDraftId ?? undefined, values.subtitle);
    room.writing = selectedWriting(values.writing);
    this.editor.replacePlan(candidate);
    this.roomRegionPreview = null;
    this.roomDraftId = null;
    this.editor.selection = { kind: 'room', id: room.id };
    this.editor.tool = 'select';
    this.host.commit(before);
  }

  /**
   * 事前指定した条件で部屋群を一括確定する。
   * @param g 部屋群ドラッグ
   * @returns 完了
   */
  async placeRoomGroupGesture(g: NonNullable<FloorplanEditor['gesture']>): Promise<void> {
    if (!this.roomMirror && !g.delta!.x && !g.delta!.y) {
      return;
    }
    this.validateRoomConnections();
    let operation = this.roomOperation;
    const source = this.editor.planFrom(g.before);
    const mirror = g.chooseRoomOperation ? null : this.roomMirror ? this.roomAxis : null;
    let copy = operation === 'コピー';
    const selected = selectRoomCells(source, [
      ...new Set(
        source.rooms
          .filter(
            /**
             * 選択部屋を取る。
             * @param room 部屋
             * @returns 選択か
             */
            room => g.roomIds!.includes(room.id),
          )
          .flatMap(
            /**
             * セルを取る。
             * @param room 部屋
             * @returns セル
             */
            room => room.cells,
          ),
      ),
    ])!;
    const shared = selected.portions.filter(
      /**
       * 選択外との共有壁を数える。
       * @param portion 壁区間
       * @returns 共有か
       */
      portion => portion.shared,
    ).length;
    const values = await this.host.dialog.open(
      '部屋の配置',
      [
        ...(g.chooseRoomOperation
          ? [{ id: 'operation', label: '操作', type: 'select' as const, value: operation, options: ['移動', 'コピー'] }]
          : []),
        ...(!copy || g.chooseRoomOperation
          ? [
              {
                id: 'copy',
                label: '共有する壁をコピーする',
                type: 'switch' as const,
                value: 'true',
                ...(g.chooseRoomOperation ? { showWhen: { id: 'operation', value: '移動' } } : {}),
              },
            ]
          : []),
        { id: 'merge', label: '設置先の壁にマージする', type: 'switch', value: 'false' },
      ],
      `${g.roomIds!.length}部屋を${mirror ? '鏡面' : ''}${operation}します。敷地は変更しません。`,
      /**
       * 隣室の解除を事前に知らせる。
       * @param inputs 配置条件
       * @returns 警告
       */
      (inputs: Record<string, string>): string => {
        const operation = g.chooseRoomOperation ? inputs.operation : this.roomOperation;
        const copy = operation === 'コピー';
        const note = `共有壁は${shared}区間あります。敷地は移動・コピーしません。\n${g.roomIds!.length}部屋を${mirror ? '鏡面' : ''}${operation}します。\n`;
        try {
          const candidate = placeRoomGroup(
            source,
            g.roomIds!,
            g.delta!,
            mirror,
            copy,
            inputs.copy === 'true',
            inputs.merge === 'true',
            this.editor.facility()?.floorplan,
          );
          return (
            note +
            (candidate.released.length
              ? `警告：「${candidate.released.join('」「')}」は境界が変わるため、部屋の設定が解除されます。`
              : '配置候補を確認して確定してください。')
          );
        } catch (error) {
          return note + (error as Error).message;
        }
      },
      '配置を確定',
    );
    if (!values) {
      return;
    }
    if (g.chooseRoomOperation) {
      operation = values.operation as '移動' | 'コピー';
      copy = operation === 'コピー';
    }
    const candidate = placeRoomGroup(
      source,
      g.roomIds!,
      g.delta!,
      mirror,
      copy,
      values.copy === 'true',
      values.merge === 'true',
      this.editor.facility()?.floorplan,
    );
    const root = cloneDrawing(this.editor.facility()!.floorplan!);
    this.editor.setFloor(root, candidate.plan);
    validateLevels(root);
    this.editor.replacePlan(candidate.plan);
    this.editor.selection = null;
    this.roomAxis = null;
    this.choosingRoomAxis = false;
    this.host.commit(g.before);
    this.host.notify(
      candidate.released.length
        ? `配置しました。「${candidate.released.join('」「')}」の部屋設定を解除しました。`
        : `${g.roomIds!.length}部屋を${mirror ? '鏡面' : ''}${operation}しました。`,
      !!candidate.released.length,
    );
  }
  /**
   * 部屋の配置条件を確認し、一括で確定する。
   * @param g 部屋ドラッグ
   * @returns 操作完了
   */
  async placeRoom(g: NonNullable<FloorplanEditor['gesture']>): Promise<void> {
    try {
      await this.placeRoomGroupGesture(g);
    } catch (error) {
      this.host.notify((error as Error).message, true);
    } finally {
      this.roomPreview = null;
      if (this.roomMirror && this.roomAxis && this.selectedRoomIds().length) {
        this.refreshRoomPreview();
      }
      this.host.refresh();
    }
  }
}
