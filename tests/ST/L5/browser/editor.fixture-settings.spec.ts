/**
 * @file 壁の戸と塀の門を配置条件に従って連続で設置できることを確認する。
 * @see [戸・窓の配置と設定](../../../../docs/specs/L5/editor.fixtures.md)
 */
import { test, expect, type Page } from '@playwright/test';
import { clickCell, confirm, drag, saved, applyOpeningPreset, begin } from '../../../helpers/floorplan-editor.ts';

/** 建具ツールを切り替えず連続配置し、失敗・履歴操作でも維持する。@param fixture 画面 @returns 検証完了 */
async function continuousFixtures({ page }: { page: Page }): Promise<void> {
  await begin(page); await confirm(page);
  await page.getByRole('button', { name: '壁', exact: true }).click(); await drag(page, [4, 8], [24, 8]);
  await page.getByRole('button', { name: '塀', exact: true }).click(); await drag(page, [4, 20], [24, 20]);
  for (const [tool, name, y] of [['door', '戸', 8], ['window', '窓', 8], ['door', '戸', 20]] as const) {
    const button = page.getByRole('button', { name, exact: true }); await button.click();
    const start = tool === 'window' ? 14 : 6;
    await drag(page, [start, y], [start + 2, y]); await expect(page.locator(`#plan-tools [data-plan-tool=${tool}]`)).toHaveClass(/active/);
    await drag(page, [start, y], [start + 2, y]); await expect(page.locator('#toast')).toContainText('重なる'); await expect(page.locator(`#plan-tools [data-plan-tool=${tool}]`)).toHaveClass(/active/);
    await drag(page, [start + 4, y], [start + 6, y]); await expect(page.locator(`#plan-tools [data-plan-tool=${tool}]`)).toHaveClass(/active/);
    const plan = (await saved(page)).facilities[0].floorplan!; expect(plan.fixtures.filter(matches)).toHaveLength(y === 20 ? 4 : 2);
    /** 配置した種類を選ぶ。@param fixture 建具 @returns 同種か */
    function matches(fixture: { kind: string }): boolean { return fixture.kind === tool; }
    await page.getByRole('button', { name: '戻す', exact: true }).click(); await expect(page.locator(`#plan-tools [data-plan-tool=${tool}]`)).toHaveClass(/active/);
    await page.getByRole('button', { name: 'やり直す', exact: true }).click(); await expect(page.locator(`#plan-tools [data-plan-tool=${tool}]`)).toHaveClass(/active/);
  }
  expect((await saved(page)).facilities[0].floorplan!.fixtures).toHaveLength(6);
}

test('戸ツールで壁の戸と塀の門を連続配置し、重複拒否とUndo／Redo後もツールを維持', continuousFixtures);

/** 標準の戸と門の配置、別名プリセットの適用、戸の複製と保存を確認する。@param fixture 画面 @returns 検証完了 */
async function fixtureSubtools({ page }: { page: Page }): Promise<void> {
  await begin(page); await confirm(page);
  await page.getByRole('button', { name: '壁', exact: true }).click(); await drag(page,[4,8],[28,8]);
  await page.getByRole('button', { name: '塀', exact: true }).click(); await drag(page,[4,20],[28,20]);
  await expect(page.getByRole('button', { name: '門を置く', exact: true })).toHaveCount(0);
  await expect(page.locator('#fixture-material-menu')).toHaveCount(0);
  await page.getByRole('button', { name: '戸', exact: true }).click();
  await drag(page,[6,8],[10,8]); await drag(page,[6,20],[10,20]);
  let plan=(await saved(page)).facilities[0].floorplan!; expect(plan.fixtures).toHaveLength(2);
  for (const fixture of plan.fixtures) { expect(fixture.kind).toBe('door'); expect(fixture.sourcePresetName).toBe('標準的な木戸'); expect(fixture.configuration?.handle).toEqual({id:'wood-pull',side:'right'}); expect(fixture.configuration?.treatment).toBe('materials'); }
  await page.locator('#plan-tools').getByRole('button',{name:'選択',exact:true}).click();
  await page.locator('#map-canvas').click({position:{x:32+8*8,y:32+8*8}});
  await applyOpeningPreset(page, 'door');
  await page.keyboard.press('Control+c');
  await page.keyboard.press('Control+v');
  await page.locator('#map-canvas').click({position:{x:32+18*8,y:32+8*8}});
  plan=(await saved(page)).facilities[0].floorplan!; expect(plan.fixtures[0].configuration?.treatment).toBe('opening');expect(plan.fixtures[1].configuration?.treatment).toBe('materials');
  expect(plan.fixtures).toHaveLength(3);
  expect(plan.fixtures[0].sourcePresetName).toBe('試験用開口');
  expect(plan.fixtures[2].sourcePresetName).toBe('試験用開口');
  expect(plan.fixtures[2].id).not.toBe(plan.fixtures[0].id);
}

