// What was typed and could not be saved, as its page closed or the app was left. It is taken up when the
// puzzle next opens, or kept as a puzzle of its own if the puzzle was saved since. The puzzles file has just
// said no, so this is beside it: in memory, which has room when the phone has none, and in a small file for
// when the app ends. The twin of apps/web/src/studio/storage/unsaved.ts.
import CrossyStudio
import Foundation

struct Unsaved: Equatable, Sendable, Unlogged {
    /// The phone's revision it was typed after.
    let after: Int
    /// As it was written. `StudioDocument.open` reads it.
    let document: JSONValue
}

/// From any thread.
final class UnsavedPuzzles: @unchecked Sendable {
    private let folder: URL
    private let lock = NSLock()
    private var kept: [String: Unsaved] = [:]

    init(folder: URL) { self.folder = folder }

    private func file(_ id: String) -> URL? {
        id.addingPercentEncoding(withAllowedCharacters: .alphanumerics)
            .map { folder.appendingPathComponent($0 + ".json") }
    }

    func keep(_ id: String, _ unsaved: Unsaved) {
        lock.withLock {
            kept[id] = unsaved
            guard let file = file(id) else { return }
            let text = #"{"after":\#(unsaved.after),"document":\#(unsaved.document.text)}"#
            // Refused or full: it is in memory, and nothing more can be done on the way out.
            try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
            try? Data(text.utf8).write(to: file, options: .atomic)
        }
    }

    func read(_ id: String) -> Unsaved? {
        lock.withLock {
            if let here = kept[id] { return here }
            guard let file = file(id), let data = try? Data(contentsOf: file),
                case .object(let fields)? = JSONValue(parsing: data),
                case .number(let after)? = fields["after"], let revision = after.whole,
                let document = fields["document"]
            else { return nil }
            return Unsaved(after: revision, document: document)
        }
    }

    func forget(_ id: String) {
        lock.withLock {
            kept[id] = nil
            if let file = file(id) { try? FileManager.default.removeItem(at: file) }
        }
    }
}
