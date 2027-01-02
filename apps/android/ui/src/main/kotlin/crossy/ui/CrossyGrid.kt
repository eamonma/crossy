// The Compose Canvas grid (DESIGN.md §10; ARCHITECTURE.md "Canvas grid"). A pure function of its
// render inputs (INV-10: the values are the store's rendered composite and nothing else; the
// renderer computes no gameplay). It honors the §10 module rules exactly:
//
//   * a 36-unit cell module scaled through the camera, one unit factor from module units to pixels;
//   * background precedence block > current > check > cross-reference > active word > teammate >
//     default (CellFill); the room check paints a flat check-token coat (PROTOCOL.md §10, D27);
//   * clue numbers top-left (+2,+10), circles as inset rings, shaded circles as a soft wash;
//   * the local cursor and its active word marked in the player's roster color (color in motion,
//     ID-1) by the mark style (BoardMarkStyle: tint by default, outlined on request, whose rims draw
//     over the lattice and under every glyph); teammate presence anchored bottom-right, clear of the
//     top-left number;
//   * the board paints from its own tones (GridGround.board), apart from the app's surfaces.
//
// Everything draws through the GridCamera (twin of iOS CrossyGridView): the Canvas translates by the
// board origin and scales by points-per-unit, so at rest the camera fits the board to width (nothing
// changes visually until the user zooms) and past that the grid pans and zooms. The camera lives in
// dp; the draw converts to px by display density. Gestures: a two-finger pinch anchored on the
// fingers (Photos/Maps), a one-finger pan when zoomed, a tap that resolves to a cell through the
// camera's inverse transform, and a drag the camera held inert classified into a swipe intent
// (SwipeClassifier). Selection jumps follow the camera to keep the active word clear (I2c), snapping
// under Reduce Motion. The 24dp horizontal edge gutters yield to the system back gesture (iOS
// popGutterWidth). The conflict flash (PROTOCOL.md §8, D02) still paints above every pass, its
// per-frame time sampled through withFrameNanos while flashes are live; Reduce Motion holds the step.
// A press held still on a square for HOLD_MILLIS opens the menu of its clue (design/solve/ASKING.md A1);
// the lift after it does nothing more, and a finger that moves past the touch slop first is a pan or
// a swipe. Every square's value sets on the type ladder (RebusFace, R20 to R23).

package crossy.ui

import android.graphics.Canvas as NativeCanvas
import android.os.Build
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.calculateCentroid
import androidx.compose.foundation.gestures.calculatePan
import androidx.compose.foundation.gestures.calculateZoom
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.BlurEffect
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.clipRect
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.graphics.drawscope.withTransform
import androidx.compose.ui.graphics.layer.drawLayer
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.graphics.rememberGraphicsLayer
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.input.pointer.positionChanged
import androidx.compose.ui.input.pointer.util.VelocityTracker
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextMeasurer
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.drawText
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.unit.IntSize
import crossy.design.Motion
import crossy.design.RGBColor
import crossy.ui.around.AroundLight
import crossy.ui.hands.BoardHand
import crossy.ui.hands.HandInks
import crossy.ui.hands.drawHand
import crossy.ui.pictures.BoardArt
import crossy.ui.pictures.BoardReach
import crossy.ui.pictures.LetterRims
import crossy.ui.pictures.saved
import crossy.ui.vote.CheckWash
import kotlin.math.exp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/**
 * Draw the board. `values` is the rendered composite per filled cell (empty cells absent);
 * `selection` is the local cursor, null for a spectator or before one exists; `activeWord` is the
 * set of cells the selection's word runs through (also the camera-follow frame); `presence` is
 * teammate marks by cell; `cursorTint` is the local player's roster color. `onCellTap` reports a tap
 * in cell coordinates through the camera's inverse transform; `onSwipe` reports a drag the camera
 * held inert, classified into a next/prev-word or toggle intent (SwipeClassifier).
 */
