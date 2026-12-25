// Slop's mascot in his red cap, from the web's own drawing (apps/web/src/slop/poses.ts, kit/Him.tsx): a square
// with eyes on a 120 by 160 field, moving a few frames a second as a drawn thing does. He is a picture, and says
// nothing a screen reader needs.

package crossy.ui.slop

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.RoundRect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.withTransform
import androidx.compose.ui.semantics.clearAndSetSemantics
import crossy.ui.currentGround

private enum class Eyes { OPEN, SHUT, WIDE, DOWN, NONE }

/** Each limb is a line through its points; a pen is a line from a hand. */
internal enum class SlopPose(
    val x: Float, val y: Float, val turn: Float, legs: List<String>, arms: List<String>, val pen: Rect? = null, stride: List<String>? = null,
) {
    STAND(60f, 58f, -4f, listOf("52 84 50 118 48 150", "70 84 71 118 73 150"), listOf("37 62 22 80 25 98", "84 60 101 72 100 92"), Rect(101f, 30f, 101f, 152f)),
    POINT(58f, 84f, -2f, listOf("50 110 46 130 44 150", "68 110 70 130 74 150"), listOf("35 86 22 96 28 108", "80 78 92 60 90 46"), Rect(84f, 78f, 98f, 4f)),
    NOTE(60f, 66f, 4f, listOf("51 92 48 120 46 150", "69 92 71 120 74 150"), listOf("36 72 24 90 40 102", "84 74 97 92 82 102")),
    CARRY(
        60f, 72f, 5f, listOf("52 97 34 116 22 138", "70 96 88 114 82 148"), listOf("38 70 22 50 32 30", "82 68 98 48 88 30"),
        stride = listOf("52 97 66 118 58 150", "70 96 58 118 40 134"),
    ),
    WRITE(52f, 74f, 8f, listOf("42 98 32 126 58 134", "62 98 78 118 74 150"), listOf("30 78 26 98 48 106", "76 78 88 92 84 104"), Rect(70f, 128f, 104f, 62f)),
    FLAT(38f, 128f, -90f, listOf("62 122 88 120 114 124", "62 138 88 142 114 140"), listOf("34 104 48 94 62 98", "30 150 48 152 60 150")),
    BOW(66f, 78f, 34f, listOf("50 92 48 122 46 150", "62 100 66 126 68 150"), listOf("52 58 28 48 12 36", "82 96 88 112 72 118")),
    BACK(60f, 80f, 3f, listOf("50 106 30 128 40 150", "72 106 92 128 80 150"), listOf("36 84 24 104 40 116", "84 84 96 104 80 116")),
    STUCK(60f, 122f, 176f, listOf("50 96 40 66 52 38", "70 96 84 68 76 34"), listOf("36 126 18 136 14 150", "84 126 102 136 106 150"));

    val legs: List<List<Offset>> = legs.map(::points)
    val arms: List<List<Offset>> = arms.map(::points)
    val stride: List<List<Offset>> = stride?.map(::points) ?: this.legs
}

private fun points(said: String) = said.split(' ').map(String::toFloat).chunked(2) { (x, y) -> Offset(x, y) }

@Composable
internal fun SlopMascot(pose: SlopPose, modifier: Modifier = Modifier, isAwake: Boolean = true, flips: () -> Boolean = { false }) {
    val isDark = currentGround().isDark
    val seconds = slopSeconds(isAwake)
    Canvas(modifier.aspectRatio(0.75f).clearAndSetSemantics {}) {
        val frame = (seconds() / 0.16f).toInt()
        // His pointer, his plume and his elbows go past his field, so he is drawn a little inside his frame.
        withTransform({
            if (flips()) scale(-1f, 1f)
            scale(size.width / 150, size.height / 200, Offset.Zero)
            translate(13f, 36f)
        }) { him(pose, frame, isDark) }
    }
}

private val FEET = Offset(60f, 152f)
private val LINE = Color(0xff12405f)
private val LOAD = Color(0xffb4d9f2)
private val RIM = Color(0xff3a1804)

private fun line(points: List<Offset>) = Path().apply {
    moveTo(points[0].x, points[0].y)
    for (point in points.drop(1)) lineTo(point.x, point.y)
}

