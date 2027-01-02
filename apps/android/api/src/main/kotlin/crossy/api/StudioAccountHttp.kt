// One maker's puzzles in their account, and publishing them, over the Studio's routes (PROTOCOL.md section 12c) and the rooms
// of section 12. Everything heard is said again in the Studio's own terms: this and StudioRoutes.kt are the only files that
// know a route or a code of the Studio's. Twin of apps/ios StudioAccountHTTP.swift.

package crossy.api

import crossy.protocol.APIErrorCode
import crossy.protocol.CreateGameRequest
import crossy.protocol.StudioEdition
import crossy.protocol.StudioPage
import crossy.protocol.StudioRow
import crossy.protocol.StudioVersion
import crossy.protocol.WireTime
import crossy.studio.Opened
import crossy.studio.StudioDocument
import crossy.studio.account.AccountAnswer
import crossy.studio.account.AccountPort
import crossy.studio.account.Found
import crossy.studio.account.Held
import crossy.studio.account.ListedPuzzle
import crossy.studio.account.NoAnswer
import crossy.studio.account.PublishAnswer
import crossy.studio.account.PublishedEdition
import crossy.studio.account.PublishingPort
import crossy.studio.account.PuzzleSummary
import crossy.studio.account.Refusal
import crossy.studio.account.Reply
import crossy.studio.account.Room
import crossy.studio.account.Shelf
import crossy.studio.openDocument
import crossy.studio.readJson
import kotlinx.coroutines.TimeoutCancellationException
import kotlinx.coroutines.withTimeout
import kotlinx.serialization.json.JsonElement
import okhttp3.HttpUrl
import okhttp3.OkHttpClient
import java.util.UUID

