// The clue hop's drawing (design/settings/UX.md, "Solving", Between clues): a 4 by 3 grid,
// HOPS full on the middle row, and arcs showing where the cursor goes. Next clue arcs on the
// left of the grid, row start to row start; Backspace sweeps back along the empty third row
// and up into the square it lands on; a Backspace that stays put shows only its number, on
// the square's top edge. Step numbers sit on each move. Everything drawn comes from
// ClueHopTrace, which runs the real navigation; this view decides only geometry and color.
//
// The squares and marks are SolvingTraceView's: the board's own tones, lattice and closing
// frame on the room's canvas, and the cursor and word in the marks the board draws for this
// person (BoardMarkStyle.effective). Drawn in a fixed design space and scaled to fit.

import CrossyDesign
import SwiftUI

@available(iOS 17.0, macOS 14.0, *)
struct ClueHopTraceView: View {
    let trace: ClueHopTrace
    /// How many moves are revealed; nil is the finished diagram (the resting state).
    let shown: Int?
    let accentColor: CrossyDesign.RGBColor
    let markStyle: BoardMarkStyle
    let g: SettingsGround

    private var accent: Color { Color(rgb: accentColor) }
    private var board: BoardTokens { g.ground.board }
    private var rim: Color { Color(rgb: g.ground.rim(accentColor)) }
    private var frameLine: Color { Color(rgb: board.gridLine) }
    private var square: Color { Color(rgb: board.cell) }

    private static let cell: CGFloat = 40
    private static let border: CGFloat = 1.5
    /// The grid's left edge: room on its left for the Next clue arcs.
    private static let gridLeft: CGFloat = 54
    private static let gridTop: CGFloat = 4
    private static let gridWidth = cell * CGFloat(ClueHopTrace.cols) + border * 2
    private static let gridHeight = cell * CGFloat(ClueHopTrace.rows) + border * 2
    static let designSize = CGSize(width: gridLeft + gridWidth + 6, height: gridTop + gridHeight + 6)
    static let platePadding: CGFloat = 8
    /// Where the Next clue arcs leave and land, just left of the grid.
    private static let arcX = gridLeft - 3

