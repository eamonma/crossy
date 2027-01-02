package crossy.studio.desk

import crossy.studio.StudioDocument
import crossy.studio.Unlogged
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.decodeFromJsonElement

/** What there is to draw. A part that is not among those the screen shows is as it last was. */
data class DeskState(
    /** Null until a puzzle has been opened. */
    val puzzle: DeskPuzzle? = null,
    val place: DeskPlace? = null,
    val hand: DeskHand? = null,
    val says: List<DeskSaying> = emptyList(),
    val autofill: DeskAutofill? = null,
    val words: DeskWords? = null,
    val clues: DeskClues? = null,
    val review: DeskReview? = null,
    /** Of the commands with a button on screen, those that belong where the maker is, by their ids. */
    val commands: Map<String, DeskCommand> = emptyMap(),
    /** The desk cannot be had. Presses wait for it, and everything said above is as it was. */
    val trouble: EngineTrouble? = null,
    /** The system ended a search, and the grid is as it was. Until the next press. */
    val hasLostSearch: Boolean = false,
) : Unlogged() {
    internal val isSearching: Boolean
        get() = autofill?.run?.status == DeskAutofill.Run.Status.WORKING ||
            autofill?.fixes?.status == DeskAutofill.Fixes.Status.LOOKING

    /** Nothing is begun that only the desk knows of, and that would go with it. */
    internal val isAtRest: Boolean
        get() = hand == null && !isSearching && place?.isPlain != false

    /** As it is once the process has gone: no word list and no search. What was found in the grid stays on screen. */
    internal fun withoutFiller() = copy(
        autofill = autofill?.copy(
            run = null,
            words = DeskAutofill.Words(DeskAutofill.Words.Status.LOADING, share = null),
            fixes = DeskAutofill.Fixes(DeskAutofill.Fixes.Status.IDLE, emptyList(), says = null),
        ),
    )

    /** With what is new. A part with nothing in it is there, and is null. */
    internal fun with(read: JsonObject): DeskState {
        fun isNew(part: DeskPart) = part.word in read
        return copy(
            puzzle = if (isNew(DeskPart.PUZZLE)) read.part(DeskPart.PUZZLE) else puzzle,
            place = if (isNew(DeskPart.PLACE)) read.part(DeskPart.PLACE) else place,
            hand = if (isNew(DeskPart.HAND)) read.part(DeskPart.HAND) else hand,
            says = if (isNew(DeskPart.SAYS)) read.part<List<DeskSaying>>(DeskPart.SAYS).orEmpty() else says,
            autofill = if (isNew(DeskPart.AUTOFILL)) read.part(DeskPart.AUTOFILL) else autofill,
            words = if (isNew(DeskPart.WORDS)) read.part(DeskPart.WORDS) else words,
            clues = if (isNew(DeskPart.CLUES)) read.part(DeskPart.CLUES) else clues,
            review = if (isNew(DeskPart.REVIEW)) read.part(DeskPart.REVIEW) else review,
            commands = read["commands"]?.let { deskJson.decodeFromJsonElement<List<DeskCommand>>(it) }?.associateBy { it.id } ?: commands,
        )
    }
}

internal val deskJson = Json {
    ignoreUnknownKeys = true
    // The desk leaves out some of what is nothing.
    explicitNulls = false
}

private inline fun <reified T> JsonObject.part(part: DeskPart): T? = deskJson.decodeFromJsonElement<T?>(getValue(part.word))

/** A puzzle to open, and where it was left. */
data class PuzzleToOpen(
    val id: String,
    val document: JsonElement?,
    /** Its undo steps, as `StudioDesk.steps` gave them. */
    val history: String? = null,
    val at: At? = null,
    val typing: DeskTyping? = null,
    /** Letters that were found wait for `DeskPress.placed`, so that the app can draw how they came. */
    val draws: Boolean = false,
) : Unlogged() {
    data class At(val cursor: Int, val direction: DeskDirection)
}

/** The document as the desk has it now, and its undo steps when they are known. */
internal class Snapshot(val puzzle: PuzzleToOpen, val document: StudioDocument, val steps: String?)

enum class OpenedPuzzle {
    OPEN,

    /** It needs a newer version of the app, or cannot be read. */
    MADE_BY_NEWER,
    DAMAGED,

    /** The desk cannot be had: `DeskState.trouble` says why. */
    NO_DESK,
}
