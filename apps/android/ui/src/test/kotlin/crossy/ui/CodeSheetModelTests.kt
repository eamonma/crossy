package crossy.ui

import androidx.compose.ui.geometry.Offset
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotEquals
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

// The camera sheet's model (CodeSheetModel), the one Join a room and Show on a TV share. Twin of iOS
// CodeSheetModelTests: the squares keep only what a code can hold, the last square sends, a scan
// takes the typed path once per code, a refused code stands until the next key, and an accepted one
// closes the sheet by itself after a held beat.

/** What the sheet was asked to send, and what it is told back. */
private class Wire {
    val sent = ArrayList<String>()
    var answer: CodeAnswer = CodeAnswer.Accepted
    var done = 0
    val held = ArrayList<Long>()
    var gate: CompletableDeferred<Unit>? = null

    suspend fun send(code: String): CodeAnswer {
        sent += code
        gate?.await()
        return answer
    }
}

class CodeSheetModelTests {
    private fun sheet(
        scope: CoroutineScope,
        wire: Wire,
        rule: CodeRule = CodeRule.SCREEN,
        incomplete: String? = "Six characters.",
        standing: CodeSheetModel.Standing? = null,
        camera: CodeCamera? = null,
    ) = CodeSheetModel(
        rule = rule,
        incomplete = incomplete,
        standing = standing,
        camera = camera,
        doneHoldMillis = 700,
        scope = scope,
        send = { wire.send(it) },
        onDone = { wire.done += 1 },
        wait = { wire.held += it },
    )

    private fun camera(allowed: Boolean) = CodeCamera(authority = { allowed })

    private fun TestScope.settle() = runCurrent()

    // ---- The squares -----------------------------------------------------------------------------

    @Test
    fun theSquaresKeepOnlyWhatACodeCanHold_INV1() = runTest {
        val wire = Wire()
        val model = sheet(this, wire)
        model.typed("a")
        assertEquals("A", model.code, "ASCII upper case as typed")
        // O and 0 are in no TV code; a space is not a square.
        model.typed("AO0 b")
        assertEquals("AB", model.code)
        // A Turkish dotless i is not an I, and I is in no code either (INV-1).
        model.typed("ABıi")
        assertEquals("AB", model.code)
        assertEquals(emptyList<String>(), wire.sent)
    }

    @Test
    fun theLastSquareSends_once() = runTest {
        val wire = Wire()
        val model = sheet(this, wire)
        model.typed("ABC34")
        assertEquals(emptyList<String>(), wire.sent, "five squares send nothing")
        model.typed("ABC347")
        settle()
        assertEquals(listOf("ABC347"), wire.sent)
    }

    @Test
    fun aPastedTvLinkFillsTheSquaresAndSends() = runTest {
        val wire = Wire()
        val model = sheet(this, wire)
        model.typed("https://crossy.ing/tv/abc347")
        settle()
        assertEquals("ABC347", model.code)
        assertEquals(listOf("ABC347"), wire.sent)
    }

    @Test
    fun anInviteCodeIsEightSquaresInTwoFours() = runTest {
        val wire = Wire()
        val model = sheet(this, wire, rule = CodeRule.INVITE)
        assertEquals(listOf(4, 4), CodeRule.INVITE.groups)
        assertEquals(listOf(3, 3), CodeRule.SCREEN.groups)
        model.typed("ab23-cd4")
        assertEquals("AB23CD4", model.code)
        assertEquals(emptyList<String>(), wire.sent)
        model.typed("AB23CD45")
        settle()
        assertEquals(listOf("AB23CD45"), wire.sent)
    }

    @Test
    fun aPastedInviteLinkIsItsCode() = runTest {
        val wire = Wire()
        val model = sheet(this, wire, rule = CodeRule.INVITE, incomplete = null)
        model.typed("https://crossy.ing/ab23cd45")
        settle()
        assertEquals(listOf("AB23CD45"), wire.sent)
    }

    @Test
    fun returnOnAShortCodeSaysWhatIsMissing_andSendsNothing() = runTest {
        val wire = Wire()
        val model = sheet(this, wire)
        model.typed("ABC")
        model.submitted()
        settle()
        assertEquals(CodePhase.Refused("Six characters."), model.phase)
        assertEquals(emptyList<String>(), wire.sent)
        // The next key takes the sentence down and keeps what was typed.
        model.typed("ABC3")
        assertEquals(CodePhase.Entering, model.phase)
        assertEquals("ABC3", model.code)
    }

    @Test
    fun returnOnAShortCodeIsNothingWhereTheSheetHasNoWordsForIt() = runTest {
        val wire = Wire()
        val model = sheet(this, wire, rule = CodeRule.INVITE, incomplete = null)
        model.typed("AB23")
        model.submitted()
        assertEquals(CodePhase.Entering, model.phase)
    }

