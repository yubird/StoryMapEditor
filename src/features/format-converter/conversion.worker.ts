/// <reference lib="webworker" />
import { WorkPackage } from '../persistence/work-package.ts';
import { inspect, buildCandidate, checkForRepairs, diagnose, openForConversion, reason } from './package-file.ts';
import type { Options, Summary } from './world-scale.ts';
import { repairCopy, type Repair } from './repair.ts';

export type Request = { input: Blob; options: Options } & (
  | { action: 'inspect' | 'check' | 'convert' }
  | { action: 'repair'; selected: Repair[] }
);
export type Result =
  { summary: Summary } | { errors: string[]; repairs?: Repair[] } | { output: Blob } | { stage: string };

/**
 * 描画スレッドから分離して作品を検証・変換する。
 * @param event 入力作品と処理
 * @returns 応答完了
 */
async function run(event: MessageEvent<Request>): Promise<void> {
  try {
    const { action, options } = event.data;
    const input = action === 'repair' ? await repairCopy(event.data.input, event.data.selected) : event.data.input;
    if (action === 'repair') {
      postMessage({ stage: '再検証しています…' } satisfies Result);
    }
    if (action === 'inspect') {
      postMessage({ summary: await inspect(input) } satisfies Result);
      return;
    }
    if (action === 'check' || action === 'repair') {
      const { errors, repairs } = await checkForRepairs(input);
      if (action === 'repair' && !errors.length) {
        postMessage({ output: input } satisfies Result);
      } else {
        postMessage({ errors, repairs } satisfies Result);
      }
      return;
    }
    (await openForConversion(input)).drawingBase();
    const output = await buildCandidate(input, options);
    postMessage({ stage: '再検証しています…' } satisfies Result);
    const restored = await WorkPackage.open(output);
    restored.drawingBase();
    const errors = await diagnose(restored);
    if (errors.length) {
      postMessage({ errors } satisfies Result);
    } else {
      postMessage({ output } satisfies Result);
    }
  } catch (error) {
    postMessage({ errors: [reason(error)] } satisfies Result);
  }
}
self.addEventListener('message', run, { once: true });
