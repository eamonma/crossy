// How far out a board zooms, how far it pans and where it opens, for one puzzle in one window. A board with nothing past
// its grid has GridCamera's own rules, asked here and nowhere changed. What a maker had on the board may lie past the grid
// (PROTOCOL.md section 12, "A picture on the board"), and then all of it can be brought into the same window:
//
// - Where fitting all of it costs the squares no more than a twentieth, the board opens fitted to all of it.
// - Where it costs more, the board opens fitted to the grid, and a pinch goes on out until the whole is there.
//
// Out there a square can be smaller than the legibility floor, and so too small to press: a tap brings the board back in
// (`comingIn`). Twin of iOS BoardLimits. Every length is in dp but the reach, which is in module units.

package crossy.ui

import crossy.ui.pictures.BoardReach
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min

/** How solid what is drawn past each side of the grid is, 0 to 1. */
internal data class PastSeen(val left: Float = 1f, val top: Float = 1f, val right: Float = 1f, val bottom: Float = 1f) {
    companion object {
        val NONE = PastSeen(0f, 0f, 0f, 0f)
    }
}

internal data class BoardLimits(
    val viewportWidth: Float, val viewportHeight: Float, val rows: Int, val cols: Int, val occlusion: GridOcclusion = GridOcclusion.NONE,
    val reach: BoardReach = BoardReach.NONE,
) {
    private val isPlain: Boolean get() = reach == BoardReach.NONE
    private val gridWidth: Float get() = GridCamera.boardWidth(cols)
    private val gridHeight: Float get() = GridCamera.boardHeight(rows)
    private val windowHeight: Float get() = occlusion.windowHeight(viewportHeight)

    // MARK: Out and in

    /** As far out as the grid alone goes. */
    private val gridScale: Float get() = GridCamera.minScale(viewportWidth, viewportHeight, rows, cols, occlusion)

    /** All of it in the window, and no farther out than the grid would be. */
    private val wholeScale: Float
        get() {
            val width = gridWidth + reach.left + reach.right
            val height = gridHeight + reach.top + reach.bottom
            return if (width <= 0 || height <= 0) gridScale else minOf(gridScale, viewportWidth / width, windowHeight / height)
        }

    /** The farthest out. */
    val minScale: Float get() = if (isPlain) gridScale else wholeScale

    private val openingScale: Float
        get() {
            val (grid, whole) = gridScale to wholeScale
            return if (whole < grid * (1 - MOST_GIVEN_UP)) grid else min(grid, max(whole, GridCamera.legibilityFloorScale))
        }

    /** Where the board is until somebody moves it. */
    val opening: GridCamera
        get() {
            val grid = GridCamera.initial(viewportWidth, viewportHeight, rows, cols, occlusion)
            return if (isPlain) grid else clamped(grid.copy(scale = openingScale))
        }

    fun isResting(camera: GridCamera): Boolean = opening.let {
        abs(camera.scale - it.scale) < 0.001f && abs(camera.offsetX - it.offsetX) < EXACT && abs(camera.offsetY - it.offsetY) < EXACT
    }

    /** How solid what is drawn past each side of the grid is. A flower cut off at the bar is worse than no flower, so
     *  where most of it is out of the window there is none, and it comes up as a pinch or a pan makes room for it. */
    fun pastSeen(camera: GridCamera): PastSeen {
        // Nobody made room for anything.
        if (isPlain) return PastSeen.NONE
        fun see(reach: Float, room: Float): Float {
            if (reach <= 0) return 1f
            val u = ((room / (reach * camera.scale) - 0.75f) / 0.2f).coerceIn(0f, 1f)
            return u * u * (3 - 2 * u)
        }
        return PastSeen(
            left = see(reach.left, camera.offsetX), top = see(reach.top, camera.offsetY - occlusion.top),
            right = see(reach.right, viewportWidth - camera.offsetX - gridWidth * camera.scale),
            bottom = see(reach.bottom, occlusion.top + windowHeight - camera.offsetY - gridHeight * camera.scale),
        )
    }

    // MARK: Moving

    fun clamped(camera: GridCamera): GridCamera {
        if (isPlain) return camera.clamped(viewportWidth, viewportHeight, rows, cols, occlusion)
        val scale = min(max(camera.scale, minScale), GridCamera.maxScale)
        return GridCamera(
            scale,
            axis(camera.offsetX, gridWidth * scale, reach.left * scale, reach.right * scale, from = 0f, window = viewportWidth),
            axis(camera.offsetY, gridHeight * scale, reach.top * scale, reach.bottom * scale, from = occlusion.top, window = windowHeight),
        )
    }

    /** What fits lies whole in the window with the grid as near its middle as that allows. What does not leaves no gap
     *  between its edge and the window's. */
    private fun axis(offset: Float, grid: Float, before: Float, after: Float, from: Float, window: Float): Float {
        val first = from + before
        val last = from + window - grid - after
        return if (first <= last) min(last, max(first, from + (window - grid) / 2)) else min(first, max(last, offset))
    }

    /** The point of the board that was under [startX], [startY] is under [liveX], [liveY], at the scale that is drawn. */
    fun pinched(base: GridCamera, magnification: Float, startX: Float, startY: Float, liveX: Float, liveY: Float): GridCamera {
        if (isPlain) return base.pinched(magnification, startX, startY, liveX, liveY, viewportWidth, viewportHeight, rows, cols, occlusion)
        if (magnification <= 0 || base.scale <= 0) return base
        val scale = min(max(base.scale * magnification, minScale), GridCamera.maxScale)
        val ratio = scale / base.scale
        return clamped(GridCamera(scale, liveX - (startX - base.offsetX) * ratio, liveY - (startY - base.offsetY) * ratio))
    }

    /** The board as it opened holds still, whatever is on it: a drag there is the swipe that turns to another word. */
    fun panned(base: GridCamera, x: Float, y: Float): GridCamera = when {
        isPlain -> base.panned(x, y, viewportWidth, viewportHeight, rows, cols, occlusion)
        isResting(base) -> base
        else -> clamped(base.copy(offsetX = base.offsetX + x, offsetY = base.offsetY + y))
    }

    /** The least pan that shows the word, or null where nothing has to move. */
    fun following(camera: GridCamera, word: Iterable<Int>, cursor: Int, keepClear: GridOcclusion?): GridCamera? {
        if (isPlain) return camera.following(word, cursor, viewportWidth, viewportHeight, rows, cols, occlusion = occlusion, keepClear = keepClear)
        // Where the whole grid has room, a square in the window is seen well enough at its very edge. The margin would push
        // a board at rest off its place.
        fun margin(grid: Float, window: Float) = if (grid * camera.scale <= window + EXACT) 0f else GridCamera.FOLLOW_MARGIN
        val target = camera.followed(
            word, cursor, viewportWidth, viewportHeight, rows, cols, margin(gridWidth, viewportWidth), margin(gridHeight, windowHeight),
            occlusion, keepClear,
        ) ?: return null
        // Less than this is arithmetic, and no reason to run a glide.
        return clamped(target).takeIf { abs(it.offsetX - camera.offsetX) > EXACT || abs(it.offsetY - camera.offsetY) > EXACT }
    }

    // MARK: Back in

    /** Whether a square is large enough to choose under a finger. */
    fun canPress(camera: GridCamera): Boolean = camera.scale >= GridCamera.legibilityFloorScale - 0.0001f || camera.scale >= openingScale - 0.0001f

    /** Where a tap takes the board from so far out that its squares are too small to press, or null where they are not.
     *  What was under the finger comes in under it, as far as the grid has room to move. */
    fun comingIn(camera: GridCamera, x: Float, y: Float): GridCamera? {
        if (canPress(camera)) return null
        return clamped(copy(reach = BoardReach.NONE).clamped(pinched(camera, openingScale / camera.scale, x, y, x, y)))
    }

    /** Where this camera goes when the limits become others: a board at rest stays at rest, and one that somebody has
     *  moved goes only as far as it must. */
    fun landing(camera: GridCamera, next: BoardLimits): GridCamera = if (isResting(camera)) next.opening else next.clamped(camera)

    private companion object {
        /** What the squares may give up for all of it to be there as the board opens. */
        const val MOST_GIVEN_UP = 0.05f
        const val EXACT = 0.5f
    }
}
