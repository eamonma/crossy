// The Home Row instrument (design/solve/UX.md, owner ruling 2026-12-05), the Android twin of iOS
// KeyDeck and ReactionKeyFan: the three letter rows and the verb row under them, every frame read off
// SolveLayout, so the views are thin readers of one pure function and clue length can move nothing.
//
// The letter rows keep the deck's key set (QWERTY, REBUS leading the third row, backspace trailing it)
// and fire at touch-down with the key tick. Backspace alone repeats when held (17.6, KeyRepeat): past
// 350 ms it steps about twelve times a second through the held step, which never crosses into the
// previous word; lifting, another key, the fan opening and the deck leaving all stop it.
//
// The verb row sits where Gboard's space row does: the reaction key under REBUS, previous clue, the
// direction bar, next clue, and the pencil key under backspace (D33). The row is one instrument that
// re-divides itself (17.1b): opening the fan never puts anything over the board or the letters; the
// row's five pieces walk from the verb keys to the fan's equal slots on the chrome spring (previous and
// next narrow in place, the bar divides into the middle three), the faces replacing inside them, and
// walk back on close. The reaction key never moves. All fan grammar stays in ReactionFanModel:
// hold-slide-release on the key (the finger mapped through SolveLayout.fanSlot from the first touch),
// tap-tap on the standing fan, firing always closes. Under Reduce Motion the pieces cut to their new
// frames and the faces cross-fade where they stand.

package crossy.ui

import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.snap
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.gestures.waitForUpOrCancellation
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.scale
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.compositeOver
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.onLongClick
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.semantics.toggleableState
import androidx.compose.ui.state.ToggleableState
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.util.lerp
import crossy.design.RGBColor
import crossy.ui.copy.Copy
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/** Place a child at a layout frame, in dp, inside the box the frames are measured in. */
fun Modifier.layoutFrame(r: Rect): Modifier = this.offset(r.left.dp, r.top.dp).size(r.width.dp, r.height.dp)

/** `r` moved into the space whose origin is `origin`'s top-left. */
private fun Rect.relativeTo(origin: Rect): Rect = translate(-origin.left, -origin.top)

private fun lerp(a: Rect, b: Rect, t: Float): Rect =
    Rect(lerp(a.left, b.left, t), lerp(a.top, b.top, t), lerp(a.right, b.right, t), lerp(a.bottom, b.bottom, t))

/** A size the font scale has already chosen (SlotTypeScale) or that never follows it (key legends,
 *  as the system keyboard's do not), drawn at exactly these dp. */
@Composable
fun fixedSp(dpValue: Float): TextUnit = with(LocalDensity.current) { dpValue.dp.toSp() }

/** The line of a [fixedSp] size, both in dp. A part of the size, as a line given in sp is drawn taller than asked at a
 *  large font scale, which grows small sizes more than large ones. */
internal fun fixedLine(size: Float, line: Float): TextUnit = (line / size).em

/** The chrome spring (response 0.30, no overshoot) and the key press's quicker one (0.14). */
internal const val CHROME_STIFFNESS = 438.6f
private const val PRESS_STIFFNESS = 2014f

/** The keys' surface: the deck's quiet tint laid over the canvas, opaque, so pieces that pass over one
 *  another while the verb row divides never darken where they overlap. */
fun keySurface(ground: GridGround): Color {
    val tint = if (ground.isDark) Color.White.copy(alpha = 0.08f) else Color.Black.copy(alpha = 0.06f)
    return tint.compositeOver(ground.tokens.canvas.toColor())
}

private fun keyPressedSurface(ground: GridGround): Color =
    ground.tokens.ink.toColor().copy(alpha = 0.08f).compositeOver(keySurface(ground))

private val keyShape = RoundedCornerShape(DeckLayout.KEY_CORNER_RADIUS.dp)

/** The held-Backspace repeat, one per room: any other key's press, the fan opening and the deck
 *  leaving stop it (design/solve/UX.md, 17.6). */
class DeckRepeat {
    var job: Job? = null
    fun cancel() {
        job?.cancel()
        job = null
    }
}

// MARK: - The letter rows

/** [LetterRows] where the room has them. */
@Composable
internal fun LetterRows(
    layout: SolveLayout,
    ground: GridGround,
    rebusActive: Boolean,
    repeat: DeckRepeat,
    onKey: (DeckKey) -> Unit,
    onKeyTick: () -> Unit,
    onHeldBackspace: () -> Boolean,
    onRepeatTick: () -> Unit,
) = LetterRows(
    layout.letterDeck, layout.metrics.keyHeight, layout.metrics.rowPitch, ground, rebusActive, repeat, onKey, onKeyTick, onHeldBackspace, onRepeatTick,
)

