// The hardware keyboard against the navigation vectors themselves (PROTOCOL.md section 13), twin of
// apps/ios HardwareKeyVectorTests: every case in vectors/v1/navigation a key can express runs as a key
// press through HardwareKeyMap into SolveKeys, so a keyboard on Android is pinned to the same normative
// ground the web's keyEffect and iOS pass. The ops, as keys:
//
// - advance (canEscapeWord absent or true): the arrow along the case's axis and heading.
// - advance (canEscapeWord false, forward): Space, which clears and advances inside the word.
// - space: Space with the case's prefs: clear and advance, or switch direction in place.
// - tab: Tab, or Shift-Tab for toward backward.
// - typing: a lowercase letter (folded ASCII-only, INV-1) with the case's prefs.
// - backspace: Backspace, and again forward Delete, with the case's prefs.
//
// wordBounds is internal, not a key. A backward advance with canEscapeWord false has no key; one on
// disk would fail here loudly rather than be skipped.
package crossy.ui

import crossy.store.BoardNavigation
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.int
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.fail
import java.io.File

class HardwareKeyVectorTests {
    private val knownWhen = setOf("op", "direction", "from", "toward", "canEscapeWord", "hadLetter", "prefs")
    private val knownPrefs =
        setOf("skipFilledInWord", "endOfWord", "backspaceIntoPreviousWord", "space", "skipFinishedClues")

    private data class Outcome(val selection: GridSelection, val mutations: List<GridMutation>)

    private fun press(key: HardwareKey, shift: Boolean = false, env: InputEnv, name: String): Outcome {
        val action = HardwareKeyMap.action(HardwareKeyPress(key, shift = shift, ctrl = false, alt = false, meta = false), HardwareKeyContext())
        assertNotNull(action, "$name: $key is not a board key")
        val step = SolveKeys.perform(action!!, env, KeyMode())
        assertTrue(step.handled, "$name: $key must be the room's")
        return Outcome(step.selection, step.writes)
    }

    @Test
    fun `hardware keys match every key-expressible navigation vector, PROTOCOL 13`() {
        val files = navigationDir().listFiles { f -> f.extension == "json" }!!.sortedBy { it.name }
        assertTrue(files.isNotEmpty(), "no navigation vectors found")
        val ran = mutableMapOf<String, Int>()
        for (file in files) {
            for (raw in Json.parseToJsonElement(file.readText()).jsonArray) {
                runCase(raw.jsonObject, file.name)?.let { ran[it] = (ran[it] ?: 0) + 1 }
            }
        }
        for (family in listOf("arrow", "space", "tab", "typing", "backspace")) {
            assertTrue((ran[family] ?: 0) > 0, "no $family vectors ran")
        }
    }

