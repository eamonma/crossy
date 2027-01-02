//
//  WideHomeWalk.swift
//  CrossyAppUITests
//
//  The home of a wide window, walked on the offline fixtures (-i3Fixture -i3SignedIn -i3Rooms <which>, FixtureHome):
//  every way into a room and out of it, and what is beside the list after. It needs an iPad, and skips on anything
//  narrower. Stills go where CROSSY_STILLS_DIR says, as CrewsWalk's do.
//

import XCTest

@MainActor
final class WideHomeWalk: XCTestCase {
    private let app = XCUIApplication()
    private let environment = ProcessInfo.processInfo.environment

    override func setUp() async throws {
        continueAfterFailure = false
        RoomRig.unlock()
        XCUIDevice.shared.orientation = environment["CROSSY_STILLS_UPRIGHT"] == nil ? .landscapeLeft : .portrait
    }

    private func launch(_ arguments: String) throws {
        app.launchArguments =
            ["-i3Fixture", "-i3SignedIn", "-appearance", environment["CROSSY_STILLS_PASS"] ?? "light"] + RoomRig.noKeyboard
            + arguments.split(separator: " ").map(String.init)
        app.launch()
        XCTAssertTrue(app.wait(for: .runningForeground, timeout: 60))
        guard app.windows.firstMatch.frame.width >= 720 else { throw XCTSkip("a wide window only") }
    }

    private func still(_ name: String, after seconds: Double = 0.8) {
        guard let path = environment["CROSSY_STILLS_DIR"] else { return }
        Thread.sleep(forTimeInterval: seconds)
        let folder = URL(fileURLWithPath: path)
        try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        try? XCUIScreen.main.screenshot().pngRepresentation.write(to: folder.appendingPathComponent("\(name).png"))
    }

    // MARK: What is on the screen

    private func button(_ words: String) -> XCUIElement {
        app.buttons.matching(NSPredicate(format: "label CONTAINS %@", words)).firstMatch
    }
    private func exactly(_ label: String) -> XCUIElement {
        app.buttons.matching(NSPredicate(format: "label == %@", label)).firstMatch
    }
    /// A room in the list, or the crew in its row.
    private func row(_ words: String) -> XCUIElement { button(words) }
    private var open: XCUIElement { exactly("Open puzzle") }
    private var newGame: XCUIElement { app.buttons["home-new-game"] }
    private var back: XCUIElement { app.navigationBars.buttons["Back"].firstMatch }

    private func sees(_ element: XCUIElement, _ what: String, line: UInt = #line) {
        XCTAssertTrue(element.waitForExistence(timeout: 25), what, line: line)
    }
    /// The table beside the list is this room's.
    private func table(is name: String, line: UInt = #line) {
        let title = app.descendants(matching: .any).matching(
            NSPredicate(format: "identifier == 'home-table' AND label BEGINSWITH %@", name)).firstMatch
        sees(title, "the table is not \(name)'s", line: line)
        sees(open, "no Open puzzle", line: line)
    }
    private func marked(_ words: String, line: UInt = #line) {
        let chosen = expectation(for: NSPredicate(format: "isSelected == true"), evaluatedWith: row(words))
        XCTAssertEqual(XCTWaiter().wait(for: [chosen], timeout: 10), .completed, "\(words) is not marked", line: line)
    }
    /// A room has the whole window: its letter keys are there, and can be pressed.
    private func inRoom(line: UInt = #line) {
        let key = app.buttons["Q"].firstMatch
        guard key.waitForExistence(timeout: 25) else {
            return XCTFail("no letter keys. On the screen: \(RoomRig.buttons(app))", line: line)
        }
        let isUp = expectation(for: NSPredicate(format: "isHittable == true"), evaluatedWith: key)
        XCTAssertEqual(XCTWaiter().wait(for: [isUp], timeout: 10), .completed, "the room is not in front", line: line)
    }
    private func leave(line: UInt = #line) {
        inRoom(line: line)
        sees(back, "no way back", line: line)
        back.tap()
        sees(newGame, "back is not home", line: line)
    }