/** The three rows of letters in [deck], each key [keyHeight] high and a row every [rowPitch]. */
@Composable
fun LetterRows(
    deck: Rect,
    keyHeight: Float,
    rowPitch: Float,
    ground: GridGround,
    rebusActive: Boolean,
    repeat: DeckRepeat,
    onKey: (DeckKey) -> Unit,
    onKeyTick: () -> Unit,
    // One step of a held Backspace; false when it changed nothing, which ends the repeat.
    onHeldBackspace: () -> Boolean,
    onRepeatTick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val w = deck.width
    val scope = rememberCoroutineScope()
    val heldStep by rememberUpdatedState(onHeldBackspace)
    val repeatTick by rememberUpdatedState(onRepeatTick)
    Box(Modifier.layoutFrame(deck).then(modifier)) {
        for (row in DeckLayout.LETTER_ROWS.indices) {
            var x = if (row == 1) (w - DeckLayout.rowWidth(1, w)) / 2 else 0f
            val y = rowPitch * row
            for (key in DeckLayout.keys(row)) {
                val kw = if (key is DeckKey.Letter) DeckLayout.keyWidth(w) else DeckLayout.specialKeyWidth(w)
                val frame = Rect(x, y, x + kw, y + keyHeight)
                DeckKeyCap(
                    frame = frame,
                    ground = ground,
                    label = deckKeyLabel(key, rebusActive),
                    onDown = {
                        repeat.cancel()
                        onKeyTick()
                        onKey(key)
                        if (key == DeckKey.Backspace && !rebusActive) {
                            repeat.job = scope.launch { runRepeat({ heldStep() }, { repeatTick() }) }
                        }
                    },
                    onUp = { if (key == DeckKey.Backspace) repeat.cancel() },
                ) {
                    DeckKeyFace(key, ground, rebusActive)
                }
                x += kw + DeckLayout.KEY_SPACING
            }
        }
    }
}

/** The repeat's loop on the frame clock: KeyRepeat says when each step is due; a step that changes
 *  nothing ends it. Cancelling the job (lift, another key, the deck leaving) stops it. */
private suspend fun runRepeat(step: () -> Boolean, tick: () -> Unit) {
    val model = KeyRepeat()
    model.down(withFrameNanos { it } / 1_000_000_000.0)
    while (true) {
        val now = withFrameNanos { it } / 1_000_000_000.0
        if (!model.tick(now)) continue
        if (!step()) return
        tick()
    }
}

/** A deck key's spoken name: its letter, or its act (iOS ClueSpeech.deckKeyLabel). */
internal fun deckKeyLabel(key: DeckKey, rebusActive: Boolean): String = when (key) {
    is DeckKey.Letter -> key.character.toString()
    DeckKey.Backspace -> Copy.solve.keys.delete
    DeckKey.Rebus -> rebusKeyLabel(rebusActive)
}

/** One key cap at its frame: fires at touch-down (the deck's latency posture), presses in on the key
 *  press spring. The gesture loop calls the latest handlers through updated state, never the first
 *  press's (RoomDeckBackspaceTests). */
@Composable
fun DeckKeyCap(
    frame: Rect,
    ground: GridGround,
    label: String,
    onDown: () -> Unit,
    onUp: () -> Unit = {},
    modifier: Modifier = Modifier,
    // A key with more to offer when it is held does its own work as the finger lifts.
    onHold: (() -> Unit)? = null,
    face: @Composable BoxScope.() -> Unit,
) {
    var pressed by remember { mutableStateOf(false) }
    val currentDown by rememberUpdatedState(onDown)
    val currentUp by rememberUpdatedState(onUp)
    val currentHold by rememberUpdatedState(onHold)
    val scale by animateFloatAsState(if (pressed) 0.93f else 1f, spring(1f, PRESS_STIFFNESS), label = "key-press")
    Box(
        Modifier
            .layoutFrame(frame)
            .then(modifier)
            .scale(scale)
            .clip(keyShape)
            .background(if (pressed) keyPressedSurface(ground) else keySurface(ground))
            .semantics {
                contentDescription = label
                role = Role.Button
                onClick { currentDown(); currentUp(); true }
                if (onHold != null) onLongClick { currentHold?.invoke(); true }
            }
            .pointerInput(onHold != null) {
                val holds = onHold != null
                detectTapGestures(
                    onLongPress = if (holds) ({ currentHold?.invoke() }) else null,
                    onTap = if (holds) ({ currentDown() }) else null,
                    onPress = {
                        pressed = true
                        if (!holds) currentDown()
                        tryAwaitRelease()
                        pressed = false
                        currentUp()
                    },
                )
            },
        contentAlignment = Alignment.Center,
    ) {
        face()
    }
}

