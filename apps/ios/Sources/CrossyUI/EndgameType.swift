// The endgame's type on iOS (design/post-game/ENDGAME-SURFACE.md section 8). One scale: the
// system's own steps and nothing between them, so the play's type and the system's styles speak
// one scale. A sentence's step is the look's voice; what does not fit steps down the scale, never
// by a fraction, and stops at 15.
//
// Three weights, one job each. Semibold is what is said: a headline, a primary numeral, a title, a
// control. Regular is what is read after it: a deck, a clue's text. Medium is the small type, at 12
// and 13, which needs the weight to hold on both grounds. Bold is for symbols only.

import CoreGraphics
import Foundation

enum EndgameType {
    /// A second line under a numeral, a note under a name.
    static let note: CGFloat = 12
    /// A time, a clue tag, a line of facts.
    static let time: CGFloat = 13
    /// A control, a one-line head's numeral.
    static let control: CGFloat = 15
    /// Prose: a deck, a clue's text.
    static let prose: CGFloat = 17
    static let third: CGFloat = 20
    /// A sentence on the page, and its caption.
    static let sentence: CGFloat = 22
    static let first: CGFloat = 28
    /// A running clock.
    static let display: CGFloat = 34

    static let ladder: [CGFloat] = [note, time, control, prose, third, sentence, first, display]

    /// Ink's two strengths under the board: full for what is said, this for what stands beside it.
    static let quiet = 0.62

    /// The largest step no greater than `size`, and never under `floor`.
    static func step(atMost size: CGFloat, floor: CGFloat = control) -> CGFloat {
        max(floor, ladder.last { $0 <= size + 0.01 } ?? floor)
    }

    /// The step `steps` under `step`.
    static func below(_ step: CGFloat, by steps: Int = 1) -> CGFloat {
        let i = ladder.lastIndex { $0 <= step + 0.01 } ?? 0
        return ladder[max(0, i - steps)]
    }

    /// A headline's deck: two steps under it, so the pair reads as two things at a squint.
    static func deck(of step: CGFloat) -> CGFloat { below(step, by: 2) }

    /// The steps a sentence comes down through when it does not fit, to `floor`.
    static func descent(from step: CGFloat, to floor: CGFloat = control) -> [CGFloat] {
        let top = Self.step(atMost: step, floor: floor)
        return ladder.reversed().filter { $0 <= top + 0.01 && $0 >= floor - 0.01 }
    }

    /// Tracking added to the system's own, in points. Nothing below 20; display type tightens as
    /// it grows. A deck takes none at any size.
    static func tracking(_ size: CGFloat) -> CGFloat {
        let em: CGFloat =
            size >= 33 ? -0.02 : size >= 26 ? -0.016 : size >= 19.5 ? -0.01 : 0
        return size * em
    }

    enum Leading {
        /// A balanced headline: 1.21.
        case headline
        /// A row's sentence run on at headline size: 1.25.
        case paragraph
        /// A deck, a clue's text: 1.31.
        case prose
    }

    /// The face's own line height, as a share of its size.
    static let faceLine: CGFloat = 1.193

    /// Line spacing added to the face's own, in points. Leading opens as type shrinks and as it is
    /// read for longer.
    static func leading(_ size: CGFloat, _ kind: Leading) -> CGFloat {
        switch kind {
        case .headline: return size * 0.02
        case .paragraph: return size * 0.06
        case .prose: return size * 0.12
        }
    }

    /// One line's height at `size`, with `kind`'s leading.
    static func line(_ size: CGFloat, _ kind: Leading) -> CGFloat {
        size * faceLine + leading(size, kind)
    }

    /// The paragraph with its last two words bound, so no line ends it on one word. Left alone
    /// where there are too few words to spare one, or the pair would be too long to break.
    static func unwidowed(_ text: String) -> String {
        guard let last = text.lastIndex(of: " ") else { return text }
        let head = text[..<last]
        guard let before = head.lastIndex(of: " ") else { return text }
        let pair = text[text.index(after: before)...]
        guard pair.count <= 18, !head[..<before].isEmpty else { return text }
        return String(head) + "\u{00A0}" + String(text[text.index(after: last)...])
    }

    /// The same for a sentence in pieces: its last piece of text takes it; names are left alone.
    static func unwidowed(_ parts: [SentencePart]) -> [SentencePart] {
        guard case .text(let t)? = parts.last else { return parts }
        // The words before this piece count toward having one to spare.
        let lead = parts.count > 1 ? "x x " : ""
        let bound = unwidowed(lead + t)
        return parts.dropLast() + [.text(String(bound.dropFirst(lead.count)))]
    }
}
