// The Studio's moving grid and its frame, as numbers with no view in them.
//
// StudioScene is what the grid shows of its letters and black squares while they change: how far
// in each letter is, how fresh, how black each square. Whoever changes the puzzle says what
// changed; time does the rest. Every value moves toward where it should be from where it is, so
// anything may change its mind halfway and nothing jumps. It is the web's scene
// (apps/web/src/studio/motion/scene.ts) for the phone.
//
// StudioFillStory and StudioFillPlay are the web's fillStory.ts and letterPlay.ts: what each step
// of autofill's search did to the letters, played close behind a search that is running, and in a
// given time once it is over, slowly where a letter went in for good.
//
// StudioLayout is the screen's bands: the grid's window, the card, the keys and the bottom row, on
// the solving room's own numbers (SolveClassMetrics).

import CoreGraphics
import Foundation

// MARK: - The scene

public struct StudioScene: Equatable, Sendable {
    public struct Square: Equatable, Sendable {
        /// The letter drawn, and how far in it is, nought to one.
        public var letter = ""
        public var ink: CGFloat = 0
        /// One when the letter has just arrived, then down to nought.
        public var fresh: CGFloat = 0
        /// Nought for a letter autofill holds or suggests, one for the maker's own.
        public var own: CGFloat = 1
        /// A word that was tried and came straight out leaves its letter here, faint and brief.
        public var ghost = ""
        public var ghostInk: CGFloat = 0
        /// The light on a square whose entry was just filled.
        public var light: CGFloat = 0
        /// How black the square is, and one just after it was set by hand.
        public var black: CGFloat = 0
        public var pop: CGFloat = 0
        /// One for a black square that is a suggestion, which is loose in its square, and nought for
        /// the maker's, which fills it.
        public var loose: CGFloat = 0

        var wanted = ""
        /// Where `own` is going.
        public internal(set) var ownTo: CGFloat = 1
        var blackTo: CGFloat = 0
        var looseTo: CGFloat = 0

        /// How much of the square a black square takes, side by side, at this moment.
        public var side: CGFloat { black * (1 - loose * (1 - StudioScene.loose)) }

        /// Nothing about it is on its way anywhere.
        public var isStill: Bool {
            ink == (wanted.isEmpty ? 0 : 1) && fresh == 0 && own == ownTo && ghostInk == 0 && light == 0
                && black == blackTo && pop == 0 && loose == looseTo
        }
    }
    private enum Change: Equatable, Sendable {
        case letter(String, own: Bool)
        case own(Bool)
        case black(Bool, loose: Bool)
        var isLetter: Bool { if case .letter = self { true } else { false } }
        var isBlack: Bool { if case .black = self { true } else { false } }
    }
    private struct Waiting: Equatable, Sendable {
        let at: Double
        let square: Int
        let change: Change
    }

    /// How much of its square a suggested black square takes, side by side: the website's own.
    public static let loose: CGFloat = 13 / 18

    public private(set) var squares: [Square]
    /// Milliseconds since it began.
    public private(set) var now: Double = 0
    private var waiting: [Waiting] = []
    private var moving: Set<Int> = []

    public init(count: Int) { squares = Array(repeating: Square(), count: max(0, count)) }

    /// The letter a square holds or is about to: what counts as there.
    public func letter(_ square: Int) -> String {
        waiting.last { $0.square == square && $0.change.isLetter }.flatMap { w in
            if case .letter(let l, _) = w.change { return l }
            return nil
        } ?? squares[square].wanted
    }
    public func isBlack(_ square: Int) -> Bool { squares[square].blackTo == 1 }
    public func isLoose(_ square: Int) -> Bool { isBlack(square) && squares[square].looseTo == 1 }
    public var still: Bool { waiting.isEmpty && moving.isEmpty }

    // MARK: Saying what changed

    /// Everything where it should be, with no movement.
    public mutating func set(
        letters: [String], suggested: Set<Int>, blocks: Set<Int>, loose: Set<Int> = []
    ) {
        waiting = []
        moving = []
        for q in squares.indices {
            var s = Square()
            s.letter = q < letters.count ? letters[q] : ""
            s.wanted = s.letter
            s.ink = s.letter.isEmpty ? 0 : 1
            s.own = suggested.contains(q) ? 0 : 1
            s.ownTo = s.own
            s.black = blocks.contains(q) ? 1 : 0
            s.blackTo = s.black
            s.loose = loose.contains(q) ? 1 : 0
            s.looseTo = s.loose
            squares[q] = s
        }
    }

