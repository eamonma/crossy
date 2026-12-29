// A solved puzzle joining a crew and being taken out of one (PROTOCOL.md section 12d, "Adding a puzzle" and
// "Taking a puzzle out"), for every place that does either: a finish, the form that makes a crew, New game and a
// crew's page. Whatever was pressed, what became of the puzzle is said, and that is worked out here once.

import CrossyCopy
import CrossyCrews
import CrossyProtocol

/// What the crews need of a room: its crew, and who was there for the solve.
public struct CrewRoom: Equatable, Sendable {
    /// Nil for none, and for one the reader is not in: they are not told that there is one.
    public let crew: RoomCrew?
    /// When each person took their seat, by user id.
    public let joinedAt: [String: String]
    /// The puzzle was solved when this was read. Before that there may be more to know.
    public let isOver: Bool

    public init(crew: RoomCrew? = nil, joinedAt: [String: String] = [:], isOver: Bool = true) {
        self.crew = crew
        self.joinedAt = joinedAt
        self.isOver = isOver
    }

    /// The same room with this crew, or with none.
    func with(_ crew: RoomCrew?) -> CrewRoom { CrewRoom(crew: crew, joinedAt: joinedAt, isOver: isOver) }

    public init(_ view: GameView) {
        self.init(
            crew: view.crew,
            joinedAt: Dictionary(view.members.map { ($0.userId, $0.joinedAt) }, uniquingKeysWith: { $1 }),
            isOver: view.ending.completedAt != nil)
    }
}

/// A solved puzzle, as a sentence names it.
struct CrewPuzzle: Hashable, Sendable {
    let gameId: String
    let name: String
}

/// What became of a puzzle that was to join a crew.
enum PuzzleJoin: Equatable {
    /// It is in that crew.
    case joined(RoomCrew)
    /// Another press was first, and put it in another of the reader's crews.
    case first(RoomCrew)
    /// It is in the crew it was in before.
    case was(RoomCrew)
    /// It was not added. The server does not say why, and it would not be another time either: another crew may
    /// have it, which the reader is not told.
    case not
    /// Nobody answered, or the server refused. Another press may do it.
    case failed
    /// It cannot be known.
    case unknown
}

extension CrewsModel {
    /// Add a solved puzzle to a crew, and do nothing else.
    func add(_ puzzle: CrewPuzzle, to crewId: String) async -> PuzzleJoin {
        let body = AddPeopleRequest(fromGameId: puzzle.gameId, people: [])
        guard case .success(let answer) = await port.addPeople(to: crewId, body) else { return .failed }
        return await landed(answer.puzzleIn, puzzle.gameId, meant: crewId)
    }

    /// What an answer says of a room's puzzle that was meant for a crew. `was` is the crew that had it before.
    func landed(_ puzzleIn: PuzzleIn, _ gameId: String, meant crewId: String, was: String? = nil) async -> PuzzleJoin {
        var puzzleIn = puzzleIn
        if puzzleIn == .unsaid, case .success(let room) = await port.room(gameId) {
            puzzleIn = room.crew.map(PuzzleIn.crew) ?? .nowhere
        }
        switch puzzleIn {
        case .unsaid: return .unknown
        case .nowhere: return .not
        case .crew(let crew) where crew.crewId == was: return .was(crew)
        case .crew(let crew):
            moved(gameId, in: crew.crewId, isOut: false)
            return crew.crewId == crewId ? .joined(crew) : .first(crew)
        }
    }

    /// Take a puzzle out of a crew. Answers why it is still there, or nil.
    func takeOut(_ gameId: String, of crewId: String) async -> CrewsFailure? {
        if case .failure(let failure) = await port.removePuzzle(gameId, from: crewId) { return failure }
        moved(gameId, in: crewId, isOut: true)
        return nil
    }

    /// Choosing the next puzzle adds this one, and the finish has gone by the time there is an answer.
    func addOnTheWay(_ puzzle: CrewPuzzle, to crew: CrewBrief) {
        Task {
            say(await add(puzzle, to: crew.crewId), of: puzzle, meant: crew)
            await reload()
        }
    }

