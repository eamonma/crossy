// The crews routes' bodies (PROTOCOL.md section 12d): the Swift twin of
// packages/protocol/src/crews/wire.ts, read as read.ts beside it reads them. Times stay ISO 8601
// strings (WireTime compares them).
//
// INV-6: a crew's puzzle is seen by people who are not in its room and may still want to solve it. No
// type here has a field for a letter, a clue or a room's invite code. A mask holding anything but
// squares does not read, and a field nobody knows is dropped.

/// The limits of section 12d.
public enum CrewLimits {
    /// The most chairs a crew has: its people and the questions not yet answered.
    public static let chairs = 12
    /// The most crews one person is in.
    public static let crewsEach = 20
}

/// The names in `MeResponse.features` this app looks for. Any other is ignored.
public enum AccountFeature {
    public static let crews = "crews"
    public static let studio = "studio"
}

// MARK: - The link

/// The secret in a crew's link: 128 random bits as 22 characters of base64url. It never reaches a log
/// or an analytics event, so nothing prints it.
public struct CrewToken: Sendable, Hashable, Unprinted {
    public let value: String

    /// Nil for a string that could not be one, which is then sent nowhere.
    public init?(_ text: String) {
        let bytes = text.utf8
        guard bytes.count == 22, bytes.allSatisfy(Self.isBase64url) else { return nil }
        value = text
    }

    private static func isBase64url(_ byte: UInt8) -> Bool {
        switch byte {
        case 0x30...0x39, 0x41...0x5A, 0x61...0x7A: return true
        default: return byte == UInt8(ascii: "-") || byte == UInt8(ascii: "_")
        }
    }
}

/// A crew's link, whole, to share. Not printed, as the token in it is not.
public struct CrewLink: Sendable, Equatable, Unprinted {
    public let address: String

    public init(address: String) {
        self.address = address
    }
}

// MARK: - People

/// Someone with a chair at the table.
public struct CrewPerson: Sendable, Equatable, Codable {
    public let userId: String
    /// Nil for an account that has not chosen a name, which the app reads "Someone".
    public let name: String?
    public let avatarUrl: String?
    /// Their colour in this crew, a roster slot from 0 to 11.
    public let slot: Int
    /// Nil for someone who has not answered.
    public let joinedAt: String?
    /// They have been asked and have not come in. Never says whether they have pressed Not now.
    public let asked: Bool

    public init(
        userId: String, name: String?, avatarUrl: String?, slot: Int, joinedAt: String?, asked: Bool
    ) {
        self.userId = userId
        self.name = name
        self.avatarUrl = avatarUrl
        self.slot = slot
        self.joinedAt = joinedAt
        self.asked = asked
    }

    public init(from decoder: any Decoder) throws {
        let o = try decoder.container(keyedBy: CodingKeys.self)
        userId = try o.decode(String.self, forKey: .userId)
        name = try o.decodeIfPresent(String.self, forKey: .name)
        avatarUrl = try o.decodeIfPresent(String.self, forKey: .avatarUrl)
        slot = try o.slot(forKey: .slot)
        joinedAt = try o.timeIfPresent(forKey: .joinedAt)
        asked = try o.decode(Bool.self, forKey: .asked)
    }
}

extension KeyedDecodingContainer {
    /// A colour in the identity roster, 0 to 11.
    fileprivate func slot(forKey key: Key) throws -> Int {
        let slot = try decode(Int.self, forKey: key)
        guard (0..<12).contains(slot) else { throw unreadable(key, "not a slot") }
        return slot
    }
}

/// A crew as it is named and drawn beside something else.
public struct CrewBrief: Sendable, Equatable, Codable {
    public let crewId: String
    /// Nil when nobody named it. The app then says its people (CrossyCrews `crewTitle`).
    public let name: String?
    /// In the order their chairs were set.
    public let people: [CrewPerson]

    public init(crewId: String, name: String?, people: [CrewPerson]) {
        self.crewId = crewId
        self.name = name
        self.people = people
    }

    public init(from decoder: any Decoder) throws {
        let o = try decoder.container(keyedBy: CodingKeys.self)
        crewId = try o.decode(String.self, forKey: .crewId)
        name = try o.decodeIfPresent(String.self, forKey: .name)
        people = try o.rows(forKey: .people)
    }
}

/// `crew` of `GET /games/{id}`: the crew a room's puzzle is in, for somebody in it.
public struct RoomCrew: Sendable, Equatable, Codable {
    public let brief: CrewBrief
    /// The reader may take the puzzle out of the crew. False from a server that has no way to.
    public let canRemovePuzzle: Bool

