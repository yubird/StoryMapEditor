const contents = document.getElementById('contents');
const chapters = Array.from(document.querySelectorAll('main > section'));
const chapterName = document.getElementById('chapter-name');
const contentsLink = document.querySelector('.contents-link');
const pager = document.querySelector('.chapter-pager');

/** 章末に隣の章へのリンクを設定する。
 * @param direction 前後の区別
 * @param chapter 移動先の章。先頭の前と末尾の次は未定義
 * @returns なし
 */
function setPageLink(direction, chapter) {
  const link = pager.querySelector('a[rel="' + direction + '"]');
  link.hidden = !chapter;
  if (!chapter) return;
  link.href = '#' + chapter.id;
  const title = chapter.querySelector('h2').textContent;
  link.textContent = direction === 'prev' ? '← ' + title : title + ' →';
}

/** 目次・章・本文内のリンクから表示ページを決め、目的の見出しへ移動する。
 * @param なし
 * @returns なし
 */
function showPage() {
  const target = document.getElementById(location.hash.slice(1));
  const current = target?.closest('main > section');
  const index = chapters.indexOf(current);
  for (const chapter of chapters) chapter.hidden = chapter !== current;
  contents.hidden = !!current;
  contentsLink.hidden = pager.hidden = !current;
  chapterName.textContent = current ? '第' + (index + 1) + '章　' + current.querySelector('h2').textContent : '';
  if (current) {
    setPageLink('prev', chapters[index - 1]);
    setPageLink('next', chapters[index + 1]);
  }

  const page = current || contents;
  document.querySelector('.skip-link').href = '#' + page.id;
  const destination = current ? target : contents;
  const heading = destination.querySelector('h2, h3, h4') ?? destination;
  heading.tabIndex = -1;
  if (location.hash) heading.focus({ preventScroll: true });
  if (destination === page) document.getElementById('main').scrollTo(0, 0);
  else destination.scrollIntoView({ block: 'start' });
}

window.addEventListener('hashchange', showPage);
showPage();
