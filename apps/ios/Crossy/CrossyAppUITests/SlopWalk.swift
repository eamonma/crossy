//
//  SlopWalk.swift
//  CrossyAppUITests
//
//  Slop walked by touch on the offline stand-in (-i3Fixture -i3SignedIn -i3Slop <stage>, FixtureSlop): from
//  Puzzles through asking and the wait to solving, every stage and every way an ask ends, for the person who
//  asked and for a friend, and a waiting room's link, signed in and out. A still at each step, as CrewsWalk
//  keeps them (CROSSY_STILLS_DIR, CROSSY_STILLS_PASS, CROSSY_STILLS_TEXT).
//

import XCTest

@MainActor
final class SlopWalk: XCTestCase {
    private let app = XCUIApplication()
    private let environment = ProcessInfo.processInfo.environment
    private var pass: String { environment["CROSSY_STILLS_PASS"] ?? "light" }
    private static let link = "crossy://slop/AbCdEfGhIjKlMnOpQrSt_-"

    override func setUp() async throws {
        continueAfterFailure = true
        RoomRig.unlock()
    }

    private func launch(_ arguments: String, signedIn: Bool = true) {
        var all = ["-i3Fixture", "-appearance", pass]
        if signedIn { all.append("-i3SignedIn") }
        if let size = environment["CROSSY_STILLS_TEXT"] { all += ["-UIPreferredContentSizeCategoryName", size] }
        app.launchArguments = all + arguments.split(separator: " ").map(String.init)
        app.launch()
    }

    @discardableResult
    private func still(_ name: String, after seconds: Double = 1) -> XCUIScreenshot {
        Thread.sleep(forTimeInterval: seconds)
        let shot = XCUIScreen.main.screenshot()
        if let path = environment["CROSSY_STILLS_DIR"] {
            let folder = URL(fileURLWithPath: path)
            try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
            try? shot.pngRepresentation.write(to: folder.appendingPathComponent("\(name)-\(pass).png"))
        } else {
            let kept = XCTAttachment(screenshot: shot)
            kept.name = name
            kept.lifetime = .keepAlways
            add(kept)
        }
        return shot
    }

