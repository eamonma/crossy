//
//  RemoteParityStills.swift
//  CrossyAppUITests
//
//  The phone remote's stills, walked offline over the stand-ins: the share menu with the room's TVs
//  and its two TV switches (-demoScreens one, ScreensStandIn), Show on a TV from that menu, and the
//  endgame's word up on the TV (-demoParty, RoomStandIn): the word's view folded to its controls
//  for the phone that showed it, and the same controls opened from another member's line.
//
//  Evidence only: it asserts only that each step landed, and runs only when told where to write.
//  The pass names the ground, pinned with the app's -appearance argument, so one run per ground:
//
//      TEST_RUNNER_CROSSY_STILLS_DIR=<dir> TEST_RUNNER_CROSSY_STILLS_PASS=dark \
//          xcodebuild test-without-building ... -only-testing:CrossyAppUITests/RemoteParityStills
//

import XCTest

@MainActor
final class RemoteParityStills: XCTestCase {
    private var app = XCUIApplication()
    private var directory = URL(fileURLWithPath: "/")
    private var pass = "light"

    private func begin() throws {
        let environment = ProcessInfo.processInfo.environment
        guard let path = environment["CROSSY_STILLS_DIR"] else {
            throw XCTSkip("set CROSSY_STILLS_DIR to take the stills")
        }
        pass = environment["CROSSY_STILLS_PASS"] ?? "light"
        continueAfterFailure = false
        directory = URL(fileURLWithPath: path)
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        RoomRig.unlock()
    }

    private func save(_ name: String) {
        let data = XCUIScreen.main.screenshot().pngRepresentation
        try? data.write(to: directory.appendingPathComponent("ios-\(name)-\(pass).png"))
    }

    private func launch(_ arguments: [String]) {
        app = XCUIApplication()
        app.launchArguments = arguments + ["-appearance", pass]
        app.launch()
    }

    // MARK: The room's TVs and switches

    func test_shareMenuWithTheRoomsTVSwitches() throws {
        try begin()
        launch(["-demoRoom", "-demoScreens", "one"])
        let share = app.buttons["Share"]
        XCTAssertTrue(share.waitForExistence(timeout: 60), "the share pill never stood")
        sleep(2)
        share.tap()
        let clues = app.descendants(matching: .any)["Show open clues"]
        XCTAssertTrue(clues.waitForExistence(timeout: 10), "the menu has no TV switches")
        sleep(1)
        save("share-menu-tv-switches-off")

        // Flip the join code on: the menu closes on the flip; opened again, it stands checked.
        app.descendants(matching: .any)["Show the join code"].tap()
        sleep(1)
        share.tap()
        XCTAssertTrue(clues.waitForExistence(timeout: 10))
        sleep(1)
        save("share-menu-join-code-on")
        try app.debugDescription.write(
            to: directory.appendingPathComponent("ios-share-menu-join-code-on-\(pass).txt"),
            atomically: true, encoding: .utf8)

        // Show on a TV from the same menu.
        let show = app.buttons["Show on a TV"]
        XCTAssertTrue(show.waitForExistence(timeout: 10), "the menu offers no Show on a TV")
        show.tap()
        XCTAssertTrue(app.textFields["Code on the TV"].waitForExistence(timeout: 10))
        sleep(2)
        save("show-on-a-tv")
        app.terminate()
    }

    func test_noSwitchesWithoutATV() throws {
        try begin()
        launch(["-demoRoom", "-demoScreens", "none"])
        let share = app.buttons["Share"]
        XCTAssertTrue(share.waitForExistence(timeout: 60), "the share pill never stood")
        sleep(2)
        share.tap()
        XCTAssertTrue(app.buttons["Show on a TV"].waitForExistence(timeout: 10))
        sleep(1)
        save("share-menu-no-tv")
        XCTAssertFalse(app.descendants(matching: .any)["Show open clues"].exists)
        app.terminate()
    }

    // MARK: A word up on the TV

    /// This phone shows a word: its view keeps the word's controls, then Close brings Story back.
    func test_theSendersWordFolds() throws {
        try begin()
        launch([
            "-demoRoom", "-demoEndgame", "seven", "-demoParty", "following", "-demoScreens", "one",
            "-demoEndgameScript", "word:0@6,tv:show@10,tv:close@16",
        ])
        let tv = app.buttons["TV"]
        XCTAssertTrue(tv.waitForExistence(timeout: 120), "the TV's slot never stood")
        // The word open, whole Story with Show on TV.
        sleep(8)
        save("word-before-show")
        // Shown from here: the word's controls alone, the room's transport in the bar.
        sleep(4)
        save("word-up-folded")
        try app.debugDescription.write(
            to: directory.appendingPathComponent("ios-word-up-folded-\(pass).txt"),
            atomically: true, encoding: .utf8)
        // Closed: Story comes back.
        sleep(6)
        save("word-closed-unfolded")
        app.terminate()
    }

    /// Another member has a word up: the line over the bar opens the same controls.
    func test_anotherMembersLineOpensTheControls() throws {
        try begin()
        launch(["-demoRoom", "-demoEndgame", "seven", "-demoParty", "shown", "-demoScreens", "one"])
        let line = app.descendants(matching: .any)
            .matching(NSPredicate(format: "label CONTAINS 'is showing'")).firstMatch
        XCTAssertTrue(line.waitForExistence(timeout: 120), "no line names the word")
        sleep(3)
        save("shown-line")
        line.tap()
        sleep(3)
        save("shown-line-opens-controls")
        app.terminate()
    }
}
