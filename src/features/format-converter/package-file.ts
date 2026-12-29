/**
 * @file 変換対象の作品を検査し、形式更新と縮尺変更の結果を組み立てる。
 * @see [関連仕様](../../../docs/specs/L1/converter/converter.package-file.md)
 */
import { writeRegionGraph } from '../track/graph-file.ts';
import { checkLegacyRoutes, readTravelPresets } from '../routing/persistence.ts';
import { checkSourceTileFormat, floorDrawings } from '../persistence/work-tiles.ts';
import { parsePresets } from '../fixture-presets/persistence.ts';
import { checkLegacyPresets, migrateFloorFixtures } from './fixtures.ts';
import {
  checkObjectFormat,
  READABLE_WORK_FORMATS,
  TILED_WORK_FORMAT,
  readPackageFormat,
  supportsDraftImages,
  supportsRailRoutes,
  supportsDimensionSettings,
} from '../persistence/package-format.ts';
import { PackageZip, createPackageZip } from '../persistence/package-zip.ts';
import { WorkPackage } from '../persistence/work-package.ts';
import { restorePackageFloorplan } from '../persistence/package-file.ts';
import { validateWorkFloorFixtures } from '../persistence/work-fixtures.ts';
import { worldCreationError, type WorldDocument } from '../world/model.ts';
import { convertPosition, expandTiles, preview, type Options, type Summary } from './world-scale.ts';
import type { DraftIssue } from '../draft-images/model.ts';
import { draftRepair, placementRepairs, regionRepairs, type Repair } from './repair.ts';

const decoder = new TextDecoder('utf-8', { fatal: true });
const encoder = new TextEncoder();

/** 変換アプリの入力判定と配布時の公式サンプル照合で共用する形式の組。 */
export const CONVERTER_FORMATS = [
  { formatVersion: 12, subsetVersion: 0 },
  { formatVersion: 13, subsetVersion: 0 },
  { formatVersion: 13, subsetVersion: 1 },
  { formatVersion: 14, subsetVersion: 0 },
  { formatVersion: 14, subsetVersion: 1 },
  ...READABLE_WORK_FORMATS,
] as const;

/**
 * 変換対象の形式番号を検証する。
 * @param value 目録の形式指定
 * @returns 対応する形式番号
 */
function converterVersion(value: unknown) {
  const { formatVersion: version, subsetVersion } = readPackageFormat(value);
  for (const format of CONVERTER_FORMATS) {
    if (format.formatVersion === version && format.subsetVersion === subsetVersion) {
      return format;
    }
  }
  throw new Error('保存形式 v' + version + '.' + subsetVersion + ' には対応していません。');
}

/**
 * v12.0のセル中央を検証用のJSONだけに明示する。
 * @param world ワールド
 * @param comments コメント
 * @returns なし
 */
function prepareV12(world: Record<string, unknown>, comments: Record<string, unknown>): void {
  if ((world.worldInfo as WorldDocument).cellKilometers === 1) {
    throw new Error('ワールドの設定が不正です。');
  }
  const drawing = world.drawingData as Record<string, unknown>;
  for (const list of [drawing.regionPoints, drawing.landmarks, comments.comments]) {
    if (!Array.isArray(list)) {
      continue; // 必須配列の欠落は共通検証で拒否する。
    }
    for (const item of list) {
      if (list === comments.comments && item?.commentTarget !== 'world') {
        continue;
      }
      const position = item?.position;
      if (!position || typeof position !== 'object' || Array.isArray(position) || 'anchor' in position) {
        throw new Error('v12.0の地点の座標が不正です。');
      }
      position.anchor = 'center';
    }
  }
}

/**
 * 変換アプリだけで旧形式の検証方法を選ぶ。
 * @param value 目録の形式指定
 * @returns 必要な場合のみ検証用の位置変換
 */
function checkInputFormat(value: unknown) {
  return converterVersion(value).formatVersion === 12 ? prepareV12 : undefined;
}

/**
 * 原本と修復用のZIPは変更せず、各形式を共通の構造検証に通す。
 * @param input 変換元
 * @returns 検証済みの作品
 */
export function openForConversion(input: Blob): Promise<WorkPackage> {
  return WorkPackage.read(input, checkInputFormat, undefined, checkLegacyPresets);
}

/**
 * 選択時は目録とワールド設定を調べ、地域と間取りは実行時に検査する。
 * @param input 入力作品
 * @returns 比較用の情報
 */
