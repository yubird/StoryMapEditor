/**
 * @file 下書き画像の取込から編集・復元まで原本と表示用データを区別して扱うことを確認する。
 * @see [アプリの画面とメニュー](../../../docs/specs/L4/ui.application-menu.md)
 * @see [作品の編集差分と履歴](../../../docs/specs/L3/model.work-history.md)
 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {crc32,deflateSync} from 'node:zlib';
import {mkdtemp,open,truncate,writeFile,readFile,rm} from 'node:fs/promises';
import {DraftRegistry,checkDraftPng} from '../../../src/desktop/draft-images.ts';
import {encodeTilePng} from '../../../src/features/persistence/tile-png.ts';
import {WorkHistory} from '../../../src/features/history/work-history.ts';
import {fitDraft,savedDrafts} from '../../../src/features/draft-images/model.ts';

/** 試験用のPNGチャンクを組み立てる。@param type 種類 @param data 本文 @returns CRC付きのチャンク */
function chunk(type:string,data:Buffer):Buffer {
  const result=Buffer.alloc(12+data.length);
  result.writeUInt32BE(data.length);
  result.write(type,4);
  data.copy(result,8);
  result.writeUInt32BE(crc32(result.subarray(4,-4)),result.length-4);
  return result;
}

test('下書きのデコード前に文字情報・Exif・ICCを除き、パレット・透過・色指定と原本を保持する',/** 登録・描画・サムネイル・再検査の入力を比較する。@param なし @returns 完了 */ async ()=>{
  const dir=await mkdtemp(join(tmpdir(),'draft-metadata-')), path=join(dir,'原図.png');
  try {
    const png=Buffer.from(await encodeTilePng(2,1,new Uint8Array([0,1]),['#000000','#ff0000']));
    const palette=png.indexOf('IDAT')-4, color=chunk('sRGB',Buffer.of(0));
    const clean=Buffer.concat([png.subarray(0,33),color,png.subarray(33)]);
    const text=Buffer.from('メモ'.repeat(1000)), compressed=deflateSync(text);
    const source=Buffer.concat([
      png.subarray(0,33),chunk('tEXt',Buffer.from('Title\0sample')),color,
      chunk('eXIf',Buffer.from('49492a0008000000010012010300010000000600000000000000','hex')),
      chunk('iCCP',Buffer.concat([Buffer.from('ICC\0\0'),compressed])),
      png.subarray(33,palette),chunk('zTXt',Buffer.concat([Buffer.from('Title\0\0'),compressed])),
      chunk('vpAg',text),png.subarray(palette,-12),
      chunk('iTXt',Buffer.concat([Buffer.from('Title\0\0\0ja\0\0'),text])),png.subarray(-12)
    ]);
    await writeFile(path,source);
    const registry=new DraftRegistry(dir,/** デコーダーの入力を照合する。@param bytes PNG @returns 期待するチャンクだけか */ bytes=>bytes.equals(clean));
    const {id}=await registry.register(path);
    assert.deepEqual(await registry.load(id),clean);
    assert.deepEqual(await registry.load(id,false),clean);
    assert.deepEqual(await readFile(path),source);
    await writeFile(path,Buffer.concat([source.subarray(0,-12),chunk('tEXt',text),source.subarray(-12)]));
    assert.equal((await registry.list())[0].available,true);
    assert.deepEqual(await registry.load(id),clean);
    for (const extra of [chunk('IHDR',png.subarray(16,29)),chunk('TEST',text),chunk('fcTL',text),chunk('fdAT',text),chunk('gAMA',text),Buffer.from('7fffffff7445587400000000','hex')]) {
      const invalid=Buffer.concat([png.subarray(0,33),extra,png.subarray(33)]);
      assert.throws(/** 必須情報や長さの異常を検査する。@param なし @returns なし */ ()=>checkDraftPng(invalid),/静止PNG/);
    }
  } finally {await rm(dir,{recursive:true,force:true});}
});

test('連続するIDATは残し、分断・CRC不一致・終端後のデータは拒否する',/** 付加情報の除去で不正な構造が正常に見えないことを調べる。@param なし @returns 完了 */ async ()=>{
  const png=Buffer.from(await encodeTilePng(2,1,Uint8Array.of(0,255)));
  const header=png.subarray(0,33), data=png.subarray(41,-16), end=png.subarray(-12);
  const a=chunk('IDAT',data.subarray(0,2)), b=chunk('IDAT',data.subarray(2)), note=chunk('tEXt',Buffer.from('Title\0map'));
  const clean=Buffer.concat([header,a,b,end]);
  assert.deepEqual(checkDraftPng(Buffer.concat([header,note,a,b,note,end])),clean);
  const broken=Buffer.from(a);
  broken[8]^=1;
  for(const parts of [[header,a,note,b,end],[header,broken,b,end],[clean,note],[header,note,end]]) {
    assert.throws(/** 不正な構造を検査する。@param なし @returns なし */ ()=>checkDraftPng(Buffer.concat(parts)),/静止PNG/);
  }
});

