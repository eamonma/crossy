// Where a person is in the signed-in app, in one value: the list they are on and what stands over it, the room
// they chose last, the sheet that is up, and what is waiting to open. Whatever moves them, a press, a link, a
// notification or an answer from the server, is an `Event`, and `take` is the one place that says where it
// leads. The app's shell draws the value and adds no rule of its own.
//
// It knows nothing of the window's size. A phone draws `tab` and the two stacks. `choice` is the same place for a
// window with room for something beside the list, so a window that changes width has nothing to carry over.

public struct Whereabouts: Equatable, Sendable {
    /// What stands over one of the two lists, the last on top.
    public struct Stack: Equatable, Sendable {
        /// Settable because the system moves a stack itself, for a swipe back and for a link inside a page.
        /// Everything else is an `Event`.
        public var pages: [ShellPage] = []
        /// What the room on top grew out of and goes back into: the id of a card or a button on the screen
        /// (RoomZoomSource), or nil for a room that came from nothing on it. Back does not clear it, because the
        /// pages are already without the room while the room is still on its way.
        public fileprivate(set) var growsFrom: String?

        /// A page here has the whole screen, so the tab bar makes way.
        public var hasWholePage: Bool { pages.contains(where: \.isWhole) }
    }

    /// What is chosen in the list of crews and rooms, for a window that shows something beside it.
    public enum Choice: Hashable, Sendable {
        /// A room, at rest. Nil is the one played last, and so is one the list does not have yet.
        case room(String?)
        case crew(String)
        case puzzles
    }

    public enum Event: Equatable, Sendable {
        // MARK: The list
        /// A room pressed in the list.
        case room(String, opening: RoomOpening = .room)
        /// A room chosen in the list and not opened, by an arrow key. It is at the table beside the list.
        case chose(String)
        /// A crew's page: pressed in the list, or where a link or an answer leads.
        case crew(String)
        /// Puzzles, with nothing over it.
        case puzzles
        /// Puzzles, with who the game is for already chosen.
        case newGame(NextGame)
        /// Rooms, with nothing over it: the invitations are there.
        case invitations
        case listed(RoomsReading)

        // MARK: A page
        /// Back from a page, or the page has nothing more to show: a room they were taken out of, a crew they
        /// left. It may be in the tab they are not in.
        case left(ShellPage)
        case floor(String, CrewFloorVisit)
        /// A finished room leads to its crew, and is closed.
        case finishedInto(crew: String)
        /// A game has started, from this puzzle's card where there was one to choose who it is with. The server
        /// answers late, so it moves nobody who has gone somewhere else.
        case started(String, puzzle: String?)

        // MARK: From outside
        /// A link to a room, with its code already taken.
        case toRoom(String)
        /// A code was taken by the join sheet, which is still up.
        case joined(String)
        /// The join sheet has gone, with a code taken or without.
        case joinSheetGone
        /// A room in the tab they are in, over the crew's page it was pressed on: a notification, an invitation,
        /// an ask, a crew's picture, a puzzle on the plan. `fromCard`: its card may be on the screen.
        case roomHere(String, fromCard: Bool = true)
        /// A puzzle file was opened in another app. It is added on Puzzles. Nobody is taken out of a room for it, or
        /// off a page that leads to one.
        case file
        case signedOut(to: ShellTab)

        // MARK: Slop and the Studio
        case askSlop
        /// A waiting room, over Puzzles, where its row leads in again.
        case wait(String)
        /// The waiting room of a crew's puzzle, over the page it was pressed on.
        case crewWait(String)
        /// The waiting room's puzzle is a game now, on the same page.
        case made(String, in: String)
        /// The room of a puzzle that was asked for, over Puzzles.
        case roomOnPuzzles(String)
        /// The Studio's list, or one puzzle over it.
        case studio(puzzle: String?)
        /// A room on the puzzle whose page is open in the Studio.
        case studioRoom(String)
    }

    private struct Made: Equatable {
        let gameId: String
        let waitingRoomId: String
    }

