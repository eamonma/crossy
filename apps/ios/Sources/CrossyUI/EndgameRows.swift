// The log's rows (design/post-game/ENDGAME-SURFACE.md section 2.1): one word row for each entry
// of the keystrokes route's `rows`, one pick row for each pick the server sent, one end row at the
// solve length. Pure: two payloads and the grid's words in, rows out.
//
// Which keystroke finished a word and which moments have a sentence are the server's to say. This
// only sorts what it was sent and reads each word's letters off the log.
//
// **The shared rows.** A position in a finished room is an index into the log's rows before any
// platform folds them, so every device must build the same ones from the same two bodies
// (vectors/endgame/log-rows.json). A pick this build cannot say keeps its row, silent, so an old
// build and a fresh deploy agree on every index. `logRows` builds them, `keys` names them and
// `fingerprint` lets two devices check they agree. iOS shows them folded (`told`: the finish takes
// in the words it reports); `EndgameRowIndex` maps between the rows shown and the shared index.

import CrossyProtocol
import Foundation

/// One square of a finished word: the letter that stood when the word was finished, and the
/// person who placed the square. A word row names nobody; the owner is only a tint.
public struct EndgameChip: Sendable, Equatable {
    public let letter: String
    public let owner: String?
}

public struct EndgameRowWord: Sendable, Equatable {
    public let clue: EndgameClue
    public let cells: [Int]
    public let chips: [EndgameChip]
}

public enum EndgameRow: Sendable, Equatable {
    /// `t` is the solve-clock time of the keystroke that finished the words.
    case word(t: Double, event: Int, words: [EndgameRowWord])
    /// `t` is where the row sits in the log (`pickRowSeconds`). Its moment is the pick's own
    /// `atSeconds`, which pacing reads from the pick and never assumes equal to this.
    case pick(t: Double, pick: RenderedPick)
    case end(t: Double)

    public var t: Double {
        switch self {
        case .word(let t, _, _), .pick(let t, _), .end(let t): return t
        }
    }

    public var isWord: Bool { if case .word = self { true } else { false } }
    public var isPick: Bool { if case .pick = self { true } else { false } }
    public var rendered: RenderedPick? { if case .pick(_, let p) = self { p } else { nil } }
}

public enum EndgameRows {
    /// Where a pick's row sits on the solve clock: the one place that decides how a pick sorts
    /// into the log. Today it sits at its moment (ENDGAME-SURFACE.md section 2.1).
    ///
    /// A rule under trial would sit it where its lead-in starts, `pick.playFromSeconds`, so that
    /// nothing a sentence describes happens on the board before the sentence is at rest. That
    /// switch is this function's body and nothing else: `rows` sorts by it, and pacing takes a
    /// pick's moment from the pick, so the schedule plays the whole lead-in under the resting row
    /// either way (EndgamePaceTests holds both).
    public static func pickRowSeconds(_ pick: EndgamePick) -> Double {
        pick.atSeconds
    }

    /// The grid's words by clue.
    public static func index(_ words: [EndgameWord]) -> [EndgameClue: EndgameWord] {
        var out: [EndgameClue: EndgameWord] = [:]
        for word in words { out[word.clue] = word }
        return out
    }

    /// The rows in time order. At one instant a word row comes before a pick row, and pick rows
    /// keep the order of `picks`. The end row is last, at the solve length.
    public static func rows(
        log: EndgamePlayLog, finished: [EndgameFinishedRow], picks: [RenderedPick],
        words: [EndgameClue: EndgameWord],
        rowSeconds: (EndgamePick) -> Double = pickRowSeconds
    ) -> [EndgameRow] {
        let wordRows: [EndgameRow] = finished.map { row in
            .word(
                t: row.event < log.count ? log.events[row.event].atSeconds : 0,
                event: row.event,
                words: row.clues.map { clue in
                    let cells = words[clue]?.cells ?? []
                    return EndgameRowWord(
                        clue: clue, cells: cells,
                        // As the word stood when it was finished: after its keystroke landed.
                        chips: cells.map {
                            EndgameChip(
                                letter: log.standing($0, row.event + 1)?.value ?? "",
                                owner: log.ownerOf($0))
                        })
                })
        }
        let pickRows: [EndgameRow] = picks.map { .pick(t: rowSeconds($0.pick), pick: $0) }
        // A stable sort: equal times keep word rows in keystroke order and picks in the order sent.
        let sorted = (wordRows + pickRows).enumerated().sorted { a, b in
            if a.element.t != b.element.t { return a.element.t < b.element.t }
            if a.element.isWord != b.element.isWord { return a.element.isWord }
            return a.offset < b.offset
        }.map(\.element)
        return sorted + [.end(t: log.durationSeconds)]
    }

