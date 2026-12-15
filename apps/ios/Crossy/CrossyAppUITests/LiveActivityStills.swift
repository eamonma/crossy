//
//  LiveActivityStills.swift
//  CrossyAppUITests
//
//  The Quarters Live Activity's stills, walked through the Live Activity lab
//  (LiveActivityLab.swift): the island's compact and expanded presentations and the lock screen,
//  at rest, at a join, at half, at three quarters and at the finish. Each still is taken soon
//  after its step lands, with the lab holding the awake frame (-liveActivityLabHold), so a slow
//  machine still catches Crosstopher awake. Evidence only: it asserts only that the lab came up
//  and each still was taken, and runs only when told where to write. Open the lab with simctl
//  first, as below: launched by the runner itself it has come up on Welcome.
//
//  XCUIScreen's screenshot leaves out the system's island layer, so the stills are the Mac's: the
//  walk drops `<name>.want` in the directory and a loop beside it takes `<name>.png`. A long press
//  on the simulator's island hides it rather than expanding it, so the expanded pass runs the lab
//  with -liveActivityLabAlert, whose alerting updates expand the island as the completion push
//  does. Minimal shows only beside another app's activity, and the simulator has no app that
//  runs one (no Clock), so minimal is judged on a phone.
//
//      while :; do for w in <dir>/*.want; do [ -e "$w" ] || continue
//        xcrun simctl io <device> screenshot "${w%.want}.png"; rm "$w"; done; sleep 0.2; done &
//      xcrun simctl launch <device> com.eamonma.Crossy -liveActivityLab -liveActivityLabHold \
//          [-liveActivityLabAlert]
//      TEST_RUNNER_CROSSY_STILLS_DIR=<dir> TEST_RUNNER_CROSSY_STILLS_PASS=main|expanded \
//          xcodebuild test-without-building ... -only-testing:CrossyAppUITests/LiveActivityStills
//
//  The main pass presses the simulator's lock button through the runner's own selector, as the
//  deck's lock test does, and skips when the runner has none.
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
        let environment = ProcessInfo.processInfo.environment
        guard let path = environment["CROSSY_STILLS_DIR"] else {
            throw XCTSkip("set CROSSY_STILLS_DIR to take the stills")
        }
        let pass = environment["CROSSY_STILLS_PASS"] ?? "main"
        let lock = NSSelectorFromString("pressLockButton")
        if pass == "main", !XCUIDevice.shared.responds(to: lock) {
            throw XCTSkip("this runner cannot press the lock button")
        }
        continueAfterFailure = false
        directory = URL(fileURLWithPath: path)
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        addTeardownBlock { @MainActor in RoomRig.unlock() }
        // Never let the runner's default handling refuse Live Activities for the app.
        addUIInterruptionMonitor(withDescription: "Live Activities") { alert in
            guard alert.buttons["Allow"].exists else { return false }
            alert.buttons["Allow"].tap()
            return true
        }

        // A lab already open (simctl launch, above) is used as it is; otherwise the walk opens it.
        RoomRig.unlock()
        app.launchArguments = ["-liveActivityLab", "-liveActivityLabHold"]
        if app.state == .notRunning { app.launch() } else { app.activate() }
        XCTAssertTrue(button("At rest").waitForExistence(timeout: 90), "the lab never came up")
        sleep(3)

        switch pass {
        case "expanded":
            for step in steps {
                // The step lands three seconds after the tap, alerting, with the app away.
                play(step.label, settle: 0)
                XCUIDevice.shared.press(.home)
                sleep(4)
                save("\(step.slug)-expanded")
            }
        default:
            for step in steps {
                play(step.label)
                XCUIDevice.shared.press(.home)
                sleep(2)
                save("\(step.slug)-compact")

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
        }
        app.activate()
    }

    private func button(_ label: String) -> XCUIElement {
        app.buttons.matching(NSPredicate(format: "label CONTAINS %@", label)).firstMatch
    }

    /// Tap a step in the lab: it plays that step's beat from the step before.
    private func play(_ label: String, settle: UInt32 = 1) {
        app.activate()
        let step = button(label)
        XCTAssertTrue(step.waitForExistence(timeout: 10), "no step \(label)")
        step.tap()
        sleep(settle)
    }

    /// Ask the Mac for the still and wait until it is taken (see the header).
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
