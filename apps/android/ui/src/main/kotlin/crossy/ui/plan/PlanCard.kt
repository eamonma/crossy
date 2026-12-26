// "Your plan is now Deluxe": one card over the tabs, after an account is put on Deluxe, until it is closed or
// Settings has said the same. It stands on Rooms and Puzzles alone, and an invitation goes first. Twin of iOS
// PlanCard.

package crossy.ui.plan

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.Orientation
import androidx.compose.foundation.gestures.draggable
import androidx.compose.foundation.gestures.rememberDraggableState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import crossy.protocol.Usage
import crossy.ui.copy.Copy
import crossy.ui.crews.CrewCloseButton
import crossy.ui.crews.CrewColors
import crossy.ui.crews.CrewsModel
import crossy.ui.crews.CrewsScreen
import crossy.ui.crews.crewSettle
import crossy.ui.crews.isLargeText
import crossy.ui.currentGround
import crossy.ui.rememberReduceMotion
import crossy.ui.toColor
import kotlin.math.roundToInt
import kotlinx.coroutines.launch

object PlanCardPlace {
    /** What the crews have to say on this page. */
    enum class Invitations {
        CLEAR,
        WAITING,

        /** Nobody has said yet whether there is one. */
        UNREAD,
    }

    /** The two lists have room for a card. A board, the page where a puzzle is asked for, the wait for one, a
     *  crew's page and anything under a sheet have none. */
    fun stands(screen: CrewsScreen, invitations: Invitations): Boolean = invitations == Invitations.CLEAR && when (screen) {
        CrewsScreen.Home -> true
        is CrewsScreen.Elsewhere -> screen.page == CrewsScreen.PUZZLES && !screen.covered
        is CrewsScreen.Room -> false
    }
}

/** For the plan's card, which waits until the crews have nothing to say. */
val CrewsModel.standing: PlanCardPlace.Invitations
    get() {
        if (message != null || left.isNotEmpty() || notices.isNotEmpty()) return PlanCardPlace.Invitations.WAITING
        if (!isOn) return PlanCardPlace.Invitations.CLEAR
        val placed = placement ?: return PlanCardPlace.Invitations.UNREAD
        return if (placed.count == 0 && placed.band == null && placed.toast == null) PlanCardPlace.Invitations.CLEAR
        else PlanCardPlace.Invitations.WAITING
    }

/** How much of a page's foot something stands over, so its last row can be scrolled clear. */
val LocalPageFoot = compositionLocalOf { 0.dp }

/** [stands]: this page has room for the card now ([PlanCardPlace]). [onPuzzles]: to Puzzles, where a puzzle is
 *  asked for. */
@Composable
fun PlanCard(plan: PlanModel, stands: Boolean, onPuzzles: () -> Unit, modifier: Modifier = Modifier) {
    val still = rememberReduceMotion()
    val card = plan.card.takeIf { stands }
    // What it said stays drawn while the card leaves.
    var last by remember { mutableStateOf<Usage?>(null) }
    if (card != null) last = card
    AnimatedVisibility(
        visible = card != null,
        modifier = modifier,
        enter = if (still) fadeIn() else fadeIn() + slideInVertically(crewSettle(false)) { it },
        exit = if (still) fadeOut() else fadeOut() + slideOutVertically(crewSettle(false)) { it },
    ) {
        PlanCardPaper(
            last ?: return@AnimatedVisibility,
            onPuzzles = {
                // The card has done its work, and would stand over the puzzles.
                plan.closeCard()
                onPuzzles()
            },
            onClose = plan::closeCard,
        )
    }
}

/** As many rings as stand in one row. */
private const val RUN = 5
private val WritingEase = CubicBezierEasing(0.3f, 0f, 0.2f, 1f)
private val RingEase = CubicBezierEasing(0f, 0f, 0.58f, 1f)