@Composable
private fun DeckKeyFace(key: DeckKey, ground: GridGround, rebusActive: Boolean) {
    val ink = ground.tokens.ink.toColor()
    when (key) {
        is DeckKey.Letter -> Text(
            key.character.toString(),
            color = ink,
            fontSize = fixedSp(21f),
            fontWeight = FontWeight(ground.glyphWeight),
        )
        DeckKey.Backspace -> BackspaceGlyph(ink, Modifier.size(22.dp, 16.dp))
        DeckKey.Rebus ->
            if (rebusActive) {
                CheckGlyph(ink, Modifier.size(16.dp))
            } else {
                // The legend's capitals are styling (solve.rebus.legend is sentence case); Kotlin's
                // uppercase() is Locale.ROOT, never the device's (INV-1).
                Text(
                    Copy.solve.rebus.legend.uppercase(),
                    color = ink,
                    fontSize = fixedSp(11f),
                    fontWeight = FontWeight.SemiBold,
                    letterSpacing = fixedSp(0.8f),
                )
            }
    }
}

// MARK: - The verb row

@Composable
internal fun VerbRow(
    layout: SolveLayout,
    ground: GridGround,
    fan: ReactionFanModel,
    onFan: (ReactionFanModel) -> Unit,
    onFire: (String) -> Unit,
    // False before the first welcome, when there is no cursor to aim at: the key stands but takes no touch.
    enabled: Boolean,
    // The deck stands (a live room, a seated player): previous, the bar, next and pencil are drawn.
    // Deck-less states keep the reaction key and its fan only.
    showsVerbKeys: Boolean,
    isAcross: Boolean,
    pencilOn: Boolean,
    reduceMotion: Boolean,
    onVerb: (VerbKey) -> Unit,
    onKeyTick: () -> Unit,
    // Any press in the row: stops a held Backspace.
    onAnyDown: () -> Unit,
    modifier: Modifier = Modifier,
    // The call key (design/solve/FLARE.md F1, F2): at the end of the fan, for a seated player in a
    // live room. Null takes it away, mid-hold included.
    call: CallKey? = null,
) {
    val row = layout.verbRow
    val currentFan by rememberUpdatedState(fan)
    val currentOnFan by rememberUpdatedState(onFan)
    val currentOnFire by rememberUpdatedState(onFire)
    val open = fan.isOpen
    val calls = call != null && showsVerbKeys
    // The row's one spring. Under Reduce Motion the frames cut and the faces cross-fade on their own.
    val walk by animateFloatAsState(
        if (open) 1f else 0f,
        if (reduceMotion) snap() else spring(1f, CHROME_STIFFNESS),
        label = "verbRowWalk",
    )
    val faces by animateFloatAsState(
        if (open) 1f else 0f,
        if (reduceMotion) tween(150) else spring(1f, CHROME_STIFFNESS),
        label = "verbRowFaces",
    )

    // The standing fan's idle life (~3 s): the model validates, so a stale timer is a no-op.
    LaunchedEffect(fan.openedAt) {
        val opened = fan.openedAt ?: return@LaunchedEffect
        if (fan.phase != ReactionFanModel.Phase.TAP_OPEN) return@LaunchedEffect
        delay((ReactionFanModel.TAP_OPEN_IDLE_SECONDS * 1000).toLong())
        currentOnFan(currentFan.idleExpired(opened + ReactionFanModel.TAP_OPEN_IDLE_SECONDS))
    }

    val count = fan.emojis.size
    val closed = layout.verbRowFrames(fanOpen = false, count = count).pieces
    val slots = layout.verbRowFrames(fanOpen = true, count = count, call = calls).pieces
    Box(modifier.layoutFrame(row)) {
        for (index in 0 until count) {
            val role = SolveLayout.closedVerbKey(index, count)
            val visible = showsVerbKeys || open || faces > 0f
            if (!visible) continue
            val frame = if (showsVerbKeys) lerp(closed[index], slots[index], walk) else slots[index]
            VerbRowPiece(
                frame = frame.relativeTo(row),
                closedCentre = closed[index].center.x - row.left,
                ground = ground,
                role = role.takeIf { showsVerbKeys },
                open = open,
                faces = faces,
                // A rider has no face of its own while closed: it travels inside the bar until it
                // divides, so its surface grows in as it leaves the bar.
                surfaceAlpha = when {
                    !showsVerbKeys -> faces
                    role == null -> walk
                    else -> 1f
                },
                growIn = !showsVerbKeys && !reduceMotion,
                highlighted = open && fan.highlighted == index,
                emoji = fan.emojis[index],
                isAcross = isAcross,
                enabled = enabled,
                reduceMotion = reduceMotion,
                onPress = { verb ->
                    onAnyDown()
                    onKeyTick()
                    onVerb(verb)
                },
                onTapEmoji = {
                    val step = currentFan.tapEmoji(index)
                    currentOnFan(step.model)
                    (step.effect as? ReactionFanModel.Effect.Fire)?.let { currentOnFire(it.emoji) }
                },
            )
        }
        if (showsVerbKeys) {
            PencilKeyCap(
                frame = layout.pencilKey.relativeTo(row),
                ground = ground,
                on = pencilOn,
                // It steps aside while the fan stands, whose last slot runs over its place.
                steppedAside = 1f - faces,
                enabled = enabled && !open,
                onPress = {
                    onAnyDown()
                    onKeyTick()
                    onVerb(VerbKey.PENCIL)
                },
            )
        }
        if (calls && (open || faces > 0f)) {
            CallKeyCap(
                call = call!!,
                frame = layout.callKey.relativeTo(row),
                ground = ground,
                // It arrives with the emoji, as the pencil steps aside under it.
                shown = faces,
                enabled = enabled && open,
                reduceMotion = reduceMotion,
                onDown = {
                    onAnyDown()
                    onKeyTick()
                },
            )
        }
        ReactionKeyCap(
            layout = layout,
            call = calls,
            frame = layout.reactionKey.relativeTo(row),
            ground = ground,
            open = open,
            enabled = enabled,
            onDown = {
                onAnyDown()
                onKeyTick()
            },
            fan = { currentFan },
            onFan = { currentOnFan(it) },
            onFire = { currentOnFire(it) },
        )
    }
}

