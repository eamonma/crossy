// The vote for whoever has the letters (VoteLayer.kt): the two keys, small, at the end of the clue bar. The twin of iOS
// VotePair.

package crossy.ui.vote

import androidx.compose.animation.core.Animatable
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.key
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.unit.dp
import crossy.ui.GridGround
import crossy.ui.RosterAvatars
import crossy.ui.SLOT_CORNER_RADIUS
import crossy.ui.asks.AskFace
import crossy.ui.copy.Copy
import crossy.ui.puckIdentity
import crossy.ui.toColor

internal object VotePairSize {
    val WIDTH = 64.dp

    /** What the bar keeps clear for it. */
    val ROOM = WIDTH + 6.dp
}

/** With the reader's own face between them while they have an answer to give, and with everybody's colour on their side
 *  after it. [onAnswer]: both answers by name, for a screen reader. Null once given. */
@Composable
internal fun VotePair(
    people: List<Voter>, ground: GridGround, avatars: RosterAvatars, showsSides: Boolean, reduceMotion: Boolean, question: String, onOpen: () -> Unit, onAnswer: ((Boolean) -> Unit)?,
    modifier: Modifier = Modifier,
) {
    val ink = ground.tokens.ink.toColor()
    val waits = people.firstOrNull { it.isMe && !it.ballot.hasVoted }
    val sides = VoteWords.sides(people, showsSides)
    Box(
        modifier.width(VotePairSize.WIDTH).clip(RoundedCornerShape(SLOT_CORNER_RADIUS.dp - 5.dp)).background(ink.copy(alpha = if (ground.isDark) 0.14f else 0.08f))
            .clickable(role = Role.Button, onClickLabel = Copy.check.vote.pairHint, onClick = onOpen)
            .semantics(mergeDescendants = true) {
                contentDescription = question
                sides?.let { stateDescription = it }
                if (onAnswer != null) {
                    customActions = listOf(
                        CustomAccessibilityAction(Copy.check.vote.checkIt) { onAnswer(true); true },
                        CustomAccessibilityAction(Copy.check.vote.keepSolving) { onAnswer(false); true },
                    )
                }
            }
            .padding(4.dp),
        contentAlignment = Alignment.Center,
    ) {
        Row(Modifier.fillMaxSize(), horizontalArrangement = Arrangement.spacedBy(3.dp)) {
            for (ballot in listOf(ElectorBallot.REJECTED, ElectorBallot.APPROVED)) {
                Side(if (showsSides) people.filter { it.ballot == ballot } else emptyList(), ground, reduceMotion, Modifier.weight(1f).fillMaxHeight())
            }
        }
        if (waits != null) AskFace(waits.member, 26.dp, ground, avatars)
    }
}

@Composable
private fun Side(here: List<Voter>, ground: GridGround, reduceMotion: Boolean, modifier: Modifier) {
    val shape = RoundedCornerShape(6.dp)
    val dot = if (here.size > 6) 6.dp else 8.dp
    Box(modifier.background(ground.tokens.cell.toColor(), shape).border(1.dp, ground.tokens.ink.toColor().copy(alpha = 0.16f), shape), contentAlignment = Alignment.Center) {
        Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
            for (row in here.chunked(if (here.size > 6) 3 else 2)) {
                Row(horizontalArrangement = Arrangement.spacedBy(2.dp)) {
                    for (one in row) key(one.id) {
                        val come = remember { Animatable(0f) }
                        LaunchedEffect(Unit) { come.animateTo(1f, settling(reduceMotion)) }
                        Box(
                            Modifier.size(dot).graphicsLayer {
                                alpha = come.value.coerceIn(0f, 1f)
                                val s = if (reduceMotion) 1f else come.value
                                scaleX = s
                                scaleY = s
                            }.background(ground.rosterColor(puckIdentity(one.id, one.member.wireColor)).toColor(), CircleShape),
                        )
                    }
                }
            }
        }
    }
}
