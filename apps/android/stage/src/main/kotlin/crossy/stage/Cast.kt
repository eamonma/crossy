// Who is on a board, and whom a show means by a name.

package crossy.stage

/**
 * @property n which square of the grid, row by row, or which prop
 * @property number among all of them. A tremble and a blink go by it, so that no two are alike
 * @property home its middle, or a prop's own 0 0
 */
internal class Actor(val kind: Kind, val n: Int, val number: Int, val home: StagePlace, val letter: Char) {
    /** [middle]: what is between a place as an event says it and the actor's middle there. */
    enum class Kind(val middle: Double) { LETTER(0.5), SQUARE(0.5), CELL(0.5), PROP(0.0), BOARD(0.0) }
}

/** [rows] are the solved grid, a letter for each square and `#` for a black one. */
internal class Cast(private val rows: List<String>, props: List<StageProp>) {
    val cols: Int = rows.firstOrNull()?.length ?: 0
    val all: List<Actor>
    private val byName = HashMap<String, Int>()

    /** The squares of each unbroken run of two letters or more. Where there are two alike it is the first. */
    private val answers = HashMap<String, List<Int>>()

    init {
        val all = ArrayList<Actor>()
        fun add(kind: Actor.Kind, n: Int, name: String, at: StagePlace, letter: Char = BLACK) {
            byName[name] = all.size
            all += Actor(kind, n, number = all.size, home = StagePlace(at.x + kind.middle, at.y + kind.middle), letter)
        }
        rows.forEachIndexed { r, row ->
            row.forEachIndexed { c, letter ->
                val n = r * cols + c
                val at = StagePlace(c.toDouble(), r.toDouble())
                if (letter == BLACK) {
                    add(Actor.Kind.SQUARE, n, "square $r $c", at)
                } else {
                    add(Actor.Kind.CELL, n, "cell $r $c", at)
                    add(Actor.Kind.LETTER, n, "letter $r $c", at, letter)
                }
            }
        }
        props.forEachIndexed { n, prop -> add(Actor.Kind.PROP, n, prop.id, prop.at) }
        add(Actor.Kind.BOARD, 0, "board", StagePlace(0.0, 0.0))
        this.all = all
        for (r in rows.indices) readAnswers((0 until cols).map { r * cols + it })
        for (c in 0 until cols) readAnswers(rows.indices.map { it * cols + c })
    }

    /** Those along one row or column. */
    private fun readAnswers(line: List<Int>) {
        var run = emptyList<Int>()
        fun end() {
            if (run.size > 1) answers.putIfAbsent(run.map(::letterAt).joinToString(""), run)
            run = emptyList()
        }
        for (n in line) if (letterAt(n) == BLACK) end() else run += n
        end()
    }

    private fun letterAt(n: Int): Char = rows[n / cols].getOrElse(n % cols) { BLACK }

    /** Their numbers. None for a name that is on no board like this one. */
    fun named(who: String): List<Int> {
        byName[who]?.let { return listOf(it) }
        val words = who.split(' ')
        val kind = when (words[0]) {
            "letters" -> Actor.Kind.LETTER
            "squares" -> Actor.Kind.SQUARE
            "cells" -> Actor.Kind.CELL
            else -> return emptyList()
        }
        val like = all.filter { it.kind == kind }
        val meant = when {
            words.size == 1 -> like
            words[1] == "of" -> answers[words[2]].orEmpty().mapNotNull { n -> like.find { it.n == n } }
            words[2] == "row" -> like.filter { it.n / cols == words[3].toInt() }
            else -> like.filter { it.n % cols == words[3].toInt() }
        }
        return meant.map { it.number }
    }

    private companion object {
        const val BLACK = '#'
    }
}
