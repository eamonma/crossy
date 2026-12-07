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

    // MARK: - The legend

    func test_legendCaptionFollowsTappabilityAndIsolation_copyCatalog() {
        XCTAssertEqual(
            PostGameCopy.legendCaption(tappable: false, isolation: .none),
            Copy.analysis.legend.caption)
        // Isolation needs the tappable chips; without them the plain caption stands.
        XCTAssertEqual(
            PostGameCopy.legendCaption(tappable: false, isolation: .other(name: "Ada")),
            Copy.analysis.legend.caption)
        XCTAssertEqual(
            PostGameCopy.legendCaption(tappable: true, isolation: .none),
            Copy.analysis.legend.captionTappable)
        XCTAssertEqual(
            PostGameCopy.legendCaption(tappable: true, isolation: .own),
            Copy.analysis.legend.isolatedSelf)
        XCTAssertEqual(
            PostGameCopy.legendCaption(tappable: true, isolation: .other(name: "Ada")),
            Copy.analysis.legend.isolated(name: "Ada"))
    }

    func test_legendIsolationIsReadFromTheRows_copyCatalog() {
        XCTAssertEqual(PostGameCopy.LegendIsolation(isolated: nil), .none)
        XCTAssertEqual(PostGameCopy.LegendIsolation(isolated: (isSelf: true, name: "You")), .own)
        XCTAssertEqual(
            PostGameCopy.LegendIsolation(isolated: (isSelf: false, name: "Bee")),
            .other(name: "Bee"))
    }

    func test_legendHintSaysWhatATapDoes_copyCatalog() {
        XCTAssertEqual(
            PostGameCopy.legendHint(isIsolated: true, isSelf: true),
            Copy.analysis.legend.hint.everyone)
        XCTAssertEqual(
            PostGameCopy.legendHint(isIsolated: true, isSelf: false),
            Copy.analysis.legend.hint.everyone)
        XCTAssertEqual(
            PostGameCopy.legendHint(isIsolated: false, isSelf: true),
            Copy.analysis.legend.hint.own)
        XCTAssertEqual(
            PostGameCopy.legendHint(isIsolated: false, isSelf: false),
            Copy.analysis.legend.hint.other)
    }

    // A titled solver is You, their roster name, or the departed stand-in.
    func test_solverNameIsYouTheRosterNameOrTheStandIn_copyCatalog() {
        let names = ["ada": "Ada"]
        XCTAssertEqual(
            PostGameCopy.solverName(userId: "me", selfUserId: "me", names: names), Copy.room.you)
        XCTAssertEqual(
            PostGameCopy.solverName(userId: "ada", selfUserId: "me", names: names), "Ada")
        XCTAssertEqual(
            PostGameCopy.solverName(userId: "gone", selfUserId: "me", names: names),
            Copy.analysis.unknownSolver)
        XCTAssertEqual(
            PostGameCopy.solverName(userId: "gone", selfUserId: nil, names: names),
            Copy.analysis.unknownSolver)
    }

    // MARK: - The momentum ribbon

    private let signal = RoomMomentum(durationSeconds: 60, samples: [0, 1, 0.5])
    private let flat = RoomMomentum(durationSeconds: 6, samples: [0, 0, 0])
    private let turn = RoomTurningPoint(stallSeconds: 20, breakSeconds: 40, burst: 3)

    // The ribbon reads the pause only when it draws one: a shape AND a turning point.
    func test_ribbonReadingFollowsWhatTheRibbonDraws_copyCatalog() {
        XCTAssertEqual(RibbonReading(momentum: signal, turningPoint: turn), .pause)
        XCTAssertEqual(RibbonReading(momentum: signal, turningPoint: nil), .plain)
        XCTAssertEqual(RibbonReading(momentum: flat, turningPoint: turn), .flat)
        XCTAssertEqual(RibbonReading(momentum: flat, turningPoint: nil), .flat)
    }

    func test_eachRibbonReadingSpeaksItsOwnLine_copyCatalog() {
        XCTAssertEqual(RibbonReading.pause.speech, Copy.analysis.momentum.speech.pause)
        XCTAssertEqual(RibbonReading.plain.speech, Copy.analysis.momentum.speech.plain)
        XCTAssertEqual(RibbonReading.flat.speech, Copy.analysis.momentum.speech.flat)
        XCTAssertEqual(Set(RibbonReading.allCases.map(\.speech)).count, RibbonReading.allCases.count)
    }

    // The caption names the shaded pause only when there is one to see.
    func test_ribbonCaptionNamesThePauseOnlyWhenDrawn_copyCatalog() {
        XCTAssertEqual(RibbonReading.pause.caption, Copy.analysis.momentum.captionPause)
        XCTAssertEqual(RibbonReading.plain.caption, Copy.analysis.momentum.caption)
        XCTAssertEqual(RibbonReading.flat.caption, Copy.analysis.momentum.caption)
    }

    // MARK: - The Share card button

    func test_shareCardButtonShowsAndSpeaksEachPhase_copyCatalog() {
        XCTAssertEqual(PostGameCopy.shareCardLabel(.idle), Copy.share.card.action)
        XCTAssertEqual(PostGameCopy.shareCardLabel(.busy), Copy.share.card.preparing)
        XCTAssertEqual(PostGameCopy.shareCardLabel(.failed), Copy.share.card.retry)
        XCTAssertEqual(PostGameCopy.shareCardSpokenLabel(.idle), Copy.share.card.action)
        XCTAssertEqual(PostGameCopy.shareCardSpokenLabel(.busy), Copy.share.card.preparing)
        // The visible "Try again" sits beside an arrow; spoken, it says what failed.
        XCTAssertEqual(PostGameCopy.shareCardSpokenLabel(.failed), Copy.share.card.failed)
    }
}
