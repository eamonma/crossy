package crossy.ui.ending

import androidx.test.core.app.ApplicationProvider
import crossy.stage.StageReading
import crossy.stage.StageShow
import crossy.ui.GridGeometry
import crossy.ui.show.ReadFace
import crossy.ui.show.ShowFaces
import kotlinx.serialization.json.Json

// A solved board and the show it puts on, for the tests of how one is drawn.

internal fun solvedBoard(rows: List<String>): SolvedBoard {
    val all = rows.joinToString("")
    val geometry = GridGeometry(
        rows = rows.size, cols = rows[0].length, blocks = all.indices.filter { all[it] == '#' }.toSet(), circles = emptySet(), shadedCircles = emptySet(),
        numbers = mapOf(0 to 1, 1 to 2),
    )
    return SolvedBoard(geometry, letters = all.indices.filter { all[it] != '#' }.associateWith { "${all[it]}" }, closest = 108)
}

/** [props] and [events] are JSON, as they are sent. */
internal fun show(events: String, props: String = "[]"): StageShow =
    StageReading.show(Json.parseToJsonElement("""{"props":$props,"events":[$events],"home":5}"""))!!

/** From the app's own files. Under Robolectric. */
internal val readFace: ReadFace get() = ShowFaces(ApplicationProvider.getApplicationContext<android.app.Application>().assets)::read
