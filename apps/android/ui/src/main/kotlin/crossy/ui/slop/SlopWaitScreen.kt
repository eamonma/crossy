// A waiting room, and the turn into solving (PROTOCOL.md section 12e). The board stands where the solving screen
// will have it, with the line that is always true in the clue's own place and the scratch card's stub where the
// keys come up. In a second at the end the stub tears off and the art goes; the board does not move.

package crossy.ui.slop

import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.focusable
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.systemGestureExclusion
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.MoreVert
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.IconButtonDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Outline
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.TransformOrigin
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.hapticfeedback.HapticFeedback
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.SubcomposeLayout
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.positionInRoot
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.toggleableState
import androidx.compose.ui.state.ToggleableState
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.zIndex
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.currentStateAsState
import androidx.lifecycle.repeatOnLifecycle
import crossy.slop.SlopDeal
import crossy.slop.SlopScenes
import crossy.slop.SlopSuit
import crossy.slop.SnakeWay
import crossy.slop.WaitScreen
import crossy.ui.GridSelection
import crossy.ui.SlotTextSize
import crossy.ui.SolveLayout
import crossy.ui.SolveSafeArea
import crossy.ui.copy.Copy
import crossy.ui.crews.CrewColors
import crossy.ui.crews.CrewNothingHere
import crossy.ui.currentGround
import crossy.ui.layoutFrame
import crossy.ui.plan.personClock
import crossy.ui.rememberReduceMotion
import crossy.ui.toColor
import kotlin.math.abs
import kotlin.math.hypot
import kotlin.math.roundToInt
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/** How far the turn into solving has come. */
internal enum class SlopTurn { WAITING, READY, TEARING }

/** [onShare]: the room link, to send on. [load]: fetch the game this has become and keep it, answering null, or
 *  why it did not come. [onRoom]: into that game, with the square this person starts on. The room draws under the
 *  system bars, so it reads their insets itself. */
