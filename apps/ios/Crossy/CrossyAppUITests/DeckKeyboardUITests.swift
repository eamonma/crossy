//
//  DeckKeyboardUITests.swift
//  CrossyAppUITests
//
//  The deck as the system keyboard (apps/ios/DESIGN.md §4; CrossyUI's DeckClaim). The deck
//  draws in the room and claims the keyboard's frame through an empty input view, so the
//  system rests Picture in Picture and FaceTime above it. These tests hold both halves on
//  a simulator. The system really publishes the room's frame as the keyboard's whenever
//  the deck stands, and never otherwise. And the deck is still the room's own view: the
//  keyboard's window draws nothing over it, its keys take the first touch through the
//  claim, nothing moves when the claim comes or goes, it leaves with the room on a pop
//  and comes back with a cancelled swipe.
//
//  Each test also walks one of the ways a real input view classically goes wrong (a
//  backdrop over the keys, a dead first tap, a jump on return from the home screen or a
//  sheet), because the earlier attempt at this died of one of them.
//
//  Picture in Picture itself is a device check: the simulator does not support it.
//

import XCTest

@MainActor
final class DeckKeyboardUITests: XCTestCase {
    /// A rig for one test. A failed wait ends the test: every later step would fail on it.
    private func room(_ arguments: [String]) -> RoomRig {
        continueAfterFailure = false
        return RoomRig(arguments)
    }

    /// The claim as it must stand whenever the deck does: the published frame, nothing
    /// drawn, no system keyboard, and the room's furniture where it was.
    private func assertClaimStands(
        _ rig: RoomRig, frame: CGRect? = nil, furniture: [CGRect]? = nil,
        _ when: String, file: StaticString = #filePath, line: UInt = #line
    ) {
        let claim = rig.waitForKeyboard(file: file, line: line)
        if let frame {
            XCTAssertEqual(claim, frame, "the claim moved \(when)", file: file, line: line)
        }
        rig.eventually("the claim draws nothing \(when)", file: file, line: line) {
            rig.claimDrawsNothing()
        }
        XCTAssertEqual(
            rig.app.keyboards.count, 0, "a system keyboard stands \(when)",
            file: file, line: line)
        if let furniture {
            XCTAssertEqual(
                rig.furniture, furniture, "the room moved \(when)", file: file, line: line)
        }
    }

    /// Keep what the screen shows now with the test's results, for the eye.
    private func snap(_ name: String) {
        let attachment = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        attachment.name = name
        attachment.lifetime = .keepAlways
        add(attachment)
    }

    /// A key under the claim takes its touch: the next letter lands in the word.
    private func assertTypes(
        _ rig: RoomRig, _ letter: String, _ when: String,
        file: StaticString = #filePath, line: UInt = #line
    ) {
        let before = rig.slotValue
        rig.press(letter, file: file, line: line)
        rig.eventually("\(letter) lands \(when)", file: file, line: line) {
            rig.slotValue != before && rig.slotValue.contains(letter)
        }
    }

    // MARK: - Arrival

    /// A cold launch into a room. The published frame runs edge to edge and to the screen's
    /// bottom, and its top is where it must be for a floating window to rest on the clue
    /// slot's bottom edge: the system's margin below it (SystemPictureInPicture, 68 pt).
    /// So the frame holds the lower rows and the verb row, and neither the clue slot nor
    /// the top letter row. The keyboard's window draws nothing, and the very first tap
    /// types, on a key outside the frame, on one inside it and on one its top edge crosses.
    func test_coldLaunch_theClaimStandsUnseen_andTheFirstTapTypes() {
        let rig = room(RoomRig.demoRoom)
        rig.app.launch()
        rig.waitForDeck()

        let claim = rig.waitForKeyboard()
        let screen = rig.screen
        XCTAssertEqual(claim.minX, 0, accuracy: 1)
        XCTAssertEqual(claim.width, screen.width, accuracy: 1)
        XCTAssertEqual(claim.maxY, screen.maxY, accuracy: 1)
        XCTAssertEqual(claim.minY, rig.slot.frame.maxY + 68, accuracy: 1.5)
        XCTAssertGreaterThan(claim.minY, rig.key("Q").frame.minY, "the claim's top left the deck")
        XCTAssertFalse(claim.intersects(rig.key("Q").frame), "the claim holds the top row")
        for label in ["Z", "M", "Rebus", "React", "Direction", "Next clue"] {
            XCTAssertTrue(
                claim.contains(rig.key(label).frame), "\(label) sits outside the claim")
        }
        assertClaimStands(rig, "at rest")
        snap("the room at rest, the claim up")
        // For the record, not asserted: the system's own stand-in for this keyboard in the
        // app's text effects window.
        let standIn = rig.app.otherElements["inputView"].firstMatch
        print("system stand-in:", standIn.exists ? "\(standIn.frame)" : "none", "claim:", claim)
        assertTypes(rig, "D", "on the first tap (the claim's top edge crosses this row)")
        assertTypes(rig, "E", "on a key above the claim")
        assertTypes(rig, "M", "on a key inside the claim")
    }

