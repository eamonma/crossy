//
//  StudioWalk.swift
//  CrossyAppUITests
//
//  The Studio from its way in on Puzzles: the list, a clash, publishing, a room, leaving and coming back,
//  signing out in the middle. No server: FixtureStudio stands in for one. With STUDIO_STILLS naming a folder
//  each step is photographed.
//
//  TEST_RUNNER_STUDIO_STILLS=<folder> TEST_RUNNER_STUDIO_LOOK=dark
//  TEST_RUNNER_STUDIO_TEXT=AccessibilityL xcodebuild test ...
//

import XCTest

@MainActor
final class StudioWalk: XCTestCase {
    private var app: XCUIApplication!
    private var stills: String?
    private var look = "light"
    /// Two puzzles the stand-in account holds: one unfinished, one ready to publish.
    private let unfinished = "puzzle-7d0f0a52-54f1-4d0c-9d5e-0b1f3a6c2e11"
    private let ready = "puzzle-7d0f0a52-54f1-4d0c-9d5e-0b1f3a6c2e12"

    override func setUp() async throws {
        let environment = ProcessInfo.processInfo.environment
        stills = environment["STUDIO_STILLS"]
        look = environment["STUDIO_LOOK"] ?? "light"
        continueAfterFailure = false
    }

    /// Launch on Puzzles, and press the way in.
    private func open(_ flags: String...) {
        launch(["-i3Studio"] + flags)
        press("open-studio")
    }
    private func launch(_ flags: [String]) {
        app = XCUIApplication()
        app.launchArguments = ["-i3Fixture", "-i3SignedIn", "-i3Tab", "puzzles", "-appearance", look] + flags
        if let text = ProcessInfo.processInfo.environment["STUDIO_TEXT"] {
            app.launchArguments += ["-UIPreferredContentSizeCategoryName", "UICTContentSizeCategory\(text)"]
        }
        app.launchEnvironment["STUDIO_WEB_OFFSCREEN"] = "1"
        app.launch()
    }
    private func back() { app.navigationBars.buttons.firstMatch.tap() }
    private func still(_ name: String) throws {
        guard let stills else { return }
        // Glass and a push settle.
        usleep(900_000)
        try XCUIScreen.main.screenshot().pngRepresentation.write(to: URL(filePath: "\(stills)/\(name)-\(look).png"))
    }
    private func find(_ id: String) -> XCUIElement { app.descendants(matching: .any).matching(identifier: id).firstMatch }
    private func press(_ id: String, _ line: UInt = #line) {
        let e = find(id)
        XCTAssertTrue(e.waitForExistence(timeout: 30), id, line: line)
        e.tap()
    }
    private func says(_ words: String, _ line: UInt = #line) {
        let e = app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@", words)).firstMatch
        XCTAssertTrue(e.waitForExistence(timeout: 30), "\(words)\n\(app.debugDescription)", line: line)
    }
    /// The step is a menu in the top bar.
    private func goTo(_ step: String) {
        press("steps")
        let row = app.buttons.matching(NSPredicate(format: "label BEGINSWITH[c] %@", step)).firstMatch
        XCTAssertTrue(row.waitForExistence(timeout: 15), step)
        row.tap()
    }
    private func isAt(_ step: String, _ line: UInt = #line) {
        let steps = find("steps")
        XCTAssertTrue(steps.waitForExistence(timeout: 20), line: line)
        let value = steps.value as? String ?? ""
        XCTAssertTrue(value.hasPrefix(step), value, line: line)
    }
    /// The K of the letter keys, which are where the room has them.
    private func pressK() { app.coordinate(withNormalizedOffset: CGVector(dx: 0.789, dy: 0.78)).tap() }

    /// The list, a deletion taken back, and the puzzles deleted lately.
    func testList() throws {
        open()
        XCTAssertTrue(find(ready).waitForExistence(timeout: 15), app.debugDescription)
        try still("1-list")
        find(unfinished).swipeLeft()
        app.buttons["Delete"].firstMatch.tap()
        says("was deleted.")
        try still("2-deleted")
        press("undo-delete")
        XCTAssertTrue(find(unfinished).waitForExistence(timeout: 8))
        find(unfinished).swipeLeft()
        app.buttons["Delete"].firstMatch.tap()
        press("trash")
        says("30 days left")
        try still("3-recently-deleted")
        press("restore-7d0f0a52-54f1-4d0c-9d5e-0b1f3a6c2e11")
        XCTAssertTrue(find(unfinished).waitForExistence(timeout: 8))
    }

    /// Review before publishing and after, a room, a change published, and withdrawing.
    func testPublish() throws {
        open()
        press(ready)
        goTo("review")
        says("Ready to publish")
        try still("4-review-ready")
        press("publish")
        says("Published just now")
        XCTAssertTrue(find("start-room").waitForExistence(timeout: 8))
        try still("5-review-published")
        press("start-room")
        usleep(3_000_000)
        try still("6-room")
        back()
        says("Open the room")
        try still("7-review-room")
        press("share-link")
        usleep(6_000_000)
        try still("8-share")
    }

    /// Another device changed the same square.
    func testClash() throws {
        open("-i3StudioClash")
        press(ready)
        goTo("fill")
        pressK()
        says("also changed on another device")
        try still("9-clash")
    }

