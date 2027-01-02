package crossy.ui.show

import crossy.stage.StageReading
import crossy.ui.GridGeometry
import kotlinx.serialization.json.Json

/** A solved board and the show it puts on, for the tests of how one is drawn. [rebus] are the squares that hold more than
 *  one letter, and [props] and [events] are JSON, as they are sent. */
internal fun stagedShow(rows: List<String>, events: String, props: String = "[]", rebus: Map<Int, String> = emptyMap()): StagedShow {
    val all = rows.joinToString("")
    val geometry = GridGeometry(
        rows = rows.size, cols = rows[0].length, blocks = all.indices.filter { all[it] == '#' }.toSet(), circles = emptySet(), shadedCircles = emptySet(),
        numbers = mapOf(0 to 1, 1 to 2),
    )
    val letters = all.indices.filter { all[it] != '#' }.associateWith { "${all[it]}" } + rebus
    val show = StageReading.show(Json.parseToJsonElement("""{"props":$props,"events":[$events],"home":5}"""))
    return StagedShow(show!!, geometry, letters)
}
