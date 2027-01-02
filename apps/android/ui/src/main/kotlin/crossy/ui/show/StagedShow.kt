// A show on the board it was staged for.

package crossy.ui.show

import crossy.stage.Stage
import crossy.stage.StageShow
import crossy.ui.GridGeometry
import crossy.ui.hands.BoardHand

/** [letters] are the solved board's, by square, and [hands] those of them that were written by hand. */
internal class StagedShow(val show: StageShow, val geometry: GridGeometry, val letters: Map<Int, String>, val hands: Map<Int, BoardHand> = emptyMap()) {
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
}
