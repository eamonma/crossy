package crossy.studio.ui

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Close
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Snackbar
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import crossy.studio.account.Refusal
import crossy.ui.copy.Copy

/** What can be done about what an account says. */
internal class AccountWays(
    val onSignIn: () -> Unit,
    val onRestore: () -> Unit,
    val onSaveToAccount: () -> Unit,
    val onTryAgain: () -> Unit,
    val onPuzzle: (id: String) -> Unit,
)

private class Notice(val words: String, val way: String? = null, val run: () -> Unit = {})

private fun AccountSays.notice(ways: AccountWays): Notice {
    val words = Copy.studio.account
    return when (this) {
        AccountSays.Clash -> Notice(words.clash)
        is AccountSays.KeptApart -> Notice(Copy.studio.kept.body, Copy.studio.kept.action) { ways.onPuzzle(copyId) }
        AccountSays.SignIn -> Notice(words.signIn, Copy.studioPhone.signIn, ways.onSignIn)
        AccountSays.Deleted -> Notice(words.deleted, Copy.studio.gone.action, ways.onRestore)
        AccountSays.Gone -> Notice(words.gone, words.save, ways.onSaveToAccount)
        AccountSays.TooNew -> Notice(words.newer)
        is AccountSays.Refused -> when (why) {
            Refusal.TOO_LARGE -> Notice(words.tooLarge)
            Refusal.TOO_MANY -> Notice(words.tooMany, Copy.studio.storage.retry, ways.onTryAgain)
            Refusal.OTHER -> Notice(words.refused)
        }
        is AccountSays.Failed -> Notice(why.words)
    }
}

/** It stands at the foot of the grid, over no key and no field, so that whoever is typing can go on. */
@Composable
internal fun AccountNotice(says: AccountSays?, paint: StudioPaint, ways: AccountWays, onPutAway: () -> Unit, modifier: Modifier) {
    AnimatedContent(says, modifier, { fadeIn() togetherWith fadeOut() }, Alignment.BottomCenter, label = "account") { now ->
        val notice = now?.notice(ways) ?: return@AnimatedContent Box(Modifier.fillMaxWidth())
        Box(Modifier.fillMaxWidth(), Alignment.BottomCenter) {
            Snackbar(
                Modifier.padding(8.dp).semantics { liveRegion = LiveRegionMode.Polite },
                action = notice.way?.let { way ->
                    {
                        TextButton({
                            onPutAway()
                            notice.run()
                        }) { Text(way, color = paint.canvas, fontWeight = FontWeight.SemiBold) }
                    }
                },
                dismissAction = { IconButton(onPutAway) { Icon(Icons.Filled.Close, Copy.studio.kept.dismiss) } },
                actionOnNewLine = (notice.way?.length ?: 0) * LocalDensity.current.fontScale > SHORT,
                containerColor = paint.ink, contentColor = paint.canvas, dismissActionContentColor = paint.canvas,
            ) { Text(notice.words) }
        }
    }
}

/** Letters of a button that can stand beside the words. */
private const val SHORT = 10
