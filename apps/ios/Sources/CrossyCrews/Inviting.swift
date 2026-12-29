// Which of the reader's crews can be invited to a puzzle that is being solved (PROTOCOL.md section 12d,
// "Inviting a crew midway"), pinned by vectors/crews/inviting.json; the twin of
// packages/protocol/src/crews/inviting.ts. It reads only what the reader already has: their own crews and the
// room's people. The server decides again when the button is pressed.
import CrossyProtocol

/// Their ids, in the order given. Whoever started the room is in each, so nobody a host has never met is invited
/// to it, and no host learns from it of a crew they are not in.
public func crewsToInvite(
    you: String, people: [RoomPerson], roomCrewId: String?, crews: [CrewBrief]
) -> [String] {
    let here = Set(people.map(\.userId))
    // A puzzle is in one crew or none.
    guard roomCrewId == nil, here.contains(you), let host = people.first(where: { $0.role == .host })?.userId
    else { return [] }
    return crews.filter { crew in
        crew.people.contains { $0.userId == host && !$0.asked }
            && crew.people.contains { !here.contains($0.userId) }
    }.map(\.crewId)
}
