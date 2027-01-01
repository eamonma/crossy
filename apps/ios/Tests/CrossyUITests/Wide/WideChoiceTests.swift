import XCTest

@testable import CrossyUI

// Which layout a wide window has: one setting, kept on the iPad (design/solve/UX.md, "A wide window").

@MainActor
final class WideChoiceTests: XCTestCase {
    private var defaults: UserDefaults!

    override func setUp() async throws {
        defaults = UserDefaults(suiteName: "WideChoiceTests")
        defaults.removePersistentDomain(forName: "WideChoiceTests")
    }

    func test_aWideWindowOpensWithBothLists() {
        XCTAssertEqual(WideChoice(defaults: defaults).layout.id, "lists")
    }

    func test_theChoiceIsKept() {
        let choice = WideChoice(defaults: defaults)
        choice.choose("ways")
        XCTAssertEqual(choice.layout.id, "ways")
        XCTAssertEqual(WideChoice(defaults: defaults).layout.id, "ways")
        choice.choose("lists")
        XCTAssertEqual(WideChoice(defaults: defaults).layout.id, "lists")
    }

    func test_aValueThatCannotBeReadIsBothLists() {
        defaults.set("thirds", forKey: WideChoice.key)
        XCTAssertEqual(WideChoice(defaults: defaults).layout.id, "lists")
    }

    /// The room's arrangement reads the choice as it stands, and every change is the choice's.
    func test_theArrangementFollowsTheChoice() {
        let choice = WideChoice(defaults: defaults)
        let arrangement = choice.arrangement
        let window = WideWindow(
            screen: CGSize(width: 1210, height: 834), safeArea: SolveSafeArea(top: 74, bottom: 20), textSize: .large,
            rows: 15, cols: 15, holds: .keys)
        XCTAssertEqual(arrangement.places(window), WideLayout.lists.places(in: window))
        arrangement.offer?.flip()
        XCTAssertEqual(choice.layout.id, "ways")
        XCTAssertEqual(arrangement.places(window), WideLayout.ways.places(in: window))
        choice.arrangement.offer?.flip()
        XCTAssertEqual(choice.layout.id, "lists")
        arrangement.offer?.choose("ways")
        XCTAssertEqual(choice.layout.id, "ways")
    }

    /// One list holds them, and the menu is that list.
    func test_theMenuHasEveryLayoutByItsName() {
        let offer = WideChoice(defaults: defaults).arrangement.offer
        XCTAssertEqual(offer?.layouts.map(\.id), WideLayout.all.map(\.id))
        XCTAssertEqual(offer?.layouts.map(\.name), ["Both lists", "Both ways"])
        XCTAssertEqual(Set(WideLayout.all.map(\.id)).count, WideLayout.all.count)
        XCTAssertEqual(offer?.chosen, "lists")
    }
}