    /// Put a letter in, or take it out with "". The last word on a square wins. `from`: how far in
    /// it starts, for a letter typed by hand, which is there at the press.
    public mutating func write(_ square: Int, _ letter: String, own: Bool, delay: Double = 0, from: CGFloat = 0) {
        guard squares.indices.contains(square) else { return }
        if delay > 0 {
            waiting.append(Waiting(at: now + delay, square: square, change: .letter(letter, own: own)))
            return
        }
        waiting.removeAll { $0.square == square && $0.change.isLetter }
        put(square, letter, own)
        if from > 0, !letter.isEmpty {
            squares[square].ink = max(squares[square].ink, from)
            squares[square].own = own ? 1 : 0
        }
    }
    private mutating func put(_ q: Int, _ letter: String, _ own: Bool) {
        moving.insert(q)
        squares[q].wanted = letter
        guard !letter.isEmpty else { return }
        squares[q].ownTo = own ? 1 : 0
        guard letter != squares[q].letter || squares[q].ink < 0.02 else { return }
        // A letter over another starts again, but not from nothing: a square that keeps changing
        // stays faint and does not flash.
        squares[q].ink *= squares[q].letter.isEmpty ? 1 : 0.35
        if squares[q].ink < 0.02 { squares[q].own = own ? 1 : 0 }
        squares[q].letter = letter
        squares[q].fresh = 1
    }
    /// A suggested letter becomes the maker's, or the other way.
    public mutating func keep(_ square: Int, own: Bool, delay: Double = 0) {
        guard squares.indices.contains(square) else { return }
        if delay > 0 {
            waiting.append(Waiting(at: now + delay, square: square, change: .own(own)))
            return
        }
        waiting.removeAll { $0.square == square && $0.change == .own(!own) }
        moving.insert(square)
        squares[square].ownTo = own ? 1 : 0
        if own { squares[square].light = max(squares[square].light, 0.5) }
    }
    /// A black square in or out. `loose`: it is a suggestion. One that is there already goes from loose
    /// to whole, or back.
    public mutating func blacken(
        _ square: Int, _ on: Bool, loose: Bool = false, delay: Double = 0, pops: Bool = true
    ) {
        guard squares.indices.contains(square) else { return }
        if delay > 0 {
            waiting.append(Waiting(at: now + delay, square: square, change: .black(on, loose: loose)))
            return
        }
        waiting.removeAll { $0.square == square && $0.change.isBlack }
        moving.insert(square)
        let wasThere = squares[square].black > 0
        squares[square].blackTo = on ? 1 : 0
        // One on its way out goes as it was.
        if on { squares[square].looseTo = loose ? 1 : 0 }
        if !wasThere { squares[square].loose = squares[square].looseTo }
        if on, pops, !loose, !wasThere { squares[square].pop = 1 }
    }
    /// A word that did not last: its letters show for a moment in the squares that are empty.
    public mutating func whisper(_ list: [Int], _ word: String, _ strength: CGFloat) {
        for (q, c) in zip(list, word) where squares.indices.contains(q) && squares[q].wanted.isEmpty {
            squares[q].ghost = String(c)
            squares[q].ghostInk = max(squares[q].ghostInk, strength)
            moving.insert(q)
        }
    }
    public mutating func shine(_ list: [Int], _ strength: CGFloat) {
        for q in list where squares.indices.contains(q) {
            squares[q].light = max(squares[q].light, strength)
            moving.insert(q)
        }
    }

    // MARK: Time

