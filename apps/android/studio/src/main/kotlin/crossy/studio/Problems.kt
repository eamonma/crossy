package crossy.studio

/** What stops a puzzle being published (design/studio/ARCHITECTURE.md, section 5.1). The words are the copy catalog's. */
enum class ProblemCode {
    SQUARE_EMPTY,

    /** A letter is still a suggestion (INV-S12). */
    SUGGESTION_NOT_ACCEPTED,

    /** A filled entry has no clue. An entry that is not filled is counted by its empty squares. */
    CLUE_MISSING,

    /** An entry's clue came from elsewhere and was not accepted (INV-S12). */
    CLUE_NOT_ACCEPTED,

    /** A clue names an entry that has gone. */
    CLUE_REFERENCE_MISSING,

    /** Counts are on and nobody has written the answer down. */
    ANSWER_FORM_GUESSED,
    TITLE_MISSING,

    /** A name on the puzzle came in with a file, and the maker has not said that it is theirs. */
    NAME_FROM_FILE,

    /** A room cannot play these yet. */
    NOT_PLAYABLE_BARS,
    NOT_PLAYABLE_GIVEN,
    OVERSIZE_GRID,
}

/** One for each code, with everything it is about. */
data class Problem(
    val code: ProblemCode,
    val squares: List<Int> = emptyList(),
    val entries: List<Place> = emptyList(),
    /** `OVERSIZE_GRID`: its rows and columns. */
    val size: Pair<Int, Int>? = null,
    /** `NAME_FROM_FILE`: the names as they stand. */
    val names: NamesFromFile? = null,
)

/** Null: that line was written here, or there is none. */
data class NamesFromFile(val byline: String?, val copyright: String?) : Unlogged()

/** The most rows or columns a room plays (DESIGN.md, D13). */
internal const val PLAYABLE_SIDE = 25

/** Every error of the puzzle. Pinned by vectors/studio/check.json; the twin of `check` in packages/studio/src/check.ts. */
fun problemsOf(document: StudioDocument): List<Problem> = problemsOf(document, PuzzleEntries(document))

internal fun problemsOf(document: StudioDocument, entries: PuzzleEntries): List<Problem> = buildList {
    fun squares(code: ProblemCode, isWrong: (Square) -> Boolean) {
        val found = document.squares.indices.filter { document.squares[it].isOpen && isWrong(document.squares[it]) }
        if (found.isNotEmpty()) add(Problem(code, squares = found))
    }
    fun answers(code: ProblemCode, isWrong: (AnswerRecord?) -> Boolean) {
        val found = entries.all.filter { it.letters != null && isWrong(document.answers[it.letters]) }
        if (found.isNotEmpty()) add(Problem(code, entries = found.map { it.place }))
    }

    squares(ProblemCode.SQUARE_EMPTY) { it.fill == null }
    squares(ProblemCode.SUGGESTION_NOT_ACCEPTED) { it.isSuggested }
    answers(ProblemCode.CLUE_MISSING) { it?.shownClue == null }
    answers(ProblemCode.CLUE_NOT_ACCEPTED) { it?.shownClue?.isAccepted == false }
    answers(ProblemCode.CLUE_REFERENCE_MISSING) { record ->
        val references = record?.shownClue?.parts.orEmpty().filterIsInstance<CluePart.Reference>()
        references.any { it.place?.let(entries::numberAt) == null }
    }
    if (document.printsCounts) answers(ProblemCode.ANSWER_FORM_GUESSED) { it?.count == null }
    if (trimmed(document.title).isEmpty()) add(Problem(ProblemCode.TITLE_MISSING))
    if (document.isBylineFromFile || document.isCopyrightFromFile) {
        val names = NamesFromFile(
            byline = document.byline.takeIf { document.isBylineFromFile },
            copyright = document.copyright.takeIf { document.isCopyrightFromFile },
        )
        add(Problem(ProblemCode.NAME_FROM_FILE, names = names))
    }
    squares(ProblemCode.NOT_PLAYABLE_BARS) { it.hasBar }
    squares(ProblemCode.NOT_PLAYABLE_GIVEN) { it.isGiven }
    if (document.rows > PLAYABLE_SIDE || document.cols > PLAYABLE_SIDE) {
        add(Problem(ProblemCode.OVERSIZE_GRID, size = document.rows to document.cols))
    }
}
