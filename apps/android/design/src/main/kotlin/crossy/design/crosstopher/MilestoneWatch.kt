package crossy.design.crosstopher

import kotlin.math.ceil

data class MilestoneWord(val direction: Direction, val cells: List<Int>) {
    enum class Direction { ACROSS, DOWN }
}

data class MilestoneGlance(val block: Int, val gaze: Vec2, val milestone: Double, val word: MilestoneWord)

/** The live half and three-quarter milestones wait for the next word to fill. */
class MilestoneWatch(
    private val cols: Int,
    rows: Int,
    private val blocks: Set<Int>,
    spent: Set<Double> = emptySet(),
) {
    private val playable = cols * rows - blocks.size
    private var filled = mutableSetOf<Int>()
    private val pending = mutableSetOf<Double>()
    private val spentMilestones = spent.toMutableSet()
    private var lastLiveSequence: Int? = null
    val spent: Set<Double> get() = spentMilestones.toSet()

    // Across comes first when one fill finishes both directions.
    private val wordsOf = (
        words(MilestoneWord.Direction.ACROSS, rows, cols) { row, col -> row * cols + col } +
            words(MilestoneWord.Direction.DOWN, cols, rows) { col, row -> row * cols + col }
        ).flatMap { word -> word.cells.map { cell -> cell to word } }
        .groupBy(keySelector = { it.first }, valueTransform = { it.second })

    /** A welcome or resync sets the baseline without crossing a milestone. */
    fun reseed(filled: Set<Int>) {
        this.filled = filled.toMutableSet()
    }

    /** Render snapshots may skip events. Animate only a single changed square between consecutive
     *  live sequences, and use every other snapshot as a new baseline. */
    fun observe(liveSequence: Int?, confirmed: Set<Int>, reduce: Boolean): MilestoneGlance? {
        val before = lastLiveSequence
        lastLiveSequence = liveSequence
        if (confirmed == filled) return null
        if (before != null && liveSequence == before + 1) {
            val added = confirmed - filled
            val removed = filled - confirmed
            if (added.size == 1 && removed.isEmpty()) return step(added.single(), filled = true, reduce)
            if (removed.size == 1 && added.isEmpty()) return step(removed.single(), filled = false, reduce)
        }
        reseed(confirmed)
        return null
    }

    fun step(cell: Int, filled: Boolean, reduce: Boolean): MilestoneGlance? {
        if (cell in blocks) return null
        val before = this.filled.size
        val newlyFilled = if (filled) this.filled.add(cell) else {
            this.filled.remove(cell)
            false
        }
        val after = this.filled.size

        for (milestone in MILESTONES) {
            val threshold = ceil(milestone * playable).toInt()
            if (milestone !in spentMilestones && before < threshold && after >= threshold) pending.add(milestone)
        }
        if (pending.isEmpty()) return null
        if (after == playable) {
            spend()
            return null
        }
        if (!newlyFilled) return null
        val word = wordsOf[cell]?.firstOrNull { it.cells.all(this.filled::contains) } ?: return null
        val milestone = spend()
        return if (reduce) null else glance(word, milestone)
    }

    private fun spend(): Double {
        val milestone = pending.max()
        spentMilestones.addAll(pending)
        pending.clear()
        return milestone
    }

    private fun words(
        direction: MilestoneWord.Direction,
        lines: Int,
        length: Int,
        cellAt: (line: Int, offset: Int) -> Int,
    ): List<MilestoneWord> = buildList {
        for (line in 0 until lines) {
            var start = 0
            for (offset in 0..length) {
                if (offset == length || cellAt(line, offset) in blocks) {
                    if (offset - start >= 2) {
                        add(MilestoneWord(direction, (start until offset).map { cellAt(line, it) }))
                    }
                    start = offset + 1
                }
            }
        }
    }

    private fun glance(word: MilestoneWord, milestone: Double): MilestoneGlance? {
        val first = word.cells.first()
        val block = blocks.minWithOrNull(
            compareBy<Int> { b -> word.cells.minOf { distanceSquared(it, b) } }
                .thenBy { b ->
                    when (word.direction) {
                        MilestoneWord.Direction.ACROSS -> b / cols != first / cols
                        MilestoneWord.Direction.DOWN -> b % cols != first % cols
                    }
                }
                .thenBy { it },
        ) ?: return null
        val gaze = CrosstopherRig.gazeToward(
            dx = word.cells.map { it % cols }.average() - block % cols,
            dy = word.cells.map { it / cols }.average() - block / cols,
            reach = FinishWakeChooser.REACH_CELLS,
        )
        return MilestoneGlance(block, gaze, milestone, word)
    }

    private fun distanceSquared(a: Int, b: Int): Int {
        val dr = a / cols - b / cols
        val dc = a % cols - b % cols
        return dr * dr + dc * dc
    }

    private companion object {
        val MILESTONES = listOf(0.5, 0.75)
    }
}
