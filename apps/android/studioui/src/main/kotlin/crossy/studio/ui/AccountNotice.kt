package crossy.studio.ui

import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Close
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Snackbar
import androidx.compose.material3.SnackbarDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.layout.SubcomposeLayout
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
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

/** `short`: one word where the whole name has no room. */
private class Way(val name: String, val short: String = name, val run: (AccountWays) -> Unit)

/** `short` is how the list of puzzles says it. */
private class AccountWords(val short: String, val whole: String, val way: Way? = null)

private val AccountSays.words: AccountWords
    get() {
        val (list, account) = Copy.studio.list to Copy.studio.account
        val changes = Copy.studioPhone.list.waits.changes
        val save = Way(account.save, Copy.studioPhone.account.save) { it.onSaveToAccount() }
        return when (this) {
            AccountSays.Clash -> AccountWords(Copy.studioPhone.account.clash, account.clash)
            is AccountSays.KeptApart -> AccountWords(
                Copy.studioPhone.account.keptApart, Copy.studio.kept.body, Way(Copy.studio.kept.action, Copy.studioPhone.account.openYours) { it.onPuzzle(copyId) },
            )
            is AccountSays.Failed -> AccountWords(why.words, why.words)
            AccountSays.Published -> Copy.studioPhone.review.isPublished.let { AccountWords(it, it) }
            is AccountSays.NotPublished -> AccountWords(Copy.studioPhone.review.isNotPublished, why.words)
            AccountSays.Offline -> AccountWords(changes, Copy.studioPhone.list.offline)
            AccountSays.OnlyHere -> AccountWords(list.onlyHere, account.outside, save)
            AccountSays.SignIn -> AccountWords(changes, account.signIn, Way(Copy.studioPhone.signIn) { it.onSignIn() })
            AccountSays.Deleted -> AccountWords(
                Copy.studioPhone.list.waits.deleted, account.deleted, Way(Copy.studio.gone.action, Copy.studio.trash.restore) { it.onRestore() },
            )
            AccountSays.Gone -> AccountWords(list.goneFromAccount, account.gone, save)
            AccountSays.TooNew -> AccountWords(Copy.studioPhone.list.waits.newer, account.newer)
            is AccountSays.Refused -> when (why) {
                Refusal.TOO_LARGE -> AccountWords(Copy.studio.list.refused.tooLarge, account.tooLarge)
                Refusal.TOO_MANY -> AccountWords(
                    Copy.studio.list.refused.tooMany, account.tooMany, Way(Copy.studio.storage.retry) { it.onTryAgain() },
                )
                Refusal.OTHER -> AccountWords(Copy.studio.list.refused.other, account.refused)
            }
        }
    }

/**
 * The grid with what an account says at its foot, over no key and no field, so that whoever is typing can go on. The grid ends
 * where that begins, and brings what is in hand into sight above. More than a third of the grid is too much to lose to words
 * nobody asked for: then it is said short, and a press says all of it.
 */
@Composable
internal fun GridAndNotice(
    notice: AccountNotice?, paint: StudioPaint, ways: AccountWays, onInFull: () -> Unit, onPutAway: () -> Unit, modifier: Modifier, grid: @Composable () -> Unit,
) {
    // It is still drawn while it fades.
    var last by remember { mutableStateOf(notice) }
    if (notice != null) last = notice
    val alpha by animateFloatAsState(if (notice == null) 0f else 1f)
    val drawn = last.takeIf { alpha > 0f || notice != null }
    SubcomposeLayout(modifier) { room ->
        val (wide, high) = room.maxWidth to room.maxHeight
        val loose = Constraints(minWidth = wide, maxWidth = wide)
        // How much all of it would cover. This one is for measuring: it is in no place, and nobody hears it.
        val whole = if (drawn == null || drawn.inFull) 0 else subcompose("measured") {
            Box(Modifier.clearAndSetSemantics {}) { WholeNotice(drawn.says.words, paint, ways, onPutAway) }
        }.single().measure(loose).height
        val said = if (drawn == null) null else subcompose("said") {
            Box(Modifier.alpha(alpha)) {
                if (whole * 3 <= high) WholeNotice(drawn.says.words, paint, ways, onPutAway)
                else ShortNotice(drawn.says.words, paint, ways, onInFull, onPutAway)
            }
        }.single().measure(loose)
        val covered = if (notice == null) 0 else said?.height ?: 0
        val seen = (high - covered).coerceAtLeast(minOf(high, LEAST_SEEN.roundToPx()))
        val under = subcompose("grid", grid).single().measure(Constraints.fixed(wide, seen))
        layout(wide, high) {
            under.place(0, 0)
            said?.place(0, high - said.height)
        }
    }
}

