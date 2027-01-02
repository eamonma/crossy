// The dialog before an account is deleted, against the table every client reads (vectors/settings/deleteAccount.json).

package crossy.ui

import crossy.ui.copy.Copy
import crossy.ui.copy.EnglishCopy
import java.io.File
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test

class DeleteAccountBodyTests {
    @BeforeEach
    fun install() = EnglishCopy.install()

    /** Gradle runs unit tests from the module directory. */
    private val table = File("../../../vectors/settings/deleteAccount.json")

    @Test
    fun everyMixOfFeaturesIsToldOfWhatItHas_andEverythingBeforeTheAnswer() {
        val words = Copy.settings.account.deleteConfirm
        val parts = mapOf(
            "identity" to words.identity, "studio" to words.studio, "slop" to words.slop, "games" to words.games, "crews" to words.crews,
            "rest" to words.rest,
        )
        val cases = Json.parseToJsonElement(table.readText()).jsonObject.getValue("cases").jsonArray
        assertTrue(cases.isNotEmpty())
        for (case in cases.map { it.jsonObject }) {
            val features = case.getValue("features").takeIf { it != JsonNull }?.jsonArray?.map { it.jsonPrimitive.content }
            val says = case.getValue("says").jsonArray.map { parts.getValue(it.jsonPrimitive.content) }
            assertEquals(says.joinToString(" "), deleteAccountBody(features), "$features")
        }
    }
}