@Composable
fun CrossyGrid(
    geometry: GridGeometry,
    values: Map<Int, String>,
    selection: GridSelection?,
    activeWord: Set<Int>,
    presence: Map<Int, List<PresenceMark>>,
    ground: GridGround,
    cursorTint: RGBColor,
    modifier: Modifier = Modifier,
    // The cells of the clues the active clue cross-references (ClueRefs.referencedCells), tinted
    // faintly relative to the selection. Empty on read-only surfaces that carry no active clue.
    crossReference: Set<Int> = emptySet(),
    // The standing room-check marks (PROTOCOL.md §10, D27), ALREADY through the overlay-suppression
    // rule: a cell with a pending optimistic overlay renders the overlay, not the mark, so the caller
    // passes `checkedWrong - overlayCells` (RoomScreen's visibleCheckMarks). Each member draws a flat
    // full-cell check-token coat, identical for all (a room act, never a personal color), above the
    // cross-reference wash and below the current-cell fill. No animation, no timeout: pure state.
    checkedWrong: Set<Int> = emptySet(),
    // The passing check vote's flagship reveal beat (PROTOCOL.md §10, D32; UX.md U6): while true, the
    // `checkedWrong` marks wash in in ascending cell order rather than appearing at once, each cell's
    // coat animating in over ~360 ms with a per-cell stagger, the whole wash under 900 ms. The grid
    // owns the wash clock (it captures its own frame-clock start when this rises), so the room only
    // says "wash now." False on every ordinary pass (a snapshot's standing marks, a bare puzzleChecked,
    // reduced motion), where the marks render immediately exactly as before.
    washingChecks: Boolean = false,
    // Conflict flashes in flight (GameStore.onConflictFlash routed through RoomScreen). Empty on the
    // happy path; a non-empty book drives a per-frame redraw until it sweeps.
    flashes: FlashBook = FlashBook(),
    // The completion mosaic (apps/ios/DESIGN.md §8; CompletionMoment): the palette and trigger
    // instant the room hands down on gated completion (INV-3). Null on the happy path; a non-null
    // wash blooms every filled cell to its writer's color and drives the per-frame redraw the way a
    // live flash does. On the settle the GLYPH and the crisp field return to ink (`intensity` -> 0)
    // while the BLURRED color field breathes in beneath the letters (`settledWashIntensity` -> 1; the
    // wash-blur ratification), and the endgame's board takes over from there.
    mosaic: MosaicWash? = null,
    // Reduce Motion holds the flash as a step and skips the frame loop, and snaps the camera follow
    // instead of gliding it (RoomScreen's rememberReduceMotion; iOS gates the follow on the same
    // accessibilityReduceMotion signal).
    reduceMotion: Boolean = false,
    // The board's TalkBack semantics (iOS CrossyGridView.accessibilityLabel; the largest a11y gap the
    // wave closes). `gridContentDescription` names the board's shape once; `activeCellDescription` is
    // the live line for the cursor's cell (position, entered letter, axis), announced politely as the
    // cursor travels so a screen reader can drive the solve. Null on read-only surfaces and previews,
    // where the grid carries no cursor to describe.
    gridContentDescription: String? = null,
    activeCellDescription: String? = null,
    // The standing chrome's cover over the board (GridCamera clamp window) and the live cover the
    // selected cell must escape (follow only). Android's grid lays out in its own row rather than
    // full-bleed, so the room passes NONE; the seam a full-bleed board would grow through.
    occlusion: GridOcclusion = GridOcclusion.NONE,
    keepClear: GridOcclusion? = null,
    // How readily a grid swipe turns the page (personal-settings; iOS threads the same SwipeTuning
    // into its grid view). The person's Settings choice, mapped through SwipeSensitivity; STANDARD (the
    // default) reproduces the pre-tuning swipe grammar exactly. Read fresh inside the long-lived gesture
    // recognizer below (which is not keyed on it), the way the solving axis is.
    swipeTuning: SwipeTuning = SwipeTuning.STANDARD,
    // How the board marks you and your friends (BoardMarkStyle; iOS CrossyGridView.markStyle): tint by
    // default, outlined when the person turned on the Solving page's Board switch. Plain data resolved
    // by the composition root; the draw pass asks it for coats and rims and decides nothing itself.
    markStyle: BoardMarkStyle = BoardMarkStyle.TINT,
    // Friends' pictures, for their pucks (PROTOCOL.md §4). Read here and never in the draw: with none, one
    // on its way or one that failed, the puck is the initial.
    avatars: RosterAvatars = RosterAvatars.none,
    // The squares whose letter is pencil (D33; PencilInput.cells): drawn in the board's graphite one
    // weight lighter, same face, size and place as ink, never a tint, italic or box. Empty on a solved
    // board and on every read-only surface, which draw every letter as ink.
    pencil: Set<Int> = emptySet(),
    // The squares whose letter is drawn in the hand it was written in (D54; hands/). Any other is printed.
    hands: Map<Int, BoardHand> = emptyMap(),
    // Pencil mode is on (D33): the current square gains a graphite underline, so the next letter's
    // style shows where the eyes already are.
    pencilUnderline: Boolean = false,
    // Someone calling the room (design/solve/FLARE.md F8): the called word washed in the newest
    // caller's colour and each caller's square solid with their initial. The viewer's own cursor
    // square keeps its look. Null when no one is calling.
    flare: BoardFlare? = null,
    // The duck (F9): the squares that stay forward while the rest of the board steps back. The
    // viewer's own word and square always stay forward. Nothing runs by default.
    duck: BoardDuck = BoardDuck(),
    // The flare's and the duck's strength this frame, read only inside the draw so their motion
    // redraws the board without recomposing it.
    flareFrame: () -> FlareFrame = { FlareFrame.REST },
    // The board making room for a clue that names another (design/solve/SALIENCE.md; rememberBoardSalience):
    // friends outside the forward squares give up half their strength and [crossReference] deepens. At
    // rest every pass draws as it always has.
    salience: BoardSalience = BoardSalience.REST,
    // An open rebus entry's square (design/solve/REBUS.md R7): it wears a ring in [ringColor], the
    // colour its lens is ringed in, so the eye ties the two. The values the room passes already show
    // the entry's letters there, in its mode.
    ringedCell: Int? = null,
    ringColor: RGBColor? = null,
    // The board's TalkBack actions beyond moving the cursor: Rebus (R27).
    accessibilityActions: List<CustomAccessibilityAction> = emptyList(),
    onCellTap: (Int) -> Unit = {},
    // A press held still on a playable square (ASKING.md A1).
    onCellHold: (Int) -> Unit = {},
    onSwipe: (SwipeIntent) -> Unit = {},
    // The live camera reported up to the room so a sibling overlay (ReactionStickerLayer) can ride the
    // same transform when zoomed or panned (iOS threads the resolved camera into its sticker layer).
    // Null while nothing has moved the board, so at rest the overlay keeps its own fit-to-width math
    // and nothing changes; a gesture or a follow glide reports the stored (already clamped) camera.
    onCamera: (GridCamera?) -> Unit = {},
    // The board is stepped back from, or on its way (around/): every square is drawn, since one off the edge of a
    // zoomed board comes into sight as it gets smaller; one person's squares can be lit, read only in the draw; and
    // the fingers are somebody else's while [yields] says so.
    whole: Boolean = false,
    light: () -> AroundLight? = { null },
    yields: () -> Boolean = { false },
    // How far it has stepped back, 0 to 1 (BoardWindow).
    away: () -> Float = { 0f },
    // The board takes the frame it is given and pans in it (SolveLayout.boardFrame), where a board by itself is as
    // wide as it may be and as high as its rows.
    fillsFrame: Boolean = false,
    // What the puzzle's maker had on its board, ready for this ground (pictures/). A square with nothing of its own on it
    // lets it through. Null is the plain grid, and so is a finished board, which has colours of its own.
    art: BoardArt? = null,
    // How far it passes the grid, which the camera may go to (BoardLimits). Known before [art] is.
    reach: BoardReach = BoardReach.NONE,
) {
    val tokens = ground.tokens
    val board = ground.board
    val measurer = rememberTextMeasurer()
    // The settled record's blurred color layer (pass 1b): one offscreen GraphicsLayer, re-recorded on
    // each draw that shows the field. RenderEffect-blurred on API 31+; below 31 it composites crisp
    // (the deliberate degrade, documented at the pass).
    val mosaicBlurLayer = rememberGraphicsLayer()
    val cols = geometry.cols
    val rows = geometry.rows
    val tint = cursorTint.toColor()
    val density = LocalDensity.current.density
    // The outlined style's rim inputs, projected once per change (BoardRimFrame; iOS GridFrame): your
    // rim color, your word, each friend's word on their wire axis. The tint style draws no rims and
    // never reads this.
    val rimFrame = remember(geometry, selection, activeWord, presence, ground, cursorTint, markStyle) {
        if (markStyle == BoardMarkStyle.TINT) {
            null
        } else {
            BoardRimFrame(
                rows = rows,
                cols = cols,
                selection = selection?.cell,
                activeWord = activeWord,
                cursorRim = ground.rim(cursorTint),
                teammateWords = TeammateWord.from(presence, geometry::wordCells, ground),
            )
        }
    }

    // The rims of what is written on a dressed board, found again only for a row whose letters change.
    val rims = remember(geometry) { LetterRims(geometry) }
    val rimmed = remember(rims, art, values, pencil, hands, ground) {
        art?.let { rims.paths(values, pencil, hands, ground, faintAlone = it.isDrawn) }.orEmpty()
    }

    // Who stands in each square with the picture their puck shows, settled before the draw so a frame only
    // paints. A picture arriving makes a new map, which draws the board once.
    val friends = rememberBoardFriends(presence, avatars)

    // A pencil letter's colour on a linked square that has come forward (SALIENCE.md Y11.4).
    val linkedPencil = remember(ground, cursorTint, markStyle) {
        SaliencePaint.linkedPencil(ground, cursorTint, markStyle).toColor()
    }

    val handInks = remember(ground, markStyle, cursorTint) { HandInks(ground, markStyle, cursorTint) }
    // Ready before a finger can move the board.
    LaunchedEffect(hands) { withContext(Dispatchers.Default) { for (hand in hands.values) hand.shape.makeMask() } }

    // The camera state: null until the user zooms, so the board draws at the fit-to-width rest exactly
    // as it did before the camera landed. A pinch or pan stores a live camera; the follow glides it.
    var camera by remember(geometry) { mutableStateOf<GridCamera?>(null) }
    // The measured viewport in px, for the follow solver (the draw and the gestures read their own
    // measured size). Zero until the first layout pass.
    var viewportPx by remember(geometry) { mutableStateOf(IntSize.Zero) }
    // True while a pinch or drag owns the camera, so the follow glide stands down and never fights the
    // fingers (iOS cancels followTask on gesture start).
    var interacting by remember(geometry) { mutableStateOf(false) }
    // The latest solving axis, read fresh inside the long-lived gesture recognizer (which is not keyed
    // on selection, so it must not close over a stale one).
    val isAcrossState = rememberUpdatedState(selection?.isAcross ?: true)
    // The latest swipe tuning, read fresh inside that same recognizer for the same reason (a Settings
    // change must reach the next swipe without re-keying the long-lived gesture loop).
    val swipeTuningState = rememberUpdatedState(swipeTuning)
    // The latest swipe and tap handlers, for the same reason: the room rebuilds them every composition
    // over the board as it stands, and a handler captured when the recognizer started would route a
    // swipe's next word against the board as it stood at the first touch.
    val onSwipeState = rememberUpdatedState(onSwipe)
    val onCellTapState = rememberUpdatedState(onCellTap)
    val onCellHoldState = rememberUpdatedState(onCellHold)
    // Set while a press that became a hold is still down: the pan and the swipe stand down for the rest
    // of it, so the lift after a hold does nothing more (ASKING.md A2).
    var holding by remember(geometry) { mutableStateOf(false) }
    val yieldsNow by rememberUpdatedState(yields)

    // The per-frame sample of the monotonic seconds clock (the flash book's and the mosaic's shared
    // origin), read inside withFrameNanos so it rides the compositor's cadence without re-rendering
    // anything but the flash rects and the mosaic bloom. Only armed while a flash is live, the mosaic
    // blooms, or the check wash runs. Under Reduce Motion the flash and the bloom are held as a single
    // step (sampled once).
    var now by remember { mutableStateOf(reactionNow()) }
    // The check-wash origin in the grid's own monotonic clock, captured when the room raises
    // `washingChecks` (U6). Null when not washing, so the marks render at full weight immediately (the
    // ordinary-pass path). Decoupling the clock this way lets the room drive the beat with a boolean.
    var checkWashStart by remember { mutableStateOf<Double?>(null) }
    LaunchedEffect(washingChecks) { checkWashStart = if (washingChecks) reactionNow() else null }
    LaunchedEffect(flashes, mosaic != null, reduceMotion, washingChecks) {
        if (flashes.isEmpty && mosaic == null && !washingChecks) return@LaunchedEffect
        now = reactionNow()
        // Reduce Motion holds the flash and the bloom as a single step (no eased motion). The check wash
        // never runs under Reduce Motion (the room passes washingChecks=false), so this early return is
        // safe for it too.
        if (reduceMotion) return@LaunchedEffect
        while (true) withFrameNanos { now = reactionNow() }
    }

    // The reach the camera is held to: the board's own, or while it goes from one to another (Plain grid, a picture that
    // did not come) both. Then the camera lands where the new limits have it.
    var heldReach by remember(geometry) { mutableStateOf(reach) }
    fun limits(width: Int, height: Int, to: BoardReach = heldReach) = BoardLimits(width / density, height / density, rows, cols, occlusion, to)
    // Where the camera glides to, or null while it stands or a finger has it.
    var glide by remember(geometry) { mutableStateOf<GridCamera?>(null) }

    // Report the live camera up to the room so a sibling overlay can ride the same transform (iOS
    // hands its resolved camera to the sticker layer). Null at rest, so the overlay keeps its own
    // fit math and nothing changes; once a gesture or follow glide stores one, the report clamps
    // against the measured viewport exactly as the draw does, so the overlay and the draw can never
    // disagree on where a cell sits. rememberUpdatedState keeps the latest callback without re-keying.
    val onCameraUpdated = rememberUpdatedState(onCamera)
    LaunchedEffect(camera, viewportPx, heldReach) {
        onCameraUpdated.value(
            if (viewportPx.width == 0 || viewportPx.height == 0) camera
            else limits(viewportPx.width, viewportPx.height).let { limits ->
                camera?.let(limits::clamped) ?: limits.opening.takeIf { heldReach != BoardReach.NONE }
            },
        )
    }

    // Camera follow (I2c): a selection jump (a typing advance across words, a clue chevron, a resync)
    // pans the minimal distance that frames the whole active WORD, keeping the cursor clear; a word
    // already framed returns null and nothing moves, so typing across it never spasms. Only real
    // jumps move anything, and never while a gesture owns the camera. Reduce Motion snaps to the
    // target; otherwise the glide is the chrome settle curve, hand-stepped once per display frame
    // (Canvas transforms cannot ride a Compose animation, iOS followCamera).
    LaunchedEffect(selection, viewportPx, geometry) {
        val sel = selection ?: return@LaunchedEffect
        if (viewportPx.width == 0 || viewportPx.height == 0 || interacting) return@LaunchedEffect
        val limits = limits(viewportPx.width, viewportPx.height)
        limits.following(limits.clamped(camera ?: limits.opening), activeWord, sel.cell, keepClear)?.let { glide = it }
    }
    LaunchedEffect(reach, viewportPx) {
        if (reach == heldReach || viewportPx.width == 0 || viewportPx.height == 0) return@LaunchedEffect
        val (now, next) = limits(viewportPx.width, viewportPx.height) to limits(viewportPx.width, viewportPx.height, to = reach)
        val target = now.landing(now.clamped(camera ?: now.opening), next)
        heldReach = heldReach.union(reach)
        glide = target
    }
    val reachNow by rememberUpdatedState(reach)
    LaunchedEffect(glide, interacting) {
        val target = glide ?: return@LaunchedEffect
        val limits = limits(viewportPx.width, viewportPx.height)
        val start = limits.clamped(camera ?: limits.opening)
        if (reduceMotion) camera = target
        val began = withFrameNanos { it }
        // A pinch or drag takes the camera mid-flight.
        while (!interacting && camera != target) {
            val fraction = chromeSettleFraction((withFrameNanos { it } - began) / 1_000_000_000.0).toFloat()
            camera = if (fraction < 1f) start.interpolated(target, fraction) else target
        }
        glide = null
        heldReach = reachNow
    }

    Canvas(
        modifier = modifier
            .then(if (fillsFrame) Modifier else Modifier.aspectRatio(cols.toFloat() / rows.toFloat()))
            .throughBoardWindow(geometry, camera = { camera }, away = away, reach = heldReach)
            // The board's one accessible element (a Canvas has no per-cell nodes; iOS labels the whole
            // grid too). It names the shape, carries the cursor cell as a live state line, and announces
            // politely as the cursor travels so TalkBack can drive the solve.
            .then(
                if (gridContentDescription == null) Modifier
                else Modifier.semantics {
                    contentDescription = gridContentDescription
                    if (activeCellDescription != null) {
                        stateDescription = activeCellDescription
                        liveRegion = LiveRegionMode.Polite
                    }
                    if (accessibilityActions.isNotEmpty()) customActions = accessibilityActions
                },
            )
            .onSizeChanged { viewportPx = it }
            // Pinch and pan, then the drag-end swipe (one recognizer, iOS's simultaneous magnify+drag).
            .pointerInput(geometry, occlusion) {
                awaitEachGesture {
                    val down = awaitFirstDown(requireUnconsumed = false)
                    // The edge-pop gutter (iOS popGutterWidth = 24): a drag that starts in the 24dp
                    // horizontal edge bands belongs to the system back gesture, so this recognizer
                    // yields it (a tap there still places the cursor: the tap recognizer is not
                    // gated). Both edges, because Android gesture navigation lives on both.
                    val popPx = POP_GUTTER_DP * density
                    if (down.position.x < popPx || down.position.x > size.width - popPx) {
                        return@awaitEachGesture
                    }
                    var maxPointers = 1
                    var cameraMoved = false
                    var yielded = false
                    var panAccumX = 0f
                    var panAccumY = 0f
                    // Lift-off velocity for the flick-assist path (SwipeClassifier.FLICK_PROJECTION_SECONDS):
                    // iOS reads predictedEndTranslation off SwiftUI's drag, Android has none, so the primary
                    // pointer's motion feeds a tracker here and the drag-end projects it into a predicted end
                    // translation. Only the swipe classification reads this; the pan/pinch camera math is
                    // untouched.
                    val velocityTracker = VelocityTracker()
                    velocityTracker.addPosition(down.uptimeMillis, down.position)
                    try {
                        while (true) {
                            val event = awaitPointerEvent()
                            val pressed = event.changes.count { it.pressed }
                            if (pressed == 0) break
                            maxPointers = maxOf(maxPointers, pressed)
                            val zoom = event.calculateZoom()
                            val pan = event.calculatePan()
                            val centroid = event.calculateCentroid()
                            panAccumX += pan.x
                            panAccumY += pan.y
                            // Track the down pointer's position so the projected velocity matches the
                            // one-finger translation the swipe reads (a swipe never fires for two).
                            event.changes.firstOrNull { it.id == down.id }?.let { change ->
                                if (change.pressed) velocityTracker.addPosition(change.uptimeMillis, change.position)
                            }
                            // A press that became a hold owns the rest of its gesture (ASKING.md A2).
                            if (yieldsNow()) yielded = true
                            if (holding || yielded) {
                                event.changes.forEach { if (it.positionChanged()) it.consume() }
                                continue
                            }
                            if (centroid != Offset.Unspecified && (zoom != 1f || pan != Offset.Zero)) {
                                // Real movement: this is a drag or pinch, not a tap, so claim the
                                // camera from any in-flight follow glide (a tap never flips this, so
                                // a jump-to-cell tap's own follow is never blocked).
                                interacting = true
                                // Solve one incremental step off the current camera through the same
                                // anchor law as iOS: the board point under the fingers' previous
                                // position (centroid - pan) lands under their live position at the new
                                // scale, so a drifting centroid pans and the zoom anchors on the
                                // fingers.
                                val limits = limits(size.width, size.height)
                                val before = camera ?: limits.opening
                                val after = if (zoom == 1f) limits.panned(before, pan.x / density, pan.y / density) else limits.pinched(
                                    before, zoom,
                                    startX = (centroid.x - pan.x) / density, startY = (centroid.y - pan.y) / density,
                                    liveX = centroid.x / density, liveY = centroid.y / density,
                                )
                                if (after != before) {
                                    camera = after
                                    cameraMoved = true
                                }
                            }
                            // Consume real movement so the tap recognizer stands down and no ancestor
                            // claims the drag; an untouched (no-movement) event stays a tap.
                            event.changes.forEach { if (it.positionChanged()) it.consume() }
                        }
                    } finally {
                        interacting = false
                    }
                    // Only a one-finger drag the camera held inert (the board fits, pan re-centered to
                    // no change) reads as a swipe; a pinch (two fingers) or a drag that panned never
                    // does, so pan and swipe cannot double-fire. Translation is measured in dp for the
                    // tuning's travel floor. The predicted end translation is the actual translation plus
                    // the lift-off velocity projected over FLICK_PROJECTION_SECONDS, so a fast short flick
                    // still turns the page (the classifier caps it at 2x the actual travel).
                    if (maxPointers < 2 && !cameraMoved && !holding && !yielded) {
                        val velocity = velocityTracker.calculateVelocity()
                        val translation = SwipeVector(panAccumX / density, panAccumY / density)
                        val predicted = SwipeClassifier.predictedEnd(
                            translation,
                            SwipeVector(velocity.x / density, velocity.y / density),
                        )
                        SwipeClassifier.classify(
                            dx = translation.dx,
                            dy = translation.dy,
                            predictedDx = predicted.dx,
                            predictedDy = predicted.dy,
                            isAcross = isAcrossState.value,
                            tuning = swipeTuningState.value,
                        )?.let { onSwipeState.value(it) }
                    }
                }
            }
            // The tap and the hold: resolve the cell through the camera's inverse transform; blocks are
            // ignored. A tap is a press and lift no other recognizer claimed (any consumed movement is a
            // pan or a swipe). A hold is a press kept within the touch slop for HOLD_MILLIS (ASKING.md A1); once it
            // fires, the rest of the gesture is its own, so the lift neither taps nor swipes.
            .pointerInput(geometry, occlusion) {
                fun standing(): GridCamera = limits(size.width, size.height).let { it.clamped(camera ?: it.opening) }
                fun cellAt(offset: Offset): Int? {
                    val cam = standing()
                    val cell = cam.cell(offset.x / density, offset.y / density, rows, cols) ?: return null
                    return cell.takeIf { it !in geometry.blocks }
                }
                awaitEachGesture {
                    val down = awaitFirstDown()
                    val slop = viewConfiguration.touchSlop
                    // True: a tap. False: a pan, a swipe, a second finger, or a cancel. Null: the hold
                    // fired while the finger stayed down.
                    val tapped: Boolean? = withTimeoutOrNull(HOLD_MILLIS) { pressOutcome(down.id, down.position, slop) }
                    when (tapped) {
                        true -> {
                            // Out where all of a picture shows, the squares may be too small to choose one.
                            val back = limits(size.width, size.height).comingIn(standing(), down.position.x / density, down.position.y / density)
                            if (back != null) glide = back else cellAt(down.position)?.let { onCellTapState.value(it) }
                        }
                        false -> Unit
                        null -> {
                            if (!limits(size.width, size.height).canPress(standing())) return@awaitEachGesture
                            val cell = cellAt(down.position) ?: return@awaitEachGesture
                            holding = true
                            try {
                                onCellHoldState.value(cell)
                                // The rest of the press is the hold's: the lift does nothing more.
                                while (true) {
                                    val event = awaitPointerEvent(PointerEventPass.Initial)
                                    event.changes.forEach { it.consume() }
                                    if (event.changes.none { it.pressed }) break
                                }
                            } finally {
                                holding = false
                            }
                        }
                    }
                }
            },
    ) {
        val vw = size.width / density
        val vh = size.height / density
        // Resolve the camera against the true measured size every frame (iOS re-clamps in body): null
        // opens at the fit-to-width rest, centered, so nothing moves until a gesture stores a camera.
        val limits = limits(size.width.toInt(), size.height.toInt())
        val cam = limits.clamped(camera ?: limits.opening)
        // px per module unit and the board origin in px: every draw position is offset + unit * s.
        val s = cam.scale * density
        val cellPx = GridModule.UNIT * s
        val offX = cam.offsetX * density
        val offY = cam.offsetY * density
        val visible = if (whole) VisibleCells(0, rows, 0, cols) else cam.visibleCells(vw, vh, rows, cols)

        // The check wash (U6): while washing, each wrong cell's coat fades and scales in on an
        // ascending-cell-order stagger from the captured start; otherwise every mark is full weight at
        // once (the ordinary-pass path). The per-cell delay is rank * min(60ms, 500ms/(n-1)) and each
        // coat animates over ~360ms, so the whole wash lands under 900ms. Sorting a handful of marks per
        // frame only during the brief wash is cheap; off the wash the map is null and the coat is 1,1.
        val washStart = checkWashStart.takeIf { washingChecks }
        val washRank: Map<Int, Int>? =
            washStart?.let { checkedWrong.sorted().withIndex().associate { (i, cell) -> cell to i } }
        val washCount = checkedWrong.size
        fun checkCoat(c: Int): Pair<Float, Float> {
            val start = washStart ?: return 1f to 1f
            val rank = washRank?.get(c) ?: 0
            val p = CheckWash.progress(rank, washCount, (now - start) * 1000.0)
            return p.toFloat() to (0.6f + 0.4f * p.toFloat())
        }

        fun onScreen(c: Int): Boolean {
            val col = c % cols
            val row = c / cols
            return row >= visible.rowStart && row < visible.rowEnd &&
                col >= visible.colStart && col < visible.colEnd
        }

        // The flare's marks and the duck this frame (FLARE.md F8, F9). At rest both are zero and every
        // pass below draws exactly as it always has.
        val frame = flareFrame()
        val flareOpacity = if (flare == null) 0f else frame.opacity
        val duckDepth = frame.depth
        val viewerSquare = selection?.cell
        // Whether a square steps back: the duck runs and it is neither a requested square nor the
        // viewer's own word or square. Its treatments keep [treatment] of their strength.
        fun ducked(c: Int): Boolean = duckDepth > 0f && !duck.isForward(c, activeWord, viewerSquare)
        val duckedTreatment = BoardDuck.treatment(duckDepth)
        val duckedPaper = FlarePaint.duckedSquare(ground, duckDepth).toColor()
        // The called squares this frame: a caller's square on the viewer's own square keeps the
        // viewer's look (F8).
        fun calledSquare(c: Int): FlareSquare? =
            if (flareOpacity <= 0f || c == viewerSquare) null else flare?.squares?.get(c)
        fun washed(c: Int): Boolean = flareOpacity > 0f && flare != null && c in flare.word && c != viewerSquare
        // The board making room (SALIENCE.md): how far back it is, and a layer's strength on a square.
        // Where a call's duck is down too, the deeper of the two wins (Y17).
        val forward = salience.forward
        val salienceLevel = salience.level
        fun strength(layer: BoardLayer, c: Int): Float {
            val underDuck = if (ducked(c)) duckedTreatment else 1f
            return if (forward == null) underDuck else minOf(underDuck, forward.strength(layer, c, salienceLevel))
        }
        val linkedAlpha = SaliencePaint.linkedAlpha(markStyle, salienceLevel)

        val lighting = light()
        val others = lighting?.others ?: 1f

        // Pass 0: what the maker had on the board, over the bare squares and the black ones.
        fun isBare(c: Int): Boolean =
            c != viewerSquare && c !in checkedWrong && c !in crossReference && c !in activeWord && !presence.containsKey(c)
        val toModules: NativeCanvas.() -> Unit = {
            translate(offX, offY)
            scale(s, s)
        }
        if (art != null) paint(BoardLayer.PICTURE) {
            // A number stands as it does in pass 4.
            val foot = measurer.measure("1", TextStyle(fontSize = (GridModule.NUMBER_FONT_SIZE * s).toSp())).firstBaseline + 1f
            drawContext.canvas.nativeCanvas.saved {
                toModules()
                art.lay(this, s, limits.pastSeen(cam), drawnIn = away())
                art.rim(this, ground, rimmed.subList(visible.rowStart, visible.rowEnd), solid = others, numberFoot = foot / s)
            }
        }

        // Pass 1: cell backgrounds by the §10 precedence, over the visible window only (a zoomed 25x25
        // costs what is on screen, not 625 cells). Blocks paint recessed; playable cells paint paper,
        // then a coat of the selection color (current, then active word) or a faint teammate coat, at
        // the mark style's alphas. Under the outlined style a friend's square keeps its paper: their
        // ring marks it (the rims pass). A ducked square sinks toward the blocks and its coat keeps a
        // trace (F9); the flare's wash takes over a square's coat as it arrives, and a called square
        // goes solid in its caller's colour (F8).
        for (row in visible.rowStart until visible.rowEnd) {
            for (col in visible.colStart until visible.colEnd) {
                val c = row * cols + col
                val origin = Offset(offX + col * cellPx, offY + row * cellPx)
                val cellSize = Size(cellPx, cellPx)
                if (c in geometry.blocks) {
                    if (art == null) paint(BoardLayer.BLACK_SQUARE) { drawRect(board.block.toColor(), origin, cellSize) }
                    continue
                }
                val isDucked = ducked(c)
                val inWash = washed(c)
                // So thin a coat as a call's is read over paper, never over a picture.
                val paperAlpha = if (art == null || !isBare(c)) 1f else if (inWash) flareOpacity else 0f
                if (paperAlpha > 0f) paint(BoardLayer.PLAIN_SQUARE) {
                    drawRect(if (isDucked) duckedPaper else board.cell.toColor(), origin, cellSize, alpha = paperAlpha)
                }
                val underWash = if (inWash) 1f - flareOpacity else 1f
                val coat = (if (isDucked) duckedTreatment else 1f) * underWash
                when {
                    c == selection?.cell -> paint(BoardLayer.OWN_SQUARE) {
                        drawRect(tint.copy(alpha = markStyle.cursorAlpha), origin, cellSize)
                    }
                    // The room check coat (PROTOCOL.md §10, D27): a flat opaque token fill replacing the
                    // paper outright, above the cross-reference wash and below the current-cell fill,
                    // identical for every member (CellFill.CHECK). The caller already suppressed any
                    // cell under a pending overlay.
                    c in checkedWrong -> {
                        // The room check coat, washed in on the reveal (U6) or full at once otherwise.
                        val (washAlpha, coatScale) = checkCoat(c)
                        val coatAlpha = washAlpha * coat
                        if (coatAlpha > 0f) {
                            if (coatScale >= 0.999f) {
                                paint(BoardLayer.WRONG_MARK) { drawRect(board.check.toColor().copy(alpha = coatAlpha), origin, cellSize) }
                            } else {
                                val inset = (1f - coatScale) * cellPx / 2f
                                paint(BoardLayer.CHECK_REVEAL) {
                                    drawRect(
                                        board.check.toColor().copy(alpha = coatAlpha),
                                        Offset(origin.x + inset, origin.y + inset),
                                        Size(cellPx * coatScale, cellPx * coatScale),
                                    )
                                }
                            }
                        }
                    }
                    c in crossReference -> paint(BoardLayer.LINKED) {
                        drawRect(tint.copy(alpha = linkedAlpha * coat), origin, cellSize)
                    }
                    c in activeWord -> paint(BoardLayer.OWN_WORD) {
                        drawRect(tint.copy(alpha = markStyle.wordAlpha * coat), origin, cellSize)
                    }
                    presence.containsKey(c) -> if (markStyle.teammateAlpha > 0f) paint(BoardLayer.FRIEND_COAT) {
                        val alpha = markStyle.teammateAlpha * strength(BoardLayer.FRIEND_COAT, c) * underWash
                        drawRect(presence.getValue(c).first().color.toColor().copy(alpha = alpha), origin, cellSize)
                    }
                }
                if (inWash) paint(BoardLayer.CALLED_WORD) {
                    drawRect(flare!!.wash.toColor().copy(alpha = FlarePaint.WASH_ALPHA * flareOpacity), origin, cellSize)
                }
                calledSquare(c)?.let {
                    paint(BoardLayer.CALLED_SQUARE) { drawRect(it.solid.fill.toColor().copy(alpha = flareOpacity), origin, cellSize) }
                }
            }
        }

        // One person's squares, while their place round the board is pressed.
        val lit = lighting?.lit
        val litCoat = lighting?.coat?.toFloat() ?: 0f
        if (lit != null && litCoat > 0f) {
            for (c in lit.cells) {
                if (c in geometry.blocks || !onScreen(c)) continue
                paint(BoardLayer.OWNER_COLOUR) {
                    drawRect(lit.fill.toColor(), Offset(offX + (c % cols) * cellPx, offY + (c / cols) * cellPx), Size(cellPx, cellPx), alpha = litCoat)
                }
            }
        }

        // Pass 1b: the settled record's blurred color field (the wash-blur ratification, 2026-07-17).
        // The owner tints render at FULL saturation into an offscreen layer, gaussian-blurred at
        // BLUR_RADIUS_CELL_FRACTION of the cell module, and composite over the ground at
        // SETTLED_WASH_ALPHA, UNDER the grid rule, the clue numbers, and the ink glyphs (passes 2-5):
        // the record reads as color flowing behind the crisp board. Frame-edge cells overscan outward
        // (>= 1.5 radii) and the layer clips back to the board bounds, so the field stays saturated at
        // the frame. Blocks re-stamp crisp above the field, so it flows behind the block grid, never
        // over it. It fades in on the settle's melt (MosaicEnvelope.settledWashIntensity) and stands.
        val blurField = mosaic?.let { MosaicEnvelope.settledWashIntensity(now - it.startedAt, reduceMotion) } ?: 0.0
        if (mosaic != null && blurField > 0.0) {
            val radiusPx = GridMosaic.BLUR_RADIUS_CELL_FRACTION * cellPx
            val overscanPx = GridMosaic.BLUR_OVERSCAN_RADII * radiusPx
            // The layer spans the viewport plus one overscan margin per side, its coordinates the
            // canvas's shifted by +overscan, so an edge cell's outward extension survives the record
            // (a layer clips to its own bounds) and the blur never samples a hard cut at the frame.
            val viewW = size.width
            val viewH = size.height
            val layerW = (viewW + 2f * overscanPx).toInt() + 1
            val layerH = (viewH + 2f * overscanPx).toInt() + 1
            mosaicBlurLayer.record(
                density = this,
                layoutDirection = layoutDirection,
                size = IntSize(layerW, layerH),
            ) {
                for ((c, color) in mosaic.colors) {
                    if (c in geometry.blocks) continue
                    val col = c % cols
                    val row = c / cols
                    var x0 = offX + col * cellPx
                    var y0 = offY + row * cellPx
                    var x1 = x0 + cellPx
                    var y1 = y0 + cellPx
                    val over = GridMosaic.blurOverscan(c, rows, cols)
                    if (over.left) x0 -= overscanPx
                    if (over.top) y0 -= overscanPx
                    if (over.right) x1 += overscanPx
                    if (over.bottom) y1 += overscanPx
                    // Cull to the layer: a rect wholly outside cannot influence the visible field
                    // (anything within one overscan of the viewport still records, feeding the blur).
                    val lx0 = x0 + overscanPx
                    val ly0 = y0 + overscanPx
                    if (lx0 > layerW || ly0 > layerH || lx0 + (x1 - x0) < 0f || ly0 + (y1 - y0) < 0f) continue
                    paint(BoardLayer.OWNER_COLOUR) { drawRect(color.toColor(), Offset(lx0, ly0), Size(x1 - x0, y1 - y0)) }
                }
            }
            if (Build.VERSION.SDK_INT >= 31) {
                // API 31+: the real gaussian field, hardware-composited.
                mosaicBlurLayer.renderEffect = BlurEffect(radiusPx, radiusPx)
            } else {
                // API 29-30 (minSdk 29): RenderEffect blur does not exist, and Compose's own
                // Modifier.blur is a silent no-op there, which degrades to exactly this branch: the
                // settled record renders as CRISP per-cell tints at the settled weight
                // (full-saturation rects composited at SETTLED_WASH_ALPHA). Deliberately no software
                // blur; the crisp record at 0.5 is the ratified fallback.
                mosaicBlurLayer.renderEffect = null
            }
            mosaicBlurLayer.alpha = GridMosaic.SETTLED_WASH_ALPHA * blurField.toFloat()
            // Clip to the board bounds: the overscan feeds the blur, never the paint.
            clipRect(offX, offY, offX + cols * cellPx, offY + rows * cellPx) {
                translate(-overscanPx, -overscanPx) {
                    paint(BoardLayer.OWNER_COLOUR) { drawLayer(mosaicBlurLayer) }
                }
            }
            // Blocks re-stamp crisp above the field: color flows BEHIND the block grid.
            for (c in geometry.blocks) {
                if (!onScreen(c)) continue
                paint(BoardLayer.BLACK_SQUARE) {
                    drawRect(
                        board.block.toColor(),
                        Offset(offX + (c % cols) * cellPx, offY + (c / cols) * cellPx),
                        Size(cellPx, cellPx),
                    )
                }
            }
        }

        // Pass 2: the grid rule. Interior hairlines plus the closing outer frame (§10 / GridModule),
        // drawn across the whole board through the transform (a few dozen lines, clipped to the view).
        val hairline = maxOf(GridModule.HAIRLINE * s, 1f)
        val lineColor = board.gridLine.toColor()
        if (art != null) paint(BoardLayer.LINES) {
            drawContext.canvas.nativeCanvas.saved {
                toModules()
                art.rule(this, ground, width = hairline / s)
            }
        } else paint(BoardLayer.LINES) {
            for (i in 0..cols) drawLine(lineColor, Offset(offX + i * cellPx, offY), Offset(offX + i * cellPx, offY + rows * cellPx), hairline)
            for (j in 0..rows) drawLine(lineColor, Offset(offX, offY + j * cellPx), Offset(offX + cols * cellPx, offY + j * cellPx), hairline)
        }
        paint(BoardLayer.FRAME) {
            drawRect(lineColor, Offset(offX, offY), Size(cols * cellPx, rows * cellPx), style = Stroke(GridModule.FRAME_STROKE * s))
        }

        // Pass 2b: the mark style's rims (outlined only; BoardMarkStyle.rims decides, this only paints),
        // over the lattice they replace and under every glyph and puck. Each rect lands inside its run
        // and inside the closing frame (GridOutline); widths hold in dp across zoom (cam.scale is dp per
        // module unit).
        rimFrame?.let { rf ->
            for (rim in markStyle.rims(rf, cam.scale)) {
                // Under a call's duck a rim steps back with the square at its centre (F9); for a linked
                // clue a friend's word hairline does unless every square under it is forward, and no other
                // rim does (SALIENCE.md Y1, Y6). The deeper wins.
                val rimCol = ((rim.rect.left + rim.rect.right) / 2f / GridModule.UNIT).toInt().coerceIn(0, cols - 1)
                val rimRow = ((rim.rect.top + rim.rect.bottom) / 2f / GridModule.UNIT).toInt().coerceIn(0, rows - 1)
                val rimAlpha = minOf(
                    if (ducked(rimRow * cols + rimCol)) duckedTreatment else 1f,
                    forward?.strength(rim.layer, rim.cells, salienceLevel) ?: 1f,
                )
                paint(rim.layer) {
                    drawRect(
                        rim.color.toColor().copy(alpha = rimAlpha),
                        Offset(offX + rim.rect.left * s, offY + rim.rect.top * s),
                        Size((rim.rect.right - rim.rect.left) * s, (rim.rect.bottom - rim.rect.top) * s),
                        style = Stroke(rim.width * s),
                    )
                }
            }
        }

        // Pass 2c: an open rebus entry's square wears a ring in its lens's colour (R7), 2 dp at any zoom,
        // inside the square so its neighbours keep their edges.
        if (ringedCell != null && ringColor != null && ringedCell !in geometry.blocks && onScreen(ringedCell)) {
            val stroke = 2f * density
            val inset = stroke / 2f + hairline / 2f
            paint(BoardLayer.REBUS_RING) {
                drawRoundRect(
                    ringColor.toColor(),
                    topLeft = Offset(offX + (ringedCell % cols) * cellPx + inset, offY + (ringedCell / cols) * cellPx + inset),
                    size = Size(cellPx - 2 * inset, cellPx - 2 * inset),
                    cornerRadius = CornerRadius(1.5f * density),
                    style = Stroke(stroke),
                )
            }
        }

        // Pass 3: circles (inset rings) and shaded circles (a soft ink wash).
        for (c in geometry.shadedCircles) {
            if (c in geometry.blocks || !onScreen(c)) continue
            paint(BoardLayer.SHADING) {
                drawCircle(tokens.ink.toColor().copy(alpha = GridModule.SHADE_ALPHA), GridModule.CIRCLE_RADIUS * s, cellCenter(c, cols, cellPx, offX, offY))
            }
        }
        for (c in geometry.circles) {
            if (c in geometry.blocks || !onScreen(c)) continue
            paint(BoardLayer.CIRCLE) {
                drawCircle(board.number.toColor(), GridModule.CIRCLE_RADIUS * s, cellCenter(c, cols, cellPx, offX, offY), style = Stroke(maxOf(GridModule.CIRCLE_STROKE * s, 1f)))
            }
        }

        // Pass 4: clue numbers, top-left (+2,+10).
        for ((c, number) in geometry.numbers) {
            if (c in geometry.blocks || !onScreen(c)) continue
            val x = offX + (c % cols) * cellPx
            val y = offY + (c / cols) * cellPx
            // On a called square the number takes the square's mark, so it reads on the solid (F8).
            val numberColor = calledSquare(c)?.let { lerp(board.number.toColor(), it.solid.mark.toColor(), flareOpacity) }
                ?: board.number.toColor()
            val layout = measurer.measure(
                number.toString(),
                TextStyle(color = numberColor, fontSize = (GridModule.NUMBER_FONT_SIZE * s).toSp()),
            )
            paint(BoardLayer.NUMBER) { drawText(layout, topLeft = Offset(x + GridModule.NUMBER_LEADING * s, y + 1f)) }
        }

        // Pass 4b: pencil mode's underline on the current square (D33), graphite, under the glyph.
        val underlined = selection?.cell
        if (pencilUnderline && underlined != null && underlined !in geometry.blocks && onScreen(underlined)) {
            val x = offX + (underlined % cols) * cellPx
            val y = offY + (underlined / cols) * cellPx
            val thickness = PencilMark.UNDERLINE_THICKNESS * s
            paint(BoardLayer.PENCIL_UNDERLINE) {
                drawRoundRect(
                    ground.graphite.toColor(),
                    topLeft = Offset(x + PencilMark.UNDERLINE_INSET * s, y + PencilMark.UNDERLINE_TOP * s),
                    size = Size((GridModule.UNIT - 2 * PencilMark.UNDERLINE_INSET) * s, thickness),
                    cornerRadius = CornerRadius(thickness / 2f, thickness / 2f),
                )
            }
        }

        // Pass 5: entry glyphs on the type ladder (RebusFace, R20 to R22), weight per ground. Ink by
        // default; a pencil letter is graphite one weight lighter (D33), nothing else changes. A rebus
        // narrows toward the square's start where a friend's puck stands (R22).
        val glyphWeight = FontWeight(ground.glyphWeight)
        val pencilWeight = FontWeight(ground.pencilGlyphWeight)
        val inkColor = tokens.ink.toColor()
        val graphiteColor = ground.graphite.toColor()
        // On a linked square whose ground has deepened, pencil deepens with it so it keeps 4.5:1
        // (SALIENCE.md Y11.4). A square that paints another ground keeps its graphite.
        val linkedPencilColor = lerp(graphiteColor, linkedPencil, salienceLevel)
        // A letter gives way to the picture beside it, and comes back to the middle as a call takes the
        // square and puts the picture away (F8).
        fun besidePicture(c: Int): Float =
            if (friends[c]?.picture == null) 0f
            else GridModule.GLYPH_PICTURE_SHIFT * (if (calledSquare(c) != null) 1f - flareOpacity else 1f)
        fun comesForward(c: Int): Boolean =
            forward != null && c in crossReference && c != viewerSquare && c !in checkedWrong
        // A friend's hand is in their colour (D54), as deep as the square under it asks.
        fun handColor(c: Int, color: RGBColor): Color {
            val fill = CellFill.resolve(
                isBlock = false, isCurrent = c == viewerSquare, isChecked = c in checkedWrong,
                isCrossReferenced = c in crossReference, inActiveWord = c in activeWord, hasTeammate = c in presence,
            )
            val square = handInks.paper(fill, friend = presence[c]?.first()?.color, linked = linkedAlpha)
            val paper = if (washed(c)) square.mixed(flare!!.wash, (FlarePaint.WASH_ALPHA * flareOpacity).toDouble()) else square
            return handInks.on(paper, color).toColor()
        }
        for ((c, value) in values) {
            if (c in geometry.blocks || value.isEmpty() || !onScreen(c)) continue
            val isPencil = c in pencil
            val hand = hands[c]
            // On a called square the letter takes the square's mark (F8), which clears 4.5:1 on it.
            val plain = when {
                isPencil -> if (comesForward(c)) linkedPencilColor else graphiteColor
                else -> hand?.color?.let { handColor(c, it) } ?: inkColor
            }
            val inked = calledSquare(c)?.let { lerp(plain, it.solid.mark.toColor(), flareOpacity) } ?: plain
            // A letter of the lit person's takes the ink that reads on their colour, and every other steps back.
            val glyphColor = if (lit != null && c in lit.cells) lerp(inked, lit.ink.toColor(), litCoat) else inked.copy(alpha = inked.alpha * others)
            val left = offX + (c % cols) * cellPx
            val top = offY + (c / cols) * cellPx
            paint(if (isPencil) BoardLayer.PENCIL_LETTER else BoardLayer.LETTER) {
                if (hand != null) drawHand(hand, left, top, cellPx, glyphColor, isMoving = interacting || glide != null || whole)
                else drawSquareValue(
                    value,
                    left = left,
                    top = top,
                    unit = s,
                    narrow = presence.containsKey(c),
                    singleShift = besidePicture(c),
                    measure = squareValueMeasure(measurer, glyphColor, if (isPencil) pencilWeight else glyphWeight),
                )
            }
        }

        // Pass 5b: each caller's initial on their square (F8), as their puck shows it: centred and large
        // on an empty square, small at the puck's place beside a letter.
        flare?.squares?.forEach { (c, square) ->
            if (calledSquare(c) == null || c in geometry.blocks || !onScreen(c) || square.initial.isEmpty()) return@forEach
            val origin = Offset(offX + (c % cols) * cellPx, offY + (c / cols) * cellPx)
            val markColor = square.solid.mark.toColor().copy(alpha = flareOpacity)
            if (values[c].isNullOrEmpty()) {
                val layout = measurer.measure(
                    square.initial,
                    TextStyle(color = markColor, fontSize = (GridModule.GLYPH_FONT_SIZE * 0.78f * s).toSp(), fontWeight = FontWeight.Bold),
                )
                val center = cellCenter(c, cols, cellPx, offX, offY)
                paint(BoardLayer.CALLED_SQUARE) {
                    drawText(layout, topLeft = Offset(center.x - layout.size.width / 2f, center.y - layout.size.height / 2f))
                }
            } else {
                val center = Offset(origin.x + GridModule.AVATAR_CENTER_X * s, origin.y + GridModule.AVATAR_CENTER_Y * s)
                val layout = measurer.measure(
                    square.initial,
                    TextStyle(color = markColor, fontSize = (GridModule.AVATAR_INITIAL_FONT_SIZE * 1.15f * s).toSp(), fontWeight = FontWeight.Bold),
                )
                paint(BoardLayer.CALLED_SQUARE) {
                    drawText(layout, topLeft = Offset(center.x - layout.size.width / 2f, center.y - layout.size.height / 2f))
                }
            }
        }

        // Pass 6: teammate presence, the bottom-right stack (Wave 2.1d). A ducked square's marks step
        // back with it (F9), and any outside the forward squares do for a linked clue (SALIENCE.md Y6);
        // a called square says who is there by itself, so no puck rides it (F8).
        for ((c, here) in friends) {
            if (c in geometry.blocks || !onScreen(c)) continue
            val marks = here.marks
            val theirs = if (marks.any { it.userId == lit?.userId }) 1f else others
            val underCall = (if (calledSquare(c) != null) 1f - flareOpacity else 1f) * theirs
            if (underCall <= 0f) continue
            val origin = Offset(offX + (c % cols) * cellPx, offY + (c / cols) * cellPx)
            if (marks.size == 1) {
                val mark = marks.first()
                paint(BoardLayer.FRIEND_ARROW) {
                    drawDirectionArrow(origin, s, mark, strength(BoardLayer.FRIEND_ARROW, c) * underCall)
                }
                if (here.picture != null) {
                    paint(BoardLayer.FRIEND_PUCK) {
                        drawPictureGround(origin, s, mark.color.toColor(), strength(BoardLayer.FRIEND_PUCK, c) * underCall)
                    }
                    paint(BoardLayer.FRIEND_PHOTO) {
                        drawPicture(origin, s, here.picture, strength(BoardLayer.FRIEND_PHOTO, c) * underCall)
                    }
                } else paint(BoardLayer.FRIEND_PUCK) {
                    drawPuck(origin, s, mark.color.toColor(), ground.initialInk(mark.color).toColor(), mark.initial, measurer, strength(BoardLayer.FRIEND_PUCK, c) * underCall)
                }
            } else {
                paint(BoardLayer.FRIEND_COUNT) {
                    drawCountBadge(origin, s, marks.first().color.toColor(), ground.initialInk(marks.first().color).toColor(), marks.size, measurer, strength(BoardLayer.FRIEND_COUNT, c) * underCall)
                }
            }
        }

        // Pass 6b: the CRISP mosaic layer (apps/ios/DESIGN.md §8), painted OVER the ink pass and under
        // the flashes exactly as iOS orders it (drawMosaic before drawFlashes): the crisp field and the glyph tint ride `intensity` on one clock (WASH_ALPHA field under
        // tinted glyphs), and at the settle both let go together while the blurred field (pass 1b)
        // breathes in, the melt: the settled record is the BLUR, not a standing crisp wash. A cell
        // without a mosaic color (empty, or cleared) never tints. Under Reduce Motion the bloom is a
        // held step.
        if (mosaic != null) {
            val glyph = MosaicEnvelope.intensity(now - mosaic.startedAt, reduceMotion)
            val glyphWeightMosaic = FontWeight(ground.glyphWeight)
            for ((c, color) in mosaic.colors) {
                if (c in geometry.blocks || !onScreen(c)) continue
                val origin = Offset(offX + (c % cols) * cellPx, offY + (c / cols) * cellPx)
                val tinted = color.toColor()
                // The bloom's crisp field, one clock with the glyph (the melt's letting-go side).
                val alpha = GridMosaic.WASH_ALPHA * glyph.toFloat()
                if (alpha > 0f) paint(BoardLayer.OWNER_COLOUR) { drawRect(tinted.copy(alpha = alpha), origin, Size(cellPx, cellPx)) }
                if (glyph <= 0.0) continue
                val value = values[c]
                if (value.isNullOrEmpty()) continue
                val hand = hands[c]
                paint(BoardLayer.OWNER_COLOUR) {
                    if (hand != null) drawHand(hand, origin.x, origin.y, cellPx, tinted, alpha = glyph.toFloat())
                    else drawSquareValue(
                        value,
                        left = origin.x,
                        top = origin.y,
                        unit = s,
                        narrow = presence.containsKey(c),
                        singleShift = besidePicture(c),
                        measure = squareValueMeasure(measurer, tinted.copy(alpha = glyph.toFloat()), glyphWeightMosaic),
                    )
                }
            }
        }

        // Pass 7: conflict flashes paint above everything (PROTOCOL.md §8, D02): the writer's color
        // over the cell at the envelope's opacity, decaying to leave the new letter. `now` recomposes
        // this pass each frame while a flash is live; a swept cell drops out on the next book change.
        for ((c, flash) in flashes.flashes) {
            if (c in geometry.blocks || !onScreen(c)) continue
            val opacity = flashes.opacity(c, now, reduceMotion) ?: continue
            val origin = Offset(offX + (c % cols) * cellPx, offY + (c / cols) * cellPx)
            paint(BoardLayer.CONFLICT_FLASH) { drawRect(flash.color.toColor().copy(alpha = opacity.toFloat()), origin, Size(cellPx, cellPx)) }
        }
    }
}

