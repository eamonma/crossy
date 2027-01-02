//
//  WideRoomWalk.swift
//  CrossyAppUITests
//
//  The room on an iPad by touch and by keyboard, over the offline demo room, with a picture of each step
//  (design/solve/UX.md, "A wide window"). It runs only when told where to write, on an iPad:
//
//      TEST_RUNNER_CROSSY_STILLS_DIR=<dir> xcodebuild test-without-building ... \
//          -only-testing:CrossyAppUITests/WideRoomWalk
//
//  The squares are found by where they are, since the board is one thing to a screen reader.
//

import XCTest

@MainActor
final class WideRoomWalk: XCTestCase {
    private var rig = RoomRig([], probe: false)
    private var directory = URL(fileURLWithPath: "/")
    private var app: XCUIApplication { rig.app }
    private static let isPhone = UIDevice.current.userInterfaceIdiom == .phone

    private func open(_ arguments: String, upright: Bool = false, layout: String = "lists") throws {
        guard let path = ProcessInfo.processInfo.environment["CROSSY_STILLS_DIR"] else {
            throw XCTSkip("set CROSSY_STILLS_DIR to walk")
        }
        continueAfterFailure = true
        directory = URL(fileURLWithPath: path)
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        XCUIDevice.shared.orientation = upright ? .portrait : .landscapeLeft
        rig = RoomRig(
            ["-demoRoom", "-room.wideLayout", layout] + arguments.split(separator: " ").map(String.init), probe: false)
        app.launch()
        XCTAssertTrue(rig.key("Back").waitForExistence(timeout: 90), "no room")
        sleep(3)
    }

    private func still(_ name: String, after seconds: Double = 1.2) {
        usleep(UInt32(seconds * 1_000_000))
        // Drawn again, so that a picture taken sideways lies sideways.
        let image = XCUIScreen.main.screenshot().image
        let format = UIGraphicsImageRendererFormat()
        format.scale = image.scale
        let upright = UIGraphicsImageRenderer(size: image.size, format: format).image { _ in image.draw(at: .zero) }
        try? upright.pngData()?.write(to: directory.appending(path: "\(name).png"))
    }

