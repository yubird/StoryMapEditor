import { _electron, expect, type ElectronApplication, type Page, type CDPSession } from '@playwright/test';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { dirname } from 'node:path';
import { arch, platform, release, totalmem, cpus } from 'node:os';
import { readPackageModel } from './package-model.mts';
import { selectFacility, enterFloorplan } from '../tests/helpers/canvas.ts';
import type { Facility } from '../src/models/map.ts';

const oldApp = 'migration/phase-10/backup/StoryMapEditor-darwin-arm64-legacy/StoryMapEditor.app';
const newApp = 'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app';
const oldSave = 'migration/phase-9/岡山城下.storymap';
const newSave = 'migration/phase-10/岡山城下.smepkg';
const repetitions = Number(process.argv[2] ?? 3), output = process.argv[3] ?? 'benchmarks/package-memory-20261103.json', diagnosticRuns = Number(process.argv[4] ?? 1);
if (!Number.isInteger(repetitions) || repetitions < 1 || repetitions > 5 || !Number.isInteger(diagnosticRuns) || diagnosticRuns < 0 || diagnosticRuns > 3) throw new Error('反復回数は1〜5、GC診断回数は0〜3で指定してください。');
const stages = ['startup', 'map', 'floorplan-1', 'returned-1', 'floorplan-2', 'returned-2'] as const;
type Stage = typeof stages[number];
type Mode = 'natural' | 'gc-diagnostic';
interface Variant { id: string; app: string; save: string }
interface Sample { totalRssMiB: number; rendererRssMiB: number; browserRssMiB: number; gpuRssMiB: number; jsUsedMiB: number; jsTotalMiB: number; backingMiB: number; embedderMiB: number; processes: { pid: number; type: string; name?: string; workingSetKiB: number; peakKiB: number }[] }
interface Measurement { stage: Stage; ui: unknown; samples: Sample[]; median: Record<string, number> }
interface Run { variant: string; mode: Mode; repetition: number; measurements: Measurement[]; versions: unknown }
const variants: Variant[] = [{ id: 'old-storymap', app: oldApp, save: oldSave }, { id: 'new-smepkg', app: newApp, save: newSave }];
const metricKeys = ['totalRssMiB', 'rendererRssMiB', 'browserRssMiB', 'gpuRssMiB', 'jsUsedMiB', 'jsTotalMiB', 'backingMiB', 'embedderMiB'] as const;

