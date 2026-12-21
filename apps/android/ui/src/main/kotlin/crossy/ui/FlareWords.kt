// What a flare says (design/solve/FLARE.md F5, F11, F12, F14, F15, F18), each line one whole catalog
// sentence (room.flare, solve.clueTag, solve.clueName, common.list), so a translation reorders and
// rewords without a code change. A person never sees or hears the word "flare": on screen someone is
// here, and the sender called the room.

package crossy.ui

import crossy.ui.copy.Copy

/** The words for the callers of one flare and its clue. [nameOf] is the roster's display name, null for
 *  someone the roster does not know (F15: an unnamed person). */
class FlareWords(
    private val callers: List<FlareCaller>,
    private val clue: FlareClue,
    private val nameOf: (String) -> String?,
) {
    private val names: String get() = CopyLists.names(callers.map { nameOf(it.userId)?.takeIf(String::isNotBlank) ?: Copy.room.unnamedPerson })

    /** "Mara is here", "Mara and Jun are here" (F11, F14). */
    val here: String get() = Copy.room.flare.here(names = names, count = callers.size)

    /** The clue's short label, "12A" (F11). */
    val tag: String get() = Copy.solve.clueTag(number = clue.number, direction = directionCode(clue.isAcross))

    /** The line's spoken action, "Go to 12 Across" (F12). */
    val goTo: String get() = Copy.room.flare.goTo(label = label(clue))

    /** The low-priority announcement, "Mara is here, on 12 Across: Giver, no strings" (F18). */
    val announce: String
        get() = Copy.room.flare.announce(names = names, count = callers.size, label = label(clue), clue = clue.text)

    companion object {
        /** The clue's spoken name, "12 Across". */
        fun label(clue: FlareClue): String = Copy.solve.clueName(number = clue.number, direction = directionCode(clue.isAcross))

        /** The way back, "Back to 3 Down", named by the clue the viewer left (F12). */
        fun back(left: FlareClue): String = Copy.room.flare.back(label = label(left))

        /** The sender's quiet line, "Called the room to 12 Across" (F5). */
        fun sent(clue: FlareClue): String = Copy.room.flare.sent(label = label(clue))
    }
}
