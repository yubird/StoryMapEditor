import type { InputDialog } from '../../components/dialog.ts';
import { PRESET_LIMIT } from '../../models/presets.ts';
import { focusRendered } from '../../utils/element.ts';
import { presetSummary } from '../../components/inspector-details.ts';
import { movePresetRow, upsertById } from '../../utils/list.ts';
import type { MountPanel } from '../../app/extension-panels.ts';
import { PanelActions } from '../../components/panel-actions.ts';
import { labelButton, pressButton, themedButton } from '../../components/themed-button.ts';
import { WaInput, WaNumberInput, numberStepperIcons } from '../../components/themed-input.ts';
import {adjustSpeeds,walking,levels,type TravelMode as Preset} from './network.ts';

/** 移動手段設定の下書きを既存の拡張パネルに表示する。@param initial 作品内の移動手段 @param usages 図面別の使用件数。未検証ならnull @param confirmation 使用箇所の確認画面 @param readOnly 閲覧専用か @param save 確定する処理 @param mount パネルの取り付け先 @returns 閉じるまでの処理 */
export async function openTravelModes(initial: Preset[], usages: (id: string) => string[] | null, confirmation: InputDialog, readOnly: boolean, save: (next: Preset[]) => void, mount: MountPanel): Promise<void> {
  let presets=initial;
  const dialog = document.createElement('dialog'), form = document.createElement('form');
  dialog.className = 'fixture-preset-editor'; dialog.setAttribute('aria-label','移動手段設定'); dialog.append(form);
  let draft = structuredClone(presets), index = 0;
  let item: Preset | null = null;
  const approved = new Map<string, string>();
  const status = document.createElement('p');
  status.className = 'dialog-note';
  status.setAttribute('role', 'status');
  const actions = new PanelActions(apply, reset);

  /** 参照先の確認を行い、下書き中に使用件数が変わった場合には再確認する。
   * @param mode 削除するプリセット
   * @returns 削除できるか
   */
  async function approve(mode: Preset): Promise<boolean> {
    const places = usages(mode.id);
    if (places === null) {
      status.textContent = 'すべての地域の検証が完了するまで、移動手段は削除できません。';
      return false;
    }
    const summary = places.join('\n');
    if (summary && approved.get(mode.id) !== summary) {
      const message = `「${mode.name}」を削除すると、次のルートの移動手段が「徒歩」に変わります。速度比率は維持されます。\n\n${summary}`;
      if (!await confirmation.open('使用中の移動手段を削除', [], message, undefined, '削除')) return false;
    }
    approved.set(mode.id, summary);
    return true;
  }
  /** 個別編集に未確定の変更があるか確認する。@param なし @returns 差分があるか */
  function itemDirty() { return !!item && JSON.stringify(item) !== JSON.stringify(draft[index]); }
  /** 一覧と個別編集の変更を確認する。@param なし @returns 差分があるか */
  function dirty() { return itemDirty() || JSON.stringify(draft) !== JSON.stringify(presets); }
  /** 現在のモードの確定・取消を更新する。@param なし @returns なし */
  function refresh() { actions.update(item ? itemDirty() : dirty(), false, !!item); }
  /** 個別編集または一覧の変更を保存する。@param なし @returns 完了 */
  async function apply() {
    if (!form.reportValidity()) return;
    if (item) {
      const value = {...item, name: item.name.trim()};
      const next = upsertById(presets, value);
      presets=next;
      save(next);
      draft = upsertById(draft, value);
      index = draft.indexOf(value);
      item = null;
    } else {
      for (const mode of presets) {
        if (approved.has(mode.id) && !await approve(mode)) return;
      }
      approved.clear();
      const next = structuredClone(draft);
      presets=next;
      save(next);
    }
    render();
  }
  /** 表示中のモードの変更だけを取り消す。@param なし @returns なし */
  function reset() {
    if (item) item = null;
    else { approved.clear(); draft = structuredClone(presets); index = 0; }
    render();
  }
  /** 現在行を選択する。@param i 行番号 @returns なし */
  function select(i: number) {
    index = i;
    render();
    void focusRendered(form.querySelector<ReturnType<typeof themedButton>>('.fixture-preset-name[aria-pressed=true]'));
  }
  /** 選択した移動手段の編集を開始する。@param なし @returns なし */
  function edit() { item = structuredClone(draft[index]); render(); }
  /** 一覧へ追加する移動手段の編集を開始する。@param なし @returns なし */
  function add() {
    item = {...structuredClone(walking),id:crypto.randomUUID(),name:'新しい移動手段'};
    render();
  }
  /** 削除を確認し、まず一覧の下書きからのみ外す。@param i 削除する行 @returns 完了 */
  async function remove(i: number) {
    if (!i || item || readOnly || !await approve(draft[i])) return;
    draft.splice(i,1);
    index = index === i ? 0 : index - Number(i < index);
    render();
  }
  /** 行の順序を変更して選択を維持する。@param i 元の行 @param delta 移動量 @returns なし */
  function move(i: number, delta: -1 | 1) {
    const selected = draft[index];
    if (!movePresetRow(draft, i, delta)) return;
    index = draft.indexOf(selected);
    render();
  }
  /** 一覧と選択中のフォームを表示する。@param なし @returns なし */
  function render() {
    const heading = document.createElement('h2'); heading.textContent='移動手段設定';
    const list = document.createElement('div'); list.className='fixture-preset-list';

    for (const [i,preset] of draft.entries()) {
      const button=themedButton(preset.name,select.bind(null,i)); button.className='fixture-preset-name';
      button.disabled = !!item; pressButton(button, i === index && (!item || item.id === preset.id)); const row=document.createElement('div'); row.className='fixture-preset-row'; row.append(button);
      if (i && !readOnly) {
        const up=themedButton('↑',move.bind(null,i,-1)), down=themedButton('↓',move.bind(null,i,1)), del=themedButton('×',remove.bind(null,i));
        labelButton(up,preset.name+'を上へ'); labelButton(down,preset.name+'を下へ'); labelButton(del,preset.name+'を削除');
        up.disabled=!!item || i===1; down.disabled=!!item || i===draft.length-1; del.disabled=!!item; row.append(up,down,del);
      }
      list.append(row);
    }
    const current=item ?? draft[index];
    const group = document.createElement('div'); group.className = 'panel-list-group'; group.append(list);
    if (!readOnly) { const plus=themedButton('追加する',add); plus.disabled=!!item || presets.length >= PRESET_LIMIT; group.append(plus); }
    const detail=document.createElement('section'); detail.className='fixture-preset-detail light-preset-fields';
    if (item) detail.append(...fields(item));
    else {
      detail.append(presetSummary([['名称',current.name],['低速',current.speeds[0]+' km/h'],['標準',current.speeds[1]+' km/h'],['高速',current.speeds[2]+' km/h']]));
      if (!readOnly) {
        const button = themedButton('編集', edit);
        button.disabled = index === 0;
        detail.append(button);
      }
    }
    status.textContent = '';
    form.replaceChildren(heading,group,detail,status); if (!readOnly) form.append(actions.element); refresh();
  }
  /** 個別編集用の入力欄を作る。@param current 編集中の移動手段 @returns 入力欄 */
  function fields(current: Preset): HTMLElement[] {
    const name=new WaInput(); name.label='プリセット名'; name.value=current.name; name.required=true; name.maxlength=300;
    name.addEventListener('input',/** 名称の下書きを更新する。@param なし @returns なし */ () => {
      current.name=name.value ?? ''; name.setCustomValidity(current.name.trim() ? '' : '名称を入力してください。'); refresh();
    });
    const inputs:WaNumberInput[]=[];
    for(const [i,label] of levels.entries()){
      const speed=new WaNumberInput();
      inputs.push(speed);
      speed.label=label+'（km/h）';speed.value=String(current.speeds[i]);speed.min=(i+1)/10;speed.step=0.1;speed.required=true;
      numberStepperIcons(speed);
      // 複数桁の入力途中の数値を次の差分の基準にしない。
      let before:number[]|undefined;
      /** 増減操作と直接入力を反映する。@param commit 入力欄自身にも下限補正を反映するか @returns なし */
      function sync(commit:boolean){
        before??=current.speeds;
        const next=adjustSpeeds(before,i,Number(speed.value));
        speed.setCustomValidity(next||!speed.value?'':'速度は正の数を0.1 km/h刻みで指定してください。');
        current.speeds=next??before;
        for(const [j,field] of inputs.entries()){
          if(j===i&&(!commit||!next))continue;
          field.value=String(current.speeds[j]);
          field.setCustomValidity('');
        }
        if(commit)before=undefined;
        refresh();
      }
      speed.addEventListener('input',sync.bind(null,false));
      speed.addEventListener('change',sync.bind(null,true));
    }
    return [name,...inputs];
  }
  render();
  await new Promise<void>(/** パネルの終了を待つ。@param resolve 終了処理 @returns なし */ resolve => {
    mount({element:dialog,dirty,discard:resolve}); dialog.show();
  });
}
