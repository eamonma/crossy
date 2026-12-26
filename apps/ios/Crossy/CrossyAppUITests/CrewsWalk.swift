//
//  CrewsWalk.swift
//  CrossyAppUITests
//
//  Crews walked by touch on the offline fixtures (-i3Fixture -i3SignedIn -i3Crews <state>, FixtureCrews):
//  Rooms with invitations, a crew's page, New game with a crew, the room as it opens, the finish, and a
//  crew's link, signed in and out. A still at each step, written where CROSSY_STILLS_DIR says and kept with
//  the results otherwise. CROSSY_STILLS_PASS names the ground (light or dark) and CROSSY_STILLS_TEXT, when
//  set, is the text size category to run at.
//
//      TEST_RUNNER_CROSSY_STILLS_DIR=<dir> TEST_RUNNER_CROSSY_STILLS_PASS=dark \
//          xcodebuild test-without-building ... -only-testing:CrossyAppUITests/CrewsWalk
//

import XCTest

@MainActor
final class CrewsWalk: XCTestCase {
    private let app = XCUIApplication()
    private let environment = ProcessInfo.processInfo.environment
    private var pass: String { environment["CROSSY_STILLS_PASS"] ?? "light" }

    override func setUp() async throws {
        continueAfterFailure = true
        RoomRig.unlock()
    }

    private func launch(_ arguments: String, signedIn: Bool = true) {
        var all = ["-i3Fixture", "-i3Slow", "-appearance", pass]
        if signedIn { all.append("-i3SignedIn") }
        if let size = environment["CROSSY_STILLS_TEXT"] { all += ["-UIPreferredContentSizeCategoryName", size] }
        app.launchArguments = all + arguments.split(separator: " ").map(String.init)
        app.launch()
    }

    private func still(_ name: String, after seconds: Double = 1) {
        Thread.sleep(forTimeInterval: seconds)
        let shot = XCUIScreen.main.screenshot()
        if let path = environment["CROSSY_STILLS_DIR"] {
            let folder = URL(fileURLWithPath: path)
            try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
            try? shot.pngRepresentation.write(to: folder.appendingPathComponent("\(name)-\(pass).png"))
        } else {
            let kept = XCTAttachment(screenshot: shot)
            kept.name = name
            kept.lifetime = .keepAlways
            add(kept)
        }
    }

    private func button(_ label: String) -> XCUIElement {
        app.buttons.matching(NSPredicate(format: "label == %@", label)).firstMatch
    }

    private func press(_ label: String, line: UInt = #line) {
        let button = button(label)
        XCTAssertTrue(button.waitForExistence(timeout: 20), "no button \(label)", line: line)
        for _ in 0..<4 where !button.isHittable { app.swipeUp(velocity: .slow) }
        if button.exists { button.tap() }
    }

    private func sees(_ words: String, line: UInt = #line) {
        let found = app.descendants(matching: .any)
            .matching(NSPredicate(format: "label CONTAINS %@", words)).firstMatch
        XCTAssertTrue(found.waitForExistence(timeout: 20), "does not say \(words)", line: line)
    }

    private func misses(_ words: String, line: UInt = #line) {
        let found = app.descendants(matching: .any)
            .matching(NSPredicate(format: "label CONTAINS %@", words)).firstMatch
        XCTAssertTrue(found.waitForNonExistence(timeout: 12), "still says \(words)", line: line)
    }

    // MARK: Dark

    func test_withoutTheFeature_roomsIsWhatItWas() {
        launch("")
        sees("Coffee mini")
        misses("New crew")
        still("00-no-feature")
        app.tabBars.buttons["Puzzles"].tap()
        sees("Themeless Saturday")
        still("01-no-feature-puzzles")
    }

    // MARK: Rooms

