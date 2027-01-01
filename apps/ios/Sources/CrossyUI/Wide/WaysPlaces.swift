// Where Both ways puts everything. On its side: the board in the middle, up between the bar's buttons where that makes
// it larger, your clue at the left and the one that crosses it at the right. Upright: the two of them under the board.

import CoreGraphics

enum WaysPlaces {
    /// The narrowest a clue is read at the board's side, and the widest it is set.
    private static let leastSide: CGFloat = 200
    private static let mostSide: CGFloat = 340

    static func of(_ sums: WideSums) -> WidePlaces {
        sums.shape == .side ? side(sums) : up(sums)
    }

    private static func side(_ sums: WideSums) -> WidePlaces {
        let (edge, gap) = (WideSums.edge, WideSums.gap)
        let height = sums.floor - sums.top
        let under = sums.board(in: CGSize(width: sums.width - 2 * (edge + gap + leastSide), height: height))
        let between = sums.board(in: CGSize(width: sums.width - 2 * WideSums.barEnd, height: height + WideSums.bar))
        let size = between.width > under.width ? between : under
        // It stands on the keys, and a small one in the middle of its height.
        let spare = max(0, (sums.floor - sums.top - size.height) / 2)
        let board = CGRect(
            x: (sums.width - size.width) / 2, y: sums.floor - size.height - spare, width: size.width,
            height: size.height)
        // A small board's clues stay within reading distance of it.
        let width = min(board.minX - gap - edge, mostSide)
        let left = CGRect(x: board.minX - gap - width, y: sums.top, width: width, height: sums.floor - sums.top)
        let right = CGRect(x: board.maxX + gap, y: sums.top, width: width, height: sums.floor - sums.top)
        let foot = sums.foot(of: right)
        return WidePlaces(
            board: board,
            clue: CGRect(x: left.minX, y: left.maxY - sums.clueLines - 12, width: width, height: sums.clueLines + 12),
            clueSetter: .layout, typeSteps: sums.typeSteps, letters: sums.letters, keysButton: foot.button,
            verbs: foot.verbs, verbsAreInTwoRows: foot.isInTwoRows, words: foot.words, story: right)
    }

    private static func up(_ sums: WideSums) -> WidePlaces {
        let (edge, width) = (WideSums.edge, sums.width - 2 * WideSums.edge)
        let x = sums.letters?.x ?? edge
        let foot = sums.foot(
            of: CGRect(x: x, y: sums.top, width: sums.width - 2 * x, height: sums.foot - sums.top))
        // A line for each clue's number, over its words.
        let clueHeight = sums.clueLines + 34
        let floor = sums.letters == nil ? foot.verbs.minY - 10 : sums.floor
        let most = floor - clueHeight - 10
        let size = sums.board(in: CGSize(width: width, height: most - sums.top))
        let board = CGRect(
            x: (sums.width - size.width) / 2, y: sums.top + (most - sums.top - size.height) / 2, width: size.width,
            height: size.height)
        let clue = CGRect(x: edge, y: floor - clueHeight, width: width, height: clueHeight)
        return WidePlaces(
            board: board, clue: clue, clueSetter: .layout, typeSteps: sums.typeSteps, letters: sums.letters,
            keysButton: foot.button, verbs: foot.verbs, verbsAreInTwoRows: foot.isInTwoRows, words: foot.words,
            story: clue)
    }
}
