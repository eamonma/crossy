// Shapes onto a canvas: the whole of what this app knows of how a drawing is drawn (vectors/boards/README.md, "A
// drawing"). It is handed what CrossyBoards says is painted, and knows no look by name. The twin of
// apps/web/src/art/drawn/paint.ts.

import CoreGraphics
import CrossyBoards
import CrossyProtocol

/// A drawing with its paths read, once.
struct ReadDrawing: @unchecked Sendable {
    let drawing: BoardDrawing
    /// Immutable, which is what makes this safe to hand about.
    let paths: [CGPath]

    init(_ drawing: BoardDrawing) {
        self.drawing = drawing
        paths = drawing.paths.map(Self.path)
    }

    private init(_ drawing: BoardDrawing, paths: [CGPath]) {
        self.drawing = drawing
        self.paths = paths
    }

    /// The same with some of its marks.
    func with(_ marks: [BoardMark]) -> ReadDrawing {
        ReadDrawing(BoardDrawing(box: drawing.box, paths: drawing.paths, marks: marks), paths: paths)
    }

    static func path(_ text: String) -> CGPath {
        let path = CGMutablePath()
        for word in BoardPath.words(of: text) ?? [] {
            let points = stride(from: 0, to: word.numbers.count, by: 2).map {
                CGPoint(x: word.numbers[$0], y: word.numbers[$0 + 1])
            }
            switch word.letter {
            case "M": path.move(to: points[0])
            case "L": path.addLine(to: points[0])
            case "Q": path.addQuadCurve(to: points[1], control: points[0])
            case "C": path.addCurve(to: points[2], control1: points[0], control2: points[1])
            default: path.closeSubpath()
            }
        }
        return path
    }
}

enum ShapePainter {
    /// A drawing at one point of its way, laid on `frame`. What passes its box is not drawn. The canvas is left as it
    /// was found.
    static func paint(
        _ read: ReadDrawing, at state: Double, in colors: [String], on frame: CGRect, _ context: CGContext
    ) {
        let box = read.drawing.box
        let shapes = read.drawing.shapes(at: state, in: colors)
        guard !shapes.isEmpty else { return }
        context.saveGState()
        defer { context.restoreGState() }
        context.translateBy(x: frame.minX, y: frame.minY)
        context.scaleBy(x: frame.width / box.w, y: frame.height / box.h)
        context.translateBy(x: -box.x, y: -box.y)
        context.clip(to: CGRect(x: box.x, y: box.y, width: box.w, height: box.h))
        context.setLineJoin(.round)
        // Marks that are cut alike come one after another, so the cut is made once for all of them.
        var cuts: [BoardShape.Cut] = []
        for shape in shapes {
            if shape.inside != cuts {
                if !cuts.isEmpty { context.restoreGState() }
                if !shape.inside.isEmpty { context.saveGState() }
                for cut in shape.inside {
                    var m = cut.m.transform
                    context.addPath(read.paths[cut.path].copy(using: &m) ?? read.paths[cut.path])
                    context.clip()
                }
                cuts = shape.inside
            }
            context.saveGState()
            context.concatenate(shape.m.transform)
            switch shape.ink {
            case .path(let path):
                context.setFillColor(color(shape.color, shape.see))
                context.addPath(read.paths[path])
                context.fillPath()
            case .line(let path, let width, let cut):
                context.setStrokeColor(color(shape.color, shape.see))
                context.setLineWidth(width)
                context.setLineCap(cut ? .butt : .round)
                context.addPath(read.paths[path])
                context.strokePath()
            case .glow(let far): glow(shape, far, context)
            }
            context.restoreGState()
        }
        if !cuts.isEmpty { context.restoreGState() }
    }

    /// Soft light from a middle: whole there, 0.4 of that at 0.35 of the way out, and nothing at its edge.
    private static func glow(_ shape: BoardShape, _ far: Double, _ context: CGContext) {
        let colors = [1, 0.4, 0].map { color(shape.color, shape.see * $0) }
        guard let gradient = CGGradient(colorsSpace: space, colors: colors as CFArray, locations: [0, 0.35, 1]) else {
            return
        }
        context.drawRadialGradient(
            gradient, startCenter: .zero, startRadius: 0, endCenter: .zero, endRadius: far, options: [])
    }

    private static let space = CGColorSpace(name: CGColorSpace.sRGB)
    static func color(_ hex: String, _ alpha: Double = 1) -> CGColor {
        let parts = channels(of: hex).map { CGFloat($0) / 255 }
        return CGColor(srgbRed: parts[0], green: parts[1], blue: parts[2], alpha: alpha)
    }
}

extension BoardMatrix {
    var transform: CGAffineTransform { CGAffineTransform(a: a, b: b, c: c, d: d, tx: e, ty: f) }
}