/** Names the layer a mark belongs to (BoardLayer; SALIENCE.md Y1). Every paint call of the board sits in
 *  one, and BoardLayerTests fails on any that does not. */
@Suppress("UNUSED_PARAMETER")
private inline fun paint(layer: BoardLayer, draw: () -> Unit) = draw()

/** The leading/trailing strip width the camera drag never claims, so the system's back gesture can
 *  (the edge-pop gutter; iOS popGutterWidth). Sized to the system's own edge-gesture band. */
private const val POP_GUTTER_DP: Float = 24f

/** The follow glide's step function: the chrome spring's own critically damped curve
 *  x(t) = 1 - e^(-wt)(1 + wt), w = 2pi/response, reporting 1 once within a thousandth so the walk
 *  terminates (twin of iOS ChromeSettleCurve, off Motion.Springs.chromeResponse). */
private fun chromeSettleFraction(elapsedSeconds: Double): Double {
    if (elapsedSeconds <= 0.0) return 0.0
    val response = Motion.Springs.chromeResponseMs / 1000.0
    val t = 2.0 * Math.PI / response * elapsedSeconds
    val fraction = 1.0 - exp(-t) * (1.0 + t)
    return if (fraction >= 0.999) 1.0 else fraction
}

private fun cellCenter(cell: Int, cols: Int, cellPx: Float, offX: Float, offY: Float): Offset =
    Offset(offX + (cell % cols) * cellPx + cellPx / 2f, offY + (cell / cols) * cellPx + cellPx / 2f)

