// The one path a key takes into the room's input, from the deck and from a hardware keyboard alike
// (design/solve/ACCESSIBILITY.md A8; the Android twin of iOS SelectionModel.press and .perform). A pure
// step: the action, the board as input sees it (InputEnv) and the room's local mode (the rebus entry,
// pencil) in; the next cursor, the next mode and the mutations for the store's command path out. Every
// cursor rule stays in InputActions and BoardNavigation, so the navigation vectors pin this path
// (HardwareKeyVectorTests) and the deck cannot drift from the keyboard.

package crossy.ui

/** The room's local input mode: the rebus entry in flight (null when closed) and pencil (D33), both
 *  this device's and this visit's, never the wire's. */
data class KeyMode(val rebusBuffer: String? = null, val pencil: Boolean = false)

/** One key's outcome. `writes` go to the store in `pencilWrite`'s mode (one action places at most one
 *  value). `handled` false hands the key back: the room's own surfaces (the fan, the clue list) or a
 *  held step with nothing left to do, which ends the repeat. */
data class KeyStep(
    val selection: GridSelection,
    val mode: KeyMode,
    val writes: List<GridMutation> = emptyList(),
    val pencilWrite: Boolean = false,
    val handled: Boolean = true,
)

object SolveKeys {
    fun perform(action: HardwareKeyAction, env: InputEnv, mode: KeyMode): KeyStep {
        val here = env.selection
        fun same(handled: Boolean = true, next: KeyMode = mode) = KeyStep(here, next, handled = handled)
        fun effect(effect: InputEffect, pencil: Boolean = mode.pencil, next: KeyMode = mode) =
            KeyStep(effect.selection, next, effect.mutations, pencilWrite = pencil)

        val buffer = mode.rebusBuffer
        return when (action) {
            is HardwareKeyAction.Deck -> when (val key = action.key) {
                is DeckKey.Letter ->
                    if (buffer != null) same(next = mode.copy(rebusBuffer = RebusBuffer.append(buffer, key.character)))
                    else effect(InputActions.letter(env, key.character))
                DeckKey.Backspace ->
                    if (buffer != null) {
                        val step = RebusBuffer.backspace(buffer)
                        same(next = mode.copy(rebusBuffer = (step as? RebusStep.Editing)?.buffer))
                    } else {
                        effect(InputActions.backspace(env))
                    }
                DeckKey.Rebus ->
                    if (buffer == null) {
                        same(next = mode.copy(rebusBuffer = ""))
                    } else {
                        when (val step = RebusBuffer.commit(buffer)) {
                            is RebusStep.Commit -> effect(InputActions.rebus(env, step.value), next = mode.copy(rebusBuffer = null))
                            else -> same(next = mode.copy(rebusBuffer = null))
                        }
                    }
            }
            is HardwareKeyAction.InvertedLetter ->
                if (buffer != null) same(next = mode.copy(rebusBuffer = RebusBuffer.append(buffer, action.character)))
                else effect(InputActions.letter(env, action.character), pencil = !mode.pencil)
            HardwareKeyAction.TogglePencil -> same(next = mode.copy(pencil = !mode.pencil))
            is HardwareKeyAction.Arrow -> effect(InputActions.arrow(env, action.isAcross, action.forward))
            // A move by word is a move-away: it discards an open rebus entry, as the clue keys do.
            is HardwareKeyAction.Word -> effect(
                if (action.forward) InputActions.nextWord(env) else InputActions.previousWord(env),
                next = mode.copy(rebusBuffer = null),
            )
            HardwareKeyAction.Space -> effect(InputActions.space(env))
            HardwareKeyAction.HeldBackspace ->
                if (buffer != null) {
                    if (buffer.isEmpty()) same(handled = false) else same(next = mode.copy(rebusBuffer = buffer.dropLast(1)))
                } else {
                    InputActions.heldBackspace(env)?.let { effect(it) } ?: same(handled = false)
                }
            HardwareKeyAction.CancelRebus -> same(next = mode.copy(rebusBuffer = null))
            HardwareKeyAction.CloseFan, HardwareKeyAction.CloseClueList -> same(handled = false)
            HardwareKeyAction.Hold -> same()
        }
    }
}
