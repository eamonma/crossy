//
//  PlanWalk.swift
//  CrossyAppUITests
//
//  The plan walked by touch on the offline stand-in (-i3Fixture -i3SignedIn -i3Slop ask -i3Plan <plan>,
//  FixturePlan): the card that says the plan is now Deluxe, Your plan in Settings, and the way there from the
//  page where a puzzle is asked for (PROTOCOL.md section 12f). A still at each step, as SlopWalk keeps them.
//

import XCTest

@MainActor
final class PlanWalk: XCTestCase {
    private let app = XCUIApplication()
    private let environment = ProcessInfo.processInfo.environment
    private var pass: String { environment["CROSSY_STILLS_PASS"] ?? "light" }

    override func setUp() async throws {
        continueAfterFailure = true
        RoomRig.unlock()
    }

    private func launch(_ arguments: String) {
        app.launchArguments =
            ["-i3Fixture", "-i3SignedIn", "-appearance", pass, "-i3Slop", "ask"]
            + arguments.split(separator: " ").map(String.init)
        app.launch()
    }
    private func still(_ name: String, after seconds: Double = 1) {
        Thread.sleep(forTimeInterval: seconds)
        let kept = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        kept.name = "\(name)-\(pass)"
        kept.lifetime = .keepAlways
        add(kept)
    }
    private func element(_ id: String) -> XCUIElement {
        app.descendants(matching: .any).matching(identifier: id).firstMatch
    }
    private func button(_ label: String) -> XCUIElement {
        app.buttons.matching(NSPredicate(format: "label == %@", label)).firstMatch
    }
    private func press(_ label: String, line: UInt = #line) {
        XCTAssertTrue(button(label).waitForExistence(timeout: 20), "no button \(label)", line: line)
        if button(label).exists { button(label).tap() }
    }
    private func isGone(_ id: String, line: UInt = #line) {
        XCTAssertTrue(element(id).waitForNonExistence(timeout: 10), "\(id) is still there", line: line)
    }

    /// Over Rooms and over Puzzles, never over the page where a puzzle is asked for, and once closed, closed.
    func test_theCard_standsOnTheLists_untilItIsClosed() {
        launch("-i3Plan deluxe -i3PlanCard")
        let card = element("plan-card")
        XCTAssertTrue(card.waitForExistence(timeout: 20))
        XCTAssertEqual(card.label, "Your plan is now Deluxe")
        XCTAssertEqual(card.value as? String, "5 Slop puzzles a day")
        still("card-rooms", after: 2)

        press("Puzzles")
        XCTAssertTrue(card.waitForExistence(timeout: 10))
        element("slop-row").tap()
        XCTAssertTrue(element("slop-words").waitForExistence(timeout: 10))
        isGone("plan-card")
        app.navigationBars.buttons.firstMatch.tap()
        XCTAssertTrue(card.waitForExistence(timeout: 10))

        element("plan-card-close").tap()
        isGone("plan-card")
        XCUIDevice.shared.press(.home)
        app.activate()
        press("Rooms")
        Thread.sleep(forTimeInterval: 2)
        XCTAssertFalse(card.exists, "closed for good")
    }

