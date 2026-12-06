/** 子項目を選択したらメニューを閉じ、リンク先の本文を表示する。
 * @param {MouseEvent} event ページ内のクリック
 * @returns {void} なし
 */
function closeSelectedMenu(event) {
  if (event.target instanceof Element) {
    event.target.closest('[popover] a')?.closest('[popover]').hidePopover();
  }
}
document.addEventListener('click', closeSelectedMenu);
