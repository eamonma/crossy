// What waits for the reader in this room (design/solve/ASKING.md A11 to A15): who asked about which clue,
// kept by the read after every `welcome` and by the notices between. The marks are worked out from the
// app's own live board each time, so one goes the instant its clue is filled in and is back if a square is
// cleared. One about a clue that was filled in already stays until the reader has been on it (A13). Pure: the reads and the clock are the model's.

import CrossyProtocol

struct AskBook: Equatable, Sendable {
    struct Ask: Equatable, Sendable {
        let clue: ClueName
        let by: Asker
        /// As the wire has it.
        let time: String
        let wasFilled: Bool

        var askedAt: Int64 { WireTime.milliseconds(time) ?? 0 }
    }

    /// Newest first, and one for each person and clue.
    private(set) var asks: [Ask] = []

    /// The read's answer takes the place of everything (A15). `since` are the notices that landed while the
    /// read was out, which it may not have.
    mutating func replace(with list: [ClueAsk], since: [Ask] = []) {
        asks = []
        for ask in list.reversed() { add(Ask(ask)) }
        since.forEach { add($0) }
    }

    /// Asking the same again moves to the front and adds nothing (A12).
    mutating func add(_ ask: Ask) {
        if let had = asks.firstIndex(where: { $0.clue == ask.clue && $0.by.userId == ask.by.userId }) {
            guard ask.askedAt >= asks[had].askedAt else { return }
            asks.remove(at: had)
        }
        let at = asks.firstIndex { $0.askedAt <= ask.askedAt } ?? asks.count
        asks.insert(ask, at: at)
    }

    /// The reader has been on a clue and left it. What was asked about it while it was filled in goes, and the
    /// time of the latest is what the server is told. Nil when there was none.
    mutating func visited(_ clue: ClueName) -> String? {
        let over = asks.filter { $0.clue == clue && $0.wasFilled }
        asks.removeAll { $0.clue == clue && $0.wasFilled }
        return over.first?.time
    }

    /// The reader is done with a clue: everything asked about it, by everybody, up to the latest (A26).
    mutating func dismiss(_ clue: ClueName) -> [Ask] {
        let over = asks.filter { $0.clue == clue }
        asks.removeAll { $0.clue == clue }
        return over
    }

    /// Whether somebody asked about a clue as it stood filled in.
    func waitsFilled(_ clue: ClueName) -> Bool { asks.contains { $0.clue == clue && $0.wasFilled } }

    /// The marks, by the clue's own id. An ask about a clue the puzzle does not have marks nothing.
    func marks(clues: ClueBook, filled: Set<Int>, roster: [RosterMember]) -> [String: AskMark] {
        var people: [String: [RosterMember]] = [:]
        for ask in asks {
            guard let entry = clues.entry(ask.clue) else { continue }
            guard ask.wasFilled || !ClueBrowserList.isFilled(entry, filled: filled) else { continue }
            people[entry.id, default: []].append(RosterMember(asker: ask.by, roster: roster))
        }
        return people.mapValues(AskMark.init(people:))
    }
}

extension AskBook.Ask {
    init(_ ask: ClueAsk) {
        self.init(clue: ask.clue, by: ask.by, time: ask.askedAt, wasFilled: ask.wasFilled)
    }

    /// Whoever asked, as the room knows them. A name nobody knows is `common.someone`.
    init(_ notice: AskedNotice, roster: [RosterMember]) {
        let known = roster.first { $0.userId == notice.by }
        let by = Asker(userId: notice.by, name: known?.displayName, avatarUrl: known?.avatarUrl, slot: nil)
        self.init(clue: notice.clue, by: by, time: notice.askedAt, wasFilled: notice.wasFilled)
    }
}

/// One clue's mark: everybody who asked about it, the latest first.
struct AskMark: Equatable, Sendable {
    static let faces = 3

    let people: [RosterMember]

    /// Three at most, and then a number (A12).
    var shown: [RosterMember] { Array(people.prefix(Self.faces)) }
    var more: Int { people.count - shown.count }
    var names: String { AskWords.names(people) }
}
