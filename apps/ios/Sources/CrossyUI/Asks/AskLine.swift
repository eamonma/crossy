// The one quiet line somebody asked reads while the room is open (design/solve/ASKING.md A14): who asked and
// about what, for five seconds, with the way to the clue and the way back. It moves no cursor by itself. A
// call to the room is gone sooner, so an ask waits its turn behind one. Time arrives as data, as it does for
// FlareBook.

import Foundation

struct AskLine: Equatable, Sendable {
    static let holdSeconds: TimeInterval = 5
    /// How long one waits for its turn. After that the mark is there to be found and nothing more is said.
    static let patienceSeconds: TimeInterval = 20

    struct Showing: Equatable, Sendable {
        let clue: ClueEntry
        /// The latest first.
        var people: [RosterMember]
        /// When its turn came, or when somebody else asked the same.
        var since: TimeInterval
        var went: Went?

        struct Went: Equatable, Sendable {
            let from: GridSelection
            let at: TimeInterval
        }
    }

    struct Waiting: Equatable, Sendable {
        let clue: ClueEntry
        let people: [RosterMember]
        let since: TimeInterval
    }

    enum Action: Equatable, Sendable {
        /// To the clue's first empty square.
        case go(GridSelection)
        case back(GridSelection)
        /// The reader is on the clue already.
        case none
    }

    private(set) var showing: Showing?
    private(set) var waiting: Waiting?

    /// Somebody asked. `isFree` says that the line is nobody else's and the board is on the screen.
    mutating func arrive(_ clue: ClueEntry, by person: RosterMember, isFree: Bool, at now: TimeInterval) {
        var people = [person]
        if let had = showing, had.clue.id == clue.id { people += had.people }
        if let had = waiting, had.clue.id == clue.id { people += had.people }
        var seen: Set<String> = []
        people = people.filter { seen.insert($0.userId).inserted }
        waiting = Waiting(clue: clue, people: people, since: now)
        turn(isFree: isFree, at: now)
    }

    /// The one that waits comes on once the line is free, and gives way to a call that comes under it.
    mutating func turn(isFree: Bool, at now: TimeInterval) {
        if !isFree, let cut = showing {
            showing = nil
            if waiting == nil, cut.went == nil {
                waiting = Waiting(clue: cut.clue, people: cut.people, since: now)
            }
        }
        guard isFree, let next = waiting else { return }
        waiting = nil
        guard now - next.since < Self.patienceSeconds else { return }
        showing = Showing(clue: next.clue, people: next.people, since: now, went: nil)
    }

    mutating func dismiss() { showing = nil }

    /// The game is over, or the clue is filled in: nothing to go to.
    mutating func clear() {
        showing = nil
        waiting = nil
    }

    // MARK: - Go, and back

    func action(selection: GridSelection, filled: Set<Int>, at now: TimeInterval) -> Action {
        guard let showing else { return .none }
        if let went = showing.went { return now < went.at + FlareBook.backSeconds ? .back(went.from) : .none }
        let isThere = selection.isAcross == showing.clue.isAcross && showing.clue.cells.contains(selection.cell)
        return isThere ? .none : .go(ClueBrowserList.rowTapTarget(showing.clue, filled: filled))
    }

    /// Where the cursor goes, as if the reader had put it there.
    mutating func press(selection: GridSelection, filled: Set<Int>, at now: TimeInterval) -> GridSelection? {
        switch action(selection: selection, filled: filled, at: now) {
        case .go(let target):
            showing?.went = Showing.Went(from: selection, at: now)
            return target
        case .back(let from):
            showing = nil
            return from
        case .none:
            return nil
        }
    }

    // MARK: - The clock

    /// When the line goes by itself.
    var ends: TimeInterval? {
        guard let showing else { return nil }
        let back = showing.went.map { $0.at + FlareBook.backSeconds }
        return max(showing.since + Self.holdSeconds, back ?? 0)
    }

    mutating func expire(at now: TimeInterval) {
        if let ends, now >= ends { showing = nil }
    }
}
