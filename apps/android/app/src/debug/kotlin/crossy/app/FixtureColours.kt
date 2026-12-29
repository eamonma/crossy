// A room's colours with no server to ask (debug builds only): the free ones are the ones nobody in the room
// wears, nor anybody of its [crew]. [answer] taken or failed answers a change that way.

package crossy.app

import crossy.design.IdentityRoster
import crossy.protocol.CrewBrief
import crossy.protocol.RoomColour
import crossy.store.GameStore
import crossy.ui.around.RoomColourChange
import crossy.ui.around.RoomColours
import kotlinx.coroutines.delay

internal class FixtureColours(private val store: GameStore, private val answer: String?, crew: CrewBrief? = null) {
    private val ofCrew = crew?.people.orEmpty()

    private fun now(): RoomColour? {
        val people = store.render.value.participants
        val me = people.firstOrNull { it.userId == store.render.value.selfUserId } ?: return null
        fun slot(color: String) = IdentityRoster.slotForWireColor(color) ?: 0
        val worn = people.map { slot(it.color) } + ofCrew.filter { one -> people.none { it.userId == one.userId } }.map { it.slot }
        return RoomColour(slot(me.color), RoomColour.SLOTS.filter { it !in worn })
    }

    val port = RoomColours(
        crew = crew,
        ask = { now() },
        change = { slot ->
            val had = now()
            delay(350)
            val known = now()
            when {
                known == null || had == null || answer == "failed" -> RoomColourChange.Failed
                answer == "taken" -> RoomColourChange.Taken(RoomColour(had.slot, had.free - slot))
                else -> RoomColourChange.Changed(RoomColour(slot, known.free - slot))
            }
        },
    )
}
