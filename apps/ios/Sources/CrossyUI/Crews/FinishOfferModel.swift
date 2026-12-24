// What a finished room offers its people once its titles have played (PROTOCOL.md section 12d, "At a
// finish"): the invitation that follows this finish, if somebody has sent one; else the crew these people
// are or nearly are, with whoever is new to add and then its next puzzle; else a crew to make of them.
// The twin of apps/web/src/crews/FinishOffer.tsx.

import CrossyCopy
import CrossyCrews
import CrossyProtocol
import Foundation
import Observation

/// A finished room, as the room itself knows it.
public struct FinishedRoom: Equatable, Sendable {
    public let gameId: String
    public let completedAt: String
    public let people: [NextGame.Person]
    /// The crew the room is of, for somebody in it.
    public let crew: CrewBrief?

    public init(gameId: String, completedAt: String, people: [NextGame.Person], crew: CrewBrief?) {
        self.gameId = gameId
        self.completedAt = completedAt
        self.people = people
        self.crew = crew
    }

    var solvers: [NextGame.Person] { people.filter { $0.role != .spectator } }
    var seats: [RoomPerson] { people.map { RoomPerson(userId: $0.userId, role: $0.role) } }
}

@MainActor
@Observable
final class FinishOfferModel {
    enum Offer: Equatable {
        case invitation(CrewInvitation)
        /// People who are not a crew yet.
        case make
        /// A crew, and those of the room who could be added to it.
        case crew(CrewBrief, toAdd: [NextGame.Person])
    }

    let crews: CrewsModel
    private(set) var isBusy = false
    /// Why the last press came to nothing, or whom the server would not ask.
    private(set) var problem: String?
    /// Whoever was asked here, until the crews are read again.
    private var asked: Set<String> = []
    /// Whoever the server would not ask. It does not say why, and they are not offered again.
    private var refused: Set<String> = []
    private var sent: String?
    var isHidden = false

    init(crews: CrewsModel) { self.crews = crews }

    private var you: String { crews.you }

    /// The crews the reader is in, with the room's own among them whatever else is known. Nil while they
    /// are on their way, when a crew these people nearly are could be missed.
    private func known(_ room: FinishedRoom) -> [CrewBrief]? {
        let all = crews.known.map(\.brief)
        if let own = room.crew { return all.contains { $0.crewId == own.crewId } ? all : [own] + all }
        if case .loading = crews.crews { return nil }
        return all
    }

    private func near(_ room: FinishedRoom) -> (crew: CrewBrief, near: NearCrew)? {
        guard let known = known(room),
            let near = nearestCrew(
                you: you, people: room.seats, roomCrewId: room.crew?.crewId, crews: known),
            let crew = known.first(where: { $0.crewId == near.crewId })
        else { return nil }
        return (crew, near)
    }

    /// The crew this finish is about, for where an invitation shows.
    func crewId(at room: FinishedRoom) -> String? { near(room)?.crew.crewId ?? room.crew?.crewId }

    func offer(at room: FinishedRoom) -> Offer? {
        guard crews.isOn, !isHidden else { return nil }
        if let card = crews.placement?.card, let row = crews.rows[card] { return .invitation(row) }
        // To offer a crew before it is known which ones there are could be to offer a second of the same.
        guard known(room) != nil else { return nil }
        if let (crew, near) = near(room) {
            let extra = near.fits ? room.solvers.filter { near.extra.contains($0.userId) } : []
            return .crew(
                crew, toAdd: extra.filter { !refused.contains($0.userId) && !asked.contains($0.userId) })
        }
        let others = room.solvers.filter { $0.userId != you }
        guard !others.isEmpty, others.count < room.solvers.count else { return nil }
        // One of them has asked the reader into a crew already. To offer a crew of the same people here
        // would be a second answer to one question.
        let isAsked = crews.rows.values.contains { row in
            guard case .waiting(let waiting) = row, case .crew = waiting.invitation.subject,
                let by = waiting.invitation.askedBy
            else { return false }
            return others.contains { $0.userId == by.userId }
        }
        return isAsked ? nil : .make
    }

