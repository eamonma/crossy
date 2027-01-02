// Words in a place that cannot grow: as large as they are elsewhere, and smaller only where they would be cut.

package crossy.ui.inplace

import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.material3.LocalTextStyle
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.TextMeasurer
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.em

/** A sentence with a whole name in it is never cut. [least]: how small its letters may get for that, as a part of their own size. */
@Composable
internal fun FittedWords(text: String, style: TextStyle, color: Color, modifier: Modifier = Modifier, least: Float = 0.5f) {
    val measurer = rememberTextMeasurer()
    val whole = LocalTextStyle.current.merge(style)
    BoxWithConstraints(modifier) {
        val density = LocalDensity.current
        val fitted = remember(text, whole, constraints, density, least) { measurer.fitted(text, whole, constraints, least) }
        Text(text, color = color, style = fitted)
    }
}

private fun TextMeasurer.fitted(text: String, style: TextStyle, room: Constraints, least: Float): TextStyle {
    val widest = room.copy(minWidth = 0, minHeight = 0, maxHeight = Constraints.Infinity)
    var size = 1f
    while (true) {
        val next = if (size == 1f) style else style.copy(fontSize = style.fontSize * size, lineHeight = 1.22.em)
        val laid = measure(text, next, constraints = widest)
        // A word cut in two is not whole either.
        val isWhole = laid.size.height <= room.maxHeight && (0 until laid.lineCount - 1).none { line -> text[laid.getLineEnd(line) - 1].isLetter() && text[laid.getLineEnd(line)].isLetter() }
        if (isWhole || size <= least) return next
        size -= 0.05f
    }
}
