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

    // MARK: Links

    /// A link pressed somewhere else, with the app as it is: `app.open` starts the app again.
    private func press(link: String) throws {
        XCUIDevice.shared.system.open(try XCTUnwrap(URL(string: link)))
        let asks = XCUIApplication(bundleIdentifier: "com.apple.springboard").buttons["Open"]
        if asks.waitForExistence(timeout: 5) { asks.tap() }
    }
    private func tab(_ name: String) -> XCUIElement { app.tabBars.buttons[name] }
    private var back: XCUIElement { app.navigationBars.buttons["Back"].firstMatch }

    /// From Puzzles, from a crew's page and in the middle of another room, a link opens its room, and back from
    /// it is Rooms.
    func test_aLinkOpensItsRoom_whereverTheAppStands_andBackIsRooms() throws {
        app.launchArguments = ["-i3Fixture", "-i3SignedIn"]
        app.launch()
        XCTAssertTrue(tab("Puzzles").waitForExistence(timeout: 60), "no tab bar")
        tab("Puzzles").tap()
        for link in ["crossy://game?code=ABCD2345", "crossy://room/fixture-tuesday", "crossy://game?code=ABCD2346"] {
            try press(link: link)
            XCTAssertTrue(back.waitForExistence(timeout: 20), "\(link) opened no room")
        }
        back.tap()
        XCTAssertTrue(tab("Rooms").waitForExistence(timeout: 20), "back left the room open")
        XCTAssertTrue(tab("Rooms").isSelected)
        XCTAssertTrue(app.buttons["Settings"].waitForExistence(timeout: 10), "back is not Rooms")
    }

    /// A dead link brings the join sheet up over Puzzles, and a code that works is typed there.
    func test_aCodeTypedOverPuzzles_opensItsRoomOnTheScreen() throws {
        app.launchArguments = ["-i3Fixture", "-i3SignedIn", "-i3Tab", "puzzles"]
        app.launch()
        XCTAssertTrue(tab("Puzzles").waitForExistence(timeout: 60), "no tab bar")
        try press(link: "crossy://game?code=22222222")
        let code = app.textFields["Invite code or link"]
        XCTAssertTrue(code.waitForExistence(timeout: 20), "the dead link said nothing")
        code.tap()
        code.typeText("AB23CD45")
        XCTAssertTrue(back.waitForExistence(timeout: 20), "the room opened where nobody can see it")
    }
}
