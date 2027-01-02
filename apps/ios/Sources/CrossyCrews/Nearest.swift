// Which of the reader's crews the people of a finished room are, or nearly are (PROTOCOL.md section 12d,
// "At a finish"), pinned by vectors/crews/nearest.json; the twin of packages/protocol/src/crews/nearest.ts.
// It reads only what the reader already has: their own crews and the room's people.
import CrossyProtocol

/// Someone with a seat in the room. A spectator's is a guest's, or somebody's who came to look.
public struct RoomPerson: Sendable, Equatable {
    public let userId: String
    public let role: Role
    /// They took their seat after the puzzle was solved. Only `crewsToOffer` asks.
    public let isLate: Bool

    public init(userId: String, role: Role, isLate: Bool = false) {
        self.userId = userId
        self.role = role
        self.isLate = isLate
    }
}

public struct NearCrew: Sendable, Equatable {
    public let crewId: String
    /// In the crew, and not among those who solved. In the crew's order.
    public let missing: [String]
    /// Solved, with no chair in the crew. In the room's order.
    public let extra: [String]
    /// The crew has a free chair for each of `extra`.
    public let fits: Bool

    public init(crewId: String, missing: [String], extra: [String], fits: Bool) {
        self.crewId = crewId
        self.missing = missing
        self.extra = extra
        self.fits = fits
    }
}

/// The room's own crew, or else one that everybody who solved is in, or else one with more people in both
/// the crew and the room than in only one of them. Fewest differences first, then the crew that played last.
///
/// `roomCrewId` is as the game view gives it, nil for someone not in it. `crews` are the reader's, most
/// recently played first, as `GET /crews` sends them.
public func nearestCrew(
    you: String, people: [RoomPerson], roomCrewId: String?, crews: [CrewBrief]
) -> NearCrew? {
    let solved = people.filter { $0.role != .spectator }.map(\.userId)
    let measured = crews.map { measure($0, solved) }
    if let own = measured.first(where: { $0.near.crewId == roomCrewId }) { return own.near }
    // Somebody who watched did not solve with these people, and one person alone is not a crew.
    guard solved.contains(you), solved.count > 1 else { return nil }
    let holding = measured.filter { $0.near.extra.isEmpty }
    let candidates = holding.isEmpty ? measured.filter { $0.both > $0.differences } : holding
    // `min` keeps the first of equals, the crew that played last.
    return candidates.min { $0.differences < $1.differences }?.near
}

private struct Measured {
    let near: NearCrew
    /// How many who solved have a chair in it.
    let both: Int
    var differences: Int { near.missing.count + near.extra.count }
}

private func measure(_ crew: CrewBrief, _ solved: [String]) -> Measured {
    // Somebody asked who has not answered has a chair, so they are never extra. They are not in the
    // crew either, so they are not missing.
    let missing = crew.people.filter { !$0.asked && !solved.contains($0.userId) }.map(\.userId)
    let chairs = Set(crew.people.map(\.userId))
    let extra = solved.filter { !chairs.contains($0) }
    let fits = crew.people.count + extra.count <= CrewLimits.chairs
    return Measured(
        near: NearCrew(crewId: crew.crewId, missing: missing, extra: extra, fits: fits),
        both: solved.count - extra.count)
}
