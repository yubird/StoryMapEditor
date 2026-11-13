import type { PackageDocuments } from '../../features/persistence/package-schema.ts';
import { compareFormats, formatLabel, type DataFormat } from './protocol.ts';
import { jsonObject, errorMessage } from './json.ts';

export interface ConversionStep {
  from: DataFormat;
  to: DataFormat;
  /** この段階の内容だけを変換する。形式番号は実行側が更新する。@param documents 作業用JSON @returns 完了 */
  convert(documents: PackageDocuments): void | Promise<void>;
}

/** マニフェストの形式番号を厳密に読む。@param manifest マニフェスト @returns 形式番号 */
export function readDataFormat(manifest: unknown): DataFormat {
  const format = jsonObject(jsonObject(jsonObject(manifest).fileInfo).format);
  for (const key of ['formatVersion', 'subsetVersion']) {
    if (!Number.isSafeInteger(format[key]) || (format[key] as number) < (key === 'formatVersion' ? 1 : 0)) throw new Error('データフォーマットの番号が不正です。');
  }
  return { formatVersion: format.formatVersion as number, subsetVersion: format.subsetVersion as number };
}

/** 登録した直列の手順から対象までの経路を組む。分岐と後退は許さない。@param source 入力形式 @param target 到達形式 @param steps 登録手順（配列順に依存しない） @returns 手順、経路がなければnull */
export function conversionPath(source: DataFormat, target: DataFormat, steps: readonly ConversionStep[]): ConversionStep[] | null {
  const routes = new Map<string, ConversionStep>();
  for (const step of steps) {
    readDataFormat({ fileInfo: { format: step.from } }); readDataFormat({ fileInfo: { format: step.to } });
    const key = formatLabel(step.from);
    if (routes.has(key)) throw new Error(`変換手順の入力形式が重複しています: ${key}`);
    if (compareFormats(step.from, step.to) >= 0) throw new Error(`変換手順は新しい形式へ進む必要があります: ${key}`);
    routes.set(key, step);
  }
  const path: ConversionStep[] = []; let current = source;
  while (compareFormats(current, target) !== 0) {
    const step = routes.get(formatLabel(current));
    if (!step || compareFormats(step.to, target) > 0) return null;
    path.push(step); current = step.to;
  }
  return path;
}

/** 元データの複製に変換手順を順番に適用する。失敗時は以降を実行しない。@param documents 入力JSON @param target 到達形式 @param steps 登録手順 @returns 全手順に成功したJSON */
export async function runConversionChain(documents: PackageDocuments, target: DataFormat, steps: readonly ConversionStep[]): Promise<PackageDocuments> {
  const source = readDataFormat(documents['manifest.json']), path = conversionPath(source, target, steps);
  if (!path) throw new Error(`${formatLabel(source)}から${formatLabel(target)}への変換手順がありません。`);
  const result = structuredClone(documents);
  for (const step of path) {
    try {
      await step.convert(result);
      jsonObject(jsonObject(result['manifest.json']).fileInfo).format = { ...step.to };
    } catch (error) { throw new Error(`${formatLabel(step.from)} → ${formatLabel(step.to)}の変換に失敗しました: ${errorMessage(error)}`); }
  }
  return result;
}
