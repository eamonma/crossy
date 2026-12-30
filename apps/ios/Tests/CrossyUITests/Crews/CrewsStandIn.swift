import CrossyCrews
import CrossyProtocol
import Foundation

@testable import CrossyUI

/// A server for the crews screens' tests: it answers what the test set, and keeps what it was asked.
/// On the main actor with the models, so letting the main actor run lets every answer land, however
/// busy the machine is.
@MainActor
final class CrewsStandIn: CrewsPort {
    private(set) var calls: [String] = []
    func calls(_ prefix: String) -> [String] { calls.filter { $0.hasPrefix(prefix) } }
    private func note(_ call: String) { calls.append(call) }

    var list = Invitations(waiting: [], passed: [], ended: [], notices: [])
    /// Why `GET /invitations` fails, if it does.
    var listFails: CrewsFailure.Why?
    var crewList: CrewsAnswer<[Crew]> = .success([])
    var page: CrewsAnswer<CrewPage> = .failure(CrewsFailure(.offline))
    var older: CrewsAnswer<CrewGames> = .success(CrewGames(games: [], nextBefore: nil))
    /// The pages of laid puzzles, by the number each is asked for before. With none the server has no stones.
    var tiles: [Int?: CrewsAnswer<CrewTiles>] = [:]
    var made: CrewsAnswer<Crew> = .failure(CrewsFailure(.notOpen))
    /// Where `POST /crews` and `POST /crews/{id}/people` say the room's puzzle is.
    var puzzleIn = PuzzleIn.nowhere
    /// Runs before `POST /crews/{id}/people` answers.
    var beforeAdded: () async -> Void = {}
    var takenOut: CrewsAnswer<Void> = .success(())
    var room: CrewsAnswer<CrewRoom> = .failure(CrewsFailure(.offline))
    var changed: CrewsAnswer<Void> = .success(())
    var joined: CrewsAnswer<JoinedInvitation> = .failure(CrewsFailure(.offline))
    var link: CrewsAnswer<CrewLinkView> = .failure(CrewsFailure(.offline))
    var joinedCrew: CrewsAnswer<String> = .success("crew")
    var started: CrewsAnswer<String> = .success("game")
    var joinedMaking: CrewsAnswer<JoinedSlop> = .success(.waitingRoom("w"))

    /// Runs before `GET /crews` answers, to hold one read while another overtakes it.
    var beforeCrews: (Int) async -> Void = { _ in }
    /// Runs before `POST /crews` answers.
    var beforeMade: () async -> Void = {}
    var leaves: CrewsAnswer<Void> = .success(())
    /// Runs before leaving is answered.
    var beforeLeft: () async -> Void = {}