/** The reaction key: one gesture, touch-down opens with no latency, the finger's position maps through
 *  the layout's fan slots, release fires, stands the fan open on the key, or cancels. */
@Composable
private fun ReactionKeyCap(
    layout: SolveLayout,
    // The call key stands at the row's end: a finger held over it chooses no emoji.
    call: Boolean,
    frame: Rect,
    ground: GridGround,
    open: Boolean,
    enabled: Boolean,
    onDown: () -> Unit,
    fan: () -> ReactionFanModel,
    onFan: (ReactionFanModel) -> Unit,
    onFire: (String) -> Unit,
) {
    var pressed by remember { mutableStateOf(false) }
    val currentDown by rememberUpdatedState(onDown)
    val currentFan by rememberUpdatedState(fan)
    val currentOnFan by rememberUpdatedState(onFan)
    val currentOnFire by rememberUpdatedState(onFire)
    val scale by animateFloatAsState(if (pressed) 0.93f else 1f, spring(1f, PRESS_STIFFNESS), label = "key-press")
    val density = LocalDensity.current.density
    val origin = layout.reactionKey.topLeft
    fun screen(local: Offset) = origin + Offset(local.x / density, local.y / density)
    Box(
        Modifier
            .layoutFrame(frame)
            .scale(scale)
            .clip(keyShape)
            .background(if (pressed) keyPressedSurface(ground) else keySurface(ground))
            .semantics {
                contentDescription = Copy.room.reactions.react
                role = Role.Button
                if (open) stateDescription = Copy.room.reactions.isOpen
                // TalkBack's activation is the tap fallback: it stands the fan open, or closes a
                // standing one, so the emoji keys become reachable buttons.
                onClick {
                    onFan(fan().holdBegan().holdEnded(over = null, onButton = true, now = reactionNow()).model)
                    true
                }
            }
            .pointerInput(enabled, layout, call) {
                if (!enabled) return@pointerInput
                awaitEachGesture {
                    val down = awaitFirstDown()
                    pressed = true
                    currentDown()
                    val count = currentFan().emojis.size
                    var model = currentFan().holdBegan()
                    currentOnFan(model)
                    var last = down.position
                    while (true) {
                        val event = awaitPointerEvent()
                        val change = event.changes.firstOrNull { it.id == down.id } ?: break
                        last = change.position
                        if (!change.pressed) break
                        val slot = layout.fanSlot(screen(change.position), count, call)
                        if (slot != model.highlighted) {
                            model = model.holdMoved(slot)
                            currentOnFan(model)
                        }
                        change.consume()
                    }
                    pressed = false
                    val point = screen(last)
                    val step = model.holdEnded(layout.fanSlot(point, count, call), layout.isOnReactionKey(point), reactionNow())
                    currentOnFan(step.model)
                    (step.effect as? ReactionFanModel.Effect.Fire)?.let { currentOnFire(it.emoji) }
                }
            },
        contentAlignment = Alignment.Center,
    ) {
        SmileGlyph(
            ground.tokens.ink.toColor(),
            if (pressed) keyPressedSurface(ground) else keySurface(ground),
            filled = open,
            modifier = Modifier.size(21.dp),
        )
    }
}

