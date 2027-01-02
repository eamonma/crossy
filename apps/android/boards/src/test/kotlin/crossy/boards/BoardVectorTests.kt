package crossy.boards

import kotlin.math.roundToInt
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.TestFactory

// Every case of vectors/boards that its README has an app run that plays an ending.
class BoardVectorTests {
    private fun grid(sent: JsonElement) = SquareGrid(cols = sent["cols"].number.toInt(), rows = sent["rows"].number.toInt())

    @Test
    fun theFamilyIsWhatThisReaderKnows_andTwoFilesOfItAreTheServers_PROTOCOL12() {
        val player = setOf("holds.json", "squares.json", "moments.json", "drawings.json", "reading.json", "limits.json")
        // Not run here: how long a change takes when its maker has not said, and how a strip is cut in two before it is
        // sent. The server does both once, and an app that only plays strips has nothing to run them on.
        val server = setOf("steps.json", "cut.json")
        assertEquals(player + server + "README.md", BoardVectors.folder.list()!!.toSet())
    }

    @TestFactory
    fun whatEachBoardHas_PROTOCOL12() = BoardVectors.tests("holds", 14) { case ->
        val strip = BoardReading.strip(case.given["strip"])!!
        assertLike(case.then["boards"], JsonArray(strip.boards.indices.map { strip.board(it).asCase() }))
    }

    @TestFactory
    fun whenEachSquareIsReached_PROTOCOL12() = BoardVectors.tests("squares", 38) { case ->
        val grid = grid(case.given["grid"])
        val way = Way.entries.single { it.wire == case.given["way"].text }
        for (said in case.then.jsonArray) {
            val (column, row, s) = said.numbers
            assertEquals(s, grid.square(column.toInt(), row.toInt(), way, case.given["p"].number), 0.001 + 1e-9, "$said")
        }
    }

    @TestFactory
    fun whereEverythingIsAtAMillisecond_PROTOCOL12() = BoardVectors.tests("moments", 17) { case ->
        val at = case.then["at"].jsonArray
        if ("lessMotion" in case.given.jsonObject) {
            for ((ms, solid) in at.map { it.numbers }) assertEquals(solid, lessMotion(ms), 0.001 + 1e-9, "$ms ms")
            return@tests
        }
        val strip = BoardReading.strip(case.given["strip"])!!
        assertEquals(case.then["length"].number, strip.length)
        for (said in at) {
            val ms = said["ms"].number
            assertLike(said["moment"], strip.moment(ms, grid(case.given["grid"])).asCase(), what = "at $ms ms")
        }
    }

    @TestFactory
    fun whatADrawingPaints_PROTOCOL12() = BoardVectors.tests("drawings", 32) { case ->
        val drawing = BoardReading.drawing(case.given["drawing"])!!
        val colors = case.given["colors"].jsonArray.map { it.text.drop(1).toInt(16) }
        assertLike(case.then, JsonArray(drawing.shapes(case.given["state"].number, colors).map { it.asCase() }), near = 0.01)
    }

    @TestFactory
    fun whatIsLeftOfSomethingMalformed_PROTOCOL12() = BoardVectors.tests("reading", 36) { case ->
        val read = when (case.all.getValue("as").text) {
            "strip" -> BoardReading.strip(case.given)?.toJson()
            "drawing" -> BoardReading.drawing(case.given)?.toJson()
            "layers" -> JsonArray(BoardReading.layers(case.given).map { it.toJson() })
            else -> error("nothing is read as that")
        }
        assertLike(case.then, read)
    }

    @TestFactory
    fun whatIsTooMuch_PROTOCOL12() = BoardVectors.tests("limits", 15) { case ->
        fun much(key: String) = case.given[key].number
        val strip = made(
            boards = much("boards").toInt(), ms = much("ms"), hold = much("hold"), things = much("things").toInt(),
            shapes = much("shapes").toInt(), bytes = much("bytes").toInt(),
        )
        assertEquals(case.then.jsonArray.map { it.text }, strip.over.map { it.wire })
        assertEquals(case.then.jsonArray.isNotEmpty(), BoardReading.strip(strip.toJson()) == null)
    }

    /** A strip with so much of each. */
    private fun made(boards: Int, ms: Double, hold: Double, things: Int, shapes: Int, bytes: Int): Strip {
        fun strip(path: String): Strip {
            val mark = Mark(Ink.Path(0), at = List(shapes) { Place(listOf(0.0, 0.0)) })
            val all = List(things) { i ->
                Thing("t$i", Thing.Body.Drawn(Drawing(Box(0.0, 0.0, 100.0, 100.0), listOf(BoardPath.of(if (i == 0) path else PLAIN)!!), listOf(mark))))
            }
            val there = ThingChange(shown = 1.0, frame = ArtFrame(0.0, 0.0, 1.0, 1.0))
            val first = StripBoard(things = all.associate { it.id to there })
            return Strip(all, List(boards) { if (it == 0) first else StripBoard(ms, hold) })
        }
        val plain = strip(PLAIN)
        val more = bytes - bytes(plain.toJson())
        return if (more <= 0) plain else strip("M0 0" + " L9 9".repeat((more / 5.0).roundToInt()))
    }

    private companion object {
        const val PLAIN = "M0 0 L9 9"
    }
}
