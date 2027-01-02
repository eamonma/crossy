// What this phone shows when someone calls the room (design/solve/FLARE.md F7, F10 to F16):
// the client's whole memory of a flare, beside the store, never inside it. The store's part
// is one fan-out callback (GameStore.onFlare); the book decides what shows, for how long,
// who joins, and where going and coming back lead. One flare at a time, pinned to the square
// and direction it was sent with, and it never moves anyone's cursor: the book only answers
// a go or a back the viewer asked for. Time arrives as data, so every rule is pinned with no
// clock; the room wakes at `nextBoundary` and expires the book there.

import CrossyCopy
import CrossyDesign
import CrossyProtocol
import Foundation

/// A member as the book needs them: a name, the wire colour their roster slot comes from, and their picture.
public struct FlareMember: Equatable, Sendable {
    public let name: String
    public let wireColor: String
    /// Opaque, nil when the server has none (PROTOCOL.md §4). No default, as RosterMember has none.
    public let avatarUrl: String?

    public init(name: String, wireColor: String, avatarUrl: String?) {
        self.name = name
        self.wireColor = wireColor
        self.avatarUrl = avatarUrl
    }
}

/// What the room knows when a flare lands.
public struct FlareContext: Sendable {
    public var selfUserId: String?
    public var puzzle: GridPuzzle
    public var clues: ClueBook
    /// The room's members by userId; a sender missing here shows as the unnamed person.
    public var members: [String: FlareMember]
    /// The board is on screen: no sheet, clue list or blocking card over it (F16).
    public var boardOnScreen: Bool
    public var ongoing: Bool

    public init(
        selfUserId: String?, puzzle: GridPuzzle, clues: ClueBook,
        members: [String: FlareMember], boardOnScreen: Bool, ongoing: Bool
    ) {
        self.selfUserId = selfUserId
        self.puzzle = puzzle
        self.clues = clues
        self.members = members
        self.boardOnScreen = boardOnScreen
        self.ongoing = ongoing
    }
}

/// The called word: its squares in reading order, its axis, and its clue when the room has one.
public struct FlareWord: Equatable, Sendable {
    public let cells: [Int]
    public let isAcross: Bool
    public let clue: ClueEntry?
    /// The clue's number: the clue's own, else the number printed in the word's first square.
    public let number: Int?

    /// The clue's short label, "12A" (solve.clueTag); empty with no number.
    public var tag: String {
        guard let number else { return "" }
        return Copy.solve.clueTag(
            number: number, direction: CopyDirection(isAcross: isAcross).rawValue)
    }

    /// The clue's spoken name, "12 Across" (solve.clueName); empty with no number.
    public var spokenName: String {
        guard let number else { return "" }
        return Copy.solve.clueName(
            number: number, direction: CopyDirection(isAcross: isAcross).rawValue)
    }

    /// Whether a square and direction fall in this word (F14's join test).
    public func holds(cell: Int, isAcross: Bool) -> Bool {
        isAcross == self.isAcross && cells.contains(cell)
    }

    static func through(cell: Int, isAcross: Bool, puzzle: GridPuzzle, clues: ClueBook) -> FlareWord {
        if let clue = clues.clue(at: cell, isAcross: isAcross) {
            return FlareWord(cells: clue.cells, isAcross: isAcross, clue: clue, number: clue.number)
        }
        let cells = puzzle.wordCells(through: cell, isAcross: isAcross).sorted()
        return FlareWord(
            cells: cells, isAcross: isAcross, clue: nil,
            number: cells.first.flatMap { puzzle.numbers[$0] })
    }
}

/// One person calling the room to the word, with the square they called from.
public struct FlareCaller: Equatable, Sendable {
    public let userId: String
    /// Their name as the room knew it when they called, or the unnamed person (F15).
    public let name: String
    public let identity: IdentityColor
    /// The puck's initial (PersonName.initial), ASCII-uppercased.
    public let initial: String
    /// Their picture as the room knew it when they called, nil for none.
    public let avatarUrl: String?
    public var cell: Int
}

