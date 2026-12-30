/**
 * @file ワールドの新規作成と地形生成時の寸法見直しに共通の入力を扱う。
 * @see [ワールド](../../../docs/specs/L5/editor.world.md)
 * @see [ワールド地形生成](../../../docs/specs/L5/editor.world-terrain.md)
 */
import { showTerrain, type PrepareTerrain, type TerrainDraft } from './terrain/screen.ts';
import { themedButton } from '../../components/themed-button.ts';
import { labelInput, numberStepperIcons, WaInput, WaNumberInput } from '../../components/themed-input.ts';
import { mountDropdown } from '../../components/themed-dropdown.ts';
import { themedSwitch } from '../../components/themed-switch.ts';
import { WORLD_MAX, WORLD_MIN, WORLD_STANDARD_MAX, worldCreationError, type WorldDocument } from './model.ts';
import { WORLD_INITIAL_SIZE, WORLD_SCALES } from '../../modes/world/config.ts';
import { WORLD_TRAVEL, travelTime } from './travel.ts';

/**
 * ワールドの作成設定を入力する。
 * @param prepare 生成した作品の組み立て
 * @returns 設定と生成時の作品、取消時はnull
 */
export async function createWorldDialog<T>(
  prepare: PrepareTerrain<T>,
): Promise<{ world: WorldDocument; prepared?: T } | null> {
  let initial: WorldDocument | undefined;
  const draft: TerrainDraft = {};
  for (;;) {
    const choice = await promptWorld(initial);
    if (!choice || !choice.generate) {
      return choice ? { world: choice.world } : null;
    }
    const result = await showTerrain(choice.world, draft, resizeWorld, prepare);
    if ('prepared' in result) {
      return result;
    }
    initial = result.world;
  }
}

/**
 * 縮尺と図面寸法の変更案を受け取る。
 * @param world 現在の設定
 * @returns 新しい設定、取消時はnull
 */
async function resizeWorld(world: WorldDocument): Promise<WorldDocument | null> {
  return (await promptWorld(world, true))?.world ?? null;
}

/**
 * 新規作成または寸法変更の入力を検証する。
 * @param initial 復元する設定
 * @param resize 寸法だけを変更するか
 * @returns 操作と入力結果
 */
