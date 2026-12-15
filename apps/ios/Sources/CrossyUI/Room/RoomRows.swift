// The room's rows and this phone's (PROTOCOL.md §9a, "Rows and the fingerprint"): the wire only
// ever speaks the shared index, the rows of `vectors/endgame/log-rows.json` before any platform
// folds them, and iOS shows them folded (the finish takes in the words it reports,
// `EndgameRows.told`). `RoomRows` is the map both ways and what the follower's fold is configured
// with: the shared rows' kinds and their fingerprint. Pure.

import CrossyParty

public struct RoomRows: Equatable, Sendable {
    /// The shared rows' fingerprint, `<n>-<hash>`.
    public let fp: String
    /// The shared rows, as kinds.
    public let kinds: [LogRowKind]
    /// The rows shown, as kinds.
    public let shownKinds: [LogRowKind]
    /// Each row shown's place on the solve clock, for saying where the room is.
    public let times: [Double]
    private let index: EndgameRowIndex

    public init(shared: [EndgameRow], shown: [EndgameRow]) {
        fp = EndgameRows.fingerprint(EndgameRows.keys(shared))
        kinds = shared.map(Self.kind)
        shownKinds = shown.map(Self.kind)
        times = shown.map(\.t)
        index = EndgameRowIndex(shared: shared, shown: shown)
    }

    static func kind(_ row: EndgameRow) -> LogRowKind {
        switch row {
        case .word: .word
        case .pick: .pick
        case .end: .end
        }
    }

    /// The shared index of a row shown.
    public func shared(_ shown: Int) -> Int {
        index.sharedOf.indices.contains(shown) ? index.sharedOf[shown] : max(0, kinds.count - 1)
    }

    /// The row shown for a shared index: a word row the finish took in is the finish's row.
    public func shown(_ shared: Int) -> Int {
        index.shownOf.indices.contains(shared) ? index.shownOf[shared] : max(0, shownKinds.count - 1)
    }

    /// Whether a row shown is a pick or the end: a row play reaching is `reached` for.
    public func isStop(_ shown: Int) -> Bool {
        shownKinds.indices.contains(shown) && shownKinds[shown] != .word
    }
}
