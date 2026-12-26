// The Rooms list's reads (PROTOCOL.md section 12): the first page, the pages after it, a pull, and the read
// made when the person comes back to the app. RoomsHost draws what stands here.

package crossy.app

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import crossy.api.ApiPage
import crossy.protocol.GameSummary
import crossy.ui.ArrivalFailure
import crossy.ui.orderedByActivity
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

internal class RoomsList(
    private val page: suspend (before: String?) -> ApiPage<GameSummary>,
    /** Each first page that lands, for the shape the next first load draws. */
    private val onFirstPage: (List<GameSummary>) -> Unit = {},
    /** A read that failed, for the log. */
    private val onFailed: (Exception) -> Unit = {},
) {
    /** Every page read so far. Each is ordered by activity within itself and never across pages. */
    var rows by mutableStateOf<List<GameSummary>>(emptyList())
        private set

    /** The first read is out. */
    var isLoading by mutableStateOf(true)
        private set

    /** A pull is out. */
    var isRefreshing by mutableStateOf(false)
        private set

    /** Why the last read failed, or a room did not open. */
    var failure by mutableStateOf<ArrivalFailure?>(null)
        private set

    /** The cursor of the page after the last (`nextBefore`), or null at the list's end. */
    private var next: String? = null
    private var isReadingMore = false

    // One read of the list at a time, so an older answer never lands on a newer one.
    private val reading = Mutex()

    suspend fun load() {
        isLoading = true
        try {
            read(atLeast = 0)
        } finally {
            isLoading = false
        }
    }

    suspend fun refresh() {
        isRefreshing = true
        failure = null
        try {
            read(atLeast = 0)
        } finally {
            isRefreshing = false
        }
    }

    /** The person is back in the app: what is on screen is read again, all of it, and stays until the answer. */
    suspend fun returned() = read(atLeast = rows.size)

    /** The page after the last. One that fails takes nothing off the screen, and is asked for again. */
    suspend fun more() {
        val cursor = next ?: return
        if (isReadingMore) return
        isReadingMore = true
        try {
            val after = page(cursor)
            // The list was read again meanwhile, and this page may not be the one after it now.
            if (next != cursor) return
            rows = rows + orderedByActivity(after.rows)
            next = after.nextBefore.takeIf { after.rows.isNotEmpty() }
        } catch (e: CancellationException) {
            throw e
        } catch (_: Exception) {
        } finally {
            isReadingMore = false
        }
    }

    fun say(failure: ArrivalFailure) {
        this.failure = failure
    }

    private suspend fun read(atLeast: Int) = reading.withLock {
        try {
            val first = page(null)
            onFirstPage(first.rows)
            var read = orderedByActivity(first.rows)
            var cursor = first.nextBefore
            while (cursor != null && read.size < atLeast) {
                val after = page(cursor)
                read = read + orderedByActivity(after.rows)
                cursor = after.nextBefore.takeIf { after.rows.isNotEmpty() }
            }
            rows = read
            next = cursor
            failure = null
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            onFailed(e)
            failure = e.arrivalFailure()
        }
    }
}
