// Asking about a clue, and being asked, in the room on the screen (design/solve/ASKING.md). What was asked, what waits
// and what was dismissed is AskRoomModel's, which the app makes for a room and which outlives the room's screen. This is
// the board's side of it: whom a clue can be asked of and its menu, the marks and the line as this board has them, and
// when the reader has been on a clue. It hears the store, AskLayer and BarTile draw it in the bar, and the rest of the
// room asks for its footprint and nothing else.

import CrossyCopy
import CrossyProtocol
import CrossyStore
import Foundation
import Observation
import SwiftUI

/// What the rest of the room has to know of the asks.
struct AskFootprint {
    /// An ask is to be read in the clue bar. Whether it has the words is ClueBarWords' to say.
    var hasWords = false
    /// Whoever asked, by the clue's id (A11).
    var marks: [String: AskMark] = [:]
}

/// The room as an ask finds it.
struct AskSight: Equatable {
    var puzzle: GridPuzzle
    var clues: ClueBook
    /// The board has loaded.
    var isOpen = true
    /// It is on the screen, with nothing over it.
    var isInSight = true
    /// Nobody is before an ask for the clue bar's words (ClueBarWords).
    var isBarFree = true
}

@MainActor
@Observable
final class RoomAsking {
    /// Nil where a clue is held for nothing: the offline room, a rig.
    private var asks: AskRoomModel?
    private var sight: AskSight?
    /// A clue's menu asked for by name (A5).
    private(set) var named: AskMenuRequest?
    private(set) var heard: News?

    @ObservationIgnored private let store: GameStore
    @ObservationIgnored private let selection: SelectionModel
    @ObservationIgnored private let flare: RoomFlare

    init(store: GameStore, selection: SelectionModel, flare: RoomFlare) {
        (self.store, self.selection, self.flare) = (store, selection, flare)
    }

    private var clues: ClueBook { sight?.clues ?? .empty }
    private var filled: Set<Int> { sight.map { store.filled(in: $0.puzzle) } ?? [] }
    private var isOngoing: Bool { store.status == .ongoing }

    // MARK: - For the rest of the room

    var footprint: AskFootprint { AskFootprint(hasWords: hasWords, marks: marks) }

    /// People can be asked about a clue here.
    var isThere: Bool { asks != nil }

    private var hasWords: Bool { isOngoing && sight?.isInSight == true && asks?.line.isWhole == true && line != nil }

    /// It goes the instant the clue is filled in on this board (A13).
    private var marks: [String: AskMark] {
        guard let asks, isOngoing, !asks.book.asks.isEmpty else { return [:] }
        return asks.book.marks(clues: clues, filled: filled, roster: store.members)
    }

    /// The person did something in the room, and has the clue back (A27).
    func personActed() { asks?.act() }

    /// The reader's own switch for this room (A21). Nil offers none.
    var muted: Binding<Bool>? {
        guard let asks, asks.hasPhone, let isMuted = asks.isMuted, isOngoing else { return nil }
        return Binding(get: { isMuted }, set: { isOn in Task { await asks.mute(isOn) } })
    }

    /// Done with a clue (A26).
    func dismiss(_ clue: ClueEntry) { asks?.dismiss(clue.ref) }

    // MARK: - Whom to ask, and the menus

    private var canAsk: Bool {
        isThere && AskPeople.isOffered(isSeated: store.isSeated, status: RoomStatus(store.status))
    }

    private var people: AskPeople {
        AskPeople.of(roster: store.members, crews: asks?.crews ?? [], selfUserId: store.selfUserId)
    }

    private func menu(of clue: ClueEntry, people: AskPeople) -> AskMenu? {
        canAsk ? AskMenu(clue: clue, people: people, isResting: flare.isResting) : nil
    }

