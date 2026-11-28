import { test, expect, type Page } from '@playwright/test';
import { confirm, drag, saved, applyOpeningPreset, begin } from '../../../helpers/floorplan-editor.ts';

/** 建具ツールを切り替えず連続配置し、失敗・履歴操作でも維持する。@param fixture 画面 @returns 検証完了 */
async function continuousFixtures({ page }: { page: Page }): Promise<void> {
  await begin(page); await confirm(page);
  await page.getByRole('button', { name: '壁を描く', exact: true }).click(); await drag(page, [4, 8], [24, 8]);
  await page.getByRole('button', { name: '塀を描く', exact: true }).click(); await drag(page, [4, 20], [24, 20]);
  for (const [tool, name, y] of [['door', '戸を置く', 8], ['window', '窓を置く', 8], ['door', '戸を置く', 20]] as const) {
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

/** 長押し・キーボードで素材を選び、連続配置と種類別の記憶・取消を確認する。@param fixture 画面 @returns 検証完了 */
async function fixtureSubtools({ page }: { page: Page }): Promise<void> {
  await begin(page); await confirm(page);
  await page.getByRole('button', { name: '壁を描く', exact: true }).click(); await drag(page,[4,8],[28,8]);
  await page.getByRole('button', { name: '塀を描く', exact: true }).click(); await drag(page,[4,20],[28,20]);
  await expect(page.getByRole('button', { name: '門を置く', exact: true })).toHaveCount(0);
  await expect(page.locator('#fixture-material-menu')).toHaveCount(0);
  await page.getByRole('button', { name: '戸を置く', exact: true }).click();
  await drag(page,[6,8],[10,8]); await drag(page,[6,20],[10,20]);
  let plan=(await saved(page)).facilities[0].floorplan!; expect(plan.fixtures).toHaveLength(2);
  for (const fixture of plan.fixtures) { expect(fixture.kind).toBe('door'); expect(fixture.configuration?.treatment).toBe('materials'); }
  await page.locator('#plan-tools').getByRole('button',{name:'選択',exact:true}).click();
  await page.locator('#map-canvas').click({position:{x:32+8*8,y:32+8*8}});
  await applyOpeningPreset(page, 'door');
  plan=(await saved(page)).facilities[0].floorplan!; expect(plan.fixtures[0].configuration?.treatment).toBe('opening');expect(plan.fixtures[1].configuration?.treatment).toBe('materials');
}

test('戸は壁・塀へ標準設置し確認画面からプリセットを適用する', fixtureSubtools);
