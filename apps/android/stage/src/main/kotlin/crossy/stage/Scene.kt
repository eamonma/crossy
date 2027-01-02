// What is where at a moment, as plain data in the order it is painted.

package crossy.stage

/** In squares and degrees: where a thing's middle is, or a prop's own 0 0, and how it is turned and grown there. */
data class StagePose(val x: Double, val y: Double, val turn: Double, val size: Double)

enum class StageFace(val word: String) {
    SERIF("serif"), TALL("tall"), TYPED("typed"), HEAVY("heavy"), ITALIC("italic"), PLAIN("plain")
}

/** A scrap of a magazine behind a letter. Its [corners] are from the letter's middle. */
data class StageScrap(val color: String, val face: StageFace, val corners: List<StagePlace>)

/**
 * @property open how high they are
 * @property look which way, as a step of 1, or none
 */
data class StageEyes(val open: Double, val wide: Double, val look: StagePlace)

/**
 * @property n which square of the grid, row by row, or which prop
 * @property see how solid it is
 */
data class StagePainted(val n: Int, val at: StagePose, val see: Double, val what: What) {
    sealed interface What
    data class Letter(val letter: Char, val ink: StageInk, val paper: StageScrap?) : What

    /** A black square. A null [color] is the app's own black, and [round] is how round its corners are. */
    data class Square(val color: String?, val round: Double, val eyes: StageEyes?) : What
    data class Prop(val shapes: List<StageProp.Shape>) : What
    data class Dark(val torch: StageTorch?) : What
}

/**
 * @property board how far the whole board has gone, and its turn and size about its middle
 * @property cells the letters' squares whose paper has a color
 * @property painted the first lies lowest
 */
data class StageScene(val board: StagePose, val cells: List<Paper>, val painted: List<StagePainted>) {
    data class Paper(val n: Int, val color: String)
}

/** What a letter of this number is cut out of. */
internal object Magazine {
    private class Paper(val color: String, val ink: String)

    private val PAPERS = listOf(
        Paper("#f6efdc", "#1b1a18"), Paper("#d8352a", "#fff7e8"), Paper("#1d2a4d", "#f8e7b8"), Paper("#f4c02e", "#1b1a18"),
        Paper("#cfe0dd", "#122a2c"), Paper("#f0a8b8", "#391019"),
    )
    private val CORNERS = listOf(-1 to -1, 1 to -1, 1 to 1, -1 to 1)

    private fun paper(number: Int): Paper = PAPERS[5 * number % PAPERS.size]

    fun scrap(number: Int): StageScrap {
        fun off(k: Int): Double = ((73 * number + 41 * k) % 17 / 17.0 - 0.5) * 0.16
        return StageScrap(
            paper(number).color, StageFace.entries[7 * number % StageFace.entries.size],
            CORNERS.mapIndexed { i, (x, y) -> StagePlace(0.46 * x + off(2 * i + 1), 0.46 * y + off(2 * i + 2)) },
        )
    }

    fun ink(number: Int): StageInk = paper(number).ink.let { StageInk(it, it) }
}
