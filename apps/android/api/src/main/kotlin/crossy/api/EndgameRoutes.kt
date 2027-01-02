// The endgame's two reads as answers the surface can act on (design/post-game/ENDGAME.md sections
// 3 and 7.3). Twin of apps/web src/endgame/wire.ts `read`.
//
//   200 with a readable body   Ok
//   403                        Forbidden: on the keystrokes, a person who joined after the game
//                              completed. An ordinary answer, never retried and never an error.
//   404                        asked again: a client sees completion over the socket a beat before
//                              the session flushes it, and both routes answer 404 until it lands
//   a server error, no answer  asked again: either may pass
//   anything else              Absent, with no notice, as when the tries run out: an unreadable body,
//                              another refusal, a signed-out bearer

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
        for (attempt in 0..RETRY_WAITS_MS.size) {
            if (attempt > 0) sleep(RETRY_WAITS_MS[attempt - 1])
            try {
                val data = parse(fetch()) ?: return RouteResult.Absent
                return RouteResult.Ok(data)
            } catch (e: CancellationException) {
                throw e
            } catch (e: CrossyApiError) {
                if (e is CrossyApiError.Api && e.status == 403) return RouteResult.Forbidden
                if (!e.mayPass) return RouteResult.Absent
            } catch (e: Exception) {
                return RouteResult.Absent
            }
        }
        return RouteResult.Absent
    }

    /** Whether asking again may be answered differently. */
    private val CrossyApiError.mayPass: Boolean
        get() = when (this) {
            is CrossyApiError.Transport -> true
            is CrossyApiError.Api -> status == 404 || status >= 500
            is CrossyApiError.InvalidResponse -> status == null || status >= 500
            is CrossyApiError.TokenUnavailable, is CrossyApiError.RateLimited, is CrossyApiError.DecodingFailed -> false
        }

    public companion object {
        /** How long to wait before each time a read is asked for again: the web's numbers. */
        public val RETRY_WAITS_MS: List<Long> = listOf(700, 1400, 2800)
    }
}
