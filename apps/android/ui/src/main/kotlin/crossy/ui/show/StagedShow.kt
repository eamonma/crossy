// A show on the board it was staged for.

package crossy.ui.show

import crossy.stage.Stage
import crossy.stage.StageShow
import crossy.ui.GridGeometry
import kotlin.math.abs

/** [letters] are the solved board's, by square. */
internal class StagedShow(val show: StageShow, val geometry: GridGeometry, val letters: Map<Int, String>) {
    /** A square that holds more than one letter goes by its first. */
    private val stage = Stage(
        show,
        (0 until geometry.rows).map { row ->
            (0 until geometry.cols).map { column -> letterAt(row * geometry.cols + column) }.joinToString("")
        },
    )

    private fun letterAt(cell: Int): Char = if (cell in geometry.blocks) '#' else letters[cell]?.firstOrNull() ?: '-'

    /** [isDay]: the board's paper is light, so its letters are dark. */
    fun momentAt(ms: Double, isDay: Boolean): ShowMoment = ShowMoment.of(stage.sceneAt(ms), geometry, isDay)

    /** How much room it may want on each side, in squares. Much of what a show says is relative, so this is at most. */
    val reach: Double
        get() = if (show.props.isNotEmpty()) ShowMoment.FAR else show.events.maxOfOrNull { event ->
            val turnsTheBoard = "board" in event.who && ((event.turn ?: 0.0) != 0.0 || (event.size ?: 1.0) > 1)
            if (event.to != null || event.swing != null || turnsTheBoard) return@maxOfOrNull ShowMoment.FAR
            val goes = maxOf(abs(event.by?.x ?: 0.0), abs(event.by?.y ?: 0.0))
            minOf(ShowMoment.FAR, goes + (event.hop ?: 0.0) + (event.size ?: 1.0) + (event.shake ?: 0.0))
        } ?: 0.0
}
