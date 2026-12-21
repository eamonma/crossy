//
//  DeckMotionWalks.swift
//  CrossyAppUITests
//
//  The deck's motion, walked by hand for a screen recording: the room's arrival, the back
//  button's pop, the edge swipe (cancelled, then committed), rebus entry, the withheld
//  birth's settle beat and the endgame handover. Each walk holds still for a few seconds
//  before its first move so a recording can be cut on the stillness, and asserts only that
//  the room got where the walk was going. They read no probe, so the same walks run against
//  any build of the app:
//
//      xcrun simctl io <device> recordVideo walk.mp4 &
//      xcodebuild test-without-building ... -only-testing:CrossyAppUITests/DeckMotionWalks/<walk>
//

import XCTest

@MainActor
final class DeckMotionWalks: XCTestCase {
    private func room(_ arguments: [String]) -> RoomRig {
        continueAfterFailure = false
        return RoomRig(arguments, probe: false)
    }

    /// The stillness a recording is cut on.
    private func hold(_ seconds: UInt32 = 3) { sleep(seconds) }

    private func enterFirstRoom(_ rig: RoomRig) {
        XCTAssertTrue(
            rig.app.scrollViews.firstMatch.buttons.firstMatch.waitForExistence(timeout: 90),
            "the Rooms list never arrived")
        hold()
        rig.openFirstRoom()
        rig.waitForDeck(timeout: 60)
    }

    /// A card tap: the room zooms out of its card and the deck arrives with it. Then the
    /// back button: the room pours back and the deck leaves with it.
    func test_walk_arrivalThenPop() {
        let rig = room(RoomRig.fixtureShell)
        rig.app.launch()
        enterFirstRoom(rig)
        hold()
        rig.key("Back").tap()
        rig.eventually("the room left") { !rig.key("Q").exists }
        hold(2)
    }

    /// The edge swipe: pulled a third of the way and let go (the room comes back whole),
    /// then pulled across (the room leaves, the deck with it, under the finger).
    func test_walk_swipeBack() {
        let rig = room(RoomRig.fixtureShell)
        rig.app.launch()
        enterFirstRoom(rig)
        hold()
        rig.edgeSwipe(to: 0.3, velocity: 120, hold: 0.6)
        rig.waitForDeck()
        hold(2)
        rig.edgeSwipe(to: 0.9, velocity: 160, hold: 0.4)
        rig.eventually("the room left") { !rig.key("Q").exists }
        hold(2)
    }

    /// Rebus entry: the entry composes in the lens beside its square, key by key, and is written.
    func test_walk_rebus() {
        let rig = room(RoomRig.demoRoom)
        rig.app.launch()
        rig.waitForDeck()
        hold()
        rig.press("Rebus")
        for letter in ["H", "E", "A", "R", "T"] { rig.press(letter) }
        rig.eventually("the entry composes") { rig.slotValue.contains("HEART") }
        hold(1)
        rig.press("Done")
        rig.eventually("the entry commits") { rig.key("Rebus").exists }
        hold(2)
    }

    /// A system menu over the room, dismissed, then a key: the first tap after the menu
    /// types. (No probe, so this holds main and the claim build to the same behaviour.)
    func test_walk_menuThenKey() {
        let rig = room(RoomRig.demoRoom)
        rig.app.launch()
        rig.waitForDeck()
        hold()
        rig.app.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Roster'"))
            .firstMatch.tap()
        hold(2)
        rig.dismissMenu(showing: rig.rosterMenuMarker)
        hold(2)
        let before = rig.slotValue
        rig.press("A")
        sleep(3)
        let afterOne = rig.slotValue
        rig.press("S")
        sleep(3)
        let afterTwo = rig.slotValue
        print("MENU-THEN-KEY before:", before, "| after A:", afterOne, "| after S:", afterTwo)
        XCTAssertNotEqual(afterOne, before, "the first tap after the menu typed nothing")
        XCTAssertNotEqual(afterTwo, afterOne, "the second tap after the menu typed nothing")
    }

    /// The clue slot: a tap opens the clue list over the keys and a tap closes it. (No
    /// probe, so this holds main and the claim build to the same behaviour.)
    func test_walk_clueList() {
        let rig = room(RoomRig.demoRoom)
        rig.app.launch()
        rig.waitForDeck()
        hold()
        // The open list adds its rows, one button a clue.
        let buttons = rig.app.buttons.count
        rig.press("Clue")
        rig.eventually("the clue list opens over the keys") { rig.app.buttons.count > buttons }
        hold(2)
        rig.press("Clue")
        rig.eventually("the clue list closes") { rig.app.buttons.count == buttons }
        hold(2)
    }

    /// The withheld birth: the board and the clue slot fade in place and the deck rises
    /// from the screen's bottom edge, on one beat.
    func test_walk_settleBeat() {
        let rig = room(RoomRig.demoRoom + ["-demoOpening", "9000"])
        rig.app.launch()
        rig.waitForDeck(timeout: 60)
        hold()
    }

    /// The endgame handover: the room completes, the deck retires and the endgame takes
    /// the keyboard's space.
    func test_walk_endgameHandover() {
        let rig = room(RoomRig.demoRoom + ["-i2dComplete"])
        rig.app.launch()
        XCTAssertTrue(rig.key("Back").waitForExistence(timeout: 60))
        rig.eventually("the deck retires", timeout: 120) { !rig.key("Q").exists }
        hold(6)
    }
}
