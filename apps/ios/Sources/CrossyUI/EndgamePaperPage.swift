// Paper's arithmetic (design/post-game/ENDGAME-SURFACE.md sections 2.5, 6 and 7): the page's
// measures, where each row sits, where the line sits, a row's ink, a caption's arrival and a
// stamp's press. Pure: numbers in, numbers out. The drawing is EndgamePaper.swift; the timing
// (ARRIVE, FADE, STAMP, PRESS) is the clock's, EndgameClockNumbers.
//
// The record is content, so it is printed on the room's own ground, with no card. The board's
// column line nearest 60 pt from the leading edge runs on down the page as the margin. Times hang
// in it, 9 pt short of it; sentences and words are set 13 pt past it, with 20 pt at the trailing
// edge. Glass is only what the hand takes hold of: the room's one bar near the thumb.

import CoreGraphics
import Foundation

/// Paper's numbers, iOS's values from the prototype (section 7). Provisional, tuned in device
/// review.
struct EndgamePaperNumbers: Equatable, Sendable {
    /// The margin is the board's column line nearest this, from the leading edge...
    var marginNear: CGFloat = 60
    /// ...when one lies this close; otherwise this itself.
    var marginSnap: CGFloat = 12
    /// Times are set this far short of the margin.
    var timeInset: CGFloat = 9
    /// Sentences and words are set this far past it.
    var gutter: CGFloat = 13
    /// Room at the trailing edge.
    var trailing: CGFloat = 20
    /// The running line: the band at the top of the page that holds the head.
    var runningLine: CGFloat = 38
    /// The caption slot's gap under the running line.
    var slotGap: CGFloat = 6
    /// LINE: the line's place, as a share of the page's height.
    var line: Double = 0.52
    /// The line's stroke, out of the page's leading edge, and the least it shortens to where a
    /// long time needs the room.
    var lineStroke = CGSize(width: 9, height: 2)
    var tickLeast: CGFloat = 5
    /// The clear space between the stroke and a time.
    var tickGap: CGFloat = 3
    /// SENTENCE: the step a sentence and its caption take.
    var sentence: CGFloat = EndgameType.sentence
    /// ROW: a word row's height for each line of words.
    var row: CGFloat = 44
    /// SQUARE: a word row's squares, at most.
    var square: CGFloat = 22
    /// The gap between two words on one line.
    var wordGap: CGFloat = 16
    /// A clue tag's column, and in a grid that numbers past 99.
    var tag: CGFloat = 36
    var wideTag: CGFloat = 45
    /// QUIET: the ink of rows away from the line, reached this far from it.
    var quiet: Double = 0.42
    var inkReach: Double = 40
    /// The room's bar (EndgameDock): its height, its corner, and its lift over the home
    /// indicator, Paper's baseline.
    var transport: CGFloat = 52
    var transportCorner: CGFloat = 26
    var transportLift: CGFloat = 2
    /// How short of the glass a page that scrolls stops.
    var shy: CGFloat = 22
    /// Text size: a sentence grows to this, small type and rows to `smallMost`.
    var typeMost: CGFloat = 1.35
    var smallMost: CGFloat = 1.2

    static let ios = EndgamePaperNumbers()
}

/// The page under the board, measured for one room on one screen at one text size.
struct EndgamePaperPage: Equatable {
    let numbers: EndgamePaperNumbers
    /// The page's size: the screen's width, from the board's floor to the screen's bottom edge.
    let width: CGFloat
    let height: CGFloat
    /// The home indicator's band at the bottom.
    let safeBottom: CGFloat
    /// The margin: the board's column line the page hangs from.
    let margin: CGFloat
    /// The reader's text size, as a share of the ordinary one.
    let textScale: CGFloat
    /// A grid that numbers past 99 takes the wider tag.
    let wideTags: Bool

    init(
        numbers: EndgamePaperNumbers = .ios, width: CGFloat, height: CGFloat, safeBottom: CGFloat,
        margin: CGFloat, textScale: CGFloat, wideTags: Bool
    ) {
        self.numbers = numbers
        self.width = width
        self.height = height
        self.safeBottom = safeBottom
        self.margin = margin
        self.textScale = textScale
        self.wideTags = wideTags
    }

