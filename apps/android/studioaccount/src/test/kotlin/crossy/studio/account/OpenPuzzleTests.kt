package crossy.studio.account

import androidx.sqlite.driver.bundled.BundledSQLiteDriver
import crossy.studio.opened
import crossy.studio.readJson
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withContext
import kotlinx.coroutines.yield
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir
import java.io.File

/**
 * One open puzzle and the phone's storage: nothing typed is lost. The cases of apps/web/src/studio/store/openPuzzle.test.ts
 * that an app without tabs has.
 */
class OpenPuzzleTests {
    private val nobody = MakerSession.NOBODY
    private val long = notes("A note. ".repeat(6_000))
    private val full = SaveState.Failed(SaveFailure.FULL)

    private fun TestPhone.makeRoom() = database.limit(pages = 1_000_000)

    @Test
    fun savesWhatIsTyped_andKeepsItWithItsUndoSteps() = inWorld {
        val phone = phone(nobody)
        val id = phone.create("...")
        val page = phone.page(id)
        val editor = TestEditor(page)
        page.run(letter(0, "C"))
        page.run(letter(1, "A"))
        assertEquals(SaveState.Saving, page.saving)
        page.save()
        assertEquals(SaveState.Saved, page.saving)
        page.close()
        val again = phone.page(id)
        assertEquals("CA.", again.row)
        assertEquals(editor.steps, again.history)
    }

    @Test
    fun whatIsTypedIsOnThePhoneWhenLeavingOrClosingReturns() = inWorld {
        val phone = phone(nobody)
        val id = phone.create("...")
        val page = phone.page(id)
        page.run(letter(0, "C"))
        page.run(letter(1, "A"))
        phone.puzzles.leaving()
        assertEquals("CA.", phone.database.open(id)?.row)
        assertEquals(SaveState.Saved, page.saving)
        page.run(letter(2, "T"))
        page.close()
        assertEquals("CAT", phone.database.open(id)?.row)
        // What was on its way when it closed lands on nothing.
        breathe()
        assertEquals("CAT", phone.database.open(id)?.row)
        assertEquals(1, phone.database.rows().size)
    }

