// The fixtures play the server's part as the 2026-12-13 ruling has it (ENDGAME.md ruling 25, picker
// version 2): the opening is the first keystroke that writes a letter, right or wrong, in one
// sentence naming its typist and the word it was typed in (across first), lighting its square, its
// lead-in clamped at zero. No first-word sentence. Twin of apps/ios
// Tests/CrossyUITests/EndgameRowsToldTests.swift's fixture test.

package crossy.store.endgame

import crossy.protocol.Direction
import crossy.protocol.ProtocolJson
import crossy.protocol.WirePick
import crossy.protocol.WireSentence
import crossy.protocol.WireValue
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import java.io.File

class FixtureOpeningTests {
    @Test
    fun everyFixtureIsPickerVersionTwo() {
        for (key in EndgameRooms.keys) {
            val file = generateSequence(File(System.getProperty("user.dir")).absoluteFile) { it.parentFile }
                .map { File(it, "apps/android/fixtures/endgame/$key.json") }
                .first { it.isFile }
            val root = ProtocolJson.parseToJsonElement(file.readText()).jsonObject
            assertEquals(2, root.getValue("picks").jsonObject.getValue("pickerVersion").jsonPrimitive.int, key)
        }
    }

    @Test
    fun theOpeningIsTheFirstLetter_rightOrWrong_inOneSentence() {
        for (key in EndgameRooms.keys) {
            val room = EndgameRooms.room(key)
            val first = room.keystrokes.events.first { it.value != null }
            val o = room.picks.single { it.slot == "opening" }
            assertEquals("first-letter", o.kind, key)
            assertEquals(first.atSeconds, o.atSeconds, key)
            assertEquals(maxOf(0.0, first.atSeconds - 2.5), o.playFromSeconds, key)
            assertEquals(listOf(first.cell), o.cells, key)
            assertEquals(listOf("opening.square"), o.sentences.map { it.key }, key)
            val args = o.sentences.single().args
            assertEquals(WireValue.User(first.userId), args["user"], key)
            val words = room.words.values
            val across = words.firstOrNull { it.clue.direction == Direction.ACROSS && first.cell in it.cells }
            val any = words.firstOrNull { first.cell in it.cells }
            assertEquals(WireValue.Clue((across ?: any)!!.clue), args["clue"], key)
        }
    }

    /** An opening that still carries a first-word sentence (a server from before the ruling) stays
     *  one row at its own moment: nothing is split off to the word's time. */
    @Test
    fun anOpeningWithAFirstWordSentenceIsStillOneRow() {
        val room = EndgameRooms.room("seven")
        val log = PlayLog(room.keystrokes)
        val opening = room.picks.single { it.slot == "opening" }
        val row = room.keystrokes.rows.first()
        val word = WireSentence(
            "opening.word",
            mapOf("clue" to WireValue.Clue(row.clues.first()), "time" to WireValue.Time(log.events[row.event].atSeconds)),
        )
        val legacy: WirePick = opening.copy(sentences = opening.sentences + word)
        val picks = room.picks.map { if (it.slot == "opening") legacy else it }
        val rows = logRows(log, room.keystrokes.rows, renderPicks(picks, room::nameOf, PlainCatalog), room.words)
        val openings = rows.filterIsInstance<LogRow.Pick>().filter { it.pick.pick.slot == "opening" }
        assertEquals(1, openings.size)
        assertEquals(legacy, openings.single().pick.pick)
        assertEquals(picks.size, rows.count { it is LogRow.Pick })
    }
}
