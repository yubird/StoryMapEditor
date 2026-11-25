import { selectionLabel } from '../../components/selection-label.ts';
import { type PlanBuilding } from '../../features/floorplan/buildings.ts';
import { lineSelectionText } from '../../features/canvas/line-selection.ts';
import { PAINTS } from '../../models/map.ts';
import { formatShapeMeasurements } from '../../features/canvas/area.ts';
import { DEFAULT_FONT_SIZE } from '../../features/labels/defaults.ts';
import { OBJECT_NAMES } from '../../features/placed-assets/objects.ts';
import { MAX_FLOOR, floorAt, floorNumber } from '../../features/floorplan/floors.ts';
import { formatRoomArea } from '../../features/floorplan/room-area.ts';
import { canPlaceConnection } from '../../features/floorplan/levels.ts';
import type { LevelConnection } from '../../features/floorplan/model.ts';
import { fixtureInspector } from '../../features/floorplan/fixture-inspector.ts';
import { isEnvironmentTool } from '../../features/brush/environment.ts';
import type { CellKey } from '../../models/map.ts';
import { fixtureOffsets, wallLength } from '../../features/floorplan/document.ts';
import { FLOOR_MATERIALS, type Floorplan, type PlanFixture } from '../../features/floorplan/model.ts';

import type { FloorplanEditor } from './editor.ts';

interface InspectorState {
  plan: Floorplan;
  root: Floorplan;
  tool: FloorplanEditor['tool'];
  selection: FloorplanEditor['selection'];
  nameCells: ReadonlySet<CellKey>;
  connectionPreview: LevelConnection | null;
  connectionTravel: 'up' | 'down';
  ladderWidth: number;
  stairWidth: number;
  buildingReview: FloorplanEditor['buildingReview'];
  structureSelection: FloorplanEditor['structureSelection'];
  structureOperation: '移動' | 'コピー';
  choosingRoomAxis: boolean;
  roomRegionPreview: FloorplanEditor['roomRegionPreview'];
  roomDraftId: string | null;
  editingFloor: FloorplanEditor['editingFloor'];
  editingLabel: string | null;
  editingObject: string | null;
  editingStation: string | null;
  hasFloor: boolean;
  hasFixturePresets(): unknown;
  selected(): ReturnType<FloorplanEditor['selected']>;
  selectedBuilding(): PlanBuilding | undefined;
  selectedFixtures(): PlanFixture[];
  selectedRoomIds(): string[];
  matchesSelection(item: { id: string }): boolean;
  buildingReviewControls(actions: HTMLElement, info: HTMLElement): void;
  buildingNameControls(actions: HTMLElement, building: PlanBuilding): void;
  roomControls(actions: HTMLElement): void;
  changeConnectionWidth(event: Event): void;
  changeFixtureSettings(fixture: PlanFixture): void;
}

/** 画面要素を取得する。@param selector セレクタ @returns 要素 */
function element<T extends HTMLElement>(selector: string): T { return document.querySelector<T>(selector)!; }

/** 操作ボタンを追加する。@param parent 親要素 @param action 操作 @param label 表示 @returns なし */
function actionButton(parent: HTMLElement, action: string, label: string): void { const button = document.createElement('button'); button.dataset.action = action; button.className = 'side-action'; button.textContent = label; parent.append(button); }

