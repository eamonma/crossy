// The website's lab puzzles that end with a show (debug builds only), to look at and to test with: Slop wrote each and
// staged how it ends. The file is the website's own (apps/web/src/demo/shows.json), which the build puts among the assets.
// Nothing that people solve on reads this.

package crossy.ui.show

import android.content.res.AssetManager
import crossy.stage.StageReading
import crossy.ui.GridGeometry
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

internal class ShowSample(val name: String, val title: String, val staged: StagedShow) {
    companion object {
        fun all(assets: AssetManager): List<ShowSample> =
            assets.open("show/shows.json").use { Json.parseToJsonElement(it.reader().readText()) }.jsonObject
                .map { (name, sample) -> read(name, sample.jsonObject) }.sortedBy { it.name }

        private fun read(name: String, sample: JsonObject): ShowSample {
            val rows = sample.getValue("rows").jsonArray.map { it.jsonPrimitive.content }
            val all = rows.joinToString("")
            val blocks = all.indices.filter { all[it] == '#' }.toSet()
            val geometry = GridGeometry(rows.size, rows[0].length, blocks, circles = emptySet(), shadedCircles = emptySet(), numbers = numbers(rows))
            val show = checkNotNull(StageReading.show(sample["show"])) { "$name has no show" }
            return ShowSample(name, sample.getValue("title").jsonPrimitive.content, StagedShow(show, geometry, (all.indices - blocks).associateWith { "${all[it]}" }))
        }

        /** A square that begins a word across or down has the next number. */
        private fun numbers(rows: List<String>): Map<Int, Int> {
            fun isOpen(r: Int, c: Int) = (rows.getOrNull(r)?.getOrNull(c) ?: '#') != '#'
            val begins = rows.indices.flatMap { r -> rows[r].indices.map { r to it } }.filter { (r, c) ->
                isOpen(r, c) && (!isOpen(r, c - 1) && isOpen(r, c + 1) || !isOpen(r - 1, c) && isOpen(r + 1, c))
            }
            return begins.withIndex().associate { (i, at) -> at.first * rows[0].length + at.second to i + 1 }
        }
    }
}
