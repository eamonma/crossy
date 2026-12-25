// Somebody at a crew's table, and the colours of the picture (docs/design/brand-log/
// 2026-12-23-new-game-is-table.md). The picture may show chairs; no word on screen says chair or table.

package crossy.ui.crews

import androidx.compose.ui.graphics.Color
import crossy.design.IdentityRoster
import crossy.design.RGBColor
import crossy.protocol.CrewPerson
import crossy.protocol.DisplayName
import crossy.ui.GridGround
import crossy.ui.copy.Copy
import crossy.ui.toColor

data class CrewChair(
    val id: String,
    /** What they are called at the table. */
    val name: String,
    val initial: String,
    val avatarUrl: String? = null,
    val slot: Int,
    val stands: Stands,
    /** A second, quieter line under the name. */
    val note: String? = null,
    /** A place kept for whoever comes, in nobody's colour. */
    val isAnyones: Boolean = false,
) {
    enum class Stands {
        /** At the table: solving now, or there is no room to be in. */
        UP,

        /** Pushed back: in the crew, and known not to be in the room. */
        BACK,

        /** An outline: asked, and still to come. */
        ASKED,

        /** Gold, and pulled out for the reader. */
        YOURS,
    }

    /** Wider than the chair, so it stands on two lines and further out. */
    val isLongNamed: Boolean get() = name.length > 10

    val spoken: String get() = note?.let { "$name, $it" } ?: name

    companion object {
        fun initial(name: String): String = DisplayName.initialOf(name)

        /** A crew's chairs. A chair is pushed back only when its person is known not to have the room open:
         *  with no puzzle, or [here] null, every chair is at rest (PROTOCOL.md section 12d, "Who is in the
         *  room": unknown is not nobody). */
        fun of(people: List<CrewPerson>, you: String, here: List<String>?, waitsForYou: Boolean = false): List<CrewChair> {
            val called = CrewWords.calledInCrew(people)
            return people.map { person ->
                val name = called[person.userId] ?: Copy.common.someone
                val isYou = person.userId == you
                val inRoom = here != null && person.userId in here
                val stands = when {
                    isYou && waitsForYou -> Stands.YOURS
                    person.asked -> Stands.ASKED
                    here == null || inRoom -> Stands.UP
                    else -> Stands.BACK
                }
                CrewChair(
                    id = person.userId,
                    name = if (isYou) Copy.crews.you else name,
                    initial = initial(name),
                    avatarUrl = person.avatarUrl,
                    slot = person.slot,
                    stands = stands,
                    note = when {
                        stands == Stands.YOURS -> null
                        person.asked -> Copy.crews.person.asked
                        inRoom -> Copy.crews.person.here
                        else -> null
                    },
                )
            }
        }

        /** A table nobody sits at yet, in nobody's colours. */
        val nobody: List<CrewChair> = List(4) { CrewChair("$it", "", "", slot = 0, stands = Stands.ASKED, isAnyones = true) }
    }
}

/** The colours the crews screens add to a ground's own. */
object CrewColors {
    /** The chair kept for the reader, and the only gold in the picture. */
    val yours = RGBColor(0xD9A43A)

    /** The colour a person has in a crew, 0 to 11. */
    fun person(ground: GridGround, slot: Int): RGBColor =
        ground.rosterColor(IdentityRoster.colors[Math.floorMod(slot, IdentityRoster.colors.size)])

    /** Second lines on the crews screens. The paper's number ink is under 4.5:1 on the canvas. */
    fun quiet(ground: GridGround): Color = (if (ground.isDark) RGBColor(0xA3A9B4) else RGBColor(0x66625A)).toColor()

    /** Where an invitation speaks: a step up from the page in either light. */
    fun bubble(ground: GridGround): Color = if (ground.isDark) RGBColor(0x1D222C).toColor() else ground.tokens.cell.toColor()

    fun tableLit(ground: GridGround): Color = (if (ground.isDark) RGBColor(0x2B313C) else RGBColor(0xFFFFFF)).toColor()
    fun tableTurned(ground: GridGround): Color = (if (ground.isDark) RGBColor(0x181C24) else RGBColor(0xEEEBDF)).toColor()
    fun tableEdge(ground: GridGround): Color = (if (ground.isDark) RGBColor(0x3B424E) else RGBColor(0xDDD8C9)).toColor()

    fun shell(chair: CrewChair, ground: GridGround, showsFace: Boolean): RGBColor {
        val person = whose(chair, ground)
        return if (chair.stands != CrewChair.Stands.BACK) person
        else person.mixed(ground.tokens.canvas, if (showsFace) 0.28 else 0.5)
    }

    fun seat(chair: CrewChair, ground: GridGround, showsFace: Boolean): RGBColor {
        val person = whose(chair, ground)
        return if (chair.stands != CrewChair.Stands.BACK) person.mixed(RGBColor(if (ground.isDark) 0x000000 else 0xFFFFFF), 0.28)
        else person.mixed(ground.tokens.canvas, if (showsFace) 0.55 else 0.76)
    }

    private fun whose(chair: CrewChair, ground: GridGround): RGBColor =
        if (chair.stands == CrewChair.Stands.YOURS) yours else person(ground, chair.slot)
}
