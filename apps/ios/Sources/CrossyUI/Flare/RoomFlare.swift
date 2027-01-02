// Calling the room, and being called (PROTOCOL.md section 9; design/solve/FLARE.md), all of it: what this phone shows
// of a call (FlareBook), the board stepping back for it (BoardDuck), this person's own key (FlareCall), and what of it
// is felt and said aloud. It hears the store, FlareLayer and BarTile draw it in the bar, and the rest of the room asks
// for its footprint and nothing else.

import CrossyProtocol
import CrossyStore
import Foundation
import Observation
import SwiftUI

/// What the rest of the room has to know of a call.
struct FlareFootprint {
    /// Somebody's call is on this phone, whole or small, or the way back from it.
    var isStanding = false
    /// It is to be read in the clue bar. Whether it has the words is ClueBarWords' to say.
    var hasWords = false
    /// What is on the board of it.
    var marks: FlareBoard?
    var duck = BoardDuck()
    /// How far the stickers step back with the board.
    var stickerDim = 0.0
}

/// The room as a call finds it.
struct FlareSight: Equatable {
    var puzzle: GridPuzzle
    var clues: ClueBook
    /// The board is on the screen, with nothing over it (F16).
    var isInSight = true
    /// People can be asked about a clue here, so whoever is away is offered with the words (ASKING.md A8).
    var canAsk = false
    /// Evidence only (RoomChromeModel.duckHoldOverride).
    var duckHold: TimeInterval?
}

@MainActor
@Observable
final class RoomFlare {
    private var book = FlareBook()
    private var duck = BoardDuck()
    private var stickerDim = 0.0
    private var call = FlareCall()
    /// What is drawn is read off the clock, so whatever reads that reads this too: it changes as time has changed
    /// something.
    private var tick = 0
    /// Less motion: the board does not step back, and fades are short (F17).
    var isStill = false
    /// The key has called, and not a clue's menu: the fan it stands in closes.
    @ObservationIgnored var onKeyCalled: () -> Void = {}

    @ObservationIgnored private let store: GameStore
    @ObservationIgnored private let selection: SelectionModel
    @ObservationIgnored private let notice: RoomNoticeModel
    @ObservationIgnored private let senses: RoomSenses
    @ObservationIgnored private let sleep: @MainActor (Duration) async throws -> Void
    @ObservationIgnored private let now: () -> Date
    @ObservationIgnored private var sight: FlareSight?
    @ObservationIgnored private var waking: Task<Void, Never>?
    @ObservationIgnored private var recovering: Task<Void, Never>?
    @ObservationIgnored private var holding: Task<Void, Never>?

    /// An edge is looked at just after it, so that it has been passed.
    private static let past = 0.02

    init(
        store: GameStore, selection: SelectionModel, notice: RoomNoticeModel, senses: RoomSenses = .quiet,
        sleep: (@MainActor (Duration) async throws -> Void)? = nil, now: @escaping () -> Date = { .now }
    ) {
        (self.store, self.selection, self.notice, self.senses, self.now) = (store, selection, notice, senses, now)
        self.sleep = sleep ?? { try await Task.sleep(for: $0) }
    }

    private var time: TimeInterval { now().timeIntervalSinceReferenceDate }

    /// The line and the marks come and go with this (F10, F17).
    var fade: Animation { .easeOut(duration: isStill ? FlareBook.reducedFadeSeconds : FlareBook.fadeSeconds) }

    // MARK: - For the rest of the room

    var footprint: FlareFootprint {
        _ = tick
        return FlareFootprint(
            isStanding: isStanding, hasWords: whole != nil,
            marks: FlareBoard.make(book, viewerCell: selection.selection.cell, reduceMotion: isStill), duck: duck,
            stickerDim: stickerDim)
    }

    /// The person did something in the room, and has the clue back (ASKING.md A27).
    func personActed() {
        if book.isWhole { withAnimation(fade) { book.act() } }
    }

    /// Who may call (F2): a host or a solver, while the puzzle is being solved.
    var isOffered: Bool { FlareCall.isOffered(isSeated: store.isSeated, status: RoomStatus(store.status)) }

    /// The key has called, or a clue's menu has, and neither calls again yet (F5).
    var isResting: Bool {
        _ = tick
        return call.isResting(at: time)
    }

    // MARK: - For its own views

    private var isStanding: Bool { book.isLive(at: time, reduceMotion: isStill) }

    /// The line's words now, or nil with no call standing.
    var line: FlareLine? {
        _ = tick
        guard let showing = book.showing, isStanding else { return nil }
        return FlareLine.make(showing, action: action, clues: sight?.clues ?? .empty)
    }

