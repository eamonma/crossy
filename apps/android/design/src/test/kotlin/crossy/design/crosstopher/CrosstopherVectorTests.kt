package crossy.design.crosstopher

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.boolean
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.double
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.DynamicTest
import org.junit.jupiter.api.DynamicTest.dynamicTest
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.TestFactory
import java.io.File
import kotlin.math.abs

// The Kotlin runner for vectors/crosstopher (its README is the format): every case executes against
// CrosstopherRig, CrosstopherCamera, FinishWakeChooser and RoomLamp, and its `then` must match in
// every key, numbers within 1e-9. Discovery is strict: a file this runner does not know fails, so a
// new family cannot land unrun. The web (apps/web/src/crosstopher/vectors.test.ts) and iOS
// (CrosstopherVectorTests.swift) run the same files, so the three draw him the same way by test.
// Each case is its own dynamic test, named from the case.

class CrosstopherVectorTests {
    @Test
    fun holdsExactlyTheFamiliesThisRunnerKnows() {
        val names = dir.listFiles()!!.map { it.name }.sorted()
        assertEquals(((FAMILIES + PENDING).map { "$it.json" } + "README.md").sorted(), names)
    }

    /** Known, not yet executed: each must still parse as named cases (README: touch families). */
    @Test
    fun pendingFamiliesAreWellFormed() {
        for (family in PENDING) cases(family)
    }

    @TestFactory
    fun frames(): List<DynamicTest> = run("frames") { c ->
        framesJson(plate(c.obj("given")["plate"]!!))
    }

    @TestFactory
    fun eyes(): List<DynamicTest> = run("eyes") { c ->
        val given = c.obj("given")
        val frames = plate(given["plate"]!!)
        val expression = expr(given["expression"])
        val gaze = vec(given["gaze"])
        val blink = given.getValue("blink").jsonPrimitive.double
        CrosstopherSide.entries.associate { side ->
            val state = CrosstopherRig.aimedTarget(expression, side, gaze)
            side.name to eyeJson(frames[side], side, state, blink)
        }
    }

    @TestFactory
    fun blink(): List<DynamicTest> = run("blink") { c ->
        mapOf("amount" to CrosstopherRig.blinkAt(c.obj("when").getValue("t").jsonPrimitive.double))
    }

    @TestFactory
    fun ease(): List<DynamicTest> = run("ease") { c ->
        val given = c.obj("given")
        val w = c.obj("when")
        val side = CrosstopherSide.valueOf(given.getValue("side").jsonPrimitive.content)
        val gaze = vec(given["gaze"])
        val timing = given.getValue("timing").jsonObject
        var cur = CrosstopherRig.aimedTarget(expr(given["from"]), side, gaze)
        val target = CrosstopherRig.aimedTarget(expr(given["to"]), side, gaze)
        repeat(w.getValue("frames").jsonPrimitive.int) {
            cur = CrosstopherRig.stepEye(
                cur,
                target,
                dtMs = w.getValue("dtMs").jsonPrimitive.double,
                timing = CrosstopherRig.Timing(
                    saccadeMs = timing.getValue("saccadeMs").jsonPrimitive.double,
                    lidsMs = timing.getValue("lidsMs").jsonPrimitive.double,
                ),
                reduce = w.getValue("reduce").jsonPrimitive.boolean,
            )
        }
        mapOf("state" to stateJson(cur))
    }

    @TestFactory
    fun gazeToward(): List<DynamicTest> = run("gaze-toward") { c ->
        val w = c.obj("when")
        val g = CrosstopherRig.gazeToward(
            dx = w.getValue("dx").jsonPrimitive.double,
            dy = w.getValue("dy").jsonPrimitive.double,
            reach = w.getValue("reach").jsonPrimitive.double,
        )
        mapOf("gaze" to listOf(g.x, g.y))
    }

