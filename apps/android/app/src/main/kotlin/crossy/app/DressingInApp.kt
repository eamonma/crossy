// What a room's puzzle is dressed in and ends with, wired for the room (PROTOCOL.md section 12, "A picture on the board").

package crossy.app

import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import crossy.api.CrossyApiClient
import crossy.api.PictureShelf
import crossy.ui.pictures.RoomDressing

/** The demo room has no game to ask: a drawing comes with its puzzle, a picture stays away, and no finish waits. */
@Composable
fun rememberRoomDressing(gameId: String?, api: CrossyApiClient, shelf: PictureShelf, prefs: NavigationSettingsStore): RoomDressing =
    remember(gameId, api, shelf, prefs, prefs.plainGrid) {
        RoomDressing(
            readPicture = { hash -> gameId?.let { id -> shelf.picture(hash) { api.gamePicture(id, hash) } } },
            askEnding = gameId?.let { id -> { api.gameEnding(id) } },
            isPlain = prefs.plainGrid,
            onPlain = prefs::updatePlainGrid,
        )
    }
