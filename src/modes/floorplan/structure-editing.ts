import { ceilingHeight, MIN_CEILING_CM, MAX_CEILING_CM } from '../../features/fixture-presets/model.ts';
import { buildingNameHit } from '../../features/floorplan/building-render.ts';
import { reconcileBuildingHeights, buildingLabelCenter, buildingAt, confirmedBuildingSelection, validateBuildingOverlap, detectBuilding, connectsBuilding, updateBuilding, type PlanBuilding } from '../../features/floorplan/buildings.ts';
import { StructureTools } from '../../features/floorplan/structure-tools.ts';
import { selectStructure, type StructureSelection } from '../../features/floorplan/structure-selection.ts';
import { deleteBuildingLevel, placeStructure } from '../../features/floorplan/structure-edit.ts';
import { PillarTools } from '../../features/floorplan/pillar-tools.ts';
import { pillarAt } from '../../features/floorplan/pillars.ts';
import { DEFAULT_FONT_SIZE } from '../../features/labels/defaults.ts';
import { editSnapshot } from '../../features/history/edit-snapshot.ts';
import { objectContains } from '../../features/placed-assets/objects.ts';
import { floorAt, floorNumber } from '../../features/floorplan/floors.ts';
import { InputDialog } from '../../components/dialog.ts';
import type { Cell, Facility, MapDocument } from '../../models/map.ts';
import { key } from '../../utils/grid.ts';
import { projectWall } from '../../features/floorplan/document.ts';
import { type Floorplan, type PlanWall } from '../../features/floorplan/model.ts';

import type { FloorplanEditor } from './editor.ts';

interface BuildingReview { root:Floorplan; buildingId:string; name:string; candidate:StructureSelection; merged: {id:string;name:string}[]; previousLevel:Floorplan['level'] }

/** 画面要素を取得する。@param selector セレクタ @returns 要素 */
function element<T extends HTMLElement>(selector: string): T { return document.querySelector<T>(selector)!; }

interface StructureHost {
  readonly activeId: string | null;
  activeLevel: Floorplan['level'];
  selection: FloorplanEditor['selection'];
  readonly pillarTools: PillarTools | undefined;
  readonly structureTools: StructureTools | undefined;
  button(parent: HTMLElement, action: string, name: string): void;
  facility(): Facility | undefined;
  plan(): Floorplan | undefined;
  remove(): Promise<void>;
  wallAt(at: Cell): PlanWall | undefined;
}

interface StructureDocumentHost {
  document(): MapDocument;
  commit(before: MapDocument): void;
  refresh(): void;
  notify(message: string, error?: boolean): void;
  dialog: InputDialog;
  scale(): number;
}

/** 構造の選択と建物範囲の確認を管理する。 */
export class FloorplanStructureEditing {
  structureSelection: StructureSelection | null = null;
  structureConfirmation: StructureSelection | null = null;
  buildingReview:BuildingReview|null=null;
  structurePreview: Floorplan | null = null;
  structureRoot: Floorplan | null = null;
  structureBuildingId: string | null = null;
  structureGroundMove = false;
  structureCopyName = '';
  structureOperation: '移動' | 'コピー' = '移動';

  /** 間取りの状態と文書操作を受け取る。@param editor 間取りの操作 @param host 文書の操作 @returns なし */
  constructor(private readonly editor: StructureHost, private readonly host: StructureDocumentHost) {}

