// SLOP NEWS in the waiting room: a red strip under the line that is true, with one whole headline at a time. How
// the news is dealt is SlopNews (:slop). It is art: a screen reader hears none of it, it never moves for somebody
// who wants less motion, and it goes with the rest of the art before the solving starts.

package crossy.ui.slop

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.EnterTransition
import androidx.compose.animation.ExitTransition
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.tween
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.SemanticsPropertyKey
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.text.PlatformTextStyle
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.style.LineHeightStyle
import androidx.compose.ui.text.style.TextGeometricTransform
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import crossy.slop.SlopDeal
import crossy.slop.SlopNews
import crossy.slop.SlopSuit
import crossy.ui.currentGround
import crossy.ui.toColor
import kotlinx.coroutines.delay

internal object SlopNewsSizes {
    /** The strip follows the reader's text size a little and no further: its band is all the room there is. */
    private fun scale(fontScale: Float) = fontScale.coerceIn(1f, 1.3f)
    fun tall(fontScale: Float): Float = 30 * scale(fontScale)
    fun letters(fontScale: Float): Float = 19 * scale(fontScale)

    /** The largest a headline can be on one row that is [room] wide. [wide]: how wide it is at [letters]. */
    fun fitted(letters: Float, wide: Float, room: Float): Float = if (wide <= room) letters else letters * room / wide * 0.99f

    /** Beside a headline, on each side. */
    const val SIDE = 9f
}

private val newsRed = Color(0xffb0061e)
private val newsGold = Color(0xffffd84d)

/** The name leans, and the face has no italic of its own. */
private val newsLean = TextGeometricTransform(skewX = -0.2f)

/** What stands on the strip, for tests alone: no screen reader is told of it. */
internal val SlopNewsShown = SemanticsPropertyKey<String>("SlopNewsShown")

/** [step]: the step the line is at. [isAwake]: somebody can see it. */
@Composable
internal fun SlopNewsStrip(step: SlopSuit, askId: String, isStill: Boolean, isAwake: Boolean, modifier: Modifier = Modifier) {
    val lines = remember(step, askId) { SlopNews.of(step, SlopDeal.seed(askId)) }
    var n by remember(step, askId) { mutableIntStateOf(0) }
    // Once the puzzle is ready there is a second left, and the story's end stands alone.
    val goes = isAwake && !isStill && step != SlopSuit.READY
    LaunchedEffect(goes, step, askId) {
        while (goes) {
            delay(SlopNews.MILLISECONDS)
            n += 1
        }
    }
    val line = lines[n % lines.size]
    val density = LocalDensity.current
    val type = rememberSlopType()
    val saira = remember(type) { FontFamily(type.saira) }
    val scale = density.fontScale
    val letters = SlopNewsSizes.letters(scale)
    Row(
        modifier.height(SlopNewsSizes.tall(scale).dp).background(newsRed).clearAndSetSemantics { this[SlopNewsShown] = line },
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(Modifier.fillMaxHeight().background(Color.White).padding(horizontal = 11.dp), Alignment.Center) {
            val small = with(density) { (letters * 0.72f).dp.toSp() }
            Text(
                "SLOP\nNEWS", color = newsRed, softWrap = false,
                style = newsType(saira).copy(fontSize = small, lineHeight = small * 0.86f, textGeometricTransform = newsLean),
            )
        }
        Box(
            Modifier.weight(1f).fillMaxHeight().clipToBounds().drawBehind { drawRect(newsGold, size = Size(size.width, 2.dp.toPx())) },
        ) {
            AnimatedContent(
                line,
                transitionSpec = {
                    if (isStill) EnterTransition.None togetherWith ExitTransition.None
                    else slideInVertically(tween(ROLL_MS, easing = ROLL)) { it } togetherWith slideOutVertically(tween(ROLL_MS, easing = ROLL)) { -it }
                },
                label = "news",
            ) { SlopHeadline(it, letters, saira) }
        }
    }
}

/** One goes as fast as the next comes, so the two are never over each other. */
private const val ROLL_MS = 300
private val ROLL = CubicBezierEasing(0.22f, 1f, 0.36f, 1f)

/** Whole and on one row: a long one is a little smaller. */
@Composable
private fun SlopHeadline(line: String, letters: Float, saira: FontFamily) {
    val density = LocalDensity.current
    val type = rememberSlopType()
    BoxWithConstraints(Modifier.fillMaxSize().padding(start = SlopNewsSizes.SIDE.dp, end = SlopNewsSizes.SIDE.dp, top = 2.dp), Alignment.CenterStart) {
        val size = SlopNewsSizes.fitted(letters, type.headline(line) * letters, maxWidth.value)
        Text(SlopPoster.capitals(line), color = Color.White, softWrap = false, maxLines = 1, style = newsType(saira).copy(fontSize = with(density) { size.dp.toSp() }))
    }
}

private fun newsType(saira: FontFamily) = TextStyle(
    fontFamily = saira, platformStyle = PlatformTextStyle(includeFontPadding = false),
    lineHeightStyle = LineHeightStyle(LineHeightStyle.Alignment.Center, LineHeightStyle.Trim.None),
)

/** One headline, for Puzzles: the story's chapter for the step a puzzle is at. */
@Composable
internal fun SlopNewsLine(news: String, modifier: Modifier = Modifier) {
    val ground = currentGround()
    val type = rememberSlopType()
    val saira = remember(type) { FontFamily(type.saira) }
    Text(
        buildAnnotatedString {
            withStyle(SpanStyle(color = if (ground.isDark) Color(0xffff6a74) else newsRed, textGeometricTransform = newsLean)) { append("SLOP NEWS") }
            append("  ${SlopPoster.capitals(news)}")
        },
        modifier, color = ground.tokens.ink.toColor(), style = newsType(saira).copy(fontSize = 15.sp, lineHeight = 17.sp),
    )
}
