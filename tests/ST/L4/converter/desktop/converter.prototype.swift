/**
 * @file OSの選択結果だけを固定し、変換画面から実ファイルを往復する。
 * @see [変換の操作](../../../../../docs/specs/L5/converter/converter.conversion.md)
 */
import AppKit
import WebKit

@MainActor private final class Choices: Panels {
    var input: URL?
    var output: URL?
    var suggestion: URL?
    /** テストの入力先を返す。 */
    func open() -> URL? { input }
    /** 保存名の候補を記録し、取消または保存先を返す。 */
    func save(suggested: URL) -> URL? {
        suggestion = suggested
        return output
    }
}

@main @MainActor struct ConverterTest {
    /** 条件が成立するまで画面とWorkerの応答を待つ。 */
    static func wait(_ view: WKWebView, _ expression: String) async throws {
        // 検査・変換・再検証・保存は別々の処理なので、各段階での停止を検知する。
        let clock = ContinuousClock()
        let start = clock.now
        let deadline = start.advanced(by: .seconds(240))
        var lastChange = start
        var previous = ""
        while clock.now < deadline, lastChange.duration(to: clock.now) < .seconds(90) {
            try await Task.sleep(for: .milliseconds(100))
            if view.isLoading { continue }
            let query = """
                (\(expression)) ? 'done' : document.querySelector('dialog[open]')
                    ? document.querySelector('#progress').textContent
                    : document.querySelector('#status[data-tone=error]') ? 'failed' : 'waiting'
                """
            let stage = try await view.evaluateJavaScript(query, in: nil, contentWorld: .page) as? String ?? ""
            if stage == "done" { return }
            if stage == "failed" { break }
            if stage != previous {
                previous = stage
                lastChange = clock.now
                print(start.duration(to: lastChange), stage)
                fflush(stdout)
            }
        }
        let detail = try await view.evaluateJavaScript("[document.visibilityState, window.painted, document.body.innerText]", in: nil, contentWorld: .page)
        throw ConversionError("待機失敗 \(expression) \(detail ?? "")")
    }

    /** 画面で操作後、進捗ダイアログが閉じて期待する表示になることを確認する。 */
    static func click(_ view: WKWebView, _ id: String, _ message: String) async throws {
        _ = try await view.evaluateJavaScript("document.querySelector('#\(id) > *').click()", in: nil, contentWorld: .page)
        try await wait(view, "!document.querySelector('dialog[open]') && document.querySelector('#status').textContent.startsWith('\(message)')")
    }

    /** 上書きと入力変更を区別して確認する。 */
    static func reject(_ files: WorkFiles, _ source: Source, _ path: URL, _ reason: String) throws {
        do { try files.save(Data([1]), to: path, source: source) }
        catch let error as ConversionError where error.localizedDescription.contains(reason) { return }
        throw ConversionError("拒否されませんでした \(path)")
    }

    /** 作業用の一時名を識別する。 */
    static func isTemporary(_ name: String) -> Bool { name.hasSuffix(".tmp") }

    /** 試験用の作品とリンクを作成し、保存失敗後の内容と残留ファイルを確認する。 */
    static func protection(_ files: WorkFiles, _ root: URL) throws {
        let input = root.appendingPathComponent("入力.smepkg")
        let alias = root.appendingPathComponent("リンク.smepkg")
        let target = root.appendingPathComponent("別名.smepkg")
        let manager = FileManager.default
        try Data([2]).write(to: input, options: .withoutOverwriting)
        let source = try files.read(input).0
        try manager.createSymbolicLink(at: alias, withDestinationURL: input)
        try reject(files, source, input, "同名")
        try reject(files, source, alias, "同名")
        guard try files.read(input).0 == source, try manager.destinationOfSymbolicLink(atPath: alias.path) == input.path else {
            throw ConversionError("既存ファイルまたはリンクが変更されました。")
        }
        try Data([3]).write(to: input)
        try reject(files, source, target, "入力ファイルが変更")
        guard !manager.fileExists(atPath: target.path), try manager.contentsOfDirectory(atPath: files.journal.path).isEmpty,
              try !manager.contentsOfDirectory(atPath: root.path).contains(where: isTemporary) else {
            throw ConversionError("保存失敗時にファイルが残っています。")
        }
        print("PASS protection")
    }

