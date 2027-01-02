// Asking, and being asked, in one room (design/solve/ASKING.md). The composition root makes one for each
// room it opens and hands it down, so the solve screen, what the room says and a pressed notification all
// speak to the same one. It asks the server through a port and never says anything of the person asked: a
// `204` is one quiet line, and there is no state between the press and that line (A9, A22).

import CrossyCopy
import CrossyProtocol
import Foundation
import Observation
import SwiftUI

/// The room's routes, answered by the composition root with the REST client and by a test with a stand-in.
public protocol AskPort: Sendable {
    /// `GET /games/{id}/asks`. Nil when nobody could say.
    func waiting() async -> RoomAsks?
    /// `POST /games/{id}/asks`. `filled` is whether the clue is filled in on this app's live board.
    func ask(_ userId: String, about clue: ClueName, filled: Bool?) async -> Result<Void, ArrivalFailure>
    /// `POST /games/{id}/asks/visited`. Whether it arrived.
    func visited(_ clue: ClueName, askedAt: String) async -> Bool
    /// `POST /games/{id}/asks/dismissed`. Whether it arrived.
    func dismissed(_ clue: ClueName, askedAt: String) async -> Bool
    /// `PATCH /games/{id}/asks`. Whether it was written.
    func mute(_ muted: Bool) async -> Bool
}

/// What the room knows as an ask lands.
struct AskContext {
    var clues: ClueBook
    var filled: Set<Int>
    var roster: [RosterMember]
    var isOngoing: Bool
}

@MainActor
@Observable
public final class AskRoomModel {
    /// The reader's crews, as home last had them (`GET /crews`).
    public var crews: [Crew] = []
    /// A guest has no phone that is told, so there is nothing to mute.
    public var hasPhone = true
    /// The reader's own switch for this room. Nil until it is known, and nothing offers to turn it.
    public private(set) var isMuted: Bool?
    /// Where a pressed notification or home's card is to put the cursor (A18).
    public private(set) var landing: ClueName?
    private(set) var book = AskBook()
    private(set) var line = AskLine()

    /// What the room says, in its clue bar.
    @ObservationIgnored public var say: (RoomNotice) -> Void = { _ in }
    /// Something of the room's was muted, unmuted or read, for home to have as well.
    @ObservationIgnored public var onMuted: (Bool) -> Void = { _ in }
    /// The reader has been on a clue asked about as it stood filled in, for home to have as well.
    @ObservationIgnored public var onVisited: (ClueName, _ askedAt: String) -> Void = { _, _ in }
    /// The reader is done with a clue up to an ask, for home to have as well. Nil brings its asks back: Undo,
    /// or a server that did not hear.
    @ObservationIgnored public var onDismissed: (ClueName, _ askedAt: String?) -> Void = { _, _ in }
    /// Whether a clue is filled in on the room's live board. Nil for one it does not have.
    @ObservationIgnored var isFilled: (ClueName) -> Bool? = { _ in nil }

    /// What an ask is felt and heard by.
    @ObservationIgnored var senses = RoomSenses.quiet

    @ObservationIgnored private let port: any AskPort
    @ObservationIgnored private let clock: () -> TimeInterval
    /// When this app last asked each person (A10).
    @ObservationIgnored private var askedAt: [String: TimeInterval] = [:]
    @ObservationIgnored private var read = 0
    @ObservationIgnored private var arrivedInRead: [AskBook.Ask] = []
    @ObservationIgnored private var hasRead = false
    /// The clue the reader's cursor is on.
    @ObservationIgnored private var isOn: ClueName?
    /// The clues they have been on, with the latest ask of each. A read that was out meanwhile still has it.
    @ObservationIgnored private var visits: [ClueName: String] = [:]
    @ObservationIgnored private var unsent: Set<ClueName> = []
    /// The clues they are done with, with the latest ask of each: a read has them until the server does.
    @ObservationIgnored private var dismissals: [ClueName: String] = [:]
    /// The one that Undo still brings back.
    @ObservationIgnored private var held: Held?
    @ObservationIgnored private var notice: RoomNoticeModel?
    /// A clue arrived on and found filled in, until it is known whether it was when it was asked about.
    @ObservationIgnored private var arrivedFilled: (clue: ClueName, label: String)?
    @ObservationIgnored private var lineEnds: Task<Void, Never>?

    private struct Held {
        let clue: ClueName
        let askedAt: String
        /// What was dismissed of the clue before, and still is after Undo.
        let before: String?
        let asks: [AskBook.Ask]
        let line: AskLine.Gone?
    }

    public init(
        port: any AskPort, clock: @escaping () -> TimeInterval = { Date().timeIntervalSinceReferenceDate }
    ) {
        self.port = port
        self.clock = clock
    }