    // MARK: - The shared rows (vectors/endgame/log-rows.json)

    /// The log's rows before iOS folds anything: every pick the server sent is one row, a pick
    /// this build cannot say a silent one. A position shared between devices is an index into
    /// these.
    public static func logRows(
        log: EndgamePlayLog, finished: [EndgameFinishedRow], picks: [EndgamePick],
        words: [EndgameWord], nameOf: (String) -> String?
    ) -> [EndgameRow] {
        rows(
            log: log, finished: finished, picks: EndgameSentences.tellAll(picks, nameOf: nameOf),
            words: index(words))
    }

    /// Seconds as sent to whole milliseconds: rounded to nearest, never truncated, so 1.005
    /// (1004.999... as a double) is 1005.
    public static func millis(_ seconds: Double) -> Int {
        let ms = (seconds * 1000).rounded()
        guard ms < Double(Int.max) else { return Int.max }
        return Int(exactly: ms) ?? 0
    }

    /// A row's key, built only from what the server sent: `w:<event>` for a word row,
    /// `p:<slot>:<ms>` for a pick at its `atSeconds`, `e:<ms>` for the end at the solve length.
    public static func key(_ row: EndgameRow) -> String {
        switch row {
        case .word(_, let event, _): return "w:\(event)"
        case .pick(_, let p): return "p:\(p.pick.slot):\(millis(p.pick.atSeconds))"
        case .end(let t): return "e:\(millis(t))"
        }
    }

    public static func keys(_ rows: [EndgameRow]) -> [String] { rows.map(key) }

    /// `<n>-<hash>`: the number of rows, and FNV-1a 32-bit over the UTF-8 of the keys joined by
    /// `|`, as 8 lowercase hex digits.
    public static func fingerprint(_ keys: [String]) -> String {
        var hash: UInt32 = 0x811c_9dc5
        for byte in keys.joined(separator: "|").utf8 {
            hash ^= UInt32(byte)
            hash = hash &* 0x0100_0193
        }
        let hex = String(hash, radix: 16)
        return "\(keys.count)-" + String(repeating: "0", count: 8 - hex.count) + hex
    }

    // MARK: - As iOS tells them (ENDGAME-SURFACE.md section 2.1)

    /// The rows iOS plays: every pick one row as sent, the opening included (owner ruling
    /// 2026-12-13: one row, lighting its square), a pick this build cannot say a silent row, and
    /// the finish taking in the words it reports, read from typed values the wire sent, never a
    /// pick's kind. The device makes no moment and no sentence of its own.
    public static func told(
        log: EndgamePlayLog, finished: [EndgameFinishedRow], picks: [EndgamePick],
        words: [EndgameWord], nameOf: (String) -> String?
    ) -> [EndgameRow] {
        let rendered = EndgameSentences.tellAll(picks, nameOf: nameOf)
        return foldFinish(log: log, finished: finished, picks: rendered, words: index(words))
    }

    /// The pick the finish fold works on: the play's last pick, the first sent of those at the
    /// latest `atSeconds`.
    static func finisher<T>(_ picks: [T], at: (T) -> Double) -> T? {
        picks.max { at($0) < at($1) }
    }

