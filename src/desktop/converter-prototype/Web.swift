/**
 * @file 同梱画面に限定したWebKitホストと作品の分割転送。
 * @see [変換画面](../../../docs/specs/L4/converter/converter.application.md)
 */
import WebKit

@MainActor protocol Panels {
    /** 読み込む作品を選ぶ。 */
    func open() -> URL?
    /** 新しい出力名を選ぶ。 */
    func save(suggested: URL) -> URL?
}

@MainActor private final class Assets: NSObject, WKURLSchemeHandler {
    let root: URL
    let names: Set<String>
    /** ビルド済みの静的ファイルだけを列挙する。 */
    init(_ root: URL) throws {
        self.root = root
        names = Set(try FileManager.default.contentsOfDirectory(atPath: root.appendingPathComponent("assets").path))
    }

    /** HTMLと列挙したリソースを同一オリジンから返す。 */
    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        guard let url = task.request.url, url.host == "app",
              url.path == "/index.html" || (url.path == "/assets/" + url.lastPathComponent && names.contains(url.lastPathComponent)),
              let mime = ["html":"text/html", "css":"text/css", "js":"text/javascript", "png":"image/png"][url.pathExtension],
              let data = try? Data(contentsOf: root.appendingPathComponent(String(url.path.dropFirst())))
        else { task.didFailWithError(URLError(.fileDoesNotExist)); return }
        task.didReceive(URLResponse(url: url, mimeType: mime, expectedContentLength: data.count, textEncodingName: nil))
        task.didReceive(data)
        task.didFinish()
    }

    /** 同期応答のため未完了の読み込みはない。 */
    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {}
}

@MainActor final class ConverterHost: NSObject, WKScriptMessageHandlerWithReply, WKNavigationDelegate {
    private struct Output {
        let target: URL
        let size: Int
        let token = UUID().uuidString
        var bytes = Data()
    }
    private let page = URL(string: "smeconverter://app/index.html")!
    private let chunk = 384 * 1024
    private let files: WorkFiles
    private let panels: Panels
    private var busy = false
    private var source: Source?
    private var id = ""
    private var input = Data()
    private var cursor = 0
    private var output: Output?

    /** ファイルの保護処理とOSの選択画面を受け取る。 */
    init(files: WorkFiles, panels: Panels) {
        self.files = files
        self.panels = panels
    }

    /** 同梱の変換画面にだけファイル操作を提供する。 */
    func makeView(resources: URL) throws -> WKWebView {
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        config.setURLSchemeHandler(try Assets(resources.appendingPathComponent("web")), forURLScheme: page.scheme!)
        let bridge = try String(contentsOf: resources.appendingPathComponent("bridge.js"), encoding: .utf8)
        config.userContentController.addUserScript(WKUserScript(source: bridge, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        config.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: "converter")
        let view = WKWebView(frame: NSRect(x: 0, y: 0, width: 820, height: 680), configuration: config)
        view.navigationDelegate = self
        view.load(URLRequest(url: page))
        return view
    }

    /** 外部ページへの遷移と子フレームを拒否する。 */
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction) async -> WKNavigationActionPolicy {
        action.targetFrame?.isMainFrame == true && action.request.url == page ? .allow : .cancel
    }

    /** 同じ入力から選んだ保存先にだけ順に転送する。ファイルI/Oは画面の外で行う。 */
    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) async -> (Any?, String?) {
        do { return (try await transfer(message), nil) }
        catch { return (nil, error.localizedDescription) }
    }

    /** 入力の識別子と出力の転送位置を照合する。 */
    private func transfer(_ message: WKScriptMessage) async throws -> Any? {
        let invalid = ConversionError("作品の転送要求が不正です。")
        guard message.frameInfo.isMainFrame, message.webView?.url == page,
              let args = message.body as? [String: Any], !busy else { throw invalid }
        busy = true
        defer { busy = false }
        let files = self.files
        switch args["action"] as? String {
        case "open":
            guard output == nil else { throw invalid }
            guard let url = panels.open() else { return NSNull() }
            /** 選択した入力を一度だけ取得する。 */
            let result = try await Task.detached { try files.read(url) }.value
            (source, input) = result
            cursor = 0
            id = UUID().uuidString
            return ["id": id, "name": url.lastPathComponent, "chunk": chunk, "size": input.count]
        case "read":
            guard args["id"] as? String == id, args["offset"] as? Int == cursor, cursor < input.count else { throw invalid }
            let end = min(cursor + chunk, input.count)
            let encoded = input[cursor..<end].base64EncodedString()
            cursor = end
            if cursor == input.count { input = Data() }
            return encoded
        case "save":
            guard output == nil, let source, input.isEmpty, args["id"] as? String == id,
                  let size = args["size"] as? Int, (1...WorkFiles.limit).contains(size),
                  let scale = args["scale"] as? Int, [1, 2, 4, 8, 16].contains(scale),
                  let version = args["version"] as? String, ["12.0","13.0","13.1","14.0","14.1","15.0","15.1"].contains(version),
                  let repaired = args["repaired"] as? Bool else { throw invalid }
            let stem = source.url.deletingPathExtension().lastPathComponent
            let name = "\(stem)-v\(version)-\(scale)km" + (repaired ? "-修復" : "") + ".smepkg"
            let suggested = source.url.deletingLastPathComponent().appendingPathComponent(name)
            guard let target = panels.save(suggested: suggested) else { return NSNull() }
            output = Output(target: target, size: size)
            return output?.token
        case "write":
            guard let token = args["token"] as? String, token == output?.token,
                  let offset = args["offset"] as? Int, offset == output?.bytes.count, let size = output?.size,
                  let text = args["data"] as? String, text.utf8.count <= chunk * 4 / 3,
                  let data = Data(base64Encoded: text), data.count == min(chunk, size - offset), !data.isEmpty else { throw invalid }
            output?.bytes.append(data)
            return true
        case "finish":
            guard let pending = output, args["token"] as? String == pending.token, let source,
                  pending.bytes.count == pending.size else { throw invalid }
            output = nil
            /** 完成した出力だけを新規保存する。 */
            try await Task.detached { try files.save(pending.bytes, to: pending.target, source: source) }.value
            return pending.target.path
        case "release":
            if args["token"] as? String == output?.token { output = nil }
            return true
        default:
            throw invalid
        }
    }
}
