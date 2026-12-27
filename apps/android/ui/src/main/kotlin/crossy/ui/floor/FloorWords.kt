// What is said of a crew's floor: on the card under it, on the back of a puzzle, and to a screen reader. The
// words are copy/crews.yaml's (`crews.laid`), the twin of apps/web/src/crews/floor/floorWords.ts and iOS FloorWords.
// INV-6: a name, a size and a count of squares, and never a letter. Pure.

package crossy.ui.floor

import crossy.longplayer.BackFacts
import crossy.longplayer.Somebody
import crossy.longplayer.There
import crossy.longplayer.othersOf
import crossy.protocol.CrewPerson
import crossy.protocol.CrewSolve
import crossy.protocol.CrewTile
import crossy.protocol.WireTime
import crossy.store.endgame.Animals
import crossy.ui.CopyLists
import crossy.ui.EndgameTitleCatalog
import crossy.ui.copy.Copy
import crossy.ui.crews.CrewWords
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle
import java.util.Locale

/** A few lines on the card: what it is, and what there is to say of that. */
internal data class FloorSaid(val title: String, val lines: List<String> = emptyList()) {
    val spoken: String get() = (listOf(title) + lines).joinToString(". ")

    companion object {
        fun of(title: String, vararg lines: String) = FloorSaid(title, lines.filter { it.isNotEmpty() })
    }
}

internal data class FloorWords(val people: List<CrewPerson>, val you: String) {
    /** Who was there, by name for the crew's people and counted for the rest. */
    private fun names(solve: CrewSolve): List<String> {
        val called = CrewWords.calledInCrew(people)
        return people.filter { it.userId in solve.by }.map { if (it.userId == you) Copy.crews.you else called.getValue(it.userId) } +
            if (solve.others > 0) listOf(Copy.crews.page.together.others(count = solve.others)) else emptyList()
    }
    private fun who(tile: CrewTile): String = CopyLists.names(names(tile.solve))
    private fun whenSolved(tile: CrewTile): String {
        val date = day(tile.completedAt)
        return tile.solve.seconds?.let { Copy.crews.laid.solvedOn(date = date, time = CrewWords.time(it)) } ?: date
    }

    /** A puzzle under the crystal, or up in it, where there is room for how long it took. */
    fun puzzle(tile: CrewTile, isUp: Boolean = false): FloorSaid =
        FloorSaid.of(CrewWords.puzzle(tile.face), if (isUp) whenSolved(tile) else day(tile.completedAt), who(tile))

    /** The same while it is played, with so many squares in. */
    fun played(tile: CrewTile, placed: Int): FloorSaid = FloorSaid.of(CrewWords.puzzle(tile.face), squares(tile, placed), who(tile))

    /** The same while it is pressed by somebody who had no seat in its room, and does not give. */
    fun closed(tile: CrewTile): FloorSaid = FloorSaid.of(CrewWords.puzzle(tile.face), Copy.crews.laid.closed)

    /** An animal, by the title it stands for. Null for a kind this build has no name for. */
    fun animal(tile: CrewTile): FloorSaid? {
        val lead = tile.lead?.takeIf { it.kind in Animals.KINDS } ?: return null
        val name = EndgameTitleCatalog.format(camel(lead.kind) + ".name", emptyMap()) ?: return null
        // Whom it is for: the crew's people by name, and everyone there for a title of the whole room.
        val ids = lead.by.map { tile.people[it].userId }
        val whom = if (ids.isEmpty()) tile.solve else CrewSolve(null, by = ids.filterNotNull(), others = ids.count { it == null })
        return FloorSaid.of(
            name, CopyLists.names(names(whom)),
            Copy.crews.laid.earned(title = CrewWords.puzzle(tile.face), date = day(tile.completedAt)),
        )
    }

    /** Everything about a puzzle in one breath, for whoever hears it: all that its back says, and its title. */
    fun all(tile: CrewTile): String =
        listOf(CrewWords.puzzle(tile.face), whenSolved(tile), who(tile), animal(tile)?.title.orEmpty(), Copy.crews.laid.number(number = tile.number))
            .filter { it.isNotEmpty() }.joinToString(". ")

