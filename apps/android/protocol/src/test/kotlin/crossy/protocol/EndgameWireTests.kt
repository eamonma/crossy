package crossy.protocol

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test

// The endgame's two reads as the device takes them (design/post-game/ENDGAME.md section 7;
// PROTOCOL.md section 12, GET /games/{id}/keystrokes and /picks). The keystrokes are refused
// whole when any part is unreadable, because a log with one bad keystroke cannot be played in
// order. A pick this build cannot read is dropped and the rest stand. Twin of apps/web
// src/endgame/wire.test.ts.

class EndgameWireTests {
    private val log = """
        {
          "durationSeconds": 3.1,
          "events": [
            { "cell": 34, "userId": "u1", "value": "S", "atSeconds": 0, "correct": true, "first": true },
            { "cell": 35, "userId": "u2", "value": "Q", "atSeconds": 1.4, "correct": false, "first": false },
            { "cell": 35, "userId": "u2", "value": null, "atSeconds": 3.1, "correct": false, "first": false }
          ],
          "rows": [ { "event": 0, "clues": [ { "number": 17, "direction": "across" } ] } ]
        }
    """.trimIndent()

    @Test
    fun aWellFormedLogIsTakenAsItIs_INV6() {
        val read = EndgameWire.readKeystrokes(log)!!
        assertEquals(3.1, read.durationSeconds)
        assertEquals(3, read.events.size)
        assertEquals(EndgameKeystroke(34, "u1", "S", 0.0, correct = true, first = true), read.events[0])
        // An erasure is a keystroke whose value is null. No solution value is anywhere in the type.
        assertNull(read.events[2].value)
        assertEquals(listOf(FinishedRow(0, listOf(ClueRef(17, Direction.ACROSS)))), read.rows)
    }

    @Test
    fun aBodyThatIsNotTheLogsShapeIsRefusedWhole() {
        val broken = listOf(
            "not json",
            "[]",
            """{ "events": [], "rows": [] }""",
            """{ "durationSeconds": -1, "events": [], "rows": [] }""",
            """{ "durationSeconds": 1, "events": {}, "rows": [] }""",
            log.replace("\"cell\": 35", "\"cell\": -1"),
            log.replace("\"cell\": 34", "\"cell\": 1.5"),
            log.replace("\"userId\": \"u1\"", "\"userId\": 7"),
            log.replace("\"value\": \"S\"", "\"value\": 3"),
            log.replace("\"correct\": true", "\"correct\": \"yes\""),
            log.replace("\"first\": true", "\"first\": null"),
            log.replace("\"direction\": \"across\"", "\"direction\": \"diagonal\""),
            log.replace("\"event\": 0", "\"event\": 3"),
            log.replace("{ \"number\": 17", "{ \"number\": \"17\""),
        )
        for (body in broken) assertNull(EndgameWire.readKeystrokes(body), body)
    }

    @Test
    fun aClockThatStepsBackIsRefused() {
        assertNull(EndgameWire.readKeystrokes(log.replace("\"atSeconds\": 3.1", "\"atSeconds\": 1.2")))
        // Equal times are allowed: they keep seq order.
        assertNotNull(EndgameWire.readKeystrokes(log.replace("\"atSeconds\": 3.1", "\"atSeconds\": 1.4")))
    }

    private val picks = """
        {
          "pickerVersion": 1,
          "picks": [
            {
              "slot": "stall", "kind": "no-placement",
              "atSeconds": 812.4, "playFromSeconds": 809.9, "cells": [112],
              "sentences": [
                { "key": "noPlacement.gap", "args": { "span": { "duration": 94.4 }, "count": { "count": 23 } } },
                { "key": "noPlacement.nextFollowed",
                  "args": { "user": { "user": "u1" },
                            "clue": { "clue": { "number": 30, "direction": "across" } },
                            "count": { "count": 4 }, "window": { "duration": 60 } } }
              ]
            },
            { "slot": "finish", "kind": "last-square", "atSeconds": 900, "playFromSeconds": 897.5, "cells": [3],
              "sentences": [ { "key": "finish.plain", "args": {} } ] }
          ]
        }
    """.trimIndent()

    @Test
    fun wellFormedPicksAreTakenInTheOrderSent() {
        val read = EndgameWire.readPicks(picks)!!
        assertEquals(listOf("no-placement", "last-square"), read.map { it.kind })
        val first = read[0]
        assertEquals(812.4, first.atSeconds)
        assertEquals(809.9, first.playFromSeconds)
        assertEquals(listOf(112), first.cells)
        assertEquals("noPlacement.gap", first.sentences[0].key)
        assertEquals(WireValue.Duration(94.4), first.sentences[0].args["span"])
        assertEquals(WireValue.Count(23), first.sentences[0].args["count"])
        assertEquals(WireValue.User("u1"), first.sentences[1].args["user"])
        assertEquals(WireValue.Clue(ClueRef(30, Direction.ACROSS)), first.sentences[1].args["clue"])
    }

