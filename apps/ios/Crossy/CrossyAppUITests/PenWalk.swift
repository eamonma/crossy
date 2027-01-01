//
//  PenWalk.swift
//  CrossyAppUITests
//
//  Writing on the board by touch, over the offline demo room (Sources/CrossyUI/Pen). A simulator has no Pencil, so a finger
//  is one here (-penIsFinger, debug builds only), and what the glass says of a real one is not in this. It runs only when
//  told where to write its pictures, on an iPad with iPadOS 27:
//
//      TEST_RUNNER_CROSSY_STILLS_DIR=<dir> xcodebuild test-without-building ... -only-testing:CrossyAppUITests/PenWalk
//

import XCTest

@MainActor
final class PenWalk: XCTestCase {
    private var rig = RoomRig([], probe: false)
    private var directory = URL(fileURLWithPath: "/")
    private var app: XCUIApplication { rig.app }

    private func open(_ layout: String, upright: Bool, isPen: Bool = true) throws {
        guard let path = ProcessInfo.processInfo.environment["CROSSY_STILLS_DIR"] else {
            throw XCTSkip("set CROSSY_STILLS_DIR to walk")
        }
        continueAfterFailure = true
        directory = URL(fileURLWithPath: path)
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        XCUIDevice.shared.orientation = upright ? .portrait : .landscapeLeft
        rig = RoomRig(
            ["-demoRoom", "-room.wideLayout", layout, "-demoBoard", "15"] + (isPen ? ["-penIsFinger"] : []), probe: false)
        app.launch()
        XCTAssertTrue(rig.key("Back").waitForExistence(timeout: 90), "no room")
        sleep(3)
    }

    private func still(_ name: String) {
        try? XCUIScreen.main.screenshot().pngRepresentation.write(to: directory.appending(path: "\(name).png"))
    }

    /// The board's own frame: a square one, at the foot of the view it is in.
    private var board: CGRect {
        let view = app.otherElements.matching(NSPredicate(format: "label CONTAINS '15'")).firstMatch.frame
        return CGRect(x: view.minX, y: view.maxY - view.width, width: view.width, height: view.width)
    }

    /// A place in a square, from its corner in squares.
    private func at(_ row: Int, _ col: Int, _ x: CGFloat, _ y: CGFloat) -> XCUICoordinate {
        let side = board.width / 15
        return app.windows.firstMatch.coordinate(withNormalizedOffset: .zero).withOffset(
            CGVector(dx: board.minX + (CGFloat(col) + x) * side, dy: board.minY + (CGFloat(row) + y) * side))
    }

    /// A stem, and then a bar, which comes late and joins it.
    private func writeT(_ row: Int, _ col: Int) {
        at(row, col, 0.5, 0.22).press(
            forDuration: 0, thenDragTo: at(row, col, 0.5, 0.85), withVelocity: 300, thenHoldForDuration: 0)
        at(row, col, 0.2, 0.22).press(
            forDuration: 0, thenDragTo: at(row, col, 0.8, 0.22), withVelocity: 300, thenHoldForDuration: 0)
    }

    private func reading(_ letter: String) -> XCUIElement {
        app.buttons.matching(NSPredicate(format: "label == %@ AND selected == true", letter)).firstMatch
    }

    func test_1_aLetterWrittenInBothLayoutsIsRead() throws {
        for (layout, upright) in [("lists", false), ("ways", false), ("lists", true), ("ways", true)] {
            let name = "pen-\(layout)-\(upright ? "up" : "side")"
            try open(layout, upright: upright)
            // The first line sends the keys away, and the board is another size from there.
            at(6, 3, 0.5, 0.2).press(
                forDuration: 0, thenDragTo: at(6, 3, 0.5, 0.85), withVelocity: 300, thenHoldForDuration: 0)
            sleep(3)
            XCTAssertFalse(rig.key("Q").exists, "the keys stayed")
            writeT(4, 7)
            sleep(3)
            still("\(name)-written")
            at(4, 7, 0.5, 0.5).tap()
            XCTAssertTrue(reading("T").waitForExistence(timeout: 2), "\(name): not read as T")
            still("\(name)-asked")
        }
    }

    /// Without the switch a finger is a finger: it moves about the board and writes nothing.
    func test_2_aFingerNeverWrites() throws {
        try open("lists", upright: false, isPen: false)
        writeT(4, 7)
        sleep(2)
        at(4, 7, 0.5, 0.5).tap()
        sleep(1)
        XCTAssertFalse(reading("T").exists)
        still("pen-finger")
    }
}
