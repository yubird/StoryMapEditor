/**
 * @file 地域単体と作品の形式番号および追加項目の受理条件を管理する。
 * @see [関連仕様](../../../docs/specs/L1/io.package-file.md)
 */
/** 地域単体の内部形式。作品全体の保存形式とは独立する。 */
export const PACKAGE_FORMAT = { formatVersion: 5, subsetVersion: 1 } as const;
/** 作品全体の書き出し形式と、本体・地域検証Workerが直接読める形式。 */
export const TILED_WORK_FORMAT = { formatVersion: 15, subsetVersion: 1 } as const;
export const READABLE_WORK_FORMATS = [{ formatVersion: 15, subsetVersion: 0 }, TILED_WORK_FORMAT] as const;

export interface PackageFormat {
  formatVersion: number;
  subsetVersion: number;
}

/**
 * 形式番号の組を読み、整数と範囲を検証する。
 * @param value マニフェストの形式番号
 * @returns 形式番号
 */
export function readPackageFormat(value: unknown): PackageFormat {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('データフォーマットの番号が不正です。');
  }
  const data = value as Record<string, unknown>;
  if (
    !Number.isSafeInteger(data.formatVersion) ||
    (data.formatVersion as number) < 1 ||
    !Number.isSafeInteger(data.subsetVersion) ||
    (data.subsetVersion as number) < 0
  ) {
    throw new Error('データフォーマットの番号が不正です。');
  }
  return { formatVersion: data.formatVersion as number, subsetVersion: data.subsetVersion as number };
}

/**
 * 本体の対応番号を確認し、新しい形式にはアプリの更新を案内する。
 * @param value マニフェストの形式番号
 * @returns 対応する形式番号
 */
export function requirePackageFormat(value: unknown): PackageFormat {
  const format = readPackageFormat(value);
  const label = `v${format.formatVersion}.${format.subsetVersion}`;
  if (format.formatVersion < PACKAGE_FORMAT.formatVersion) {
    throw new Error(`対応していないデータフォーマット ${label} です。`);
  }
  if (format.formatVersion > PACKAGE_FORMAT.formatVersion) {
    throw new Error(`対応していないデータフォーマット ${label} です。対応する新しいStoryMapEditorへ更新してください。`);
  }
  if (format.subsetVersion > PACKAGE_FORMAT.subsetVersion) {
    throw new Error(
      `対応していない新しいサブセット ${label} です。一部の機能が制限される可能性があり、この版では安全な保存を保証できないため開けません。新しいStoryMapEditorへ更新してください。`,
    );
  }
  return format;
}

/**
 * 本体で直接開ける作品の形式番号の組を照合する。
 * @param format 検証済みの形式番号
 * @returns 本体で読み込み可能なら真
 */
export function isReadableWorkFormat(format: PackageFormat): boolean {
  for (const candidate of READABLE_WORK_FORMATS) {
    if (format.formatVersion === candidate.formatVersion && format.subsetVersion === candidate.subsetVersion) {
      return true;
    }
  }
  return false;
}

/**
 * 作品の戸の基準天井高と矩形の寸法補正を受理する組を確認する。
 * @param format 読み込む作品の形式
 * @returns 追加項目を使用できるか
 */
export function supportsDimensionSettings(format: PackageFormat): boolean {
  return (format.formatVersion === 14 && format.subsetVersion === 1) || supportsRailRoutes(format);
}

/**
 * 軌道用の移動手段と地域の軌道ルートを使用できる形式を照合する。
 * @param format 元の作品形式
 * @returns 軌道ルート対応の有無
 */
export function supportsRailRoutes(format: PackageFormat): boolean {
  return format.formatVersion === 15 && (format.subsetVersion === 0 || format.subsetVersion === 1);
}

/**
 * 地形パレットで草を使用できる形式を照合する。
 * @param format 読み込み元の作品形式
 * @returns 草を使用できるか
 */
export function supportsGrass(format: PackageFormat): boolean {
  return format.formatVersion === 15 && format.subsetVersion === 1;
}

/**
 * 下書き画像を保存できる形式の組を確認する。
 * @param format 目録の形式
 * @returns 下書き対応の有無
 */
export function supportsDraftImages(format: PackageFormat): boolean {
  return (
    (format.formatVersion === 13 && format.subsetVersion === 1) ||
    (format.formatVersion === 14 && (format.subsetVersion === 0 || format.subsetVersion === 1)) ||
    isReadableWorkFormat(format)
  );
}

/**
 * 形式更新前の間取りに新形式専用の寸法補正が混入していないか確認する。
 * @param floor 一階分の保存データ
 * @param format 元作品の形式。地域単体の内部形式では省略
 * @returns なし
 */
export function checkObjectFormat(floor: Record<string, unknown>, format?: PackageFormat): void {
  if (!format || supportsDimensionSettings(format) || !Array.isArray(floor.objects)) {
    return;
  }
  for (const item of floor.objects) {
    if (item && typeof item === 'object' && 'rectTrim' in item) {
      throw new Error('この保存形式では家具・景観の寸法補正を使用できません。');
    }
  }
}