    private fun runCase(raw: JsonObject, file: String): String? {
        val given = raw["given"]!!.jsonObject
        val whenObj = raw["when"]!!.jsonObject
        val then = raw["then"]!!.jsonObject
        val name = "$file: ${raw["name"]?.jsonPrimitive?.content ?: "unnamed"}"
        for (key in whenObj.keys) if (key !in knownWhen) fail("$name: unknown when key \"$key\"")
        val op = whenObj["op"]?.jsonPrimitive?.content ?: "advance"
        val geometry = BoardNavigation.Geometry(
            cols = given["cols"]!!.jsonPrimitive.int,
            rows = given["rows"]!!.jsonPrimitive.int,
            blocks = given["blocks"]?.jsonArray?.map { it.jsonPrimitive.int }?.toSet() ?: emptySet(),
        )
        val fills = given["fills"]?.jsonObject?.keys?.map { it.toInt() }?.toSet() ?: emptySet()
        val isAcross = whenObj["direction"]?.jsonPrimitive?.content != "down"
        val from = whenObj["from"]?.jsonPrimitive?.int ?: 0
        val forward = whenObj["toward"]?.jsonPrimitive?.content != "backward"
        val expectedCell = then["cell"]?.jsonPrimitive?.intOrNull
        val expectedAcross = then["direction"]?.jsonPrimitive?.content?.let { it != "down" } ?: isAcross
        val prefs = prefs(whenObj["prefs"]?.jsonObject, name)
        fun env(filled: Set<Int>) = InputEnv(geometry, filled, GridSelection(from, isAcross), frozen = false, navigationPrefs = prefs)

        return when (op) {
            "wordBounds" -> null
            "advance" -> {
                if (whenObj["canEscapeWord"]?.jsonPrimitive?.booleanOrNull ?: true) {
                    val key = if (isAcross) (if (forward) HardwareKey.Right else HardwareKey.Left)
                    else (if (forward) HardwareKey.Down else HardwareKey.Up)
                    val out = press(key, env = env(fills), name = name)
                    assertEquals(expectedCell, out.selection.cell, name)
                    assertEquals(isAcross, out.selection.isAcross, name)
                    assertEquals(emptyList<GridMutation>(), out.mutations, "$name: arrows never mutate")
                    "arrow"
                } else {
                    if (!forward) fail("$name: a backward in-word advance has no key; bind one or drop it")
                    val out = press(HardwareKey.Space, env = env(fills), name = name)
                    assertEquals(expectedCell, out.selection.cell, name)
                    assertEquals(isAcross, out.selection.isAcross, "$name: Space never toggles")
                    assertEquals(
                        if (from in fills) listOf<GridMutation>(GridMutation.Clear(from)) else emptyList(),
                        out.mutations,
                        "$name: Space clears the square it leaves, and only a filled one",
                    )
                    "space"
                }
            }
            "tab" -> {
                val out = press(HardwareKey.Tab, shift = !forward, env = env(fills), name = name)
                assertEquals(expectedCell, out.selection.cell, name)
                assertEquals(expectedAcross, out.selection.isAcross, name)
                assertEquals(emptyList<GridMutation>(), out.mutations, name)
                "tab"
            }
            "typing" -> {
                // The vector's fills are the board after the keystroke; the key lands on the board before.
                val before = if (whenObj["hadLetter"]?.jsonPrimitive?.booleanOrNull == true) fills else fills - from
                val out = press(HardwareKey.Character("q"), env = env(before), name = name)
                assertEquals(expectedCell, out.selection.cell, name)
                assertEquals(expectedAcross, out.selection.isAcross, name)
                assertEquals(listOf<GridMutation>(GridMutation.Place(from, "Q")), out.mutations, name)
                "typing"
            }
            "backspace" -> {
                for (key in listOf(HardwareKey.Backspace, HardwareKey.DeleteForward)) {
                    val out = press(key, env = env(fills), name = name)
                    assertEquals(expectedCell, out.selection.cell, "$name ($key)")
                    assertEquals(expectedAcross, out.selection.isAcross, "$name ($key)")
                    expectedCell?.let { landed ->
                        assertEquals(
                            if (landed in fills) listOf<GridMutation>(GridMutation.Clear(landed)) else emptyList(),
                            out.mutations,
                            "$name ($key)",
                        )
                    }
                }
                "backspace"
            }
            "space" -> {
                val out = press(HardwareKey.Space, env = env(fills), name = name)
                assertEquals(expectedCell, out.selection.cell, name)
                assertEquals(expectedAcross, out.selection.isAcross, name)
                val clears = then["clear"]?.jsonPrimitive?.booleanOrNull == true && from in fills
                assertEquals(
                    if (clears) listOf<GridMutation>(GridMutation.Clear(from)) else emptyList(),
                    out.mutations,
                    "$name: Space clears only the square it leaves, only when the case clears",
                )
                "space"
            }
            else -> fail("$name: unknown navigation op \"$op\"")
        }
    }

    private fun prefs(raw: JsonObject?, name: String): BoardNavigation.NavigationPrefs {
        val d = BoardNavigation.NavigationPrefs.DEFAULT
        if (raw == null) return d
        for (key in raw.keys) if (key !in knownPrefs) fail("$name: unknown when.prefs key \"$key\"")
        return BoardNavigation.NavigationPrefs(
            skipFilledInWord = raw["skipFilledInWord"]?.jsonPrimitive?.booleanOrNull ?: d.skipFilledInWord,
            endOfWord = when (raw["endOfWord"]?.jsonPrimitive?.content) {
                "nextClue" -> BoardNavigation.EndOfWord.NEXT_CLUE
                "firstBlank" -> BoardNavigation.EndOfWord.FIRST_BLANK
                else -> d.endOfWord
            },
            backspaceIntoPreviousWord = raw["backspaceIntoPreviousWord"]?.jsonPrimitive?.booleanOrNull ?: d.backspaceIntoPreviousWord,
            space = when (raw["space"]?.jsonPrimitive?.content) {
                "switchDirection" -> BoardNavigation.Space.SWITCH_DIRECTION
                "clearAndAdvance" -> BoardNavigation.Space.CLEAR_AND_ADVANCE
                else -> d.space
            },
            skipFinishedClues = raw["skipFinishedClues"]?.jsonPrimitive?.booleanOrNull ?: d.skipFinishedClues,
        )
    }

    private fun navigationDir(): File {
        var dir: File? = File(System.getProperty("user.dir")).absoluteFile
        while (dir != null) {
            val candidate = File(dir, "vectors/v1/navigation")
            if (candidate.isDirectory) return candidate
            dir = dir.parentFile
        }
        error("could not locate vectors/v1/navigation by walking up from ${System.getProperty("user.dir")}")
    }
}
