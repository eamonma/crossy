//
//  CameraSheetStills.swift
//  CrossyAppUITests
//
//  The camera sheet's stills, Show on a TV's and Join a room's, walked offline. Show on a TV
//  opens from the demo room's share menu over the TV stand-in (-demoScreens, ScreensStandIn);
//  Join a room opens at launch over the fixture shell (-i3Fixture -i3SignedIn -i3Join). The
//  simulator has no camera, so the window shows the debug stand-in frame (-demoCamera,
//  CodeCameraStandIn): a drawing, never a camera's picture. Each sheet is taken with the camera
//  looking, a code half typed, a code refused, a code on its way, a code accepted, and (for the
//  TV) the room's notice once the sheet has closed itself and the camera refused.
//
//  Evidence only: it asserts only that each step landed, and runs only when told where to write.
//  The pass names the ground, pinned with the app's -appearance argument, so one run per ground:
//
//      TEST_RUNNER_CROSSY_STILLS_DIR=<dir> TEST_RUNNER_CROSSY_STILLS_PASS=dark \
//          xcodebuild test-without-building ... -only-testing:CrossyAppUITests/CameraSheetStills
//

import XCTest

@MainActor
final class CameraSheetStills: XCTestCase {
    private var app = XCUIApplication()
    private var directory = URL(fileURLWithPath: "/")
    private var pass = "light"

    private func begin() throws {
        let environment = ProcessInfo.processInfo.environment
        guard let path = environment["CROSSY_STILLS_DIR"] else {
            throw XCTSkip("set CROSSY_STILLS_DIR to take the stills")
        }
        pass = environment["CROSSY_STILLS_PASS"] ?? "light"
        continueAfterFailure = false
        directory = URL(fileURLWithPath: path)
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        RoomRig.unlock()
    }

    // MARK: Show on a TV

    func test_showOnATV() throws {
        try begin()

        // The camera looking, then a code half typed, then one that names no TV.
        let field = openShowOnATV(["-demoCamera", "tv"])
        sleep(2)
        save("tv-1-camera")
        field.tap()
        field.typeText("abc")
        sleep(2)
        save("tv-2-typing")
        field.typeText("xyz")
        XCTAssertTrue(text(containing: "didn't work").waitForExistence(timeout: 10), "no refusal")
        sleep(1)
        save("tv-3-refused")
        app.terminate()

        // The stand-in camera reads its code: on its way, accepted, then the sheet closes
        // itself and the room says the rest.
        _ = openShowOnATV([
            "-demoCamera", "tv", "-demoCameraReads", "1500", "-demoScreensDelay", "5000",
            "-demoCodeHold", "5000",
        ])
        XCTAssertTrue(text(containing: "Connecting").waitForExistence(timeout: 10), "never sent")
        sleep(1)
        save("tv-4-connecting")
        // The sheet's line and, once it has closed, the room's notice say the same sentence.
        let moment = text(containing: "in a moment")
        XCTAssertTrue(moment.waitForExistence(timeout: 15), "the code was not accepted")
        sleep(1)
        save("tv-5-connected")
        let gone = NSPredicate(format: "exists == false")
        expectation(for: gone, evaluatedWith: app.textFields["Code on the TV"])
        waitForExpectations(timeout: 15)
        XCTAssertTrue(moment.waitForExistence(timeout: 5), "the room said nothing")
        save("tv-6-notice")
        app.terminate()

        // The camera refused: the card, the keyboard up with it.
        _ = openShowOnATV(["-demoCamera", "off"])
        XCTAssertTrue(app.buttons["Open Settings"].waitForExistence(timeout: 10))
        sleep(2)
        save("tv-7-camera-off")
        app.terminate()
    }

    /// Launch the demo room and open Show on a TV from its share menu.
    private func openShowOnATV(_ arguments: [String]) -> XCUIElement {
        app = XCUIApplication()
        app.launchArguments =
            ["-demoRoom", "-demoScreens", "one", "-appearance", pass] + arguments
        app.launch()
        let share = app.buttons["Share"]
        XCTAssertTrue(share.waitForExistence(timeout: 60), "the share pill never stood")
        sleep(2)
        share.tap()
        let show = app.buttons["Show on a TV"]
        XCTAssertTrue(show.waitForExistence(timeout: 10), "the menu offers no Show on a TV")
        show.tap()
        let field = app.textFields["Code on the TV"]
        XCTAssertTrue(field.waitForExistence(timeout: 10), "the sheet has no squares")
        return field
    }