    public var tab: ShellTab {
        // Who the next game is for is asked on Puzzles, and forgotten on leaving it.
        didSet { if tab != .puzzles { next = nil } }
    }
    public var rooms = Stack()
    public var puzzles = Stack()
    /// Join and Settings. An event that leads somewhere takes them down, or they would hide where it led.
    public var sheets: ArrivalSheets
    /// The room a code was taken for, waiting for the join sheet to go.
    public private(set) var joined: String?
    /// Who the next game is for, chosen before a puzzle was: on a crew's page, or at a finish.
    public private(set) var next: NextGame?
    /// The last room they were in, until the list no longer has it.
    private var chosen: String?
    private var made: Made?

    public init(tab: ShellTab = .rooms, sheets: ArrivalSheets = ArrivalSheets()) {
        self.tab = tab
        self.sheets = sheets
    }

    // MARK: - Reading it

    /// The page they are looking at, or nil for a list.
    public var top: ShellPage? { stack(tab).pages.last }

    /// The list of their puzzles is what they are looking at.
    public var isAtPuzzles: Bool { tab == .puzzles && top == nil }

    /// The game whose board is on the screen, if one is.
    public var openGame: String? { top.flatMap(game(on:)) }

    public var choice: Choice {
        guard tab == .rooms else { return .puzzles }
        if case .crew(let crewId)? = rooms.pages.first { return .crew(crewId) }
        return .room(chosen)
    }

    /// For a window with the list beside something: the pages that have the whole window, over both. A crew's page is
    /// beside the list. Settable for the system's own moves, as a stack's pages are.
    public var over: [ShellPage] {
        get { Array(stack(tab).pages.drop { !$0.isWhole }) }
        set {
            if tab == .rooms {
                rooms.pages = rooms.pages.prefix { !$0.isWhole } + newValue
            } else {
                puzzles.pages = newValue
            }
        }
    }

    /// What the page on top grew out of.
    public var growsFrom: String? { stack(tab).growsFrom }

    private func stack(_ tab: ShellTab) -> Stack { tab == .rooms ? rooms : puzzles }

    private func game(on page: ShellPage) -> String? {
        switch page {
        case .room(let gameId, _): return gameId
        case .slopWait(let roomId): return made?.waitingRoomId == roomId ? made?.gameId : nil
        case .crew, .crewFloor, .slopAsk, .studio: return nil
        }
    }

    // MARK: - Moving

    public mutating func take(_ event: Event) {
        switch event {
        case .room(let gameId, let opening):
            lead()
            open(.room(gameId: gameId, opening: opening), in: .rooms, from: RoomZoomSource.sourceID(for: gameId))
        case .chose(let gameId):
            lead()
            tab = .rooms
            rooms.pages = []
            chosen = gameId
        case .crew(let crewId):
            lead()
            tab = .rooms
            rooms.pages = [.crew(crewId)]
        case .puzzles:
            lead()
            puzzles.pages = []
            tab = .puzzles
        case .newGame(let next):
            lead()
            rooms.pages = []
            puzzles.pages = []
            tab = .puzzles
            self.next = next
        case .invitations:
            lead()
            tab = .rooms
            rooms.pages = []
        case .listed(let reading):
            chosen = chosen.flatMap(reading.standing(for:))

        case .left(let page):
            rooms.leave(page)
            puzzles.leave(page)
        case .floor(let crewId, let visit):
            rooms.pages.append(.crewFloor(crewId, visit))
        case .finishedInto(let crewId):
            puzzles.pages = []
            take(.crew(crewId))
        case .started(let gameId, let puzzleId):
            next = nil
            put(.room(gameId: gameId), in: .puzzles, from: puzzleId.map(RoomZoomSource.sourceID(forPuzzle:)))

        case .toRoom(let gameId):
            lead()
            open(.room(gameId: gameId), in: .rooms, from: nil)
        case .joined(let gameId):
            joined = gameId
        case .joinSheetGone:
            guard let gameId = joined else { return }
            joined = nil
            // The button the sheet went into is on Rooms.
            open(.room(gameId: gameId), in: .rooms, from: tab == .rooms ? RoomZoomSource.joinCapsuleID : nil)
        case .roomHere(let gameId, let fromCard):
            lead()
            if tab == .rooms {
                open(
                    .room(gameId: gameId), in: .rooms, over: rooms.pages.filter { !$0.isRoom },
                    from: fromCard ? RoomZoomSource.sourceID(for: gameId) : nil)
            } else {
                open(.room(gameId: gameId), in: .puzzles, from: nil)
            }
        case .file:
            if top?.isRoom != true { take(.puzzles) }
        case .signedOut(let tab):
            sheets.close()
            self = Whereabouts(tab: tab, sheets: sheets)

        case .askSlop:
            lead()
            open(.slopAsk, in: .puzzles, from: nil)
        case .wait(let roomId):
            lead()
            open(.slopWait(roomId), in: .puzzles, from: nil)
        case .crewWait(let roomId):
            // One that is up on Puzzles already has a board they may have been looking at.
            guard tab == .rooms, puzzles.pages.last != .slopWait(roomId) else { return take(.wait(roomId)) }
            lead()
            open(.slopWait(roomId), in: .rooms, over: rooms.pages.filter { !$0.isRoom }, from: nil)
        case .made(let gameId, let roomId):
            made = Made(gameId: gameId, waitingRoomId: roomId)
            chosen = gameId
        case .roomOnPuzzles(let gameId):
            lead()
            open(.room(gameId: gameId), in: .puzzles, from: nil)
        case .studio(let puzzleId):
            lead()
            tab = .puzzles
            puzzles = Stack(pages: [.studio(.puzzles)] + (puzzleId.map { [.studio(.puzzle($0))] } ?? []))
        case .studioRoom(let gameId):
            put(.room(gameId: gameId), in: .puzzles, over: puzzles.pages, from: nil)
        }
    }