  /** 構造の選択と配置待ちを解除する。@param なし @returns なし */
  clearStructure(): void { this.structureSelection=null;this.structureConfirmation=null;this.structureBuildingId=null;this.structureGroundMove=false;this.structurePreview=null;this.structureRoot=null;if(this.editor.selection?.kind==='structure')this.editor.selection=null; }
  /** 接続構造と登録済み建物を選び、確認した範囲に操作する。@param at クリック位置 @returns 完了 */
  async chooseStructure(at:Cell):Promise<void>{try{await this.chooseStructureAction(at);}catch(error){this.clearStructure();this.host.refresh();throw error;}}
  /** 構造の選択と確認ダイアログを実行する。@param at 選択地点 @returns 完了 */
  private async chooseStructureAction(at:Cell):Promise<void>{
    const root=this.editor.facility()!.floorplan!,level=floorNumber(this.editor.plan()!),wall=this.editor.wallAt(at),pillar=pillarAt(this.editor.plan()!,at);
    let direct=buildingAt(root,level,at,wall?.id);
    if(!direct){const ctx=element<HTMLCanvasElement>('#map-canvas').getContext('2d')!;for(const item of root.buildings??[]){const part=item.selection.levels[level];if(part&&(part.floors.length||part.walls.length||part.site.length||part.pillars.length)&&buildingNameHit(ctx,item,at,root,level,this.host.scale())){direct=item;break;}}}
    const detected=direct?.selection??selectStructure(root,level,at,wall?.id,pillar?.id);

    if(!detected){this.clearStructure();this.host.refresh();this.host.notify('壁・床材・柱または地下の掘削範囲を選択してください。');return;}
    let building=direct;
    if(!building){const candidates:PlanBuilding[]=[];for(const item of root.buildings??[])if(connectsBuilding(detected,item))candidates.push(item);
      if(candidates.length===1)building=candidates[0];
      else if(candidates.length>1){const answer=await this.host.dialog.open('接続している建物を選択',[{id:'building',label:'建物',type:'select',value:`1: ${candidates[0].name}`,options:candidates.map(/** 名称付きの候補を返す。@param item 建物 @param index 候補番号 @returns 表示選択肢 */(item,index)=>`${index+1}: ${item.name}`)}]);if(!answer)return;building=candidates[Number(answer.building.split(':')[0])-1];}
    }
    this.structureSelection=building?structuredClone(building.selection):detected;this.structureBuildingId=building?.id??null;this.structureRoot=root;this.editor.selection={kind:'structure'};this.host.refresh();
    const options=building?['移動','コピー','編集','削除',...(level>1?['この階の構造を削除']:[]),'範囲を更新']:level===1?['登録','削除']:['削除','1階へ移動'];
    const action=await this.host.dialog.open(building?`建物「${building.name}」`:'未登録の構造',[{id:'operation',label:'操作',type:'select',value:building?(building.needsReview?'範囲を更新':'移動'):level===1?'登録':'削除',options}],(building ? `天井高 ${ceilingHeight(building.ceilingHeightCm)}cm\n` : '')+(building?.needsReview?'範囲の確認が必要です。移動・コピー・削除の前に範囲を更新してください。\n':'')+'階段・梯子でつながる地下・上層構造も対象です。画面の範囲を確認して操作を選んでください。',undefined,'操作を開始');
    if(!action){this.clearStructure();this.host.refresh();return;}
    if (action.operation === '登録' || action.operation === '編集') {
      const oldHeight = ceilingHeight(building?.ceilingHeightCm);
      const values = await this.host.dialog.open(building ? '建物を編集' : '建物を登録', [
        { id: 'name', label: '建物名', type: 'text', value: building?.name ?? '' },
        { id: 'subtitle', label: '補足', required: false, type: 'text', value: building?.subtitle ?? '' },
        { id: 'fontSize', label: '文字サイズ', type: 'number', value: String(building?.fontSize ?? DEFAULT_FONT_SIZE.floorplan), min: 4, max: 72 },
        { id: 'ceiling', label: '天井高（cm）', type: 'number', value: String(oldHeight), min: MIN_CEILING_CM, max: MAX_CEILING_CM, step: 10 },
      ]);
      if (values) {
        const name = values.name.trim(), fontSize = Number(values.fontSize), height = ceilingHeight(Number(values.ceiling));
        if (!name || name.length > 300) throw new Error('建物名を1〜300文字で入力してください。');
        if (!Number.isFinite(fontSize) || fontSize < 4 || fontSize > 72) throw new Error('文字サイズは4〜72で指定してください。');
        const next = structuredClone(root);
        const fields = { name, subtitle: values.subtitle, fontSize };
        if (building) {
          const edited = next.buildings!.find(/** 対象棟の下書きを探す。@param item 登録棟 @returns 同じ棟か */ item => item.id === building.id)!;
          Object.assign(edited, fields);
          if (height !== oldHeight) {
            edited.ceilingHeightCm = height;
            if (reconcileBuildingHeights(root, next, edited.selection, 'height')) {
              const answer = await this.host.dialog.open('建具の高さを確認', [],
                `天井高を${oldHeight}cmから${height}cmに変更すると、追従がOFFの建具が天井を超えます。該当する建具の配置寸法を調整しますか？`, undefined, '天井高に合わせて更新');
              if (!answer) { this.clearStructure(); this.host.refresh(); return; }
            }
          }
        } else {
          validateBuildingOverlap(root, detected);
          (next.buildings ??= []).push({ ...fields, ceilingHeightCm: height, id: crypto.randomUUID(), anchor: { ...at },
            ...(wall ? { anchorWallId: wall.id } : {}), selection: detected, needsReview: false, label: buildingLabelCenter(root, detected) });
          reconcileBuildingHeights(root, next, detected, 'register');
        }
        const before = editSnapshot(this.host.document(), this.editor.activeId!);
        this.editor.facility()!.floorplan = next;
        this.clearStructure(); this.host.commit(before);
      } else { this.clearStructure(); this.host.refresh(); }
      return;
    }
    if(building&&action.operation==='範囲を更新'){
      const candidate=detectBuilding(root,building),merged:{id:string;name:string}[]=[];
      for(const other of root.buildings??[])if(other.id!==building.id&&connectsBuilding(candidate,other))merged.push({id:other.id,name:other.name});
      this.clearStructure();this.editor.structureTools?.close();this.editor.pillarTools?.close();
      this.buildingReview={root,buildingId:building.id,name:building.name,candidate,merged,previousLevel:this.editor.activeLevel};this.structureConfirmation=candidate;
      element<HTMLCanvasElement>('#map-canvas').focus();this.host.refresh();element('.inspector').scrollTop=0;this.host.notify('建物確認モード');return;
    }
    if(building?.needsReview){this.clearStructure();this.host.refresh();this.host.notify('範囲が確定できません。建物の範囲を更新してください。',true);return;}
    if(building)this.structureSelection=confirmedBuildingSelection(building);
    if(action.operation==='この階の構造を削除'&&building){
      const next=deleteBuildingLevel(root,building.id,level);this.structureSelection={levels:{[level]:building.selection.levels[level]},connections:[],count:building.selection.count};this.host.refresh();
      const answer=await this.host.dialog.open('建物の上層を削除',[],`建物「${building.name}」の${level}階の構造を削除します。他の建物の構造は残ります。`,undefined,'この階の構造を削除');
      if(!answer){this.clearStructure();this.host.refresh();return;}const before=editSnapshot(this.host.document(),this.editor.activeId!);this.editor.facility()!.floorplan=next;this.clearStructure();if(!floorAt(next,level))this.editor.activeLevel='1階';this.host.commit(before);return;
    }
    if(action.operation==='削除'){await this.editor.remove();this.clearStructure();this.host.refresh();return;}
    if(action.operation==='コピー'){
      const values=await this.host.dialog.open('建物のコピー',[{id:'name',label:'コピー先の建物名',type:'text',value:`${building!.name}（コピー）`}]);if(!values){this.clearStructure();this.host.refresh();return;}if(!values.name.trim())throw new Error('建物名を入力してください。');this.structureCopyName=values.name.trim();
    }
    this.structureOperation=action.operation==='コピー'?'コピー':'移動';this.structureGroundMove=action.operation==='1階へ移動';
    if(this.structureGroundMove){this.editor.activeLevel='1階';this.structurePreview=placeStructure(root,this.structureSelection!,{x:0,y:0},false,true,true);}
    this.host.refresh();this.host.notify('構造の配置先を選択中');
  }
  /** 建物確認モードを取消し、元の階へ戻す。@param なし @returns なし */
  cancelBuildingReview():void{
    const review=this.buildingReview;if(!review)return;this.buildingReview=null;this.clearStructure();this.editor.selection=null;
    if(floorAt(this.editor.facility()!.floorplan!,floorNumber({level:review.previousLevel})))this.editor.activeLevel=review.previousLevel;
    this.host.refresh();
  }
  /** 範囲候補の有無を判定する。@param part 階ごとの構造範囲 @returns 構造を含むか */
  private hasReviewRange(part:StructureSelection['levels'][number]|undefined):boolean{return !!part&&(part.floors.length+part.walls.length+part.pillars.length+part.site.length+part.objects.length+part.rooms.length+part.labels.length)>0;}
  /** 各階を確認できる専用パネルを表示する。@param actions 操作欄 @param info 説明欄 @returns なし */
  buildingReviewControls(actions:HTMLElement,info:HTMLElement):void{
    const review=this.buildingReview!,part=review.candidate.levels[floorNumber(this.editor.plan()!)];
    info.textContent=`建物「${review.name}」の範囲を確認中\n緑：更新後の候補／色付き：現在の登録範囲\n現在の階：${this.editor.activeLevel}${this.hasReviewRange(part)?` · 床材${part.floors.length}セル／壁${part.walls.length}本`:'（範囲なし）'}`;info.style.whiteSpace='pre-line';
    const panel=document.createElement('section');panel.className='inspector-actions';panel.setAttribute('aria-label','建物確認モード');actions.append(panel);
    const note=document.createElement('p');note.className='hint';note.textContent=review.merged.length?`接続先：${review.merged.map(/** 併合候補の名称を示す。@param item 建物 @returns 名称 */item=>`「${item.name}」`).join('、')}`:'切り離された構造は未登録として残ります。';panel.append(note);
    this.editor.button(panel,'plan-building-review-confirm',review.merged.length?'併合して更新':'範囲を更新');
    this.editor.button(panel,'plan-building-review-cancel','範囲更新をキャンセル');
  }
  /** 確認した候補範囲を一度の履歴として確定する。@param なし @returns 完了 */
  async confirmBuildingReview():Promise<void>{
    const review=this.buildingReview;if(!review)return;
    if(this.editor.facility()?.floorplan!==review.root){this.cancelBuildingReview();throw new Error('間取りが変更されたため、もう一度範囲を確認してください。');}
    if(review.merged.length){const answer=await this.host.dialog.open('建物を併合',[],`建物「${review.name}」に${review.merged.map(/** 併合相手を説明する。@param item 建物 @returns 名称 */item=>`「${item.name}」`).join('、')}を併合します。接続先の建物は独立管理されなくなり、名称と補足が失われます。`,undefined,'併合する');if(!answer)return;}
    const next=structuredClone(review.root);updateBuilding(next,review.buildingId,review.merged.map(/** 承認されたIDを得る。@param item 建物 @returns ID */item=>item.id),review.candidate);
    if (reconcileBuildingHeights(review.root,next,review.candidate)) {
      const answer = await this.host.dialog.open('建具の高さを確認', [], '更新範囲に天井高への追従がOFFの建具があります。配置済みの建具を調整します。', undefined, '天井高に合わせて更新');
      if (!answer) { this.cancelBuildingReview(); return; }
    }
    const before=editSnapshot(this.host.document(),this.editor.activeId!);
    this.editor.facility()!.floorplan=next;
    this.buildingReview=null;this.clearStructure();this.editor.selection=null;this.host.commit(before);this.host.notify('建物の範囲を更新しました。');
  }
  /** 選択済み構造のクリック位置を確認する。@param at 位置 @returns 構造内か */
  structureContains(at:Cell):boolean {
    const plan=this.editor.plan()!,selected=this.structureSelection?.levels[this.structureGroundMove?this.structureLowestLevel():floorNumber(plan)];if(!selected)return false;
    const value=key(Math.floor(at.x),Math.floor(at.y)),wall=this.editor.wallAt(at);if(selected.floors.includes(value)||selected.site.includes(value)||wall&&selected.walls.includes(wall.id))return true;
    if(this.structureGroundMove){const source=floorAt(this.editor.facility()!.floorplan!,this.structureLowestLevel());for(const item of source?.walls??[])if(selected.walls.includes(item.id)&&projectWall(item,at,plan.division).distance<.5)return true;}
    for(const item of plan.objects)if(selected.objects.includes(item.id)&&objectContains(item,at,plan.division))return true;
    for(const room of plan.rooms)if(selected.rooms.includes(room.id)&&room.cells.includes(value))return true;return false;
  }

  /** 未登録構造の最下階を得る。@param なし @returns 階番号 */
  structureLowestLevel():number{const levels:number[]=[];for(const [level,part]of Object.entries(this.structureSelection?.levels??{}))if(part.floors.length||part.walls.length||part.site.length||part.pillars.length)levels.push(Number(level));return Math.min(...levels);}
}
