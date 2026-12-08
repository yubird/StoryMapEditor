import type { MountPanel } from '../../app/extension-panels.ts';
import { PanelActions } from '../../components/panel-actions.ts';
import { themedButton } from '../../components/themed-button.ts';
import { mountDropdown } from '../../components/themed-dropdown.ts';
import { WaInput, WaNumberInput, numberStepperIcons } from '../../components/themed-input.ts';
import { ledBrightnessLabel, standard, surfaces, watts, type Preset, type Surface } from './model.ts';

/** 一覧から選ぶ入力欄を作る。@param name ラベル @param values 候補 @param value 選択値 @param locked 読み取り専用か @param labels 候補の表示名 @returns ラベルと入力 */
function choice(name: string, values: string[], value: string, locked: boolean, labels = values) {
  const label = document.createElement('label'), select = document.createElement('select');
  label.textContent = name;
  for (const [index, option] of values.entries()) select.add(new Option(labels[index],option));
  select.value = value; select.disabled = locked; select.setAttribute('aria-label',name);
  label.append(select); mountDropdown(select,name);
  return {label, select};
}

/** 光源プリセットの下書きを既存の拡張パネルに表示する。@param presets 作品内の一覧 @param readOnly 閲覧専用か @param save 確定する処理 @param mount パネルの取り付け先 @returns 閉じるまでの処理 */
export async function openLightPresets(presets: Preset[], readOnly: boolean, save: (next: Preset[]) => void, mount: MountPanel): Promise<void> {
  const dialog = document.createElement('dialog'), form = document.createElement('form');
  dialog.className = 'fixture-preset-editor'; dialog.setAttribute('aria-label','光源プリセット'); dialog.append(form);
  let draft = structuredClone(presets), index = 0;
  const actions = new PanelActions(apply, reset);
  /** 編集の有無を確認する。@param なし @returns 差分があるか */
  function dirty() { return JSON.stringify(draft) !== JSON.stringify(presets); }
  /** パネル確定可否を更新する。@param なし @returns なし */
  function refresh() { actions.update(dirty()); }
  /** 入力内容を共有一覧へ反映する。@param なし @returns なし */
  function apply() {
    if (!form.reportValidity()) return;
    for (const item of draft) item.name = item.name.trim();
    presets=structuredClone(draft); save(presets); render();
  }
  /** 下書きを取り消す。@param なし @returns なし */
  function reset() { draft = structuredClone(presets); index = 0; render(); }
  /** 現在行を選択する。@param i 行番号 @returns なし */
  function select(i: number) { if (!form.reportValidity()) return; index=i; render(); }
  /** 新規の設定行を追加する。@param なし @returns なし */
  function add() {
    if (!form.reportValidity() || draft.length >= 20) return;
    draft.push({...standard,id:crypto.randomUUID(),name:'新しい光源',height:150}); index=draft.length-1; render();
  }
  /** 選択したユーザー定義を削除する。@param なし @returns なし */
  function remove() { if (index>0) draft.splice(index,1); index=0; render(); }
  /** 一覧と選択中のフォームを表示する。@param なし @returns なし */
  function render() {
    const heading = document.createElement('h2'); heading.textContent='光源プリセット';
    const list = document.createElement('div'); list.className='fixture-preset-list';
    const buttons = [];
    for (const [i,preset] of draft.entries()) {
      const button=themedButton(preset.name,select.bind(null,i)); button.className='fixture-preset-name';
      button.setAttribute('aria-pressed',String(i===index)); list.append(button); buttons.push(button);
    }
    const current=draft[index], activeButton=buttons[index], locked=readOnly || index===0;
    const group = document.createElement('div'); group.className = 'panel-list-group'; group.append(list);
    if (!readOnly) { const plus=themedButton('追加する',add); plus.disabled=draft.length>=20; group.append(plus); }
    const detail=document.createElement('section'); detail.className='fixture-preset-detail light-preset-fields';
    const name=new WaInput(); name.label='プリセット名'; name.value=current.name; name.required=true; name.maxlength=300; name.disabled=locked;
    name.addEventListener('input',/** 名称の下書きを更新する。@param なし @returns なし */ () => {
      current.name=name.value ?? ''; name.setCustomValidity(current.name.trim() ? '' : '名称を入力してください。'); activeButton.textContent=name.value; refresh();
    });
    const surface=choice('設置面',[...surfaces],current.surface,locked);
    const power=choice('明るさの目安',watts.map(String),String(current.watts),locked,watts.map(ledBrightnessLabel));
    const height=new WaNumberInput(); height.label='高さ（cm）'; height.value=String(current.height ?? 150); height.min=10; height.max=current.surface==='壁・塀'?180:1000; height.step=10; height.required=true; height.disabled=locked; numberStepperIcons(height);
    height.addEventListener('input',/** 設置高を更新する。@param なし @returns なし */ () => { current.height=Number(height.value); refresh(); });
    surface.select.addEventListener('change',/** 設置面に合わせて入力欄を切り替える。@param なし @returns なし */ () => {
      current.surface=surface.select.value as Surface;
      if (current.surface==='天井') delete current.height;
      else current.height=Math.min(current.height ?? 150,current.surface==='壁・塀'?180:1000);
      render();
    });
    power.select.addEventListener('change',/** 明るさの目安を更新する。@param なし @returns なし */ () => { current.watts=Number(power.select.value); refresh(); });
    detail.append(name,surface.label); if (current.surface!=='天井') detail.append(height); detail.append(power.label);
    if (!locked) detail.append(themedButton('削除',remove));
    form.replaceChildren(heading,group,detail); if (!readOnly) form.append(actions.element); refresh();
  }
  render();
  await new Promise<void>(/** パネルの終了を待つ。@param resolve 終了処理 @returns なし */ resolve => {
    mount({element:dialog,dirty,discard:resolve}); dialog.show();
  });
}
