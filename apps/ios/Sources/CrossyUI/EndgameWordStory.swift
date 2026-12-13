// Story, iOS's word view, as data (design/post-game/ENDGAME-SURFACE.md section 5): one word's
// keystrokes cut into goes, the word as each go left it, one person's back-to-back goes merged
// into a row, the Steady replay clock, and the tape that is that clock's time axis. Pure over the
// play log.
//
// A go is presentation: one person's run of keystrokes in the word, unbroken by anyone else or by
// GO_GAP of solve-clock quiet. Story groups what the device holds and changes no pick and no
// sentence.

import CrossyCopy
import CrossyProtocol
import Foundation

/// Story's numbers (ENDGAME-SURFACE.md section 7, part "word"). Provisional, from the prototype.
enum EndgameStoryNumbers {
    /// Solve-clock quiet that ends a go (TAKE_GAP).
    static let goGap = 20.0
    /// A keystroke in a word's replay (WORD_STEP).
    static let wordStep = 0.25
    /// A change of go in a word's replay (GO_BEAT).
    static let goBeat = 0.25
    /// The longest a word's replay runs (WORD_CAP).
    static let wordCap = 12.0
    /// The longest one row's go runs when its row is tapped, its lead beat and closing step
    /// included (ROW_CAP). A longer row takes a shorter step and beat to fit.
    static let rowCap = 2.0
    /// The shortest step a long replay takes (WORD_FLOOR).
    static let wordFloor = 0.08
    /// The ink of letters a go left alone (REST_INK).
    static let restInk = 0.2
    /// The ink of rows not played yet (AHEAD).
    static let ahead = 0.4
    /// The ink of ticks not played yet (TAPE_AHEAD).
    static let tapeAhead = 0.3
    /// A tick's height, in points (TICK).
    static let tick: CGFloat = 24
    /// A row's squares, at most, in points (WORD_SQUARE).
    static let wordSquare: CGFloat = 26
}

// MARK: - Goes

struct EndgameWordStory: Equatable {
    /// One person's run of keystrokes in the word.
    struct Go: Equatable, Identifiable {
        let id: Int
        let userId: String
        /// Indices into `keys`.
        let range: Range<Int>
        /// The solve clock at its first and last keystroke.
        let at: Double
        let last: Double
    }

    /// One square of the word after a go.
    enum Mark: Equatable {
        case empty
        /// A letter this go did not touch.
        case stands(String, correct: Bool, by: String)
        /// A letter this go left standing.
        case typed(String, correct: Bool)
        /// This go erased the letter and left the square empty.
        case erased(String)
    }

    /// One letter's stay in one square: from the keystroke that wrote it to the one that ended it.
    struct Band: Equatable {
        let square: Int
        /// The keystroke that wrote it, and the one that ended it (`keys.count` if it stands).
        let from: Int
        let to: Int
        let correct: Bool
    }

    let clue: EndgameClue
    let cells: [Int]
    /// The word's keystrokes, in order.
    let keys: [EndgameKeystroke]
    let goes: [Go]
    /// The word after each go, one mark a square.
    let after: [[Mark]]
    let bands: [Band]
    /// When the log says the word was finished: its word row's time.
    let finishedAt: Double?

