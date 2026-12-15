// A pick's words (design/post-game/ENDGAME.md section 6). The device looks each key up, formats each
// value by its type and joins the sentences in order. It never reads `kind` or `slot` to choose
// words, applies no threshold, and says none of a pick when it cannot say all of it (the pick keeps
// its row, LogRowsTests). Twin of apps/web src/endgame/sentences.test.ts; the English wording itself
// is :ui's EndgameSentenceCopyTests.

package crossy.store.endgame

import crossy.protocol.ClueRef
import crossy.protocol.Direction
import crossy.protocol.WirePick
import crossy.protocol.WireSentence
import crossy.protocol.WireValue
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test
import java.io.File

class PickSentencesTests {
    private fun vector(): Map<String, Map<String, ValueType>> {
        var at: File? = File(System.getProperty("user.dir")).absoluteFile
        while (at != null && !File(at, "vectors/endgame").isDirectory) at = at.parentFile
        val root = Json.parseToJsonElement(File(at!!, "vectors/endgame/sentence-keys.json").readText()).jsonObject
        return root.getValue("keys").jsonArray.associate { entry ->
            val o = entry.jsonObject
            o.getValue("key").jsonPrimitive.content to o.getValue("args").jsonObject.mapValues { (_, v) ->
                ValueType.valueOf(v.jsonPrimitive.content.uppercase())
            }
        }
    }

    @Test
    fun theTableKnowsEveryKeyOfTheVectorWithItsArgumentNamesAndTypes() {
        assertEquals(vector(), PickSentences.KEYS)
        assertEquals(39, PickSentences.KEYS.size)
    }

    private fun pick(vararg sentences: WireSentence, kind: String = "run", slot: String = "run") =
        WirePick(slot, kind, 10.0, 8.0, listOf(4), sentences.toList())

    private val ada = WireValue.User("ada")
    private val bo = WireValue.User("bo")
    private val names = mapOf("ada" to "Ada", "bo" to "Bo")
    private fun render(p: WirePick) = renderPick(p, names::get, PlainCatalog)

    private val placed = WireSentence("run.placed", mapOf("user" to ada, "count" to WireValue.Count(9), "span" to WireValue.Duration(24.6)))
    private val finished = WireSentence("run.finished", mapOf("count" to WireValue.Count(2)))

    @Test
    fun everyKeyOfTheTableRendersWithItsDeclaredValues() {
        val sample = mapOf(
            ValueType.USER to ada,
            ValueType.CLUE to WireValue.Clue(ClueRef(17, Direction.ACROSS)),
            ValueType.DURATION to WireValue.Duration(94.4),
            ValueType.TIME to WireValue.Time(812.4),
            ValueType.COUNT to WireValue.Count(3),
            ValueType.NUMBER to WireValue.Number(2),
        )
        for ((key, args) in PickSentences.KEYS) {
            val p = pick(WireSentence(key, args.mapValues { sample.getValue(it.value) }))
            assertNotNull(render(p), key)
        }
    }

    @Test
    fun aPersonIsTheirDisplayNameAsAPartOfItsOwn() {
        val r = render(pick(placed))!!
        assertEquals(SentencePart.Person("ada", "Ada"), r.parts.filterIsInstance<SentencePart.Person>().single())
        assertEquals("run.placed(count=9, span=0:24, user=Ada).", r.text)
    }

    @Test
    fun aPersonItCannotResolveIsNamedWithTheUnknownSolverLine() {
        val r = renderPick(pick(placed), { null }, PlainCatalog)!!
        assertEquals(SentencePart.Person("ada", "Someone"), r.parts.filterIsInstance<SentencePart.Person>().single())
    }

    @Test
    fun aDisplayNameHoldingMessageSyntaxIsPlacedWholeAndSplitsNothing() {
        val r = renderPick(pick(placed), { "{count} %s \uE000" }, PlainCatalog)!!
        assertEquals("{count} %s \uE000", r.parts.filterIsInstance<SentencePart.Person>().single().name)
    }