    /** INV-3: the wake fires only on the live completion edge with a finishing square. */
    @TestFactory
    fun finishWake_INV3(): List<DynamicTest> = run("finish-wake") { c ->
        val given = c.obj("given")
        val w = c.obj("when")
        val finalCell = w.getValue("finalCell").let { if (it is JsonNull) null else it.jsonPrimitive.int }
        val wake = FinishWakeChooser.wake(
            bloom = w.getValue("bloom").jsonPrimitive.boolean,
            finalCell = finalCell,
            reduce = w.getValue("reduce").jsonPrimitive.boolean,
            cols = given.getValue("cols").jsonPrimitive.int,
            blocks = given.getValue("blocks").jsonArray.map { it.jsonPrimitive.int }.toSet(),
        )
        mapOf(
            "wake" to wake?.let {
                mapOf("block" to it.block, "cell" to it.cell, "gaze" to listOf(it.gaze.x, it.gaze.y))
            },
        )
    }

    /** Both board wakes' beats: the finish wake's, and the milestone glance's. */
    @TestFactory
    fun wakeBeats(): List<DynamicTest> = run("wake-beats") { c ->
        val kind = WakeKind.valueOf(c.obj("given").getValue("kind").jsonPrimitive.content.uppercase())
        val t = c.obj("when").getValue("t").jsonPrimitive.double / 1000
        val phase = FinishWakeBeats.phase(t, kind)
        mapOf(
            "phase" to phase.name.lowercase(),
            "expression" to FinishWakeBeats.expression(phase).wire,
            "lifted" to FinishWakeBeats.lifted(t, kind),
            "done" to (t >= FinishWakeBeats.duration(kind)),
        )
    }

    @TestFactory
    fun milestoneWake(): List<DynamicTest> = run("milestone-wake") { c ->
        val given = c.obj("given")
        val watch = MilestoneWatch(
            cols = given.getValue("cols").jsonPrimitive.int,
            rows = given.getValue("rows").jsonPrimitive.int,
            blocks = given.getValue("blocks").jsonArray.map { it.jsonPrimitive.int }.toSet(),
            spent = given.getValue("spent").jsonArray.map { it.jsonPrimitive.double }.toSet(),
        )
        watch.reseed(given.getValue("filled").jsonArray.map { it.jsonPrimitive.int }.toSet())
        val whenSteps = c.obj("when")
        val reduce = whenSteps.getValue("reduce").jsonPrimitive.boolean
        val beats = whenSteps.getValue("steps").jsonArray.mapIndexedNotNull { index, step ->
            val event = step.jsonObject
            val glance = watch.step(
                event.getValue("cell").jsonPrimitive.int,
                event.getValue("filled").jsonPrimitive.boolean,
                reduce,
            ) ?: return@mapIndexedNotNull null
            mapOf(
                "step" to index,
                "milestone" to glance.milestone,
                "block" to glance.block,
                "word" to mapOf("direction" to glance.word.direction.name.lowercase(), "cells" to glance.word.cells),
                "gaze" to listOf(glance.gaze.x, glance.gaze.y),
            )
        }
        mapOf("beats" to beats)
    }

    @TestFactory
    fun lampFold(): List<DynamicTest> = run("lamp-fold") { c ->
        var seen = false
        val lamps = c.obj("when").getValue("syncs").jsonArray.map { raw ->
            val s = sync(raw.jsonPrimitive.content)
            seen = RoomLamp.observe(seen, s)
            RoomLamp.lamp(seen, s).wire
        }
        mapOf("lamps" to lamps)
    }

    @TestFactory
    fun roomLamp(): List<DynamicTest> = run("room-lamp") { c ->
        val grace = c.obj("given").getValue("graceMs").jsonPrimitive.double
        val lamp = RoomLamp(graceMs = grace)
        var ms = 0.0
        var last = RoomLamp.State.LIT
        val notified = mutableListOf<String>()
        val lamps = mutableListOf<String>()
        for (step in c.getValue("when").jsonArray.map { it.jsonObject }) {
            when {
                step["sync"] != null -> lamp.feed(sync(step.getValue("sync").jsonPrimitive.content), ms)
                step["advanceMs"] != null -> ms += step.getValue("advanceMs").jsonPrimitive.double
                step["leave"]?.jsonPrimitive?.booleanOrNull == true -> lamp.leave()
                else -> throw AssertionError("room-lamp: unknown step $step")
            }
            val state = lamp.state(ms)
            if (state != last) notified += state.wire
            last = state
            lamps += state.wire
        }
        mapOf("lamps" to lamps, "notified" to notified)
    }

