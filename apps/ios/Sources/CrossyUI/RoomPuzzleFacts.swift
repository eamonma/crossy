// The puzzle facts a live room's facts sheet shows under the room name: the title and the
// byline, read off the REST game view (PROTOCOL.md §12: `puzzleTitle`, `puzzleAuthor`,
// both nullable and additive). The demo room passes its own fixture words; this is the
// real room's twin, so the sheet reads the same in both.
//
// The date is not on the wire, so a live room carries none. Adding it would be a protocol
// field, not a client guess.

import CrossyProtocol

public struct RoomPuzzleFacts: Equatable, Sendable {
    public let title: String?
    public let author: String?
    /// Always nil for a live room: no date rides the game view.
    public let date: String?

    public init(title: String?, author: String?, date: String? = nil) {
        self.title = title
        self.author = author
        self.date = date
    }

    /// The facts the game view carries.
    public init(_ view: GameView) {
        self.init(title: view.puzzleTitle, author: view.puzzleAuthor)
    }

    /// Before the game view lands: no facts, so the sheet shows the room name alone.
    public static let none = RoomPuzzleFacts(title: nil, author: nil)
}
