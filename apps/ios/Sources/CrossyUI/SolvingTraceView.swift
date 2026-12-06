// The route trace's drawing (design/settings/UX.md, "Solving"): the word CROSS on a
// five-square strip, a detached square after it for the next clue, and arcs showing
// where the cursor goes. In-word hops arc above the word (they belong to the switch
// above it); the end-of-word move arcs below (it belongs to the control below). Step
// numbers sit on each arc's crown. Everything drawn comes from SolvingTrace, which runs
// the real navigation; this view decides only geometry and color.
//
// The squares are the board's, not a card's: the board's own tones (BoardTokens, so on
// Observatory the open squares lift off the dark as they do in a room), the board's
// lattice and closing frame, on the room's canvas. The cursor and word wear the marks the
// board draws for this person (BoardMarkStyle.effective): by default the tint, your color
// at 0.32 on the square and 0.14 on the word with no strokes; with Outline cursors and
// words on, or under Increase Contrast, the outlined coats and rims.
//
// Drawn in a fixed 332 x 135 pt design space and scaled down to fit narrower rows, so
// the diagram keeps its proportions on every phone.

import CrossyCopy
import CrossyDesign
import SwiftUI

@available(iOS 17.0, macOS 14.0, *)
struct SolvingTraceView: View {
    let trace: SolvingTrace
    /// How many keystrokes are revealed; nil is the finished diagram (the resting state).
    let shown: Int?
    let nextClueSelected: Bool
    /// The person's roster color on this ground, as their cursor wears it in a room.
    let accentColor: CrossyDesign.RGBColor
    /// The marks the board draws (tint by default; outlined by choice or Increase
    /// Contrast), so the trace's cursor is the room's cursor.
    let markStyle: BoardMarkStyle
    let g: SettingsGround

    private var accent: Color { Color(rgb: accentColor) }
    private var board: BoardTokens { g.ground.board }
    /// The outlined style's rim in this person's color, deepened only where the board's
    /// 3:1 floor needs it (GridGround.rim).
    private var rim: Color { Color(rgb: g.ground.rim(accentColor)) }

    static let designSize = CGSize(width: 332, height: 135)
    /// The canvas plate the squares sit on, as the board sits on the room's canvas.
    static let platePadding: CGFloat = 8

    // The design-space geometry.
    private static let cell: CGFloat = 48
    private static let stripTop: CGFloat = 40
    private static let border: CGFloat = 1.5
    private static let nextLeft: CGFloat = 270
    /// Where arcs above the word stand, and where arcs below it hang from.
    private static let topBase: CGFloat = 38
    private static let bottomBase: CGFloat = 93

    private var revealed: Int { min(shown ?? trace.steps.count, trace.steps.count) }
    private var frame: SolvingTrace.Frame { trace.frame(after: revealed) }

    var body: some View {
        Color.clear
            .aspectRatio(Self.designSize.width / Self.designSize.height, contentMode: .fit)
            .frame(maxWidth: Self.designSize.width)
            .overlay(alignment: .topLeading) {
                GeometryReader { geo in
                    drawing
                        .frame(
                            width: Self.designSize.width, height: Self.designSize.height,
                            alignment: .topLeading)
                        .scaleEffect(geo.size.width / Self.designSize.width, anchor: .topLeading)
                }
            }
            .padding(Self.platePadding)
            .background(
                RoundedRectangle(cornerRadius: 12, style: .continuous).fill(g.canvas))
            // The arcs and the explanations say it; VoiceOver reads the explanations.
            .accessibilityHidden(true)
    }

    /// The board's closing frame and lattice.
    private var frameLine: Color { Color(rgb: board.gridLine) }
    private var square: Color { Color(rgb: board.cell) }
    private var onBadge: Color { g.canvas }

    private func cx(_ landing: SolvingTrace.Landing) -> CGFloat {
        switch landing {
        case .square(let i): return Self.border + Self.cell / 2 + Self.cell * CGFloat(i)
        case .nextClue: return Self.nextLeft + Self.border + Self.cell / 2
        }
    }

    private var drawing: some View {
        ZStack(alignment: .topLeading) {
            strip
            nextSquare
            ForEach(Array(trace.steps.enumerated()), id: \.offset) { index, step in
                arc(index: index, step: step)
                    .opacity(index < revealed ? 1 : 0)
            }
        }
    }

    // MARK: - The squares

    private var strip: some View {
        let cursorInWord: Bool
        if case .square = frame.cursor { cursorInWord = true } else { cursorInWord = false }
        return ZStack(alignment: .topLeading) {
            ForEach(0..<SolvingTrace.word.count, id: \.self) { i in
                let isCursor = frame.cursor == .square(i)
                ZStack {
                    Rectangle().fill(square)
                    Rectangle().fill(
                        accent.opacity(
                            cursorInWord
                                ? (isCursor ? markStyle.cursorAlpha : markStyle.wordAlpha) : 0))
                    if isCursor && markStyle == .outlined {
                        Rectangle().strokeBorder(rim, lineWidth: BoardPaint.cursorRimPoints)
                    }
                    if frame.filled.contains(i) {
                        Text(verbatim: SolvingTrace.word[i])
                            .font(.system(size: 26, weight: .semibold))
                            .foregroundStyle(SolvingTrace.prefilled.contains(i) ? g.ink : accent)
                            .transition(.opacity)
                    }
                }
                .frame(width: Self.cell, height: Self.cell)
                .offset(x: Self.border + Self.cell * CGFloat(i), y: Self.border)
            }
            ForEach(1..<SolvingTrace.word.count, id: \.self) { i in
                Rectangle()
                    .fill(frameLine)
                    .frame(width: 1, height: Self.cell)
                    .offset(x: Self.border + Self.cell * CGFloat(i) - 0.5, y: Self.border)
            }
            Rectangle()
                .strokeBorder(frameLine, lineWidth: Self.border)
                .frame(
                    width: Self.cell * CGFloat(SolvingTrace.word.count) + Self.border * 2,
                    height: Self.cell + Self.border * 2)
            // The outlined style draws your word as one run, inside the frame.
            if cursorInWord && markStyle == .outlined {
                Rectangle()
                    .strokeBorder(rim, lineWidth: BoardPaint.wordRimPoints)
                    .frame(
                        width: Self.cell * CGFloat(SolvingTrace.word.count),
                        height: Self.cell)
                    .offset(x: Self.border, y: Self.border)
            }
        }
        .offset(y: Self.stripTop)
    }

