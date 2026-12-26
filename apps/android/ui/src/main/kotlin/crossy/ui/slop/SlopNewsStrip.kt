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
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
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
import kotlin.math.min
import kotlin.math.roundToInt
import kotlinx.coroutines.delay

/** How large the strip is on a screen this many dp wide. Its letters do not grow with the reader's text: the line
 *  that is true does, and has the room. */
internal class SlopNewsSizes(private val screen: Float) {
    val tall: Float = (screen * 0.077f).roundToInt().toFloat().coerceIn(26f, 34f)

    /** The largest a headline is set. */
    val letters: Float get() = tall * 0.62f

    /** The white tag with the name. */
    val tag: Float get() = tall * 1.65f

    /** What a headline has of the strip, from edge to edge. */
    val room: Float get() = screen - tag - 2 * SIDE

    /** Whole and on one row, however narrow the phone: a long one is a little smaller. [ems]: how wide it is. */
    fun fitted(ems: Float): Float = min(letters, room / ems * 0.99f)

    companion object {
        /** Beside a headline, on each side. */
        const val SIDE = 9f
    }
}

private val newsRed = Color(0xffb0061e)
private val newsGold = Color(0xffffd84d)

/** The name leans, and the face has no italic of its own. */
private val newsLean = TextGeometricTransform(skewX = -0.2f)

/** What stands on the strip, for tests alone: no screen reader is told of it. */
internal val SlopNewsShown = SemanticsPropertyKey<String>("SlopNewsShown")

/** [step]: the step the line is at. [isAwake]: somebody can see it. */
@Composable
internal fun SlopNewsStrip(step: SlopSuit, askId: String, sizes: SlopNewsSizes, isStill: Boolean, isAwake: Boolean, modifier: Modifier = Modifier) {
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
    Row(
        modifier.height(sizes.tall.dp).background(newsRed).clearAndSetSemantics { this[SlopNewsShown] = line },
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(Modifier.width(sizes.tag.dp).fillMaxHeight().background(Color.White), Alignment.Center) {
            val small = with(density) { (sizes.tall * 0.46f).dp.toSp() }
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
            ) { SlopHeadline(it, sizes, saira) }
        }
    }
}

/** One goes as fast as the next comes, so the two are never over each other. */
private const val ROLL_MS = 300
private val ROLL = CubicBezierEasing(0.22f, 1f, 0.36f, 1f)

/** Whole and on one row: a long one is a little smaller. */
@Composable
private fun SlopHeadline(line: String, sizes: SlopNewsSizes, saira: FontFamily) {
    val density = LocalDensity.current
    val type = rememberSlopType()
    Box(Modifier.fillMaxSize().padding(start = SlopNewsSizes.SIDE.dp, end = SlopNewsSizes.SIDE.dp, top = 2.dp), Alignment.CenterStart) {
        val size = sizes.fitted(type.headline(line))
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
