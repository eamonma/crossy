// A word's replay, as data (design/post-game/ENDGAME-SURFACE.md section 5): one word replayed
// alone with every try, wrong letters and erasures included. Pure over the play log. Story cuts it
// into goes and runs its clock (EndgameWordStory.swift).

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

/// Which word a tap on a white square opens at rest or paused (ENDGAME-SURFACE.md section 2.7), by
/// the first of these that applies:
///
/// 1. the same square again, while the word it opened is open: the crossing word. Checked first,
///    so a square in the line's word can still reach its crossing;
/// 2. a square in the word under the line: that word. A word row opens its word through the
///    square; a pick row whose lit squares hold the square opens the first word its sentences
///    name through it;
/// 3. a word open: the square's word in the same direction, the solve screen's sticky direction;
/// 4. first touch: the word that finished first through the square, read from `rows`. Across on a
///    tie or where neither is finished. Where one word crosses the square, that word.
///
/// It reads only the rows and the words, so it is the device's. A hardware or rig command to open
/// the word at a square follows the same rule.
public enum EndgameWordPick {
    /// `line` is the row under the log's line (in the list, the chosen moment); `open` the word in
    /// the view; `tapped` the square that opened it, nil when it opened another way.
    public static func word(
        at cell: Int, words: [EndgameWord], rows: [EndgameRow], line: EndgameRow?,
        open: EndgameClue?, tapped: Int?
    ) -> EndgameWord? {
        let through = words.filter { $0.cells.contains(cell) }
        guard !through.isEmpty else { return nil }
        func named(_ clue: EndgameClue) -> EndgameWord? { through.first { $0.clue == clue } }

        // 1. The same square again: the crossing word.
        if let open, tapped == cell, let current = named(open) {
            return through.first { $0.clue.direction != open.direction } ?? current
        }
        // 2. The line's word.
        switch line {
        case .word(_, _, let finished)?:
            if let w = finished.lazy.compactMap({ named($0.clue) }).first { return w }
        case .pick(_, let p)? where p.pick.cells.contains(cell):
            if let w = p.clues.lazy.compactMap(named).first { return w }
        default: break
        }
        // 3. The open word's direction.
        if let open, let w = through.first(where: { $0.clue.direction == open.direction }) {
            return w
        }
        // 4. The word that finished first, else across.
        let across = through.first { $0.clue.direction == .across }
        let down = through.first { $0.clue.direction == .down }
        guard let across, let down else { return across ?? down }
        switch (finishedAt(across.clue, rows), finishedAt(down.clue, rows)) {
        case (let a?, let d?): return d < a ? down : across
        case (nil, _?): return down
        default: return across
        }
    }

    /// The keystroke that first finished a word, from the rows the server sent.
    static func finishedAt(_ clue: EndgameClue, _ rows: [EndgameRow]) -> Int? {
        rows.lazy.compactMap { row -> Int? in
            guard case .word(_, let event, let words) = row, words.contains(where: { $0.clue == clue })
            else { return nil }
            return event
        }.min()
    }
}
