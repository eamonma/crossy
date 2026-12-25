// An account's own plan, to that account alone (PROTOCOL.md section 12f): the Swift twin of
// packages/protocol/src/plans/wire.ts, read as read.ts beside it reads it. A limit this build has no name for
// is left out, and so is a puzzle that does not read. A plan it has no name for is no answer.
//
// INV-6: the owner may not have solved these puzzles yet. No type here has a field for a letter, a clue or the
// words, and a pattern holding anything but squares is no pattern.

public enum Plan: String, Sendable, Equatable, Decodable, CaseIterable {
    case free, deluxe
}

public enum LimitName: String, Sendable, Equatable, Decodable, CaseIterable {
    case slopPuzzles
}

/// `GET /me/usage`.
public struct Usage: Sendable, Equatable {
    public let plan: Plan
    /// Every limit on something the account can reach. Empty when there is none, and then no plan is shown.
    public let limits: [LimitUsage]
    /// The card that says the plan is now Deluxe is still to be shown.
    public let card: Bool

    public init(plan: Plan, limits: [LimitUsage], card: Bool) {
        self.plan = plan
        self.limits = limits
        self.card = card
    }
}

/// So many of a thing in a window of so many hours, which opens with the first use, and what is left.
public struct LimitUsage: Sendable, Equatable {
    public let name: LimitName
    public let count: Int
    public let hours: Int
    public let left: Int
    /// When the whole count is back. Nil until the first use.
    public let resetsAt: String?
    /// The last use in this window.
    public let lastUsedAt: String?
    /// The puzzles this window's uses made, oldest first, or nil for a thing that makes none. One that was
    /// stopped, or is being made, is used and is not here.
    public let puzzles: [UsedPuzzle]?

    public init(
        name: LimitName, count: Int, hours: Int, left: Int, resetsAt: String?, lastUsedAt: String?,
        puzzles: [UsedPuzzle]?
    ) {
        self.name = name
        self.count = count
        self.hours = hours
        self.left = left
        self.resetsAt = resetsAt
        self.lastUsedAt = lastUsedAt
        self.puzzles = puzzles
    }
}

/// A puzzle and the game to open. Its title is what its owner typed, or was made of it, so it is not printed.
public struct UsedPuzzle: Sendable, Equatable, Unprinted {
    public let gameId: String
    public let title: String?
    /// `#` a black square and `.` a white one, a string for each row.
    public let mask: [String]

    public init(gameId: String, title: String?, mask: [String]) {
        self.gameId = gameId
        self.title = title
        self.mask = mask
    }
}

extension Usage: Decodable {
    private enum CodingKeys: String, CodingKey { case plan, limits, card }

    public init(from decoder: any Decoder) throws {
        let o = try decoder.container(keyedBy: CodingKeys.self)
        self.init(
            plan: try o.decode(Plan.self, forKey: .plan), limits: try o.rows(forKey: .limits),
            card: try o.decode(Bool.self, forKey: .card))
    }
}

extension LimitUsage: Decodable {
    private enum CodingKeys: String, CodingKey { case name, count, hours, left, resetsAt, lastUsedAt, puzzles }

    public init(from decoder: any Decoder) throws {
        let o = try decoder.container(keyedBy: CodingKeys.self)
        func number(_ key: CodingKeys) throws -> Int {
            let value = try o.decode(Int.self, forKey: key)
            guard value >= 0 else { throw o.unreadable(key, "not a count") }
            return value
        }
        self.init(
            name: try o.decode(LimitName.self, forKey: .name), count: try number(.count), hours: try number(.hours),
            left: try number(.left), resetsAt: try o.timeIfPresent(forKey: .resetsAt),
            lastUsedAt: try o.timeIfPresent(forKey: .lastUsedAt),
            puzzles: try o.decodeNil(forKey: .puzzles) ? nil : o.rows(forKey: .puzzles))
    }
}

extension UsedPuzzle: Decodable {
    private enum CodingKeys: String, CodingKey { case gameId, title, mask }

    public init(from decoder: any Decoder) throws {
        let o = try decoder.container(keyedBy: CodingKeys.self)
        let mask = try o.decode([String].self, forKey: .mask)
        let wide = mask.first?.utf8.count ?? 0
        guard wide > 0, mask.allSatisfy({ $0.utf8.count == wide && $0.utf8.allSatisfy { $0 == 0x23 || $0 == 0x2E } })
        else { throw o.unreadable(.mask, "not a pattern") }
        self.init(
            gameId: try o.decode(String.self, forKey: .gameId),
            title: try o.decodeIfPresent(String.self, forKey: .title), mask: mask)
    }
}
