// A moment told while it happens ("Called live", design/post-game/ENDGAME-SURFACE.md section 2.5,
// iOS): where its stretch opens and closes on the board, the squares it has reached, and its first
// sentence with the count it has reached. Pure: a pick, the play log and a position in.
//
// It reads only what the wire already carries: the pick's kind, time, lead-in and squares, and the
// keystrokes. It chooses no moment and changes no sentence but a count or span that has not been
// reached yet, which ticks up to the one the server sent.
//
//   run            opens as its first square lands, closes on its last; the outline grows square
//                  by square and the count and the span tick with it.
//   written-over   opens on the first write-over, closes when every square is right again; the
//                  outline follows the wipe, then traces each square back in as it is put right.
//   silence        opens as the board goes quiet, closes on the letter that breaks the quiet; the
//                  span lands in the first QUIET_COUNT of the rest, easing out, then stands
//                  still until the letter lands.
//   no-placement   opens on the last placement before the drought, closes on the next; the span
//                  and the letters typed tick.
//   any other      an instant at its own position: no stretch.

import CrossyProtocol
import Foundation

public enum EndgameLive {
    /// A moment's stretch on the board, in positions: from the keystroke it opens on to the one
    /// it closes on. Keystroke `i` lands at position `i + 1`.
    public struct Span: Sendable, Equatable {
        public let open: Double
        public let close: Double

        public init(open: Double, close: Double) {
            self.open = open
            self.close = close
        }
    }

    /// QUIET_COUNT: the share of a silence's rest in which its span counts up and lands. For
    /// what is left of the rest the figure stands still, so it can be read while the board is
    /// quiet.
    public static let quietCount = 0.6

    /// How much of a silence has been counted `f` of the way through its rest: ease-out, whole
    /// from QUIET_COUNT on. The line's span and the room's clock both read it.
    static func quietShare(_ f: Double) -> Double {
        EndgameClock.easeOut(min(1, max(0, f) / quietCount))
    }

    /// The moment's own position: the keystrokes landed once its `atSeconds` has passed.
    static func moment(_ pick: EndgamePick, _ log: EndgamePlayLog) -> Int {
        log.landedBy(pick.atSeconds)
    }

    /// The first keystroke the lead-in reaches, never past the moment's own.
    private static func leadIndex(_ pick: EndgamePick, _ log: EndgamePlayLog) -> Int {
        log.landedBefore(pick.playFromSeconds)
    }

    /// The stretch a moment is told over, or nil for a moment at an instant.
    public static func span(_ pick: EndgamePick, log: EndgamePlayLog) -> Span? {
        // A beat is told at its own moment, whatever its kind (ENDGAME.md section 5.8).
        if pick.isBeat { return nil }
        let p = moment(pick, log)
        guard p >= 1, p <= log.count else { return nil }
        let at = p - 1
        let cells = Set(pick.cells)
        let events = log.events
        var open: Int?
        var close = p
        switch pick.kind {
        case "silence":
            if at >= 1 { open = at }
        case "no-placement":
            if let j = (0..<at).last(where: { events[$0].first }) { open = j + 1 }
        case "run":
            if let j = (leadIndex(pick, log)...at).first(where: {
                cells.contains(events[$0].cell) && events[$0].first
            }) {
                open = j + 1
            }
        case "written-over":
            if let j = (leadIndex(pick, log)...at).first(where: {
                cells.contains(events[$0].cell) && !events[$0].correct
            }) {
                open = j + 1
            }
            if let back = restored(cells, from: p, log) { close = back }
        default:
            break
        }
        guard let open, Double(open) < Double(close) else { return nil }
        return Span(open: Double(open), close: Double(close))
    }

    /// The position once every square stands right again, at or after position `from`.
    private static func restored(_ cells: Set<Int>, from: Int, _ log: EndgamePlayLog) -> Int? {
        guard from <= log.count else { return nil }
        for landed in from...log.count {
            if cells.allSatisfy({ log.standing($0, landed)?.correct == true }) { return landed }
        }
        return nil
    }

    /// The squares a moment's outline holds with the board at `pos`. All of them, but for a
    /// stretch under way: a run's placed so far, a repair's written over and then put right.
    public static func cells(_ pick: EndgamePick, log: EndgamePlayLog, at pos: Double) -> [Int] {
        guard let s = span(pick, log: log), pos < s.close - 1e-9 else { return pick.cells }
        let landed = log.indexAt(pos)
        let open = Int(s.open) - 1
        switch pick.kind {
        case "run":
            return pick.cells.filter { placed($0, by: landed, log) }
        case "written-over":
            let p = moment(pick, log)
            if landed < p {
                return pick.cells.filter { wiped($0, from: open, by: landed, log) }
            }
            return pick.cells.filter { log.standing($0, landed)?.correct == true }
        default:
            return pick.cells
        }
    }

    /// Whether the square's placing keystroke has landed once `landed` have.
    private static func placed(_ cell: Int, by landed: Int, _ log: EndgamePlayLog) -> Bool {
        log.keystrokes(in: cell).contains { $0 < landed && log.events[$0].first }
    }

    /// Whether the square was written over, from keystroke `from`, once `landed` have.
    private static func wiped(_ cell: Int, from: Int, by landed: Int, _ log: EndgamePlayLog) -> Bool {
        log.keystrokes(in: cell).contains { $0 >= from && $0 < landed && !log.events[$0].correct }
    }

    /// The pick as told with the board at `pos`: a stretch under way carries the count and the
    /// span it has reached in its first sentence, never more than it was sent. Otherwise the pick
    /// as sent.
    public static func told(_ pick: EndgamePick, log: EndgamePlayLog, at pos: Double) -> EndgamePick {
        guard let s = span(pick, log: log), pos < s.close - 1e-9, let first = pick.sentences.first
        else { return pick }
        let here = max(pos, s.open)
        let landed = log.indexAt(here)
        let open = Int(s.open) - 1
        let elapsed = max(0, log.toSeconds(here) - log.toSeconds(s.open))
        var count: Int?
        var span: Double? = elapsed
        switch pick.kind {
        case "silence":
            // The quiet is counted ahead of the rest, so its figure lands and stands still.
            let whole = max(0, log.toSeconds(s.close) - log.toSeconds(s.open))
            span = whole * quietShare((here - s.open) / max(1e-9, s.close - s.open))
        case "run":
            count = pick.cells.filter { placed($0, by: landed, log) }.count
        case "written-over":
            count =
                landed < moment(pick, log)
                ? pick.cells.filter { wiped($0, from: open, by: landed, log) }.count : nil
            span = nil
        case "no-placement":
            count = (open + 1..<max(open + 1, landed)).filter { log.events[$0].value != nil }.count
        default:
            break
        }
        var args = first.args
        if let count, case .object(let m)? = args["count"], case .number(let sent)? = m["count"] {
            args["count"] = .object(["count": .number(min(sent, Double(max(1, count))))])
        }
        if let span, case .object(let m)? = args["span"], case .number(let sent)? = m["duration"] {
            args["span"] = .object(["duration": .number(min(sent, span.rounded(.down)))])
        }
        let sentences = [EndgameSentence(key: first.key, args: args)] + pick.sentences.dropFirst()
        return EndgamePick(
            slot: pick.slot, kind: pick.kind, atSeconds: pick.atSeconds,
            playFromSeconds: pick.playFromSeconds, cells: pick.cells, sentences: sentences,
            tier: pick.tier, short: pick.short)
    }
}
