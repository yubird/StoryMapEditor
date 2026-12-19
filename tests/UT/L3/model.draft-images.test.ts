import {test} from 'node:test';
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import {DraftRegistry,checkDraftPng} from '../../../src/desktop/draft-images.ts';
import {encodeTilePng} from '../../../src/features/persistence/tile-png.ts';
import {WorkHistory} from '../../../src/features/history/work-history.ts';
import {fitDraft,savedDrafts} from '../../../src/features/draft-images/model.ts';

test('下書きは静止PNGの寸法を検査し、壊れた対応表や元画像を上書きしない',/** ローカル登録を独立した一時フォルダで照合する。@param なし @returns 完了 */ async ()=>{
  const dir=await mkdtemp(join(tmpdir(),'draft-images-')), path=join(dir,'地図.png'), table=join(dir,'draft-images.json');
  try {
    const png=Buffer.from(await encodeTilePng(4096,1,new Uint8Array(4096)));
    checkDraftPng(png);
    for (const invalid of [Buffer.from('fake'),png.subarray(0,33),Buffer.concat([png.subarray(0,33),Buffer.from('000000006163544c00000000','hex'),png.subarray(33)])]) {
      assert.throws(/** 画像を調べる。@param なし @returns なし */ ()=>checkDraftPng(invalid),/静止PNG/);
    }
    for (const offset of [16,20]) {
      const large=Buffer.from(png);large.writeUInt32BE(4097,offset);
      assert.throws(/** 寸法を調べる。@param なし @returns なし */ ()=>checkDraftPng(large),/4,096/);
    }
    await writeFile(path,png);
    const a=new DraftRegistry(dir), b=new DraftRegistry(dir);
    const id=a.add(path), second=b.add(path);
    assert.notEqual(id,second);
    assert.deepEqual(await a.load(id),png);
    await assert.rejects(a.load(path));
    a.remove([id]);
    await assert.rejects(b.load(id));
    assert.equal((await b.list())[0].id,second);
    b.remove([second]);
    assert.deepEqual(await a.list(),[]);
    assert.deepEqual(await readFile(path),png);
    await writeFile(table,'{');
    assert.throws(/** 破損時の追加を試す。@param なし @returns 登録ID */ ()=>a.add(path),/対応表/);
    assert.equal(await readFile(table,'utf8'),'{');
  } finally {await rm(dir,{recursive:true,force:true});}
});

test('画像の再指定と削除をUndo・Redoの両側に反映し、消えた図面を保存しない',/** 削除した登録を参照する履歴を検査する。@param なし @returns なし */ ()=>{
  const history=new WorkHistory(true), diagram={target:'floorplan' as const,targetId:crypto.randomUUID()};
  const first=fitDraft(diagram,crypto.randomUUID(),{cols:60,rows:30},{width:100,height:300});
  assert.deepEqual([first.x,first.y,first.baseWidth],[25,0,10]);
  const second={...first,imageId:crypto.randomUUID()}, next=crypto.randomUUID();
  history.record({kind:'draft',diagram},undefined,first);
  history.record({kind:'draft',diagram},first,second);
  history.record({kind:'draft',diagram},second,undefined);
  history.move('undo');
  history.replaceDraftId(first.imageId,next);
  assert.deepEqual(history.peek('undo')!.delta,{before:{...first,imageId:next},after:second});
  history.replaceDraftId(second.imageId);
  assert.equal(history.peek('redo'),undefined);
  assert.deepEqual(history.peek('undo')!.delta,{before:{...first,imageId:next},after:undefined});
  history.replaceDraftId(next);
  assert.equal(history.peek('undo'),undefined);
  const images=[{id:first.imageId,name:'原図'}];
  assert.deepEqual(savedDrafts({images,placements:[first]},[]),{images,placements:[]});
});