@Composable
private fun PlanCardPaper(usage: Usage, onPuzzles: () -> Unit, onClose: () -> Unit) {
    val ground = currentGround()
    val ink = ground.tokens.ink.toColor()
    // A step up from the page at night, in the theme's own hue.
    val paper = if (ground.isDark) ground.tokens.cell.mixed(ground.tokens.ink, 0.06) else ground.tokens.cell
    val still = rememberReduceMotion()
    val written = remember { Animatable(if (still) 1f else 0f) }
    LaunchedEffect(Unit) { written.animateTo(1f, tween(950, delayMillis = 200, easing = WritingEase)) }
    val said = "${Copy.plan.now} ${Copy.plan.name.deluxe}. ${usage.limits.joinToString(". ") { PlanWords.has(it) }}"
    val goes = Copy.plan.toPuzzles

    Surface(
        Modifier.pulledDown(onClose).padding(horizontal = 16.dp, vertical = 10.dp).widthIn(max = 480.dp).fillMaxWidth(),
        shape = RoundedCornerShape(28.dp), color = paper.toColor(), shadowElevation = 10.dp,
    ) {
        Box {
            Column(
                Modifier.padding(20.dp).clearAndSetSemantics {
                    contentDescription = said
                    liveRegion = LiveRegionMode.Polite
                    onClick(goes) {
                        onPuzzles()
                        true
                    }
                },
            ) {
                Text(
                    Copy.plan.now, fontSize = 17.sp, lineHeight = 22.sp, fontWeight = FontWeight.SemiBold, color = ink,
                    modifier = Modifier.padding(end = 36.dp),
                )
                DeluxeName(ink, Modifier.padding(top = 14.dp).fillMaxWidth()) { written.value }
                // The largest words need the room.
                val hasRoom = !isLargeText()
                usage.limits.forEach { limit ->
                    if (limit.count <= RUN && limit.puzzles != null && hasRoom) {
                        Rings(limit.count, still, Modifier.padding(top = 16.dp).clip(PlanEdge).clickable(role = Role.Button, onClick = onPuzzles))
                    }
                    Text(
                        PlanWords.has(limit), fontSize = 15.sp, lineHeight = 20.sp, color = CrewColors.quiet(ground),
                        modifier = Modifier.padding(top = 12.dp),
                    )
                }
            }
            CrewCloseButton(Copy.plan.close, Modifier.align(Alignment.TopEnd).padding(4.dp), onClose)
        }
    }
}

@Composable
private fun Rings(count: Int, still: Boolean, modifier: Modifier) {
    val ground = currentGround()
    Row(modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        repeat(RUN) { place ->
            if (place >= count) return@repeat Spacer(Modifier.weight(1f))
            val here = remember { Animatable(if (still) 1f else 0f) }
            LaunchedEffect(Unit) { here.animateTo(1f, tween(420, delayMillis = 700 + 70 * place, easing = RingEase)) }
            Box(Modifier.weight(1f).aspectRatio(1f).planEdge(ground)) {
                DeluxeRing(
                    ground.tokens.ink.toColor(),
                    Modifier.matchParentSize().graphicsLayer {
                        alpha = here.value
                        scaleX = 0.6f + 0.4f * here.value
                        scaleY = scaleX
                    },
                )
            }
        }
    }
}

/** Pulled down past [FAR], or thrown, the card goes. Pulled up it gives a little. */
@Composable
private fun Modifier.pulledDown(onGone: () -> Unit): Modifier {
    val density = LocalDensity.current
    val still = rememberReduceMotion()
    val scope = rememberCoroutineScope()
    val pulled = remember { Animatable(0f) }
    return this
        .offset { IntOffset(0, (if (pulled.value > 0) pulled.value else pulled.value / 8).roundToInt()) }
        .draggable(
            // A hand on the card stops the card where it is.
            rememberDraggableState { by -> scope.launch { pulled.snapTo(pulled.value + by) } },
            Orientation.Vertical,
            onDragStopped = { speed ->
                val far = with(density) { FAR.toPx() }
                // Where the finger's own speed would have carried the card.
                if (pulled.value + speed * 0.2f > far) onGone() else pulled.animateTo(0f, crewSettle(still))
            },
        )
}

private val FAR = 120.dp
