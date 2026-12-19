import { encodeNewWork, WorkPackage } from '../../src/features/persistence/work-package.ts';
import { createPackageZip } from '../../src/features/persistence/package-zip.ts';
import type { WorldState } from '../../src/features/world/editing.ts';

/** 下書きのない縮尺試験用のv13.0入力を作る。@param state 試験用ワールド @param time 保存日時 @returns 旧版の作品 */
export async function encodeV130(state: WorldState, time: string): Promise<Blob> {
  if (state.draftImages) throw new Error('v13.0では下書き画像を保存できません。');
  const files = await (await WorkPackage.open(await encodeNewWork(state,time))).copyFiles();
  const manifest = JSON.parse(new TextDecoder().decode(files.get('manifest.json')));
  manifest.fileInfo.format = {formatVersion:13,subsetVersion:0};
  files.set('manifest.json',new TextEncoder().encode(JSON.stringify(manifest)));
  return createPackageZip(files);
}