@Composable
fun SlopWaitScreen(
    model: SlopRoomModel,
    onLeave: () -> Unit,
    onGone: () -> Unit,
    onShare: (String) -> Unit,
    load: suspend (gameId: String) -> String?,
    onRoom: (gameId: String, start: GridSelection?) -> Unit,
) {
    val haptics = LocalHapticFeedback.current
    val view = LocalView.current
    val clock = personClock()
    val owner = LocalLifecycleOwner.current
    val stands by owner.lifecycle.currentStateAsState()
    val isAwake = stands.isAtLeast(Lifecycle.State.RESUMED)
    val isStill = rememberReduceMotion()
    val isSpoken = isSpoken()
    // Foil and a snake are for a hand that can see them. A screen reader gets the board and the line.
    val hasSnake = !isStill && !isSpoken
    val game = remember(model, model.pattern) { model.pattern?.let { pattern -> SnakeGame(pattern) { haptics.feel(it) } } }
    var plays by remember(game) { mutableStateOf(true) }
    var turn by remember { mutableStateOf(SlopTurn.WAITING) }
    var failure by remember { mutableStateOf<String?>(null) }
    var tries by remember { mutableStateOf(0) }
    var isChanging by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()

    @Suppress("DEPRECATION")
    fun say(words: String) = view.announceForAccessibility(words)

    // Asked for while this person is looking, and at once when they come back.
    LaunchedEffect(model, owner) { owner.repeatOnLifecycle(Lifecycle.State.RESUMED) { model.keepLooking() } }
    LaunchedEffect(model.state) { if (model.state == SlopRoomModel.State.Gone) onGone() }
    val hasPattern = model.pattern != null
    val hadPattern = remember { booleanArrayOf(hasPattern) }
    LaunchedEffect(hasPattern) {
        if (hasPattern && !hadPattern[0] && turn == SlopTurn.WAITING) {
            haptics.performHapticFeedback(HapticFeedbackType.Confirm)
            say(Copy.slop.say.pattern)
        }
        hadPattern[0] = hasPattern
    }
    val title = model.wait?.ask?.title
    LaunchedEffect(title) { if (title != null) say(Copy.slop.say.title(title = title)) }
    LaunchedEffect(model.line) { model.wait?.takeIf { model.line.isOver }?.let { say(SlopWords.line(model.line, it, model.isYours, null)) } }
    LaunchedEffect(isAwake, isStill) { if (isAwake) playByTheClock(model, isStill) { turn == SlopTurn.WAITING } }

    // The turn. Where nobody saw the pattern, the room simply opens.
    val becomes = model.gameId
    val latest = rememberUpdatedState(isAwake)
    LaunchedEffect(becomes, tries) {
        val gameId = becomes ?: return@LaunchedEffect
        val isSeen = model.hasBoard && latest.value
        model.showLastPattern()
        isChanging = false
        val cell = (if (hasSnake && plays) game?.freeze() else null) ?: model.yourStart
        val start = cell?.let { GridSelection(it, model.pattern?.entryAt(it)?.isAcross ?: true) }
        failure = null
        if (isSeen && turn == SlopTurn.WAITING) {
            say(Copy.slop.line.ready)
            turn = SlopTurn.READY
            haptics.performHapticFeedback(HapticFeedbackType.Confirm)
            delay(if (isStill) 700 else 520)
        }
        // The art stays until there is a room to leave for.
        failure = load(gameId)
        if (failure != null) return@LaunchedEffect
        if (isSeen) {
            turn = SlopTurn.TEARING
            haptics.performHapticFeedback(HapticFeedbackType.GestureEnd)
            delay(if (isStill) 250 else TEAR_MS.toLong())
        }
        onRoom(gameId, start)
    }

    Box(Modifier.fillMaxSize().background(currentGround().tokens.canvas.toColor())) {
        when (val state = model.state) {
            is SlopRoomModel.State.Failed -> CrewNothingHere(
                Copy.slop.wait.failed, SlopWords.whyNot(state.failure, System.currentTimeMillis(), clock), Copy.slop.wait.retry,
            ) { scope.launch { model.look() } }
            SlopRoomModel.State.Open -> SlopStanding(
                model, turn, failure, game.takeIf { hasSnake && plays }, hasSnake, isAwake, isFoiled = hasSnake, onShare,
                onSnake = { plays = !plays }, onChange = { isChanging = true }, onOpen = failure?.let { { tries += 1 } },
            )
            else -> Box(Modifier.fillMaxSize().semantics { contentDescription = Copy.slop.wait.loading }) {
                SlopGround(Offset(0.5f, 0.45f), 0.3f, Modifier.fillMaxSize())
            }
        }
        SlopBar(model, turn, onLeave, onChange = { isChanging = true })
    }
    if (isChanging) SlopChangeSheet(model) { isChanging = false }
}

/** Whether TalkBack or another screen reader that is touched is on. */
@Composable
private fun isSpoken(): Boolean {
    val context = LocalContext.current
    val spoken by produceState(false, context) {
        val access = context.getSystemService(android.view.accessibility.AccessibilityManager::class.java) ?: return@produceState
        value = access.isTouchExplorationEnabled
        val listener = android.view.accessibility.AccessibilityManager.TouchExplorationStateChangeListener { value = it }
        access.addTouchExplorationStateChangeListener(listener)
        awaitDispose { access.removeTouchExplorationStateChangeListener(listener) }
    }
    return spoken
}

/** How the turns of a game, and of the foil, feel in the hand. */
private fun HapticFeedback.feel(feel: SnakeFeel) = performHapticFeedback(
    when (feel) {
        SnakeFeel.TURN -> HapticFeedbackType.SegmentTick
        SnakeFeel.WALL -> HapticFeedbackType.SegmentFrequentTick
        SnakeFeel.CRASH -> HapticFeedbackType.Reject
        SnakeFeel.EAT, SnakeFeel.PLACE -> HapticFeedbackType.ContextClick
    },
)

/** How long a pattern stays before the next one, and with less motion. */
private const val PATTERN_SECONDS = 1.35
private const val PATTERN_SECONDS_STILL = 2.0
private const val TEAR_MS = 480

/** The patterns and the jokes, turned over while somebody watches. Until there is a board, the jokes are turned
 *  over by whoever scratches them. */