    // MARK: A press, and back

    /// For a film of it: out of the table's board and back, out of a row, and out of a crew's puzzle.
    func test_film() throws {
        try launch("-i3Rooms some -i3Crews one")
        table(is: "Tuesday evening")
        Thread.sleep(forTimeInterval: 2)
        open.tap()
        Thread.sleep(forTimeInterval: 3)
        leave()
        Thread.sleep(forTimeInterval: 2)
        row("Lunch in the park").tap()
        Thread.sleep(forTimeInterval: 3)
        leave()
        Thread.sleep(forTimeInterval: 2)
    }

    func test_homeOpensOnTheRoomPlayedLast_onePressOpensARoom_andBackLeavesItChosen() throws {
        try launch("-i3Rooms some -i3Crews none")
        table(is: "Tuesday evening")
        marked("Tuesday evening")
        still("home")
        row("Lunch in the park").tap()
        inRoom()
        still("room", after: 2)
        leave()
        table(is: "Lunch in the park")
        marked("Lunch in the park")
        still("home-after-a-room")
        open.tap()
        leave()
        table(is: "Lunch in the park")
    }

    func test_aCrew_andItsRoom_andBackIsTheCrew() throws {
        try launch("-i3Rooms some -i3Crews none")
        sees(button("Open Sunday crew"), "no crew in the list")
        button("Open Sunday crew").tap()
        sees(app.staticTexts["Solved puzzles"], "no crew's page")
        sees(newGame, "the list has gone")
        still("crew")
        exactly("Start a puzzle").tap()
        sees(app.staticTexts["Puzzles"], "no puzzles")
        still("puzzles-for-a-crew")
        row("Coffee mini").tap()
        leave()
        table(is: "Coffee mini")
    }

    func test_newGame_opensItsRoom_andBackIsThePuzzles() throws {
        try launch("-i3Rooms some")
        sees(newGame, "no New game")
        newGame.tap()
        sees(app.staticTexts["Puzzles"], "no puzzles")
        still("puzzles")
        button("New game: ").tap()
        inRoom()
        still("new-game-room", after: 2)
        back.tap()
        still("new-game-back")
        sees(app.staticTexts["Puzzles"], "back is not the puzzles")
    }

    // MARK: From outside

    /// A link pressed somewhere else, with the app as it is: `app.open` starts the app again.
    private func press(link: String) throws {
        XCUIDevice.shared.system.open(try XCTUnwrap(URL(string: link)))
        let asks = XCUIApplication(bundleIdentifier: "com.apple.springboard").buttons["Open"]
        if asks.waitForExistence(timeout: 5) { asks.tap() }
    }

    func test_aLink_warm_andInTheMiddleOfAnotherRoom_andBackIsHomeWithItsRoomChosen() throws {
        try launch("-i3Rooms some -i3Crews none")
        table(is: "Tuesday evening")
        try press(link: "crossy://room/home-nine")
        inRoom()
        try press(link: "crossy://room/home-alone")
        Thread.sleep(forTimeInterval: 2)
        leave()
        table(is: "Coffee mini")
        button("Open Sunday crew").tap()
        sees(app.staticTexts["Solved puzzles"], "no crew's page")
        try press(link: "crossy://room/home-solved-2")
        leave()
        table(is: "Sunday call")
        sees(exactly("Watch replay"), "a solved room has its replay")
        still("solved")
    }

    func test_aLink_cold_opensItsRoom_andBackIsHomeWithItChosen() throws {
        try launch("-i3Rooms some")
        app.terminate()
        // It starts the app, with what it was last launched with.
        app.open(try XCTUnwrap(URL(string: "crossy://room/home-nine")))
        leave()
        table(is: "Lunch in the park")
    }

