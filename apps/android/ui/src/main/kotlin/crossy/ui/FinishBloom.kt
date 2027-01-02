// What is drawn of a room's finish (RoomFinish.kt): the board as it blooms, before the finished page has it, and the
// confetti over the whole room.

package crossy.ui

import androidx.compose.foundation.layout.Box
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import crossy.design.AttributionSwitches
import crossy.design.IdentityRoster
import crossy.protocol.Participant
import crossy.protocol.Role
import crossy.store.RenderModel

/** The board until the page stands. Each letter takes the colour of whoever was right first ([owners]), or until that is
 *  known of whoever wrote it. Where there is something to say first, of the titles or by a TV, it turns to bisque
 *  instead and says nobody (ENDGAME.md section 5.9). [board] is the room's own, which wears what it is given. */
@Composable
internal fun FinishBloom(
    finish: RoomFinish, room: RenderModel, roster: List<EndgamePerson>, owners: Map<Int, String>?, letters: Map<Int, String>, geometry: GridGeometry, ground: GridGround,
    reduceMotion: Boolean, modifier: Modifier = Modifier, board: @Composable (MosaicWash?) -> Unit,
) {
    val startedAt = (finish.stage as? FinishStage.Blooms)?.startedAt?.takeIf { AttributionSwitches.completionMosaicEnabled }
    if (startedAt != null && finish.saysNobody) {
        KilnFinish(geometry, ground, remember(roster, ground) { EndgamePeople(roster, ground) }, letters, startedAt, reduceMotion, modifier)
        return
    }
    val wash = remember(room.cells, room.participants, ground, startedAt, owners) {
        startedAt?.let { MosaicWash(GridMosaic.colors(owners ?: sequencedWriters(room.cells), room.participants, ground), it) }
    }
    Box(modifier) { board(wash) }
}

/** It falls between the room and whatever is over it, in the colours of whoever plays, and no touch lands on it. */
@Composable
internal fun FinishConfetti(finish: RoomFinish, people: List<Participant>, ground: GridGround, modifier: Modifier = Modifier) {
    val field = remember(people, ground) {
        ConfettiField.make(
            people.filter { it.role != Role.SPECTATOR }.map { ground.rosterColor(IdentityRoster.colorForWireColor(it.color) ?: IdentityRoster.color(it.userId)) },
        )
    }
    finish.confettiSince?.takeIf { AttributionSwitches.completionConfettiEnabled }?.let { ConfettiOverlay(field, startedAt = it, modifier) }
}
