# Third-party notices

アプリ内の「ヘルプ → ライセンス」から、本体の利用条件と第三者ライセンスの全文をオフラインで参照できる。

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
