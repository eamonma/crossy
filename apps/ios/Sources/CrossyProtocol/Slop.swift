// The Slop routes' bodies (PROTOCOL.md section 12e): the Swift twin of packages/protocol/src/slop/wire.ts,
// read as read.ts beside it reads them. Times stay ISO 8601 strings.
//
// INV-6: while a puzzle is being made the server knows its letters and its clues, and nobody is told one
// before the game. No type here has a field for either, or for a room's invite code. A pattern holding
// anything but squares is no pattern, and a field nobody knows is dropped.
//
// What somebody typed may be private, so nothing that holds the words is printed (INV-S11).

extension AccountFeature {
    /// Asking for a puzzle. Waiting, joining by the link and playing ask for no feature.
    public static let slop = "slop"
}

// MARK: - The link

/// The secret in a waiting room's link: 128 random bits as 22 characters of base64url, as a crew's is.
public struct SlopToken: Sendable, Hashable, Unprinted {
    public let value: String

    /// Nil for a string that could not be one, which is then sent nowhere.
    public init?(_ text: String) {
        guard let token = CrewToken(text) else { return nil }
        value = token.value
    }

    /// The token at the end of a waiting room's link, whole as the server writes it.
    public init?(link: String) {
        self.init(String(link.split(separator: "/", omittingEmptySubsequences: false).last ?? ""))
    }
}

// MARK: - Asking

public enum SlopLevel: String, Sendable, Equatable, Codable, CaseIterable {
    case easy, medium, hard
}

/// `POST /slop/rooms`, `POST /slop/rooms/{id}/asks`.
public struct AskSlopRequest: Sendable, Equatable, Encodable, Unprinted {
    public let words: String
    /// Squares a side: 9 or 15.
    public let size: Int
    public let level: SlopLevel
    /// Keep the words from the friends in the room. Off says nothing, which leaves the choice open.
    public let keepsWords: Bool
    /// The crew that is asked with it (section 12d, "A puzzle being made"). Only for a new waiting room.
    public let crewId: String?

    public init(words: String, size: Int, level: SlopLevel, keepsWords: Bool, crewId: String? = nil) {
        self.words = words
        self.size = size
        self.level = level
        self.keepsWords = keepsWords
        self.crewId = crewId
    }

    private enum CodingKeys: String, CodingKey {
        case words, size, level, wordsPrivate, crewId
    }

    public func encode(to encoder: any Encoder) throws {
        var o = encoder.container(keyedBy: CodingKeys.self)
        try o.encode(words, forKey: .words)
        try o.encode(size, forKey: .size)
        try o.encode(level, forKey: .level)
        if keepsWords { try o.encode(true, forKey: .wordsPrivate) }
        try o.encodeIfPresent(crewId, forKey: .crewId)
    }
}

/// `GET /slop/asking`: whether this person can ask now. A hint: the ask itself decides.
public struct SlopAsking: Sendable, Equatable, Decodable {
    public let can: Bool
    /// `running`, `closed`, `dayFull` or `busy`. Nil when they can. One this app does not know is still a no.
    public let why: String?
    /// The first time they can ask for another, when `left` is 0.
    public let nextAt: String?
    /// How many more they can ask for now. Nil for an account that is not counted.
    public let left: Int?

    public init(can: Bool, why: String? = nil, nextAt: String? = nil, left: Int? = nil) {
        self.can = can
        self.why = why
        self.nextAt = nextAt
        self.left = left
    }

    private enum CodingKeys: String, CodingKey { case can, why, nextAt, left }

    public init(from decoder: any Decoder) throws {
        let o = try decoder.container(keyedBy: CodingKeys.self)
        can = try o.decode(Bool.self, forKey: .can)
        why = try o.decodeIfPresent(String.self, forKey: .why)
        nextAt = try o.timeIfPresent(forKey: .nextAt)
        left = try o.decodeIfPresent(Int.self, forKey: .left)
    }
}

/// `PATCH /slop/rooms/{id}/me`. Nil takes the square back, and is sent as null.
public struct SlopStartRequest: Sendable, Equatable, Encodable {
    public let start: Int?
    public init(start: Int?) { self.start = start }
    private enum CodingKeys: String, CodingKey { case start }
    public func encode(to encoder: any Encoder) throws {
        var o = encoder.container(keyedBy: CodingKeys.self)
        try o.encode(start, forKey: .start)
    }
}

/// `PATCH /slop/asks/{id}`, the one part of it this app changes.
public struct SlopKeepWordsRequest: Sendable, Equatable, Encodable {
    public let wordsPrivate: Bool
    public init(wordsPrivate: Bool) { self.wordsPrivate = wordsPrivate }
}

// MARK: - The waiting room

