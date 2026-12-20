// Screen options (PROTOCOL.md §9b): what the room's TV shows on demand, the open clues and the join
// code. One presence-family command, one notice and one snapshot field. Twin of
// packages/protocol/src/screen-options.ts and its codec: shape only. A flag present and not a
// boolean is malformed; a command with neither flag still decodes, for the session's step to drop.

/// `board.screenOptions` (PROTOCOL.md §4, §9b): the room's two switches, plus its invite code while
/// the join code is on, so a TV that never saw the lobby can draw the QR. `inviteCode` is absent
/// whenever `joinCode` is false, never null.
public struct BoardScreenOptions: Sendable, Hashable, Codable {
    /// The TV hands its screen to the clues that still have an empty square.
    public var openClues: Bool
    /// The TV shows the room's join QR and its code.
    public var joinCode: Bool
    public var inviteCode: String?

    /// Both off: where every room starts, what an older server's absent field reads as, and what a
    /// game that is not ongoing reports (§9b).
    public static let off = BoardScreenOptions(openClues: false, joinCode: false)

    public init(openClues: Bool, joinCode: Bool, inviteCode: String? = nil) {
        self.openClues = openClues
        self.joinCode = joinCode
        self.inviteCode = inviteCode
    }

    enum CodingKeys: String, CodingKey {
        case openClues, joinCode, inviteCode
    }

    public init(from decoder: any Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        openClues = try container.decode(Bool.self, forKey: .openClues)
        joinCode = try container.decode(Bool.self, forKey: .joinCode)
        // Present means a string; absent is no code. A null is malformed, as in the codec.
        inviteCode =
            container.contains(.inviteCode) ? try container.decode(String.self, forKey: .inviteCode) : nil
    }

    public func encode(to encoder: any Encoder) throws {
        var container = encoder.container(keyedBy: CodingKeys.self)
        try container.encode(openClues, forKey: .openClues)
        try container.encode(joinCode, forKey: .joinCode)
        try container.encodeIfPresent(inviteCode, forKey: .inviteCode)
    }
}

/// Turn what the room's TV shows on or off (PROTOCOL.md §5, §9b). Presence family: no `commandId`,
/// no `seq`, no error reply. Each flag is optional and one left out keeps its value, so two members
/// flipping different switches never undo each other.
public struct SetScreenOptionsMessage: Sendable, Hashable, Codable {
    public static let wireType = "setScreenOptions"

    public let openClues: Bool?
    public let joinCode: Bool?

    public init(openClues: Bool? = nil, joinCode: Bool? = nil) {
        self.openClues = openClues
        self.joinCode = joinCode
    }

    private enum CodingKeys: String, CodingKey {
        case type, openClues, joinCode
    }

    public init(from decoder: any Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        try expectWireType(container, CodingKeys.type, Self.wireType)
        // Present means a boolean: a string, a number and a null are all malformed.
        openClues =
            container.contains(.openClues) ? try container.decode(Bool.self, forKey: .openClues) : nil
        joinCode =
            container.contains(.joinCode) ? try container.decode(Bool.self, forKey: .joinCode) : nil
    }

    public func encode(to encoder: any Encoder) throws {
        var container = encoder.container(keyedBy: CodingKeys.self)
        try container.encode(Self.wireType, forKey: .type)
        try container.encodeIfPresent(openClues, forKey: .openClues)
        try container.encodeIfPresent(joinCode, forKey: .joinCode)
    }
}

/// A member changed the room's screen options (PROTOCOL.md §6, §9b): the new `board.screenOptions`.
/// Sent to every connection of the room, the sender's included, and applied as it arrives: there is
/// no ordering number.
public struct ScreenOptionsNotice: Sendable, Hashable, Codable {
    public static let wireType = "screenOptions"

    public let options: BoardScreenOptions

    public init(options: BoardScreenOptions) {
        self.options = options
    }

    public init(openClues: Bool, joinCode: Bool, inviteCode: String? = nil) {
        options = BoardScreenOptions(openClues: openClues, joinCode: joinCode, inviteCode: inviteCode)
    }

    private enum CodingKeys: String, CodingKey {
        case type
    }

    public init(from decoder: any Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        try expectWireType(container, CodingKeys.type, Self.wireType)
        options = try BoardScreenOptions(from: decoder)
    }

    public func encode(to encoder: any Encoder) throws {
        var container = encoder.container(keyedBy: CodingKeys.self)
        try container.encode(Self.wireType, forKey: .type)
        try options.encode(to: encoder)
    }
}
