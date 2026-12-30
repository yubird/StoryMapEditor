/**
 * @file 行や列の選択範囲を一括削除できる条件と、失敗時の図面の保持を確認する。
 * @see [地域・間取りの基本編集](../../../docs/specs/L5/editor.floorplan-editing.md)
 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {lineRange,selectLine} from '../../../src/features/canvas/row-column-selection.ts';
import {deleteMapLines,mapLinesOccupied} from '../../../src/features/map/row-column-edit.ts';
import {createDocument,addFacility} from '../../../src/features/map/document.ts';
import {createFloorplan,deletePlanLines} from '../../../src/features/floorplan/document.ts';
import {parseMapModel} from '../../../src/features/persistence/map-reader.ts';
import {point} from '../../../src/utils/grid.ts';

/** 逆方向のShift選択、基点維持、軸変更、右クリックを確認する。引数なし。@returns なし。 */
function selection():void{
  const first=selectLine(null,'x',8,false),back=selectLine(first,'x',3,true);
  assert.deepEqual(lineRange(back),{start:3,end:8,count:6});
  const forward=selectLine(back,'x',11,true);assert.deepEqual(lineRange(forward),{start:8,end:11,count:4});
  assert.deepEqual(selectLine(forward,'x',9,false,true),forward);
  assert.deepEqual(lineRange(selectLine(forward,'y',4,true)),{start:4,end:4,count:1});
}
/** 左端の内容削除で全座標が同じだけ詰まり、住居間取りは保持される。引数なし。@returns なし。 */
function cropLeft():void{
  const doc=createDocument(24,24),f=addFacility(doc,6,4);f.floorplan=createFloorplan(doc,f,false);const plan=structuredClone(f.floorplan);
  doc.paint['0,0']='water';doc.paint['20,2']='earth';doc.paint['21,4']='stone';doc.trackLines=[{id:'rail',start:point(23,3,4),end:point(24,3,4)}];doc.stairs['21,4']='horizontal';
  doc.labels.push({id:'name',name:'川',cells:['15,0','16,0'],label:point(16,0,4),fontSize:14});
  doc.directions.push({id:'gone',name:'外',position:point(4,2,4),warning:true},{id:'stay',name:'先',position:point(30,2,4),warning:true});
  assert.equal(mapLinesOccupied(doc,'x',0,3),true);deleteMapLines(doc,'x',0,3,true);
  assert.equal(doc.cols,20);assert.equal(doc.paint['0,0'],undefined);assert.equal(doc.paint['4,2'],'earth');assert.deepEqual(doc.trackLines,[{id:'rail',start:point(7,3,4),end:point(8,3,4)}]);assert.equal(doc.stairs['5,4'],'horizontal');
  assert.equal(doc.facilities[0].origin.X,2);assert.deepEqual(doc.facilities[0].floorplan,plan);assert.deepEqual(doc.labels[0].cells,['0,0']);assert.equal(doc.directions.length,1);assert.equal(doc.directions[0].position.X,3);
  parseMapModel(JSON.stringify(doc));
}
/** 削除拒否は全体が原子的で、途中だけ消えない。引数なし。@returns なし。 */
function atomicMap():void{
  const doc=createDocument(24,24),f=addFacility(doc,19,3);f.cells.push('4,0');const before=structuredClone(doc);
  /** 施設の途中から外周を削除する。引数なし。@returns なし。 */
  function crossing():void{deleteMapLines(doc,'x',20,23,true);}assert.throws(crossing,/またいで/);assert.deepEqual(doc,before);
  /** 下限を越えて削除する。引数なし。@returns なし。 */
  function tooMany():void{deleteMapLines(doc,'x',0,8,true);}assert.throws(tooMany,/16未満/);assert.deepEqual(doc,before);
  doc.paint['40,0']='water';const occupied=structuredClone(doc);
  /** 内容のある中間列を削除する。引数なし。@returns なし。 */
  function interior():void{deleteMapLines(doc,'x',10,11,true);}assert.throws(interior,/端まで/);assert.deepEqual(doc,occupied);
}
/** 外周に完全に含まれる施設は間取りごと削除され、中間の空白は詰められる。引数なし。@returns なし。 */
function emptyAndWhole():void{
  const doc=createDocument(24,24);addFacility(doc,22,22);deleteMapLines(doc,'y',20,23,true);assert.equal(doc.facilities.length,0);assert.equal(doc.rows,20);
  addFacility(doc,12,12);deleteMapLines(doc,'x',4,7);assert.equal(doc.cols,20);assert.equal(doc.facilities[0].origin.X,8);
}
/** 間取りの複数行削除が全階で原子的に実行される。引数なし。@returns なし。 */
function atomicFloor():void{
  const doc=createDocument(24,24),f=addFacility(doc,2,2),plan=createFloorplan(doc,f,false);plan.cols=20;plan.rows=20;plan.paint['28,0']='earth';const before=structuredClone(plan);
  /** 途中に地形のある列範囲を削除する。引数なし。@returns なし。 */
  function occupied():void{deletePlanLines(plan,'x',5,9);}assert.throws(occupied,/削除できません/);assert.deepEqual(plan,before);
  delete plan.paint['28,0'];deletePlanLines(plan,'x',5,9);assert.equal(plan.cols,15);
}
test('行列のShift基点・逆方向・軸変更・右クリック',selection);
test('外周の内容削除と残る座標・間取りの保持',cropLeft);
test('行列の一括削除失敗は文書を変更しない',atomicMap);
test('外周の施設削除と中間の空白削除',emptyAndWhole);
test('間取りの複数列削除は原子的',atomicFloor);

test('端の範囲に含まれる駅・線路を一部でも失う場合は地形も施設も削除しない',
  /** 駅と線路の全体・一部、境界外の線路、移動後の再試行を検証する。@param なし @returns なし */
  ()=>{
    for(const kind of ['station','track']){
      for(const crossing of [false,true]){
        const doc=createDocument(24,24);
        doc.paint['0,0']='water';
        addFacility(doc,1,1);
        if(kind==='station')addFacility(doc,3,8,'station').cells.push(crossing?'4,0':'1,0');
        else doc.trackLines=[{id:'rail',start:point(2,2,4),end:point(crossing?16:15,2,4)}];
        const before=structuredClone(doc);
        assert.throws(/** 内容ごと削除を指定する。@param なし @returns なし */ ()=>deleteMapLines(doc,'x',0,3,true),kind==='station'?/駅/:/線路/);
        assert.deepEqual(doc,before);
        if(kind==='station')doc.facilities[1].origin.X=4;
        else doc.trackLines=[{id:'rail',start:point(16,2,4),end:point(18,2,4)}];
        deleteMapLines(doc,'x',0,3,true);
        assert.equal(doc.cols,20);
        assert.equal(doc.facilities.length,kind==='station'?1:0);
        assert.equal(doc.trackLines!.length,kind==='station'?0:1);
      }
    }
  });
