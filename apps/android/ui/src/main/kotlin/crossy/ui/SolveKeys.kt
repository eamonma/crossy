// The one path a key takes into the room's input, from the deck and from a hardware keyboard alike
// (design/solve/ACCESSIBILITY.md A8; the Android twin of iOS SelectionModel.press and .perform). A pure
// step: the action, the board as input sees it (InputEnv) and the room's local mode (the rebus entry,
// pencil) in; the next cursor, the next mode and the mutations for the store's command path out. Every
// cursor rule stays in InputActions and BoardNavigation, so the navigation vectors pin this path
// (HardwareKeyVectorTests) and the deck cannot drift from the keyboard.
//
// The rebus entry (design/solve/REBUS.md) rides the same path, twin of apps/web/src/input/rebusKeys.ts:
// the rebus key, Escape and Insert open one (R3); while it is open, letters grow it, Backspace trims it,
// Done and Return write it and step on as a typed letter would, Escape cancels it (R12), and every move
// writes it, then moves (R13). The room's other ways out (a tap, a swipe, a clue step, a jump, a hold) come through
// tap, hold and move here, so no composable decides what leaving an entry does.

package crossy.ui

/** The room's local input mode: the rebus entry in flight (null when closed) and pencil (D33), both
 *  this device's and this visit's, never the wire's. */
data class KeyMode(val rebus: RebusEntry? = null, val pencil: Boolean = false)

/** One key's outcome. `writes` go to the store in `pencilWrite`'s mode (one action places at most one
 *  value). `handled` false hands the key back: the room's own surfaces (the fan, the clue list) or a
 *  held step with nothing left to do, which ends the repeat. `rebusFull` is the cap's refusal (R9): the
 *  room shakes the lens, plays the error haptic and says why. */
data class KeyStep(
    val selection: GridSelection,
    val mode: KeyMode,
    val writes: List<GridMutation> = emptyList(),
    val pencilWrite: Boolean = false,
    val handled: Boolean = true,
    val rebusFull: Boolean = false,
)

object SolveKeys {
    /** One key against the room. [valueAt] is what a square renders now, for an entry's opening value. */
    fun perform(
        action: HardwareKeyAction,
        env: InputEnv,
        mode: KeyMode,
        valueAt: (Int) -> String? = { null },
    ): KeyStep {
        mode.rebus?.let { return composing(action, env, mode, it) }
        val here = env.selection
        fun same(handled: Boolean = true, next: KeyMode = mode) = KeyStep(here, next, handled = handled)
        fun effect(effect: InputEffect, pencil: Boolean = mode.pencil) =
            KeyStep(effect.selection, mode, effect.mutations, pencilWrite = pencil)

        return when (action) {
            is HardwareKeyAction.Deck -> when (val key = action.key) {
                is DeckKey.Letter -> effect(InputActions.letter(env, key.character))
                DeckKey.Backspace -> effect(InputActions.backspace(env))
                DeckKey.Rebus -> open(env, mode, valueAt)
            }
            is HardwareKeyAction.InvertedLetter -> effect(InputActions.letter(env, action.character), pencil = !mode.pencil)
            HardwareKeyAction.TogglePencil -> same(next = mode.copy(pencil = !mode.pencil))
            is HardwareKeyAction.Arrow -> effect(InputActions.arrow(env, action.isAcross, action.forward))
            is HardwareKeyAction.Word -> effect(if (action.forward) InputActions.nextWord(env) else InputActions.previousWord(env))
            HardwareKeyAction.Space -> effect(InputActions.space(env))
            HardwareKeyAction.HeldBackspace -> InputActions.heldBackspace(env)?.let { effect(it) } ?: same(handled = false)
            HardwareKeyAction.CloseFan, HardwareKeyAction.CloseClueList -> same(handled = false)
            // No entry to cancel: the key is not the board's.
            HardwareKeyAction.CancelRebus -> same(handled = false)
            HardwareKeyAction.Hold -> same()
        }
    }

    /** A move away from an open entry (R13): a tap elsewhere, a swipe, a clue step, the direction key, a
     *  clue list jump, a friend's cursor or a flare. The entry writes first, then [move] runs against the
     *  board as written, with no typing advance. With no entry open it is the move alone. */
    fun move(env: InputEnv, mode: KeyMode, move: (InputEnv) -> InputEffect): KeyStep {
        val write = mode.rebus?.takeUnless { env.frozen }?.let(RebusField::write)
        val moved = move(if (write == null) env else env.copy(filled = env.filled + write.cell))
        return KeyStep(moved.selection, mode.copy(rebus = null), listOfNotNull(write) + moved.mutations, pencilWrite = mode.pencil)
    }

    /** A tap on a square. On the composing square it keeps the entry's value to add to it, never turning
     *  the cursor (R18); anywhere else it writes the entry, then moves (R13). Null for a block. */
    fun tap(env: InputEnv, mode: KeyMode, cell: Int): KeyStep? {
        mode.rebus?.takeIf { it.cell == cell }?.let { return keep(env, mode, it) }
        val target = InputActions.tap(env, cell) ?: return null
        return move(env, mode) { InputEffect(target) }
    }

