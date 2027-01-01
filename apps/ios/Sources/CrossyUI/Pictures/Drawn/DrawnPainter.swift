// A dressed board at one moment (PROTOCOL.md section 12, "A strip of boards"). What it paints, from the lowest up: the
// bare squares, the things, what the letters need between them and the things, the dark, and the things that lie over
// it. What lies over the letters is painted by itself (`over`), since lines, numbers and letters are the board's own and
// stand between the two. Everything is in module units, down from the grid's corner. The twin of
// apps/web/src/art/drawn/board.ts.

import CoreGraphics
import CrossyBoards
import CrossyDesign
import CrossyProtocol

/// A thing of a board: what it is drawn by, and where it may be seen.
struct DrawnThing: @unchecked Sendable {
    enum Body {
        case drawing(ReadDrawing)
        /// Immutable, as a drawing is.
        case image(CGImage)
    }

    let id: String
    let body: Body
    var on: BoardSquaresKept?
    var over: StripThing.Over?

    /// Anything that can come under a letter.
    var comesUnder: Bool { over == nil && on != .black }
}

/// The squares of a grid as paths, found once.
struct DrawnSquares: @unchecked Sendable {
    let puzzle: GridPuzzle
    let open: CGPath
    let black: CGPath
    var grid: BoardGrid { BoardGrid(cols: puzzle.cols, rows: puzzle.rows) }
    var bounds: CGRect {
        CGRect(origin: .zero, size: GridCamera.boardSize(rows: puzzle.rows, cols: puzzle.cols))
    }

    init(_ puzzle: GridPuzzle) {
        self.puzzle = puzzle
        func path(black: Bool) -> CGPath {
            let path = CGMutablePath()
            for cell in 0..<puzzle.cellCount where puzzle.blocks.contains(cell) == black {
                path.addRect(GridModule.cellRect(cell, cols: puzzle.cols))
            }
            return path
        }
        (open, black) = (path(black: false), path(black: true))
    }

    func path(_ on: BoardSquaresKept) -> CGPath { on == .open ? open : black }
}

extension ArtFrame {
    /// In module units.
    var rect: CGRect {
        let unit = Double(GridModule.unit)
        return CGRect(x: x * unit, y: y * unit, width: w * unit, height: h * unit)
    }
    /// Whether any of it is on the grid.
    func isOn(_ puzzle: GridPuzzle) -> Bool {
        x < Double(puzzle.cols) && y < Double(puzzle.rows) && x + w > 0 && y + h > 0
    }
}

extension RGBColor {
    func solid(_ alpha: Double = 1) -> CGColor {
        CGColor(srgbRed: unitRed, green: unitGreen, blue: unitBlue, alpha: alpha)
    }
}

extension GridGround {
    /// A drawing has colors for a board whose letters are lighter than its squares.
    func colors(_ colors: BoardColors?) -> [String] {
        let isNight = tokens.ink.relativeLuminance > board.cell.relativeLuminance
        return (isNight ? colors?.night : colors?.day) ?? []
    }
}

struct DrawnPainter: Sendable {
    let squares: DrawnSquares
    let things: [DrawnThing]

    /// The board's own night, over all of it: not black, so that what is in the dark is still there.
    private static let dark = RGBColor(0x0D0C18)
    private static let darkest = 0.93

    /// All that is under the lines and the letters. `veil` is how much of each open square's own color the letters need
    /// over what is under them, and `past` how solid what passes the grid is.
    func under(_ context: CGContext, _ moment: BoardMoment, _ ground: GridGround, veil: [Float]?, past: Double = 1) {
        bare(context, moment, ground)
        if let veil, moment.dark < 1 { self.veil(context, ground, veil, 1 - moment.dark) }
        if moment.dark > 0 {
            // Only where something is: what is past the grid goes dark with the rest.
            context.saveGState()
            context.setBlendMode(.sourceAtop)
            context.setFillColor(Self.dark.solid(Self.darkest * moment.dark))
            context.fill(reached(moment))
            context.restoreGState()
        }
        lay(context, moment, ground, over: .dark)
        fadePast(context, moment, past)
    }

    /// What lies over the letters.
    func over(_ context: CGContext, _ moment: BoardMoment, _ ground: GridGround, past: Double = 1) {
        lay(context, moment, ground, over: .letters)
        fadePast(context, moment, past)
    }

    /// The bare squares and the things on them, for whoever measures them.
    func bare(_ context: CGContext, _ moment: BoardMoment, _ ground: GridGround) {
        for (on, color) in [(BoardSquaresKept.open, ground.board.cell), (.black, ground.board.block)] {
            context.addPath(squares.path(on))
            context.setFillColor(color.solid())
            context.fillPath()
        }
        lay(context, moment, ground, over: nil)
    }

