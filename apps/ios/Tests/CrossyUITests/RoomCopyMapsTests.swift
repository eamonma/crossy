import CrossyCopy
import CrossyProtocol
import CrossyStore
import XCTest

@testable import CrossyUI

// The room's copy maps (RoomCopyMaps.swift): every app case maps to the select code the
// catalog names, and every code but the one meant to be `other` reaches a branch of its
// own. A code that drifted from the catalog's branch name would read the `other` text
// silently; these tests catch that, against the accessors, never their English.

final class RoomCopyMapsTests: XCTestCase {
    /// A code no select knows, so it reads each select's `other` branch.
    private let unknown = "\u{0}"

    func test_everySyncStateMapsToItsConnectionCode_copyCatalog() {
        let expected: [(SyncState, CopyConnection)] = [
            (.live, .live), (.resyncing, .resyncing), (.reconnecting, .reconnecting),
            (.connecting, .connecting),
        ]
        for (sync, code) in expected {
            XCTAssertEqual(CopyConnection(sync), code, "\(sync)")
        }
        XCTAssertEqual(Set(expected.map(\.1)), Set(CopyConnection.allCases))
    }

    func test_everyConnectionCodeButConnectingReachesItsOwnBranch_copyCatalog() {
        let other = Copy.room.connection.status(connection: unknown)
        let otherClock = Copy.room.clock.live(connection: unknown, time: "1:00")
        for code in CopyConnection.allCases where code != .connecting {
            XCTAssertNotEqual(
                Copy.room.connection.status(connection: code.rawValue), other, code.rawValue)
            XCTAssertNotEqual(
                Copy.room.clock.live(connection: code.rawValue, time: "1:00"), otherClock,
                code.rawValue)
        }
        // Connecting is the select's `other`, the first connect.
        XCTAssertEqual(Copy.room.connection.status(connection: "connecting"), other)
        let spoken = Set(CopyConnection.allCases.map { Copy.room.connection.status(connection: $0.rawValue) })
        XCTAssertEqual(spoken.count, CopyConnection.allCases.count, "four states, four words")
    }

    func test_directionCodes_acrossHasItsOwnBranch_copyCatalog() {
        XCTAssertEqual(CopyDirection(isAcross: true), .across)
        XCTAssertEqual(CopyDirection(isAcross: false), .down)
        XCTAssertNotEqual(
            Copy.solve.direction.name(direction: CopyDirection.across.rawValue),
            Copy.solve.direction.name(direction: unknown))
        XCTAssertNotEqual(
            Copy.solve.direction.name(direction: CopyDirection.across.rawValue),
            Copy.solve.direction.name(direction: CopyDirection.down.rawValue))
        XCTAssertNotEqual(
            Copy.solve.clueName(number: 6, direction: CopyDirection.across.rawValue),
            Copy.solve.clueName(number: 6, direction: CopyDirection.down.rawValue))
    }

    func test_everyCloseMapsToItsReasonCode_terminalAndPassStaySilent_U1() {
        let outcomes: [CheckVoteOutcome] = [.passed, .failed, .cancelled]
        let reasons: [CheckVoteCloseReason?] = [nil, .rejected, .expired, .gridBroken, .terminal]
        var mapped: [CopyCloseReason] = []
        for outcome in outcomes {
            for reason in reasons {
                let code = CopyCloseReason(outcome: outcome, reason: reason)
                switch (outcome, reason) {
                case (.failed, .rejected): XCTAssertEqual(code, .rejected)
                case (.failed, .expired): XCTAssertEqual(code, .expired)
                case (.cancelled, .gridBroken): XCTAssertEqual(code, .gridBroken)
                default: XCTAssertNil(code, "\(outcome) \(String(describing: reason))")
                }
                if let code { mapped.append(code) }
            }
        }
        XCTAssertEqual(Set(mapped), Set(CopyCloseReason.allCases))
        let other = Copy.check.vote.closed(reason: unknown)
        XCTAssertNotEqual(Copy.check.vote.closed(reason: CopyCloseReason.rejected.rawValue), other)
        XCTAssertNotEqual(Copy.check.vote.closed(reason: CopyCloseReason.expired.rawValue), other)
        XCTAssertNotEqual(
            Copy.check.vote.announce.closedTally(
                reason: CopyCloseReason.rejected.rawValue, approvals: 1, needed: 2),
            Copy.check.vote.announce.closedTally(reason: unknown, approvals: 1, needed: 2))
    }

    // A room that will not open reads the heading and the lobby's sentence for its code,
    // never the raw code (PROTOCOL.md §12); an unusable endpoint reads the plain fallback.
    func test_roomOpenFailure_readsTheHeadingAndTheLobbysSentence_PROTOCOL12() {
        let expected: [String?: String] = [
            nil: Copy.common.errors.network,
            "GAME_NOT_FOUND": Copy.join.error.notFound,
            "DENIED": Copy.common.removedByHost,
            "UNAUTHORIZED": Copy.common.errors.unauthorized,
            "INTERNAL": Copy.common.errors.unknown,
            "SOMETHING_NEW": Copy.common.errors.unknown,
        ]
        for (code, sentence) in expected {
            let message = RoomOpenFailureMessage(ArrivalFailure(code: code))
            XCTAssertEqual(message.title, Copy.join.failed.title, code ?? "nil")
            XCTAssertEqual(message.sentence, sentence, code ?? "nil")
            if let code { XCTAssertFalse(message.sentence.contains(code)) }
        }
        XCTAssertEqual(RoomOpenFailureMessage.unusableEndpoint.title, Copy.join.failed.title)
        XCTAssertEqual(RoomOpenFailureMessage.unusableEndpoint.sentence, Copy.common.errors.unknown)
    }

    // Try again stands where trying again may work: the network or the server, not an answer about
    // this account and this room.
    func test_roomOpenFailure_offersAnotherTryOnlyWhereOneMayWork_PROTOCOL12() {
        for code in [nil, "INTERNAL", "RATE_LIMITED", "SOMETHING_NEW"] {
            XCTAssertTrue(RoomOpenFailureMessage(ArrivalFailure(code: code)).canRetry, code ?? "nil")
        }
        for code in ["GAME_NOT_FOUND", "NOT_PARTICIPANT", "DENIED", "UNAUTHORIZED"] {
            XCTAssertFalse(RoomOpenFailureMessage(ArrivalFailure(code: code)).canRetry, code)
        }
        XCTAssertTrue(RoomOpenFailureMessage.unusableEndpoint.canRetry)
    }

    func test_seriesFoldsRightToLeft_oneAndNoneReadPlainly_copyCatalog() {
        XCTAssertEqual(CopyList.series([]), "")
        XCTAssertEqual(CopyList.series(["P"]), "P")
        XCTAssertEqual(CopyList.series(["P", "T"]), Copy.common.list.series(first: "P", rest: "T"))
        XCTAssertEqual(
            CopyList.series(["P", "5 blank", "T"]),
            Copy.common.list.series(
                first: "P", rest: Copy.common.list.series(first: "5 blank", rest: "T")))
    }
}
