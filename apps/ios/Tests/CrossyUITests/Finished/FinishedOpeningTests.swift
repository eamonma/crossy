import CrossyProtocol
import CrossyStore
import XCTest

@testable import CrossyUI

/// What a finished room's board waits for, whatever order the answers come in, and that a finish is played for
/// whoever saw it and nobody else (INV-3), now that an answer can say a game is over before its socket does.
@MainActor
final class FinishedOpeningTests: XCTestCase {
    private let at = "2026-12-20T20:21:40.000Z"
    private let play = EndgameData.play(EndgameKeystrokes(durationSeconds: 0, events: [], rows: []), [])

    /// A room's screen over its store, as SolveScreen folds the two.
    @MainActor private final class Screen {
        let store = GameStore()
        let completion = CompletionModel()
        func look() {
            completion.observe(
                status: store.status == .ongoing ? .ongoing : store.status == .completed ? .completed : .abandoned,
                live: store.sync == .live, confettiEnabled: false)
        }
        var played: Bool { completion.celebrationFiredAt != nil }
    }

    private func welcome(_ status: GameStatus) -> ServerMessage {
        .welcome(
            WelcomeMessage(
                protocolVersion: 1, selfIdentity: .init(userId: "me", role: .host),
                board: Board(
                    seq: 4, status: status, firstFillAt: at, completedAt: status == .completed ? at : nil,
                    abandonedAt: nil, cells: [Cell(v: "A", by: "me")], participants: [], cursors: [],
                    recentCommandIds: [], stats: nil)))
    }
    private var finish: ServerMessage {
        .gameCompleted(
            GameCompletedMessage(
                seq: 5, at: at, stats: Stats(solveTimeSeconds: 1, totalEvents: 1, participantCount: 1)))
    }

    func test_INV3_aRoomToldEarlyThatItIsOverNeverPlaysItsFinish() {
        let screen = Screen()
        screen.look()
        screen.store.seed(.completed(at: at))
        screen.look()
        screen.store.receive(welcome(.completed))
        screen.look()
        XCTAssertFalse(screen.played)
        XCTAssertFalse(screen.completion.sawSolve)
    }

    func test_INV3_norDoesOneThatEndedBetweenTheAnswerAndTheWelcome() {
        let screen = Screen()
        screen.store.seed(.ongoing)
        screen.look()
        screen.store.receive(welcome(.completed))
        screen.look()
        XCTAssertFalse(screen.played)
    }

    func test_INV3_aFinishSeenLiveIsPlayedOnce() {
        let screen = Screen()
        screen.store.seed(.ongoing)
        screen.look()
        screen.store.receive(welcome(.ongoing))
        screen.look()
        XCTAssertTrue(screen.completion.sawSolve, "before the finish, so its first frame knows")
        screen.store.receive(finish)
        screen.look()
        XCTAssertTrue(screen.played)
    }

    func test_INV3_theWelcomeWins_soARoomWronglySaidToBeOverStillPlaysItsFinish() {
        let screen = Screen()
        screen.store.seed(.completed(at: at))
        screen.look()
        screen.store.receive(welcome(.ongoing))
        screen.look()
        XCTAssertEqual(screen.store.status, .ongoing)
        XCTAssertNil(screen.store.completedAt)
        XCTAssertFalse(screen.played)
        screen.store.receive(finish)
        screen.look()
        XCTAssertTrue(screen.played)
    }

    private func opening(
        _ status: RoomStatus = .completed, sync: SyncState = .live, sawSolve: Bool = false, unsaid: Bool = false,
        surface: PostGameSurface = .endgame, data: EndgameData? = nil, analysis: Bool = false, saidWho: Bool = false
    ) -> FinishedOpening {
        FinishedOpening(
            status: status, sync: sync, sawSolve: sawSolve, endingUnsaid: unsaid, surface: surface,
            data: data ?? play, analysisIsComing: analysis, firstAnswerSaidWho: saidWho)
    }

    func test_theLettersWaitForTheirColours() {
        XCTAssertTrue(opening(sync: .connecting).boardWaits, "everyone's colours come with the welcome")
        XCTAssertEqual(opening(sync: .connecting).drawn, .loading)
        XCTAssertTrue(opening(data: .loading).boardWaits, "and whose square is whose with the play log")
        XCTAssertFalse(opening(analysis: true).boardWaits)
        XCTAssertTrue(opening(data: .list([]), analysis: true).boardWaits, "or with the analysis, without the log")
        XCTAssertFalse(opening(data: .list([])).boardWaits)
        XCTAssertFalse(opening(data: .rest).boardWaits, "nothing more is coming")
        XCTAssertTrue(opening(surface: .board, data: .loading, analysis: true).boardWaits)
        XCTAssertFalse(opening(surface: .board, data: .loading).boardWaits)
    }

    func test_theFirstAnswersNamesAndColoursDrawThePlayBeforeTheWelcome_andNothingElse() {
        XCTAssertFalse(opening(sync: .connecting, saidWho: true).boardWaits)
        XCTAssertEqual(opening(sync: .connecting, saidWho: true).drawn, play)
        XCTAssertTrue(opening(sync: .connecting, data: .loading, saidWho: true).boardWaits)
        // Without the play log the letters are the welcome's.
        for data in [EndgameData.list([]), .rest] {
            XCTAssertTrue(opening(sync: .connecting, data: data, saidWho: true).boardWaits)
            XCTAssertEqual(opening(sync: .connecting, data: data, saidWho: true).drawn, .loading)
        }
        XCTAssertTrue(opening(sync: .connecting, surface: .board, saidWho: true).boardWaits)
    }

    func test_whoIsWhoIsSaidWhenEverybodyIsNamedAndColoured() {
        func seat(_ id: String, _ name: String, _ color: String) -> Participant {
            Participant(userId: id, displayName: name, color: color, role: .solver, connected: false)
        }
        let me = seat("me", "Ada", "#3E63DD")
        XCTAssertTrue(FinishedOpening.saysWho([me, seat("g", "Grace", "#E5484D")], me: "me"))
        XCTAssertFalse(FinishedOpening.saysWho([me, seat("g", "Grace", "")], me: "me"))
        XCTAssertFalse(FinishedOpening.saysWho([me, seat("g", "", "#E5484D")], me: "me"))
        XCTAssertFalse(FinishedOpening.saysWho([], me: "me"))
        XCTAssertFalse(FinishedOpening.saysWho([me], me: nil), "whose page it is, too")
        XCTAssertFalse(FinishedOpening.saysWho([me], me: "somebody else"))
    }

    func test_aFinishSeenLiveHoldsNothingBack() {
        XCTAssertFalse(opening(sawSolve: true, data: .loading, analysis: true).boardWaits)
        XCTAssertFalse(opening(sync: .reconnecting, sawSolve: true, data: .loading).isBare)
    }

    func test_aRoomNobodyHasSpokenForIsItsBoardAlone() {
        XCTAssertTrue(opening(.ongoing, sync: .connecting, unsaid: true, surface: .solving).isBare)
        XCTAssertFalse(opening(.ongoing, unsaid: true, surface: .solving).isBare)
        XCTAssertFalse(opening(.ongoing, sync: .connecting, surface: .solving).isBare, "one that has is a solve")
        XCTAssertFalse(opening(.abandoned, sync: .connecting, surface: .solving).isBare)
    }
}
