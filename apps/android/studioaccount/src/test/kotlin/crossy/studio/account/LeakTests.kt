package crossy.studio.account

import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.io.File

/** INV-S11: a maker's document, title or address is in no log, error or analytics event. */
class LeakTests {
    private val secret = drawn("CAT", title = "SECRET").after(notes("SECRET"))

    @Test
    fun nothingThatHoldsAPuzzlePrintsIt_INVS11() = inWorld {
        val phone = phone()
        val id = phone.puzzles.create(secret)
        val page = phone.page(id)
        until("saved") { page.status == SyncStatus.Saved }
        page.run(notes("SECRET still"))
        val held = Held(1, secret)
        val record = SyncRecord(held, Sent(secret, from = 1, keepPrevious = true))
        val opened = AccountAnswer.Opened(held, savedAt = 0, createdAt = 0)
        val values = listOf(
            record, Call.Save(record.sent!!), opened, SyncEvent.Edited(secret), SyncEvent.Answered(opened), Effect.Show(secret),
            page.state.value, phone.listed(), account.port("me").list(Shelf.KEPT), phone.database.rows(), phone.database.open(id),
            phone.database.ownership(id), OpenResult.Open(page), Unsaved(1, secret.json), Reply.Said(secret),
        )
        for (value in values) assertFalse("SECRET" in value.toString(), value.toString())
    }

    /** The storage's own words can quote a row, so its errors have none. */
    @Test
    fun noErrorSaysWhatWasBeingWritten_INVS11() = inWorld {
        val database = phone().database
        database.limit(pages = 1)
        val failure = assertThrows(StorageFailed::class.java) { repeat(500) { database.create(secret) } }
        assertFalse("SECRET" in failure.stackTraceToString())
    }

    @Test
    fun theModuleWritesNoLog_INVS11() {
        val sources = File("src/main").walkTopDown().filter { it.extension == "kt" }.toList()
        assertTrue(sources.isNotEmpty())
        for (file in sources) assertFalse(Regex("\\bprintln?\\(|Logger|printStackTrace").containsMatchIn(file.readText()), file.name)
    }
}
