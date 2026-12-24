import type { InputDialog } from '../../components/dialog.ts';
import type { Cell, CellKey, Division, MapDocument, NameRange } from '../../models/map.ts';
import { bounds, center, point, position } from '../../utils/grid.ts';
import { moveNameRange } from './move.ts';
import { resizeNameRange } from './resize.ts';
import { DEFAULT_FONT_SIZE, MIN_FONT_SIZE } from './defaults.ts';
import { rangeAppearanceFields, rangeAppearanceValues } from './appearance.ts';
import { selectedWriting } from './writing.ts';
import type { PaletteColor, PaletteScope } from '../palette/palette.ts';
import { nameSettingsFields } from './settings-fields.ts';

export type NameRangeMode = 'world' | 'map' | 'floorplan';

/**
 * 範囲選択にセルを追加または消去する。
 * @param selection 編集中のセル集合
 * @param cells 操作セル
 * @param erase 消去するか
 * @returns なし
 */
export function updateNameRangeCells(selection: Set<CellKey>, cells: Iterable<CellKey>, erase: boolean): void {
  for (const cell of cells) {
    if (erase) {
      selection.delete(cell);
    } else {
      selection.add(cell);
    }
  }
}

/**
 * 編集したセル集合を既存範囲に反映する。
 * @param label 対象範囲
 * @param selection 編集したセル集合
 * @param division 分割数
 * @param mode 編集モード
 * @returns 成功したか
 */
export function applyNameRangeCells(
  label: NameRange,
  selection: ReadonlySet<CellKey>,
  division: Division,
  mode: NameRangeMode,
): boolean {
  if (!selection.size) {
    return false;
  }
  const previous = bounds(label.cells);
  const at = position(label.label, division);
  label.cells = [...selection];
  const next = bounds(label.cells);
  label.label = point(at.x + next.x - previous.x, at.y + next.y - previous.y, division);
  return true;
}

/**
 * 操作に応じて名称範囲または名称位置を更新する。
 * @param initial 操作前の範囲
 * @param mode 操作の種類
 * @param at 操作位置
 * @param start 開始位置
 * @param grid 寸法と分割数
 * @param targetMode 編集モード
 * @returns 変更後の範囲
 */
export function transformNameRange(
  initial: NameRange,
  mode: 'move' | 'resize' | 'label',
  at: Cell,
  start: Cell,
  grid: Pick<MapDocument, 'cols' | 'rows' | 'division'>,
  targetMode: NameRangeMode,
): NameRange {
  if (mode === 'move') {
    return moveNameRange(initial, { x: at.x - start.x, y: at.y - start.y }, grid, targetMode !== 'world');
  }
  if (mode === 'resize') {
    return resizeNameRange(initial, at);
  }
  const p = position(initial.label, grid.division);
  const limit = targetMode === 'floorplan' ? 0.5 : 1;
  const x = Math.max(0, Math.min(grid.cols * grid.division - limit, p.x + at.x - start.x));
  const y = Math.max(0, Math.min(grid.rows * grid.division - limit, p.y + at.y - start.y));
  return { ...initial, label: point(x, y, grid.division) };
}

/**
 * モードに応じた名称範囲の中心位置を返す。
 * @param cells 範囲セル
 * @param division 分割数
 * @param mode 編集モード
 * @returns 名称位置
 */
export function nameRangeCenter(cells: CellKey[], division: Division, mode: NameRangeMode): NameRange['label'] {
  return center(cells, division);
}

/**
 * 共通の設定画面で名称範囲を作成または編集する。
 * @param dialog 入力画面
 * @param mode 編集モード
 * @param palettes 対象モードのパレット
 * @param cells 範囲セル
 * @param division 分割数
 * @param existing 既存の名称範囲
 * @param title 画面タイトル
 * @returns 変更後の範囲、取消ならnull
 */
export async function editNameRange(
  dialog: InputDialog,
  mode: NameRangeMode,
  palettes: PaletteColor[],
  cells: CellKey[],
  division: Division,
  existing?: NameRange,
  title = '名称範囲を設定',
): Promise<NameRange | null> {
  const scope: PaletteScope = mode === 'floorplan' ? 'floorplan' : 'map';
  const doc: Pick<MapDocument, 'palettes'> = { palettes: { map: palettes, floorplan: palettes } };
  const minimum = mode === 'floorplan' ? MIN_FONT_SIZE.floorplan : MIN_FONT_SIZE.map;
  const defaultSize = mode === 'floorplan' ? DEFAULT_FONT_SIZE.floorplan : DEFAULT_FONT_SIZE.map;
  const appearance = rangeAppearanceFields(existing, doc, scope);
  const fields = nameSettingsFields(existing?.name ?? '', {
    subtitle: existing?.subtitle ?? '',
    writing: existing?.writing,
    size: { minimum, value: existing?.fontSize ?? defaultSize },
    section: '名称範囲',
    display: appearance.filter(
      /**
       * 色以外の表示設定を取得する。
       * @param field 入力項目
       * @returns 表示設定か
       */
      field => field.id === 'showRange' || field.id === 'translucent',
    ),
  });
  if (!existing) {
    fields.push(
      ...appearance.filter(
        /**
         * 初回の色を選べるようにする。
         * @param field 項目
         * @returns 色項目か
         */
        field => field.type === 'palette',
      ),
    );
  }
  const values = await dialog.open(title, fields);
  if (!values) {
    return null;
  }
  const name = values.name.trim();
  if (!name) {
    throw new Error('名称を入力してください。');
  }
  return {
    ...existing,
    ...rangeAppearanceValues(
      { ...values, paletteId: values.paletteId ?? existing?.paletteId ?? 'standard' },
      doc,
      scope,
    ),
    ...(existing ? { paletteId: existing.paletteId, fillColor: existing.fillColor } : {}),
    writing: selectedWriting(values.writing),
    id: existing?.id ?? crypto.randomUUID(),
    name,
    cells: [...cells],
    fontSize: Number(values.size),
    label: existing?.label ?? nameRangeCenter(cells, division, mode),
  };
}

/**
 * 名称範囲の文字サイズを設定する。
 * @param dialog 入力画面
 * @param mode 編集モード
 * @param label 対象範囲
 * @returns サイズ、取消ならnull
 */
export async function editNameRangeFont(
  dialog: InputDialog,
  mode: NameRangeMode,
  label: NameRange,
): Promise<number | null> {
  const minimum = mode === 'floorplan' ? MIN_FONT_SIZE.floorplan : MIN_FONT_SIZE.map;
  const values = await dialog.open('フォントサイズ', [
    {
      id: 'size',
      label: `フォントサイズ（${minimum}〜72）`,
      type: 'number',
      value: String(label.fontSize),
      min: minimum,
      max: 72,
    },
  ]);
  return values ? Number(values.size) : null;
}
