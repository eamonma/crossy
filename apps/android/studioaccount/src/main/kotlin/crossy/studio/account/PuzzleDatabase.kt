// The maker's puzzles on this phone, in one SQLite file: each one's summary (what the list reads, and the save counter), its
// document, its undo steps and what the account has of it. A save writes all it changes in one transaction, so a puzzle is
// never half saved, and only from the revision it names (INV-S6). The twin of
// apps/web/src/studio/storage/deviceRepository.ts.
//
// The file belongs in the phone's backups. A puzzle made signed out, or with work the account has not had yet, is nowhere
// else. A backup that is older than the account does no harm when it comes back: what it remembers of the account is as old
// as the copy beside it, so the two are merged like any two devices.
package crossy.studio.account

import androidx.sqlite.SQLiteDriver
import crossy.studio.Opened
import crossy.studio.StudioDocument
import crossy.studio.Unlogged
import crossy.studio.openDocument
import crossy.studio.readJson
import kotlinx.serialization.SerializationException
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonElement
import java.io.File
import java.util.UUID

/** Why a save did not happen. */
enum class SaveFailure {
    FULL,
    UNAVAILABLE,

    /** There is no such puzzle, or it is deleted. */
    GONE,
}

data class StoredPuzzle(
    val id: String,
    /** As it was saved. Null: it is not JSON, which `openDocument` calls damaged. */
    val document: JsonElement?,
    /** The phone's save counter. */
    val revision: Int,
    val savedAt: Long,
    /** The undo steps, as the editor wrote them. */
    val history: String?,
) : Unlogged()

internal sealed interface SaveResult {
    data class Saved(val revision: Int, val at: Long) : SaveResult

    /** Another save landed first. Nothing was written. */
    data class ChangedElsewhere(val current: StoredPuzzle) : SaveResult
    data class Failed(val why: SaveFailure) : SaveResult
}

/** Whose a puzzle is, and what is remembered of its account copy. */
internal sealed interface Ownership {
    data class Of(val owner: String, val isGone: Boolean, val record: SyncRecord) : Ownership

    /** A newer app wrote what is remembered. */
    data class MadeByNewer(val owner: String) : Ownership
}

/**
 * A press of Publish that is not answered yet, written down before it is sent. No letters, clues or titles: a key, numbers
 * and `printOf`'s short string for what was sent.
 */
internal data class SentPress(val key: UUID, val revision: Int, val print: String?)

/** What people solve, as this phone last published it. */
internal data class LastPublished(val number: Int, val print: String)

