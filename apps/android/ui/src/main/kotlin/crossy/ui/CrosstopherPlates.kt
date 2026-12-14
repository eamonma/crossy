// His plate sets, as bundled data: the web's own sets (apps/web/src/crosstopher/plates/), copied byte
// for byte into this module's assets/crosstopher/ (CrosstopherPlatesTests holds the copies to the
// web's files). Each folder is one set: its renders and the manifest.json that carries the camera
// they were rendered with (crossy.design.crosstopher.CrosstopherCamera reads it to place his eyes).
// Android ships only the pictures it draws: `scene-wide` (Welcome, him baked in with no eyes) and
// `tile` (the finish wake's black square), light and dark.
//
// Decoded with BitmapFactory (WebP is native from API 14), off the main thread, once per process;
// held softly, so a plate the screen has left can go back to the system under memory pressure.

package crossy.ui

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import crossy.design.crosstopher.CrosstopherCamera
import crossy.design.crosstopher.EyeFrames
import crossy.design.crosstopher.PlateGeometry
import crossy.design.crosstopher.Vec2
import org.json.JSONArray
import org.json.JSONObject
import java.lang.ref.SoftReference
import java.util.concurrent.ConcurrentHashMap

/** A plate set's manifest.json, the fields Android reads (format: docs/design/crosstopher/web/README.md). */
data class PlateManifest(
    val name: String,
    val geometry: PlateGeometry,
    /** His layer's box on the plate in plate pixels: x, y, width, height. Absent: the whole plate. */
    val him: List<Double>?,
    /** Where the plate's box sits when the view is another shape (object-position, 0..1 each). */
    val align: Vec2,
    val light: Files,
    val dark: Files,
) {
    data class Files(
        /** The room behind him, opaque. Absent: nothing behind him. */
        val plate: String?,
        /** Him alone, straight alpha, drawn under his eyes. Absent: he is baked into `plate`. */
        val him: String?,
    )

    val aspect: Double get() = geometry.width / geometry.height

    fun files(dark: Boolean): Files = if (dark) this.dark else light

    companion object {
        fun parse(json: String): PlateManifest {
            val o = JSONObject(json)
            fun num(obj: JSONObject?, key: String): Double? =
                if (obj != null && obj.has(key) && !obj.isNull(key)) obj.getDouble(key) else null
            fun doubles(a: JSONArray): List<Double> = (0 until a.length()).map { a.getDouble(it) }
            val size = doubles(o.getJSONArray("size"))
            val cam = o.getJSONObject("camera")
            val pose = o.optJSONObject("pose")
            val eyes = o.optJSONObject("eyes")
            val files = o.getJSONObject("files")
            fun themed(key: String): Files {
                val f = files.getJSONObject(key)
                return Files(plate = f.optString("plate").ifEmpty { null }, him = f.optString("him").ifEmpty { null })
            }
            val align = o.optJSONArray("align")?.let(::doubles) ?: listOf(0.5, 0.5)
            return PlateManifest(
                name = o.getString("name"),
                geometry = PlateGeometry(
                    width = size[0],
                    height = size[1],
                    camera = PlateGeometry.Camera(
                        lens = cam.getDouble("lens"),
                        frame = cam.getDouble("frame"),
                        camEl = num(cam, "cam_el"),
                        camAz = num(cam, "cam_az"),
                        aimX = num(cam, "aim_x"),
                        aimY = num(cam, "aim_y"),
                        aimZ = num(cam, "aim_z"),
                        camRoll = num(cam, "cam_roll"),
                    ),
                    pose = pose?.let {
                        PlateGeometry.Pose(
                            bx = num(it, "bx"), by = num(it, "by"), bz = num(it, "bz"),
                            roll = num(it, "roll"), yaw = num(it, "yaw"), pitch = num(it, "pitch"),
                        )
                    },
                    eyes = eyes?.let {
                        PlateGeometry.Eyes(
                            eyeX = num(it, "eye_x"), eyeZ = num(it, "eye_z"),
                            eyeGap = num(it, "eye_gap"), faceY = num(it, "face_y"),
                        )
                    },
                ),
                him = o.optJSONArray("him")?.let(::doubles),
                align = Vec2(align[0], align[1]),
                light = themed("light"),
                dark = themed("dark"),
            )
        }
    }
}

/** A set in one theme, ready to draw: its manifest, its eyes' frames and its decoded pictures. */
class PlateSet(
    val manifest: PlateManifest,
    val frames: EyeFrames,
    /** The room, or null when the set has none (the tile stands on nothing). */
    val plate: ImageBitmap?,
    /** His layer, or null when he is baked into the room. */
    val him: ImageBitmap?,
)

object CrosstopherPlates {
    private const val ROOT = "crosstopher"
    private val cache = ConcurrentHashMap<String, SoftReference<PlateSet>>()

    /** A bundled set by name in one theme, decoded once; null when it is not bundled or does not
     *  load, which the view draws as nothing rather than eyes floating on nothing. Blocking: call it
     *  off the main thread. */
    fun load(context: Context, name: String, dark: Boolean): PlateSet? {
        val key = "$name/${if (dark) "dark" else "light"}"
        cache[key]?.get()?.let { return it }
        val assets = context.applicationContext.assets
        val set = runCatching {
            val manifest = PlateManifest.parse(assets.open("$ROOT/$name/manifest.json").bufferedReader().use { it.readText() })
            val files = manifest.files(dark)
            fun image(file: String?): ImageBitmap? = file?.let { f ->
                assets.open("$ROOT/$name/$f").use { s ->
                    BitmapFactory.decodeStream(s, null, BitmapFactory.Options().apply { inPreferredConfig = Bitmap.Config.ARGB_8888 })
                }?.asImageBitmap()
            }
            val plate = image(files.plate)
            val him = image(files.him)
            // A set that names a picture that did not decode is not drawn at all.
            if ((files.plate != null && plate == null) || (files.him != null && him == null)) return null
            PlateSet(manifest, CrosstopherCamera.frames(manifest.geometry), plate, him)
        }.onFailure { android.util.Log.w("Crosstopher", "plate set $name did not load: $it") }
            .getOrNull() ?: return null
        cache[key] = SoftReference(set)
        return set
    }
}
