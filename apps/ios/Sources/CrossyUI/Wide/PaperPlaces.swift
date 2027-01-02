// Where On paper puts everything: the puzzle as a newspaper prints it. On its side: a large board at the right, every clue
// in columns beside it, and a line under the board for what is said. Upright: a board the width of the page at its foot,
// one direction's clues over it, and your clue large over those. With keys the board and your clue keep what they can,
// and the clues give way.

import CoreGraphics

/// What a printed page has that the other layouts do not. It is in the window's points, as its places are.
struct PaperSheet: Equatable, Sendable {
    /// The three things a page with no keys still has for a finger, where the line that is under the board ends.
    struct Tools: Equatable, Sendable {
        let reaction: CGRect
        let guess: CGRect
        let keys: CGRect
        /// Where the reactions open.
        let fan: CGRect
    }

    /// Back, the title, who is here, the time and Share: the room's bar has nothing in it over a page.
    let head: CGRect
    /// What is said for a moment stands in the head, where the title is. Otherwise it is under the board, or where Across
    /// and Down are.
    var saysInHead = false
    /// Across and Down, of which one is up. Nil where both are.
    var fold: CGRect?
    /// Your clue is set large in the clue's place, and not only marked in the columns.
    let setsClue: Bool
    var tools: Tools?
    /// The type of the clues over its size at the system's own.
    let scale: CGFloat

    /// Left, over and right of everything.
    let margin: CGFloat
}

enum PaperPlaces {
    /// The bar's own height, in the last of which a page has its head.
    private static let headHeight: CGFloat = 42
    private static let gap: CGFloat = 20
    private static let key: CGFloat = 44
    private static let air: CGFloat = 6
    /// The line under the board, where a thing is said.
    private static let line: CGFloat = 52
    /// The rules under the head, and what the status bar leaves over it.
    private static let (rules, over): (CGFloat, CGFloat) = (5, 6)
    /// Of the head, what is kept beside what is said in place of the title: Rooms before it, and after it how many are
    /// here, the time, Share and the layouts.
    private static let (back, end): (CGFloat, CGFloat) = (96, 208)
    /// A short window keeps this much for the clues, and the board gives way.
    private static let leastClues: CGFloat = 150
    /// Five reactions and the call.
    private static let fan: CGFloat = 292
    /// The narrowest line has room for the fan before the tools.
    private static let leastLine: CGFloat = fan + air + key * 3
    /// The narrowest anything is said in.
    private static let leastSaid: CGFloat = 300

    static func scale(_ size: SlotTextSize) -> CGFloat {
        // A list at the largest sizes is a page of one clue: it grows by three quarters at most.
        min(1.75, max(1, SlotTypeScale.published(size).rebus / SlotTypeScale.published(.large).rebus))
    }

    static func of(_ sums: WideSums) -> WidePlaces {
        sums.shape == .side ? side(sums) : up(sums)
    }

    /// Two lines of what is said, with a little air.
    private static func said(_ sums: WideSums) -> CGFloat { 2 * SlotTypeScale(sums.window.textSize).clueLine + 7 }

    /// `isSaidIn`: it is as high as what is said in it.
    private static func head(_ sums: WideSums, margin: CGFloat, isSaidIn: Bool) -> CGRect {
        let high = headHeight * min(1.3, scale(sums.window.textSize))
        return CGRect(
            x: margin, y: sums.window.safeArea.top - headHeight - 2, width: sums.width - margin * 2,
            height: isSaidIn ? max(high, said(sums) + rules - over) : high)
    }

    /// The title's place in the head, for what is said.
    private static func title(of head: CGRect, _ sums: WideSums) -> CGRect {
        let type = min(1.25, scale(sums.window.textSize))
        let x = head.minX + back * type
        return CGRect(
            x: x, y: head.minY - over, width: head.maxX - end * type - x, height: head.height - rules + over)
    }

    /// A square is a whole number of points where that costs little, and then every line of the grid is as sharp.
    private static func board(_ sums: WideSums, in space: CGSize) -> CGSize {
        let size = sums.board(in: space)
        let cols = CGFloat(max(1, sums.window.cols))
        let square = size.width / cols
        guard square > 24, square * CGFloat(sums.window.rows) <= size.height + 0.01 else { return size }
        return CGSize(width: floor(square) * cols, height: floor(square) * CGFloat(sums.window.rows))
    }

    /// The tools at the end of a line, and the reactions, which open before them or end at another place.
    private static func tools(endingAt x: CGFloat, middle y: CGFloat, fan place: CGPoint? = nil) -> PaperSheet.Tools {
        func tool(_ fromEnd: CGFloat) -> CGRect {
            CGRect(x: x - key * fromEnd, y: y - key / 2, width: key, height: key)
        }
        let first = tool(3)
        let end = place ?? CGPoint(x: first.minX - air, y: first.midY)
        return PaperSheet.Tools(
            reaction: first, guess: tool(2), keys: tool(1),
            fan: CGRect(x: end.x - fan, y: end.y - key / 2, width: fan, height: key))
    }

