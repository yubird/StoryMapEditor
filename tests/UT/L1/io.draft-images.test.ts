/**
 * @file 下書き画像の別名、負座標、非表示状態と倍率の保存往復、不正な設定の拒否を確認する。
 * @see [保存・読み込みと互換処理](../../../docs/specs/L1/io.package-file.md)
 */
import { buildCandidate,openForConversion } from '../../../src/features/format-converter/package-file.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extendWorld, worldState } from '../../../src/features/world/editing.ts';
import { encodeNewWork, WorkPackage } from '../../../src/features/persistence/work-package.ts';
import { createPackageZip } from '../../../src/features/persistence/package-zip.ts';
import { fitDraft, validateDraftImages } from '../../../src/features/draft-images/model.ts';

test('v14.0・v14.1・v15.1の下書き設定は別名・負座標・非表示・倍率上限を保持する', /** 保存往復と不正な読み込みを調べる。@param なし @returns 完了 */ async () => {
  const state = worldState({ name:'試験', cols:64, rows:128, north:'top', cellKilometers:2, wideWorldApproved:false });
  const id = crypto.randomUUID(), name = 'あ'.repeat(300);
  const placement = fitDraft({target:'world'},id,state.info,{width:200,height:100});
  assert.deepEqual([placement.baseWidth,placement.x,placement.y],[64,0,48]);
  const data = { images:[{id,name},{id:crypto.randomUUID(),name}], placements:[{...placement,x:-12.5,visible:false,scale:10,rotation:359,opacity:70}] };
  state.draftImages = data;
  const original=structuredClone(data);
  extendWorld(state,'top',2);
  extendWorld(state,'left',3);
  assert.deepEqual(state.draftImages,original);
  const now = new Date().toISOString(), work = await WorkPackage.open(await encodeNewWork(state,now));
  assert.deepEqual(work.drawingBase().draftImages,data);
  const files = await work.copyFiles(), encoder = new TextEncoder(), decoder = new TextDecoder();
  const world = JSON.parse(decoder.decode(files.get('world.json'))), manifest = JSON.parse(decoder.decode(files.get('manifest.json')));
  manifest.fileInfo.format = { formatVersion: 13, subsetVersion: 0 };
  files.set('manifest.json',encoder.encode(JSON.stringify(manifest)));
  await assert.rejects(openForConversion(await createPackageZip(files)),/下書き/);
  for(const subsetVersion of [0,1]){
    manifest.fileInfo.format = { formatVersion: 14, subsetVersion };
    files.set('manifest.json',encoder.encode(JSON.stringify(manifest)));
    const old = await WorkPackage.open(await buildCandidate(await createPackageZip(files),{scale:2,migrate:true,approve:false,check:true}));
    manifest.fileInfo.format=old.format;
    files.set('manifest.json',encoder.encode(JSON.stringify(manifest)));
    assert.deepEqual(old.drawingBase().draftImages, data);
    const saved = await WorkPackage.open(await old.encodeWorld(old.drawingBase(), now));
    assert.deepEqual(saved.format, { formatVersion:15, subsetVersion:1 });
    assert.deepEqual(saved.drawingBase().draftImages, data);
  }
  for (const invalid of [null,{}, {images:[],placements:[]}, {...data, imagePath:'/private'}, {...data,images:[{id,name:' '}]}, {...data,images:[{id,name:name+'1'}]}, {...data,images:[{id,name:'a\nb'}]}, {...data,images:[data.images[0],data.images[0]]}, {...data,placements:[placement,placement]}]) {
    world.draftImages=invalid;
    files.set('world.json',encoder.encode(JSON.stringify(world)));
    await assert.rejects(WorkPackage.open(await createPackageZip(files)),/下書き/);
  }
  for (const changes of [{scale:0},{scale:10.01},{rotation:1.5},{opacity:31},{visible:undefined},{baseWidth:Infinity},{x:NaN},{targetId:id},{imageId:crypto.randomUUID()},{target:'floorplan',targetId:id}]) {
    assert.throws(/** 不正な配置を検査する。@param なし @returns なし */ () => validateDraftImages({...data,placements:[{...placement,...changes}]},new Map(),new Set()),/下書き/);
  }
  delete state.draftImages;
  assert.equal('draftImages' in (await WorkPackage.open(await work.encodeWorld(state,now))).world,false);
});