    /// The line while it is to have the clue's place (F10): until the first press, and nowhere the reader is already.
    var whole: FlareLine? { book.isWhole && action != .none ? line : nil }

    /// The line goes with the marks, as they begin to fade.
    var isLeaving: Bool {
        _ = tick
        guard let showing = book.showing else { return false }
        return time >= showing.heldFrom + FlareBook.holdSeconds && (book.backEnd ?? -.infinity) <= time
    }

    private var action: FlareLineAction { book.lineAction(selection: selection.selection, at: time) }

    /// What is small at the bar's end of a call, or of having gone to one (F10, F12).
    func tile(slot: CGRect, type: SlotTypeScale) -> BarTile? {
        guard let line else { return nil }
        if case .back(let left) = line.action {
            return .back(to: left, clues: sight?.clues ?? .empty, slot: slot, type: type)
        }
        guard whole == nil, book.showing?.went == nil else { return nil }
        return BarTile(
            .people(line.callers.reversed().map { store.member($0.userId) }), tag: line.tag,
            label: line.actionLabel ?? line.announcement, leads: line.action != .none, slot: slot, type: type)
    }

    /// The key's face, or nil for whoever has no key (F2).
    func face(on ground: GridGround, fill: Double?) -> FlareCallFace? {
        guard isOffered, let me = store.selfUserId else { return nil }
        let person = store.participants.first { $0.userId == me }
        return FlareCallFace(
            color: ground.rosterColor(GridPresence.rosterColor(wireColor: person?.color ?? "", userId: me)),
            initial: PersonName.initial(of: person?.displayName ?? ""), holding: call.heldSince != nil,
            resting: isResting, fillOverride: fill)
    }

    // MARK: - Hearing

    /// From now on this hears every call, and nothing else may: the store tells one listener.
    func listen() {
        store.onFlare = { [weak self] in self?.called($0) }
        look()
    }

    /// The reader is out of the room.
    func leave() {
        waking?.cancel()
        letGo()
    }

    /// The room is another from here on. What covers the board ends a call on this phone (F16).
    func told(_ sight: FlareSight) {
        self.sight = sight
        if !sight.isInSight { dismiss() }
    }

    /// What a call, and a hold on the key, need of the room.
    struct Standing: Equatable {
        let isOffered: Bool
        let isOngoing: Bool
    }

    var standing: Standing { Standing(isOffered: isOffered, isOngoing: store.status == .ongoing) }

    /// The key has gone from under a finger (F2), or the game is over and has no call left on it (F10).
    func catchUp() {
        if !standing.isOffered { letGo() }
        if !standing.isOngoing { dismiss() }
    }

    private func called(_ said: FlareNotice) {
        guard let sight else { return }
        let at = time
        var next = book
        let receipt = next.receive(
            userId: said.userId, cell: said.cell, isAcross: said.direction == .across, context: context(sight), at: at)
        switch receipt {
        case .ignored:
            return
        case .shown:
            withAnimation(fade) { book = next }
            stepBack(hold: sight.duckHold, at: at)
            speak()
        case .joined(let namesChanged):
            book = next
            if namesChanged { speak() }
        }
        look()
    }

    private func context(_ sight: FlareSight) -> FlareContext {
        FlareContext(
            selfUserId: store.selfUserId, puzzle: sight.puzzle, clues: sight.clues,
            members: Dictionary(
                store.participants.map {
                    ($0.userId, FlareMember(name: $0.displayName, wireColor: $0.color, avatarUrl: $0.avatarUrl))
                }, uniquingKeysWith: { first, _ in first }),
            boardOnScreen: sight.isInSight, ongoing: store.status == .ongoing)
    }

    /// Once for a call, and once more for a new name in it (F18).
    private func speak() {
        if let showing = book.showing { senses.say(FlareLine.make(showing, action: .none).announcement) }
    }

    /// The board round the call steps back for a breath, and the stickers with it (F9).
    private func stepBack(hold: TimeInterval?, at: TimeInterval) {
        guard let showing = book.showing else { return }
        let usual = BoardDuck.Shape.standard
        let shape = BoardDuck.Shape(down: usual.down, hold: hold ?? usual.hold, back: usual.back)
        duck.request(forward: showing.forward, at: at, shape: shape, reduceMotion: isStill)
        guard !isStill else { return }
        stickerDim = BoardDuck.depth
        recovering?.cancel()
        recovering = Task { [weak self, sleep] in
            guard (try? await sleep(.seconds(shape.down + shape.hold))) != nil, !Task.isCancelled else { return }
            self?.stickerDim = 0
        }
    }

    // MARK: - Going there, and back (F12)