    /// The rest line (Debug builds, `-debug.pipRestLine YES`, or the link
    /// `crossy://debug?pipRestLine=1` on a phone): a hairline with its top edge on the clue
    /// slot's bottom edge, which is where a floating window's bottom edge should land. It
    /// takes no touches, and the frame the system publishes is the system's margin below it.
    func test_restLine_isDrawnOnTheClueSlotsBottomEdge() {
        let rig = room(RoomRig.demoRoom + ["-debug.pipRestLine", "YES"])
        rig.app.launch()
        rig.waitForDeck()
        let claim = rig.waitForKeyboard()

        let line = rig.app.descendants(matching: .any)["pip-rest-line"].firstMatch
        XCTAssertTrue(line.waitForExistence(timeout: 20), "the rest line is not drawn")
        XCTAssertEqual(line.frame.minY, rig.slot.frame.maxY, accuracy: 0.6)
        XCTAssertEqual(line.frame.width, rig.screen.width, accuracy: 1)
        XCTAssertLessThan(line.frame.minY, rig.key("Q").frame.minY)
        XCTAssertEqual(claim.minY - line.frame.minY, 68, accuracy: 1.5)
        snap("the rest line")
        assertTypes(rig, "D", "with the rest line drawn")
    }

    /// Without the switch the line is not there.
    func test_restLine_isOffByDefault() {
        let rig = room(RoomRig.demoRoom)
        rig.app.launch()
        rig.waitForDeck()
        rig.waitForKeyboard()
        XCTAssertFalse(rig.app.descendants(matching: .any)["pip-rest-line"].firstMatch.exists)
    }

    /// The clue slot is outside the published frame and owes it nothing: it reads the
    /// clue, a tap opens the clue list over the keys, and a tap closes it, with the claim
    /// standing unmoved throughout.
    func test_clueSlot_standsOutsideTheClaim_andOpensTheList() {
        let rig = room(RoomRig.demoRoom)
        rig.app.launch()
        rig.waitForDeck()
        let claim = rig.waitForKeyboard()

        XCTAssertFalse(claim.intersects(rig.slot.frame))
        XCTAssertTrue(rig.slotValue.contains("Across"), "the slot does not read its clue")
        // The open list adds its rows, one button a clue.
        let buttons = rig.app.buttons.count
        rig.press("Clue")
        rig.eventually("the clue list opens over the keys") { rig.app.buttons.count > buttons }
        XCTAssertEqual(rig.keyboardFrame, claim, "the claim moved under the clue list")
        rig.press("Clue")
        rig.eventually("the clue list closes") { rig.app.buttons.count == buttons }
        assertClaimStands(rig, frame: claim, "after the clue list")
        assertTypes(rig, "D", "after the clue list")
    }

    /// The withheld birth (`-demoOpening`): nothing is claimed while the board and the
    /// deck are withheld, and the claim arrives with them on the settle beat. The probe
    /// says when a frame first stood, so the test does not race the launch.
    func test_arrival_theClaimArrivesWithTheDeck() {
        let hold = 8.0
        let rig = room(RoomRig.demoRoom + ["-demoOpening", "\(Int(hold * 1000))"])
        rig.app.launch()

        rig.waitForDeck(timeout: 90)
        assertClaimStands(rig, "after the settle beat")
        guard let first = rig.firstKeyboardAfter else {
            return XCTFail("no frame was ever published")
        }
        XCTAssertGreaterThanOrEqual(first, hold - 0.5, "the claim arrived before the deck did")
        assertTypes(rig, "D", "after the settle beat")
    }

    // MARK: - The deck is still the room's

