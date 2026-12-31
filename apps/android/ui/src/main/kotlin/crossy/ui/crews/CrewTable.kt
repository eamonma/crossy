// A crew, drawn: a round table seen from above with a chair for each person, in the colour that person has
// in the crew. The reader sits at the foot (`tableSeats`, vectors/crews/table.json) and everyone sits in
// the exact middle of their chair. A chair says where its person stands. The twin of iOS CrewPicture.

package crossy.ui.crews

import androidx.compose.animation.core.FiniteAnimationSpec
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.snap
import androidx.compose.animation.core.spring
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.sizeIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.drawIntoCanvas
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.layout.layout
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import crossy.crews.tableSeats
import crossy.protocol.CrewPerson
import crossy.protocol.CrewPuzzleFace
import crossy.ui.GridGround
import crossy.ui.PersonRim
import crossy.ui.RosterAvatars
import crossy.ui.Silhouette
import crossy.ui.currentGround
import crossy.ui.rememberReduceMotion
import crossy.ui.slop.SlopMascot
import crossy.ui.slop.SlopPose
import crossy.ui.toColor
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt
import kotlin.math.sin
import kotlin.math.sqrt

/** Resolved avatar pictures for the crews screens (the AAD-2 split RosterAvatars holds). */
val LocalCrewAvatars = staticCompositionLocalOf { RosterAvatars.none }

/** Text past which a row of things stands one under the other. */
@Composable
internal fun isLargeText(): Boolean = LocalDensity.current.fontScale >= 1.5f

/** Text in a picture or on a tile grows only so far; the same words are also on the page at full size. */
@Composable
internal fun CappedText(max: Float, content: @Composable () -> Unit) {
    val density = LocalDensity.current
    CompositionLocalProvider(LocalDensity provides Density(density.density, min(density.fontScale, max)), content = content)
}

/** A chair or a card finding its place: interruptible, and settled inside 300 ms to the eye. */
internal fun <T> crewSettle(reduceMotion: Boolean): FiniteAnimationSpec<T> =
    if (reduceMotion) snap() else spring(dampingRatio = 0.86f, stiffness = 440f)

// MARK: - A person

/** Somebody's picture, or their initial on their colour in the crew. */
@Composable
internal fun CrewFace(initial: String, avatarUrl: String?, slot: Int, size: Dp, modifier: Modifier = Modifier, ring: Color? = null) {
    val ground = currentGround()
    val avatar = LocalCrewAvatars.current.bitmap(avatarUrl)
    Box(
        modifier.clearAndSetSemantics {}.size(size).clip(CircleShape)
            .background(CrewColors.person(ground, slot).toColor())
            .then(if (ring != null) Modifier.border(1.5.dp, ring, CircleShape) else Modifier),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            initial,
            fontSize = with(LocalDensity.current) { (size * 0.46f).toSp() },
            lineHeight = with(LocalDensity.current) { size.toSp() },
            fontWeight = FontWeight.SemiBold,
            color = ground.initialInk(CrewColors.person(ground, slot)).toColor(),
        )
        if (avatar != null) {
            Image(avatar, contentDescription = null, contentScale = ContentScale.Crop, modifier = Modifier.size(size - PersonRim.width(size.value).dp * 2).clip(CircleShape))
        }
    }
}

/** Faces in a row, a few and then a count. [label] is what a screen reader says for all of them. */
@Composable
internal fun CrewFaces(people: List<CrewPerson>, others: Int, label: String, modifier: Modifier = Modifier, size: Dp = 22.dp) {
    val ground = currentGround()
    val shown = people.take(3)
    val more = people.size - shown.size + others
    Row(
        modifier.clearAndSetSemantics { contentDescription = label },
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(-size * 0.24f),
    ) {
        for (person in shown) {
            CrewFace(
                CrewChair.initial(CrewWords.whole(person.name)), person.avatarUrl, person.slot, size,
                ring = ground.tokens.cell.toColor(),
            )
        }
        if (more > 0) {
            Text(
                "+$more", fontSize = 11.sp, lineHeight = 14.sp, fontWeight = FontWeight.Medium, color = CrewColors.quiet(ground),
                modifier = Modifier.padding(start = size * 0.24f + 4.dp),
            )
        }
    }
}

// MARK: - A chair

