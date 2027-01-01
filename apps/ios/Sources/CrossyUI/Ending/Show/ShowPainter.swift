// What a show has on the board, one thing at a time, in the room's own letters and colors (vectors/stage/README.md,
// "What is painted, in order"). Made ready for one ground before the show begins, away from the main thread: every
// letter, number and prop as an outline, so that no moment sets type. Everything is in module units, down from the
// grid's corner. The twin of apps/web/src/art/ending/stageInk.ts.

import CoreGraphics
import CrossyBoards
import CrossyDesign
import CrossyProtocol
import CrossyStage
import Foundation

final class ShowPainter: @unchecked Sendable {
    // @unchecked: nothing changes once it is made but `drawn`, which has a lock.

    let stage: Stage
    let puzzle: GridPuzzle
    let ground: GridGround
    private let squares: DrawnSquares
    /// Each about the middle of its letter at rest.
    private let letters: [Int: CGPath]
    private let values: [Int: String]
    /// Each about the corner of its square.
    private let numbers: [Int: CGPath]
    private struct Cut: Hashable {
        let value: String
        let face: StageFace
    }
    private let cuts: [Cut: CGPath]
    private let props: [[CGPath]]
    private let isDay: Bool

    private static let unit = GridModule.unit
    private static let middle = GridModule.unit / 2
    /// How far under the middle of its square a letter stands at rest.
    private static let low = RebusFace.centreY - GridModule.unit / 2

    private static let eye = "#f1ede2"
    private static let pupil = "#141317"
    private static let rim = "#9a9dc0"
    private static let night = "#0b0d1a"
    private static let darkest = 0.84
    private static let roundest = 0.2

    init(_ part: ShowPart, on ground: GridGround) {
        (stage, puzzle, values, self.ground) = (part.stage, part.puzzle, part.letters, ground)
        let (puzzle, values) = (part.puzzle, part.letters)
        squares = DrawnSquares(puzzle)
        isDay = ground.isLight
        var set: [String: CGPath] = [:]
        for value in Set(values.values) {
            var centred = CGAffineTransform(translationX: -Self.middle, y: -RebusFace.centreY)
            let path = PictureRims.letter(value, weight: ground.glyphWeight)
            set[value] = path.copy(using: &centred) ?? path
        }
        letters = values.compactMapValues { set[$0] }
        numbers = puzzle.numbers.mapValues { number in
            let middle = GridModule.capCenterY(baseline: GridModule.numberBaseline, fontSize: GridModule.numberFontSize)
            var place = CGAffineTransform(translationX: GridModule.numberLeading, y: middle)
            let path = PictureRims.outline(
                .init(text: "\(number)", size: GridModule.numberFontSize, weight: 600, isCentred: false))
            return path.copy(using: &place) ?? path
        }
        var cuts: [Cut: CGPath] = [:]
        if part.show.events.contains(where: { ($0.paper ?? 0) > 0 }) {
            for value in set.keys {
                for face in StageFace.allCases {
                    cuts[Cut(value: value, face: face)] = ShowFaces.outline(value, face)
                }
            }
        }
        self.cuts = cuts
        props = part.show.props.map { $0.shapes.map { ReadDrawing.path($0.path) } }
    }

    func moment(at ms: Double) -> ShowMoment {
        ShowMoment(stage.scene(at: ms), on: puzzle, isDay: isDay)
    }

    // MARK: - The board at rest

    private let lock = NSLock()
    private var drawn: (camera: GridCamera, scale: CGFloat, image: CGImage, frame: CGRect)?

    /// The board as it was solved, point for point as it lies on the screen, and where that is. Drawn once for a place.
    func picture(_ camera: GridCamera, _ scale: CGFloat) -> (image: CGImage, frame: CGRect)? {
        lock.withLock {
            if let drawn, drawn.camera == camera, drawn.scale == scale { return (drawn.image, drawn.frame) }
            // A little more than the board, whose frame is as much past its edge as a line is wide.
            let frame = CGRect(
                x: camera.offset.x, y: camera.offset.y, width: squares.bounds.width * camera.scale,
                height: squares.bounds.height * camera.scale
            ).insetBy(dx: -1, dy: -1).integral
            let (width, height) = (Int(frame.width * scale), Int(frame.height * scale))
            guard width > 0, height > 0,
                let canvas = PictureFile.drawn(width: width, height: height, draw: { context in
                    context.translateBy(x: 0, y: CGFloat(height))
                    context.scaleBy(x: scale, y: -scale)
                    context.translateBy(x: camera.offset.x - frame.minX, y: camera.offset.y - frame.minY)
                    context.scaleBy(x: camera.scale, y: camera.scale)
                    drawBoard(context)
                }), let image = canvas.makeImage()
            else { return nil }
            drawn = (camera, scale, image, frame)
            return (image, frame)
        }
    }

