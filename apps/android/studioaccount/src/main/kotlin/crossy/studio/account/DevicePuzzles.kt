package crossy.studio.account

import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.withContext

/**
 * The phone's puzzles as the rest of the module asks for them: away from the main thread, one thing after another, and
 * telling who listens when the list has something new to say. `turns` runs one piece of work at a time.
 */
internal class DevicePuzzles(val database: PuzzleDatabase, private val turns: CoroutineDispatcher) : SyncStorage {
    val changed = Listeners()
    private var told = database.news

    /** Ask the database something, in turn. */
    suspend fun <T> ask(work: (PuzzleDatabase) -> T): T = try {
        withContext(turns) { work(database) }
    } finally {
        catchUp()
    }

    /**
     * Ask at once and wait, for the moment the app is leaving. It can come before what is still in line, and every call names
     * the revision it is from.
     */
    fun <T> askNow(work: (PuzzleDatabase) -> T): T = try {
        work(database)
    } finally {
        catchUp()
    }

    private fun catchUp() {
        val news = database.news
        if (news == told) return
        told = news
        changed.tell()
    }

    /** That the account has all of a puzzle is no news to the puzzles on the phone, and it is to a list that says what waits. */
    override suspend fun keep(id: String, at: Int, record: SyncRecord, allSaved: Boolean): Boolean =
        ask { it.keep(id, at, record, allSaved) }.also { isKept -> if (isKept && allSaved) changed.tell() }

    override suspend fun forgetAccount(id: String) = ask { it.forgetAccount(id) }
}