/** `folder` is made when it is not there. Every call takes its turn, from any thread, and throws only `StorageFailed`. */
class PuzzleDatabase(
    private val folder: File,
    private val driver: SQLiteDriver,
    private val now: () -> Long,
    private val newId: () -> String,
) {
    private val lock = Any()
    private var opened: Sql? = null

    /** What could not be saved here. */
    internal val unsaved = UnsavedPuzzles(File(folder, "unsaved"))

    /** Goes up each time the list of puzzles has something new to say. */
    @Volatile
    internal var news = 0
        private set

    private fun database(): Sql {
        opened?.let { return it }
        if (!folder.isDirectory && !folder.mkdirs()) throw StorageFailed(isFull = false)
        val connection = failing { driver.open(File(folder, "puzzles.sqlite").path) }
        try {
            val sql = Sql(connection)
            sql.run("PRAGMA busy_timeout = 2000")
            // A commit is on the disk before it answers, and a reader never sees half of one.
            sql.run("PRAGMA journal_mode = WAL")
            sql.run("PRAGMA synchronous = FULL")
            val version = sql.run("PRAGMA user_version").single().int(0) ?: 0
            // Written by a newer app: left as it is.
            if (version > VERSION) throw StorageFailed(isFull = false)
            if (version < VERSION) make(sql)
            return sql.also { opened = it }
        } catch (e: StorageFailed) {
            connection.close()
            throw e
        }
    }

    private fun make(sql: Sql) = sql.transaction {
        sql.run(
            """
            CREATE TABLE puzzles (
              id TEXT PRIMARY KEY, summary TEXT NOT NULL, revision INTEGER NOT NULL, created_at INTEGER NOT NULL,
              saved_at INTEGER NOT NULL, deleted_at INTEGER, owner TEXT, account_revision INTEGER, account_saved INTEGER,
              account_deleted INTEGER NOT NULL, account_gone INTEGER NOT NULL, account_published INTEGER NOT NULL)
            """,
        )
        sql.run("CREATE TABLE documents (id TEXT PRIMARY KEY, document TEXT NOT NULL)")
        sql.run("CREATE TABLE histories (id TEXT PRIMARY KEY, history TEXT NOT NULL)")
        sql.run(
            """
            CREATE TABLE accounts (
              id TEXT PRIMARY KEY, base_revision INTEGER, base TEXT, sent TEXT, sent_from INTEGER, sent_keeps INTEGER)
            """,
        )
        sql.run("CREATE TABLE presses (id TEXT PRIMARY KEY, key TEXT NOT NULL, revision INTEGER NOT NULL, print TEXT)")
        sql.run("CREATE TABLE published (id TEXT PRIMARY KEY, number INTEGER NOT NULL, print TEXT NOT NULL)")
        sql.run("PRAGMA user_version = $VERSION")
    }

    private fun <T> transact(work: (Sql) -> T): T = synchronized(lock) {
        val sql = database()
        sql.transaction { work(sql) }
    }

    /** For tests: a phone with no more room than this. */
    internal fun limit(pages: Int) {
        synchronized(lock) { database().run("PRAGMA max_page_count = $pages") }
    }

    private fun tell() = synchronized(lock) { news += 1 }

    // MARK: Rows

    private fun rowsOf(sql: Sql, where: String, vararg values: Any?): List<DevicePuzzle> =
        sql.run("SELECT $COLUMNS FROM puzzles $where", *values).mapNotNull(::read)

    private fun read(row: Row): DevicePuzzle? {
        val summary = try {
            Json.decodeFromString<PuzzleSummary>(row.text(1).orEmpty())
        } catch (_: SerializationException) {
            return null
        }
        return DevicePuzzle(
            id = row.text(0)!!,
            summary = summary,
            revision = row.int(2)!!,
            createdAt = row.long(3)!!,
            savedAt = row.long(4)!!,
            deletedAt = row.long(5),
            account = row.text(6)?.let { owner ->
                AccountMark(
                    owner, revision = row.int(7), saved = row.int(8), isDeleted = row.flag(9), isGone = row.flag(10),
                    isPublished = row.flag(11),
                )
            },
        )
    }

    private fun find(sql: Sql, id: String): DevicePuzzle? = rowsOf(sql, "WHERE id = ?", id).firstOrNull()

    private fun write(sql: Sql, row: DevicePuzzle) {
        val mark = row.account
        fun flag(isSet: Boolean?) = if (isSet == true) 1 else 0
        sql.run(
            "INSERT OR REPLACE INTO puzzles ($COLUMNS) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            row.id, Json.encodeToString(row.summary), row.revision, row.createdAt, row.savedAt, row.deletedAt, mark?.owner,
            mark?.revision, mark?.saved, flag(mark?.isDeleted), flag(mark?.isGone), flag(mark?.isPublished),
        )
    }

    private fun write(sql: Sql, row: DevicePuzzle, document: String, history: String?) {
        write(sql, row)
        sql.run("INSERT OR REPLACE INTO documents VALUES (?, ?)", row.id, document)
        if (history != null) sql.run("INSERT OR REPLACE INTO histories VALUES (?, ?)", row.id, history)
    }

    private fun stored(sql: Sql, row: DevicePuzzle): StoredPuzzle {
        val document = sql.run("SELECT document FROM documents WHERE id = ?", row.id).firstOrNull()?.text(0)
        val history = sql.run("SELECT history FROM histories WHERE id = ?", row.id).firstOrNull()?.text(0)
        return StoredPuzzle(row.id, document?.let(::readJson), row.revision, row.savedAt, history)
    }

    /**
     * Change a puzzle's row, and with `record` what is remembered of its account copy. `to` says null to leave both as they
     * are, and the answer is then false.
     */
    private fun change(
        id: String, isNews: Boolean, record: SyncRecord? = null, to: (DevicePuzzle) -> DevicePuzzle?,
    ): Boolean {
        val isDone = transact { sql ->
            val next = find(sql, id)?.let(to) ?: return@transact false
            write(sql, next)
            if (record != null) write(sql, id, record)
            true
        }
        if (isDone && isNews) tell()
        return isDone
    }

    // MARK: Puzzles

    /** Every puzzle on the phone, whoever's it is, deleted ones too, the last saved first. */
    internal fun rows(): List<DevicePuzzle> = transact { sql ->
        clearOut(sql)
        rowsOf(sql, "ORDER BY saved_at DESC, id")
    }

    /** Puzzles deleted more than 30 days ago go for good, the next time anyone looks. */
    private fun clearOut(sql: Sql) {
        for (row in sql.run("SELECT id FROM puzzles WHERE deleted_at < ?", now() - KEEP_DELETED)) {
            val id = row.text(0)!!
            for (table in TABLES) sql.run("DELETE FROM $table WHERE id = ?", id)
            unsaved.forget(id)
        }
    }

    /** Null when there is no such puzzle, or it is deleted. */
    internal fun open(id: String): StoredPuzzle? = transact { sql ->
        find(sql, id)?.takeIf { it.deletedAt == null }?.let { stored(sql, it) }
    }

    /** The document may be mid-edit; it is stored whole. Without a history, the one kept stays. */
    internal fun save(id: String, document: StudioDocument, from: Int, history: String? = null): SaveResult {
        // The slow part, before the lock.
        val text = document.json.toString()
        val summary = PuzzleSummary.of(document)
        return try {
            transact { sql ->
                val row = find(sql, id)?.takeIf { it.deletedAt == null } ?: return@transact SaveResult.Failed(SaveFailure.GONE)
                if (row.revision != from) return@transact SaveResult.ChangedElsewhere(stored(sql, row))
                val next = row.copy(summary = summary, savedAt = now(), revision = from + 1)
                write(sql, next, text, history)
                SaveResult.Saved(next.revision, next.savedAt)
            }.also { if (it is SaveResult.Saved) tell() }
        } catch (e: StorageFailed) {
            SaveResult.Failed(if (e.isFull) SaveFailure.FULL else SaveFailure.UNAVAILABLE)
        }
    }

    /**
     * The new puzzle's id, a UUID, which the account knows it by too. `owner`: whose it is from the start, so no moment of it
     * is nobody's.
     */
    internal fun create(document: StudioDocument, owner: String? = null): String {
        val at = now()
        val row = DevicePuzzle(newId(), PuzzleSummary.of(document), 1, at, at, account = owner?.let(::AccountMark))
        transact { write(it, row, document.json.toString(), history = null) }
        tell()
        return row.id
    }

    internal fun remove(id: String) {
        val at = now()
        change(id, isNews = true) { it.copy(deletedAt = at) }
    }

    internal fun restore(id: String) {
        change(id, isNews = true) { it.copy(deletedAt = null) }
    }

    // MARK: What the account has

    private fun write(sql: Sql, id: String, record: SyncRecord) {
        val (base, sent) = record
        sql.run(
            "INSERT OR REPLACE INTO accounts VALUES (?, ?, ?, ?, ?, ?)",
            id, base?.revision, base?.document?.json?.toString(), sent?.document?.json?.toString(), sent?.from,
            sent?.let { if (it.keepPrevious) 1 else 0 },
        )
    }

    /** Null when the puzzle is nobody's. */
    internal fun ownership(id: String): Ownership? {
        val (mark, row) = transact { sql ->
            val columns = "base_revision, base, sent, sent_from, sent_keeps"
            find(sql, id)?.account to sql.run("SELECT $columns FROM accounts WHERE id = ?", id).firstOrNull()
        }
        if (mark == null) return null
        // A memory that is damaged is none, and the puzzle is then met as if this phone had never heard of its copy there.
        fun document(text: String?) = when (val opened = text?.let { openDocument(readJson(it)) }) {
            is Opened.Document -> opened.document
            Opened.MadeByNewer -> throw MadeByNewer()
            else -> null
        }
        return try {
            val base = document(row?.text(1))
            val sent = document(row?.text(2))
            val record = SyncRecord(
                base = base?.let { Held(row!!.int(0)!!, it) },
                sent = sent?.let { Sent(it, from = row!!.int(3), keepPrevious = row.flag(4)) },
            )
            Ownership.Of(mark.owner, mark.isGone, record)
        } catch (_: MadeByNewer) {
            Ownership.MadeByNewer(mark.owner)
        }
    }
    private class MadeByNewer : Exception()

    /** The puzzle belongs to this account from now on, and goes there. One that belongs to another stays with it. */
    internal fun give(id: String, owner: String) {
        change(id, isNews = true, record = SyncRecord()) { row ->
            val mark = row.account
            if (mark == null || mark.owner == owner && mark.isGone) row.copy(account = AccountMark(owner)) else null
        }
    }

    /**
     * Remember where the puzzle stands. Refused (false) when the phone's copy is no longer at `at`: it has been saved since,
     * and what is remembered then is newer.
     */
    internal fun keep(id: String, at: Int, record: SyncRecord, allSaved: Boolean): Boolean =
        change(id, isNews = false, record = record) { row ->
            val mark = row.account?.takeIf { !it.isGone && row.revision == at } ?: return@change null
            row.copy(account = mark.copy(revision = record.base?.revision, saved = at.takeIf { allSaved }))
        }

    /** Put a puzzle from the account on the phone, unless it is there. */
    internal fun put(id: String, owner: String, held: Held, createdAt: Long, savedAt: Long) {
        val mark = AccountMark(owner, revision = held.revision, saved = 1)
        val row = DevicePuzzle(id, PuzzleSummary.of(held.document), 1, createdAt, savedAt, account = mark)
        val isNew = transact { sql ->
            if (find(sql, id) != null) return@transact false
            write(sql, row, held.document.json.toString(), history = null)
            write(sql, id, SyncRecord(base = held))
            true
        }
        if (isNew) tell()
    }

    /** `follow` is null when this phone asked for it, and its copy is where it should be. */
    internal fun accountDeleted(id: String, isDeleted: Boolean, follow: Follow? = null) {
        change(id, isNews = follow != null) { row ->
            val mark = row.account ?: return@change null
            val deletedAt = when (follow) {
                null -> row.deletedAt
                is Follow.Deleted -> follow.at
                Follow.Kept -> null
            }
            row.copy(deletedAt = deletedAt, account = mark.copy(isDeleted = isDeleted))
        }
    }

    /** Remember whether people can start a room on it. */
    internal fun accountPublished(id: String, isPublished: Boolean) {
        change(id, isNews = false) { row ->
            val mark = row.account?.takeIf { !it.isGone && it.isPublished != isPublished } ?: return@change null
            row.copy(account = mark.copy(isPublished = isPublished))
        }
    }

    /** The account no longer has the puzzle. It keeps its owner. */
    internal fun forgetAccount(id: String) {
        change(id, isNews = true, record = SyncRecord()) { row ->
            row.account?.let { row.copy(account = AccountMark(it.owner, isGone = true)) }
        }
    }

    // MARK: Publishing

    internal fun sentPress(id: String): SentPress? {
        val row = transact { it.run("SELECT key, revision, print FROM presses WHERE id = ?", id) }.firstOrNull() ?: return null
        return SentPress(UUID.fromString(row.text(0)), row.int(1)!!, row.text(2))
    }

    /** Null: it has been answered. */
    internal fun keepSent(id: String, press: SentPress?) {
        transact { sql ->
            if (press == null) sql.run("DELETE FROM presses WHERE id = ?", id)
            else sql.run("INSERT OR REPLACE INTO presses VALUES (?, ?, ?, ?)", id, "${press.key}", press.revision, press.print)
        }
    }

    internal fun lastPublished(id: String): LastPublished? =
        transact { it.run("SELECT number, print FROM published WHERE id = ?", id) }.firstOrNull()
            ?.let { LastPublished(it.int(0)!!, it.text(1)!!) }

    internal fun keepPublished(id: String, last: LastPublished) {
        transact { it.run("INSERT OR REPLACE INTO published VALUES (?, ?, ?)", id, last.number, last.print) }
    }

    internal companion object {
        const val KEEP_DELETED = 30L * 24 * 60 * 60 * 1000
        const val VERSION = 1
        private const val COLUMNS = "id, summary, revision, created_at, saved_at, deleted_at, owner, account_revision, " +
            "account_saved, account_deleted, account_gone, account_published"
        private val TABLES = listOf("puzzles", "documents", "histories", "accounts", "presses", "published")
    }
}
