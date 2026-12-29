// The finished page under a finger (design/post-game/ENDGAME-SURFACE.md section 2.4). The log and what follows it
// are one page and one scroll: Compose's own scrollable moves it, so the drag, the platform's fling, the catch and
// the stretch past an end feel as they do in every list on the phone. This holds how far down the page is, as a
// place on the log and, past the log's last row, how far the page is drawn up.
//
// A page let go in the log comes to rest on a row: the fling keeps its own speed until it is near, and a spring
// takes that speed onto the row, as a snapping list does. After the last row it rests anywhere. What moves the
// page without a finger (the finish arriving, a press that opens a line) goes through the same scroll, so a finger
// takes it over where it is.

package crossy.ui

import androidx.compose.animation.core.DecayAnimationSpec
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animate
import androidx.compose.animation.core.spring
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.MutatePriority
import androidx.compose.foundation.gestures.FlingBehavior
import androidx.compose.foundation.gestures.ScrollScope
import androidx.compose.foundation.gestures.ScrollableState
import androidx.compose.foundation.gestures.snapping.SnapLayoutInfoProvider
import androidx.compose.foundation.gestures.snapping.snapFlingBehavior
import androidx.compose.foundation.relocation.BringIntoViewRequester
import androidx.compose.foundation.relocation.bringIntoViewRequester
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.layout.LayoutCoordinates
import androidx.compose.ui.layout.onPlaced
import kotlin.math.abs
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.launch

/** Whatever scrolls the rows after the last one: the play's page, or the list. */
internal abstract class TailHost {
    private val edges = HashMap<Any, TailEdges>()
    private val requesters = HashMap<Any, BringIntoViewRequester>()

    /** What a finger pressed, while it opens. */
    protected var held: Any? = null

    /** The rows after the last one, as laid out. */
    var within: LayoutCoordinates? = null

    fun requester(key: Any): BringIntoViewRequester = requesters.getOrPut(key) { BringIntoViewRequester() }

    /** A press is about to open or close something: [key] keeps its place under the finger. */
    fun hold(key: Any) {
        held = key
    }

    fun placed(key: Any, at: LayoutCoordinates) {
        val from = within?.takeIf { it.isAttached } ?: return
        val head = from.localPositionOf(at, androidx.compose.ui.geometry.Offset.Zero).y
        val now = TailEdges(head, head + at.size.height)
        val was = edges.put(key, now)
        if (key == held && was != null && was != now) moved(was, now)
    }

    protected abstract fun moved(was: TailEdges, now: TailEdges)

    /** What was pressed has opened: whatever of it is still out of sight comes up. */
    suspend fun bring(air: Float) {
        val key = held ?: return
        val size = edges[key] ?: return
        requester(key).bringIntoView(Rect(0f, 0f, 1f, size.foot - size.head + air))
        held = null
    }
}

/** Something after the last row that a press opens, under its [key]. */
internal fun Modifier.tailPlace(host: TailHost?, key: Any): Modifier =
    if (host == null) this else bringIntoViewRequester(host.requester(key)).onPlaced { host.placed(key, it) }

@Stable
internal class EndgamePage(private val scope: CoroutineScope, private val snapPx: Float) : TailHost(), ScrollableState {
    /** The play whose log this is. Its rows are built again when the roster changes, and the page stays. */
    var controller: PlayController? = null

    /** How far the page is drawn up past the log's last row. Read where the page is drawn, so nothing on it is
     *  composed or laid out again while it moves. */
    var past by mutableFloatStateOf(0f)
        private set
    var tail by mutableStateOf(EndgameTail.NONE)
        private set

    /** Nobody has seen the page stand yet, so it is put in its place and does not travel there. */
    var isOpening = true

    /** A finger or its throw has the page. */
    var isHeld = false
        private set

    /** The finger that has the page has been in the log with it. */
    private var hasScrubbed = false

    /** Where the page and its measures stand on the screen, in pixels: the foot of Finished board with the page
     *  not drawn up, the page's foot, and how far under its top a pressed row may go. */
    private var top = 0f
    private var floor = 0f
    private var clear = 0f
    private var velocity = 0f

    private val inner = ScrollableState(::moveBy)
    override val isScrollInProgress: Boolean get() = inner.isScrollInProgress
    override fun dispatchRawDelta(delta: Float): Float = inner.dispatchRawDelta(delta)

    override suspend fun scroll(scrollPriority: MutatePriority, block: suspend ScrollScope.() -> Unit) {
        if (scrollPriority == MutatePriority.UserInput) take()
        inner.scroll(scrollPriority, block)
    }

    private fun track(c: PlayController) = EndgamePageTrack(c.player.centres, tail)

    /** How far down the page is. */
    private fun offset(c: PlayController, track: EndgamePageTrack = track(c)): Float = track.offset(c.player.y, past)

