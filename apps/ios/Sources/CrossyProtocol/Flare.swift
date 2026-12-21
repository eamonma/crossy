import Foundation

// The flare (PROTOCOL.md §5, §6, §9): a player saying "I am here, look at me", a call to the
// room to discuss one clue. The twin of packages/protocol/src/flare.ts's two shapes. The codec
// checks shape only, with moveCursor's rules for `cell` and `direction`; every rule past shape
// (the square, the role, the status, one per person per 5 seconds) is the session's, which no
// phone runs. vectors/flare/receive.json pins the notice; FlareWireTests reads it.

/// Point the room at a square and a direction (PROTOCOL.md §5, §9). Host or solver, ongoing
/// games only. Presence family: no commandId, no seq, no error reply. It moves no cursor.
public struct FlareMessage: Sendable, Equatable, Codable {
    public static let wireType = "flare"

    public let cell: Int
    public let direction: Direction

    public init(cell: Int, direction: Direction) {
        self.cell = cell
        self.direction = direction
    }

    private enum CodingKeys: String, CodingKey {
        case type
        case cell
        case direction
    }

    public init(from decoder: any Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        try expectWireType(container, CodingKeys.type, Self.wireType)
        cell = try container.decode(Int.self, forKey: .cell)
        direction = try container.decode(Direction.self, forKey: .direction)
    }

    public func encode(to encoder: any Encoder) throws {
        var container = encoder.container(keyedBy: CodingKeys.self)
        try container.encode(Self.wireType, forKey: .type)
        try container.encode(cell, forKey: .cell)
        try container.encode(direction, forKey: .direction)
    }
}

/// Another member flared (PROTOCOL.md §6, §9). Sent to every connection but the one that
/// flared, screen seats included. Never in a snapshot and never recorded: fan-out, then gone.
/// It carries no letters (INV-6); the word comes from `cell` and `direction` and the puzzle.
public struct FlareNotice: Sendable, Equatable, Codable {
    public static let wireType = "flare"

    public let userId: String
    public let cell: Int
    public let direction: Direction

    public init(userId: String, cell: Int, direction: Direction) {
        self.userId = userId
        self.cell = cell
        self.direction = direction
    }

    private enum CodingKeys: String, CodingKey {
        case type
        case userId
        case cell
        case direction
    }

    public init(from decoder: any Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        try expectWireType(container, CodingKeys.type, Self.wireType)
        userId = try container.decode(String.self, forKey: .userId)
        cell = try container.decode(Int.self, forKey: .cell)
        direction = try container.decode(Direction.self, forKey: .direction)
    }

    public func encode(to encoder: any Encoder) throws {
        var container = encoder.container(keyedBy: CodingKeys.self)
        try container.encode(Self.wireType, forKey: .type)
        try container.encode(userId, forKey: .userId)
        try container.encode(cell, forKey: .cell)
        try container.encode(direction, forKey: .direction)
    }
}
