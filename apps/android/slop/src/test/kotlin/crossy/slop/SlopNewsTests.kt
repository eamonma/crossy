package crossy.slop

import java.io.File
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class SlopNewsTests {
    private val steps = SlopSuit.entries - SlopSuit.QUIET
    private val seeds = (0u until 60u).map { it * 7_368_787u }

    /** The website's file is the one the lines are written in, so a line that changes there has to change here. */
    @Test
    fun `every line is the website's, in its order`() {
        val web = WebLines(File(System.getProperty("user.dir"), "../../../apps/web/src/slop/looks/kit/news/lines.ts").readText())
        assertEquals(web.news, SlopNewsLines.news.mapKeys { it.key.name.lowercase() })
        assertEquals(web.stories, SlopNewsLines.stories.mapValues { (_, chapters) -> chapters.mapKeys { it.key.name.lowercase() } })
        assertEquals(web.stories.keys.toList(), SlopNewsLines.stories.keys.toList())
        assertEquals(6, web.stories.size)
        assertTrue(web.news.values.all { it.size > 10 }, "the website's lines were not read")
    }

    /** Friends in one room read the same paper on the web and on a phone. The answers are what
     *  apps/web/src/slop/looks/kit/news/dealing.ts gives for these asks. */
    @Test
    fun `an ask is dealt the headlines it has on the web`() {
        fun dealt(id: String, step: SlopSuit) = SlopNews.of(step, SlopDeal.seed(id))
        assertEquals(
            listOf(
                "Octopus asks intern to hold ninth typewriter", "Pencil shortage blamed on one cherub", "Brackets hold meeting (closed)",
                "Interview with a wall enters second hour", "Pun escorted from building", "Man waiting for pig defends pig",
                "Six authors, one question mark, no agreement",
            ),
            dealt("a1", SlopSuit.WRITING).take(7),
        )
        assertEquals(
            listOf("Comma inserted under medical supervision", "Full stop arrives early. Everyone goes home"),
            dealt("a1", SlopSuit.WRITING).takeLast(2),
        )
        val sun = "6f1d2c3b-4a59-4e8d-9c7b-1a2b3c4d5e6f"
        assertEquals(
            listOf(
                "Sun finds noun. Noun slightly melted", "Old word woken gently, given soup", "Pig asked for verb, sits", "Sport: the octopus is winning",
                "Vowel prices reach record high", "We now return to the previous silence", "Committee recalled to discuss a plural",
            ),
            dealt(sun, SlopSuit.FINDING).take(7),
        )
        assertEquals(listOf("Sun home in time for sunset", "Orchestra reaches the loud bit"), dealt(sun, SlopSuit.READY).take(2))
        val reporter = "0b9e7c52-1d34-4f86-a1b2-c3d4e5f60718"
        assertEquals(
            listOf(
                "Our reporter has left for the scene", "Queue photographed from good side", "Orchestra hired to play while people wait",
                "Still no news, says news",
            ),
            dealt(reporter, SlopSuit.AHEAD).take(4),
        )
        assertEquals(
            listOf("Our reporter arrives as lights go out", "Sandwiches served. Nobody asks about the ham", "Judge keeps the wig"),
            dealt(reporter, SlopSuit.OVER).take(3),
        )
        assertEquals(listOf(25, 27, 25, 25, 18, 18), listOf(SlopSuit.AHEAD, SlopSuit.FINDING, SlopSuit.WRITING, SlopSuit.CHECKING, SlopSuit.READY, SlopSuit.OVER).map { dealt("a1", it).size })
    }

    @Test
    fun `every step opens with the next chapter of one story`() {
        for (seed in seeds) {
            val told = SlopNewsLines.stories.values.filter { story -> steps.all { SlopNews.headline(it, seed) == story[it] } }
            assertEquals(1, told.size)
            for (step in steps) assertEquals(SlopNews.headline(step, seed), SlopNews.of(step, seed).first())
        }
        assertEquals(6, seeds.map { SlopNews.headline(SlopSuit.READY, it) }.toSet().size)
    }

    @Test
    fun `quiet news is for a step that goes on, and never twice in one wait`() {
        val quiet = SlopNewsLines.news.getValue(SlopSuit.QUIET)
        for (seed in seeds) {
            val said = steps.associateWith { step -> SlopNews.of(step, seed) }
            assertEquals(quiet.sorted(), said.values.flatten().filter { it in quiet }.sorted())
            for ((step, lines) in said) {
                assertEquals(lines.size, lines.toSet().size)
                assertFalse(lines.take(3).any { it in quiet })
                assertTrue(lines.containsAll(SlopNewsLines.news.getValue(step)))
            }
            assertTrue(listOf(SlopSuit.READY, SlopSuit.OVER).all { step -> said.getValue(step).none { it in quiet } })
        }
    }
}

/** The lines as the website's file has them: a name and a list, or a name and its chapters. */
private class WebLines(source: String) {
    val news = LinkedHashMap<String, MutableList<String>>()
    val stories = LinkedHashMap<String, MutableMap<String, String>>()

    init {
        val code = source.lines().filterNot { it.trimStart().startsWith("//") }.joinToString("\n")
        val (first, second) = code.substringAfter("export const NEWS").split("export const STORIES")
        var name = ""
        for (found in TOKEN.findAll(first)) {
            if (found.groupValues[1].isNotEmpty()) name = found.groupValues[1] else news.getOrPut(name) { mutableListOf() } += said(found)
        }
        var story = ""
        for (found in TOKEN.findAll(second.substringBefore("} as const"))) {
            val key = found.groupValues[1]
            when {
                key.isEmpty() -> stories.getValue(story)[name] = said(found)
                second.substring(found.range.last + 1).trimStart().startsWith("{") -> story = key.also { stories[it] = linkedMapOf() }
                else -> name = key
            }
        }
    }

    private fun said(found: MatchResult) = found.value.drop(1).dropLast(1).replace(Regex("""\\(.)"""), "$1")

    private companion object {
        val TOKEN = Regex("""(\w+):|"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'""")
    }
}
