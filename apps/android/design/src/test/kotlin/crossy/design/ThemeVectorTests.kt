// The Android runner for vectors/themes (its README is the format and the recipe). It reads
// themes.json and floors.json off disk and holds Android to them three ways:
//
// - every theme Android carries (Theme.all) matches the vector's `native` block role by role, in each
//   mode it offers, through the property each role names;
// - the vector and Android carry the same theme ids, offer the same modes (`modes`, absent = both) and
//   hide the same themes (`hidden`), so a theme added in one place and not the other is red, and each
//   theme's name is a generated settings string;
// - every floor whose `on` names `native` runs over every theme, in the modes it names that the theme
//   offers.
//
// It lives in :design, which CI runs, so every operand is read from here: `$primary` is AnalysisGold
// (what :ui's AnalysisPalette.gold paints) and `$coat` uses MarkCoats.TINT_TEAMMATE (BoardMarkStyle.TINT
// in :ui); :ui's ThemeOperandsTests pins that wiring. Strict like CrosstopherVectorTests: a metric,
// operand, role, floor key or native property this runner does not know fails, so a vector change
// cannot land unrun. The metrics are restated here from the README; colours are 8-bit sRGB, a coat
// composites in sRGB and rounds each channel.

package crossy.design

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.double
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
import javax.xml.parsers.DocumentBuilderFactory
import kotlin.math.cbrt
import kotlin.math.pow
import kotlin.math.sqrt

class ThemeVectorTests {

    /** One theme in one mode: what a floor runs on. */
    private data class Ground(val theme: Theme, val isDark: Boolean) {
        val look: ThemeLook get() = theme.look(isDark)
        fun roster(identity: IdentityColor): RGBColor = if (isDark) identity.darkGround else identity.lightGround
        override fun toString() = theme.id + if (isDark) "/dark" else "/light"
    }

    /** Every theme in each mode it offers: what the pins and the floors walk. */
    private val grounds: List<Ground> =
        Theme.all.flatMap { theme -> listOf(false, true).filter(theme::offers).map { Ground(theme, it) } }

    // The theme set

    @Test
    fun androidCarriesExactlyTheVectorsThemes_ID6() {
        val vectorIds = vectorThemes.map { it.string("id") }
        val androidIds = Theme.all.map { it.id }
        assertEquals(
            vectorIds.sorted(),
            androidIds.sorted(),
            "vectors/themes and Theme.all must carry the same ids (README: adding a theme is one entry per place)",
        )
        assertEquals(Theme.studio.id, androidIds.first(), "Studio leads: the default and the kept floors' baseline")
        assertEquals(androidIds.size, androidIds.toSet().size, "theme ids are unique")
    }

    @Test
    fun eachThemeOffersTheVectorsModes_andCarriesABlockForEachAndNoOther_ID6() {
        for (theme in Theme.all) {
            val vector = vectorTheme(theme.id)
            val unknown = vector.keys - THEME_KEYS
            assertTrue(unknown.isEmpty(), "${theme.id}: unknown theme keys $unknown")
            val modes = vector["modes"]?.jsonArray?.map { it.jsonPrimitive.content } ?: listOf("light", "dark")
            for (mode in modes) require(mode == "light" || mode == "dark") { "${theme.id}: unknown mode $mode" }
            assertTrue(modes.isNotEmpty(), "${theme.id}: a theme offers at least one mode")
            for ((mode, isDark) in listOf("light" to false, "dark" to true)) {
                assertEquals(mode in modes, theme.offers(isDark), "${theme.id}: offers $mode")
                assertEquals(mode in modes, mode in vector, "${theme.id}: the vector holds a $mode block exactly when it offers $mode")
            }
        }
        assertTrue(Theme.studio.offers(false) && Theme.studio.offers(true), "Studio offers both: every picker's default")
    }

    @Test
    fun androidHidesExactlyTheVectorsHiddenThemes_ID6() {
        val vectorHidden = vectorThemes.filter { it["hidden"]?.jsonPrimitive?.content == "true" }.map { it.string("id") }.toSet()
        for (entry in vectorThemes) {
            val flag = entry["hidden"] ?: continue
            assertTrue(flag.jsonPrimitive.content == "true" || flag.jsonPrimitive.content == "false", "${entry.string("id")}: hidden is a boolean")
        }
        assertEquals(vectorHidden, Theme.all.filter { it.hidden }.map { it.id }.toSet())
        assertTrue(!Theme.studio.hidden, "Studio is always listed")
    }

