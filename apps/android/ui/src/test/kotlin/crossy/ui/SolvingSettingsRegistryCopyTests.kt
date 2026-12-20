// The Solving registry names each title, explanation and option by its catalog key (the key the
// manifest, vectors/settings/solving.json, names) and reads its text through the generated Copy
// accessor. This pins the two together: each accessor reads the resource the key names, resolved by
// the generator's own naming (dots and camel case to snake case), so a registry entry can never show
// one key's text under another's name. The manifest pin itself is the app's
// SolvingSettingsRegistryTests, where the store's real defaults live.

package crossy.ui

import crossy.ui.copy.CopyRuntime
import crossy.ui.copy.EnglishCopy
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test

class SolvingSettingsRegistryCopyTests {
    @BeforeEach
    fun install() = EnglishCopy.install()

    /** The generated resource name for a catalog key (packages/copy `snake`). */
    private fun resource(key: String): String =
        key.split(".").joinToString("_") { part -> part.replace(Regex("([a-z0-9])([A-Z])"), "$1_$2").lowercase() }

    private fun textOf(key: String): String {
        val id = R.string::class.java.getField(resource(key)).getInt(null)
        return CopyRuntime.string(id)
    }

    @Test
    fun everyCopyKey_readsTheTextItsAccessorReads_settingsManifest() {
        val pairs = buildList {
            SolvingSettingsRegistry.groups.forEach { add(it.title) }
            SolvingSettingsRegistry.all.forEach { s ->
                add(s.title)
                when (s) {
                    is SwitchSetting -> {
                        add(s.on)
                        add(s.off)
                    }
                    is ChoiceSetting -> s.options.forEach { o ->
                        add(o.label)
                        o.explanation?.let { add(it) }
                    }
                }
            }
        }
        assertTrue(pairs.isNotEmpty())
        for (copy in pairs) assertEquals(textOf(copy.key), copy.text(), copy.key)
    }
}
