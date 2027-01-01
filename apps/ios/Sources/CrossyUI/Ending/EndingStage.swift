// The board an ending turns into, over the room's own (PROTOCOL.md section 12, "Showing an ending"). It covers all that
// it lies on, so nobody's color, cursor or word is in it. One canvas, drawn by the ending's clock.
//
//   a strip      StripScene, whole, and it goes corner to corner in the finish's own wave
//   pictures     the board that was solved, the pictures under its letters, and those over them
//   a show       ShowBoard (Show/), on the board at its place, and it goes as a strip does

import CrossyBoards
import CrossyProtocol
import SwiftUI

struct EndingStage: View {
    let ending: PuzzleEnding
    let puzzle: GridPuzzle
    let letters: [Int: String]
    let ground: GridGround
    /// What was drawn on the board while it was solved, which a picture lies on.
    let art: BoardArt?
    /// Where the finished board stands, in this view.
    let home: GridCamera
    /// What the board may step back into.
    let room: CGRect

    /// One that is over, while it goes.
    @State private var leaving: EndingMotion?
    @State private var leavingParts: [any EndingPart] = []
    @State private var solved = SolvedBoard()

    private var motion: EndingMotion? {
        ending.play.map { EndingMotion(shape: shape(ending.parts), play: $0) } ?? leaving
    }
    private func shape(_ parts: [any EndingPart]) -> EndingMotion.Shape {
        EndingMotion.Shape(
            length: parts.map(\.length).max() ?? 0, passes: reach(parts).passes,
            goesInAWave: !(parts.first is PicturePart), isShow: parts.first is ShowPart)
    }
    private func reach(_ parts: [any EndingPart]) -> BoardReach {
        if let strip = parts.first as? StripPart { return strip.reach }
        let grid = CGRect(origin: .zero, size: GridCamera.boardSize(rows: puzzle.rows, cols: puzzle.cols))
        return BoardReach(of: parts.compactMap { ($0 as? PicturePart)?.layer.frame.rect }, past: grid)
    }

    var body: some View {
        ZStack {
            if ending.show != nil {
                // One view from before it begins until it has gone.
                if let motion = motion ?? waiting { show(motion) }
            } else if let motion {
                let parts = ending.play == nil ? leavingParts : ending.parts
                TimelineView(.animation) { timeline in
                    let now = timeline.date.timeIntervalSinceReferenceDate
                    let camera = camera(motion, parts, now)
                    canvas(motion, parts, camera, now)
                        .background(Color(rgb: ground.tokens.canvas))
                        .opacity(motion.opacity(at: now))
                        .mask { EndingMask(edge: motion.edge(at: now), board: frame(home)) }
                }
            }
        }
        .accessibilityHidden(true)
        .onChange(of: ending.play) { was, play in
            guard play == nil, let was else { return leaving = nil }
            leavingParts = ending.parts
            leaving = EndingMotion(
                shape: shape(ending.parts), play: was, left: Date().timeIntervalSinceReferenceDate)
        }
        .task(id: leaving) {
            guard let leaving else { return }
            try? await Task.sleep(for: .seconds(leaving.goes))
            guard !Task.isCancelled else { return }
            (self.leaving, leavingParts) = (nil, [])
        }
    }

    // MARK: - A show

    /// It is ready and has not begun, so it is drawn unseen: the first drawing of anything is slow.
    private var waiting: EndingMotion? {
        guard ending.isReady else { return nil }
        return EndingMotion(shape: shape(ending.parts), play: .init(startedAt: .infinity, again: false, isStill: false))
    }

    @ViewBuilder
    private func show(_ motion: EndingMotion) -> some View {
        let parts = ending.play == nil && leaving != nil ? leavingParts : ending.parts
        if let show = parts.first as? ShowPart {
            TimelineView(.animation(paused: motion.play.startedAt == .infinity)) { timeline in
                let now = timeline.date.timeIntervalSinceReferenceDate
                let isWaiting = motion.play.startedAt == .infinity
                let edge = isWaiting ? nil : motion.edge(at: now)
                // Nothing but the board is left by the time it goes square by square, so it can be drawn anew.
                let board = staged(show, motion, isWaiting ? show.show.stillMs : motion.ms(at: now), home)
                    .background(Color(rgb: ground.tokens.canvas))
                    .opacity(isWaiting ? Self.unseen : motion.opacity(at: now))
                if let edge { board.mask { EndingMask(edge: edge, board: frame(home)) } } else { board }
            }
        }
    }
    /// Less than a screen can show, and more than nothing, which would not be drawn.
    private static let unseen = 0.001