/** A shell chair from above in a 72 by 72 box, open toward the table below it. The back and arms go round
 *  the middle of the box, so a face there has the seat evenly round it. */
private fun shellPath() = android.graphics.Path().apply {
    moveTo(5f, 38f)
    cubicTo(4f, 16f, 15f, 5f, 36f, 5f)
    cubicTo(57f, 5f, 68f, 16f, 67f, 38f)
    cubicTo(66.6f, 47f, 65f, 55f, 61f, 61f)
    cubicTo(59f, 64f, 56f, 66f, 52f, 66.6f)
    cubicTo(49f, 67f, 46f, 67f, 36f, 67f)
    cubicTo(26f, 67f, 23f, 67f, 20f, 66.6f)
    cubicTo(16f, 66f, 13f, 64f, 11f, 61f)
    cubicTo(7f, 55f, 5.4f, 47f, 5f, 38f)
    close()
}

private fun seatPath() = android.graphics.Path().apply {
    moveTo(13f, 36f)
    arcTo(13f, 13f, 59f, 59f, 180f, 180f, false)
    lineTo(59f, 61f)
    quadTo(59f, 67f, 53f, 67f)
    lineTo(19f, 67f)
    quadTo(13f, 67f, 13f, 61f)
    close()
}

/** [path] at [side] pixels, turned about the middle of its box. The turn is in the path and not the canvas,
 *  so every chair's shadow falls the same way. */
private fun android.graphics.Path.placed(side: Float, turn: Float) = android.graphics.Path(this).also {
    it.transform(
        android.graphics.Matrix().apply {
            setScale(side / 72f, side / 72f)
            postRotate(turn, side / 2, side / 2)
        },
    )
}

private fun DrawScope.drawChair(chair: CrewChair, ground: GridGround, turn: Float, showsFace: Boolean) {
    val side = size.minDimension
    val shell = CrewColors.shell(chair, ground, showsFace).toColor()
    val paint = android.graphics.Paint(android.graphics.Paint.ANTI_ALIAS_FLAG)
    drawIntoCanvas { canvas ->
        if (chair.stands == CrewChair.Stands.ASKED) {
            paint.style = android.graphics.Paint.Style.STROKE
            paint.strokeWidth = maxOf(1.2.dp.toPx(), side / 30)
            paint.color = (if (chair.isAnyones) CrewColors.quiet(ground) else shell).toArgb()
            paint.pathEffect = android.graphics.DashPathEffect(floatArrayOf(side / 12, side / 16), 0f)
            canvas.nativeCanvas.drawPath(shellPath().placed(side, turn), paint)
        } else {
            paint.color = shell.toArgb()
            paint.setShadowLayer(side * 0.06f, 0f, side * 0.05f, Color.Black.copy(alpha = if (ground.isDark) 0.4f else 0.18f).toArgb())
            canvas.nativeCanvas.drawPath(shellPath().placed(side, turn), paint)
            paint.clearShadowLayer()
            paint.color = CrewColors.seat(chair, ground, showsFace).toColor().toArgb()
            canvas.nativeCanvas.drawPath(seatPath().placed(side, turn), paint)
        }
    }
}

/** One chair, turned to face the table, with its person upright in the exact middle. [turn] is clockwise
 *  from the head of the table, in degrees. */
@Composable
internal fun CrewChairPicture(chair: CrewChair, size: Dp, turn: Double, modifier: Modifier = Modifier, showsFace: Boolean = true) {
    val ground = currentGround()
    Box(modifier.size(size), contentAlignment = Alignment.Center) {
        Canvas(Modifier.size(size)) { drawChair(chair, ground, turn.toFloat(), showsFace) }
        if (showsFace && (chair.stands == CrewChair.Stands.UP || chair.stands == CrewChair.Stands.BACK)) {
            CrewFace(
                chair.initial, chair.avatarUrl, chair.slot, size * 0.52f,
                Modifier.alpha(if (chair.stands == CrewChair.Stands.BACK) 0.72f else 1f),
            )
        }
    }
}

// MARK: - The table

/** Where everything stands round a table, in shares of its width: apps/web/src/crews/tableLayout.ts. A
 *  small table is a mark: bigger chairs, and no faces. */
internal data class CrewTableShape(val people: Int, val isMark: Boolean) {
    private val many = people > 7

    /** The top's radius. */
    val top: Float = if (isMark) (if (many) 0.35f else 0.33f) else (if (many) 0.3f else 0.285f)

