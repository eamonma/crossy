//
//  LiveActivityStills.swift
//  CrossyAppUITests
//
//  The Quarters Live Activity's stills, walked through the Live Activity lab
//  (LiveActivityLab.swift): the island's compact, expanded and minimal presentations and the
//  lock screen, at rest, at a join, at half, at three quarters and at the finish. Each still is
//  taken soon after tapping its step, and the lab runs with -liveActivityLabHold (no sleep
//  render), so a slow machine still catches Crosstopher awake. Evidence only: it
//  asserts only that the lab came up and each still was taken, and runs only when told where
//  to write. The stills themselves come from the Mac (see save), so run a loop beside it:
//
//      while :; do for w in <dir>/*.want; do [ -e "$w" ] || continue
//        xcrun simctl io <device> screenshot "${w%.want}.png"; rm "$w"; done; sleep 0.2; done &
//      TEST_RUNNER_CROSSY_STILLS_DIR=<dir> xcodebuild test-without-building ...
//          -only-testing:CrossyAppUITests/LiveActivityStills
//
//  It presses the simulator's lock button through the runner's own selector, as the deck's
//  lock test does, and skips when the runner has none.
//

import XCTest

@MainActor
final class LiveActivityStills: XCTestCase {
    private let app = XCUIApplication()
    private let springboard = XCUIApplication(bundleIdentifier: "com.apple.springboard")
    private var directory = URL(fileURLWithPath: "/")
    private let steps: [(label: String, slug: String)] = [
        ("At rest", "idle"), ("M joins", "join"), ("Halfway", "half"),
        ("Three quarters", "three-quarters"), ("Solved", "finish"),
    ]

    func test_stills() throws {
        guard let path = ProcessInfo.processInfo.environment["CROSSY_STILLS_DIR"] else {
            throw XCTSkip("set CROSSY_STILLS_DIR to take the stills")
        }
        let lock = NSSelectorFromString("pressLockButton")
        guard XCUIDevice.shared.responds(to: lock) else {
            throw XCTSkip("this runner cannot press the lock button")
        }
        continueAfterFailure = false
        directory = URL(fileURLWithPath: path)
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        addTeardownBlock { @MainActor in RoomRig.unlock() }

        // A lab already open (`simctl launch <device> com.eamonma.Crossy -liveActivityLab`) is
        // used as it is; otherwise the walk launches it.
        // Never let the runner's default handling refuse Live Activities for the app.
        addUIInterruptionMonitor(withDescription: "Live Activities") { alert in
            guard alert.buttons["Allow"].exists else { return false }
            alert.buttons["Allow"].tap()
            return true
        }
        RoomRig.unlock()
        app.launchArguments = ["-liveActivityLab", "-liveActivityLabHold"]
        if app.state == .notRunning { app.launch() } else { app.activate() }
        XCTAssertTrue(button("At rest").waitForExistence(timeout: 90), "the lab never came up")
        sleep(3)

        for step in steps {
            play(step.label)
            XCUIDevice.shared.press(.home)
            sleep(2)
            save("\(step.slug)-compact")

            play(step.label)
            XCUIDevice.shared.press(.home)
            sleep(2)
            // A long press on the island expands it.
            springboard.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.034))
                .press(forDuration: 1.2)
            sleep(1)
            save("\(step.slug)-expanded")

            play(step.label)
            XCUIDevice.shared.perform(lock)
            sleep(1)
            XCUIDevice.shared.perform(lock)
            sleep(2)
            // The first lock screen asks whether Crossy may show Live Activities.
            let allow = springboard.buttons["Allow"]
            if allow.exists {
                allow.tap()
                sleep(1)
            }
            save("\(step.slug)-lock")
            RoomRig.unlock()
            sleep(1)
        }

        // Another activity takes the island, so the lab's shows minimal.
        app.activate()
        let toggle = app.switches["Another activity"]
        XCTAssertTrue(toggle.waitForExistence(timeout: 10))
        toggle.coordinate(withNormalizedOffset: CGVector(dx: 0.92, dy: 0.5)).tap()
        sleep(2)
        for step in steps {
            play(step.label)
            XCUIDevice.shared.press(.home)
            sleep(2)
            save("\(step.slug)-minimal")
        }
        app.activate()
        toggle.coordinate(withNormalizedOffset: CGVector(dx: 0.92, dy: 0.5)).tap()
        button("End activity").tap()
    }

    private func button(_ label: String) -> XCUIElement {
        app.buttons.matching(NSPredicate(format: "label CONTAINS %@", label)).firstMatch
    }

    /// Tap a step in the lab: it plays that step's beat from the step before.
    private func play(_ label: String) {
        app.activate()
        let step = button(label)
        XCTAssertTrue(step.waitForExistence(timeout: 10), "no step \(label)")
        step.tap()
        sleep(1)
    }

    /// XCUIScreen's screenshot leaves out the system's island layer, so the still is the host's:
    /// the walk drops `<name>.want` in the directory and waits for a loop on the Mac to write
    /// `<name>.png` with `xcrun simctl io <device> screenshot` and remove the marker.
    private func save(_ name: String) {
        let want = directory.appendingPathComponent("\(name).want")
        FileManager.default.createFile(atPath: want.path, contents: Data())
        let deadline = Date().addingTimeInterval(15)
        while FileManager.default.fileExists(atPath: want.path), Date() < deadline {
            usleep(100_000)
        }
        XCTAssertFalse(FileManager.default.fileExists(atPath: want.path), "no host took \(name)")
    }
}
