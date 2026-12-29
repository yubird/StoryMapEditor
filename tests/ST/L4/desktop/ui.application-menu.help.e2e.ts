/**
 * @file 製品版で操作ガイドとライセンスを安全に閲覧し、編集に戻れることを確認する。
 * @see [アプリの画面とメニュー](../../../../docs/specs/L4/ui.application-menu.md)
 */
import { pngPath } from '../../../helpers/evidence.ts';
import { selectChoice } from '../../../helpers/dropdown.ts';
import { test, expect, _electron, type Page, type Locator } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { extractFile, listPackage } from '@electron/asar';
import { invokeMenu, menuStatus, quitApp, focusPage, expectHelpTitleBar } from '../../../helpers/desktop-editor.ts';

/** 目次と各章の横幅、画像の読み込み、スクロールで到達できる末尾を確認する。
 * @param guide 操作ガイド
 * @param content 表示中の目次または章
 * @returns 表示の確認完了
 */
async function expectReadable(guide: Page, content: Locator): Promise<void> {
  const main = guide.getByRole('main');
  await expect.poll(/** 同梱画像の読み込みを待つ。@param なし @returns 読み込めない画像のパス */
    () => content.locator('img').evaluateAll(/** 表示できない画像を抽出する。@param images 章内の画像 @returns 未読込・破損・非表示の画像 */
      images => {
        const missing: string[] = [];
        for (const image of images as HTMLImageElement[]) {
          if (!image.complete || !image.naturalWidth || !image.clientWidth) missing.push(image.src);
        }
        return missing;
      })).toEqual([]);
  const height = await main.evaluate(/** スクロール領域の寸法を読む。@param element 本文 @returns 横のはみ出しと全高 */
    element => ({
      overflow: element.scrollWidth > element.clientWidth || document.documentElement.scrollWidth > innerWidth,
      total: element.scrollHeight
    }));
  expect(height.overflow).toBe(false);
  await main.hover();
  await guide.mouse.wheel(0, height.total);
  await expect.poll(/** スクロール完了を待つ。@param なし @returns 本文の末尾が表示領域に入ったか */
    () => content.evaluate(/** 表示中の末尾を本文領域と比較する。@param section 目次または章 @returns 末尾まで読めるか */
      section => {
        const main = section.closest('main')!;
        const bottom = section.getBoundingClientRect().bottom;
        return main.scrollHeight - main.scrollTop - main.clientHeight <= 1 &&
          bottom > main.getBoundingClientRect().top && bottom <= Math.min(innerHeight, main.getBoundingClientRect().bottom) + 1;
      })).toBe(true);
}

/** 目次の実際のリンクを使い、章・節の表示と章末からの移動を確認する。
 * @param guide 操作ガイド
 * @returns 最小化から復帰したときに表示を保つ章のID
 */
async function checkGuideNavigation(guide: Page): Promise<string> {
  const navigation = guide.getByRole('navigation', { name: '操作ガイドの目次' });
  const home = guide.getByRole('banner').getByRole('link', { name: '目次', exact: true });
  const chapter = guide.locator('main > section:visible');
  const chapters = navigation.locator('.chapter-link');
  const previous = guide.locator('a[rel="prev"]'), next = guide.locator('a[rel="next"]');
  await expect(navigation).toBeVisible();
  await expect(chapter).toHaveCount(0);
  await expect(home).toBeHidden();
  const ids = await chapters.evaluateAll(/** 目次順に章の参照先を取得する。@param links 章リンク @returns 章のID一覧 */
    links => links.map(/** リンク先のIDを読む。@param link 章リンク @returns ID */
      link => (link as HTMLAnchorElement).hash.slice(1)));
  expect(ids.length).toBeGreaterThan(0);
  await expect(guide.locator('main > section')).toHaveCount(ids.length);
  for (const [width, height] of [[1100, 820], [640, 480]]) {
    await guide.setViewportSize({ width, height });
    await guide.screenshot({ path: pngPath(width === 640 ? 'desktop-guide-compact.png' : 'desktop-guide.png') });
    await expectReadable(guide, navigation);
    for (const [index, id] of ids.entries()) {
      await chapters.nth(index).press('Enter');
      await expect(chapter).toHaveId(id);
      const heading = chapter.locator('h2').first();
      await expect(heading).toBeFocused();
      await expect(guide.locator('#chapter-name')).toContainText(await heading.innerText());
      await expectReadable(guide, chapter);
      await expect(home).toBeInViewport();
      if (index === 0) await expect(previous).toBeHidden();
      if (index === ids.length - 1) {
        await expect(next).toBeHidden();
        await guide.screenshot({ path: pngPath('desktop-guide-end-' + width + '.png') });
      } else {
        await next.click();
        await expect(chapter).toHaveId(ids[index + 1]);
        await previous.click();
        await expect(chapter).toHaveId(id);
      }
      await home.click();
      await expect(navigation).toBeVisible();
      await expect(guide.locator('main')).toHaveJSProperty('scrollTop', 0);
    }
  }
  await expect(navigation.locator('a[href="#world-generation"]')).toBeVisible();
  for (const link of await navigation.locator('.topic-links a').all()) {
    const target = guide.locator((await link.getAttribute('href'))!);
    await link.click();
    await expect(navigation).toBeHidden();
    await expect(chapter).toHaveCount(1);
    await expect(target).toBeInViewport();
    await expect(home).toBeInViewport();
    await home.click();
    await expect(navigation).toBeVisible();
  }
  await chapters.last().click();
  await expect(chapter).toHaveId(ids.at(-1)!);
  return ids.at(-1)!;
}