private suspend fun playByTheClock(model: SlopRoomModel, isStill: Boolean, isWaiting: () -> Boolean) {
    var pattern = 0.0
    var scene = 0.0
    var shown = model.scenes?.now?.id
    var last = System.nanoTime()
    while (isWaiting()) {
        delay(100)
        val now = System.nanoTime()
        val gone = (now - last) / 1e9
        last = now
        model.watched(gone)
        pattern = if (model.played?.hasNext == true) pattern + gone else 0.0
        if (pattern >= if (isStill) PATTERN_SECONDS_STILL else PATTERN_SECONDS) {
            pattern = 0.0
            model.showNextPattern()
        }
        if (model.scenes?.now?.id != shown) {
            shown = model.scenes?.now?.id
            scene = 0.0
        }
        scene += gone
        if (model.hasBoard && !isStill && scene * 1000 >= SlopScenes.MILLISECONDS) model.nextScene()
    }
}

// MARK: The bar

private val BAR = 56.dp

/** Back, and for whoever asked a menu: change the words, who sees them, stop the puzzle. */
@Composable
private fun BoxScope.SlopBar(model: SlopRoomModel, turn: SlopTurn, onLeave: () -> Unit, onChange: () -> Unit) {
    val insets = WindowInsets.safeDrawing
    val top = with(LocalDensity.current) { insets.getTop(this).toDp() }
    val scope = rememberCoroutineScope()
    var isUp by remember { mutableStateOf(false) }
    var asksToStop by remember { mutableStateOf(false) }
    val colors = IconButtonDefaults.iconButtonColors(containerColor = SlopColors.ox.copy(alpha = 0.72f), contentColor = SlopColors.gold0)
    val may = model.screen?.may.orEmpty()
    val stops = model.isYours && WaitScreen.Press.STOP in may
    if (turn == SlopTurn.TEARING) return
    Row(Modifier.align(Alignment.TopCenter).padding(top = top).fillMaxWidth().heightIn(min = BAR).padding(horizontal = 8.dp), Arrangement.SpaceBetween, Alignment.CenterVertically) {
        IconButton(onLeave, colors = colors) { Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = Copy.slop.wait.leave) }
        if (stops) {
            Box {
                IconButton({ isUp = true }, colors = colors) { Icon(Icons.Filled.MoreVert, contentDescription = Copy.slop.wait.more) }
                DropdownMenu(isUp, { isUp = false }) {
                    // Once the pattern is done the puzzle is nearly there, and only a stop is offered.
                    if (!model.isSettled) DropdownMenuItem({ Text(Copy.slop.wait.change) }, { isUp = false; onChange() })
                    val ask = model.wait?.ask
                    if (ask != null && (WaitScreen.Press.KEEP_WORDS in may || WaitScreen.Press.SHOW_WORDS in may)) {
                        val isShown = !ask.wordsPrivate
                        DropdownMenuItem(
                            text = {
                                Column(Modifier.padding(vertical = 4.dp)) {
                                    Text(Copy.slop.ask.show)
                                    if (ask.wordsPrivate && ask.namesSomeone) {
                                        Text(Copy.slop.wait.namesSomeone, color = CrewColors.quiet(currentGround()), fontSize = 13.sp, lineHeight = 18.sp)
                                    }
                                }
                            },
                            onClick = { scope.launch { model.keepWords(isShown) } },
                            modifier = Modifier.semantics { role = Role.Switch; toggleableState = ToggleableState(isShown) },
                            trailingIcon = { if (isShown) Icon(Icons.Filled.Check, contentDescription = null) else Box(Modifier.size(24.dp)) },
                        )
                    }
                    DropdownMenuItem({ Text(Copy.slop.wait.stop, color = MaterialTheme.colorScheme.error) }, { isUp = false; asksToStop = true })
                }
            }
        }
    }
    // Gone with the menu's own reason: a puzzle that was finished meanwhile is not there to stop.
    if (asksToStop && stops) {
        AlertDialog(
            onDismissRequest = { asksToStop = false },
            title = { Text(Copy.slop.card.title) },
            confirmButton = {
                TextButton({ asksToStop = false; scope.launch { model.stop() } }) {
                    Text(Copy.slop.wait.stop, color = MaterialTheme.colorScheme.error)
                }
            },
            dismissButton = { TextButton({ asksToStop = false }) { Text(Copy.slop.wait.keepPuzzle) } },
        )
    }
}

