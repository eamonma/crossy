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
            ("leaves", "There is a picture on the board. Its maker did not describe it."),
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

    func test_stills() throws {
        guard let path = ProcessInfo.processInfo.environment["CROSSY_STILLS_DIR"] else {
            throw XCTSkip("set CROSSY_STILLS_DIR to take the stills")
        }
        let directory = URL(fileURLWithPath: path)
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        func save(_ name: String) throws {
            try XCUIScreen.main.screenshot().pngRepresentation.write(to: directory.appendingPathComponent("\(name).png"))
        }
        for (light, pass) in [("light", "day"), ("dark", "night")] {
            for picture in ["rings", "leaves", "night"] {
                let app = open(picture, ["-appearance", light]).app
                sleep(3)
                try save("\(picture)-\(pass)-1-whole")
                let board = app.windows.firstMatch
                board.pinch(withScale: 4, velocity: 4)
                sleep(1)
                try save("\(picture)-\(pass)-2-close")
                guard picture == "night" else { continue }
                board.pinch(withScale: 0.4, velocity: -3)
                sleep(1)
                try save("\(picture)-\(pass)-3-back-out")
                let plain = openFacts(app)
                try save("\(picture)-\(pass)-4-facts")
                press(plain)
                sleep(1)
                try save("\(picture)-\(pass)-5-plain-facts")
                app.swipeDown(velocity: .fast)
                sleep(1)
                try save("\(picture)-\(pass)-6-plain")
                // The switch is this device's own: leave it as it was found.
                press(openFacts(app))
            }
        }
    }
}
