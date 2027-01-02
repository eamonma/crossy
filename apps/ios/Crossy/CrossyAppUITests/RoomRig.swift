//
//  RoomRig.swift
//  CrossyAppUITests
//
//  What the room's UI tests share: launching the offline fixtures, reading the keyboard
//  frame the system published (the app's `-deckClaimProbe` label), and finding the deck's
//  keys and the clue slot by the accessibility the room already carries. No network, no
//  account: the demo room (`-demoRoom`) and the fixture walk (`-i3Fixture -i3SignedIn`).
//

import XCTest

@MainActor
struct RoomRig {
    let app: XCUIApplication

    /// The demo room, standing alone at launch.
    static let demoRoom = ["-demoRoom"]
    /// The signed-in shell over canned rooms; a card pushes the demo room.
    static let fixtureShell = ["-i3Fixture", "-i3SignedIn"]

    /// For a walk that finds a room by its letter keys: they stay away while a keyboard is attached, and a simulator may
    /// have this Mac's.
    static let noKeyboard = ["-noKeyboardAttached"]

    /// The buttons on the screen by name, for a failure to say what was there.
    static func buttons(_ app: XCUIApplication) -> String {
        let names = app.buttons.allElementsBoundByIndex.prefix(14).map(\.label).filter { !$0.isEmpty }
        return names.isEmpty ? "no buttons" : names.joined(separator: " | ")
    }

    init(_ arguments: [String], probe: Bool = true) {
        app = XCUIApplication()
        app.launchArguments = arguments + (probe ? ["-deckClaimProbe"] : [])
    }

