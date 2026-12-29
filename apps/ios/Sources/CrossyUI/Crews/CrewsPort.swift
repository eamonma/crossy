// What the crews screens ask the server for (PROTOCOL.md section 12d), as a port: the composition root
// answers it with the REST client, a test or the offline walk with a stand-in. Every answer is a value or
// why there is none, never a throw, so each screen has a sentence for both.

import CrossyCrews
import CrossyProtocol

/// Why a call came to nothing: the server's own code, or one of a few kinds any call can meet.
public struct CrewsFailure: Error, Equatable, Sendable {
    public enum Why: Equatable, Sendable {
        /// The network, or a server that did not answer.
        case offline
        /// Asked too often.
        case busy
        case signedOut
        /// The route is not there for this account. Only `POST /crews` asks for the feature.
        case notOpen
        case code(APIErrorCode)
        /// Nothing a screen has words for.
        case unknown
    }

    public let why: Why
    /// `GAME_ENDED` and `INVITATION_ENDED`: how the thing ended.
    public let how: String?
    /// `CREW_KEPT`: the crew somebody has asked the reader into.
    public let crewId: String?

    public init(_ why: Why, how: String? = nil, crewId: String? = nil) {
        self.why = why
        self.how = how
        self.crewId = crewId
    }

    public func has(_ code: APIErrorCode) -> Bool { why == .code(code) }
}

/// `GET /invitations`: the list with its tag, or that nothing changed.
public enum InvitationsAnswer: Equatable, Sendable {
    case list(Invitations, tag: String?)
    case unchanged
}

public typealias CrewsAnswer<T> = Result<T, CrewsFailure>

public protocol CrewsPort: Sendable {
    func crews() async -> CrewsAnswer<[Crew]>
    func crew(_ crewId: String) async -> CrewsAnswer<CrewPage>
    func crewGames(_ crewId: String, before: String) async -> CrewsAnswer<CrewGames>
    /// The crew's solved puzzles where they lie round its table. Nil is the last laid.
    func crewTiles(_ crewId: String, before: Int?) async -> CrewsAnswer<CrewTiles>
    func makeCrew(_ body: MakeCrewRequest) async -> CrewsAnswer<CrewAndPuzzle>
    /// Whoever could not be asked is not in the answer, and the server does not say why. With nobody named it
    /// adds the room's puzzle to the crew and does nothing else.
    func addPeople(to crewId: String, _ body: AddPeopleRequest) async -> CrewsAnswer<CrewAndPuzzle>
    /// Invite the crew to a puzzle that is being solved. `puzzleIn` says which crew has it now.
    func inviteCrew(_ crewId: String, to gameId: String) async -> CrewsAnswer<CrewAndPuzzle>
    /// Take a puzzle out of the crew.
    func removePuzzle(_ gameId: String, from crewId: String) async -> CrewsAnswer<Void>
    /// The room as the server has it now.
    func room(_ gameId: String) async -> CrewsAnswer<CrewRoom>
    func nameCrew(_ crewId: String, _ name: String?) async -> CrewsAnswer<Crew>
    func updateMe(_ crewId: String, _ body: CrewMeRequest) async -> CrewsAnswer<Void>
    func leave(_ crewId: String) async -> CrewsAnswer<Void>
    /// Remove a person, or take a question back.
    func remove(_ userId: String, from crewId: String) async -> CrewsAnswer<Void>
    func newLink(_ crewId: String) async -> CrewsAnswer<CrewLink>
    /// Into the crew's puzzle with no invitation. Answers the room's id.
    func joinPuzzle(_ gameId: String, of crewId: String) async -> CrewsAnswer<String>
    /// Into the crew's puzzle being made with no invitation: the waiting room, or the game it has become.
    func joinMaking(_ waitingRoomId: String, of crewId: String) async -> CrewsAnswer<JoinedSlop>
    func linkView(_ token: CrewToken) async -> CrewsAnswer<CrewLinkView>
    /// Answers the crew's id, also for somebody already in.
    func joinCrew(_ token: CrewToken) async -> CrewsAnswer<String>
    func invitations(tag: String?) async -> CrewsAnswer<InvitationsAnswer>
    func joinInvitation(_ id: String) async -> CrewsAnswer<JoinedInvitation>
    func mark(_ id: String, _ mark: MarkInvitationRequest.Mark) async -> CrewsAnswer<Void>
    /// A room on a puzzle, for a crew or for anyone with its link. Answers the room's id.
    func startGame(puzzleId: String, crewId: String?) async -> CrewsAnswer<String>
}
