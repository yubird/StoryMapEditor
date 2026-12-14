import type { InputDialog } from '../../components/dialog.ts';
import type { MapDocument } from '../../models/map.ts';
import type { FloorplanEditor } from '../../modes/floorplan/editor.ts';
import { drawBuildingNames } from '../floorplan/building-render.ts';
import { floorNumber } from '../floorplan/floors.ts';
import { drawFloorplan } from '../floorplan/render.ts';
import { renderPNG, type ExportView } from './frame.ts';
import { exportOptions } from './options.ts';
import { renderMapPNG } from './map-png.ts';

type Notify = (message: string, error?: boolean) => void;

/** 地域や間取りをPNGへ出力する。@param worldName 所属ワールド名 @param currentDocument 現在の地域を取得する処理 @param floorplan 間取りの状態 @param dialog 入力ダイアログ @param view 表示範囲 @param notify 通知処理 @returns 出力操作の完了 */
export async function exportEditorPNG(worldName: string, currentDocument: () => MapDocument, floorplan: FloorplanEditor, dialog: InputDialog, view: ExportView, notify: Notify): Promise<void> {
  const doc = currentDocument(), plan = floorplan.plan();
  const names: [string, ...string[]] = [worldName, doc.name];
  if (plan) names.push(floorplan.facility()!.name);
  const options = await exportOptions(dialog, plan ? 'floorplan' : 'region', plan ?? doc, view, names, plan?floorNumber(plan):1);
  if (!options) return;
  const frame = options.frame;
  const blob = plan ? await renderPNG(frame,
    /** 間取りを描く。@param ctx 描画先 @param scale 倍率 @param ox 原点X @param oy 原点Y @returns なし */
    (ctx,scale,ox,oy) => {
      drawFloorplan(ctx,plan,scale,ox,oy,options.content,undefined,undefined,undefined,floorplan.connections());
      if (options.content.includeBuildingNames) drawBuildingNames(ctx,floorplan.facility()!.floorplan!,plan,scale,ox,oy);
    },
    { north: doc.north }) : await renderMapPNG(doc,frame,options.content);
  if (await options.save(blob)) notify('PNGを書き出しました。');
}
