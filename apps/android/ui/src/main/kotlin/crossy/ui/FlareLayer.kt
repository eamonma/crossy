// What is drawn of somebody else's call (RoomFlare.kt), from its owner and who the callers are: the line that says who
// is here (FlareLine.kt), in the room's own bar, and the marks the board draws (FlarePaint.kt).

package crossy.ui

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.MutableTransitionState
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.isTraversalGroup
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.traversalIndex
import crossy.design.RGBColor
import crossy.protocol.DisplayName
import crossy.protocol.Participant

private fun callerColour(userId: String, people: List<Participant>, ground: GridGround): RGBColor =
    ground.rosterColor(puckIdentity(userId, people.firstOrNull { it.userId == userId }?.color))

/** A call on the board (F8): the word washed in the newest caller's colour, and each caller's square solid with their
 *  initial, in the colours their pucks have. */
internal fun flareOnBoard(shown: ShownFlare, people: List<Participant>, ground: GridGround) = BoardFlare(
    word = shown.clue.cells.toSet(),
    wash = callerColour(shown.newest.userId, people, ground),
    squares = shown.callers.associate { caller ->
        val name = people.firstOrNull { it.userId == caller.userId }?.displayName ?: ""
        caller.cell to FlareSquare(FlarePaint.solid(callerColour(caller.userId, people, ground), ground), DisplayName.initialOf(name))
    },
)

/** The line (F11, F12). A dismiss, and the end of the game, take it away at once; by itself it fades with the marks. It
 *  leads nowhere where the reader is on that word already. */
@Composable
internal fun FlareLayer(
    flare: RoomFlare, people: List<Participant>, cursor: GridSelection, ground: GridGround, avatars: RosterAvatars, reduceMotion: Boolean, modifier: Modifier = Modifier,
) {
    val shown = flare.shown ?: return
    // It comes with a fade, so it is not there in the first frame.
    val isUp = remember { MutableTransitionState(false) }.apply { targetState = flare.isLineUp }
    AnimatedVisibility(
        isUp,
        // Read after the clue slot and before the keys (F18).
        modifier.semantics {
            isTraversalGroup = true
            traversalIndex = 1f
        },
        enter = fadeIn(tween((FlareClock.fadeIn(reduceMotion) * 1000).toInt())),
        exit = fadeOut(tween((FlareClock.fadeOut(reduceMotion) * 1000).toInt())),
    ) {
        val words = FlareWords(shown.callers, shown.clue, flare::nameOf)
        val back = flare.wayBack?.let(flare::clueBy)?.let { FlareWords.back(it) }
        val isThere = flare.clueAt(cursor)?.let { it.number == shown.clue.number && it.isAcross == shown.clue.isAcross } ?: false
        FlareLine(
            FlareLineContent(
                people = shown.callers.reversed().map { caller ->
                    val person = people.firstOrNull { it.userId == caller.userId }
                    FlareLinePerson(caller.userId, DisplayName.initialOf(person?.displayName ?: ""), callerColour(caller.userId, people, ground), person?.avatarUrl)
                },
                here = words.here, tag = words.tag, clue = shown.clue.prose, wash = callerColour(shown.newest.userId, people, ground),
                goTo = if (isThere || back != null) null else words.goTo, back = back,
            ),
            ground, avatars, onGo = flare::go, onBack = flare::goBack, onDismiss = flare::dismiss, Modifier.fillMaxSize(),
        )
    }
}
