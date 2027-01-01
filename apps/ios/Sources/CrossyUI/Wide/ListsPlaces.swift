// Where Both lists puts everything. On its side: the board at the left, and beside it your clue, Across and Down, and
// the verbs, with the letters along the foot. Upright: the board over the phone's clue bar and keys, and with no keys
// the lists have their room.

import CoreGraphics

enum ListsPlaces {
    /// Upright with no keys, the least the lists take from the board.
    private static let leastLists: CGFloat = 250

    static func of(_ sums: WideSums) -> WidePlaces {
        sums.shape == .side ? side(sums) : up(sums)
    }

    private static func side(_ sums: WideSums) -> WidePlaces {
        let (board, column) = sums.column()
        let clue = CGRect(x: column.minX, y: column.minY, width: column.width, height: sums.clueLines + 12)
        let foot = sums.foot(of: column)
        return WidePlaces(
            board: board, clue: clue, clueSetter: .layout,
            lists: CGRect(
                x: column.minX, y: clue.maxY + 6, width: column.width, height: foot.verbs.minY - 8 - clue.maxY - 6),
            typeSteps: sums.typeSteps, letters: sums.letters, keysButton: foot.button, verbs: foot.verbs,
            verbsAreInTwoRows: foot.isInTwoRows, words: foot.words, story: column)
    }

    private static func up(_ sums: WideSums) -> WidePlaces {
        let (edge, width) = (WideSums.edge, sums.width - 2 * WideSums.edge)
        let x = sums.letters?.x ?? edge
        let foot = sums.foot(
            of: CGRect(x: x, y: sums.top, width: sums.width - 2 * x, height: sums.foot - sums.top))
        let clueHeight = sums.clueLines + 12
        let most = (sums.letters == nil ? foot.verbs.minY - 8 - leastLists - 6 : sums.floor) - clueHeight - 10
        let size = sums.board(in: CGSize(width: width, height: most - sums.top))
        // With keys the clue keeps to them, and what is left over is shared above the board and under it. With none
        // the lists have it.
        let spare = sums.letters == nil ? 0 : (most - sums.top - size.height) / 2
        let board = CGRect(
            x: (sums.width - size.width) / 2, y: sums.top + spare, width: size.width, height: size.height)
        let clue = CGRect(
            x: edge, y: sums.letters == nil ? board.maxY + 10 : sums.floor - clueHeight, width: width, height: clueHeight)
        return WidePlaces(
            board: board, clue: clue, clueSetter: sums.letters == nil ? .layout : .room,
            lists: sums.letters == nil
                ? CGRect(x: edge, y: clue.maxY + 6, width: width, height: foot.verbs.minY - 8 - clue.maxY - 6) : nil,
            typeSteps: sums.typeSteps, letters: sums.letters, keysButton: foot.button,
            verbs: foot.verbs, verbsAreInTwoRows: foot.isInTwoRows, words: foot.words, story: clue)
    }
}