    init(replay: EndgameWordReplay, finishedAt: Double?, goGap: Double = EndgameStoryNumbers.goGap) {
        clue = replay.clue
        cells = replay.cells
        let keys = replay.keystrokes
        self.keys = keys
        self.finishedAt = finishedAt
        let place = Dictionary(replay.cells.enumerated().map { ($1, $0) }, uniquingKeysWith: { a, _ in a })

        var goes: [Go] = []
        let starts = Set(EndgameSteadyClock.goStarts(keys, goGap: goGap))
        var start = 0
        for i in keys.indices where i + 1 == keys.count || starts.contains(i + 1) {
            goes.append(
                Go(
                    id: goes.count, userId: keys[start].userId, range: start..<(i + 1),
                    at: keys[start].atSeconds, last: keys[i].atSeconds))
            start = i + 1
        }
        self.goes = goes

        var standing = [EndgameKeystroke?](repeating: nil, count: replay.cells.count)
        var wroteAt = [Int](repeating: 0, count: replay.cells.count)
        var after: [[Mark]] = []
        var bands: [Band] = []
        for go in goes {
            var touched: [Int: Mark] = [:]
            for i in go.range {
                let e = keys[i]
                guard let square = place[e.cell] else { continue }
                if let before = standing[square], let letter = before.value {
                    bands.append(Band(square: square, from: wroteAt[square], to: i, correct: before.correct))
                    if e.value == nil { touched[square] = .erased(letter) }
                }
                if let value = e.value {
                    standing[square] = e
                    wroteAt[square] = i
                    touched[square] = .typed(value, correct: e.correct)
                } else {
                    standing[square] = nil
                }
            }
            after.append(
                standing.indices.map { square in
                    if let mark = touched[square] { return mark }
                    guard let e = standing[square], let value = e.value else { return .empty }
                    return .stands(value, correct: e.correct, by: e.userId)
                })
        }
        for square in standing.indices {
            guard let e = standing[square], e.value != nil else { continue }
            bands.append(Band(square: square, from: wroteAt[square], to: keys.count, correct: e.correct))
        }
        self.after = after
        self.bands = bands
    }

    /// The go a step sits in: the one that holds the last keystroke landed. Nil before the first.
    func go(atStep step: Int) -> Int? {
        guard step > 0, !keys.isEmpty else { return nil }
        return goes.firstIndex { $0.range.contains(min(step, keys.count) - 1) }
    }

    /// A wrong letter appeared in this go, or one was replaced or erased in it.
    func eventful(_ go: Int) -> Bool {
        let range = goes[go].range
        return bands.contains { !$0.correct && (range.contains($0.from) || range.contains($0.to)) }
    }

    var firstAt: Double? { keys.first?.atSeconds }
    var lastAt: Double? { keys.last?.atSeconds }
    /// Someone typed in the word after the log has it finished.
    var changedAfterFinish: Bool {
        guard let finishedAt, let lastAt else { return false }
        return lastAt > finishedAt + 0.5
    }
}

// MARK: - The rows, back-to-back goes merged

/// The page's rows. Consecutive goes by one person merge into one row when no wrong letter
/// appeared or was fixed in any of them. A row always remains where the word changed hands, where
/// a wrong letter appeared and where one was fixed.
struct EndgameStoryRows: Equatable {
    struct Row: Equatable, Identifiable {
        let id: Int
        /// The goes in this row: indices into the story's goes.
        let goes: Range<Int>
        let userId: String
        /// Indices into the story's keys, first to last.
        let range: Range<Int>
        /// The solve clock at its first and last keystroke.
        let at: Double
        let last: Double
        /// The word as the row's last go left it. Every letter the row typed is its own.
        let marks: [EndgameWordStory.Mark]

        /// The row's time: one go's, or the span of the goes merged into it, first to last. A
        /// merged row says nothing else about being one.
        func time(_ clock: (Double) -> String) -> String {
            goes.count > 1 ? Copy.endgame.word.span(first: clock(at), last: clock(last)) : clock(at)
        }
    }

    let rows: [Row]

    init(story: EndgameWordStory) {
        var groups: [Range<Int>] = []
        for i in story.goes.indices {
            if let open = groups.last, story.goes[open.lowerBound].userId == story.goes[i].userId,
                !story.eventful(i), open.allSatisfy({ !story.eventful($0) })
            {
                groups[groups.count - 1] = open.lowerBound..<(i + 1)
            } else {
                groups.append(i..<(i + 1))
            }
        }
        rows = groups.enumerated().map { id, group in
            let first = story.goes[group.lowerBound]
            let last = story.goes[group.upperBound - 1]
            var marks = story.after[group.upperBound - 1]
            // A letter an earlier go of the row typed, still standing, is the row's own.
            for go in group.dropLast() {
                for (square, mark) in story.after[go].enumerated() {
                    switch (mark, marks[square]) {
                    case (.typed, .stands(let letter, let correct, _)):
                        marks[square] = .typed(letter, correct: correct)
                    case (.erased(let letter), .empty):
                        marks[square] = .erased(letter)
                    default:
                        break
                    }
                }
            }
            return Row(
                id: id, goes: group, userId: first.userId,
                range: first.range.lowerBound..<last.range.upperBound, at: first.at, last: last.last,
                marks: marks)
        }
    }