    private var nextSquare: some View {
        ZStack {
            Text(verbatim: Copy.settings.solving.endOfWord.nextClue)
                .font(.system(size: 11, weight: .semibold))
                .foregroundStyle(nextClueSelected ? g.ink : g.explanation)
                .fixedSize()
                .offset(y: -(Self.cell / 2 + 16))
            Rectangle()
                .fill(
                    frame.cursor == .nextClue
                        ? accent.opacity(markStyle.cursorAlpha) : Color.clear)
                .background(Rectangle().fill(square))
                .overlay(Rectangle().strokeBorder(frameLine, lineWidth: Self.border))
                .overlay {
                    if frame.cursor == .nextClue && markStyle == .outlined {
                        Rectangle()
                            .strokeBorder(rim, lineWidth: BoardPaint.cursorRimPoints)
                            .padding(Self.border)
                    }
                }
        }
        .frame(width: Self.cell + Self.border * 2, height: Self.cell + Self.border * 2)
        .offset(x: Self.nextLeft, y: Self.stripTop)
    }

    // MARK: - The arcs

    @ViewBuilder
    private func arc(index: Int, step: SolvingTrace.Step) -> some View {
        let from = cx(.square(step.typed))
        let to = cx(step.landing)
        let above = !step.isEndOfWord
        let adjacent: Bool = {
            if case .square(let j) = step.landing { return above && j - step.typed == 1 }
            return false
        }()
        // Adjacent hops tuck in a little so neighboring arcs never touch.
        let inset: CGFloat = adjacent ? 3 : 0
        let start = from + (to > from ? inset : -inset)
        let end = to - (to > from ? inset : -inset)
        let base = above ? Self.topBase : Self.bottomBase
        let depth: CGFloat = above ? (adjacent ? 18 : 24) : (step.landing == .nextClue ? 22 : 26)
        let lineWidth: CGFloat = 2
        let crown = above ? base - depth : base + depth
        let showsStartDot = index == 0 || !above

        ZStack(alignment: .topLeading) {
            TraceArc(start: start, end: end, base: base, depth: above ? depth : -depth)
                .stroke(accent, style: StrokeStyle(lineWidth: lineWidth, lineCap: .round))
            TraceArrowhead(tip: CGPoint(x: end, y: base), pointsDown: above)
                .stroke(
                    accent,
                    style: StrokeStyle(lineWidth: lineWidth, lineCap: .round, lineJoin: .round))
            if showsStartDot {
                Circle()
                    .fill(accent)
                    .frame(width: 6, height: 6)
                    .offset(x: start - 3, y: base - 3)
            }
            if trace.steps.count > 1 {
                Text(verbatim: "\(index + 1)")
                    .font(.system(size: 10, weight: .bold).monospacedDigit())
                    .foregroundStyle(onBadge)
                    .frame(width: 16, height: 16)
                    .background(Circle().fill(g.ink))
                    .offset(x: (start + end) / 2 - 8, y: crown - 8)
            }
        }
        .frame(
            width: Self.designSize.width, height: Self.designSize.height,
            alignment: .topLeading)
    }
}

/// A rounded hump from `start` to `end` on `base`, cresting `depth` points above it
/// (negative hangs below). A cubic with vertical tangents at both feet, so the
/// arrowhead at the end points straight down (or up) along the curve.
private struct TraceArc: Shape {
    let start: CGFloat
    let end: CGFloat
    let base: CGFloat
    let depth: CGFloat

    func path(in rect: CGRect) -> Path {
        // A cubic whose controls sit 4/3 of the crest above the feet peaks at the crest.
        let lift = depth * 4 / 3
        var p = Path()
        p.move(to: CGPoint(x: start, y: base))
        p.addCurve(
            to: CGPoint(x: end, y: base),
            control1: CGPoint(x: start, y: base - lift),
            control2: CGPoint(x: end, y: base - lift))
        return p
    }
}

/// The chevron at an arc's landing, pointing into the square.
private struct TraceArrowhead: Shape {
    let tip: CGPoint
    let pointsDown: Bool

    func path(in rect: CGRect) -> Path {
        let reach: CGFloat = 4.5
        let rise: CGFloat = pointsDown ? -5.5 : 5.5
        var p = Path()
        p.move(to: CGPoint(x: tip.x - reach, y: tip.y + rise))
        p.addLine(to: tip)
        p.addLine(to: CGPoint(x: tip.x + reach, y: tip.y + rise))
        return p
    }
}