/** How long a press must stay still on a square to open the menu of its clue (ASKING.md A1). */
internal const val HOLD_MILLIS: Long = 450L

/**
 * One press until it ends or the hold's timeout cancels it: true for a tap (a lift no other recognizer
 * claimed), false for a pan, a swipe, a second finger or a finger past the slop. The pan recognizer
 * sits outside this one and consumes any movement it claims, so each event is read again at the Final
 * pass, after it ran (as detectTapGestures does).
 */
private suspend fun androidx.compose.ui.input.pointer.AwaitPointerEventScope.pressOutcome(
    id: androidx.compose.ui.input.pointer.PointerId,
    start: Offset,
    slop: Float,
): Boolean {
    var claimed = false
    while (true) {
        val event = awaitPointerEvent()
        if (event.changes.count { it.pressed } > 1) return false
        val change = event.changes.firstOrNull { it.id == id } ?: return false
        if ((change.position - start).getDistance() > slop) return false
        if (!change.pressed) return !claimed && !change.isConsumed
        val after = awaitPointerEvent(PointerEventPass.Final)
        if (after.changes.any { it.isConsumed }) claimed = true
    }
}

/** The direction arrow, top-right of the module (a small triangle pointing along the cursor axis). */
private fun DrawScope.drawDirectionArrow(cellOrigin: Offset, unitScale: Float, mark: PresenceMark, alpha: Float = 1f) {
    val ox = cellOrigin.x + GridModule.ARROW_ORIGIN_X * unitScale
    val oy = cellOrigin.y + GridModule.ARROW_ORIGIN_Y * unitScale
    val sz = GridModule.ARROW_SIZE * unitScale
    val path = Path().apply {
        if (mark.isAcross) {
            moveTo(ox, oy)
            lineTo(ox + sz, oy + sz / 2f)
            lineTo(ox, oy + sz)
        } else {
            moveTo(ox, oy)
            lineTo(ox + sz / 2f, oy + sz)
            lineTo(ox + sz, oy)
        }
        close()
    }
    drawPath(path, mark.color.toColor().copy(alpha = alpha))
}

