// Where each chair is drawn (PROTOCOL.md section 12d, "People and chairs"), pinned by the `seats` of
// vectors/crews/table.json; the twin of `tableSeats` in packages/protocol/src/crews/table.ts. The order
// people come in and who can remove them are the server's (`people`, `canRemove`).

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
