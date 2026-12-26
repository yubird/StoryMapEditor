import {
  MATERIALS,
  validatePresetConfiguration,
  type Configuration,
  type FixtureKind,
  type MaterialId,
  type Segment,
} from './model.ts';

/**
 * 設定の開口寸法を変更し、分割の制約を検証する。
 * @param kind 建具種類
 * @param config 元の設定
 * @param sillHeightCm 開口下端
 * @param openingHeightCm 開口高さ
 * @returns 変更後の独立した設定
 */
export function resizeOpening(
  kind: FixtureKind,
  config: Configuration,
  sillHeightCm: number,
  openingHeightCm: number,
): Configuration {
  const result = structuredClone(config);
  result.sillHeightCm = sillHeightCm;
  if (result.treatment === 'materials') {
    let difference = openingHeightCm - result.openingHeightCm;
    if (difference >= 0) {
      result.segments[result.segments.length - 1].heightCm += difference;
    } else {
      for (let index = result.segments.length - 1; index >= 0 && difference < 0; index--) {
        const segment = result.segments[index];
        const removed = Math.min(segment.heightCm - 10, -difference);
        segment.heightCm -= removed;
        difference += removed;
      }
    }
  }
  result.openingHeightCm = openingHeightCm;
  validatePresetConfiguration(kind, result);
  return result;
}

/**
 * 境界を移動し隣接する二要素の高さを変更する。
 * @param kind 建具種類
 * @param config 元の素材構成
 * @param boundary 上側要素の位置
 * @param upperHeight 上側要素の変更後の高さ
 * @returns 変更後の独立した設定
 */
export function resizeBoundary(
  kind: FixtureKind,
  config: Configuration,
  boundary: number,
  upperHeight: number,
): Configuration {
  const result = structuredClone(config);
  if (
    result.treatment !== 'materials' ||
    !Number.isInteger(boundary) ||
    boundary < 0 ||
    boundary >= result.segments.length - 1
  ) {
    throw new Error('素材の境界が不正です。');
  }
  const upper = result.segments[boundary];
  const lower = result.segments[boundary + 1];
  const total = upper.heightCm + lower.heightCm;
  upper.heightCm = upperHeight;
  lower.heightCm = total - upperHeight;
  validatePresetConfiguration(kind, result);
  return result;
}

/**
 * 素材要素を別の順序に移す。
 * @param kind 建具種類
 * @param config 元の素材構成
 * @param from 移動元
 * @param to 移動先
 * @returns 変更後の独立した設定
 */
export function moveSegment(kind: FixtureKind, config: Configuration, from: number, to: number): Configuration {
  const result = structuredClone(config);
  if (
    result.treatment !== 'materials' ||
    !Number.isInteger(from) ||
    !Number.isInteger(to) ||
    from < 0 ||
    to < 0 ||
    from >= result.segments.length ||
    to >= result.segments.length
  ) {
    throw new Error('素材の位置が不正です。');
  }
  const [segment] = result.segments.splice(from, 1);
  result.segments.splice(to, 0, segment);
  validatePresetConfiguration(kind, result);
  return result;
}

/**
 * 素材を一つ外し、残る素材がある場合は隣の素材へ高さを引き継ぐ。
 * @param kind 建具種類
 * @param config 元の素材構成
 * @param index 削除する位置
 * @returns 変更後の独立した設定
 */
export function removeSegment(kind: FixtureKind, config: Configuration, index: number): Configuration {
  const result = structuredClone(config);
  if (result.treatment !== 'materials' || !Number.isInteger(index) || index < 0 || index >= result.segments.length) {
    throw new Error('削除する素材が不正です。');
  }
  if (result.segments.length === 1) {
    return {
      ...(result.fitToCeiling === undefined ? {} : { fitToCeiling: result.fitToCeiling }),
      sillHeightCm: result.sillHeightCm,
      openingHeightCm: result.openingHeightCm,
      treatment: 'opening',
    };
  }
  const [removed] = result.segments.splice(index, 1);
  const target = Math.min(index, result.segments.length - 1);
  result.segments[target].heightCm += removed.heightCm;
  validatePresetConfiguration(kind, result);
  return result;
}

/**
 * 選択された要素を二つに分け、新素材を挿入する。
 * @param kind 建具種類
 * @param config 元の素材構成
 * @param index 分ける素材の位置
 * @param materialId 新素材
 * @param newHeight 新素材の高さ
 * @param before 新素材を上に置くか
 * @returns 変更後の独立した設定
 */
export function splitSegment(
  kind: FixtureKind,
  config: Configuration,
  index: number,
  materialId: MaterialId,
  newHeight: number,
  before: boolean,
): Configuration {
  const result = structuredClone(config);
  if (
    result.treatment !== 'materials' ||
    !Number.isInteger(index) ||
    index < 0 ||
    index >= result.segments.length ||
    !Object.hasOwn(MATERIALS, materialId)
  ) {
    throw new Error('分割する素材が不正です。');
  }
  const original = result.segments[index];
  const added: Segment = { materialId, heightCm: newHeight };
  original.heightCm -= newHeight;
  result.segments.splice(index + (before ? 0 : 1), 0, added);
  validatePresetConfiguration(kind, result);
  return result;
}