    // MARK: Join a room

    func test_joinARoom() throws {
        try begin()

        let field = openJoin(["-demoCamera", "invite"])
        sleep(2)
        save("join-1-camera")
        field.tap()
        field.typeText("ab23")
        sleep(2)
        save("join-2-typing")
        // The fixture's code that matches no room.
        field.typeText(String(repeating: XCUIKeyboardKey.delete.rawValue, count: 4) + "22222222")
        XCTAssertTrue(text(containing: "doesn't match").waitForExistence(timeout: 10), "no refusal")
        sleep(1)
        save("join-3-refused")
        app.terminate()

        _ = openJoin([
            "-demoCamera", "invite", "-demoCameraReads", "1500", "-i3JoinDelay", "5000",
            "-demoCodeHold", "5000",
        ])
        let joining = text(containing: "Joining")
        XCTAssertTrue(joining.waitForExistence(timeout: 10), "never sent")
        sleep(1)
        save("join-4-joining")
        expectation(for: NSPredicate(format: "exists == false"), evaluatedWith: joining)
        waitForExpectations(timeout: 15)
        sleep(1)
        save("join-5-joined")
        app.terminate()
    }

    // MARK: Zoom and focus

    /// The window zoomed and focused by hand, over the TV stand-in: at 1x as it opens, a
    /// double-tap to 2x (its first tap leaves the focus mark), a pinch with its readout, and a
    /// tap's mark on the QR. -demoCodeHold lengthens the readout's and the mark's beats so each
    /// still catches them.
    func test_zoomAndFocus() throws {
        try begin()
        _ = openShowOnATV(["-demoCamera", "tv", "-demoCodeHold", "4000"])
        let window = app.descendants(matching: .any)["Zoom"].firstMatch
        XCTAssertTrue(window.waitForExistence(timeout: 10), "the window has no zoom")
        sleep(2)
        save("zoom-1-open")
        window.doubleTap()
        sleep(1)
        save("zoom-2-double-tap")
        window.pinch(withScale: 1.4, velocity: 1)
        save("zoom-3-pinched")
        sleep(5)
        window.coordinate(withNormalizedOffset: CGVector(dx: 0.7, dy: 0.35)).tap()
        usleep(400_000)
        save("zoom-4-tap-focus")
        app.terminate()
    }

    /// Launch the fixture shell with Join a room open.
    private func openJoin(_ arguments: [String]) -> XCUIElement {
        app = XCUIApplication()
        app.launchArguments =
            ["-i3Fixture", "-i3SignedIn", "-i3Join", "-appearance", pass] + arguments
        app.launch()
        let field = app.textFields["Invite code or link"]
        XCTAssertTrue(field.waitForExistence(timeout: 60), "the join sheet has no squares")
        return field
    }

    // MARK: The flows, at their own pace (for a screen recording)

    /// Show on a TV by camera, at the timings a person meets: the stand-in reads its code, the
    /// sheet closes itself, the room says the rest. Asserts only that each step landed.
    func test_walkShowOnATV() throws {
        try begin()
        let field = openShowOnATV([
            "-demoCamera", "tv", "-demoCameraReads", "2500", "-demoScreensDelay", "1100",
        ])
        XCTAssertTrue(text(containing: "in a moment").waitForExistence(timeout: 15))
        expectation(for: NSPredicate(format: "exists == false"), evaluatedWith: field)
        waitForExpectations(timeout: 15)
        sleep(5)
    }

    /// Show on a TV by hand: a wrong code, then the right one.
    func test_walkShowOnATVByHand() throws {
        try begin()
        let field = openShowOnATV(["-demoCamera", "tv", "-demoScreensDelay", "1100"])
        sleep(2)
        field.tap()
        sleep(1)
        for key in "xyz347" { field.typeText(String(key)); usleep(180_000) }
        XCTAssertTrue(text(containing: "didn't work").waitForExistence(timeout: 10))
        sleep(2)
        for key in "abc347" { field.typeText(String(key)); usleep(180_000) }
        expectation(for: NSPredicate(format: "exists == false"), evaluatedWith: field)
        waitForExpectations(timeout: 15)
        sleep(5)
    }

