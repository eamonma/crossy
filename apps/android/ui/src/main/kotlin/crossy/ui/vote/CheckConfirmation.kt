package crossy.ui.vote

import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import crossy.ui.GridGround
import crossy.ui.copy.Copy
import crossy.ui.toColor

/** The question before a check by somebody who is alone, who has no room to ask (PROTOCOL.md section 10). */
@Composable
internal fun CheckConfirmation(ground: GridGround, onDismiss: () -> Unit, onCheck: () -> Unit) {
    val tokens = ground.tokens
    AlertDialog(
        onDismissRequest = onDismiss,
        containerColor = tokens.canvas.toColor(),
        title = { Text(Copy.check.confirm.title, color = tokens.ink.toColor()) },
        text = { Text(Copy.check.confirm.body, color = tokens.number.toColor()) },
        confirmButton = {
            TextButton(onClick = {
                onDismiss()
                onCheck()
            }) { Text(Copy.check.confirm.action) }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text(Copy.check.confirm.cancel) } },
    )
}
