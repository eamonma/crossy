package crossy.ui

import crossy.protocol.ScreenSeatView
import crossy.protocol.ScreenCodeRule
import crossy.ui.copy.Copy
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.runTest
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

// Show on a TV's model (PROTOCOL.md §12b) against a stub of the room's three calls. Twin of iOS
// ScreensModelTests: a code is read before it is sent and only its canonical six characters go out,
// each refusal says its own words, the room says the TV is on its way once the sheet has gone, the
// list names who put the room on each TV, and any member's Disconnect takes it off. Also the room's
// notice for it (RoomNotice.TV_CONNECTED).

private class StubScreensPort : ScreensPort {
    val redeemed = ArrayList<String>()
    val disconnected = ArrayList<String>()
    var answer: ScreensCall = ScreensCall.Done
    var seats: List<ScreenSeatView>? = emptyList()
    var disconnectWorks = true
    var lists = 0

    override suspend fun redeem(code: String): ScreensCall {
        redeemed += code
        return answer
    }

    override suspend fun list(): List<ScreenSeatView>? {
        lists += 1
        return seats
    }

    override suspend fun disconnect(seatId: String): Boolean {
        disconnected += seatId
        return disconnectWorks
    }
}

private fun seat(id: String, by: String) = ScreenSeatView(id, by, "2026-12-15T10:00:00.000Z", "2026-12-15T22:00:00.000Z")

class ScreensModelTests {
    private var connected = 0

    private fun TestScope.model(port: StubScreensPort) = ScreensModel(
        port = port,
        scope = this,
        me = { "u-me" },
        nameOf = { mapOf("u-ana" to "Ana")[it] },
        relistAfterMillis = listOf(0L),
        onConnected = { connected += 1 },
    )

    @Test
    fun aTypedCodeIsSentAsItsCanonicalSixCharacters_INV1() = runTest {
        val port = StubScreensPort()
        val screens = model(port)
        assertEquals(CodeAnswer.Accepted, screens.pair("  abc-347\n"))
        assertEquals(listOf("ABC347"), port.redeemed)
    }

    @Test
    fun aScannedTvLinkIsSentAsItsCode() = runTest {
        val port = StubScreensPort()
        model(port).pair("https://crossy.ing/tv/TVK479")
        assertEquals(listOf("TVK479"), port.redeemed)
    }

    @Test
    fun whatCannotBeACodeIsCaughtAndNeverSent() = runTest {
        val port = StubScreensPort()
        val answer = model(port).pair("ABO0")
        assertEquals(CodeAnswer.Refused(Copy.remote.tv.malformed, final = false), answer)
        assertEquals(emptyList<String>(), port.redeemed)
    }

    @Test
    fun eachRefusalSaysItsOwnWords() = runTest {
        val cases = mapOf(
            "SCREEN_CODE_INVALID" to Copy.remote.tv.invalid,
            "SCREEN_LIMIT" to Copy.remote.tv.limit(max = ScreenCodeRule.SEATS_PER_GAME_MAX),
            "RATE_LIMITED" to Copy.remote.tv.rateLimited,
            "SOMETHING_NEW" to Copy.remote.tv.failed,
            null to Copy.remote.tv.failed,
        )
        for ((code, words) in cases) {
            val port = StubScreensPort()
            port.answer = ScreensCall.Refused(code)
            assertEquals(CodeAnswer.Refused(words, final = false), model(port).pair("ABC347"), "$code")
        }
    }

    @Test
    fun onceTheSheetHasGoneTheRoomSaysTheTvIsOnItsWay_once() = runTest {
        val port = StubScreensPort()
        val screens = model(port)
        screens.pair("ABC347")
        assertEquals(0, connected, "nothing is said while the sheet is up")
        screens.sheetClosed()
        screens.sheetClosed()
        assertEquals(1, connected)
    }

    @Test
    fun aSheetClosedOnARefusedCodeSaysNothing() = runTest {
        val port = StubScreensPort()
        port.answer = ScreensCall.Refused("SCREEN_CODE_INVALID")
        val screens = model(port)
        screens.pair("ABC347")
        screens.sheetClosed()
        assertEquals(0, connected)
    }

    @Test
    fun anAcceptedCodeReadsTheListAgainSoTheTvAppears() = runTest {
        val port = StubScreensPort()
        val screens = model(port)
        port.seats = listOf(seat("s1", "u-me"))
        screens.pair("ABC347")
        advanceUntilIdle()
        assertEquals(listOf("s1"), screens.rows.map { it.seatId })
    }