    /** What the back of a puzzle has on it. It is made to be shown to somebody else, so everybody is there by their own
     *  name, the reader too. INV-6: names, a title, a day and who placed what. */
    fun back(tile: CrewTile): BackFacts {
        val called = CrewWords.calledInCrew(people)
        val placed = tile.squares.filterNotNull().toSet()
        val came = tile.people.filterIndexed { i, _ -> i in placed }
        val said = came.map { Somebody(it.userId?.let { id -> called[id] ?: Copy.common.someone }, it.slot) }
        val already = came.mapNotNull { it.userId }.toSet()
        return BackFacts(
            number = Copy.crews.laid.number(number = tile.number), title = CrewWords.puzzle(tile.face),
            facts = listOfNotNull(shortDay(tile.completedAt), tile.solve.seconds?.let(CrewWords::briefTime)),
            there = There(
                said, people.filter { it.userId in tile.solve.by && it.userId !in already }.map { Somebody(called.getValue(it.userId), it.slot) },
                tile.solve.others, Copy.crews.page.together.others(count = othersOf(said, tile.solve.others)),
            ),
            rows = tile.face.rows, cols = tile.face.cols, mask = tile.face.mask, slots = tile.people.map { it.slot }, squares = tile.squares,
            order = tile.order,
        )
    }

    companion object {
        /** "22 December 2026", in the reader's own order. */
        fun day(iso: String): String = day(iso, "dMMMMyyyy", FormatStyle.LONG)

        /** "22 Dec 2026", the same. */
        fun shortDay(iso: String): String = day(iso, "dMMMyyyy", FormatStyle.MEDIUM)

        private fun day(iso: String, parts: String, style: FormatStyle): String {
            val at = WireTime.milliseconds(iso) ?: return ""
            val locale = Locale.getDefault()
            val pattern = runCatching { android.text.format.DateFormat.getBestDateTimePattern(locale, parts) }.getOrNull()
            val format = if (pattern != null) DateTimeFormatter.ofPattern(pattern, locale) else DateTimeFormatter.ofLocalizedDate(style).withLocale(locale)
            return format.format(Instant.ofEpochMilli(at).atZone(ZoneId.systemDefault()))
        }

        fun squares(tile: CrewTile, placed: Int): String = Copy.crews.laid.squares(placed = placed, count = tile.order.size)

        private fun camel(kind: String): String =
            kind.split('-').mapIndexed { i, part -> if (i == 0) part else part.replaceFirstChar { it.uppercaseChar() } }.joinToString("")

        /** The floor with the table turned to when so many of all of them were solved. [newest] is the last of those. */
        fun night(shown: Int, of: Int, newest: CrewTile?): FloorSaid {
            if (shown == 0) return FloorSaid.of(Copy.crews.laid.before, Copy.crews.laid.shown(count = 0))
            val count = Copy.crews.laid.shown(count = shown)
            if (shown >= of || newest == null) return FloorSaid.of(Copy.crews.laid.today, count)
            return FloorSaid.of(day(newest.completedAt), count, Copy.crews.laid.newest(title = CrewWords.puzzle(newest.face)))
        }

        /** As long as any of those is, line for line, so that the card keeps one size while the table turns and only its
         *  words change. */
        fun longest(tiles: Map<Int, CrewTile>, of: Int): FloorSaid {
            fun most(all: List<String>) = all.maxByOrNull { it.length }.orEmpty()
            val turned = (0 until of).map { night(it, of, tiles[it]) } + night(of, of, null) + table(of)
            return FloorSaid(most(turned.map { it.title }), (0..1).map { line -> most(turned.mapNotNull { it.lines.getOrNull(line) }) })
        }

        /** The same with the table up and not yet turned. */
        fun table(all: Int): FloorSaid = FloorSaid.of(Copy.crews.laid.today, Copy.crews.laid.shown(count = all), Copy.crews.laid.turnBack)
    }
}
