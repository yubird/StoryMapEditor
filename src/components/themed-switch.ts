import WaSwitch from '@awesome.me/webawesome/dist/components/switch/switch.js';

/**
 * 共通テーマのスイッチを作る。
 * @param label 表示ラベル
 * @param checked 初期状態
 * @returns スイッチ
 */
export function themedSwitch(label: string, checked: boolean): WaSwitch {
  const control = new WaSwitch();
  control.textContent = label;
  control.checked = checked;
  return control;
}
