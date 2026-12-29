// Which of the reader's crews a solved puzzle can be added to (PROTOCOL.md section 12d, "At a finish"), pinned
// by vectors/crews/offered.json; the twin of packages/protocol/src/crews/offered.ts. Wider than `nearestCrew` on
// purpose: two of a crew make an evening of it, whoever else was there.
import CrossyProtocol

public struct CrewOffered: Sendable, Equatable {
    public let crewId: String
    /// In the crew, and not among those who solved. They will see who filled which square. In the crew's order.
    public let missing: [String]

    public init(crewId: String, missing: [String]) {
        self.crewId = crewId
        self.missing = missing
    }
}

/// Every crew with the reader and somebody else who solved in it, the fewest differences first and then in the
/// order given. Nothing when the room has a crew: a puzzle is in one or none.
public func crewsToOffer(
    you: String, people: [RoomPerson], roomCrewId: String?, crews: [CrewBrief]
) -> [CrewOffered] {
    let solved = people.filter { $0.role != .spectator && !$0.isLate }.map(\.userId)
    guard roomCrewId == nil, solved.contains(you) else { return [] }
    let measured = crews.enumerated().compactMap { place, crew -> (place: Int, differences: Int, CrewOffered)? in
        let inside = crew.people.filter { !$0.asked }.map(\.userId)
        let missing = inside.filter { !solved.contains($0) }
        guard inside.count - missing.count >= 2 else { return nil }
        // Somebody asked who has not answered is neither missing nor new, as in `nearestCrew`.
        let chairs = Set(crew.people.map(\.userId))
        let extra = solved.filter { !chairs.contains($0) }
        return (place, missing.count + extra.count, CrewOffered(crewId: crew.crewId, missing: missing))
    }
    return measured.sorted { ($0.differences, $0.place) < ($1.differences, $1.place) }.map(\.2)
}