    /// They are going somewhere, so nothing stays up in front of it, and a code taken before this comes too late.
    private mutating func lead() {
        sheets.close()
        joined = nil
    }

    /// Take them to `page`. One they are looking at already stays as it is, with what is under it.
    private mutating func open(_ page: ShellPage, in tab: ShellTab, over under: [ShellPage] = [], from source: String?) {
        if top == page { return }
        if let game = game(on: page), game == openGame { return }
        put(page, in: tab, over: under, from: source)
        self.tab = tab
    }

    /// Put `page` up in a tab, whichever tab they are in. A game has one page, and so has a wait: two would be two
    /// of the same person in the room.
    private mutating func put(_ page: ShellPage, in tab: ShellTab, over under: [ShellPage] = [], from source: String?) {
        let game = game(on: page)
        let isTwin = { [self] (other: ShellPage) in other == page || game != nil && self.game(on: other) == game }
        let stack = Stack(pages: under + [page], growsFrom: source)
        if tab == .rooms {
            puzzles.pages.removeAll(where: isTwin)
            rooms = stack
        } else {
            rooms.pages.removeAll(where: isTwin)
            puzzles = stack
        }
        if let game { chosen = game }
    }
}

extension Whereabouts.Stack {
    /// `page` goes, and whatever stands over it.
    fileprivate mutating func leave(_ page: ShellPage) {
        if let at = pages.firstIndex(of: page) { pages.removeSubrange(at...) }
    }
}

/// The list of rooms, read again: its rows before and after, in the order they stand.
public struct RoomsReading: Equatable, Sendable {
    let was: [String]
    let now: [String]
    /// The reading came to the end of the list, so a room that is not in `now` is not in the list. Short of the
    /// end, it may be further down.
    let isWhole: Bool

    public init(was: [String], now: [String], isWhole: Bool) {
        self.was = was
        self.now = now
        self.isWhole = isWhole
    }

    /// The row that stands for a chosen room: its own, or where that has gone the next one that is still there,
    /// or the one before it. A room the list has not had yet, joined or started a moment ago, keeps its place.
    func standing(for gameId: String) -> String? {
        guard isWhole, !now.contains(gameId), let at = was.firstIndex(of: gameId) else { return gameId }
        return was[at...].first(where: now.contains) ?? was[..<at].last(where: now.contains)
    }
}
