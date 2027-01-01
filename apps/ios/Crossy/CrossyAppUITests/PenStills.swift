//
//  PenStills.swift
//  CrossyAppUITests
//
//  Letters written by hand on the board, on an iPad and on an iPhone, in every state a printed letter is looked at in
//  (HandwrittenRoom.swift). It runs only when told where to write:
//
//      TEST_RUNNER_CROSSY_STILLS_DIR=<dir> xcodebuild test-without-building ... -only-testing:CrossyAppUITests/PenStills
//

import XCTest

@MainActor
final class PenStills: XCTestCase {
    private static let isPhone = UIDevice.current.userInterfaceIdiom == .phone

    func test_everyState() throws {
        guard let path = ProcessInfo.processInfo.environment["CROSSY_STILLS_DIR"] else {
            throw XCTSkip("set CROSSY_STILLS_DIR for stills")
        }
        continueAfterFailure = true
        let directory = URL(fileURLWithPath: path)
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        let states = [
            ("light", "-demoBoard 15 -demoHands"), ("dark", "-demoBoard 15 -demoHands -appearance dark"),
            ("crowd", "-demoBoard 15 -demoHands full -stress"), ("crowd-dark", "-demoBoard 15 -demoHands full -stress -appearance dark"),
            ("21", "-demoBoard 21 -demoHands full"), ("21-dark", "-demoBoard 21 -demoHands -appearance dark"), ("5", "-demoHands"),
            ("outlined", "-demoBoard 15 -demoHands -board.outlinedMarks YES"),
            ("picture", "-demoBoard 15 -demoHands full -demoPicture leaves"),
            ("picture-dark", "-demoBoard 15 -demoHands -demoPicture leaves -appearance dark"),
            ("drawn", "-demoDressed quilt -demoHands full"),
            ("flare", "-demoBoard 15 -demoHands full -demoFlare busy -demoFlareKeep"),
            ("finished", "-demoEndgame seven -demoHands"), ("finished-dark", "-demoEndgame seven -demoHands -appearance dark"),
        ]
        if !Self.isPhone { XCUIDevice.shared.orientation = .landscapeLeft }
        for (name, arguments) in states {
            let rig = RoomRig(
                ["-demoRoom", "-room.wideLayout", "ways"] + arguments.split(separator: " ").map(String.init), probe: false)
            rig.app.launch()
            XCTAssertTrue(rig.key("Back").waitForExistence(timeout: 90), "no room: \(name)")
            sleep(name.hasPrefix("finished") ? 5 : 3)
            let image = XCUIScreen.main.screenshot().image
            let upright = UIGraphicsImageRenderer(size: image.size).image { _ in image.draw(at: .zero) }
            try? upright.pngData()?.write(to: directory.appending(path: "\(Self.isPhone ? "phone" : "pad")-\(name).png"))
        }
    }
}
