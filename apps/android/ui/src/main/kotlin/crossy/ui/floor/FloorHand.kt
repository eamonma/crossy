// What the floor's crystal feels like in the hand (FloorFeel): the drag of glass on porcelain for as long as it moves,
// and a knock for each thing it meets. The iPhone follows the crystal with one long note. Here the drag is a grain of
// small ticks (FloorGrain) from the phone's own primitives, where its motor makes them, and a phone whose motor does
// not has the knocks alone, as plain clicks. All of it goes by the system's setting for touch feedback. The twin of iOS
// FloorHand.

package crossy.ui.floor

import android.content.Context
import android.media.AudioAttributes
import android.os.Build
import android.os.VibrationAttributes
import android.os.VibrationEffect
import android.os.VibrationEffect.Composition
import android.os.Vibrator
import android.os.VibratorManager
import android.provider.Settings
import crossy.floor.FloorFeel
import crossy.floor.FloorGrain
import crossy.floor.FloorGrain.Beat
import crossy.floor.FloorTold
import kotlin.math.max
import kotlin.math.roundToInt

internal class FloorHand(private val context: Context) {
    private val motor: Vibrator? = (
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            (context.getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as? VibratorManager)?.defaultVibrator
        } else {
            @Suppress("DEPRECATION")
            context.getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator
        }
        )?.takeIf { it.hasVibrator() }
    private val grain = FloorGrain()

    /** What this motor makes of each beat, and how strong that is beside the one it stands in for. Null for a motor that
     *  makes none of them. */
    private val beats: Map<Beat, Pair<Int, Float>>? = motor?.let { motor ->
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) return@let null
        fun has(primitive: Int) = motor.areAllPrimitivesSupported(primitive)
        if (!has(Composition.PRIMITIVE_TICK) || !has(Composition.PRIMITIVE_CLICK)) return@let null
        val isNew = Build.VERSION.SDK_INT >= Build.VERSION_CODES.S
        mapOf(
            Beat.TICK to (Composition.PRIMITIVE_TICK to 1f),
            Beat.CLICK to (Composition.PRIMITIVE_CLICK to 0.8f),
            Beat.THUD to if (isNew && has(Composition.PRIMITIVE_THUD)) Composition.PRIMITIVE_THUD to 1f else Composition.PRIMITIVE_CLICK to 1f,
            Beat.LOW to if (isNew && has(Composition.PRIMITIVE_LOW_TICK)) Composition.PRIMITIVE_LOW_TICK to 1f else Composition.PRIMITIVE_TICK to 0.5f,
        )
    }
    private var isOn = true

    /** A finger comes down. The setting may have changed since the last. */
    fun wake() {
        // From Android 13 the system goes by the setting itself, for what says that it is touch.
        @Suppress("DEPRECATION")
        isOn = Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU ||
            Settings.System.getInt(context.contentResolver, Settings.System.HAPTIC_FEEDBACK_ENABLED, 1) != 0
    }

    /** The crystal goes at so many points a second. */
    fun drag(speed: Float, isOnGlaze: Boolean, dt: Double, at: Double) {
        val strength = grain.drag(speed, isOnGlaze, dt, at) ?: return
        val (primitive, much) = beats?.get(Beat.LOW) ?: return
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) return
        play(VibrationEffect.startComposition().addPrimitive(primitive, (strength * much).coerceIn(0f, 1f)).compose())
    }

    fun feel(told: FloorTold, at: Double) {
        val taps = FloorFeel.taps(told)
        if (taps.isEmpty() || !grain.mayKnock(told, at)) return
        grain.knock(taps, at)
        val beats = beats
        if (beats == null || Build.VERSION.SDK_INT < Build.VERSION_CODES.R) {
            // Only the table is heavy enough for more than the least click there is.
            val heavy = taps.maxOf { it.intensity } > 0.7f
            return play(VibrationEffect.createPredefined(if (heavy) VibrationEffect.EFFECT_CLICK else VibrationEffect.EFFECT_TICK))
        }
        var last = 0f
        val all = taps.fold(VibrationEffect.startComposition()) { all, tap ->
            val (primitive, much) = beats.getValue(FloorGrain.beat(tap))
            // Android counts from the end of the one before, where there is one.
            val wait = max(0, ((tap.after - last) * 1000 - if (tap === taps[0]) 0f else LONG).roundToInt())
            last = tap.after
            all.addPrimitive(primitive, (tap.intensity * much).coerceIn(0f, 1f), wait)
        }
        play(all.compose())
    }

    private fun play(effect: VibrationEffect) {
        if (!isOn) return
        val motor = motor ?: return
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            motor.vibrate(effect, VibrationAttributes.createForUsage(VibrationAttributes.USAGE_TOUCH))
        } else {
            @Suppress("DEPRECATION")
            motor.vibrate(
                effect,
                AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ASSISTANCE_SONIFICATION)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build(),
            )
        }
    }

    private companion object {
        /** Milliseconds one beat is, about. */
        const val LONG = 14f
    }
}
