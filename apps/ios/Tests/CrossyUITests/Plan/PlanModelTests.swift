import CrossyProtocol
import XCTest

@testable import CrossyUI

// The account's plan while the app is open (PROTOCOL.md section 12f): who asks, when, and the card that is
// closed once and for good.

@MainActor
final class PlanModelTests: XCTestCase {
    private var server = PlanStandIn()
    private var shelf: UserDefaults!
    private var clock = Date(timeIntervalSince1970: 1_800_000_000)
    /// How long the model has asked to wait. A wait ends when the test says so.
    private var waits: [Duration] = []
    private var isDue = false

    private var models: [PlanModel] = []

    override func tearDown() async throws { models.forEach { $0.forget() } }
    override func setUp() async throws {
        server.answer = PlanMade.usage()
        shelf = try XCTUnwrap(UserDefaults(suiteName: "plan.\(name)"))
        shelf.removePersistentDomain(forName: "plan.\(name)")
    }

    private func model() -> PlanModel {
        let model = PlanModel(
            port: server, shelf: shelf, now: { [unowned self] in clock },
            sleep: { [self] wait in
                waits.append(wait)
                while !isDue { try await Task.sleep(for: .milliseconds(2)) }
            })
        models.append(model)
        return model
    }
    private func signedIn(features: [String] = ["slop"], isGuest: Bool = false) async -> PlanModel {
        let model = model()
        model.inFront(true)
        model.account("mara", features: features, isGuest: isGuest)
        await settle()
        return model
    }
    private func settle() async { for _ in 0..<40 { await Task.yield() } }
    private func at(_ seconds: TimeInterval) -> String { clock.addingTimeInterval(seconds).ISO8601Format() }

    // MARK: Who asks

    func test_anAccountWithSlopReadsItsPlan_PROTOCOL12f() async {
        let model = await signedIn()
        XCTAssertEqual(server.calls, ["usage"])
        XCTAssertEqual(model.shown?.plan, .deluxe)
        XCTAssertEqual(model.slopPuzzles?.left, 5)
    }

    func test_aGuest_andAnAccountWithoutSlop_askForNothing_PROTOCOL12f() async {
        for (features, isGuest) in [(["slop"], true), ([], false), (["crews"], false)] as [([String], Bool)] {
            server = PlanStandIn()
            server.answer = PlanMade.usage(card: true)
            let model = await signedIn(features: features, isGuest: isGuest)
            model.inFront(false)
            model.inFront(true)
            await model.refresh()
            model.closeCard()
            await settle()
            XCTAssertEqual(server.calls, [])
            XCTAssertFalse(model.hasSection)
            XCTAssertNil(model.card)
        }
    }

    func test_withNothingCounted_thereIsNoPlanAndNoCard_PROTOCOL12f() async {
        server.answer = Usage(plan: .deluxe, limits: [], card: true)
        let model = await signedIn()
        XCTAssertFalse(model.hasSection)
        XCTAssertNil(model.shown)
        XCTAssertNil(model.card)
    }

    func test_noAnswerIsSaid_andTryAgainAsksAgain() async {
        server.answer = nil
        let model = await signedIn()
        XCTAssertTrue(model.hasSection)
        XCTAssertTrue(model.hasFailed)
        server.answer = PlanMade.usage(.free)
        await model.retry()
        XCTAssertFalse(model.hasFailed)
        XCTAssertEqual(model.shown?.plan, .free)
        // What is known is not taken away by one read that failed.
        server.answer = nil
        await model.refresh()
        XCTAssertFalse(model.hasFailed)
        XCTAssertEqual(model.shown?.plan, .free)
    }

    func test_nothingOfOneAccountIsShownToAnother() async {
        let model = await signedIn()
        server.before = { [unowned self] _ in
            server.before = { _ in }
            server.answer = nil
            model.account("ivo", features: ["slop"], isGuest: false)
        }
        await model.refresh()
        await settle()
        XCTAssertNil(model.shown, "Mara's answer came after Ivo did")
        XCTAssertTrue(model.hasFailed)
        model.forget()
        XCTAssertFalse(model.hasSection)
    }

