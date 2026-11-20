import { randomUUID } from 'node:crypto';
import { mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

type Session = { owner: number; directory: string; writing: Set<string> };
type Revision = { generation: number; content: string };

export class Workspace {
  private readonly root: string;
  private directory?: string;
  private readonly sessions = new Map<string, Session>();

  /** 一時領域の配置先を設定する。@param root アプリ専用の一時領域 @returns なし */
  constructor(root: string) { this.root = root; }

  /** 終了済みプロセスの残存領域を除去する。@param なし @returns なし */
  sweep(): void {
    mkdirSync(this.root, { recursive: true, mode: 0o700 });
    for (const entry of readdirSync(this.root, { withFileTypes: true })) {
      const match = /^run-([1-9][0-9]*)-[A-Za-z0-9]{6}$/.exec(entry.name);
      if (!entry.isDirectory() || !match) continue;
      const pid = Number(match[1]);
      if (!Number.isSafeInteger(pid) || pid > 0x7fffffff) continue;
      try {
        process.kill(pid, 0);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ESRCH') rmSync(join(this.root, entry.name), { recursive: true, force: true });
      }
    }
  }

  /** ウィンドウに属する空の作業セッションを作る。@param owner WebContents ID @returns セッションID */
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

  /** 所有者とセッションの一致を確認する。@param owner WebContents ID @param id セッションID @returns 作業セッション */
  private session(owner: number, id: unknown): Session {
    const session = typeof id === 'string' ? this.sessions.get(id) : undefined;
    if (!session || session.owner !== owner) throw new Error('作業セッションが無効です。');
    return session;
  }

  /** 許可された論理キーをファイル名に変換する。@param session 作業セッション @param key 論理キー @returns ファイルパス */
  private path(session: Session, key: unknown): string {
    if (typeof key !== 'string' || !/^(world|shared|history|(?:region|floorplan)-[a-z0-9][a-z0-9-]{0,79})$/.test(key)) {
      throw new Error('作業データの識別子が不正です。');
    }
    return join(session.directory, `${key}.json`);
  }

  /** 確定した作業データを読み込む。@param owner WebContents ID @param id セッションID @param key 論理キー @returns 作業データまたは未作成を示すnull */
  async read(owner: number, id: unknown, key: unknown): Promise<Revision | null> {
    const path = this.path(this.session(owner, id), key);
    try {
      return JSON.parse(await readFile(path, 'utf8')) as Revision;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw error;
    }
  }

  /** 一致する世代に対して作業データを原子的に確定する。@param owner WebContents ID @param id セッションID @param key 論理キー @param expected 現在の世代、未作成は0 @param content 編集データ @returns 確定した世代 */
  async write(owner: number, id: unknown, key: unknown, expected: unknown, content: unknown): Promise<number> {
    const session = this.session(owner, id);
    const path = this.path(session, key);
    if (typeof expected !== 'number' || !Number.isSafeInteger(expected) || expected < 0 || expected >= Number.MAX_SAFE_INTEGER || typeof content !== 'string') {
      throw new Error('作業データの書き込み要求が不正です。');
    }
    if (session.writing.has(path)) throw new Error('作業データを確定中です。');
    session.writing.add(path);
    const temporary = join(session.directory, `pending-${randomUUID()}`);
    try {
      const current = await this.read(owner, id, key);
      if ((current?.generation ?? 0) !== expected) throw new Error('作業データの世代が一致しません。');
      const generation = expected + 1;
      await writeFile(temporary, JSON.stringify({ generation, content }), { flag: 'wx', mode: 0o600 });
      await rename(temporary, path);
      return generation;
    } finally {
      try {
        await unlink(temporary);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') console.error('一時書き込みの整理に失敗しました。', error);
      }
      session.writing.delete(path);
    }
  }

  /** 所有する作業セッションを破棄する。@param owner WebContents ID @param id セッションID @returns なし */
  release(owner: number, id: string): void {
    const session = this.session(owner, id);
    rmSync(session.directory, { recursive: true, force: true });
    this.sessions.delete(id);
  }

  /** 確定済みの作業ファイルだけを削除する。@param owner WebContents ID @param id セッションID @param key 論理キー @returns なし */
  discard(owner: number, id: unknown, key: unknown): void {
    const session = this.session(owner, id), path = this.path(session, key);
    if (session.writing.has(path)) throw new Error('作業データを確定中です。');
    rmSync(path, { force: true });
  }

  /** 閉じたウィンドウに属する作業領域を破棄する。@param owner WebContents ID @returns なし */
  releaseOwner(owner: number): void {
    for (const [id, session] of this.sessions) {
      if (session.owner !== owner) continue;
      try {
        this.release(owner, id);
      } catch (error) {
        console.error('作業セッションの整理に失敗しました。', error);
      }
    }
  }

  /** 今回の起動で作成した作業領域を破棄する。@param なし @returns なし */
  close(): void {
    if (this.directory) rmSync(this.directory, { recursive: true, force: true });
    this.directory = undefined;
    this.sessions.clear();
  }
}
