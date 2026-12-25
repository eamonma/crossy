// "Your plan" in Settings: the plan's name, and for each thing that is counted how many are left, when the
// count resets and a square for each. Asking for a puzzle puts the puzzle's own black squares in one, and
// pressing them opens its room.
//
// A section of the first page and not a page of its own: there is one thing to read, it is read at a glance,
// and a row that led to it would have to say most of it. Twin of iOS PlanSection.

package crossy.ui.plan

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import crossy.protocol.LimitUsage
import crossy.protocol.Plan
import crossy.protocol.UsedPuzzle
import crossy.ui.GridGround
import crossy.ui.SettingsDivider
import crossy.ui.SettingsErrorLine
import crossy.ui.SettingsGround
import crossy.ui.SettingsGroup
import crossy.ui.SettingsLabel
import crossy.ui.SettingsRow
import crossy.ui.Silhouette
import crossy.ui.SkeletonBlock
import crossy.ui.SkeletonLine
import crossy.ui.copy.Copy
import crossy.ui.crews.CrewColors
import crossy.ui.crews.isLargeText
import crossy.ui.crews.minuteClock
import crossy.ui.loadingRegion
import crossy.ui.toColor
import kotlinx.coroutines.launch

/** What Settings needs to show the plan. */
class PlanOnSettings(
    val plan: PlanModel,
    /** Into the room of a puzzle, and why not where that came to nothing. */
    val onOpenGame: suspend (gameId: String) -> String?,
)

@Composable
internal fun PlanSection(on: PlanOnSettings, g: SettingsGround) {
    val plan = on.plan
    SettingsGroup(g, header = Copy.plan.title) {
        val usage = plan.shown
        when {
            usage != null -> {
                // Whoever reads their plan here has no need of a card that says so.
                LaunchedEffect(plan.card != null) { plan.closeCard() }
                PlanNameRow(usage.plan, g)
                usage.limits.forEach { limit ->
                    SettingsDivider(g)
                    PlanLimitRow(limit, usage.plan, g, on.onOpenGame)
                }
            }
            plan.hasFailed -> {
                val scope = rememberCoroutineScope()
                Box(Modifier.padding(horizontal = 16.dp, vertical = 16.dp)) { SettingsErrorLine(Copy.plan.loadFailed) }
                SettingsDivider(g)
                SettingsRow(g, onClick = { scope.launch { plan.retry() } }) { SettingsLabel(Copy.plan.retry, g) }
            }
            else -> PlanLoadingRows(g)
        }
    }
}

/** How tall the drawn name stands, at the default size of text. */
private const val NAME_HEIGHT = 38f
private val NameStyle = TextStyle(fontSize = 34.sp, lineHeight = 41.sp, fontWeight = FontWeight.Bold)

private val RowPadding = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 14.dp)

@Composable
private fun PlanNameRow(plan: Plan, g: SettingsGround) {
    val scale = LocalDensity.current.fontScale
    Box(RowPadding.heightIn(min = (41 * scale).dp), contentAlignment = Alignment.CenterStart) {
        if (plan == Plan.DELUXE) DeluxeName(g.ink, Modifier.heightIn(max = (NAME_HEIGHT * scale).dp))
        else Text(PlanWords.name(plan), style = NameStyle, color = g.ink)
    }
}

@Composable
private fun PlanLimitRow(limit: LimitUsage, plan: Plan, g: SettingsGround, onOpenGame: suspend (String) -> String?) {
    val now by minuteClock()
    Column(RowPadding, verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Column(Modifier.semantics(mergeDescendants = true) {}, verticalArrangement = Arrangement.spacedBy(2.dp)) {
            val left = @Composable { Text(PlanWords.left(limit), style = LimitStyle.merge(TextStyle(fontFeatureSettings = "tnum")), color = g.ink) }
            if (isLargeText()) {
                Text(PlanWords.thing(limit.name), style = LimitStyle, color = g.ink)
                left()
            } else {
                Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    Text(PlanWords.thing(limit.name), style = LimitStyle, color = g.ink, modifier = Modifier.weight(1f))
                    left()
                }
            }
            // "Tomorrow" is today after midnight.
            Text(PlanWords.line(limit, now, personClock()), style = LineStyle, color = CrewColors.quiet(g.ground))
        }
        val squares = PlanSquare.of(limit)
        if (squares != null) PlanSquares(squares, plan, g.ground, onOpenGame) else PlanBar(limit, g)
    }
}

