/**
 * @file 開発用アプリに同梱した地形生成Workerと、生成中のメニュー操作の扱いを確認する。
 * @see [ワールド地形生成](../../../../docs/specs/L5/editor.world-terrain.md)
 */
import { expect, test, _electron } from '@playwright/test';
import { clickWorld } from '../../../helpers/world-editor.ts';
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
    const canvas = (await screen.locator('canvas').boundingBox())!;
    const input = page.getByRole('dialog', { name: '地域を作成' });
    for (const [name, col] of [['港町', 120], ['王都', 136]] as const) {
      await screen.getByRole('button', { name: '地域を配置' }).click();
      await page.mouse.click(canvas.x + (col + 0.5) * canvas.width / 256, canvas.y + canvas.height / 2);
      await input.getByLabel('地域名').fill(name);
      await input.getByRole('button', { name: '作成', exact: true }).click();
    }
    await screen.getByRole('button', { name: '仮ルート', exact: true }).click();
    await screen.getByRole('button', { name: /港町/ }).click();
    await screen.getByRole('button', { name: /王都/ }).click();
    await expect(screen.locator('.terrain-list')).toContainText('32km　徒歩約8時間');
    await screen.getByRole('button', { name: '戻る' }).click();
    await expect(form.getByLabel('作品名')).toHaveValue('生成の試験');
    await form.getByRole('button', { name: 'キャンセル' }).click();
    await expect(page.locator('#empty-map')).toBeVisible();
    await application.evaluate(invokeMenu, 'new');
    await expect(form.getByLabel('作品名')).toHaveValue('');
    await form.getByLabel('作品名').fill('次の作品');
    await form.getByRole('button', { name: '地形を生成' }).click();
    await expect(screen.locator('canvas')).toBeVisible();
    await expect(screen.locator('.terrain-list')).toBeEmpty();
    await screen.getByRole('button',{name:'作品を作成'}).click();
    await expect(page.locator('.world-name')).toHaveText('次の作品');
    await expect.poll(/** 通常編集への遷移を待つ。@param なし @returns 保存可否 */ async () => (await application.evaluate(menuStatus)).save).toBe(true);
    expect(await application.evaluate(menuStatus)).toMatchObject({undo:false,redo:false});
    await application.evaluate(/** 初回の保存先選択を取り消す。@param electron Electron API @returns なし */ ({dialog}) => {
      dialog.showSaveDialog = /** 選択済みのパスを返さない。@param なし @returns 取消 */ async function canceled() {
        return {canceled:true,filePath:''};
      };
    });
    await application.evaluate(invokeMenu, 'new');
    const confirm = page.getByRole('dialog').filter({hasText:'現在の作品に保存していない編集があります。'});
    await confirm.getByRole('button',{name:'保存して作成'}).click();
    await expect(confirm).toBeHidden();
    await expect(page.locator('.world-name')).toHaveText('次の作品');
    await page.getByRole('button',{name:'森林',exact:true}).click();
    await clickWorld(page,2,2);
    await expect.poll(/** 編集後の履歴を待つ。@param なし @returns 取消可否 */ async () => (await application.evaluate(menuStatus)).undo).toBe(true);
    await application.evaluate(invokeMenu,'undo');
    await expect.poll(/** 生成直後の状態への復帰を確認する。@param なし @returns 履歴操作 */ async () => application.evaluate(menuStatus)).toMatchObject({undo:false,redo:true});
    await application.evaluate(invokeMenu,'new');
    await confirm.getByRole('button',{name:'保存せず作成'}).click();
    await form.getByRole('button',{name:'キャンセル'}).click();
    await expect(page.locator('#empty-map')).toBeVisible();
  } finally {
    await application.evaluate(quitApp);
    await application.close();
  }
});