    /** A chair's width. */
    val chair: Float = if (isMark) (if (many) 0.145f else 0.2f) else (if (many) 0.112f else 0.132f)

    /** How far a chair's middle stands from the table's. */
    fun reach(stands: CrewChair.Stands): Float = top + chair * when (stands) {
        CrewChair.Stands.UP -> if (isMark) 0.2f else 0.42f
        CrewChair.Stands.BACK, CrewChair.Stands.ASKED -> if (isMark) 0.4f else 0.74f
        CrewChair.Stands.YOURS -> if (isMark) 0.72f else 0.92f
    }

    /** How far out from its chair's middle a name this wide stands, so that it is beside the top and never on it. A smaller
     *  table brings its chairs in, and a name keeps its size. [edge] is where the name begins, down from the middle, and [x]
     *  its chair's middle across. */
    fun clear(name: Float, x: Float, edge: Float, size: Float): Float {
        val radius = top * size
        // At the head and the foot it is past the top already.
        if (abs(edge) >= radius) return 0f
        return max(0f, sqrt(radius * radius - edge * edge) + 4 + name / 2 - abs(x))
    }
}

/** The widest a name beside the table is, in the phone's points, and one at the head or the foot. */
internal const val BESIDE = 80f
private const val AT_AN_END = 92f

/** What a press on a chair does, and what the press is called. */
internal class ChairPress(val label: String, val act: () -> Unit)

/** The picture. It is decoration unless a press or a menu makes something of its chairs: the words beside
 *  the picture say the rest. [you] sits at the foot, null for somebody looking in. */
@Composable
internal fun CrewTable(
    chairs: List<CrewChair>,
    you: String?,
    size: Dp,
    modifier: Modifier = Modifier,
    isMark: Boolean = false,
    showsNames: Boolean = false,
    press: ((CrewChair) -> ChairPress?)? = null,
    menuLabel: ((CrewChair) -> String)? = null,
    menu: (@Composable ColumnScope.(CrewChair, () -> Unit) -> Unit)? = null,
    middle: @Composable BoxScope.() -> Unit = {},
) {
    val ground = currentGround()
    val reduceMotion = rememberReduceMotion()
    val shape = CrewTableShape(chairs.size, isMark)
    val placed = remember(chairs, you) {
        val byId = chairs.associateBy { it.id }
        tableSeats(chairs.map { it.id }, you).mapNotNull { seat -> byId[seat.userId]?.let { it to seat.angle } }
    }
    val headroom = if (!showsNames) 0.dp else if (chairs.any { it.isLongNamed }) 40.dp else 24.dp
    Box(modifier.padding(top = headroom, bottom = if (showsNames) 28.dp else 0.dp).size(size), contentAlignment = Alignment.Center) {
        for ((chair, angle) in placed) {
            key(chair.id) {
                val far by animateDpAsState(size * shape.reach(chair.stands), crewSettle(reduceMotion), label = "chair")
                val turn = angle * PI / 180
                val at = Modifier.offset {
                    IntOffset((sin(turn) * far.toPx()).roundToInt(), (-cos(turn) * far.toPx()).roundToInt())
                }
                SeatedChair(chair, size * shape.chair, angle, !isMark, at, press?.invoke(chair), menuLabel?.invoke(chair), menu)
            }
        }
        Box(
            Modifier
                .size(size * shape.top * 2)
                .shadow(if (isMark) 3.dp else 8.dp, CircleShape, clip = false)
                .background(
                    Brush.radialGradient(
                        listOf(CrewColors.tableLit(ground), CrewColors.tableTurned(ground)),
                        center = with(LocalDensity.current) { Offset(size.toPx() * shape.top * 0.68f, size.toPx() * shape.top * 0.52f) },
                        radius = with(LocalDensity.current) { size.toPx() * 0.55f },
                    ),
                    CircleShape,
                )
                .border(1.dp, CrewColors.tableEdge(ground), CircleShape),
            contentAlignment = Alignment.Center,
            content = middle,
        )
        // Every name in the picture is also in words on the page, at the reader's own size.
        if (showsNames) CappedText(1.15f) { for ((chair, angle) in placed) key(chair.id) { ChairName(chair, angle, shape, size, ground) } }
    }
}

