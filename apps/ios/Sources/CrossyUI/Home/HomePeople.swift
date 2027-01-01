// The people of a room as a crew's picture has them, for a room drawn as a table. `GET /games` says who is in a room
// and not who is there now, so every chair is at rest.

import CrossyDesign
import CrossyProtocol

extension RoomCardModel {
    var people: [CrewPerson] {
        members.map { member in
            CrewPerson(
                userId: member.userId, name: member.name, avatarUrl: member.avatarUrl,
                slot: IdentityRoster.slot(for: member.userId), joinedAt: nil, asked: false)
        }
    }

    /// Everybody's names in a sentence, the reader first.
    func named(you: String?) -> String {
        CrewWords.people(people.map(\.userId), CrewWords.calledAtTable(people), you: you, max: Self.mostNames)
    }

    private static let mostNames = 12
}
