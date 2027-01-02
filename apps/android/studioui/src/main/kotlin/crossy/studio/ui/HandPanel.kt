package crossy.studio.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import crossy.studio.desk.DeskHand
import crossy.studio.desk.DeskPress
import crossy.studio.desk.DeskState
import crossy.ui.copy.Copy

/** A theme entry in hand: what putting it down here does, the places it fits as they are, and its buttons. */
@Composable
internal fun HandPanel(hand: DeskHand, state: DeskState, paint: StudioPaint, onPress: (DeskPress) -> Unit) {
    val words = Copy.studioPhone.theme
    Column(Modifier.fillMaxWidth().background(paint.canvas)) {
        Column(Modifier.padding(horizontal = 16.dp, vertical = 10.dp)) {
            val at = Copy.studioPhone.hand.at(hand.to.row + 1, hand.to.col + 1)
            PanelHead(hand.letters, paint, fact = at)
            if (hand.says.isNotEmpty()) {
                Text(
                    hand.says, Modifier.padding(top = 4.dp).semantics { liveRegion = LiveRegionMode.Polite },
                    color = if (hand.effect.can) paint.ink else paint.trouble, fontSize = 14.sp,
                )
            }
            val how = if (hand.places.isEmpty()) words.drag(hand.letters) else words.orDrag(hand.letters)
            Text(how, Modifier.padding(top = 4.dp), color = paint.quiet, fontSize = 14.sp)
        }
        LazyColumn(Modifier.weight(1f).fillMaxWidth()) {
            items(hand.places) { place ->
                val entry = state.puzzle?.entries?.getOrNull(place) ?: return@items
                PanelRow(Copy.studioWords.theme.place(entry.name), paint, isChosen = hand.squares == entry.squares, onClick = {
                    if (entry.dir != hand.to.dir) onPress(DeskPress.command("hand.turn"))
                    onPress(DeskPress.hold(entry.row, entry.col))
                })
            }
        }
        val onRun = { id: String -> onPress(DeskPress.command(id)) }
        PanelFoot(paint) {
            CommandButton(state.commands["hand.cancel"], paint, onRun)
            CommandButton(state.commands["hand.turn"], paint, onRun)
            Spacer(Modifier.weight(1f))
            CommandButton(state.commands["hand.place"], paint, onRun, isFilled = true)
        }
    }
}