    /// The finish takes in the words it reports. The play's last pick (the latest moment) takes
    /// in the word rows finished at its own moment whose clue its sentences name, read from typed
    /// `clue` values: those rows go and the pick lights their squares as well as its own. A word
    /// finished then that the sentence does not name keeps its row. So the last letters land under
    /// the sentence that reports them, and the play ends on it.
    public static func foldFinish(
        log: EndgamePlayLog, finished: [EndgameFinishedRow], picks: [RenderedPick],
        words: [EndgameClue: EndgameWord]
    ) -> [EndgameRow] {
        guard let last = finisher(picks, at: \.pick.atSeconds) else {
            return rows(log: log, finished: finished, picks: picks, words: words)
        }
        let at = last.pick.atSeconds
        let named = Set(last.clues)
        var folded: [EndgameClue] = []
        let kept = finished.compactMap { row -> EndgameFinishedRow? in
            guard row.event < log.count, log.events[row.event].atSeconds == at else { return row }
            folded += row.clues.filter { named.contains($0) }
            let rest = row.clues.filter { !named.contains($0) }
            return rest.isEmpty ? nil : EndgameFinishedRow(event: row.event, clues: rest)
        }
        guard !folded.isEmpty else {
            return rows(log: log, finished: finished, picks: picks, words: words)
        }
        var cells = last.pick.cells
        for clue in folded {
            cells += (words[clue]?.cells ?? []).filter { !cells.contains($0) }
        }
        let p = last.pick
        let finish = RenderedPick(
            pick: EndgamePick(
                slot: p.slot, kind: p.kind, atSeconds: p.atSeconds,
                playFromSeconds: p.playFromSeconds, cells: cells, sentences: p.sentences,
                tier: p.tier, short: p.short),
            parts: last.parts, text: last.text, clues: last.clues, lead: last.lead)
        return rows(
            log: log, finished: kept, picks: picks.map { $0 == last ? finish : $0 }, words: words)
    }

    /// Every word a row can open, in the order the log meets them.
    public static func wordsInOrder(_ rows: [EndgameRow]) -> [EndgameRowWord] {
        var seen = Set<EndgameClue>()
        var out: [EndgameRowWord] = []
        for row in rows {
            guard case .word(_, _, let words) = row else { continue }
            for word in words where !word.cells.isEmpty && !seen.contains(word.clue) {
                seen.insert(word.clue)
                out.append(word)
            }
        }
        return out
    }

    /// The picks that belong to a word (ENDGAME-SURFACE.md section 5): a pick with this word
    /// among its sentences' clue values, or a pick of one or two squares whose first square is in
    /// it. This reads values and squares, never a pick's kind.
    public static func picksOf(
        _ picks: [RenderedPick], clue: EndgameClue, cells: [Int]
    ) -> [RenderedPick] {
        picks.filter { p in
            if p.clues.contains(clue) { return true }
            guard let first = p.pick.cells.first else { return false }
            return p.pick.cells.count <= 2 && cells.contains(first)
        }
    }
}

/// Where the rows iOS shows sit among the shared rows, both ways. The rows shown are the shared
/// rows with the finish fold applied (`EndgameRows.told` against `EndgameRows.logRows`): every row
/// shown is a shared row, in the same order, and a shared word row the finish took in whole is not
/// shown. Pure.
public struct EndgameRowIndex: Sendable, Equatable {
    /// For each row shown, its shared index.
    public let sharedOf: [Int]
    /// For each shared index, the row shown that shows it. A word row the finish took in is shown
    /// by the finish's row.
    public let shownOf: [Int]

    public init(shared: [EndgameRow], shown: [EndgameRow]) {
        let sharedKeys = EndgameRows.keys(shared)
        let shownKeys = EndgameRows.keys(shown)
        // The rows shown keep the shared order, so one pass pairs them, even were two keys alike.
        var sharedOf: [Int] = []
        var shownOf = [Int?](repeating: nil, count: shared.count)
        var j = 0
        for i in sharedKeys.indices where j < shownKeys.count && sharedKeys[i] == shownKeys[j] {
            shownOf[i] = j
            sharedOf.append(i)
            j += 1
        }
        // A row not shown is a word row the finish took in: the finish's row shows it. Without a
        // finish among the rows shown (never, for rows the fold made), the next row shown does.
        let picks = shown.indices.filter { shown[$0].isPick }
        let finish = EndgameRows.finisher(picks) { shown[$0].rendered?.pick.atSeconds ?? 0 }
        var next = shown.count - 1
        for i in shownOf.indices.reversed() {
            if let at = shownOf[i] {
                next = at
            } else {
                shownOf[i] = finish ?? max(0, next)
            }
        }
        self.sharedOf = sharedOf
        self.shownOf = shownOf.map { $0 ?? 0 }
    }
}
