package crossy.studio.ui

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir
import java.io.File
import kotlin.time.Duration.Companion.days
import kotlin.time.Duration.Companion.hours

class RecentlyDeletedTests {
    @Test
    fun aDayIsCountedUntilItIsOver() {
        fun left(since: kotlin.time.Duration) = daysLeft(deletedAt = 5_000, now = 5_000 + since.inWholeMilliseconds)
        assertEquals(listOf(30, 30, 29, 1, 1, 1), listOf(0.hours, 23.hours, 25.hours, 29.days, 29.days + 23.hours, 31.days).map(::left))
        // A phone whose clock was put back.
        assertEquals(30, left((-3).days))
    }

    @Test
    fun whatIsDeletedIsListedWithWhenItWas_andComesBack(@TempDir folder: File) = onHome(folder) {
        val home = start()
        val (first, second) = home.create(TestHome.MINI) to home.create(TestHome.MINI)
        home.remove(first)
        val gone = home.until("it is deleted") { it.deleted.isNotEmpty() }
        assertEquals(listOf(first), gone.deleted.map { it.id })
        assertEquals(30, daysLeft(gone.deleted.single().deletedAt!!, System.currentTimeMillis()))
        home.restore(first)
        assertEquals(setOf(first, second), home.until("it is back") { it.deleted.isEmpty() && it.kept.size == 2 }.kept.map { it.id }.toSet())
    }
}
