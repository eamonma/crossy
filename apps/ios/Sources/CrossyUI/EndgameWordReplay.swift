// A word's detail, as data (design/post-game/ENDGAME-SURFACE.md section 5): one word replayed
// alone with every try, wrong letters and erasures included. Pure over the play log; the surface
// draws it and runs its clock.

import CrossyProtocol
import Foundation

public struct EndgameWordReplay: Sendable {
    public let clue: EndgameClue
    public let cells: [Int]
    /// The keystrokes in the word's squares, in order: indices into the log.
    public let events: [Int]
    private let log: EndgamePlayLog

    public init(clue: EndgameClue, cells: [Int], log: EndgamePlayLog) {
        self.clue = clue
        self.cells = cells
        self.log = log
        let inWord = Set(cells)
        events = log.events.indices.filter { inWord.contains(log.events[$0].cell) }
    }

    public var keystrokes: [EndgameKeystroke] { events.map { log.events[$0] } }

    /// Letters typed in the word, wrong ones included; erasures are not letters.
    public var typed: Int { keystrokes.filter { $0.value != nil }.count }
    /// People who typed in the word.
    public var people: Int { Set(keystrokes.map(\.userId)).count }

    /// The word's first and last keystroke on the solve clock.
    public var span: (first: Double, last: Double)? {
        guard let first = keystrokes.first, let last = keystrokes.last else { return nil }
        return (first.atSeconds, last.atSeconds)
    }

    /// When each keystroke lands, in seconds from the replay's start: a beat before the first,
    /// one every WORD_STEP, and WORD_PAUSE more after a keystroke followed by WORD_GAP or more
    /// of real time.
    public var landsAt: [Double] {
        var out: [Double] = []
        var t = EndgameTiming.wordStart
        let ks = keystrokes
        for (i, e) in ks.enumerated() {
            out.append(t)
            let gap = i + 1 < ks.count ? ks[i + 1].atSeconds - e.atSeconds : 0
            t += EndgameTiming.wordStep + (gap >= EndgameTiming.wordGapSeconds ? EndgameTiming.wordPause : 0)
        }
        return out
    }

    /// How long the whole replay runs.
    public var duration: Double { (landsAt.last ?? 0) + EndgameTiming.wordStep }

    /// Keystrokes landed `elapsed` seconds into the replay.
    public func step(at elapsed: Double) -> Int {
        landsAt.filter { $0 <= elapsed + 1e-9 }.count
    }

    /// A square's history up to a step: what stands, and the tries before it, newest first. A
    /// try that was erased is marked as gone.
    public func tape(_ cell: Int, step: Int) -> (standing: EndgameKeystroke?, tries: [(EndgameKeystroke, erased: Bool)]) {
        var standing: EndgameKeystroke?
        var tries: [(EndgameKeystroke, erased: Bool)] = []
        for e in keystrokes.prefix(step) where e.cell == cell {
            if let before = standing { tries.insert((before, erased: e.value == nil), at: 0) }
            standing = e.value == nil ? nil : e
        }
        return (standing, tries)
    }

    /// The flash a step shows, as in play: a letter erased, or a keystroke on another person's
    /// letter. Returns the actor, or nil.
    public func flash(atStep step: Int) -> EndgameKeystroke? {
        guard step > 0, step <= events.count else { return nil }
        let ks = keystrokes
        let e = ks[step - 1]
        guard let before = ks.prefix(step - 1).last(where: { $0.cell == e.cell }), before.value != nil,
            e.value == nil || before.userId != e.userId
        else { return nil }
        return e
    }
}

/// Which word a tap on a square opens (ENDGAME-SURFACE.md section 2.4): the across word first,
/// the same square again for the down word, the solve screen's convention.
public enum EndgameWordPick {
    public static func word(
        at cell: Int, words: [EndgameWord], previous: EndgameClue?, previousCell: Int?
    ) -> EndgameWord? {
        let across = words.first { $0.clue.direction == .across && $0.cells.contains(cell) }
        let down = words.first { $0.clue.direction == .down && $0.cells.contains(cell) }
        if previousCell == cell, let previous, previous == across?.clue, let down { return down }
        return across ?? down
    }
}
