package crossy.studio.account

import androidx.sqlite.driver.bundled.BundledSQLiteDriver
import crossy.studio.opened
import crossy.studio.readJson
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.runBlocking
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir
import java.io.File
import java.util.UUID

/**
 * The phone's storage, on a real file. The cases of apps/web/src/studio/storage/deviceRepository.test.ts that a phone has:
 * `again` stands for its reload, and a second connection for its second tab.
 */
class PuzzleDatabaseTests {
    @TempDir
    lateinit var root: File
    private val folder get() = File(root, "studio")
    private var now = 1000L
    private var databases = 0
    private val again: PuzzleDatabase get() = databaseIn(folder, { now }, "p${++databases}")

    private val cat = drawn("CAT", "#..", "...", title = " Pets ")
    private val dog = drawn("DOG", "#..", "...")
    private val long = cat.after(notes("A note. ".repeat(6000)))

    private fun PuzzleDatabase.ids(isDeleted: Boolean = false) =
        rows().filter { (it.deletedAt != null) == isDeleted }.map { it.id }
    private fun file() = Sql(BundledSQLiteDriver().open(File(folder, "puzzles.sqlite").path))

    // MARK: puzzles on this phone

    @Test
    fun keepsAPuzzleItsUndoStepsAndItsSummaryAcrossARelaunch() {
        val id = again.create(cat)
        now = 2000
        assertEquals(SaveResult.Saved(2, 2000), again.save(id, cat, from = 1, history = "steps"))
        // A save without undo steps leaves the ones that are there.
        again.save(id, cat, from = 2)
        val stored = again.open(id)!!
        assertEquals(cat, opened(stored.document))
        assertEquals(3, stored.revision)
        assertEquals("steps", stored.history)
        val summary = PuzzleSummary("Pets", 3, 3, blocks = listOf(3), filled = listOf(0, 1, 2), openSquares = 8)
        assertEquals(listOf(DevicePuzzle(id, summary, 3, createdAt = 1000, savedAt = 2000)), again.rows())
    }

    /** Undo steps can be two hundred times the size of the puzzle, and the phone's own SQLite reads no row past two megabytes. */
    @Test
    fun readsUndoStepsOfManyMegabytes() {
        val steps = "x".repeat(6_000_000)
        val id = again.create(cat)
        again.save(id, cat, from = 1, history = steps)
        assertEquals(steps, again.open(id)?.history)
    }

    @Test
    fun refusesASaveFromAnOlderRevision_writesNothing_andSaysWhatIsThere_INVS6() {
        val here = again
        val there = again
        val id = here.create(cat)
        here.save(id, dog, from = 1)
        val refused = there.save(id, cat, from = 1) as SaveResult.ChangedElsewhere
        assertEquals(2, refused.current.revision)
        assertEquals("DOG", here.open(id)?.row)
    }

    @Test
    fun ofTwoSavesFromOneRevisionAtOnce_exactlyOneLands_INVS6() = runBlocking {
        val databases = List(4) { again }
        val id = databases[0].create(cat)
        val saves = databases.map { async(Dispatchers.IO) { it.save(id, cat, from = 1) } }.awaitAll()
        assertEquals(1, saves.count { it is SaveResult.Saved })
    }

    @Test
    fun listsTheLastSavedFirst() {
        val puzzles = again
        val first = puzzles.create(cat)
        now = 2000
        val second = puzzles.create(cat)
        now = 3000
        puzzles.save(first, cat, from = 1)
        assertEquals(listOf(first, second), puzzles.ids())
    }

    @Test
    fun keepsADeletedPuzzleFor30Days_andBringsItBackWhole() {
        val puzzles = again
        val id = puzzles.create(cat)
        puzzles.remove(id)
        assertEquals(emptyList<String>(), puzzles.ids())
        assertNull(puzzles.open(id))
        assertEquals(SaveResult.Failed(SaveFailure.GONE), puzzles.save(id, cat, from = 1))
        now += PuzzleDatabase.KEEP_DELETED
        assertEquals(listOf(id), puzzles.ids(isDeleted = true))
        puzzles.restore(id)
        assertEquals(listOf(id), puzzles.ids())
        assertEquals("CAT", puzzles.open(id)?.row)
    }

