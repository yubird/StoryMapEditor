/**
 * @file 変換する作品と出力先を選び、変換状態と結果を表示する。
 * @see [StoryMapConverterの画面と操作制御](../../../docs/specs/L4/converter/converter.application.md)
 */
import { version } from '../../../package.json';
import { themedButton } from '../../components/themed-button.ts';
import { themedSwitch } from '../../components/themed-switch.ts';
import { mountDropdown, syncDropdown } from '../../components/themed-dropdown.ts';
import { WORLD_SCALES } from '../../features/world/limits.ts';
import {
  LATEST_FORMAT as latest,
  formatNumber,
  preview,
  type Summary,
  type Options,
} from '../../features/format-converter/world-scale.ts';
import type { Request, Result } from '../../features/format-converter/conversion.worker.ts';
import type { Repair } from '../../features/format-converter/repair.ts';
import './style.css';

declare global {
  interface Window {
    converter?: {
      open(): Promise<{ name: string; bytes: Uint8Array<ArrayBuffer> } | null>;
      save(bytes: Uint8Array<ArrayBuffer>, scale: number, version: string, repaired: boolean): Promise<string | null>;
    };
  }
}

/**
 * 画面の固定要素を得る。
 * @param id 要素ID
 * @returns 要素
 */
function element(id: string): HTMLElement {
  return document.getElementById(id)!;
}
const dialog = document.querySelector('dialog')!;
const file = element('file') as HTMLInputElement;
const scale = element('scale') as HTMLSelectElement;
const open = themedButton('作品を開く', choose);
const run = themedButton('実行', execute, true);
const back = themedButton('戻る', leaveRepair);
const migrate = themedSwitch('最新バージョン（v' + latest + '）に変換', true);
const check = themedSwitch('構造エラーをチェックする', true);
const approve = themedSwitch('広域モードの利用を承認する', false);
let selected: { input: Blob; summary: Summary } | undefined;
let busy = false;
const choices = new Map<Repair, ReturnType<typeof themedSwitch>>();
let verified: Blob | undefined;
element('version').textContent = 'v' + version;
element('open').append(open);
element('run').append(run);
element('back').append(back);
element('switches').append(migrate, check);
element('wide').append(approve);

/**
 * 操作結果とエラー一覧を置き換える。
 * @param message 説明
 * @param tone 状態
 * @param errors 問題一覧
 * @returns なし
 */
function status(message: string, tone = '', errors: string[] = []): void {
  element('status').textContent = message;
  element('status').dataset.tone = tone;
  const list = element('issues');
  list.hidden = !errors.length;
  list.replaceChildren();
  for (const line of errors) {
    const item = document.createElement('li');
    item.textContent = line;
    list.append(item);
  }
}

/**
 * 実行時の選択値を一括取得する。
 * @param なし
 * @returns 処理設定
 */
function options(): Options {
  return { migrate: migrate.checked, scale: Number(scale.value), approve: approve.checked, check: check.checked };
}

/**
 * 入力切替時に変更先候補と承認状態を初期化する。
 * @param なし
 * @returns なし
 */
function reset(): void {
  clearRepairs();
  const info = selected?.summary;
  migrate.checked = check.checked = true;
  approve.checked = false;
  scale.nextElementSibling?.remove();
  scale.replaceChildren(new Option('維持', String(info?.cellKilometers ?? 0)));
  if (info) {
    for (const n of WORLD_SCALES) {
      if (n >= info.cellKilometers) {
        continue;
      }
      const size = preview(info, n);
      const label = size.exceeds ? '　上限超過' : size.approval ? '　広域承認' : '';
      const option = new Option(n + 'km　' + size.cols + ' × ' + size.rows + label, String(n));
      option.disabled = size.exceeds;
      scale.add(option);
    }
  }
  mountDropdown(scale, 'ワールド縮尺');
  element('work').textContent = info?.name ?? '';
  element('work').title = info?.name ?? '';
  for (const cell of document.querySelectorAll('td')) {
    cell.textContent = '—';
  }
  render();
}