    /// The rings are the puzzles the plan has, and pressing them goes to where one is asked for.
    func test_theRings_goToPuzzles_andADragOnThemOnlyClosesTheCard() {
        launch("-i3Plan deluxe -i3PlanCard")
        let card = element("plan-card")
        // The card is one element, and the rings stand in its lower half.
        let rings = card.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.68))
        XCTAssertTrue(card.waitForExistence(timeout: 20))
        still("card-rings", after: 2)
        XCTAssertFalse(element("slop-row").exists)
        rings.tap()
        XCTAssertTrue(element("slop-row").waitForExistence(timeout: 10), "not on Puzzles")
        isGone("plan-card")

        launch("-i3Plan deluxe -i3PlanCard")
        XCTAssertTrue(card.waitForExistence(timeout: 20))
        Thread.sleep(forTimeInterval: 2)
        rings.press(forDuration: 0.05, thenDragTo: rings.withOffset(CGVector(dx: 0, dy: 160)))
        isGone("plan-card")
        XCTAssertFalse(element("slop-row").exists, "a drag is not a press")
    }

    func test_anInvitationGoesFirst() {
        launch("-i3Plan deluxe -i3PlanCard -i3Crews one")
        XCTAssertTrue(button("Join puzzle").waitForExistence(timeout: 20))
        Thread.sleep(forTimeInterval: 2)
        XCTAssertFalse(element("plan-card").exists)
        press("Not now")
        XCTAssertTrue(element("plan-card").waitForExistence(timeout: 30), "once Undo has gone")
    }

    /// The question about notifications does not come over the card, and comes once the card is closed.
    func test_theCardGoesBeforeTheQuestionAboutNotifications() {
        launch(
            "-i3Plan deluxe -i3PlanCard -i3Crews none -i3NotificationsAsk"
                + " -crews.notificationsAnswered.fixture-user-01 NO")
        XCTAssertTrue(element("plan-card").waitForExistence(timeout: 20))
        Thread.sleep(forTimeInterval: 5)
        XCTAssertFalse(button("Turn on notifications").exists, "two things at once")
        XCTAssertTrue(element("plan-card").exists)
        element("plan-card-close").tap()
        XCTAssertTrue(button("Turn on notifications").waitForExistence(timeout: 10))
    }

    /// Reading the plan in Settings closes the card, and a puzzle's squares open its room.
    func test_settings_saysThePlan_closesTheCard_andOpensAPuzzle() {
        launch("-i3Plan deluxe -i3PlanCard -i3PlanLeft 2 -i3PlanMade 2")
        XCTAssertTrue(element("plan-card").waitForExistence(timeout: 20))
        press("Settings")
        XCTAssertTrue(element("plan-name").waitForExistence(timeout: 10))
        XCTAssertEqual(element("plan-name").label, "Deluxe")
        let limit = element("plan-limit").label
        XCTAssertTrue(limit.contains("Slop puzzles") && limit.contains("2 left") && limit.contains("Resets"), limit)
        still("settings")
        press("Done")
        XCTAssertTrue(button("Settings").waitForExistence(timeout: 10))
        Thread.sleep(forTimeInterval: 1)
        XCTAssertFalse(element("plan-card").exists)

        press("Settings")
        press("Open Honk for Service")
        XCTAssertTrue(app.descendants(matching: .any)["Clue"].waitForExistence(timeout: 20), "no room")
        XCTAssertFalse(button("Done").exists)
    }

    func test_aPlanThatDidNotLoad_loadsAgain() {
        // The app coming to the front is a read of its own, so one failure is not enough to look at.
        launch("-i3Plan free -i3PlanNo offline -i3Tab settings")
        XCTAssertTrue(app.staticTexts["Couldn't load your plan."].waitForExistence(timeout: 20))
        still("settings-failed")
        press("Try again")
        XCTAssertTrue(app.staticTexts["Couldn't load your plan."].waitForExistence(timeout: 10))
    }

    func test_fromAsking_theLineAboutHowManyAreLeft_leadsToThePlan_andBack() {
        for (state, left) in [("-i3SlopLeft 1", "1"), ("-i3SlopNo dayFull", "0")] {
            launch("-i3Tab puzzles -i3SlopAsk -i3Plan deluxe -i3PlanLeft \(left) \(state)")
            let way = element("slop-plan")
            XCTAssertTrue(way.waitForExistence(timeout: 20), state)
            XCTAssertTrue(way.label.hasSuffix("Your plan"), way.label)
            still("ask-\(left)", after: 2)
            way.tap()
            XCTAssertTrue(element("plan-name").waitForExistence(timeout: 10), state)
            still("ask-\(left)-plan")
            press("Done")
            XCTAssertTrue(way.waitForExistence(timeout: 10), "back where they were")
        }
    }
}
