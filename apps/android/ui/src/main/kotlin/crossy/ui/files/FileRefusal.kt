// Why a puzzle file was not added, and the one plain sentence for it: the website's sentences, in the same words
// (apps/web/src/newGame/refusals.ts). Never the code or the server's own prose. The twin of iOS FileRefusal.

package crossy.ui.files

import crossy.protocol.APIErrorCode
import crossy.ui.copy.Copy

sealed interface FileRefusal {
    /** The server's code and what the code carries (PROTOCOL.md section 12, "Puzzle files"). Null is a code nobody
     *  here knows. */
    data class Server(val code: APIErrorCode?, val clues: Int? = null, val kind: String? = null) : FileRefusal

    /** Nobody answered: the server, or whoever keeps the file for the phone. */
    data object Offline : FileRefusal

    /** The phone could not read the file. */
    data object Unreadable : FileRefusal

    /** No puzzle file, by the end of its name. */
    data class OtherFormat(val end: String) : FileRefusal

    /** Sending the same file again may be answered otherwise: nothing was said about the file itself. */
    val mayPass: Boolean
        get() = when (this) {
            Offline -> true
            is Server -> code == null || code == APIErrorCode.INTERNAL || code == APIErrorCode.RATE_LIMITED || code == APIErrorCode.UNAUTHORIZED
            Unreadable, is OtherFormat -> false
        }

    val sentence: String
        get() = when (this) {
            Offline -> Copy.common.errors.network
            Unreadable -> Copy.create.error.fileRead
            is OtherFormat -> Copy.create.file.otherFormat(kind = end)
            is Server -> sentence()
        }

    private fun Server.sentence(): String {
        val file = Copy.create.file
        val error = Copy.create.error
        return when (code) {
            APIErrorCode.VALIDATION, APIErrorCode.UNKNOWN_FORMAT -> file.notAPuzzle
            APIErrorCode.FILE_TOO_BIG -> file.tooBig
            APIErrorCode.FILE_DAMAGED -> if (clues != null && clues > 0) file.cutShort(count = clues) else file.damaged
            APIErrorCode.PUZZLE_LOCKED -> file.locked
            APIErrorCode.SOLUTION_MISSING -> file.noAnswers
            APIErrorCode.NOT_A_CROSSWORD -> file.otherKind(kind = kind.orEmpty())
            APIErrorCode.BARRED_GRID -> file.barred
            APIErrorCode.CLUES_MISMATCH -> file.clues
            APIErrorCode.UNSOLVABLE_CELL -> error.unsolvableSquare
            APIErrorCode.REBUS_TOO_LONG -> error.rebusTooLong(max = MOST_LETTERS_IN_A_SQUARE)
            APIErrorCode.OVERSIZE_GRID -> error.oversizeGrid(size = WIDEST_GRID)
            APIErrorCode.AMBIGUOUS_SOLUTION -> error.ambiguousSolution
            APIErrorCode.DEGENERATE_GRID -> error.degenerateGrid
            APIErrorCode.DIAGRAMLESS -> error.diagramless
            APIErrorCode.FULL_ACCOUNT_REQUIRED -> error.fullAccountRequired
            APIErrorCode.UNAUTHORIZED -> Copy.common.errors.unauthorized
            else -> error.notAdded
        }
    }
}

/** The server's own limits, which two of the sentences name. */
private const val MOST_LETTERS_IN_A_SQUARE = 10
private const val WIDEST_GRID = 25