private fun DrawScope.him(pose: SlopPose, frame: Int, isDark: Boolean) {
    val body = Color(if (isDark) 0xff5a9fd0 else 0xff6db1e1)
    val limb = Color(if (isDark) 0xff7db6dd else 0xff8fc6ec)
    val bones = Stroke(7f, cap = StrokeCap.Round, join = StrokeJoin.Round)
    val slow = frame / 5
    // Each job has a motion of its own.
    withTransform({
        when (pose) {
            SlopPose.STAND, SlopPose.POINT -> rotate(if (slow % 2 == 0) 0f else 3f, FEET)
            SlopPose.WRITE -> translate(0f, if (frame / 2 % 2 == 0) 0f else 1.6f)
            SlopPose.BOW -> translate(0f, floatArrayOf(0f, -5f, -10f, -5f)[frame % 4])
            SlopPose.STUCK -> rotate(if (frame / 2 % 2 == 0) -3f else 4f, FEET)
            else -> Unit
        }
    }) {
        if (pose == SlopPose.WRITE) {
            val desk = Path().apply {
                addRect(Rect(58f, 128f, 118f, 133f))
                addRect(Rect(64f, 133f, 68f, 152f))
                addRect(Rect(108f, 133f, 112f, 152f))
            }
            drawPath(desk, body)
            drawPath(desk, LINE, style = Stroke(1.2f))
        }
        for (leg in if (pose == SlopPose.CARRY && frame % 2 == 1) pose.stride else pose.legs) {
            drawPath(line(leg), limb, style = bones)
            drawOval(limb, leg.last() - Offset(5f, 4f), Size(18f, 8f))
        }
        if (pose != SlopPose.NOTE) for (arm in pose.arms) drawPath(line(arm), limb, style = bones)
        pose.pen?.let { pen ->
            val tap = when (pose) {
                SlopPose.WRITE -> if (frame % 2 == 0) 0f else -7f
                SlopPose.POINT -> floatArrayOf(0f, -4f, -7f, -4f)[frame / 2 % 4]
                else -> 0f
            }
            withTransform({ rotate(tap, pen.topLeft) }) { drawLine(LOAD, pen.topLeft, pen.bottomRight, 8f) }
        }
        if (pose == SlopPose.CARRY) {
            val at = Offset(36f, if (frame % 2 == 0) 2f else 4f)
            drawRect(Color(0xff1d1b18), at, Size(48f, 28f))
            drawRect(LOAD, at, Size(48f, 28f), style = Stroke(1.5f))
        }
        withTransform({
            translate(pose.x, pose.y)
            rotate(pose.turn, Offset.Zero)
            if (pose == SlopPose.FLAT) intArrayOf(0, 1, 2, 1)[frame / 5 % 4].let { scale(1 + it * 0.02f, 1 - it * 0.01f, Offset.Zero) }
        }) {
            drawRoundRect(body, Offset(-26f, -26f), Size(52f, 52f), CornerRadius(8f))
            drawRoundRect(LINE, Offset(-26f, -26f), Size(52f, 52f), CornerRadius(8f), style = Stroke(1.5f))
            eyes(pose, slow)
            // Nobody is dressed up when a puzzle did not work.
            if (pose != SlopPose.STUCK) dress()
        }
        if (pose == SlopPose.NOTE) {
            val at = Offset(39f, if (slow % 2 == 0) 80f else 82f)
            drawRoundRect(LOAD, at, Size(44f, 32f), CornerRadius(1.5f))
            drawRoundRect(LINE, at, Size(44f, 32f), CornerRadius(1.5f), style = Stroke(1.5f))
            for (arm in pose.arms) drawPath(line(arm), limb, style = bones)
        }
    }
}

private fun DrawScope.eyes(pose: SlopPose, slow: Int) {
    val eyes = when (pose) {
        SlopPose.FLAT -> Eyes.SHUT
        SlopPose.BACK -> Eyes.NONE
        SlopPose.STUCK -> Eyes.WIDE
        SlopPose.NOTE -> Eyes.DOWN
        else -> Eyes.OPEN
    }
    if (eyes == Eyes.NONE) return
    if (eyes == Eyes.SHUT) {
        val lids = Path()
        for (x in listOf(-15f, 5f)) {
            lids.moveTo(x, -4f)
            lids.quadraticTo(x + 6, 2f, x + 12, -4f)
        }
        return drawPath(lids, Color.White, style = Stroke(3f, cap = StrokeCap.Round))
    }
    val wide = if (eyes == Eyes.WIDE) 11f else 9f
    val down = if (eyes == Eyes.DOWN) 3f else 0f
    val glance = if (pose != SlopPose.WRITE && slow % 5 == 3) -3f else 0f
    for (x in listOf(-9f, 12f)) {
        drawCircle(Color.White, wide, Offset(x, -4f))
        drawCircle(LINE, 4f, Offset(x + 2 + glance, -4 + down))
    }
}

/** His chain, and his red cap with its plume. */
private fun DrawScope.dress() {
    fun shape(fill: Color, draw: Path.() -> Unit) {
        val path = Path().apply(draw)
        drawPath(path, fill)
        drawPath(path, RIM, style = Stroke(1.4f))
    }
    val chain = Path().apply { moveTo(-23f, 12f); quadraticTo(0f, 42f, 23f, 12f) }
    drawPath(chain, SlopColors.gold1, style = Stroke(4.5f, pathEffect = PathEffect.dashPathEffect(floatArrayOf(3.5f, 1.5f))))
    shape(SlopColors.gold1) { addRoundRect(RoundRect(-8f, 21f, 8f, 37f, CornerRadius(8f))) }
    shape(Color(0xfffff8e8)) {
        moveTo(12f, -32f)
        cubicTo(16f, -54f, 36f, -62f, 52f, -54f)
        cubicTo(44f, -54f, 42f, -50f, 44f, -46f)
        cubicTo(38f, -48f, 35f, -44f, 36f, -40f)
        cubicTo(30f, -41f, 27f, -37f, 27f, -33f)
        close()
    }
    shape(SlopColors.red) {
        moveTo(-32f, -24f)
        cubicTo(-40f, -38f, -24f, -54f, 0f, -53f)
        cubicTo(24f, -53f, 38f, -43f, 33f, -29f)
        cubicTo(31f, -22f, 24f, -20f, 19f, -22f)
        cubicTo(3f, -28f, -13f, -28f, -32f, -24f)
    }
    shape(SlopColors.gold1) {
        moveTo(-31f, -26f)
        quadraticTo(-1f, -35f, 27f, -27f)
        lineTo(26f, -21f)
        quadraticTo(-3f, -28f, -30f, -20f)
        close()
    }
}
