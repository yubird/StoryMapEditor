/**
 * @file 本体に同梱された全Workerの内容がビルド結果と一致することを確認する。
 * @see [Workerの同梱確認](../../../../../docs/specs/application-version.md)
 */
import { test } from '@playwright/test';
import { expectPackagedWorkers } from '../../../../helpers/packaged-workers.ts';

test('本体の全 Worker をビルド時の内容で同梱する', /** 本体の配布物を照合する。@param なし @returns 検証完了 */ () => expectPackagedWorkers('StoryMapEditor'));
