/**
 * @file 地域の施設、名称範囲、行き先などの選択と編集を扱う。
 * @see [文字表示と行き先の設定](../../../docs/specs/L5/editor.text-settings.md)
 */
import type { DirectionAppearance } from '../../features/directions/appearance.ts';
import { cloneDrawing } from '../../models/tile-layer.ts';
import { excluded, selectableFacility } from '../../features/selection-filter/model.ts';
import { addEntrance } from '../../features/placed-assets/entrances.ts';
import { themedButton } from '../../components/themed-button.ts';
import { pointPositionFields, nameSettingsFields, selectedLabelSide } from '../../features/labels/settings-fields.ts';
import { InputDialog } from '../../components/dialog.ts';
import { entranceMetrics } from '../../features/canvas/metrics.ts';
import { type LineSelection } from '../../features/canvas/row-column-selection.ts';
import { shapeAt } from '../../features/canvas/shape-index.ts';
import { canPlaceDirection, moveDirection } from '../../features/directions/markers.ts';
import { editSnapshot } from '../../features/history/edit-snapshot.ts';
import { DEFAULT_FONT_SIZE } from '../../features/labels/defaults.ts';
import { editNameRange, editNameRangeFont } from '../../features/labels/editor.ts';
import { selectedWriting } from '../../features/labels/writing.ts';
import { addEdge } from '../../features/map/document.ts';
import type { RegionRoute } from '../../features/routing/search-session.ts';
import { drawnLabelHit } from '../../features/canvas/render.ts';
import { selectTerrain, type TerrainSelection } from '../../features/brush/terrain-selection.ts';
import {
  type Cell,
  type CellKey,
  type DirectionMarker,
  type Edge,
  type Facility,
  type MapDocument,
  type NameRange,
  type Tool,
} from '../../models/map.ts';
import { point, position, snapHalfCell } from '../../utils/grid.ts';
import { MAP_MAX_SIZE } from '../../features/map/limits.ts';

export type RegionSelection =
  | TerrainSelection
  | { kind: 'multiple'; ids: string[] }
  | { kind: 'facility' | 'label' | 'direction'; id: string }
  | LineSelection
  | { kind: 'all' }
  | null;

export interface RegionHost {
  doc(): MapDocument;
  scale(): number;
  dialog: InputDialog;
  commit(before: MapDocument, brush?: boolean): void;
  message(text: string, error?: boolean): void;
  pointerPosition(event: MouseEvent): Cell;
  selected(): Facility | NameRange | undefined;
  selectedDirection(): DirectionMarker | undefined;
  setSelection(selection: RegionSelection): void;
  setTool(tool: Tool): void;
  clearNameCells(): void;
  nameCells(): Set<CellKey>;
  selection(): RegionSelection;
  tool(): Tool;
  route(): RegionRoute;
  update(): void;
  planAction(parent: HTMLElement, facility: Facility): void;
  actionButton(parent: HTMLElement, action: string, text: string, disabled?: boolean): void;
}

/** 地域マップモードの描画・インスペクタ・編集操作を統括する。 */
export class RegionEditor {
  /**
   * 地域マップホストへ接続する。
   * @param host 親エディタからの接続窓口
   * @returns 地域マップ編集制御
   */
  constructor(private host: RegionHost) {}

  /**
   * 端への空白行・列追加ダイアログを実行する。
   * @param edge 追加側
   * @returns 操作完了
   */
  async addEdgeDialog(edge: Edge): Promise<void> {
    const doc = this.host.doc();
    const max = MAP_MAX_SIZE - (edge === 'left' || edge === 'right' ? doc.cols : doc.rows);
    if (!max) {
      throw new Error(`上限${MAP_MAX_SIZE}に達しているため追加できません。`);
    }
    const values = await this.host.dialog.open('空白の行・列を追加', [
      { id: 'count', label: `追加数（最大${max}）`, value: '1', type: 'number', min: 1, max },
    ]);
    if (!values) {
      return;
    }
    const before = cloneDrawing(doc);
    addEdge(doc, edge, Number(values.count));
    this.host.setSelection(null);
    this.host.clearNameCells();
    this.host.commit(before);
  }

