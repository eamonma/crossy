// How far the phone is tipped from how its person holds it, both ways, about -1 to 1, for the light. The way a person
// holds the phone becomes level after a few seconds. The twin of iOS SlopTilt.

package crossy.ui.floor

import android.content.Context
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.view.Surface
import crossy.floor.V2

internal class FloorTilt(context: Context, private val onMoved: () -> Unit) : SensorEventListener {
    private val sensors = context.getSystemService(SensorManager::class.java)
    private val gravity: Sensor? = sensors?.getDefaultSensor(Sensor.TYPE_GRAVITY)
    private var isWanted = false
    private var now: V2? = null
    private var rest: V2? = null
    var value = V2.ZERO
        private set

    /** Which way up the screen is on the phone. */
    var rotation = Surface.ROTATION_0

    fun want(wants: Boolean) {
        if (wants == isWanted || gravity == null) return
        isWanted = wants
        if (wants) {
            sensors?.registerListener(this, gravity, SensorManager.SENSOR_DELAY_GAME)
        } else {
            sensors?.unregisterListener(this)
            now = null
            rest = null
            value = V2.ZERO
        }
    }

    fun step(seconds: Float) {
        val now = now ?: return
        val level = rest ?: now
        rest = level + (now - level) * minOf(1f, seconds / 4)
        val aim = ((now - level) * 2.6f).clamped(V2(-1.2f, -1.2f), V2(1.2f, 1.2f))
        value += (aim - value) * minOf(1f, seconds * 14)
    }

    override fun onSensorChanged(event: SensorEvent) {
        // Android says which way is up, and by the phone's own sides.
        val x = -event.values[0] / SensorManager.GRAVITY_EARTH
        val y = -event.values[1] / SensorManager.GRAVITY_EARTH
        now = when (rotation) {
            Surface.ROTATION_90 -> V2(-y, x)
            Surface.ROTATION_180 -> V2(-x, -y)
            Surface.ROTATION_270 -> V2(y, -x)
            else -> V2(x, y)
        }
        onMoved()
    }
    override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) = Unit
}
