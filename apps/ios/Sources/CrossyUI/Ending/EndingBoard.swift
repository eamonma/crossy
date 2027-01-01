// The board's own lines, numbers and letters as an ending is drawn between them: as outlines, found once, so that a
// frame of it sets no type. Some of its letters a strip does something to (PROTOCOL.md section 12, "A strip of
// boards"): one that shines is lit from behind, as paper over a lamp, and stands in the middle of its square; one that
// leaves sinks into it. The twin of apps/web/src/art/ending/letters.ts.

import CoreGraphics
import CrossyBoards
import CrossyDesign
import SwiftUI

struct EndingBoard: @unchecked Sendable {
    let puzzle: GridPuzzle
    let ground: GridGround
    private let lines: CGPath
    private let numbers: CGPath
    private let circles: CGPath
    private let shades: CGPath
    /// Each letter about the corner of its own square.
    private let letters: [Int: CGPath]
    /// Those that nothing is ever done to, where they stand.
    private let rest: CGPath
    private let moving: Set<Int>

    /// `moving` are the squares whose letters leave or shine at some time.
    init(_ puzzle: GridPuzzle, letters: [Int: String], moving: Set<Int>, on ground: GridGround) {
        self.puzzle = puzzle
        self.ground = ground
        self.moving = moving
        let squares = PictureSquares(puzzle)
        lines = squares.lines.cgPath
        numbers = squares.numbers.cgPath
        func rings(_ cells: Set<Int>) -> CGPath {
            let path = CGMutablePath()
            for cell in cells where !puzzle.blocks.contains(cell) {
                let corner = GridModule.cellOrigin(cell, cols: puzzle.cols)
                let (middle, r) = (GridModule.unit / 2, GridModule.circleRadius)
                path.addEllipse(
                    in: CGRect(x: corner.x + middle - r, y: corner.y + middle - r, width: 2 * r, height: 2 * r))
            }
            return path
        }
        (circles, shades) = (rings(puzzle.circles.subtracting(puzzle.shadedCircles)), rings(puzzle.shadedCircles))
        self.letters = letters.mapValues { PictureRims.letter($0, weight: ground.glyphWeight) }
        let rest = CGMutablePath()
        for (cell, path) in self.letters where !moving.contains(cell) {
            let corner = GridModule.cellOrigin(cell, cols: puzzle.cols)
            rest.addPath(path, transform: CGAffineTransform(translationX: corner.x, y: corner.y))
        }
        self.rest = rest
    }

    /// How much is left of the lines, the numbers and the letters in the dark.
    private static func inDark(_ dark: Double) -> Double { 1 - 0.78 * dark }

    /// The lamp, by day and by night alike: paper where it is brightest, and the gold of the brand at its edge.
    private static let lamp = (heart: "#fff3cf", paper: "#ffdc8c", edge: "#f2ac45", ink: "#2a1c04")
    /// From where a letter stands, under its number, to the middle of its square.
    private static let toMiddle = -5.6
    private static let unit = GridModule.unit
    private static let middle = GridModule.unit / 2

    /// Under the lines: the light that falls round a letter that shines, farther when the board is dark.
    func light(_ context: CGContext, _ moment: BoardMoment) {
        guard !moment.lit.isEmpty else { return }
        let far = Self.unit * (1.5 + 0.9 * moment.dark)
        context.saveGState()
        defer { context.restoreGState() }
        // On the squares alone: a phone's page is right beside them, and is no part of the board.
        context.clip(to: CGRect(origin: .zero, size: GridCamera.boardSize(rows: puzzle.rows, cols: puzzle.cols)))
        for one in moment.lit {
            let see = one.p * (0.34 + 0.3 * moment.dark)
            inSquare(context, one.cell) {
                Self.glow(
                    context, [("#ffb048", see, 0), ("#ff9e3c", see * 0.3, 0.45), ("#ff9e3c", 0, 1)],
                    from: Self.unit * 0.3, to: far)
            }
        }
    }