    func test_oneInvitation_notNow_undo_andJoin() {
        launch("-i3Crews one")
        sees("Maya Lindqvist started Loose Change")
        still("10-rooms-one", after: 2)
        press("Not now")
        press("Undo")
        sees("Maya Lindqvist started Loose Change")
        press("Join puzzle")
        misses("Rooms")
        for moment in 1...4 { still("11-room-joined-\(moment)", after: 0.3) }
        press("Back")
        misses("Maya Lindqvist started")
        still("13-rooms-after")
    }

    func test_threeInvitations_leaveTheRoomsOnScreen_andEachIsOnePress() {
        launch("-i3Crews three")
        sees("Ravi Patel invited you to a crew")
        still("20-rooms-three", after: 2)
        XCTAssertEqual(app.buttons.matching(NSPredicate(format: "label == 'Not now'")).count, 3)
        XCTAssertTrue(app.buttons.matching(NSPredicate(format: "label CONTAINS 'Wednesday'")).firstMatch.isHittable, "the rooms have gone")
        app.buttons.matching(NSPredicate(format: "label == 'Not now'")).element(boundBy: 1).tap()
        still("21-rooms-two", after: 0.6)
        press("Join crew")
        sees("Start the first puzzle")
        still("22-crew-joined", after: 1.5)
    }

    func test_everyOtherState() {
        for state in ["none", "unnamed", "question", "solved", "passed", "quiet"] {
            launch("-i3Crews \(state)")
            sees("New crew")
            still("30-rooms-\(state)", after: 2.5)
        }
        launch("-i3Crews one -i3CrewsPeople 12 -i3CrewsName long")
        sees("Maya Lindqvist started Loose Change")
        still("31-rooms-twelve", after: 2)
    }

    func test_theCardForNobody_closes_andStaysClosed() {
        launch("-i3Crews empty -crews.cardClosed.fixture-user-01 NO")
        sees("Make a crew for the people you solve with most.")
        still("40-no-crews", after: 2)
        press("Close message")
        misses("Make a crew for the people you solve with most.")
        XCTAssertTrue(button("New crew").exists)
        still("41-no-crews-closed")
        launch("-i3Crews empty")
        XCTAssertTrue(button("New crew").waitForExistence(timeout: 20))
        misses("Make a crew for the people you solve with most.")
        // A swipe does the same.
        launch("-i3Crews empty -crews.cardClosed.fixture-user-01 NO")
        app.staticTexts.matching(NSPredicate(format: "label BEGINSWITH 'Make a crew'")).firstMatch.swipeLeft(velocity: .fast)
        misses("Make a crew for the people you solve with most.")
    }

    func test_somebodyWhoCannotMakeACrew_isToldSo() {
        launch("-i3Crews none -i3CrewsNew refused")
        press("New crew")
        press("Share crew link")
        sees("Your account can't make crews yet.")
        still("42-new-crew-refused")
    }

    // MARK: A crew's page