    // ---- Sending ---------------------------------------------------------------------------------

    @Test
    fun whileACodeIsOnItsWayTheSquaresAreHeld() = runTest {
        val wire = Wire()
        wire.gate = CompletableDeferred()
        val model = sheet(this, wire)
        model.typed("ABC347")
        settle()
        assertEquals(CodePhase.Sending, model.phase)
        model.typed("ABC34")
        model.scanned("https://crossy.ing/tv/TVK479")
        model.submitted()
        assertEquals("ABC347", model.code, "nothing edits a code in flight")
        wire.gate!!.complete(Unit)
        settle()
        assertEquals(listOf("ABC347"), wire.sent, "and nothing sends a second one")
    }

    // ---- Refused ---------------------------------------------------------------------------------

    @Test
    fun aRefusedCodeStandsWithItsSentence() = runTest {
        val wire = Wire()
        wire.answer = CodeAnswer.Refused("That code didn't work.", final = false)
        val model = sheet(this, wire)
        model.typed("ABC347")
        settle()
        assertEquals(CodePhase.Refused("That code didn't work."), model.phase)
        assertEquals("ABC347", model.code, "the code stays to be read against the TV")
        assertTrue(model.stale)
        assertEquals(1, model.refusals)
        assertEquals(0, wire.done)
    }

    @Test
    fun theNextKeyAfterARefusalStartsOver() = runTest {
        val wire = Wire()
        wire.answer = CodeAnswer.Refused("That code didn't work.", final = false)
        val model = sheet(this, wire)
        model.typed("ABC347")
        settle()
        // The field holds six characters; a seventh key arrives after them.
        model.typed("ABC347T")
        assertEquals("T", model.code)
        assertEquals(CodePhase.Entering, model.phase)
        assertFalse(model.stale)
    }

    @Test
    fun deleteAfterARefusalEditsTheCodeThatStands() = runTest {
        val wire = Wire()
        wire.answer = CodeAnswer.Refused("That code didn't work.", final = false)
        val model = sheet(this, wire)
        model.typed("ABC347")
        settle()
        model.typed("ABC34")
        assertEquals("ABC34", model.code)
        assertEquals(CodePhase.Entering, model.phase)
        assertFalse(model.stale)
        // Finishing it again sends it again.
        wire.answer = CodeAnswer.Accepted
        model.typed("ABC349")
        settle()
        assertEquals(listOf("ABC347", "ABC349"), wire.sent)
    }

    @Test
    fun returnSendsARefusedCodeAgain() = runTest {
        val wire = Wire()
        wire.answer = CodeAnswer.Refused("Couldn't reach the TV.", final = false)
        val model = sheet(this, wire)
        model.typed("ABC347")
        settle()
        wire.answer = CodeAnswer.Accepted
        model.submitted()
        settle()
        assertEquals(listOf("ABC347", "ABC347"), wire.sent)
        assertEquals(CodePhase.Done, model.phase)
    }

    @Test
    fun aFinalRefusalIsNeverAskedAgain_typedOrScanned() = runTest {
        val wire = Wire()
        wire.answer = CodeAnswer.Refused("The host removed you.", final = true)
        val model = sheet(this, wire, rule = CodeRule.INVITE, incomplete = null)
        model.typed("AB23CD45")
        settle()
        assertEquals(listOf("AB23CD45"), wire.sent)
        model.submitted()
        settle()
        model.scanned("https://crossy.ing/AB23CD45")
        settle()
        // Typed afresh, square by square.
        model.typed("AB23CD45A")
        model.typed("AB23CD45")
        settle()
        assertEquals(listOf("AB23CD45"), wire.sent, "the same answer costs no second request")
        assertEquals(CodePhase.Refused("The host removed you."), model.phase)
    }

    // ---- Scanning --------------------------------------------------------------------------------

    @Test
    fun aScanTakesTheTypedPath_oneTryPerCode() = runTest {
        val wire = Wire()
        wire.answer = CodeAnswer.Refused("That code didn't work.", final = false)
        val model = sheet(this, wire)
        model.scanned("https://crossy.ing/tv/abc347")
        settle()
        assertEquals("ABC347", model.code, "the squares show what the camera read")
        assertEquals(1, model.locks)
        // The same code still in front of the lens.
        model.scanned("https://crossy.ing/tv/abc347")
        model.scanned("ABC 347")
        settle()
        assertEquals(listOf("ABC347"), wire.sent)
        assertEquals(1, model.locks)
    }