/** One piece of the verb row: a verb key while the fan is closed, an emoji key while it is open, the
 *  same surface throughout so the key moves instead of swapping. */
@Composable
private fun VerbRowPiece(
    frame: Rect,
    closedCentre: Float,
    ground: GridGround,
    role: VerbKey?,
    open: Boolean,
    faces: Float,
    surfaceAlpha: Float,
    growIn: Boolean,
    highlighted: Boolean,
    emoji: String,
    isAcross: Boolean,
    enabled: Boolean,
    reduceMotion: Boolean,
    onPress: (VerbKey) -> Unit,
    onTapEmoji: () -> Unit,
) {
    var pressed by remember { mutableStateOf(false) }
    val currentPress by rememberUpdatedState(onPress)
    val currentTap by rememberUpdatedState(onTapEmoji)
    val pressScale by animateFloatAsState(if (pressed && !open) 0.93f else 1f, spring(1f, PRESS_STIFFNESS), label = "key-press")
    val highlightScale by animateFloatAsState(
        if (highlighted && !reduceMotion) 1.22f else 1f,
        if (reduceMotion) snap() else spring(1f, Spring.StiffnessMedium),
        label = "verbRowHighlight",
    )
    val riding = !open && role == null
    val ink = ground.tokens.ink.toColor()
    // A verb face holds its closed centre while the glass narrows under it (17.6).
    val faceOffset = closedCentre - frame.center.x
    val growScale = if (growIn) lerp(0.9f, 1f, faces) else 1f
    Box(
        Modifier
            .layoutFrame(frame)
            .scale(pressScale * growScale)
            .alpha(surfaceAlpha)
            .clip(keyShape)
            .background(keySurface(ground))
            .background(ink.copy(alpha = if (highlighted) 0.10f else 0f))
            .then(
                if (riding) Modifier.clearAndSetSemantics {} else Modifier.semantics {
                if (open) {
                    contentDescription = Copy.room.reactions.send(emoji = emoji)
                    this.role = Role.Button
                    onClick { currentTap(); true }
                } else when (role) {
                    VerbKey.PREVIOUS_CLUE -> {
                        contentDescription = Copy.solve.previousClue
                        this.role = Role.Button
                        onClick { currentPress(VerbKey.PREVIOUS_CLUE); true }
                    }
                    VerbKey.NEXT_CLUE -> {
                        contentDescription = Copy.solve.nextClue
                        this.role = Role.Button
                        onClick { currentPress(VerbKey.NEXT_CLUE); true }
                    }
                    VerbKey.DIRECTION -> {
                        contentDescription = Copy.solve.directionKey.name
                        stateDescription = Copy.solve.direction.name(direction = directionCode(isAcross))
                        this.role = Role.Button
                        onClick(label = Copy.solve.switchDirection(direction = directionCode(!isAcross))) {
                            currentPress(VerbKey.DIRECTION)
                            true
                        }
                    }
                    else -> Unit
                }
            },
            )
            // A rider travelling inside the bar takes no pointer input at all: a pointer node, even an
            // idle one, would win the hit test over the bar beneath it.
            .then(
                if (!enabled || riding) Modifier else Modifier.pointerInput(open, role) {
                    if (open) {
                        detectTapGestures(onTap = { currentTap() })
                    } else {
                        val verb = role ?: return@pointerInput
                        awaitEachGesture {
                            awaitFirstDown()
                            pressed = true
                            currentPress(verb)
                            waitForUpOrCancellation()
                            pressed = false
                        }
                    }
                },
            ),
        contentAlignment = Alignment.Center,
    ) {
        if (role != null) {
            Box(
                Modifier
                    .offset(faceOffset.dp)
                    .alpha(1f - faces)
                    .scale(if (reduceMotion) 1f else lerp(1f, 0.8f, faces)),
            ) {
                VerbFace(role, ground, isAcross, frame.width)
            }
        }
        Text(
            emoji,
            fontSize = fixedSp(25f),
            modifier = Modifier
                .alpha(faces)
                .scale((if (reduceMotion) 1f else lerp(0.8f, 1f, faces)) * highlightScale),
        )
    }
}

