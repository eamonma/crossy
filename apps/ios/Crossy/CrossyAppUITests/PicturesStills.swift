//
//  PicturesStills.swift
//  CrossyAppUITests
//
//  A board with a maker's picture on it, over the offline room (-demoPicture, CrossyUI's PictureLab): what
//  VoiceOver is given of it and where Plain grid is, and then each picture by day and by night, whole and close up,
//  in a room of four, and with Plain grid on.
//
//  The stills are evidence only, and are taken only when told where to write:
//
//      TEST_RUNNER_CROSSY_STILLS_DIR=<dir> xcodebuild test-without-building ... \
//          -only-testing:CrossyAppUITests/PicturesStills
//

import XCTest

@MainActor
final class PicturesStills: XCTestCase {
    private func open(_ picture: String, _ more: [String] = []) -> RoomRig {
        let rig = RoomRig(
            ["-demoRoom", "-demoBoard", "15", "-demoSalience", "plain", "-demoPicture", picture] + more, probe: false)
        rig.app.launch()
        rig.waitForDeck(timeout: 120)
        return rig
    }

    /// The time in the bar, whose tap opens the facts sheet.
    private func clock(_ app: XCUIApplication) -> XCUIElement {
        app.buttons.matching(NSPredicate(format: "label MATCHES %@", ".*[0-9]:[0-9][0-9].*")).firstMatch
    }

    private func openFacts(_ app: XCUIApplication) -> XCUIElement {
        clock(app).tap()
        let plain = app.switches["Plain grid"]
        XCTAssertTrue(plain.waitForExistence(timeout: 10), "no Plain grid on the facts sheet")
        return plain
    }

    private func press(_ toggle: XCUIElement) {
        toggle.coordinate(withNormalizedOffset: CGVector(dx: 0.92, dy: 0.5)).tap()
    }

    func test_theBoardSaysItsPictureOnce_drawnOrNot_PROTOCOL12() {
        for (picture, words) in [
            ("night", "A night sky with a moon and stars over dark hills."),
            ("leaves", "There's a picture on the board. Its maker didn't describe the picture."),
        ] {
            for plain in ["NO", "YES"] {
                let app = open(picture, ["-board.plainGrid", plain]).app
                let said = app.descendants(matching: .any).matching(NSPredicate(format: "value == %@", words))
                XCTAssertEqual(said.count, 1)
                XCTAssertEqual(said.firstMatch.label, "15 by 15 crossword grid")
            }
        }
    }

    func test_plainGridIsOnlyInARoomWithAPicture() {
        let app = open("rings", ["-board.plainGrid", "NO"]).app
        XCTAssertEqual(openFacts(app).value as? String, "0")
        let without = RoomRig(["-demoRoom", "-demoBoard", "15"], probe: false)
        without.app.launch()
        without.waitForDeck()
        clock(without.app).tap()
        sleep(2)
        XCTAssertFalse(without.app.switches["Plain grid"].exists)
    }

    /// Where the stills go, or nil on a run that takes none.
    private func album() throws -> (String) throws -> Void {
        guard let path = ProcessInfo.processInfo.environment["CROSSY_STILLS_DIR"] else {
            throw XCTSkip("set CROSSY_STILLS_DIR to take the stills")
        }
        let directory = URL(fileURLWithPath: path)
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        return { name in
            try XCUIScreen.main.screenshot().pngRepresentation.write(
                to: directory.appendingPathComponent("\(name).png"))
        }
    }

    /// The board under a finger: the whole of its window.
    private func board(_ app: XCUIApplication) -> XCUIElement {
        app.otherElements["15 by 15 crossword grid"].firstMatch
    }

    private func drag(_ app: XCUIApplication, by way: CGVector) {
        let from = app.windows.firstMatch.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.36))
        from.press(
            forDuration: 0.05, thenDragTo: from.withOffset(way), withVelocity: 500, thenHoldForDuration: 0.1)
        sleep(1)
    }

    private let lights = [("light", "day"), ("dark", "night")]

    func test_stills() throws {
        let save = try album()
        for (light, pass) in lights {
            for picture in ["rings", "leaves", "night"] {
                let app = open(picture, ["-appearance", light]).app
                sleep(3)
                try save("\(picture)-\(pass)-1-whole")
                board(app).pinch(withScale: 4, velocity: 4)
                sleep(1)
                try save("\(picture)-\(pass)-2-close")
                drag(app, by: CGVector(dx: 0, dy: 160))
                try save("\(picture)-\(pass)-3-panned")
            }
        }
    }

    /// The board drawn on under the clue bar, with stickers at its foot, and no picture on it.
    func test_theFootOfAZoomedBoard() throws {
        let save = try album()
        for (light, pass) in lights {
            let rig = RoomRig(
                ["-demoRoom", "-demoBoard", "15", "-demoSalience", "plain", "-appearance", light], probe: false)
            rig.app.launch()
            rig.waitForDeck(timeout: 120)
            sleep(3)
            try save("foot-\(pass)-1-whole")
            board(rig.app).pinch(withScale: 2.2, velocity: 3)
            sleep(1)
            for step in 2...5 {
                try save("foot-\(pass)-\(step)-close")
                drag(rig.app, by: CGVector(dx: 0, dy: 34))
            }
        }
    }

    /// A picture that passes the grid by four squares and more: as it opens, all of it, its edges, and Plain grid
    /// turned on from as far out as it goes.
    func test_aPictureFarPastTheGrid() throws {
        let save = try album()
        for (light, pass) in lights {
            let app = open("border", ["-appearance", light, "-board.plainGrid", "NO"]).app
            sleep(3)
            try save("border-\(pass)-1-opens")
            board(app).pinch(withScale: 0.3, velocity: -3)
            sleep(1)
            try save("border-\(pass)-2-all-of-it")
            press(openFacts(app))
            sleep(2)
            app.swipeDown(velocity: .fast)
            sleep(1)
            try save("border-\(pass)-3-plain-from-there")
            press(openFacts(app))
            sleep(2)
            app.swipeDown(velocity: .fast)
            sleep(1)
            try save("border-\(pass)-4-back")
            board(app).pinch(withScale: 2, velocity: 3)
            sleep(1)
            drag(app, by: CGVector(dx: 420, dy: 420))
            drag(app, by: CGVector(dx: 200, dy: 400))
            try save("border-\(pass)-5-first-corner")
            for _ in 0..<7 { drag(app, by: CGVector(dx: -210, dy: -260)) }
            try save("border-\(pass)-6-last-corner")
        }
    }
}
