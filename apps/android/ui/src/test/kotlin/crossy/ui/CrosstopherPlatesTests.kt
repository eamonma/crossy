package crossy.ui

import crossy.design.crosstopher.CrosstopherCamera
import crossy.design.crosstopher.PlateGeometry
import crossy.design.crosstopher.RoomLamp
import crossy.design.crosstopher.WelcomeWake
import crossy.store.SyncState
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.double
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.jupiter.api.Assertions.assertArrayEquals
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.io.File

// The plate sets Android bundles are the web's own files, byte for byte, so his room and body never
// drift from what the web and iOS draw; the Welcome band's shape is the bundled plate's; and every
// connection state the store has maps onto a lamp state the vectors know.

class CrosstopherPlatesTests {
    private val assets = File("src/main/assets/crosstopher")
    private val web: File by lazy {
        var d: File? = File(System.getProperty("user.dir") ?: ".").absoluteFile
        while (d != null) {
            val candidate = File(d, "apps/web/src/crosstopher/plates")
            if (candidate.isDirectory) return@lazy candidate
            d = d.parentFile
        }
        error("could not locate apps/web/src/crosstopher/plates")
    }

    @Test
    fun everyBundledPlateFileIsTheWebsOwn_byteForByte() {
        var count = 0
        for (set in assets.listFiles()!!.sortedBy { it.name }) {
            for (file in set.listFiles()!!.sortedBy { it.name }) {
                val theirs = File(web, "${set.name}/${file.name}")
                assertTrue(theirs.isFile, "${set.name}/${file.name} is not one of the web's files")
                assertArrayEquals(theirs.readBytes(), file.readBytes(), "${set.name}/${file.name} drifted from the web's")
                count += 1
            }
        }
        assertTrue(count >= 6)
    }

    @Test
    fun theBundledSetsCarryWhatTheyDraw_inBothThemes() {
        for ((set, keys) in mapOf("scene-wide" to listOf("plate"), "tile" to listOf("him"))) {
            val files = Json.parseToJsonElement(File(assets, "$set/manifest.json").readText()).jsonObject.getValue("files").jsonObject
            for (theme in listOf("light", "dark")) {
                for (key in keys) {
                    val name = files.getValue(theme).jsonObject.getValue(key).jsonPrimitive.content
                    assertTrue(File(assets, "$set/$name").isFile, "$set $theme $key: $name is bundled")
                }
            }
        }
    }

    @Test
    fun welcomesBandIsThePlatesOwnShape_andHisEyesLandOnIt() {
        val m = Json.parseToJsonElement(File(assets, "${WelcomeWake.PLATE_SET}/manifest.json").readText()).jsonObject
        val size = m.getValue("size").jsonArray.map { it.jsonPrimitive.double }
        assertEquals(size[0] / size[1], WelcomeWake.PLATE_ASPECT, 1e-12)
        // The camera puts his eyes on the plate, left of centre, the gold to their right.
        val cam = m.getValue("camera").jsonObject
        val pose = m.getValue("pose").jsonObject
        val frames = CrosstopherCamera.frames(
            PlateGeometry(
                width = size[0],
                height = size[1],
                camera = PlateGeometry.Camera(
                    lens = cam.getValue("lens").jsonPrimitive.double,
                    frame = cam.getValue("frame").jsonPrimitive.double,
                    camEl = cam.getValue("cam_el").jsonPrimitive.double,
                    camAz = cam.getValue("cam_az").jsonPrimitive.double,
                ),
                pose = PlateGeometry.Pose(
                    bx = pose.getValue("bx").jsonPrimitive.double,
                    bz = pose.getValue("bz").jsonPrimitive.double,
                    roll = pose.getValue("roll").jsonPrimitive.double,
                ),
            ),
        )
        assertTrue(frames.centre.x in 0.2..0.5, "his eyes sit left of centre: ${frames.centre}")
        assertTrue(frames.centre.y in 0.2..0.8, "and within the plate's height: ${frames.centre}")
    }

    @Test
    fun everyStoreSyncStateHasALampTwin() {
        for (sync in SyncState.entries) assertEquals(sync.wire, sync.lampSync().wire)
        assertEquals(RoomLamp.Sync.RECONNECTING, SyncState.RECONNECTING.lampSync())
    }
}
