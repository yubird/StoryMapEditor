import { _electron, expect, type Page } from '@playwright/test';
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { readPackageModel } from './package-model.mts';
import { selectFacility } from '../tests/helpers/canvas.ts';
import type { Facility } from '../src/models/map.ts';

interface Span { kind: string; ms: number; size: number; startedAt?: number; endedAt?: number }
interface TimedState { armed: string | null; active: boolean; stage: string; start: number; ready: number; scheduled: boolean; spans: Span[] }
type TimedWindow = Window & { packageLoadTiming?: TimedState };
const executable = 'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor';
const input = 'migration/phase-10/岡山城下.smepkg', output = 'benchmarks/package-load-timing-20261103.json';
const bytes = await readFile(input), hash = createHash('sha256').update(bytes).digest('hex');
const raw = await readPackageModel(new Blob([await readFile('migration/phase-10/岡山城下.smepkg')])) as { facilities: Facility[] };
const facility = raw.facilities.find(matches); if (!facility) throw new Error('学舎がありません。');
/** 対象の学舎を取得する。@param value 施設 @returns 一致か */
function matches(value: Facility): boolean { return value.id === 'okayama-gakusha'; }

/** 画面内の解凍・JSON処理と操作開始・表示完了を計測する。@param なし @returns なし */
function instrument(): void {
  const state: TimedState = { armed: null, active: false, stage: '', start: 0, ready: 0, scheduled: false, spans: [] }; (window as TimedWindow).packageLoadTiming = state;
  const originalParse = JSON.parse, originalStringify = JSON.stringify, originalArrayBuffer = Blob.prototype.arrayBuffer, originalDecompression = DecompressionStream, originalDecode = TextDecoder.prototype.decode;
  JSON.parse = parse; JSON.stringify = stringify; Blob.prototype.arrayBuffer = arrayBuffer; TextDecoder.prototype.decode = decode;
  window.DecompressionStream = new Proxy(originalDecompression, {
    /** 解凍ストリームの処理時間を測る。@param target 元コンストラクター @param args 引数 @returns 解凍器 */
    construct(target, args): DecompressionStream {
      const stream = Reflect.construct(target, args) as DecompressionStream; if (!state.active) return stream;
      const start = performance.now(); let size = 0;
      const readable = stream.readable.pipeThrough(new TransformStream<Uint8Array<ArrayBuffer>, Uint8Array<ArrayBuffer>>({
        /** チャンクを転送してサイズを数える。@param chunk 内容 @param controller 出力先 @returns なし */
        transform(chunk, controller): void { size += chunk.byteLength; controller.enqueue(chunk); },
        /** 解凍完了を記録する。@param なし @returns なし */
        flush(): void { const end = performance.now(); state.spans.push({ kind: 'inflate', ms: end - start, size, startedAt: start, endedAt: end }); },
      }));
      Object.defineProperty(stream, 'readable', { value: readable }); return stream;
    },
  });
  /** JSON解析を測る。@param text JSON @param reviver 復元関数 @returns 解析結果 */
  function parse(text: string, reviver?: (this: unknown, key: string, value: unknown) => unknown): any {
    if (!state.active) return originalParse(text, reviver);
    const start = performance.now(); try { return originalParse(text, reviver); } finally { state.spans.push({ kind: 'json-parse', ms: performance.now() - start, size: text.length }); }
  }
  /** JSON文字列化を測る。@param value 対象 @param replacer 変換指定 @param space 整形指定 @returns JSON */
  function stringify(value: any, replacer?: any, space?: string | number): string {
    if (!state.active) return originalStringify(value, replacer, space);
    const start = performance.now(), text = originalStringify(value, replacer, space), baseline = value && typeof value === 'object' && 'floorplan' in value && 'palettes' in value;
    state.spans.push({ kind: baseline ? 'baseline-stringify' : 'json-stringify', ms: performance.now() - start, size: text?.length ?? 0 }); return text;
  }
  /** 圧縮バイト列の読み出しを測る。@param なし @returns バイト列 */
  async function arrayBuffer(this: Blob): Promise<ArrayBuffer> {
    if (!state.active) return originalArrayBuffer.call(this);
    const start = performance.now(); try { return await originalArrayBuffer.call(this); } finally { state.spans.push({ kind: 'blob-read', ms: performance.now() - start, size: this.size }); }
  }
  /** 解凍からCRC検証・文字列化完了までの区間を測る。@param input バイト列 @param options デコード指定 @returns 文字列 */
  function decode(this: TextDecoder, input?: AllowSharedBufferSource, options?: TextDecodeOptions): string {
    const result = originalDecode.call(this, input, options); if (!state.active || !input || input.byteLength < 10000) return result;
    for (let i = state.spans.length - 1; i >= 0; i--) {
      const span = state.spans[i]; if (span.kind !== 'inflate') continue;
      if (span.size === input.byteLength && span.startedAt !== undefined) state.spans.push({ kind: 'zip-through-decode', ms: performance.now() - span.startedAt, size: input.byteLength });
      break;
    }
    return result;
  }
  document.addEventListener('change', started, true); document.addEventListener('click', started, true);
  /** 対象操作を開始する。@param event 操作 @returns なし */
  function started(event: Event): void {
    const target = event.target;
    if (!state.armed || !(target instanceof Element)) return;
    if (state.armed === 'package' ? event.type !== 'change' || target.id !== 'file' : event.type !== 'click' || !target.closest('[data-action=floorplan]')) return;
    state.stage = state.armed; state.armed = null; state.active = true; state.start = performance.now(); state.ready = 0; state.scheduled = false; state.spans = [];
  }
  const observer = new MutationObserver(changed); observer.observe(document.body, { subtree: true, attributes: true, attributeFilter: ['open', 'hidden'] });
  /** 表示切替後の2フレーム目を完了とする。@param なし @returns なし */
  function changed(): void {
    if (!state.active || state.scheduled || document.querySelector('#loading-dialog[open]')) return;
    const plan = document.querySelector<HTMLElement>('#plan-tools')!, canvas = document.querySelector<HTMLElement>('#map-canvas')!;
    if (canvas.hidden || (state.stage === 'package' ? !plan.hidden : plan.hidden)) return;
    state.scheduled = true; requestAnimationFrame(first);
    /** 次の描画フレームを待つ。@param なし @returns なし */
    function first(): void { requestAnimationFrame(done); }
    /** 完了時刻を記録する。@param なし @returns なし */
    function done(): void { state.ready = performance.now(); state.active = false; }
  }
}
/** 次の操作の計測を準備する。@param stage 操作名 @returns なし */
function arm(stage: string): void { const state = (window as TimedWindow).packageLoadTiming!; state.active = false; state.armed = stage; state.ready = 0; state.scheduled = false; state.spans = []; }
/** 計測の完了を確認する。@param なし @returns 完了したか */
function finished(): boolean { return ((window as TimedWindow).packageLoadTiming?.ready ?? 0) > 0; }
/** 計測値を取得する。@param なし @returns 計測値 */
function take(): { stage: string; uiReadyMs: number; spans: Span[] } { const state = (window as TimedWindow).packageLoadTiming!; return { stage: state.stage, uiReadyMs: state.ready - state.start, spans: state.spans }; }
/** 操作間に一秒の静止期間を設ける。@param page 画面 @returns 完了 */
async function idle(page: Page): Promise<void> { await page.waitForTimeout(1000); }
/** 指定種別の時間を合計する。@param spans 区間列 @param kind 種別 @returns ミリ秒 */
function sum(spans: Span[], kind: string): number { let value = 0; for (const span of spans) if (span.kind === kind) value += span.ms; return value; }
const results: unknown[] = [];
for (let run = 1; run <= 3; run++) {
  const env: Record<string, string> = {}; for (const [key, value] of Object.entries(process.env)) if (key !== 'ELECTRON_RUN_AS_NODE' && value !== undefined) env[key] = value;
  const app = await _electron.launch({ executablePath: executable, env, timeout: 60000 });
  try {
    const page = await app.firstWindow(); await page.setViewportSize({ width: 1360, height: 900 }); await page.locator('#file').waitFor({ state: 'attached' }); await page.evaluate(instrument);
    await page.evaluate(arm, 'package'); await page.locator('#file').setInputFiles(input); await page.waitForFunction(finished, undefined, { timeout: 60000 }); await capture();
    await page.getByRole('button', { name: '全体表示', exact: true }).click(); await idle(page);
    for (let cycle = 1; cycle <= 2; cycle++) {
      await selectFacility(page, facility, 4); await page.evaluate(arm, `floorplan-${cycle}`); await page.getByRole('button', { name: '間取りの編集', exact: true }).click();
      await page.waitForFunction(finished, undefined, { timeout: 60000 }); await expect(page.locator('#plan-tools')).toBeVisible(); await capture();
      await page.locator('[data-action=map-back]').click(); await expect(page.locator('#map-tools')).toBeVisible(); await idle(page);
    }
    /** 現在の区間の計測結果を記録する。@param なし @returns 完了 */
    async function capture(): Promise<void> {
      const result = await page.evaluate(take), totals: Record<string, number> = {};
      for (const kind of ['blob-read', 'inflate', 'zip-through-decode', 'json-parse', 'baseline-stringify', 'json-stringify']) totals[kind] = sum(result.spans, kind);
      results.push({ run, ...result, totals }); console.log(JSON.stringify({ run, stage: result.stage, uiReadyMs: result.uiReadyMs, totals }));
    }
  } finally { await app.evaluate(quit); await app.close(); }
}
/** 計測用アプリだけ終了する。@param electron Electron API @returns なし */
function quit({ app, BrowserWindow }: typeof import('electron')): void { for (const window of BrowserWindow.getAllWindows()) window.destroy(); app.quit(); }
if (createHash('sha256').update(await readFile(input)).digest('hex') !== hash) throw new Error('入力セーブが変化しました。');
await writeFile(output, JSON.stringify({ date: new Date().toISOString(), input, inputSha256: hash, executable, protocol: '3 fresh launches, two floorplan entries each; no edits or forced GC; wrappers around Blob reads, DecompressionStream, TextDecoder and JSON; zip-through-decode includes inflate, CRC, copying and text decoding and must not be added to inflate; ready after two requestAnimationFrame callbacks following mode switch', results }, null, 2) + '\n');
console.log(`計測完了: ${output}`);