    /// As the room draws a plain one, in its order.
    private func drawBoard(_ context: CGContext) {
        let tokens = ground.board
        fill(context, CGPath(rect: squares.bounds, transform: nil), tokens.block.solid())
        fill(context, squares.open, tokens.cell.solid())
        let lattice = CGMutablePath()
        let (wide, high) = (squares.bounds.width, squares.bounds.height)
        for col in 0...puzzle.cols {
            let x = CGFloat(col) * Self.unit
            lattice.addLines(between: [CGPoint(x: x, y: 0), CGPoint(x: x, y: high)])
        }
        for row in 0...puzzle.rows {
            let y = CGFloat(row) * Self.unit
            lattice.addLines(between: [CGPoint(x: 0, y: y), CGPoint(x: wide, y: y)])
        }
        stroke(context, lattice, tokens.gridLine.solid(), GridModule.hairline)
        for cell in 0..<puzzle.cellCount where !puzzle.blocks.contains(cell) {
            inSquare(context, cell) {
                printed(context, cell, counts: 1)
                guard let letter = letters[cell] else { return }
                context.translateBy(x: Self.middle, y: RebusFace.centreY)
                fill(context, letter, ground.tokens.ink.solid())
            }
        }
        let half = GridModule.frameStroke / 2
        stroke(
            context, CGPath(rect: squares.bounds.insetBy(dx: half, dy: half), transform: nil), tokens.gridLine.solid(),
            GridModule.frameStroke)
    }

    // MARK: - What has changed, the lowest first

    /// The squares that are not as the board has them, each whole.
    func drawFloor(_ context: CGContext, _ floor: [ShowMoment.Square]) {
        for square in floor {
            bare(context, square)
            if let one = square.who { paint(context, one) }
        }
    }

    /// What is in no square.
    func drawOver(_ context: CGContext, _ over: [StagePainted]) {
        for one in over { paint(context, one) }
    }

    private func paint(_ context: CGContext, _ one: StagePainted) {
        defer {
            // One that is only itself lies under the board's lines, as it does at rest.
            if case .square(_, round: 0, _) = one.what { lines(context, one.n) }
        }
        context.saveGState()
        defer { context.restoreGState() }
        switch one.what {
        case .dark(let torch): return dark(context, one.see, torch)
        case .letter(_, let ink, let paper):
            stand(context, one.at, 1)
            letter(context, one, (isDay ? ink.day : ink.night).map { ShapePainter.color($0) }, paper)
        case .square(let color, let round, let eyes):
            stand(context, one.at, Self.unit)
            square(context, one.see, color, round, eyes)
        case .prop(let shapes):
            stand(context, one.at, Self.unit)
            context.setAlpha(one.see)
            context.setLineCap(.round)
            context.setLineJoin(.round)
            for (shape, path) in zip(shapes, props[one.n]) {
                let color = ShapePainter.color(shape.color)
                if let line = shape.line { stroke(context, path, color, line) } else { fill(context, path, color) }
            }
        }
    }

    /// To where a thing is, `per` module units to one of its own.
    private func stand(_ context: CGContext, _ at: StagePose, _ per: CGFloat) {
        context.translateBy(x: at.x * Self.unit, y: at.y * Self.unit)
        if at.turn != 0 { context.rotate(by: at.turn * .pi / 180) }
        context.scaleBy(x: at.size * per, y: at.size * per)
    }

    /// A square as the board has it, and nobody on it.
    private func bare(_ context: CGContext, _ square: ShowMoment.Square) {
        context.setFillColor(square.paper.map { ShapePainter.color($0) } ?? ground.board.cell.solid())
        context.fill(GridModule.cellRect(square.cell, cols: puzzle.cols))
        inSquare(context, square.cell) { printed(context, square.cell, counts: square.counts) }
        lines(context, square.cell)
    }

    private func inSquare(_ context: CGContext, _ cell: Int, _ draw: () -> Void) {
        let corner = GridModule.cellOrigin(cell, cols: puzzle.cols)
        context.saveGState()
        context.translateBy(x: corner.x, y: corner.y)
        draw()
        context.restoreGState()
    }

    /// What is printed on a square whoever stands on it, about its corner.
    private func printed(_ context: CGContext, _ cell: Int, counts: Double) {
        let (r, ink) = (GridModule.circleRadius, ground.board.number)
        let ring = CGRect(x: Self.middle - r, y: Self.middle - r, width: 2 * r, height: 2 * r)
        if puzzle.shadedCircles.contains(cell) {
            context.setFillColor(ink.solid(GridModule.shadeAlpha))
            context.fillEllipse(in: ring)
        } else if puzzle.circles.contains(cell) {
            context.setStrokeColor(ink.solid())
            context.setLineWidth(GridModule.circleStroke)
            context.strokeEllipse(in: ring)
        }
        if let number = numbers[cell] { fill(context, number, ink.solid(counts)) }
    }

    /// The lines round a square, and as much of the board's frame as stands over it.
    private func lines(_ context: CGContext, _ cell: Int) {
        let square = GridModule.cellRect(cell, cols: puzzle.cols)
        let (row, col, frame) = (cell / puzzle.cols, cell % puzzle.cols, GridModule.frameStroke)
        let line = ground.board.gridLine.solid()
        context.setStrokeColor(line)
        context.stroke(square, width: GridModule.hairline)
        context.setFillColor(line)
        func side(_ isThere: Bool, _ cut: CGRect) { if isThere { context.fill(cut) } }
        side(row == 0, square.divided(atDistance: frame, from: .minYEdge).slice)
        side(row == puzzle.rows - 1, square.divided(atDistance: frame, from: .maxYEdge).slice)
        side(col == 0, square.divided(atDistance: frame, from: .minXEdge).slice)
        side(col == puzzle.cols - 1, square.divided(atDistance: frame, from: .maxXEdge).slice)
    }

