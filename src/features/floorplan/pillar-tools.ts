/** 壁パレットの長押しで線と矩形柱を選ぶメニュー。 */
export class PillarTools {
  private menu=document.createElement('menu');private timer:ReturnType<typeof setTimeout>|undefined;private suppressed=false;
  /** 壁ボタンへ長押し操作を登録する。@param なし @returns メニュー管理 */
  constructor(){const button=document.querySelector<HTMLButtonElement>('[data-plan-tool=wall]')!;this.menu.className='context';this.menu.hidden=true;this.menu.setAttribute('role','menu');this.menu.setAttribute('aria-label','壁の描き方');document.body.append(this.menu);
    for(const [tool,name]of [['wall','壁（線）'],['pillar','柱（矩形）']]){const option=document.createElement('button');option.textContent=name;option.dataset.planTool=tool;option.setAttribute('role','menuitem');this.menu.append(option);}
    button.addEventListener('pointerdown',this.down.bind(this));button.addEventListener('pointerleave',this.release.bind(this));document.addEventListener('pointerup',this.release.bind(this));document.addEventListener('pointercancel',this.release.bind(this));document.addEventListener('click',this.click.bind(this),true);document.addEventListener('keydown',this.key.bind(this));
  }
  /** 長押しを開始する。@param event 押下 @returns なし */
  private down(event:PointerEvent):void{if(event.button!==0)return;this.release();this.timer=setTimeout(this.open.bind(this),450);}
  /** 押下待ちを解放する。@param なし @returns なし */
  private release():void{clearTimeout(this.timer);this.timer=undefined;}
  /** メニューを壁ボタンの右へ開く。@param なし @returns なし */
  private open():void{const button=document.querySelector<HTMLElement>('[data-plan-tool=wall]')!,r=button.getBoundingClientRect();this.suppressed=true;this.menu.style.left=`${r.right+4}px`;this.menu.style.top=`${Math.min(r.top,window.innerHeight-100)}px`;this.menu.hidden=false;}
  /** 長押し直後の通常クリックを抑制し、選択後や外側クリックで閉じる。@param event クリック @returns なし */
  private click(event:MouseEvent):void{const button=(event.target as HTMLElement).closest<HTMLElement>('button, wa-button');if(this.suppressed&&button?.dataset.planTool==='wall'&&!this.menu.contains(button)){this.suppressed=false;event.preventDefault();event.stopImmediatePropagation();return;}this.suppressed=false;if(button?.dataset.planTool||!this.menu.contains(event.target as Node))this.close();}
  /** Escapeでメニューを閉じる。@param event キー @returns なし */
  private key(event:KeyboardEvent):void{if(event.key==='Escape')this.close();}
  /** 待機とメニューを閉じる。@param なし @returns なし */
  close():void{this.release();this.menu.hidden=true;}
}
