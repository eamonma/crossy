// The whole solve screen, and the one call that its finish makes (ENDGAME.md section 5.11).

#if canImport(AppKit)
    import AppKit
    import CrossyFinishSound
    import CrossyParty
    import CrossyProtocol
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

        private func open(_ board: SalienceBoard, screens: Int = 0) async throws {
            let link = Link(screens: screens)
            let room = SolveScreen(store: board.store, puzzle: board.puzzle)
                .environment(\.roomParty, RoomParty(link: link, me: nil))
                .environment(\.scenePhase, .active)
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
