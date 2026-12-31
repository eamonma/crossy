// A crew's floor over the whole screen, with the card that says what is being looked at. It has every gesture there is
// on that screen but the way back. For a screen reader the floor is its puzzles in a list, the last solved first, under
// the table, whose jobs are its actions. The twin of iOS FloorScreen.

package crossy.ui.floor

import android.content.Context
import android.view.accessibility.AccessibilityManager
import androidx.activity.compose.BackHandler
import androidx.activity.compose.LocalActivity
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.LinearOutSlowInEasing
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.calculateEndPadding
import androidx.compose.foundation.layout.calculateStartPadding
import androidx.compose.foundation.layout.displayCutout
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.systemBarsIgnoringVisibility
import androidx.compose.foundation.layout.union
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.layout.wrapContentHeight
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.BasicText
import androidx.compose.foundation.text.TextAutoSize
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Check
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LocalTextStyle
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shadow
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.ProgressBarRangeInfo
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.progressBarRangeInfo
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.setProgress
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.semantics.toggleableState
import androidx.compose.ui.state.ToggleableState
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.lifecycle.compose.LifecycleResumeEffect
import crossy.floor.FloorBell
import crossy.floor.FloorRings
import crossy.floor.V2
import crossy.floor.V3
import crossy.protocol.CrewTile
import crossy.ui.GridGround
import crossy.ui.copy.Copy
import crossy.ui.crews.CappedText
import crossy.ui.rememberReduceMotion
import crossy.ui.toColor
import kotlin.math.roundToInt
import kotlinx.coroutines.delay

/** The card's words grow so far and no further, since what they are about is under them. A screen reader says them all. */
private const val CARD_TEXT = 1.6f

/** Points over the rink that the score has. */
private const val BAR_HIGH = 46

internal fun V3.toColor() = Color(x, y, z)

