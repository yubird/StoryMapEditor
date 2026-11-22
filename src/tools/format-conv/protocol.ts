/** 変換アプリ自身の版と、対応する最新データ形式。 */
export const CONVERTER_VERSION = '0.20.0';
export const LATEST_FORMAT = { formatVersion: 5, subsetVersion: 0 } as const;
export interface DataFormat { formatVersion: number; subsetVersion: number }
export interface RemovalTarget { floorPath: (string | number)[]; collection: 'fixtures' | 'objects'; id: string }
export interface ConversionIssue {
  path: string; message: string; removable: boolean; removal?: string;
  facilityName?: string; level?: string; elementName?: string; target?: RemovalTarget;
}
export interface InspectionSummary {
  name: string;
  format: DataFormat;
  status: 'convertible' | 'latest' | 'newer' | 'unsupported' | 'damaged';
  issues: ConversionIssue[];
}
export interface SaveResult { canceled?: boolean; path?: string; format?: DataFormat; removed?: string[]; error?: string }
export interface ConverterBridge {
  inspect(path: string): Promise<InspectionSummary>;
  choose(): Promise<InspectionSummary | null>;
  save(repair: boolean): Promise<SaveResult>;
  pathForFile(file: File): string;
  onOpen(callback: () => void): void;
}
declare global { interface Window { formatConv: ConverterBridge } }

/** 形式番号を画面表示用の文字列にする。@param format データ形式 @returns v付き番号 */
export function formatLabel(format: DataFormat): string { return `v${format.formatVersion}.${format.subsetVersion}`; }

/** 形式番号の組を世代、subsetの順で比較する。@param left 比較元 @param right 比較先 @returns 小さい場合は負、同値は0、大きい場合は正 */
export function compareFormats(left: DataFormat, right: DataFormat): number {
  return left.formatVersion - right.formatVersion || left.subsetVersion - right.subsetVersion;
}
