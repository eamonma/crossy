// Asking one person about one clue (PROTOCOL.md section 12h): the Swift twin of
// packages/protocol/src/asks/wire.ts. An ask is a person, a clue and a time, for the person asked alone.
//
// INV-6: it carries the clue's own words and no letter, no pattern of a word and no room's invite code.
// No type here has a field for any of those, and a field nobody knows is dropped.

/// One of a puzzle's clues, by its number and direction.
public struct ClueName: Sendable, Equatable, Hashable, Codable {
    public let number: Int
    public let direction: Direction

    public init(number: Int, direction: Direction) {
        self.number = number
        self.direction = direction
    }
}

/// `POST /games/{id}/asks`: the person asked, and about which clue. The answer is `204` and nothing else.
public struct AskRequest: Sendable, Equatable, Encodable {
    public let userId: String
    public let clue: ClueName
    /// Whether the clue is filled in on the asker's own live board. Nil says nothing.
    public let filled: Bool?

    public init(userId: String, clue: ClueName, filled: Bool? = nil) {
        self.userId = userId
        self.clue = clue
        self.filled = filled
    }
}

/// `POST /games/{id}/asks/visited`, the reader has been on a clue and left it, or left the room, and
/// `POST /games/{id}/asks/dismissed`, they are done with it.
public struct EndAsksRequest: Sendable, Equatable, Encodable {
    public let clue: ClueName
    /// The latest ask about it that this app had.
    public let askedAt: String

    public init(clue: ClueName, askedAt: String) {
        self.clue = clue
        self.askedAt = askedAt
    }
}

/// Whoever asked.
public struct Asker: Sendable, Equatable, Decodable {
    public let userId: String
    /// Nil for an account that has not chosen a name, which the app reads "Someone".
    public let name: String?
    public let avatarUrl: String?
    /// The colour the room keeps for them (section 12g). Nil for a seat from before rooms kept one.
    public let slot: Int?

    public init(userId: String, name: String?, avatarUrl: String?, slot: Int?) {
        self.userId = userId
        self.name = name
        self.avatarUrl = avatarUrl
        self.slot = slot
    }

    private enum CodingKeys: String, CodingKey {
        case userId, name, avatarUrl, slot
    }

    public init(from decoder: any Decoder) throws {
        let o = try decoder.container(keyedBy: CodingKeys.self)
        userId = try o.decode(String.self, forKey: .userId)
        name = try o.decodeIfPresent(String.self, forKey: .name)
        avatarUrl = try o.decodeIfPresent(String.self, forKey: .avatarUrl)
        // A colour nobody knows is no colour, and never costs the ask.
        let kept = try? o.decodeIfPresent(Int.self, forKey: .slot)
        slot = kept.flatMap { (0..<12).contains($0) ? $0 : nil }
    }
}

/// One ask.
public struct ClueAsk: Sendable, Equatable, Decodable {
    public let clue: ClueName
    /// The clue's words, without its runs.
    public let text: String
    public let by: Asker
    /// The last time they asked it.
    public let askedAt: String
    /// The clue was filled in then, so the ask waits until the reader has been on the clue.
    public let wasFilled: Bool

    public init(clue: ClueName, text: String, by: Asker, askedAt: String, wasFilled: Bool = false) {
        self.clue = clue
        self.text = text
        self.by = by
        self.askedAt = askedAt
        self.wasFilled = wasFilled
    }

    private enum CodingKeys: String, CodingKey {
        case clue, by, askedAt, wasFilled
    }

    private enum ClueKeys: String, CodingKey {
        case text
    }

    public init(from decoder: any Decoder) throws {
        let o = try decoder.container(keyedBy: CodingKeys.self)
        clue = try o.decode(ClueName.self, forKey: .clue)
        text = try o.nestedContainer(keyedBy: ClueKeys.self, forKey: .clue).decode(String.self, forKey: .text)
        by = try o.decode(Asker.self, forKey: .by)
        askedAt = try o.time(forKey: .askedAt)
        // A server from before a filled clue could be asked about does not say.
        wasFilled = try o.decodeIfPresent(Bool.self, forKey: .wasFilled) ?? false
    }
}

extension ClueAsk {
    /// Whether an ask is over because the reader has been on its clue (vectors/asks/standing.json, `visited`).
    /// Only one whose clue was filled in when they were asked, and only as late as the last one this app had.
    public static func isGone(wasFilled: Bool, askedAt: String, visited: String) -> Bool {
        guard wasFilled, let asked = WireTime.milliseconds(askedAt), let last = WireTime.milliseconds(visited)
        else { return false }
        return asked <= last
    }

    /// Whether an ask is over because the reader dismissed its clue (the same file, `dismissed`): every one as
    /// late as the last this app had.
    public static func isGone(askedAt: String, dismissed: String) -> Bool {
        isGone(wasFilled: true, askedAt: askedAt, visited: dismissed)
    }