    /// A sentence's growth with the reader's text size, and small type's.
    var type: CGFloat { min(max(textScale, 0), numbers.typeMost) }
    var small: CGFloat { min(max(textScale, 0), numbers.smallMost) }
    /// A word row's height per line of words, never under ROW; and its squares.
    var pitch: CGFloat { numbers.row * max(1, small) }
    var side: CGFloat { numbers.square * small }
    var tag: CGFloat { (wideTags ? numbers.wideTag : numbers.tag) * min(type, 1.25) }
    /// Where sentences and words start, and the width they have.
    var textX: CGFloat { margin + numbers.gutter }
    var column: CGFloat { max(0, width - margin - numbers.gutter - numbers.trailing) }
    /// The time column: from the leading edge to just short of the margin.
    var timeWidth: CGFloat { margin - numbers.timeInset }

    /// The line's tick and the times beside it, measured for the room's longest time.
    struct TimeColumn: Equatable {
        /// The tick's length, from the page's leading edge.
        let tick: CGFloat
        /// Where the times' column starts, and its width up to the time inset.
        let x: CGFloat
        let width: CGFloat
        /// The times' size.
        let size: CGFloat
    }

    /// The tick and the times never meet. A time that fits beside the whole tick keeps both; one
    /// that does not shortens the tick first, to TICK_LEAST, and only then steps the times' size
    /// down to fit. Every row of a room takes the size its longest time needs, so the column
    /// reads as one.
    func timeColumn(longest: String) -> TimeColumn {
        let right = margin - numbers.timeInset
        let asked = EndgameType.time * small
        let needs = EndgameStoryRows.timeWidth(longest: longest, size: asked)
        let tick = min(numbers.lineStroke.width, max(numbers.tickLeast, right - needs - numbers.tickGap))
        let x = tick + numbers.tickGap
        let room = max(0, right - x)
        let size: CGFloat
        if needs <= room {
            size = asked
        } else {
            // The measure rounds up to a whole point and adds two; a hair under keeps it inside.
            let em = EndgameStoryRows.ems(longest)
            size = em > 0 ? max(1, (room.rounded(.down) - 2.01) / em) : asked
        }
        return TimeColumn(tick: tick, x: x, width: room, size: min(asked, size))
    }
    /// The sentence size the look asks for at this text size, before any fit.
    var sentenceAsked: CGFloat { numbers.sentence * type }
    /// Where the transport's glass begins, down the page.
    var glassTop: CGFloat { height - safeBottom - numbers.transportLift - numbers.transport }
    /// The caption slot's top: under the running line.
    var captionTop: CGFloat { numbers.runningLine + numbers.slotGap }
    /// The room a row's sentence has before it would run under the glass: what decides a fit.
    var sentenceSpace: CGFloat {
        height - safeBottom - numbers.transport - numbers.runningLine - 24
    }

    // MARK: - The margin

    /// The board's column line nearest `x`, so type under the board hangs from its lattice. `left`
    /// is the board's first column line, `square` one square, in points.
    static func columnLine(near x: CGFloat, left: CGFloat, square: CGFloat, snap: CGFloat) -> CGFloat {
        guard square > 0 else { return x }
        let line = left + ((x - left) / square).rounded() * square
        return abs(line - x) <= snap ? line : x
    }

    // MARK: - Words

    /// A row's words: one line where they fit, one to a line where they do not.
    func wordLines(_ words: [EndgameRowWord]) -> [[EndgameRowWord]] {
        let total =
            words.reduce(0) { $0 + CGFloat($1.cells.count) * side + tag }
            + numbers.wordGap * CGFloat(max(0, words.count - 1))
        return total <= column || words.count < 2 ? [words] : words.map { [$0] }
    }

    /// The squares' side on one line: a long word's shrink before it runs past the edge.
    func wordSide(_ line: [EndgameRowWord]) -> CGFloat {
        let cells = line.reduce(0) { $0 + $1.cells.count }
        let room = column - tag * CGFloat(line.count) - numbers.wordGap * CGFloat(max(0, line.count - 1))
        return min(side, room / CGFloat(max(1, cells)))
    }

