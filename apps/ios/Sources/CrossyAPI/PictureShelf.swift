// The pictures of puzzles, kept on this device by hash (PROTOCOL.md section 12, "A picture on the board"), so
// that a room opened again asks for none. A picture's name is its contents, so one that is here is never out of
// date, and one whose bytes do not match its name is no picture. They were read as a member of a room: signing
// out lets go of them.

import CrossyProtocol
import CryptoKit
import Foundation

public actor PictureShelf {
    private let folder: URL
    private let limit: Int
    /// Changes when everything is let go of, so that one on its way then is not kept.
    private var turn = 0

    /// `limit` is in bytes: a dozen of the largest pictures the server keeps, and hundreds of the usual ones.
    public init(folder: URL, limit: Int = 48 << 20) {
        self.folder = folder
        self.limit = limit
    }

    /// The app's own, among what the system may clear when the device is full.
    public init() {
        self.init(folder: URL.cachesDirectory.appendingPathComponent("puzzle-pictures", isDirectory: true))
    }

    /// The picture with this hash, from here or from `ask`. Nil for one that does not come or is not what its
    /// name says.
    public func picture(_ hash: String, else ask: @Sendable () async throws -> Data) async -> Data? {
        guard ArtLayer.isHash(hash) else { return nil }
        let file = folder.appendingPathComponent(hash)
        if let data = try? Data(contentsOf: file) {
            if Self.name(of: data) == hash {
                try? FileManager.default.setAttributes([.modificationDate: Date()], ofItemAtPath: file.path)
                return data
            }
            try? FileManager.default.removeItem(at: file)
        }
        let asked = turn
        guard let data = try? await ask(), Self.name(of: data) == hash else { return nil }
        if asked == turn { keep(data, in: file) }
        return data
    }

    public func forget() {
        turn += 1
        try? FileManager.default.removeItem(at: folder)
    }

    private static func name(of data: Data) -> String {
        SHA256.hash(data: data).map { String(format: "%02x", $0) }.joined()
    }

    /// A device with no room for it costs only the keeping.
    private func keep(_ data: Data, in file: URL) {
        guard data.count <= limit else { return }
        makeRoom(for: data.count)
        try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        try? data.write(to: file, options: .atomic)
    }

    /// The ones not looked at for longest go first.
    private func makeRoom(for size: Int) {
        let keys: Set<URLResourceKey> = [.fileSizeKey, .contentModificationDateKey]
        let files = (try? FileManager.default.contentsOfDirectory(
            at: folder, includingPropertiesForKeys: Array(keys))) ?? []
        let held = files.map { file in
            let values = try? file.resourceValues(forKeys: keys)
            return (
                file: file, size: values?.fileSize ?? 0,
                used: values?.contentModificationDate ?? .distantPast)
        }
        var total = held.reduce(size) { $0 + $1.size }
        for one in held.sorted(by: { $0.used < $1.used }) where total > limit {
            try? FileManager.default.removeItem(at: one.file)
            total -= one.size
        }
    }
}
