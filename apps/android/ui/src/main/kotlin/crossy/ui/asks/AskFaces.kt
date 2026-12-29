// The faces of an ask: whoever asked, on the clue (design/solve/ASKING.md A11, A12), and whoever can be asked. A
// person comes before a word here, in their own colour, and nobody is drawn fainter than anybody else.

package crossy.ui.asks

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.zIndex
import crossy.ui.FlareClue
import crossy.ui.GridGround
import crossy.ui.RosterAvatars
import crossy.ui.RosterMember
import crossy.ui.RosterPuck
import crossy.ui.copy.Copy
import crossy.ui.crews.CrewColors
import crossy.ui.fixedSp
import crossy.ui.toColor
import crossy.ui.withTabularNumerals

@Composable
internal fun AskFace(person: RosterMember, size: Dp, ground: GridGround, avatars: RosterAvatars, modifier: Modifier = Modifier) = RosterPuck(
    person.userId, person.displayName, ground, size, modifier, wireColor = person.wireColor, avatar = avatars.bitmap(person.avatarUrl),
)

/** Up to three faces leaning on each other, the latest in front, and then a number. */
@Composable
internal fun AskFaces(mark: AskMark, size: Dp, ground: GridGround, avatars: RosterAvatars, modifier: Modifier = Modifier) {
    Row(
        modifier.clearAndSetSemantics {},
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        Row(horizontalArrangement = Arrangement.spacedBy(size * -0.32f)) {
            mark.shown.forEachIndexed { i, person -> AskFace(person, size, ground, avatars, Modifier.zIndex(-i.toFloat())) }
        }
        if (mark.more > 0) {
            Text(
                Copy.room.overflow(count = mark.more), color = CrewColors.quiet(ground), fontSize = fixedSp(size.value * 0.55f),
                fontWeight = FontWeight.SemiBold, style = TextStyle.Default.withTabularNumerals(),
            )
        }
    }
}

/** On the clue's row in the list, under its words: the face, and who it is. */
@Composable
internal fun AskRowNote(mark: AskMark, ground: GridGround, avatars: RosterAvatars) {
    Row(
        Modifier.padding(top = 6.dp).clearAndSetSemantics {},
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        AskFaces(mark, 20.dp, ground, avatars)
        Text(Copy.asking.tag(names = mark.names), color = CrewColors.quiet(ground), fontSize = 13.sp, lineHeight = 17.sp, fontWeight = FontWeight.Medium)
    }
}

/** On the clue bar: whoever asked leans on its top edge, clear of the clue's words. */
@Composable
internal fun AskBarMark(mark: AskMark, clue: FlareClue, ground: GridGround, avatars: RosterAvatars, modifier: Modifier = Modifier) {
    val spoken = Copy.asking.asked(names = mark.names, label = clue.label)
    AskFaces(
        mark, BAR_FACE, ground, avatars,
        modifier.clearAndSetSemantics { contentDescription = spoken }
            // The number needs paper of its own over the board.
            .then(if (mark.more > 0) Modifier.shadow(2.dp, CircleShape).background(ground.tokens.canvas.toColor(), CircleShape).padding(end = 8.dp) else Modifier),
    )
}

internal val BAR_FACE = 24.dp