test('戸は壁・塀へ標準設置し確認画面からプリセットを適用する', fixtureSubtools);

test('壁と塀の戸は個別の仕上がりで一括適用し、天井を超える実寸は塀だけに適用できる',
  /** 一括選択での試算と履歴、塀への実寸適用と複製を確認する。@param context 画面 @returns 完了 */
  async ({page}) => {
    await begin(page); await confirm(page);
    await page.getByRole('button',{name:'板張り',exact:true}).click(); await clickCell(page,8,8);
    for (const [name,y] of [['壁',8],['塀',20]] as const) {
      await page.getByRole('button',{name,exact:true}).click(); await drag(page,[4,y],[28,y]);
      await page.getByRole('button',{name:'戸',exact:true}).click(); await drag(page,[6,y],[10,y]);
    }
    const rail = page.locator('.extension-panel-rail').getByRole('button',{name:'建具設定'});
    await rail.click();
    const editor = page.getByRole('dialog',{name:'建具設定'});
    for (const [name,cm] of [['追従戸','200'],['実寸戸','260']] as const) {
      await editor.getByRole('button',{name:'追加する'}).click();
      await editor.getByRole('textbox',{name:'プリセット名'}).fill(name);
      const reference = editor.getByLabel('基準天井高（cm）'), height = editor.getByLabel('開口高さ（cm）');
      await reference.fill('240'); await reference.blur();
      await height.fill(cm); await height.blur();
      if (name === '実寸戸') await editor.getByRole('switch',{name:'天井高に合わせる'}).press('Space');
      const download = page.waitForEvent('download');
      await editor.getByRole('button',{name:'確定',exact:true}).click(); await download;
      await expect(editor.getByRole('button',{name,exact:true})).toBeVisible();
    }
    await rail.click();
    await page.locator('#plan-tools').getByRole('button',{name:'選択',exact:true}).click();
    await clickCell(page,8,8); await clickCell(page,8,20,true);
    const settings = page.getByRole('button',{name:'建具を設定',exact:true}), dialog = page.getByRole('dialog',{name:'建具を設定'});
    const apply = dialog.getByRole('button',{name:'プリセットを適用'}), accept = dialog.getByRole('button',{name:'確定',exact:true});
    await settings.click(); await expect(dialog).toContainText('複数の戸');
    await dialog.getByRole('button',{name:'実寸戸'}).click(); await expect(apply).toBeDisabled();
    await expect(dialog).toContainText('設置先の天井高を超えています');
    await dialog.getByRole('button',{name:'追従戸'}).click();
    await expect(dialog.locator('.fixture-sites p')).toHaveText([/壁.*高さ 180cm/,/塀・上部開放.*高さ 200cm/]);
    await apply.click(); await accept.click();
    const fixtures = (await saved(page)).facilities[0].floorplan!.fixtures;
    expect(fixtures[0].configuration?.openingHeightCm).toBe(180); expect(fixtures[1].configuration?.openingHeightCm).toBe(200);
    for (const fixture of fixtures) expect(fixture.configuration).not.toHaveProperty('referenceCeilingHeightCm');
    await page.getByRole('button',{name:'戻す',exact:true}).click();
    expect((await saved(page)).facilities[0].floorplan!.fixtures[1].configuration?.openingHeightCm).toBe(180);
    await page.getByRole('button',{name:'やり直す',exact:true}).click();
    expect((await saved(page)).facilities[0].floorplan!.fixtures).toEqual(fixtures);
    await page.keyboard.press('Escape'); await clickCell(page,8,20); await settings.click();
    await expect(dialog).toContainText('塀・上部開放');
    await dialog.getByRole('button',{name:'実寸戸'}).click(); await apply.click(); await accept.click();
    await page.keyboard.press('Control+c'); await page.keyboard.press('Control+v'); await clickCell(page,18,20);
    const copied = (await saved(page)).facilities[0].floorplan!.fixtures;
    expect(copied).toHaveLength(3); expect(copied[1].configuration?.openingHeightCm).toBe(260);
    expect(copied[2].configuration).toEqual(copied[1].configuration);
  });