    private func element(_ id: String) -> XCUIElement {
        app.descendants(matching: .any).matching(identifier: id).firstMatch
    }
    private func press(_ label: String, line: UInt = #line) {
        let button = app.buttons.matching(NSPredicate(format: "label == %@", label)).firstMatch
        XCTAssertTrue(button.waitForExistence(timeout: 20), "no button \(label)", line: line)
        if button.exists { button.tap() }
    }
    /// With less motion there is no snake to put away.
    private func putSnakeAway() {
        let button = app.buttons.matching(NSPredicate(format: "label == 'Pick a square instead'")).firstMatch
        if button.waitForExistence(timeout: UIAccessibility.isReduceMotionEnabled ? 1 : 20) { button.tap() }
        sees("Pick a square to start on")
    }
    private func sees(_ words: String, for seconds: Double = 20, line: UInt = #line) {
        let found = app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@", words)).firstMatch
        XCTAssertTrue(found.waitForExistence(timeout: seconds), "does not say \(words)", line: line)
    }
    private func misses(_ words: String, line: UInt = #line) {
        let found = app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@", words)).firstMatch
        XCTAssertFalse(found.exists, "says \(words)", line: line)
    }
    private func at(_ point: CGPoint) -> XCUICoordinate {
        app.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: point.x, dy: point.y))
    }
    private func square(_ cell: Int, size: Int = 9) -> CGPoint {
        let board = element("slop-board").frame
        let side = board.width / CGFloat(size)
        return CGPoint(
            x: board.minX + (CGFloat(cell % size) + 0.5) * side, y: board.minY + (CGFloat(cell / size) + 0.5) * side)
    }
    /// The words, Return, which goes on to the choices, and Make.
    private func ask(_ words: String, in field: XCUIElement) {
        field.typeText(words)
        Thread.sleep(forTimeInterval: 0.5)
        field.typeText("\n")
        XCTAssertTrue(element("slop-make").waitForExistence(timeout: 10), "Return did not lead to the choices")
        Thread.sleep(forTimeInterval: 1)
        element("slop-make").tap()
    }
    /// The foil, off in strokes as a thumb takes it.
    private func scratch(_ share: Double = 1) {
        // Until there is a pattern there is no board to ask: it stands from edge to edge over the line.
        let side = app.frame.width
        let board = CGRect(x: 0, y: element("slop-line").frame.minY - side - 16, width: side, height: side)
        let rows = 7
        for row in 0..<Int((Double(rows) * share).rounded(.up)) {
            let y = board.minY + board.height * (CGFloat(row) + 0.5) / CGFloat(rows)
            let ends = [CGPoint(x: board.minX + 24, y: y), CGPoint(x: board.maxX - 8, y: y + 10)]
            at(ends[row % 2]).press(
                forDuration: 0.02, thenDragTo: at(ends[1 - row % 2]), withVelocity: 1600, thenHoldForDuration: 0)
        }
    }

    // MARK: Puzzles to solving

    func test_fromPuzzlesThroughAskingAndTheWait_toSolving() throws {
        // The puzzle waits for the square, however slowly this Mac walks.
        launch("-i3Tab puzzles -i3Slop ask -i3SlopPace 10 -i3SlopHeld")
        XCTAssertTrue(element("slop-row").waitForExistence(timeout: 20))
        still("01-puzzles")
        element("slop-row").tap()
        let field = element("slop-words")
        XCTAssertTrue(field.waitForExistence(timeout: 10))
        still("02-asking", after: 1.5)
        XCTAssertTrue(app.keyboards.firstMatch.waitForExistence(timeout: 10), "the keyboard is not up")
        XCTAssertFalse(element("slop-next").isEnabled, "Next with nothing typed")
        field.typeText("a pigeon's five year plan")
        still("03-asking-typed", after: 1.5)
        element("slop-next").tap()
        XCTAssertTrue(app.keyboards.firstMatch.waitForNonExistence(timeout: 5), "the keyboard is still up")
        still("03-asking-poster", after: 1.5)
        for size in ["15 × 15", "9 × 9"] {
            element("slop-size").tap()
            if size == "15 × 15" { still("03-asking-size", after: 1) }
            press(size)
            Thread.sleep(forTimeInterval: 0.6)
            XCTAssertEqual(element("slop-size").value as? String, size)
        }
        // Back to the words by pressing them, and on again.
        field.tap()
        XCTAssertTrue(app.keyboards.firstMatch.waitForExistence(timeout: 5), "pressing the words is not typing")
        element("slop-next").tap()
        XCTAssertTrue(element("slop-make").waitForExistence(timeout: 5))
        Thread.sleep(forTimeInterval: 1)
        element("slop-make").tap()

        sees("Finding words to fit")
        still("04-foil", after: 0.5)
        sees("Placing the black squares")
        // The pattern is final: the way in without a snake is one press.
        putSnakeAway()
        let cell = 9 * 2 + 4
        at(square(cell)).tap()
        still("06-picked", after: 0.5)
        let board = element("slop-board").frame
        let waiting = try edges(XCUIScreen.main.screenshot(), board)

        // The board stands still, and the person is on the square they picked.
        let slot = app.descendants(matching: .any)["Clue"]
        XCTAssertTrue(slot.waitForExistence(timeout: 30), "never got to solving")
        let solving = try edges(still("08-solving", after: 2.5), board)
        XCTAssertEqual(waiting, solving, "the board moved")
        XCTAssertTrue((slot.value as? String ?? "").hasPrefix("10 Across"), "starts at \(slot.value ?? "nothing")")
        XCTAssertFalse(element("slop-line").exists, "the waiting room is still up")

        press("Back")
        XCTAssertTrue(element("slop-row").waitForExistence(timeout: 10), "back is not Puzzles")
    }

    /// The page is pushed and the keyboard called at the same time, and whichever comes first the keyboard stays.
    func test_theKeyboardComesUp_everyTimeAskingOpens() {
        for launchNumber in 1...3 {
            launch("-i3Tab puzzles -i3Slop ask")
            XCTAssertTrue(element("slop-row").waitForExistence(timeout: 20))
            for opening in 1...6 {
                element("slop-row").tap()
                let keys = app.keyboards.firstMatch
                XCTAssertTrue(keys.waitForExistence(timeout: 5), "launch \(launchNumber), opening \(opening)")
                Thread.sleep(forTimeInterval: 1)
                XCTAssertTrue(keys.exists, "launch \(launchNumber), opening \(opening): it went again")
                app.navigationBars.buttons.firstMatch.tap()
                XCTAssertTrue(element("slop-row").waitForExistence(timeout: 10))
            }
        }
    }

    /// Where the board's first row and first column turn from white to black, in pixels. The puzzle's mask is
    /// `...##....` across and `....#....` down.
    private func edges(_ shot: XCUIScreenshot, _ board: CGRect) throws -> [Int] {
        let image = try XCTUnwrap(shot.image.cgImage)
        let data = try XCTUnwrap(image.dataProvider?.data as Data?)
        let scale = CGFloat(image.width) / app.frame.width
        let bytes = image.bitsPerPixel / 8
        func isBlack(_ x: Int, _ y: Int) -> Bool {
            let i = y * image.bytesPerRow + x * bytes
            return data[i..<i + 3].allSatisfy { $0 < 90 }
        }
        func turn(_ range: ClosedRange<Int>, _ test: (Int) -> Bool) -> Int { range.first(where: test) ?? -1 }
        let side = board.width / 9 * scale
        let (left, top) = (board.minX * scale, board.minY * scale)
        let (x, y) = (Int(left + side * 2.5), Int(top + side * 0.8))
        let across = turn(x...x + Int(side)) { isBlack($0, y) }
        let (x2, y2) = (Int(left + side * 0.8), Int(top + side * 3.5))
        let down = turn(y2...y2 + Int(side)) { isBlack(x2, $0) }
        XCTAssertGreaterThan(across, 0, "no black square across")
        XCTAssertGreaterThan(down, 0, "no black square down")
        return [across, down]
    }

    // MARK: Every stage

    func test_everyStage() {
        for size in ["9", "15"] {
            let tail = size == "15" ? "-15" : ""
            launch("-i3Slop words -i3SlopRoom -i3SlopSize \(size)")
            sees("Finding words to fit")
            still("10-foil\(tail)")
            scratch(0.55)
            still("11-half\(tail)", after: 0.6)
            scratch(0.85)
            still("12-joke\(tail)", after: 0.8)

            launch("-i3Slop grid -i3SlopRoom -i3SlopSize \(size)")
            sees("Placing the black squares")
            still("13-patterns\(tail)", after: 5)

            launch("-i3Slop clues -i3SlopRoom -i3SlopSize \(size)")
            putSnakeAway()
            at(square(size == "15" ? 47 : 22, size: Int(size)!)).tap()
            still("14-pick\(tail)", after: 1)

            launch("-i3Slop clues -i3SlopRoom -i3SlopSize \(size)")
            if !UIAccessibility.isReduceMotionEnabled { sees("Pick a square instead") }
            at(square(size == "15" ? 100 : 40, size: Int(size)!)).press(
                forDuration: 0.02, thenDragTo: at(square(size == "15" ? 103 : 43, size: Int(size)!)))
            still("15-snake\(tail)", after: 1.2)
        }
        launch("-i3Slop checks -i3SlopRoom")
        still("16-checking", after: 5)
        launch("-i3Slop ahead -i3SlopRoom")
        still("17-ahead", after: 3)
    }

    // MARK: Every end, for the person who asked and for a friend

    func test_everyEnd() {
        for end in ["stopped", "unfinished", "noCrossword", "refused"] {
            launch("-i3Slop \(end) -i3SlopRoom")
            sees("Change the words")
            still("20-\(end)", after: 1.5)
            launch("-i3Slop \(end) -i3SlopRoom -i3SlopAs friend")
            XCTAssertTrue(element("slop-line").waitForExistence(timeout: 20))
            still("21-\(end)-friend", after: 1.5)
            misses("Change the words")
        }
        // The last was refused, and why is for whoever typed the words.
        let friend = element("slop-line").label
        XCTAssertFalse(friend.contains("words"), friend)
    }

    func test_privateWordsAreOnNoFriendsScreen_INV6() {
        launch("-i3Slop words -i3SlopRoom -i3SlopAs friend -i3SlopWords kept")
        XCTAssertTrue(element("slop-line").waitForExistence(timeout: 20))
        still("30-kept-friend", after: 1.5)
        misses("goose")
        launch("-i3Slop words -i3SlopRoom -i3SlopWords kept")
        XCTAssertTrue(element("slop-line").waitForExistence(timeout: 20))
        // Their own words are read to the person who typed them, in the one place and not on the poster.
        still("31-kept-yours", after: 1.5)
    }

    // MARK: Not now

    func test_whyNot() {
        // What is known before they ask is said before they type.
        for (why, says) in [
            ("closed", "Slop is closed for now"), ("busy", "Slop has too many puzzles to make"),
            ("dayFull", "You can ask for another puzzle"), ("offline", "Check your connection"), ("words", "Take the character out"),
        ] {
            launch("-i3Slop ask -i3SlopAsk -i3SlopNo \(why)")
            let field = element("slop-words")
            XCTAssertTrue(field.waitForExistence(timeout: 20))
            if ["offline", "words"].contains(why) {
                field.tap()
                ask("a goose who keeps a hotel", in: field)
            }
            still("40-no-\(why)", after: 2)
            sees(says)
            XCTAssertTrue(field.exists, "\(why) left the page")
            if ["closed", "dayFull"].contains(why) { XCTAssertFalse(app.keyboards.firstMatch.exists, "a keyboard for nothing to type") }
        }
        // Theirs is being made already, by another device: asking leads to it.
        launch("-i3Slop ask -i3SlopAsk -i3SlopNo running")
        let field = element("slop-words")
        XCTAssertTrue(field.waitForExistence(timeout: 20))
        field.tap()
        ask("a goose who keeps a hotel", in: field)
        XCTAssertTrue(element("slop-line").waitForExistence(timeout: 10), "asking did not lead to it")
        still("41-no-running")
    }

    // MARK: Coming back

    func test_aPuzzleBeingMadeIsFoundAgainFromPuzzles() {
        launch("-i3Tab puzzles -i3Slop clues -i3SlopRoom")
        XCTAssertTrue(element("slop-line").waitForExistence(timeout: 20))
        app.terminate()
        launch("-i3Tab puzzles -i3Slop clues -i3SlopOff")
        sees("Honk for Service")
        still("50-puzzles-running", after: 1.5)
        element("slop-row").tap()
        XCTAssertTrue(element("slop-line").waitForExistence(timeout: 10))
    }

    func test_anAccountWithoutSlop_hasNoWayIn() {
        launch("-i3Tab puzzles")
        sees("Themeless Saturday")
        XCTAssertFalse(element("slop-row").exists)
    }

    // MARK: The link

    func test_theLink_signedIn() {
        launch("-i3Slop ask -i3SlopOff -i3SlopAs friend")
        app.open(URL(string: Self.link)!)
        sees("Join the waiting room")
        still("60-link", after: 1.5)
        press("Join the waiting room")
        XCTAssertTrue(element("slop-line").waitForExistence(timeout: 20))
        for state in ["on", "solved", "closed", "neverMade", "none"] {
            launch("-i3Slop ask -i3SlopLink \(state)")
            app.open(URL(string: Self.link)!)
            still("61-link-\(state)", after: 3)
        }
    }

    func test_theLink_signedOut_signsInAndJoins() {
        launch("-i3Slop ask -i3SlopOff -i3SlopAs friend", signedIn: false)
        app.open(URL(string: Self.link)!)
        sees("Continue with Apple")
        still("62-link-signed-out", after: 1.5)
        // Welcome has the same button, under the sheet.
        let ways = app.buttons.matching(NSPredicate(format: "label == 'Continue with Apple'"))
        ways.element(boundBy: ways.count - 1).tap()
        press("Join the waiting room")
        XCTAssertTrue(element("slop-line").waitForExistence(timeout: 20))
    }
}