@Composable
internal fun FloorScreen(
    stage: FloorStage,
    /** Null until it has been worked out, and then there is only the ground. */
    laid: FloorLaid?,
    /** The puzzles whose colours have come, by number. */
    tiles: Map<Int, CrewTile>,
    words: FloorWords,
    chairs: List<FloorChair>,
    ground: GridGround,
    /** What it is called: the crew's name. */
    name: String,
    onBack: () -> Unit,
    /** Into a puzzle's room. */
    onOpen: (CrewTile) -> Unit,
    /** How long frames take, over the floor. For a debug build. */
    showsTimes: Boolean = false,
    onThree: () -> Unit = {},
    isCalmed: Boolean = false,
    /** Somebody hears the screen and does not see it. */
    isSpoken: Boolean = rememberIsSpoken(),
    /** Air hockey at this table, where there is any. */
    hockey: FloorHockeyWay? = null,
    /** The puzzle somebody came for, by its place. It is taken up once. */
    takesUp: Int? = null,
) {
    val sight = stage.sight
    val look = remember(ground) { FloorLook(ground) }
    val safe = floorSafe().asPaddingValues()
    val way = LocalLayoutDirection.current
    val text = minOf(LocalDensity.current.fontScale, CARD_TEXT)
    // For the card, a title and three lines tall, and for the bell beside it.
    val strip = 56 + 82 * text
    val insets = FloorInsets(
        // Room for the way back over it.
        top = maxOf(safe.calculateTopPadding().value + 60, 96f), left = 12f + safe.calculateStartPadding(way).value,
        bottom = safe.calculateBottomPadding().value + strip, right = 12f + safe.calculateEndPadding(way).value, strip = strip,
    )
    // The score is over the rink, where the page's own bar was. A finger is behind its mallet, and has the foot of the screen.
    val rinkRoom = V2(safe.calculateTopPadding().value + BAR_HIGH, maxOf(6f, safe.calculateBottomPadding().value))
    val isCalm = rememberReduceMotion() || isCalmed
    SideEffect {
        stage.insets = insets
        stage.rinkRoom = rinkRoom
        stage.rink.way = hockey
        stage.isCalm = isCalm
        stage.backOf = { index -> tiles[index + 1]?.let(words::back) }
        stage.onOpen = { index -> tiles[index + 1]?.let(onOpen) }
        stage.onThree = onThree
        stage.dress(look)
        stage.wanted = takesUp
        if (laid != null) stage.lay(laid, chairs)
    }
    LifecycleResumeEffect(stage) {
        stage.show(true)
        onPauseOrDispose { stage.show(false) }
    }
    val isRinkUp = sight.hockey != null
    BackHandler {
        when {
            // A swipe of the hand that plays is not a way out.
            isRinkUp -> if (!stage.rink.isHeld) stage.rink.leave()
            sight.held != null && !stage.isAsTheyCame -> stage.putBack()
            else -> onBack()
        }
    }
    if (isRinkUp) NoBarAtTheFoot()

    Box(Modifier.fillMaxSize().background(look.ground.toColor())) {
        if (sight.hasGivenUp) {
            FloorList(tiles, words.people, Modifier.padding(top = insets.top.dp), onOpen)
        } else {
            AndroidView({ FloorView(it, stage) }, Modifier.fillMaxSize()) { it.isRinkUp = isRinkUp }
            // Its own ground until there is a frame of it, and never a black screen.
            AnimatedVisibility(!sight.hasDrawn, enter = fadeIn(tween(0)), exit = fadeOut(tween(if (isCalm) 0 else 240))) {
                Box(Modifier.fillMaxSize().background(look.ground.toColor()))
            }
            if (isSpoken) FloorSpoken(stage, tiles, words, laid?.plan?.slabs?.size ?: 0, laid?.months.orEmpty(), Modifier.padding(top = insets.top.dp, bottom = safe.calculateBottomPadding()))
            else FloorCardPlace(stage, tiles, words, laid?.plan?.slabs?.size ?: 0, look.isDark, insets, Modifier.align(Alignment.BottomCenter))
            if (sight.waited > 0.7) {
                CircularProgressIndicator(
                    Modifier.align(Alignment.Center).semantics { contentDescription = Copy.crews.page.loading }, color = ground.tokens.ink.toColor(),
                )
            }
        }
        AnimatedVisibility(!isRinkUp, enter = fadeIn(tween(250)), exit = fadeOut(tween(250))) { FloorTop(name, sight, ground, onBack) }
        FloorRinkPlace(stage, look.isDark, safe.calculateTopPadding())
        if (showsTimes || (sight.steps.isNotEmpty() && (sight.hasGivenUp || sight.waited > 2.5))) FloorDebug(stage, showsTimes)
    }
}

/** All that the phone has of the screen, also while its bar at the foot is out of the way: nothing jumps when that goes. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun floorSafe(): WindowInsets = WindowInsets.systemBarsIgnoringVisibility.union(WindowInsets.displayCutout)

/** A finger that comes down to the foot of the screen after the glass is not on its way home, or to another app. A swipe
 *  brings the bar back for a moment, and the next one is the system's. */
@Composable
private fun NoBarAtTheFoot() {
    val window = LocalActivity.current?.window ?: return
    DisposableEffect(window) {
        val bars = WindowCompat.getInsetsController(window, window.decorView)
        val was = bars.systemBarsBehavior
        bars.systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
        bars.hide(WindowInsetsCompat.Type.navigationBars())
        onDispose {
            bars.show(WindowInsetsCompat.Type.navigationBars())
            bars.systemBarsBehavior = was
        }
    }
}

/** The score, the way out and whoever may be chosen, over the rink. */
@Composable
private fun FloorRinkPlace(stage: FloorStage, isDark: Boolean, top: Dp) {
    val now = stage.sight.hockey
    // It fades with what it last said on it.
    var last by remember { mutableStateOf(now) }
    if (now != null) last = now
    AnimatedVisibility(now != null, enter = fadeIn(tween(250)), exit = fadeOut(tween(250))) {
        last?.let { FloorHockeyBar(it, isDark, stage.rink::leave, Modifier.padding(top = top)) }
    }
    if (now != null) FloorChooser(stage)
}