    /// The row a step sits in. Nil before the first keystroke.
    func row(atStep step: Int, in story: EndgameWordStory) -> Int? {
        guard let go = story.go(atStep: step) else { return nil }
        return rows.firstIndex { $0.goes.contains(go) }
    }

    /// The row Story marks: while a row's go plays on its own, that row from its first step (the
    /// step at the go's start would otherwise sit in the row before); else the row the step is in.
    /// None at rest.
    func marked(step: Int, replaying: Int?, atRest: Bool, in story: EndgameWordStory) -> Int? {
        if atRest { return nil }
        return replaying ?? row(atStep: step, in: story)
    }

    /// A time as the column sets it: a span on two lines, broken before its last time, so the
    /// column is a word wider for it and not a whole time wider. One go's time is one line.
    static func lines(ofTime time: String) -> [String] {
        guard let cut = time.range(of: " ", options: .backwards) else { return [time] }
        return [String(time[..<cut.lowerBound]), String(time[cut.upperBound...])]
    }

    /// One column for every row's time: as wide as the widest line any of them sets.
    static func timeWidth(times: [String], size: CGFloat) -> CGFloat {
        times.flatMap(lines(ofTime:)).map { timeWidth(longest: $0, size: size) }.max() ?? 0
    }

    /// The width of one line of time, set in tabular figures at `size`.
    static func timeWidth(longest: String, size: CGFloat) -> CGFloat {
        (ems(longest) * size + 2).rounded(.up)
    }

    /// A line of time's width in ems, in tabular figures.
    static func ems(_ line: String) -> CGFloat {
        CGFloat(line.reduce(0.0) { sum, c in
            sum + (c.isNumber ? 0.62 : c == ":" ? 0.28 : c == " " ? 0.24 : 0.55)
        })
    }
}

// MARK: - The Steady clock

/// Story's replay clock: the playhead keeps one speed. Every keystroke takes one step; a change of
/// go costs one beat; nothing else pauses. A replay that would run past the cap takes a shorter
/// step for the whole of it, down to a floor, so its rate holds from the first keystroke to the
/// last, and from wherever it resumes. Times are play seconds: the speed scales them.
struct EndgameSteadyClock: Equatable {
    /// The step every keystroke takes in this replay, after the cap.
    let step: Double
    let beat: Double
    /// Whether each keystroke opens a go.
    let opens: [Bool]

    init(
        keys: [EndgameKeystroke], goGap: Double = EndgameStoryNumbers.goGap,
        step: Double = EndgameStoryNumbers.wordStep, beat: Double = EndgameStoryNumbers.goBeat,
        cap: Double = EndgameStoryNumbers.wordCap
    ) {
        var opens = [Bool](repeating: false, count: keys.count)
        for i in Self.goStarts(keys, goGap: goGap) { opens[i] = true }
        self.opens = opens
        self.beat = beat
        let n = Double(max(1, keys.count))
        let beats = Double(max(0, opens.filter { $0 }.count - 1)) * beat
        let fits = (cap - beats) / n
        self.step =
            n * step + beats > cap ? min(step, max(EndgameStoryNumbers.wordFloor, fits)) : step
    }

    /// A clock on the same goes at another pace.
    init(opens: [Bool], step: Double, beat: Double) {
        self.opens = opens
        self.step = step
        self.beat = beat
    }

    /// The keystrokes that open a go: the first, and any by another person than the one before or
    /// after `goGap` seconds or more of solve-clock quiet.
    static func goStarts(_ keys: [EndgameKeystroke], goGap: Double) -> [Int] {
        keys.indices.filter { i in
            i == 0 || keys[i].userId != keys[i - 1].userId
                || keys[i].atSeconds - keys[i - 1].atSeconds >= goGap
        }
    }

