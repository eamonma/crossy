// Who was there, said round the disc (vectors/long-player/names.json): whole where they go in, by their initials where
// they do not, and the same for everyone. Pure.

package crossy.longplayer

import kotlin.math.PI
import kotlin.math.max

/** [name]: null for one who is not in the crew. [slot]: the colour they wore, or null when nothing says. */
data class Somebody(val name: String?, val slot: Int?)

data class There(
    /** Who placed a square, in the order of their first. */
    val people: List<Somebody>,
    /** The crew's people who were there and placed none. */
    val there: List<Somebody>,
    /** How many who were there are not in the crew. */
    val others: Int,
    /** "3 others", as the reader's language has it, for so many as [othersOf] says. */
    val othersSaid: String,
)

/** A drop of somebody's colour, and where its middle is, in degrees. */
internal class Drop(val slot: Int?, val at: Double)

/** [ring]: 0 is the outer one. */
internal class Said(val words: String, val ring: Int, val round: Round, val drops: List<Drop>)
internal class Rings(val rings: Int, val said: List<Said>)

/** [counts]: it counts people and names none. */
private data class Entry(val words: String, val slots: List<Int?>, val counts: Boolean = false)

/** How many are counted and not named. */
fun othersOf(people: List<Somebody>, others: Int): Int = max(others, people.count { it.name == null })

private fun entriesOf(all: There): List<Entry> {
    val named = (all.people + all.there).mapNotNull { one -> one.name?.let { Entry(it, listOf(one.slot)) } }
    if (othersOf(all.people, all.others) == 0) return named
    val nameless = all.people.filter { it.name == null }.map { it.slot }
    return named + Entry(all.othersSaid, nameless.take(Numbers.names.drop.most).ifEmpty { listOf(null) }, counts = true)
}

/** "Maya C.", where that is shorter than what there was. */
internal fun initialled(name: String): String {
    val words = name.split(" ")
    if (words.size < 2) return name
    val last = words.last()
    val initial = if (last.isEmpty()) "" else last.substring(0, last.offsetByCodePoints(0, 1))
    val short = "${words.dropLast(1).joinToString(" ")} $initial."
    return if (short.length < name.length) short else name
}

/** The arcs of one ring and of two, in the order they are read: which ring, and whether it is under the disc. */
private val ARCS = listOf(listOf(0 to false, 0 to true), listOf(0 to false, 1 to false, 1 to true, 0 to true))

private class RingsDealt(val rings: Int, val entries: List<Entry>, val widths: List<Double>, val places: List<Pair<Int, Int>>)

internal fun ringsOf(all: There, half: Double, own: OwnWidth): Rings {
    val n = Numbers.names
    val high = n.high
    fun line(ring: Int) = half - n.edge - ring * n.lines
    fun dropsWide(entry: Entry) = entry.slots.size * 2 * n.drop.r + (entry.slots.size - 1 + 1.6) * n.drop.apart
    fun full(widths: List<Double>, from: Int, to: Int) = widths.subList(from, to).sum() + max(0, to - from - 1) * n.between
    fun dealt(entries: List<Entry>, rings: Int): RingsDealt? {
        val widths = entries.map { dropsWide(it) + widthOf(it.words, high, own) }
        val rooms = ARCS[rings - 1].map { (ring) -> (line(ring) + high * n.middle) * n.arc * PI / 180 }
        val dealt = deal(entries.size, rooms, least = 0) { from, to -> full(widths, from, to) }!!
        return if (dealt.full > 1) null else RingsDealt(rings, entries, widths, dealt.places)
    }
    fun short(entries: List<Entry>, say: (String) -> String) = entries.map { if (it.counts) it else it.copy(words = say(it.words)) }

    val whole = entriesOf(all)
    val initials = short(whole, ::initialled)
    var set = dealt(whole, 1) ?: dealt(whole, 2) ?: dealt(initials, 1) ?: dealt(initials, 2)
    var most = initials.maxOfOrNull { widthOf(it.words, high, own) } ?: 0.0
    while (set == null) {
        most -= n.narrower
        set = dealt(short(initials) { fitWords(it, high, most, own) }, 2)
    }
    return Rings(
        set.rings,
        set.places.flatMapIndexed { arc, (from, to) ->
            val (ring, foot) = ARCS[set.rings - 1][arc]
            val r = line(ring) + if (foot) high else 0.0
            val on = measuredOn(r, foot, high)
            fun at(along: Double) = (along / on * 180 / PI).let { if (foot) 90 - it else -90 + it }
            var x = -(full(set.widths, from, to)) / 2
            (from until to).map { i ->
                val entry = set.entries[i]
                val start = x
                x += set.widths[i] + n.between
                val words = start + dropsWide(entry)
                Said(
                    entry.words, ring, Round(r, at((words + start + set.widths[i]) / 2), foot),
                    entry.slots.mapIndexed { k, slot -> Drop(slot, at(start + n.drop.r + k * (2 * n.drop.r + n.drop.apart))) },
                )
            }
        },
    )
}
