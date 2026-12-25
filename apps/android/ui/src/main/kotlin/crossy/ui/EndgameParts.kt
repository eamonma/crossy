// The endgame's small pieces, shared by the play, the list and the word detail: a pick's caption
// with each person's colour dot, a finished word's letters as tiles, the clock digits' style and the
// round controls. Their look is Android's own (ENDGAME-SURFACE.md: arrangement and feel are each
// platform's); what they say comes from the catalog.

package crossy.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.InlineTextContent
import androidx.compose.foundation.text.appendInlineContent
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.scale
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.Placeholder
import androidx.compose.ui.text.PlaceholderVerticalAlign
import androidx.compose.ui.text.TextMeasurer
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import crossy.store.endgame.RenderedPick
import crossy.store.endgame.RowWord
import crossy.store.endgame.SentencePart

/** The log's type: captions in the interface face at medium weight, 17 sp on a phone; times and
 *  counts in tabular digits. */
internal object EndgameType {
    val caption = TextStyle(fontSize = 17.sp, lineHeight = 23.sp, fontWeight = FontWeight.Medium)
    val time = TextStyle(fontSize = 13.sp, fontWeight = FontWeight.Medium).withTabularNumerals()
    val clock = TextStyle(fontSize = 20.sp, fontWeight = FontWeight.SemiBold, letterSpacing = (-0.2).sp).withTabularNumerals()
    val small = TextStyle(fontSize = 12.sp, fontWeight = FontWeight.Medium).withTabularNumerals()
    val tag = TextStyle(fontSize = 12.sp, fontWeight = FontWeight.SemiBold, letterSpacing = 0.4.sp).withTabularNumerals()
}

/** A pick's paragraph: each person's colour dot just before their name, the rest as it reads. A pick
 *  this build cannot say draws nothing: no caption text and no stand-in copy. */
@Composable
internal fun PickCaption(
    pick: RenderedPick,
    people: EndgamePeople,
    color: Color,
    modifier: Modifier = Modifier,
    style: TextStyle = EndgameType.caption,
    maxLines: Int = Int.MAX_VALUE,
) {
    if (!pick.said) return
    val dots = HashMap<String, InlineTextContent>()
    val text: AnnotatedString = buildAnnotatedString {
        pick.parts.forEachIndexed { i, part ->
            when (part) {
                is SentencePart.Text -> append(part.text)
                is SentencePart.Person -> {
                    val id = i.toString()
                    val dotColor = people.colorOf(part.userId).toColor()
                    dots[id] = InlineTextContent(PERSON_DOT) {
                        Box(Modifier.fillMaxSize(), contentAlignment = Alignment.CenterStart) {
                            Box(Modifier.size(7.dp).clip(CircleShape).background(dotColor))
                        }
                    }
                    appendInlineContent(id)
                    append(part.name)
                }
            }
        }
    }
    Text(text, style = style, color = color, inlineContent = dots, modifier = modifier, maxLines = maxLines, overflow = TextOverflow.Ellipsis)
}

/** The room a person's colour dot takes in a pick's paragraph. */
private val PERSON_DOT = Placeholder(0.62.em, 0.62.em, PlaceholderVerticalAlign.TextCenter)

/** How tall a pick's paragraph sets at `style` in `width` pixels, its dots included: what
 *  [PickCaption] draws, measured before it is drawn. */
internal fun pickCaptionHeight(pick: RenderedPick, measurer: TextMeasurer, style: TextStyle, width: Int): Int {
    val dots = ArrayList<AnnotatedString.Range<Placeholder>>()
    val text = buildAnnotatedString {
        for (part in pick.parts) {
            when (part) {
                is SentencePart.Text -> append(part.text)
                is SentencePart.Person -> {
                    dots += AnnotatedString.Range(PERSON_DOT, length, length + 1)
                    append('\uFFFD')
                    append(part.name)
                }
            }
        }
    }
    return measurer.measure(text, style, constraints = Constraints(maxWidth = maxOf(0, width)), placeholders = dots).size.height
}

/** A finished word's letters as small tiles, each washed in its square's owner's colour. It names
 *  nobody: the owner is only a tint. */
@Composable
internal fun WordTiles(word: RowWord, people: EndgamePeople, ground: GridGround, modifier: Modifier = Modifier) {
    val tokens = ground.tokens
    // The tiles grow with the person's text size, so a large font never clips a letter.
    val density = androidx.compose.ui.platform.LocalDensity.current
    val tileW = with(density) { 15.sp.toDp() }
    val tileH = with(density) { 19.sp.toDp() }
    Row(modifier = modifier, horizontalArrangement = Arrangement.spacedBy(2.dp)) {
        for (chip in word.chips) {
            Box(
                modifier = Modifier
                    .size(width = tileW, height = tileH)
                    .clip(RoundedCornerShape(3.dp))
                    .background(ground.board.cell.toColor())
                    .background(people.colorOf(chip.owner).toColor().copy(alpha = Stage.WASH_ALPHA)),
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    chip.letter.take(1),
                    color = tokens.ink.toColor(),
                    fontSize = 11.sp,
                    // One line fills the tile.
                    lineHeight = with(density) { (19.sp.toPx() / 11.sp.toPx()).em },
                    letterSpacing = 0.sp,
                    fontWeight = FontWeight.SemiBold,
                )
            }
        }
    }
}

