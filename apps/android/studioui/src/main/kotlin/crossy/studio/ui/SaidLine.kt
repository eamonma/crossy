package crossy.studio.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import crossy.studio.account.SaveFailure
import crossy.studio.account.SaveState
import crossy.studio.desk.DeskSaying
import crossy.studio.desk.DeskState
import crossy.ui.copy.Copy

/** Something said, with a button beside it. */
internal class Said(val text: String, val way: String? = null, val run: () -> Unit = {})

/** What the last press came to: a refusal, or news. What is so for now has a place of its own. */
internal fun DeskState.said(onWay: (String) -> Unit): Said? =
    says.firstOrNull { it.kind != DeskSaying.Kind.NOW }?.let { one -> Said(one.text, one.way) { onWay(one.key) } }

/** What the phone did to the Studio's program. */
internal enum class SystemSays { NO_DESK, SEARCH_ENDED }

internal val DeskState.systemSays: SystemSays?
    get() = if (trouble != null) SystemSays.NO_DESK else SystemSays.SEARCH_ENDED.takeIf { hasLostSearch }

internal fun SystemSays.said(onAgain: () -> Unit): Said = when (this) {
    SystemSays.NO_DESK -> Said(Copy.studioPhone.engine.stopped, Copy.studio.storage.retry, onAgain)
    SystemSays.SEARCH_ENDED -> Said(Copy.studioPhone.engine.searchStopped)
}

/** The puzzle is not on the phone as it is on screen. It comes before anything else there is to say. */
internal fun SaveState.said(onAgain: () -> Unit): Said? {
    val why = (this as? SaveState.Failed)?.why ?: return null
    return Said(if (why == SaveFailure.FULL) Copy.studio.storage.full else Copy.studioPhone.notSaved, Copy.studio.storage.retry, onAgain)
}

/** It takes the place of words and never of a button, and a screen reader says it. */
@Composable
internal fun SaidLine(said: Said, paint: StudioPaint, modifier: Modifier = Modifier) {
    Row(
        modifier.semantics { liveRegion = LiveRegionMode.Polite }, horizontalArrangement = Arrangement.spacedBy(8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(said.text, Modifier.weight(1f), color = paint.ink, fontSize = 13.sp, lineHeight = 16.sp, maxLines = 2, overflow = TextOverflow.Ellipsis)
        if (said.way != null) TextButton(said.run) { Text(said.way, color = paint.attention) }
    }
}