    public var crewId: String { brief.crewId }
    public var people: [CrewPerson] { brief.people }

    public init(brief: CrewBrief, canRemovePuzzle: Bool) {
        self.brief = brief
        self.canRemovePuzzle = canRemovePuzzle
    }

    private enum CodingKeys: String, CodingKey {
        case canRemovePuzzle
    }

    public init(from decoder: any Decoder) throws {
        brief = try CrewBrief(from: decoder)
        let o = try decoder.container(keyedBy: CodingKeys.self)
        canRemovePuzzle = try o.decodeIfPresent(Bool.self, forKey: .canRemovePuzzle) ?? false
    }

    public func encode(to encoder: any Encoder) throws {
        try brief.encode(to: encoder)
        var o = encoder.container(keyedBy: CodingKeys.self)
        try o.encode(canRemovePuzzle, forKey: .canRemovePuzzle)
    }
}

/// A crew by its name alone: on a row of `GET /games`, and for somebody removed from it.
public struct CrewName: Sendable, Equatable, Codable {
    public let crewId: String
    public let name: String?

    public init(crewId: String, name: String?) {
        self.crewId = crewId
        self.name = name
    }
}

// MARK: - Puzzles

/// A puzzle as someone outside its room may see it: its name and its pattern of black squares.
public struct CrewPuzzleFace: Sendable, Equatable, Decodable {
    public let gameId: String
    public let title: String?
    public let rows: Int
    public let cols: Int
    /// `#` a block and `.` a square, a string for each row.
    public let mask: [String]

    public init(gameId: String, title: String?, rows: Int, cols: Int, mask: [String]) {
        self.gameId = gameId
        self.title = title
        self.rows = rows
        self.cols = cols
        self.mask = mask
    }

    private enum CodingKeys: String, CodingKey {
        case gameId, title, rows, cols, mask
    }

    public init(from decoder: any Decoder) throws {
        let o = try decoder.container(keyedBy: CodingKeys.self)
        gameId = try o.decode(String.self, forKey: .gameId)
        title = try o.decodeIfPresent(String.self, forKey: .title)
        rows = try o.decode(Int.self, forKey: .rows)
        cols = try o.decode(Int.self, forKey: .cols)
        mask = try o.decode([String].self, forKey: .mask)
        let width = cols
        let squares = mask.allSatisfy { line in
            line.utf8.count == width && line.utf8.allSatisfy { $0 == 0x23 || $0 == 0x2E }
        }
        guard mask.count == rows, squares else { throw o.unreadable(.mask, "not a mask") }
    }
}

/// A crew's puzzle that is being solved.
public struct CrewPuzzleOn: Sendable, Equatable, Decodable {
    public let face: CrewPuzzleFace
    public let startedBy: String
    public let startedAt: String
    /// The crew's people who have the room open. Nil when the API could not find out, which is not
    /// nobody.
    public let here: [String]?
    /// The caller has a seat in the room.
    public let inRoom: Bool

    public init(
        face: CrewPuzzleFace, startedBy: String, startedAt: String, here: [String]?, inRoom: Bool
    ) {
        self.face = face
        self.startedBy = startedBy
        self.startedAt = startedAt
        self.here = here
        self.inRoom = inRoom
    }

    private enum CodingKeys: String, CodingKey {
        case startedBy, startedAt, here, inRoom
    }

    public init(from decoder: any Decoder) throws {
        let o = try decoder.container(keyedBy: CodingKeys.self)
        face = try CrewPuzzleFace(from: decoder)
        startedBy = try o.decode(String.self, forKey: .startedBy)
        startedAt = try o.time(forKey: .startedAt)
        here = try o.decodeIfPresent([String].self, forKey: .here)
        inRoom = try o.decode(Bool.self, forKey: .inRoom)
    }
}

/// A puzzle Slop is making for a crew. INV-6: no title and no pattern, which are the waiting room's for
/// whoever comes in. Not printed, as nothing that holds the words is (INV-S11).
public struct CrewMaking: Sendable, Equatable, Decodable, Unprinted {
    public let waitingRoomId: String
    /// A user id.
    public let askedBy: String
    public let askedAt: String
    /// Squares a side: 9 or 15.
    public let size: Int
    public let level: SlopLevel
    /// Nil until Slop has read the words and passed them, and always when they are kept.
    public let words: String?
    /// The crew's people in the waiting room now.
    public let here: [String]
    /// The caller is in the waiting room.
    public let inRoom: Bool

