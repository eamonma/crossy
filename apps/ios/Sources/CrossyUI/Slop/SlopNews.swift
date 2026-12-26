// How the news is dealt and how large it is set (apps/web/src/slop/looks/kit/news/dealing.ts). An ask's number
// deals all of it, so friends in one room read the same paper on every screen, and the next puzzle has another.

import CoreGraphics
import CoreText
import CrossySlop
import Foundation

enum SlopNews {
    /// The steps that can go on for a while, and share the quiet news out between them.
    private static let long: [SlopSuit] = [.ahead, .finding, .placing, .writing, .checking]
    /// How much a step says of itself before there is nothing new to say.
    private static let first = 3

    /// The one story of a wait.
    static func story(_ seed: UInt32) -> (name: String, chapters: [SlopSuit: String]) {
        stories[Int(seed % UInt32(stories.count))]
    }

    /// Everything a step has to say, in its order: the story's next chapter, two lines of the step's own, and then
    /// a quiet one between every two for as long as there are any.
    static func all(_ step: SlopSuit, _ seed: UInt32) -> [String] {
        let own = [story(seed).chapters[step]].compactMap(\.self) + SlopDeal.deal(lines[step] ?? [], seed)
        let quiet: [String] =
            if let share = long.firstIndex(of: step) {
                SlopDeal.deal(lines[.quiet] ?? [], seed).enumerated().filter { $0.offset % long.count == share }.map(\.element)
            } else { [] }
        return own.enumerated().flatMap { i, line in
            quiet.indices.contains(i - first) ? [quiet[i - first], line] : [line]
        }
    }

    /// What there is to say with room for one line, or time for one.
    static func headline(_ step: SlopSuit, _ seed: UInt32) -> String { all(step, seed)[0] }

    // MARK: How large

    /// The strip on a screen this wide. Its letters do not grow with the reader's text: the line that is true does,
    /// and has the room.
    struct Strip: Equatable {
        let screen: CGFloat
        var tall: CGFloat { min(34, max(26, (screen * 0.077).rounded())) }
        /// The largest a headline is set.
        var most: CGFloat { tall * 0.62 }
        /// The white tag with the name.
        var tag: CGFloat { (tall * 1.65).rounded() }
        static let before: CGFloat = 10
        static let after: CGFloat = 8
        /// What a headline has of the strip, from edge to edge.
        var room: CGFloat { screen - tag - Self.before - Self.after }

        /// Whole, however narrow the phone: a long one is a little smaller.
        func size(of line: String) -> CGFloat {
            let wide = SlopNews.wide(line, most)
            return wide > room ? most * room / wide : most
        }

        // MARK: Where it stands

        /// What is free over the strip and under it, at the least.
        static let air: CGFloat = 6
        /// As tall as the card's stub may be, under a line that stands at `slot`.
        func stubMost(under slot: CGRect, on screen: CGSize) -> CGFloat {
            max(0, screen.height - slot.maxY - tall - 2 * Self.air)
        }
        func place(under slot: CGRect, over stubTop: CGFloat) -> CGRect {
            CGRect(x: 0, y: (slot.maxY + stubTop - tall) / 2, width: screen, height: tall)
        }
    }

    /// The headline on Puzzles, which does grow with the reader's text.
    static let rowSize: CGFloat = 15

    /// How wide a headline is, in capitals.
    static func wide(_ line: String, _ size: CGFloat) -> CGFloat {
        _ = SlopFace.ready
        let font = CTFontCreateWithName(SlopFace.saira.postScript as CFString, size, nil)
        let set = CTLineCreateWithAttributedString(
            NSAttributedString(
                string: SlopLetters.capitals(line), attributes: [NSAttributedString.Key(kCTFontAttributeName as String): font]))
        return CTLineGetTypographicBounds(set, nil, nil, nil)
    }
}

/// Which headline stands: the first of a step is its chapter, and then the step's own, one after another.
struct SlopNewsReel: Equatable {
    let seed: UInt32
    private(set) var step: SlopSuit
    private var n = 0
    /// How many have stood before this one.
    private(set) var turn = 0

    init(_ step: SlopSuit, seed: UInt32) {
        self.step = step
        self.seed = seed
    }

    var line: String {
        let all = SlopNews.all(step, seed)
        return all[n % all.count]
    }
    mutating func next() {
        n += 1
        turn += 1
    }
    mutating func hear(_ step: SlopSuit) {
        guard step != self.step else { return }
        self.step = step
        n = 0
        turn += 1
    }

    /// Whether another comes after this one. Once the puzzle is ready there is a second left, and the story ends in
    /// it; with less motion one headline stands for each step; and nothing goes on while nobody is looking.
    static func goesOn(_ step: SlopSuit, isStill: Bool, isAsleep: Bool) -> Bool {
        step != .ready && !isStill && !isAsleep
    }
}