    /// A theme that changes while it plays is taken up at its next moment.
    private func staged(_ show: ShowPart, _ motion: EndingMotion, _ ms: Double, _ camera: GridCamera) -> some View {
        let unit = GridModule.unit * camera.scale
        // The board stands right under the room's bar, so what leaves it there goes on behind the bar.
        let open = CGRect(x: room.minX, y: 0, width: room.width, height: room.maxY)
        return ShowBoard(
            painter: show.painter(on: ground), ms: motion.play.isStill ? show.show.stillMs : min(ms, show.length),
            startedAt: motion.play.startedAt, camera: camera,
            room: ShowBoard.room(round: frame(camera), in: open, show.show.reach, unit: unit))
    }

    // MARK: - The others

    private func frame(_ camera: GridCamera) -> CGRect {
        let size = GridCamera.boardSize(rows: puzzle.rows, cols: puzzle.cols)
        return CGRect(
            origin: camera.offset, size: CGSize(width: size.width * camera.scale, height: size.height * camera.scale))
    }

    private func camera(_ motion: EndingMotion, _ parts: [any EndingPart], _ now: TimeInterval) -> GridCamera {
        let stepped = motion.stepped(at: now)
        guard stepped > 0 else { return home }
        let size = GridCamera.boardSize(rows: puzzle.rows, cols: puzzle.cols)
        return home.interpolated(
            to: EndingMotion.steppedBack(from: home, size, reach(parts), in: room), fraction: stepped)
    }

    @ViewBuilder
    private func canvas(
        _ motion: EndingMotion, _ parts: [any EndingPart], _ camera: GridCamera, _ now: TimeInterval
    ) -> some View {
        let ms = motion.ms(at: now)
        if let strip = parts.first as? StripPart {
            let scene = strip.scene(on: ground)
            Canvas { context, _ in
                Self.place(&context, camera)
                EndingFrames.drawn(motion.play.startedAt, ms) {
                    context.withCGContext { scene.draw($0, at: ms, isStill: motion.play.isStill) }
                }
            }
        } else {
            let pictures = parts.compactMap { $0 as? PicturePart }
            let solved = solved.ready(puzzle, letters, ground)
            Canvas { context, size in
                Self.place(&context, camera)
                CrossyGridView.drawSolved(puzzle, art, ground, scale: camera.scale, &context)
                context.withCGContext { context in
                    for part in pictures where !part.over { part.lay(context, at: ms) }
                    let veil = pictures.map { $0.veil(on: ground) }.max() ?? 0
                    if veil > 0 {
                        context.addPath(solved.squares.open)
                        context.setFillColor(ground.board.cell.solid(veil))
                        context.fillPath()
                    }
                    solved.board.written(context, BoardMoment(), rims: true)
                    for part in pictures where part.over { part.lay(context, at: ms) }
                }
            }
        }
    }

    private static func place(_ context: inout GraphicsContext, _ camera: GridCamera) {
        context.translateBy(x: camera.offset.x, y: camera.offset.y)
        context.scaleBy(x: camera.scale, y: camera.scale)
    }
}

extension PicturePart {
    /// As it stands `ms` into the play.
    func lay(_ context: CGContext, at ms: Double) {
        for (image, see) in images(at: ms) {
            context.saveGState()
            context.setAlpha(see)
            context.lay(image, in: layer.frame.rect)
            context.restoreGState()
        }
    }
}

/// The solved board's squares and letters, found once for a ground.
@MainActor
private final class SolvedBoard {
    private var made: (ground: GridGround, letters: [Int: String], board: EndingBoard, squares: DrawnSquares)?

    func ready(
        _ puzzle: GridPuzzle, _ letters: [Int: String], _ ground: GridGround
    ) -> (board: EndingBoard, squares: DrawnSquares) {
        if let made, made.ground == ground, made.letters == letters { return (made.board, made.squares) }
        let board = EndingBoard(puzzle, letters: letters, moving: [], on: ground)
        let squares = DrawnSquares(puzzle)
        made = (ground, letters, board, squares)
        return (board, squares)
    }
}

/// Whole, or going along the board's diagonal. What is off the board goes with the corner it is nearest.
private struct EndingMask: View {
    let edge: (from: Double, to: Double)?
    let board: CGRect

    var body: some View {
        GeometryReader { proxy in
            if let edge {
                let at = { (t: Double) in
                    UnitPoint(
                        x: (board.minX + board.width * t) / max(1, proxy.size.width),
                        y: (board.minY + board.height * t) / max(1, proxy.size.height))
                }
                LinearGradient(colors: [.clear, .black], startPoint: at(edge.from), endPoint: at(edge.to))
            } else {
                Color.black
            }
        }
    }
}
