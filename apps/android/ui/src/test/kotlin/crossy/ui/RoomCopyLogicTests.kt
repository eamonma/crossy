// The room copy logic: which catalog key each state, code and count reads (copy/room.yaml,
// copy/solve.yaml, copy/check.yaml, common; docs/design/copy-catalog.md). The wording is the
// catalog's, held to it by `pnpm copy:check`; these tests pin the mapping, never the English, so they
// compare against the accessors. The select codes each have one mapping from an app value with a test
// that every value maps, so a new state cannot fall silently into a select's `other` branch.

package crossy.ui

import androidx.compose.ui.text.AnnotatedString
import crossy.protocol.GameStatus
import crossy.store.SyncState
import crossy.ui.copy.Copy
import crossy.ui.copy.EnglishCopy
import crossy.ui.vote.closeReasonCode
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test

class RoomCopyLogicTests {
    @BeforeEach
    fun install() = EnglishCopy.install()

    // --- Select codes: one mapping each, every app value mapped ---

    @Test
    fun everyConnectionStateMapsToItsOwnSelectCode_copyCatalog() {
        val expected = mapOf(
            SyncState.LIVE to "live",
            SyncState.RESYNCING to "resyncing",
            SyncState.RECONNECTING to "reconnecting",
            SyncState.CONNECTING to "connecting",
        )
        assertEquals(SyncState.entries.toSet(), expected.keys, "a new SyncState needs a connection code")
        for (sync in SyncState.entries) assertEquals(expected.getValue(sync), RoomWeather.connectionCode(sync), "$sync")
    }

    @Test
    fun everyCloseReasonOnTheWireMapsToItsSelectCode_PROTOCOL10() {
        // PROTOCOL.md §10: REJECTED and EXPIRED fail, GRID_BROKEN and TERMINAL cancel.
        assertEquals("rejected", closeReasonCode("REJECTED"))
        assertEquals("expired", closeReasonCode("EXPIRED"))
        assertEquals("gridBroken", closeReasonCode("GRID_BROKEN"))
        // TERMINAL is silent (the completion or abandon surface supersedes), and so is a reason this
        // build does not know: no line rather than a wrong one.
        assertNull(closeReasonCode("TERMINAL"))
        assertNull(closeReasonCode(null))
        assertNull(closeReasonCode("SOME_FUTURE_REASON"))
    }

    @Test
    fun theDirectionCodeIsAcrossOrDown_copyCatalog() {
        assertEquals("across", directionCode(isAcross = true))
        assertEquals("down", directionCode(isAcross = false))
    }

    // --- The time pill: the live region carries the connection, never the clock ---

    /** Both company codes, from the one rule (TerminalChromeTests pins the rule itself). */
    private val companies = listOf(solvedCompany(null, 1), solvedCompany(null, 2))
    private val together = solvedCompany(null, null)

    @Test
    fun thePillsLiveRegionNeverChangesWhenOnlyTheClockAdvances_a11y() {
        for (status in GameStatus.entries) for (sync in SyncState.entries) for (company in companies) {
            val before = timePillSpeech(status, sync, clock = "12:58", company = company)
            val after = timePillSpeech(status, sync, clock = "12:59", company = company)
            assertEquals(before.liveRegion, after.liveRegion, "$status $sync: a ticking clock must not re-announce")
            assertNotEquals(before.label, after.label, "$status $sync: the focused pill still speaks the time")
        }
    }

    @Test
    fun thePillSpeaksTheTimeAndTheConnectionWhileTheGameIsOn_copyCatalog() {
        for (sync in SyncState.entries) {
            val code = RoomWeather.connectionCode(sync)
            val speech = timePillSpeech(GameStatus.ONGOING, sync, clock = "12:58", company = together)
            assertEquals(Copy.room.clock.live(connection = code, time = "12:58"), speech.label)
            assertEquals(Copy.room.connection.status(connection = code), speech.liveRegion)
        }
        // The connection's turn is what the live region announces: each state reads differently.
        val words = SyncState.entries.map { timePillSpeech(GameStatus.ONGOING, it, "0:00", together).liveRegion }
        assertEquals(SyncState.entries.size, words.toSet().size)
    }

    @Test
    fun anEndedGamesPillReadsTheFinalTimeAndAnnouncesNothing_copyCatalog() {
        val speech = timePillSpeech(GameStatus.ABANDONED, SyncState.LIVE, clock = "12:58", company = together)
        assertEquals(Copy.room.clock.ended(time = "12:58"), speech.label)
        assertNull(speech.liveRegion)
    }

