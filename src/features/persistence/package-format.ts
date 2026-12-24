/** 本体が読み書きするパッケージ形式。アプリ番号とは独立する。 */
export const PACKAGE_FORMAT = { formatVersion: 5, subsetVersion: 1 } as const;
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
 * 下書き画像を保存できる形式の組を確認する。
 * @param format 目録の形式
 * @returns 下書き対応の有無
 */
export function supportsDraftImages(format: PackageFormat): boolean {
  return (
    (format.formatVersion === 13 && format.subsetVersion === 1) ||
    (format.formatVersion === 14 && format.subsetVersion === 0)
  );
}
