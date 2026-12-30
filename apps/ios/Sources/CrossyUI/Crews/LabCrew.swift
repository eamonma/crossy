// A crew with no server, for the lab and the offline walk (debug builds only): so many solved puzzles, laid and
// listed as the server lays and lists them. From forty on one of them joined the crew late.

#if DEBUG
    import CrossyCrews
    import CrossyProtocol
    import Foundation

    /// What a crew of these four has solved, a page at a time.
    public struct LabSolved: Sendable {
        private let stones: [CrewStone]
        /// The last solved first.
        private let tiles: [CrewTile]
        private static let pages = (games: 10, tiles: 50)

        /// `people` are the first four of the crew.
        public init(_ count: Int, people: [CrewPerson], now: Date = .now) {
            let answer = FloorFixture.answer(count, people: Array(people.prefix(4)), now: now)
            stones = answer.stones
            tiles = answer.tiles.values.sorted { $0.number > $1.number }
        }
        public var last: String? { tiles.first?.completedAt }

        public func games(before: String? = nil, without gone: Set<String> = []) -> CrewGames {
            let rest = tiles.filter { (before == nil || $0.completedAt < before!) && !gone.contains($0.face.gameId) }
            let page = rest.prefix(Self.pages.games).map {
                CrewPuzzleSolved(
                    face: $0.face, solve: $0.solve, completedAt: $0.completedAt, open: $0.open, canRemovePuzzle: $0.open)
            }
            return CrewGames(games: page, nextBefore: rest.count > page.count ? page.last?.completedAt : nil)
        }
        public func tiles(before: Int? = nil) -> CrewTiles {
            let rest = tiles.filter { before == nil || $0.number < before! }
            let page = Array(rest.prefix(Self.pages.tiles))
            return CrewTiles(tiles: page, stones: stones, nextBefore: rest.count > page.count ? page.last?.number : nil)
        }
    }

    /// The one crew of the lab, as a server for its page and its floor. Whatever else is asked for is not to be had.
    final class LabCrew: CrewsPort {
        static let crewId = "lab"
        private let solved: LabSolved
        private let crew: Crew

        init(_ count: Int) {
            solved = LabSolved(count, people: FloorFixture.people)
            crew = Crew(
                brief: CrewBrief(crewId: Self.crewId, name: "Sunday crew", people: FloorFixture.people),
                madeBy: FloorFixture.you, canRemove: FloorFixture.you, you: .init(invitations: .on, asked: []), on: [],
                lastSolvedAt: solved.last)
        }
        private func none<T>() -> CrewsAnswer<T> { .failure(CrewsFailure(.offline)) }

        func crews() async -> CrewsAnswer<[Crew]> { .success([crew]) }
        func crew(_ crewId: String) async -> CrewsAnswer<CrewPage> {
            let first = solved.games()
            return .success(
                CrewPage(
                    crew: crew, link: CrewLink(address: "https://crossy.party/crew/mM3nq0aVt8Lx2cYb7RkQzA"), games: first.games,
                    nextBefore: first.nextBefore))
        }
        func crewGames(_ crewId: String, before: String) async -> CrewsAnswer<CrewGames> { .success(solved.games(before: before)) }
        func crewTiles(_ crewId: String, before: Int?) async -> CrewsAnswer<CrewTiles> { .success(solved.tiles(before: before)) }
        func invitations(tag: String?) async -> CrewsAnswer<InvitationsAnswer> {
            .success(.list(Invitations(waiting: [], passed: [], ended: [], notices: []), tag: nil))
        }
        func updateMe(_ crewId: String, _ body: CrewMeRequest) async -> CrewsAnswer<Void> { .success(()) }

        func makeCrew(_ body: MakeCrewRequest) async -> CrewsAnswer<CrewAndPuzzle> { none() }
        func addPeople(to crewId: String, _ body: AddPeopleRequest) async -> CrewsAnswer<CrewAndPuzzle> { none() }
        func inviteCrew(_ crewId: String, to gameId: String) async -> CrewsAnswer<CrewAndPuzzle> { none() }
        func removePuzzle(_ gameId: String, from crewId: String) async -> CrewsAnswer<Void> { none() }
        func room(_ gameId: String) async -> CrewsAnswer<CrewRoom> { none() }
        func nameCrew(_ crewId: String, _ name: String?) async -> CrewsAnswer<Crew> { none() }
        func leave(_ crewId: String) async -> CrewsAnswer<Void> { none() }
        func remove(_ userId: String, from crewId: String) async -> CrewsAnswer<Void> { none() }
        func newLink(_ crewId: String) async -> CrewsAnswer<CrewLink> { none() }
        func joinPuzzle(_ gameId: String, of crewId: String) async -> CrewsAnswer<String> { none() }
        func joinMaking(_ waitingRoomId: String, of crewId: String) async -> CrewsAnswer<JoinedSlop> { none() }
        func linkView(_ token: CrewToken) async -> CrewsAnswer<CrewLinkView> { none() }
        func joinCrew(_ token: CrewToken) async -> CrewsAnswer<String> { none() }
        func joinInvitation(_ id: String) async -> CrewsAnswer<JoinedInvitation> { none() }
        func mark(_ id: String, _ mark: MarkInvitationRequest.Mark) async -> CrewsAnswer<Void> { none() }
        func startGame(puzzleId: String, crewId: String?) async -> CrewsAnswer<String> { none() }
    }
#endif
