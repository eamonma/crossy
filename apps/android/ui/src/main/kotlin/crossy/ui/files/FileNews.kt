// What became of the files somebody opened: how many were added, and a line for each that needs a word, which were not
// added and why, and what an added one lost. One file that was added whole is on the page, and needs no words. The twin
// of iOS FileNews and of apps/web/src/newGame/FileNews.tsx.

package crossy.ui.files

import crossy.protocol.LeftOut
import crossy.protocol.PuzzleView
import crossy.ui.CopyLists
import crossy.ui.copy.Copy

/** What the server said of a file, or what the phone did. */
sealed interface FileAnswer {
    data class Added(val view: PuzzleView) : FileAnswer
    data class Refused(val why: FileRefusal) : FileAnswer
}

class FileNews(answers: List<Pair<String, FileAnswer>>) {
    data class Line(
        /** The file's name, or nothing where the phone gave none. */
        val file: String,
        val says: String,
        val isRefusal: Boolean,
    )

    private val opened = answers.size

    /** The puzzles that are in the person's list now, in the order their files were opened. One they had already is among
     *  them. */
    val puzzleIds: List<String> = answers.mapNotNull { (_, answer) -> (answer as? FileAnswer.Added)?.view?.puzzleId }

    val lines: List<Line> = answers.mapNotNull { (file, answer) ->
        when (answer) {
            is FileAnswer.Refused -> Line(file, answer.why.sentence, isRefusal = true)
            is FileAnswer.Added -> says(answer.view)?.let { Line(file, it, isRefusal = false) }
        }
    }.sortedByDescending { it.isRefusal }

    /** Something has to be read before the puzzles are looked at. */
    val hasRefusals: Boolean get() = lines.firstOrNull()?.isRefusal == true

    /** Some were not added, and may be if they are sent again. */
    val canTryAgain: Boolean = answers.any { (_, answer) -> answer is FileAnswer.Refused && answer.why.mayPass }

    val isFailure: Boolean get() = puzzleIds.isEmpty()

    /** Over the lines of several files. */
    val head: String? get() = if (opened > 1) count else null

    /** The whole of it in one line, for somebody who is not looking at their puzzles. */
    val sentence: String get() = if (opened == 1 && isFailure) lines.single().says else count

    private val count: String
        get() {
            if (isFailure) return Copy.create.add.noneAdded
            val added = Copy.create.add.added(count = puzzleIds.size)
            return if (opened == puzzleIds.size) added else "$added · ${Copy.create.add.notAdded(count = opened - puzzleIds.size)}"
        }

    companion object {
        /** Nothing was added of a puzzle that was there already, and so nothing was left out of it now. */
        private fun says(view: PuzzleView): String? = if (view.duplicate) Copy.create.add.already else without(view.leftOut)

        /** What did not come along. A name nobody here knows is said once, as something. */
        internal fun without(leftOut: List<String>): String? =
            if (leftOut.isEmpty()) null
            else Copy.create.add.without(things = CopyLists.names(leftOut.map { phrase(LeftOut.fromWire(it)) }.distinct()))

        private fun phrase(one: LeftOut?): String {
            val left = Copy.create.left
            return when (one) {
                LeftOut.LETTERS -> left.letters
                LeftOut.SHADES -> left.shades
                LeftOut.AREAS -> left.areas
                LeftOut.MARKS -> left.marks
                LeftOut.GAPS -> left.gaps
                LeftOut.NUMBERS -> left.numbers
                LeftOut.PICTURES -> left.pictures
                LeftOut.SOUNDS -> left.sounds
                LeftOut.EXPLANATIONS -> left.explanations
                LeftOut.DIFFICULTY -> left.difficulty
                LeftOut.WORDS -> left.words
                null -> left.other
            }
        }
    }
}