    private static func toward(_ v: CGFloat, _ to: CGFloat, _ dt: Double, _ ms: Double) -> CGFloat {
        let next = to + (v - to) * CGFloat(exp(-dt / ms))
        return abs(next - to) < 0.004 ? to : next
    }
    /// `dt` in milliseconds.
    public mutating func step(_ dt: Double) {
        now += dt
        if waiting.contains(where: { $0.at <= now }) {
            let due = waiting.filter { $0.at <= now }
            waiting.removeAll { $0.at <= now }
            for w in due {
                switch w.change {
                case .letter(let l, let own): put(w.square, l, own)
                case .own(let own): keep(w.square, own: own)
                case .black(let on, let loose): blacken(w.square, on, loose: loose)
                }
            }
        }
        for q in moving {
            var s = squares[q]
            let here = !s.wanted.isEmpty
            s.ink = Self.toward(s.ink, here ? 1 : 0, dt, here ? 60 : 110)
            if !here, s.ink == 0 { s.letter = "" }
            s.fresh = Self.toward(s.fresh, 0, dt, 320)
            s.light = Self.toward(s.light, 0, dt, 320)
            s.ghostInk = Self.toward(s.ghostInk, 0, dt, 120)
            s.own = Self.toward(s.own, s.ownTo, dt, 90)
            s.black = Self.toward(s.black, s.blackTo, dt, 55)
            s.pop = Self.toward(s.pop, 0, dt, 110)
            s.loose = Self.toward(s.loose, s.looseTo, dt, 60)
            squares[q] = s
            if s.isStill { moving.remove(q) }
        }
    }
    /// Everything at its end at once: Reduce Motion's form of whatever was on its way.
    public mutating func settle() {
        for w in waiting {
            switch w.change {
            case .letter(let l, let own): put(w.square, l, own)
            case .own(let own): keep(w.square, own: own)
            case .black(let on, let loose): blacken(w.square, on, loose: loose, pops: false)
            }
        }
        waiting = []
        for q in squares.indices {
            var s = squares[q]
            s.letter = s.wanted
            s.ink = s.wanted.isEmpty ? 0 : 1
            s.fresh = 0
            s.light = 0
            s.ghostInk = 0
            s.own = s.ownTo
            s.black = s.blackTo
            s.loose = s.looseTo
            s.pop = 0
            squares[q] = s
        }
        moving = []
    }
}

// MARK: - A fill's story

/// What each step of autofill's search did to the letters, in order, as the desk tells it
/// (packages/studio-desk/src/host/story.ts).
public struct StudioFillStory: Equatable, Sendable {
    public struct Step: Equatable, Sendable {
        /// A word that left a crossing entry with nothing.
        public var dead: Bool
        /// The entry it is about, by its place in `slots`, or -1.
        public var slot: Int
        /// A square, and its letter from this step on: "" when it was taken out.
        public var changes: [Change]
        public var word: String
    }
    public struct Change: Equatable, Sendable {
        public var square: Int
        public var letter: String
    }
    public private(set) var steps: [Step] = []
    /// Each entry's squares.
    public var slots: [[Int]] = []
    /// By square: the step at which it took the letter it has at the end, or -1. Known once the
    /// search is over.
    public var settled: [Int] = []

    public init() {}

    /// Numbers end to end. A step is: 1 for a dead word and else 0, the entry, how many squares
    /// changed, a square and a letter's code for each, the word's length and its letters' codes.
    public mutating func feed(_ n: [Int]) {
        var i = 0
        while i + 2 < n.count {
            let dead = n[i] == 1, slot = n[i + 1], count = n[i + 2]
            i += 3
            guard count >= 0, i + count * 2 < n.count else { return }
            var changes: [Change] = []
            for k in 0..<count {
                let code = n[i + k * 2 + 1]
                changes.append(Change(square: n[i + k * 2], letter: code == 0 ? "" : String(UnicodeScalar(UInt8(clamping: code)))))
            }
            i += count * 2
            let length = n[i]
            i += 1
            guard length >= 0, i + length <= n.count else { return }
            let word = String(String.UnicodeScalarView(n[i..<(i + length)].map { UnicodeScalar(UInt8(clamping: $0)) }))
            i += length
            steps.append(Step(dead: dead, slot: slot, changes: changes, word: word))
        }
    }

    /// When to play each step from `from` to the last, in milliseconds, with `ms` for all of them.
    /// Every step is played and none is out of order. The time goes to the steps whose letters
    /// lasted; a run of words that were tried and taken out is quick however long it was.
    public func schedule(from: Int, ms: Double) -> [Double] {
        let count = max(0, steps.count - from)
        var lasting = [Int](repeating: 0, count: count)
        for at in settled where at >= from && at - from < count { lasting[at - from] += 1 }
        var at = [Double](repeating: 0, count: count)
        var total = 0.0, run = 0
        func closeRun(_ end: Int, _ at: inout [Double], _ total: inout Double, _ run: inout Int) {
            guard run > 0 else { return }
            let share = min(2.4, 0.3 * log2(1 + Double(run))) / Double(run)
            for i in (end - run)..<end {
                total += share
                at[i] = total
            }
            run = 0
        }
        for i in 0..<count {
            if lasting[i] == 0 {
                run += 1
                continue
            }
            closeRun(i, &at, &total, &run)
            total += 1 + 0.12 * Double(lasting[i])
            at[i] = total
        }
        closeRun(count, &at, &total, &run)
        if total > 0 { for i in 0..<count { at[i] *= ms / total } }
        return at
    }
}

