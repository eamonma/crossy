// `GET /invitations` and what answers one (PROTOCOL.md section 12d, "The list"). A row of a kind this
// build does not know, or that is over in a way it does not know, is dropped alone: there would be
// nothing true to say about it.

/// How full a board is, as an invitation to it says so (PROTOCOL.md section 12d, "How full the board is"). The
/// server counts. INV-6: a coarse part of the squares, right or wrong, and never which or what.
public enum FilledPart: String, Sendable, Equatable, CaseIterable {
    case quarter, third, half, twoThirds, threeQuarters, nearly
}

/// A puzzle someone is invited to, one that is still being made, or the question whether to join a crew.
public struct Invitation: Sendable, Equatable, Decodable {
    public struct Asker: Sendable, Equatable, Decodable {
        public let userId: String
        public let name: String?
        /// False when they have left.
        public let inCrew: Bool

        public init(userId: String, name: String?, inCrew: Bool) {
            self.userId = userId
            self.name = name
            self.inCrew = inCrew
        }
    }

    /// The puzzle, as someone outside its room may see it.
    public struct Puzzle: Sendable, Equatable, Decodable {
        public let face: CrewPuzzleFace
        /// The crew's people who have the room open. Nil when the API could not find out.
        public let here: [String]?
        /// About how much of the board holds something. Nil where there is too little to say, once the puzzle is
        /// over, and for a word this build does not know.
        public let filled: FilledPart?

        public init(face: CrewPuzzleFace, here: [String]?, filled: FilledPart? = nil) {
            self.face = face
            self.here = here
            self.filled = filled
        }

        private enum CodingKeys: String, CodingKey {
            case here, filled
        }

        public init(from decoder: any Decoder) throws {
            let o = try decoder.container(keyedBy: CodingKeys.self)
            face = try CrewPuzzleFace(from: decoder)
            here = try o.decodeIfPresent([String].self, forKey: .here)
            // Whatever a newer server says here, the invitation is still one.
            filled = (try? o.decodeIfPresent(String.self, forKey: .filled)).flatMap(FilledPart.init(rawValue:))
        }
    }

    /// A puzzle Slop is still making, as someone invited to its wait may see it: no title and no pattern
    /// (INV-6). Not printed, as nothing that holds the words is (INV-S11).
    public struct Wait: Sendable, Equatable, Decodable, Unprinted {
        public let waitingRoomId: String
        /// Squares a side: 9 or 15.
        public let size: Int
        public let level: SlopLevel
        /// Nil until Slop has read the words and passed them, and always when they are kept.
        public let words: String?
        /// The crew's people in the waiting room now.
        public let here: [String]

        public init(waitingRoomId: String, size: Int, level: SlopLevel, words: String?, here: [String]) {
            self.waitingRoomId = waitingRoomId
            self.size = size
            self.level = level
            self.words = words
            self.here = here
        }

        private enum CodingKeys: String, CodingKey {
            case waitingRoomId, size, level, words, here
        }

        public init(from decoder: any Decoder) throws {
            let o = try decoder.container(keyedBy: CodingKeys.self)
            waitingRoomId = try o.decode(String.self, forKey: .waitingRoomId)
            size = try o.slopSize(forKey: .size)
            level = try o.decode(SlopLevel.self, forKey: .level)
            words = try o.decodeIfPresent(String.self, forKey: .words)
            here = try o.decode([String].self, forKey: .here)
        }
    }

    public enum Subject: Sendable, Equatable {
        case puzzle(Puzzle)
        /// When the puzzle lands the same invitation, with the same id, is to the puzzle.
        case wait(Wait)
        case crew
    }

    public let invitationId: String
    public let askedAt: String
    /// Nil when that account is gone.
    public let askedBy: Asker?
    public let crew: CrewBrief
    /// The finished room this follows, for someone who is not in the crew. Nil for anyone in it.
    public let fromGameId: String?
    public let subject: Subject

