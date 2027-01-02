// The files that are not the server's yet, on this phone: one that waits for somebody to sign in, or that was on
// its way when the app was closed, is still here. A file goes as soon as the server has answered about it. Its
// answers are inside, so it is locked with the phone, and in no backup.

import Foundation

struct KeptPuzzleFile: Codable, Equatable, Identifiable, Sendable {
    let id: UUID
    let file: PuzzleFile
    /// Whose puzzles it goes into. Nil for a file opened while nobody was signed in: whoever signs in next.
    var owner: String?
    let openedAt: Date
}

public actor PuzzleFileShelf {
    private let folder: URL

    public init() {
        self.init(folder: URL.applicationSupportDirectory.appending(path: "puzzle-files", directoryHint: .isDirectory))
    }

    init(folder: URL) { self.folder = folder }

    /// What was left here, as it was opened. Read once, before anything is kept.
    nonisolated func all() -> [KeptPuzzleFile] {
        let files = (try? FileManager.default.contentsOfDirectory(at: folder, includingPropertiesForKeys: nil)) ?? []
        return files
            .compactMap { try? PropertyListDecoder().decode(KeptPuzzleFile.self, from: Data(contentsOf: $0)) }
            .sorted { $0.openedAt < $1.openedAt }
    }

    /// A phone with no room for it costs only the keeping.
    func keep(_ kept: KeptPuzzleFile) {
        let encoder = PropertyListEncoder()
        encoder.outputFormat = .binary
        guard let data = try? encoder.encode(kept) else { return }
        try? makeFolder()
        try? data.write(to: place(of: kept.id), options: Self.writing)
    }

    func drop(_ id: UUID) { try? FileManager.default.removeItem(at: place(of: id)) }

    private func place(of id: UUID) -> URL { folder.appending(path: id.uuidString) }

    private func makeFolder() throws {
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        var values = URLResourceValues()
        values.isExcludedFromBackup = true
        var folder = folder
        try folder.setResourceValues(values)
    }

    private static var writing: Data.WritingOptions {
        #if os(iOS)
            [.atomic, .completeFileProtection]
        #else
            .atomic
        #endif
    }
}
