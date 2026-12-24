import WaCheckbox from '@awesome.me/webawesome/dist/components/checkbox/checkbox.js';
import { themedButton } from '../../components/themed-button.ts';
import { InputDialog } from '../../components/dialog.ts';
import type { DraftController } from './controller.ts';

export type CurrentDrafts = () => DraftController | undefined;
let confirmation: InputDialog | undefined;

/**
 * Mac内の登録だけを一覧表示し、選択した登録を削除する。
 * @param currentDrafts 現在の作品の下書き管理
 * @returns 完了
 */
export async function manageDrafts(currentDrafts: CurrentDrafts): Promise<void> {
  const request = window.desktop?.draftImages;
  if (!request) {
    return;
  }
  const dialog = document.createElement('dialog');
  dialog.className = 'draft-manager';
  dialog.setAttribute('aria-label', '下書き画像の管理');
  dialog.innerHTML = `<h2>下書き画像の管理</h2><div class="draft-table"><table>
    <thead><tr><th>画像ファイルのパス</th><th>最終使用日</th><th>参照状態</th><th>現在の作品</th></tr></thead>
    <tbody></tbody></table></div><p role="status"></p><div class="dialog-actions"></div>`;
  const body = dialog.querySelector('tbody')!;
  const status = dialog.querySelector('p')!;
  const selected = themedButton('選択した登録を削除', remove.bind(null, false));
  const all = themedButton('すべての登録を削除', remove.bind(null, true));
  dialog.querySelector('.dialog-actions')!.append(selected, all, themedButton('閉じる', dialog.close.bind(dialog)));
  document.body.append(dialog);
  let revision = 0;
  dialog.onclose =
    /**
     * 管理画面を閉じたら再確認を止める。
     * @param なし
     * @returns なし
     */
    () => {
      window.removeEventListener('focus', refresh);
      dialog.remove();
    };
  dialog.showModal();
  window.addEventListener('focus', refresh);
  await refresh();

  /**
   * 同じパスでも登録ごとに削除対象を取得する。
   * @param every 全件を対象にするか
   * @returns 登録IDの一覧
   */
  function registrationIds(every: boolean): string[] {
    const ids: string[] = [];
    for (const check of body.querySelectorAll<WaCheckbox>('wa-checkbox')) {
      if (check.value && (every || check.checked)) {
        ids.push(check.value);
      }
    }
    return ids;
  }
  /**
   * 選択を解除したときも件数と削除ボタンを同期する。
   * @param なし
   * @returns なし
   */
  function updateSelection(): void {
    const count = registrationIds(false).length;
    selected.disabled = count === 0;
    status.textContent = '登録 ' + body.rows.length + '件' + (count ? '　選択 ' + count + '件' : '');
  }
  /**
   * 最新の対応表を再読込する。
   * @param なし
   * @returns 完了
   */
  async function refresh(): Promise<void> {
    const token = ++revision;
    selected.disabled = all.disabled = true;
    try {
      const controller = currentDrafts();
      const rows = await (controller?.checkReferences(true) ?? request!('list'));
      if (!dialog.open || revision !== token) {
        return;
      }
      const ids = controller?.ids();
      const checked = new Set(registrationIds(false));
      body.replaceChildren();
      for (const item of rows) {
        const tr = body.insertRow();
        const check = new WaCheckbox();
        const path = document.createElement('bdi');
        check.size = 'small';
        check.value = item.id;
        check.checked = checked.has(item.id);
        path.title = item.imagePath;
        path.dir = 'ltr';
        path.textContent = item.imagePath;
        check.append(path);
        check.addEventListener('change', updateSelection);
        tr.insertCell().append(check);
        tr.insertCell().textContent = new Date(item.lastUsedAt).toLocaleDateString('ja-JP');
        tr.insertCell().textContent = item.available ? '参照可能' : '参照不可';
        tr.insertCell().textContent = ids?.has(item.id) ? '登録あり' : '—';
      }
      all.disabled = !rows.length;
      if (rows.length) {
        updateSelection();
      } else {
        status.textContent = '登録なし';
      }
    } catch {
      if (revision !== token) {
        return;
      }
      body.replaceChildren();
      status.textContent = '下書き画像の対応表を読み込めません。';
    }
  }
  /**
   * 表示した登録だけを削除する。
   * @param every 全件か
   * @returns 完了
   */
  async function remove(every: boolean): Promise<void> {
    const ids = registrationIds(every);
    if (
      !ids.length ||
      !(await (confirmation ??= new InputDialog()).open(
        every ? 'すべての登録を削除しますか？' : '選択した登録を削除しますか？',
        [],
        ids.length +
          '件の登録を削除します。この登録を使うすべての作品で、画像が「参照不可」になります。元の画像ファイルは残ります。',
        undefined,
        '削除',
      ))
    ) {
      return;
    }
    try {
      await request!('remove', ids);
      await refresh();
    } catch {
      status.textContent = '登録を削除できませんでした。';
    }
  }
}