    func test_aDeadLinkSaysSoOverARoom_andACodeThatWorksOpensItsRoom() throws {
        try launch("-i3Rooms some")
        table(is: "Tuesday evening")
        row("Lunch in the park").tap()
        inRoom()
        try press(link: "crossy://game?code=22222222")
        let code = app.textFields["Invite code or link"]
        sees(code, "the dead link said nothing")
        XCTAssertTrue(app.buttons["Q"].exists, "the room has gone from under the sheet")
        still("dead-link")
        code.tap()
        code.typeText("AB23CD45")
        XCTAssertTrue(code.waitForNonExistence(timeout: 20))
        leave()
    }

    func test_anInvitationPressedOnTheLockScreen_opensItsRoom() throws {
        try launch("-i3Rooms some -i3Crews one -i3PressJoin p1 -i3MeDelay 3000")
        inRoom()
        leave()
        sees(open, "no table")
    }

    func test_invitationsAreAtTheTopOfTheList_whateverIsBesideIt() throws {
        try launch("-i3Rooms some -i3Crews one")
        sees(exactly("Join puzzle"), "no invitation")
        still("invited")
        newGame.tap()
        sees(app.staticTexts["Puzzles"], "no puzzles")
        XCTAssertTrue(exactly("Join puzzle").exists)
        exactly("Join puzzle").tap()
        inRoom()
    }

    // MARK: Rooms that go, and no connection

    func test_aChosenRoomThatHasGone_givesWayToTheNext() throws {
        try launch("-i3Rooms leaving")
        sees(row("The Thursday Night"), "no second room")
        row("The Thursday Night").tap()
        leave()
        table(is: "Lunch in the park")
        XCTAssertFalse(row("The Thursday Night").exists)
    }

    func test_withNoConnection_theLastListStays_andSaysSo() throws {
        try launch("-i3Rooms offline")
        table(is: "Tuesday evening")
        open.tap()
        leave()
        let said = app.staticTexts.matching(NSPredicate(format: "label CONTAINS 'connection'")).firstMatch
        sees(said, "it does not say there is no connection")
        table(is: "Tuesday evening")
        still("offline")
    }

    // MARK: How much there is

    func test_nothingYet_isAnEmptyTableAndThreeWaysToBegin() throws {
        try launch("-i3Rooms none -i3Crews empty")
        sees(exactly("Join a room"), "no way to join")
        XCTAssertTrue(exactly("New crew").exists)
        still("first-day")
        exactly("New game").tap()
        sees(app.staticTexts["Puzzles"], "no puzzles")
    }

    func test_twoHundredRooms_aSearchFindsOneNotYetRead() throws {
        try launch("-i3Rooms 200")
        table(is: "Room 1")
        let field = app.searchFields.firstMatch
        sees(field, "no search")
        field.tap()
        field.typeText("Room 187")
        sees(row("Room 187"), "it found nothing")
        still("search")
        row("Room 187").tap()
        leave()
        table(is: "Room 187")
    }

    // MARK: A keyboard

    func test_theArrowsChoose_returnOpens_andCommandKeys() throws {
        try launch("-i3Rooms some")
        table(is: "Tuesday evening")
        app.typeKey(.downArrow, modifierFlags: [])
        still("one-arrow")
        table(is: "The Thursday Night")
        app.typeKey(.downArrow, modifierFlags: [])
        table(is: "Lunch in the park")
        marked("Lunch in the park")
        // "\n" is the Return key, and `.return` presses nothing.
        app.typeKey("\n", modifierFlags: [])
        still("return", after: 2)
        inRoom()
        app.typeKey("[", modifierFlags: .command)
        table(is: "Lunch in the park")
        app.typeKey("n", modifierFlags: .command)
        sees(app.staticTexts["Puzzles"], "Command-N is not New game")
        app.typeKey("f", modifierFlags: .command)
        let isTyping = expectation(
            for: NSPredicate(format: "hasKeyboardFocus == true"), evaluatedWith: app.searchFields.firstMatch)
        XCTAssertEqual(XCTWaiter().wait(for: [isTyping], timeout: 10), .completed, "Command-F did not go to the search")
        app.typeText("coffee")
        sees(row("Coffee mini"), "Command-F did not search")
        XCTAssertFalse(row("Lunch in the park").exists)
    }

