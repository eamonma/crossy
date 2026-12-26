// What the poster decides about a prompt while it is typed: how large its letters are and in which face, which
// of them are metal, and what stands at the foot. In dp. Pure.

package crossy.ui.slop

import crossy.slop.AskedWords
import java.text.BreakIterator
import java.util.Locale
import kotlin.math.ceil
import kotlin.math.max
import kotlin.math.min

internal object SlopPoster {
    enum class Face { WIDE, NARROW }

    data class Setting(
        val face: Face,
        val em: Float,
        /** It does not all fit, and the field scrolls to the caret. */
        val scrolls: Boolean = false,
    )

    /** The room a prompt has and the sizes it may have in it. [scale] is how much larger the reader has set
     *  their text. */
    data class Room(val width: Float, val height: Float, val scale: Float = 1f) {
        val wide: Float get() = max(0f, width)

        /** Less the edge of the metal, over the first row and under the last. */
        val tall: Float get() = max(0f, height - 12)
        private val large: Float get() = scale.coerceIn(1f, 2.2f)

        /** The largest letters, for one word. */
        val most: Float get() = max(44f, min(width * 0.27f, height * 0.36f))

        /** Below this wide letters are hard to read, and the prompt is set in narrow ones. */
        val leastWide: Float get() = min(most, 42 * min(1.3f, large))

        /** Below this nothing is set, and the field scrolls. */
        val least: Float get() = min(most, 27 * large)
    }

    /** Sizes go down in steps, so the letters hold still for most keys. Narrow letters are set when there is
     *  little room, and smaller steps leave less of it empty. */
    private fun step(face: Face): Float = if (face == Face.WIDE) 0.86f else 0.93f

    /** A row's height, in ems. */
    fun line(face: Face): Float = if (face == Face.WIDE) 1.04f else 1.16f

    /** How large, for all of it to be seen. [advance] is a letter's width in ems. [was] is how the prompt was set
     *  a key ago: letters only grow again once there is room to spare, so one key back and forth at an edge does
     *  not make the poster breathe. */
    fun setting(text: String, room: Room, was: Setting? = null, advance: (Face, String) -> Float): Setting {
        fun largest(face: Face, least: Float, spare: Float): Float? {
            val widths = words(text) { advance(face, it) }
            val space = advance(face, " ")
            var em = room.most
            while (em >= least - 0.01f) {
                val rows = rows(widths, space, room.wide / em - spare)
                // A word is broken over two rows only when nothing smaller would keep it whole.
                if (!rows.isBroken && rows.count * line(face) * em <= room.tall) return em
                em *= step(face)
            }
            return null
        }

        /** [spare] is how much of each row is left alone, in ems. */
        fun set(spare: Float): Setting {
            largest(Face.WIDE, room.leastWide, spare)?.let { return Setting(Face.WIDE, it) }
            largest(Face.NARROW, room.least, spare)?.let { return Setting(Face.NARROW, it) }
            val widths = words(text) { advance(Face.NARROW, it) }
            val rows = rows(widths, advance(Face.NARROW, " "), room.wide / room.least)
            return Setting(Face.NARROW, room.least, scrolls = rows.count * line(Face.NARROW) * room.least > room.tall)
        }
        val now = set(0f)
        if (was == null || (was.face == now.face && was.em >= now.em)) return now
        // Larger than it was, or in the wide face again: only with room to spare for one more of the widest
        // letter in every row.
        return if (isLarger(set(1.25f), was) || !fits(text, was, room, advance)) now else was
    }

    private fun isLarger(a: Setting, b: Setting): Boolean = if (a.face == b.face) a.em > b.em else a.face == Face.WIDE

    private fun fits(text: String, set: Setting, room: Room, advance: (Face, String) -> Float): Boolean {
        if (set.em > room.most + 0.01f || set.em < room.least - 0.01f || set.scrolls) return false
        val rows = rows(words(text) { advance(set.face, it) }, advance(set.face, " "), room.wide / set.em)
        return !rows.isBroken && rows.count * line(set.face) * set.em <= room.tall
    }

    /** Between the letters of an example, in ems. They are faint, and without it the dark edge that keeps an I from
     *  its neighbours is too faint to. */
    const val AIR = 0.05f

    /** An example, as it stands in the empty poster. [tall]: what its rows take. [wide]: the narrowest they can be. */
    data class Example(val setting: Setting, val tall: Float, val wide: Float)

    /** An example has the lower part of the poster, and the promise has the rest. The least it is set at is large at
     *  any text size, and the example is always whole. */
    fun example(text: String, room: Room, advance: (Face, String) -> Float): Example {
        val airy = { face: Face, letter: String -> advance(face, letter) + AIR }
        val part = Room(room.width, room.height * 0.46f)
        val set = setting(text, part, advance = airy)
        val rows = rows(words(text) { airy(set.face, it) }, airy(set.face, " "), part.wide / set.em)
        return Example(set, rows.count * line(set.face) * set.em, balanced(text, set, part, airy))
    }

    /** What a reader calls letters. */
    fun letters(text: String): List<String> = ends(text).zipWithNext { from, to -> text.substring(from, to) }

    /** 0, and where each letter ends. */
    private fun ends(text: String): List<Int> {
        val at = BreakIterator.getCharacterInstance(Locale.ROOT)
        at.setText(text)
        return generateSequence(at.first()) { at.next().takeIf { it != BreakIterator.DONE } }.toList()
    }

