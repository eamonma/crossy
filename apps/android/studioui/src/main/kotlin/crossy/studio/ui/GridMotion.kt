package crossy.studio.ui

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.runtime.withFrameNanos
import crossy.studio.desk.DeskAutofill
import crossy.studio.desk.DeskPuzzle
import crossy.studio.desk.DeskState
import crossy.studio.desk.DeskStory
import kotlinx.coroutines.flow.first
import kotlin.math.abs
import kotlin.math.min

/**
 * The grid's letters and black squares on their way to where the puzzle has them. The search tells what it did step by step, and
 * the grid plays that: close behind a search that is running, and over a moment once it has ended. The letters are the puzzle's
 * when the last of them is in the grid, which is what `onPlaced` says.
 *
 * Less motion: letters come in together, where they are, once the search has ended, and nothing is played.
 */
internal class GridMotion(private val onStory: suspend (from: Int) -> DeskStory?, private val onPlaced: () -> Unit) {
    var scene: GridScene? = null
        private set
    var hasLessMotion = false

    /** Goes up with every frame. Only the drawing reads it, so a letter on its way draws the grid again and no more. */
    var frame by mutableIntStateOf(0)
        private set

    /** Something is on its way. */
    var isAwake by mutableStateOf(false)
        private set

    private var play: FillPlay? = null

    /** The step of the story the grid has been told of. Null: none is being played. */
    private var told: Int? = null
    private var hasEnded = false

    suspend fun hear(state: DeskState) {
        val puzzle = state.puzzle ?: return
        val run = state.autofill?.run
        val begins = told == null && run?.status == DeskAutofill.Run.Status.WORKING && run.kind == DeskAutofill.Run.Kind.FILL
        // Letters that were waiting go in before another search begins, and what a search was drawing goes before the letters it left
        // are drawn.
        if (!begins) follow(puzzle, run)
        if (play == null) take(puzzle, state)
        if (begins) follow(puzzle, run)
    }

    private suspend fun follow(puzzle: DeskPuzzle, run: DeskAutofill.Run?) {
        val isWorking = run?.status == DeskAutofill.Run.Status.WORKING
        if (run == null || !isWorking && run.placed) {
            // It is over with nothing left to draw, or was let go.
            told = null
            play = null
            return
        }
        if (run.kind != DeskAutofill.Run.Kind.FILL) return if (isWorking) Unit else onPlaced()
        val from = told
        if (from == null) {
            // It ended with nobody looking.
            if (!isWorking) return onPlaced()
            begin(puzzle, run, onStory(0))
        } else if (!hasEnded) {
            onStory(from)?.let {
                play?.tell(it)
                told = it.next
            }
        }
        if (!isWorking && !hasEnded) {
            hasEnded = true
            scene?.let { if (hasLessMotion) play?.jump(it) else play?.finish() }
        }
        isAwake = true
    }

    private fun begin(puzzle: DeskPuzzle, run: DeskAutofill.Run, story: DeskStory?) {
        val scene = scene ?: GridScene.of(puzzle).also { scene = it }
        // What an earlier search suggested there leaves as this one begins.
        val again = puzzle.suggested.filter { run.squares == null || it in run.squares!! }.toSet()
        val own = puzzle.letters.indices.filter { puzzle.letters[it].isNotEmpty() && it !in again }.toSet()
        play = FillPlay(puzzle.cols, own).apply {
            story?.let(::tell)
            // A search that was going on before this grid was on screen goes on from what it came to.
            if (story != null && story.next > 0) passOver()
        }
        told = story?.next ?: 0
        hasEnded = false
        again.forEach { scene.write(it, "", isOwn = false) }
    }

    /**
     * The puzzle changed, and whatever is not yet as the puzzle has it goes there: an entry's letters one after another from its
     * first square, and anything wider outward from the cursor.
     */
    private fun take(puzzle: DeskPuzzle, state: DeskState) {
        val scene = scene?.takeIf { it.count == puzzle.letters.size } ?: GridScene.of(puzzle).also {
            scene = it
            frame += 1
        }
        fun isOwn(square: Int) = square !in puzzle.suggested
        val letters = puzzle.letters.indices.filter {
            scene.wanted(it) != puzzle.letters[it] || puzzle.letters[it].isNotEmpty() && scene.isOwn(it) != isOwn(it)
        }
        val blocks = puzzle.letters.indices.filter {
            val isOn = it in puzzle.blocks
            scene.isBlack(it) != isOn || isOn && scene.isLoose(it) != it in puzzle.suggestedBlocks
        }
        if (letters.isEmpty() && blocks.isEmpty()) return
        fun away(square: Int, from: Int) = abs(square % puzzle.cols - from % puzzle.cols) + abs(square / puzzle.cols - from / puzzle.cols)
        val (cursor, entry) = (state.place?.cursor ?: 0) to state.entry?.squares.orEmpty()
        val isAlong = entry.containsAll(letters)
        for (square in letters) {
            val delay = if (hasLessMotion || letters.size == 1) 0f else if (isAlong) entry.indexOf(square) * 22f else min(380f, away(square, cursor) * 16f)
            if (scene.wanted(square) == puzzle.letters[square]) scene.keep(square, isOwn(square), delay)
            else scene.write(square, puzzle.letters[square], isOwn(square), delay, from = if (letters.size == 1 && isOwn(square)) AT_THE_PRESS else 0f)
        }
        val middle = puzzle.rows / 2 * puzzle.cols + puzzle.cols / 2
        for (square in blocks) {
            val delay = if (hasLessMotion || blocks.size <= FEW) 0f else min(420f, away(square, middle) * 18f)
            scene.blacken(square, square in puzzle.blocks, square in puzzle.suggestedBlocks, delay)
        }
        isAwake = true
    }

    /** For as long as the grid is on screen. */
    suspend fun run() {
        while (true) {
            snapshotFlow { isAwake }.first { it }
            var last = withFrameNanos { it }
            while (isAwake) withFrameNanos { now ->
                // A frame that was missed does not make the next one jump.
                step(min((now - last) / 1_000_000f, 50f))
                last = now
            }
        }
    }

    fun step(time: Float) {
        val scene = scene ?: return
        // With less motion a search that goes on is told of by the card, and not by letters that come and go.
        if (hasEnded || !hasLessMotion) play?.step(time, scene)
        scene.step(time)
        frame += 1
        if (hasEnded && play?.isDone == true) {
            play = null
            told = null
            hasEnded = false
            onPlaced()
        }
        isAwake = play != null || !scene.isStill
    }

    private companion object {
        /** How far in a letter is that somebody typed: it is there at the press. */
        const val AT_THE_PRESS = 0.72f

        /** More black squares than a hand puts in at once. */
        const val FEW = 8
    }
}

/** The puzzle as it is, with no movement. */
private fun GridScene.Companion.of(puzzle: DeskPuzzle) = GridScene(puzzle.letters.size).apply {
    puzzle.letters.forEachIndexed { square, letter -> if (letter.isNotEmpty()) write(square, letter, square !in puzzle.suggested) }
    puzzle.blocks.forEach { blacken(it, isOn = true, isLoose = it in puzzle.suggestedBlocks) }
    settle()
}