    func test_walkJoinARoom() throws {
        try begin()
        let field = openJoin(["-demoCamera", "invite", "-i3JoinDelay", "1100"])
        sleep(2)
        field.tap()
        sleep(1)
        for key in "22222222" { field.typeText(String(key)); usleep(180_000) }
        XCTAssertTrue(text(containing: "doesn't match").waitForExistence(timeout: 10))
        sleep(2)
        for key in "ab23cd45" { field.typeText(String(key)); usleep(180_000) }
        expectation(for: NSPredicate(format: "exists == false"), evaluatedWith: field)
        waitForExpectations(timeout: 15)
        sleep(4)
    }

    // MARK: Against a real stack

    /// Against a real local stack: the app opens the harness's room (the CROSSY_IT_* facts, as
    /// RoomConfig reads them), and the code a real TV pairing showed is typed into Show on a TV.
    /// The harness plays the TV and checks the pairing from its side. Runs only when handed a code.
    func test_redeemsARealCode() throws {
        let environment = ProcessInfo.processInfo.environment
        guard let code = environment["CROSSY_TV_CODE"] else {
            throw XCTSkip("set CROSSY_TV_CODE and the CROSSY_IT_* facts to redeem a real code")
        }
        continueAfterFailure = false
        RoomRig.unlock()
        app.launchArguments = [
            "CROSSY_IT_API_URL", "CROSSY_IT_WS_BASE", "CROSSY_IT_GAME_ID", "CROSSY_IT_TOKEN",
        ].flatMap { ["-\($0)", environment[$0] ?? ""] }
        app.launch()

        let share = app.buttons["Share"]
        XCTAssertTrue(share.waitForExistence(timeout: 60), "the room never stood its share pill")
        sleep(2)
        share.tap()
        let show = app.buttons["Show on a TV"]
        XCTAssertTrue(show.waitForExistence(timeout: 10))
        show.tap()
        let field = app.textFields["Code on the TV"]
        XCTAssertTrue(field.waitForExistence(timeout: 10))
        field.tap()
        // The sixth square sends; the sheet shows the result and closes itself.
        field.typeText(code)
        XCTAssertTrue(
            text(containing: "in a moment").waitForExistence(timeout: 15), "the code was refused")
        expectation(for: NSPredicate(format: "exists == false"), evaluatedWith: field)
        waitForExpectations(timeout: 15)

        // The harness's TV collects its token by polling; the share menu lists it, and its row
        // opens to Disconnect.
        sleep(8)
        share.tap()
        let tv = app.buttons.matching(
            NSPredicate(format: "label CONTAINS 'Shown by you' OR value CONTAINS 'Shown by you'")
        ).firstMatch
        XCTAssertTrue(tv.waitForExistence(timeout: 20), "the TV never listed")
        if let path = environment["CROSSY_STILLS_DIR"] {
            directory = URL(fileURLWithPath: path)
            pass = "live"
            save("tv-8-real-redeemed")
        }
        // Take the room off the TV; the harness checks the seat is revoked.
        tv.tap()
        let disconnect = app.buttons.matching(
            NSPredicate(format: "label BEGINSWITH 'Disconnect'")
        ).firstMatch
        XCTAssertTrue(disconnect.waitForExistence(timeout: 5), "the TV opens to no Disconnect")
        disconnect.tap()
    }

    private func text(containing fragment: String) -> XCUIElement {
        // Any element: the room's notice is a capsule with a label, not a static text.
        app.descendants(matching: .any).matching(
            NSPredicate(format: "label CONTAINS %@", fragment)
        ).firstMatch
    }

    private func save(_ name: String) {
        let png = XCUIScreen.main.screenshot().pngRepresentation
        let url = directory.appendingPathComponent("\(name)-\(pass).png")
        XCTAssertNoThrow(try png.write(to: url))
    }
}
