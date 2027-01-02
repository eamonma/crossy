// What is drawn of a room's finish (RoomFinish.kt): the board as it blooms, before the finished page has it, and the
// confetti over the whole room.

package crossy.ui

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import crossy.design.AttributionSwitches
import crossy.design.IdentityRoster
import crossy.protocol.Participant
import crossy.protocol.Role
import crossy.store.RenderModel
import crossy.ui.copy.Copy

/** The board until the page stands. Each letter takes the colour of whoever was right first ([owners]), or until that is
 *  known of whoever wrote it. Where there is something to say first, of the titles or by a TV, it turns to bisque
 *  instead and says nobody (ENDGAME.md section 5.9). Before that it is as it was [solved]. */
@Composable
internal fun FinishBloom(
    finish: RoomFinish, room: RenderModel, roster: List<EndgamePerson>, owners: Map<Int, String>?, letters: Map<Int, String>, solved: BoardAsSolved,
    geometry: GridGeometry, ground: GridGround, reduceMotion: Boolean, modifier: Modifier = Modifier,
) {
    val startedAt = (finish.stage as? FinishStage.Blooms)?.startedAt?.takeIf { AttributionSwitches.completionMosaicEnabled }
    if (startedAt != null && finish.saysNobody) {
        KilnFinish(geometry, ground, remember(roster, ground) { EndgamePeople(roster, ground) }, letters, startedAt, reduceMotion, modifier)
        return
    }
    val wash = remember(room.cells, room.participants, ground, startedAt, owners) {
        startedAt?.let { MosaicWash(GridMosaic.colors(owners ?: sequencedWriters(room.cells), room.participants, ground), it) }
    }
    Box(modifier) {
        CrossyGrid(
            geometry = geometry,
            values = letters,
            hands = solved.hands,
            selection = null,
            activeWord = emptySet(),
            presence = emptyMap(),
            ground = ground,
            cursorTint = solved.cursorTint,
            flashes = solved.flashes,
            mosaic = wash,
            art = solved.art,
            reduceMotion = reduceMotion,
            gridContentDescription = Copy.solve.grid.name(cols = geometry.cols, rows = geometry.rows),
            markStyle = solved.markStyle,
            modifier = Modifier.fillMaxSize(),
        )
    }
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
