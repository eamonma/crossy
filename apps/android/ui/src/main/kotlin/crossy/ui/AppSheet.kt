// A sheet that comes up from the bottom, on the app's paper. Material's own draws in a window of its own, whose
// status bar takes its icons from the phone's mode and not from the app's: with a light theme on a phone in dark
// mode they were white on the paper of a sheet that filled the screen. Here they are dark on light paper from when
// the sheet is under them, and as the page behind has them until then.

package crossy.ui

import android.view.Window
import androidx.activity.compose.LocalActivity
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.statusBars
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.SheetState
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.window.DialogWindowProvider
import androidx.core.view.WindowCompat

/** [halfway]: a long one stops halfway up first. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun AppSheet(ground: GridGround, onDismiss: () -> Unit, halfway: Boolean = false, content: @Composable ColumnScope.() -> Unit) {
    val state = rememberModalBottomSheetState(skipPartiallyExpanded = !halfway)
    ModalBottomSheet(
        onDismissRequest = onDismiss, sheetState = state, containerColor = ground.tokens.canvas.toColor(), contentColor = ground.tokens.ink.toColor(),
    ) {
        SheetBars(state, ground)
        content()
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun SheetBars(state: SheetState, ground: GridGround) {
    val sheet = (LocalView.current.parent as? DialogWindowProvider)?.window ?: return
    val page = LocalActivity.current?.window
    val bar = WindowInsets.statusBars.getTop(LocalDensity.current)
    LaunchedEffect(sheet, page, bar, ground.isDark) {
        WindowCompat.getInsetsController(sheet, sheet.decorView).isAppearanceLightNavigationBars = !ground.isDark
        snapshotFlow { SheetIcons.areDark(topOf(state), bar, isLightPaper = !ground.isDark, onPage = page?.hasDarkIcons() ?: !ground.isDark) }
            .collect { WindowCompat.getInsetsController(sheet, sheet.decorView).isAppearanceLightStatusBars = it }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
private fun topOf(state: SheetState): Float? = runCatching { state.requireOffset() }.getOrNull()

private fun Window.hasDarkIcons() = WindowCompat.getInsetsController(this, decorView).isAppearanceLightStatusBars

internal object SheetIcons {
    /** Whether the status bar's icons are dark: [top] is where the sheet begins, null before it has been laid out, and
     *  [bar] how high the status bar is. The page's own stand until the sheet has more than half of the bar. */
    fun areDark(top: Float?, bar: Int, isLightPaper: Boolean, onPage: Boolean): Boolean =
        if (top != null && top <= bar / 2f) isLightPaper else onPage
}