    /// Say over the tabs what became of a puzzle, with Undo where the reader's own press put it there.
    func say(_ join: PuzzleJoin, of puzzle: CrewPuzzle, meant crew: CrewBrief) {
        guard let text = CrewWords.said(join, of: puzzle.name, meant: crew, you: you) else { return }
        switch join {
        case .joined(let crew) where crew.canRemovePuzzle:
            say(text, as: .plain, puzzle: .init(puzzle: puzzle, crewId: crew.crewId))
        case .joined, .first, .was, .unknown: say(text, as: .plain)
        case .not, .failed: say(text, as: .failure)
        }
    }

    /// Undo was pressed on a line.
    func undo(_ message: CrewMessage) async {
        if let id = message.undo { return await undo(id) }
        guard let added = message.added else { return }
        dismissMessage()
        let failure = await takeOut(added.puzzle.gameId, of: added.crewId)
        let name = added.puzzle.name
        say(
            failure == nil ? Copy.crews.said.puzzleRemoved(puzzle: name) : Copy.crews.error.removePuzzle(puzzle: name),
            as: failure == nil ? .plain : .failure)
        await reload()
    }
}

// MARK: - Words

extension CrewWords {
    /// A sentence with a crew in it, in the words for what the crew is called: its name, its other people's
    /// names, or neither where nobody else is in it.
    private static func with<T>(
        _ crew: CrewBrief, _ you: String, named: (String) -> T, unnamed: (String) -> T, alone: () -> T
    ) -> T {
        if let name = crew.name { return named(name) }
        return crew.people.contains { $0.userId != you } ? unnamed(name(crew, you: you)) : alone()
    }

    static func askToAdd(_ puzzle: String, to crew: CrewBrief, you: String) -> String {
        let words = Copy.crews.finish.puzzle.self
        return with(
            crew, you, named: { words.title(puzzle: puzzle, crew: $0) },
            unnamed: { words.titleUnnamed(puzzle: puzzle, crew: $0) }, alone: { words.titleMany(puzzle: puzzle) })
    }

    static func add(to crew: CrewBrief, you: String) -> String {
        let words = Copy.crews.finish.puzzle.self
        return with(
            crew, you, named: words.add(crew:), unnamed: words.addUnnamed(crew:),
            alone: { words.add(crew: name(crew, you: you)) })
    }

    static func isIn(_ puzzle: String, _ crew: CrewBrief, you: String) -> String {
        let words = Copy.crews.finish.puzzle.self
        return with(
            crew, you, named: { words.joined(puzzle: puzzle, crew: $0) },
            unnamed: { words.joinedUnnamed(puzzle: puzzle, crew: $0) }, alone: { words.joinedAlone(puzzle: puzzle) })
    }

    static func notAdded(_ puzzle: String, to crew: CrewBrief, you: String) -> String {
        let words = Copy.crews.finish.puzzle.self
        return with(
            crew, you, named: { words.failed(puzzle: puzzle, crew: $0) },
            unnamed: { words.failedUnnamed(puzzle: puzzle, crew: $0) }, alone: { Copy.common.errors.unknown })
    }

    /// What became of a puzzle, whole. Nil where it is not known.
    static func said(_ join: PuzzleJoin, of puzzle: String, meant crew: CrewBrief, you: String) -> String? {
        switch join {
        case .joined(let now), .was(let now): return isIn(puzzle, now.brief, you: you)
        case .first(let now):
            return isIn(puzzle, now.brief, you: you) + " " + Copy.crews.finish.puzzle.first(puzzle: puzzle)
        case .not, .failed: return notAdded(puzzle, to: crew, you: you)
        case .unknown: return nil
        }
    }

    /// The question before a puzzle is taken out of a crew. `isOn`: it is still being solved.
    static func askToRemove(_ puzzle: CrewPuzzle, from crew: CrewBrief, you: String, isOn: Bool = false) -> CrewQuestion {
        let words = Copy.crews.confirm.removePuzzle.self
        let title = with(
            crew, you, named: { words.title(puzzle: puzzle.name, crew: $0) },
            unnamed: { words.titleUnnamed(puzzle: puzzle.name, crew: $0) },
            alone: { words.titleAlone(puzzle: puzzle.name) })
        return CrewQuestion(
            title: title, body: isOn ? words.bodyOn : words.body, yes: words.yes,
            act: .removePuzzle(gameId: puzzle.gameId, puzzle: puzzle.name))
    }
}