    // MARK: Words

    func said(_ offer: Offer, at room: FinishedRoom) -> CrewSaid {
        let words = Copy.crews.finish.self
        switch offer {
        case .invitation(let row): return row.said(you: you)
        case .make:
            let others = room.solvers.map(\.userId).filter { $0 != you }
            return CrewSaid(words.title(names: CrewWords.people(others, called(room.solvers))))
        case .crew(let crew, let toAdd):
            let name = CrewWords.name(crew, you: you)
            let isAlone = crew.name == nil && crew.people.count < 2
            guard !toAdd.isEmpty else {
                return CrewSaid(isAlone ? words.again : words.againWith(crew: name), sent)
            }
            let names = CrewWords.people(
                toAdd.map(\.userId), called(crew.people.map(\.named) + toAdd.map(\.named)))
            if isAlone { return CrewSaid(words.addAlone(names: names)) }
            return CrewSaid(
                crew.name == nil
                    ? words.addUnnamed(names: names, crew: name) : words.add(names: names, crew: name))
        }
    }

    private func called(_ people: [NextGame.Person]) -> [String: String] { called(people.map(\.named)) }
    private func called(_ people: [NamedPerson]) -> [String: String] { CrewWords.calledAtTable(people) }

    /// The one filled button. An invitation has its own.
    func mainTitle(_ offer: Offer) -> String? {
        switch offer {
        case .invitation: return nil
        case .make: return Copy.crews.finish.keep
        case .crew(_, let toAdd):
            guard !toAdd.isEmpty else { return Copy.crews.finish.next }
            return Copy.crews.finish.addPeople(
                names: CrewWords.people(toAdd.map(\.userId), called(toAdd)), count: toAdd.count)
        }
    }

    func chairs(_ offer: Offer, at room: FinishedRoom) -> [CrewChair] {
        switch offer {
        case .invitation(let row): return row.chairs(you: you)
        case .make: return CrewChair.of(room.solvers.map { $0.inCrew() }, you: you, here: nil)
        case .crew(let crew, _):
            let there = Set(crew.people.map(\.userId))
            var taken = Set(crew.people.map(\.slot))
            // In their own colour from this room, where nobody in the crew has that one.
            let new = room.solvers.filter { !there.contains($0.userId) && !refused.contains($0.userId) }
                .map { person -> CrewPerson in
                    let slot =
                        taken.contains(person.slot)
                        ? (0..<CrewLimits.chairs).first { !taken.contains($0) } ?? person.slot : person.slot
                    taken.insert(slot)
                    return CrewPerson(
                        userId: person.userId, name: person.name, avatarUrl: person.avatarUrl, slot: slot,
                        joinedAt: nil, asked: true)
                }
            let fits = crew.people.count + new.count <= CrewLimits.chairs
            return CrewChair.of(crew.people + (fits ? new : []), you: you, here: nil)
        }
    }

    // MARK: Presses

    /// Ask the new people into the crew.
    func add(_ people: [NextGame.Person], to crew: CrewBrief, at room: FinishedRoom) async {
        isBusy = true
        problem = nil
        defer { isBusy = false }
        let answer = await crews.port.addPeople(
            to: crew.crewId, AddPeopleRequest(fromGameId: room.gameId, people: people.map(\.userId)))
        switch answer {
        case .failure(let failure): problem = CrewWords.whyNot(failure)
        case .success(let now):
            let there = Set(now.people.map(\.userId))
            let went = people.filter { there.contains($0.userId) }
            let stayed = people.filter { !there.contains($0.userId) }
            asked.formUnion(went.map(\.userId))
            refused.formUnion(stayed.map(\.userId))
            let names = called(people)
            if !went.isEmpty {
                sent = Copy.crews.finish.invited(names: CrewWords.people(went.map(\.userId), names))
            }
            if !stayed.isEmpty {
                problem = Copy.crews.finish.notInvited(names: CrewWords.people(stayed.map(\.userId), names))
            }
            await crews.reload()
        }
    }