/**
 * 変換の前後と操作可否を最新の選択値から描く。
 * @param なし
 * @returns なし
 */
function render(): void {
  const info = selected?.summary;
  const repairing = choices.size > 0;
  open.disabled = busy;
  back.hidden = !repairing;
  back.disabled = busy;
  run.textContent = verified ? '修復を承認' : repairing ? '再検証' : '実行';
  check.disabled = busy || !info || repairing;
  migrate.disabled = busy || !info || formatNumber(info) === latest || repairing;
  if (!migrate.checked) {
    scale.selectedIndex = 0;
  }
  scale.disabled = busy || !migrate.checked || scale.length < 2 || repairing;
  syncDropdown(scale);
  approve.disabled = busy;
  element('wide').hidden = true;
  run.disabled = true;
  if (!info) {
    return;
  }
  const config = options();
  const target = preview(info, config.scale);
  const change = (formatNumber(info) !== latest && config.migrate) || target.factor > 1;
  element('wide').hidden = !target.approval;
  run.disabled = busy || target.exceeds || (target.approval && !config.approve) || (!change && !config.check);
  if (repairing) {
    run.disabled = busy || !selectedRepairs().length;
  }
  const km = info.cellKilometers;
  const wide = info.wideWorldApproved ? '承認済み' : 'なし';
  const distance = info.cols * km + ' × ' + info.rows * km + ' km';
  const rows = [
    ['v' + formatNumber(info), 'v' + (config.migrate ? latest : formatNumber(info))],
    [km + ' km', config.scale + ' km'],
    [info.cols + ' × ' + info.rows, target.cols + ' × ' + target.rows],
    [distance, distance],
    [wide, target.approval ? (config.approve ? '承認済み' : '承認が必要') : wide],
  ];
  const cells = document.querySelectorAll('td');
  for (const [index, text] of rows.flat().entries()) {
    cells[index].textContent = text;
  }
}

/**
 * 重い処理に先立って進捗表示の描画機会を確保する。
 * @param message 表示文
 * @returns 描画待ち
 */
async function stage(message: string): Promise<void> {
  element('progress').textContent = message;
  if (!dialog.open) {
    dialog.showModal();
  }
  await new Promise<void>(
    /**
     * 表示後に解決する。
     * @param resolve 完了通知
     * @returns なし
     */
    resolve => {
      requestAnimationFrame(
        /**
         * 次の描画機会を待つ。
         * @param なし
         * @returns なし
         */
        () => {
          requestAnimationFrame(
            /**
             * 表示を完了する。
             * @param なし
             * @returns なし
             */
            () => resolve(),
          );
        },
      );
    },
  );
}

/**
 * 操作を開始時点で排他し、例外・取消を含めて復帰する。
 * @param action 操作内容
 * @returns 操作完了
 */
async function locked(action: () => Promise<void>): Promise<void> {
  if (busy) {
    return;
  }
  busy = true;
  render();
  try {
    await action();
  } catch (error) {
    status(error instanceof Error ? error.message : '処理に失敗しました。', 'error');
  } finally {
    dialog.close();
    busy = false;
    render();
    if (choices.size) {
      element('run').scrollIntoView({ block: 'nearest' });
      back.focus({ preventScroll: true });
    } else {
      (run.disabled ? open : run).focus();
    }
  }
}

/**
 * 一回の処理をWorkerへ渡し、応答後に解放する。
 * @param request 処理内容
 * @returns 最終結果
 */
function processWork(request: Request): Promise<Exclude<Result, { stage: string }>> {
  return new Promise(
    /**
     * 応答と失敗を受ける。
     * @param resolve 結果
     * @param reject 失敗
     * @returns なし
     */
    (resolve, reject) => {
      const worker = new Worker(new URL('../../features/format-converter/conversion.worker.ts', import.meta.url), {
        type: 'module',
      });
      worker.onmessage =
        /**
         * 進捗または最終結果を扱う。
         * @param event 応答
         * @returns なし
         */
        (event: MessageEvent<Result>) => {
          if ('stage' in event.data) {
            element('progress').textContent = event.data.stage;
            return;
          }
          worker.terminate();
          resolve(event.data);
        };
      worker.onerror =
        /**
         * 処理不能を通知する。
         * @param event 例外
         * @returns なし
         */
        event => {
          worker.terminate();
          reject(new Error(event.message || '検証処理を開始できません。'));
        };
      worker.postMessage(request);
    },
  );
}

