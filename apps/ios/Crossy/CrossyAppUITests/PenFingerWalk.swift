//
//  PenFingerWalk.swift
//  CrossyAppUITests
//
//  A plain finger after the pen (Sources/CrossyUI/Pen): the pen writes by itself (-demoPenAsks) and is lifted, and the very
//  next touch is a finger's, soon after or late. Every one does its thing. On an iPad with iPadOS 27:
//
//      TEST_RUNNER_CROSSY_STILLS_DIR=<dir> xcodebuild test-without-building ... -only-testing:CrossyAppUITests/PenFingerWalk
//

import XCTest

@MainActor
final class PenFingerWalk: XCTestCase {
    private var rig = RoomRig([], probe: false)
    private var directory = URL(fileURLWithPath: "/")
    private var app: XCUIApplication { rig.app }
    private var when = ""
    private static let delays = [0, 0.1, 0.5, 1, 5]

    private var pen: String { directory.appending(path: "pen").path }

    private func open(_ layout: String, upright: Bool, penIsFinger: Bool = false) throws {
        guard let path = ProcessInfo.processInfo.environment["CROSSY_STILLS_DIR"] else {
            throw XCTSkip("set CROSSY_STILLS_DIR to walk")
        }
        continueAfterFailure = true
        directory = URL(fileURLWithPath: path)
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        for end in [".ask", ".done"] { try? FileManager.default.removeItem(atPath: pen + end) }
        XCUIDevice.shared.orientation = upright ? .portrait : .landscapeLeft
        rig = RoomRig(
            [
                "-demoRoom", "-demoBoard", "15", "-room.wideLayout", layout, "-finishSound.on", "NO", "-demoPenAsks", pen,
            ] + (penIsFinger ? ["-penIsFinger"] : []), probe: false)
        app.launch()
        XCTAssertTrue(rig.key("Back").waitForExistence(timeout: 90), "no room")
        sleep(2)
        // The board is one size from here on.
        if rig.key("Hide keys").exists { rig.press("Hide keys") }
        sleep(1)
    }

    /// A letter by the pen, and then this long.
    private func write(_ letter: String = "L", _ cell: Int = 93, then delay: Double) {
        try? FileManager.default.removeItem(atPath: pen + ".done")
        try? "\(letter) \(cell)".write(toFile: pen + ".ask", atomically: true, encoding: .utf8)
        let limit = Date().addingTimeInterval(10)
        while !FileManager.default.fileExists(atPath: pen + ".done"), Date() < limit { usleep(5000) }
        XCTAssertTrue(FileManager.default.fileExists(atPath: pen + ".done"), "the pen did not write: \(when)")
        usleep(UInt32(delay * 1_000_000))
    }

