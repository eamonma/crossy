// When a solved puzzle's ending is shown on this phone, and what the finish waits for (PROTOCOL.md section 12, "Showing
// an ending"). One of these to a room. It asks once, when the game is over, and never before (INV-6):
//
//   saw the last letter   the finish waits. The letters settle, the ending plays once, and the finish goes on. No ending,
//                         and it goes on at once. What is not ready LATE after the letter is not waited for, and the
//                         finish goes on without it.
//   opened afterwards     nothing by itself, and no picture is fetched.
//   replay                once more from its first moment, over the finished board, which then comes back.
//
// Less motion: the last moment alone, held a while. Plain grid: nothing is shown. The twin of
// apps/web/src/art/ending/show.ts. Nothing is drawn here: EndingStage does.

package crossy.ui.ending

import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import crossy.ui.GridGround
import crossy.ui.copy.Copy
import crossy.ui.pictures.ReadPicture
import crossy.ui.reactionNow
import crossy.ui.show.ReadFace
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.Deferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.async
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull
import kotlinx.serialization.json.JsonElement

/** How it reads the room. [ask] is `GET /games/{id}/ending`: null where the room says that there is none, and a throw
 *  where it did not say. [readFace] is for a show's letters. */
class EndingSource(val ask: suspend () -> JsonElement?, val read: ReadPicture, val readFace: ReadFace)

/** [scope] is the room's, and lives as long. [board] is the board that was solved, asked for once an ending is opened.
 *  [now] is the room's clock, in seconds, and [away] is away from the main thread. */