    @Test
    fun aSolvedGamesPillSpeaksWhoSolvedItAndTheTimeAndAnnouncesNothing_copyCatalog() {
        for (sync in SyncState.entries) for (company in companies) {
            val speech = timePillSpeech(GameStatus.COMPLETED, sync, clock = "12:58", company = company)
            assertEquals(Copy.room.clock.solved(company = company, time = "12:58"), speech.label)
            assertNull(speech.liveRegion, "a finished room has no live region")
        }
        assertNotEquals(
            timePillSpeech(GameStatus.COMPLETED, SyncState.LIVE, "12:58", solvedCompany(null, 1)).label,
            timePillSpeech(GameStatus.COMPLETED, SyncState.LIVE, "12:58", solvedCompany(null, 2)).label,
        )
    }

    @Test
    fun aFinishedGamesPillPromisesNoAction_ID5() {
        // RoomScreen gates the facts summon to ongoing, so a finished room's tap does nothing: the
        // sealed and the ended pill carry no button role and no tap, and TalkBack offers nothing to
        // activate. Only the running pill is a button.
        for (sync in SyncState.entries) {
            assertFalse(timePillSpeech(GameStatus.COMPLETED, sync, "12:58", together).isButton)
            assertFalse(timePillSpeech(GameStatus.ABANDONED, sync, "12:58", together).isButton)
            assertTrue(timePillSpeech(GameStatus.ONGOING, sync, "12:58", together).isButton)
        }
    }

    // --- The room's name ---

    @Test
    fun anUntitledRoomReadsItsGridWidthFirst_copyCatalog() {
        assertEquals(Copy.common.untitledRoom(cols = 21, rows = 15), roomTitle(null, cols = 21, rows = 15))
        assertEquals(Copy.common.untitledRoom(cols = 21, rows = 15), roomTitle(" ", cols = 21, rows = 15))
        assertNotEquals(Copy.common.untitledRoom(cols = 15, rows = 21), roomTitle(null, cols = 21, rows = 15))
        assertEquals("Sunday crew", roomTitle("Sunday crew", cols = 21, rows = 15))
    }

    @Test
    fun anUnnamedRoomIsCalledByItsPuzzlesTitleAsItsCardIs() {
        for (none in listOf(null, "", " ")) {
            assertEquals("Sunday, July 12, 2026", roomName(none, puzzleTitle = "Sunday, July 12, 2026"))
            assertEquals("Sunday crew", roomName("Sunday crew", puzzleTitle = none))
            assertNull(roomName(null, puzzleTitle = none))
        }
        assertEquals("Sunday crew", roomName("Sunday crew", puzzleTitle = "Themeless 12"))
    }

    // --- Clues: the bar's tag and its spoken line, the list's rows ---

    @Test
    fun theClueBarShowsTheShortTagAndSpeaksTheWholeName_copyCatalog() {
        val across = ActiveClue(number = 12, isAcross = true, prose = AnnotatedString("Sprint"))
        assertEquals(Copy.solve.clueTag(number = 12, direction = "across"), across.tag)
        assertEquals(
            Copy.solve.speech.clue(label = Copy.solve.clueName(number = 12, direction = "across"), clue = "Sprint"),
            clueBarSpeech(across),
        )
        val down = ActiveClue(number = 7, isAcross = false, prose = AnnotatedString("Is it here?"))
        assertEquals(Copy.solve.clueTag(number = 7, direction = "down"), down.tag)
        assertEquals(
            Copy.solve.speech.clue(label = Copy.solve.clueName(number = 7, direction = "down"), clue = "Is it here?"),
            clueBarSpeech(down),
        )
        // No clue on this axis: the message with nothing in it, the bar's empty state.
        assertEquals(Copy.solve.speech.clue(label = "", clue = ""), clueBarSpeech(null))
    }

    private fun row(number: Int, isAcross: Boolean, current: Boolean = false, dimmed: Boolean = false) =
        ClueBrowserRow(number, AnnotatedString("Steady flame"), isAcross, cells = listOf(0), current, isCrossing = false, isDimmed = dimmed, isReferenced = false)

    @Test
    fun aClueListRowSpeaksItsDirectionAndItsState_copyCatalog() {
        assertEquals(
            Copy.solve.speech.clue(label = Copy.solve.clueName(number = 7, direction = "across"), clue = "Steady flame"),
            clueRowSpeech(row(7, isAcross = true)),
        )
        assertEquals(
            Copy.solve.speech.clue(label = Copy.solve.clueName(number = 7, direction = "down"), clue = "Steady flame"),
            clueRowSpeech(row(7, isAcross = false)),
        )
        assertEquals(Copy.solve.clueList.current, clueRowState(row(7, true, current = true)))
        assertEquals(Copy.solve.clueList.filled, clueRowState(row(7, true, dimmed = true)))
        assertNull(clueRowState(row(7, true)))
    }