    @Test
    fun whatReadsAsNoCodeIsPassedOver() = runTest {
        val wire = Wire()
        val model = sheet(this, wire)
        model.typed("AB")
        // A room's invite QR, a menu, a Wi-Fi card.
        model.scanned("https://crossy.ing/AB23CD45")
        model.scanned("WIFI:S:cafe;T:WPA;P:secret;;")
        settle()
        assertEquals(emptyList<String>(), wire.sent)
        assertEquals("AB", model.code, "and what was typed is left alone")
        assertEquals(0, model.locks)
    }

    // ---- Accepted --------------------------------------------------------------------------------

    @Test
    fun anAcceptedCodeClosesTheSheetByItself_afterTheHeldBeat() = runTest {
        val wire = Wire()
        wire.gate = CompletableDeferred()
        val model = sheet(this, wire)
        model.typed("ABC347")
        settle()
        assertEquals(0, wire.done, "nothing closes while the code is on its way")
        wire.gate!!.complete(Unit)
        settle()
        assertEquals(CodePhase.Done, model.phase)
        assertEquals(listOf(700L), wire.held, "the result is shown before it leaves")
        assertEquals(1, wire.done, "the sheet is asked to close, once")
    }

    @Test
    fun onceDoneNothingSendsAgain() = runTest {
        val wire = Wire()
        val model = sheet(this, wire)
        model.typed("ABC347")
        settle()
        model.scanned("https://crossy.ing/tv/TVK479")
        model.typed("TVK479")
        model.submitted()
        settle()
        assertEquals(listOf("ABC347"), wire.sent)
        assertEquals(1, wire.done)
    }

    @Test
    fun aSheetClosedByHandDuringTheBeatIsNotClosedAgain() = runTest {
        val wire = Wire()
        lateinit var model: CodeSheetModel
        model = CodeSheetModel(
            rule = CodeRule.SCREEN,
            incomplete = null,
            doneHoldMillis = 700,
            scope = this,
            send = { wire.send(it) },
            onDone = { wire.done += 1 },
            // The person swipes the sheet down while the result is showing.
            wait = { model.closed() },
        )
        model.typed("ABC347")
        settle()
        assertEquals(CodePhase.Done, model.phase)
        assertEquals(0, wire.done, "a sheet already gone is not closed a second time")
    }

    // ---- A code that arrives already refused -----------------------------------------------------

    @Test
    fun aStandingCodeOpensWithItsSentence_andSendsNothing() = runTest {
        val wire = Wire()
        val model = sheet(
            this, wire, rule = CodeRule.INVITE, incomplete = null,
            standing = CodeSheetModel.Standing("AB23CD45", "That code doesn't match any room.", final = false),
        )
        settle()
        assertEquals("AB23CD45", model.code)
        assertEquals(CodePhase.Refused("That code doesn't match any room."), model.phase)
        assertTrue(model.stale)
        assertEquals(emptyList<String>(), wire.sent)
    }

    // ---- The camera ------------------------------------------------------------------------------

    @Test
    fun withNoCameraTheSheetIsTheSquaresAlone() = runTest {
        val model = sheet(this, Wire())
        assertEquals(CodeCameraStanding.NONE, model.camera)
        model.lookForCamera()
        assertEquals(CodeCameraStanding.NONE, model.camera)
    }

    @Test
    fun theCameraIsAskedForWhenTheSheetOpens() = runTest {
        val wire = Wire()
        val allowed = sheet(this, wire, camera = camera(allowed = true))
        assertEquals(CodeCameraStanding.PROBING, allowed.camera, "the window holds its place while Android asks")
        allowed.lookForCamera()
        assertEquals(CodeCameraStanding.LIVE, allowed.camera)
        val refused = sheet(this, wire, camera = camera(allowed = false))
        refused.lookForCamera()
        assertEquals(CodeCameraStanding.DENIED, refused.camera)
    }

    @Test
    fun aStandingCodeNeverAsksForTheCamera() = runTest {
        // A tapped invite link that failed opens the sheet: no camera prompt for a link.
        val model = sheet(
            this, Wire(), rule = CodeRule.INVITE, incomplete = null,
            standing = CodeSheetModel.Standing("AB23CD45", "No.", final = false),
            camera = camera(allowed = true),
        )
        model.lookForCamera()
        assertEquals(CodeCameraStanding.NONE, model.camera)
    }

    // ---- Zoom and focus --------------------------------------------------------------------------

    @Test
    fun theReachComesFromTheCamera() = runTest {
        val model = sheet(this, Wire(), camera = camera(allowed = true))
        model.zoomReached(12f)
        assertEquals(8f, model.zoom.reach)
    }

