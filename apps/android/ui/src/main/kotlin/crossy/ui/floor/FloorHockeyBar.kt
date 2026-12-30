// Air hockey over the floor: what the animals are called and how they play, and all that is written while a match is on,
// which is the score and the way out. The twin of iOS FloorHockeyBar.

package crossy.ui.floor

import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import crossy.floor.HockeyStyle
import crossy.store.endgame.Animals
import crossy.ui.copy.Copy
import crossy.ui.crews.CappedText
import crossy.ui.withTabularNumerals

internal object FloorHockeyWords {
    data class Animal(val kind: String, val name: String)

    /** The animals that play one way. */
    data class Way(val name: String, val animals: List<Animal>)

    /** The animals of a crew, by the title each stands for, sorted by how they play and then by name. One this build has no
     *  name for is left out. */
    fun players(kinds: List<String>): List<Way> {
        val hockey = Copy.crews.hockey
        val ways = listOf(
            HockeyStyle.STEADY to hockey.steady, HockeyStyle.KEEPER to hockey.keeper, HockeyStyle.ATTACKER to hockey.attacker, HockeyStyle.BANKER to hockey.banker,
        )
        return ways.map { (style, name) ->
            Way(name, kinds.filter { HockeyStyle.of(it) == style }.mapNotNull { kind -> animal(kind)?.let { Animal(kind, it) } }.sortedBy { it.name })
        }.filter { it.animals.isNotEmpty() }
    }
    fun animal(kind: String): String? {
        val all = Copy.crews.hockey.animals
        return when (Animals.KINDS[kind]?.animal) {
            "bee" -> all.bee
            "butterfly" -> all.butterfly
            "camel" -> all.camel
            "cat" -> all.cat
            "caterpillar" -> all.caterpillar
            "chicks" -> all.chicks
            "crab" -> all.crab
            "dachshund" -> all.dachshund
            "goose" -> all.goose
            "hare" -> all.hare
            "hen" -> all.hen
            "horse" -> all.horse
            "hound" -> all.hound
            "ladybird" -> all.ladybird
            "octopus" -> all.octopus
            "owl" -> all.owl
            "parrot" -> all.parrot
            "peacock" -> all.peacock
            "pelican" -> all.pelican
            "penguin" -> all.penguin
            "pig" -> all.pig
            "ram" -> all.ram
            "roadrunner" -> all.roadrunner
            "snail" -> all.snail
            "squirrel" -> all.squirrel
            "tortoise" -> all.tortoise
            "whale" -> all.whale
            "zebra" -> all.zebra
            else -> null
        }
    }

    /** Whoever has the far end. On a floor with no animal the mallet plays by itself. */
    fun other(kind: String?): String = kind?.let(::animal) ?: Copy.crews.hockey.nobody
    fun spoken(now: FloorSight.Hockey): String = Copy.crews.hockey.score(mine = now.score.mine, animal = other(now.kind), theirs = now.score.theirs)
}

/** The words over the rink grow so far, since under them is the ice. A screen reader says them all. */
private const val BAR_TEXT = 1.35f

@Composable
internal fun FloorHockeyBar(now: FloorSight.Hockey, isDark: Boolean, onLeave: () -> Unit, modifier: Modifier = Modifier) = CappedText(BAR_TEXT) {
    Row(modifier.fillMaxWidth().padding(horizontal = 14.dp), Arrangement.SpaceBetween, Alignment.CenterVertically) {
        val hand = remember { MutableInteractionSource() }
        val isPressed by hand.collectIsPressedAsState()
        Box(
            Modifier.defaultMinSize(48.dp, 48.dp).clickable(hand, indication = null, role = Role.Button, onClick = onLeave)
                .semantics { contentDescription = Copy.crews.hockey.leaveSpoken }.alpha(if (isPressed) 0.7f else 1f),
            contentAlignment = Alignment.Center,
        ) { OnPlate(isDark) { Text(Copy.crews.hockey.leave, Modifier.clearAndSetSemantics {}, Ink, 15.sp, fontWeight = FontWeight.SemiBold, maxLines = 1) } }
        Box(
            Modifier.padding(start = 18.dp).clearAndSetSemantics {
                contentDescription = FloorHockeyWords.spoken(now)
                liveRegion = LiveRegionMode.Polite
            },
        ) {
            OnPlate(isDark) {
                Side(Copy.crews.you, now.score.mine, leads = now.hasWon == true)
                Side(FloorHockeyWords.other(now.kind), now.score.theirs, leads = now.hasWon == false)
            }
        }
    }
}

private val Ink = Color(0xFF141414)
private val Digits = TextStyle.Default.withTabularNumerals()

@Composable
private fun OnPlate(isDark: Boolean, content: @Composable () -> Unit) = Row(
    Modifier.heightIn(min = 34.dp).floorPlate(isDark, side = 3.dp).padding(horizontal = 14.dp), Arrangement.spacedBy(14.dp), Alignment.CenterVertically,
) { content() }

/** Whoever has won has their name as dark as their score. */
@Composable
private fun Side(name: String, score: Int, leads: Boolean) = Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
    Text(
        name, Modifier.alpha(if (leads) 1f else 0.74f), Ink, 15.sp, fontWeight = if (leads) FontWeight.SemiBold else FontWeight.Normal, maxLines = 1,
        overflow = TextOverflow.Ellipsis,
    )
    Text(score.toString(), color = Ink, fontSize = 17.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, style = Digits)
}