    /// Who the next game is for, from this finish.
    func next(_ offer: Offer, at room: FinishedRoom) -> NextGame {
        let after = NextGame.Finished(gameId: room.gameId, people: room.people)
        guard case .crew(let crew, _) = offer, let near = near(room)?.near else {
            return NextGame(crewId: nil, after: after)
        }
        let isSame = near.missing.isEmpty && near.extra.isEmpty
        // Exactly this crew solved a puzzle in a room of no crew, so the puzzle is one of theirs. Adding
        // somebody has said so already. Nobody is asked by it, and nothing here waits for it.
        if isSame, room.crew == nil, asked.isEmpty {
            Task { [port = crews.port] in
                _ = await port.addPeople(
                    to: crew.crewId, AddPeopleRequest(fromGameId: room.gameId, people: []))
            }
        }
        let isEveryone = near.missing.isEmpty && near.extra.allSatisfy(asked.contains)
        return NextGame(crewId: crew.crewId, after: isEveryone ? nil : after)
    }

    func say(_ failure: CrewsFailure) { problem = CrewWords.whyNot(failure) }
}

extension NextGame.Person {
    var named: NamedPerson { NamedPerson(userId: userId, name: name) }
}

// MARK: - Making the crew

/// The form that makes a crew of the people at a finish: a name if they want one, and who.
@MainActor
@Observable
final class MakeCrewModel {
    enum Made: Equatable {
        case crew(String)
        /// Somebody else made these people a crew a moment before, and has asked the reader into it.
        case kept
    }

    let room: FinishedRoom
    let crews: CrewsModel
    var name = ""
    private(set) var out: Set<String> = []
    private(set) var isBusy = false
    private(set) var problem: String?

    init(room: FinishedRoom, crews: CrewsModel) {
        self.room = room
        self.crews = crews
    }

    var people: [NextGame.Person] { room.solvers }
    var staying: [NextGame.Person] { people.filter { !out.contains($0.userId) } }
    /// What a crew is for, for somebody in none.
    var purpose: String? { crews.known.isEmpty ? Copy.crews.finish.body : nil }
    /// What the crew is called with no name, shown where a name would go.
    var unnamed: String { CrewWords.name(nil, staying.map(\.named), you: crews.you) }

    func toggle(_ userId: String) {
        guard userId != crews.you else { return }
        if out.remove(userId) == nil { out.insert(userId) }
    }

    /// The reader's crew that these people are, or nearly are.
    private var near: (name: String, isSame: Bool)? {
        let found = nearestCrew(
            you: crews.you, people: staying.map { RoomPerson(userId: $0.userId, role: $0.role) },
            roomCrewId: nil, crews: crews.known.map(\.brief))
        guard let found, let crew = crews.crew(found.crewId) else { return nil }
        // A crew with somebody still to answer has these people and another, so it is only nearly this one.
        let isSame =
            found.missing.isEmpty && found.extra.isEmpty && crew.people.count == staying.count
        return (CrewWords.name(crew.brief, you: crews.you), isSame)
    }

    var line: String? {
        near.map {
            $0.isSame
                ? Copy.crews.finish.name.same(crew: $0.name) : Copy.crews.finish.name.near(crew: $0.name)
        }
    }

    var canMake: Bool { !isBusy && staying.count > 1 && near?.isSame != true }

    func make() async -> Made? {
        isBusy = true
        problem = nil
        defer { isBusy = false }
        let given = name.trimmingCharacters(in: .whitespacesAndNewlines)
        let others = staying.map(\.userId).filter { $0 != crews.you }
        let body = MakeCrewRequest(
            name: given.isEmpty ? nil : given, fromGameId: room.gameId, people: others)
        switch await crews.port.makeCrew(body) {
        case .success(let crew):
            await crews.came(into: crew.crewId)
            return .crew(crew.crewId)
        case .failure(let failure) where failure.has(.crewKept): return .kept
        case .failure(let failure):
            problem = CrewWords.whyNot(failure)
            return nil
        }
    }
}