@Composable
private fun VerbFace(role: VerbKey, ground: GridGround, isAcross: Boolean, barWidth: Float) {
    val ink = ground.tokens.ink.toColor()
    when (role) {
        VerbKey.PREVIOUS_CLUE -> ChevronGlyph(ink, pointsRight = false, modifier = Modifier.size(12.dp, 18.dp))
        VerbKey.NEXT_CLUE -> ChevronGlyph(ink, pointsRight = true, modifier = Modifier.size(12.dp, 18.dp))
        VerbKey.DIRECTION -> DirectionFace(ground, isAcross, barWidth)
        VerbKey.REACT, VerbKey.PENCIL -> Unit
    }
}

/** The direction bar's face: the axis as an arrow and a word, achromatic like all chrome. A narrow
 *  phone's bar may not hold the word: the face then keeps the arrow alone. The word is measured at its
 *  widest, so the face never changes shape between Across and Down on the same phone. */
@Composable
private fun DirectionFace(ground: GridGround, isAcross: Boolean, barWidth: Float) {
    val ink = ground.tokens.ink.toColor()
    val measurer = rememberTextMeasurer()
    val density = LocalDensity.current
    val style = TextStyle(fontSize = fixedSp(15f), fontWeight = FontWeight.Medium)
    val across = Copy.solve.direction.name(direction = directionCode(true))
    val down = Copy.solve.direction.name(direction = directionCode(false))
    val wordWidth = remember(across, down, style, density) {
        maxOf(measurer.measure(across, style).size.width, measurer.measure(down, style).size.width) / density.density
    }
    val arrow = 16f
    val gap = 5f
    val fits = arrow + gap + wordWidth + 4f <= barWidth
    Row(verticalAlignment = Alignment.CenterVertically) {
        ArrowGlyph(ink, down = !isAcross, modifier = Modifier.size(arrow.dp, 14.dp))
        if (fits) {
            Spacer(Modifier.width(gap.dp))
            Box(Modifier.width(wordWidth.dp)) {
                Text(Copy.solve.direction.name(direction = directionCode(isAcross)), color = ink, style = style)
            }
        }
    }
}

/** The pencil key (D33): a pencil on the key's ground; on, the face fills with graphite and the pencil
 *  turns to the square's paper, so the key shows the style the next letter takes. Pressed at
 *  touch-down with the deck's tick. A toggle for TalkBack. */
@Composable
private fun PencilKeyCap(
    frame: Rect,
    ground: GridGround,
    on: Boolean,
    steppedAside: Float,
    enabled: Boolean,
    onPress: () -> Unit,
) {
    var pressed by remember { mutableStateOf(false) }
    val currentPress by rememberUpdatedState(onPress)
    val scale by animateFloatAsState(if (pressed) 0.93f else 1f, spring(1f, PRESS_STIFFNESS), label = "key-press")
    val fill = if (on) ground.graphite.toColor() else if (pressed) keyPressedSurface(ground) else keySurface(ground)
    val glyph = if (on) ground.board.cell.toColor() else ground.tokens.ink.toColor()
    Box(
        Modifier
            .layoutFrame(frame)
            .scale(scale)
            .alpha(steppedAside)
            .clip(keyShape)
            .background(fill)
            .then(
                if (!enabled) Modifier.clearAndSetSemantics {} else Modifier.semantics {
                    contentDescription = Copy.solve.pencil.name
                    role = Role.Switch
                    toggleableState = ToggleableState(on)
                    onClick { currentPress(); true }
                },
            )
            // Stepped aside under the fan's last slot, the key takes no pointer input, so the slot gets
            // the touch.
            .then(
                if (!enabled) Modifier else Modifier.pointerInput(Unit) {
                    awaitEachGesture {
                        awaitFirstDown()
                        pressed = true
                        currentPress()
                        waitForUpOrCancellation()
                        pressed = false
                    }
                },
            ),
        contentAlignment = Alignment.Center,
    ) {
        PencilGlyph(glyph, Modifier.size(20.dp))
    }
}

// MARK: - The call key

/** The call key's state, held by the room (design/solve/FLARE.md F1, F3, F5): whose marker it wears,
 *  the button's model, the room's flare clock, and the three ways in. A finger's hold runs through
 *  [onDown] and [onUp]; TalkBack, Switch Access and Voice Access activate it through [onActivate],
 *  which sends at once. */
class CallKey(
    val initial: String,
    val colour: RGBColor,
    val button: FlareButton,
    val now: () -> Double,
    val onDown: () -> Unit,
    val onUp: () -> Unit,
    val onActivate: () -> Unit,
)