    func crews() async -> CrewsAnswer<[Crew]> {
        note("crews")
        await beforeCrews(calls("crews").count)
        return crewList
    }
    func crew(_ crewId: String) async -> CrewsAnswer<CrewPage> {
        note("crew \(crewId)")
        return page
    }
    func crewGames(_ crewId: String, before: String) async -> CrewsAnswer<CrewGames> {
        note("games \(before)")
        return older
    }
    func crewTiles(_ crewId: String, before: Int?) async -> CrewsAnswer<CrewTiles> {
        note("tiles \(crewId) \(before.map(String.init) ?? "first")")
        return tiles[before] ?? .success(CrewTiles(tiles: [], stones: nil, nextBefore: nil))
    }
    func makeCrew(_ body: MakeCrewRequest) async -> CrewsAnswer<CrewAndPuzzle> {
        note("make \(body.people?.joined(separator: ",") ?? body.name ?? "alone")")
        await beforeMade()
        return made.map { CrewAndPuzzle(crew: $0, puzzleIn: puzzleIn) }
    }
    func addPeople(to crewId: String, _ body: AddPeopleRequest) async -> CrewsAnswer<CrewAndPuzzle> {
        note("add \(crewId) \(body.people.joined(separator: ","))")
        await beforeAdded()
        return made.map { CrewAndPuzzle(crew: $0, puzzleIn: puzzleIn) }
    }
    /// What `POST /crews/{id}/games/{gameId}/invite` answers, and what runs before it does.
    var invited: CrewsAnswer<PuzzleIn> = .success(.nowhere)
    var beforeInvited: () async -> Void = {}
    func inviteCrew(_ crewId: String, to gameId: String) async -> CrewsAnswer<CrewAndPuzzle> {
        note("invite \(crewId) \(gameId)")
        await beforeInvited()
        return invited.map { CrewAndPuzzle(crew: Sample.crew(crewId), puzzleIn: $0) }
    }
    func removePuzzle(_ gameId: String, from crewId: String) async -> CrewsAnswer<Void> {
        note("takeOut \(gameId) \(crewId)")
        return takenOut
    }
    func room(_ gameId: String) async -> CrewsAnswer<CrewRoom> {
        note("room \(gameId)")
        return room
    }
    func nameCrew(_ crewId: String, _ name: String?) async -> CrewsAnswer<Crew> {
        note("name \(name ?? "none")")
        return made
    }
    func updateMe(_ crewId: String, _ body: CrewMeRequest) async -> CrewsAnswer<Void> {
        note("me \(crewId) \(body)")
        return changed
    }
    func leave(_ crewId: String) async -> CrewsAnswer<Void> {
        note("leave \(crewId)")
        await beforeLeft()
        return leaves
    }
    func remove(_ userId: String, from crewId: String) async -> CrewsAnswer<Void> {
        note("remove \(userId)")
        return changed
    }
    func newLink(_ crewId: String) async -> CrewsAnswer<CrewLink> {
        note("link")
        return .success(CrewLink(address: "https://crossy.party/crew/new"))
    }
    func joinPuzzle(_ gameId: String, of crewId: String) async -> CrewsAnswer<String> {
        note("joinPuzzle \(gameId)")
        return started
    }
    func joinMaking(_ waitingRoomId: String, of crewId: String) async -> CrewsAnswer<JoinedSlop> {
        note("joinMaking \(waitingRoomId) \(crewId)")
        return joinedMaking
    }
    func linkView(_ token: CrewToken) async -> CrewsAnswer<CrewLinkView> {
        note("linkView")
        return link
    }
    func joinCrew(_ token: CrewToken) async -> CrewsAnswer<String> {
        note("joinCrew")
        return joinedCrew
    }
    func invitations(tag: String?) async -> CrewsAnswer<InvitationsAnswer> {
        note("invitations \(tag ?? "none")")
        if let listFails { return .failure(CrewsFailure(listFails)) }
        return .success(.list(list, tag: "t"))
    }
    func joinInvitation(_ id: String) async -> CrewsAnswer<JoinedInvitation> {
        note("join \(id)")
        // As long as an answer takes, for whatever else is pressed meanwhile.
        for _ in 0..<5 { await Task.yield() }
        return joined
    }
    func mark(_ id: String, _ mark: MarkInvitationRequest.Mark) async -> CrewsAnswer<Void> {
        note("mark \(id) \(mark.rawValue)")
        return changed
    }
    func startGame(puzzleId: String, crewId: String?) async -> CrewsAnswer<String> {
        note("start \(puzzleId) \(crewId ?? "anyone")")
        return started
    }
}

/// People, crews and invitations as the server sends them.
enum Sample {
    static func person(_ id: String, _ name: String?, slot: Int = 0, asked: Bool = false, joined: String? = nil)
        -> CrewPerson
    {
        CrewPerson(
            userId: id, name: name, avatarUrl: nil, slot: slot,
            joinedAt: asked ? nil : joined ?? "2026-12-22T19:00:00.000Z", asked: asked)
    }

    static let maya = person("maya", "Maya Lindqvist", slot: 0)
    static let theo = person("theo", "Theo Adeyemi", slot: 1)
    static let priya = person("priya", "Priya Raman", slot: 2)

