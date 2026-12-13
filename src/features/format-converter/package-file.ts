import { readPackageFormat } from '../persistence/package-format.ts';
import { PackageZip, createPackageZip } from '../persistence/package-zip.ts';
import { WorkPackage } from '../persistence/work-package.ts';
import { restorePackageFloorplan } from '../persistence/package-file.ts';
import { validateWorkFloorFixtures } from '../persistence/work-fixtures.ts';
import { worldCreationError, type WorldDocument } from '../world/model.ts';
import { convertPosition, expandTiles, preview, type Options, type Summary } from './world-scale.ts';
import { placementRepairs, regionRepairs, type Repair } from './repair.ts';

const decoder = new TextDecoder('utf-8', { fatal: true });
const encoder = new TextEncoder();

/** 選択時は目録とワールド設定を調べ、地域と間取りは実行時に検査する。@param input 入力作品 @returns 比較用の情報 */
export async function inspect(input: Blob): Promise<Summary> {
  const zip = await PackageZip.open(input);
  const manifest = JSON.parse(decoder.decode(await zip.read('manifest.json')));
  const { formatVersion: version, subsetVersion } = readPackageFormat(manifest?.fileInfo?.format);
  if ((version !== 12 && version !== 13) || subsetVersion !== 0) throw new Error('保存形式 v' + version + '.' + subsetVersion + ' には対応していません。');
  const info: WorldDocument = JSON.parse(decoder.decode(await zip.read('world.json')))?.worldInfo;
  if (typeof info?.name !== 'string' || typeof info.wideWorldApproved !== 'boolean' ||
      (version === 12 && info.cellKilometers === 1) ||
      worldCreationError(info.name, info.cols, info.rows, info.cellKilometers, info.wideWorldApproved)) throw new Error('ワールドの設定が不正です。');
  return { ...info, version };
}

/** 読み込み例外の表示内容を得る。@param error 例外 @returns 理由 */
export function reason(error: unknown): string {
  return error instanceof Error ? error.message : '作品を検証できません。';
}

/** 本体と同じ読み込み・建具・配置・画像の判定を適用する。@param work ワールド検証済みの作品 @param repairs 診断時に限り候補を集める配列 @returns 地域・施設別の失敗理由 */
export async function diagnose(work: WorkPackage, repairs?: Repair[]): Promise<string[]> {
  const errors: string[] = [];
  for (const region of work.regions) {
    let name = region.name || region.id;
    try {
      const { document: doc, store } = await work.loadRegion(region.id);
      name = doc.name;
      for (const facility of doc.facilities) if (facility.floorplanId) {
        const id = facility.floorplanId;
        try {
          const saved = await store.floorplan(id, facility.id) as { floorplan: unknown };
          validateWorkFloorFixtures(saved);
          const palettes = store.palettesFor(id);
          try { restorePackageFloorplan(doc, saved.floorplan, palettes, false); }
          catch (error) {
            if (repairs) {
              // 構造を読める場合にだけ、配置を個別診断する。診断モデルは書き出さない。
              const model = restorePackageFloorplan(doc, saved.floorplan, palettes, true);
              for (const candidate of placementRepairs(model, region.id, id, name + ' / ' + facility.name)) repairs.push(candidate);
            }
            throw error;
          }
        } catch (error) { errors.push(name + ' / ' + facility.name + '　' + reason(error)); }
      }
      const bytes = await work.thumbnailBytes(region.id);
      const image = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
      image.close();
    } catch (error) {
      if (repairs) {
        try { for (const candidate of await regionRepairs(work, region.id)) repairs.push(candidate); }
        catch { /* 構造を特定できない地域は元の失敗理由だけを示す。 */ }
      }
      errors.push(name + '　' + reason(error) + '（地域全体の検証未完了）');
    }
  }
  return errors;
}

/** 保存用コピーのワールドだけをv13.0に移行・細分化する。@param input 検証元 @param options 操作設定 @returns 保存前に全地域の再検証が必要な候補 */
export async function buildCandidate(input: Blob, options: Options): Promise<Blob> {
  const info = await inspect(input);
  const { cols, rows, factor, exceeds, approval } = preview(info, options.scale);
  if (info.version === 12 && !options.migrate) throw new Error('v12.0の縮尺変更には形式移行が必要です。');
  if (info.version === 13 && factor === 1) throw new Error('変更がありません。');
  if (exceeds || (approval && !options.approve)) throw new Error('ワールドの寸法または広域承認が不正です。');
  const zip = await PackageZip.open(input), files = new Map<string, Uint8Array<ArrayBuffer>>();
  for (const path of zip.names()) files.set(path, await zip.readForSave(path));
  const manifest = JSON.parse(decoder.decode(files.get('manifest.json')));
  const world = JSON.parse(decoder.decode(files.get('world.json')));
  const comments = JSON.parse(decoder.decode(files.get('comments.json')));
  const drawing = world.drawingData;
  manifest.fileInfo.format = { formatVersion: 13, subsetVersion: 0 };
  manifest.fileInfo.savedTimestamp = new Date().toISOString();
  for (const item of [...drawing.regionPoints, ...drawing.landmarks]) item.position = convertPosition(item.position, factor);
  for (const item of comments.comments) if (item.commentTarget === 'world') item.position = convertPosition(item.position, factor);
  if (factor > 1) {
    Object.assign(world.worldInfo, { cols, rows, cellKilometers: options.scale, wideWorldApproved: info.wideWorldApproved || approval });
    for (const route of drawing.routes) for (const point of route.points) { point.x *= factor; point.y *= factor; }
    for (const range of drawing.labels) { range.label.x *= factor; range.label.y *= factor; }
    if (world.viewport) world.viewport.zoom = Math.max(.05 / 16, world.viewport.zoom / factor);
    await expandTiles(files, factor);
  }
  files.set('manifest.json', encoder.encode(JSON.stringify(manifest)));
  files.set('world.json', encoder.encode(JSON.stringify(world)));
  files.set('comments.json', encoder.encode(JSON.stringify(comments)));
  return createPackageZip(files, true, true);
}
