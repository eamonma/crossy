// How a list of clues keeps up with the clue you are on. Pure: the clues, and those in sight.

enum ClueFollow {
    /// How many clues past yours are kept in sight (design/solve/FRAME.md W5).
    static let after = 2

    /// The clue to bring to the middle of the list, or nil where nothing has to move.
    static func target(_ id: String, in ids: [String], seen: Set<String>) -> String? {
        guard let at = ids.firstIndex(of: id) else { return nil }
        let wanted = ids[at...min(ids.count - 1, at + after)]
        return wanted.allSatisfy(seen.contains) ? nil : id
    }

    /// The clues out of sight over the list, or under it, that somebody is on: the nearest first.
    static func beyond(_ ids: [String], seen: Set<String>, over: Bool, isOn: (String) -> Bool) -> [String] {
        guard let first = ids.firstIndex(where: seen.contains), let last = ids.lastIndex(where: seen.contains) else {
            return []
        }
        return (over ? ids[..<first].reversed() : Array(ids[(last + 1)...])).filter(isOn)
    }
}
