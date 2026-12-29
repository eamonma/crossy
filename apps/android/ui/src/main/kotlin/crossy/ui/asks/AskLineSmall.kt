// The line that says somebody asked, once the reader has gone on typing (design/solve/ASKING.md A25): whoever asked
// over the clue's tag, on a tile at the end of the clue bar. The bar's words keep clear of it, so it covers no letter,
// no clue and no key.

package crossy.ui.asks

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.role
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import crossy.ui.ClueSlotType
import crossy.ui.FlareClue
import crossy.ui.GridGround
import crossy.ui.RosterAvatars
import crossy.ui.SLOT_CORNER_RADIUS
import crossy.ui.SlotTypeScale
import crossy.ui.copy.Copy
import crossy.ui.crews.CrewColors
import crossy.ui.directionCode
import crossy.ui.fixedSp
import crossy.ui.toColor
import crossy.ui.withTabularNumerals

/** The line as the clue bar has it, small, and what opens it again. */
class AskTile(val showing: AskLine.Showing, val more: Int, val onOpen: () -> Unit) {
    internal companion object {
        val INSET = 5.dp
        val GAP = 8.dp
        val FACE = 20.dp

        /** A finger. */
        val NARROWEST = 48.dp
    }
}

private val FlareClue.tag: String get() = Copy.solve.clueTag(number = number, direction = directionCode(isAcross))

@Composable
private fun tagStyle(type: SlotTypeScale): TextStyle =
    TextStyle(fontSize = fixedSp(type.tag), fontWeight = FontWeight.SemiBold, letterSpacing = fixedSp(type.tag * ClueSlotType.LABEL_TRACKING_EM)).withTabularNumerals()

/** As wide as its faces or its tag, whichever is more, and a finger at least. */
@Composable
internal fun AskTile.width(type: SlotTypeScale): Dp {
    val measurer = rememberTextMeasurer()
    val density = LocalDensity.current
    val style = tagStyle(type)
    fun wide(text: String) = with(density) { measurer.measure(text, style).size.width.toDp() }
    val mark = AskMark(showing.people)
    val faces = AskTile.FACE * (1 + (mark.shown.size - 1) * 0.68f) + if (mark.more > 0) wide(Copy.room.overflow(count = mark.more)) + 4.dp else 0.dp
    val words = wide(showing.clue.tag) + if (more > 0) wide(Copy.room.overflow(count = more)) + 4.dp else 0.dp
    return maxOf(AskTile.NARROWEST, maxOf(faces, words) + 14.dp)
}

@Composable
internal fun AskLineSmall(tile: AskTile, ground: GridGround, type: SlotTypeScale, avatars: RosterAvatars, width: Dp, height: Dp, modifier: Modifier = Modifier) {
    val mark = AskMark(tile.showing.people)
    val spoken = Copy.asking.asked(names = mark.names, label = tile.showing.clue.label)
    val style = tagStyle(type)
    Column(
        modifier.clearAndSetSemantics {
            contentDescription = spoken
            role = Role.Button
            onClick { tile.onOpen(); true }
        }
            .size(width, height).clip(RoundedCornerShape(SLOT_CORNER_RADIUS.dp - AskTile.INSET))
            .background(ground.tokens.ink.toColor().copy(alpha = if (ground.isDark) 0.14f else 0.08f))
            .clickable(onClick = tile.onOpen),
        horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(2.dp, Alignment.CenterVertically),
    ) {
        AskFaces(mark, AskTile.FACE, ground, avatars)
        Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
            Text(tile.showing.clue.tag, color = ground.tokens.ink.toColor(), style = style, maxLines = 1, softWrap = false)
            if (tile.more > 0) Text(Copy.room.overflow(count = tile.more), color = CrewColors.quiet(ground), style = style, maxLines = 1, softWrap = false)
        }
    }
}