    /** A press held on a square (R2): an entry opens there, the cursor moving to it with its direction
     *  unchanged. An entry open elsewhere writes first; one open on this square is kept (R18). Null where
     *  no entry may open: a block, a square off the board, a finished room (R4). */
    fun hold(env: InputEnv, mode: KeyMode, cell: Int, valueAt: (Int) -> String?): KeyStep? {
        val g = env.geometry
        if (env.frozen || cell < 0 || cell >= g.cols * g.rows || cell in g.blocks) return null
        mode.rebus?.takeIf { it.cell == cell }?.let { return keep(env, mode, it) }
        val moved = move(env, mode) { InputEffect(GridSelection(cell, it.selection.isAcross)) }
        return moved.copy(mode = moved.mode.copy(rebus = RebusField.open(cell, valueAt(cell))))
    }

    /** A tap on the lens itself: the value kept to add to (R18). */
    fun keep(mode: KeyMode): KeyMode = mode.rebus?.let { mode.copy(rebus = RebusField.keep(it)) } ?: mode

    /** The room leaving under an entry (a finish, a host ending it, a seat turned spectator): it closes
     *  without writing (R17). */
    fun close(mode: KeyMode): KeyMode = mode.copy(rebus = null)

    private fun keep(env: InputEnv, mode: KeyMode, entry: RebusEntry): KeyStep =
        KeyStep(env.selection, mode.copy(rebus = RebusField.keep(entry)))

    /** Open an entry on the cursor's square (R3, R5): only in a live room, on a playable square (R4). */
    private fun open(env: InputEnv, mode: KeyMode, valueAt: (Int) -> String?): KeyStep {
        val cell = env.selection.cell
        if (env.frozen || cell in env.geometry.blocks) return KeyStep(env.selection, mode)
        return KeyStep(env.selection, mode.copy(rebus = RebusField.open(cell, valueAt(cell))))
    }

    /** One key against an open entry (R11 to R17). */
    private fun composing(action: HardwareKeyAction, env: InputEnv, mode: KeyMode, entry: RebusEntry): KeyStep {
        // A room that ended under an open entry closes it, writing nothing (R17).
        if (env.frozen) return KeyStep(env.selection, close(mode))
        val here = env.selection
        fun entryStep(next: RebusEntry?, handled: Boolean = true) = KeyStep(here, mode.copy(rebus = next), handled = handled)
        fun grow(character: Char) = when (val typed = RebusField.letter(entry, character)) {
            is RebusLetter.Grown -> entryStep(typed.entry)
            RebusLetter.Full -> KeyStep(here, mode, rebusFull = true)
        }
        return when (action) {
            is HardwareKeyAction.Deck -> when (val key = action.key) {
                is DeckKey.Letter -> grow(key.character)
                // Backspace trims, and on an empty entry closes it, writing nothing (R15).
                DeckKey.Backspace -> entryStep(RebusField.backspace(entry))
                DeckKey.Rebus -> done(env, mode, entry)
            }
            // Shift never makes a letter pencil inside an entry: the entry is one value in one mode (R11).
            is HardwareKeyAction.InvertedLetter -> grow(action.character)
            // The pencil key and `.` flip pencil for the entry, which shows it at once (R11).
            HardwareKeyAction.TogglePencil -> KeyStep(here, mode.copy(pencil = !mode.pencil))
            is HardwareKeyAction.Arrow -> move(env, mode) { InputActions.arrow(it, action.isAcross, action.forward) }
            is HardwareKeyAction.Word -> move(env, mode) { if (action.forward) InputActions.nextWord(it) else InputActions.previousWord(it) }
            // Space does nothing inside an entry (R11).
            HardwareKeyAction.Space, HardwareKeyAction.Hold -> entryStep(entry)
            // A held Backspace trims to empty and stops there: the repeat never closes the entry.
            HardwareKeyAction.HeldBackspace ->
                if (entry.letters.isEmpty()) entryStep(entry, handled = false) else entryStep(RebusField.backspace(entry))
            HardwareKeyAction.CloseFan, HardwareKeyAction.CloseClueList -> entryStep(entry, handled = false)
            // Escape cancels: nothing written, the square as it was, the cursor in place (R12).
            HardwareKeyAction.CancelRebus -> KeyStep(here, close(mode))
        }
    }

    /** Done and Return (R12): write the entry and step on exactly as a typed letter in its
     *  square would. An empty or unchanged entry writes nothing and the cursor stays (R14, R16). */
    private fun done(env: InputEnv, mode: KeyMode, entry: RebusEntry): KeyStep {
        val write = RebusField.write(entry) ?: return KeyStep(env.selection, close(mode))
        val placed = InputActions.rebus(env.copy(selection = GridSelection(entry.cell, env.selection.isAcross)), write.value)
        return KeyStep(placed.selection, close(mode), placed.mutations, pencilWrite = mode.pencil)
    }
}
