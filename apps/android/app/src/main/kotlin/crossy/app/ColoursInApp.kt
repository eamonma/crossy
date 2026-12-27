// The person's colour in a room (PROTOCOL.md section 12g), wired for the room.

package crossy.app

import crossy.api.CrossyApiClient
import crossy.api.CrossyApiError
import crossy.api.changeRoomColour
import crossy.api.roomColour
import crossy.protocol.CrewBrief
import crossy.ui.around.RoomColourChange
import crossy.ui.around.RoomColours
import kotlinx.coroutines.CancellationException

/** A refusal of any kind but a colour taken is a change that did not happen; a server from before this answers 404,
 *  and offers nothing. */
fun roomColours(api: CrossyApiClient, gameId: String, crew: CrewBrief?): RoomColours = RoomColours(
    crew,
    ask = {
        try {
            api.roomColour(gameId)
        } catch (e: CancellationException) {
            throw e
        } catch (_: Exception) {
            null
        }
    },
    change = { slot ->
        try {
            RoomColourChange.Changed(api.changeRoomColour(gameId, slot))
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            (e as? CrossyApiError.Api)?.envelope?.colour?.let { RoomColourChange.Taken(it) } ?: RoomColourChange.Failed
        }
    },
)