// MARK: The room, standing

/** What is free over the news and under it, at the least, in dp. */
private const val NEWS_AIR = 6f

@Composable
private fun SlopStanding(
    model: SlopRoomModel, turn: SlopTurn, failure: String?, game: SnakeGame?, hasSnake: Boolean, isAwake: Boolean, isFoiled: Boolean,
    onShare: (String) -> Unit, onSnake: () -> Unit, onChange: () -> Unit, onOpen: (() -> Unit)?,
) {
    val wait = model.wait ?: return
    val density = LocalDensity.current
    val isStill = rememberReduceMotion()
    val haptics = LocalHapticFeedback.current
    val insets = WindowInsets.safeDrawing
    val top = with(density) { insets.getTop(this).toDp() }
    val bottom = with(density) { insets.getBottom(this).toDp() }
    val torn by animateFloatAsState(
        if (turn == SlopTurn.TEARING) 1f else 0f, if (isStill) tween(220) else tween(TEAR_MS, easing = CubicBezierEasing(0.55f, 0.02f, 0.85f, 0.4f)), label = "torn",
    )
    BoxWithConstraints(Modifier.fillMaxSize()) {
        // The room's own layout, from the foot up, so the board stands where the room will have it.
        val layout = remember(maxWidth, maxHeight, top, bottom, density.fontScale) {
            SolveLayout.make(maxWidth.value, maxHeight.value, SolveSafeArea(top.value + BAR.value, bottom.value), SlotTextSize.fromFontScale(density.fontScale))
        }
        val size = wait.ask.size
        val board = layout.boardFrame(size, size)
        val type = rememberSlopType()
        val sheets = remember(type) { SlopFoilSheets(type) }
        val card = remember(sheets) { SlopCard(sheets) }
        val next = if (model.hasBoard) SlopUnder.Board(wait.ask.askId) else model.scenes?.let { SlopUnder.Joke(wait.ask.askId, it.now) }
        // The jokes and the patterns are under foil until the pattern is final.
        val foil = isFoiled && !model.isSettled && !model.line.isOver && model.line != WaitScreen.Line.READY
        val under = if (foil) card.standing else next
        Drive(model, card, sheets, next, foil, isAwake)

        // Where the stub begins, once it stands.
        var stub by remember { mutableFloatStateOf(0f) }
        val isTurned = turn != SlopTurn.WAITING
        val focus = remember { FocusRequester() }
        // The arrow keys of a keyboard steer too.
        LaunchedEffect(game != null) { if (game != null) runCatching { focus.requestFocus() } }
        Box(
            Modifier.fillMaxSize()
                .then(if (isTurned) Modifier else Modifier.hands(board, size, model, game, card, haptics, density))
                .focusRequester(focus).focusable(game != null).onKeyEvent { press ->
                    val way = game?.let { press.key.way } ?: return@onKeyEvent false
                    if (press.type == KeyEventType.KeyDown) game.steer(way)
                    true
                },
        ) {
            SlopGround(
                Offset(0.5f, board.center.y / layout.screenHeight), if (model.hasBoard) 0.5f else 0.3f,
                Modifier.fillMaxSize().graphicsLayer { alpha = 1 - torn }, isAwake,
            )
            // In the middle of what the line and the stub leave, which is never less than the news needs.
            val sizes = remember(layout) { SlopNewsSizes(layout.screenWidth) }
            if (stub > 0) {
                val at = (layout.clueSlot.bottom + stub - sizes.tall) / 2
                SlopNewsStrip(
                    SlopSuit.of(model.line), wait.ask.askId, sizes, isStill, isAwake,
                    Modifier.layoutFrame(Rect(0f, at, layout.screenWidth, at + sizes.tall))
                        .graphicsLayer { alpha = 1 - torn; if (!isStill) translationY = torn * 120 * density.density },
                )
            }
            if (under is SlopUnder.Board && model.hasBoard) SlopPlay(model, board, game, isAwake)
            if (under is SlopUnder.Joke) SlopJoke(under, board)
            if (foil || !card.isOff || card.gone < 1f) SlopFoil(card, sheets, Modifier.layoutFrame(board), isAwake)
            // His hand on the foil.
            card.hand?.let { hand ->
                val wide = board.width * 0.27f
                SlopMascot(
                    SlopPose.CARRY,
                    Modifier.offset {
                        IntOffset(
                            ((board.left + hand.at.x * board.width - wide / 2) * density.density).roundToInt(),
                            ((board.top + hand.at.y * board.height - wide / 1.5f) * density.density).roundToInt(),
                        )
                    }.width(wide.dp),
                    isAwake, flips = { hand.goesLeft },
                )
            }
            // The board's lower part is where a thumb steers, and a swipe from its edge is not a way back.
            if (game != null) Box(Modifier.layoutFrame(board).systemGestureExclusion())
            SlopStub(
                model, layout.clueSlot.bottom + sizes.tall + 2 * NEWS_AIR, bottom.value, game, hasSnake, isAwake, failure, onShare = { onShare(wait.link) }, onSnake, onChange, onOpen,
                Modifier.graphicsLayer {
                    // Off along the holes from the left, then down. With less motion it fades where it is.
                    if (isStill) alpha = 1 - torn else {
                        transformOrigin = TransformOrigin(1f, 0.7f)
                        rotationZ = 13 * torn
                        translationY = torn * this.size.height * 1.3f
                    }
                },
            ) { if (!isTurned) stub = it / density.density }
            SlopTruth(model, layout.slotType, game?.hasMoved, Modifier.layoutFrame(layout.clueSlot).zIndex(1f))
        }
    }
}