/** The call key: the person's own marker, their initial on their colour, as their puck shows it, so
 *  it reads as "me". A held finger fills the key with their colour from the floor up; once sent it
 *  rests, the marker quiet and the fill draining as the rest runs out (F5). Under Reduce Motion the
 *  rest holds still: only the finger moves the fill. */
@Composable
private fun CallKeyCap(
    call: CallKey,
    frame: Rect,
    ground: GridGround,
    shown: Float,
    enabled: Boolean,
    reduceMotion: Boolean,
    onDown: () -> Unit,
) {
    var pressed by remember { mutableStateOf(false) }
    val currentCall by rememberUpdatedState(call)
    val currentDown by rememberUpdatedState(onDown)
    val scale by animateFloatAsState(if (pressed) 0.93f else 1f, spring(1f, PRESS_STIFFNESS), label = "key-press")
    // The key's own frame clock while it fills or rests, so only the key redraws.
    var frameTick by remember { mutableStateOf(0L) }
    val button = call.button
    LaunchedEffect(button) {
        while (button.isHolding || button.isResting(currentCall.now())) withFrameNanos { frameTick = it }
        frameTick += 1
    }
    val now = frameTick.let { call.now() }
    val resting = button.isResting(now)
    val growScale = if (reduceMotion) 1f else lerp(0.9f, 1f, shown)
    Box(
        Modifier
            .layoutFrame(frame)
            .scale(scale * growScale)
            .alpha(shown)
            .clip(keyShape)
            .background(keySurface(ground))
            .then(
                if (!enabled) Modifier.clearAndSetSemantics {} else Modifier.semantics {
                    contentDescription = Copy.room.flare.button
                    role = Role.Button
                    if (resting) stateDescription = Copy.room.flare.resting
                    onClick { currentCall.onActivate(); true }
                },
            )
            .then(
                if (!enabled) Modifier else Modifier.pointerInput(Unit) {
                    awaitEachGesture {
                        awaitFirstDown()
                        pressed = true
                        currentDown()
                        currentCall.onDown()
                        waitForUpOrCancellation()
                        pressed = false
                        currentCall.onUp()
                    }
                },
            ),
        contentAlignment = Alignment.Center,
    ) {
        Canvas(Modifier.fillMaxSize()) {
            frameTick // the frame clock's read: redraw as the fill moves
            val t = call.now()
            val level = when {
                call.button.isHolding -> call.button.holdProgress(t)
                call.button.isResting(t) -> if (reduceMotion) 1f else call.button.restRemaining(t)
                else -> 0f
            }
            if (level > 0f) {
                val alpha = if (call.button.isHolding) 0.34f else 0.14f
                val h = size.height * level
                drawRect(call.colour.toColor().copy(alpha = alpha), Offset(0f, size.height - h), androidx.compose.ui.geometry.Size(size.width, h))
            }
        }
        Box(
            Modifier
                .size(26.dp)
                .alpha(if (resting) 0.4f else 1f)
                .clip(androidx.compose.foundation.shape.CircleShape)
                .background(call.colour.toColor()),
            contentAlignment = Alignment.Center,
        ) {
            Text(call.initial, color = ground.initialInk(call.colour).toColor(), fontSize = fixedSp(12f), fontWeight = FontWeight.Bold)
        }
    }
}

// MARK: - Glyphs (drawn, so they need no icon pack and stay crisp at any density)

@Composable
fun ChevronGlyph(color: Color, pointsRight: Boolean, modifier: Modifier) {
    Canvas(modifier) {
        val w = size.width
        val h = size.height
        val stroke = 2.2.dp.toPx()
        val path = Path().apply {
            if (pointsRight) {
                moveTo(w * 0.2f, h * 0.1f); lineTo(w * 0.8f, h * 0.5f); lineTo(w * 0.2f, h * 0.9f)
            } else {
                moveTo(w * 0.8f, h * 0.1f); lineTo(w * 0.2f, h * 0.5f); lineTo(w * 0.8f, h * 0.9f)
            }
        }
        drawPath(path, color, style = Stroke(stroke, cap = StrokeCap.Round, join = StrokeJoin.Round))
    }
}

