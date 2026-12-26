// The app's own question before the system's: what notifications are for, with the reader's crew over the
// words. Turn on brings the system's question. Not now spends nothing, and the crew's page keeps the button.
// The twin of iOS NotificationAskSheet.

package crossy.ui.crews

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import crossy.ui.copy.Copy
import crossy.ui.currentGround
import crossy.ui.toColor

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun NotificationAskSheet(reason: NotificationReason, you: String, onTurnOn: () -> Unit, onNotNow: () -> Unit) {
    val ground = currentGround()
    ModalBottomSheet(
        onDismissRequest = onNotNow,
        sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
        containerColor = ground.tokens.canvas.toColor(),
        contentColor = ground.tokens.ink.toColor(),
    ) {
        NotificationAskBody(reason, you, onTurnOn, onNotNow)
    }
}

@Composable
internal fun NotificationAskBody(reason: NotificationReason, you: String, onTurnOn: () -> Unit, onNotNow: () -> Unit) {
    Column(
        Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(horizontal = 24.dp).padding(bottom = 12.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(20.dp),
    ) {
        if (reason is NotificationReason.InCrew) {
            CrewTable(CrewChair.of(reason.crew.people, you, here = null), you, 148.dp, Modifier.clearAndSetSemantics {}, isMark = true)
        }
        Text(
            when (reason) {
                is NotificationReason.InCrew -> Copy.notifications.ask.crew
                NotificationReason.Invited -> Copy.notifications.ask.invitation
            },
            fontSize = 22.sp, lineHeight = 28.sp, fontWeight = FontWeight.Bold, color = currentGround().tokens.ink.toColor(),
            textAlign = TextAlign.Center, modifier = Modifier.semantics { heading() },
        )
        Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            CrewMainButton(Copy.notifications.turnOn, onClick = onTurnOn)
            CrewOtherButton(Copy.notifications.ask.notNow, onClick = onNotNow)
        }
    }
}
