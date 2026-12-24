/**
 * @file 作品ごとの一時領域を管理し、所有者と書き込み世代を照合する。
 * @see [作品の作業領域](../../docs/specs/L2/io.workspace.md)
 */
import { randomUUID } from 'node:crypto';
import { mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { readFile, rename, rm, unlink, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

type Session = { owner: number; directory: string; writing: Set<string> };
type Revision = { generation: number; content: string };
type PreparedFiles = [string, Uint8Array<ArrayBuffer>][];
const preparedLimit = 100 * 1024 * 1024;
const tilePath =
  /^tiles\/regions\/[0-9a-f-]{36}(?:\/floorplans\/[0-9a-f-]{36}\/(?:0|[1-9]\d*))?\/(?:index\.json|(?:terrain|stairs|floors|site|labels\/[0-9a-f-]{36})\/[1-9]\d*\.png)$/;

export class Workspace {
  private readonly root: string;
  private directory?: string;
  private readonly sessions = new Map<string, Session>();

  /**
   * 一時領域の配置先を設定する。
   * @param root アプリ専用の一時領域
   * @returns なし
   */
  constructor(root: string) {
    this.root = root;
  }

  /**
   * 終了済みプロセスの残存領域を除去する。
   * @param なし
   * @returns なし
   */
  sweep(): void {
    mkdirSync(this.root, { recursive: true, mode: 0o700 });
    for (const entry of readdirSync(this.root, { withFileTypes: true })) {
      const match = /^run-([1-9][0-9]*)-[A-Za-z0-9]{6}$/.exec(entry.name);
      if (!entry.isDirectory() || !match) {
        continue;
      }
      const pid = Number(match[1]);
      if (!Number.isSafeInteger(pid) || pid > 0x7fffffff) {
        continue;
      }
      try {
        process.kill(pid, 0);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ESRCH') {
          rmSync(join(this.root, entry.name), { recursive: true, force: true });
        }
      }
    }
  }

  /**
   * ウィンドウに属する空の作業セッションを作る。
   * @param owner WebContents ID
   * @returns セッションID
   */
  create(owner: number): string {
    if (!this.directory) {
      this.sweep();
      this.directory = mkdtempSync(join(this.root, `run-${process.pid}-`));
    }
    const id = randomUUID();
    const directory = join(this.directory, id);
    mkdirSync(directory, { mode: 0o700 });
    this.sessions.set(id, { owner, directory, writing: new Set() });
    return id;
  }

  /**
   * 所有者とセッションの一致を確認する。
   * @param owner WebContents ID
   * @param id セッションID
   * @returns 作業セッション
   */
  private session(owner: number, id: unknown): Session {
    const session = typeof id === 'string' ? this.sessions.get(id) : undefined;
    if (!session || session.owner !== owner) {
      throw new Error('作業セッションが無効です。');
    }
    return session;
  }

  /**
   * 許可された論理キーをファイル名に変換する。
   * @param session 作業セッション
   * @param key 論理キー
   * @returns ファイルパス
   */
  private path(session: Session, key: unknown): string {
    if (typeof key !== 'string' || !/^(world|shared|history|(?:region|floorplan)-[a-z0-9][a-z0-9-]{0,79})$/.test(key)) {
      throw new Error('作業データの識別子が不正です。');
    }
    return join(session.directory, `${key}.json`);
  }

  /**
   * 確定した作業データを読み込む。
   * @param owner WebContents ID
   * @param id セッションID
   * @param key 論理キー
   * @returns 作業データまたは未作成を示すnull
   */
  async read(owner: number, id: unknown, key: unknown): Promise<Revision | null> {
    const path = this.path(this.session(owner, id), key);
    try {
      return JSON.parse(await readFile(path, 'utf8')) as Revision;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        return null;
      }
      throw error;
    }
  }

  /**
   * 一致する世代に対して作業データを原子的に確定する。
   * @param owner WebContents ID
   * @param id セッションID
   * @param key 論理キー
   * @param expected 現在の世代、未作成は0
   * @param content 編集データ
   * @returns 確定した世代
   */
  async write(owner: number, id: unknown, key: unknown, expected: unknown, content: unknown): Promise<number> {
    const session = this.session(owner, id);
    const path = this.path(session, key);
    if (
      typeof expected !== 'number' ||
      !Number.isSafeInteger(expected) ||
      expected < 0 ||
      expected >= Number.MAX_SAFE_INTEGER ||
      typeof content !== 'string'
    ) {
      throw new Error('作業データの書き込み要求が不正です。');
    }
    if (session.writing.has(path)) {
      throw new Error('作業データを確定中です。');
    }
    session.writing.add(path);
    const temporary = join(session.directory, `pending-${randomUUID()}`);
    try {
      const current = await this.read(owner, id, key);
      if ((current?.generation ?? 0) !== expected) {
        throw new Error('作業データの世代が一致しません。');
      }
      const generation = expected + 1;
      await writeFile(temporary, JSON.stringify({ generation, content }), { flag: 'wx', mode: 0o600 });
      await rename(temporary, path);
      return generation;
    } finally {
      try {
        await unlink(temporary);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
          console.error('一時書き込みの整理に失敗しました。', error);
        }
      }
      session.writing.delete(path);
    }
  }

  /**
   * 検証済み地域・間取りの格納先を返す。
   * @param session 作業セッション
   * @param key 論理キー
   * @returns 作業ディレクトリ
   */
  private preparedPath(session: Session, key: unknown): string {
    if (typeof key !== 'string' || !/^(?:region|floorplan)-[0-9a-f-]{36}$/.test(key)) {
      throw new Error('検証済み作業データの識別子が不正です。');
    }
    return join(session.directory, 'prepared-' + key);
  }

  /**
   * 検証結果とタイルを一組として確定する。
   * @param owner 所有者
   * @param id セッションID
   * @param key 論理キー
   * @param content 編集項目
   * @param files タイルと目録
   * @returns 完了
   */
  async writePrepared(owner: number, id: unknown, key: unknown, content: unknown, files: unknown): Promise<void> {
    const session = this.session(owner, id);
    const path = this.preparedPath(session, key);
    if (typeof content !== 'string' || !Array.isArray(files) || !files.length || files.length >= 0xffff) {
      throw new Error('検証済み作業データが不正です。');
    }
    const entries = new Map<string, Uint8Array>();
    let size = Buffer.byteLength(content);
    for (const entry of files) {
      if (
        !Array.isArray(entry) ||
        entry.length !== 2 ||
        typeof entry[0] !== 'string' ||
        entry[0].length > 240 ||
        !tilePath.test(entry[0]) ||
        entries.has(entry[0]) ||
        !(entry[1] instanceof Uint8Array)
      ) {
        throw new Error('作業領域のタイルが不正です。');
      }
      const [name, bytes] = entry as [string, Uint8Array];
      size += bytes.byteLength;
      if (size > preparedLimit) {
        throw new Error('検証済み作業データのサイズが上限を超えました。');
      }
      entries.set(name, bytes);
    }
    if (session.writing.has(path)) {
      throw new Error('検証済み作業データを確定中です。');
    }
    const pending = mkdtempSync(join(session.directory, 'prepared-pending-'));
    const directories = new Set<string>();
    session.writing.add(path);
    try {
      for (const name of entries.keys()) {
        directories.add(dirname(join(pending, name)));
      }
      for (const directory of directories) {
        mkdirSync(directory, { recursive: true, mode: 0o700 });
      }
      for (const [name, bytes] of entries) {
        await writeFile(join(pending, name), bytes, { mode: 0o600 });
      }
      await writeFile(join(pending, 'model.json'), JSON.stringify({ content, names: [...entries.keys()] }), {
        mode: 0o600,
      });
      await rename(pending, path);
    } finally {
      session.writing.delete(path);
      await rm(pending, { recursive: true, force: true });
    }
  }

  /**
   * 確定した編集項目とタイルを読み戻す。
   * @param owner 所有者
   * @param id セッションID
   * @param key 論理キー
   * @returns 検証済みの一組
   */
  async readPrepared(owner: number, id: unknown, key: unknown): Promise<{ content: string; files: PreparedFiles }> {
    const path = this.preparedPath(this.session(owner, id), key);
    const { content, names } = JSON.parse(await readFile(join(path, 'model.json'), 'utf8')) as {
      content: string;
      names: string[];
    };
    const files: PreparedFiles = [];
    for (const name of names) {
      if (!tilePath.test(name)) {
        throw new Error('作業領域のタイルが不正です。');
      }
      files.push([name, new Uint8Array(await readFile(join(path, name)))]);
    }
    return { content, files };
  }

  /**
   * 所有する作業セッションを破棄する。
   * @param owner WebContents ID
   * @param id セッションID
   * @returns なし
   */
  release(owner: number, id: string): void {
    const session = this.session(owner, id);
    rmSync(session.directory, { recursive: true, force: true });
    this.sessions.delete(id);
  }

  /**
   * 確定済みの作業ファイルだけを削除する。
   * @param owner WebContents ID
   * @param id セッションID
   * @param key 論理キー
   * @returns なし
   */
  discard(owner: number, id: unknown, key: unknown): void {
    const session = this.session(owner, id);
    const path = this.path(session, key);
    if (session.writing.has(path)) {
      throw new Error('作業データを確定中です。');
    }
    rmSync(path, { force: true });
  }

  /**
   * 閉じたウィンドウに属する作業領域を破棄する。
   * @param owner WebContents ID
   * @returns なし
   */
  releaseOwner(owner: number): void {
    for (const [id, session] of this.sessions) {
      if (session.owner !== owner) {
        continue;
      }
      try {
        this.release(owner, id);
      } catch (error) {
        console.error('作業セッションの整理に失敗しました。', error);
      }
    }
  }

  /**
   * 今回の起動で作成した作業領域を破棄する。
   * @param なし
   * @returns なし
   */
  close(): void {
    if (this.directory) {
      rmSync(this.directory, { recursive: true, force: true });
    }
    this.directory = undefined;
    this.sessions.clear();
  }
}
