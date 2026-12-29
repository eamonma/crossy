import CrossyCopy
import CrossyDesign
import CrossyProtocol
import Foundation

@testable import CrossyUI

/// A room to ask in: three by three, with 1 Across, 4 Across and 5 Across over 1 Down, 2 Down and 3 Down.
enum AskSample {
    static let puzzle = GridPuzzle(rows: 3, cols: 3, blocks: [])

    static let clues = ClueBook(
        across: [
            ClueEntry(number: 1, text: "Sharp turn", cells: [0, 1, 2], isAcross: true),
            ClueEntry(number: 4, text: "Cat's cry", cells: [3, 4, 5], isAcross: true),
            ClueEntry(number: 5, text: "Not at home", cells: [6, 7, 8], isAcross: true),
        ],
        down: [
            ClueEntry(number: 1, text: "It may be bent", cells: [0, 3, 6], isAcross: false),
            ClueEntry(number: 2, text: "Tea, in Tours", cells: [1, 4, 7], isAcross: false),
            ClueEntry(number: 3, text: "Long story", cells: [2, 5, 8], isAcross: false),
        ])

    static func member(
        _ id: String, _ name: String? = nil, connected: Bool = false, isSpectator: Bool = false, slot: Int = 0
    ) -> RosterMember {
        RosterMember(
            userId: id, displayName: name ?? id, wireColor: IdentityRoster.wire(slot: slot), avatarUrl: nil,
            isHost: false, isSpectator: isSpectator, connected: connected)
    }

    static func person(_ id: String, joined: Bool = true, asked: Bool = false) -> CrewPerson {
        CrewPerson(
            userId: id, name: id, avatarUrl: nil, slot: 3, joinedAt: joined ? "2026-12-01T10:00:00Z" : nil,
            asked: asked)
    }

    static func crew(_ id: String, _ people: [CrewPerson]) -> Crew {
        Crew(
            brief: CrewBrief(crewId: id, name: nil, people: people), madeBy: "me", canRemove: "me",
            you: .init(invitations: .on, asked: []), on: [], lastSolvedAt: nil)
    }

    static func ask(
        _ number: Int, _ direction: Direction, by: String, name: String? = "Greg Olsen", at second: Int = 0,
        wasFilled: Bool = false
    ) -> ClueAsk {
        ClueAsk(
            clue: ClueName(number: number, direction: direction), text: "",
            by: Asker(userId: by, name: name, avatarUrl: nil, slot: 4), askedAt: time(second),
            wasFilled: wasFilled)
    }

    static func room(
        _ gameId: String, inRoom: Bool = true, muted: Bool = false, title: String? = "Loose Change", asks: [ClueAsk]
    ) -> AskedRoom {
        AskedRoom(
            face: CrewPuzzleFace(gameId: gameId, title: title, rows: 3, cols: 3, mask: ["..#", "...", "#.."]),
            name: nil, inRoom: inRoom, muted: muted, asks: asks)
    }

    static func time(_ second: Int) -> String { String(format: "2026-12-27T20:00:%02d.000Z", second) }
}

extension ClueAsk {
    func saying(_ text: String) -> ClueAsk { ClueAsk(clue: clue, text: text, by: by, askedAt: askedAt, wasFilled: wasFilled) }
}

/// Home's routes, answered from what the test says.
@MainActor
final class AskHomeStandIn: AskHomePort {
    var answer: AsksAnswer? = .asks(Asks(rooms: []), tag: nil)
    var joins: Result<Void, ArrivalFailure> = .success(())
    var mutes = true
    private(set) var tags: [String?] = []
    private(set) var joined: [String] = []
    private(set) var muted: [String] = []
    var takesDismissals = true
    private(set) var dismissed: [String] = []

    func dismissed(_ clue: ClueName, askedAt: String, in gameId: String) async -> Bool {
        dismissed.append("\(gameId) \(clue.number) \(askedAt)")
        return takesDismissals
    }

    func asks(tag: String?) async -> AsksAnswer? {
        tags.append(tag)
        return answer
    }

    func join(_ gameId: String) async -> Result<Void, ArrivalFailure> {
        joined.append(gameId)
        return joins
    }

    func mute(_ muted: Bool, in gameId: String) async -> Bool {
        self.muted.append("\(gameId) \(muted)")
        return mutes
    }
}

/// The room's routes, answered from what the test says.
@MainActor
final class AskStandIn: AskPort {
    var answer: Result<Void, ArrivalFailure> = .success(())
    var waits: RoomAsks? = RoomAsks(muted: false, asks: [])
    var mutes = true
    private(set) var asked: [AskRequest] = []
    private(set) var muted: [Bool] = []
    private(set) var reads = 0
    /// Runs while a read is out.
    var whileReading: () -> Void = {}

    func waiting() async -> RoomAsks? {
        reads += 1
        whileReading()
        return waits
    }

    func ask(_ userId: String, about clue: ClueName, filled: Bool?) async -> Result<Void, ArrivalFailure> {
        asked.append(AskRequest(userId: userId, clue: clue, filled: filled))
        return answer
    }

    var takesVisits = true
    private(set) var visited: [EndAsksRequest] = []

    func visited(_ clue: ClueName, askedAt: String) async -> Bool {
        visited.append(EndAsksRequest(clue: clue, askedAt: askedAt))
        return takesVisits
    }

    var takesDismissals = true
    private(set) var dismissed: [EndAsksRequest] = []

    func dismissed(_ clue: ClueName, askedAt: String) async -> Bool {
        dismissed.append(EndAsksRequest(clue: clue, askedAt: askedAt))
        return takesDismissals
    }

    func mute(_ muted: Bool) async -> Bool {
        self.muted.append(muted)
        return mutes
    }
}
