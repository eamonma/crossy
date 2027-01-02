// What there is to draw, as `read` gives it (packages/studio-desk/src/host/view.ts and desk.ts). Every field is the desk's,
// under the desk's own name, and nothing is worked out here. None of it is printed (INV-S11).
package crossy.studio.desk

import crossy.studio.Unlogged
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

enum class DeskPart(internal val word: String) {
    PUZZLE("puzzle"), PLACE("place"), HAND("hand"), SAYS("says"), AUTOFILL("autofill"), WORDS("words"), CLUES("clues"),
    REVIEW("review"),
}

@Serializable
enum class DeskStep {
    @SerialName("theme") THEME,
    @SerialName("fill") FILL,
    @SerialName("clues") CLUES,
    @SerialName("review") REVIEW,
}

@Serializable
enum class DeskDirection(internal val word: String) {
    @SerialName("across") ACROSS("across"),
    @SerialName("down") DOWN("down"),
}

@Serializable
data class DeskAt(val dir: DeskDirection, val row: Int, val col: Int)

// MARK: The puzzle

@Serializable
data class DeskPuzzle(
    val id: String,
    val editable: Boolean,
    val cols: Int,
    val rows: Int,
    val blocks: Set<Int>,
    val voids: Set<Int>,
    val suggestedBlocks: Set<Int>,
    /** By square. "" where there is none. */
    val letters: List<String>,
    val suggested: Set<Int>,
    val circled: Set<Int>,
    val shaded: Set<Int>,
    val locked: Set<Int>,
    val theme: Set<Int>,
    /** Across then down, each by number. */
    val entries: List<Entry>,
    val themeEntries: List<ThemeEntry>,
    val left: Left,
    /** The step to open on, when nobody has chosen one. */
    val firstStep: DeskStep,
    val numbers: Numbers,
    val title: String,
    val byline: String,
    val rules: Rules,
    val minScore: Int,
    val excluded: List<String>,
    /** Warnings about the black squares alone. */
    val pattern: List<PatternWarning>,
) : Unlogged() {
    @Serializable
    data class Entry(
        val dir: DeskDirection,
        val row: Int,
        val col: Int,
        val number: Int,
        /** "17 Across", and "17A". */
        val name: String,
        val tag: String,
        val squares: List<Int>,
        /** Null until every square has a letter. */
        val letters: String?,
        /** "S?AR". */
        val pattern: String,
        /** The entries that cross it, by their place among the entries. */
        val crossings: List<Int>,
        val locked: Boolean,
        val themeEntry: Boolean,
        val revealer: Boolean,
        val clue: Clue?,
        val offer: Offer?,
    ) : Unlogged()

    @Serializable
    data class Clue(val id: String, val text: String, val state: String, val accepted: Boolean) : Unlogged()

    /** A clue the answer had when it was spelled another way. */
    @Serializable
    data class Offer(val letters: String, val text: String) : Unlogged()

    @Serializable
    data class ThemeEntry(
        val letters: String,
        val written: String,
        val revealer: Boolean,
        val required: Boolean,
        /** Its place among the entries. Null: it is not in the grid. */
        val entry: Int?,
        val tooLong: Boolean,
    ) : Unlogged()

    /** How many things each step has left. No theme entries: `theme` is null. */
    @Serializable
    data class Left(val theme: Int?, val fill: Int, val clues: Int, val review: Int)

    @Serializable
    data class Numbers(
        val wordCount: Int,
        val blackSquares: Int,
        val openSquares: Int,
        val filledSquares: Int,
        val filledEntries: Int,
        val cluedEntries: Int,
        val suggestedSquares: Int,
        val uncheckedSquares: Int,
    )

    @Serializable
    data class Rules(
        val preset: String,
        val symmetry: String,
        val minEntryLength: Int,
        val uncheckedAllowed: Boolean,
        val connected: Boolean,
        val maxWordCount: Int?,
        val enumerations: Boolean,
    )

    @Serializable
    data class PatternWarning(val code: String, val text: String, val squares: List<Int>)
}

// MARK: The maker