    @Test
    fun aRowYourClueNamesSaysSo_straightAfterItsName_Y20() {
        val named = row(17, isAcross = true).copy(isReferenced = true)
        assertEquals(
            Copy.solve.speech.linkedClue(label = Copy.solve.clueName(number = 17, direction = "across"), clue = "Steady flame"),
            clueRowSpeech(named),
        )
        assertEquals("17 Across, named by your clue. Steady flame", clueRowSpeech(named))
    }

    // --- The board and the keys ---

    @Test
    fun theCursorSpeaksItsSquareLetterAndDirection_copyCatalog() {
        assertEquals(
            Copy.solve.grid.cursor(row = 3, column = 4, letter = "A", direction = "across"),
            gridCursorDescription(row = 3, column = 4, letter = "A", isAcross = true),
        )
        assertEquals(
            Copy.solve.grid.cursor(row = 3, column = 4, letter = "HEART", direction = "down"),
            gridCursorDescription(row = 3, column = 4, letter = "HEART", isAcross = false),
        )
        assertEquals(
            Copy.solve.grid.cursorEmpty(row = 1, column = 15, direction = "down"),
            gridCursorDescription(row = 1, column = 15, letter = null, isAcross = false),
        )
    }

    @Test
    fun theRebusKeyAndFieldSpeakTheirState_copyCatalog() {
        assertEquals(Copy.solve.rebus.start, rebusKeyLabel(rebusActive = false))
        assertEquals(Copy.solve.rebus.commit, rebusKeyLabel(rebusActive = true))
        assertEquals(Copy.solve.rebus.speech.empty, rebusFieldSpeech(""))
        assertEquals(Copy.solve.rebus.speech.value(letters = "HEART"), rebusFieldSpeech("HEART"))
    }

    // --- The roster ---

    private fun member(name: String, connected: Boolean = true, host: Boolean = false, spectator: Boolean = false) =
        RosterMember("u", name, "", null, host, spectator, connected, null)

    @Test
    fun aBlankNameReadsUnnamedPersonInTheRowAndTheRemoveDialog_copyCatalog() {
        assertEquals("Ana", RosterList.displayName(member("Ana")))
        assertEquals(Copy.common.someone, RosterList.displayName(member(" ")))
        assertEquals(Copy.room.roster.remove.title(name = "Ana"), rosterRemoveTitle(member("Ana")))
        assertEquals(Copy.room.roster.remove.title(name = Copy.common.someone), rosterRemoveTitle(member("")))
    }

    // --- The facts sheet and the check control ---

    @Test
    fun theFactsSheetsSpokenLineFoldsItsPartsWithTheSeriesJoin_copyCatalog() {
        assertEquals(Copy.common.list.series(first = "Sunday crew", rest = "12:58"), factsAccessibilityLine("Sunday crew", "12:58", emptyList()))
        val checked = Copy.check.count(count = 2)
        assertEquals(
            Copy.common.list.series(
                first = "Sunday crew",
                rest = Copy.common.list.series(
                    first = "12:58",
                    rest = Copy.common.list.series(first = "Themeless 12", rest = Copy.common.list.series(first = "A. Setter", rest = checked)),
                ),
            ),
            factsAccessibilityLine("Sunday crew", "12:58", listOf("Themeless 12", "A. Setter"), checked),
        )
    }

    @Test
    fun theCheckRowTeachesTheGateThenTheHold_copyCatalog() {
        assertEquals(Copy.check.emptySquares(count = 1), FactsOperations.Check(emptyCells = 1).hint)
        assertEquals(Copy.check.emptySquares(count = 3), FactsOperations.Check(emptyCells = 3).hint)
        assertEquals(Copy.check.unavailable(count = 1), FactsOperations.Check(emptyCells = 1).unavailableDescription)
        assertEquals(Copy.check.unavailable(count = 17), FactsOperations.Check(emptyCells = 17).unavailableDescription)
        // Short of full the count wins; full and multiplayer teaches the hold; full and solo is bare.
        assertEquals(Copy.check.emptySquares(count = 2), checkRowTrailing(FactsOperations.Check(2), holdToPropose = false))
        assertEquals(Copy.check.hold.cue, checkRowTrailing(FactsOperations.Check(0), holdToPropose = true))
        assertNull(checkRowTrailing(FactsOperations.Check(0), holdToPropose = false))
    }
}
