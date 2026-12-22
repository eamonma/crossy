// The picture over "Make room for cross-references" (design/settings/UX.md, "Board"; the brand log's
// 2026-12-22-make-room-picture-see-5-down). A diagram, not a small screenshot, and it obeys the rule it
// explains: one thing is seen first. Off, friends; on, the word the clue names.
//
// Three parts, each a plain value until the last: the facts every client draws ([MakeRoomFacts], held to
// vectors/settings/makeRoom.json), what shows at an instant ([MakeRoomPlay], the time passed in), and the
// colours on this ground ([MakeRoomPaint]). The composable runs a clock and draws. The switch moves the
// picture at once, from wherever it is. Replay plays arriving on the clue, once. Under Reduce Motion the
// switch cuts and there is no Replay.
//
// Drawn at the scale of the two demos above it (a square is 48 of the trace's units), and hidden from
// TalkBack as they are: the switch and its explanation say what it shows.

package crossy.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameMillis
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.drawText
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import crossy.design.IdentityColor
import crossy.design.IdentityRoster
import crossy.design.RGBColor
import crossy.ui.copy.Copy
import kotlin.math.roundToLong

/** The picture's facts, the same on every client. Squares count from 0, row by row. */
internal object MakeRoomFacts {
    const val COLUMNS = 5
    const val ROWS = 4

    /** Your square, and where you are before you land on the clue. */
    const val YOU = 0
    const val BEFORE = 18

    /** The word the clue names (solve: 5-Down), and its number. */
    const val NAMED_NUMBER = 5
    val NAMED = listOf(4, 9, 14, 19)

    data class Friend(val color: IdentityColor, val square: Int)
    val FRIENDS = listOf(Friend(IdentityRoster.violet, 7), Friend(IdentityRoster.poppy, 13), Friend(IdentityRoster.teal, 16))

    /** The strength friends keep when the switch is on: less than on the board, because a diagram is read
     *  in a glance. */
    const val FRIENDS_LEFT = 0.3f

    /** The switch's two legs. */
    const val ON_MILLIS = 200L
    const val OFF_MILLIS = 250L

    /** Replay: you land on the clue, and the board makes room. */
    const val ARRIVES_AT = 600L
    const val MAKES_ROOM_AT = 900L
}

/** What shows at an instant: whether you are on the clue, and how far the board has made room, 0 to 1. */
internal data class MakeRoomFrame(val arrived: Boolean, val level: Float) {
    val you: Int get() = if (arrived) MakeRoomFacts.YOU else MakeRoomFacts.BEFORE

    /** The strength friends keep. */
    val friends: Float get() = 1f - (1f - MakeRoomFacts.FRIENDS_LEFT) * level
}

/** The picture in time: at rest on [on], on a leg to it, or in Replay. Milliseconds, passed in. */
internal data class MakeRoomPlay(
    val on: Boolean,
    private val legFrom: Float = 0f,
    private val legAt: Long? = null,
    private val replayAt: Long? = null,
) {
    private val target: Float get() = if (on) 1f else 0f
    private val leg: Long get() = if (on) MakeRoomFacts.ON_MILLIS else MakeRoomFacts.OFF_MILLIS

    /** The switch was pressed: from where the picture is, at once, to what the switch now says. */
    fun pressed(on: Boolean, now: Long, reduceMotion: Boolean): MakeRoomPlay = when {
        on == this.on -> this
        reduceMotion -> MakeRoomPlay(on)
        else -> MakeRoomPlay(on, legFrom = frame(now).level, legAt = now)
    }

    /** Arriving on the clue, once, from the start. */
    fun replayed(now: Long, reduceMotion: Boolean): MakeRoomPlay =
        if (reduceMotion) MakeRoomPlay(on) else MakeRoomPlay(on, replayAt = now)

    fun frame(now: Long): MakeRoomFrame {
        if (replayAt != null) {
            val t = now - replayAt
            return when {
                t < MakeRoomFacts.ARRIVES_AT -> MakeRoomFrame(arrived = false, level = 0f)
                !on -> MakeRoomFrame(arrived = true, level = 0f)
                else -> MakeRoomFrame(arrived = true, level = eased(0f, t - MakeRoomFacts.MAKES_ROOM_AT))
            }
        }
        return MakeRoomFrame(arrived = true, level = if (legAt == null) target else eased(legFrom, now - legAt))
    }

    /** When the picture is at rest again, or null when it is. */
    val endsAt: Long?
        get() = when {
            replayAt != null -> replayAt + if (on) MakeRoomFacts.MAKES_ROOM_AT + leg else MakeRoomFacts.ARRIVES_AT
            legAt != null -> legAt + leg
            else -> null
        }

    /** The board's own easings: out when it makes room, in and out when it comes back (SALIENCE.md Y13). */
    private fun eased(from: Float, t: Long): Float {
        val p = (t / leg.toDouble()).coerceIn(0.0, 1.0)
        if (p == 1.0) return target
        val q = if (on) BoardDuck.easeOut(p) else BoardDuck.easeInOut(p)
        return from + (target - from) * q
    }
}

