// Who stands round the board: the people in the room, and in a crew's puzzle an outline for each of the crew who has
// not come. The crew is the room's own answer, and null for somebody who is not in it, so nobody is shown a crew they
// are not in (PROTOCOL.md section 12d). The twin of apps/web/src/around/everyone.ts.

package crossy.ui.around

import crossy.protocol.CrewBrief
import crossy.protocol.RoomColour
import crossy.ui.RosterMember
import crossy.ui.crews.CrewWords

internal data class AroundEveryone(
    /** The reader first, and the rest following round. A crew's people keep the crew's order whether they have come or
     *  not, so that an outline is filled where it stands. Anybody else comes after. */
    val all: List<RosterMember>,
    /** The ones among them who have not come, somebody who has not answered the crew included. */
    val toCome: Set<String>,
) {
    val here: List<RosterMember> get() = all.filter { it.userId !in toCome }

    /** Everybody as the model stands them. */
    val standing: List<AroundOne>
        get() = all.map {
            AroundOne(
                it.userId,
                when {
                    it.userId in toCome -> AroundOne.Stands.ToCome
                    it.isSpectator -> AroundOne.Stands.Watching
                    it.connected -> AroundOne.Stands.Here
                    else -> AroundOne.Stands.Away
                },
            )
        }

    companion object {
        /** [were] is everybody who has been in the room while this phone had it open. One of them who is not in it any
         *  more was removed by the host, and is not on their way. Once the puzzle [isOver] nobody is. */
        fun of(members: List<RosterMember>, crew: CrewBrief?, selfUserId: String?, isOver: Boolean, were: Set<String>): AroundEveryone {
            // The people here, and the ones away who play.
            val here = members.filter { it.userId == selfUserId || it.connected || !it.isSpectator }
            val people = crew?.people.orEmpty()
            val came = members.mapTo(HashSet(were)) { it.userId }
            val called = CrewWords.calledInCrew(people)
            val toCome = if (isOver) emptyList() else people.filter { it.userId !in came }.map {
                RosterMember(
                    userId = it.userId, displayName = called[it.userId].orEmpty(), wireColor = RoomColour.wire(it.slot), avatarUrl = it.avatarUrl,
                    isHost = false, isSpectator = false, connected = false, cursor = null,
                )
            }
            val standing = (here + toCome).associateByTo(LinkedHashMap()) { it.userId }
            val ofCrew = people.mapNotNull { standing.remove(it.userId) }
            return AroundEveryone(
                AroundPlaces.starting(ofCrew + standing.values) { it.userId == selfUserId }, toCome.mapTo(HashSet()) { it.userId },
            )
        }
    }
}
