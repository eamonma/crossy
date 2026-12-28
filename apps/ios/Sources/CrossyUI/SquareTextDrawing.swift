// Drawing a square's value on the type ladder (design/solve/REBUS.md R23, R24): every iOS
// surface that draws a square's letters draws them through here, so a rebus reads the same on
// the solve board, the endgame's stage, its word view, its replay and the kiln. The colour and
// weight are the caller's (ink, graphite, a coat's glyph colour); the ladder sits on top of
// whatever the square wears, unchanged (R23).

import SwiftUI

extension GraphicsContext {
    /// Draws `value` in a square `side` points across whose single glyph centres on `centre`.
    func drawSquareValue(
        _ value: String, side: CGFloat, centre: CGPoint, singleShift: CGFloat = 0,
        narrow: Bool = false, weight: Font.Weight, color: Color, sizeScale: CGFloat = 1,
        set: SquareTextSet? = nil
    ) {
        let lines = SquareText.lines(
            value, side: side, centre: centre, singleShift: singleShift, narrow: narrow)
        for line in lines {
            let tracking = line.tracking * sizeScale
            // Tracking trails the last letter too: step back half of it so the line stays centred.
            let at = CGPoint(x: line.at.x + tracking / 2, y: line.at.y)
            let key = SquareTextSet.Key(
                text: line.text, size: line.size * sizeScale, tracking: tracking, color: color)
            if let ready = set?.lines[key] {
                draw(ready, at: at, anchor: .center)
                continue
            }
            let text = Text(verbatim: line.text)
                .font(.system(size: line.size * sizeScale, weight: weight))
                .tracking(tracking)
                .foregroundStyle(color)
            guard let set else {
                draw(text, at: at, anchor: .center)
                continue
            }
            let ready = resolve(text)
            set.lines[key] = ready
            draw(ready, at: at, anchor: .center)
        }
    }
}

/// Letters already set on this pass over a board. A board has two hundred of them and twenty six kinds, and
/// setting one costs far more than drawing it again. One weight to a set.
final class SquareTextSet {
    struct Key: Hashable {
        let text: String
        let size: CGFloat
        let tracking: CGFloat
        let color: Color
    }

    var lines: [Key: GraphicsContext.ResolvedText] = [:]
}
