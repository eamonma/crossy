// What a room brings for a dressed puzzle: the composition root closes over the game, and :ui never sees the REST client.

package crossy.ui.pictures

import kotlinx.serialization.json.JsonElement

class RoomDressing(
    /** `GET /games/{id}/pictures/{hash}`. */
    val readPicture: ReadPicture,
    /** `GET /games/{id}/ending`: null where the room says that there is none, and a throw where it did not say. Null
     *  where there is no game to ask about, and then no finish waits. */
    val askEnding: (suspend () -> JsonElement?)?,
    /** This person leaves pictures out, on this device. */
    val isPlain: Boolean = false,
    val onPlain: (Boolean) -> Unit = {},
) {
    companion object {
        /** The demo room and previews: a drawing comes with its puzzle, and nothing else does. */
        val NONE = RoomDressing(readPicture = { null }, askEnding = null)
    }
}
