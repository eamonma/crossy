//
//  SharePreviewStills.swift
//  CrossyAppUITests
//
//  Stills of the share sheet's header, the link's preview, for the room's Share… row on the
//  offline fixtures: the moment the sheet stands, and four seconds on. The demo room opens the
//  row on a timer (`-demoEndgameScript share@3`, as its tap would): a room still solving shares
//  its invite, a finished one (`-demoEndgame seven`) the solve in words. The demo mints no share
//  link, so its finished room passes on the invite.
//
//  Evidence only, judged by eye: the header is a remote view whose accessibility elements arrive
//  seconds after it draws, so no query can tell a header drawn at once from one drawn late. Runs
//  only when told where to write:
//
//      TEST_RUNNER_CROSSY_STILLS_DIR=<dir> xcodebuild test-without-building ... \
//          -only-testing:CrossyAppUITests/SharePreviewStills
//

import XCTest

@MainActor
final class SharePreviewStills: XCTestCase {
    override func setUp() {
        continueAfterFailure = false
    }

    func test_solvedShare_stills() throws {
        try stills(
            ["-demoRoom", "-demoEndgame", "seven", "-demoEndgameScript", "share@3"], "solved")
    }

    func test_inviteShare_stills() throws {
        try stills(["-demoRoom", "-demoEndgameScript", "share@3"], "invite")
    }

    private func stills(_ arguments: [String], _ name: String) throws {
        guard let path = ProcessInfo.processInfo.environment["CROSSY_STILLS_DIR"] else {
            throw XCTSkip("set CROSSY_STILLS_DIR to take the stills")
        }
        let directory = URL(fileURLWithPath: path)
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        let app = XCUIApplication()
        app.launchArguments = arguments
        app.launch()
        XCTAssertTrue(
            app.otherElements["ActivityListView"].waitForExistence(timeout: 30),
            "the share sheet never opened")
        for (moment, wait) in [("at-once", 0.0), ("settled", 4.0)] {
            if wait > 0 { usleep(useconds_t(wait * 1_000_000)) }
            try XCUIScreen.main.screenshot().pngRepresentation.write(
                to: directory.appendingPathComponent("\(name)-\(moment).png"))
        }
    }
}
