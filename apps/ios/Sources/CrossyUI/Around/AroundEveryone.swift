// Who stands round the board: the people in the room, and in a crew's puzzle an outline for each of the crew
// who has not come. The crew is the room's own answer, and nil for somebody who is not in it, so nobody is
// shown a crew they are not in (PROTOCOL.md section 12d). The twin of apps/web/src/around/everyone.ts.

import CrossyProtocol

struct AroundEveryone: Equatable {
    /// The reader first, and the rest following round. A crew's people keep the crew's order whether they have
    /// come or not, so that an outline is filled where it stands. Anybody else comes after.
    let all: [RosterMember]
    /// The ones among them who have not come, somebody who has not answered the crew included.
    let toCome: Set<String>

    var here: [RosterMember] { all.filter { !toCome.contains($0.userId) } }

    /// `were` is everybody who has been in the room while this phone had it open. One of them who is not in it
    /// any more was removed by the host, and is not on their way. Once the puzzle is over nobody is.
    static func of(
        _ members: [RosterMember], crew: CrewBrief?, selfUserId: String?, isOver: Bool, were: Set<String>
    ) -> AroundEveryone {
        // The people here, and the ones away who play.
        let here = members.filter { $0.userId == selfUserId || $0.connected || !$0.isSpectator }
        let people = crew?.people ?? []
        let came = Set(members.map(\.userId)).union(were)
        let called = CrewWords.calledAtTable(people)
        let toCome = isOver ? [] : people.filter { !came.contains($0.userId) }.map { person in
            RosterMember(
                userId: person.userId, displayName: called[person.userId] ?? "",
                wireColor: RoomColour.wire(person.slot), avatarUrl: person.avatarUrl, isHost: false,
                isSpectator: false, connected: false)
        }
        let standing = here + toCome
        let ofCrew = people.compactMap { person in standing.first { $0.userId == person.userId } }
        let others = standing.filter { one in !people.contains { $0.userId == one.userId } }
        return AroundEveryone(
            all: AroundPlaces.starting(ofCrew + others) { $0.userId == selfUserId },
            toCome: Set(toCome.map(\.userId)))
    }

    /// Everybody as the model stands them.
    var standing: [AroundOne] {
        all.map { person in
            let stands: AroundPicture.Stands =
                toCome.contains(person.userId)
                ? .toCome : person.isSpectator ? .watching : person.connected ? .here : .away
            return AroundOne(id: person.userId, stands: stands)
        }
    }
}
