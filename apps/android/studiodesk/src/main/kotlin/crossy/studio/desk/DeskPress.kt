package crossy.studio.desk

import crossy.studio.Unlogged
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive

/** Something a maker does, as the desk takes it (`Press` in packages/studio-desk/src/host/desk.ts). */
class DeskPress internal constructor(internal val json: JsonObject) : Unlogged() {
    val isKey: Boolean get() = json["do"] == JsonPrimitive("key")

    companion object {
        /** A button or a menu's row, by its id: "fill.accept". */
        fun command(id: String) = press("command", "id" to JsonPrimitive(id))

        /** A key by the name a browser gives it: "A", "Backspace", ".", "ArrowLeft", "Tab", " ". */
        fun key(key: String, shift: Boolean = false) = press("key", "key" to JsonPrimitive(key), "shift" to JsonPrimitive(shift))
        fun square(square: Int) = press("square", "square" to JsonPrimitive(square))
        fun area(anchor: Int, focus: Int) = press("area", "anchor" to JsonPrimitive(anchor), "focus" to JsonPrimitive(focus))

        /** Black squares, in or out. */
        fun draw(adding: Boolean, squares: List<Int>) =
            press("draw", "adding" to JsonPrimitive(adding), "squares" to JsonArray(squares.map(::JsonPrimitive)))

        /** Go to an entry, by its place in the puzzle's entries. */
        fun entry(entry: Int) = press("entry", "entry" to JsonPrimitive(entry))
        fun nextEntry() = press("nextEntry", "by" to JsonPrimitive(1))
        fun previousEntry() = press("nextEntry", "by" to JsonPrimitive(-1))

        /** The next entry with letters and no clue. */
        fun nextClue() = press("nextClue")

        /** The button beside something that is said, and putting it away. */
        fun way(key: String) = press("way", "key" to JsonPrimitive(key))
        fun dismiss(key: String) = press("dismiss", "key" to JsonPrimitive(key))

        // MARK: A theme entry

        fun lift(letters: String) = press("lift", "letters" to JsonPrimitive(letters))
        fun hold(row: Int, col: Int) = press("hold", "row" to JsonPrimitive(row), "col" to JsonPrimitive(col))
        fun addTheme(answer: String) = press("addTheme", "answer" to JsonPrimitive(answer))
        fun removeTheme(letters: String) = press("removeTheme", "letters" to JsonPrimitive(letters))
        fun revealer(letters: String, isOn: Boolean) = change(
            "setAnswer",
            "letters" to JsonPrimitive(letters),
            "fields" to JsonObject(mapOf("revealer" to if (isOn) JsonPrimitive(true) else JsonNull)),
        )

        // MARK: Words that fit, and fixes

        /** List the words that fit the entry the cursor is in, and go on doing so. Null: stop. */
        fun listWords(limit: Int?) = press("listWords", "limit" to JsonPrimitive(limit))
        fun word(word: String) = press("word", "word" to JsonPrimitive(word))
        fun excludeWord(word: String) = press("excludeWord", "word" to JsonPrimitive(word))
        fun allowWord(word: String) = change("allow", "word" to JsonPrimitive(word))
        fun findFixes() = press("findFixes")
        fun fix(fix: Int) = press("fix", "fix" to JsonPrimitive(fix))
        fun retryWords() = press("retryWords")
        fun placed() = press("placed")

        // MARK: Clues

        fun writeClue(text: String) = press("writeClue", "text" to JsonPrimitive(text))
        fun leaveClue() = press("leaveClue")
        fun useOffer() = press("useOffer")
        fun ignoreClueWarning(id: String) = press("ignoreClueWarning", "id" to JsonPrimitive(id))

        /** The next entry pressed has its name put in the clue, where the caret is. */
        fun nameEntry(caret: Int) = press("nameEntry", "caret" to JsonPrimitive(caret))

        // MARK: The puzzle itself

        /** A warning in Review. */
        fun ignore(id: String, isIgnored: Boolean) =
            press("ignore", "id" to JsonPrimitive(id), "ignored" to JsonPrimitive(isIgnored))
        fun symmetry(symmetry: String) =
            change("setRule", "rules" to JsonObject(mapOf("symmetry" to JsonPrimitive(symmetry))))
        fun minScore(score: Int) = change("setAutofill", "settings" to JsonObject(mapOf("minScore" to JsonPrimitive(score))))

        // One step for as long as somebody goes on typing.
        fun title(title: String) = meta("title", title)
        fun byline(byline: String) = meta("byline", byline)

        /** To whoever solves the puzzle. */
        fun note(note: String) = meta("blurb", note)

        /** The names that came with a file are the maker's, alone or with others. */
        fun ownNames() = change("ownNames")

        private fun meta(field: String, text: String) =
            change("setMeta", "meta" to JsonObject(mapOf(field to JsonPrimitive(text))), join = field)

        private fun press(what: String, vararg about: Pair<String, JsonElement>) =
            DeskPress(JsonObject(mapOf("do" to JsonPrimitive(what)) + about))

        /** A command of packages/studio. */
        private fun change(type: String, vararg about: Pair<String, JsonElement>, join: String? = null): DeskPress {
            val command = JsonObject(mapOf("type" to JsonPrimitive(type)) + about)
            return press("change", *listOfNotNull("command" to command, join?.let { "join" to JsonPrimitive(it) }).toTypedArray())
        }
    }
}

@Serializable
data class DeskPressed(
    val changed: Boolean,
    /** What was refused, in words. */
    val refused: String?,
)

/** How the cursor moves as someone types: the same choices as in a room, by the desk's names. */
@Serializable
data class DeskTyping(
    val skipFilledInWord: Boolean,
    val endOfWord: EndOfWord,
    val backspaceIntoPreviousWord: Boolean,
    val space: Space,
    val skipFinishedClues: Boolean,
) {
    @Serializable
    enum class EndOfWord {
        @SerialName("first-blank") FIRST_BLANK,
        @SerialName("next-clue") NEXT_CLUE,
    }

    @Serializable
    enum class Space {
        @SerialName("clear-and-advance") CLEAR_AND_ADVANCE,
        @SerialName("switch-direction") SWITCH_DIRECTION,
    }
}

/** A new puzzle, for `StudioDesk.create`. */
@Serializable
data class DeskNewPuzzle(
    val rows: Int,
    val cols: Int,
    val preset: String,
    val symmetry: String,
    /** As a maker writes them. */
    val themeEntries: List<String>,
) : Unlogged()
