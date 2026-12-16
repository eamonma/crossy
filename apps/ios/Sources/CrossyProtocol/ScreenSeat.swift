// The member side of screen seats over REST (PROTOCOL.md §12b): the Swift twins of the room menu's
// shapes in `packages/protocol/src/seat.ts`. A member redeems a TV's code from inside the room,
// lists the room's live seats and disconnects one. The TV's own shapes (its pairing, its poll, its
// token) are the TV's and have no twin here: a phone never holds a seat credential.

/// The pairing code's rules (§12b): six of 28 characters, digits and capitals with every look-alike
/// pair thinned. Twin of `SCREEN_CODE_ALPHABET` and `SCREEN_CODE_LENGTH`.
public enum ScreenCodeRule {
    public static let alphabet = "3479ABCDEFGHJKLMNPQRSTUVWXYZ"
    public static let length = 6
}

/// At most this many live seats per game; one more redemption is refused `SCREEN_LIMIT`. Twin of
/// `SEATS_PER_GAME_MAX`.
public let seatsPerGameMax = 4

/// `POST /games/{id}/screens` body: the code as read on this phone; the API reads it again.
public struct RedeemScreenRequest: Sendable, Equatable, Codable {
    public let code: String

    public init(code: String) {
        self.code = code
    }
}

/// `POST /games/{id}/screens` (201): the seat now bound to the room, awaiting its TV's poll.
public struct RedeemScreenResponse: Sendable, Equatable, Codable {
    public let seatId: String
    /// ISO 8601, kept as the wire string.
    public let expiresAt: String

    public init(seatId: String, expiresAt: String) {
        self.seatId = seatId
        self.expiresAt = expiresAt
    }
}

/// One live seat as a member sees it in the room menu.
public struct ScreenSeatView: Sendable, Equatable, Codable, Identifiable {
    public let seatId: String
    /// The member who redeemed the code.
    public let pairedBy: String
    public let createdAt: String
    /// The effective expiry: the earlier of 12 hours after pairing and 2 hours after the game ended.
    public let expiresAt: String

    public var id: String { seatId }

    public init(seatId: String, pairedBy: String, createdAt: String, expiresAt: String) {
        self.seatId = seatId
        self.pairedBy = pairedBy
        self.createdAt = createdAt
        self.expiresAt = expiresAt
    }
}

/// `GET /games/{id}/screens`: the game's live seats, oldest first.
public struct ScreenSeatList: Sendable, Equatable, Codable {
    public let screens: [ScreenSeatView]

    public init(screens: [ScreenSeatView]) {
        self.screens = screens
    }
}