private val LimitStyle = TextStyle(fontSize = 17.sp, lineHeight = 22.sp)
private val LineStyle = TextStyle(fontSize = 13.sp, lineHeight = 18.sp)

@Composable
private fun PlanBar(limit: LimitUsage, g: SettingsGround) {
    // How many are left is said over the bar.
    Box(Modifier.fillMaxWidth().height(6.dp).clip(CircleShape).background(g.ink.copy(alpha = 0.14f)).clearAndSetSemantics {}) {
        Box(Modifier.fillMaxHeight().fillMaxWidth(limit.left.toFloat() / maxOf(1, limit.count)).clip(CircleShape).background(g.ink))
    }
}

private const val RUN = 5
internal val PlanEdge = RoundedCornerShape(4.dp)

/** The edge of a plan's square, which for an open one is all there is of it. */
internal fun Modifier.planEdge(ground: GridGround): Modifier = clip(PlanEdge).border(1.dp, ground.tokens.number.toColor(), PlanEdge)

/** A run of squares, as in a grid: the puzzles, a black square for one that became none, and open ones. */
@Composable
private fun PlanSquares(squares: List<PlanSquare>, plan: Plan, ground: GridGround, onOpenGame: suspend (String) -> String?) {
    val scope = rememberCoroutineScope()
    var opening by remember { mutableStateOf<String?>(null) }
    var whyNot by remember { mutableStateOf<String?>(null) }
    fun open(puzzle: UsedPuzzle) {
        if (opening != null) return
        opening = puzzle.gameId
        whyNot = null
        scope.launch {
            whyNot = onOpenGame(puzzle.gameId)
            opening = null
        }
    }
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        squares.chunked(RUN).forEach { row ->
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                row.forEach { square ->
                    val place = Modifier.weight(1f).aspectRatio(1f).planEdge(ground)
                    when (square) {
                        is PlanSquare.Made -> MadeSquare(square.puzzle, ground, place) { open(square.puzzle) }
                        PlanSquare.Used -> Box(place.background(ground.silhouette.block.toColor()))
                        PlanSquare.Open ->
                            if (plan == Plan.DELUXE) DeluxeRing(ground.tokens.ink.toColor().copy(alpha = 0.12f), place) else Box(place)
                    }
                }
                repeat(RUN - row.size) { Spacer(Modifier.weight(1f)) }
            }
        }
        whyNot?.let { SettingsErrorLine(it) }
    }
}

@Composable
private fun MadeSquare(puzzle: UsedPuzzle, ground: GridGround, modifier: Modifier, onOpen: () -> Unit) {
    val spoken = Copy.plan.openPuzzle(title = PlanWords.title(puzzle))
    Silhouette(
        puzzle.mask, puzzle.mask.size, puzzle.mask.first().length, ground,
        modifier.clickable(role = Role.Button, onClick = onOpen).semantics { contentDescription = spoken },
        shape = PlanEdge,
    )
}

/** As tall as what comes, so nothing under it moves. */
@Composable
private fun PlanLoadingRows(g: SettingsGround) {
    val scale = LocalDensity.current.fontScale
    Box(RowPadding.heightIn(min = (41 * scale).dp).loadingRegion(Copy.plan.loading), contentAlignment = Alignment.CenterStart) {
        SkeletonBlock(g.ground, Modifier.size(width = 150.dp, height = (33 * scale).dp), RoundedCornerShape(6.dp))
    }
    SettingsDivider(g)
    Column(RowPadding.clearAndSetSemantics {}, verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
            SkeletonLine(LimitStyle, g.ground, Modifier.fillMaxWidth(0.36f))
            SkeletonLine(LineStyle, g.ground, Modifier.fillMaxWidth(0.6f))
        }
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            repeat(RUN) { SkeletonBlock(g.ground, Modifier.weight(1f).aspectRatio(1f), PlanEdge) }
        }
    }
}