    /// The line, or what is left of it, was pressed. Answers what that did.
    func press() -> FlareLineAction {
        let did = action
        switch did {
        case .go:
            // Exactly as if the reader had put the cursor there.
            if let there = book.go(from: selection.selection, at: time) { selection.jump(to: there) }
        case .back:
            if let left = book.back(at: time) {
                withAnimation(fade) { selection.jump(to: left) }
                standUp()
            }
        case .none:
            break
        }
        look()
        return did
    }

    /// The line and the marks go, on this phone only, and at once where the game is over.
    func dismiss() {
        guard book.showing != nil || duck.current != nil else { return }
        withAnimation(store.status == .ongoing ? fade : nil) { book.dismiss() }
        standUp()
        look()
    }

    /// The board is back at once.
    private func standUp() {
        duck.clear()
        recovering?.cancel()
        stickerDim = 0
    }

    // MARK: - The clock

    /// Something has changed, or its time has come: what is over goes, what is drawn is read again, and the clock wakes
    /// for what is next. All of it is by one reading of the time. By two, an end that came between them would be not yet
    /// to the first and past to the second, and the marks would stay on the board for good.
    private func look() {
        let at = time
        if book.showing != nil { withAnimation(fade) { book.expire(at: at, reduceMotion: isStill) } }
        duck.expire(at: at)
        tick &+= 1
        wake(after: at)
    }

    /// Wakes at the next edge: the fade, the end, the way back closing, the board being back, the key's rest.
    private func wake(after at: TimeInterval) {
        waking?.cancel()
        let edges = [
            book.nextBoundary(after: at, reduceMotion: isStill), duck.current.map { $0.startedAt + $0.shape.total },
            call.restingUntil,
        ]
        guard let next = edges.compactMap({ $0 }).filter({ $0 > at }).min() else { return }
        waking = Task { [weak self, sleep] in
            guard (try? await sleep(.seconds(next - at + Self.past))) != nil, !Task.isCancelled else { return }
            self?.look()
        }
    }

    // MARK: - Calling (F1 to F5)

    /// A finger is on the key, and calls once it has been there for half a second.
    func keyDown() {
        call.holdBegan(at: time)
        guard call.heldSince != nil else { return }
        holding?.cancel()
        holding = Task { [weak self, sleep] in
            guard (try? await sleep(.seconds(FlareCall.holdSeconds))) != nil, !Task.isCancelled, let self else { return }
            if call.holdTicked(at: time) == .send { keyCalls() }
        }
    }

    /// The finger is up, or slid off the key. A slide only ends the hold; a tap says how it is done (F3).
    func keyUp(fromSlide: Bool) {
        guard !fromSlide else { return letGo() }
        holding?.cancel()
        switch call.holdEnded(at: time) {
        case .send: keyCalls()
        case .hint: notice.post(.flareHoldHint)
        case .none: break
        }
    }

    /// VoiceOver, Switch Control or Voice Control: pressing it is deliberate already.
    func keyActivated() { if call.activate(at: time) == .send { keyCalls() } }

    /// Everybody, from a clue's menu (ASKING.md A7).
    func callEveryone(to there: GridSelection) { if call.activate(at: time) == .send { send(there) } }

    private func letGo() {
        holding?.cancel()
        call.cancel()
    }

    private func keyCalls() {
        guard let sight else { return }
        onKeyCalled()
        send(FlareCall.target(selection: selection.selection, puzzle: sight.puzzle, clues: sight.clues))
    }

    /// Nothing moves here. The line that says the room was called has the faces of whoever is away (A8).
    private func send(_ there: GridSelection) {
        guard let sight else { return }
        store.flare(cell: there.cell, direction: there.isAcross ? .across : .down)
        senses.feel(.flareSent)
        let word = FlareWord.through(
            cell: there.cell, isAcross: there.isAcross, puzzle: sight.puzzle, clues: sight.clues)
        let away = AskPeople.away(
            roster: store.participants.map { RosterMember($0) }, departed: store.departed, selfUserId: store.selfUserId)
        if let clue = word.clue, sight.canAsk, !away.isEmpty {
            notice.post(.roomCalled(label: word.spokenName, clue: clue.ref, away: away))
        } else {
            notice.post(.flareSent(label: word.spokenName))
        }
        look()
    }
}

/// What a call hears for as long as the room stands, whatever is drawn of it.
struct FlareListens: ViewModifier {
    let flare: RoomFlare
    let sight: FlareSight
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    func body(content: Content) -> some View {
        content
            .onChange(of: reduceMotion, initial: true) { _, isStill in flare.isStill = isStill }
            .onChange(of: sight, initial: true) { _, sight in flare.told(sight) }
            .onChange(of: flare.standing) { flare.catchUp() }
            .onAppear { flare.listen() }
            .onDisappear { flare.leave() }
    }
}
