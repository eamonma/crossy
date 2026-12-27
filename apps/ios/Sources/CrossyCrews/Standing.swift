// Which of a crew's laid puzzles each title's animal stands on (PROTOCOL.md section 12d, "Puzzles laid out"),
// pinned by vectors/crews/standing.json; the twin of packages/protocol/src/crews/tiles.ts. Pure.

/// The number of the puzzle each kind stands on: one of each, on the last of those shown whose rarest title is
/// that kind. `leads` is each puzzle's, in the order they were laid, and `shown` how many of them are shown.
public func standingOn(leads: [String?], shown: Int? = nil) -> [String: Int] {
    var on: [String: Int] = [:]
    for (index, kind) in leads.prefix(max(0, shown ?? leads.count)).enumerated() {
        if let kind { on[kind] = index + 1 }
    }
    return on
}
