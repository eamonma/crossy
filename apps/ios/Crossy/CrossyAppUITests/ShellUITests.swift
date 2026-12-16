//
//  ShellUITests.swift
//  CrossyAppUITests
//
//  The signed-in shell on the offline fixtures (-i3Fixture -i3SignedIn): two tabs, Rooms and
//  Puzzles, and the person's avatar at the top of Rooms opening Settings as a sheet that Done
//  closes. Runs on a simulator:
//
//      xcodebuild test-without-building ... -only-testing:CrossyAppUITests/ShellUITests
//

import XCTest

@MainActor
final class ShellUITests: XCTestCase {
    private let app = XCUIApplication()

    override func setUp() {
        continueAfterFailure = false
        RoomRig.unlock()
    }

    func test_twoTabs_andTheAvatarOpensSettings() {
        app.launchArguments = ["-i3Fixture", "-i3SignedIn"]
        app.launch()

        let tabBar = app.tabBars.firstMatch
        XCTAssertTrue(tabBar.waitForExistence(timeout: 60), "no tab bar")
        XCTAssertTrue(tabBar.buttons["Rooms"].exists)
        XCTAssertTrue(tabBar.buttons["Puzzles"].exists)
        XCTAssertFalse(tabBar.buttons["Settings"].exists, "Settings is still a tab")
        XCTAssertEqual(tabBar.buttons.count, 2)

        let avatar = app.buttons["Settings"]
        XCTAssertTrue(avatar.waitForExistence(timeout: 10), "no avatar on Rooms")
        avatar.tap()

        let done = app.buttons["Done"]
        XCTAssertTrue(done.waitForExistence(timeout: 5), "Settings never opened")
        XCTAssertTrue(app.staticTexts["Account"].exists, "the sheet is not Settings")
        done.tap()
        XCTAssertTrue(avatar.waitForExistence(timeout: 5), "Done did not close Settings")
        XCTAssertFalse(done.exists)
    }

    func test_theSettingsLaunchFact_opensTheSheetOverRooms() {
        app.launchArguments = ["-i3Fixture", "-i3SignedIn", "-i3Tab", "settings"]
        app.launch()
        XCTAssertTrue(app.buttons["Done"].waitForExistence(timeout: 60), "Settings is not up")
        XCTAssertTrue(app.staticTexts["Account"].exists)
        // Raised before /me lands, the sheet still follows the person: the fixture's name
        // arrives and the Profile row shows it, not "Add your name".
        let name = app.descendants(matching: .any)
            .matching(NSPredicate(format: "label CONTAINS %@", "Ada Lovelace")).firstMatch
        XCTAssertTrue(
            name.waitForExistence(timeout: 10), "the sheet kept the identity it was raised with")
    }
}
