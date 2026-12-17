//
//  RemoteMenuStills.swift
//  CrossyAppUITests
//
//  The endgame's TV menu while another member has a word up on the TV, walked offline over the
//  party stand-in (-demoParty shown, RoomStandIn): the menu's top line names the word, not the
//  pause. It saves the bar before the tap, the screen after it, and the element tree after it.
//  On a simulator with no hardware keyboard the system keyboard can rise over the open menu;
//  the tree still holds the menu's header.
//
//  Evidence only: it asserts only that each step landed, and runs only when told where to write.
//  The pass names the ground, pinned with the app's -appearance argument, so one run per ground:
//
//      TEST_RUNNER_CROSSY_STILLS_DIR=<dir> TEST_RUNNER_CROSSY_STILLS_PASS=dark \
//          xcodebuild test-without-building ... -only-testing:CrossyAppUITests/RemoteMenuStills
//

import XCTest

@MainActor
final class RemoteMenuStills: XCTestCase {
    func test_tvMenuWithAWordUp() throws {
        let environment = ProcessInfo.processInfo.environment
        guard let path = environment["CROSSY_STILLS_DIR"] else {
            throw XCTSkip("set CROSSY_STILLS_DIR to take the stills")
        }
        let pass = environment["CROSSY_STILLS_PASS"] ?? "light"
        continueAfterFailure = false
        let directory = URL(fileURLWithPath: path)
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        RoomRig.unlock()
        let save = { (name: String) throws in
            try XCUIScreen.main.screenshot().pngRepresentation.write(
                to: directory.appendingPathComponent("\(name).png"))
        }

        let app = XCUIApplication()
        app.launchArguments = [
            "-demoRoom", "-demoEndgame", "seven", "-demoParty", "shown", "-demoScreens", "one",
            "-appearance", pass,
        ]
        app.launch()
        let tv = app.buttons["TV"]
        XCTAssertTrue(tv.waitForExistence(timeout: 120), "the TV's slot never stood")
        sleep(3)
        try save("tv-menu-before-\(pass)")
        tv.tap()
        // The menu stands when its Watching together item does; the bar's own shown-word line
        // is not proof.
        let watching = app.descendants(matching: .any)["Watching together"]
        let opened = watching.waitForExistence(timeout: 20)
        sleep(1)
        try save("tv-menu-word-up-\(pass)")
        // The tree too: the menu's header is text a reader can check against the still.
        try app.debugDescription.write(
            to: directory.appendingPathComponent("tv-menu-word-up-\(pass).txt"),
            atomically: true, encoding: .utf8)
        XCTAssertTrue(opened, "the TV menu never opened")
        let line = app.descendants(matching: .any)
            .matching(NSPredicate(format: "label CONTAINS 'is showing'"))
        XCTAssertTrue(line.firstMatch.exists, "no line names the word")
        app.terminate()
    }
}
