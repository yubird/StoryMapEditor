# MCPツール一覧

起動中のStoryMapEditorを外部クライアントから読み取り専用で照会する。初めて接続するときは[接続・認証と共通の応答形式](mcp.protocol.md)、画面上の設定は[MCP接続設定](../../L4/ui.application-menu.md#mcp接続と作品の照会)を参照する。

| 物理名 | 概要 |
| --- | --- |
| [`get_editor_context`](mcp.get-editor-context.md) | 現在の作品、図面、選択、表示範囲を取得する。 |
| [`get_floorplan_overview`](mcp.get-floorplan-overview.md) | 施設の敷地と、建物・階・登録部屋の関係を取得する。 |
| [`list_comments`](mcp.list-comments.md) | 作者のシナリオ順にコメントのプレビューと保存位置を列挙する。 |
| [`get_comment`](mcp.get-comment.md) | コメント本文・補足と、ジャンプ先の図面・位置を取得する。 |
| [`get_map_legend`](mcp.get-map-legend.md) | PNGの描画時点に対応する領域・画素・対象IDの凡例を取得する。 |
| [`render_map`](mcp.render-map.md) | 図面全体、指定位置、保存コメントの場面をPNGで取得する。 |
| [`get_world_route`](mcp.get-world-route.md) | 表示中のワールドで地域・目印・座標を結ぶ行程を読む。 |
| [`get_region_route`](mcp.get-region-route.md) | 表示中の地域で道路・トンネル・設定ルートを使う行程を読む。 |
| [`inspect_region_layers`](mcp.inspect-region-layers.md) | 地域の一点・矩形・経路上で地形と線路の重なりを確認する。 |
| [`find_places`](mcp.find-places.md) | 指定図面の場所を名前・補足・ID・種類で検索する。 |
| [`get_place`](mcp.get-place.md) | 場所IDから形状、所属、関連する建物・部屋・建具・光源を取得する。 |
| [`list_nearby`](mcp.list-nearby.md) | 場所の周囲または指定範囲に重なる対象を列挙する。 |

公開名と入力スキーマは[ツール定義](../../../../src/desktop/mcp/tools.ts)、外部からの動作確認は[製品版MCPテスト](../../../../tests/ST/L6/mcp/mcp.tools.e2e.ts)に対応する。
