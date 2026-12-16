#if DEBUG

    import Foundation
    import XCTest

    @testable import CrossyUI

    // The remote's review lab, reached on a phone with no launch arguments (debug builds only): the
    // link crossy://debug?partyRemote=1 sets its switch, =0 clears it, and each of its states opens
    // the stand-in room the way the launch arguments would.

    final class RoomStandInLabTests: XCTestCase {
        private func defaults() -> UserDefaults {
            let name = "RoomStandInLabTests.\(UUID().uuidString)"
            let d = UserDefaults(suiteName: name)!
            d.removePersistentDomain(forName: name)
            return d
        }

        func test_theLink_setsAndClearsTheSwitch() {
            let d = defaults()
            RoomStandInLab.apply(URL(string: "crossy://debug?partyRemote=1")!, to: d)
            XCTAssertTrue(d.bool(forKey: RoomStandInLab.key))
            RoomStandInLab.apply(URL(string: "crossy://debug?partyRemote=0")!, to: d)
            XCTAssertNil(d.object(forKey: RoomStandInLab.key))
        }

        func test_otherLinks_passBy() {
            let d = defaults()
            d.set(true, forKey: RoomStandInLab.key)
            RoomStandInLab.apply(URL(string: "crossy://debug?liveActivityLab=0")!, to: d)
            RoomStandInLab.apply(URL(string: "crossy://debug?partyRemote=maybe")!, to: d)
            RoomStandInLab.apply(URL(string: "crossy://room/abc")!, to: d)
            XCTAssertTrue(d.bool(forKey: RoomStandInLab.key))
        }

        func test_everyState_opensAFinishedRoomWithItsStandIn() {
            for state in RoomStandInLab.State.allCases {
                let args = state.arguments
                XCTAssertEqual(Array(args.prefix(3)), ["-demoRoom", "-demoEndgame", "seven"], "\(state)")
                guard let i = args.firstIndex(of: "-demoParty"), args.indices.contains(i + 1) else {
                    return XCTFail("\(state) names no stand-in")
                }
                XCTAssertNotNil(RoomStandIn.Start(rawValue: args[i + 1]), "\(state)")
            }
        }

        func test_everyState_carriesTheRoomsTVsForShowOnATV() {
            for state in RoomStandInLab.State.allCases {
                XCTAssertEqual(
                    ScreensStandIn.requested(state.arguments),
                    state == .noTV ? ScreensStandIn.Start.none : .one,
                    "\(state)")
            }
        }

        func test_theStates_coverEachFaceOfTheRemote() {
            XCTAssertEqual(
                RoomStandInLab.State.allCases.map(\.start),
                [.playing, .mover, .following, .outOfDate, .following, .shown, .none])
        }
    }

#endif