    public init(
        waitingRoomId: String, askedBy: String, askedAt: String, size: Int, level: SlopLevel,
        words: String?, here: [String], inRoom: Bool
    ) {
        self.waitingRoomId = waitingRoomId
        self.askedBy = askedBy
        self.askedAt = askedAt
        self.size = size
        self.level = level
        self.words = words
        self.here = here
        self.inRoom = inRoom
    }

    private enum CodingKeys: String, CodingKey {
        case waitingRoomId, askedBy, askedAt, size, level, words, here, inRoom
    }

    public init(from decoder: any Decoder) throws {
        let o = try decoder.container(keyedBy: CodingKeys.self)
        waitingRoomId = try o.decode(String.self, forKey: .waitingRoomId)
        askedBy = try o.decode(String.self, forKey: .askedBy)
        askedAt = try o.time(forKey: .askedAt)
        size = try o.slopSize(forKey: .size)
        level = try o.decode(SlopLevel.self, forKey: .level)
        words = try o.decodeIfPresent(String.self, forKey: .words)
        here = try o.decode([String].self, forKey: .here)
        inRoom = try o.decode(Bool.self, forKey: .inRoom)
    }
}

/// How a puzzle was solved, as someone who was not there may know it.
public struct CrewSolve: Sendable, Equatable, Decodable {
    /// Active seconds, or the wall clock for a room from before they were counted. Nil if unknown.
    public let seconds: Double?
    /// Which of the crew's people had a seat when it was solved.
    public let by: [String]
    /// How many others had one. They are not named.
    public let others: Int

    public init(seconds: Double?, by: [String], others: Int) {
        self.seconds = seconds
        self.by = by
        self.others = others
    }
}

/// One of "Puzzles together".
public struct CrewPuzzleSolved: Sendable, Equatable, Decodable {
    public let face: CrewPuzzleFace
    public let solve: CrewSolve
    public let completedAt: String
    /// The caller has a seat in the room and can go in.
    public let open: Bool
    /// The caller may take the puzzle out of the crew. False from a server that has no way to.
    public let canRemovePuzzle: Bool

    public init(
        face: CrewPuzzleFace, solve: CrewSolve, completedAt: String, open: Bool, canRemovePuzzle: Bool = false
    ) {
        self.face = face
        self.solve = solve
        self.completedAt = completedAt
        self.open = open
        self.canRemovePuzzle = canRemovePuzzle
    }

    private enum CodingKeys: String, CodingKey {
        case completedAt, open, canRemovePuzzle
    }

    public init(from decoder: any Decoder) throws {
        let o = try decoder.container(keyedBy: CodingKeys.self)
        face = try CrewPuzzleFace(from: decoder)
        solve = try CrewSolve(from: decoder)
        completedAt = try o.time(forKey: .completedAt)
        open = try o.decode(Bool.self, forKey: .open)
        canRemovePuzzle = try o.decodeIfPresent(Bool.self, forKey: .canRemovePuzzle) ?? false
    }
}

// MARK: - Crews

/// What a person's switch says. About the caller alone, and told to nobody else.
public enum CrewInvitations: Sendable, Equatable, Decodable {
    case on
    case muted
    case quiet
    /// Something a newer server says. The crew still reads.
    case other(String)

    public init(from decoder: any Decoder) throws {
        let word = try decoder.singleValueContainer().decode(String.self)
        switch word {
        case "on": self = .on
        case "muted": self = .muted
        case "quiet": self = .quiet
        default: self = .other(word)
        }
    }
}

public struct Crew: Sendable, Equatable, Decodable {
    public struct You: Sendable, Equatable, Decodable {
        public let invitations: CrewInvitations
        /// The people the caller asked who have not answered, and may take back.
        public let asked: [String]

        public init(invitations: CrewInvitations, asked: [String]) {
            self.invitations = invitations
            self.asked = asked
        }

        private enum CodingKeys: String, CodingKey {
            case invitations, asked
        }

        public init(from decoder: any Decoder) throws {
            let o = try decoder.container(keyedBy: CodingKeys.self)
            invitations = try o.decode(CrewInvitations.self, forKey: .invitations)
            // A server from before people could be added does not say.
            asked = try o.decodeIfPresent([String].self, forKey: .asked) ?? []
        }
    }

    public let brief: CrewBrief
    /// Who made it, who may have left since.
    public let madeBy: String
    /// Who can remove people: whoever has been in longest.
    public let canRemove: String
    public let you: You
    /// Puzzles being solved, newest first.
    public let on: [CrewPuzzleOn]
    /// Puzzles being made, newest first.
    public let making: [CrewMaking]
    public let lastSolvedAt: String?