    @Test
    fun theListNamesWhoPutTheRoomOnEachTv() = runTest {
        val port = StubScreensPort()
        port.seats = listOf(seat("s1", "u-me"), seat("s2", "u-ana"), seat("s3", "u-gone"))
        val screens = model(port)
        screens.refresh()
        val rows = screens.rows
        assertEquals(listOf(Copy.remote.tv.pairedByYou, Copy.remote.tv.pairedBy(name = "Ana"), Copy.remote.tv.pairedBy(name = Copy.remote.someone)), rows.map { it.byline })
        assertEquals(Copy.remote.tv.disconnectYoursLabel, rows[0].disconnectLabel)
        assertEquals(Copy.remote.tv.disconnectLabel(name = "Ana"), rows[1].disconnectLabel)
        assertTrue(rows.all { it.title == Copy.remote.tv.listName })
    }

    @Test
    fun anUnreadableListKeepsTheLastOne() = runTest {
        val port = StubScreensPort()
        port.seats = listOf(seat("s1", "u-ana"))
        val screens = model(port)
        screens.refresh()
        port.seats = null
        screens.refresh()
        assertEquals(listOf("s1"), screens.rows.map { it.seatId })
    }

    @Test
    fun anyMemberDisconnectsAnyTv() = runTest {
        val port = StubScreensPort()
        port.seats = listOf(seat("s1", "u-ana"), seat("s2", "u-me"))
        val screens = model(port)
        screens.refresh()
        screens.disconnect("s1")
        assertEquals(listOf("s1"), port.disconnected)
        assertEquals(listOf("s2"), screens.rows.map { it.seatId })
    }

    @Test
    fun aFailedDisconnectLeavesTheTvListed() = runTest {
        val port = StubScreensPort()
        port.seats = listOf(seat("s1", "u-ana"))
        port.disconnectWorks = false
        val screens = model(port)
        screens.refresh()
        screens.disconnect("s1")
        assertEquals(listOf("s1"), screens.rows.map { it.seatId })
    }

    @Test
    fun theRoomSaysTheTvIsComing_inItsNotice() {
        assertEquals(Copy.remote.tv.connected, RoomNotice.TV_CONNECTED.text)
        assertTrue(RoomNotice.TV_CONNECTED.durationMs >= RoomNotice.LINK_COPIED.durationMs)
        assertFalse(RoomNotice.TV_CONNECTED.durationMs > RoomNotice.END_GAME_FAILED.durationMs)
    }

    // The room's TV switches (PROTOCOL.md §9b), under its TVs while the room is being solved.

    private class Room(var options: crossy.protocol.BoardScreenOptions?) {
        val sent = ArrayList<Pair<Boolean?, Boolean?>>()
    }

    private fun TestScope.switched(port: StubScreensPort, room: Room) = ScreensModel(
        port = port,
        scope = this,
        me = { "u-me" },
        nameOf = { null },
        options = { room.options },
        setOptions = { openClues, joinCode ->
            room.sent += openClues to joinCode
            room.options = room.options?.let { it.copy(openClues = openClues ?: it.openClues, joinCode = joinCode ?: it.joinCode) }
        },
    )

    @Test
    fun underTheRoomsTvsTwoSwitchesSayWhatEveryTvShowsOnDemand_PROTOCOL9b() = runTest {
        val port = StubScreensPort().apply { seats = listOf(seat("s1", by = "u-ana")) }
        val screens = switched(port, Room(crossy.protocol.BoardScreenOptions(openClues = false, joinCode = true)))
        screens.refresh()
        assertEquals(
            listOf(
                ScreenSwitch(ScreenOption.OPEN_CLUES, Copy.remote.tv.openClues, on = false),
                ScreenSwitch(ScreenOption.JOIN_CODE, Copy.remote.tv.joinCode, on = true),
            ),
            screens.switches,
        )
    }

    @Test
    fun noSwitchesWithoutATv_PROTOCOL9b() = runTest {
        val port = StubScreensPort().apply { seats = emptyList() }
        val screens = switched(port, Room(crossy.protocol.BoardScreenOptions.OFF))
        screens.refresh()
        assertEquals(emptyList<ScreenSwitch>(), screens.switches)
    }

    @Test
    fun noSwitchesWhileTheRoomIsNotBeingSolved_PROTOCOL9b() = runTest {
        val port = StubScreensPort().apply { seats = listOf(seat("s1", by = "u-me")) }
        val screens = switched(port, Room(null))
        screens.refresh()
        assertEquals(emptyList<ScreenSwitch>(), screens.switches)
    }

    @Test
    fun anyMemberFlipsOneAndOnlyThatOneIsSent_PROTOCOL9b() = runTest {
        val port = StubScreensPort().apply { seats = listOf(seat("s1", by = "u-ana")) }
        val room = Room(crossy.protocol.BoardScreenOptions.OFF)
        val screens = switched(port, room)
        screens.refresh()
        screens.flip(ScreenOption.JOIN_CODE, on = true)
        assertEquals(listOf<Pair<Boolean?, Boolean?>>(null to true), room.sent)
        assertEquals(listOf(false, true), screens.switches.map { it.on }, "the flip shows at once")
    }
}
