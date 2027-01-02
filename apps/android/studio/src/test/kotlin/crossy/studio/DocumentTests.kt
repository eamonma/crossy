package crossy.studio

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.params.ParameterizedTest
import org.junit.jupiter.params.provider.ValueSource

class DocumentTests {
    /** Something in every part, and a field no version knows in every object the checks let one be in. */
    private val strange = """
        {"schemaVersion":2,"type":"crossword","future":{"a":[1,{"b":9007199254740993}]},
        "rules":{"preset":"custom","symmetry":"none","minEntryLength":2,"uncheckedAllowed":true,"connected":false,
          "maxWordCount":null,"enumerations":false,"x":1.50},
        "grid":{"rows":1,"cols":3,"wrap":{"x":1},"squares":[
          {"kind":"open","fill":"SEC","run":3,"suggested":true,"x":"1"},{"kind":"open","fill":"RET","x":[null,false]},
          {"kind":"block"}]},
        "answers":{"SECRET":{"era":9,"note":"n","lastEntry":{"dir":"across","row":0,"col":0,"x":1},
          "clues":[{"id":"c1","source":"dictionary","accepted":true,"tone":2,"from":{"name":"Wiktionary","x":1},
            "parts":[{"t":"SECRET ","s":["b"]},{"ref":{"dir":"across","row":0,"col":0,"x":1},"x":0.1}]}]}},
        "meta":{"title":"SECRET","byline":"","mood":"blue"},
        "autofill":{"wordLists":[{"id":"cwl","version":"1","x":1}],"minScore":50.0,"excluded":["ERNE"],"speed":1e2,
          "runs":{"3":{"at":"2026-12-21T00:00:00Z","engine":"crossy-fill 1","seed":7,"wordLists":[],"minScore":50,
            "ownWords":0,"x":1}}},
        "notes":"SECRET"}
    """.trimIndent()

    @Test
    fun whatThisAppDoesNotKnowGoesBackAsItWasWritten_INVS15() {
        assertEquals(readJson(strange).toString(), opened(readJson(strange)).json.toString())
    }

    @Test
    fun anotherDevicesChangesLeaveItAlone_INVS15() {
        val base = opened(readJson(strange))
        val mine = opened(StudioRules.after(base.json, readJson("""[{"type":"setMeta","meta":{"byline":"Mara"}}]""")!!))
        val theirs = opened(StudioRules.after(base.json, readJson("""[{"type":"setRule","rules":{"connected":true}}]""")!!))
        val expected = strange.replace("\"byline\":\"\"", "\"byline\":\"Mara\"").replace("\"connected\":false", "\"connected\":true")
        assertSame(readJson(expected), merge(base, mine, theirs)!!.json)
    }

    /** A newer app, or the website, can dress a puzzle with what this one has never heard of. */
    @Test
    fun aLookThisAppCannotDrawIsKeptWhole_savedOpenedAndJoinedFromEitherSide_INVS15() {
        val pattern = """{"ground":1,"parts":[{"id":"ivy","name":"Ivy","every":[{"shape":"leaf","color":2,"n":[3,11.50,9],"then":{"color":3}}]}]}"""
        val look = """{"things":[{"id":"p","drawn":"pattern","pattern":$pattern,"x":{"y":[1e2,null]}}],"boards":[{"id":"b","ms":1200}],"x":1}"""
        val plain = opened(readJson(strange))
        val dressed = opened(readJson(strange.dropLastWhile { it != '}' }.removeSuffix("}") + ""","look":$look}"""))
        assertEquals(readJson(look).toString(), (openDocument(readJson(dressed.json.toString())) as Opened.Document).document.json["look"].toString())
        val titled = opened(StudioRules.after(plain.json, readJson("""[{"type":"setMeta","meta":{"byline":"Mara"}}]""")!!))
        for (joined in listOf(merge(plain, titled, dressed), merge(plain, dressed, titled))) {
            assertEquals(readJson(look).toString(), joined!!.json["look"].toString())
            assertEquals("Mara", joined.byline)
        }
    }

    @ParameterizedTest
    @ValueSource(
        strings = [
            "null", "7", "\"x\"", "[]", "{}", """{"grid":{"squares":[null]}}""",
            """{"grid":{"rows":1,"cols":1,"squares":[7]},"answers":[],"meta":[],"rules":7}""",
            """{"grid":{"rows":1e99,"cols":-1,"squares":[]},"answers":{"AB":7,"CD":{"clues":[7,{}]}}}""",
            """{"autofill":{"runs":{"x":1},"excluded":[1],"wordLists":[1]},"schemaVersion":"1"}""",
        ],
    )
    fun anythingElseIsDamaged_andNothingThrows_INVS4(text: String) =
        assertTrue(openDocument(readJson(text)) is Opened.Damaged)

    @Test
    fun aNewerDocumentIsNotCalledDamaged_INVS9() =
        assertEquals(Opened.MadeByNewer, openDocument(readJson("""{"schemaVersion":3}""")))

    @Test
    fun nothingOfAPuzzleIsPrinted_INVS11() {
        val document = opened(readJson(strange))
        val record = document.answers.getValue("SECRET")
        val printed = listOf(
            document, Opened.Document(document), document.squares, document.answers.values, record.clues,
            PuzzleEntries(document).all, changes(document, opened(draw("""{"grid":["..."]}"""))),
            Opened.Damaged(listOf(Violation("D6", "ans/SECRET"))),
        ).joinToString()
        assertFalse(Regex("SEC|RET").containsMatchIn(printed), printed)
    }
}
