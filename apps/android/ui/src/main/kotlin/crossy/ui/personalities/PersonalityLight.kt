// Whose squares the finished board lights (design/post-game/PERSONALITIES.md, Where they show). One
// person's at a time, in their colour at more than half strength, every other white square stepped back,
// letter and all. The titles' tiles step back with them, but for the ones that person earned on squares they
// placed; the animals stand on black squares and stay. Pure: EndgameBoard draws it.

package crossy.ui.personalities

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.tween
import crossy.design.Ground
import crossy.design.RGBColor
import crossy.store.endgame.Kiln
import crossy.ui.GridGround
import crossy.ui.Stage

/** What the reader has pressed. Just after the ceremony, before any press, their own are lit. */
internal data class PersonalityPress(
    private val chosen: Chosen = Chosen.Untouched,
    /** Everyone's rows have been opened. */
    val isOpen: Boolean = false,
) {
    sealed interface Chosen {
        data object Untouched : Chosen
        data object Nobody : Chosen
        data class Person(val userId: String) : Chosen
    }

    /** Whoever is lit. [live]: this phone saw the finish land. */
    fun lit(live: Boolean, mine: String?): String? = when (chosen) {
        Chosen.Untouched -> mine.takeIf { live }
        Chosen.Nobody -> null
        is Chosen.Person -> chosen.userId
    }

    fun press(userId: String, lit: String?): PersonalityPress =
        copy(chosen = if (lit == userId) Chosen.Nobody else Chosen.Person(userId))

    /** The board leaves its rest: a play, a step, a drag or a word takes the light off it. */
    fun released(): PersonalityPress = copy(chosen = Chosen.Nobody)
}

/** One person's squares, lit in their colour. */
internal data class PersonalityLight(val userId: String, val color: RGBColor, val cells: Set<Int>) {
    companion object {
        /** The share of its colour a square nobody has pressed keeps, and its letter's ink. */
        const val REST_WASH = 0.07f
        const val REST_INK = 0.5f

        /** The board changes from one person to another over this. */
        const val FADE_MS = 250

        /** Null with nobody pressed, or while nobody's squares are known (the analysis on its way). */
        fun of(userId: String?, owners: Map<Int, String>, colorOf: (String) -> RGBColor): PersonalityLight? {
            if (userId == null) return null
            val cells = owners.filterValues { it == userId }.keys
            return if (cells.isEmpty()) null else PersonalityLight(userId, colorOf(userId), cells)
        }

        /** The titles' glazed tiles while [light] is up: the ones that person earned among the squares they
         *  placed, each in their colour alone, since a lit square says who and nothing else. */
        fun glazes(tiles: List<Kiln.Tile>, light: PersonalityLight?): List<Kiln.Tile> = if (light == null) tiles else tiles.mapNotNull { tile ->
            val worn = tile.coat as? Kiln.Coat.Worn ?: return@mapNotNull null
            if (tile.cell in light.cells && light.userId in worn.userIds) tile.copy(coat = Kiln.Coat.Worn(listOf(light.userId))) else null
        }
    }
}

/** Whose squares are lit and whose were, the one fading into the other. */
internal class PersonalityLooks(before: PersonalityLight?, private val now: PersonalityLight?, arrived: Float) {
    class Look(val light: PersonalityLight?, val weight: Float)

    /** The looks to draw a square in and how much of each: one at rest, two while the light changes. */
    val all: List<Look> =
        if (arrived >= 1f || before == now) listOf(Look(now, 1f)) else listOf(Look(before, 1f - arrived), Look(now, arrived))

    /** How much of the board has nobody's light on it. */
    val unlit: Float get() = all.filter { it.light == null }.fold(0f) { sum, look -> sum + look.weight }

    fun isLit(cell: Int): Boolean = now != null && cell in now.cells
}

/** [light] as the board draws it. A changed light fades in over the last one; under the system's reduced
 *  motion the animation clock is stopped, so it changes at once. */
@Composable
internal fun rememberPersonalityLooks(light: PersonalityLight?): () -> PersonalityLooks {
    var before by remember { mutableStateOf(light) }
    var now by remember { mutableStateOf(light) }
    val arrived = remember { Animatable(1f) }
    LaunchedEffect(light) {
        if (light == now) return@LaunchedEffect
        arrived.snapTo(0f)
        before = now
        now = light
        arrived.animateTo(1f, tween(PersonalityLight.FADE_MS))
    }
    return { PersonalityLooks(before, now, arrived.value) }
}

/** A person's colour on a square of the board and on the square in the margin of their row, and the ink on it. By day a
 *  lit one is a wash under the room's ink; the night's identity colours are light, so by night it is near
 *  solid under a dark one. */
internal data class PersonalityPaint(val fill: RGBColor, val ink: RGBColor) {
    companion object {
        fun wash(ground: GridGround): Float = if (ground.isDark) 0.88f else 0.58f

        fun litInk(ground: GridGround): RGBColor = if (ground.isDark) Ground.studio.ink else ground.tokens.ink

        fun of(color: RGBColor, lit: Boolean, ground: GridGround): PersonalityPaint = PersonalityPaint(
            fill = ground.board.cell.mixed(color, (if (lit) wash(ground) else Stage.WASH_ALPHA).toDouble()),
            ink = if (lit) litInk(ground) else ground.tokens.ink,
        )
    }
}