@Serializable
data class DeskPlace(
    val cursor: Int,
    val direction: DeskDirection,
    /** The entry the cursor is in and the one that crosses it there, by their place among the entries. */
    val entry: Int?,
    val crossing: Int?,
    val area: List<Int>?,
    val selecting: Boolean,
    val tool: Tool,
    val trying: Trying?,
    val rebus: String?,
    val asking: Asking?,
) : Unlogged() {
    /** A cursor and nothing begun. */
    internal val isPlain: Boolean
        get() = area == null && tool == Tool.SELECT && trying == null && rebus == null && asking == null

    @Serializable
    enum class Tool {
        @SerialName("select") SELECT,
        @SerialName("blackSquares") BLACK_SQUARES,
    }

    @Serializable
    data class Trying(val squares: List<Int>, val values: List<String>) : Unlogged()

    /** The grid is asked for an entry, for the clue of this one. */
    @Serializable
    data class Asking(val aim: Aim?)

    @Serializable
    data class Aim(val square: Int, val direction: DeskDirection)
}

/** A theme entry held over the grid. */
@Serializable
data class DeskHand(
    val letters: String,
    val to: DeskAt,
    val squares: List<Int>,
    val from: DeskAt?,
    /** The theme entry that balances it, which goes where it goes. */
    val pair: Pair?,
    val effect: Effect,
    /** What putting it down does, in words, or why it cannot be. "" when it only fills empty squares. */
    val says: String,
    /** Entries it fits as they are, best first. */
    val places: List<Int>,
) : Unlogged() {
    @Serializable
    data class Pair(val letters: String, val to: DeskAt, val squares: List<Int>) : Unlogged()

    @Serializable
    data class Effect(
        /** It can be put down here. When it cannot, `squares` are in the way. */
        val can: Boolean,
        val clears: List<Int>? = null,
        val changes: Int? = null,
        val adds: List<Int>? = null,
        val removes: List<Int>? = null,
        val leaves: List<String>? = null,
        val squares: List<Int>? = null,
    ) : Unlogged()
}

/**
 * Something said: a refusal goes at the next press, news when another step is made, and what is so for now when it is no
 * longer so.
 */
@Serializable
data class DeskSaying(
    val kind: Kind,
    val key: String,
    val text: String,
    /** The name of a button beside it. */
    val way: String?,
) : Unlogged() {
    @Serializable
    enum class Kind {
        @SerialName("refusal") REFUSAL,
        @SerialName("news") NEWS,
        @SerialName("now") NOW,
    }
}

/** A command as it stands where the maker is. */
@Serializable
data class DeskCommand(
    val id: String,
    val title: String,
    /** For a button where the place says what it acts on. */
    val short: String,
    val group: String,
    val target: String,
    /** Why it cannot run. Null when it can. */
    val reason: String?,
    /** What else it does, in words. */
    val preview: String?,
    /** The letters it would take out, by square. */
    val loses: List<Int>,
    /** On or off, for a switch. */
    val checked: Boolean?,
) : Unlogged()

// MARK: Filling

@Serializable
data class DeskAutofill(
    val run: Run?,
    /** The word list. */
    val words: Words,
    /** Null until it is known, and while the black squares have changed since. */
    val survey: Survey?,
    val fixes: Fixes,
) : Unlogged() {
    @Serializable
    data class Run(
        val status: Status,
        val kind: Kind,
        val progress: Progress,
        /** The squares it may fill, when it was asked for some of them. */
        val squares: List<Int>? = null,
        /** "filled", "cannotBeFilled", "ranOutOfTime", "stopped" or "failed". */
        val ending: String?,
        /** The letters are in, or never will be. */
        val placed: Boolean,
        /** The grid has changed since it ended. */
        val stale: Boolean,
    ) {
        @Serializable
        enum class Status {
            @SerialName("working") WORKING,
            @SerialName("ended") ENDED,
        }

        @Serializable
        enum class Kind {
            @SerialName("fill") FILL,
            @SerialName("build") BUILD,
        }
    }

    @Serializable
    data class Progress(val filled: Int, val entries: Int, val hardest: List<DeskAt>, val arrangements: Int, val patterns: Int)

    @Serializable
    data class Words(val status: Status, val share: Double?) {
        @Serializable
        enum class Status {
            @SerialName("loading") LOADING,
            @SerialName("failed") FAILED,
            @SerialName("ready") READY,
        }
    }

    @Serializable
    data class Survey(
        val fillable: String,
        /** By entry: the words left for one that is not filled. */
        val words: List<Int?>,
        /** By square: how many letters still fit. */
        val letters: List<Int>,
    )

    @Serializable
    data class Fixes(val status: Status, val list: List<Fix>, val says: String?) : Unlogged() {
        @Serializable
        enum class Status {
            @SerialName("idle") IDLE,
            @SerialName("looking") LOOKING,
            @SerialName("done") DONE,
        }
    }

    @Serializable
    data class Fix(
        val text: String,
        /** What it takes from the puzzle. "" when nothing. */
        val cost: String,
        val squares: List<Int>,
        val works: String,
    ) : Unlogged()
}

