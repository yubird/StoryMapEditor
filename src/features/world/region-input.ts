/**
 * @file 通常編集と地形生成画面で地域の名称と寸法を入力する。
 * @see [ワールド](../../../docs/specs/L5/editor.world.md)
 * @see [ワールド地形生成](../../../docs/specs/L5/editor.world-terrain.md)
 */
import type { InputDialog } from '../../components/dialog.ts';
import { MAP_CELL_METERS, MAP_INITIAL_SIZE, MAP_MAX_SIZE, MAP_MIN_SIZE } from '../../modes/region/config.ts';

export interface RegionSettings {
  name: string;
  cols: number;
  rows: number;
}

/**
 * 空白地域の設定を受け取る。作品や候補には書き込まない。
 * @param dialog 入力用モーダル
 * @param initial 配置済みの地域を見直す場合の初期値
 * @returns 確定値、取消時はnull
 */
export async function promptRegion(dialog: InputDialog, initial?: RegionSettings): Promise<RegionSettings | null> {
  const values = await dialog.open(
    initial ? '地域の設定' : '地域を作成',
    [
      { id: 'name', label: '地域名', value: initial?.name ?? '新しい地域' },
      {
        id: 'cols',
        label: `列数（${MAP_MIN_SIZE}〜${MAP_MAX_SIZE}）`,
        value: String(initial?.cols ?? MAP_INITIAL_SIZE),
        type: 'number',
        min: MAP_MIN_SIZE,
        max: MAP_MAX_SIZE,
      },
      {
        id: 'rows',
        label: `行数（${MAP_MIN_SIZE}〜${MAP_MAX_SIZE}）`,
        value: String(initial?.rows ?? MAP_INITIAL_SIZE),
        type: 'number',
        min: MAP_MIN_SIZE,
        max: MAP_MAX_SIZE,
      },
    ],
    '',
    regionCreateNote,
    initial ? '確定' : '作成',
  );
  if (!values) {
    return null;
  }
  const name = values.name.trim();
  if (!name || name.length > 300) {
    throw new Error('地域名は1〜300文字で入力してください。');
  }
  return { name, cols: Number(values.cols), rows: Number(values.rows) };
}

/**
 * 地域作成ダイアログの入力値から描画範囲と縮尺の説明文を生成する。
 * @param values ダイアログの入力値
 * @returns 説明文
 */
function regionCreateNote(values: Record<string, string>): string {
  const cols = Number(values.cols);
  const rows = Number(values.rows);
  const valid =
    Number.isInteger(cols) &&
    Number.isInteger(rows) &&
    cols >= MAP_MIN_SIZE &&
    cols <= MAP_MAX_SIZE &&
    rows >= MAP_MIN_SIZE &&
    rows <= MAP_MAX_SIZE;
  const range = valid
    ? `描画範囲：${cols * MAP_CELL_METERS}m × ${rows * MAP_CELL_METERS}m`
    : `列数・行数は${MAP_MIN_SIZE}〜${MAP_MAX_SIZE}の整数で入力してください。`;
  return `${range}\n基準セルは${MAP_CELL_METERS}m固定。256セル=2.048km、512セル=4.096km、2048セル=16.384km。\n基準セルの縮尺は作成後に変更できません。`;
}
