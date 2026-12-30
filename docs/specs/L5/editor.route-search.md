# ワールド・地域のルート設定と探索

## ルート設定

編集モードの「通行」から「ルート設定」を選び、始点、終点の順にクリックすると点線の下書きになる。通常の端点はワールドの基準セル、地域の分割セルの中心に置く。ワールドでは[地域や目印の記号](editor.world.md#ワールドと地域の編集)にも接続できる。間取りは対象外。地点・名称とルートの前後関係は[ワールド](../L4/ui.drawing-area.md#ワールド)と[地域マップ](../L4/ui.drawing-area.md#地域マップ)を参照する。

線をクリックまたはドラッグして制御点を追加し、端点・制御点をドラッグして移動する。制御点はセルに縛られず、右クリックで削除できる。始点・制御点・終点を他のルートの頂点に重ねると分岐する。新規作成中の移動は下書きだけに反映する。

| 状態 | 確定 | キャンセルまたはEscape |
| --- | --- | --- |
| 新規作成 | 1本を登録して次の始点を待つ。次の始点を置くまでは直前のルートの移動手段を設定できる | 始点または下書きを破棄して始点待ちに戻る。待機中のEscapeは選択ツールへ戻る |
| 再編集 | 分岐の接続先を含めて形状を更新し、同じルートを選択する | 下書きを破棄し、元のルートを選択する |

選択ツールでは線の形状を固定する。右ペインの「ルートを編集」で再編集を始める。共有頂点の移動には接続先も追従する。分岐に使う制御点の削除は拒否し、理由を表示する。ルート全体は「ルートを削除」で取り除く。

始点からすべての制御点を経て終点に至るまでを1本とする。別ルート同士は交差でき、片方の頂点がもう片方の線分途中に触れてもよい。同じルート内の頂点の重複、自己交差・自己接触、同一または別ルートとの線分の部分重複・完全重複は拒否する。道路・線路は横切れるが、線路との重なりや施設・駅の横断はできない。水域・山などの地形は制約にしない。確定できない場合は「確定」の直上とステータス欄に理由を表示し、下書きを保つ。

地域の行・列を削除するときは、削除範囲を線分だけが横切る場合も、そのルート全体を削除対象に含める。残るルートの頂点は行・列の移動に合わせてずらす。

確定した変更は1回の履歴にまとめる。再編集でもID・移動手段・速度比率を維持する。確定・取消後は図面へフォーカスを戻す。[Escape操作](../../../DESIGN.md#図面ツールのescape操作)も参照。作図中に保存しても下書きは維持し、[作品](../L1/io.package-file.md#移動手段と設定ルートの保存)・探索には確定済みの形状だけを使う。PNG・MCPでの再編集中の扱いは[画面表示と画像出力](../L4/ui.drawing-area.md#画面表示と画像出力)を参照する。

### 地域の軌道ルート

地域のルート設定を長押し、またはフォーカスして↓で「通常ルート」「軌道ルート」を選ぶ。「軌道用」の手段があるときだけ軌道ルートを作れる。駅を順に指定すると、候補と選択済みの駅を同じ色で強調する。線路がつながらない駅は理由を表示して候補から外し、直前までの下書きを保つ。指定した駅間は[線路の接続](editor.track-lines.md#既存の線路との接続)をたどり、途中の未指定駅を通過とする。

「確定」でルート名、軌道用の移動手段、標準停車時間、各途中駅の標準・個別指定・通過を設定する。時間は0分以上の整数。0分停車は乗降可能。始発と終着は必ず停車する。通過を除いた始発から終着までの停車駅列が別路線とすべて一致する場合は逆順を含めて拒否する。線路・移動手段・停車時間の違いは区別しない。路線内で同じ停車駅間を繰り返すこともできない。

一部の駅間を共有する直通路線や区間運転、停車駅の異なる快速と普通を併設できる。移動手段と停車時間は路線ごとに独立する。探索時は共通区間も含めて発着点・経由地と優先条件で路線を自動選択する。

確定したルート全体を選択し、駅と線路を強調する。選択ツールで駅を選ぶと「駅を削除」の上に「接続済み軌道ルート」を表示する。停車するルートがなければ無効。選んだ1本に「経路を編集」「ルート設定」「ルートを削除」を使える。再編集では既存区間を強調し、始発か終着をクリックして延伸する側を選ぶ。途中駅の右クリックは停車と通過を切り替え、端では次の停車駅まで短縮する。停車駅が2駅を下回る変更は拒否する。キャンセルでは確定済みの内容を変えない。

## 移動手段と速度比率

通常ルートは「移動手段を設定」で1本につき[作品共通の移動手段](../L4/ui.application-menu.md#移動手段設定)のうち徒歩か「軌道用」がオフの手段を一つ選び、速度比率を10〜400%の範囲で10%刻みに指定する。初期値は徒歩・100%。通常の移動手段では比率の下に低速・標準・高速の3列で「移動速度（km/h）」を表示する。各速度はプリセットの速度に比率を掛けて100で割った値。選択・直接入力・増減に追従し、小数第2位までで末尾の0は省く。空欄、範囲外、刻み違いでは3列とも「—」とする。表示値は保存しない。比率適用後の速度には登録用の刻みや上限を適用しない。例えば1,000万 km/hの400%は4,000万 km/hとなる。

「移動時間を伴わない」手段を選ぶと3列とも「∞」を表示し、比率欄を確定済みの値に戻して無効にする。ルートごとの比率は保持し、通常の手段に戻すと再び使用する。

## ルート探索

地域の探索では[数値タイル](../L3/model.document.md#数値タイル)から街道とその他の道を抽出する。画面は横・縦の分割座標を並べた数値列を探索Workerに転送する。MCPは地点指定時に道路の集合を作る。

ワールドと地域では出発・経由・到着の順に2〜32地点を指定する。右ペインの「確定」または図面のEnterで末尾を到着点としてまとめて探索する。入力中は始点以外の番号を右クリックして末尾・途中の1点を外せる。始点や余白の右クリックでは変更しない。出発点を指定する前は地域や施設の右クリックメニューを使える。

ワールドは距離優先。地域は右ペインの「距離優先」（初期値）と「時間優先」を切り替え、入力中は次の確定に反映し、結果表示中は地点を保って再計算する。解除で初期値に戻す。距離優先は距離、標準時間、軌道の乗り換え回数の順、時間優先は標準時間、距離、乗り換え回数の順に比較する。同点の選択は同じ入力で一定とする。

入力中は「発」から番号順に緑の破線を引く。追加できる間は末尾からポインターまで仮線を延ばし、図面外で隠す。候補の強調とクリックには同じ判定を使う。無効な地点を選んでも地点列を保ち、確定するまで探索しない。

確定時に末尾を「着」に変え、探索を始める。仮線を消し、右ペインに「探索中…」を表示し、図面のカーソルは変えない。150ms後も探索中なら図面中央に「ルート探索中…」と回転表示を出す。動きを減らす設定では回転を止める。探索中は地点を追加しない。Escapeや解除、ツール切替による中断は受け付ける。終了・失敗・取消で処理中表示を消し、取り消した探索の結果は反映しない。

- ワールドでは、確定ルート上の任意の点や接続した地域・目印を指定する。地域は中心点として扱う。線が1本もないときは「設定済みのルートがありません。」、線から外れたときは「選択位置に経路がありません。」と表示する。
- 地域では、街道・その他の道、確定トンネル、設定ルート上を指定する。通常ルートの途中は出発・到着に使える。経由地は道路・坑口・地下のほか、通常ルートの丸印（端点・共有頂点）と駅に指定できる。候補は丸印、経由駅、線上、道路・地下の順に判定する。発着専用の線上を末尾に指定すると続けて追加できない。駅は発着に使えず、32点目にも指定できない。往復や逆方向の利用も通過部分だけを計測する。

到達できない場合は警告し、行程を強調しない。地点列を残し、訂正して再確定できる。探索結果から「地点を再編集」を選ぶと行程を消して入力に戻る。地上の道路と利用した設定ルートは青、地下と通過する坑口は紫で示す。近接する未使用の線は強調しない。

「ルート探索を解除」で選択ツールに戻る。Escapeで行程を消して始点待ちに戻り、待機中のEscapeで選択ツールに戻る。他ツールへの切り替えでも探索を破棄する。[図面のモード切替](editor.world.md#モードの移動と保存)でも探索を解除する。解除時には探索Workerを終了する。結果は保存・Undo／Redoに含めない。

### 接続と距離

設定ルート間の乗り換えは両方が頂点を持つ共有点に限る。交差や片側だけの頂点では乗り換えられない。出発・到着・経由の各地点には選んだルートIDを対応付け、線分途中で別ルートに接続しない。座標から最も近い線が複数ある場合は描画順で後の線を採用する。

地域の道路との乗り換えは、道路の分割セル内にある始点・制御点・終点に限る。道路セルの中心と頂点を結ぶ距離を徒歩区間として加える。道路との交差・並走・重複や、線分途中への発着点の指定だけでは接続しない。接続距離を含めて同距離なら道路より設定ルートを優先する。

道路は辺で接する分割セルを接続する。角だけでは渡れない。トンネルとの乗り継ぎは坑口を通る。経由点は指定順を守る。道路上は同じ道路の連結成分内の分割セル中心を直線で結ぶ。直線が道路外の分割セルを1個通る場合は許容し、2個以上を横切る場合は、その区間を道の上の補助点で分けて計測する。角に触れるだけのセルは横切った数に含めない。道路とトンネルの距離には道路上の計測線、道路中心から坑口までの接続、地下の折れ線上で実際に通った部分を加える。

地域では完了済みのWorkerに限り、道路列の位置・順序が完全に一致すれば索引を再利用する。辺でつながる成分に番号を付け、道路の外接範囲が400万セル以下かつ道路セル数の32倍以下なら配列、それ以外は道路の座標キーで参照する。8方向に分けて直線の候補を列挙し、通過できない方向や既知の行程を改善できない候補を除く。同距離で設定ルートを優先する判定を保つ。エディタとMCPの地点指定による照会は同じ探索処理を使う。前回の費用や行程は引き継がない。経由順を逆にたどって残り費用の下限を求め、最良の行程になり得ない候補を除く。疎な道路索引や下限の配列が合計48MiBを超える場合には直線距離の見積もりを使う。

### 駅と経由地の扱い

駅の出入り口の外側に接する道路と、出入り口を指定した通常ルートの頂点で乗降できる。通常ルートは作図・編集時に出入り口の三角を指定し、接続頂点を丸で表示する。出入り口の削除時は参照を解除し、通常ルートの頂点を元の位置に残す。解除後に形状が成立しなければ変更を拒否する。駅内の頂点、単に横切る線、接続先の指定がない重なりは乗降に使わない。駅に外部接続がなければ乗り換えもできない。外部接続を失っても警告や路線削除は行わない。構内では駅の形の内側を徒歩で移動し、走行距離は線路の接続点間で計算する。

駅を続けて指定したときは最後の駅を離れた最初の有効な入力で、両駅に停車する路線がある区間をまとめて確認する。乗り換えがあっても路線選択は求めない。通常ルートでは同じ移動手段の入力をまとめ、乗降前後に登録した徒歩ルートの丸印も含めて、移動手段を離れたときに確認する。徒歩だけなら尋ねない。登録徒歩は指定した両端から隣接頂点をたどり、先に到達した側に割り当てる。同じ段数なら座標キー順。両側の頂点を持つ徒歩以外の通常ルートが対象になる。道路の代替経路は事前に探索しない。

クリック位置の横に「優先する」「優先しない」を表示し、次の地点を選ぶ、確定する、またはEscapeで閉じると優先なしにする。メニューが出た地点を末尾から取り消すと、前の区間の回答を保ち、直前の対象だけ次の離脱時に再確認する。通常ルートの丸印で入力を終えた場合は確定時に尋ねる。入力中は右ペインで区間別に再選択・解除でき、地点は残す。

連続する経由駅は出入り口の外側を徒歩で経由してもよい。単独の経由駅は乗車・降車・継続乗車のいずれかで停車する。通常ルートの連続頂点間でも道路を利用できる。優先時は隣り合う指定地点ごとに候補の路線を比較し、候補を外れたときに一度だけ地域の長辺の半分を比較距離に加える。時間優先ではその距離の標準徒歩時間を加える。始点駅での乗車・乗り換え、乗降地点側の登録徒歩は離脱としない。優先を外しても候補を禁止せず、優先しても大きな迂回では別経路を採用し得る。表示値には加算しない。

上記の連続区間には次の補正を重ねない。単独の経由駅から先は停車する路線の手段、通常ルートの丸印から先は接続ルートの手段、道路・坑口・地下の経由地の前後では徒歩を優先する。徒歩の指定が重なる区間では徒歩が優先される。優先手段の区間では、距離優先なら距離、時間優先なら移動時間だけを0.2倍で比較する。継続乗車の停車と乗り換えの待ち時間は全分を加える。表示する距離・時間には重みを掛けない。経由地の指定により比較の重みが変わるため、表示時間の最小値は保証しない。 [MCPで優先条件を省略した場合](../L6/mcp/mcp.get-region-route.md)は連続駅間を軌道に限定し、同じ駅での乗り換えを許す。

### 所要時間と表示

軌道を乗り通す途中駅では個別指定または標準停車時間を加え、通過時は加算しない。乗り換えでは構内徒歩に両ルートの標準停車時間の大きい方を1回加える。初乗車・最終降車は構内徒歩のみ。地上の経由地に出向かずに同じ駅で降りて再乗車することで停車時間を省くことはできない。移動時間を伴わない手段でも停車と乗り換えは別に加算する。

低速・標準・高速ごとに、通常区間の距離を比率適用後の速度で割って所要時間を合計する。道路・坑口・地下・頂点への接続は徒歩（3・4・5 km/h）で計算する。「移動時間を伴わない」区間は距離に含め、距離・方向・速度比率を問わず3段階とも0分とする。任意の休憩や宿泊時間は含めない。

設定ルートを含む行程では「移動手段」の下に利用順で1行ずつ字下げして並べ、長い名称は同じ字下げで折り返す。通常は100%以外の比率を添え、時間を伴わない手段には「∞」を添える。同じ手段と適用比率が続く間はまとめ、別の手段を挟むと再掲する。道路中心から頂点への接続だけでは行を追加しない。道路・トンネルだけなら「ゆっくり目」「普通」「早足」と速度を表示する。

区間・合計とも所要時間は常に0以上とする。合計が0なら「0分」と表示する。正の合計は区間ごとに丸めず、合算後に分単位で切り上げて最低1分とする。画面では次の単位で四捨五入し、繰り上がった単位を使う。下位単位が0なら省略する。1日は24時間、1週間は7日とし、月・年には換算しない。

| 合計 | 表示単位 | 例 |
| --- | --- | --- |
| 1分以上1時間未満 | 1分 | 約35分 |
| 1時間以上1日未満 | 10分 | 約1時間20分 |
| 1日以上1週間未満 | 1時間 | 約2日と5時間 |
| 1週間以上 | 1日 | 約3週間と2日 |

距離は1,000 m未満ならm、それ以上はkmで小数第2位まで表示する。表示用の丸めは距離比較や[MCPの応答](../L6/mcp/README.md)には適用しない。

## 関連実装・テスト

| 種別 | 処理名 | 概要 | リンク |
| --- | --- | --- | --- |
| テスト | 地域の軌道ルートは長押しと↓で開き、未登録時は通常の入力を維持する | 軌道用の手段の有無による操作の違いを確認する | [editor.route-search.spec.ts](../../../tests/ST/L5/browser/editor.route-search.spec.ts) |
| テスト | 地域の軌道ルートで駅指定・通過・拒否・確定・再編集取消と停車駅からの選択を行う | 路線全体の選択と編集の取消を確認する | [editor.route-search.spec.ts](../../../tests/ST/L5/browser/editor.route-search.spec.ts) |
| テスト | 軌道ルートは逆順の重複を拒否し、0分停車の普通と快速を併設できる | 停車駅列の重複判定と区間運転の併設を確認する | [editor.route-search.spec.ts](../../../tests/ST/L5/browser/editor.route-search.spec.ts) |
| テスト | 軌道用の手段は通常ルートの候補に出ず、使用中の手段は割り当てを外すまで軌道用にできない | 候補の絞り込み、図面別の使用状況、再割り当て後の変更と保存を確認する | [editor.route-search.spec.ts](../../../tests/ST/L5/browser/editor.route-search.spec.ts) |
| テスト | 軌道用の登録と軌道ルートの保存後の履歴、未入場での解除と再入場後の削除 | 地域をまたぐ手段の変更と履歴を確認する | [editor.route-search.spec.ts](../../../tests/ST/L5/browser/editor.route-search.spec.ts) |
| テスト | 駅の外周間と構内を計測し、孤立駅・一般施設・無効な参照を経由しない | 駅を経由できる条件と構内距離を確認する | [model.rail-routes.test.ts](../../../tests/UT/L3/model.rail-routes.test.ts) |
| テスト | 4分割の斜め分岐で描画上の投影点と駅面までの補正を使う | 斜線と駅の接続点を確認する | [model.rail-routes.test.ts](../../../tests/UT/L3/model.rail-routes.test.ts) |
| テスト | 同距離なら逆順・配列順・改名・保存往復に左右されず、短い経路があれば優先する | 経路選択の再現性を確認する | [model.rail-routes.test.ts](../../../tests/UT/L3/model.rail-routes.test.ts) |
| テスト | 飛び飛びの駅指定、拒否駅の再点灯防止、直前駅からの再開と新規取消 | 駅指定の失敗から続行できることを確認する | [model.rail-routes.test.ts](../../../tests/UT/L3/model.rail-routes.test.ts) |
| テスト | 両端から延伸・短縮しても既存区間と個別0分を維持し、再編集取消で元に戻す | 延伸前の設定と取消後の復元を確認する | [model.rail-routes.test.ts](../../../tests/UT/L3/model.rail-routes.test.ts) |
| テスト | 端の短縮では次の0分停車駅を端にし、1停車駅になる操作を拒否する | 短縮後の両端の扱いを確認する | [model.rail-routes.test.ts](../../../tests/UT/L3/model.rail-routes.test.ts) |
| テスト | 共通区間と区間運転を許可し、通過を除く停車駅列全体の一致を逆順でも拒否する | 通過・0分停車・区間運転・再編集と同一路線内の反復を照合する | [model.rail-routes.test.ts](../../../tests/UT/L3/model.rail-routes.test.ts) |
| テスト | 確定に両端の駅・名称・軌道用の移動手段・分単位の停車時間を必要とする | 登録に必要な設定と時間の範囲を確認する | [model.rail-routes.test.ts](../../../tests/UT/L3/model.rail-routes.test.ts) |
| テスト | 構内走行を含めて短い直通線を選び、途中駅を指定すれば迂回する | 指定駅によって通る線路が変わることを確認する | [model.rail-routes.test.ts](../../../tests/UT/L3/model.rail-routes.test.ts) |
| 実装 | `RouteMenu` | 通常ルートと軌道ルートを切り替える | [route-menu.ts](../../../src/features/routing/route-menu.ts) |
| 実装 | `RailNetwork` | 共有点と駅構内の距離を使って駅間の経路を求める | [rail-path.ts](../../../src/features/routing/rail-path.ts) |
| 実装 | `RailEditor` | 駅の指定、設定ダイアログと路線全体の選択を扱う | [rail-editor.ts](../../../src/features/routing/rail-editor.ts) |
| 実装 | `RailDraft` | 停車駅列を編集し、既存路線との停車駅列全体の重複を検証する | [rail-draft.ts](../../../src/features/routing/rail-draft.ts) |
| 実装 | `pop` | 到着費用の見積もりが最小の候補を取り出す | [frontier.ts](../../../src/features/routing/frontier.ts) |
| 実装 | `queryRegion` | 経由地を指定した地域の照会で地形から道を抽出する | [region-query.ts](../../../src/features/mcp/region-query.ts) |
| 実装 | `preferenceGroups / preferenceIds` | 登録徒歩の接続、連続する指定点の候補、優先条件を検証する | [preferences.ts](../../../src/features/routing/preferences.ts) |
| 実装 | `showPreferenceMenu` | クリック位置に優先の二択を表示する | [preference-menu.ts](../../../src/features/routing/preference-menu.ts) |
| テスト | 駅を離れた道路だけを取り消すと同じ道路の再指定で優先を聞き直し、駅も続けて追加できる | 最後の区間だけを未回答に戻す | [editor.route-search.spec.ts](../../../tests/ST/L5/browser/editor.route-search.spec.ts) |
| テスト | 徒歩ルートで接続する渡し船しかない場合も丸印を離れた時に一度だけ優先を尋ねる | 登録徒歩を含む離脱と再確認を調べる | [editor.route-search.spec.ts](../../../tests/ST/L5/browser/editor.route-search.spec.ts) |
| テスト | 連続駅の優先は徒歩を許し、同じ移動手段の別路線と実時間を変えない | 軌道と徒歩の比較を検証する | [model.route-search.rail.test.ts](../../../tests/UT/L3/model.route-search.rail.test.ts) |
| テスト | 登録徒歩を介した渡し船を優先しても大幅に有利な道路へ切り替えられる | 乗降前後の接続と大幅な迂回を比較する | [model.route-search.test.ts](../../../tests/UT/L3/model.route-search.test.ts) |
| 実装 | `RegionRoute` | Workerによる行程の探索と画面への反映を管理する | [search-session.ts](../../../src/features/routing/search-session.ts) |
| 実装 | `journeyBounds` | 道路の連結、乗降条件、経由順を使って目的地までの費用の下限を求める | [journey-bounds.ts](../../../src/features/routing/journey-bounds.ts) |
| 実装 | `findJourney` | 経由順を保って距離、標準所要時間、乗り換え回数を比較し、経由地に応じて移動手段を優先する | [journey.ts](../../../src/features/routing/journey.ts) |
| 実装 | `routeMarkers` / `nearRouteMarker` | 通常ルートの端点と共有頂点を抽出して指定位置と照合する | [network.ts](../../../src/features/routing/network.ts) |
| 実装 | `drawRouteMarkers` | 地域の経由候補の丸と接続ルートを強調する | [render.ts](../../../src/features/routing/render.ts) |
| 実装 | `connectRail` / `railSurface` | 駅の出入り口と軌道ルートの乗降、停車、通過、乗り換えを接続する | [rail-links.ts](../../../src/features/routing/rail-links.ts) |
| 実装 | `outsideRoads` / `StationWalk` | 出入り口外の道路と敷地内の徒歩経路を求める | [station-walk.ts](../../../src/features/routing/station-walk.ts) |
| 実装 | `edgeLength` / `journeyClock` | 走行と構内徒歩の実長、停車・乗り換えを含む時間を計算する | [network.ts](../../../src/features/routing/network.ts) |
| テスト | 道路索引の再利用と迂回を含む長距離探索 | 道路列の変更検出と再探索の距離を確認する | [model.route-search.test.ts](../../../tests/UT/L3/model.route-search.test.ts) |
| テスト | 経由駅と停車時間を含む探索は道路索引の形式によらず同じ費用で再現できる | 経由駅での停車、距離・時間と到達可否を逆探索の有無で比較する | [model.route-search.rail.test.ts](../../../tests/UT/L3/model.route-search.rail.test.ts) |
| テスト | `parallelRailJourney` | 徒歩で停車を避けられる4駅の路線を単体・画面・MCPの照合に使う | [rail-journey.ts](../../../tests/helpers/rail-journey.ts) |
| テスト | `railJourney` | 快速と普通の停車駅が異なる地域を単体・画面・MCPの照合に使う | [rail-journey.ts](../../../tests/helpers/rail-journey.ts) |
| テスト | 共通区間から分岐する直通便を往復とも自動選択し、利用路線の停車時間だけを加える | 直通便と共通区間の同点選択を確認する | [model.route-search.rail.test.ts](../../../tests/UT/L3/model.route-search.rail.test.ts) |
| テスト | 軌道の経由駅には通過でなく停車し、逆方向も個別停車時間を一度だけ加える | 復路の停車と時間を照合する | [model.route-search.rail.test.ts](../../../tests/UT/L3/model.route-search.rail.test.ts) |
| テスト | 駅の外部接続がある場合だけ乗り換え可能で標準停車時間の最大値を加える | 外部接続と再入場の影響を確認する | [model.route-search.rail.test.ts](../../../tests/UT/L3/model.route-search.rail.test.ts) |
| テスト | 短い道路と速い軌道を切り替え、駅の凹部を横切らずに歩く | 比較順と凹角を通る経路を調べる | [model.route-search.rail.test.ts](../../../tests/UT/L3/model.route-search.rail.test.ts) |
| テスト | 駅の道路・通常ルートへの接続は出入り口ごとに判定し、駅の下を通るだけでは乗車しない | 明示接続、道路の再接続と下地道路を確認する | [model.route-search.rail.test.ts](../../../tests/UT/L3/model.route-search.rail.test.ts) |
| テスト | 駅と道路の経由順を保ち、0分停車と乗降・乗り換えを経由として区別する | 乗降・継続乗車と双方向の乗り換え加算を検証する | [model.route-search.rail.test.ts](../../../tests/UT/L3/model.route-search.rail.test.ts) |
| テスト | 時間優先では通常ルートの速度比率を使い、同時間なら距離、同距離なら乗り換え回数で選ぶ | 通常ルートの速度と直通の優先条件を検証する | [model.route-search.rail.test.ts](../../../tests/UT/L3/model.route-search.rail.test.ts) |
| テスト | 連続通過と途中停車を区別し、往復とも接続点間の全区間を走る | 5駅の行程で実長と経由条件を確認する | [model.route-search.rail.test.ts](../../../tests/UT/L3/model.route-search.rail.test.ts) |
| テスト | 通常ルートの経由地は端点と共有頂点だけをまとめ、接続ルートの利用を必須にする | 曲がり角と交差を除外し、経由点で接続ルートを使うことを確認する | [model.route-search.test.ts](../../../tests/UT/L3/model.route-search.test.ts) |
| テスト | 経由地で優先する手段の比較値を20%にし、実距離と所要時間を維持する | 徒歩と船の比較の境界と経由地による切り替えを確認する | [model.route-search.test.ts](../../../tests/UT/L3/model.route-search.test.ts) |
| テスト | 駅と船着き場の経由指定で徒歩と渡し船を挟んだ二つの軌道を利用できる | 船の出口指定の有無と混在する手段の順を確認する | [model.route-search.rail.test.ts](../../../tests/UT/L3/model.route-search.rail.test.ts) |
| テスト | 駅経由後の継続乗車は移動時間だけを優先し、停車時間を割り引かず徒歩と比較する | 途中駅で降りた後の再乗車と継続乗車を比較する | [model.route-search.rail.test.ts](../../../tests/UT/L3/model.route-search.rail.test.ts) |
| テスト | 右ペインの距離優先と時間優先で徒歩と快速を再探索する | 地点と地域Workerを保持し、元の条件で同じ表示に戻ることを確認する | [editor.route-search.spec.ts](../../../tests/ST/L5/browser/editor.route-search.spec.ts) |
| テスト | 連続する経由駅の間は軌道で移動し、道路を挟んだ場合だけ途中下車できる | 双方向、道路索引の密度、優先条件、分断を比較する | [model.route-search.rail.test.ts](../../../tests/UT/L3/model.route-search.rail.test.ts) |
| テスト | 経由駅の連続追加で徒歩区間が乗車に変わり、右クリック解除で元の行程に戻る | 途中下車できる駅間で制約の追加・解除を照合する | [editor.route-search.spec.ts](../../../tests/ST/L5/browser/editor.route-search.spec.ts) |
| テスト | 右ペインで探索条件を切り替え、経由駅に停車する行程を維持する | 旧応答の破棄、経由駅の維持と個別解除、探索解除時の初期化を確認する | [editor.route-search.spec.ts](../../../tests/ST/L5/browser/editor.route-search.spec.ts) |
| テスト | 地域の通常ルートは端点と分岐に丸を表示し経由地にできる | 共有点の強調、線上の発着と経由地点の制限を確認する | [editor.route-search.spec.ts](../../../tests/ST/L5/browser/editor.route-search.spec.ts) |
| 実装 | `findRegionWalk` | 道路・坑口・トンネル・設定ルートを通る最短行程を実距離で求める | [region-route-search.ts](../../../src/features/map/region-route-search.ts) |
| テスト | 通常ルートは駅の横断・駅内終点を許し、指定した共有頂点だけを駅の移動と変形に追従させる | 駅を移動・変形・削除した場合の接続と一般施設の横断禁止を確認する | [model.route-search.test.ts](../../../tests/UT/L3/model.route-search.test.ts) |
| テスト | 駅の出入り口を指定した通常ルートだけが移動に追従し、出入り口の削除とUndo・Redoで接続を切り替える | 始点・終点の指定、共有頂点の移動と削除、番号変更と保存履歴を確認する | [editor.route-search.spec.ts](../../../tests/ST/L5/browser/editor.route-search.spec.ts) |
| テスト | 駅を横断する通常ルートは制御点で出入り口を指定したときだけ接続する | 横断する線への制御点追加と、同位置に作り直した出入り口への再接続を確認する | [editor.route-search.spec.ts](../../../tests/ST/L5/browser/editor.route-search.spec.ts) |
| テスト | 順次指定の末尾と途中の訂正、確定前の仮線、ツール切替と遅延応答の破棄 | 連続追加、遅延応答の破棄、個別解除、出発点の保護、余白を確認する | [editor.route-search.spec.ts](../../../tests/ST/L5/browser/editor.route-search.spec.ts) |
| テスト | 道路ルートの距離・経由上限・到達不可・一時表示 | 経由地点の上限、到達不能時の案内、経路の一時表示を確認する | [editor.route-search.spec.ts](../../../tests/ST/L5/browser/editor.route-search.spec.ts) |
| テスト | 道路の最短経路・順序付き経由・到達不可 | 最短経路と経由点の順序、到達できない場合の判定を確認する | [model.route-search.test.ts](../../../tests/UT/L3/model.route-search.test.ts) |
| 実装 | `RoadGrid` | 道路の連結成分を索引化し、再利用時に前回の費用を消す | [road-visibility.ts](../../../src/features/map/road-visibility.ts) |
| テスト | 遠い橋を経由する道路で密な索引と疎な索引が同じ行程を返す | 経由点・離れた道路・行境界での接続を確認する | [model.route-search.test.ts](../../../tests/UT/L3/model.route-search.test.ts) |
| 実装 | `visibleRoadCandidates` | 道路外を通るセル数に応じて直線計測できる候補を列挙する | [road-visibility.ts](../../../src/features/map/road-visibility.ts) |
| テスト | 坑口を介して地上と地下を結び、内部で終了・折り返し・経由できる | 地下の部分区間と接続を含む距離を検証する | [model.route-search.test.ts](../../../tests/UT/L3/model.route-search.test.ts) |
| 実装 | `LineEditor` | 頂点の追加・移動・削除の下書きと確定・取消、移動手段と比率の設定を扱う | [line-editor.ts](../../../src/features/routing/line-editor.ts) |
| 実装 | `StationRouteDraft` / `connectStationVertices` / `syncRouteEntrances` | 地域の通常ルートの駅への接続、共有頂点の追従と参照の検証を扱う | [station-entrances.ts](../../../src/features/routing/station-entrances.ts) |
| 実装 | `routeIssue` / `routeInRange` / `shiftRoutes` | 交差・重なりの検証と行列編集時の範囲判定・頂点移動を行う | [geometry.ts](../../../src/features/routing/geometry.ts) |
| 実装 | `RouteFeedback` | 両モードの仮線と探索中表示を管理する | [feedback.ts](../../../src/features/routing/feedback.ts) |
| テスト | 到着点の仮線と探索中の連打・取消・再探索 | 定規に重ならない仮線、探索中のカーソル、重複入力、取消、送信失敗と再試行を確認する | [editor.route-search.spec.ts](../../../tests/ST/L5/browser/editor.route-search.spec.ts) |
| 実装 | `updateRoute` | 地域の探索開始・完了時に行程欄と図面を更新する | [editor.ts](../../../src/app/editor.ts) |
| 実装 | `RouteSession` | 両モードの出発・経由・到着地点と各地点のルートID、探索状態を管理する | [session.ts](../../../src/features/routing/session.ts) |
| 実装 | `calculate` | 地点ごとのルートIDを引き継ぎ、道路列が一致すれば索引を再利用する | [region-route.worker.ts](../../../src/features/map/region-route.worker.ts) |
| 実装 | `nearLine` / `connectLines` | 線上の指定点を求め、共有頂点・道路との接続を探索に加える | [network.ts](../../../src/features/routing/network.ts) |
| 実装 | `isSpeedRatio` / `routeSpeed` / `travelMinutes` | 速度比率を検証し、各区間の適用速度から行程全体の時間を求める | [network.ts](../../../src/features/routing/network.ts) |
| 実装 | `routeMeters` / `walkingEstimates` | 図面の距離をメートルに換算し、徒歩の参考時間を求める | [walking.ts](../../../src/features/routing/walking.ts) |
| 実装 | `formatRouteDistance` / `formatRouteTime` | 単位と表示精度を距離・所要時間に合わせる | [format.ts](../../../src/features/routing/format.ts) |
| 実装 | `drawSavedRoutes` / `drawRoute` | 確定した線と探索結果を描き分ける | [render.ts](../../../src/features/routing/render.ts) |
| テスト | ワールドの探索ではルート未設定と経路外を区別する | 未設定時と経路外の案内、連続追加、個別解除とフォーカスを確認する | [editor.route-search.spec.ts](../../../tests/ST/L5/browser/editor.route-search.spec.ts) |
| テスト | 地域で道の切れ目にルートを設定し、道路から乗り継ぐ | 分断した道路を設定ルートで結べることを確認する | [editor.route-search.spec.ts](../../../tests/ST/L5/browser/editor.route-search.spec.ts) |
| テスト | 分岐制御点の削除拒否と共有頂点の追従 | 共有する頂点の削除と移動の扱いを検証する | [editor.route-search.spec.ts](../../../tests/ST/L5/browser/editor.route-search.spec.ts) |
| テスト | ワールドの長距離探索は速度ごとに週間・日・時間を表示する | 到着点待ちの仮線が定規に重ならないことと、速度別に表示単位が切り替わることを確認する | [editor.route-search.spec.ts](../../../tests/ST/L5/browser/editor.route-search.spec.ts) |
| テスト | 地域のルート下書きで制御点を編集し、取消と確定を分ける | 編集内容の破棄と反映を区別する | [editor.route-search.spec.ts](../../../tests/ST/L5/browser/editor.route-search.spec.ts) |
| テスト | ワールドの下書きで線分重複を迂回し、確定前の変更を破棄できる | 重複時の警告と解消と下書き取消時の復元を確認する | [editor.route-search.spec.ts](../../../tests/ST/L5/browser/editor.route-search.spec.ts) |
| テスト | 設定ルートと道路の交差・頂点乗降・途中経由・逆方向 | 単なる交差と乗換点を区別し、線上での折り返しを検証する | [model.route-search.test.ts](../../../tests/UT/L3/model.route-search.test.ts) |
| テスト | 同距離は設定ルートを採用し遠回りなら道路を優先 | 同距離の場合だけ設定ルートを優先することを確認する | [model.route-search.test.ts](../../../tests/UT/L3/model.route-search.test.ts) |
| テスト | 行程表示は合計時間に応じて四捨五入し、日・週間へ繰り上げる | 時間表示の境界と繰り上げを検証する | [model.route-search.format.test.ts](../../../tests/UT/L3/model.route-search.format.test.ts) |
| テスト | 行程の距離表示は1,000m以上でkmに切り替える | 表示単位の切替境界と小数部を確認する | [model.route-search.format.test.ts](../../../tests/UT/L3/model.route-search.format.test.ts) |
| テスト | 道路中心からずれた制御点への乗降距離を徒歩で加算する | 乗降に必要な接続区間を徒歩で計測することを確認する | [model.route-search.test.ts](../../../tests/UT/L3/model.route-search.test.ts) |
| テスト | ワールドと地域で遠くて速い行程は経由地で選ぶ | 距離優先の経路と経由地を指定した経路を比較する | [model.route-search.test.ts](../../../tests/UT/L3/model.route-search.test.ts) |
| テスト | 速度比率の範囲と刻み、移動速度の小数を保つ | 比率の範囲・刻みと適用後の速度の精度を確認する | [model.route-search.speed.test.ts](../../../tests/UT/L3/model.route-search.speed.test.ts) |
| 実装 | `editSnapshot` | 履歴用に頂点と割り当てを複製する | [edit-snapshot.ts](../../../src/features/history/edit-snapshot.ts) |
| 実装 | `shiftDocument` | 地域の行列変更に合わせて頂点をずらす | [document.ts](../../../src/features/map/document.ts) |
| 実装 | `mapLinesOccupied` / `deleteMapLines` | 削除範囲を通る線を検出し、残る線の座標を調整する | [row-column-edit.ts](../../../src/features/map/row-column-edit.ts) |
| 実装 | `renderRegion` | 地域のルートと編集状態を描く | [viewport.ts](../../../src/modes/region/viewport.ts) |
| 実装 | `endpointAt` / `speedPreview` | セル中央への補正後に共有点を照合し、移動手段設定では速度と比率欄の状態を更新する | [line-editor.ts](../../../src/features/routing/line-editor.ts) |
| 実装 | `InputDialog` / `updateNote` | 設定中のフォームを速度表示の更新処理に渡す | [dialog.ts](../../../src/components/dialog.ts) |
| 実装 | `travelModeList` / `renderRegionInspector` | 通過順に一覧を組み立て、地域の選択欄でも行単位で表示する | [session.ts](../../../src/features/routing/session.ts)・[inspector.ts](../../../src/modes/region/inspector.ts) |
| テスト | 別ルートとの交差と接触だけを許し、自己交差と線分重複を拒否する | 1本の範囲と交差・重複判定を検証する | [model.route-search.test.ts](../../../tests/UT/L3/model.route-search.test.ts) |
| テスト | 交差と片側だけの頂点で乗り換えず、共有頂点でのみ接続する | 探索地点の所属と乗り換え条件を照合する | [model.route-search.test.ts](../../../tests/UT/L3/model.route-search.test.ts) |
| テスト | ワールドの交差を確定して保存し、交差位置を経由しても乗り換えない | 交差の保存往復と経由地での乗り換え制限を確認する | [editor.route-search.spec.ts](../../../tests/ST/L5/browser/editor.route-search.spec.ts) |
| テスト | 地域で別ルートを横切る線を確定し、交差だけでは分岐しない | 地域でも単純交差を乗り換えに使わないことを確認する | [editor.route-search.spec.ts](../../../tests/ST/L5/browser/editor.route-search.spec.ts) |
| テスト | 時間を伴わない区間は距離や方向にかかわらず0分で通常区間だけを合算する | 最大対角・区間分割・通常区間との混在を検証する | [model.route-search.speed.test.ts](../../../tests/UT/L3/model.route-search.speed.test.ts) |
| テスト | 地域の時間を伴わないルートは速度比率と方向によらず0分になる | 地域で往復とも3段階の0分を確認する | [editor.route-search.spec.ts](../../../tests/ST/L5/browser/editor.route-search.spec.ts) |
| テスト | 行程の移動手段を通過順に並べ、別の手段を挟んだ徒歩を再掲する | 順序、連続区間、比率・∞表示と長い名称の折り返しを確認する | [editor.route-search.spec.ts](../../../tests/ST/L5/browser/editor.route-search.spec.ts) |
