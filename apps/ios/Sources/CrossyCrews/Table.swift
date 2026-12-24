// Where each chair is drawn and who has been in longest (PROTOCOL.md section 12d, "People and chairs"),
// pinned by the `seats` and `longestIn` of vectors/crews/table.json; the twins of `tableSeats` and
// `longestIn` in packages/protocol/src/crews/table.ts. The order people come in is the server's.
import CrossyProtocol

/// One chair: degrees clockwise from the head of the table, seen from above. The foot is 180.
public struct Seat: Sendable, Equatable {
    public let userId: String
    public let angle: Double

    public init(userId: String, angle: Double) {
        self.userId = userId
        self.angle = angle
    }
}

/// Where each chair stands, going round from the foot. `you` sit at the foot of your own view of the
/// table. If you are not one of the people a chair is kept for you, set after the last; with no `you`,
/// signed out or at a full table, the first person is at the foot.
public func tableSeats(_ people: [String], you: String?) -> [Seat] {
    var chairs = people
    if let you, !chairs.contains(you) { chairs.append(you) }
    let foot = you.flatMap { chairs.firstIndex(of: $0) } ?? 0
    let count = chairs.count
    return chairs.indices.map { i in
        let turn = 360 * Double(i) / Double(count)
        return Seat(
            userId: chairs[(foot + i) % count],
            angle: (180 + turn).truncatingRemainder(dividingBy: 360))
    }
}

/// When somebody came into the crew, nil for someone only asked.
public struct ChairTimes: Sendable, Equatable {
    public let userId: String
    public let joinedAt: String?

    public init(userId: String, joinedAt: String?) {
        self.userId = userId
        self.joinedAt = joinedAt
    }
}

/// Who has been in longest, and so can remove people: the earliest to come in, then by id. The server
/// says who that is now (`canRemove`); an app asks for who it will be once the reader has left.
public func longestIn(_ people: [ChairTimes]) -> String? {
    people
        .compactMap { person in
            person.joinedAt.flatMap(WireTime.milliseconds).map { (id: person.userId, at: $0) }
        }
        .min { a, b in
            a.at == b.at ? a.id.utf8.lexicographicallyPrecedes(b.id.utf8) : a.at < b.at
        }?
        .id
}
