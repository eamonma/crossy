// What the poster decides about a prompt while it is typed: how large its letters are and in which face, which
// of them are metal, where the promise is, and what stands at the foot. Pure.

import CoreGraphics
import CrossyProtocol
import CrossySlop

enum SlopPoster {
    enum Face: Equatable, Sendable { case wide, narrow }

    struct Setting: Equatable, Sendable {
        var face: Face
        var em: CGFloat
        /// It does not all fit, and the field scrolls to the caret.
        var scrolls = false
    }

    /// The room a prompt has and the sizes it may have in it.
    struct Room: Equatable, Sendable {
        var wide: CGFloat
        var tall: CGFloat
        /// The largest letters, for one word.
        var most: CGFloat
        /// Below this wide letters are hard to read, and the prompt is set in narrow ones.
        var leastWide: CGFloat
        /// Below this nothing is set, and the field scrolls.
        var least: CGFloat

        /// `scale` is how much larger the reader has set their text.
        init(_ size: CGSize, scale: CGFloat = 1) {
            wide = max(0, size.width)
            // The edge of the metal, over the first row and under the last.
            tall = max(0, size.height - 12)
            let large = min(2.2, max(1, scale))
            most = max(44, min(size.width * 0.27, size.height * 0.36))
            leastWide = min(most, 42 * min(1.3, large))
            least = min(most, 27 * large)
        }
    }

    /// Sizes go down in steps, so the letters hold still for most keys.
    static let step: CGFloat = 0.86
    /// Narrow letters are set when there is little room, and smaller steps leave less of it empty.
    static let narrowStep: CGFloat = 0.93
    /// A line's height, in ems.
    static func line(_ face: Face) -> CGFloat { face == .wide ? 1.04 : 1.16 }

    /// How large, for all of it to be seen. `advance` is a character's width in ems. `was` is how the prompt was
    /// set a key ago: letters only grow again once there is room to spare, so one key back and forth at an edge
    /// does not make the poster breathe.
    static func setting(
        _ text: String, in room: Room, was: Setting? = nil, advance: (Face, Character) -> CGFloat
    ) -> Setting {
        func largest(_ face: Face, down to: CGFloat, spare: CGFloat) -> CGFloat? {
            let widths = words(text) { advance(face, $0) }
            let space = advance(face, " ")
            var em = room.most
            while em >= to - 0.01 {
                let (rows, isBroken) = rows(widths, space: space, measure: room.wide / em - spare)
                // A word is broken over two lines only when nothing smaller would keep it whole.
                if CGFloat(rows) * line(face) * em <= room.tall, !isBroken { return em }
                em *= face == .wide ? step : narrowStep
            }
            return nil
        }
        /// `spare` is how much of each row is left alone, in ems.
        func set(spare: CGFloat) -> Setting {
            if let em = largest(.wide, down: room.leastWide, spare: spare) { return Setting(face: .wide, em: em) }
            if let em = largest(.narrow, down: room.least, spare: spare) { return Setting(face: .narrow, em: em) }
            let widths = words(text) { advance(.narrow, $0) }
            let em = room.least
            let (rows, _) = rows(widths, space: advance(.narrow, " "), measure: room.wide / em)
            return Setting(face: .narrow, em: em, scrolls: CGFloat(rows) * line(.narrow) * em > room.tall)
        }
        let now = set(spare: 0)
        guard let was, was.face != now.face || was.em < now.em else { return now }
        // Larger than it was, or in the wide face again: only with room to spare for one
        // more of the widest letter in every row.
        let sure = set(spare: 1.25)
        return isLarger(sure, was) || !fits(text, was, room, advance) ? now : was
    }
    private static func isLarger(_ a: Setting, _ b: Setting) -> Bool {
        a.face == b.face ? a.em > b.em : a.face == .wide
    }
    private static func fits(_ text: String, _ set: Setting, _ room: Room, _ advance: (Face, Character) -> CGFloat) -> Bool {
        guard set.em <= room.most + 0.01, set.em >= room.least - 0.01, !set.scrolls else { return false }
        let (rows, isBroken) = rows(
            words(text) { advance(set.face, $0) }, space: advance(set.face, " "), measure: room.wide / set.em)
        return !isBroken && CGFloat(rows) * line(set.face) * set.em <= room.tall
    }

    private static func words(_ text: String, _ advance: (Character) -> CGFloat) -> [CGFloat] {
        var words = text.split(separator: " ", omittingEmptySubsequences: false).map { $0.reduce(0) { $0 + advance($1) } }
        if tied(text) != nil { words.replaceSubrange(0...1, with: [words[0] + advance(" ") + words[1]]) }
        return words
    }
    /// Where the second word starts, when the first is too short for a row of its own: "a" stays beside the word
    /// it belongs to, from the first key of that word to the last, and the letters are made smaller instead.
    static func tied(_ text: String) -> String.Index? {
        guard let gap = text.firstIndex(of: " "), gap != text.startIndex else { return nil }
        let second = text.index(after: gap)
        guard text.distance(from: text.startIndex, to: gap) <= 2, second < text.endIndex, text[second] != " " else { return nil }
        return second
    }

