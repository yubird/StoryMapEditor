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
  }
  /** 合意済みの2項目だけを比較用データから除去する。@param floor 階 @returns なし */
  function removeMarkers(floor: Record<string, unknown>): void {
    for (const fixture of floor.fixtures as unknown[]) delete jsonObject(fixture).fixtureVersion;
    for (const connection of floor.connections as unknown[] ?? []) delete jsonObject(connection).layoutVersion;
  }
}
await managedFiles();
console.log('5件すべての4.0→5.0変換を全データ比較し、元ファイルが不変であることを確認しました。');