  /**
   * 名称範囲を作成または更新し、必要なら地形塗りを変換する。
   * @param convertTerrain 地形選択を変換するか
   * @returns 操作完了
   */
  async makeNameRange(convertTerrain = false): Promise<void> {
    const doc = this.host.doc();
    const selection = this.host.selection();
    const nameCells = this.host.nameCells();
    const terrain = convertTerrain && selection?.kind === 'terrain' ? selection : undefined;
    if (convertTerrain && !terrain) {
      return;
    }
    if (!terrain && !nameCells.size) {
      throw new Error('まず名称の範囲を選択・ブラシ描画してください。');
    }
    const cells = terrain ? [...terrain.cells] : [...nameCells];
    const label = await editNameRange(
      this.host.dialog,
      'map',
      doc.palettes.map,
      cells,
      doc.division,
      undefined,
      terrain ? '地形を名称範囲に変換' : '名称範囲を設定',
    );
    if (!label) {
      return;
    }
    const before = cloneDrawing(doc);
    if (terrain) {
      doc.paint = cloneDrawing(doc.paint);
      for (const at of cells) {
        delete doc.paint[at];
        delete doc.stairs[at];
      }
    }
    doc.labels.push(label);
    this.host.clearNameCells();
    this.host.setSelection({ kind: 'label', id: label.id });
    this.host.setTool('select');
    this.host.commit(before);
  }

  /**
   * 施設または名称範囲の名称・フォントサイズを変更する。
   * @param action 操作種別
   * @returns 操作完了
   */
  async editObject(action: string): Promise<void> {
    const doc = this.host.doc();
    const object = this.host.selected();
    if (!object) {
      return;
    }
    if (!('origin' in object)) {
      if (action === 'font') {
        const size = await editNameRangeFont(this.host.dialog, 'map', object);
        if (size !== null) {
          const before = cloneDrawing(doc);
          object.fontSize = size;
          this.host.commit(before);
        }
      } else {
        const edited = await editNameRange(
          this.host.dialog,
          'map',
          doc.palettes.map,
          object.cells,
          doc.division,
          object,
          '表示を設定',
        );
        if (edited) {
          const before = cloneDrawing(doc);
          Object.assign(object, edited);
          this.host.commit(before);
        }
      }
      return;
    }
    const values = await this.host.dialog.open(
      action === 'font' ? 'フォントサイズ' : '表示を設定',
      action === 'font'
        ? [
            {
              id: 'size',
              label: 'フォントサイズ（8〜72）',
              value: String(object.fontSize),
              type: 'number',
              min: 8,
              max: 72,
            },
          ]
        : nameSettingsFields(object.name, {
            subtitle: object.subtitle ?? '',
            writing: object.writing,
            section: object.kind === 'station' ? '駅' : '施設',
            size: { value: object.fontSize, minimum: 8 },
          }),
    );
    if (!values) {
      return;
    }
    const before = cloneDrawing(doc);
    if (action === 'font') {
      object.fontSize = Number(values.size);
    } else {
      object.name = values.name;
      object.subtitle = values.subtitle.trim();
      object.writing = selectedWriting(values.writing);
      object.fontSize = Number(values.size);
    }
    this.host.commit(before);
  }