    public var crewId: String { brief.crewId }
    public var name: String? { brief.name }
    public var people: [CrewPerson] { brief.people }

    public init(
        brief: CrewBrief, madeBy: String, canRemove: String, you: You, on: [CrewPuzzleOn],
        making: [CrewMaking] = [], lastSolvedAt: String?
    ) {
        self.brief = brief
        self.madeBy = madeBy
        self.canRemove = canRemove
        self.you = you
        self.on = on
        self.making = making
        self.lastSolvedAt = lastSolvedAt
    }

    private enum CodingKeys: String, CodingKey {
        case madeBy, canRemove, you, on, making, lastSolvedAt
    }

    public init(from decoder: any Decoder) throws {
        let o = try decoder.container(keyedBy: CodingKeys.self)
        brief = try CrewBrief(from: decoder)
        madeBy = try o.decode(String.self, forKey: .madeBy)
        canRemove = try o.decode(String.self, forKey: .canRemove)
        you = try o.decode(You.self, forKey: .you)
        on = try o.rows(forKey: .on)
        // A server from before a crew could wait together does not say.
        making = o.contains(.making) ? try o.rows(forKey: .making) : []
        lastSolvedAt = try o.timeIfPresent(forKey: .lastSolvedAt)
    }
}

/// `GET /crews`: the caller's, most recently played first.
public struct CrewList: Sendable, Equatable, Decodable {
    public let crews: [Crew]

    public init(crews: [Crew]) {
        self.crews = crews
    }

    private enum CodingKeys: String, CodingKey {
        case crews
    }

    public init(from decoder: any Decoder) throws {
        crews = try decoder.container(keyedBy: CodingKeys.self).rows(forKey: .crews)
    }
}

/// `GET /crews/{id}/games`: solved puzzles, newest first, ten at a time.
public struct CrewGames: Sendable, Equatable, Decodable {
    public let games: [CrewPuzzleSolved]
    /// Pass it as `before` for the next page. Nil on the last.
    public let nextBefore: String?

    public init(games: [CrewPuzzleSolved], nextBefore: String?) {
        self.games = games
        self.nextBefore = nextBefore
    }

    private enum CodingKeys: String, CodingKey {
        case games, nextBefore
    }

    public init(from decoder: any Decoder) throws {
        let o = try decoder.container(keyedBy: CodingKeys.self)
        games = try o.rows(forKey: .games)
        nextBefore = try o.timeIfPresent(forKey: .nextBefore)
    }
}

/// `GET /crews/{id}`: the crew's page.
public struct CrewPage: Sendable, Equatable, Decodable {
    public let crew: Crew
    /// Only this and a new link's answer carry it.
    public let link: CrewLink
    /// The ten latest.
    public let games: [CrewPuzzleSolved]
    public let nextBefore: String?

    public init(crew: Crew, link: CrewLink, games: [CrewPuzzleSolved], nextBefore: String?) {
        self.crew = crew
        self.link = link
        self.games = games
        self.nextBefore = nextBefore
    }

    private enum CodingKeys: String, CodingKey {
        case crew
    }

    public init(from decoder: any Decoder) throws {
        let o = try decoder.container(keyedBy: CodingKeys.self)
        crew = try o.decode(Crew.self, forKey: .crew)
        link = try CrewLinkAnswer(from: decoder).link
        let page = try CrewGames(from: decoder)
        games = page.games
        nextBefore = page.nextBefore
    }
}

/// `PATCH /crews/{id}`.
public struct CrewAnswer: Sendable, Equatable, Decodable {
    public let crew: Crew
}

/// Which crew has the puzzle of a finished room.
public enum PuzzleIn: Sendable, Equatable {
    case crew(RoomCrew)
    /// None that the caller is in. There may be another, and they are not told.
    case nowhere
    /// A server from before puzzles could be added by themselves does not say.
    case unsaid
}

/// `POST /crews`, `POST /crews/{id}/people`.
public struct CrewAndPuzzle: Sendable, Equatable, Decodable {
    public let crew: Crew
    /// Where the puzzle of `fromGameId` is now. Another press may have put it in another crew.
    public let puzzleIn: PuzzleIn

    public init(crew: Crew, puzzleIn: PuzzleIn) {
        self.crew = crew
        self.puzzleIn = puzzleIn
    }

    private enum CodingKeys: String, CodingKey {
        case crew, puzzleIn
    }