export async function inspect(input: Blob): Promise<Summary> {
  const zip = await PackageZip.open(input);
  const manifest = JSON.parse(decoder.decode(await zip.read('manifest.json')));
  const { formatVersion: version, subsetVersion } = converterVersion(manifest?.fileInfo?.format);
  const info: WorldDocument = JSON.parse(decoder.decode(await zip.read('world.json')))?.worldInfo;
  if (
    typeof info?.name !== 'string' ||
    typeof info.wideWorldApproved !== 'boolean' ||
    (version === 12 && info.cellKilometers === 1) ||
    worldCreationError(info.name, info.cols, info.rows, info.cellKilometers, info.wideWorldApproved)
  ) {
    throw new Error('ワールドの設定が不正です。');
  }
  return { ...info, version, subsetVersion };
}

/**
 * 読み込み例外の表示内容を得る。
 * @param error 例外
 * @returns 理由
 */
export function reason(error: unknown): string {
  return error instanceof Error ? error.message : '作品を検証できません。';
}

/**
 * 修復可能な下書きの問題があっても地域と間取りを最後まで検査する。
 * @param input 入力または修復後のコピー
 * @returns 未解決の問題と修復候補
 */
export async function checkForRepairs(input: Blob) {
  const issues: DraftIssue[] = [];
  const repairs: Repair[] = [];
  const work = await WorkPackage.read(input, checkInputFormat, issues, checkLegacyPresets);
  work.drawingBase();
  const errors = await diagnose(work, repairs, issues);
  return { errors, repairs };
}

/**
 * 本体と同じ読み込み・建具・配置・画像の判定を適用する。
 * @param work ワールド検証済みの作品
 * @param repairs 診断時に限り候補を集める配列
 * @param issues 下書きの問題
 * @returns 図面別の失敗理由
 */
export async function diagnose(work: WorkPackage, repairs?: Repair[], issues: DraftIssue[] = []): Promise<string[]> {
  const errors: string[] = [];
  const locations = new Map<string, string>();
  for (const region of work.regions) {
    let name = region.name || region.id;
    if (issues.length) {
      locations.set('region/' + region.id, '地域「' + name + '」');
    }
    try {
      const { document: doc, store } = await work.loadRegion(region.id);
      name = doc.name;
      for (const facility of doc.facilities) {
        if (facility.floorplanId) {
          const id = facility.floorplanId;
          if (issues.length) {
            locations.set('floorplan/' + id, name + ' / 間取り「' + facility.name + '」');
          }
          try {
            const saved = (await store.floorplan(id, facility.id)) as { floorplan: unknown };
            if (work.format.formatVersion >= 14) {
              validateWorkFloorFixtures(saved);
            } else {
              migrateFloorFixtures(saved);
            }
            const palettes = store.palettesFor(id);
            try {
              restorePackageFloorplan(doc, saved.floorplan, palettes, false);
            } catch (error) {
              if (repairs) {
                // 構造を読める場合にだけ、配置を個別診断する。診断モデルは書き出さない。
                const model = restorePackageFloorplan(doc, saved.floorplan, palettes, true);
                for (const candidate of placementRepairs(model, region.id, id, name + ' / ' + facility.name)) {
                  repairs.push(candidate);
                }
              }
              throw error;
            }
          } catch (error) {
            errors.push(name + ' / ' + facility.name + '　' + reason(error));
          }
        }
      }
      const bytes = await work.thumbnailBytes(region.id);
      const image = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
      image.close();
    } catch (error) {
      if (repairs) {
        try {
          for (const candidate of await regionRepairs(work, region.id)) {
            repairs.push(candidate);
          }
        } catch {
          /* 構造を特定できない地域は元の失敗理由だけを示す。 */
        }
      }
      errors.push(name + '　' + reason(error) + '（地域全体の検証未完了）');
    }
  }
  for (const issue of issues) {
    const { target, targetId } = issue.diagram;
    const location =
      target === 'world'
        ? 'ワールド「' + (work.world.worldInfo as WorldDocument).name + '」'
        : (locations.get(target + '/' + targetId) ?? '間取り ' + targetId);
    const item = draftRepair(issue, location);
    errors.push(item.subject + 'の割り当てが不正です。');
    repairs?.push(item);
  }
  return errors;
}

/**
 * 保存用コピーを順に最新形式へ移行し、必要に応じてワールドを細分化する。
 * @param input 検証元
 * @param options 操作設定
 * @returns 保存前に全地域の再検証が必要な候補
 */
