// Every painted layer of the board has a tier (design/solve/SALIENCE.md Y1). SalienceVectorTests holds
// the table equal to vectors/salience/layers.json; these find every mark the board paints in the table,
// so a new one fails until someone gives it a tier. They read the source, because a canvas keeps no
// record of what drew on it.

package crossy.ui

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.io.File

class BoardLayerTests {
    /** The layers the grid does not paint itself, by the composable over it that does. */
    private val overlays = mapOf(
        "ReactionStickerLayer" to BoardLayer.STICKER,
        "RebusLensLayer" to BoardLayer.REBUS_LENS,
        "BoardWakeLayer" to BoardLayer.CROSSTOPHER,
    )

    /** A layer of the shared table no board on Android paints: the magnifier over a finished board, which
     *  the web keeps. As on iOS. */
    private val elsewhere = setOf(BoardLayer.WORD_LOUPE)

    /** What else the room lays over the board's frame and is no mark of the board: the reconnecting wash
     *  over everything, the menu of a held square, which is a window of its own, and what a handwritten
     *  square was read as, for whoever pressed it. */
    private val notTheBoards = setOf("Box", "AskMenuOnBoard", "HandReadingLayer")

    @Test
    fun everyPaintCallOfTheGridNamesItsLayer_Y1() {
        val body = bodyOf(source("CrossyGrid.kt"), "fun CrossyGrid(")
        val unnamed = mutableListOf<String>()
        // The nearest open `paint(...) {` at each point, walking the braces.
        val open = ArrayDeque<Boolean>()
        for (token in Regex("""[{}]|\bdraw[A-Z]\w*\(""").findAll(body)) {
            when (token.value) {
                "{" -> open.addLast(Regex("""\bpaint\((?:[^{}]|\{[^{}]*\})*\)\s*$""").containsMatchIn(body.substring(maxOf(0, token.range.first - 120), token.range.first)))
                "}" -> open.removeLast()
                else -> if (open.none { it }) unnamed += body.substring(token.range.first).lineSequence().first()
            }
        }
        assertEquals(emptyList<String>(), unnamed, "a mark with no layer: wrap it in paint(BoardLayer.X) and give the layer a tier")
    }

    @Test
    fun everyLayerInTheTableIsPaintedSomewhere_andEveryOverlayIsInIt_Y1() {
        val grid = Regex("""BoardLayer\.([A-Z_]+)""")
            .findAll(Regex("""\bpaint\((.*?)\)\s*\{""").findAll(source("CrossyGrid.kt")).joinToString { it.groupValues[1] })
            .map { BoardLayer.valueOf(it.groupValues[1]) }.toSet()
        // The outlined style's strokes carry their layer with them (`paint(rim.layer)`).
        val rims = Regex("""add\(\s*BoardLayer\.([A-Z_]+)""").findAll(source("BoardMarkStyle.kt"))
            .map { BoardLayer.valueOf(it.groupValues[1]) }.toSet()
        assertEquals(setOf(BoardLayer.OWN_OUTLINE, BoardLayer.FRIEND_RING, BoardLayer.FRIEND_WORD_OUTLINE), rims)
        assertEquals(BoardLayer.entries.toSet() - elsewhere, grid + rims + overlays.values)

        val room = source("RoomScreen.kt")
        val from = room.indexOf(".layoutFrame(boardFrame)")
        val board = blockAfter(room, room.indexOf(") {", from))
        val children = Regex("""(?m)^\s*([A-Z]\w+)\(""").findAll(board).map { it.groupValues[1] }.toSet()
        assertTrue("CrossyGrid" in children, "the room's board is where this test looks")
        assertEquals(overlays.keys + notTheBoards + "CrossyGrid", children, "a new layer over the board needs a tier")
    }

    private fun source(name: String): String =
        File(System.getProperty("user.dir"), "src/main/kotlin/crossy/ui/$name").readText()
            .replace(Regex("""//[^\n]*"""), "")
            .replace(Regex("""/\*.*?\*/""", RegexOption.DOT_MATCHES_ALL), "")

    /** The braces' content of the function that starts at [signature], its parameters' defaults skipped. */
    private fun bodyOf(source: String, signature: String): String {
        val start = source.indexOf(signature).also { check(it >= 0) }
        return blockAfter(source, source.indexOf("\n) {", start))
    }

    private fun blockAfter(source: String, at: Int): String {
        check(at >= 0)
        val open = source.indexOf('{', at)
        var depth = 0
        for (i in open until source.length) {
            when (source[i]) {
                '{' -> depth++
                '}' -> if (--depth == 0) return source.substring(open + 1, i)
            }
        }
        error("no end to the block")
    }
}