/**
 * 新しい作品の概要を取得する。
 * @param input 入力ファイル
 * @param name 表示名
 * @returns 読込完了
 */
async function load(input: Blob, name: string): Promise<void> {
  selected = undefined;
  reset();
  element('filename').textContent = element('filename').title = name;
  await stage('保存形式を確認しています…');
  const result = await processWork({ action: 'inspect', input, options: options() });
  if ('summary' in result) {
    selected = { input, summary: result.summary };
    status('構造は未検証です。');
    reset();
  } else if ('errors' in result) {
    status('読み込みに失敗しました。', 'error', result.errors);
  }
}

/**
 * 保存元を一件選ぶ。
 * @param なし
 * @returns なし
 */
function choose(): void {
  if (busy) {
    return;
  }
  if (!window.converter) {
    file.click();
    return;
  }
  void locked(
    /**
     * OSの入力選択を待つ。
     * @param なし
     * @returns 読込完了
     */
    async () => {
      const result = await window.converter!.open();
      if (result) {
        await load(new Blob([result.bytes]), result.name);
      }
    },
  );
}

/**
 * 選択中の処置だけを返す。
 * @param なし
 * @returns 処置の一覧
 */
function selectedRepairs(): Repair[] {
  const items: Repair[] = [];
  for (const [item, control] of choices) {
    if (control.checked) {
      items.push(item);
    }
  }
  return items;
}

/**
 * 承認待ちのコピーを破棄する。
 * @param なし
 * @returns なし
 */
function clearRepairs(): void {
  verified = undefined;
  choices.clear();
  element('choices').replaceChildren();
  element('repairs').hidden = true;
}

/**
 * 作品を変えずに修復を取り消す。
 * @param なし
 * @returns なし
 */
function leaveRepair(): void {
  if (busy) {
    return;
  }
  clearRepairs();
  render();
  status('修復を取り消しました。');
  run.focus();
}

/**
 * 再検証で見つかった新たな候補を未選択で追加する。
 * @param items 個別に修復できる候補
 * @returns なし
 */
function showRepairs(items: Repair[]): void {
  if (!items.length) {
    return;
  }
  // 同じ施設の境界違反は初回にすべて列挙済み。部分削除後の番号で原本の候補を上書きしない。
  const knownEntrances = new Set<string>();
  for (const old of choices.keys()) {
    if (old.kind === 'entrance') {
      knownEntrances.add(JSON.stringify([old.region, old.id]));
    }
  }
  scale.selectedIndex = 0;
  approve.checked = false;
  element('repairs').hidden = false;
  for (const item of items) {
    if (item.kind === 'entrance' && knownEntrances.has(JSON.stringify([item.region, item.id]))) {
      continue;
    }
    let exists = false;
    for (const old of choices.keys()) {
      if (item.kind !== old.kind || item.id !== old.id) {
        continue;
      }
      if (item.kind !== 'draft' && old.kind !== 'draft' && item.region !== old.region) {
        continue;
      }
      if (item.kind === 'object' && old.kind === 'object' && (old.plan !== item.plan || old.floor !== item.floor)) {
        continue;
      }
      if (item.kind === 'entrance' && old.kind === 'entrance' && old.index !== item.index) {
        continue;
      }
      exists = true;
      break;
    }
    if (exists) {
      continue;
    }
    const control = themedSwitch(item.subject, false);
    const detail = document.createElement('small');
    detail.textContent = item.detail;
    control.append(detail);
    control.addEventListener(
      'change',
      /**
       * 選択が変われば再検証を必須にする。
       * @param なし
       * @returns なし
       */
      () => {
        verified = undefined;
        render();
        status('修復対象 ' + selectedRepairs().length + ' 件・未検証');
      },
    );
    choices.set(item, control);
    element('choices').append(control);
  }
}