/// Plays a story into a scene.
public struct StudioFillPlay: Equatable, Sendable {
    /// How far behind the search the letters are, in milliseconds: near enough to be live, far
    /// enough for a letter to come in and go out as one movement.
    public static let behind = 420.0
    /// Between one letter of a word and the next.
    public static let letter = 20.0
    /// How long the last letters take, once the search is over.
    public static func finishTime(letters: Int) -> Double { min(2300, 600 + Double(letters) * 9) }

    public var story = StudioFillStory()
    /// The next step to play.
    public private(set) var at = 0
    /// Squares that hold a letter of the maker's: they are not autofill's to draw.
    public var skip: Set<Int> = []
    public var cols = 1
    private var owed = 0.0
    private var due: [Double]?
    private var dueFrom = 0
    private var clock = 0.0

    public init(cols: Int, skip: Set<Int>) {
        self.cols = max(1, cols)
        self.skip = skip
    }

    public var isFinishing: Bool { due != nil }
    public var done: Bool { due != nil && at >= story.steps.count }
    /// Letters still to go in for good.
    public var left: Int { story.settled.filter { $0 >= at }.count }

    /// Follow a search that is still running.
    public mutating func follow(_ dt: Double, into scene: inout StudioScene) {
        let behind = Double(story.steps.count - at)
        owed += behind * (1 - exp(-dt / Self.behind))
        // The last few would never come due: they are taken one a frame.
        let take = min(behind, max(owed, behind > 0 ? 0.2 : 0))
        for _ in 0..<Int(take) { play(false, &scene) }
        owed = take - floor(take)
    }
    /// The search is over: play what is left in this long.
    public mutating func finish(_ ms: Double) {
        dueFrom = at
        due = story.schedule(from: at, ms: ms)
        clock = 0
    }
    /// Go on with the last steps.
    public mutating func tick(_ dt: Double, into scene: inout StudioScene) {
        guard let due else { return }
        clock += dt
        while at < story.steps.count, due[at - dueFrom] <= clock { play(true, &scene) }
    }
    /// The grid shows what these steps came to already: a search that stopped goes on from them.
    public mutating func passOver() { at = story.steps.count }

    /// Straight to the end, with no movement between: Reduce Motion, and a person who will not wait.
    public mutating func jump(into scene: inout StudioScene) {
        var last: [Int: String] = [:]
        for step in story.steps[min(at, story.steps.count)...] { for c in step.changes { last[c.square] = c.letter } }
        at = story.steps.count
        if due == nil { due = [] }
        for (q, l) in last where !skip.contains(q) { scene.write(q, l, own: false) }
    }

    /// One step, into the scene. `known`: the search is over, so which letters last is known.
    private mutating func play(_ known: Bool, _ scene: inout StudioScene) {
        let index = at
        at += 1
        let step = story.steps[index]
        let own = story.slots.indices.contains(step.slot) ? story.slots[step.slot] : []
        if step.dead {
            scene.whisper(own, step.word, known ? 0.34 : 0.26)
            return
        }
        let changes = step.changes.filter { !skip.contains($0.square) }
        guard !changes.isEmpty else { return }
        let lasts = known && changes.contains { $0.square < story.settled.count && story.settled[$0.square] == index }
        guard lasts else {
            for c in changes { scene.write(c.square, c.letter, own: false) }
            return
        }
        // The word itself first, a letter after another. Then the letters it settled in the
        // entries that cross it, nearest first.
        scene.shine(own, 1)
        for c in changes {
            if let i = own.firstIndex(of: c.square) {
                scene.write(c.square, c.letter, own: false, delay: Double(i) * Self.letter)
                continue
            }
            let away = own.map { abs($0 % cols - c.square % cols) + abs($0 / cols - c.square / cols) }.min() ?? 0
            scene.write(c.square, c.letter, own: false, delay: 60 + Double(min(away, 8)) * Self.letter)
            scene.shine([c.square], 0.55)
        }
    }
}

// MARK: - The frame

