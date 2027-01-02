// One moment of a show as the app lays it on a board: what is no longer as the board has it, and nothing else, so a show
// that moves ten letters of two hundred draws ten. Pure. The twin of apps/web/src/art/ending/stagePainter.ts and iOS
// ShowMoment.

package crossy.ui.show

import crossy.stage.StagePainted
import crossy.stage.StagePose
import crossy.stage.StageScene
import crossy.ui.GridGeometry
import kotlin.math.abs
import kotlin.math.hypot

/**
 * @property board how the whole board is turned, and how large it is, about its middle
 * @property floor the squares that are not as the board has them, each of which is drawn whole
 * @property over what has left its square, the dark, and what is above the dark, the lowest first
 */
internal data class ShowMoment(val board: StagePose, val floor: List<Square>, val over: List<StagePainted>) {
    /**
     * @property paper its paper, where somebody colored it
     * @property counts how much of its number is seen
     * @property who stands in it, in place
     */
    data class Square(val cell: Int, val paper: String?, val counts: Double, val who: StagePainted?)

    /** Everything is as the board has it. */
    val isRest: Boolean get() = floor.isEmpty() && over.isEmpty() && board == HOME

    companion object {
        val HOME = StagePose(x = 0.0, y = 0.0, turn = 0.0, size = 1.0)

        /** As far past the grid as anything of a show is seen, in squares. */
        const val FAR = 4.0

        /** And as a letter or a black square is, whole for the first of these. */
        private const val GONE = 2.2
        private const val HAIR = 1e-4

        /** Half of the diagonal of a square, and a hair for what is drawn at its edge. */
        private const val REACH = 0.78

        /** A number whose letter has left is still there, and hardly. */
        private const val LEAST = 0.2

        /** [isDay]: the board's paper is light. */
        fun of(scene: StageScene, geometry: GridGeometry, isDay: Boolean): ShowMoment {
            // Whoever stands in its own square can be drawn there. Somebody at rest who is over what has left its place
            // stays over it.
            val resting = HashMap<Int, StagePainted>()
            val over = ArrayList<StagePainted>()
            val moved = ArrayList<StagePose>()
            val counts = HashMap<Int, Double>()
            var isCovered = false
            for (one in scene.painted) {
                val home = homeOf(one.n, geometry)
                if (one.what is StagePainted.Letter) counts[one.n] = inSteps(maxOf(LEAST, one.see * (1 - away(one.at, home))))
                when {
                    one.what is StagePainted.Prop || one.what is StagePainted.Dark -> {
                        isCovered = true
                        over += one
                    }
                    !isCovered && isAtRest(one, home) && moved.none { covers(it, one.at) } -> resting[one.n] = one
                    else -> {
                        if (!isAtRest(one, home)) moved += one.at
                        // Whoever stages a show has the board before them and not the page under it. So what is sent off
                        // the board leaves the page as it goes, and does not lie about on it.
                        val see = one.see * near(one.at, geometry)
                        if (see > 0) over += one.copy(see = see)
                    }
                }
            }
            val papers = scene.cells.associate { it.n to it.color }
            val floor = (0 until geometry.cellCount).mapNotNull { cell ->
                val who = resting[cell]
                val isAsItWas = who != null && who.see == 1.0 && cell !in papers && ownColor(who, isDay) == null
                if (isAsItWas) null else Square(cell, papers[cell], counts[cell] ?: LEAST, who)
            }
            return ShowMoment(scene.board, floor, over)
        }

        /** How far a letter is from how it stands at rest, 0 to 1. On the board it stands low in its square, clear of the
         *  number, and one that turns or grows has to do so about its own middle. */
        fun away(at: StagePose, home: StagePose): Double =
            minOf(1.0, maxOf(hypot(at.x - home.x, at.y - home.y) / 0.6, abs(at.size - 1) / 0.25, abs(at.turn) / 20))

        fun homeOf(cell: Int, geometry: GridGeometry): StagePose =
            StagePose(x = cell % geometry.cols + 0.5, y = cell / geometry.cols + 0.5, turn = 0.0, size = 1.0)

        /** In twentieths, so that what hardly changes is not drawn again. */
        private fun inSteps(counts: Double): Double = Math.round(counts * 20) / 20.0

        private fun covers(moved: StagePose, resting: StagePose): Boolean =
            hypot(moved.x - resting.x, moved.y - resting.y) <= REACH * (1 + moved.size)

        private fun near(at: StagePose, geometry: GridGeometry): Double {
            val past = maxOf(-at.x, at.x - geometry.cols, maxOf(-at.y, at.y - geometry.rows))
            return ((GONE - past) / (GONE - 1)).coerceIn(0.0, 1.0)
        }

        private fun isAtRest(one: StagePainted, home: StagePose): Boolean {
            val isInPlace = abs(one.at.x - home.x) < HAIR && abs(one.at.y - home.y) < HAIR && abs(one.at.turn) < HAIR && abs(one.at.size - 1) < HAIR
            return isInPlace && when (val what = one.what) {
                is StagePainted.Letter -> what.paper == null
                is StagePainted.Square -> what.round == 0.0 && what.eyes == null
                is StagePainted.Prop, is StagePainted.Dark -> false
            }
        }

        private fun ownColor(one: StagePainted, isDay: Boolean): String? = when (val what = one.what) {
            is StagePainted.Letter -> if (isDay) what.ink.day else what.ink.night
            is StagePainted.Square -> what.color
            is StagePainted.Prop, is StagePainted.Dark -> null
        }
    }
}