/** The clock of the scratch card. */
@Composable
private fun Drive(model: SlopRoomModel, card: SlopCard, sheets: SlopFoilSheets, next: SlopUnder?, foil: Boolean, isAwake: Boolean) {
    val wanted = rememberUpdatedState(next)
    // The first sheet is on before the first frame.
    remember(card) { if (foil && next != null) card.step(0f, next, null) }
    LaunchedEffect(card, foil, isAwake) {
        if (!isAwake) return@LaunchedEffect
        if (!foil) wanted.value?.let(card::bare)
        var last = withFrameNanos { it }
        while (true) {
            val now = withFrameNanos { it }
            val gone = minOf(0.1f, (now - last) / 1e9f)
            last = now
            sheets.step(gone)
            val under = wanted.value ?: continue
            if (foil) {
                if (card.step(gone, under, model.played?.n.takeIf { model.hasBoard })) model.nextScene()
            } else if (card.gone < 1f) {
                card.go(gone)
            } else if (sheets.isSettled) {
                break
            }
        }
    }
    LaunchedEffect(foil, next) { if (!foil) next?.let(card::bare) }
}

/** Hands on the page. A stroke steers the snake, from anywhere a thumb hides nothing, and can turn more than once;
 *  on the foil it scratches; and a press on a square of the board picks it. The page's own buttons and lists have
 *  the same touches as ever. */
private fun Modifier.hands(
    board: Rect, size: Int, model: SlopRoomModel, game: SnakeGame?, card: SlopCard, haptics: HapticFeedback, density: Density,
) = pointerInput(board, size, model, game, card) {
    val turnAt = 16f * density.density
    fun dp(at: Offset) = at / density.density
    fun share(at: Offset) = dp(at).let { Offset((it.x - board.left) / board.width, (it.y - board.top) / board.height) }
    awaitEachGesture {
        val down = awaitFirstDown(requireUnconsumed = false, pass = PointerEventPass.Initial)
        val onBoard = board.inflate(20f).contains(dp(down.position))
        var from = down.position
        var hasTurned = false
        var gritty = 0f
        var last = down.position
        if (onBoard) card.scratch(share(from), share(from), FINGER / board.width)
        while (true) {
            val event = awaitPointerEvent(PointerEventPass.Initial)
            val change = event.changes.firstOrNull { it.id == down.id } ?: break
            val at = change.position
            if (!change.pressed) {
                val cell = cellAt(board, size, dp(at))
                val isPress = !hasTurned && hypot(at.x - down.position.x, at.y - down.position.y) < 10 * density.density
                if (isPress && model.isSettled && cell != null && model.pattern?.isOpen(cell) == true) {
                    if (game == null) haptics.performHapticFeedback(HapticFeedbackType.ContextClick)
                    if (game == null || game.press(cell)) model.pick(cell)
                }
                break
            }
            if (onBoard && card.scratch(share(last), share(at), FINGER / board.width)) {
                gritty += hypot(at.x - last.x, at.y - last.y)
                if (gritty > 9 * density.density) {
                    gritty = 0f
                    haptics.performHapticFeedback(HapticFeedbackType.SegmentFrequentTick)
                }
            }
            last = at
            val way = at - from
            if (game != null && maxOf(abs(way.x), abs(way.y)) >= turnAt) {
                game.steer(if (abs(way.x) > abs(way.y)) { if (way.x > 0) SnakeWay.RIGHT else SnakeWay.LEFT } else if (way.y > 0) SnakeWay.DOWN else SnakeWay.UP)
                from = at
                hasTurned = true
            }
        }
    }
}

