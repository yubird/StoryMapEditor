# Third-party notices

StoryMapEditorの「ガイド → ライセンス」とStoryMapConverterの「StoryMapConverter → ライセンス」から、両アプリ共通の利用条件と第三者ライセンスの全文をオフラインで参照できる。

- PNG出力のコンパスには、Ebraminioの北矢印（パブリックドメイン）の形状を使用。矢印の形を調整し、透過の円環と目盛り、赤いNを組み合わせた。[North Pointer.svg](https://commons.wikimedia.org/wiki/File:North_Pointer.svg)
- 画面とヘルプではWeb Awesome、Font Awesome Free（SVGはCC BY 4.0）、Lit・Lit Context、Shoelace Localize、Floating UI（core・dom・utils）、composed-offset-position、Nano ID、Tailwind CSSを使用する。依存パッケージに含まれる原文はビルド時に採用版からコピーする。Font Awesomeの埋め込み帰属表示を保持し、[CC BY 4.0原文](https://creativecommons.org/licenses/by/4.0/legalcode.txt)を同梱する。
- 圧縮処理にはHPCC Systems WebAssembly Zstd、Zstandard、fzstdを使用する。fzstdの通知は[使用版0.1.1](https://registry.npmjs.org/fzstd/-/fzstd-0.1.1.tgz)から取得。採用版の `@hpcc-js/wasm-zstd` に含まれる `THIRD-PARTY-NOTICES.txt` を両アプリに収録する。HPCCの[SDK指定](https://github.com/hpcc-systems/hpcc-js-wasm/blob/wasm-zstd-v1.19.1/scripts/cpp-install-emsdk.sh)に合わせ、[Emscripten 7.0.1](https://github.com/emscripten-core/emscripten/blob/7.0.1/LICENSE)と[同版のmusl通知](https://github.com/emscripten-core/emscripten/blob/7.0.1/system/lib/libc/musl/COPYRIGHT)を収録する。
- macOS用フレームワークは[Electron 45.8.2のDEPS](https://github.com/electron/electron/blob/v45.8.2/DEPS)の指定に従い、[Mantle（Protonの通知を含む）](https://github.com/Mantle/Mantle/blob/2a8e2123a3931038179ee06105c9e6ec336b12ea/LICENSE.md)と[ReactiveObjC](https://github.com/ReactiveCocoa/ReactiveObjC/blob/74ab5baccc6f7202c8ac69a8d1e152c29dc1ea76/LICENSE.md)の原文を収録する。
- Tabler Icons: 以下の通知および `src/assets/tabler/LICENSE`。ビルド時に本文をコピーする。
- Electron: パッケージ時に使用するElectron配布物の `LICENSE` と `LICENSES.chromium.html` をアプリ内にも収録する。Electronと同梱依存物の通知はこの配布物を正本とする。
- Vite: ビルド時に `node_modules/vite/LICENSE.md` を収録する。生成コードに含まれる読み込み補助処理と、同ファイルの第三者通知を含む。

生成した第三者ライセンスは `dist/help/third-party/` 相当の場所に配置し、パッケージでは `.app` 内の `app.asar` に含める。

## Tabler Icons

Source: https://github.com/tabler/tabler-icons

Commit: a4ce1404bc6d24d3c365afe7b258d6bf6f48d62d

MIT License

Copyright (c) 2020-2026 Paweł Kuna

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