/** 右ペインとツールの状態を更新する。@param view 間取りの表示状態と操作 @returns なし */
export function renderFloorplanInspector(view: InspectorState): void {
  const { plan, hasFloor } = view;
  element('#map-canvas').style.cursor = view.choosingRoomAxis ? 'default' : '';
  const actions = element('#selection-actions'), info = element('#selection-info'); actions.replaceChildren();
  for (const button of document.querySelectorAll<HTMLElement>('[data-plan-tool]')) button.classList.toggle('active', (button.dataset.planTool === view.tool || !!button.closest('#plan-tools') && (view.tool === 'pillar' && button.dataset.planTool === 'wall' || view.tool === 'structure' && button.dataset.planTool === 'select')));
  const underground = plan.level === '地下1階', upper = floorNumber(plan) > 1;
  for (const button of document.querySelectorAll<HTMLButtonElement>('[data-plan-tool]')) {
    const tool = button.dataset.planTool!;
    if (tool === 'level-stairs' || tool === 'ladder') button.disabled = !hasFloor;
    button.hidden = upper ? ['landscape', 'site', 'fence', 'station', 'track', 'tunnel', 'dig', 'fill', 'stairs'].includes(tool) || isEnvironmentTool(tool) && tool !== 'erase' : underground ? ['landscape', 'site', 'fence', 'window', 'station', 'track', 'tunnel', 'level-stairs', 'ladder', 'stairs'].includes(tool) || isEnvironmentTool(tool) && tool !== 'erase' : tool === 'dig' || tool === 'fill';
  }
  for (const section of document.querySelectorAll<HTMLElement>('#plan-tools .section')) { let visible = false; for (const button of section.querySelectorAll<HTMLButtonElement>('button')) if (!button.hidden) visible = true; section.hidden = !visible; }
  if(view.buildingReview){view.buildingReviewControls(actions,info);return;}
  for (let level = MAX_FLOOR; level >= 1; level--) if (floorAt(view.root, level)) actionButton(actions, `plan-level-${level}`, `${level}階`);
  if (view.root.basement) actionButton(actions, 'plan-level-b1', '地下1階');
  for (const button of actions.querySelectorAll<HTMLButtonElement>('[data-action^="plan-level-"]')) { const selected = button.textContent === plan.level; button.setAttribute('aria-pressed', String(selected)); button.classList.toggle('active', selected); }
  if (view.tool === 'level-stairs' || view.tool === 'ladder' || view.connectionPreview) {
    const block = document.createElement('section'); block.className = 'connection-targets'; block.setAttribute('aria-labelledby', 'connection-target-heading');
    const heading = document.createElement('h3'); heading.id = 'connection-target-heading'; heading.textContent = '接続先'; block.append(heading);
    const travel = document.createElement('div'); travel.className = 'connection-target-options'; block.append(travel); actions.append(block);
    for (const [direction, name] of [['up', '上層へ'], ['down', '下層へ']]) { actionButton(travel, `plan-travel-${direction}`, name); const button = travel.lastElementChild as HTMLButtonElement; button.disabled = direction === 'up' ? floorNumber(plan) >= MAX_FLOOR : floorNumber(plan) === 0; button.setAttribute('aria-pressed', String(view.connectionTravel === direction)); }
  }
  if (view.tool === 'level-stairs' || view.tool === 'ladder' || view.connectionPreview) {
    const label=document.createElement('label'),select=document.createElement('select'),kind=view.connectionPreview?.kind ?? (view.tool === 'ladder' ? 'ladder' : 'stairs'),width=view.connectionPreview?.width ?? (kind === 'ladder' ? view.ladderWidth : view.stairWidth);
    label.textContent='配置幅（m）';select.setAttribute('aria-label','配置幅（m）');for(let i=1;i<=plan.division*(kind==='ladder'?1:2);i++){const option=document.createElement('option');option.value=String(i/plan.division);option.textContent=option.value;select.append(option);}select.value=String(Math.min(kind==='ladder'?1:2,Math.max(1/plan.division,Math.round(width*plan.division)/plan.division)));select.addEventListener('change',view.changeConnectionWidth);label.append(select);actions.append(label);
    if(!view.connectionPreview) info.textContent=kind==='ladder'?'壁から取り付けたい面へドラッグしてください。':'始点から接続先の方向へドラッグ。長さは2〜3mの分割セル刻み。';
  }
  if (view.connectionPreview) {
    info.textContent = view.connectionPreview.kind === 'stairs' ? `${view.connectionTravel === 'up' ? '上層' : '下層'}への階段 · ${view.connectionPreview.length??(view.connectionPreview.stairKind==='standard'?3:2)}m × ${view.connectionPreview.width}m：ドラッグで長さと向きを決め、幅・接続先を選んで確定。` : `${view.connectionTravel === 'up' ? '上層' : '下層'}への梯子：壁から取り付けたい面へドラッグし、幅・接続先を選んで確定。`;
    const valid = canPlaceConnection(view.root, view.connectionPreview);
    const status = document.createElement('p'); status.textContent = valid ? '設置できます' : '設置できません'; actions.append(status);
    actionButton(actions, 'plan-connection-confirm', '設置を確定'); (actions.lastElementChild as HTMLButtonElement).disabled = !valid;
    actionButton(actions, 'plan-connection-cancel', 'キャンセル'); return;
  }
  if(view.tool==='structure') { info.style.whiteSpace='pre-line';info.textContent=view.structureSelection?`構造を選択中 · ${view.structureOperation}\n選択部分をドラッグし、離すと配置を確定します。`:'壁または床材をクリックすると、階層をまたいだ接続構造を選択します。';return; }
  if (view.selection?.kind === 'connection') {
    info.textContent = '階層間の接続\n通常ドラッグで分割セル単位の移動。梯子は親壁に沿って移動。'; actionButton(actions, 'plan-delete', '接続を撤去'); return;
  }
  if(view.selection?.kind==='building'){
    const building=view.selectedBuilding();if(building){info.textContent=`${selectionLabel('建物',building.name,building.subtitle)}${building.needsReview?'\n範囲の確認が必要です。':''}`;info.style.whiteSpace='pre-line';view.buildingNameControls(actions,building);return;}
  }
  const object = view.selected();
  if (view.selectedRoomIds().length) view.roomControls(actions);
  if (view.selection?.kind === 'rooms') { info.textContent = `${view.selection.ids.length}部屋を選択\n${plan.rooms.filter(/** 選択部屋を列挙する。@param room 部屋 @returns 選択中か */ room => view.selectedRoomIds().includes(room.id)).map(/** 名前を取る。@param room 部屋 @returns 部屋名 */ room => room.name).join('・')}\n${view.choosingRoomAxis ? '基準線をドラッグで選択して下さい。' : '選択中の部屋名、または反転プレビューをドラッグして配置。'}`; info.style.whiteSpace='pre-line'; return; }
  if (view.tool === 'room') {
    info.textContent = `部屋の範囲を選択中
${view.roomRegionPreview?.length ? formatRoomArea(view.roomRegionPreview.length, plan.division) : '閉塞空間の内側をクリックしてください。'}
クリックで置換、Shift＋クリックで空間を追加・除外します。`;
    if (view.roomRegionPreview?.length) actionButton(actions, 'plan-room-save', view.roomDraftId ? '部屋の構成を確定' : '部屋として登録');
    actionButton(actions, 'plan-room-cancel', '部屋の範囲選択を取消'); info.style.whiteSpace = 'pre-line'; return;
  }
  if (view.editingObject && object && 'color' in object) { info.textContent = `${selectionLabel(OBJECT_NAMES[object.kind], object.name)} · 形状を編集中
${formatShapeMeasurements(object.cells, plan.division, 1)}`; actionButton(actions, 'plan-object-finish', '形状編集を終了'); info.style.whiteSpace = 'pre-line'; return; }
  if (view.editingFloor) { info.textContent = `${FLOOR_MATERIALS[view.editingFloor.material].name} · 床材の形状を編集中
${formatRoomArea(view.editingFloor.cells.length, plan.division)}`; actionButton(actions, 'plan-floor-finish', '形状編集を終了'); info.style.whiteSpace = 'pre-line'; return; }
  if (view.editingLabel && (view.tool === 'name' || view.tool === 'name-brush')) { info.textContent = '名称範囲を編集中\n追加・Shift消去は操作ごとに反映されます'; actionButton(actions, 'plan-finish-range', '範囲編集を終了'); return; }
  if (view.selection?.kind === 'pillar') { const pillar = plan.pillars?.find(view.matchesSelection); if (pillar) { info.textContent = `柱 · ${pillar.width / plan.division}m × ${pillar.height / plan.division}m`; actionButton(actions, 'plan-delete', '選択した柱を削除'); info.style.whiteSpace = 'pre-line'; return; } }
  if (view.selection?.kind === 'floor') { info.textContent = `${FLOOR_MATERIALS[view.selection.material].name} · 床材\n${formatRoomArea(view.selection.cells.length, plan.division)}`; actionButton(actions, 'plan-floor-shape', 'ブラシで形状を変更'); actionButton(actions, 'plan-delete', '選択した床材を削除'); }
  else if (view.selection?.kind === 'terrain') { info.textContent = `${PAINTS[view.selection.paint].name} · 連続範囲\n${formatShapeMeasurements(view.selection.cells, plan.division, 1)}`; actionButton(actions, 'plan-terrain-to-name', '名称範囲に変換'); }
  else if (view.selection?.kind === 'multiple') {
    const fixtures = view.selectedFixtures();
    if (fixtures.length === view.selection.ids.length && fixtures.length && fixtures.every(/** 同種の建具か調べる。@param item 建具 @returns 同種か */ item => item.kind === fixtures[0].kind)) { info.textContent = `複数の${fixtures[0].kind === 'door' ? '戸' : '窓'}`; if (view.hasFixturePresets()) actionButton(actions, 'plan-fixture-confirm', '建具を確認'); }
    else { info.textContent = `${view.selection.ids.length}件を選択`; actionButton(actions, 'bulk-font', '文字サイズを統一'); }
    actionButton(actions, 'plan-delete', '選択した対象を削除');
  }
  else if (view.selection?.kind === 'all') { info.textContent = '編集領域内をすべて選択'; actionButton(actions, 'plan-delete', '選択した対象を削除'); }
  else if (view.selection?.kind === 'line') { info.textContent = lineSelectionText(view.selection, false); actionButton(actions, 'plan-delete', '選択行・列を削除'); }
  else if (object && 'start' in object && !('parentId' in object)) {
    info.textContent = `${object.kind === 'wall' ? '壁' : '塀'} · ${wallLength(object, plan.division) / plan.division}m`;
 actionButton(actions, 'plan-delete', '選択した対象を削除');
  } else if (object && 'color' in object) {
    info.textContent = `${selectionLabel(OBJECT_NAMES[object.kind], object.name)}\n${formatShapeMeasurements(object.cells, plan.division, 1)}`; actionButton(actions, 'plan-object-settings', '名称・色・文字方向・サイズ'); actionButton(actions, 'plan-object-center-name', '名前を中央へ戻す'); actionButton(actions, view.editingObject ? 'plan-object-finish' : 'plan-object-shape', view.editingObject ? '形状編集を終了' : 'ブラシで形状を変更'); actionButton(actions, 'plan-delete', '選択した対象を削除');
  } else if (object && 'origin' in object) {
    info.textContent = `${selectionLabel('駅', object.name, object.subtitle)}\n${formatShapeMeasurements(object.cells, plan.division, 1, true)}`; actionButton(actions, 'plan-station-name', '名称を設定'); actionButton(actions, 'plan-station-font', 'フォントサイズ');
    actionButton(actions, view.editingStation ? 'plan-station-finish' : 'plan-station-shape', view.editingStation ? '形状編集を終了' : 'ブラシで形状を変更'); actionButton(actions, 'plan-delete', '選択した対象を削除');
  } else if (object && view.selection?.kind === 'label' && 'cells' in object) {
    info.textContent = `${selectionLabel('名称範囲', object.name, object.subtitle)}\n${formatShapeMeasurements(object.cells, plan.division, 1)}`; actionButton(actions, 'plan-label-name', '名称を設定'); actionButton(actions, 'plan-label-font', 'フォントサイズ'); actionButton(actions, 'plan-edit-range', '名称範囲を編集'); actionButton(actions, 'plan-delete', '選択した対象を削除');
  } else if (object && 'cells' in object) {
    info.textContent = `${selectionLabel('部屋', object.name, object.subtitle)}\n${formatRoomArea(object.cells.length, plan.division)}`; actionButton(actions, 'plan-room-name', '部屋名・補足を変更'); actionButton(actions, 'plan-room-font', `文字サイズ · ${object.fontSize ?? DEFAULT_FONT_SIZE.floorplan}`); actionButton(actions, 'plan-room-center-name', '名前を中央へ戻す'); actionButton(actions, 'plan-room-compose', '部屋の構成を変更'); actionButton(actions, 'plan-delete', '部屋の設定を解除');
  } else if (object) {
    const offsets = fixtureOffsets(object, plan.division); info.textContent = object.configuration ? (object.kind === 'window' ? '窓' : '戸') : `${object.kind === 'window' ? '窓' : '戸'} · ${object.material}\n幅 ${(offsets.end - offsets.start) / plan.division}m`;
    if (object.configuration && view.hasFixturePresets()) actionButton(actions, 'plan-fixture-confirm', '建具を確認'); else fixtureInspector(actions, object, view.changeFixtureSettings); actionButton(actions, 'plan-fixture', '始点・終点を変更'); actionButton(actions, 'plan-delete', '選択した対象を削除');
  } else info.textContent = view.nameCells.size ? `${view.nameCells.size}サブガイドセルを名称範囲に選択` : `${underground ? '掘った空間' : '敷地'} ${plan.site.length / plan.division ** 2}m²\n${underground || upper ? '壁' : '壁・塀'} ${plan.walls.length}本\n部屋 ${plan.rooms.length}室`;
  if (underground || upper) { info.style.whiteSpace = 'pre-line'; return; }
  const note = document.createElement('p'); note.className = 'hint';
  note.textContent = '出入り口は番号付き三角をドラッグして同じ方向の敷地境界上で移動できます。並び順を保ち、マップへは反映しません。消しゴムで主・副を選び、塗った範囲の出入り口を削除します。'; actions.append(note);
  for (const entrance of plan.entrances) { const item = document.createElement('p'); item.className = 'hint'; item.textContent = `出入り口${entrance.number}（${entrance.number === 1 ? '主' : '副'}）・${{ top: '上', bottom: '下', left: '左', right: '右' }[entrance.side]}${entrance.x === null ? '：敷地を描くと配置' : ''}`; actions.append(item); }
  actionButton(actions, 'plan-entrances-import', 'マップから出入り口を再取得');
  info.style.whiteSpace = 'pre-line';
}