/** バイト列のSHA-256を計算する。@param bytes バイト列 @returns ハッシュ */
function digest(bytes: Uint8Array): string { return createHash('sha256').update(bytes).digest('hex'); }
/** パッケージから計測用施設を取得し、両入力のハッシュを記録する。@param なし @returns 元データ情報 */
async function sources(): Promise<{ facility: Facility; inputs: unknown; hashes: Record<string, string> }> {
  const beforeBytes = await readFile(oldSave), afterBytes = await readFile(newSave);
  const old = await readPackageModel(new Blob([afterBytes]));
  const facility = old.facilities.find(matchesFacility); if (!facility?.floorplan) throw new Error('対象の学舎がありません。');
  const { floorplan, ...mapFacility } = facility;
  return { facility: mapFacility, hashes: { [oldSave]: digest(beforeBytes), [newSave]: digest(afterBytes) }, inputs: { metadataSource: newSave, region: { name: old.name, cols: old.cols, rows: old.rows, facilities: old.facilities.length, labels: old.labels.length }, floorplan: { facilityId: facility.id, name: facility.name, cols: floorplan.cols, rows: floorplan.rows, rooms: floorplan.rooms.length, objects: floorplan.objects.length, walls: floorplan.walls.length } } };
  /** 学舎を識別する。@param value 施設 @returns 対象か */
  function matchesFacility(value: Facility): boolean { return value.id === 'okayama-gakusha'; }
}
/** 中央値を求める。@param values 数値列 @returns 中央値 */
function median(values: number[]): number { const sorted = [...values].sort(compareNumber), middle = Math.floor(sorted.length / 2); return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2; }
/** 数値を昇順に並べる。@param a 左 @param b 右 @returns 差 */
function compareNumber(a: number, b: number): number { return a - b; }
/** 計測間隔を設ける。@param ms ミリ秒 @returns 待機完了 */
async function delay(ms: number): Promise<void> { await new Promise<void>(wait); /** 待機を登録する。@param resolve 完了 @returns なし */ function wait(resolve: () => void): void { setTimeout(resolve, ms); } }
/** 計測対象のキャッシュ描画完了時刻を記録する。@param なし @returns なし */
function watchRaster(): void {
  const state = window as Window & { memoryLastRaster?: number }; state.memoryLastRaster = performance.now(); window.addEventListener('render-cache-ready', ready);
  /** キャッシュ完成を記録する。@param なし @returns なし */
  function ready(): void { state.memoryLastRaster = performance.now(); }
}
/** 表示が安定するまで待ち、必要な診断時だけGCを行う。@param page 画面 @param session CDP @param mode 計測方式 @returns 完了 */
async function settle(page: Page, session: CDPSession, mode: Mode): Promise<void> {
  await page.evaluate(mark); await page.waitForFunction(quiet, undefined, { timeout: 60000 }); await delay(500);
  if (mode === 'gc-diagnostic') { await session.send('HeapProfiler.collectGarbage'); await delay(250); await session.send('HeapProfiler.collectGarbage'); await delay(250); }
  /** 描画待ちの開始時刻を記録する。@param なし @returns なし */
  function mark(): void { (window as Window & { memoryLastRaster?: number }).memoryLastRaster = performance.now(); }
  /** 1秒間キャッシュ完成通知がないか調べる。@param なし @returns 静止しているか */
  function quiet(): boolean { return performance.now() - ((window as Window & { memoryLastRaster?: number }).memoryLastRaster ?? 0) >= 1000 && !document.querySelector('#loading-dialog[open]'); }
}
/** アプリ配下のプロセス情報を取得する。@param electron Electron API @returns プロセス情報と画面のPID */
function processMetrics({ app, BrowserWindow }: typeof import('electron')): { rendererPid: number; metrics: Electron.ProcessMetric[] } {
  return { rendererPid: BrowserWindow.getAllWindows()[0].webContents.getOSProcessId(), metrics: app.getAppMetrics() };
}
/** 一回分のOSメモリとJavaScriptヒープを採取する。@param application アプリ @param session CDP @returns 計測値 */
async function sample(application: ElectronApplication, session: CDPSession): Promise<Sample> {
  const { rendererPid, metrics } = await application.evaluate(processMetrics), heap = await session.send('Runtime.getHeapUsage');
  const processes: Sample['processes'] = []; let total = 0, renderer = 0, browser = 0, gpu = 0;
  for (const metric of metrics) { const rss = metric.memory.workingSetSize; total += rss; if (metric.pid === rendererPid) renderer = rss; if (metric.type === 'Browser') browser += rss; if (metric.type === 'GPU') gpu += rss; processes.push({ pid: metric.pid, type: metric.type, name: metric.name, workingSetKiB: rss, peakKiB: metric.memory.peakWorkingSetSize }); }
  return { totalRssMiB: total / 1024, rendererRssMiB: renderer / 1024, browserRssMiB: browser / 1024, gpuRssMiB: gpu / 1024, jsUsedMiB: heap.usedSize / 1024 ** 2, jsTotalMiB: heap.totalSize / 1024 ** 2, backingMiB: (heap.backingStorageSize ?? 0) / 1024 ** 2, embedderMiB: (heap.embedderHeapUsedSize ?? 0) / 1024 ** 2, processes };
}
/** 同じ表示条件か確認できる画面情報を読む。@param なし @returns 表示状態 */
function uiState(): unknown {
  const stage = document.querySelector<HTMLElement>('#stage')!, canvas = document.querySelector<HTMLCanvasElement>('#map-canvas')!;
  return { breadcrumb: document.querySelector('#map-name')?.textContent, zoom: document.querySelector('#zoom')?.textContent, scroll: { left: stage.scrollLeft, top: stage.scrollTop }, viewport: { width: innerWidth, height: innerHeight, dpr: devicePixelRatio }, canvas: { width: canvas.width, height: canvas.height } };
}
/** 一つの表示段階で五回採取する。@param application アプリ @param page 画面 @param session CDP @param stage 段階 @param mode 方式 @returns 採取結果 */
async function measure(application: ElectronApplication, page: Page, session: CDPSession, stage: Stage, mode: Mode): Promise<Measurement> {
  await settle(page, session, mode); const samples: Sample[] = [];
  for (let i = 0; i < 5; i++) { samples.push(await sample(application, session)); if (i < 4) await delay(250); }
  const summary: Record<string, number> = {}; for (const key of metricKeys) { const values: number[] = []; for (const value of samples) values.push(value[key]); summary[key] = median(values); }
  return { stage, ui: await page.evaluate(uiState), samples, median: summary };
}
/** 起動したアプリだけを終了する。@param electron Electron API @returns なし */
function quit({ app, BrowserWindow }: typeof import('electron')): void { for (const window of BrowserWindow.getAllWindows()) window.destroy(); app.quit(); }
/** 実行環境を取得する。@param electron Electron API @returns バージョン等 */
function versions({ app, BrowserWindow }: typeof import('electron')): unknown { BrowserWindow.getAllWindows()[0].focus(); return { appVersion: app.getVersion(), electron: process.versions.electron, chrome: process.versions.chrome, node: process.versions.node }; }
/** アプリを新規起動して二回のモード往復を行う。@param variant アプリと保存形式 @param facility 対象施設 @param repetition 反復番号 @param mode 計測方式 @returns 一起動分の結果 */
async function run(variant: Variant, facility: Facility, repetition: number, mode: Mode): Promise<Run> {
  const env: Record<string, string> = {}; for (const [key, value] of Object.entries(process.env)) if (key !== 'ELECTRON_RUN_AS_NODE' && value !== undefined) env[key] = value;
  const application = await _electron.launch({ executablePath: `${variant.app}/Contents/MacOS/StoryMapEditor`, env, timeout: 60000 });
  try {
    const page = await application.firstWindow(); page.setDefaultTimeout(60000); await page.setViewportSize({ width: 1360, height: 900 }); await page.locator('#file').waitFor({ state: 'attached' });
    const runtime = await application.evaluate(versions); await page.evaluate(watchRaster); const session = await page.context().newCDPSession(page), measurements: Measurement[] = [];
    await capture('startup');
    await page.locator('#file').setInputFiles(variant.save); await expect(page.locator('#status')).toContainText('読み込みました', { timeout: 60000 }); await expect(page.locator('#loading-dialog')).toBeHidden();
    await page.getByRole('button', { name: '全体表示', exact: true }).click(); await capture('map');
    for (let cycle = 1; cycle <= 2; cycle++) {
      await selectFacility(page, facility, 4); await enterFloorplan(page); await expect(page.locator('#map-name')).toContainText('備前神通意学舎'); await expect(page.locator('#map-name')).toContainText('1階');
      await page.getByRole('button', { name: '全体表示', exact: true }).click(); await capture(cycle === 1 ? 'floorplan-1' : 'floorplan-2');
      await page.locator('[data-action=map-back]').click(); await expect(page.locator('#map-tools')).toBeVisible(); await capture(cycle === 1 ? 'returned-1' : 'returned-2');
    }
    await session.detach(); return { variant: variant.id, repetition, mode, versions: runtime, measurements };
    /** 段階の採取結果を記録する。@param stage 段階 @returns 完了 */
    async function capture(stage: Stage): Promise<void> { const result = await measure(application, page, session, stage, mode); measurements.push(result); console.log(JSON.stringify({ variant: variant.id, repetition, mode, stage, totalRssMiB: Number(result.median.totalRssMiB.toFixed(1)), rendererRssMiB: Number(result.median.rendererRssMiB.toFixed(1)), jsUsedMiB: Number(result.median.jsUsedMiB.toFixed(1)) })); }
  } finally { await application.evaluate(quit); await application.close(); }
}
/** 反復結果を段階・方式ごとに集計する。@param runs 一起動ごとの結果 @returns 中央値と反復間の範囲 */
function summarize(runs: Run[]): unknown[] {
  const output: unknown[] = [];
  for (const variant of variants) for (const mode of ['natural', 'gc-diagnostic'] as const) for (const stage of stages) {
    const values: Record<string, number[]> = {}; for (const key of metricKeys) values[key] = [];
    for (const run of runs) if (run.variant === variant.id && run.mode === mode) for (const result of run.measurements) if (result.stage === stage) for (const key of metricKeys) values[key].push(result.median[key]);
    if (!values.totalRssMiB.length) continue;
    const metrics: Record<string, unknown> = {}; for (const key of metricKeys) metrics[key] = { median: median(values[key]), min: Math.min(...values[key]), max: Math.max(...values[key]) };
    output.push({ variant: variant.id, mode, stage, runs: values.totalRssMiB.length, metrics });
  }
  return output;
}