/** 製品版のヘルプとライセンスをオフラインで開き、編集との独立性を確認する。@param なし @returns 完了 */
async function nativeHelpWorkflow(): Promise<void> {
  const root = 'release/StoryMapEditor-darwin-arm64', archive = `${root}/StoryMapEditor.app/Contents/Resources/app.asar`;
  const entries = listPackage(archive, { isPack: false });
  const rootEntries = entries.filter(/** アーカイブ直下の項目を選ぶ。@param path 収録パス @returns 直下にあるか */ path => /^\/[^/]+$/.test(path));
  expect(rootEntries.sort()).toEqual(['/THIRD_PARTY_NOTICES.md', '/dist', '/dist-desktop', '/package.json']);
  for (const [source, packed] of [['LICENSE', 'electron.txt'], ['LICENSES.chromium.html', 'LICENSES.chromium.html']]) {
    expect(extractFile(archive, `dist/help/third-party/${packed}`)).toEqual(await readFile(`${root}/${source}`));
  }
  expect(extractFile(archive, 'dist/help/third-party/tabler.txt')).toEqual(await readFile('src/assets/tabler/LICENSE'));
  expect(extractFile(archive, 'dist/help/third-party/wasm-zstd-notices.txt')).toEqual(await readFile('node_modules/@hpcc-js/wasm-zstd/THIRD-PARTY-NOTICES.txt'));
  expect(extractFile(archive, 'dist/help/third-party/webawesome.txt')).toEqual(await readFile('node_modules/@awesome.me/webawesome/LICENSE.md'));
  expect(extractFile(archive, 'dist/help/third-party/vite.txt')).toEqual(await readFile('node_modules/vite/LICENSE.md'));
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) if (key !== 'ELECTRON_RUN_AS_NODE' && value !== undefined) env[key] = value;
  const application = await _electron.launch({ executablePath: `${root}/StoryMapEditor.app/Contents/MacOS/StoryMapEditor`, env });
  const networkRequests: string[] = [];
  /** ヘルプ画面からの外部通信を記録する。@param request 通信要求 @returns なし */
  function recordRequest(request: import('@playwright/test').Request): void { if (/^https?:/.test(request.url())) networkRequests.push(request.url()); }
  /** 現在の全画面数を読む。@param なし @returns 画面数 */
  function windowCount(): number { return application.windows().length; }
  /** 編集メニュー状態を読む。@param なし @returns 操作状態 */
  async function status(): Promise<ReturnType<typeof menuStatus>> { return application.evaluate(menuStatus); }
  try {
    const editor = await application.firstWindow(); await expect(editor.locator('#empty-map')).toBeVisible();
    editor.on('request', recordRequest);
    await application.evaluate(invokeMenu, 'new'); await editor.getByRole('dialog').getByLabel('作品名').fill('ヘルプ検証'); await editor.getByRole('dialog').getByRole('button', { name: '作成', exact: true }).click();
    const rename = editor.locator('.world-name').getByRole('button');
    await rename.click();
    const renameDialog = editor.getByRole('dialog', { name: '作品名を変更' });
    await expect(renameDialog.locator('.dialog-actions').getByRole('button', { name: 'キャンセル' })).toBeVisible();
    await expect(renameDialog.getByRole('button', { name: '閉じる' })).toHaveCount(0);
    await expect(renameDialog.locator('wa-button.themed-primary').getByRole('button', { name: '確定' })).toHaveCSS('background-color', 'rgb(70, 107, 80)');
    await editor.screenshot({ path: pngPath('world-rename.png') });
    await renameDialog.getByLabel('作品名').press('Escape');
    await expect(rename).toBeFocused();
    const paletteToggle = editor.getByRole('button', { name: 'カラーパレット', exact: true });
    await paletteToggle.click();
    await editor.mouse.move(600, 160);
    await expect(paletteToggle).toHaveCSS('background-color', 'rgb(53, 77, 61)');
    await editor.screenshot({ path: pngPath('world-palette.png'), animations: 'disabled' });
    await paletteToggle.click();
    await expect(paletteToggle).toBeFocused();
    const fixtureToggle = editor.getByRole('button', { name: '建具設定', exact: true });
    await fixtureToggle.click();
    const fixtureDialog = editor.getByRole('dialog', { name: '建具設定' });
    const selectedFixture = fixtureDialog.getByRole('button', { name: '標準的な木戸', exact: true });
    await expect(selectedFixture).toHaveCSS('background-color', 'rgb(53, 77, 61)');
    await expect(selectedFixture).toHaveCSS('box-shadow', 'none');
    await fixtureDialog.getByRole('tab', { name: '戸', exact: true }).press('Tab');
    await editor.keyboard.press('Tab');
    await expect(selectedFixture).toBeFocused();
    await expect(selectedFixture).toHaveCSS('outline-color', 'rgb(163, 195, 156)');
    await editor.mouse.move(600, 160);
    await editor.screenshot({ path: pngPath('world-fixture.png'), animations: 'disabled' });
    await selectedFixture.press('Escape');
    await expect(fixtureDialog).toBeVisible();
    await fixtureToggle.click();
    await expect(fixtureDialog).toBeHidden();
    await editor.getByRole('button', { name: '地域', exact: true }).click(); await editor.getByLabel('ワールド表示キャンバス').click({ position: { x: 104, y: 104 } }); await editor.getByRole('dialog').getByLabel('地域名').fill('地域'); await editor.getByRole('dialog').getByRole('button', { name: '作成', exact: true }).click(); await editor.getByRole('button', { name: '地域を編集', exact: true }).click(); await expect(editor.locator('#map-canvas')).toBeVisible();
    await selectChoice(editor.locator('#north'), 'right'); await expect(editor.locator('.region-modified')).toBeVisible();
    const helpMenu = await application.evaluate(
      /** ネイティブ検索を有効にするロールとヘルプ項目を読む。@param electron Electron API @returns ロールと項目名 */
      ({ Menu }) => {
        const menu = Menu.getApplicationMenu()?.items.find(
          /** ヘルプ項目を特定する。@param item メニュー項目 @returns ヘルプか */
          item => item.label === 'ガイド'
        );
        return { role: menu?.role, labels: menu?.submenu?.items.map(
          /** 表示名を返す。@param item 子項目 @returns 表示名 */
          item => item.label
        ) };
      }
    );
    expect(helpMenu.role).not.toBe('help');
    expect(helpMenu.labels).toEqual(['操作ガイド', 'ライセンス']);
    const guideOpened = application.waitForEvent('window'); await application.evaluate(invokeMenu, 'help-guide'); const guide = await guideOpened;
    guide.on('request', recordRequest); await focusPage(application, guide);
    await expect(guide.getByRole('heading', { name: 'StoryMapEditor - 操作ガイド', exact: true })).toBeVisible();
    expect(guide.url()).toContain('/dist/help/index.html');
    expect(await guide.evaluate(/** preloadがヘルプにないことを確認する。@param なし @returns 公開された接続の有無 */ () => 'desktop' in window)).toBe(false);
    await expect.poll(status).toMatchObject({ save: false, undo: false });
    const guideWindow = await application.browserWindow(guide);
    expect(await guide.evaluate(/** ヘルプから別画面を作れないことを確認する。@param なし @returns 拒否されたか */ () => window.open('./licenses.html') === null)).toBe(true);
    await expect.poll(windowCount).toBe(2);
    const outsideError = await guideWindow.evaluate(/** 同梱ヘルプ外の実ファイルを読み込めないことを確認する。@param target ヘルプ画面 @returns 読み込みエラー */ async (target) => {
      try { await target.webContents.loadURL(new URL('../../package.json', target.webContents.getURL()).href); return ''; }
      catch (error) { return error instanceof Error ? error.message : String(error); }
    });
    expect(outsideError).toContain('ERR_BLOCKED_BY_CLIENT');
    await application.evaluate(invokeMenu, 'help-guide'); await expect(guide.getByRole('heading', { name: 'StoryMapEditor - 操作ガイド', exact: true })).toBeVisible();
    await expectHelpTitleBar(application, guide);
    const lastChapter = await checkGuideNavigation(guide);
    await expectHelpTitleBar(application, guide);
    await guideWindow.evaluate(/** ヘルプを最小化する。@param target 対象 @returns なし */ (target) => target.minimize());
    await focusPage(application, editor); await application.evaluate(invokeMenu, 'help-guide'); await expect.poll(windowCount).toBe(2);
    await expect.poll(/** 再選択で既存ヘルプが復元されるか調べる。@param なし @returns 復元とフォーカス */ async () => guideWindow.evaluate(/** OS状態を読む。@param target 対象 @returns 前面に復元済みか */ (target) => !target.isMinimized() && target.isFocused())).toBe(true);
    await expect(guide.locator('main > section:visible')).toHaveId(lastChapter);
    const licenseOpened = application.waitForEvent('window'); await application.evaluate(invokeMenu, 'help-licenses'); const licenses = await licenseOpened;
    licenses.on('request', recordRequest); await focusPage(application, licenses);
    await expect(licenses.getByRole('heading', { name: 'StoryMapEditor・StoryMapConverter - ライセンス', exact: true })).toBeVisible();
    await expectHelpTitleBar(application, licenses);
    await licenses.setViewportSize({ width: 640, height: 480 });
    await expectHelpTitleBar(application, licenses);
    await licenses.getByRole('link', { name: '商用利用と成果物', exact: true }).click();
    await expect(licenses.locator('#commercial')).toBeInViewport();
    expect((await licenses.locator('#commercial').boundingBox())!.y).toBeGreaterThanOrEqual((await licenses.getByRole('banner').boundingBox())!.height);
    await licenses.screenshot({ path: pngPath('desktop-licenses-compact.png'), scale: 'css' });
    await licenses.setViewportSize({ width: 1100, height: 820 });
    await expect(licenses.getByRole('banner')).toHaveCSS('background-color', 'oklch(0.278 0.033 256.848)');
    await expect(licenses.getByRole('banner')).toHaveCSS('color', 'rgb(255, 255, 255)');
    await expect(licenses.getByRole('navigation').getByRole('link')).toHaveText(['利用条件', '商用利用と成果物', '本体の再配布', '第三者ライセンス']);
    await expect(licenses.locator('#application')).toContainText('非商用・商用');
    await expect(licenses.locator('#commercial')).toContainText('公開・配布・販売できます');
    await expect(licenses.locator('#application')).toContainText('作者はyubird');
    await expect(licenses.locator('#application')).toContainText('https://github.com/yubird/StoryMapEditor');
    await expect(licenses.locator('#application')).toContainText('継続的な更新をお約束していません');
    const commercial = licenses.locator('#commercial');
    await expect(commercial).toContainText('利用者の成果物に権利を主張しません');
    await expect(commercial).toContainText('作者への連絡や利用報告は不要');
    await expect(commercial).toContainText('作品に画像を掲載する場合、StoryMapEditorの使用表記は不要');
    await expect(commercial).toContainText('配布・販売する場合は、StoryMapEditorで作成したことを明記');
    await expect(commercial).toContainText('バージョンの併記を推奨');
    await expect(commercial).toContainText('StoryMapConverterの使用表記は不要');
    await expect(licenses.locator('#responsibility')).toContainText('利用者の責任');
    await expect(licenses.locator('#responsibility')).toContainText('法令上免責できない責任には適用しません');
    await expect(licenses.locator('#redistribution')).toContainText('本体の再配布を禁止');
    await licenses.getByRole('navigation').getByRole('link', { name: '第三者ライセンス' }).click();
    await expect(licenses.locator('#third-party article').filter({hasText:'North Pointer'})).toContainText('Ebraminio作、パブリックドメイン');
    const listingUrl = licenses.url();
    const notices = [
      ['tailwindcss.txt', 'Tailwind Labs'], ['tabler.txt', 'Paweł Kuna'], ['webawesome.txt', 'Fonticons'],
      ['lit.txt', 'BSD 3-Clause License'], ['lit-html.txt', 'BSD 3-Clause License'],
      ['shoelace-localize.txt', 'A Beautiful Site'], ['electron.txt', 'Electron contributors'],
      ['LICENSES.chromium.html', 'Chromium software'], ['wasm-zstd.txt', 'Apache License'],
      ['wasm-zstd-notices.txt', 'Emscripten 7.0.1 runtime'],
      ['floating-ui.txt', 'Floating UI contributors'], ['composed-offset-position.txt', 'composed-offset-position contributors'],
      ['nanoid.txt', 'Andrey Sitnik'], ['lit-context.txt', '2021 Google LLC'], ['cc-by-4.0.txt', 'Attribution 4.0 International'],
      ['mantle.txt', 'Bitswift'], ['reactiveobjc.txt', '2012 - 2016, GitHub'], ['fzstd.txt', 'Arjun Barrett'],
      ['emscripten.txt', 'Emscripten authors'], ['musl.txt', 'Rich Felker'],
      ['zstd.txt', 'Zstandard'], ['vite.txt', 'MIT License'],
    ];
    await expect(licenses.locator('#third-party iframe')).toHaveCount(notices.length);
    const sourceInfo = licenses.locator('details').filter({ hasText: 'FFmpegのソースコード情報' });
    await sourceInfo.locator('summary').click();
    await expect(sourceInfo.locator('code').last()).toBeVisible();
    await expect(sourceInfo).toContainText('ffmpeg/+/9db86ce5b5b454dfc96c435f9f0723012980c37f');
    await expect(sourceInfo).toContainText('v45.8.2/patches/ffmpeg');
    await sourceInfo.locator('summary').click();
    for (const [file, text] of notices) {
      const frame = licenses.locator(`iframe[src="./third-party/${file}"]`);
      const block = licenses.locator('details').filter({ has: frame });
      const toggle = block.locator('summary');
      await expect(frame).toBeHidden();
      await toggle.click();
      await expect(frame).toBeVisible();
      await expect(frame.contentFrame().locator('body')).toContainText(text);
      await expect(licenses).toHaveURL(listingUrl);
      await toggle.press('Enter');
      await expect(frame).toBeHidden();
      await expect(toggle).toBeFocused();
      await expect(licenses).toHaveURL(listingUrl);
    }
    const fullHeight = await licenses.locator('main').evaluate(/** 本文全体を証跡に収める高さを測る。@param main 本文 @returns ヘッダーを含む高さ */ main => main.getBoundingClientRect().top + main.scrollHeight);
    await licenses.setViewportSize({ width: 1100, height: fullHeight });
    await licenses.screenshot({ path: pngPath('desktop-licenses.png'), fullPage: true });
    expect(networkRequests).toEqual([]);
    await guide.close(); await licenses.close(); await focusPage(application, editor);
    await expect.poll(status).toMatchObject({ save: true, undo: true });
    await expect(editor.locator('#north')).toHaveValue('right'); await expect(editor.locator('.region-modified')).toBeVisible();
    await application.evaluate(invokeMenu, 'undo'); await expect(editor.locator('#north')).toHaveValue('top');
  } finally { await application.evaluate(quitApp); await application.close(); }
}

test('製品版のヘルプ・ライセンス表示と同梱通知・編集復帰', nativeHelpWorkflow);