/** How wide a finger is on the foil, in dp. */
private const val FINGER = 52f

private val Key.way: SnakeWay?
    get() = when (this) {
        Key.DirectionUp -> SnakeWay.UP
        Key.DirectionRight -> SnakeWay.RIGHT
        Key.DirectionDown -> SnakeWay.DOWN
        Key.DirectionLeft -> SnakeWay.LEFT
        else -> null
    }

// MARK: The art

/** A joke over its picture, where the board will be. */
@Composable
private fun SlopJoke(joke: SlopUnder.Joke, board: Rect) {
    val seed = SlopDeal.seed(joke.askId)
    val boast = SlopDecks.boast(joke.scene, seed)
    Box(Modifier.layoutFrame(board)) {
        SlopPicture(SlopDecks.picture(joke.scene, seed), 0f, Modifier.fillMaxSize(), gilt = 9f)
        val row = board.height * if (boast.size == 3) 0.17f else 0.215f
        SlopRows(
            boast, if (joke.scene.id % 2 == 0) SlopMetalKind.CHROME else SlopMetalKind.GOLD,
            Modifier.align(Alignment.BottomCenter).padding(bottom = 18.dp).padding(horizontal = 16.dp).fillMaxWidth().heightIn(min = (row * boast.size).dp, max = (row * boast.size).dp),
        )
    }
}

// MARK: The stub

private fun pose(model: SlopRoomModel): SlopPose = when (model.line) {
    WaitScreen.Line.AHEAD -> SlopPose.STAND
    WaitScreen.Line.FINDING, WaitScreen.Line.PLACING ->
        if (model.wait?.ask?.wordsPrivate == true) SlopPose.NOTE else if (model.hasBoard) SlopPose.BOW else SlopPose.POINT
    WaitScreen.Line.WRITING -> if ((model.scenes?.now?.inStep ?: 0) % 3 == 2) SlopPose.FLAT else SlopPose.WRITE
    WaitScreen.Line.CHECKING -> SlopPose.WRITE
    WaitScreen.Line.READY -> SlopPose.BOW
    WaitScreen.Line.STOPPED -> SlopPose.FLAT
    WaitScreen.Line.REFUSED -> SlopPose.BACK
    WaitScreen.Line.UNFINISHED, WaitScreen.Line.NO_CROSSWORD -> SlopPose.STUCK
}

/** How close together the stub stands. The news has its band on every phone, and the buttons stay over the foot of
 *  the screen. */
private class SlopFit(val top: Dp, val spacing: Dp, val mascot: Dp, val table: Dp) {
    companion object {
        val ROOMY = SlopFit(20.dp, 12.dp, 72.dp, 112.dp)
        val CLOSE = SlopFit(13.dp, 8.dp, 56.dp, 92.dp)

        /** He steps aside, and the words have the width. */
        val CLOSEST = SlopFit(11.dp, 6.dp, 0.dp, 84.dp)
    }
}

/** Under the news, where the keys will be: what the puzzle is, who is here and the buttons. At the largest text it
 *  scrolls, and never comes over the news, the line or the board. */
