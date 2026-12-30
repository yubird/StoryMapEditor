# ソースファイル名と配置の点検

[作業計画](README.md#進捗管理)の対応05。基準は `work/20261230_source-refactor` の `fac1a3f6`。

**先に見直すなら、間取りの壁・建具と地形ブラシの4件（R01〜R04）。** 壁の結合や消去を探すときに対象が名前から分からず、通常の地形を塗る処理は `stairs.ts` にある。いずれもファイルの責務を変えずに改善できる。

このコミットで既存ファイルの改名・移動はなかった。`src/` では [preset-list.ts](../../../src/components/preset-list.ts) と [path-geometry.ts](../../../src/features/mcp/path-geometry.ts) を追加し、旧処理の `features/floorplan/room-placement.ts` を削除した。以下はコミット後の調査結果で、ファイル名と参照数は調査時点の記録で、実装リンクは整理後の配置を示す。

| 判定 | ファイル数 | 判断の基準 |
| --- | ---: | --- |
| 改名推奨 | 16 | 対象が読み取れない、または名前から想像する範囲と実装がずれている |
| 移動推奨 | 4 | 複数モードや両アプリが使う定義・処理を特定モードの外に集められる |
| 分割推奨 | 5 | 独立して変わる処理が同居し、改名だけでは探しにくさが残る |
| 現状維持 | 335 | フォルダを含めて読めば用途が分かる、または今回の調査では変更の根拠が弱い |
| 合計 | 360 | 1ファイルにつき主な判定を1つ付けた |

## 調査範囲と表の読み方

- Git管理下の `src/` のTypeScript・JavaScript（型宣言を含む）を対象に、フォルダ名、冒頭の説明、公開する関数・型、参照元を照合した。候補は処理本体も確認した。HTML・CSS・静的素材やテスト自体の改名は対象外。
- パスは `src/` 起点。改名案は同じフォルダ内の新しい名前。移動案・分割案は配置先を示す。番号はこの資料内の識別用。
- **参照元** は左から `src/`・`tests/`・`docs/specs/` のファイル数。コードの相対パスや `/src/` で始まる文字列、HTMLの `src`、仕様のMarkdownリンクを集計した。同一ファイルからの複数参照は1件。型参照・再エクスポートも含む。
- 間接参照、動的に組み立てるパス、リンク外の記述、ビルド設定やスクリプトは件数に含めていない。0件でも未使用とは限らない。右端のリンクは変更時に確認する代表的な試験で、今回の調査での実行結果は含まない。

## 改名推奨

R01〜R04 を先行候補とする。用語を合わせる R07・R08 と、表示を分担する R10・R11 は各組で同時に扱う。

| 番号 | 調査時のファイル | 改名案 | 判断の根拠 | 参照元 | 関連試験 |
| --- | --- | --- | --- | ---: | --- |
| R01 | [`features/floorplan/connect.ts`](../../../src/features/floorplan/wall-join.ts) | `wall-join.ts` | `connectWalls` は同種で端点が一直線上に接する壁・塀を結合する。階段やはしごの `connection-*` と区別できる。 | 1 / 2 / 0 | [壁の結合](../../../tests/UT/L3/model.floorplan-editing.test.ts) |
| R02 | [`features/floorplan/erase.ts`](../../../src/features/floorplan/wall-erase.ts) | `wall-erase.ts` | `eraseWallSegment`、`cutWall`、`eraseWallsInCells` の対象は壁・塀。床材や家具の消去を探すときに紛らわしい。 | 2 / 2 / 0 | [切断・消去](../../../tests/UT/L3/model.erase-and-roads.floorplan.test.ts) |
| R03 | [`features/floorplan/materials.ts`](../../../src/features/floorplan/fixture-materials.ts) | `fixture-materials.ts` | `FIXTURE_MATERIALS` と `configureFixture` が扱うのは建具の素材・設定。床材や壁材と区別できる。 | 5 / 1 / 1 | [建具設定](../../../tests/UT/L3/model.fixture-settings.test.ts) |
| R04 | [`features/brush/stairs.ts`](../../../src/features/brush/terrain-brush.ts) | `terrain-brush.ts` | `paintTerrain` と `paintTerrainAt` は通常の地形も更新する。階段を置ける地形かどうかも判定する。描画側の `canvas/terrain-paint.ts` とも区別できる。 | 8 / 3 / 1 | [地形と階段](../../../tests/UT/L3/model.terrain-steps.test.ts) |
| R05 | [`features/floorplan/floor-edit.ts`](../../../src/features/floorplan/floor-material-edit.ts) | `floor-material-edit.ts` | `editFloor` は選択した床材を移動・伸縮する。階そのものの編集と読み違えやすい。 | 1 / 0 / 0 | [間取り編集](../../../tests/ST/L5/browser/editor.floorplan-editing.spec.ts) |
| R06 | [`features/placed-assets/name-history.ts`](../../../src/features/placed-assets/furniture-name-history.ts) | `furniture-name-history.ts` | `furnitureNames` と `normalizeFurnitureNames` が扱うのは家具名の履歴。施設名や操作履歴とは用途が異なる。 | 3 / 2 / 1 | [名称履歴](../../../tests/UT/L3/model.name-history.test.ts) |
| R07 | [`features/canvas/line-selection.ts`](../../../src/features/canvas/row-column-selection.ts) | `row-column-selection.ts` | `LineSelection` の軸・位置・起点で行や列の選択範囲を管理する。線の描画や路線選択との混同を防ぐ。 | 8 / 1 / 0 | [行列選択](../../../tests/UT/L3/model.line-selection.test.ts) |
| R08 | [`features/map/line-edit.ts`](../../../src/features/map/row-column-edit.ts) | `row-column-edit.ts` | `mapLinesOccupied`、`deleteMapLines` は地域の行・列を扱う。行列選択側と用語をそろえる。 | 1 / 4 / 1 | [行列選択](../../../tests/UT/L3/model.line-selection.test.ts) |
| R09 | [`features/canvas/resize-size.ts`](../../../src/features/canvas/resize-indicator.ts) | `resize-indicator.ts` | `showResizeSize` はリサイズ中の寸法表示を担当する。寸法計算を探すときの誤読を減らせる。 | 2 / 1 / 1 | [寸法表示](../../../tests/UT/L3/model.resize-size.test.ts) |
| R10 | [`features/map/plan-validation.ts`](../../../src/features/map/floorplan-status-overlay.ts) | `floorplan-status-overlay.ts` | `renderPlanValidation` は検証結果を施設上に描画する。検証処理を探す人が表示側と判別できる。 | 1 / 1 / 0 | [検証表示](../../../tests/ST/L4/browser/ui.floorplan-entry.validation.spec.ts) |
| R11 | [`features/map/plan-validation-layout.ts`](../../../src/features/map/floorplan-status-layout.ts) | `floorplan-status-layout.ts` | `validationLayout` は表示位置や引き出し線を決める。描画側と同時に名前をそろえる。 | 1 / 1 / 1 | [検証表示](../../../tests/ST/L4/browser/ui.floorplan-entry.validation.spec.ts) |
| R12 | [`features/map/route-path.ts`](../../../src/features/map/region-route-search.ts) | `region-route-search.ts` | `findRegionWalk` は道路・トンネル・鉄道の情報を組み合わせて地域の経路を探索する。`routing/journey.ts` の `findJourney` との役割の違いを示せる。 | 8 / 1 / 1 | [経路探索](../../../tests/UT/L3/model.route-search.test.ts) |
| R13 | [`features/world/terrain/planning.ts`](../../../src/features/world/terrain/plan-editor.ts) | `plan-editor.ts` | `TerrainPlanning` は地域や試行経路のポインター操作とパネルを扱う。データを持つ `plan.ts` と区別できる。 | 1 / 0 / 1 | [地形計画](../../../tests/ST/L5/browser/editor.world-terrain.spec.ts) |
| R14 | [`features/fixture-presets/serialization.ts`](../../../src/features/fixture-presets/floorplan-serialization.ts) | `floorplan-serialization.ts` | `serializeFixtureFloorplan` は間取りの各階にある建具を保存用に変換する。プリセット定義の `serializePresets` は `persistence.ts` にある。 | 1 / 1 / 1 | [建具の保存](../../../tests/UT/L1/io.work-fixtures.test.ts) |
| R15 | [`features/brush/line-tool.ts`](../../../src/features/brush/drawing-tool.ts) | `drawing-tool.ts` | `BrushLineTool` は直線のほか、塗りつぶしや図形の操作も管理する。直線処理の `line.ts` と分けて探せる。 | 6 / 0 / 5 | [図形ブラシ](../../../tests/ST/L5/browser/editor.shape-brush.spec.ts) |
| R16 | [`app/rail-tools.ts`](../../../src/app/track-tunnel-tools.ts) | `track-tunnel-tools.ts` | `RailTools` は `trackDown` と `tunnelDown` の両方を扱い、入力途中の操作も取り消す。トンネル側からも探せる。 | 2 / 0 / 2 | [トンネル](../../../tests/ST/L5/browser/editor.tunnel.spec.ts) |

R15・R16 はファイル名と `BrushLineTool`・`RailTools` の関係も確認する。変更時は[直線ブラシ](../../../tests/ST/L5/browser/editor.brush-line.spec.ts)と[線路編集](../../../tests/ST/L5/browser/editor.track-lines.spec.ts)も試験に含める。

## 移動推奨

M01・M02 の移動先は既存の再エクスポート用ファイル。そこに定義を移す案で、参照元の数は移動元だけを数えた。

| 番号 | 調査時のファイル | 移動・集約先 | 判断の根拠 | 参照元 | 関連試験 |
| --- | --- | --- | --- | ---: | --- |
| M01 | [`modes/region/config.ts`](../../../src/features/map/limits.ts) | [`features/map/limits.ts`](../../../src/features/map/limits.ts) | `MAP_*` の定義を既存の再エクスポート先に集約する。ワールド側の地域入力も同じ定義を使う。 | 4 / 0 / 1 | [地域サイズ](../../../tests/UT/L3/model.wide-region.test.ts) |
| M02 | [`modes/floorplan/config.ts`](../../../src/features/floorplan/limits.ts) | [`features/floorplan/limits.ts`](../../../src/features/floorplan/limits.ts) | `PLAN_*` を既存の再エクスポート先に集約する。`SITE_MAX_METERS` などの敷地制限も `site-limits.ts` からの参照を確認する。 | 2 / 0 / 1 | [間取り編集](../../../tests/UT/L3/model.floorplan-editing.test.ts) |
| M03 | [`modes/world/config.ts`](../../../src/features/world/limits.ts) | `features/world/limits.ts` | `WORLD_SCALES` を本体と変換アプリが参照する。画面モードに依存せず両方から読める位置に定数を置く。 | 4 / 3 / 1 | [縮尺変換](../../../tests/UT/L3/converter/converter.world-scale.test.ts) |
| M04 | [`features/map/route.ts`](../../../src/features/routing/search-session.ts) | `features/routing/search-session.ts` | `RegionRoute` は地域とワールドで使われる `RouteSession` の具象クラス。基底クラスと同じ場所に置く。地域用Workerの相対パスに注意。 | 7 / 0 / 1 | [経路操作](../../../tests/ST/L5/browser/editor.route-search.spec.ts) |

M04 は [ワールド編集](../../../src/modes/world/editor.ts)でも生成される。移動時には `new URL` の相対パスを `../map/region-route.worker.ts` に直し、[Worker起動](../../../tests/ST/L6/release/desktop/release.workers.e2e.ts)も確認する。

## 分割推奨

配置判定と地点検索は、分ける関数の範囲が明確。保存処理・経路網・線路編集は影響先が多いため、関連機能の変更に合わせて個別に扱う。

| 番号 | 調査時のファイル | 切り出し先の案 | 判断の根拠 | 参照元 | 関連試験 |
| --- | --- | --- | --- | ---: | --- |
| S01 | [`features/brush/tracks.ts`](../../../src/features/brush/tracks.ts) | `features/placed-assets/facility-placement.ts` | `stationError`、`placementError`、`createPlacementCheck` などの駅・施設配置判定を切り出す。`eraseTrackPoint` の線路消去とは変更理由が異なる。 | 10 / 3 / 0 | [配置判定](../../../tests/UT/L3/model.placement-check.test.ts) |
| S02 | [`features/persistence/files.ts`](../../../src/features/persistence/files.ts) | `features/persistence/map-reader.ts` | `parseMapModel`、`parseMapModelValue` と区画検証を分ける。`ProjectSave`、`download` は出力側に残し、読み込みが画面のダウンロード処理に依存しないようにする。 | 6 / 42 / 1 | [保存往復](../../../tests/UT/L1/io.package-file.test.ts) |
| S03 | [`features/mcp/place-geometry.ts`](../../../src/features/mcp/place-geometry.ts) | `features/mcp/place-query.ts` | `geometry` と `intersects` は位置・交差の計算に残す。検索・識別・ページ分けを行う `queryPlaces` を分ける。 | 3 / 1 / 3 | [地点検索](../../../tests/UT/L6/mcp/mcp.rail-places.test.ts) |
| S04 | [`features/routing/network.ts`](../../../src/features/routing/network.ts) | `features/routing/travel-mode.ts` | `TravelMode`、`speedLimit`、`adjustSpeeds` などの移動手段・速度設定を切り出す。`WalkNode` や `connectLines` は経路網の構築に残す。 | 34 / 4 / 2 | [経路探索](../../../tests/UT/L3/model.route-search.test.ts) |
| S05 | [`features/track/geometry.ts`](../../../src/features/track/geometry.ts) | `features/track/connection-edit.ts` | `trackPath`、`trackInCell` などの計算と、`connectTracks`、`syncStationConnections` などの更新を分ける。既存の `reconnect.ts` と担当範囲を先に整理する。 | 18 / 3 / 1 | [線路接続](../../../tests/UT/L3/model.track-segments.test.ts) |

### 分割時に見落としやすい箇所

- **S01**　`roadPassable` は道路の通行可否も見る。配置判定を分けた後も線路専用と決めつけず、[地形・道路との組み合わせ](../../../tests/UT/L3/model.plan-environment.test.ts)を確認する。
- **S02**　[参照点検スクリプト](../../../scripts/check-references.mjs)にも `src/features/persistence/files.ts` の指定がある。読み込み・保存と[PNG出力](../../../tests/ST/L6/png/browser/png.export.spec.ts)の呼び出し元を区別し、[保存・履歴の依存関係](../../test-and-specification.md#依存関係の点検)を再点検する。
- **S03〜S05**　検索から幾何計算、経路網から移動手段、線路編集から形状計算の順に参照できるか確認する。分けた両側が実行時に互いを読み込む構成は避ける。

## 現状維持

似た名前や行数だけでは変更の理由が弱い。特に次の組み合わせは、フォルダ名と利用側から役割を判断できる。

| 例 | 維持する理由 |
| --- | --- |
| `features/map/document.ts` と `features/floorplan/document.ts` | 地域と間取りで扱う文書が明確。直接参照するテスト側のファイルはそれぞれ139件・98件あり、名前を長くする効果は小さい。 |
| `features/floorplan/structure-edit.ts` と `modes/floorplan/structure-editing.ts` | 前者は構造の配置・削除、後者は画面上の編集操作。所属フォルダが違いを示している。 |
| `features/persistence/package-file.ts` と `features/persistence/work-package.ts` | 地域単位の処理と作品全体の管理を分けている。 |
| `app/editor.ts`、`modes/floorplan/editor.ts`、`modes/world/editor.ts` | 大きいファイルだが、各画面の操作を束ねる役割と名前は合う。分割を検討する場合は、入力・描画・状態のつながりを別途調べる。 |

<details>
<summary>現状維持の全335ファイルをフォルダ別に表示</summary>

| フォルダ | 件数 | ファイル名 |
| --- | ---: | --- |
| `app/` | 12 | `document-session.ts`、`editor-feedback.ts`、`editor-shell.ts`、`editor.ts`、`env.d.ts`、`extension-panels.ts`、`main.ts`、`placement-clipboard.ts`、`project-files.ts`、`settings.ts`、`track-edit.ts`、`work-history.ts` |
| `app/converter/` | 1 | `main.ts` |
| `assets/help/` | 1 | `navigation.js` |
| `components/` | 16 | `dialog.ts`、`document-title.ts`、`eraser-controls.ts`、`input-suggestions.ts`、`inspector-details.ts`、`panel-actions.ts`、`preset-list.ts`、`selection-label.ts`、`themed-button.ts`、`themed-dropdown.ts`、`themed-input.ts`、`themed-switch.ts`、`tool-choice-menu.ts`、`tool-groups.ts`、`tool-icons.ts`、`tool-tooltip.ts` |
| `desktop/` | 13 | `about.ts`、`app-settings.ts`、`auxiliary-position.ts`、`auxiliary-window.ts`、`draft-images.ts`、`filter-preload.cts`、`help.ts`、`main.ts`、`preload.cts`、`project-save.ts`、`start.mjs`、`workspace-ipc.ts`、`workspace.ts` |
| `desktop/converter/` | 3 | `files.ts`、`main.ts`、`preload.cts` |
| `desktop/mcp/` | 5 | `port.ts`、`process.ts`、`server.ts`、`settings.ts`、`tools.ts` |
| `features/brush/` | 10 | `environment.ts`、`fill.ts`、`floorplan-fill.ts`、`line.ts`、`modes.ts`、`pen-path.ts`、`pen-tool.ts`、`replay.ts`、`shape-draft.ts`、`terrain-selection.ts` |
| `features/canvas/` | 16 | `area.ts`、`drawing-grid.ts`、`image-budget.ts`、`map-blocks.ts`、`measurement.ts`、`metrics.ts`、`pointing.ts`、`raster-protocol.ts`、`raster.ts`、`raster.worker.ts`、`render.ts`、`shape-index.ts`、`shape-paths.ts`、`surface.ts`、`terrain-paint.ts`、`viewport.ts` |
| `features/comments/` | 7 | `dialog.ts`、`editing.ts`、`grid.ts`、`list.ts`、`marker.ts`、`model.ts`、`scenario-dialog.ts` |
| `features/directions/` | 2 | `appearance.ts`、`markers.ts` |
| `features/draft-images/` | 5 | `adjust.ts`、`controller.ts`、`manager.ts`、`model.ts`、`render.ts` |
| `features/export/` | 7 | `compass.ts`、`content.ts`、`editor-png.ts`、`footer.ts`、`frame.ts`、`map-png.ts`、`options.ts` |
| `features/fixture-presets/` | 13 | `collection.ts`、`confirmation.ts`、`editing.ts`、`editor.ts`、`fixture.ts`、`floorplan.ts`、`material-finishes.ts`、`material-renderer.ts`、`material-texture.ts`、`material-wood.ts`、`model.ts`、`persistence.ts`、`preview.ts` |
| `features/floorplan/` | 37 | `building-ranges.ts`、`building-ranges.worker.ts`、`building-render.ts`、`building-updates.ts`、`buildings.ts`、`connection-display.ts`、`connection-layout.ts`、`connection-placement.ts`、`document.ts`、`entrances.ts`、`environment.ts`、`fixture-collision.ts`、`fixture-inspector.ts`、`floors.ts`、`level-reference.ts`、`levels.ts`、`limits.ts`、`local-validation.ts`、`model.ts`、`persistence.ts`、`pillar-render.ts`、`pillars.ts`、`render-cache.ts`、`render.ts`、`room-area.ts`、`room-group.ts`、`room-label.ts`、`room-level-copy.ts`、`room-merge.ts`、`rooms.ts`、`site-limits.ts`、`site.ts`、`structure-edit.ts`、`structure-selection.ts`、`tool-menu.ts`、`wall-resize.ts`、`walls.ts` |
| `features/format-converter/` | 5 | `conversion.worker.ts`、`fixtures.ts`、`package-file.ts`、`repair.ts`、`world-scale.ts` |
| `features/history/` | 3 | `edit-snapshot.ts`、`history.ts`、`work-history.ts` |
| `features/labels/` | 9 | `appearance.ts`、`defaults.ts`、`editor.ts`、`fit.ts`、`move.ts`、`resize.ts`、`settings-fields.ts`、`subtitle.ts`、`writing.ts` |
| `features/lights/` | 6 | `editor.ts`、`marker.ts`、`model.ts`、`persistence.ts`、`picker.ts`、`presets.ts` |
| `features/map/` | 6 | `document.ts`、`limits.ts`、`orientation.ts`、`region-route.worker.ts`、`road-visibility.ts`、`site-warnings.ts` |
| `features/mcp/` | 28 | `bearing.ts`、`comments.worker.ts`、`context.ts`、`fixtures.ts`、`floorplan-overview.ts`、`image-frame.ts`、`legend-visibility.ts`、`legend.ts`、`legend.worker.ts`、`object-visibility.ts`、`path-geometry.ts`、`pixel-path.ts`、`places.ts`、`places.worker.ts`、`rail-places.ts`、`region-query.ts`、`region.ts`、`region.worker.ts`、`render-cache.ts`、`render-fixture.ts`、`render.ts`、`render.worker.ts`、`room-structure.ts`、`routes.ts`、`tunnel-geometry.ts`、`tunnel-legend.ts`、`vertical-context.ts`、`worker-query.ts` |
| `features/palette/` | 6 | `editor.ts`、`history-references.ts`、`list.ts`、`palette.ts`、`panel.ts`、`saved-references.ts` |
| `features/persistence/` | 19 | `label-coordinates.ts`、`map-values.ts`、`package-file.ts`、`package-format.ts`、`package-schema.ts`、`package-store.ts`、`package-validation.ts`、`package-validation.worker.ts`、`package-zip.ts`、`prepared-work.ts`、`region-read.ts`、`serialization.ts`、`tile-png.ts`、`viewport.ts`、`work-compression.ts`、`work-fixtures.ts`、`work-package.ts`、`work-session.ts`、`work-tiles.ts` |
| `features/placed-assets/` | 15 | `convert-name-range.ts`、`duplicate.ts`、`entrances.ts`、`facility-cells.ts`、`initial-placement.ts`、`object-edges.ts`、`object-name.ts`、`object-render.ts`、`object-snap.ts`、`object-wall-snap.ts`、`objects.ts`、`paste-preview.ts`、`persistence.ts`、`shape-bounds.ts`、`station-label.ts` |
| `features/routing/` | 21 | `feedback.ts`、`format.ts`、`frontier.ts`、`geometry.ts`、`journey-bounds.ts`、`journey.ts`、`line-editor.ts`、`persistence.ts`、`presets.ts`、`rail-draft.ts`、`rail-editor.ts`、`rail-links.ts`、`rail-path.ts`、`rail-persistence.ts`、`rail-revision.ts`、`render.ts`、`route-menu.ts`、`session.ts`、`station-entrances.ts`、`station-walk.ts`、`walking.ts` |
| `features/selection-filter/` | 3 | `checks.ts`、`model.ts`、`panel.ts` |
| `features/track/` | 8 | `editor.ts`、`graph-file.ts`、`graph.ts`、`line-geometry.ts`、`model.ts`、`persistence.ts`、`reconnect.ts`、`render.ts` |
| `features/tunnel/` | 10 | `editor.ts`、`endpoints.ts`、`grid.ts`、`model.ts`、`mountain-draft.ts`、`path-geometry.ts`、`persistence.ts`、`portal.ts`、`render.ts`、`terrain-edit.ts` |
| `features/world/` | 14 | `comment-marker.ts`、`creation.ts`、`editing.ts`、`landmark-render.ts`、`landmarks.ts`、`model.ts`、`palette.ts`、`position.ts`、`region-input.ts`、`region-render.ts`、`region-validation.worker.ts`、`regions.ts`、`thumbnail.ts`、`travel.ts` |
| `features/world/terrain/` | 10 | `generator.ts`、`noise.ts`、`outline.ts`、`plan.ts`、`presets.ts`、`preview.ts`、`relief.ts`、`screen.ts`、`shape.ts`、`terrain.worker.ts` |
| `models/` | 4 | `commands.ts`、`map.ts`、`presets.ts`、`tile-layer.ts` |
| `modes/floorplan/` | 8 | `brush.ts`、`editor.ts`、`fixture-review.ts`、`inspector.ts`、`level-breadcrumb.ts`、`room-editing.ts`、`structure-editing.ts`、`viewport.ts` |
| `modes/region/` | 4 | `editor.ts`、`inspector.ts`、`pointer-editing.ts`、`viewport.ts` |
| `modes/world/` | 5 | `editor.ts`、`region-validation.ts`、`view.ts`、`viewport.ts`、`work-storage.ts` |
| `utils/` | 3 | `element.ts`、`grid.ts`、`list.ts` |

</details>