    @Test
    fun eachThemesNameIsItsVectorCopyKey_andAGeneratedSettingsString_ID6() {
        val generated = generatedSettingsStrings()
        for (theme in Theme.all) {
            val vector = vectorTheme(theme.id)
            assertEquals(vector.string("name"), theme.nameKey, "${theme.id}: copy key")
            assertEquals("settings.appearance.${theme.id}", theme.nameKey, "${theme.id}: README's key shape")
            val resource = snake(theme.nameKey)
            assertTrue(resource in generated, "${theme.id}: $resource is not in copy_settings.xml")
        }
    }

    // Pinned to the vector, role by role

    @TestFactory
    fun everyThemeMatchesItsNativeColumn_ID6(): List<DynamicTest> = grounds.map { ground ->
        dynamicTest("$ground") {
            val block = vectorTheme(ground.theme.id).obj(mode(ground)).obj("native")
            val seen = mutableSetOf<String>()
            for ((section, roles) in block) {
                for ((role, value) in roles.jsonObject) {
                    val name = "$section.$role"
                    seen += name
                    val property = nativeProperty(name)
                    assertEquals(hex(value.jsonPrimitive.content), resolve(property, ground.look), "$ground $name ($property)")
                }
            }
            assertEquals(nativeRoles, seen, "$ground: the native block carries exactly the native roles")
        }
    }

    /** What the vector does not hold but README pins: no theme moves ink, and Android's surface block
     *  (GroundTokens.block, which the vector has no role for) follows the silhouette's. */
    @Test
    fun inkStaysAndTheSurfaceBlockFollowsTheSilhouette_ID6() {
        for (ground in grounds) {
            val look = ground.look
            val studio = Theme.studio.look(ground.isDark)
            assertEquals(studio.ground.ink, look.ground.ink, "$ground: ink never moves with a theme")
            assertEquals(look.silhouette.block, look.ground.block, "$ground: GroundTokens.block")
            assertEquals(studio.silhouette.terminalOpacity, look.silhouette.terminalOpacity, "$ground: the done dim")
        }
    }

    // The floors

    @Test
    fun floorsUseOnlyMetricsThisRunnerKnows() {
        val declared = floorsJson.getValue("metrics").jsonArray.map { it.jsonPrimitive.content }.toSet()
        assertEquals(METRICS, declared)
        val operands = floorsJson.getValue("operands").jsonObject.keys
        assertEquals(KNOWN_OPERANDS, operands)
    }

    @TestFactory
    fun everyNativeFloorHoldsOnEveryTheme_ID6_ID8(): List<DynamicTest> {
        val tests = mutableListOf<DynamicTest>()
        for (floor in floors) {
            val unknown = floor.keys - FLOOR_KEYS
            require(unknown.isEmpty()) { "${floor.string("id")}: unknown floor keys $unknown" }
            val on = floor.getValue("on").jsonObject
            for (client in on.keys) require(client in CLIENTS) { "${floor.string("id")}: unknown client $client" }
            val modes = on["native"]?.jsonArray?.map { it.jsonPrimitive.content } ?: continue
            for (mode in modes) require(mode == "light" || mode == "dark") { "${floor.string("id")}: unknown mode $mode" }
            for (theme in Theme.all) {
                for (mode in modes) {
                    if (!theme.offers(mode == "dark")) continue
                    val ground = Ground(theme, isDark = mode == "dark")
                    tests += dynamicTest("${floor.string("id")} $ground") { runFloor(floor, ground) }
                }
            }
        }
        return tests
    }