    /// Each word's frame in its row, from the row's top: its tag and squares, one line per pitch.
    func wordFrames(_ words: [EndgameRowWord]) -> [CGRect] {
        var out: [CGRect] = []
        for (l, line) in wordLines(words).enumerated() {
            let s = wordSide(line)
            var x = textX
            for word in line {
                let w = tag + CGFloat(word.cells.count) * s
                out.append(CGRect(x: x, y: CGFloat(l) * pitch, width: w, height: pitch))
                x += w + numbers.wordGap
            }
        }
        return out
    }

    // MARK: - Rows

    /// Every row's height: a word row ROW tall for each line of words; a sentence row and the end
    /// row as set (`sentences`, measured), a row's height until they are.
    func heights(_ rows: [EndgameRow], sentences: [Int: CGFloat]) -> [CGFloat] {
        rows.indices.map { i in
            switch rows[i] {
            case .word(_, _, let words): return pitch * CGFloat(wordLines(words).count)
            case .pick, .end: return sentences[i] ?? pitch
            }
        }
    }

    /// Where in a row the line meets it: a word row through its middle, a sentence through its
    /// first line, so every sentence starts at the same place with its time beside it.
    static func hang(_ row: EndgameRow, height: CGFloat, sentence: CGFloat) -> CGFloat {
        row.isWord ? height / 2 : sentence * 1.22
    }

    /// The point of each row the line meets, down the log.
    func centres(_ rows: [EndgameRow], heights: [CGFloat], sentence: CGFloat) -> [Double] {
        var top: CGFloat = 0
        return rows.indices.map { i in
            defer { top += heights[i] }
            return Double(top + Self.hang(rows[i], height: heights[i], sentence: sentence))
        }
    }

    /// Each row's span down the log, end to end.
    func spans(
        _ rows: [EndgameRow], centres: [Double], heights: [CGFloat], sentence: CGFloat
    ) -> [ClosedRange<CGFloat>] {
        rows.indices.map { i in
            let top = CGFloat(centres[i]) - Self.hang(rows[i], height: heights[i], sentence: sentence)
            return top...(top + heights[i])
        }
    }

    /// The log as drawn, for reading a tap: a word row is one target whose words are frames in it.
    func drawn(
        _ rows: [EndgameRow], centres: [Double], heights: [CGFloat], sentence: CGFloat
    ) -> [EndgameTouch.DrawnRow] {
        let spans = spans(rows, centres: centres, heights: heights, sentence: sentence)
        return rows.indices.map { i in
            guard case .word(_, _, let words) = rows[i] else {
                return EndgameTouch.DrawnRow(span: spans[i], words: nil)
            }
            let top = spans[i].lowerBound
            return EndgameTouch.DrawnRow(
                span: spans[i], words: wordFrames(words).map { $0.offsetBy(dx: 0, dy: top) })
        }
    }

    // MARK: - The line

    /// The line, set once for the room. At LINE of the page, higher if the room's longest sentence
    /// (`longest`, its row's height) would otherwise run under the glass, and low enough for a
    /// full caption above it. It never moves during a play.
    func line(longest: CGFloat, sentence: CGFloat) -> CGFloat {
        let hang = sentence * 1.22
        let glass = glassTop - (longest - hang) + sentence * 0.6
        let asked = max(numbers.runningLine + 40, min(height * CGFloat(numbers.line), glass))
        let over = captionTop + pitch * 0.62
        return Self.line(
            asked: asked,
            three: over + Self.captionCap(base: numbers.sentence, scale: type, deck: false),
            full: over + Self.captionCap(base: numbers.sentence, scale: type, deck: true),
            glass: glass)
    }

    /// Where the page asks, never higher than three caption lines need, and as low as a full
    /// caption needs (two headline lines over a two-line deck) wherever the room's longest row
    /// still clears the glass (`glass`, the lowest line that lets it).
    static func line(asked: CGFloat, three: CGFloat, full: CGFloat, glass: CGFloat) -> CGFloat {
        max(asked, three, min(full, glass))
    }

