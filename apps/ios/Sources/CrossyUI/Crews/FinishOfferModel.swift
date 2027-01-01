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
    /// The puzzle's name, as a sentence says it.
    public let puzzle: String
    public let people: [NextGame.Person]
    /// Its crew and its seats, as the server last said.
    public let room: CrewRoom

    public init(gameId: String, completedAt: String, puzzle: String, people: [NextGame.Person], room: CrewRoom) {
        self.gameId = gameId
        self.completedAt = completedAt
        self.puzzle = puzzle
        self.people = people
        self.room = room
    }

    /// The crew the room is of, for somebody in it.
    var crew: RoomCrew? { room.crew }
    var solvers: [NextGame.Person] { people.filter { $0.role != .spectator } }
    var seats: [RoomPerson] {
        let solvedAt = WireTime.milliseconds(completedAt)
        return people.map { person in
            let satAt = room.joinedAt[person.userId].flatMap(WireTime.milliseconds)
            // Somebody nobody has said anything of was there, until the room is read again.
            let isLate = if let satAt, let solvedAt { satAt > solvedAt } else { false }
            return RoomPerson(userId: person.userId, role: person.role, isLate: isLate)
        }
    }

    var asPuzzle: CrewPuzzle { CrewPuzzle(gameId: gameId, name: puzzle) }

    func with(_ room: CrewRoom) -> FinishedRoom {
        FinishedRoom(gameId: gameId, completedAt: completedAt, puzzle: puzzle, people: people, room: room)
    }
}

@MainActor
@Observable
final class FinishOfferModel {
    enum Offer: Equatable {
        case invitation(CrewInvitation)
        /// People who are not a crew yet.
        case make
        /// A crew, and those of the room who could be added to it. `makes`: making another is their last choice.
        case crew(CrewBrief, toAdd: [NextGame.Person], makes: Bool)
        /// People who are neither a crew nor nearly one, and yet are not asked to make one: they share a crew, or
        /// it is not known whether they do. `makes`: making another is their second choice.
        case again(makes: Bool)
    }

    /// What there is to do with the puzzle that was solved.
    enum PuzzleOffer: Equatable {
        struct Crew: Equatable {
            let crew: CrewBrief
            /// In the crew, and not there.
            let missing: [String]
        }
        /// Crews it can be added to.
        case add([Crew])
        /// The reader has just added it, and can undo that.
        case added(RoomCrew)
        /// It is in a crew.
        case isIn(RoomCrew)
        /// Nothing more to do, and this to say.
        case over(String)
    }

    /// What a press here made of the puzzle, which is newer than what the room was opened with.
    private struct Moved {
        enum How { case added, first, was, out }
        var crew: RoomCrew?
        var how: How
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
    /// The form that makes a crew is up.
    var isMaking = false
    /// The question before the puzzle is taken out of its crew.
    var question: CrewQuestion?
    /// The puzzle has a press out.
    var isMoving = false
    /// What became of the last press on the puzzle.
    private(set) var puzzleSaid: String?
    private var moved: Moved?
    /// The server would not add the puzzle, and says no more.
    private var isShut = false
    /// The room, read again since it was opened.
    private var read: CrewRoom?
    @ObservationIgnored private var hasRead = false
    /// People the room was read again for.
    @ObservationIgnored private var readFor: Set<String> = []
    /// The reader is on another page, where what a press came to is said in its heading.
    @ObservationIgnored var hasLeft = false

    init(crews: CrewsModel) { self.crews = crews }

    private var you: String { crews.you }

    // MARK: The room

    /// The room as it is known now: as it was opened, as it was read again, and as a press here left it.
    private func now(_ room: FinishedRoom) -> FinishedRoom {
        let crew = moved.map(\.crew) ?? room.crew ?? read?.crew
        return room.with(
            CrewRoom(crew: crew, joinedAt: room.room.joinedAt.merging(read?.joinedAt ?? [:]) { $1 }, isOver: true))
    }

    /// Ask for the room again where there is more to know: it was opened before its solve, since when somebody
    /// may have added the puzzle, or somebody has come since.
    func learn(_ room: FinishedRoom) async {
        let known = now(room).room.joinedAt
        let new = Set(room.people.map(\.userId)).filter { known[$0] == nil && !readFor.contains($0) }
        guard !new.isEmpty || (!room.room.isOver && !hasRead) else { return }
        hasRead = true
        readFor.formUnion(new)
        if case .success(let now) = await crews.port.room(room.gameId) { read = now }
    }

