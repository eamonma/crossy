// A code as a crossword entry: the squares of the camera sheet (CodeSheet). The board's own
// squares and lattice (BoardTokens, so they lift off the night ground as the board's do), in the
// groups the code is shown and said in (two threes for a TV, two fours for an invite), letters in
// the board's glyph weight. The square the next key lands in wears your cursor: your colour's
// coat, the board's own, inside a rim that holds 3:1 on the square (GridGround.rim; DESIGN.md §3:
// people are the only colour). A refused code stands in the quiet tone until it is edited; while a code is on
// its way a light passes along the squares.
//
// The squares draw; the keys come from a field laid over them with its own text unseen
// (CodeSheet), so the system keyboard, paste and VoiceOver all meet a real text field.

import CrossyDesign
import SwiftUI

enum CodeSquaresLayout {
    /// A square's side at most: six squares then span a 393 pt phone's sheet from margin to
    /// margin, flush with the window over them. A long code on a narrow phone takes less.
    static let maxSide: CGFloat = 56
    /// Between the groups, against a square's side.
    static let groupGapRatio: CGFloat = 0.26
    static let cornerRadius: CGFloat = 10
    /// The glyph against its square, the board's own ratio (24 of a 36 pt module).
    static let glyphRatio: CGFloat = 24.0 / 36.0
    /// The cursor's rim, the board's (GridFill.cursorRimPoints).
    static let rim: CGFloat = 2.5
    /// One pass of the light along the squares while a code is on its way, in seconds.
    static let sweepSeconds: Double = 1.1

    /// The row's width in squares: the squares and the gaps between their groups.
    static func units(count: Int, groups: Int) -> CGFloat {
        CGFloat(count) + CGFloat(max(0, groups - 1)) * groupGapRatio
    }

    /// The side that fits `count` squares in `groups` across `width`.
    static func side(width: CGFloat, count: Int, groups: Int) -> CGFloat {
        max(0, min(maxSide, width / units(count: count, groups: groups)))
    }
}

@available(iOS 17.0, macOS 14.0, *)
struct CodeSquares: View {
    let code: String
    let rule: CodeRule
    let ground: GridGround
    /// Whose cursor the squares wear, or nil for ink.
    let cursor: IdentityColor?
    /// The square the next key lands in, or nil when no cursor shows.
    let cursorAt: Int?
    /// A refused code standing: the quiet tone.
    let quiet: Bool
    /// A code on its way: the light passes.
    let busy: Bool

    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    private var glyphs: [Character] { Array(code) }

    var body: some View {
        let units = CodeSquaresLayout.units(count: rule.length, groups: rule.groups.count)
        // The row is as tall as one square, whatever width it is given.
        return Color.clear
            .aspectRatio(units, contentMode: .fit)
            .frame(maxWidth: CodeSquaresLayout.maxSide * units)
            .overlay {
                GeometryReader { proxy in
                    let side = proxy.size.height
                    HStack(spacing: side * CodeSquaresLayout.groupGapRatio) {
                        ForEach(Array(groupStarts.enumerated()), id: \.offset) { index, start in
                            group(start: start, count: rule.groups[index], side: side)
                        }
                    }
                }
            }
            .frame(maxWidth: .infinity)
            .accessibilityHidden(true)
    }

    /// The index each group's first square has.
    private var groupStarts: [Int] {
        var starts: [Int] = []
        var at = 0
        for count in rule.groups {
            starts.append(at)
            at += count
        }
        return starts
    }

    private func group(start: Int, count: Int, side: CGFloat) -> some View {
        let shape = RoundedRectangle(
            cornerRadius: CodeSquaresLayout.cornerRadius, style: .continuous)
        return HStack(spacing: 0) {
            ForEach(0..<count, id: \.self) { offset in
                square(start + offset, side: side)
                    .overlay(alignment: .leading) {
                        // The lattice between two squares of one group.
                        if offset > 0 {
                            Rectangle()
                                .fill(Color(rgb: ground.board.gridLine))
                                .frame(width: 1)
                        }
                    }
            }
        }
        .background(Color(rgb: ground.board.cell))
        .clipShape(shape)
        .overlay(shape.strokeBorder(Color(rgb: ground.board.gridLine), lineWidth: 1))
    }

    private func square(_ index: Int, side: CGFloat) -> some View {
        let glyph = index < glyphs.count ? String(glyphs[index]) : ""
        let own = cursor.map { ground.rosterColor($0) }
        let coat = Color(rgb: own ?? ground.tokens.ink)
            .opacity(own == nil ? 0.08 : BoardMarkStyle.tint.cursorAlpha)
        let rim = Color(rgb: own.map { ground.rim($0) } ?? ground.tokens.ink)
        return ZStack {
            if cursorAt == index {
                Rectangle().fill(coat)
                Rectangle().strokeBorder(rim, lineWidth: CodeSquaresLayout.rim)
            }
            if busy {
                sweep(index)
            }
            Text(verbatim: glyph)
                .font(
                    .system(
                        size: side * CodeSquaresLayout.glyphRatio,
                        weight: ground.glyphWeight >= 600 ? .semibold : .medium)
                )
                .foregroundStyle(Color(rgb: quiet ? ground.tokens.number : ground.tokens.ink))
        }
        .frame(width: side, height: side)
    }

    /// The light on one square: each square brightens in turn and falls away. Reduce Motion
    /// holds the squares still.
    @ViewBuilder
    private func sweep(_ index: Int) -> some View {
        if !reduceMotion {
            TimelineView(.animation) { context in
                let period = CodeSquaresLayout.sweepSeconds
                let phase =
                    context.date.timeIntervalSinceReferenceDate
                    .truncatingRemainder(dividingBy: period) / period
                let here = (Double(index) + 0.5) / Double(rule.length)
                let distance = abs(phase - here)
                let near = max(0, 1 - min(distance, 1 - distance) * 4)
                Rectangle().fill(Color(rgb: ground.tokens.ink).opacity(0.10 * near))
            }
        }
    }
}
