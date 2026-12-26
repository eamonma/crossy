// How a prompt is set on the poster while it is typed, measured with the poster's own letters. Twin of iOS
// SlopPosterTests. Robolectric's native graphics read the fonts.

package crossy.ui.slop

import androidx.test.core.app.ApplicationProvider
import crossy.slop.AskedWords
import crossy.ui.copy.Copy
import crossy.ui.copy.EnglishCopy
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [35])
class SlopPosterTests {
    /** What the prompt has over the keyboard, on the phones it is drawn for: small, usual and tall. */
    private val phones = listOf(328f to 250f, 379f to 330f, 379f to 420f)
    private val lighthouse =
        "a retired lighthouse keeper who opens a disco for herons, loses the keys, and has to win the building back at a pub quiz run by his former boss"

    private val type = SlopType.of(ApplicationProvider.getApplicationContext<android.app.Application>().assets)
    private fun set(text: String, size: Pair<Float, Float>, scale: Float = 1f, was: SlopPoster.Setting? = null) =
        SlopPoster.setting(text, SlopPoster.Room(size.first, size.second, scale), was, type::advance)
    private fun width(text: String, set: SlopPoster.Setting) = SlopPoster.letters(text).sumOf { type.advance(set.face, it).toDouble() } * set.em

    @Test
    fun aPromptIsWideAndLarge_andALongOneIsNarrow_beforeItIsSmall() {
        for (phone in phones) {
            val short = set("shrimp law", phone)
            assertEquals(SlopPoster.Face.WIDE, short.face)
            assertTrue("$phone $short", short.em > 55)
            val all = set(lighthouse.take(140), phone)
            assertEquals(SlopPoster.Face.NARROW, all.face)
            assertTrue("$phone $all", all.em >= 27f)
            assertFalse("$phone $all", all.scrolls)
        }
        val sixty = set(lighthouse.take(60), phones.last())
        assertEquals(SlopPoster.Face.WIDE, sixty.face)
        assertTrue(sixty.em >= 41.9f)
    }

    @Test
    fun lettersNeverGetLarger_asAPromptIsTyped() {
        for (phone in phones) {
            var was: SlopPoster.Setting? = null
            var changes = 0
            for (end in 1..lighthouse.length) {
                val now = set(lighthouse.take(end), phone, was = was)
                was?.let {
                    if (it != now) changes += 1
                    if (it.face == now.face) assertTrue(now.em <= it.em) else assertEquals(SlopPoster.Face.NARROW, now.face)
                }
                was = now
            }
            // Over the keyboard of a small phone there is little room, and the letters start larger than they end.
            assertTrue("$phone: the size changes too often, $changes", changes < if (phone == phones.first()) 18 else 12)
        }
    }

    @Test
    fun oneKeyBackAndForthAtAnEdge_doesNotChangeTheSize() {
        var was: SlopPoster.Setting? = null
        for (end in 1..lighthouse.length) {
            val now = set(lighthouse.take(end), phones.last(), was = was)
            if (was != null && was != now) {
                assertEquals("grew again after ${lighthouse.take(end - 1)}", now, set(lighthouse.take(end - 1), phones.last(), was = now))
            }
            was = now
        }
    }

    /** Every one could be sent as it stands. The words are the website's own, all eleven of them. */
    @Test
    fun anExampleIsAPromptThatCouldBeSent_andEveryOneComes() {
        EnglishCopy.install()
        val all = SlopExamples.all
        assertEquals(11, all.toSet().size)
        assertEquals(all.size - 1, Copy.slop.ask.examples.javaClass.declaredMethods.count { it.name.startsWith("get") })
        for (words in all) {
            assertEquals(AskedWords.Taken(words), AskedWords.read(words))
            assertFalse(words, AskedWords.isVague(words))
            assertTrue(words, SlopPoster.canCast(SlopWords.typeset(words)))
        }
        assertEquals(all.toSet(), (0u until 200u).map { SlopExamples.of(it * 7_368_787u) }.toSet())
    }