    /// The narrowest a prompt's rows can be with no more rows, which makes them about as long as each other. Only
    /// for a prompt nobody is typing: while somebody types this would move words from row to row.
    static func balanced(_ text: String, _ setting: Setting, in room: Room, advance: (Face, Character) -> CGFloat) -> CGFloat {
        let widths = words(text) { advance(setting.face, $0) }
        let space = advance(setting.face, " ")
        func count(_ wide: CGFloat) -> Int? {
            let (rows, isBroken) = rows(widths, space: space, measure: wide / setting.em)
            return isBroken ? nil : rows
        }
        guard !setting.scrolls, let most = count(room.wide), most > 1 else { return room.wide }
        var (low, high) = (room.wide / 3, room.wide)
        while high - low > 2 {
            let middle = (low + high) / 2
            if count(middle) == most { high = middle } else { low = middle }
        }
        return high
    }
    /// The rows a prompt is broken into, as `rows` counts them.
    static func broken(_ text: String, _ setting: Setting, wide: CGFloat, advance: (Face, Character) -> CGFloat) -> [String] {
        var words = text.split(separator: " ").map(String.init)
        if tied(text) != nil { words.replaceSubrange(0...1, with: [words[0] + " " + words[1]]) }
        return words.reduce(into: []) { made, word in
            guard let last = made.last else { return made.append(word) }
            let both = "\(last) \(word)"
            if both.reduce(0, { $0 + advance(setting.face, $1) }) > wide / setting.em - edge {
                made.append(word)
            } else {
                made[made.count - 1] = both
            }
        }
    }
    /// A little to spare in every row: the dark edge of the metal is wider than its letter.
    private static let edge: CGFloat = 0.16
    /// The rows some words take in a measure, and whether one is wider than all of it.
    private static func rows(_ words: [CGFloat], space: CGFloat, measure: CGFloat) -> (Int, isBroken: Bool) {
        let measure = measure - edge
        var (rows, used, isBroken) = (1, CGFloat(0), false)
        for (i, word) in words.enumerated() {
            if i > 0, used + space + word > measure, used > 0 {
                rows += 1
                used = 0
            } else if i > 0 {
                used += space
            }
            used += word
            if word > measure {
                isBroken = true
                let over = (word / max(0.1, measure)).rounded(.up)
                rows += Int(over) - 1
                used = word - (over - 1) * measure
            }
        }
        return (rows, isBroken)
    }

    // MARK: What is metal

    /// The capital a character is cast as, or nil for one that is not: other alphabets, emoji, and accents
    /// typed apart from their letter. Those are written in the field's own ink.
    static func capital(_ character: Character) -> Character? {
        guard character.unicodeScalars.count == 1, SlopFace.canCast(String(character)) else { return nil }
        let capital = SlopLetters.capitals(String(character))
        // One letter stays one letter: ß is not cast as two.
        return capital.count == 1 && capital.unicodeScalars.count == 1 ? capital.first : character
    }

    /// Where the prompt ends that would be sent. What is typed after it is not metal.
    static func end(of text: String) -> String.Index {
        guard AskedWords.count(text) > AskedWords.most else { return text.endIndex }
        let ends = Array(text.indices) + [text.endIndex]
        var (low, high) = (0, ends.count - 1)
        while low < high {
            let middle = (low + high + 1) / 2
            if AskedWords.count(String(text[..<ends[middle]])) <= AskedWords.most { low = middle } else { high = middle - 1 }
        }
        return ends[low]
    }

    // MARK: Round the prompt

    /// The promise is whole and loud over an empty poster. From the first letter it is a line beside Back, where
    /// it takes nothing from the prompt, and the poster still reads as one sentence.
    enum Promise: Equatable, Sendable { case whole, line }
    static func promise(_ text: String) -> Promise { text.isEmpty ? .whole : .line }

    /// What stands at the foot of the poster, one thing at a time and mostly nothing.
    enum Foot: Equatable, Sendable {
        case nothing
        /// Who writes the puzzle, before anything is typed.
        case about
        /// How many more they can ask for, when that is worth saying, also before anything is typed.
        case left(String)
        /// Why nothing was asked, or cannot be.
        case problem(String)
        /// Ways to say more about one or two words, once the typing has stopped.
        case more(String)
        /// How many characters, when there are not many left.
        case count(Int)
    }
    static func foot(_ text: String, problem: String?, left: String? = nil, hasPaused: Bool) -> Foot {
        if let problem { return .problem(problem) }
        if text.isEmpty { return left.map(Foot.left) ?? .about }
        let count = AskedWords.count(text)
        if count > AskedWords.most - 20 { return .count(count) }
        if hasPaused, AskedWords.isVague(text), case .words(let words) = AskedWords(text), words.count <= 24,
            SlopFace.canCast(words)
        {
            return .more(words)
        }
        return .nothing
    }
}
