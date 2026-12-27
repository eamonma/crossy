// What stands on the label (vectors/long-player/label.json): the title over the hole, and under it the day and how long
// it took. Pure.

package crossy.longplayer

import kotlin.math.abs
import kotlin.math.max
import kotlin.math.sqrt

/** [y]: where its letters stand, down from the middle. */
internal class LabelLine(val words: String, val high: Double, val y: Double)
private class Block(val high: Double, val lines: List<String>)

/** [facts]: the day, and the time where that is known. [r]: the label's radius. */
internal fun labelOf(title: String, facts: List<String>, r: Double, own: OwnWidth): List<LabelLine> {
    val n = Numbers.label

    /** How wide the label is for letters that stand here. */
    fun room(y: Double, high: Double): Double {
        val far = max(abs(y), abs(y - high))
        return 2 * sqrt(max(1e-12, (r - n.edge) * (r - n.edge) - far * far))
    }
    fun over(line: Int, of: Int, high: Double) = -n.title.from - (of - 1 - line) * high * n.title.lines
    fun under(line: Int, high: Double) = n.facts.from + high + line * high * n.facts.lines

    val name = titleOver(title.split(" "), { of, high -> List(of) { room(over(it, of, high), high) } }, own)
    val below = factsUnder(facts, { line, high -> room(under(line, high), high) }, own)
    return name.lines.mapIndexed { i, line -> LabelLine(line, name.high, over(i, name.lines.size, name.high)) } +
        below.lines.mapIndexed { i, line -> LabelLine(line, below.high, under(i, below.high)) }
}

private fun titleOver(words: List<String>, rooms: (of: Int, high: Double) -> List<Double>, own: OwnWidth): Block {
    val sizes = Numbers.label.title.sizes
    for ((i, size) in sizes.withIndex()) {
        val (largest, smallest) = size
        var high = largest
        while (high >= smallest) {
            val dealt = deal(words.size, rooms(i + 1, high), least = 1) { from, to -> widthOf(words.subList(from, to).joinToString(" "), high, own) }
            if (dealt != null && dealt.full <= 1) return Block(high, dealt.places.map { (from, to) -> words.subList(from, to).joinToString(" ") })
            high -= 1
        }
    }
    // It goes in nowhere, whole.
    val high = sizes.last()[1]
    val left = ArrayDeque(words)
    val lines = ArrayList<String>()
    for ((i, room) in rooms(3, high).withIndex()) {
        val line = ArrayList<String>()
        while (left.isNotEmpty() && widthOf((line + left.first()).joinToString(" "), high, own) <= room) line += left.removeFirst()
        val ends = left.isNotEmpty() && (i == 2 || line.isEmpty())
        lines += if (ends) fitWords((line + left).joinToString(" "), high, room, own) else line.joinToString(" ")
        if (ends || left.isEmpty()) break
    }
    return Block(high, lines)
}

private fun factsUnder(facts: List<String>, room: (line: Int, high: Double) -> Double, own: OwnWidth): Block {
    val (largest, smallest) = Numbers.label.facts.sizes
    var high = largest
    while (high >= smallest) {
        if (facts.withIndex().all { (i, fact) -> widthOf(fact, high, own) <= room(i, high) }) return Block(high, facts)
        high -= 1
    }
    high = Numbers.label.facts.wrapped
    while (high >= smallest) {
        broken(facts, high, room, own)?.let { return Block(high, it) }
        high -= 1
    }
    return Block(smallest, facts.mapIndexed { i, fact -> fitWords(fact, smallest, room(i, smallest), own) })
}

/** Each fact from a line of its own, on to the next where that is full. Null where a word goes in none. */
private fun broken(facts: List<String>, high: Double, room: (line: Int, high: Double) -> Double, own: OwnWidth): List<String>? {
    val lines = ArrayList<String>()
    fun fits(words: String) = widthOf(words, high, own) <= room(lines.size, high)
    for (fact in facts) {
        var line = ""
        for (word in fact.split(" ")) {
            val next = "$line $word".trim()
            if (fits(next)) {
                line = next
                continue
            }
            if (line.isEmpty()) return null
            lines += line
            if (!fits(word)) return null
            line = word
        }
        lines += line
    }
    return lines
}