/// A flare on screen.
public struct FlareShowing: Equatable, Sendable {
    public let word: FlareWord
    /// Everyone calling the room to this word, oldest first; the newest is last (F14).
    public var callers: [FlareCaller]
    /// When this word was first called: the duck's start. A join is not a new arrival.
    public let arrivedAt: TimeInterval
    /// When the marks' 5 s began: the arrival, restarted by every join (F10, F14).
    public var heldFrom: TimeInterval
    /// Set once the viewer went to the word: where they were, and when they went (F12).
    public var went: Went?
    /// The viewer went on with the puzzle, and the clue has its place back.
    public var isSmall = false

    public struct Went: Equatable, Sendable {
        public let from: GridSelection
        public let at: TimeInterval
    }

    /// The squares the duck keeps forward: the word and every caller's square (F9).
    public var forward: Set<Int> { Set(word.cells).union(callers.map(\.cell)) }

    public var newest: FlareCaller? { callers.last }
}

/// Why a flare showed nothing.
public enum FlareIgnored: Equatable, Sendable {
    /// The viewer's own, from their other device (F15).
    case own
    /// Not a playable square of this puzzle (F15).
    case unplayable
    /// The board was covered (F16): nothing shows and nothing is kept.
    case offBoard
    /// The game is not ongoing (F2, F10).
    case notOngoing
}

public enum FlareReceipt: Equatable, Sendable {
    case ignored(FlareIgnored)
    /// A new word is up: the marks arrive, the duck runs, the line speaks.
    case shown
    /// The flare fell in the word showing (F14): the time restarts. `namesChanged` says the
    /// line names someone new, so it speaks once more (F18).
    case joined(namesChanged: Bool)
}

/// What the line offers a tap (F12).
public enum FlareLineAction: Equatable, Sendable {
    /// Move the viewer's cursor to the called square and direction.
    case go(GridSelection)
    /// Return the cursor to where it was before going.
    case back(GridSelection)
    /// The called word is already the viewer's: the line shows without an action.
    case none
}

public struct FlareBook: Equatable, Sendable {
    /// The marks hold this long from the flare's arrival (F10).
    public static let holdSeconds: TimeInterval = 5
    /// Then fade over this long (F10).
    public static let fadeSeconds: TimeInterval = 0.3
    /// Under Reduce Motion they leave with a fade this short instead (F17).
    public static let reducedFadeSeconds: TimeInterval = 0.15
    /// After going, the line offers the way back this long (F12).
    public static let backSeconds: TimeInterval = 4

    public private(set) var showing: FlareShowing?

    public init() {}

    /// The line has the clue's place (F10): until the viewer's first press, and not once they have gone.
    var isWhole: Bool { showing.map { !$0.isSmall && $0.went == nil } ?? false }

    /// A key, or a press on the board.
    mutating func act() { if isWhole { showing?.isSmall = true } }

    // MARK: - Receiving

    public mutating func receive(
        userId: String, cell: Int, isAcross: Bool, context: FlareContext, at now: TimeInterval
    ) -> FlareReceipt {
        guard context.ongoing else { return .ignored(.notOngoing) }
        if let selfUserId = context.selfUserId, userId == selfUserId { return .ignored(.own) }
        let puzzle = context.puzzle
        guard cell >= 0, cell < puzzle.cellCount, !puzzle.blocks.contains(cell) else {
            return .ignored(.unplayable)
        }
        guard context.boardOnScreen else { return .ignored(.offBoard) }

        let caller = Self.caller(userId: userId, cell: cell, members: context.members)
        if var showing, showing.word.holds(cell: cell, isAcross: isAcross) {
            let known = showing.callers.contains { $0.userId == userId }
            showing.callers.removeAll { $0.userId == userId }
            showing.callers.append(caller)
            showing.heldFrom = now
            self.showing = showing
            return .joined(namesChanged: !known)
        }
        showing = FlareShowing(
            word: FlareWord.through(
                cell: cell, isAcross: isAcross, puzzle: puzzle, clues: context.clues),
            callers: [caller], arrivedAt: now, heldFrom: now, went: nil)
        return .shown
    }