const source = await sources(), runs: Run[] = [];
const hashes: Record<string, string> = {}; for (const variant of variants) hashes[variant.app] = digest(await readFile(`${variant.app}/Contents/Resources/app.asar`));
const metadata = { startedAt: new Date().toISOString(), environment: { os: platform(), release: release(), arch: arch(), totalMemoryGiB: totalmem() / 1024 ** 3, logicalCpus: cpus().length }, variants, appAsarSha256: hashes, inputs: source.inputs, inputSha256: source.hashes, protocol: { repetitions, diagnosticRuns, viewport: '1360x900 CSS pixels; native DPR recorded per stage', view: 'Map overview, gakusha 1F overview, return to map overview; two cycles', samplesPerStage: 5, sampleIntervalMs: 250, settle: 'No render-cache-ready for 1000ms, then 500ms', naturalGc: false, diagnosticGc: 'Separate fresh launches; two HeapProfiler.collectGarbage per stage', rssDefinition: 'Sum of Electron app.getAppMetrics().memory.workingSetSize in KiB; includes shared-page double counting; not macOS Activity Monitor physical footprint', heapDefinition: 'Renderer main-world V8 Runtime.getHeapUsage; workers and GPU are outside this heap' } };
await mkdir(dirname(output), { recursive: true });
/** 中間結果と集計を保存する。@param status 実行状態 @returns 完了 */
async function checkpoint(status: string): Promise<void> { await writeFile(output, JSON.stringify({ ...metadata, status, runs, summary: summarize(runs) }, null, 2) + '\n'); }
try {
  for (let repeat = 1; repeat <= repetitions; repeat++) {
    const order = repeat % 2 ? variants : [...variants].reverse();
    for (const variant of order) { runs.push(await run(variant, source.facility, repeat, 'natural')); await checkpoint('running'); }
  }
  for (let repeat = 1; repeat <= diagnosticRuns; repeat++) for (const variant of variants) { runs.push(await run(variant, source.facility, repeat, 'gc-diagnostic')); await checkpoint('running'); }
  for (const [path, expected] of Object.entries(source.hashes)) if (digest(await readFile(path)) !== expected) throw new Error(`元セーブが変化しています: ${path}`);
  await checkpoint('complete'); console.log(`計測完了: ${output}`);
} catch (error) { await checkpoint('failed'); throw error; }