    /// The title changed after publishing, the change published, and the puzzle withdrawn.
    func testChange() throws {
        open()
        press(ready)
        goTo("review")
        press("publish")
        says("Published just now")
        let title = app.textFields.firstMatch
        title.tap()
        title.typeText(" 2\n")
        says("Changed since you published")
        try still("10-review-changed")
        press("publish")
        says("Published just now")
        // Up by most of what stands between the card and the button at the foot, until the row is there.
        for _ in 0..<6 where !(find("withdraw").exists && find("withdraw").isHittable) {
            let from = app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.89))
            let to = app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.74))
            from.press(forDuration: 0.02, thenDragTo: to, withVelocity: 300, thenHoldForDuration: 0.2)
        }
        press("withdraw")
        says("Rooms already playing go on")
        try still("11-withdraw")
        app.alerts.buttons["Withdraw puzzle"].tap()
        says("Withdrawn just now")
        try still("12-review-withdrawn")
    }

    /// An account without the Studio sees Puzzles as it always was.
    func testNoTraceWithoutTheFeature() throws {
        launch([])
        XCTAssertTrue(app.staticTexts["Puzzles"].firstMatch.waitForExistence(timeout: 15))
        usleep(1_500_000)
        XCTAssertFalse(find("open-studio").exists)
        try still("0-puzzles-without")
    }

    /// In, out by the system's back, and in again to the same puzzle and step.
    func testInAndOut() throws {
        launch(["-i3Studio"])
        XCTAssertTrue(find("open-studio").waitForExistence(timeout: 15))
        try still("0-puzzles")
        press("open-studio")
        press(ready)
        press("steps")
        try still("0-steps")
        app.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Clues'")).firstMatch.tap()
        back()
        XCTAssertTrue(find(ready).waitForExistence(timeout: 8))
        back()
        XCTAssertTrue(find("open-studio").waitForExistence(timeout: 8))
        press("open-studio")
        press(ready)
        isAt("Clues")
        try still("0-back-in")
    }

    /// The app is closed with a letter just typed on a puzzle no account has heard of.
    func testClosedOnAnOpenPuzzle() throws {
        open("-i3StudioOffline")
        press("sample-ready-15")
        goTo("fill")
        usleep(1_500_000)
        pressK()
        app.terminate()
        launch(["-i3Studio", "-i3StudioOffline", "-i3StudioKeep"])
        press("open-studio")
        let mine = app.descendants(matching: .any).matching(NSPredicate(format: "identifier BEGINSWITH 'puzzle-'")).firstMatch
        XCTAssertTrue(mine.waitForExistence(timeout: 15))
        mine.tap()
        XCTAssertTrue(find("square-0").waitForExistence(timeout: 20))
        isAt("Fill")
        XCTAssertTrue(find("square-0").label.contains("K"), find("square-0").label)
    }

    /// Signed out with a letter just typed. Whoever signs in next as its maker finds the letter.
    func testSigningOutInTheMiddle() throws {
        open("-settingsPage", "account")
        press(ready)
        goTo("fill")
        usleep(1_500_000)
        pressK()
        let changed = find("square-0").label
        // The way to Settings from here is a link to a room, over which Rooms stands.
        app.open(URL(string: "crossy://room/fixture-tuesday")!)
        usleep(2_500_000)
        back()
        app.buttons["Settings"].firstMatch.tap()
        let out = app.buttons["Sign out"].firstMatch
        XCTAssertTrue(out.waitForExistence(timeout: 15), app.debugDescription)
        out.tap()
        XCTAssertTrue(app.buttons["Continue with Apple"].waitForExistence(timeout: 10), app.debugDescription)
        try still("13-signed-out")
        app.buttons["Continue with Apple"].tap()
        XCTAssertTrue(app.tabBars.buttons["Puzzles"].waitForExistence(timeout: 15))
        app.tabBars.buttons["Puzzles"].tap()
        press("open-studio")
        press(ready)
        XCTAssertTrue(find("square-0").waitForExistence(timeout: 20))
        XCTAssertEqual(find("square-0").label, changed)
    }

    /// A published puzzle is withdrawn before it is deleted, when the maker says so.
    func testDeletePublished() throws {
        open()
        press(ready)
        goTo("review")
        press("publish")
        says("Published just now")
        back()
        says("Published")
        try still("16-list-published")
        find(ready).swipeLeft()
        app.buttons["Delete"].firstMatch.tap()
        says("People can go on solving")
        try still("17-delete-published")
        app.alerts.buttons["Withdraw and delete puzzle"].tap()
        says("Body clock was deleted.")
        XCTAssertTrue(find("trash").exists)
    }

    /// What changed on another device is there when the app comes back.
    func testComesBack() throws {
        open("-i3StudioElsewhere")
        press(ready)
        goTo("fill")
        usleep(2_000_000)
        XCUIDevice.shared.press(.home)
        usleep(2_000_000)
        app.activate()
        usleep(4_000_000)
        try still("18-came-back")
        XCTAssertTrue(find("square-224").label.contains("Z"), find("square-224").label)
    }

    /// With no network the account's puzzles cannot be read yet, a new one is made on the phone, and publishing
    /// waits and says so.
    func testOffline() throws {
        open("-i3StudioOffline")
        press("sample-ready-15")
        goTo("review")
        usleep(4_000_000)
        try still("19-offline")
        if find("publish").exists {
            press("publish")
            usleep(4_000_000)
            try still("20-offline-publishing")
        }
    }
}