  /**
   * 出入り口を下書きで追加・削除し、確定時にまとめて反映する。
   * @param なし
   * @returns 完了
   */
  async editEntrances(): Promise<void> {
    const facility = this.host.selected();
    if (!facility || !('origin' in facility)) {
      return;
    }
    const doc = this.host.doc();
    const draft = { ...facility, entrances: structuredClone(facility.entrances) };
    const rows = document.createElement('div');
    const content = document.createElement('div');
    const add = themedButton('出入り口を追加', appendEntrance);
    content.className = 'entrance-settings';
    content.append(rows, add);

    /**
     * 出入り口の一覧を下書きから組み立てる。
     * @param なし
     * @returns なし
     */
    function render(): void {
      rows.replaceChildren();
      for (const [index] of draft.entrances.entries()) {
        const row = document.createElement('div');
        const name = document.createElement('span');
        name.textContent = index === 0 ? 'メインの出入り口' : `出入り口${index + 1}`;
        const remove = themedButton(
          `${name.textContent}を削除`,
          /**
           * 選んだ出入り口を下書きから除く。
           * @param なし
           * @returns なし
           */
          () => {
            draft.entrances.splice(index, 1);
            render();
            focus(rows.children[Math.min(index, draft.entrances.length - 1)]?.querySelector('wa-button') ?? add);
          },
        );
        row.append(name, remove);
        rows.append(row);
      }
      add.disabled = draft.entrances.length >= 4;
    }

    /**
     * 自動位置に出入り口を追加する。
     * @param なし
     * @returns なし
     */
    function appendEntrance(): void {
      addEntrance(draft, doc.division);
      render();
      const last = rows.lastElementChild?.querySelector('wa-button');
      if (add.disabled && last) {
        focus(last);
      }
    }

    /**
     * ボタンの描画後にキーボードフォーカスを戻す。
     * @param button フォーカス先
     * @returns なし
     */
    function focus(button: ReturnType<typeof themedButton>): void {
      void button.updateComplete.then(
        /**
         * モーダル内のボタンにフォーカスを移す。
         * @param なし
         * @returns なし
         */
        () => {
          if (button.isConnected) {
            button.focus();
          }
        },
      );
    }

    render();
    const values = await this.host.dialog.open(
      '出入り口の設定',
      [],
      '',
      undefined,
      '確定',
      /**
       * 編集する一覧を返す。
       * @param なし
       * @returns 一覧
       */
      () => content,
    );
    if (!values || JSON.stringify(facility.entrances) === JSON.stringify(draft.entrances)) {
      return;
    }
    const before = editSnapshot(doc, undefined, facility.id);
    facility.entrances = draft.entrances;
    this.host.commit(before);
  }

  /**
   * 名称と表示設定を入力し、行き先を新規設置または編集する。
   * @param at 設置セル
   * @param id 既存行き先ID
   * @returns 完了
   */
  async editDirection(at: Cell, id?: string): Promise<void> {
    const doc = this.host.doc();
    const existing = doc.directions.find(
      /**
       * 指定IDの行き先を照合する。
       * @param marker 行き先
       * @returns 一致するか
       */
      marker => marker.id === id,
    );
    if (!existing && !canPlaceDirection(doc, snapHalfCell(at))) {
      this.host.message('行き先の丸を、施設・水域を除く塗りのある場所に一部でも重ねて設置してください。', true);
      return;
    }
    if (existing) {
      await this.editDirectionDisplay(existing);
      return;
    }
    const settings = await this.promptDirectionSettings();
    if (!settings) {
      return;
    }
    const marker: DirectionMarker = {
      id: crypto.randomUUID(),
      ...settings,
      position: point(0, 0, doc.division),
      warning: false,
    };
    if (!moveDirection(doc, marker, at)) {
      return;
    }
    const before = editSnapshot(doc);
    doc.directions.push(marker);
    this.host.setSelection({ kind: 'direction', id: marker.id });
    this.host.commit(before);
  }

  /**
   * 選択行き先の表示を設定する。
   * @param なし
   * @returns 完了
   */
  async editSelectedDirection(): Promise<void> {
    const marker = this.host.selectedDirection();
    if (marker) {
      await this.editDirectionDisplay(marker);
    }
  }

  /**
   * 行き先の名称と表示属性を一度の変更として反映する。
   * @param marker 対象の行き先
   * @returns 完了
   */
  private async editDirectionDisplay(marker: DirectionMarker): Promise<void> {
    const settings = await this.promptDirectionSettings(marker);
    if (!settings) {
      return;
    }
    const before = editSnapshot(this.host.doc());
    Object.assign(marker, settings);
    this.host.setSelection({ kind: 'direction', id: marker.id });
    this.host.commit(before);
  }

  /**
   * 新規設置と既存編集で共通の表示項目を読み、未編集の範囲外オフセットは変更対象から除く。
   * @param marker 既存の行き先。新規設置では省略
   * @returns 確定する名称と表示設定。取消または空白名ならnull
   */
  private async promptDirectionSettings(
    marker?: DirectionMarker,
  ): Promise<(DirectionAppearance & { name: string }) | null> {
    const values = await this.host.dialog.open(
      marker ? '表示を設定' : '行き先を設定',
      nameSettingsFields(marker?.name ?? '', {
        size: { value: marker?.fontSize ?? DEFAULT_FONT_SIZE.map, minimum: 8 },
        writing: marker?.writing,
        section: '行き先',
        display: [
          { id: 'showLabel', label: '行き先を常に表示', type: 'switch', value: String(marker?.showLabel ?? false) },
          ...pointPositionFields(marker?.labelSide, marker?.labelGap),
        ],
      }),
    );
    if (!values) {
      return null;
    }
    const name = values.name.trim();
    if (!name) {
      if (!marker) {
        this.host.message('行き先を入力してください。', true);
      }
      return null;
    }
    return {
      name,
      fontSize: Number(values.size),
      writing: selectedWriting(values.writing),
      showLabel: values.showLabel === 'true',
      labelSide: selectedLabelSide(values.labelSide),
      ...(values.labelGap ? { labelGap: Number(values.labelGap) } : {}),
    };
  }

