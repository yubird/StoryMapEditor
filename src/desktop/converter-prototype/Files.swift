/**
 * @file 変換元と一時名の識別、上書きしない別名保存、異常終了後の回収。
 * @see [入力と別名保存](../../../docs/specs/L1/converter/converter.package-file.md)
 */
import CryptoKit
import Darwin
import Foundation

struct ConversionError: LocalizedError {
    let errorDescription: String?
    /** 画面へ返す失敗理由を保持する。 */
    init(_ message: String) { errorDescription = message }
}

struct Source: Equatable, Sendable {
    let url: URL
    let identity: String
    let modified: Int64
    let nanos: Int
    let hash: Data
}

struct WorkFiles: Sendable {
    static let limit = 100 * 1024 * 1024
    let journal: URL
    private struct Pending: Codable {
        let directory: String
        let pid: Int32
        let identity: String
    }

    /** デバイスとinodeの再利用も考慮して作成日時を含める。 */
    private func identity(_ info: stat) -> String {
        "\(info.st_dev):\(info.st_ino):\(info.st_birthtimespec.tv_sec):\(info.st_birthtimespec.tv_nsec)"
    }

    /** 開いているファイル記述子に対応する通常ファイルを確認する。 */
    private func attributes(_ fd: Int32) throws -> stat {
        var info = stat()
        guard fstat(fd, &info) == 0, info.st_mode & S_IFMT == S_IFREG else {
            throw ConversionError("通常の作品ファイルを選択してください。")
        }
        return info
    }

    /** 同じ記述子から上限付きで読み、内容と入力元の識別情報を対応付ける。 */
    func read(_ url: URL) throws -> (Source, Data) {
        guard url.isFileURL, url.pathExtension.lowercased() == "smepkg" else {
            throw ConversionError("作品ファイルを選択してください。")
        }
        let fd = open(url.path, O_RDONLY | O_NONBLOCK | O_NOFOLLOW)
        guard fd >= 0 else { throw ConversionError("入力ファイルを開けません。") }
        let handle = FileHandle(fileDescriptor: fd, closeOnDealloc: true)
        defer { try? handle.close() }
        let info = try attributes(fd)
        guard info.st_size > 0, info.st_size <= Self.limit else {
            throw ConversionError("100MiB以下の作品ファイルが必要です。")
        }
        let bytes = try handle.read(upToCount: Int(info.st_size) + 1) ?? Data()
        let after = try attributes(fd)
        guard bytes.count == info.st_size, after.st_size == info.st_size,
              after.st_mtimespec.tv_sec == info.st_mtimespec.tv_sec,
              after.st_mtimespec.tv_nsec == info.st_mtimespec.tv_nsec else {
            throw ConversionError("入力ファイルが変更されました。")
        }
        let source = Source(url: url, identity: identity(info), modified: Int64(info.st_mtimespec.tv_sec),
                            nanos: info.st_mtimespec.tv_nsec, hash: Data(SHA256.hash(data: bytes)))
        return (source, bytes)
    }

    /** リンクをたどらず一時ファイルの所有者を照合する。 */
    private func owns(_ path: String, _ expected: String) -> Bool {
        var info = stat()
        return lstat(path, &info) == 0 && info.st_mode & S_IFMT == S_IFREG && identity(info) == expected
    }

    /** 作成した一時名だけを回収し、消せなければ次回に残す。 */
    private func clean(_ temp: URL, _ expected: String, _ record: URL?) {
        if owns(temp.path, expected) {
            guard unlink(temp.path) == 0 else { return }
        } else {
            var info = stat()
            guard lstat(temp.path, &info) != 0, errno == ENOENT,
                  stat(temp.deletingLastPathComponent().path, &info) == 0 else { return }
        }
        if let record { try? FileManager.default.removeItem(at: record) }
    }

    /** 終了済みのプロセスが残した記録から、専用の一時名を復元する。 */
    func recover() {
        let records = try? FileManager.default.contentsOfDirectory(at: journal, includingPropertiesForKeys: nil)
        for record in records ?? [] {
            let id = record.deletingPathExtension().lastPathComponent
            guard record.pathExtension == "json", UUID(uuidString: id) != nil,
                  let data = try? Data(contentsOf: record),
                  let pending = try? JSONDecoder().decode(Pending.self, from: data),
                  pending.pid > 0, kill(pending.pid, 0) != 0, errno == ESRCH,
                  pending.directory.hasPrefix("/") else { continue }
            let temp = URL(fileURLWithPath: pending.directory).appendingPathComponent(".storymap-\(id).tmp")
            clean(temp, pending.identity, record)
        }
    }

    /** 保存元を再照合し、同名が存在しない場合だけ完成済みの出力を公開する。 */
    func save(_ bytes: Data, to target: URL, source: Source) throws {
        guard target.isFileURL, target.pathExtension.lowercased() == "smepkg",
              !bytes.isEmpty, bytes.count <= Self.limit else {
            throw ConversionError("出力ファイルの拡張子または容量が不正です。")
        }
        try FileManager.default.createDirectory(at: journal, withIntermediateDirectories: true,
                                                attributes: [.posixPermissions: 0o700])
        let id = UUID().uuidString
        let record = journal.appendingPathComponent(id + ".json")
        let directory = target.deletingLastPathComponent()
        let temp = directory.appendingPathComponent(".storymap-\(id).tmp")
        let fd = open(temp.path, O_WRONLY | O_CREAT | O_EXCL | O_NOFOLLOW, 0o600)
        guard fd >= 0 else { throw ConversionError("保存先に一時ファイルを作成できません。") }
        let handle = FileHandle(fileDescriptor: fd, closeOnDealloc: true)
        let key = identity(try attributes(fd))
        var recorded = false
        defer { clean(temp, key, recorded ? record : nil) }
        let pending = Pending(directory: directory.path, pid: getpid(), identity: key)
        try JSONEncoder().encode(pending).write(to: record, options: .withoutOverwriting)
        recorded = true
        try handle.write(contentsOf: bytes)
        try handle.synchronize()
        try handle.close()
        guard try read(source.url).0 == source else { throw ConversionError("入力ファイルが変更されました。") }
        guard owns(temp.path, key) else { throw ConversionError("一時ファイルが変更されました。") }
        guard link(temp.path, target.path) == 0 else {
            if errno == EEXIST { throw ConversionError("同名のファイルが既にあります。") }
            throw ConversionError("新規ファイルを確定できません。保存先の権限とハードリンク対応を確認してください。")
        }
    }
}