    /// The crews the reader is in, with the room's own among them whatever else is known. Nil while they
    /// are on their way, when a crew these people nearly are could be missed.
    private func known(_ room: FinishedRoom) -> [CrewBrief]? {
        let all = crews.known.map(\.brief)
        if let own = room.crew?.brief { return all.contains { $0.crewId == own.crewId } ? all : [own] + all }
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
    func crewId(at given: FinishedRoom) -> String? {
        let room = now(given)
        return near(room)?.crew.crewId ?? room.crew?.crewId
    }

    // MARK: The next puzzle

    func offer(at given: FinishedRoom) -> Offer? {
        let room = now(given)
        guard crews.isOn else { return nil }
        if let card = crews.placement?.card, let row = crews.rows[card] { return .invitation(row) }
        // To offer a crew before it is known which ones there are could be to offer a second of the same.
        guard known(room) != nil else { return nil }
        let others = room.solvers.filter { $0.userId != you }
        // One of them has asked the reader into a crew already. To offer a crew of the same people here
        // would be a second answer to one question.
        let isAsked = crews.rows.values.contains { row in
            guard case .waiting(let waiting) = row, case .crew = waiting.invitation.subject,
                let by = waiting.invitation.askedBy
            else { return false }
            return others.contains { $0.userId == by.userId }
        }
        if let (crew, near) = near(room) {
            let extra = near.fits ? room.solvers.filter { near.extra.contains($0.userId) } : []
            let toAdd = extra.filter { !refused.contains($0.userId) && !asked.contains($0.userId) }
            // Some of a larger crew may want one of their own, though not of a puzzle that is that crew's already.
            let isSomeOfIt = room.crew == nil && !near.missing.isEmpty
            return .crew(crew, toAdd: toAdd, makes: !toAdd.isEmpty || (isSomeOfIt && !isAsked))
        }
        guard !others.isEmpty, others.count < room.solvers.count else { return nil }
        if case .failed = crews.crews { return .again(makes: false) }
        let isShared = crews.known.contains { crew in
            crew.people.contains { person in !person.asked && others.contains { $0.userId == person.userId } }
        }
        if isShared { return .again(makes: !isAsked) }
        return isAsked ? nil : .make
    }

    // MARK: This puzzle

    func puzzleOffer(at given: FinishedRoom) -> PuzzleOffer? {
        guard crews.isOn else { return nil }
        let room = now(given)
        if let crew = room.crew {
            if moved?.how == .added { return .added(crew) }
            // Nothing is said of a crew's own puzzle to somebody who can do nothing about it.
            return crew.canRemovePuzzle || puzzleSaid != nil ? .isIn(crew) : nil
        }
        let crews = toAddTo(room)
        return crews.isEmpty ? puzzleSaid.map { .over($0) } : .add(crews)
    }

    private func toAddTo(_ room: FinishedRoom) -> [PuzzleOffer.Crew] {
        guard !isShut, let known = known(room) else { return [] }
        return crewsToOffer(you: you, people: room.seats, roomCrewId: room.crew?.crewId, crews: known)
            .compactMap { offered in
                known.first { $0.crewId == offered.crewId }.map { .init(crew: $0, missing: offered.missing) }
            }
    }

    func addPuzzle(to crew: CrewBrief, at room: FinishedRoom) async {
        isMoving = true
        take(await crews.add(room.asPuzzle, to: crew.crewId), meant: crew, at: room)
        isMoving = false
        await crews.reload()
    }

    /// What a press made of the puzzle: on the row, and in the heading of the page for somebody who has gone on.
    private func take(_ join: PuzzleJoin, meant crew: CrewBrief, at room: FinishedRoom) {
        switch join {
        case .joined(let now):
            moved = Moved(crew: now, how: .added)
            puzzleSaid = nil
        case .first(let now):
            moved = Moved(crew: now, how: .first)
            puzzleSaid = Copy.crews.finish.puzzle.first(puzzle: room.puzzle)
        case .was(let now):
            moved = Moved(crew: now, how: moved?.how ?? .was)
            return
        case .not, .failed:
            isShut = join == .not
            puzzleSaid = CrewWords.notAdded(room.puzzle, to: crew, you: you)
        case .unknown: return
        }
        if hasLeft { return crews.say(join, of: room.asPuzzle, meant: crew) }
        if let said = CrewWords.said(join, of: room.puzzle, meant: crew, you: you) { crews.tell(said) }
    }

    func askToRemove(from crew: RoomCrew, at room: FinishedRoom) {
        question = CrewWords.askToRemove(room.asPuzzle, from: crew.brief, you: you)
    }

    /// The reader said yes.
    func confirm(at room: FinishedRoom) async {
        question = nil
        guard let crew = now(room).crew else { return }
        await takePuzzleOut(of: crew, at: room)
    }

    /// Undo, or the way out: the room goes on with no crew.
    func takePuzzleOut(of crew: RoomCrew, at room: FinishedRoom) async {
        isMoving = true
        let failure = await crews.takeOut(room.gameId, of: crew.crewId)
        isMoving = false
        let said =
            failure == nil
            ? Copy.crews.said.puzzleRemoved(puzzle: room.puzzle) : Copy.crews.error.removePuzzle(puzzle: room.puzzle)
        if failure == nil { moved = Moved(crew: nil, how: .out) }
        puzzleSaid = said
        if hasLeft { crews.say(said, isFailure: failure != nil) } else { crews.tell(said) }
        await crews.reload()
    }

    // MARK: Words

    func said(_ offer: Offer, at room: FinishedRoom) -> CrewSaid {
        let words = Copy.crews.finish.self
        switch offer {
        case .invitation(let row): return row.said(you: you)
        case .make:
            let others = room.solvers.map(\.userId).filter { $0 != you }
            return CrewSaid(words.title(names: CrewWords.people(others, called(room.solvers))))
        case .again: return CrewSaid(words.again)
        case .crew(let crew, let toAdd, _):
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

    /// The first thing to press. An invitation has its own.
    func mainTitle(_ offer: Offer) -> String? {
        switch offer {
        case .invitation: return nil
        case .make: return Copy.crews.finish.keep
        case .again: return Copy.crews.finish.next
        case .crew(_, let toAdd, _):
            guard !toAdd.isEmpty else { return Copy.crews.finish.next }
            return Copy.crews.finish.addPeople(
                names: CrewWords.people(toAdd.map(\.userId), called(toAdd)), count: toAdd.count)
        }
    }

    // MARK: Presses

    /// Ask the new people into the crew.
    func add(_ people: [NextGame.Person], to crew: CrewBrief, at given: FinishedRoom) async {
        let room = now(given)
        isBusy = true
        problem = nil
        defer { isBusy = false }
        let answer = await crews.port.addPeople(
            to: crew.crewId, AddPeopleRequest(fromGameId: room.gameId, people: people.map(\.userId)))
        switch answer {
        case .failure(let failure): problem = CrewWords.whyNot(failure)
        case .success(let answer):
            let there = Set(answer.crew.people.map(\.userId))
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
            // Asking somebody in adds the puzzle too.
            let join = await crews.landed(
                answer.puzzleIn, room.gameId, meant: crew.crewId, was: room.crew?.crewId)
            take(join, meant: answer.crew.brief, at: room)
            await crews.reload()
        }
    }

    /// Who the next game is for, from this finish.
    func next(_ offer: Offer, at given: FinishedRoom) -> NextGame {
        let room = now(given)
        hasLeft = true
        let after = NextGame.Finished(
            gameId: room.gameId, people: room.people, puzzle: room.puzzle, crewId: room.crew?.crewId)
        guard case .crew(let crew, _, _) = offer, let near = near(room)?.near else {
            return NextGame(crewId: nil, after: after)
        }
        // Exactly this crew solved a puzzle in a room of no crew, so the puzzle is one of theirs, unless the reader
        // has just taken it out. Nobody is asked by it, nothing here waits for it, and what became of it is said
        // on the page this leads to.
        let isTheirs = near.extra.isEmpty && toAddTo(room).contains { $0.crew.crewId == crew.crewId && $0.missing.isEmpty }
        if isTheirs, !isMoving, !crews.takenOut.contains(room.gameId) { crews.addOnTheWay(room.asPuzzle, to: crew) }
        let isEveryone = near.missing.isEmpty && near.extra.allSatisfy(asked.contains)
        return NextGame(crewId: crew.crewId, after: isEveryone ? nil : after)
    }

    func say(_ failure: CrewsFailure) { problem = CrewWords.whyNot(failure) }

    /// The form that makes a crew of these people.
    func form(at room: FinishedRoom) -> MakeCrewModel { MakeCrewModel(room: now(room), crews: crews) }

    /// The puzzle is what the page asks about first, and the filled button is its. Not while people wait for an
    /// answer: an invitation's Join is.
    func asksOfPuzzle(at room: FinishedRoom) -> Bool {
        if case .invitation = offer(at: room) { return false }
        return if case .add(let crews) = puzzleOffer(at: room) { crews.count == 1 } else { false }
    }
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
    private var near: (name: String, hasAll: Bool, isSame: Bool)? {
        let found = nearestCrew(
            you: crews.you, people: staying.map { RoomPerson(userId: $0.userId, role: $0.role) },
            roomCrewId: nil, crews: crews.known.map(\.brief))
        guard let found, let crew = crews.crew(found.crewId) else { return nil }
        // A crew with somebody still to answer has these people and another, so it is only nearly this one.
        let isSame =
            found.missing.isEmpty && found.extra.isEmpty && crew.people.count == staying.count
        return (CrewWords.name(crew.brief, you: crews.you), found.extra.isEmpty, isSame)
    }

    var line: String? {
        near.map {
            $0.hasAll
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
        switch await crews.makeCrew(body) {
        case .success(let answer):
            let crew = answer.crew
            let join = await crews.landed(
                answer.puzzleIn, room.gameId, meant: crew.crewId, was: room.crew?.crewId)
            await crews.reload()
            // The crew's page is next, and the finish is not there to say it.
            crews.say(join, of: room.asPuzzle, meant: crew.brief)
            return .crew(crew.crewId)
        case .failure(let failure) where failure.has(.crewKept): return .kept
        case .failure(let failure):
            problem = CrewWords.whyNot(failure)
            return nil
        }
    }
}