    public func isGone(dismissed: String) -> Bool { Self.isGone(askedAt: askedAt, dismissed: dismissed) }

    public func isGone(visited: String) -> Bool {
        Self.isGone(wasFilled: wasFilled, askedAt: askedAt, visited: visited)
    }
}

/// `GET /games/{id}/asks`: what waits for the caller in one room, newest first.
public struct RoomAsks: Sendable, Equatable, Decodable {
    /// Their own switch for this room. Nobody else is told.
    public let muted: Bool
    public let asks: [ClueAsk]

    public init(muted: Bool, asks: [ClueAsk]) {
        self.muted = muted
        self.asks = asks
    }

    private enum CodingKeys: String, CodingKey {
        case muted, asks
    }

    public init(from decoder: any Decoder) throws {
        let o = try decoder.container(keyedBy: CodingKeys.self)
        muted = try o.decode(Bool.self, forKey: .muted)
        asks = try o.rows(forKey: .asks)
    }
}

/// A room somebody is asked in.
public struct AskedRoom: Sendable, Equatable, Decodable {
    public let face: CrewPuzzleFace
    /// The room's own name; `face.title` is the puzzle's.
    public let name: String?
    /// The caller has a seat in it. Without one, `POST /games/{id}/asks/join` is the way in.
    public let inRoom: Bool
    public let muted: Bool
    public let asks: [ClueAsk]

    public init(face: CrewPuzzleFace, name: String?, inRoom: Bool, muted: Bool, asks: [ClueAsk]) {
        self.face = face
        self.name = name
        self.inRoom = inRoom
        self.muted = muted
        self.asks = asks
    }

    private enum CodingKeys: String, CodingKey {
        case name, inRoom
    }

    public init(from decoder: any Decoder) throws {
        let o = try decoder.container(keyedBy: CodingKeys.self)
        face = try CrewPuzzleFace(from: decoder)
        name = try o.decodeIfPresent(String.self, forKey: .name)
        inRoom = try o.decode(Bool.self, forKey: .inRoom)
        let waiting = try RoomAsks(from: decoder)
        muted = waiting.muted
        asks = waiting.asks
    }
}

/// `GET /asks`: everything that waits for the caller, the room asked in last first.
public struct Asks: Sendable, Equatable, Decodable {
    public let rooms: [AskedRoom]

    public init(rooms: [AskedRoom]) {
        self.rooms = rooms
    }

    private enum CodingKeys: String, CodingKey {
        case rooms
    }

    public init(from decoder: any Decoder) throws {
        rooms = try decoder.container(keyedBy: CodingKeys.self).rows(forKey: .rooms)
    }
}

/// `PATCH /games/{id}/asks`: the caller's own switch for one room.
public struct MuteAsksRequest: Sendable, Equatable, Encodable {
    public let notifications: String

    public init(muted: Bool) {
        notifications = muted ? "muted" : "on"
    }
}

/// `POST /games/{id}/asks/join`.
public struct AskJoined: Sendable, Equatable, Decodable {
    public let gameId: String
    public let role: Role

    public init(gameId: String, role: Role) {
        self.gameId = gameId
        self.role = role
    }
}

/// Somebody asked the person on this connection about a clue (section 6). Sent to that person's own
/// connections and to nobody else's. No `seq`, never in a snapshot and never recorded.
public struct AskedNotice: Sendable, Equatable, Codable {
    public static let wireType = "asked"

    /// Whoever asked.
    public let by: String
    public let clue: ClueName
    public let askedAt: String
    /// The clue was filled in when it was asked about.
    public let wasFilled: Bool

    public init(by: String, clue: ClueName, askedAt: String, wasFilled: Bool = false) {
        self.by = by
        self.clue = clue
        self.askedAt = askedAt
        self.wasFilled = wasFilled
    }

    private enum CodingKeys: String, CodingKey {
        case type, by, clue, askedAt, wasFilled
    }

    public init(from decoder: any Decoder) throws {
        let o = try decoder.container(keyedBy: CodingKeys.self)
        try expectWireType(o, CodingKeys.type, Self.wireType)
        by = try o.decode(String.self, forKey: .by)
        clue = try o.decode(ClueName.self, forKey: .clue)
        askedAt = try o.time(forKey: .askedAt)
        wasFilled = try o.decodeIfPresent(Bool.self, forKey: .wasFilled) ?? false
    }

    public func encode(to encoder: any Encoder) throws {
        var o = encoder.container(keyedBy: CodingKeys.self)
        try o.encode(Self.wireType, forKey: .type)
        try o.encode(by, forKey: .by)
        try o.encode(clue, forKey: .clue)
        try o.encode(askedAt, forKey: .askedAt)
        try o.encode(wasFilled, forKey: .wasFilled)
    }
}
