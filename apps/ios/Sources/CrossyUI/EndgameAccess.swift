// The endgame without motion and through a screen reader (design/post-game/ENDGAME-SURFACE.md
// section 3, ROADMAP 18.5.5). Pure: what the list holds, how the board reads one word at a time,
// how Story's rows read one go at a time, the order a screen reader reaches things in, and what
// the play says aloud. The drawing is EndgameList.swift, EndgamePaper.swift and EndgameStory.swift.
//
// Spoken labels never name anyone (section 3), whatever a row shows beside its squares: the
// sentences a pick was sent are the only place a person is named.

import CrossyCopy
import CrossyProtocol
import Foundation

// MARK: - The list

/// The picks as a plain list (section 3): each pick a time and its sentence, in order, ending with
/// the finished board. Reduce Motion reads it in place of the play; a person without the keystrokes
/// reads it on the finished board.
struct EndgameListModel: Equatable {
    /// A word a row's sentences name, opened by name from a screen reader.
    struct Action: Equatable {
        let name: String
        let clue: EndgameClue
    }

    struct Item: Equatable, Identifiable {
        /// The row it stands for in the log, or the pick's place where there is no log.
        let id: Int
        let t: Double
        /// Nil for the finished board.
        let pick: RenderedPick?
        /// The words its sentences name that a word view can open: none without the keystrokes.
        let opens: [EndgameClue]

        /// Its time and its sentence, or the finished board.
        var spoken: String {
            "\(EndgameSentences.clockDigits(t)) \(pick?.text ?? Copy.endgame.log.finished)"
        }

        var actions: [Action] {
            opens.map {
                Action(name: Copy.endgame.log.openNamed(label: EndgameSentences.clueName($0)), clue: $0)
            }
        }
    }

    let items: [Item]
    /// The line at the list's foot: for a person without the keystrokes, why there is no replay.
    var foot: String? = nil

    /// The finished board's row: where the list starts.
    var end: Int { items.last?.id ?? 0 }

    /// With the keystrokes: the log's pick rows and its end row, by their place in the log. A pick
    /// this build cannot say has nothing to list.
    init(rows: [EndgameRow], words: [EndgameWord]) {
        let known = Set(words.filter { !$0.cells.isEmpty }.map(\.clue))
        items = rows.indices.compactMap { i in
            let row = rows[i]
            guard !row.isWord, row.rendered?.says != false else { return nil }
            var seen = Set<EndgameClue>()
            let opens = (row.rendered?.clues ?? []).filter { known.contains($0) && seen.insert($0).inserted }
            return Item(id: i, t: row.t, pick: row.rendered, opens: opens)
        }
    }

    /// Without them: the picks as sent, then the finished board at the last pick's time. Nothing
    /// opens, since a person without the keystrokes has no word view, and the foot says the replay
    /// is for the people who were in the room.
    init(picks: [RenderedPick]) {
        items =
            picks.enumerated().map {
                Item(id: $0.offset, t: $0.element.pick.atSeconds, pick: $0.element, opens: [])
            }
            + [Item(id: picks.count, t: picks.last?.pick.atSeconds ?? 0, pick: nil, opens: [])]
        foot = Copy.endgame.moments.replayKept
    }

    /// The row `delta` steps from `chosen` (the finished board when nothing is), round a ring.
    func step(from chosen: Int?, by delta: Int) -> Int? {
        let ids = items.map(\.id)
        guard !ids.isEmpty else { return nil }
        let at = ids.firstIndex(of: chosen ?? end) ?? ids.count - 1
        let n = ids.count
        return ids[((at + delta) % n + n) % n]
    }
}

// MARK: - The board, one word at a time

/// The board as a screen reader takes it: an image whose label reads the moment, and whose value
/// is one word at a time, its name and the letters its squares hold then. A swipe up or down moves
/// one word; a double tap opens it where a word view can. Words go in the clue list's order,
/// Across then Down, each by number, so the board reads as the puzzle is printed.
struct EndgameBoardReading: Equatable {
    let words: [EndgameWord]