/** The far mallet, pressed while somebody else may be chosen for it: everyone the crew has, by the way each plays. */
@Composable
private fun FloorChooser(stage: FloorStage) {
    val far = stage.sight.chooses ?: return
    val half = maxOf(24f, far.radius + 4)
    var players by remember { mutableStateOf<List<FloorHockeyWords.Way>?>(null) }
    Box(
        Modifier.offset((far.middle.x - half).dp, (far.middle.y - half).dp).size((2 * half).dp)
            .semantics { contentDescription = Copy.crews.hockey.choose }
            .clickable(remember { MutableInteractionSource() }, indication = null, role = Role.DropdownList) { players = stage.rink.players() },
    ) {
        DropdownMenu(players != null, { players = null }) {
            for (way in players.orEmpty()) {
                Text(
                    way.name, Modifier.padding(horizontal = 12.dp).padding(top = 12.dp, bottom = 4.dp).semantics { heading() },
                    MaterialTheme.colorScheme.onSurfaceVariant, 13.sp, fontWeight = FontWeight.SemiBold,
                )
                for (animal in way.animals) {
                    val isHere = animal.kind == stage.sight.hockey?.kind
                    DropdownMenuItem(
                        { Text(animal.name) },
                        {
                            players = null
                            stage.rink.seat(animal.kind)
                        },
                        Modifier.semantics { selected = isHere },
                        trailingIcon = { if (isHere) Icon(Icons.Filled.Check, contentDescription = null) },
                    )
                }
            }
        }
    }
}

@Composable
private fun FloorTop(name: String, sight: FloorSight, ground: GridGround, onBack: () -> Unit) {
    val ink = ground.tokens.ink.toColor()
    val isNamed = sight.month != null
    val there = animateFloatAsState(
        if (isNamed) 1f else 0f, tween(((if (isNamed) FloorRings.COMES else FloorRings.GOES) * 1000).roundToInt(), easing = LinearOutSlowInEasing),
    )
    Row(
        Modifier.fillMaxWidth().windowInsetsPadding(floorSafe()).padding(horizontal = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        IconButton(onBack) { Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = Copy.crews.laid.leave(name = name), tint = ink) }
        // The button beside it says the crew's name, and what is heard of a month is FloorSpoken's.
        Box(Modifier.weight(1f).padding(end = 12.dp).clearAndSetSemantics {}, contentAlignment = Alignment.CenterStart) {
            Text(
                name, fontSize = 17.sp, lineHeight = 22.sp, fontWeight = FontWeight.SemiBold, color = ink, maxLines = 1, overflow = TextOverflow.Ellipsis,
                // While a month has the light that month's name stands here.
                modifier = Modifier.graphicsLayer { alpha = if (there.value > 0) 0f else 1f },
            )
            MonthName(sight, ground, Modifier.graphicsLayer { alpha = there.value })
        }
    }
}

/** Large, over the floor and over any thumb on it, in the light that is left there. */
@Composable
private fun MonthName(sight: FloorSight, ground: GridGround, modifier: Modifier) {
    // It goes with the light, and says what it last did meanwhile.
    var last by remember { mutableStateOf(sight.month) }
    sight.month?.let { last = it }
    val month = last ?: return
    val under = FloorLook(ground).ground.toColor()
    val density = LocalDensity.current
    // As large as it is meant to be at any size of text, and smaller where the screen has no room for a long one.
    fun size(share: Float) = with(density) { (FloorRings.NAME * share).dp.toSp() }
    BasicText(
        remember(month) { FloorMonths.name(month) }, maxLines = 1, softWrap = false,
        // No higher than the way back beside it, which it does not move.
        modifier = modifier.height(48.dp).wrapContentHeight(unbounded = true),
        style = LocalTextStyle.current.copy(
            color = Color(if (ground.isDark) 0xFFF5F5F5 else 0xFF141414), fontWeight = FontWeight.Bold, letterSpacing = (-0.02).em, lineHeight = 1.2.em,
            // Close up there are puzzles under it.
            shadow = if (sight.isNear) Shadow(under, blurRadius = with(density) { 10.dp.toPx() }) else null,
        ),
        autoSize = TextAutoSize.StepBased(minFontSize = size(0.5f), maxFontSize = size(1f), stepSize = size(1 / FloorRings.NAME)),
    )
}

