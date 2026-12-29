// Who a new game is with, and starting it: one of the reader's crews, the people of the room they have
// just finished, or anyone with the room's link. Starting with the people of a finished room makes them a
// crew. The twin of apps/web/src/newGame/company.ts and the start of useNewGame.ts.

import CrossyCopy
import CrossyCrews
import CrossyProtocol
import Observation

/// What a next game was asked for from: a crew's page, or a finish.
public struct NextGame: Equatable, Sendable {
    /// Somebody who had a seat in the finished room.
    public struct Person: Equatable, Sendable {
        public let userId: String
        public let name: String?
        public let avatarUrl: String?
        public let slot: Int
        public let role: Role

        public init(userId: String, name: String?, avatarUrl: String?, slot: Int, role: Role) {
            self.userId = userId
            self.name = name
            self.avatarUrl = avatarUrl
            self.slot = slot
            self.role = role
        }

        /// Somebody as a crew would have them.
        func inCrew(asked: Bool = false) -> CrewPerson {
            CrewPerson(
                userId: userId, name: name, avatarUrl: avatarUrl, slot: slot, joinedAt: nil, asked: asked)
        }
    }

    public struct Finished: Equatable, Sendable {
        public let gameId: String
        /// Everyone with a seat, the reader too.
        public let people: [Person]
        /// The puzzle's name, and the crew that has it, for whoever makes these people a crew. Nil says nothing.
        let puzzle: String?
        let crewId: String?

        public init(gameId: String, people: [Person], puzzle: String? = nil, crewId: String? = nil) {
            self.gameId = gameId
            self.people = people
            self.puzzle = puzzle
            self.crewId = crewId
        }

        /// Those who solved. A spectator's seat is a guest's, or somebody's who came to look.
        var solvers: [Person] { people.filter { $0.role != .spectator } }
        var seats: [RoomPerson] { people.map { RoomPerson(userId: $0.userId, role: $0.role) } }
    }

    /// The crew that was chosen, if one was.
    public let crewId: String?
    public let after: Finished?

    public init(crewId: String?, after: Finished? = nil) {
        self.crewId = crewId
        self.after = after
    }
}

@MainActor
@Observable
final class NewGameModel {
    enum Whom: Hashable {
        case crew(String)
        /// The people of a finished room, who are not exactly a crew yet.
        case same
        case anyone
    }

    struct Choice: Identifiable, Equatable {
        let whom: Whom
        let title: String
        /// Who, where the title does not say.
        let note: String?
        let chairs: [CrewChair]
        var id: Whom { whom }
    }

    let puzzleId: String
    let next: NextGame?
    private(set) var starting: Whom?
    private(set) var problem: String?
    /// The crew this sheet made for a game that then did not start, which is who the next press is for.
    private var made: Crew?
    @ObservationIgnored let crews: CrewsModel

    init(puzzleId: String, crews: CrewsModel, next: NextGame?) {
        self.puzzleId = puzzleId
        self.crews = crews
        self.next = next
    }

    private var you: String { crews.you }

    private var known: [Crew] {
        let known = crews.toChoose(for: next?.crewId)
        guard let made, crews.crew(made.crewId) == nil else { return known }
        return [made] + known
    }

    /// The crew whose page this was asked for from.
    private var asked: String? { next?.crewId.map(crews.idNow) }

    private var near: NearCrew? {
        guard let after = next?.after else { return nil }
        return nearestCrew(you: you, people: after.seats, roomCrewId: nil, crews: known.map(\.brief))
    }

    /// The crew that some of these people share, where they are not nearly one.
    private var shared: String? {
        next?.after.flatMap {
            crewsToOffer(you: you, people: $0.seats, roomCrewId: nil, crews: known.map(\.brief)).first?.crewId
        }
    }

    /// Everyone from the last puzzle, unless they are one of the crews already.
    private var same: Choice? {
        guard made == nil, let after = next?.after, let me = after.solvers.first(where: { $0.userId == you })
        else { return nil }
        let others = after.solvers.filter { $0.userId != you }
        if let near, near.missing.isEmpty, near.extra.isEmpty { return nil }
        guard !others.isEmpty else { return nil }
        let people = ([me] + others).map { $0.inCrew() }
        return Choice(
            whom: .same, title: Copy.crews.newGame.same,
            note: CrewWords.people(others.map(\.userId), CrewWords.calledAtTable(people)),
            chairs: CrewChair.of(people, you: you, here: nil))
    }

    /// Every choice but the link: whoever the way in chose first, then the crews played last.
    var choices: [Choice] {
        let crews = known.map { crew in
            Choice(
                whom: .crew(crew.crewId), title: CrewWords.name(crew.brief, you: you), note: nil,
                chairs: CrewChair.of(crew.people, you: you, here: nil))
        }
        let all = (same.map { [$0] } ?? []) + crews
        guard let first = all.first(where: { $0.whom == opening }) else { return all }
        return [first] + all.filter { $0.whom != first.whom }
    }

    /// Who was chosen before anybody pressed anything here.
    private var opening: Whom {
        if let made { return .crew(made.crewId) }
        if let crewId = asked ?? near?.crewId ?? shared { return .crew(crewId) }
        return .same
    }

    /// What the reader has to be told before they press: that starting makes a crew, or that the crew they
    /// opened is not one of theirs.
    var line: String? {
        if let asked, case .ready = crews.crews, !known.contains(where: { $0.crewId == asked }) {
            return Copy.crews.newGame.missing
        }
        return same == nil ? nil : Copy.crews.newGame.sameLine
    }

    /// Start the game. Answers the room, or nil with `problem` set.
    func start(with whom: Whom) async -> String? {
        guard starting == nil else { return nil }
        starting = whom
        problem = nil
        defer { starting = nil }
        var crewId: String?
        /// Where the last puzzle is, where making the crew moved it.
        var said: String?
        switch whom {
        case .crew(NewCrew.id):
            switch await crews.keepNewCrew() {
            case .success(let crew):
                crewId = crew.crewId
                starting = .crew(crew.crewId)
            case .failure(let failure):
                problem = CrewWords.whyNot(failure)
                return nil
            }
        case .crew(let id): crewId = id
        case .anyone: break
        case .same:
            guard let after = next?.after else { return nil }
            // One press makes the crew and starts its puzzle, and each of the others hears of it once.
            let others = after.solvers.map(\.userId).filter { $0 != you }
            switch await crews.makeCrew(MakeCrewRequest(fromGameId: after.gameId, people: others)) {
            case .success(let answer):
                made = answer.crew
                crewId = answer.crew.crewId
                if let puzzle = after.puzzle {
                    let join = await crews.landed(
                        answer.puzzleIn, after.gameId, meant: answer.crew.crewId, was: after.crewId)
                    said = CrewWords.said(join, of: puzzle, meant: answer.crew.brief, you: you)
                }
            case .failure(let failure):
                problem = CrewWords.whyNotStarted(failure, forCrew: false)
                return nil
            }
        }
        let answer = await crews.start(puzzleId, for: crewId)
        if made != nil, whom == .same { await crews.reload() }
        switch answer {
        case .success(let gameId):
            crews.roomLine = said
            return gameId
        case .failure(let failure):
            problem = [CrewWords.whyNotStarted(failure, forCrew: crewId != nil), said]
                .compactMap { $0 }.joined(separator: " ")
            return nil
        }
    }
}