    // MARK: - Running

    private fun run(family: String, evaluate: (JsonObject) -> Any?): List<DynamicTest> {
        val cases = cases(family)
        return cases.map { c ->
            val name = c.getValue("name").jsonPrimitive.content
            dynamicTest("$family: $name") {
                val want = c["then"] ?: throw AssertionError("$family: $name has no then")
                match(evaluate(c), want, "$family: $name: then")
            }
        }
    }

    private fun cases(family: String): List<JsonObject> {
        val parsed = Json.parseToJsonElement(File(dir, "$family.json").readText())
        val array = parsed as? JsonArray ?: throw AssertionError("$family.json must be a JSON array")
        assertTrue(array.isNotEmpty(), "$family.json carries cases")
        val cases = array.map { it.jsonObject }
        val names = cases.map { it.getValue("name").jsonPrimitive.content }
        assertEquals(names.size, names.toSet().size, "$family: names are unique")
        return cases
    }

    private fun match(got: Any?, want: JsonElement, path: String) {
        when {
            want is JsonNull -> assertTrue(got == null, "$path: want null, got $got")
            want is JsonPrimitive && want.isString -> assertEquals(want.content, got, path)
            want is JsonPrimitive && want.booleanOrNull != null -> assertEquals(want.boolean, got, path)
            want is JsonPrimitive -> {
                val w = want.doubleOrNull ?: throw AssertionError("$path: unreadable $want")
                val g = (got as? Number)?.toDouble() ?: throw AssertionError("$path: want $w, got $got")
                assertTrue(abs(g - w) <= TOLERANCE, "$path: $g vs $w")
            }
            want is JsonArray -> {
                val g = got as? List<*> ?: throw AssertionError("$path: want an array, got $got")
                assertEquals(want.size, g.size, "$path.size")
                want.forEachIndexed { i, w -> match(g[i], w, "$path[$i]") }
            }
            want is JsonObject -> {
                val g = got as? Map<*, *> ?: throw AssertionError("$path: want an object, got $got")
                assertEquals(want.keys.sorted(), g.keys.map { it as String }.sorted(), "$path keys")
                for ((k, w) in want) match(g[k], w, "$path.$k")
            }
        }
    }

    // MARK: - Reading and writing the shapes

    private fun JsonObject.obj(key: String): JsonObject = getValue(key).jsonObject

