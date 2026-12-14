// The Crossy mark: Crosstopher asleep, flat (docs/design/brand.md: below 64 px he is a flat mark, the
// tilted ink square in front of the gold cell). The Compose twin of the web's AsleepMark
// (apps/web/src/ui/primitives.tsx) and the iOS CrosstopherMark, the same geometry on the same 32-unit
// box; canonical geometry lives in docs/design/logo/generate.py. The gold is the icon's rendered
// #D9A43A.
//
// The gold cell is the room's lamp (crossy.design.crosstopher.RoomLamp): grey while a room this
// screen has seen live is reconnecting, lit when it is back, never on the first connect, with the
// web's grace. He stays asleep. Decorative: hidden from TalkBack.
//
// Android has no header mark in the room today (the room bar is back, name, roster, share and the
// time pill), so this mark and RoomLampModel are built and held to the vectors, and wait for the
// owner to place them, as on iOS.

package crossy.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.semantics.clearAndSetSemantics
import crossy.design.crosstopher.RoomLamp
import crossy.store.SyncState
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

@Composable
fun CrosstopherMark(dark: Boolean, modifier: Modifier = Modifier, lamp: RoomLamp.State = RoomLamp.State.LIT) {
    val lampColor = if (lamp == RoomLamp.State.OUT) MarkColors.dimmed(dark) else MarkColors.GOLD
    Canvas(modifier.aspectRatio(1f).clearAndSetSemantics {}) {
        val k = size.minDimension / 32f
        scale(k, k, pivot = Offset.Zero) {
            square(13.7f, 6.5f, 18f, 3.06f, 4f, Offset(22.7f, 15.5f), lampColor)
            if (dark) {
                // Moonlight: a lit copy of him behind, raised and turned a hair, so one sliver of bone
                // shows along his top edge.
                square(0.4747f, 4.2468f, 23.2f, 3.944f, -6.2f, Offset(12.0747f, 15.8468f), MarkColors.BONE)
            }
            square(0.6f, 5.4f, 23.2f, 3.944f, -5f, Offset(12.2f, 17f), if (dark) MarkColors.INK_DARK else MarkColors.INK)
        }
    }
}

private fun DrawScope.square(x: Float, y: Float, side: Float, radius: Float, degrees: Float, about: Offset, fill: Color) {
    rotate(degrees, pivot = about) {
        drawRoundRect(fill, topLeft = Offset(x, y), size = Size(side, side), cornerRadius = CornerRadius(radius, radius))
    }
}

internal object MarkColors {
    val GOLD = Color(0xFFD9A43A)
    val BONE = Color(0xFFEDEAE2)
    val INK = Color(0xFF17161A)
    val INK_DARK = Color(0xFF0C0B10)

    /** The lamp out: the web's sand-8 on each ground. */
    fun dimmed(dark: Boolean): Color = if (dark) Color(0xFF62605B) else Color(0xFFBCBBB5)
}

/** The store's connection states onto the lamp's, by their shared wire names. */
fun SyncState.lampSync(): RoomLamp.Sync = RoomLamp.Sync.fromWire(wire)
    ?: error("sync state $wire has no lamp twin")

/**
 * The room's lamp over time, for a view to read: RoomLamp's fold, fed the store's sync state, with
 * one scheduled change when the grace runs out. `now` is the clock in ms (monotonic in the room).
 */
class RoomLampModel(private val scope: CoroutineScope, private val now: () -> Double = { System.nanoTime() / 1e6 }) {
    var state: RoomLamp.State by mutableStateOf(RoomLamp.State.LIT)
        private set
    private val fold = RoomLamp()
    private var timer: Job? = null

    /** The room's sync state, every time it changes. */
    fun feed(sync: SyncState) {
        fold.feed(sync.lampSync(), now())
        refresh()
    }

    /** The room is gone: lit, and the next room starts from its own first connect. */
    fun leave() {
        fold.leave()
        refresh()
    }

    private fun refresh() {
        val t = now()
        state = fold.state(t)
        timer?.cancel()
        val next = fold.nextChange(t) ?: return
        timer = scope.launch {
            delay((next - t).toLong().coerceAtLeast(0) + 1)
            state = fold.state(now())
        }
    }
}
