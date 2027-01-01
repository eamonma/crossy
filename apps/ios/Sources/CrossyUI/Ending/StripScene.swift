// One strip of boards on one ground, ready to be drawn at any moment of it (PROTOCOL.md section 12, "Playing one"). It
// is made before the strip plays, away from the main thread: what each square holds back is measured, and what never
// moves is drawn into a picture, so that a frame draws only what does.

import CoreGraphics
import CrossyBoards
import CrossyProtocol

struct StripScene: @unchecked Sendable {
    let strip: BoardStrip
    let board: EndingBoard
    private let painter: DrawnPainter
    private let hold: StripHold
    private let grid: BoardGrid
    private let passes: Bool

    /// `points` are the screen's own to a square.
    init(_ part: StripPart, _ puzzle: GridPuzzle, letters: [Int: String], on ground: GridGround, points: CGFloat) {
        strip = part.strip
        passes = part.passes
        let whole = DrawnPainter(squares: DrawnSquares(puzzle), things: part.things)
        grid = whole.squares.grid
        hold = StripHold(strip, whole, on: ground)
        painter = DrawnPainter(
            squares: whole.squares, things: part.things.flatMap { Self.kept($0, part.strip, ground, Int(points)) })
        let moving = strip.boards.flatMap { ($0.gone?.cells ?? []) + ($0.lit?.cells ?? []) }
        board = EndingBoard(puzzle, letters: letters, moving: Set(moving), on: ground)
    }

    /// What is past the grid comes up as the board makes room for it, and is gone before the board is back.
    private static func pastSeen(_ ms: Double, _ length: Double) -> Double {
        func gently(_ t: Double) -> Double {
            let u = min(1, max(0, t))
            return u * u * (3 - 2 * u)
        }
        return ms > length ? 1 - gently((ms - length) / 380) : gently((ms - 260) / 620)
    }

    /// From the lowest up: the squares, the things, what the letters need and the dark; the light round letters that
    /// shine; the board's own lines, numbers and letters; and whatever lies over the letters. `ms` past the strip's
    /// length is its last board, with the time since for what is past the grid. `isStill` is that board by itself.
    func draw(_ context: CGContext, at ms: Double, isStill: Bool = false) {
        let length = strip.length
        let at = isStill ? length : min(ms, length)
        let moment = strip.moment(at: at, on: grid)
        let past = passes && !isStill ? Self.pastSeen(ms, length) : 1
        painter.under(context, moment, board.ground, veil: hold.at(at), past: past)
        board.light(context, moment)
        board.written(context, moment)
        painter.over(context, moment, board.ground, past: past)
    }

    // MARK: - What never moves

    /// No picture larger than this is kept.
    private static let most = 6_000_000.0

    /// The marks a drawing begins with that never move, as a picture, and the rest as they are. Only of a thing that is
    /// on every board as it is on the first.
    private static func kept(_ thing: DrawnThing, _ strip: BoardStrip, _ ground: GridGround, _ points: Int) -> [DrawnThing] {
        let later = strip.boards.dropFirst().compactMap { $0.things[thing.id] }
        let first = strip.board(0).things.first { $0.id == thing.id }
        guard case .drawing(let read) = thing.body, let first, first.strength == 1,
            later.allSatisfy({ $0.shown == nil && $0.strength == nil && $0.colors == nil && $0.frame == nil })
        else { return [thing] }
        let marks = read.drawing.marks
        let still = marks.prefix { isStill($0) }
        let frame = first.frame.rect
        let area = Double(frame.width * frame.height) / 1296 * Double(points * points)
        guard !still.isEmpty, area < most, let canvas = DrawnCanvas.make(frame, points: points) else { return [thing] }
        ShapePainter.paint(read.with(Array(still)), at: 0, in: ground.colors(first.colors), on: frame, canvas)
        guard let image = canvas.makeImage() else { return [thing] }
        let picture = DrawnThing(id: thing.id, body: .image(image), on: thing.on, over: thing.over)
        guard still.count < marks.count else { return [picture] }
        let rest = read.with(Array(marks.dropFirst(still.count)))
        return [picture, DrawnThing(id: thing.id, body: .drawing(rest), on: thing.on, over: thing.over)]
    }

    private static func isStill(_ mark: BoardMark) -> Bool {
        if mark.isMoving { return false }
        guard case .marks(let marks) = mark.ink else { return true }
        return marks.allSatisfy(isStill)
    }
}