    /// Unlock a simulator with no passcode: Home wakes it and a swipe up from the bottom
    /// edge unlocks. On an unlocked phone the swipe opens the app switcher, where a launch can stay
    /// behind the home screen, so Home again closes it.
    static func unlock() {
        XCUIDevice.shared.press(.home)
        let springboard = XCUIApplication(bundleIdentifier: "com.apple.springboard")
        springboard.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.995)).press(
            forDuration: 0.1,
            thenDragTo: springboard.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.3)),
            withVelocity: 1200, thenHoldForDuration: 0)
        XCUIDevice.shared.press(.home)
    }

    // MARK: The system's keyboard frame

    /// The frame the system last published for the keyboard, in screen points; nil while
    /// none stands.
    var keyboardFrame: CGRect? {
        let probe = app.staticTexts["deck-claim-probe"]
        guard probe.exists else { return nil }
        let parts = probe.label.split(separator: " ").compactMap { Double($0) }
        guard parts.count == 4 else { return nil }
        return CGRect(x: parts[0], y: parts[1], width: parts[2], height: parts[3])
    }

    /// When a keyboard frame first stood, in seconds after the app's root mounted; nil
    /// if none ever has.
    var firstKeyboardAfter: TimeInterval? {
        let value = app.staticTexts["deck-claim-probe"].value as? String
        return value?.split(separator: " ").last.flatMap { TimeInterval($0) }
    }

    @discardableResult
    func waitForKeyboard(
        timeout: TimeInterval = 20, file: StaticString = #filePath, line: UInt = #line
    ) -> CGRect {
        let deadline = Date().addingTimeInterval(timeout)
        while Date() < deadline {
            if let frame = keyboardFrame { return frame }
            usleep(200_000)
        }
        XCTFail("the system never published a keyboard frame", file: file, line: line)
        return .zero
    }

    func waitForNoKeyboard(
        timeout: TimeInterval = 20, file: StaticString = #filePath, line: UInt = #line
    ) {
        let deadline = Date().addingTimeInterval(timeout)
        while Date() < deadline {
            if app.staticTexts["deck-claim-probe"].exists, keyboardFrame == nil { return }
            usleep(200_000)
        }
        XCTFail("the system still holds a keyboard frame", file: file, line: line)
    }

    // MARK: The room's furniture

    var screen: CGRect { app.windows.firstMatch.frame }

    /// A key, a verb key, the slot or a bar button, by its spoken name. Buttons only: the
    /// roster's pucks are static text and one of them is named A.
    func key(_ label: String) -> XCUIElement {
        app.buttons.matching(NSPredicate(format: "label == %@", label)).firstMatch
    }

    /// A finger on a key: a touch synthesized at the key's centre, routed by the system's
    /// own hit-testing through whatever windows stand there, the keyboard's included.
    /// (`XCUIElement.tap()` first asks accessibility whether the element is hittable and
    /// taps nowhere when the answer is no; a coordinate is the honest finger.)
    func press(_ label: String, file: StaticString = #filePath, line: UInt = #line) {
        let element = key(label)
        XCTAssertTrue(element.exists, "no key \(label)", file: file, line: line)
        element.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap()
    }

    /// The clue slot, VoiceOver's hub: its value spells the current word.
    var slot: XCUIElement { key("Clue") }

    var slotValue: String { (slot.value as? String) ?? "" }

    func waitForDeck(
        timeout: TimeInterval = 30, file: StaticString = #filePath, line: UInt = #line
    ) {
        XCTAssertTrue(
            key("Q").waitForExistence(timeout: timeout), "the deck never arrived",
            file: file, line: line)
    }

    /// Where the room's furniture stands: the slot, a key from each row and the reaction
    /// key. Compared across an event to show nothing moved.
    var furniture: [CGRect] {
        ["Clue", "Q", "L", "Z", "React"].map { key($0).frame }
    }

    // MARK: Moves

    /// Tap the first room card on the Rooms list (the fixture shell).
    func openFirstRoom(file: StaticString = #filePath, line: UInt = #line) {
        let card = app.scrollViews.firstMatch.buttons.firstMatch
        XCTAssertTrue(
            card.waitForExistence(timeout: 60), "no room card to tap", file: file, line: line)
        card.tap()
    }

    /// The leading-edge swipe home, pulled to a fraction of the screen's width.
    func edgeSwipe(to fraction: CGFloat, velocity: XCUIGestureVelocity, hold: TimeInterval) {
        let window = app.windows.firstMatch
        let edge = window.coordinate(withNormalizedOffset: CGVector(dx: 0, dy: 0.45))
            .withOffset(CGVector(dx: 3, dy: 0))
        edge.press(
            forDuration: 0.1,
            thenDragTo: window.coordinate(withNormalizedOffset: CGVector(dx: fraction, dy: 0.5)),
            withVelocity: velocity, thenHoldForDuration: hold)
    }

    /// A tap near the top of the screen: outside a sheet, which dismisses it.
    func tapAbove() {
        app.windows.firstMatch.coordinate(withNormalizedOffset: CGVector(dx: 0.3, dy: 0.08)).tap()
    }

    /// Something only the open roster menu shows: its first section's title.
    var rosterMenuMarker: XCUIElement {
        app.descendants(matching: .any).matching(NSPredicate(format: "label == 'Here'"))
            .firstMatch
    }

    /// Dismiss an open system menu with a tap outside it, on the board's left edge, and
    /// wait until it is gone. A tap that lands while the menu is still arriving does not
    /// dismiss it, and the next tap anywhere then would (on main as much as here), so a
    /// test that types after a menu must know the menu has left.
    func dismissMenu(showing marker: XCUIElement) {
        XCTAssertTrue(marker.waitForExistence(timeout: 20), "the menu never opened")
        for _ in 0..<4 where marker.exists {
            app.windows.firstMatch
                .coordinate(withNormalizedOffset: CGVector(dx: 0.08, dy: 0.5)).tap()
            sleep(2)
        }
        XCTAssertFalse(marker.exists, "the menu never left")
    }

    // MARK: What the screen shows

    /// The screen's colour at a point (in points), as 8-bit red, green and blue.
    func colour(at point: CGPoint) -> [Int] {
        let shot = XCUIScreen.main.screenshot().image
        guard let image = shot.cgImage else { return [] }
        let scale = CGFloat(image.width) / screen.width
        var pixel = [UInt8](repeating: 0, count: 4)
        guard
            let context = CGContext(
                data: &pixel, width: 1, height: 1, bitsPerComponent: 8, bytesPerRow: 4,
                space: CGColorSpaceCreateDeviceRGB(),
                bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)
        else { return [] }
        // Draw the image so the wanted pixel lands on the context's one pixel (Core
        // Graphics counts rows from the bottom).
        let x = (point.x * scale).rounded(.down)
        let y = (point.y * scale).rounded(.down)
        context.draw(
            image,
            in: CGRect(
                x: -x, y: -(CGFloat(image.height) - 1 - y),
                width: CGFloat(image.width), height: CGFloat(image.height)))
        return [Int(pixel[0]), Int(pixel[1]), Int(pixel[2])]
    }

    /// Whether the keyboard's window draws nothing over the deck: the bare canvas under
    /// the verb row (inside the claim) is the same colour as the bare canvas beside the
    /// room bar (outside it). A system backdrop over the claim would tint the first.
    func claimDrawsNothing() -> Bool {
        let react = key("React").frame
        let inside = colour(at: CGPoint(x: screen.midX, y: react.maxY + 10))
        let outside = colour(at: CGPoint(x: 4, y: key("Back").frame.maxY + 8))
        guard inside.count == 3, outside.count == 3 else { return false }
        return zip(inside, outside).allSatisfy { abs($0 - $1) <= 2 }
    }

    /// Polls a condition: the fixtures run on timers and the simulator can be slow.
    func eventually(
        _ what: String, timeout: TimeInterval = 20, file: StaticString = #filePath,
        line: UInt = #line, _ condition: () -> Bool
    ) {
        let deadline = Date().addingTimeInterval(timeout)
        while Date() < deadline {
            if condition() { return }
            usleep(200_000)
        }
        XCTFail("never true: \(what)", file: file, line: line)
    }
}
