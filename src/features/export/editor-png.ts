import type { InputDialog } from '../../components/dialog.ts';
import type { MapDocument } from '../../models/map.ts';
import type { FloorplanEditor } from '../../modes/floorplan/editor.ts';
import { CANVAS_METRICS, exportScale } from '../canvas/metrics.ts';
import { drawFloorplan } from '../floorplan/render.ts';
import { editSnapshot } from '../history/edit-snapshot.ts';
import { MAP_CELL_METERS } from '../map/limits.ts';
import { drawNorth } from '../map/orientation.ts';
import { download } from '../persistence/files.ts';
import { exportTiles, mapPNG, PNG_TILE_CELLS, validateExportArea } from './map-png.ts';
import { pngArchive, type ZipFile } from './zip.ts';

type Notify = (message: string, error?: boolean) => void;

/** 地域や間取りをPNGまたは分割ZIPへ出力する。@param currentDocument 現在の地域を取得する処理 @param floorplan 間取りの状態 @param dialog 入力ダイアログ @param notify 通知処理 @returns 出力操作の完了 */
export async function exportEditorPNG(currentDocument: () => MapDocument, floorplan: FloorplanEditor, dialog: InputDialog, notify: Notify): Promise<void> {
  const doc = currentDocument(), plan = floorplan.plan(), filename = `${doc.name}${plan ? `-${floorplan.facility()!.name}-${plan.level}` : ''}.png`; if (plan) {
    const canvas = document.createElement('canvas'), footer = CANVAS_METRICS.export.footerPx, scale = exportScale(plan.cols, plan.rows), height = Math.round(plan.rows * scale); canvas.width = Math.round(plan.cols * scale); canvas.height = height + footer;
    const ctx = canvas.getContext('2d')!; drawFloorplan(ctx, plan, scale, 0, 0, false, undefined, undefined, undefined, false, floorplan.connections()); ctx.fillStyle = '#fffef9'; ctx.fillRect(0, height, canvas.width, footer); drawNorth(ctx, doc.north, 16, height + footer / 2); canvas.toBlob(/** 一時キャンバスを解放して保存処理を呼ぶ。@param blob PNGデータ @returns なし */ (blob) => { canvas.width = 0; canvas.height = 0; void pngReady(filename, blob, notify); }, 'image/png'); return;
  }
  const values = await dialog.open('地域マップのPNG出力', [
    { id: 'mode', label: '出力方法', type: 'select', value: '全体の概観', options: ['全体の概観', '指定範囲の詳細', '全体を詳細PNGに分割（ZIP）'] },
    { id: 'x', label: '開始列（1から）', type: 'number', value: '1', min: 1, max: doc.cols, showWhen: { id: 'mode', value: '指定範囲の詳細' } },
    { id: 'y', label: '開始行（1から）', type: 'number', value: '1', min: 1, max: doc.rows, showWhen: { id: 'mode', value: '指定範囲の詳細' } },
    { id: 'width', label: '出力列数', type: 'number', value: String(Math.min(PNG_TILE_CELLS, doc.cols)), min: 1, max: PNG_TILE_CELLS, showWhen: { id: 'mode', value: '指定範囲の詳細' } },
    { id: 'height', label: '出力行数', type: 'number', value: String(Math.min(PNG_TILE_CELLS, doc.rows)), min: 1, max: PNG_TILE_CELLS, showWhen: { id: 'mode', value: '指定範囲の詳細' } },
  ], '概観は最大4096px。詳細は基準セル32px（4分割でも8px）を保持します。分割出力は120列×120行ごとのPNGと位置一覧をZIPにまとめます。');
  if (!values) return;
  const snapshot = editSnapshot(currentDocument()), area = values.mode === '指定範囲の詳細' ? { x: Number(values.x) - 1, y: Number(values.y) - 1, width: Number(values.width), height: Number(values.height) } : { x: 0, y: 0, width: snapshot.cols, height: snapshot.rows };
  validateExportArea(snapshot, area);
  if (values.mode !== '全体を詳細PNGに分割（ZIP）') { await pngReady(filename, await mapPNG(snapshot, area, values.mode === '指定範囲の詳細'), notify); return; }
  const files: ZipFile[] = [], manifest = []; let bytes = 0;
  for (const tile of exportTiles(area)) {
    notify(`詳細PNGを生成中：${files.length + 1} / ${Math.ceil(area.width / PNG_TILE_CELLS) * Math.ceil(area.height / PNG_TILE_CELLS)}`);
    const name = `map-col${tile.x + 1}-row${tile.y + 1}.png`, image = new Uint8Array(await (await mapPNG(snapshot, tile, true)).arrayBuffer());
    bytes += image.byteLength; if (bytes > 100 * 1024 * 1024) throw new Error('出力が100MBを超えました。指定範囲の詳細を使用してください。');
    files.push({ name, bytes: image }); manifest.push({ file: name, ...tile, cellMeters: MAP_CELL_METERS, pixelsPerCell: CANVAS_METRICS.baseCellPx });
  }
  files.push({ name: 'positions.json', bytes: new TextEncoder().encode(JSON.stringify(manifest, null, 2)) });
  if (await download(pngArchive(files), `${snapshot.name}-詳細PNG.zip`)) notify('詳細PNGと出力位置一覧をZIPへ書き出しました。');
}
/** PNG生成結果を保存する。@param filename 出力名 @param blob PNGデータ @param notify 通知処理 @returns 保存操作の完了 */
async function pngReady(filename: string, blob: Blob | null, notify: Notify): Promise<void> {
  try { if (blob) { if (await download(blob, filename)) notify('編集枠を除いたPNGを書き出しました。'); } else notify('PNGを書き出せませんでした。', true); }
  catch (error) { notify((error as Error).message, true); }
}