    /// A go's beat as a share of one keystroke's step: on the tape, the gap between two goes.
    var beatRatio: Double { step > 0 ? beat / step : 0 }

    /// Seconds from a run's start to each keystroke from `from` up to `to` (the word's end when
    /// nil). The first lands one step in, and a beat later if it opens a go.
    func lands(from: Int, to: Int? = nil) -> [Double] {
        let end = min(to ?? opens.count, opens.count)
        guard from < end else { return [] }
        var t = 0.0
        return (max(0, from)..<end).map { i in
            t += step + (opens[i] && i > 0 ? beat : 0)
            return t
        }
    }

    /// How long a run from `from` to `to` lasts: its last landing and a closing step to see it.
    func duration(from: Int, to: Int? = nil) -> Double {
        (lands(from: from, to: to).last ?? 0) + step
    }

    /// Keystrokes landed `elapsed` seconds into a run from `from` to `to`.
    func step(elapsed: Double, from: Int, to: Int? = nil) -> Int {
        from + lands(from: from, to: to).filter { $0 <= elapsed + 1e-9 }.count
    }

    /// The playhead as a position: whole keystrokes landed, and how far the next is on its way.
    /// Past the last landing the run's closing step carries it on, from the last keystroke's
    /// count to one past it, so the run ends with the playhead across its last bar.
    func position(elapsed: Double, from: Int, to: Int? = nil) -> Double {
        let lands = lands(from: from, to: to)
        let landed = lands.filter { $0 <= elapsed + 1e-9 }.count
        guard landed < lands.count else {
            let last = lands.last ?? 0
            let closing = step > 0 ? (elapsed - last) / step : 1
            return Double(from + lands.count) + min(1, max(0, closing))
        }
        let before = landed == 0 ? 0 : lands[landed - 1]
        let next = lands[landed]
        let f = next > before ? (elapsed - before) / (next - before) : 1
        return Double(from + landed) + min(1, max(0, f))
    }
}

// MARK: - A row's go, replayed on its own

/// What a tap on a row plays: the row's go (or merged goes) from its first keystroke to its end,
/// at Story's step and beat, a beat in and a closing step out. A run longer than ROW_CAP takes a
/// shorter step and beat together, so it keeps its shape and fits.
struct EndgameRowReplay: Equatable {
    let row: Int
    /// The board's step at the go's start, and at its end.
    let from: Int
    let to: Int
    /// The pace it runs at.
    let clock: EndgameSteadyClock

    init(
        row: EndgameStoryRows.Row, clock word: EndgameSteadyClock,
        step: Double = EndgameStoryNumbers.wordStep, beat: Double = EndgameStoryNumbers.goBeat,
        cap: Double = EndgameStoryNumbers.rowCap
    ) {
        self.row = row.id
        from = row.range.lowerBound
        to = row.range.upperBound
        let natural = EndgameSteadyClock(opens: word.opens, step: step, beat: beat)
        let length = natural.duration(from: from, to: to)
        let fit = length > cap ? cap / length : 1
        clock = EndgameSteadyClock(opens: word.opens, step: step * fit, beat: beat * fit)
    }

    var duration: Double { clock.duration(from: from, to: to) }
}

/// What a tap on a row does to Story's replay.
enum EndgameRowTap: Equatable {
    /// Jump to the go's start and play it, to pause at its end.
    case play
    /// The row's go is playing: go straight to its end.
    case skip
    /// Reduce Motion or VoiceOver: land on the go's end, nothing travelling.
    case land

    /// `replaying` is the row whose go plays now, if any; `instant` is Reduce Motion or VoiceOver.
    static func decide(tapped row: Int, replaying: Int?, instant: Bool) -> EndgameRowTap {
        if instant { return .land }
        return replaying == row ? .skip : .play
    }
}

// MARK: - The tape

