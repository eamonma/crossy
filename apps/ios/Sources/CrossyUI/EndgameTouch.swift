// What a touch on the record means (design/post-game/ENDGAME-SURFACE.md section 2.4), and the
// record as a screen reader reaches it (section 3). Pure: numbers and drawn frames in, meanings out.
//
// The record takes one gesture. A touch that travels 6 pt is a drag and scrolls, wherever it
// started; one that lifts short and still is a tap, and where it landed is read from where the
// rows are drawn. No row carries a button: a button under the finger owns the touch, and on a
// phone a drag that began on a word's squares never scrolled.

import CoreGraphics
import CrossyCopy
import Foundation

enum EndgameTouch {
    /// A touch becomes a drag once it has travelled this far, in points.
    static let dragStart: CGFloat = 6
    /// A clear tap travels less than this, in points: the board's own tap slop.
    static let tapSlop: CGFloat = 10
    /// A clear tap lifts before this many seconds: the board's own tap time.
    static let tapTime: Double = 0.25

    static func isDrag(_ translation: CGSize) -> Bool {
        hypot(translation.width, translation.height) >= dragStart
    }

    /// SWIPE: a finger let go across the page, `travel` points from where it landed at `speed` points a
    /// second. 1 is a step on, to the left; nil is none.
    static func step(across travel: CGFloat, speed: CGFloat) -> Int? {
        let carried = travel + speed / 4
        guard abs(travel) > 36 || abs(carried) > 90 else { return nil }
        return travel < 0 || carried < -90 ? 1 : -1
    }

    /// HOLD_AFTER: a still touch becomes a hold this many seconds in (section 2.4): during play,
    /// or while a word replays, it plays at twice the chosen speed until it lifts. A tenth of a
    /// second past `tapTime`, so the same touch never reads as either; a still touch between the
    /// two does nothing.
    static let holdAfter: Double = 0.35

    static func isTap(distance: CGFloat, duration: Double) -> Bool {
        distance < tapSlop && duration < tapTime
    }

    /// A touch that has stayed within the tap's slop past `holdAfter`. One that travels is a drag
    /// and ends the hold.
    static func isHold(distance: CGFloat, duration: Double) -> Bool {
        distance < tapSlop && duration >= holdAfter
    }

    /// What a touch on Paper's board is (section 2.4, iOS). One rule, play running or not.
    enum Board: Equatable {
        /// A clear tap: open the word under it by the board-tap rule. Play pauses and resumes
        /// when the word closes.
        case openWord
        /// A still touch from `holdAfter` while something plays: twice the chosen speed until it
        /// lifts. Its lift is no tap.
        case hold
        /// Travel, a still touch between the tap and the hold, or a long press at rest (the
        /// reaction fan's, `EndgameReactionPress`).
        case nothing
    }

    /// The touch as it stands `duration` seconds in, `distance` points from where it landed.
    /// `playing`: something a hold speeds up is playing, the board or a word's replay.
    static func board(distance: CGFloat, duration: Double, playing: Bool) -> Board {
        if isTap(distance: distance, duration: duration) { return .openWord }
        if playing, isHold(distance: distance, duration: duration) { return .hold }
        return .nothing
    }

    /// A point on the record, read in the log: `lineY` is where the line sits on the record and
    /// `logY` the place on the log drawn under it.
    static func logPoint(_ location: CGPoint, lineY: CGFloat, logY: Double) -> CGPoint {
        CGPoint(x: location.x, y: location.y - lineY + CGFloat(logY))
    }

    /// What a clear tap on the record lands on.
    enum Target: Equatable {
        /// A word row: open the word at `word` in it.
        case word(row: Int, word: Int)
        /// A sentence row or the end row: go to that moment.
        case moment(row: Int)
    }

    /// A row as drawn, in the log's own space: its span down the log, and for a word row each
    /// word's frame (its tag and chips). A sentence row and the end row have no words.
    struct DrawnRow: Equatable {
        let span: ClosedRange<CGFloat>
        let words: [CGRect]?
    }

    static func target(at p: CGPoint, rows: [DrawnRow]) -> Target? {
        guard let i = row(at: p.y, spans: rows.map(\.span)) else { return nil }
        guard let words = rows[i].words else { return .moment(row: i) }
        return .word(row: i, word: word(at: p, frames: words) ?? 0)
    }

    /// The row whose span holds `y`, or none past either end of the log.
    static func row(at y: CGFloat, spans: [ClosedRange<CGFloat>]) -> Int? {
        spans.firstIndex { $0.contains(y) }
    }

    /// The word a tap in a row means: the tapped line decides first, then the word on it nearest
    /// the tap. The row's time, its gaps and its trailing space all count, so a tap anywhere on a
    /// word row opens a word.
    static func word(at p: CGPoint, frames: [CGRect]) -> Int? {
        guard
            let nearest = frames.indices.min(by: {
                distance(p.y, frames[$0].minY, frames[$0].maxY)
                    < distance(p.y, frames[$1].minY, frames[$1].maxY)
            })
        else { return nil }
        let line = frames[nearest].midY
        return frames.indices
            .filter { frames[$0].minY <= line && line <= frames[$0].maxY }
            .min {
                distance(p.x, frames[$0].minX, frames[$0].maxX)
                    < distance(p.x, frames[$1].minX, frames[$1].maxX)
            }
    }

    /// How far `v` lies outside `lo...hi`, or 0 inside it.
    private static func distance(_ v: CGFloat, _ lo: CGFloat, _ hi: CGFloat) -> CGFloat {
        v < lo ? lo - v : v > hi ? v - hi : 0
    }
}

/// One row of the record as a screen reader reaches it: every row one element, in the log's order.
/// A word row is a button that names its words and opens the first; each further word is an action
/// of its own. A sentence row and the end row read their time and sentence, and go there.
struct EndgameSpokenRow: Equatable {
    enum Kind: Equatable {
        case word
        case moment
    }

    struct Action: Equatable {
        let name: String
        /// The word's place in its row.
        let word: Int
    }

    let row: Int
    let kind: Kind
    let label: String
    let actions: [Action]

    static func rows(_ rows: [EndgameRow]) -> [EndgameSpokenRow] {
        rows.indices.map { i in
            switch rows[i] {
            case .word(_, _, let words):
                // A word names nobody: its clue's name and what pressing it does.
                let names = words.map { EndgameSentences.clueName($0.clue) }
                return EndgameSpokenRow(
                    row: i, kind: .word,
                    label: Copy.endgame.log.openWord(label: CopyList.series(names)),
                    actions: names.indices.dropFirst().map {
                        Action(name: Copy.endgame.log.openNamed(label: names[$0]), word: $0)
                    })
            case .pick, .end:
                return EndgameSpokenRow(row: i, kind: .moment, label: moment(rows[i]), actions: [])
            }
        }
    }

    /// A moment as spoken: its time and its sentence, or the finished board. A pick this build
    /// cannot say is its time alone.
    static func moment(_ row: EndgameRow) -> String {
        let time = EndgameSentences.clockDigits(row.t)
        guard let pick = row.rendered else { return "\(time) \(Copy.endgame.log.finished)" }
        return pick.says ? "\(time) \(pick.text)" : time
    }
}
