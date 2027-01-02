// When a room's finish is heard on this phone (design/post-game/ENDGAME.md section 5.11): once, by somebody who saw
// the last letter land with the app in front of them. Never with a TV in the room, which plays the piece for
// everybody, and never over an ending that had a sound of its own. The twin of iOS FinishSound.
//
// A show has sounds of its own (crossy.ui.show), and they are heard by the same rules, through the same speaker and off
// the same switch. One that is heard takes the finish's place, and comes home on the chord that its piece lands on. It is
// heard again where somebody asks to see it again.

package crossy.ui.finishsound

import android.content.Context
import android.content.SharedPreferences
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.platform.LocalContext
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import crossy.finishsound.FinishGrid
import crossy.stage.StageShow
import crossy.ui.ending.PuzzleEnding
import crossy.ui.ending.ShowEnding
import crossy.ui.reactionNow
import java.time.Instant

/** What sounds. [FinishSpeaker] on a phone. */
internal interface FinishPlaying {
    /** Somebody is solving: the files are read, the same ones for every puzzle. */
    fun ready()

    /** Play what this puzzle sounds like, from now, or not at all if that cannot be done within [withinMs]. */
    fun play(puzzle: FinishGrid, loud: Float = 1f, withinMs: Long = FinishSpeaker.LATE_MS)

    /** Gone in a breath, and everything let go. */
    fun stop()

    /** A show is about to begin: its sounds are made. */
    fun make(show: StageShow)

    /** Play them by the show's own clock. [startedAt] was its first moment, on the room's. [begins] once they are on
     *  their way to be heard, on a thread of the player's. */
    fun play(show: StageShow, startedAt: Double, begins: () -> Unit)

    /** The show is over. One that came home [rings] out, and any other is gone in a breath. */
    fun end(rings: Boolean)

    /** Everything is let go once what still plays has rung out. */
    fun rest()
}

/** In seconds: a wait may be this much too short. */
private const val HAIR = 0.002

internal class FinishSound(private val player: FinishPlaying) {
    private var isOn = false
    private var isSolving = false
    private var isHere = false
    private var hasBeenAway = false
    private var cameBack: Instant? = null
    private var endingHeard = false

    /** A show that is on, from [startedAt] on the room's clock. Its [first] sound and its [home] are so many seconds in. */
    private class Showing(val startedAt: Double, val first: Double, val home: Double, val again: Boolean) {
        /** Told by the player, on its own thread. */
        @Volatile
        var isHeard = false
    }
    private var showing: Showing? = null

    /** The finish has been, heard or not. */
    private var isSpent = false
    private var isReady = false

    /** The one place where an ending says that it has a sound of its own, as that sound begins, and only where it is
     *  really heard. The finish's piece then gives way to it. One that is only pictures never calls this. */
    fun endingSounds() {
        endingHeard = true
    }

    /** A show is about to play here, the first time or again. */
    fun showComes(show: StageShow, screens: Int) {
        if (isOn && isHere && screens == 0) player.make(show)
    }

    /** It begins. [finishedAt] is the server's, of the finish that it stands before. */
    fun showBegins(show: StageShow, startedAt: Double, again: Boolean, finishedAt: Instant?, screens: Int) {
        if (!isOn || !isHere || screens > 0 || !(again || wasSeen(finishedAt))) return
        val heard = show.heard
        val now = Showing(startedAt, first = heard.first().atMs / 1000.0, home = heard.last().atMs / 1000.0, again)
        showing = now
        player.play(show, startedAt) { now.isHeard = true }
    }

    /** It is over, or was skipped, or is a TV's now. One that ends before its first sound was not heard, and the finish has
     *  its piece. */
    fun showEnds(now: Double = reactionNow()) {
        val was = showing ?: return
        showing = null
        val since = now - was.startedAt
        if (was.isHeard && !was.again && since >= was.first) endingSounds()
        player.end(rings = was.isHeard && since >= was.home - HAIR)
        // No finish comes after one that was asked for again.
        if (was.again) player.rest()
    }

    fun stands(isOn: Boolean, isSolving: Boolean) {
        if (this.isOn && !isOn) quiet()
        this.isOn = isOn
        this.isSolving = isSolving
        makeReady()
    }