@Composable
private fun SeatedChair(
    chair: CrewChair,
    size: Dp,
    angle: Double,
    showsFace: Boolean,
    at: Modifier,
    press: ChairPress?,
    menuLabel: String?,
    menu: (@Composable ColumnScope.(CrewChair, () -> Unit) -> Unit)?,
) {
    if (menu == null && press == null) return CrewChairPicture(chair, size, angle, at.clearAndSetSemantics {}, showsFace)
    var open by remember { mutableStateOf(false) }
    val label = press?.label ?: menuLabel.orEmpty()
    Box(at, contentAlignment = Alignment.Center) {
        Box(
            Modifier
                .sizeIn(minWidth = 48.dp, minHeight = 48.dp)
                .clip(CircleShape)
                .clickable(role = Role.Button) { if (press != null) press.act() else open = true }
                .semantics { contentDescription = label },
            contentAlignment = Alignment.Center,
        ) {
            CrewChairPicture(chair, size, angle, showsFace = showsFace)
        }
        if (menu != null) DropdownMenu(open, onDismissRequest = { open = false }) { menu(chair) { open = false } }
    }
}

/** Over its chair at the head of the table, under it everywhere else, and centred on the chair. */
@Composable
private fun ChairName(chair: CrewChair, angle: Double, shape: CrewTableShape, size: Dp, ground: GridGround) {
    val far = shape.reach(chair.stands)
    val turn = angle * PI / 180
    val y = -cos(turn).toFloat() * far
    val isBelow = y >= -0.06f
    val edge = size * (y + (if (isBelow) 1 else -1) * shape.chair * 0.62f)
    val height = 60.dp
    val x = size * (sin(turn).toFloat() * far)
    val most = if (abs(sin(turn)) > 0.5) BESIDE else AT_AN_END
    Column(
        Modifier
            .layout { measurable, _ ->
                // By the width it comes to: a short name stays under its chair.
                val name = measurable.measure(Constraints(maxWidth = most.dp.roundToPx(), minHeight = height.roundToPx(), maxHeight = height.roundToPx()))
                val clear = shape.clear(name.width.toDp().value, x.value, edge.value, size.value).dp
                layout(name.width, name.height) {
                    name.place((if (x < 0.dp) x - clear else x + clear).roundToPx(), (edge + (if (isBelow) height / 2 else -height / 2)).roundToPx())
                }
            }
            .clearAndSetSemantics {},
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = if (isBelow) Arrangement.Top else Arrangement.Bottom,
    ) {
        Text(
            chair.name, fontSize = 13.sp, lineHeight = 16.sp, letterSpacing = 0.sp, fontWeight = FontWeight.SemiBold, color = ground.tokens.ink.toColor(),
            maxLines = 2, overflow = TextOverflow.Ellipsis, textAlign = TextAlign.Center,
        )
        chair.note?.let {
            Text(it, fontSize = 11.sp, lineHeight = 13.sp, letterSpacing = 0.sp, color = CrewColors.quiet(ground), maxLines = 1, textAlign = TextAlign.Center)
        }
    }
}

/** A crew at the size of a card's picture, with the puzzle in progress on the table, or whoever is making one. */
@Composable
internal fun CrewMark(
    chairs: List<CrewChair>, you: String?, size: Dp, modifier: Modifier = Modifier, face: CrewPuzzleFace? = null, isMaking: Boolean = false,
) {
    CrewTable(chairs, you, size, modifier.clearAndSetSemantics {}, isMark = true) {
        if (isMaking) CrewMakingMark(size * 0.46f)
        if (face != null) CrewPuzzlePicture(face, size * 0.36f)
    }
}

/** Whoever makes a crew's puzzles, standing still: a card is not where to watch the work. */
@Composable
internal fun CrewMakingMark(height: Dp) = SlopMascot(SlopPose.CARRY, Modifier.height(height), isAwake = false)

/** A puzzle's pattern of black squares (INV-6: nothing else of the puzzle is known here). */
@Composable
internal fun CrewPuzzlePicture(face: CrewPuzzleFace, size: Dp, modifier: Modifier = Modifier) {
    val ground = currentGround()
    Silhouette(
        face.mask, face.rows, face.cols, ground, modifier.clearAndSetSemantics {}.size(size),
        shape = androidx.compose.foundation.shape.RoundedCornerShape(size * 0.08f),
    )
}
