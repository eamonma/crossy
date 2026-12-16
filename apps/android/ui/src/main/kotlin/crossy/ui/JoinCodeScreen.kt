// Join a room and Show on a TV as bottom sheets (iOS JoinCodeScreen and ShowOnTVSheet, the thin
// wrappers over CodeSheet): each chooses its words, its code's shape and its beat, and presents the
// one camera sheet. The camera itself is :app's (CodeCamera and the scanner slot, AAD-2); what is
// sent and what follows an accepted code are the caller's.

package crossy.ui

import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.Modifier
import androidx.compose.foundation.layout.imePadding
import crossy.design.IdentityColor

/** What one use of the camera sheet is: its words, its code's shape and its accepted beat. */
enum class CodeSheetKind(val rule: CodeRule, val holdMillis: Long) {
    JOIN(CodeRule.INVITE, CodeSheetLayout.JOIN_HOLD_MS),
    SCREEN(CodeRule.SCREEN, CodeSheetLayout.TV_HOLD_MS),
    ;

    val words: CodeSheetWords get() = if (this == JOIN) CodeSheetWords.join else CodeSheetWords.screen

    /** What return says on a short code: a TV's sheet names the six characters; a join's has no
     *  words for it, the squares show what is missing. */
    val incomplete: String? get() = if (this == SCREEN) crossy.ui.copy.Copy.remote.tv.malformed else null
}

/**
 * The camera sheet presented as a modal bottom sheet. [prefill] is typed in as the sheet opens (an
 * invite link's code, which then sends itself); [standing] is a code that arrives already refused.
 * [send] answers a code; [onAccepted] runs once the accepted beat has been shown and the sheet is
 * closing; [onDismiss] runs however it leaves.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun CodeBottomSheet(
    kind: CodeSheetKind,
    ground: GridGround,
    cursor: IdentityColor?,
    camera: CodeCamera?,
    scanner: @Composable (onScan: (String) -> Unit, Modifier) -> Unit,
    send: suspend (String) -> CodeAnswer,
    onAccepted: () -> Unit,
    onDismiss: () -> Unit,
    prefill: String = "",
    standing: CodeSheetModel.Standing? = null,
) {
    val state = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    val scope = rememberCoroutineScope()
    val latestSend by rememberUpdatedState(send)
    val accepted by rememberUpdatedState(onAccepted)
    val model = remember(kind) {
        CodeSheetModel(
            rule = kind.rule,
            incomplete = kind.incomplete,
            standing = standing,
            camera = camera,
            doneHoldMillis = kind.holdMillis,
            scope = scope,
            send = { latestSend(it) },
            onDone = { accepted() },
        )
    }
    LaunchedEffect(model) { if (prefill.isNotEmpty() && standing == null) model.typed(prefill) }
    DisposableEffect(model) { onDispose { model.closed() } }
    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = state,
        containerColor = ground.tokens.canvas.toColor(),
    ) {
        CodeSheet(model, kind.words, ground, cursor, scanner, Modifier.imePadding())
    }
}


