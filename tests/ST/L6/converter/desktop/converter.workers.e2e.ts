/**
 * @file 変換アプリに同梱した全Workerの内容がビルド結果と一致することを確認する。
 * @see [アプリ生成時のWorker同梱確認](../../../../../docs/specs/application-version.md)
 */
import { test } from '@playwright/test';
import { expectPackagedWorkers } from '../../../../helpers/packaged-workers.ts';

test('変換アプリの全 Worker をビルド時の内容で同梱する', /** 変換アプリの配布物を照合する。@param なし @returns 検証完了 */ () => expectPackagedWorkers('StoryMapConverter'));
