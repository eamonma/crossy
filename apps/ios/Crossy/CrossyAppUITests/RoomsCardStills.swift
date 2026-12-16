//
//  RoomsCardStills.swift
//  CrossyAppUITests
//
//  The Rooms screen's card actions, walked on the offline fixtures (-i3Fixture -i3SignedIn):
//  Copy invite on the live room you are alone in, the same control answering Copied, and the
//  Recently solved card with its Watch replay. Evidence only: it asserts only that each step
//  landed, and runs only when told where to write. The pass names the ground, pinned with the
//  app's -appearance argument, so one run per ground:
//
//      TEST_RUNNER_CROSSY_STILLS_DIR=<dir> TEST_RUNNER_CROSSY_STILLS_PASS=dark \
//          xcodebuild test-without-building ... -only-testing:CrossyAppUITests/RoomsCardStills
//
//  Copy invite holds still for a few seconds before and after its tap, so a screen recording
//  taken beside the walk can be cut on the stillness.
//

import XCTest

@MainActor
final class RoomsCardStills: XCTestCase {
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
        app.launchArguments = ["-i3Fixture", "-i3SignedIn", "-appearance", pass]
        app.launch()

        // The live rooms, Copy invite on the one you are alone in.
        let invite = app.buttons["Copy invite"]
        XCTAssertTrue(invite.waitForExistence(timeout: 60), "no card offers Copy invite")
        sleep(3)
        save("1-copy-invite")

        // The tap: the same control answers Copied, then goes back.
        invite.tap()
        XCTAssertTrue(app.buttons["Copied"].waitForExistence(timeout: 2), "it never said Copied")
        save("2-copied")
        XCTAssertTrue(invite.waitForExistence(timeout: 5), "Copied never went back")
        sleep(2)

        // The Recently solved card and its Watch replay.
        let replay = app.buttons["Watch replay"]
        for _ in 0..<4 where !replay.isHittable {
            app.scrollViews.firstMatch.swipeUp(velocity: .slow)
            sleep(1)
        }
        XCTAssertTrue(replay.isHittable, "no Watch replay on screen")
        sleep(1)
        save("3-watch-replay")
    }

    private func save(_ name: String) {
        let png = XCUIScreen.main.screenshot().pngRepresentation
        let url = directory.appendingPathComponent("\(name)-\(pass).png")
        XCTAssertNoThrow(try png.write(to: url))
    }
}
