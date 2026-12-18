import { test } from '@playwright/test';
import { expectPackagedWorkers } from '../../../../helpers/packaged-workers.ts';

test('変換アプリの全 Worker をビルド時の内容で同梱する', /** 変換アプリの配布物を照合する。@param なし @returns 検証完了 */ () => expectPackagedWorkers('StoryMapConverter'));