/// The screen's bands, in the space under the top bar and over the home indicator, with no
/// keyboard. From the bottom up, as the solving room's layout is made: the air under the bottom
/// row, the bottom row, three letter rows, the card, and the grid's window with what is left. The
/// card keeps its place in every step, so changing step moves nothing over it.
///
/// One scale, the room's own (SolveClassMetrics), for everything under the grid:
///
///     grid to card           gapBoardToClue      10 on the large class, 6, 8
///     card to keys or list   gapClueToDeck       10, 8, 8
///     letter row to row      rowPitch - height    8, 7, 6
///     letters to bottom row  twice the row gap   16, 14, 12
///     under the bottom row   bottomPad less the row gap, over the home indicator: 20, 17, 8
///     side inset             12
///
/// The letter rows stand where the room has them. The bottom row is not a row of letters, so it
/// stands one row gap further off, and that gap comes out of the air under it. A card on the
/// system's keyboard stands the card-to-keys gap above it.
public struct StudioLayout: Equatable, Sendable {
    public static let inset: CGFloat = 12
    public static let cardCorner: CGFloat = 22

    public let size: CGSize
    public let metrics: SolveClassMetrics
    /// The grid's window: the screen's width, from the top bar to the card.
    public let grid: CGRect
    public let card: CGRect
    /// The three letter rows, and the row under them.
    public let letters: CGRect
    public let bottomRow: CGRect

    public var gridToCard: CGFloat { metrics.gapBoardToClue }
    /// Also from the card to a list, and from a card on the system's keyboard to the keyboard.
    public var cardToKeys: CGFloat { metrics.gapClueToDeck }
    public var rowGap: CGFloat { metrics.rowPitch - metrics.keyHeight }
    /// How far a list goes up from the card's lower edge: behind all of the card, to the grid's
    /// lower edge. Its rows go soft under the card's upper edge.
    public var listReach: CGFloat { card.height + gridToCard }
    public var lettersToBottomRow: CGFloat { bottomRow.minY - letters.maxY }
    public var underBottomRow: CGFloat { size.height - bottomRow.maxY }

    /// `cardLeast`: what two lines of the card need at the person's text size.
    public init(size: CGSize, cols: Int, rows: Int, cardLeast: CGFloat = 64, cardMost: CGFloat = 92) {
        self.size = size
        let m = SolveClassMetrics(SolveDeviceClass(width: size.width))
        metrics = m
        let width = max(0, size.width - Self.inset * 2)
        let rowGap = m.rowPitch - m.keyHeight
        let lettersHeight = m.rowPitch * 2 + m.keyHeight
        let whole = size.width / CGFloat(max(cols, rows, 1)) * CGFloat(max(rows, 1))
        let top = m.gapAboveBoard
        // What is left once the grid is whole and the card has its two lines is given out in
        // this order: air under the bottom row, the bottom row's distance from the letters, the
        // rest of the air, then the card.
        let padLeast = min(m.bottomPad, 12), padFull = max(padLeast, m.bottomPad - rowGap)
        var spare = size.height - top - whole - m.gapBoardToClue - cardLeast - m.gapClueToDeck - lettersHeight - rowGap - m.keyHeight - padLeast
        spare = max(0, spare)
        let apart = min(rowGap, spare)
        spare -= apart
        let pad = padLeast + min(padFull - padLeast, spare)
        spare -= pad - padLeast
        let height = min(max(cardMost, cardLeast), cardLeast + spare)
        bottomRow = CGRect(x: Self.inset, y: size.height - pad - m.keyHeight, width: width, height: m.keyHeight)
        letters = CGRect(x: Self.inset, y: bottomRow.minY - rowGap - apart - lettersHeight, width: width, height: lettersHeight)
        card = CGRect(x: Self.inset, y: letters.minY - m.gapClueToDeck - height, width: width, height: height)
        grid = CGRect(x: 0, y: top, width: size.width, height: max(64, card.minY - m.gapBoardToClue - top))
    }

    /// The bottom row's keys, left to right: black square, previous entry, direction, next entry
    /// and autofill. Every edge is an edge of the letter row over it: the black square under
    /// Rebus, the three in the middle under two letters each, autofill under M and delete.
    public struct BottomRow: Equatable, Sendable {
        public let black, previous, direction, next, autofill: CGRect
    }
    public var bottomKeys: BottomRow {
        let gap = DeckLayout.keySpacing
        let end = DeckLayout.specialKeyWidth(deckWidth: bottomRow.width)
        let pair = DeckLayout.keyWidth(deckWidth: bottomRow.width) * 2 + gap
        var x = bottomRow.minX
        func take(_ w: CGFloat) -> CGRect {
            defer { x += w + gap }
            return CGRect(x: x, y: bottomRow.minY, width: w, height: bottomRow.height)
        }
        return BottomRow(
            black: take(end), previous: take(pair), direction: take(pair), next: take(pair),
            autofill: take(max(0, bottomRow.maxX - x)))
    }
}
