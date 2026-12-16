//
//  ShowOnTVStills.swift
//  CrossyAppUITests
//
//  Show on a TV's stills, walked through the offline demo room with the TV stand-in
//  (-demoScreens one, RoomScreensStandIn): the share menu's TV and its row, the sheet with the
//  code field (the simulator has no camera, so the window holds Join's denied sentence), a code
//  refused, a code accepted with the TV listed and Disconnect, and the menu's TV opened to
//  Disconnect. Every code is typed here, as a member would. Evidence only: it asserts only that
//  each step landed, and runs only when told where to write. The pass names the ground, pinned
//  with the app's -appearance argument, so one run per ground:
//
//      TEST_RUNNER_CROSSY_STILLS_DIR=<dir> TEST_RUNNER_CROSSY_STILLS_PASS=dark \
//          xcodebuild test-without-building ... -only-testing:CrossyAppUITests/ShowOnTVStills
//

import XCTest

@MainActor
final class ShowOnTVStills: XCTestCase {
    private let app = XCUIApplication()
    private var directory = URL(fileURLWithPath: "/")
    private var pass = "light"

    func test_stills() throws {
        let environment = ProcessInfo.processInfo.environment
        guard let path = environment["CROSSY_STILLS_DIR"] else {
            throw XCTSkip("set CROSSY_STILLS_DIR to take the stills")
        }
        pass = environment["CROSSY_STILLS_PASS"] ?? "light"
        continueAfterFailure = false
        directory = URL(fileURLWithPath: path)
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)

        RoomRig.unlock()
        app.launchArguments = ["-demoRoom", "-demoScreens", "one", "-appearance", pass]
        app.launch()

        // The share menu: the TV another member put the room on, and Show on a TV.
        let share = app.buttons["Share"]
        XCTAssertTrue(share.waitForExistence(timeout: 60), "the share pill never stood")
        sleep(2)
        share.tap()
        let show = app.buttons["Show on a TV"]
        XCTAssertTrue(show.waitForExistence(timeout: 10), "the menu offers no Show on a TV")
        sleep(1)
        save("1-menu")

        // The sheet, the field empty.
        show.tap()
        let field = app.textFields["Code on the TV"]
        XCTAssertTrue(field.waitForExistence(timeout: 10), "the sheet has no code field")
        sleep(2)
        save("2-sheet")

        // A code that names no TV.
        field.tap()
        field.typeText("xyz 347\n")
        sleep(3)
        XCTAssertTrue(
            text(containing: "didn't work").waitForExistence(timeout: 10), "no refusal")
        dismissKeyboard()
        save("3-refused")

        // A code the stand-in takes: the result, then the TV joins the list.
        // A tap mid-text drops the cursor there: tap at the field's end, then delete it all.
        field.coordinate(withNormalizedOffset: CGVector(dx: 0.97, dy: 0.5)).tap()
        field.typeText(String(repeating: XCUIKeyboardKey.delete.rawValue, count: 12) + "abc347\n")
        sleep(8)
        XCTAssertTrue(text(containing: "in a moment").waitForExistence(timeout: 10), "no result")
        XCTAssertTrue(
            text(containing: "Shown by you").waitForExistence(timeout: 15), "the TV never listed")
        dismissKeyboard()
        sleep(1)
        save("4-paired")

        // The menu again: both TVs, the latest opened to Disconnect.
        app.swipeDown(velocity: .fast)
        let sheetGone = NSPredicate(format: "exists == false")
        expectation(for: sheetGone, evaluatedWith: field)
        waitForExpectations(timeout: 10)
        sleep(1)
        share.tap()
        XCTAssertTrue(show.waitForExistence(timeout: 10))
        sleep(1)
        save("5-menu-two")
        let tv = app.buttons.matching(NSPredicate(format: "label CONTAINS 'Shown by you' OR value CONTAINS 'Shown by you'")).firstMatch
        XCTAssertTrue(tv.waitForExistence(timeout: 5), "the menu lists no TV of yours")
        tv.tap()
        XCTAssertTrue(
            app.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Disconnect'")).firstMatch
                .waitForExistence(timeout: 5), "the TV opens to no Disconnect")
        sleep(1)
        save("6-menu-disconnect")
    }

    /// Against a real local stack: the app opens the harness's room (the CROSSY_IT_* facts, as
    /// RoomConfig reads them), and the code a real TV pairing showed is typed into Show on a TV.
    /// The harness plays the TV and checks the pairing from its side. Runs only when handed a code.
    func test_redeemsARealCode() throws {
        let environment = ProcessInfo.processInfo.environment
        guard let code = environment["CROSSY_TV_CODE"] else {
            throw XCTSkip("set CROSSY_TV_CODE and the CROSSY_IT_* facts to redeem a real code")
        }
        continueAfterFailure = false
        RoomRig.unlock()
        app.launchArguments = [
            "CROSSY_IT_API_URL", "CROSSY_IT_WS_BASE", "CROSSY_IT_GAME_ID", "CROSSY_IT_TOKEN",
        ].flatMap { ["-\($0)", environment[$0] ?? ""] }
        app.launch()

        let share = app.buttons["Share"]
        XCTAssertTrue(share.waitForExistence(timeout: 60), "the room never stood its share pill")
        sleep(2)
        share.tap()
        let show = app.buttons["Show on a TV"]
        XCTAssertTrue(show.waitForExistence(timeout: 10))
        show.tap()
        let field = app.textFields["Code on the TV"]
        XCTAssertTrue(field.waitForExistence(timeout: 10))
        field.tap()
        field.typeText(code + "\n")
        XCTAssertTrue(
            text(containing: "in a moment").waitForExistence(timeout: 15), "the code was refused")
        // The harness's TV collects its token by polling; the sheet reads the list again after.
        XCTAssertTrue(
            text(containing: "Shown by you").waitForExistence(timeout: 20), "the TV never listed")
        if let path = environment["CROSSY_STILLS_DIR"] {
            directory = URL(fileURLWithPath: path)
            pass = "live"
            app.staticTexts["Show on a TV"].firstMatch.tap()
            sleep(1)
            save("7-real-redeemed")
        }
        // Take the room off the TV; the harness checks the seat is revoked.
        app.buttons["Disconnect the TV you showed the room on"].tap()
        let listed = text(containing: "Shown by you")
        expectation(for: NSPredicate(format: "exists == false"), evaluatedWith: listed)
        waitForExpectations(timeout: 10)
    }

    private func text(containing fragment: String) -> XCUIElement {
        app.staticTexts.matching(NSPredicate(format: "label CONTAINS %@", fragment)).firstMatch
    }

    /// Lower the keyboard by tapping the sheet's title.
    private func dismissKeyboard() {
        app.staticTexts["Show on a TV"].firstMatch.tap()
        sleep(1)
    }

    private func save(_ name: String) {
        let png = XCUIScreen.main.screenshot().pngRepresentation
        let url = directory.appendingPathComponent("\(name)-\(pass).png")
        XCTAssertNoThrow(try png.write(to: url))
    }
}