    /// In module units, about its own middle.
    private func letter(_ context: CGContext, _ one: StagePainted, _ ink: CGColor?, _ paper: StageScrap?) {
        let ink = ink ?? ground.tokens.ink.solid()
        guard let paper else {
            guard let path = letters[one.n] else { return }
            let away = ShowMoment.away(one.at, from: ShowMoment.middle(one.n, puzzle))
            context.translateBy(x: 0, y: Self.low * (1 - away))
            context.setAlpha(one.see)
            return fill(context, path, ink)
        }
        let scrap = CGMutablePath()
        scrap.addLines(between: paper.corners.map { CGPoint(x: $0.x * Self.unit, y: $0.y * Self.unit) })
        scrap.closeSubpath()
        // It lies on the board and does not belong to it.
        var off = CGAffineTransform(translationX: 0.9, y: 1.6)
        fill(context, scrap.copy(using: &off) ?? scrap, CGColor(gray: 0, alpha: 0.22 * one.see))
        context.setAlpha(one.see)
        fill(context, scrap, ShapePainter.color(paper.color))
        if let value = values[one.n], let path = cuts[Cut(value: value, face: paper.face)] { fill(context, path, ink) }
    }

    /// A black square, in squares. One that is only itself is as the board has it.
    private func square(
        _ context: CGContext, _ see: Double, _ color: String?, _ round: Double, _ eyes: StageEyes?
    ) {
        let up = round / Self.roundest
        let side = CGRect(x: -0.5, y: -0.5, width: 1, height: 1)
        let body = round > 0
            ? CGPath(roundedRect: side, cornerWidth: round, cornerHeight: round, transform: nil)
            : CGPath(rect: side, transform: nil)
        if up > 0 {
            var off = CGAffineTransform(translationX: 0.04, y: 0.08)
            fill(context, body.copy(using: &off) ?? body, CGColor(gray: 0, alpha: 0.3 * up * see))
        }
        context.setAlpha(see)
        fill(context, body, color.map { ShapePainter.color($0) } ?? ground.board.block.solid())
        guard let eyes else { return }
        stroke(context, body, ShapePainter.color(Self.rim, 0.7 * up), 0.03)
        for x in [-0.22, 0.22] {
            context.saveGState()
            context.translateBy(x: x, y: -0.05)
            context.scaleBy(x: eyes.wide, y: max(0.01, eyes.open))
            disc(context, 0, 0, 0.2, Self.eye)
            disc(context, eyes.look.x * 0.085, eyes.look.y * 0.085, 0.105, Self.pupil)
            context.restoreGState()
        }
    }

    /// Over the whole board, with a round hole where a torch shines.
    private func dark(_ context: CGContext, _ see: Double, _ torch: StageEvent.Torch?) {
        let all = squares.bounds.insetBy(dx: -0.05 * Self.unit, dy: -0.05 * Self.unit)
        let most = ShapePainter.color(Self.night, Self.darkest * see)
        guard let torch else {
            context.setFillColor(most)
            return context.fill(all)
        }
        let clear = ShapePainter.color(Self.night, 0)
        guard let hole = CGGradient(
            colorsSpace: CGColorSpace(name: CGColorSpace.sRGB), colors: [clear, clear, most] as CFArray,
            locations: [0, 0.7, 1])
        else { return }
        context.clip(to: all)
        let middle = CGPoint(x: torch.at.x * Self.unit, y: torch.at.y * Self.unit)
        context.drawRadialGradient(
            hole, startCenter: middle, startRadius: 0, endCenter: middle, endRadius: torch.wide * Self.unit,
            options: .drawsAfterEndLocation)
    }

    // MARK: - On the canvas

    private func disc(_ context: CGContext, _ x: Double, _ y: Double, _ r: Double, _ color: String) {
        context.setFillColor(ShapePainter.color(color))
        context.fillEllipse(in: CGRect(x: x - r, y: y - r, width: 2 * r, height: 2 * r))
    }
    private func fill(_ context: CGContext, _ path: CGPath, _ color: CGColor) {
        guard !path.isEmpty else { return }
        context.addPath(path)
        context.setFillColor(color)
        context.fillPath()
    }
    private func stroke(_ context: CGContext, _ path: CGPath, _ color: CGColor, _ width: CGFloat) {
        context.addPath(path)
        context.setStrokeColor(color)
        context.setLineWidth(width)
        context.strokePath()
    }
}

extension GridGround {
    /// Letters are dark on this paper, as the website tells day from night.
    fileprivate var isLight: Bool {
        let cell = board.cell
        return 0.3 * cell.unitRed + 0.59 * cell.unitGreen + 0.11 * cell.unitBlue > 0.5
    }
}
