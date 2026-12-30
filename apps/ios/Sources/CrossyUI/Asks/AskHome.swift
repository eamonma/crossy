// Being asked, on home (design/solve/ASKING.md A18 to A21): the one read, `GET /asks`, while a person looks
// at home, the way into a room by an ask, and muting a room. A card that arrives waits for the page to be at
// its top with no finger on it, as an invitation's does.

import CrossyCopy
import CrossyProtocol
import Foundation
import Observation

/// `GET /asks`: what waits with its tag, or that nothing changed.
public enum AsksAnswer: Equatable, Sendable {
    case asks(Asks, tag: String?)
    case unchanged
}

public protocol AskHomePort: Sendable {
    /// Nil when nobody could say.
    func asks(tag: String?) async -> AsksAnswer?
    /// `POST /games/{id}/asks/join`.
    func join(_ gameId: String) async -> Result<Void, ArrivalFailure>
    func mute(_ muted: Bool, in gameId: String) async -> Bool
    /// `POST /games/{id}/asks/dismissed`. Whether it arrived.
    func dismissed(_ clue: ClueName, askedAt: String, in gameId: String) async -> Bool
}

@MainActor
@Observable
public final class AskHomeModel {
    /// As drawn, the room asked in last first.
    public private(set) var rooms: [AskedRoom] = []
    /// The rooms with a press out.
    private(set) var busy: Set<String> = []

    /// Into a room, on a clue.
    @ObservationIgnored public var onOpen: (_ gameId: String, _ clue: ClueName) -> Void = { _, _ in }
    /// Where what a press came to is said: on the note itself. Somebody who pressed a notification pressed nothing
    /// on the page, and is told in its heading.
    @ObservationIgnored let places: Places
    /// The rooms something waits in, each time they are read: a notification of any other is out of date.
    @ObservationIgnored public var onRead: (Set<String>) -> Void = { _ in }
    @ObservationIgnored public var onMuted: (_ gameId: String, _ muted: Bool) -> Void = { _, _ in }
    /// The server did not hear that a clue was dismissed, for the room that is open to have as well.
    @ObservationIgnored public var onUnheard: (_ gameId: String, _ clue: ClueName) -> Void = { _, _ in }

    /// The page is scrolled to its top.
    @ObservationIgnored var isAtTop = true { didSet { if isAtTop, !oldValue { settle() } } }

    @ObservationIgnored private let port: any AskHomePort
    @ObservationIgnored private let clock: () -> TimeInterval
    @ObservationIgnored private let sleep: @MainActor (Double) async throws -> Void
    /// As it was last read.
    @ObservationIgnored private var listed: [AskedRoom] = []
    /// What is to be drawn of it, and is once nothing moves under a finger.
    private var latest: [AskedRoom] { standing(listed) }
    @ObservationIgnored private var tag: String?
    /// The clues the reader has been on in each room, with the latest ask of each: a read that was out as they
    /// left the room still has it.
    @ObservationIgnored private var visits: [String: [ClueName: String]] = [:]
    /// The clues they are done with in each room, with the latest ask of each: a read has them until the server
    /// does.
    @ObservationIgnored private var dismissed: [String: [ClueName: String]] = [:]
    /// The rooms that Undo still brings back, each on its own, and what was dismissed of each before.
    @ObservationIgnored private var held: [String: Held] = [:]
    @ObservationIgnored private var pressedAt: TimeInterval = -.infinity
    @ObservationIgnored private var isHome = false
    @ObservationIgnored private var isFront = false
    @ObservationIgnored private var isSignedIn = false
    @ObservationIgnored private var hasRead = false
    @ObservationIgnored private var reading = 0
    @ObservationIgnored private var looking: Task<Void, Never>?
    @ObservationIgnored private var settling: Task<Void, Never>?

    private struct Held {
        let clues: [ClueName: String]
        let before: [ClueName: String]
    }

    /// Between two reads while a person looks at home.
    static let every = 30.0
    /// After a finger, before anything moves under it.
    static let stillness = 1.0

    public init(
        port: any AskHomePort, places: Places = Places(), clock: @escaping () -> TimeInterval = { Date().timeIntervalSinceReferenceDate },
        sleep: (@MainActor (Double) async throws -> Void)? = nil
    ) {
        self.port = port
        self.places = places
        self.clock = clock
        self.sleep = sleep ?? { try await Task.sleep(for: .seconds($0)) }
    }

    // MARK: - Where the person is

