import { type ExportContent, contentKeys, contentLabels, emptyContent } from './content.ts';
import { visibleGridDivision } from '../canvas/metrics.ts';
import { type Field, InputDialog } from '../../components/dialog.ts';
import { WaInput, type WaNumberInput, labelInput } from '../../components/themed-input.ts';
import { themedButton } from '../../components/themed-button.ts';
import { download } from '../persistence/files.ts';
import { CENTER_SIZES, exportBase, exportFrame, type ExportMode, type ExportView, type FrameRequest } from './frame.ts';

const whole = '全体の概観';
const visible = '現在の表示範囲';
const centered = '選択物を中央';

let contentDialog: InputDialog | undefined;
const browserContent = emptyContent();

/**
 * 出力範囲と保存先を選ぶ。
 * @param dialog 入力画面
 * @param mode モード
 * @param doc 図面寸法
 * @param view 現在の表示
 * @param names ワールドから現在地までの名称
 * @param floor 表示階番号
 * @returns 確定した描画・保存条件または取消
 */
export async function exportOptions(
  dialog: InputDialog,
  mode: ExportMode,
  doc: { cols: number; rows: number; division?: number },
  view: ExportView,
  names: [string, ...string[]],
  floor = 1,
) {
  const today = new Date();
  const date = [
    today.getFullYear(),
    String(today.getMonth() + 1).padStart(2, '0'),
    String(today.getDate()).padStart(2, '0'),
  ].join('-');
  const pngName = [date, ...names].join('_').replace(/[\\/:*?"<>|]/g, '_') + '.png';
  const modes = [whole, visible, centered];
  const maxPercent = mode === 'world' ? 400 : 300;
  const fields: Field[] = [
    {
      id: 'mode',
      label: '出力方法',
      type: 'select',
      value: whole,
      options: modes,
      disabledOptions: view.center ? [] : [centered],
    },
  ];
  fields.push(
    {
      id: 'size',
      label: '周辺範囲',
      type: 'select',
      options: Object.keys(CENTER_SIZES[mode]),
      value: '近傍',
      showWhen: { id: 'mode', value: centered },
    },
    { id: 'zoom', label: '倍率（%）', type: 'number', min: 0.2, max: maxPercent, step: 0.01, value: '100' },
  );
  const keys = contentKeys(mode, floor);
  const remembered = (await window.desktop?.pngContent?.()) ?? browserContent;
  const content = emptyContent();
  const result = document.createElement('output');
  const base = exportBase(mode);
  // 別の図面や階でしか使えない項目は、保持したまま今回の描画から除く。
  for (const key of keys) {
    content[key] = remembered[key] ?? false;
  }
  // 表示範囲の初期値では、入力欄の丸めで元画像の画素寸法を変えない。
  const viewPercent = Number(((100 * view.scale) / base).toFixed(2));
  let previous = whole;
  /**
   * 独立したダイアログで確定した内容だけを適用する。
   * @param なし
   * @returns 設定完了
   */
  async function configure(): Promise<void> {
    contentDialog ??= new InputDialog();
    const settings = await contentDialog.open(
      '出力内容を設定',
      keys.map(
        /**
         * 使用できる項目をスイッチにする。
         * @param id 項目
         * @returns 入力定義
         */
        id => ({
          id,
          type: 'switch',
          label: mode === 'floorplan' && id === 'includeFacilityNames' ? '駅名' : contentLabels[id],
          value: String(content[id]),
        }),
      ),
    );
    if (!settings) {
      return;
    }
    const changes: Partial<ExportContent> = {};
    for (const key of keys) {
      changes[key] = settings[key] === 'true';
    }
    Object.assign(content, changes);
    destination.dispatchEvent(new Event('input', { bubbles: true }));
    if (window.desktop?.pngContent) {
      await window.desktop.pngContent(changes);
    } else {
      Object.assign(browserContent, changes);
    }
  }
  let target: { path: string; token: string } | null = null;
  const chooser = window.desktop?.chooseExportTarget;
  const destination = document.createElement('div');
  const path = new WaInput();
  /**
   * 入力から出力範囲を検証する。
   * @param values 現在の値
   * @returns 描画条件
   */
  function frameFor(values: Record<string, string>) {
    let request: FrameRequest = { kind: 'whole' };
    if (values.mode === visible) {
      request = { kind: 'view', view };
    }
    const percent = Number(values.zoom);
    const zoom = values.mode === visible && percent === viewPercent ? view.scale / base : percent / 100;
    if (!Number.isFinite(percent) || percent < 0.2 || percent > maxPercent) {
      throw new Error('倍率が範囲外です。');
    }
    if (values.mode === centered && view.center) {
      request = { kind: 'center', center: view.center, size: values.size as keyof typeof CENTER_SIZES.world, zoom };
    }
    return exportFrame(mode, doc, request, { ...content, zoom });
  }
  /**
   * 出力条件を検証して保存先を表示する。
   * @param values フォーム値
   * @param form 入力画面
   * @returns 補足表示
   */
  function sync(values: Record<string, string>, form: HTMLFormElement): string {
    if (previous !== values.mode) {
      previous = values.mode;
      values.zoom = previous === visible ? String(viewPercent) : '100';
      form.querySelector<WaNumberInput>('wa-number-input[name=zoom]')!.value = values.zoom;
    }
    const value = chooser ? (target?.path ?? '') : pngName;
    if (path.value !== value) {
      path.value = value;
      path.title = value;
      void path.updateComplete.then(
        /**
         * 長いパスではファイル名側を表示する。
         * @param なし
         * @returns なし
         */
        () => {
          path.input.scrollLeft = path.input.scrollWidth;
        },
      );
    }
    const submit = destination
      .closest('form')
      ?.querySelector<ReturnType<typeof themedButton>>('.dialog-actions wa-button:last-of-type');
    let issue = '';
    try {
      const frame = frameFor(values);
      const division = content.includeGrid ? visibleGridDivision(frame.scale, doc.division ?? 1) : 0;
      const grid = division > 1 ? '基準線と分割線' : division ? '基準線のみ' : 'なし';
      result.textContent = `出力サイズ　${frame.pixels.width} × ${frame.pixels.height} px\n実際の倍率　${Number(((frame.scale / base) * 100).toFixed(4))}%\n方眼　${grid}`;
    } catch (error) {
      result.textContent = '';
      issue = (error as Error).message;
    }
    const blocked = Boolean(issue || (chooser && !target));
    if (submit) {
      submit.disabled = blocked;
    }
    const nativeSubmit = destination.closest('form')?.querySelector<HTMLButtonElement>('button[type=submit]');
    if (nativeSubmit) {
      nativeSubmit.disabled = blocked;
    }
    return issue;
  }
  /**
   * システムの保存先を選択する。
   * @param なし
   * @returns 完了
   */
  async function choose(): Promise<void> {
    const chosen = await chooser!(pngName);
    if (chosen) {
      target = chosen;
    }
    destination.dispatchEvent(new Event('input', { bubbles: true }));
  }
  /**
   * 保存先欄を表示する。
   * @param なし
   * @returns 保存先欄
   */
  function controls(): HTMLElement {
    destination.className = 'export-destination';
    path.label = chooser ? '保存先' : '保存ファイル名';
    path.readonly = true;
    path.placeholder = '未選択';
    labelInput(path, path.label);
    destination.append(path);
    if (chooser) {
      destination.append(themedButton('参照…', choose));
    }
    const group = document.createElement('div');
    group.className = 'export-settings';
    group.append(themedButton('出力内容を設定', configure), result, destination);
    return group;
  }
  const values = await dialog.open('PNG出力', fields, '', sync, '確定', controls);
  if (!values || (chooser && !target)) {
    return null;
  }
  /**
   * 選択済みの保存先へ書く。
   * @param blob 出力データ
   * @returns 保存完了
   */
  async function save(blob: Blob): Promise<boolean> {
    if (target && window.desktop) {
      return window.desktop.saveFile(new Uint8Array(await blob.arrayBuffer()), pngName, 'png', undefined, target.token);
    }
    return download(blob, pngName);
  }
  return { frame: frameFor(values), content, save };
}