    /// The grid, and as far as anything passes it.
    private func reached(_ moment: BoardMoment) -> CGRect {
        moment.things.reduce(squares.bounds) { $0.union($1.frame.rect) }
    }

    private func veil(_ context: CGContext, _ ground: GridGround, _ veil: [Float], _ share: Double) {
        let cols = squares.puzzle.cols
        for (cell, much) in veil.enumerated() where much > 0 {
            context.setFillColor(ground.board.cell.solid(min(1, Double(much) * share)))
            context.fill(GridModule.cellRect(cell, cols: cols))
        }
    }

    /// What is past the grid, fainter: for a board that is at its place and has no room for it.
    private func fadePast(_ context: CGContext, _ moment: BoardMoment, _ see: Double) {
        guard see < 1 else { return }
        let (all, grid) = (reached(moment).insetBy(dx: -1, dy: -1), squares.bounds)
        context.saveGState()
        context.setBlendMode(.destinationOut)
        context.setFillColor(CGColor(srgbRed: 0, green: 0, blue: 0, alpha: 1 - max(0, see)))
        context.fill([
            CGRect(x: all.minX, y: all.minY, width: all.width, height: -all.minY),
            CGRect(x: all.minX, y: grid.maxY, width: all.width, height: all.maxY - grid.maxY),
            CGRect(x: all.minX, y: 0, width: -all.minX, height: grid.height),
            CGRect(x: grid.maxX, y: 0, width: all.maxX - grid.maxX, height: grid.height),
        ])
        context.restoreGState()
    }

    private func lay(_ context: CGContext, _ moment: BoardMoment, _ ground: GridGround, over: StripThing.Over?) {
        for thing in things where thing.over == over {
            for at in moment.things where at.id == thing.id { lay(context, thing, at, ground) }
        }
    }

    private func lay(_ context: CGContext, _ thing: DrawnThing, _ at: ThingAt, _ ground: GridGround) {
        let opens = at.way != .once && at.shown < 1
        let solid = min(1, at.strength * (opens ? 1 : squares.grid.square(0, 0, .once, at.shown)))
        guard solid > 0 else { return }
        let frame = at.frame.rect
        context.saveGState()
        defer { context.restoreGState() }
        if let on = thing.on {
            context.addPath(squares.path(on))
            context.clip()
        }
        if opens {
            context.addPath(windows(at))
            context.clip()
        }
        // Solid or not, it is one picture.
        if solid < 1 {
            context.setAlpha(solid)
            context.beginTransparencyLayer(in: frame, auxiliaryInfo: nil)
        }
        switch thing.body {
        case .drawing(let drawing):
            ShapePainter.paint(drawing, at: at.state, in: ground.colors(at.colors), on: frame, context)
        case .image(let image):
            context.lay(image, in: frame)
        }
        if solid < 1 { context.endTransparencyLayer() }
    }

    /// What comes over the squares: each is a window on it, open from its middle.
    private func windows(_ at: ThingAt) -> CGPath {
        let (path, unit, frame) = (CGMutablePath(), GridModule.unit, at.frame)
        for row in Int(frame.y.rounded(.down))..<Int((frame.y + frame.h).rounded(.up)) {
            for column in Int(frame.x.rounded(.down))..<Int((frame.x + frame.w).rounded(.up)) {
                let s = squares.grid.square(column, row, at.way, at.shown)
                guard s > 0 else { continue }
                let inset = (1 - s) * unit / 2
                path.addRect(
                    CGRect(x: CGFloat(column) * unit, y: CGFloat(row) * unit, width: unit, height: unit)
                        .insetBy(dx: inset, dy: inset))
            }
        }
        return path
    }
}

extension CGContext {
    /// An image's own axis points up, and a board's down.
    func lay(_ image: CGImage, in frame: CGRect) {
        saveGState()
        translateBy(x: frame.minX, y: frame.maxY)
        scaleBy(x: 1, y: -1)
        interpolationQuality = .high
        draw(image, in: CGRect(origin: .zero, size: frame.size))
        restoreGState()
    }
}

/// A canvas of whole points to a square, for a board that is drawn once or measured.
enum DrawnCanvas {
    /// `region` is in module units and `points` are to a square. The canvas draws in module units, down from the
    /// grid's corner.
    static func make(_ region: CGRect, points: Int) -> CGContext? {
        let scale = CGFloat(points) / GridModule.unit
        let (width, height) = (Int((region.width * scale).rounded()), Int((region.height * scale).rounded()))
        return PictureFile.drawn(width: max(1, width), height: max(1, height)) { context in
            context.translateBy(x: 0, y: CGFloat(height))
            context.scaleBy(x: scale, y: -scale)
            context.translateBy(x: -region.minX, y: -region.minY)
        }
    }
}
