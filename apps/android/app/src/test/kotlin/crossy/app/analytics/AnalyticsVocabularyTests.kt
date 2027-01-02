// The names Android sends are the ones ANALYTICS.md gives clients, and only a release sends any.

package crossy.app.analytics

import android.content.ContextWrapper
import java.io.File
import okhttp3.OkHttpClient
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertSame
import org.junit.jupiter.api.Test

class AnalyticsVocabularyTests {
    private val root = generateSequence(File("").absoluteFile) { it.parentFile }.first { File(it, "ANALYTICS.md").isFile }

    /** The rows of the vocabulary's table that clients emit. */
    private val clientsEvents = File(root, "ANALYTICS.md").readText()
        .substringAfter("## Event vocabulary").substringBefore("\n## ")
        .lines().map { row -> row.split("|").map(String::trim) }
        .filter { it.getOrNull(2) == "clients" }
        .map { it[1].trim('`') }

    @Test
    fun `the names are the document's, all of them and no other`() {
        assertEquals(clientsEvents.sorted(), AnalyticsEvent.entries.map { it.wire }.sorted())
    }

    @Test
    fun `this build is a debug one and sends nothing`() {
        assertSame(NoAnalytics, analyticsOfThisBuild(ContextWrapper(null), OkHttpClient()))
    }

    @Test
    fun `one file knows of PostHog's address`() {
        val naming = File("src/main/kotlin").walkTopDown().filter { it.extension == "kt" && "/i/v1/" in it.readText() }
        assertEquals(listOf("PostHogAnalytics.kt"), naming.map { it.name }.toList())
    }
}