    /** 公式サンプルを検査・変換し、保存した作品を再度開いて構造を確認する。 */
    static func run() async throws {
        let app = NSApplication.shared
        app.setActivationPolicy(.accessory)
        let args = CommandLine.arguments
        guard args.count >= 4 else { throw ConversionError("Resources、試験フォルダ、入力作品が必要です。") }
        let resources = URL(fileURLWithPath: args[1])
        let root = URL(fileURLWithPath: args[2]).appendingPathComponent(UUID().uuidString)
        try FileManager.default.createDirectory(at: root, withIntermediateDirectories: true)
        let files = WorkFiles(journal: root.appendingPathComponent("journal"))
        try protection(files, root)
        let choices = Choices()
        let host = ConverterHost(files: files, panels: choices)
        let view = try host.makeView(resources: resources)
        // 画面に接続して描画要求を処理し、キーボードとマウスは取得しない。
        let panel = NSPanel(contentRect: view.frame, styleMask: [.nonactivatingPanel, .borderless], backing: .buffered, defer: false)
        // 別のアプリや操作スペースに移ったときも、進捗画面の描画待ちを継続する。
        panel.hidesOnDeactivate = false
        panel.level = .floating
        panel.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary]
        view.configuration.preferences.inactiveSchedulingPolicy = .none
        let activity = ProcessInfo.processInfo.beginActivity(options: [.userInitiated, .idleDisplaySleepDisabled],
                                                           reason: "ConverterのWebKit描画と保存の往復試験")
        defer { ProcessInfo.processInfo.endActivity(activity) }
        panel.ignoresMouseEvents = true
        panel.alphaValue = 0.03
        panel.center()
        panel.contentView = view
        panel.orderFrontRegardless()
        defer { panel.orderOut(nil) }
        try await wait(view, "!!document.querySelector('#open > *') && !!window.converter && typeof process==='undefined' && typeof require==='undefined'")
        _ = try await view.evaluateJavaScript("""
            /** 初回の描画機会を記録する。@returns なし */
            function painted() { window.painted = true }
            requestAnimationFrame(painted)
            """, in: nil, contentWorld: .page)
        try await wait(view, "window.painted === true")
        choices.input = root.appendingPathComponent("入力.smepkg")
        try await click(view, "open", "読み込みに失敗しました。")
        print("PASS invalid input")
        for path in args.dropFirst(3) {
            let input = URL(fileURLWithPath: path)
            let original = try files.read(input).0
            let result = root.appendingPathComponent("変換-" + input.lastPathComponent)
            choices.input = input
            try await click(view, "open", "構造は未検証です。")
            try await wait(view, "document.querySelector('td').textContent !== 'v15.1'")
            if path == args[3] {
                choices.output = nil
                try await click(view, "run", "保存を取り消しました。")
                guard choices.suggestion?.lastPathComponent.contains("-v15.1-") == true else {
                    throw ConversionError("出力候補が不正です。")
                }
                print("PASS cancel")
            }
            choices.output = result
            try await click(view, "run", "保存しました")
            choices.input = result
            try await click(view, "open", "構造は未検証です。")
            try await wait(view, "document.querySelector('td').textContent === 'v15.1'")
            try await click(view, "run", "構造エラーはありません。")
            guard try files.read(input).0 == original else { throw ConversionError("入力に変更があります。") }
            let sizes = [try files.read(input).1.count, try files.read(result).1.count]
            print("PASS", result.path, "bytes", sizes)
        }
    }

    /** 失敗理由を標準出力に残し異常終了する。 */
    static func main() {
        let application = NSApplication.shared
        /** AppKitのイベントループ上で検証する。 */
        Task { @MainActor in
            do { try await run(); exit(0) }
            catch { print("FAIL", error); exit(1) }
        }
        application.run()
    }
}