    /** It leaves the promise more than half of the poster, and its letters have air between them. */
    @Test
    fun anExampleIsWhole_inTheLowerPartOfThePoster() {
        EnglishCopy.install()
        for (phone in phones) for (scale in listOf(1f, 2f)) for (words in SlopExamples.all.map(SlopWords::typeset)) {
            val room = SlopPoster.Room(phone.first, phone.second, scale)
            val example = SlopPoster.example(words, room, type::advance)
            assertFalse("$phone $words", example.setting.scrolls)
            assertTrue("$phone $words $example", example.tall + 12 <= phone.second * 0.47f)
            assertTrue("$phone $words $example", example.setting.em >= if (phone.first < 340) 27f else 34f)
            val longest = words.split(' ').maxOf { word -> SlopPoster.letters(word).sumOf { type.advance(example.setting.face, it) + SlopPoster.AIR.toDouble() } }
            assertTrue("$phone $words", longest * example.setting.em <= example.wide && example.wide <= phone.first)
        }
    }

    @Test
    fun anEmptiedPosterStartsLargeAgain() {
        val small = set(lighthouse, phones.last())
        assertTrue(set("h", phones.last(), was = small).em > 100)
    }

    @Test
    fun aWordTooWideForThePoster_isMadeSmallerBeforeItIsBroken() {
        val word = "Rindfleischetikettierung"
        val now = set(word, phones[1])
        assertFalse(now.scrolls)
        assertTrue(width(word, now) < phones[1].first)
    }

    @Test
    fun largerText_isNeverSetSmall_andScrolls() {
        val now = set(lighthouse, 354f to 300f, scale = 3f)
        assertTrue(now.em > 55)
        assertTrue(now.scrolls)
    }

    @Test
    fun aShortFirstWord_staysBesideTheNext() {
        for (phone in phones) assertTrue(width("a pigeon's", set("a pigeon's five year plan", phone)) < phone.first)
        assertEquals(1, SlopPoster.tied("a pigeon"))
        assertNull(SlopPoster.tied("a "))
        assertNull(SlopPoster.tied("the pigeon"))
        assertNull(SlopPoster.tied("ham"))
    }

    @Test
    fun aPromptAtRest_hasRowsAboutAsLongAsEachOther() {
        val (wide, tall) = phones.last()
        val room = SlopPoster.Room(wide, tall)
        val text = "a pigeon's five year plan to retire by the sea with a harbour seal called Gary who owes money to the whole town and its mayor"
        assertTrue(SlopPoster.balanced(text, set(text, phones.last()), room, type::advance) < wide - 10)
        assertEquals(wide, SlopPoster.balanced("ham", set("ham", phones.last()), room, type::advance), 0f)
    }

    @Test
    fun latinIsMetal_andNothingElseIs() {
        assertEquals("A", SlopPoster.capital("a"))
        assertEquals("É", SlopPoster.capital("é"))
        assertEquals("ß", SlopPoster.capital("ß"))
        assertEquals("’", SlopPoster.capital("’"))
        for (other in listOf("猫", "ク", "م", "🦐", "ш", "👩‍🍳", "é̂")) assertNull(other, SlopPoster.capital(other))
    }

    /** The field lays out capitals and keeps what was typed, so each stands for one of the same length. */
    @Test
    fun whatIsShownIsAsLongAsWhatWasTyped() {
        for (text in listOf("a pigeon's plan", "straße à la mode", "猫 and 🦐", "éclair", "")) {
            assertEquals(text.length, SlopPoster.shown(text).length)
        }
        assertEquals("A PIGEON'S PLAN", SlopPoster.shown("a pigeon's plan"))
    }

    @Test
    fun whatIsPast140_isNotPartOfThePrompt() {
        assertEquals(140, SlopPoster.end("$lighthouse and his seven brothers"))
        assertEquals(3, SlopPoster.end("ham"))
    }

    @Test
    fun oneThingAtTheFoot_andMostlyNothing() {
        fun foot(text: String, problem: String? = null, left: String? = null, hasPaused: Boolean = true) =
            SlopPoster.foot(text, problem, left, hasPaused)
        assertEquals(SlopPoster.Foot.About, foot(""))
        assertEquals(SlopPoster.Foot.Left("1 left."), foot("", left = "1 left."))
        assertEquals(SlopPoster.Foot.Problem("No"), foot("", "No", "1 left."))
        assertEquals(SlopPoster.Foot.Nothing, foot("ham", left = "1 left.", hasPaused = false))
        assertEquals(SlopPoster.Foot.More("ham"), foot("ham"))
        assertEquals(SlopPoster.Foot.Nothing, foot("a pigeon's five year plan"))
        assertEquals(SlopPoster.Foot.Nothing, foot("猫"))
        assertEquals(SlopPoster.Foot.Problem("No"), foot("ham", "No"))
        assertEquals(SlopPoster.Foot.Count(126), foot(lighthouse.take(126)))
    }
}