    public init(from decoder: any Decoder) throws {
        let o = try decoder.container(keyedBy: CodingKeys.self)
        crew = try o.decode(Crew.self, forKey: .crew)
        guard o.contains(.puzzleIn) else {
            puzzleIn = .unsaid
            return
        }
        puzzleIn = try o.decodeIfPresent(RoomCrew.self, forKey: .puzzleIn).map(PuzzleIn.crew) ?? .nowhere
    }
}

/// `POST /crews/{id}/link`.
public struct CrewLinkAnswer: Sendable, Equatable, Decodable {
    public let link: CrewLink

    private enum CodingKeys: String, CodingKey {
        case link
    }

    public init(from decoder: any Decoder) throws {
        let o = try decoder.container(keyedBy: CodingKeys.self)
        link = CrewLink(address: try o.decode(String.self, forKey: .link))
    }
}

/// `GET /crews/link/{token}`, to anyone who holds the link, signed out included.
public struct CrewLinkView: Sendable, Equatable, Decodable {
    public let name: String?
    /// The people in it, not those only asked: they have not said they are part of this.
    public let people: [CrewLinkPerson]
    /// No chair is free.
    public let full: Bool

    public init(name: String?, people: [CrewLinkPerson], full: Bool) {
        self.name = name
        self.people = people
        self.full = full
    }

    private enum CodingKeys: String, CodingKey {
        case name, people, full
    }

    public init(from decoder: any Decoder) throws {
        let o = try decoder.container(keyedBy: CodingKeys.self)
        name = try o.decodeIfPresent(String.self, forKey: .name)
        people = try o.rows(forKey: .people)
        full = try o.decode(Bool.self, forKey: .full)
    }
}

/// No id and no picture: a picture's address can be made from an email.
public struct CrewLinkPerson: Sendable, Equatable, Decodable {
    public let name: String?
    public let slot: Int

    public init(name: String?, slot: Int) {
        self.name = name
        self.slot = slot
    }

    private enum CodingKeys: String, CodingKey {
        case name, firstName, slot
    }

    public init(from decoder: any Decoder) throws {
        let o = try decoder.container(keyedBy: CodingKeys.self)
        // A server from before `name` sends only the other.
        name = try o.decodeIfPresent(String.self, forKey: o.contains(.name) ? .name : .firstName)
        slot = try o.slot(forKey: .slot)
    }
}

// MARK: - Requests

/// `POST /crews`. People can only be asked from a finished room, so `people` needs `fromGameId`.
public struct MakeCrewRequest: Sendable, Equatable, Encodable {
    public let name: String?
    public let fromGameId: String?
    public let people: [String]?

    public init(name: String? = nil, fromGameId: String? = nil, people: [String]? = nil) {
        self.name = name
        self.fromGameId = fromGameId
        self.people = people
    }
}

/// `POST /crews/{id}/people`: ask people from a finished room into a crew that exists.
public struct AddPeopleRequest: Sendable, Equatable, Encodable {
    public let fromGameId: String
    /// May be empty: the room then joins the crew's puzzles and nobody is asked.
    public let people: [String]

    public init(fromGameId: String, people: [String]) {
        self.fromGameId = fromGameId
        self.people = people
    }
}

/// `PATCH /crews/{id}`. Nil takes the name off, and is sent as null: leaving it out would not.
public struct NameCrewRequest: Sendable, Equatable, Encodable {
    public let name: String?

    public init(name: String?) {
        self.name = name
    }

    private enum CodingKeys: String, CodingKey {
        case name
    }

    public func encode(to encoder: any Encoder) throws {
        var o = encoder.container(keyedBy: CodingKeys.self)
        try o.encode(name, forKey: .name)
    }
}

/// `PATCH /crews/{id}/me`: the switch, or that home has said something.
public enum CrewMeRequest: Sendable, Equatable, Encodable {
    case invitations(on: Bool)
    case seen(CrewNotice.Kind)

    private enum CodingKeys: String, CodingKey {
        case invitations, seen
    }

    public func encode(to encoder: any Encoder) throws {
        var o = encoder.container(keyedBy: CodingKeys.self)
        switch self {
        case .invitations(let on): try o.encode(on ? "on" : "muted", forKey: .invitations)
        case .seen(let kind): try o.encode(kind.rawValue, forKey: .seen)
        }
    }
}

/// `POST /crews/join`.
public struct JoinCrewRequest: Sendable, Equatable, Encodable {
    public let token: CrewToken

    public init(token: CrewToken) {
        self.token = token
    }

    private enum CodingKeys: String, CodingKey {
        case token
    }

    public func encode(to encoder: any Encoder) throws {
        var o = encoder.container(keyedBy: CodingKeys.self)
        try o.encode(token.value, forKey: .token)
    }
}