    private fun plate(raw: JsonElement): EyeFrames {
        if (raw is JsonPrimitive && raw.isString && raw.content == "flat") return CrosstopherCamera.flat
        val o = raw.jsonObject
        fun num(obj: JsonObject?, k: String): Double? = obj?.get(k)?.jsonPrimitive?.doubleOrNull
        val size = o.getValue("size").jsonArray.map { it.jsonPrimitive.double }
        val cam = o.getValue("camera").jsonObject
        val pose = o["pose"]?.jsonObject
        val eyes = o["eyes"]?.jsonObject
        return CrosstopherCamera.frames(
            PlateGeometry(
                width = size[0],
                height = size[1],
                camera = PlateGeometry.Camera(
                    lens = cam.getValue("lens").jsonPrimitive.double,
                    frame = cam.getValue("frame").jsonPrimitive.double,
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
        )
    }

    private fun expr(raw: JsonElement?): CrosstopherExpression {
        val name = raw?.jsonPrimitive?.content ?: throw AssertionError("no expression")
        return CrosstopherExpression.fromWire(name) ?: throw AssertionError("unknown expression $name")
    }

    private fun vec(raw: JsonElement?): Vec2? {
        if (raw == null || raw is JsonNull) return null
        val a = raw.jsonArray.map { it.jsonPrimitive.double }
        return Vec2(a[0], a[1])
    }

    private fun sync(raw: String): RoomLamp.Sync =
        RoomLamp.Sync.fromWire(raw) ?: throw AssertionError("unknown sync state $raw")

    private fun pt(p: Vec2): List<Double> = listOf(p.x, p.y)

    private fun framesJson(f: EyeFrames): Map<String, Any?> {
        fun one(e: EyeFrame) = mapOf("o" to pt(e.o), "ex" to pt(e.ex), "ez" to pt(e.ez))
        return mapOf("L" to one(f.L), "R" to one(f.R), "centre" to pt(f.centre), "span" to f.span)
    }

    private fun stateJson(s: EyeState): Map<String, Any?> = mapOf(
        "gx" to s.gx, "gz" to s.gz, "pr" to s.pr, "eh" to s.eh, "rk" to s.rk, "lid" to s.lid,
        "lo" to s.lo, "tilt" to s.tilt, "hl" to s.hl, "hl2" to s.hl2, "hlr" to s.hlr,
        "shut" to s.shut, "bend" to s.bend,
    )

    private fun eyeJson(f: EyeFrame, side: CrosstopherSide, state: EyeState, blink: Double): Map<String, Any?> {
        val g = CrosstopherRig.eyeShape(state, side, blink)
        val c = g.closed
        val xs = listOf(-g.hw, 0.0, g.hw)
        return mapOf(
            "state" to stateJson(state),
            "shape" to mapOf(
                "r" to g.r, "hw" to g.hw, "hh" to g.hh, "zTop" to g.zTop, "zBot" to g.zBot,
                "slope" to g.slope, "aperture" to g.aperture, "inlay" to g.inlay,
                "pupil" to mapOf("x" to g.pupil.x, "z" to g.pupil.z, "r" to g.pupil.r),
                "catchlights" to g.catchlights.map {
                    mapOf("x" to it.x, "z" to it.z, "r" to it.r, "alpha" to it.alpha)
                },
                "closed" to mapOf(
                    "alpha" to c.alpha, "stroke" to c.stroke, "halfWidth" to c.halfWidth,
                    "zEnd" to c.zEnd, "sag" to c.sag,
                    "circle" to c.circle?.let { mapOf("cz" to it.cz, "R" to it.r, "half" to it.half) },
                ),
            ),
            "plate" to mapOf(
                "upperLid" to xs.map { pt(f.onPlate(it, g.zTop + it * g.slope)) },
                "lowerLid" to xs.map { pt(f.onPlate(it, g.zBot)) },
                "pupil" to pt(f.onPlate(g.pupil.x, g.pupil.z)),
                "catchlights" to g.catchlights.map { pt(f.onPlate(it.x, it.z)) },
                "closed" to CrosstopherRig.closedPoints(c, n = 4).map { pt(f.onPlate(it.x, it.y)) },
            ),
        )
    }

    companion object {
        const val TOLERANCE = 1e-9

        val FAMILIES = listOf(
            "frames", "eyes", "blink", "ease", "gaze-toward", "finish-wake", "wake-beats", "lamp-fold",
            "room-lamp", "milestone-wake",
        )

        /**
         * Families this runner knows but does not execute yet: Crosstopher on touch.
         */
        val PENDING = listOf(
            "touch-follow", "touch-poke", "touch-tilt", "touch-tilt-filter",
        )

        /** vectors/crosstopher, found by walking up from the test's working directory. */
        val dir: File by lazy {
            var d: File? = File(System.getProperty("user.dir")).absoluteFile
            while (d != null) {
                val candidate = File(d, "vectors/crosstopher")
                if (candidate.isDirectory) return@lazy candidate
                d = d.parentFile
            }
            error("could not locate vectors/crosstopher from ${System.getProperty("user.dir")}")
        }
    }
}