test('下書きは付加情報込みで128MiBまで受け付け、超過時は登録とデコードを行わない',/** 疎ファイルで実際の容量境界を確認する。@param なし @returns 完了 */ async ()=>{
  const dir=await mkdtemp(join(tmpdir(),'draft-limit-')), path=join(dir,'原図.png'), limit=128*1024*1024;
  try {
    const png=Buffer.from(await encodeTilePng(1,1,Uint8Array.of(0)));
    // 画素は1個のまま、私用補助チャンクの本文をゼロで埋めて上限に合わせる。
    const size=limit-png.length-12, header=Buffer.alloc(8), checksum=Buffer.alloc(4);
    header.writeUInt32BE(size);
    header.write('vpAg',4);
    const zeros=Buffer.alloc(1024*1024);
    let crc=crc32(header.subarray(4));
    for(let left=size;left>0;left-=zeros.length)crc=crc32(zeros.subarray(0,left),crc);
    checksum.writeUInt32BE(crc);
    const file=await open(path,'wx');
    try {
      await file.write(Buffer.concat([png.subarray(0,33),header]));
      const tail=Buffer.concat([checksum,png.subarray(33)]);
      await file.write(tail,0,tail.length,limit-tail.length);
      assert.equal((await file.stat()).size,limit);
    } finally {await file.close();}
    let decodes=0;
    const registry=new DraftRegistry(dir,/** 画像本体だけを受け取る。@param bytes PNG @returns 元の画素データと一致するか */ bytes=>{
      decodes++;
      return bytes.equals(png);
    });
    const {id}=await registry.register(path);
    await truncate(path,limit+1);
    await assert.rejects(registry.register(path),/128MiB/);
    await assert.rejects(registry.load(id),/128MiB/);
    await assert.rejects(registry.load(id,false),/128MiB/);
    const rows=await registry.list();
    assert.equal(rows.length,1);
    assert.equal(rows[0].available,false);
    assert.equal(decodes,1);
    await writeFile(path,png);
    assert.deepEqual(await registry.load(id),png);
  } finally {await rm(dir,{recursive:true,force:true});}
});

test('下書きの読み込み中にファイルが増大しても確認済みの長さで止める',/** 初回の読み取り直前にファイルを伸ばす。@param t 試験終了時にモックを復元するコンテキスト @returns 完了 */ async t=>{
  const dir=await mkdtemp(join(tmpdir(),'draft-growth-')), path=join(dir,'原図.png');
  try {
    const png=await encodeTilePng(1,1,Uint8Array.of(0));
    await writeFile(path,png);
    const file=await open(path,'r'), prototype=Object.getPrototypeOf(file), read=prototype.read;
    await file.close();
    let total=0;
    t.mock.method(prototype,'read',/** サイズ検査後に増大させ、実際の読取量を計測する。@param args 読み取り引数 @returns 読み取り結果 */ async function(this:typeof file,...args:unknown[]){
      if(!total)await truncate(path,128*1024*1024+1);
      const result=await Reflect.apply(read,this,args) as {bytesRead:number};
      total+=result.bytesRead;
      return result;
    });
    const registry=new DraftRegistry(dir);
    await assert.rejects(registry.register(path),/128MiB/);
    assert.equal(total,png.length);
    await assert.rejects(registry.register(path),/128MiB/);
    assert.equal(total,png.length);
    assert.deepEqual(await registry.list(),[]);
  } finally {await rm(dir,{recursive:true,force:true});}
});

test('登録後に差し替えた画像を一覧・描画・サムネイルで同じ条件で検査する',/** 同じパスの複数登録と復旧時の状態を確認する。@param なし @returns 完了 */ async ()=>{
  const dir=await mkdtemp(join(tmpdir(),'draft-recheck-')), path=join(dir,'地図.png');
  try {
    let decodes=0;
    const png=Buffer.from(await encodeTilePng(4096,1,new Uint8Array(4096)));
    const registry=new DraftRegistry(dir,/** デコードの回数と入力を検査する。@param bytes 画像 @returns 正常な画像か */ bytes=>{
      decodes++;
      return bytes.equals(png);
    });
    await writeFile(path,png);
    const first=await registry.register(path), second=registry.add(path);
    const table=join(dir,'draft-images.json'), before=await readFile(table);
    assert.equal((await registry.list([second]))[0].id,second);
    assert.equal((await registry.list())[0].stamp,first.stamp);
    assert.equal(decodes,1);
    const broken=Buffer.from(png);
    broken[broken.length-1]^=1;
    for (const invalid of [
      await encodeTilePng(4097,1,new Uint8Array(4097)),
      await encodeTilePng(1,4097,new Uint8Array(4097)),
      Buffer.concat([png.subarray(0,33),Buffer.from('000000006163544c00000000','hex'),png.subarray(33)]),
      Buffer.from('not png'),broken
    ]) {
      await writeFile(path,invalid);
      const rows=await registry.list();
      assert.equal(rows.length,2);
      for (const row of rows) assert.equal(row.available,false);
      await assert.rejects(registry.load(first.id));
      await assert.rejects(registry.load(second,false));
      await assert.rejects(registry.register(path));
    }
    await rm(path);
    assert.equal((await registry.list())[0].available,false);
    await writeFile(path,png);
    for (const row of await registry.list()) assert.equal(row.available,true);
    assert.deepEqual(await readFile(table),before);
  } finally {await rm(dir,{recursive:true,force:true});}
});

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
