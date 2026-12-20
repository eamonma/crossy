//
//  ColoursStills.swift
//  CrossyAppUITests
//
//  The looks on screen, walked offline (the demo room, and the fixture shell's Rooms and
//  Settings, Colours): every theme in each mode it offers, set for the run with the app's own
//  launch keys (-appearance, -themeDay, -themeNight, -themesUnlocked), and the unlock on the
//  Colours page tapped for real: five taps on Crosstopher, his face after each, the page after,
//  and the long press that offers to hide the pair again. Evidence only: it asserts only that
//  each step landed, and runs only when told where to write:
//
//      TEST_RUNNER_CROSSY_STILLS_DIR=<dir> \
//          xcodebuild test-without-building ... -only-testing:CrossyAppUITests/ColoursStills
//
//  The unlock walk needs a device that has not unlocked yet: uninstall the app first.
//

import XCTest

@MainActor
final class ColoursStills: XCTestCase {
    private var directory = URL(fileURLWithPath: "/")

    private func prepare() throws {
        guard let path = ProcessInfo.processInfo.environment["CROSSY_STILLS_DIR"] else {
            throw XCTSkip("set CROSSY_STILLS_DIR to take the stills")
        }
        continueAfterFailure = false
        directory = URL(fileURLWithPath: path)
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        RoomRig.unlock()
    }

    private func save(_ name: String) {
        let png = XCUIScreen.main.screenshot().pngRepresentation
        try? png.write(to: directory.appendingPathComponent("\(name).png"))
    }

    /// The launch keys for a look: the mode on screen, and the theme for it.
    private func look(_ day: String, _ night: String, mode: String) -> [String] {
        ["-appearance", mode, "-themeDay", day, "-themeNight", night, "-themesUnlocked", "YES"]
    }

    private static let room = ["-demoRoom"]
    private static let rooms = ["-i3Fixture", "-i3SignedIn"]
    private static let colours = [
        "-i3Fixture", "-i3SignedIn", "-i3Tab", "settings", "-settingsPage", "colors",
    ]

    private func shoot(_ name: String, _ arguments: [String], waitFor: (XCUIApplication) -> XCUIElement) {
        let app = XCUIApplication()
        app.launchArguments = arguments
        app.launch()
        XCTAssertTrue(waitFor(app).waitForExistence(timeout: 120), "\(name) never stood")
        sleep(4)
        save(name)
        app.terminate()
    }

    /// Every theme beside Studio, with the modes it offers. `CROSSY_STILLS_ONLY` (ids, comma
    /// separated) narrows a run to some of them.
    private static let themes: [(id: String, modes: [String])] = [
        ("pink", ["light", "dark"]), ("library", ["light", "dark"]),
        ("blueprint", ["light", "dark"]), ("straw", ["light", "dark"]),
        ("umber", ["light", "dark"]), ("oled", ["dark"]), ("dusk", ["dark"]),
    ]

    func test_everyLook() throws {
        try prepare()
        let only = ProcessInfo.processInfo.environment["CROSSY_STILLS_ONLY"]
            .map { Set($0.split(separator: ",").map(String.init)) }
        var looks: [(String, String, String, String)] = []  // name, day, night, mode
        for (id, modes) in Self.themes where only?.contains(id) ?? true {
            for mode in modes {
                let dark = mode == "dark"
                looks.append(("\(id)-\(mode)", dark ? "studio" : id, dark ? id : "studio", mode))
            }
        }
        if only == nil {
            looks.append(("pink-day-oled-night-light", "pink", "oled", "light"))
            looks.append(("pink-day-oled-night-dark", "pink", "oled", "dark"))
        }
        for (name, day, night, mode) in looks {
            let keys = look(day, night, mode: mode)
            shoot("ios-\(name)-room", Self.room + keys) { $0.windows.firstMatch }
            shoot("ios-\(name)-rooms", Self.rooms + keys) { $0.buttons["Settings"] }
            shoot("ios-\(name)-colours", Self.colours + keys) { $0.staticTexts["Colours by day"] }
        }
    }

    func test_theUnlock() throws {
        try prepare()
        let app = XCUIApplication()
        app.launchArguments = Self.colours + ["-appearance", "light"]
        app.launch()
        XCTAssertTrue(app.staticTexts["Colours by day"].waitForExistence(timeout: 120))
        sleep(2)
        save("ios-unlock-page-before")
        let him = app.buttons["Crosstopher"]
        let list = app.collectionViews.firstMatch
        for _ in 0..<3 {
            list.swipeUp(velocity: .slow)
            sleep(1)
        }
        try? app.debugDescription.write(
            to: directory.appendingPathComponent("ios-unlock-tree.txt"), atomically: true,
            encoding: .utf8)
        XCTAssertTrue(him.isHittable, "Crosstopher is not on the page")
        sleep(1)
        save("ios-unlock-tap-0")
        // His face after each tap of a run: a run of n quick taps, a still, then a pause past
        // the two-second window so the next run starts over. The fifth run unlocks.
        for n in 1...5 {
            let start = Date()
            for _ in 0..<n { him.tap() }
            save("ios-unlock-tap-\(n)")
            print("run of \(n) took \(Date().timeIntervalSince(start))s")
            if n < 5 { sleep(3) }
        }
        sleep(2)
        save("ios-unlock-after")
        let straw = app.descendants(matching: .any)["Straw"].firstMatch
        XCTAssertTrue(straw.waitForExistence(timeout: 5), "the hidden pair never arrived")
        list.swipeDown(velocity: .slow)
        sleep(1)
        save("ios-unlock-page-after")
        straw.press(forDuration: 1.0)
        let hide = app.buttons["Hide"]
        XCTAssertTrue(hide.waitForExistence(timeout: 5), "the long press offered nothing")
        sleep(1)
        save("ios-unlock-hide-confirmation")
        // The confirmation is a popover with no Cancel row on this iOS: a tap outside dismisses.
        app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.08)).tap()
        app.terminate()
    }

    /// Light or dark switched in the app, not pinned on the launch line: Dark repaints the
    /// page at once, and System hands the scheme back to the device (light on this simulator).
    func test_theAppearanceSwitch() throws {
        try prepare()
        let app = XCUIApplication()
        app.launchArguments = Self.colours
        app.launch()
        XCTAssertTrue(app.staticTexts["Colours by day"].waitForExistence(timeout: 120))
        sleep(2)
        app.buttons["Dark"].tap()
        sleep(2)
        save("ios-appearance-dark")
        app.buttons["System"].tap()
        sleep(2)
        save("ios-appearance-system")
        app.terminate()
    }
}
