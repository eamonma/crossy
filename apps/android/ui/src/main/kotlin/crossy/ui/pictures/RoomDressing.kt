// What a room brings for a dressed puzzle: the composition root closes over the game, and :ui never sees the REST client.

package crossy.ui.pictures

class RoomDressing(
    /** `GET /games/{id}/pictures/{hash}`. */
    val readPicture: ReadPicture,
    /** This person leaves pictures out, on this device. */
    val isPlain: Boolean = false,
    val onPlain: (Boolean) -> Unit = {},
) {
    companion object {
        /** The demo room and previews: a drawing comes with its puzzle, and nothing else does. */
        val NONE = RoomDressing(readPicture = { null })
    }
}
