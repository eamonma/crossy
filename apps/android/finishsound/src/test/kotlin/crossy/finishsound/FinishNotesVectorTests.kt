package crossy.finishsound

import java.io.File
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.double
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

/** Every case of vectors/finish-sound, and what holds for every grid there is. The Kotlin of
 *  packages/finish-sound/src/notes.test.ts. */
class FinishNotesVectorTests {
    private val module = File(System.getProperty("user.dir"))
    private val folder = File(module, "../../../vectors/finish-sound")

    private class Case(val name: String, val grid: FinishGrid, val notes: List<FinishNote>)

    private operator fun JsonElement.get(key: String): JsonElement = jsonObject.getValue(key)
    private val cases = Json.parseToJsonElement(File(folder, "notes.json").readText()).jsonArray.map { case ->
        val lines = case["given"]["grid"].jsonArray.map { it.jsonPrimitive.content }
        Case(
            name = case["name"].jsonPrimitive.content,
            grid = FinishGrid(
                cols = lines[0].length, rows = lines.size,
                blocks = lines.joinToString("").withIndex().filter { it.value == '#' }.map { it.index }.toSet(),
            ),
            notes = case["then"]["notes"].jsonArray.map { note ->
                FinishNote(
                    note = note["note"].jsonPrimitive.int, at = note["at"].jsonPrimitive.int,
                    left = note["left"].jsonPrimitive.double, right = note["right"].jsonPrimitive.double,
                    squares = note["squares"].jsonArray.map { it.jsonPrimitive.int },
                )
            },
        )
    }

    @Test
    fun `there is no file here that is not read`() {
        assertEquals(listOf("README.md", "notes.json"), folder.list().orEmpty().sorted())
    }

    @TestFactory
    fun `the notes of a puzzle`(): List<DynamicTest> {
        assertTrue(cases.size > 10)
        return cases.map { case -> dynamicTest(case.name) { assertEquals(case.notes, FinishNotes.read(case.grid)) } }
    }

    @Test
    fun `it makes every note that it says it can, and no other`() {
        assertEquals(FinishNotes.all, cases.flatMap { case -> case.notes.map { it.note } }.distinct().sorted())
    }

    /** A seed of its own, so a grid that fails is the same grid the next time. */
    @Test
    fun `it is over before the landing, in order, on squares that take a letter, whatever the grid`() {
        var seed = 7L
        fun random(): Double {
            seed = seed * 16807 % 2147483647
            return seed / 2147483647.0
        }
        repeat(2000) {
            val (rows, cols) = (1 + (random() * 25).toInt()) to (1 + (random() * 25).toInt())
            val black = random() * 0.6
            val blocks = (0 until rows * cols).filter { random() < black }.toSet()
            val notes = FinishNotes.read(FinishGrid(cols, rows, blocks))
            assertTrue(notes.size <= 8)
            var last = -1
            for (note in notes) {
                assertTrue(note.note in FinishNotes.all)
                assertTrue(note.at > last && note.at < FinishNotes.LANDS_AT)
                last = note.at
                assertTrue(maxOf(note.left, note.right) < 1)
                assertTrue(note.squares.isNotEmpty())
                assertTrue(note.squares.all { it !in blocks && it in 0 until rows * cols })
            }
        }
    }

    @Test
    fun `a puzzle with no squares has no notes`() {
        assertEquals(emptyList<FinishNote>(), FinishNotes.read(FinishGrid(0, 0, emptySet())))
    }

    @Test
    fun `it depends on nothing and imports nothing`() {
        val block = File(module, "build.gradle.kts").readText().substringAfter("dependencies {").substringBefore("\n}")
        assertEquals(emptyList<String>(), block.lines().map { it.trim() }.filter { it.isNotEmpty() && !it.startsWith("test") })
        for (file in File(module, "src/main/kotlin/crossy/finishsound").listFiles().orEmpty())
            assertEquals(emptyList<String>(), file.readLines().filter { it.startsWith("import ") }, file.name)
    }
}
