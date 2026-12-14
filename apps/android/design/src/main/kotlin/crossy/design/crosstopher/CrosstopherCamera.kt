// Where his eyes sit on a plate: the scene's own camera and his pose, as scene.py builds them, so an
// eye drawn on screen lands where the render would have cut it. The Kotlin twin of
// apps/web/src/crosstopher/camera.ts and the iOS CrosstopherCamera.swift, held to
// vectors/crosstopher/frames.json. A plate set carries its camera as data (its manifest.json, beside
// its pictures; docs/design/crosstopher/web/README.md), so a new crop is a new folder, never a change
// here.
//
// Each eye comes back as an affine frame on the plate: its centre `o` and where one body unit along
// his face's x and z goes (`ex`, `ez`), all as fractions of the plate's width and height. Pure.

package crossy.design.crosstopher

import kotlin.math.cos
import kotlin.math.sin
import kotlin.math.sqrt

/** One eye's frame on a plate, in plate fractions (x right, y down). */
data class EyeFrame(val o: Vec2, val ex: Vec2, val ez: Vec2) {
    /** A point on the eye's face (body units, the eye's centre at the origin) on the plate. */
    fun onPlate(x: Double, z: Double): Vec2 = o + ex * x + ez * z
}

data class EyeFrames(
    val L: EyeFrame,
    val R: EyeFrame,
    /** Between his eyes, on the plate: what he looks out from. */
    val centre: Vec2,
    /** His face's width as a share of the plate's width: how far is "far" for his gaze. */
    val span: Double,
) {
    operator fun get(side: CrosstopherSide): EyeFrame = if (side == CrosstopherSide.L) L else R
}

/** What the camera reads off a plate set's manifest: the render's size, camera, pose and eye
 *  placement. Absent fields take scene.py's defaults. */
data class PlateGeometry(
    /** The plate's pixel size as rendered. */
    val width: Double,
    val height: Double,
    val camera: Camera,
    val pose: Pose? = null,
    val eyes: Eyes? = null,
) {
    data class Camera(
        val lens: Double,
        val frame: Double,
        val camEl: Double? = null,
        val camAz: Double? = null,
        val aimX: Double? = null,
        val aimY: Double? = null,
        val aimZ: Double? = null,
        val camRoll: Double? = null,
    )

    data class Pose(
        val bx: Double? = null,
        val by: Double? = null,
        val bz: Double? = null,
        val roll: Double? = null,
        val yaw: Double? = null,
        val pitch: Double? = null,
    )

    data class Eyes(
        val eyeX: Double? = null,
        val eyeZ: Double? = null,
        val eyeGap: Double? = null,
        val faceY: Double? = null,
    )
}

object CrosstopherCamera {
    /** His crowned front face, y in body units (scene.py: c = 0.3 plus the crown). */
    private const val FACE_Y = -(0.3 + 0.045)

    /** His lean when a pose names none (scene.py's default). */
    private const val SCENE_ROLL = -4.0

    /** His half width, body units (the shipped `a`). */
    const val HALF_WIDTH = 0.66

    private data class V3(val x: Double, val y: Double, val z: Double) {
        operator fun plus(o: V3) = V3(x + o.x, y + o.y, z + o.z)
        operator fun minus(o: V3) = V3(x - o.x, y - o.y, z - o.z)
        operator fun times(k: Double) = V3(x * k, y * k, z * k)
        operator fun unaryMinus() = V3(-x, -y, -z)
        infix fun dot(o: V3) = x * o.x + y * o.y + z * o.z
        infix fun cross(o: V3) = V3(y * o.z - z * o.y, z * o.x - x * o.z, x * o.y - y * o.x)
        fun normalized(): V3 = this * (1 / sqrt(this dot this))
    }