    /// The lines, the numbers and the letters, and those of its letters that leave or shine.
    /// Over a picture what is written stands on a rim of the square's own color; over a strip each square holds back
    /// what its letter needs.
    func written(_ context: CGContext, _ moment: BoardMoment, rims: Bool = false) {
        let seen = Self.inDark(moment.dark)
        let (board, ink) = (ground.board, ground.tokens.ink)
        if rims {
            context.saveGState()
            context.setLineJoin(.round)
            stroke(context, numbers, board.cell.solid(), PictureRims.numbers.lineWidth)
            stroke(context, rest, board.cell.solid(), PictureRims.letters.lineWidth)
            context.restoreGState()
        }
        fill(context, shades, board.number.solid(GridModule.shadeAlpha * seen))
        stroke(context, lines, board.gridLine.solid(seen), GridModule.hairline)
        stroke(context, circles, board.number.solid(seen), GridModule.circleStroke)
        fill(context, numbers, board.number.solid(seen))
        fill(context, rest, ink.solid(seen))
        let shines = Set(moment.lit.map(\.cell))
        let gone = moment.gone.reduce(into: [Int: Double]()) { $0[$1.cell] = $1.p }
        for (cell, letter) in letters where !shines.contains(cell) && moving.contains(cell) {
            leaving(context, cell, letter, gone[cell] ?? 0, ink.solid(), seen)
        }
        for one in moment.lit { shining(context, one, ink.solid(), seen) }
        let all = CGRect(origin: .zero, size: GridCamera.boardSize(rows: puzzle.rows, cols: puzzle.cols))
        stroke(
            context, CGPath(rect: all.insetBy(dx: GridModule.frameStroke / 2, dy: GridModule.frameStroke / 2), transform: nil),
            board.gridLine.solid(seen), GridModule.frameStroke)
    }

    private func leaving(
        _ context: CGContext, _ cell: Int, _ letter: CGPath, _ p: Double, _ ink: CGColor, _ seen: Double
    ) {
        guard p < 1 else { return }
        inSquare(context, cell) {
            context.setAlpha(seen * (1 - p * p))
            context.translateBy(x: Self.middle, y: Self.middle + 3 * p)
            // Each turns a little as it goes, and no two that touch turn alike.
            context.rotate(by: (cell.isMultiple(of: 2) ? 1 : -1) * p / 2)
            context.scaleBy(x: 1 - 0.8 * p, y: 1 - 0.8 * p)
            context.translateBy(x: -Self.middle, y: -Self.middle)
            fill(context, letter, ink)
        }
    }

    private func shining(_ context: CGContext, _ one: SquareAt, _ ink: CGColor, _ seen: Double) {
        let letter = letters[one.cell]
        let light = min(1, 1.6 * one.p)
        inSquare(context, one.cell) {
            if light < 1, let letter {
                context.setAlpha(seen)
                fill(context, letter, ink)
            }
            context.setAlpha(light)
            context.beginTransparencyLayer(auxiliaryInfo: nil)
            // Inside the lines, which stay.
            context.saveGState()
            context.clip(to: CGRect(x: 0.3, y: 0.3, width: Self.unit - 0.6, height: Self.unit - 0.6))
            Self.glow(
                context, [(Self.lamp.heart, 1, 0), (Self.lamp.paper, 1, 0.5), (Self.lamp.edge, 1, 1)], from: 2, to: 26)
            context.restoreGState()
            context.translateBy(x: 0, y: Self.toMiddle * one.p)
            if let letter { fill(context, letter, ShapePainter.color(Self.lamp.ink)) }
            context.endTransparencyLayer()
        }
    }

    // MARK: - On the canvas

    private func inSquare(_ context: CGContext, _ cell: Int, _ draw: () -> Void) {
        let corner = GridModule.cellOrigin(cell, cols: puzzle.cols)
        context.saveGState()
        context.translateBy(x: corner.x, y: corner.y)
        draw()
        context.restoreGState()
    }
    private func fill(_ context: CGContext, _ path: CGPath, _ color: CGColor) {
        guard !path.isEmpty else { return }
        context.addPath(path)
        context.setFillColor(color)
        context.fillPath()
    }
    private func stroke(_ context: CGContext, _ path: CGPath, _ color: CGColor, _ width: CGFloat) {
        guard !path.isEmpty else { return }
        context.addPath(path)
        context.setStrokeColor(color)
        context.setLineWidth(width)
        context.strokePath()
    }
    private static func glow(
        _ context: CGContext, _ stops: [(hex: String, see: Double, at: CGFloat)], from: CGFloat, to: CGFloat
    ) {
        let colors = stops.map { ShapePainter.color($0.hex, $0.see) } as CFArray
        guard let gradient = CGGradient(
            colorsSpace: CGColorSpace(name: CGColorSpace.sRGB), colors: colors, locations: stops.map(\.at))
        else { return }
        let middle = CGPoint(x: middle, y: middle)
        context.drawRadialGradient(
            gradient, startCenter: middle, startRadius: from, endCenter: middle, endRadius: to,
            options: .drawsBeforeStartLocation)
    }
}