    /// Rebus entry composes in the slot through the same keys, and the claim's frame is
    /// the same before, during and after.
    func test_rebus_composesThroughTheClaim_andTheFrameHolds() {
        let rig = room(RoomRig.demoRoom)
        rig.app.launch()
        rig.waitForDeck()
        let claim = rig.waitForKeyboard()
        let furniture = rig.furniture

        rig.press("Rebus")
        for letter in ["H", "E", "A", "R", "T"] { rig.press(letter) }
        rig.eventually("the entry composes") { rig.slotValue.contains("HEART") }
        assertClaimStands(rig, frame: claim, furniture: furniture, "while composing")

        rig.press("Commit rebus")
        rig.eventually("the entry commits") { rig.key("Rebus").exists }
        assertClaimStands(rig, frame: claim, furniture: furniture, "after the commit")
    }

    /// The verb row and the reaction fan are the claim's too: a verb key steps the clue
    /// and the fan opens in the row, with nothing in the way.
    func test_verbRowAndFan_workThroughTheClaim() {
        let rig = room(RoomRig.demoRoom)
        rig.app.launch()
        rig.waitForDeck()
        let claim = rig.waitForKeyboard()

        let first = rig.slotValue
        rig.press("Next clue")
        rig.eventually("the clue steps") { rig.slotValue != first }
        rig.press("Direction")
        rig.eventually("the direction turns") {
            (rig.key("Direction").value as? String) == "Down"
        }
        rig.press("React")
        rig.eventually("the fan stands open") {
            (rig.key("React").value as? String).map { !$0.isEmpty } ?? false
        }
        XCTAssertEqual(rig.keyboardFrame, claim)
    }

    // MARK: - Leaving and coming back

    /// The back button pops the room: the claim goes with it and the list underneath
    /// never keeps a keyboard. Entering again claims again, and the first tap types.
    func test_pop_releasesTheClaim_andTheNextVisitClaimsAgain() {
        let rig = room(RoomRig.fixtureShell)
        rig.app.launch()
        rig.openFirstRoom()
        rig.waitForDeck()
        let claim = rig.waitForKeyboard()

        rig.key("Back").tap()
        rig.eventually("the room left") { !rig.key("Q").exists }
        snap("popped to the list")
        rig.waitForNoKeyboard()

        rig.openFirstRoom()
        rig.waitForDeck()
        assertClaimStands(rig, frame: claim, "on the second visit")
        assertTypes(rig, "D", "on the second visit")
    }

    /// The edge swipe: a swipe that is cancelled keeps the room and its claim; one that
    /// commits pops the room and releases it.
    func test_swipeBack_cancelledKeepsTheClaim_committedReleasesIt() {
        let rig = room(RoomRig.fixtureShell)
        rig.app.launch()
        rig.openFirstRoom()
        rig.waitForDeck()
        let claim = rig.waitForKeyboard()
        let furniture = rig.furniture

        // A short pull, released: the pop cancels.
        rig.edgeSwipe(to: 0.25, velocity: 150, hold: 0.5)
        rig.waitForDeck()
        assertClaimStands(rig, frame: claim, furniture: furniture, "after a cancelled swipe")
        assertTypes(rig, "D", "after a cancelled swipe")

        // A full swipe: the room pops.
        rig.edgeSwipe(to: 0.95, velocity: 900, hold: 0)
        rig.waitForNoKeyboard()
        rig.eventually("the room left") { !rig.key("Q").exists }
    }