    private var revealed: Int { min(shown ?? trace.steps.count, trace.steps.count) }
    private var frame: ClueHopTrace.Frame { trace.frame(after: revealed) }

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
            .frame(maxWidth: .infinity)
            .background(
                RoundedRectangle(cornerRadius: 12, style: .continuous).fill(g.canvas))
            // The arcs and the explanations say it; VoiceOver reads the explanations.
            .accessibilityHidden(true)
    }

    private static func row(_ cell: Int) -> Int { cell / ClueHopTrace.cols }
    private static func col(_ cell: Int) -> Int { cell % ClueHopTrace.cols }
    private static func cx(_ cell: Int) -> CGFloat {
        gridLeft + border + Self.cell * (CGFloat(col(cell)) + 0.5)
    }
    private static func cy(_ cell: Int) -> CGFloat {
        gridTop + border + Self.cell * (CGFloat(row(cell)) + 0.5)
    }

    private var drawing: some View {
        ZStack(alignment: .topLeading) {
            grid
            ForEach(Array(trace.steps.enumerated()), id: \.offset) { index, step in
                move(index: index, step: step)
                    .opacity(index < revealed ? 1 : 0)
            }
        }
    }

    // MARK: - The squares

    private var grid: some View {
        let cursorRow = Self.row(frame.cursor)
        let count = ClueHopTrace.cols * ClueHopTrace.rows
        return ZStack(alignment: .topLeading) {
            ForEach(0..<count, id: \.self) { i in
                let isCursor = i == frame.cursor
                let inWord = Self.row(i) == cursorRow
                ZStack {
                    Rectangle().fill(square)
                    Rectangle().fill(
                        accent.opacity(
                            isCursor ? markStyle.cursorAlpha : (inWord ? markStyle.wordAlpha : 0)))
                    if isCursor && markStyle == .outlined {
                        Rectangle().strokeBorder(rim, lineWidth: BoardPaint.cursorRimPoints)
                    }
                    if let at = ClueHopTrace.full.sorted().firstIndex(of: i),
                        !frame.cleared.contains(i)
                    {
                        Text(verbatim: ClueHopTrace.word[at])
                            .font(.system(size: 21, weight: .semibold))
                            .foregroundStyle(g.ink)
                            .transition(.opacity)
                    }
                }
                .frame(width: Self.cell, height: Self.cell)
                .offset(
                    x: Self.border + Self.cell * CGFloat(Self.col(i)),
                    y: Self.border + Self.cell * CGFloat(Self.row(i)))
            }
            ForEach(1..<ClueHopTrace.cols, id: \.self) { c in
                Rectangle()
                    .fill(frameLine)
                    .frame(width: 1, height: Self.cell * CGFloat(ClueHopTrace.rows))
                    .offset(x: Self.border + Self.cell * CGFloat(c) - 0.5, y: Self.border)
            }
            ForEach(1..<ClueHopTrace.rows, id: \.self) { r in
                Rectangle()
                    .fill(frameLine)
                    .frame(width: Self.cell * CGFloat(ClueHopTrace.cols), height: 1)
                    .offset(x: Self.border, y: Self.border + Self.cell * CGFloat(r) - 0.5)
            }
            Rectangle()
                .strokeBorder(frameLine, lineWidth: Self.border)
                .frame(width: Self.gridWidth, height: Self.gridHeight)
            // The outlined style draws your word as one run, inside the frame.
            if markStyle == .outlined {
                Rectangle()
                    .strokeBorder(rim, lineWidth: BoardPaint.wordRimPoints)
                    .frame(width: Self.cell * CGFloat(ClueHopTrace.cols), height: Self.cell)
                    .offset(x: Self.border, y: Self.border + Self.cell * CGFloat(cursorRow))
            }
        }
        .offset(x: Self.gridLeft, y: Self.gridTop)
    }

    // MARK: - The moves

    @ViewBuilder
    private func move(index: Int, step: ClueHopTrace.Step) -> some View {
        let lineWidth: CGFloat = 2
        let style = StrokeStyle(lineWidth: lineWidth, lineCap: .round, lineJoin: .round)
        ZStack(alignment: .topLeading) {
            switch step.kind {
            case .nextClue:
                let y1 = Self.cy(step.from)
                let y2 = Self.cy(step.to)
                let depth: CGFloat = abs(Self.row(step.to) - Self.row(step.from)) > 1 ? 30 : 19
                SideArc(x: Self.arcX, from: y1, to: y2, depth: depth)
                    .stroke(accent, style: StrokeStyle(lineWidth: lineWidth, lineCap: .round))
                Chevron(tip: CGPoint(x: Self.arcX, y: y2), toward: .right)
                    .stroke(accent, style: style)
                dot(at: CGPoint(x: Self.arcX, y: y1))
                badge(index, at: CGPoint(x: Self.arcX - depth, y: (y1 + y2) / 2))
            case .backspace where step.to == step.from:
                badge(
                    index,
                    at: CGPoint(
                        x: Self.gridLeft + Self.border + Self.cell * CGFloat(Self.col(step.from) + 1),
                        y: Self.cy(step.from) - Self.cell / 2))
            case .backspace:
                let p0 = CGPoint(x: Self.cx(step.from) + 9, y: Self.cy(step.from) + 5)
                let c = CGPoint(x: Self.cx(step.to), y: Self.cy(step.from) + 5)
                let p2 = CGPoint(x: Self.cx(step.to), y: Self.cy(step.to) + 13)
                SweepArc(start: p0, control: c, end: p2)
                    .stroke(accent, style: StrokeStyle(lineWidth: lineWidth, lineCap: .round))
                Chevron(tip: p2, toward: .up)
                    .stroke(accent, style: style)
                dot(at: p0)
                badge(
                    index,
                    at: CGPoint(
                        x: 0.25 * p0.x + 0.5 * c.x + 0.25 * p2.x,
                        y: 0.25 * p0.y + 0.5 * c.y + 0.25 * p2.y))
            }
        }
        .frame(
            width: Self.designSize.width, height: Self.designSize.height,
            alignment: .topLeading)
    }

    private func dot(at p: CGPoint) -> some View {
        Circle()
            .fill(accent)
            .frame(width: 6, height: 6)
            .offset(x: p.x - 3, y: p.y - 3)
    }

    private func badge(_ index: Int, at p: CGPoint) -> some View {
        Text(verbatim: "\(index + 1)")
            .font(.system(size: 10, weight: .bold).monospacedDigit())
            .foregroundStyle(g.canvas)
            .frame(width: 16, height: 16)
            .background(Circle().fill(g.ink))
            .offset(x: p.x - 8, y: p.y - 8)
    }
}

/// A half-loop on the grid's left, from one row's start down to another's, bowing `depth`
/// points left. A cubic with horizontal tangents at both feet, so the chevron at the end
/// points straight into the square.
private struct SideArc: Shape {
    let x: CGFloat
    let from: CGFloat
    let to: CGFloat
    let depth: CGFloat

    func path(in rect: CGRect) -> Path {
        let lift = depth * 4 / 3
        var p = Path()
        p.move(to: CGPoint(x: x, y: from))
        p.addCurve(
            to: CGPoint(x: x, y: to),
            control1: CGPoint(x: x - lift, y: from),
            control2: CGPoint(x: x - lift, y: to))
        return p
    }
}

/// Backspace's sweep: along the empty row, then up into the square it lands on.
private struct SweepArc: Shape {
    let start: CGPoint
    let control: CGPoint
    let end: CGPoint

    func path(in rect: CGRect) -> Path {
        var p = Path()
        p.move(to: start)
        p.addQuadCurve(to: end, control: control)
        return p
    }
}

/// The chevron at a move's landing.
private struct Chevron: Shape {
    enum Toward { case right, up }
    let tip: CGPoint
    let toward: Toward

    func path(in rect: CGRect) -> Path {
        var p = Path()
        switch toward {
        case .right:
            p.move(to: CGPoint(x: tip.x - 5.5, y: tip.y - 4.5))
            p.addLine(to: tip)
            p.addLine(to: CGPoint(x: tip.x - 5.5, y: tip.y + 4.5))
        case .up:
            p.move(to: CGPoint(x: tip.x - 4.5, y: tip.y + 5.5))
            p.addLine(to: tip)
            p.addLine(to: CGPoint(x: tip.x + 4.5, y: tip.y + 5.5))
        }
        return p
    }
}