  /**
   * ラベルをクリックで見つける。
   * @param p セル
   * @returns ラベルの選択情報
   */
  labelAt(p: Cell): RegionSelection {
    const doc = this.host.doc();
    const all: Array<{ kind: 'facility' | 'label'; object: Facility | NameRange }> = [];
    for (const f of doc.facilities) {
      if (selectableFacility(f)) {
        all.push({ kind: 'facility', object: f });
      }
    }
    if (!excluded.has('name-place')) {
      for (const l of doc.labels) {
        all.push({ kind: 'label', object: l });
      }
    }
    const ctx = document.querySelector<HTMLCanvasElement>('#map-canvas')!.getContext('2d')!;
    for (const item of all.reverse()) {
      if (drawnLabelHit(ctx, item.object, doc.division, this.host.scale(), p)) {
        return { kind: item.kind, id: item.object.id };
      }
    }
    return null;
  }

  /**
   * 指定地形の同種連続範囲を取得する。
   * @param p 分割セル
   * @returns 地形選択、対象外ならnull
   */
  terrainAt(p: Cell): RegionSelection {
    const selection = selectTerrain(this.host.doc(), p);
    return selection && excluded.has(selection.paint) ? null : selection;
  }

  /**
   * 名称範囲のセルから対象を探す。
   * @param p セル
   * @returns 選択情報
   */
  nameRangeAt(p: Cell): RegionSelection {
    if (excluded.has('name-place')) {
      return null;
    }
    const doc = this.host.doc();
    const label = shapeAt(doc.labels, p, doc.division);
    return label ? { kind: 'label', id: label.id } : null;
  }

  /**
   * セルの施設を上から見つける。
   * @param p セル
   * @returns 施設
   */
  facilityAt(p: Cell): Facility | undefined {
    const doc = this.host.doc();
    const item = shapeAt(doc.facilities, p, doc.division);
    return item && selectableFacility(item) ? item : undefined;
  }

  /**
   * ポインタが指す出入り口を表示上の大きさで探す。
   * @param event ポインタイベント
   * @param markerOnly 通常ルートで記号そのものを指定した場合に絞るか
   * @returns 施設と出入り口番号
   */
  entranceAt(event: MouseEvent, markerOnly = false): { facility: Facility; index: number } | undefined {
    const doc = this.host.doc();
    const p = this.host.pointerPosition(event);
    const n = doc.division;
    const scale = this.host.scale();
    const { hitRadiusPx: tolerance, radiusPx } = entranceMetrics(scale);
    for (let i = doc.facilities.length - 1; i >= 0; i--) {
      if (!selectableFacility(doc.facilities[i])) {
        continue;
      }
      const facility = doc.facilities[i];
      const origin = position(facility.origin, n);
      let nearest = tolerance;
      let found: number | undefined;
      for (let index = facility.entrances.length - 1; index >= 0; index--) {
        const entrance = facility.entrances[index];
        const dx = ((p.x - origin.x - entrance.x * n) * scale) / n;
        const dy = ((p.y - origin.y - entrance.y * n) * scale) / n;
        if (markerOnly) {
          // 移動用の広い当たり判定を使うと、記号の隣に置いた駅内終点まで接続される。
          const horizontal = entrance.side === 'left' || entrance.side === 'right';
          const sign = entrance.side === 'right' || entrance.side === 'bottom' ? 1 : -1;
          const along = (horizontal ? dx : dy) * sign;
          const across = Math.abs(horizontal ? dy : dx);
          if (along < -radiusPx || along + 2 * across > radiusPx) {
            continue;
          }
        }
        const distance = Math.hypot(dx, dy);
        if (distance <= nearest) {
          found = index;
          nearest = distance;
        }
      }
      if (found !== undefined) {
        return { facility, index: found };
      }
    }
    return undefined;
  }
}
