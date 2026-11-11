import { WORLD_MAX, WORLD_MIN, WORLD_STANDARD_MAX, worldCreationError, type WorldDocument } from './model.ts';
import { WORLD_TRAVEL, travelTime } from './travel.ts';

/** ワールドの作成設定を入力する。@param なし @returns 設定、取消時はnull */
export function createWorldDialog(): Promise<WorldDocument | null> {
  const dialog = document.createElement('dialog'); dialog.className = 'world-create';
  dialog.innerHTML = `<form><h2>ワールドを作成</h2>
    <label>作品名<input name="name" aria-label="作品名" maxlength="300" required></label>
    <label>1セルの縮尺<select name="scale" aria-label="1セルの縮尺"><option value="2">2 km（地域間を細かく描く）</option><option value="4">4 km（複数地域を描く）</option><option value="8">8 km（広い範囲を描く）</option><option value="16">16 km（大陸規模を大まかに描く）</option></select></label>
    <label>列数<input name="cols" aria-label="列数" type="number" min="64" max="2048" step="1" value="256" required></label>
    <label>行数<input name="rows" aria-label="行数" type="number" min="64" max="2048" step="1" value="256" required></label>
    <label class="checkbox-field"><input name="wide" type="checkbox">広域ワールドを許可（最大4096セル）</label>
    <p class="dialog-note">広域ワールドは描画・編集・保存時の負荷が増大する可能性があります。</p>
    <p class="world-range" aria-live="polite"></p><h3>1セルの移動時間</h3>
    <table class="world-travel"><thead><tr><th>移動手段</th><th>速度</th><th>所要時間</th></tr></thead><tbody></tbody></table>
    <p class="dialog-note">休憩や地形・天候を含まない参考値です。世界観や状況によって変わります。縮尺は作成後に変更できません。</p>
    <p class="world-error" role="alert"></p><div class="dialog-actions"><button type="button" data-cancel>キャンセル</button><button type="submit" class="primary">作成</button></div></form>`;
  document.body.append(dialog);
  const form = dialog.querySelector('form')!, name = form.elements.namedItem('name') as HTMLInputElement, cols = form.elements.namedItem('cols') as HTMLInputElement, rows = form.elements.namedItem('rows') as HTMLInputElement, scale = form.elements.namedItem('scale') as HTMLSelectElement, wide = form.elements.namedItem('wide') as HTMLInputElement;
  /** 入力値から上限、描画範囲と移動時間を更新する。@param なし @returns なし */
  function update(): void {
    const maximum = wide.checked ? WORLD_MAX : WORLD_STANDARD_MAX; cols.max = rows.max = String(maximum);
    const km = Number(scale.value), x = Number(cols.value), y = Number(rows.value);
    form.querySelector('.world-range')!.textContent = x >= WORLD_MIN && y >= WORLD_MIN ? `描画範囲：${x * km} km × ${y * km} km` : '列数・行数を入力してください。';
    const body = form.querySelector('tbody')!; body.replaceChildren();
    for (const item of WORLD_TRAVEL) { const row = document.createElement('tr'); for (const value of [item.name, `${item.speed} km/h`, travelTime(km, item.speed)]) { const cell = document.createElement('td'); cell.textContent = value; row.append(cell); } body.append(row); }
    form.querySelector('.world-error')!.textContent = '';
  }
  update(); form.addEventListener('input', update); form.addEventListener('change', update); dialog.showModal(); name.focus();
  return new Promise(/** 入力結果を受け取る。@param resolve 完了通知 @returns なし */ resolve => {
    /** ダイアログを閉じて結果を返す。@param result 作成結果 @returns なし */
    function finish(result: WorldDocument | null): void { dialog.close(); dialog.remove(); resolve(result); }
    form.addEventListener('submit', /** 検証して作成する。@param event 送信イベント @returns なし */ event => {
      event.preventDefault(); const x = Number(cols.value), y = Number(rows.value), km = Number(scale.value), error = worldCreationError(name.value, x, y, km, wide.checked);
      if (error) { form.querySelector('.world-error')!.textContent = error; return; }
      finish({ name: name.value.trim(), cols: x, rows: y, cellKilometers: km as WorldDocument['cellKilometers'], wideWorldApproved: wide.checked, north: 'top' });
    });
    form.querySelector('[data-cancel]')!.addEventListener('click', /** 作成を取り消す。@param なし @returns なし */ () => finish(null));
    dialog.addEventListener('cancel', /** Escapeで取り消す。@param event キャンセルイベント @returns なし */ event => { event.preventDefault(); finish(null); });
  });
}