@Stable
class PuzzleEnding internal constructor(
    private val source: EndingSource,
    private val scope: CoroutineScope,
    private val board: () -> SolvedBoard,
    internal val now: () -> Double = ::reactionNow,
    private val away: CoroutineDispatcher = Dispatchers.Default,
) {
    /** It was told that the game is completed. */
    internal var hasBegun by mutableStateOf(false)
        private set

    /** It plays. */
    internal var play by mutableStateOf<EndingPlay?>(null)
        private set

    /** What is on the board: the play, and then the same while it goes. */
    internal var motion by mutableStateOf<EndingMotion?>(null)
        private set

    /** All that plays, once it was fetched. */
    internal var piece by mutableStateOf<EndingPiece?>(null)
        private set

    /** Its first moment can be drawn and it has not begun. Whatever a screen takes long over the first time it does now. */
    internal var isReady by mutableStateOf(false)
        private set

    /** The finish waits now, for the ending or to be told that there is none. */
    internal val holds: Boolean get() = landedAt != null && !isReleased

    /** It can be asked for again. */
    internal val replays: Boolean get() = answer != EndingAnswer.None && !isPlain && !isEmpty

    private var answer by mutableStateOf<EndingAnswer>(EndingAnswer.None)
    private var landedAt by mutableStateOf<Double?>(null)
    private var isReleased by mutableStateOf(false)
    private var isPlain by mutableStateOf(false)

    /** Nothing of it came. */
    private var isEmpty by mutableStateOf(false)

    private var lessMotion = false
    private var ground = GridGround.STUDIO
    private var withTV = false
    private var isAsked = false
    private var opening: Deferred<EndingPiece?>? = null
    private var ends: Job? = null

    /** How long after the last letter, in seconds, the whole ending is over on a screen that skips nothing. Null until it
     *  is known. */
    private var span: Double? = null

    /** The game is completed. [landedAt] is when this phone saw the last letter land, or null for one that did not.
     *  [withTV]: a TV in the room plays the ending too. */
    fun begin(landedAt: Double?, withTV: Boolean) {
        if (hasBegun) return
        hasBegun = true
        this.landedAt = landedAt
        this.withTV = withTV
        if (landedAt != null) {
            if (isPlain) release()
            scope.launch {
                delay(LATE)
                if (play == null) release()
            }
        }
        scope.launch {
            answer = ask()
            if (answer == EndingAnswer.None) return@launch none()
            val opening = scope.async(start = CoroutineStart.LAZY) { open() }.also { opening = it }
            if (landedAt != null) playOnce(landedAt, opening)
        }
    }

    /** What this person asked for. */
    fun want(isPlain: Boolean, lessMotion: Boolean, ground: GridGround) {
        val isOther = ground != this.ground
        this.ground = ground
        if (isPlain && !this.isPlain) stop()
        this.isPlain = isPlain
        if (isPlain) release()
        if (lessMotion != this.lessMotion) skip()
        this.lessMotion = lessMotion
        if (isOther && (motion != null || isReady)) scope.launch { piece?.let { ready(it) } }
    }

    /** To the finish, or out of a replay. */
    fun skip() {
        if (play == null) return
        stop()
        release()
    }

    fun replay() {
        if (!replays || play != null || isAsked) return
        isAsked = true
        scope.launch {
            val piece = opening?.await()
            if (piece != null) {
                ready(piece)
                isReady = true
                // The first time it is drawn unseen while the letters settle.
                delay(DRAWN)
            }
            isAsked = false
            if (piece != null && replays && play == null) start(piece, again = true) else isReady = false
        }
    }

    /** The board has gone from its finish, so a replay over it is over. */
    fun aside() {
        if (play?.again == true) skip()
    }

    /** How much later than [at] the titles of a finish count from. On a phone alone they follow what it played, or
     *  skipped. In a room with a TV every phone counts from when the whole ending is over there, so none says a title
     *  before the TV does. */
    fun titlesWait(at: Double): Double {
        val landed = landedAt ?: return 0.0
        return if (withTV) span?.let { landed + it - at } ?: 0.0 else 0.0
    }

    /** What is said of it, once, to whoever cannot see it. */
    internal val words: String
        get() = piece?.words.orEmpty().map { it ?: Copy.solve.ending.picture }.distinct().joinToString(" ")

    // MARK: The finish

    private fun release() {
        isReleased = true
    }

    private fun none() {
        span = 0.0
        release()
    }

    // MARK: Asked for

    private suspend fun ask(): EndingAnswer {
        repeat(TRIES) { turn ->
            if (turn > 0) delay(RETRY)
            try {
                // It says so once and for all: the game was completed before anybody was told that it was.
                withTimeoutOrNull(GIVE_UP) { EndingAnswer.of(source.ask()) }?.let { return it }
            } catch (stopped: CancellationException) {
                throw stopped
            } catch (_: Exception) {
                // It did not say.
            }
        }
        return EndingAnswer.None
    }

    /** What the finish of a phone that saw the last letter waits for. */
    private suspend fun playOnce(landed: Double, opening: Deferred<EndingPiece?>) {
        // With a TV the titles still count from when it is over there.
        if (isPlain && !withTV) return none()
        val piece = opening.await() ?: return
        if (!waits) return
        ready(piece)
        isReady = true
        delay(SETTLE - ((now() - landed) * 1000).toLong())
        if (waits) start(piece, again = false) else if (play == null) isReady = false
    }

    private val waits: Boolean get() = holds && !isPlain && !isAsked

    /** What it is made of, fetched once. */
    private suspend fun open(): EndingPiece? {
        val solved = board()
        val found = withContext(away) { answer.open(solved, source) }
        piece = found
        isEmpty = found == null
        if (found == null) none() else span = (LATE + found.length + found.stays(isStill = false, again = false)) / 1000
        return found
    }

    private suspend fun ready(piece: EndingPiece) {
        val ground = ground
        withContext(away) { if (lessMotion) piece.readyStill(ground) else piece.ready(ground) }
    }

    // MARK: Played

    /** How long it is there once it has come to its end, in ms. What does not move is only looked at. */
    private fun EndingPiece.stays(isStill: Boolean, again: Boolean): Double = if (isStill || length == 0.0) STILL else tail(again)

    private fun start(piece: EndingPiece, again: Boolean) {
        stop()
        val now = now()
        val whole = (if (lessMotion) 0.0 else piece.length) + piece.stays(lessMotion, again)
        val play = EndingPlay(now, again, isStill = lessMotion)
        this.play = play
        motion = EndingMotion(play, piece.length, piece.reach, piece.leaves)
        landedAt?.takeIf { !again }?.let { span = now - it + whole / 1000 }
        ends = scope.launch {
            delay(whole.toLong())
            skip()
        }
    }

    private fun stop() {
        ends?.cancel()
        isReady = false
        if (play == null) return
        play = null
        val leaving = motion?.copy(left = now()) ?: return
        motion = leaving
        scope.launch {
            delay((leaving.goes * 1000).toLong())
            if (motion == leaving) motion = null
        }
    }

    companion object {
        /** The last letter is seen before anything moves. All of these are in ms. */
        const val SETTLE = 450L

        /** How long after the last letter it may take before the finish goes on without it. */
        const val LATE = 1_500L
        const val TRIES = 3
        const val RETRY = 700L

        /** A question that takes longer than this is not answered. */
        const val GIVE_UP = 20_000L

        /** One that is asked for again is drawn once, unseen, before it begins. */
        const val DRAWN = 90L

        /** How long one that does not move is looked at. */
        const val STILL = 2_000.0
    }
}