    init(words: [EndgameWord]) {
        self.words = words.filter { !$0.cells.isEmpty }.sorted { a, b in
            if a.clue.direction != b.clue.direction { return a.clue.direction == .across }
            return a.clue.number < b.clue.number
        }
    }

    /// "17 Across: E C blank O". Each letter apart, so a screen reader spells what stands rather
    /// than guessing at a word that may not be one yet.
    func value(at index: Int, letters: (Int) -> String?) -> String? {
        guard words.indices.contains(index) else { return nil }
        let word = words[index]
        let spelled = word.cells.map { cell in
            letters(cell).flatMap { $0.isEmpty ? nil : $0 } ?? Copy.endgame.board.blank
        }
        return Copy.endgame.board.word(
            label: EndgameSentences.clueName(word.clue), letters: spelled.joined(separator: " "))
    }

    /// One word on, stopping at either end, as an adjustable control does.
    func adjusted(_ index: Int, by delta: Int) -> Int {
        guard !words.isEmpty else { return 0 }
        return min(words.count - 1, max(0, index + delta))
    }

    static func hint(canOpen: Bool) -> String {
        canOpen ? Copy.endgame.board.hint : Copy.endgame.board.hintRead
    }

    /// The board's label for a person without the keystrokes, who sees only the finished board.
    static func finishedLabel(cols: Int, rows: Int) -> String {
        Copy.endgame.board.finished(cols: cols, rows: rows)
    }
}

// MARK: - Story's rows

/// One go at a word as a screen reader says it: its time, then what it left in the word. The right
/// letters it left standing, the wrong ones, and the ones it erased, each in the word's order. It
/// names nobody, also where the row shows a name: a wrong letter is never pinned on a person.
enum EndgameStorySpoken {
    static func row(time: String, marks: [EndgameWordStory.Mark]) -> String {
        var typed: [String] = []
        var wrong: [String] = []
        var erased: [String] = []
        for mark in marks {
            switch mark {
            case .typed(let letter, let correct):
                if correct { typed.append(letter) } else { wrong.append(letter) }
            case .erased(let letter): erased.append(letter)
            case .empty, .stands: break
            }
        }
        var said: [String] = []
        if !typed.isEmpty { said.append(Copy.endgame.word.rowTyped(letters: typed.joined(separator: " "))) }
        if !wrong.isEmpty {
            said.append(Copy.endgame.word.rowWrong(count: wrong.count, letters: wrong.joined(separator: " ")))
        }
        if !erased.isEmpty {
            said.append(Copy.endgame.word.rowErased(letters: erased.joined(separator: " ")))
        }
        let changes =
            said.isEmpty
            ? Copy.endgame.word.rowSame
            : said.dropFirst().reduce(said[0]) { Copy.endgame.sentenceJoin(before: $0, after: $1) }
        return Copy.endgame.word.row(time: time, changes: changes)
    }
}

// MARK: - Reading order

/// The order a screen reader reaches the endgame in: the board, the head that says where the
/// board stands, the finish and what follows it, the controls, then the record (the log, or the
/// list). The controls come before the record because the log runs to a row a word and would
/// otherwise bury play behind it.
enum EndgameReadingOrder {
    enum Part: Equatable, CaseIterable { case board, head, finish, transport, record }

    static let parts: [Part] = [.board, .head, .finish, .transport, .record]

    /// SwiftUI's sort priority: higher is read first.
    static func priority(_ part: Part) -> Double {
        Double(parts.count - (parts.firstIndex(of: part) ?? parts.count))
    }
}

// MARK: - What the play says

/// What the play says aloud (section 3). While play runs nothing is announced: a screen reader
/// hears the transport (the play button's label, and its hint with the time left), not a stream.
/// A caption is never said; its words are its row's, which the log reads in place. A step stops
/// play and says the moment it lands on, politely.
enum EndgamePlayVoice {
    /// The line a step says on landing on `row`; none while play runs.
    static func step(onto row: EndgameRow, playing: Bool) -> String? {
        playing ? nil : EndgameSpokenRow.moment(row)
    }
}
