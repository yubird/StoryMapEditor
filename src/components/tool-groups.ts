/** 既存のツールを共通グループ・順序に整理する。@param root パレット @param mode 対象モード @returns なし */
export function groupTools(root: HTMLElement, mode: 'world' | 'map' | 'plan'): void {
  const attr = mode === 'world' ? 'world-tool' : mode === 'map' ? 'tool' : 'plan-tool';
  const action = mode === 'world' ? 'world-command' : 'action';
  const groups: [string, [string, string, string?][]][] = [
    ['操作', [[attr,'select','選択'],[attr,'erase','消しゴム'],[mode === 'world' ? attr : action,'measure','計測'],[attr,'route','ルート探索'],[attr,'cut','カット']]],
    ['地形', ['water','forest','earth','gravel','stone'].map(/** 地形の指定を作る。@param id 種別 @returns 指定 */ id => [attr,id])],
    ['通行', [[attr,'road'],[attr,'street'],[attr,'track','軌道を描く'],[attr,'stairs','段差'],[attr,'station','駅を置く'],[attr,'tunnel','隧道を設置'],[action,'track-connect','軌道を再接続'],[attr,'walkable','通行可能域を設定']]],
    ['建築', [[attr,'site'],[attr,'wall'],[attr,'fence'],[action,'plan-connect','塀・壁の再接続'],[attr,'door'],[attr,'window'],[attr,'level-stairs'],[attr,'ladder'],[attr,'room'],[attr,'dig'],[attr,'fill']]],
    ['床材', ['floor-wood','floor-tatami','floor-earth','floor-stone'].map(/** 床材の指定を作る。@param id 種別 @returns 指定 */ id => [attr,id])],
    ['設置物', [[mode === 'world' ? attr : action,mode === 'world' ? 'comment' : 'comment-tool','コメント'],[attr,'landmark','目印'],[attr,'region','地域'],[attr,'direction','行き先'],[attr,'facility','施設'],[attr,'furniture'],[attr,'landscape']]],
    ['名称範囲', [[attr,'name','四角形で範囲選択'],[attr,'name-brush','ブラシで範囲選択'],[action,mode === 'world' ? 'name-make' : mode === 'plan' ? 'plan-make-name' : 'make-name','範囲に名称を設定'],[action,mode === 'world' ? 'name-clear' : mode === 'plan' ? 'plan-clear-range' : 'clear-range','範囲選択をクリア']]]
  ];
  const sections: HTMLElement[] = [];
  for (const [title, entries] of groups) { const section = document.createElement('div'), heading = document.createElement('h3'); section.className = 'section'; heading.className = 'section-heading'; heading.textContent = title; section.append(heading); for (const [attribute, id, label] of entries) { const button = root.querySelector<HTMLButtonElement>(`[data-${attribute}="${id}"]`); if (!button) continue; if (label) button.textContent = label; section.append(button); } if (section.querySelector('button')) sections.push(section); }
  sections[0]?.classList.add('ui-surface');
  root.replaceChildren(...sections);
}
