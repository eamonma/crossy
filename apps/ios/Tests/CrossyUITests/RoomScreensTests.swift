import CrossyCopy
import CrossyProtocol
import Foundation
import XCTest

@testable import CrossyUI

// Show on a TV's model (PROTOCOL.md §12b) against a stub of the room's three calls: a code is read
// before it is sent and only its canonical six characters go out, each refusal says its own words,
// the list names who put the room on each TV, and any member's Disconnect takes it off.

private actor StubScreensPort: RoomScreensPort {
    var redeemed: [String] = []
    var disconnected: [String] = []
    var answer: RoomScreensCall = .done
    var seats: [ScreenSeatView]? = []
    var disconnectWorks = true

    func set(answer: RoomScreensCall) { self.answer = answer }
    func set(seats: [ScreenSeatView]?) { self.seats = seats }
    func set(disconnectWorks: Bool) { self.disconnectWorks = disconnectWorks }

    func redeem(code: String) async -> RoomScreensCall {
        redeemed.append(code)
        return answer
    }

    func list() async -> [ScreenSeatView]? { seats }

    func disconnect(seatId: String) async -> Bool {
        disconnected.append(seatId)
        return disconnectWorks
    }
}

private func seat(_ id: String, by: String) -> ScreenSeatView {
    ScreenSeatView(
        seatId: id, pairedBy: by, createdAt: "2026-12-15T10:00:00.000Z",
        expiresAt: "2026-12-15T22:00:00.000Z")
}

@MainActor
final class RoomScreensTests: XCTestCase {
    private func model(_ port: StubScreensPort) -> RoomScreens {
        RoomScreens(
            port: port, me: { "u-me" },
            nameOf: { ["u-ana": "Ana"][$0] },
            relistAfter: [.zero])
    }

    func test_INV1_aTypedCodeIsSentAsItsCanonicalSixCharacters() async {
        let port = StubScreensPort()
        let screens = model(port)

        let ok = await screens.pair("  abc-347\n")

        XCTAssertTrue(ok)
        let sent = await port.redeemed
        XCTAssertEqual(sent, ["ABC347"])
        XCTAssertNil(screens.problem)
        XCTAssertTrue(screens.sent, "the result says the TV will show the room in a moment")
    }

    func test_aScannedTVLinkIsSentAsItsCode() async {
        let port = StubScreensPort()
        let screens = model(port)

        await screens.pair("https://crossy.ing/tv/abc347")

        let sent = await port.redeemed
        XCTAssertEqual(sent, ["ABC347"])
    }

    func test_whatCannotBeACodeIsCaughtInTheFieldAndNeverSent() async {
        let port = StubScreensPort()
        let screens = model(port)

        let ok = await screens.pair("ABCO47")

        XCTAssertFalse(ok)
        XCTAssertEqual(screens.problem, .malformed)
        XCTAssertEqual(screens.problem?.sentence, Copy.remote.tv.malformed)
        let sent = await port.redeemed
        XCTAssertEqual(sent, [], "a malformed code costs no request")
    }

    func test_eachRefusalSaysItsOwnWords() async {
        let cases: [(String?, ScreenPairProblem, String)] = [
            ("SCREEN_CODE_INVALID", .invalid, Copy.remote.tv.invalid),
            ("SCREEN_LIMIT", .limit, Copy.remote.tv.limit(max: 4)),
            // A refusal this phone has no words of its own for falls to the failure line.
            ("A_CODE_FROM_LATER", .failed, Copy.remote.tv.failed),
            ("RATE_LIMITED", .rateLimited, Copy.remote.tv.rateLimited),
            ("NOT_PARTICIPANT", .failed, Copy.remote.tv.failed),
            (nil, .failed, Copy.remote.tv.failed),
        ]
        for (code, problem, words) in cases {
            let port = StubScreensPort()
            await port.set(answer: .refused(code: code))
            let screens = model(port)

            let ok = await screens.pair("ABC347")

            XCTAssertFalse(ok, code ?? "no answer")
            XCTAssertEqual(screens.problem, problem, code ?? "no answer")
            XCTAssertEqual(screens.problem?.sentence, words, code ?? "no answer")
            XCTAssertFalse(screens.sent)
        }
    }

    func test_theLimitNamesTheCap() {
        XCTAssertEqual(ScreenPairProblem.limit.sentence, "This room is already on 4 TVs.")
    }

    func test_editingTheFieldClearsTheLastWord() async {
        let port = StubScreensPort()
        await port.set(answer: .refused(code: "SCREEN_CODE_INVALID"))
        let screens = model(port)
        await screens.pair("ABC347")

        screens.edited()

        XCTAssertNil(screens.problem)
        XCTAssertFalse(screens.sent)
    }

    func test_anAcceptedCodeReadsTheListAgainSoTheTVAppears() async throws {
        let port = StubScreensPort()
        let screens = model(port)
        await port.set(seats: [seat("s-1", by: "u-me")])

        await screens.pair("ABC347")
        // The relist runs after the accepted code, on its own task.
        for _ in 0..<50 where screens.seats.isEmpty { try await Task.sleep(for: .milliseconds(10)) }

        XCTAssertEqual(screens.seats.map(\.seatId), ["s-1"])
    }

    func test_theListNamesWhoPutTheRoomOnEachTV() async {
        let port = StubScreensPort()
        await port.set(seats: [seat("s-1", by: "u-me"), seat("s-2", by: "u-ana"), seat("s-3", by: "u-gone")])
        let screens = model(port)

        await screens.refresh()

        XCTAssertEqual(
            screens.rows,
            [
                RoomScreenRow(
                    seatId: "s-1", title: Copy.remote.tv.listName, byline: Copy.remote.tv.pairedByYou,
                    disconnectLabel: Copy.remote.tv.disconnectYoursLabel),
                RoomScreenRow(
                    seatId: "s-2", title: Copy.remote.tv.listName,
                    byline: Copy.remote.tv.pairedBy(name: "Ana"),
                    disconnectLabel: Copy.remote.tv.disconnectLabel(name: "Ana")),
                RoomScreenRow(
                    seatId: "s-3", title: Copy.remote.tv.listName,
                    byline: Copy.remote.tv.pairedBy(name: Copy.remote.someone),
                    disconnectLabel: Copy.remote.tv.disconnectLabel(name: Copy.remote.someone)),
            ])
    }

    func test_anUnreadableListKeepsTheLastOne() async {
        let port = StubScreensPort()
        await port.set(seats: [seat("s-1", by: "u-ana")])
        let screens = model(port)
        await screens.refresh()
        await port.set(seats: nil)

        await screens.refresh()

        XCTAssertEqual(screens.seats.map(\.seatId), ["s-1"])
    }

    func test_anyMemberDisconnectsAnyTV() async {
        let port = StubScreensPort()
        await port.set(seats: [seat("s-1", by: "u-ana"), seat("s-2", by: "u-me")])
        let screens = model(port)
        await screens.refresh()

        await screens.disconnect("s-1")

        let gone = await port.disconnected
        XCTAssertEqual(gone, ["s-1"])
        XCTAssertEqual(screens.seats.map(\.seatId), ["s-2"])
    }

    func test_aFailedDisconnectLeavesTheTVListed() async {
        let port = StubScreensPort()
        await port.set(seats: [seat("s-1", by: "u-ana")])
        await port.set(disconnectWorks: false)
        let screens = model(port)
        await screens.refresh()

        await screens.disconnect("s-1")

        XCTAssertEqual(screens.seats.map(\.seatId), ["s-1"])
    }
}