@Composable
fun ArrowGlyph(color: Color, down: Boolean, modifier: Modifier) {
    Canvas(modifier) {
        val stroke = 2.dp.toPx()
        rotate(if (down) 90f else 0f) {
            val cy = size.height / 2
            val w = size.width
            val s = minOf(size.width, size.height)
            val cx = w / 2
            val half = s * 0.45f
            drawLine(color, Offset(cx - half, cy), Offset(cx + half, cy), stroke, StrokeCap.Round)
            val head = Path().apply {
                moveTo(cx + half - s * 0.32f, cy - s * 0.32f); lineTo(cx + half, cy); lineTo(cx + half - s * 0.32f, cy + s * 0.32f)
            }
            drawPath(head, color, style = Stroke(stroke, cap = StrokeCap.Round, join = StrokeJoin.Round))
        }
    }
}

@Composable
private fun BackspaceGlyph(color: Color, modifier: Modifier) {
    Canvas(modifier) {
        val w = size.width
        val h = size.height
        val stroke = 1.8.dp.toPx()
        val tip = w * 0.28f
        val r = 2.dp.toPx()
        val outline = Path().apply {
            moveTo(tip, 0f + stroke / 2)
            lineTo(w - r - stroke / 2, stroke / 2)
            quadraticTo(w - stroke / 2, stroke / 2, w - stroke / 2, r + stroke / 2)
            lineTo(w - stroke / 2, h - r - stroke / 2)
            quadraticTo(w - stroke / 2, h - stroke / 2, w - r - stroke / 2, h - stroke / 2)
            lineTo(tip, h - stroke / 2)
            lineTo(stroke / 2, h / 2)
            close()
        }
        drawPath(outline, color, style = Stroke(stroke, join = StrokeJoin.Round))
        val cx = (tip + w) / 2
        val cy = h / 2
        val x = h * 0.2f
        drawLine(color, Offset(cx - x, cy - x), Offset(cx + x, cy + x), stroke, StrokeCap.Round)
        drawLine(color, Offset(cx - x, cy + x), Offset(cx + x, cy - x), stroke, StrokeCap.Round)
    }
}

@Composable
internal fun CheckGlyph(color: Color, modifier: Modifier) {
    Canvas(modifier) {
        val w = size.width
        val h = size.height
        val path = Path().apply { moveTo(w * 0.1f, h * 0.55f); lineTo(w * 0.4f, h * 0.85f); lineTo(w * 0.92f, h * 0.18f) }
        drawPath(path, color, style = Stroke(2.2.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round))
    }
}

/** The reaction key's face: a smiling face, outlined at rest and filled while the fan stands (its
 *  features then cut in the key's own ground). */
@Composable
private fun SmileGlyph(color: Color, ground: Color, filled: Boolean, modifier: Modifier) {
    Canvas(modifier) {
        val s = size.minDimension
        val c = Offset(size.width / 2, size.height / 2)
        val stroke = 1.8.dp.toPx()
        val r = s / 2 - stroke / 2
        val feature = if (filled) ground else color
        if (filled) drawCircle(color, r + stroke / 2, c) else drawCircle(color, r, c, style = Stroke(stroke))
        val eye = s * 0.075f
        drawCircle(feature, eye, c + Offset(-s * 0.17f, -s * 0.1f))
        drawCircle(feature, eye, c + Offset(s * 0.17f, -s * 0.1f))
        drawArc(
            color = feature,
            startAngle = 20f,
            sweepAngle = 140f,
            useCenter = false,
            topLeft = c + Offset(-s * 0.24f, -s * 0.2f),
            size = androidx.compose.ui.geometry.Size(s * 0.48f, s * 0.44f),
            style = Stroke(stroke, cap = StrokeCap.Round),
        )
    }
}

/** A pencil drawn on a 24-unit square, tip at the lower left: the body, a break before the eraser, and
 *  the sharpened cone, one colour. */
@Composable
internal fun PencilGlyph(color: Color, modifier: Modifier) {
    Canvas(modifier) {
        val u = size.minDimension / 24f
        rotate(-45f) {
            val cx = size.width / 2f
            val cy = size.height / 2f
            val half = 3.2f * u
            drawRoundRect(
                color,
                topLeft = Offset(cx - 6f * u, cy - half),
                size = androidx.compose.ui.geometry.Size(9.6f * u, 2 * half),
                cornerRadius = androidx.compose.ui.geometry.CornerRadius(0.6f * u),
            )
            drawRoundRect(
                color,
                topLeft = Offset(cx + 4.8f * u, cy - half),
                size = androidx.compose.ui.geometry.Size(3.4f * u, 2 * half),
                cornerRadius = androidx.compose.ui.geometry.CornerRadius(1.2f * u),
            )
            val cone = Path().apply {
                moveTo(cx - 6.6f * u, cy - half)
                lineTo(cx - 11f * u, cy)
                lineTo(cx - 6.6f * u, cy + half)
                close()
            }
            drawPath(cone, color)
        }
    }
}
