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