@Composable
private fun FloorDebug(stage: FloorStage, showsTimes: Boolean) {
    // Four times a second, whether or not anything is drawn, so that it is seen to stand still.
    val times by produceState(stage.times.told, showsTimes) {
        while (showsTimes) {
            value = stage.times.told
            delay(250)
        }
    }
    Column(Modifier.windowInsetsPadding(WindowInsets.safeDrawing).padding(top = 52.dp)) {
        if (showsTimes) FloorReadout(floorTimes(times, stage.pace?.density ?: 0f))
        FloorReadout(stage.sight.steps)
    }
}

// The card

@Composable
private fun FloorCardPlace(stage: FloorStage, tiles: Map<Int, CrewTile>, words: FloorWords, count: Int, isDark: Boolean, insets: FloorInsets, modifier: Modifier) {
    val sight = stage.sight
    val said = sight.said(words, tiles, count)
    // It fades with what it last said on it.
    var last by remember { mutableStateOf(said) }
    if (said != null) last = said
    val longest = remember(tiles, count) { FloorWords.longest(tiles, count) }
    BoxWithConstraints(modifier.fillMaxWidth(), contentAlignment = Alignment.BottomCenter) {
        // The bell stands beside it. What is the phone's own at the left moves the one as much as the other.
        val start = insets.left - 12
        val keeps = FloorBell.keeps(maxWidth.value, CARD_WIDE, aside = insets.right - 12)
        AnimatedVisibility(said != null, enter = fadeIn(tween(250)), exit = fadeOut(tween(250))) {
            // In the hand, a puzzle the reader was there for has the way into its room said, and to press.
            val opens = sight.held?.let { tiles[it + 1] }?.open == true
            last?.let {
                CappedText(CARD_TEXT) {
                    FloorCard(
                        it, isDark, Modifier.padding(start = (start + 16).dp, end = (start + keeps).dp, bottom = (insets.bottom - insets.strip + 18).dp),
                        button = Copy.crews.page.openPuzzle.takeIf { opens },
                        longest = longest.takeIf { sight.looking is FloorSight.Looking.Table && !sight.hasRung }, action = stage::goThrough,
                    )
                }
            }
        }
    }
}

// For somebody who hears it

/** A screen reader is on, and fingers on the glass are its own. */
@Composable
internal fun rememberIsSpoken(): Boolean {
    val manager = LocalContext.current.getSystemService(Context.ACCESSIBILITY_SERVICE) as? AccessibilityManager ?: return false
    var isOn by remember(manager) { mutableStateOf(manager.isTouchExplorationEnabled) }
    DisposableEffect(manager) {
        val told = AccessibilityManager.TouchExplorationStateChangeListener { isOn = it }
        manager.addTouchExplorationStateChangeListener(told)
        onDispose { manager.removeTouchExplorationStateChangeListener(told) }
    }
    return isOn
}

/** The puzzles as a list that is heard and not seen, over the floor, with the table first. A puzzle in the hand has its
 *  own things to do, and the list is there again when it is put back. */
@Composable
internal fun FloorSpoken(stage: FloorStage, tiles: Map<Int, CrewTile>, words: FloorWords, count: Int, months: List<Int?>, modifier: Modifier = Modifier) {
    val sight = stage.sight
    if (sight.hockey != null) return Box(modifier.fillMaxSize().semantics { contentDescription = Copy.crews.hockey.spoken })
    val held = sight.held?.let { index -> tiles[index + 1]?.let { index to it } }
    if (held != null) {
        Column(modifier.fillMaxSize().verticalScroll(rememberScrollState())) { FloorHeldSpoken(stage, held.second, words) }
        return
    }
    LazyColumn(modifier.fillMaxSize(), verticalArrangement = Arrangement.spacedBy(2.dp)) {
        item(key = "table") { FloorTableSpoken(stage, tiles, count, months) }
        items(count, key = { count - it }) { row ->
            val index = count - 1 - row
            val tile = tiles[index + 1] ?: return@items
            Row(
                Modifier.fillMaxWidth().heightIn(min = 56.dp).semantics { contentDescription = words.all(tile) }
                    .clickable(role = Role.Button) { stage.takeUp(index) },
            ) {}
        }
    }
}