    // MARK: The window

    /// FixtureWindow goes on to its next size each time the app comes back.
    private func nextWindow() {
        XCUIDevice.shared.press(.home)
        Thread.sleep(forTimeInterval: 1)
        app.activate()
        Thread.sleep(forTimeInterval: 1)
    }

    func test_aWindowMadeNarrow_isThePhonesAppAtTheSamePlace_andWideAgain() throws {
        try launch("-i3Rooms some -i3Crews none -i3Window 1100x760,605x760,1100x760")
        sees(button("Open Sunday crew"), "no crew in the list")
        button("Open Sunday crew").tap()
        sees(app.staticTexts["Solved puzzles"], "no crew's page")
        nextWindow()
        still("narrow-crew")
        sees(app.staticTexts["Solved puzzles"], "the crew's page has gone")
        sees(app.tabBars.firstMatch, "not the phone's app")
        nextWindow()
        sees(newGame, "not the wide home")
        sees(app.staticTexts["Solved puzzles"], "the crew's page has gone")
    }

    func test_aWindowMadeNarrowUnderARoom_keepsTheRoom_andBackIsThePhonesHome() throws {
        try launch("-i3Rooms some -i3Crews none -i3Window 1100x760,605x760")
        table(is: "Tuesday evening")
        open.tap()
        inRoom()
        nextWindow()
        inRoom()
        still("narrow-room")
        // The fixture's small window is not the screen's, and the room's keyboard has moved its bar, so back is by key.
        // An app that has just come back gives its menus no key before the first one that is typed.
        app.typeKey("a", modifierFlags: [])
        app.typeKey("[", modifierFlags: .command)
        still("narrow-home")
        sees(app.tabBars.firstMatch, "back is not the phone's home")
    }

    // MARK: A screen reader

    /// Everything has a name and is large enough to press.
    func test_aScreenReader_hasANameForEverything() throws {
        try launch("-i3Rooms some -i3Crews one")
        table(is: "Tuesday evening")
        var found: [String] = []
        // Not `.elementDetection`: the names round the table are drawn, and the table says them in words.
        try app.performAccessibilityAudit(for: [.hitRegion, .sufficientElementDescription, .trait]) { issue in
            found.append("\(issue.detailedDescription): \(issue.element?.label ?? "-") \(issue.element?.frame ?? .zero) type \(issue.auditType.rawValue)")
            return true
        }
        XCTAssertEqual(found, [])
    }

    // MARK: The phone's pages, in a wide window

    /// Stills alone, for looking at: each page opens and can be left.
    func test_thePhonesPages() throws {
        try launch("-i3Rooms some -i3Crews none -i3CrewsPeople 12 -i3CrewsName long -i3CrewsSolved 40 -demoCamera invite")
        sees(button("Open The Thursday Night"), "no crew")
        button("Open The Thursday Night").tap()
        sees(app.staticTexts["Solved puzzles"], "no crew's page")
        still("page-crew-of-twelve", after: 2)
        exactly("Share crew link").tap()
        still("page-share-crew", after: 3)
        app.launch()
        sees(exactly("Join a room"), "no Join")
        exactly("Join a room").tap()
        still("page-join", after: 3)
        app.launch()
        sees(newGame, "no New game")
        newGame.tap()
        sees(button("New game: "), "no puzzles")
        button("New game: ").tap()
        still("page-new-game", after: 2)
        try launch("-i3Rooms some -i3Crews none -i3CrewsName none")
        sees(exactly("New crew"), "no New crew")
        exactly("New crew").tap()
        still("page-new-crew", after: 2)
        button("Open Maya").tap()
        still("page-crew-with-no-name", after: 2)
    }
}
