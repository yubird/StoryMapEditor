import './style.css';
import { CONVERTER_VERSION, LATEST_FORMAT, formatLabel, type InspectionSummary } from './protocol.ts';

/** 必須の画面要素を取得する。@param id 要素ID @returns 要素 */
function element(id: string): HTMLElement { const value = document.getElementById(id); if (!value) throw new Error(`要素がありません: ${id}`); return value; }
const dropZone = element('drop-zone'), chooseButton = element('choose') as HTMLButtonElement;
const convertButton = element('convert') as HTMLButtonElement, repairButton = element('repair') as HTMLButtonElement;
const detailsButton = element('details') as HTMLButtonElement, detailsDialog = element('error-details') as HTMLDialogElement;
let busy = false;
element('version').textContent = `${CONVERTER_VERSION} · 対応する最新データフォーマット ${formatLabel(LATEST_FORMAT)}`;

/** 操作状態を画面へ反映する。@param value 処理中か @returns なし */
function setBusy(value: boolean): void { busy = value; chooseButton.disabled = value; convertButton.disabled = value; repairButton.disabled = value; dropZone.setAttribute('aria-busy', String(value)); }
/** 処理結果や失敗を表示する。@param message 表示文 @param error エラー表示か @returns なし */
function status(message: string, error = false): void { element('status').textContent = message; element('status').classList.toggle('error', error); }
/** 形式と検査結果を表示する。@param summary 検査結果 @returns なし */
function show(summary: InspectionSummary): void {
  if (detailsDialog.open) detailsDialog.close();
  dropZone.classList.add('compact');
  element('result').hidden = false; element('file-name').textContent = summary.name;
  element('format').textContent = `データフォーマット ${formatLabel(summary.format)}`;
  const messages = { convertible: '最新のデータフォーマットに変換できます。', latest: '既に最新のデータフォーマットです。', newer: 'このデータを扱うには、変換アプリの更新が必要です。', unsupported: 'この形式からの変換には対応していません。', damaged: 'データにエラーが見つかりました。' };
  element('message').textContent = messages[summary.status];
  element('note').textContent = summary.status === 'latest' ? 'この変換アプリが対応する範囲での最新形式です。' : summary.status === 'damaged' ? '詳細でエラーと除去対象を確認できます。元ファイルは保持します。' : '';
  const groups = new Map<string, number>();
  for (const issue of summary.issues) { const key = issue.facilityName ?? ''; groups.set(key, (groups.get(key) ?? 0) + 1); }
  const overview = element('issue-summary'); overview.replaceChildren();
  for (const [facility, count] of groups) { const li = document.createElement('li'); li.textContent = facility ? `施設「${facility}」に制約上のエラーが${count}件あります。` : `パッケージの構造・参照にエラーが${count}件あります。`; overview.append(li); }
  detailsButton.hidden = !summary.issues.length;
  const list = element('issues'); list.replaceChildren();
  for (const issue of summary.issues) {
    const card = document.createElement('section'), title = document.createElement('h3'), message = document.createElement('p'), removal = document.createElement('p'), path = document.createElement('p');
    card.className = 'issue-card'; title.textContent = [issue.facilityName ?? 'パッケージ全体', issue.level, issue.elementName].filter(Boolean).join(' / ');
    message.textContent = issue.message; removal.textContent = issue.removal ?? 'この問題は自動除去できません。'; path.textContent = issue.path; path.className = 'muted';
    card.append(title, message, removal, path); list.append(card);
  }
  convertButton.hidden = summary.status !== 'convertible';
  repairButton.hidden = summary.status !== 'damaged' || !summary.issues.length || summary.issues.some(/** 除去できない問題を調べる。@param issue 問題 @returns 除去不可か */ issue => !issue.removable);
  element('repair-note').textContent = repairButton.hidden ? '自動で除去対象を特定できない問題があるため、変換を中止します。' : '表示した建具・設置物だけを除去して変換します。保存先を選んだ後に除去と再検証を行い、検証に失敗した場合は保存しません。';
  element('update').hidden = summary.status !== 'newer';
}
/** ドロップまたは選択を検査して表示する。@param path ドロップされたファイルのパス、省略時は選択 @returns 表示完了 */
async function inspect(path?: string): Promise<void> {
  if (busy) return; setBusy(true); status('データを確認しています…'); element('result').hidden = true;
  try { const summary = path ? await window.formatConv.inspect(path) : await window.formatConv.choose(); if (summary) show(summary); status(summary ? '' : '選択を取り消しました。'); }
  catch (error) { status(error instanceof Error ? error.message : 'ファイルを読み込めませんでした。', true); }
  finally { setBusy(false); }
}
/** 保存先選択から変換を実行する。@param repair エラー除去を選んだか @returns 表示完了 */
async function save(repair: boolean): Promise<void> {
  if (busy) return; setBusy(true); status('保存先を選んでください。');
  try {
    const result = await window.formatConv.save(repair);
    if (result.error) status(result.error, true);
    else if (result.canceled) status('保存を取り消しました。');
    else if (result.format) status(`変換が完了しました。${formatLabel(result.format)}として保存しました。\n${result.path}${result.removed?.length ? `\n除去した内容:\n${result.removed.join('\n')}` : ''}`);
  } catch (error) { status(error instanceof Error ? error.message : '変換できませんでした。', true); }
  finally { setBusy(false); }
}
/** ファイル選択を開始する。@param なし @returns なし */
function choose(): void { if (busy) return; if (detailsDialog.open) detailsDialog.close(); void inspect(); }
/** 通常変換を開始する。@param なし @returns なし */
function convert(): void { void save(false); }
/** エラー除去と変換を開始する。@param なし @returns なし */
function repair(): void { detailsDialog.close(); void save(true); }
/** エラー一覧を開く。@param なし @returns なし */
function showDetails(): void { detailsDialog.showModal(); }
/** ファイルのドロップを許可する。@param event ドラッグ @returns なし */
function dragOver(event: DragEvent): void { event.preventDefault(); if (!busy) dropZone.classList.add('drag'); }
/** 強調表示を解除する。@param なし @returns なし */
function dragLeave(): void { dropZone.classList.remove('drag'); }
/** 一つのOSファイルを検査する。@param event ドロップ @returns なし */
function drop(event: DragEvent): void {
  event.preventDefault(); dragLeave(); if (busy) return;
  const files = event.dataTransfer?.files;
  if (!files || files.length !== 1) { status('.smepkgを1ファイルずつドロップしてください。', true); return; }
  const path = window.formatConv.pathForFile(files[0]);
  if (!path) { status('ファイルのパスを取得できませんでした。', true); return; }
  void inspect(path);
}
chooseButton.addEventListener('click', choose); convertButton.addEventListener('click', convert); repairButton.addEventListener('click', repair);
detailsButton.addEventListener('click', showDetails);
window.formatConv.onOpen(choose);
document.addEventListener('dragover', dragOver); document.addEventListener('drop', drop); dropZone.addEventListener('dragleave', dragLeave);
