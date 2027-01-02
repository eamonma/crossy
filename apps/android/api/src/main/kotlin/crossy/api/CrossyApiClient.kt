// The REST client for the §12 companion (PROTOCOL.md §12; AAD-1 adapter). Twin of apps/ios
// CrossyAPIClient.swift. Payload shapes are CrossyProtocol's REST twins, consumed as-is and never
// redefined here. Every JSON route in the §12 table is bearer-authenticated (the only public
// route, `GET /g/{code}`, is an HTML shell for link unfurlers, not a client API), so every method
// attaches the bearer. Where §12 prose leaves a detail loose, the live API is mirrored: the
// pagination query parameters are exactly `limit` and `before` (apps/api/src/http/pagination.ts),
// route mounts are `/puzzles`, `/games`, `/account` (apps/api/src/app.ts), and creates answer 201
// while everything else answers 200 (this client accepts any 2xx rather than pinning the split).
//
// Failure taxonomy lives in CrossyApiError; the auth surface is BearerTokenProvider. Timestamps
// stay ISO 8601 strings end to end, so the pagination cursor is the last row's `createdAt` passed
// back verbatim, never a parsed-and-reformatted date.
//
// The iOS Live Activity push routes (§12a) have no twin here: AAD-4 defers the Live Activity
// analog, and CrossyProtocol carries no `LiveActivityTokenRegistration` on this side.

package crossy.api

import crossy.protocol.AbandonResponse
import crossy.protocol.AnalysisView
import crossy.protocol.APIErrorEnvelope
import crossy.protocol.CreateGameRequest
import crossy.protocol.CreateGameResponse
import crossy.protocol.DeleteAccountResponse
import crossy.protocol.GameMembershipResponse
import crossy.protocol.GameSummary
import crossy.protocol.GameView
import crossy.protocol.GamesListResponse
import crossy.protocol.JoinGameRequest
import crossy.protocol.KickResponse
import crossy.protocol.MeResponse
import crossy.protocol.ProtocolJson
import crossy.protocol.PuzzleSummary
import crossy.protocol.PuzzleView
import crossy.protocol.PuzzlesListResponse
import crossy.protocol.RedeemScreenRequest
import crossy.protocol.RedeemScreenResponse
import crossy.protocol.Role
import crossy.protocol.RoleChangeRequest
import crossy.protocol.ScreenSeatList
import crossy.protocol.ShareResponse
import crossy.protocol.UpdateDisplayNameRequest
import crossy.protocol.UpdateReactionSetRequest
import kotlinx.serialization.DeserializationStrategy
import kotlinx.serialization.SerializationException
import kotlinx.serialization.json.JsonElement
import okhttp3.HttpUrl
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response
import java.io.IOException

/**
 * One page of a cursor-paginated list (`GET /games`, `GET /puzzles`). The wire body is just the
 * rows, newest first; the cursor contract (§12) is "pass the last row's `createdAt` as the next
 * `before`", which [nextBefore] precomputes. The wire carries no has-more flag, so none is
 * invented: a full final page yields a [nextBefore] whose fetch returns the empty page that ends
 * iteration. Twin of iOS `APIPage`.
 */
public data class ApiPage<Row>(
    val rows: List<Row>,
    val nextBefore: String?,
)

/**
 * The REST client. A value: injected base URL (the core API origin), injected token source,
 * injected OkHttpClient (tests stub via MockWebServer). Every method is `suspend` and throws
 * [CrossyApiError] only.
 */