    /// The caption room's height: from under the running line to the top of the row on the line.
    func captionHeight(line: CGFloat) -> CGFloat {
        max(40, line - captionTop - pitch * 0.62)
    }

    /// SLOT_GAP: between the caption room's two halves, in points.
    static let slotGap: CGFloat = 10

    /// One half of the caption room: its top, from the room's, and its height.
    struct CaptionSlot: Equatable {
        let y: CGFloat
        let height: CGFloat
    }

    /// Half `k` of a caption room `room` tall, 0 on top: two fixed halves, each less half of
    /// SLOT_GAP. Two captions can be up at once, so every caption is set in its half for its whole
    /// life, alone or not, and none changes size mid-read (`EndgameClock.Timeline.slots`).
    static func captionSlot(_ k: Int, room: CGFloat) -> CaptionSlot {
        let half = room / 2
        return CaptionSlot(y: k == 0 ? 0 : half + slotGap / 2, height: half - slotGap / 2)
    }

    // MARK: - The mask

    /// How much of the log shows down the page, top to bottom: none above `top`, coming in over
    /// `fade` to `shut`, held at `shut` to `floor`, then over SETTLE to whole. `shut` is the page
    /// giving way under a caption; with none up it is 1.
    struct Mask: Equatable {
        let top: CGFloat
        let fade: CGFloat
        let shut: Double
        let floor: CGFloat
        static let settle: CGFloat = 9

        /// The log's opacity at a point down the page.
        func opacity(at y: CGFloat) -> Double {
            if y < top { return 0 }
            if y < top + fade { return shut * Double((y - top) / fade) }
            if y < floor { return shut }
            if y < floor + Self.settle { return shut + (1 - shut) * Double((y - floor) / Self.settle) }
            return 1
        }
    }

    /// The running line's fade: the band the page runs under while it moves.
    static let runningFade: CGFloat = 30

    /// The mask in motion: the page runs under its running line with a fade, and gives way under
    /// a caption (`veil`) down to half a row over the line, so the row before the one on the line
    /// is gone whole and never leaves an edge under a caption.
    func movingMask(line: CGFloat, veil: Double) -> Mask {
        let top = numbers.runningLine
        return Mask(
            top: top, fade: Self.runningFade, shut: 1 - veil,
            floor: max(top + Self.runningFade, line - pitch * 0.5 + 2))
    }

    /// The mask for the log as it stands: in motion, or at rest at `y`. At rest a row above the
    /// line is whole or absent, never cut: the page starts on a row's edge, under the lowest row
    /// whose ink would reach into the running line, so a sentence too tall for the room above the
    /// line (a long name on a small phone) is not there at all, and one that fits is set whole,
    /// with no fade over its first line.
    func mask(
        _ rows: [EndgameRow], centres: [Double], heights: [CGFloat], sentence: CGFloat, y: Double,
        line: CGFloat, veil: Double, resting: Bool
    ) -> Mask {
        let moving = movingMask(line: line, veil: veil)
        guard resting else { return moving }
        let edge = restEdge(rows, centres: centres, heights: heights, sentence: sentence, y: y, line: line)
        return Mask(top: edge, fade: 0, shut: moving.shut, floor: max(edge, moving.floor))
    }

    /// Where the page starts at rest, down the page: the top of the highest row above the line
    /// whose ink, and the ink of every row between it and the line, clears the running line.
    /// With none, the top of the row nearest above the line, which then starts the page.
    func restEdge(
        _ rows: [EndgameRow], centres: [Double], heights: [CGFloat], sentence: CGFloat, y: Double,
        line: CGFloat
    ) -> CGFloat {
        guard rows.count == centres.count, rows.count == heights.count else {
            return numbers.runningLine
        }
        let tops = rows.indices.map { i in
            line + CGFloat(centres[i] - y) - Self.hang(rows[i], height: heights[i], sentence: sentence)
        }
        // The rows wholly above the line, nearest first.
        let above = rows.indices.filter { tops[$0] + heights[$0] <= line }.reversed()
        guard let nearest = above.first else { return numbers.runningLine }
        var edge = tops[nearest] + heights[nearest]
        for i in above {
            guard tops[i] + inkInset(rows[i], sentence: sentence) >= numbers.runningLine else { break }
            edge = tops[i]
        }
        return edge
    }