    private static func caller(
        userId: String, cell: Int, members: [String: FlareMember]
    ) -> FlareCaller {
        let member = members[userId]
        let known = member.map(\.name).flatMap { $0.isEmpty ? nil : $0 }
        let name = known ?? Copy.common.someone
        return FlareCaller(
            userId: userId, name: name,
            identity: GridPresence.rosterColor(wireColor: member?.wireColor ?? "", userId: userId),
            initial: PersonName.initial(of: name), avatarUrl: member?.avatarUrl, cell: cell)
    }

    // MARK: - Clearing

    /// The viewer dismissed the line: the line and the marks go, on this screen only (F12).
    public mutating func dismiss() {
        showing = nil
    }

    /// The game left `ongoing`, or the board went away: clear at once (F10).
    public mutating func clear() {
        showing = nil
    }

    /// Drop a flare whose marks and back offer have both run out.
    public mutating func expire(at now: TimeInterval, reduceMotion: Bool) {
        if showing != nil, !isLive(at: now, reduceMotion: reduceMotion) { showing = nil }
    }

    // MARK: - The clock

    private static func fade(reduceMotion: Bool) -> TimeInterval {
        reduceMotion ? reducedFadeSeconds : fadeSeconds
    }

    /// The marks' opacity: whole for 5 s, then fading out (F10, F17).
    public func marksOpacity(at now: TimeInterval, reduceMotion: Bool) -> Double {
        guard let showing else { return 0 }
        let fadeStart = showing.heldFrom + Self.holdSeconds
        if now < fadeStart { return 1 }
        let fade = Self.fade(reduceMotion: reduceMotion)
        let progress = (now - fadeStart) / fade
        return progress >= 1 ? 0 : 1 - progress
    }

    /// When the marks are gone.
    public func marksEnd(reduceMotion: Bool) -> TimeInterval? {
        showing.map { $0.heldFrom + Self.holdSeconds + Self.fade(reduceMotion: reduceMotion) }
    }

    /// When the way back closes, if the viewer went.
    public var backEnd: TimeInterval? {
        showing?.went.map { $0.at + Self.backSeconds }
    }

    /// Whether anything of the flare stands: the marks, or the line's way back (F11, F12).
    public func isLive(at now: TimeInterval, reduceMotion: Bool) -> Bool {
        guard let marksEnd = marksEnd(reduceMotion: reduceMotion) else { return false }
        return now < marksEnd || now < (backEnd ?? -.infinity)
    }

    /// The next instant something changes on its own: the fade starting, the marks ending, the
    /// way back closing. Nil with nothing showing.
    public func nextBoundary(after now: TimeInterval, reduceMotion: Bool) -> TimeInterval? {
        guard let showing, let marksEnd = marksEnd(reduceMotion: reduceMotion) else { return nil }
        let candidates = [showing.heldFrom + Self.holdSeconds, marksEnd, backEnd]
            .compactMap { $0 }
            .filter { $0 > now + 1e-9 }
        return candidates.min()
    }

    // MARK: - Go, and back (F12)

    /// What the line offers right now, for a viewer whose cursor is `selection`.
    public func lineAction(selection: GridSelection, at now: TimeInterval) -> FlareLineAction {
        guard let showing else { return .none }
        if let went = showing.went, now < went.at + Self.backSeconds {
            return .back(went.from)
        }
        if showing.word.holds(cell: selection.cell, isAcross: selection.isAcross) { return .none }
        guard let newest = showing.newest else { return .none }
        return .go(GridSelection(cell: newest.cell, isAcross: showing.word.isAcross))
    }

    /// The viewer went: where their cursor goes, remembering where it was. Nil when the line
    /// offers no go.
    public mutating func go(from selection: GridSelection, at now: TimeInterval) -> GridSelection? {
        guard case .go(let target) = lineAction(selection: selection, at: now) else { return nil }
        showing?.went = FlareShowing.Went(from: selection, at: now)
        return target
    }

    /// The viewer came back: where their cursor returns. Going back ends the flare on this
    /// screen. Nil outside the window.
    public mutating func back(at now: TimeInterval) -> GridSelection? {
        guard let went = showing?.went, now < went.at + Self.backSeconds else { return nil }
        showing = nil
        return went.from
    }
}