    private static func side(_ sums: WideSums) -> WidePlaces {
        let margin: CGFloat = 32
        let hasKeys = sums.letters != nil
        let head = head(sums, margin: margin, isSaidIn: hasKeys)
        let (y, width) = (head.maxY + 12, sums.width - margin * 2)
        let line = max(line, said(sums))
        let foot = hasKeys ? sums.floor : sums.window.screen.height - sums.window.safeArea.bottom - 4
        // As high as the window, or as wide as leaves the clues their columns.
        let size = board(
            sums,
            in: CGSize(
                width: width * (sums.window.cols > 17 ? 0.6 : 0.58), height: foot - y - (hasKeys ? 0 : line + air)))
        let board = CGRect(x: margin + width - size.width, y: y, width: size.width, height: size.height)
        let column = CGRect(x: margin, y: y, width: board.minX - gap - margin, height: foot - y)
        var sheet = PaperSheet(
            head: head, saysInHead: hasKeys, setsClue: hasKeys, scale: scale(sums.window.textSize), margin: margin)
        guard !hasKeys else {
            let foot = sums.foot(of: column)
            let clue = CGRect(x: margin, y: y, width: column.width, height: Self.line)
            return WidePlaces(
                board: board, clue: clue, clueSetter: .layout, says: title(of: head, sums),
                lists: CGRect(
                    x: margin, y: clue.maxY + 10, width: column.width, height: foot.verbs.minY - 10 - clue.maxY - 10),
                letters: sums.letters, keysButton: foot.button, verbs: foot.verbs, verbsAreInTwoRows: foot.isInTwoRows,
                words: foot.words, story: column, paper: sheet)
        }
        // Under a narrow board the line begins under the clues, which end over it.
        let from = min(board.minX, margin + width - leastLine)
        let under = CGRect(x: from, y: board.maxY + air, width: margin + width - from, height: line)
        var lists = column
        if from < board.minX { lists.size.height = under.minY - 10 - y }
        let tools = tools(endingAt: under.maxX, middle: under.midY)
        sheet.tools = tools
        // Nothing is set large here, and the clue's place is what is said's.
        let clue = CGRect(x: under.minX, y: under.minY, width: tools.reaction.minX - air - under.minX, height: under.height)
        return paper(sheet, tools, board: board, clue: clue, says: nil, lists: lists)
    }

    private static func up(_ sums: WideSums) -> WidePlaces {
        let margin: CGFloat = sums.width < 680 ? 20 : 42
        let width = sums.width - margin * 2
        let scale = scale(sums.window.textSize)
        let hasKeys = sums.letters != nil
        // Across and Down, then your clue, then the tools. Where that is too little for the clue it has the line under them.
        let type = min(1.5, scale)
        let words = 158 * type
        let isNarrow =
            width - words < leastLine + 8 || title(of: head(sums, margin: margin, isSaidIn: true), sums).width < leastSaid
        let head = head(sums, margin: margin, isSaidIn: !isNarrow)
        let top = head.maxY + 8
        let high = isNarrow ? max(46 * min(1.35, type), said(sums)) : 58 * min(1.35, type)
        let end = margin + width - (hasKeys ? 0 : key * 3 + air)
        let over = CGRect(x: margin, y: top, width: isNarrow ? end - margin : words, height: high)
        let clue =
            isNarrow
            ? CGRect(x: margin, y: over.maxY + 4, width: width, height: 54 * min(1.35, type))
            : CGRect(x: over.maxX, y: top, width: end - over.maxX, height: high)
        // In the title's place, or on the line with Across and Down. Your clue is read whatever is said.
        let says = isNarrow ? over : title(of: head, sums)
        let tools =
            hasKeys
            ? nil
            : tools(
                endingAt: margin + width, middle: over.maxY - key / 2,
                fan: isNarrow ? nil : CGPoint(x: says.maxX, y: says.midY))
        let y = clue.maxY + 12

        let foot = hasKeys ? sums.floor : sums.window.screen.height - sums.window.safeArea.bottom - 4
        let size = board(sums, in: CGSize(width: width, height: foot - y - (hasKeys ? 0 : leastClues * type + 14)))
        // At the foot of the page, near the hand. Over the keys what is left is shared.
        let at = hasKeys ? y + (foot - y - size.height) / 2 : foot - size.height
        let board = CGRect(x: margin + (width - size.width) / 2, y: at, width: size.width, height: size.height)
        let sheet = PaperSheet(
            head: head, saysInHead: !isNarrow, fold: over, setsClue: true, tools: tools, scale: scale, margin: margin)
        if let tools {
            return paper(
                sheet, tools, board: board, clue: clue, says: says,
                lists: CGRect(x: margin, y: y, width: width, height: board.minY - 14 - y))
        }
        let x = sums.letters?.x ?? margin
        let keys = sums.foot(of: CGRect(x: x, y: sums.top, width: sums.width - 2 * x, height: sums.foot - sums.top))
        return WidePlaces(
            board: board, clue: clue, clueSetter: .layout, says: says, letters: sums.letters, keysButton: keys.button,
            verbs: keys.verbs, verbsAreInTwoRows: keys.isInTwoRows, words: keys.words, story: clue, paper: sheet)
    }

    /// A page with no keys.
    private static func paper(
        _ sheet: PaperSheet, _ tools: PaperSheet.Tools, board: CGRect, clue: CGRect, says: CGRect?, lists: CGRect
    ) -> WidePlaces {
        WidePlaces(
            board: board, clue: clue, clueSetter: .layout, says: says, lists: lists, keysButton: tools.keys,
            verbs: tools.reaction.union(tools.keys), words: tools.guess.union(tools.keys), story: clue, paper: sheet)
    }
}