    /// The room's own place, which has the Undo.
    public func stand(in notice: RoomNoticeModel) {
        self.notice = notice
        say = { [weak notice] in notice?.post($0) }
    }

    // MARK: - Asking

    /// One press, one request (A6). What comes of it is one line, the same whatever the person has done (A22).
    public func ask(_ person: RosterMember, about clue: ClueName) async {
        let now = clock()
        let had = askedAt[person.userId]
        askedAt[person.userId] = now
        let label = AskWords.label(clue)
        switch await port.ask(person.userId, about: clue, filled: isFilled(clue)) {
        case .success:
            senses.feel(.asked)
            say(.asked(name: person.displayName, label: label))
        case .failure(let failure):
            askedAt[person.userId] = had
            let isSoon = had.map { now - $0 < 60 } ?? false
            say(.notAsked(AskWords.refusal(failure, of: person.displayName, isSoon: isSoon)))
        }
    }

    // MARK: - What waits

    /// After every `welcome` (A15).
    public func refresh() async {
        read += 1
        let mine = read
        arrivedInRead = []
        for clue in unsent { await send(clue) }
        let answer = await port.waiting()
        guard mine == read else { return }
        defer { sayIfFilledSince() }
        guard let answer else { return arrivedFilled = nil }
        hasRead = true
        let asks = answer.asks.filter { ask in
            !(visits[ask.clue].map(ask.isGone(visited:)) ?? false)
                && !(dismissals[ask.clue].map(ask.isGone(dismissed:)) ?? false)
        }
        book.replace(with: asks, since: arrivedInRead)
        isMuted = answer.muted
    }

    // MARK: - On a clue, and off it (A13)

    /// Where the reader's cursor is. Nil as they leave the room. Going from a clue is what ends an ask about it
    /// that found it filled in.
    func stand(on clue: ClueName?) {
        guard clue != isOn else { return }
        let left = isOn
        isOn = clue
        line.stand(on: clue)
        timeLine()
        guard let left, let time = book.visited(left) else { return }
        arrivedInRead.removeAll { $0.clue == left && $0.wasFilled }
        visits[left] = time
        unsent.insert(left)
        onVisited(left, time)
        // Not the room's to cancel: it may be closing.
        Task { await send(left) }
    }

    private func send(_ clue: ClueName) async {
        guard let time = visits[clue], await port.visited(clue, askedAt: time), visits[clue] == time else { return }
        unsent.remove(clue)
    }

    /// Somebody asked while the room is open (A14). Answers what a screen reader says, nil when there is
    /// nothing to say.
    func receive(_ notice: AskedNotice, in room: AskContext) -> String? {
        let ask = AskBook.Ask(notice, roster: room.roster)
        arrivedInRead.append(ask)
        book.add(ask)
        guard room.isOngoing, let entry = room.clues.entry(notice.clue),
            notice.wasFilled || !ClueBrowserList.isFilled(entry, filled: room.filled)
        else { return nil }
        let person = RosterMember(asker: ask.by, roster: room.roster)
        line.arrive(entry, by: [person])
        timeLine()
        return Copy.asking.askedClue(names: person.displayName, label: entry.spokenName, clue: entry.text)
    }

    /// The puzzle is over: every mark and line goes (A13).
    func end() {
        lineEnds?.cancel()
        sendDismissed()
        line.clear()
        book = AskBook()
    }

    // MARK: - Dismissing (A26)

    /// Done with a clue, answered or not. It is gone from everywhere at once, and the server hears once the
    /// line with Undo has gone.
    func dismiss(_ clue: ClueName) {
        sendDismissed()
        let asks = book.dismiss(clue)
        let gone = line.dismiss(clue)
        timeLine()
        guard let time = asks.first?.time else { return }
        arrivedInRead.removeAll { $0.clue == clue }
        held = Held(clue: clue, askedAt: time, before: dismissals[clue], asks: asks, line: gone)
        dismissals[clue] = time
        onDismissed(clue, time)
        guard let notice else { return sendDismissed() }
        notice.post(
            .askDismissed(label: AskWords.label(clue)), undo: { [weak self] in self?.bringBack() },
            // The room's own to finish, though its screen may have gone.
            gone: { self.commitDismissed(clue, askedAt: time) })
    }

    /// Undo: everything as it was.
    private func bringBack() {
        guard let held else { return }
        self.held = nil
        dismissals[held.clue] = held.before
        for ask in held.asks.reversed() { book.add(ask) }
        line.restore(held.line)
        timeLine()
        onDismissed(held.clue, held.before)
    }

    /// The app goes out of sight and may not be back, or the puzzle is over: nothing is left to undo.
    func sendDismissed() {
        guard let held else { return }
        guard let notice else { return commitDismissed(held.clue, askedAt: held.askedAt) }
        notice.dismiss()
    }

    /// The room is left. What was dismissed in it can still be undone, by whoever comes back in time.
    func leave() { stand(on: nil) }

