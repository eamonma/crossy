// The deck's key intents (iOS DeckKey): a QWERTY letter set plus the rebus key and backspace, iOS's
// exact key set (direction rides the verb row's bar, tap-again and the grid swipe). The keys
// themselves are drawn by the Home Row instrument (HomeRow.kt) at SolveLayout's frames; the room routes
// every intent through SolveKeys, the one path the deck and a hardware keyboard share.

package crossy.ui

import crossy.ui.copy.Copy

/** A key press intent. Letters carry their character (already an ASCII A-Z uppercase); the utility
 *  keys are the rebus open/commit and backspace. Exact twin of iOS's DeckKey. */
sealed interface DeckKey {
    data class Letter(val character: Char) : DeckKey
    data object Rebus : DeckKey
    data object Backspace : DeckKey
}

/** The rebus key's spoken name tracks the mode, as iOS's accessibilityName does: it opens the entry,
 *  or commits the open one. */
internal fun rebusKeyLabel(rebusActive: Boolean): String =
    if (rebusActive) Copy.solve.rebus.commit else Copy.solve.rebus.start
