// What both layouts of a wide window stand on: the shape of the window, the keys along its foot, and the largest board
// for a space. The sizes are an iPad's hands and eyes, chosen by looking (design/solve/UX.md, "A wide window").

import CoreGraphics

struct WideSums {
    enum Shape: Equatable {
        /// Wider than tall: the board has something beside it.
        case side
        /// Taller than wide: everything else is under the board.
        case up
    }

    /// Smaller than these, and the phone's column suits the window better.
    private static let leastSide = CGSize(width: 900, height: 600)
    private static let leastUp = CGSize(width: 560, height: 640)

    /// The air at the window's sides, and between the board and what is beside it.
    static let edge: CGFloat = 20
    static let gap: CGFloat = 24
    /// As far in as the bar's buttons come from either side of the window.
    static let barEnd: CGFloat = 300
    /// The bar's own height, which a board between its buttons has as well.
    static let bar: CGFloat = 60
    /// As large as a square is drawn. A 5 by 5 on a phone stops at 72 points, and would be lost on a desk.
    static let largestSquare: CGFloat = 120
    /// The keys button, and the air before it.
    private static let button: CGFloat = 56
    private static let buttonGap: CGFloat = 6

    let window: WideWindow
    let shape: Shape
    /// The top of everything under the bar.
    let top: CGFloat
    /// The foot of everything.
    let foot: CGFloat
    let keyHeight: CGFloat
    /// The letter keys, nil with none.
    let letters: WidePlaces.Letters?
    /// The lowest anything that stands over the keys may come.
    let floor: CGFloat
    let typeSteps: Int
    /// Three lines of a clue.
    let clueLines: CGFloat

    var width: CGFloat { window.screen.width }

    init?(_ window: WideWindow) {
        let (w, h) = (window.screen.width, window.screen.height)
        if w > h, w >= Self.leastSide.width, h >= Self.leastSide.height {
            shape = .side
        } else if h >= w, w >= Self.leastUp.width, h >= Self.leastUp.height {
            shape = .up
        } else {
            return nil
        }
        self.window = window
        top = window.safeArea.top + 6

        // Half a window: the keys and the clue are nearer a phone's.
        let isHalf = shape == .up && h < 1000
        typeSteps = isHalf ? 1 : 3
        let size = min(window.textSize.rawValue + typeSteps, SlotTypeScale.clamp.rawValue)
        clueLines = 3 * SlotTypeScale(SlotTextSize(rawValue: size) ?? window.textSize).clueLine

        let pitch: CGFloat = isHalf ? 51 : shape == .up ? 62 : h < 720 ? 52 : h < 900 ? 58 : 64
        keyHeight = pitch - 6
        foot = h - window.safeArea.bottom - (shape == .side ? 8 : isHalf ? 14 : 26)
        guard window.holds == .keys else {
            letters = nil
            floor = foot
            return
        }
        // A keyboard's width, however wide the window: a key as wide as a hand is slower to type on.
        let across = min(w - 2 * Self.edge, h < 720 ? 700 : h < 900 ? 780 : 840)
        // On its side the verbs are beside the board, and upright they are a fourth row.
        let bottom = shape == .side ? foot : foot - pitch
        let letters = WidePlaces.Letters(
            x: (w - across) / 2, y: bottom - 2 * pitch - keyHeight, width: across, keyHeight: keyHeight, rowPitch: pitch)
        self.letters = letters
        floor = letters.y - 10
    }

    /// The board in a space: as large as fits whole, or all of the space for a grid too large to read whole there.
    func board(in space: CGSize) -> CGSize {
        let (rows, cols) = (CGFloat(max(1, window.rows)), CGFloat(max(1, window.cols)))
        let square = min(space.width / cols, space.height / rows, Self.largestSquare)
        guard square >= GridCamera.legibilityFloorScale * GridModule.unit else { return space }
        return CGSize(width: square * cols, height: square * rows)
    }

    /// The verbs along the foot of a space, and the keys button among them.
    struct Foot {
        let verbs: CGRect
        let isInTwoRows: Bool
        let button: CGRect
        /// Somebody who may not type has the reaction key and none of the rest, and the words are in their place.
        let words: CGRect
    }

    func foot(of space: CGRect) -> Foot {
        let row = CGRect(
            x: space.minX, y: space.maxY - keyHeight, width: space.width - Self.button - Self.buttonGap,
            height: keyHeight)
        if row.width >= Self.leastRow {
            let first = VerbKeys(in: row).previous.minX
            return Foot(
                verbs: row, isInTwoRows: false,
                button: CGRect(x: row.maxX + Self.buttonGap, y: row.minY, width: Self.button, height: keyHeight),
                words: CGRect(x: first, y: row.minY, width: row.maxX - first, height: keyHeight))
        }
        let height = 2 * keyHeight + DeckLayout.keySpacing
        let verbs = CGRect(x: space.minX, y: space.maxY - height, width: space.width, height: height)
        let block = VerbBlock(in: verbs)
        return Foot(
            verbs: verbs, isInTwoRows: true, button: block.upper[2], words: block.lower[0].union(block.lower[2]))
    }

    /// The narrowest row whose open fan has 44 points for each of five reactions beside the call.
    private static let leastRow: CGFloat = 370

    // MARK: - The finished room

    /// The board with its story beside it, or under it: the same in both layouts.
    func story() -> WidePlaces {
        let board: CGRect
        let story: CGRect
        if shape == .side {
            let column = self.column()
            board = column.board
            let x = column.space.minX - Self.gap + 4
            story = CGRect(x: x, y: top, width: width - x, height: window.screen.height - top)
        } else {
            // The board is the width of the window, and a short window keeps nearly half of itself for the story.
            let most = (window.screen.height - top) * (window.screen.height < 1000 ? 0.54 : 0.62)
            let size = self.board(in: CGSize(width: width - 2 * Self.edge, height: most))
            board = CGRect(x: (width - size.width) / 2, y: top, width: size.width, height: size.height)
            story = CGRect(x: 0, y: board.maxY, width: width, height: window.screen.height - board.maxY)
        }
        let clue = CGRect(x: story.minX + 8, y: story.minY + 6, width: story.width - 28, height: clueLines + 12)
        let verbs = CGRect(x: clue.minX, y: foot - keyHeight, width: clue.width, height: keyHeight)
        return WidePlaces(
            board: board, clue: clue, typeSteps: typeSteps, verbs: verbs, words: verbs, story: story)
    }

    /// The board at the left of a window on its side, and the column beside it. The column has at least room to read
    /// in, and no more than is read with ease, and the two stand in the middle of the window together.
    func column() -> (board: CGRect, space: CGRect) {
        let size = board(
            in: CGSize(width: width - 2 * Self.edge - Self.gap - Self.leastColumn, height: floor - top))
        let column = min(width - 2 * Self.edge - Self.gap - size.width, Self.mostColumn)
        let x = (width - size.width - Self.gap - column) / 2
        // Its first row is level with the clue, however much room there is under it.
        let board = CGRect(x: x, y: top, width: size.width, height: size.height)
        return (board, CGRect(x: board.maxX + Self.gap, y: top, width: column, height: floor - top))
    }

    /// The shortest row of verbs, and the keys button after it.
    private static let leastColumn = leastRow + buttonGap + button
    private static let mostColumn: CGFloat = 680
}