/** A square of a grid, at a size that can be read. */
private val LEAST_SEEN = 56.dp

@Composable
private fun WholeNotice(words: AccountWords, paint: StudioPaint, ways: AccountWays, onPutAway: () -> Unit) {
    Snackbar(
        Modifier.padding(8.dp).semantics { liveRegion = LiveRegionMode.Polite },
        action = words.way?.let { way -> { WayButton(way.name, way, paint, ways, onPutAway) } },
        dismissAction = { Aside(onPutAway) },
        actionOnNewLine = (words.way?.name?.length ?: 0) * LocalDensity.current.fontScale > SHORT,
        containerColor = paint.ink, contentColor = paint.canvas, dismissActionContentColor = paint.canvas,
    ) { Text(words.whole) }
}

/** Letters of a button that can stand beside the words. */
private const val SHORT = 10

/** A screen reader says all of it, and has no use for a press that only shows more. */
@Composable
private fun ShortNotice(words: AccountWords, paint: StudioPaint, ways: AccountWays, onInFull: () -> Unit, onPutAway: () -> Unit) = TextUpTo(LARGEST_SHORT) {
    Surface(
        Modifier.fillMaxWidth().padding(horizontal = 8.dp, vertical = 4.dp).semantics { liveRegion = LiveRegionMode.Polite }, SnackbarDefaults.shape, paint.ink, paint.canvas,
        shadowElevation = 6.dp,
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(
                words.short,
                Modifier.weight(1f).clickable(onClick = onInFull).semantics { contentDescription = words.whole }.padding(start = 16.dp, top = 8.dp, bottom = 8.dp, end = 4.dp),
                fontSize = 14.sp, lineHeight = 18.sp,
            )
            words.way?.let { WayButton(it.short, it, paint, ways, onPutAway) }
            Aside(onPutAway)
        }
    }
}

@Composable
private fun WayButton(name: String, way: Way, paint: StudioPaint, ways: AccountWays, onPutAway: () -> Unit) {
    TextButton(
        {
            onPutAway()
            way.run(ways)
        },
        Modifier.semantics { contentDescription = way.name },
    ) { Text(name, color = paint.canvas, fontWeight = FontWeight.SemiBold) }
}

@Composable
private fun Aside(onPutAway: () -> Unit) = IconButton(onPutAway) { Icon(Icons.Filled.Close, Copy.studio.kept.dismiss) }

/** Under the bar for as long as the account does not have the puzzle as it is here. A press says why, and what can be done. */
@Composable
internal fun AccountSign(trouble: AccountSays.Lasting, paint: StudioPaint, onPress: () -> Unit, modifier: Modifier) = TextUpTo(StudioLayout.LARGEST_SIGN) {
    val words = trouble.words
    Box(modifier.clickable(onClick = onPress).semantics { contentDescription = words.short }.padding(horizontal = 16.dp), Alignment.CenterStart) {
        Text(words.short, color = paint.attention, fontSize = 13.sp, lineHeight = 16.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
}

/** Short words that stand for longer ones, which are as large as the person asked for. */
private const val LARGEST_SHORT = 1.5f

@Composable
private fun TextUpTo(largest: Float, content: @Composable () -> Unit) {
    val density = LocalDensity.current
    CompositionLocalProvider(LocalDensity provides Density(density.density, density.fontScale.coerceAtMost(largest)), content)
}
