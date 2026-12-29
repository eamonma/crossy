// The one quiet line somebody asked reads while the room is open (design/solve/ASKING.md A14, A25): who asked
// and about what, with the way to the clue and the way back. It stays until its reader does something about
// it: whole for five seconds of being seen and until they touch the room, then small, then gone with the ask
// or once they have been to the clue. It moves no cursor by itself. A call to the room goes first, and the
// line is back as it was. Time arrives as data, as it does for FlareBook.

import CrossyProtocol
import Foundation

struct AskLine: Equatable, Sendable {
    /// How long it stays whole whatever is typed, counted only while it can be seen.
    static let wholeSeconds: TimeInterval = 5

    struct Showing: Equatable, Sendable {
        let clue: ClueEntry
        /// The latest first.
        var people: [RosterMember]
        var went: Went?

        struct Went: Equatable, Sendable {
            let from: GridSelection
            let at: TimeInterval
        }
    }

    enum Action: Equatable, Sendable {
        /// To the clue's first empty square.
        case go(GridSelection)
        case back(GridSelection)
        /// The reader is on the clue already.
        case none
    }

    /// What a dismissal took, for its Undo.
    struct Gone: Equatable, Sendable {
        fileprivate let showing: Showing
        fileprivate let place: Int
        fileprivate let state: State
        /// What stood in its place then.
        fileprivate let next: String?
    }

    fileprivate struct State: Equatable, Sendable {
        var isWhole = false
        /// Opened from the small one, so that the next key makes it small at once.
        var isReopened = false
        /// Seen before `since`.
        var seconds: TimeInterval = 0
        var since: TimeInterval?
    }

    /// The clues asked about while the room was open, the latest first.
    private var clues: [Showing] = []
    private var state = State()
    /// The board is on the screen and the place is nobody else's.
    private(set) var isSeen = false

    var showing: Showing? { clues.first }
    var isWhole: Bool { state.isWhole }
    /// The clues behind the one that shows.
    var more: Int { max(0, clues.count - 1) }

    // MARK: - Coming, and being seen

    /// Somebody asked: a whole line of its own, with five seconds of its own.
    mutating func arrive(_ clue: ClueEntry, by asking: [RosterMember], at now: TimeInterval) {
        let had = clues.first { $0.clue.id == clue.id }?.people ?? []
        var seen: Set<String> = []
        let people = (asking + had).filter { seen.insert($0.userId).inserted }
        clues.removeAll { $0.clue.id == clue.id || $0.went != nil }
        clues.insert(Showing(clue: clue, people: people), at: 0)
        state = State(isWhole: true, since: isSeen ? now : nil)
    }

    /// Whether it can be seen. A call has its place first, and it is back as it was.
    mutating func see(_ isSeen: Bool, at now: TimeInterval) {
        guard isSeen != self.isSeen else { return }
        self.isSeen = isSeen
        if isSeen {
            state.since = now
        } else {
            state.seconds += state.since.map { now - $0 } ?? 0
            state.since = nil
            if showing?.went != nil { dropFirst() }
        }
    }

    // MARK: - What the reader does

    /// A key, or a press on the board. `clue` is the one they are on.
    mutating func act(on clue: ClueName?, at now: TimeInterval) {
        guard isSeen, let showing else { return }
        guard showing.went == nil else { return dropFirst() }
        let seen = state.seconds + (state.since.map { now - $0 } ?? 0)
        guard isWhole, state.isReopened || seen >= Self.wholeSeconds else { return }
        state = State()
        // The mark is where the clue is, and a small one would say it twice.
        clues.removeAll { $0.clue.ref == clue }
    }

    /// The small one was pressed. It moves no cursor.
    mutating func open() {
        guard showing != nil else { return }
        state.isWhole = true
        state.isReopened = true
    }

    /// The clue the cursor has come to, by the line or by themselves.
    mutating func stand(on clue: ClueName?) {
        let first = showing?.clue.id
        clues.removeAll { ($0.clue.ref == clue) == ($0.went == nil) }
        if showing?.clue.id != first { state = State() }
    }

    /// The marks that stand: a line goes with its ask, and says whoever still asks.
    mutating func keep(_ marks: [String: AskMark]) {
        let first = showing?.clue.id
        clues = clues.compactMap { one in
            guard let mark = marks[one.clue.id] else { return nil }
            var still = one
            still.people = mark.people
            return still
        }
        if showing?.clue.id != first { state = State() }
    }

    mutating func dismiss(_ clue: ClueName) -> Gone? {
        guard let place = clues.firstIndex(where: { $0.clue.ref == clue }) else { return nil }
        let was = state
        let showing = clues.remove(at: place)
        if place == 0 { state = State() }
        return Gone(showing: showing, place: place, state: was, next: clues.first?.clue.id)
    }

    /// Undo: as it was, unless another ask has come since, which goes first.
    mutating func restore(_ gone: Gone?) {
        guard let gone, !clues.contains(where: { $0.clue.id == gone.showing.clue.id }) else { return }
        guard gone.place == 0, showing?.clue.id == gone.next else {
            return clues.insert(gone.showing, at: min(max(1, gone.place), clues.count))
        }
        clues.insert(gone.showing, at: 0)
        state = gone.state
        if !isSeen { state.since = nil }
    }

    /// The game is over.
    mutating func clear() {
        clues = []
        state = State()
    }

    private mutating func dropFirst() {
        clues.removeFirst()
        state = State()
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
            clues[0].went = Showing.Went(from: selection, at: now)
            return target
        case .back(let from):
            dropFirst()
            return from
        case .none:
            return nil
        }
    }

    // MARK: - The clock

    /// When the way back goes. Nothing else of the line is over because time ran out.
    var ends: TimeInterval? { showing?.went.map { $0.at + FlareBook.backSeconds } }

    mutating func expire(at now: TimeInterval) {
        if let ends, now >= ends { dropFirst() }
    }
}