    /// The home screen and back, then Control Center down and up: the claim stands again
    /// each time, unseen, nothing has moved, and the first tap types.
    func test_leavingTheAppAndReturning_theClaimReturnsUnseen() {
        let rig = room(RoomRig.demoRoom)
        rig.app.launch()
        rig.waitForDeck()
        let claim = rig.waitForKeyboard()
        let furniture = rig.furniture

        XCUIDevice.shared.press(.home)
        sleep(3)
        rig.app.activate()
        rig.waitForDeck()
        snap("back from the home screen")
        assertClaimStands(rig, frame: claim, furniture: furniture, "back from the home screen")
        assertTypes(rig, "D", "back from the home screen")

        // Control Center: pulled down from the top trailing corner, then dismissed.
        let springboard = XCUIApplication(bundleIdentifier: "com.apple.springboard")
        let corner = springboard.coordinate(withNormalizedOffset: CGVector(dx: 0.92, dy: 0.005))
        corner.press(
            forDuration: 0.1,
            thenDragTo: springboard.coordinate(withNormalizedOffset: CGVector(dx: 0.92, dy: 0.6)),
            withVelocity: 600, thenHoldForDuration: 0.2)
        sleep(2)
        snap("Control Center over the room")
        springboard.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.97)).tap()
        sleep(1)
        rig.app.activate()
        rig.waitForDeck()
        assertClaimStands(rig, frame: claim, furniture: furniture, "after Control Center")
        assertTypes(rig, "A", "after Control Center")
    }

    /// The side button: locked, woken and unlocked, the claim stands again unseen and the
    /// first tap types. (The simulator's lock button has no public test API; the runner's
    /// own selector is used when it is there, and the test skips when it is not.)
    func test_lockAndUnlock_theClaimReturnsUnseen() throws {
        let lock = NSSelectorFromString("pressLockButton")
        guard XCUIDevice.shared.responds(to: lock) else {
            throw XCTSkip("this runner cannot press the lock button")
        }
        let rig = room(RoomRig.demoRoom)
        rig.app.launch()
        rig.waitForDeck()
        let claim = rig.waitForKeyboard()
        let furniture = rig.furniture
        // Never leave the simulator locked for the next test.
        addTeardownBlock { @MainActor in RoomRig.unlock() }

        XCUIDevice.shared.perform(lock)
        sleep(3)
        XCUIDevice.shared.perform(lock)
        sleep(2)
        RoomRig.unlock()
        sleep(2)
        rig.app.activate()
        rig.waitForDeck()
        snap("unlocked")
        assertClaimStands(rig, frame: claim, furniture: furniture, "after unlocking")
        assertTypes(rig, "D", "after unlocking")
    }

    /// The system's own surfaces over the room. The facts sheet takes the claim away (a
    /// keyboard under a sheet lifts it) and its leaving brings the claim back; the roster
    /// and share menus stand over a claim that does not move; the system share sheet
    /// comes and goes. After each, the claim is unseen and the first tap types.
    func test_systemSurfacesOverTheRoom_theClaimComesBackUnseen() {
        let rig = room(RoomRig.demoRoom)
        rig.app.launch()
        rig.waitForDeck()
        let claim = rig.waitForKeyboard()
        let furniture = rig.furniture

        // The facts sheet, from the time pill.
        let pill = rig.app.buttons.matching(
            NSPredicate(format: "label BEGINSWITH 'Shared time'")
        ).firstMatch
        XCTAssertTrue(pill.waitForExistence(timeout: 20))
        pill.tap()
        rig.waitForNoKeyboard()
        snap("facts sheet over the room")
        rig.tapAbove()
        assertClaimStands(rig, frame: claim, furniture: furniture, "after the facts sheet")
        assertTypes(rig, "D", "after the facts sheet")

        // The roster menu: a system menu over a claim that stays where it is.
        rig.app.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Roster'"))
            .firstMatch.tap()
        sleep(2)
        snap("roster menu over the room")
        XCTAssertEqual(rig.keyboardFrame, claim, "the claim moved under the roster menu")
        rig.dismissMenu(showing: rig.rosterMenuMarker)
        assertClaimStands(rig, frame: claim, furniture: furniture, "after the roster menu")
        assertTypes(rig, "A", "after the roster menu")

        // The share menu, then the system share sheet out of it.
        rig.app.buttons["Share"].firstMatch.tap()
        let send = rig.app.buttons["Share…"].firstMatch
        XCTAssertTrue(send.waitForExistence(timeout: 20), "the share menu never opened")
        XCTAssertEqual(rig.keyboardFrame, claim, "the claim moved under the share menu")
        send.tap()
        sleep(5)
        snap("share sheet over the room")
        // The share sheet covers the screen: its own close button dismisses it.
        let close = rig.app.buttons["Close"].firstMatch
        if close.waitForExistence(timeout: 10) {
            close.tap()
        } else {
            rig.app.windows.firstMatch
                .coordinate(withNormalizedOffset: CGVector(dx: 0.905, dy: 0.115)).tap()
        }
        sleep(2)
        rig.waitForDeck()
        assertClaimStands(rig, frame: claim, furniture: furniture, "after the share sheet")
        assertTypes(rig, "S", "after the share sheet")
    }

    /// A deep link's push (a plain push, the window possibly not key yet): the deck and
    /// its claim come up.
    func test_deepLink_theClaimComesUpOnTheInvitePush() {
        let rig = room(RoomRig.fixtureShell)
        rig.app.launch()
        XCTAssertTrue(rig.app.wait(for: .runningForeground, timeout: 60))
        rig.waitForNoKeyboard(timeout: 40)

        rig.app.open(URL(string: "crossy://game?code=ABCD2345")!)
        rig.waitForDeck(timeout: 60)
        assertClaimStands(rig, "after the invite's push")
        assertTypes(rig, "D", "after the invite's push")
    }

    // MARK: - The device's own moves

    /// The phone is portrait only; turning it moves nothing and the claim holds.
    func test_rotation_theClaimHolds() {
        let rig = room(RoomRig.demoRoom)
        rig.app.launch()
        rig.waitForDeck()
        let claim = rig.waitForKeyboard()
        let furniture = rig.furniture

        XCUIDevice.shared.orientation = .landscapeLeft
        sleep(3)
        assertClaimStands(rig, frame: claim, furniture: furniture, "turned on its side")
        XCUIDevice.shared.orientation = .portrait
        sleep(2)
        assertClaimStands(rig, frame: claim, furniture: furniture, "turned back")
        assertTypes(rig, "D", "turned back")
    }

    /// A hardware keyboard types through the same responder that holds the claim, and the
    /// deck stays on screen and keeps typing by touch, as it did before the claim.
    func test_hardwareKeyboard_typesBesideTheDeck() {
        let rig = room(RoomRig.demoRoom)
        rig.app.launch()
        rig.waitForDeck()
        rig.waitForKeyboard()
        let furniture = rig.furniture

        let before = rig.slotValue
        rig.app.typeKey("s", modifierFlags: [])
        rig.eventually("the hardware letter lands") {
            rig.slotValue != before && rig.slotValue.contains("S")
        }
        // Whether the system keeps publishing a frame beside a hardware keyboard is its
        // own choice; the deck must not care either way.
        print("keyboard frame beside a hardware keyboard:", rig.keyboardFrame as Any)
        XCTAssertEqual(rig.furniture, furniture, "the room moved for a hardware keyboard")
        XCTAssertTrue(rig.claimDrawsNothing())
        assertTypes(rig, "D", "by touch, after a hardware key")
    }

    /// The keyboard's window offers accessibility nothing of its own: no system keyboard,
    /// no system keys, and the deck's keys still in the tree by name. (What VoiceOver's
    /// touch finds under a claim cannot be asked here, which is why the room publishes no
    /// frame at all while VoiceOver runs: DeckClaimTests.)
    func test_accessibility_noSystemKeyboardStandsInTheTree() {
        let rig = room(RoomRig.demoRoom)
        rig.app.launch()
        rig.waitForDeck()
        rig.waitForKeyboard()

        XCTAssertEqual(rig.app.keyboards.count, 0)
        XCTAssertEqual(rig.app.keys.count, 0, "system keyboard keys stand over the deck")
        for label in ["Q", "D", "M", "Rebus", "Delete", "React", "Previous clue", "Direction"] {
            XCTAssertEqual(rig.key(label).elementType, .button, "\(label) left the tree")
        }
        XCTAssertTrue(rig.slot.exists)
    }

    // MARK: - The fail-safe

    /// A keyboard window that will not stand clear of the deck (`-deckClaimRefused` reads
    /// every check closed, as a reshaped future system would): the room drops the frame
    /// and is the room it was before the claim. No keyboard stands, nothing is drawn over
    /// the deck, and it types.
    func test_failSafe_aWindowThatWillNotStandClear_costsTheFrameNeverTheTyping() {
        let rig = room(RoomRig.demoRoom + ["-deckClaimRefused"])
        rig.app.launch()
        rig.waitForDeck()

        // The frame may stand for the moment it takes two readings to refuse it.
        sleep(5)
        rig.waitForNoKeyboard(timeout: 40)
        sleep(3)
        XCTAssertNil(rig.keyboardFrame, "the refused frame came back")
        XCTAssertTrue(rig.claimDrawsNothing())
        assertTypes(rig, "D", "with the frame refused")
        assertTypes(rig, "A", "with the frame refused")
    }

    // MARK: - States without the deck

    /// A spectator has no deck, so nothing is claimed.
    func test_spectator_claimsNothing() {
        let rig = room(RoomRig.demoRoom + ["-i2cSpectator"])
        rig.app.launch()
        XCTAssertTrue(rig.app.wait(for: .runningForeground, timeout: 60))
        XCTAssertTrue(rig.key("React").waitForExistence(timeout: 60))
        sleep(3)
        rig.waitForNoKeyboard()
        XCTAssertFalse(rig.key("Q").exists)
    }

    /// The endgame handover: a live completion retires the deck and the claim goes back
    /// to the system with it.
    func test_completion_releasesTheClaimWithTheDeck() {
        let rig = room(RoomRig.demoRoom + ["-i2dComplete"])
        rig.app.launch()
        XCTAssertTrue(rig.key("Back").waitForExistence(timeout: 60))
        rig.eventually("the deck retires", timeout: 120) { !rig.key("Q").exists }
        rig.waitForNoKeyboard()
    }
}
