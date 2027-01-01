// When a room's finish is heard on this phone (design/post-game/ENDGAME.md section 5.11): once, by somebody who saw
// the last letter land with the app in front of them. Never with a TV in the room, which plays the piece for
// everybody, and never over an ending that had a sound of its own. The twin of iOS FinishSound.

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
import java.time.Instant

/** What sounds. [FinishSpeaker] on a phone. */
internal interface FinishPlaying {
    /** Somebody is solving: the files are read, the same ones for every puzzle. */
    fun ready()

    /** Play what this puzzle sounds like, from now, or not at all if that cannot be done within [withinMs]. */
    fun play(puzzle: FinishGrid, loud: Float = 1f, withinMs: Long = FinishSpeaker.LATE_MS)

    /** Gone in a breath, and everything let go. */
    fun stop()
}

internal class FinishSound(private val player: FinishPlaying) {
    private var isOn = false
    private var isSolving = false
    private var isHere = false
    private var hasBeenAway = false
    private var cameBack: Instant? = null
    private var endingHeard = false

    /** The finish has been, heard or not. */
    private var isSpent = false
    private var isReady = false

    /** The one place where an ending says that it has a sound of its own, as that sound begins, and only where it is
     *  really heard. The finish's piece then gives way to it. One that is only pictures never calls this. */
    fun endingSounds() {
        endingHeard = true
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
        val from = cameBack
        val wasSeen = isHere && heardLive && (from == null || finishedAt == null || finishedAt >= from)
        if (isOn && wasSeen && screens == 0 && !endingHeard) player.play(puzzle) else quiet()
    }

    private fun makeReady() {
        if (!isOn || !isSolving || !isHere || isSpent || isReady) return
        isReady = true
        player.ready()
    }

    private fun quiet() {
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

/** A room's finish sound, which knows of the room all but the finish itself. */
@Composable
internal fun rememberFinishSound(room: Any, isSolving: Boolean): FinishSound {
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
    return sound
}