    /// Nobody reads before somebody has signed in, a guest included.
    public func account(isSignedIn: Bool) {
        guard isSignedIn != self.isSignedIn else { return }
        self.isSignedIn = isSignedIn
        if !isSignedIn {
            (rooms, listed, tag, busy, hasRead, visits) = ([], [], nil, [], false, [:])
            let before = held.keys
            (held, dismissed) = ([:], [:])
            for gameId in before { places.finish(.note(gameId)) }
            reading += 1
        }
        look()
    }

    public func stand(atHome isHome: Bool) {
        guard isHome != self.isHome else { return }
        self.isHome = isHome
        look()
    }

    public func inFront(_ isFront: Bool) {
        guard isFront != self.isFront else { return }
        self.isFront = isFront
        // It may not be back, so nothing is left to undo.
        if !isFront { sendDismissed() }
        look()
    }

    /// A hand is on the page. Only when, never what.
    func pressed() { pressedAt = clock() }

    /// Read now and every 30 seconds, for as long as home is looked at.
    private func look() {
        looking?.cancel()
        guard isHome, isFront, isSignedIn else { return settle() }
        looking = Task { [weak self, sleep] in
            while !Task.isCancelled {
                await self?.read()
                guard (try? await sleep(Self.every)) != nil else { return }
            }
        }
    }

    public func read() async {
        guard isSignedIn else { return }
        reading += 1
        let mine = reading
        guard let answer = await port.asks(tag: tag), mine == reading, case .asks(let all, let tag) = answer
        else { return }
        self.tag = tag
        listed = all.rooms
        onRead(Set(latest.map(\.face.gameId)))
        settle()
        hasRead = true
    }

    /// They have been on a clue in the room, and what was asked about it as it stood filled in is over (A13).
    public func visited(_ clue: ClueName, askedAt: String, in gameId: String) {
        visits[gameId, default: [:]][clue] = askedAt
        rooms = standing(rooms)
    }

    /// Without what the reader has been to or is done with.
    private func standing(_ rooms: [AskedRoom]) -> [AskedRoom] {
        rooms.compactMap { room in
            let been = visits[room.face.gameId] ?? [:]
            let done = dismissed[room.face.gameId] ?? [:]
            let left = room.asks.filter { ask in
                !(been[ask.clue].map(ask.isGone(visited:)) ?? false)
                    && !(done[ask.clue].map(ask.isGone(dismissed:)) ?? false)
            }
            return left.isEmpty ? nil : room.with(left)
        }
    }

    /// What was read is drawn, unless that would move the page under a finger.
    private func settle() {
        settling?.cancel()
        let next = latest
        guard rooms != next else { return }
        let isLookedAt = isHome && isFront && hasRead
        let isStill = clock() - pressedAt >= Self.stillness
        guard isLookedAt, !(isAtTop && isStill) else { return rooms = next }
        guard isAtTop else { return }
        settling = Task { [weak self, sleep] in
            guard (try? await sleep(Self.stillness)) != nil, !Task.isCancelled else { return }
            self?.settle()
        }
    }

    // MARK: - Into a room (A18, A19)

    /// A card's line, on its newest clue.
    func press(_ room: AskedRoom) async {
        guard let clue = room.asks.first?.clue else { return }
        await open(room.face.gameId, on: clue, from: .note(room.face.gameId))
    }

    /// Pressing a notification. The same for somebody with a seat and somebody without one.
    public func open(_ gameId: String, on clue: ClueName) async { await open(gameId, on: clue, from: .heading) }

    private func open(_ gameId: String, on clue: ClueName, from pressed: Place) async {
        guard busy.insert(gameId).inserted else { return }
        defer { busy.remove(gameId) }
        switch await port.join(gameId) {
        case .success: onOpen(gameId, clue)
        case .failure(let failure): places.post(AskWords.whyNotIn(failure), at: pressed, isFailure: true)
        }
        await read()
    }

    // MARK: - Dismissing (A26)

    /// Done with everything that waits in a room. It is gone at once, and the server hears once Undo has. Several
    /// notes have an Undo each, wherever the person goes meanwhile.
    func dismiss(_ room: AskedRoom) {
        let gameId = room.face.gameId
        // One that came meanwhile: what was dismissed before it is done.
        places.finish(.note(gameId))
        let before = dismissed[gameId] ?? [:]
        let clues = AskDismissal.latest(room.asks)
        guard !clues.isEmpty else { return }
        held[gameId] = Held(clues: clues, before: before)
        dismissed[gameId] = before.merging(clues) { $1 }
        rooms = standing(rooms)
        places.post(
            AskWords.dismissed(Array(clues.keys)), at: .note(gameId), leavesRoom: true,
            undo: { [weak self] in self?.bringBack(gameId) }, gone: { [weak self] in self?.commitDismissed(gameId) })
    }

    private func bringBack(_ gameId: String) {
        guard let held = held.removeValue(forKey: gameId) else { return }
        dismissed[gameId] = held.before
        rooms = latest
    }

