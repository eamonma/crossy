// The swipe test pad (design/settings/UX.md, "Swipe sensitivity"). The classifier's
// accept regions are drawn at true size, in points, around wherever the finger lands:
// the clear center is the travel floor, the four shaded wedges are where a swipe counts
// (left and right: previous and next clue; up and down: switch direction; the pad
// assumes an Across clue), and the gaps between them are too diagonal. A trail follows
// the finger; on lift the wedge that counted lights, and a flick-assist rescue draws
// its predicted carry as a dashed line. The verdict itself is SwipePadVerdict, the real
// classifier under the real tuning; this view only draws the regions that classifier
// accepts and reports the drag the way the grid receives it (DragGesture's translation
// and predicted end translation).

import CrossyCopy
import SwiftUI

/// One swipe on the pad, in the pad's own points: where it went down, where the finger
/// is (or lifted), and the two translations the classifier judges.
struct SwipePadShot: Equatable {
    var origin: CGPoint
    var end: CGPoint
    var translation: CGSize
    var predicted: CGSize
}

@available(iOS 17.0, macOS 14.0, *)
struct SwipeTestPad: View {
    /// The preset whose regions are drawn.
    let tuning: SwipeTuning
    @Binding var shot: SwipePadShot?
    @Binding var live: Bool
    /// The lifted swipe's verdict under the drawn preset; nil while live or idle.
    let verdict: SwipePadVerdict?
    let accent: Color
    let g: SettingsGround

    static let height: CGFloat = 164
    /// Far enough that every wedge runs off the pad at any touch-down point.
    private static let reach: CGFloat = 700

    var body: some View {
        Canvas { context, size in
            draw(in: &context, size: size)
        }
        .frame(maxWidth: .infinity)
        .frame(height: Self.height)
        .background(RoundedRectangle(cornerRadius: 12, style: .continuous).fill(g.canvas))
        .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
        .contentShape(Rectangle())
        .gesture(
            DragGesture(minimumDistance: 0)
                .onChanged { value in
                    live = true
                    shot = SwipePadShot(
                        origin: value.startLocation, end: value.location,
                        translation: value.translation,
                        predicted: value.predictedEndTranslation)
                }
                .onEnded { value in
                    shot = SwipePadShot(
                        origin: value.startLocation, end: value.location,
                        translation: value.translation,
                        predicted: value.predictedEndTranslation)
                    live = false
                }
        )
        .accessibilityElement()
        .accessibilityLabel(Text(verbatim: Copy.settings.solving.swipe.padIdle))
    }

    private func draw(in context: inout GraphicsContext, size: CGSize) {
        let o = shot?.origin ?? CGPoint(x: size.width / 2, y: size.height / 2)
        let f = tuning.minimumTravel
        let r = tuning.dominanceRatio
        let lit: SwipePadVerdict.Wedge? = {
            if case .counts(_, let wedge) = verdict?.outcome { return wedge }
            return nil
        }()
        let shade = g.ground.isDark ? 0.10 : 0.07
        let L = Self.reach

        for wedge in SwipePadVerdict.Wedge.allCases {
            // The accept region of SwipeClassifier.classify: the dominant axis at least
            // the travel floor, and at least `ratio` times the other axis.
            let points: [CGPoint]
            switch wedge {
            case .right: points = [(f, -f / r), (L, -L / r), (L, L / r), (f, f / r)].map(pt)
            case .left: points = [(-f, -f / r), (-L, -L / r), (-L, L / r), (-f, f / r)].map(pt)
            case .up: points = [(-f / r, -f), (-L / r, -L), (L / r, -L), (f / r, -f)].map(pt)
            case .down: points = [(-f / r, f), (-L / r, L), (L / r, L), (f / r, f)].map(pt)
            }
            var path = Path()
            path.addLines(points.map { CGPoint(x: o.x + $0.x, y: o.y + $0.y) })
            path.closeSubpath()
            context.fill(path, with: .color(g.ink.opacity(wedge == lit ? 0.22 : shade)))
        }

        if let shot {
            if let carry = verdict?.carry, verdict?.flickRescued == true {
                var dash = Path()
                dash.move(to: shot.end)
                dash.addLine(to: CGPoint(x: o.x + carry.width, y: o.y + carry.height))
                context.stroke(
                    dash, with: .color(accent),
                    style: StrokeStyle(lineWidth: 2, lineCap: .round, dash: [5, 4]))
            }
            var trail = Path()
            trail.move(to: o)
            trail.addLine(to: shot.end)
            context.stroke(
                trail, with: .color(accent), style: StrokeStyle(lineWidth: 3, lineCap: .round))
            context.fill(
                Path(ellipseIn: CGRect(x: shot.end.x - 6, y: shot.end.y - 6, width: 12, height: 12)),
                with: .color(accent))
        }

        let ring = CGRect(x: o.x - 8, y: o.y - 8, width: 16, height: 16)
        context.fill(Path(ellipseIn: ring), with: .color(g.cell))
        context.stroke(
            Path(ellipseIn: ring.insetBy(dx: 1, dy: 1)),
            with: .color(shot == nil ? g.ink : accent), lineWidth: 2)
    }

    private func pt(_ xy: (CGFloat, CGFloat)) -> CGPoint {
        CGPoint(x: xy.0, y: xy.1)
    }
}
