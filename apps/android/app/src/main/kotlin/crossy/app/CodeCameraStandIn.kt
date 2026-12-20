// A stand-in for the camera, for a debug build on an emulator with no code in front of its lens
// (twin of iOS CodeCameraStandIn). When the local stack's door (StackSeedActivity) names a payload,
// the camera sheet's window draws a quiet frame and reads that payload after a beat, through the
// same intake the real scanner uses. Release builds never set it: the use site checks
// BuildConfig.DEBUG, and nothing but the debug door writes [payload].

package crossy.app

import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.snap
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import crossy.ui.CodeScannerFeed
import kotlinx.coroutines.delay

object CodeCameraStandIn {
    /** What the stand-in reads, or null for the real camera. */
    @Volatile
    var payload: String? = null

    /** How long it looks before it reads. */
    const val READ_AFTER_MS = 1800L

    /** How far the stand-in says it zooms. */
    const val REACH = 8f

    /** A dim frame with a pale card in it, read once after [READ_AFTER_MS]. It zooms as a lens would,
     *  scaling about the window's middle. */
    @Composable
    fun View(payload: String, feed: CodeScannerFeed, modifier: Modifier) {
        val scan = rememberUpdatedState(feed.onScan)
        val reach = rememberUpdatedState(feed.onReach)
        LaunchedEffect(payload) {
            reach.value(REACH)
            delay(READ_AFTER_MS)
            scan.value(payload)
        }
        val zoom by animateFloatAsState(feed.zoom, if (feed.ramp) tween(250) else snap())
        Canvas(modifier.clipToBounds().graphicsLayer { scaleX = zoom; scaleY = zoom }) {
            drawRect(Color(0xFF15161A))
            val w = size.width * 0.5f
            val h = w * 0.6f
            drawRect(Color(0xFF2A2C33), topLeft = Offset((size.width - w) / 2, (size.height - h) / 2), size = Size(w, h))
        }
    }
}