    private fun words(text: String, advance: (String) -> Float): List<Float> {
        val words = text.split(' ').map { word -> letters(word).fold(0f) { sum, letter -> sum + advance(letter) } }
        return if (tied(text) == null) words else listOf(words[0] + advance(" ") + words[1]) + words.drop(2)
    }

    /** Where the first space is, when the word before it is too short for a row of its own: "a" stays beside the
     *  word it belongs to, from the first key of that word to the last, and the letters are made smaller
     *  instead. */
    fun tied(text: String): Int? {
        val gap = text.indexOf(' ')
        val next = text.getOrNull(gap + 1)
        return gap.takeIf { gap > 0 && next != null && next != ' ' && letters(text.take(gap)).size <= 2 }
    }

    /** The narrowest a prompt's rows can be with no more rows, which makes them about as long as each other. Only
     *  for a prompt nobody is typing: while somebody types this would move words from row to row. */
    fun balanced(text: String, setting: Setting, room: Room, advance: (Face, String) -> Float): Float {
        val widths = words(text) { advance(setting.face, it) }
        val space = advance(setting.face, " ")
        fun count(wide: Float): Int? = rows(widths, space, wide / setting.em).takeIf { !it.isBroken }?.count
        val most = count(room.wide)
        if (setting.scrolls || most == null || most <= 1) return room.wide
        var low = room.wide / 3
        var high = room.wide
        while (high - low > 2) {
            val middle = (low + high) / 2
            if (count(middle) == most) high = middle else low = middle
        }
        return high
    }

    private class Rows(val count: Int, val isBroken: Boolean)

    /** The rows some words take in a measure, and whether one is wider than all of it. */
    private fun rows(words: List<Float>, space: Float, measure: Float): Rows {
        // A little to spare: the dark edge of the metal is wider than its letter.
        val wide = max(0.1f, measure - 0.16f)
        var rows = 1
        var used = 0f
        var isBroken = false
        words.forEachIndexed { i, word ->
            if (i > 0 && used + space + word > wide && used > 0) {
                rows += 1
                used = 0f
            } else if (i > 0) {
                used += space
            }
            used += word
            if (word > wide) {
                isBroken = true
                val over = ceil(word / wide)
                rows += over.toInt() - 1
                used = word - (over - 1) * wide
            }
        }
        return Rows(rows, isBroken)
    }

    // MARK: What is metal

    /** Latin alone is cast in metal. Other alphabets and emoji would come out as blanks. */
    fun canCast(text: String): Boolean = text.all { it in ' '..'~' || it in 'À'..'ÿ' || it in "‘’“”…" }

    /** Capitals, for a picture and never for a value, by the Latin rule and no phone's own language. */
    fun capitals(text: String): String = text.uppercase(Locale.ROOT)

    /** The capital a letter is cast as, or null for one that is not: other alphabets, emoji, and accents typed
     *  apart from their letter. Those are written in the field's own ink. */
    fun capital(letter: String): String? =
        if (letter.length != 1 || !canCast(letter)) null
        // One letter stays one letter: ß is not cast as two.
        else capitals(letter).takeIf { it.length == 1 } ?: letter

    /** What the field lays out for what was typed, letter for letter of the same length. */
    fun shown(text: String): String {
        val tied = tied(text)
        return letters(text).joinToString("") { capital(it) ?: it }
            .let { if (tied == null) it else it.replaceRange(tied, tied + 1, " ") }
    }

    /** Where the prompt ends that would be sent. What is typed after it is not metal. */
    fun end(text: String): Int {
        if (AskedWords.count(text) <= AskedWords.MOST) return text.length
        val ends = ends(text)
        var low = 0
        var high = ends.lastIndex
        while (low < high) {
            val middle = (low + high + 1) / 2
            if (AskedWords.count(text.take(ends[middle])) <= AskedWords.MOST) low = middle else high = middle - 1
        }
        return ends[low]
    }

    // MARK: At the foot

    /** What stands at the foot of the poster, one thing at a time and mostly nothing. */
    sealed interface Foot {
        data object Nothing : Foot

        /** Who writes the puzzle, before anything is typed. */
        data object About : Foot

        /** How many more they can ask for, when that is worth saying, also before anything is typed. */
        data class Left(val said: String) : Foot

        /** Why nothing was asked, or cannot be. */
        data class Problem(val said: String) : Foot

        /** Ways to say more about one or two words, once the typing has stopped. */
        data class More(val words: String) : Foot

        /** How many characters, when there are not many left. */
        data class Count(val count: Int) : Foot
    }

    fun foot(text: String, problem: String?, left: String?, hasPaused: Boolean): Foot {
        if (problem != null) return Foot.Problem(problem)
        if (text.isEmpty()) return left?.let(Foot::Left) ?: Foot.About
        val count = AskedWords.count(text)
        if (count > AskedWords.MOST - 20) return Foot.Count(count)
        val words = (AskedWords.read(text) as? AskedWords.Taken)?.words
        val isSuggested = hasPaused && AskedWords.isVague(text) && words != null && words.length <= 24 && canCast(words)
        return if (isSuggested) Foot.More(words) else Foot.Nothing
    }
}
