// The whole solve screen, and the one call that its finish makes (ENDGAME.md section 5.11).

#if canImport(AppKit)
    import AppKit
    import CrossyFinishSound
    import CrossyParty
    import CrossyProtocol
    import CrossyStage
    import CrossyStore
    import SwiftUI
    import XCTest

    @testable import CrossyUI

    @MainActor
    final class RoomFinishSoundTests: XCTestCase {
        private final class Player: FinishPlaying {
            var told: [String] = []
            func ready() { told.append("ready") }
            func wake() { told.append("wake") }
            func rest() { told.append("rest") }
            func play(_ puzzle: FinishGrid, loud: Float, within: Double) { told.append("play \(puzzle.cols)") }
            func stop() { told.append("stop") }
            func make(_ show: StageShow) { told.append("make") }
            func play(_ show: StageShow, from: TimeInterval, began: @escaping @MainActor @Sendable () -> Void) {
                told.append("show")
                MainActor.assumeIsolated(began)
            }
            func end(rings: Bool) { told.append(rings ? "rings" : "hushed") }
        }
        private final class Link: PartyLink {
            let screens: Int
            init(screens: Int) { self.screens = screens }
            func listen(_ listener: @escaping @MainActor (PartyFrame) -> Void) -> @MainActor () -> Void {
                listener(.snapshot(playback: nil, screens: screens))
                return {}
            }
            func send(_ message: MovePlaybackMessage) {}
        }

        private let player = Player()
        private var window: NSWindow?

        override func setUp() async throws { FinishSound.speaker = { [player] in player } }
        override func tearDown() async throws {
            window?.contentView = nil
            FinishSound.speaker = { nil }
        }

        private func open(
            _ board: SalienceBoard, screens: Int = 0, ending: PuzzleEnding? = nil
        ) async throws {
            let link = Link(screens: screens)
            // Only a room with an endgame waits for what its puzzle ends with.
            let endgame = EndgameSource(keystrokes: { .forbidden }, picks: { .forbidden })
            let room = SolveScreen(store: board.store, puzzle: board.puzzle, endgame: ending == nil ? nil : endgame)
                .environment(\.roomParty, RoomParty(link: link, me: nil))
                .environment(\.scenePhase, .active)
                .environment(\.roomEnding, ending)
                .environment(\._accessibilityReduceMotion, false)
            let host = NSHostingView(rootView: room)
            host.frame = CGRect(x: 0, y: 0, width: 393, height: 852)
            let window = NSWindow(contentRect: host.frame, styleMask: [.borderless], backing: .buffered, defer: false)
            window.isReleasedWhenClosed = false
            window.contentView = host
            self.window = window
            try await turn()
        }
        private func turn() async throws {
            for _ in 0..<20 {
                window?.contentView?.layoutSubtreeIfNeeded()
                try await Task.sleep(for: .milliseconds(15))
            }
        }
        private func finish(_ store: GameStore) async throws {
            let at = "2026-12-31T20:00:00.000Z"
            store.receive(
                .cellSet(CellSetMessage(seq: store.seq + 1, cell: 0, value: "A", by: "ann", commandId: "last", at: at)))
            store.receive(
                .gameCompleted(
                    GameCompletedMessage(
                        seq: store.seq + 1, at: at,
                        stats: Stats(solveTimeSeconds: 60, totalEvents: 1, participantCount: 1, checkCount: 0))))
            try await turn()
        }

        func test_theLastLetterPlaysThePieceOnce_andNothingOfThePuzzleIsSaidBefore_INV6() async throws {
            let board = SalienceBoard(size: 15, friends: [])
            try await open(board)
            XCTAssertEqual(player.told, ["ready"])
            try await finish(board.store)
            XCTAssertEqual(player.told, ["ready", "play 15"])
        }

        /// The whole of it, from the last letter to the finish after it.
        func test_aShowIsHeardInPlaceOfThePiece_PROTOCOL12() async throws {
            let show = Data(
                #"{"art":[],"show":{"props":[],"events":[{"at":0.1,"sound":"bell"}],"home":1}}"#.utf8)
            let board = SalienceBoard(size: 15, friends: [])
            let ending = PuzzleEnding(
                source: .init(ask: { show }, read: { _ in nil }), timing: .init(settle: 50, late: 1500, retry: 10))
            try await open(board, ending: ending)
            XCTAssertEqual(player.told, ["ready"])
            try await finish(board.store)
            for _ in 0..<12 where !player.told.contains("rings") { try await turn() }
            try await turn()
            XCTAssertEqual(player.told, ["ready", "make", "show", "rings"], "and nothing of the piece")
        }

        func test_withATVInTheRoomItIsSilent() async throws {
            let board = SalienceBoard(size: 15, friends: [])
            try await open(board, screens: 1)
            try await finish(board.store)
            XCTAssertEqual(player.told, ["ready", "stop"])
        }

        func test_aRoomOpenedFinishedIsSilent() async throws {
            try await open(SalienceBoard(size: 15, friends: [], completed: true))
            XCTAssertEqual(player.told, [])
        }
    }
#endif
