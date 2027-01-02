// A show on a board, made ready once and asked for as many moments as anybody wants. It is told the time and has no
// clock and no randomness, so a browser, a server and a phone paint the same.

package crossy.stage

import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.floor
import kotlin.math.sin
import kotlin.math.sqrt

/** [rows] are the solved grid, a letter for each square and `#` for a black one. */
class Stage(private val show: StageShow, rows: List<String>) {
    private val cast = Cast(rows, show.props)
    private val staging = Staging(show, cast)

    fun sceneAt(ms: Double): StageScene = Moment(maxOf(0.0, ms / 1000)).scene()

    /** One as it is at a moment, before it is known how it is painted. */
    private class There(
        val part: Part, val pose: StagePose, val see: Double, val glow: Double, val eyes: Double, val paper: Double,
        val color: String?, val moved: Boolean,
    ) {
        val kind: Actor.Kind get() = part.actor.kind
        val isAbove: Boolean get() = glow > SHINES || eyes > SHINES || paper > 0.5
    }

    private inner class Moment(private val time: Double) {
        private val t = minOf(time, show.home)

        /** Every letter is back in its place at the end, whatever the show says. */
        private val back = 1 - StageEase.GLIDE.at(farOn(show.home, StageLimit.BACK, time))
        private val all = staging.parts.map(::there)
        private val dark = dark()

        /** What each square of the grid has on it, where that is not the app's own paper. */
        private val grounds = HashMap<Int, Ground>()

        init {
            for (one in all) {
                val isInPlace = one.kind == Actor.Kind.SQUARE && !one.moved && one.see >= 0.5
                when {
                    one.kind == Actor.Kind.CELL -> one.color?.let { grounds[one.part.actor.n] = Ground(it) }
                    isInPlace -> grounds[one.part.actor.n] = one.color?.let { Ground(it) } ?: Ground.BLACK
                }
            }
        }

        fun scene(): StageScene {
            val seen = all.filter { it.kind != Actor.Kind.CELL && it.kind != Actor.Kind.BOARD && it.see > NOTHING && it.pose.size > NOTHING }
            fun level(isAbove: Boolean) =
                seen.filter { it.isAbove == isAbove }.sortedBy { if (it.moved) it.part.leaves else -1.0 }.map(::painted)
            return StageScene(
                board = all.last().pose,
                cells = all.mapNotNull { one -> one.color?.takeIf { one.kind == Actor.Kind.CELL }?.let { StageScene.Paper(one.part.actor.n, it) } },
                painted = level(isAbove = false) + listOfNotNull(dark) + level(isAbove = true),
            )
        }

        // Where each is.

        private fun there(part: Part): There {
            val actor = part.actor
            fun track(track: Track, rest: Double): Double =
                part.legs(track)?.let { rest + (it.valueAt(t, before = rest) - rest) * back } ?: rest
            var x = actor.home.x + track(Track.X, 0.0)
            var y = actor.home.y + track(Track.Y, 0.0)
            var turn = track(Track.TURN, 0.0)
            val size = maxOf(0.0, track(Track.SIZE, 1.0))
            for (swing in part.swings) {
                val by = swing.legs.valueAt(t, before = 0.0) * back
                val (dx, dy) = (x - swing.about.x) to (y - swing.about.y)
                val (along, across) = cos(by * PI / 180) to sin(by * PI / 180)
                x = swing.about.x + dx * along - dy * across
                y = swing.about.y + dx * across + dy * along
                turn += by
            }
            val moved = far(x - actor.home.x, y - actor.home.y) > NEAR || abs(size - 1) > NEAR || abs(turn) > NEAR_TURN
            for (shake in part.shakes) {
                if (time <= shake.at || time >= shake.at + shake.takes) continue
                val by = shake.by * (1 - farOn(shake.at, shake.takes, time)) * back
                x += by * sin(71 * time + actor.number)
                y += by * cos(57 * time + 2 * actor.number)
            }
            val glow = track(Track.GLOW, 0.0)
            val own = if (actor.kind == Actor.Kind.LETTER && glow > SHINES) GLOW else null
            return There(
                part, StagePose(x, y, turn, size), see = track(Track.SEE, if (actor.kind == Actor.Kind.PROP) 0.0 else 1.0).coerceIn(0.0, 1.0),
                glow, eyes = track(Track.EYES, 0.0), paper = track(Track.PAPER, 0.0),
                color = if (back > 0.5) part.coats.lastOrNull { it.at <= t }?.color ?: own else null, moved,
            )
        }

        private fun dark(): StagePainted? {
            val see = staging.lights.dark.valueAt(t, before = 0.0) * (1 - farOn(show.home, StageLimit.LIGHTS_UP, time))
            if (see < NOTHING) return null
            val torch = staging.lights.torchAt(t).takeIf { it.wide >= NOTHING }
            return StagePainted(n = 0, at = StagePose(x = 0.0, y = 0.0, turn = 0.0, size = 1.0), see, StagePainted.Dark(torch))
        }

        // How each is painted.

        private fun painted(one: There): StagePainted {
            val actor = one.part.actor
            val what = when (actor.kind) {
                Actor.Kind.PROP -> StagePainted.Prop(show.props[actor.n].shapes)
                Actor.Kind.SQUARE -> {
                    val up = maxOf(one.eyes, if (one.moved) 0.6 else 0.0).coerceIn(0.0, 1.0)
                    StagePainted.Square(one.color, round = 0.2 * up, eyes(one))
                }
                else ->
                    if (one.paper > 0.5) StagePainted.Letter(actor.letter, Magazine.ink(actor.number), Magazine.scrap(actor.number))
                    else StagePainted.Letter(actor.letter, ink(one), paper = null)
            }
            return StagePainted(actor.n, one.pose, one.see, what)
        }

        private fun eyes(one: There): StageEyes? {
            if (one.eyes <= EYES_SHOW) return null
            val blink = (0.31 * time + 0.17 * one.part.actor.number) % 1
            return StageEyes(
                open = one.eyes * (if (abs(blink - 0.5) < 0.016) 0.1 else 1.0), wide = maxOf(1.0, one.eyes), look = look(one),
            )
        }

        private fun look(one: There): StagePlace {
            val to = one.part.looks.lastOrNull { it.at <= t }
            val at = to?.to ?: to?.actor?.let { all[it].pose }?.let { StagePlace(it.x, it.y) } ?: return AHEAD
            val (dx, dy) = (at.x - one.pose.x) to (at.y - one.pose.y)
            val far = far(dx, dy)
            return if (far > NOTHING) StagePlace(dx / far, dy / far) else AHEAD
        }

        private fun ink(one: There): StageInk {
            val (x, y) = one.pose
            val torch = (dark?.what as? StagePainted.Dark)?.torch
            val isLit = torch != null && far(x - torch.at.x, y - torch.at.y) <= 0.85 * torch.wide
            if (one.glow > SHINES && dark != null && dark.see >= 0.5 && !isLit) {
                return Ground.IN_THE_DARK.ink(one.color, reaches = listOf(Ground.IN_THE_DARK))
            }
            val far = REACHES * one.pose.size
            val reaches = listOf(ground(x - far, y - far), ground(x - far, y + far), ground(x + far, y - far), ground(x + far, y + far))
            return ground(x, y).ink(one.color, reaches)
        }

        private fun ground(x: Double, y: Double): Ground {
            val column = floor(x).toInt()
            return grounds[floor(y).toInt() * cast.cols + column]?.takeIf { column in 0 until cast.cols } ?: Ground.OWN_PAPER
        }
    }

    private companion object {
        /** What glows, or whose eyes are open, more than this is above the dark. */
        const val SHINES = 0.05
        const val EYES_SHOW = 0.03
        const val GLOW = "#ffd766"

        /** What is this near to its place, its size or its turn has not left it. */
        const val NEAR = 0.02
        const val NEAR_TURN = 0.5
        const val NOTHING = 0.001

        /** From a letter's middle to where it is asked what it lies on, for its size. */
        const val REACHES = 0.2
        val AHEAD = StagePlace(0.0, 0.0)

        fun far(x: Double, y: Double): Double = sqrt(x * x + y * y)
    }
}
