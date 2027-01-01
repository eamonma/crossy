// A clue set on the room's ground beside the board, with no bar round it.

import CrossyDesign
import SwiftUI

extension View {
    /// Put a view in a rectangle of the room.
    func stands(in rect: CGRect, alignment: Alignment = .topLeading) -> some View {
        frame(width: max(0, rect.width), height: max(0, rect.height), alignment: alignment)
            .position(x: rect.midX, y: rect.midY)
    }
}

/// The clue's number, then its words as large as their place allows. However long it is, it has the one place, and
/// moves nothing (design/solve/FRAME.md W4).
struct WideClue: View {
    enum Number {
        /// Before the first word.
        case before
        /// On a line of its own, with the way the clue goes.
        case over
    }

    let clue: ClueEntry?
    let ground: GridGround
    let size: CGFloat
    let number: Number
    var isQuiet = false

    private static let least: CGFloat = 13

    var body: some View {
        ViewThatFits(in: .vertical) {
            ForEach(Array(stride(from: size, through: max(Self.least, size - 12), by: -2)), id: \.self) { words($0) }
            words(Self.least)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .clipped()
    }

    @ViewBuilder private func words(_ size: CGFloat) -> some View {
        if let clue {
            switch number {
            case .before:
                HStack(alignment: .firstTextBaseline, spacing: 12) {
                    tag(clue, size: max(Self.least, size * 0.62))
                    text(clue, size: size)
                }
            case .over:
                VStack(alignment: .leading, spacing: 4) {
                    HStack(spacing: 5) {
                        Image(systemName: clue.isAcross ? "arrow.right" : "arrow.down")
                            .font(.system(size: self.size * 0.5, weight: .semibold))
                        tag(clue, size: max(Self.least, self.size * 0.62))
                    }
                    .foregroundStyle(Color(rgb: ground.tokens.number))
                    text(clue, size: size)
                }
            }
        }
    }

    private func tag(_ clue: ClueEntry, size: CGFloat) -> some View {
        Text(verbatim: clue.tag).font(.system(size: size, weight: .semibold)).monospacedDigit()
            .foregroundStyle(Color(rgb: ground.tokens.number))
    }

    private func text(_ clue: ClueEntry, size: CGFloat) -> some View {
        let weight: Font.Weight = isQuiet ? .regular : .semibold
        return Text(clueProse: clue, size: size, weight: weight)
            .font(.system(size: size, weight: weight))
            .tracking(EndgameType.tracking(size))
            .lineSpacing(EndgameType.leading(size, .headline))
            .foregroundStyle(Color(rgb: ground.tokens.ink).opacity(isQuiet ? EndgameType.quiet : 1))
            .multilineTextAlignment(.leading)
            .fixedSize(horizontal: false, vertical: true)
    }
}
