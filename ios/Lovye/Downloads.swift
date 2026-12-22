import Foundation

final class Downloads {
    private struct Transfer {
        let file: URL
        let handle: FileHandle
    }

    private var transfers: [String: Transfer] = [:]
    private let manager = FileManager.default

    func begin(named name: String) throws -> String {
        let id = UUID().uuidString
        let folder = manager.temporaryDirectory.appendingPathComponent(id, isDirectory: true)
        try manager.createDirectory(at: folder, withIntermediateDirectories: true)
        let safe = name.replacingOccurrences(of: "/", with: "-")
        let file = folder.appendingPathComponent(safe.isEmpty || safe == ".." ? "dosya" : safe)
        guard manager.createFile(atPath: file.path, contents: nil) else { throw ShellError.transfer }
        transfers[id] = Transfer(file: file, handle: try FileHandle(forWritingTo: file))
        return id
    }

    func add(_ base64: String, to id: String) throws {
        guard let transfer = transfers[id], let data = Data(base64Encoded: base64) else { throw ShellError.transfer }
        try transfer.handle.write(contentsOf: data)
    }

    func finish(_ id: String) throws -> URL {
        guard let transfer = transfers.removeValue(forKey: id) else { throw ShellError.transfer }
        try transfer.handle.close()
        return transfer.file
    }

    func cancel(_ id: String) {
        guard let transfer = transfers.removeValue(forKey: id) else { return }
        try? transfer.handle.close()
        discard(transfer.file)
    }

    func discard(_ file: URL) {
        try? manager.removeItem(at: file.deletingLastPathComponent())
    }
}
