// A person's colour in a room, as it is asked for and changed (PROTOCOL.md section 12g): the twin of
// packages/protocol/src/room-colour.ts. A slot is one of the twelve of the identity roster.

package crossy.protocol

import kotlinx.serialization.SerializationException
import kotlinx.serialization.Serializable

/** `GET` and `PUT /games/{id}/colour`, and what a `409 COLOUR_TAKEN` carries: the caller's own slot, and
 *  the ones they may change to, ascending, without their own. */
@Serializable
public data class RoomColour(val slot: Int, val free: List<Int>) {
    init {
        if (slot !in SLOTS || free.any { it !in SLOTS }) throw SerializationException("no such colour")
    }

    public companion object {
        public val SLOTS: IntRange = 0..11

        /** A slot as the room's wire has a colour, `#RRGGBB`, which every client reads as `value % 12`
         *  (section 4). For this phone's own store until the room says the same. */
        public fun wire(slot: Int): String = "#" + slot.toString(16).uppercase().padStart(6, '0')
    }
}

/** `PUT /games/{id}/colour`. */
@Serializable
public data class ChangeColourRequest(val slot: Int)