    @Test
    fun dropsADeletedPuzzleForGoodAfter30Days() {
        val puzzles = again
        val id = puzzles.create(cat, owner = "me")
        puzzles.keepPublished(id, LastPublished(1, "x"))
        puzzles.unsaved.keep(id, Unsaved(1, dog.json))
        assertEquals(Unsaved(1, dog.json), again.unsaved.read(id))
        puzzles.remove(id)
        now += PuzzleDatabase.KEEP_DELETED + 1
        assertEquals(emptyList<DevicePuzzle>(), puzzles.rows())
        now = 1000 // nothing left to bring back, whatever the time
        assertEquals(emptyList<DevicePuzzle>(), puzzles.rows())
        assertNull(puzzles.lastPublished(id))
        assertNull(again.unsaved.read(id))
    }

    @Test
    fun hasNewsWhenAPuzzleChanges_andNoneWhenOnlySyncingDid() {
        val puzzles = again
        val id = puzzles.create(cat, owner = "me")
        assertEquals(1, puzzles.news)
        puzzles.keep(id, at = 1, SyncRecord(), allSaved = true)
        assertEquals(1, puzzles.news)
        puzzles.remove(id)
        assertEquals(2, puzzles.news)
    }

    @Test
    fun saysTheStorageIsUnavailable_andAsksItAgainEachTime() {
        folder.writeText("a file where the folder should be")
        val puzzles = again
        assertFalse(assertThrows(StorageFailed::class.java) { puzzles.rows() }.isFull)
        assertEquals(SaveResult.Failed(SaveFailure.UNAVAILABLE), puzzles.save("p", cat, from = 1))
        folder.delete()
        assertEquals(emptyList<DevicePuzzle>(), puzzles.rows())
    }

    @Test
    fun saysThePhoneIsFull_andKeepsWhatWasThere() {
        val puzzles = again
        val id = puzzles.create(cat)
        puzzles.limit(pages = 1)
        assertEquals(SaveResult.Failed(SaveFailure.FULL), puzzles.save(id, long, from = 1))
        assertTrue(assertThrows(StorageFailed::class.java) { puzzles.create(long) }.isFull)
        assertEquals("CAT", puzzles.open(id)?.row)
        puzzles.limit(pages = 1_000_000)
        assertEquals(SaveResult.Saved(2, 1000), puzzles.save(id, long, from = 1))
    }

    @Test
    fun leavesAFileFromANewerAppAsItIs_INVS9() {
        val id = again.create(cat)
        file().run("PRAGMA user_version = ${PuzzleDatabase.VERSION + 1}")
        assertThrows(StorageFailed::class.java) { again.rows() }
        file().run("PRAGMA user_version = ${PuzzleDatabase.VERSION}")
        assertEquals(listOf(id), again.ids())
    }

    @Test
    fun aFieldThisAppDoesNotKnowIsKept_INVS15() {
        val document = opened(readJson(cat.json.toString().dropLast(1) + ""","later":{"n":9007199254740993}}"""))
        val id = again.create(document)
        assertEquals(document.json, again.open(id)?.document)
    }

    // MARK: what this phone remembers of the account

    private val record = SyncRecord(Held(7, cat), Sent(dog, from = 7, keepPrevious = false))

    @Test
    fun remembersItAcrossARelaunchAndThroughSavesOnThePhone() {
        val puzzles = again
        val id = puzzles.create(cat)
        assertNull(puzzles.ownership(id))
        puzzles.give(id, "me")
        assertEquals(Ownership.Of("me", isGone = false, SyncRecord()), puzzles.ownership(id))
        assertTrue(puzzles.keep(id, at = 1, record, allSaved = true))
        puzzles.save(id, dog, from = 1)
        assertEquals(Ownership.Of("me", isGone = false, record), again.ownership(id))
        assertEquals(AccountMark("me", revision = 7, saved = 1), again.rows().single().account)
    }