/** For one maker. `signedIn` is who is signed in at that moment. */
public class StudioAccountHttp internal constructor(
    private val account: String,
    baseUrl: HttpUrl,
    tokens: BearerTokenProvider,
    private val signedIn: () -> String?,
    httpClient: OkHttpClient,
    /** An answer that has not come by now is not waited for. The call may have landed all the same. */
    private val longestWait: Long,
) : AccountPort, PublishingPort {
    public constructor(
        account: String, baseUrl: HttpUrl, tokens: BearerTokenProvider, signedIn: () -> String?, httpClient: OkHttpClient,
    ) : this(account, baseUrl, tokens, signedIn, httpClient, longestWait = 30_000)

    private val client = CrossyApiClient(baseUrl, TokensOfThisMaker(tokens), httpClient)

    /** The token of this maker or none: the session may change while a token is being fetched (INV-S10). */
    private inner class TokensOfThisMaker(private val tokens: BearerTokenProvider) : BearerTokenProvider {
        override suspend fun currentToken() = mine(tokens.currentToken())
        override suspend fun refreshedToken() = mine(tokens.refreshedToken())
        private fun mine(token: String) = if (signedIn() == account) token else throw SignedOutError()
    }

    // MARK: Asking

    private sealed interface Heard<out T> {
        data class Answer<T>(val value: T) : Heard<T>
    }
    private sealed interface No : Heard<Nothing> {
        data class None(val why: NoAnswer) : No

        /** Too many calls. It can say for how long. */
        data class SlowDown(val retryAfter: Long?) : No

        /** `code` is null for one this app does not know and for none. */
        data class Refused(val status: Int, val code: APIErrorCode?) : No
    }

    private suspend fun <T> ask(call: suspend (CrossyApiClient) -> T): Heard<T> {
        if (signedIn() != account) return No.None(NoAnswer.NotSignedIn)
        val heard = try {
            Heard.Answer(withTimeout(longestWait) { call(client) })
        } catch (_: TimeoutCancellationException) {
            No.None(NoAnswer.Offline())
        } catch (e: CrossyApiError) {
            meaningOf(e)
        }
        return if (heard is Heard.Answer || signedIn() == account) heard else No.None(NoAnswer.NotSignedIn)
    }

    private fun meaningOf(e: CrossyApiError): No = when (e) {
        is CrossyApiError.TokenUnavailable ->
            No.None(if (e.cause is SignedOutError) NoAnswer.NotSignedIn else NoAnswer.Offline())
        is CrossyApiError.RateLimited -> No.SlowDown(e.retryAfterSeconds?.let { (it * 1000).toLong() })
        is CrossyApiError.Api -> refusal(e.status, e.envelope.code)
        is CrossyApiError.InvalidResponse -> refusal(e.status ?: 500, code = null)
        is CrossyApiError.DecodingFailed, is CrossyApiError.Transport -> No.None(NoAnswer.Offline())
    }

    private fun refusal(status: Int, code: APIErrorCode?): No = when {
        status == 401 || code == APIErrorCode.FULL_ACCOUNT_REQUIRED -> No.None(NoAnswer.NotSignedIn)
        status == 429 -> No.SlowDown(retryAfter = null)
        status >= 500 -> No.None(NoAnswer.Offline())
        else -> No.Refused(status, code)
    }

    /** When it is nothing this caller knows how to say: ask again later. */
    private fun whyNone(heard: No): NoAnswer = when (heard) {
        is No.None -> heard.why
        is No.SlowDown -> NoAnswer.Offline(heard.retryAfter)
        else -> NoAnswer.Offline()
    }

    private val No.code: APIErrorCode? get() = (this as? No.Refused)?.code

    /** Every row, page after page, until `isEnough`. */
    private suspend fun <Row> pages(
        isEnough: (List<Row>) -> Boolean = { false }, page: suspend (CrossyApiClient, cursor: String?) -> StudioPage<Row>,
    ): Heard<List<Row>> {
        val rows = mutableListOf<Row>()
        var cursor: String? = null
        do {
            val from = cursor
            val next = when (val heard = ask { page(it, from) }) {
                is No -> return heard
                is Heard.Answer -> heard.value
            }
            rows += next.rows
            cursor = next.next
        } while (cursor != null && !isEnough(rows))
        return Heard.Answer(rows)
    }

    /** As it can be written back, or not at all (INV-S15). */
    private fun read(document: JsonElement): Opened = openDocument(readJson(document.toString()))

    // MARK: The maker's puzzles

    override suspend fun list(shelf: Shelf): Reply<List<ListedPuzzle>> {
        val heard = pages { client, cursor -> client.studioPuzzles(isTrash = shelf == Shelf.DELETED, cursor) }
        return when (heard) {
            is Heard.Answer -> Reply.Said(heard.value.map(::listed))
            is No -> Reply.None(whyNone(heard))
        }
    }

    override suspend fun open(id: String, known: Int?): AccountAnswer {
        val there = when (val heard = ask { it.openStudioPuzzle(id, known) }) {
            is Heard.Answer -> heard.value ?: return AccountAnswer.Unchanged
            is No -> return when (heard.code) {
                APIErrorCode.PUZZLE_DELETED -> AccountAnswer.Deleted
                APIErrorCode.STUDIO_PUZZLE_NOT_FOUND -> AccountAnswer.Gone
                else -> AccountAnswer.None(whyNone(heard))
            }
        }
        return when (val opened = read(there.document)) {
            is Opened.Document ->
                AccountAnswer.Opened(Held(there.revision, opened.document), at(there.updatedAt), at(there.createdAt))
            Opened.MadeByNewer -> AccountAnswer.TooNew
            is Opened.Damaged -> AccountAnswer.None(NoAnswer.Offline())
        }
    }

    // A maker without the feature hears what an unknown route says.
    override suspend fun create(id: String, document: StudioDocument): AccountAnswer =
        put(id, document, from = null, keepPrevious = false, noRoute = AccountAnswer.Refused(Refusal.OTHER))

    // An API older than this app has no such route. The puzzle is not gone.
    override suspend fun save(id: String, document: StudioDocument, from: Int, keepPrevious: Boolean): AccountAnswer =
        put(id, document, from, keepPrevious, noRoute = AccountAnswer.None(NoAnswer.Offline()))

    private suspend fun put(
        id: String, document: StudioDocument, from: Int?, keepPrevious: Boolean, noRoute: AccountAnswer,
    ): AccountAnswer {
        val heard = ask { it.putStudioPuzzle(id, document.json, from, keepPrevious) }
        return when (heard) {
            is Heard.Answer -> AccountAnswer.Saved(heard.value.revision)
            is No.None, is No.SlowDown -> AccountAnswer.None(whyNone(heard))
            is No.Refused -> when (heard.code) {
                APIErrorCode.PUZZLE_DELETED -> AccountAnswer.Deleted
                APIErrorCode.STUDIO_PUZZLE_NOT_FOUND -> AccountAnswer.Gone
                APIErrorCode.REVISION_MISMATCH -> AccountAnswer.ChangedElsewhere
                APIErrorCode.SCHEMA_TOO_OLD, APIErrorCode.SCHEMA_UNKNOWN -> AccountAnswer.TooNew
                APIErrorCode.DOCUMENT_TOO_LARGE -> AccountAnswer.Refused(Refusal.TOO_LARGE)
                APIErrorCode.LIMIT_REACHED -> AccountAnswer.Refused(Refusal.TOO_MANY)
                else -> if (heard.status == 404) noRoute else AccountAnswer.Refused(Refusal.OTHER)
            }
        }
    }

    override suspend fun remove(id: String): AccountAnswer = moved(ask { it.deleteStudioPuzzle(id) }, AccountAnswer.Removed)
    override suspend fun restore(id: String): AccountAnswer = moved(ask { it.undeleteStudioPuzzle(id) }, AccountAnswer.Restored)

    private fun moved(heard: Heard<Unit>, done: AccountAnswer): AccountAnswer = when (heard) {
        is Heard.Answer -> done
        is No -> when (heard.code) {
            APIErrorCode.STUDIO_PUZZLE_NOT_FOUND -> AccountAnswer.Gone
            // An account that is full takes nothing out of its trash.
            APIErrorCode.LIMIT_REACHED -> AccountAnswer.Refused(Refusal.TOO_MANY)
            else -> AccountAnswer.None(whyNone(heard))
        }
    }

    // MARK: Publishing

    override suspend fun publish(id: String, revision: Int, key: UUID): Reply<PublishAnswer> =
        when (val heard = ask { it.publishStudioPuzzle(id, revision, key) }) {
            is Heard.Answer -> Reply.Said(PublishAnswer.Published(edition(heard.value)))
            is No -> refusedPress(heard)?.let { Reply.Said(it) } ?: Reply.None(whyNone(heard))
        }

    /** Null: it is no answer to a press. */
    private fun refusedPress(heard: No): PublishAnswer? = when (heard) {
        is No.None -> null
        is No.SlowDown -> PublishAnswer.TooOften
        is No.Refused -> when (heard.code) {
            APIErrorCode.PUZZLE_DELETED -> PublishAnswer.Deleted
            APIErrorCode.STUDIO_PUZZLE_NOT_FOUND -> PublishAnswer.Gone
            APIErrorCode.REVISION_MISMATCH -> PublishAnswer.MovedOn
            APIErrorCode.NOT_PUBLISHABLE -> PublishAnswer.NotReady
            APIErrorCode.SCHEMA_TOO_OLD, APIErrorCode.SCHEMA_UNKNOWN -> PublishAnswer.TooNew
            // What the feature's guard says.
            else -> PublishAnswer.NotAllowed.takeIf { heard.status == 404 }
        }
    }

    override suspend fun editions(id: String): Reply<Found<List<PublishedEdition>>> =
        found(ask { it.studioEditions(id) }) { it.map(::edition) }

    override suspend fun withdraw(id: String, number: Int): Reply<Found<PublishedEdition>> =
        found(ask { it.withdrawStudioEdition(id, number) }, ::edition)

    private fun <T, V> found(heard: Heard<T>, read: (T) -> V): Reply<Found<V>> = when (heard) {
        is Heard.Answer -> Reply.Said(Found.There(read(heard.value)))
        is No -> when (heard.code) {
            APIErrorCode.PUZZLE_DELETED -> Reply.Said(Found.Deleted)
            APIErrorCode.STUDIO_PUZZLE_NOT_FOUND, APIErrorCode.EDITION_NOT_FOUND -> Reply.Said(Found.Gone)
            else -> Reply.None(whyNone(heard))
        }
    }

    override suspend fun published(id: String, revision: Int): Reply<StudioDocument?> {
        fun isIt(version: StudioVersion) = version.kind == "edition" && version.revision == revision
        val kept = when (val heard = pages({ it.any(::isIt) }) { client, cursor -> client.studioVersions(id, cursor) }) {
            is Heard.Answer -> heard.value.firstOrNull(::isIt) ?: return Reply.Said(null)
            is No -> return noDocument(heard)
        }
        return when (val heard = ask { it.studioVersion(id, kept.id) }) {
            is Heard.Answer -> Reply.Said((read(heard.value) as? Opened.Document)?.document)
            is No -> noDocument(heard)
        }
    }

    private fun noDocument(heard: No): Reply<StudioDocument?> = when (heard.code) {
        APIErrorCode.PUZZLE_DELETED, APIErrorCode.STUDIO_PUZZLE_NOT_FOUND, APIErrorCode.VERSION_NOT_FOUND -> Reply.Said(null)
        else -> Reply.None(whyNone(heard))
    }

    // MARK: Rooms

    override suspend fun startRoom(puzzleId: String): Reply<Room?> =
        room(ask { it.createGame(CreateGameRequest(puzzleId)) }) { Room(it.gameId, it.inviteCode) }

    override suspend fun room(puzzleId: String): Reply<Room?> = room(ask { it.listGames(limit = 100) }) { page ->
        page.rows
            .filter { it.puzzle.puzzleId == puzzleId && it.createdBy == account && it.completedAt == null && it.abandonedAt == null }
            .maxByOrNull { at(it.createdAt) }
            ?.let { game -> game.inviteCode?.let { Room(game.gameId, it) } }
    }

    private fun <T> room(heard: Heard<T>, read: (T) -> Room?): Reply<Room?> = when (heard) {
        is Heard.Answer -> Reply.Said(read(heard.value))
        is No -> if (heard.code == APIErrorCode.PUZZLE_NOT_FOUND) Reply.Said(null) else Reply.None(whyNone(heard))
    }
}

/** One that does not read is as old as can be. */
private fun at(time: String): Long = WireTime.milliseconds(time) ?: 0

private fun listed(row: StudioRow): ListedPuzzle {
    val squares = row.picture.joinToString("")
    fun indexes(of: String) = squares.indices.filter { squares[it] in of }
    return ListedPuzzle(
        id = row.id,
        summary = PuzzleSummary(
            title = row.title.trim(), rows = row.rows, cols = row.cols, blocks = indexes("#_"), filled = indexes("o"),
            openSquares = row.openSquares,
        ),
        revision = row.revision,
        createdAt = at(row.createdAt),
        savedAt = at(row.updatedAt),
        deletedAt = row.deletedAt?.let(::at),
        isPublished = row.isPublished,
    )
}

private fun edition(wire: StudioEdition) =
    PublishedEdition(wire.number, wire.puzzleId, wire.revision, at(wire.publishedAt), wire.withdrawnAt?.let(::at))
