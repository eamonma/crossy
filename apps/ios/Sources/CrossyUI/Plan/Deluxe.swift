// Deluxe's lettering and its square, from the web's own geometry (apps/web/src/plan/Deluxe.tsx). The letters are
// one pen's width, drawn with a circle and a straight line only. The square is a crossword's own: a circle in a
// square.

import CrossyCopy
import SwiftUI

/// The pen's line, in the web's 233 by 55. Bowls are 16 from their centre at y 34; stems stand on 55.
struct DeluxeLetters: Shape {
    static let size = CGSize(width: 233, height: 55)
    /// How wide the pen is: 10 for the letters.
    let pen: CGFloat
    /// Square for the line inside, which then leaves no thread of ink across a letter's end.
    var cap = CGLineCap.butt
    /// How much of the name has been written, 0 to 1.
    var written: CGFloat = 1

    var animatableData: CGFloat {
        get { written }
        set { written = newValue }
    }

    private static let line = Path { p in
        func arc(_ x: CGFloat, _ start: Double, _ sweep: Double) {
            p.addRelativeArc(
                center: CGPoint(x: x, y: 34), radius: 16, startAngle: .degrees(start), delta: .degrees(sweep))
        }
        func stem(_ x: CGFloat, _ top: CGFloat, _ foot: CGFloat) {
            p.move(to: CGPoint(x: x, y: top))
            p.addLine(to: CGPoint(x: x, y: foot))
        }
        func e(_ x: CGFloat) {
            p.move(to: CGPoint(x: x - 16, y: 34))
            p.addLine(to: CGPoint(x: x + 16, y: 34))
            arc(x, 0, -310)
        }
        // d
        p.move(to: CGPoint(x: 37, y: 34))
        arc(21, 0, -360)
        stem(37, 0, 55)
        e(68)
        // l
        stem(99, 0, 55)
        // u
        stem(114, 13, 34)
        arc(130, 180, -180)
        stem(146, 13, 55)
        // x
        p.move(to: CGPoint(x: 155, y: 18))
        arc(155, -90, 180)
        p.move(to: CGPoint(x: 187, y: 18))
        arc(187, -90, -180)
        e(212)
    }

    func path(in rect: CGRect) -> Path {
        let line = written < 1 ? Self.line.trimmedPath(from: 0, to: max(0, written)) : Self.line
        let scale = min(rect.width / Self.size.width, rect.height / Self.size.height)
        // The line grows and then the pen: a stroke that is scaled is cut off at its old edges.
        return line.applying(CGAffineTransform(translationX: rect.minX, y: rect.minY).scaledBy(x: scale, y: scale))
            .strokedPath(StrokeStyle(lineWidth: pen * scale, lineCap: cap))
            // One outline, or an edge that two strokes share is drawn twice and looks thicker there.
            .normalized(eoFill: false)
    }
}

/// The name, for large sizes: a thin line runs inside each letter, and what the letters stand on shows through
/// it. As wide as it is given room for. Spoken as the name.
struct DeluxeName: View {
    var written: CGFloat = 1

    var body: some View {
        ZStack {
            DeluxeLetters(pen: 10, written: written)
            DeluxeLetters(pen: 1.8, cap: .square, written: written).blendMode(.destinationOut)
        }
        .compositingGroup()
        .aspectRatio(DeluxeLetters.size, contentMode: .fit)
        .accessibilityElement()
        .accessibilityLabel(Text(verbatim: Copy.plan.name.deluxe))
    }
}

/// A place on Deluxe with nothing in it, in the web's 40 by 40: a ring round a dot.
struct DeluxeRing: Shape {
    func path(in rect: CGRect) -> Path {
        let unit = min(rect.width, rect.height) / 40
        func circle(_ radius: CGFloat) -> Path {
            Path(
                ellipseIn: CGRect(x: rect.midX, y: rect.midY, width: 0, height: 0)
                    .insetBy(dx: -radius * unit, dy: -radius * unit))
        }
        var path = circle(14.5).strokedPath(StrokeStyle(lineWidth: 7 * unit))
        path.addPath(circle(5))
        return path
    }
}