/**
 * 検査・変換と保存先の選択を順に実行する。
 * @param なし
 * @returns なし
 */
function execute(): void {
  if (busy || run.disabled || !selected) {
    return;
  }
  const { input, summary } = selected;
  const config = options();
  const destination = config.migrate ? latest : formatNumber(summary);
  void locked(
    /**
     * エラー時には保存せず終了する。
     * @param なし
     * @returns 処理完了
     */
    async () => {
      status('');
      if (choices.size && !verified) {
        await stage('修復しています…');
        const items = selectedRepairs();
        const result = await processWork({ input, action: 'repair', options: config, selected: items });
        if ('errors' in result) {
          showRepairs(result.repairs ?? []);
          status('未解決のエラー ' + result.errors.length + ' 件', 'error', result.errors);
        } else if ('output' in result) {
          verified = result.output;
          status(
            '再検証に成功しました。選択した ' + items.length + ' 件を修復・v' + destination + ' で別名保存',
            'success',
          );
        }
        return;
      }
      if (config.check && !verified) {
        await stage('構造をチェックしています…');
        const result = await processWork({ input, action: 'check', options: config });
        if (!('errors' in result)) {
          throw new Error('検証結果を取得できません。');
        }
        if (result.errors.length) {
          showRepairs(result.repairs ?? []);
          status('検証エラー ' + result.errors.length + ' 件', 'error', result.errors);
          return;
        }
      }
      const convert = destination !== formatNumber(summary) || config.scale !== summary.cellKilometers;
      if (!convert && !verified) {
        status('構造エラーはありません。', 'success');
        return;
      }
      if (!window.converter) {
        status('別名保存はデスクトップ版で利用できます。');
        return;
      }
      let output = verified;
      if (convert) {
        await stage('変換しています…');
        const result = await processWork({ input: verified ?? input, action: 'convert', options: config });
        if ('errors' in result) {
          status('変換できませんでした。', 'error', result.errors);
          return;
        }
        if ('output' in result) {
          output = result.output;
        } else {
          throw new Error('変換結果を取得できません。');
        }
      }
      if (!output) {
        throw new Error('再検証が必要です。');
      }
      await stage('別名で保存しています…');
      const path = await window.converter.save(
        new Uint8Array(await output.arrayBuffer()),
        config.scale,
        destination,
        !!verified,
      );
      if (path === null) {
        status('保存を取り消しました。');
        return;
      }
      clearRepairs();
      status('保存しました　' + path, 'success');
    },
  );
}

/**
 * 処理の設定変更で承認と表示を更新する。
 * @param event 変更元
 * @returns なし
 */
function changed(event: Event): void {
  if (busy) {
    return;
  }
  if (event.target !== approve) {
    approve.checked = false;
  }
  render();
  status('構造は未検証です。');
}
for (const item of [scale, migrate, check, approve]) {
  item.addEventListener('change', changed);
}
dialog.addEventListener(
  'cancel',
  /**
   * 処理中の閉鎖を拒否する。
   * @param event 中止操作
   * @returns なし
   */
  event => event.preventDefault(),
);
run.addEventListener(
  'click',
  /**
   * 短い処理が終わった後も連続クリックを承認に持ち越さない。
   * @param event クリック
   * @returns なし
   */
  event => {
    if (busy || event.detail > 1) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  },
  true,
);
document.addEventListener(
  'keydown',
  /**
   * 連続キーの持ち越しを防ぐ。
   * @param event 押下
   * @returns なし
   */
  event => {
    if (busy || (event.repeat && (event.key === 'Enter' || event.key === ' '))) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  },
  true,
);
file.addEventListener(
  'change',
  /**
   * ブラウザで選択したファイルを受け取る。
   * @param なし
   * @returns なし
   */
  () => {
    const input = file.files?.[0];
    file.value = '';
    if (input && !window.converter) {
      void locked(
        /**
         * 一件を読む。
         * @param なし
         * @returns 読込完了
         */
        () => load(input, input.name),
      );
    }
  },
);
reset();