    @Test
    fun refusesWhatIsRememberedOnceThePuzzleWasSavedSince_INVS6() {
        val puzzles = again
        val id = puzzles.create(cat, owner = "me")
        puzzles.save(id, dog, from = 1)
        assertFalse(puzzles.keep(id, at = 1, record, allSaved = true))
        assertEquals(Ownership.Of("me", isGone = false, SyncRecord()), puzzles.ownership(id))
    }

    @Test
    fun leavesAPuzzleWithTheAccountItBelongsTo_INVS10() {
        val puzzles = again
        val id = puzzles.create(cat, owner = "me")
        puzzles.keep(id, at = 1, record, allSaved = false)
        puzzles.give(id, "someone else")
        assertEquals(Ownership.Of("me", isGone = false, record), puzzles.ownership(id))
    }

    @Test
    fun putsAPuzzleFromTheAccountHere_andNeverOverOneThatIsHere() {
        val puzzles = again
        puzzles.put("a", "me", Held(7, cat), createdAt = 10, savedAt = 20)
        assertEquals(1, puzzles.open("a")?.revision)
        assertEquals(20, puzzles.open("a")?.savedAt)
        assertEquals(AccountMark("me", revision = 7, saved = 1), puzzles.rows().single().account)
        puzzles.save("a", dog, from = 1)
        puzzles.put("a", "me", Held(8, cat), createdAt = 10, savedAt = 20)
        assertEquals("DOG", puzzles.open("a")?.row)
        assertEquals(Ownership.Of("me", isGone = false, SyncRecord(Held(7, cat))), puzzles.ownership("a"))
    }

    @Test
    fun notesThatTheAccountDeletedAPuzzle_andForgetsOneItLost() {
        val puzzles = again
        puzzles.put("a", "me", Held(7, cat), createdAt = 1, savedAt = 1)
        puzzles.accountDeleted("a", isDeleted = true, Follow.Deleted(at = 900))
        assertNull(puzzles.open("a"))
        assertEquals(900, puzzles.rows().single().deletedAt)
        assertEquals(true, puzzles.rows().single().account?.isDeleted)
        puzzles.accountDeleted("a", isDeleted = false, Follow.Kept)
        assertNotNull(puzzles.open("a"))
        puzzles.accountPublished("a", true)
        assertEquals(true, puzzles.rows().single().account?.isPublished)
        puzzles.forgetAccount("a")
        val gone = Ownership.Of("me", isGone = true, SyncRecord())
        assertEquals(gone, puzzles.ownership("a"))
        assertEquals(false, puzzles.rows().single().account?.isPublished)
        assertEquals("CAT", puzzles.open("a")?.row)
        // It is still its maker's. They may save it to their account again, from the start.
        puzzles.give("a", "someone else")
        assertEquals(gone, puzzles.ownership("a"))
        puzzles.give("a", "me")
        assertEquals(gone.copy(isGone = false), puzzles.ownership("a"))
    }

    @Test
    fun saysWhenANewerAppWroteWhatIsRemembered_INVS9() {
        val id = again.create(cat, owner = "me")
        again.keep(id, at = 1, record, allSaved = false)
        file().run("UPDATE accounts SET base = ?", """{"schemaVersion":99}""")
        assertEquals(Ownership.MadeByNewer("me"), again.ownership(id))
    }

    // MARK: a press of Publish

    @Test
    fun aPressSurvivesTheAppEnding() {
        val press = SentPress(UUID.randomUUID(), revision = 7, print = null)
        again.keepSent("a", press)
        assertEquals(press, again.sentPress("a"))
        again.keepSent("a", null)
        assertNull(again.sentPress("a"))
        again.keepPublished("a", LastPublished(2, "x"))
        assertEquals(LastPublished(2, "x"), again.lastPublished("a"))
    }
}
