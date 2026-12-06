import type { Field, InputDialog } from '../../components/dialog.ts';
import { WaInput, labelInput } from '../../components/themed-input.ts';
import { themedButton } from '../../components/themed-button.ts';
import { download } from '../persistence/files.ts';
import { CENTER_SIZES, exportFrame, type ExportMode, type ExportView, type FrameRequest } from './frame.ts';

const whole = '全体の概観', visible = '現在の表示範囲', centered = '選択物を中央';

/** 出力範囲と保存先を選ぶ。@param dialog 入力画面 @param mode モード @param doc 図面寸法 @param view 現在の表示 @param names ワールドから現在地までの名称 @returns 確定した描画・保存条件または取消 */
export async function exportOptions(dialog: InputDialog, mode: ExportMode, doc: {cols:number; rows:number}, view: ExportView, names: [string, ...string[]]) {
  const today = new Date();
  const date = [today.getFullYear(), String(today.getMonth() + 1).padStart(2, '0'), String(today.getDate()).padStart(2, '0')].join('-');
  const pngName = [date, ...names].join('_').replace(/[\\/:*?"<>|]/g, '_') + '.png';
  const modes = [whole, visible, centered];
  const fields: Field[] = [{ id: 'mode', label: '出力方法', type: 'select', value: whole, options: modes, disabledOptions: view.center ? [] : [centered] }];
  fields.push({ id:'size', label:'周辺範囲', type:'select', options:Object.keys(CENTER_SIZES[mode]), value:'近傍', showWhen:{id:'mode',value:centered} },
    { id:'zoom', label:'倍率（%）', type:'number', min:1, max:300, value:'100', showWhen:{id:'mode',value:centered} });
  fields.push({ id:'includeCompass', label:'コンパスを表示する', type:'switch', value:'false' });
  fields.push({ id:'includeSummary', label:'描画範囲の概要を含める', type:'switch', value:'false' });
  let target: {path:string; token:string} | null = null;
  const chooser = window.desktop?.chooseExportTarget;
  const destination = document.createElement('div'), path = new WaInput();
  /** 入力から出力範囲を検証する。@param values 現在の値 @returns 描画条件 */
  function frameFor(values: Record<string,string>) {
    let request: FrameRequest = { kind:'whole' };
    if (values.mode === visible) request = {kind:'view', view};
    if (values.mode === centered && view.center) request = {kind:'center', center:view.center,size:values.size as keyof typeof CENTER_SIZES.world,zoom:Number(values.zoom)/100};
    return exportFrame(mode, doc, request, { includeSummary: values.includeSummary === 'true', includeCompass: values.includeCompass === 'true' });
  }
  /** 出力条件を検証して保存先を表示する。@param values フォーム値 @returns 補足表示 */
  function sync(values: Record<string,string>): string {
    const value = chooser ? target?.path ?? '' : pngName;
    if (path.value !== value) {
      path.value = value;
      path.title = value;
      void path.updateComplete.then(/** 長いパスではファイル名側を表示する。@param なし @returns なし */ () => {
        path.input.scrollLeft = path.input.scrollWidth;
      });
    }
    const submit = destination.closest('form')?.querySelector<ReturnType<typeof themedButton>>('.dialog-actions wa-button:last-of-type');
    let issue = '';
    try { frameFor(values); } catch (error) { issue = (error as Error).message; }
    const blocked = Boolean(issue || (chooser && !target));
    if (submit) submit.disabled = blocked;
    const nativeSubmit = destination.closest('form')?.querySelector<HTMLButtonElement>('button[type=submit]');
    if (nativeSubmit) nativeSubmit.disabled = blocked;
    return issue;
  }
  /** システムの保存先を選択する。@param なし @returns 完了 */
  async function choose(): Promise<void> {
    const chosen = await chooser!(pngName);
    if (chosen) target = chosen;
    destination.dispatchEvent(new Event('input',{bubbles:true}));
  }
  /** 保存先欄を表示する。@param なし @returns 保存先欄 */
  function controls(): HTMLElement {
    destination.className = 'export-destination';
    path.label = chooser ? '保存先' : '保存ファイル名';
    path.readonly = true;
    path.placeholder = '未選択';
    labelInput(path, path.label);
    destination.append(path);
    if (chooser) destination.append(themedButton('参照…', choose));
    return destination;
  }
  const values = await dialog.open('PNG出力',fields,'',sync,'確定',controls);
  if (!values || (chooser && !target)) return null;
  /** 選択済みの保存先へ書く。@param blob 出力データ @returns 保存完了 */
  async function save(blob: Blob): Promise<boolean> {
    if (target && window.desktop) return window.desktop.saveFile(new Uint8Array(await blob.arrayBuffer()),pngName,'png',undefined,target.token);
    return download(blob,pngName);
  }
  return { frame:frameFor(values), save };
}