/** The avatar puck, bottom-right: a filled disc in the writer's color with the initial in it. The
 *  initial's ink is the ground's for that colour ([GridGround.initialInk]). */
private fun DrawScope.drawPuck(cellOrigin: Offset, unitScale: Float, color: Color, ink: Color, initial: String, measurer: TextMeasurer, alpha: Float = 1f) {
    val center = Offset(cellOrigin.x + GridModule.AVATAR_CENTER_X * unitScale, cellOrigin.y + GridModule.AVATAR_CENTER_Y * unitScale)
    drawCircle(color.copy(alpha = alpha), GridModule.AVATAR_RADIUS * unitScale, center)
    if (initial.isEmpty()) return
    val layout = measurer.measure(initial, TextStyle(color = ink.copy(alpha = alpha), fontSize = (GridModule.AVATAR_INITIAL_FONT_SIZE * unitScale).toSp(), fontWeight = FontWeight.SemiBold))
    drawText(layout, topLeft = Offset(center.x - layout.size.width / 2f, center.y - layout.size.height / 2f))
}

/** Under a picture: a disc of the person's colour in the badge's circle, whose edge is the picture's rim. */
private fun DrawScope.drawPictureGround(cellOrigin: Offset, unitScale: Float, color: Color, alpha: Float) {
    val center = Offset(cellOrigin.x + GridModule.BADGE_CENTER_X * unitScale, cellOrigin.y + GridModule.BADGE_CENTER_Y * unitScale)
    drawCircle(color, GridModule.PICTURE_RADIUS * unitScale, center, alpha = alpha)
}