    // MARK: Fresh counts

    func test_comingToTheFrontReadsAgain_andBeingBehindDoesNot() async {
        let model = await signedIn()
        model.inFront(false)
        await settle()
        XCTAssertEqual(server.reads, 1)
        model.inFront(true)
        await settle()
        XCTAssertEqual(server.reads, 2)
    }

    /// A read that was out before the puzzle was asked for does not know of the puzzle.
    func test_aReadAskedForDuringAnotherReadsOnceMore() async {
        let model = await signedIn()
        server.before = { [unowned self] _ in
            server.before = { _ in }
            server.answer = PlanMade.usage(left: 4)
            Task { await model.refresh() }
            Task { await model.refresh() }
            await settle()
        }
        await model.refresh()
        await settle()
        XCTAssertEqual(server.reads, 3, "the first, this one, and one more for both")
        XCTAssertEqual(model.slopPuzzles?.left, 4)
    }

    func test_whenTheCountIsDueToReset_theCountIsReadAgain() async {
        server.answer = PlanMade.usage(left: 0, resetsAt: at(600))
        let model = await signedIn()
        XCTAssertEqual(waits, [.seconds(601)])
        server.answer = PlanMade.usage()
        clock += 601
        isDue = true
        await waitForUI("the reset count") { model.slopPuzzles?.left == 5 }
        XCTAssertEqual(server.reads, 2)
        XCTAssertEqual(model.slopPuzzles?.left, 5)
        XCTAssertEqual(waits.count, 1, "nothing used, and nothing to wait for")
    }

    /// A phone whose clock is ahead must not ask over and over.
    func test_aResetThatHasPassedIsLookedForNowAndThen() async {
        server.answer = PlanMade.usage(left: 0, resetsAt: at(-5))
        _ = await signedIn()
        XCTAssertEqual(waits, [.seconds(30)])
    }

    // MARK: The card

    func test_theCardIsClosedOnce_andStaysClosed_PROTOCOL12f() async {
        server.answer = PlanMade.usage(card: true)
        let model = await signedIn()
        XCTAssertEqual(model.card?.plan, .deluxe)
        model.closeCard()
        XCTAssertNil(model.card, "at once")
        await settle()
        XCTAssertEqual(server.closings, 1)
        model.closeCard()
        await settle()
        XCTAssertEqual(server.closings, 1)
        server.answer = PlanMade.usage()
        await model.refresh()
        XCTAssertNil(model.card)
    }

    func test_anAnswerOnItsWayDoesNotBringTheCardBack() async {
        server.answer = PlanMade.usage(card: true)
        let model = await signedIn()
        server.before = { [unowned self] call in
            guard call == "usage" else { return }
            server.before = { _ in }
            model.closeCard()
            await settle()
        }
        await model.refresh()
        XCTAssertNil(model.card)
    }

    /// Closed with no network: closed here, also after the app is opened again, and told to the server then.
    func test_aCardClosedOfflineIsToldLater() async {
        server.answer = PlanMade.usage(card: true)
        server.closes = false
        let model = await signedIn()
        model.closeCard()
        await settle()
        XCTAssertEqual(server.closings, 1)

        server.closes = true
        let next = await signedIn()
        XCTAssertNil(next.card)
        XCTAssertEqual(server.closings, 2)
        await settle()
        XCTAssertNil(next.card)
    }

    /// Put on another plan and back since: that is a new card.
    func test_aNewCardIsShown() async {
        server.answer = PlanMade.usage(card: true)
        let model = await signedIn()
        model.closeCard()
        await settle()
        await model.refresh()
        XCTAssertNotNil(model.card)
    }

    func test_onlyDeluxeHasACard() async {
        server.answer = PlanMade.usage(.free, card: true)
        let model = await signedIn()
        XCTAssertNil(model.card)
    }
}
