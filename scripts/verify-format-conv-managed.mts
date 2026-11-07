import { readPackageModel } from './package-model.mts';
import { encodePackage } from '../src/features/persistence/package-file.ts';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { inspectPackage, convertPackage, visitSavedFloors, jsonObject } from '../src/format-conv/conversion.ts';

/** 管理中5件の全階の変換前後を比較し、元ファイルのバイト列を保護する。@param なし @returns 検証完了 */
async function managedFiles(): Promise<void> {
  const base = new URL('../migration/phase-12/', import.meta.url), names = (await readdir(base)).filter(/** パッケージだけを選ぶ。@param name ファイル名 @returns 対象か */ name => name.endsWith('.smepkg'));
  assert.equal(names.length, 5);
  for (const name of names) {
    const path = new URL(name, base), before = await readFile(path), inspected = await inspectPackage(new Blob([before]), name);
    assert.equal(inspected.summary.status, 'convertible', JSON.stringify(inspected.summary));
    const expected = structuredClone(inspected.documents);
    for (const [path, value] of Object.entries(expected)) if (path.startsWith('floorplans/')) visitSavedFloors(jsonObject(value).floorplan, removeMarkers);
    const result = await inspectPackage((await convertPackage(inspected)).blob, name);
    const info = jsonObject(jsonObject(expected['manifest.json']).fileInfo); info.format = { formatVersion: 5, subsetVersion: 0 };
    info.savedTimestamp = jsonObject(jsonObject(result.documents['manifest.json']).fileInfo).savedTimestamp;
    assert.deepEqual(result.documents, expected); assert.deepEqual(await readFile(path), before);
    const migratedPath = new URL(name.replace(/\.smepkg$/, '_v5.0.smepkg'), new URL('../migration/phase-14/',import.meta.url));
    const migratedBytes=await readFile(migratedPath), migrated=new Blob([migratedBytes]);
    const migratedInspection=await inspectPackage(migrated,name); assert.equal(migratedInspection.summary.status,'latest');
    const comparison=structuredClone(expected);
    jsonObject(jsonObject(comparison['manifest.json']).fileInfo).savedTimestamp=jsonObject(jsonObject(migratedInspection.documents['manifest.json']).fileInfo).savedTimestamp;
    assert.deepEqual(migratedInspection.documents,comparison);
    const model=await readPackageModel(migrated);
    const roundtrip=await readPackageModel(await encodePackage(model,new Map()));
    assert.deepEqual(roundtrip,model); assert.deepEqual(await readFile(migratedPath),migratedBytes);
    console.log(`${name}: 変換内容、本体での全間取り読込と保存往復、移行元・出力ファイルの保全を確認`);
  }
  /** 合意済みの2項目だけを比較用データから除去する。@param floor 階 @returns なし */
  function removeMarkers(floor: Record<string, unknown>): void {
    for (const fixture of floor.fixtures as unknown[]) delete jsonObject(fixture).fixtureVersion;
    for (const connection of floor.connections as unknown[] ?? []) delete jsonObject(connection).layoutVersion;
  }
}
await managedFiles();
console.log('5件すべての4.0→5.0変換を全データ比較し、元ファイルが不変であることを確認しました。');
