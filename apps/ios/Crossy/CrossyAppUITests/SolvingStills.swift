//
//  SolvingStills.swift
//  CrossyAppUITests
//
//  The Solving page walked offline over the fixture shell (-i3Fixture -i3SignedIn, Settings
//  raised on Solving): the page top to bottom in three stills, with the clue hop played mid-page
//  as Skip finished clues turns off and back on, then the Board section with its picture off and
//  on. Each switch ends where it started, so the run leaves the device's choices as it found them.
//
//  Evidence only: it asserts only that each step landed, and runs only when told where to write.
//  The pass names the ground, pinned with the app's -appearance argument, so one run per ground:
//
//      TEST_RUNNER_CROSSY_STILLS_DIR=<dir> TEST_RUNNER_CROSSY_STILLS_PASS=dark \
//          xcodebuild test-without-building ... -only-testing:CrossyAppUITests/SolvingStills
//

import XCTest

@MainActor
final class SolvingStills: XCTestCase {
    func test_theSolvingPage() throws {
        let environment = ProcessInfo.processInfo.environment
        guard let path = environment["CROSSY_STILLS_DIR"] else {
            throw XCTSkip("set CROSSY_STILLS_DIR to take the stills")
        }
        let pass = environment["CROSSY_STILLS_PASS"] ?? "light"
        continueAfterFailure = false
        let directory = URL(fileURLWithPath: path)
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        let save = { (name: String) throws in
            try XCUIScreen.main.screenshot().pngRepresentation.write(
                to: directory.appendingPathComponent("\(name)-\(pass).png"))
        }

        let app = XCUIApplication()
        app.launchArguments = [
            "-i3Fixture", "-i3SignedIn", "-i3Tab", "settings", "-settingsPage", "solving",
            "-appearance", pass,
        ]
        app.launch()
        let within = app.staticTexts["Within a word"]
        XCTAssertTrue(within.waitForExistence(timeout: 120), "the Solving page never opened")
        sleep(2)
        try save("solving-1-top")

        let finished = app.switches.matching(
            NSPredicate(format: "label BEGINSWITH 'Skip finished clues'")
        ).firstMatch
        let list = app.collectionViews.firstMatch
        // One swipe from the top brings Between clues up; play the clue hop there, before the
        // swipe pad is on screen to catch a swipe.
        list.swipeUp(velocity: .slow)
        sleep(1)
        try save("solving-2-middle")
        XCTAssertTrue(finished.isHittable, "the Skip finished clues switch is not in view")
        let knob = finished.coordinate(withNormalizedOffset: CGVector(dx: 0.94, dy: 0.5))
        knob.tap()
        usleep(1_000_000)
        try save("hop-off-midplay")
        sleep(3)
        try save("hop-off-rest")
        knob.tap()
        usleep(1_000_000)
        try save("hop-on-midplay")
        sleep(3)
        try save("hop-on-rest")

        list.swipeUp(velocity: .slow)
        list.swipeUp(velocity: .slow)
        sleep(1)
        try save("solving-3-bottom")

        // The Board section: its switch moves its picture, and Replay lands on the clue.
        let makeRoom = app.switches.matching(
            NSPredicate(format: "label BEGINSWITH 'Make room for cross-references'")
        ).firstMatch
        XCTAssertTrue(makeRoom.isHittable, "the Make room switch is not in view")
        let press = makeRoom.coordinate(withNormalizedOffset: CGVector(dx: 0.94, dy: 0.5))
        let on = makeRoom.frame
        press.tap()
        sleep(1)
        try save("board-off")
        XCTAssertEqual(makeRoom.frame, on, "the switch stays put under the finger")
        press.tap()
        sleep(1)
        try save("board-on")
        XCTAssertEqual(makeRoom.value as? String, "1", "the switch ends where it started")
        app.terminate()
    }
}