/** The glyphs of the round controls, drawn so they sit optically centred at any size. */
internal enum class Glyph { PLAY, PAUSE, NEXT, PREVIOUS, BACK, REPLAY }

@Composable
internal fun GlyphIcon(glyph: Glyph, color: Color, modifier: Modifier = Modifier.size(18.dp)) {
    Canvas(modifier) {
        val w = size.width
        val h = size.height
        when (glyph) {
            Glyph.PLAY -> {
                // A soft triangle, nudged right of centre so its mass sits in the middle of the disc.
                val path = Path().apply {
                    moveTo(w * 0.30f, h * 0.18f)
                    lineTo(w * 0.86f, h * 0.50f)
                    lineTo(w * 0.30f, h * 0.82f)
                    close()
                }
                drawPath(path, color)
                drawPath(path, color, style = Stroke(w * 0.10f, join = StrokeJoin.Round))
            }
            Glyph.PAUSE -> {
                val bar = Size(w * 0.20f, h * 0.62f)
                drawRoundRect(color, Offset(w * 0.24f, h * 0.19f), bar, CornerRadius(w * 0.06f))
                drawRoundRect(color, Offset(w * 0.56f, h * 0.19f), bar, CornerRadius(w * 0.06f))
            }
            Glyph.NEXT, Glyph.PREVIOUS -> {
                val flip = glyph == Glyph.PREVIOUS
                fun x(f: Float) = if (flip) w * (1 - f) else w * f
                val path = Path().apply {
                    moveTo(x(0.22f), h * 0.24f)
                    lineTo(x(0.66f), h * 0.50f)
                    lineTo(x(0.22f), h * 0.76f)
                    close()
                }
                drawPath(path, color)
                drawPath(path, color, style = Stroke(w * 0.08f, join = StrokeJoin.Round))
                val barX = if (flip) w * (1 - 0.72f) - w * 0.10f else w * 0.72f
                drawRoundRect(color, Offset(barX, h * 0.24f), Size(w * 0.10f, h * 0.52f), CornerRadius(w * 0.05f))
            }
            Glyph.BACK -> {
                val path = Path().apply {
                    moveTo(w * 0.62f, h * 0.20f)
                    lineTo(w * 0.32f, h * 0.50f)
                    lineTo(w * 0.62f, h * 0.80f)
                }
                drawPath(path, color, style = Stroke(w * 0.12f, join = StrokeJoin.Round, cap = androidx.compose.ui.graphics.StrokeCap.Round))
            }
            Glyph.REPLAY -> {
                drawArc(
                    color, startAngle = -60f, sweepAngle = 290f, useCenter = false,
                    topLeft = Offset(w * 0.18f, h * 0.18f), size = Size(w * 0.64f, h * 0.64f),
                    style = Stroke(w * 0.11f, cap = androidx.compose.ui.graphics.StrokeCap.Round),
                )
                val path = Path().apply {
                    moveTo(w * 0.62f, h * 0.08f)
                    lineTo(w * 0.86f, h * 0.24f)
                    lineTo(w * 0.60f, h * 0.36f)
                    close()
                }
                drawPath(path, color)
            }
        }
    }
}

/**
 * A round control: 48 dp to the touch, a disc that dips on press. `filled` is the primary (the ink
 * disc of play); the rest are quiet, a hairline ring on the ground.
 */
@Composable
internal fun RoundControl(
    glyph: Glyph,
    label: String,
    ground: GridGround,
    modifier: Modifier = Modifier,
    filled: Boolean = false,
    diameter: Dp = 48.dp,
    interaction: MutableInteractionSource = remember { MutableInteractionSource() },
    onClick: () -> Unit,
) {
    val tokens = ground.tokens
    val pressed by interaction.collectIsPressedAsState()
    val disc = if (filled) tokens.ink.toColor() else tokens.cell.toColor()
    val mark = if (filled) tokens.canvas.toColor() else tokens.ink.toColor()
    Box(
        modifier = modifier
            .size(48.dp)
            .semantics {
                contentDescription = label
                role = Role.Button
            }
            .clickable(interactionSource = interaction, indication = null, onClick = onClick),
        contentAlignment = Alignment.Center,
    ) {
        Box(
            modifier = Modifier
                .size(diameter)
                .scale(if (pressed) 0.92f else 1f)
                .clip(CircleShape)
                .background(disc)
                .then(if (filled) Modifier else Modifier.border(1.dp, tokens.gridLine.toColor(), CircleShape)),
            contentAlignment = Alignment.Center,
        ) {
            GlyphIcon(glyph, mark, Modifier.size(diameter * 0.40f))
        }
    }
}
