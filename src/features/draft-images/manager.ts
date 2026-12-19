import WaCheckbox from '@awesome.me/webawesome/dist/components/checkbox/checkbox.js';
import { themedButton } from '../../components/themed-button.ts';
import { InputDialog } from '../../components/dialog.ts';

let confirmation: InputDialog | undefined;

/** Mac内の登録だけを一覧表示し、選択した登録を削除する。@param draftIds 現在の作品にある画像ID @returns 完了 */
export async function manageDrafts(draftIds:()=>Set<string>):Promise<void> {
  const request=window.desktop?.draftImages;
  if (!request) return;
  const dialog=document.createElement('dialog');
  dialog.className='draft-manager';
  dialog.setAttribute('aria-label','下書き画像の管理');
  dialog.innerHTML=`<h2>下書き画像の管理</h2><div class="draft-table"><table>
    <thead><tr><th>画像ファイルのパス</th><th>最終使用日</th><th>参照状態</th><th>現在の作品</th></tr></thead>
    <tbody></tbody></table></div><p role="status"></p><div class="dialog-actions"></div>`;
  const body=dialog.querySelector('tbody')!, status=dialog.querySelector('p')!;
  const selected=themedButton('選択した登録を削除',remove.bind(null,false)), all=themedButton('すべての登録を削除',remove.bind(null,true));
  dialog.querySelector('.dialog-actions')!.append(selected,all,themedButton('閉じる',dialog.close.bind(dialog)));
  document.body.append(dialog);
  dialog.onclose=dialog.remove.bind(dialog);
  dialog.showModal();
  await refresh();

  /** 同じパスでも登録ごとに削除対象を取得する。@param every 全件を対象にするか @returns 登録IDの一覧 */
  function registrationIds(every:boolean):string[] {
    const ids:string[]=[];
    for (const check of body.querySelectorAll<WaCheckbox>('wa-checkbox')) {
      if (check.value && (every || check.checked)) ids.push(check.value);
    }
    return ids;
  }
  /** 選択を解除したときも件数と削除ボタンを同期する。@param なし @returns なし */
  function updateSelection():void {
    const count=registrationIds(false).length;
    selected.disabled=count===0;
    status.textContent='登録 '+body.rows.length+'件'+(count?'　選択 '+count+'件':'');
  }
  /** 最新の対応表を再読込する。@param なし @returns 完了 */
  async function refresh():Promise<void> {
    selected.disabled=all.disabled=true;
    body.replaceChildren();
    try {
      const rows=await request!('list'), ids=draftIds();
      for (const item of rows) {
        const tr=body.insertRow(), check=new WaCheckbox(), path=document.createElement('bdi');
        check.size='small';
        check.value=item.id;
        path.title=item.imagePath;
        path.dir='ltr';
        path.textContent=item.imagePath;
        check.append(path);
        check.addEventListener('change',updateSelection);
        tr.insertCell().append(check);
        tr.insertCell().textContent=new Date(item.lastUsedAt).toLocaleDateString('ja-JP');
        tr.insertCell().textContent=item.available?'参照可能':'参照不可';
        tr.insertCell().textContent=ids.has(item.id)?'登録あり':'—';
      }
      all.disabled=!rows.length;
      status.textContent=rows.length?'登録 '+rows.length+'件':'登録なし';
    } catch {status.textContent='下書き画像の対応表を読み込めません。';}
  }
  /** 表示した登録だけを削除する。@param every 全件か @returns 完了 */
  async function remove(every:boolean):Promise<void> {
    const ids=registrationIds(every);
    if (!ids.length || !await (confirmation ??= new InputDialog()).open(every?'すべての登録を削除しますか？':'選択した登録を削除しますか？',[],
      ids.length+'件の登録を削除します。この登録を使うすべての作品で、画像が「参照不可」になります。元の画像ファイルは残ります。',undefined,'削除')) return;
    try {await request!('remove',ids);await refresh();}
    catch {status.textContent='登録を削除できませんでした。';}
  }
}