/// Where each keystroke's tick sits on the tape, and the one rule for which ticks are played: a
/// tick is played once the playhead has reached its leading edge, and goes dark once a scrub is
/// back behind it. The ticks are evenly spaced and a change of go is a gap as wide as the beat is
/// to the step, so the tape is the Steady clock's time axis and the playhead keeps one speed.
struct EndgameTapeLayout: Equatable {
    struct Tick: Equatable {
        let x: CGFloat
        let width: CGFloat
    }

    /// Room before the first tick, where the playhead stands before anything has landed.
    static let lead: CGFloat = 5

    let ticks: [Tick]
    let width: CGFloat

    init(story: EndgameWordStory, fit: CGFloat, beat: Double) {
        let lead = Self.lead
        let n = CGFloat(max(1, story.keys.count))
        let breaks = CGFloat(max(0, story.goes.count - 1))
        let pitch = min(22, max(0.8, (fit - lead) / (n + breaks * CGFloat(beat))))
        let gap = pitch * CGFloat(beat)
        let bar = pitch >= 5 ? pitch - 2 : pitch >= 2.4 ? pitch - 0.8 : pitch
        var ticks: [Tick] = []
        var x = lead
        for go in story.goes {
            for _ in go.range {
                ticks.append(Tick(x: x, width: bar))
                x += pitch
            }
            x += gap
        }
        self.ticks = ticks
        width = max(0, x - gap - (pitch - bar))
    }

    func played(_ i: Int, head: CGFloat) -> Bool { ticks[i].x <= head }

    /// Ticks played with the playhead at `x`: the first ones, since the ticks run left to right.
    func step(at x: CGFloat) -> Int {
        var lo = 0
        var hi = ticks.count
        while lo < hi {
            let mid = (lo + hi) / 2
            if played(mid, head: x) { lo = mid + 1 } else { hi = mid }
        }
        return lo
    }

    /// The end of a step's last bar: where the playhead parks once that step's go has played.
    func barEnd(_ step: Int) -> CGFloat {
        guard step > 0, !ticks.isEmpty else { return 0 }
        let tick = ticks[min(step, ticks.count) - 1]
        return tick.x + tick.width
    }

    /// The playhead at a paced position: on the leading edge of the last tick landed, travelling
    /// to the next one's, which it reaches as that keystroke lands. After the run's last landing
    /// (at `closesAt`, the word's end when nil) the closing step carries it across that bar to its
    /// end. A run that `leavesFrom` a step sets off from the end of that step's bar, where a go's
    /// replay parked it, not from its leading edge.
    func x(at position: Double, closesAt: Int? = nil, leavesFrom: Int? = nil) -> CGFloat {
        guard !ticks.isEmpty else { return 0 }
        func edge(_ step: Int) -> CGFloat { step > 0 ? ticks[min(step, ticks.count) - 1].x : 0 }
        let end = min(closesAt ?? ticks.count, ticks.count)
        let whole = max(0, Int(position.rounded(.down)))
        guard whole < end else {
            let from = edge(end)
            let closing = CGFloat(min(1, max(0, position - Double(end))))
            return from + (barEnd(end) - from) * closing
        }
        let from = whole > 0 && whole == leavesFrom ? barEnd(whole) : edge(whole)
        let to = edge(whole + 1)
        let x = from + (to - from) * CGFloat(min(1, max(0, position - Double(whole))))
        // Short of the landing, the next tick stays dark, whatever the rounding.
        return min(x, to.nextDown)
    }

    /// Where the playhead stands: under a thumb, never past the last bar's end; at rest, with the
    /// word whole, on that end; in a run or parked at a go's end, at its paced position.
    func head(
        position: Double, thumb: CGFloat?, atRest: Bool, closesAt: Int? = nil, leavesFrom: Int? = nil
    ) -> CGFloat {
        if let thumb { return min(width, max(0, thumb)) }
        if atRest { return width }
        return x(at: position, closesAt: closesAt, leavesFrom: leavesFrom)
    }
}

/// The label over the playhead: centred on it where there is room, and kept inside the tape, its
/// width as well as its place, so a long name is cut rather than run past the edge.
enum EndgameStoryRiding {
    static func width(_ width: CGFloat, within: CGFloat) -> CGFloat {
        max(0, min(width, within))
    }

