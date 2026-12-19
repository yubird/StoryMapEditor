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
  private readonly verified = new Map<string,string>();
  private readonly canDecode?: (bytes:Buffer)=>boolean;

  /** 対応表の場所を決める。@param directory アプリ設定フォルダ @param canDecode 本体の画像デコーダーによる検査 @returns 対応表 */
  constructor(directory: string, canDecode?: (bytes:Buffer)=>boolean) {
    this.directory=directory;
    this.path=join(directory,'draft-images.json');
    this.canDecode=canDecode;
  }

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

  /** 同じパスでの上書きとファイルの置き換えを検出する。@param path 画像パス @returns ファイルの識別情報と更新状態 */
  private async stamp(path:string):Promise<string> {
    const file=await stat(path,{bigint:true});
    if (!file.isFile()) throw new Error('画像ファイルがありません。');
    return [file.dev,file.ino,file.size,file.mtimeNs,file.ctimeNs].join('/');
  }

  /** 寸法・形式の検査後、変更のあった画像だけ展開できるか調べる。@param path 画像パス @param stamp 読み込み前の更新状態 @returns 静止PNG */
  private async png(path:string,stamp:string):Promise<Buffer> {
    const contents=await readFile(path);
    checkDraftPng(contents);
    if (this.verified.get(path)!==stamp) {
      if (this.canDecode && !this.canDecode(contents)) throw new Error('PNG画像を読み込めません。');
      this.verified.set(path,stamp);
    }
    return contents;
  }

  /** 最終使用日を変更せず、同一パスは一覧内で一度だけ調べる。@param ids 作品の登録ID。省略時は全件 @returns 参照状態付き登録一覧 */
  async list(ids?:string[]) {
    const result=[], entries=Object.entries(this.read()), selected=ids && new Set(ids);
    const paths=new Set(entries.map(/** 登録中のパスを集める。@param pair 登録 @returns 画像パス */ ([,entry])=>entry.imagePath));
    for (const path of this.verified.keys()) if (!paths.has(path)) this.verified.delete(path);
    const checked=new Map<string,string|undefined>();
    for (const [id,entry] of entries) {
      if (selected && !selected.has(id)) continue;
      const path=entry.imagePath;
      if (!checked.has(path)) {
        try {
          const stamp=await this.stamp(path);
          if (this.verified.get(path)!==stamp) await this.png(path,stamp);
          checked.set(path,stamp);
        } catch {
          this.verified.delete(path);
          checked.set(path,undefined);
        }
      }
      const stamp=checked.get(path);
      result.push({id,...entry,available:stamp!==undefined,stamp});
    }
    return result;
  }

  /** 選択した画像を検証して登録する。@param path 選択したパス @returns 新規IDと検証時の更新状態 */
  async register(path:string) {
    const stamp=await this.stamp(path);
    await this.png(path,stamp);
    return {id:this.add(path),stamp};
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
    const bytes = await this.png(entry.imagePath,await this.stamp(entry.imagePath));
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