function promptWorld(
  initial?: WorldDocument,
  resize = false,
): Promise<{ world: WorldDocument; generate: boolean } | null> {
  const descriptions: Record<WorldDocument['cellKilometers'], string> = {
    1: '近隣の地域を詳しく描く',
    2: '地域間を細かく描く',
    4: '複数地域を描く',
    8: '広い範囲を描く',
    16: '大陸規模を大まかに描く',
  };
  const dialog = document.createElement('dialog');
  dialog.className = 'world-create';
  dialog.setAttribute('aria-labelledby', 'world-input-title');
  dialog.innerHTML = `<form><h2 id="world-input-title">${resize ? '縮尺とセル数' : 'ワールドを作成'}</h2>
    <div class="dialog-input-field"><wa-input name="name" label="作品名" maxlength="300" required></wa-input></div>
    <label>1セルの縮尺<select name="scale" aria-label="1セルの縮尺"></select></label>
    <div class="dialog-input-field"><wa-number-input name="cols" label="列数" min="${WORLD_MIN}" max="${WORLD_STANDARD_MAX}" step="1" value="${WORLD_INITIAL_SIZE}" required></wa-number-input></div>
    <div class="dialog-input-field"><wa-number-input name="rows" label="行数" min="${WORLD_MIN}" max="${WORLD_STANDARD_MAX}" step="1" value="${WORLD_INITIAL_SIZE}" required></wa-number-input></div>
    <div class="dialog-switch-field"></div>
    <p class="dialog-note">広域ワールドは描画・編集・保存時の負荷が増大する可能性があります。</p>
    <p class="world-range" aria-live="polite"></p><h3 class="section-heading">1セルの移動時間</h3>
    <table class="world-travel"><thead><tr><th>移動手段</th><th>速度</th><th>所要時間</th></tr></thead><tbody></tbody></table>
    <p class="dialog-note">休憩や地形・天候を含まない参考値です。世界観や状況によって変わります。縮尺は作成後に変更できません。</p>
    <p class="world-error" role="alert"></p><div class="dialog-actions"></div></form>`;
  document.body.append(dialog);
  const form = dialog.querySelector('form')!;
  const name = form.querySelector<WaInput>('[name=name]')!;
  const cols = form.querySelector<WaNumberInput>('[name=cols]')!;
  const rows = form.querySelector<WaNumberInput>('[name=rows]')!;
  const scale = form.querySelector<HTMLSelectElement>('[name=scale]')!;
  if (initial) {
    name.value = initial.name;
    cols.value = String(initial.cols);
    rows.value = String(initial.rows);
  }
  if (resize && initial) {
    name.parentElement!.hidden = true;
    const previous = document.createElement('p');
    previous.textContent =
      '変更前の描画範囲：' +
      initial.cols * initial.cellKilometers +
      ' km × ' +
      initial.rows * initial.cellKilometers +
      ' km';
    form.querySelector('.world-range')!.before(previous);
  }
  labelInput(name, '作品名');
  labelInput(cols, '列数');
  labelInput(rows, '行数');
  numberStepperIcons(cols);
  numberStepperIcons(rows);
  for (const km of WORLD_SCALES) {
    scale.add(
      new Option(
        String(km) + ' km（' + descriptions[km] + '）',
        String(km),
        km === 2,
        km === (initial?.cellKilometers ?? 2),
      ),
    );
  }
  mountDropdown(scale, '1セルの縮尺');
  const cancel = themedButton('キャンセル');
  const actions = form.querySelector('.dialog-actions')!;
  const generate = themedButton('地形を生成');
  if (!resize) {
    generate.classList.add('dialog-secondary');
    actions.append(generate);
  }
  const submitButton = themedButton(resize ? '再生成' : '作成', form.requestSubmit.bind(form), true);
  actions.append(cancel, submitButton);
  const terrainButton = resize ? submitButton : generate;
  const terrainLimit = '地形生成は列数・行数ともに' + WORLD_STANDARD_MAX + 'セルまでです。';
  const wide = themedSwitch(`広域ワールドを許可（最大${WORLD_MAX}セル）`, initial?.wideWorldApproved ?? false);
  form.querySelector('.dialog-switch-field')!.append(wide);
  /**
   * 入力値から上限、描画範囲と移動時間を更新する。
   * @param なし
   * @returns なし
   */
  function update(): void {
    const maximum = wide.checked ? WORLD_MAX : WORLD_STANDARD_MAX;
    if (cols.max !== maximum) {
      cols.max = rows.max = maximum;
      for (const field of [cols, rows]) {
        void field.updateComplete.then(
          /**
           * 更新された上限で入力値を再検証する。
           * @param なし
           * @returns なし
           */
          () => field.updateValidity(),
        );
      }
    }
    const km = Number(scale.value);
    const x = Number(cols.value);
    const y = Number(rows.value);
    form.querySelector('.world-range')!.textContent =
      x >= WORLD_MIN && y >= WORLD_MIN ? `描画範囲：${x * km} km × ${y * km} km` : '列数・行数を入力してください。';
    const body = form.querySelector('tbody')!;
    body.replaceChildren();
    for (const item of WORLD_TRAVEL) {
      const row = document.createElement('tr');
      for (const value of [item.name, `${item.speed} km/h`, travelTime(km, item.speed)]) {
        const cell = document.createElement('td');
        cell.textContent = value;
        row.append(cell);
      }
      body.append(row);
    }
    terrainButton.disabled = x > WORLD_STANDARD_MAX || y > WORLD_STANDARD_MAX;
    form.querySelector('.world-error')!.textContent = terrainButton.disabled && wide.checked ? terrainLimit : '';
  }
  update();
  form.addEventListener('input', update);
  form.addEventListener('change', update);
  dialog.showModal();
  void name.updateComplete.then(
    /**
     * 描画された名称欄へフォーカスを移す。
     * @param なし
     * @returns なし
     */
    () => {
      if (dialog.open) {
        if (resize) {
          form.querySelector<HTMLElement>('.dropdown-trigger')?.focus();
        } else if (initial) {
          generate.focus();
        } else {
          name.focus();
        }
      }
    },
  );
  return new Promise(
    /**
     * 入力結果を受け取る。
     * @param resolve 完了通知
     * @returns なし
     */
    resolve => {
      /**
       * ダイアログを閉じて結果を返す。
       * @param result 作成結果
       * @param generate 生成画面を使うか
       * @returns なし
       */
      function finish(result: WorldDocument | null, generate = false): void {
        dialog.close();
        dialog.remove();
        resolve(result ? { world: result, generate } : null);
      }
      /**
       * 検証した設定を選択した操作に渡す。
       * @param terrain 地形生成を開くか
       * @returns なし
       */
      function submit(terrain: boolean): void {
        if (!dialog.open || !form.reportValidity()) {
          return;
        }
        const x = Number(cols.value);
        const y = Number(rows.value);
        const km = Number(scale.value);
        const error = worldCreationError(name.value ?? '', x, y, km, wide.checked);
        if (error || (terrain && terrainButton.disabled)) {
          form.querySelector('.world-error')!.textContent = error || terrainLimit;
          return;
        }
        finish(
          {
            name: (name.value ?? '').trim(),
            cols: x,
            rows: y,
            cellKilometers: km as WorldDocument['cellKilometers'],
            wideWorldApproved: wide.checked,
            north: 'top',
          },
          terrain,
        );
      }
      generate.addEventListener(
        'click',
        /**
         * 専用画面で生成する。
         * @param なし
         * @returns なし
         */
        () => submit(true),
      );
      form.addEventListener(
        'submit',
        /**
         * 作成または再生成を確定する。
         * @param event 送信
         * @returns なし
         */
        event => {
          event.preventDefault();
          submit(resize);
        },
      );
      cancel.addEventListener(
        'click',
        /**
         * 作成を取り消す。
         * @param なし
         * @returns なし
         */
        () => finish(null),
      );
      dialog.addEventListener(
        'cancel',
        /**
         * Escapeで取り消す。
         * @param event キャンセルイベント
         * @returns なし
         */
        event => {
          event.preventDefault();
          finish(null);
        },
      );
    },
  );
}
