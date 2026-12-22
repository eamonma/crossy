// Android's Solving registry against the cross-client manifest (vectors/settings/solving.json; its
// README is the format). The registry (crossy.ui.SolvingSettingsRegistry) is Android's own source:
// one entry per setting binding the manifest id to its stored key and its SolvingPrefs field, and
// the Solving page renders from it. This test fails on a missing, extra or misordered setting or
// group, a wrong kind, option list, copy key or default, and on a stored key that is not the one
// the store writes. Defaults are read from NavigationSettingsStore over an empty backend, the same
// resolution an untouched device gets. It lives in :app because the store does.

package crossy.app

import crossy.ui.ChoiceSetting
import crossy.ui.SolvingSettingsRegistry
import crossy.ui.SwitchSetting
import java.io.File
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Test

class SolvingSettingsRegistryTests {
    private class MemoryBackend(
        val flags: MutableMap<String, Boolean> = mutableMapOf(),
        val strings: MutableMap<String, String> = mutableMapOf(),
    ) : NavigationPrefsBackend {
        override fun getBoolean(key: String, default: Boolean): Boolean = flags[key] ?: default
        override fun putBoolean(key: String, value: Boolean) {
            flags[key] = value
        }

        override fun getString(key: String, default: String?): String? = strings[key] ?: default
        override fun putString(key: String, value: String) {
            strings[key] = value
        }
    }

    @Test
    fun groups_areTheManifestsAndroidGroups_inOrder_withTitlesDemosAndFooters_settingsManifest() {
        assertEquals(
            groups.map { listOf(it.str("id"), it.str("title"), it.str("demo"), it.str("footer")) },
            SolvingSettingsRegistry.groups.map { listOf(it.id, it.title.key, it.demo?.id, it.footer?.key) },
        )
    }

    @Test
    fun settings_areTheManifestsAndroidSettings_eachInItsGroupAndOrder_settingsManifest() {
        for (g in groups) {
            val id = g.str("id")
            val want = settings.filter { it.str("group") == id }.sortedBy { it.getValue("order").jsonPrimitive.int }.map { it.str("id") }
            assertEquals(want, SolvingSettingsRegistry.settingsIn(SolvingSettingsRegistry.group(id!!)).map { it.id }, id)
        }
        assertEquals(settings.map { it.str("id") }.sortedBy { it }, SolvingSettingsRegistry.all.map { it.id }.sorted())
    }

    @Test
    fun eachSetting_hasTheManifestsKindCopyKeysAndOptions_settingsManifest() {
        for (m in settings) {
            val id = m.str("id")!!
            val entry = SolvingSettingsRegistry.all.firstOrNull { it.id == id }
            assertNotNull(entry, id)
            val copy = m.getValue("copy").jsonObject.mapValues { it.value.jsonPrimitive.content }
            when (entry) {
                is SwitchSetting -> {
                    assertEquals("switch", m.str("kind"), id)
                    assertEquals(copy, mapOf("title" to entry.title.key, "on" to entry.on.key, "off" to entry.off.key), id)
                }
                is ChoiceSetting -> {
                    assertEquals("choice", m.str("kind"), id)
                    assertEquals(copy, mapOf("title" to entry.title.key), id)
                    val options = m.getValue("options").jsonArray.map { o ->
                        val obj = o.jsonObject
                        listOf(obj.str("value"), obj.str("label"), obj.str("explanation"))
                    }
                    assertEquals(options, entry.options.map { listOf(it.value, it.label.key, it.explanation?.key) }, id)
                }
                null -> Unit
            }
        }
    }

    @Test
    fun eachDefault_isWhatAnUntouchedDeviceResolves_settingsManifest() {
        val prefs = NavigationSettingsStore(MemoryBackend()).solvingPrefs
        for (m in settings) {
            val id = m.str("id")!!
            val raw = m.getValue("default")
            val want: Any? = (if (raw is JsonObject) raw.getValue("android") else raw).jsonPrimitive.let { it.booleanOrNull ?: it.contentOrNull }
            val got: Any = when (val entry = SolvingSettingsRegistry.all.first { it.id == id }) {
                is SwitchSetting -> entry.read(prefs)
                is ChoiceSetting -> entry.read(prefs)
            }
            assertEquals(want, got, id)
        }
    }

    @Test
    fun storedKeys_areTheShippedOnes_andTheStoreWritesUnderThem_settingsManifest() {
        assertEquals(
            mapOf(
                "skipFilledInWord" to "nav.skipFilledInWord",
                "endOfWord" to "nav.endOfWordIsNextClue",
                "spaceSwitchesDirection" to "nav.spaceSwitchesDirection",
                "skipFinishedClues" to "nav.skipFinishedClues",
                "backspaceIntoPreviousWord" to "nav.backspaceIntoPreviousWord",
                "swipeSensitivity" to "input.swipeSensitivity",
                "makeRoom" to "board.makeRoom",
                "outlinedBoardMarks" to "board.outlinedMarks",
            ),
            SolvingSettingsRegistry.all.associate { it.id to it.storedKey },
        )
        // Flip every setting through the store and see each land under its registry key.
        for (entry in SolvingSettingsRegistry.all) {
            val backend = MemoryBackend()
            val store = NavigationSettingsStore(backend)
            val next = when (entry) {
                is SwitchSetting -> entry.write(store.solvingPrefs, !entry.read(store.solvingPrefs))
                is ChoiceSetting -> entry.write(store.solvingPrefs, entry.options.last { it.value != entry.read(store.solvingPrefs) }.value)
            }
            store.update(next)
            assertEquals(setOf(entry.storedKey), backend.flags.keys + backend.strings.keys, entry.id)
            assertEquals(next, NavigationSettingsStore(backend).solvingPrefs, entry.id)
        }
    }

    private fun JsonObject.str(key: String): String? = (this[key] as? JsonPrimitive)?.contentOrNull

    private companion object {
        val manifest: JsonObject by lazy {
            var d: File? = File(System.getProperty("user.dir")).absoluteFile
            while (d != null) {
                val f = File(d, "vectors/settings/solving.json")
                if (f.isFile) return@lazy Json.parseToJsonElement(f.readText()).jsonObject
                d = d.parentFile
            }
            error("could not locate vectors/settings/solving.json from ${System.getProperty("user.dir")}")
        }

        fun onAndroid(o: JsonObject): Boolean = o.getValue("platforms").jsonArray.any { it.jsonPrimitive.content == "android" }

        val groups: List<JsonObject> by lazy { manifest.getValue("groups").jsonArray.map { it.jsonObject }.filter(::onAndroid) }
        val settings: List<JsonObject> by lazy { manifest.getValue("settings").jsonArray.map { it.jsonObject }.filter(::onAndroid) }
    }
}