public struct SlopPerson: Sendable, Equatable, Decodable {
    public let userId: String
    /// Nil for an account that has not chosen a name.
    public let name: String?
    public let avatarUrl: String?
    public let here: Bool
    /// The square they picked to start on, row by row from 0.
    public let start: Int?

    public init(userId: String, name: String?, avatarUrl: String? = nil, here: Bool = true, start: Int? = nil) {
        self.userId = userId
        self.name = name
        self.avatarUrl = avatarUrl
        self.here = here
        self.start = start
    }
}

/// Where an ask has got to. `ready` is the game made. `stopped`, `failed` and `refused` are the end.
public enum SlopState: String, Sendable, Equatable {
    case queued, words, grid, clues, checks, ready, stopped, failed, refused
}

public enum SlopWhyFailed: String, Sendable, Equatable {
    case noCrossword, unfinished
}

/// A pattern the grid builder tried.
public struct SlopTry: Sendable, Equatable {
    /// Which try it was, from 1.
    public let n: Int
    /// `#` a black square and `.` a white one, a string for each row.
    public let mask: [String]

    public init(n: Int, mask: [String]) {
        self.n = n
        self.mask = mask
    }
}

/// The latest ask of a waiting room, as far as its reader may know it.
public struct SlopAsk: Sendable, Equatable, Unprinted {
    public var askId: String
    public var size: Int
    public var level: SlopLevel
    /// The middle time of recent puzzles of this size. Nil until enough have been made to say.
    public var usuallySeconds: Double?
    public var state: SlopState
    /// Why it failed, and nil otherwise.
    public var why: SlopWhyFailed?
    /// How many asks are in the line before this one.
    public var ahead: Int
    /// What was typed. Nil when this reader may not read it, or may not yet.
    public var words: String?
    /// The words are kept to the person who asked.
    public var wordsPrivate: Bool
    /// To the person who asked alone: the words name someone, which is why they are kept unless shown.
    public var namesSomeone: Bool
    public var title: String?
    public var idea: String?
    /// What Slop made of words it would not take as they were.
    public var turned: String?
    /// The last few patterns tried, in order.
    public var tries: [SlopTry]
    /// The pattern of the puzzle, once settled.
    public var mask: [String]?
    /// How many clues that pattern has.
    public var entries: Int?

    public init(
        askId: String, size: Int = 9, level: SlopLevel = .medium, usuallySeconds: Double? = nil,
        state: SlopState = .queued, why: SlopWhyFailed? = nil, ahead: Int = 0, words: String? = nil,
        wordsPrivate: Bool = false, namesSomeone: Bool = false, title: String? = nil, idea: String? = nil,
        turned: String? = nil, tries: [SlopTry] = [], mask: [String]? = nil, entries: Int? = nil
    ) {
        self.askId = askId
        self.size = size
        self.level = level
        self.usuallySeconds = usuallySeconds
        self.state = state
        self.why = why
        self.ahead = ahead
        self.words = words
        self.wordsPrivate = wordsPrivate
        self.namesSomeone = namesSomeone
        self.title = title
        self.idea = idea
        self.turned = turned
        self.tries = tries
        self.mask = mask
        self.entries = entries
    }
}

extension KeyedDecodingContainer {
    /// Squares a side: 9 or 15.
    func slopSize(forKey key: Key) throws -> Int {
        let size = try decode(Int.self, forKey: key)
        guard size == 9 || size == 15 else { throw unreadable(key, "not a size") }
        return size
    }
}

extension SlopAsk: Decodable {
    private enum CodingKeys: String, CodingKey {
        case askId, size, level, usuallySeconds, state, why, ahead, words, wordsPrivate, namesSomeone, title,
            idea, turned, tries, mask, entries
    }
    private struct TryRow: Decodable {
        let n: Int
        let mask: [String]
    }

    public init(from decoder: any Decoder) throws {
        let o = try decoder.container(keyedBy: CodingKeys.self)
        let size = try o.slopSize(forKey: .size)
        let settled = (try? o.decode([String].self, forKey: .mask)).flatMap { SlopMask.read($0, size: size) }
        self.init(
            askId: try o.decode(String.self, forKey: .askId), size: size,
            level: try o.decode(SlopLevel.self, forKey: .level),
            usuallySeconds: try o.decodeIfPresent(Double.self, forKey: .usuallySeconds),
            // One this build has never heard of reads as the first there is, so an older app waits.
            state: (try? o.decode(String.self, forKey: .state)).flatMap(SlopState.init) ?? .words,
            why: (try? o.decode(String.self, forKey: .why)).flatMap(SlopWhyFailed.init),
            ahead: try o.decode(Int.self, forKey: .ahead),
            words: try o.decodeIfPresent(String.self, forKey: .words),
            wordsPrivate: try o.decode(Bool.self, forKey: .wordsPrivate),
            namesSomeone: try o.decode(Bool.self, forKey: .namesSomeone),
            title: try o.decodeIfPresent(String.self, forKey: .title),
            idea: try o.decodeIfPresent(String.self, forKey: .idea),
            turned: try o.decodeIfPresent(String.self, forKey: .turned),
            tries: try o.rows(TryRow.self, forKey: .tries).compactMap { row in
                SlopMask.read(row.mask, size: size).map { SlopTry(n: row.n, mask: $0) }
            },
            mask: settled, entries: settled == nil ? nil : try o.decodeIfPresent(Int.self, forKey: .entries))
    }
}

