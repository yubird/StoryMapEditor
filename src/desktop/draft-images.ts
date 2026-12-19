import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

type Entry = { imagePath: string; lastUsedAt: string };
type Registry = Record<string, Entry>;
const uuid = /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/;

/** PNGの署名・寸法・アニメーション用チャンクをデコード前に検査する。@param bytes 入力 @returns なし */
export function checkDraftPng(bytes: Buffer): void {
  const invalid = new Error('静止PNG画像を選択してください。');
  if (bytes.length < 33 || bytes.toString('hex',0,8) !== '89504e470d0a1a0a' ||
      bytes.readUInt32BE(8) !== 13 || bytes.toString('latin1',12,16) !== 'IHDR') throw invalid;
  for (const n of [bytes.readUInt32BE(16),bytes.readUInt32BE(20)]) {
    if (!n || n > 4096) throw new Error('画像の幅と高さはそれぞれ4,096px以下にしてください。');
  }
  let pixels = false;
  for (let i = 8; i + 12 <= bytes.length;) {
    const size = bytes.readUInt32BE(i), type = bytes.toString('latin1',i+4,i+8);
    i += size + 12;
    if (['acTL','fcTL','fdAT'].includes(type)) throw invalid;
    if (type === 'IDAT') pixels = true;
    if (type === 'IEND' && pixels && !size && i === bytes.length) return;
  }
  throw invalid;
}

/** パスの登録と参照をメインプロセスに限定する。 */
export class DraftRegistry {
  private readonly directory: string;
  private readonly path: string;
  /** 対応表の場所を決める。@param directory アプリ設定フォルダ @returns 対応表 */
  constructor(directory: string) { this.directory=directory; this.path = join(directory,'draft-images.json'); }

  /** 破損した対応表を空の一覧で上書きしない。@param なし @returns 登録一覧 */
  private read(): Registry {
    let data: Registry;
    try { data = JSON.parse(readFileSync(this.path,'utf8')); }
    catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return {}; throw new Error('下書き画像の対応表を読み込めません。'); }
    const invalid = new Error('下書き画像の対応表が不正です。');
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw invalid;
    for (const [id,item] of Object.entries(data)) {
      if (!uuid.test(id) || typeof item?.imagePath !== 'string' || !isAbsolute(item.imagePath) ||
          typeof item.lastUsedAt !== 'string' || !Number.isFinite(Date.parse(item.lastUsedAt))) throw invalid;
    }
    return data;
  }

  /** 他のプロセスの変更を取り込んでから一括置換する。@param change 登録操作 @returns なし */
  private update(change: (items: Registry) => void): void {
    mkdirSync(this.directory,{recursive:true,mode:0o700});
    const lock = new DatabaseSync(join(this.directory,'settings-write.sqlite'),{timeout:2000});
    const temporary = this.path + '.' + randomUUID();
    try {
      lock.exec('BEGIN IMMEDIATE');
      const items = this.read();
      change(items);
      writeFileSync(temporary,JSON.stringify(items,null,2)+'\n',{mode:0o600,flag:'wx'});
      renameSync(temporary,this.path);
    } finally { lock.close(); rmSync(temporary,{force:true}); }
  }

  /** 設定画面と拡張パネル用の参照状態を取得する。@param なし @returns 登録一覧 */
  async list() {
    const result = [];
    for (const [id,entry] of Object.entries(this.read())) {
      let available = false;
      try { available = (await stat(entry.imagePath)).isFile(); } catch { /* 参照不可の登録も残す。 */ }
      result.push({id,...entry,available});
    }
    return result;
  }

  /** ファイル選択と登録済みIDの参照に同じ検査を適用する。@param path ローカルパス @returns 静止PNG */
  async png(path: string): Promise<Buffer> {
    if (!(await stat(path)).isFile()) throw new Error('画像ファイルがありません。');
    const contents = await readFile(path);
    checkDraftPng(contents);
    return contents;
  }

  /** 選択・検証済みのファイルに新規IDを与える。@param imagePath 利用者が選択したパス @returns 新規ID */
  add(imagePath: string): string {
    const id = randomUUID();
    this.update(/** 既存登録を残して追加する。@param items 一覧 @returns なし */ items => { items[id] = {imagePath,lastUsedAt:new Date().toISOString()}; });
    return id;
  }

  /** 登録済みIDだけを解決し、読み込み中に削除された画像は返さない。@param id 作品内のID @param recordUse 図面での使用日時を更新するか @returns 画像 */
  async load(id: string, recordUse = true): Promise<Buffer> {
    const entry = uuid.test(id) && this.read()[id];
    if (!entry) throw new Error('未登録の下書き画像です。');
    const bytes = await this.png(entry.imagePath);
    if (!recordUse) {
      if (this.read()[id]?.imagePath !== entry.imagePath) throw new Error('登録が変更されました。');
      return bytes;
    }
    this.update(/** 成功した読み込みを記録する。@param items 最新登録 @returns なし */ items => {
      if (items[id]?.imagePath !== entry.imagePath) throw new Error('登録が変更されました。');
      items[id].lastUsedAt = new Date().toISOString();
    });
    return bytes;
  }

  /** 元画像には触れず選択された登録を削除する。@param ids 対象一覧 @returns なし */
  remove(ids: string[]): void {
    if (!Array.isArray(ids) || ids.some(/** IDを検査する。@param id 登録ID @returns 不正か */ id => typeof id !== 'string' || !uuid.test(id))) throw new Error('登録IDが不正です。');
    this.update(/** 対象だけ除く。@param items 最新登録 @returns なし */ items => { for (const id of ids) delete items[id]; });
  }
}