    /** With threads of its own: letters typed faster than they are written, and the app told to leave. */
    @OptIn(ExperimentalCoroutinesApi::class)
    @Test
    fun anOlderCopyNeverLandsOnANewerOne(@TempDir folder: File) = runBlocking {
        val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default.limitedParallelism(1))
        val puzzles = MakerPuzzles(
            DevicePuzzles(databaseIn(folder, { 0 }), Dispatchers.IO.limitedParallelism(1)), TestSession(nobody),
            { error("nobody is signed in") }, StudioTime(scope, System::currentTimeMillis), ALWAYS_CLASH, settle = 5,
        )
        withContext(scope.coroutineContext) {
            val id = puzzles.create(drawn("....."))
            val page = (puzzles.open(id) as OpenResult.Open).puzzle
            val rows = listOf("A....", "AB...", "ABC..", "ABCD.", "ABCDE", "....E").map { drawn(it) }
            repeat(300) { round ->
                page.changed(rows[round % rows.size])
                if (round % 7 == 0) yield()
                if (round % 11 == 0) puzzles.leaving()
            }
            puzzles.leaving()
            assertEquals(page.row, databaseIn(folder, { 0 }).open(id)?.row)
            page.save()
            assertEquals(SaveState.Saved, page.state.first { it.saving != SaveState.Saving }.saving)
            assertNull(page.copyId)
            puzzles.close()
        }
        scope.cancel()
    }

    @Test
    fun savesTheUndoStepsOnAPauseAndOnTheWayOut_neverWithEveryLetter() = inWorld {
        val phone = phone(nobody)
        val id = phone.create("...")
        val page = phone.page(id)
        val editor = TestEditor(page)
        fun steps() = phone.database.open(id)?.history
        listOf("A", "B", "C").forEachIndexed { i, value ->
            page.run(letter(i, value))
            pass(100)
            assertNull(steps())
        }
        assertEquals(SaveState.Saved, page.saving)
        pass(OpenPuzzle.PAUSE_FOR_STEPS)
        assertEquals("steps", steps())
        editor.steps = "more"
        page.run(letter(0, "Z"))
        phone.puzzles.leaving()
        assertEquals("more", steps())
    }

    /** What the desk waits for between two letters. */
    @Test
    fun whatWasChangedIsOnThePhoneOnceItIsWritten() = inWorld {
        val phone = phone(nobody)
        val id = phone.create("...")
        val page = phone.page(id)
        page.written()
        page.run(letter(0, "C"))
        assertEquals("...", phone.database.open(id)?.row)
        page.written()
        assertEquals("C..", phone.database.open(id)?.row)
        page.run(letter(1, "A"))
        page.run(letter(2, "T"))
        page.written()
        assertEquals("CAT", phone.database.open(id)?.row)
    }

    /** It is said, and typing goes on. */
    @Test
    fun aFullPhoneKeepsNobodyWaiting() = inWorld {
        val phone = phone(nobody)
        val page = phone.page(phone.create("..."))
        phone.database.limit(pages = 1)
        page.run(long)
        page.written()
        assertEquals(full, page.saving)
    }

    /** They come after the document, and a letter typed is not kept waiting for them. */
    @Test
    fun undoStepsThatAreNotKnownYetAreSavedOnceTheyAre() = inWorld {
        val phone = phone(nobody)
        val id = phone.create("...")
        val page = phone.page(id)
        val editor = TestEditor(page)
        fun steps() = phone.database.open(id)?.history
        page.run(letter(0, "C"))
        page.save()
        assertEquals("steps", steps())
        editor.steps = null
        page.run(letter(1, "A"))
        page.save()
        assertEquals(SaveState.Saved, page.saving)
        assertEquals("CA.", phone.database.open(id)?.row)
        assertEquals("steps", steps())
        editor.steps = "late"
        phone.puzzles.leaving()
        assertEquals("late", steps())
    }

    /** The first moments of a screen, before it says who edits. */
    @Test
    fun savesWithoutUndoStepsWhenNobodyHasAny() = inWorld {
        val phone = phone(nobody)
        val page = phone.page(phone.create("..."))
        page.run(letter(0, "C"))
        page.save()
        assertEquals(SaveState.Saved, page.saving)
    }

    @Test
    fun theCopyThatLostIsKeptAsAPuzzleOfItsOwn_INVS6() = inWorld {
        val phone = phone(nobody)
        val id = phone.create("...")
        val page = phone.page(id)
        val editor = TestEditor(page)
        phone.write(id, "C..")
        page.run(letter(0, "D"))
        until("a copy") { page.copyId != null }
        assertEquals("C..", page.row)
        assertEquals(1, editor.took.size)
        assertEquals("D..", phone.row(page.copyId!!))
        page.run(letter(1, "A"))
        page.save()
        assertEquals("CA.", phone.row(id))
    }

    @Test
    fun saysWhenItIsNotSavedAndWhy_andSavesAgainWhenAsked() = inWorld {
        val phone = phone(nobody)
        val id = phone.create("...")
        val page = phone.page(id)
        phone.database.limit(pages = 1)
        TestEditor(page).steps = "x".repeat(2_000_000)
        page.run(letter(0, "C"))
        page.save()
        assertEquals(full, page.saving)
        // It waits for a change or a person, not in a loop.
        pass(10_000)
        assertEquals(full, page.saving)
        phone.makeRoom()
        page.save()
        assertEquals(SaveState.Saved, page.saving)
        assertEquals("C..", phone.row(id))
    }

    // MARK: what could not be saved

    /** Letters on a phone with no room for them, and the page they were typed on closed. */
    private suspend fun TestPhone.leaveUnsaved(): String {
        val id = create("...")
        val page = page(id)
        database.limit(pages = 1)
        page.run(long)
        page.run(letter(0, "C"))
        page.save()
        assertEquals(full, page.saving)
        page.close()
        return id
    }

    @Test
    fun isThereWhenThePuzzleOpensAgain_andIsSavedThen_INVS6() = inWorld {
        val phone = phone(nobody)
        val id = phone.leaveUnsaved()
        val fuller = phone.page(id)
        assertEquals("C..", fuller.row, "there is still no room")
        assertEquals(full, fuller.saving)
        fuller.close()
        phone.makeRoom()
        val page = phone.page(id)
        assertEquals("C..", page.row)
        until("saved") { page.saving == SaveState.Saved }
        assertNull(page.copyId)
        page.run(letter(1, "A"))
        page.run(letter(0, "B"))
        page.close()
        // Kept no longer than it is needed.
        val again = phone.page(id)
        assertEquals("BA.", again.row)
        assertNull(again.copyId)
        assertEquals(1, phone.database.rows().size)
    }

    @Test
    fun isAPuzzleOfItsOwnOnceSomethingNewerIsSaved_andThePageSaysSo_INVS6() = inWorld {
        val phone = phone(nobody)
        val id = phone.leaveUnsaved()
        phone.makeRoom()
        phone.write(id, "DOG")
        val page = phone.page(id)
        until("a copy") { page.copyId != null }
        assertEquals("DOG", page.row)
        assertEquals("C..", phone.row(page.copyId!!))
        page.close()
        // Once is enough.
        val again = phone.page(id)
        pass(1000)
        assertNull(again.copyId)
        assertEquals(2, phone.database.rows().size)
    }

    /** The app can end in the background, with no page closed. */
    @Test
    fun isThereAfterTheAppEnds_INVS6() = inWorld {
        val phone = phone(nobody)
        val id = phone.create("...")
        val page = phone.page(id)
        phone.database.limit(pages = 1)
        page.run(long)
        page.run(letter(0, "C"))
        phone.puzzles.leaving()
        assertEquals(full, page.saving)
        val again = (phone.againOffline().open(id) as OpenResult.Open).puzzle
        assertEquals("C..", again.row)
        until("saved") { again.saving == SaveState.Saved }
    }

    @Test
    fun makesNoCopyOfWhatWasSavedAllTheSame_norOfWhatCannotBeRead() = inWorld {
        val phone = phone(nobody)
        val id = phone.create("CAT")
        val unsaved = phone.database.unsaved
        for (document in listOf(drawn("CAT").json, readJson("""{"schemaVersion":null}""")!!)) {
            unsaved.keep(id, Unsaved(after = 0, document))
            val page = phone.page(id)
            assertNull(unsaved.read(id))
            assertNull(page.copyId)
            assertEquals("CAT", page.row)
            page.close()
        }
        assertEquals(1, phone.database.rows().size)
    }

    @Test
    fun leavesWhatANewerAppLeftBehindForOneThatCanReadIt_INVS9() = inWorld {
        val phone = phone(nobody)
        val id = phone.create("CAT")
        val left = Unsaved(after = 0, readJson("""{"schemaVersion":99}""")!!)
        phone.database.unsaved.keep(id, left)
        val page = phone.page(id)
        assertNull(page.copyId)
        page.run(letter(0, "B"))
        page.close()
        assertEquals(left, phone.database.unsaved.read(id))
    }

    @Test
    fun goesOnKeepingItWhileThereIsNoRoomForACopy_INVS6() = inWorld {
        val phone = phone(nobody)
        val id = phone.create("...")
        val left = Unsaved(after = 0, drawn("OLD").after(long).json)
        phone.database.unsaved.keep(id, left)
        phone.database.limit(pages = 1)
        val page = phone.page(id)
        assertNull(page.copyId)
        page.close()
        assertEquals(left, phone.database.unsaved.read(id))
        phone.makeRoom()
        val again = phone.page(id)
        until("a copy") { again.copyId != null }
        assertNull(phone.database.unsaved.read(id))
    }

    @Test
    fun bringsBackAPuzzleDeletedUnderIt_withWhatIsHere() = inWorld {
        val phone = phone(nobody)
        val id = phone.create("...")
        val page = phone.page(id)
        phone.database.remove(id)
        page.run(letter(0, "C"))
        breathe()
        assertEquals(SaveState.Failed(SaveFailure.GONE), page.saving)
        page.restore()
        page.save()
        assertEquals("C..", phone.row(id))
    }

    @Test
    fun deletingAnOpenPuzzleClosesIt_andKeepsWhatWasTyped() = inWorld {
        val phone = phone(nobody)
        val id = phone.create("...")
        val page = phone.page(id)
        page.run(letter(0, "C"))
        phone.puzzles.remove(id)
        page.run(letter(1, "A"))
        breathe()
        assertEquals(listOf(id), phone.ids(Shelf.DELETED))
        phone.puzzles.restore(id)
        assertEquals("C..", phone.row(id))
    }

    @Test
    fun aDamagedPuzzleIsSaidToBe_andLeftAsItIs() = inWorld {
        val phone = phone(nobody)
        val id = phone.create("CAT")
        val file = Sql(BundledSQLiteDriver().open(phone.file.path))
        for ((text, result) in listOf("half a puz" to OpenResult.Damaged, """{"schemaVersion":99}""" to OpenResult.MadeByNewer)) {
            file.run("UPDATE documents SET document = ?", text)
            assertEquals(result, phone.puzzles.open(id))
            assertEquals(text, file.run("SELECT document FROM documents").single().text(0))
        }
        file.run("UPDATE documents SET document = ?", drawn("CAT").json.toString())
        assertEquals(drawn("CAT"), opened(phone.puzzles.stored(id)?.document))
    }
}