@Serializable
data class DeskWords(
    /** The entry they are for, by its place among the entries. */
    val entry: Int,
    /** "idle", "looking" or "done". */
    val status: String,
    val behind: Boolean,
    /** How many fit. Null for an entry that is filled. */
    val heading: String?,
    /** Why none does. */
    val why: String?,
    /** What to say where the list is empty. */
    val none: String?,
    val list: List<Word>,
    /** The word last put in from the list. */
    val put: String?,
) : Unlogged() {
    @Serializable
    data class Word(
        val word: String,
        val score: Int,
        val works: Works,
        /** What it does to the entries that cross it. */
        val note: String?,
    ) : Unlogged()

    @Serializable
    enum class Works {
        @SerialName("yes") YES,
        @SerialName("notSure") NOT_SURE,
        @SerialName("no") NO,
    }
}

// MARK: Clues and Review

@Serializable
data class DeskClues(
    /** How far the clues are. */
    val heading: String,
    val counts: Counts,
    /** By entry: "notFilled", "noClue", "suggested", "warning", "draft" or "final". */
    val states: List<String>,
    /** By entry. */
    val warnings: List<List<Warning>>,
    /** The clue being written. Null where the entry is not filled. */
    val field: Field?,
) : Unlogged() {
    @Serializable
    data class Counts(
        val total: Int,
        val noClue: Int,
        val suggested: Int,
        val warning: Int,
        val draft: Int,
        val final: Int,
        val notFilled: Int,
    )

    @Serializable
    data class Warning(val id: String, val text: String, val entry: Int?) : Unlogged()

    @Serializable
    data class Field(
        val text: String,
        val final: Boolean,
        val accepted: Boolean,
        /** Where the caret goes, when the desk has just changed the text. */
        val caret: Int?,
    ) : Unlogged()
}

@Serializable
data class DeskReview(
    val ready: Boolean,
    val heading: String,
    val toDo: String?,
    /** What is wrong, then what is not done yet, then warnings. */
    val list: List<Row>,
    /** How many clues have warnings, in words. */
    val clues: String?,
) : Unlogged() {
    @Serializable
    data class Row(
        val id: String,
        val kind: Kind,
        val text: String,
        val advice: String?,
        /** The step where it is put right. */
        val about: DeskStep,
        val places: List<Place>,
        val ignored: Boolean,
    ) : Unlogged()

    @Serializable
    enum class Kind {
        @SerialName("error") ERROR,
        @SerialName("toFinish") TO_FINISH,
        @SerialName("warning") WARNING,
    }

    @Serializable
    data class Place(val square: Int, val dir: DeskDirection? = null)
}

/** What a search did to the letters, step by step (packages/studio-desk/src/host/story.ts). */
@Serializable
data class DeskStory(
    /**
     * Numbers end to end. A step is: 1 for a word that failed and else 0, the entry, how many squares changed, a square and its
     * letter's code for each (0: taken out), then how long the failed word is and its letters' codes.
     */
    val steps: List<Int>,
    /** The step to ask from next. */
    val next: Int,
    /** The squares of each entry the steps name. Told with the first step. */
    val entries: List<List<Int>>?,
    /** By square: the step that gave it the letter it ended with, or -1. Told once the search is over. */
    val settled: List<Int>?,
) : Unlogged()

/** What would become of what has been written so far as a new theme entry. */
@Serializable
data class DeskWritten(val letters: Int, val can: Boolean, val says: String)
