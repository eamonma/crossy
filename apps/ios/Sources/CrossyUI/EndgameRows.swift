// The log's rows (design/post-game/ENDGAME-SURFACE.md section 2.1): one word row for each entry
// of the keystrokes route's `rows`, one pick row for each pick this build can say, one end row at
// the solve length. Pure: two payloads and the grid's words in, rows out.
//
// Which keystroke finished a word and which moments have a sentence are the server's to say. This
// only sorts what it was sent and reads each word's letters off the log.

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

    // MARK: - As iOS tells them (ENDGAME-SURFACE.md section 2.1)

    /// The rows iOS plays: the opening in two rows, and the finish taking in the words it
    /// reports. Both read typed values the wire sent, never a pick's kind.
    public static func told(
        log: EndgamePlayLog, finished: [EndgameFinishedRow], picks: [EndgamePick],
        words: [EndgameWord], nameOf: (String) -> String?
    ) -> [EndgameRow] {
        let rendered = EndgameSentences.renderAll(splitOpening(picks, words: words), nameOf: nameOf)
        return foldFinish(log: log, finished: finished, picks: rendered, words: index(words))
    }

    /// The opening in two rows. A pick whose later sentence carries both a `time` value at or
    /// after the pick's moment and a `clue` value splits there: the sentences before it stay the
    /// pick's row, the rest become a second row at that time, lighting that clue's squares. The
    /// device invents no moment. In today's catalog only `opening.word` does this.
    public static func splitOpening(_ picks: [EndgamePick], words: [EndgameWord]) -> [EndgamePick] {
        var out: [EndgamePick] = []
        for pick in picks {
            guard pick.sentences.count > 1,
                let cut = pick.sentences.indices.dropFirst().first(where: { i in
                    (seconds(pick.sentences[i].args["time"]).map { $0 >= pick.atSeconds } ?? false)
                        && cells(pick.sentences[i].args["clue"], words) != nil
                }),
                let at = seconds(pick.sentences[cut].args["time"]),
                let lit = cells(pick.sentences[cut].args["clue"], words)
            else {
                out.append(pick)
                continue
            }
            out.append(
                EndgamePick(
                    slot: pick.slot, kind: pick.kind, atSeconds: pick.atSeconds,
                    playFromSeconds: pick.playFromSeconds, cells: pick.cells,
                    sentences: Array(pick.sentences[..<cut])))
            out.append(
                EndgamePick(
                    slot: pick.slot, kind: pick.kind, atSeconds: at, playFromSeconds: at, cells: lit,
                    sentences: Array(pick.sentences[cut...])))
        }
        return out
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
        guard let last = picks.max(by: { $0.pick.atSeconds < $1.pick.atSeconds }) else {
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
                playFromSeconds: p.playFromSeconds, cells: cells, sentences: p.sentences),
            parts: last.parts, text: last.text, clues: last.clues)
        return rows(
            log: log, finished: kept, picks: picks.map { $0 == last ? finish : $0 }, words: words)
    }

    /// A typed `time` value, `{"time": seconds}`.
    private static func seconds(_ json: EndgameJSON?) -> Double? {
        guard case .object(let o)? = json, case .number(let s)? = o["time"], s.isFinite else {
            return nil
        }
        return s
    }

    /// A typed `clue` value's squares, from the room's own words.
    private static func cells(_ json: EndgameJSON?, _ words: [EndgameWord]) -> [Int]? {
        guard case .object(let o)? = json, let clue = EndgameWire.clue(o["clue"]) else { return nil }
        return words.first { $0.clue == clue }?.cells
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
