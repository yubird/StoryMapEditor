/**
 * @file 選択した建具の設定を表示して編集を受け付ける。
 * @see [戸・窓の配置と設定](../../../docs/specs/L5/editor.fixtures.md)
 */
import { mountDropdown } from '../../components/themed-dropdown.ts';
import { themedSwitch } from '../../components/themed-switch.ts';
import type { PlanFixture } from './model.ts';
import { configureFixture, FIXTURE_MATERIALS, materialIds, type FixtureMaterialId } from './fixture-materials.ts';

/**
 * 設置後の建具の種類・寸法を右ペインへ表示する。
 * @param parent 操作欄
 * @param fixture 選択建具
 * @param change 変更を確定する処理
 * @returns なし
 */
export function fixtureInspector(
  parent: HTMLElement,
  fixture: PlanFixture,
  change: (candidate: PlanFixture) => void,
): void {
  /**
   * 選択項目を生成する。
   * @param title ラベル
   * @param value 現在値
   * @param options 値と表示名
   * @param apply 変更処理
   * @returns なし
   */
  function select(
    title: string,
    value: string,
    options: Array<[string, string, boolean?]>,
    apply: (value: string) => void,
  ): void {
    const label = document.createElement('label');
    const input = document.createElement('select');
    label.textContent = title;
    input.setAttribute('aria-label', title);
    for (const [id, name, disabled] of options) {
      const option = new Option(name, id);
      option.disabled = !!disabled;
      input.add(option);
    }
    input.value = value;
    /**
     * 選択値を反映する。
     * @param なし
     * @returns なし
     */
    function update(): void {
      apply(input.value);
    }
    input.addEventListener('change', update);
    label.append(input);
    parent.append(label);
    mountDropdown(input, title);
  }
  const materials: Array<[string, string]> = [];
  for (const id of materialIds(fixture.kind)) {
    materials.push([id, FIXTURE_MATERIALS[id].name]);
  }
  /**
   * 戸の種類または窓の処理を変える。
   * @param value 設定ID
   * @returns なし
   */
  function material(value: string): void {
    change(configureFixture(fixture, value as FixtureMaterialId));
  }
  select(fixture.kind === 'door' ? '戸の種類' : '開口部の処理', fixture.materialId, materials, material);
  if (fixture.kind === 'door' && fixture.materialId === 'shoji-door') {
    /**
     * 腰板の高さを変える。
     * @param value 高さcm
     * @returns なし
     */
    function waist(value: string): void {
      change({ ...fixture, waistHeightCm: Number(value) });
    }
    select(
      '腰板の高さ',
      String(fixture.waistHeightCm),
      [
        ['20', '低め：約20cm'],
        ['40', '膝丈：約40cm'],
        ['70', '腰丈：約70cm'],
      ],
      waist,
    );
  }
  if (fixture.kind === 'window') {
    const heights: Array<[string, string, boolean]> = [];
    for (let cm = 0; cm <= 180; cm += 20) {
      heights.push([String(cm), `${cm}cm`, cm + fixture.openingHeightCm! > 220]);
    }
    /**
     * 開口下端の高さを変える。
     * @param value 高さcm
     * @returns なし
     */
    function sill(value: string): void {
      change({ ...fixture, sillHeightCm: Number(value) });
    }
    /**
     * 開口の上下幅を変える。
     * @param value 高さcm
     * @returns なし
     */
    function opening(value: string): void {
      change({ ...fixture, openingHeightCm: Number(value) });
    }
    const openings: Array<[string, string, boolean]> = [];
    for (const cm of [30, 60, 120]) {
      openings.push([String(cm), `${cm}cm`, cm + fixture.sillHeightCm! > 220]);
    }
    select('床からの高さ（開口下端）', String(fixture.sillHeightCm), heights, sill);
    select('開口高さ', String(fixture.openingHeightCm), openings, opening);
    const control = themedSwitch('閉鎖用の板戸あり', fixture.shutters ?? false);
    /**
     * 閉鎖用の板戸の有無を変える。
     * @param なし
     * @returns なし
     */
    function shutters(): void {
      change({ ...fixture, shutters: control.checked });
    }
    control.addEventListener('change', shutters);
    parent.append(control);
  }
}