    /// How far into a row its ink starts: a sentence inside the padding it is set with, a word
    /// row's squares in the middle of its pitch.
    func inkInset(_ row: EndgameRow, sentence: CGFloat) -> CGFloat {
        row.isWord ? max(0, (pitch - side) / 2) : sentence * 0.6
    }

    // MARK: - A caption

    /// The most a caption stands tall: three headline lines, or two over a two-line deck.
    static func captionCap(base: CGFloat, scale: CGFloat, deck: Bool) -> CGFloat {
        let size = base * scale
        guard deck else { return 3 * EndgameType.line(size, .headline) + 1 }
        let small = EndgameType.deck(of: base) * scale
        return 2 * EndgameType.line(size, .headline) + size * 0.16
            + 2 * EndgameType.line(small, .prose) + 1
    }

    /// For type at `base` whose tallest sentence does not fit `space`: the share of `base` that
    /// puts it on the next step down the scale. The same share if it fits, or if no step is left.
    static func fit(_ now: CGFloat, base: CGFloat, tallest: CGFloat, space: CGFloat) -> CGFloat {
        guard tallest > space, tallest > 0, base > 0 else { return now }
        let current = EndgameType.step(atMost: base * now)
        let next = EndgameType.below(current)
        guard next < current, next >= EndgameType.control else { return now }
        return next / base
    }

    /// How much caption shows `age` wall seconds after it appeared, with `out` of its fade left.
    /// Its own opacity, and the veil over the page is made from it, so the two never part.
    static func shown(age: Double, out: Double, arrive: Double) -> Double {
        easeOut(age / max(1e-6, arrive)) * dissolve(out)
    }

    /// How much of the page under the slot gives way when `shown` of a caption is up: ahead of
    /// the caption in and behind it out, a cross-fade through the bare ground.
    static func veil(_ shown: Double) -> Double {
        let left = 1 - min(1, max(0, shown))
        return 1 - left * left
    }

    /// Where a caption comes in from: `travel` points below, landing on a row's curve.
    static func arrival(age: Double, arrive: Double, travel: CGFloat = 6) -> CGFloat {
        travel * CGFloat(1 - easeOut(age / max(1e-6, arrive)))
    }

    // MARK: - Ink

    /// A row's ink: full on the line, falling to `quiet` `reach` points from it, eased both ends.
    static func ink(centre: Double, y: Double, quiet: Double, reach: Double) -> Double {
        let x = max(0, 1 - abs(centre - y) / max(1, reach))
        return quiet + (1 - quiet) * x * x * (3 - 2 * x)
    }

    /// A caption's own row while the caption is up (`shown` of it): not drawn while it is whole,
    /// so a moment shows once, and back at its own ink in step with the caption's fade.
    static func underCaption(_ ink: Double, shown: Double) -> Double {
        ink * (1 - min(1, max(0, shown)))
    }

    /// The rows near enough the line to draw.
    static func visible(_ centres: [Double], around y: Double, above: Double, below: Double) -> [Int] {
        centres.indices.filter { centres[$0] > y - above && centres[$0] < y + below }
    }

    // MARK: - The stamp

    /// "+M:SS" lands pressed down from a little large over `press`, stands, and dissolves in the
    /// last quarter of its `life` without moving.
    static func stamp(age: Double, life: Double, press: Double) -> (opacity: Double, scale: Double) {
        let landed = easeOut(age / max(1e-6, press))
        let left = dissolve((life - age) / max(1e-6, life * 0.25))
        return (min(1, landed * 1.25) * left, 1 + 0.14 * (1 - landed))
    }

    // MARK: - Curves

    /// Ease-out cubic over 0 to 1: a row's glide, a caption's arrival.
    static func easeOut(_ x: Double) -> Double {
        let inv = 1 - min(1, max(0, x))
        return 1 - inv * inv * inv
    }

    /// Eased at both ends, so nothing starts or stops for the eye to catch.
    static func dissolve(_ x: Double) -> Double {
        let x = min(1, max(0, x))
        return x * x * (3 - 2 * x)
    }
}