    private func commitDismissed(_ clue: ClueName, askedAt: String) {
        guard held?.clue == clue, held?.askedAt == askedAt else { return }
        held = nil
        Task {
            guard await !port.dismissed(clue, askedAt: askedAt), dismissals[clue] == askedAt else { return }
            // Nobody heard, so the ask is simply still there, and nothing says so.
            dismissals[clue] = nil
            onDismissed(clue, nil)
        }
    }

    /// Dismissed on home, a moment before the room was opened.
    public func hold(dismissed clues: [ClueName: String]) { dismissals.merge(clues) { $1 } }

    /// The server did not hear of that one, so it is there at the next read.
    public func release(dismissed clue: ClueName) { dismissals[clue] = nil }

    /// Undone, or not heard, by this room as it was before the reader left it and came back.
    public func follow(_ clue: ClueName, dismissedAt askedAt: String?) async {
        dismissals[clue] = askedAt
        await refresh()
    }

    // MARK: - The line

    func freeLine(_ isFree: Bool) {
        line.see(isFree)
        timeLine()
    }

    /// A key, or a press on the board (A25, A27).
    func act() {
        line.act(on: isOn)
        timeLine()
    }

    func openLine() { line.open() }

    /// The marks as they stand on the board.
    func keepLine(_ marks: [String: AskMark]) {
        line.keep(marks)
        timeLine()
    }

    func lineAction(selection: GridSelection, filled: Set<Int>) -> AskLine.Action {
        line.action(selection: selection, filled: filled, at: clock())
    }

    func pressLine(selection: GridSelection, filled: Set<Int>) -> GridSelection? {
        defer { timeLine() }
        return line.press(selection: selection, filled: filled, at: clock())
    }

    private func timeLine() {
        lineEnds?.cancel()
        guard let ends = line.ends else { return }
        lineEnds = Task { [weak self] in
            guard let wait = self.map({ ends - $0.clock() }) else { return }
            try? await Task.sleep(for: .seconds(max(0, wait) + 0.02))
            guard !Task.isCancelled, let self else { return }
            line.expire(at: clock())
        }
    }

    // MARK: - Arriving on a clue

    /// The app pressed its way here by an ask (A18). The room puts the cursor there once it has a board.
    public func land(on clue: ClueName) { landing = clue }

    /// Where the cursor goes, and the clue where it is filled in. Nil when nothing waits to
    /// land, or the puzzle has no such clue.
    func takeLanding(clues: ClueBook, filled: Set<Int>) -> (at: GridSelection, filled: ClueEntry?)? {
        guard let clue = landing else { return nil }
        landing = nil
        guard let entry = clues.entry(clue) else { return nil }
        let isFilled = ClueBrowserList.isFilled(entry, filled: filled)
        return (ClueBrowserList.rowTapTarget(entry, filled: filled), isFilled ? entry : nil)
    }

    /// They came by an ask and the clue is filled in. That is said only of one filled in since (A19), which
    /// the room's own read knows.
    func arrived(onFilled clue: ClueName, label: String) {
        arrivedFilled = (clue, label)
        if hasRead { sayIfFilledSince() }
    }

    private func sayIfFilledSince() {
        guard let (clue, label) = arrivedFilled else { return }
        arrivedFilled = nil
        guard visits[clue] == nil, !book.waitsFilled(clue) else { return }
        say(.clueFilledIn(label: label))
    }

    // MARK: - Mute

    /// The switch moves with the finger, and back if it was not written.
    public func mute(_ muted: Bool) async {
        guard let was = isMuted, was != muted else { return }
        isMuted = muted
        if await port.mute(muted) {
            onMuted(muted)
        } else if isMuted == muted {
            isMuted = was
        }
    }

    /// Muted from home or from a notification.
    public func wasMuted(_ muted: Bool) { isMuted = muted }
}

extension AskWords {
    /// Why nobody was asked (A10). None of them says anything of the person but that they cannot be asked.
    static func refusal(_ failure: ArrivalFailure, of name: String, isSoon: Bool) -> String {
        switch failure.code.flatMap(APIErrorCode.init(rawValue:)) {
        case .rateLimited: return isSoon ? Copy.asking.failed.soon(name: name) : Copy.asking.failed.often
        case .cannotAsk: return Copy.asking.failed.person(name: name)
        default: return failure.code == nil ? Copy.common.errors.network : Copy.common.errors.unknown
        }
    }
}

private struct AskRoomKey: EnvironmentKey {
    static let defaultValue: AskRoomModel? = nil
}

extension EnvironmentValues {
    /// Asking in the room on the screen. Nil where a clue is held for nothing: the offline room, a rig.
    public var askRoom: AskRoomModel? {
        get { self[AskRoomKey.self] }
        set { self[AskRoomKey.self] = newValue }
    }
}
