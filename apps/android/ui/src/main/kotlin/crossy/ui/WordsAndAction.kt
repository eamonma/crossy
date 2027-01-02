// A picture, its words and a button, as a row. The button grows with the text and the phone does not, so where the words would be
// left with too little, the button goes under them.

package crossy.ui

import androidx.compose.foundation.layout.Box
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp

/** [aside] is what puts the whole thing away. It keeps its place at the end of the first line wherever the button is. */
@Composable
internal fun WordsAndAction(
    face: @Composable () -> Unit,
    words: @Composable () -> Unit,
    action: @Composable () -> Unit,
    gap: Dp,
    /** What the words need beside the button, as so many times the size of their [text]. Android enlarges small text more than
     *  large, so this width is never to be given in sp. */
    least: Float,
    text: TextUnit,
    modifier: Modifier = Modifier,
    aside: @Composable () -> Unit = {},
) {
    Layout(contents = listOf(face, { Box { words() } }, { Box { action() } }, aside), modifier) { (faces, lines, actions, asides), room ->
        val (wide, space) = room.maxWidth to gap.roundToPx()
        val loose = Constraints(maxWidth = wide)
        val picture = faces.map { it.measure(loose) }.singleOrNull()
        val away = asides.map { it.measure(loose) }.singleOrNull()
        val from = picture?.let { it.width + space } ?: 0
        val line = wide - from - (away?.width ?: 0)
        val beside = actions.single().maxIntrinsicWidth(Constraints.Infinity) + space
        val isBeside = line - beside >= least * text.toPx()
        val button = actions.single().measure(Constraints(maxWidth = if (isBeside) line else wide - from))
        val said = lines.single().measure(Constraints.fixedWidth(if (isBeside) line - button.width - space else line))
        val first = maxOf(picture?.height ?: 0, said.height, away?.height ?: 0, if (isBeside) button.height else 0)
        layout(wide, if (isBeside) first else first + UNDER.roundToPx() + button.height) {
            fun middle(height: Int) = Alignment.CenterVertically.align(height, first)
            picture?.placeRelative(0, middle(picture.height))
            said.placeRelative(from, middle(said.height))
            if (isBeside) button.placeRelative(from + said.width + space, middle(button.height))
            else button.placeRelative(from, first + UNDER.roundToPx())
            away?.placeRelative(wide - away.width, middle(away.height))
        }
    }
}
private val UNDER = 6.dp