/** The picture's colours on one ground: the settings card's own paper, the person's colour as their square
 *  wears it, and friends in theirs. Contrast goes further than the board's, in the same direction. */
internal class MakeRoomPaint(private val ground: GridGround, private val tint: RGBColor) {
    val plain: RGBColor get() = ground.tokens.cell

    /** The named word's square: plain until you are on the clue, then the light tint, then the full colour
     *  of your own square. */
    fun named(frame: MakeRoomFrame): RGBColor {
        if (!frame.arrived) return plain
        return plain.mixed(tint, LIGHT + (BoardMarkStyle.TINT.cursorAlpha - LIGHT) * frame.level.toDouble())
    }

    /** A friend's square, coated lightly in their colour. */
    fun friend(friend: MakeRoomFacts.Friend, frame: MakeRoomFrame): RGBColor =
        plain.mixed(ground.rosterColor(friend.color), (if (ground.isDark) COAT_DARK else COAT_LIGHT) * frame.friends.toDouble())

    companion object {
        /** The board's light tint (0.07), drawn strongly enough to be seen this small. */
        private const val LIGHT = 0.11
        private const val COAT_LIGHT = 0.16
        private const val COAT_DARK = 0.24

        /** A friend's dot and its centre in their square, in module units. */
        const val DOT_RADIUS = 6.5f
        const val DOT_CENTER = 27f
    }
}

/** The CROSS trace's design width and its square, whose scale this picture shares. */
private const val TRACE_W = 332f
private const val TRACE_CELL = 48f

/** The drawing's box in module units: the grid, a hair of room for its outer rule, the clue above it. */
private const val EDGE = 2f
private const val CLUE_ROOM = 24f
private const val BOX_W = GridModule.UNIT * MakeRoomFacts.COLUMNS + 2 * EDGE
private const val BOX_H = CLUE_ROOM + GridModule.UNIT * MakeRoomFacts.ROWS + EDGE

@Composable
internal fun MakeRoomPicture(
    on: Boolean,
    tint: RGBColor,
    reduceMotion: Boolean,
    g: SettingsGround,
    modifier: Modifier = Modifier,
    /** A clock in seconds; a test passes its own. */
    clock: () -> Double = ::reactionNow,
) {
    fun now(): Long = (clock() * 1000).roundToLong()
    var play by remember { mutableStateOf(MakeRoomPlay(on)) }
    // Written once a frame while the picture moves and read only by the drawing.
    val frame = remember { mutableStateOf(play.frame(0)) }
    LaunchedEffect(on, reduceMotion) { play = play.pressed(on, now(), reduceMotion) }
    LaunchedEffect(play) {
        frame.value = play.frame(now())
        val end = play.endsAt ?: return@LaunchedEffect
        while (now() < end) withFrameMillis { frame.value = play.frame(now()) }
        frame.value = play.frame(end)
    }

    val share = BOX_W * TRACE_CELL / GridModule.UNIT / TRACE_W
    Box(modifier.fillMaxWidth()) {
        Box(Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, top = 18.dp, bottom = 18.dp), contentAlignment = Alignment.TopCenter) {
            MakeRoomDrawing(
                frame = { frame.value },
                paint = remember(g, tint) { MakeRoomPaint(g.ground, tint) },
                g = g,
                // Its share of the trace's width, which is where both stop growing.
                modifier = Modifier.widthIn(max = TRACE_W.dp).fillMaxWidth(share),
            )
        }
        // An icon in the corner with a spoken name, so no word competes with the picture.
        if (!reduceMotion) Box(
            Modifier
                .align(Alignment.TopEnd)
                .size(48.dp)
                .clickable(role = Role.Button) { play = play.replayed(now(), reduceMotion = false) }
                .semantics { contentDescription = Copy.settings.solving.replay },
            contentAlignment = Alignment.Center,
        ) {
            Text("↺", fontSize = 16.sp, fontWeight = FontWeight.SemiBold, color = g.explanation, modifier = Modifier.clearAndSetSemantics {})
        }
    }
}