    private func sendDismissed() { for gameId in Array(held.keys) { places.finish(.note(gameId)) } }

    private func commitDismissed(_ gameId: String) {
        guard let held = held.removeValue(forKey: gameId) else { return }
        for (clue, time) in held.clues {
            Task {
                guard await !port.dismissed(clue, askedAt: time, in: gameId),
                    dismissed[gameId]?[clue] == time
                else { return }
                // Nobody heard, so the ask is simply still there, and nothing says so.
                releaseDismissed(clue, in: gameId)
                onUnheard(gameId, clue)
            }
        }
    }

    /// The clues they are done with in a room, for the room as it opens.
    public func dismissals(in gameId: String) -> [ClueName: String] { dismissed[gameId] ?? [:] }

    /// Dismissed in the room itself.
    public func holdDismissed(_ clue: ClueName, askedAt: String, in gameId: String) {
        dismissed[gameId, default: [:]][clue] = askedAt
        rooms = standing(rooms)
        settle()
    }

    /// Undone there, or a server that did not hear.
    public func releaseDismissed(_ clue: ClueName, in gameId: String) {
        dismissed[gameId]?[clue] = nil
        settle()
    }

    // MARK: - Mute (A21)

    public func mute(_ muted: Bool, in gameId: String) async {
        guard await port.mute(muted, in: gameId) else {
            return places.post(Copy.common.errors.network, at: .note(gameId), isFailure: true)
        }
        wasMuted(muted, in: gameId)
        onMuted(gameId, muted)
        if muted { places.post(Copy.asking.mute.muted, at: .note(gameId)) }
    }

    /// Muted in the room itself.
    public func wasMuted(_ muted: Bool, in gameId: String) {
        // The next read says so too, and is not to be told that nothing changed.
        tag = nil
        rooms = rooms.map { $0.face.gameId == gameId ? $0.muted(muted) : $0 }
        listed = listed.map { $0.face.gameId == gameId ? $0.muted(muted) : $0 }
    }
}

extension AskedRoom {
    func muted(_ muted: Bool) -> AskedRoom {
        AskedRoom(face: face, name: name, inRoom: inRoom, muted: muted, asks: asks)
    }

    fileprivate func with(_ asks: [ClueAsk]) -> AskedRoom {
        AskedRoom(face: face, name: name, inRoom: inRoom, muted: muted, asks: asks)
    }

    /// Whoever asked, the latest first, each once.
    var people: [RosterMember] {
        var seen: Set<String> = []
        return asks.filter { seen.insert($0.by.userId).inserted }.map { RosterMember(asker: $0.by, roster: []) }
    }

    /// `asking.asked` for one clue, `asking.home.many` for more (A20).
    var line: String {
        let names = AskWords.names(people)
        let clues = Set(asks.map(\.clue))
        guard clues.count == 1, let clue = clues.first else {
            return Copy.asking.home.many(names: names, count: clues.count)
        }
        return Copy.asking.asked(names: names, label: AskWords.label(clue))
    }

    /// The clue's own words, where there is one clue.
    var words: String? {
        guard Set(asks.map(\.clue)).count == 1, let text = asks.first?.text, !text.isEmpty else { return nil }
        return text
    }

    var called: String {
        if let name, !name.isEmpty { return name }
        return CrewWords.puzzle(face)
    }
}

extension AskWords {
    /// Why a press led nowhere (A19).
    static func whyNotIn(_ failure: ArrivalFailure) -> String {
        switch failure.code.flatMap(APIErrorCode.init(rawValue:)) {
        case .askEnded: return Copy.asking.ended
        case .denied: return Copy.common.removedByHost
        default: return failure.code == nil ? Copy.common.errors.network : Copy.common.errors.unknown
        }
    }
}

/// What home draws of the asks beside its rooms (A20).
struct AskedOnHome: Equatable {
    /// The rooms with a card of their own on the shelf, which says it.
    let onCards: [String: AskedRoom]
    /// The rest: rooms the reader is not in, and any of theirs too far down to be on the page yet.
    let own: [AskedRoom]

    /// `shelf` is nil until the rooms have been read: a card for a room that is about to have its own would
    /// come and go.
    init(_ rooms: [AskedRoom], shelf: Set<String>?) {
        var onCards: [String: AskedRoom] = [:]
        var own: [AskedRoom] = []
        for room in rooms {
            let gameId = room.face.gameId
            if shelf?.contains(gameId) == true {
                onCards[gameId] = room
            } else if !room.inRoom || shelf != nil {
                own.append(room)
            }
        }
        self.onCards = onCards
        self.own = own
    }
}
