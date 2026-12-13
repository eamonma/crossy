import CrossyCopy
import Foundation
import XCTest

@testable import CrossyUI

// Sittings on the iOS completed room (design/post-game/SITTINGS.md, D29; owner rulings): the
// sitting count is context, never a second stat, only at two or more. The Analysis panel's
// headline suffix and the ribbon's seam ticks retired with the panel (ROADMAP 18.5.6); the
// completed facts detail keeps the count.

// The completed facts detail (RoomFactsContent): the sitting count joins the
// " · " facts grammar as context, only at two or more (owner ruling, D29). The
// headline preference itself (active over wall) is the stats twin's rule,
// pinned in CrossyProtocolTests/StatsSittingsTests.

final class SittingsFactsContentTests: XCTestCase {
    private let stats = [Copy.room.facts.entries(count: 143), Copy.room.facts.solvers(count: 3)]

    func test_completed_sittingCountJoinsTheFactsAtTwoOrMore_D29() {
        let content = RoomFactsContent.make(
            roomName: "trio", puzzleTitle: nil, puzzleAuthor: nil, puzzleDate: nil,
            completed: true, totalEvents: 143, participantCount: 3, sittingCount: 2)
        XCTAssertEqual(
            content.detail,
            (stats + [Copy.analysis.stats.sittings(count: 2)]).joined(separator: " · "))
    }

    // One sitting reads exactly as today: no sittings part at all (D29).
    func test_completed_singleSittingReadsAsToday_D29() {
        let content = RoomFactsContent.make(
            roomName: "trio", puzzleTitle: nil, puzzleAuthor: nil, puzzleDate: nil,
            completed: true, totalEvents: 143, participantCount: 3, sittingCount: 1)
        XCTAssertEqual(content.detail, stats.joined(separator: " · "))
    }

    // A frozen pre-D29 stats row carries no sittingCount; absence renders as today.
    func test_completed_absentSittingCountReadsAsToday_D29() {
        let content = RoomFactsContent.make(
            roomName: "trio", puzzleTitle: nil, puzzleAuthor: nil, puzzleDate: nil,
            completed: true, totalEvents: 143, participantCount: 3, sittingCount: nil)
        XCTAssertEqual(content.detail, stats.joined(separator: " · "))
    }

    // Mid-solve the facts are the puzzle's, not the stats' (stats only exist at
    // completion, PROTOCOL.md §4): the count never leaks into the running sheet.
    func test_midSolve_sittingCountNeverRenders_D29() {
        let content = RoomFactsContent.make(
            roomName: "Tuesday evening", puzzleTitle: "Midsummer Crossings",
            puzzleAuthor: nil, puzzleDate: nil, completed: false,
            totalEvents: nil, participantCount: nil, sittingCount: 5)
        XCTAssertEqual(content.detail, "Midsummer Crossings")
    }
}
