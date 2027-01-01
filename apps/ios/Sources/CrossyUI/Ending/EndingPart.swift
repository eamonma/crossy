// Whatever plays by the ending's one clock (PuzzleEnding). When it begins, what waits for it, the way out of it, less
// motion, Plain grid and the TV's time are the ending's, alike for every kind. A kind is read in EndingAnswer, made
// ready in PuzzleEnding.open, and drawn by EndingStage.

import CoreGraphics
import CrossyBoards
import CrossyCopy
import CrossyProtocol
import CrossyStage
import Foundation

protocol EndingPart: Sendable {
    /// How long it plays, in ms: 0 for one that does not move.
    var length: Double { get }
    /// How long it stays once it has played, the first time or `again`.
    func tail(again: Bool) -> Double
    /// What is said of it to whoever cannot see it, in order. Nil for a part its maker did not describe.
    var words: [String?] { get }
    /// Its first moment can be drawn on this ground, or for `toLast` its last. Called before each play.
    func rewind(toLast: Bool, on ground: GridGround) async
    /// Nothing will ask for it again.
    func close()
}

/// A strip of boards, with what of it can be drawn. Where everything is at a moment is for CrossyBoards to say.
final class StripPart: EndingPart, @unchecked Sendable {
    let strip: BoardStrip
    /// A picture that did not come is not among them.
    let things: [DrawnThing]
    /// How far anything of it is past the grid, in module units, on any of its boards.
    let reach: BoardReach
    private let puzzle: GridPuzzle
    private let letters: [Int: String]
    /// The screen's own to a square.
    private let points: CGFloat
    private let lock = NSLock()
    /// As it was last drawn, and on what.
    private var ready: (ground: GridGround, scene: StripScene)?

    /// One that passes the grid takes this long to come back to its place.
    static let back = 600.0

    init(
        _ strip: BoardStrip, pictures: [String: CGImage], letters: [Int: String], on puzzle: GridPuzzle, points: CGFloat
    ) {
        (self.strip, self.puzzle, self.letters, self.points) = (strip, puzzle, letters, points)
        things = strip.things.compactMap { thing in
            let body: DrawnThing.Body
            switch thing.body {
            case .drawing(let drawing): body = .drawing(ReadDrawing(drawing))
            case .picture:
                guard let image = pictures[thing.id] else { return nil }
                body = .image(image)
            }
            return DrawnThing(id: thing.id, body: body, on: thing.on, over: thing.over)
        }
        let grid = CGRect(origin: .zero, size: GridCamera.boardSize(rows: puzzle.rows, cols: puzzle.cols))
        reach = BoardReach(
            of: strip.boards.flatMap { $0.things.values.compactMap { $0.frame?.rect } }, past: grid)
    }

    /// Something of it passes the grid, so the board steps back until all of it can be seen.
    var passes: Bool { reach.passes }
    var length: Double { strip.length }
    /// Its last board has been held already.
    func tail(again: Bool) -> Double { passes ? Self.back : 0 }
    /// What is on the last board, the lowest first, and then what its letters spell.
    var words: [String?] {
        let last = strip.board(strip.boards.count - 1)
        let all = (last.alts + [last.line]).compactMap(\.self)
        return all.isEmpty ? [nil] : all
    }

    func rewind(toLast: Bool, on ground: GridGround) async {
        await Task.detached(priority: .userInitiated) { _ = self.scene(on: ground) }.value
    }
    /// Made once for a ground. A theme that changes while it plays makes it again on the spot.
    func scene(on ground: GridGround) -> StripScene {
        lock.withLock {
            if let ready, ready.ground == ground { return ready.scene }
            let scene = StripScene(self, puzzle, letters: letters, on: ground, points: points)
            ready = (ground, scene)
            return scene
        }
    }
    func close() { lock.withLock { ready = nil } }
}

extension BoardReach {
    /// More than a grid's own line, for which nothing makes room.
    var passes: Bool { max(left, top, right, bottom) > GridModule.unit * 0.25 }
}

/// A show that is staged on the board (CrossyStage), from the finished board back to the finished board. ShowBoard draws
/// it, and FinishSound has it heard.
final class ShowPart: EndingPart, @unchecked Sendable {
    let show: StageShow
    let stage: Stage
    let puzzle: GridPuzzle
    let letters: [Int: String]
    private let lock = NSLock()
    /// As it was last drawn, and on what.
    private var ready: ShowPainter?

    init(_ show: StageShow, letters: [Int: String], on puzzle: GridPuzzle) {
        (self.show, self.letters, self.puzzle) = (show, letters, puzzle)
        stage = Stage(
            show,
            rows: (0..<puzzle.rows).map { row in
                (0..<puzzle.cols).map { column -> String in
                    let cell = row * puzzle.cols + column
                    return puzzle.blocks.contains(cell) ? "#" : String((letters[cell] ?? "-").prefix(1))
                }.joined()
            })
    }

    var length: Double { show.length }
    /// Every letter is back in its place by then, so the finish need not wait.
    func tail(again: Bool) -> Double { 0 }
    /// A show does not say what it is of.
    var words: [String?] { [Copy.solve.ending.show] }

    func rewind(toLast: Bool, on ground: GridGround) async {
        await Task.detached(priority: .userInitiated) { _ = self.painter(on: ground) }.value
    }
    /// Made once for a ground. A theme that changes while it plays makes it again on the spot.
    func painter(on ground: GridGround) -> ShowPainter {
        lock.withLock {
            if let ready, ready.ground == ground { return ready }
            let painter = ShowPainter(self, on: ground)
            ready = painter
            return painter
        }
    }
    func close() { lock.withLock { ready = nil } }
}
