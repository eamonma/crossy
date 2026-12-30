//
//  CrewFloorWalk.swift
//  CrossyAppUITests
//
//  A crew's page with its row of the latest puzzles, and the crew's floor under a slow hand and a quick one, on the
//  made-up crew of FixtureCrews (-i3CrewsSolved <n>). A still at each step, written where CROSSY_STILLS_DIR says.
//  CROSSY_STILLS_PASS names the ground (light or dark) and CROSSY_STILLS_TEXT the text size category.
//

import XCTest

@MainActor
final class CrewFloorWalk: XCTestCase {
    private let app = XCUIApplication()
    private let environment = ProcessInfo.processInfo.environment
    private var pass: String { environment["CROSSY_STILLS_PASS"] ?? "light" }

    override func setUp() async throws {
        continueAfterFailure = false
        RoomRig.unlock()
    }

    private func open(_ count: Int, _ more: String = "") {
        var all = ["-i3Fixture", "-i3SignedIn", "-appearance", pass, "-i3Crews", "none", "-i3CrewsSolved", "\(count)"]
        if let size = environment["CROSSY_STILLS_TEXT"] { all += ["-UIPreferredContentSizeCategoryName", size] }
        app.launchArguments = all + more.split(separator: " ").map(String.init)
        app.launch()
        let crew = app.buttons.matching(NSPredicate(format: "label == 'Open Sunday crew'")).firstMatch
        XCTAssertTrue(crew.waitForExistence(timeout: 30))
        crew.tap()
        XCTAssertTrue(app.staticTexts["Solved puzzles"].waitForExistence(timeout: 20))
    }

    private func still(_ name: String, after seconds: Double = 1) {
        Thread.sleep(forTimeInterval: seconds)
        guard let path = environment["CROSSY_STILLS_DIR"] else { return }
        let folder = URL(fileURLWithPath: path)
        try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        try? XCUIScreen.main.screenshot().pngRepresentation.write(to: folder.appendingPathComponent("\(name)-\(pass).png"))
    }

    /// Says which picture is to be taken from outside while a finger is still down, since a test cannot do both.
    private func mark(_ name: String) {
        guard let path = environment["CROSSY_STILLS_DIR"] else { return }
        try? "\(name)-\(pass)".write(toFile: path + "/now.txt", atomically: true, encoding: .utf8)
    }
    private func at(_ x: Double, _ y: Double) -> XCUICoordinate {
        app.coordinate(withNormalizedOffset: CGVector(dx: x, dy: y))
    }
    private func openFloor(_ count: Int, _ more: String = "-crews.floor.monthSeen YES") {
        open(count, "-crews.floor.hinted YES \(more)")
        let way = app.buttons["See all \(count) puzzles"].firstMatch
        XCTAssertTrue(way.waitForExistence(timeout: 20))
        way.tap()
        Thread.sleep(forTimeInterval: 4)
    }
    private static let table = (x: 0.5, y: 0.475)

    /// The crystal slid slowly to a puzzle and kept there, and then a rest on it in its place.
    func test_aSlowHand() {
        for (count, x, y) in [(40, 0.32, 0.6), (200, 0.3, 0.7)] {
            openFloor(count)
            still("floor-\(count)-rest", after: 0)
            mark("floor-\(count)-month")
            at(Self.table.x, Self.table.y).press(
                forDuration: 0.05, thenDragTo: at(x, y), withVelocity: XCUIGestureVelocity(90), thenHoldForDuration: 4)
            still("floor-\(count)-after", after: 2)
        }
    }
    /// The same crystal thrown: the lights stay up.
    func test_aQuickThrow() {
        openFloor(200)
        mark("floor-200-throw")
        at(Self.table.x, Self.table.y).press(
            forDuration: 0.02, thenDragTo: at(0.2, 0.36), withVelocity: XCUIGestureVelocity(1600), thenHoldForDuration: 0)
        still("floor-200-thrown", after: 3)
    }
    func test_aHandThatRestsOnTheTable() {
        openFloor(40)
        mark("floor-40-table")
        at(Self.table.x, Self.table.y).press(forDuration: 4)
    }
    /// The month is there without the gesture, and a crew of one month has none to choose.
    func test_theMonth_forAScreenReader() {
        openFloor(40)
        let month = app.descendants(matching: .any)["Month in the light"].firstMatch
        XCTAssertTrue(month.waitForExistence(timeout: 10))
        XCTAssertEqual(month.value as? String, "Every month")
    }

    /// The lab's numbers stand over the lower half, and the floor above them still answers.
    func test_theNumbers_inTheLab() {
        app.launchArguments = [
            "-i3Fixture", "-i3SignedIn", "-debug.floor", "YES", "-debug.floor.count", "40", "-debug.floor.light", "Night",
            "-crews.floor.hinted", "YES",
        ]
        app.launch()
        let settings = app.buttons["Lab settings"].firstMatch
        XCTAssertTrue(settings.waitForExistence(timeout: 30))
        Thread.sleep(forTimeInterval: 3)
        settings.tap()
        app.buttons["Month numbers"].firstMatch.tap()
        XCTAssertTrue(app.staticTexts["Slower than, points a second"].waitForExistence(timeout: 10))
        mark("lab-numbers")
        at(Self.table.x, Self.table.y).press(forDuration: 4)
    }

    func test_thePage() {
        for count in [1, 3, 40] {
            open(count)
            still("page-\(count)", after: 3)
        }
        app.swipeUp()
        still("page-40-lower")
    }

    func test_aPressOnTheRow_takesThatPuzzleUp() {
        open(40)
        let row = app.descendants(matching: .any)["Latest solved puzzles"].firstMatch
        XCTAssertTrue(row.waitForExistence(timeout: 10))
        Thread.sleep(forTimeInterval: 1.5)
        row.swipeLeft(velocity: .slow)
        still("row-further")
        row.swipeRight(velocity: .fast)
        // The second of them is one the reader missed.
        row.buttons.element(boundBy: 1).tap()
        still("row-pressed", after: 4)
    }
}
