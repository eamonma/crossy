package crossy.studio.ui

import crossy.studio.desk.DeskStory
import kotlin.math.abs
import kotlin.math.exp
import kotlin.math.log2
import kotlin.math.max
import kotlin.math.min

/**
 * What autofill's search did to the letters, step by step, played into the grid: close behind a search that is running, and over a
 * moment once it has ended, slowly where a letter went in for good. The twin of apps/web/src/studio/motion/letterPlay.ts and of
 * the iPhone's StudioFillPlay. `own`: squares with a letter of the maker's, which are not autofill's to draw.
 */
internal class FillPlay(private val cols: Int, private val own: Set<Int>) {
    class Step(
        /** The entry it is about, by its place in the story's entries. */
        val entry: Int,
        /** A square, and its letter from this step on: "" when it was taken out. */
        val changes: List<Pair<Int, String>>,
        /** A word that left a crossing entry with nothing, which changes no letter. */
        val failed: String?,
    )

    val steps = mutableListOf<Step>()
    private var entries = emptyList<List<Int>>()

    /** By square: the step that gave it the letter it ended with, or -1. Known once the search is over. */
    private var settled = emptyList<Int>()

    /** The next step to play. */
    var at = 0
        private set
    private var owed = 0f

    /** When each of the last steps is due, from `dueFrom` on. Null while the search goes on. */
    private var due: List<Float>? = null
    private var dueFrom = 0
    private var clock = 0f

    val isDone: Boolean get() = due != null && at >= steps.size

    fun tell(story: DeskStory) {
        story.entries?.let { entries = it }
        story.settled?.let { settled = it }
        val numbers = story.steps.iterator()
        while (numbers.hasNext()) {
            val isFailed = numbers.next() == 1
            val entry = numbers.next()
            val changes = List(numbers.next()) { numbers.next() to numbers.next().let { code -> if (code == 0) "" else "${code.toChar()}" } }
            val word = String(CharArray(numbers.next()) { numbers.next().toChar() })
            steps += Step(entry, changes, word.takeIf { isFailed })
        }
    }

    /** The grid shows what these steps came to already. */
    fun passOver() {
        at = steps.size
    }

    /** The search is over: what is left is played, and takes longer the more letters there are. */
    fun finish() {
        val left = settled.count { it >= at }
        dueFrom = at
        due = schedule(min(LONGEST, SHORTEST + left * EACH))
        clock = 0f
    }

    /** Straight to the end, for less motion: the last letters, and nothing of how they came. */
    fun jump(scene: GridScene) {
        val last = steps.drop(at).flatMap { it.changes }.toMap()
        at = steps.size
        due = emptyList()
        for ((square, letter) in last) if (square !in own) scene.write(square, letter, isOwn = false)
    }

    fun step(time: Float, scene: GridScene) {
        val due = due
        if (due != null) {
            clock += time
            while (at < steps.size && due[at - dueFrom] <= clock) play(scene, isKnown = true)
            return
        }
        val behind = (steps.size - at).toFloat()
        owed += behind * (1 - exp(-time / BEHIND))
        // The last few would never come due: they are taken a little each frame.
        val take = min(behind, max(owed, if (behind > 0) 0.2f else 0f))
        repeat(take.toInt()) { play(scene, isKnown = false) }
        owed = take - take.toInt()
    }

    /**
     * When to play each step that is left, with this long for all of them. Every step is played and none is out of order. The time
     * goes to the steps whose letters lasted; a run of words that were tried and taken out is quick however long it was.
     */
    fun schedule(time: Float): List<Float> {
        val from = at
        val lasting = IntArray(steps.size - from)
        for (step in settled) if (step >= from && step - from < lasting.size) lasting[step - from] += 1
        val shares = FloatArray(lasting.size)
        var i = 0
        while (i < lasting.size) {
            if (lasting[i] > 0) {
                shares[i] = 1 + 0.12f * lasting[i]
                i += 1
                continue
            }
            val end = (i until lasting.size).firstOrNull { lasting[it] > 0 } ?: lasting.size
            val share = min(2.4f, 0.3f * log2(1f + (end - i))) / (end - i)
            for (one in i until end) shares[one] = share
            i = end
        }
        val whole = shares.sum()
        var sum = 0f
        return shares.map { share ->
            sum += share
            if (whole == 0f) 0f else sum * time / whole
        }
    }

    /** One step. `isKnown`: the search is over, so which letters last is known. */
    private fun play(scene: GridScene, isKnown: Boolean) {
        val index = at++
        val step = steps[index]
        val word = entries.getOrNull(step.entry).orEmpty()
        if (step.failed != null) return scene.whisper(word, step.failed, if (isKnown) 0.34f else 0.26f)
        val changes = step.changes.filter { (square) -> square !in own }
        val lasts = isKnown && changes.any { (square) -> settled.getOrNull(square) == index }
        if (!lasts) return changes.forEach { (square, letter) -> scene.write(square, letter, isOwn = false) }
        // The word itself first, a letter after another. Then the letters it settled in the entries that cross it, nearest first.
        word.forEach { scene.shine(it, 1f) }
        for ((square, letter) in changes) {
            val place = word.indexOf(square)
            val away = if (place >= 0) 0 else word.minOfOrNull { abs(it % cols - square % cols) + abs(it / cols - square / cols) } ?: 0
            scene.write(square, letter, isOwn = false, delay = if (place >= 0) place * LETTER else CROSSING + min(away, 8) * LETTER)
            if (place < 0) scene.shine(square, 0.55f)
        }
    }

    private companion object {
        /** How far behind the search the letters are: near enough to be live, far enough for a letter to come and go as one movement. */
        const val BEHIND = 420f

        /** Between one letter of a word and the next, and before those of the entries that cross it. */
        const val LETTER = 20f
        const val CROSSING = 60f

        const val SHORTEST = 600f
        const val LONGEST = 2_300f
        const val EACH = 9f
    }
}