    private fun runFloor(floor: JsonObject, ground: Ground) {
        val id = floor.string("id")
        val metric = floor.string("metric")
        val studio = Ground(Theme.studio, ground.isDark)
        val aNames = names(floor["a"])
        val bNames = names(floor["b"])
        when (metric) {
            "contrast" -> {
                val min = floor.number("min")
                val max = floor["max"]?.jsonPrimitive?.double
                for ((a, b) in pairs(aNames, bNames, ground)) {
                    val ratio = a.contrast(b)
                    assertTrue(ratio >= min, "$id $ground: ${a.hexString} on ${b.hexString} is $ratio, under $min")
                    if (max != null) assertTrue(ratio <= max, "$id $ground: ${a.hexString} on ${b.hexString} is $ratio, over $max")
                }
            }
            "chroma" -> {
                require(bNames.isEmpty()) { "$id: chroma takes no b" }
                val max = floor.number("max")
                for (name in aNames) {
                    for (a in operand(name, ground, null)) {
                        assertTrue(chroma(a) < max, "$id $ground: $name ${a.hexString} has chroma ${chroma(a)}, at or over $max")
                    }
                }
            }
            "louder" -> for ((a, b) in pairs(aNames, bNames, ground)) {
                assertTrue(chroma(a) > chroma(b), "$id $ground: ${a.hexString} must be louder than ${b.hexString}")
            }
            "distanceKept" -> {
                val min = floor.number("min")
                val here = pairs(aNames, bNames, ground)
                val base = pairs(aNames, bNames, studio)
                for ((i, pair) in here.withIndex()) {
                    val d = distance(pair.first, pair.second)
                    val d0 = distance(base[i].first, base[i].second)
                    assertTrue(
                        d >= min * d0,
                        "$id $ground: ${pair.first.hexString} to ${pair.second.hexString} is $d, under $min x Studio's $d0",
                    )
                }
            }
            "contrastKept" -> {
                val min = floor.number("min")
                val bar = floor.number("floor")
                val here = pairs(aNames, bNames, ground)
                val base = pairs(aNames, bNames, studio)
                for ((i, pair) in here.withIndex()) {
                    val r = pair.first.contrast(pair.second)
                    val r0 = base[i].first.contrast(base[i].second)
                    assertTrue(r >= min * r0, "$id $ground: ${pair.first.hexString} on ${pair.second.hexString} is $r, under $min x Studio's $r0")
                    if (r0 >= bar) assertTrue(r >= bar, "$id $ground: ${pair.first.hexString} clears $bar on Studio but is $r here")
                }
            }
            else -> throw AssertionError("$id: unknown metric $metric")
        }
    }

    /** Every (a, b) pair, in a stable order so a theme lines up with Studio's same pair. A `$coat` on
     *  the a side is coated over each b. */
    private fun pairs(aNames: List<String>, bNames: List<String>, ground: Ground): List<Pair<RGBColor, RGBColor>> {
        require(bNames.isNotEmpty()) { "a pairwise metric needs b" }
        val out = mutableListOf<Pair<RGBColor, RGBColor>>()
        for (bName in bNames) {
            for (b in operand(bName, ground, null)) {
                for (aName in aNames) {
                    for (a in operand(aName, ground, b)) out += a to b
                }
            }
        }
        return out
    }

    /** A role or an operand's values on [ground]. [over] is the b a `$coat` lands on. */
    private fun operand(name: String, ground: Ground, over: RGBColor?): List<RGBColor> = when (name) {
        "\$ink" -> listOf(ground.look.ground.ink)
        "\$roster" -> IdentityRoster.colors.map { ground.roster(it) }
        "\$coat" -> {
            val paper = requireNotNull(over) { "\$coat needs a b to land on" }
            val alpha = MarkCoats.TINT_TEAMMATE.toDouble()
            IdentityRoster.colors.map { paper.mixed(ground.roster(it), alpha) }
        }
        "\$primary" -> listOf(AnalysisGold.line(ground.isDark))
        "\$cursor" -> throw AssertionError("\$cursor: native has no cursor operand (your cursor is your colour)")
        else -> {
            require(!name.startsWith("$")) { "unknown operand $name" }
            listOf(resolve(nativeProperty(name), ground.look))
        }
    }

    // Reading the vector

    private fun mode(ground: Ground) = if (ground.isDark) "dark" else "light"

    private fun vectorTheme(id: String): JsonObject =
        vectorThemes.firstOrNull { it.string("id") == id } ?: throw AssertionError("vectors/themes has no theme $id")

    /** The native property a role names (`GroundTokens.canvas`), failing on a role with none. */
    private fun nativeProperty(role: String): String {
        val entry = roles[role] ?: throw AssertionError("unknown role $role")
        return entry["native"]?.jsonPrimitive?.content ?: throw AssertionError("role $role has no native property")
    }

    private fun names(element: JsonElement?): List<String> = when (element) {
        null -> emptyList()
        is JsonArray -> element.map { it.jsonPrimitive.content }
        is JsonPrimitive -> listOf(element.content)
        else -> throw AssertionError("an operand is a name or a list of names: $element")
    }

    private fun JsonObject.string(key: String): String = getValue(key).jsonPrimitive.content

    private fun JsonObject.obj(key: String): JsonObject = getValue(key).jsonObject

    private fun JsonObject.number(key: String): Double =
        (this[key] ?: throw AssertionError("${this["id"]}: missing $key")).jsonPrimitive.double

    /** :ui's generated settings strings, read off disk (a declared input of this task). */
    private fun generatedSettingsStrings(): Set<String> {
        val file = File(dir, "../../apps/android/ui/src/main/res/values/copy_settings.xml")
        val root = DocumentBuilderFactory.newInstance().newDocumentBuilder().parse(file).documentElement
        val strings = root.getElementsByTagName("string")
        return (0 until strings.length).map { (strings.item(it) as org.w3c.dom.Element).getAttribute("name") }.toSet()
    }