export async function buildCandidate(input: Blob, options: Options): Promise<Blob> {
  const info = await inspect(input);
  const { cols, rows, factor, exceeds, approval } = preview(info, options.scale);
  const latest =
    info.version === TILED_WORK_FORMAT.formatVersion && info.subsetVersion === TILED_WORK_FORMAT.subsetVersion;
  if (!latest && !options.migrate) {
    throw new Error('旧形式の変換には形式更新が必要です。');
  }
  if (latest && factor === 1) {
    throw new Error('変更がありません。');
  }
  if (exceeds || (approval && !options.approve)) {
    throw new Error('ワールドの寸法または広域承認が不正です。');
  }
  const zip = await PackageZip.open(input);
  const files = new Map<string, Uint8Array<ArrayBuffer>>();
  for (const path of zip.names()) {
    const bytes = await zip.readForSave(path);
    if (path.endsWith('/index.json')) {
      await checkSourceTileFormat(path, bytes, { formatVersion: info.version, subsetVersion: info.subsetVersion });
    }
    files.set(path, bytes);
  }
  const manifest = JSON.parse(decoder.decode(files.get('manifest.json')));
  const world = JSON.parse(decoder.decode(files.get('world.json')));
  const comments = JSON.parse(decoder.decode(files.get('comments.json')));
  const drawing = world.drawingData;
  if (info.version === 12) {
    prepareV12(world, comments);
  }
  // v15.0以降は軌道ルートと既存の線路網をそのまま引き継ぐ。
  if (!supportsRailRoutes(manifest.fileInfo.format)) {
    const legacy = info.version < 14;
    const presets = JSON.parse(decoder.decode(await zip.read('fixture-presets.json')));
    if (legacy) {
      checkLegacyPresets(presets);
    } else {
      parsePresets(presets, undefined, supportsDimensionSettings(manifest.fileInfo.format));
    }
    readTravelPresets(JSON.parse(decoder.decode(await zip.read('travel-presets.json'))), manifest.fileInfo.format);
    for (const region of manifest.regions) {
      const data = JSON.parse(decoder.decode(await zip.read(`regions/${region.regionId}/region.json`)));
      checkLegacyRoutes(data.drawingData);
      writeRegionGraph(data);
      files.set(`regions/${region.regionId}/region.json`, encoder.encode(JSON.stringify(data)));
      for (const id of region.floorplans) {
        const path = `regions/${region.regionId}/floorplans/${id}.json`;
        const saved = JSON.parse(decoder.decode(await zip.read(path)));
        for (const floor of floorDrawings(saved).values()) {
          checkObjectFormat(floor, manifest.fileInfo.format);
        }
        if (legacy) {
          migrateFloorFixtures(saved);
          files.set(path, encoder.encode(JSON.stringify(saved)));
        }
      }
    }
  }
  if (!supportsDraftImages(manifest.fileInfo.format)) {
    if ('draftImages' in world) {
      throw new Error('この保存形式では下書き画像を使用できません。');
    }
  }
  manifest.fileInfo.format = TILED_WORK_FORMAT;
  manifest.fileInfo.savedTimestamp = new Date().toISOString();
  if (factor > 1) {
    for (const item of [...drawing.regionPoints, ...drawing.landmarks]) {
      item.position = convertPosition(item.position, factor);
    }
    for (const item of comments.comments) {
      if (item.commentTarget === 'world') {
        item.position = convertPosition(item.position, factor);
      }
    }
    for (const placement of world.draftImages?.placements ?? []) {
      if (placement.target !== 'world') {
        continue;
      }
      placement.x *= factor;
      placement.y *= factor;
      placement.baseWidth *= factor;
    }
    Object.assign(world.worldInfo, {
      cols,
      rows,
      cellKilometers: options.scale,
      wideWorldApproved: info.wideWorldApproved || approval,
    });
    for (const route of drawing.routes) {
      for (const point of route.points) {
        point.x *= factor;
        point.y *= factor;
      }
    }
    for (const range of drawing.labels) {
      range.label.x *= factor;
      range.label.y *= factor;
    }
    if (world.viewport) {
      world.viewport.zoom = Math.max(0.05 / 16, world.viewport.zoom / factor);
    }
    await expandTiles(files, factor);
  }
  files.set('manifest.json', encoder.encode(JSON.stringify(manifest)));
  if (info.version === 12 || factor > 1) {
    files.set('world.json', encoder.encode(JSON.stringify(world)));
    files.set('comments.json', encoder.encode(JSON.stringify(comments)));
  }
  return createPackageZip(files, true, true);
}
