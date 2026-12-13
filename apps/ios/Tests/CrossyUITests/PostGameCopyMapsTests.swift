import CrossyCopy
import XCTest

@testable import CrossyUI

// The post-game copy maps (PostGameCopyMaps.swift): which catalog message each state of the
// completed room reads. Asserted against the accessors, never their English, so a wording
// change in copy/*.yaml moves no test here; what is pinned is the choosing.

final class PostGameCopyMapsTests: XCTestCase {
    /// A code no select knows, so it reads each select's `other` branch.
    private let unknown = "\u{0}"

    // MARK: - Solo or together (completion.solved, room.clock.solved)

    // Solo means exactly one person solved squares: the analysis's first-correct owners once
    // the bundle lands, the frozen stats' writers before it (PROTOCOL.md §4: distinct users
    // with an accepted mutation, never mere members), and together when neither is known.
    func test_companyIsSoloOnlyWhenExactlyOnePersonSolvedSquares_copyCatalog() {
        XCTAssertEqual(CopyCompany(solverCount: 1, participantCount: nil), .solo)
        XCTAssertEqual(CopyCompany(solverCount: 1, participantCount: 1), .solo)
        XCTAssertEqual(CopyCompany(solverCount: 2, participantCount: 2), .together)
        XCTAssertEqual(CopyCompany(solverCount: 5, participantCount: nil), .together)
        XCTAssertEqual(CopyCompany(solverCount: nil, participantCount: 1), .solo)
        XCTAssertEqual(CopyCompany(solverCount: nil, participantCount: 3), .together)
        XCTAssertEqual(CopyCompany(solverCount: nil, participantCount: nil), .together)
    }

    // Two people typed but one solved every square first (the other's letters were all wrong
    // or overwritten): the bundle's owners decide, so the room reads solo once it lands.
    func test_theAnalysisOwnersOutrankTheWritersCount_copyCatalog() {
        XCTAssertEqual(CopyCompany(solverCount: 1, participantCount: 2), .solo)
        // A degenerate bundle with no owners says nothing about company: together, today's word.
        XCTAssertEqual(CopyCompany(solverCount: 0, participantCount: 1), .together)
    }

    func test_soloReachesItsOwnBranchAndTogetherIsTheOtherBranch_copyCatalog() {
        XCTAssertNotEqual(
            Copy.completion.solved(company: CopyCompany.solo.rawValue),
            Copy.completion.solved(company: unknown))
        XCTAssertEqual(
            Copy.completion.solved(company: CopyCompany.together.rawValue),
            Copy.completion.solved(company: unknown))
        XCTAssertNotEqual(
            Copy.room.clock.solved(company: CopyCompany.solo.rawValue, time: "1:00"),
            Copy.room.clock.solved(company: unknown, time: "1:00"))
        XCTAssertEqual(
            Copy.room.clock.solved(company: CopyCompany.together.rawValue, time: "1:00"),
            Copy.room.clock.solved(company: unknown, time: "1:00"))
    }

    // MARK: - The Share card row

    func test_shareCardRowSpeaksEachPhase_copyCatalog() {
        XCTAssertEqual(PostGameCopy.shareCardSpokenLabel(.idle), Copy.share.card.action)
        XCTAssertEqual(PostGameCopy.shareCardSpokenLabel(.busy), Copy.share.card.preparing)
        // The row's retry arrow shows the failure; spoken, it says what failed.
        XCTAssertEqual(PostGameCopy.shareCardSpokenLabel(.failed), Copy.share.card.failed)
    }
}