    /// What holding a square of the board does (A1), or nil where nobody can be asked. `makeWay`: whatever is over the
    /// board goes as a menu comes up.
    func hold(_ makeWay: @escaping () -> Void) -> BoardHold? {
        guard canAsk else { return nil }
        let (people, isAcross) = (people, selection.selection.isAcross)
        guard !people.isEmpty else { return nil }
        return BoardHold(
            held: { [self] cell in
                HeldSquare.clue(at: cell, isAcross: isAcross, clues: clues)
                    .flatMap { menu(of: $0, people: people) }
                    .map { HeldSquare(cell: cell, menu: $0) }
            },
            onOpen: { [selection] square in
                makeWay()
                selection.jump(to: square.selection)
            },
            onChoose: choose)
    }

    /// The named action on the clue bar and in the clue list (A5).
    func byName(_ makeWay: @escaping () -> Void) -> ClueAsking? {
        guard canAsk, !people.isEmpty else { return nil }
        return ClueAsking { [self] clue in
            guard let menu = menu(of: clue, people: people) else { return }
            makeWay()
            named = AskMenuRequest(menu: menu)
        }
    }

    /// One press does one thing (A6). The menu has closed itself.
    func choose(_ choice: AskMenu.Choice, about clue: ClueEntry) {
        switch choice {
        case .everyone:
            flare.callEveryone(to: AskPeople.called(clue, from: selection.selection, filled: filled))
        case .person(let id):
            let people = people
            if let person = (people.room + people.crews).first(where: { $0.userId == id }) { ask(person, about: clue.ref) }
        }
    }

    func ask(_ person: RosterMember, about clue: ClueName) {
        if let asks { Task { await asks.ask(person, about: clue) } }
    }

    /// Their pictures are in hand before a menu has to draw them.
    var pictures: [String] {
        guard isThere else { return [] }
        let people = people
        return (people.room + people.crews).compactMap(\.avatarUrl)
    }

    // MARK: - For its own views

    /// Who asked and about what, whole or small.
    var line: AskLine.Showing? { asks?.line.showing }

    /// What moves as it changes.
    var standing: AskLine? { asks?.line }

    /// The line has somewhere to go, and the reader is not there.
    var leadsThere: Bool {
        guard let asks else { return false }
        return asks.lineAction(selection: selection.selection, filled: filled) != .none
    }

    /// What is small at the bar's end of an ask, or of having gone to one (A25).
    func tile(slot: CGRect, type: SlotTypeScale) -> BarTile? {
        guard let asks, !asks.line.isWhole, let line else { return nil }
        if let went = line.went { return .back(to: went.from, clues: clues, slot: slot, type: type) }
        let label = Copy.asking.asked(names: AskMark(people: line.people).names, label: line.clue.spokenName)
        return BarTile(
            .people(line.people), tag: line.clue.tag, more: asks.line.more, label: label, slot: slot, type: type)
    }

    /// The line was pressed, or the way back: the cursor goes as if the reader had put it there. Answers whether it went.
    func press() -> Bool {
        guard let there = asks?.pressLine(selection: selection.selection, filled: filled) else { return false }
        selection.jump(to: there)
        return true
    }

    /// The small one was pressed. It moves no cursor.
    func openLine() { asks?.openLine() }

    // MARK: - Hearing

    /// From now on this hears every ask, and nothing else may: the store tells one listener.
    func listen() { store.onAsked = { [weak self] in self?.asked($0) } }

    /// The asking of this room, which is heard from its start.
    func meets(_ asks: AskRoomModel?) {
        self.asks = asks
        heard = nil
        readBoard()
        catchUp()
    }

    /// The room is another from here on.
    func told(_ sight: AskSight) {
        self.sight = sight
        readBoard()
        catchUp()
    }

    /// An ask says whether its clue is filled in, by this room's own live board (A6).
    private func readBoard() {
        asks?.isFilled = { [store, clues] name in
            clues.entry(name).map { $0.cells.allSatisfy { store.renderValue($0) != nil } }
        }
    }

