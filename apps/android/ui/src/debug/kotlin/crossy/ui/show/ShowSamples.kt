// The website's lab puzzles that end with a show (debug builds only), to look at and to test with: Slop wrote each and
// staged how it ends. The file is the website's own (apps/web/src/demo/shows.json), which the build puts among the assets.
// Nothing that people solve on reads this.

package crossy.ui.show

import android.content.res.AssetManager
import crossy.protocol.ClientPuzzle
import crossy.protocol.Clue
import crossy.protocol.Clues
import crossy.protocol.ProtocolJson
import crossy.stage.StageReading
import crossy.stage.StageShow
import crossy.ui.GridGeometry
import crossy.ui.ending.SolvedBoard
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

/** One of them as the lab of dressed puzzles has a puzzle: itself, its letters and what it ends with. Null for a name that
 *  none has. */
fun puzzleWithShow(assets: AssetManager, name: String): JsonObject? = ShowSample.all(assets).find { it.name == name }?.let { sample ->
    val letters = List(sample.puzzle.rows * sample.puzzle.cols) { sample.letters[it] ?: "#" }.joinToString("")
    JsonObject(
        mapOf(
            "puzzle" to ProtocolJson.encodeToJsonElement(ClientPuzzle.serializer(), sample.puzzle), "letters" to JsonPrimitive(letters),
            "ending" to sample.ending,
        ),
    )
}

/** [ending] is as a server answers it. */
internal class ShowSample(val name: String, val title: String, val puzzle: ClientPuzzle, val letters: Map<Int, String>, val ending: JsonObject) {
    val show: StageShow = checkNotNull(StageReading.show(ending["show"])) { "$name has no show" }
    val board = SolvedBoard(GridGeometry.from(puzzle), letters, closest = 1)

    companion object {
        fun all(assets: AssetManager): List<ShowSample> =
            assets.open("show/shows.json").use { Json.parseToJsonElement(it.reader().readText()) }.jsonObject
                .map { (name, sample) -> read(name, sample.jsonObject) }.sortedBy { it.name }

        private fun read(name: String, sample: JsonObject): ShowSample {
            val rows = sample.getValue("rows").jsonArray.map { it.jsonPrimitive.content }
            val all = rows.joinToString("")
            val cols = rows[0].length
            fun clues(way: String, starts: List<Int>, along: (Int) -> List<Int>): List<Clue> {
                val said = sample.getValue(way).jsonObject
                return said.keys.map { it.toInt() }.sorted().map { number -> Clue(number, said.getValue("$number").jsonPrimitive.content, along(starts[number - 1])) }
            }
            fun word(from: Int, step: Int): List<Int> =
                generateSequence(from) { it + step }.takeWhile { it < all.length && all[it] != '#' && (step > 1 || it / cols == from / cols) }.toList()
            val starts = starts(rows)
            val puzzle = ClientPuzzle(
                rows = rows.size, cols = cols, blocks = all.indices.filter { all[it] == '#' }, circles = emptyList(),
                clues = Clues(across = clues("across", starts) { word(it, step = 1) }, down = clues("down", starts) { word(it, step = cols) }),
            )
            return ShowSample(
                name, sample.getValue("title").jsonPrimitive.content, puzzle, letters = all.indices.filter { all[it] != '#' }.associateWith { "${all[it]}" },
                ending = JsonObject(mapOf("art" to JsonArray(emptyList()), "show" to sample.getValue("show"))),
            )
        }

        /** The squares that begin a word across or down, which are numbered in this order. */
        private fun starts(rows: List<String>): List<Int> {
            fun isOpen(r: Int, c: Int) = (rows.getOrNull(r)?.getOrNull(c) ?: '#') != '#'
            return rows.indices.flatMap { r -> rows[r].indices.map { r to it } }.filter { (r, c) ->
                isOpen(r, c) && (!isOpen(r, c - 1) && isOpen(r, c + 1) || !isOpen(r - 1, c) && isOpen(r + 1, c))
            }.map { (r, c) -> r * rows[0].length + c }
        }
    }
}