@Composable
private fun FloorTableSpoken(stage: FloorStage, tiles: Map<Int, CrewTile>, count: Int, months: List<Int?>) {
    val sight = stage.sight
    val shown = (sight.looking as? FloorSight.Looking.Table)?.shown ?: count
    val laid = Copy.crews.laid
    Row(
        Modifier.fillMaxWidth().heightIn(min = 56.dp)
            // It comes forward to today again when the reader goes on from it.
            .onFocusChanged { if (!it.isFocused && shown != count) stage.turn(null) }
            .semantics {
                contentDescription = laid.goBack
                stateDescription = FloorWords.night(shown, count, tiles[shown]).spoken
                progressBarRangeInfo = ProgressBarRangeInfo(shown.toFloat(), 0f..maxOf(1, count).toFloat(), maxOf(0, count - 1))
                setProgress { to ->
                    stage.turn(to.roundToInt().coerceIn(0, count).takeIf { it < count })
                    true
                }
                customActions = listOfNotNull(
                    CustomAccessibilityAction(laid.playAll) { stage.playAll(); true },
                    CustomAccessibilityAction(laid.showAll) { stage.showAll(); true }.takeIf { sight.isNear },
                )
            },
    ) {}
    FloorMonthsSpoken(stage, months)
    Row(
        Modifier.fillMaxWidth().heightIn(min = 56.dp).semantics {
            contentDescription = laid.sound
            role = Role.Switch
            toggleableState = ToggleableState(sight.hasSound)
            onClick { stage.setSound(!sight.hasSound); true }
        },
    ) {}
}

/** The months as one value, the first at its foot, and past the last of them every month again. The one that is chosen stays
 *  lit while the reader goes on to its puzzles, since a list is not told where TalkBack is. There is none where all of the
 *  puzzles are of one month. */
@Composable
private fun FloorMonthsSpoken(stage: FloorStage, months: List<Int?>) {
    val all = remember(months) { FloorMonths.all(months) }
    if (all.size < 2) return
    val laid = Copy.crews.laid
    val month = stage.sight.month
    val said = remember(month, months) { month?.let { FloorSaid.of(FloorMonths.name(it), laid.shown(count = months.count { one -> one == it })).spoken } }
    Row(
        Modifier.fillMaxWidth().heightIn(min = 56.dp).semantics {
            contentDescription = laid.month
            stateDescription = said ?: laid.everyMonth
            progressBarRangeInfo = ProgressBarRangeInfo((all.indexOf(month).takeIf { it >= 0 } ?: all.size).toFloat(), 0f..all.size.toFloat(), all.size - 1)
            setProgress { to ->
                stage.show(month = all.getOrNull(to.roundToInt()))
                true
            }
        },
    ) {}
}

@Composable
private fun FloorHeldSpoken(stage: FloorStage, tile: CrewTile, words: FloorWords) {
    val sight = stage.sight
    val laid = Copy.crews.laid
    Row(
        Modifier.fillMaxWidth().heightIn(min = 72.dp).semantics {
            contentDescription = words.puzzle(tile, isUp = true).spoken
            // Said as it comes up, since what was pressed is no longer there.
            liveRegion = LiveRegionMode.Polite
            heading()
        },
    ) {}
    @Composable
    fun act(label: String, body: () -> Unit) = Row(
        Modifier.fillMaxWidth().heightIn(min = 56.dp).semantics { contentDescription = label }.clickable(role = Role.Button, onClick = body),
    ) {}
    if (tile.open) act(Copy.crews.page.openPuzzle, stage::goThrough)
    act(laid.turn, stage::turnOver)
    if (sight.isOver) {
        Row(Modifier.fillMaxWidth().heightIn(min = 56.dp).semantics { contentDescription = words.all(tile) }) {}
    }
    val all = tile.order.size
    val placed = sight.placed ?: all
    Row(
        Modifier.fillMaxWidth().heightIn(min = 56.dp).semantics {
            contentDescription = laid.play
            stateDescription = FloorWords.squares(tile, placed)
            progressBarRangeInfo = ProgressBarRangeInfo(placed.toFloat(), 0f..maxOf(1, all).toFloat())
            setProgress { to ->
                stage.play(to.roundToInt().coerceIn(0, all).takeIf { it < all })
                true
            }
        },
    ) {}
    act(laid.back, stage::putBack)
}