    private func at(_ x: CGFloat, _ y: CGFloat) -> XCUICoordinate {
        app.windows.firstMatch.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: x, dy: y))
    }

    private func middle(_ element: XCUIElement) -> XCUICoordinate {
        let on = element.frame
        return at(on.midX, on.midY)
    }

    private func button(_ start: String) -> XCUIElement {
        app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", start)).firstMatch
    }

    private var board: CGRect {
        let view = app.otherElements.matching(NSPredicate(format: "label CONTAINS '15 by 15'")).firstMatch.frame
        return CGRect(x: view.minX, y: view.maxY - view.width, width: view.width, height: view.width)
    }

    private func square(_ cell: Int) -> XCUICoordinate {
        let (board, side) = (board, board.width / 15)
        return at(
            board.minX + (CGFloat(cell % 15) + 0.5) * side, board.minY + (CGFloat(cell / 15) + 0.5) * side)
    }

    /// Your clue and the square of it you are on, as "16 Across 1".
    private var clue: String {
        let one = app.descendants(matching: .any).matching(NSPredicate(format: "label == 'Clue'")).firstMatch
        let words = (one.value as? String) ?? ""
        let square = words.components(separatedBy: "Square ").last?.filter(\.isNumber) ?? ""
        return (words.components(separatedBy: ",").first ?? "") + " " + square
    }

    /// What a square is called across and down. A press on it from elsewhere keeps the way you were going: one that turns
    /// it was heard twice.
    private func names(_ place: XCUICoordinate) -> [String] {
        (0..<2).map { _ in
            place.tap()
            usleep(600_000)
            return clue
        }
    }

    private func isAcross(_ name: String) -> Bool { name.contains("Across") }

    /// A press on a square from elsewhere.
    private func press(_ place: XCUICoordinate, _ names: [String], after: UInt32 = 600_000) -> String? {
        let was = clue
        place.tap()
        usleep(after)
        let now = clue
        guard names.contains(now) else { return "lost, at \(now)" }
        return isAcross(was) == isAcross(now) ? nil : "heard twice, from \(was) to \(now)"
    }

    private func check(_ isSo: Bool, _ what: String) {
        guard !isSo else { return }
        let name = "lost-\(what)-\(when)".replacingOccurrences(of: " ", with: "-")
        try? XCUIScreen.main.screenshot().pngRepresentation.write(to: directory.appending(path: "finger-\(name).png"))
        XCTFail("\(what): \(when), at \(clue)")
    }

    private func walk(_ layout: String, upright: Bool) throws {
        try open(layout, upright: upright)
        let way = "\(layout) \(upright ? "up" : "side")"
        // What each press comes to with no pen in it.
        when = "\(way) with no pen"
        let there = names(square(21))
        check(Set(there).count == 2 && there.contains { $0.contains("Across") }, "the square has no two names")
        check(Set(names(square(200))).isDisjoint(with: there), "the squares are not two clues")
        let places = (
            square: square(21), menu: middle(rig.key("Layout")), react: middle(rig.key("React")),
            share: middle(rig.key("Share")), guess: middle(app.switches["Pencil"].firstMatch)
        )
        for delay in Self.delays {
            when = "\(way) \(delay) s after the pen"
            write(then: delay)
            if let fault = press(places.square, there) { check(false, "a square \(fault)") }

            write(then: delay)
            places.menu.tap()
            let one = button("Both lists")
            check(one.waitForExistence(timeout: 3), "the layout menu")
            if one.exists { at(rig.screen.midX, rig.screen.height - 4).tap() }
            usleep(600_000)

            write(then: delay)
            places.share.tap()
            let copy = button("Copy link")
            check(copy.waitForExistence(timeout: 3), "Share")
            if copy.exists { at(rig.screen.midX, rig.screen.height - 4).tap() }
            usleep(600_000)

            let was = app.switches["Pencil"].firstMatch.value as? String
            write(then: delay)
            places.guess.tap()
            usleep(400_000)
            check(app.switches["Pencil"].firstMatch.value as? String != was, "guesses")

            write(then: delay)
            places.react.tap()
            usleep(500_000)
            check(rig.key("React").value as? String == "Open", "react")
            places.react.tap()
            usleep(500_000)

            guard layout != "ways" else { continue }
            // The list is where the letter has it, and stays there for the next.
            write(then: 1.5)
            let row = button("27 Across")
            guard row.exists else { continue }
            let place = at(row.frame.minX + 40, row.frame.minY + 8)
            write(then: delay)
            place.tap()
            usleep(600_000)
            check(clue.hasPrefix("27 Across"), "a clue")
        }
    }

    func test_1_lists() throws { for upright in [false, true] { try walk("lists", upright: upright) } }
    func test_2_ways() throws { for upright in [false, true] { try walk("ways", upright: upright) } }

    /// A line, by the script or by the finger that is a pen, and the next touch is on a control. Each does its thing.
    func test_3_everyControlStraightAfterALine() throws {
        for (layout, upright) in [("lists", false), ("lists", true), ("ways", false), ("ways", true)] {
            for isPen in [false, true] {
                try open(layout, upright: upright, penIsFinger: isPen)
                when = "\(layout) \(upright ? "up" : "side") by \(isPen ? "the pen" : "a finger")"
                let (from, to) = (square(93).withOffset(CGVector(dx: 0, dy: -12)), square(93).withOffset(CGVector(dx: 0, dy: 14)))
                func line() {
                    guard isPen else { return write(then: 0) }
                    from.press(forDuration: 0, thenDragTo: to, withVelocity: 300, thenHoldForDuration: 0)
                }
                func press(_ name: String, _ place: XCUICoordinate, _ isDone: () -> Bool) {
                    line()
                    place.tap()
                    let limit = Date().addingTimeInterval(3)
                    while !isDone(), Date() < limit { usleep(150_000) }
                    check(isDone(), name)
                }
                func away() {
                    at(rig.screen.midX, rig.screen.height - 4).tap()
                    usleep(700_000)
                }
                let keys = (
                    next: middle(rig.key("Next clue")), previous: middle(rig.key("Previous clue")),
                    guess: middle(app.switches["Pencil"].firstMatch), react: middle(rig.key("React")),
                    layouts: middle(rig.key("Layout")), share: middle(rig.key("Share")), names: middle(button("Roster")),
                    time: middle(button("Shared time")), show: middle(rig.key("Show keys"))
                )
                line()
                usleep(600_000)
                let here = clue
                press("next", keys.next) { !clue.isEmpty && clue != here }
                press("previous", keys.previous) { !clue.isEmpty && clue != here }
                let was = app.switches["Pencil"].firstMatch.value as? String
                press("guesses", keys.guess) { app.switches["Pencil"].firstMatch.value as? String != was }
                press("react", keys.react) { rig.key("React").value as? String == "Open" }
                keys.react.tap()
                usleep(600_000)
                press("layouts", keys.layouts) { button("Both lists").exists }
                away()
                press("share", keys.share) { button("Copy link").exists }
                away()
                press("show keys", keys.show) { rig.key("Q").exists }
                rig.press("Hide keys")
                sleep(1)
                press("the time", keys.time) { !rig.key("Next clue").isHittable }
                app.terminate()
            }
        }
    }

    /// The rows of an open menu, pressed as soon as it is there and a while after, straight after a line.
    func test_5_theRowsOfAnOpenMenu() throws {
        for isPen in [false, true] {
            for wait in [0, 1.0] {
                try open("lists", upright: false, penIsFinger: isPen)
                when = "\(wait) s open, by \(isPen ? "the pen" : "a finger")"
                let (from, to) = (square(93).withOffset(CGVector(dx: 0, dy: -12)), square(93).withOffset(CGVector(dx: 0, dy: 14)))
                func row(_ menu: String, _ name: String) {
                    let place = middle(rig.key(menu))
                    if isPen {
                        from.press(forDuration: 0, thenDragTo: to, withVelocity: 300, thenHoldForDuration: 0)
                    } else {
                        write(then: 0)
                    }
                    place.tap()
                    let one = app.buttons.matching(NSPredicate(format: "label == %@", name)).firstMatch
                    guard one.waitForExistence(timeout: 4) else { return check(false, "\(menu) did not open") }
                    usleep(UInt32(wait * 1_000_000))
                    one.tap()
                }
                row("Layout", "Both ways")
                sleep(1)
                check(rig.key("Layout").value as? String == "Both ways", "the row Both ways")
                row("Share", "Copy link")
                // It says so for a second and a half, which is over before a walk can look. The link is on the pasteboard.
                check(!button("Copy link").exists, "the row Copy link")
                sleep(3)
                row("Share", "Show QR code")
                check(app.descendants(matching: .any)["QR code to join this room"].waitForExistence(timeout: 3), "the row Show QR code")
                app.terminate()
            }
        }
    }

    /// Presses by a finger with a letter written between every few of them, on squares in turn.
    func test_4_aHundred() throws {
        for layout in ["lists", "ways"] { try hundred(layout) }
    }

    private func hundred(_ layout: String) throws {
        try open(layout, upright: false)
        when = "\(layout), a hundred"
        let cells = [21, 50, 140, 200]
        let places = cells.map(square)
        let said = places.map(names)
        var faults: [String] = []
        for press in 0..<100 {
            if press % 4 == 1 { write(then: 0) }
            if let fault = self.press(places[press % 4], said[press % 4], after: 250_000) { faults.append("\(press) \(fault)") }
        }
        check(faults.isEmpty, "\(faults.count) of 100 presses")
        if !faults.isEmpty { XCTFail(faults.prefix(12).joined(separator: "; ")) }
    }
}