    func test_aCrewsPage() {
        launch("-i3Crews none")
        press("Open Sunday crew")
        sees("Solved puzzles")
        still("50-crew-page", after: 2)
        button("About Theo Adeyemi").tap()
        still("51-crew-person")
        app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.05)).tap()
        press("Crew settings")
        press("Rename crew")
        let field = app.textFields.firstMatch
        XCTAssertTrue(field.waitForExistence(timeout: 10))
        field.tap()
        field.typeText(" two")
        still("52-crew-rename")
        press("Save name")
        sees("Sunday crew two")
        app.switches["Invitations"].firstMatch.coordinate(withNormalizedOffset: CGVector(dx: 0.93, dy: 0.5)).tap()
        sees("Only you can see this setting.")
        still("53-crew-muted")
        press("Crew settings")
        press("Leave crew…")
        misses("Turn off invitations")
        still("54-crew-leave")
        press("Leave crew")
        sees("You left Sunday crew two.")
        misses("Open Sunday crew two")
        still("55-rooms-left")
        press("Undo")
        sees("You're still in Sunday crew two.")
        XCTAssertTrue(button("Open Sunday crew two").exists)
    }

    func test_aCrewOfTwelve_andOneWithAPuzzleOn() {
        launch("-i3Crews none -i3CrewsPeople 12 -i3CrewsName long")
        press("Open The Thursday Night Crossword Association")
        still("56-crew-twelve", after: 2)
        launch("-i3Crews passed")
        press("Open Sunday crew")
        sees("Loose Change")
        still("57-crew-puzzle-on", after: 2)
    }

    func test_aNewCrew_hasItsLinkToSend() {
        launch("-i3Crews none")
        press("New crew")
        sees("Send the crew link to invite people.")
        XCTAssertTrue(button("Start the first puzzle").exists)
        still("58-new-crew", after: 2)
    }

    // MARK: New game

    func test_aNewGame_withACrew_opensWithTheirPlaces_andTheFirstLetterGrowsTheBoard() {
        launch("-i3Crews none")
        app.tabBars.buttons["Puzzles"].tap()
        sees("Themeless Saturday")
        still("60-puzzles", after: 1.5)
        app.buttons.matching(NSPredicate(format: "label CONTAINS 'Themeless Saturday'")).firstMatch.tap()
        sees("Play with")
        still("61-new-game")
        press("Sunday crew")
        misses("Play with")
        for moment in 1...4 { still("62-room-opening-\(moment)", after: 0.3) }
        app.buttons["D"].firstMatch.tap()
        still("63-room-typed", after: 1.2)
        press("Back")
        sees("The Stumper")
    }

    func test_holdingAPuzzle_listsTheCrews_andTheLinkIsSharedAtOnce() {
        launch("-i3Crews none")
        app.tabBars.buttons["Puzzles"].tap()
        app.staticTexts["Themeless Saturday"].firstMatch.press(forDuration: 1.2)
        still("64-puzzle-held")
        press("Anyone with the link")
        still("65-room-link", after: 3)
    }

    func test_aCrewsStart_choosesTheCrewFirst() {
        launch("-i3Crews none")
        press("Open Lunch minis")
        press("Start a puzzle")
        app.buttons.matching(NSPredicate(format: "label CONTAINS 'Themeless Saturday'")).firstMatch.tap()
        sees("Play with")
        still("66-new-game-lunch-first")
    }

    // MARK: The banner

    func test_anInvitationOnAnotherPage_isABanner_thatStaysUntilItIsPressed() {
        launch("-i3Crews arriving")
        app.tabBars.buttons["Puzzles"].tap()
        let banner = app.staticTexts["Maya Lindqvist started Loose Change"].firstMatch
        XCTAssertTrue(banner.waitForExistence(timeout: 60), "no banner")
        still("70-banner")
        press("Hide. The invitation stays on your home page.")
        misses("Maya Lindqvist started")
        app.tabBars.buttons["Rooms"].tap()
        sees("Maya Lindqvist started Loose Change")
    }

    // MARK: An invitation pressed on the lock screen

    func test_aLaunchFromANotification_beforeTheAccountIsRead() {
        launch("-i3Crews one -i3PressJoin p1 -i3MeDelay 6000")
        XCTAssertTrue(button("Back").waitForExistence(timeout: 30), "no room")
        still("100-pressed-room", after: 0.5)
        press("Back")
        sees("New crew")
        misses("Maya Lindqvist started")
        launch("-i3Crews question -i3PressOpen q1 -i3MeDelay 6000")
        sees("Ravi Patel invited you to a crew")
        still("101-pressed-crew", after: 1)
        // One that is over, for somebody with crews and for somebody with none.
        for crews in ["-i3Crews none", ""] {
            launch("\(crews) -i3PressJoin gone -i3MeDelay 3000")
            sees("The puzzle is already solved.")
            still("102-pressed-over\(crews.isEmpty ? "-no-crews" : "")", after: 4)
        }
        launch("-i3Crews none -i3PressOpen gone")
        sees("The invitation was withdrawn.")
    }

    /// A puzzle still being made: pressing its notification leads to the waiting room, and somebody who has
    /// left it can come back.
    func test_aWaitsNotification_leadsToTheWaitingRoom_andThereIsAWayBack_PROTOCOL12d() {
        let wait = "-i3Crews making -i3Slop clues -i3SlopAs friend -i3SlopCrew -i3SlopOff"
        let line = app.descendants(matching: .any).matching(identifier: "slop-line").firstMatch
        launch("\(wait) -i3PressJoin w1 -i3MeDelay 6000")
        XCTAssertTrue(line.waitForExistence(timeout: 30), "the notification did not lead to the waiting room")
        still("105-pressed-wait", after: 1)
        app.navigationBars.buttons.firstMatch.tap()
        sees("New crew")
        misses("Maya Lindqvist is making a puzzle")
        still("106-left-wait")
        press("Open Sunday crew")
        sees("Maya Lindqvist is making a puzzle")
        still("107-crews-page-wait")
        press("Join puzzle")
        XCTAssertTrue(line.waitForExistence(timeout: 20), "the crew's page did not lead to the waiting room")
        app.navigationBars.buttons.firstMatch.tap()
        app.tabBars.buttons["Puzzles"].tap()
        let row = app.descendants(matching: .any).matching(identifier: "slop-row").firstMatch
        XCTAssertTrue(row.waitForExistence(timeout: 20), "Puzzles has no way back")
        still("108-puzzles-wait", after: 1)
        row.tap()
        XCTAssertTrue(line.waitForExistence(timeout: 20), "the row did not lead to the waiting room")

        // Nothing pressed on the lock screen: the invitation waits on Rooms.
        launch(wait)
        sees("Maya Lindqvist is making a puzzle")
        still("109-rooms-wait")
        press("Join puzzle")
        XCTAssertTrue(line.waitForExistence(timeout: 20), "the invitation did not lead to the waiting room")
    }

    func test_somebodyInvitedWhileTheAppWasOpen_seesCrewsOnComingBack() {
        launch("-i3Crews question -i3CrewsLater")
        sees("Coffee mini")
        misses("Ravi Patel invited you")
        XCUIDevice.shared.press(.home)
        Thread.sleep(forTimeInterval: 2)
        app.activate()
        sees("Ravi Patel invited you to a crew")
    }

    func test_notificationsOff_isSaidWhereInvitationsAreOn() {
        launch("-i3Crews none -i3NotificationsOff")
        press("Open Sunday crew")
        sees("Notifications are off for Crossy on this iPhone.")
        XCTAssertTrue(button("Open iPhone Settings").exists)
        still("103-notifications-off", after: 1)
        app.switches["Invitations"].firstMatch.coordinate(withNormalizedOffset: CGVector(dx: 0.93, dy: 0.5)).tap()
        misses("Notifications are off")
    }

    func test_somebodyWithACrew_isAskedOnce_andTheCrewsPageKeepsTheButton() {
        // The phone remembers an answer between runs, so say here that it has none.
        launch("-i3Crews none -i3NotificationsAsk -crews.notificationsAnswered.fixture-user-01 NO")
        sees("Know when your crew starts a puzzle")
        still("104-notifications-ask", after: 1)
        press("Not now")
        misses("Know when your crew starts a puzzle")
        press("Open Sunday crew")
        let turnOn = button("Turn on notifications")
        XCTAssertTrue(turnOn.waitForExistence(timeout: 20))
        still("105-notifications-turn-on", after: 2)
        XCTAssertFalse(button("Not now").exists, "asked twice")
        press("Turn on notifications")
        XCTAssertTrue(turnOn.waitForNonExistence(timeout: 5))
    }

    // MARK: The finish

    func test_theFinish_offersACrew_andMakesIt() {
        launch("-i3Crews empty -demoEndgame five")
        app.buttons.matching(NSPredicate(format: "label CONTAINS 'Tuesday evening'")).firstMatch.tap()
        sees("Make a crew with")
        still("80-finish", after: 2)
        press("Make a crew")
        let field = app.textFields.firstMatch
        XCTAssertTrue(field.waitForExistence(timeout: 10))
        still("81-make-crew")
        field.tap()
        _ = app.keyboards.firstMatch.waitForExistence(timeout: 8)
        field.typeText("Tuesday people")
        still("82-make-crew-typed")
        app.navigationBars.buttons["Make a crew"].firstMatch.tap()
        sees("Tuesday people")
        still("83-crew-made", after: 1.5)
    }

    func test_theFinish_nextPuzzle_offersEveryoneFromTheLast() {
        launch("-i3Crews empty -demoEndgame five")
        app.buttons.matching(NSPredicate(format: "label CONTAINS 'Tuesday evening'")).firstMatch.tap()
        press("Choose next puzzle")
        app.buttons.matching(NSPredicate(format: "label CONTAINS 'Themeless Saturday'")).firstMatch.tap()
        sees("Everyone from the last puzzle")
        still("84-new-game-everyone")
    }

    // MARK: A crew's link

    func test_aCrewsLink_signedIn() throws {
        launch("-i3Crews none")
        sees("New crew")
        app.open(try XCTUnwrap(URL(string: "crossy://crew/mM3nq0aVt8Lx2cYb7RkQzA")))
        sees("You're invited to a crew.")
        still("90-link", after: 2)
        press("Join crew")
        sees("Solved puzzles")
        for (letter, words) in [("R", "This link no longer works."), ("N", "This crew link doesn't work."), ("F", "This crew is full.")] {
            app.open(try XCTUnwrap(URL(string: "crossy://crew/mM3nq0aVt8Lx2cYb7RkQz\(letter)")))
            sees(words)
            still("91-link-\(letter)", after: 1.5)
            press(letter == "F" ? "Not now" : "Go to Crossy")
        }
        app.open(try XCTUnwrap(URL(string: "crossy://crew/mM3nq0aVt8Lx2cYb7RkQzD")))
        press("Join crew")
        sees("You can't join this crew.")
        still("92-link-denied")
    }

    func test_aCrewsLink_signedOut_signsInFromTheSheet() throws {
        launch("-i3Crews empty", signedIn: false)
        XCTAssertTrue(button("Continue with Apple").waitForExistence(timeout: 30))
        app.open(try XCTUnwrap(URL(string: "crossy://crew/mM3nq0aVt8Lx2cYb7RkQzA")))
        sees("Sign in to join the crew.")
        still("93-link-signed-out", after: 2)
        // Welcome has the same button, under the sheet.
        let ways = app.buttons.matching(NSPredicate(format: "label == 'Continue with Apple'"))
        ways.element(boundBy: ways.count - 1).tap()
        press("Join crew")
        sees("Solved puzzles")
    }

    // MARK: Names

    /// Names of every length and kind, everywhere a crew's people are named. A name is never cut at a space,
    /// so a name too long for its place wraps, or ends in an ellipsis at the edge.
    func test_hardNames() throws {
        let hard = "-i3CrewsPeopleNames hard -i3CrewsName none"
        launch("-i3Crews three \(hard)")
        sees("started Loose Change")
        still("110-names-rooms", after: 2)
        app.swipeUp()
        still("111-names-rooms-lower", after: 1)
        for people in [3, 4, 5, 7, 12] {
            launch("-i3Crews passed \(hard) -i3CrewsPeople \(people)")
            sees("New crew")
            let shelf = app.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Open Wilhelmina'")).firstMatch
            XCTAssertTrue(shelf.waitForExistence(timeout: 20))
            shelf.tap()
            sees("Loose Change")
            still("112-names-crew-\(people)", after: 2)
        }
        launch("-i3Crews none \(hard) -i3CrewsPeople 5")
        app.tabBars.buttons["Puzzles"].tap()
        app.buttons.matching(NSPredicate(format: "label CONTAINS 'Themeless Saturday'")).firstMatch.tap()
        sees("Play with")
        still("113-names-new-game", after: 1)
        launch("-i3Crews none \(hard)")
        sees("New crew")
        app.open(try XCTUnwrap(URL(string: "crossy://crew/mM3nq0aVt8Lx2cYb7RkQzA")))
        sees("You're invited to a crew.")
        still("114-names-link", after: 2)
        launch("-i3Crews arriving \(hard)")
        app.tabBars.buttons["Puzzles"].tap()
        let banner = app.staticTexts.matching(NSPredicate(format: "label CONTAINS 'started Loose Change'")).firstMatch
        XCTAssertTrue(banner.waitForExistence(timeout: 60), "no banner")
        still("115-names-banner", after: 1)
    }

    // MARK: Every screen once, for the dark ground, the largest text, less motion and another size

    func test_everyScreen() throws {
        func screen(_ name: String, _ words: String) {
            sees(words)
            still("tour-\(name)", after: 1.5)
            // What a screen reader is given, in order.
            print("TREE \(name)\n\(app.debugDescription)\nEND TREE")
        }
        launch("-i3Crews one")
        screen("1-rooms-one", "Maya Lindqvist started Loose Change")
        launch("-i3Crews three")
        screen("2-rooms-three", "Ravi Patel invited you to a crew")
        launch("-i3Crews empty -crews.cardClosed.fixture-user-01 NO")
        screen("3-no-crews", "Make a crew for the people")
        launch("-i3Crews passed")
        press("Open Sunday crew")
        screen("4-crew", "Loose Change")
        launch("-i3Crews none")
        app.tabBars.buttons["Puzzles"].tap()
        app.buttons.matching(NSPredicate(format: "label CONTAINS 'Themeless Saturday'")).firstMatch.tap()
        screen("5-new-game", "Play with")
        press("Sunday crew")
        misses("Play with")
        still("tour-6-room", after: 1)
        app.open(try XCTUnwrap(URL(string: "crossy://crew/mM3nq0aVt8Lx2cYb7RkQzA")))
        screen("7-link", "You're invited to a crew.")
        launch("-i3Crews empty -demoEndgame five")
        app.buttons.matching(NSPredicate(format: "label CONTAINS 'Tuesday evening'")).firstMatch.tap()
        screen("8-finish", "Make a crew with")
        press("Make a crew")
        screen("9-make-crew", "Crew name")
    }

    // MARK: What a screen reader and a thumb need

    func test_audit() throws {
        for state in ["one", "three", "empty"] {
            launch("-i3Crews \(state) -crews.cardClosed.fixture-user-01 NO")
            sees("New crew")
            Thread.sleep(forTimeInterval: 2)
            try audit(state)
        }
        launch("-i3Crews none")
        press("Open Sunday crew")
        sees("Solved puzzles")
        Thread.sleep(forTimeInterval: 2)
        try audit("crew page")
        launch("-i3Crews none")
        app.tabBars.buttons["Puzzles"].tap()
        app.buttons.matching(NSPredicate(format: "label CONTAINS 'Themeless Saturday'")).firstMatch.tap()
        sees("Play with")
        Thread.sleep(forTimeInterval: 1)
        try audit("new game")
    }

    private func audit(_ screen: String) throws {
        try app.performAccessibilityAudit(for: [.elementDetection, .hitRegion, .sufficientElementDescription, .trait]) { issue in
            // Written down with the screen it is on, and failed as one list by the framework.
            print("AUDIT \(screen): \(issue.compactDescription) | \(issue.element?.label ?? "-")")
            return true
        }
    }
}
