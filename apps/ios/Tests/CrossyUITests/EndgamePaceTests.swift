import CrossyProtocol
import Foundation
import XCTest

@testable import CrossyUI

// The log's geometry and the rows it is built from (ENDGAME-SURFACE.md sections 2.1 and 2.4): the
// fixtures, where a pick's row sits, what a row lights, the steps' ring and the row in full ink.
// The clock that plays them is EndgameClockTests.

final class EndgamePaceTests: XCTestCase {
    static let rooms = EndgameClockTests.rooms

    // MARK: - The fixtures are the rooms the brief asks for

    func test_fixtures_a21by21WithAbout1900Keystrokes_aSoloGame_twoSittings_sevenMixedPicks() {
        let big = EndgameClockTests.room("big")
        XCTAssertEqual(EndgameFixtures.room("big").puzzle.cols, 21)
        XCTAssertGreaterThan(big.log.count, 1500)
        XCTAssertLessThan(big.log.count, 2400)
        XCTAssertEqual(EndgameFixtures.room("solo").members.count, 1)
        XCTAssertTrue(
            EndgameClockTests.room("sittings").rows.contains { $0.rendered?.pick.kind == "break" })
        let seven = EndgameClockTests.room("seven").rows.compactMap(\.rendered)
        XCTAssertEqual(seven.count, 7)
        XCTAssertEqual(Set(seven.map(\.pick.kind)).count, 7)
    }

    func test_fixtures_everyPickIsOneThisBuildCanSay() {
        for key in Self.rooms {
            XCTAssertEqual(
                EndgameClockTests.room(key).rows.filter(\.isPick).count,
                EndgameFixtures.room(key).picks.count, key)
        }
    }

    func test_rowPlacement_aPicksRowSitsAtItsMoment() {
        for key in Self.rooms {
            for row in EndgameClockTests.room(key).rows {
                if let p = row.rendered { XCTAssertEqual(row.t, p.pick.atSeconds) }
            }
        }
    }

    // MARK: - What a row lights

    func test_lit_aPickLightsItsSquares_aWordRowItsWords_theEndRowNothing() {
        let rows = EndgameClockTests.room("seven").rows
        guard case .word(_, _, let words)? = rows.first(where: \.isWord) else {
            return XCTFail("no word row")
        }
        XCTAssertEqual(EndgamePace.litCells(rows.first(where: \.isWord)), words.flatMap(\.cells))
        XCTAssertEqual(EndgamePace.litCells(rows.last), [])
        XCTAssertEqual(EndgamePace.litCells(nil), [])
        let rendered = rows.compactMap(\.rendered)[0]
        XCTAssertEqual(
            EndgamePace.litCells(rows.first(where: \.isPick)), rendered.pick.cells)
        let vote = EndgamePick(
            slot: "decision", kind: "vote", atSeconds: rendered.pick.atSeconds,
            playFromSeconds: rendered.pick.playFromSeconds, cells: [],
            sentences: rendered.pick.sentences)
        let voteRow = EndgameRow.pick(
            t: 0,
            pick: RenderedPick(pick: vote, parts: rendered.parts, text: rendered.text, clues: []))
        XCTAssertEqual(EndgamePace.litCells(voteRow), [])
    }

    // MARK: - Controls

    func test_controls_stepsFormARingThroughThePicksAndTheEndRow() {
        let rows = EndgameClockTests.room("seven").rows
        let picks = rows.indices.filter { rows[$0].isPick }
        let end = rows.count - 1
        XCTAssertEqual(EndgamePace.stepRow(rows, from: end, direction: 1), picks[0])
        XCTAssertEqual(EndgamePace.stepRow(rows, from: end, direction: -1), picks.last)
        var at = end
        var seen: [Int] = []
        for _ in 0...picks.count {
            at = EndgamePace.stepRow(rows, from: at, direction: 1)
            seen.append(at)
        }
        XCTAssertEqual(seen, picks + [end])
        let between = picks[1] + 1
        XCTAssertTrue(rows[between].isWord)
        XCTAssertEqual(EndgamePace.stepRow(rows, from: between, direction: 1), picks[2])
        XCTAssertEqual(EndgamePace.stepRow(rows, from: between, direction: -1), picks[1])
        XCTAssertEqual(EndgamePace.stepRow(rows, from: picks[0], direction: -1), end)
    }

    func test_controls_theRowInFullInk_nearestAtRest_lastCrossedInPlay() {
        let centres = [100.0, 144, 236]
        XCTAssertEqual(EndgamePace.rowNearest(centres, 120), 0)
        XCTAssertEqual(EndgamePace.rowNearest(centres, 123), 1)
        XCTAssertEqual(EndgamePace.rowCrossed(centres, 99), -1)
        XCTAssertEqual(EndgamePace.rowCrossed(centres, 143.9), 0)
        XCTAssertEqual(EndgamePace.rowCrossed(centres, 144), 1)
    }

    func test_locate_aPointOnTheLogIsTheRowItIsOnTheWayTo_andHowFar() {
        let centres = [100.0, 144, 236]
        XCTAssertEqual(EndgamePace.locate(centres, 100).row, 0)
        XCTAssertEqual(EndgamePace.locate(centres, 100).f, 1)
        XCTAssertEqual(EndgamePace.locate(centres, 100 - EndgamePace.runUp / 2).f, 0.5, accuracy: 1e-9)
        XCTAssertEqual(EndgamePace.locate(centres, 122).row, 1)
        XCTAssertEqual(EndgamePace.locate(centres, 122).f, 0.5, accuracy: 1e-9)
        XCTAssertEqual(EndgamePace.locate(centres, 999).row, 2)
        XCTAssertEqual(EndgamePace.locate(centres, 999).f, 1)
    }
}
