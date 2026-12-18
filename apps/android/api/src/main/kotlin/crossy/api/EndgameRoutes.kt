// The endgame's two reads as answers the surface can act on (design/post-game/ENDGAME.md sections
// 3 and 7.3). Twin of apps/web src/endgame/wire.ts `read`.
//
//   200 with a readable body   Ok
//   403                        Forbidden: on the keystrokes, a person who joined after the game
//                              completed. An ordinary answer, never retried and never an error.
//   404                        asked again: a client sees completion over the socket a beat before
//                              the session flushes it, and both routes answer 404 until it lands
//   anything else              Absent, with no notice: a server error, an unreadable body, a dead
//                              socket, a signed-out bearer

package crossy.api

import crossy.protocol.EndgameWire
import crossy.protocol.KeystrokesResponse
import crossy.protocol.RouteResult
import crossy.protocol.PicksResponse
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay

public class EndgameRoutes(
    private val client: CrossyApiClient,
    private val sleep: suspend (Long) -> Unit = { delay(it) },
) {
    public suspend fun keystrokes(gameId: String): RouteResult<KeystrokesResponse> =
        read({ client.endgameKeystrokesBody(gameId) }, EndgameWire::readKeystrokes)

    /** The picks and, for a room that has them, its titles (ENDGAME.md section 5.9). */
    public suspend fun picks(gameId: String): RouteResult<PicksResponse> =
        read({ client.endgamePicksBody(gameId) }, EndgameWire::readPicksResponse)

    private suspend fun <T> read(fetch: suspend () -> String, parse: (String) -> T?): RouteResult<T> {
        repeat(TRIES) { attempt ->
            try {
                val data = parse(fetch()) ?: return RouteResult.Absent
                return RouteResult.Ok(data)
            } catch (e: CancellationException) {
                throw e
            } catch (e: CrossyApiError.Api) {
                if (e.status == 403) return RouteResult.Forbidden
                if (e.status != 404) return RouteResult.Absent
            } catch (e: Exception) {
                return RouteResult.Absent
            }
            if (attempt < TRIES - 1) sleep(RETRY_MS)
        }
        return RouteResult.Absent
    }

    public companion object {
        /** How many times a 404 is asked, and how long apart: the web's numbers. */
        public const val TRIES: Int = 3
        public const val RETRY_MS: Long = 700L
    }
}
