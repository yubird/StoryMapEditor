/**
 * @file Swift版変換アプリの起動、標準パネルとメニュー。
 * @see [変換の操作](../../../docs/specs/L5/converter/converter.conversion.md)
 */
import AppKit
import UniformTypeIdentifiers
import WebKit

@MainActor private struct FilePanels: Panels {
    /** 拡張子を限定し、入力を一件選ぶ。 */
    func open() -> URL? {
        let panel = NSOpenPanel()
        panel.allowedContentTypes = [UTType(filenameExtension: "smepkg")!]
        panel.resolvesAliases = false
        return panel.runModal() == .OK ? panel.url : nil
    }

    /** 新規保存先を選ぶ。最終的な同名拒否はファイル確定時にも行う。 */
    func save(suggested: URL) -> URL? {
        let panel = NSSavePanel()
        panel.title = "別名で保存"
        panel.isExtensionHidden = false
        panel.allowedContentTypes = [UTType(filenameExtension: "smepkg")!]
        panel.directoryURL = suggested.deletingLastPathComponent()
        panel.nameFieldStringValue = suggested.lastPathComponent
        return panel.runModal() == .OK ? panel.url : nil
    }
}

@main @MainActor final class ConverterApp: NSObject, NSApplicationDelegate {
    private let resources = Bundle.main.resourceURL!
    private let window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 820, height: 680),
                                  styleMask: [.titled, .closable, .miniaturizable, .resizable], backing: .buffered, defer: false)
    private var licenses: NSWindow?

    /** AppKitのイベント処理が終わるまでデリゲートを維持する。 */
    static func main() {
        let app = NSApplication.shared
        app.setActivationPolicy(.regular)
        let delegate = ConverterApp()
        app.delegate = delegate
        /** イベントループが終了するまでウィンドウを保持する。 */
        withExtendedLifetime(delegate) { app.run() }
    }

    /** 一時ファイルの回収後、変換画面を組み立てる。 */
    func applicationDidFinishLaunching(_ notification: Notification) {
        do {
            let files = WorkFiles(journal: URL.applicationSupportDirectory.appendingPathComponent("StoryMapConverterPrototype/Pending"))
            files.recover()
            let host = ConverterHost(files: files, panels: FilePanels())
            window.contentView = try host.makeView(resources: resources)
            window.contentMinSize = NSSize(width: 650, height: 600)
            window.title = "StoryMapConverter 試作"
            window.isReleasedWhenClosed = false
            let bar = NSMenu()
            let menu = NSMenu()
            let item = NSMenuItem()
            bar.addItem(item)
            item.submenu = menu
            menu.addItem(withTitle: "StoryMapConverter 試作について", action: #selector(showAbout), keyEquivalent: "").target = self
            menu.addItem(withTitle: "ライセンス", action: #selector(showLicenses), keyEquivalent: "").target = self
            menu.addItem(.separator())
            menu.addItem(withTitle: "閉じる", action: #selector(NSWindow.performClose(_:)), keyEquivalent: "w")
            menu.addItem(withTitle: "終了", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
            let editItem = NSMenuItem()
            bar.addItem(editItem)
            let edit = NSMenu(title: "編集")
            editItem.submenu = edit
            edit.addItem(withTitle: "カット", action: #selector(NSText.cut(_:)), keyEquivalent: "x")
            edit.addItem(withTitle: "コピー", action: #selector(NSText.copy(_:)), keyEquivalent: "c")
            edit.addItem(withTitle: "ペースト", action: #selector(NSText.paste(_:)), keyEquivalent: "v")
            edit.addItem(withTitle: "すべてを選択", action: #selector(NSText.selectAll(_:)), keyEquivalent: "a")
            NSApp.mainMenu = bar
            window.center()
            window.makeKeyAndOrderFront(nil)
            NSApp.activate()
        } catch {
            NSAlert(error: error).runModal()
            NSApp.terminate(nil)
        }
    }

    /** アプリ版と変換先の保存形式を分けて表示する。 */
    @objc private func showAbout() {
        let info = Bundle.main.infoDictionary
        let version = info?["CFBundleShortVersionString"] as? String ?? ""
        let format = info?["ConversionFormat"] as? String ?? ""
        let about = NSAlert()
        about.messageText = window.title
        about.informativeText = "v\(version)\n変換先フォーマット v\(format)"
        about.runModal()
    }

    /** 作品の受け渡しを持たない別画面で同梱のライセンスを表示する。 */
    @objc private func showLicenses() {
        if licenses == nil {
            let help = resources.appendingPathComponent("help")
            let view = WKWebView(frame: NSRect(x: 0, y: 0, width: 780, height: 620))
            view.loadFileURL(help.appendingPathComponent("licenses.html"), allowingReadAccessTo: help)
            let panel = NSWindow(contentRect: view.frame, styleMask: [.titled, .closable, .resizable], backing: .buffered, defer: false)
            panel.contentView = view
            panel.title = "ライセンス"
            panel.isReleasedWhenClosed = false
            panel.center()
            licenses = panel
        }
        licenses?.makeKeyAndOrderFront(nil)
    }

    /** 最後のウィンドウを閉じたら終了する。 */
    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }
}
