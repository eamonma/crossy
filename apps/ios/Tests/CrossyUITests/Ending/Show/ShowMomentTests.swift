import CrossyStage
import XCTest

@testable import CrossyUI

/// What of a show is drawn at a moment (PROTOCOL.md section 12, "A show"): only what is not as the board has it.
final class ShowMomentTests: XCTestCase {
    /// C A T / O # A / W E B
    private let rows = ["CAT", "O#A", "WEB"]
    private func moment(_ events: String, _ ms: Double, props: String = "[]") -> ShowMoment {
        ShowRig(rows, #"{"props":\#(props),"events":[\#(events)],"home":5}"#).painter().moment(at: ms)
    }
    private func over(_ moment: ShowMoment) -> [Int] { moment.over.map(\.n) }

    func test_itsFirstMomentAndItsLastAreTheBoard_PROTOCOL12() {
        let events = #"{"at":1,"for":0.5,"who":["letter 0 0"],"to":[2,2],"turn":30},{"at":1,"for":1,"dark":1}"#
        XCTAssertTrue(moment(events, 0).isRest)
        XCTAssertFalse(moment(events, 2000).isRest)
        XCTAssertTrue(moment(events, 5900).isRest)
    }

    func test_onlyWhatHasLeftItsPlaceIsDrawn_PROTOCOL12() {
        let now = moment(#"{"at":1,"for":0.5,"who":["letter 0 0"],"to":[0,3]}"#, 2000)
        XCTAssertEqual(now.floor.map(\.cell), [0])
        XCTAssertNil(now.floor[0].who)
        XCTAssertEqual(now.floor[0].counts, 0.2, "its number has stepped back with it")
        XCTAssertEqual(now.over.count, 1)
    }

    func test_aColorInPlaceIsDrawnInItsSquare() {
        let now = moment(
            ##"{"at":1,"who":["cell 0 1"],"color":"#ffcc00"},{"at":1,"who":["square 1 1"],"color":"#2255aa"}"##, 2000)
        XCTAssertEqual(now.floor.map(\.cell), [1, 4])
        XCTAssertEqual(now.floor.map(\.paper), ["#ffcc00", nil])
        XCTAssertEqual(now.over, [])
    }

    /// Two that shine lie over the square that came: the one it stands on is drawn over it, the other in its own.
    func test_aLetterAtRestStaysOverWhatHasLeftItsPlace_PROTOCOL12() {
        let passes = #"{"at":1,"for":0.5,"who":["square 1 1"],"to":[1,0]}"#
        XCTAssertEqual(over(moment(passes, 2000)), [4], "it lies over whoever has not moved")
        let shine = moment(passes + #",{"at":1,"for":0.1,"who":["letter 0 1","letter 2 2"],"glow":1}"#, 2000)
        XCTAssertEqual(over(shine), [4, 1])
        XCTAssertEqual(shine.floor.map(\.cell), [1, 4], "gold cannot be read on white paper, so that one is as it was")
    }

    func test_whatIsSentOffTheBoardLeavesThePageAsItGoes() {
        func see(_ x: Double) -> Double? {
            moment(#"{"at":1,"for":0.5,"who":["letter 0 0"],"to":[\#(x),0]}"#, 2000).over.first?.see
        }
        XCTAssertEqual(see(3), 1, "half a square past it")
        XCTAssertEqual(try XCTUnwrap(see(4.2)), 0.5 / 1.2, accuracy: 0.01)
        XCTAssertNil(see(6))
    }

    func test_aPropAndTheDarkLieOverTheSquares() {
        let now = moment(
            #"{"at":1,"for":0.2,"who":["a"],"see":1},{"at":1,"for":0.2,"dark":1},{"at":1,"for":0.2,"who":["letter 0 2"],"glow":1}"#,
            2000, props: ##"[{"id":"a","at":[0,0],"shapes":[{"path":"M0 0 L1 0 L1 1 Z","color":"#ff0000"}]}]"##)
        XCTAssertEqual(now.over.count, 3)
        guard case .prop = now.over[0].what, case .dark = now.over[1].what, case .letter = now.over[2].what else {
            return XCTFail("\(now.over)")
        }
    }

    func test_howMuchRoomItMayWant() {
        func reach(_ event: String) -> Double {
            ShowRig(rows, #"{"props":[],"events":[\#(event)],"home":5}"#).show.reach
        }
        XCTAssertEqual(reach(#"{"at":1,"who":["letter 0 0"],"to":[1,1]}"#), 4)
        XCTAssertEqual(reach(#"{"at":1,"who":["letter 0 0"],"hop":0.5}"#), 1.5)
        XCTAssertEqual(reach(#"{"at":1,"who":["board"],"turn":4}"#), 4)
    }
}