/** The picture itself, round and filling the rim. The circle is drawn in the picture's own pixels and scaled
 *  to the square, so the brushes made when it arrived serve every place and zoom. */
private fun DrawScope.drawPicture(cellOrigin: Offset, unitScale: Float, picture: PuckPicture, alpha: Float) {
    val diameter = 2f * (GridModule.PICTURE_RADIUS - GridModule.PICTURE_RIM) * unitScale
    val copy = picture.covering(diameter)
    val scale = diameter / copy.side
    val radius = copy.side / 2f
    withTransform({
        translate(cellOrigin.x + GridModule.BADGE_CENTER_X * unitScale, cellOrigin.y + GridModule.BADGE_CENTER_Y * unitScale)
        scale(scale, scale, Offset.Zero)
        translate(-radius, -radius)
    }) {
        drawCircle(copy.brush, radius, Offset(radius, radius), alpha = alpha)
    }
}

/** The count badge, bottom-right: several teammates in one cell collapse here, never the top-right
 *  slot that collides with the clue number. */
private fun DrawScope.drawCountBadge(cellOrigin: Offset, unitScale: Float, color: Color, ink: Color, count: Int, measurer: TextMeasurer, alpha: Float = 1f) {
    val center = Offset(cellOrigin.x + GridModule.BADGE_CENTER_X * unitScale, cellOrigin.y + GridModule.BADGE_CENTER_Y * unitScale)
    drawCircle(color.copy(alpha = alpha), GridModule.BADGE_RADIUS * unitScale, center)
    val layout = measurer.measure(count.toString(), TextStyle(color = ink.copy(alpha = alpha), fontSize = (GridModule.BADGE_COUNT_FONT_SIZE * unitScale).toSp(), fontWeight = FontWeight.SemiBold))
    drawText(layout, topLeft = Offset(center.x - layout.size.width / 2f, center.y - layout.size.height / 2f))
}

/** Pencil mode's underline on the current square (D33), in module units: a graphite rule under the
 *  glyph, inset from the square's sides and clear of the teammate puck's center line. */
internal object PencilMark {
    const val UNDERLINE_INSET: Float = 10f
    const val UNDERLINE_TOP: Float = 30.5f
    const val UNDERLINE_THICKNESS: Float = 1.6f
}
