package crossy.ui

import androidx.compose.material3.LocalTextStyle
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.em

/** [style], smaller where these words would not fit in [room]: words on a bar that cannot grow, at the
 *  largest text. [across] adds up their widths, or takes the widest of words that have a room each. */
@Composable
internal fun fittedStyle(words: List<String>, style: TextStyle, room: Dp, across: (List<Int>) -> Int = List<Int>::sum): TextStyle {
    val measurer = rememberTextMeasurer()
    val density = LocalDensity.current
    // What a Text would draw them in.
    val whole = LocalTextStyle.current.merge(style)
    return remember(words, whole, room, density) {
        with(density) {
            // A word's width is rounded up to a pixel.
            val fits = room.toPx() - words.size
            val wide = across(words.map { measurer.measure(it, whole, softWrap = false, maxLines = 1).size.width })
            if (wide <= fits) whole else whole.copy(fontSize = (whole.fontSize.toPx() * fits / wide).toSp(), lineHeight = 1.3.em, letterSpacing = 0.em)
        }
    }
}