    private func asked(_ said: AskedNotice) {
        guard let asks else { return }
        let room = AskContext(clues: clues, filled: filled, roster: store.members, isOngoing: isOngoing)
        if let words = asks.receive(said, in: room) { asks.senses.say(words) }
        // Its mark is known from here on, so that the line goes with it however soon the clue is filled in.
        catchUp()
    }

    /// What an ask follows of the room.
    struct News: Equatable {
        let isOngoing: Bool
        let canAsk: Bool
        /// The board is on the screen and the place is nobody else's.
        let isLineFree: Bool
        /// The clue the reader is on, once there is a board to be on.
        let clue: ClueName?
        let marks: [String: AskMark]
    }

    var news: News {
        let isOnBoard = sight?.isOpen == true && store.welcomes > 0
        return News(
            isOngoing: isOngoing, canAsk: canAsk, isLineFree: sight.map { $0.isInSight && $0.isBarFree } ?? false,
            clue: isOnBoard ? clues.current(for: selection.selection)?.ref : nil, marks: marks)
    }

    /// The room or the board has other news: the game's end first, then who sees the line, then what the reader and the
    /// letters did to it.
    func catchUp() {
        guard let asks else { return }
        let (was, news) = (heard, news)
        guard news != was else { return }
        heard = news
        if !news.isOngoing { asks.end() }
        // The puzzle ended under a menu asked for by name (A4).
        if !news.canAsk { named = nil }
        if news.isLineFree != was?.isLineFree { asks.freeLine(news.isLineFree) }
        // Being on a clue and leaving it ends an ask that found it filled in (A13).
        if news.clue != was?.clue { asks.stand(on: news.clue) }
        if let was, news.marks != was.marks { asks.keepLine(news.marks) }
    }

    /// What waits is in no snapshot, so it is read after each (A15).
    func refresh() async { if store.welcomes > 0 { await asks?.refresh() } }

    /// A snapshot has landed.
    var welcomes: Int { store.welcomes }

    /// The app is out of sight and may not be back.
    func goesAway() { asks?.sendDismissed() }

    /// The reader is out of the room.
    func leave() { asks?.leave() }

    // MARK: - Arriving on a clue

    /// Somebody pressed their way here by an ask, and the room has its board.
    var isLandingReady: Bool {
        asks?.landing != nil && sight?.isOpen == true && store.welcomes > 0 && !(clues.across + clues.down).isEmpty
    }

    /// The cursor goes to the clue as if the reader had put it there (A18). Answers whether it went: a finished room
    /// opens as one (A19).
    func lands() -> Bool {
        guard isLandingReady, let asks, let landing = asks.takeLanding(clues: clues, filled: filled), isOngoing
        else { return false }
        selection.jump(to: landing.at)
        if let clue = landing.filled { asks.arrived(onFilled: clue.ref, label: clue.spokenName) }
        return true
    }
}

/// What an ask hears for as long as the room stands, whatever is drawn of it.
struct AskListens: ViewModifier {
    let asking: RoomAsking
    let sight: AskSight
    let avatars: AvatarImageCache
    /// The cursor has gone to the clue somebody came for: whatever is over the board goes.
    let onLanding: () -> Void
    @Environment(\.askRoom) private var asks
    @Environment(\.scenePhase) private var scenePhase

    func body(content: Content) -> some View {
        content
            .onChange(of: sight, initial: true) { _, sight in asking.told(sight) }
            .onChange(of: asks.map(ObjectIdentifier.init), initial: true) { asking.meets(asks) }
            // Both, since an ask can come and its clue be filled in between two drawings, which then see no difference.
            .onChange(of: [asking.heard, asking.news]) { asking.catchUp() }
            .onChange(of: asking.isLandingReady, initial: true) { if asking.lands() { onLanding() } }
            .onChange(of: scenePhase) { _, phase in if phase == .background { asking.goesAway() } }
            .onAppear { asking.listen() }
            .onDisappear { asking.leave() }
            .task(id: asking.welcomes) { await asking.refresh() }
            .task(id: asking.pictures) { for url in asking.pictures { avatars.load(url) } }
    }
}
