// A person's colour in a room, as it is asked for and changed (PROTOCOL.md section 12g): the twin of
// packages/protocol/src/room-colour.ts. A slot is one of the twelve of the identity roster.

/// `GET` and `PUT /games/{id}/colour`, and what a `409 COLOUR_TAKEN` carries: the caller's own slot, and
/// the ones they may change to, ascending, without their own.
public struct RoomColour: Sendable, Equatable, Codable {
    public let slot: Int
    public let free: [Int]

    public static let slots = 0..<12

    public init(slot: Int, free: [Int]) {
        self.slot = slot
        self.free = free
    }

    private enum CodingKeys: String, CodingKey { case slot, free }

    public init(from decoder: any Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        slot = try container.decode(Int.self, forKey: .slot)
        free = try container.decode([Int].self, forKey: .free)
        guard Self.slots.contains(slot), free.allSatisfy(Self.slots.contains) else {
            throw DecodingError.dataCorrupted(
                .init(codingPath: decoder.codingPath, debugDescription: "no such colour"))
        }
    }

    /// A slot as the room's wire has a colour, `#RRGGBB`, which every client reads as `value % 12`
    /// (section 4). For this phone's own store until the room says the same.
    public static func wire(_ slot: Int) -> String {
        let digit = String(slot, radix: 16, uppercase: true)
        return "#00000" + digit
    }
}

/// `PUT /games/{id}/colour`.
public struct ChangeColourRequest: Sendable, Equatable, Codable {
    public let slot: Int
    public init(slot: Int) { self.slot = slot }
}