@Composable
private fun MakeRoomDrawing(frame: () -> MakeRoomFrame, paint: MakeRoomPaint, g: SettingsGround, modifier: Modifier) {
    val measurer = rememberTextMeasurer()
    val clue = Copy.settings.solving.board.makeRoom.clue
    Canvas(modifier.aspectRatio(BOX_W / BOX_H).clearAndSetSemantics {}) {
        val shown = frame()
        val u = size.width / BOX_W
        val cell = GridModule.UNIT * u
        fun corner(square: Int) = Offset(
            EDGE * u + square % MakeRoomFacts.COLUMNS * cell,
            CLUE_ROOM * u + square / MakeRoomFacts.COLUMNS * cell,
        )
        fun type(units: Float) = (units * u / (density * fontScale)).sp

        for (square in 0 until MakeRoomFacts.COLUMNS * MakeRoomFacts.ROWS) {
            val friend = MakeRoomFacts.FRIENDS.firstOrNull { it.square == square }
            val fill = when {
                square in MakeRoomFacts.NAMED -> paint.named(shown)
                friend != null -> paint.friend(friend, shown)
                else -> paint.plain
            }
            drawRect(fill.toColor(), corner(square), Size(cell, cell))
        }
        // Hairlines all round: no ink frame.
        val origin = corner(0)
        for (c in 0..MakeRoomFacts.COLUMNS) {
            drawLine(g.rule, origin + Offset(c * cell, 0f), origin + Offset(c * cell, MakeRoomFacts.ROWS * cell), u)
        }
        for (r in 0..MakeRoomFacts.ROWS) {
            drawLine(g.rule, origin + Offset(0f, r * cell), origin + Offset(MakeRoomFacts.COLUMNS * cell, r * cell), u)
        }
        for (friend in MakeRoomFacts.FRIENDS) {
            drawCircle(
                g.ground.rosterColor(friend.color).toColor(),
                MakeRoomPaint.DOT_RADIUS * u,
                corner(friend.square) + Offset(MakeRoomPaint.DOT_CENTER * u, MakeRoomPaint.DOT_CENTER * u),
                alpha = shown.friends,
            )
        }
        // Your square: a thin muted outline, inside its own hairlines.
        drawRect(
            g.explanation,
            corner(shown.you) + Offset(2f * u, 2f * u),
            Size(cell - 4f * u, cell - 4f * u),
            style = Stroke(1.75f * u),
        )
        val number = measurer.measure(
            MakeRoomFacts.NAMED_NUMBER.toString(),
            TextStyle(fontSize = type(10f), fontWeight = FontWeight.Bold, color = g.ink.copy(alpha = 0.72f)),
        )
        drawText(number, topLeft = corner(MakeRoomFacts.NAMED.first()) + Offset(3f * u, 1f * u))
        if (shown.arrived) {
            val words = measurer.measure(clue, TextStyle(fontSize = type(11f), fontWeight = FontWeight.Medium, color = g.explanation))
            drawText(words, topLeft = Offset(origin.x, origin.y - 7f * u - words.size.height))
        }
    }
}
