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
    /// One line over the page, for a press that came to nothing.
    @ObservationIgnored public var say: (_ line: String, _ isFailure: Bool) -> Void = { _, _ in }
    /// The rooms something waits in, each time they are read: a notification of any other is out of date.
    @ObservationIgnored public var onRead: (Set<String>) -> Void = { _ in }
    @ObservationIgnored public var onMuted: (_ gameId: String, _ muted: Bool) -> Void = { _, _ in }

    /// The page is scrolled to its top.
    @ObservationIgnored var isAtTop = true { didSet { if isAtTop, !oldValue { settle() } } }

    @ObservationIgnored private let port: any AskHomePort
    @ObservationIgnored private let clock: () -> TimeInterval
    @ObservationIgnored private let sleep: @MainActor (Double) async throws -> Void
    @ObservationIgnored private var latest: [AskedRoom] = []
    @ObservationIgnored private var tag: String?
    /// The clues the reader has been on in each room, with the latest ask of each: a read that was out as they
    /// left the room still has it.
    @ObservationIgnored private var visits: [String: [ClueName: String]] = [:]
    @ObservationIgnored private var pressedAt: TimeInterval = -.infinity
    @ObservationIgnored private var isHome = false
    @ObservationIgnored private var isFront = false
    @ObservationIgnored private var isSignedIn = false
    @ObservationIgnored private var hasRead = false
    @ObservationIgnored private var reading = 0
    @ObservationIgnored private var looking: Task<Void, Never>?
    @ObservationIgnored private var settling: Task<Void, Never>?

    /// Between two reads while a person looks at home.
    static let every = 30.0
    /// After a finger, before anything moves under it.
    static let stillness = 1.0

    public init(
        port: any AskHomePort, clock: @escaping () -> TimeInterval = { Date().timeIntervalSinceReferenceDate },
        sleep: (@MainActor (Double) async throws -> Void)? = nil
    ) {
        self.port = port
        self.clock = clock
        self.sleep = sleep ?? { try await Task.sleep(for: .seconds($0)) }
    }

    // MARK: - Where the person is

    /// Nobody reads before somebody has signed in, a guest included.
    public func account(isSignedIn: Bool) {
        guard isSignedIn != self.isSignedIn else { return }
        self.isSignedIn = isSignedIn
        if !isSignedIn {
            (rooms, latest, tag, busy, hasRead, visits) = ([], [], nil, [], false, [:])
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
        latest = unvisited(all.rooms)
        onRead(Set(latest.map(\.face.gameId)))
        settle()
        hasRead = true
    }

    /// They have been on a clue in the room, and what was asked about it as it stood filled in is over (A13).
    public func visited(_ clue: ClueName, askedAt: String, in gameId: String) {
        visits[gameId, default: [:]][clue] = askedAt
        rooms = unvisited(rooms)
        latest = unvisited(latest)
    }

    private func unvisited(_ rooms: [AskedRoom]) -> [AskedRoom] {
        rooms.compactMap { room in
            let been = visits[room.face.gameId] ?? [:]
            let left = room.asks.filter { ask in !(been[ask.clue].map(ask.isGone) ?? false) }
            return left.isEmpty ? nil : room.with(left)
        }
    }

    /// What was read is drawn, unless that would move the page under a finger.
    private func settle() {
        settling?.cancel()
        guard rooms != latest else { return }
        let isLookedAt = isHome && isFront && hasRead
        let isStill = clock() - pressedAt >= Self.stillness
        guard isLookedAt, !(isAtTop && isStill) else { return rooms = latest }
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
        await open(room.face.gameId, on: clue)
    }

    /// Pressing a notification, or a card. The same for somebody with a seat and somebody without one.
    public func open(_ gameId: String, on clue: ClueName) async {
        guard busy.insert(gameId).inserted else { return }
        defer { busy.remove(gameId) }
        switch await port.join(gameId) {
        case .success: onOpen(gameId, clue)
        case .failure(let failure): say(AskWords.whyNotIn(failure), true)
        }
        await read()
    }

    // MARK: - Mute (A21)

    public func mute(_ muted: Bool, in gameId: String) async {
        guard await port.mute(muted, in: gameId) else {
            return say(Copy.common.errors.network, true)
        }
        wasMuted(muted, in: gameId)
        onMuted(gameId, muted)
        if muted { say(Copy.asking.mute.muted, false) }
    }

    /// Muted in the room itself.
    public func wasMuted(_ muted: Bool, in gameId: String) {
        // The next read says so too, and is not to be told that nothing changed.
        tag = nil
        rooms = rooms.map { $0.face.gameId == gameId ? $0.muted(muted) : $0 }
        latest = latest.map { $0.face.gameId == gameId ? $0.muted(muted) : $0 }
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