    /** The room is in front of somebody. */
    fun comes(now: Instant = Instant.now()) {
        if (isHere) return
        isHere = true
        if (hasBeenAway) cameBack = now
        makeReady()
    }

    /** The app has gone from the screen, or the room has. */
    fun goes() {
        if (!isHere) return
        isHere = false
        hasBeenAway = true
        quiet()
    }

    /** The finish starts to draw. [heardLive] is false for one that a reconnect found. [finishedAt] is the server's: a
     *  phone hears of a finish while the app is away and draws it on the way back, and that one was not seen. */
    fun begin(puzzle: FinishGrid, heardLive: Boolean, finishedAt: Instant?, screens: Int) {
        if (isSpent) return
        isSpent = true
        showEnds()
        val isHeardHere = isOn && isHere && heardLive && wasSeen(finishedAt) && screens == 0
        when {
            !isHeardHere -> quiet()
            endingHeard -> player.rest()
            else -> player.play(puzzle)
        }
    }

    /** The finish happened with the room in front of somebody, or after it was again. */
    private fun wasSeen(finishedAt: Instant?): Boolean {
        val from = cameBack
        return from == null || finishedAt == null || finishedAt >= from
    }

    private fun makeReady() {
        if (!isOn || !isSolving || !isHere || isSpent || isReady) return
        isReady = true
        player.ready()
    }

    private fun quiet() {
        showEnds()
        isReady = false
        player.stop()
    }
}

/** Whether this phone makes a sound when a puzzle is finished. Kept here and never in the account. */
internal object FinishSoundPreference {
    const val KEY = "sound"
    const val DEFAULT = true

    fun of(context: Context): SharedPreferences = context.getSharedPreferences("crossy.finish", Context.MODE_PRIVATE)
    fun isOn(kept: SharedPreferences): Boolean = kept.getBoolean(KEY, DEFAULT)
}

@Composable
internal fun rememberFinishSoundOn(): Boolean {
    val context = LocalContext.current
    val kept = remember(context) { FinishSoundPreference.of(context) }
    var isOn by remember(kept) { mutableStateOf(FinishSoundPreference.isOn(kept)) }
    DisposableEffect(kept) {
        // The system keeps no strong hold of a listener: this effect does.
        val listener = SharedPreferences.OnSharedPreferenceChangeListener { _, _ -> isOn = FinishSoundPreference.isOn(kept) }
        kept.registerOnSharedPreferenceChangeListener(listener)
        onDispose { kept.unregisterOnSharedPreferenceChangeListener(listener) }
    }
    return isOn
}

/** What a room is played by. A test puts its own here. */
internal val LocalFinishPlayer = staticCompositionLocalOf<(Context) -> FinishPlaying> { ::FinishSpeaker }

/** A room's finish sound, which knows of the room all but the finish itself. [ending] is what the puzzle ends with, and
 *  [finishedAt] the server's. */
@Composable
internal fun rememberFinishSound(room: Any, isSolving: Boolean, ending: PuzzleEnding?, finishedAt: Instant?, screens: Int, lessMotion: Boolean): FinishSound {
    val context = LocalContext.current.applicationContext
    val player = LocalFinishPlayer.current
    val sound = remember(room) { FinishSound(player(context)) }
    val isOn = rememberFinishSoundOn()
    LaunchedEffect(sound, isOn, isSolving) { sound.stands(isOn, isSolving) }
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    DisposableEffect(sound, lifecycle) {
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_START) sound.comes() else if (event == Lifecycle.Event.ON_STOP) sound.goes()
        }
        lifecycle.addObserver(observer)
        onDispose {
            lifecycle.removeObserver(observer)
            sound.goes()
        }
    }
    val show = (ending?.piece as? ShowEnding)?.show
    val play = ending?.play
    LaunchedEffect(sound, show, ending?.isReady) {
        // With less motion nothing of a show is heard.
        if (show != null && play == null && !lessMotion) sound.showComes(show, screens)
    }
    LaunchedEffect(sound, play) {
        sound.showEnds()
        if (show != null && play != null && !play.isStill) sound.showBegins(show, play.startedAt, play.again, finishedAt, screens)
    }
    LaunchedEffect(sound, screens > 0) { if (screens > 0) sound.showEnds() }
    return sound
}
