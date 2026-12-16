// The camera sheet's window (CodeSheet): a dark pane on either ground (a camera is a window, not
// paper), the live scanner edge to edge, and one mark in its middle. The mark is a square of the
// board, open at rest: four corners that say where to hold the code. When a code is read or
// written the corners close into a whole square and the picture dims, so the sheet is seen to
// have what it needs: the closed square fills with ink, one of the board's black squares. An
// accepted code draws a check on it before the sheet leaves. A refused one opens the corners
// again.
//
// The window is mounted for as long as the sheet shows a camera, so the capture session
// survives every resize: it only gets shorter while the keyboard is up.

import CrossyDesign
import SwiftUI

enum CodeWindowLayout {
    static let cornerRadius: CGFloat = 28
    /// The mark's side against the window's shorter side, and its bounds.
    static let markRatio: CGFloat = 0.56
    static let markMin: CGFloat = 64
    static let markMax: CGFloat = 196
    /// The mark's corner radius against its side, and its line.
    static let markCornerRatio: CGFloat = 0.16
    static let markLine: CGFloat = 3
    /// How much of half a side each corner's arm covers while the mark is open.
    static let openArm: CGFloat = 0.34
    /// The dim over the picture once the mark has closed, and the ink the closed square fills
    /// with.
    static let heldDim: Double = 0.5
    static let heldFill: Double = 0.92
}

/// What the mark is saying.
enum CodeWindowMark: Equatable {
    /// Looking: four corners.
    case open
    /// A code is on its way: the square closed, breathing.
    case held
    /// Accepted: the square closed, a check drawn in it.
    case done
}

@available(iOS 17.0, macOS 14.0, *)
struct CodeWindow<Picture: View>: View {
    let mark: CodeWindowMark
    let ground: GridGround
    /// The live scanner, or nothing while iOS is still being asked.
    @ViewBuilder let picture: () -> Picture

    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    private var shape: RoundedRectangle {
        RoundedRectangle(cornerRadius: CodeWindowLayout.cornerRadius, style: .continuous)
    }

    /// The mark's light: bone on the night ground, whatever the sheet's own ground.
    private var bone: Color { Color(rgb: GridGround.observatory.tokens.ink) }

    var body: some View {
        ZStack {
            shape.fill(Color(rgb: GridGround.observatory.tokens.canvas))
            picture()
            Color.black.opacity(mark == .open ? 0 : CodeWindowLayout.heldDim)
            GeometryReader { proxy in
                let side = min(
                    CodeWindowLayout.markMax,
                    max(
                        CodeWindowLayout.markMin,
                        min(proxy.size.width, proxy.size.height) * CodeWindowLayout.markRatio))
                ZStack {
                    // Closed, the square is one of the board's black squares: it covers what
                    // the camera was reading, so the check is drawn on ink.
                    RoundedRectangle(
                        cornerRadius: side * CodeWindowLayout.markCornerRatio, style: .continuous
                    )
                    .fill(Color(rgb: GridGround.observatory.tokens.canvas))
                    .opacity(mark == .open ? 0 : CodeWindowLayout.heldFill)
                    CodeMarkShape(closure: mark == .open ? 0 : 1)
                        .stroke(
                            bone,
                            style: StrokeStyle(
                                lineWidth: CodeWindowLayout.markLine, lineCap: .round,
                                lineJoin: .round)
                        )
                        .modifier(Breath(on: mark == .held && !reduceMotion))
                    CodeCheckShape()
                        .trim(from: 0, to: mark == .done ? 1 : 0)
                        .stroke(
                            bone,
                            style: StrokeStyle(
                                lineWidth: CodeWindowLayout.markLine + 0.5, lineCap: .round,
                                lineJoin: .round)
                        )
                        .padding(side * 0.3)
                        .opacity(mark == .done ? 1 : 0)
                }
                .frame(width: side, height: side)
                // A dark edge under the line, so the mark holds over a bright picture.
                .shadow(color: .black.opacity(0.35), radius: 3, y: 1)
                .position(x: proxy.size.width / 2, y: proxy.size.height / 2)
            }
        }
        .clipShape(shape)
        .overlay(shape.strokeBorder(Color(rgb: ground.tokens.gridLine), lineWidth: 1))
        .animation(reduceMotion ? .easeOut(duration: 0.15) : .crossyChrome, value: mark)
        .accessibilityHidden(true)
    }
}

/// The closed square's slow breath while a code is on its way.
@available(iOS 17.0, macOS 14.0, *)
private struct Breath: ViewModifier {
    let on: Bool

    func body(content: Content) -> some View {
        if on {
            content.phaseAnimator([1.0, 0.45]) { view, opacity in
                view.opacity(opacity)
            } animation: { _ in
                .easeInOut(duration: 0.7)
            }
        } else {
            content
        }
    }
}

/// A rounded square drawn as four corners. `closure` 0 is the open mark, each corner with short
/// arms; 1 is the whole square, the arms met.
struct CodeMarkShape: Shape {
    var closure: CGFloat

    var animatableData: CGFloat {
        get { closure }
        set { closure = newValue }
    }

    func path(in rect: CGRect) -> Path {
        let side = min(rect.width, rect.height)
        let radius = side * CodeWindowLayout.markCornerRatio
        let half = side / 2 - radius
        let arm = half * (CodeWindowLayout.openArm + (1 - CodeWindowLayout.openArm) * closure)
        let box = CGRect(
            x: rect.midX - side / 2, y: rect.midY - side / 2, width: side, height: side)
        var path = Path()
        // Each corner: an arm in, the turn, an arm out, clockwise from the top left.
        let corners: [(center: CGPoint, start: Angle)] = [
            (CGPoint(x: box.minX + radius, y: box.minY + radius), .degrees(180)),
            (CGPoint(x: box.maxX - radius, y: box.minY + radius), .degrees(270)),
            (CGPoint(x: box.maxX - radius, y: box.maxY - radius), .degrees(0)),
            (CGPoint(x: box.minX + radius, y: box.maxY - radius), .degrees(90)),
        ]
        for corner in corners {
            let a = corner.start.radians
            let b = a + .pi / 2
            let from = CGPoint(
                x: corner.center.x + radius * cos(a), y: corner.center.y + radius * sin(a))
            let to = CGPoint(
                x: corner.center.x + radius * cos(b), y: corner.center.y + radius * sin(b))
            // The arm in runs back along the edge the turn starts on; the arm out runs on along
            // the edge it ends on.
            let back = CGPoint(x: from.x + arm * sin(a), y: from.y - arm * cos(a))
            let on = CGPoint(x: to.x - arm * sin(b), y: to.y + arm * cos(b))
            path.move(to: back)
            path.addLine(to: from)
            path.addArc(
                center: corner.center, radius: radius, startAngle: corner.start,
                endAngle: corner.start + .degrees(90), clockwise: false)
            path.addLine(to: on)
        }
        return path
    }
}

/// A check, drawn from its short stroke.
struct CodeCheckShape: Shape {
    func path(in rect: CGRect) -> Path {
        var path = Path()
        path.move(to: CGPoint(x: rect.minX + rect.width * 0.08, y: rect.minY + rect.height * 0.54))
        path.addLine(
            to: CGPoint(x: rect.minX + rect.width * 0.38, y: rect.minY + rect.height * 0.82))
        path.addLine(
            to: CGPoint(x: rect.minX + rect.width * 0.92, y: rect.minY + rect.height * 0.2))
        return path
    }
}