@Composable
private fun BoxScope.SlopStub(
    model: SlopRoomModel, top: Float, bottom: Float, game: SnakeGame?, hasSnake: Boolean, isAwake: Boolean, failure: String?, onShare: () -> Unit,
    onSnake: () -> Unit, onChange: () -> Unit, onOpen: (() -> Unit)?, modifier: Modifier, onTop: (Float) -> Unit,
) {
    val ground = currentGround()
    BoxWithConstraints(Modifier.fillMaxSize().padding(top = top.dp), contentAlignment = Alignment.BottomCenter) {
        val room = constraints.maxHeight
        Box(
            modifier.onGloballyPositioned { onTop(it.positionInRoot().y) }.fillMaxWidth().shadow(12.dp, SlopHoles).background(ground.tokens.cell.toColor(), SlopHoles).verticalScroll(rememberScrollState()),
        ) {
            SubcomposeLayout(Modifier.fillMaxWidth()) { limits ->
                val side = 16.dp.roundToPx()
                val inside = limits.maxWidth - 2 * side
                val foot = maxOf(bottom, 16f).dp.roundToPx()
                val (about, people, presses) = subcompose("words") {
                    SlopAbout(model, failure)
                    SlopPeople(model, game)
                    SlopPresses(model, hasSnake, game != null, onShare, onSnake, onChange, onOpen, Modifier.fillMaxWidth())
                }
                val hasCrew = model.wait?.crew != null
                fun SlopFit.art(): IntSize = if (hasCrew) IntSize(table.roundToPx(), table.roundToPx()) else IntSize(mascot.roundToPx(), (mascot / 0.75f).roundToPx())
                fun SlopFit.words(): Int = inside - art().width.let { if (it == 0) 0 else it + 10.dp.roundToPx() }
                fun SlopFit.tall(): Int = this.top.roundToPx() + maxOf(about.maxIntrinsicHeight(words()), art().height) + people.maxIntrinsicHeight(limits.maxWidth) +
                    presses.maxIntrinsicHeight(inside) + 2 * spacing.roundToPx() + foot
                val fit = listOf(SlopFit.ROOMY, SlopFit.CLOSE, SlopFit.CLOSEST).firstOrNull { it.tall() <= room } ?: SlopFit.CLOSE

                val art = if (fit.art().width == 0) null else subcompose("art") {
                    if (hasCrew) SlopTable(model, pose(model), fit.table, isAwake) else SlopMascot(pose(model), Modifier.width(fit.mascot), isAwake)
                }.single().measure(Constraints())
                val said = about.measure(Constraints.fixedWidth(fit.words()))
                val here = people.measure(Constraints.fixedWidth(limits.maxWidth))
                val pressed = presses.measure(Constraints.fixedWidth(inside))
                val gap = fit.spacing.roundToPx()
                val peopleAt = fit.top.roundToPx() + maxOf(said.height, art?.height ?: 0) + gap
                val pressesAt = peopleAt + here.height + gap
                layout(limits.maxWidth, pressesAt + pressed.height + foot) {
                    said.placeRelative(side, fit.top.roundToPx())
                    art?.placeRelative(limits.maxWidth - side - art.width, fit.top.roundToPx())
                    here.placeRelative(0, peopleAt)
                    pressed.placeRelative(side, pressesAt)
                }
            }
        }
    }
}

/** Paper with a row of half holes along its top edge. */
internal object SlopHoles : Shape {
    override fun createOutline(size: Size, layoutDirection: LayoutDirection, density: Density): Outline {
        val radius = 4.5f * density.density
        val count = maxOf(1, (size.width / (17 * density.density)).toInt())
        val pitch = size.width / count
        val path = Path().apply {
            lineTo(0f, 0f)
            for (i in 0 until count) {
                val middle = Offset((i + 0.5f) * pitch, 0f)
                lineTo(middle.x - radius, 0f)
                arcTo(Rect(middle, radius), 180f, -180f, forceMoveTo = false)
            }
            lineTo(size.width, 0f)
            lineTo(size.width, size.height)
            lineTo(0f, size.height)
            close()
        }
        return Outline.Generic(path)
    }
}
