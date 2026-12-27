// A room's colours with no server to ask (debug builds only): the free ones are the ones nobody in the room wears.
// [answer] taken or failed answers a change that way.

package crossy.app

import crossy.design.IdentityRoster
import crossy.protocol.RoomColour
import crossy.store.GameStore
import crossy.ui.around.RoomColourChange
import crossy.ui.around.RoomColours
import kotlinx.coroutines.delay

internal class FixtureColours(private val store: GameStore, private val answer: String?) {
    private fun now(): RoomColour? {
        val people = store.render.value.participants
        val me = people.firstOrNull { it.userId == store.render.value.selfUserId } ?: return null
        fun slot(color: String) = IdentityRoster.slotForWireColor(color) ?: 0
        val worn = people.map { slot(it.color) }
        return RoomColour(slot(me.color), RoomColour.SLOTS.filter { it !in worn })
    }

    val port = RoomColours(
        crew = null,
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