    @Test
    fun theZoomIsBackAt1xEachTimeTheSheetOpens() = runTest {
        val model = sheet(this, Wire(), camera = camera(allowed = true))
        model.zoomReached(8f)
        model.pinchBegan()
        model.pinched(3f)
        model.tapped(10f, 10f, 100f, 100f)
        assertEquals(3f, model.zoom.factor)

        model.opened()
        assertEquals(1f, model.zoom.factor)
        assertEquals(8f, model.zoom.reach, "the camera's reach is the camera's, not the sheet's")
        assertFalse(model.zoom.pinching)
        assertFalse(model.readoutShown)
        assertNull(model.focus, "a fresh sheet lets the lens focus by itself")
        assertNull(model.focusMark)
        settle()
        assertNull(model.focus)
    }

    @Test
    fun theReadoutShowsOnlyWhileAPinch_thenLingersABeat() = runTest {
        val wire = Wire()
        val model = sheet(this, wire, camera = camera(allowed = true))
        model.zoomReached(8f)
        model.doubleTapped()
        assertFalse(model.readoutShown, "a double-tap shows no readout")

        model.pinchBegan()
        model.pinched(1.3f)
        assertTrue(model.readoutShown)
        model.pinchEnded()
        assertTrue(model.readoutShown, "the readout outlasts the fingers by a beat")
        settle()
        assertFalse(model.readoutShown)
        assertEquals(listOf(CodeZoom.READOUT_LINGER_MS), wire.held)
    }

    @Test
    fun aPinchDuringTheLingerKeepsTheReadout() = runTest {
        lateinit var model: CodeSheetModel
        var pinchedAgain = false
        model = CodeSheetModel(
            rule = CodeRule.SCREEN, incomplete = null, camera = camera(allowed = true),
            doneHoldMillis = 700, scope = this, send = { CodeAnswer.Accepted }, onDone = {},
            wait = {
                // The fingers come back before the first linger is out.
                if (!pinchedAgain) {
                    pinchedAgain = true
                    model.pinchBegan()
                }
            },
        )
        model.zoomReached(8f)
        model.pinchBegan()
        model.pinchEnded()
        settle()
        assertTrue(model.readoutShown, "an older linger never hides a pinch in progress")
        model.pinchEnded()
        settle()
        assertFalse(model.readoutShown)
    }

    @Test
    fun aTapFocusesThere_marksItForABeat_thenTheLensFocusesByItselfAgain() = runTest {
        val wire = Wire()
        val model = sheet(this, wire, camera = camera(allowed = true))
        model.tapped(30f, 60f, 300f, 200f)

        val focus = model.focus
        assertNotNull(focus, "the first tap focuses at once")
        assertEquals(0.1f, focus!!.x, 1e-6f)
        assertEquals(0.3f, focus.y, 1e-6f)
        assertEquals(Offset(30f, 60f), model.focusMark)

        settle()
        assertNull(model.focusMark)
        assertNull(model.focus, "after the hold the lens is back to focusing by itself")
        assertEquals(listOf(CodeFocus.MARK_LINGER_MS, CodeFocus.HOLD_MS - CodeFocus.MARK_LINGER_MS), wire.held)
    }

    @Test
    fun aSecondTapIsANewFocus_andTheFirstTapsBeatClearsNothingOfIt() = runTest {
        lateinit var model: CodeSheetModel
        var tappedAgain = false
        val marks = ArrayList<Offset?>()
        model = CodeSheetModel(
            rule = CodeRule.SCREEN, incomplete = null, camera = camera(allowed = true),
            doneHoldMillis = 700, scope = this, send = { CodeAnswer.Accepted }, onDone = {},
            wait = {
                if (!tappedAgain) {
                    tappedAgain = true
                    model.tapped(80f, 20f, 100f, 100f)
                }
                marks += model.focusMark
            },
        )
        model.tapped(10f, 10f, 100f, 100f)
        val first = model.focus

        settle()
        val second = Offset(80f, 20f)
        assertEquals(listOf(second, second, null), marks, "the first tap's beat left the second's mark")
        assertNull(model.focus)

        // Two taps at one place are still two focuses: the camera sees each.
        model.tapped(10f, 10f, 100f, 100f)
        assertNotEquals(first, model.focus)
    }

    @Test
    fun aTapOnAnEmptyPictureFocusesNowhere() = runTest {
        val model = sheet(this, Wire(), camera = camera(allowed = true))
        model.tapped(0f, 0f, 0f, 0f)
        assertNull(model.focus)
        assertNull(model.focusMark)
    }

    @Test
    fun theModelPassesAScreenReadersStepsAndADoubleTapToTheZoom() = runTest {
        val model = sheet(this, Wire(), camera = camera(allowed = true))
        model.zoomReached(8f)
        model.zoomIn()
        model.zoomIn()
        assertEquals(4f, model.zoom.factor)
        model.zoomOut()
        assertEquals(2f, model.zoom.factor)
        model.doubleTapped()
        assertEquals(1f, model.zoom.factor)
    }
}