    companion object {
        val METRICS = setOf("contrast", "chroma", "louder", "distanceKept", "contrastKept")
        val KNOWN_OPERANDS = setOf("\$ink", "\$roster", "\$coat", "\$cursor", "\$primary")
        val FLOOR_KEYS = setOf("id", "note", "metric", "a", "b", "min", "max", "floor", "on")
        val THEME_KEYS = setOf("id", "name", "modes", "hidden", "light", "dark")
        val CLIENTS = setOf("web", "native")

        /** The native property each role names, read off a ground. */
        fun resolve(property: String, look: ThemeLook): RGBColor = when (property) {
            "GroundTokens.canvas" -> look.ground.canvas
            "GroundTokens.cell" -> look.ground.cell
            "GroundTokens.gridLine" -> look.ground.gridLine
            "GroundTokens.number" -> look.ground.number
            "BoardTokens.cell" -> look.board.cell
            "BoardTokens.block" -> look.board.block
            "BoardTokens.gridLine" -> look.board.gridLine
            "BoardTokens.number" -> look.board.number
            "BoardTokens.check" -> look.board.check
            "BoardTokens.graphite" -> look.board.graphite
            "SilhouetteTokens.open" -> look.silhouette.open
            "SilhouetteTokens.block" -> look.silhouette.block
            "SilhouetteTokens.line" -> look.silhouette.line
            else -> throw AssertionError("unknown native property $property")
        }

        /** A vector `#RRGGBB`, read as a number so case never matters (INV-1). */
        fun hex(value: String): RGBColor {
            require(value.length == 7 && value[0] == '#') { "not #RRGGBB: $value" }
            return RGBColor(value.substring(1).toInt(16))
        }

        /** The generator's resource name for a copy key (packages/copy catalog `snake`): dots and
         *  capitals become underscores, ASCII only (INV-1). */
        fun snake(key: String): String = buildString {
            for (c in key) {
                when (c) {
                    '.' -> append('_')
                    in 'A'..'Z' -> append('_').append((c.code + 32).toChar())
                    else -> append(c)
                }
            }
        }

        // OKLab (Ottosson 2020): linear sRGB to LMS, cube root, to Lab. Chroma is the a-b radius;
        // distance is Euclidean in (L, a, b).
        private fun linear(component: Int): Double {
            val c = component / 255.0
            return if (c <= 0.04045) c / 12.92 else ((c + 0.055) / 1.055).pow(2.4)
        }

        fun oklab(color: RGBColor): DoubleArray {
            val r = linear(color.red)
            val g = linear(color.green)
            val b = linear(color.blue)
            val l = cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
            val m = cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
            val s = cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
            return doubleArrayOf(
                0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
                1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
                0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s,
            )
        }

        fun chroma(color: RGBColor): Double {
            val lab = oklab(color)
            return sqrt(lab[1] * lab[1] + lab[2] * lab[2])
        }

        fun distance(x: RGBColor, y: RGBColor): Double {
            val p = oklab(x)
            val q = oklab(y)
            return sqrt((p[0] - q[0]).pow(2) + (p[1] - q[1]).pow(2) + (p[2] - q[2]).pow(2))
        }

        /** vectors/themes, found by walking up from the test's working directory. */
        private val dir: File by lazy {
            var d: File? = File(System.getProperty("user.dir")).absoluteFile
            while (d != null) {
                val candidate = File(d, "vectors/themes")
                if (candidate.isDirectory) return@lazy candidate
                d = d.parentFile
            }
            error("could not locate vectors/themes from ${System.getProperty("user.dir")}")
        }

        private val themesJson: JsonObject by lazy { Json.parseToJsonElement(File(dir, "themes.json").readText()).jsonObject }
        private val floorsJson: JsonObject by lazy { Json.parseToJsonElement(File(dir, "floors.json").readText()).jsonObject }
        private val vectorThemes: List<JsonObject> by lazy { themesJson.getValue("themes").jsonArray.map { it.jsonObject } }
        private val roles: Map<String, JsonObject> by lazy {
            themesJson.getValue("roles").jsonObject.mapValues { it.value.jsonObject }
        }

        /** Every role with a native property: what each native block must carry. */
        private val nativeRoles: Set<String> by lazy { roles.filterValues { "native" in it }.keys }
        private val floors: List<JsonObject> by lazy { floorsJson.getValue("floors").jsonArray.map { it.jsonObject } }
    }
}
