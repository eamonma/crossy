// Asking, and being asked, in one room (design/solve/ASKING.md). The composition root makes one for each
// room it opens and hands it down, so the solve screen, the room's quiet line and a pressed notification all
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
    /// `POST /games/{id}/asks`.
    func ask(_ userId: String, about clue: ClueName) async -> Result<Void, ArrivalFailure>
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
    /// The reader's own switch for this room. Nil until it is known, and nothing offers to turn it.
    public private(set) var isMuted: Bool?
    /// Where a pressed notification or home's card is to put the cursor (A18).
    public private(set) var landing: ClueName?
    private(set) var book = AskBook()
    private(set) var line = AskLine()

    /// The room's quiet line.
    @ObservationIgnored public var say: (RoomNotice) -> Void = { _ in }
    /// Something of the room's was muted, unmuted or read, for home to have as well.
    @ObservationIgnored public var onMuted: (Bool) -> Void = { _ in }

    /// A guest has no phone that is told, so there is nothing to mute.
    @ObservationIgnored public let hasPhone: Bool
    @ObservationIgnored private let port: any AskPort
    @ObservationIgnored private let clock: () -> TimeInterval
    /// When this app last asked each person (A10).
    @ObservationIgnored private var askedAt: [String: TimeInterval] = [:]
    @ObservationIgnored private var read = 0
    @ObservationIgnored private var arrivedInRead: [AskBook.Ask] = []
    @ObservationIgnored private var lineEnds: Task<Void, Never>?
    /// The line is nobody else's and the board is on the screen (A14).
    @ObservationIgnored private var isLineFree = true

    public init(
        port: any AskPort, hasPhone: Bool = true,
        clock: @escaping () -> TimeInterval = { Date().timeIntervalSinceReferenceDate }
    ) {
        self.port = port
        self.hasPhone = hasPhone
        self.clock = clock
    }

    // MARK: - Asking

    /// One press, one request (A6). What comes of it is one line, the same whatever the person has done (A22).
    public func ask(_ person: RosterMember, about clue: ClueName) async {
        let now = clock()
        let had = askedAt[person.userId]
        askedAt[person.userId] = now
        let label = AskWords.label(clue)
        switch await port.ask(person.userId, about: clue) {
        case .success:
            SolveHaptics.shared.play(.asked)
            say(.asked(name: person.displayName, label: label))
        case .failure(let failure):
            askedAt[person.userId] = had
            let isSoon = had.map { now - $0 < 60 } ?? false
            say(.notAsked(AskWords.refusal(failure, of: person.displayName, label: label, isSoon: isSoon)))
        }
    }

    // MARK: - What waits

    /// After every `welcome` (A15).
    public func refresh() async {
        read += 1
        let mine = read
        arrivedInRead = []
        guard let answer = await port.waiting(), mine == read else { return }
        book.replace(with: answer.asks, since: arrivedInRead)
        isMuted = answer.muted
    }

    /// Somebody asked while the room is open (A14). Answers what a screen reader says, nil when there is
    /// nothing to say.
    func receive(_ notice: AskedNotice, in room: AskContext) -> String? {
        let ask = AskBook.Ask(notice, roster: room.roster)
        arrivedInRead.append(ask)
        book.add(ask)
        guard room.isOngoing, let entry = room.clues.entry(notice.clue),
            !ClueBrowserList.isFilled(entry, filled: room.filled)
        else { return nil }
        let person = RosterMember(asker: ask.by, roster: room.roster)
        line.arrive(entry, by: person, isFree: isLineFree, at: clock())
        timeLine()
        return Copy.asking.askedClue(names: person.displayName, label: entry.spokenName, clue: entry.text)
    }

    /// The puzzle is over: every mark and line goes (A13).
    func end() {
        lineEnds?.cancel()
        line.clear()
        book = AskBook()
    }

    // MARK: - The line

    func freeLine(_ isFree: Bool) {
        isLineFree = isFree
        line.turn(isFree: isFree, at: clock())
        timeLine()
    }

    func lineAction(selection: GridSelection, filled: Set<Int>) -> AskLine.Action {
        line.action(selection: selection, filled: filled, at: clock())
    }

    func pressLine(selection: GridSelection, filled: Set<Int>) -> GridSelection? {
        defer { timeLine() }
        return line.press(selection: selection, filled: filled, at: clock())
    }

    func dismissLine() {
        lineEnds?.cancel()
        line.dismiss()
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

    /// Where the cursor goes, and whether the clue was filled in meanwhile (A19). Nil when nothing waits to
    /// land, or the puzzle has no such clue.
    func takeLanding(clues: ClueBook, filled: Set<Int>) -> (at: GridSelection, filledIn: String?)? {
        guard let clue = landing else { return nil }
        landing = nil
        guard let entry = clues.entry(clue) else { return nil }
        let isFilled = ClueBrowserList.isFilled(entry, filled: filled)
        return (ClueBrowserList.rowTapTarget(entry, filled: filled), isFilled ? entry.spokenName : nil)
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
    static func refusal(_ failure: ArrivalFailure, of name: String, label: String, isSoon: Bool) -> String {
        switch failure.code.flatMap(APIErrorCode.init(rawValue:)) {
        case .rateLimited: return isSoon ? Copy.asking.failed.soon(name: name) : Copy.asking.failed.often
        case .clueFilled: return Copy.asking.failed.filledIn(label: label)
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