public class CrossyApiClient(
    private val baseUrl: HttpUrl,
    private val tokenProvider: BearerTokenProvider,
    private val httpClient: OkHttpClient = OkHttpClient(),
) {
    // MARK: - Puzzles (§12: POST /puzzles, GET /puzzles)

    /** `POST /puzzles`: ingest an XWord Info JSON document, uploaded verbatim. The body is a
     *  third-party document whose schema is ingestion's to pin (§12), so it is raw bytes, not a
     *  typed payload. Rejections arrive as [CrossyApiError.Api] with the named ingestion codes
     *  (422) or `VALIDATION` (400). */
    public suspend fun createPuzzle(xwordInfoDocument: ByteArray): PuzzleView =
        send(
            Endpoint("POST", listOf("puzzles"), body = xwordInfoDocument),
            PuzzleView.serializer(),
        )

    /** `GET /puzzles`: the caller's uploaded puzzles, newest first. `limit` is clamped server-side
     *  to [1, 100] (default 50); `before` is the `createdAt` cursor ([ApiPage.nextBefore]),
     *  strictly-before filtering. */
    public suspend fun listPuzzles(limit: Int? = null, before: String? = null): ApiPage<PuzzleSummary> {
        val response = send(
            Endpoint("GET", listOf("puzzles"), query = pageQuery(limit, before)),
            PuzzlesListResponse.serializer(),
        )
        return ApiPage(response.puzzles, response.puzzles.lastOrNull()?.createdAt)
    }

    // MARK: - Games (§12: POST /games, GET /games, joins, view, lifecycle)

    /** `POST /games`: create a game from an ingested puzzle (full account; the creator is seated
     *  host). The optional `name` rides in the typed request, absent when null. */
    public suspend fun createGame(body: CreateGameRequest): CreateGameResponse =
        send(
            Endpoint("POST", listOf("games"), body = encode(CreateGameRequest.serializer(), body)),
            CreateGameResponse.serializer(),
        )

    /** `GET /games`: the caller's games (membership join), most-recently-active first within the
     *  page (§12). The page is selected by createdAt but shown by activity, so the cursor is the
     *  server-computed `nextBefore` (the page-minimum createdAt), not the reordered last row.
     *  Prefer that field; fall back to the last row's `createdAt` only for an older server that
     *  omits it (before activity ordering shipped), where the two coincide. A null `nextBefore` on
     *  a full response means the list is exhausted. */
    public suspend fun listGames(limit: Int? = null, before: String? = null): ApiPage<GameSummary> {
        val response = send(
            Endpoint("GET", listOf("games"), query = pageQuery(limit, before)),
            GamesListResponse.serializer(),
        )
        val nextBefore =
            if (response.hasCursor) response.nextBefore else response.games.lastOrNull()?.createdAt
        return ApiPage(response.games, nextBefore)
    }

    /** `POST /games/join`: join by invite code alone; the code is the lookup key and the response
     *  carries the resolved `gameId`. The code is sent verbatim: the server owns normalization
     *  (ASCII-only uppercase plus trim, INV-1), and mirroring it here would just shadow the
     *  contract. */
    public suspend fun joinGame(code: String): GameMembershipResponse =
        send(
            Endpoint(
                "POST",
                listOf("games", "join"),
                body = encode(JoinGameRequest.serializer(), JoinGameRequest(code)),
            ),
            GameMembershipResponse.serializer(),
        )

    /** `POST /games/{id}/join`: join a known game, the code as capability. */
    public suspend fun joinGame(gameId: String, code: String): GameMembershipResponse =
        send(
            Endpoint(
                "POST",
                listOf("games", gameId, "join"),
                body = encode(JoinGameRequest.serializer(), JoinGameRequest(code)),
            ),
            GameMembershipResponse.serializer(),
        )

    /** `GET /games/{id}`: the member-only game view (solution-stripped puzzle, membership, session
     *  endpoint, invite code). */
    public suspend fun game(gameId: String): GameView =
        send(Endpoint("GET", listOf("games", gameId)), GameView.serializer())

    /** `GET /games/{id}/analysis`: the completed-game post-game bundle (first-correct owners,
     *  momentum, moments; INV-6-safe, userIds and numbers only). Member-gated and completed-only;
     *  an ongoing or abandoned game, or the brief completion race, answers 404 GAME_NOT_FOUND,
     *  surfaced as the typed [CrossyApiError.Api] envelope. */
    public suspend fun gameAnalysis(gameId: String): AnalysisView =
        send(Endpoint("GET", listOf("games", gameId, "analysis")), AnalysisView.serializer())

    /** `GET /games/{id}/keystrokes`: the completed game's play log, every keystroke with its letter
     *  (design/post-game/ENDGAME.md section 7.1). Returned as the raw body for the strict reader
     *  ([crossy.protocol.EndgameWire.readKeystrokes]), which refuses a malformed log whole. Gated to
     *  members at completion: a later joiner is `NOT_PARTICIPANT` (403). [EndgameRoutes] is the
     *  caller that turns statuses into the surface's answers. */
    public suspend fun endgameKeystrokesBody(gameId: String): String =
        perform(Endpoint("GET", listOf("games", gameId, "keystrokes"))).first.decodeToString()

    /** `GET /games/{id}/picks`: the completed game's picks, letter-free (ENDGAME.md section 7.2).
     *  Returned as the raw body for [crossy.protocol.EndgameWire.readPicks]. */
    public suspend fun endgamePicksBody(gameId: String): String =
        perform(Endpoint("GET", listOf("games", gameId, "picks"))).first.decodeToString()

    /** `GET /games/{id}/pictures/{hash}`: the bytes of a picture on the puzzle's board (section 12, "A picture on the
     *  board"). [PictureShelf] keeps them. */
    public suspend fun gamePicture(gameId: String, hash: String): ByteArray =
        perform(Endpoint("GET", listOf("games", gameId, "pictures", hash))).first

    /** `GET /games/{id}/ending`: what a completed game's puzzle ends with, unread, or null for none (section 12, "Reading
     *  an ending"). It is an answer, so it is asked for once the game is completed and never before (INV-6). A refusal of
     *  any other kind than that there is none to give this person is thrown: the room did not say. */
    public suspend fun gameEnding(gameId: String): JsonElement? {
        val body = try {
            perform(Endpoint("GET", listOf("games", gameId, "ending"))).first
        } catch (refused: CrossyApiError.Api) {
            return if (refused.status in 400..499) null else throw refused
        } catch (refused: CrossyApiError.InvalidResponse) {
            return if (refused.status in 400..499) null else throw refused
        }
        return try {
            ProtocolJson.parseToJsonElement(body.decodeToString())
        } catch (_: SerializationException) {
            // What cannot be read was never said, and asking again would bring the same.
            null
        }
    }

    /** `POST /games/{id}/role`: self role change. The only server-supported transition is spectator
     *  to solver; any other target is refused `VALIDATION`, and a guest is refused
     *  `FULL_ACCOUNT_REQUIRED`. */
    public suspend fun changeRole(gameId: String, to: Role): GameMembershipResponse =
        send(
            Endpoint(
                "POST",
                listOf("games", gameId, "role"),
                body = encode(RoleChangeRequest.serializer(), RoleChangeRequest(to)),
            ),
            GameMembershipResponse.serializer(),
        )

    /** `DELETE /games/{id}/members/{userId}`: kick (host only; never the host themselves). Removes
     *  membership and writes the denylist in one transaction server-side. */
    public suspend fun kickMember(gameId: String, userId: String): KickResponse =
        send(
            Endpoint("DELETE", listOf("games", gameId, "members", userId)),
            KickResponse.serializer(),
        )

    /** `POST /games/{id}/abandon`: terminal state via the session service (host only). No request
     *  body; the route reads none. */
    public suspend fun abandonGame(gameId: String): AbandonResponse =
        send(Endpoint("POST", listOf("games", gameId, "abandon")), AbandonResponse.serializer())

    /** `POST /games/{id}/share`: mint (or return) the game's public completion share link (§12;
     *  design/post-game/SHARE.md). Gated exactly as the analysis endpoint (member + completed):
     *  a non-member is `NOT_PARTICIPANT`, a not-yet-completed game is `GAME_NOT_FOUND`, both
     *  surfaced as the typed [CrossyApiError.Api] envelope. Idempotent server-side (one active
     *  token per game), so a re-POST returns the existing link, never a second live one. No request
     *  body; the route reads none. The returned `shareUrl` is the sole capability the card URL and
     *  the system-share text are built from ([ShareCard]); INV-6 holds (no solution content). */
    public suspend fun mintShare(gameId: String): ShareResponse =
        send(Endpoint("POST", listOf("games", gameId, "share")), ShareResponse.serializer())

    // MARK: - Screen seats, the member side (§12b)

    /** `POST /games/{id}/screens {code}`: bind the TV showing [code] to this room as a screen seat
     *  (201). The code rides the body, never the path, and is read on the phone first
     *  ([crossy.protocol.ScreenCode.read]); the API reads it again and is the authority. A code that
     *  names no pairing waiting for a room is `SCREEN_CODE_INVALID`, a room with four seats is
     *  `SCREEN_LIMIT`, both 422 and surfaced as the typed [CrossyApiError.Api]. Only ever called
     *  from inside the room with what the member typed or scanned there, never from a link the app
     *  was opened with (§12b step 2). */
    public suspend fun redeemScreen(gameId: String, code: String): RedeemScreenResponse =
        send(
            Endpoint(
                "POST",
                listOf("games", gameId, "screens"),
                body = encode(RedeemScreenRequest.serializer(), RedeemScreenRequest(code)),
            ),
            RedeemScreenResponse.serializer(),
        )

    /** `GET /games/{id}/screens`: the room's live seats, oldest first (§12b). */
    public suspend fun screens(gameId: String): ScreenSeatList =
        send(Endpoint("GET", listOf("games", gameId, "screens")), ScreenSeatList.serializer())

    /** `DELETE /games/{id}/screens/{seatId}`: disconnect a seat. Any member may; idempotent `204`,
     *  a seat already gone or another game's answered the same (§12b). */
    public suspend fun revokeScreen(gameId: String, seatId: String) {
        perform(Endpoint("DELETE", listOf("games", gameId, "screens", seatId)))
    }

    // MARK: - Account (§12: DELETE /account)

    /** `DELETE /account`: tombstone the caller's own account, with host succession or auto-abandon
     *  per hosted game. */
    public suspend fun deleteAccount(): DeleteAccountResponse =
        send(Endpoint("DELETE", listOf("account")), DeleteAccountResponse.serializer())

    // MARK: - Self display identity (§12: GET /me, PATCH /me)

    /** `GET /me`: the caller's own display identity, the read the onboarding trigger confirms against
     *  and Settings loads from (docs/design/name-onboarding §7.1). Works with zero games.
     *  `displayName` may be null (the one place null crosses the wire, so a client can detect a
     *  nameless account); `needsName` is the server-computed trigger. Twin of iOS `getMe()`. */
    public suspend fun me(): MeResponse =
        send(Endpoint("GET", listOf("me")), MeResponse.serializer())

    /** `PATCH /me`: set the caller's own display name (§7.2). The name is sent verbatim; the server
     *  canonicalizes (NFC, trim, collapse) and validates (§5) and returns the canonical stored value,
     *  so the client adopts exactly what the server kept. A well-formed name that violates a rule
     *  throws [CrossyApiError.Api] with a `NAME_*` code (422); a spent write window throws
     *  [CrossyApiError.RateLimited] carrying the `Retry-After` delay (429). Twin of iOS
     *  `updateDisplayName(_:)`. */
    public suspend fun updateDisplayName(name: String): MeResponse =
        send(
            Endpoint(
                "PATCH",
                listOf("me"),
                body = encode(UpdateDisplayNameRequest.serializer(), UpdateDisplayNameRequest(name)),
            ),
            MeResponse.serializer(),
        )

    /** `PATCH /me`: set the caller's own personal reaction set (§9, §12; D25). `set` is five emoji
     *  graphemes in slot order, or null to RESET to the default five; the request encodes the
     *  `reactionSet` key ALWAYS (explicit null included), so null is the reset command and never an
     *  omission. The set is sent byte-exact; the server validates (the REACTION_SET_* 422s) and
     *  returns the canonical stored value the client adopts (a null `reactionSet` in the response =
     *  the defaults). A well-formed set that violates a rule throws [CrossyApiError.Api] with a
     *  `REACTION_SET_*` code (422); a spent write window throws [CrossyApiError.RateLimited] (429).
     *  Twin of iOS `updateReactionSet(_:)`. */
    public suspend fun updateReactionSet(set: List<String>?): MeResponse =
        send(
            Endpoint(
                "PATCH",
                listOf("me"),
                body = encode(UpdateReactionSetRequest.serializer(), UpdateReactionSetRequest(set)),
            ),
            MeResponse.serializer(),
        )

    // MARK: - Request plumbing

    /**
     * @property signedIn false for a public read, which is asked as nobody: no bearer is resolved or sent.
     * @property secret the address or the answer holds what must reach no log (a crew's link, INV-S11), so a
     *   failure carries only what kind of failure it was, never what it said.
     */
    internal class Endpoint(
        val method: String,
        val path: List<String>,
        val query: List<Pair<String, String>> = emptyList(),
        val body: ByteArray? = null,
        val headers: Map<String, String> = emptyMap(),
        val signedIn: Boolean = true,
        val secret: Boolean = false,
    )

    /** The condition of a read that names the tag of the last answer, when there was one. */
    internal fun unless(tag: String?): Map<String, String> = tag?.let { mapOf("If-None-Match" to it) }.orEmpty()

    /** One raw trip: the body, the HTTP status, and the parsed Retry-After delay (only meaningful on
     *  a 429). Threaded so `outcome` can lift a 429 into [CrossyApiError.RateLimited] with the header
     *  the UI honors (R4), while every other status reads body and status alone. */
    internal class RawResponse(
        val body: ByteArray,
        val status: Int,
        val retryAfterSeconds: Double?,
        val tag: String? = null,
    )

    internal fun <T> encode(serializer: kotlinx.serialization.SerializationStrategy<T>, value: T): ByteArray =
        ProtocolJson.encodeToString(serializer, value).encodeToByteArray()

    /** The two pagination query parameters, named exactly as the API reads them (`limit`,
     *  `before`). Absent parameters are omitted, not sent empty: omission is the honest encoding of
     *  "not asked". */
    internal fun pageQuery(limit: Int?, before: String?): List<Pair<String, String>> = buildList {
        if (limit != null) add("limit" to limit.toString())
        if (before != null) add("before" to before)
    }

    private fun urlFor(endpoint: Endpoint): HttpUrl {
        // Path segments here are all URL-safe (UUIDs, fixed words); the join code rides the body,
        // never the path. Trim a trailing slash on the base so `/` origins do not double up.
        val base = baseUrl.toString().trimEnd('/')
        val path = endpoint.path.joinToString("/")
        val builder = "$base/$path".toHttpUrl().newBuilder()
        for ((name, value) in endpoint.query) builder.addQueryParameter(name, value)
        return builder.build()
    }

    /** One round trip: token, request, status split, decode. The §12 contract in one place so every
     *  method above stays a route description. */
    internal suspend fun <T> send(endpoint: Endpoint, deserializer: DeserializationStrategy<T>): T {
        val (data, status) = perform(endpoint)
        return decode(endpoint, deserializer, data, status)
    }

    private fun <T> decode(
        endpoint: Endpoint,
        deserializer: DeserializationStrategy<T>,
        data: ByteArray,
        status: Int,
    ): T = try {
        ProtocolJson.decodeFromString(deserializer, data.decodeToString())
    } catch (e: Exception) {
        throw CrossyApiError.DecodingFailed(status, endpoint.sayable(e))
    }

    /** A read that names the tag of the last answer: the body with its own tag, or null for a `304`, when
     *  nothing has changed since. */
    internal suspend fun <T> sendIfChanged(endpoint: Endpoint, deserializer: DeserializationStrategy<T>): Pair<T, String?>? {
        val trip = exchange(endpoint)
        if (trip.status == 304) return null
        val (data, status) = outcome(trip)
        return decode(endpoint, deserializer, data, status) to trip.tag
    }

    /** For a route that answers `204`. */
    internal suspend fun sendNoContent(endpoint: Endpoint) {
        perform(endpoint)
    }

    /** The failure as it may be logged. The message of a transport or a JSON error can quote the address
     *  or the body. */
    private fun Endpoint.sayable(e: Exception): Exception =
        if (secret) SecretFailure("${e::class.simpleName}") else e

    private class SecretFailure(kind: String) : Exception(kind)

    /**
     * The shared trip split on status: the raw 2xx body and its status code. A non-2xx throws the typed
     * §12 envelope here, so the caller never repeats it.
     */
    private suspend fun perform(endpoint: Endpoint): Pair<ByteArray, Int> = outcome(exchange(endpoint))

    /**
     * The trip itself, whatever its status: resolve the token, build and issue the request.
     *
     * A server 401 on a token the client still thought valid (clock skew, a server-side revocation,
     * a shortened TTL) triggers exactly one reactive refresh-and-retry: force a fresh token, rebuild
     * the request, re-issue once. Only 401 retries; every other status passes through unchanged
     * (DENIED, GAME_NOT_FOUND, and friends are not auth staleness). If the forced refresh cannot
     * produce a token, the original 401 outcome is surfaced, so the two 401 exits stay consistent
     * and the retry never loops (INV-11).
     */
    private suspend fun exchange(endpoint: Endpoint): RawResponse {
        if (!endpoint.signedIn) return roundTrip(endpoint, null)
        val token = try {
            tokenProvider.currentToken()
        } catch (e: Throwable) {
            throw CrossyApiError.TokenUnavailable(e)
        }

        val first = roundTrip(endpoint, token)
        if (first.status != 401) return first

        // One reactive refresh: replay the request with a freshly minted token. If the refresh
        // throws (terminal sign-out, or transient weather rethrown), do not loop; surface the
        // original 401 outcome instead.
        val refreshed = try {
            tokenProvider.refreshedToken()
        } catch (e: Throwable) {
            return first
        }

        return roundTrip(endpoint, refreshed)
    }

    /** One request build and issue with the given bearer, returning the raw body, HTTP status, and
     *  parsed Retry-After for the caller to split on. Transport weather throws here as
     *  [CrossyApiError.Transport]. */
    private suspend fun roundTrip(endpoint: Endpoint, bearer: String?): RawResponse {
        val requestBody = when {
            endpoint.body != null -> endpoint.body.toRequestBody(JSON_MEDIA_TYPE)
            // OkHttp requires a body for POST/PUT; a bodiless POST (abandon) sends an empty one with
            // no content type, so the wire matches the iOS bodiless POST.
            endpoint.method == "POST" || endpoint.method == "PUT" -> ByteArray(0).toRequestBody(null)
            else -> null
        }
        val request = Request.Builder()
            .url(urlFor(endpoint))
            .method(endpoint.method, requestBody)
            .header("Accept", "application/json")
            .apply { if (bearer != null) header("Authorization", "Bearer $bearer") }
            .apply { for ((name, value) in endpoint.headers) header(name, value) }
            .build()

        val response = try {
            httpClient.newCall(request).await()
        } catch (e: IOException) {
            throw CrossyApiError.Transport(endpoint.sayable(e))
        }
        return response.use {
            RawResponse(
                body = it.body?.bytes() ?: ByteArray(0),
                status = it.code,
                retryAfterSeconds = retryAfterSeconds(it),
                tag = it.header("ETag"),
            )
        }
    }

    /** The `Retry-After` header as a seconds delay, null when absent or not a plain integer/decimal
     *  count. The API sends the delta-seconds form; an HTTP-date form is not parsed here (it never
     *  arrives from this API), so it degrades to null rather than guessing a clock. Twin of iOS
     *  `retryAfterSeconds`. */
    private fun retryAfterSeconds(response: Response): Double? =
        response.header("Retry-After")?.trim()?.toDoubleOrNull()

    /** The status split: a 2xx returns its body and status; a non-2xx throws the typed §12 envelope,
     *  keyed on the stable code. A 429 lifts into [CrossyApiError.RateLimited] so the UI can honor
     *  the Retry-After header (R4); the delay lives in the header, not the body, so every other
     *  non-2xx stays the plain typed envelope (mirrors the iOS 429 branch). The envelope's `error`
     *  stays a plain string, so a code outside today's vocabulary still decodes and surfaces typed
     *  (degraded, never crashed). */
    private fun outcome(raw: RawResponse): Pair<ByteArray, Int> {
        if (raw.status in 200..299) return raw.body to raw.status
        val envelope = try {
            ProtocolJson.decodeFromString(APIErrorEnvelope.serializer(), raw.body.decodeToString())
        } catch (e: Exception) {
            throw CrossyApiError.InvalidResponse(raw.status)
        }
        if (raw.status == 429) throw CrossyApiError.RateLimited(raw.retryAfterSeconds, envelope)
        throw CrossyApiError.Api(raw.status, envelope)
    }
}
