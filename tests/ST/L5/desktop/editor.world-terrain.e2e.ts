/**
 * @file 開発用アプリに同梱した地形生成Workerと、生成中のメニュー操作の扱いを確認する。
 * @see [ワールド](../../../../docs/specs/L5/editor.world.md)
 */
import { expect, test, _electron } from '@playwright/test';
import { invokeMenu, menuStatus, quitApp } from '../../../helpers/desktop-editor.ts';

test('パッケージ版で地形を生成し、メニューからの新規作成の割り込みを防ぐ', /** 専用画面を閉じるまで通常の作品操作を開始しない。@param なし @returns 完了 */ async () => {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (key !== 'ELECTRON_RUN_AS_NODE' && value !== undefined) {
      env[key] = value;
    }
  }
  const application = await _electron.launch({
    executablePath: 'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor',
    env,
  });
  try {
    const page = await application.firstWindow();
    await expect(page.locator('#empty-map')).toBeVisible();
    await application.evaluate(invokeMenu, 'new');
    const form = page.locator('.world-create');
    await form.getByLabel('作品名').fill('生成の試験');
    await form.getByRole('button', { name: '地形を生成' }).click();
    const screen = page.locator('.terrain-screen');
    await expect(screen.locator('canvas')).toBeVisible();
    expect((await application.evaluate(menuStatus)).save).toBe(false);
    await application.evaluate(invokeMenu, 'new');
    await screen.getByRole('slider', { name: '山岳度' }).press('Home');
    await expect(screen.getByText('未反映')).toBeVisible();
    await screen.getByRole('button', { name: '生成', exact: true }).click();
    await expect(screen.getByText('未反映')).toBeHidden();
    const hasMountain = await screen.locator('canvas').evaluate(
      /** 山岳度0の画像に山の色が残っていないか調べる。@param canvas プレビュー @returns 山の有無 */
      (canvas: HTMLCanvasElement) => {
        const { data } = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height);
        for (let i = 0; i < data.length; i += 4) {
          if (data[i] === 118 && data[i + 1] === 140 && data[i + 2] === 161) return true;
        }
        return false;
      },
    );
    expect(hasMountain).toBe(false);
    await expect(form).toHaveCount(0);
    await screen.getByRole('button', { name: '戻る' }).click();
    await expect(form.getByLabel('作品名')).toHaveValue('生成の試験');
    await form.getByRole('button', { name: 'キャンセル' }).click();
    await expect(page.locator('#empty-map')).toBeVisible();
    await application.evaluate(invokeMenu, 'new');
    await expect(form.getByLabel('作品名')).toHaveValue('');
    await form.getByRole('button', { name: 'キャンセル' }).click();
  } finally {
    await application.evaluate(quitApp);
    await application.close();
  }
});
