import { test } from '@playwright/test';
import { expectPackagedWorkers } from '../../../../helpers/packaged-workers.ts';

test('本体の全 Worker をビルド時の内容で同梱する', /** 本体の配布物を照合する。@param なし @returns 検証完了 */ () => expectPackagedWorkers('StoryMapEditor'));
