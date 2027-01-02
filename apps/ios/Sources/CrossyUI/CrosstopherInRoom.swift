// How the wakes of a room's board hear the room (CrosstopherWakeLayer.swift has them, and the board draws them).

import CrossyStore
import SwiftUI

/// The board he is on.
struct WakeBoard: Equatable {
    let puzzle: GridPuzzle
    /// The room's code, by which a milestone is glanced at once in a session however often the room is opened.
    let game: String?
    /// Less motion: he sleeps.
    let isStill: Bool
    /// The room finishes on its finished page, and not on this board alone.
    var hasPage = false
}

extension FinishWakeModel {
    /// From now on this hears every letter that lands, and nothing else may: the store tells one listener.
    func listen(to store: GameStore, on board: WakeBoard) {
        store.onLiveFill = { [weak self] cell, filled, before in
            self?.observeFill(
                cell: cell, filled: filled, before: before, reduceMotion: board.isStill, cols: board.puzzle.cols,
                rows: board.puzzle.rows, blocks: board.puzzle.blocks, memoryKey: board.game)
        }
    }

    /// The finish has begun on this phone. `lastLetter` is the square that did it, and none where a snapshot did.
    func finished(by lastLetter: Int?, on board: WakeBoard) {
        finishesOnThePage = board.hasPage
        observeEdge(
            finalCell: lastLetter, reduceMotion: board.isStill, cols: board.puzzle.cols, blocks: board.puzzle.blocks)
    }
}

struct WakeListens: ViewModifier {
    let wake: FinishWakeModel
    let store: GameStore
    let puzzle: GridPuzzle
    let game: String?
    let hasPage: Bool
    /// When this phone's finish began (INV-3), nil until it has.
    let finishedAt: TimeInterval?
    let lastLetter: Int?
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    private var board: WakeBoard { WakeBoard(puzzle: puzzle, game: game, isStill: reduceMotion, hasPage: hasPage) }

    func body(content: Content) -> some View {
        content
            // A live room stands before its puzzle has loaded.
            .onChange(of: board, initial: true) { _, board in wake.listen(to: store, on: board) }
            .onChange(of: finishedAt) { _, at in if at != nil { wake.finished(by: lastLetter, on: board) } }
    }
}