    static func brief(_ id: String = "sun", name: String? = "Sunday crew", _ people: [CrewPerson]? = nil) -> CrewBrief {
        CrewBrief(crewId: id, name: name, people: people ?? [maya, theo, priya])
    }

    static func crew(
        _ id: String = "sun", name: String? = "Sunday crew", _ people: [CrewPerson]? = nil,
        invitations: CrewInvitations = .on, asked: [String] = [], canRemove: String = "maya",
        on: [CrewPuzzleOn] = [], making: [CrewMaking] = [], lastSolvedAt: String? = nil
    ) -> Crew {
        Crew(
            brief: brief(id, name: name, people), madeBy: "maya", canRemove: canRemove,
            you: .init(invitations: invitations, asked: asked), on: on, making: making,
            lastSolvedAt: lastSolvedAt)
    }

    static func face(_ id: String = "g", title: String? = "Loose Change") -> CrewPuzzleFace {
        CrewPuzzleFace(gameId: id, title: title, rows: 3, cols: 3, mask: ["..#", "...", "#.."])
    }

    static func puzzle(
        _ id: String, crew: CrewBrief = brief(), by: Invitation.Asker? = .init(userId: "maya", name: "Maya", inCrew: true),
        here: [String]? = nil, filled: FilledPart? = nil, from: String? = nil, at: String = "2026-12-22T19:59:00.000Z"
    ) -> Invitation {
        Invitation(
            invitationId: id, askedAt: at, askedBy: by, crew: crew, fromGameId: from,
            subject: .puzzle(.init(face: face("g-\(id)"), here: here, filled: filled)))
    }

    static func wait(
        _ id: String, crew: CrewBrief = brief(), by: Invitation.Asker? = .init(userId: "maya", name: "Maya", inCrew: true),
        words: String? = nil, here: [String] = []
    ) -> Invitation {
        Invitation(
            invitationId: id, askedAt: "2026-12-22T19:59:00.000Z", askedBy: by, crew: crew, fromGameId: nil,
            subject: .wait(.init(waitingRoomId: "w-\(id)", size: 9, level: .medium, words: words, here: here)))
    }

    static func making(
        _ id: String = "w", by: String = "maya", words: String? = nil, here: [String] = [], inRoom: Bool = false
    ) -> CrewMaking {
        CrewMaking(
            waitingRoomId: id, askedBy: by, askedAt: "2026-12-22T19:59:00.000Z", size: 9, level: .medium,
            words: words, here: here, inRoom: inRoom)
    }

    static func on(_ id: String = "g", inRoom: Bool = false) -> CrewPuzzleOn {
        CrewPuzzleOn(
            face: face(id), startedBy: "maya", startedAt: "2026-12-22T19:00:00.000Z", here: nil, inRoom: inRoom)
    }

    static func question(
        _ id: String, crew: CrewBrief = brief(), by: Invitation.Asker? = .init(userId: "maya", name: "Maya", inCrew: true)
    ) -> Invitation {
        Invitation(
            invitationId: id, askedAt: "2026-12-22T19:59:00.000Z", askedBy: by, crew: crew, fromGameId: nil,
            subject: .crew)
    }

    static func waiting(_ row: Invitation, toast: Bool = true) -> WaitingInvitation {
        WaitingInvitation(invitation: row, toast: toast)
    }

    static func list(
        waiting: [WaitingInvitation] = [], passed: [PassedInvitation] = [], ended: [EndedInvitation] = [],
        notices: [CrewNotice] = []
    ) -> Invitations {
        Invitations(waiting: waiting, passed: passed, ended: ended, notices: notices)
    }
}

extension CrewsModel {
    /// What is said in a place. With none, in the heading of the page.
    func said(_ place: Place = .heading) -> PlaceMessage? { places.said[place] }
}

extension RoomNoticeModel {
    /// What the room itself is saying.
    var said: PlaceMessage? { places.said[.room(gameId)] }
}