    static func offset(x: CGFloat, width: CGFloat, within: CGFloat) -> CGFloat {
        min(max(0, x - width / 2), max(0, within - width))
    }
}

// MARK: - Previous and next word

/// Where a word sits in the order the log meets the words, and its neighbours. A ring.
struct EndgameWordRing: Equatable {
    let previous: EndgameClue
    let next: EndgameClue

    init?(order: [EndgameClue], at clue: EndgameClue) {
        guard let i = order.firstIndex(of: clue) else { return nil }
        previous = order[(i - 1 + order.count) % order.count]
        next = order[(i + 1) % order.count]
    }
}

// MARK: - One word's parts, built once

/// What Story reads for one word: its replay, its goes, its rows and its clock.
struct EndgameStoryParts {
    let replay: EndgameWordReplay
    let story: EndgameWordStory
    let rows: EndgameStoryRows
    let clock: EndgameSteadyClock
    var count: Int { story.keys.count }

    /// `rows` are the log's rows: the word was finished at the first word row that holds it.
    init(word: EndgameWord, log: EndgamePlayLog, rows: [EndgameRow]) {
        replay = EndgameWordReplay(clue: word.clue, cells: word.cells, log: log)
        let finishedAt = rows.first { row in
            if case .word(_, _, let words) = row { return words.contains { $0.clue == word.clue } }
            return false
        }?.t
        story = EndgameWordStory(replay: replay, finishedAt: finishedAt)
        self.rows = EndgameStoryRows(story: story)
        clock = EndgameSteadyClock(keys: story.keys)
    }
}

/// Each word's parts, built the first time the word opens.
@MainActor
final class EndgameStoryCache {
    private var parts: [EndgameClue: EndgameStoryParts] = [:]

    func parts(_ word: EndgameWord, log: EndgamePlayLog, rows: [EndgameRow]) -> EndgameStoryParts {
        if let made = parts[word.clue] { return made }
        let made = EndgameStoryParts(word: word, log: log, rows: rows)
        parts[word.clue] = made
        return made
    }
}

// MARK: - What Story says

enum EndgameStoryText {
    /// The word's labelled times: its first letter, when the log has it finished, and its last
    /// keystroke if anyone touched it after that and the clock reads it differently.
    static func times(of story: EndgameWordStory, clock: (Double) -> String) -> String {
        var parts: [String] = []
        if let first = story.firstAt { parts.append(Copy.endgame.word.firstLetter(time: clock(first))) }
        let finished = story.finishedAt.map(clock)
        if let finished { parts.append(Copy.endgame.word.finishedAt(time: finished)) }
        if story.changedAfterFinish, let last = story.lastAt.map(clock), last != finished {
            parts.append(Copy.endgame.word.lastChange(time: last))
        }
        return parts.joined(separator: " \u{00B7} ")
    }

    /// A name to show: the roster's, unless it is blank.
    static func shown(_ name: String?) -> String? {
        guard let name, !name.trimmingCharacters(in: .whitespaces).isEmpty else { return nil }
        return name
    }

    /// A go's stamp over the playhead: its time, and who.
    static func stamp(time: String, name: String?) -> String {
        guard let name = shown(name) else { return time }
        return Copy.endgame.word.stamp(time: time, name: name)
    }

    /// The play button's spoken label: Pause while anything plays. Held part way through the
    /// word, Play goes on from the playhead; at the top or with the word whole, it replays it.
    static func playLabel(running: Bool, step: Int, count: Int, label: String) -> String {
        if running { return Copy.endgame.word.pauseReplay }
        if step > 0, step < count { return Copy.endgame.word.resumeReplay }
        return Copy.endgame.word.replay(label: label)
    }

    /// What a screen reader says for the head: the word's name, then its clue.
    static func heading(label: String, clue: String?) -> String {
        guard let clue, !clue.isEmpty else { return label }
        return Copy.endgame.word.heading(label: label, clue: clue)
    }
}
