import CrossyProtocol
import XCTest

@testable import CrossyUI

// The caller's own line with the faces of whoever is away (design/solve/ASKING.md A8).

@MainActor
final class RoomCalledTests: XCTestCase {
    private let called = RoomNotice.roomCalled(
        label: "36 Down", clue: ClueName(number: 36, direction: .down), away: [AskSample.member("leon")])

    func test_A8_theSameWordsAsACall_forSixSeconds_andACallAloneForTwoAndAHalf() {
        XCTAssertEqual(called.text, RoomNotice.flareSent(label: "36 Down").text)
        XCTAssertEqual(called.seconds, 6)
        XCTAssertEqual(RoomNotice.flareSent(label: "36 Down").seconds, 2.5)
    }

    func test_A8_doesNotLeaveUnderAFinger_andItsTimeStartsAgainAfter() async {
        var waits: [Double] = []
        var release: [CheckedContinuation<Void, Never>] = []
        let model = RoomNoticeModel(
            wait: { seconds in
                waits.append(seconds)
                await withCheckedContinuation { release.append($0) }
            }, announce: { _ in })
        func begun(_ count: Int) async { while release.count < count { await Task.yield() } }
        model.post(called)
        await begun(1)
        model.hold(true)
        release[0].resume()
        for _ in 0..<20 { await Task.yield() }
        XCTAssertEqual(model.current, called)
        model.hold(false)
        await begun(2)
        XCTAssertEqual(waits, [6, 6])
        release[1].resume()
        while model.current != nil { await Task.yield() }
    }

    func test_A6_aPressOnAFace_takesTheLineAway() {
        let model = RoomNoticeModel(wait: { _ in }, announce: { _ in })
        model.post(called)
        model.dismiss()
        XCTAssertNil(model.current)
    }
}