    // MARK: The page's measures

    /** The page as it is laid out: [line] where a row is read, [row] and [end] the heights of the last two rows. */
    fun measure(view: Float, line: Float, row: Float, end: Float, height: Float, least: Float, air: Float) {
        top = line + end / 2
        floor = view - air
        clear = air
        val was = tail
        tail = EndgameTail.of(view, line, row, end, height, least, air)
        if (tail == was || isHeld) return
        val c = controller
        val to = if (c != null && c.isAtEnd) tail.keeps(past, was) else 0f
        // What follows has just come, under a finish somebody is looking at: the last row rises to make way.
        if (was == EndgameTail.NONE && !isOpening) go(to) else past = to
    }

    // MARK: Under a finger

    /** A finger takes the page over from wherever it stands or was on its way. */
    private fun take() {
        isHeld = true
        isOpening = false
        held = null
        velocity = 0f
        hasScrubbed = false
        val c = controller ?: return
        if (!c.isAtEnd && c.laidOut) scrub(c)
    }

    private fun scrub(c: PlayController) {
        c.grab()
        hasScrubbed = true
    }

    /** [delta] further down the page: the log moves, and the board with it, and past the last row only the page. */
    private fun moveBy(delta: Float): Float {
        val c = controller ?: return 0f
        // Play, a step, a word, or somebody else's remote has it now.
        if (!c.laidOut || c.detail != null || c.isElsewhere) {
            isHeld = false
            return 0f
        }
        val track = track(c)
        val at = offset(c, track)
        // By itself the page never goes behind its place at rest.
        val least = if (isHeld) 0f else track.last + tail.home
        val to = (at + delta).coerceIn(minOf(least, at), maxOf(at, track.length))
        val place = track.place(to)
        if (place.past == null) {
            if (c.isAtEnd) scrub(c)
            c.scrubTo(place.y)
            past = 0f
        } else {
            if (c.isScrubbing || c.isComingHome) {
                c.scrubTo(place.y)
                c.letDown()
            }
            past = place.past
        }
        // Whole where nothing stopped it: whoever scrolls takes a hair less for an end, and gives up.
        return if (to == at + delta) delta else to - at
    }

    /** The fling: the platform's own, onto a row where it ends in the log. */
    @OptIn(ExperimentalFoundationApi::class)
    fun fling(decay: DecayAnimationSpec<Float>): FlingBehavior {
        val snap = snapFlingBehavior(
            object : SnapLayoutInfoProvider {
                override fun calculateApproachOffset(velocity: Float, decayOffset: Float): Float {
                    val c = controller ?: return 0f
                    val track = track(c)
                    val at = offset(c, track)
                    val rest = track.rest(at + decayOffset)
                    aim = rest.offset
                    if (hasScrubbed || rest.row != c.endRow) c.letGo(rest.row)
                    return track.approach(at, decayOffset, snapPx)
                }

                override fun calculateSnapOffset(velocity: Float): Float = controller?.let { aim - offset(it) } ?: 0f
                private var aim = 0f
            },
            decay,
            spring(stiffness = Spring.StiffnessMediumLow),
        )
        return object : FlingBehavior {
            override suspend fun ScrollScope.performFling(initialVelocity: Float): Float {
                val left = with(snap) { performFling(initialVelocity) }
                // Only a throw that ran into an end has speed left to stretch it with. One that came to rest, or was
                // stopped by a press or a step, has none.
                val stretches = isHeld && controller?.let { val at = offset(it); at < 0.5f || at > track(it).length - 0.5f } == true
                land()
                return if (stretches) left else 0f
            }
        }
    }

    private fun land() {
        isHeld = false
        hasScrubbed = false
        controller?.letDown()
        settle()
    }

    // MARK: By itself

    /** Where the page belongs with no finger on it: at home or past it on the finished board, and not drawn up
     *  anywhere else in the log. */
    fun settle() {
        if (isHeld) return
        go(if (controller?.isAtEnd == true) past.coerceIn(tail.home, tail.most) else 0f)
    }

    /** Finished board was pressed: back to its place. */
    fun home() = go(tail.home)

    private fun go(to: Float) {
        if (abs(to - past) < 0.5f) {
            past = to
            return
        }
        scope.launch {
            inner.scroll(MutatePriority.Default) {
                animate(past, to, velocity, spring(stiffness = Spring.StiffnessMediumLow)) { at, speed ->
                    past = at
                    velocity = speed
                }
            }
            velocity = 0f
        }
    }

    override fun moved(was: TailEdges, now: TailEdges) {
        if (isHeld) return
        past = (past + TailHold.shift(was, now, under = top - past + now.foot - floor, room = top - past + now.head - clear)).coerceIn(tail.home, maxOf(tail.home, tail.most))
    }
}