    private func at(_ x: CGFloat, _ y: CGFloat) -> XCUICoordinate {
        app.windows.firstMatch.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: x, dy: y))
    }

    private func say(_ line: String) {
        let url = directory.appending(path: "walk.txt")
        let old = (try? String(contentsOf: url, encoding: .utf8)) ?? ""
        try? (old + "\(name): \(line)\n").write(to: url, atomically: true, encoding: .utf8)
    }

    /// Your clue, whichever layout sets it.
    private var clue: XCUIElement {
        app.descendants(matching: .any).matching(NSPredicate(format: "label == 'Clue'")).firstMatch
    }

    private var clueSays: String { (clue.value as? String) ?? "" }

    /// A simulator may have this Mac's keyboard attached.
    private func showKeys() {
        if !rig.key("Q").exists { rig.press("Show keys") }
        XCTAssertTrue(rig.key("Q").waitForExistence(timeout: 5), "the letters did not come")
        sleep(1)
    }

    private var layoutName: String {
        usleep(700_000)
        return (rig.key("Layout").value as? String) ?? ""
    }

    private func choose(_ name: String) {
        rig.press("Layout")
        let one = app.buttons.matching(NSPredicate(format: "label == %@", name)).firstMatch
        XCTAssertTrue(one.waitForExistence(timeout: 5), "no \(name) in the menu")
        still("menu", after: 0.6)
        one.tap()
        sleep(1)
        XCTAssertEqual(layoutName, name)
    }

    // MARK: - Solving

    func test_1_solvingInBoth() throws {
        for (way, upright) in [("side", false), ("up", true)] {
            for layout in ["lists", "ways"] {
                try open("-demoBoard 15 -demoClue two", upright: upright, layout: layout)
                showKeys()
                still("\(layout)-\(way)-keys")
                rig.press("Hide keys")
                still("\(layout)-\(way)-away", after: 2)
                XCTAssertFalse(rig.key("Q").exists, "the letters are still there")
                rig.press("Show keys")
                XCTAssertTrue(rig.key("Q").waitForExistence(timeout: 5), "the letters did not come back")
                rig.press("React")
                still("\(layout)-\(way)-fan", after: 0.8)
                rig.press("React")
            }
        }
    }

    /// The button in the bar and `\` both change it, in the middle of a word and in the middle of a rebus.
    func test_2_changingLayoutKeepsYourPlace() throws {
        try open("-demoBoard 15 -demoClue one")
        showKeys()
        rig.press("S")
        let before = clueSays
        choose("Both ways")
        still("change-menu-chosen")
        XCTAssertEqual(clueSays, before)
        rig.press("Rebus")
        rig.press("T")
        rig.press("O")
        let entry = clueSays
        say("rebus reads: \(entry)")
        app.typeKey("\\", modifierFlags: [])
        say("after the key: \(layoutName)")
        XCTAssertEqual(layoutName, "Both lists", "the key changed nothing")
        XCTAssertEqual(clueSays, entry, "the rebus entry was not kept")
        still("change-key-rebus")
        // It is kept for the next room.
        choose("Both ways")
        app.terminate()
        app.launchArguments = ["-demoRoom"]
        app.launch()
        XCTAssertTrue(rig.key("Layout").waitForExistence(timeout: 60))
        XCTAssertEqual(layoutName, "Both ways", "the choice was not kept")
        choose("Both lists")
    }

    /// `\` with the letters away, with them shown, and with a rebus open.
    func test_2a_theKeyAlone() throws {
        try open("-demoBoard 15 -demoClue one")
        var expected = "Both lists"
        func type(_ keys: [String], _ when: String) {
            for key in keys {
                let was = layoutName
                app.typeKey(key, modifierFlags: [])
                // A simulator changes to this Mac's own keyboard at times, where that key may be another letter.
                if key == "\\", layoutName == was { app.typeKey(key, modifierFlags: []) }
                if key == "\\" { expected = expected == "Both lists" ? "Both ways" : "Both lists" }
                say("\(when), \(key): \(layoutName), \(clueSays)")
                XCTAssertEqual(layoutName, expected, "\(when), \(key)")
            }
        }
        type(["h", "\\", "\\"], "letters away")
        showKeys()
        type(["h", "\\", "\\"], "letters shown")
        rig.press("Rebus")
        rig.press("T")
        type(["o", "\\", "\\"], "a rebus open")
    }

    /// A letter on a keyboard puts the letters away, and the board takes their room.
    func test_3_typingOnAKeyboard() throws {
        for layout in ["lists", "ways"] {
            try open("-demoBoard 15 -demoClue two", layout: layout)
            app.typeKey("h", modifierFlags: [])
            still("\(layout)-typed", after: 2)
            XCTAssertFalse(rig.key("Q").exists)
            for _ in 0..<12 { app.typeKey("\t", modifierFlags: []) }
            still("\(layout)-typed-tabs")
        }
    }

    /// A square in the board's top row, which in Both ways is beside the bar's buttons, and a clue in the list.
    func test_4_pressingSquaresAndClues() throws {
        try open("-demoBoard 15 -demoClue two", layout: "ways")
        // Over the keys the board is up between the bar's buttons.
        showKeys()
        let before = clueSays
        // The top row, in the middle of the window.
        at(rig.screen.midX, 46).tap()
        sleep(1)
        still("ways-top-row")
        XCTAssertNotEqual(clueSays, before, "the top row cannot be pressed")
        clue.tap()
        still("ways-every-clue")
        choose("Both lists")
        let down = app.buttons.matching(NSPredicate(format: "label BEGINSWITH '9 Down'")).firstMatch
        if down.exists {
            down.tap()
            still("lists-chose")
            XCTAssertTrue(clueSays.hasPrefix("9 Down"), clueSays)
        } else {
            say("no row for 9 Down")
        }
    }

    /// Over the keys Both ways has its board up between the bar's buttons. The buttons are still the bar's, and a press
    /// on one chooses no square.
    func test_4a_theBarsButtonsBesideTheBoard() throws {
        try open("-demoBoard 15 -demoClue two", layout: "ways")
        showKeys()
        for column in [0.3, 0.5, 0.7] as [CGFloat] {
            let was = clueSays
            at(rig.screen.width * column, 46).tap()
            usleep(700_000)
            say("the top row at \(column): \(clueSays)")
            XCTAssertNotEqual(clueSays, was, "the top row cannot be pressed at \(column)")
        }
        // The bar draws as much round each side, so this is a circle with nobody waiting.
        let back = rig.key("Back").frame
        XCTAssertEqual(back.width, back.height, "back is not round")
        let before = clueSays
        rig.press("Layout")
        let lists = app.buttons.matching(NSPredicate(format: "label == 'Both lists'")).firstMatch
        XCTAssertTrue(lists.waitForExistence(timeout: 5), "the layout menu did not open")
        XCTAssertEqual(clueSays, before)
        at(rig.screen.midX, rig.screen.height - 6).tap()
        sleep(1)
        let chosen = clueSays
        app.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Shared time'")).firstMatch.tap()
        sleep(1)
        still("ways-bar-facts")
        XCTAssertFalse(rig.key("Layout").isHittable, "the clock did not open the facts")
        at(20, rig.screen.midY).tap()
        sleep(1)
        XCTAssertEqual(clueSays, chosen, "a press on a button chose a square")
    }

    /// The keys away and back, three times, for a film of the movement.
    func test_5a_theKeysGoingAndComing() throws {
        for layout in ["lists", "ways"] {
            try open("-demoBoard 15 -demoClue two", layout: layout)
            showKeys()
            for _ in 0..<3 {
                rig.press("Hide keys")
                sleep(2)
                rig.press("Show keys")
                sleep(2)
            }
        }
    }

    // MARK: - Every other state

    func test_5_otherStates() throws {
        let states = [
            ("five", ""), ("twentyone", "-demoBoard 21"), ("twentyfive", "-demoBoard 25"),
            ("watching", "-demoBoard 15 -i2cSpectator"), ("ended", "-demoBoard 15 -i2dAbandoned"),
            ("vote", "-demoBoard 15 -voteOpen"), ("crowd", "-demoBoard 15 -stress"),
            ("rebus", "-demoBoard 15 -demoRebus five"), ("flare", "-demoBoard 15 -demoFlare busy -demoFlareKeep"),
            ("guess", "-demoPencil"), ("long", "-demoBoard 15 -demoClue long"),
        ]
        for (name, arguments) in states {
            for layout in ["lists", "ways"] {
                try open(arguments, layout: layout)
                still("state-\(name)-\(layout)", after: name == "vote" ? 5 : 2)
            }
        }
        for (name, arguments) in states where ["watching", "vote", "five", "twentyone"].contains(name) {
            for layout in ["lists", "ways"] {
                try open(arguments, upright: true, layout: layout)
                still("state-\(name)-\(layout)-up", after: name == "vote" ? 5 : 2)
            }
        }
    }

    /// The largest text, dark, and right to left.
    func test_5b_otherLooks() throws {
        let looks = [
            ("largest", "-UIPreferredContentSizeCategoryName UICTContentSizeCategoryAccessibilityXXXL"),
            ("dark", "-appearance dark"), ("rtl", "-AppleTextDirection YES -NSForceRightToLeftWritingDirection YES"),
        ]
        for (name, arguments) in looks {
            for layout in ["lists", "ways"] {
                try open("-demoBoard 15 -demoClue two " + arguments, layout: layout)
                showKeys()
                still("look-\(name)-\(layout)-keys")
                rig.press("Hide keys")
                still("look-\(name)-\(layout)-away")
            }
            try open("-demoBoard 15 -demoClue two " + arguments, upright: true)
            still("look-\(name)-lists-up")
            try open("-demoEndgame seven " + arguments)
            still("look-\(name)-story", after: 3)
        }
    }

    // MARK: - Turning and resizing

    /// The window made other sizes, the phone's among them, and wide again. A walk cannot take hold of a window's
    /// corner, so the demo room is given each size in turn (-demoWindow).
    func test_6a_resizingKeepsYourPlace() throws {
        for layout in ["lists", "ways"] {
            try open("-demoBoard 15 -demoClue lateDown -demoWindow 1210x834,951x669,605x834,393x834,1210x834", layout: layout)
            let before = clueSays
            for step in 1...5 {
                still("resize-\(layout)-\(step)", after: step == 1 ? 0 : 3.8)
                XCTAssertEqual(clueSays, before, "\(step)")
            }
        }
    }

    func test_6_turningKeepsYourPlace() throws {
        for layout in ["lists", "ways"] {
            try open("-demoBoard 15 -demoClue lateDown", layout: layout)
            let before = clueSays
            XCUIDevice.shared.orientation = .portrait
            still("turn-\(layout)-1", after: 2)
            XCUIDevice.shared.orientation = .landscapeLeft
            still("turn-\(layout)-2", after: 2)
            XCTAssertEqual(clueSays, before)
        }
    }

    // MARK: - The finished room

    func test_7_theFinish() throws {
        try open("-demoEndgame five -i2dComplete")
        for second in 1...9 { still("finish-\(second)", after: 0.7) }
        still("finish-rest", after: 14)
        try open("-demoEndgame seven")
        still("story-side", after: 3)
        try open("-demoEndgame seven", upright: true)
        still("story-up", after: 3)
    }

    /// The log by a finger: slowly, thrown, caught in the middle of a throw, while it plays, past its last row and
    /// back, and with the iPad turned in the middle. Each step is written down as the clock in the bar, so that the
    /// same walk on an iPhone can be read beside it.
    func test_8_theLogByTouch() throws {
        for layout in Self.isPhone ? ["phone"] : ["lists", "ways"] {
            try open("-demoEndgame seven", layout: layout)
            sleep(3)
            let isPhone = Self.isPhone
            let x = rig.screen.width * (isPhone ? 0.5 : 0.82)
            let y = rig.screen.height * (isPhone ? 0.76 : 0.5)
            let reach: CGFloat = 90
            func drag(_ name: String, by dy: CGFloat, at speed: CGFloat, hold: TimeInterval = 0.3, after: Double = 0.4) {
                at(x, y - dy / 2).press(
                    forDuration: 0.05, thenDragTo: at(x, y + dy / 2), withVelocity: .init(rawValue: speed),
                    thenHoldForDuration: hold)
                usleep(UInt32(after * 1_000_000))
                say("\(layout) \(name): \(clock)")
                still("log-\(layout)-\(name)", after: 0)
            }
            say("\(layout) start: \(clock)")
            drag("0-slow-far", by: 200, at: 120)
            drag("0-slow-far-again", by: 200, at: 120)
            for step in 1...4 { drag("1-slow-\(step)", by: reach, at: 120) }
            drag("2-slow-on", by: -reach, at: 120)
            drag("3-thrown", by: reach, at: 1800, hold: 0, after: 0.05)
            at(x, y).press(forDuration: 0.5)
            say("\(layout) caught: \(clock)")
            usleep(900_000)
            say("\(layout) still caught: \(clock)")
            drag("4-thrown-and-left", by: reach, at: 1800, hold: 0, after: 2)
            rig.press("Play the solve")
            usleep(1_200_000)
            say("\(layout) playing: \(clock)")
            drag("5-while-playing", by: -reach, at: 300)
            usleep(900_000)
            say("\(layout) after that: \(clock)")
            for _ in 0..<14 {
                at(x, y + reach).press(
                    forDuration: 0.02, thenDragTo: at(x, y - reach), withVelocity: 3000, thenHoldForDuration: 0)
            }
            still("log-\(layout)-6-past-the-end", after: 1.5)
            say("\(layout) past the end: \(clock)")
            drag("7-back", by: reach, at: 1200, hold: 0, after: 1.5)
            guard !isPhone else { continue }
            XCUIDevice.shared.orientation = .portrait
            still("log-\(layout)-8-turned", after: 2)
            say("\(layout) turned: \(clock)")
            let (ux, uy) = (rig.screen.width * 0.5, rig.screen.height * 0.8)
            at(ux, uy).press(
                forDuration: 0.05, thenDragTo: at(ux, uy + reach), withVelocity: 300, thenHoldForDuration: 0.2)
            still("log-\(layout)-9-turned-dragged", after: 0.5)
            say("\(layout) turned and dragged: \(clock)")
            XCUIDevice.shared.orientation = .landscapeLeft
            still("log-\(layout)-10-back", after: 2)
            say("\(layout) turned back: \(clock)")
        }
    }

    /// The replay's moment, as the bar's clock shows it.
    private var clock: String {
        let label = app.navigationBars.descendants(matching: .any)
            .matching(NSPredicate(format: "label MATCHES '.*[0-9]:[0-9][0-9].*'")).firstMatch
        return label.exists ? label.label : "no clock"
    }

    // MARK: - The app round the room

    /// The screens that are not a room, which have no width of their own yet: each opens, and a picture shows that
    /// it can be used.
    func test_9_theOtherScreens() throws {
        let screens = [
            ("welcome", "-i3Fixture"), ("rooms", "-i3Fixture -i3SignedIn"),
            ("puzzles", "-i3Fixture -i3SignedIn -i3Tab puzzles"), ("crews", "-i3Fixture -i3SignedIn -i3Crews"),
            ("settings", "-i3Fixture -i3SignedIn -i3Tab settings"),
            ("solving", "-i3Fixture -i3SignedIn -i3Tab settings -settingsPage solving"),
            ("join", "-i3Fixture -i3SignedIn -i3Join"), ("studio", "-i3Fixture -i3SignedIn -i3Tab puzzles -i3Studio"),
        ]
        guard let path = ProcessInfo.processInfo.environment["CROSSY_STILLS_DIR"] else {
            throw XCTSkip("set CROSSY_STILLS_DIR to walk")
        }
        directory = URL(fileURLWithPath: path)
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        for (name, arguments) in screens {
            XCUIDevice.shared.orientation = .landscapeLeft
            rig = RoomRig(arguments.split(separator: " ").map(String.init), probe: false)
            app.launch()
            still("screen-\(name)-side", after: 5)
            if name == "studio" {
                app.descendants(matching: .any).matching(identifier: "open-studio").firstMatch.tap()
                still("screen-studio-open-side", after: 5)
            }
            XCUIDevice.shared.orientation = .portrait
            still("screen-\(name)-up", after: 2)
        }
    }

    /// From Rooms into a room and back, as a person goes.
    func test_9a_fromRoomsIntoARoom() throws {
        guard let path = ProcessInfo.processInfo.environment["CROSSY_STILLS_DIR"] else {
            throw XCTSkip("set CROSSY_STILLS_DIR to walk")
        }
        directory = URL(fileURLWithPath: path)
        XCUIDevice.shared.orientation = .landscapeLeft
        rig = RoomRig(RoomRig.fixtureShell, probe: false)
        app.launch()
        XCTAssertTrue(app.staticTexts["Wednesday crossword"].waitForExistence(timeout: 60))
        sleep(2)
        at(rig.screen.width * 0.25, rig.screen.height * 0.5).tap()
        still("screen-room-pushed-1", after: 0.3)
        still("screen-room-pushed-2", after: 3)
        XCTAssertTrue(rig.key("Layout").waitForExistence(timeout: 30), "the room has no layout menu")
        rig.press("Back")
        still("screen-room-popped", after: 2)
        XCTAssertTrue(app.staticTexts["Wednesday crossword"].waitForExistence(timeout: 10))
    }
}
