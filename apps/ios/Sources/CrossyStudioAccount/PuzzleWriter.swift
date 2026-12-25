// Writes one open puzzle down, the newest copy of it each time. A letter can be typed while the one before
// it is still being written, and the app can be told to leave at that moment: both go through here, one
// after the other, so an older copy never lands on a newer one.
import CrossyStudio
import Foundation

final class PuzzleWriter: @unchecked Sendable {
    struct Copy {
        /// Which change it is: they only go up.
        let turn: Int
        let document: StudioDocument
        let withSteps: Bool
        /// The undo steps for this very document, or nil to leave the ones that are kept.
        let steps: String?
    }
    struct Written {
        let turn: Int
        let withSteps: Bool
        let result: SaveResult
    }

    private let id: String
    private let lock = NSLock()
    private var known: Int
    private var waiting: Copy?

    init(_ id: String, revision: Int) {
        self.id = id
        known = revision
    }

    /// The phone's revision of what was written last.
    var revision: Int { lock.withLock { known } }

    func offer(_ copy: Copy) { lock.withLock { waiting = copy } }

    /// Go on from another saved copy.
    func adopt(_ revision: Int) {
        lock.withLock {
            known = revision
            waiting = nil
        }
    }

    /// Nil when what was offered has been written already.
    func write(_ database: PuzzleDatabase) -> Written? {
        lock.withLock {
            guard let copy = waiting else { return nil }
            waiting = nil
            let result = database.save(id, copy.document, from: known, history: copy.steps)
            if case .saved(let revision, _) = result { known = revision }
            return Written(turn: copy.turn, withSteps: copy.withSteps, result: result)
        }
    }
}