    /** Picker version 3 (ENDGAME.md section 5.8) adds `tier` and `short` to a pick, additively
     *  (PROTOCOL.md section 14). A beat reads as one; an unknown tier, or none, is full; a short form
     *  that is not a sentence is none; any other unknown field is ignored. */
    @Test
    fun aVersion3PicksTierAndShortFormAreRead_andAnyOtherUnknownFieldIgnored() {
        val v3 = picks
            .replace(
                "\"kind\": \"no-placement\",",
                "\"kind\": \"no-placement\", \"tier\": \"beat\", \"flourish\": { \"any\": [1, 2] }," +
                    " \"short\": { \"key\": \"quiet.beatTyped\", \"args\": { \"span\": { \"duration\": 94.4 } } },",
            )
            .replace("\"kind\": \"last-square\",", "\"kind\": \"last-square\", \"tier\": \"full\", \"short\": \"a line\",")
        val read = EndgameWire.readPicks(v3)!!
        val before = EndgameWire.readPicks(picks)!!
        assertEquals(WireTier.BEAT, read[0].tier)
        assertEquals(true, read[0].isBeat)
        assertEquals(WireSentence("quiet.beatTyped", mapOf("span" to WireValue.Duration(94.4))), read[0].short)
        assertEquals(WireTier.FULL, read[1].tier)
        assertNull(read[1].short, "a short form that is not a sentence is none")
        assertEquals(before.map { it.copy(tier = WireTier.FULL, short = null) }, read.map { it.copy(tier = WireTier.FULL, short = null) })
        assertEquals(WireTier.FULL, before[0].tier, "a pick without a tier is full")
        val odd = picks.replace("\"kind\": \"no-placement\",", "\"kind\": \"no-placement\", \"tier\": \"aside\",")
        assertEquals(WireTier.FULL, EndgameWire.readPicks(odd)!![0].tier, "a tier this build does not know is full")
    }

    @Test
    fun aBodyWithNoListOfPicksIsRefused() {
        assertNull(EndgameWire.readPicks("{}"))
        assertNull(EndgameWire.readPicks("""{ "picks": {} }"""))
        assertNull(EndgameWire.readPicks("nope"))
    }

    @Test
    fun aPickItCannotReadIsDroppedAndTheRestStand() {
        val bad = picks.replace("\"atSeconds\": 812.4", "\"atSeconds\": \"soon\"")
        assertEquals(listOf("last-square"), EndgameWire.readPicks(bad)!!.map { it.kind })
        val badCells = picks.replace("\"cells\": [112]", "\"cells\": [-4]")
        assertEquals(listOf("last-square"), EndgameWire.readPicks(badCells)!!.map { it.kind })
    }

    @Test
    fun aPickOfAKindAndSlotItHasNeverHeardOfIsKept() {
        val novel = picks.replace("\"kind\": \"no-placement\"", "\"kind\": \"comet\"")
            .replace("\"slot\": \"stall\"", "\"slot\": \"orbit\"")
        assertEquals("comet", EndgameWire.readPicks(novel)!![0].kind)
    }

    @Test
    fun aValueTheReaderCannotTakeIsKeptAsUnreadableForTheSentenceToJudge() {
        // The reader never drops a pick for a value: only the sentence knows which arguments its
        // message declares, and an argument it does not use must not sink the pick.
        val cases = mapOf(
            """{ "comet": 1 }""" to WireValue.Unreadable,
            """{}""" to WireValue.Unreadable,
            """{ "count": 1, "number": 2 }""" to WireValue.Unreadable,
            """{ "count": 1.5 }""" to WireValue.Unreadable,
            """{ "count": -1 }""" to WireValue.Unreadable,
            """{ "count": 4.0 }""" to WireValue.Count(4),
            """{ "number": 2 }""" to WireValue.Number(2),
            """{ "duration": -3 }""" to WireValue.Unreadable,
            """{ "time": 12.75 }""" to WireValue.Time(12.75),
            """{ "user": 7 }""" to WireValue.Unreadable,
            """{ "clue": { "number": 4, "direction": "up" } }""" to WireValue.Unreadable,
            """{ "clue": { "number": 4, "direction": "down" } }""" to WireValue.Clue(ClueRef(4, Direction.DOWN)),
            "3" to WireValue.Unreadable,
            "null" to WireValue.Unreadable,
        )
        for ((json, expected) in cases) {
            val body = picks.replace("""{ "duration": 94.4 }""", json)
            assertEquals(expected, EndgameWire.readPicks(body)!![0].sentences[0].args["span"], json)
        }
    }
}