    @Test
    fun valuesAreFormattedByTheirType() {
        assertEquals("0:42", clockDigits(42.9))
        assertEquals("1:00:05", clockDigits(3605.2))
        assertEquals("0:01", spanDigits(0.2))
        assertEquals("0:00", clockDigits(0.2))
        val clue = render(pick(WireSentence("silence.next", mapOf("user" to bo, "clue" to WireValue.Clue(ClueRef(30, Direction.DOWN))))))!!
        assertEquals(listOf(ClueRef(30, Direction.DOWN)), clue.clues)
        assertEquals("silence.next(clue=30 Down, user=Bo).", clue.text)
        val number = render(pick(WireSentence("check.tally", mapOf("approvals" to WireValue.Number(3), "electorate" to WireValue.Number(4)))))!!
        assertEquals("check.tally(approvals=3, electorate=4).", number.text)
    }

    @Test
    fun sentencesJoinInOrderNamesKeptAsParts() {
        val r = render(pick(placed, finished))!!
        assertEquals("run.placed(count=9, span=0:24, user=Ada). run.finished(count=2).", r.text)
        assertEquals(1, r.parts.count { it is SentencePart.Person })
    }

    @Test
    fun twoPeopleInOneSentenceAreTwoPartsInTheMessagesOrder() {
        val r = render(pick(WireSentence("traded", mapOf("first" to ada, "second" to bo, "count" to WireValue.Count(4), "clue" to WireValue.Clue(ClueRef(9, Direction.DOWN))))))!!
        assertEquals(listOf("Ada", "Bo"), r.parts.filterIsInstance<SentencePart.Person>().map { it.name })
    }

    @Test
    fun aPickIsDroppedWholeOnAKeyItDoesNotKnow() {
        assertNull(render(pick(placed, WireSentence("run.comet", emptyMap()))))
        assertNull(render(pick(WireSentence("run", emptyMap()))))
        assertNull(render(pick(WireSentence("opening", emptyMap()))))
    }

    @Test
    fun aPickIsDroppedWholeOnAnUnreadableValueOrAMissingArgument() {
        assertNull(render(pick(placed.copy(args = placed.args + ("span" to WireValue.Unreadable)))))
        assertNull(render(pick(placed.copy(args = placed.args - "span"))))
    }

    @Test
    fun aPickIsDroppedWholeOnAValueOfAnotherTypeThanItsArgumentDeclares() {
        assertNull(render(pick(placed.copy(args = placed.args + ("count" to WireValue.Duration(9.0))))))
        assertNull(render(pick(placed.copy(args = placed.args + ("span" to WireValue.Count(24))))))
        // The contract declares each argument's type: a number where it declares a count, or a
        // time where it declares a duration, is malformed too.
        assertNull(render(pick(placed.copy(args = placed.args + ("count" to WireValue.Number(9))))))
        assertNull(render(pick(placed.copy(args = placed.args + ("span" to WireValue.Time(24.0))))))
        assertNull(render(pick(placed.copy(args = placed.args + ("user" to WireValue.Clue(ClueRef(1, Direction.DOWN)))))))
    }

    @Test
    fun butNotOnAKindOrASlotItHasNeverHeardOf() {
        assertNotNull(render(pick(placed, kind = "comet", slot = "orbit")))
    }

    @Test
    fun andNotOnAnArgumentTheMessageDoesNotUse() {
        assertNotNull(render(pick(placed.copy(args = placed.args + ("extra" to WireValue.Unreadable)))))
    }

    @Test
    fun aPickWithNoSentenceHasNothingToSayAndIsDropped() {
        assertNull(render(pick()))
    }

    @Test
    fun theCountOfWordsInACaptionIsItsRunsOfNonSpaceCharacters() {
        assertEquals(0, wordsIn("  "))
        assertEquals(4, wordsIn(" Ada placed 9 squares. "))
    }
}
