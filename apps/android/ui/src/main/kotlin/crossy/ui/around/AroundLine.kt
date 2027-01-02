// Whoever is pressed round the board, in the clue's place: who they are, their colour and how many squares are theirs,
// with Go to, and Remove for the host. Your own says your colour, or why there is none to change to. The clue comes
// back under it as they are let go of.

package crossy.ui.around

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.sizeIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import crossy.ui.GridGround
import crossy.ui.RosterAvatars
import crossy.ui.RosterList
import crossy.ui.RosterMember
import crossy.ui.RosterPuck
import crossy.ui.SLOT_CORNER_RADIUS
import crossy.ui.SlotTypeScale
import crossy.ui.copy.Copy
import crossy.ui.crews.CrewColors
import crossy.ui.fixedLine
import crossy.ui.fixedSp
import crossy.ui.toColor

/** What the line says under a person's name. [isToCome] is somebody of the crew who has not come into the room, and
 *  [yours] what is said of the reader's own colour. */
internal fun aroundFacts(person: RosterMember, isSelf: Boolean, isToCome: Boolean, squares: Int, yours: String): String = if (isSelf) yours else listOfNotNull(
    if (isToCome) Copy.room.around.toCome else RosterList.stateWord(person), ColourWords.title(person.slot), if (squares > 0) Copy.room.around.squares(count = squares) else null,
).joinToString("  ")

internal fun aroundTitle(person: RosterMember, isSelf: Boolean): String =
    if (isSelf) Copy.room.around.yourColour else RosterList.displayName(person)

@Composable
internal fun AroundLine(
    person: RosterMember,
    isSelf: Boolean,
    isToCome: Boolean,
    squares: Int,
    yours: String,
    ground: GridGround,
    avatars: RosterAvatars,
    type: SlotTypeScale,
    modifier: Modifier = Modifier,
    /** Null where they have no square to go to. */
    goTo: (() -> Unit)?,
    /** The host's, and nobody else's. */
    remove: (() -> Unit)?,
    /** For somebody watching who can come in. */
    joinIn: (() -> Unit)?,
) {
    val shape = RoundedCornerShape(SLOT_CORNER_RADIUS.dp)
    Row(
        modifier.fillMaxSize().clip(shape).background(ground.tokens.cell.toColor()).border(1.dp, ground.tokens.gridLine.toColor(), shape)
            .padding(start = 12.dp, end = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        RosterPuck(person.userId, person.displayName, ground, 34.dp, wireColor = person.wireColor, avatar = avatars.bitmap(person.avatarUrl))
        // The slot's own type, which grows with the reader's text as the clue does.
        Column(Modifier.weight(1f).semantics(mergeDescendants = true) {}) {
            Text(
                aroundTitle(person, isSelf),
                color = ground.tokens.ink.toColor(), fontSize = fixedSp(type.clue), lineHeight = fixedLine(type.clue, type.clueLine),
                fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis,
            )
            Text(
                aroundFacts(person, isSelf, isToCome, squares, yours),
                color = CrewColors.quiet(ground), fontSize = fixedSp(type.tag), lineHeight = fixedLine(type.tag, type.tag * 1.25f),
                fontWeight = FontWeight.Medium, maxLines = 2, overflow = TextOverflow.Ellipsis,
            )
        }
        goTo?.let { LineButton(Copy.room.roster.goTo, ground, type, it) }
        remove?.let { LineButton(Copy.room.roster.remove.action, ground, type, it) }
        joinIn?.let { LineButton(Copy.room.spectator.joinIn, ground, type, it) }
    }
}

@Composable
private fun LineButton(title: String, ground: GridGround, type: SlotTypeScale, onClick: () -> Unit) {
    val ink = ground.tokens.ink.toColor()
    Box(
        Modifier.clip(CircleShape).clickable(role = Role.Button, onClick = onClick).sizeIn(minWidth = 48.dp, minHeight = 48.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            title, color = ink, fontSize = fixedSp(minOf(type.tag + 2, 18f)), fontWeight = FontWeight.SemiBold, maxLines = 1, softWrap = false,
            modifier = Modifier.clip(CircleShape).background(ink.copy(alpha = 0.08f)).padding(horizontal = 12.dp, vertical = 8.dp),
        )
    }
}