    public init(
        invitationId: String, askedAt: String, askedBy: Asker?, crew: CrewBrief,
        fromGameId: String?, subject: Subject
    ) {
        self.invitationId = invitationId
        self.askedAt = askedAt
        self.askedBy = askedBy
        self.crew = crew
        self.fromGameId = fromGameId
        self.subject = subject
    }

    private enum CodingKeys: String, CodingKey {
        case invitationId, kind, askedAt, askedBy, crew, fromGameId, game, wait
    }

    public init(from decoder: any Decoder) throws {
        let o = try decoder.container(keyedBy: CodingKeys.self)
        invitationId = try o.decode(String.self, forKey: .invitationId)
        askedAt = try o.time(forKey: .askedAt)
        askedBy = try o.decodeIfPresent(Asker.self, forKey: .askedBy)
        crew = try o.decode(CrewBrief.self, forKey: .crew)
        fromGameId = try o.decodeIfPresent(String.self, forKey: .fromGameId)
        switch try o.decode(String.self, forKey: .kind) {
        case "puzzle": subject = .puzzle(try o.decode(Puzzle.self, forKey: .game))
        case "wait": subject = .wait(try o.decode(Wait.self, forKey: .wait))
        case "crew": subject = .crew
        default: throw o.unreadable(.kind, "a kind this build does not know")
        }
    }
}

public struct WaitingInvitation: Sendable, Equatable, Decodable {
    public let invitation: Invitation
    /// Not yet put aside or seen, on any device.
    public let toast: Bool

    public init(invitation: Invitation, toast: Bool) {
        self.invitation = invitation
        self.toast = toast
    }

    private enum CodingKeys: String, CodingKey {
        case toast
    }

    public init(from decoder: any Decoder) throws {
        let o = try decoder.container(keyedBy: CodingKeys.self)
        invitation = try Invitation(from: decoder)
        toast = try o.decode(Bool.self, forKey: .toast)
    }
}

public struct PassedInvitation: Sendable, Equatable, Decodable {
    public let invitation: Invitation
    /// When Not now runs out. Nil for a puzzle, made or being made, kept until it is over.
    public let keptUntil: String?

    public init(invitation: Invitation, keptUntil: String?) {
        self.invitation = invitation
        self.keptUntil = keptUntil
    }

    private enum CodingKeys: String, CodingKey {
        case keptUntil
    }

    public init(from decoder: any Decoder) throws {
        let o = try decoder.container(keyedBy: CodingKeys.self)
        invitation = try Invitation(from: decoder)
        keptUntil = try o.timeIfPresent(forKey: .keptUntil)
    }
}

/// Over before they answered. INV-6: it says who solved the puzzle and never opens it.
public struct EndedInvitation: Sendable, Equatable, Decodable {
    public enum End: Sendable, Equatable {
        case solved(CrewSolve)
        /// By the room's host, when they are one of the crew.
        case closed(by: String?)
        case crewGone
    }

    public let invitation: Invitation
    public let end: End

    public init(invitation: Invitation, end: End) {
        self.invitation = invitation
        self.end = end
    }

    private enum CodingKeys: String, CodingKey {
        case how, solve, closedBy
    }

    public init(from decoder: any Decoder) throws {
        let o = try decoder.container(keyedBy: CodingKeys.self)
        invitation = try Invitation(from: decoder)
        switch (invitation.subject, try o.decode(String.self, forKey: .how)) {
        case (.puzzle, "solved"): end = .solved(try o.decode(CrewSolve.self, forKey: .solve))
        case (.puzzle, "closed"):
            end = .closed(by: try o.decodeIfPresent(String.self, forKey: .closedBy))
        case (.crew, "crewGone"): end = .crewGone
        default: throw o.unreadable(.how, "over in a way this build does not know")
        }
    }
}

/// Something home says once about a crew, which is not an invitation.
public enum CrewNotice: Sendable, Equatable, Decodable {
    public enum Kind: String, Sendable, Equatable {
        case quiet
        case removed
    }