    /** A point on his body (body units) to a point on the plate (fractions), as scene.py's camera (a
     *  36 mm sensor fitted horizontally, aimed at `aim`, rolled about its view) sees it. */
    private fun projector(m: PlateGeometry): (Double, Double, Double) -> Vec2 {
        val w = m.width
        val h = m.height
        val c = m.camera
        val p = m.pose ?: PlateGeometry.Pose()
        val dist = c.frame / 2 * (c.lens / 18)
        val el = CrosstopherRig.rad(c.camEl ?: 0.0)
        val az = CrosstopherRig.rad(c.camAz ?: 0.0)
        val tgt = V3(c.aimX ?: 0.0, c.aimY ?: 0.0, c.aimZ ?: 0.0)
        val cam = V3(
            tgt.x + dist * sin(az) * cos(el),
            tgt.y - dist * cos(az) * cos(el),
            tgt.z + dist * sin(el),
        )
        val f = (tgt - cam).normalized()
        val r0 = (f cross V3(0.0, 0.0, 1.0)).normalized()
        val u0 = r0 cross f
        // cam_roll turns the camera about its own view axis.
        val k = CrosstopherRig.rad(c.camRoll ?: 0.0)
        val r = r0 * cos(k) + u0 * sin(k)
        val u = -r0 * sin(k) + u0 * cos(k)
        val focal = w / 2 / (18 / c.lens)
        val roll = CrosstopherRig.rad(p.roll ?: SCENE_ROLL)
        val yaw = CrosstopherRig.rad(p.yaw ?: 0.0)
        val pitch = CrosstopherRig.rad(p.pitch ?: 0.0)
        val cr = cos(roll)
        val sr = sin(roll)
        val cy = cos(yaw)
        val sy = sin(yaw)
        val cp = cos(pitch)
        val sp = sin(pitch)
        val b = V3(p.bx ?: 0.0, p.by ?: 0.0, p.bz ?: 0.0)
        return { x, y, z ->
            // scene.py: T @ Rot(roll, Y) @ Rot(yaw, Z) @ Rot(pitch, X)
            val y1 = y * cp - z * sp
            val z1 = y * sp + z * cp
            val x2 = x * cy - y1 * sy
            val y2 = x * sy + y1 * cy
            val x3 = x2 * cr + z1 * sr
            val z3 = -x2 * sr + z1 * cr
            val d = b + V3(x3, y2, z3) - cam
            val depth = d dot f
            Vec2(
                (w / 2 + focal * (d dot r) / depth) / w,
                (h / 2 - focal * (d dot u) / depth) / h,
            )
        }
    }

    /** His eyes' frames on a plate set. */
    fun frames(m: PlateGeometry): EyeFrames {
        val project = projector(m)
        val ex0 = m.eyes?.eyeX ?: CrosstopherEyes.X
        val ez0 = m.eyes?.eyeZ ?: CrosstopherEyes.Z
        val gap = m.eyes?.eyeGap ?: CrosstopherEyes.GAP
        val fy = m.eyes?.faceY ?: FACE_Y
        fun one(s: Double): EyeFrame {
            val x = ex0 + s * gap / 2
            val k = 0.2
            val o = project(x, fy, ez0)
            val ex = project(x + k, fy, ez0)
            val ez = project(x, fy, ez0 + k)
            return EyeFrame(o = o, ex = (ex - o) / k, ez = (ez - o) / k)
        }
        val left = project(-HALF_WIDTH, fy, ez0)
        val right = project(HALF_WIDTH, fy, ez0)
        val dx = right.x - left.x
        val dy = (right.y - left.y) * (m.height / m.width)
        return EyeFrames(
            L = one(-1.0),
            R = one(1.0),
            centre = project(ex0, fy, ez0),
            span = sqrt(dx * dx + dy * dy),
        )
    }

    /** A flat face: no camera, his face square on and filling the box. One body unit is half the box
     *  over his half width. */
    val flat: EyeFrames = run {
        val k = 0.5 / HALF_WIDTH
        fun one(s: Double) = EyeFrame(
            o = Vec2(0.5 + s * CrosstopherEyes.GAP / 2 * k, 0.5 - 0.1 * k),
            ex = Vec2(k, 0.0),
            ez = Vec2(0.0, -k),
        )
        EyeFrames(L = one(-1.0), R = one(1.0), centre = Vec2(0.5, 0.5 - 0.1 * k), span = 1.0)
    }
}