/// `GET /slop/rooms/{id}`, and all that any screen is sent before the game.
public struct SlopWait: Sendable, Equatable, Unprinted {
    public var waitingRoomId: String
    /// The link, whole, to share. It ends in a secret.
    public var link: String
    /// Who asked.
    public var host: String
    /// In the order they came.
    public var people: [SlopPerson]
    public var ask: SlopAsk
    /// The game the puzzle became. Everyone in `people` when it was made has a seat in it.
    public var gameId: String?
    /// The waiting room's crew, to a reader in it. Nil for a room of no crew, and for anyone else, who is not
    /// told there is one.
    public var crew: CrewBrief?

    public init(
        waitingRoomId: String, link: String, host: String, people: [SlopPerson], ask: SlopAsk, gameId: String? = nil,
        crew: CrewBrief? = nil
    ) {
        self.waitingRoomId = waitingRoomId
        self.link = link
        self.host = host
        self.people = people
        self.ask = ask
        self.gameId = gameId
        self.crew = crew
    }
}

extension SlopWait: Decodable {
    private enum CodingKeys: String, CodingKey { case waitingRoomId, link, host, people, ask, gameId, crew }

    public init(from decoder: any Decoder) throws {
        let o = try decoder.container(keyedBy: CodingKeys.self)
        self.init(
            waitingRoomId: try o.decode(String.self, forKey: .waitingRoomId),
            link: try o.decode(String.self, forKey: .link), host: try o.decode(String.self, forKey: .host),
            people: try o.rows(forKey: .people), ask: try o.decode(SlopAsk.self, forKey: .ask),
            gameId: try o.decodeIfPresent(String.self, forKey: .gameId),
            crew: try o.decodeIfPresent(CrewBrief.self, forKey: .crew))
    }
}

/// A pattern as it is allowed in: black squares and white ones and nothing else (INV-6).
enum SlopMask {
    static func read(_ mask: [String], size: Int) -> [String]? {
        let isPattern =
            mask.count == size
            && mask.allSatisfy { row in row.utf8.count == size && row.utf8.allSatisfy { $0 == 0x23 || $0 == 0x2E } }
        return isPattern ? mask : nil
    }
}

// MARK: - What the link opens

/// `GET /slop/link/{token}`, to anyone who holds the link, signed out included. No id, no picture.
public struct SlopLinkView: Sendable, Equatable, Decodable, Unprinted {
    public enum State: String, Sendable, Equatable, Codable {
        case waiting, on, solved, closed, neverMade
    }
    public let state: State
    /// Names, whole, nil for an account without one. `host` is also nil when that account is gone.
    public let host: String?
    /// Who is waiting, then who has a seat, then who had one when the puzzle was solved.
    public let people: [String?]
    public let title: String?
    public let words: String?
    public let wordsPrivate: Bool

    public init(
        state: State, host: String?, people: [String?], title: String? = nil, words: String? = nil,
        wordsPrivate: Bool = false
    ) {
        self.state = state
        self.host = host
        self.people = people
        self.title = title
        self.words = words
        self.wordsPrivate = wordsPrivate
    }

    private enum CodingKeys: String, CodingKey { case state, host, people, title, words, wordsPrivate }

    public init(from decoder: any Decoder) throws {
        let o = try decoder.container(keyedBy: CodingKeys.self)
        self.init(
            state: try o.decode(State.self, forKey: .state),
            host: try o.decodeIfPresent(String.self, forKey: .host),
            people: try o.decode([String?].self, forKey: .people),
            title: try o.decodeIfPresent(String.self, forKey: .title),
            words: try o.decodeIfPresent(String.self, forKey: .words),
            wordsPrivate: try o.decode(Bool.self, forKey: .wordsPrivate))
    }
}

/// `POST /slop/link/{token}/join`.
public enum JoinedSlop: Sendable, Equatable, Decodable {
    case waitingRoom(String)
    case game(String)

    private enum CodingKeys: String, CodingKey { case waitingRoomId, gameId }

    public init(from decoder: any Decoder) throws {
        let o = try decoder.container(keyedBy: CodingKeys.self)
        if let gameId = try? o.decode(String.self, forKey: .gameId) {
            self = .game(gameId)
        } else {
            self = .waitingRoom(try o.decode(String.self, forKey: .waitingRoomId))
        }
    }
}