    /// Invitations have stopped, since three in a row went by.
    case quiet(CrewBrief)
    /// They were removed. No people: who is in it is no longer theirs to see.
    case removed(CrewName)

    public var kind: Kind {
        switch self {
        case .quiet: return .quiet
        case .removed: return .removed
        }
    }

    public var crewId: String {
        switch self {
        case .quiet(let crew): return crew.crewId
        case .removed(let crew): return crew.crewId
        }
    }

    /// The id a notice is placed by (vectors/crews/placement.json).
    public var id: String { "\(kind.rawValue):\(crewId)" }

    private enum CodingKeys: String, CodingKey {
        case kind, crew
    }

    public init(from decoder: any Decoder) throws {
        let o = try decoder.container(keyedBy: CodingKeys.self)
        switch Kind(rawValue: try o.decode(String.self, forKey: .kind)) {
        case .quiet: self = .quiet(try o.decode(CrewBrief.self, forKey: .crew))
        case .removed: self = .removed(try o.decode(CrewName.self, forKey: .crew))
        case nil: throw o.unreadable(.kind, "a kind this build does not know")
        }
    }
}

/// `GET /invitations`: one person's own, newest first in each list.
public struct Invitations: Sendable, Equatable, Decodable {
    public let waiting: [WaitingInvitation]
    /// The newest 20.
    public let passed: [PassedInvitation]
    public let ended: [EndedInvitation]
    public let notices: [CrewNotice]

    public init(
        waiting: [WaitingInvitation], passed: [PassedInvitation], ended: [EndedInvitation],
        notices: [CrewNotice]
    ) {
        self.waiting = waiting
        self.passed = passed
        self.ended = ended
        self.notices = notices
    }

    private enum CodingKeys: String, CodingKey {
        case waiting, passed, ended, notices
    }

    public init(from decoder: any Decoder) throws {
        let o = try decoder.container(keyedBy: CodingKeys.self)
        waiting = try o.rows(forKey: .waiting)
        passed = try o.rows(forKey: .passed)
        ended = try o.rows(forKey: .ended)
        notices = try o.rows(forKey: .notices)
    }
}

/// `PATCH /invitations/{id}`.
public struct MarkInvitationRequest: Sendable, Equatable, Encodable {
    public enum Mark: String, Sendable, Equatable, Encodable {
        /// Not now.
        case passed
        /// Undoes it.
        case waiting
        /// The toast's cross, or the card seen.
        case aside
        /// Home has said that it is over.
        case told
    }

    public let mark: Mark

    public init(mark: Mark) {
        self.mark = mark
    }
}

/// What coming into a room answers.
public struct JoinedGame: Sendable, Equatable, Decodable {
    public let gameId: String
    /// Nil for a role this build does not know. They are in all the same.
    public let role: Role?

    public init(gameId: String, role: Role?) {
        self.gameId = gameId
        self.role = role
    }

    private enum CodingKeys: String, CodingKey {
        case gameId, role
    }

    public init(from decoder: any Decoder) throws {
        let o = try decoder.container(keyedBy: CodingKeys.self)
        gameId = try o.decode(String.self, forKey: .gameId)
        role = Role(rawValue: try o.decode(String.self, forKey: .role))
    }
}

/// `POST /crews/join`.
public struct JoinedCrew: Sendable, Equatable, Decodable {
    public let crewId: String

    public init(crewId: String) {
        self.crewId = crewId
    }
}

/// `POST /invitations/{id}/join`.
public enum JoinedInvitation: Sendable, Equatable, Decodable {
    case game(JoinedGame)
    /// The puzzle is still being made.
    case waitingRoom(String)
    case crew(crewId: String)

    public init(from decoder: any Decoder) throws {
        if let crew = try? JoinedCrew(from: decoder) {
            self = .crew(crewId: crew.crewId)
        } else if case .waitingRoom(let roomId)? = try? JoinedSlop(from: decoder) {
            self = .waitingRoom(roomId)
        } else {
            self = .game(try JoinedGame(from: decoder))
        }
    }
}
